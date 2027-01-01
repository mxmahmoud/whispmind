import type { ProseMirrorNode } from "./collab.js";
import { dateWords, writtenDate } from "./markdown-in.js";
import { calendarSources, calloutEmoji, drawingStrokes, drawingText, drawingToSvg, t as translate } from "@whispmind/shared";

/** How links of an exported page point to the other files of the export. */
export interface MarkdownLinks {
  /** Relative path of an attached file, or null to keep the original address. */
  file: (attachmentId: string) => string | null;
  /** Relative path of another exported page (or database), or null when it isn't in the export. */
  page: (pageId: string) => string | null;
  /** Dates as links that read back as dates, [2027-01-08 09:00](date:2027-01-08T09:00), and not as words alone. */
  dates?: boolean;
}

const ATTACHMENT = /^\/api\/attachments\/([0-9a-f-]{36})/;

/** `cell`: the "|" too, which ends a cell of a table. `dollars`: the "$" too. Two or more "=" or "~" would mark the text after them. */
function escapeText(s: string, cell = false, dollars = false): string {
  return s
    .replace(/[\\`*_[\]<>|$]/g, (sign) => ((sign === "|" && !cell) || (sign === "$" && !dollars) ? sign : `\\${sign}`))
    .replace(/={2,}|~{2,}/g, (signs) => signs.replace(/./g, "\\$&"));
}

/** Link destinations with spaces or parentheses are wrapped in <…> (CommonMark). */
function dest(url: string, cell = false): string {
  const written = /[\s()<>]/.test(url) ? `<${url.replace(/[<>]/g, encodeURIComponent)}>` : url;
  return cell ? written.replace(/[\\|]/g, (sign) => (sign === "|" ? "\\|" : "%5C")) : written;
}

const code = (text: string) => (text.includes("`") ? `\`\` ${text} \`\`` : `\`${text}\``);

/**
 * In a table, "\|" is a "|" wherever it stands. Readers don't agree on "\\|": for GitHub it is a "|" too, for others a backslash and the
 * end of the cell. Code and equations have no sign for a backslash of their own: they are cut here at each "|" that comes right after one
 * (or three…), and the other "|" are escaped, which all of them read alike.
 */
function cellParts(raw: string): string[] {
  const parts: string[] = [];
  let part = "";
  raw.split("|").forEach((piece, i, pieces) => {
    part += piece;
    if (i === pieces.length - 1) return void parts.push(part);
    let end = piece.length;
    while (piece[end - 1] === "\\") end--;
    if ((piece.length - end) % 2 === 0) part += "\\|";
    else {
      parts.push(part);
      part = "";
    }
  });
  return parts;
}

/** Code in a cell: a "|" that it can't hold stands between two pieces of code. */
const cellCode = (text: string) =>
  cellParts(text)
    .map((part) => part && code(part))
    .join("\\|");

/** An equation in a cell: its "\|" is written with its other name. */
const cellMath = (latex: string) => cellParts(latex).reduce((before, after) => `${before.slice(0, -1)}\\Vert${/^[a-z]/i.test(after) ? " " : ""}${after}`);

function fileUrl(url: unknown, links: MarkdownLinks): string {
  const u = String(url ?? "");
  const m = ATTACHMENT.exec(u);
  return (m && links.file(m[1]!)) ?? u;
}

/** `cell`: for a cell of a table, which is one line and ends at the next "|". */
function inline(nodes: ProseMirrorNode[] | undefined, links: MarkdownLinks, cell = false): string {
  return (nodes ?? [])
    .map((n) => {
      if (n.type === "hardBreak") return cell ? "<br>" : "  \n";
      if (n.type === "pageLink" || n.type === "pageMention") {
        const title = String(n.attrs?.title || translate("common.untitled"));
        const target = links.page(String(n.attrs?.pageId ?? ""));
        return target ? `[${escapeText(title, cell)}](${dest(target, cell)})` : escapeText(title, cell);
      }
      if (n.type === "blockMention") {
        // Never the text of the block, which not everybody may read who reads this.
        const label = escapeText(`↗ ${translate("blockRef.label")}`, cell);
        const { target, pageId } = n.attrs ?? {};
        const page = target && pageId ? links.page(String(pageId)) : null;
        return page ? `[${label}](${dest(`${page}#block-${String(target)}`, cell)})` : label;
      }
      if (n.type === "dateMention") {
        const date = String(n.attrs?.date ?? "");
        const words = escapeText(dateWords(date), cell);
        return links.dates && writtenDate(`date:${date}`) ? `[${words}](date:${date})` : words;
      }
      if (n.type === "userMention") return escapeText(`@${String(n.attrs?.name ?? "")}`, cell);
      if (n.type === "mathInline") {
        if (!n.attrs?.latex) return "";
        const latex = String(n.attrs.latex)
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
          .join(" ");
        return `$${cell ? cellMath(latex) : latex}$`;
      }
      if (n.type === "image") return `![${escapeText(String(n.attrs?.alt ?? ""), cell)}](${dest(fileUrl(n.attrs?.src, links), cell)})`;
      if (n.type !== "text") return inline(n.content, links, cell);
      const marks = n.marks ?? [];
      const has = (t: string) => marks.find((m) => m.type === t);
      let t = n.text ?? "";
      if (has("code")) t = cell ? cellCode(t) : code(t);
      // Two "$" in a text would read back as an equation: they are escaped.
      else t = escapeText(t, cell, t.indexOf("$") !== t.lastIndexOf("$"));
      // Keep spaces outside the markers: "** gras**" is not bold in Markdown.
      const wrap = (open: string, close = open) => {
        const inner = t.trim();
        if (!inner) return;
        const start = t.length - t.trimStart().length;
        t = `${t.slice(0, start)}${open}${inner}${close}${t.slice(start + inner.length)}`;
      };
      if (has("bold")) wrap("**");
      if (has("italic")) wrap("_");
      if (has("strike")) wrap("~~");
      if (has("underline")) wrap("<u>", "</u>");
      if (has("highlight")) wrap("==");
      const link = has("link");
      if (link?.attrs?.href) t = `[${t}](${dest(String(link.attrs.href), cell)})`;
      return t;
    })
    .join("");
}

const indent = (text: string, prefix: string) =>
  text
    .split("\n")
    .map((line, i) => (i === 0 ? prefix + line : line ? " ".repeat(prefix.length) + line : line))
    .join("\n");

function cellText(cell: ProseMirrorNode, links: MarkdownLinks): string {
  const lines = (b: ProseMirrorNode): string[] => (b.type === "nestedBlock" ? (b.content ?? []).flatMap(lines) : [inline(b.content, links, true)]);
  return (cell.content ?? []).flatMap(lines).join("<br>").replace(/\n/g, " ");
}

function block(n: ProseMirrorNode, links: MarkdownLinks): string {
  const children = (sep = "\n\n") =>
    (n.content ?? [])
      .map((c) => block(c, links))
      .filter((s) => s !== "")
      .join(sep);
  switch (n.type) {
    case "doc":
      return children();
    case "paragraph":
      return inline(n.content, links);
    case "heading":
      return `${"#".repeat(Math.min(6, Number(n.attrs?.level ?? 1)))} ${inline(n.content, links)}`;
    case "bulletList":
      return (n.content ?? []).map((li) => indent((li.content ?? []).map((c) => block(c, links)).join("\n"), "- ")).join("\n");
    case "orderedList": {
      const start = Number(n.attrs?.start ?? 1);
      return (n.content ?? []).map((li, i) => indent((li.content ?? []).map((c) => block(c, links)).join("\n"), `${start + i}. `)).join("\n");
    }
    case "taskList":
      return (n.content ?? [])
        .map((li) => indent((li.content ?? []).map((c) => block(c, links)).join("\n"), `- [${li.attrs?.checked ? "x" : " "}] `))
        .join("\n");
    case "blockquote":
      return children()
        .split("\n")
        .map((l) => (l ? `> ${l}` : ">"))
        .join("\n");
    case "callout": {
      const emoji = calloutEmoji(n.attrs?.emoji);
      return `${emoji && `${emoji} `}${children()}`
        .split("\n")
        .map((l) => (l ? `> ${l}` : ">"))
        .join("\n");
    }
    // Markdown has no indented paragraphs (four spaces make code): the blocks under a block follow it.
    case "nestedBlock":
      return children();
    case "details": {
      // HTML <details>, which most Markdown readers show as a toggle.
      const [summary, body] = n.content ?? [];
      const inner = body ? block(body, links) : "";
      return `<details>\n<summary>${inline(summary?.content, links)}</summary>\n\n${inner}\n\n</details>`;
    }
    case "codeBlock": {
      const code = (n.content ?? []).map((t) => t.text ?? "").join("");
      let fence = code.includes("```") ? "~~~~" : "```";
      while (code.includes(fence)) fence += "~";
      return `${fence}${n.attrs?.language ?? ""}\n${code}\n${fence}`;
    }
    case "mathBlock":
      return n.attrs?.latex ? `$$\n${String(n.attrs.latex).trim()}\n$$` : "";
    case "horizontalRule":
      return "---";
    case "image": {
      // The caption, in italics under the image.
      const caption = typeof n.attrs?.caption === "string" ? n.attrs.caption.trim() : "";
      return caption ? `${inline([n], links)}\n*${escapeText(caption)}*` : inline([n], links);
    }
    case "table": {
      const rows = (n.content ?? []).map((r) => (r.content ?? []).map((c) => cellText(c, links)));
      if (!rows.length) return "";
      const width = Math.max(...rows.map((r) => r.length));
      const line = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => r[i] ?? "").join(" | ")} |`;
      return [line(rows[0]!), `|${" --- |".repeat(width)}`, ...rows.slice(1).map(line)].join("\n");
    }
    case "fileAttachment":
      return `[📎 ${escapeText(String(n.attrs?.name ?? "file"))}](${dest(fileUrl(n.attrs?.url, links))})`;
    case "pageLink":
    case "pageMention":
      return inline([n], links);
    case "databaseBlock": {
      const id = String(n.attrs?.pageId ?? "");
      const target = id ? links.page(id) : null;
      return target ? `[🗃 ${translate("common.database")}](${dest(target)})` : "";
    }
    case "tableOfContents":
      return "";
    case "video":
      return n.attrs?.src ? `[🎬 ${translate("video.title")}](${dest(fileUrl(n.attrs.src, links))})` : "";
    case "audio":
      return n.attrs?.src ? `[🎧 ${escapeText(String(n.attrs?.name || translate("audio.title")))}](${dest(fileUrl(n.attrs.src, links))})` : "";
    case "drawing":
      // The drawing goes along as an image, inside the file.
      return drawingStrokes(n.attrs?.strokes).length
        ? `![${translate("drawing.title")}](data:image/svg+xml;base64,${Buffer.from(drawingToSvg(n.attrs?.strokes, n.attrs?.height)).toString("base64")})`
        : "";
    // Written out beforehand by inlineSyncedBlocks (synced-blocks.ts), when the reader may see it.
    case "syncedBlock":
      return "";
    case "calendarBlock":
      return calendarSources(n.attrs?.sources)
        .map((s) => links.page(s.databaseId))
        .filter((target): target is string => !!target)
        .map((target) => `[📅 ${translate("common.database")}](${dest(target)})`)
        .join("\n\n");
    default: {
      // Plugin blocks keep a link when their data has one (embeds…).
      if (n.type.startsWith("plugin_")) {
        try {
          const data = JSON.parse(String(n.attrs?.data ?? "{}")) as { url?: unknown; title?: unknown };
          if (typeof data.url === "string") return `[${escapeText(String(data.title || data.url))}](${dest(data.url)})`;
        } catch {
          // Unreadable data: nothing to export.
        }
        return "";
      }
      return n.content ? (n.content.some((c) => c.type === "text") ? inline(n.content, links) : children()) : "";
    }
  }
}

/** Markdown of a page body (ProseMirror JSON). */
export function toMarkdown(doc: ProseMirrorNode | null | undefined, links: MarkdownLinks): string {
  if (!doc) return "";
  return block(doc, links)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** A content with the words that were typed into its drawings in place of these: as Markdown, a drawing is a picture, all in signs that say nothing. */
function withoutDrawings(node: ProseMirrorNode): ProseMirrorNode {
  if (node.type === "drawing") {
    const text = drawingText(node.attrs?.strokes).trim();
    return { type: "paragraph", ...(text ? { content: [{ type: "text", text }] } : {}) };
  }
  return node.content ? { ...node, content: node.content.map(withoutDrawings) } : node;
}

/**
 * A page body as Markdown for a model to read: without the addresses of pages and files, which lead nowhere outside this server.
 * Of a picture stands its description, of a drawing the words in it.
 */
export function toModelMarkdown(doc: ProseMirrorNode | null | undefined): string {
  return (
    toMarkdown(doc && withoutDrawings(doc), { file: () => "", page: () => null })
      // A picture that stands in the page itself has an address as long as the picture is large.
      .replace(/!\[([^\]\n]{0,300})\]\((?:data:[^)\n]*|[^)\n]{0,2048})\)/g, "$1")
      .trim()
  );
}

/** YAML front matter: values are written as JSON, which YAML reads as-is. */
export function frontMatter(fields: Record<string, unknown>): string {
  const lines = Object.entries(fields)
    .filter(([, v]) => v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && !v.length))
    .map(([k, v]) => `${/^[\p{L}_][\p{L}\p{N}_-]*$/u.test(k) ? k : JSON.stringify(k)}: ${JSON.stringify(v)}`);
  return `---\n${lines.join("\n")}\n---\n`;
}
