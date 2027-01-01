import { CATALOGUES, type Locale, type MessageKey } from "@whispmind/shared";

/**
 * The app's help is written in English, and calls each button, menu and setting by its English name. Somebody who uses the app in another language
 * finds none of these. So before a passage of the help is given to a model, the name in their language is written behind each: "New page" ("Neue
 * Seite"). The names are looked up in the texts of the app, whole and exactly as they stand there: what isn't one of them stays as it is.
 */

/** The longest text of the app that is taken for a name. */
const LONGEST = 80;

/** A text of the app as the help writes it: without the colon that stands before a field. */
const bare = (text: string): string => text.replace(/\s*[:：]\s*$/, "").trim();

/** Of each language, the names by their English ones. Where a name has several, the one that most of its places have, or the first two of these. */
const shownIn = new Map<Locale, ReadonlyMap<string, string>>();
function namesIn(locale: Locale): ReadonlyMap<string, string> {
  const before = shownIn.get(locale);
  if (before) return before;
  const ways = new Map<string, Map<string, number>>();
  for (const [key, text] of Object.entries(CATALOGUES.en)) {
    const shown = CATALOGUES[locale][key as MessageKey];
    if (typeof text !== "string" || typeof shown !== "string" || text.length > LONGEST || text.includes("{")) continue;
    const all = ways.get(bare(text)) ?? new Map<string, number>();
    ways.set(bare(text), all.set(bare(shown), (all.get(bare(shown)) ?? 0) + 1));
  }
  const names = new Map(
    [...ways].map(([name, all]) => {
      const most = Math.max(...all.values());
      return [name, [...all].flatMap(([shown, times]) => (times === most ? [shown] : [])).slice(0, 2).join(" / ")] as const;
    }),
  );
  shownIn.set(locale, names);
  return names;
}

/** How the app shows a name in a language; null for what is no text of the app. A path is one where each part of it is. */
export function shownAs(name: string, locale: Locale): string | null {
  const names = namesIn(locale);
  const parts = name.replace(/\s+/g, " ").trim().split(" › ").map((part) => names.get(part));
  return parts.every((part) => part !== undefined) ? parts.join(" › ") : null;
}

/**
 * What may be a name: something in quotation marks, or some words at either side of the sign of a path ("In My account › Appearance"), of which the
 * longest that is one counts. Tags are passed over with what stands in them, and so is a name that has another one behind it already.
 */
const NAMES = /<[^<>]*>|"([^"]{1,120})"(?!\s\(")|"[^"]*"|(?<=›\s+)([A-Z][\w-]*(?:\s+[\w-]+){0,4})|((?:[A-Za-z][\w-]*\s+){0,3}[\w-]+)(?=\s+›)/g;

/** A passage of the help with the name in this language behind each name of a button, a menu or a setting. */
export function inPersonsLanguage(help: string, locale: Locale): string {
  if (locale === "en") return help;
  const behind = (name: string) => {
    const shown = shownAs(name, locale);
    return shown && shown !== name.replace(/\s+/g, " ") ? ` ("${shown}")` : "";
  };
  return help.replace(NAMES, (all: string, quoted?: string, after?: string, before?: string) => {
    if (quoted !== undefined) return all + behind(quoted);
    if (after !== undefined) {
      const words = after.split(/(?<=\S)(?=\s)/);
      for (let n = words.length; n > 0; n--) if (shownAs(words.slice(0, n).join(""), locale)) return words.slice(0, n).join("") + behind(words.slice(0, n).join("")) + words.slice(n).join("");
    } else if (before !== undefined) {
      const words = before.split(/(?<=\s)(?=\S)/);
      for (let from = 0; from < words.length; from++) if (shownAs(words.slice(from).join(""), locale)) return all + behind(words.slice(from).join(""));
    }
    return all;
  });
}
