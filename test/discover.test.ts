import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { MAX_PAYMENT_CONCURRENCY, MINT_TIMEOUT_MS, RUN_BUDGET_MS } from '../src/audit.ts';
import { DISCOVERY_RELAYS, DISCOVERY_TIMEOUT_MS, discoverLimit, discoverMints, MAX_DISCOVERED, mintAnnouncementUrls, normalizeMintUrl, NIP87_MINT_KIND } from '../src/discover.ts';

const event = (urls: unknown[], over: Record<string, unknown> = {}) => ({
  kind: NIP87_MINT_KIND,
  tags: [['d', 'abc'], ...urls.map((u) => ['u', u])],
  ...over,
});

describe('normalizeMintUrl', () => {
  it('keeps a public https mint URL, lower-casing the host and dropping a trailing slash', () => {
    expect(normalizeMintUrl('https://Mint.Example.com/')).toBe('https://mint.example.com');
    expect(normalizeMintUrl('https://mint.example.com/Bitcoin/')).toBe('https://mint.example.com/Bitcoin');
    expect(normalizeMintUrl(' https://mint.example.com ')).toBe('https://mint.example.com');
  });

  it('refuses everything that is not a plain public https mint URL', () => {
    for (const bad of [
      'http://mint.example.com',
      'ftp://mint.example.com',
      'wss://mint.example.com',
      'https://localhost',
      'https://127.0.0.1',
      'https://[::1]',
      'https://10.0.0.1',
      'https://192.168.1.5',
      'https://169.254.169.254',
      'https://user:pw@mint.example.com',
      'https://mint.example.com:8443',
      'https://mint.example.com:22',
      'https://mint.example.com/?x=1',
      'https://mint.example.com/#frag',
      `https://mint.example.com/${'a'.repeat(300)}`,
      'not a url',
      '',
      null,
      undefined,
      42,
      {},
    ]) {
      expect(normalizeMintUrl(bad), String(bad)).toBeUndefined();
    }
  });
});

describe('mintAnnouncementUrls', () => {
  it('reads the u tags of NIP-87 mint announcements (kind 38172) and nothing else', () => {
    const events = [
      event(['https://a.example.com', 'https://b.example.com/Bitcoin']),
      event(['https://other.example.com'], { kind: 38173 }),
      event(['https://c.example.com'], { kind: 1 }),
    ];
    expect(mintAnnouncementUrls(events)).toEqual(['https://a.example.com', 'https://b.example.com/Bitcoin']);
  });

  it('skips malformed events and tags without throwing, and unsafe URLs', () => {
    const events = [
      null,
      'x',
      42,
      {},
      { kind: NIP87_MINT_KIND },
      { kind: NIP87_MINT_KIND, tags: 'u' },
      { kind: NIP87_MINT_KIND, tags: [null, 'u', ['u'], ['u', 5], ['u', {}], ['x', 'https://x.example.com'], ['d', 'https://d.example.com']] },
      event(['http://plain.example.com', 'https://127.0.0.1', 'https://ok.example.com']),
    ];
    expect(mintAnnouncementUrls(events as never)).toEqual(['https://ok.example.com']);
  });

  it('drops duplicates, however they are written', () => {
    const urls = mintAnnouncementUrls([event(['https://A.example.com/', 'https://a.example.com']), event(['https://a.example.com'])]);
    expect(urls).toEqual(['https://a.example.com']);
  });
});

describe('discoverMints', () => {
  const relays = (events: unknown[]) => vi.fn(async () => events as never);
  const deps = (query: ReturnType<typeof relays> | (() => Promise<never>), over: Record<string, unknown> = {}) => ({ query, ...over });

  it('asks the public relays once for kind 38172 and gives back targets with no paid cycle', async () => {
    const query = relays([event(['https://new.example.com'])]);
    const found = await discoverMints([], deps(query));
    expect(found).toEqual([{ url: 'https://new.example.com', cycle: false, discovered: true }]);
    expect(query).toHaveBeenCalledTimes(1);
    const [usedRelays, filter, params] = query.mock.calls[0] as unknown as [string[], { kinds: number[] }, { maxWait: number }];
    expect(usedRelays).toEqual(DISCOVERY_RELAYS);
    expect(DISCOVERY_RELAYS.length).toBeGreaterThan(0);
    for (const relay of DISCOVERY_RELAYS) expect(relay).toMatch(/^wss:\/\/[a-z0-9.-]+$/);
    expect(filter.kinds).toEqual([NIP87_MINT_KIND]);
    expect(params.maxWait).toBeLessThanOrEqual(DISCOVERY_TIMEOUT_MS);
  });

  it('skips the mints the curated list already has, in any spelling, and each mint once', async () => {
    const curated = [{ url: 'https://mint.example.com', cycle: true }, { url: 'https://Other.example.com/' }, 'junk', null];
    const found = await discoverMints(curated, deps(relays([
      event(['https://mint.example.com/', 'https://other.example.com', 'https://new.example.com']),
      event(['https://NEW.example.com/']),
    ])));
    expect(found.map((t) => t.url)).toEqual(['https://new.example.com']);
  });

  it('never marks a discovered mint as curated, flagged or a FakeWallet cycle, even if the event says so', async () => {
    const found = await discoverMints([], deps(relays([{ ...event(['https://new.example.com']), cycle: true, scam: true, pending: true }])));
    expect(found).toEqual([{ url: 'https://new.example.com', cycle: false, discovered: true }]);
  });

  it('takes at most the limit per run, mints already ranked first, then alphabetical', async () => {
    const urls = ['z', 'y', 'x', 'w', 'v'].map((h) => `https://${h}.example.com`);
    const found = await discoverMints([], deps(relays([event(urls)]), { limit: 3, known: new Set(['https://z.example.com', 'https://y.example.com']) }));
    expect(found.map((t) => t.url)).toEqual(['https://y.example.com', 'https://z.example.com', 'https://v.example.com']);
    expect(await discoverMints([], deps(relays([event(urls)]), { limit: 0 }))).toEqual([]);
  });

  it('caps a flood of announcements at MAX_DISCOVERED by default', async () => {
    const urls = Array.from({ length: MAX_DISCOVERED * 3 }, (_, i) => `https://m${i}.example.com`);
    expect(await discoverMints([], deps(relays([event(urls)])))).toHaveLength(MAX_DISCOVERED);
  });

  it('gives back nothing, without throwing, when every relay fails', async () => {
    expect(await discoverMints([], deps(async () => Promise.reject(new Error('ECONNREFUSED'))))).toEqual([]);
    expect(await discoverMints([], deps(relays([])))).toEqual([]);
    expect(await discoverMints([], deps(relays([null, 'x', {}] as never)))).toEqual([]);
  });

  it('gives back nothing after the timeout when the relays never answer', async () => {
    const started = Date.now();
    const found = await discoverMints([], deps((() => new Promise<never>(() => {})) as never, { timeoutMs: 30 }));
    expect(found).toEqual([]);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('discoverLimit', () => {
  it('is MAX_DISCOVERED while the whole list fits the run budget, and shrinks when the curated list grows', () => {
    const fits = Math.floor((RUN_BUDGET_MS * MAX_PAYMENT_CONCURRENCY) / MINT_TIMEOUT_MS);
    expect(discoverLimit(0)).toBe(Math.min(MAX_DISCOVERED, fits));
    expect(discoverLimit(fits - 1)).toBe(1);
    expect(discoverLimit(fits)).toBe(0);
    expect(discoverLimit(fits + 50)).toBe(0);
  });

  it('keeps the real list, curated plus discovered, inside the run budget', () => {
    const curated = JSON.parse(readFileSync(new URL('../mints.json', import.meta.url), 'utf8')) as unknown[];
    const worstMs = ((curated.length + discoverLimit(curated.length)) * MINT_TIMEOUT_MS) / MAX_PAYMENT_CONCURRENCY;
    expect(worstMs).toBeLessThanOrEqual(RUN_BUDGET_MS);
    expect(discoverLimit(curated.length)).toBeGreaterThan(0);
  });
});
