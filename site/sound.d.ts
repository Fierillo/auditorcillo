import { type IgnitePattern } from './view.js';

export const SOUND_STORAGE_KEY: string;
export const HUM_HOLD_S: number;
export const HUM_FADE_S: number;
export const SOUND_URLS: { readonly click: string; readonly hum: string };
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
export function loadSoundBuffers(options?: {
  fetch?: (url: string) => Promise<{ ok: boolean; arrayBuffer(): Promise<ArrayBuffer> }>;
  decode?: (data: ArrayBuffer) => Promise<unknown>;
  urls?: { click: string; hum: string };
}): Promise<{ click: unknown; hum: unknown } | null>;
export type IgniteSoundOutput = {
  click(at: number, intensity: number): void;
  hum(at: number, envelope: { hold: number; fade: number }): void;
  stop(): void;
};
export function createIgnitePlayer(options?: {
  output?: IgniteSoundOutput;
  getContext?: () => { state?: string; currentTime?: number; resume?: () => unknown; decodeAudioData?: (data: ArrayBuffer, success?: (buffer: AudioBuffer) => void, error?: (err: DOMException) => void) => Promise<AudioBuffer> | void } | null;
  now?: () => number;
  patterns?: readonly IgnitePattern[];
  durationMs?: number;
  isMuted?: () => boolean;
  reducedMotion?: () => boolean;
  fetch?: (url: string) => Promise<{ ok: boolean; arrayBuffer(): Promise<ArrayBuffer> }>;
  decode?: (data: ArrayBuffer) => Promise<unknown>;
}): {
  play(index: number): void;
  stop(): void;
  setMuted(muted: boolean): void;
  unlock(): Promise<unknown>;
  load(): Promise<void>;
};
