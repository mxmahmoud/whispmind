import { LOCALES, type Locale } from "./i18n/index.js";

/**
 * The language that words were heard in, where whatever heard them has found it out: one of the app's, or "other" for any else.
 * Absent, nobody knows, or it was set before: what people say in any of the app's languages counts then.
 */
export type SpokenIn = Locale | "other";

/** What people say in each of the app's languages, and in all of them together. */
export interface Phrases {
  all: ReadonlySet<string>;
  in: Record<Locale, ReadonlySet<string>>;
}

/** Said in all of them, whichever list they stand in. */
const EVERYWHERE = new Set(["ok", "okay", "okey", "no", "stop"]);
const NONE: ReadonlySet<string> = new Set();

export function phrases(lists: Partial<Record<Locale, readonly string[]>>): Phrases {
  const all = new Set(Object.values(lists).flat());
  const everywhere = [...all].filter((phrase) => EVERYWHERE.has(phrase));
  const each = {} as Phrases["in"];
  for (const language of LOCALES) each[language] = new Set([...(lists[language] ?? []), ...everywhere]);
  return { all, in: each };
}

/**
 * Those that count for words heard in a language: only its own. What looks like a yes there is one, and the same letters in another
 * language aren't ("süre" is a while in Turkish, and "sure" a yes in English).
 */
export const phrasesIn = ({ all, in: each }: Phrases, language?: SpokenIn): ReadonlySet<string> => (!language ? all : language === "other" ? NONE : each[language]);

/** The letters beside a to z that each language writes. */
const LETTERS: Record<Locale, string> = { en: "", fr: "àâæçéèêëîïôœùûüÿ", de: "äöüß", es: "áéíóúüñ", it: "àèéìíîòóùú", tr: "çğıöşüâîû", ar: "" };

/**
 * The language to look words up in: the one they were heard in, but none ("other") for words with a letter which that one doesn't write. The
 * lists are compared without accents, and where nobody could tell the language of a single word, it is taken for the one of before: "süre"
 * would be a "sure" in English, and the Portuguese "já" a "ja" in German.
 */
export function lookedUpIn(message: string, language?: SpokenIn): SpokenIn | undefined {
  if (!language || language === "other") return language;
  const others = message.normalize("NFC").toLowerCase().match(/[^\P{Script=Latin}a-z]/gu) ?? [];
  return others.every((letter) => LETTERS[language].includes(letter)) ? language : "other";
}
