import { useLayoutEffect, type RefObject } from "react";

/** The letters of a text as they are seen: an emoji or a letter with its accent is one. */
const lettersOf = (text: string): string[] =>
  typeof Intl.Segmenter === "undefined" ? [...text] : Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text), (s) => s.segment);

/** A name as it is where it `fits`, or where nothing does; else as much of its beginning as does with dots after it. */
export function shortened(name: string, fits: (text: string) => boolean): string {
  if (fits(name)) return name;
  const letters = lettersOf(name);
  // No space nor hyphen before the dots.
  const start = (count: number) => `${letters.slice(0, count).join("").replace(/[\s\p{Pd}]+$/u, "")}…`;
  let some = 0;
  let all = letters.length;
  while (all - some > 1) {
    const half = (some + all) >> 1;
    if (fits(start(half))) some = half;
    else all = half;
  }
  return some ? start(some) : name;
}

/**
 * Shortens the name on a tile to the lines it has there (index.css), whenever the tile gets another width, or its page another `font`. The
 * browser would do that by itself, but not well: Chromium cuts its dots off where the text is centered, and draws them over the hyphen of a
 * word that goes on.
 */
export function useTileName(label: RefObject<HTMLElement | null>, name: string, tile: boolean, font?: string | null) {
  useLayoutEffect(() => {
    const el = label.current;
    const button = el?.parentElement;
    // What was written here before was the shortened one, which React knows nothing of.
    if (el && el.textContent !== name) el.textContent = name;
    if (!tile || !el || !button || typeof ResizeObserver === "undefined") return;
    const fit = () => {
      // Not drawn just now, in a folded part of the page.
      if (!el.clientHeight) return;
      const line = parseFloat(getComputedStyle(el).lineHeight) || 20;
      el.textContent = shortened(name, (text) => {
        el.textContent = text;
        // Less than a line is no line more: the letters of some fonts are taller than theirs.
        return el.scrollHeight - el.clientHeight < line / 2;
      });
    };
    let width = -1;
    // Told of the first width too, before the browser draws. The tile keeps its height, whatever is written on it.
    const sizes = new ResizeObserver(([entry]) => {
      if (entry!.contentRect.width === width) return;
      width = entry!.contentRect.width;
      fit();
    });
    sizes.observe(button);
    // Letters of another width, once the font of the page is there.
    void document.fonts?.ready.then(() => width >= 0 && fit());
    return () => {
      sizes.disconnect();
      width = -1;
    };
  }, [label, name, tile, font]);
}
