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

  return {
    play: arm,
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
