import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { blockNames, CONTENT_FIELD, editContent, readContent, readDoc, writeContent, type ProseMirrorNode } from "../src/collab.js";
import { pages, reminders } from "../src/db/schema.js";
import { parseSentMarkdown } from "../src/markdown-in.js";
import { contentMarkdown, hiddenBlocks, rewriteBlocks } from "../src/markdown-keep.js";
import { createSyncedBlock } from "../src/synced-blocks.js";

let app: FastifyInstance;
let boris: Client;
let borisId: string;
let space: string;
let page: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  borisId = await boris.id();
  space = (await boris.post("/api/workspaces", { name: "Pool" })).json().workspace.id;
  page = await boris.createPage(space, "Swimming pool");
});
afterEach(async () => {
  await app.close();
});

type Node = ProseMirrorNode;
const URL_ = "http://localhost:3000";
const text = (value: string, ...marks: { type: string; attrs?: Record<string, unknown> }[]): Node => ({ type: "text", text: value, ...(marks.length ? { marks } : {}) });
const p = (value: string | Node[] = "", attrs?: Record<string, unknown>): Node => ({ type: "paragraph", ...(attrs ? { attrs } : {}), ...(value.length ? { content: typeof value === "string" ? [text(value)] : value } : {}) });
const h = (value: string, attrs: Record<string, unknown> = { level: 1 }): Node => ({ type: "heading", attrs, content: [text(value)] });
const chart = (name = "c"): Node => ({ type: "chart", attrs: { databaseId: "d", blockId: name } });
const columns = (...content: Node[][]): Node => ({ type: "columns", content: content.map((c) => ({ type: "column", content: c })) });
const list = (...items: Node[][]): Node => ({ type: "bulletList", content: items.map((content) => ({ type: "listItem", content })) });
const numbers = (...items: Node[][]): Node => ({ ...list(...items), type: "orderedList", attrs: { start: 1 } });
const program = (value: string, language: string | null = null): Node => ({ type: "codeBlock", attrs: { language }, content: [text(value)] });
const cell = (type: string, content: Node[], attrs = {}): Node => ({ type, attrs: { colspan: 1, rowspan: 1, ...attrs }, content });

const set = (...content: Node[]) => writeContent(app.collab, app.db, page, { type: "doc", content }, null);
const blocks = () => readContent(app.collab, app.db, page).content ?? [];
const names = () => blockNames(readDoc(app.collab, app.db, page));
const read = async (client = boris) => (await client.get(`/api/pages/${page}/content`)).json().markdown as string;
const put = (markdown: string, more: object = {}) => boris.put(`/api/pages/${page}/content`, { markdown, keep: true, ...more });
const code = (res: { statusCode: number; json(): { error?: string } }) => [res.statusCode, res.json().error];
const ok = (res: { statusCode: number; body: string; json(): any }) => {
  if (res.statusCode !== 200) throw new Error(`${res.statusCode} ${res.body}`);
  return res.json();
};
/** Changes some words of a page's Markdown and sends it back. */
const change = async (from: string, to: string, more: object = {}) => {
  const before = await read();
  expect(before).toContain(from);
  return put(before.replace(from, to), more);
};

/** One of each kind of block that Markdown can't say in full, or at all. */
const everything = (): Node[] => [
  h("Red", { level: 2, color: "red" }),
  p([text("Blue ", { type: "textColor", attrs: { color: "blue" } }), text("and green", { type: "highlight", attrs: { color: "green" } })]),
  p(),
  { type: "nestedBlock", content: [p("Outer"), p("Inner"), list([p("deep")])] },
  columns([p("Left"), chart("in a column")], [p("Right"), p("Lower")]),
  { type: "fileAttachment", attrs: { url: "/api/attachments/00000000-0000-4000-8000-000000000001", name: "plan_(1).pdf", size: 3, mimeType: "application/pdf" } },
  { type: "video", attrs: { src: "https://example.org/v.mp4" } },
  { type: "audio", attrs: { src: "/api/attachments/00000000-0000-4000-8000-000000000002", name: "Interview" } },
  { type: "image", attrs: { src: "/api/attachments/00000000-0000-4000-8000-000000000003", alt: "my_plan", width: 300, caption: "The *plan*" } },
  { type: "drawing", attrs: { height: 200, strokes: [{ id: "s", tool: "pen", color: "default", size: 2, points: [1, 1, 20, 20] }] } },
  { type: "table", content: [{ type: "tableRow", content: [cell("tableHeader", [p("a|b")], { colwidth: [120] }), cell("tableHeader", [p([text("x\\|y", { type: "code" })])])] }, { type: "tableRow", content: [cell("tableCell", [list([p("one")], [p("two")])]), cell("tableCell", [p()])] }] },
  p([{ type: "mathInline", attrs: { latex: "a_1 | b" } }, text(" in a line")]),
  { type: "mathBlock", attrs: { latex: "x^2\n+ 1" } },
  { type: "codeBlock", attrs: { language: "md" }, content: [text("```\n\n\n\n# no heading\n```")] },
  { type: "callout", attrs: { emoji: "icon:1234" }, content: [p("With an icon of its own")] },
  { type: "blockquote", content: [p("💡 no callout")] },
  p([{ type: "dateMention", attrs: { id: "d1", date: "2027-01-01" } }, text(" "), { type: "userMention", attrs: { id: "m1", userId: "u", name: "Alice", by: "u" } }]),
  { type: "databaseBlock", attrs: { pageId: "db-1", linked: true, linkId: "l1" } },
  { type: "databaseBlock", attrs: { pageId: "db-1", linked: true, linkId: "l2" } },
  { type: "calendarBlock", attrs: { sources: [{ databaseId: "db-1", propertyId: null, color: "blue" }] } },
  { type: "buttonBlock", attrs: { config: { label: "Add" } } },
  { type: "plugin_embed__embed", attrs: { data: JSON.stringify({ url: "https://example.org/", title: "Site" }) } },
  p("1. no list"),
  p([text("two lines"), { type: "hardBreak" }, { type: "hardBreak" }, text("after a gap ")]),
  { type: "taskList", content: [{ type: "taskItem", attrs: { checked: true }, content: [p("done")] }, { type: "taskItem", attrs: { checked: false }, content: [p()] }] },
  { type: "heading", attrs: { level: 3 } },
  { type: "tableOfContents" },
  { type: "callout", attrs: { emoji: "💡" }, content: [{ type: "buttonBlock", attrs: { config: { label: "Add" } } }] },
  { type: "callout", attrs: { emoji: "⚠️" }, content: [p()] },
  { type: "blockquote", content: [{ type: "callout", attrs: { emoji: "💡" }, content: [list([p()])] }] },
  list([p()]),
  numbers([p()]),
  { type: "taskList", content: [{ type: "taskItem", attrs: { checked: false }, content: [p()] }] },
  numbers([p("Install"), program("apt update\n\n  apt install x\n")], [p(), program("```\n\n- no list", "sh"), p("Then"), list([p("deep"), program("a\n\nb")])]),
  { type: "taskList", content: [{ type: "taskItem", attrs: { checked: true }, content: [p("done"), program("a\n\nb", "vb.net")] }] },
  program("Dim a\n\nDim b", "visual basic"),
  program("```\n~~~~\n\n~~~~~ and `more`", "md"),
  p(),
];

describe("a page written back from its Markdown", () => {
  it("stays exactly as it is, whatever is in it", async () => {
    await set(...everything());
    const [before, was] = [blocks(), names()];
    const stored = app.db.select({ at: pages.updatedAt }).from(pages).where(eq(pages.id, page)).get();
    expect(ok(await put(await read())).hiddenBlocks.map((b: { type: string }) => b.type)).toEqual(["buttonBlock", "tableOfContents"]);
    expect([blocks(), names()]).toEqual([before, was]);
    expect(app.db.select({ at: pages.updatedAt }).from(pages).where(eq(pages.id, page)).get()).toEqual(stored);
  });

  it("changes what was changed, and leaves every other block in its place", async () => {
    await set(p("First"), ...everything(), p("Middle"), ...everything(), p("Last"));
    const [before, was] = [blocks(), names()];
    ok(await change("First", "First, changed"));
    ok(await change("Middle", "Middle, *changed*\n\nand more"));
    ok(await put(`${await read()}\n\nAt the end`));
    const n = everything().length;
    expect(blocks()).toEqual([
      p("First, changed"),
      ...before.slice(1, n + 1),
      p([text("Middle, "), text("changed", { type: "italic" })]),
      p("and more"),
      ...before.slice(n + 2),
      p("At the end"),
    ]);
    const now = names();
    expect([now.slice(1, n + 1), now.slice(n + 3, -1)]).toEqual([was.slice(1, n + 1), was.slice(n + 2)]);
    expect(new Set([now[0], now[n + 1], now[n + 2], now.at(-1)]).size).toBe(4);
    // The page before each change is in its history.
    expect((await boris.get(`/api/pages/${page}/history`)).json().versions.length).toBeGreaterThanOrEqual(3);
  });

  it("refuses to change or leave out what Markdown can't say, and names it", async () => {
    await set(p("Plain"), p("Red line", { color: "red" }), columns([p("Left")], [p("Right")]), chart(), p("End"));
    const before = blocks();
    const res = await change("Red line", "Red lines");
    expect(code(res)).toEqual([409, "content_loss"]);
    expect(res.json().details).toEqual({ blocks: [{ type: "paragraph", preview: "Red line" }], total: 1 });
    expect(res.json().message).toContain('paragraph ("Red line"). Nothing was written.');
    expect((await put("Only this")).json().details.blocks.map((b: { type: string }) => b.type)).toEqual(["paragraph", "columns"]);
    expect(blocks()).toEqual(before);
    // The chart isn't among them, as it stays.
    expect(ok(await put("Only this", { confirmLoss: true }))).toMatchObject({ ok: true, hiddenBlocks: [{ type: "chart", path: [1] }] });
    expect(blocks()).toEqual([p("Only this"), chart()]);
  });

  it("names the blocks without Markdown that would go with one it refuses", async () => {
    const button: Node = { type: "buttonBlock", attrs: { config: { label: "Add" } } };
    await set(columns([p("Left"), chart("a")], [p("Right"), chart("b"), button]), { type: "callout", attrs: { emoji: "💡" }, content: [p("Note"), list([p("One"), button])] }, chart("c"), p("Red", { color: "red" }));
    const { message, details } = (await put("")).json();
    expect(details.blocks).toEqual([
      { type: "columns", preview: "Left Right", hidden: { chart: 2, buttonBlock: 1 } },
      { type: "callout", preview: "> 💡 Note > > - One >", hidden: { buttonBlock: 1 } },
      { type: "paragraph", preview: "Red" },
    ]);
    expect(message).toContain('columns ("Left Right", with 2 chart, 1 buttonBlock), callout ("> 💡 Note > > - One >", with 1 buttonBlock), paragraph ("Red"). Nothing was written.');
    expect(ok(await put("", { confirmLoss: true })).hiddenBlocks).toEqual([{ type: "chart", path: [0] }]);
    expect(blocks()).toEqual([chart("c")]);
  });

  it("names at most twenty, each by its beginning", async () => {
    await set(...Array.from({ length: 25 }, (_, i) => p(`${i} ${"long ".repeat(30)}`, { color: "red" })));
    const { message, details } = (await put("")).json();
    expect(details.blocks).toHaveLength(20);
    expect(details.blocks[0].preview).toHaveLength(60);
    expect(message).toContain(", and 5 more. Nothing was written.");
    expect(message.length).toBeLessThan(2_500);
  });

  it("takes what Markdown can say as it comes", async () => {
    const plain: Node[] = [
      p("1. no list"), p("trailing "), p([text("bold ", { type: "bold" }), text("then")]), p([text("a"), { type: "hardBreak" }, { type: "hardBreak" }, text("b")]),
      list([p("one"), list([p("two")])]), { type: "orderedList", attrs: { start: 1 }, content: [{ type: "listItem", content: [p("x")] }] }, { type: "codeBlock", attrs: { language: "ts" }, content: [text("a\n\n\n\nb")] },
      { type: "callout", attrs: { emoji: "🔥" }, content: [p("hot")] }, { type: "image", attrs: { src: "/api/attachments/00000000-0000-4000-8000-000000000003", alt: "my_plan" } }, { type: "horizontalRule" },
      p([text("link", { type: "link", attrs: { href: "/api/attachments/00000000-0000-4000-8000-000000000001", target: "_blank", rel: "noopener", class: null } })], { editedBy: "u", editedAt: 1, blockId: "b" }),
    ];
    await set(...plain);
    ok(await put("Nothing of it"));
    expect(blocks()).toEqual([p("Nothing of it")]);
  });

  it("keeps a link to a page within a sentence that changes", async () => {
    const other = await boris.createPage(space, "Sauna [new]");
    const link: Node = { type: "pageLink", attrs: { pageId: other, title: "Sauna [new]" } };
    await set(p([text("See "), link, text(" for the hours")]));
    ok(await change("for the hours", "for *all* hours"));
    expect(blocks()).toEqual([p([text("See "), link, text(" for "), text("all", { type: "italic" }), text(" hours")])]);
    // Under another name it is a link like any other.
    ok(await put(`[Hot room](${URL_}/page/${other})`));
    expect(blocks()[0]!.content![0]).toMatchObject({ type: "text", text: "Hot room", marks: [{ type: "link" }] });
  });

  it("has a link to a page in the title of a toggle as a text with a link, as a title holds nothing else", async () => {
    // As a block of its own in there, the editor would take out the whole toggle.
    const link = (id: string): Node => ({ type: "pageLink", attrs: { pageId: id, title: "Hours" } });
    const toggle = (title: Node[], inside: string): Node => ({ type: "details", content: [{ type: "detailsSummary", content: title }, { type: "detailsContent", content: [p(inside)] }] });
    const hours = randomUUID();
    await set(p([link(hours)]), p("End"));
    const line = `[Hours](${URL_}/page/${hours})`;
    ok(await change("End", `<details>\n<summary>${line}</summary>\n\nSee ${line}\n\n</details>`));
    const [title, content] = blocks()[1]!.content!;
    expect(title!.content).toEqual([text("Hours", { type: "link", attrs: expect.objectContaining({ href: `${URL_}/page/${hours}` }) })]);
    expect(content!.content).toEqual([p([text("See "), link(hours)])]);

    // One that an earlier import made stays as it is stored, like any block that comes back as it was read.
    await set(p([link(hours)]), toggle([link(hours)], "Inside"), p("End"));
    const [before, was] = [blocks(), names()];
    ok(await change("End", "The end"));
    expect([blocks().slice(0, 2), names().slice(0, 2)]).toEqual([before.slice(0, 2), was.slice(0, 2)]);
    // Changed, it loses that block: refused first, and right once that is confirmed.
    expect(code(await change("Inside", "Inside it"))).toEqual([409, "content_loss"]);
    ok(await change("Inside", "Inside it", { confirmLoss: true }));
    expect(blocks()[1]!.content![0]!.content).toMatchObject([{ type: "text", text: "Hours" }]);
  });

  it("leaves blocks without Markdown between their neighbours", async () => {
    const [a, b] = [chart("a"), chart("b")];
    const layout = () => blocks().map((n) => (n.type === "chart" ? String(n.attrs!.blockId) : (n.content?.[0]?.text ?? "")));
    const from = async (...content: Node[]) => set(...content);
    await from(p("One"), a, p("Two"), p(), b, p("Three"), p());
    ok(await put("One\n\nTwo\n\nThree\n\nFour"));
    expect(layout()).toEqual(["One", "a", "Two", "", "b", "Three", "Four", ""]);
    ok(await put("One\n\n2\n\nThree\n\nFour"));
    expect(layout()).toEqual(["One", "a", "2", "", "b", "Three", "Four", ""]);
    // Its neighbours are both gone: as far down as it was.
    ok(await put("1\n\nII\n\n3\n\n4"));
    expect(layout()).toEqual(["1", "a", "II", "b", "3", "4", ""]);
    ok(await put("only"));
    expect(layout()).toEqual(["only", "a", "b", ""]);
    ok(await put(""));
    expect(layout()).toEqual(["a", "b", ""]);
    // One that moves takes nothing along that stands between two others that stay.
    await from(p("One"), p("Two"), a, p("Three"), p("Four"));
    ok(await put("Three\n\nOne\n\nTwo\n\nFour"));
    expect(layout()).toEqual(["Three", "One", "Two", "a", "Four"]);
    // Never into the middle of columns, which are several blocks in Markdown.
    await from(columns([p("L")], [p("M")], [p("R")]), p("One"), p("Two"), a, p("Three"), p("Four"));
    ok(await put("One\n\nL\n\nM\n\nR\n\nFour"));
    expect(blocks().map((n) => n.type)).toEqual(["paragraph", "columns", "chart", "paragraph"]);
  });

  it("moves a block as it is stored, with whoever is named in it", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const aliceId = await alice.id();
    ok(await boris.put(`/api/workspaces/${space}/members`, { userId: aliceId, role: "editor" }));
    const at = new Date(Date.now() + 86_400_000).toISOString();
    const line = p([text("Swim "), { type: "dateMention", attrs: { id: randomUUID(), date: at.slice(0, 10), reminder: "0", remindAt: at, remindUser: aliceId } }, { type: "userMention", attrs: { id: randomUUID(), userId: borisId, name: "Boris", by: aliceId } }], { color: "red" });
    await writeContent(app.collab, app.db, page, { type: "doc", content: [line, p("A"), p("B")] }, aliceId);
    const set_ = () => app.db.select({ user: reminders.userId }).from(reminders).where(eq(reminders.pageId, page)).all();
    expect(set_()).toEqual([{ user: aliceId }]);
    const [swim, a, b] = (await read()).split("\n\n");
    ok(await put([a, b, swim].join("\n\n")));
    expect(blocks()).toEqual([p("A"), p("B"), line]);
    expect(set_()).toEqual([{ user: aliceId }]);
  });

  it("keeps synced blocks, whether or not they can be read", async () => {
    const mine = await createSyncedBlock(app.collab, app.db, { id: page, workspaceId: space }, borisId, [p("Shared"), p("twice", { color: "blue" })]);
    const synced = (sourceId: string): Node => ({ type: "syncedBlock", attrs: { sourceId } });
    await set(p("Top"), synced(mine), synced(randomUUID()), p("End"));
    const before = blocks();
    expect((await read()).split("\n\n")).toHaveLength(5);
    ok(await change("Top", "Title"));
    expect(blocks()).toEqual([p("Title"), ...before.slice(1)]);
    const res = await change("Shared", "Shared by all");
    expect(res.json().details.blocks).toMatchObject([{ type: "syncedBlock" }]);
  });

  it("writes into a page that somebody has open without taking what they type", async () => {
    await set(p("One"), p("Two", { color: "red" }), p("Three"));
    const markdown = await read();
    const open = await app.collab.openDirectConnection(page);
    try {
      const line = () => (open.document!.getXmlFragment(CONTENT_FIELD).get(1) as Y.XmlElement).get(0) as Y.XmlText;
      const typed = line();
      ok(await put(markdown.replace("One", "1").replace("Three", "3")));
      expect(line()).toBe(typed);
      typed.insert(typed.length, " typed");
      expect(blocks()).toEqual([p("1"), p("Two typed", { color: "red" }), p("3")]);
      // Read before it was typed: what stands there now would be lost.
      expect(code(await put(markdown))).toEqual([409, "content_loss"]);
    } finally {
      await open.disconnect();
    }
  });

  it("merges with a change made without a connection to a block that stayed", async () => {
    await set(p("One"), p("Two"), p("Three"));
    const offline = new Y.Doc();
    const state = () => new Uint8Array(app.db.select({ state: pages.contentState }).from(pages).where(eq(pages.id, page)).get()!.state!);
    Y.applyUpdate(offline, state());
    ((offline.getXmlFragment(CONTENT_FIELD).get(1) as Y.XmlElement).get(0) as Y.XmlText).insert(3, ", edited offline");
    ok(await change("One", "1"));
    ok(await change("Three", "3"));
    await editContent(app.collab, app.db, page, (d) => Y.applyUpdate(d, Y.encodeStateAsUpdate(offline)), borisId);
    expect(blocks()).toEqual([p("1"), p("Two, edited offline"), p("3")]);
  });

  it("reads a page of many equal lines in no time, also when half of them go", async () => {
    const ctx = { db: app.db, userId: borisId, appUrl: URL_ };
    const many = Array.from({ length: 5_000 }, (_, i) => (i % 10 ? p("the same", { color: "red" }) : columns([p("the same")], [p("the same"), p(`${i % 100}`)])));
    const markdown = many.map((n) => (n.type === "columns" ? `the same\n\nthe same\n\n${n.content![1]!.content![1]!.content![0]!.text}` : "the same"));
    const started = performance.now();
    expect(rewriteBlocks(ctx, many, parseSentMarkdown(markdown.join("\n\n"))).splices).toEqual([]);
    const changed = rewriteBlocks(ctx, many, parseSentMarkdown(["New", ...markdown.slice(0, 2_500), "Between", ...markdown.slice(2_500)].join("\n\n")));
    expect(changed.splices.map(({ from, to, nodes }) => [from, to, nodes.length])).toEqual([[0, 0, 1], [2_500, 2_500, 1]]);
    expect(() => rewriteBlocks(ctx, many, parseSentMarkdown(markdown.filter((_, i) => i % 2).join("\n\n")))).toThrow("they would be lost or changed");
    expect(() => rewriteBlocks(ctx, many, parseSentMarkdown([...markdown].reverse().join("\n\n")), true)).not.toThrow();
    expect(performance.now() - started).toBeLessThan(4_000);
  });

  it("says what the new text says, with every block that has no Markdown, whatever is changed", () => {
    const ctx = { db: app.db, userId: borisId, appUrl: URL_ };
    // Always the same numbers, so that a failure can be looked at.
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48_271) % 2_147_483_647) % n;
    const letter = () => "abcd"[random(4)]!;
    const some: (() => Node)[] = [() => p(letter()), () => p(letter(), { color: "red" }), () => p(), () => chart(`c${random(1_000_000)}`), () => columns([p(letter())], [p(letter())], [chart("within")])];
    const doc = (content: Node[]): Node => ({ type: "doc", content });
    for (let round = 0; round < 2_000; round++) {
      const before = Array.from({ length: random(9) }, () => some[random(some.length)]!());
      const lines = contentMarkdown(ctx, doc(before)).split("\n\n").filter(Boolean);
      for (let i = random(4); i > 0; i--) lines.splice(random(lines.length + 1), random(3), ...Array.from({ length: random(3) }, letter));
      const markdown = lines.join("\n\n");
      const { splices, length } = rewriteBlocks(ctx, before, parseSentMarkdown(markdown), true);
      const after = [...before];
      for (const { from, to, nodes } of [...splices].reverse()) after.splice(from, to - from, ...nodes);
      const said = JSON.stringify({ before, markdown, after });
      expect(after.length, said).toBe(length);
      expect(contentMarkdown(ctx, doc(after)), said).toBe(markdown);
      const charts = (nodes: Node[]) => nodes.filter((n) => n.type === "chart").map((n) => n.attrs!.blockId).sort();
      expect(charts(after), said).toEqual(charts(before));
      if (before.at(-1)?.type === "paragraph" && !before.at(-1)!.content) expect(after.at(-1), said).toBe(before.at(-1));
    }
  });

  it("ends code in a list where it ends, so that the page goes on after it", async () => {
    for (const language of [null, "sh", "visual basic"]) {
      const after = [h("Afterwards", { level: 2 }), p("One"), p("Two")];
      const stored = numbers([p("Install"), program("apt update\n\napt install x", language)]);
      await set(p("Intro"), stored, ...after);
      const before = blocks();
      ok(await put(await read()));
      expect(blocks()).toEqual(before);
      ok(await change("Intro", "At first"));
      expect(blocks()).toEqual([p("At first"), ...before.slice(1)]);
      // Changed itself, it is still a list with code in it.
      ok(await change("apt update", "apt upgrade"));
      expect(blocks()).toMatchObject([p("At first"), numbers([p("Install"), { type: "codeBlock", ...(language ? { attrs: { language } } : {}), content: [text("apt upgrade\n\napt install x")] }]), ...after]);
    }
  });

  it("applies to a section too, and to nothing outside it", async () => {
    await set(p("Red", { color: "red" }), h("Hours"), p("Nine", { color: "blue" }), chart(), p("Ten"), h("After"), p("x"));
    const was = names();
    const section = (markdown: string, more = {}) => boris.put(`/api/pages/${page}/section`, { heading: "Hours", markdown, keep: true, ...more });
    expect(code(await section("Ten"))).toEqual([409, "content_loss"]);
    expect(ok(await section("Nine\n\nEleven"))).toMatchObject({ replacedBlocks: 3, insertedBlocks: 3, hiddenBlocks: [{ type: "chart", path: [3] }] });
    expect(blocks().slice(2, 5)).toEqual([p("Nine", { color: "blue" }), chart(), p("Eleven")]);
    expect(names().filter((name) => was.includes(name))).toHaveLength(6);
    // The same section sent back changes nothing, also not when the page was edited last while somebody has it open.
    const edited = () => app.db.select({ at: pages.updatedAt, by: pages.updatedBy }).from(pages).where(eq(pages.id, page)).get();
    const [before, now] = [blocks(), edited()];
    const open = await app.collab.openDirectConnection(page);
    try {
      const answer = ok(await section("Nine\n\nEleven"));
      expect(answer).toMatchObject({ replacedBlocks: 3, insertedBlocks: 3, hiddenBlocks: [{ type: "chart", path: [3] }] });
      expect([blocks(), edited()]).toEqual([before, now]);
      expect(code(await section("Nine\n\nEleven", { expectedRevision: "another" }))).toEqual([409, "conflict"]);
      ok(await section("Nine\n\nTwelve", { expectedRevision: answer.revision }));
      expect(blocks()[4]).toEqual(p("Twelve"));
    } finally {
      await open.disconnect();
    }
    // Without it, and for a whole page, as before.
    expect(ok(await boris.put(`/api/pages/${page}/section`, { heading: "Hours", markdown: "New" }))).toMatchObject({ replacedBlocks: 3, insertedBlocks: 1 });
    ok(await boris.put(`/api/pages/${page}/content`, { markdown: "New" }));
    expect(blocks()).toEqual([p("New")]);
  });
});

describe("blocks that Markdown says nothing of", () => {
  it("are named with their place, also within others", () => {
    expect(hiddenBlocks({ type: "doc", content: everything() }).map(({ type, path }) => `${type} ${path.join(".")}`)).toEqual(["chart 4.0.1", "buttonBlock 20", "tableOfContents 26", "buttonBlock 27.0"]);
    expect(hiddenBlocks({ type: "doc", content: [p(), p([{ type: "hardBreak" }]), { type: "syncedBlock", attrs: { sourceId: "s" } }, { type: "calendarBlock" }] })).toEqual([{ type: "calendarBlock", path: [3] }]);
    const table: Node = { type: "table", content: [{ type: "tableRow", content: [cell("tableCell", [p()]), cell("tableCell", [p("a"), chart()])] }] };
    expect(hiddenBlocks({ type: "doc", content: [list([p()], [p("a"), chart()]), table] })).toEqual([{ type: "chart", path: [0, 1, 1] }, { type: "chart", path: [1, 0, 1, 1] }]);
  });
});
