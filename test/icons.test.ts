import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { ICON_MAX_BYTES, ICON_TIMEOUT_MS, iconExtension, iconId, localizeIcons, pruneIcons } from '../src/icons.ts';
import { isLocalIcon } from '../site/urls.js';

// Real 4x4 images (made with an image library), not hand-written headers.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAFElEQVR4nGM8ISfHAANMDEgANwcANHYBDK9qubUAAAAASUVORK5CYII=', 'base64');
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAEAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDkKKKK8U/TD//Z', 'base64');
const WEBP = Buffer.from('UklGRjoAAABXRUJQVlA4IC4AAACwAQCdASoEAAQAAUAmJaACdLoABDAAAP7x3I/4DdfFtMv/vYL/3YL/3YL/WwAA', 'base64');
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><script>alert(1)</script></svg>');
const HTML = Buffer.from('<!doctype html><title>not an image</title>');
const GIF = Buffer.from('GIF89a\x04\x00\x04\x00\x00\x00\x00;', 'latin1');
/** The same image padded with trailing bytes, which every decoder ignores, to an exact size. */
const padded = (image: Buffer, size: number) => Buffer.concat([image, Buffer.alloc(size - image.length)]);

const tempDir = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'auditorcillo-icons-'));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
};
const serve = (bytes: Buffer, init: ResponseInit = { status: 200 }) => vi.fn<typeof fetch>(async () => new Response(new Uint8Array(bytes), init));
const mint = (url: string, iconUrl: string | undefined, over: Record<string, unknown> = {}): { url: string; online: boolean; iconUrl?: string } => ({ url, online: true, ...(iconUrl ? { iconUrl } : {}), ...over });

describe('iconExtension', () => {
  it('names PNG, JPEG and WebP by their magic bytes', () => {
    expect(iconExtension(PNG)).toBe('png');
    expect(iconExtension(JPEG)).toBe('jpg');
    expect(iconExtension(WEBP)).toBe('webp');
  });

  it('refuses SVG, HTML, GIF, other RIFF files, truncated headers and nothing at all', () => {
    for (const bytes of [SVG, HTML, GIF, Buffer.from('RIFF\x04\x00\x00\x00WAVEfmt ', 'latin1'), PNG.subarray(0, 7), JPEG.subarray(0, 2), WEBP.subarray(0, 11), Buffer.alloc(0)]) {
      expect(iconExtension(bytes)).toBeUndefined();
    }
  });
});

describe('iconId', () => {
  it('is a fixed-length hex name derived from the mint URL, whatever the URL holds', () => {
    expect(iconId('https://mint.example.com')).toBe(iconId('https://mint.example.com'));
    expect(iconId('https://mint.example.com')).not.toBe(iconId('https://mint.example.org'));
    for (const url of ['https://mint.example.com', 'https://a/../../etc/passwd', 'https://a/%2e%2e/%00', '../../x', '']) expect(iconId(url)).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('localizeIcons', () => {
  it('stores PNG, JPEG and WebP as icons/<id>.<ext> and points the mint at that local path', async () => {
    const dir = await tempDir();
    const mints = [mint('https://a', 'https://cdn.example.com/a'), mint('https://b', 'https://cdn.example.com/b'), mint('https://c', 'https://cdn.example.com/c')];
    const files = new Map([['https://cdn.example.com/a', PNG], ['https://cdn.example.com/b', JPEG], ['https://cdn.example.com/c', WEBP]]);
    await localizeIcons(mints, dir, { fetch: vi.fn<typeof fetch>(async (input) => new Response(files.get(String(input)))) });
    expect(mints.map((m) => m.iconUrl)).toEqual([`icons/${iconId('https://a')}.png`, `icons/${iconId('https://b')}.jpg`, `icons/${iconId('https://c')}.webp`]);
    for (const m of mints) expect(isLocalIcon(m.iconUrl)).toBe(true);
    expect(await readFile(join(dir, `${iconId('https://a')}.png`))).toEqual(PNG);
    expect(await readFile(join(dir, `${iconId('https://b')}.jpg`))).toEqual(JPEG);
    expect((await readdir(dir)).sort()).toHaveLength(3);
  });

  it('treats curated and discovered mints exactly the same', async () => {
    const dir = await tempDir();
    const mints = [mint('https://curated', 'https://cdn.example.com/a'), mint('https://found', 'https://cdn.example.com/a', { discovered: true })];
    await localizeIcons(mints, dir, { fetch: serve(PNG) });
    expect(mints.map((m) => isLocalIcon(m.iconUrl))).toEqual([true, true]);
  });

  it('asks with a short timeout and refuses to follow any redirect', async () => {
    const dir = await tempDir();
    const fetcher = serve(PNG);
    await localizeIcons([mint('https://a', 'https://cdn.example.com/a')], dir, { fetch: fetcher });
    const init = fetcher.mock.calls[0][1]!;
    expect(init.redirect).toBe('error');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(ICON_TIMEOUT_MS).toBeLessThanOrEqual(5_000);
  });

  it('omits the icon of a redirect, which the fetch refuses', async () => {
    const dir = await tempDir();
    const m = mint('https://a', 'https://cdn.example.com/a');
    await localizeIcons([m], dir, { fetch: vi.fn<typeof fetch>(async () => { throw new TypeError('fetch failed: unexpected redirect'); }) });
    expect(m).not.toHaveProperty('iconUrl');
    expect(await readdir(dir)).toEqual([]);
  });

  it('never fetches an icon URL that is not a public https URL', async () => {
    const dir = await tempDir();
    const fetcher = serve(PNG);
    const bad = ['http://cdn.example.com/a.png', 'https://localhost/a.png', 'https://127.0.0.1/a.png', 'https://10.0.0.5/a.png', 'https://169.254.169.254/latest', 'https://user:pw@cdn.example.com/a.png', 'data:image/png;base64,AAAA', 'icons/0123456789abcdef.png', 'file:///etc/passwd'];
    const mints = bad.map((u, i) => mint(`https://m${i}`, u));
    await localizeIcons(mints, dir, { fetch: fetcher });
    expect(fetcher).not.toHaveBeenCalled();
    for (const m of mints) expect(m).not.toHaveProperty('iconUrl');
  });

  it('refuses SVG and HTML whatever the Content-Type claims, and unknown formats', async () => {
    const dir = await tempDir();
    for (const body of [SVG, HTML, GIF, Buffer.alloc(0)]) {
      const m = mint('https://a', 'https://cdn.example.com/icon.png');
      await localizeIcons([m], dir, { fetch: serve(body, { status: 200, headers: { 'content-type': 'image/png' } }) });
      expect(m).not.toHaveProperty('iconUrl');
    }
    expect(await readdir(dir)).toEqual([]);
  });

  it('accepts an icon of exactly the byte cap and refuses one byte more', async () => {
    const dir = await tempDir();
    const at = mint('https://a', 'https://cdn.example.com/a');
    const over = mint('https://b', 'https://cdn.example.com/b');
    await localizeIcons([at], dir, { fetch: serve(padded(PNG, ICON_MAX_BYTES)) });
    await localizeIcons([over], dir, { fetch: serve(padded(PNG, ICON_MAX_BYTES + 1)) });
    expect(ICON_MAX_BYTES).toBe(256 * 1024);
    expect(isLocalIcon(at.iconUrl)).toBe(true);
    expect(over).not.toHaveProperty('iconUrl');
  });

  it('stops reading a huge body as soon as it passes the cap', async () => {
    const dir = await tempDir();
    let pulled = 0;
    const chunk = padded(PNG, 16 * 1024);
    const body = new ReadableStream<Uint8Array>({ pull(ctl) { pulled++; ctl.enqueue(chunk); } });
    const m = mint('https://a', 'https://cdn.example.com/a');
    await localizeIcons([m], dir, { fetch: vi.fn<typeof fetch>(async () => new Response(body)) });
    expect(m).not.toHaveProperty('iconUrl');
    const capChunks = Math.ceil(ICON_MAX_BYTES / chunk.byteLength);
    expect(pulled).toBeGreaterThan(capChunks); // it had to pass the cap
    expect(pulled).toBeLessThanOrEqual(capChunks + 4); // the stream queue may run a few ahead
  });

  it('omits the icon on an error status, a failed request or a body that never ends, without failing the run', async () => {
    const dir = await tempDir();
    const hang = vi.fn<typeof fetch>((_input, init) => new Promise((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason))));
    for (const fetcher of [serve(PNG, { status: 404 }), vi.fn<typeof fetch>(async () => { throw new Error('ECONNRESET'); }), hang]) {
      const m = mint('https://a', 'https://cdn.example.com/a');
      await expect(localizeIcons([m], dir, { fetch: fetcher, timeoutMs: 30 })).resolves.toBeUndefined();
      expect(m).not.toHaveProperty('iconUrl');
    }
  });

  it('keeps one mint failing from taking the others down', async () => {
    const dir = await tempDir();
    const mints = [mint('https://bad', 'https://cdn.example.com/bad'), mint('https://good', 'https://cdn.example.com/good')];
    const fetcher = vi.fn<typeof fetch>(async (input) => (String(input).endsWith('/bad') ? new Response(SVG) : new Response(PNG)));
    await localizeIcons(mints, dir, { fetch: fetcher });
    expect(mints[0]).not.toHaveProperty('iconUrl');
    expect(isLocalIcon(mints[1].iconUrl)).toBe(true);
  });

  it('names the file after a hash, so a hostile mint URL cannot move it out of the folder', async () => {
    const dir = await tempDir();
    await mkdir(join(dir, 'inner'));
    const m = mint('https://a/../../../etc/passwd?x=../../y', 'https://cdn.example.com/a');
    await localizeIcons([m], join(dir, 'inner'), { fetch: serve(PNG) });
    expect(isLocalIcon(m.iconUrl)).toBe(true);
    expect(await readdir(dir)).toEqual(['inner']);
    expect(await readdir(join(dir, 'inner'))).toEqual([`${iconId(m.url)}.png`]);
  });

  it('creates the folder when it does not exist, even if no mint has an icon', async () => {
    const dir = join(await tempDir(), 'icons');
    await localizeIcons([mint('https://a', undefined)], dir, { fetch: serve(PNG) });
    expect(await readdir(dir)).toEqual([]);
  });

  describe('when the download fails but the mint is still ranked', () => {
    const withLocalIcon = async (url: string) => {
      const dir = await tempDir();
      await writeFile(join(dir, `${iconId(url)}.png`), PNG);
      return dir;
    };

    it('keeps the last good icon if the mint still declares an icon that now fails or is invalid', async () => {
      const dir = await withLocalIcon('https://a');
      for (const fetcher of [vi.fn<typeof fetch>(async () => { throw new Error('boom'); }), serve(SVG), serve(PNG, { status: 503 })]) {
        const m = mint('https://a', 'https://cdn.example.com/a');
        await localizeIcons([m], dir, { fetch: fetcher });
        expect(m.iconUrl).toBe(`icons/${iconId('https://a')}.png`);
      }
    });

    it('keeps it while the mint is offline, since an offline mint declares nothing', async () => {
      const dir = await withLocalIcon('https://a');
      const m = mint('https://a', undefined, { online: false });
      await localizeIcons([m], dir, { fetch: serve(PNG) });
      expect(m.iconUrl).toBe(`icons/${iconId('https://a')}.png`);
    });

    it('drops it once an online mint declares no icon any more', async () => {
      const dir = await withLocalIcon('https://a');
      const m = mint('https://a', undefined);
      await localizeIcons([m], dir, { fetch: serve(PNG) });
      expect(m).not.toHaveProperty('iconUrl');
    });

    it('replaces it by the new icon, whatever its format', async () => {
      const dir = await withLocalIcon('https://a');
      const m = mint('https://a', 'https://cdn.example.com/a');
      await localizeIcons([m], dir, { fetch: serve(JPEG) });
      expect(m.iconUrl).toBe(`icons/${iconId('https://a')}.jpg`);
      await pruneIcons(dir, [m]);
      expect(await readdir(dir)).toEqual([`${iconId('https://a')}.jpg`]);
    });

    it('has nothing to keep for a mint that never had an icon', async () => {
      const dir = await tempDir();
      const m = mint('https://a', 'https://cdn.example.com/a');
      await localizeIcons([m], dir, { fetch: serve(SVG) });
      expect(m).not.toHaveProperty('iconUrl');
    });
  });
});

describe('pruneIcons', () => {
  it('deletes the icons no ranked mint points to and keeps the rest', async () => {
    const dir = await tempDir();
    const keep = `${iconId('https://a')}.png`;
    for (const name of [keep, `${iconId('https://gone')}.png`, `${iconId('https://gone')}.webp`, 'stray.txt']) await writeFile(join(dir, name), 'x');
    await pruneIcons(dir, [{ iconUrl: `icons/${keep}` }, { iconUrl: undefined }, { iconUrl: 'https://cdn.example.com/a.png' }]);
    expect(await readdir(dir)).toEqual([keep]);
  });

  it('leaves subfolders alone and does nothing when the folder does not exist', async () => {
    const dir = await tempDir();
    await mkdir(join(dir, 'sub'));
    await pruneIcons(dir, []);
    expect(await readdir(dir)).toEqual(['sub']);
    await expect(pruneIcons(join(dir, 'missing'), [])).resolves.toBeUndefined();
  });
});
