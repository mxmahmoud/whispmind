import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";
import { readContent, writeContent, type ProseMirrorNode } from "../src/collab.js";

let app: FastifyInstance;
let boris: Client;
let borisId: string;
let space: string;
let other: string;
let base: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  borisId = await boris.id();
  space = await boris.personalWorkspace();
  other = (await boris.post("/api/workspaces", { name: "Pool" })).json().workspace.id;
  base = await app.listen({ port: 0, host: "127.0.0.1" });
});
afterEach(async () => {
  await app.close();
});

const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  if (res.statusCode >= 300) throw new Error(`${res.statusCode} ${res.body}`);
  return res;
};
const token = async (workspaceIds = [space], readOnly = false) => (await boris.post("/api/tokens", { name: "Agent", workspaceIds, readOnly, expiresInDays: null })).json().token as string;
/** An agent that uses the tools; a tool that refuses throws what it said. */
async function agent(bearer: string) {
  const client = new McpClient({ name: "test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${bearer}` } } }));
  return async (name: string, args: Record<string, unknown> = {}): Promise<string> => {
    const res = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    if (res.isError) throw new Error(res.content[0]!.text);
    return res.content[0]!.text;
  };
}

const text = (value: string, ...marks: { type: string; attrs?: Record<string, unknown> }[]): ProseMirrorNode => ({ type: "text", text: value, ...(marks.length ? { marks } : {}) });
const p = (value = "", attrs?: Record<string, unknown>): ProseMirrorNode => ({ type: "paragraph", ...(attrs ? { attrs } : {}), ...(value ? { content: [text(value)] } : {}) });
const doc = (...content: ProseMirrorNode[]): ProseMirrorNode => ({ type: "doc", content });
const set = (id: string, ...content: ProseMirrorNode[]) => writeContent(app.collab, app.db, id, doc(...content), null);
const blocks = (id: string) => readContent(app.collab, app.db, id).content ?? [];
/** What read_page answers: the head, and the content after an empty line. */
const parts = (answer: string) => {
  const at = answer.indexOf("\n\n");
  return { head: JSON.parse(answer.slice(0, at)) as Record<string, unknown>, content: answer.slice(at + 2) };
};
const toggle = doc({ type: "details", content: [{ type: "detailsSummary", content: [text("More")] }, { type: "detailsContent", content: [p("Hidden")] }] });

describe("rewriting from Markdown", () => {
  it("keeps what the Markdown says nothing of, and refuses to take other blocks apart", async () => {
    const page = await boris.createPage(space, "Board");
    const chart = { type: "chart", attrs: { databaseId: "d", blockId: "c" } };
    const columns = { type: "columns", content: [{ type: "column", content: [p("Left")] }, { type: "column", content: [p("Right"), chart] }] };
    await set(page, p("Red", { color: "red" }), chart, { type: "heading", attrs: { level: 1 }, content: [text("Lanes")] }, columns, p("Plain"));
    const tool = await agent(await token());
    const { head, content } = parts(await tool("read_page", { pageId: page }));
    expect(head.hiddenBlocks).toEqual([{ type: "chart", path: [1] }, { type: "chart", path: [3, 1, 1] }]);
    expect(parts(await tool("read_page", { pageId: page, format: "json" })).head).not.toHaveProperty("hiddenBlocks");

    expect(JSON.parse(await tool("replace_page_content", { pageId: page, markdown: content.replace("Plain", "Plainer") }))).toEqual({ ok: true, revision: expect.any(String), hiddenBlocks: [{ type: "chart", path: [1] }] });
    expect(blocks(page)).toEqual([p("Red", { color: "red" }), chart, expect.objectContaining({ type: "heading" }), columns, p("Plainer")]);
    const before = blocks(page);
    // Unlike the chart of the page itself, the one in the columns goes with them: the refusal says so.
    await expect(tool("replace_page_content", { pageId: page, markdown: "# Lanes" })).rejects.toThrow(
      /paragraph \("Red"\), columns \("Left Right", with 1 chart\)\. Nothing was written\. .*deleted with them.*confirmLoss: true\. replace_page_section/,
    );
    await expect(tool("replace_page_section", { pageId: page, heading: "Lanes", markdown: "Six" })).rejects.toThrow('columns ("Left Right", with 1 chart)');
    expect(blocks(page)).toEqual(before);
    await tool("replace_page_section", { pageId: page, heading: "Lanes", markdown: "Six", confirmLoss: true });
    expect(blocks(page).slice(3)).toEqual([p("Six")]);
  });

  it("puts a button back that a person set up, whatever the token reaches", async () => {
    const far = ok(await boris.post("/api/databases", { workspaceId: other, parentId: null, title: "Lanes" })).json().database.id as string;
    const page = await boris.createPage(space, "Board");
    const button = { type: "buttonBlock", attrs: { config: { label: "Add", steps: [{ type: "add_row", databaseId: far, values: {} }] } } };
    await set(page, p("One"), button, p("Two"));
    const tool = await agent(await token());
    await tool("replace_page_content", { pageId: page, markdown: "Two\n\nThree" });
    expect(blocks(page)).toEqual([button, p("Two"), p("Three")]);
  });
});

describe("deleting a column", () => {
  it("takes an empty one out of a group of three, and no other", async () => {
    const page = await boris.createPage(space, "Board");
    const column = (width: number | null, ...content: ProseMirrorNode[]): ProseMirrorNode => ({ type: "column", ...(width ? { attrs: { width, blockId: `c${width}` } } : {}), content });
    await set(page, { type: "columns", content: [column(0.5, p("Left")), column(0.3, p(), p()), column(0.2, p("Right"))] }, p("Below"));
    const tool = await agent(await token());
    const remove = async (address: object) => JSON.parse(await tool("delete_page_block", { pageId: page, confirm: true, expectedRevision: parts(await tool("read_page", { pageId: page })).head.contentRevision, ...address }));
    await expect(remove({ path: [0, 0] })).rejects.toThrow("holds content");
    expect(await remove({ blockId: "c0.3" })).toMatchObject({ deleted: true, type: "column", path: [0, 1] });
    const [group, below] = blocks(page);
    expect(group!.content).toEqual([{ type: "column", attrs: { blockId: "c0.5" }, content: [p("Left")] }, { type: "column", attrs: { blockId: "c0.2" }, content: [p("Right")] }]);
    expect(below).toEqual(p("Below"));
    // Two stay two, also when one of them is empty.
    await set(page, { type: "columns", content: [column(null, p("Left")), column(null, p())] });
    await expect(remove({ path: [0, 1] })).rejects.toThrow("at least two");
    expect(blocks(page)[0]!.content).toHaveLength(2);
  });
});

describe("the editor's JSON", () => {
  it("is read and written by the tools beside Markdown", async () => {
    const tool = await agent(await token());
    const { id } = JSON.parse(await tool("create_page", { spaceId: space, title: "Pool", content: toggle })) as { id: string };
    expect(parts(await tool("read_page", { pageId: id })).content).toBe("<details>\n<summary>More</summary>\n\nHidden\n\n</details>");
    const { head, content } = parts(await tool("read_page", { pageId: id, format: "json" }));
    expect(head).toMatchObject({ id, title: "Pool", kind: "page" });
    expect(JSON.parse(content)).toEqual(toggle);
    await tool("append_to_page", { pageId: id, content: doc(p("Red", { color: "red" })) });
    expect(blocks(id)[1]).toMatchObject({ type: "paragraph", attrs: { color: "red" } });
    await tool("replace_page_content", { pageId: id, content: doc(p("Only this")) });
    expect(blocks(id)).toEqual([p("Only this")]);
    // Empty Markdown empties the page.
    await tool("replace_page_content", { pageId: id, markdown: "" });
    expect(blocks(id)).toEqual([]);

    const database = JSON.parse(await tool("create_database", { spaceId: space, title: "Shopping" })) as { id: string };
    const row = JSON.parse(await tool("add_database_row", { databaseId: database.id, values: {}, content: toggle })) as { id: string };
    expect(blocks(row.id)).toEqual(toggle.content);
  });

  it("changes a page without taking its charts and linked databases apart", async () => {
    const database = ok(await boris.post("/api/databases", { workspaceId: space, parentId: null, title: "Shopping" })).json().database as { id: string };
    const page = await boris.createPage(space, "Board");
    const [chart, link] = [randomUUID(), randomUUID()];
    await set(page, p("Before"), { type: "chart", attrs: { databaseId: database.id, kind: "bar", measure: "count", blockId: chart } }, { type: "databaseBlock", attrs: { pageId: database.id, linked: true, linkId: link } });
    const tool = await agent(await token());
    const content = JSON.parse(parts(await tool("read_page", { pageId: page, format: "json" })).content) as ProseMirrorNode;
    content.content![0] = p("After");
    await tool("replace_page_content", { pageId: page, content });
    expect(blocks(page)).toEqual([p("After"), expect.objectContaining({ type: "chart", attrs: expect.objectContaining({ blockId: chart }) }), expect.objectContaining({ attrs: expect.objectContaining({ linkId: link }) })]);
  });

  it("is taken instead of Markdown, not beside it, and only when it is the editor's", async () => {
    const page = await boris.createPage(space, "Pool");
    const tool = await agent(await token());
    for (const args of [{}, { markdown: "a", content: toggle }]) {
      for (const name of ["append_to_page", "replace_page_content"]) await expect(tool(name, { pageId: page, ...args })).rejects.toThrow("either as `markdown` or as `content`");
    }
    await expect(tool("create_page", { spaceId: space, title: "Two", markdown: "a", content: toggle })).rejects.toThrow("either as `markdown` or as `content`");
    await expect(tool("append_to_page", { pageId: page, content: doc({ type: "script" }) })).rejects.toThrow('unknown block "script"');
    const many = doc(...Array.from({ length: 8_000 }, () => p("a")));
    await expect(tool("append_to_page", { pageId: page, content: many })).rejects.toThrow("list entries and object members");
    expect(blocks(page)).toEqual([]);
    expect(((await boris.get(`/api/workspaces/${space}/pages`)).json().pages as unknown[]).length).toBe(1);
  });

  it("goes into a new row of the API, with the same checks as a page's", async () => {
    const database = ok(await boris.post("/api/databases", { workspaceId: space, parentId: null, title: "Shopping" })).json().database.id as string;
    const far = ok(await boris.post("/api/databases", { workspaceId: other, parentId: null, title: "Lanes" })).json().database.id as string;
    const bearer = await token();
    const add = (body: object) => new Client(app).post(`/api/databases/${database}/rows`, { values: {}, ...body }, { authorization: `Bearer ${bearer}` });
    const refused = async (body: object) => {
      const res = await add(body);
      return [res.statusCode, res.json().error];
    };
    expect(await refused({ content: doc({ type: "script" }) })).toEqual([400, "bad_content"]);
    expect(await refused({ content: toggle, markdown: "a" })).toEqual([400, "invalid_input"]);
    const button = (databaseId: string) => doc({ type: "buttonBlock", attrs: { config: { label: "Add", steps: [{ type: "add_row", databaseId, values: {} }] } } });
    expect(await refused({ content: button(far) })).toEqual([403, "button_out_of_scope"]);
    const { operationIds } = ok(await new Client(app).post(`/api/databases/${database}/bulk-operation-ids`, { targets: [{ kind: "create" }] }, { authorization: `Bearer ${bearer}` })).json() as { operationIds: string[] };
    expect(await refused({ content: toggle, bulkOperation: { operationId: operationIds[0] } })).toEqual([400, "invalid_bulk_input"]);
    expect((await boris.get(`/api/databases/${database}`)).json().database.rows).toEqual([]);

    // Whoever sends it writes its mentions, and sets reminders for nobody else.
    const mention = { type: "userMention", attrs: { id: randomUUID(), userId: borisId, name: "Boris", by: "somebody" } };
    const date = { type: "dateMention", attrs: { id: randomUUID(), date: "2027-01-01", reminder: "0", remindAt: "2027-01-01T09:00", remindUser: "somebody" } };
    const row = ok(await add({ content: doc({ type: "paragraph", content: [mention, date] }, ...button(database).content!) })).json().row.id as string;
    const [line, kept] = blocks(row);
    expect(line!.content![0]!.attrs).toMatchObject({ by: borisId });
    expect(line!.content![1]!.attrs).not.toHaveProperty("remindUser");
    expect(kept!.type).toBe("buttonBlock");
  });
});
