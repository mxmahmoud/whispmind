import { createHash, randomBytes, randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { apiTokens, automationRuns, automations, oauthClients, pages } from "../src/db/schema.js";
import { readContent, writeContent } from "../src/collab.js";
import { englishErrorsHeader } from "../src/i18n.js";
import { MAX_SENT_NODES } from "../src/markdown-in.js";
import { MCP_MAX_BYTES, MCP_MAX_ELEMENTS, MCP_MAX_MESSAGES } from "../src/mcp.js";
import * as Y from "yjs";
import { AGENT_ACTIONS, aggregateVisualGroups, METRIC_LABEL_MAX, METRIC_RULE_VALUE_MAX, METRIC_RULES_MAX, metricFnChange, metricModeChange, tIn, visualProgress, type DatabaseData } from "@whispmind/shared";

let app: FastifyInstance;
let boris: Client;
let personal: string;
let team: string;
let base: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  personal = await boris.personalWorkspace();
  team = (await boris.post("/api/workspaces", { name: "Équipe" })).json().workspace.id;
  base = await app.listen({ port: 0, host: "127.0.0.1" });
});

afterEach(async () => {
  await app.close();
});

async function token(workspaceIds: string[], readOnly: boolean) {
  return (await boris.post("/api/tokens", { name: "Claude", workspaceIds, readOnly, expiresInDays: null })).json().token as string;
}

async function connect(bearer: string) {
  const client = new McpClient({ name: "test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${bearer}` } } }));
  return client;
}

const call = async (client: McpClient, name: string, args: Record<string, unknown> = {}) => {
  const res = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
  return { error: res.isError ?? false, text: res.content[0]!.text, json: () => JSON.parse(res.content[0]!.text) };
};

describe("MCP server", () => {
  it("refuses requests without a valid token, pointing to OAuth discovery", async () => {
    const res = await fetch(`${base}/mcp`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe('Bearer resource_metadata="http://localhost:3000/.well-known/oauth-protected-resource/mcp", scope="read"');
    const bad = await fetch(`${base}/mcp`, { method: "POST", headers: { authorization: "Bearer nt_nope" }, body: "{}" });
    expect(bad.headers.get("www-authenticate")).toContain('error="invalid_token"');
  });

  describe("large requests", () => {
    const post = (bearer: string | null, payload: string) =>
      app.inject({ method: "POST", url: "/mcp", payload, headers: { "content-type": "application/json", ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) } });
    const overHttp = async (bearer: string, message: unknown) => {
      const res = await fetch(`${base}/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${bearer}` },
        body: JSON.stringify(message),
      });
      return { status: res.status, json: (await res.json()) as any };
    };
    const toolCall = (name: string, args: unknown) => ({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name, arguments: args } });
    const many = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`k${i}`, 0]));

    it("takes no more bytes at once however large the files are that a server takes", async () => {
      const large = await makeApp(undefined, { MAX_UPLOAD_MB: "50" });
      try {
        const owner = await setupAdmin(large);
        const bearer = (await owner.post("/api/tokens", { name: "Claude", workspaceIds: [await owner.personalWorkspace()], readOnly: false, expiresInDays: null })).json().token as string;
        const payload = JSON.stringify(toolCall("upload_attachment", { pageId: "x", filename: "a.png", mimeType: "image/png", data: "A".repeat(MCP_MAX_BYTES) }));
        const res = await large.inject({ method: "POST", url: "/mcp", payload, headers: { "content-type": "application/json", authorization: `Bearer ${bearer}` } });
        expect(res.statusCode).toBe(413);
        expect(res.json().error.message).toContain("create_upload_url");
      } finally {
        await large.close();
      }
    });

    it("answers a call with too many entries as a refusal that says the limit", async () => {
      const bearer = await token([personal], false);
      const res = await overHttp(bearer, toolCall("convert_database_property", { databaseId: "x", propertyId: "y", type: "select", mapping: many(MCP_MAX_ELEMENTS) }));
      expect(res.status).toBe(200);
      expect(res.json).toMatchObject({ jsonrpc: "2.0", id: 7, result: { isError: true, structuredContent: { error: "too_many_elements", maxElements: MCP_MAX_ELEMENTS } } });
      expect(res.json.result.content[0].text).toContain(String(MCP_MAX_ELEMENTS));
      expect(res.json.result.content[0].text).toContain("Send less at once");
      // The protocol's own client reads it as any refusal of a tool.
      const refused = await call(await connect(bearer), "add_database_row", { databaseId: "x", values: many(MCP_MAX_ELEMENTS) });
      expect(refused).toMatchObject({ error: true, text: res.json.result.content[0].text });
    });

    it("counts what is no tool's argument too, also in several messages", async () => {
      const bearer = await token([personal], false);
      const half = toolCall("add_database_row", { databaseId: "x", values: many(MCP_MAX_ELEMENTS / 2) });
      for (const message of [{ jsonrpc: "2.0", id: 1, method: "tools/list", params: many(MCP_MAX_ELEMENTS) }, [half, { jsonrpc: "2.0", id: 1, method: "tools/list", params: many(MCP_MAX_ELEMENTS / 2) }]]) {
        const res = await overHttp(bearer, message);
        expect(res.status).toBe(400);
        expect(res.json).toMatchObject({ id: null, error: { code: -32600, data: { error: "too_many_elements", maxElements: MCP_MAX_ELEMENTS } } });
      }
    });

    it("answers a request with too many bytes with the limit, and a broken one as before", async () => {
      const bearer = await token([personal], false);
      const res = await post(bearer, JSON.stringify("a".repeat(MCP_MAX_BYTES)));
      expect(res.statusCode).toBe(413);
      expect(res.json()).toMatchObject({ jsonrpc: "2.0", error: { code: -32600, data: { error: "request_too_large", maxBytes: MCP_MAX_BYTES } } });
      expect(res.json().error.message).toContain("Send less at once");
      const broken = await post(bearer, "{");
      expect(broken.statusCode).toBe(400);
      expect(broken.json().error).toBe("request_error");
    });

    it("answers a token no more than so many requests a minute", async () => {
      const bearer = await token([personal], true);
      const statuses = new Set<number>();
      for (let i = 0; i < 300; i++) statuses.add((await post(bearer, "{")).statusCode);
      expect([...statuses]).toEqual([400]);
      const late = await post(bearer, JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }));
      expect(late.statusCode).toBe(429);
      expect(Number(late.headers["retry-after"])).toBeGreaterThan(0);
      expect(late.json()).toMatchObject({ jsonrpc: "2.0", id: null, error: { data: { error: "too_many_requests" } } });
      // Another connection has its own.
      expect((await post(await token([personal], true), "{")).statusCode).toBe(400);
    });

    it("doesn't read a request without a valid token", async () => {
      for (const bearer of [null, "nt_nope"]) for (const body of ["{", JSON.stringify("a".repeat(MCP_MAX_BYTES))]) expect((await post(bearer, body)).statusCode).toBe(401);
    });

    it("takes one message in a list that calls a tool or reads pages, among a few others", async () => {
      const bearer = await token([personal], true);
      const list = { jsonrpc: "2.0", id: 1, method: "tools/list" };
      const read = toolCall("read_page", { pageId: "none" });
      const some = await overHttp(bearer, [list, read]);
      expect(some.status).toBe(200);
      expect(some.json).toHaveLength(2);
      // Pages to pick are read beside the tools: ten long ones at once would fill the memory of a small server.
      const page = { jsonrpc: "2.0", id: 9, method: "resources/read", params: { uri: "whispmind://page/none" } };
      const pages = { jsonrpc: "2.0", id: 10, method: "resources/list" };
      const typed = { jsonrpc: "2.0", id: 11, method: "completion/complete", params: { ref: { type: "ref/resource", uri: "whispmind://page/{id}" }, argument: { name: "id", value: "a" } } };
      for (const one of [page, pages, typed]) expect((await overHttp(bearer, [list, one])).status).toBe(200);
      for (const messages of [[read, { ...read, id: 8 }], [page, { ...page, id: 8 }], [read, page], [pages, typed], Array.from({ length: MCP_MAX_MESSAGES + 1 }, (_, id) => ({ ...list, id }))]) {
        const res = await overHttp(bearer, messages);
        expect(res.status).toBe(400);
        expect(res.json).toMatchObject({ id: null, error: { code: -32600, data: { error: "too_many_messages", maxMessages: MCP_MAX_MESSAGES, maxToolCalls: 1 } } });
      }
    });

    it("writes nothing of a text that makes too many blocks, whichever way it comes", async () => {
      // Two for each paragraph: itself and its text.
      const paragraphs = (n: number) => "a\n\n".repeat(n);
      const markdown = paragraphs(MAX_SENT_NODES / 2 + 1);
      const client = await connect(await token([personal], false));
      const count = () => app.db.select({ id: pages.id }).from(pages).all().length;
      const pageId = (await call(client, "create_page", { spaceId: personal, title: "Kept", markdown: "# Part\n\nold" })).json().id as string;
      const database = (await call(client, "create_database", { spaceId: personal, title: "Rows" })).json();
      // The first note makes the inbox.
      await call(client, "capture_to_inbox", { text: "First" });
      const before = count();
      for (const [name, args] of [
        ["create_page", { spaceId: personal, title: "Long", markdown }],
        ["append_to_page", { pageId, markdown }],
        ["replace_page_content", { pageId, markdown }],
        ["replace_page_section", { pageId, heading: "Part", markdown }],
        ["add_database_row", { databaseId: database.id, values: {}, markdown }],
        ["capture_to_inbox", { title: "Long", text: markdown }],
      ] as const) {
        const refused = await call(client, name, args);
        expect(refused.error, name).toBe(true);
        expect(refused.text, name).toContain("append_to_page");
        expect(refused.text.replace(/\D/g, ""), name).toBe(String(MAX_SENT_NODES));
      }
      expect(count()).toBe(before);
      expect((await call(client, "read_page", { pageId })).text).toContain("old");
      const direct = await boris.post(`/api/pages/${pageId}/content`, { markdown });
      expect(direct.statusCode).toBe(413);
      expect(direct.json()).toMatchObject({ error: "too_many_blocks", details: { maxBlocks: MAX_SENT_NODES } });
      expect(await call(client, "create_page", { spaceId: personal, title: "Longest", markdown: paragraphs(MAX_SENT_NODES / 2) })).toMatchObject({ error: false });
    });

    it("takes the largest calls the tools are made for", async () => {
      const client = await connect(await token([personal], false));
      // As long as a page's Markdown may be, in letters of two bytes, in paragraphs of a few lines.
      const markdown = `${"Съешь ещё этих мягких французских булок. ".repeat(5)}\n\n`.repeat(10_000).slice(0, 2_000_000);
      expect(markdown).toHaveLength(2_000_000);
      const page = await call(client, "create_page", { spaceId: personal, title: "Long", markdown });
      expect(page.error, page.text).toBe(false);
      // 100 rows with 100 columns each: refused only for a database that isn't there.
      const operation = () => randomUUID();
      const values = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`Column ${i}`, 1]));
      const rows = await call(client, "add_database_rows", { databaseId: "none", items: Array.from({ length: 100 }, () => ({ operationId: operation(), values })) });
      expect(rows.error, rows.text).toBe(false);
      expect(rows.json().results).toHaveLength(100);
      // 50 columns with 100 options each.
      const columns = Array.from({ length: 50 }, (_, i) => ({ name: `Column ${i}`, type: "select", options: Array.from({ length: 100 }, (_, j) => `Option ${j}`) }));
      const database = await call(client, "create_database", { spaceId: personal, title: "Wide", columns });
      expect(database.error, database.text).toBe(false);
    });
  });

  it("gives read-only tokens the reading tools only", async () => {
    const client = await connect(await token([personal], true));
    const names = (await client.listTools()).tools.map((t) => t.name);
    const readTools = ["search", "whoami", "list_spaces", "list_pages", "read_page", "list_databases", "get_database", "get_database_schema", "query_database", "download_attachment", "list_database_views", "list_database_charts", "list_linked_database_views", "list_dashboard_widgets", "list_dashboard_layout", "list_page_versions", "read_page_version", "get_bulk_receipts", "aggregate_database", "list_database_automations", "create_database_export", "list_daily_notes", "list_templates", "list_row_templates", "read_attachment", "list_todos", "list_comments"];
    const writeTools = [
      "create_page",
      "capture_to_inbox",
      "update_page",
      "append_to_page",
      "replace_page_content",
      "replace_page_section",
      "restore_page_version",
      "duplicate_page",
      "move_page",
      "trash_page",
      "list_trash",
      "restore_from_trash",
      "create_database",
      "create_database_property",
      "update_database_property",
      "delete_database_property",
      "convert_database_property",
      "restore_database_property_snapshot",
      "merge_select_options",
      "set_database_structure",
      "set_database_unique_constraints",
      "create_database_automation",
      "set_template_schedule",
      "import_database",
      "update_database_automation",
      "delete_database_automation",
      "create_database_view",
      "update_database_view",
      "delete_database_view",
      "append_database_chart",
      "create_dashboard_widget",
      "create_dashboard_column_group",
      "resize_dashboard_column_group",
      "update_dashboard_widget",
      "create_map_block",
      "update_map_block",
      "delete_page_block",
      "create_linked_database_view",
      "add_linked_database_view",
      "update_linked_database_view",
      "add_database_row",
      "update_database_row",
      "duplicate_database_row",
      "move_database_row",
      "create_row_template",
      "set_default_row_template",
      "reorder_database_properties",
      "reorder_database_views",
      "issue_bulk_operation_ids",
      "add_database_rows",
      "update_database_rows",
      "upsert_database_rows",
      "upload_attachment",
      "create_upload_url",
      "set_page_covers",
      "delete_attachment",
      "open_daily_note",
      "use_template",
      "add_reminder",
      "check_todo",
      "add_comment",
      "resolve_comment",
      "describe_format",
    ];
    expect(names.sort()).toEqual([...readTools].sort());
    const full = await connect(await token([personal], false));
    const fullNames = (await full.listTools()).tools.map((t) => t.name);
    expect(fullNames.sort()).toEqual([...readTools, ...writeTools].sort());
    // Renaming a file stays with the web interface: an API token doesn't reach that route (attachment-rename.test.ts).
    expect(fullNames).not.toContain("rename_attachment");
    // Image imports are offered to write tokens only once an administrator turns them on.
    expect((await boris.put("/api/admin/settings", { imageImports: true })).statusCode).toBe(200);
    expect((await (await connect(await token([personal], true))).listTools()).tools.map((t) => t.name).sort()).toEqual([...readTools].sort());
    expect((await full.listTools()).tools.map((t) => t.name).sort()).toEqual([...readTools, ...writeTools, "import_images_from_urls"].sort());
  });

  it("says with the routine tools what a formula or calculation may take from another database", async () => {
    const client = await connect(await token([personal], false));
    const { tools } = await client.listTools();
    for (const name of ["create_database_automation", "update_database_automation"])
      expect(tools.find((t) => t.name === name)!.description, name).toContain(
        "a formula or calculation takes from another database only when everyone who can open this database, the row it runs on and the page or database the step writes to can open that one too; otherwise the step fails before it writes anything.",
      );
  });

  it("says with the routine tools what a limited token is refused", async () => {
    const client = await connect(await token([personal], false));
    const { tools } = await client.listTools();
    for (const name of ["create_database_automation", "update_database_automation"])
      expect(tools.find((t) => t.name === name)!.description!.toLowerCase(), name).toContain(
        "steps may only name databases, pages and templates your token reaches, and no formula or calculation in them may take a value over a relation from outside its spaces, nor may a step fill in a relation to a database outside them",
      );
  });

  it("creates native column groups and places all supported dashboard blocks without replacing content", async () => {
    const client = await connect(await token([personal], false));
    const invoke = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    try {
      const pageId = await boris.createPage(personal, "Synthetic layout");
      await writeContent(app.collab, app.db, pageId, { type: "doc", content: [
        { type: "paragraph", content: [{ type: "text", text: "Keep editorial text" }] },
        { type: "columns", content: [{ type: "column", content: [{ type: "paragraph" }] }, { type: "column", content: [{ type: "paragraph" }] }] },
      ] }, null);
      const list = () => invoke("list_dashboard_layout", { pageId });
      const remotePageId = await boris.createPage(team, "Outside token scope");
      expect((await call(client, "list_dashboard_layout", { pageId: remotePageId })).error).toBe(true);
      const initial = await list();
      expect(initial.blocks).toContainEqual(expect.objectContaining({ kind: "column", blockId: null, path: [1, 0], targetable: false }));
      expect(await list()).toEqual(initial);
      const blockId = randomUUID(), columnIds = [randomUUID(), randomUUID()];
      const args = { pageId, blockId, columnIds, widths: [0.6, 0.4], expectedRevision: initial.revision, placement: { index: 1, expectedRevision: initial.revision } };
      expect((await call(client, "create_dashboard_column_group", { ...args, widths: [0.6, 0.5] })).error).toBe(true);
      expect((await call(client, "create_dashboard_column_group", { ...args, columnIds: [blockId, columnIds[0]] })).error).toBe(true);
      const group = await invoke("create_dashboard_column_group", args);
      expect(group).toMatchObject({ blockId, columns: [{ blockId: columnIds[0], width: 0.6, path: [1, 0] }, { blockId: columnIds[1], width: 0.4, path: [1, 1] }] });
      expect(await invoke("create_dashboard_column_group", args)).toEqual(group);
      expect((await call(client, "create_dashboard_column_group", { ...args, blockId: randomUUID(), columnIds: [randomUUID(), randomUUID()] })).error).toBe(true);
      const db = await invoke("create_database", { spaceId: personal, title: "Synthetic source", columns: [{ name: "Date", type: "date" }, { name: "Done", type: "checkbox" }] });
      const originalViews = await invoke("list_database_views", { databaseId: db.id });
      for (const [i, type] of ["table", "board", "list", "gallery", "calendar", "timeline"].entries()) {
        const revision = (await list()).revision;
        const placed = await invoke("create_linked_database_view", { pageId, databaseId: db.id, linkId: "layout-" + i, name: type, type, placement: { parentColumnId: columnIds[0], index: i + 1, expectedRevision: revision } });
        expect(placed.path).toEqual([1, 0, i + 1]);
      }
      const configs = [
        { kind: "databaseRows", databaseId: db.id },
        { kind: "progressBar", databaseId: db.id },
        { kind: "chart", databaseId: db.id },
        { kind: "calendarBlock", sources: [{ databaseId: db.id, propertyId: null, color: "blue" }] },
        { kind: "upcomingEvents", sources: [{ databaseId: db.id, propertyId: null, color: "blue" }] },
        { kind: "quoteOfDay", databaseId: db.id },
      ];
      for (const [i, config] of configs.entries()) {
        const revision = (await list()).revision;
        const input = { pageId, blockId: randomUUID(), expectedRevision: revision, config, placement: { parentColumnId: columnIds[1], index: i + 1, expectedRevision: revision } };
        const placed = await invoke("create_dashboard_widget", input);
        expect(placed.path).toEqual([1, 1, i + 1]);
        expect(await invoke("create_dashboard_widget", input)).toEqual(placed);
      }
      const beforeResize = await list();
      const linkedBefore = (await invoke("list_linked_database_views", { pageId })).blocks;
      const widgetsBefore = (await invoke("list_dashboard_widgets", { pageId })).blocks;
      const persisted = () => {
        const row = app.db.$client.prepare("SELECT content_state FROM pages WHERE id = ?").get(pageId) as { content_state: Buffer };
        const doc = new Y.Doc();
        Y.applyUpdate(doc, row.content_state);
        const walk = (parent: Y.XmlFragment | Y.XmlElement): unknown[] => parent.toArray().map(child => ({
          id: Y.createRelativePositionFromTypeIndex(child, 0).type,
          ...(child instanceof Y.XmlElement ? { children: walk(child) } : {}),
        }));
        const identities = walk(doc.getXmlFragment("default"));
        doc.destroy();
        return identities;
      };
      const identities = persisted();
      const resize = { pageId, blockId, columnIds, widths: [0.35, 0.65], expectedRevision: beforeResize.revision };
      for (const bad of [
        { ...resize, widths: [0.35, 0.6] },
        { ...resize, widths: [0.35001, 0.64999] },
        { ...resize, columnIds: [...columnIds].reverse() },
        { ...resize, columnIds: [columnIds[0], columnIds[0]] },
        { ...resize, columnIds: [columnIds[0], randomUUID()] },
        { ...resize, blockId: randomUUID() },
        { ...resize, expectedRevision: initial.revision },
        { ...resize, pageId: remotePageId },
      ]) expect((await call(client, "resize_dashboard_column_group", bad)).error).toBe(true);
      expect(await list()).toEqual(beforeResize);
      expect(persisted()).toEqual(identities);
      const resized = await invoke("resize_dashboard_column_group", resize);
      expect(resized.columns.map((c: { width: number }) => c.width)).toEqual([0.35, 0.65]);
      expect(resized.revision).not.toBe(beforeResize.revision);
      expect((await call(client, "resize_dashboard_column_group", resize)).error).toBe(true);
      expect(await invoke("resize_dashboard_column_group", { ...resize, expectedRevision: resized.revision })).toEqual(resized);
      expect(persisted()).toEqual(identities);
      expect((await invoke("list_linked_database_views", { pageId })).blocks).toEqual(linkedBefore);
      expect((await invoke("list_dashboard_widgets", { pageId })).blocks).toEqual(widgetsBefore);
      const reset = await invoke("resize_dashboard_column_group", { ...resize, expectedRevision: resized.revision, widths: null });
      expect(reset.columns.map((c: { width: number | null }) => c.width)).toEqual([null, null]);
      expect(persisted()).toEqual(identities);
      expect((await invoke("list_linked_database_views", { pageId })).blocks).toEqual(linkedBefore);
      expect((await invoke("list_dashboard_widgets", { pageId })).blocks).toEqual(widgetsBefore);
      // Side by side on a phone too: set and taken back alone, without a word about the widths or anything written anew.
      const { widths: _widths, ...same } = resize;
      const wide = await invoke("resize_dashboard_column_group", { ...resize, expectedRevision: reset.revision });
      expect(wide.keepRow).toBe(false);
      expect((await call(client, "resize_dashboard_column_group", { ...same, expectedRevision: wide.revision })).error).toBe(true);
      const kept = await invoke("resize_dashboard_column_group", { ...same, keepRow: true, expectedRevision: wide.revision });
      expect(kept).toEqual({ ...wide, keepRow: true, revision: kept.revision });
      expect(kept.revision).not.toBe(wide.revision);
      expect(await invoke("resize_dashboard_column_group", { ...same, keepRow: true, expectedRevision: kept.revision })).toEqual(kept);
      expect((await list()).blocks.filter((b: { kind: string }) => b.kind === "columns").map((b: { keepRow: boolean }) => b.keepRow)).toEqual([true, false]);
      expect((await call(client, "create_dashboard_column_group", { ...args, widths: resize.widths, placement: undefined })).error).toBe(true);
      expect((await invoke("resize_dashboard_column_group", { ...same, keepRow: false, widths: null, expectedRevision: kept.revision })).revision).toBe(reset.revision);
      expect(persisted()).toEqual(identities);
      const beside = await boris.createPage(personal, "Synthetic tiles");
      const tiles = { pageId: beside, blockId: randomUUID(), columnIds: [randomUUID(), randomUUID()], keepRow: true, expectedRevision: (await invoke("list_dashboard_layout", { pageId: beside })).revision };
      const made = await invoke("create_dashboard_column_group", tiles);
      expect(made.keepRow).toBe(true);
      expect(await invoke("create_dashboard_column_group", tiles)).toEqual(made);
      const final = await list();
      const locked = await boris.patch("/api/pages/" + pageId, { locked: true });
      expect(locked.statusCode).toBe(200);
      expect((await list()).canEdit).toBe(false);
      expect((await call(client, "create_dashboard_column_group", { ...args, expectedRevision: final.revision })).error).toBe(true);
      expect((await call(client, "resize_dashboard_column_group", { ...resize, expectedRevision: final.revision })).error).toBe(true);
      expect((await boris.patch("/api/pages/" + pageId, { locked: false })).statusCode).toBe(200);
      expect(final.blocks.filter((b: { kind: string }) => b.kind === "databaseBlock")).toHaveLength(6);
      expect((await invoke("list_dashboard_widgets", { pageId })).blocks).toHaveLength(6);
      expect(await invoke("list_database_views", { databaseId: db.id })).toEqual(originalViews);
      expect((await call(client, "read_page", { pageId })).text).toContain("Keep editorial text");
      const stale = { pageId, blockId: randomUUID(), expectedRevision: initial.revision, config: configs[0], placement: { parentColumnId: columnIds[1], index: 0, expectedRevision: initial.revision } };
      expect((await call(client, "create_dashboard_widget", stale)).error).toBe(true);
      expect((await call(client, "create_dashboard_widget", { ...stale, expectedRevision: final.revision, placement: { parentColumnId: blockId, index: 0, expectedRevision: final.revision } })).error).toBe(true);
      expect(await list()).toEqual(final);
      const readOnlyBearer = await token([personal], true);
      const readonly = await connect(readOnlyBearer);
      try {
        const readOnlyLayout = await call(readonly, "list_dashboard_layout", { pageId });
        expect(readOnlyLayout.error).toBe(false);
        expect(readOnlyLayout.json().canEdit).toBe(false);
        const names = (await readonly.listTools()).tools.map(t => t.name);
        expect(names).not.toContain("create_dashboard_column_group");
        expect(names).not.toContain("resize_dashboard_column_group");
        const body = { blockId, columnIds, widths: resize.widths, expectedRevision: final.revision };
        const endpoint = "/api/pages/" + pageId + "/dashboard-layout";
        const denied = await app.inject({ method: "PATCH", url: endpoint, headers: { authorization: "Bearer " + readOnlyBearer }, payload: body });
        expect(denied.statusCode).toBe(403);
        const member = await inviteUser(app, boris, { name: "Layout viewer", email: "layout-viewer@example.org", password: "synthetic-password" });
        expect((await boris.put("/api/pages/" + pageId + "/shares", { userId: await member.id(), role: "viewer" })).statusCode).toBe(200);
        expect((await member.patch(endpoint, body)).statusCode).toBeGreaterThanOrEqual(400);
        expect(await list()).toEqual(final);
        expect(persisted()).toEqual(identities);
      } finally { await readonly.close(); }
    } finally { await client.close(); }
  }, 30_000);

  it("resizes only complete native groups and refuses malformed, legacy or unauthorized targets before writing", async () => {
    const pageId = await boris.createPage(personal, "Synthetic resize boundaries");
    const endpoint = "/api/pages/" + pageId + "/dashboard-layout";
    const groupId = randomUUID(), columnIds = [randomUUID(), randomUUID(), randomUUID()];
    const legacyId = randomUUID(), legacyColumn = randomUUID();
    const ambiguousId = randomUUID(), ambiguousColumn = randomUUID();
    const unsupportedId = randomUUID(), unsupportedColumns = [randomUUID(), randomUUID()];
    const column = (blockId?: string) => ({
      type: "column", ...(blockId === undefined ? {} : { attrs: { blockId } }), content: [{ type: "paragraph" }],
    });
    const group = (blockId: string, columns: ReturnType<typeof column>[]) => ({
      type: "columns", attrs: { blockId }, content: columns,
    });
    const nested = group(groupId, columnIds.map(id => column(id)));
    await writeContent(app.collab, app.db, pageId, { type: "doc", content: [
      { type: "columns", content: [{ type: "column", content: [nested] }, column()] },
      group(legacyId, [column(legacyColumn), column()]),
      group(ambiguousId, [column(ambiguousColumn), column(ambiguousColumn)]),
      { type: "callout", content: [group(unsupportedId, unsupportedColumns.map(id => column(id)))] },
    ] }, null);
    const initial = (await boris.get(endpoint)).json();
    const input = { blockId: groupId, columnIds, widths: [0.2, 0.3, 0.5], expectedRevision: initial.revision };
    const state = () => (app.db.$client.prepare("SELECT content_state FROM pages WHERE id = ?").get(pageId) as { content_state: Buffer }).content_state;
    const before = state();
    const patch = (body: object) => boris.patch(endpoint, body);
    for (const body of [
      { ...input, blockId: legacyId, columnIds: [legacyColumn, randomUUID()], widths: [0.5, 0.5] },
      { ...input, blockId: ambiguousId, columnIds: [ambiguousColumn, randomUUID()], widths: [0.5, 0.5] },
      { ...input, blockId: unsupportedId, columnIds: unsupportedColumns, widths: [0.5, 0.5] },
      { ...input, columnIds: columnIds.slice(0, 2), widths: [0.5, 0.5] },
      { ...input, columnIds: [columnIds[0], columnIds[1], randomUUID()] },
    ]) {
      const res = await patch(body);
      expect(res.statusCode, res.body).toBe(409);
    }
    for (const body of [
      { ...input, placement: { index: 0 } }, { ...input, attrs: { width: 1 } },
      { ...input, widths: undefined }, { ...input, widths: [0.4, 0.6] },
      { ...input, widths: [0.00001, 0.49999, 0.5] },
    ]) {
      const res = await patch(body);
      expect(res.statusCode, res.body).toBe(400);
    }
    const outside = await token([team], false);
    const denied = await app.inject({ method: "PATCH", url: endpoint, headers: { authorization: "Bearer " + outside }, payload: input });
    expect(denied.statusCode, denied.body).toBe(404);
    expect((await boris.patch("/api/pages/" + pageId, { locked: true })).statusCode).toBe(200);
    expect((await patch(input)).statusCode).toBe(423);
    expect((await boris.patch("/api/pages/" + pageId, { locked: false })).statusCode).toBe(200);
    expect(state()).toEqual(before);
    expect((await boris.get(endpoint)).json()).toEqual(initial);
    const resize = await patch(input);
    expect(resize.statusCode, resize.body).toBe(200);
    expect(resize.json()).toMatchObject({ blockId: groupId, path: [0, 0, 0], columns: columnIds.map((blockId, i) => ({ blockId, width: input.widths[i] })) });
    expect((await patch(input)).statusCode).toBe(409);
    const reset = await patch({ ...input, widths: null, expectedRevision: resize.json().revision });
    expect(reset.statusCode, reset.body).toBe(200);
    expect((await boris.get(endpoint)).json()).toEqual(initial);
  });

  it("advertises portable input schemas for both token scopes", async () => {
    // Some catalog consumers do not support ECMAScript Unicode property escapes.
    // Inspect the actual tools/list payload, including nested schemas.
    function checkPatterns(value: unknown, path: string) {
      if (!value || typeof value !== "object") return;
      for (const [key, child] of Object.entries(value)) {
        const location = path + "." + key;
        if (key === "pattern" && typeof child === "string") {
          expect(child, location).not.toMatch(/\\[pP]\{/);
        }
        checkPatterns(child, location);
      }
    }
    for (const [readOnly, imageImports] of [[true, false], [false, false], [false, true]]) {
      expect((await boris.put("/api/admin/settings", { imageImports })).statusCode).toBe(200);
      const client = await connect(await token([personal], readOnly));
      try {
        const { tools } = await client.listTools();
        expect(tools).toHaveLength(readOnly ? 27 : imageImports ? 91 : 90);
        for (const tool of tools) checkPatterns(tool.inputSchema, tool.name);
        for (const name of ["read_page", "query_database"]) {
          const schema = tools.find(t => t.name === name)!.inputSchema;
          expect(schema.properties?.includeFileProperties).toMatchObject({ type: "boolean" });
          expect(schema.properties?.includeRowRevision).toMatchObject({ type: "boolean" });
          expect(schema.required ?? []).not.toContain("includeFileProperties");
          expect(schema.required ?? []).not.toContain("includeRowRevision");
        }
        for (const name of ["query_database", "aggregate_database"]) {
          const schema = tools.find(t => t.name === name)!.inputSchema;
          expect(schema.properties?.search, name).toMatchObject({ type: "string", maxLength: 200 });
          expect(schema.required ?? [], name).not.toContain("search");
        }
        if (!readOnly) {
          const upload = tools.find(t => t.name === "upload_attachment")!.inputSchema.properties?.mimeType as { enum: string[] };
          expect(upload.enum.filter(type => type.startsWith("audio/")).sort()).toEqual(["audio/aac", "audio/flac", "audio/mp4", "audio/mpeg", "audio/ogg", "audio/wav", "audio/webm"]);
        }
        if (!readOnly) {
          for (const name of ["add_database_rows", "update_database_rows"]) {
            const schema = tools.find(t => t.name === name)!.inputSchema;
            expect(schema.properties?.items).toMatchObject({
              type: "array", minItems: 1, maxItems: 100,
              items: { type: "object", properties: { operationId: { type: "string" }, values: { type: "object" } } },
            });
          }
        }
        if (!readOnly) {
          // The settings themselves are said by describe_format (mcp-size.test.ts).
          expect((await call(client, "describe_format", { kind: "property" })).text).toMatch(/prefix\?: string {2}\/\/ Unique ID prefix: 0–20/);
          expect((await call(client, "describe_format", { kind: "view" })).text).toMatch(/rowLimit\?: integer \(1 to 500\) \| null {2}\/\/ .*Show more/);
        }
      } finally {
        await client.close();
      }
    }
  });

  it("preserves native Unicode prefix validation on MCP property creation and update", async () => {
    const client = await connect(await token([personal], false));
    const db = (await call(client, "create_database", { spaceId: personal, title: "Prefix tests" })).json();
    const databaseId = db.id;
    const create = (name: string, prefix: unknown) =>
      call(client, "create_database_property", { databaseId, name, type: "unique_id", config: { prefix } });
    const update = (propertyId: string, prefix: unknown) =>
      call(client, "update_database_property", { databaseId, propertyId, config: { prefix } });
    const valid = ["", "TASK_123", "É漢字_١", "𐐀".repeat(20), "  É_1  "];
    for (const [index, prefix] of valid.entries()) {
      const result = await create("ID " + index, prefix);
      expect(result.error, result.text).toBe(false);
      expect(result.json().config.prefix).toBe(prefix.trim());
    }
    const created = await create("Editable ID", "INITIAL");
    expect(created.error, created.text).toBe(false);
    const propertyId = created.json().id;
    for (const prefix of valid) {
      const result = await update(propertyId, prefix);
      expect(result.error, result.text).toBe(false);
      expect(result.json().config.prefix).toBe(prefix.trim());
    }
    const invalid = ["A-B", "A B", "A!", "😀", "e\u0301", "A".repeat(21), "𐐀".repeat(21), 123, null];
    for (const [index, prefix] of invalid.entries()) {
      expect((await create("Invalid " + index, prefix)).error).toBe(true);
      expect((await update(propertyId, prefix)).error).toBe(true);
    }
    const omitted = await call(client, "create_database_property", { databaseId, name: "No prefix", type: "unique_id", config: {} });
    expect(omitted.error, omitted.text).toBe(false);
    const renamed = await call(client, "update_database_property", { databaseId, propertyId, name: "Renamed ID" });
    expect(renamed.error, renamed.text).toBe(false);
    const schema = (await call(client, "get_database_schema", { databaseId })).json();
    expect(schema.properties.find((p: { id: string }) => p.id === propertyId)).toMatchObject({ name: "Renamed ID", config: { prefix: "É_1" } });
    // What it was called before is for the app's editor.
    const before = (await boris.get(`/api/databases/${databaseId}`)).json().database.properties.find((p: { id: string }) => p.id === propertyId).formerNames;
    expect(before).toHaveLength(1);
    expect(JSON.stringify(schema)).not.toContain("formerNames");
    expect(schema.properties.some((p: { name: string }) => p.name.startsWith("Invalid "))).toBe(false);
  });

  it("lists, creates, reads and writes pages within the token's spaces", async () => {
    await boris.createPage(team, "Hors de portée");
    const client = await connect(await token([personal], false));
    const spaces = (await call(client, "list_spaces")).json();
    expect(spaces).toEqual([{ id: personal, name: "Personal space", kind: "personal", role: "owner" }]);
    expect((await call(client, "list_pages", { spaceId: team })).error).toBe(true);

    const created = (await call(client, "create_page", { spaceId: personal, title: "Courses", markdown: "- [ ] Pain\n- [ ] Lait" })).json();
    await call(client, "append_to_page", { pageId: created.id, markdown: "Penser au **fromage**." });
    const read = await call(client, "read_page", { pageId: created.id });
    expect(read.text).toContain('"title":"Courses"');
    expect(read.text).toContain("- [ ] Pain");
    expect(read.text).toContain("Penser au **fromage**.");
    expect((await call(client, "list_pages", { spaceId: personal })).json().map((p: { title: string }) => p.title)).toContain("Courses");

    await call(client, "replace_page_content", { pageId: created.id, markdown: "# Liste\nTout est acheté." });
    expect((await boris.get(`/api/pages/${created.id}/content`)).json().markdown).toBe("# Liste\n\nTout est acheté.");

    // The versions it wrote are marked with the token's name; the activity log lists what it did.
    const versions = (await boris.get(`/api/pages/${created.id}/history`)).json().versions;
    expect(versions[0]).toMatchObject({ agent: "Claude", authors: [{ name: "Boris" }] });
    const activity = (await boris.get("/api/tokens/activity")).json().activity;
    expect(activity.map((a: { action: string }) => a.action)).toEqual(["content.replace", "content.append", "page.create"]);
    expect(activity[0]).toMatchObject({ agent: "Claude", pageId: created.id, pageTitle: "Courses" });
  });

  it("creates, fills and queries databases by column and option names", async () => {
    const client = await connect(await token([personal], false));
    const db = (
      await call(client, "create_database", {
        spaceId: personal,
        title: "Tâches",
        columns: [
          { name: "Statut", type: "select", options: ["À faire", "Fait"] },
          { name: "Échéance", type: "date" },
        ],
      })
    ).json();
    expect(db.columns.map((c: { name: string }) => c.name)).toEqual(["Nom", "Statut", "Échéance"]);
    const row = (await call(client, "add_database_row", { databaseId: db.id, values: { Nom: "Filtre", Statut: "À faire" }, markdown: "Réf. F-12" })).json();
    await call(client, "add_database_row", { databaseId: db.id, values: { Nom: "Pneus", Statut: "Fait" } });
    await call(client, "update_database_row", { databaseId: db.id, rowId: row.id, values: { Échéance: { start: "2026-11-15" } } });

    const open = (await call(client, "query_database", { databaseId: db.id, filters: [{ column: "Statut", operator: "is", value: "À faire" }] })).json();
    expect(open.total).toBe(1);
    expect(open.rows[0]).toMatchObject({ id: row.id, title: "Filtre", values: { Nom: "Filtre", Statut: "À faire", Échéance: { start: "2026-11-15" } } });

    const page = await call(client, "read_page", { pageId: row.id });
    expect(page.text).toContain('"Statut":"À faire"');
    expect(page.text).toContain("Réf. F-12");
    expect((await call(client, "get_database", { databaseId: db.id })).json()).toMatchObject({ rowCount: 2 });
  });

  it("bulk writes preserve identity, order, partial success, revision guards and concurrent deduplication", async () => {
    const bearer = await token([personal], false);
    const client = await connect(bearer);
    const other = await connect(bearer);
    const invoke = async (name: string, args: Record<string, unknown>, c = client) => {
      const result = await call(c, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    try {
      const db = await invoke("create_database", { spaceId: personal, title: "Synthetic bulk", columns: [{ name: "Score", type: "number" }] });
      const issue = async (rowId?: string) => (await invoke("issue_bulk_operation_ids", { databaseId: db.id, targets: [rowId === undefined ? { kind: "create" } : { kind: "update", rowId }] })).operationIds[0] as string;
      const first = { operationId: await issue(), values: { Score: 1 }, markdown: "Synthetic note" };
      const invalid = { operationId: await issue(), values: { Score: "invalid" } };
      const second = { operationId: await issue(), values: { Score: 2 } };
      const args = { databaseId: db.id, items: [first, invalid, second] };
      const result = await invoke("add_database_rows", args);
      expect(result.results.map((r: { status: string }) => r.status)).toEqual(["committed", "rejected", "committed"]);
      expect(result.results.map((r: { index: number }) => r.index)).toEqual([0, 1, 2]);
      const rowId = result.results[0].rowId;
      const repeated = await invoke("add_database_rows", { databaseId: db.id, items: [first] });
      expect(repeated.results[0]).toMatchObject({ status: "replayed", rowId });
      const changed = await invoke("add_database_rows", { databaseId: db.id, items: [{ ...first, values: { Score: 9 } }] });
      expect(changed.results[0].status).toBe("conflict");
      const simultaneous = { databaseId: db.id, items: [{ operationId: await issue(), values: { Score: 3 } }] };
      const attempts = await Promise.all([invoke("add_database_rows", simultaneous), invoke("add_database_rows", simultaneous, other)]);
      expect(attempts.map(r => r.results[0].status)).toContain("committed");
      expect(attempts.filter(r => r.results[0].status === "committed")).toHaveLength(1);
      const query = () => invoke("query_database", { databaseId: db.id, includeRowRevision: true });
      const before = await query();
      expect(before.total).toBe(3);
      const revision = before.rows.find((r: { id: string }) => r.id === rowId).revision;
      expect(typeof revision).toBe("string");
      const patch = { operationId: await issue(rowId), rowId, values: { Score: 7 }, expectedRevision: revision };
      const update = await invoke("update_database_rows", { databaseId: db.id, items: [patch] });
      expect(update.results[0].status).toBe("committed");
      const stale = await invoke("update_database_rows", { databaseId: db.id, items: [{ ...patch, operationId: await issue(rowId), values: { Score: 8 } }] });
      expect(stale.results[0].status).toBe("conflict");
      const replay = await invoke("update_database_rows", { databaseId: db.id, items: [patch] });
      expect(replay.results[0].status).toBe("replayed");
      expect((await query()).rows.find((r: { id: string }) => r.id === rowId).values.Score).toBe(7);
      expect((await invoke("query_database", { databaseId: db.id })).rows[0]).not.toHaveProperty("revision");
      expect((await call(client, "read_page", { pageId: rowId })).text).toContain("Synthetic note");
      const duplicate = await call(client, "add_database_rows", { databaseId: db.id, items: [second, second] });
      expect(duplicate.error).toBe(true);
      expect((await query()).total).toBe(3);
    } finally {
      await other.close();
      await client.close();
    }
  });

  it("creates and updates typed properties, reciprocal relations, formulas and rollups", async () => {
    const client = await connect(await token([personal], false));
    const invoke = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const projects = await invoke("create_database", { spaceId: personal, title: "Projects", columns: [{ name: "Score", type: "number" }] });
    const tasks = await invoke("create_database", { spaceId: personal, title: "Tasks", columns: [{ name: "Score", type: "number" }] });
    const schema = (databaseId: string) => invoke("get_database_schema", { databaseId });
    const create = (databaseId: string, name: string, type: string, config: object = {}, twoWay?: boolean) =>
      invoke("create_database_property", { databaseId, name, type, config, ...(twoWay === undefined ? {} : { twoWay }) });
    const taskScore = (await schema(tasks.id)).properties.find((p: { name: string }) => p.name === "Score");
    const link = await create(projects.id, "Linked tasks", "relation", { databaseId: tasks.id }, true);
    const twin = (await schema(tasks.id)).properties.find((p: { id: string }) => p.id === link.config.twinPropertyId);
    expect(twin.config).toMatchObject({ databaseId: projects.id, twinPropertyId: link.id });
    const rollup = await create(projects.id, "Total", "rollup", { relationPropertyId: link.id, targetPropertyId: taskScore.id, rollupFunction: "sum" });
    const formula = await create(tasks.id, "Double", "formula", { expression: 'prop("Score") * 2' });
    const task = await invoke("add_database_row", { databaseId: tasks.id, values: { Score: 7 } });
    const project = await invoke("add_database_row", { databaseId: projects.id, values: { "Linked tasks": [task.id] } });
    const read = async (databaseId: string, rowId: string) => (await invoke("query_database", { databaseId })).rows.find((r: { id: string }) => r.id === rowId).values;
    expect((await read(projects.id, project.id)).Total).toEqual({ kind: "number", value: 7 });
    expect((await read(tasks.id, task.id)).Double).toEqual({ kind: "number", value: 14 });
    expect((await read(tasks.id, task.id))[twin.name]).toEqual([expect.objectContaining({ id: project.id })]);
    await invoke("update_database_row", { databaseId: tasks.id, rowId: task.id, values: { Score: 9 } });
    expect((await read(projects.id, project.id)).Total).toEqual({ kind: "number", value: 9 });
    await invoke("update_database_property", { databaseId: tasks.id, propertyId: formula.id, config: { expression: 'prop("Score") * 3' } });
    expect((await read(tasks.id, task.id)).Double).toEqual({ kind: "number", value: 27 });
    await invoke("update_database_property", { databaseId: projects.id, propertyId: rollup.id, name: "Total score" });
    expect((await read(projects.id, project.id))["Total score"]).toEqual({ kind: "number", value: 9 });
    expect((await schema(projects.id)).properties.find((p: { id: string }) => p.id === rollup.id).config).toMatchObject({ relationPropertyId: link.id, targetPropertyId: taskScore.id, rollupFunction: "sum" });

    // Filtered rollups, the latest value by date, a rollup of a rollup and a ratio formula shown as a percentage.
    const due = await create(tasks.id, "Due", "date");
    const second = await invoke("add_database_row", { databaseId: tasks.id, values: { Score: 2, Due: { start: "2030-01-02" } } });
    await invoke("update_database_row", { databaseId: tasks.id, rowId: task.id, values: { Due: { start: "2030-01-01" } } });
    await invoke("update_database_row", { databaseId: projects.id, rowId: project.id, values: { "Linked tasks": [task.id, second.id] } });
    const high = await create(projects.id, "High", "rollup", { relationPropertyId: link.id, targetPropertyId: taskScore.id, rollupFunction: "count_all",
      rollupFilter: { propertyId: taskScore.id, operator: "gt", value: 5 } });
    await create(projects.id, "Latest score", "rollup", { relationPropertyId: link.id, targetPropertyId: taskScore.id, rollupFunction: "latest_value", rollupDateProperty: due.id });
    await create(projects.id, "Share", "formula", { expression: 'divide(prop("High"), 2)', formulaFormat: "percent_ratio" });
    const back = await create(tasks.id, "Project totals", "rollup", { relationPropertyId: twin.id, targetPropertyId: rollup.id, rollupFunction: "sum" });
    const values = await read(projects.id, project.id);
    expect(values.High).toEqual({ kind: "count", value: 1 });
    expect(values["Latest score"]).toEqual({ kind: "list", values: [2] });
    expect(values.Share).toEqual({ kind: "number", value: 0.5 });
    expect((await read(tasks.id, task.id))["Project totals"]).toEqual({ kind: "number", value: 11 });
    expect((await schema(projects.id)).properties.find((p: { id: string }) => p.id === high.id).config.rollupFilter).toEqual({ propertyId: taskScore.id, operator: "gt", value: 5 });
    // A loop of rollups is refused, naming both properties.
    const loop = await call(client, "update_database_property", { databaseId: projects.id, propertyId: rollup.id, config: { targetPropertyId: back.id } });
    expect(loop.error).toBe(true);
    expect(loop.text).toContain("Total score");
    expect(loop.text).toContain("Project totals");
  });

  it("sets and removes a property's default value, with the checks of the app", async () => {
    const client = await connect(await token([personal], false));
    const invoke = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const db = await invoke("create_database", { spaceId: personal, title: "Requests", columns: [{ name: "Code", type: "text" }] });
    const options = [{ id: "new", name: "New", color: "gray" }, { id: "done", name: "Done", color: "green" }];
    const stage = await invoke("create_database_property", { databaseId: db.id, name: "Stage", type: "select", config: { options, default: "new" } });
    expect(stage.config.default).toBe("new");
    const owner = await invoke("create_database_property", { databaseId: db.id, name: "Owner", type: "person", config: { default: { kind: "creator" } } });
    const due = await invoke("create_database_property", { databaseId: db.id, name: "Due", type: "date", config: { default: { kind: "today", plusDays: 7 } } });
    // A new row without those values gets them.
    const row = await invoke("add_database_row", { databaseId: db.id, values: { Code: "A-1" } });
    const rows = (await boris.get(`/api/databases/${db.id}`)).json().database.rows as { id: string; values: Record<string, unknown> }[];
    const values = rows.find((r) => r.id === row.id)!.values;
    expect(values[stage.id]).toBe("new");
    expect(values[owner.id]).toEqual([await boris.id()]);
    expect(values[due.id]).toMatchObject({ start: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });

    // Changed, and removed with null; the other settings stay.
    expect((await invoke("update_database_property", { databaseId: db.id, propertyId: stage.id, config: { default: "done" } })).config).toMatchObject({ options, default: "done" });
    const cleared = await invoke("update_database_property", { databaseId: db.id, propertyId: stage.id, config: { default: null } });
    expect(cleared.config.default ?? null).toBeNull();
    expect(cleared.config.options).toHaveLength(2);

    // What the app refuses: a default that doesn't fit, one on a type that has none, and one on a unique property.
    const refused = async (args: Record<string, unknown>) => (await call(client, "update_database_property", { databaseId: db.id, ...args })).error;
    expect(await refused({ propertyId: stage.id, config: { default: "unknown" } })).toBe(true);
    expect(await refused({ propertyId: owner.id, config: { default: "someone" } })).toBe(true);
    const code = (await invoke("get_database_schema", { databaseId: db.id })).properties.find((p: { name: string }) => p.name === "Code");
    await invoke("set_database_unique_constraints", { databaseId: db.id, constraints: [{ propertyIds: [code.id] }] });
    expect(await refused({ propertyId: code.id, config: { default: "X-1" } })).toBe(true);
    const formula = await invoke("create_database_property", { databaseId: db.id, name: "Twice", type: "formula", config: { expression: 'prop("Code")' } });
    expect(await refused({ propertyId: formula.id, config: { default: "x" } })).toBe(true);
    expect((await invoke("get_database_schema", { databaseId: db.id })).properties.find((p: { id: string }) => p.id === code.id).config).not.toHaveProperty("default");
  });

  it("converts a property with a mapping, restores it and merges select options", async () => {
    const client = await connect(await token([personal], false));
    const invoke = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const db = await invoke("create_database", { spaceId: personal, title: "Synthetic converts", columns: [{ name: "Kind", type: "text" }] });
    const kind = (await invoke("get_database_schema", { databaseId: db.id })).properties.find((p: { name: string }) => p.name === "Kind");
    for (const value of ["red", "Red ", "RED", "blue", "other"]) await invoke("add_database_row", { databaseId: db.id, values: { Kind: value } });
    const mapping = { red: "Red", blue: "Blue" };
    const preview = await invoke("convert_database_property", { databaseId: db.id, propertyId: kind.id, type: "select", mapping, dryRun: true });
    expect(preview).toMatchObject({ dryRun: true, resultingOptions: 3, unmatched: [{ value: "other", rows: 1 }] });
    expect((await invoke("get_database_schema", { databaseId: db.id })).properties.find((p: { id: string }) => p.id === kind.id).type).toBe("text");
    const done = await invoke("convert_database_property", { databaseId: db.id, propertyId: kind.id, type: "select", mapping });
    expect(done.snapshotId).toBeTruthy();
    const schema = (await invoke("get_database_schema", { databaseId: db.id })).properties.find((p: { id: string }) => p.id === kind.id);
    expect(schema.type).toBe("select");
    const red = schema.config.options.find((o: { name: string }) => o.name === "Red").id;
    const other = schema.config.options.find((o: { name: string }) => o.name === "other").id;
    const merged = await invoke("merge_select_options", { databaseId: db.id, propertyId: kind.id, from: [other], into: red });
    expect(merged).toMatchObject({ rows: 1, merged: [other], into: red });
    const rows = (await invoke("query_database", { databaseId: db.id })).rows.map((r: { values: Record<string, unknown> }) => r.values.Kind);
    expect(rows.filter((v: unknown) => v === "Red")).toHaveLength(4);
    // The merge changed the options, so the conversion's snapshot no longer applies.
    const stale = await call(client, "restore_database_property_snapshot", { databaseId: db.id, propertyId: kind.id });
    expect(stale.error).toBe(true);
    expect(stale.text).toContain("no longer");
  });

  it("names the options a rollup lists and takes options by name in rollup filters and merges", async () => {
    const client = await connect(await token([personal], false));
    const invoke = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const tasks = await invoke("create_database", { spaceId: personal, title: "Synthetic tasks", columns: [{ name: "Stage", type: "select", options: ["Open", "Done", "Closed"] }, { name: "Hours", type: "number" }] });
    const projects = await invoke("create_database", { spaceId: personal, title: "Synthetic projects" });
    const schema = async (databaseId: string) => (await invoke("get_database_schema", { databaseId })).properties;
    const stage = (await schema(tasks.id)).find((p: { name: string }) => p.name === "Stage");
    const hours = (await schema(tasks.id)).find((p: { name: string }) => p.name === "Hours");
    const link = await invoke("create_database_property", { databaseId: projects.id, name: "Tasks", type: "relation", config: { databaseId: tasks.id } });
    const doneHours = await invoke("create_database_property", { databaseId: projects.id, name: "Done hours", type: "rollup", config: { relationPropertyId: link.id, targetPropertyId: hours.id, rollupFunction: "sum", rollupFilter: { propertyId: stage.id, operator: "is", value: "done" } } });
    expect(doneHours.config.rollupFilter.value).toBe(stage.config.options.find((o: { name: string }) => o.name === "Done").id);
    await invoke("create_database_property", { databaseId: projects.id, name: "Stages", type: "rollup", config: { relationPropertyId: link.id, targetPropertyId: stage.id, rollupFunction: "unique_values" } });
    const refused = await call(client, "create_database_property", { databaseId: projects.id, name: "Bad", type: "rollup", config: { relationPropertyId: link.id, targetPropertyId: hours.id, rollupFunction: "sum", rollupFilter: { propertyId: stage.id, operator: "is", value: "Finished" } } });
    expect(refused.error).toBe(true);
    expect(refused.text).toContain("Finished");

    const rows = [];
    for (const [stageName, h] of [["Done", 4], ["Open", 1], ["Closed", 2], ["Done", 3]] as const) rows.push((await invoke("add_database_row", { databaseId: tasks.id, values: { Stage: stageName, Hours: h } })).id);
    const project = await invoke("add_database_row", { databaseId: projects.id, values: { Tasks: rows } });
    const read = async () => (await invoke("query_database", { databaseId: projects.id })).rows.find((r: { id: string }) => r.id === project.id).values;
    expect((await read())["Done hours"]).toEqual({ kind: "number", value: 7 });
    expect((await read()).Stages).toEqual({ kind: "list", values: ["Done", "Open", "Closed"] });
    const page = await invoke("read_page", { pageId: project.id });
    expect(page.values.Stages).toEqual({ kind: "list", values: ["Done", "Open", "Closed"] });

    // Rollups that read the property hold the merge back, whether the options are named by id or by name.
    const held = await call(client, "merge_select_options", { databaseId: tasks.id, propertyId: stage.id, from: ["closed"], into: "Done" });
    expect(held.error).toBe(true);
    expect(held.text).toContain("Stages");
    for (const name of ["Done hours", "Stages"]) {
      const rollup = (await schema(projects.id)).find((p: { name: string }) => p.name === name);
      await invoke("delete_database_property", { databaseId: projects.id, propertyId: rollup.id });
    }
    const merged = await invoke("merge_select_options", { databaseId: tasks.id, propertyId: stage.id, from: ["closed"], into: "Done" });
    expect(merged).toMatchObject({ rows: 1 });
    const missing = await call(client, "merge_select_options", { databaseId: tasks.id, propertyId: stage.id, from: ["Archived"], into: "Done" });
    expect(missing.error).toBe(true);
    expect(missing.text).toContain('"Archived"');
  });

  it("reads nested calculations through MCP without crossing token space boundaries", async () => {
    const post = async (url: string, payload: Record<string, unknown>) => {
      const res = await boris.post(url, payload);
      expect(res.statusCode, res.body).toBe(200);
      return res.json();
    };
    const db = async (title: string, workspaceId: string) => (await post("/api/databases", { workspaceId, title })).database;
    const prop = async (databaseId: string, name: string, type: string, config: object = {}) =>
      (await post(`/api/databases/${databaseId}/properties`, { name, type, config })).property;
    const row = async (databaseId: string, values: object) => (await post(`/api/databases/${databaseId}/rows`, { values })).row;
    const source = await db("Synthetic source", team);
    const middle = await db("Synthetic middle", personal);
    const root = await db("Synthetic root", personal);
    const score = await prop(source.id, "Score", "number");
    const items = await prop(middle.id, "Items", "relation", { databaseId: source.id });
    const subtotal = await prop(middle.id, "Subtotal", "rollup", { relationPropertyId: items.id, targetPropertyId: score.id, rollupFunction: "sum" });
    const weighted = await prop(middle.id, "Weighted", "formula", { expression: 'prop("Subtotal") * 2' });
    const direct = await prop(middle.id, "Direct total", "formula", { expression: 'sum(prop("Items").map(current.prop("Score")))' });
    const groups = await prop(root.id, "Groups", "relation", { databaseId: middle.id });
    const total = await prop(root.id, "Total", "rollup", { relationPropertyId: groups.id, targetPropertyId: weighted.id, rollupFunction: "sum" });
    await prop(root.id, "Direct aggregate", "rollup", { relationPropertyId: groups.id, targetPropertyId: direct.id, rollupFunction: "sum" });
    await prop(root.id, "References", "formula", { expression: 'prop("Groups").map(current.prop("Items")).flat().unique().map(id(current))' });
    await prop(root.id, "Derived", "formula", { expression: 'prop("Total") + 1' });
    const leaf = await row(source.id, { [source.properties[0].id]: "Synthetic private leaf", [score.id]: 7 });
    const group = await row(middle.id, { [items.id]: [leaf.id] });
    const parent = await row(root.id, { [groups.id]: [group.id] });
    const fullBearer = await token([personal, team], true);
    const scopedBearer = await token([personal], true);
    const full = await connect(fullBearer);
    const scoped = await connect(scopedBearer);
    try {
      const query = async (client: McpClient) => {
        const res = await call(client, "query_database", { databaseId: root.id });
        expect(res.error, res.text).toBe(false);
        return res.json().rows.find((r: { id: string }) => r.id === parent.id).values;
      };
      const read = async (client: McpClient) => {
        const res = await call(client, "read_page", { pageId: parent.id });
        expect(res.error, res.text).toBe(false);
        return JSON.parse(res.text.split("\n\n")[0]!).values;
      };
      const schema = await call(full, "get_database_schema", { databaseId: root.id });
      expect(schema.error, schema.text).toBe(false);
      expect(schema.json().properties.find((p: { id: string }) => p.id === total.id).config).toMatchObject({
        relationPropertyId: groups.id, targetPropertyId: weighted.id, rollupFunction: "sum",
      });
      const intermediate = await call(full, "query_database", { databaseId: middle.id });
      expect(intermediate.error, intermediate.text).toBe(false);
      expect(intermediate.json().rows[0].values).toMatchObject({ Subtotal: { kind: "number", value: 7 }, Weighted: { kind: "number", value: 14 } });
      const values = await query(full);
      expect(values.Total).toEqual({ kind: "number", value: 14 });
      expect(values["Direct aggregate"]).toEqual({ kind: "number", value: 7 });
      expect(values.References).toEqual({ kind: "list", value: [leaf.id] });
      expect(await read(full)).toEqual(values);
      const hidden = await query(scoped);
      expect(hidden.Total).toBeUndefined();
      expect(hidden["Direct aggregate"]).toBeUndefined();
      expect(hidden.References).toMatchObject({ kind: "error" });
      expect(hidden.Groups).toEqual([expect.objectContaining({ id: group.id })]);
      const hiddenMiddle = await call(scoped, "query_database", { databaseId: middle.id });
      expect(hiddenMiddle.error, hiddenMiddle.text).toBe(false);
      const hiddenGroup = hiddenMiddle.json().rows[0].values;
      expect(hiddenGroup.Items).toBeUndefined();
      expect(hiddenGroup["Direct total"]).toMatchObject({ kind: "error" });
      expect(JSON.stringify(hiddenGroup)).not.toContain(leaf.id);
      expect(JSON.stringify(hiddenGroup)).not.toContain("Synthetic private leaf");
      expect(hidden.Derived).toMatchObject({ kind: "error" });
      expect(JSON.stringify(hidden)).not.toContain(leaf.id);
      expect(JSON.stringify(hidden)).not.toContain("Synthetic private leaf");
      expect(await read(scoped)).toEqual(hidden);

      // The same native REST snapshot consumed by a widget must not turn a denied
      // second-hop dependency into a zero or reveal a target identity.
      const dashboard = await boris.createPage(personal, "Synthetic calculated dashboard");
      const endpoint = "/api/pages/" + dashboard + "/dashboard-widgets";
      const list = async () => (await boris.get(endpoint)).json();
      const create = async (config: object) => post(endpoint, { blockId: randomUUID(), expectedRevision: (await list()).revision, config });
      await create({ kind: "chart", databaseId: root.id, measure: total.id });
      await create({ kind: "progressBar", databaseId: root.id, calculation: { propertyId: total.id, unit: "percent" } });
      const restSnapshot = async (bearer: string): Promise<DatabaseData> => {
        const res = await app.inject({ method: "GET", url: "/api/databases/" + root.id, headers: { authorization: "Bearer " + bearer } });
        expect(res.statusCode, res.body).toBe(200);
        return res.json().database;
      };
      for (const [bearer, expected] of [[fullBearer, 14], [scopedBearer, null]] as const) {
        const snapshot = await restSnapshot(bearer);
        const measure = snapshot.properties.find(p => p.id === total.id)!;
        const series = aggregateVisualGroups(snapshot.rows, measure, () => [{ key: "all", label: "All" }], false, "Others");
        if (expected === null) {
          expect(series).toBeNull();
          expect(visualProgress(snapshot.rows, measure, "percent")).toBeNull();
          expect(JSON.stringify(snapshot.rows)).not.toContain(leaf.id);
          expect(JSON.stringify(snapshot.rows)).not.toContain("Synthetic private leaf");
        } else {
          expect(series?.[0]?.value).toBe(expected);
          expect(visualProgress(snapshot.rows, measure, "percent")).toBeCloseTo(expected / 100);
        }
      }
      const scopedWidgets = await call(scoped, "list_dashboard_widgets", { pageId: dashboard });
      expect(scopedWidgets.error, scopedWidgets.text).toBe(false);
      expect(scopedWidgets.json().blocks).toHaveLength(2);
      expect(scopedWidgets.json().blocks.every((b: { valid: boolean }) => b.valid)).toBe(true);
      expect(scopedWidgets.text).not.toContain(leaf.id);
      expect((await app.inject({ method: "POST", url: endpoint, headers: { authorization: "Bearer " + scopedBearer },
        payload: { blockId: randomUUID(), expectedRevision: (await list()).revision, config: { kind: "chart", databaseId: root.id, measure: total.id } } })).statusCode).toBe(403);

      const update = await boris.patch(`/api/databases/${source.id}/rows/${leaf.id}`, { values: { [score.id]: 0 } });
      expect(update.statusCode, update.body).toBe(200);
      const zero = await query(full);
      expect(zero.Total).toEqual({ kind: "number", value: 0 });
      expect(zero["Direct aggregate"]).toEqual({ kind: "number", value: 0 });
      expect(await read(full)).toEqual(zero);
      expect(zero.Derived).toEqual({ kind: "number", value: 1 });
      expect(await query(scoped)).toEqual(hidden);

      const clear = await boris.patch(`/api/databases/${middle.id}/rows/${group.id}`, { values: { [items.id]: [] } });
      expect(clear.statusCode, clear.body).toBe(200);
      const empty = await query(full);
      expect(empty.Total).toEqual({ kind: "number", value: 0 });
      expect(empty["Direct aggregate"]).toEqual({ kind: "number", value: 0 });
      expect(empty.References).toBeUndefined();
      expect(await read(full)).toEqual(empty);
      expect(await query(scoped)).toEqual(hidden);
      expect(await read(scoped)).toEqual(hidden);
      const rejected = await call(full, "get_database_schema", { databaseId: source.id });
      expect(rejected.error).toBe(false);
      expect((await call(scoped, "get_database_schema", { databaseId: source.id })).error).toBe(true);
      expect(subtotal.id).toBeTruthy();
    } finally {
      await scoped.close();
      await full.close();
    }
  });

  it("rewrites one page section in place and restores earlier versions", async () => {
    const client = await connect(await token([personal], false));
    const invoke = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error, result.text).toBe(false);
      return result.text;
    };
    const pageId = await boris.createPage(personal, "Synthetic edition");
    await writeContent(app.collab, app.db, pageId, { type: "doc", content: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Summary" }] },
      { type: "paragraph", content: [{ type: "text", text: "Old summary" }] },
      { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "Detail" }] },
      { type: "paragraph", content: [{ type: "text", text: "Old detail" }] },
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Charts" }] },
      { type: "chart", attrs: { blockId: "c1", databaseId: "d1", viewId: null, kind: "bar", groupBy: null, measure: "count" } },
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Twice" }] },
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Twice" }] },
    ] }, null);
    const head = JSON.parse((await invoke("read_page", { pageId })).split("\n\n")[0]!);
    expect(head.contentRevision).toMatch(/^[0-9a-f]{64}$/);
    const section = async (args: Record<string, unknown>) => call(client, "replace_page_section", { pageId, ...args });
    expect((await section({ heading: "Missing", markdown: "x" })).error).toBe(true);
    expect((await section({ heading: "Twice", markdown: "x" })).error).toBe(true);
    expect((await section({ heading: "Summary", markdown: "x", expectedRevision: "0".repeat(64) })).error).toBe(true);
    const done = await section({ heading: "Summary", markdown: "New **summary**\n\n- one\n- two", expectedRevision: head.contentRevision });
    expect(done.error, done.text).toBe(false);
    expect(done.json()).toMatchObject({ ok: true, replacedBlocks: 3, insertedBlocks: 2 });
    const doc = (await boris.get(`/api/pages/${pageId}/content`)).json().content;
    expect(doc.content.map((n: { type: string }) => n.type)).toEqual(["heading", "paragraph", "bulletList", "heading", "chart", "heading", "heading"]);
    expect(doc.content[4].attrs.blockId).toBe("c1");

    const versions = JSON.parse(await invoke("list_page_versions", { pageId }));
    expect(versions.versions.length).toBeGreaterThanOrEqual(2);
    const original = versions.versions.find((v: { agent: string | null }) => !v.agent);
    expect(await invoke("read_page_version", { pageId, versionId: original.id })).toContain("Old detail");
    await invoke("restore_page_version", { pageId, versionId: original.id });
    expect((await boris.get(`/api/pages/${pageId}/content`)).json().markdown).toContain("Old summary");
    const restored = JSON.parse(await invoke("list_page_versions", { pageId })).versions[0];
    expect(restored).toMatchObject({ agent: "Claude", restoredFrom: original.createdAt });

    await boris.patch(`/api/pages/${pageId}`, { locked: true });
    expect((await section({ heading: "Charts", markdown: "x" })).error).toBe(true);
    const readClient = await connect(await token([personal], true));
    const readTools = (await readClient.listTools()).tools.map(t => t.name);
    expect(readTools).toContain("list_page_versions");
    expect(readTools).not.toContain("replace_page_section");
    expect(readTools).not.toContain("restore_page_version");
  });

  it("deletes properties and options only when no calculation depends on them, with confirmation for values", async () => {
    const client = await connect(await token([personal], false));
    const invoke = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const refusal = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error).toBe(true);
      return result.text;
    };
    const projects = await invoke("create_database", { spaceId: personal, title: "Projects", columns: [{ name: "Budget", type: "number" }] });
    const tasks = await invoke("create_database", { spaceId: personal, title: "Tasks", columns: [{ name: "Score", type: "number" }, { name: "Spare", type: "text" }, { name: "Note", type: "text" }] });
    const schema = async (databaseId: string) => (await invoke("get_database_schema", { databaseId })).properties as { id: string; name: string; type: string; config: Record<string, unknown> }[];
    const prop = async (databaseId: string, name: string) => (await schema(databaseId)).find((p) => p.name === name)!;
    const create = (databaseId: string, name: string, type: string, config: object = {}, twoWay?: boolean) =>
      invoke("create_database_property", { databaseId, name, type, config, ...(twoWay === undefined ? {} : { twoWay }) });
    const del = (databaseId: string, propertyId: string, confirm?: boolean) => call(client, "delete_database_property", { databaseId, propertyId, ...(confirm ? { confirm } : {}) });
    const score = await prop(tasks.id, "Score");
    const budget = await prop(projects.id, "Budget");
    const link = await create(projects.id, "Tasks", "relation", { databaseId: tasks.id }, true);
    const rollup = await create(projects.id, "Total", "rollup", { relationPropertyId: link.id, targetPropertyId: score.id, rollupFunction: "sum" });
    const double = await create(projects.id, "Double", "formula", { expression: 'prop("Budget") * 2' });
    const related = await create(projects.id, "Notes", "formula", { expression: 'prop("Tasks").map(current.prop("Note")).join(", ")' });

    // A target of another database's rollup, a formula input, a rollup's relation, a related formula reference.
    const byRollup = await refusal("delete_database_property", { databaseId: tasks.id, propertyId: score.id });
    expect(byRollup).toContain(`rollup "Total" (${rollup.id})`);
    expect(await refusal("delete_database_property", { databaseId: projects.id, propertyId: budget.id })).toContain(`formula "Double" (${double.id})`);
    expect(await refusal("delete_database_property", { databaseId: projects.id, propertyId: link.id })).toContain(`rollup "Total" (${rollup.id})`);
    expect(await refusal("delete_database_property", { databaseId: tasks.id, propertyId: (await prop(tasks.id, "Note")).id })).toContain(`formula "Notes" (${related.id})`);
    expect(await refusal("delete_database_property", { databaseId: tasks.id, propertyId: (await schema(tasks.id)).find((p) => p.type === "title")!.id })).toBeTruthy();

    // Dependents the token cannot reach are counted, not named.
    const remote = (await boris.post("/api/databases", { workspaceId: team, title: "Remote" })).json().database;
    const remoteLink = (await boris.post(`/api/databases/${remote.id}/properties`, { name: "Link", type: "relation", config: { databaseId: tasks.id } })).json().property;
    const hiddenSum = (await boris.post(`/api/databases/${remote.id}/properties`, { name: "Hidden sum", type: "rollup", config: { relationPropertyId: remoteLink.id, targetPropertyId: (await prop(tasks.id, "Spare")).id, rollupFunction: "count_values" } })).json();
    expect(hiddenSum.property, JSON.stringify(hiddenSum)).toBeTruthy();
    const hidden = await refusal("delete_database_property", { databaseId: tasks.id, propertyId: (await prop(tasks.id, "Spare")).id });
    expect(hidden).toContain("1 inaccessible property");
    expect(hidden).not.toContain("Hidden sum");
    expect(hidden).not.toContain(remote.id);

    // Values need confirmation; an empty, unused property goes at once.
    const empty = await create(tasks.id, "Empty", "text");
    expect(await invoke("delete_database_property", { databaseId: tasks.id, propertyId: empty.id })).toEqual({ deleted: true, propertyId: empty.id });
    await invoke("delete_database_property", { databaseId: projects.id, propertyId: related.id });
    const note = await prop(tasks.id, "Note");
    const row = await invoke("add_database_row", { databaseId: tasks.id, values: { Note: "kept" } });
    expect((await del(tasks.id, note.id)).text).toContain("1 row holds values");
    expect((await prop(tasks.id, "Note")).id).toBe(note.id);
    expect((await del(tasks.id, note.id, true)).error).toBe(false);
    expect((await schema(tasks.id)).some((p) => p.id === note.id)).toBe(false);
    const read = await invoke("read_page", { pageId: row.id });
    expect(JSON.stringify(read)).not.toContain("kept");

    // Deleting one side of a two-way relation keeps the other as one-way.
    await invoke("delete_database_property", { databaseId: projects.id, propertyId: rollup.id });
    const deleted = await invoke("delete_database_property", { databaseId: projects.id, propertyId: link.id });
    expect(deleted).toEqual({ deleted: true, propertyId: link.id, reciprocalNowOneWay: link.config.twinPropertyId });
    expect((await schema(tasks.id)).find((p) => p.id === link.config.twinPropertyId)!.config.twinPropertyId).toBeNull();

    // Options: rename keeps the ID, removal of a used option needs confirmation and clears its cells.
    const status = await create(tasks.id, "Stage", "select", { options: [{ id: "a", name: "Draft", color: "gray" }, { id: "b", name: "Done", color: "green" }] });
    const staged = await invoke("add_database_row", { databaseId: tasks.id, values: { Stage: "Done" } });
    const renamed = await invoke("update_database_property", { databaseId: tasks.id, propertyId: status.id, config: { options: [{ id: "a", name: "Idea", color: "gray" }, { id: "b", name: "Done", color: "green" }] } });
    expect(renamed.config.options.map((o: { id: string; name: string }) => [o.id, o.name])).toEqual([["a", "Idea"], ["b", "Done"]]);
    expect(await invoke("update_database_property", { databaseId: tasks.id, propertyId: status.id, config: { options: [{ id: "b", name: "Done", color: "green" }] } })).toMatchObject({ id: status.id });
    const used = await refusal("update_database_property", { databaseId: tasks.id, propertyId: status.id, config: { options: [] } });
    expect(used).toContain("1 row holds values");
    await invoke("update_database_property", { databaseId: tasks.id, propertyId: status.id, config: { options: [] }, confirm: true });
    const values = (await invoke("query_database", { databaseId: tasks.id })).rows.find((r: { id: string }) => r.id === staged.id).values;
    expect(values.Stage).toBeUndefined();

    // Used options cannot be removed while a calculation reads the property, even with confirmation.
    const kind = await create(tasks.id, "Kind", "select", { options: [{ id: "x", name: "Bug", color: "red" }, { id: "y", name: "Chore", color: "gray" }] });
    await invoke("add_database_row", { databaseId: tasks.id, values: { Kind: "Bug" } });
    const isBug = await create(tasks.id, "Is bug", "formula", { expression: 'prop("Kind") == "Bug"' });
    expect(await refusal("update_database_property", { databaseId: tasks.id, propertyId: kind.id, config: { options: [{ id: "y", name: "Chore", color: "gray" }] }, confirm: true })).toContain(`formula "Is bug" (${isBug.id})`);
    await invoke("update_database_property", { databaseId: tasks.id, propertyId: kind.id, config: { options: [{ id: "x", name: "Bug", color: "red" }] } });

    // A formula two relations away, and dependents under a trashed page, unchecked boxes as empty.
    const chain = await invoke("create_database", { spaceId: personal, title: "Chain", columns: [] });
    const hop = await create(chain.id, "Projects", "relation", { databaseId: projects.id });
    const outer = await create(projects.id, "Tasks again", "relation", { databaseId: tasks.id });
    const far = await create(chain.id, "Far", "formula", { expression: 'prop("Projects").map(current.prop("Tasks again")).flat().map(current.prop("Spare")).join(",")' });
    expect(hop.id && outer.id).toBeTruthy();
    expect(await refusal("delete_database_property", { databaseId: tasks.id, propertyId: (await prop(tasks.id, "Spare")).id })).toContain(`formula "Far" (${far.id})`);
    const folder = await boris.createPage(personal, "Archive");
    const archived = (await boris.post("/api/databases", { workspaceId: personal, title: "Archived", parentId: folder })).json().database;
    const archivedLink = (await boris.post(`/api/databases/${archived.id}/properties`, { name: "Link", type: "relation", config: { databaseId: tasks.id } })).json().property;
    const done = await create(tasks.id, "Done", "checkbox");
    (await boris.post(`/api/databases/${archived.id}/properties`, { name: "Done sum", type: "rollup", config: { relationPropertyId: archivedLink.id, targetPropertyId: done.id, rollupFunction: "count_values" } })).json();
    expect(await refusal("delete_database_property", { databaseId: tasks.id, propertyId: done.id })).toContain("Done sum");
    expect((await boris.delete(`/api/pages/${folder}`)).statusCode).toBe(200);
    await invoke("add_database_row", { databaseId: tasks.id, values: { Done: false } });
    expect(await invoke("delete_database_property", { databaseId: tasks.id, propertyId: done.id })).toEqual({ deleted: true, propertyId: done.id });

    // Native requests without the guard keep their behavior.
    const plain = await create(tasks.id, "Plain", "number");
    await invoke("add_database_row", { databaseId: tasks.id, values: { Plain: 1 } });
    expect((await boris.delete(`/api/databases/${tasks.id}/properties/${plain.id}`)).statusCode).toBe(200);

    const readClient = await connect(await token([personal], true));
    expect((await readClient.listTools()).tools.map(t => t.name)).not.toContain("delete_database_property");
  });

  it("projects columns, counts rows by value and pages stably during writes", async () => {
    const client = await connect(await token([personal], true));
    const writer = await connect(await token([personal], false));
    const invoke = async (c: McpClient, name: string, args: Record<string, unknown>) => {
      const result = await call(c, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const themes = await invoke(writer, "create_database", { spaceId: personal, title: "Themes", columns: [] });
    const db = await invoke(writer, "create_database", { spaceId: personal, title: "Articles", columns: [
      { name: "Minutes", type: "number" }, { name: "Section", type: "select", options: ["News", "Tech"] }, { name: "Tags", type: "multi_select", options: ["a", "b"] }, { name: "Read", type: "checkbox" },
    ] });
    const link = await invoke(writer, "create_database_property", { databaseId: db.id, name: "Theme", type: "relation", config: { databaseId: themes.id } });
    const theme = await invoke(writer, "add_database_row", { databaseId: themes.id, values: {} });
    await invoke(writer, "update_page", { pageId: theme.id, title: "Climate" });
    const rows = [];
    for (let i = 0; i < 6; i++) {
      rows.push(await invoke(writer, "add_database_row", { databaseId: db.id, values: { Minutes: i, Section: i % 3 ? "News" : "Tech", Tags: i % 2 ? ["a", "b"] : ["a"], Read: i === 0, Theme: i < 2 ? [theme.id] : [] } }));
    }
    const projected = await invoke(client, "query_database", { databaseId: db.id, columns: ["Minutes"] });
    expect(Object.keys(projected.rows[0].values)).toContain("Minutes");
    expect(Object.keys(projected.rows[0].values)).not.toContain("Section");
    expect(Object.keys(projected.rows[0].values)).not.toContain("Tags");
    const count = (r: { groups: { label: string | null; count: number }[] }) => Object.fromEntries(r.groups.map((g) => [g.label ?? "(empty)", g.count]));
    expect(count(await invoke(client, "aggregate_database", { databaseId: db.id, groupBy: "Section" }))).toEqual({ News: 4, Tech: 2 });
    expect(count(await invoke(client, "aggregate_database", { databaseId: db.id, groupBy: "Tags" }))).toEqual({ a: 6, b: 3 });
    expect(count(await invoke(client, "aggregate_database", { databaseId: db.id, groupBy: "Read" }))).toEqual({ true: 1, false: 5 });
    expect(count(await invoke(client, "aggregate_database", { databaseId: db.id, groupBy: link.id }))).toEqual({ Climate: 2, "(empty)": 4 });
    const kinds = await invoke(writer, "create_database_property", { databaseId: themes.id, name: "Kind", type: "select", config: { options: [{ id: "k1", name: "Policy", color: "blue" }] } });
    await invoke(writer, "update_database_row", { databaseId: themes.id, rowId: theme.id, values: { Kind: "Policy" } });
    const shown = await invoke(writer, "create_database_property", { databaseId: db.id, name: "Theme kind", type: "rollup", config: { relationPropertyId: link.id, targetPropertyId: kinds.id, rollupFunction: "show_original" } });
    expect(count(await invoke(client, "aggregate_database", { databaseId: db.id, groupBy: shown.id }))).toEqual({ Policy: 2, "(empty)": 4 });
    const filtered = await invoke(client, "aggregate_database", { databaseId: db.id, groupBy: "Section", filters: [{ column: "Minutes", operator: "gte", value: 3 }] });
    expect(filtered.total).toBe(3);

    // Rows inserted or removed before the anchor neither repeat nor skip later rows.
    const sorts = [{ column: "Minutes", direction: "asc" }];
    const first = await invoke(client, "query_database", { databaseId: db.id, sorts, limit: 3 });
    expect(first.rows.map((r: { values: { Minutes: number } }) => r.values.Minutes)).toEqual([0, 1, 2]);
    await invoke(writer, "add_database_row", { databaseId: db.id, values: { Minutes: -1 } });
    await invoke(writer, "trash_page", { pageId: rows[0].id });
    const second = await invoke(client, "query_database", { databaseId: db.id, sorts, limit: 3, cursor: first.nextCursor });
    expect(second.rows.map((r: { values: { Minutes: number } }) => r.values.Minutes)).toEqual([3, 4, 5]);
    expect(second.nextCursor).toBeNull();
    expect((await call(client, "query_database", { databaseId: db.id, cursor: "k1.bm90LWpzb24" })).error).toBe(true);
  });

  it("searches the rows of a database and of a view", async () => {
    const client = await connect(await token([personal], false));
    const ok = async (name: string, args: Record<string, unknown>, by = client) => {
      const result = await call(by, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const db = await ok("create_database", { spaceId: personal, title: "Synthetic search", columns: [{ name: "Note", type: "text" }, { name: "Kind", type: "select", options: ["Alpha", "Beta"] }] });
    const title = db.columns.find((c: { type: string }) => c.type === "title").name;
    for (const [name, Note, Kind] of [["Éclair", "first sample", "Alpha"], ["Second", "another sample", "Beta"], ["Third", "nothing", "Beta"]])
      await ok("add_database_row", { databaseId: db.id, values: { [title!]: name, Note, Kind } });
    const titles = (answer: { rows: { title: string }[] }) => answer.rows.map((r) => r.title);

    const first = await ok("query_database", { databaseId: db.id, search: "SAMPLE", limit: 1 });
    expect([first.total, first.rows.length, Boolean(first.nextCursor)]).toEqual([2, 1, true]);
    const second = await ok("query_database", { databaseId: db.id, search: "SAMPLE", limit: 1, cursor: first.nextCursor });
    expect([second.total, second.nextCursor, titles(first).concat(titles(second))]).toEqual([2, null, ["Éclair", "Second"]]);
    expect(titles(await ok("query_database", { databaseId: db.id, search: "eclair alpha" }))).toEqual(["Éclair"]);
    expect(titles(await ok("query_database", { databaseId: db.id, search: "sample", filters: [{ column: "Kind", operator: "is", value: "Beta" }] }))).toEqual(["Second"]);
    const view = await ok("create_database_view", { databaseId: db.id, name: "Only alpha", type: "table", config: { filters: [{ propertyId: db.columns.find((c: { name: string }) => c.name === "Kind").id, operator: "is", value: "Alpha" }] } });
    expect(titles(await ok("query_database", { databaseId: db.id, viewId: view.id, search: "sample" }))).toEqual(["Éclair"]);

    // Counts and measures are those of the rows found.
    const counted = await ok("aggregate_database", { databaseId: db.id, groupBy: "Kind", search: "sample" });
    expect(counted.total).toBe(2);
    expect(Object.fromEntries(counted.groups.map((g: { label: string; count: number }) => [g.label, g.count]))).toEqual({ Alpha: 1, Beta: 1 });

    expect((await call(client, "query_database", { databaseId: db.id, search: "a".repeat(201) })).error).toBe(true);
    expect((await ok("query_database", { databaseId: db.id, search: "sample" }, await connect(await token([personal], true)))).total).toBe(2);
    const elsewhere = await connect(await token([team], false));
    for (const [name, args] of [["query_database", {}], ["aggregate_database", { groupBy: "Kind" }]] as const)
      expect((await call(elsewhere, name, { databaseId: db.id, search: "sample", ...args })).error, name).toBe(true);
  });

  it("measures rows per group in aggregate_database, with a total over the distinct rows", async () => {
    const client = await connect(await token([personal], true));
    const writer = await connect(await token([personal], false));
    const invoke = async (c: McpClient, name: string, args: Record<string, unknown>) => {
      const result = await call(c, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const db = await invoke(writer, "create_database", { spaceId: personal, title: "Measured", columns: [
      { name: "Minutes", type: "number" }, { name: "Section", type: "select", options: ["News", "Tech"] }, { name: "Tags", type: "multi_select", options: ["a", "b"] }, { name: "Note", type: "text" },
    ] });
    for (let i = 0; i < 6; i++) {
      await invoke(writer, "add_database_row", { databaseId: db.id, values: { Minutes: i, Section: i % 3 ? "News" : "Tech", Tags: i % 2 ? ["a", "b"] : ["a"] } });
    }
    await invoke(writer, "add_database_row", { databaseId: db.id, values: { Section: "News" } });
    const measures = ["sum", "average", "min", "max", "count_empty"].map((fn) => ({ propertyId: "Minutes", fn }));
    type Measured = { result: { value: number } | null }[];
    const values = (m: Measured) => m.map((x) => x.result?.value);
    const result = await invoke(client, "aggregate_database", { databaseId: db.id, groupBy: "Section", measures });
    const group = (label: string) => result.groups.find((g: { label: string }) => g.label === label) as { count: number; measures: Measured };
    expect(group("News").count).toBe(5);
    expect(values(group("News").measures)).toEqual([12, 3, 1, 5, 1]);
    expect(values(group("Tech").measures)).toEqual([3, 1.5, 0, 3, 0]);
    expect(result.truncated).toBe(false);
    expect(result.totals.count).toBe(7);
    expect(values(result.totals.measures)).toEqual([15, 2.5, 0, 5, 1]);

    // A row in several groups counts in each, and once in the total.
    const tags = await invoke(client, "aggregate_database", { databaseId: db.id, groupBy: "Tags", measures: [{ propertyId: "Minutes", fn: "sum" }] });
    expect(tags.groups.map((g: { label: string; measures: Measured }) => [g.label, values(g.measures)[0]])).toEqual([["a", 15], ["b", 9], [null, 0]]);
    expect(values(tags.totals.measures)).toEqual([15]);

    // The filters of query_database; without groupBy only the total comes back, and no rows.
    const total = await invoke(client, "aggregate_database", { databaseId: db.id, measures: [{ propertyId: "Minutes", fn: "sum" }], filters: [{ column: "Minutes", operator: "gte", value: 3 }] });
    expect(total.groups).toBeUndefined();
    expect(total.rows).toBeUndefined();
    expect(total.totals).toMatchObject({ count: 3, measures: [{ fn: "sum", result: { value: 12 } }] });
    const none = await invoke(client, "aggregate_database", { databaseId: db.id, measures: [{ propertyId: "Minutes", fn: "sum" }], filters: [{ column: "Minutes", operator: "gte", value: 99 }] });
    expect(none.totals).toMatchObject({ count: 0, measures: [{ result: null }] });

    // Refused: a calculation the column does not offer, an unknown column, measures with calc, and nothing to compute.
    expect((await call(client, "aggregate_database", { databaseId: db.id, groupBy: "Section", measures: [{ propertyId: "Note", fn: "sum" }] })).error).toBe(true);
    expect((await call(client, "aggregate_database", { databaseId: db.id, measures: [{ propertyId: "Nope\") or 1=1 --", fn: "sum" }] })).error).toBe(true);
    expect((await call(client, "aggregate_database", { databaseId: db.id })).error).toBe(true);
    const both = await boris.post(`/api/databases/${db.id}/query`, { measures: [{ propertyId: "Minutes", fn: "sum" }], calc: { propertyId: "Minutes", fn: "sum" } });
    expect(both.statusCode).toBe(400);
    expect(both.json().error).toBe("bad_calculation");
    const unknown = await boris.post(`/api/databases/${db.id}/query`, { measures: [{ propertyId: "Nope", fn: "sum" }] });
    expect(unknown.json().error).toBe("unknown_property");
  });

  it("measures formula and rollup columns, with empty results rather than a refusal when no row matches", async () => {
    const client = await connect(await token([personal], true));
    const writer = await connect(await token([personal], false));
    const invoke = async (c: McpClient, name: string, args: Record<string, unknown>) => {
      const result = await call(c, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const days = await invoke(writer, "create_database", { spaceId: personal, title: "Days", columns: [] });
    const when = await invoke(writer, "create_database_property", { databaseId: days.id, name: "When", type: "date" });
    const day = await invoke(writer, "add_database_row", { databaseId: days.id, values: { When: { start: "2026-03-01" } } });
    const db = await invoke(writer, "create_database", { spaceId: personal, title: "Orders", columns: [
      { name: "Qty", type: "number" }, { name: "Status", type: "select", options: ["Open", "Done"] },
    ] });
    const price = await invoke(writer, "create_database_property", { databaseId: db.id, name: "Price", type: "number" });
    const total = await invoke(writer, "create_database_property", { databaseId: db.id, name: "Total", type: "formula", config: { expression: 'prop("Price") * prop("Qty")' } });
    const link = await invoke(writer, "create_database_property", { databaseId: db.id, name: "Day", type: "relation", config: { databaseId: days.id } });
    await invoke(writer, "create_database_property", { databaseId: db.id, name: "Dates", type: "rollup", config: { relationPropertyId: link.id, targetPropertyId: when.id, rollupFunction: "show_original" } });
    await invoke(writer, "create_database_property", { databaseId: db.id, name: "First", type: "rollup", config: { relationPropertyId: link.id, targetPropertyId: when.id, rollupFunction: "earliest" } });
    await invoke(writer, "add_database_row", { databaseId: db.id, values: { Price: 2, Qty: 3, Status: "Open", Day: [day.id] } });
    await invoke(writer, "add_database_row", { databaseId: db.id, values: { Price: 5, Qty: 1, Status: "Open" } });
    const measures = [{ propertyId: "Total", fn: "sum" }, { propertyId: "Dates", fn: "earliest" }, { propertyId: "First", fn: "latest" }];
    const status = (value: string) => [{ column: "Status", operator: "is", value }];

    const open = await invoke(client, "aggregate_database", { databaseId: db.id, measures, filters: status("Open") });
    expect(open.totals).toMatchObject({ count: 2, measures: [{ result: { kind: "number", value: 11 } }, { result: { kind: "date" } }, { result: { kind: "date" } }] });
    // No row is done: the formula and the rollups are typed by what they return, and their results are empty.
    const done = await invoke(client, "aggregate_database", { databaseId: db.id, measures, filters: status("Done") });
    expect(done.totals).toMatchObject({ count: 0, measures: [{ fn: "sum", result: null }, { fn: "earliest", result: null }, { fn: "latest", result: null }] });
    // A calculation that what the rollup lists does not offer is still refused.
    expect((await call(client, "aggregate_database", { databaseId: db.id, measures: [{ propertyId: "Dates", fn: "sum" }], filters: status("Done") })).error).toBe(true);
    // A single calculation alike.
    const calc = await boris.post(`/api/databases/${db.id}/query`, { calc: { propertyId: total.id, fn: "sum" }, filters: [{ propertyId: price.id, operator: "gte", value: 99 }] });
    expect(calc.statusCode, calc.body).toBe(200);
    expect(calc.json()).toEqual({ total: 0, calc: null });
  });

  it("creates or updates rows by a unique key, writing nothing when nothing changed", async () => {
    const writer = await connect(await token([personal], false));
    const invoke = async (name: string, args: Record<string, unknown>) => {
      const result = await call(writer, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const db = await invoke("create_database", { spaceId: personal, title: "Catalog", columns: [
      { name: "Code", type: "text" }, { name: "Kind", type: "select", options: ["A", "B"] }, { name: "Stock", type: "number" }, { name: "Region", type: "text" },
    ] });
    const codeId = (await invoke("get_database_schema", { databaseId: db.id })).properties.find((p: { name: string }) => p.name === "Code").id as string;
    await invoke("set_database_unique_constraints", { databaseId: db.id, constraints: [{ propertyIds: [codeId] }] });
    const constraintId = (await invoke("get_database_schema", { databaseId: db.id })).uniqueConstraints[0].id as string;
    const upsert = (items: unknown[]) => invoke("upsert_database_rows", { databaseId: db.id, constraintId, items });
    const statuses = (r: { results: { status: string; code?: string }[] }) => r.results.map((x) => x.code ?? x.status);
    type Row = { id: string; values: { Code: string; Stock?: number; Kind?: string }; revision: string };
    const rows = async () => (await invoke("query_database", { databaseId: db.id, includeRowRevision: true })).rows as Row[];
    const revisions = async () => Object.fromEntries((await rows()).map((r) => [r.values.Code, r.revision]));
    const activity = async (action: string) => ((await boris.get("/api/tokens/activity")).json().activity as { action: string }[]).filter((e) => e.action === action).length;

    // Created, then the same source again: nothing is written, and finding the rows is no change in the activity.
    const first = await upsert([{ values: { Code: "A-1", Kind: "A", Stock: 3 } }, { values: { Code: "B-2", Stock: 5 }, icon: "📦" }]);
    expect(statuses(first)).toEqual(["created", "created"]);
    const before = await revisions();
    const changes = await activity("database.update");
    const again = await upsert([{ values: { Code: "A-1", Kind: "A", Stock: 3 } }, { values: { Code: "B-2", Stock: 5 }, icon: "📦" }]);
    expect(statuses(again)).toEqual(["unchanged", "unchanged"]);
    expect(again.results.map((r: { rowId: string }) => r.rowId)).toEqual(first.results.map((r: { rowId: string }) => r.rowId));
    expect(await revisions()).toEqual(before);
    expect(await activity("database.update")).toBe(changes);
    expect(await activity("row.update")).toBe(0);

    // The key follows the constraint's rules (trim, case) and stays as stored; a changed cell updates, others stay; an empty key creates nothing.
    const mixed = await upsert([{ values: { Code: "  a-1 ", Stock: 4 } }, { values: { Code: "C-3", Region: "North" } }, { values: { Code: "", Stock: 1 } }, { values: { Stock: 9 } }, { values: { Code: "B-2", Stock: 5 } }]);
    expect(statuses(mixed)).toEqual(["updated", "created", "empty_key", "empty_key", "unchanged"]);
    expect(await rows()).toHaveLength(3);
    expect((await rows()).find((r) => r.values.Code === "A-1")?.values).toMatchObject({ Kind: "A", Stock: 4 });

    // A later item with the same key updates the row an earlier one created.
    const sameKey = await upsert([{ values: { Code: "D-4", Stock: 1 } }, { values: { Code: "d-4", Stock: 2 } }]);
    expect(statuses(sameKey)).toEqual(["created", "updated"]);
    expect(sameKey.results[1].rowId).toBe(sameKey.results[0].rowId);

    // The caller's rights per row: a locked row refuses a change, a trashed row is no longer matched.
    const a1 = first.results[0].rowId as string;
    expect((await boris.patch(`/api/pages/${a1}`, { locked: true })).statusCode).toBe(200);
    expect(statuses(await upsert([{ values: { Code: "A-1", Stock: 99 } }, { values: { Code: "A-1", Stock: 4 } }]))).toEqual(["locked", "unchanged"]);
    await invoke("trash_page", { pageId: first.results[1].rowId });
    const back = await upsert([{ values: { Code: "B-2", Stock: 6 } }]);
    expect(statuses(back)).toEqual(["created"]);
    expect(back.results[0].rowId).not.toBe(first.results[1].rowId);

    // An unknown constraint is refused per item, and so is a database another space holds.
    expect(statuses(await invoke("upsert_database_rows", { databaseId: db.id, constraintId: "nope", items: [{ values: { Code: "x" } }] }))).toEqual(["unknown_constraint"]);
    const remote = (await boris.post("/api/databases", { workspaceId: team, title: "Remote" })).json().database;
    expect(statuses(await invoke("upsert_database_rows", { databaseId: remote.id, constraintId, items: [{ values: { Code: "x" } }] }))).toEqual(["not_found"]);
    const reader = await connect(await token([personal], true));
    expect((await reader.listTools()).tools.map((t) => t.name)).not.toContain("upsert_database_rows");
  });

  it("keeps schema mutations within the token scope and rejects destructive configuration changes", async () => {
    const local = (await boris.post("/api/databases", { workspaceId: personal, title: "Local" })).json().database;
    const remote = (await boris.post("/api/databases", { workspaceId: team, title: "Remote" })).json().database;
    const remoteScore = (await boris.post(`/api/databases/${remote.id}/properties`, { name: "Score", type: "number" })).json().property;
    const relation = (await boris.post(`/api/databases/${local.id}/properties`, { name: "Remote link", type: "relation", config: { databaseId: remote.id } })).json().property;
    const bearer = await token([personal], false);
    const client = await connect(bearer);
    expect((await call(client, "get_database_schema", { databaseId: remote.id })).error).toBe(true);
    expect((await call(client, "create_database_property", { databaseId: local.id, name: "Outside", type: "relation", config: { databaseId: remote.id }, twoWay: true })).error).toBe(true);
    expect((await call(client, "create_database_property", { databaseId: local.id, name: "Outside sum", type: "rollup", config: { relationPropertyId: relation.id, targetPropertyId: remoteScore.id, rollupFunction: "sum" } })).error).toBe(true);
    expect((await call(client, "update_database_property", { databaseId: local.id, propertyId: relation.id, config: { databaseId: local.id } })).error).toBe(true);
    const malformed = await call(client, "create_database_property", { databaseId: local.id, name: "Bad formula", type: "formula", config: { expression: "(" } });
    expect(malformed.error).toBe(true);
    const readonly = await token([personal], true);
    const res = await app.inject({ method: "POST", url: `/api/databases/${local.id}/properties`, headers: { authorization: `Bearer ${readonly}` }, payload: { name: "Forbidden", type: "text" } });
    expect(res.statusCode).toBe(403);
    const readClient = await connect(readonly);
    expect((await call(readClient, "get_database_schema", { databaseId: local.id })).error).toBe(false);
    expect((await readClient.listTools()).tools.map(t => t.name)).not.toContain("update_database_property");
  });

  it("transfers an image through MCP and preserves the original bytes on a database row", async () => {
    const client = await connect(await token([personal], false));
    const db = (await call(client, "create_database", { spaceId: personal, title: "Files", columns: [{ name: "Image", type: "file" }] })).json();
    const row = (await call(client, "add_database_row", { databaseId: db.id, values: {} })).json();
    const bytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR9sAAAAASUVORK5CYII=", "base64");
    const digest = createHash("sha256").update(bytes).digest("hex");
    const uploaded = await call(client, "upload_attachment", { pageId: row.id, filename: "pixel.png", mimeType: "image/png", data: bytes.toString("base64") });
    expect(uploaded.error, uploaded.text).toBe(false);
    const attachment = uploaded.json();
    expect(attachment).toMatchObject({ filename: "pixel.png", mimeType: "image/png", size: bytes.length, sha256: digest });
    const associated = await call(client, "update_database_row", { databaseId: db.id, rowId: row.id, values: { Image: [{ id: attachment.id, name: attachment.filename }] } });
    expect(associated.error, associated.text).toBe(false);
    const native = await boris.get(`/api/attachments/${attachment.id}`);
    expect(native.headers["content-type"]).toBe("image/png");
    expect(native.rawPayload).toEqual(bytes);
    const read = await connect(await token([personal], true));
    const retrieved = await call(read, "download_attachment", { attachmentId: attachment.id });
    expect(retrieved.error, retrieved.text).toBe(false);
    expect(retrieved.json()).toMatchObject({ data: bytes.toString("base64"), sha256: digest, total: bytes.length, nextOffset: null });
    const partial = (await call(read, "download_attachment", { attachmentId: attachment.id, offset: 2, length: 5 })).json();
    expect(partial).toMatchObject({ data: bytes.subarray(2, 7).toString("base64"), nextOffset: 7 });
    const queried = (await call(read, "query_database", { databaseId: db.id })).json();
    expect(queried.rows[0].values.Image).toEqual(["pixel.png"]);
  });

  it("takes files as agents write them, and says why it refuses one", async () => {
    const client = await connect(await token([personal], false));
    const { id: pageId } = (await call(client, "create_page", { spaceId: personal, title: "Files" })).json();
    const upload = (filename: string, mimeType: string, data: string) => call(client, "upload_attachment", { pageId, filename, mimeType, data });
    const avif = Buffer.concat([Buffer.from([0, 0, 0, 32]), Buffer.from("ftypavif\0\0\0\0mif1avif")]);
    for (const [name, type, bytes] of [
      ["photo.avif", "image/avif", avif],
      ["notes.md", "text/markdown", Buffer.from("# Zimmer für zwei")],
      ["rooms.csv", "text/csv", Buffer.from("\ufeffroom;price\n1;80 €\n")],
      ["rooms.json", "application/json", Buffer.from('{"room": 1}')],
    ] as const) {
      const res = await upload(name, type, bytes.toString("base64"));
      expect(res.error, res.text).toBe(false);
      expect(res.json()).toMatchObject({ filename: name, mimeType: type, size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
    }

    // Bytes whose base64 needs padding and both signs that are others in addresses.
    const png = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.from([0, 0xfb, 0xef, 0xbe, 0xff, 0xff, 0xff, 1])]);
    const usual = png.toString("base64");
    expect(usual).toMatch(/\+.*\/.*==$/);
    for (const data of [usual.replace(/(.{7})/g, "$1\r\n"), `data:image/png;base64,${usual}`, `data:image/PNG;name=a.png;base64,\n${usual}`, usual.replace(/=+$/, ""), png.toString("base64url")]) {
      const res = await upload("a.png", "image/png", data);
      expect(res.error, `${data} ${res.text}`).toBe(false);
      expect(res.json().size).toBe(png.length);
    }

    const MiB = 1024 * 1024;
    const text = (size: number) => Buffer.alloc(size, "a").toString("base64");
    expect((await upload("full.txt", "text/plain", text(MiB))).json().size).toBe(MiB);
    const NOT_BASE64 = "data is not base64. Send the file's bytes in base64; line breaks and a data: prefix are fine.";
    const LARGE = "The file is larger than 1 MiB, the most upload_attachment takes. Use create_upload_url for it.";
    const before = (await boris.get(`/api/pages/${pageId}/attachments`)).json().attachments.length;
    for (const [type, data, said] of [
      ["image/jpeg", `data:image/png;base64,${usual}`, "The data: prefix names another type than mimeType."],
      ["image/png", avif.toString("base64"), "Attachment bytes do not match the declared file type."],
      ["image/avif", usual, "Attachment bytes do not match the declared file type."],
      ["text/csv", Buffer.from([0x61, 0]).toString("base64"), "Attachment bytes do not match the declared file type."],
      ["text/markdown", Buffer.from([0xff, 0xfe]).toString("base64"), "Attachment bytes do not match the declared file type."],
      ["text/plain", text(MiB + 1), LARGE],
      ["text/plain", text(2 * MiB), LARGE],
      ["text/plain", "Hello, world!", NOT_BASE64],
      ["text/plain", "QUJDR", NOT_BASE64],
      ["text/plain", "data:text/plain,Hello", NOT_BASE64],
      ["text/plain", "data:text/plain;base64", NOT_BASE64],
      ["text/plain", "", "The attachment is empty."],
      ["text/plain", " \n", "The attachment is empty."],
      ["text/plain", "data:text/plain;base64,", "The attachment is empty."],
    ] as const) {
      const res = await upload("a", type, data);
      expect([res.error, res.text], `${type} ${data.slice(0, 40)}`).toEqual([true, expect.stringContaining(said)]);
    }
    // Types that a browser would run, and those that no first bytes tell apart.
    for (const type of ["image/svg+xml", "text/html", "video/mp4", "application/zip"]) expect((await upload("a", type, usual)).error, type).toBe(true);
    expect((await boris.get(`/api/pages/${pageId}/attachments`)).json().attachments).toHaveLength(before);
  });

  it("rewrites a page with JSON where it differs, and not over what somebody changed since", async () => {
    const client = await connect(await token([personal], false));
    const { id: pageId } = (await call(client, "create_page", { spaceId: personal, title: "Rooms", markdown: "One\n\nTwo" })).json();
    const read = async () => {
      const [head, ...rest] = (await call(client, "read_page", { pageId, format: "json" })).text.split("\n\n");
      return { revision: JSON.parse(head!).contentRevision as string, content: JSON.parse(rest.join("\n\n")) as { content: object[] } };
    };
    const { revision, content } = await read();
    const same = await call(client, "replace_page_content", { pageId, content, expectedRevision: revision });
    expect(same.json()).toEqual({ ok: true, revision });
    content.content[1] = { type: "paragraph", content: [{ type: "text", text: "Three" }] };
    const changed = (await call(client, "replace_page_content", { pageId, content, expectedRevision: revision })).json();
    expect(changed.revision).not.toBe(revision);
    expect((await read()).revision).toBe(changed.revision);
    for (const over of [{ content }, { markdown: "Four" }]) {
      const res = await call(client, "replace_page_content", { pageId, ...over, expectedRevision: revision });
      expect([res.error, res.text]).toEqual([true, expect.stringContaining("Page content changed; read it again.")]);
    }
    expect((await boris.get(`/api/pages/${pageId}/content`)).json().markdown).toBe("One\n\nThree");
    const wrong = await call(client, "replace_page_content", { pageId, content: { type: "doc", content: [{ type: "text", text: "Loose" }] } });
    expect([wrong.error, wrong.text]).toEqual([true, expect.stringContaining('"text" stands only in a line of text, such as a paragraph, not at the root of the page')]);
  });

  it("says from which column of files a row has its cover", async () => {
    const client = await connect(await token([personal], false));
    const made = (await boris.post("/api/databases", { workspaceId: personal, parentId: null, title: "Rooms" })).json().database as { id: string };
    const { property } = (await boris.post(`/api/databases/${made.id}/properties`, { name: "Photo", type: "file", config: { cover: true } })).json() as { property: { id: string } };
    const rowId = (await boris.post(`/api/databases/${made.id}/rows`, { title: "Attic" })).json().row.id as string;
    const head = async () => JSON.parse((await call(client, "read_page", { pageId: rowId })).text.split("\n\n")[0]!) as Record<string, unknown>;
    expect(await head()).not.toHaveProperty("coverFrom");
    const image = (await call(client, "upload_attachment", { pageId: rowId, filename: "view.png", mimeType: "image/png", data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR9sAAAAASUVORK5CYII=" })).json() as { id: string };
    expect((await boris.patch(`/api/databases/${made.id}/rows/${rowId}`, { values: { [property.id]: [image.id] } })).statusCode).toBe(200);
    expect(await head()).toMatchObject({ cover: `/api/attachments/${image.id}`, coverFrom: "Photo" });
  });

  it("sets and removes a page cover, and deletes an attachment only once nothing uses it", async () => {
    const client = await connect(await token([personal], false));
    const ok = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR9sAAAAASUVORK5CYII=";
    const page = await ok("create_page", { spaceId: personal, title: "Synthetic cover" });
    const other = await ok("create_page", { spaceId: personal, title: "Other page" });
    const image = await ok("upload_attachment", { pageId: page.id, filename: "cover.png", mimeType: "image/png", data: png });
    const note = await ok("upload_attachment", { pageId: page.id, filename: "note.txt", mimeType: "text/plain", data: Buffer.from("note").toString("base64") });
    const elsewhere = await ok("upload_attachment", { pageId: other.id, filename: "other.png", mimeType: "image/png", data: png });
    const cover = async () => (await boris.get(`/api/pages/${page.id}`)).json().page;

    await ok("update_page", { pageId: page.id, cover: { attachmentId: image.id }, coverPosition: 20 });
    expect(await cover()).toMatchObject({ cover: `/api/attachments/${image.id}`, coverPosition: 20 });
    const read = await call(client, "read_page", { pageId: page.id });
    expect(JSON.parse(read.text.split("\n\n")[0]!)).toMatchObject({ cover: `/api/attachments/${image.id}`, coverPosition: 20 });
    // Only images of the page itself.
    expect((await call(client, "update_page", { pageId: page.id, cover: { attachmentId: note.id } })).text).toMatch(/must be an image/);
    expect((await call(client, "update_page", { pageId: page.id, cover: { attachmentId: elsewhere.id } })).text).toMatch(/not a file of this page/);
    expect((await call(client, "update_page", { pageId: page.id, cover: { url: "https://example.org/a.png" } })).error).toBe(true);
    expect((await cover()).cover).toBe(`/api/attachments/${image.id}`);

    // Still the cover: refused, naming the page.
    const inUse = await call(client, "delete_attachment", { pageId: page.id, attachmentId: image.id });
    expect(inUse.error).toBe(true);
    expect(inUse.text).toContain(`"Synthetic cover" (${page.id})`);
    expect((await boris.get(`/api/attachments/${image.id}`)).statusCode).toBe(200);

    await ok("update_page", { pageId: page.id, cover: { gradient: "ocean" } });
    expect(await cover()).toMatchObject({ cover: "gradient:ocean", coverPosition: 50 });
    await ok("update_page", { pageId: page.id, cover: null });
    expect((await cover()).cover).toBeNull();

    // Nothing uses it any more: deleted with its file, once.
    expect(await ok("delete_attachment", { pageId: page.id, attachmentId: image.id })).toMatchObject({ ok: true, deleted: { id: image.id, filename: "cover.png" } });
    expect((await boris.get(`/api/attachments/${image.id}`)).statusCode).toBe(404);
    expect((await boris.get(`/api/pages/${page.id}/attachments`)).json().attachments.map((a: { id: string }) => a.id)).toEqual([note.id]);
    expect((await call(client, "delete_attachment", { pageId: page.id, attachmentId: image.id })).error).toBe(true);
    // Named with its own page only.
    expect((await call(client, "delete_attachment", { pageId: page.id, attachmentId: elsewhere.id })).error).toBe(true);

    // Shown in a page's content, or held by a file cell, even from a trashed page.
    const shown = await ok("upload_attachment", { pageId: other.id, filename: "shown.png", mimeType: "image/png", data: png, insertIntoPage: true });
    expect((await call(client, "delete_attachment", { pageId: other.id, attachmentId: shown.id })).text).toContain(`"Other page" (${other.id})`);
    const linked = await ok("upload_attachment", { pageId: page.id, filename: "linked.png", mimeType: "image/png", data: png });
    const trashed = await ok("create_page", { spaceId: personal, title: "Trashed page", markdown: `![linked](/api/attachments/${linked.id})` });
    await ok("trash_page", { pageId: trashed.id });
    expect((await call(client, "delete_attachment", { pageId: page.id, attachmentId: linked.id })).text).toContain(`"Trashed page" (${trashed.id})`);
    const db = await ok("create_database", { spaceId: personal, title: "Files", columns: [{ name: "File", type: "file" }] });
    const row = await ok("add_database_row", { databaseId: db.id, values: {} });
    const held = await ok("upload_attachment", { pageId: row.id, filename: "held.txt", mimeType: "text/plain", data: Buffer.from("held").toString("base64") });
    await ok("update_database_row", { databaseId: db.id, rowId: row.id, values: { File: [held.id] } });
    expect((await call(client, "delete_attachment", { pageId: row.id, attachmentId: held.id })).text).toMatch(/still used by 1 page/);
    // Or shown as the preview image of a mini-site.
    const preview = await ok("upload_attachment", { pageId: other.id, filename: "preview.png", mimeType: "image/png", data: png });
    expect((await boris.put(`/api/pages/${other.id}/public-link`, {})).statusCode).toBe(200);
    expect((await boris.put(`/api/pages/${other.id}/public-link/site`, { enabled: true, imageId: preview.id })).statusCode).toBe(200);
    expect((await call(client, "delete_attachment", { pageId: other.id, attachmentId: preview.id })).text).toContain(`"Other page" (${other.id})`);
    expect((await boris.get(`/api/attachments/${preview.id}`)).statusCode).toBe(200);

    // A locked page keeps its files.
    expect((await boris.patch(`/api/pages/${page.id}`, { locked: true })).statusCode).toBe(200);
    expect((await call(client, "delete_attachment", { pageId: page.id, attachmentId: note.id })).error).toBe(true);
    expect((await boris.get(`/api/attachments/${note.id}`)).statusCode).toBe(200);

    const readonly = await connect(await token([personal], true));
    expect((await readonly.listTools()).tools.map((t) => t.name)).not.toContain("delete_attachment");
  });

  it("appends a chart restricted to rows linked to the page that shows it", async () => {
    const client = await connect(await token([personal], false));
    const invoke = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const editions = await invoke("create_database", { spaceId: personal, title: "Synthetic editions", columns: [] });
    const items = await invoke("create_database", { spaceId: personal, title: "Synthetic items", columns: [{ name: "Theme", type: "text" }] });
    const link = (await boris.post(`/api/databases/${items.id}/properties`, { name: "Edition", type: "relation", config: { databaseId: editions.id } })).json().property;
    const edition = await invoke("add_database_row", { databaseId: editions.id, values: {} });
    await invoke("append_database_chart", { pageId: edition.id, databaseId: items.id, groupBy: items.columns.find((c: { name: string }) => c.name === "Theme").id, hostRelation: link.id });
    expect(await invoke("list_database_charts", { pageId: edition.id })).toEqual([expect.objectContaining({ databaseId: items.id, hostRelation: link.id })]);
    // Moving the chart to another database through the widget tools drops the relation of the previous one.
    const layout = await invoke("list_dashboard_widgets", { pageId: edition.id });
    const chart = layout.blocks.find((b: { kind: string }) => b.kind === "chart");
    await invoke("update_dashboard_widget", { pageId: edition.id, blockId: chart.blockId, expectedRevision: layout.revision, config: { kind: "chart", databaseId: editions.id, groupBy: null } });
    expect(await invoke("list_database_charts", { pageId: edition.id })).toEqual([expect.objectContaining({ databaseId: editions.id, hostRelation: null })]);
  });

  it("sets chart display settings on creation, placement and update", async () => {
    const client = await connect(await token([personal], false));
    const invoke = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const months = await invoke("create_database", { spaceId: personal, title: "Synthetic months", columns: [{ name: "Month", type: "text" }, { name: "Amount", type: "currency" }] });
    const host = await invoke("create_database", { spaceId: personal, title: "Synthetic hosts", columns: [] });
    const link = (await boris.post(`/api/databases/${months.id}/properties`, { name: "Host", type: "relation", config: { databaseId: host.id } })).json().property;
    const col = (name: string) => months.columns.find((c: { name: string }) => c.name === name).id;
    const page = await invoke("create_page", { spaceId: personal, title: "Synthetic report", markdown: "# Top\n\nIntro\n\n# Bottom" });

    // Legacy append keeps its defaults and now returns the block ID.
    const appended = await invoke("append_database_chart", { pageId: page.id, databaseId: months.id, kind: "line", groupBy: col("Month"), measure: col("Amount"), sort: "axisAsc", valueLabels: "vertical", valueAxis: false, fromZero: false, chartTitle: "Monthly amount - synthetic" });
    expect(appended).toMatchObject({ blockId: expect.any(String), sort: "axisAsc", valueLabels: "vertical", valueAxis: false, fromZero: false, chartTitle: "Monthly amount - synthetic" });
    expect((await call(client, "append_database_chart", { pageId: page.id, databaseId: months.id, valueLabels: "diagonal" })).error).toBe(true);

    // Placement and host relation through the widget tools.
    let layout = await invoke("list_dashboard_widgets", { pageId: page.id });
    const created = await invoke("create_dashboard_widget", { pageId: page.id, blockId: randomUUID(), expectedRevision: layout.revision, placement: { index: 1 },
      config: { kind: "chart", databaseId: months.id, chartType: "column", groupBy: col("Month"), measure: col("Amount"), hostRelation: link.id, sort: "view" } });
    expect(created.config).toMatchObject({ hostRelation: link.id, sort: "view", valueLabels: "auto", valueAxis: true, fromZero: true, chartTitle: "" });
    const doc = (await boris.get(`/api/pages/${page.id}/content`)).json().content;
    expect(doc.content.findIndex((n: { attrs?: { blockId?: string } }) => n.attrs?.blockId === created.blockId)).toBe(1);
    layout = await invoke("list_dashboard_widgets", { pageId: page.id });
    expect((await call(client, "update_dashboard_widget", { pageId: page.id, blockId: created.blockId, expectedRevision: layout.revision, config: { kind: "chart", hostRelation: col("Month") } })).error).toBe(true);
    for (const bad of [{ textSize: 7 }, { textSize: 12.5 }, { color: "teal" }, { chartHeight: "huge" }]) {
      expect((await call(client, "update_dashboard_widget", { pageId: page.id, blockId: created.blockId, expectedRevision: layout.revision, config: { kind: "chart", ...bad } })).error).toBe(true);
    }
    expect(created.config).toMatchObject({ textSize: null, chartHeight: "normal", color: "auto", grid: true });
    const updated = await invoke("update_dashboard_widget", { pageId: page.id, blockId: created.blockId, expectedRevision: layout.revision, config: { kind: "chart", valueLabels: "hover", valueAxis: false, textSize: 16, chartHeight: "tall", color: "green", grid: false } });
    expect(updated.config).toMatchObject({ valueLabels: "hover", valueAxis: false, sort: "view", hostRelation: link.id, textSize: 16, chartHeight: "tall", color: "green", grid: false });

    const charts = await invoke("list_database_charts", { pageId: page.id });
    expect(charts).toHaveLength(2);
    expect(charts).toEqual(expect.arrayContaining([
      expect.objectContaining({ blockId: created.blockId, kind: "column", valueLabels: "hover", valueAxis: false, hostRelation: link.id }),
      expect.objectContaining({ blockId: appended.blockId, kind: "line", sort: "axisAsc", chartTitle: "Monthly amount - synthetic" }),
    ]));
  });

  it("drives the chart function, period and running total and the value block through the widget tools", async () => {
    const client = await connect(await token([personal], false));
    const read = await connect(await token([personal], true));
    const invoke = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const sales = await invoke("create_database", { spaceId: personal, title: "Synthetic sales", columns: [{ name: "Day", type: "date" }, { name: "Amount", type: "number" }, { name: "Note", type: "text" }] });
    const other = await invoke("create_database", { spaceId: personal, title: "Synthetic other", columns: [] });
    const col = (name: string) => sales.columns.find((c: { name: string }) => c.name === name).id;
    const row = await invoke("add_database_row", { databaseId: sales.id, values: { Amount: 3 } });
    const foreign = await invoke("add_database_row", { databaseId: other.id, values: {} });
    const page = await invoke("create_page", { spaceId: personal, title: "Synthetic value page", markdown: "Intro" });
    let layout = await invoke("list_dashboard_widgets", { pageId: page.id });

    // Chart options: defaults keep the previous behavior, then each is set and refused when invalid.
    const chart = await invoke("create_dashboard_widget", { pageId: page.id, blockId: randomUUID(), expectedRevision: layout.revision, config: { kind: "chart", databaseId: sales.id, chartType: "column", groupBy: col("Day"), measure: col("Amount") } });
    expect(chart.config).toMatchObject({ fn: "sum", period: "month", cumulative: false });
    layout = await invoke("list_dashboard_widgets", { pageId: page.id });
    const tuned = await invoke("update_dashboard_widget", { pageId: page.id, blockId: chart.blockId, expectedRevision: layout.revision, config: { kind: "chart", fn: "sum", period: "week", cumulative: true } });
    expect(tuned.config).toMatchObject({ fn: "sum", period: "week", cumulative: true, groupBy: col("Day") });
    expect(await invoke("list_database_charts", { pageId: page.id })).toEqual([expect.objectContaining({ blockId: chart.blockId, fn: "sum", period: "week", cumulative: true })]);
    // A running total applies to sums: another function with it is refused, in either order, and so is leaving a count for a property.
    layout = await invoke("list_dashboard_widgets", { pageId: page.id });
    expect((await call(client, "update_dashboard_widget", { pageId: page.id, blockId: chart.blockId, expectedRevision: layout.revision, config: { kind: "chart", fn: "max" } })).error).toBe(true);
    const plain = await invoke("update_dashboard_widget", { pageId: page.id, blockId: chart.blockId, expectedRevision: layout.revision, config: { kind: "chart", fn: "average", cumulative: false } });
    expect(plain.config).toMatchObject({ fn: "average", cumulative: false });
    layout = await invoke("list_dashboard_widgets", { pageId: page.id });
    expect((await call(client, "update_dashboard_widget", { pageId: page.id, blockId: chart.blockId, expectedRevision: layout.revision, config: { kind: "chart", cumulative: true } })).error).toBe(true);
    const counted = await invoke("update_dashboard_widget", { pageId: page.id, blockId: chart.blockId, expectedRevision: layout.revision, config: { kind: "chart", measure: "count", cumulative: true } });
    expect(counted.config).toMatchObject({ measure: "count", fn: "average", cumulative: true });
    layout = await invoke("list_dashboard_widgets", { pageId: page.id });
    expect((await call(client, "update_dashboard_widget", { pageId: page.id, blockId: chart.blockId, expectedRevision: layout.revision, config: { kind: "chart", measure: col("Amount") } })).error).toBe(true);
    expect((await call(client, "append_database_chart", { pageId: page.id, databaseId: sales.id, measure: col("Amount"), fn: "min", cumulative: true })).error).toBe(true);
    // A chart the editor saved that way (the box stays ticked when the function changes) still reads, and other settings still patch.
    const saved = (await boris.get(`/api/pages/${page.id}/content`)).json().content;
    await writeContent(app.collab, app.db, page.id, { ...saved, content: saved.content.map((n: { attrs?: Record<string, unknown> }) => n.attrs?.blockId === chart.blockId ? { ...n, attrs: { ...n.attrs, measure: col("Amount"), fn: "average", cumulative: true } } : n) }, null);
    layout = await invoke("list_dashboard_widgets", { pageId: page.id });
    expect(layout.blocks.find((b: { blockId: string }) => b.blockId === chart.blockId)).toMatchObject({ valid: true, config: { fn: "average", cumulative: true } });
    expect((await invoke("update_dashboard_widget", { pageId: page.id, blockId: chart.blockId, expectedRevision: layout.revision, config: { kind: "chart", chartTitle: "Synthetic average" } })).config).toMatchObject({ chartTitle: "Synthetic average", fn: "average", cumulative: true });
    layout = await invoke("list_dashboard_widgets", { pageId: page.id });
    for (const bad of [{ fn: "median" }, { period: "decade" }, { cumulative: "yes" }]) {
      expect((await call(client, "update_dashboard_widget", { pageId: page.id, blockId: chart.blockId, expectedRevision: layout.revision, config: { kind: "chart", ...bad } })).error).toBe(true);
    }
    const appended = await invoke("append_database_chart", { pageId: page.id, databaseId: sales.id, kind: "line", groupBy: col("Day"), measure: col("Amount"), fn: "max", period: "quarter" });
    expect(appended).toMatchObject({ fn: "max", period: "quarter", cumulative: false });
    layout = await invoke("list_dashboard_widgets", { pageId: page.id });

    // Value block: aggregate with a trend curve and thresholds, then the row mode.
    const created = await invoke("create_dashboard_widget", { pageId: page.id, blockId: randomUUID(), expectedRevision: layout.revision, config: { kind: "metric", databaseId: sales.id, property: col("Amount"), fn: "sum", label: "Synthetic total", size: "l", dateProp: col("Day"), period: "quarter", rules: [{ op: "gte", value: "10", color: "green" }] } });
    expect(created.config).toMatchObject({ kind: "metric", mode: "aggregate", property: col("Amount"), fn: "sum", size: "l", color: "blue", cumulative: false, invertTrend: false, period: "quarter", rowId: null });
    const stored = (await boris.get(`/api/pages/${page.id}/content`)).json().content.content.find((n: { attrs?: { blockId?: string } }) => n.attrs?.blockId === created.blockId);
    expect(stored).toMatchObject({ type: "metric", attrs: { mode: "aggregate", databaseId: sales.id, property: col("Amount"), fn: "sum", dateProp: col("Day") } });
    layout = await invoke("list_dashboard_widgets", { pageId: page.id });
    const patched = await invoke("update_dashboard_widget", { pageId: page.id, blockId: created.blockId, expectedRevision: layout.revision, config: { kind: "metric", cumulative: true, invertTrend: true, icon: "📈", color: "orange" } });
    expect(patched.config).toMatchObject({ cumulative: true, invertTrend: true, icon: "📈", color: "orange", label: "Synthetic total", rules: [{ op: "gte", value: "10", color: "green" }] });
    // Ratio and format, as on the stat tile.
    layout = await invoke("list_dashboard_widgets", { pageId: page.id });
    const ratioed = await invoke("update_dashboard_widget", { pageId: page.id, blockId: created.blockId, expectedRevision: layout.revision, config: { kind: "metric", property: col("Amount"), fn: "sum", ratio: { calc: "count_all", propertyId: null }, format: "number" } });
    expect(ratioed.config).toMatchObject({ ratio: { calc: "count_all", propertyId: null }, format: "number" });
    layout = await invoke("list_dashboard_widgets", { pageId: page.id });
    for (const bad of [{ ratio: { calc: "sum", propertyId: col("Note") } }, { ratio: { calc: "earliest", propertyId: col("Day") } }, { ratio: { calc: "sum", propertyId: "missing" } }, { format: "currency" }, { fn: "earliest", property: col("Day") }]) {
      expect((await call(client, "update_dashboard_widget", { pageId: page.id, blockId: created.blockId, expectedRevision: layout.revision, config: { kind: "metric", ...bad } })).error, JSON.stringify(bad)).toBe(true);
    }
    // In row mode a divisor or a format left over is refused rather than silently kept.
    expect((await call(client, "update_dashboard_widget", { pageId: page.id, blockId: created.blockId, expectedRevision: layout.revision, config: { kind: "metric", mode: "row", rowId: row.id, property: col("Amount"), dateProp: null } })).error).toBe(true);
    const asRow = await invoke("update_dashboard_widget", { pageId: page.id, blockId: created.blockId, expectedRevision: layout.revision, config: { kind: "metric", mode: "row", rowId: row.id, property: col("Amount"), dateProp: null, ratio: null, format: "auto" } });
    expect(asRow.config).toMatchObject({ mode: "row", rowId: row.id, property: col("Amount") });
    layout = await invoke("list_dashboard_widgets", { pageId: page.id });
    const refused: Record<string, unknown>[] = [
      { mode: "aggregate", rowId: row.id },
      { mode: "row", rowId: foreign.id },
      { mode: "row", rowId: randomUUID() },
      { mode: "row", rowId: null },
      { mode: "row", property: null },
      { mode: "row", rowId: row.id, property: col("Amount"), dateProp: null, ratio: { calc: "count_all", propertyId: null }, format: "auto" },
      { mode: "aggregate", rowId: null, fn: "sum", property: col("Note") },
      { mode: "aggregate", rowId: null, fn: "sum", property: null },
      { mode: "aggregate", rowId: null, dateProp: col("Amount") },
      { size: "xl" },
      { rules: [{ op: "contains", value: "x", color: "green" }] },
    ];
    for (const bad of refused) {
      expect((await call(client, "update_dashboard_widget", { pageId: page.id, blockId: created.blockId, expectedRevision: layout.revision, config: { kind: "metric", ...bad } })).error, JSON.stringify(bad)).toBe(true);
    }
    expect((await call(client, "update_dashboard_widget", { pageId: page.id, blockId: created.blockId, expectedRevision: layout.revision, config: { kind: "stat", label: "x" } })).error).toBe(true);
    // Nothing of the refused patches was written.
    expect((await invoke("list_dashboard_widgets", { pageId: page.id })).revision).toBe(layout.revision);

    // A read-only token lists the block and cannot change it.
    const listed = (await call(read, "list_dashboard_widgets", { pageId: page.id })).json();
    expect(listed.blocks.find((b: { blockId: string }) => b.blockId === created.blockId)).toMatchObject({ kind: "metric", config: { mode: "row", rowId: row.id } });
    const names = (await read.listTools()).tools.map((t: { name: string }) => t.name);
    expect(names).not.toContain("update_dashboard_widget");

    // A token for another space sees neither the block nor its row, and cannot point a block of its own at that row.
    const elsewhere = (await boris.post("/api/workspaces", { name: "Synthetic elsewhere" })).json().workspace;
    const outsider = await connect(await token([elsewhere.id], false));
    expect((await call(outsider, "list_dashboard_widgets", { pageId: page.id })).error).toBe(true);
    const theirs = (await call(outsider, "create_database", { spaceId: elsewhere.id, title: "Synthetic theirs", columns: [{ name: "Amount", type: "number" }] })).json();
    const theirPage = (await call(outsider, "create_page", { spaceId: elsewhere.id, title: "Synthetic their page" })).json();
    const theirLayout = (await call(outsider, "list_dashboard_widgets", { pageId: theirPage.id })).json();
    const stolen = await call(outsider, "create_dashboard_widget", { pageId: theirPage.id, blockId: randomUUID(), expectedRevision: theirLayout.revision, config: { kind: "metric", databaseId: theirs.id, mode: "row", rowId: row.id, property: theirs.columns[0].id } });
    expect(stolen.error).toBe(true);
    expect((await call(outsider, "create_dashboard_widget", { pageId: theirPage.id, blockId: randomUUID(), expectedRevision: theirLayout.revision, config: { kind: "metric", databaseId: sales.id } })).error).toBe(true);

    // What the editor changes when a mode or a calculation is chosen keeps a block the server accepts: from a calculation
    // with a curve, a divisor and a format to one row and back, then a date calculation, which takes no divisor.
    layout = await invoke("list_dashboard_widgets", { pageId: page.id });
    const edited = await invoke("create_dashboard_widget", { pageId: page.id, blockId: randomUUID(), expectedRevision: layout.revision, config: { kind: "metric", databaseId: sales.id, property: col("Amount"), fn: "sum", dateProp: col("Day"), ratio: { calc: "count_all", propertyId: null }, format: "percent" } });
    const steps: Record<string, unknown>[] = [
      { ...metricModeChange("row"), rowId: row.id, property: col("Amount") },
      metricModeChange("aggregate"),
      { property: col("Day"), fn: "count_values", ratio: { calc: "count_all", propertyId: null } },
      metricFnChange("earliest"),
      { label: "x".repeat(METRIC_LABEL_MAX), rules: Array.from({ length: METRIC_RULES_MAX }, () => ({ op: "eq", value: "x".repeat(METRIC_RULE_VALUE_MAX), color: "red" })) },
    ];
    for (const step of steps) {
      layout = await invoke("list_dashboard_widgets", { pageId: page.id });
      await invoke("update_dashboard_widget", { pageId: page.id, blockId: edited.blockId, expectedRevision: layout.revision, config: { kind: "metric", ...step } });
      const listedBlock = (await invoke("list_dashboard_widgets", { pageId: page.id })).blocks.find((b: { blockId: string }) => b.blockId === edited.blockId);
      expect(listedBlock, JSON.stringify(step)).toMatchObject({ valid: true });
    }
    expect((await invoke("list_dashboard_widgets", { pageId: page.id })).blocks.find((b: { blockId: string }) => b.blockId === edited.blockId).config).toMatchObject({ mode: "aggregate", rowId: null, fn: "earliest", ratio: null, format: "auto" });
    // The editor's limits are the server's.
    layout = await invoke("list_dashboard_widgets", { pageId: page.id });
    for (const bad of [{ label: "x".repeat(METRIC_LABEL_MAX + 1) }, { rules: Array.from({ length: METRIC_RULES_MAX + 1 }, () => ({ op: "eq", value: "x", color: "red" })) }, { rules: [{ op: "eq", value: "x".repeat(METRIC_RULE_VALUE_MAX + 1), color: "red" }] }]) {
      expect((await call(client, "update_dashboard_widget", { pageId: page.id, blockId: edited.blockId, expectedRevision: layout.revision, config: { kind: "metric", ...bad } })).error).toBe(true);
    }

    // A block showing a row that goes to the trash stays listed, as invalid, and is repaired by pointing it at another row.
    const spare = await invoke("add_database_row", { databaseId: sales.id, values: { Amount: 4 } });
    await invoke("trash_page", { pageId: row.id });
    layout = await invoke("list_dashboard_widgets", { pageId: page.id });
    expect(layout.blocks.find((b: { blockId: string }) => b.blockId === created.blockId)).toEqual({ blockId: created.blockId, path: expect.any(Array), kind: "metric", config: null, valid: false });
    const stale = await call(client, "update_dashboard_widget", { pageId: page.id, blockId: created.blockId, expectedRevision: layout.revision, config: { kind: "metric", label: "Synthetic row value" } });
    expect(stale.error).toBe(true);
    expect(stale.text).toContain("rowId must be a row of the source database");
    const repaired = await invoke("update_dashboard_widget", { pageId: page.id, blockId: created.blockId, expectedRevision: layout.revision, config: { kind: "metric", rowId: spare.id } });
    expect(repaired.config).toMatchObject({ mode: "row", rowId: spare.id, property: col("Amount") });
    expect((await invoke("list_dashboard_widgets", { pageId: page.id })).blocks.find((b: { blockId: string }) => b.blockId === created.blockId)).toMatchObject({ valid: true });
  });

  it("sets how the properties of a row are listed, per property and per row page", async () => {
    const client = await connect(await token([personal], false));
    const read = await connect(await token([personal], true));
    try {
      const invoke = async (name: string, args: Record<string, unknown>) => {
        const result = await call(client, name, args);
        expect(result.error, result.text).toBe(false);
        return result.json();
      };
      const db = await invoke("create_database", { spaceId: personal, title: "Synthetic listing", columns: [{ name: "Note", type: "text" }, { name: "Score", type: "number" }] });
      const prop = (name: string) => db.columns.find((c: { name: string }) => c.name === name).id as string;
      const schemaOf = async (name: string) => (await invoke("get_database_schema", { databaseId: db.id })).properties.find((p: { name: string }) => p.name === name);
      const setVisibility = (propertyId: string, pageVisibility: unknown) => call(client, "update_database_property", { databaseId: db.id, propertyId, config: { pageVisibility } });

      // Per property: merged with the settings it has, and "always", the default, is stored as no setting.
      expect((await invoke("update_database_property", { databaseId: db.id, propertyId: prop("Score"), config: { pageVisibility: "hideEmpty" } })).config).toEqual({ pageVisibility: "hideEmpty" });
      expect((await invoke("update_database_property", { databaseId: db.id, propertyId: prop("Score"), config: { decimals: 2 } })).config).toEqual({ decimals: 2, pageVisibility: "hideEmpty" });
      expect((await invoke("update_database_property", { databaseId: db.id, propertyId: prop("Score"), config: { pageVisibility: "always" } })).config).toEqual({ decimals: 2 });
      expect((await setVisibility(prop("Note"), "hide")).error).toBe(false);
      expect((await schemaOf("Note")).config).toMatchObject({ pageVisibility: "hide" });
      expect((await setVisibility(prop("Note"), "sometimes")).error).toBe(true);
      // The title is the page's own title, not one of the properties listed on it.
      const title = (await invoke("get_database_schema", { databaseId: db.id })).properties.find((p: { type: string }) => p.type === "title");
      const onTitle = await setVisibility(title.id, "hide");
      expect(onTitle.error).toBe(true);
      expect(onTitle.text).toContain("own title");
      expect((await schemaOf(title.name)).config).not.toHaveProperty("pageVisibility");

      // At creation, for any type; a relation keeps its fixed target but its listing can still change.
      expect((await invoke("create_database_property", { databaseId: db.id, name: "Due", type: "date", config: { pageVisibility: "hideEmpty" } })).config).toMatchObject({ pageVisibility: "hideEmpty" });
      expect((await invoke("create_database_property", { databaseId: db.id, name: "Link", type: "url", config: { pageVisibility: "always" } })).config).not.toHaveProperty("pageVisibility");
      const owner = await invoke("create_database_property", { databaseId: db.id, name: "Owner", type: "relation", config: { databaseId: db.id, pageVisibility: "hide" } });
      expect(owner.config).toMatchObject({ databaseId: db.id, pageVisibility: "hide" });
      expect((await setVisibility(owner.id, "hideEmpty")).error).toBe(false);
      expect((await call(client, "update_database_property", { databaseId: db.id, propertyId: owner.id, config: { databaseId: db.id, pageVisibility: "hide" } })).error).toBe(true);
      expect((await schemaOf("Owner")).config).toMatchObject({ databaseId: db.id, pageVisibility: "hideEmpty" });
      // Only that setting is sent: a relation to a database out of the token's reach can change it, and keeps its target.
      const remote = (await boris.post("/api/databases", { workspaceId: team, title: "Synthetic remote" })).json().database;
      const outside = (await boris.post(`/api/databases/${db.id}/properties`, { name: "Remote link", type: "relation", config: { databaseId: remote.id } })).json().property;
      expect((await setVisibility(outside.id, "hide")).error).toBe(false);
      expect((await schemaOf("Remote link")).config).toMatchObject({ databaseId: remote.id, pageVisibility: "hide" });
      // The app makes a rollup or a formula without settings, and it can stay so: its listing still changes, while other
      // settings asked for must make it complete.
      for (const type of ["rollup", "formula"]) {
        const bare = (await boris.post(`/api/databases/${db.id}/properties`, { name: `Bare ${type}`, type, config: {} })).json().property;
        expect((await setVisibility(bare.id, "hide")).error).toBe(false);
        expect((await schemaOf(`Bare ${type}`)).config).toEqual({ pageVisibility: "hide" });
      }
      const incomplete = await call(client, "update_database_property", { databaseId: db.id, propertyId: (await schemaOf("Bare rollup")).id, config: { rollupFunction: "show_original", pageVisibility: "hideEmpty" } });
      expect(incomplete.error).toBe(true);
      expect(incomplete.text).toContain("A rollup requires");
      expect((await schemaOf("Bare rollup")).config).toEqual({ pageVisibility: "hide" });

      // What a property is for: any type takes it, the title too, on its own as well, and it is read with the names.
      const describe_ = (propertyId: string, description: string) => invoke("update_database_property", { databaseId: db.id, propertyId, config: { description } });
      expect((await describe_(prop("Score"), "From 1 to 5")).config).toEqual({ decimals: 2, description: "From 1 to 5" });
      expect((await invoke("update_database_property", { databaseId: db.id, propertyId: prop("Score"), config: { decimals: 1 } })).config).toEqual({ decimals: 1, description: "From 1 to 5" });
      expect((await describe_(outside.id, "Kept elsewhere")).config).toMatchObject({ databaseId: remote.id, description: "Kept elsewhere" });
      expect((await describe_(title.id, "Short")).config).toMatchObject({ description: "Short" });
      expect((await describe_(title.id, "")).config).not.toHaveProperty("description");
      const described = await invoke("create_database_property", { databaseId: db.id, name: "Size", type: "text", config: { description: "In cm" } });
      expect(described.config).toMatchObject({ description: "In cm" });

      // The database's lock counts, as in the app.
      expect((await boris.patch(`/api/pages/${db.id}`, { locked: true })).statusCode).toBe(200);
      expect((await setVisibility(prop("Note"), "always")).error).toBe(true);
      expect((await schemaOf("Note")).config).toMatchObject({ pageVisibility: "hide" });
      expect((await boris.patch(`/api/pages/${db.id}`, { locked: false })).statusCode).toBe(200);

      // Per row page, read back by read_page (also with a read-only token).
      const row = await invoke("add_database_row", { databaseId: db.id, values: { Note: "x" } });
      const plain = await invoke("create_page", { spaceId: personal, title: "Synthetic plain page" });
      const head = async (c: McpClient, pageId: string) => JSON.parse((await call(c, "read_page", { pageId })).text.split("\n\n")[0]!);
      expect(await head(client, row.id)).toMatchObject({ kind: "row", propertiesDisplay: null });
      await invoke("update_page", { pageId: row.id, propertiesDisplay: "collapsed" });
      expect((await boris.get(`/api/pages/${row.id}`)).json().page.propertiesDisplay).toBe("collapsed");
      expect(await head(read, row.id)).toMatchObject({ propertiesDisplay: "collapsed" });
      // Not content: allowed on a locked row, as in the app, while its title stays as it is.
      expect((await boris.patch(`/api/pages/${row.id}`, { locked: true })).statusCode).toBe(200);
      expect((await call(client, "update_page", { pageId: row.id, propertiesDisplay: "hidden" })).error).toBe(false);
      expect((await call(client, "update_page", { pageId: row.id, title: "Renamed" })).error).toBe(true);
      expect((await boris.patch(`/api/pages/${row.id}`, { locked: false })).statusCode).toBe(200);
      expect(await head(client, row.id)).toMatchObject({ propertiesDisplay: "hidden" });
      await invoke("update_page", { pageId: row.id, propertiesDisplay: null });
      expect((await boris.get(`/api/pages/${row.id}`)).json().page.propertiesDisplay).toBeNull();
      // Only rows have it; unknown values and rows out of the token's reach are refused.
      expect(await head(client, plain.id)).not.toHaveProperty("propertiesDisplay");
      const onPlain = await call(client, "update_page", { pageId: plain.id, propertiesDisplay: "hidden" });
      expect(onPlain.error).toBe(true);
      expect(onPlain.text).toContain("Only a database row");
      expect((await call(client, "update_page", { pageId: row.id, propertiesDisplay: "folded" })).error).toBe(true);
      const remoteRow = (await boris.post(`/api/databases/${remote.id}/rows`, { values: {} })).json().row;
      expect((await call(client, "update_page", { pageId: remoteRow.id, propertiesDisplay: "hidden" })).error).toBe(true);
      expect((await boris.get(`/api/pages/${remoteRow.id}`)).json().page.propertiesDisplay).toBeNull();
      const names = (await read.listTools()).tools.map((t) => t.name);
      expect(names).not.toContain("update_page");
      expect(names).not.toContain("update_database_property");
    } finally {
      await client.close();
      await read.close();
    }
  });

  it("accepts plain attachment IDs for a file cell and refuses IDs of another page", async () => {
    const client = await connect(await token([personal], false));
    const db = (await call(client, "create_database", { spaceId: personal, title: "Synthetic files", columns: [{ name: "Files", type: "file" }] })).json();
    const row = (await call(client, "add_database_row", { databaseId: db.id, values: {} })).json();
    const other = (await call(client, "add_database_row", { databaseId: db.id, values: {} })).json();
    const upload = async (pageId: string, filename: string) =>
      (await call(client, "upload_attachment", { pageId, filename, mimeType: "text/plain", data: Buffer.from(filename).toString("base64") })).json();
    const a = await upload(row.id, "a.txt");
    const b = await upload(row.id, "b.txt");
    const foreign = await upload(other.id, "foreign.txt");
    const mixed = await call(client, "update_database_row", { databaseId: db.id, rowId: row.id, values: { Files: [b.id, { id: a.id, name: "renamed.txt" }] } });
    expect(mixed.error, mixed.text).toBe(false);
    const native = (await boris.get(`/api/databases/${db.id}/rows/${row.id}`)).json();
    const fileProp = db.columns.find((c: { name: string }) => c.name === "Files").id;
    expect(native.row.values[fileProp]).toEqual([{ id: b.id, name: "b.txt" }, { id: a.id, name: "renamed.txt" }]);
    expect((await call(client, "update_database_row", { databaseId: db.id, rowId: row.id, values: { Files: [foreign.id] } })).error).toBe(true);
    expect((await call(client, "update_database_row", { databaseId: db.id, rowId: row.id, values: { Files: ["not-an-id"] } })).error).toBe(true);
  });

  it("reads exact ordered file membership and safely reconciles single and guarded bulk writes", async () => {
    const client = await connect(await token([personal], false));
    const read = await connect(await token([personal], true));
    const invoke = async (name: string, args: Record<string, unknown>, c = client) => {
      const result = await call(c, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const readRow = async (pageId: string, opts: Record<string, unknown> = {}, c = read) => {
      const result = await call(c, "read_page", { pageId, ...opts });
      expect(result.error, result.text).toBe(false);
      return JSON.parse(result.text.split("\n\n")[0]!);
    };
    try {
      const db = await invoke("create_database", { spaceId: personal, title: "Synthetic files", columns: [{ name: "Files", type: "file" }, { name: "Other", type: "file" }, { name: "Empty", type: "file" }, { name: "Score", type: "number" }] });
      const schema = await invoke("get_database_schema", { databaseId: db.id });
      const fileId = schema.properties.find((p: { name: string }) => p.name === "Files").id;
      const otherId = schema.properties.find((p: { name: string }) => p.name === "Other").id;
      const emptyId = schema.properties.find((p: { name: string }) => p.name === "Empty").id;
      const row = await invoke("add_database_row", { databaseId: db.id, values: { Score: 1 }, markdown: "Keep content" });
      const other = await invoke("add_database_row", { databaseId: db.id, values: {} });
      const upload = async (pageId: string, value: string) => {
        const a = await invoke("upload_attachment", { pageId, filename: "same.txt", mimeType: "text/plain", data: Buffer.from(value).toString("base64") });
        return { id: a.id, name: a.filename };
      };
      const a = await upload(row.id, "first"), b = await upload(row.id, "second"), unused = await upload(row.id, "unused"), foreign = await upload(other.id, "foreign");
      expect(new Set([a.id, b.id, unused.id, foreign.id]).size).toBe(4);
      const target = { databaseId: db.id, rowId: row.id };
      const original = [b, a];
      await invoke("update_database_row", { ...target, values: { [fileId]: original, [otherId]: [a] } });
      const options = { includeFileProperties: true, includeRowRevision: true };
      const get = async () => (await invoke("query_database", { databaseId: db.id, ...options }, read)).rows.find((r: { id: string }) => r.id === row.id);
      const legacy = await readRow(row.id);
      expect(legacy.values.Files).toEqual(["same.txt", "same.txt"]);
      expect(legacy.values).not.toHaveProperty("Empty");
      expect(legacy).not.toHaveProperty("fileProperties");
      expect(legacy).not.toHaveProperty("revision");
      const defaultQuery = (await invoke("query_database", { databaseId: db.id }, read)).rows.find((r: { id: string }) => r.id === row.id);
      expect(defaultQuery.values).toEqual(legacy.values);
      expect(defaultQuery).not.toHaveProperty("fileProperties");
      const before = await get();
      expect(before.fileProperties).toEqual({ [fileId]: { name: "Files", files: original }, [otherId]: { name: "Other", files: [a] }, [emptyId]: { name: "Empty", files: [] } });
      expect(await readRow(row.id, options)).toMatchObject({ fileProperties: before.fileProperties, revision: before.revision });
      const endpoint = "/api/databases/" + db.id + "/rows/" + row.id;
      const nativeDefault = (await boris.get(endpoint)).json();
      expect(nativeDefault).not.toHaveProperty("fileProperties");
      expect(nativeDefault).not.toHaveProperty("revision");
      expect(nativeDefault.row.values[fileId]).toEqual(original);
      const nativeOptIn = (await boris.get(endpoint + "?includeFileProperties=true&includeRowRevision=true")).json();
      expect(nativeOptIn.fileProperties).toEqual(before.fileProperties);
      expect(nativeOptIn.revision).toBe(before.revision);
      const nativeQuery = "/api/databases/" + db.id + "/query";
      const nativeQueryDefault = (await boris.post(nativeQuery, {})).json();
      expect(nativeQueryDefault.rows.find((r: { id: string }) => r.id === row.id)).not.toHaveProperty("fileProperties");
      const nativeQueryOptIn = (await boris.post(nativeQuery, options)).json();
      expect(nativeQueryOptIn.rows.find((r: { id: string }) => r.id === row.id).fileProperties).toEqual(before.fileProperties);
      expect((await readRow(row.id, { includeFileProperties: false })).values).toEqual(legacy.values);
      expect((await call(client, "update_database_row", { ...target, values: { [fileId]: [foreign] } })).error).toBe(true);
      // Treat the successful response as lost: read persisted membership rather than guessing by filename.
      await call(client, "update_database_row", { ...target, values: { [fileId]: [...before.fileProperties[fileId].files, unused] } });
      const bulkExtra = await upload(row.id, "bulk extra");
      const recovered = await get();
      expect(recovered.fileProperties[fileId].files).toEqual([b, a, unused]);
      const issue = async () => (await invoke("issue_bulk_operation_ids", { databaseId: db.id, targets: [{ kind: "update", rowId: row.id }] })).operationIds[0] as string;
      const item = { operationId: await issue(), rowId: row.id, expectedRevision: recovered.revision, values: { [fileId]: [...recovered.fileProperties[fileId].files, bulkExtra], Score: 2 } };
      expect((await invoke("update_database_rows", { databaseId: db.id, items: [item] })).results[0].status).toBe("committed");
      expect((await invoke("update_database_rows", { databaseId: db.id, items: [item] })).results[0].status).toBe("replayed");
      expect((await invoke("update_database_rows", { databaseId: db.id, items: [{ ...item, operationId: await issue() }] })).results[0].status).toBe("conflict");
      const final = await get();
      expect(final.values.Score).toBe(2);
      expect(final.fileProperties[fileId].files).toEqual([b, a, unused, bulkExtra]);
      expect(final.fileProperties[otherId].files).toEqual([a]);
      expect((await readRow(row.id, options)).revision).toBe(final.revision);
      // Simulate a stale or foreign persisted reference, which native writes reject.
      app.db.$client.prepare("UPDATE pages SET props = ? WHERE id = ?").run(JSON.stringify({ [fileId]: [a, { id: foreign.id, name: "unavailable.txt" }] }), row.id);
      const unsafe = await get();
      expect(unsafe.fileProperties[fileId]).toEqual({ name: "Files", files: null });
      expect(unsafe.values).not.toHaveProperty("Files");
      expect(JSON.stringify(unsafe)).not.toContain(foreign.id);
      expect((await readRow(row.id, options)).fileProperties[fileId].files).toBeNull();
      // Malformed or oversized legacy cells are not a complete native membership.
      app.db.$client.prepare("UPDATE pages SET props = ? WHERE id = ?").run(JSON.stringify({ [fileId]: Array(51).fill(a) }), row.id);
      expect((await get()).fileProperties[fileId].files).toBeNull();
      // Restore valid membership through the native write before checking a large database.
      await invoke("update_database_row", { ...target, values: { [fileId]: [b, a, unused, bulkExtra] } });
      // The exact row route must not be restricted to the first 1000 rows.
      const insert = app.db.$client.prepare("INSERT INTO pages (id, workspace_id, parent_id, kind, title, position) VALUES (?, ?, ?, 'row', ?, ?)");
      app.db.$client.transaction(() => {
        for (let i = 0; i < 1001; i++) insert.run(randomUUID(), personal, db.id, "Synthetic filler", -2000 + i);
      })();
      expect((await readRow(row.id, options)).fileProperties[fileId].files).toEqual([b, a, unused, bulkExtra]);
      expect((await readRow(other.id, options)).fileProperties[fileId].files).toEqual([]);
      // A token scoped to another space must not see the row or its attachments.
      const outside = await connect(await token([team], true));
      try {
        expect((await call(outside, "read_page", { pageId: row.id, ...options })).error).toBe(true);
        expect((await call(outside, "query_database", { databaseId: db.id, ...options })).error).toBe(true);
        expect((await call(outside, "download_attachment", { attachmentId: a.id })).error).toBe(true);
      } finally { await outside.close(); }
    } finally { await read.close(); await client.close(); }
  });

  it("uses native exact-row permissions for a row shared independently of its database", async () => {
    const owner = await connect(await token([team], false));
    const member = await inviteUser(app, boris, { name: "Synthetic reader", email: "row-reader@example.org", password: "synthetic-password" });
    const memberId = await member.id();
    const db = (await call(owner, "create_database", { spaceId: team, title: "Synthetic isolated rows", columns: [{ name: "Files", type: "file" }] })).json();
    const row = (await call(owner, "add_database_row", { databaseId: db.id, values: {} })).json();
    const other = (await call(owner, "add_database_row", { databaseId: db.id, values: {} })).json();
    const a = (await call(owner, "upload_attachment", { pageId: row.id, filename: "shared.txt", mimeType: "text/plain", data: Buffer.from("shared").toString("base64") })).json();
    expect((await call(owner, "update_database_row", { databaseId: db.id, rowId: row.id, values: { Files: [{ id: a.id, name: a.filename }] } })).error).toBe(false);
    // Messages to agents are in English, whatever the user's interface language (French here).
    const foreign = await call(owner, "update_database_row", { databaseId: db.id, rowId: other.id, values: { Files: [{ id: a.id, name: a.filename }] } });
    expect(foreign).toMatchObject({ error: true, text: "Unknown file: upload it to this row first." });
    // Zod's own messages too, for the MCP server's calls only.
    const invalid = { workspaceId: 42, title: "x" };
    expect((await boris.post("/api/pages", invalid)).json().message).toContain("attendu");
    expect((await boris.post("/api/pages", invalid, englishErrorsHeader)).json().message).toContain("expected");
    expect((await boris.patch("/api/databases/" + db.id + "/rows/" + other.id, { values: { Files: [{ id: a.id, name: a.filename }] } })).json().message).toBe(tIn("fr", "error.unknownFile"));
    expect((await boris.put("/api/pages/" + row.id + "/shares", { userId: memberId, role: "viewer" })).statusCode).toBe(200);
    // The existing token retains its space scope after membership is revoked; only the row share remains.
    expect((await boris.put("/api/workspaces/" + team + "/members", { userId: memberId, role: "viewer" })).statusCode).toBe(200);
    const issued = await member.post("/api/tokens", { name: "Synthetic scoped reader", workspaceIds: [team], readOnly: true, expiresInDays: null });
    expect(issued.statusCode, issued.body).toBe(200);
    const bearer = issued.json().token;
    expect((await boris.delete("/api/workspaces/" + team + "/members/" + memberId)).statusCode).toBe(200);
    const client = await connect(bearer);
    try {
      const args = { pageId: row.id, includeFileProperties: true, includeRowRevision: true };
      const result = await call(client, "read_page", args);
      expect(result.error, result.text).toBe(false);
      const parsed = JSON.parse(result.text.split("\n\n")[0]!);
      expect(Object.values(parsed.fileProperties)).toContainEqual({ name: "Files", files: [{ id: a.id, name: a.filename }] });
      expect(typeof parsed.revision).toBe("string");
      expect((await call(client, "read_page", { pageId: row.id })).error).toBe(false);
      expect((await call(client, "read_page", { ...args, pageId: other.id })).error).toBe(true);
      expect((await call(client, "query_database", { databaseId: db.id, includeFileProperties: true })).error).toBe(true);
      expect((await call(client, "download_attachment", { attachmentId: a.id })).error).toBe(false);
      await boris.delete("/api/pages/" + row.id + "/shares/" + memberId);
      expect((await call(client, "read_page", args)).error).toBe(true);
      expect((await call(client, "download_attachment", { attachmentId: a.id })).error).toBe(true);
    } finally { await client.close(); await owner.close(); }
  });

  it("rejects invalid attachment inputs and cross-space access", async () => {
    const local = await boris.createPage(personal, "Local");
    const remote = await boris.createPage(team, "Remote");
    const all = await connect(await token([personal, team], false));
    const client = await connect(await token([personal], false));
    const args = { filename: "note.txt", mimeType: "text/plain", data: Buffer.from("synthetic").toString("base64") };
    const outside = (await call(all, "upload_attachment", { ...args, pageId: remote })).json();
    expect((await call(client, "download_attachment", { attachmentId: outside.id })).error).toBe(true);
    expect((await call(client, "upload_attachment", { ...args, pageId: remote })).error).toBe(true);
    expect((await call(client, "upload_attachment", { pageId: remote, filename: "memo.mp3", mimeType: "audio/mpeg", data: Buffer.from("ID3\u0004").toString("base64") })).error).toBe(true);
    expect((await call(client, "upload_attachment", { ...args, pageId: local, data: "not base64!" })).error).toBe(true);
    expect((await call(client, "upload_attachment", { ...args, pageId: local, filename: "../note.txt" })).error).toBe(true);
    expect((await call(client, "upload_attachment", { ...args, pageId: local, mimeType: "image/png" })).error).toBe(true);
    expect((await call(client, "upload_attachment", { ...args, pageId: local, data: Buffer.alloc(1024 * 1024 + 1, 65).toString("base64") })).error).toBe(true);
    const readonly = await connect(await token([personal], true));
    expect((await readonly.listTools()).tools.map(t => t.name)).not.toContain("upload_attachment");
  });

  it("uploads a sound of each type, told by its first bytes", async () => {
    const pageId = await boris.createPage(personal, "Synthetic sounds");
    const client = await connect(await token([personal], false));
    const upload = (mimeType: string, bytes: Buffer) => call(client, "upload_attachment", { pageId, filename: "memo", mimeType, data: bytes.toString("base64") });
    const bytes = (...parts: (string | number[])[]) => Buffer.concat(parts.map((part) => (typeof part === "string" ? Buffer.from(part, "latin1") : Buffer.from(part))));
    const size = [0x10, 0, 0, 0];
    const rest = Buffer.alloc(8).toString("latin1");
    const sounds: [mimeType: string, bytes: Buffer][] = [
      ["audio/mpeg", bytes("ID3", [4, 0, 0], rest)],
      ["audio/mpeg", bytes([0xff, 0xfb, 0x90, 0x64], rest)],
      ["audio/aac", bytes([0xff, 0xf1, 0x50, 0x80], rest)],
      ["audio/mp4", bytes([0, 0, 0, 0x18], "ftypM4A ", rest)],
      ["audio/ogg", bytes("OggS", [0, 2], rest)],
      ["audio/wav", bytes("RIFF", size, "WAVEfmt ")],
      ["audio/webm", bytes([0x1a, 0x45, 0xdf, 0xa3], rest)],
      ["audio/flac", bytes("fLaC", rest)],
    ];
    for (const [mimeType, data] of sounds) {
      const uploaded = await upload(mimeType, data);
      expect(uploaded.error, `${mimeType}: ${uploaded.text}`).toBe(false);
      expect(uploaded.json()).toMatchObject({ mimeType, size: data.length, sha256: createHash("sha256").update(data).digest("hex") });
    }
    // Each type refuses what is not its own: words, a file cut before the bytes that tell, another sound or picture.
    const refused: [mimeType: string, bytes: Buffer][] = [
      ...[...new Set(sounds.map(([mimeType]) => mimeType))].flatMap((mimeType): [string, Buffer][] => [[mimeType, bytes("Only words")], [mimeType, bytes([0xff])], [mimeType, bytes("RIFF")]]),
      ["audio/wav", bytes("RIFF", size, "WEBPVP8 ")],
      ["image/webp", bytes("RIFF", size, "WAVEfmt ")],
      ["audio/mpeg", bytes([0xff, 0xf1, 0x50, 0x80], rest)],
      ["audio/aac", bytes([0xff, 0xfb, 0x90, 0x64], rest)],
      ["text/plain", bytes("ID3", [0, 0, 0, 0])],
      ["audio/mpeg", Buffer.concat([Buffer.from("ID3"), Buffer.alloc(1024 * 1024 - 2)])],
    ];
    for (const [mimeType, data] of refused) expect((await upload(mimeType, data)).error, `${mimeType}: ${data.subarray(0, 12).toString("hex")}`).toBe(true);
    // As large as an upload may be.
    expect((await upload("audio/mpeg", Buffer.concat([Buffer.from("ID3"), Buffer.alloc(1024 * 1024 - 3)]))).error).toBe(false);
  });

  it("logs a sound upload as any upload", async () => {
    const pageId = await boris.createPage(personal, "Synthetic sounds");
    const client = await connect(await token([personal], false));
    const uploaded = await call(client, "upload_attachment", { pageId, filename: "memo.mp3", mimeType: "audio/mpeg", data: Buffer.from("ID3\u0004").toString("base64"), insertIntoPage: true });
    expect(uploaded.error, uploaded.text).toBe(false);
    const activity = (await boris.get("/api/tokens/activity")).json().activity as { action: string; pageId: string | null }[];
    expect(activity.filter((e) => e.pageId === pageId).map((e) => e.action)).toEqual(["file.upload"]);
    expect(AGENT_ACTIONS).not.toContain("file.rename");
  });

  it("configures filtered views, galleries and a native database chart through MCP", async () => {
    const client = await connect(await token([personal], false));
    const invoke = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const db = await invoke("create_database", { spaceId: personal, title: "Scores", columns: [{ name: "Score", type: "number" }, { name: "Group", type: "text" }] });
    const score = db.columns.find((p: { name: string }) => p.name === "Score").id;
    const group = db.columns.find((p: { name: string }) => p.name === "Group").id;
    const title = db.columns.find((p: { type: string }) => p.type === "title").name;
    await invoke("add_database_row", { databaseId: db.id, values: { [title]: "High", Score: 10, Group: "A" } });
    await invoke("add_database_row", { databaseId: db.id, values: { [title]: "Low", Score: 2, Group: "B" } });
    const table = await invoke("create_database_view", { databaseId: db.id, name: "High scores", type: "table" });
    await invoke("update_database_view", { databaseId: db.id, viewId: table.id, config: { filters: [{ propertyId: score, operator: "gt", value: 5 }], sorts: [{ propertyId: score, direction: "desc" }] } });
    const gallery = await invoke("create_database_view", { databaseId: db.id, name: "Gallery", type: "gallery" });
    const image = await invoke("create_database_property", { databaseId: db.id, name: "Image", type: "file" });
    await invoke("update_database_view", { databaseId: db.id, viewId: gallery.id, config: { cardSize: "large", showPreview: true, previewPropertyId: image.id } });
    await invoke("update_database_view", { databaseId: db.id, viewId: gallery.id, config: { cardSize: "small" } });
    await invoke("update_database_view", { databaseId: db.id, viewId: gallery.id, config: { imageFit: "auto", previewAspect: "portrait" } });
    expect((await call(client, "update_database_view", { databaseId: db.id, viewId: gallery.id, config: { imageFit: "stretch" } })).error).toBe(true);
    expect((await call(client, "update_database_view", { databaseId: db.id, viewId: gallery.id, config: { previewAspect: "square" } })).error).toBe(true);
    const views = await invoke("list_database_views", { databaseId: db.id });
    expect(views.find((v: { id: string }) => v.id === table.id).config).toMatchObject({ filters: [{ propertyId: score, operator: "gt", value: 5 }] });
    expect(views.find((v: { id: string }) => v.id === gallery.id)).toMatchObject({ type: "gallery", config: { cardSize: "small", showPreview: true, previewPropertyId: image.id, imageFit: "auto", previewAspect: "portrait" } });
    const reading = await invoke("create_database_view", { databaseId: db.id, name: "Reading", type: "list" });
    await invoke("update_database_view", { databaseId: db.id, viewId: reading.id, config: { bodyPreview: "full" } });
    await invoke("update_database_view", { databaseId: db.id, viewId: gallery.id, config: { bodyPreview: "excerpt", bodyPreviewBlocks: 4 } });
    expect((await call(client, "update_database_view", { databaseId: db.id, viewId: gallery.id, config: { bodyPreview: "full" } })).error).toBe(true);
    const read = await invoke("list_database_views", { databaseId: db.id });
    expect(read.find((v: { id: string }) => v.id === reading.id).config).toEqual({ bodyPreview: "full" });
    expect(read.find((v: { id: string }) => v.id === gallery.id).config).toMatchObject({ cardSize: "small", bodyPreview: "excerpt", bodyPreviewBlocks: 4 });
    const filtered = await invoke("query_database", { databaseId: db.id, viewId: table.id });
    expect(filtered.rows.map((r: { title: string }) => r.title)).toEqual(["High"]);
    const page = await invoke("create_page", { spaceId: personal, title: "Dashboard", markdown: "Keep this text." });
    await invoke("append_database_chart", { pageId: page.id, databaseId: db.id, viewId: table.id, kind: "bar", groupBy: group, measure: score });
    expect(await invoke("list_database_charts", { pageId: page.id })).toEqual([expect.objectContaining({ databaseId: db.id, viewId: table.id, kind: "bar", groupBy: group, measure: score, hostRelation: null })]);
    expect((await call(client, "append_database_chart", { pageId: page.id, databaseId: db.id, hostRelation: score })).error).toBe(true);
    expect((await invoke("query_database", { databaseId: db.id })).total).toBe(2);
    expect((await call(client, "read_page", { pageId: page.id })).text).toContain("Keep this text.");
  });

  it("sets and reads view row limits through MCP", async () => {
    const client = await connect(await token([personal], false));
    const invoke = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const db = await invoke("create_database", { spaceId: personal, title: "Limited", columns: [{ name: "Score", type: "number" }] });
    const created = await invoke("create_database_view", { databaseId: db.id, name: "Top ten", type: "table", config: { rowLimit: 10 } });
    expect(created.config).toEqual({ rowLimit: 10 });
    expect((await call(client, "create_database_view", { databaseId: db.id, name: "Month", type: "calendar", config: { rowLimit: 10 } })).error).toBe(true);
    expect((await call(client, "create_database_view", { databaseId: db.id, name: "Huge", config: { rowLimit: 501 } })).error).toBe(true);
    expect((await invoke("list_database_views", { databaseId: db.id })).map((v: { name: string }) => v.name)).not.toContain("Month");
    await invoke("update_database_view", { databaseId: db.id, viewId: created.id, config: { rowLimit: 25 } });
    expect((await invoke("list_database_views", { databaseId: db.id })).find((v: { id: string }) => v.id === created.id).config).toEqual({ rowLimit: 25 });
    await invoke("update_database_view", { databaseId: db.id, viewId: created.id, config: { rowLimit: null } });
    expect((await invoke("list_database_views", { databaseId: db.id })).find((v: { id: string }) => v.id === created.id).config).toEqual({ rowLimit: null });
    expect((await call(client, "update_database_view", { databaseId: db.id, viewId: created.id, type: "calendar", config: { rowLimit: 5 } })).error).toBe(true);

    const page = await invoke("create_page", { spaceId: personal, title: "Host" });
    await invoke("create_linked_database_view", { pageId: page.id, databaseId: db.id, linkId: "limited", name: "Latest", type: "gallery", config: { rowLimit: 5 } });
    const block = (await invoke("list_linked_database_views", { pageId: page.id })).blocks[0];
    const view = block.views[0];
    expect(view.config).toMatchObject({ rowLimit: 5 });
    await invoke("update_linked_database_view", { pageId: page.id, databaseId: db.id, linkId: "limited", viewId: view.id, config: { rowLimit: 50 } });
    expect((await invoke("list_linked_database_views", { pageId: page.id })).blocks[0].views[0].config).toMatchObject({ rowLimit: 50 });
    expect((await call(client, "update_linked_database_view", { pageId: page.id, databaseId: db.id, linkId: "limited", viewId: view.id, type: "calendar", config: { rowLimit: 5 } })).error).toBe(true);
    // A limit only changes what the app shows: queries still page with their own limit.
    for (let i = 0; i < 12; i++) await invoke("add_database_row", { databaseId: db.id, values: { Score: i } });
    expect((await invoke("query_database", { databaseId: db.id, viewId: created.id })).rows).toHaveLength(12);
  });

  it("deletes ordinary database views, never the last one", async () => {
    const client = await connect(await token([personal], false));
    const invoke = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const db = await invoke("create_database", { spaceId: personal, title: "View cleanup", columns: [{ name: "Note", type: "text" }] });
    const other = await invoke("create_database", { spaceId: personal, title: "Other views", columns: [{ name: "X", type: "text" }] });
    const title = db.columns.find((p: { type: string }) => p.type === "title").name;
    await invoke("add_database_row", { databaseId: db.id, values: { [title]: "Kept" } });
    const leftover = await invoke("create_database_view", { databaseId: db.id, name: "Leftover", type: "table" });
    const before = await invoke("list_database_views", { databaseId: db.id });
    expect((await call(client, "delete_database_view", { databaseId: other.id, viewId: leftover.id })).error).toBe(true);
    expect((await call(client, "delete_database_view", { databaseId: db.id, viewId: randomUUID() })).error).toBe(true);
    expect(await invoke("list_database_views", { databaseId: db.id })).toEqual(before);
    const deleted = await invoke("delete_database_view", { databaseId: db.id, viewId: leftover.id });
    expect(deleted).toMatchObject({ deleted: true, viewId: leftover.id });
    const after = await invoke("list_database_views", { databaseId: db.id });
    expect(after.map((v: { id: string }) => v.id)).not.toContain(leftover.id);
    expect(deleted.remainingViews.map((v: { id: string }) => v.id)).toEqual(after.map((v: { id: string }) => v.id));
    expect(after).toHaveLength(before.length - 1);
    while ((await invoke("list_database_views", { databaseId: db.id })).length > 1) {
      const [first] = await invoke("list_database_views", { databaseId: db.id });
      await invoke("delete_database_view", { databaseId: db.id, viewId: first.id });
    }
    const [last] = await invoke("list_database_views", { databaseId: db.id });
    const refused = await call(client, "delete_database_view", { databaseId: db.id, viewId: last.id });
    expect(refused.error).toBe(true);
    expect(refused.text).toContain("last view");
    expect(await invoke("list_database_views", { databaseId: db.id })).toHaveLength(1);
    expect((await invoke("query_database", { databaseId: db.id })).total).toBe(1);
    const readonly = await connect(await token([personal], true));
    expect((await readonly.listTools()).tools.map(t => t.name)).not.toContain("delete_database_view");
  });

  it("creates and edits all six native database-backed widgets with guarded identity", async () => {
    const client = await connect(await token([personal], false));
    const invoke = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    try {
      const columns = [{ name: "Date", type: "date" }, { name: "Done", type: "checkbox" }, { name: "Score", type: "number" }, { name: "Author", type: "text" }];
      const db = await invoke("create_database", { spaceId: personal, title: "Synthetic widgets", columns });
      const other = await invoke("create_database", { spaceId: personal, title: "Synthetic events", columns });
      const remote = await invoke("create_database", { spaceId: personal, title: "Synthetic different source", columns });
      const id = (d: typeof db, name: string) => d.columns.find((p: { name: string }) => p.name === name).id;
      const view = await invoke("create_database_view", { databaseId: db.id, name: "Filtered", type: "table" });
      await invoke("update_database_view", { databaseId: db.id, viewId: view.id, config: { filters: [{ propertyId: id(db, "Score"), operator: "gt", value: 5 }] } });
      const originalViews = await invoke("list_database_views", { databaseId: db.id });
      const page = await invoke("create_page", { spaceId: personal, title: "Synthetic dashboard", markdown: "Editorial first.\n\nEditorial last." });
      const pageId = page.id;
      const list = () => invoke("list_dashboard_widgets", { pageId });
      const sources = [{ databaseId: db.id, propertyId: id(db, "Date"), color: "blue" }, { databaseId: other.id, propertyId: id(other, "Date"), color: "red" }];
      const configs = [
        { kind: "databaseRows", databaseId: db.id, viewId: view.id, limit: 3 },
        { kind: "progressBar", databaseId: db.id, viewId: view.id, checkbox: id(db, "Done"), label: "Completed" },
        { kind: "chart", databaseId: db.id, viewId: view.id, chartType: "bar", groupBy: id(db, "Author"), measure: id(db, "Score") },
        { kind: "calendarBlock", sources, mode: "week" },
        { kind: "upcomingEvents", sources, days: 30 },
        { kind: "quoteOfDay", databaseId: db.id, viewId: view.id, authorProp: id(db, "Author") },
      ];
      const first = await list();
      expect(first.blocks).toEqual([]);
      const ids: string[] = [];
      for (const [i, config] of configs.entries()) {
        const revision = (await list()).revision;
        const blockId = randomUUID();
        ids.push(blockId);
        const args = { pageId, blockId, expectedRevision: revision, config, ...(i === 0 ? { placement: { index: 1, expectedRevision: revision } } : {}) };
        const created = await invoke("create_dashboard_widget", args);
        expect(created).toMatchObject({ blockId, config });
        expect(await invoke("create_dashboard_widget", args)).toEqual(created);
      }
      const before = await list();
      expect(before.blocks.map((b: { blockId: string }) => b.blockId)).toEqual(ids);
      expect(await list()).toEqual(before);
      const patches = [{ kind: "databaseRows", limit: 10 }, { kind: "progressBar", label: "Revised" }, { kind: "chart", chartType: "donut" }, { kind: "calendarBlock", mode: "month" }, { kind: "upcomingEvents", days: 7 }, { kind: "quoteOfDay", authorProp: null }];
      for (const [i, config] of patches.entries()) {
        const revision = (await list()).revision;
        expect(await invoke("update_dashboard_widget", { pageId, blockId: ids[i], expectedRevision: revision, config })).toMatchObject({ blockId: ids[i], config: { ...configs[i], ...config } });
      }
      const after = await list();
      expect(after.blocks).toHaveLength(6);
      expect((await invoke("list_database_charts", { pageId }))[0]).toMatchObject({ databaseId: db.id, kind: "donut", viewId: view.id });
      expect(await invoke("list_database_views", { databaseId: db.id })).toEqual(originalViews);
      expect((await call(client, "read_page", { pageId })).text).toContain("Editorial first.");
      expect((await call(client, "read_page", { pageId })).text).toContain("Editorial last.");
      const bad = async (name: string, args: Record<string, unknown>) => expect((await call(client, name, args)).error).toBe(true);
      await bad("update_dashboard_widget", { pageId, blockId: ids[0], expectedRevision: before.revision, config: { kind: "databaseRows", limit: 5 } });
      await bad("update_dashboard_widget", { pageId, blockId: ids[0], expectedRevision: after.revision, config: { kind: "databaseRows", viewId: "missing" } });
      await bad("update_dashboard_widget", { pageId, blockId: ids[1], expectedRevision: after.revision, config: { kind: "progressBar", checkbox: id(db, "Score") } });
      await bad("update_dashboard_widget", { pageId, blockId: ids[3], expectedRevision: after.revision, config: { kind: "calendarBlock", sources: [{ databaseId: db.id, propertyId: id(db, "Score"), color: "blue" }] } });
      await bad("create_dashboard_widget", { pageId, blockId: randomUUID(), expectedRevision: after.revision, config: { kind: "databaseRows", databaseId: remote.id, viewId: view.id } });
      const linked = await invoke("create_linked_database_view", { pageId, databaseId: db.id, linkId: "local-tab" });
      await bad("update_dashboard_widget", { pageId, blockId: ids[0], expectedRevision: (await list()).revision, config: { kind: "databaseRows", viewId: linked.views[0].id } });
      const readonly = await connect(await token([personal], true));
      try {
        expect((await call(readonly, "list_dashboard_widgets", { pageId })).json().blocks).toHaveLength(6);
        expect((await readonly.listTools()).tools.map(t => t.name)).not.toContain("update_dashboard_widget");
      } finally { await readonly.close(); }

      // Existing widget identities and legacy progress projection are retained.
      expect((await list()).blocks[1].config).not.toHaveProperty("calculation");
      const formula = await invoke("create_database_property", { databaseId: db.id, name: "Computed", type: "formula", config: { expression: 'prop("Score") / 10' } });
      const grouping = await invoke("create_database_property", { databaseId: db.id, name: "Computed group", type: "formula", config: { expression: 'prop("Score") > 5' } });
      const relation = await invoke("create_database_property", { databaseId: db.id, name: "Related scores", type: "relation", config: { databaseId: other.id } });
      const rollup = await invoke("create_database_property", { databaseId: db.id, name: "Related total", type: "rollup", config: { relationPropertyId: relation.id, targetPropertyId: id(other, "Score"), rollupFunction: "sum" } });
      const original = await invoke("create_database_property", { databaseId: db.id, name: "Related originals", type: "rollup", config: { relationPropertyId: relation.id, targetPropertyId: id(other, "Score"), rollupFunction: "show_original" } });
      const endpoint = "/api/pages/" + pageId + "/dashboard-widgets";
      const nativeChart = { kind: "chart", databaseId: db.id, measure: formula.id, groupBy: grouping.id };
      const direct = await boris.post(endpoint, { blockId: randomUUID(), expectedRevision: (await list()).revision, config: nativeChart });
      expect(direct.statusCode, direct.body).toBe(200);
      expect(direct.json().config).toMatchObject(nativeChart);
      await invoke("append_database_chart", { pageId, databaseId: db.id, measure: rollup.id, groupBy: grouping.id });
      expect(await invoke("list_database_charts", { pageId })).toContainEqual(expect.objectContaining({ measure: rollup.id, groupBy: grouping.id }));
      const patch = async (blockId: string, config: object) => invoke("update_dashboard_widget", { pageId, blockId, expectedRevision: (await list()).revision, config });
      const progressCalculation = { propertyId: formula.id, unit: "ratio" };
      const initialProgress = await list();
      await bad("update_dashboard_widget", { pageId, blockId: ids[1], expectedRevision: initialProgress.revision, config: { kind: "progressBar", calculation: progressCalculation } });
      await bad("update_dashboard_widget", { pageId, blockId: ids[1], expectedRevision: initialProgress.revision, config: { kind: "progressBar", checkbox: null, calculation: { propertyId: formula.id, unit: "unknown" } } });
      await bad("update_dashboard_widget", { pageId, blockId: ids[2], expectedRevision: initialProgress.revision, config: { kind: "chart", measure: original.id } });
      await bad("update_dashboard_widget", { pageId, blockId: ids[2], expectedRevision: initialProgress.revision, config: { kind: "chart", groupBy: original.id } });
      const stray = await boris.patch(endpoint, { blockId: ids[0], expectedRevision: initialProgress.revision, config: { kind: "databaseRows", limit: 20, foo: 1 } });
      expect(stray.statusCode, stray.body).toBe(400);
      expect(await list()).toEqual(initialProgress);
      expect((await patch(ids[1]!, { kind: "progressBar", checkbox: null, calculation: progressCalculation })).config).toMatchObject({ checkbox: null, calculation: progressCalculation });
      expect((await patch(ids[1]!, { kind: "progressBar", label: "Calculated" })).config.calculation).toEqual(progressCalculation);
      expect((await patch(ids[1]!, { kind: "progressBar", calculation: null, checkbox: id(db, "Done") })).config).not.toHaveProperty("calculation");
      expect((await patch(ids[2]!, { kind: "chart", measure: formula.id, groupBy: grouping.id })).config).toMatchObject({ measure: formula.id, groupBy: grouping.id });
      expect((await patch(ids[2]!, { kind: "chart", measure: rollup.id, groupBy: rollup.id })).config).toMatchObject({ measure: rollup.id, groupBy: rollup.id });
      await boris.patch("/api/pages/" + pageId, { locked: true });
      await bad("update_dashboard_widget", { pageId, blockId: ids[0], expectedRevision: (await list()).revision, config: { kind: "databaseRows", limit: 5 } });
    } finally { await client.close(); }
  });

  it("adopts only guarded legacy widgets and rejects inaccessible or ambiguous sources and identities", async () => {
    const local = (await boris.post("/api/databases", { workspaceId: personal, title: "Synthetic local" })).json().database;
    const remote = (await boris.post("/api/databases", { workspaceId: team, title: "Synthetic remote" })).json().database;
    const pageId = await boris.createPage(personal, "Synthetic widget dashboard");
    const remotePageId = await boris.createPage(team, "Synthetic remote dashboard");
    const dateResponse = await boris.post("/api/databases/" + local.id + "/properties", { name: "Synthetic date", type: "date" });
    expect(dateResponse.statusCode, dateResponse.body).toBe(200);
    const dateId = dateResponse.json().property.id;
    const duplicate = randomUUID();
    const hidden = randomUUID();
    const feedId = randomUUID();
    const invalidId = randomUUID();
    const calendarId = randomUUID();
    const text = { type: "paragraph", content: [{ type: "text", text: "Preserved editorial marker." }] };
    const source = { databaseId: local.id, propertyId: dateId, color: "blue", futureSourceField: "preserve" };
    await writeContent(app.collab, app.db, pageId, { type: "doc", content: [
      { type: "callout", content: [text, { type: "chart", attrs: { databaseId: local.id, viewId: local.views[0].id, kind: "bar", measure: "count", futureSetting: "preserve" } }] },
      { type: "calendarBlock", attrs: { id: feedId, blockId: hidden, sources: [source, { databaseId: remote.id, propertyId: null, color: "red" }], mode: "month" } },
      { type: "databaseRows", attrs: { blockId: duplicate, databaseId: local.id, limit: 5 } },
      { type: "paragraph", attrs: { blockId: duplicate } },
      { type: "quoteOfDay", attrs: { blockId: invalidId, databaseId: local.id, viewId: "removed-view" } },
      { type: "calendarBlock", attrs: { id: randomUUID(), blockId: calendarId, sources: [source], mode: "month" } },
      { type: "progressBar", attrs: { mode: "year" } },
      { type: "quoteOfDay" },
    ] }, null);
    const bearer = await token([personal], false);
    const client = await connect(bearer);
    const endpoint = "/api/pages/" + pageId + "/dashboard-widgets";
    const content = async () => (await boris.get("/api/pages/" + pageId + "/content")).json().content.content;
    try {
      const initialContent = await content();
      const list = async () => {
        const r = await call(client, "list_dashboard_widgets", { pageId });
        expect(r.error, r.text).toBe(false);
        return r.json();
      };
      const initial = await list();
      expect(initial.blocks).toEqual([
        expect.objectContaining({ kind: "chart", blockId: null, path: [0, 1], valid: true }),
        expect.objectContaining({ kind: "quoteOfDay", blockId: invalidId, config: null, valid: false }),
        expect.objectContaining({ kind: "calendarBlock", blockId: calendarId, valid: true }),
      ]);
      // Discovery neither assigns an ID to the legacy chart nor changes any saved widget.
      expect(await content()).toEqual(initialContent);
      const blockId = randomUUID();
      const adopt = { pageId, blockId, expectedRevision: initial.revision, legacyPath: [0, 1], config: { kind: "chart", chartType: "line" } };
      const adopted = await call(client, "update_dashboard_widget", adopt);
      expect(adopted.error, adopted.text).toBe(false);
      expect(adopted.json()).toMatchObject({ blockId, path: [0, 1], config: { kind: "chart", chartType: "line", measure: "count", viewId: local.views[0].id } });
      const updated = await content();
      expect(updated[0].content[0]).toEqual(initialContent[0].content[0]);
      expect(updated[0].content[1].attrs).toMatchObject({ futureSetting: "preserve", blockId, kind: "line" });
      expect(updated.slice(1)).toEqual(initialContent.slice(1));
      expect((await call(client, "update_dashboard_widget", adopt)).error).toBe(true);
      const revision = (await list()).revision;
      const reject = async (name: string, args: Record<string, unknown>) => expect((await call(client, name, args)).error).toBe(true);
      await reject("update_dashboard_widget", { pageId, blockId: hidden, expectedRevision: revision, config: { kind: "calendarBlock", sources: [{ databaseId: local.id, propertyId: null, color: "blue" }] } });
      await reject("update_dashboard_widget", { pageId, blockId: duplicate, expectedRevision: revision, config: { kind: "databaseRows", limit: 10 } });
      await reject("create_dashboard_widget", { pageId, blockId: randomUUID(), expectedRevision: revision, config: { kind: "databaseRows", databaseId: remote.id } });
      await reject("create_dashboard_widget", { pageId, blockId: randomUUID(), expectedRevision: revision, config: { kind: "calendarBlock", sources: [{ databaseId: remote.id, propertyId: null, color: "red" }] } });
      await reject("create_dashboard_widget", { pageId: remotePageId, blockId: randomUUID(), expectedRevision: revision, config: { kind: "databaseRows", databaseId: local.id } });
      const repaired = await call(client, "update_dashboard_widget", { pageId, blockId: invalidId, expectedRevision: revision, config: { kind: "quoteOfDay", viewId: null } });
      expect(repaired.error, repaired.text).toBe(false);
      expect(repaired.json().config.viewId).toBe(null);
      const calendar = await call(client, "update_dashboard_widget", { pageId, blockId: calendarId, expectedRevision: (await list()).revision, config: { kind: "calendarBlock", sources: [{ databaseId: local.id, propertyId: dateId, color: "green" }] } });
      expect(calendar.error, calendar.text).toBe(false);
      const currentContent = await content();
      expect(currentContent[5].attrs.id).toBe(initialContent[5].attrs.id);
      expect(currentContent[5].attrs.sources).toEqual([{ ...source, color: "green" }]);
      const readBearer = await token([personal], true);
      const refused = await app.inject({ method: "PATCH", url: endpoint, headers: { authorization: "Bearer " + readBearer }, payload: { blockId, expectedRevision: (await list()).revision, config: { kind: "chart", chartType: "bar" } } });
      expect(refused.statusCode).toBe(403);
      expect((await call(client, "list_dashboard_widgets", { pageId: remotePageId })).error).toBe(true);
    } finally { await client.close(); }
  });

  it("changes a widget's kind within its family and deletes page blocks with a restorable page version", async () => {
    const bearer = await token([personal], false);
    const readBearer = await token([personal], true);
    const client = await connect(bearer);
    const read = await connect(readBearer);
    try {
      const invoke = async (name: string, args: Record<string, unknown>) => {
        const result = await call(client, name, args);
        expect(result.error, result.text).toBe(false);
        return result.json();
      };
      const source = await invoke("create_database", { spaceId: personal, title: "Synthetic items", columns: [{ name: "Amount", type: "number" }, { name: "Status", type: "select", options: ["Open", "Done"] }, { name: "Checked", type: "checkbox" }, { name: "Day", type: "date" }] });
      const col = (name: string) => source.columns.find((c: { name: string }) => c.name === name).id as string;
      const page = await invoke("create_page", { spaceId: personal, title: "Synthetic board", markdown: "# Top\n\nIntro" });
      const list = () => invoke("list_dashboard_widgets", { pageId: page.id });
      const make = async (config: Record<string, unknown>) => {
        const blockId = randomUUID();
        await invoke("create_dashboard_widget", { pageId: page.id, blockId, expectedRevision: (await list()).revision, config });
        return blockId;
      };
      const change = async (blockId: string, config: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
        call(client, "update_dashboard_widget", { pageId: page.id, blockId, expectedRevision: (await list()).revision, config, ...extra });
      const find = async (blockId: string) => (await list()).blocks.find((b: { blockId: string }) => b.blockId === blockId);

      // A chart becomes a value block: the source, the period and the running total carry over, the chart's own
      // settings are listed and need confirmation.
      const chart = await make({ kind: "chart", databaseId: source.id, groupBy: col("Status"), measure: col("Amount"), chartTitle: "Synthetic", period: "week" });
      const before = await find(chart);
      const refused = await change(chart, { kind: "metric" });
      expect(refused.error).toBe(true);
      expect(refused.text).toContain("groupBy");
      expect(refused.text).toContain("confirmDrop");
      expect(await find(chart)).toEqual(before);
      // Nothing becomes a stat tile, which the value block replaces.
      expect((await change(chart, { kind: "stat" }, { confirmDrop: true })).text).toContain("retired");
      expect(await find(chart)).toEqual(before);
      const changed = await invoke("update_dashboard_widget", { pageId: page.id, blockId: chart, expectedRevision: (await list()).revision, config: { kind: "metric", fn: "sum", property: col("Amount") }, confirmDrop: true });
      expect(changed).toMatchObject({ blockId: chart, path: before.path, kind: "metric", config: { databaseId: source.id, viewId: null, fn: "sum", property: col("Amount"), label: "", period: "week", cumulative: false } });
      expect(changed.kindChange).toMatchObject({ from: "chart", to: "metric", carried: ["databaseId", "viewId", "period", "cumulative"] });
      expect(changed.kindChange.dropped.sort()).toEqual(["chartTitle", "groupBy", "measure"]);
      // Made anew, a chart follows the rules of a created one: a running total needs a sum.
      const asChart = await change(chart, { kind: "chart", measure: col("Amount"), fn: "average", cumulative: true }, { confirmDrop: true });
      expect(asChart.text).toContain("running total");
      expect((await find(chart)).kind).toBe("metric");
      expect((await list()).blocks.map((b: { blockId: string }) => b.blockId)).toEqual([chart]);
      expect((await call(client, "read_page", { pageId: page.id })).text).toContain("Intro");

      // A value block's title goes with it to a progress bar and back; nothing else is set, so nothing needs confirming.
      const tile = await make({ kind: "metric", databaseId: source.id, label: "Total" });
      const asBar = await invoke("update_dashboard_widget", { pageId: page.id, blockId: tile, expectedRevision: (await list()).revision, config: { kind: "progressBar", checkbox: col("Checked") } });
      expect(asBar.config).toMatchObject({ kind: "progressBar", databaseId: source.id, checkbox: col("Checked"), label: "Total" });
      expect(asBar.kindChange).toEqual({ from: "metric", to: "progressBar", carried: ["databaseId", "viewId", "label"], dropped: [] });
      // Back to a value block, the bar's checkbox has no place: listed, then accepted.
      expect((await change(tile, { kind: "metric" })).text).toContain("checkbox");
      const backToTile = await invoke("update_dashboard_widget", { pageId: page.id, blockId: tile, expectedRevision: (await list()).revision, config: { kind: "metric" }, confirmDrop: true });
      expect(backToTile.config).toMatchObject({ kind: "metric", fn: "count_all", property: null, label: "Total" });
      expect(backToTile.kindChange.dropped).toEqual(["checkbox"]);

      // A stored stat tile (from an earlier version) becomes the value block that replaces it, as the editor turns it
      // into one: same calculation, property, divisor, format and title, nothing to confirm.
      const stored = randomUUID();
      const statAttrs = { blockId: stored, databaseId: source.id, viewId: null, calc: "sum", propertyId: col("Amount"), ratio: { calc: "count_all", propertyId: null }, label: "Per item", format: "number" };
      const held = readContent(app.collab, app.db, page.id);
      expect((await boris.put(`/api/pages/${page.id}/content`, { content: { ...held, content: [...(held.content ?? []), { type: "stat", attrs: statAttrs }] } })).statusCode).toBe(200);
      expect(await find(stored)).toMatchObject({ kind: "stat", valid: true });
      const asValue = await invoke("update_dashboard_widget", { pageId: page.id, blockId: stored, expectedRevision: (await list()).revision, config: { kind: "metric" } });
      expect(asValue.config).toMatchObject({ kind: "metric", mode: "aggregate", databaseId: source.id, viewId: null, fn: "sum", property: col("Amount"), ratio: { calc: "count_all", propertyId: null }, format: "number", label: "Per item" });
      expect(asValue.kindChange).toEqual({ from: "stat", to: "metric", carried: ["databaseId", "viewId", "label", "ratio", "format", "calc", "propertyId"], dropped: [] });
      expect((await change(stored, { kind: "stat" })).text).toContain("retired");

      // The other family keeps its sources and stays in place.
      const calendar = await make({ kind: "calendarBlock", sources: [{ databaseId: source.id, propertyId: null, color: "red" }] });
      const upcoming = await invoke("update_dashboard_widget", { pageId: page.id, blockId: calendar, expectedRevision: (await list()).revision, config: { kind: "upcomingEvents", days: 30 } });
      expect(upcoming.config).toMatchObject({ kind: "upcomingEvents", days: 30, sources: [{ databaseId: source.id, propertyId: null, color: "red" }] });
      expect(upcoming.kindChange).toEqual({ from: "calendarBlock", to: "upcomingEvents", carried: ["sources"], dropped: [] });
      // Its 30 days are not a calendar's setting; a quote reads another kind of source.
      for (const bad of [{ kind: "calendarBlock" }, { kind: "quoteOfDay" }]) expect((await change(calendar, bad)).error).toBe(true);
      expect((await change(tile, { kind: "upcomingEvents" })).error).toBe(true);
      expect((await change(tile, { kind: "progressBar" }, { legacyPath: [0] })).error).toBe(true);
      expect((await change(tile, { kind: "stat" })).error).toBe(true);
      expect((await call(client, "update_dashboard_widget", { pageId: page.id, blockId: tile, expectedRevision: "stale", config: { kind: "progressBar", checkbox: col("Checked") } })).error).toBe(true);

      // A calendar somebody subscribed to: its private iCal links end with it, which is said before anything changes.
      const subscribed = await make({ kind: "calendarBlock", sources: [{ databaseId: source.id, propertyId: null, color: "blue" }] });
      const blocksOf = async (pageId: string) => (await boris.get(`/api/pages/${pageId}/content`)).json().content.content as { type: string; attrs?: Record<string, unknown>; content?: unknown[] }[];
      const feedId = (await blocksOf(page.id)).find((n) => n.attrs?.blockId === subscribed)!.attrs!.id as string;
      const feed = await boris.post(`/api/calendar-feeds/${page.id}/${feedId}`, {});
      expect(feed.statusCode, feed.body).toBe(200);
      const feedPath = new URL(feed.json().feed.url).pathname;
      expect((await app.inject({ method: "GET", url: feedPath })).statusCode).toBe(200);
      const kept = await change(subscribed, { kind: "upcomingEvents" });
      expect(kept.error).toBe(true);
      expect(kept.text).toContain("icalLinks");
      expect((await app.inject({ method: "GET", url: feedPath })).statusCode).toBe(200);
      const ended = await invoke("update_dashboard_widget", { pageId: page.id, blockId: subscribed, expectedRevision: (await list()).revision, config: { kind: "upcomingEvents" }, confirmDrop: true });
      expect(ended.kindChange.dropped).toEqual(["icalLinks"]);
      expect((await app.inject({ method: "GET", url: feedPath })).statusCode).toBe(404);

      // Deletion: confirmed, at the current revision, one block; and the page comes back from its history.
      const target = { pageId: page.id, blockId: tile, expectedRevision: (await list()).revision };
      expect((await call(client, "delete_page_block", { pageId: page.id, expectedRevision: target.expectedRevision, confirm: true })).error).toBe(true);
      expect((await call(client, "delete_page_block", { ...target, confirm: true, path: [0] })).error).toBe(true);
      expect((await call(client, "delete_page_block", { ...target, confirm: false })).error).toBe(true);
      expect((await call(client, "delete_page_block", { ...target, confirm: true, expectedRevision: "stale" })).error).toBe(true);
      expect((await call(client, "delete_page_block", { ...target, confirm: true, blockId: randomUUID() })).error).toBe(true);
      // A read-only token has neither the tool nor the request behind it.
      expect((await read.listTools()).tools.map((t) => t.name)).not.toContain("delete_page_block");
      const asReader = await app.inject({ method: "POST", url: `/api/pages/${page.id}/blocks/delete`, headers: { authorization: "Bearer " + readBearer }, payload: { ...target, pageId: undefined, confirm: true } });
      expect(asReader.statusCode).toBe(403);
      expect(asReader.json().error).toBe("token_read_only");
      expect(await find(tile)).toBeDefined();
      const deleted = await invoke("delete_page_block", { ...target, confirm: true });
      expect(deleted).toMatchObject({ deleted: true, blockId: tile, linkId: null, type: "metric" });
      expect(deleted.revision).toBe((await list()).revision);
      expect(await find(tile)).toBeUndefined();
      expect((await list()).blocks.map((b: { blockId: string }) => b.blockId).sort()).toEqual([chart, stored, calendar, subscribed].sort());
      expect((await call(client, "read_page", { pageId: page.id })).text).toContain("Intro");
      expect((await call(client, "delete_page_block", { ...target, confirm: true, expectedRevision: (await list()).revision })).error).toBe(true);
      // What the token did is in its activity, with the page.
      const activity = (await boris.get("/api/tokens/activity")).json().activity as { action: string; pageId: string | null }[];
      expect(activity.filter((a) => a.action === "content.replace").map((a) => a.pageId)).toEqual([page.id]);
      // The version written before the deletion is the page with the tile: restoring it brings the tile back.
      const versions = (await invoke("list_page_versions", { pageId: page.id })).versions as { id: string; agent: string | null }[];
      const previous = versions.filter((v) => v.agent !== null)[1]!;
      await invoke("restore_page_version", { pageId: page.id, versionId: previous.id });
      expect(await find(tile)).toMatchObject({ kind: "metric", config: { label: "Total" } });

      // The only block of a native column, and the only block of a page, leave an empty paragraph behind.
      const nested = await boris.createPage(personal, "Synthetic columns");
      const only = randomUUID();
      const columnId = randomUUID();
      await writeContent(app.collab, app.db, nested, { type: "doc", content: [{ type: "columns", attrs: { blockId: randomUUID() }, content: [
        { type: "column", attrs: { blockId: columnId }, content: [{ type: "databaseRows", attrs: { blockId: only, databaseId: source.id, viewId: null, limit: 5 } }] },
        { type: "column", attrs: { blockId: randomUUID() }, content: [{ type: "paragraph", content: [{ type: "text", text: "Beside" }] }] },
      ] }] }, null);
      const nestedWidgets = await invoke("list_dashboard_widgets", { pageId: nested });
      expect(nestedWidgets.blocks).toEqual([expect.objectContaining({ blockId: only, path: [0, 0, 0] })]);
      expect(await invoke("delete_page_block", { pageId: nested, blockId: only, expectedRevision: nestedWidgets.revision, confirm: true })).toMatchObject({ deleted: true, type: "databaseRows", path: [0, 0, 0] });
      const group = (await blocksOf(nested))[0]!.content as { attrs?: { blockId?: string }; content?: unknown[] }[];
      expect(group.find((c) => c.attrs?.blockId === columnId)!.content).toEqual([{ type: "paragraph" }]);
      expect(JSON.stringify(group)).toContain("Beside");
      const single = await boris.createPage(personal, "Synthetic single");
      await writeContent(app.collab, app.db, single, { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Only line" }] }] }, null);
      await invoke("delete_page_block", { pageId: single, confirm: true, expectedRevision: (await invoke("list_dashboard_layout", { pageId: single })).revision, path: [0] });
      expect(await blocksOf(single)).toEqual([{ type: "paragraph" }]);

      // Any other block of the root or a column: text by path, a linked database block by linkId; a column alone or a group with content never.
      const mixed = await boris.createPage(personal, "Synthetic mixed");
      await writeContent(app.collab, app.db, mixed, { type: "doc", content: [
        { type: "paragraph", content: [{ type: "text", text: "First line" }] },
        { type: "paragraph", content: [{ type: "text", text: "Second line" }] },
      ] }, null);
      const rev = async () => (await invoke("list_dashboard_layout", { pageId: mixed })).revision as string;
      const linked = await invoke("create_linked_database_view", { pageId: mixed, databaseId: source.id, linkId: "mixed-link", name: "All" });
      expect(linked.path).toEqual([2]);
      const groupId = randomUUID(), columns = [randomUUID(), randomUUID()];
      await invoke("create_dashboard_column_group", { pageId: mixed, blockId: groupId, columnIds: columns, expectedRevision: await rev(), placement: { index: 3, expectedRevision: await rev() } });
      const del = (extra: Record<string, unknown>) => call(client, "delete_page_block", { pageId: mixed, confirm: true, ...extra });
      expect((await del({ expectedRevision: await rev(), blockId: columns[0] })).error).toBe(true);
      expect((await del({ expectedRevision: await rev(), path: [5] })).error).toBe(true);
      // A piece of text inside a paragraph is not a block of the page.
      expect((await del({ expectedRevision: await rev(), path: [0, 0] })).error).toBe(true);
      expect((await del({ expectedRevision: await rev(), path: [0], blockId: groupId })).error).toBe(true);
      expect((await del({ expectedRevision: "stale", path: [0] })).error).toBe(true);
      expect(await invoke("delete_page_block", { pageId: mixed, confirm: true, expectedRevision: await rev(), path: [1] })).toMatchObject({ deleted: true, type: "paragraph", blockId: null, path: [1] });
      expect((await call(client, "read_page", { pageId: mixed })).text).toContain("First line");
      expect((await call(client, "read_page", { pageId: mixed })).text).not.toContain("Second line");
      expect(await invoke("delete_page_block", { pageId: mixed, confirm: true, expectedRevision: await rev(), linkId: "mixed-link" })).toMatchObject({ deleted: true, type: "databaseBlock", linkId: "mixed-link" });
      expect((await invoke("list_linked_database_views", { pageId: mixed })).blocks).toHaveLength(0);
      const filled = await invoke("create_dashboard_widget", { pageId: mixed, blockId: randomUUID(), expectedRevision: await rev(), config: { kind: "databaseRows", databaseId: source.id }, placement: { parentColumnId: columns[0], index: 0, expectedRevision: await rev() } });
      expect((await del({ expectedRevision: await rev(), blockId: groupId })).error).toBe(true);
      await invoke("delete_page_block", { pageId: mixed, confirm: true, expectedRevision: await rev(), blockId: filled.blockId });
      expect(await invoke("delete_page_block", { pageId: mixed, confirm: true, expectedRevision: await rev(), blockId: groupId })).toMatchObject({ deleted: true, type: "columns" });
      expect((await invoke("list_dashboard_layout", { pageId: mixed })).blocks.some((b: { kind: string }) => b.kind === "columns")).toBe(false);

      // The block of a database that lives in the page is that database itself: never deleted here.
      const inline = await boris.createPage(personal, "Synthetic inline");
      await writeContent(app.collab, app.db, inline, { type: "doc", content: [{ type: "databaseBlock", attrs: { pageId: source.id } }, { type: "paragraph", content: [{ type: "text", text: "Below" }] }] }, null);
      const inlineRevision = (await invoke("list_dashboard_layout", { pageId: inline })).revision as string;
      const ownBlock = await call(client, "delete_page_block", { pageId: inline, confirm: true, expectedRevision: inlineRevision, path: [0] });
      expect(ownBlock.error).toBe(true);
      expect(ownBlock.text).toContain("trash_page");
      expect((await blocksOf(inline))[0]).toMatchObject({ type: "databaseBlock", attrs: { pageId: source.id } });

      // A locked page keeps its blocks, and a page outside the token's spaces is not found.
      await boris.patch(`/api/pages/${mixed}`, { locked: true });
      expect((await del({ expectedRevision: await rev(), path: [0] })).error).toBe(true);
      const elsewhere = await boris.createPage(team, "Synthetic elsewhere");
      await writeContent(app.collab, app.db, elsewhere, { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Kept" }] }] }, null);
      const outside = await app.inject({ method: "POST", url: `/api/pages/${elsewhere}/blocks/delete`, headers: { authorization: "Bearer " + bearer }, payload: { confirm: true, expectedRevision: "x", path: [0] } });
      expect(outside.statusCode).toBe(404);
      // A database is not a page with blocks, and its own block in a page is not deleted here.
      expect((await app.inject({ method: "POST", url: `/api/pages/${source.id}/blocks/delete`, headers: { authorization: "Bearer " + bearer }, payload: { confirm: true, expectedRevision: "x", path: [0] } })).statusCode).toBe(404);
    } finally {
      await client.close();
      await read.close();
    }
  });

  it("guards widget insertion and competing partial writes at the exact current revision", async () => {
    const db = (await boris.post("/api/databases", { workspaceId: personal, title: "Synthetic source" })).json().database;
    const pageId = await boris.createPage(personal, "Synthetic guarded dashboard");
    const endpoint = "/api/pages/" + pageId + "/dashboard-widgets";
    const list = async () => (await boris.get(endpoint)).json();
    const initial = await list();
    const blockId = randomUUID();
    const args = { blockId, expectedRevision: initial.revision, config: { kind: "databaseRows", databaseId: db.id, limit: 5 } };
    const [one, two] = await Promise.all([boris.post(endpoint, args), boris.post(endpoint, args)]);
    expect(one.statusCode, one.body).toBe(200);
    expect(two.statusCode, two.body).toBe(200);
    expect(one.json()).toEqual(two.json());
    const revision = (await list()).revision;
    const secondId = randomUUID();
    expect((await boris.post(endpoint, { ...args, blockId: secondId, expectedRevision: revision, placement: { beforeBlockId: blockId } })).statusCode).toBe(200);
    expect((await list()).blocks.map((b: { blockId: string }) => b.blockId)).toEqual([secondId, blockId]);
    expect((await boris.post(endpoint, { ...args, config: { ...args.config, limit: 10 } })).statusCode).toBe(409);
    expect((await boris.post(endpoint, { ...args, blockId: randomUUID() })).statusCode).toBe(409);
    const latest = (await list()).revision;
    const update = { blockId, expectedRevision: latest };
    const results = await Promise.all([
      boris.patch(endpoint, { ...update, config: { kind: "databaseRows", limit: 10 } }),
      boris.patch(endpoint, { ...update, config: { kind: "databaseRows", limit: 20 } }),
    ]);
    expect(results.map(r => r.statusCode).sort()).toEqual([200, 409]);
    expect((await list()).blocks[0].config.limit).toBe(5);
    expect((await list()).blocks[1].config.limit).toBe(results.find(r => r.statusCode === 200)!.json().config.limit);
  });

  it("creates independent native linked blocks and tabs without replacing content", async () => {
    const client = await connect(await token([personal], false));
    const invoke = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const db = await invoke("create_database", { spaceId: personal, title: "Publications", columns: [{ name: "Published", type: "date" }, { name: "Score", type: "number" }, { name: "Category", type: "text" }] });
    const date = db.columns.find((p: { name: string }) => p.name === "Published").id;
    const score = db.columns.find((p: { name: string }) => p.name === "Score").id;
    const category = db.columns.find((p: { name: string }) => p.name === "Category").id;
    const title = db.columns.find((p: { type: string }) => p.type === "title").name;
    await invoke("add_database_row", { databaseId: db.id, values: { [title]: "First publication", Published: { start: "2026-11-20" }, Score: 4, Category: "A" } });
    const page = await invoke("create_page", { spaceId: personal, title: "Dashboard", markdown: "Editorial introduction.\n\nEditorial conclusion." });
    const source = await invoke("list_database_views", { databaseId: db.id });
    const common = { pageId: page.id, databaseId: db.id };
    const initial = await invoke("list_linked_database_views", { pageId: page.id });
    const tableArgs = { ...common, linkId: "table-block", name: "Latest", type: "table", placement: { index: 1, expectedRevision: initial.revision }, config: { sorts: [{ propertyId: date, direction: "desc" }], columns: [{ propertyId: score, hidden: true }] } };
    const table = await invoke("create_linked_database_view", tableArgs);
    expect((await invoke("create_linked_database_view", tableArgs)).views[0].id).toBe(table.views[0].id);
    const calendar = await invoke("create_linked_database_view", { ...common, linkId: "calendar-block", name: "Calendar", type: "calendar", config: { dateProperty: date } });
    for (const type of ["board", "list", "gallery", "timeline"]) {
      const args = { ...common, linkId: "table-block", requestId: "tab-" + type, name: type, type, config: type === "board" ? { groupBy: category } : type === "timeline" ? { dateProperty: date } : {} };
      const added = await invoke("add_linked_database_view", args);
      expect((await invoke("add_linked_database_view", args)).id).toBe(added.id);
    }
    await invoke("update_linked_database_view", { ...common, linkId: "table-block", viewId: table.views[0].id, config: { filters: [{ propertyId: score, operator: "gt", value: 2 }] } });
    const discovered = await invoke("list_linked_database_views", { pageId: page.id });
    expect(discovered.blocks).toHaveLength(2);
    expect(discovered.blocks[0].views.map((v: { type: string }) => v.type)).toEqual(["table", "board", "list", "gallery", "timeline"]);
    expect(discovered.blocks[0].views[0].config).toMatchObject({ sorts: tableArgs.config.sorts, columns: tableArgs.config.columns, filters: [{ propertyId: score, operator: "gt", value: 2 }] });
    expect(discovered.blocks[1].views[0]).toEqual(calendar.views[0]);
    expect(await invoke("list_database_views", { databaseId: db.id })).toEqual(source);
    expect((await invoke("query_database", { databaseId: db.id })).total).toBe(1);
    const content = (await boris.get("/api/pages/" + page.id + "/content")).json().content.content;
    expect(content[0].content[0].text).toBe("Editorial introduction.");
    expect(content[1].attrs.linkId).toBe("table-block");
    expect(content[2].content[0].text).toBe("Editorial conclusion.");
    expect((await call(client, "update_linked_database_view", { ...common, linkId: "calendar-block", viewId: table.views[0].id, name: "Wrong" })).error).toBe(true);
    expect((await call(client, "create_linked_database_view", { ...common, linkId: "invalid", type: "calendar", config: { dateProperty: score } })).error).toBe(true);
    expect((await call(client, "create_linked_database_view", { ...common, linkId: "stale", placement: tableArgs.placement })).error).toBe(true);
    expect((await invoke("list_linked_database_views", { pageId: page.id })).blocks).toHaveLength(2);
    const read = await connect(await token([personal], true));
    expect((await call(read, "list_linked_database_views", { pageId: page.id })).json().blocks).toHaveLength(2);
    expect((await read.listTools()).tools.map(t => t.name)).not.toContain("create_linked_database_view");
    await boris.patch("/api/pages/" + page.id, { locked: true });
    expect((await call(client, "update_linked_database_view", { ...common, linkId: "calendar-block", viewId: calendar.views[0].id, name: "Locked" })).error).toBe(true);
    await read.close();
    await client.close();
  });

  it("discovers nested native linked blocks without initializing views or leaking out-of-scope sources", async () => {
    const local = (await boris.post("/api/databases", { workspaceId: personal, title: "Local publications" })).json().database;
    const remote = (await boris.post("/api/databases", { workspaceId: team, title: "Other publications" })).json().database;
    const pageId = await boris.createPage(personal, "Dashboard");
    const remotePageId = await boris.createPage(team, "Other dashboard");
    await writeContent(app.collab, app.db, pageId, { type: "doc", content: [
      { type: "callout", content: [{ type: "databaseBlock", attrs: { pageId: local.id, linked: true, linkId: "nested" } }] },
      { type: "databaseBlock", attrs: { pageId: remote.id, linked: true, linkId: "outside" } },
      { type: "databaseBlock", attrs: { linked: true, linkId: "unconfigured" } },
    ] }, null);
    const bearer = await token([personal], true);
    const client = await connect(bearer);
    const before = app.db.$client.prepare("SELECT count(*) AS n FROM database_views").get();
    const listed = await call(client, "list_linked_database_views", { pageId });
    expect(listed.error).toBe(false);
    expect(listed.json().blocks).toEqual([expect.objectContaining({ databaseId: local.id, linkId: "nested", path: [0, 0], initialized: false, views: [], canEditViews: false })]);
    expect(app.db.$client.prepare("SELECT count(*) AS n FROM database_views").get()).toEqual(before);
    expect((await call(client, "list_linked_database_views", { pageId: remotePageId })).error).toBe(true);
    const refused = await app.inject({ method: "POST", url: "/api/pages/" + pageId + "/linked-database-views", headers: { authorization: "Bearer " + bearer }, payload: { databaseId: local.id, linkId: "no-write" } });
    expect(refused.statusCode).toBe(403);
    const write = await connect(await token([personal], false));
    for (const args of [
      { pageId, databaseId: remote.id, linkId: "inaccessible" },
      { pageId: remotePageId, databaseId: local.id, linkId: "inaccessible" },
      { pageId, databaseId: local.id, linkId: "unconfigured" },
    ]) expect((await call(write, "create_linked_database_view", args)).error).toBe(true);
    expect((await call(write, "add_linked_database_view", { pageId, databaseId: local.id, linkId: "missing", requestId: "tab", name: "Missing", type: "table" })).error).toBe(true);
    const initialized = await call(write, "add_linked_database_view", { pageId, databaseId: local.id, linkId: "nested", requestId: "tab", name: "Local list", type: "list" });
    expect(initialized.error, initialized.text).toBe(false);
    expect((await call(client, "list_linked_database_views", { pageId })).json().blocks[0].views).toEqual([initialized.json()]);
    await client.close();
    await write.close();
  });

  it("honors native host/source role combinations with scoped MCP credentials", async () => {
    const member = await inviteUser(app, boris, { name: "Synthetic member", email: "member@example.org", password: "synthetic-password" });
    const memberId = await member.id();
    expect((await boris.put("/api/workspaces/" + team + "/members", { userId: memberId, role: "viewer" })).statusCode).toBe(200);
    const db = (await boris.post("/api/databases", { workspaceId: team, title: "Shared publications" })).json().database;
    const pageId = await boris.createPage(team, "Dashboard");
    const bearer = (await member.post("/api/tokens", { name: "Synthetic agent", workspaceIds: [team], readOnly: false, expiresInDays: null })).json().token;
    const client = await connect(bearer);
    const common = { pageId, databaseId: db.id, linkId: "shared-block" };
    const widgetId = randomUUID();
    const widgetConfig = { kind: "databaseRows", databaseId: db.id, limit: 5 };
    const listWidgets = async () => {
      const result = await call(client, "list_dashboard_widgets", { pageId });
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    expect((await listWidgets()).canEdit).toBe(false);
    expect((await call(client, "create_dashboard_widget", { pageId, blockId: widgetId, expectedRevision: (await listWidgets()).revision, config: widgetConfig })).error).toBe(true);
    expect((await call(client, "create_linked_database_view", common)).error).toBe(true);
    expect((await boris.put("/api/pages/" + pageId + "/shares", { userId: memberId, role: "editor" })).statusCode).toBe(200);
    const widget = await call(client, "create_dashboard_widget", { pageId, blockId: widgetId, expectedRevision: (await listWidgets()).revision, config: widgetConfig });
    expect(widget.error, widget.text).toBe(false);
    expect(widget.json().blockId).toBe(widgetId);
    const patchWidget = async () => call(client, "update_dashboard_widget", { pageId, blockId: widgetId, expectedRevision: (await listWidgets()).revision, config: { kind: "databaseRows", limit: 10 } });
    const created = await call(client, "create_linked_database_view", { ...common, name: "Shared table", type: "table" });
    expect(created.error, created.text).toBe(false);
    const viewId = created.json().views[0].id;
    const edit = { ...common, viewId, name: "Shared table renamed" };
    expect((await boris.patch("/api/pages/" + db.id, { locked: true })).statusCode).toBe(200);
    expect((await call(client, "update_linked_database_view", edit)).error).toBe(false);
    expect((await patchWidget()).error).toBe(false);
    expect((await call(client, "update_database_view", { databaseId: db.id, viewId: db.views[0].id, name: "Forbidden" })).error).toBe(true);
    expect((await boris.put("/api/pages/" + pageId + "/shares", { userId: memberId, role: "viewer" })).statusCode).toBe(200);
    expect((await call(client, "update_linked_database_view", edit)).error).toBe(true);
    expect((await boris.put("/api/pages/" + db.id + "/shares", { userId: memberId, role: "editor" })).statusCode).toBe(200);
    expect((await call(client, "update_linked_database_view", { ...edit, name: "Source editor" })).error).toBe(false);
    expect((await call(client, "create_linked_database_view", { ...common, linkId: "host-viewer" })).error).toBe(true);
    expect((await listWidgets()).blocks).toHaveLength(1);
    expect((await patchWidget()).error).toBe(true);
    expect((await boris.patch("/api/pages/" + pageId, { locked: true })).statusCode).toBe(200);
    expect((await call(client, "update_linked_database_view", edit)).error).toBe(true);
    await boris.delete("/api/workspaces/" + team + "/members/" + memberId);
    await boris.delete("/api/pages/" + db.id + "/shares/" + memberId);
    await boris.delete("/api/pages/" + pageId + "/shares/" + memberId);
    expect((await call(client, "list_linked_database_views", { pageId })).error).toBe(true);
    expect((await call(client, "list_dashboard_widgets", { pageId })).error).toBe(true);
    await client.close();
  });

  it("requires guarded nested recovery of a persisted initial view without its block", async () => {
    const db = (await boris.post("/api/databases", { workspaceId: personal, title: "Synthetic recovery source" })).json().database;
    const pageId = await boris.createPage(personal, "Synthetic recovery layout");
    const endpoint = "/api/pages/" + pageId + "/linked-database-views";
    const layout = "/api/pages/" + pageId + "/dashboard-layout";
    const groupId = randomUUID(), columnIds = [randomUUID(), randomUUID()];
    const initial = (await boris.get(layout)).json();
    expect((await boris.post(layout, { blockId: groupId, columnIds, expectedRevision: initial.revision })).statusCode).toBe(200);
    const revision = (await boris.get(layout)).json().revision;
    const args = { databaseId: db.id, linkId: "nested-recovery", name: "Synthetic first", type: "table", placement: { parentColumnId: columnIds[0], index: 1, expectedRevision: revision } };
    const made = await boris.post(endpoint, args);
    expect(made.statusCode, made.body).toBe(200);
    const saved = made.json().views[0].id;
    // Simulate the documented distinct interrupted-store state with the same physical layout and local view.
    await writeContent(app.collab, app.db, pageId, { type: "doc", content: [
      { type: "columns", attrs: { blockId: groupId }, content: columnIds.map(blockId => ({ type: "column", attrs: { blockId }, content: [{ type: "paragraph" }] })) },
      { type: "paragraph", content: [{ type: "text", text: "Synthetic concurrent change" }] },
    ] }, null);
    const current = (await boris.get(layout)).json().revision;
    // The existing revision is a canonical content hash, not a monotonic counter.
    expect(current).not.toBe(revision);
    const recovery = { ...args, recoverPending: true, placement: { ...args.placement, expectedRevision: current } };
    expect((await boris.post(endpoint, recovery)).statusCode).toBe(409);
    app.db.$client.prepare("UPDATE database_views SET orphaned_at = NULL WHERE id = ?").run(saved);
    expect((await boris.post(endpoint, { ...args, placement: recovery.placement })).statusCode).toBe(409);
    expect((await boris.post(endpoint, { ...recovery, placement: { ...recovery.placement, expectedRevision: revision } })).statusCode).toBe(409);
    const repaired = await boris.post(endpoint, recovery);
    expect(repaired.statusCode, repaired.body).toBe(200);
    expect(repaired.json().views[0].id).toBe(saved);
    expect(repaired.json().path).toEqual([0, 0, 1]);
    expect((await boris.get(endpoint)).json().blocks).toHaveLength(1);
  });

  it("deduplicates concurrent creation, anchors insertion and fails closed on removed or pending blocks", async () => {
    const db = (await boris.post("/api/databases", { workspaceId: personal, title: "Publications" })).json().database;
    const pageId = await boris.createPage(personal, "Dashboard");
    const endpoint = "/api/pages/" + pageId + "/linked-database-views";
    const args = { databaseId: db.id, linkId: "stable-first", name: "First", type: "table" };
    const [one, two] = await Promise.all([boris.post(endpoint, args), boris.post(endpoint, args)]);
    expect(one.statusCode, one.body).toBe(200);
    expect(two.statusCode, two.body).toBe(200);
    expect(one.json()).toEqual(two.json());
    const created = one.json();
    const second = await boris.post(endpoint, { databaseId: db.id, linkId: "stable-second", name: "Second", placement: { beforeBlockId: created.blockId } });
    expect(second.statusCode, second.body).toBe(200);
    expect((await boris.get(endpoint)).json().blocks.map((b: { linkId: string }) => b.linkId)).toEqual(["stable-second", "stable-first"]);
    expect((await boris.post(endpoint, { ...args, name: "Different" })).statusCode).toBe(409);
    const saved = created.views[0].id;
    // Simulate removal, then the distinct persisted-first-view/absent-block state of an interrupted insert.
    await writeContent(app.collab, app.db, pageId, { type: "doc", content: [{ type: "paragraph" }] }, null);
    const revision = (await boris.get(endpoint)).json().revision;
    const recovery = { ...args, recoverPending: true, placement: { index: 0, expectedRevision: revision } };
    expect((await boris.post(endpoint, recovery)).statusCode).toBe(409);
    app.db.$client.prepare("UPDATE database_views SET orphaned_at = NULL WHERE id = ?").run(saved);
    expect((await boris.post(endpoint, args)).statusCode).toBe(409);
    const repaired = await boris.post(endpoint, recovery);
    expect(repaired.statusCode, repaired.body).toBe(200);
    expect(repaired.json().views[0].id).toBe(saved);
    expect((await boris.get(endpoint)).json().blocks).toHaveLength(1);
    expect((await boris.post(endpoint, recovery)).json().views[0].id).toBe(saved);
  });

  it("rejects invalid view and chart references and preserves token boundaries", async () => {
    const local = (await boris.post("/api/databases", { workspaceId: personal, title: "Local" })).json().database;
    const remote = (await boris.post("/api/databases", { workspaceId: team, title: "Remote" })).json().database;
    const page = await boris.createPage(personal, "Dashboard");
    const client = await connect(await token([personal], false));
    const viewId = local.views[0].id;
    expect((await call(client, "list_database_views", { databaseId: remote.id })).error).toBe(true);
    expect((await call(client, "create_database_view", { databaseId: remote.id, name: "Outside", type: "table" })).error).toBe(true);
    expect((await call(client, "update_database_view", { databaseId: local.id, viewId, config: { filters: [{ propertyId: "unknown", operator: "eq", value: 1 }] } })).error).toBe(true);
    expect((await call(client, "append_database_chart", { pageId: page, databaseId: remote.id })).error).toBe(true);
    expect((await call(client, "append_database_chart", { pageId: page, databaseId: local.id, measure: "unknown" })).error).toBe(true);
    const read = await connect(await token([personal], true));
    expect((await read.listTools()).tools.map(t => t.name)).not.toContain("append_database_chart");
    expect((await call(read, "list_database_views", { databaseId: local.id })).error).toBe(false);
    expect((await call(client, "list_database_charts", { pageId: page })).json()).toEqual([]);
  });

  it("configures chart empty values, relation grouping, Others, stored stat tiles and group header calculations", async () => {
    const client = await connect(await token([personal], false));
    const invoke = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const refused = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error).toBe(true);
      return result.text;
    };
    const projects = await invoke("create_database", { spaceId: personal, title: "Synthetic projects", columns: [] });
    const tasks = await invoke("create_database", { spaceId: personal, title: "Synthetic tasks", columns: [{ name: "Hours", type: "number" }, { name: "Status", type: "select", options: ["Open", "Done"] }] });
    const id = (d: { columns: { name: string; id: string }[] }, name: string) => d.columns.find(p => p.name === name)!.id;
    const project = await invoke("create_database_property", { databaseId: tasks.id, name: "Project", type: "relation", config: { databaseId: projects.id } });
    const share = await invoke("create_database_property", { databaseId: tasks.id, name: "Share", type: "formula", config: { expression: 'if(prop("Hours") > 0, prop("Hours") / 10, "")' } });
    const page = await invoke("create_page", { spaceId: personal, title: "Synthetic hub", markdown: "Intro." });
    const list = () => invoke("list_dashboard_widgets", { pageId: page.id });

    // Defaults keep existing charts as they were, and legacy charts read back with them.
    const legacy = await invoke("append_database_chart", { pageId: page.id, databaseId: tasks.id, measure: id(tasks, "Hours") });
    expect(legacy).toMatchObject({ emptyValues: "unavailable", others: true, othersMaxGroups: 12, othersLabel: "" });
    const chart = { kind: "chart", databaseId: tasks.id, viewId: null, groupBy: project.id, measure: share.id, emptyValues: "group", others: false, othersMaxGroups: 6, othersLabel: "Rest" };
    const chartId = randomUUID();
    expect(await invoke("create_dashboard_widget", { pageId: page.id, blockId: chartId, expectedRevision: (await list()).revision, config: chart })).toMatchObject({ config: chart });
    expect(await invoke("update_dashboard_widget", { pageId: page.id, blockId: chartId, expectedRevision: (await list()).revision, config: { kind: "chart", emptyValues: "exclude", others: true } }))
      .toMatchObject({ config: { ...chart, emptyValues: "exclude", others: true } });
    expect(await invoke("list_database_charts", { pageId: page.id })).toContainEqual(expect.objectContaining({ blockId: legacy.blockId, groupBy: null, emptyValues: "unavailable" }));
    await refused("update_dashboard_widget", { pageId: page.id, blockId: chartId, expectedRevision: (await list()).revision, config: { kind: "chart", othersMaxGroups: 1 } });
    await refused("update_dashboard_widget", { pageId: page.id, blockId: chartId, expectedRevision: (await list()).revision, config: { kind: "chart", emptyValues: "zero" } });

    // Stat tiles are retired, replaced by the value block: none can be created, but a page that holds one keeps it.
    const stat = { kind: "stat", databaseId: tasks.id, viewId: null, calc: "sum", propertyId: id(tasks, "Hours"), ratio: { calc: "count_all", propertyId: null }, label: "Hours per task", format: "number" };
    const statId = randomUUID();
    const { kind: _kind, ...statAttrs } = stat;
    // Brought back as an import or a restored version would: content sent as the editor's JSON.
    const before = readContent(app.collab, app.db, page.id);
    expect((await boris.put(`/api/pages/${page.id}/content`, { content: { ...before, content: [...(before.content ?? []), { type: "stat", attrs: { blockId: statId, ...statAttrs } }] } })).statusCode).toBe(200);
    expect((await list()).blocks.find((b: { blockId: string }) => b.blockId === statId)).toMatchObject({ kind: "stat", valid: true, config: stat });
    expect(await invoke("update_dashboard_widget", { pageId: page.id, blockId: statId, expectedRevision: (await list()).revision, config: { kind: "stat", ratio: null, format: "auto" } }))
      .toMatchObject({ config: { ...stat, ratio: null, format: "auto" } });
    const revision = (await list()).revision;
    expect(await refused("update_dashboard_widget", { pageId: page.id, blockId: statId, expectedRevision: revision, config: { kind: "stat", propertyId: null } })).toContain("count_all");
    expect(await refused("update_dashboard_widget", { pageId: page.id, blockId: statId, expectedRevision: revision, config: { kind: "stat", propertyId: id(tasks, "Status") } })).toContain("does not apply");
    await refused("update_dashboard_widget", { pageId: page.id, blockId: statId, expectedRevision: revision, config: { kind: "stat", calc: "latest" } });
    for (const config of [{ kind: "stat", databaseId: tasks.id }, stat]) {
      await refused("create_dashboard_widget", { pageId: page.id, blockId: randomUUID(), expectedRevision: revision, config });
    }
    expect((await list()).blocks.map((b: { kind: string }) => b.kind)).toEqual(["chart", "chart", "stat"]);
    // The page's history keeps the tile too: a version from before a rewrite brings it back.
    await boris.put(`/api/pages/${page.id}/content`, { content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Rewritten." }] }] } });
    expect((await list()).blocks).toEqual([]);
    const versions = (await boris.get(`/api/pages/${page.id}/history`)).json().versions as { id: string }[];
    let withTile: string | undefined;
    for (const v of versions) {
      const content = (await boris.get(`/api/pages/${page.id}/history/${v.id}`)).json().content as { content?: { type: string; attrs?: { blockId?: string } }[] };
      if (content.content?.some(n => n.type === "stat" && n.attrs?.blockId === statId)) { withTile = v.id; break; }
    }
    expect(withTile).toBeDefined();
    expect((await boris.post(`/api/pages/${page.id}/history/${withTile}/restore`)).statusCode).toBe(200);
    expect((await list()).blocks.find((b: { blockId: string }) => b.blockId === statId)).toMatchObject({ kind: "stat", valid: true, config: { calc: "sum", label: "Hours per task" } });

    // Group header calculations are a view setting, read back with the view.
    const view = await invoke("create_database_view", { databaseId: tasks.id, name: "By status", type: "table", config: { groupBy: id(tasks, "Status"), calculations: { [id(tasks, "Hours")]: "sum" }, groupHeaderCalcs: true } });
    expect(view.config).toMatchObject({ groupHeaderCalcs: true });
    expect((await invoke("update_database_view", { databaseId: tasks.id, viewId: view.id, config: { groupHeaderCalcs: false } })).config.groupHeaderCalcs).toBe(false);
  });

  it("reads and writes conditional formatting rules on views", async () => {
    const client = await connect(await token([personal], false));
    const invoke = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const refused = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error).toBe(true);
      return result.text;
    };
    const tasks = await invoke("create_database", { spaceId: personal, title: "Synthetic scores", columns: [{ name: "Score", type: "number" }, { name: "Due", type: "date" }, { name: "Note", type: "text" }] });
    const id = (name: string) => tasks.columns.find((p: { name: string }) => p.name === name)!.id;
    const rules = [
      { id: "low", condition: { propertyId: id("Score"), operator: "lt", value: 40 }, target: "row", style: { background: "red", badge: { icon: "alert", label: "Low" } } },
      { id: "late", condition: { mode: "and", children: [{ propertyId: id("Due"), operator: "before", value: "today" }, { propertyId: id("Note"), operator: "is_empty" }] }, target: { cell: id("Due") }, style: { text: "orange" } },
    ];
    const view = await invoke("create_database_view", { databaseId: tasks.id, name: "Scores", type: "table", config: { formatRules: rules } });
    expect(view.config.formatRules).toEqual(rules);
    const listed = await invoke("list_database_views", { databaseId: tasks.id });
    expect(listed.find((v: { id: string }) => v.id === view.id).config.formatRules).toEqual(rules);
    expect((await invoke("get_database", { databaseId: tasks.id })).views.find((v: { id: string }) => v.id === view.id).formatRules).toEqual(rules);

    // Unknown properties, incomplete conditions, exact relation conditions and empty styles are refused.
    const update = (formatRules: unknown) => refused("update_database_view", { databaseId: tasks.id, viewId: view.id, config: { formatRules } });
    expect(await update([{ ...rules[0], target: { cell: "missing" } }])).toContain("unknown property");
    await update([{ ...rules[0], condition: { propertyId: id("Score"), operator: "lt" } }]);
    await update([{ ...rules[0], condition: { propertyId: id("Score"), operator: "contains_id", value: "x" } }]);
    await update([{ ...rules[0], style: {} }]);
    await update([rules[0], rules[0]]);

    // A rule naming a deleted property is kept, flagged and no longer applied.
    await invoke("delete_database_property", { databaseId: tasks.id, propertyId: id("Note"), confirm: true });
    const after = (await invoke("list_database_views", { databaseId: tasks.id })).find((v: { id: string }) => v.id === view.id).config.formatRules;
    expect(after.map((r: { invalid?: boolean }) => r.invalid ?? false)).toEqual([false, true]);
    expect((await invoke("update_database_view", { databaseId: tasks.id, viewId: view.id, config: { formatRules: [rules[0]] } })).config.formatRules).toEqual([rules[0]]);

    // Linked views take and return the same rules.
    const page = await invoke("create_page", { spaceId: personal, title: "Synthetic linked scores", markdown: "Intro." });
    await invoke("create_linked_database_view", { pageId: page.id, databaseId: tasks.id, linkId: "scores", name: "Linked", type: "table", config: { formatRules: [rules[0]] } });
    const linked = await invoke("list_linked_database_views", { pageId: page.id });
    expect(linked.blocks[0].views[0].config.formatRules).toEqual([rules[0]]);
  });

  it("stores option ids when view filters and format rules name options by label", async () => {
    const client = await connect(await token([personal], false));
    const invoke = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const db = await invoke("create_database", { spaceId: personal, title: "Synthetic option labels", columns: [{ name: "Stage", type: "select", options: ["Open", "Done"] }, { name: "Tags", type: "multi_select", options: ["Alpha", "Beta"] }] });
    const schema = await invoke("get_database_schema", { databaseId: db.id });
    const col = (name: string) => schema.properties.find((p: { name: string }) => p.name === name)!;
    const optionId = (name: string, label: string) => col(name).config.options.find((o: { name: string }) => o.name === label).id;
    const done = optionId("Stage", "Done");
    const beta = optionId("Tags", "Beta");
    const rules = [
      { id: "done", condition: { propertyId: col("Stage").id, operator: "is", value: "done" }, target: "row", style: { background: "green" } },
      { id: "beta", condition: { mode: "or", children: [{ propertyId: col("Tags").id, operator: "contains", value: "BETA" }] }, target: "row", style: { text: "blue" } },
    ];
    const view = await invoke("create_database_view", { databaseId: db.id, name: "Labelled", type: "table", config: {
      filterGroup: { mode: "and", children: [{ propertyId: col("Stage").id, operator: "is_not", value: "Open" }] },
      formatRules: rules,
    } });
    expect(view.config.filterGroup.children[0].value).toBe(optionId("Stage", "Open"));
    expect(view.config.formatRules[0].condition.value).toBe(done);
    expect(view.config.formatRules[1].condition.children[0].value).toBe(beta);
    // Ids still work, and a name that matches no option is stored as written (it never matches).
    const flat = await invoke("update_database_view", { databaseId: db.id, viewId: view.id, config: { filters: [{ propertyId: col("Stage").id, operator: "is", value: "Done" }] } });
    expect(flat.config.filters[0].value).toBe(done);
    const again = await invoke("update_database_view", { databaseId: db.id, viewId: view.id, config: { filters: [{ propertyId: col("Stage").id, operator: "is", value: done }, { propertyId: col("Tags").id, operator: "contains", value: "Missing" }] } });
    expect(again.config.filters.map((f: { value: string }) => f.value)).toEqual([done, "Missing"]);
  });

  it("sets and reads a page's font, refusing one the server does not have", async () => {
    const client = await connect(await token([personal], false));
    try {
      const pageId = await boris.createPage(personal, "Fonts");
      const head = async () => JSON.parse((await call(client, "read_page", { pageId })).text.split("\n\n")[0]!) as { font?: string };
      expect(await head()).not.toHaveProperty("font");
      expect((await call(client, "update_page", { pageId, font: "serif" })).error).toBe(false);
      expect((await head()).font).toBe("serif");
      // Other changes leave the font alone; null goes back to the server's default.
      await call(client, "update_page", { pageId, title: "Fonts 2" });
      expect((await head()).font).toBe("serif");
      await call(client, "update_page", { pageId, font: null });
      expect(await head()).not.toHaveProperty("font");
      // A font administrators added is taken by its id; an id nobody added is refused with the list.
      const added = (await boris.post("/api/admin/fonts/local", { name: "Calibri" })).json().id as string;
      const unknown = await call(client, "update_page", { pageId, font: "font-0123456789abcdef" });
      expect(unknown.error).toBe(true);
      expect(unknown.text).toContain(`Available: sans, serif, mono, ${added} (Calibri)`);
      expect((await call(client, "update_page", { pageId, font: added })).error).toBe(false);
      expect((await head()).font).toBe(added);
      expect((await call(client, "update_page", { pageId, font: "Comic Sans" })).error).toBe(true);
      // The same check holds on the request behind the tool, for the app too.
      const direct = await boris.patch(`/api/pages/${pageId}`, { font: "font-0123456789abcdef" });
      expect(direct.statusCode).toBe(400);
      expect(direct.json().error).toBe("bad_font");
      expect((await boris.get(`/api/pages/${pageId}`)).json().page.font).toBe(added);
    } finally {
      await client.close();
    }
  });

  it("opens daily notes and lists them, making no journal when reading or out of the token's reach", async () => {
    const outsideBearer = await token([team], false);
    const writerBearer = await token([personal], false);
    const reader = await connect(await token([personal], true));
    const writer = await connect(writerBearer);
    const outside = await connect(outsideBearer);
    try {
      const topPages = async () =>
        ((await boris.get(`/api/workspaces/${personal}/pages`)).json().pages as { id: string; kind: string; parentId: string | null }[]).filter((p) => p.kind === "page" && p.parentId === null).map((p) => p.id);
      const december = { from: "2026-12-01", to: "2026-12-31" };
      // Reading makes nothing, with a read-only token or one that may write: no journal yet, and none after.
      expect((await call(reader, "list_daily_notes", december)).json()).toMatchObject({ journalPageId: null, days: [], before: null, after: null });
      expect((await call(writer, "list_daily_notes", december)).json()).toMatchObject({ journalPageId: null, days: [], before: null, after: null });
      expect(await topPages()).toEqual([]);
      // A token that does not reach the personal space is refused, and makes nothing there either.
      expect((await call(outside, "open_daily_note", { date: "2026-12-12" })).error).toBe(true);
      expect((await call(outside, "list_daily_notes", december)).error).toBe(true);
      expect(await topPages()).toEqual([]);

      const opened = (await call(writer, "open_daily_note", { date: "2026-12-11" })).json();
      expect(opened).toMatchObject({ date: "2026-12-11", created: true });
      expect((await call(writer, "open_daily_note", { date: "2026-12-11" })).json()).toMatchObject({ pageId: opened.pageId, created: false });
      expect((await call(writer, "append_to_page", { pageId: opened.pageId, markdown: "Met the team." })).error).toBe(false);
      const listed = (await call(reader, "list_daily_notes", december)).json();
      expect(listed.days).toEqual([expect.objectContaining({ date: "2026-12-11", pageId: opened.pageId })]);
      expect(await topPages()).toEqual([listed.journalPageId]);
      expect((await call(reader, "read_page", { pageId: opened.pageId })).text).toContain("Met the team.");
      expect((await call(writer, "list_daily_notes", { from: "2026-12-12", to: "2026-12-31" })).json()).toMatchObject({ days: [], before: { date: "2026-12-11" }, after: null });
      // A day that does not exist, a range the wrong way round or longer than a year.
      expect((await call(writer, "open_daily_note", { date: "2026-02-31" })).error).toBe(true);
      expect((await call(writer, "list_daily_notes", { from: "2026-12-31", to: "2026-12-01" })).error).toBe(true);
      expect((await call(writer, "list_daily_notes", { from: "2025-01-01", to: "2026-12-01" })).error).toBe(true);

      // The journal that exists stays the journal, whatever a token outside the personal space asks.
      expect((await call(outside, "open_daily_note", { date: "2026-12-12" })).error).toBe(true);
      const refused = await app.inject({ method: "GET", url: "/api/journal?from=2026-12-01&to=2026-12-31", headers: { authorization: "Bearer " + outsideBearer } });
      expect(refused.statusCode).toBe(404);
      expect(await topPages()).toEqual([listed.journalPageId]);
      expect((await boris.get("/api/journal?from=2026-12-01&to=2026-12-31")).json()).toMatchObject({ pageId: listed.journalPageId, days: [{ date: "2026-12-11", pageId: opened.pageId }] });
      // The note made is in the tokens' activity once: opening it again made nothing.
      const activity = (await boris.get("/api/tokens/activity")).json().activity as { action: string; pageId: string | null }[];
      expect(activity.filter((a) => a.action === "page.create").map((a) => a.pageId)).toEqual([opened.pageId]);

      // Moved to another space, it is still the journal: a token that doesn't reach that space is refused, and no
      // second journal is made in the personal space.
      expect((await boris.post(`/api/pages/${listed.journalPageId}/move`, { parentId: null, workspaceId: team })).statusCode).toBe(200);
      expect((await call(writer, "open_daily_note", { date: "2026-12-13" })).error).toBe(true);
      expect((await call(writer, "list_daily_notes", december)).error).toBe(true);
      const hidden = await app.inject({ method: "GET", url: "/api/journal?from=2026-12-01&to=2026-12-31", headers: { authorization: "Bearer " + writerBearer } });
      expect(hidden.statusCode).toBe(404);
      expect(hidden.json().error).not.toBe("no_journal");
      expect(await topPages()).toEqual([]);
      expect((await boris.get("/api/journal?from=2026-12-01&to=2026-12-31")).json()).toMatchObject({ pageId: listed.journalPageId, days: [{ date: "2026-12-11", pageId: opened.pageId }] });
      // One that reaches it finds it there.
      expect((await call(outside, "list_daily_notes", december)).json()).toMatchObject({ journalPageId: listed.journalPageId, days: [{ date: "2026-12-11" }] });
    } finally {
      await reader.close();
      await writer.close();
      await outside.close();
    }
  });

  it("lists templates and starts pages from them, filling only empty pages", async () => {
    const writerBearer = await token([personal], false);
    const writer = await connect(writerBearer);
    const reader = await connect(await token([personal], true));
    const outside = await connect(await token([team], false));
    try {
      const mine = await boris.createPage(personal, "Synthetic template");
      const theirs = await boris.createPage(team, "Synthetic team template");
      for (const id of [mine, theirs]) expect((await boris.patch(`/api/pages/${id}`, { template: true })).statusCode).toBe(200);
      const listed = (await call(writer, "list_templates")).json() as { galleryEnabled: boolean; templates: { id: string; source: string }[] };
      expect(listed.galleryEnabled).toBe(true);
      const ready = listed.templates.find((t) => t.source === "builtin")!.id;
      expect(ready).toMatch(/^builtin:/);
      // Template pages of the token's spaces only.
      expect(listed.templates.filter((t) => t.source === "space").map((t) => t.id)).toEqual([mine]);

      const made = (await call(writer, "use_template", { templateId: ready, spaceId: personal })).json();
      expect(made).toMatchObject({ created: true });
      expect((await boris.get(`/api/pages/${made.pageId}`)).json().page).toMatchObject({ workspaceId: personal, parentId: null });
      const blank = await boris.createPage(personal, "Blank");
      const filled = await call(writer, "use_template", { templateId: mine, pageId: blank });
      expect(filled.error, filled.text).toBe(false);
      expect(filled.json()).toEqual({ pageId: blank, created: false, url: `http://localhost:3000/page/${blank}`, automations: { added: 0, paused: 0, left: 0 } });

      // A page with content is refused, text or not: nothing is overwritten.
      const written = await boris.createPage(personal, "Written");
      await writeContent(app.collab, app.db, written, { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Kept" }] }] }, null);
      const board = await boris.createPage(personal, "Board");
      await writeContent(app.collab, app.db, board, { type: "doc", content: [{ type: "paragraph" }, { type: "horizontalRule" }] }, null);
      for (const pageId of [written, board]) expect((await call(writer, "use_template", { templateId: ready, pageId })).error).toBe(true);
      // The requests behind the tool refuse it too, so asking them directly overwrites nothing either.
      for (const [url, payload] of [["/api/gallery/use", { id: ready, pageId: written }], [`/api/pages/${written}/apply-template`, { templateId: mine }]] as const) {
        const direct = await app.inject({ method: "POST", url, payload, headers: { authorization: "Bearer " + writerBearer } });
        expect(direct.statusCode, url).toBe(409);
        expect(direct.json().error).toBe("page_not_empty");
      }
      expect((await boris.get(`/api/pages/${written}/content`)).json().markdown).toContain("Kept");
      // Neither or both targets, a template page as the target, a template of a space out of reach.
      expect((await call(writer, "use_template", { templateId: ready })).error).toBe(true);
      expect((await call(writer, "use_template", { templateId: ready, pageId: blank, spaceId: personal })).error).toBe(true);
      expect((await call(writer, "use_template", { templateId: ready, pageId: mine })).error).toBe(true);
      expect((await call(writer, "use_template", { templateId: theirs, spaceId: personal })).error).toBe(true);
      // Outside the token's spaces, and with a read-only token, nothing is made.
      expect((await call(outside, "use_template", { templateId: ready, spaceId: personal })).error).toBe(true);
      expect((await reader.listTools()).tools.map((t) => t.name)).not.toContain("use_template");
      expect((await call(reader, "list_templates")).error).toBe(false);
      // What was started from a template is in the tokens' activity, with its page.
      const activity = (await boris.get("/api/tokens/activity")).json().activity as { action: string; pageId: string | null }[];
      expect(activity.filter((a) => a.action === "page.template").map((a) => a.pageId).sort()).toEqual([made.pageId, blank].sort());
    } finally {
      await writer.close();
      await reader.close();
      await outside.close();
    }
  });

  it("sets the conditions and the time zone of an automation, keeping them on a change that leaves them out", async () => {
    const client = await connect(await token([personal], false));
    const invoke = async (name: string, args: Record<string, unknown>) => {
      const result = await call(client, name, args);
      expect(result.error, result.text).toBe(false);
      return result.json();
    };
    const tasks = await invoke("create_database", { spaceId: personal, title: "Synthetic tasks", columns: [{ name: "Note", type: "text" }, { name: "Due", type: "date" }] });
    const id = (name: string) => tasks.columns.find((c: { name: string }) => c.name === name)!.id;
    const conditions = [{ type: "row", filter: { mode: "and", children: [{ propertyId: id("Note"), operator: "is_not_empty" }] } }];
    const trigger = { type: "date_reached", propertyId: id("Due"), offset: { n: 1, unit: "days" }, time: "08:00" };
    const steps = [{ type: "update_row", values: { [id("Note")]: "Due tomorrow" } }];
    const { automation } = await invoke("create_database_automation", { databaseId: tasks.id, trigger, steps, conditions, timeZone: "Europe/Paris" });
    expect(automation).toMatchObject({ trigger, conditions, timeZone: "Europe/Paris" });

    const target = { databaseId: tasks.id, automationId: automation.id };
    expect((await invoke("update_database_automation", { ...target, name: "Renamed" })).automation).toMatchObject({ name: "Renamed", trigger, conditions, timeZone: "Europe/Paris" });
    expect((await invoke("update_database_automation", { ...target, enabled: false })).automation).toMatchObject({ enabled: false, conditions, timeZone: "Europe/Paris" });
    expect((await invoke("update_database_automation", { ...target, conditions: [], timeZone: null })).automation).toMatchObject({ name: "Renamed", conditions: [], timeZone: null });

    // A time zone that doesn't exist, and a condition on a row where there is none, are refused as in the app, but
    // in English, as all that agents are told.
    const zone = await call(client, "update_database_automation", { ...target, timeZone: "Nowhere/City" });
    expect([zone.error, zone.text]).toEqual([true, expect.stringContaining(tIn("en", "recurrence.badTimeZone"))]);
    const daily = { type: "schedule", frequency: "daily", timeZone: "Europe/Paris", startDate: "2030-01-01" };
    const scheduled = (more: object) => call(client, "create_database_automation", { databaseId: tasks.id, trigger: daily, steps: [{ type: "add_row", databaseId: tasks.id, values: {} }], ...more });
    const noRow = await scheduled({ conditions });
    expect([noRow.error, noRow.text]).toEqual([true, expect.stringContaining(tIn("fr", "automation.conditionNoRow"))]);
    expect((await scheduled({})).error).toBe(false);
    await client.close();
  });

  /** A database of the team with one automation of Boris that is off, and Alex in the team with the role given. */
  async function routineOfBoris(role: "viewer" | "editor", steps: (databaseId: string) => Promise<object[]> | object[]) {
    const alex = await inviteUser(app, boris, { name: "Alex", email: "alex@example.com", password: "alex-password" });
    expect((await boris.put("/api/workspaces/" + team + "/members", { userId: await alex.id(), role })).statusCode).toBe(200);
    const databaseId = (await boris.post("/api/databases", { workspaceId: team, parentId: null, title: "Appointments" })).json().database.id as string;
    const made = await boris.post(`/api/databases/${databaseId}/automations`, {
      name: "Remind",
      enabled: false,
      trigger: { type: "row_added" },
      steps: await steps(databaseId),
    });
    expect(made.statusCode, made.body).toBe(200);
    const bearer = async (readOnly: boolean) =>
      (await alex.post("/api/tokens", { name: "Agent", workspaceIds: [team], readOnly, expiresInDays: null })).json().token as string;
    return { databaseId, automationId: made.json().automation.id as string, bearer };
  }

  it("lists an automation to a viewer as the server shows it to them", async () => {
    const t = await routineOfBoris("viewer", async () => [
      { type: "notify", to: [{ kind: "users", userIds: [await boris.id()] }], title: "Private words", body: "More private words" },
      { type: "webhook", url: "https://example.org/private-hook" },
    ]);
    const client = await connect(await t.bearer(true));
    const listed = await call(client, "list_database_automations", { databaseId: t.databaseId });
    expect(listed.error, listed.text).toBe(false);
    const [automation] = listed.json().automations;
    expect(automation).toMatchObject({ id: t.automationId, name: "Remind", enabled: false });
    expect(automation.steps.map((s: { type: string }) => s.type)).toEqual(["notify", "webhook"]);
    for (const hidden of ["Private words", "private words", "private-hook", "userIds"]) expect(listed.text).not.toContain(hidden);
    await client.close();
  });

  it("says why a run failed to the person it ran as alone, also where others may change the automation", async () => {
    const MARKER = "The row \u201cSalary\u201d of a closed database";
    const t = await routineOfBoris("editor", (databaseId) => [{ type: "add_row", databaseId, values: {} }]);
    app.db.update(automations).set({ access: { edit: "editors", ask: false } }).run();
    app.db.insert(automationRuns).values({ id: "failed", automationId: t.automationId, status: "error", error: MARKER, durationMs: 5 }).run();
    const list = async (bearer: string) => {
      const client = await connect(bearer);
      const listed = await call(client, "list_database_automations", { databaseId: t.databaseId });
      await client.close();
      return listed;
    };
    const hers = await list(await t.bearer(false));
    expect(hers.text).not.toContain("Salary");
    // The steps are Alex's to read and to change, and that the run failed is told.
    expect(hers.json().automations[0]).toMatchObject({ steps: [{ type: "add_row", databaseId: t.databaseId }], latestRunFailed: true, runs: [{ status: "error", error: null, durationMs: 5 }] });
    expect((await list(await token([team], false))).json().automations[0].runs[0].error).toBe(MARKER);
  });

  it("creates an automation that only runs by hand", async () => {
    const client = await connect(await token([team], false));
    const databaseId = (await boris.post("/api/databases", { workspaceId: team, parentId: null, title: "Ideas" })).json().database.id as string;
    const made = await call(client, "create_database_automation", { databaseId, trigger: { type: "manual" }, steps: [{ type: "add_row", databaseId, values: {} }] });
    expect(made.error, made.text).toBe(false);
    expect(made.json().automation).toMatchObject({ trigger: { type: "manual" }, enabled: true });
    await client.close();
  });

  it("offers no tool that sets who may change an automation, and names the triggers an agent may write", async () => {
    const client = await connect(await token([team], false));
    const { tools } = await client.listTools();
    for (const tool of tools) expect(Object.keys(tool.inputSchema.properties ?? {}), tool.name).not.toContain("access");
    const create = tools.find((t) => t.name === "create_database_automation")!;
    for (const type of ["manual", "row_changed"]) expect(create.description).toContain(`\`${type}\``);
    // The steps an agent may write are still the first three.
    const written = JSON.stringify(create.inputSchema.properties!.steps);
    for (const type of ["notify", "webhook", "append_page"]) expect(written).not.toContain(`"${type}"`);

    // Sent anyway, it is refused, and nothing is made.
    const databaseId = (await boris.post("/api/databases", { workspaceId: team, parentId: null, title: "Ideas" })).json().database.id as string;
    const asked = { edit: "owner", ask: true };
    const automation = { databaseId, trigger: { type: "row_added" }, steps: [{ type: "add_row", databaseId, values: {} }] };
    expect(await call(client, "create_database_automation", { ...automation, access: asked })).toMatchObject({ error: true, text: expect.stringContaining("Unknown argument access") });
    expect((await call(client, "list_database_automations", { databaseId })).json().automations).toEqual([]);
    const made = await call(client, "create_database_automation", automation);
    expect(made.error, made.text).toBe(false);
    // As every new one, it is its owner's to change alone.
    expect(made.json().automation.access).toEqual({ edit: "owner", ask: false });
    await client.close();
  });

  it("refuses to turn on someone else's automation", async () => {
    // Steps a token may otherwise turn on, so that nothing but the owner is in the way.
    const t = await routineOfBoris("editor", (databaseId) => [{ type: "add_row", databaseId, values: {} }]);
    const bearer = await t.bearer(false);
    const client = await connect(bearer);
    const res = await call(client, "update_database_automation", { databaseId: t.databaseId, automationId: t.automationId, enabled: true });
    expect(res.error, res.text).toBe(true);
    const direct = await app.inject({ method: "POST", url: `/api/automations/${t.automationId}/enabled`, payload: { enabled: true }, headers: { authorization: "Bearer " + bearer } });
    expect([direct.statusCode, direct.json().error]).toEqual([409, "not_owner"]);
    await client.close();
  });

  it("reports API errors to the agent", async () => {
    const client = await connect(await token([personal], false));
    const res = await call(client, "read_page", { pageId: "nope" });
    expect(res.error).toBe(true);
    expect(res.text).toMatch(/introuvable|not found/i);
  });
});

describe("OAuth", () => {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const redirect = "https://claude.ai/api/mcp/auth_callback";

  const form = (body: Record<string, string>) =>
    app.inject({
      method: "POST",
      url: "/api/oauth/token",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: new URLSearchParams(body).toString(),
    });

  async function authorize(readOnly: boolean) {
    const reg = await app.inject({
      method: "POST",
      url: "/api/oauth/register",
      headers: { origin: "https://claude.ai" },
      payload: { client_name: "Claude", redirect_uris: [redirect] },
    });
    expect(reg.statusCode, reg.body).toBe(201);
    const clientId = reg.json().client_id as string;
    const info = await boris.get(`/api/oauth/clients/${clientId}?redirect_uri=${encodeURIComponent(redirect)}`);
    expect(info.json()).toEqual({ name: "Claude", redirectHost: "claude.ai", issuer: "http://localhost:3000" });
    const res = await boris.post("/api/oauth/authorize", {
      clientId,
      redirectUri: redirect,
      codeChallenge: challenge,
      state: "xyz",
      workspaceIds: [personal],
      readOnly,
    });
    expect(res.statusCode, res.body).toBe(200);
    const url = new URL(res.json().redirectUrl);
    expect(url.origin + url.pathname).toBe(redirect);
    expect(url.searchParams.get("state")).toBe("xyz");
    expect(url.searchParams.get("iss")).toBe("http://localhost:3000");
    return { clientId, code: url.searchParams.get("code")! };
  }

  it("publishes its metadata", async () => {
    const resource = (await app.inject("/.well-known/oauth-protected-resource/mcp")).json();
    expect(resource).toMatchObject({ resource: "http://localhost:3000/mcp", authorization_servers: ["http://localhost:3000"], scopes_supported: ["read", "write"] });
    const server = (await app.inject("/.well-known/oauth-authorization-server")).json();
    expect(server).toMatchObject({
      issuer: "http://localhost:3000",
      authorization_endpoint: "http://localhost:3000/oauth/authorize",
      token_endpoint: "http://localhost:3000/api/oauth/token",
      registration_endpoint: "http://localhost:3000/api/oauth/register",
      code_challenge_methods_supported: ["S256"],
      authorization_response_iss_parameter_supported: true,
      scopes_supported: ["read", "write", "offline_access"],
    });
  });

  it("lets an app on the person's own computer come back on another port, and nothing else", async () => {
    const register = async (uri: string) => (await app.inject({ method: "POST", url: "/api/oauth/register", payload: { client_name: "Agent", redirect_uris: [uri] } })).json().client_id as string;
    const known = async (clientId: string, uri: string) => (await boris.get(`/api/oauth/clients/${clientId}?redirect_uri=${encodeURIComponent(uri)}`)).statusCode === 200;
    const local = await register("http://localhost:51234/callback");
    for (const uri of ["http://localhost:51234/callback", "http://localhost:60000/callback", "http://localhost/callback"]) expect(await known(local, uri), uri).toBe(true);
    for (const uri of ["http://127.0.0.1:51234/callback", "http://localhost:60000/other", "http://localhost:60000/callback?to=x", "http://localhost:60000/callback#x", "https://localhost:60000/callback", "http://me@localhost:60000/callback", "http://localhost.example.org:60000/callback", "x"])
      expect(await known(local, uri), uri).toBe(false);
    expect(await known(await register("http://[::1]:1/cb"), "http://[::1]:2/cb")).toBe(true);
    const away = await register("https://example.org:8443/cb");
    expect(await known(away, "https://example.org:8443/cb")).toBe(true);
    for (const uri of ["https://example.org:9443/cb", "https://example.org/cb"]) expect(await known(away, uri), uri).toBe(false);

    // The code is for the address it was asked for with, port and all.
    const allow = async (redirectUri: string) => {
      const res = await boris.post("/api/oauth/authorize", { clientId: local, redirectUri, codeChallenge: challenge, workspaceIds: [personal], readOnly: true });
      expect(res.statusCode, res.body).toBe(200);
      const url = new URL(res.json().redirectUrl);
      expect(url.origin + url.pathname).toBe(redirectUri);
      return url.searchParams.get("code")!;
    };
    const exchange = (code: string, uri: string) => form({ grant_type: "authorization_code", code, redirect_uri: uri, client_id: local, code_verifier: verifier });
    expect((await exchange(await allow("http://localhost:60000/callback"), "http://localhost:51234/callback")).json().error).toBe("invalid_grant");
    expect((await exchange(await allow("http://localhost:60000/callback"), "http://localhost:60000/callback")).statusCode).toBe(200);
    expect((await boris.post("/api/oauth/authorize", { clientId: local, redirectUri: "http://localhost:60000/other", codeChallenge: challenge, workspaceIds: [personal], readOnly: true })).statusCode).toBe(404);
  });

  it("refuses redirect addresses that are not https or local", async () => {
    const res = await app.inject({ method: "POST", url: "/api/oauth/register", payload: { redirect_uris: ["http://evil.example.com/cb"] } });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe("invalid_redirect_uri");
  });

  it("exchanges a code (with PKCE) for tokens limited as the user chose, then renews them", async () => {
    const { clientId, code } = await authorize(true);
    expect(
      (await form({ grant_type: "authorization_code", code, redirect_uri: redirect, client_id: clientId, code_verifier: "x".repeat(43) })).json().error,
    ).toBe("invalid_grant");
    // The code was spent by the failed attempt.
    const again = await authorize(true);
    const res = await form({ grant_type: "authorization_code", code: again.code, redirect_uri: redirect, client_id: again.clientId, code_verifier: verifier });
    expect(res.statusCode, res.body).toBe(200);
    const tokens = res.json();
    expect(tokens).toMatchObject({ token_type: "Bearer", expires_in: 3600, scope: "read" });
    expect(
      (await form({ grant_type: "authorization_code", code: again.code, redirect_uri: redirect, client_id: again.clientId, code_verifier: verifier }))
        .statusCode,
    ).toBe(400);

    const client = await connect(tokens.access_token);
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).not.toContain("create_page");
    expect(names).toContain("list_linked_database_views");
    expect(names).not.toContain("create_linked_database_view");
    expect(names).toContain("list_dashboard_widgets");
    expect(names).not.toContain("create_dashboard_widget");
    expect(names).not.toContain("update_dashboard_widget");
    expect((await call(client, "list_spaces")).json()).toHaveLength(1);

    const listed = (await boris.get("/api/tokens")).json().tokens;
    expect(listed).toEqual([expect.objectContaining({ name: "Claude", app: true, readOnly: true, workspaceIds: [personal] })]);

    const renewed = (await form({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: again.clientId })).json();
    expect(renewed.access_token).not.toBe(tokens.access_token);
    expect((await app.inject({ url: "/api/auth/me", headers: { authorization: `Bearer ${tokens.access_token}` } })).statusCode).toBe(401);
    expect((await app.inject({ url: "/api/auth/me", headers: { authorization: `Bearer ${renewed.access_token}` } })).statusCode).toBe(200);
    expect((await form({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: again.clientId })).json().error).toBe("invalid_grant");

    // Revoking from "My account" disconnects the app.
    await boris.delete(`/api/tokens/${listed[0].id}`);
    expect((await form({ grant_type: "refresh_token", refresh_token: renewed.refresh_token, client_id: again.clientId })).statusCode).toBe(400);
  });

  describe("an app that isn't used", () => {
    const DAY = 86_400_000;
    const daysAgo = (days: number) => new Date(Date.now() - days * DAY);
    /** When the access token given (or renewed) at that time ran out. */
    const hourAfter = (at: Date) => new Date(at.getTime() + 3600_000);

    const exchange = (clientId: string, code: string) =>
      form({ grant_type: "authorization_code", code, redirect_uri: redirect, client_id: clientId, code_verifier: verifier });
    const renew = (clientId: string, refreshToken: string) => form({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId });
    const register = () => app.inject({ method: "POST", url: "/api/oauth/register", payload: { client_name: "Other app", redirect_uris: [redirect] } });
    const consentPage = (clientId: string) => boris.get(`/api/oauth/clients/${clientId}?redirect_uri=${encodeURIComponent(redirect)}`);

    async function connected() {
      const { clientId, code } = await authorize(true);
      const res = await exchange(clientId, code);
      expect(res.statusCode, res.body).toBe(200);
      return { clientId, refresh: res.json().refresh_token as string };
    }
    const setTimes = (clientId: string, times: { createdAt: Date; lastUsedAt: Date | null; expiresAt: Date }) =>
      expect(app.db.update(apiTokens).set(times).where(eq(apiTokens.clientId, clientId)).run().changes).toBe(1);
    /** As if the app had connected, asked something and renewed that many days ago, and nothing since. */
    const idle = (clientId: string, days: number) => {
      const at = daysAgo(days);
      setTimes(clientId, { createdAt: at, lastUsedAt: at, expiresAt: hourAfter(at) });
    };
    /** Connected long ago, then refused for having been idle; its registration is older still. */
    async function forgotten() {
      const { clientId, refresh } = await connected();
      app.db.update(oauthClients).set({ createdAt: daysAgo(100) }).where(eq(oauthClients.id, clientId)).run();
      idle(clientId, 91);
      expect((await renew(clientId, refresh)).json().error).toBe("invalid_grant");
      return clientId;
    }

    it("is forgotten once it hasn't used its access for 90 days", async () => {
      const { clientId, refresh } = await connected();
      idle(clientId, 89);
      const renewed = await renew(clientId, refresh);
      expect(renewed.statusCode, renewed.body).toBe(200);
      idle(clientId, 91);
      const late = await renew(clientId, renewed.json().refresh_token);
      expect(late.statusCode).toBe(400);
      expect(late.json().error).toBe("invalid_grant");
      expect((await boris.get("/api/tokens")).json().tokens).toEqual([]);
    });

    it("counts a request or a renewal as use", async () => {
      const { clientId, refresh } = await connected();
      // Connected long ago, and asked something yesterday.
      setTimes(clientId, { createdAt: daysAgo(200), lastUsedAt: daysAgo(1), expiresAt: hourAfter(daysAgo(200)) });
      const asked = await renew(clientId, refresh);
      expect(asked.statusCode, asked.body).toBe(200);
      // Connected long ago, and only renewed yesterday.
      setTimes(clientId, { createdAt: daysAgo(200), lastUsedAt: null, expiresAt: hourAfter(daysAgo(1)) });
      const again = await renew(clientId, asked.json().refresh_token);
      expect(again.statusCode, again.body).toBe(200);
    });

    it("can ask again with the client id it has, once forgotten", async () => {
      const clientId = await forgotten();
      // Any registration clears the old ones that have no connection.
      expect((await register()).statusCode).toBe(201);
      expect((await consentPage(clientId)).statusCode).toBe(200);
      const res = await boris.post("/api/oauth/authorize", {
        clientId,
        redirectUri: redirect,
        codeChallenge: challenge,
        state: "xyz",
        workspaceIds: [personal],
        readOnly: true,
      });
      expect(res.statusCode, res.body).toBe(200);
      const tokens = await exchange(clientId, new URL(res.json().redirectUrl).searchParams.get("code")!);
      expect(tokens.statusCode, tokens.body).toBe(200);
      expect(tokens.json()).toMatchObject({ token_type: "Bearer", scope: "read" });
    });

    it("loses its registration when it stays without a connection", async () => {
      const clientId = await forgotten();
      app.db.update(oauthClients).set({ createdAt: daysAgo(2) }).where(eq(oauthClients.id, clientId)).run();
      expect((await register()).statusCode).toBe(201);
      expect((await consentPage(clientId)).statusCode).toBe(404);
    });
  });

  it("is not reachable with a token", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/oauth/authorize",
      headers: { authorization: `Bearer ${await token([personal], false)}` },
      payload: {},
    });
    expect(res.statusCode).toBe(403);
  });
});
