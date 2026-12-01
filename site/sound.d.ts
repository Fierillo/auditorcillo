import { type IgnitePattern } from './view.js';

export const SOUND_STORAGE_KEY: string;
export const HUM_HOLD_S: number;
export const HUM_FADE_S: number;
export function igniteSchedule(
  pattern: IgnitePattern | null | undefined,
  durationSec: number,
): { clicks: Array<{ at: number; intensity: number }>; humAt: number };
export function readSoundMuted(storage: { getItem(key: string): string | null } | null | undefined): boolean;
export function writeSoundMuted(
  storage: { setItem(key: string, value: string): void } | null | undefined,
  muted: boolean,
): void;
export function openAudioContext(Ctor?: new () => AudioContext): AudioContext | null;
export function isSoundClickTarget(target: EventTarget | { parentElement?: unknown } | null | undefined): boolean;
export type IgniteSoundOutput = {
  click(at: number, intensity: number): void;
  hum(at: number, envelope: { hold: number; fade: number }): void;
  tap?(at: number): void;
  stop(): void;
};
export function createIgnitePlayer(options?: {
  output?: IgniteSoundOutput;
  getContext?: () => { state?: string; currentTime?: number; resume?: () => unknown } | null;
  now?: () => number;
  patterns?: readonly IgnitePattern[];
  durationMs?: number;
  isMuted?: () => boolean;
  reducedMotion?: () => boolean;
}): {
  play(index: number): void;
  tap(): void;
  stop(): void;
  setMuted(muted: boolean): void;
  unlock(): Promise<unknown>;
};
