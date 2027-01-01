import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { AgentActivity } from "@whispmind/shared";
import { Client, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let space: string;
let personal: string;
let base: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  personal = await boris.personalWorkspace();
  space = ok(await boris.post("/api/workspaces", { name: "Hotel" })).workspace.id;
  base = await app.listen({ port: 0, host: "127.0.0.1" });
});
afterEach(async () => {
  await app.close();
});

const ok = (res: { statusCode: number; body: string; json(): any }) => {
  if (res.statusCode >= 300) throw new Error(`${res.statusCode} ${res.body}`);
  return res.json();
};
const newToken = async () => ok(await boris.post("/api/tokens", { name: "Agent", workspaceIds: [personal, space], readOnly: false, expiresInDays: null })) as { token: string; apiToken: { id: string } };
const activity = async () => ok(await boris.get("/api/tokens/activity")).activity as AgentActivity[];
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
/** Sends a file to an address, as curl does: without the token. */
async function send(url: string, file: Buffer, name: string) {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(file)]), name);
  return fetch(url.replace("http://localhost:3000", base), { method: "POST", body: form });
}

it("holds a line for each change that a tool makes", async () => {
  ok(await boris.patch("/api/admin/plugins/map", { enabled: true }));
  const { token } = await newToken();
  const client = new McpClient({ name: "test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  const used = new Set<string>();
  const call = async (name: string, args: Record<string, unknown>) => {
    const res = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    const { text } = res.content[0]!;
    if (res.isError) throw new Error(`${name}: ${text}`);
    return JSON.parse(name === "read_page" ? text.slice(0, text.indexOf("\n\n")) : text) as any;
  };
  /** Calls a writing tool, which leaves one line at the top of the activity: about `page`, if that is told. */
  const change = async (name: string, args: Record<string, unknown>, page?: string) => {
    const before = (await activity()).length;
    const answer = await call(name, args);
    used.add(name);
    const now = await activity();
    expect(now.length, name).toBeGreaterThan(before);
    expect(now[0], name).toMatchObject({ agent: "Agent", ...(page ? { pageId: page } : {}) });
    return answer;
  };
  const revision = async (pageId: string) => (await call("read_page", { pageId })).contentRevision as string;

  // Pages.
  const { id: page } = await change("create_page", { spaceId: space, title: "Rules", markdown: "# Pool\n\nold" });
  await change("update_page", { pageId: page, title: "House rules" }, page);
  await change("append_to_page", { pageId: page, markdown: "more" }, page);
  await change("replace_page_section", { pageId: page, heading: "Pool", markdown: "new" }, page);
  await change("replace_page_content", { pageId: page, markdown: "Other" }, page);
  const { versions } = await call("list_page_versions", { pageId: page });
  await change("restore_page_version", { pageId: page, versionId: versions.at(-1).id }, page);
  const { id: copy } = await change("duplicate_page", { pageId: page });
  await change("move_page", { pageId: copy, parentId: page }, copy);
  await change("trash_page", { pageId: copy }, copy);
  await change("restore_from_trash", { pageId: copy }, copy);
  const { id: note } = await change("capture_to_inbox", { text: "Call the plumber" });
  expect((await activity())[0]).toMatchObject({ action: "page.create", pageId: note, pageTitle: "Call the plumber" });
  await change("open_daily_note", { date: "2027-01-04" });
  const { templates } = await call("list_templates", {});
  await change("use_template", { templateId: templates[0].id, spaceId: space });

  // A database, its columns, views and rows.
  const made = await change("create_database", { spaceId: space, title: "Tasks", columns: [{ name: "Kind", type: "select", options: ["A", "B"] }, { name: "Code", type: "text" }, { name: "Hours", type: "number" }, { name: "Where", type: "place" }] });
  const databaseId = made.id as string;
  const idOf = (name: string) => made.columns.find((c: { name: string }) => c.name === name).id as string;
  const { id: propertyId } = await change("create_database_property", { databaseId, name: "Note", type: "text" }, databaseId);
  await change("update_database_property", { databaseId, propertyId, name: "Notes" }, databaseId);
  await change("delete_database_property", { databaseId, propertyId }, databaseId);
  await change("reorder_database_properties", { databaseId, propertyIds: made.columns.map((c: { id: string }) => c.id).reverse() }, databaseId);
  const unique = await change("set_database_unique_constraints", { databaseId, constraints: [{ propertyIds: [idOf("Code")] }] }, databaseId);
  const { id: rowId } = await change("add_database_row", { databaseId, values: { Kind: "B", Code: "1", Hours: 2 } });
  await change("update_database_row", { databaseId, rowId, values: { Hours: 3 } }, rowId);
  const { id: second } = await change("duplicate_database_row", { databaseId, rowId });
  await change("move_database_row", { databaseId, rowId: second, afterRowId: null }, second);
  await change("upsert_database_rows", { databaseId, constraintId: (unique.uniqueConstraints ?? unique.constraints)[0].id, items: [{ values: { Code: "9" } }] });
  const { operationIds } = await call("issue_bulk_operation_ids", { databaseId, targets: [{ kind: "create" }, { kind: "update", rowId }] });
  await change("add_database_rows", { databaseId, items: [{ operationId: operationIds[0], values: { Code: "10" } }] });
  await change("update_database_rows", { databaseId, conflictPolicy: "unconditional_patch", items: [{ operationId: operationIds[1], rowId, values: { Hours: 4 } }] }, rowId);
  await change("merge_select_options", { databaseId, propertyId: idOf("Kind"), from: ["B"], into: "A" }, databaseId);
  await change("convert_database_property", { databaseId, propertyId: idOf("Hours"), type: "text" }, databaseId);
  await change("restore_database_property_snapshot", { databaseId, propertyId: idOf("Hours") }, databaseId);
  const { id: viewId } = await change("create_database_view", { databaseId, name: "Board", type: "board" }, databaseId);
  await change("update_database_view", { databaseId, viewId, name: "By kind" }, databaseId);
  await change("reorder_database_views", { databaseId, viewIds: (await call("list_database_views", { databaseId })).map((v: { id: string }) => v.id).reverse() }, databaseId);
  await change("delete_database_view", { databaseId, viewId }, databaseId);
  const { id: templateId } = await change("create_row_template", { databaseId, title: "Usual" });
  await change("set_default_row_template", { databaseId, templateId }, databaseId);

  // Automations: listed under the database they belong to.
  const { automation } = await change("create_database_automation", { databaseId, trigger: { type: "manual" }, steps: [{ type: "add_row", databaseId, values: {} }] }, databaseId);
  await change("update_database_automation", { databaseId, automationId: automation.id, name: "Every morning" }, databaseId);
  await change("update_database_automation", { databaseId, automationId: automation.id, enabled: false }, databaseId);
  await change("delete_database_automation", { databaseId, automationId: automation.id }, databaseId);

  // Blocks.
  await change("append_database_chart", { pageId: page, databaseId }, page);
  const columns = { blockId: randomUUID(), columnIds: [randomUUID(), randomUUID()] };
  await change("create_dashboard_column_group", { pageId: page, ...columns, expectedRevision: await revision(page) }, page);
  await change("resize_dashboard_column_group", { pageId: page, ...columns, keepRow: true, expectedRevision: await revision(page) }, page);
  const widget = randomUUID();
  await change("create_dashboard_widget", { pageId: page, blockId: widget, expectedRevision: await revision(page), config: { kind: "metric", databaseId } }, page);
  await change("update_dashboard_widget", { pageId: page, blockId: widget, expectedRevision: await revision(page), config: { kind: "metric", label: "Tasks" } }, page);
  const map = randomUUID();
  await change("create_map_block", { pageId: page, blockId: map, expectedRevision: await revision(page), databaseId }, page);
  await change("update_map_block", { pageId: page, blockId: map, expectedRevision: await revision(page), radius: 5 }, page);
  await change("delete_page_block", { pageId: page, blockId: map, expectedRevision: await revision(page), confirm: true }, page);
  const link = { pageId: page, databaseId, linkId: "tasks" };
  await change("create_linked_database_view", { ...link, name: "All" });
  const tab = await change("add_linked_database_view", { ...link, requestId: "open", name: "Open", type: "table" });
  await change("update_linked_database_view", { ...link, viewId: tab.view?.id ?? tab.viewId ?? tab.id, name: "Still open" });

  // Files.
  const { id: attachmentId } = await change("upload_attachment", { pageId: rowId, filename: "roof.png", mimeType: "image/png", data: png.toString("base64") }, rowId);
  await change("set_page_covers", { databaseId, items: [{ rowId, attachmentId, operationKey: "roof" }] }, rowId);
  await call("update_page", { pageId: rowId, cover: null });
  await change("delete_attachment", { pageId: rowId, attachmentId }, rowId);
  const { url } = await call("create_upload_url", { pageId: page, insertIntoPage: true });
  expect((await send(url, png, "pool.png")).status).toBe(200);
  expect((await activity())[0]).toMatchObject({ agent: "Agent", action: "file.upload", pageId: page });
  expect((await call("list_page_versions", { pageId: page })).versions[0]).toMatchObject({ agent: "Agent" });
  const { url: exportUrl } = await call("create_database_export", { databaseId });
  const zip = Buffer.from(await (await fetch(exportUrl.replace("http://localhost:3000", base))).arrayBuffer());
  const uploaded = await (await send((await call("create_upload_url", { pageId: page })).url, zip, "tasks.zip")).json() as { attachment: { id: string } };
  await change("import_database", { attachmentId: uploaded.attachment.id, spaceId: space });

  await change("set_database_structure", { databaseId, subItems: true }, databaseId);
  const { id: weekly } = await change("create_row_template", { databaseId, title: "Weekly" });
  await change("set_template_schedule", { templateId: weekly, rule: { frequency: "weekly", weekdays: ["monday"], timeZone: "Europe/Berlin" } }, weekly);

  // To-dos, reminders and comments.
  const { pageId: about } = await change("add_reminder", { text: "Call the plumber", at: "2099-01-15T09:00", timeZone: "Europe/Berlin" });
  expect((await activity())[0]).toMatchObject({ action: "reminder.add", pageId: about });
  await change("append_to_page", { pageId: page, markdown: "- [ ] Clean the pool" }, page);
  for (const { pageId, key, text } of (await call("list_todos", { dueTo: "2099-12-31" })).todos.concat((await call("list_todos", { pageId: page })).todos)) await change("check_todo", { today: "2027-01-04", todos: [{ pageId, key, text }] }, pageId);
  expect(new Set((await activity()).slice(0, 2).map((a) => a.action))).toEqual(new Set(["reminder.done", "task.check"]));
  const { threadId } = await change("add_comment", { pageId: page, text: "Done" }, page);
  await change("resolve_comment", { threadId }, page);

  // Every tool that writes was called, but for these: what they give is recorded once it is used (an address, an identity).
  const writing = (await client.listTools()).tools.filter((t) => !t.annotations!.readOnlyHint).map((t) => t.name);
  expect(writing.filter((name) => !used.has(name)).sort()).toEqual(["create_upload_url", "issue_bulk_operation_ids"]);
  await client.close();
}, 120_000);

describe("changes made with a token", () => {
  const asAgent = (token: string, method: "POST" | "PATCH" | "DELETE", url: string, payload?: object) => app.inject({ method, url, payload, headers: { authorization: `Bearer ${token}` } });

  it("are listed when they are to one's own comments", async () => {
    const { token } = await newToken();
    const page = await boris.createPage(space, "Rules");
    const thread = ok(await asAgent(token, "POST", `/api/pages/${page}/comments`, { body: "Is this right?" })).thread;
    const comment = `/api/comments/${thread.comments[0].id}`;
    ok(await asAgent(token, "PATCH", comment, { body: "Is this still right?" }));
    ok(await asAgent(token, "DELETE", comment));
    expect((await activity()).map((a) => [a.action, a.pageId])).toEqual([["comment.delete", page], ["comment.update", page], ["comment.add", page]]);
  });

  it("are all shown that are kept", async () => {
    const { token } = await newToken();
    const page = await boris.createPage(space, "Rules");
    for (let i = 0; i < 120; i++) ok(await asAgent(token, "PATCH", `/api/pages/${page}`, { title: `Rules ${i}` }));
    expect(await activity()).toHaveLength(120);
  });

  it("end with the token, also by an address it was given to send a file to", async () => {
    const { token, apiToken } = await newToken();
    const page = await boris.createPage(space, "Rules");
    const address = async () => ok(await asAgent(token, "POST", `/api/pages/${page}/upload-urls`, {})).url as string;
    const [first, second] = [await address(), await address()];
    expect((await send(first, png, "a.png")).status).toBe(200);
    ok(await boris.delete(`/api/tokens/${apiToken.id}`));
    expect((await send(second, png, "b.png")).status).toBe(404);
    // One asked for in the app isn't an agent's.
    const own = ok(await boris.post(`/api/pages/${page}/upload-urls`, {})).url as string;
    expect((await send(own, png, "c.png")).status).toBe(200);
    expect((await activity()).map((a) => a.action)).toEqual(["file.upload"]);
  });
});
