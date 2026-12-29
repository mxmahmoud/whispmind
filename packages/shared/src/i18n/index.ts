import { ar } from "./ar.js";
import { de } from "./de.js";
import { en } from "./en.js";
import { es } from "./es.js";
import { fr } from "./fr.js";
import { it } from "./it.js";
import { tr } from "./tr.js";
import { byItself, directionOf, keptTogether } from "./direction.js";
import type { Catalogue, Message, MessageKey } from "./types.js";

export { arrowOnward, directionOf, textDirection } from "./direction.js";
export type { Catalogue, Message, MessageKey, Messages, PluralForms } from "./types.js";

/**
 * The languages shipped. Adding one: copy en.ts to <code>.ts, translate it (a partial file works: missing texts are
 * shown in English), add it here and below, then run `pnpm i18n:check`. See docs/TRANSLATING.md.
 */
export const LOCALES = ["en", "fr", "de", "es", "it", "tr", "ar"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

/** Each language's name, written in that language. */
export const LOCALE_NAMES: Record<Locale, string> = { en: "English", fr: "Français", de: "Deutsch", es: "Español", it: "Italiano", tr: "Türkçe", ar: "العربية" };

/** English is the reference: every other catalogue may lack texts, which are then shown in English. */
export const CATALOGUES: Record<Locale, Catalogue> = { en, fr, de, es, it, tr, ar };

/**
 * Locale used by Intl to format dates and numbers.
 *
 * Arabic names no country, as its readers live in many: "ar-SY" or "ar-LB" would call January "كانون الثاني", which few in the Gulf or
 * Egypt read, while "يناير" is understood in the Levant too; "ar-SA" could bring the Hijri calendar. What differs between browsers and
 * versions of plain "ar" is said outright: digits 0 to 9 ("latn", as in the rest of the app and in what people type) and the Gregorian
 * calendar. The week then begins on Saturday and the clock has 12 hours ("8:05 م"), as in most Arab countries.
 */
const INTL: Record<Locale, string> = { en: "en-US", fr: "fr-FR", de: "de-DE", es: "es-ES", it: "it-IT", tr: "tr-TR", ar: "ar-u-ca-gregory-nu-latn" };

const completions = new Map<Locale, number>();

/** How much of a language is translated, in percent (rounded down: 100 only when nothing is missing). */
export function completion(locale: Locale): number {
  let done = completions.get(locale);
  if (done === undefined) {
    const keys = Object.keys(en);
    const catalogue = CATALOGUES[locale];
    const translated = keys.filter((key) => Object.hasOwn(catalogue, key)).length;
    completions.set(locale, (done = Math.floor((translated * 100) / keys.length)));
  }
  return done;
}

/** A language's name for menus, with how much of it is translated when it isn't finished: "Deutsch (87 %)". */
export function localeLabel(locale: Locale): string {
  const done = completion(locale);
  return done < 100 ? `${LOCALE_NAMES[locale]} (${numberFormat({ style: "percent" }, INTL[locale]).format(done / 100)})` : LOCALE_NAMES[locale];
}

let resolveLocale: (key?: string) => Locale = () => DEFAULT_LOCALE;

/**
 * Tells t() where to find the current language: the browser keeps it in memory,
 * the server reads it from the request being handled. `key` names the message being translated, if any.
 */
export function setLocaleResolver(resolve: (key?: string) => Locale): void {
  resolveLocale = resolve;
}

export function currentLocale(key?: string): Locale {
  return resolveLocale(key);
}

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** The supported language that best matches a list like navigator.languages or an Accept-Language header. */
export function matchLocale(wanted: readonly string[] | string | null | undefined): Locale {
  const list = typeof wanted === "string" ? wanted.split(",").map((part) => part.split(";")[0]!.trim()) : (wanted ?? []);
  for (const tag of list) {
    const base = tag.toLowerCase().split("-")[0];
    if (isLocale(base)) return base;
  }
  return DEFAULT_LOCALE;
}

/** BCP 47 tag for Intl.DateTimeFormat, Intl.NumberFormat and toLocaleString. */
export function intlLocale(locale: Locale = currentLocale()): string {
  return INTL[locale];
}

/**
 * Intl formatters are slow to build (much slower than to use): the ones asked for are kept, by locale and options,
 * so that formatting thousands of cells or formula results stays fast.
 */
const formatters = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat | Intl.Collator>();
function cached<T extends Intl.NumberFormat | Intl.DateTimeFormat | Intl.Collator>(kind: string, locale: string, options: object | undefined, make: () => T): T {
  const key = `${kind}|${locale}|${options ? JSON.stringify(options) : ""}`;
  let f = formatters.get(key) as T | undefined;
  if (!f) {
    if (formatters.size > 500) formatters.clear();
    formatters.set(key, (f = make()));
  }
  return f;
}
export const numberFormat = (options?: Intl.NumberFormatOptions, locale: string = intlLocale()) =>
  cached("n", locale, options, () => new Intl.NumberFormat(locale, options));
export const dateTimeFormat = (options?: Intl.DateTimeFormatOptions, locale: string = intlLocale()) =>
  cached("d", locale, options, () => new Intl.DateTimeFormat(locale, options));
/**
 * How a time of day is written: "8:58 AM" on a 12-hour clock, "08:58" on a 24-hour one (in Spanish too, which leaves the
 * zero out unless asked for it).
 */
export const timeOptions = (locale: string = intlLocale()) =>
  ({ hour: dateTimeFormat({ hour: "numeric" }, locale).resolvedOptions().hour12 ? "numeric" : "2-digit", minute: "2-digit" }) as const;
export const collator = (options?: Intl.CollatorOptions, locale: string = intlLocale()) =>
  cached("c", locale, options, () => new Intl.Collator(locale, options));

const plurals = new Map<Locale, Intl.PluralRules>();

/** The software's own name, which the catalogues use. */
export const DEFAULT_APP_NAME = "Whispmind";

const escapedAppName = DEFAULT_APP_NAME.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** The software's own name as a whole word in the catalogues' texts (built from DEFAULT_APP_NAME): what a custom name replaces. */
const DEFAULT_APP_NAME_WORD = new RegExp(`\\b${escapedAppName}\\b`, "g");

let brand = DEFAULT_APP_NAME;

/**
 * The name administrators gave the app ("Administration › Branding"): texts then say it instead of "Whispmind".
 * An empty name goes back to "Whispmind".
 */
export function setAppName(name: string | null | undefined): void {
  brand = name?.trim() || DEFAULT_APP_NAME;
}

/** The app's name as people see it: the custom one, or "Whispmind". */
export function appName(): string {
  return brand;
}

/** Texts about the software itself (its version, its updates, servers of the desktop app), which keep its real name. */
const SOFTWARE_TEXT = /^(update\.|whatsNew\.|sync\.|branding\.|admin\.version$)/;

/** Texts that become part of what somebody writes or names: without marks nobody sees. */
const KEPT_TEXT = /^(view\.copyName|property\.copyName|remind\.notice|pdf\.quoteSource)$/;

/** `textLocale` is the language the message is written in (English for a missing translation), for its plural forms. */
function format(message: Message, locale: Locale, textLocale: Locale, params?: Record<string, string | number>, key?: string): string {
  let text: string;
  if (typeof message === "string") text = message;
  else {
    let rules = plurals.get(textLocale);
    if (!rules) plurals.set(textLocale, (rules = new Intl.PluralRules(INTL[textLocale])));
    // Each language has its own plural forms (Polish has "few" and "many", Arabic six of them): the one Intl picks for
    // the count, or "other" when the catalogue doesn't give it.
    text = message[rules.select(Number(params?.count ?? 0))] ?? message.other;
  }
  // In the text itself, before the values are put in: a page called "Whispmind" keeps its title.
  if (brand !== DEFAULT_APP_NAME && !(key && SOFTWARE_TEXT.test(key))) text = text.replace(DEFAULT_APP_NAME_WORD, () => brand);
  if (!params) return text;
  const backwards = directionOf(textLocale) === "rtl" && !(key && KEPT_TEXT.test(key));
  // From one value to another: the arrow points on only where the first one stands on the right.
  const kept = text.includes("←") ? byItself : keptTogether;
  return text.replace(/\{(\w+)\}/g, (all, name: string) => {
    const value = params[name];
    if (value === undefined) return all;
    return typeof value === "number" ? value.toLocaleString(INTL[locale]) : backwards ? kept(value) : value;
  });
}

/** Translates a message into the current language. "{name}" placeholders are filled from params. */
export function t(key: MessageKey, params?: Record<string, string | number>): string {
  return tIn(resolveLocale(key), key, params);
}

/** Translates a message into a given language. */
export function tIn(locale: Locale, key: MessageKey, params?: Record<string, string | number>): string {
  // Runtime keys can arrive from a newer server. Never format an absent message or
  // an inherited object property; typed callers still get the usual catalogue checks.
  const catalogue = CATALOGUES[locale];
  const message = Object.hasOwn(catalogue, key) ? catalogue[key] : undefined;
  if (message !== undefined) return format(message, locale, locale, params, key);
  return Object.hasOwn(en, key) ? format(en[key], locale, DEFAULT_LOCALE, params, key) : key;
}

/**
 * Names one after the other, with the comma of the language: "Lobby, Garden", in Arabic "الردهة، الحديقة". From right to left each
 * Latin name stands by itself, or several of them would be read as one that runs the other way, the last one first.
 */
export function listText(names: readonly string[], locale: Locale = currentLocale()): string {
  if (directionOf(locale) === "ltr") return names.join(", ");
  return names.map(names.length > 1 ? byItself : keptTogether).join("، ");
}

/** Whether a string is a message key (for messages that travel as keys, like validation errors). */
export function isMessageKey(key: string): key is MessageKey {
  return Object.hasOwn(en, key);
}

/** A text that can be given in several languages, like a plugin's name: "Name" or { en: "Name", fr: "Nom" }. */
export type LocalizedText = string | Partial<Record<string, string>>;

export function localized(text: LocalizedText | undefined, locale: Locale = currentLocale()): string {
  if (text === undefined) return "";
  if (typeof text === "string") return text;
  return text[locale] ?? text[DEFAULT_LOCALE] ?? Object.values(text)[0] ?? "";
}
