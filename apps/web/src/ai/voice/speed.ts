/**
 * How fast the assistant speaks, on this device: chosen in the voice window, and kept as the language is. It counts for every voice,
 * the browser's, the phone's and that of a speech service.
 */
import { useSyncExternalStore } from "react";

const KEPT = "whispmind-voice-speed";

/** What can be chosen; 1 is as fast as the voice speaks by itself. */
export const SPEEDS = [0.75, 0.9, 1, 1.15, 1.3, 1.5, 1.75] as const;
export type Speed = (typeof SPEEDS)[number];

/** Chosen where the browser keeps nothing: it holds for this page. */
let unkept: Speed | null = null;
const watching = new Set<() => void>();
const known = (value: unknown): Speed | null => SPEEDS.find((speed) => String(speed) === String(value)) ?? null;

export function voiceSpeed(): Speed {
  try {
    const kept = known(localStorage.getItem(KEPT));
    if (kept) return kept;
  } catch {
    // Storage blocked: only what was chosen on this page is known.
  }
  return unkept ?? 1;
}

/** Chooses the speed, for this device: it counts from the next sentence. Anything that isn't one of them is left. */
export function setVoiceSpeed(value: unknown) {
  const speed = known(value);
  if (!speed) return;
  unkept = speed;
  try {
    localStorage.setItem(KEPT, String(speed));
    if (localStorage.getItem(KEPT) === String(speed)) unkept = null;
  } catch {
    // Not remembered: it holds until the page is left.
  }
  for (const told of [...watching]) told();
}

/** Tells when another speed was chosen. */
export function onVoiceSpeed(listener: () => void): () => void {
  watching.add(listener);
  return () => void watching.delete(listener);
}

/** The speed, for what is drawn (a hook). */
export const useVoiceSpeed = (): Speed => useSyncExternalStore(onVoiceSpeed, voiceSpeed, voiceSpeed);
