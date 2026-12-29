import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { BUILTIN_TEMPLATES, LOCALES, placeFault } from "@whispmind/shared";
import type { ProseMirrorNode } from "../src/collab.js";
import { pages } from "../src/db/schema.js";
import { builtinTemplate } from "../src/gallery-builtins.js";
import { parseHtml } from "../src/html-in.js";
import { checkContent, firstNodes, parseMarkdown, parseSentMarkdown, type MarkdownLinks } from "../src/markdown-in.js";
import { blocksToDoc, type BlockTree } from "../src/notion/blocks.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";

/*
 * Content sent as JSON is refused where a block stands in a place that the editor doesn't have for it. That these places are the
 * editor's is what apps/web/test/contentPlaces.test.ts looks at.
 */

type Node = ProseMirrorNode;
const of = (type: string, ...content: Node[]): Node => ({ type, ...(content.length ? { content } : {}) });
const text: Node = { type: "text", text: "x" };
const p = of("paragraph", text);
const doc = (...content: Node[]) => of("doc", ...content);
const why = (content: Node) => {
  try {
    checkContent(content, "u1", 1e9);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
};

describe("a block in a place that it can't have", () => {
  it("is refused with its name and where it stood", () => {
    const refused: [Node, string][] = [
      [doc(p, of("column", p)), '"column" stands only in columns, not at the root of the page'],
      [doc(of("columns", p)), '"columns" holds only column, not "paragraph"'],
      [doc(of("columns")), '"columns" is empty, and needs at least one column'],
      [doc(text), '"text" stands only in a line of text, such as a paragraph, not at the root of the page'],
      [doc(of("userMention")), '"userMention" stands only in a line of text, such as a paragraph, not at the root of the page'],
      [doc(of("columns", of("column", of("hardBreak")))), '"hardBreak" stands only in a line of text, such as a paragraph, not in "column"'],
      [doc(of("paragraph", p)), '"paragraph" is a line of text and holds no "paragraph"'],
      [doc(of("details", of("detailsContent", p))), '"details" holds one detailsSummary and then one detailsContent'],
      [doc(of("details", of("detailsSummary", of("pageLink")), of("detailsContent", p))), '"detailsSummary" holds only plain text, not "pageLink"'],
      [doc(of("bulletList", of("taskItem", p))), '"taskItem" stands only in taskList, not in "bulletList"'],
      [doc(of("bulletList", of("listItem", of("heading", text)))), '"listItem" begins with a paragraph, not with "heading"'],
      [doc(of("callout", doc(p))), '"doc" stands only around all the rest, not in "callout"'],
      [doc(of("callout")), '"callout" is empty, and needs at least one block, such as an empty paragraph'],
      [doc(of("horizontalRule", text)), '"horizontalRule" holds nothing, and "text" was in it'],
      // Words in the place of a list would be lost without a word.
      [doc({ type: "paragraph", content: "Hello" } as unknown as Node), 'the content of "paragraph" has to be a list'],
      [{ type: "doc", content: { 0: p } } as unknown as Node, 'the content of "doc" has to be a list'],
    ];
    for (const [content, reason] of refused) expect(why(content), JSON.stringify(content)).toBe(reason);
  });

  it("is no block of a plugin, nor anything in one", () => {
    const [chess, loose] = [of("plugin_chess__board"), of("plugin_tabs__tabs", of("column", p), text)];
    for (const content of [doc(chess), doc(of("columns", of("column", chess), of("column", loose))), doc(of("paragraph", chess)), doc(of("bulletList", of("listItem", chess, p))), doc(of("details", of("detailsSummary"), of("detailsContent", chess)))])
      expect(why(content), JSON.stringify(content)).toBeNull();
    expect(placeFault("details", ["plugin_chess__board", "detailsSummary"])).not.toBeNull();
  });

  it("is refused by every address that takes JSON, and nothing is written", async () => {
    const app = await makeApp();
    try {
      const boris = await setupAdmin(app);
      const ws = await boris.personalWorkspace();
      const page = await boris.createPage(ws, "Rooms");
      const { database } = (await boris.post("/api/databases", { workspaceId: ws, title: "Bookings" })).json();
      const content = doc(of("column", p));
      const count = () => app.db.select().from(pages).all().length;
      const before = count();
      for (const [method, url, body] of [
        ["PUT", `/api/pages/${page}/content`, { content }],
        ["POST", `/api/pages/${page}/content`, { content }],
        ["POST", "/api/pages", { workspaceId: ws, parentId: null, title: "New", content }],
        ["POST", `/api/databases/${database.id}/rows`, { title: "New", content }],
        ["POST", `/api/pages/${page}/synced-blocks`, { content: content.content }],
      ] as const) {
        const res = await boris.request(method, url, body);
        expect([res.statusCode, res.json()], url).toEqual([400, { error: "bad_content", message: expect.stringContaining('"column" stands only in columns, not at the root of the page') }]);
      }
      expect(count()).toBe(before);
      expect((await boris.get(`/api/pages/${page}/content`)).json().content.content ?? []).toEqual([]);
    } finally {
      await app.close();
    }
  });
});

it("code keeps no marks, for which the editor would take out the whole block", () => {
  const bold: Node = { type: "text", text: "x", marks: [{ type: "bold" }] };
  expect(checkContent(doc(of("codeBlock", bold), of("paragraph", bold)), "u1")).toEqual(doc(of("codeBlock", text), of("paragraph", bold)));
});

describe("what the server itself makes", () => {
  /** The same numbers in every run. */
  let seed = 1;
  const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const pick = <T,>(all: readonly T[]): T => all[Math.floor(random() * all.length)]!;
  const some = <T,>(max: number, make: () => T): T[] => Array.from({ length: Math.floor(random() * (max + 1)) }, make);
  beforeEach(() => void (seed = 1));

  const types: Record<string, string> = { "a.png": "image/png", "b.svg": "image/svg+xml", "c.mp4": "video/mp4", "d.mp3": "audio/mpeg", "e.pdf": "application/pdf" };
  const links: MarkdownLinks = {
    page: (target) => (target.startsWith("page") ? { id: "p1", title: "Rooms" } : null),
    file: (target) => (types[target] ? { url: "/api/attachments/f1", name: target, size: 1, mimeType: types[target] } : null),
  };
  /** The content, and the beginning of it that an import keeps of a long one. Texts with nothing in them aren't written (fillY). */
  const fits = (content: Node, from: string) => {
    const written = (node: Node): Node => ({ ...node, ...(node.content ? { content: node.content.filter((child) => child.text !== "").map(written) } : {}) });
    for (const one of [content, firstNodes(content, 1 + Math.floor(random() * 30))]) expect(why(written(one)), from).toBeNull();
  };

  it("stands where it may, from Markdown", () => {
    const lines = ["# a", "- a", "  - b", "1. a", "- [ ] a", "> a", "> [!note] a", "```", "$$", "$x$", "|a|b|", "|---|---|", "<details>", "<summary>a</summary>", "<details><summary>a $x$ [[page]] [b](page.md)</summary>", "</details>", "---", "![a](a.png)", "![[b.svg]]", "[a](e.pdf)", "![a](c.mp4)", "[[page]]", "[a](page.md)", "", "", "**a** `b`", "    a"];
    for (let i = 0; i < 4000; i++) {
      const markdown = Array.from({ length: 1 + Math.floor(random() * 9) }, () => (random() < 0.15 ? "> " : "") + pick(lines)).join("\n");
      fits(parseMarkdown(markdown, { links }), markdown);
      fits(parseSentMarkdown(markdown), markdown);
    }
  });

  it("stands where it may, from HTML", () => {
    const tags = ["div", "p", "ul", "ol", "li", "table", "tr", "td", "th", "blockquote", "pre", "details", "summary", "figure", "h1", "span", "b", "a href='page.html'", "a href='e.pdf'", "div class='column-list'", "div class='column'", "div class='indented'", "figure class='callout'", "ul class='toggle'", "ul class='to-do-list'"];
    const ends = ["a", "a ", "<br>", "<hr>", "<img src='a.png'>", "<img src='b.svg'>", "<input type=checkbox>", "<video src='c.mp4'></video>", "<audio src='d.mp3'></audio>", "<details><summary>a<br><a href='page.html'>b</a></summary>c</details>"];
    const element = (depth: number): string => {
      if (!depth || random() < 0.3) return pick(ends);
      const tag = pick(tags);
      return `<${tag}>${some(3, () => element(depth - 1)).join("")}</${tag.split(" ")[0]}>`;
    };
    for (let i = 0; i < 4000; i++) {
      const html = Array.from({ length: 1 + Math.floor(random() * 3) }, () => element(5)).join("");
      fits(parseHtml(html, { links }).doc, html);
    }
  });

  it("stands where it may, from Notion", async () => {
    const kinds = ["paragraph", "heading_1", "bulleted_list_item", "numbered_list_item", "to_do", "toggle", "quote", "callout", "code", "equation", "divider", "image", "table", "child_page", "child_database", "column_list", "synced_block", "bookmark"];
    const words = () => some(2, () => pick([{ type: "text", plain_text: "a\nb" }, { type: "equation", plain_text: "x" }, { type: "mention", plain_text: "Rooms", mention: { type: "page", page: { id: "p1" } } }]));
    const block = (depth: number, type = pick(kinds)): BlockTree => {
      const row = () => ({ id: "r", type: "table_row", table_row: { cells: some(2, words) } });
      const children = !depth ? [] : type === "table" ? some(2, row) : some(2, () => block(depth - 1, type === "column_list" ? "column" : undefined));
      const data = { rich_text: words(), is_toggleable: random() < 0.5, expression: "x", url: "https://example.org", type: "external", external: { url: "https://example.org/a.png" } };
      return { id: "b", type, [type]: data, children } as unknown as BlockTree;
    };
    for (let i = 0; i < 2000; i++) {
      const blocks = Array.from({ length: 1 + Math.floor(random() * 3) }, () => block(4));
      const made = await blocksToDoc(blocks, { pageFor: () => (random() < 0.7 ? { id: "p1", title: "Rooms", inline: random() < 0.5 } : null), saveFile: () => Promise.resolve(null), note: () => {} });
      fits(made, JSON.stringify(blocks));
    }
  });

  it("stands where it may, in the ready-made templates and the demo page", async () => {
    for (const key of BUILTIN_TEMPLATES)
      for (const locale of LOCALES) for (const page of builtinTemplate(key, locale).pages) if (page.content) fits(page.content as Node, `${key} ${locale} ${page.title}`);
    const app = await makeApp(undefined, { DEMO_PAGE: "true" });
    try {
      await (await setupAdmin(app)).get("/api/home");
      const made = app.db.select().from(pages).all().filter((page) => page.contentJson);
      expect(made.length).toBeGreaterThan(1);
      for (const page of made) fits(page.contentJson as Node, page.title);
    } finally {
      await app.close();
    }
  });
});

describe("a toggle whose title held more than text", () => {
  it("has it as text, since a title of the editor's holds nothing else", () => {
    const links: MarkdownLinks = { page: () => ({ id: "p1", title: "Rooms" }), file: () => null };
    const title = (content: Node) => content.content![0]!.content![0]!.content!.map((node) => node.text).join("");
    expect(title(parseMarkdown("<details><summary>**See** $x^2$ in [[page]]</summary>\n\na\n\n</details>", { links }))).toBe("See $x^2$ in Rooms");
    expect(title(parseHtml("<details><summary>See<br>the <a href='page.html'>rooms</a><br></summary>a</details>", { links }).doc)).toBe("See the Rooms");
  });
});

describe("buttons sent without an id, or with another one's", () => {
  let app: FastifyInstance;
  let boris: Client;
  beforeEach(async () => {
    app = await makeApp();
    boris = await setupAdmin(app);
  });
  afterEach(() => app.close());

  it("get one of their own, and can be pressed", async () => {
    const ws = await boris.personalWorkspace();
    const page = await boris.createPage(ws, "Desk");
    const button = (label: string, attrs: object = {}): Node => ({ type: "buttonBlock", attrs: { ...attrs, config: { label, color: "default", steps: [{ type: "append_page", pageId: page, content: `${label} pressed` }], form: null } } });
    const content = doc(button("One"), button("Two", { id: "b" }), of("callout", button("Three", { id: "b" })), button("Four", { id: "" }), button("Five", { id: 5 }));
    expect((await boris.put(`/api/pages/${page}/content`, { content })).statusCode).toBe(200);
    const [one, two, box, four, five] = (await boris.get(`/api/pages/${page}/content`)).json().content.content as Node[];
    const ids = [one!, two!, box!.content![0]!, four!, five!].map((node) => node.attrs!.id as string);
    expect(ids[1]).toBe("b");
    expect(new Set(ids).size).toBe(5);
    expect(ids.every((id) => typeof id === "string" && id)).toBe(true);
    for (const id of [ids[0], ids[2]]) {
      const res = await boris.post("/api/buttons/run", { source: { kind: "block", pageId: page, blockId: id }, form: {}, now: "2027-01-05T10:00" });
      expect(res.statusCode, res.body).toBe(200);
    }
    const { markdown } = (await boris.get(`/api/pages/${page}/content`)).json();
    expect(markdown).toContain("One pressed");
    expect(markdown).toContain("Three pressed");
    expect(markdown).not.toContain("Two pressed");

    // Added to a page that has the button it was copied from, as a script does or somebody who moves it there in the app.
    const added = async (attrs: object) => {
      expect((await boris.post(`/api/pages/${page}/content`, { content: doc(of("callout", button("Six", attrs))) })).statusCode).toBe(200);
      return ((await boris.get(`/api/pages/${page}/content`)).json().content.content as Node[]).at(-1)!.content![0]!.attrs!.id as string;
    };
    const six = await added({ id: "b" });
    expect(ids).not.toContain(six);
    expect((await boris.post("/api/buttons/run", { source: { kind: "block", pageId: page, blockId: six }, form: {}, now: "2027-01-05T10:00" })).statusCode).toBe(200);
    expect((await boris.get(`/api/pages/${page}/content`)).json().markdown).toContain("Six pressed");
    expect(await added({ id: "own" })).toBe("own");
  });
});
