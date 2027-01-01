import { randomUUID } from "node:crypto";
import type { ProseMirrorNode } from "./collab.js";
import { HttpError } from "./http.js";
import { BLOCK_ATTRIBUTES, isCalendarDay, isPlayableAudio, KEPT_ON_BLOCKS, leadingEmoji, OPTION_COLORS, placeFault, t } from "@whispmind/shared";

type Mark = { type: string; attrs?: Record<string, unknown> };

/** Addresses a link, an image or a file may point to: the web, email, and the server's own files. */
const SAFE_URL = /^(https?:\/\/|mailto:|\/api\/attachments\/)/i;

/**
 * The date that the address of a link writes, [Fri 8 Jan](date:2027-01-08T09:00): a day, or a day and a time, without a zone as in the
 * editor. Null for any other address, and for a day there isn't.
 */
export function writtenDate(address: string): string | null {
  const found = /^date:(\d{4}-\d{2}-\d{2})(T(?:[01]\d|2[0-3]):[0-5]\d)?$/.exec(address);
  return found && isCalendarDay(found[1]!) ? found[1]! + (found[2] ?? "") : null;
}
/** A date of a page as words: "2027-01-08 09:00". */
export const dateWords = (date: string): string => date.replace("T", " ");

const text = (value: string, marks: Mark[]): ProseMirrorNode => (marks.length ? { type: "text", text: value, marks } : { type: "text", text: value });

/** A file of an import, once copied to the server. */
export interface ImportedFile {
  url: string;
  name: string;
  size: number;
  mimeType: string;
}

/** A file kept on this server as the block that shows it, as the app's own upload makes it (apps/web/src/editor/upload.ts). */
export function fileBlock(file: ImportedFile, alt = ""): ProseMirrorNode {
  const type = file.mimeType.toLowerCase().split(";")[0]!.trim();
  // An SVG is only ever sent as a download, and not every browser shows a HEIC: they are files.
  if (/^image\/(png|jpeg|gif|webp|avif)$/.test(type)) return { type: "image", attrs: { src: file.url, alt: alt || null } };
  if (/^video\/(mp4|webm)$/.test(type)) return { type: "video", attrs: { src: file.url } };
  if (isPlayableAudio(type, file.name)) return { type: "audio", attrs: { src: file.url, name: file.name } };
  return { type: "fileAttachment", attrs: { url: file.url, name: file.name, size: file.size, mimeType: file.mimeType } };
}

/** Halves of a character, as a text has them that was cut inside an emoji, as the sign for an unknown one: the shared document can't keep them. */
const wholeCharacters = (text: string) => text.replace(/\p{Cs}/gu, "\ufffd");

/** The title of a toggle, which holds text alone: a link to a page as its title, an equation as its LaTeX, a date as words, a line break as a space. */
export function toggleTitle(nodes: readonly ProseMirrorNode[]): ProseMirrorNode[] {
  return nodes.flatMap((node) => {
    if (node.type === "text") return [node];
    const said =
      node.type === "hardBreak" ? " "
      : node.type === "mathInline" ? `$${String(node.attrs?.latex)}$`
      : node.type === "dateMention" ? dateWords(String(node.attrs?.date))
      : String(node.attrs?.title || t("common.untitled"));
    return [{ type: "text", text: said }];
  });
}

/**
 * Links between the files of an import: relative paths ("Other page.md", "images/a.png") and wiki links ("[[Other page]]").
 * Each returns null for a target outside the import (the importer notes it).
 */
export interface MarkdownLinks {
  page(target: string, wiki: boolean): { id: string; title: string } | null;
  file(target: string, wiki: boolean): ImportedFile | null;
}

/**
 * Markdown written by other tools, read by the import from files: wiki links and embeds ("[[Page]]", "![[image.png]]"),
 * callouts ("> [!note]", or a quote starting with an emoji, as Whispmind exports them), "==highlight==", "<u>underline</u>",
 * "<details>" toggles, "%%comments%%", and links between the imported files. Left out, Markdown is read with its basic signs only.
 */
export interface MarkdownInOptions {
  links?: MarkdownLinks;
  /**
   * Sent in a request, by a script or an agent (SENT_MARKDOWN): the same blocks and marks, and nothing of the text is left out. "[[…]]"
   * and "%%…%%" stay as they are written, and "==" marks only whole words, so that "a==b and c==d" is no highlight.
   */
  sent?: boolean;
  /** With a limit of nodes: a text that makes more is read as far as they go, and this is called, instead of being refused. */
  onCut?: () => void;
}

/**
 * How deep quotes, callouts, toggles and lists may be in one another, and marks and links in one another. What is deeper
 * is kept as text: a text made of nothing but their signs would otherwise use up the call stack.
 */
const MAX_NESTING = 20;
const MAX_MARK_NESTING = 10;
/** How many empty cells a text may leave to be added to the rows of its tables that are shorter than their first row. */
const MAX_BLANK_CELLS = 10_000;

/**
 * How many blocks and pieces of text one Markdown text sent to the server may make: a short text of many tiny ones would
 * otherwise use up the memory. So many of them take no more than the longest text (2,000,000 characters) does with few:
 * less than 450 MB in all, where the server has 512 MB.
 */
export const MAX_SENT_NODES = 30_000;

/** The options of one reading, and what is left of its MAX_BLANK_CELLS and of the nodes it may make. */
type Opts = MarkdownInOptions & { extended: boolean; blankCells: number; nodes: number; /** Within a cell of a table. */ cell: boolean };
const opts = (o?: MarkdownInOptions, nodes = Number.POSITIVE_INFINITY): Opts => ({ ...o, extended: !!o, blankCells: MAX_BLANK_CELLS, nodes, cell: false });

/** Counts nodes as they are made, so that a text that makes too many is given up before they fill the memory. */
function count(o: Opts, made = 1) {
  if ((o.nodes -= made) < 0 && !o.onCut) throw new TooManyNodes();
}
/** Whether a text makes more nodes than it may: with `onCut`, whatever reads it stops where it is. */
const spent = (o: Opts) => o.nodes < 0;

/** "$…$" (Pandoc's rule): no space just inside the dollars, and no digit just after the closing one. */
const INLINE_MATH = /^\$((?:[^\s$\\]|\\.)(?:(?:[^$\\\n]|\\.)*?(?:[^\s$\\]|\\.))?)\$(?![\d$])/;

const linkMark = (href: string): Mark => ({ type: "link", attrs: { href, target: "_blank", rel: "noopener noreferrer nofollow", class: null } });

/** A link's target as written: "<a b.md>" or "a%20b.md", with its title ("a.md \"Title\"") left out. */
const linkTarget = (raw: string): string => {
  const target = raw.trim().replace(/^<(.*)>$/, "$1");
  const title = target.endsWith('"') ? target.lastIndexOf('"', target.length - 2) : -1;
  return title > 0 && /\s/.test(target[title - 1]!) ? target.slice(0, title).trimEnd() : target;
};

/**
 * Where `pattern` (global) is next found, asked from positions that only grow: what was found holds until it is passed,
 * so that a text is looked through once, however often it is asked. Infinity when it isn't found any more.
 *
 * Text comes from anywhere (an import, a form, a model), and the server answers nothing else while it is read: each part
 * of this reader takes a time in proportion to the text's length. A pattern tried again at each of the signs it starts
 * with, up to the end of the text, would take the square of it.
 */
function forward(src: string, pattern: RegExp): (from: number) => number {
  let at = -1;
  return (from) => {
    if (at < from) {
      pattern.lastIndex = from;
      at = pattern.exec(src)?.index ?? Number.POSITIVE_INFINITY;
    }
    return at;
  };
}

/**
 * What ends a link's address that no "<" began, and what may stand between it and the title in a text as it is written: white space, the
 * "\" that ends a line and the ">" of a quote before the next one, which are gone once the lines of a paragraph are joined (parseBlocks).
 * The cleaner of what a model wrote (ai-sanitize.ts) looks for links with the same two: a link it doesn't see would stay in a page.
 */
export const ADDRESS_END = /[)\s]/;
export const BEFORE_TITLE = /[\s>\\]/;

/** Text between two of the same signs, which start and end next to it. */
const MARKED = {
  "**": /^\*\*(?=\S)([\s\S]*?\S)\*\*/,
  __: /^__(?=\S)([\s\S]*?\S)__/,
  "~~": /^~~(?=\S)([\s\S]*?\S)~~/,
  "==": /^==(?=\S)([\s\S]*?\S)==/,
  "*": /^\*(?=\S)([\s\S]*?\S)\*(?![*_])/,
  _: /^_(?=\S)([\s\S]*?\S)_(?![*_])/,
  "<u>": /^<u>([\s\S]*?)<\/u>/i,
  /** Around whole words only (`sent`): what comes before it is looked at where it is found. */
  "==words": /^==(?=[^\s=])([\s\S]*?[^\s=])==(?![\p{L}\p{N}=])/u,
};

/** Reads the text marked by a sign at the start of `rest`; a sign that nothing closes is looked for once. */
function markReader(): (rest: string, sign: keyof typeof MARKED) => RegExpMatchArray | null {
  const unclosed = new Set<string>();
  return (rest, sign) => {
    if (unclosed.has(sign)) return null;
    const found = rest.match(MARKED[sign]);
    // A space after a sign, or a third "=", says nothing about those that follow.
    if (!found && (sign === "<u>" || (sign === "==words" ? /[^\s=]/.test(rest[2] ?? "") : /\S/.test(rest[sign.length] ?? "")))) unclosed.add(sign);
    return found;
  };
}

/**
 * Reads the links of a text: [label](address), and in extended Markdown also with an image's "!", escapes in the label,
 * an address in <…> and a title. Asked at positions that only grow; gives the label, the address as written and the end.
 */
function linkReader(src: string, extended: boolean): (at: number) => { label: string; target: string; end: number } | null {
  const closing = forward(src, /\]/g);
  const stop = forward(src, new RegExp(ADDRESS_END, "g"));
  const angle = forward(src, />/g);
  const word = forward(src, /\S/g);
  const quote = forward(src, /"/g);
  const escaped = /(?:[^\]\\]|\\.)*/y;
  let labelEnd = -1;

  /** The address (and title) from `from` to the ")" that ends the link: where that is, or -1. */
  const targetEnd = (from: number): number => {
    if (extended && src[from] === "<" && src[angle(from) + 1] === ")") return angle(from) + 1;
    const end = stop(from);
    if (end === from || end === Number.POSITIVE_INFINITY) return -1;
    if (src[end] === ")") return end;
    const title = extended ? word(end) : -1;
    if (src[title] !== '"') return -1;
    return src[quote(title + 1) + 1] === ")" ? quote(title + 1) + 1 : -1;
  };

  return (at) => {
    const from = extended && src[at] === "!" ? at + 2 : at + 1;
    if (src[from - 1] !== "[") return null;
    if (!extended) labelEnd = closing(from);
    else if (labelEnd < from) {
      escaped.lastIndex = from;
      labelEnd = from + escaped.exec(src)![0].length;
    }
    if (src[labelEnd] !== "]" || src[labelEnd + 1] !== "(" || (!extended && labelEnd === from)) return null;
    const end = targetEnd(labelEnd + 2);
    return end < 0 ? null : { label: src.slice(from, labelEnd), target: src.slice(labelEnd + 2, end), end: end + 1 };
  };
}

/** Reads [[Page]], [[Page|shown text]], [[Page#Heading]], ![[file.png]]. Asked at positions that only grow. */
function wikiReader(src: string): (at: number) => RegExpMatchArray | null {
  const closing = forward(src, /\]/g);
  const lineEnd = forward(src, /\n/g);
  /** The links that start before it have nothing to show ("[[Page|]]"). */
  let noneBefore = 0;
  return (at) => {
    const from = at + (src[at] === "!" ? 3 : 2);
    if (at < noneBefore || !src.startsWith("[[", from - 2)) return null;
    const close = closing(from);
    if (src[close + 1] !== "]" || lineEnd(from) < close) return null;
    const found = src.slice(at, close + 2).match(/^!?\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|([^\]\n]+))?\]\]/);
    if (!found && !/[\]|#]/.test(src[from]!)) noneBefore = close;
    return found;
  };
}

/** Inline Markdown: **bold**, *italic*, ~~strike~~, `code`, [links](https://…), and line breaks. */
export function parseInline(src: string, marks: Mark[] = [], options?: MarkdownInOptions): ProseMirrorNode[] {
  return inlineNodes(src, marks, opts(options));
}

/** Characters that no part of inline Markdown starts with. */
const PLAIN = /[^\\`$![%=<*_~\n]+/y;

function inlineNodes(src: string, marks: Mark[], o: Opts, depth = 0): ProseMirrorNode[] {
  /** Signs inside so many others are text. */
  const nests = depth < MAX_MARK_NESTING;
  const marked = markReader();
  const linkAt = linkReader(src, o.extended);
  const wikiAt = wikiReader(src);
  const fence = forward(src, /``/g);
  const out: ProseMirrorNode[] = [];
  let i = 0;
  /**
   * Where the text that isn't in `out` yet starts (-1: at `i`), and the pieces before it. Put together sign by sign, a text
   * takes thirty times its size in memory.
   */
  let from = 0;
  let before: string[] = [];
  const put = (node: ProseMirrorNode) => {
    count(o);
    out.push(node);
  };
  const flush = () => {
    if (from >= 0 && i > from) before.push(src.slice(from, i));
    from = -1;
    if (before.length) put(text(before.join(""), marks));
    before = [];
  };
  /** Adds what a mark or a link holds. One node at a time: a call takes only so many arguments, and a text may hold more. */
  const add = (inner: string, innerMarks: Mark[]) => {
    for (const node of inlineNodes(inner, innerMarks, o, depth + 1)) out.push(node);
  };
  /** The code that starts at a "`": `a`, or `` a`b `` for one with a "`" in it, between spaces that aren't part of it. */
  const codeAt = (at: number): { value: string; end: number } | null => {
    if (src.startsWith("``", at) && src[at + 2] !== "`" && src[at - 1] !== "`" && fence(at + 2) < src.length) {
      const end = fence(at + 2);
      const inner = src.slice(at + 2, end);
      return { value: inner.startsWith(" ") && inner.endsWith(" ") && inner.trim() ? inner.slice(1, -1) : inner, end: end + 2 };
    }
    const m = src.slice(at).match(/^`([^`]+)`/);
    return m && { value: m[1]!, end: at + m[0].length };
  };
  /** "==text==" at `i`; in a sent text it doesn't start within a word. */
  const highlighted = (rest: string) => (!o.sent ? marked(rest, "==") : /[\p{L}\p{N}=]/u.test(src[i - 1] ?? "") ? null : marked(rest, "==words"));
  while (i < src.length && !spent(o)) {
    if (from < 0) from = i;
    PLAIN.lastIndex = i;
    if (PLAIN.test(src)) {
      i = PLAIN.lastIndex;
      continue;
    }
    const rest = src.slice(i);
    let m: RegExpMatchArray | null;
    let link: ReturnType<typeof linkAt>;
    let code: ReturnType<typeof codeAt>;
    if (rest[0] === "\\" && rest.length > 1 && /[\\`*_~[\]()#<>!|$=-]/.test(rest[1]!)) {
      if (i > from) before.push(src.slice(from, i));
      from = i + 1;
      i += 2;
    } else if (rest[0] === "`" && (code = codeAt(i))) {
      flush();
      let { value, end } = code;
      // In a cell, the export cuts code at a "|" after a backslash (cellCode in markdown.ts): it is one piece again.
      while (o.cell && code && src[end] === "|" && (code.value.length - withoutLast(code.value, "\\").length) % 2) {
        code = codeAt(end + 1);
        if (code) [value, end] = [`${value}|${code.value}`, code.end];
      }
      put(text(value, [...marks, { type: "code" }]));
      i = end;
    } else if ((m = rest.match(INLINE_MATH))) {
      // $x^2$: an equation in the line. Not "$5 and $10" (no space just inside the "$", no digit just after).
      flush();
      put({ type: "mathInline", attrs: { latex: m[1]! } });
      i += m[0].length;
    } else if (o.extended && !o.sent && (m = wikiAt(i))) {
      // [[Page]], [[Page|shown text]], [[Page#Heading]], ![[file.png]] in a line.
      flush();
      const target = m[1]!.trim();
      const label = (m[2] ?? target.split("/").pop()!.replace(/\.md$/i, "")).trim();
      const page = o.links?.page(target, true);
      const file = page ? null : o.links?.file(target, true);
      if (page) put({ type: "pageLink", attrs: { pageId: page.id, title: page.title } });
      else if (file) put(text(label, [...marks, linkMark(file.url)]));
      else if (label) put(text(label, marks));
      i += m[0].length;
    } else if (o.extended && !o.sent && rest.startsWith("%%") && rest.indexOf("%%", 2) > 0) {
      // Obsidian's comments are not shown.
      flush();
      i += rest.indexOf("%%", 2) + 2;
    } else if (o.extended && nests && rest.startsWith("==") && (m = highlighted(rest))) {
      // Highlighted text: in yellow once the editor has the highlight mark; until then, the text alone.
      flush();
      add(m[1]!, MARKS.has("highlight") ? [...marks, { type: "highlight", attrs: { color: "yellow" } }] : marks);
      i += m[0].length;
    } else if (o.extended && nests && /^<u>/i.test(rest) && (m = marked(rest, "<u>"))) {
      flush();
      add(m[1]!, [...marks, { type: "underline" }]);
      i += m[0].length;
    } else if ((o.extended || o.cell) && (m = rest.match(/^<br\s*\/?>/i))) {
      // The only line break that a cell can hold, whoever wrote it.
      flush();
      put({ type: "hardBreak" });
      i += m[0].length;
    } else if (nests && (link = linkAt(i))) {
      flush();
      const href = o.extended ? linkTarget(link.target) : link.target;
      const { label } = link;
      const date = o.extended ? writtenDate(href) : null;
      // Without a reminder: none comes with a text.
      if (date) put({ type: "dateMention", attrs: { id: randomUUID(), date, reminder: null, remindAt: null, remindUser: null } });
      else if (SAFE_URL.test(href)) add(label, [...marks, linkMark(href)]);
      else {
        // A link to another file of the import.
        const page = o.links?.page(href, false);
        const file = page ? null : o.links?.file(href, false);
        if (page) put({ type: "pageLink", attrs: { pageId: page.id, title: page.title } });
        else if (file) add(label || file.name, [...marks, linkMark(file.url)]);
        else if (label) add(label, marks);
      }
      i = link.end;
    } else if (nests && ((rest.startsWith("**") && (m = marked(rest, "**"))) || (rest.startsWith("__") && (m = marked(rest, "__"))))) {
      flush();
      add(m![1]!, [...marks, { type: "bold" }]);
      i += m![0].length;
    } else if (nests && rest.startsWith("~~") && (m = marked(rest, "~~"))) {
      flush();
      add(m[1]!, [...marks, { type: "strike" }]);
      i += m[0].length;
    } else if (nests && (rest[0] === "*" || (rest[0] === "_" && !/\w/.test(src[i - 1] ?? ""))) && (m = marked(rest, rest[0] as "*" | "_"))) {
      flush();
      add(m[1]!, [...marks, { type: "italic" }]);
      i += m[0].length;
    } else if (rest.startsWith("\n")) {
      flush();
      put({ type: "hardBreak" });
      i += 1;
    } else i += 1;
  }
  flush();
  return out;
}

const paragraph = (src: string, o: Opts): ProseMirrorNode => {
  const content = inlineNodes(src.trim(), [], o);
  return content.length ? { type: "paragraph", content } : { type: "paragraph" };
};

/** A text without the `sign`s it ends with. */
function withoutLast(text: string, sign: string): string {
  let end = text.length;
  while (end > 0 && text[end - 1] === sign) end--;
  return text.slice(0, end);
}

/**
 * What a heading says, from the text after its "#": without the "#" that may close it ("## Title ##"). Step by step: one
 * pattern for all of it takes a time that grows with the cube of a run of spaces.
 */
export const headingText = (text: string): string => withoutLast(text.trimEnd(), "#").trimEnd();

/**
 * The end of a line is [\s\S]*, not ".*": "." takes every character but the line and paragraph separators (U+2028, U+2029),
 * which can stand in a line here. "\s+(.*)$" fails at one of them, for each of the spaces before it.
 */
const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+([\s\S]*)$/;
/** An item within a list, also one with nothing in it whose line lost the space at its end. */
const itemOf = (line: string): RegExpMatchArray | null => line.match(LIST_ITEM) ?? line.match(/^(\s*)([-*+]|\d+[.)])()$/);
/**
 * In a sent text, a list that begins with an empty item, as the export writes one, without the space at its end that a text loses. Any
 * other sign or number alone in its line is text ("2027.").
 */
const EMPTY_LIST = /^(\s*)(?:-|1\.)$/;

/**
 * The line that opens a block of code: its sign, as long as it is, and the language, in any words ("visual basic"). A line that begins
 * with that sign closes it.
 */
const FENCE = /^(`{3,}|~{3,})([^`~]*)$/;

/** How far in the text of a line stands. */
const indentOf = (line: string): number => line.length - line.trimStart().length;

/**
 * The block of code that `fence` opens at line `start`, what it counts as, and the line after it. In a list, `item` says how far in the
 * item stands and its text begins: the code ends with the item at the latest, where a line follows that isn't under it.
 */
function codeFrom(lines: string[], start: number, fence: RegExpMatchArray, item?: { indent: number; width: number }): { node: ProseMirrorNode; made: number; next: number } {
  let end = start + 1;
  const under = (line: string) => !item || !line.trim() || indentOf(line) > item.indent;
  while (end < lines.length && under(lines[end]!) && !lines[end]!.trim().startsWith(fence[1]!)) end++;
  let next = end + 1;
  if (item && !(end < lines.length && under(lines[end]!))) {
    // Nothing closed it: the empty lines before what follows aren't part of it.
    while (!lines[end - 1]!.trim()) end--;
    next = end;
  }
  const body = lines.slice(start + 1, end);
  const code = (item ? body.map((line) => line.slice(Math.min(item.width, /^[ \t]*/.exec(line)![0].length))) : body).join("\n");
  const language = fence[2]!.trim();
  // ```math, as GitHub writes equations: an equation block.
  if (language.toLowerCase() === "math") return { node: { type: "mathBlock", attrs: { latex: code.trim() } }, made: 1, next };
  return { node: { type: "codeBlock", attrs: { language: language || null }, ...(code ? { content: [{ type: "text", text: code }] } : {}) }, made: code ? 2 : 1, next };
}

/** The line that opens a toggle, and the end of the one that closes it. */
const TOGGLE = /^\s*<details(?:\s+open(?:="[^"]*")?)?>/i;
const TOGGLE_END = /<\/details>$/i;

/** Text whose signs were written with a backslash. */
const unescaped = (value: string): string => value.replace(/\\([!-/:-@[-`{-~])/g, "$1");

/** A line of three or more of the same sign ("---", "* * *"). One pattern that repeats the sign runs out of memory on a long one. */
const isDivider = (line: string): boolean => /^\s*[-*_]/.test(line) && /^(?:-{3,}|\*{3,}|_{3,})$/.test(line.replace(/\s+/g, ""));

/** An image's width, alignment, caption and crop, as the editor keeps them: invalid values are dropped. */
function imageLayout(attrs: Record<string, unknown>) {
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  const crop = attrs.crop as Record<string, unknown> | null | undefined;
  const cropOk =
    !!crop &&
    typeof crop === "object" &&
    ["x", "y", "w", "h", "r"].every((k) => num(crop[k])) &&
    (crop.r as number) > 0 &&
    ["x", "y", "w", "h"].every((k) => (crop[k] as number) >= 0 && (crop[k] as number) <= 1);
  const checked: Record<string, unknown> = {
    width: num(attrs.width) && (attrs.width as number) >= 48 ? Math.round(attrs.width as number) : null,
    align: attrs.align === "center" || attrs.align === "right" ? attrs.align : null,
    caption: typeof attrs.caption === "string" ? attrs.caption.slice(0, 2000) : null,
    crop: cropOk ? { x: crop.x, y: crop.y, w: crop.w, h: crop.h, r: crop.r } : null,
  };
  // Only the ones it was given: images without them stay as they are.
  return Object.fromEntries(Object.entries(checked).filter(([key]) => key in attrs));
}

/**
 * Blocks of Markdown: headings, paragraphs, lists and to-do lists, quotes, code, tables, images, dividers. A text that makes
 * more than `maxNodes` of them, with the pieces of text in them, throws TooManyNodes, or is cut there (`onCut`).
 */
export function parseMarkdown(markdown: string, options?: MarkdownInOptions, maxNodes?: number): ProseMirrorNode {
  const o = opts(options, maxNodes);
  const content = parseBlocks(wholeCharacters(markdown).replace(/\r\n?/g, "\n").split("\n"), o);
  if (spent(o)) o.onCut!();
  return { type: "doc", content };
}

/** How Markdown is read that a script, an agent, a button or a routine sends for a page. */
const SENT_MARKDOWN: MarkdownInOptions = { sent: true };

/**
 * A text as it is read when it is put into a page, for what has to know beforehand: how many blocks it makes, where its links lead.
 * With the reader of parseSentMarkdown, or the answer would be about another text.
 */
export const readSentMarkdown = (markdown: string): ProseMirrorNode => parseMarkdown(markdown, SENT_MARKDOWN);

/** Markdown sent to the server in a request, refused when it makes more than MAX_SENT_NODES. */
export function parseSentMarkdown(markdown: string): ProseMirrorNode {
  try {
    return parseMarkdown(markdown, SENT_MARKDOWN, MAX_SENT_NODES);
  } catch (e) {
    if (e instanceof TooManyNodes) throw new HttpError(413, "too_many_blocks", t("error.tooManyBlocks", { max: MAX_SENT_NODES }), { maxBlocks: MAX_SENT_NODES });
    throw e;
  }
}

/** Emoji of Obsidian's (and GitHub's) callout types. */
const CALLOUTS: Record<string, string> = {
  note: "📝", abstract: "📄", summary: "📄", tldr: "📄", info: "ℹ️", todo: "☑️", tip: "💡", hint: "💡", important: "❗",
  success: "✅", check: "✅", done: "✅", question: "❓", help: "❓", faq: "❓", warning: "⚠️", caution: "⚠️", attention: "⚠️",
  failure: "❌", fail: "❌", missing: "❌", danger: "🚫", error: "🚫", bug: "🐛", example: "📋", quote: "💬", cite: "💬",
};
/** The emoji a line begins with, before a space. In a sent text the line may have lost that space with all that came after it. */
const emojiBefore = (line: string, sent = false): string | null => {
  const emoji = leadingEmoji(line);
  return emoji && (/\s/.test(line.charAt(emoji.length)) || (sent && line === emoji)) ? emoji : null;
};

function parseBlocks(lines: string[], o: Opts, depth = 0): ProseMirrorNode[] {
  /** What a quote, a callout or a toggle holds. */
  const inside = (l: string[]) => parseBlocks(l, o, depth + 1);
  const nests = depth < MAX_NESTING;
  const parseInline = (s: string) => inlineNodes(s, [], o);
  const paragraph_ = (s: string) => paragraph(s, o);
  /** An imported file shown as a block (an image, or the file), or a page linked on its own line; null when it is neither. */
  const embedded = (target: string, wiki: boolean, label: string, image: boolean): ProseMirrorNode | null => {
    const raw = wiki ? target : linkTarget(target);
    if (!o.links || SAFE_URL.test(raw)) return null;
    const file = o.links.file(raw, wiki);
    if (file) return fileBlock(file, image ? label : "");
    if (!image && !wiki) return null; // a link to a page alone on its line stays a paragraph with that link
    const page = o.links.page(raw, wiki);
    return page ? { type: "paragraph", content: [{ type: "pageLink", attrs: { pageId: page.id, title: page.title } }] } : null;
  };
  const out: ProseMirrorNode[] = [];
  /** `made`: the block, and what it holds that isn't counted where it is made. */
  const put = (node: ProseMirrorNode, made = 1) => {
    count(o, made);
    out.push(node);
  };
  let i = 0;
  while (i < lines.length && !spent(o)) {
    const line = lines[i]!;
    let m: RegExpMatchArray | null;
    if (!line.trim()) {
      i++;
    } else if ((m = line.trim().match(FENCE))) {
      const { node, made, next } = codeFrom(lines, i, m);
      put(node, made);
      i = next;
    } else if (/^\s*\$\$/.test(line) && mathBlockEnd(lines, i) >= 0) {
      // $$ … $$, on one line or several: an equation block.
      const end = mathBlockEnd(lines, i);
      const body = lines.slice(i, end + 1).join("\n").trim();
      put({ type: "mathBlock", attrs: { latex: body.slice(2, -2).trim() } });
      i = end + 1;
    } else if ((m = line.match(/^(#{1,6})(?:\s+([\s\S]*))?$/))) {
      const content = parseInline(headingText(m[2] ?? ""));
      put({ type: "heading", attrs: { level: Math.min(4, m[1]!.length) }, ...(content.length ? { content } : {}) });
      i++;
    } else if (isDivider(line)) {
      put({ type: "horizontalRule" });
      i++;
    } else if ((m = line.match(/^\s*!\[([^\]]*)\]\(([^)\s]+)\)\s*$/)) && SAFE_URL.test(m[2]!)) {
      put({ type: "image", attrs: { src: m[2], alt: (o.extended ? unescaped(m[1]!) : m[1]) || null } });
      i++;
    } else if (o.extended && (m = line.match(/^\s*!\[((?:[^\]\\]|\\.)*)\]\((<[^<>]*>|[^)\s]+)\)\s*$/)) && SAFE_URL.test(linkTarget(m[2]!))) {
      // As the export writes them: an address with parentheses in <…>, and a "]" in the text after a backslash.
      put({ type: "image", attrs: { src: linkTarget(m[2]!), alt: unescaped(m[1]!) || null } });
      i++;
    } else if (o.extended && (m = line.match(/^\s*(!?)\[((?:[^\]\\]|\\.)*)\]\((<[^>]*>|[^)\s]+(?:\s+"[^"]*")?)\)\s*$/)) && embedded(m[3]!, false, m[2]!, !!m[1])) {
      // An image, or a link alone on its line to a file of the import: the image, or the file as a block.
      put(embedded(m[3]!, false, m[2]!, !!m[1])!);
      i++;
    } else if (o.extended && !o.sent && (m = line.match(/^\s*!\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|([^\]\n]*))?\]\]\s*$/))) {
      // ![[image.png]], ![[document.pdf]], ![[Other note]] on its own line.
      const block = embedded(m[1]!.trim(), true, m[2]?.trim() ?? "", true);
      put(block ?? paragraph_(line), block?.content ? 2 : 1);
      i++;
    } else if (o.extended && nests && TOGGLE.test(line)) {
      // <details><summary>…</summary> … </details>: a toggle, as Whispmind exports them, or on one line as people write them.
      const { inner, next } = toggleLines(lines, i);
      const at = inner.findIndex((l) => l.trim());
      const head = (inner[at] ?? "").trim();
      const close = /^<summary>/i.test(head) ? head.search(/<\/summary>/i) : -1;
      const content = inside(close < 0 ? inner : [head.slice(close + "</summary>".length), ...inner.slice(at + 1)]);
      const title = close < 0 ? [] : toggleTitle(parseInline(head.slice("<summary>".length, close)));
      put({
        type: "details",
        content: [
          { type: "detailsSummary", ...(title.length ? { content: title } : {}) },
          { type: "detailsContent", content: content.length ? content : [{ type: "paragraph" }] },
        ],
      }, content.length ? 3 : 4);
      i = next;
    } else if (/^\s*>/.test(line)) {
      const body: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i]!)) body.push(lines[i++]!.replace(/^\s*> ?/, ""));
      if (!nests) {
        // Inside so many others, a quote is its text.
        const quoted = body.map((l) => l.replace(/^[\s>]+/, "")).filter(Boolean);
        if (quoted.length) put(paragraph_(quoted.join("\n")));
        continue;
      }
      const callout = o.extended ? body[0]!.match(/^\s*\[!(\w+)\][+-]?\s*([\s\S]*)$/) : null;
      const emoji = o.extended && !callout ? emojiBefore(body[0]!, o.sent) : null;
      if (callout) {
        // > [!warning] Title, then its text.
        const title = callout[2]!.trim();
        const content = inside(body.slice(1));
        const head = title ? [{ type: "paragraph", content: inlineNodes(title, [{ type: "bold" }], o) }] : [];
        const blocks = [...head, ...content];
        put({ type: "callout", attrs: { emoji: CALLOUTS[callout[1]!.toLowerCase()] ?? "💡" }, content: blocks.length ? blocks : [{ type: "paragraph" }] }, title || !blocks.length ? 2 : 1);
      } else if (emoji) {
        // > 💡 Text: a callout as Whispmind exports them.
        const content = inside([body[0]!.slice(emoji.length).trimStart(), ...body.slice(1)]);
        put({ type: "callout", attrs: { emoji }, content: content.length ? content : [{ type: "paragraph" }] }, content.length ? 1 : 2);
      } else {
        const content = inside(body);
        put({ type: "blockquote", content: content.length ? content : [{ type: "paragraph" }] }, content.length ? 1 : 2);
      }
    } else if (/^\s*\|.*\|\s*$/.test(line) && /^\|?\s*:?-{3,}/.test((lines[i + 1] ?? "").trimStart())) {
      const cells = (l: string) =>
        l
          .trim()
          .replace(/^\||\|$/g, "")
          .split(/(?<!\\)\|/)
          .map((c) => c.trim().replace(/\\\|/g, "|"));
      const header = cells(line);
      const rows: ProseMirrorNode[] = [];
      // A shorter row gets the cells it lacks, as long as there aren't too many: a wide first row and many short ones, a
      // small text, would make millions of them.
      const filled = (r: string[]) => {
        const added = Math.min(Math.max(0, header.length - r.length), o.blankCells);
        o.blankCells -= added;
        return [...r.slice(0, header.length), ...Array<string>(added).fill("")];
      };
      const addRow = (r: string[], type: string) => {
        const content: ProseMirrorNode[] = [];
        count(o);
        for (const cell of filled(r)) {
          if (spent(o)) break;
          // The cell, and the paragraph in it.
          count(o, 2);
          o.cell = true;
          content.push({ type, attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [paragraph_(cell)] });
          o.cell = false;
        }
        if (content.length) rows.push({ type: "tableRow", content });
      };
      addRow(header, "tableHeader");
      i += 2;
      while (i < lines.length && !spent(o) && /^\s*\|.*\|\s*$/.test(lines[i]!)) addRow(cells(lines[i++]!), "tableCell");
      if (rows.length) put({ type: "table", content: rows });
    } else if (nests && (m = line.match(LIST_ITEM) ?? (o.sent ? line.match(EMPTY_LIST) : null))) {
      const { node, next } = parseList(lines, i, m[1]!.length, o, depth + 1);
      put(node);
      i = next;
    } else {
      // A line no other block took (an image with a refused address, a lone "|") is text.
      const body: string[] = [lines[i++]!.trimStart()];
      while (i < lines.length && lines[i]!.trim() && !/^(\s*(```|~~~|#{1,6}\s|>|\||\$\$)|\s*!\[)/.test(lines[i]!) && !LIST_ITEM.test(lines[i]!) && !(o.extended && TOGGLE.test(lines[i]!)))
        body.push(lines[i++]!.trimStart());
      // Two spaces or a backslash at the end of a line: a line break; otherwise lines join with a space.
      const joined = (l: string) => (l.endsWith("\\") ? `${l.slice(0, -1)}\n` : l.endsWith("  ") ? `${withoutLast(l, " ")}\n` : `${l.trimEnd()} `);
      put(paragraph_(body.map((l, k) => (k === body.length - 1 ? l : joined(l))).join("")));
    }
  }
  return out;
}

/**
 * What a toggle opened at line `start` holds, and the line after it. It ends with the "</details>" that closes it, at the end of a
 * line, or with the text. One in a block of code closes nothing, unless there is no other: a fence may be left open.
 */
function toggleLines(lines: string[], start: number): { inner: string[]; next: number } {
  const endOf = (codeToo: boolean): number => {
    let depth = 0;
    let fence: string | null = null;
    for (let j = start; j < lines.length; j++) {
      const line = lines[j]!.trim();
      if (fence) {
        if (line.startsWith(fence)) fence = null;
        continue;
      }
      if (!codeToo && (fence = line.match(FENCE)?.[1] ?? null)) continue;
      if (TOGGLE.test(line)) depth++;
      if (TOGGLE_END.test(line) && --depth === 0) return j;
    }
    return -1;
  };
  let end = endOf(false);
  if (end < 0) end = endOf(true);
  const open = lines[start]!;
  const after = open.slice(open.indexOf(">") + 1);
  const upToEnd = (line: string) => line.trimEnd().slice(0, -"</details>".length);
  if (end === start) return { inner: [upToEnd(after)], next: start + 1 };
  const inner = [after, ...lines.slice(start + 1, end < 0 ? lines.length : end), ...(end < 0 ? [] : [upToEnd(lines[end]!)])];
  return { inner, next: end < 0 ? lines.length : end + 1 };
}

/** The line closing a "$$" equation opened at line `start` (the same line when it ends with "$$"), or -1. */
function mathBlockEnd(lines: string[], start: number): number {
  const first = lines[start]!.trim();
  if (first.length > 4 && first.endsWith("$$")) return start;
  for (let j = start + 1; j < lines.length && j < start + 200; j++) {
    const l = lines[j]!.trim();
    if (l.endsWith("$$")) return j;
    if (!l) return -1; // an empty line: not an equation
  }
  return -1;
}

/** What a to-do begins with; one without a text may have lost the space after it. */
const TO_DO = /^\[[ xX]\](?:\s|$)/;

/** A list starting at line `start`, with its nested lists: bullets, numbers or to-dos ("- [ ]", "- [x]"). */
function parseList(lines: string[], start: number, indent: number, o: Opts, depth: number): { node: ProseMirrorNode; next: number } {
  const first = itemOf(lines[start]!)!;
  const ordered = /\d/.test(first[2]!);
  const task = TO_DO.test(first[3]!);
  const items: ProseMirrorNode[] = [];
  let i = start;
  while (i < lines.length && !spent(o)) {
    const line = lines[i]!;
    const m = itemOf(line);
    if (!m || m[1]!.length !== indent || /\d/.test(m[2]!) !== ordered) break;
    let body = m[3]!;
    const checked = task ? /^\[[xX]\]/.test(body) : false;
    if (task) {
      if (!TO_DO.test(body)) break;
      body = body.slice(4);
    }
    // The item and its paragraph.
    count(o, 2);
    const fence = body.trim().match(FENCE);
    // An item begins with a paragraph, also one that holds nothing but code.
    const content: ProseMirrorNode[] = [paragraph(fence ? "" : body, o)];
    const putCode = (opened: RegExpMatchArray, width: number) => {
      const { node, made, next } = codeFrom(lines, i, opened, { indent, width });
      count(o, made);
      content.push(node);
      i = next;
    };
    if (fence) putCode(fence, line.length - body.length);
    else i++;
    // Lines indented under the item: more text, code, or a nested list.
    while (i < lines.length && !spent(o)) {
      const l = lines[i]!;
      const nested = itemOf(l);
      let code: RegExpMatchArray | null;
      if (nested && nested[1]!.length > indent && depth < MAX_NESTING) {
        const sub = parseList(lines, i, nested[1]!.length, o, depth + 1);
        count(o);
        content.push(sub.node);
        i = sub.next;
      } else if (!l.trim() || (nested && depth < MAX_NESTING) || indentOf(l) <= indent) break;
      else if ((code = l.trim().match(FENCE))) putCode(code, indentOf(l));
      else {
        count(o);
        content.push(paragraph(l, o));
        i++;
      }
    }
    items.push({ type: task ? "taskItem" : "listItem", ...(task ? { attrs: { checked } } : {}), content });
  }
  return {
    node: {
      type: task ? "taskList" : ordered ? "orderedList" : "bulletList",
      ...(ordered ? { attrs: { start: Number.parseInt(first[2]!, 10) || 1, type: null } } : {}),
      content: items,
    },
    next: i,
  };
}

// Blocks and marks of the editor; content sent through the API may only use these.
const NODES: ReadonlySet<string> = new Set(Object.keys(BLOCK_ATTRIBUTES));
const MARKS = new Set(["bold", "italic", "strike", "underline", "code", "link", "textColor", "highlight"]);
// Blocks of plugins: plugin_<plugin id>__<block id>, ids of at most 40 characters (89 in all). The length is checked
// first: on a long name the pattern would take time, "_" being both in the ids and in the separator.
const PLUGIN_NODE_MAX = 100;
const isPluginNode = (type: string) => type.length <= PLUGIN_NODE_MAX && /^plugin_[\w-]+__[\w-]+$/.test(type);
/** Marks whose only attribute is one of the blocks' colors, never a free CSS value. */
const COLOR_MARKS = new Set(["textColor", "highlight"]);
const isOptionColor = (c: unknown) => typeof c === "string" && (OPTION_COLORS as readonly string[]).includes(c);

/** Longest equation kept, as in the editor. */
const MAX_LATEX = 10_000;

export class ContentError extends Error {}
class TooManyNodes extends Error {}

/**
 * Checks ProseMirror JSON sent through the API: known blocks and marks only, each where the editor can have it, safe addresses, at
 * most `maxNodes` nodes. Dates keep a reminder only when it is the sender's own; others get new ids. The blocks at the root come
 * back one for one, in their order.
 */
export function checkContent(json: unknown, userId: string, maxNodes = 20_000): ProseMirrorNode {
  let count = 0;
  const buttons = new Set<string>();
  const walk = (value: unknown, depth: number, parent = ""): ProseMirrorNode => {
    if (++count > maxNodes || depth > 50) throw new ContentError("too large");
    if (!value || typeof value !== "object") throw new ContentError("not a node");
    const n = value as ProseMirrorNode;
    if (typeof n.type !== "string" || !(NODES.has(n.type) || isPluginNode(n.type)))
      throw new ContentError(`unknown block "${String(n.type).slice(0, PLUGIN_NODE_MAX)}"`);
    if (n.type === "text") {
      if (typeof n.text !== "string" || !n.text) throw new ContentError("empty text");
      // Code has none: the editor would take out the whole block.
      const marks = (Array.isArray(n.marks) && parent !== "codeBlock" ? n.marks : []).filter(
        (m) =>
          MARKS.has(m?.type) &&
          (m.type !== "link" || SAFE_URL.test(String(m.attrs?.href ?? ""))) &&
          (!COLOR_MARKS.has(m.type) || isOptionColor(m.attrs?.color)),
      );
      const copy = (m: (typeof marks)[number]) =>
        COLOR_MARKS.has(m.type) ? { type: m.type, attrs: { color: m.attrs!.color } } : { type: m.type, ...(m.attrs ? { attrs: { ...m.attrs } } : {}) };
      const text = wholeCharacters(n.text);
      return marks.length ? { type: "text", text, marks: marks.map(copy) } : { type: "text", text };
    }
    let attrs = n.attrs && typeof n.attrs === "object" ? { ...n.attrs } : undefined;
    if (attrs) {
      for (const key of ["src", "url", "href"]) if (key in attrs && attrs[key] !== null && !SAFE_URL.test(String(attrs[key]))) attrs[key] = null;
      // A mention sent through the API is the sender's.
      if (n.type === "userMention") attrs = { ...attrs, id: typeof attrs.id === "string" && attrs.id ? attrs.id : randomUUID(), by: userId };
      // An equation is its LaTeX, as text: never longer than the editor draws.
      if (n.type === "mathInline" || n.type === "mathBlock") attrs = { latex: typeof attrs.latex === "string" ? attrs.latex.slice(0, MAX_LATEX) : "" };
      if (n.type === "image") attrs = { ...attrs, ...imageLayout(attrs) };
      // Only which block it is: what it shows is asked for by whoever reads the page.
      if (n.type === "blockMention") {
        const id = (value: unknown) => (typeof value === "string" && /^[\w-]{1,100}$/.test(value) ? value : null);
        attrs = { target: id(attrs.target), pageId: id(attrs.pageId) };
      }
      if (n.type === "dateMention") {
        attrs.id = randomUUID();
        if (attrs.remindUser !== userId) attrs = { ...attrs, reminder: null, remindAt: null, remindUser: null };
      }
    }
    if (n.type === "buttonBlock") {
      // The server finds a button by its id, and the first one that has it.
      const own = typeof attrs?.id === "string" && attrs.id && !buttons.has(attrs.id) ? attrs.id : randomUUID();
      buttons.add(own);
      attrs = { ...attrs, id: own };
    }
    // Said, not left out: whoever writes a text there would lose it.
    if (n.content !== undefined && n.content !== null && !Array.isArray(n.content)) throw new ContentError(`the content of "${n.type}" has to be a list`);
    const content = n.content?.map((c) => walk(c, depth + 1, n.type));
    const fault = placeFault(n.type, content?.map((c) => c.type) ?? []);
    if (fault) throw new ContentError(fault);
    return { type: n.type, ...(attrs ? { attrs } : {}), ...(content?.length ? { content } : {}) };
  };
  const doc = walk(json, 0);
  if (doc.type !== "doc") throw new ContentError("the content must be a doc");
  return doc;
}

/** At most this many names of a kind of block are told that its blocks don't have. */
const UNKNOWN_TOLD = 10;

/**
 * The attributes in a content (one that checkContent took) that their blocks don't have, so that nobody ever sees anything of them:
 * once for each kind of block, with what it does have. What the blocks of plugins have isn't known here.
 */
export function unknownAttributes(content: unknown): { block: string; unknown: string[]; known: readonly string[] }[] {
  const found = new Map<string, Set<string>>();
  const walk = ({ type, attrs, content: inside }: ProseMirrorNode) => {
    if (attrs && typeof attrs === "object" && NODES.has(type))
      for (const name of Object.keys(attrs))
        if (!BLOCK_ATTRIBUTES[type]!.includes(name) && !KEPT_ON_BLOCKS.includes(name)) found.set(type, (found.get(type) ?? new Set()).add(name));
    inside?.forEach(walk);
  };
  walk(content as ProseMirrorNode);
  return [...found].map(([block, names]) => ({ block, unknown: [...names].slice(0, UNKNOWN_TOLD), known: BLOCK_ATTRIBUTES[block]! }));
}

/** The editor's JSON as it was sent in a request, checked; refused with what is wrong with it. */
export function readSentContent(content: unknown, userId: string): ProseMirrorNode {
  try {
    return checkContent(content, userId);
  } catch (e) {
    throw new HttpError(400, "bad_content", t("error.badContent", { reason: (e as Error).message }));
  }
}

/** Lines of text: they may be empty. Any other block that holds something isn't one the editor takes when it holds nothing. */
const MAY_BE_EMPTY = new Set(["doc", "paragraph", "heading", "codeBlock", "detailsSummary"]);

/** The beginning of a content, with at most `maxNodes` nodes: the content itself when it has no more. */
export function firstNodes(doc: ProseMirrorNode, maxNodes: number): ProseMirrorNode {
  let left = maxNodes;
  const cut = (node: ProseMirrorNode): ProseMirrorNode | null => {
    if (left-- <= 0) return null;
    if (!node.content?.length) return node;
    const content: ProseMirrorNode[] = [];
    let whole = true;
    for (const child of node.content) {
      const kept = cut(child);
      whole &&= kept === child;
      if (kept) content.push(kept);
      if (!whole) break;
    }
    if (whole) return node;
    if (!MAY_BE_EMPTY.has(node.type) && content.length < (node.type === "details" || node.type === "columns" ? 2 : 1)) return null;
    return { ...node, content };
  };
  return cut(doc) ?? { type: "doc", content: [] };
}

/**
 * Front matter of a Markdown file ("---" lines at the top, in YAML): simple values, quoted strings, [lists] and "- item"
 * lists, which is what other tools write there. Anything else is kept as text.
 */
export function splitFrontMatter(markdown: string): { data: Record<string, string | string[]>; body: string } {
  const src = markdown.replace(/^﻿/, "");
  const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(src);
  if (!m) return { data: {}, body: src };
  const data: Record<string, string | string[]> = {};
  const unquote = (v: string) => {
    const s = v.trim();
    if (/^"(?:[^"\\]|\\.)*"$/.test(s)) {
      try {
        return JSON.parse(s) as string;
      } catch {
        return s.slice(1, -1);
      }
    }
    if (/^'.*'$/.test(s)) return s.slice(1, -1).replace(/''/g, "'");
    return s;
  };
  /** The list whose items the next lines may hold. */
  let list: string[] | null = null;
  for (const line of m[1]!.split(/\r?\n/)) {
    const item = /^\s+-\s+([\s\S]*)$/.exec(line) ?? (list ? /^-\s+([\s\S]*)$/.exec(line) : null);
    if (item && list) {
      list.push(unquote(item[1]!));
      continue;
    }
    // The spaces before the ":" go with the key, and are taken off it below: looking for them apart takes the square of them.
    const kv = /^("(?:[^"\\]|\\.)*"\s*|[^:#\s][^:]*):(?:\s+([\s\S]*))?$/.exec(line);
    if (!kv) continue;
    const key = unquote(kv[1]!);
    const written = kv[2] ?? "";
    const comment = written.search(/\s#/);
    const value = (comment < 0 ? written : written.slice(0, comment)).trim();
    list = null;
    if (!value) {
      data[key] = list = [];
    } else if (/^\[.*\]$/.test(value)) {
      data[key] = value
        .slice(1, -1)
        .split(",")
        .map(unquote)
        .filter(Boolean);
    } else data[key] = unquote(value);
  }
  return { data, body: src.slice(m[0].length) };
}
