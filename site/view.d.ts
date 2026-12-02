export function scoreTier(score: number): 'high' | 'mid' | 'low';
export function scoreRing(score: number | null | undefined): {
  hue: number;
  stroke: string;
  linecap: 'butt';
  strokeWidth: number;
  radius: number;
  size: number;
  cx: number;
  cy: number;
  rotate: number;
  label: string;
  dashArray: string;
  segments: Array<{ filled: boolean; dashOffset: number }>;
};
export function isScoredPart(weight: number | null | undefined): boolean;
export function partPercent(
  part: number | null | undefined,
  weight: number | null | undefined,
): number;
export function feeView(
  fees: { keptPct?: unknown } | null | undefined,
  inputFeePpk: unknown,
  lang: string,
): { key: 'feeMeasured' | 'feeDeclared' | 'feeDeclaredFree' | 'feeNotMeasured'; vars: Record<string, string> };
export function feeFlag(fee: { key: string }): { key: 'feeEstimated' | 'feeDeclaredFreeFlag' | 'feeNotMeasured' | 'feeMeasuredFlag'; tier: 'mid' | 'info' | 'fail' | 'ok' };
export function feeStates(lang: string): Array<ReturnType<typeof feeView>>;
export function feeFaqCaption(
  state: { key: string; vars?: Record<string, string> },
  t: (key: string, vars?: Record<string, string>) => string,
): string;
export function partCell<F>(
  part: string,
  value: number | null | undefined,
  weight: number | null | undefined,
  fee: F,
): { text: F | { key: 'partNotMeasured'; vars: Record<string, string> } | null; percent: number | null };
export function formatScore(value: number | null | undefined): string;
export function formatMeasure(value: number | null | undefined, unit: (text: string) => string): string;
export function formatPercent(value: number | null | undefined): string;
export function checkSummary(
  checks: Record<string, { ok: boolean }> | null | undefined,
  unrun?: readonly number[] | null,
): { passed: number; total: number };
export function isHighlightedRank(index: number, total: number): boolean;
export function checkTier(passed: number, total: number): 'ok' | 'mid' | 'fail' | null;
export function normalizeQuery(value: string | null | undefined): string;
export function matchesMint(
  name: string | null | undefined,
  url: string | null | undefined,
  query: string | null | undefined,
): boolean;
export function mintInitials(name: string | null | undefined, url: string | null | undefined): string;
export type LinkedTextPart =
  | { type: 'text'; value: string }
  | { type: 'link'; id: string; value: string };
export function parseLinkedText(text: string | null | undefined): LinkedTextPart[];
export function runFacts(m: { history?: readonly unknown[]; version?: string | null }): Array<{ key: string; value: string | null }>;
export type LimitFact = { key: string; paused: boolean; value: { key: string; vars: Record<string, string> } | null };
export function limitFacts(limits: unknown, lang: string): LimitFact[];
export function metaFacts(m: { history?: readonly unknown[]; version?: string | null; limits?: unknown }, lang: string): { run: ReturnType<typeof runFacts>; limits: LimitFact[] };
export const HOVER_MEDIA: string;
export function toggleExpanded(expanded: ReadonlySet<string>, url: string): Set<string>;
export function expandedAfterModeChange(expanded: ReadonlySet<string>, mode: { hoverCapable: boolean; dialogUrl: string | null }): Set<string>;
export const LIT_BY_FOCUS: string;
export function openedByPointer(event: { detail?: number } | null | undefined): boolean;
export function plainText(text: string | null | undefined): string;
export function openFaqTarget(hash: string, root: { getElementById?: (id: string) => { tagName: string; closest?: (selector: string) => { open: boolean } | null } | null; querySelectorAll?: (selector: string) => Iterable<{ open: boolean }> }): boolean;
export function headerMorph(
  scrollY: number,
  big: { top: number; left: number; width: number },
  small: { top: number; left: number; width: number },
): { x: number; scale: number; docked: boolean };
export function splitChecks<T>(checks: Record<string, T> | null | undefined): {
  publicChecks: Array<[string, T]>;
  cycleChecks: Array<[string, T]>;
};
export function formatBuenosAiresTime(iso: string | null | undefined, lang: string): string | null;
export const IGNITE_TIME_MS: number;
export type IgnitePulse = { at: number; intensity: number };
export type IgnitePattern = { pulses: IgnitePulse[]; settle: number };
export const IGNITE_PATTERNS: readonly IgnitePattern[];
export const IGNITE_VARIANTS: number;
export function pickIgnite(previous: number | undefined, rng?: () => number): number;
/** Must match package.json version; shown in the header. */
export const APP_VERSION: string;
/** The major.minor.0 of APP_VERSION: id of the what's-new dialog, bumped only on a minor or major. */
export const CHANGELOG_VERSION: string;
export const CHANGELOG_STORAGE_KEY: string;
/** i18n keys of the items for the current pass only; not a running history. */
export const CHANGELOG_KEYS: readonly ['whatsNewSound', 'whatsNewLimits', 'whatsNewFeeColors', 'whatsNewDiscovery', 'whatsNewIcons', 'whatsNewFaq'];
export function shouldShowChangelog(
  storage: { getItem(key: string): string | null } | null | undefined,
  version?: string,
): boolean;
export function markChangelogSeen(
  storage: { setItem(key: string, value: string): void } | null | undefined,
  version?: string,
): void;
export function isDialogBackdrop(
  event: { target?: unknown; currentTarget?: unknown } | null | undefined,
): boolean;

