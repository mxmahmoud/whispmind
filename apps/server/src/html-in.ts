import { parse, HTMLElement, TextNode, type Node } from "node-html-parser";
import type { ProseMirrorNode } from "./collab.js";
import type { ImportedFile, MarkdownLinks } from "./markdown-in.js";
import { CALLOUT_EMOJI, isPlayableAudio, leadingEmoji } from "@whispmind/shared";
import { unclosedAsText } from "./ai-web.js";
import { MEMORY_ROOM } from "./input-size.js";

type Mark = { type: string; attrs?: Record<string, unknown> };

const SAFE_URL = /^(https?:\/\/|mailto:|\/api\/attachments\/)/i;
const IMAGE_TYPES = /^image\/(png|jpeg|gif|webp|avif|svg\+xml)$/;
const VIDEO_TYPES = /^video\/(mp4|webm)$/;
const INLINE_TYPES = new Set(["text", "hardBreak", "pageLink", "mathInline"]);

export interface HtmlInOptions {
  links?: MarkdownLinks;
  /** An image held in the page itself ("data:" address, as Word documents give them): copied as a file of the page. */
  dataFile?: (mimeType: string, data: Buffer) => ImportedFile | null;
  /** Something left out or changed, for the report: "embed", "form"… */
  note?: (what: string, info?: string) => void;
  /** The page has more tags or pieces of text than are read: what comes after them is left out. */
  onCut?: () => void;
  /** The HTML is the beginning of a longer page. */
  cut?: boolean;
  /** Left out: MAX_TAGS. */
  maxTags?: number;
  /** Left out: as many as there are. */
  maxTexts?: number;
  /** The page's title when it is known otherwise (a Word document's file name): a first heading is left out only when it repeats it. */
  title?: string;
}

export interface HtmlPage {
  doc: ProseMirrorNode;
  /** The page's title: the "page-title" heading other tools export, the <title>, or the first heading (then left out of the content). */
  title: string;
  /** An emoji shown as the page's icon in the export. */
  icon: string | null;
}

const MARK_TAGS: Record<string, string> = {
  b: "bold",
  strong: "bold",
  i: "italic",
  em: "italic",
  cite: "italic",
  dfn: "italic",
  u: "underline",
  ins: "underline",
  s: "strike",
  del: "strike",
  strike: "strike",
};
const CODE_TAGS = new Set(["code", "kbd", "samp", "tt"]);
const DROPPED = new Set([
  "script",
  "style",
  "head",
  "title",
  "meta",
  "link",
  "noscript",
  "template",
  "svg",
  "object",
  "button",
  "select",
  "textarea",
  "input",
  "canvas",
  "map",
]);

/** Elements left open that keep what follows them, as the parser has it; any other gives what it holds to the element around it. */
const KEPT_OPEN = new Set([
  "plaintext",
  "textarea",
  "title",
  "iframe",
  "xmp",
  "noembed",
  "noframes",
  "script",
  "style",
  "noscript",
  "template",
  "math",
  "svg",
  "frameset",
]);
/** Elements one inside the other, at most: what lies deeper is read without the elements around it. Real pages stay far below. */
const MAX_DEPTH = 100;
/** Empty cells added to the tables of a file whose rows are not equally long, at most: a page couldn't hold more, and a short file could ask for millions. */
const MAX_BLANK_CELLS = 50_000;

/**
 * How many tags of a file are read, at most: the parser takes up to 900 bytes for each element, and 200 for a tag that closes
 * none. A tag that opens an element counts as four here, any other as one, so that this is 128,000 elements on a server with
 * 512 MB. 5 MB of ordinary text have a fifth of them.
 */
const MAX_TAGS = 640_000 * MEMORY_ROOM;

/** The options of one reading, and what is left of its MAX_BLANK_CELLS and of the pieces of text (and line breaks) it may make. */
type Opts = HtmlInOptions & { blankCells: number; texts: number };

const tagOf = (el: HTMLElement) => el.rawTagName?.toLowerCase() ?? "";
const linkMark = (href: string): Mark => ({ type: "link", attrs: { href, target: "_blank", rel: "noopener noreferrer nofollow", class: null } });
const hasClass = (el: HTMLElement, name: string) => el.classList.contains(name);

/** The beginning of a page, up to `max` tags: the page itself when it has no more. */
function firstTags(html: string, max: number): string {
  // Too short for them: a tag has three characters at least.
  if (html.length < (max / 4) * 3) return html;
  const tags = /<([a-z]|[/!])/gi;
  let left = max;
  for (let m = tags.exec(html); m; m = tags.exec(html)) if ((left -= m[1] === "/" || m[1] === "!" ? 1 : 4) < 0) return html.slice(0, m.index);
  return html;
}

/** Where a comment or an element starts. */
const COMMENT_OR_TAG = /<!--(-?>)?|<([a-z][^\s/>]*)/gi;
/** Elements whose content is text: "<!--" starts no comment in a script or a title. */
const RAW = new Set(["script", "style", "noscript", "title", "textarea"]);

/** Where a tag ends whose name ends at `from`: at the first ">" that isn't in the value of an attribute; -1 when it doesn't end. */
function endOfTag(html: string, from: number): number {
  const signs = /=\s*(["'])|>/g;
  signs.lastIndex = from;
  for (let m = signs.exec(html); m; m = signs.exec(html)) {
    if (!m[1]) return signs.lastIndex;
    const end = html.indexOf(m[1], signs.lastIndex);
    if (end >= 0) signs.lastIndex = end + 1;
  }
  return -1;
}

/** The beginning of a page, up to the comment that has no end in it: what is written in that one isn't content. */
function beforeOpenComment(html: string): string {
  const starts = new RegExp(COMMENT_OR_TAG);
  for (let m = starts.exec(html); m; m = starts.exec(html)) {
    // "<!-->" is a whole comment.
    if (m[1]) continue;
    if (m[2]) {
      // "<!--" says nothing in the value of an attribute.
      const after = endOfTag(html, starts.lastIndex);
      if (after < 0) return html;
      starts.lastIndex = after;
      if (!RAW.has(m[2].toLowerCase())) continue;
    }
    const end = m[2] ? new RegExp(`</${m[2]}`, "gi") : /--!?>/g;
    end.lastIndex = starts.lastIndex;
    if (!end.test(html)) return m[2] ? html : html.slice(0, m.index);
    starts.lastIndex = end.lastIndex;
  }
  return html;
}

/** Written at the end of the HTML: the elements around it in the tree are those the file never closes. */
const END = "<end-of-file/>";

/**
 * HTML as a tree of elements. Files come from anywhere and the server answers nothing else while one is read: reading
 * takes time in proportion to the file's size, whatever its markup (see "HTML made to slow the import down" in
 * test/import-files.test.ts). It takes memory for its first elements only (MAX_TAGS).
 */
export function htmlTree(html: string, { onCut, cut = false, maxTags = MAX_TAGS }: Pick<HtmlInOptions, "onCut" | "cut" | "maxTags"> = {}): HTMLElement {
  const first = firstTags(html, maxTags);
  if (first !== html) {
    cut = true;
    onCut?.();
  }
  html = cut ? beforeOpenComment(first) : first;
  // A tag the file's end cuts off isn't text: a browser leaves it out too. Where the page goes on, its first signs are enough.
  const lastTag = html.lastIndexOf("<");
  if (lastTag >= 0 && (cut ? /^<(\/?[a-z]|!|\/?$)/i : /^<\/?[a-z]/i).test(html.slice(lastTag, lastTag + 3)) && !html.includes(">", lastTag)) html = html.slice(0, lastTag);
  const root = parse(unclosedAsText(html) + END, {
    comment: false,
    blockTextElements: { script: true, style: true, noscript: true },
    // Left alone, the parser moves what each open element holds up one level at a time, in time growing with the square of
    // their number: settleOpen does it at once.
    parseNoneClosedTags: true,
  });
  settleOpen(root, cut);
  limitDepth(root);
  return root;
}

/**
 * Elements the file never closes, settled as the parser does by default: they go, and what they hold stays where they
 * were. A list or a form without its end must not take in, and lose, the rest of the page. In a file that is read in part
 * (`cut`), a list or a table that is open at the end stays one when it holds nothing else.
 */
function settleOpen(root: HTMLElement, cut: boolean): void {
  // They are each other's last child, down to END.
  const open = [root];
  let last = root.childNodes.at(-1);
  while (last instanceof HTMLElement && last.childNodes.length) {
    open.push(last);
    last = last.childNodes.at(-1);
  }
  // END itself, or the text of an element read as text (a script), which took it in.
  if (last instanceof TextNode) {
    if (last.rawText.endsWith(END)) last.rawText = last.rawText.slice(0, -END.length);
  } else open.at(-1)!.childNodes.pop();

  // From the innermost one out, which one takes what each holds: itself when it stays, as the outermost one does. Of two
  // of the same kind (a <div> in a <div>) the outer one stays, and what the inner one holds comes after it.
  const into = open.map((_, i) => i);
  for (let i = open.length - 1; i > 1; i--) {
    const tag = tagOf(open[i]!);
    if (KEPT_OPEN.has(tag) || (cut && isWhole(open[i]!))) continue;
    const twin = tag === tagOf(open[i - 1]!);
    into[i] = twin ? i - 2 : i - 1;
    if (twin) i--;
  }
  for (let i = 1; i < open.length; i++) open[i - 1]!.childNodes.pop();
  const place = [root];
  for (let i = 1; i < open.length; i++) {
    const el = open[i]!;
    const stays = into[i] === i;
    const parent = stays ? place[i - 1]! : place[into[i]!]!;
    for (const node of stays ? [el] : el.childNodes) {
      node.parentNode = parent;
      parent.childNodes.push(node);
    }
    place.push(stays ? el : parent);
  }
}

/** The parts that lists and tables are made of. */
const PARTS: Record<string, RegExp> = {
  ul: /^li$/,
  ol: /^li$/,
  menu: /^li$/,
  table: /^(thead|tbody|tfoot|tr|caption|colgroup)$/,
  thead: /^tr$/,
  tbody: /^tr$/,
  tfoot: /^tr$/,
  tr: /^t[hd]$/,
};
/** Whether an element is a list, a table or a part of one, with nothing in it that would be lost there. */
function isWhole(el: HTMLElement): boolean {
  const parts = PARTS[tagOf(el)];
  if (parts) return el.childNodes.every((c) => (c instanceof HTMLElement ? parts.test(tagOf(c)) : !c.rawText.trim()));
  return el.parentNode instanceof HTMLElement && !!PARTS[tagOf(el.parentNode)]?.test(tagOf(el));
}

/** Takes out the elements nested deeper than MAX_DEPTH: a tree is read by calls inside calls, and a file could nest more than a program can make. */
function limitDepth(root: HTMLElement): void {
  const level = new Map<HTMLElement, number>([[root, 0]]);
  // Elements found while the map is gone through are gone through too.
  for (const [el, depth] of level) {
    if (depth === MAX_DEPTH) {
      el.childNodes = innermost(el);
      for (const node of el.childNodes) node.parentNode = el;
      continue;
    }
    for (const c of el.childNodes) if (c instanceof HTMLElement && c.childNodes.length) level.set(c, depth + 1);
  }
}

/** The texts of an element, and those of its elements that hold nothing (a line break, an image), in their order. */
function innermost(el: HTMLElement): Node[] {
  const out: Node[] = [];
  const stack: Node[] = [el];
  while (stack.length) {
    const node = stack.pop()!;
    if (node !== el && !node.childNodes.length) out.push(node);
    else if (!(node instanceof HTMLElement) || !DROPPED.has(tagOf(node))) for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]!);
  }
  return out;
}

/** An HTML page (another tool's export, a saved web page, a Word document once converted) as the editor's JSON. */
export function parseHtml(html: string, options: HtmlInOptions = {}): HtmlPage {
  const o: Opts = { ...options, blankCells: MAX_BLANK_CELLS, texts: options.maxTexts ?? Number.POSITIVE_INFINITY };
  const root = htmlTree(html, o);
  const body = root.querySelector("body") ?? root;

  // Other tools' exports put the title and the icon in a header above the content (with the row's properties).
  let title = root.querySelector(".page-title")?.text.trim() ?? "";
  const iconText = root.querySelector(".page-header-icon .icon")?.text.trim() ?? "";
  const icon = iconText && /^\p{Extended_Pictographic}/u.test(iconText) ? iconText.slice(0, 16) : null;
  const header = body.querySelector("header");
  if (header && (title || header.querySelector(".page-header-icon, .properties"))) {
    if (header.querySelector("table.properties")) o.note?.("properties");
    header.remove();
  }
  if (!title) title = root.querySelector("title")?.text.trim() ?? "";

  let content = toBlocks(convert(body.childNodes, [], o));
  if (o.texts < 0) o.onCut?.();
  // The first heading repeats the title: left out (or taken as the title when there is none).
  const first = content[0];
  if (o.title !== undefined) {
    if (first?.type === "heading" && plain(first).trim() === o.title.trim()) content = content.slice(1);
    title = o.title;
  } else if (first?.type === "heading" && (first.attrs?.level === 1 || !title)) {
    const text = plain(first);
    if (!title || text === title) {
      title ||= text;
      content = content.slice(1);
    }
  }
  return { doc: { type: "doc", content }, title: title.slice(0, 500), icon };
}

function plain(n: ProseMirrorNode): string {
  if (n.type === "text") return n.text ?? "";
  if (n.type === "pageLink") return String(n.attrs?.title ?? "");
  return (n.content ?? []).map(plain).join("");
}

/** Text of an element as written (spaces and lines kept), for code. */
const rawText = (el: HTMLElement) => el.text.replace(/\r\n?/g, "\n").replace(/\n$/, "");

/** Marks set by inline styles, as in pages saved from online editors (bold or italic spans). */
function styleMarks(el: HTMLElement): Mark[] {
  let weight: string | undefined;
  let italic = false;
  let decoration = "";
  // One declaration after the other: a search for a name in the whole attribute can take the square of its length.
  for (const declaration of (el.getAttribute("style") ?? "").toLowerCase().split(";")) {
    const colon = declaration.indexOf(":");
    if (colon < 0) continue;
    const name = declaration.slice(0, colon).trim();
    const value = declaration.slice(colon + 1).trim();
    if (name === "font-weight") weight ??= /^\w+/.exec(value)?.[0];
    else if (name === "font-style") italic ||= value.startsWith("italic");
    else if (name.startsWith("text-decoration")) decoration += ` ${value}`;
  }
  const out: Mark[] = [];
  if (weight && (weight === "bold" || weight === "bolder" || Number(weight) >= 600)) out.push({ type: "bold" });
  if (italic) out.push({ type: "italic" });
  if (decoration.includes("underline")) out.push({ type: "underline" });
  if (decoration.includes("line-through")) out.push({ type: "strike" });
  return out;
}

const withMarks = (marks: Mark[], more: Mark[]) => [...marks, ...more.filter((m) => !marks.some((x) => x.type === m.type))];

/** Nodes as a mix of inline nodes and blocks; toBlocks and toInline sort them out where they land. */
function convert(nodes: Node[], marks: Mark[], o: Opts): ProseMirrorNode[] {
  const out: ProseMirrorNode[] = [];
  for (const node of nodes) {
    if (o.texts < 0) break;
    if (node instanceof TextNode) {
      const value = node.text.replace(/[\s ]+/g, (s) => (s.includes(" ") && !/[\t\n\r]/.test(s) ? s.replace(/[^ ]/g, " ") : " "));
      if (value.trim() && --o.texts < 0) break;
      if (value) out.push(marks.length ? { type: "text", text: value, marks } : { type: "text", text: value });
      continue;
    }
    if (!(node instanceof HTMLElement)) continue;
    if (tagOf(node) === "div" && hasClass(node, "indented")) {
      nestUnder(out, toBlocks(convert(node.childNodes, marks.filter((m) => m.type === "link"), o)));
      continue;
    }
    // One at a time: a call takes only so many arguments, and an element may hold more.
    for (const n of element(node, marks, o)) out.push(n);
  }
  return out;
}

/** Puts blocks that a file indents under the block before them, as other tools' exports do; with none there, they stay as they are. */
function nestUnder(out: ProseMirrorNode[], blocks: ProseMirrorNode[]): void {
  if (!blocks.length) return;
  // Between two elements of a file there is often a line break.
  while (out.at(-1)?.type === "text" && !out.at(-1)!.text?.trim()) out.pop();
  const above = out.at(-1);
  const alone = !above || INLINE_TYPES.has(above.type);
  if (!alone && above.type !== "nestedBlock") out[out.length - 1] = { type: "nestedBlock", content: [above] };
  const into = alone ? out : out.at(-1)!.content!;
  // One at a time: a call takes only so many arguments, and a file may hold more.
  for (const block of blocks) into.push(block);
}

function element(el: HTMLElement, marks: Mark[], o: Opts): ProseMirrorNode[] {
  const tag = tagOf(el);
  const children = (m = marks) => convert(el.childNodes, m, o);
  const blocks = () => toBlocks(children(marks.filter((m) => m.type === "link")));
  if (DROPPED.has(tag)) {
    if (tag === "input" || tag === "button" || tag === "select" || tag === "textarea") return [];
    return [];
  }
  // An equation drawn by KaTeX (other tools' HTML exports, pages saved from the web): its LaTeX is kept beside the drawing.
  if (hasClass(el, "katex") || hasClass(el, "katex-display") || (tag === "math" && el.querySelector("annotation"))) return equation(el);
  if (MARK_TAGS[tag]) return children(withMarks(marks, [{ type: MARK_TAGS[tag]! }]));
  if (CODE_TAGS.has(tag) && !(el.parentNode instanceof HTMLElement && el.parentNode.rawTagName?.toLowerCase() === "pre")) {
    const value = el.text.replace(/\s+/g, " ");
    return value ? [{ type: "text", text: value, marks: [...marks, { type: "code" }] }] : [];
  }
  switch (tag) {
    case "br":
      o.texts--;
      return [{ type: "hardBreak" }];
    case "span":
    case "font":
    case "mark":
    case "small":
    case "big":
    case "sub":
    case "sup":
    case "abbr":
    case "time":
    case "label":
    case "q":
    case "bdi":
    case "bdo":
    case "data":
    case "var":
      return children(withMarks(marks, styleMarks(el)));
    case "a":
      return anchor(el, marks, o);
    case "img":
      return image(el.getAttribute("src") ?? "", el.getAttribute("alt") ?? "", o);
    case "h1":
    case "h2":
    case "h3":
    case "h4":
    case "h5":
    case "h6": {
      const content = toInline(children());
      return [{ type: "heading", attrs: { level: Math.min(3, Number(tag[1])) }, ...(content.length ? { content } : {}) }];
    }
    case "ul":
    case "ol":
    case "menu":
      return list(el, tag === "ol", o);
    case "blockquote": {
      const content = blocks();
      return [{ type: "blockquote", content: content.length ? content : [{ type: "paragraph" }] }];
    }
    case "pre": {
      const code = el.querySelector("code");
      const cls = `${code?.getAttribute("class") ?? ""} ${el.getAttribute("class") ?? ""}`;
      const language = /(?:language|lang)-([\w+#-]+)/.exec(cls)?.[1] ?? null;
      const value = rawText(el);
      return [{ type: "codeBlock", attrs: { language }, ...(value ? { content: [{ type: "text", text: value }] } : {}) }];
    }
    case "hr":
      return [{ type: "horizontalRule" }];
    case "table":
      return table(el, o);
    case "details": {
      const summary = el.childNodes.find((c): c is HTMLElement => c instanceof HTMLElement && c.rawTagName?.toLowerCase() === "summary");
      const rest = el.childNodes.filter((c) => c !== summary);
      const title = summary ? toInline(convert(summary.childNodes, [], o)) : [];
      const content = toBlocks(convert(rest, [], o));
      return [
        {
          type: "details",
          content: [
            { type: "detailsSummary", ...(title.length ? { content: title } : {}) },
            { type: "detailsContent", content: content.length ? content : [{ type: "paragraph" }] },
          ],
        },
      ];
    }
    case "figure":
      return figure(el, o);
    case "dt":
      return toBlocks(children(withMarks(marks, [{ type: "bold" }])));
    case "video":
    case "audio":
    case "source": {
      const src = el.getAttribute("src") ?? el.querySelector("source")?.getAttribute("src") ?? "";
      return media(src, o);
    }
    case "iframe":
    case "embed": {
      const src = el.getAttribute("src") ?? "";
      o.note?.("embed", src);
      return SAFE_URL.test(src) ? [{ type: "paragraph", content: [{ type: "text", text: src, marks: [linkMark(src)] }] }] : [];
    }
    case "form":
    case "nav":
      o.note?.(tag === "form" ? "form" : "navigation");
      return [];
    case "div":
      if (hasClass(el, "column-list")) return columns(el, o);
      // A page of this app, saved from a browser.
      if (el.hasAttribute("data-nested")) {
        const content = blocks();
        return content.length ? [{ type: "nestedBlock", content }] : [];
      }
      return blocks();
    default:
      // div, section, article, p, header, footer, main, aside, center, address, dd…: their content as blocks.
      return blocks();
  }
}

/** Whether an element, or one around it, is what is looked for (closest() reads its selector again for each of them). */
function within(el: HTMLElement, wanted: (el: HTMLElement) => boolean): boolean {
  for (let p: Node | null = el; p instanceof HTMLElement; p = p.parentNode) if (wanted(p)) return true;
  return false;
}

/** An equation of KaTeX or MathML, from the LaTeX it keeps in an <annotation>: a block when it is shown on its own. */
function equation(el: HTMLElement): ProseMirrorNode[] {
  const annotation = el.querySelectorAll("annotation").find((a) => /tex/i.test(a.getAttribute("encoding") ?? ""));
  const latex = (annotation?.text ?? "").trim();
  if (!latex) return [{ type: "text", text: el.text.replace(/\s+/g, " ") }].filter((n) => n.text.trim());
  const display =
    el.getAttribute("display") === "block" ||
    within(el, (p) => hasClass(p, "katex-display") || (tagOf(p) === "figure" && hasClass(p, "equation"))) ||
    !!el.querySelector("math[display=block]");
  return [{ type: display ? "mathBlock" : "mathInline", attrs: { latex } }];
}

function anchor(el: HTMLElement, marks: Mark[], o: Opts): ProseMirrorNode[] {
  const href = (el.getAttribute("href") ?? "").trim();
  if (!href || href.startsWith("#") || /^(javascript|data|vbscript):/i.test(href)) return convert(el.childNodes, marks, o);
  if (SAFE_URL.test(href)) return convert(el.childNodes, [...marks.filter((m) => m.type !== "link"), linkMark(href)], o);
  // A link to another file of the import.
  const page = o.links?.page(href, false);
  if (page) {
    const images = convert(el.childNodes, [], o).filter((n) => n.type === "image");
    return [{ type: "pageLink", attrs: { pageId: page.id, title: page.title } }, ...images];
  }
  const file = o.links?.file(href, false);
  if (file) {
    const inner = convert(el.childNodes, [...marks.filter((m) => m.type !== "link"), linkMark(file.url)], o);
    return inner.length ? inner : [{ type: "text", text: file.name, marks: [linkMark(file.url)] }];
  }
  return convert(el.childNodes, marks, o);
}

/** A file of the import as a block: an image, a video, a sound, or the file. */
function fileBlock(file: ImportedFile, alt = ""): ProseMirrorNode {
  if (IMAGE_TYPES.test(file.mimeType)) return { type: "image", attrs: { src: file.url, alt: alt || null } };
  if (VIDEO_TYPES.test(file.mimeType)) return { type: "video", attrs: { src: file.url } };
  if (isPlayableAudio(file.mimeType, file.name)) return { type: "audio", attrs: { src: file.url, name: file.name } };
  return { type: "fileAttachment", attrs: { url: file.url, name: file.name, size: file.size, mimeType: file.mimeType } };
}

function image(src: string, alt: string, o: Opts): ProseMirrorNode[] {
  src = src.trim();
  if (!src) return [];
  if (/^https?:\/\//i.test(src)) return [{ type: "image", attrs: { src, alt: alt || null } }];
  const data = /^data:([\w./+-]+);base64,(.*)$/s.exec(src);
  if (data) {
    const file = o.dataFile?.(data[1]!.toLowerCase(), Buffer.from(data[2]!, "base64"));
    return file ? [fileBlock(file, alt)] : [];
  }
  if (SAFE_URL.test(src)) return [{ type: "image", attrs: { src, alt: alt || null } }];
  const file = o.links?.file(src, false);
  return file ? [fileBlock(file, alt)] : [];
}

function media(src: string, o: Opts): ProseMirrorNode[] {
  src = src.trim();
  if (!src) return [];
  if (/^https?:\/\//i.test(src)) return [{ type: "paragraph", content: [{ type: "text", text: src, marks: [linkMark(src)] }] }];
  const file = SAFE_URL.test(src) ? null : o.links?.file(src, false);
  return file ? [fileBlock(file)] : [];
}

/** The box an item of a list starts with, when it is a task: in the item itself, not in a list inside it. */
function checkbox(li: HTMLElement): HTMLElement | null {
  const isBox = (n: HTMLElement) => tagOf(n) === "input" && n.getAttribute("type")?.toLowerCase() === "checkbox";
  for (const c of li.childNodes) {
    if (!(c instanceof HTMLElement)) continue;
    const tag = tagOf(c);
    if (isBox(c) || (tag === "div" && hasClass(c, "checkbox"))) return c;
    const inside = tag === "label" || tag === "p" ? c.childNodes.find((n): n is HTMLElement => n instanceof HTMLElement && isBox(n)) : undefined;
    if (inside) return inside;
  }
  return null;
}

function list(el: HTMLElement, ordered: boolean, o: Opts): ProseMirrorNode[] {
  const items = el.childNodes.filter((c): c is HTMLElement => c instanceof HTMLElement && c.rawTagName?.toLowerCase() === "li");
  // Toggle lists of other tools' exports hold a <details> per item.
  if (hasClass(el, "toggle")) return items.flatMap((li) => toBlocks(convert(li.childNodes, [], o)));
  const task = hasClass(el, "to-do-list") || (items.length > 0 && items.every((li) => checkbox(li)));
  const out = items.map((li): ProseMirrorNode => {
    let checked = false;
    if (task) {
      const box = checkbox(li);
      checked = !!box && (box.hasAttribute("checked") || hasClass(box, "checkbox-on"));
      box?.remove();
    }
    let content = toBlocks(convert(li.childNodes, [], o));
    if (content[0]?.type !== "paragraph") content = [{ type: "paragraph" }, ...content];
    return { type: task ? "taskItem" : "listItem", ...(task ? { attrs: { checked } } : {}), content };
  });
  if (!out.length) return [];
  const start = Number.parseInt(el.getAttribute("start") ?? "1", 10);
  return [
    {
      type: task ? "taskList" : ordered ? "orderedList" : "bulletList",
      ...(ordered && !task ? { attrs: { start: Number.isFinite(start) ? start : 1, type: null } } : {}),
      content: out,
    },
  ];
}

/** The rows of a table, without those of a table inside one of its cells. */
function tableRows(el: HTMLElement): HTMLElement[] {
  const out: HTMLElement[] = [];
  const stack: Node[] = [el];
  while (stack.length) {
    const node = stack.pop()!;
    if (!(node instanceof HTMLElement) || (node !== el && tagOf(node) === "table")) continue;
    if (tagOf(node) === "tr") out.push(node);
    for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]!);
  }
  return out;
}

function table(el: HTMLElement, o: Opts): ProseMirrorNode[] {
  const rows = tableRows(el);
  if (!rows.length) return [];
  const cells = rows.map((tr) =>
    tr.childNodes
      .filter((c): c is HTMLElement => c instanceof HTMLElement && /^t[hd]$/i.test(c.rawTagName ?? ""))
      .map((cell) => {
        // Cells hold paragraphs: lists and other blocks become their lines of text.
        const blocks = toBlocks(convert(cell.childNodes, [], o)).flatMap(flattenToParagraphs);
        return { header: cell.rawTagName.toLowerCase() === "th", content: blocks.length ? blocks : [{ type: "paragraph" }] };
      }),
  );
  let width = 1;
  let held = 0;
  for (const r of cells) {
    width = Math.max(width, r.length);
    held += r.length;
  }
  // Rows too uneven to make a table of, in this table or with those before it: their texts, one after the other.
  const blank = width * cells.length - held;
  if (blank > o.blankCells) return cells.flatMap((r) => r.flatMap((c) => c.content.filter((p) => p.content?.length)));
  o.blankCells -= blank;
  return [
    {
      type: "table",
      content: cells.map((r) => ({
        type: "tableRow",
        content: Array.from({ length: width }, (_, i) => {
          const c = r[i] ?? { header: false, content: [{ type: "paragraph" }] };
          return { type: c.header ? "tableHeader" : "tableCell", attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: c.content };
        }),
      })),
    },
  ];
}

function flattenToParagraphs(n: ProseMirrorNode): ProseMirrorNode[] {
  if (n.type === "paragraph") return [n];
  if (n.type === "heading") return [{ type: "paragraph", ...(n.content ? { content: n.content } : {}) }];
  if (n.type === "codeBlock") return n.content ? [{ type: "paragraph", content: n.content }] : [];
  if (n.type === "mathBlock") return [{ type: "paragraph", content: [{ type: "mathInline", attrs: n.attrs ?? {} }] }];
  return (n.content ?? []).flatMap(flattenToParagraphs);
}

function figure(el: HTMLElement, o: Opts): ProseMirrorNode[] {
  if (hasClass(el, "callout")) {
    // An icon, then the text: a callout.
    const divs = el.childNodes.filter((c): c is HTMLElement => c instanceof HTMLElement);
    const iconEl = divs.length > 1 ? divs[0]! : null;
    const emoji = iconEl?.text.trim() ?? "";
    const rest = iconEl ? el.childNodes.filter((c) => c !== iconEl) : el.childNodes;
    const content = toBlocks(convert(rest, [], o));
    return [
      {
        type: "callout",
        attrs: { emoji: leadingEmoji(emoji) ?? (iconEl ? CALLOUT_EMOJI : "") },
        content: content.length ? content : [{ type: "paragraph" }],
      },
    ];
  }
  const caption = el.querySelector("figcaption")?.text.trim() ?? "";
  const img = el.querySelector("img");
  if (img) {
    const nodes = image(img.getAttribute("src") ?? "", caption || img.getAttribute("alt") || "", o);
    if (nodes.length) return nodes;
    // An image missing from the export: the link around it may point to the file.
    const href = img.closest("a")?.getAttribute("href");
    if (href) return toBlocks(anchor(img.closest("a")!, [], o));
    return [];
  }
  const bookmark = el.querySelector("a.bookmark");
  if (bookmark) {
    const href = bookmark.getAttribute("href") ?? "";
    const label = bookmark.querySelector(".bookmark-title")?.text.trim() || href;
    return SAFE_URL.test(href) ? [{ type: "paragraph", content: [{ type: "text", text: label, marks: [linkMark(href)] }] }] : [];
  }
  // A file block of an export (<figure><div class="source"><a href="recording.m4a">): a sound plays in an audio block.
  const source = el.querySelector("div.source > a");
  const href = (source?.getAttribute("href") ?? "").trim();
  const file = href && !SAFE_URL.test(href) ? o.links?.file(href, false) : null;
  if (file && isPlayableAudio(file.mimeType, file.name)) return [{ type: "audio", attrs: { src: file.url, name: file.name } }];
  return toBlocks(
    convert(
      el.childNodes.filter((c) => !(c instanceof HTMLElement && c.rawTagName?.toLowerCase() === "figcaption")),
      [],
      o,
    ),
  );
}

function columns(el: HTMLElement, o: Opts): ProseMirrorNode[] {
  const cols = el.childNodes
    .filter((c): c is HTMLElement => c instanceof HTMLElement)
    .map((c) => toBlocks(convert(c.childNodes, [], o)))
    .filter((c) => c.length);
  if (cols.length < 2) return cols.flat();
  return [{ type: "columns", content: cols.map((content) => ({ type: "column", content })) }];
}

/** Inline content only: blocks inside (an image in a heading) give their text. */
function toInline(nodes: ProseMirrorNode[]): ProseMirrorNode[] {
  const flat = nodes.flatMap((n): ProseMirrorNode[] => (INLINE_TYPES.has(n.type) ? [n] : n.type === "image" ? [] : toInline(n.content ?? [])));
  return trimInline(flat);
}

/** Runs of inline nodes become paragraphs; spaces at their ends go. */
export function toBlocks(nodes: ProseMirrorNode[]): ProseMirrorNode[] {
  const out: ProseMirrorNode[] = [];
  let run: ProseMirrorNode[] = [];
  const flush = () => {
    const content = trimInline(run);
    run = [];
    if (content.length) out.push({ type: "paragraph", content });
  };
  for (const n of nodes) {
    if (INLINE_TYPES.has(n.type)) run.push(n);
    else {
      flush();
      out.push(n);
    }
  }
  flush();
  return out;
}

function trimInline(nodes: ProseMirrorNode[]): ProseMirrorNode[] {
  const out = nodes.map((n) => ({ ...n }));
  // Spaces after a line break or another space go, as browsers show them.
  for (let i = 0; i < out.length; i++) {
    const n = out[i]!;
    if (n.type !== "text") continue;
    const prev = out[i - 1];
    if (!prev || prev.type === "hardBreak" || (prev.type === "text" && /\s$/.test(prev.text ?? ""))) n.text = n.text!.replace(/^ +/, "");
  }
  for (let i = out.length - 1; i >= 0; i--) {
    const n = out[i]!;
    if (n.type === "text") {
      n.text = n.text!.trimEnd();
      if (n.text) break;
    } else break;
  }
  return out.filter((n) => n.type !== "text" || n.text);
}
