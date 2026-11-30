import { isFeePpk, isKeptPct } from './fees.js';
import { locale } from './i18n.js';

export function scoreTier(score) {
  if (score >= 80) return 'high';
  if (score >= 50) return 'mid';
  return 'low';
}

export function barPercent(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

const RING_SIZE = 120;
const RING_STROKE = 12;
const RING_SEGMENTS = 10;
const RING_GAP = 0.2;
const RING_HUE_GREEN = 142;
const RING_HUE_AMBER = 48;
const RING_AMBER_AT = 0.55;

/** Hue of the score ring: red at 0, amber/yellow around 5–6, green at 10. */
function ringHue(fraction) {
  if (fraction <= RING_AMBER_AT) return (RING_HUE_AMBER / RING_AMBER_AT) * fraction;
  return RING_HUE_AMBER + (RING_HUE_GREEN - RING_HUE_AMBER) * ((fraction - RING_AMBER_AT) / (1 - RING_AMBER_AT));
}

/** Geometry, color and 10 segments of the thick SVG score ring for a 0–10 score. */
export function scoreRing(scoreTen) {
  const radius = (RING_SIZE - RING_STROKE) / 2;
  const circumference = 2 * Math.PI * radius;
  const fraction =
    typeof scoreTen === 'number' && Number.isFinite(scoreTen) ? Math.min(1, Math.max(0, scoreTen / 10)) : 0;
  const hue = ringHue(fraction);
  const slot = circumference / RING_SEGMENTS;
  const gap = slot * RING_GAP;
  const segmentLength = slot - gap;
  const filled = fraction === 0 ? 1 : fraction * RING_SEGMENTS;
  const segments = Array.from({ length: RING_SEGMENTS }, (_, index) => {
    const fill = Math.min(1, Math.max(0, filled - index));
    return {
      fill,
      dashArray: `${segmentLength * fill} ${circumference}`,
      dashOffset: -index * slot,
    };
  });
  return {
    fraction,
    circumference,
    hue,
    stroke: `hsl(${hue}, 72%, 56%)`,
    linecap: 'butt',
    strokeWidth: RING_STROKE,
    radius,
    size: RING_SIZE,
    cx: RING_SIZE / 2,
    cy: RING_SIZE / 2,
    rotate: -90,
    label: formatScore(fraction * 10),
    segmentLength,
    gap,
    trackDashArray: `${segmentLength} ${circumference}`,
    segments,
  };
}

/** A part counts toward the score only with a positive weight; otherwise it is shown as not measured. */
export function isScoredPart(weight) {
  return typeof weight === 'number' && Number.isFinite(weight) && weight > 0;
}

export function partPercent(part, weight) {
  if (typeof part !== 'number' || !Number.isFinite(part) || !isScoredPart(weight)) return 0;
  return barPercent((part / weight) * 100);
}

/** The fees cell: a fee measured with real sats wins; else the NUT-02 fee the mint declares (thousandths of a sat per token); else not measured. */
export function feeView(fees, inputFeePpk, lang) {
  const number = (value, digits) => value.toLocaleString(locale(lang), { maximumFractionDigits: digits });
  const kept = fees?.keptPct;
  if (isKeptPct(kept)) return { key: 'feeMeasured', vars: { pct: number(kept, 2) } };
  if (inputFeePpk === 0) return { key: 'feeDeclaredFree', vars: {} };
  if (isFeePpk(inputFeePpk)) return { key: 'feeDeclared', vars: { sats: number(inputFeePpk / 1000, 3) } };
  return { key: 'feeNotMeasured', vars: {} };
}

/** One example of every state feeView shows, in the order the fees FAQ explains them. */
export function feeStates(lang) {
  return [feeView(null, 100, lang), feeView(null, 0, lang), feeView({ keptPct: 2 }, null, lang), feeView(null, null, lang)];
}

/** A score part's cell: fees always show `fee` (a feeView); the bar shows only when the part weighs in the score.
 * `text` null means show the part's own score. */
export function partCell(part, value, weight, fee) {
  const percent = isScoredPart(weight) ? partPercent(value, weight) : null;
  if (part === 'fees') return { text: fee, percent };
  return { text: percent == null ? { key: 'partNotMeasured', vars: {} } : null, percent };
}

export function formatScore(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return (Math.round(value * 10) / 10).toString();
}

/** A percentage formatted like a score, with a % sign; a dash when there is none. */
export function formatPercent(value) {
  const text = formatScore(value);
  return text === '—' ? text : `${text}%`;
}

export function checkSummary(checks, unrun) {
  const list = Object.values(checks ?? {});
  const missed = Array.isArray(unrun) ? unrun.length : 0;
  return { passed: list.filter((c) => c.ok).length, total: list.length + missed };
}

export function isHighlightedRank(index, total) {
  return index < 3 && total > 0;
}

export function checkTier(passed, total) {
  if (!total) return null;
  if (passed === total) return 'ok';
  if (passed === 0) return 'fail';
  return 'mid';
}

export function toTen(value, max) {
  if (typeof value !== 'number' || typeof max !== 'number' || !Number.isFinite(value) || !Number.isFinite(max) || max <= 0) {
    return null;
  }
  if (value <= 0) return 0;
  const scaled = Math.round((value / max) * 100) / 10;
  return Math.min(10, Math.max(1, scaled));
}

export function normalizeQuery(value) {
  if (typeof value !== 'string') return '';
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

export function matchesMint(name, url, query) {
  const q = normalizeQuery(query);
  if (!q) return true;
  return normalizeQuery(name ?? '').includes(q) || normalizeQuery(url ?? '').includes(q);
}

function hostLabel(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '').split('.')[0] ?? '';
  } catch {
    return '';
  }
}

export function mintInitials(name, url) {
  const source = typeof name === 'string' && name.trim() ? name.trim() : hostLabel(url);
  const words = source
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  if (words[0]?.length >= 2) return words[0].slice(0, 2).toUpperCase();
  if (words[0]) return words[0][0].toUpperCase();
  return '?';
}

const LINK_TOKEN = /\[([a-z][a-z0-9-]*)\](.+?)\[\/\1\]/g;

/** Splits i18n strings with [id]label[/id] tokens into text and link parts. */
export function parseLinkedText(text) {
  if (typeof text !== 'string' || !text) return [];
  const parts = [];
  let last = 0;
  LINK_TOKEN.lastIndex = 0;
  let match;
  while ((match = LINK_TOKEN.exec(text))) {
    if (match.index > last) parts.push({ type: 'text', value: text.slice(last, match.index) });
    parts.push({ type: 'link', id: match[1], value: match[2] });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ type: 'text', value: text.slice(last) });
  return parts;
}

/** Opens the <details> that a #faq- hash points at and closes the rest. Returns whether one was opened. */
export function openFaqTarget(hash, root) {
  if (typeof hash !== 'string' || !hash.startsWith('#faq-')) return false;
  const id = hash.slice(1);
  if (!/^[A-Za-z][\w-]*$/.test(id)) return false;
  const node = root?.getElementById?.(id);
  if (!node) return false;
  const details = node.tagName === 'DETAILS' ? node : node.closest?.('details');
  if (!details) return false;
  for (const other of root.querySelectorAll?.('details') ?? []) {
    if (other !== details) other.open = false;
  }
  details.open = true;
  return true;
}

/**
 * Scroll-driven shrink of the hero title into the header mark.
 * `big` is the title's document position and size, `small` the header mark's viewport position and size.
 * Returns the horizontal shift and scale (origin top-left) and whether the header mark should take over.
 */
export function headerMorph(scrollY, big, small) {
  const sizes = [scrollY, big.top, big.left, big.width, small.top, small.left, small.width];
  if (!sizes.every(Number.isFinite) || big.width <= 0 || small.width <= 0) return { x: 0, scale: 1, docked: false };
  const distance = big.top - small.top;
  const progress = distance <= 0 ? 1 : Math.min(1, Math.max(0, scrollY) / distance);
  return {
    x: (small.left - big.left) * progress,
    scale: 1 + (small.width / big.width - 1) * progress,
    docked: progress >= 1,
  };
}

export function splitChecks(checks) {
  const publicChecks = [];
  const cycleChecks = [];
  for (const [name, value] of Object.entries(checks ?? {})) {
    if (value?.cycle === true) cycleChecks.push([name, value]);
    else publicChecks.push([name, value]);
  }
  return { publicChecks, cycleChecks };
}

export function formatBuenosAiresTime(iso, lang) {
  if (typeof iso !== 'string' || !iso.trim()) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toLocaleString(locale(lang), { timeZone: 'America/Argentina/Buenos_Aires' });
}
