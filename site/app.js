import { locale, MESSAGES, pickLanguage, translate } from './i18n.js';
import {
  checkSummary,
  checkTier,
  APP_VERSION,
  CHANGELOG_KEYS,
  CHANGELOG_VERSION,
  feeStates,
  feeFaqCaption,
  feeFlag,
  feeView,
  formatBuenosAiresTime,
  formatMeasure,
  formatPercent,
  expandedAfterModeChange,
  formatScore,
  HOVER_MEDIA,
  headerMorph,
  isDialogBackdrop,
  isHighlightedRank,
  isScoredPart,
  metaFacts,
  LIT_BY_FOCUS,
  markChangelogSeen,
  matchesMint,
  mintInitials,
  normalizeQuery,
  openedByPointer,
  openFaqTarget,
  parseLinkedText,
  partCell,
  pickIgnite,
  plainText,
  scoreRing,
  scoreTier,
  shouldShowChangelog,
  splitChecks,
  toggleExpanded,
} from './view.js';
import { scoreTen, scoreTotal } from './score.js';
import { isHttpsUrl, isLocalIcon } from './urls.js';
import {
  createIgnitePlayer,
  isSoundClickTarget,
  openAudioContext,
  readSoundMuted,
  writeSoundMuted,
} from './sound.js';

const STORAGE_KEY = 'auditorcillo-lang';
const CREATION_BLOCK = { height: 976083, hash: '000000000000000000020655834cd975ec2b84b30a0e9c0fc95c93fd189e8161' };
const PARTS = [
  ['availability', 'colAvailability'],
  ['nuts', 'colNuts'],
  ['keysets', 'colKeysets'],
  ['info', 'colInfo'],
  ['fees', 'colFees'],
];
const FAQ_HREFS = {
  'faq-score': '#faq-score',
  'faq-fees': '#faq-fees',
  'faq-cashu': '#faq-cashu',
  'faq-nuts': '#faq-nuts',
  'faq-keyset': '#faq-keyset',
  'faq-limits': '#faq-limits',
  'faq-discovered': '#faq-discovered',
  'faq-checks': '#faq-checks',
  'faq-update': '#faq-update',
  'faq-fraud': '#faq-fraud',
  'faq-source': '#faq-source',
};
const CREDIT_HREFS = {
  project: 'https://github.com/Fierillo/auditorcillo',
  author: 'https://github.com/Fierillo',
  block: 'https://mempool.space/block/' + CREATION_BLOCK.hash,
};
const SVG_NS = 'http://www.w3.org/2000/svg';
const el = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text ?? '', className: cls ?? '' });

function svgEl(name, attrs) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

/** An in-page link styled as a FAQ link, or an external one that opens in a new tab without a referrer. */
function linkTo(text, href) {
  const inPage = href.startsWith('#');
  const a = el('a', text, inPage ? 'faq-link' : '');
  a.href = href;
  if (!inPage) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
  return a;
}

function appendLinked(node, text, hrefs) {
  node.replaceChildren();
  for (const part of parseLinkedText(text)) {
    const href = part.type === 'link' && Object.hasOwn(hrefs, part.id) ? hrefs[part.id] : null;
    node.append(href ? linkTo(part.value, href) : document.createTextNode(part.value));
  }
  return node;
}

function faqFocusTarget(hash) {
  if (typeof hash !== 'string' || !hash.startsWith('#faq-')) return null;
  const node = document.getElementById(hash.slice(1));
  if (!node) return null;
  const details = node.tagName === 'DETAILS' ? node : node.closest?.('details');
  if (!details) return null;
  return details.querySelector('summary') ?? details;
}

function revealFaqHash(hash = location.hash) {
  if (!openFaqTarget(hash, document)) return;
  const target = faqFocusTarget(hash);
  if (!target) return;
  if (target.tabIndex < 0 && target.tagName !== 'SUMMARY' && !target.hasAttribute('tabindex')) {
    target.tabIndex = -1;
  }
  target.focus({ preventScroll: true });
  const details = target.closest?.('details') ?? target;
  details.scrollIntoView({
    behavior: reducedMotion.matches ? 'auto' : 'smooth',
    block: 'start',
  });
}

let lang = pickLanguage(localStorage.getItem(STORAGE_KEY), navigator.language);
let ranking = null;
let loadFailed = false;
let query = '';
let dialogMint = null;
/** URLs of the cards open in place (touch only). */
let expanded = new Set();
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const hoverCapable = window.matchMedia(HOVER_MEDIA);

const t = (key, vars) => translate(MESSAGES, lang, key, { version: APP_VERSION, changelog: CHANGELOG_VERSION, ...vars });
const checkLabel = (name) => {
  const key = 'check_' + name;
  const label = t(key);
  return label === key ? name : label;
};

function applyStatic() {
  document.documentElement.lang = lang;
  document.title = t('title');
  for (const node of document.querySelectorAll('[data-i18n]')) appendLinked(node, t(node.dataset.i18n), FAQ_HREFS);
  for (const node of document.querySelectorAll('[data-i18n-aria]')) node.setAttribute('aria-label', t(node.dataset.i18nAria));
  for (const node of document.querySelectorAll('[data-i18n-title]')) node.setAttribute('title', t(node.dataset.i18nTitle));
  for (const node of document.querySelectorAll('[data-i18n-placeholder]')) node.setAttribute('placeholder', t(node.dataset.i18nPlaceholder));
  fillWhatsNew();
  applySoundButton();
  for (const btn of document.querySelectorAll('[data-lang]')) btn.setAttribute('aria-pressed', String(btn.dataset.lang === lang));
  const intro = document.querySelector('.tagline');
  if (intro) appendLinked(intro, t('intro'), FAQ_HREFS);
  const feesLegend = document.getElementById('fees-legend');
  if (feesLegend) appendLinked(feesLegend, t('feesLegend'), FAQ_HREFS);
  fillFeeStates();
  const height = CREATION_BLOCK.height.toLocaleString(locale(lang));
  const block = document.getElementById('footer-block');
  if (block) appendLinked(block, t('footerBlock', { height }), CREDIT_HREFS);
  const credit = document.getElementById('footer-credit');
  if (credit) appendLinked(credit, t('footerCredit'), CREDIT_HREFS);
  fillScoreFaq();
}

/** The what's-new list is filled from CHANGELOG_KEYS so a language change updates it in place. */
function fillWhatsNew() {
  const list = document.getElementById('whats-new-list');
  if (!list) return;
  list.replaceChildren(...CHANGELOG_KEYS.map((key) => el('li', t(key))));
}

/** The fees FAQ lists each state's tag, what it means, and a card-text sample when there is one. */
function fillFeeStates() {
  const list = document.getElementById('faq-fees-states');
  if (!list) return;
  list.replaceChildren(...feeStates(lang).map((state) => {
    const flag = feeFlag(state);
    const item = el('li');
    item.append(el('span', t(flag.key), `chip ${flag.tier}`), document.createTextNode(feeFaqCaption(state, t)));
    return item;
  }));
}

function fillScoreFaq() {
  const node = document.getElementById('faq-score-a');
  if (node && ranking) appendLinked(node, t('faqScoreA', ranking.weights), FAQ_HREFS);
}

/** A whole 0–10 score as «n/10», or a dash when there is none. */
const displayTen = (value) => (value == null ? '—' : t('scoreOutOfTen', { score: formatScore(value) }));

/** The mint's display name: its declared name, or its URL. */
const mintName = (m) => m.name || m.url;

/** The mint's logo, or its initials when it has no local icon or the icon fails to load. */
function portrait(m) {
  const fallback = el('div', mintInitials(m.name, m.url), 'score-logo-img-fallback');
  fallback.setAttribute('aria-hidden', 'true');
  if (!isLocalIcon(m.iconUrl)) return fallback;
  const img = document.createElement('img');
  img.className = 'score-logo-img';
  img.referrerPolicy = 'no-referrer';
  img.loading = 'lazy';
  img.decoding = 'async';
  img.alt = '';
  img.addEventListener('error', () => img.replaceWith(fallback));
  img.src = m.iconUrl;
  return img;
}

/** What both the card and the dialog show of a mint, computed once per render. */
function mintView(m, weights) {
  const total = scoreTotal(m.score, weights);
  return { total, ring: scoreRing(total), fee: feeView(m.fees, m.inputFeePpk, lang) };
}

function scoreBadge(ring, ariaLabel, m) {
  const wrap = el('div', '', 'score-badge');
  if (ariaLabel) {
    wrap.setAttribute('role', 'img');
    wrap.setAttribute('aria-label', ariaLabel);
  }
  const frame = el('div', '', 'score-ring-frame');
  const svg = svgEl('svg', {
    class: 'score-ring',
    viewBox: `0 0 ${ring.size} ${ring.size}`,
    'aria-hidden': 'true',
  });
  const common = {
    cx: ring.cx,
    cy: ring.cy,
    r: ring.radius,
    fill: 'none',
    'stroke-width': ring.strokeWidth,
    'stroke-linecap': ring.linecap,
    transform: `rotate(${ring.rotate} ${ring.cx} ${ring.cy})`,
  };
  for (const segment of ring.segments) {
    svg.append(svgEl('circle', {
      class: 'score-ring-track',
      ...common,
      'stroke-dasharray': ring.dashArray,
      'stroke-dashoffset': segment.dashOffset,
    }));
  }
  for (const segment of ring.segments) {
    if (!segment.filled) continue;
    svg.append(svgEl('circle', {
      class: 'score-ring-arc',
      ...common,
      stroke: 'currentColor',
      'stroke-dasharray': ring.dashArray,
      'stroke-dashoffset': segment.dashOffset,
    }));
  }
  const logo = el('div', '', 'score-logo');
  logo.setAttribute('aria-hidden', 'true');
  logo.append(portrait(m));
  frame.append(svg, logo);
  const readout = el('div', '', 'score-readout');
  readout.setAttribute('aria-hidden', 'true');
  const unit = el('span', '/10', 'score-unit');
  readout.append(el('span', ring.label, 'score-value'), unit);
  wrap.append(frame, readout);
  return wrap;
}

/** With `percent` null the meter has no bar: the value is not a measurement. */
function meter(label, valueText, percent, tier) {
  const wrap = el('div', '', 'meter');
  const lab = el('div', '', 'meter-label');
  lab.append(label, el('span', valueText, 'value'));
  wrap.append(lab);
  if (percent == null) return wrap;
  const track = svgEl('svg', {
    class: 'track',
    viewBox: '0 0 100 4',
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
  });
  track.append(svgEl('rect', { class: tier ? `fill ${tier}` : 'fill', x: 0, y: 0, width: percent, height: 4 }));
  wrap.append(track);
  return wrap;
}

function metaItem(label, value) {
  const item = el('span');
  item.append(appendLinked(el('span'), label, FAQ_HREFS), document.createTextNode(' '), el('span', value, 'value'));
  return item;
}

/** Runs, software, and deposit and withdrawal limits, labelled; a paused side is a red chip. Nothing for a ranking.json without limits. The dialog's meta row and the card's peek share them. */
const metaItems = (m) => {
  const { run, limits } = metaFacts(m, lang);
  return [
    ...run.map(({ key, value }) => metaItem(t(key), value ?? t('unknownVersion'))),
    ...limits.map(({ key, paused, value }) => {
      if (!paused) return metaItem(t(key), t(value.key, value.vars));
      const item = el('span');
      item.append(appendLinked(el('span'), t(key), FAQ_HREFS), document.createTextNode(' '), statusChip({ text: t('limitPaused'), tier: 'fail' }));
      return item;
    }),
  ];
};

const latencyItem = (m) => metaItem(t('latencyLabel'), formatMeasure(m.latencyMs, (latency) => t('latencyMs', { latency })));

/** The mint's name, linked to its website when it has a safe one, and its URL unless `url` is false. */
function mintTitle(m, { url }) {
  const linked = isHttpsUrl(m.websiteUrl);
  const name = el(linked ? 'span' : 'div', mintName(m), 'name');
  const mint = el('div', '', 'mint');
  if (linked) {
    const site = linkTo('', m.websiteUrl);
    site.className = 'mint-site';
    site.setAttribute('aria-label', t('openMintSite', { name: mintName(m) }));
    const hint = el('span', '↗', 'ext');
    hint.setAttribute('aria-hidden', 'true');
    name.append(hint);
    site.append(name);
    mint.append(site);
  } else {
    const plain = el('div', '', 'mint-plain');
    plain.append(name);
    mint.append(plain);
  }
  if (url) mint.append(el('div', m.url, 'url'));
  return mint;
}

function keyStatuses(m, fee) {
  const items = [];
  if (m.score.alerts.length) items.push({ text: t('fraudShort'), tier: 'fail' });
  if (m.scam) items.push({ text: t('scam'), tier: 'fail' });
  else if (m.pending) items.push({ text: t('pending'), tier: 'mid' });
  if (m.timedOut) items.push({ text: t('timedOut'), tier: 'mid' });
  else if (!m.online) items.push({ text: t('offline'), tier: 'fail' });
  else if (!m.scam && !m.score.alerts.length) items.push({ text: t('online'), tier: 'ok' });
  const flag = feeFlag(fee);
  items.push({ text: t(flag.key), tier: flag.tier, faq: 'faq-fees' });
  if (m.discovered === true) items.push({ text: t('discovered'), tier: 'info', faq: 'faq-discovered' });
  return items;
}

function statusChip({ text, tier, faq }) {
  const chip = el('span', faq ? '' : text, `chip ${tier}`);
  if (faq) chip.append(linkTo(text, FAQ_HREFS[faq]));
  return chip;
}

/** A row of status chips; the card and the dialog both build theirs here. */
function chipRow(chips) {
  const row = el('div', '', 'chips');
  row.append(...chips);
  return row;
}

/** «n of m checks» (with its FAQ link token) and its tier; tier null when the mint ran no checks. */
function checksLine(m) {
  const summary = checkSummary(m.checks, m.unrun);
  return { tier: checkTier(summary.passed, summary.total), text: t('checksPassed', summary) };
}

function extraStatus(m) {
  const chips = [];
  if (m.noTime) chips.push(statusChip({ text: t('noTime'), tier: 'mid' }));
  else if (m.notMeasured) chips.push(statusChip({ text: t('notMeasured', { check: checkLabel(m.notMeasured) }), tier: 'mid' }));
  const checks = checksLine(m);
  if (checks.tier) chips.push(appendLinked(el('span', '', `chip ${checks.tier}`), checks.text, FAQ_HREFS));
  return chips;
}

function appendChecks(root, m) {
  const names = Object.entries(m.checks ?? {});
  if (!names.length) return;
  const section = el('section', '', 'checks');
  section.append(el('h3', t('checks')));
  const appendList = (entries) => {
    const ul = el('ul');
    for (const [name, c] of entries) {
      ul.append(el('li', `${c.ok ? '✓' : '✗'} ${checkLabel(name)}${c.error ? ` (${c.error})` : ''}`, c.ok ? 'ok' : 'fail'));
    }
    section.append(ul);
  };
  const paidTime = formatBuenosAiresTime(m.paidCheckedAt, lang);
  const paidNote = () => section.append(el('p', t('paidCheckedAt', { time: paidTime }), 'checks-paid'));
  const { publicChecks, cycleChecks } = splitChecks(m.checks);
  if (paidTime && cycleChecks.length) {
    if (publicChecks.length) appendList(publicChecks);
    paidNote();
    appendList(cycleChecks);
  } else {
    appendList(names);
    if (paidTime) paidNote();
  }
  root.append(section);
}

function appendParts(root, m, weights, fee) {
  const parts = el('div', '', 'parts');
  for (const [part, labelKey] of PARTS) {
    const label = appendLinked(el('span'), t(labelKey), FAQ_HREFS);
    const value = m.score.parts[part];
    const { text, percent } = partCell(part, value, weights[part], fee);
    const valueText = text ? t(text.key, text.vars) : displayTen(scoreTen(value, weights[part]));
    parts.append(meter(label, valueText, percent, percent == null ? '' : scoreTier(percent)));
  }
  root.append(parts);
}

/** Gives a card or the dialog the mint's tone: its score's ring color, nothing else. */
const applyTone = (node, view) => node.setAttribute('data-ring-color', view.ring.stroke);

/** What the card and the dialog both show: rank, title and status chips, the score ring, and uptime and latency. */
function mintSummary(m, i, view, { url, chips, ariaLabel }) {
  const who = el('div', '', 'who');
  if (isHighlightedRank(i, view.total)) who.classList.add(`place-${i + 1}`);
  const title = mintTitle(m, { url });
  title.append(chipRow(chips));
  who.append(el('div', String(i + 1), 'rank'), title);
  const head = el('div', '', 'card-head');
  head.append(who);
  const badge = scoreBadge(view.ring, ariaLabel, m);
  const vitals = el('div', '', 'meta card-vitals');
  vitals.append(metaItem(t('uptime'), formatPercent(m.uptime)), latencyItem(m));
  return { head, badge, vitals };
}

/** The mint's full detail below its summary: fraud alert, parts, runs and software, and checks. The dialog and the touch accordion both show it. */
function appendMintDetail(root, m, weights, view) {
  if (m.score.alerts.length) {
    root.append(appendLinked(el('div', '', 'banner'), t('fraud', { alerts: m.score.alerts.map(checkLabel).join(', ') }), FAQ_HREFS));
  }
  appendParts(root, m, weights, view.fee);
  const meta = el('div', '', 'meta');
  meta.append(...metaItems(m));
  root.append(meta);
  appendChecks(root, m);
  return root;
}

function renderMintDetails(m, i, weights, view) {
  const title = el('h2', mintName(m), 'sr-only');
  title.id = 'mint-dialog-title';
  const { head, badge, vitals } = mintSummary(m, i, view, {
    url: true,
    chips: [...keyStatuses(m, view.fee).map(statusChip), ...extraStatus(m)],
    ariaLabel: `${t('colScore')}: ${displayTen(view.total)}`,
  });
  const root = el('div');
  root.append(title, head, badge, vitals);
  return appendMintDetail(root, m, weights, view);
}

function fillMintDialog() {
  if (!dialogMint) return;
  const { m, i, weights, view } = dialogMint;
  applyTone(dialog, view);
  document.getElementById('mint-dialog-body').replaceChildren(renderMintDetails(m, i, weights, view));
}

function openMintDialog(m, i, weights, view, pointer) {
  dialogMint = { m, i, weights, view, pointer };
  fillMintDialog();
  openDialog(dialog);
}

/** What a hover card unfolds below itself: the fee, each scored part, checks, runs, software, deposit and withdrawal limits, and a hint to open the dialog. */
function cardPeek(m, weights, fee) {
  const peek = el('div', '', 'card-peek');
  peek.setAttribute('aria-hidden', 'true');
  const scores = el('div', '', 'meta');
  scores.append(...PARTS.filter(([part]) => isScoredPart(weights[part]))
    .map(([part, labelKey]) => metaItem(plainText(t(labelKey)), displayTen(scoreTen(m.score.parts[part], weights[part])))));
  const facts = el('div', '', 'meta');
  const checks = checksLine(m);
  if (checks.tier) facts.append(el('span', plainText(checks.text)));
  facts.append(...metaItems(m));
  peek.append(el('div', t(fee.key, fee.vars)), scores, facts, el('div', t('seeDetails'), 'peek-hint'));
  return peek;
}

function renderMint(m, i, weights, view) {
  const card = el('li', '', 'card');
  if (m.score.alerts.length) card.classList.add('has-fraud');
  card.dataset.url = m.url;
  /** The card starts with a random neon ignition and picks a new one, with its sound, each time it lights up (not while it already is). */
  const reignite = (play) => {
    const index = pickIgnite(Number(card.dataset.ignite));
    card.dataset.ignite = String(index);
    if (play) igniteSound.play(index);
  };
  reignite(false);
  card.addEventListener('mouseenter', () => { if (!card.matches(LIT_BY_FOCUS)) reignite(true); });
  card.addEventListener('focusin', (event) => {
    if (card.matches(LIT_BY_FOCUS) && !card.contains(event.relatedTarget) && !card.matches(':hover')) reignite(true);
  });
  const silence = (event) => {
    const next = event.relatedTarget;
    if (next instanceof Node && card.contains(next)) return;
    if (card.matches(`:hover, ${LIT_BY_FOCUS}`)) return;
    igniteSound.stop();
  };
  card.addEventListener('mouseleave', silence);
  card.addEventListener('focusout', silence);

  const nameText = mintName(m);
  const { ring, fee } = view;
  applyTone(card, view);
  const statuses = keyStatuses(m, fee);
  const openLabel = t('openMintDetails', { name: nameText, score: ring.label });
  const statusText = statuses.map((item) => item.text).join(', ');
  const { head, badge, vitals } = mintSummary(m, i, view, { url: false, chips: statuses.map(statusChip), ariaLabel: '' });
  const vitalsText = [...vitals.children].map((item) => item.textContent).join(', ');
  const button = el('button', '', 'card-open');
  button.type = 'button';
  button.setAttribute('aria-label', [openLabel, statusText, vitalsText].filter(Boolean).join('. '));

  badge.setAttribute('aria-hidden', 'true');

  button.append(badge, vitals);
  card.append(head, button);
  if (hoverCapable.matches) {
    button.append(cardPeek(m, weights, fee));
    button.setAttribute('aria-haspopup', 'dialog');
    button.addEventListener('click', (event) => openMintDialog(m, i, weights, view, openedByPointer(event)));
    return card;
  }
  /** On touch the card opens in place with the dialog's detail, built only while it is open. */
  const detail = el('div', '', 'card-detail');
  detail.id = `mint-detail-${i}`;
  button.setAttribute('aria-controls', detail.id);
  const show = (open) => {
    button.setAttribute('aria-expanded', String(open));
    card.classList.toggle('expanded', open);
    detail.replaceChildren();
    if (open) appendMintDetail(detail, m, weights, view);
    detail.hidden = !open;
  };
  card.append(detail);
  show(expanded.has(m.url));
  button.addEventListener('click', () => {
    expanded = toggleExpanded(expanded, m.url);
    show(expanded.has(m.url));
  });
  return card;
}

function render() {
  const list = document.getElementById('ranking');
  const clear = document.getElementById('search-clear');
  clear.hidden = normalizeQuery(query) === '';

  if (loadFailed) {
    list.replaceChildren(el('li', t('loadError'), 'status error'));
    return;
  }
  if (!ranking) return;
  const { generatedAt, weights, mints } = ranking;
  document.getElementById('updated').textContent = t('updated', {
    time: formatBuenosAiresTime(generatedAt, lang) ?? '',
  });
  fillScoreFaq();
  const views = mints.map((m) => mintView(m, weights));
  const shown = mints
    .map((m, i) => [m, i])
    .filter(([m]) => matchesMint(m.name, m.url, query));
  if (!shown.length) {
    const empty = el('li', '', 'status');
    const img = document.createElement('img');
    img.className = 'mascot-empty';
    img.src = 'logo.svg';
    img.width = 80;
    img.height = 92;
    img.alt = '';
    empty.append(img, el('p', t('searchEmpty', { query: query.trim() })));
    list.replaceChildren(empty);
  } else {
    list.replaceChildren(...shown.map(([m, i]) => renderMint(m, i, weights, views[i])));
  }
  if (dialogMint) {
    const index = mints.findIndex((mint) => mint.url === dialogMint.m.url);
    if (index >= 0) {
      dialogMint = { ...dialogMint, m: mints[index], i: index, weights, view: views[index] };
      fillMintDialog();
    }
  }
}

function setLang(next) {
  lang = next;
  localStorage.setItem(STORAGE_KEY, lang);
  applyStatic();
  render();
}

for (const btn of document.querySelectorAll('[data-lang]')) {
  btn.addEventListener('click', () => setLang(btn.dataset.lang));
}

const search = document.getElementById('search');
search.addEventListener('input', () => { query = search.value; render(); });
document.getElementById('search-clear').addEventListener('click', () => {
  query = '';
  search.value = '';
  render();
  search.focus();
});

const dialog = document.getElementById('mint-dialog');
const changelog = document.getElementById('whats-new');
const changelogOpen = document.getElementById('whats-new-open');
/** localStorage itself throws when the browser blocks storage; then the changelog never auto-opens. */
const changelogStore = (() => { try { return window.localStorage; } catch { return null; } })();
const soundStore = changelogStore;
let soundMuted = readSoundMuted(soundStore);
let audioCtx = null;
const getAudioContext = () => audioCtx;
const igniteSound = createIgnitePlayer({
  getContext: getAudioContext,
  now: () => getAudioContext()?.currentTime ?? 0,
  isMuted: () => soundMuted,
  reducedMotion: () => reducedMotion.matches,
});
const soundToggle = document.getElementById('sound-toggle');
function applySoundButton() {
  if (!soundToggle) return;
  soundToggle.setAttribute('aria-pressed', String(!soundMuted));
  const label = t(soundMuted ? 'soundOff' : 'soundOn');
  soundToggle.setAttribute('aria-label', label);
  soundToggle.setAttribute('title', label);
}
soundToggle?.addEventListener('click', () => {
  soundMuted = !soundMuted;
  writeSoundMuted(soundStore, soundMuted);
  igniteSound.setMuted(soundMuted);
  applySoundButton();
});
const unlockSound = () => {
  if (!audioCtx) audioCtx = openAudioContext();
  igniteSound.unlock();
};
document.addEventListener('pointerdown', unlockSound);
document.addEventListener('keydown', unlockSound);
document.addEventListener('click', (event) => {
  if (!isSoundClickTarget(event.target)) return;
  unlockSound();
  igniteSound.tap();
});

function bindDialog(node) {
  node.querySelector('.site-dialog-close').addEventListener('click', () => node.close());
  node.addEventListener('click', (event) => {
    if (isDialogBackdrop(event)) node.close();
  });
}

function openDialog(node) {
  if (node !== dialog && dialog.open) dialog.close();
  if (node !== changelog && changelog.open) changelog.close();
  if (!node.open) node.showModal();
  changelogOpen.setAttribute('aria-expanded', String(changelog.open));
}

bindDialog(dialog);
bindDialog(changelog);
changelog.addEventListener('close', () => {
  markChangelogSeen(changelogStore);
  changelogOpen.setAttribute('aria-expanded', 'false');
});
changelogOpen.addEventListener('click', () => openDialog(changelog));
/** Turning a window between hover and touch re-renders the cards for the new mode, never leaving a dialog and an accordion open together. */
hoverCapable.addEventListener('change', () => {
  expanded = expandedAfterModeChange(expanded, { hoverCapable: hoverCapable.matches, dialogUrl: dialog.open ? dialogMint?.m.url ?? null : null });
  if (!hoverCapable.matches && dialog.open) dialog.close();
  render();
});
/** The dialog hands focus back to the card that opened it; after a mouse or tap open, drop it so the card does not stay lit. */
dialog.addEventListener('close', () => {
  const focused = document.activeElement;
  if (dialogMint?.pointer && focused instanceof HTMLElement && focused.closest('.card')) focused.blur();
  dialogMint = null;
});

document.addEventListener('click', (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const link = target.closest('a[href^="#faq-"]');
  if (!link) return;
  const href = link.hash || link.getAttribute('href');
  if (dialog.open) dialog.close();
  revealFaqHash(href);
  requestAnimationFrame(() => revealFaqHash(href));
});
window.addEventListener('hashchange', () => revealFaqHash());

const topbar = document.querySelector('.topbar');
const heroTitle = document.querySelector('h1');
const heroMark = heroTitle.querySelector('.wordmark');
const barMark = heroMark.cloneNode(true);
topbar.querySelector('.topbar-mark').append(barMark);
let morphBase = null;
let morphFrame = 0;
function measureMorph() {
  heroMark.style.transform = '';
  const big = heroMark.getBoundingClientRect();
  const small = barMark.getBoundingClientRect();
  morphBase = {
    big: { top: big.top + window.scrollY, left: big.left, width: big.width },
    small: { top: small.top, left: small.left, width: small.width },
  };
}
function applyMorph() {
  morphFrame = 0;
  if (!morphBase) measureMorph();
  const { x, scale, docked } = headerMorph(window.scrollY, morphBase.big, morphBase.small);
  heroMark.style.transform = reducedMotion.matches ? '' : `translateX(${x}px) scale(${scale})`;
  heroTitle.classList.toggle('docked', docked);
  topbar.classList.toggle('docked', docked);
}
const scheduleMorph = () => { if (!morphFrame) morphFrame = requestAnimationFrame(applyMorph); };
window.addEventListener('scroll', scheduleMorph, { passive: true });
window.addEventListener('resize', () => { morphBase = null; scheduleMorph(); });
scheduleMorph();
applyStatic();
revealFaqHash();
if (shouldShowChangelog(changelogStore)) openDialog(changelog);
fetch('ranking.json', { cache: 'no-store' })
  .then((r) => r.json())
  .then((data) => { ranking = data; render(); })
  .catch(() => { loadFailed = true; render(); });
