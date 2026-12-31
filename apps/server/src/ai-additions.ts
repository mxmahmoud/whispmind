import { fold } from "./ai-changes.js";
import { wordsOf } from "./ai-look.js";
import { linkLineTo, prosemirrorToText, type ProseMirrorNode } from "./collab.js";
import { readSentMarkdown } from "./markdown-in.js";

/**
 * What becomes of a note that the assistant of the chat adds to a page (ai-quick.ts), before it is kept as a change. The app looks at how the
 * page ends, so that no model has to: a page that counts as from outside is written to unread.
 *
 * - The note takes the form that stands there. Where the page ends in a list, plain lines become items of it, and a heading that nobody
 *   asked for goes. One that holds something the person said, and that the lines below it don't, stays as an item above them.
 * - A line that stands there already is left out, and named to the person: one of the list that the page ends in, whoever wrote it, or one that
 *   this conversation added since the last heading. Lines are compared as titles are, whole, without their case and accents, and never by
 *   likeness. A ticked item is done, and one before another heading, or before a day in a line of its own, is of another day: neither counts.
 *
 * Only notes are touched: a text with a second heading, a table, code, a quote or a long paragraph is added as it was written.
 */

const LISTS: Record<string, "bullet" | "task" | "number"> = { bulletList: "bullet", taskList: "task", orderedList: "number" };
/** A plain line that is longer is a text of its own, and becomes no item. */
const LONGEST_NOTE = 300;

/** The end of a page, as far as a note that is added there goes by it. All texts are as they are compared (`fold`). */
export interface PageEnd {
  /** The list it ends in, and the number that the next item of a numbered one has. */
  list: "bullet" | "task" | "number" | null;
  next: number;
  /** What isn't ticked in that list. */
  items: ReadonlySet<string>;
  /** The lines since the last heading, but for those that are ticked. */
  lines: ReadonlySet<string>;
  /** The last heading; null where there is none. */
  heading: string | null;
}

const textOf = (node: ProseMirrorNode): string => fold(prosemirrorToText(node));
/** What begins a part of its own although it is no heading: a line that ends with a colon, or is nothing but a day. */
const opensPart = (text: string, isDay: (text: string) => boolean): boolean => /:\s*$/.test(text) || isDay(text);

/** `isDay`: whether a text names a day and nothing else. */
export function endOfPage(content: ProseMirrorNode, isDay: (text: string) => boolean): PageEnd {
  // Empty lines, and the lines that link to subpages, say nothing of the form.
  const blocks = (content.content ?? []).filter((block) => block.type !== "paragraph" || (!!block.content?.length && linkLineTo(block) === null && !!textOf(block)));
  const list = LISTS[blocks.at(-1)?.type ?? ""] ?? null;
  // Each note that was added is a list of its own in the text, and all that follow each other are one to the eye.
  let from = blocks.length;
  while (list && from > 0 && LISTS[blocks[from - 1]!.type] === list) from--;
  const items = new Set<string>();
  const lines = new Set<string>();
  let heading: string | null = null;
  for (const [at, block] of blocks.entries()) {
    if (block.type === "heading") {
      heading = textOf(block);
      lines.clear();
    }
    for (const one of LISTS[block.type] ? (block.content ?? []) : [block]) {
      const text = textOf(one);
      if (!text || one.attrs?.checked === true || block.type === "heading") continue;
      if (opensPart(text, isDay)) {
        items.clear();
        lines.clear();
      }
      lines.add(text);
      if (list && at >= from) items.add(text);
    }
  }
  const last = blocks.at(-1);
  return { list, next: list === "number" ? (Number(last?.attrs?.start) || 1) + (last?.content?.length ?? 0) : 1, items, lines, heading };
}

/** A note of a text: a plain line, or an item with what stands below it. */
interface Note {
  /** "-", "1."; null for a plain line. */
  mark: string | null;
  /** The box of a to-do as it is written, "[ ]"; null without one. */
  box: string | null;
  text: string;
  /** The lines that are indented below an item, as they are written. */
  below: readonly string[];
  /** The items that follow a plain line with a colon: they belong to it. */
  led: readonly Note[];
  /** Whether an empty line stands before it. */
  apart: boolean;
}

const HEADING = /^#{1,6}[ \t]+(.+?)(?:[ \t]+#+)?$/;
const ITEM = /^([-*+]|\d{1,9}[.)])[ \t]+(?:(\[[ xX]\])[ \t]+)?(\S.*)$/;
/** Code, a quote, a table, a tag, a formula, a picture, a rule or the definition of a link. */
const ELSE = /^(?:`{3}|~{3}|>|\||<|\$\$|!\[|:::|=+$|(?:[-*_][ \t]*){3,}$|[-: \t]+\|[-:| \t]*$|\[[^\]]+\]:)/;

/** The notes of a text, with the heading it begins with; null when it holds anything else. */
function notesOf(markdown: string): { heading: string | null; notes: Note[] } | null {
  let heading: string | null = null;
  const notes: Note[] = [];
  let apart = false;
  for (const line of markdown.trim().split("\n").map((one) => one.trimEnd())) {
    const text = line.trimStart();
    if (ELSE.test(text)) return null;
    const last = notes.at(-1);
    const title = HEADING.exec(text)?.[1];
    if (title !== undefined) {
      if (heading !== null || last) return null;
      heading = title;
    } else if (text) {
      const [, mark = null, box = null, words = text] = ITEM.exec(text) ?? [];
      const note: Note = { mark, box, text: words, below: [], led: [], apart };
      const leads = !!last && !last.mark && last.text.endsWith(":");
      const above = leads ? last.led.at(-1) : last;
      if (line !== text && above?.mark) above.below = [...above.below, line];
      else if (leads && mark) last.led = [...last.led, note];
      else notes.push(note);
    }
    apart = !text;
  }
  return heading === null && !notes.length ? null : { heading, notes };
}

const indented = (text: string): string => text.split("\n").map((line) => `  ${line}`).join("\n");
const written = ({ mark, box, text, below, led }: Note): string =>
  [[mark, box, text].filter((part) => part !== null).join(" "), ...below, ...led.map((note) => (mark ? indented(written(note)) : written(note)))].join("\n");
const plain = (markdown: string): string => prosemirrorToText(readSentMarkdown(markdown)).trim();
/** A note as it is compared: its words with those below it, as they stand in a list. */
const keyOf = (note: Note): string => fold(plain(written({ ...note, mark: note.mark ?? "-" })));

/** The lines of a text as they are compared, without its headings: to tell whether one holds all that another does. */
export function linesOf(markdown: string): string[] {
  const { content = [] } = readSentMarkdown(markdown);
  return content.flatMap((block) => (block.type === "heading" ? [] : prosemirrorToText(block).split("\n"))).map(fold).filter(Boolean);
}
/** The notes of a text as they are compared; of one that holds something else, its lines. */
export const notesIn = (markdown: string): string[] => notesOf(markdown)?.notes.map(keyOf) ?? linesOf(markdown);

/** Words for a heading, in the app's languages: with one of them in the message, a heading is asked for. */
const HEADING_ASKED =
  /(?<!\p{L})(?:headings?|headlines?|titles?|sections?|(?:zwischen)?uberschrift(?:en)?|titel|abschnitte?|rubrik(?:en)?|(?:sous-)?titres?|rubriques?|en-tetes?|titulos?|encabezados?|secci(?:on|ones)|apartados?|titol[oi]|intestazion[ei]|sezion[ei]|basli[kg]\p{L}*|bolum\p{L}*|[وبل]?(?:ال)?(?:عنوان|عناوين|قسم|اقسام))(?!\p{L})/u;

/** The same for a text that is to be no item of the list. */
const TEXT_ASKED = /(?<!\p{L})(?:paragraphs?|absatz|absatze|fliesstext|flie\u00dftext|paragraphes?|parrafos?|paragraf[oi]|paragraf\p{L}*|[وبل]?(?:ال)?(?:فقره|فقرات))(?!\p{L})/u;

/** What is known when a note is added. */
export interface NoteContext {
  end: PageEnd;
  /** The message that asked for it. */
  message: string;
  /** Whether a word only names a place, such as the page itself or "list": a heading that shares it with the message says nothing of what is noted. */
  namesPlace(word: string): boolean;
  /** Whether such a line stands there already, or waits to be added. */
  isThere(note: string): boolean;
  isWaiting(note: string): boolean;
  /** Whether the same answer adds it already: it is left out without a word. */
  isTwice(note: string): boolean;
}

/** What is left of a note, in the form of the page ("" for nothing), and which of its lines were left out. */
export interface FittedNote {
  markdown: string;
  there: string[];
  waiting: string[];
}

export function fitNote(markdown: string, { end, message, namesPlace, isThere, isWaiting, isTwice }: NoteContext): FittedNote {
  const out: FittedNote = { markdown, there: [], waiting: [] };
  const read = notesOf(markdown);
  if (!read) return out;
  let { heading, notes } = read;
  if (heading !== null) {
    // It goes on under the heading that stands there.
    const isLast = notes.length > 0 && fold(heading) === end.heading;
    // A page that has headings is kept by them, and what is added there may well need one.
    if (!isLast && (!end.list || end.heading !== null || HEADING_ASKED.test(fold(message)))) return out;
    if (!isLast) notes = underneath(heading, notes, message, namesPlace);
    heading = null;
  }

  const seen = new Set<string>();
  const fresh = notes.filter((note) => {
    // What is written as done is no note of something to do.
    if (note.box && note.box !== "[ ]") return true;
    const key = keyOf(note);
    if (seen.has(key) || isTwice(key)) return false;
    const which = isThere(key) ? out.there : isWaiting(key) ? out.waiting : null;
    which?.push(plain(note.text));
    seen.add(key);
    return !which;
  });
  if (!fresh.length) return { ...out, markdown: "" };
  // A long paragraph is a text of its own, with all that stands beside it.
  const isText = TEXT_ASKED.test(fold(message)) || fresh.some((note) => !note.mark && note.text.length > LONGEST_NOTE);
  const formed = end.list && !isText ? fresh.map((note, i) => asItem(note, i, end)) : fresh;
  // As it was written, wherever nothing of it is another one now.
  if (formed.length === read.notes.length && formed.every((note, i) => note === read.notes[i]) && read.heading === null) return out;
  const text = formed.map((note, i) => (i ? (note.apart && !(note.mark && formed[i - 1]!.mark) ? "\n\n" : "\n") : "") + written(note)).join("");
  return { ...out, markdown: text };
}

/**
 * The notes below a heading that nobody asked for, without it. Where it holds a word of the message that none of them does, it says
 * what they are about ("Room 4"), and stays as a line above them.
 */
function underneath(heading: string, notes: Note[], message: string, namesPlace: (word: string) => boolean): Note[] {
  const line = { mark: null, box: null, text: heading, below: [], led: [], apart: false };
  if (!notes.length) return [line];
  const asked = new Set(wordsOf(message));
  const below = new Set(notes.flatMap((note) => wordsOf(written(note))));
  const says = wordsOf(heading).some((word) => asked.has(word) && !below.has(word) && !namesPlace(word));
  return says ? [{ ...line, text: `${heading.replace(/\s*:$/, "")}:`, led: notes.map((note) => ({ ...note, mark: note.mark ?? "-" })) }] : notes;
}

/** A note as an item of the list that the page ends in. */
function asItem(note: Note, at: number, { list, next }: PageEnd): Note {
  if (note.box || (list === "bullet" && note.mark)) return note;
  return { ...note, mark: list === "number" ? `${next + at}.` : "-", box: list === "task" ? "[ ]" : null };
}
