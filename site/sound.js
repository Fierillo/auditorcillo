import { IGNITE_PATTERNS, IGNITE_TIME_MS } from './view.js';

export const SOUND_STORAGE_KEY = 'auditorcillo-sound';
export const HUM_HOLD_S = 0.5;
export const HUM_FADE_S = 0.35;
export const SOUND_URLS = Object.freeze({
  click: 'sounds/starter.wav',
  hum: 'sounds/hum.wav',
});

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

/** Fetch and decode the same-origin click/hum samples. Returns null if anything fails. */
export async function loadSoundBuffers({ fetch, decode, urls = SOUND_URLS } = {}) {
  try {
    if (typeof fetch !== 'function' || typeof decode !== 'function') return null;
    const entries = await Promise.all(Object.entries(urls).map(async ([name, url]) => {
      const response = await fetch(url);
      if (!response?.ok) throw new Error('fetch');
      const buffer = await decode(await response.arrayBuffer());
      if (!buffer) throw new Error('decode');
      return [name, buffer];
    }));
    return Object.fromEntries(entries);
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

function decodeWithContext(ctx, data) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const ok = (buffer) => { if (!settled) { settled = true; resolve(buffer); } };
    const fail = (error) => { if (!settled) { settled = true; reject(error ?? new Error('decode')); } };
    try {
      const copy = data.slice(0);
      const result = ctx.decodeAudioData(copy, ok, fail);
      if (result && typeof result.then === 'function') result.then(ok, fail);
    } catch (error) {
      fail(error);
    }
  });
}

/** Plays the trimmed CC0 starter crack and looping neon hum on a Web Audio context. */
function webAudioOutput(ctx, buffers) {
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

  function playBuffer(buffer, time, { loop = false, gain, hold, fade, duration } = {}) {
    if (!buffer) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    if (loop) src.loop = true;
    const amp = ctx.createGain();
    if (hold != null && fade != null) {
      setGain(amp.gain, time, 0.0001);
      rampGain(amp.gain, time + 0.05, gain);
      setGain(amp.gain, time + hold, gain);
      rampGain(amp.gain, time + hold + fade, 0.0001);
    } else {
      setGain(amp.gain, time, gain);
    }
    src.connect(amp);
    amp.connect(bus());
    src.start(time);
    const stopAt = duration ?? (hold != null && fade != null ? hold + fade + 0.02 : (buffer.duration || 0.14) + 0.01);
    src.stop(time + stopAt);
    track(src);
  }

  return {
    click(time, intensity) {
      playBuffer(buffers.click, time, { gain: 0.7 * Math.max(0, intensity) });
    },
    hum(time, { hold, fade }) {
      playBuffer(buffers.hum, time, { loop: true, gain: 0.4, hold, fade });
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
  fetch: fetchFn = globalThis.fetch?.bind(globalThis),
  decode: decodeFn,
} = {}) {
  let muted = false;
  let token = 0;
  let out = output ?? null;
  let buffers = null;
  let loading = null;

  const silent = () => muted || isMuted() || reducedMotion();

  async function load() {
    if (buffers || output) return;
    if (!loading) {
      const decode = decodeFn ?? ((data) => {
        const ctx = getContext?.() ?? null;
        if (!ctx || typeof ctx.decodeAudioData !== 'function') return Promise.reject(new Error('decode'));
        return decodeWithContext(ctx, data);
      });
      loading = loadSoundBuffers({ fetch: fetchFn, decode }).then((loaded) => {
        buffers = loaded;
        loading = null;
      }, () => { loading = null; });
    }
    try {
      await loading;
    } catch {
      /* loadSoundBuffers already swallows errors */
    }
  }

  function start(index) {
    if (silent()) return;
    const pattern = patterns[index];
    if (!pattern) return;
    const ctx = getContext?.() ?? null;
    if (!out) {
      if (!ctx || !buffers) return;
      out = webAudioOutput(ctx, buffers);
    }
    const t0 = now?.() ?? ctx?.currentTime ?? 0;
    const schedule = igniteSchedule(pattern, durationMs / 1000);
    for (const click of schedule.clicks) out.click(t0 + click.at, click.intensity);
    out.hum(t0 + schedule.humAt, { hold: HUM_HOLD_S, fade: HUM_FADE_S });
  }

  return {
    play(index) {
      token += 1;
      const id = token;
      out?.stop?.();
      if (silent()) return;
      const ctx = getContext?.() ?? null;
      const go = (ok) => {
        if (id !== token || ok === false) return;
        const run = () => { if (id === token) start(index); };
        if (!output && !buffers) load().then(run, run);
        else run();
      };
      if (ctx?.state === 'suspended') safeResume(ctx).then(go);
      else go(true);
    },
    stop() {
      token += 1;
      out?.stop?.();
    },
    setMuted(value) {
      muted = !!value;
      if (muted) {
        token += 1;
        out?.stop?.();
      }
    },
    unlock() {
      return safeResume(getContext?.() ?? null).then(() => undefined, () => undefined);
    },
    load,
  };
}
