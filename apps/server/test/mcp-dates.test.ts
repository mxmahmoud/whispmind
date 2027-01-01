import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { readContent, writeContent, type ProseMirrorNode } from "../src/collab.js";
import { readSentMarkdown } from "../src/markdown-in.js";
import { toMarkdown } from "../src/markdown.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";

/** A date in Markdown: [Fri 8 Jan](date:2027-01-08T09:00), which reads back as the date it is. */
let app: FastifyInstance;
let boris: Client;
let space: string;
let base: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  space = await boris.personalWorkspace();
  base = await app.listen({ port: 0, host: "127.0.0.1" });
});
afterEach(async () => {
  await app.close();
});

/** The tools of a token; one that refuses throws what it said. Of a page, its Markdown. */
async function agent() {
  const { token } = (await boris.post("/api/tokens", { name: "Agent", workspaceIds: [space], readOnly: false, expiresInDays: null })).json() as { token: string };
  const client = new McpClient({ name: "test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  return async (name: string, args: Record<string, unknown> = {}): Promise<any> => {
    const { isError, content } = (await client.callTool({ name, arguments: args })) as unknown as { isError?: boolean; content: { text: string }[] };
    if (isError) throw new Error(content[0]!.text);
    return name.startsWith("read_page") ? content[0]!.text.split("\n\n").slice(1).join("\n\n") : JSON.parse(content[0]!.text);
  };
}
const refused = (call: Promise<unknown>) => call.then(() => "not refused", (err: Error) => err.message);

const text = (s: string): ProseMirrorNode => ({ type: "text", text: s });
const p = (...content: ProseMirrorNode[]): ProseMirrorNode => ({ type: "paragraph", content });
const date = (day: string, attrs: Record<string, unknown> = {}): ProseMirrorNode => ({ type: "dateMention", attrs: { id: randomUUID(), date: day, reminder: null, remindAt: null, remindUser: null, ...attrs } });
const todo = (...inline: ProseMirrorNode[]): ProseMirrorNode => ({ type: "taskList", content: [{ type: "taskItem", attrs: { checked: false }, content: [p(...inline)] }] });
const dates = (node: ProseMirrorNode): unknown[] => (node.type === "dateMention" ? [node.attrs!.date] : (node.content ?? []).flatMap(dates));
const stored = (page: string) => readContent(app.collab, app.db, page);
async function pageWith(...content: ProseMirrorNode[]): Promise<string> {
  const page = await boris.createPage(space, "Work");
  await writeContent(app.collab, app.db, page, { type: "doc", content }, null);
  return page;
}

describe("a date written in Markdown", () => {
  it("plans a to-do for its day, and tells nobody anything", async () => {
    const tool = await agent();
    const { id } = await tool("create_page", { spaceId: space, title: "Offers", markdown: "- [ ] Send the offer [Fri 8 Jan](date:2027-01-08)\n- [ ] Ask @Boris [Monday](date:2027-01-11T09:00)" });
    const { todos } = await tool("list_todos", { pageId: id });
    expect(todos.map(({ text, date }: { text: string; date?: string }) => [text, date])).toEqual([["Send the offer", "2027-01-08"], ["Ask @Boris", "2027-01-11T09:00"]]);
    // A person stays text, and no reminder comes with a date.
    expect(JSON.stringify(stored(id))).not.toContain("userMention");
    expect((await boris.get("/api/reminders")).json().reminders ?? []).toEqual([]);
    // In the app each can get one: it is found by its id.
    const ids = JSON.stringify(stored(id)).match(/"id":"[0-9a-f-]{36}"/g)!;
    expect(new Set(ids).size).toBe(2);
  });

  it("is read as it is written, and goes into a line that changes", async () => {
    const tool = await agent();
    const page = await pageWith(p(text("Opening")), todo(text("Order towels "), date("2026-12-30")), p(text("Pool from "), date("2027-06-01T08:00"), text(" on")));
    const markdown = await tool("read_page", { pageId: page });
    expect(markdown).toBe("Opening\n\n- [ ] Order towels [2026-12-30](date:2026-12-30)\n\nPool from [2027-06-01 08:00](date:2027-06-01T08:00) on");
    // As it was read: nothing is written.
    const before = stored(page);
    await tool("replace_page_content", { pageId: page, markdown });
    expect(stored(page)).toEqual(before);
    // Another text, another day, and one more.
    await tool("replace_page_content", { pageId: page, markdown: markdown.replace("Order towels", "Order 40 towels").replace("[2027-06-01 08:00](date:2027-06-01T08:00)", "[2 June](date:2027-06-02)") + "\n\n[Closed](date:2027-10-31)" });
    expect(dates(stored(page))).toEqual(["2026-12-30", "2027-06-02", "2027-10-31"]);
    expect(stored(page).content![0]).toEqual(before.content![0]);
    const { versions } = await tool("list_page_versions", { pageId: page });
    expect(await tool("read_page_version", { pageId: page, versionId: versions[0].id })).toBe(await tool("read_page", { pageId: page }));
  });

  it("is still known from a text that was read before dates were links", async () => {
    const tool = await agent();
    const page = await pageWith(todo(text("Order towels "), date("2026-12-30")), p(text("Pool from "), date("2027-06-01T08:00")), p(text("Notes of 2027-06-01")));
    const old = "- [ ] Order towels 2026-12-30\n\nPool from 2027-06-01 08:00\n\nNotes of 2027-06-01";
    const before = stored(page);
    await tool("replace_page_content", { pageId: page, markdown: old });
    expect(stored(page)).toEqual(before);
    await tool("replace_page_content", { pageId: page, markdown: `${old}\n\nMore` });
    expect(stored(page).content!.slice(0, 3)).toEqual(before.content);
    // Changed, its date would be a word: the refusal says how it is written.
    const why = await refused(tool("replace_page_content", { pageId: page, markdown: old.replace("Order towels", "Order 40 towels") }));
    expect(why).toContain("[2027-01-08 09:00](date:2027-01-08T09:00)");
    expect(why).toContain("taskList");
    // Nothing of that is asked where the day is another one now, though the old one stands in a note.
    const now = await tool("read_page", { pageId: page });
    await tool("replace_page_content", { pageId: page, markdown: now.replace("[2027-06-01 08:00](date:2027-06-01T08:00)", "[3 June](date:2027-06-03)") });
    expect(dates(stored(page)).slice(0, 2)).toEqual(["2026-12-30", "2027-06-03"]);
  });

  it("is looked for once, and not once for each of thousands", async () => {
    const tool = await agent();
    const day = (i: number) => new Date(Date.UTC(1900, 0, 1) + i * 86_400_000).toISOString().slice(0, 10);
    const page = await pageWith(p(...Array.from({ length: 9_000 }, (_, i) => [date(day(i)), text(` ${i} `)]).flat()));
    // What nearly is a date, all over a long text.
    const began = performance.now();
    await tool("replace_page_content", { pageId: page, markdown: "1900-0".repeat(300_000) });
    expect(performance.now() - began).toBeLessThan(5_000);
    // The words of a date are found where others stand right before and behind them, with its time or without.
    const other = await pageWith(p(text("On "), date("2027-01-08"), text(" and "), date("2027-02-01T09:00")));
    expect(await refused(tool("replace_page_content", { pageId: other, markdown: "On 12027-01-089" }))).toContain("no date any more");
    expect(await refused(tool("replace_page_content", { pageId: other, markdown: "At 2027-02-01 09:00." }))).toContain("no date any more");
    await tool("replace_page_content", { pageId: other, markdown: "At 2027-02-01 alone." });
  });

  it("isn't taken out of a line with a reminder, which Markdown doesn't say", async () => {
    const tool = await agent();
    const at = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const page = await pageWith(todo(text("Call the plumber "), date(at.slice(0, 10), { reminder: 0, remindAt: at, remindUser: await boris.id() })), p(text("Rest")));
    const markdown = await tool("read_page", { pageId: page });
    const before = stored(page);
    expect(await refused(tool("replace_page_content", { pageId: page, markdown: markdown.replace("Call", "Ring") }))).toContain("taskList");
    await tool("replace_page_content", { pageId: page, markdown: markdown.replace("Rest", "Other") });
    expect(stored(page).content![0]).toEqual(before.content![0]);
  });

  it("is a date in a table and a heading too, and words where there is no such day or none can stand", () => {
    const read = (markdown: string) => readSentMarkdown(markdown);
    expect(dates(read("## Until [Friday](date:2027-01-08)\n\n| When |\n| --- |\n| [9](date:2027-01-09T07:30) |"))).toEqual(["2027-01-08", "2027-01-09T07:30"]);
    for (const wrong of ["date:2027-02-30", "date:2027-01-08T25:00", "date:tomorrow", "date:2027-01-08T09:00Z"]) expect(read(`[Friday](${wrong})`).content).toEqual([p(text("Friday"))]);
    expect(read("<details><summary>[Friday](date:2027-01-08)</summary>\n\nA\n\n</details>").content![0]!.content![0]!.content).toEqual([text("2027-01-08")]);
    // An export is read by other programs: words, as before.
    expect(toMarkdown({ type: "doc", content: [p(date("2027-01-08T09:00"))] }, { file: () => null, page: () => null })).toBe("2027-01-08 09:00");
  });
});
