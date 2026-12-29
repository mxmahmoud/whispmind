/**
 * Prices as a model or a web page writes them ("12,50 €", "from EUR 12", "Eintritt frei"), read for a column with a currency.
 * Nothing is converted: an amount in another currency is none here.
 */
import { foldText } from "@whispmind/shared";

/** Small letters without accents. */
const fold = foldText;

/** What currencies a sign or a short word may stand for. */
const SIGNS: Record<string, readonly string[]> = {
  "€": ["EUR"],
  euro: ["EUR"],
  euros: ["EUR"],
  $: ["USD", "CAD", "AUD", "NZD", "MXN", "SGD", "HKD"],
  "£": ["GBP"],
  "¥": ["JPY", "CNY"],
  zł: ["PLN"],
  kč: ["CZK"],
  "₺": ["TRY"],
  tl: ["TRY"],
  "₹": ["INR"],
  fr: ["CHF"],
  sfr: ["CHF"],
  kr: ["SEK", "NOK", "DKK", "ISK"],
};
const CODES = new Set("USD CAD AUD NZD GBP JPY CNY CHF SEK NOK DKK ISK PLN CZK HUF RON BGN TRY INR BRL MXN SGD HKD ZAR ILS EUR".split(" "));

/** Words that say that nothing is to be paid, in the app's languages; not "sugar-free", nor "barrierefrei". */
const FREE =
  /(?:^|[^\p{L}-])(?:free|for free|free of charge|free entry|free admission|kostenlos|kostenfrei|gratis|eintritt(?:\s+ist)?\s+frei|eintritt\s?:\s?frei|freier eintritt|umsonst|gratuite?s?|gratuit[oai]|gratuit[oa]s|(?:entree|entrada)s?(?:\s|\s?:\s?)libres?|ingresso(?:\s|\s?:\s?)libero|ucretsiz(?:dir)?|bedava|مجان[اي]|مجانيه|بالمجان)(?![\p{L}-])/u;
/** The answer to "what does it cost", as a page writes it behind "Entry:"; among other words it may be free seats. */
const ALL_FREE = /^\s*(?:frei|libres?|liber[oi])\s*\.?\s*$/;
/** "0 €", and the like. */
const NOTHING = /(?:^|[^\d.,])0(?:[.,](?:00?|[-–—]))?\s?(?:€|eur|\$|£|chf)/iu;
const saysFree = (text: string) => FREE.test(fold(text)) || NOTHING.test(text);

const SPACES = " \\u00a0\\u202f'’";
/** A number with its thousands set apart, or without: "1.200,50", "1 200", "12.5". */
const NUMBER = `\\d{1,3}(?:[${SPACES}.,]\\d{3})+(?:[.,]\\d{1,2})?(?!\\d)|\\d+(?:[.,]\\d{1,2})?(?!\\d)`;
const NUMBERS = new RegExp(`(?<![\\d.,])(${NUMBER})`, "gu");
/** "12,- €" and "12.– €": no cents. */
const ROUND = "(?:[.,][-–—]{1,2})?";
/** A hyphen before a number is a minus, unless it stands between two: "12-15 €". */
const AMOUNTS = new RegExp(`(?:(\\p{L}{2,5}\\.?|[€$£¥₺₹])\\s?)?(?<![\\d.,]|(?<![\\d€]\\s?)-)(${NUMBER})${ROUND}(?:\\s?(\\p{L}{2,5}|[€$£¥₺₹]))?`, "gu");
/** "12–15 €", "12 to 15 EUR": the sign stands behind the last number of the span. */
const SPAN = /\d(?:[.,][-–—]{1,2})?\s*(?:[-–—]|to|bis|a|à)\s*\d/iu;
/** A number alone, or behind a word that says that it is the lowest one. */
const ALONE = /^\s*(?:from|ab|à partir de|des|desde|da|circa|ca\.?|about)?\s*[\d.,'’ \u00a0\u202f]+(?:(?<=[.,])[-–—]{1,2})?\s*$/iu;

/** A number as people write it: a sign with one or two digits behind it sets decimals apart, any other one thousands. */
export function readNumber(text: string): number | null {
  const plain = text.replace(/[ \u00a0\u202f'’]/g, "");
  const last = Math.max(plain.lastIndexOf("."), plain.lastIndexOf(","));
  const decimals = last >= 0 && plain.length - last - 1 <= 2;
  const n = Number(decimals ? `${plain.slice(0, last).replace(/[.,]/g, "")}.${plain.slice(last + 1)}` : plain.replace(/[.,]/g, ""));
  return Number.isFinite(n) ? n : null;
}

/**
 * The amount that a value gives in the currency of its column: the lowest of a span, 0 for what is free. Null when it gives none, or
 * one in another currency only. A bare number is taken as it is, one below zero too.
 */
export function amountOf(value: unknown, currency: string): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim().slice(0, 300);
  if (/^-?\d+(?:\.\d{1,2})?$/.test(text)) return Number(text);
  /** Whether a sign is that of the column's currency; undefined when it is of none. */
  const isOwn = (sign: string | undefined): boolean | undefined => {
    if (!sign) return undefined;
    const s = sign.toLowerCase().replace(/\.$/, "");
    if (s === currency.toLowerCase()) return true;
    if (Object.hasOwn(SIGNS, s)) return SIGNS[s]!.includes(currency);
    return CODES.has(s.toUpperCase()) ? false : undefined;
  };
  const found = [...text.matchAll(AMOUNTS)].map((m) => ({ n: readNumber(m[2]!), own: isOwn(m[1]) ?? isOwn(m[3]) }));
  const at = found.findIndex((one) => one.own === true);
  if (at > 0 && found[at - 1]!.own === undefined && SPAN.test(text)) return found[at - 1]!.n;
  if (at >= 0) return found[at]!.n;
  if (found.some((one) => one.own === false)) return null;
  if (FREE.test(fold(text)) || ALL_FREE.test(fold(text))) return 0;
  // Alone, it is one of the column's currency, which is what was asked for. Among other words it may be anything.
  return found.length === 1 && ALONE.test(text) ? found[0]!.n : null;
}

/** The amounts that some texts name, to tell one that was read from one that was guessed. */
export function amountsIn(texts: readonly string[]): (n: number) => boolean {
  const named = new Set(texts.flatMap((text) => [...text.matchAll(NUMBERS)].map((m) => readNumber(m[1]!))));
  const free = texts.some(saysFree);
  return (n) => (n === 0 ? free : named.has(Math.abs(n)));
}
