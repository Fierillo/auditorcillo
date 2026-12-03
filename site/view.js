import { isFeePpk, isKeptPct } from './fees.js';
import { locale } from './i18n.js';
import { limitRange } from './limits.js';
import { scoreTen } from './score.js';

export function scoreTier(score) {
  if (score >= 80) return 'high';
  if (score >= 50) return 'mid';
  return 'low';
}

function barPercent(value) {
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

/** Geometry, color and 10 segments of the thick SVG score ring for a whole 0–10 score: one full segment per point,
 * and one red segment at 0 so the ring can still ignite. */
export function scoreRing(score) {
  const radius = (RING_SIZE - RING_STROKE) / 2;
  const circumference = 2 * Math.PI * radius;
  const whole = scoreTen(score, 10) ?? 0;
  const hue = ringHue(whole / RING_SEGMENTS);
  const slot = circumference / RING_SEGMENTS;
  const lit = Math.max(1, whole);
  return {
    hue,
    stroke: `hsl(${hue}, 72%, 56%)`,
    linecap: 'butt',
    strokeWidth: RING_STROKE,
    radius,
    size: RING_SIZE,
    cx: RING_SIZE / 2,
    cy: RING_SIZE / 2,
    rotate: -90,
    label: formatScore(whole),
    dashArray: `${slot * (1 - RING_GAP)} ${circumference}`,
    segments: Array.from({ length: RING_SEGMENTS }, (_, index) => ({ filled: index < lit, dashOffset: -index * slot })),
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

/** Duration of one ignite, the same as --ignite-time in styles.css. */
export const IGNITE_TIME_MS = 1600;

/**
 * The five neon ignitions, in time over [0, 1] of IGNITE_TIME_MS: each pulse is a
 * spark, and settle is when the tube stays on. styles.css @keyframes neon-N follow this table.
 * 0 classic flicker, 1 double spark, 2 old tube, 3 buzz then settle, 4 two misses then a hit.
 */
export const IGNITE_PATTERNS = [
  { pulses: [{ at: 0.04, intensity: 0.9 }, { at: 0.14, intensity: 0.7 }], settle: 0.32 },
  { pulses: [{ at: 0.03, intensity: 1 }, { at: 0.1, intensity: 1 }], settle: 0.16 },
  { pulses: [{ at: 0.12, intensity: 0.25 }, { at: 0.32, intensity: 0.35 }, { at: 0.52, intensity: 0.5 }], settle: 0.78 },
  { pulses: [{ at: 0.04, intensity: 0.6 }, { at: 0.1, intensity: 0.75 }, { at: 0.16, intensity: 0.85 }], settle: 0.24 },
  { pulses: [{ at: 0.08, intensity: 1 }, { at: 0.42, intensity: 0.9 }, { at: 0.74, intensity: 1 }], settle: 0.74 },
];

/** How many neon ignitions styles.css defines (`neon-0`…, picked through `data-ignite`). */
export const IGNITE_VARIANTS = IGNITE_PATTERNS.length;

/** A random neon ignition for a card, never the one it just used. `rng` returns a number in [0, 1). */
export function pickIgnite(previous, rng = Math.random) {
  const hasPrevious = Number.isInteger(previous) && previous >= 0 && previous < IGNITE_VARIANTS;
  const choices = hasPrevious ? IGNITE_VARIANTS - 1 : IGNITE_VARIANTS;
  const r = rng();
  const unit = Number.isFinite(r) ? Math.min(Math.max(r, 0), 1 - Number.EPSILON) : 0;
  const pick = Math.floor(unit * choices);
  return hasPrevious && pick >= previous ? pick + 1 : pick;
}

/** The flag every fee state wears in the card and the dialog: its i18n key and chip tier. Only the flag takes the fee's
 * color (estimated yellow, left blank blue, not measured red, measured green); the ring and the tone come from the score alone. */
export function feeFlag(fee) {
  if (fee.key === 'feeMeasured') return { key: 'feeMeasuredFlag', tier: 'ok' };
  if (fee.key === 'feeNotMeasured') return { key: 'feeNotMeasured', tier: 'fail' };
  if (fee.key === 'feeDeclaredFree') return { key: 'feeDeclaredFreeFlag', tier: 'info' };
  return { key: 'feeEstimated', tier: 'mid' };
}

/** One example of every state feeView shows, in the order the fees FAQ explains them. */
export function feeStates(lang) {
  return [feeView(null, 100, lang), feeView(null, 0, lang), feeView({ keptPct: 2 }, null, lang), feeView(null, null, lang)];
}

/** FAQ caption: the explanation, then a card-text sample only when that text has a value. */
export function feeFaqCaption(state, t) {
  const meaning = t(`${state.key}Faq`);
  if (!Object.keys(state?.vars ?? {}).length) return meaning;
  return `${meaning} ${t('faqFeesExample', { text: t(state.key, state.vars) })}`;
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

/** A measurement formatted like a score and handed to `unit`, or a dash when there is none. */
export function formatMeasure(value, unit) {
  const text = formatScore(value);
  return text === '—' ? text : unit(text);
}

/** A percentage formatted like a score, with a % sign; a dash when there is none. */
export const formatPercent = (value) => formatMeasure(value, (text) => `${text}%`);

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

/** The run count and the mint's software, each with its i18n label key; value null when the mint did not say its software. */
export function runFacts(m) {
  return [
    { key: 'runs', value: String(m.history?.length ?? 0) },
    { key: 'software', value: m.version || null },
  ];
}

/** What a mint declares for deposits (NUT-04) and withdrawals (NUT-05) of sat bolt11, as i18n keys with the amounts formatted for `lang`:
 * a paused side says only that (`paused`, no value); a side with no amounts says so; an older ranking.json without limits gives nothing. */
export function limitFacts(limits, lang) {
  const sats = (value) => value.toLocaleString(locale(lang));
  const text = ({ min, max }) => {
    if (min !== undefined && max !== undefined) return { key: 'limitBetween', vars: { min: sats(min), max: sats(max) } };
    if (min !== undefined) return min === 1 ? { key: 'limitFromOne', vars: {} } : { key: 'limitFrom', vars: { min: sats(min) } };
    if (max !== undefined) return max === 1 ? { key: 'limitUpToOne', vars: {} } : { key: 'limitUpTo', vars: { max: sats(max) } };
    return { key: 'limitNone', vars: {} };
  };
  return [['limitMint', limits?.mint], ['limitMelt', limits?.melt]]
    .filter(([, side]) => typeof side === 'object' && side !== null)
    .map(([key, side]) => {
      const paused = side.disabled === true;
      return { key, paused, value: paused ? null : text(limitRange(side.min, side.max)) };
    });
}

/** Runs, software, and the mint's deposit and withdrawal limits: the detail meta row and the hover peek share them. */
export function metaFacts(m, lang) {
  return { run: runFacts(m), limits: limitFacts(m.limits, lang) };
}

/** The one query that splits devices: with hover a card peeks and opens the dialog; without it (touch) it opens in place. */
export const HOVER_MEDIA = '(hover: hover)';

/** The set of open accordion cards with `url` opened or closed; the old set is left as it was. */
export function toggleExpanded(expanded, url) {
  const next = new Set(expanded);
  if (!next.delete(url)) next.add(url);
  return next;
}

/** Open accordion cards after the device mode changes: none on a hover device, and on touch the dialog's mint opens in place. */
export function expandedAfterModeChange(expanded, { hoverCapable, dialogUrl }) {
  if (hoverCapable) return new Set();
  return dialogUrl ? new Set([...expanded, dialogUrl]) : new Set(expanded);
}

/** A card lights up under the pointer or with keyboard focus inside it; never for focus a mouse click or a closing dialog left behind. */
export const LIT_BY_FOCUS = ':has(:focus-visible)';

/** Whether a click came from a mouse or a tap (detail counts the presses) rather than Enter or Space on the button (detail 0). */
export function openedByPointer(event) {
  return (event?.detail ?? 0) > 0;
}

/** The words of an i18n string with its [id]label[/id] link tokens dropped, for places that cannot hold a link. */
export function plainText(text) {
  return parseLinkedText(text).map((part) => part.value).join('');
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

/**
 * The version shown in the header and in the what's-new title. Must match package.json; the
 * static site cannot import it. What's-new copy is replaced on a minor or major (do not append
 * a history) and CHANGELOG_VERSION, the major.minor.0 of APP_VERSION, is bumped so the dialog
 * reopens once. A patch may append one brief line, but that seen key stays on the minor so the
 * dialog does not open again.
 */
export const APP_VERSION = '0.2.1';
export const CHANGELOG_VERSION = '0.2.0';
export const CHANGELOG_STORAGE_KEY = 'auditorcillo-changelog';
/** i18n keys of the items shown in this pass; drop the previous pass's keys. */
export const CHANGELOG_KEYS = ['whatsNewSound', 'whatsNewLimits', 'whatsNewFeeColors', 'whatsNewDiscovery', 'whatsNewIcons', 'whatsNewFaq', 'whatsNewPatch'];

/** Whether the what's-new dialog should open on arrival. A blocked or missing store never auto-opens. */
export function shouldShowChangelog(storage, version = CHANGELOG_VERSION) {
  try {
    return storage.getItem(CHANGELOG_STORAGE_KEY) !== version;
  } catch {
    return false;
  }
}

/** Records that this changelog version has been seen. A blocked or missing store is ignored. */
export function markChangelogSeen(storage, version = CHANGELOG_VERSION) {
  try {
    storage.setItem(CHANGELOG_STORAGE_KEY, version);
  } catch {
    /* storage blocked or missing */
  }
}

/** A click on the <dialog> backdrop, not on the panel inside it. */
export function isDialogBackdrop(event) {
  return !!event && event.target === event.currentTarget;
}

