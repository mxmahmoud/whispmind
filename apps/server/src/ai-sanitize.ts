import type { ProseMirrorNode } from "./collab.js";
import { ADDRESS_END, BEFORE_TITLE, readSentMarkdown } from "./markdown-in.js";

/**
 * Text a model wrote, made safe to keep in the workspace: an answer kept for a page, a suggested change (when it is
 * made and again when it is applied), the ai.* values of an automation and the rows it adds. A page, a row or a web
 * page the model read may have told it what to write, so nothing in the result may reach another server by itself,
 * nor lead the reader there:
 *
 * - Images are removed and their alternative text stays: an image is loaded as soon as the text is shown, and its
 *   address could carry what the model read ("![](https://example.com/?q=…)").
 * - A link stays a link only when its address is one the run gathered (a search result it was given, a page it read)
 *   or a page of this workspace it retrieved. Any other link becomes its text.
 * - A url cell takes only a gathered address.
 * - HTML that could load or open something (<img>, <a href>, a style, a script) is removed. No reader of the app draws
 *   HTML, but the text may leave the app (a webhook, an export), so tags are read as a browser reads them, also after
 *   a backslash, and a tag that the text ends in gets a space after its "<" (text put after it can't finish it).
 * - In document blocks: images, embeds and plugin blocks become their text, and any other attribute that holds an
 *   address is removed.
 *
 * Several readers take the text as Markdown (the server's for pages, the app's for the chat, others outside), and they
 * don't agree on every corner. So after the link and image syntax has been rewritten, the result is checked again
 * without trusting one reading: every "](" that some reader could open a link with must lead to an address that may
 * stay, or it is escaped, and no "![" is left unescaped before a kept link in its paragraph. Code is not spared:
 * what one reader takes for code another may not. At the end the text is read as a page will read it (leadsTo): a routine
 * writes it there without anybody looking, so should a link elsewhere be left after all, every link becomes plain text.
 *
 * Left as written:
 * - an address written as plain text: no reader of the app loads it, and the chat opens one only after a question
 *   that shows the whole address;
 * - a link whose address has no scheme and doesn't start with "/" or "\": it can only lead to the reader's own site,
 *   and code such as `handlers[name](event)` keeps its form.
 */

/** The addresses one run gathered: the only ones its text may link to. */
export interface SanitizeScope {
  /** Web addresses (http or https) the run gathered: the search results it was given, the pages it read, the row's link. */
  sources?: Iterable<string>;
  /** Ids of the pages of this workspace the run retrieved: links to them stay. */
  pages?: Iterable<string>;
  /** This server's address (config.appUrl), so that the full address of a retrieved page counts as a link to it. */
  origin?: string | null;
}

/** What was taken out so far, for a notice. */
export interface SanitizeCounts {
  images: number;
  /** Links turned into text (and link definitions removed). */
  links: number;
  /** Other HTML tags removed. */
  html: number;
  /** url cells refused. */
  urls: number;
}

export interface AiSanitizer {
  /** Text a model wrote, Markdown or plain (an answer, a title, a text cell, an ai.* value), made safe. */
  text(value: unknown): string;
  /** A url cell: the address when it is one the run gathered, else null. */
  url(value: unknown): string | null;
  /** A cell value by the type of its column: url cells by the rule above, every text in the others by text(). */
  cell(type: string, value: unknown): unknown;
  /**
   * ProseMirror nodes (blocks of a document): no image, other embed or plugin block (each becomes its text), links only
   * to allowed addresses, no other attribute or mark that holds an address.
   */
  nodes(nodes: unknown): ProseMirrorNode[];
  /** Every text of a JSON value (the arguments of a suggested change), at any depth. url cells need cell(). */
  value(value: unknown): unknown;
  /** Whether a link to this address may stay. */
  allows(address: string): boolean;
  /** A copy of the counts of what was taken out. */
  readonly removed: SanitizeCounts;
}

/** The longest address kept as a link (and read whole when looking for one). */
const MAX_ADDRESS = 2048;
/** The longest title of a link read. */
const MAX_TITLE = 1024;
/** How deep parentheses of an address are followed (CommonMark readers stop at 32). */
const MAX_PARENS = 32;
/**
 * How many times the text is read and rewritten at most: removing a link can join the text around it into a new one.
 * A text still changing after that has all its link syntax escaped.
 */
const MAX_PASSES = 4;
/** Labels inside labels read at most; deeper ones lose their brackets. */
const MAX_DEPTH = 4;
/** The longest HTML tag read; a longer one gets a space after its "<". */
const MAX_TAG = 4096;
const MAX_NODE_DEPTH = 60;
const MAX_VALUE_DEPTH = 20;

const isSpace = (c: string | undefined) => c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f" || c === "\v";

/** Characters of an address that a Markdown reader could take for syntax: written percent-encoded in a link. */
const MARKDOWN_SENSITIVE = /[()[\]<>`"'|\\]/g;
/** Characters that no address that may stay as a link holds as written (neither an allowed one nor an inert one). */
const NEVER_IN_ADDRESS = new Set(["(", ")", "[", "]", "<", ">", "\\"]);
const encodeAddress = (href: string) => href.replace(MARKDOWN_SENSITIVE, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);

/** What may not be in an address at all: spaces, control characters, a backslash (read as "/" by browsers). */
const UNSAFE_CHARS = /[\s\\\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

/** An http or https address, normalised (no user name or password), or null. */
function webHref(raw: string): string | null {
  const v = raw.trim();
  if (!v || v.length > MAX_ADDRESS || UNSAFE_CHARS.test(v) || !/^https?:\/\/[^/?#]/i.test(v)) return null;
  let url: URL;
  try {
    url = new URL(v);
  } catch {
    return null;
  }
  if ((url.protocol !== "http:" && url.protocol !== "https:") || !url.hostname || url.username || url.password) return null;
  return url.href;
}

/** The origin of the server's own address, or null. */
function originOf(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

/** A page of this server: "/page/<id>", with an anchor at most. */
const PAGE_PATH = /^\/page\/([A-Za-z0-9_-]{1,64})(#[A-Za-z0-9_-]{1,128})?$/;

/**
 * An address with no scheme that doesn't start with "/" or "\" ("x", "notes.md", "#top", '"key"'): it can only lead to
 * a page of the reader's own site, so a link to it is left as written. No ":" (a scheme), no "&" (an entity such as
 * "&#47;" could write "//"), no space, control character, parenthesis, bracket, angle bracket or backslash.
 */
const INERT = /^(?![/\\])[^\s\u0000-\u001f\u007f()<>[\]\\&:]{0,200}$/;

/** A link's address with Markdown's backslash escapes read ("a\_b" is "a_b"). */
const unescapeMarkdown = (s: string) => s.replace(/\\([!-/:-@[-`{-~])/g, "$1");

/** Numbers cited as a source: [2], [1, 3]. A link on one becomes the citation again, not the bare number. */
const CITATION = /^\d{1,3}(?:\s*,\s*\d{1,3})*$/;

/** Where each "[" closes, found in one pass (backslash escapes are skipped). */
function brackets(s: string): Map<number, number> {
  const out = new Map<number, number>();
  const open: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\") i++;
    else if (c === "[") open.push(i);
    else if (c === "]") {
      const from = open.pop();
      if (from !== undefined) out.set(from, i);
    }
  }
  return out;
}

/** Spaces and tabs, then at most one line break and the spaces after it, with the marks of a quote its line is in, from `k`. */
function skipBlank(s: string, k: number): number {
  while (s[k] === " " || s[k] === "\t") k++;
  if (s[k] === "\r" && s[k + 1] === "\n") k += 2;
  else if (s[k] === "\n" || s[k] === "\r") k++;
  else return k;
  while (s[k] === " " || s[k] === "\t" || s[k] === ">") k++;
  return k;
}

/** Markers of quotes and lists in front of a link definition ("> ", "- ", "1. "). */
const CONTAINER_PREFIX = /^(?:[ \t]*(?:>|(?:[-*+]|\d{1,9}[.)])(?=[ \t])))*[ \t]*$/;

/** Whether the "[" at `open` starts its line, but for markers of quotes and lists. */
function atLineStart(s: string, open: number): boolean {
  let j = open - 1;
  while (j >= 0 && s[j] !== "\n") {
    if (open - j > 200) return false;
    j--;
  }
  return CONTAINER_PREFIX.test(s.slice(j + 1, open));
}

/**
 * A link definition ("[label]: address", with an optional title) whose label is between `open` and `close`: its
 * address and where it ends; null when it is not one. Neither the address nor the title has a length limit here, as in
 * CommonMark: a definition must not be kept because it is long. Each is read to the end of its line (a title to its
 * closing mark, which can't be past a blank line), so the text is still read about once.
 */
function definition(s: string, open: number, close: number): { dest: string; end: number } | null {
  if (close - open > 1000 || !s.slice(open + 1, close).trim()) return null;
  let k = skipBlank(s, close + 2);
  let dest: string;
  if (s[k] === "<") {
    let e = k + 1;
    while (e < s.length && s[e] !== ">" && s[e] !== "<" && s[e] !== "\n") e += s[e] === "\\" && s[e + 1] !== "\n" ? 2 : 1;
    if (s[e] !== ">") return null;
    dest = s.slice(k + 1, e);
    k = e + 1;
  } else {
    const start = k;
    while (k < s.length && !isSpace(s[k])) k++;
    if (k === start) return null;
    dest = s.slice(start, k);
  }
  let j = k;
  while (s[j] === " " || s[j] === "\t") j++;
  if (j >= s.length || s[j] === "\n" || s[j] === "\r") return { dest: unescapeMarkdown(dest), end: k };
  const quote = s[j];
  if (j > k && (quote === '"' || quote === "'" || quote === "(")) {
    const closer = quote === "(" ? ")" : quote;
    let e = j + 1;
    while (e < s.length && s[e] !== closer) {
      if ((quote === "(" && s[e] === "(") || (s[e] === "\n" && /^\r?\n[ \t]*\r?\n/.test(s.slice(e, e + 64)))) return null;
      e += s[e] === "\\" ? 2 : 1;
    }
    if (s[e] === closer) {
      let t = e + 1;
      while (s[t] === " " || s[t] === "\t") t++;
      if (t >= s.length || s[t] === "\n" || s[t] === "\r") return { dest: unescapeMarkdown(dest), end: e + 1 };
    }
  }
  return null;
}

/** The label of a link definition as it is matched: spaces folded, case ignored. */
const normLabel = (label: string) => label.trim().replace(/\s+/g, " ").toLowerCase();

type Reading = { dest: string; written: string; end: number } | "none" | "long";

/**
 * "(address "title")" at `at` (the "("), read as CommonMark and the app's chat read it: the address (escapes read),
 * the text between the parentheses as written, and the position after ")". "none" when it is not a link there, "long"
 * when it is too long to tell.
 */
function inlineDestination(s: string, at: number): Reading {
  let k = skipBlank(s, at + 1);
  const start = k;
  let dest: string;
  if (s[k] === "<") {
    let e = k + 1;
    while (e < s.length && s[e] !== ">" && s[e] !== "\n" && s[e] !== "<") {
      if (e - k > MAX_ADDRESS) return "long";
      e += s[e] === "\\" && s[e + 1] !== "\n" ? 2 : 1;
    }
    if (s[e] !== ">") return "none";
    dest = s.slice(k + 1, e);
    k = e + 1;
  } else {
    let depth = 0;
    while (k < s.length && !isSpace(s[k])) {
      if (k - start > MAX_ADDRESS) return "long";
      const c = s[k];
      if (c === "\\" && k + 1 < s.length && !isSpace(s[k + 1])) {
        k += 2;
        continue;
      }
      if (c === "(") {
        if (++depth > MAX_PARENS) return "long";
      } else if (c === ")") {
        if (!depth) break;
        depth--;
      }
      k++;
    }
    if (depth) return "none";
    dest = s.slice(start, k);
  }
  const afterDest = k;
  k = skipBlank(s, k);
  const quote = s[k];
  if (k > afterDest && (quote === '"' || quote === "'" || quote === "(")) {
    const closer = quote === "(" ? ")" : quote;
    let e = k + 1;
    while (e < s.length && s[e] !== closer) {
      if (e - k > MAX_TITLE) return "long";
      // A title in parentheses holds none unescaped.
      if (quote === "(" && s[e] === "(") return "none";
      e += s[e] === "\\" ? 2 : 1;
    }
    if (s[e] !== closer) return "none";
    k = skipBlank(s, e + 1);
  }
  if (s[k] !== ")") return "none";
  return { dest: unescapeMarkdown(dest), written: s.slice(at + 1, k), end: k + 1 };
}

/**
 * Tags that are removed even without attributes (a style can load an address, a script can do anything), and closing
 * tags that are removed with them (an <a href> loses its opening tag: its closing one goes too).
 */
const ALWAYS_REMOVED = new Set(["script", "style"]);
const CLOSING_REMOVED = new Set([
  "a", "script", "style", "iframe", "frame", "frameset", "object", "embed", "applet", "video", "audio", "picture", "svg", "form", "button",
  "select", "textarea", "noscript", "template", "map", "math",
]);
/** Attributes that load or open nothing; a tag with any other is removed. */
const SAFE_ATTRIBUTES = new Set([
  "class", "id", "title", "lang", "dir", "align", "valign", "colspan", "rowspan", "span", "width", "height", "open", "role", "start",
  "reversed", "type", "border", "cellpadding", "cellspacing", "scope", "headers", "abbr", "datetime", "value", "checked", "disabled",
  "alt", "translate", "hidden",
]);
/**
 * The name of an element a browser knows. A tag with another name ("Map<string, number>" has "string,") is an element
 * no browser knows: only the attributes that work on every element (a style, an event handler, a link in MathML) can
 * load or open something there, so code like that keeps its "<".
 */
const ELEMENT_NAME = /^[a-z][a-z0-9-]*$/;
const RISKY_ON_ANY_ELEMENT = /^(?:style$|on)|href$/;
/** Characters of a tag read at most per character of the text, so that a text of tags inside tags is read in linear time. */
const TAG_BUDGET = 8;

/** <scheme:…> (CommonMark's autolink, also with what the chat's reader accepts in it) and <name@host>. */
const AUTOLINK = /<([A-Za-z][A-Za-z0-9+.-]{1,31}:[^>\n]{0,2048})>/y;
const EMAIL_LINK = /<([A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*)>/y;

/** A tag, or what stops it from being read: "none" (not a tag), "long" (longer than allowed), "open" (the text ends in it). */
type HtmlTag = { closing: boolean; name: string; attributes: string[]; alt: string | null; end: number } | "none" | "long" | "open";

const isHtmlSpace = (c: string | undefined) => c === " " || c === "\t" || c === "\n" || c === "\f" || c === "\r";
const startsTag = (s: string, at: number) => /[A-Za-z]/.test(s[s[at + 1] === "/" ? at + 2 : at + 1] ?? "");

/**
 * An HTML tag at `at` (the "<"), read as a browser reads it when it is given the text as HTML: <name attributes>,
 * </name>, <name/>. The name runs to a space, "/" or ">"; an attribute's name runs to a space, "/", ">" or "=", and its
 * value is quoted only when a quote comes right after the "=". A quote or a "<" anywhere else is part of a name or a
 * value, as in a browser: `<img alt=x"y src=…>` and `<img src=… <b>` are images. Reads `limit` characters at most.
 */
function htmlTag(s: string, at: number, limit: number): HtmlTag {
  let k = at + 1;
  const closing = s[k] === "/";
  if (closing) k++;
  if (!/[A-Za-z]/.test(s[k] ?? "")) return "none";
  const end = Math.min(s.length, at + limit);
  const stopped = (): HtmlTag => (end === s.length ? "open" : "long");
  const nameStart = k;
  while (k < end && !isHtmlSpace(s[k]) && s[k] !== "/" && s[k] !== ">") k++;
  if (k >= end) return stopped();
  const name = s.slice(nameStart, k).toLowerCase();
  const attributes: string[] = [];
  let alt: string | null = null;
  for (;;) {
    while (k < end && (isHtmlSpace(s[k]) || s[k] === "/")) k++;
    if (k >= end) return stopped();
    if (s[k] === ">") return { closing, name, attributes, alt, end: k + 1 };
    // The first character belongs to the name whatever it is, "=" too.
    const from = k++;
    while (k < end && !isHtmlSpace(s[k]) && s[k] !== "/" && s[k] !== ">" && s[k] !== "=") k++;
    const attribute = s.slice(from, k).toLowerCase();
    while (k < end && isHtmlSpace(s[k])) k++;
    if (k >= end) return stopped();
    let value = "";
    if (s[k] === "=") {
      k++;
      while (k < end && isHtmlSpace(s[k])) k++;
      if (k >= end) return stopped();
      const quote = s[k];
      if (quote === '"' || quote === "'") {
        const valueStart = ++k;
        while (k < end && s[k] !== quote) k++;
        if (k >= end) return stopped();
        value = s.slice(valueStart, k++);
      } else {
        const valueStart = k;
        while (k < end && !isHtmlSpace(s[k]) && s[k] !== ">") k++;
        value = s.slice(valueStart, k);
      }
    }
    // A browser keeps the first of two attributes of the same name.
    if (attribute === "alt" && alt === null) alt = value;
    attributes.push(attribute);
  }
}

/** Whether the text ends inside an HTML tag: what is put after it would be a part of that tag. */
export function endsInTag(text: string): boolean {
  for (let at = text.indexOf("<"); at >= 0; ) {
    const tag = htmlTag(text, at, MAX_TAG);
    if (tag === "open" || tag === "long") return true;
    at = text.indexOf("<", tag === "none" ? at + 1 : tag.end);
  }
  return false;
}

/**
 * The addresses that a page leads to (`links`) and those it loads (`images`) once this Markdown is put into it. It is read
 * as it is then (parseSentMarkdown).
 */
export function leadsTo(markdown: string): { links: Set<string>; images: Set<string> } {
  const found = { links: new Set<string>(), images: new Set<string>() };
  // Without these two signs there is neither, as in most texts.
  if (!markdown.includes("](")) return found;
  const visit = (node: ProseMirrorNode) => {
    if (node.type === "image") found.images.add(String(node.attrs?.src));
    for (const mark of node.marks ?? []) if (mark.type === "link") found.links.add(String(mark.attrs?.href));
    node.content?.forEach(visit);
  };
  visit(readSentMarkdown(markdown));
  return found;
}

/** Whether a tag could load or open an address, or run something. */
function riskyTag(name: string, attributes: string[]): boolean {
  if (!ELEMENT_NAME.test(name)) return attributes.some((a) => RISKY_ON_ANY_ELEMENT.test(a));
  return ALWAYS_REMOVED.has(name) || attributes.some((a) => !SAFE_ATTRIBUTES.has(a) && !a.startsWith("aria-"));
}

/** Brackets in a link's label written escaped, so that the label can't end early or open another link. */
function escapeBrackets(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === "\\") {
      out += i + 1 < text.length ? c + text[++i] : "\\\\";
    } else out += c === "[" || c === "]" ? `\\${c}` : c;
  }
  return out;
}

/** Blocks whose children are text: an image found there becomes text, elsewhere a paragraph. */
const INLINE_PARENTS = new Set(["paragraph", "heading", "detailsSummary", "codeBlock"]);
/** Blocks that show or open an address of their own. */
const EMBEDS = new Set(["image", "imageCarousel", "video", "audio", "fileAttachment", "buttonBlock"]);
const ADDRESS_ATTRIBUTES = ["src", "url", "href", "poster", "srcset"];
const LABEL_ATTRIBUTES = ["alt", "name", "title", "label", "caption"];
/**
 * A plugin's block ("plugin_<plugin>__<block>"). It keeps its settings as JSON in attrs.data, and the plugin's code in
 * the browser draws whatever they name: a frame or a picture from an address (the embed plugin does). So it is never
 * kept, whatever its data holds.
 */
const isPluginBlock = (type: string) => type.startsWith("plugin_");
/** What starts an address a block could load or open: a scheme with "//", "//" (or "\\"), or a scheme without "//". */
const ADDRESS_LIKE = /^(?:[a-z][a-z0-9+.-]*:[\\/]{2}|[\\/]{2}|(?:https?|ftp|wss?|file|data|blob|filesystem|javascript|vbscript|mailto|tel|sms):)/i;
/** How deep a block's attributes are looked into (a deeper value counts as holding an address). */
const MAX_ATTRIBUTE_DEPTH = 8;

/**
 * Whether a value of a block's attributes holds an address, at any depth, also as JSON in a string. A browser drops
 * tabs and line breaks from an address and spaces and control characters around it, so they are dropped here too.
 */
function holdsAddress(value: unknown, depth = 0): boolean {
  if (typeof value === "string") {
    const v = value.replace(/[\t\n\r]/g, "").replace(/^[\u0000-\u0020]+/, "");
    if (ADDRESS_LIKE.test(v)) return true;
    if (v.startsWith("{") || v.startsWith("[")) {
      if (depth >= MAX_ATTRIBUTE_DEPTH) return true;
      try {
        return holdsAddress(JSON.parse(v), depth + 1);
      } catch {
        return false;
      }
    }
    return false;
  }
  if (!value || typeof value !== "object") return false;
  if (depth >= MAX_ATTRIBUTE_DEPTH) return true;
  for (const v of Array.isArray(value) ? value : Object.values(value)) if (holdsAddress(v, depth + 1)) return true;
  return false;
}

/** A plugin block's data (JSON in a string, or already read): an object, or an empty one. */
function pluginData(data: unknown): Record<string, unknown> {
  let value = data;
  if (typeof data === "string") {
    try {
      value = JSON.parse(data);
    } catch {
      return {};
    }
  }
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** The text that stands for a removed block: the first of its label attributes that has some. */
const labelOf = (attrs: Record<string, unknown>) =>
  LABEL_ATTRIBUTES.map((key) => attrs[key]).find((v): v is string => typeof v === "string" && v.trim() !== "")?.trim() ?? "";

interface Context {
  s: string;
  pairs: Map<number, number>;
  /** Link definitions, the first of each label: label → address. */
  defs: Map<string, string>;
  depth: number;
  /** Inside an image's text or a kept link's label: every link becomes text. */
  flat: boolean;
  /** The first ">" from the last tag read on (Infinity: none left), so that the text is searched for one only once. */
  gt: number;
  /** Characters of tags that may still be read (TAG_BUDGET). */
  budget: number;
}

type Found = { text: string; end: number } | null;

class Sanitizer implements AiSanitizer {
  /** The gathered addresses, as a link writes them → as they were normalised. */
  private readonly sources = new Map<string, string>();
  private readonly pages: Set<string>;
  private readonly origin: string | null;
  private readonly counts: SanitizeCounts = { images: 0, links: 0, html: 0, urls: 0 };

  constructor(scope: SanitizeScope) {
    for (const raw of scope.sources ?? []) {
      const href = typeof raw === "string" ? webHref(raw) : null;
      if (href) this.sources.set(encodeAddress(href), href);
    }
    this.pages = new Set([...(scope.pages ?? [])].filter((id): id is string => typeof id === "string" && id.length > 0));
    this.origin = originOf(scope.origin);
  }

  get removed(): SanitizeCounts {
    return { ...this.counts };
  }

  allows(address: string): boolean {
    return typeof address === "string" && this.linkTo(address) !== null;
  }

  /** The address a link keeps, written so that every reader reads it whole; null when it may not stay a link. */
  private linkTo(raw: string): string | null {
    const href = webHref(raw);
    if (href) {
      const key = encodeAddress(href);
      if (this.sources.has(key)) return key;
    }
    let path = raw.trim();
    let base = "";
    if (this.origin && path.toLowerCase().startsWith(`${this.origin.toLowerCase()}/`)) {
      base = this.origin;
      path = path.slice(this.origin.length);
    }
    const page = PAGE_PATH.exec(path);
    return page && this.pages.has(page[1]!) ? base + path : null;
  }

  text(value: unknown): string {
    let s = typeof value === "string" ? value : value === null || value === undefined ? "" : String(value);
    for (let pass = 0; pass < MAX_PASSES; pass++) {
      // What settle() escapes is read again as well: an escaped "(" changes how the parentheses around it pair, and
      // can close a link or an image that was left open.
      const next = this.settle(this.rewrite(s, 0, false));
      if (next === s) return this.leadsElsewhere(s) ? this.inert(s) : s;
      s = next;
    }
    return this.inert(s);
  }

  /** The last line of defence: whether a page made of the text would load an image, or link to an address that may not stay. */
  private leadsElsewhere(s: string): boolean {
    const { links, images } = leadsTo(s);
    const elsewhere = images.size + [...links].filter((href) => !this.allows(href)).length;
    this.counts.links += elsewhere;
    return elsewhere > 0;
  }

  /**
   * For a text that is still changing after the last pass (made to keep forming new syntax), or that would still lead
   * elsewhere: "<" is removed before a letter or "/", and every bracket and parenthesis not escaped yet is escaped, so that
   * no reader finds a tag, an autolink, a link, a link definition or an image in it.
   */
  private inert(s: string): string {
    let out = "";
    for (let i = 0; i < s.length; i++) {
      const c = s[i]!;
      // (A "<" after a backslash is still one for a browser.)
      if (c === "\\" && s[i + 1] !== "<") {
        out += s.slice(i, i + 2);
        i++;
      } else if (c === "<" && /[A-Za-z/]/.test(s[i + 1] ?? "")) this.counts.html++;
      else out += c === "[" || c === "]" || c === "(" || c === ")" ? `\\${c}` : c;
    }
    return out;
  }

  /** One rewrite of the text: images, links, link definitions and HTML. */
  private rewrite(s: string, depth: number, flat: boolean): string {
    if (depth > MAX_DEPTH) return s.replace(/[[\]<>]/g, "");
    const pairs = brackets(s);
    const defs = new Map<string, string>();
    /** Where each removed definition starts → where it ends; definitions of addresses that may stay aren't counted. */
    const skip = new Map<number, { end: number; counted: boolean }>();
    /** Where kept definitions (of addresses of the reader's own site) start → where their label closes. */
    const kept = new Map<number, number>();
    const candidates = [...pairs].filter(([, close]) => s[close + 1] === ":").sort((a, b) => a[0] - b[0]);
    for (const [open, close] of candidates) {
      if (!atLineStart(s, open)) continue;
      const def = definition(s, open, close);
      if (!def) continue;
      // The first definition of a label is the one used, as in CommonMark.
      const label = normLabel(s.slice(open + 1, close));
      if (!defs.has(label)) defs.set(label, def.dest);
      if (INERT.test(def.dest)) kept.set(open, close);
      else skip.set(open, { end: def.end, counted: this.linkTo(def.dest) === null });
    }
    const ctx: Context = { s, pairs, defs, depth, flat, gt: -1, budget: TAG_BUDGET * s.length + MAX_TAG };
    let out = "";
    let i = 0;
    while (i < s.length) {
      const c = s[i]!;
      if (c === "\\" && i + 1 < s.length) {
        // A backslash hides a "<" from Markdown readers, not from a browser given the text as HTML: the tag after it is
        // read as well, and goes with its backslash when it is removed.
        const tag = s[i + 1] === "<" ? this.tag(ctx, i + 1) : null;
        if (tag) {
          out += tag.text;
          i = tag.end;
          continue;
        }
        out += s.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (c === "[") {
        const def = skip.get(i);
        if (def) {
          if (def.counted) this.counts.links++;
          i = def.end;
          continue;
        }
        const close = kept.get(i);
        if (close !== undefined) {
          // A kept definition's label is not a link to itself.
          out += `[${this.rewrite(s.slice(i + 1, close), depth + 1, flat)}]`;
          i = close + 1;
          continue;
        }
      }
      const found = c === "!" && s[i + 1] === "[" ? this.bracketed(ctx, i + 1, true) : c === "[" ? this.bracketed(ctx, i, false) : c === "<" ? this.angled(ctx, i) : null;
      if (found) {
        out += found.text;
        i = found.end;
      } else {
        out += c;
        i++;
      }
    }
    return out;
  }

  /** A link or an image whose label opens at `open`: inline, by reference to a definition, or a shortcut to one. */
  private bracketed(ctx: Context, open: number, image: boolean): Found {
    const { s, pairs, defs, depth, flat } = ctx;
    const close = pairs.get(open);
    if (close === undefined) return null;
    let dest: string;
    let written: string | null = null;
    let end: number;
    if (s[close + 1] === "(") {
      const read = inlineDestination(s, close + 1);
      if (typeof read === "string") return null;
      ({ dest, written, end } = read);
    } else {
      // A reference to a definition (most texts have none). A label is at most 999 characters long.
      if (!defs.size || close - open > 1000) return null;
      let ref = s.slice(open + 1, close);
      end = close + 1;
      if (s[close + 1] === "[") {
        const refClose = pairs.get(close + 1);
        if (refClose !== undefined && refClose - close <= 1000) {
          const named = s.slice(close + 2, refClose);
          if (named.trim()) ref = named;
          end = refClose + 1;
        }
      }
      const defined = defs.get(normLabel(ref));
      // A reference to a kept definition stays as written.
      if (defined === undefined || INERT.test(defined)) return null;
      dest = defined;
    }
    // Read only once the brackets are known to be a link or an image: a text of nested brackets is not read again
    // for each of them.
    const label = s.slice(open + 1, close);
    if (image) {
      this.counts.images++;
      return { text: this.rewrite(label, depth + 1, true), end };
    }
    if (!flat) {
      const to = this.linkTo(dest);
      if (to) return { text: `[${escapeBrackets(this.rewrite(label, depth + 1, true).trim()) || to}](${to})`, end };
      // An address of the reader's own site: as it was written, title and all (code such as fn[0]("a", "b") stays),
      // but for what the title holds that is removed anywhere else (a tag in it is a tag for a browser).
      if (written !== null && INERT.test(dest))
        return { text: `[${this.rewrite(label, depth + 1, true)}](${this.rewrite(written, depth + 1, true)})`, end };
    }
    this.counts.links++;
    return { text: CITATION.test(label) ? `[${label}]` : this.rewrite(label, depth + 1, flat), end };
  }

  /** What starts with "<": an autolink, or an HTML tag that could load or open something. */
  private angled(ctx: Context, at: number): Found {
    const { s, flat } = ctx;
    AUTOLINK.lastIndex = at;
    const auto = AUTOLINK.exec(s);
    if (auto) {
      const end = at + auto[0].length;
      const to = flat ? null : this.linkTo(auto[1]!);
      if (to) return { text: `[${to}](${to})`, end };
      this.counts.links++;
      return { text: auto[1]!, end };
    }
    EMAIL_LINK.lastIndex = at;
    const email = EMAIL_LINK.exec(s);
    if (email) {
      this.counts.links++;
      return { text: email[1]!, end: at + email[0].length };
    }
    return this.tag(ctx, at);
  }

  /**
   * An HTML tag at `at` (the "<") that could load or open something: removed (an image leaves its text). A tag that
   * the text ends in, or one too long to read, gets a space after its "<": no browser reads a tag there then, whatever
   * text the result is put before.
   */
  private tag(ctx: Context, at: number): Found {
    const tag = this.readTag(ctx, at);
    if (tag === "none") return null;
    if (tag === "long" || tag === "open") {
      if (tag === "long") this.counts.html++;
      return { text: "< ", end: at + 1 };
    }
    if (tag.closing) {
      if (!CLOSING_REMOVED.has(tag.name)) return null;
      this.counts.html++;
      return { text: "", end: tag.end };
    }
    if (!riskyTag(tag.name, tag.attributes)) return null;
    if (tag.name === "img" || tag.name === "image") {
      this.counts.images++;
      return { text: this.rewrite(tag.alt ?? "", ctx.depth + 1, true), end: tag.end };
    }
    this.counts.html++;
    return { text: "", end: tag.end };
  }

  /** htmlTag(), with what has been learned of the text so far: where its next ">" is, and how much may still be read. */
  private readTag(ctx: Context, at: number): HtmlTag {
    const { s } = ctx;
    if (!startsTag(s, at)) return "none";
    if (ctx.gt < at) {
      const gt = s.indexOf(">", at);
      ctx.gt = gt < 0 ? Number.POSITIVE_INFINITY : gt;
    }
    if (ctx.gt === Number.POSITIVE_INFINITY) return "open";
    const limit = Math.min(MAX_TAG, Math.max(0, ctx.budget));
    if (ctx.gt - at > limit) return "long";
    const tag = htmlTag(s, at, limit);
    ctx.budget -= typeof tag === "object" ? tag.end - at : limit;
    return tag;
  }

  /**
   * The last check, which trusts no single reading. Every "](" that some reader could open a link with (the server's
   * reader takes the address up to the first ")", CommonMark and the chat follow parentheses and titles) leads to an
   * address that may stay, or its "(" is escaped. When it leads to one, every "![" before it in the same paragraph has
   * its "!" escaped: a reader that pairs the brackets otherwise (around code, after an escape) could make it an image.
   * Only backslashes are added, which every reader drops: nothing new can form.
   */
  private settle(s: string): string {
    const parens: number[] = [];
    const bangs = new Set<number>();
    /** Unescaped "![" of the current paragraph, not escaped yet. */
    let pending: number[] = [];
    let blankLine = true;
    for (let i = 0; i < s.length; i++) {
      const c = s[i]!;
      if (c === "\\") {
        // "\!" is an escaped "!", "\\" an escaped backslash. A "]" stays visible to "](" below: the server's reader
        // pairs brackets without reading escapes.
        if (s[i + 1] === "!" || s[i + 1] === "\\") i++;
        blankLine = false;
        continue;
      }
      if (c === "\n") {
        if (blankLine) pending = [];
        blankLine = true;
        continue;
      }
      if (c !== " " && c !== "\t" && c !== "\r") blankLine = false;
      if (c === "!" && s[i + 1] === "[") pending.push(i);
      else if (c === "]" && s[i + 1] === "(") {
        const reading = this.readingAt(s, i + 1);
        if (reading === "forbidden") {
          parens.push(i + 1);
          this.counts.links++;
          i++;
        } else if (reading === "link" && pending.length) {
          for (const at of pending) bangs.add(at);
          pending = [];
        }
      }
    }
    if (!parens.length && !bangs.size) return s;
    const marks = [...parens, ...bangs].sort((a, b) => a - b);
    let out = "";
    let from = 0;
    for (const at of marks) {
      out += `${s.slice(from, at)}\\`;
      from = at;
    }
    return out + s.slice(from);
  }

  /**
   * What the readers could read from the "(" at `at`, right after a "]": a link to an address that may not stay
   * ("forbidden"), only links to addresses that may stay ("link"), or no link at all ("none").
   */
  private readingAt(s: string, at: number): "forbidden" | "link" | "none" {
    const dests: string[] = [];
    // The server's reader: an address without white space up to the first ")", or up to a title. One with a character that no
    // address that may stay holds is taken as forbidden at once, without looking for its end (so that long text is read once).
    // Its title is in '"'. The chat's reader and others also take one in "'" or "(", and white space around the address.
    let from = at + 1;
    while (s[from] === " " || s[from] === "\t") from++;
    let k = from;
    while (k < s.length && !ADDRESS_END.test(s[k]!)) {
      if (k - from > MAX_ADDRESS || NEVER_IN_ADDRESS.has(s[k]!)) return "forbidden";
      k++;
    }
    let title = k;
    while (BEFORE_TITLE.test(s[title] ?? "")) title++;
    if (k > from && /["'()]/.test(s[title] ?? "")) dests.push(s.slice(from, k));
    // CommonMark and the chat's reader.
    const read = inlineDestination(s, at);
    if (read === "long") return "forbidden";
    if (read !== "none") dests.push(read.dest);
    for (const dest of dests) if (!INERT.test(dest) && this.linkTo(dest) !== dest) return "forbidden";
    return dests.length ? "link" : "none";
  }

  url(value: unknown): string | null {
    if (typeof value !== "string" || !value.trim()) return null;
    const href = webHref(value);
    const kept = href ? this.sources.get(encodeAddress(href)) : undefined;
    if (kept) return kept;
    this.counts.urls++;
    return null;
  }

  cell(type: string, value: unknown): unknown {
    if (value === null || value === undefined) return null;
    return type === "url" ? this.url(value) : this.value(value);
  }

  value(value: unknown): unknown {
    return this.deep(value, 0);
  }

  private deep(value: unknown, depth: number): unknown {
    if (typeof value === "string") return this.text(value);
    if (!value || typeof value !== "object") return value;
    if (depth >= MAX_VALUE_DEPTH) return null;
    if (Array.isArray(value)) return value.map((v) => this.deep(v, depth + 1));
    return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, this.deep(v, depth + 1)]));
  }

  nodes(nodes: unknown): ProseMirrorNode[] {
    return this.walk(Array.isArray(nodes) ? nodes : [], false, 0);
  }

  private walk(list: unknown[], inline: boolean, depth: number): ProseMirrorNode[] {
    const out: ProseMirrorNode[] = [];
    /** What stands for a removed node: its text, in a paragraph unless among text. */
    const replace = (label: string) => {
      if (inline) {
        if (label) out.push({ type: "text", text: label });
      } else out.push(label ? { type: "paragraph", content: [{ type: "text", text: label }] } : { type: "paragraph" });
    };
    for (const item of list) {
      if (!item || typeof item !== "object" || typeof (item as ProseMirrorNode).type !== "string") continue;
      const node = item as ProseMirrorNode;
      if (node.type === "text") {
        const marks = Array.isArray(node.marks) ? node.marks : [];
        const kept = marks.filter((m) => (m?.type === "link" ? this.allows(String(m.attrs?.href ?? "")) : !holdsAddress(m?.attrs)));
        if (kept.length < marks.length) this.counts.links++;
        const { marks: _, ...rest } = node;
        out.push(kept.length ? { ...rest, marks: kept } : rest);
        continue;
      }
      const attrs = node.attrs && typeof node.attrs === "object" ? node.attrs : {};
      if (isPluginBlock(node.type)) {
        this.counts.links++;
        replace(labelOf(pluginData(attrs.data)));
        continue;
      }
      if (EMBEDS.has(node.type) || ADDRESS_ATTRIBUTES.some((key) => typeof attrs[key] === "string" && attrs[key])) {
        if (node.type === "image" || node.type === "imageCarousel") this.counts.images++;
        else this.counts.links++;
        replace(labelOf(attrs));
        continue;
      }
      if (node.type === "pageLink" && !(typeof attrs.pageId === "string" && this.pages.has(attrs.pageId))) {
        this.counts.links++;
        replace(typeof attrs.title === "string" ? attrs.title.trim() : "");
        continue;
      }
      // A model knows no block by its id: such a reference would stand there for one that isn't.
      if (node.type === "blockMention") {
        this.counts.links++;
        continue;
      }
      if (depth >= MAX_NODE_DEPTH) continue;
      // Any other attribute that holds an address goes (a block of a later version could draw it).
      const risky = node.attrs ? Object.keys(attrs).filter((key) => holdsAddress(attrs[key])) : [];
      if (risky.length) this.counts.links++;
      const safe: ProseMirrorNode = risky.length ? { ...node, attrs: Object.fromEntries(Object.entries(attrs).filter(([key]) => !risky.includes(key))) } : node;
      out.push(Array.isArray(node.content) ? { ...safe, content: this.walk(node.content, INLINE_PARENTS.has(node.type), depth + 1) } : safe);
    }
    return out;
  }
}

/** A sanitizer for the text of one run: the addresses it gathered and the pages it retrieved may be linked to. */
export function createSanitizer(scope: SanitizeScope = {}): AiSanitizer {
  return new Sanitizer(scope);
}

/** One text made safe (see AiSanitizer.text). */
export function sanitizeText(text: unknown, scope: SanitizeScope = {}): string {
  return createSanitizer(scope).text(text);
}
