// Mint icons the page serves itself: downloaded here, checked by their bytes, and stored under site/icons.
// Every mint goes through the same steps, curated or discovered, so visitors' browsers never contact a mint's host for an image.
import { createHash } from 'node:crypto';
import { mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { isLocalIcon } from '../site/urls.js';
import { writeAtomic } from './audit.ts';
import { cappedFetch } from './cashu.ts';
import { publicHttpsUrl } from './probe.ts';

/** More than any icon needs, little enough to commit for every mint. */
export const ICON_MAX_BYTES = 256 * 1024;
/** The new icon bytes one run may add to the repo, however many mints or icon URLs change at once. */
export const ICON_RUN_MAX_BYTES = 1024 * 1024;
export const ICON_TIMEOUT_MS = 5_000;
/** The widest or tallest an icon may be, in pixels: a logo needs far less, and a huge canvas costs the visitor's browser. */
export const ICON_MAX_DIMENSION = 2048;

type IconMint = { url: string; online: boolean; iconUrl?: string };
type Options = {
  fetch?: typeof fetch;
  timeoutMs?: number;
  /** The last ranking: its local icon of each mint is the one to keep when no new icon can be saved. */
  previous?: ReadonlyArray<{ url: string; iconUrl?: string }>;
};
type Icon = { bytes: Uint8Array; ext: 'png' | 'jpg' | 'webp' };

/** The file name stem of an icon: a hash of the icon URL the mint announced, so no URL can steer the path and a new URL is a new file. */
export const iconId = (iconUrl: string) => createHash('sha256').update(iconUrl).digest('hex').slice(0, 16);

const startsWith = (bytes: Uint8Array, at: number, magic: string) => magic.length + at <= bytes.length && [...magic].every((c, i) => bytes[at + i] === c.charCodeAt(0));

/** The extension for PNG, JPEG and WebP by their magic bytes; anything else (SVG, HTML, GIF...) is undefined. */
export function iconExtension(bytes: Uint8Array): Icon['ext'] | undefined {
  if (startsWith(bytes, 0, '\x89PNG\r\n\x1a\n')) return 'png';
  if (startsWith(bytes, 0, '\xff\xd8\xff')) return 'jpg';
  if (startsWith(bytes, 0, 'RIFF') && startsWith(bytes, 8, 'WEBP')) return 'webp';
  return undefined;
}

type Size = { width: number; height: number };
const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** PNG: the first chunk is IHDR (13 bytes), with width and height right after its name. */
function pngSize(bytes: Uint8Array): Size | undefined {
  if (bytes.length < 24 || !startsWith(bytes, 12, 'IHDR') || view(bytes).getUint32(8) !== 13) return undefined;
  return { width: view(bytes).getUint32(16), height: view(bytes).getUint32(20) };
}

/** A JPEG start-of-frame marker: SOF0 to SOF15 except the table, JPG and arithmetic-conditioning markers (C4, C8, CC). */
const isFrameMarker = (marker: number) => marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;

/** JPEG: walks the segments to the start-of-frame, which holds the height and then the width. Image data before it is corrupt. */
function jpegSize(bytes: Uint8Array): Size | undefined {
  const v = view(bytes);
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return undefined;
    const marker = bytes[at + 1];
    if (marker === 0xff) { at += 1; continue; } // filler
    if (marker === 0xda || marker === 0xd9) return undefined; // scan data or end with no frame header
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { at += 2; continue; } // no length
    const length = v.getUint16(at + 2);
    if (length < 2) return undefined;
    if (isFrameMarker(marker)) return length >= 8 && at + 9 <= bytes.length ? { height: v.getUint16(at + 5), width: v.getUint16(at + 7) } : undefined;
    at += 2 + length;
  }
  return undefined;
}

/** WebP: the first chunk is lossy VP8, lossless VP8L or extended VP8X, each with its own width and height layout. */
function webpSize(bytes: Uint8Array): Size | undefined {
  if (bytes.length < 25) return undefined;
  const v = view(bytes);
  if (startsWith(bytes, 12, 'VP8 ')) {
    if (bytes.length < 30 || bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return undefined;
    return { width: v.getUint16(26, true) & 0x3fff, height: v.getUint16(28, true) & 0x3fff };
  }
  if (startsWith(bytes, 12, 'VP8L')) {
    if (bytes[20] !== 0x2f) return undefined;
    const bits = v.getUint32(21, true);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (startsWith(bytes, 12, 'VP8X')) {
    if (bytes.length < 30) return undefined;
    return { width: (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)) + 1, height: (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)) + 1 };
  }
  return undefined;
}

/** The real width and height from the image header, or undefined when it is not PNG, JPEG or WebP, is corrupt or cut short,
 * or a side is 0 or above `ICON_MAX_DIMENSION`. Reads headers only; no decoder runs on what a mint sends. */
export function iconSize(bytes: Uint8Array): Size | undefined {
  const ext = iconExtension(bytes);
  const size = ext === 'png' ? pngSize(bytes) : ext === 'jpg' ? jpegSize(bytes) : ext === 'webp' ? webpSize(bytes) : undefined;
  const fits = (side: number) => side > 0 && side <= ICON_MAX_DIMENSION;
  return size && fits(size.width) && fits(size.height) ? size : undefined;
}

/** The icon's bytes and extension, or undefined: a failure, too big or not a PNG/JPEG/WebP of a sane size. */
async function download(url: string, fetcher: typeof fetch, timeoutMs: number): Promise<Icon | undefined> {
  const res = await cappedFetch(fetcher, ICON_MAX_BYTES)(url, { redirect: 'error', signal: AbortSignal.timeout(timeoutMs) }); // a longer body fails to read
  if (!res.ok) return undefined;
  const bytes = new Uint8Array(await res.arrayBuffer());
  const ext = iconExtension(bytes);
  return ext && iconSize(bytes) ? { bytes, ext } : undefined;
}

/** Replaces each mint's remote `iconUrl` by the local `icons/<id>.<ext>` saved in `dir`, or removes it.
 * A file already saved for that icon URL is reused without any request, so a mint cannot make a run rewrite its icon;
 * only a missing file is downloaded, and one run saves at most `ICON_RUN_MAX_BYTES` of new icons, best ranked mints first.
 * When there is no new icon the last good one stays, unless the mint answered and declares no icon any more;
 * a mint without a good icon just has none, and the run goes on. */
export async function localizeIcons(mints: IconMint[], dir: string, { fetch: fetcher = globalThis.fetch, timeoutMs = ICON_TIMEOUT_MS, previous = [] }: Options = {}): Promise<void> {
  await mkdir(dir, { recursive: true });
  const saved = new Set((await readdir(dir)).filter((name) => isLocalIcon(`icons/${name}`)));
  const savedFor = (id: string) => [...saved].find((name) => name.startsWith(`${id}.`));
  const lastGood = new Map(previous.map((m) => [m.url, m.iconUrl]));
  const downloads = new Map<string, Promise<Icon | undefined>>(); // one request per icon URL, however many mints share it
  const wanted = await Promise.all(
    mints.map(async (m) => {
      const url = publicHttpsUrl(m.iconUrl);
      if (!url) return undefined;
      const id = iconId(url);
      if (savedFor(id)) return { id };
      if (!downloads.has(id)) downloads.set(id, download(url, fetcher, timeoutMs).catch(() => undefined));
      return { id, icon: await downloads.get(id) };
    }),
  );
  let spent = 0;
  for (const [i, m] of mints.entries()) {
    const { id, icon } = wanted[i] ?? {};
    let file = id === undefined ? undefined : savedFor(id);
    if (!file && icon && spent + icon.bytes.length <= ICON_RUN_MAX_BYTES) {
      const name = `${id}.${icon.ext}`;
      file = await writeAtomic(join(dir, name), icon.bytes).then(() => name, () => undefined);
      if (file) {
        saved.add(file);
        spent += icon.bytes.length;
      }
    }
    const before = lastGood.get(m.url)?.slice('icons/'.length);
    if (!file && (m.iconUrl !== undefined || !m.online) && before && isLocalIcon(`icons/${before}`) && saved.has(before)) file = before;
    if (file) m.iconUrl = `icons/${file}`;
    else delete m.iconUrl;
  }
}

/** Deletes the files in `dir` that no ranked mint points to, so icons of mints that left the ranking do not pile up. */
export async function pruneIcons(dir: string, mints: ReadonlyArray<{ iconUrl?: string }>): Promise<void> {
  const used = new Set(mints.map((m) => m.iconUrl).filter(isLocalIcon).map((path) => path.slice('icons/'.length)));
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  await Promise.all(entries.filter((e) => e.isFile() && !used.has(e.name)).map((e) => rm(join(dir, e.name))));
}
