import { latinDigits } from "./fold.js";

/** At most a sign, 1 to 3 digits that don't begin with 0, and groups of three: how a number with thousands separators looks. */
const GROUPED = /^[+-]?[1-9]\d{0,2}(?:[.,]\d{3})+$/;

/**
 * Reads a number that a person typed ("1.234,5", "1 234.5 €", "20 %"): null for an empty text, NaN for one that is no
 * number. `group` is the mark that groups the thousands in the person's language, or null where that is a space.
 *
 * It decides one case only, a single mark before exactly three digits: "1.234" is 1234 in German, as the app writes it
 * there, and 1.234 in English. Everything else can be read in one way: of two different marks the last one is the
 * decimal mark, one that comes several times groups, and any other single mark is a decimal mark, point or comma.
 */
export function readTypedNumber(text: string, group: "." | "," | null): number | null {
  const typed = latinDigits(text)
    // The marks of an Arabic keyboard: its decimal and thousands signs, and its percent.
    .replace(/٫/g, ".")
    .replace(/٬/g, "'")
    // With the signs that Intl puts around a minus or a percent in Arabic, to keep them on their side.
    .replace(/[\s\p{Sc}%٪\u200e\u200f\u061c]/gu, "")
    .replace(/\u2212/g, "-")
    // Swiss thousands: 1'234.5.
    .replace(/(\d)['’](?=\d{3}(?!\d))/g, "$1");
  if (typed === "") return null;

  const marks = typed.replace(/[^.,]/g, "");
  const last = marks.at(-1);
  // Where the decimal mark is; the end of the text when it has none.
  let decimal = typed.length;
  if (marks.length === 1) {
    if (last !== group || !GROUPED.test(typed)) decimal = typed.indexOf(last!);
  } else if (last !== marks[0]) decimal = typed.lastIndexOf(last!);

  let whole = typed.slice(0, decimal);
  if (/[.,]/.test(whole)) {
    // Groups of one mark only: "1.234,567.8" has two.
    if (!GROUPED.test(whole) || (whole.includes(".") && whole.includes(","))) return NaN;
    whole = whole.replace(/[.,]/g, "");
  }
  const n = Number(decimal < typed.length ? `${whole}.${typed.slice(decimal + 1)}` : whole);
  return Number.isFinite(n) ? n : NaN;
}
