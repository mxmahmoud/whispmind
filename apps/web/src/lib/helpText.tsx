import type { ReactNode } from "react";
import type { PluginSetting } from "@whispmind/shared";

/** As long as this, the help of a plugin's setting stays in sight as a whole, unless the plugin gives a `line`. */
const WHOLE = 140;

/** Where a sentence may end: a full stop and the like, with something after it that doesn't go on in small letters. */
const END = /[.!?؟](?=\s+[^\s\p{Ll}])/gu;
/** Words whose full stop ends no sentence: a single letter ("z. B.", "e.g."), and the usual short forms. */
const SHORT = /(?:^|[^\p{L}])(?:\p{L}|bzw|ca|cf|dr|es|ej|etc|evtl|ex|inkl|max|min|no|nr|ör|örn|st|usw|vb|vgl|vs)$/iu;

/**
 * Puts a long help text in two: its first sentence, which stays in sight, and the rest, for behind the help sign. For texts that come as one,
 * as those of a plugin's settings do; the app's own are written in two parts.
 */
export function splitHelp(text: string): { line: string; more?: string } {
  if (text.length <= WHOLE) return { line: text };
  for (const { index } of text.matchAll(END)) {
    if (text[index] === "." && SHORT.test(text.slice(0, index))) continue;
    return { line: text.slice(0, index + 1), more: text.slice(index + 1).trim() };
  }
  return { line: text };
}

/** A text with its addresses as links. */
export function linked(text: string): ReactNode {
  return text.split(/(https?:\/\/\S*[^\s.,;:!?)\]»”“"'])/).map((part, i) =>
    i % 2 ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline dark:text-blue-400">
        {part}
      </a>
    ) : (
      part
    ),
  );
}

/** The parts of a form: each begins at a setting with a heading, and what is rarely needed stands at its end. */
export function sectionsOf(settings: PluginSetting[]) {
  const parts: { first: PluginSetting; usual: PluginSetting[]; rare: PluginSetting[] }[] = [];
  for (const s of settings) {
    if (s.section || !parts.length) parts.push({ first: s, usual: [], rare: [] });
    parts.at(-1)![s.rare ? "rare" : "usual"].push(s);
  }
  return parts;
}
