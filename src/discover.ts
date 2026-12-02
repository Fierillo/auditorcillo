// Finds mints on Nostr (NIP-87 announcements) so the ranking can include mints nobody curated.
// They only ever get the public checks: probeMint never runs a paid or FakeWallet cycle on a `discovered` target.
import { SimplePool } from 'nostr-tools/pool';
import type { Event } from 'nostr-tools/pure';
import type { Filter } from 'nostr-tools/filter';
import { MAX_PAYMENT_CONCURRENCY, MINT_TIMEOUT_MS, RUN_BUDGET_MS } from './audit.ts';
import { abortable, isObject, publicHttpsUrl, type MintTarget } from './probe.ts';
import { SCORE } from './score.ts';

/** NIP-87: a mint announcement; its `u` tags are the mint URLs. */
export const NIP87_MINT_KIND = 38172;
export const DISCOVERY_RELAYS = ['wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.primal.net'];
/** Relays that are slow or down never hold the run back longer than this. */
export const DISCOVERY_TIMEOUT_MS = 10_000;
/** Announcements asked of the relays and read, however many they send. */
const EVENT_LIMIT = 200;
/** Most mints one run adds to the curated list. */
export const MAX_DISCOVERED = 20;

/** How many mints still fit the run budget (every mint may use its whole time limit, `MAX_PAYMENT_CONCURRENCY` at a time) next to `curated` ones. */
export function discoverLimit(curated: number): number {
  const fits = Math.floor((RUN_BUDGET_MS * MAX_PAYMENT_CONCURRENCY) / MINT_TIMEOUT_MS);
  return Math.max(0, Math.min(MAX_DISCOVERED, fits - curated));
}

/** The mint URL in one canonical form, or undefined if it is not a plain public https mint: no credentials, port, query or fragment.
 * Never a private address, localhost or plain http; the probe checks the resolved address again. */
export function normalizeMintUrl(value: unknown): string | undefined {
  const safe = publicHttpsUrl(value);
  if (!safe) return undefined;
  const url = new URL(safe);
  if (url.port || url.search || url.hash) return undefined;
  return (url.origin + url.pathname).replace(/\/+$/, '');
}

/** The distinct safe mint URLs in NIP-87 announcements (kind 38172), in order; anything malformed is skipped. */
export function mintAnnouncementUrls(events: readonly unknown[]): string[] {
  const urls = new Set<string>();
  for (const event of events.slice(0, EVENT_LIMIT)) {
    if (!isObject(event) || event.kind !== NIP87_MINT_KIND || !Array.isArray(event.tags)) continue;
    for (const tag of event.tags) {
      const url = Array.isArray(tag) && tag[0] === 'u' ? normalizeMintUrl(tag[1]) : undefined;
      if (url) urls.add(url);
    }
  }
  return [...urls];
}

type Query = (relays: string[], filter: Filter, params: { maxWait: number }) => Promise<Event[]>;
type PreviousMint = { url?: unknown; history?: unknown; discovered?: unknown };
type Options = {
  query?: Query;
  /** The last ranking: its discovered mints are kept even when the relays fail, unless they were down for a full history window. */
  previous?: readonly PreviousMint[];
  limit?: number;
  timeoutMs?: number;
};

/** A full window at 0 % availability, the same history `audit` writes with `SCORE.historyRuns`. */
const goneFromHistory = (history: readonly boolean[]) => history.length >= SCORE.historyRuns && !history.some(Boolean);

const previousUrl = (mint: PreviousMint): string | undefined => (mint.discovered === true ? normalizeMintUrl(mint.url) : undefined);

const previousHistory = (mint: PreviousMint): boolean[] => (Array.isArray(mint.history) ? mint.history.filter((h): h is boolean => typeof h === 'boolean') : []);

/** Previously discovered mints that already used up a full history window at 0 % availability. */
function deadDiscovered(previous: readonly PreviousMint[]): Set<string> {
  return new Set(previous.flatMap((mint) => {
    const url = previousUrl(mint);
    return url && goneFromHistory(previousHistory(mint)) ? [url] : [];
  }));
}

/** Previously discovered mints still worth a slot, excluding the curated list and those down for a full window.
 * Best track record first: higher uptime, then the longer history, then URL, so the order never depends on how the last ranking listed them. */
function retainedMints(curated: ReadonlySet<string | undefined>, previous: readonly PreviousMint[]): string[] {
  const seen = new Set<string>();
  const kept: Array<{ url: string; uptime: number; runs: number }> = [];
  for (const mint of previous) {
    const url = previousUrl(mint);
    const history = previousHistory(mint);
    if (!url || curated.has(url) || seen.has(url) || goneFromHistory(history)) continue;
    seen.add(url);
    kept.push({ url, uptime: history.length ? history.filter(Boolean).length / history.length : 0, runs: history.length });
  }
  return kept.sort((a, b) => b.uptime - a.uptime || b.runs - a.runs || a.url.localeCompare(b.url)).map((mint) => mint.url);
}

const poolQuery: Query = async (relays, filter, params) => {
  const pool = new SimplePool();
  try {
    return await pool.querySync(relays, filter, params);
  } finally {
    pool.close(relays);
  }
};

/** Discovered mints to probe this run: ones already ranked by track record, then new NIP-87 announcements by URL, never the curated list.
 * Relays that fail or stay silent leave the previously discovered mints in place, minus those down for a full history window. */
export async function discoverMints(curated: readonly unknown[], { query = poolQuery, previous = [], limit = MAX_DISCOVERED, timeoutMs = DISCOVERY_TIMEOUT_MS }: Options = {}): Promise<MintTarget[]> {
  const have = new Set(curated.map((entry) => (isObject(entry) ? normalizeMintUrl(entry.url) : undefined)));
  const retained = retainedMints(have, previous);
  let announced: string[] = [];
  try {
    const events = await abortable(query(DISCOVERY_RELAYS, { kinds: [NIP87_MINT_KIND], limit: EVENT_LIMIT }, { maxWait: timeoutMs }), AbortSignal.timeout(timeoutMs));
    if (Array.isArray(events)) {
      const skip = new Set([...retained, ...deadDiscovered(previous)]);
      announced = mintAnnouncementUrls(events).filter((url) => !have.has(url) && !skip.has(url)).sort((a, b) => a.localeCompare(b));
    }
  } catch {
    // The previously discovered mints still go in; the run does not depend on the relays being up.
  }
  return [...retained, ...announced].slice(0, limit).map((url) => ({ url, cycle: false, discovered: true }));
}
