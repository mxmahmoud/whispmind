// "assistant" plugin: help about Whispmind itself, for questions about the app ("How do I add a reminder?"). A short
// sheet, help/en.md, in sections, each with a line of words in the app's five languages that finds it, and before them
// a list of the app's features. It has its own small index by words, built when the plugin starts and apart from the
// index of the pages: it holds nobody's notes, so it needs no rights check, and its passages are never mixed with theirs.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { searchTerms, words } from "./knowledge.js";

/** The help sheet shipped with the plugin. */
export const HELP_FILE = fileURLToPath(new URL("./help/en.md", import.meta.url));
/** The list of features sent with every request, at most (characters). */
export const MAX_FEATURES = 1500;
/** Sections of the help sent with a question, at most. */
export const MAX_SECTIONS = 3;
/** A section is kept when it scores at least this share of the best one. */
const SHARE = 0.3;
/** A word of a section's keyword line counts this many times more than one of its text. */
const NAMED = 3;

/**
 * Words of a question that say nothing about which part of the app it is about: asking how to do something, in the
 * five languages, and the app's name.
 */
const NOT_TELLING = new Set(
  words(
    "whispmind app use using make get want need possible possibly please " +
      "faire fais peux pouvoir veux voudrais utiliser possible " +
      "machen mache möchte will benutzen nutzen verwenden möglich bitte " +
      "hacer hago puedo quiero usar utilizar posible " +
      "fare faccio posso voglio usare utilizzare possibile",
  ),
);
/** Words for "how" that are something else in another language (the French "comment"): left out when they start a question. */
const OPENING = new Set(["comment", "come"]);

/**
 * The sheet, read: { features, sections: [{ id, title, keywords, text }] }. The text before the first "## " heading
 * (after the "# " title) is the list of features; each section starts with "## Title", then a line "Keywords: …" (the
 * words of each language between "|"), used to find it and never sent to the model.
 */
export function parseHelp(markdown) {
  const parts = String(markdown ?? "")
    .replace(/\r/g, "")
    .split(/^## +/m);
  const features = (parts.shift() ?? "")
    .replace(/^# .*\n/, "")
    .replace(/\s*\n\s*/g, " ")
    .trim();
  const sections = parts.map((part) => {
    const nl = part.indexOf("\n");
    const title = (nl < 0 ? part : part.slice(0, nl)).trim();
    let keywords = "";
    const text = (nl < 0 ? "" : part.slice(nl + 1))
      .replace(/^Keywords:(.*)$/m, (_, line) => {
        keywords = line.trim();
        return "";
      })
      .trim();
    return { id: slug(title), title, keywords, text };
  });
  return { features, sections };
}

/** An id for a section, from its title: "Views, filters and sorting" → "views-filters-and-sorting". */
const slug = (title) =>
  title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/**
 * The help, ready to be searched: `features` (the list sent with every request) and `search(question)`, the sections
 * that answer it best, at most MAX_SECTIONS: [{ id, title, text }]. A section is found only when a word of the question
 * is in its keyword line (its title holds words such as "page" or "notes", which so many questions do); its title and
 * text then rank it.
 */
export function createHelp({ features, sections }) {
  const index = sections.map((s) => {
    const named = new Set(words(s.keywords.replace(/\|/g, " ")));
    const list = words(`${s.title}\n${s.text}`);
    const counted = new Map();
    for (const w of list) counted.set(w, (counted.get(w) ?? 0) + 1);
    return { section: s, named, counted, length: list.length };
  });
  const average = index.reduce((sum, s) => sum + s.length, 0) / (index.length || 1) || 1;

  function search(question, max = MAX_SECTIONS) {
    const text = String(question ?? "");
    const first = words(text)[0];
    const terms = searchTerms(text).filter((t, i) => !NOT_TELLING.has(t) && !(i === 0 && t === first && OPENING.has(t)));
    if (!terms.length || !index.length) return [];
    // A word found in every section tells little: its weight falls with the number of sections that hold it.
    const weight = new Map(
      terms.map((t) => {
        const n = index.filter((s) => s.named.has(t) || s.counted.has(t)).length;
        return [t, Math.log(1 + (index.length - n + 0.5) / (n + 0.5))];
      }),
    );
    const found = [];
    for (const s of index) {
      let named = false;
      let score = 0;
      for (const t of terms) {
        const w = weight.get(t);
        if (s.named.has(t)) {
          named = true;
          score += NAMED * w;
        }
        const f = s.counted.get(t);
        if (f) score += (w * f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (s.length / average)));
      }
      if (named && score > 0) found.push({ s, score });
    }
    found.sort((a, b) => b.score - a.score);
    const least = (found[0]?.score ?? 0) * SHARE;
    return found
      .filter((f) => f.score >= least)
      .slice(0, max)
      .map(({ s }) => ({ id: s.section.id, title: s.section.title, text: s.section.text }));
  }

  return { features: features.slice(0, MAX_FEATURES), size: sections.length, search };
}

/** The help shipped with the plugin, or null when its file can't be read (the chat then goes without it). */
export function loadHelp(file = HELP_FILE, warn = () => {}) {
  try {
    return createHelp(parseHelp(fs.readFileSync(file, "utf8")));
  } catch (e) {
    warn(`help not loaded: ${e instanceof Error ? e.message : e}`);
    return null;
  }
}
