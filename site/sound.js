import { IGNITE_PATTERNS, IGNITE_TIME_MS } from './view.js';

export const SOUND_STORAGE_KEY = 'auditorcillo-sound';
export const HUM_HOLD_S = 0.5;
export const HUM_FADE_S = 0.35;

/** Clicks and hum for one ignite, in seconds from the start of the pattern. */
export function igniteSchedule(pattern, durationSec) {
  return {
    clicks: (pattern?.pulses ?? []).map((pulse) => ({
      at: pulse.at * durationSec,
      intensity: pulse.intensity,
    })),
    humAt: (pattern?.settle ?? 1) * durationSec,
  };
}

export function readSoundMuted(storage) {
  try {
    return storage.getItem(SOUND_STORAGE_KEY) === 'off';
  } catch {
    return false;
  }
}

export function writeSoundMuted(storage, muted) {
  try {
    storage.setItem(SOUND_STORAGE_KEY, muted ? 'off' : 'on');
  } catch {
    /* storage blocked or missing */
  }
}

export function openAudioContext(Ctor = globalThis.AudioContext || globalThis.webkitAudioContext) {
  try {
    return Ctor ? new Ctor() : null;
  } catch {
    return null;
  }
}

function tagName(node) {
  return (node?.localName || node?.tagName || '').toLowerCase();
}

function attr(node, name) {
  if (typeof node?.getAttribute === 'function') {
    const value = node.getAttribute(name);
    if (value != null) return value;
  }
  return node?.[name];
}

function isDisabled(node) {
  return !!(node?.disabled || attr(node, 'aria-disabled') === 'true');
}

function isInteractiveControl(node) {
  const name = tagName(node);
  if (!name || isDisabled(node)) return false;
  if (name === 'button' || name === 'select' || name === 'textarea' || name === 'summary') return true;
  if (name === 'a' && attr(node, 'href')) return true;
  if (name === 'input' && attr(node, 'type') !== 'hidden') return true;
  const role = attr(node, 'role');
  return role === 'button' || role === 'link' || role === 'tab' || role === 'checkbox'
    || role === 'radio' || role === 'switch' || role === 'menuitem' || role === 'option';
}

/** True when a click landed on a real control (or a dialog backdrop), not on the page background. */
export function isSoundClickTarget(target) {
  let node = target;
  if (node && tagName(node) === '' && node.parentElement) node = node.parentElement;
  if (!node) return false;

  let cursor = node;
  while (cursor) {
    if (tagName(cursor) === 'label' && cursor.control && node !== cursor.control) {
      let inside = node;
      let inControl = false;
      while (inside) {
        if (inside === cursor.control) { inControl = true; break; }
        inside = inside.parentElement;
      }
      if (!inControl) return false;
    }
    cursor = cursor.parentElement;
  }

  let first = true;
  cursor = node;
  while (cursor) {
    if (tagName(cursor) === 'dialog') return first;
    if (isInteractiveControl(cursor)) return true;
    first = false;
    cursor = cursor.parentElement;
  }
  return false;
}

function safeResume(ctx) {
  try {
    if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      return Promise.resolve(ctx.resume()).then(() => ctx.state !== 'suspended', () => false);
    }
  } catch {
    return Promise.resolve(false);
  }
  return Promise.resolve(ctx?.state !== 'suspended');
}

function setGain(param, time, value) {
  if (typeof param.setValueAtTime === 'function') param.setValueAtTime(value, time);
  else param.value = value;
}

function rampGain(param, time, value) {
  const floor = Math.max(value, 0.0001);
  if (typeof param.exponentialRampToValueAtTime === 'function') param.exponentialRampToValueAtTime(floor, time);
  else if (typeof param.linearRampToValueAtTime === 'function') param.linearRampToValueAtTime(value, time);
  else param.value = value;
}

function noiseBuffer(ctx, seconds) {
  const length = Math.max(1, Math.floor((ctx.sampleRate || 44100) * seconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate || 44100);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

/** Subtle fluorescent sparks and a 50/100 Hz hum, scheduled on a Web Audio context. */
function webAudioOutput(ctx) {
  let master = null;
  const live = [];

  function bus() {
    if (!master) {
      master = ctx.createGain();
      master.gain.value = 1;
      master.connect(ctx.destination);
    }
    return master;
  }

  function track(node) {
    live.push(node);
    node.onended = () => {
      try { node.disconnect(); } catch { /* already gone */ }
      const index = live.indexOf(node);
      if (index >= 0) live.splice(index, 1);
    };
  }

  return {
    click(time, intensity) {
      const level = Math.max(0, intensity);
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer(ctx, 0.03);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 2400;
      filter.Q.value = 1.2;
      const noiseGain = ctx.createGain();
      setGain(noiseGain.gain, time, 0.0001);
      rampGain(noiseGain.gain, time + 0.002, 0.045 * level);
      rampGain(noiseGain.gain, time + 0.018, 0.0001);
      src.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(bus());
      const tick = ctx.createOscillator();
      tick.type = 'square';
      tick.frequency.value = 720;
      const tickGain = ctx.createGain();
      setGain(tickGain.gain, time, 0.0001);
      rampGain(tickGain.gain, time + 0.001, 0.02 * level);
      rampGain(tickGain.gain, time + 0.012, 0.0001);
      tick.connect(tickGain);
      tickGain.connect(bus());
      src.start(time);
      src.stop(time + 0.03);
      tick.start(time);
      tick.stop(time + 0.014);
      track(src);
      track(tick);
    },
    tap(time) {
      const ping = (freq, peak, end) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const gain = ctx.createGain();
        setGain(gain.gain, time, 0.0001);
        rampGain(gain.gain, time + 0.004, peak);
        rampGain(gain.gain, time + end, 0.0001);
        osc.connect(gain);
        gain.connect(bus());
        osc.start(time);
        osc.stop(time + end + 0.01);
        track(osc);
      };
      ping(2100, 0.05, 0.045);
      ping(3150, 0.012, 0.03);
    },
    hum(time, { hold, fade }) {
      const tone = (freq, level) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const gain = ctx.createGain();
        setGain(gain.gain, time, 0.0001);
        rampGain(gain.gain, time + 0.04, level);
        setGain(gain.gain, time + hold, level);
        rampGain(gain.gain, time + hold + fade, 0.0001);
        osc.connect(gain);
        gain.connect(bus());
        osc.start(time);
        osc.stop(time + hold + fade + 0.02);
        track(osc);
      };
      tone(50, 0.007);
      tone(100, 0.01);
    },
    stop() {
      const now = ctx.currentTime;
      if (master) {
        try {
          master.gain.cancelScheduledValues?.(now);
        } catch { /* not all contexts have this */ }
        setGain(master.gain, now, master.gain.value || 1);
        rampGain(master.gain, now + 0.04, 0.0001);
        const old = master;
        master = null;
        setTimeout(() => { try { old.disconnect(); } catch { /* already gone */ } }, 80);
      }
      for (const node of live.splice(0)) {
        try {
          if (typeof node.stop === 'function') node.stop(now + 0.05);
        } catch { /* already stopped */ }
      }
    },
  };
}

export function createIgnitePlayer({
  output,
  getContext,
  now,
  patterns = IGNITE_PATTERNS,
  durationMs = IGNITE_TIME_MS,
  isMuted = () => false,
  reducedMotion = () => false,
} = {}) {
  let muted = false;
  let out = output ?? null;
  let pending = null;

  const silent = () => muted || isMuted() || reducedMotion();

  function start(index) {
    if (silent()) return;
    const pattern = patterns[index];
    if (!pattern) return;
    const ctx = getContext?.() ?? null;
    if (!out) {
      if (!ctx) return;
      out = webAudioOutput(ctx);
    }
    const t0 = now?.() ?? ctx?.currentTime ?? 0;
    const schedule = igniteSchedule(pattern, durationMs / 1000);
    for (const click of schedule.clicks) out.click(t0 + click.at, click.intensity);
    out.hum(t0 + schedule.humAt, { hold: HUM_HOLD_S, fade: HUM_FADE_S });
  }

  function arm(index) {
    out?.stop?.();
    if (silent()) {
      pending = null;
      return;
    }
    pending = index;
    const ctx = getContext?.() ?? null;
    if (!ctx || ctx.state === 'suspended') return;
    pending = null;
    start(index);
  }

  function fireTap() {
    if (silent()) return;
    const ctx = getContext?.() ?? null;
    if (!out) {
      if (!ctx) return;
      out = webAudioOutput(ctx);
    }
    const t0 = now?.() ?? ctx?.currentTime ?? 0;
    out.tap?.(t0);
  }

  return {
    play: arm,
    tap() {
      if (silent()) return;
      const ctx = getContext?.() ?? null;
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        safeResume(ctx).then((ok) => {
          if (ok === false || silent()) return;
          fireTap();
        }, () => undefined);
        return;
      }
      fireTap();
    },
    stop() {
      pending = null;
      out?.stop?.();
    },
    setMuted(value) {
      muted = !!value;
      if (muted) {
        out?.stop?.();
        return;
      }
      if (pending != null) arm(pending);
    },
    unlock() {
      return safeResume(getContext?.() ?? null).then((ok) => {
        if (ok === false || pending == null || silent()) return;
        const index = pending;
        pending = null;
        start(index);
      }, () => undefined).then(() => undefined, () => undefined);
    },
  };
}
