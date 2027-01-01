import { fold } from "./ai-changes.js";
import { wordsOf } from "./ai-look.js";
import { linkLineTo, prosemirrorToText, type ProseMirrorNode } from "./collab.js";
import { readSentMarkdown } from "./markdown-in.js";

/**
 * What becomes of a note that the assistant of the chat adds to a page (ai-quick.ts), before it is kept as a change. The app looks at how the
 * page ends, so that no model has to: a page that counts as from outside is written to unread.
 *
 * - The note takes the form that stands there. Where the page ends in a list, plain lines become items of it, and so do those of a list of
 *   another kind, unless that kind was asked for. A heading that nobody asked for goes. One that holds something the person said, and that the
 *   lines below it don't, stays as an item above them.
 * - A line that stands there already is left out, and named to the person: one of the list that the page ends in, whoever wrote it, or one that
 *   this conversation added since the last heading. Lines are compared as titles are, whole, without their case and accents, and never by
 *   likeness. A ticked item is done, and one before another heading, or before a day in a line of its own, is of another day: neither counts.
 *   Nor does what the note itself writes below a day or another line that leads to it: the same may be said of two rooms.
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
  /** Whether lines of their own, such as a day, stand above its lists. */
  parts: boolean;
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
  let parts = false;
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
        parts ||= !LISTS[block.type];
      }
      lines.add(text);
      if (list && at >= from) items.add(text);
    }
  }
  const last = blocks.at(-1);
  return { list, next: list === "number" ? (Number(last?.attrs?.start) || 1) + (last?.content?.length ?? 0) : 1, items, lines, heading, parts };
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
  /** The items that follow a plain line which leads to them ("Room 4:", "**Room 4**", a day): they belong to it. */
  led: readonly Note[];
  /** Whether an empty line stands before it. */
  apart: boolean;
}

const HEADING = /^#{1,6}[ \t]+(\S.*)$/;
/** The marks that may close it, and the colon that may end it: looked for only where the spaces before them begin, as a line may hold very many. */
const CLOSED = /(?<=\S)[ \t]+#+$/;
const COLON = /(?<!\s)\s*:$/;
const ITEM = /^([-*+]|\d{1,9}[.)])[ \t]+(?:(\[[ xX]\])[ \t]+)?(\S.*)$/;
/** Code, a quote, a table, a tag, a formula, a picture, a rule or the definition of a link. */
const ELSE = /^(?:`{3}|~{3}|>|\||<|\$\$|!\[|:::|=+$|(?:[-*_][ \t]*){3,}$|[-: \t]+\|[-:| \t]*$|\[[^\]]+\]:)/;

/** A line in bold and nothing else, as models write a heading. */
const BOLD = /^(\*\*|__)(?=\S)(?:(?!\1).)+\1:?$/;
/** Whether a plain line leads to the items after it: it ends with a colon, is written like a heading, or is nothing but a day. */
const leadsOn = (text: string, isDay: (text: string) => boolean): boolean => BOLD.test(text) || opensPart(fold(plain(text)), isDay);

/** The notes of a text, with the heading it begins with; null when it holds anything else. */
function notesOf(markdown: string, isDay: (text: string) => boolean): { heading: string | null; notes: Note[] } | null {
  let heading: string | null = null;
  const notes: Note[] = [];
  let apart = false;
  for (const line of markdown.trim().split("\n").map((one) => one.trimEnd())) {
    const text = line.trimStart();
    if (ELSE.test(text)) return null;
    const last = notes.at(-1);
    const title = HEADING.exec(text)?.[1]?.replace(CLOSED, "");
    if (title !== undefined) {
      if (heading !== null || last) return null;
      heading = title;
    } else if (text) {
      const [, mark = null, box = null, words = text] = ITEM.exec(text) ?? [];
      const note: Note = { mark, box, text: words, below: [], led: [], apart };
      // Items, and lines right below it.
      const leads = !!last && !last.mark && (!!mark || !apart) && (last.led.length > 0 || leadsOn(last.text, isDay));
      const above = last?.led.at(-1) ?? last;
      if (line !== text && above?.mark) above.below = [...above.below, line];
      else if (leads) last.led = [...last.led, { ...note, mark: mark ?? "-" }];
      else notes.push(note);
    }
    apart = !text;
  }
  return heading === null && !notes.length ? null : { heading, notes };
}

const indented = (text: string): string => text.split("\n").map((line) => `  ${line}`).join("\n");
const written = ({ mark, box, text, below, led }: Note): string =>
  [[mark, box, text].filter((part) => part !== null).join(" "), ...below, ...led.map((note) => (mark ? indented(written(note)) : written(note)))].join("\n");
/** Notes below each other, with an empty line where one stood, but not between items. */
const joined = (notes: readonly Note[]): string => notes.map((note, i) => (i ? (note.apart && !(note.mark && notes[i - 1]!.mark) ? "\n\n" : "\n") : "") + written(note)).join("");
const plain = (markdown: string): string => prosemirrorToText(readSentMarkdown(markdown)).trim();
/** A note as it is compared: its words with those below it, as they stand in a list. */
const keyOf = (note: Note): string => fold(plain(written({ ...note, mark: note.mark ?? "-" })));

/** The lines of a text as they are compared, without its headings: to tell whether one holds all that another does. */
export function linesOf(markdown: string): string[] {
  const { content = [] } = readSentMarkdown(markdown);
  return content.flatMap((block) => (block.type === "heading" ? [] : prosemirrorToText(block).split("\n"))).map(fold).filter(Boolean);
}
/** The notes of a text as they are compared; of one that holds something else, its lines. */
export const notesIn = (markdown: string, isDay: (text: string) => boolean): string[] => notesOf(markdown, isDay)?.notes.map(keyOf) ?? linesOf(markdown);
/** A text without the notes that are made (`made`, as they are compared): the same where it holds none of them, or anything but notes. */
export function withoutNotes(markdown: string, made: ReadonlySet<string>, isDay: (text: string) => boolean): string {
  const { heading = null, notes = [] } = notesOf(markdown, isDay) ?? {};
  const left = notes.filter((note) => !made.has(keyOf(note)));
  if (left.length === notes.length) return markdown;
  return left.length ? [...(heading === null ? [] : [`## ${heading}`, ""]), joined(left)].join("\n") : "";
}

/** Words for a heading, in the app's languages: with one of them in the message, a heading is asked for. */
const HEADING_ASKED =
  /(?<!\p{L})(?:headings?|headlines?|titles?|sections?|(?:zwischen)?uberschrift(?:en)?|titel|abschnitte?|rubrik(?:en)?|(?:sous-)?titres?|rubriques?|en-tetes?|titulos?|encabezados?|secci(?:on|ones)|apartados?|titol[oi]|intestazion[ei]|sezion[ei]|basli[kg]\p{L}*|bolum\p{L}*|[وبل]?(?:ال)?(?:عنوان|عناوين|قسم|اقسام))(?!\p{L})/u;

/** The same for a text that is to be no item of the list. */
const TEXT_ASKED = /(?<!\p{L})(?:paragraphs?|absatz|absatze|fliesstext|flie\u00dftext|paragraphes?|parrafos?|paragraf[oi]|paragraf\p{L}*|[وبل]?(?:ال)?(?:فقره|فقرات))(?!\p{L})/u;

/** The same for boxes to tick, and for numbers, on a page of another kind of list. */
const BOX_ASKED =
  /(?<!\p{L})(?:to-?dos?|tasks?|check ?(?:box|list)(?:es|s)?|tick(?:able|ed|ing)?|aufgaben?|kastchen|haken|abhaken|abzuhaken|checkliste|taches?|cases?|cocher|tareas?|casillas?|marcar|attivita|caselle?|spuntare|gorev\p{L}*|onay kutu\p{L}*|isaretle\p{L}*|[وبل]?(?:ال)?(?:مهمه|مهام|خانه|خانات))(?!\p{L})/u;
const NUMBER_ASKED =
  /(?<!\p{L})(?:number(?:s|ed)?|steps?|nummer(?:n|iert\p{L}*)?|nummeriere?|schritte?n?|numeros?|numerote[a-z]*|etapes?|numerad[oa]s?|pasos?|numeri|numerat[oaie]|passi|passaggi|numara\p{L}*|adim\p{L}*|[وبل]?(?:ال)?(?:مرقم\p{L}*|ارقام|خطوه|خطوات))(?!\p{L})/u;

/** What is known when a note is added. */
export interface NoteContext {
  end: PageEnd;
  /** The message that asked for it, and whether it names a day. */
  message: string;
  namesDays: boolean;
  /** As for endOfPage. */
  isDay(text: string): boolean;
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

export function fitNote(markdown: string, context: NoteContext): FittedNote {
  const { end, isDay, namesPlace, isThere, isWaiting, isTwice } = context;
  const message = fold(context.message);
  const out: FittedNote = { markdown, there: [], waiting: [] };
  const read = notesOf(markdown, isDay);
  if (!read) return out;
  let { heading, notes } = read;
  // "Notes:" above the items is a heading in other clothes.
  const [first] = notes;
  if (heading === null && first && !first.mark && first.led.length + notes.length > 1 && leadsOn(first.text, isDay) && wordsOf(first.text).length && wordsOf(first.text).every(namesPlace)) {
    heading = plain(first.text).replace(COLON, "");
    notes = [...first.led, ...notes.slice(1)];
  }
  if (heading !== null) {
    // It goes on under the heading that stands there.
    const isLast = notes.length > 0 && fold(heading) === end.heading;
    // A page that has headings is kept by them, and what is added there may well need one.
    if (!isLast && (!end.list || end.heading !== null || HEADING_ASKED.test(message))) return out;
    if (!isLast) notes = underneath(heading, notes, context);
  }

  const seen = new Set<string>();
  // Items after a plain line may be about what that says, although it doesn't look so: what stands before it is no second one of them.
  let under = false;
  const fresh = notes.filter((note, i) => {
    if (!note.mark) {
      under = !!notes[i + 1]?.mark;
      if (under) seen.clear();
    }
    // What is written as done is no note of something to do.
    if (note.box && note.box !== "[ ]") return true;
    const key = keyOf(note);
    if (seen.has(key) || (!under && isTwice(key))) return false;
    const which = isThere(key) ? out.there : isWaiting(key) ? out.waiting : null;
    which?.push(plain(note.text));
    seen.add(key);
    return !which;
  });
  if (!fresh.length) return { ...out, markdown: "" };
  // A long paragraph is a text of its own, with all that stands beside it. So is a day with its items, on a page that has its days so.
  const isText = TEXT_ASKED.test(message) || fresh.some((note) => !note.mark && (note.text.length > LONGEST_NOTE || (end.parts && note.led.length > 0)));
  const formed = end.list && !isText ? fresh.map((note, i) => asItem(note, i, end, message)) : fresh;
  // As it was written, wherever nothing of it is another one now.
  if (formed.length === read.notes.length && formed.every((note, i) => note === read.notes[i]) && read.heading === null) return out;
  return { ...out, markdown: joined(formed) };
}

/** Little words that say nothing of what a note is about: a heading and a message may both have them. */
const LITTLE = new Set(
  (
    "about after again also before between into its just more now our out over some still than then there these they too under was your " +
    "aus bis dann durch hier ihr ihre mal man nach noch nun nur ohne schon seit sich uber unser unsere unter vom vor wir zum zur zwischen " +
    "apres aussi aux avant bien ces chez depuis elle encore entre leur leurs nos notre plus puis sans ses tout vos votre " +
    "algo antes aun desde despues entre este esta esto hasta mas muy nos otra otro pero segun ser sin sobre sus tras " +
    "alla anche ancora dai dal dalla degli dopo fino fra nella nello noi nostra nostro piu poi prima queste questa questo sul sulla sui tra " +
    "ama artik biz bizim cok daha diye gibi hem icinde kadar onun sonra uzere " +
    "او ايضا بعد بين ثم حتي عند عندما قبل قد كان لان لقد منذ نحن هنا هناك"
  ).split(" "),
);
/** The words of a text that may say what a note is about, however long it is. */
const tellingWords = (text: string): string[] => text.split(/\s+/).flatMap(wordsOf).filter((word) => !LITTLE.has(word));
/** All its words and numbers, the shortest included. */
const allWords = (text: string): string[] => fold(text).match(/[\p{L}\p{N}]+/gu) ?? [];
/** The article and the little words that Arabic writes onto the front of a word. */
const FRONT_ARABIC = /^[وف]?(?:[بك]?ال|لل|[بل])(?=\p{L}{3})/u;
/**
 * Whether two words are one in another form: "bath" and "bathroom", "Küche" and "Küchen", "mutfak" and "mutfağa", "المطبخ" and "للمطبخ". `loosely`:
 * whether they only begin alike, as "orders" and "ordering".
 */
function areKin(one: string, other: string, loosely = false): boolean {
  const [a, b] = [one, other].map((word) => word.replace(FRONT_ARABIC, "")) as [string, string];
  const shorter = Math.min(a.length, b.length);
  let alike = 0;
  while (alike < shorter && a[alike] === b[alike]) alike++;
  return a === b || (alike >= (loosely ? 4 : Math.max(3, shorter - 1)) && !/\d/.test(a + b));
}

/**
 * The notes below a heading that nobody asked for, without it. Where it holds something of the message that none of them does, a word, a number,
 * a short name ("WC") or a day, it says what they are about ("Room 4"), and stays as a line above them.
 */
function underneath(heading: string, notes: Note[], { message, namesPlace, isDay, namesDays }: NoteContext): Note[] {
  const line = { mark: null, box: null, text: heading, below: [], led: [], apart: false };
  if (!notes.length) return [line];
  const under = notes.map(written).join("\n");
  const [asked, below] = [message, under].map(tellingWords) as [string[], string[]];
  const says =
    (namesDays && isDay(fold(plain(heading)))) ||
    tellingWords(heading).some((word) => asked.some((one) => areKin(word, one)) && !below.some((one) => areKin(word, one) || areKin(word, one, true)) && !namesPlace(word)) ||
    (heading.match(/(?<![\p{L}\p{N}])(?:\p{Lu}{2}|\d{1,3})(?![\p{L}\p{N}])/gu) ?? []).some((name) => allWords(message).includes(fold(name)) && !allWords(under).includes(fold(name)));
  return says ? [{ ...line, text: `${heading.replace(COLON, "")}:`, led: notes.map((note) => ({ ...note, mark: note.mark ?? "-" })) }] : notes;
}

/** A note as an item of the list that the page ends in. A box or a number that nobody asked for would turn the page into another kind of list. */
function asItem(note: Note, at: number, { list, next }: PageEnd, message: string): Note {
  // What is ticked says that it is done.
  if (note.box && (list === "task" || note.box !== "[ ]" || BOX_ASKED.test(message))) return note;
  if (list === "bullet") return note.mark && !note.box && (!/\d/.test(note.mark) || NUMBER_ASKED.test(message)) ? note : { ...note, mark: "-", box: null };
  return { ...note, mark: list === "number" ? `${next + at}.` : "-", box: list === "task" ? "[ ]" : null };
}
