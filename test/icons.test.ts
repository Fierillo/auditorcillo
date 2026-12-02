import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { ICON_MAX_BYTES, ICON_MAX_DIMENSION, ICON_RUN_MAX_BYTES, ICON_TIMEOUT_MS, iconExtension, iconId, iconSize, localizeIcons, pruneIcons } from '../src/icons.ts';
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

/** Minimal headers for images of any size: only what the size check reads, so they are not meant to be decoded. */
const png = (width: number, height: number) => {
  const b = Buffer.alloc(33);
  Buffer.from('\x89PNG\r\n\x1a\n', 'latin1').copy(b);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'latin1');
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  b.set([8, 2, 0, 0, 0], 24);
  return b;
};
const jpeg = (width: number, height: number, marker = 0xc0) => Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0,
  0xff, marker, 0, 17, 8, height >> 8, height & 255, width >> 8, width & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1,
]);
const riff = (fourcc: string, data: Buffer) => {
  const head = Buffer.alloc(20);
  head.write('RIFF', 0, 'latin1');
  head.writeUInt32LE(12 + data.length, 4);
  head.write('WEBP', 8, 'latin1');
  head.write(fourcc, 12, 'latin1');
  head.writeUInt32LE(data.length, 16);
  return Buffer.concat([head, data]);
};
const webpLossy = (width: number, height: number) => {
  const d = Buffer.alloc(10);
  d.set([0x30, 1, 0, 0x9d, 1, 0x2a], 0);
  d.writeUInt16LE(width, 6);
  d.writeUInt16LE(height, 8);
  return riff('VP8 ', d);
};
const webpLossless = (width: number, height: number) => {
  const d = Buffer.alloc(5);
  d[0] = 0x2f;
  d.writeUInt32LE(((width - 1) | ((height - 1) << 14)) >>> 0, 1);
  return riff('VP8L', d);
};
const webpExtended = (width: number, height: number) => {
  const d = Buffer.alloc(10);
  d.writeUIntLE(width - 1, 4, 3);
  d.writeUIntLE(height - 1, 7, 3);
  return riff('VP8X', d);
};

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
  it('is a fixed-length hex name derived from the icon URL, whatever the URL holds', () => {
    expect(iconId('https://cdn.example.com/a')).toBe(iconId('https://cdn.example.com/a'));
    expect(iconId('https://cdn.example.com/a')).not.toBe(iconId('https://cdn.example.com/b'));
    for (const url of ['https://cdn.example.com/a', 'https://a/../../etc/passwd', 'https://a/%2e%2e/%00', '../../x', '']) expect(iconId(url)).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('iconSize', () => {
  it('reads the real width and height from PNG, JPEG and WebP headers', () => {
    expect(iconSize(PNG)).toEqual({ width: 4, height: 4 });
    expect(iconSize(JPEG)).toEqual({ width: 4, height: 4 });
    expect(iconSize(WEBP)).toEqual({ width: 4, height: 4 });
    expect(iconSize(png(1080, 720))).toEqual({ width: 1080, height: 720 });
    for (const marker of [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc9, 0xcf]) expect(iconSize(jpeg(640, 480, marker)), marker.toString(16)).toEqual({ width: 640, height: 480 });
    expect(iconSize(webpLossy(300, 200))).toEqual({ width: 300, height: 200 });
    expect(iconSize(webpLossless(1080, 1000))).toEqual({ width: 1080, height: 1000 });
    expect(iconSize(webpExtended(2048, 1))).toEqual({ width: 2048, height: 1 });
  });

  it('skips JPEG filler bytes and segments that come before the frame header', () => {
    const base = jpeg(10, 20);
    expect(iconSize(Buffer.concat([base.subarray(0, 2), Buffer.from([0xff]), base.subarray(2)]))).toEqual({ width: 10, height: 20 });
  });

  it('accepts the largest side and refuses anything above ICON_MAX_DIMENSION', () => {
    expect(ICON_MAX_DIMENSION).toBe(2048);
    for (const make of [png, jpeg, webpLossy, webpLossless, webpExtended]) {
      expect(iconSize(make(2048, 2048))).toEqual({ width: 2048, height: 2048 });
      expect(iconSize(make(2049, 10)), make.name).toBeUndefined();
      expect(iconSize(make(10, 2049)), make.name).toBeUndefined();
    }
    expect(iconSize(png(0xffffffff, 1))).toBeUndefined();
  });

  it('refuses a side of zero', () => {
    for (const make of [png, jpeg, webpLossy]) {
      expect(iconSize(make(0, 10)), make.name).toBeUndefined();
      expect(iconSize(make(10, 0)), make.name).toBeUndefined();
    }
  });

  it('refuses corrupt or truncated headers and files that are not images', () => {
    const lossless = webpLossless(10, 10);
    const bad = [
      png(10, 10).subarray(0, 23), // cut inside the IHDR
      png(10, 10).subarray(0, 8), // only the signature
      Buffer.concat([png(10, 10).subarray(0, 12), Buffer.from('IDAT'), png(10, 10).subarray(16)]), // first chunk is not IHDR
      (() => { const b = Buffer.from(png(10, 10)); b.writeUInt32BE(12, 8); return b; })(), // IHDR of the wrong length
      jpeg(10, 10).subarray(0, 26), // cut before the frame header
      jpeg(10, 10).subarray(0, 3),
      Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 2]), Buffer.alloc(20)]), // scan data with no frame header
      Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 1]), Buffer.alloc(30)]), // segment length below 2
      Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(30, 0x41)]), // not a marker
      webpLossy(10, 10).subarray(0, 29),
      webpLossless(10, 10).subarray(0, 24),
      webpExtended(10, 10).subarray(0, 29),
      Buffer.concat([webpLossy(10, 10).subarray(0, 23), Buffer.from([0, 0, 0]), webpLossy(10, 10).subarray(26)]), // wrong VP8 start code
      Buffer.concat([lossless.subarray(0, 20), Buffer.from([0x2e]), lossless.subarray(21)]), // wrong VP8L signature
      riff('ANIM', Buffer.alloc(20)),
      riff('VP8Z', Buffer.alloc(20)),
      SVG, HTML, GIF, Buffer.alloc(0),
    ];
    for (const [i, bytes] of bad.entries()) expect(iconSize(bytes), `bad[${i}]`).toBeUndefined();
  });

  it('accepts every icon already committed in site/icons', async () => {
    const dir = new URL('../site/icons/', import.meta.url);
    const names = (await readdir(dir)).filter((n) => isLocalIcon(`icons/${n}`));
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      const size = iconSize(await readFile(new URL(name, dir)));
      expect(size, name).toBeDefined();
      expect(size!.width, name).toBeLessThanOrEqual(ICON_MAX_DIMENSION);
      expect(size!.height, name).toBeLessThanOrEqual(ICON_MAX_DIMENSION);
    }
  });
});

const ICON = (name: string) => `https://cdn.example.com/${name}`;
const savedAs = (iconUrl: string, ext: string) => `${iconId(iconUrl)}.${ext}`;

describe('localizeIcons', () => {
  it('stores PNG, JPEG and WebP as icons/<id>.<ext> named after the icon URL and points the mint at that local path', async () => {
    const dir = await tempDir();
    const mints = [mint('https://a', ICON('a')), mint('https://b', ICON('b')), mint('https://c', ICON('c'))];
    const files = new Map([[ICON('a'), PNG], [ICON('b'), JPEG], [ICON('c'), WEBP]]);
    await localizeIcons(mints, dir, { fetch: vi.fn<typeof fetch>(async (input) => new Response(files.get(String(input)))) });
    expect(mints.map((m) => m.iconUrl)).toEqual([`icons/${savedAs(ICON('a'), 'png')}`, `icons/${savedAs(ICON('b'), 'jpg')}`, `icons/${savedAs(ICON('c'), 'webp')}`]);
    for (const m of mints) expect(isLocalIcon(m.iconUrl)).toBe(true);
    expect(await readFile(join(dir, savedAs(ICON('a'), 'png')))).toEqual(PNG);
    expect(await readFile(join(dir, savedAs(ICON('b'), 'jpg')))).toEqual(JPEG);
    expect((await readdir(dir)).sort()).toHaveLength(3);
  });

  it('treats curated and discovered mints exactly the same', async () => {
    const dir = await tempDir();
    const mints = [mint('https://curated', ICON('a')), mint('https://found', ICON('a'), { discovered: true })];
    await localizeIcons(mints, dir, { fetch: serve(PNG) });
    expect(mints.map((m) => isLocalIcon(m.iconUrl))).toEqual([true, true]);
    expect(await readdir(dir)).toHaveLength(1);
  });

  it('asks with a short timeout and refuses to follow any redirect', async () => {
    const dir = await tempDir();
    const fetcher = serve(PNG);
    await localizeIcons([mint('https://a', ICON('a'))], dir, { fetch: fetcher });
    const init = fetcher.mock.calls[0][1]!;
    expect(init.redirect).toBe('error');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(ICON_TIMEOUT_MS).toBeLessThanOrEqual(5_000);
  });

  it('omits the icon of a redirect, which the fetch refuses', async () => {
    const dir = await tempDir();
    const m = mint('https://a', ICON('a'));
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
      const m = mint('https://a', ICON('icon.png'));
      await localizeIcons([m], dir, { fetch: serve(body, { status: 200, headers: { 'content-type': 'image/png' } }) });
      expect(m).not.toHaveProperty('iconUrl');
    }
    expect(await readdir(dir)).toEqual([]);
  });

  it('refuses corrupt images and ones wider or taller than ICON_MAX_DIMENSION, and accepts exactly that size', async () => {
    const dir = await tempDir();
    const cases: Array<[string, Buffer, boolean]> = [
      ['png 2048', png(2048, 2048), true],
      ['jpeg 2048', jpeg(2048, 2048), true],
      ['webp 2048', webpLossless(2048, 2048), true],
      ['png wide', png(2049, 16), false],
      ['png tall', png(16, 2049), false],
      ['jpeg wide', jpeg(5000, 5000), false],
      ['webp huge', webpExtended(16384, 16384), false],
      ['png zero', png(0, 16), false],
      ['png truncated', png(16, 16).subarray(0, 20), false],
      ['jpeg without a frame', Buffer.from([0xff, 0xd8, 0xff, 0xd9]), false],
    ];
    for (const [name, bytes, ok] of cases) {
      const m = mint(`https://${name.replace(/\W/g, '')}`, ICON(name.replace(/\W/g, '')));
      await localizeIcons([m], dir, { fetch: serve(bytes) });
      expect(isLocalIcon(m.iconUrl), name).toBe(ok);
    }
  });

  it('accepts an icon of exactly the byte cap and refuses one byte more', async () => {
    const dir = await tempDir();
    const at = mint('https://a', ICON('a'));
    const over = mint('https://b', ICON('b'));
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
    const m = mint('https://a', ICON('a'));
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
      const m = mint('https://a', ICON('a'));
      await expect(localizeIcons([m], dir, { fetch: fetcher, timeoutMs: 30 })).resolves.toBeUndefined();
      expect(m).not.toHaveProperty('iconUrl');
    }
  });

  it('keeps one mint failing from taking the others down', async () => {
    const dir = await tempDir();
    const mints = [mint('https://bad', ICON('bad')), mint('https://good', ICON('good'))];
    const fetcher = vi.fn<typeof fetch>(async (input) => (String(input).endsWith('/bad') ? new Response(SVG) : new Response(PNG)));
    await localizeIcons(mints, dir, { fetch: fetcher });
    expect(mints[0]).not.toHaveProperty('iconUrl');
    expect(isLocalIcon(mints[1].iconUrl)).toBe(true);
  });

  it('names the file after a hash, so a hostile icon URL cannot move it out of the folder', async () => {
    const dir = await tempDir();
    await mkdir(join(dir, 'inner'));
    const declared = ICON('a/../../../etc/passwd?x=../../y');
    const m = mint('https://a', declared);
    await localizeIcons([m], join(dir, 'inner'), { fetch: serve(PNG) });
    expect(isLocalIcon(m.iconUrl)).toBe(true);
    expect(await readdir(dir)).toEqual(['inner']);
    expect(await readdir(join(dir, 'inner'))).toEqual([savedAs(declared, 'png')]);
  });

  it('creates the folder when it does not exist, even if no mint has an icon', async () => {
    const dir = join(await tempDir(), 'icons');
    await localizeIcons([mint('https://a', undefined)], dir, { fetch: serve(PNG) });
    expect(await readdir(dir)).toEqual([]);
  });

  describe('the file already saved for an icon URL', () => {
    it('is reused without any request, even if the mint now serves other bytes at that URL', async () => {
      const dir = await tempDir();
      const file = savedAs(ICON('a'), 'png');
      await writeFile(join(dir, file), PNG);
      const m = mint('https://a', ICON('a'));
      const fetcher = serve(padded(JPEG, 1000));
      await localizeIcons([m], dir, { fetch: fetcher });
      expect(fetcher).not.toHaveBeenCalled();
      expect(m.iconUrl).toBe(`icons/${file}`);
      expect(await readFile(join(dir, file))).toEqual(PNG);
      expect(await readdir(dir)).toEqual([file]);
    });

    it('is reused in any of the three formats, and by every mint that declares the same icon URL', async () => {
      const dir = await tempDir();
      await writeFile(join(dir, savedAs(ICON('w'), 'webp')), WEBP);
      const fetcher = serve(PNG);
      const mints = [mint('https://a', ICON('w')), mint('https://b', ICON('w'))];
      await localizeIcons(mints, dir, { fetch: fetcher });
      expect(fetcher).not.toHaveBeenCalled();
      expect(mints.map((m) => m.iconUrl)).toEqual([`icons/${savedAs(ICON('w'), 'webp')}`, `icons/${savedAs(ICON('w'), 'webp')}`]);
    });

    it('is not looked for under another name: stray files and other URLs trigger a download', async () => {
      const dir = await tempDir();
      await writeFile(join(dir, `${iconId(ICON('a'))}.gif`), PNG);
      await writeFile(join(dir, `${iconId(ICON('a'))}.png.bak`), PNG);
      const fetcher = serve(JPEG);
      const m = mint('https://a', ICON('a'));
      await localizeIcons([m], dir, { fetch: fetcher });
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(m.iconUrl).toBe(`icons/${savedAs(ICON('a'), 'jpg')}`);
    });

    it('is not reused when the mint announces another icon URL: the new one is downloaded and the old file is pruned', async () => {
      const dir = await tempDir();
      await writeFile(join(dir, savedAs(ICON('old'), 'png')), PNG);
      const m = mint('https://a', ICON('new'));
      const fetcher = serve(JPEG);
      await localizeIcons([m], dir, { fetch: fetcher, previous: [{ url: 'https://a', iconUrl: `icons/${savedAs(ICON('old'), 'png')}` }] });
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(m.iconUrl).toBe(`icons/${savedAs(ICON('new'), 'jpg')}`);
      await pruneIcons(dir, [m]);
      expect(await readdir(dir)).toEqual([savedAs(ICON('new'), 'jpg')]);
    });
  });

  describe('the total of new icon bytes in one run', () => {
    const full = () => padded(PNG, ICON_MAX_BYTES);
    const slots = ICON_RUN_MAX_BYTES / ICON_MAX_BYTES;

    it('is one constant next to the per-icon cap, and at least one icon fits in it', () => {
      expect(ICON_RUN_MAX_BYTES).toBe(1024 * 1024);
      expect(slots).toBeGreaterThanOrEqual(1);
    });

    it('stops saving once the run reached it, best ranked mints first, and keeps the rest without an icon', async () => {
      const dir = await tempDir();
      const mints = Array.from({ length: slots + 2 }, (_, i) => mint(`https://m${i}`, ICON(`i${i}`)));
      await localizeIcons(mints, dir, { fetch: serve(full()) });
      expect(mints.map((m) => isLocalIcon(m.iconUrl))).toEqual([...Array(slots).fill(true), false, false]);
      expect(await readdir(dir)).toHaveLength(slots);
    });

    it('does not count icons already on disk or two mints sharing one icon URL', async () => {
      const dir = await tempDir();
      for (let i = 0; i < slots + 3; i++) await writeFile(join(dir, savedAs(ICON(`c${i}`), 'png')), PNG);
      const cached = Array.from({ length: slots + 3 }, (_, i) => mint(`https://c${i}`, ICON(`c${i}`)));
      const fresh = Array.from({ length: slots }, (_, i) => mint(`https://f${i}`, ICON(`f${i}`)));
      const twin = mint('https://twin', ICON('f0'));
      const mints = [...cached, ...fresh, twin];
      const fetcher = serve(full());
      await localizeIcons(mints, dir, { fetch: fetcher });
      expect(fetcher).toHaveBeenCalledTimes(slots);
      expect(mints.every((m) => isLocalIcon(m.iconUrl))).toBe(true);
    });

    it('keeps the last good icon of a mint that missed the cap', async () => {
      const dir = await tempDir();
      await writeFile(join(dir, savedAs(ICON('old'), 'png')), PNG);
      const mints = [...Array.from({ length: slots }, (_, i) => mint(`https://m${i}`, ICON(`i${i}`))), mint('https://last', ICON('new'))];
      await localizeIcons(mints, dir, { fetch: serve(full()), previous: [{ url: 'https://last', iconUrl: `icons/${savedAs(ICON('old'), 'png')}` }] });
      expect(mints.at(-1)!.iconUrl).toBe(`icons/${savedAs(ICON('old'), 'png')}`);
    });
  });

  describe('when there is no new icon but the mint is still ranked', () => {
    const OLD = ICON('old');
    const withLocalIcon = async () => {
      const dir = await tempDir();
      await writeFile(join(dir, savedAs(OLD, 'png')), PNG);
      return { dir, previous: [{ url: 'https://a', iconUrl: `icons/${savedAs(OLD, 'png')}` }] };
    };

    it('keeps the last good icon if the mint declares an icon that now fails or is invalid', async () => {
      const { dir, previous } = await withLocalIcon();
      for (const fetcher of [vi.fn<typeof fetch>(async () => { throw new Error('boom'); }), serve(SVG), serve(PNG, { status: 503 }), serve(png(4096, 4096))]) {
        const m = mint('https://a', ICON('new'));
        await localizeIcons([m], dir, { fetch: fetcher, previous });
        expect(m.iconUrl).toBe(`icons/${savedAs(OLD, 'png')}`);
      }
    });

    it('keeps it while the mint is offline, since an offline mint declares nothing', async () => {
      const { dir, previous } = await withLocalIcon();
      const m = mint('https://a', undefined, { online: false });
      await localizeIcons([m], dir, { fetch: serve(PNG), previous });
      expect(m.iconUrl).toBe(`icons/${savedAs(OLD, 'png')}`);
    });

    it('drops it once an online mint declares no icon any more', async () => {
      const { dir, previous } = await withLocalIcon();
      const m = mint('https://a', undefined);
      await localizeIcons([m], dir, { fetch: serve(PNG), previous });
      expect(m).not.toHaveProperty('iconUrl');
    });

    it('replaces it by the new icon, whatever its format', async () => {
      const { dir, previous } = await withLocalIcon();
      const m = mint('https://a', ICON('new'));
      await localizeIcons([m], dir, { fetch: serve(JPEG), previous });
      expect(m.iconUrl).toBe(`icons/${savedAs(ICON('new'), 'jpg')}`);
      await pruneIcons(dir, [m]);
      expect(await readdir(dir)).toEqual([savedAs(ICON('new'), 'jpg')]);
    });

    it('has nothing to keep for a mint that never had an icon, or whose previous file is gone or not a local icon', async () => {
      const dir = await tempDir();
      for (const previous of [[], [{ url: 'https://a', iconUrl: `icons/${savedAs(OLD, 'png')}` }], [{ url: 'https://a', iconUrl: 'https://cdn.example.com/x.png' }], [{ url: 'https://a', iconUrl: '../../etc/passwd' }]]) {
        const m = mint('https://a', ICON('new'));
        await localizeIcons([m], dir, { fetch: serve(SVG), previous });
        expect(m).not.toHaveProperty('iconUrl');
      }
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
