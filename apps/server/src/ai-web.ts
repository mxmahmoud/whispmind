import net from "node:net";
import type { FastifyInstance } from "fastify";
import { isCalendarDay } from "@whispmind/shared";
import { parse, HTMLElement, TextNode, type Node } from "node-html-parser";
import { AddressNotAllowedError, isPrivateAddress, outboundRequest, PrivateAddressError, type OutboundResponse } from "./net.js";

/**
 * Web pages read for the AI: the pages a search service listed, the address in the url column a routine's author
 * chose, the pages that author named, and for an answer of the chat the addresses in the person's own question. The
 * chat's model names a page by a handle that the server made (ai-look.ts), which stands for one of these. Never an
 * address a model wrote: callers pass only those, and every address is checked here again.
 *
 * A page is read the way a cautious visitor would: http or https on the default ports, never the server's own network
 * (checked as the connection is made and on each of at most 3 redirections), within the administrators' allowed and
 * refused domains, 300 KB and 10 seconds at most, HTML and plain text only. What comes back is plain text (8,000
 * characters at most): no scripts, styles, hidden parts, images or addresses. It is still untrusted text, for the
 * caller to fence before a model sees it. The whole server reads 4 pages at a time, 3 of them at most for the chat.
 */

export interface WebFetchLimits {
  /** Bytes of an answer read; the rest is left out. */
  maxBytes: number;
  /** For the whole fetch, redirections and body included. */
  timeoutMs: number;
  maxRedirects: number;
  /** Characters of a page's text kept. */
  maxChars: number;
  /** Pages read at once on the whole server, whoever asked. */
  parallel: number;
  /** Of these, the most that are read at once for answers of the chat. */
  chat: number;
  /** How long a fetch waits for its turn before it gives up ("busy"). */
  waitMs: number;
}
export const WEB_FETCH: Readonly<WebFetchLimits> = Object.freeze({
  maxBytes: 300 * 1024,
  timeoutMs: 10_000,
  maxRedirects: 3,
  maxChars: 8_000,
  // An answer of the chat reads the pages a search found at the same time, while the person waits for it: with two turns
  // a single answer would take both, for up to 10 seconds a page. The chat never has more than three of the four, so that
  // a routine always finds one free or soon free, however many people ask.
  parallel: 4,
  chat: 3,
  waitMs: 60_000,
});

/** How much one question of a run may gather from the web, and how long a search may be. */
export const WEB_GATHER = { resultsPerQuestion: 5, pagesPerQuestion: 3, queryChars: 120 } as const;

/** The longest address read; a longer one is refused as it stands. */
const MAX_ADDRESS = 2048;
/** http and https on their default ports only: a port elsewhere is often a service not meant for the internet. */
const DEFAULT_PORTS = new Set(["", "80", "443"]);
const HTML_TYPES = new Set(["text/html", "application/xhtml+xml"]);
const TEXT_TYPES = new Set(["text/plain", "text/markdown", "text/x-markdown"]);
/** How the path of a file ends that is neither: a search result with such an address needn't be asked for to know it. */
const FILE_ENDING = /\.(?:pdf|jpe?g|png|gif|webp|svg|zip|gz|ics|docx?|odt|xlsx?|pptx?|mp3|mp4)$/i;
const TITLE_MAX = 300;
const USER_AGENT = "Whispmind";

export type WebFetchFailure =
  /** Not an http(s) address, or one with a user name or password in it. */
  | "bad_address"
  /** The server's own network, its local network or a cloud's metadata address. */
  | "private_address"
  | "port_not_allowed"
  /** A refused domain, or outside the allowed ones. */
  | "host_not_allowed"
  | "too_many_redirects"
  /** The site answered with an error (see `status`). */
  | "http_status"
  /** Neither HTML nor plain text, or compressed although the server asked for it plain. */
  | "unsupported_type"
  | "timeout"
  | "unreachable"
  | "unreadable"
  /** No turn came within WEB_FETCH.waitMs. */
  | "busy"
  | "cancelled";

/** Why a page could not be read. The message is for the server's log; people see a text chosen from `code`. */
export class WebFetchError extends Error {
  constructor(
    readonly code: WebFetchFailure,
    readonly status?: number,
  ) {
    super(status ? `page not read: ${code} ${status}` : `page not read: ${code}`);
  }
}

/** Domains for a fetch: the administrators' lists, and the narrower list an automation's author may give. */
export interface WebHostRules {
  /** When not empty, only these domains (a domain also allows its subdomains). */
  allow?: readonly string[];
  /** Never these domains, nor their subdomains, whatever the other lists say. */
  deny?: readonly string[];
  /** When not empty, only these domains as well: the author's list, in which a "www." at the start is optional. */
  only?: readonly string[];
}

export interface WebPage {
  /** The address that answered, after redirections. */
  url: string;
  /** The page's own title (HTML's <title>, or else its first heading); empty for plain text. */
  title: string;
  text: string;
  /** Part of the page was left out: longer than WEB_FETCH.maxBytes, its text longer than maxChars, or cut off. */
  truncated: boolean;
  type: "html" | "text";
}

export interface FetchPageOptions {
  rules: WebHostRules;
  /** Stops waiting: the fetch fails with "cancelled" (its turn is given back once the request has ended). */
  signal?: AbortSignal;
  /** The language the reader would like the page in ("de", "pt-BR"), asked of the site. */
  language?: string;
  /**
   * Read for an answer of the chat: it waits for one of the chat's turns (WEB_FETCH.chat), and then for one of the server's like any
   * page. When nobody waits for it any more, its request ends too: the next answer needn't wait for that.
   */
  chat?: boolean;
  /** Less time than WEB_FETCH.timeoutMs for the request, in milliseconds. It counts from its turn on, not while it waits for one. */
  timeMs?: number;
  /** Told when it has its turn and the request begins: before that, no site was asked for anything. */
  started?: () => void;
}

export interface PageFetcher {
  fetch(address: string, opts: FetchPageOptions): Promise<WebPage>;
  /** Why an address is refused as it stands, by its form, its port or its domain, with no site asked; null when it isn't. */
  refuses(address: string, rules: WebHostRules): WebFetchFailure | null;
}

/** Which addresses of the server's own network count as on the internet: none on a server (see `pageFetcher`). */
type AllowPrivate = (url: URL) => boolean;
const NONE: AllowPrivate = () => false;

/** Invisible characters and control codes (but tabs and line breaks): text a reader never sees and a model would. */
export const INVISIBLE =
  /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF\uFFF9-\uFFFB\u{E0000}-\u{E007F}]|\p{Variation_Selector}/gu;
const tidy = (text: string) => text.replace(INVISIBLE, "");

/** At most `max` characters, cut after a whole word when one ends near the limit, never inside a character. */
function cutAtWord(text: string, max: number): { text: string; cut: boolean } {
  if (text.length <= max) return { text, cut: false };
  let end = max;
  const last = text.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end--;
  const head = text.slice(0, end);
  const at = Math.max(head.lastIndexOf(" "), head.lastIndexOf("\n"));
  return { text: (at >= end - 200 && at > 0 ? head.slice(0, at) : head).trimEnd(), cut: true };
}

/**
 * An address as a search service or a url cell gives it, without its #fragment: http(s) and no password, or null. The
 * fetch checks the rest (port, domains, the local network) on it and on each redirection.
 */
export function webAddress(raw: string): URL | null {
  const text = raw.trim();
  if (!text || text.length > MAX_ADDRESS) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password || !url.hostname) return null;
  url.hash = "";
  return url;
}

/** Whether an address names a file that isn't read (a PDF, a picture, an archive, a calendar file, an office document, a recording). */
export const webFile = (url: URL): boolean => FILE_ENDING.test(url.pathname);

/** A part of a host's name between two dots, as addresses spell it ("bücher" is "xn--bcher-kva"). Some names hold a "_". */
const HOST_LABEL = /^[a-z0-9_-]{1,63}$/;

/**
 * A domain of a list as administrators or authors type it ("Example.org", "*.example.org", "https://example.org/news",
 * "bücher.example", "203.0.113.7"), as addresses spell it; null when it isn't one. A single word isn't, as it is more
 * likely a part of a text than a domain, but all the domains with one ending can be named ("*.example").
 */
export function webDomain(entry: string): string | null {
  const typed = entry.trim().toLowerCase();
  let text = typed.replace(/^\*?\./, "");
  const ending = text !== typed;
  if (!text || text.length > MAX_ADDRESS) return null;
  // An IPv6 address typed without the brackets an address needs ("2001:db8::1"); a zone ("%eth0") is never part of one.
  if (net.isIPv6(text)) text = `[${text.replace(/%.*$/, "")}]`;
  // An address range ("203.0.113.0/24") isn't a domain: read as an address, it would match its first address only.
  const slash = text.indexOf("/");
  if (slash > 0 && /^\d+$/.test(text.slice(slash + 1)) && net.isIP(text.slice(0, slash).replace(/^\[|\]$/g, ""))) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(text) ? text : `http://${text}`);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    const host = hostOf(url);
    if (net.isIPv6(host) || host === "localhost") return host;
    // A number alone ("8") is read as an address too: only one typed in full is meant.
    if (net.isIPv4(host)) return text.includes(host) ? host : null;
    const labels = host.split(".");
    // An address takes more signs in a host than a name can have ("domain!!").
    return (labels.length > 1 || ending) && labels.every((label) => HOST_LABEL.test(label)) ? host : null;
  } catch {
    return null;
  }
}

function hostOf(url: URL): string {
  return url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
}

/**
 * Whether the rules let a fetch reach this address's host. An allow list whose entries are all unreadable allows nothing.
 * In the author's own list (`only`), "www.example.org" also stands for "example.org", as the other way round a domain
 * stands for its subdomains: authors paste the address their browser shows, and a search gives the other spelling.
 * The administrators' lists mean what they say.
 */
export function webHostAllowed(rules: WebHostRules, url: URL): boolean {
  const host = hostOf(url);
  const ip = net.isIP(host) !== 0;
  const listed = (list: readonly string[] | undefined, www = false) =>
    (list ?? []).some((entry) => {
      const domain = webDomain(entry);
      return domain !== null && (host === domain || (!ip && (host.endsWith(`.${domain}`) || (www && domain === `www.${host}`))));
    });
  if (listed(rules.deny)) return false;
  if (rules.allow?.length && !listed(rules.allow)) return false;
  if (rules.only?.length && !listed(rules.only, true)) return false;
  return true;
}

/** A text of the web as one line of what a reader sees of it: the title of a search result, what the search says of a page. */
export const webLine = (text: string): string => tidy(text).replace(/\s+/g, " ").trim();

/** Search terms as sent to a search service: one line of visible text, WEB_GATHER.queryChars characters at most. */
export function searchQuery(text: string): string {
  return cutAtWord(webLine(text), WEB_GATHER.queryChars).text;
}

// ---------------------------------------------------------------------------------------------------------------------
// HTML to text

/** Elements whose content is never read (the parser drops their text, or it is not a page's text). */
const BLOCK_TEXT = {
  script: false,
  style: false,
  noscript: false,
  template: false,
  textarea: false,
  xmp: false,
  iframe: false,
  noembed: false,
  noframes: false,
  title: true,
};
/**
 * Elements left out with all they hold. Not <form>: some sites put the whole page into one, and a form that filters a
 * list may hold the list. Its controls are left out one by one, and what was typed or chosen in them is in their
 * attributes, which are never read.
 */
const DROPPED = new Set([
  "head",
  "title",
  "script",
  "style",
  "noscript",
  "template",
  "meta",
  "link",
  "base",
  "svg",
  "canvas",
  "object",
  "embed",
  "iframe",
  "frame",
  "frameset",
  "img",
  "picture",
  "video",
  "audio",
  "source",
  "track",
  "map",
  "area",
  "input",
  "button",
  "select",
  "option",
  "optgroup",
  "textarea",
  "datalist",
  "output",
  "progress",
  "meter",
  "nav",
  "aside",
]);
/** Parts of a page around its content: left out, with header and footer outside an article. */
const DROPPED_ROLES = new Set(["navigation", "search", "complementary", "dialog", "alertdialog", "menu", "menubar", "toolbar"]);
const OUTER_ROLES = new Set(["banner", "contentinfo"]);
/** Followed by a blank line. */
const PARAGRAPHS = new Set(["p", "blockquote", "pre", "table", "dl", "figure", "address", "details", "hr", "section", "article", "main"]);
/** On a line of their own. */
const BLOCKS = new Set([
  "html",
  "body",
  "div",
  "header",
  "footer",
  "hgroup",
  "center",
  "dt",
  "dd",
  "figcaption",
  "summary",
  "caption",
  "legend",
  "fieldset",
  "form",
  "tr",
  "thead",
  "tbody",
  "tfoot",
  "dialog",
]);
const LISTS = new Set(["ul", "ol", "menu", "dir"]);
const HIDDEN_STYLE = /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden|content-visibility\s*:\s*hidden)\s*(?:!important\s*)?(?:;|$)/i;

const tagOf = (el: HTMLElement) => (el.rawTagName ?? "").toLowerCase();
const roleOf = (el: HTMLElement) => el.getAttribute("role")?.trim().toLowerCase() ?? "";

/** Not shown to a visitor: text hidden there is often meant for a model, never for a reader. */
function hidden(el: HTMLElement, tag: string): boolean {
  if (el.hasAttribute("hidden") || el.getAttribute("aria-hidden")?.trim().toLowerCase() === "true") return true;
  if (tag === "dialog" && !el.hasAttribute("open")) return true;
  const style = el.getAttribute("style");
  return !!style && HIDDEN_STYLE.test(style);
}

/** An element's text, read without recursion (a page may nest elements very deeply). */
function textOf(el: HTMLElement): string {
  let text = "";
  const stack: Node[] = [el];
  while (stack.length && text.length < TITLE_MAX * 4) {
    const node = stack.pop()!;
    if (node instanceof TextNode) text += node.text;
    else if (node instanceof HTMLElement) for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]!);
  }
  return tidy(text).replace(/\s+/g, " ").trim().slice(0, TITLE_MAX);
}

/** The page's title (or its first heading), its main part (<main>, or its only <article>; null without one) and its body. */
function landmarks(doc: HTMLElement) {
  let title = "";
  let main: HTMLElement | null = null;
  let body: HTMLElement | null = null;
  let h1: HTMLElement | null = null;
  const articles: HTMLElement[] = [];
  const stack: Node[] = [doc];
  while (stack.length) {
    const node = stack.pop()!;
    if (!(node instanceof HTMLElement)) continue;
    const tag = tagOf(node);
    if (tag === "title") {
      title ||= textOf(node);
      continue;
    }
    if (tag !== "head" && (DROPPED.has(tag) || hidden(node, tag))) continue;
    if (tag === "main" || roleOf(node) === "main") main ??= node;
    else if (tag === "article") articles.push(node);
    else if (tag === "body") body ??= node;
    else if (tag === "h1") h1 ??= node;
    for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]!);
  }
  return { title: title || (h1 ? textOf(h1) : ""), main: main ?? (articles.length === 1 ? articles[0]! : null), body: body ?? doc };
}

/** The longest value read as a date and time; a longer one is none. */
const DATE_MAX = 40;
const DATE_TIME = /^(\d{4}-\d{2}-\d{2})(?:[T ]((?:[01]\d|2[0-3]):[0-5]\d)(?::[0-5]\d(?:\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})?)?$/i;

/**
 * A date of a page's markup as text ("2027-03-14 19:30"), or null for anything that isn't strictly one: whoever wrote the page
 * can bring in no other word this way. The time is the one of the place, as sites write it; one in world time says so.
 * Midnight is how a day without a time is often written.
 */
function dateOf(value: string | undefined): string | null {
  const [, day, time, zone] = (value && value.length <= DATE_MAX && DATE_TIME.exec(value.trim())) || [];
  if (!day || !isCalendarDay(day)) return null;
  if (!time || time === "00:00") return day;
  return `${day} ${time}${zone && /^(?:Z|[+-]00:?00)$/i.test(zone) ? " UTC" : ""}`;
}
/** Where an event begins and ends, in the fields that pages mark for search engines: read of a <meta>, which shows nothing itself. */
const EVENT_DATES = new Map([["startDate", ""], ["endDate", "until "]]);

/** Lines of text as a page shows them: blocks on lines of their own, paragraphs apart, a prefix for list items and headings. */
class TextWriter {
  private readonly lines: string[] = [];
  private line = "";
  /** Line breaks owed before the next text: 1 starts a new line, 2 leaves a blank line as well. */
  private gap = 0;
  /** Written at the start of the next line ("- ", "## "). */
  private prefix = "";
  private size = 0;
  constructor(private readonly max: number) {}

  /** More than what is kept has been written: the rest of the page needn't be read. */
  get full(): boolean {
    return this.size > this.max;
  }

  /** A block starts: what follows goes on a new line, with `prefix` when given. */
  open(gap: 1 | 2, prefix?: string): void {
    this.gap = Math.max(this.gap, gap);
    if (prefix !== undefined) this.prefix = prefix;
  }

  /** A block ends: what follows goes on a new line, without the block's prefix. */
  close(gap: 1 | 2): void {
    this.gap = Math.max(this.gap, gap);
    this.prefix = "";
  }

  /** <br>: a new line, or a blank line after another one. */
  lineBreak(): void {
    this.gap = this.gap ? 2 : 1;
  }

  /** A table cell: apart from the one before it on the same line. */
  cell(): void {
    if (this.line && !this.gap) this.inline(" | ");
  }

  /** Text whose runs of spaces and line breaks mean one space (outside <pre>). */
  inline(raw: string): void {
    let text = tidy(raw).replace(/\s+/g, " ");
    if (!text) return;
    if (this.gap || !this.line) {
      text = text.trimStart();
      if (!text) return;
      this.newLine();
    } else if (this.line.endsWith(" ") && text.startsWith(" ")) text = text.slice(1);
    this.add(text);
  }

  /** Text kept line by line as written (inside <pre>). */
  pre(raw: string): void {
    tidy(raw.replace(/\r\n?/g, "\n"))
      .split("\n")
      .forEach((piece, i) => {
        if (i > 0) this.gap = Math.max(this.gap, piece.trim() ? 1 : 2);
        if (!piece.trim()) return;
        if (this.gap || !this.line) this.newLine();
        this.add(piece);
      });
  }

  finish(): string {
    if (this.line) this.lines.push(this.line.trimEnd());
    this.line = "";
    return this.lines.join("\n").trim();
  }

  private newLine(): void {
    if (this.line) this.lines.push(this.line.trimEnd());
    if (this.gap === 2 && this.lines.length) this.lines.push("");
    this.size += this.lines.length ? this.gap || 1 : 0;
    this.gap = 0;
    this.line = this.prefix;
    this.prefix = "";
  }

  private add(text: string): void {
    this.line += text;
    this.size += text.length;
  }
}

/** The most HTML read, in characters: as much as a fetch reads in bytes. */
const MAX_HTML = WEB_FETCH.maxBytes;

/**
 * "<!--" and "<![CDATA[" that nothing after them closes, written as text, which is how the parser reads them anyway.
 * It would look for the end of each one up to the end of the page, in time growing with the square of the page's
 * size: a page made of them would hold up the whole server for seconds. Only those after the last "-->" (or "]]>")
 * can be unclosed, so the rest of the page is left as it is.
 */
export function unclosedAsText(html: string): string {
  for (const [open, close] of [
    ["<!--", "-->"],
    ["<![CDATA[", "]]>"],
  ] as const) {
    const last = html.lastIndexOf(close);
    const from = last < 0 ? 0 : last + close.length;
    if (html.includes(open, from)) html = html.slice(0, from) + html.slice(from).replaceAll(open, `&lt;${open.slice(1)}`);
  }
  return html;
}

/** A text shorter than this says little of a page. */
const THIN_TEXT = 200;
/**
 * Whether a page that a search found gave nothing worth reading: a few words, and fewer than the search says of it. Many pages
 * are empty without their scripts but for a line that asks to turn those on, while the search service knows what they show.
 */
export function thinPage(text: string, excerpt: string): boolean {
  const { length } = webLine(text);
  return length < THIN_TEXT && length < webLine(excerpt).length;
}

/** How many times more the whole page has to say than its main part, for that to be passed over. */
const MUCH_MORE = 5;

/**
 * A page's HTML as plain text, at most `maxChars` characters: its main part when it marks one, without what a visitor
 * doesn't see (scripts, styles, hidden elements), around the content (navigation, a site's header and footer), uses
 * rather than reads (the fields and buttons of a form; a button in a heading is read, as the title of the part it
 * opens) or can't read as text (images, media). Links keep their text, never their address. Throws on HTML it can't
 * read.
 *
 * Some pages mark a line or a teaser as their main part, and their list stands beside it: where the whole page has much more
 * to say, it is read instead, by the same rules. The one thing read of what isn't shown is a date (see `dateOf`): the full
 * one of a <time> whose words leave out the year, and those between which an event takes place.
 *
 * Pages come from anywhere, and the server answers nothing else while one is read: reading takes time in proportion to
 * the page's size, whatever its markup (see "markup made to slow a parser down" in test/ai-web.test.ts).
 */
export function htmlToText(html: string, maxChars: number = WEB_FETCH.maxChars): { title: string; text: string; truncated: boolean } {
  const long = html.length > MAX_HTML;
  let source = long ? html.slice(0, MAX_HTML) : html;
  // A tag the page's end cuts off (a page read in part) isn't text: a browser leaves it out too.
  const lastTag = source.lastIndexOf("<");
  if (lastTag >= 0 && /^<\/?[a-z]/i.test(source.slice(lastTag, lastTag + 3)) && !source.includes(">", lastTag)) source = source.slice(0, lastTag);
  const doc = parse(unclosedAsText(source), {
    comment: false,
    blockTextElements: BLOCK_TEXT,
    // An element still open at the end of the page keeps what it holds, as in a browser: a hidden one stays hidden.
    // Without this, the parser moves the content of each one up a level, in time growing with the square of their
    // number.
    parseNoneClosedTags: true,
  });
  const { title, main, body } = landmarks(doc);
  let read = partText(main ?? body, maxChars);
  if (main && read.text.length < THIN_TEXT) {
    const whole = partText(body, maxChars);
    // Only when it holds the main part as well: a long menu before that may have filled it.
    if (whole.text.length >= Math.max(THIN_TEXT, read.text.length * MUCH_MORE) && whole.text.includes(read.text)) read = whole;
  }
  return { title, text: read.text, truncated: long || read.cut };
}

/** The text of a part of a page, at most `maxChars` characters, and whether there was more. */
function partText(content: HTMLElement, maxChars: number): { text: string; cut: boolean } {
  const out = new TextWriter(maxChars);
  /** Inside <main> or an <article>: their header and footer are part of the content. */
  let inContent = 0;
  let inPre = 0;
  /** Inside a heading: a button there is the title of a part that it opens and closes, as accordions are built. */
  let inHeading = 0;
  /** The <time> being read: its full date, and its words so far. */
  let time: { date: string; words: string } | null = null;
  /** Lists being read, innermost last: null for bullets, else the next item's number. */
  const lists: (number | null)[] = [];
  const stack: (Node | (() => void))[] = [content];
  while (stack.length && !out.full) {
    const item = stack.pop()!;
    if (typeof item === "function") {
      item();
      continue;
    }
    if (item instanceof TextNode) {
      if (time && time.words.length < TITLE_MAX) time.words += item.text.slice(0, TITLE_MAX);
      if (inPre) out.pre(item.text);
      else out.inline(item.text);
      continue;
    }
    if (!(item instanceof HTMLElement)) continue;
    const tag = tagOf(item);
    if (tag === "meta") {
      const before = EVENT_DATES.get(item.getAttribute("itemprop") ?? "");
      const date = before === undefined ? null : dateOf(item.getAttribute("content"));
      if (date) out.inline(` (${before}${date}) `);
      continue;
    }
    if ((DROPPED.has(tag) && !(tag === "button" && inHeading)) || hidden(item, tag)) continue;
    const role = roleOf(item);
    if (DROPPED_ROLES.has(role)) continue;
    if (!inContent && (tag === "header" || tag === "footer" || OUTER_ROLES.has(role))) continue;

    const after: (() => void)[] = [];
    if (tag === "main" || tag === "article" || role === "main") {
      inContent++;
      after.push(() => inContent--);
    }
    const date: string | null = tag === "time" && !time ? dateOf(item.getAttribute("datetime")) : null;
    if (date) {
      const own = (time = { date, words: "" });
      after.push(() => {
        time = null;
        if (!own.words.includes(date.slice(0, 4))) out.inline(` (${date})`);
      });
    }
    if (tag === "pre" || tag === "listing" || tag === "plaintext") {
      inPre++;
      after.push(() => inPre--);
    }
    const heading = /^h([1-6])$/.exec(tag);
    if (heading) {
      inHeading++;
      after.push(() => inHeading--);
      out.open(2, `${"#".repeat(Number(heading[1]))} `);
      after.push(() => out.close(2));
    } else if (LISTS.has(tag)) {
      const start = Number.parseInt(item.getAttribute("start") ?? "", 10);
      lists.push(tag === "ol" ? (Number.isSafeInteger(start) && Math.abs(start) < 1e6 ? start : 1) : null);
      out.open(lists.length > 1 ? 1 : 2);
      after.push(() => {
        lists.pop();
        out.close(lists.length ? 1 : 2);
      });
    } else if (tag === "li") {
      const top = lists.length - 1;
      const next = top >= 0 ? lists[top]! : null;
      if (next !== null) lists[top] = next + 1;
      out.open(1, `${"  ".repeat(Math.max(0, top))}${next === null ? "-" : `${next}.`} `);
      after.push(() => out.close(1));
    } else if (tag === "br") {
      out.lineBreak();
    } else if (tag === "td" || tag === "th") {
      out.cell();
    } else if (PARAGRAPHS.has(tag)) {
      out.open(2);
      after.push(() => out.close(2));
    } else if (BLOCKS.has(tag)) {
      out.open(1);
      after.push(() => out.close(1));
    }
    if (after.length) stack.push(() => after.reverse().forEach((f) => f()));
    for (let i = item.childNodes.length - 1; i >= 0; i--) stack.push(item.childNodes[i]!);
  }
  const read = cutAtWord(out.finish(), maxChars);
  return { text: read.text, cut: read.cut || stack.length > 0 };
}

/** Plain text as served, at most `maxChars` characters: visible characters only, at most one blank line in a row. */
function plainText(source: string, maxChars: number): { text: string; truncated: boolean } {
  const text = tidy(source.replace(/\r\n?/g, "\n"))
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const read = cutAtWord(text, maxChars);
  return { text: read.text, truncated: read.cut };
}

// ---------------------------------------------------------------------------------------------------------------------
// Fetching

function mediaType(header: string | undefined): { type: string; charset: string | null } {
  const [type = "", ...params] = (header ?? "").split(";");
  const charset = params.map((p) => /^\s*charset\s*=\s*"?([^";\s]+)"?\s*$/i.exec(p)?.[1]).find((c) => !!c) ?? null;
  return { type: type.trim().toLowerCase(), charset };
}

/** The encoding an HTML page names in its first bytes (<meta charset>), as the HTML standard reads it. */
function metaCharset(body: Buffer): string | null {
  const found = /<meta[^>]+charset\s*=\s*["']?\s*([a-z0-9_:.-]+)/i.exec(body.subarray(0, 1024).toString("latin1"))?.[1] ?? null;
  // Bytes this page's markup could be read from aren't UTF-16 (HTML's rule).
  return found && /^utf-?16/i.test(found) ? "utf-8" : found;
}

/** The sign a decoder puts where bytes are no character (U+FFFD), and its own bytes in UTF-8. */
const NO_CHARACTER = "\uFFFD";
const NO_CHARACTER_BYTES = Buffer.from(NO_CHARACTER);

/**
 * The body as text: a byte order mark first, else the declared encoding, else UTF-8. A body that says nothing of its
 * encoding and isn't UTF-8 is read as windows-1252, which browsers take for such a page: older sites write "Köln" in
 * one byte for the "ö" and declare nothing.
 */
export function decode(body: Buffer, charset: string | null, html: boolean, cut: boolean): string {
  let label: string | null;
  if (body[0] === 0xef && body[1] === 0xbb && body[2] === 0xbf) label = "utf-8";
  else if (body[0] === 0xff && body[1] === 0xfe) label = "utf-16le";
  else if (body[0] === 0xfe && body[1] === 0xff) label = "utf-16be";
  else label = charset ?? (html ? metaCharset(body) : null);
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(label ?? "utf-8");
  } catch {
    decoder = new TextDecoder("utf-8");
  }
  // Read as the start of a longer text: a character whose bytes were cut off at the end is left out, not replaced.
  const text = decoder.decode(body, { stream: cut });
  if (label !== null || !text.includes(NO_CHARACTER)) return text;
  // Not when any character beyond ASCII was read: that is UTF-8 with a byte gone wrong, which windows-1252 would turn
  // into "KÃ¶ln" all over. Nor when the sign itself is written in the page.
  if (/[^\u0000-\u007F\uFFFD]/.test(text) || body.includes(NO_CHARACTER_BYTES)) return text;
  return new TextDecoder("windows-1252").decode(body);
}

/** Turns for the whole server: `take` waits for one (at most `waitMs`) and gives back the function that returns it. */
function createTurns(size: number) {
  let free = size;
  const waiting: (() => void)[] = [];
  const giveBack = () => {
    const next = waiting.shift();
    if (next) next();
    else free++;
  };
  const once = () => {
    let given = false;
    return () => {
      if (!given) (given = true), giveBack();
    };
  };
  return function take(waitMs: number, signal?: AbortSignal): Promise<(() => void) | "busy" | "cancelled"> {
    if (signal?.aborted) return Promise.resolve("cancelled");
    if (free > 0) {
      free--;
      return Promise.resolve(once());
    }
    return new Promise((resolve) => {
      const done = (result: (() => void) | "busy" | "cancelled") => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", stop);
        const i = waiting.indexOf(turn);
        if (i >= 0) waiting.splice(i, 1);
        resolve(result);
      };
      const turn = () => done(once());
      const stop = () => done("cancelled");
      const timer = setTimeout(() => done("busy"), waitMs);
      signal?.addEventListener("abort", stop, { once: true });
      waiting.push(turn);
    });
  };
}

/** `request`, unless `signal` stops the wait first. */
function untilStopped<T>(request: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return request;
  return new Promise((resolve, reject) => {
    const stop = () => reject(new WebFetchError("cancelled"));
    if (signal.aborted) return stop();
    signal.addEventListener("abort", stop, { once: true });
    request.then(
      (value) => (signal.removeEventListener("abort", stop), resolve(value)),
      (err: unknown) => (signal.removeEventListener("abort", stop), reject(err)),
    );
  });
}

function failure(err: unknown, refused: WebFetchFailure | null): WebFetchError {
  if (err instanceof WebFetchError) return err;
  if (err instanceof PrivateAddressError) return new WebFetchError("private_address");
  if (err instanceof AddressNotAllowedError) return new WebFetchError(refused ?? "host_not_allowed");
  const message = err instanceof Error ? err.message : "";
  if (message === "timeout") return new WebFetchError("timeout");
  // A redirection elsewhere than http(s), or to an address that isn't one.
  if (message === "http or https only" || (err as { code?: string } | null)?.code === "ERR_INVALID_URL") return new WebFetchError("bad_address");
  return new WebFetchError("unreachable");
}

/**
 * Reads pages, `parallel` at a time for everything this fetcher serves, and `chat` at a time of those that answers of the
 * chat ask for. `testOrigins`: tests' stand-in servers only (buildApp's `testPrivateOrigins`), counted as on the
 * internet, on any port. `limits`: tests only.
 */
export function createPageFetcher(opts: { testOrigins?: AllowPrivate; limits?: Partial<WebFetchLimits> } = {}): PageFetcher {
  const limits = { ...WEB_FETCH, ...opts.limits };
  const testOrigin = opts.testOrigins ?? NONE;
  const take = createTurns(limits.parallel);
  const takeForChat = createTurns(limits.chat);

  /** What refuses an address before anything connects to it: the first one, and each redirection. */
  function refusal(url: URL, rules: WebHostRules): WebFetchFailure | null {
    if (url.protocol !== "http:" && url.protocol !== "https:") return "bad_address";
    if (url.username || url.password) return "bad_address";
    if (testOrigin(url)) return webHostAllowed(rules, url) ? null : "host_not_allowed";
    if (!DEFAULT_PORTS.has(url.port)) return "port_not_allowed";
    if (!webHostAllowed(rules, url)) return "host_not_allowed";
    const host = hostOf(url);
    // Written as an address: refused at once. A name is checked as the connection is made (net.ts).
    if (net.isIP(host) && isPrivateAddress(host)) return "private_address";
    return null;
  }

  function read(res: OutboundResponse): WebPage {
    if (res.status >= 300 && res.status < 400) throw new WebFetchError("too_many_redirects");
    if (!res.ok) throw new WebFetchError("http_status", res.status);
    const encoding = String(res.headers["content-encoding"] ?? "identity")
      .trim()
      .toLowerCase();
    if (encoding && encoding !== "identity") throw new WebFetchError("unsupported_type");
    const { type, charset } = mediaType(res.headers["content-type"]);
    const html = HTML_TYPES.has(type);
    if (!html && !TEXT_TYPES.has(type)) throw new WebFetchError("unsupported_type");
    const cut = res.body.length > limits.maxBytes || !!res.interrupted;
    const source = decode(res.body.subarray(0, limits.maxBytes), charset, html, cut);
    const url = new URL(res.url);
    url.hash = "";
    let page: { title: string; text: string; truncated: boolean };
    try {
      page = html ? htmlToText(source, limits.maxChars) : { title: "", ...plainText(source, limits.maxChars) };
    } catch {
      throw new WebFetchError("unreadable");
    }
    return { url: url.href, title: page.title, text: page.text, truncated: cut || page.truncated, type: html ? "html" : "text" };
  }

  return {
    refuses(address, rules) {
      const url = webAddress(address);
      return url ? refusal(url, rules) : "bad_address";
    },
    async fetch(address, { rules, signal, language, chat, timeMs, started }) {
      const url = webAddress(address);
      if (!url) throw new WebFetchError("bad_address");
      const first = refusal(url, rules);
      if (first) throw new WebFetchError(first);
      // The chat's own turn first: while it waits for that one, it holds none of the server's.
      const ofChat = chat ? await takeForChat(limits.waitMs, signal) : null;
      if (ofChat === "busy" || ofChat === "cancelled") throw new WebFetchError(ofChat);
      const ofServer = await take(limits.waitMs, signal);
      if (ofServer === "busy" || ofServer === "cancelled") {
        ofChat?.();
        throw new WebFetchError(ofServer);
      }
      const turn = () => {
        ofServer();
        ofChat?.();
      };
      let refused: WebFetchFailure | null = null;
      const headers: Record<string, string> = {
        "user-agent": USER_AGENT,
        accept: "text/html,application/xhtml+xml,text/plain;q=0.9,text/markdown;q=0.9,*/*;q=0.1",
        "accept-encoding": "identity",
      };
      if (language && /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(language)) headers["accept-language"] = `${language}, *;q=0.5`;
      started?.();
      const request = outboundRequest(url, {
        headers,
        timeoutMs: Math.min(limits.timeoutMs, timeMs ?? limits.timeoutMs),
        ...(chat && signal ? { signal } : {}),
        maxRedirects: limits.maxRedirects,
        // One byte more than is kept, to know whether the page was longer.
        maxBytes: limits.maxBytes + 1,
        allowPrivate: testOrigin,
        acceptUrl: (next) => !(refused = refusal(next, rules)),
      });
      // The turns are held until the request has ended, also when the caller stops waiting for it first.
      request.then(turn, turn);
      try {
        return read(await untilStopped(request, signal));
      } catch (err) {
        // Its own request ends with the signal too, and may say so first.
        throw chat && signal?.aborted ? new WebFetchError("cancelled") : failure(err, refused);
      }
    },
  };
}

const fetchers = new WeakMap<object, PageFetcher>();

/**
 * The server's page fetcher: the same turns for every run and automation. Kept by the server's database, which all
 * its route plugins share (each plugin sees a Fastify instance of its own).
 */
export function pageFetcher(app: FastifyInstance): PageFetcher {
  let fetcher = fetchers.get(app.db);
  if (!fetcher) fetchers.set(app.db, (fetcher = createPageFetcher({ testOrigins: app.allowTestOrigin })));
  return fetcher;
}
