import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client, makeApp, setupAdmin } from "./helpers.js";
import type { ProseMirrorNode } from "../src/collab.js";
import { parseMarkdown, readSentMarkdown } from "../src/markdown-in.js";
import { toMarkdown } from "../src/markdown.js";

const links = { file: () => null, page: () => null };
const text = (value: string, ...marks: string[]): ProseMirrorNode => ({
  type: "text",
  text: value,
  ...(marks.length ? { marks: marks.map((type) => (type === "highlight" ? { type, attrs: { color: "yellow" } } : { type })) } : {}),
});
const p = (...content: (ProseMirrorNode | string)[]): ProseMirrorNode => ({ type: "paragraph", ...(content.length ? { content: content.map((c) => (typeof c === "string" ? text(c) : c)) } : {}) });
const toggle = (title: string, ...content: ProseMirrorNode[]): ProseMirrorNode => ({
  type: "details",
  content: [{ type: "detailsSummary", content: [text(title)] }, { type: "detailsContent", content }],
});
const read = (markdown: string) => readSentMarkdown(markdown).content;
const written = (...content: ProseMirrorNode[]) => toMarkdown({ type: "doc", content }, links);

describe("Markdown sent for a page", () => {
  it("knows callouts, toggles, highlighted and underlined text", () => {
    expect(read("> [!note] Opening times\n> From nine\n\n> 💡 Bring a towel")).toEqual([
      { type: "callout", attrs: { emoji: "📝" }, content: [p(text("Opening times", "bold")), p("From nine")] },
      { type: "callout", attrs: { emoji: "💡" }, content: [p("Bring a towel")] },
    ]);
    expect(read("==Milk== and <u>bread</u>")).toEqual([p(text("Milk", "highlight"), " and ", text("bread", "underline"))]);
  });

  it("reads a toggle however its signs are spread over the lines", () => {
    const one = [toggle("Lanes", p("Six"), p("Two are deep"))];
    for (const markdown of [
      "<details>\n<summary>Lanes</summary>\n\nSix\n\nTwo are deep\n\n</details>",
      "<details><summary>Lanes</summary>\n\nSix\n\nTwo are deep\n</details>",
      "<details open>\n  <summary>Lanes</summary>\nSix\n\nTwo are deep</details>",
      '<DETAILS open="">\n\n<summary>Lanes</summary> Six\n\nTwo are deep\n</details>',
    ])
      expect(read(markdown), markdown).toEqual(one);
    expect(read("<details><summary>Lanes</summary>Six</details>\nAfter")).toEqual([toggle("Lanes", p("Six")), p("After")]);
    // Right below a line of text, and one within another.
    expect(read("Before\n<details><summary>A</summary>\n<details><summary>B</summary>Two</details>\nThree\n</details>\nAfter")).toEqual([p("Before"), toggle("A", toggle("B", p("Two")), p("Three")), p("After")]);
    // Its end in a block of code is no end, unless nothing else closes it.
    const code: ProseMirrorNode = { type: "codeBlock", attrs: { language: "html" }, content: [text("</details>")] };
    expect(read("<details>\n<summary>A</summary>\n\n```html\n</details>\n```\n\n</details>\n\nAfter")).toEqual([toggle("A", code), p("After")]);
    expect(read("<details>\n<summary>A</summary>\n\n```\nx\n</details>\n\nAfter")!.at(-1)).toEqual(p("After"));
    // One that nothing closes takes the rest, as before; a word that only begins like it is text.
    expect(read("<details>\n<summary>A</summary>\nx")).toEqual([toggle("A", p("x"))]);
    expect(read("<detailsx>")).toEqual([p("<detailsx>")]);
  });

  it("leaves nothing of a text out", () => {
    for (const line of ["See [[Page]] and [[Page|that one]]", "50 %% of 80 %% is 40", "![[plan.png]]", "%%not a comment%%"]) expect(read(line), line).toEqual([p(line)]);
    // For an import they are links and comments.
    expect(parseMarkdown("%%a%%b [[Page]]", {}).content).toEqual([p("b ", "Page")]);
  });

  it("highlights whole words, and leaves comparisons in a text alone", () => {
    for (const line of ["if a==b and c==d", "a == b, c == d", "x==1", "=== a ===", "1==1==1"]) expect(read(line), line).toEqual([p(line)]);
    expect(read("(==a b==), ==c==.")).toEqual([p("(", text("a b", "highlight"), "), ", text("c", "highlight"), ".")]);
    // One that can't be closed doesn't keep the next from it.
    expect(read("=== and ==b==")).toEqual([p("=== and ", text("b", "highlight"))]);
    expect(read("\\==a==")).toEqual([p("==a==")]);
  });

  it("comes back as it went out", () => {
    const blocks: ProseMirrorNode[] = [
      { type: "callout", attrs: { emoji: "💡" }, content: [p("Bring ", text("a towel", "highlight")), p("And shoes")] },
      toggle("Lanes", p("Six"), { type: "bulletList", content: [{ type: "listItem", content: [p("deep")] }] }),
      p("if a==b or c==d, ~~x~~ and ====, [[Page]] and %%b%%"),
      p(text("under", "underline"), " and ", text("==", "code")),
      { type: "heading", attrs: { level: 2 } },
      { type: "taskList", content: [{ type: "taskItem", attrs: { checked: true }, content: [p("Milk")] }, { type: "taskItem", attrs: { checked: false }, content: [p()] }] },
      { type: "codeBlock", attrs: { language: "md" }, content: [text("```\n<details>\n```")] },
      { type: "image", attrs: { src: "https://example.org/a_(1).png", alt: "a_1 [b]" } },
      { type: "bulletList", content: [{ type: "listItem", content: [p("one"), { type: "bulletList", content: [{ type: "listItem", content: [p()] }] }] }] },
    ];
    for (const block of blocks) {
      expect(read(written(block)), written(block)).toEqual([block]);
      expect(written(...read(written(block))!), written(block)).toBe(written(block));
    }
    expect(read(written(...blocks))).toEqual(blocks);
  });
});

describe("Markdown sent through the API", () => {
  let app: FastifyInstance;
  let boris: Client;
  let space: string;
  beforeEach(async () => {
    app = await makeApp();
    boris = await setupAdmin(app);
    space = await boris.personalWorkspace();
  });
  afterEach(async () => {
    await app.close();
  });
  const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
    if (res.statusCode >= 300) throw new Error(`${res.statusCode} ${res.body}`);
    return res;
  };
  const types = async (id: string) => ((await boris.get(`/api/pages/${id}/content`)).json().content.content as ProseMirrorNode[]).map((n) => n.type);

  it("is read the same way wherever it is sent", async () => {
    const markdown = "> 💡 Tip\n\n<details><summary>More</summary>Text</details>\n\nLast";
    const blocks = ["callout", "details", "paragraph"];
    const made = ok(await boris.post("/api/pages", { workspaceId: space, title: "Pool", markdown })).json().page.id as string;
    expect(await types(made)).toEqual(blocks);
    ok(await boris.post(`/api/pages/${made}/content`, { markdown }));
    expect(await types(made)).toEqual([...blocks, ...blocks]);
    ok(await boris.put(`/api/pages/${made}/content`, { markdown: `# Tips\n\n${markdown}` }));
    ok(await boris.put(`/api/pages/${made}/section`, { heading: "Tips", markdown }));
    expect(await types(made)).toEqual(["heading", ...blocks]);

    const database = ok(await boris.post("/api/databases", { workspaceId: space, parentId: null, title: "Shopping" })).json().database.id as string;
    const row = ok(await boris.post(`/api/databases/${database}/rows`, { values: {}, markdown })).json().row.id as string;
    expect(await types(row)).toEqual(blocks);
    const { token } = ok(await boris.post("/api/tokens", { name: "Script", workspaceIds: [space], readOnly: false, expiresInDays: null })).json() as { token: string };
    const asScript = (url: string, body: object) => new Client(app).post(url, body, { authorization: `Bearer ${token}` });
    const [operationId] = ok(await asScript(`/api/databases/${database}/bulk-operation-ids`, { targets: [{ kind: "create" }] })).json().operationIds as string[];
    ok(await asScript(`/api/databases/${database}/rows`, { values: {}, markdown, bulkOperation: { operationId } }));
    const rows = (await boris.get(`/api/databases/${database}`)).json().database.rows as { id: string }[];
    expect(await types(rows.at(-1)!.id)).toEqual(blocks);
  });

  it("keeps the first line of a note that begins with a block", async () => {
    const note = async (body: object) => {
      const { page } = ok(await boris.post("/api/inbox", body)).json() as { page: { id: string; title: string } };
      return [page.title, await types(page.id)];
    };
    expect(await note({ text: "> [!tip] Bring a towel\n> It is cold" })).toEqual(["Bring a towel", ["callout"]]);
    expect(await note({ text: "\n<details>\n<summary>Lanes</summary>\n\nSix\n</details>\nAfter" })).toEqual(["Lanes", ["details", "paragraph"]]);
    expect(await note({ text: "```js\nlet a\n```" })).toEqual(["let a", ["codeBlock"]]);
    expect(await note({ text: "| Day | Hour |\n| --- | --- |\n| Monday | 9 |" })).toEqual(["Day", ["table"]]);
    expect(await note({ title: "Mine", text: "> quoted" })).toEqual(["Mine", ["blockquote"]]);
    expect(await note({ text: "Plain\n> quoted" })).toEqual(["Plain", ["blockquote"]]);
  });
});
