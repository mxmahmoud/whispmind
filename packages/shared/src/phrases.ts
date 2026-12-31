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
