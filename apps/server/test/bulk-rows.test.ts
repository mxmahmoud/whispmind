import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { rowInput } from "@whispmind/shared";
import { digest } from "../src/bulk-row-receipts.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { buildApp } from "../src/app.js";
import { openDb } from "../src/db/index.js";
import { createDatabase, listProperties } from "../src/databases.js";
import { loadConfig } from "../src/config.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

const apps: FastifyInstance[] = [];
const clients: McpClient[] = [];
const dirs: string[] = [];
afterEach(async () => {
  for (const client of clients.splice(0)) await client.close();
  for (const app of apps.splice(0)) {
    await app.close();
    if (app.db.$client.open) app.db.$client.close();
  }
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

async function fixture() {
  const app = await makeApp();
  apps.push(app);
  const admin = await setupAdmin(app);
  const space = await admin.personalWorkspace();
  const database = (await admin.post("/api/databases", { workspaceId: space, title: "Synthetic bulk" })).json().database;
  const title = database.properties.find((p: { type: string }) => p.type === "title").id as string;
  const score = (await admin.post("/api/databases/" + database.id + "/properties", { name: "Score", type: "number" })).json().property.id as string;
  const issued = (await admin.post("/api/tokens", { name: "Synthetic bulk agent", workspaceIds: [space], readOnly: false, expiresInDays: null })).json();
  const base = await app.listen({ port: 0, host: "127.0.0.1" });
  const principal = await admin.id();
  // Native route authorization remains under test; mint fixture identities without charging the tested token.
  const issue = (rowId?: string, databaseId: string = database.id, userId: string = principal) =>
    app.bulkLifecycle!.issue({ userId, databaseId }, [rowId === undefined ? { kind: "create" } : { kind: "update", rowId }]).operationIds[0]!;
  const v2Item = (values: Record<string, unknown>, markdown?: string) => ({ operationId: issue(), values, ...(markdown === undefined ? {} : { markdown }) });
  return { app, admin, space, issue, item: v2Item, databaseId: database.id as string, title, score, bearer: issued.token as string, tokenId: issued.apiToken.id as string, base };
}
async function connect(base: string, bearer: string) {
  const client = new McpClient({ name: "synthetic-bulk", version: "1.0.0" });
  clients.push(client);
  await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { authorization: "Bearer " + bearer } } }));
  return client;
}
async function invoke(client: McpClient, name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args }) as { isError?: boolean; content: { text: string }[] };
  expect(result.isError ?? false, result.content[0]?.text).toBe(false);
  return JSON.parse(result.content[0]!.text);
}
const item = (values: Record<string, unknown>, markdown?: string) => ({ operationId: randomUUID(), values, ...(markdown === undefined ? {} : { markdown }) });

describe("bounded bulk row safety", () => {
  it("negotiates the opt-in v2 contract, issues a scoped identity and stops on an absent legacy UUID", async () => {
    const f = await fixture();
    const client = await connect(f.base, f.bearer);
    expect(await invoke(client, "list_databases", {})).toEqual(expect.any(Array));
    const discovery = await invoke(client, "list_databases", { includeBulkContract: true });
    expect(discovery.bulkContract).toEqual({ contractVersion: 2, admissionMode: "v2_only", legacyReplay: "retained_only", identityFormat: "server_issued_v2", maxItems: 100 });
    const issued = await invoke(client, "issue_bulk_operation_ids", { databaseId: f.databaseId, targets: [{ kind: "create" }] });
    const operationId = issued.operationIds[0] as string;
    expect(operationId).toMatch(/^v2\./);
    expect(f.app.db.$client.prepare("SELECT count(*) AS n FROM bulk_row_receipts").get()).toEqual({ n: 0 });
    const fresh = { operationId, values: { [f.score]: 7 } };
    const add = (items: { operationId: string; values: Record<string, unknown> }[]) => invoke(client, "add_database_rows", { databaseId: f.databaseId, items });
    const stopped = await add([item({ [f.score]: 1 }), fresh]);
    expect(stopped.results).toMatchObject([
      { status: "conflict", code: "legacy_admission_closed", retryable: false },
      { status: "not_attempted", code: "previous_identity_refused", retryable: false },
    ]);
    const result = (await add([fresh])).results[0];
    expect(result.status).toBe("committed");
    expect((await add([fresh])).results[0]).toMatchObject({ status: "replayed", rowId: result.rowId });
    expect((await invoke(client, "query_database", { databaseId: f.databaseId })).total).toBe(1);
    const forged = { ...fresh, operationId: operationId.slice(0, -1) + (operationId.endsWith("0") ? "1" : "0") };
    const refusal = await add([forged, f.item({ [f.score]: 8 })]);
    expect(refusal.results).toMatchObject([{ status: "conflict", code: "invalid_operation_identity", retryable: false }, { status: "not_attempted", retryable: false }]);
    const malformed = await f.app.inject({ method: "POST", url: "/api/databases/" + f.databaseId + "/rows", headers: { authorization: "Bearer " + f.bearer }, payload: { values: fresh.values, bulkOperation: { operationId: operationId + "\n" } } });
    expect(malformed.statusCode).toBe(400);
    expect(malformed.json().error).toBe("invalid_operation_identity");
    const readOnly = (await f.admin.post("/api/tokens", { name: "Synthetic read", workspaceIds: [f.space], readOnly: true, expiresInDays: null })).json().token;
    const reader = await connect(f.base, readOnly);
    expect((await invoke(reader, "list_databases", { includeBulkContract: true })).bulkContract.contractVersion).toBe(2);
    expect((await reader.listTools()).tools.map(t => t.name)).not.toContain("issue_bulk_operation_ids");
    const auth = { authorization: "Bearer " + readOnly };
    expect((await f.app.inject({ method: "POST", url: "/api/databases/" + f.databaseId + "/bulk-operation-ids", headers: auth, payload: { targets: [{ kind: "create" }] } })).statusCode).toBe(403);
    expect((await f.app.inject({ method: "GET", url: "/api/admin/bulk-receipts", headers: { authorization: "Bearer " + f.bearer } })).statusCode).toBe(403);
    const scoped = await f.app.inject({ method: "GET", url: "/api/databases/" + f.databaseId + "/bulk-receipt-capacity", headers: auth });
    expect(scoped.json()).toMatchObject({ total: 1, limit: 10000, available: 9999, committed: 1 });
    expect((await f.admin.get("/api/admin/bulk-receipts")).json()).toMatchObject({ total: 1, limit: 100000, maintenanceEnabled: false });
    expect((await f.admin.post("/api/admin/bulk-receipts/compact", { confirm: true })).statusCode).toBe(409);
  });

  it("says in each way to add rows that the default template was left out", async () => {
    const f = await fixture();
    const client = await connect(f.base, f.bearer);
    const alice = await inviteUser(f.app, f.admin, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const template = (await f.admin.post(`/api/databases/${f.databaseId}/templates`)).json().template.id as string;
    await f.admin.put(`/api/databases/${f.databaseId}/default-template`, { templateId: template });
    await f.admin.put(`/api/databases/${f.databaseId}/unique-constraints`, { constraints: [{ propertyIds: [f.score] }] });
    const constraintId = (await invoke(client, "get_database_schema", { databaseId: f.databaseId })).uniqueConstraints[0].id;
    const add = async (n: number) => [
      await invoke(client, "add_database_row", { databaseId: f.databaseId, values: { Score: n } }),
      (await invoke(client, "add_database_rows", { databaseId: f.databaseId, items: [f.item({ [f.score]: n + 1 })] })).results[0],
      (await invoke(client, "upsert_database_rows", { databaseId: f.databaseId, constraintId, items: [{ values: { [f.score]: n + 2 } }] })).results[0],
    ];
    for (const answer of await add(1)) expect(answer).not.toHaveProperty("templateLeftOut");
    // Alice may edit the template, and not the database.
    await f.admin.put(`/api/pages/${template}/shares`, { userId: await alice.id(), role: "editor" });
    expect(await add(11)).toMatchObject([{ created: true }, { status: "committed" }, { status: "created" }].map((answer) => ({ ...answer, templateLeftOut: true })));
  });

  it("sets, keeps and clears row icons in bulk, with receipts and replay", async () => {
    const f = await fixture();
    const client = await connect(f.base, f.bearer);
    const icons = () => new Map((f.app.db.$client.prepare("SELECT id, icon FROM pages WHERE parent_id = ? AND kind = 'row'").all(f.databaseId) as { id: string; icon: string | null }[]).map((r) => [r.id, r.icon]));
    const marks = ["🔹", "🔸", "⭐", "🌿"];
    const items = Array.from({ length: 100 }, (_, i) => ({ ...f.item({ [f.score]: i }), icon: marks[i % marks.length]! }));
    const created = await invoke(client, "add_database_rows", { databaseId: f.databaseId, items });
    expect(created.summary).toEqual({ committed: 100 });
    const rowIds = created.results.map((r: { rowId: string }) => r.rowId) as string[];
    expect(rowIds.map((id, i) => icons().get(id) === marks[i % marks.length])).not.toContain(false);
    // Replay returns the receipts; the same identity with another icon is a conflict, not a second write.
    expect((await invoke(client, "add_database_rows", { databaseId: f.databaseId, items: items.slice(0, 2) })).summary).toEqual({ replayed: 2 });
    const changed = await invoke(client, "add_database_rows", { databaseId: f.databaseId, items: [{ ...items[0]!, icon: "🚩" }] });
    expect(changed.results[0]).toMatchObject({ status: "conflict", code: "operation_key_conflict" });
    expect(icons().get(rowIds[0]!)).toBe("🔹");
    expect(icons().size).toBe(100);
    // Rows without an icon, and an explicit null, stay without one.
    const plain = await invoke(client, "add_database_rows", { databaseId: f.databaseId, items: [f.item({ [f.score]: 1 }), { ...f.item({ [f.score]: 2 }), icon: null }] });
    expect(plain.results.map((r: { rowId: string }) => icons().get(r.rowId))).toEqual([null, null]);
    // Update: omitted keeps, a value replaces, null clears.
    const update = (list: { rowId: string; icon?: string | null }[]) =>
      invoke(client, "update_database_rows", { databaseId: f.databaseId, conflictPolicy: "unconditional_patch", items: list.map((u) => ({ operationId: f.issue(u.rowId), rowId: u.rowId, values: {}, ...("icon" in u ? { icon: u.icon } : {}) })) });
    const [a, b, c] = rowIds as [string, string, string];
    expect((await update([{ rowId: a }, { rowId: b, icon: "🚩" }, { rowId: c, icon: null }])).summary).toEqual({ committed: 3 });
    expect([icons().get(a), icons().get(b), icons().get(c)]).toEqual(["🔹", "🚩", null]);
    // The icon is read back with the row, only when there is one.
    const read = await invoke(client, "query_database", { databaseId: f.databaseId, limit: 200 });
    const byId = new Map<string, { icon?: string }>(read.rows.map((r: { id: string; icon?: string }) => [r.id, r]));
    expect([byId.get(a)!.icon, byId.get(b)!.icon, byId.get(c)!.icon]).toEqual(["🔹", "🚩", undefined]);
    expect("icon" in byId.get(plain.results[0].rowId)!).toBe(false);
    const page = JSON.parse((await client.callTool({ name: "read_page", arguments: { pageId: b } }) as { content: { text: string }[] }).content[0]!.text.split("\n\n")[0]!);
    expect(page).toMatchObject({ kind: "row", icon: "🚩" });
    const bare = JSON.parse((await client.callTool({ name: "read_page", arguments: { pageId: c } }) as { content: { text: string }[] }).content[0]!.text.split("\n\n")[0]!);
    expect("icon" in bare).toBe(false);
    // A locked row keeps its icon; a long value is refused before anything runs.
    await f.admin.patch(`/api/pages/${a}`, { locked: true });
    expect((await update([{ rowId: a, icon: "🚩" }])).results[0].status).toBe("rejected");
    expect(icons().get(a)).toBe("🔹");
    const refused = await client.callTool({ name: "add_database_rows", arguments: { databaseId: f.databaseId, items: [{ ...f.item({ [f.score]: 3 }), icon: "x".repeat(65) }] } }) as { isError?: boolean };
    expect(refused.isError).toBe(true);
    expect(icons().size).toBe(102);
  });

  it("writes back the uploaded icon of a row it read, in a batch with other rows", async () => {
    const f = await fixture();
    const client = await connect(f.base, f.bearer);
    const icons = () => new Map((f.app.db.$client.prepare("SELECT id, icon FROM pages WHERE parent_id = ? AND kind = 'row'").all(f.databaseId) as { id: string; icon: string | null }[]).map((r) => [r.id, r.icon]));
    const created = await invoke(client, "add_database_rows", { databaseId: f.databaseId, items: [f.item({ [f.score]: 1 }), f.item({ [f.score]: 2 })] });
    const [a, b] = created.results.map((r: { rowId: string }) => r.rowId) as [string, string];
    // An icon picked among the uploaded ones in the app: "icon:" and the id of the upload, 41 characters.
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
    const boundary = "----whispmind";
    const upload = await f.admin.request("POST", "/api/icons", Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="mark.png"\r\nContent-Type: image/png\r\n\r\n`),
      png,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]), { "content-type": `multipart/form-data; boundary=${boundary}` });
    expect(upload.statusCode, upload.body).toBe(200);
    const uploaded = `icon:${upload.json().icon.id}`;
    expect(uploaded).toHaveLength(41);
    expect((await f.admin.patch(`/api/pages/${a}`, { icon: uploaded })).statusCode).toBe(200);
    // Read as an agent reads it, then sent back unchanged with every row, and copied onto a new row.
    const read = await invoke(client, "query_database", { databaseId: f.databaseId });
    const rows = read.rows as { id: string; icon?: string }[];
    expect(rows.find((r) => r.id === a)!.icon).toBe(uploaded);
    const updated = await invoke(client, "update_database_rows", {
      databaseId: f.databaseId,
      conflictPolicy: "unconditional_patch",
      items: rows.map((r) => ({ operationId: f.issue(r.id), rowId: r.id, values: { [f.score]: 9 }, ...(r.icon ? { icon: r.icon } : {}) })),
    });
    expect(updated.summary).toEqual({ committed: 2 });
    const copied = await invoke(client, "add_database_rows", { databaseId: f.databaseId, items: [{ ...f.item({ [f.score]: 3 }), icon: rows.find((r) => r.id === a)!.icon }] });
    expect(copied.summary).toEqual({ committed: 1 });
    expect([icons().get(a), icons().get(b), icons().get(copied.results[0].rowId)]).toEqual([uploaded, null, uploaded]);
    const page = JSON.parse((await client.callTool({ name: "read_page", arguments: { pageId: a } }) as { content: { text: string }[] }).content[0]!.text.split("\n\n")[0]!);
    expect(page.icon).toBe(uploaded);
  });

  it("fails closed before core and after core, stops the batch, and never redispatches a pending key", async () => {
    const f = await fixture();
    const client = await connect(f.base, f.bearer);
    const add = (items: ReturnType<typeof f.item>[]) => invoke(client, "add_database_rows", { databaseId: f.databaseId, items });
    const query = () => invoke(client, "query_database", { databaseId: f.databaseId });
    const before = f.item({ [f.title]: "Synthetic pre-core failure" });
    const tail = f.item({ [f.title]: "Synthetic untouched tail" });
    f.app.db.$client.exec("CREATE TRIGGER bulk_test_fail_insert BEFORE INSERT ON pages WHEN NEW.kind = 'row' AND NEW.title = 'Synthetic pre-core failure' BEGIN SELECT RAISE(ABORT, 'synthetic'); END");
    expect((await add([before, tail])).results.map((r: { status: string }) => r.status)).toEqual(["indeterminate", "not_attempted"]);
    f.app.db.$client.exec("DROP TRIGGER bulk_test_fail_insert");
    const pending = (await add([before])).results[0];
    expect(pending.status).toBe("indeterminate");
    expect(pending).not.toHaveProperty("rowId");
    expect((await query()).total).toBe(0);
    const after = f.item({ [f.title]: "Synthetic core committed", [f.score]: 4 }, "Synthetic history");
    const dispatch = vi.spyOn(f.app.automations, "rowChanged").mockRejectedValueOnce(new Error("synthetic interruption at dispatch"));
    expect((await add([after, tail])).results.map((r: { status: string }) => r.status)).toEqual(["indeterminate", "not_attempted"]);
    const state = await query();
    expect(state.total).toBe(1);
    const again = (await add([after])).results[0];
    expect(again).toMatchObject({ status: "indeterminate", rowId: state.rows[0].id });
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect((await query()).total).toBe(1);
    dispatch.mockRestore();
    expect((await add([tail])).results[0].status).toBe("committed");
    expect((await add([tail])).results[0].status).toBe("replayed");
    const activity = (await f.admin.get("/api/tokens/activity")).json().activity;
    expect(activity.filter((a: { action: string }) => a.action === "row.create")).toHaveLength(1);
  });

  it("keeps history and actual native automation effects from being dispatched twice", async () => {
    const f = await fixture();
    const client = await connect(f.base, f.bearer);
    const add = (items: ReturnType<typeof f.item>[]) => invoke(client, "add_database_rows", { databaseId: f.databaseId, items });
    const query = () => invoke(client, "query_database", { databaseId: f.databaseId });
    const historyFailure = f.item({ [f.title]: "Synthetic history failure" }, "Native content");
    f.app.db.$client.exec("CREATE TRIGGER bulk_test_fail_history BEFORE INSERT ON page_snapshots WHEN NEW.title = 'Synthetic history failure' BEGIN SELECT RAISE(ABORT, 'synthetic'); END");
    expect((await add([historyFailure])).results[0].status).toBe("indeterminate");
    f.app.db.$client.exec("DROP TRIGGER bulk_test_fail_history");
    const historyRetry = (await add([historyFailure])).results[0];
    expect(historyRetry.status).toBe("indeterminate");
    expect(typeof historyRetry.rowId).toBe("string");
    expect((await query()).total).toBe(1);

    const automation = await f.admin.post("/api/databases/" + f.databaseId + "/automations", {
      trigger: { type: "row_added" }, steps: [{ type: "update_row", values: { [f.score]: "99" } }],
    });
    expect(automation.statusCode, automation.body).toBe(200);
    const nativeDispatch = f.app.automations.rowChanged.bind(f.app.automations);
    const spy = vi.spyOn(f.app.automations, "rowChanged").mockImplementationOnce(async (...args) => {
      await nativeDispatch(...args);
      await f.app.automations.idle();
      throw new Error("synthetic response lost after actual automation");
    });
    const after = f.item({ [f.title]: "Synthetic automation failure", [f.score]: 1 });
    expect((await add([after])).results[0].status).toBe("indeterminate");
    const retry = (await add([after])).results[0];
    expect(retry.status).toBe("indeterminate");
    expect(spy).toHaveBeenCalledTimes(1);
    expect((await query()).rows.find((r: { id: string }) => r.id === retry.rowId).values.Score).toBe(99);
    const runs = (await f.admin.get("/api/databases/" + f.databaseId + "/automations")).json().automations[0].runs;
    expect(runs).toHaveLength(1);
    expect(runs[0].error).toBeNull();
    spy.mockRestore();
  });

  it("rejects oversized or ambiguous envelopes before starting any native row mutation", async () => {
    const f = await fixture();
    const client = await connect(f.base, f.bearer);
    const reject = async (name: string, args: Record<string, unknown>) => {
      const result = await client.callTool({ name, arguments: args }) as { isError?: boolean };
      expect(result.isError).toBe(true);
    };
    const valid = f.item({ [f.score]: 1 });
    await reject("add_database_rows", { databaseId: f.databaseId, items: Array.from({ length: 101 }, () => f.item({})) });
    await reject("add_database_rows", { databaseId: f.databaseId, items: [valid], unexpected: "ignored field" });
    await reject("add_database_rows", { databaseId: f.databaseId, items: [valid, valid] });
    await reject("add_database_rows", { databaseId: f.databaseId, items: [{ ...valid, operationId: valid.operationId.toUpperCase() }] });
    const legacy = item({});
    await reject("add_database_rows", { databaseId: f.databaseId, items: [legacy, { ...legacy, operationId: legacy.operationId.toUpperCase() }] });
    await reject("add_database_rows", { databaseId: f.databaseId, items: [f.item({}, "界".repeat(6000))] });
    await reject("add_database_rows", { databaseId: f.databaseId, items: Array.from({ length: 20 }, () => f.item({ [f.title]: "x".repeat(15_000) })) });
    expect((await invoke(client, "query_database", { databaseId: f.databaseId })).total).toBe(0);
    const ambiguous = await invoke(client, "add_database_rows", { databaseId: f.databaseId, items: [f.item({ [f.score]: 1, Score: 2 })] });
    expect(ambiguous.results[0]).toMatchObject({ status: "rejected", code: "ambiguous_property" });
    const created = (await invoke(client, "add_database_rows", { databaseId: f.databaseId, items: [valid] })).results[0];
    const patch = { operationId: f.issue(created.rowId), rowId: created.rowId, values: { [f.score]: 4 } };
    await reject("update_database_rows", { databaseId: f.databaseId, items: [patch] });
    await reject("update_database_rows", { databaseId: f.databaseId, conflictPolicy: "unconditional_patch", items: [patch, { ...patch, operationId: randomUUID() }] });
    const native = await f.app.inject({ method: "POST", url: "/api/databases/" + f.databaseId + "/rows", headers: { authorization: "Bearer " + f.bearer }, payload: { values: {}, extra: true, bulkOperation: { operationId: randomUUID() } } });
    expect(native.statusCode).toBe(400);
    expect((await invoke(client, "query_database", { databaseId: f.databaseId })).total).toBe(1);
  });

  it("preserves native default templates, and reserves before an interrupted template copy", async () => {
    const f = await fixture();
    const client = await connect(f.base, f.bearer);
    const endpoint = "/api/databases/" + f.databaseId;
    const template = (await f.admin.post(endpoint + "/templates")).json().template.id;
    expect((await f.admin.patch(endpoint + "/rows/" + template, { values: { [f.title]: "Synthetic template", [f.score]: 11 } })).statusCode).toBe(200);
    expect((await f.admin.put(endpoint + "/default-template", { templateId: template })).statusCode).toBe(200);
    const add = (items: ReturnType<typeof f.item>[]) => invoke(client, "add_database_rows", { databaseId: f.databaseId, items });
    const success = f.item({ [f.title]: "Synthetic template success" });
    const r = (await add([success])).results[0];
    expect(r.status).toBe("committed");
    expect((await f.admin.get(endpoint + "/rows/" + r.rowId)).json().row.values[f.score]).toBe(11);
    const broken = f.item({ [f.title]: "Synthetic template failure" });
    f.app.db.$client.exec("CREATE TRIGGER bulk_test_fail_template BEFORE UPDATE OF props ON pages WHEN NEW.title = 'Synthetic template failure' BEGIN SELECT RAISE(ABORT, 'synthetic'); END");
    expect((await add([broken])).results[0].status).toBe("indeterminate");
    f.app.db.$client.exec("DROP TRIGGER bulk_test_fail_template");
    const query = () => invoke(client, "query_database", { databaseId: f.databaseId });
    expect((await query()).total).toBe(2);
    const prior = (await add([broken])).results[0];
    expect(prior.status).toBe("indeterminate");
    expect(typeof prior.rowId).toBe("string");
    expect((await query()).total).toBe(2);
  });

  it("rejects stale stored values even when native timestamps match; honors locks and historical revisions", async () => {
    const f = await fixture();
    const client = await connect(f.base, f.bearer);
    const create = (await invoke(client, "add_database_rows", { databaseId: f.databaseId, items: [f.item({ [f.score]: 1 })] })).results[0];
    const query = async () => (await invoke(client, "query_database", { databaseId: f.databaseId, includeRowRevision: true })).rows[0];
    const initial = await query();
    const clocks = f.app.db.$client.prepare("SELECT sync_clock, updated_at FROM pages WHERE id = ?").get(create.rowId) as { sync_clock: number; updated_at: number };
    expect((await f.admin.patch("/api/databases/" + f.databaseId + "/rows/" + create.rowId, { values: { [f.score]: 2 } })).statusCode).toBe(200);
    // Simulate distinct values committed within the same native millisecond.
    f.app.db.$client.prepare("UPDATE pages SET sync_clock = ?, updated_at = ? WHERE id = ?").run(clocks.sync_clock, clocks.updated_at, create.rowId);
    const changed = await query();
    expect(changed.revision).not.toBe(initial.revision);
    const patch = (expectedRevision: string) => ({ operationId: f.issue(create.rowId), values: { [f.score]: 3 }, rowId: create.rowId, expectedRevision });
    const update = (items: ReturnType<typeof patch>[]) => invoke(client, "update_database_rows", { databaseId: f.databaseId, items });
    expect((await update([patch(initial.revision)])).results[0].status).toBe("conflict");
    expect((await f.admin.patch("/api/pages/" + create.rowId, { locked: true })).statusCode).toBe(200);
    expect((await update([patch((await query()).revision)])).results[0].status).toBe("rejected");
    expect((await f.admin.patch("/api/pages/" + create.rowId, { locked: false })).statusCode).toBe(200);
    const good = patch((await query()).revision);
    const saved = (await update([good])).results[0];
    expect(saved.status).toBe("committed");
    expect((await f.admin.patch("/api/databases/" + f.databaseId + "/rows/" + create.rowId, { values: { [f.score]: 4 } })).statusCode).toBe(200);
    const replay = (await update([good])).results[0];
    expect(replay).toMatchObject({ status: "replayed", historicalRevision: saved.historicalRevision });
    expect((await query()).revision).not.toBe(replay.historicalRevision);
    expect((await query()).values.Score).toBe(4);
  });

  it("serializes concurrent update keys and conflicts on distinct guarded writes", async () => {
    const f = await fixture();
    const a = await connect(f.base, f.bearer);
    const b = await connect(f.base, f.bearer);
    const created = (await invoke(a, "add_database_rows", { databaseId: f.databaseId, items: [f.item({ [f.score]: 1 })] })).results[0];
    const query = async () => (await invoke(a, "query_database", { databaseId: f.databaseId, includeRowRevision: true })).rows[0];
    const patch = { operationId: f.issue(created.rowId), rowId: created.rowId, values: { [f.score]: 2 }, expectedRevision: (await query()).revision };
    const update = (client: McpClient, entry: typeof patch) => invoke(client, "update_database_rows", { databaseId: f.databaseId, items: [entry] });
    const results = await Promise.all([update(a, patch), update(b, patch)]);
    expect(results.filter(r => r.results[0].status === "committed")).toHaveLength(1);
    expect((await update(a, patch)).results[0].status).toBe("replayed");
    expect((await query()).values.Score).toBe(2);
    const fresh = (await query()).revision;
    const competing = await Promise.all([
      update(a, { ...patch, operationId: f.issue(created.rowId), expectedRevision: fresh, values: { [f.score]: 3 } }),
      update(b, { ...patch, operationId: f.issue(created.rowId), expectedRevision: fresh, values: { [f.score]: 4 } }),
    ]);
    expect(competing.map(r => r.results[0].status).sort()).toEqual(["committed", "conflict"]);
    const activity = (await f.admin.get("/api/tokens/activity")).json().activity;
    expect(activity.filter((x: { action: string }) => x.action === "row.update")).toHaveLength(2);
  });

  it("retains native generated IDs and file ownership, and never opens a relation outside token scope", async () => {
    const f = await fixture();
    const client = await connect(f.base, f.bearer);
    const endpoint = "/api/databases/" + f.databaseId;
    const uid = await f.admin.post(endpoint + "/properties", { name: "Identifier", type: "unique_id", config: { prefix: "SYN" } });
    expect(uid.statusCode).toBe(200);
    const file = (await f.admin.post(endpoint + "/properties", { name: "Files", type: "file" })).json().property;
    const team = (await f.admin.post("/api/workspaces", { name: "Synthetic outside" })).json().workspace.id;
    const remote = (await f.admin.post("/api/databases", { workspaceId: team, title: "Synthetic outside DB" })).json().database;
    const remoteRow = (await f.admin.post("/api/databases/" + remote.id + "/rows", { title: "Outside" })).json().row.id;
    const relation = (await f.admin.post(endpoint + "/properties", { name: "Outside", type: "relation", twoWay: true, config: { databaseId: remote.id } })).json().property;
    const first = f.item({ [f.title]: "First" });
    const second = f.item({ [f.title]: "Second" });
    const add = (items: ReturnType<typeof f.item>[]) => invoke(client, "add_database_rows", { databaseId: f.databaseId, items });
    const results = (await add([first, f.item({ [relation.id]: [remoteRow] }), second])).results;
    expect(results.map((r: { status: string }) => r.status)).toEqual(["committed", "rejected", "committed"]);
    const a = results[0].rowId, b = results[2].rowId;
    const queried = await invoke(client, "query_database", { databaseId: f.databaseId });
    expect(queried.rows.map((r: { values: Record<string, unknown> }) => r.values.Identifier)).toEqual(["SYN-1", "SYN-2"]);
    const upload = await invoke(client, "upload_attachment", { pageId: a, filename: "synthetic.txt", mimeType: "text/plain", data: Buffer.from("synthetic").toString("base64") });
    const values = { [file.id]: [{ id: upload.id, name: upload.filename }] };
    const updated = await invoke(client, "update_database_rows", { databaseId: f.databaseId, conflictPolicy: "unconditional_patch", items: [
      { operationId: f.issue(b), rowId: b, values },
      { operationId: f.issue(a), rowId: a, values },
    ] });
    expect(updated.results.map((r: { status: string }) => r.status)).toEqual(["rejected", "committed"]);
    expect((await f.admin.get(endpoint + "/rows/" + a)).json().row.values[file.id]).toEqual(values[file.id]);
    expect((await f.admin.delete("/api/pages/" + a)).statusCode).toBe(200);
    const hidden = (await add([first])).results[0];
    expect(hidden.status).toBe("rejected");
    expect(hidden).not.toHaveProperty("rowId");
    expect(hidden).not.toHaveProperty("historicalRevision");
  });

  it("preserves row-only sharing, scope boundaries and current permissions on replay", async () => {
    const f = await fixture();
    const team = (await f.admin.post("/api/workspaces", { name: "Synthetic team" })).json().workspace.id;
    const db = (await f.admin.post("/api/databases", { workspaceId: team, title: "Synthetic shared rows" })).json().database;
    const title = db.properties.find((p: { type: string }) => p.type === "title").id;
    const rowId = (await f.admin.post("/api/databases/" + db.id + "/rows", { values: { [title]: "Shared" } })).json().row.id;
    const member = await inviteUser(f.app, f.admin, { name: "Synthetic user", email: "row-editor@example.org", password: "synthetic-password" });
    const memberId = await member.id();
    expect((await f.admin.put("/api/workspaces/" + team + "/members", { userId: memberId, role: "viewer" })).statusCode).toBe(200);
    const issued = (await member.post("/api/tokens", { name: "Synthetic row agent", workspaceIds: [team], readOnly: false, expiresInDays: null })).json();
    expect((await f.admin.put("/api/pages/" + rowId + "/shares", { userId: memberId, role: "editor" })).statusCode).toBe(200);
    const memberClient = await connect(f.base, issued.token);
    const otherScope = await connect(f.base, f.bearer);
    const mutation = { operationId: f.issue(rowId, db.id, memberId), rowId, values: { [title]: "Edited" } };
    const args = { databaseId: db.id, conflictPolicy: "unconditional_patch", items: [mutation] };
    expect((await invoke(otherScope, "update_database_rows", args)).results[0]).toMatchObject({ status: "rejected" });
    expect((await invoke(memberClient, "update_database_rows", args)).results[0]).toMatchObject({ status: "committed", rowId });
    await f.admin.delete("/api/workspaces/" + team + "/members/" + memberId);
    expect(await invoke(memberClient, "list_databases", { includeBulkContract: true })).toMatchObject({ databases: [], bulkContract: { contractVersion: 2, admissionMode: "v2_only" } });
    const scopedIssuance = await invoke(memberClient, "issue_bulk_operation_ids", { databaseId: db.id, targets: [{ kind: "update", rowId }] });
    const individuallyShared = { ...args, items: [{ ...mutation, operationId: scopedIssuance.operationIds[0], values: { [title]: "Row only" } }] };
    expect((await invoke(memberClient, "update_database_rows", individuallyShared)).results[0]).toMatchObject({ status: "committed", rowId });
    expect((await invoke(memberClient, "update_database_rows", args)).results[0]).toMatchObject({ status: "replayed", rowId });
    await f.admin.delete("/api/pages/" + rowId + "/shares/" + memberId);
    const refused = (await invoke(memberClient, "update_database_rows", args)).results[0];
    expect(refused.status).toBe("rejected");
    expect(refused).not.toHaveProperty("rowId");
    expect(refused).not.toHaveProperty("historicalRevision");
    const readOnly = (await f.admin.post("/api/tokens", { name: "Synthetic reader", workspaceIds: [team], readOnly: true, expiresInDays: null })).json().token;
    const rest = await f.app.inject({ method: "PATCH", url: "/api/databases/" + db.id + "/rows/" + rowId, headers: { authorization: "Bearer " + readOnly }, payload: { values: {}, bulkOperation: { operationId: randomUUID(), conflictPolicy: "unconditional_patch" } } });
    expect(rest.statusCode).toBe(403);
  });

  it("preserves derived values and reciprocal relations across bounded batches and both update policies", async () => {
    const f = await fixture();
    const client = await connect(f.base, f.bearer);
    const reference = await invoke(client, "create_database", { spaceId: f.space, title: "Synthetic reference", columns: [{ name: "Weight", type: "number" }] });
    const schema = await invoke(client, "get_database_schema", { databaseId: reference.id });
    const weight = schema.properties.find((p: { name: string }) => p.name === "Weight");
    const target = await invoke(client, "add_database_row", { databaseId: reference.id, values: { Weight: 7 } });
    const createProperty = (name: string, type: string, config: object, twoWay?: boolean) =>
      invoke(client, "create_database_property", { databaseId: f.databaseId, name, type, config, ...(twoWay ? { twoWay } : {}) });
    const relation = await createProperty("Reference", "relation", { databaseId: reference.id }, true);
    const twin = (await invoke(client, "get_database_schema", { databaseId: reference.id })).properties.find((p: { id: string }) => p.id === relation.config.twinPropertyId);
    await createProperty("Weight total", "rollup", { relationPropertyId: relation.id, targetPropertyId: weight.id, rollupFunction: "sum" });
    await createProperty("Double", "formula", { expression: 'prop("Score") * 2' });

    const items = Array.from({ length: 31 }, (_, i) => f.item({ [f.title]: "Synthetic " + i, [f.score]: i + 1, [relation.id]: [target.id] }));
    const ids: string[] = [];
    for (const batch of [items.slice(0, 30), items.slice(30)]) {
      const result = await invoke(client, "add_database_rows", { databaseId: f.databaseId, items: batch });
      expect(result.results.map((r: { status: string }) => r.status)).toEqual(batch.map(() => "committed"));
      ids.push(...result.results.map((r: { rowId: string }) => r.rowId));
    }
    expect(new Set(ids).size).toBe(31);
    const query = (args: object = {}) => invoke(client, "query_database", { databaseId: f.databaseId, ...args });
    const first = await query({ limit: 30, includeRowRevision: true });
    expect(first.total).toBe(31);
    expect(first.rows).toHaveLength(30);
    expect(typeof first.nextCursor).toBe("string");
    const tail = await query({ limit: 30, cursor: first.nextCursor, includeRowRevision: true });
    expect(tail.rows).toHaveLength(1);
    const initial = [...first.rows, ...tail.rows];
    expect(new Set(initial.map(r => r.id))).toEqual(new Set(ids));
    for (let i = 0; i < ids.length; i++) {
      const row = initial.find(r => r.id === ids[i])!;
      expect(row.values.Score).toBe(i + 1);
      expect(row.values.Double).toEqual({ kind: "number", value: (i + 1) * 2 });
      expect(row.values["Weight total"]).toEqual({ kind: "number", value: 7 });
      expect(typeof row.revision).toBe("string");
    }
    const guarded = { operationId: f.issue(ids[0]!), rowId: ids[0]!, expectedRevision: initial.find(r => r.id === ids[0])!.revision, values: { Score: 101, [relation.id]: null } };
    const unconditional = { operationId: f.issue(ids[30]!), rowId: ids[30]!, values: { Score: 102, [relation.id]: null } };
    expect((await invoke(client, "update_database_rows", { databaseId: f.databaseId, items: [guarded] })).results[0].status).toBe("committed");
    expect((await invoke(client, "update_database_rows", { databaseId: f.databaseId, conflictPolicy: "unconditional_patch", items: [unconditional] })).results[0].status).toBe("committed");
    const current = await query({ limit: 200 });
    for (const [id, score] of [[ids[0], 101], [ids[30], 102]] as const) {
      const row = current.rows.find((r: { id: string }) => r.id === id);
      expect(row.values.Score).toBe(score);
      expect(row.values.Double).toEqual({ kind: "number", value: score * 2 });
      expect(row.values).not.toHaveProperty("Reference");
    }
    const ref = await invoke(client, "query_database", { databaseId: reference.id });
    expect(new Set(ref.rows[0].values[twin.name].map((r: { id: string }) => r.id))).toEqual(new Set(ids.slice(1, 30)));
  });

  it("charges every attempted item and replay to the existing native limiter", async () => {
    const f = await fixture();
    const client = await connect(f.base, f.bearer);
    for (let i = 0; i < 299; i++) {
      const r = await f.app.inject({ method: "GET", url: "/api/auth/me", headers: { authorization: "Bearer " + f.bearer } });
      expect(r.statusCode).toBe(200);
    }
    const first = f.item({ [f.score]: 1 });
    const second = f.item({ [f.score]: 2 });
    const add = (items: ReturnType<typeof f.item>[]) => invoke(client, "add_database_rows", { databaseId: f.databaseId, items });
    expect((await add([first, second])).results.map((r: { status: string }) => r.status)).toEqual(["committed", "not_attempted"]);
    const limited = (await add([first])).results[0];
    expect(limited).toMatchObject({ status: "not_attempted", code: "rate_limited", retryable: true });
    expect(limited.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(limited.retryAfterSeconds).toBeLessThanOrEqual(60);
    const refused = await f.app.inject({ method: "GET", url: "/api/auth/me", headers: { authorization: "Bearer " + f.bearer } });
    expect(refused.statusCode).toBe(429);
    expect(Number(refused.headers["retry-after"])).toBeGreaterThanOrEqual(1);
    expect((await f.admin.post("/api/databases/" + f.databaseId + "/query", {})).json().total).toBe(1);
  });

  it("reads receipt status without reserving identities", async () => {
    const f = await fixture();
    const client = await connect(f.base, f.bearer);
    const done = f.item({ [f.score]: 1 });
    const created = (await invoke(client, "add_database_rows", { databaseId: f.databaseId, items: [done] })).results[0];
    const unused = f.item({ [f.score]: 2 });
    const status = await invoke(client, "get_bulk_receipts", { databaseId: f.databaseId, operationIds: [done.operationId, unused.operationId] });
    expect(status.receipts).toEqual([
      { operationId: done.operationId, kind: "create", status: "committed", rowId: created.rowId },
      { operationId: unused.operationId, status: "unknown" },
    ]);
    // The unused identity is still admissible: a status read never reserved it.
    expect((await invoke(client, "add_database_rows", { databaseId: f.databaseId, items: [unused] })).results[0].status).toBe("committed");
    const readOnly = (await f.admin.post("/api/tokens", { name: "Reader", workspaceIds: [f.space], readOnly: true, expiresInDays: null })).json().token;
    const reader = await connect(f.base, readOnly);
    // Receipts belong to the user, not to one token; read-only tokens may read them.
    expect((await invoke(reader, "get_bulk_receipts", { databaseId: f.databaseId, operationIds: [done.operationId] })).receipts[0].status).toBe("committed");
  });

  it("keeps a bounded durable receipt keyspace without silent eviction", async () => {
    const f = await fixture();
    const client = await connect(f.base, f.bearer);
    const first = f.item({ [f.score]: 1 });
    const add = (items: ReturnType<typeof f.item>[]) => invoke(client, "add_database_rows", { databaseId: f.databaseId, items });
    expect((await add([first])).results[0].status).toBe("committed");
    const principal = await f.admin.id();
    const insert = f.app.db.$client.prepare("INSERT INTO bulk_row_receipts (user_id,database_id,operation_id,kind,row_id,digest,phase) VALUES (?,?,?,?,?,?,?)");
    f.app.db.$client.transaction(() => {
      for (let i = 1; i < 10_000; i++) insert.run(principal, f.databaseId, randomUUID(), "create", randomUUID(), "synthetic", "reserved");
    })();
    expect((await add([f.item({ [f.score]: 2 })])).results[0]).toMatchObject({ status: "conflict", code: "receipt_capacity" });
    expect((await add([first])).results[0].status).toBe("replayed");
    expect((await f.admin.post("/api/databases/" + f.databaseId + "/query", {})).json().total).toBe(1);
  });
});

describe("additive bulk receipt migration", () => {
  it("upgrades the prior migration set, persists across restart and consistent backup/restore, and retains legacy rows", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-bulk-migration-"));
    dirs.push(dir);
    const legacy = path.join(dir, "legacy-migrations");
    const migrations = fileURLToPath(new URL("../migrations", import.meta.url));
    fs.cpSync(migrations, legacy, { recursive: true, filter: source => !/^\d{4}_/.test(path.basename(source)) || Number(path.basename(source).slice(0, 4)) < 51 });
    const journalPath = path.join(legacy, "meta", "_journal.json");
    const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
    journal.entries = journal.entries.slice(0, journal.entries.findIndex((entry: { tag: string }) => entry.tag.startsWith("0051_")));
    fs.writeFileSync(journalPath, JSON.stringify(journal));
    const filename = path.join(dir, "data.sqlite");
    const oldEnv = process.env.MIGRATIONS_DIR;
    process.env.MIGRATIONS_DIR = legacy;
    let previous: ReturnType<typeof openDb>;
    try { previous = openDb(filename); }
    finally { if (oldEnv === undefined) delete process.env.MIGRATIONS_DIR; else process.env.MIGRATIONS_DIR = oldEnv; }
    expect(previous.$client.prepare("SELECT name FROM sqlite_master WHERE name='bulk_row_receipts'").get()).toBeUndefined();
    const config = loadConfig({ APP_SECRET: "synthetic-test-secret-0123456789", APP_URL: "http://localhost:3000", DATA_DIR: dir, DEMO_PAGE: "false", UPDATE_CHECK: "false" });
    // Current writes name columns that later migrations add: add them while seeding only, drop them after.
    const seedColumns = [
      "pages ADD cover_credit text",
      "pages ADD font text",
      "pages ADD journal_date text",
      "users ADD themes text DEFAULT '[]' NOT NULL",
      "users ADD journal_page_id text",
      "users ADD journal_template_id text",
      "users ADD daily_notes integer DEFAULT false NOT NULL",
      "users ADD local_graph integer DEFAULT true NOT NULL",
      "users ADD block_restore integer DEFAULT true NOT NULL",
      "users ADD pdf_preview integer DEFAULT true NOT NULL",
      "pages ADD properties_display text",
      "users ADD page_properties text DEFAULT 'shown' NOT NULL",
      "users ADD name_new_pages integer DEFAULT true NOT NULL",
      "users ADD full_width_pages integer DEFAULT false NOT NULL",
      "attachments ADD sync_clock integer DEFAULT 0 NOT NULL",
      "users ADD start_page_id text",
      "pages ADD compact integer DEFAULT false NOT NULL",
      "users ADD apply_ai_changes integer DEFAULT false NOT NULL",
      "public_forms ADD approved text",
      "sessions ADD device text",
      "sessions ADD last_opened_at integer",
      "api_tokens ADD tool_groups text",
      "api_tokens ADD unattended integer DEFAULT false NOT NULL",
      "users ADD default_currency text DEFAULT 'EUR' NOT NULL",
      "users ADD shortcuts text DEFAULT '{}' NOT NULL",
    ];
    for (const column of seedColumns) previous.$client.exec(`ALTER TABLE ${column}`);
    // The same for the tables of AI runs: the app looks at start for a suggested change that a stop cut off.
    previous.$client.exec(fs.readFileSync(path.join(migrations, "0079_ai_runs.sql"), "utf8"));
    previous.$client.exec("ALTER TABLE ai_run_proposals ADD undo text");
    const legacyApp = await buildApp({ db: previous, config, bulkLifecycle: null });
    apps.push(legacyApp);
    const admin = await setupAdmin(legacyApp);
    const space = await admin.personalWorkspace();
    // Seed through the historical tables, without invoking current read projections that
    // require migrations intentionally absent from this legacy database.
    const principal = await admin.id();
    const database = { id: createDatabase(previous, { workspaceId: space, parentId: null, title: "Synthetic upgrade", position: 0, userId: principal }) };
    const title = listProperties(previous, database.id).find(p => p.type === "title")!.id;
    previous.$client.prepare("INSERT INTO pages (id, workspace_id, parent_id, kind, title, created_by, props) VALUES (?, ?, ?, 'row', ?, ?, ?)").run(randomUUID(), space, database.id, "Legacy row", principal, JSON.stringify({ [title]: "Legacy row" }));
    const issued = (await admin.post("/api/tokens", { name: "Synthetic persistent agent", workspaceIds: [space], readOnly: false, expiresInDays: null })).json();
    await legacyApp.close();
    for (const table of ["ai_run_proposals", "ai_run_steps", "ai_runs"]) previous.$client.exec(`DROP TABLE ${table}`);
    for (const column of seedColumns) previous.$client.exec(`ALTER TABLE ${column.split(" ADD ")[0]} DROP COLUMN ${column.split(" ADD ")[1].split(" ")[0]}`);
    previous.$client.close();
    apps.pop();
    const preV2 = path.join(dir, "pre-v2-migrations");
    fs.cpSync(migrations, preV2, { recursive: true, filter: source => !/^\d{4}_/.test(path.basename(source)) || Number(path.basename(source).slice(0, 4)) < 52 });
    const preJournal = path.join(preV2, "meta", "_journal.json");
    const preMetadata = JSON.parse(fs.readFileSync(preJournal, "utf8"));
    preMetadata.entries = preMetadata.entries.slice(0, preMetadata.entries.findIndex((entry: { tag: string }) => entry.tag.startsWith("0052_")));
    fs.writeFileSync(preJournal, JSON.stringify(preMetadata));
    process.env.MIGRATIONS_DIR = preV2;
    let preDb: ReturnType<typeof openDb>;
    try { preDb = openDb(filename); }
    finally { if (oldEnv === undefined) delete process.env.MIGRATIONS_DIR; else process.env.MIGRATIONS_DIR = oldEnv; }
    const legacyIdentity = "ffffffff-ffff-ffff-ffff-ffffffffffff";
    const legacyValues = { [title]: "Legacy row" };
    const legacyRow = preDb.$client.prepare("SELECT id, created_by FROM pages WHERE parent_id=? AND kind='row'").get(database.id) as { id: string; created_by: string };
    preDb.$client.prepare("INSERT INTO bulk_row_receipts (user_id,database_id,operation_id,kind,row_id,digest,phase,historical_revision) VALUES (?,?,?,?,?,?,?,?)").run(legacyRow.created_by, database.id, legacyIdentity, "create", legacyRow.id, digest({ kind: "create", input: rowInput.parse({ values: legacyValues }), markdown: null }), "committed", "a".repeat(64));
    preDb.$client.close();
    const db = openDb(filename);
    expect(db.$client.prepare("SELECT name FROM sqlite_master WHERE name='bulk_row_receipts'").get()).toBeDefined();
    const upgraded = await buildApp({ db, config });
    apps.push(upgraded);
    const client = await connect(await upgraded.listen({ port: 0, host: "127.0.0.1" }), issued.token);
    const newIdentity = async (c: McpClient) => (await invoke(c, "issue_bulk_operation_ids", { databaseId: database.id, targets: [{ kind: "create" }] })).operationIds[0] as string;
    const args = { databaseId: database.id, items: [{ operationId: await newIdentity(client), values: { [title]: "Persistent row" } }] };
    const legacyReplay = await invoke(client, "add_database_rows", { databaseId: database.id, items: [{ operationId: legacyIdentity.toUpperCase(), values: legacyValues }] });
    expect(legacyReplay.results[0]).toMatchObject({ status: "replayed", rowId: legacyRow.id });
    const receipt = (await invoke(client, "add_database_rows", args)).results[0];
    expect(receipt.status).toBe("committed");
    const pendingIdentity = await newIdentity(client);
    const pendingValues = { [title]: "Synthetic unknown" };
    const pendingArgs = { databaseId: database.id, items: [{ operationId: pendingIdentity, values: pendingValues }] };
    db.$client.exec("CREATE TRIGGER bulk_restore_pending BEFORE INSERT ON pages WHEN NEW.kind = 'row' AND NEW.title = 'Synthetic unknown' BEGIN SELECT RAISE(ABORT, 'synthetic'); END");
    expect((await invoke(client, "add_database_rows", pendingArgs)).results[0].status).toBe("indeterminate");
    db.$client.exec("DROP TRIGGER bulk_restore_pending");
    expect((await invoke(client, "query_database", { databaseId: database.id })).total).toBe(2);
    const backup = path.join(dir, "backup.sqlite");
    await db.$client.backup(backup);
    await client.close();
    clients.pop();
    await upgraded.close();
    db.$client.close();
    apps.pop();
    const restartedDb = openDb(filename);
    const restarted = await buildApp({ db: restartedDb, config });
    apps.push(restarted);
    const renewed = await connect(await restarted.listen({ port: 0, host: "127.0.0.1" }), issued.token);
    expect((await invoke(renewed, "add_database_rows", args)).results[0]).toMatchObject({ status: "replayed", rowId: receipt.rowId });
    const later = { databaseId: database.id, items: [{ operationId: await newIdentity(renewed), values: { [title]: "After backup" } }] };
    expect((await invoke(renewed, "add_database_rows", later)).results[0].status).toBe("committed");
    await renewed.close();
    clients.pop();
    await restarted.close();
    restartedDb.$client.close();
    apps.pop();
    // Restore in an isolated database, never overwrite a live fixture.
    const restoredDb = openDb(backup);
    const restored = await buildApp({ db: restoredDb, config });
    apps.push(restored);
    const restoredClient = await connect(await restored.listen({ port: 0, host: "127.0.0.1" }), issued.token);
    const restoredAdmin = new Client(restored);
    restoredAdmin.cookie = admin.cookie;
    const closure = { userId: legacyRow.created_by, databaseId: database.id, operationId: pendingIdentity, reason: "outcome_unverifiable", acknowledgeUnknownEffects: true, priorExecutorStopped: true };
    expect((await restoredAdmin.post("/api/admin/bulk-receipts/close-unknown", closure)).statusCode).toBe(200);
    expect((await restoredAdmin.post("/api/admin/bulk-receipts/close-unknown", closure)).statusCode).toBe(409);
    expect((await invoke(restoredClient, "add_database_rows", pendingArgs)).results[0]).toMatchObject({ status: "indeterminate", code: "operation_reconciled_unknown", retryable: false });
    expect((await invoke(restoredClient, "add_database_rows", args)).results[0]).toMatchObject({ status: "replayed", rowId: receipt.rowId });
    expect((await invoke(restoredClient, "query_database", { databaseId: database.id })).total).toBe(2);
    expect(restoredDb.$client.prepare("SELECT operation_id FROM bulk_row_receipts WHERE operation_id=?").get(later.items[0]!.operationId)).toBeUndefined();
    expect((await invoke(restoredClient, "add_database_rows", later)).results[0]).toMatchObject({ status: "conflict", code: "operation_identity_retired" });
    // A legacy migration runner can open the additive schema without removing it, but a legacy binary
    // has no bulk contract; this does not certify old-code rollback semantics.
    process.env.MIGRATIONS_DIR = legacy;
    try {
      const legacyRunner = openDb(backup);
      expect(legacyRunner.$client.prepare("SELECT count(*) AS n FROM bulk_row_receipts").get()).toEqual({ n: 3 });
      legacyRunner.$client.close();
    } finally { if (oldEnv === undefined) delete process.env.MIGRATIONS_DIR; else process.env.MIGRATIONS_DIR = oldEnv; }
  }, 30_000);
});
