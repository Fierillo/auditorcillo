import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MESSAGES } from '../site/i18n.js';
import * as view from '../site/view.js';
import {
  checkSummary,
  checkTier,
  feeFlag,
  feeFaqCaption,
  limitFacts,
  metaFacts,
  feeStates,
  feeView,
  partCell,
  formatBuenosAiresTime,
  formatMeasure,
  formatPercent,
  formatScore,
  expandedAfterModeChange,
  HOVER_MEDIA,
  headerMorph,
  IGNITE_PATTERNS,
  IGNITE_TIME_MS,
  IGNITE_VARIANTS,
  isHighlightedRank,
  isScoredPart,
  LIT_BY_FOCUS,
  matchesMint,
  mintInitials,
  normalizeQuery,
  openedByPointer,
  openFaqTarget,
  parseLinkedText,
  plainText,
  runFacts,
  partPercent,
  pickIgnite,
  scoreTier,
  scoreRing,
  splitChecks,
  toggleExpanded,
  APP_VERSION,
  CHANGELOG_KEYS,
  CHANGELOG_STORAGE_KEY,
  CHANGELOG_VERSION,
  isDialogBackdrop,
  markChangelogSeen,
  shouldShowChangelog,
} from '../site/view.js';

describe('scoreTier', () => {
  it('marks 80 and above as high, 50 up to 80 as mid, and the rest as low', () => {
    expect(scoreTier(100)).toBe('high');
    expect(scoreTier(80)).toBe('high');
    expect(scoreTier(79.9)).toBe('mid');
    expect(scoreTier(50)).toBe('mid');
    expect(scoreTier(49.9)).toBe('low');
    expect(scoreTier(0)).toBe('low');
  });
});

describe('isScoredPart', () => {
  it('is true only for a part with a positive weight, so a 0 or missing weight reads as not measured', () => {
    expect(isScoredPart(15)).toBe(true);
    expect(isScoredPart(0)).toBe(false);
    expect(isScoredPart(undefined)).toBe(false);
    expect(isScoredPart(null)).toBe(false);
    expect(isScoredPart(Number.NaN)).toBe(false);
    expect(isScoredPart(-5)).toBe(false);
  });
});

describe('partPercent', () => {
  it('expresses a score part as a percentage of its weight', () => {
    expect(partPercent(20, 40)).toBe(50);
    expect(partPercent(40, 40)).toBe(100);
    expect(partPercent(0, 40)).toBe(0);
  });

  it('clamps to the 0–100 range used as a bar width, and treats non-finite parts as empty', () => {
    expect(partPercent(48, 40)).toBe(100);
    expect(partPercent(-4, 40)).toBe(0);
    expect(partPercent(Number.NaN, 40)).toBe(0);
    expect(partPercent(Number.POSITIVE_INFINITY, 40)).toBe(0);
  });

  it('returns 0 when the weight is missing or not positive', () => {
    expect(partPercent(10, 0)).toBe(0);
    expect(partPercent(10, -40)).toBe(0);
    expect(partPercent(null, 40)).toBe(0);
    expect(partPercent(10, null)).toBe(0);
  });
});

describe('formatScore', () => {
  it('renders a score with at most one decimal', () => {
    expect(formatScore(100)).toBe('100');
    expect(formatScore(98.46)).toBe('98.5');
    expect(formatScore(98.44)).toBe('98.4');
    expect(formatScore(0)).toBe('0');
  });

  it('renders an em dash when the value is missing', () => {
    expect(formatScore(null)).toBe('—');
    expect(formatScore(undefined)).toBe('—');
    expect(formatScore(Number.NaN)).toBe('—');
  });
});

describe('formatMeasure', () => {
  it('formats a measurement like a score and hands it to the unit, or shows a dash when there is none', () => {
    const ms = (text: string) => `${text} ms`;
    expect(formatMeasure(47, ms)).toBe('47 ms');
    expect(formatMeasure(0, ms)).toBe('0 ms');
    for (const none of [null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) expect(formatMeasure(none, ms), String(none)).toBe('—');
  });
});

describe('formatPercent', () => {
  it('formats a percentage like a score with a % sign, and a dash when there is none', () => {
    expect(formatPercent(99.94)).toBe('99.9%');
    expect(formatPercent(100)).toBe('100%');
    expect(formatPercent(0)).toBe('0%');
    for (const none of [null, undefined, Number.NaN]) expect(formatPercent(none), String(none)).toBe('—');
  });
});

describe('checkSummary', () => {
  it('counts how many checks passed out of those that ran', () => {
    expect(
      checkSummary({
        mintQuote: { ok: true },
        meltQuote: { ok: true },
        swap: { ok: false },
      }),
    ).toEqual({ passed: 2, total: 3 });
  });

  it('treats a missing or empty checks object as zero of zero', () => {
    expect(checkSummary({})).toEqual({ passed: 0, total: 0 });
    expect(checkSummary(undefined)).toEqual({ passed: 0, total: 0 });
  });

  it('counts checks a timed-out probe never ran as not passed', () => {
    expect(checkSummary({ mintQuote: { ok: true }, meltQuote: { ok: true }, checkState: { ok: true } }, [4, 12, 3, 3, 5, 7])).toEqual({
      passed: 3,
      total: 9,
    });
    expect(checkSummary({ mintQuote: { ok: true } }, [])).toEqual({ passed: 1, total: 1 });
    expect(checkSummary({ mintQuote: { ok: true } }, undefined)).toEqual({ passed: 1, total: 1 });
  });
});

describe('isHighlightedRank', () => {
  it('highlights only the first three places with a positive score', () => {
    expect(isHighlightedRank(0, 100)).toBe(true);
    expect(isHighlightedRank(2, 50)).toBe(true);
    expect(isHighlightedRank(3, 100)).toBe(false);
    expect(isHighlightedRank(0, 0)).toBe(false);
    expect(isHighlightedRank(1, 0)).toBe(false);
  });
});

describe('checkTier', () => {
  it('is ok when every check passed, mid when some did, fail when none did, and null when none ran', () => {
    expect(checkTier(5, 5)).toBe('ok');
    expect(checkTier(3, 5)).toBe('mid');
    expect(checkTier(0, 5)).toBe('fail');
    expect(checkTier(0, 0)).toBe(null);
  });
});

describe('normalizeQuery', () => {
  it('trims, lowercases and strips accents so a search can match loosely', () => {
    expect(normalizeQuery('  CúBA  ')).toBe('cuba');
    expect(normalizeQuery('Minibits')).toBe('minibits');
    expect(normalizeQuery('')).toBe('');
    expect(normalizeQuery(null)).toBe('');
  });
});

describe('matchesMint', () => {
  it('matches a mint when the query is empty or appears in the name or URL', () => {
    expect(matchesMint('Mint Cuba Bitcoin', 'https://mint.cubabitcoin.org', '')).toBe(true);
    expect(matchesMint('Mint Cuba Bitcoin', 'https://mint.cubabitcoin.org', '  ')).toBe(true);
    expect(matchesMint('Mint Cuba Bitcoin', 'https://mint.cubabitcoin.org', 'cúba')).toBe(true);
    expect(matchesMint('Minibits mint', 'https://mint.minibits.cash/Bitcoin', 'MINIBITS.CASH')).toBe(true);
    expect(matchesMint('21Mint', 'https://21mint.me', 'coinos')).toBe(false);
  });
});

describe('mintInitials', () => {
  it('takes two letters from the name, or from the URL host when the name is missing', () => {
    expect(mintInitials('Mint Cuba Bitcoin', 'https://mint.cubabitcoin.org')).toBe('MC');
    expect(mintInitials('21Mint', 'https://21mint.me')).toBe('21');
    expect(mintInitials('macadamia Mint', 'https://mint.macadamia.cash')).toBe('MM');
    expect(mintInitials(null, 'https://mint.minibits.cash/Bitcoin')).toBe('MI');
    expect(mintInitials('  ', 'https://www.21mint.me')).toBe('21');
    expect(mintInitials(null, 'not a url')).toBe('?');
  });
});

describe('parseLinkedText', () => {
  it('returns a single text part when there are no link tokens', () => {
    expect(parseLinkedText('Ranking of Cashu mints.')).toEqual([{ type: 'text', value: 'Ranking of Cashu mints.' }]);
    expect(parseLinkedText('')).toEqual([]);
    expect(parseLinkedText(undefined)).toEqual([]);
  });

  it('splits explicit [id]label[/id] tokens into text and link parts', () => {
    expect(parseLinkedText('Ranking of [faq-cashu]Cashu[/faq-cashu] [faq-cashu]mints[/faq-cashu].')).toEqual([
      { type: 'text', value: 'Ranking of ' },
      { type: 'link', id: 'faq-cashu', value: 'Cashu' },
      { type: 'text', value: ' ' },
      { type: 'link', id: 'faq-cashu', value: 'mints' },
      { type: 'text', value: '.' },
    ]);
  });

  it('keeps malformed markup and HTML as plain text', () => {
    expect(parseLinkedText('[faq-cashu]Cashu')).toEqual([{ type: 'text', value: '[faq-cashu]Cashu' }]);
    expect(parseLinkedText('[faq-cashu]Cashu[/faq-score]')).toEqual([{ type: 'text', value: '[faq-cashu]Cashu[/faq-score]' }]);
    expect(parseLinkedText('<a href="https://evil">x</a>')).toEqual([{ type: 'text', value: '<a href="https://evil">x</a>' }]);
  });
});

describe('plainText', () => {
  it('keeps the words of [id]label[/id] links and drops the tokens, for places that cannot hold a link', () => {
    expect(plainText('5 of 5 [faq-checks]checks[/faq-checks]')).toBe('5 of 5 checks');
    expect(plainText('[faq-score]Availability[/faq-score]')).toBe('Availability');
    expect(plainText('No links here')).toBe('No links here');
    expect(plainText('')).toBe('');
    expect(plainText(null)).toBe('');
  });
});

describe('openFaqTarget', () => {
  it('opens the details element whose id matches a #faq- hash', () => {
    const details = { tagName: 'DETAILS', open: false };
    const root = { getElementById: (id: string) => (id === 'faq-score' ? details : null) };
    expect(openFaqTarget('#faq-score', root)).toBe(true);
    expect(details.open).toBe(true);
  });

  it('opens the enclosing details when the hash points at a child', () => {
    const details = { tagName: 'DETAILS', open: false };
    const child = { tagName: 'P', closest: (sel: string) => (sel === 'details' ? details : null) };
    const root = { getElementById: (id: string) => (id === 'faq-score-a' ? child : null) };
    expect(openFaqTarget('#faq-score-a', root)).toBe(true);
    expect(details.open).toBe(true);
  });

  it('closes every other open details so only the target stays expanded', () => {
    const target = { tagName: 'DETAILS', open: false };
    const other = { tagName: 'DETAILS', open: true };
    const root = {
      getElementById: (id: string) => (id === 'faq-score' ? target : null),
      querySelectorAll: (sel: string) => (sel === 'details' ? [other, target] : []),
    };
    expect(openFaqTarget('#faq-score', root)).toBe(true);
    expect(target.open).toBe(true);
    expect(other.open).toBe(false);
  });

  it('ignores hashes that are not a faq target', () => {
    const details = { tagName: 'DETAILS', open: false };
    const root = { getElementById: (id: string) => (id === 'faq' ? { tagName: 'SECTION' } : id === 'faq-score' ? details : null) };
    expect(openFaqTarget('#faq', root)).toBe(false);
    expect(openFaqTarget('#top', root)).toBe(false);
    expect(openFaqTarget('', root)).toBe(false);
    expect(openFaqTarget('#faq-score', {})).toBe(false);
    expect(details.open).toBe(false);
  });
});

describe('headerMorph', () => {
  const big = { top: 100, left: 20, width: 600 };
  const small = { top: 10, left: 40, width: 150 };

  it('keeps the big title untouched at the top of the page', () => {
    expect(headerMorph(0, big, small)).toEqual({ x: 0, scale: 1, docked: false });
  });

  it('shrinks and slides in proportion to the scroll on the way to the header', () => {
    expect(headerMorph(45, big, small)).toEqual({ x: 10, scale: 0.625, docked: false });
  });

  it('lands exactly on the header mark and docks once the distance is covered', () => {
    expect(headerMorph(90, big, small)).toEqual({ x: 20, scale: 0.25, docked: true });
    expect(headerMorph(500, big, small)).toEqual({ x: 20, scale: 0.25, docked: true });
  });

  it('docks right away when the title starts at or above the header', () => {
    expect(headerMorph(0, { ...big, top: 5 }, small)).toEqual({ x: 20, scale: 0.25, docked: true });
  });

  it('leaves the title untouched when a size is zero or not a number', () => {
    const still = { x: 0, scale: 1, docked: false };
    expect(headerMorph(45, { ...big, width: 0 }, small)).toEqual(still);
    expect(headerMorph(45, { ...big, width: Number.NaN }, small)).toEqual(still);
    expect(headerMorph(45, big, { ...small, width: Number.POSITIVE_INFINITY })).toEqual(still);
    expect(headerMorph(Number.NaN, big, small)).toEqual(still);
  });

  it('treats negative scroll (overscroll bounce) as the top', () => {
    expect(headerMorph(-30, big, small)).toEqual({ x: 0, scale: 1, docked: false });
  });
});

describe('formatBuenosAiresTime', () => {
  it('formats a valid ISO timestamp in Buenos Aires time and returns null on missing or invalid input', () => {
    const iso = '2026-11-24T12:17:00.000Z';
    const en = formatBuenosAiresTime(iso, 'en');
    const es = formatBuenosAiresTime(iso, 'es');
    expect(en).toContain('11/24/2026');
    expect(en).toContain('9:17');
    expect(es).toContain('24/11/2026');
    expect(es).toContain('9:17');
    expect(formatBuenosAiresTime(null, 'en')).toBeNull();
    expect(formatBuenosAiresTime('', 'es')).toBeNull();
    expect(formatBuenosAiresTime('not-a-date', 'en')).toBeNull();
  });
});

describe('splitChecks', () => {
  it('separates checks by the cycle flag written in ranking.json, not by a hard-coded name list', () => {
    const { publicChecks, cycleChecks } = splitChecks({
      keysetIds: { ok: true, cycle: true },
      mintQuote: { ok: true },
      minted: { ok: true },
      doubleSpendRejected: { ok: true, cycle: true },
      melted: { ok: false, cycle: true },
    });
    expect(publicChecks.map(([k]) => k)).toEqual(['mintQuote', 'minted']);
    expect(cycleChecks.map(([k]) => k)).toEqual(['keysetIds', 'doubleSpendRejected', 'melted']);
    expect(splitChecks(null)).toEqual({ publicChecks: [], cycleChecks: [] });
  });
});

describe('feeView', () => {
  it('shows the fee the mint declares, per token in sats', () => {
    expect(feeView(undefined, 100, 'es')).toEqual({ key: 'feeDeclared', vars: { sats: '0,1' } });
    expect(feeView(undefined, 100, 'en')).toEqual({ key: 'feeDeclared', vars: { sats: '0.1' } });
    expect(feeView(undefined, 2500, 'en').vars).toEqual({ sats: '2.5' });
    expect(feeView(undefined, 0, 'es')).toEqual({ key: 'feeDeclaredFree', vars: {} });
  });

  it('prefers a fee measured with real sats over the declared one', () => {
    expect(feeView({ keptPct: 1.25 }, 100, 'es')).toEqual({ key: 'feeMeasured', vars: { pct: '1,25' } });
    expect(feeView({ keptPct: 0 }, undefined, 'en')).toEqual({ key: 'feeMeasured', vars: { pct: '0' } });
  });

  it('says the fee is not measured when there is nothing valid, as in an older ranking.json', () => {
    const none = { key: 'feeNotMeasured', vars: {} };
    expect(feeView(undefined, undefined, 'es')).toEqual(none);
    expect(feeView(null, null, 'en')).toEqual(none);
    for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY, '100']) {
      expect(feeView({ keptPct: bad }, bad, 'en'), String(bad)).toEqual(none);
    }
    expect(feeView(undefined, 1.5, 'en')).toEqual(none);
  });
});

describe('feeFlag', () => {
  it('gives every fee state its own flag and a distinct chip tier', () => {
    expect(feeFlag(feeView(null, 100, 'en'))).toEqual({ key: 'feeEstimated', tier: 'mid' });
    expect(feeFlag(feeView(null, 0, 'en'))).toEqual({ key: 'feeDeclaredFreeFlag', tier: 'info' });
    expect(feeFlag(feeView(null, null, 'en'))).toEqual({ key: 'feeNotMeasured', tier: 'fail' });
    expect(feeFlag(feeView({ keptPct: 2 }, 100, 'en'))).toEqual({ key: 'feeMeasuredFlag', tier: 'ok' });
    const flags = feeStates('en').map((state) => feeFlag(state));
    expect(new Set(flags.map((flag) => flag.tier)).size).toBe(flags.length);
    expect(new Set(flags.map((flag) => flag.key)).size).toBe(flags.length);
    for (const lang of ['es', 'en'] as const) {
      for (const state of feeStates(lang)) expect(MESSAGES[lang][feeFlag(state).key], `${lang}.${state.key}`).toBeTruthy();
    }
    const css = readFileSync(new URL('../site/styles.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.chip:is\(\.ok, \.mid, \.fail, \.info\)/);
    expect(css).toMatch(/\.chip\.ok \{ --chip-tone: var\(--high\); \}/);
    expect(css).toMatch(/\.chip\.mid \{ --chip-tone: var\(--accent\); \}/);
    expect(css).toMatch(/\.chip\.fail \{ --chip-tone: var\(--low\); \}/);
    expect(css).toMatch(/\.chip\.info \{ --chip-tone: var\(--focus\); \}/);
  });

  it('colors only the flag: the ring and the card or dialog tone come from the score alone', () => {
    expect(view).not.toHaveProperty('endsInFeeAlert');
    expect(view).not.toHaveProperty('mintTone');
    const css = readFileSync(new URL('../site/styles.css', import.meta.url), 'utf8');
    expect(css).not.toMatch(/fee-alert/);
  });
});

describe('feeStates', () => {
  it('lists every state feeView can return, once each', () => {
    const states = feeStates('en');
    const keys = states.map((state) => state.key);
    expect(new Set(keys).size).toBe(keys.length);
    const inputs = [undefined, null, -1, 0, 1, 1.5, 100, 2500, Number.NaN, '100'];
    for (const kept of inputs) {
      for (const ppk of inputs) expect(keys, `${String(kept)} ${String(ppk)}`).toContain(feeView({ keptPct: kept }, ppk, 'en').key);
    }
  });
});

describe('feeFaqCaption', () => {
  const t = (key: string, vars: Record<string, string> = {}) => {
    if (key === 'faqFeesExample') return `For example: ${vars.text}.`;
    if (key.endsWith('Faq')) return `meaning-${key}`;
    return `${key}:${JSON.stringify(vars)}`;
  };

  it('adds a sample only after the explanation, and only when the card text has a value', () => {
    const declared = feeView(null, 100, 'en');
    const declaredLine = feeFaqCaption(declared, t);
    expect(declaredLine.startsWith('meaning-feeDeclaredFaq ')).toBe(true);
    expect(declaredLine).toContain(` For example: feeDeclared:${JSON.stringify(declared.vars)}.`);
    expect(declaredLine.indexOf('For example:')).toBeGreaterThan(declaredLine.indexOf('meaning-feeDeclaredFaq'));

    expect(feeFaqCaption(feeView(null, 0, 'en'), t)).toBe('meaning-feeDeclaredFreeFaq');
    expect(feeFaqCaption(feeView(null, null, 'en'), t)).toBe('meaning-feeNotMeasuredFaq');

    const measured = feeView({ keptPct: 2 }, null, 'en');
    const measuredLine = feeFaqCaption(measured, t);
    expect(measuredLine.startsWith('meaning-feeMeasuredFaq ')).toBe(true);
    expect(measuredLine).toContain(` For example: feeMeasured:${JSON.stringify(measured.vars)}.`);
  });
});

describe('partCell', () => {
  const fee = { key: 'feeMeasured', vars: { pct: '1' } };

  it('always shows the fee view for fees, and a bar only once fees weigh in the score', () => {
    expect(partCell('fees', 0, 0, fee)).toEqual({ text: fee, percent: null });
    expect(partCell('fees', 28, 35, fee)).toEqual({ text: fee, percent: 80 });
  });

  it('shows the score of a weighed part and says not measured for a part that weighs 0', () => {
    expect(partCell('nuts', 15, 30, fee)).toEqual({ text: null, percent: 50 });
    expect(partCell('info', 0, 0, fee)).toEqual({ text: { key: 'partNotMeasured', vars: {} }, percent: null });
  });
});

describe('scoreRing', () => {
  const full = scoreRing(10);
  const empty = scoreRing(0);
  const mid = scoreRing(5);
  const filled = (ring: ReturnType<typeof scoreRing>) => ring.segments.map((segment) => segment.filled);
  const count = (ring: ReturnType<typeof scoreRing>) => filled(ring).filter(Boolean).length;
  const oneRed = [true, false, false, false, false, false, false, false, false, false];

  it('fills one whole segment per point, each segment either full or empty', () => {
    expect(filled(scoreRing(7))).toEqual([true, true, true, true, true, true, true, false, false, false]);
    for (let score = 1; score <= 10; score += 1) {
      const ring = scoreRing(score);
      expect(ring.segments).toHaveLength(10);
      expect(count(ring), String(score)).toBe(score);
      for (const segment of ring.segments) expect(typeof segment.filled).toBe('boolean');
    }
  });

  it('fills all ten segments at 10, in green', () => {
    expect(filled(full).every(Boolean)).toBe(true);
    expect(full.hue).toBeGreaterThanOrEqual(135);
    expect(full.hue).toBeLessThanOrEqual(145);
    expect(full.label).toBe('10');
  });

  it('keeps exactly one full red segment at 0 so the ring can still ignite', () => {
    expect(filled(empty)).toEqual(oneRed);
    expect(empty.hue).toBe(0);
    expect(empty.label).toBe('0');
  });

  it('never fills part of a segment: a score between whole numbers fills the whole ones below it', () => {
    expect(count(scoreRing(7.3))).toBe(7);
    expect(scoreRing(7.3).label).toBe('7');
    expect(count(scoreRing(9.99))).toBe(9);
  });

  it('maps a mid score to five full segments and an amber-to-yellow hue between red and green', () => {
    expect(filled(mid)).toEqual([true, true, true, true, true, false, false, false, false, false]);
    expect(mid.hue).toBeGreaterThan(empty.hue);
    expect(mid.hue).toBeLessThan(full.hue);
    expect(mid.hue).toBeGreaterThanOrEqual(30);
    expect(mid.hue).toBeLessThanOrEqual(70);
    expect(mid.label).toBe('5');
  });

  it('moves the fill and hue monotonically as the score goes from 10 down to 0', () => {
    let prev = scoreRing(10);
    for (let score = 9; score >= 1; score -= 1) {
      const ring = scoreRing(score);
      expect(ring.hue).toBeLessThan(prev.hue);
      expect(count(ring)).toBeLessThan(count(prev));
      prev = ring;
    }
    expect(scoreRing(0).hue).toBeLessThan(prev.hue);
    expect(count(scoreRing(0))).toBe(1);
  });

  it('clamps non-finite or out-of-range scores to 0–10', () => {
    for (const bad of [-5, Number.NaN, Number.POSITIVE_INFINITY, null, undefined]) {
      expect(filled(scoreRing(bad)), String(bad)).toEqual(oneRed);
      expect(scoreRing(bad).hue, String(bad)).toBe(0);
    }
    for (const high of [15, 150]) expect(filled(scoreRing(high)).every(Boolean)).toBe(true);
  });

  it('returns SVG presentational attributes for a thick segmented ring that starts at the top', () => {
    expect(full.size).toBe(120);
    expect(full.strokeWidth).toBeGreaterThanOrEqual(10);
    expect(full.strokeWidth).toBeLessThanOrEqual(14);
    expect(full.cx).toBe(full.size / 2);
    expect(full.cy).toBe(full.size / 2);
    expect(full.radius).toBe((full.size - full.strokeWidth) / 2);
    expect(full.stroke).toMatch(/^hsl\(/);
    expect(full.stroke).toContain(String(full.hue));
    expect(full.rotate).toBe(-90);
    expect(full.linecap).toBe('butt');
    const [segment, circumference] = full.dashArray.split(' ').map(Number);
    expect(circumference).toBeCloseTo(2 * Math.PI * full.radius);
    expect(segment).toBeGreaterThan(0);
    expect(segment).toBeLessThan(circumference / 10);
    expect(empty.dashArray).toBe(full.dashArray);
    full.segments.forEach((s, index) => expect(s.dashOffset).toBeCloseTo((-index * circumference) / 10));
  });
});

describe('pickIgnite', () => {
  const sequence = (...values: number[]) => () => values.shift() ?? 0;

  it('offers at least five neon ignitions', () => {
    expect(IGNITE_VARIANTS).toBeGreaterThanOrEqual(5);
  });

  it('always returns a valid variant, whatever the rng gives', () => {
    for (const r of [0, 0.2, 0.5, 0.999999, 1, -0.1, Number.NaN]) {
      for (const previous of [undefined, 0, 2, IGNITE_VARIANTS - 1, 99, Number.NaN]) {
        const pick = pickIgnite(previous, () => r);
        expect(Number.isInteger(pick), `${r} ${previous}`).toBe(true);
        expect(pick).toBeGreaterThanOrEqual(0);
        expect(pick).toBeLessThan(IGNITE_VARIANTS);
      }
    }
  });

  it('never repeats the variant a card just used', () => {
    for (let previous = 0; previous < IGNITE_VARIANTS; previous += 1) {
      for (let k = 0; k < 50; k += 1) expect(pickIgnite(previous, () => k / 50)).not.toBe(previous);
    }
  });

  it('reaches every variant: all of them on a first pick, every other one after a previous pick', () => {
    const steps = (n: number) => Array.from({ length: n }, (_, k) => (k + 0.5) / n);
    expect(new Set(steps(IGNITE_VARIANTS).map((r) => pickIgnite(undefined, sequence(r)))).size).toBe(IGNITE_VARIANTS);
    expect(new Set(steps(IGNITE_VARIANTS - 1).map((r) => pickIgnite(0, sequence(r)))).size).toBe(IGNITE_VARIANTS - 1);
  });

  it('has a neon keyframe and a data-ignite rule in styles.css for every variant', () => {
    const css = readFileSync(new URL('../site/styles.css', import.meta.url), 'utf8');
    for (let k = 0; k < IGNITE_VARIANTS; k += 1) {
      expect(css, `neon-${k}`).toContain(`@keyframes neon-${k} {`);
      expect(css, `data-ignite ${k}`).toContain(`[data-ignite="${k}"] { --ignite: neon-${k}; }`);
    }
    expect(css).not.toContain(`@keyframes neon-${IGNITE_VARIANTS} {`);
  });
});

function keyframeFrames(css: string, name: string) {
  const start = css.indexOf(`@keyframes ${name} {`);
  if (start < 0) return [];
  const open = css.indexOf('{', start);
  let depth = 0;
  let end = open;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  const text = css.slice(open, end + 1);
  return [...text.matchAll(/(\d+(?:\.\d+)?)%\s*\{\s*opacity:\s*(\d*\.?\d+)/g)].map((match) => ({
    at: Number(match[1]) / 100,
    opacity: Number(match[2]),
  }));
}

describe('IGNITE_PATTERNS', () => {
  const css = readFileSync(new URL('../site/styles.css', import.meta.url), 'utf8');

  it('is the one table of five ignite patterns, with pulses in [0, 1] and a settle at or after the last pulse', () => {
    expect(IGNITE_PATTERNS).toHaveLength(5);
    expect(IGNITE_VARIANTS).toBe(IGNITE_PATTERNS.length);
    for (const [index, pattern] of IGNITE_PATTERNS.entries()) {
      expect(pattern.pulses.length, `neon-${index}`).toBeGreaterThan(0);
      let previous = -1;
      for (const pulse of pattern.pulses) {
        expect(pulse.at, `neon-${index} at`).toBeGreaterThanOrEqual(0);
        expect(pulse.at, `neon-${index} at`).toBeLessThanOrEqual(1);
        expect(pulse.at, `neon-${index} order`).toBeGreaterThan(previous);
        expect(pulse.intensity, `neon-${index} intensity`).toBeGreaterThan(0);
        expect(pulse.intensity, `neon-${index} intensity`).toBeLessThanOrEqual(1);
        previous = pulse.at;
      }
      expect(pattern.settle, `neon-${index} settle`).toBeGreaterThanOrEqual(pattern.pulses.at(-1)!.at);
      expect(pattern.settle, `neon-${index} settle`).toBeLessThanOrEqual(1);
    }
  });

  it('matches --ignite-time and the keyframe pulse times in styles.css', () => {
    expect(css).toContain(`--ignite-time: ${IGNITE_TIME_MS / 1000}s`);
    expect(IGNITE_TIME_MS).toBeGreaterThan(0);
    for (const [index, pattern] of IGNITE_PATTERNS.entries()) {
      const frames = keyframeFrames(css, `neon-${index}`);
      expect(frames.length, `neon-${index} frames`).toBeGreaterThan(0);
      for (const pulse of pattern.pulses) {
        const frame = frames.find((item) => Math.abs(item.at - pulse.at) < 1e-9);
        expect(frame, `neon-${index} pulse at ${pulse.at}`).toBeTruthy();
        expect(frame?.opacity, `neon-${index} opacity at ${pulse.at}`).toBeCloseTo(pulse.intensity, 5);
      }
      const settled = frames.filter((item) => item.at + 1e-9 >= pattern.settle);
      expect(settled.length, `neon-${index} after settle`).toBeGreaterThan(0);
      for (const frame of settled) expect(frame.opacity, `neon-${index} stay on`).toBe(1);
    }
  });

  it('ignites every lit ring segment at the same time as the card frame, with no staggered delay', () => {
    expect(css).not.toMatch(/score-ring-arc--/);
    expect(css).not.toMatch(/score-ring-arc[^;{}]*animation-delay/);
    const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
    expect(app).not.toMatch(/score-ring-arc--/);
  });
});

describe('card lighting', () => {
  const css = readFileSync(new URL('../site/styles.css', import.meta.url), 'utf8');

  it('lights a card only under the pointer or with keyboard focus, so a mouse click never leaves it stuck lit', () => {
    expect(LIT_BY_FOCUS).toBe(':has(:focus-visible)');
    expect(css).not.toContain(':focus-within');
    const lit = css.match(/\.card(?:\.[\w-]+)?:is\([^)]*\)\)?/g) ?? [];
    expect(lit.length).toBeGreaterThan(0);
    for (const selector of lit) expect(selector).toContain(`:is(:hover, ${LIT_BY_FOCUS})`);
  });
});

describe('openedByPointer', () => {
  it('tells a mouse or touch click (detail > 0) from Enter or Space on the button (detail 0)', () => {
    expect(openedByPointer({ detail: 1 })).toBe(true);
    expect(openedByPointer({ detail: 2 })).toBe(true);
    expect(openedByPointer({ detail: 0 })).toBe(false);
    expect(openedByPointer(undefined)).toBe(false);
  });
});

describe('runFacts', () => {
  it('labels the run count and the mint software, so a bare «Nutshell/0.22.1» never shows alone', () => {
    expect(runFacts({ history: [1, 2, 3], version: 'Nutshell/0.22.1' })).toEqual([
      { key: 'runs', value: '3' },
      { key: 'software', value: 'Nutshell/0.22.1' },
    ]);
    expect(runFacts({})).toEqual([
      { key: 'runs', value: '0' },
      { key: 'software', value: null },
    ]);
    for (const lang of ['es', 'en'] as const) {
      for (const { key } of runFacts({})) expect(MESSAGES[lang][key], `${lang}.${key}`).toBeTruthy();
    }
  });
});

describe('dialog and chip layout', () => {
  const css = readFileSync(new URL('../site/styles.css', import.meta.url), 'utf8');
  const rule = (selector: string) => css.match(new RegExp(`^${selector.replace(/[.]/g, '\\.')} \\{[^}]*\\}`, 'm'))?.[0] ?? '';

  it('scrolls any site dialog in one box only: the panel inside never scrolls on its own', () => {
    expect(rule('.site-dialog')).toMatch(/overflow(-y)?: auto/);
    expect(rule('.site-dialog-panel')).not.toMatch(/overflow|max-height/);
  });

  it('uses a thin, dark scrollbar that matches the palette, in Firefox and WebKit', () => {
    const dialog = rule('.site-dialog');
    expect(dialog).toMatch(/scrollbar-width:\s*thin/);
    expect(dialog).toMatch(/scrollbar-color:\s*var\(--line\)\s*transparent/);
    const webkit = rule('.site-dialog::-webkit-scrollbar');
    expect(webkit).toMatch(/width:\s*[2-8]px/);
    expect(css).toMatch(/\.site-dialog::-webkit-scrollbar-track \{[^}]*background:\s*transparent/);
    expect(css).toMatch(/\.site-dialog::-webkit-scrollbar-thumb \{[^}]*background:\s*var\(--line\)/);
    expect(rule('.site-dialog-close')).toMatch(/position:\s*sticky/);
    expect(rule('.site-dialog-close')).toMatch(/top:\s*0/);
  });

  it('shares surface, backdrop, close button and scroll lock between the mint and what\'s-new dialogs', () => {
    const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
    expect(html).toMatch(/<dialog id="mint-dialog" class="[^"]*\bsite-dialog\b[^"]*\bmint-dialog\b/);
    expect(html).toMatch(/<dialog id="whats-new" class="[^"]*\bsite-dialog\b/);
    expect(html).toContain('class="site-dialog-panel"');
    expect(html).toContain('class="site-dialog-close"');
    expect(css).toContain('.site-dialog::backdrop');
    expect(css).toContain('html:has(.site-dialog[open])');
    expect(rule('.site-dialog-close')).toBeTruthy();
    expect(css).not.toContain('.mint-dialog-close');
    expect(css).not.toContain('.mint-dialog-panel');
    expect(css).not.toContain('.mint-dialog::backdrop');
    expect(css).not.toContain('.whats-new::backdrop');
    expect(rule('.mint-dialog')).not.toMatch(/overflow|padding:|::backdrop/);
  });

  it('keeps chips as inline text so «5 of 5 checks» keeps the space before its FAQ link', () => {
    expect(rule('.chip')).toBeTruthy();
    expect(rule('.chip')).not.toMatch(/display:\s*(inline-)?flex/);
  });
});

describe('fixed topbar', () => {
  const css = readFileSync(new URL('../site/styles.css', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  const rule = (pattern: RegExp) => css.match(pattern)?.[0] ?? '';
  const zIndex = (pattern: RegExp) => Number(rule(pattern).match(/z-index:\s*(-?\d+)/)?.[1]);
  const REM = 16;
  const MOBILE_WIDTH = 360;

  const cssBlock = (source: string, start: RegExp) => {
    const at = source.search(start);
    if (at < 0) return '';
    const open = source.indexOf('{', at);
    let depth = 0;
    for (let i = open; i < source.length; i++) {
      if (source[i] === '{') depth += 1;
      else if (source[i] === '}') {
        depth -= 1;
        if (depth === 0) return source.slice(at, i + 1);
      }
    }
    return '';
  };
  const decl = (block: string, selector: string, prop: string) => {
    const body = block.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
    return body.match(new RegExp(`${prop}\\s*:\\s*([^;]+)`))?.[1]?.trim() ?? '';
  };
  const rem = (value: string) => {
    const match = value.match(/([\d.]+)rem/);
    expect(match, value).toBeTruthy();
    return Number(match?.[1]) * REM;
  };
  const wordmarkWidth = (value: string) => {
    const match = value.match(/calc\(\s*([\d.]+)rem\s*\*\s*([\d.]+)\s*\/\s*([\d.]+)\s*\)/);
    expect(match, value).toBeTruthy();
    return (Number(match?.[1]) * REM * Number(match?.[2])) / Number(match?.[3]);
  };
  // Conservative advances so a 360px phone still fits even with wide system fonts.
  const textWidth = (chars: number, fontRem: number, letterSpacingEm: number, padRem: number, em = 0.7) =>
    chars * em * fontRem * REM + letterSpacingEm * fontRem * REM * Math.max(0, chars - 1) + padRem * REM * 2;

  it('is position fixed to the viewport edges, with the header height reserved in the document flow', () => {
    const topbar = rule(/\.topbar \{[^}]*\}/);
    expect(topbar).toMatch(/position:\s*fixed/);
    expect(topbar).toMatch(/top:\s*0/);
    expect(topbar).toMatch(/left:\s*0/);
    expect(topbar).toMatch(/right:\s*0/);
    expect(topbar).toMatch(/overflow-x:\s*clip/);
    expect(rule(/^body \{[^}]*\}/m)).toMatch(
      /padding-top:\s*calc\(\s*var\(--topbar-h\)\s*\+\s*env\(safe-area-inset-top,\s*0px\)\s*\)/,
    );
  });

  it('keeps id="top" on a flow element so the docked mark still scrolls to the top of the page', () => {
    expect(html).toMatch(/<body[^>]*\sid="top"/);
    expect(html).not.toMatch(/<header[^>]*id="top"/);
    expect(html).toMatch(/class="topbar-mark"[^>]*href="#top"/);
  });

  it('stays above the flying hero wordmark, so the bar, the version and the docked mark remain visible while scrolling', () => {
    const bar = zIndex(/\.topbar \{[^}]*\}/);
    const mark = zIndex(/h1 \.wordmark \{[^}]*\}/);
    expect(bar).toBeGreaterThan(0);
    expect(mark).toBeGreaterThan(0);
    expect(bar).toBeGreaterThan(mark);
    const topbar = html.slice(html.indexOf('class="topbar"'), html.indexOf('class="page"'));
    expect(topbar).toContain('topbar-version');
    expect(topbar).toContain('topbar-mark');
  });

  it('fits the docked header row into a 360px viewport without cutting the mark, version, icons or language switch', () => {
    const mobile = cssBlock(css, /@media \(max-width:\s*30rem\)/);
    expect(mobile.length).toBeGreaterThan(0);
    const inner = cssBlock(css, /\.topbar-inner \{/);
    const version = cssBlock(css, /\.topbar-version \{/);
    const actions = cssBlock(css, /\.topbar-actions \{/);
    const langsBtn = cssBlock(css, /\.langs button \{/);
    const langsFlag = cssBlock(css, /\.langs \.flag \{/);
    const langsSpan = cssBlock(css, /\.langs span \{/);
    const pad = rem(decl(mobile, '.topbar-inner', 'padding') || decl(inner, '.topbar-inner', 'padding'));
    const gap = rem(decl(mobile, '.topbar-inner', 'gap') || decl(inner, '.topbar-inner', 'gap'));
    const mark = wordmarkWidth(decl(mobile, '.topbar-mark .wordmark', 'width'));
    const versionFont = rem(decl(mobile, '.topbar-version', 'font-size') || decl(version, '.topbar-version', 'font'));
    const versionTracking = Number((decl(mobile, '.topbar-version', 'letter-spacing') || decl(version, '.topbar-version', 'letter-spacing')).replace('em', ''));
    const versionW = textWidth(6, versionFont / REM, versionTracking, 0, 0.7);
    const icon = rem(decl(mobile, '.whats-new-open,\n  .sound-toggle', 'width') || decl(mobile, '.whats-new-open, .sound-toggle', 'width'));
    const actionGap = rem(decl(mobile, '.topbar-actions', 'gap') || decl(actions, '.topbar-actions', 'gap'));
    const flag = rem(decl(mobile, '.langs .flag', 'width') || decl(langsFlag, '.langs .flag', 'width'));
    const btnGap = rem(decl(mobile, '.langs button', 'gap') || decl(langsBtn, '.langs button', 'gap'));
    const btnPad = rem(decl(mobile, '.langs button', 'padding') || decl(langsBtn, '.langs button', 'padding'));
    const spanFont = rem(decl(mobile, '.langs span', 'font-size') || decl(langsSpan, '.langs span', 'font-size'));
    const spanTrack = Number((decl(mobile, '.langs span', 'letter-spacing') || decl(langsSpan, '.langs span', 'letter-spacing')).replace('em', ''));
    const spanPad = rem(decl(mobile, '.langs span', 'padding') || decl(langsSpan, '.langs span', 'padding'));
    const label = textWidth(2, spanFont / REM, spanTrack, spanPad / REM, 0.8);
    const langBtn = btnPad + flag + btnGap + label;
    const total = pad * 2 + mark + gap * 2 + versionW + icon * 2 + actionGap * 2 + langBtn * 2;
    expect(icon).toBeGreaterThan(0);
    expect(mark).toBeGreaterThan(0);
    expect(total).toBeLessThanOrEqual(MOBILE_WIDTH);
  });
});

describe('topbar actions', () => {
  const css = readFileSync(new URL('../site/styles.css', import.meta.url), 'utf8');
  const rule = (pattern: RegExp) => css.match(pattern)?.[0] ?? '';

  it('centers the note, the sound icon and the language switch on one flex axis, without a typographic strut or a magic offset', () => {
    expect(rule(/\.topbar-actions \{[^}]*\}/)).toMatch(/align-items:\s*center/);
    const icons = rule(/\.whats-new-open,\s*\.sound-toggle \{[^}]*\}/);
    expect(icons).toMatch(/line-height:\s*0/);
    expect(icons).toMatch(/font:\s*inherit/);
    expect(icons).toMatch(/height:\s*var\(--topbar-h\)/);
    expect(icons).not.toMatch(/translateY|margin-top/);
    const langs = rule(/\.langs button \{[^}]*\}/);
    expect(langs).toMatch(/height:\s*var\(--topbar-h\)/);
    expect(langs).toMatch(/line-height:\s*0/);
    expect(rule(/\.langs span \{[^}]*\}/)).toMatch(/line-height:\s*1/);
  });

  it('keeps a subtle version on the left, aligned to the bar height, without pushing the actions off their side', () => {
    const version = rule(/\.topbar-version \{[^}]*\}/);
    expect(version).toMatch(/color:\s*var\(--muted\)/);
    expect(version).toMatch(/monospace/);
    expect(version).toMatch(/height:\s*var\(--topbar-h\)/);
    expect(version).toMatch(/align-items:\s*center/);
    expect(version).toMatch(/font(?:-size)?:\s*0\.[67]rem/);
    expect(rule(/\.topbar-actions \{[^}]*\}/)).toMatch(/margin-left:\s*auto/);
    // While the wordmark is away, the version sits on the left over the reserved mark, so the docked logo does not jump.
    expect(rule(/\.topbar:not\(\.docked\) \.topbar-version \{[^}]*\}/)).toMatch(/position:\s*absolute/);
    expect(rule(/\.topbar-inner \{[^}]*\}/)).toMatch(/position:\s*relative/);
  });
});

describe('touch accordion', () => {
  const css = readFileSync(new URL('../site/styles.css', import.meta.url), 'utf8');

  it('splits desktop and touch with one hover query, the same in the CSS and the script', () => {
    expect(HOVER_MEDIA).toBe('(hover: hover)');
    const hoverQueries = [...css.matchAll(/@media ([^{]*hover[^{]*)\{/g)].map((match) => match[1].trim());
    expect(hoverQueries.length).toBeGreaterThan(1);
    for (const query of hoverQueries) expect([HOVER_MEDIA, '(hover: none)']).toContain(query);
  });

  it('opens and closes one card by its URL without touching the others', () => {
    const one = toggleExpanded(new Set(), 'https://a');
    expect([...one]).toEqual(['https://a']);
    const two = toggleExpanded(one, 'https://b');
    expect([...two].sort()).toEqual(['https://a', 'https://b']);
    expect([...toggleExpanded(two, 'https://a')]).toEqual(['https://b']);
    expect([...one]).toEqual(['https://a']);
  });

  it('never leaves a dialog and an accordion open together when the device mode changes', () => {
    const open = new Set(['https://a']);
    expect([...expandedAfterModeChange(open, { hoverCapable: true, dialogUrl: null })]).toEqual([]);
    expect([...expandedAfterModeChange(new Set(), { hoverCapable: false, dialogUrl: 'https://b' })]).toEqual(['https://b']);
    expect([...expandedAfterModeChange(open, { hoverCapable: false, dialogUrl: null })]).toEqual(['https://a']);
  });
});

describe('isDialogBackdrop', () => {
  it('is true only when the click landed on the dialog itself, not on its panel', () => {
    const dialog = {};
    expect(isDialogBackdrop({ target: dialog, currentTarget: dialog })).toBe(true);
    expect(isDialogBackdrop({ target: {}, currentTarget: dialog })).toBe(false);
    expect(isDialogBackdrop(undefined)).toBe(false);
  });
});

describe('changelog', () => {
  const memory = (initial: Record<string, string> = {}) => {
    const data = { ...initial };
    return {
      data,
      getItem: (key: string) => (Object.hasOwn(data, key) ? data[key] : null),
      setItem: (key: string, value: string) => { data[key] = value; },
    };
  };

  it('opens on a first visit and stays closed after that version is marked seen', () => {
    const storage = memory();
    expect(CHANGELOG_VERSION.length).toBeGreaterThan(0);
    expect(shouldShowChangelog(storage)).toBe(true);
    markChangelogSeen(storage);
    expect(storage.data[CHANGELOG_STORAGE_KEY]).toBe(CHANGELOG_VERSION);
    expect(shouldShowChangelog(storage)).toBe(false);
  });

  it('opens again only after CHANGELOG_VERSION changes', () => {
    const storage = memory({ [CHANGELOG_STORAGE_KEY]: 'older-than-current' });
    expect(shouldShowChangelog(storage)).toBe(true);
    markChangelogSeen(storage);
    expect(shouldShowChangelog(storage)).toBe(false);
  });

  it('does not auto-open a patch when the minor was already seen', () => {
    const storage = memory({ [CHANGELOG_STORAGE_KEY]: CHANGELOG_VERSION });
    expect(shouldShowChangelog(storage)).toBe(false);
    expect(shouldShowChangelog(storage, APP_VERSION)).toBe(APP_VERSION !== CHANGELOG_VERSION);
  });

  it('does not auto-open when storage is missing, blocked or throws, and marking seen never throws', () => {
    expect(shouldShowChangelog(null)).toBe(false);
    expect(shouldShowChangelog(undefined)).toBe(false);
    const blocked = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
    };
    expect(shouldShowChangelog(blocked)).toBe(false);
    expect(() => markChangelogSeen(blocked)).not.toThrow();
    expect(() => markChangelogSeen(null)).not.toThrow();
    expect(() => markChangelogSeen(undefined)).not.toThrow();
  });

  it('lists the versioned what\'s-new items from one set of keys', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    const [major, minor] = pkg.version.split('.');
    expect(APP_VERSION).toBe(pkg.version);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(CHANGELOG_VERSION).toBe(`${major}.${minor}.0`);
    expect(CHANGELOG_VERSION).toMatch(/^\d+\.\d+\.0$/);
    expect(CHANGELOG_KEYS).toEqual(['whatsNewSound', 'whatsNewLimits', 'whatsNewFeeColors', 'whatsNewDiscovery', 'whatsNewIcons', 'whatsNewFaq', 'whatsNewPatch']);
  });
});

describe('limitFacts', () => {
  const sides = (limits: unknown, lang = 'en') => limitFacts(limits as never, lang);

  it('shows deposits first, then withdrawals, each with the text for what the mint declared', () => {
    expect(sides({ mint: { min: 1, max: 500_000 }, melt: { min: 10 } })).toEqual([
      { key: 'limitMint', paused: false, value: { key: 'limitBetween', vars: { min: '1', max: '500,000' } } },
      { key: 'limitMelt', paused: false, value: { key: 'limitFrom', vars: { min: '10' } } },
    ]);
    expect(sides({ mint: { max: 500_000 } }, 'es')[0].value).toEqual({ key: 'limitUpTo', vars: { max: '500.000' } });
    expect(sides({ mint: { min: 1 } })[0].value).toEqual({ key: 'limitFromOne', vars: {} });
    expect(sides({ mint: { max: 1 } })[0].value).toEqual({ key: 'limitUpToOne', vars: {} });
    expect(sides({ mint: {}, melt: {} }).map((f) => f.value)).toEqual([{ key: 'limitNone', vars: {} }, { key: 'limitNone', vars: {} }]);
  });

  it('says paused instead of the amounts when the side is disabled', () => {
    expect(sides({ mint: { min: 1, disabled: true }, melt: { disabled: true } })).toEqual([
      { key: 'limitMint', paused: true, value: null },
      { key: 'limitMelt', paused: true, value: null },
    ]);
  });

  it('renders nothing for an older ranking.json without the field, and survives bad data', () => {
    for (const bad of [undefined, null, 'x', 5, [], {}, { mint: null, melt: 'x' }]) expect(sides(bad), String(bad)).toEqual([]);
    expect(sides({ mint: { min: -1, max: 1.5 } })[0].value).toEqual({ key: 'limitNone', vars: {} });
    expect(sides({ mint: { min: 100, max: 10 } })[0].value).toEqual({ key: 'limitNone', vars: {} });
    expect(sides({ mint: { disabled: 'true' } })[0].paused).toBe(false);
  });

  it('has every key it can return in both languages', () => {
    for (const lang of ['en', 'es'] as const) {
      const all = [{ mint: { min: 1, max: 9 } }, { mint: { min: 1 } }, { mint: { min: 5 } }, { mint: { max: 1 } }, { mint: { max: 5 } }, { mint: {} }, { mint: { disabled: true } }];
      for (const limits of all) {
        for (const fact of sides(limits, lang)) {
          for (const key of [fact.key, fact.value?.key, fact.paused ? 'limitPaused' : undefined]) if (key) expect(MESSAGES[lang][key], `${lang}.${key}`).toBeTruthy();
        }
      }
    }
  });
});

describe('metaFacts', () => {
  it('is what the hover peek and the mint detail show: runs and software, then deposit and withdrawal limits', () => {
    const m = { history: [1, 2], version: 'Nutshell/0.22.1', limits: { mint: { min: 1, max: 500_000 }, melt: { disabled: true } } };
    expect(metaFacts(m, 'en')).toEqual({
      run: runFacts(m),
      limits: limitFacts(m.limits, 'en'),
    });
    expect(metaFacts(m, 'en').limits.map((f) => f.key)).toEqual(['limitMint', 'limitMelt']);
  });

  it('omits the limits when the ranking has none, so the peek does not invent a row', () => {
    const m = { history: [true], version: null };
    expect(metaFacts(m, 'es')).toEqual({ run: runFacts(m), limits: [] });
  });
});
