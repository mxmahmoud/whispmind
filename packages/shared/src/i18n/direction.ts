/** Languages written from right to left. */
const RIGHT_TO_LEFT = new Set(["ar", "he", "fa", "ur"]);

/** The direction a language is written in. Takes any tag ("ar", "ar-EG", "AR"); an unknown or empty one reads left to right. */
export function directionOf(locale: string): "ltr" | "rtl" {
  return RIGHT_TO_LEFT.has(locale.toLowerCase().split(/[-_]/)[0]!) ? "rtl" : "ltr";
}

/** The first letter, or a mark that stands for one. */
const STRONG = /[\p{L}\u200e\u200f\u061c]/u;
const STRONG_RTL =
  /[\u200f\u061c\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Adlam}\p{Script=Mandaic}\p{Script=Samaritan}\p{Script=Hanifi_Rohingya}]/u;

/** The direction of a text: that of its first letter. Null without one (empty, digits, emoji): it then goes by what is around it. */
export function textDirection(text: string): "ltr" | "rtl" | null {
  const first = STRONG.exec(text)?.[0];
  return first === undefined ? null : STRONG_RTL.test(first) ? "rtl" : "ltr";
}

/** Left to right, from its first sign to its last: it reads the same without marks. */
const PLAIN = /^\p{L}(?:[\p{L}\p{M}\p{N} .,:'’&@/_-]*[\p{L}\p{M}\p{N}])?$/u;
/** Digits whose order a sign between or before them decides: "-5", "2026-11-15", "+3". */
const SIGNED = /[-+]\d/;

/**
 * A name, an address or a path as it stands in a sentence written from right to left: kept together by two marks nobody sees (U+2068 and
 * U+2069) where it runs the other way. Without them the signs at its ends go to the wrong side: "/data" reads "data/", "Room (2)" "(Room (2".
 * A web address stays as it is: whatever makes a link of it in a mail would take the mark for a part of it. So does a name in «…», which
 * has them inside where it needs them.
 */
export function keptTogether(value: string): string {
  const dir = textDirection(value);
  if (dir === "rtl" || value.includes("\u2068") || /^(?:«|https?:\/\/)/.test(value)) return value;
  if (dir === null) return SIGNED.test(value) ? `\u2066${value}\u2069` : value;
  return PLAIN.test(value) && !STRONG_RTL.test(value) ? value : `\u2068${value}\u2069`;
}

/** One of several values beside each other ("a ← b", "a، b"): Latin ones would else be read as one text that runs the other way, the last one first. */
export const byItself = (value: string): string =>
  textDirection(value) === "ltr" && !value.includes("\u2068") ? `\u2068${value}\u2069` : keptTogether(value);

/** The arrow between a start and an end, or a before and an after, as text: characters are not mirrored. */
export const arrowOnward = (dir: "ltr" | "rtl") => (dir === "rtl" ? "←" : "→");
