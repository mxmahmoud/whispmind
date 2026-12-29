/**
 * The language a person speaks to the assistant in, on this device. What hears them, the voice that reads, the cutting of
 * sentences and the voice's own sentences all go by it, and not by the language of the interface: somebody may read English
 * and speak German. Always two letters: the Android app adds the region itself.
 */
import { useSyncExternalStore } from "react";
import { currentLocale, isLocale, tIn, type Locale, type MessageKey } from "@whispmind/shared";

/** Where the choice made on this device is kept. */
const KEPT = "whispmind-voice-language";

/** Chosen where the browser keeps nothing: it holds for this page. */
let unkept: Locale | null = null;
const watching = new Set<() => void>();

/** The language chosen on this device; null: none was. */
export function chosenLanguage(): Locale | null {
  try {
    const kept = localStorage.getItem(KEPT);
    if (isLocale(kept)) return kept;
  } catch {
    // Storage blocked: only what was chosen on this page is known.
  }
  return unkept;
}

/** The first language of the device that the voice has; null: none of them is one. */
export function deviceLanguage(): Locale | null {
  if (typeof navigator === "undefined") return null;
  const wanted = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const tag of wanted) {
    const base = String(tag ?? "").toLowerCase().split("-")[0];
    if (isLocale(base)) return base;
  }
  return null;
}

/** The language listened in: the one chosen here, else the device's, else that of the interface. */
export const voiceLanguage = (): Locale => chosenLanguage() ?? deviceLanguage() ?? currentLocale();

/**
 * The language an answer is read aloud in at a press: the one chosen here, else that of the interface, which the conversation
 * was written in. The device's own languages say what somebody speaks, and not what their answers are written in.
 */
export const readingLanguage = (): Locale => chosenLanguage() ?? currentLocale();

/**
 * A language as a browser's recognition is asked for it. Two letters are enough for most; Turkish and Arabic are listed by their regions
 * only. Arabic sounds different from one country to the next: the device's own region is taken ("ar-LB"), else Egypt's, as Unicode and
 * Android do.
 */
export function heardAs(language: Locale): string {
  if (language === "tr") return "tr-TR";
  if (language !== "ar") return language;
  const tags = typeof navigator === "undefined" ? [] : (navigator.languages ?? [navigator.language]);
  const region = tags.map((tag) => /^ar(?:-[a-z]{4})?-([a-z]{2})\b/i.exec(String(tag ?? ""))?.[1]).find(Boolean);
  return `ar-${(region ?? "EG").toUpperCase()}`;
}

/** Chooses the language, for this device, and tells whoever hears or reads to begin anew. */
export function setVoiceLanguage(language: Locale) {
  unkept = language;
  try {
    localStorage.setItem(KEPT, language);
    if (localStorage.getItem(KEPT) === language) unkept = null;
  } catch {
    // Not remembered: it holds until the page is left.
  }
  for (const told of [...watching]) told();
}

/** Tells when another language was chosen. */
export function onVoiceLanguage(listener: () => void): () => void {
  watching.add(listener);
  return () => void watching.delete(listener);
}

/** What is drawn from it: also whether it was chosen here, as choosing the one listened in already changes what is asked. */
const drawn = () => `${voiceLanguage()} ${chosenLanguage() ?? ""}`;

/** The language listened in, for what is drawn (a hook). */
export const useVoiceLanguage = (): Locale => useSyncExternalStore(onVoiceLanguage, drawn, drawn).split(" ")[0] as Locale;

/**
 * The two languages to choose between where nobody can know which one is spoken: the device's and the interface's differ,
 * and none was chosen here. Null where there is nothing to ask.
 */
export function languagesToAsk(): [Locale, Locale] | null {
  const device = deviceLanguage();
  const shown = currentLocale();
  return device && device !== shown && !chosenLanguage() ? [device, shown] : null;
}

/** A sentence the voice says itself, in the language it speaks. */
export const spoken = (key: MessageKey, params?: Record<string, string | number>, language: Locale = voiceLanguage()) => tIn(language, key, params);
