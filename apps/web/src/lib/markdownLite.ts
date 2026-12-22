// A small, safe Markdown reader for text written by programs (a plugin's chat answers, previews): it turns text into a
// tree of plain data, which components/Markdown.tsx draws as React elements. It never produces HTML, and what it does
// not understand stays text: raw HTML, scripts, addresses with a scheme other than http, https or mailto, images.
//
// Supported: headings, paragraphs (single line breaks are kept), nested bullet, numbered and to-do lists, quotes,
// fenced code, pipe tables, rules, bold, italics, strikethrough, inline code, links, citations such as [2] or [1, 3].
// Not supported: reference-style links, footnotes, setext headings, indented code, raw HTML.

/** Where a link goes. Anything else than these three is not a link: it stays text. */
export type LinkTarget =
  /** `url` is the normalised address; `host` (with its port) is what the reader is shown beside the link. */
  | { kind: "external"; url: string; host: string }
  | { kind: "mail"; address: string }
  /** A page of this server: `href` is its path ("/page/<id>", with a query or anchor if the address had one). */
  | { kind: "page"; id: string; href: string };

export type Inline =
  | { type: "text"; text: string }
  | { type: "br" }
  | { type: "code"; text: string }
  | { type: "strong" | "em" | "del"; children: Inline[] }
  | { type: "link"; target: LinkTarget; children: Inline[] }
  /** An image is never loaded: it is drawn as a labelled link (`target` null: only its label, as text). */
  | { type: "image"; alt: string; target: LinkTarget | null }
  /** A page cited by its number: [2] is numbers [2], [1, 3] is [1, 3]; `raw` is the text as written. */
  | { type: "cite"; numbers: number[]; raw: string };

export type Align = "left" | "center" | "right" | null;

export interface ListItem {
  /** For to-do items ("[ ] " or "[x] "): whether it is done; null for the others. */
  checked: boolean | null;
  children: Block[];
}

export type Block =
  | { type: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; children: Inline[] }
  | { type: "paragraph"; children: Inline[] }
  /** `tight`: no blank line between the items, so their paragraphs are drawn without space around them. */
  | { type: "list"; ordered: boolean; start: number; tight: boolean; items: ListItem[] }
  | { type: "quote"; children: Block[] }
  | { type: "code"; lang: string; text: string }
  | { type: "table"; align: Align[]; header: Inline[][]; rows: Inline[][][] }
  | { type: "rule" };

export interface ParseOptions {
  /** The address of this site ("https://notes.example"): its page addresses become links to pages. */
  origin?: string;
}

/** Nesting of quotes and lists, and of emphasis and links, beyond which the rest stays text. */
const MAX_DEPTH = 6;
/** A line of text longer than this is shown as it is (the reader would scan it for every opening mark). */
const MAX_INLINE = 20_000;

// ---------------------------------------------------------------------------------------------------------------------
// Links

const PAGE_PATH = /^\/page\/([A-Za-z0-9_-]{1,64})((?:[?#][A-Za-z0-9_\-.~!$&'()*+,;=:@/?%#]*)?)$/;
const MAIL = /^mailto:([A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24})$/i;
const UNSAFE_CHARS = /[\s\u0000-\u001f\u007f-\u009f\u2028\u2029\\]/;

/**
 * What an address in a text may be: an http or https address (without a user name or password), an e-mail address
 * ("mailto:"), or a page of this server ("/page/<id>", or the same behind `origin`). Everything else, whatever it looks
 * like (javascript:, data:, file:, a relative path, an address with spaces or control characters), is null.
 */
export function classifyLink(address: string, origin?: string): LinkTarget | null {
  const raw = address.trim();
  if (!raw || raw.length > 2048 || UNSAFE_CHARS.test(raw)) return null;
  const page = PAGE_PATH.exec(raw);
  if (page) return { kind: "page", id: page[1]!, href: `/page/${page[1]}${page[2]}` };
  const mail = MAIL.exec(raw);
  if (mail) return { kind: "mail", address: mail[1]! };
  if (!/^https?:\/\/[^/?#]/i.test(raw)) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if ((url.protocol !== "http:" && url.protocol !== "https:") || !url.hostname || url.username || url.password) return null;
  if (origin && url.origin === origin) {
    const own = PAGE_PATH.exec(url.pathname + url.search + url.hash);
    if (own) return { kind: "page", id: own[1]!, href: `/page/${own[1]}${own[2]}` };
  }
  return { kind: "external", url: url.href, host: url.host };
}

// ---------------------------------------------------------------------------------------------------------------------
// Inline text

const PUNCTUATION = /[!-/:-@[-`{-~]/;
const isSpace = (c: string | undefined) => c === undefined || /\s/.test(c);
const isWord = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
const CITE = /\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\]/y;

/** Plain text of some inline nodes (an image's alternative text, a link's label). */
export function inlineText(nodes: Inline[]): string {
  return nodes
    .map((n) => {
      switch (n.type) {
        case "text":
        case "code":
          return n.text;
        case "br":
          return " ";
        case "strong":
        case "em":
        case "del":
        case "link":
          return inlineText(n.children);
        case "image":
          return n.alt;
        case "cite":
          return n.raw;
      }
    })
    .join("");
}

/** Text with its line breaks, for what is too long or too deep to read. */
function plain(text: string): Inline[] {
  const out: Inline[] = [];
  text.split("\n").forEach((line, i) => {
    if (i) out.push({ type: "br" });
    if (line) out.push({ type: "text", text: line });
  });
  return out;
}

interface Scan {
  s: string;
  /** Position of each "[" that has a matching "]" → the position of that "]". */
  brackets: Map<number, number>;
  /** Marks for which a search for a closing mark failed: from this position on, none will be found either. */
  noClose: Map<string, number>;
  options: ParseOptions;
}

/** Where each "[" closes, found in one pass (backslashes and code spans are skipped). */
function matchBrackets(s: string): Map<number, number> {
  const out = new Map<number, number>();
  const open: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\") i++;
    else if (c === "`") i = endOfCode(s, i) - 1;
    else if (c === "[") open.push(i);
    else if (c === "]") {
      const from = open.pop();
      if (from !== undefined) out.set(from, i);
    }
  }
  return out;
}

/** The position right after the code span that starts at `i` (a run of backticks), or -1 when it never closes. */
function closeOfCode(s: string, i: number): number {
  let n = 1;
  while (s[i + n] === "`") n++;
  for (let j = i + n; j < s.length; j++) {
    if (s[j] !== "`") continue;
    let m = 1;
    while (s[j + m] === "`") m++;
    if (m === n) return j + m;
    j += m - 1;
  }
  return -1;
}

/** The position after the code span that starts at `i`, or after its run of backticks when it never closes. */
function endOfCode(s: string, i: number): number {
  const end = closeOfCode(s, i);
  if (end >= 0) return end;
  let n = 1;
  while (s[i + n] === "`") n++;
  return i + n;
}

/** Position of the mark closing the one opened before `from`, or -1. */
function findClose(scan: Scan, from: number, delim: string): number {
  const { s } = scan;
  const failed = scan.noClose.get(delim);
  if (failed !== undefined && from >= failed) return -1;
  const mark = delim[0]!;
  for (let j = from; j < s.length; j++) {
    const c = s[j];
    if (c === "\\") j++;
    else if (c === "`") j = endOfCode(s, j) - 1;
    else if (c === mark && j > from && !isSpace(s[j - 1])) {
      let run = 1;
      while (s[j + run] === mark) run++;
      if (delim === "~~") {
        if (run === 2) return j;
      } else if (run >= delim.length) {
        // A longer run closes with its last marks (**a *b***).
        const at = delim.length === 1 && run > 1 ? -1 : j + run - delim.length;
        if (at >= 0 && !(mark === "_" && isWord(s[at + delim.length]))) return at;
      }
      j += run - 1;
    } else if (c === mark) {
      while (s[j + 1] === mark) j++;
    }
  }
  scan.noClose.set(delim, Math.min(failed ?? Infinity, from));
  return -1;
}

interface Bracketed {
  label: string;
  dest: string;
  end: number;
}

/** "[label](address "title")" starting at the "[" at `at`: the label, the address and the position after ")". */
function bracketed(scan: Scan, at: number): Bracketed | null {
  const { s } = scan;
  const close = scan.brackets.get(at);
  if (close === undefined || s[close + 1] !== "(") return null;
  let k = close + 2;
  while (s[k] === " " || s[k] === "\t") k++;
  let dest: string;
  if (s[k] === "<") {
    const end = s.indexOf(">", k + 1);
    if (end < 0 || s.slice(k, end).includes("\n")) return null;
    dest = s.slice(k + 1, end);
    k = end + 1;
  } else {
    const start = k;
    let depth = 0;
    while (k < s.length && k - start < 2100 && !/\s/.test(s[k]!)) {
      const c = s[k];
      if (c === "\\") k++;
      else if (c === "(") depth++;
      else if (c === ")") {
        if (!depth) break;
        depth--;
      }
      k++;
    }
    dest = s.slice(start, k);
  }
  while (s[k] === " " || s[k] === "\t" || s[k] === "\n") k++;
  // An optional title, which is dropped.
  if (s[k] === '"' || s[k] === "'") {
    const end = s.indexOf(s[k]!, k + 1);
    if (end < 0) return null;
    k = end + 1;
    while (s[k] === " " || s[k] === "\t") k++;
  }
  if (s[k] !== ")") return null;
  return { label: s.slice(at + 1, close), dest: dest.replace(/\\([!-/:-@[-`{-~])/g, "$1"), end: k + 1 };
}

/** Trailing marks that belong to the sentence around an address, not to the address. */
function trimAddress(url: string): string {
  let end = url.length;
  for (;;) {
    const c = url[end - 1];
    if (c && ".,;:!?'\"*_~".includes(c)) end--;
    else if (c === ")" && count(url.slice(0, end), ")") > count(url.slice(0, end), "(")) end--;
    else if (c === "]" && count(url.slice(0, end), "]") > count(url.slice(0, end), "[")) end--;
    else break;
  }
  return url.slice(0, end);
}

const count = (s: string, c: string) => s.split(c).length - 1;

/** Reads the marks inside a line of text or a table cell. `noLinks`: inside a link's label, where nothing links. */
function inline(s: string, depth: number, noLinks: boolean, options: ParseOptions): Inline[] {
  if (depth > MAX_DEPTH || s.length > MAX_INLINE) return plain(s);
  const scan: Scan = { s, brackets: matchBrackets(s), noClose: new Map(), options };
  const out: Inline[] = [];
  let buf = "";
  const flush = () => {
    if (buf) out.push({ type: "text", text: buf });
    buf = "";
  };
  let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    if (c === "\\") {
      const next = s[i + 1];
      if (next !== undefined && PUNCTUATION.test(next)) {
        buf += next;
        i += 2;
      } else if (next === "\n") {
        flush();
        out.push({ type: "br" });
        i += 2;
      } else {
        buf += c;
        i++;
      }
    } else if (c === "\n") {
      buf = buf.replace(/ +$/, "");
      flush();
      out.push({ type: "br" });
      i++;
    } else if (c === "`") {
      const end = closeOfCode(s, i);
      let n = 1;
      while (s[i + n] === "`") n++;
      if (end >= 0) {
        let code = s.slice(i + n, end - n).replace(/\n/g, " ");
        if (code.length > 2 && code.startsWith(" ") && code.endsWith(" ") && code.trim()) code = code.slice(1, -1);
        flush();
        out.push({ type: "code", text: code });
        i = end;
      } else {
        buf += "`".repeat(n);
        i += n;
      }
    } else if (c === "!" && s[i + 1] === "[") {
      const found = bracketed(scan, i + 1);
      if (found) {
        flush();
        const alt = inlineText(inline(found.label, depth + 1, true, options));
        out.push({ type: "image", alt, target: noLinks ? null : classifyLink(found.dest, options.origin) });
        i = found.end;
      } else {
        buf += c;
        i++;
      }
    } else if (c === "[" && !noLinks) {
      const found = bracketed(scan, i);
      if (found) {
        const target = classifyLink(found.dest, options.origin);
        if (target) {
          flush();
          const label = inline(found.label, depth + 1, true, options);
          out.push({ type: "link", target, children: label.length ? label : [{ type: "text", text: found.dest.trim() }] });
        } else {
          // An address that may not be followed: the whole link stays as it was written.
          buf += s.slice(i, found.end);
        }
        i = found.end;
        continue;
      }
      CITE.lastIndex = i;
      const cite = CITE.exec(s);
      if (cite && s[i + cite[0].length] !== "(") {
        flush();
        out.push({ type: "cite", numbers: cite[1]!.split(/\s*,\s*/).map(Number), raw: cite[0] });
        i += cite[0].length;
      } else {
        buf += c;
        i++;
      }
    } else if (c === "<" && !noLinks) {
      const end = s.indexOf(">", i + 1);
      const inner = end > 0 && end - i < 2050 ? s.slice(i + 1, end) : "";
      const target = inner && /^(https?:\/\/|mailto:)/i.test(inner) ? classifyLink(inner, options.origin) : null;
      if (target) {
        flush();
        out.push({ type: "link", target, children: [{ type: "text", text: inner.replace(/^mailto:/i, "") }] });
        i = end + 1;
      } else {
        buf += c;
        i++;
      }
    } else if ((c === "h" || c === "H") && !noLinks && !isWord(s[i - 1]) && /^https?:\/\//i.test(s.slice(i, i + 8))) {
      const match = /^[^\s<>]+/.exec(s.slice(i, i + 2048))!;
      const address = trimAddress(match[0]);
      const target = classifyLink(address, options.origin);
      if (target && target.kind !== "mail") {
        flush();
        out.push({ type: "link", target, children: [{ type: "text", text: address }] });
        i += address.length;
      } else {
        buf += c;
        i++;
      }
    } else if (c === "*" || c === "_" || c === "~") {
      let run = 1;
      while (s[i + run] === c) run++;
      const delim = c === "~" ? (run === 2 ? "~~" : "") : c.repeat(Math.min(run, 3));
      const after = s[i + delim.length];
      const opens = delim && !isSpace(after) && !(c === "_" && isWord(s[i - 1]));
      const close = opens ? findClose(scan, i + delim.length, delim) : -1;
      if (close < 0) {
        buf += s.slice(i, i + run);
        i += run;
      } else {
        flush();
        const children = inline(s.slice(i + delim.length, close), depth + 1, noLinks, options);
        if (delim === "~~") out.push({ type: "del", children });
        else if (delim.length === 1) out.push({ type: "em", children });
        else if (delim.length === 2) out.push({ type: "strong", children });
        else out.push({ type: "strong", children: [{ type: "em", children }] });
        i = close + delim.length;
      }
    } else {
      buf += c;
      i++;
    }
  }
  flush();
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Blocks

const FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s`]*)[^`]*$/;
const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const QUOTE = /^ {0,3}>/;
const ITEM = /^( *)([-+*]|\d{1,9}[.)])(?:( +)(.*)|)$/;
const DELIMITER = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
const TASK = /^\[([ xX])\][ \t]+/;

const indentOf = (line: string) => line.length - line.trimStart().length;
const blank = (line: string) => !line.trim();

interface Marker {
  indent: number;
  ordered: boolean;
  number: number;
  /** Width of the mark and its spaces: where the item's text starts, relative to the mark's indent. */
  width: number;
  text: string;
}

function marker(line: string): Marker | null {
  const m = ITEM.exec(line);
  if (!m) return null;
  // "-" alone is an empty item; five or more spaces after the mark: the text is indented code, whose first space counts.
  const gap = Math.min(Math.max((m[3] ?? "").length, 1), 4);
  return {
    indent: m[1]!.length,
    ordered: /\d/.test(m[2]!),
    number: /\d/.test(m[2]!) ? parseInt(m[2]!, 10) : 0,
    width: m[2]!.length + gap,
    text: m[4] ?? "",
  };
}

/** Cells of a table row: split at the "|" that are not escaped and not in a code span. */
function cells(line: string): string[] {
  const body = line.trim().replace(/^\|/, "");
  const out: string[] = [];
  let cell = "";
  let end = 0;
  for (let i = 0; i < body.length; i++) {
    const c = body[i]!;
    if (c === "\\" && body[i + 1] === "|") {
      cell += "|";
      i++;
    } else if (c === "`") {
      end = endOfCode(body, i);
      cell += body.slice(i, end);
      i = end - 1;
    } else if (c === "|") {
      out.push(cell.trim());
      cell = "";
    } else cell += c;
  }
  if (cell.trim() || !/\|[ \t]*$/.test(body)) out.push(cell.trim());
  return out;
}

const startsTable = (lines: string[], i: number) => {
  const header = lines[i]!;
  const next = lines[i + 1];
  if (next === undefined || !header.includes("|") || !DELIMITER.test(next)) return false;
  const columns = cells(next).length;
  // A table of one column needs its pipes: "---" alone is a rule.
  return columns === cells(header).length && (columns > 1 || next.includes("|"));
};

/** Whether this line starts a block other than a paragraph (so it ends the paragraph before it). */
function interrupts(lines: string[], i: number): boolean {
  const line = lines[i]!;
  if (FENCE.test(line) || HEADING.test(line) || QUOTE.test(line) || RULE.test(line)) return true;
  const item = marker(line);
  // Only a list that starts at 1 may interrupt a paragraph: "In 2024. Then" is no list.
  if (item && item.text.trim() && (!item.ordered || item.number === 1)) return true;
  return startsTable(lines, i);
}

function parseBlocks(lines: string[], depth: number, options: ParseOptions): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (blank(line)) {
      i++;
      continue;
    }

    const fence = FENCE.exec(line);
    if (fence) {
      const mark = fence[1]!;
      const indent = indentOf(line);
      const close = new RegExp(`^ {0,3}${mark[0] === "`" ? "`" : "~"}{${mark.length},}[ \\t]*$`);
      const body: string[] = [];
      i++;
      while (i < lines.length && !close.test(lines[i]!)) {
        body.push(lines[i]!.replace(new RegExp(`^ {0,${indent}}`), ""));
        i++;
      }
      // A fence that never closes (an answer still being written) runs to the end, without the blank lines there.
      if (i >= lines.length) while (body.length && blank(body[body.length - 1]!)) body.pop();
      i++;
      blocks.push({ type: "code", lang: /^[\w+#.-]{1,30}$/.test(fence[2]!) ? fence[2]! : "", text: body.join("\n") });
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1]!.length as 1, children: inline(heading[2]!, 0, false, options) });
      i++;
      continue;
    }

    if (RULE.test(line)) {
      blocks.push({ type: "rule" });
      i++;
      continue;
    }

    if (QUOTE.test(line) && depth < MAX_DEPTH) {
      const inner: string[] = [];
      while (i < lines.length && !blank(lines[i]!)) {
        const current = lines[i]!;
        if (QUOTE.test(current)) inner.push(current.replace(/^ {0,3}> ?/, ""));
        // A line that continues the paragraph the quote ends with.
        else if (!blank(inner[inner.length - 1] ?? "") && !interrupts(lines, i)) inner.push(current);
        else break;
        i++;
      }
      blocks.push({ type: "quote", children: parseBlocks(inner, depth + 1, options) });
      continue;
    }

    if (startsTable(lines, i)) {
      const header = cells(line);
      const align = cells(lines[i + 1]!).map((d): Align => {
        const left = d.startsWith(":");
        const right = d.endsWith(":");
        return left && right ? "center" : right ? "right" : left ? "left" : null;
      });
      i += 2;
      const rows: Inline[][][] = [];
      while (i < lines.length && !blank(lines[i]!) && lines[i]!.includes("|") && !FENCE.test(lines[i]!) && !QUOTE.test(lines[i]!)) {
        const row = cells(lines[i]!);
        rows.push(header.map((_, c) => inline(row[c] ?? "", 0, false, options)));
        i++;
      }
      blocks.push({ type: "table", align, header: header.map((h) => inline(h, 0, false, options)), rows });
      continue;
    }

    const first = marker(line);
    if (first && depth < MAX_DEPTH) {
      const [list, next] = parseList(lines, i, first, depth, options);
      blocks.push(list);
      i = next;
      continue;
    }

    // A paragraph: lines up to a blank line or the start of another block.
    const text: string[] = [line.trim()];
    i++;
    while (i < lines.length && !blank(lines[i]!) && !interrupts(lines, i)) text.push(lines[i++]!.trim());
    blocks.push({ type: "paragraph", children: inline(text.join("\n"), 0, false, options) });
  }
  return blocks;
}

/** A list starting at `lines[start]`: the list, and the index of the line after it. */
function parseList(lines: string[], start: number, first: Marker, depth: number, options: ParseOptions): [Block, number] {
  const items: ListItem[] = [];
  let tight = true;
  let i = start;
  while (i < lines.length) {
    const m = marker(lines[i]!);
    // Items of the same list start at the same indent (one more space is tolerated), with the same kind of mark.
    if (!m || m.ordered !== first.ordered || m.indent < first.indent || m.indent >= first.indent + 2) break;
    if (RULE.test(lines[i]!)) break;
    const body = [m.text];
    let j = i + 1;
    for (; j < lines.length; j++) {
      const line = lines[j]!;
      if (blank(line)) {
        // Blank lines stay in the item when what follows is indented under it.
        let k = j;
        while (k < lines.length && blank(lines[k]!)) k++;
        if (k < lines.length && indentOf(lines[k]!) >= first.indent + 2) {
          body.push("");
          continue;
        }
        break;
      }
      if (indentOf(line) >= first.indent + 2) {
        body.push(line.slice(Math.min(indentOf(line), m.indent + m.width)));
      } else if (!blank(body[body.length - 1]!) && !interrupts(lines, j) && !marker(line)) {
        // Lazy continuation of the item's paragraph.
        body.push(line.trim());
      } else break;
    }
    const task = TASK.exec(body[0]!);
    if (task) body[0] = body[0]!.slice(task[0].length);
    items.push({ checked: task ? task[1] !== " " : null, children: parseBlocks(body, depth + 1, options) });
    // Blank lines between two items (not inside one) make the list loose.
    let k = j;
    while (k < lines.length && blank(lines[k]!)) k++;
    if (k > j && k < lines.length) {
      const nextMarker = marker(lines[k]!);
      if (nextMarker && nextMarker.ordered === first.ordered && nextMarker.indent >= first.indent && nextMarker.indent < first.indent + 2) {
        tight = false;
        j = k;
      }
    }
    if (body.some((b, n) => n > 0 && blank(b) && body.slice(n + 1).some((r) => !blank(r)))) tight = false;
    i = j;
  }
  return [{ type: "list", ordered: first.ordered, start: first.ordered ? first.number : 1, tight, items }, i];
}

/** Reads a text as Markdown (see the top of this file for what is understood). Never throws. */
export function parseMarkdown(text: string, options: ParseOptions = {}): Block[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(/^[ \t]+/, (tabs) => tabs.replace(/\t/g, "    ")));
  return parseBlocks(lines, 0, options);
}
