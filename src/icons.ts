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
export const ICON_TIMEOUT_MS = 5_000;

type IconMint = { url: string; online: boolean; iconUrl?: string };
type Options = { fetch?: typeof fetch; timeoutMs?: number };

/** The file name stem of a mint's icon: a hash of its URL, so no URL can steer the path. */
export const iconId = (mintUrl: string) => createHash('sha256').update(mintUrl).digest('hex').slice(0, 16);

const startsWith = (bytes: Uint8Array, at: number, magic: string) => magic.length + at <= bytes.length && [...magic].every((c, i) => bytes[at + i] === c.charCodeAt(0));

/** The extension for PNG, JPEG and WebP by their magic bytes; anything else (SVG, HTML, GIF...) is undefined. */
export function iconExtension(bytes: Uint8Array): 'png' | 'jpg' | 'webp' | undefined {
  if (startsWith(bytes, 0, '\x89PNG\r\n\x1a\n')) return 'png';
  if (startsWith(bytes, 0, '\xff\xd8\xff')) return 'jpg';
  if (startsWith(bytes, 0, 'RIFF') && startsWith(bytes, 8, 'WEBP')) return 'webp';
  return undefined;
}

/** The icon's bytes and extension, or undefined: not a public https URL, a redirect, a failure, too big or not PNG/JPEG/WebP. */
async function download(url: string | undefined, fetcher: typeof fetch, timeoutMs: number): Promise<{ bytes: Uint8Array; ext: 'png' | 'jpg' | 'webp' } | undefined> {
  const safe = publicHttpsUrl(url);
  if (!safe) return undefined;
  const res = await cappedFetch(fetcher, ICON_MAX_BYTES)(safe, { redirect: 'error', signal: AbortSignal.timeout(timeoutMs) }); // a longer body fails to read
  if (!res.ok) return undefined;
  const bytes = new Uint8Array(await res.arrayBuffer());
  const ext = iconExtension(bytes);
  return ext ? { bytes, ext } : undefined;
}

/** Replaces each mint's remote `iconUrl` by the local `icons/<id>.<ext>` saved in `dir`, or removes it.
 * When the download fails the last good icon stays, unless the mint answered and declares no icon any more;
 * a mint without a good icon just has none, and the run goes on. */
export async function localizeIcons(mints: IconMint[], dir: string, { fetch: fetcher = globalThis.fetch, timeoutMs = ICON_TIMEOUT_MS }: Options = {}): Promise<void> {
  await mkdir(dir, { recursive: true });
  const saved = await readdir(dir);
  await Promise.all(
    mints.map(async (m) => {
      const id = iconId(m.url);
      const declared = m.iconUrl !== undefined;
      const fresh = await download(m.iconUrl, fetcher, timeoutMs)
        .then(async (icon) => (icon ? (await writeAtomic(join(dir, `${id}.${icon.ext}`), icon.bytes), `${id}.${icon.ext}`) : undefined))
        .catch(() => undefined);
      const kept = declared || !m.online ? saved.find((f) => f.startsWith(`${id}.`) && isLocalIcon(`icons/${f}`)) : undefined;
      const file = fresh ?? kept;
      if (file) m.iconUrl = `icons/${file}`;
      else delete m.iconUrl;
    }),
  );
}

/** Deletes the files in `dir` that no ranked mint points to, so icons of mints that left the ranking do not pile up. */
export async function pruneIcons(dir: string, mints: ReadonlyArray<{ iconUrl?: string }>): Promise<void> {
  const used = new Set(mints.map((m) => m.iconUrl).filter(isLocalIcon).map((path) => path.slice('icons/'.length)));
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  await Promise.all(entries.filter((e) => e.isFile() && !used.has(e.name)).map((e) => rm(join(dir, e.name))));
}
