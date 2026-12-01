import { describe, expect, it, vi } from 'vitest';
import { IGNITE_PATTERNS, IGNITE_TIME_MS } from '../site/view.js';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  HUM_FADE_S,
  HUM_HOLD_S,
  SOUND_STORAGE_KEY,
  SOUND_URLS,
  createIgnitePlayer,
  igniteSchedule,
  loadSoundBuffers,
  readSoundMuted,
  writeSoundMuted,
} from '../site/sound.js';

describe('igniteSchedule', () => {
  it('turns each pulse and the settle into times over the ignite duration', () => {
    const pattern = IGNITE_PATTERNS[0];
    const schedule = igniteSchedule(pattern, IGNITE_TIME_MS / 1000);
    expect(schedule.clicks).toEqual(pattern.pulses.map((pulse) => ({
      at: pulse.at * (IGNITE_TIME_MS / 1000),
      intensity: pulse.intensity,
    })));
    expect(schedule.humAt).toBeCloseTo(pattern.settle * (IGNITE_TIME_MS / 1000), 10);
  });
});

describe('sound mute storage', () => {
  const memory = (initial: Record<string, string> = {}) => {
    const data = { ...initial };
    return {
      data,
      getItem: (key: string) => (Object.hasOwn(data, key) ? data[key] : null),
      setItem: (key: string, value: string) => { data[key] = value; },
    };
  };

  it('is on by default, and only the off flag mutes it', () => {
    expect(readSoundMuted(memory())).toBe(false);
    expect(readSoundMuted(memory({ [SOUND_STORAGE_KEY]: 'on' }))).toBe(false);
    expect(readSoundMuted(memory({ [SOUND_STORAGE_KEY]: 'maybe' }))).toBe(false);
    expect(readSoundMuted(memory({ [SOUND_STORAGE_KEY]: 'off' }))).toBe(true);
  });

  it('persists the mute flag and never throws when storage is missing or blocked', () => {
    const storage = memory();
    writeSoundMuted(storage, true);
    expect(storage.data[SOUND_STORAGE_KEY]).toBe('off');
    expect(readSoundMuted(storage)).toBe(true);
    writeSoundMuted(storage, false);
    expect(storage.data[SOUND_STORAGE_KEY]).toBe('on');
    expect(readSoundMuted(storage)).toBe(false);
    const blocked = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
    };
    expect(readSoundMuted(null)).toBe(false);
    expect(readSoundMuted(undefined)).toBe(false);
    expect(readSoundMuted(blocked)).toBe(false);
    expect(() => writeSoundMuted(blocked, true)).not.toThrow();
    expect(() => writeSoundMuted(null, true)).not.toThrow();
  });
});

describe('createIgnitePlayer', () => {
  const output = () => {
    const clicks: Array<{ at: number; intensity: number }> = [];
    const hums: Array<{ at: number; hold: number; fade: number }> = [];
    const stops: number[] = [];
    return {
      clicks,
      hums,
      stops,
      click: (at: number, intensity: number) => { clicks.push({ at, intensity }); },
      hum: (at: number, envelope: { hold: number; fade: number }) => { hums.push({ at, ...envelope }); },
      stop: () => { stops.push(1); },
    };
  };

  it('schedules the pattern clicks and a finite hum from a running clock', () => {
    const out = output();
    const player = createIgnitePlayer({
      output: out,
      now: () => 10,
      isMuted: () => false,
      reducedMotion: () => false,
      getContext: () => ({ state: 'running', resume: vi.fn() }),
    });
    player.play(0);
    const schedule = igniteSchedule(IGNITE_PATTERNS[0], IGNITE_TIME_MS / 1000);
    expect(out.clicks).toEqual(schedule.clicks.map((click) => ({ at: 10 + click.at, intensity: click.intensity })));
    expect(out.hums).toEqual([{ at: 10 + schedule.humAt, hold: HUM_HOLD_S, fade: HUM_FADE_S }]);
    expect(HUM_HOLD_S).toBeGreaterThan(0);
    expect(HUM_FADE_S).toBeGreaterThan(0);
  });

  it('does not play when muted, when motion is reduced, or when there is no audio output', () => {
    const muted = output();
    createIgnitePlayer({ output: muted, isMuted: () => true, now: () => 0 }).play(1);
    expect(muted.clicks).toEqual([]);
    expect(muted.hums).toEqual([]);

    const still = output();
    createIgnitePlayer({ output: still, reducedMotion: () => true, now: () => 0 }).play(1);
    expect(still.clicks).toEqual([]);

    const player = createIgnitePlayer({ getContext: () => null, now: () => 0 });
    expect(() => player.play(0)).not.toThrow();
    expect(() => player.stop()).not.toThrow();
    expect(() => player.unlock()).not.toThrow();
  });

  it('stops the current ignite when asked, when muted, or when another ignite starts', () => {
    const out = output();
    const player = createIgnitePlayer({ output: out, now: () => 0, getContext: () => ({ state: 'running' }) });
    player.play(0);
    expect(out.clicks.length).toBeGreaterThan(0);
    out.clicks.length = 0;
    player.play(1);
    expect(out.stops.length).toBeGreaterThanOrEqual(1);
    expect(out.clicks.length).toBe(IGNITE_PATTERNS[1].pulses.length);
    const before = out.stops.length;
    player.setMuted(true);
    expect(out.stops.length).toBe(before + 1);
    out.clicks.length = 0;
    player.play(2);
    expect(out.clicks).toEqual([]);
    player.setMuted(false);
    player.play(2);
    expect(out.clicks.length).toBe(IGNITE_PATTERNS[2].pulses.length);
    player.stop();
    expect(out.stops.length).toBeGreaterThan(before + 1);
  });

  it('resumes a suspended context without throwing, and skips if resume fails', async () => {
    const out = output();
    const resume = vi.fn().mockRejectedValue(new Error('blocked'));
    const player = createIgnitePlayer({
      output: out,
      now: () => 0,
      getContext: () => ({ state: 'suspended', resume }),
    });
    await expect(player.unlock()).resolves.toBeUndefined();
    expect(resume).toHaveBeenCalled();
    player.play(0);
    await Promise.resolve();
    await Promise.resolve();
    expect(out.clicks).toEqual([]);
  });
});

describe('sound samples', () => {
  const site = new URL('../site/', import.meta.url);

  it('ships same-origin CC0 click and hum files at the URLs the player loads', () => {
    expect(SOUND_URLS).toEqual({ click: 'sounds/starter.wav', hum: 'sounds/hum.wav' });
    for (const url of Object.values(SOUND_URLS)) {
      const path = fileURLToPath(new URL(url, site));
      expect(existsSync(path), url).toBe(true);
      const bytes = readFileSync(path);
      expect(bytes.length, url).toBeGreaterThan(100);
      expect(bytes.length, url).toBeLessThan(80_000);
      expect(bytes.subarray(0, 4).toString()).toBe('RIFF');
    }
    const sources = readFileSync(fileURLToPath(new URL('sounds/SOURCES.md', site)), 'utf8');
    expect(sources).toContain('creativecommons.org/publicdomain/zero/1.0');
    expect(sources).toContain('125064');
    expect(sources).toContain('454097');
  });

  it('lets the page fetch and decode those buffers, and stays quiet if loading fails', async () => {
    const decode = vi.fn(async (data: ArrayBuffer) => ({ id: new TextDecoder().decode(data) }));
    const fetchFn = vi.fn(async (url: string) => ({
      ok: true,
      arrayBuffer: async () => new TextEncoder().encode(url).buffer,
    }));
    const buffers = await loadSoundBuffers({ fetch: fetchFn, decode });
    expect(fetchFn).toHaveBeenCalledWith('sounds/starter.wav');
    expect(fetchFn).toHaveBeenCalledWith('sounds/hum.wav');
    expect(buffers).toEqual({ click: { id: 'sounds/starter.wav' }, hum: { id: 'sounds/hum.wav' } });

    await expect(loadSoundBuffers({
      fetch: async () => { throw new Error('offline'); },
      decode,
    })).resolves.toBeNull();
    await expect(loadSoundBuffers({
      fetch: async () => ({ ok: false, arrayBuffer: async () => new ArrayBuffer(0) }),
      decode,
    })).resolves.toBeNull();
    await expect(loadSoundBuffers({
      fetch: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }),
      decode: async () => { throw new Error('bad'); },
    })).resolves.toBeNull();
  });

  it('loads buffers on the player without throwing, and play stays silent when load failed', async () => {
    const out = {
      clicks: [] as Array<{ at: number; intensity: number }>,
      hums: [] as unknown[],
      click(at: number, intensity: number) { this.clicks.push({ at, intensity }); },
      hum() { this.hums.push(1); },
      stop() {},
    };
    const player = createIgnitePlayer({
      output: out,
      now: () => 0,
      getContext: () => ({ state: 'running' }),
      fetch: async () => { throw new Error('offline'); },
      decode: async () => null,
    });
    await expect(player.load()).resolves.toBeUndefined();
    expect(() => player.play(0)).not.toThrow();
  });

  it('declares same-origin media and connect sources in the CSP', () => {
    const csp = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
      .headers[0].headers.find((h: { key: string }) => h.key === 'Content-Security-Policy').value as string;
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("media-src 'self'");
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("style-src 'self'");
    expect(csp).toContain("script-src 'self'");
  });
});
