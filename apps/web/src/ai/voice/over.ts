/**
 * Interrupting the voice by speaking, on this device. A phone that doesn't take its own voice out of what its microphone hears would
 * interrupt itself all the time: so it is off until the person turns it on here, and can be tried in the same place. The try finds out how loud
 * the device still hears the voice, and from how loud on it is somebody in the room.
 */
import { useSyncExternalStore } from "react";

const KEPT = "whispmind-voice-over";
const KEPT_LEVEL = "whispmind-voice-over-level";

/** How loud it has to be to be taken for somebody: one of these, from a device that hears nothing of itself to one that can just be used. */
const LEVELS = [0.02, 0.03, 0.045, 0.07, 0.1] as const;
/** Where nobody has tried. Louder than what ends a silence otherwise (pause.ts), as the room isn't silent now. */
const USUAL = 0.045;
/** So much of speech has to be heard, with the gaps between its syllables taken away from it (ms): a click or a knock is shorter. */
const NOTICE_MS = 200;

/** Chosen and found out where the browser keeps nothing: it holds for this page. */
const unkept = new Map<string, string>();
const watching = new Set<() => void>();
const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key) ?? unkept.get(key) ?? null;
  } catch {
    return unkept.get(key) ?? null;
  }
};
const keep = (key: string, value: string) => {
  unkept.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage blocked: it holds until the page is left.
  }
  for (const told of [...watching]) told();
};

/** Whether speaking interrupts the voice here. */
export const talksOver = () => read(KEPT) === "on";
export const setTalksOver = (on: boolean) => keep(KEPT, on ? "on" : "off");
export function onTalksOver(listener: () => void): () => void {
  watching.add(listener);
  return () => void watching.delete(listener);
}
/** The same, for what is drawn (a hook). */
export const useTalksOver = (): boolean => useSyncExternalStore(onTalksOver, talksOver, talksOver);

/** From how loud on it is somebody, here. */
const levelHere = (): number => LEVELS.find((level) => String(level) === read(KEPT_LEVEL)) ?? USUAL;

/** Is told how loud it is, many times a second, and says when somebody has begun to speak. */
export type Notice = (level: number, now: number) => boolean;

export function createNotice(least = levelHere()): Notice {
  let loud = 0;
  let before = 0;
  return (level, now) => {
    // A page that was busy for a while has heard nothing of it.
    const passed = before ? Math.min(100, now - before) : 0;
    before = now;
    loud = Math.max(0, loud + (level > least ? passed : -passed));
    return loud >= NOTICE_MS;
  };
}

/**
 * Listens while the voice speaks and nobody else does. `found` keeps from how loud on it is somebody here, with some room between, and gives
 * that; null when the device hears itself about as loud as it would hear them.
 */
export function createFinder() {
  const each = LEVELS.map((level) => ({ notice: createNotice(level), heard: false }));
  return {
    hear(level: number, now: number) {
      for (const one of each) one.heard = one.notice(level, now) || one.heard;
    },
    found(): number | null {
      const level = LEVELS[each.findIndex((one) => !one.heard) + 1];
      if (each.every((one) => one.heard) || level === undefined) return null;
      keep(KEPT_LEVEL, String(level));
      return level;
    },
  };
}
