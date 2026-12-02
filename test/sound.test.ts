import { describe, expect, it, vi } from 'vitest';
import { IGNITE_PATTERNS, IGNITE_TIME_MS } from '../site/view.js';
import {
  HUM_FADE_S,
  HUM_HOLD_S,
  SOUND_STORAGE_KEY,
  createIgnitePlayer,
  igniteSchedule,
  isSoundClickTarget,
  readSoundMuted,
  writeSoundMuted,
} from '../site/sound.js';

function output() {
  const clicks: Array<{ at: number; intensity: number }> = [];
  const hums: Array<{ at: number; hold: number; fade: number }> = [];
  const taps: number[] = [];
  const stops: number[] = [];
  return {
    clicks,
    hums,
    taps,
    stops,
    click: (at: number, intensity: number) => { clicks.push({ at, intensity }); },
    hum: (at: number, envelope: { hold: number; fade: number }) => { hums.push({ at, ...envelope }); },
    tap: (at: number) => { taps.push(at); },
    stop: () => { stops.push(1); },
  };
}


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

  it('starts the waiting ignite on the first successful unlock, without a mute toggle or a second play', async () => {
    const out = output();
    let ctx: { state: string; resume: () => unknown } | null = null;
    const player = createIgnitePlayer({
      output: out,
      now: () => 10,
      getContext: () => ctx,
    });
    player.play(0);
    expect(out.clicks).toEqual([]);
    expect(out.hums).toEqual([]);

    ctx = { state: 'suspended', resume: vi.fn(async () => { ctx!.state = 'running'; }) };
    await player.unlock();
    const schedule = igniteSchedule(IGNITE_PATTERNS[0], IGNITE_TIME_MS / 1000);
    expect(out.clicks).toEqual(schedule.clicks.map((click) => ({ at: 10 + click.at, intensity: click.intensity })));
    expect(out.hums).toEqual([{ at: 10 + schedule.humAt, hold: HUM_HOLD_S, fade: HUM_FADE_S }]);

    const clicks = out.clicks.length;
    await player.unlock();
    expect(out.clicks.length).toBe(clicks);
  });

  it('does not start a waiting ignite after stop, or when unlock cannot resume', async () => {
    const out = output();
    const resume = vi.fn().mockRejectedValue(new Error('blocked'));
    let ctx: { state: string; resume: () => unknown } | null = { state: 'suspended', resume };
    const player = createIgnitePlayer({
      output: out,
      now: () => 0,
      getContext: () => ctx,
    });
    player.play(0);
    await player.unlock();
    expect(out.clicks).toEqual([]);

    ctx = { state: 'suspended', resume: vi.fn(async () => { ctx!.state = 'running'; }) };
    player.play(1);
    player.stop();
    await player.unlock();
    expect(out.clicks).toEqual([]);
  });
});


describe('ui tap', () => {

  it('plays a ui tap on a running context, but not when muted or when motion is reduced', () => {
    const out = output();
    const player = createIgnitePlayer({ output: out, now: () => 4, getContext: () => ({ state: 'running' }) });
    player.tap();
    expect(out.taps).toEqual([4]);
    expect(out.stops).toEqual([]);

    const muted = output();
    const quiet = createIgnitePlayer({ output: muted, now: () => 0, getContext: () => ({ state: 'running' }) });
    quiet.setMuted(true);
    quiet.tap();
    expect(muted.taps).toEqual([]);
    quiet.setMuted(false);
    quiet.tap();
    expect(muted.taps).toEqual([0]);

    const still = output();
    createIgnitePlayer({ output: still, now: () => 0, getContext: () => ({ state: 'running' }), reducedMotion: () => true }).tap();
    expect(still.taps).toEqual([]);
  });

  it('lets a tap coexist with a neon ignite without stopping it', () => {
    const out = output();
    const player = createIgnitePlayer({ output: out, now: () => 0, getContext: () => ({ state: 'running' }) });
    player.play(0);
    const sparks = out.clicks.length;
    const hums = out.hums.length;
    const stops = out.stops.length;
    player.tap();
    expect(out.taps).toEqual([0]);
    expect(out.clicks.length).toBe(sparks);
    expect(out.hums.length).toBe(hums);
    expect(out.stops.length).toBe(stops);
  });

  it('sounds the tap on the first gesture that unlocks a suspended context, without a second click', async () => {
    const out = output();
    let ctx: { state: string; resume: () => unknown } | null = null;
    const player = createIgnitePlayer({ output: out, now: () => 1, getContext: () => ctx });
    player.tap();
    expect(out.taps).toEqual([]);

    ctx = { state: 'suspended', resume: vi.fn(async () => { ctx!.state = 'running'; }) };
    player.tap();
    await Promise.resolve();
    await Promise.resolve();
    expect(out.taps).toEqual([1]);
  });
});

describe('isSoundClickTarget', () => {

  const node = (name: string, attrs: Record<string, unknown> = {}, parent: { parentElement: unknown } | null = null) => {
    const el = {
      localName: name,
      tagName: name.toUpperCase(),
      disabled: !!attrs.disabled,
      type: attrs.type as string | undefined,
      href: attrs.href as string | undefined,
      control: attrs.control,
      parentElement: parent,
      getAttribute: (key: string) => {
        if (key === 'href') return (attrs.href as string | undefined) ?? null;
        if (key === 'role') return (attrs.role as string | undefined) ?? null;
        if (key === 'aria-disabled') return (attrs.ariaDisabled as string | undefined) ?? null;
        if (key === 'type') return (attrs.type as string | undefined) ?? null;
        return null;
      },
    };
    return el;
  };

  it('accepts real controls and their inner targets, but not the page background', () => {
    const button = node('button');
    expect(isSoundClickTarget(button)).toBe(true);
    expect(isSoundClickTarget(node('span', {}, button))).toBe(true);
    expect(isSoundClickTarget({ parentElement: button })).toBe(true);
    expect(isSoundClickTarget(node('a', { href: '#faq-score' }))).toBe(true);
    expect(isSoundClickTarget(node('summary'))).toBe(true);
    expect(isSoundClickTarget(node('input', { type: 'search' }))).toBe(true);
    expect(isSoundClickTarget(node('dialog'))).toBe(true);

    expect(isSoundClickTarget(node('div'))).toBe(false);
    expect(isSoundClickTarget(node('p'))).toBe(false);
    expect(isSoundClickTarget(node('a'))).toBe(false);
    expect(isSoundClickTarget(node('input', { type: 'hidden' }))).toBe(false);
    expect(isSoundClickTarget(null)).toBe(false);
    expect(isSoundClickTarget(undefined)).toBe(false);

    const dialog = node('dialog');
    expect(isSoundClickTarget(node('p', {}, dialog))).toBe(false);
    expect(isSoundClickTarget(node('button', {}, dialog))).toBe(true);
  });

  it('skips disabled controls, and a label click that will also fire on its control', () => {
    expect(isSoundClickTarget(node('button', { disabled: true }))).toBe(false);
    expect(isSoundClickTarget(node('button', { ariaDisabled: 'true' }))).toBe(false);
    const input = node('input', { type: 'checkbox' });
    const label = node('label', { control: input });
    expect(isSoundClickTarget(label)).toBe(false);
    expect(isSoundClickTarget(input)).toBe(true);
  });
});
