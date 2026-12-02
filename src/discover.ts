// Finds mints on Nostr (NIP-87 announcements) so the ranking can include mints nobody curated.
// They only ever get the public checks: probeMint never runs a paid or FakeWallet cycle on a `discovered` target.
import { SimplePool } from 'nostr-tools/pool';
import type { Event } from 'nostr-tools/pure';
import type { Filter } from 'nostr-tools/filter';
import { MAX_PAYMENT_CONCURRENCY, MINT_TIMEOUT_MS, RUN_BUDGET_MS } from './audit.ts';
import { abortable, isObject, publicHttpsUrl, type MintTarget } from './probe.ts';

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
type Options = {
  query?: Query;
  /** Mints already ranked: they come first, so the ones with history are not pushed out by new announcements. */
  known?: ReadonlySet<string>;
  limit?: number;
  timeoutMs?: number;
};

const poolQuery: Query = async (relays, filter, params) => {
  const pool = new SimplePool();
  try {
    return await pool.querySync(relays, filter, params);
  } finally {
    pool.close(relays);
  }
};

/** Mints announced on public Nostr relays that the curated list does not have, as public-checks-only targets.
 * A relay that fails or stays silent gives nothing: the run goes on with the mints it already knows. */
export async function discoverMints(curated: readonly unknown[], { query = poolQuery, known = new Set(), limit = MAX_DISCOVERED, timeoutMs = DISCOVERY_TIMEOUT_MS }: Options = {}): Promise<MintTarget[]> {
  let events: unknown;
  try {
    events = await abortable(query(DISCOVERY_RELAYS, { kinds: [NIP87_MINT_KIND], limit: EVENT_LIMIT }, { maxWait: timeoutMs }), AbortSignal.timeout(timeoutMs));
  } catch {
    return [];
  }
  if (!Array.isArray(events)) return [];
  const have = new Set(curated.map((entry) => (isObject(entry) ? normalizeMintUrl(entry.url) : undefined)));
  return mintAnnouncementUrls(events)
    .filter((url) => !have.has(url))
    .sort((a, b) => Number(known.has(b)) - Number(known.has(a)) || a.localeCompare(b))
    .slice(0, limit)
    .map((url) => ({ url, cycle: false, discovered: true }));
}
