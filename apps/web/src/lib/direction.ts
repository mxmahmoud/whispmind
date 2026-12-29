import { arrowOnward, directionOf, textDirection } from "@whispmind/shared";

export { textDirection };

// Reading direction. The interface has one, that of its language (<html dir>); a text has its own, that of its first letter.
// Styles follow by logical classes (ms-, start-, text-end …) and three properties of index.css (--nt-dir, --nt-start, --nt-end);
// what JavaScript computes from places on the screen asks here.

export type Dir = "ltr" | "rtl";

/** The direction of the interface. */
export function uiDir(): Dir {
  return typeof document !== "undefined" && document.documentElement?.dir === "rtl" ? "rtl" : "ltr";
}
export const isRtl = () => uiDir() === "rtl";

/**
 * 1 where a line runs to the right, -1 where it runs to the left: a distance on the screen times it is a distance along the
 * line. Asked of the element when a gesture starts, since a part of a page may run against the interface.
 */
export function inlineSign(el?: Element | null): 1 | -1 {
  const own = el && typeof getComputedStyle === "function" ? getComputedStyle(el)?.direction : "";
  return (own || uiDir()) === "rtl" ? -1 : 1;
}

/** Digits and signs without a letter: "+49 30 123456", "-5", "12 / 3 = 4". Not a lone number ("42", "3.5", "17:30"), which reads the same in every line. */
export const isFigures = (text: string) => /\d/.test(text) && !/^\s*\d+(?:[.,:]\d+)*\s*$/.test(text) && textDirection(text) === null;

/**
 * The `dir` of an element that shows a text somebody wrote. Figures read from left to right in every language, but stand where the
 * interface has them: "auto" does the one, a rule of index.css the other.
 */
export const dirFor = (text: string | null | undefined): Dir | "auto" | undefined =>
  text ? (textDirection(text) ?? (isRtl() && isFigures(text) ? "auto" : undefined)) : undefined;

/** An arrow key as it is meant along the line: where that runs to the left, the arrow to the left goes on. */
export function inlineKey(key: string, sign: 1 | -1): string {
  if (sign > 0) return key;
  return key === "ArrowLeft" ? "ArrowRight" : key === "ArrowRight" ? "ArrowLeft" : key;
}

/** The arrow from a start to an end, or from a before to an after, as text. */
export const onward = () => arrowOnward(uiDir());

/** How far an element is scrolled from its start (scrollLeft counts below zero where the line runs to the left). */
export const inlineScroll = (el: Element) => Math.abs(el.scrollLeft);
export function setInlineScroll(el: Element, value: number) {
  el.scrollLeft = inlineSign(el) * value;
}

/** Turns the interface to the direction of its language. */
export function applyDirection(locale: string) {
  document.documentElement.dir = directionOf(locale);
}

const TYPED = new Set(["text", "search"]);

/**
 * A field takes the direction of what is typed in it, and that of the interface while it is empty. One listener for all of them;
 * data-dir-fixed: a field that keeps its own, as its content always runs one way (an address), or as an icon stands in its padding.
 * What is written in the font of code is code.
 */
export function watchFields() {
  const follow = (e: Event) => {
    const el = e.target;
    if (!(el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && TYPED.has(el.type)))) return;
    if (el.matches("[data-dir-fixed], .font-mono")) return;
    const dir = dirFor(el.value);
    if (dir === undefined) el.removeAttribute("dir");
    else if (el.dir !== dir) el.dir = dir;
  };
  document.addEventListener("focusin", follow);
  document.addEventListener("input", follow);
}
