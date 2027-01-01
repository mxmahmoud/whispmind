import { useSyncExternalStore } from "react";

/**
 * Drawing Mermaid diagrams. The library is large: it is loaded the first time a page shows a diagram, never with
 * the rest of the editor.
 *
 * It runs in strict mode: no HTML nor scripts in labels, no click handlers, and a diagram can't loosen this with an
 * `%%{init}%%` line (Mermaid keeps `securityLevel` out of what diagrams may change). Mermaid escapes all it writes into
 * the picture, which holds no HTML at all.
 */

type Mermaid = (typeof import("mermaid"))["default"];
export type Drawn = { svg: string } | { error: string; line?: number };

let library: Promise<Mermaid> | null = null;

function load(): Promise<Mermaid> {
  // Formulas in labels ($$x^2$$) are a part of their own, which loads what draws them only for a diagram that has one.
  library ??= Promise.all([import("mermaid"), import("@mermaid-js/plugin-math")])
    .then(async ([{ default: mermaid }, { math }]) => {
      await mermaid.registerPlugins([math]);
      return mermaid;
    })
    .catch((e: unknown) => {
      // Offline and not cached: tried again next time.
      library = null;
      throw e;
    });
  return library;
}

// Mermaid keeps its settings in one global place: diagrams are drawn one at a time.
let queue: Promise<unknown> = Promise.resolve();
const serial = <T>(job: () => Promise<T>): Promise<T> => {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
};

// Same source, same theme and font: same picture, from one keystroke (or one remount) to the next.
const cache = new Map<string, Drawn>();
const CACHE_SIZE = 50;
let counter = 0;

/**
 * What a person is told of a mistake: Mermaid's short message, or else the first line of the long one, which repeats the
 * source with a caret under the mistake; and the line it is on, where Mermaid knows it.
 */
export function mistakeIn(e: unknown): { error: string; line?: number } {
  const { shortMessage, line, message } = (typeof e === "object" && e ? e : { message: e }) as { shortMessage?: unknown; line?: unknown; message?: unknown };
  const text = [shortMessage, message].find((one): one is string => typeof one === "string" && !!one.trim()) ?? "";
  return { error: text.trim().split("\n")[0]!.slice(0, 200), ...(typeof line === "number" && line > 0 ? { line } : {}) };
}

/**
 * Draws a diagram as SVG, in the light or the dark theme. Never throws: a mistake in the source comes as `error`.
 * `font`: the fonts of the text around it, by their names. Mermaid measures the labels with them before it draws, and
 * can't do so with "inherit": the labels would stick out of their boxes.
 */
export function drawMermaid(source: string, dark: boolean, font: string): Promise<Drawn> {
  const key = `${dark ? "d" : "l"}:${font}:${source}`;
  const cached = cache.get(key);
  if (cached) return Promise.resolve(cached);
  return serial(async () => {
    const again = cache.get(key);
    if (again) return again;
    let result: Drawn;
    try {
      const mermaid = await load();
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: dark ? "dark" : "default",
        fontFamily: font,
      });
      // A font of the page's own may still be on its way: measured before, the labels would get another one's width.
      await document.fonts.load(`16px ${font}`).catch(() => undefined);
      const { svg } = await mermaid.render(`mermaid-${++counter}`, source);
      result = { svg };
    } catch (e) {
      result = mistakeIn(e);
    }
    cache.set(key, result);
    if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
    return result;
  });
}

const isDark = () => document.documentElement.classList.contains("dark");

function subscribeTheme(listener: () => void) {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

/** True while the page is in the dark theme (the class on <html>, set by the theme and taken off for printing). */
export function useDarkTheme(): boolean {
  return useSyncExternalStore(subscribeTheme, isDark, () => false);
}
