import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { SCORE, feeShare, pausedCap, rank, score, type Observation } from '../src/score.ts';
import { scorePoints, scoreTen, scoreTotal } from '../site/score.js';

const fullInfo = { name: true, pubkey: true, version: true, description: true, contact: true };

function perfect(over: Partial<Observation> = {}): Observation {
  return {
    online: true,
    latencyMs: SCORE.latencyMs.full,
    info: fullInfo,
    checks: {
      keysetIds: { nut: 2, ok: true },
      keysetsListed: { nut: 2, ok: true },
      mintQuote: { nut: 4, ok: true },
      meltQuote: { nut: 5, ok: true },
    },
    fees: { keptPct: 0 },
    ...over,
  };
}

describe('score', () => {
  it('weighs availability 40, NUTs 30, keysets 20 and info 10, with fees shown at 0 until they are measured', () => {
    expect(SCORE.weights).toEqual({ availability: 40, nuts: 30, keysets: 20, fees: 0, info: 10 });
  });

  it('shows every mint in site/ranking.json, old decimal totals included, with the whole score the model gives it', () => {
    const { mints, weights } = JSON.parse(readFileSync(new URL('../site/ranking.json', import.meta.url), 'utf8'));
    for (const m of mints) expect(scoreTotal(m.score, weights), m.url).toBe(score(m).total);
  });

  it('is a whole number from 0 to 10, and 10 only for a perfect mint', () => {
    const cases = [perfect(), perfect({ latencyMs: 400 }), perfect({ info: { ...fullInfo, contact: false } }), perfect({ unrun: [12] }), perfect({ pending: true }), perfect({ online: false, latencyMs: null })];
    for (const o of cases) {
      const { total } = score(o);
      expect(Number.isInteger(total)).toBe(true);
      expect(total).toBeGreaterThanOrEqual(0);
      expect(total).toBeLessThanOrEqual(10);
    }
    expect(score(perfect()).total).toBe(10);
    for (const o of cases.slice(1)) expect(score(o).total).toBeLessThan(10);
    expect(score(perfect({ latencyMs: 301 })).total).toBe(9);
  });

  it('neither adds nor subtracts for fees while their weight is 0', () => {
    expect(score(perfect({ fees: undefined })).total).toBe(10);
    expect(score(perfect({ fees: { keptPct: 12 } })).total).toBe(10);
  });

  it('pins the availability latency thresholds at 300 ms full and 3000 ms slow', () => {
    expect(SCORE.latencyMs).toEqual({ full: 300, slow: 3000 });
  });

  it('gives 10 to a fast, compliant, consistent mint with complete info', () => {
    expect(score(perfect())).toMatchObject({ total: 10, alerts: [] });
  });

  it('gives nothing to an offline mint', () => {
    expect(score(perfect({ online: false, latencyMs: null })).total).toBe(0);
  });

  it('keeps full availability up to the fast threshold and halves it from the slow one', () => {
    const at = (latencyMs: number) => score(perfect({ latencyMs })).parts.availability;
    expect(at(SCORE.latencyMs.full)).toBe(SCORE.weights.availability);
    expect(at(SCORE.latencyMs.slow)).toBe(SCORE.weights.availability / 2);
    expect(at(SCORE.latencyMs.slow * 10)).toBe(SCORE.weights.availability / 2);
    const mid = at((SCORE.latencyMs.full + SCORE.latencyMs.slow) / 2);
    expect(mid).toBeLessThan(SCORE.weights.availability);
    expect(mid).toBeGreaterThan(SCORE.weights.availability / 2);
  });

  it('scales availability by the uptime seen over the recent runs', () => {
    expect(score(perfect({ history: [true, false, true, true] })).parts.availability).toBe((SCORE.weights.availability * 3) / 4);
  });

  it('splits NUT compliance and keyset consistency by the share of their checks that passed', () => {
    const { parts } = score(
      perfect({
        checks: {
          keysetIds: { nut: 2, ok: true },
          keysetsListed: { nut: 2, ok: false },
          mintQuote: { nut: 4, ok: true },
          meltQuote: { nut: 5, ok: false },
          checkState: { nut: 7, ok: true },
          swap: { nut: 3, ok: true },
        },
      }),
    );
    expect(parts.keysets).toBe(SCORE.weights.keysets / 2);
    expect(parts.nuts).toBe((SCORE.weights.nuts * 3) / 4);
  });

  it('gives info points per filled field', () => {
    const { parts } = score(perfect({ info: { ...fullInfo, contact: false, description: false } }));
    expect(parts.info).toBe((SCORE.weights.info * 3) / 5);
  });

  it('zeroes a mint that fails a critical check and says which one', () => {
    for (const name of SCORE.critical) {
      const o = perfect();
      o.checks[name] = { nut: 3, ok: false };
      expect(score(o)).toMatchObject({ total: 0, alerts: [name] });
    }
  });

  it('zeroes a mint flagged as scam and says so first', () => {
    expect(score(perfect({ scam: true }))).toMatchObject({ total: 0, alerts: ['scam'] });
    const both = perfect({ scam: true });
    both.checks.keysetIds = { nut: 2, ok: false };
    expect(score(both).alerts).toEqual(['scam', 'keysetIds']);
  });


  it('never scores a pending mint above an honest mint, even with a copied passing melted check', () => {
    const honest = score(perfect());
    expect(score(perfect({ pending: true })).total).toBeLessThan(honest.total);
    expect(rank([{ url: 'p', ...perfect({ pending: true }) }, { url: 'h', ...perfect() }]).map((r) => r.url)).toEqual(['h', 'p']);
    const copied = perfect({
      pending: true,
      checks: {
        ...perfect().checks,
        minted: { nut: 4, ok: true, cycle: true },
        melted: { nut: 5, ok: true, cycle: true },
      },
    });
    expect(score(copied).total).toBeLessThan(honest.total);
    expect(score(copied).alerts).toEqual([]);
  });

  it('counts melted as failed when the mint is pending, even if unrun is already non-empty', () => {
    const withUnrun = perfect({ unrun: [12] });
    const pending = score({ ...withUnrun, pending: true });
    expect(pending.total).toBeLessThanOrEqual(score(withUnrun).total);
    expect(rank([{ url: 'p', ...withUnrun, pending: true }, { url: 'u', ...withUnrun }]).map((r) => r.url)).toEqual(['u', 'p']);
    expect(pending.total).toBeLessThan(score(perfect()).total);
    expect(pending.parts.nuts).toBeLessThan(score(withUnrun).parts.nuts);
  });

  it('counts a critical check an incomplete probe never reached as failed', () => {
    expect(score(perfect({ incomplete: true }))).toMatchObject({ total: 0, alerts: ['doubleSpendRejected'] });
    const reached = perfect({ incomplete: true });
    reached.checks.doubleSpendRejected = { nut: 3, ok: true };
    expect(score(reached)).toMatchObject({ total: 10, alerts: [] });
    expect(score(perfect()).alerts).toEqual([]);
  });
});

describe('feeShare', () => {
  it('is 1 at 0 % kept, 0 from 5 % up, and linear in between', () => {
    expect(feeShare({ keptPct: 0 })).toBe(1);
    expect(feeShare({ keptPct: 2.5 })).toBeCloseTo(0.5);
    expect(feeShare({ keptPct: 5 })).toBe(0);
    expect(feeShare({ keptPct: 12 })).toBe(0);
  });

  it('is 0 without fee data, so hiding fees never beats showing them', () => {
    expect(feeShare(undefined)).toBe(0);
    expect(feeShare(undefined)).toBeLessThanOrEqual(feeShare({ keptPct: 4.9 }));
  });

  it('counts garbage fee data as not measured', () => {
    for (const keptPct of [-1, Number.NaN, Number.POSITIVE_INFINITY, '1' as unknown as number]) expect(feeShare({ keptPct })).toBe(0);
  });

  it('reads only what the mint kept on a real withdrawal', () => {
    expect(feeShare({ keptPct: 1, inputPct: 4, reservePct: 0 } as { keptPct: number })).toBeCloseTo(0.8);
  });
});

describe('score of a timed-out probe', () => {
  it('counts the checks it never ran as failed in their own part, with no fraud alert', () => {
    expect(score(perfect({ unrun: [4, 12, 3, 3, 5, 7] }))).toMatchObject({ alerts: [], parts: { nuts: (SCORE.weights.nuts * 2) / 8, keysets: SCORE.weights.keysets } });
    const keyset = score(perfect({ unrun: [2] })).parts;
    expect(keyset.keysets).toBeCloseTo((SCORE.weights.keysets * 2) / 3);
    expect(keyset.nuts).toBe(SCORE.weights.nuts);
    expect(score(perfect({ unrun: [] })).total).toBe(10);
  });
});

describe('rank', () => {
  it('orders by score, then by lower latency, and keeps every mint', () => {
    const slow = { url: 'a', ...perfect({ latencyMs: 400 }) };
    const fast = { url: 'b', ...perfect({ latencyMs: 100 }) };
    const down = { url: 'c', ...perfect({ online: false, latencyMs: null }) };
    const lying = { url: 'd', ...perfect({ info: { ...fullInfo, contact: false } }) };
    expect(rank([down, lying, slow, fast]).map((r) => r.url)).toEqual(['b', 'a', 'd', 'c']);
    expect(rank([fast])[0]).toMatchObject({ url: 'b', score: { total: 10 } });
  });

  it('breaks a tie in the whole score by the exact points, then lower latency, then list order', () => {
    const slow = { url: 'slow', ...perfect({ latencyMs: 400 }) };
    const noContact = { url: 'noContact', ...perfect({ info: { ...fullInfo, contact: false } }) };
    expect(score(slow).total).toBe(score(noContact).total);
    expect(rank([noContact, slow]).map((r) => r.url)).toEqual(['slow', 'noContact']);
    const a = { url: 'a', ...perfect({ info: { ...fullInfo, contact: false }, latencyMs: 200 }) };
    const b = { url: 'b', ...perfect({ info: { ...fullInfo, contact: false }, latencyMs: 100 }) };
    expect(rank([a, b]).map((r) => r.url)).toEqual(['b', 'a']);
    const c = { url: 'c', ...perfect({ info: { ...fullInfo, contact: false } }) };
    const d = { url: 'd', ...perfect({ info: { ...fullInfo, contact: false } }) };
    expect(rank([c, d]).map((r) => r.url)).toEqual(['c', 'd']);
    expect(rank([d, c]).map((r) => r.url)).toEqual(['d', 'c']);
  });
});

describe('scoreTen', () => {
  it('floors points to a whole 0–10 score, so anything short of the max stays below 10', () => {
    expect(scoreTen(9.99, 10)).toBe(9);
    expect(scoreTen(10, 10)).toBe(10);
    expect(scoreTen(0, 10)).toBe(0);
    expect(scoreTen(99.9, 100)).toBe(9);
    expect(scoreTen(100, 100)).toBe(10);
    expect(scoreTen(86.7, 100)).toBe(8);
    expect(scoreTen(39.6, 40)).toBe(9);
    expect(scoreTen(5, 100)).toBe(0);
  });

  it('reads exact sums that floating point leaves a hair short as whole', () => {
    expect(scoreTen(0.1 + 0.2, 0.3)).toBe(10);
    expect(scoreTen(30 * (2 / 3) * 3, 60)).toBe(10);
  });

  it('clamps to 0–10 and gives null for points or a max it cannot read', () => {
    expect(scoreTen(150, 100)).toBe(10);
    expect(scoreTen(-5, 100)).toBe(0);
    for (const [points, max] of [[null, 100], [50, 0], [50, null], [Number.NaN, 100], [50, Number.POSITIVE_INFINITY]]) {
      expect(scoreTen(points as number, max as number), `${points}/${max}`).toBeNull();
    }
  });
});

describe('scoreTotal and scorePoints', () => {
  const weights = { availability: 40, nuts: 30, keysets: 20, fees: 0, info: 10 };

  it('adds the parts, and counts nothing for a mint with an alert', () => {
    expect(scorePoints({ parts: { availability: 40, nuts: 30, keysets: 20, fees: 0, info: 8 }, alerts: [] })).toBe(98);
    expect(scorePoints({ parts: { availability: 40, nuts: 30, keysets: 20, fees: 0, info: 10 }, alerts: ['scam'] })).toBe(0);
  });

  it('turns the points into the whole score over the weights', () => {
    expect(scoreTotal({ parts: { availability: 40, nuts: 30, keysets: 20, fees: 0, info: 10 }, alerts: [] }, weights)).toBe(10);
    expect(scoreTotal({ parts: { availability: 40, nuts: 30, keysets: 20, fees: 0, info: 8 }, alerts: [] }, weights)).toBe(9);
    expect(scoreTotal({ parts: { availability: 40, nuts: 30, keysets: 20, fees: 0, info: 10 }, alerts: ['keysetIds'] }, weights)).toBe(0);
    expect(scoreTotal({ parts: {}, alerts: [] }, weights)).toBe(0);
  });
});

describe('paused deposits and withdrawals', () => {
  const paused = (side: 'mint' | 'melt') => perfect({ limits: { [side]: { disabled: true } } });

  it('caps a mint with paused withdrawals (NUT-05) far below an honest one, but above a cheater', () => {
    expect(SCORE.pausedCap).toEqual({ mint: 5, melt: 2 });
    const r = score(paused('melt'));
    expect(r).toMatchObject({ total: 2, cap: 2, alerts: [] });
    expect(r.total).toBeLessThan(score(perfect()).total);
  });

  it('caps a mint with paused deposits (NUT-04) hard, but less than paused withdrawals', () => {
    expect(score(paused('mint'))).toMatchObject({ total: 5, cap: 5, alerts: [] });
    expect(score(paused('mint')).total).toBeGreaterThan(score(paused('melt')).total);
  });

  it('applies the strictest cap when both are paused, and never raises a score that is already lower', () => {
    expect(score(perfect({ limits: { mint: { disabled: true }, melt: { disabled: true } } }))).toMatchObject({ total: 2, cap: 2 });
    const weak = perfect({ latencyMs: 4000, info: { ...fullInfo, contact: false, description: false }, limits: { mint: { disabled: true } } });
    expect(score(weak).total).toBeLessThanOrEqual(score({ ...weak, limits: undefined }).total);
    expect(score(perfect({ scam: true, limits: { melt: { disabled: true } } }))).toMatchObject({ total: 0, alerts: ['scam'] });
  });

  it('leaves the limits informative: amounts, enabled methods and a missing field never change the score', () => {
    const plain = score(perfect());
    for (const limits of [undefined, {}, { mint: {}, melt: {} }, { mint: { min: 1, max: 500_000 }, melt: { min: 10 } }, { melt: { max: 1 } }]) {
      expect(score(perfect({ limits })), JSON.stringify(limits)).toEqual(plain);
      expect(score(perfect({ limits }))).not.toHaveProperty('cap');
    }
  });

  it('only reads an exact true, and an offline mint stays at 0 with no cap', () => {
    expect(pausedCap({ melt: { disabled: 1 as unknown as true } })).toBeUndefined();
    expect(pausedCap(undefined)).toBeUndefined();
    expect(pausedCap({ mint: { disabled: true } })).toBe(5);
    expect(score(perfect({ online: false, latencyMs: null, limits: { melt: { disabled: true } } }))).not.toHaveProperty('cap');
  });

  it('ranks a paused mint below an honest one even with the same points, and the page recomputes the same cap', () => {
    const ranked = rank([{ url: 'p', ...paused('melt') }, { url: 'h', ...perfect() }]);
    expect(ranked.map((r) => r.url)).toEqual(['h', 'p']);
    const { score: s } = ranked[1];
    expect(scoreTotal(s, SCORE.weights)).toBe(s.total);
    expect(scoreTotal({ parts: s.parts, alerts: [] }, SCORE.weights)).toBe(10);
  });
});

describe('scoreTotal with a cap', () => {
  const weights = { availability: 40, nuts: 30, keysets: 20, fees: 0, info: 10 };
  const full = { availability: 40, nuts: 30, keysets: 20, fees: 0, info: 10 };

  it('never goes above the cap, never raises a lower score, and ignores a missing or invalid cap', () => {
    expect(scoreTotal({ parts: full, alerts: [], cap: 2 }, weights)).toBe(2);
    expect(scoreTotal({ parts: { ...full, info: 8 }, alerts: [], cap: 9 }, weights)).toBe(9);
    expect(scoreTotal({ parts: { ...full, availability: 10 }, alerts: [], cap: 5 }, weights)).toBeLessThanOrEqual(5);
    expect(scoreTotal({ parts: full, alerts: [] }, weights)).toBe(10);
    for (const cap of [Number.NaN, '2', -3, 2.5, null]) expect(scoreTotal({ parts: full, alerts: [], cap: cap as number }, weights), String(cap)).toBe(10);
  });
});
