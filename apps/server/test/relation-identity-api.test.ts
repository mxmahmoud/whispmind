import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { applyViewOrUnavailable, type DatabaseData, type DatabaseProperty, type DatabaseRow } from "@whispmind/shared";
import { Client, makeApp, setupAdmin } from "./helpers.js";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { writeContent } from "../src/collab.js";

let app: FastifyInstance;
let admin: Client;
let local: string;
let remote: string;
let base: string;

beforeEach(async () => {
  app = await makeApp();
  admin = await setupAdmin(app);
  local = await admin.personalWorkspace();
  remote = (await admin.post("/api/workspaces", { name: "Synthetic other space" })).json().workspace.id;
  base = await app.listen({ port: 0, host: "127.0.0.1" });
});
afterEach(async () => { await app.close(); });

async function database(workspaceId = local): Promise<DatabaseData> {
  const res = await admin.post("/api/databases", { workspaceId, title: "Synthetic database" });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().database;
}
async function relation(source: DatabaseData, target: DatabaseData): Promise<DatabaseProperty> {
  const res = await admin.post(`/api/databases/${source.id}/properties`, {
    name: "Links", type: "relation", config: { databaseId: target.id },
  });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().property;
}
async function row(db: DatabaseData, title: string, values: Record<string, unknown> = {}): Promise<DatabaseRow> {
  const res = await admin.post(`/api/databases/${db.id}/rows`, { title, values });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().row;
}
async function token(workspaceIds: string[], readOnly = true): Promise<string> {
  const res = await admin.post("/api/tokens", { name: "Synthetic scoped token", workspaceIds, readOnly, expiresInDays: null });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().token;
}
const query = (client: Client, source: DatabaseData, input: unknown, bearer?: string) =>
  client.post(`/api/databases/${source.id}/query`, input, bearer ? { authorization: `Bearer ${bearer}` } : undefined);
const ids = (res: { json(): { rows: DatabaseRow[] } }) => res.json().rows.map(r => r.id);
const filter = (propertyId: string, value: unknown, operator = "contains_id") => ({ propertyId, operator, value });

describe("relation identity filters through native REST and MCP", () => {
  it("uses exact membership across duplicates, title changes, pagination and saved view readback", async () => {
    const source = await database(), target = await database();
    const p = await relation(source, target);
    const a = await row(target, "Same"), b = await row(target, "Same"), c = await row(target, "Unreferenced");
    const lookalike = await row(target, a.id);
    const one = await row(source, "One", { [p.id]: [a.id] });
    const two = await row(source, "Two", { [p.id]: [b.id] });
    const both = await row(source, "Both", { [p.id]: [b.id, a.id] });
    const empty = await row(source, "Empty");
    const other = await row(source, "Other", { [p.id]: [lookalike.id] });
    const f = filter(p.id, a.id);
    const first = await query(admin, source, { filters: [f], limit: 1 });
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json()).toMatchObject({ total: 2, nextCursor: expect.stringMatching(/^k1\./) });
    expect(ids(first)).toEqual([one.id]);
    expect(ids(await query(admin, source, { filters: [f], limit: 1, cursor: "1" }))).toEqual([both.id]);
    expect(ids(await query(admin, source, { filters: [filter(p.id, a.id, "not_contains_id")] }))).toEqual([two.id, empty.id, other.id]);
    expect(ids(await query(admin, source, { filters: [filter(p.id, c.id, "not_contains_id")] }))).toEqual([one.id, two.id, both.id, empty.id, other.id]);
    expect(ids(await query(admin, source, { filters: [filter(p.id, a.id, "contains")] }))).toEqual([other.id]);

    const viewId = source.views[0]!.id;
    const save = await admin.patch(`/api/databases/${source.id}/views/${viewId}`, { config: { filters: [f] } });
    expect(save.statusCode, save.body).toBe(200);
    expect((await admin.get(`/api/databases/${source.id}`)).json().database.views[0].config.filters).toEqual([f]);
    const rename = await admin.patch(`/api/pages/${a.id}`, { title: "Renamed" });
    expect(rename.statusCode, rename.body).toBe(200);
    expect(ids(await query(admin, source, { viewId }))).toEqual([one.id, both.id]);

    const client = new McpClient({ name: "synthetic", version: "1.0.0" });
    try {
      await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
        requestInit: { headers: { authorization: `Bearer ${await token([local])}` } },
      }));
      for (const args of [{ filters: [{ column: "Links", operator: "contains_id", value: a.id }] }, { viewId }]) {
        const res = await client.callTool({ name: "query_database", arguments: { databaseId: source.id, ...args } }) as { isError?: boolean; content: { text: string }[] };
        expect(res.isError ?? false, res.content[0]!.text).toBe(false);
        const result = JSON.parse(res.content[0]!.text);
        expect(result.total).toBe(2);
        expect(result.rows.map((r: DatabaseRow) => r.id)).toEqual([one.id, both.id]);
      }
    } finally { await client.close(); }
  });

  it("leaves a view that names a row of another space out of native sync, and takes no legacy or incomplete view of a push", async () => {
    const source = await database(), target = await database(remote);
    const p = await relation(source, target);
    const a = await row(target, "Unreferenced remote target");
    const viewId = source.views[0]!.id;
    const saved = filter(p.id, a.id, "not_contains_id");
    expect((await admin.patch(`/api/databases/${source.id}/views/${viewId}`, { config: { filters: [saved] } })).statusCode).toBe(200);
    // Even a session with both spaces cannot export this cross-space identity through a single-space sync. Everything else comes.
    const without = await admin.get(`/api/sync/${local}/changes?since=0&relationIdentityFilters=1`);
    expect(without.statusCode, without.body).toBe(200);
    expect(without.body).not.toContain(a.id);
    const pulled = (without.json().changes as { id: string }[]).map((c) => c.id);
    expect([pulled.includes(viewId), pulled.includes(source.id), pulled.includes(p.id)]).toEqual([false, true, true]);

    const sameSpace = await database();
    const q = await relation(sameSpace, source);
    const b = await row(source, "Synthetic same-space target");
    const sameView = sameSpace.views[0]!.id;
    const valid = filter(q.id, b.id);
    expect((await admin.patch(`/api/databases/${sameSpace.id}/views/${sameView}`, { config: { filters: [valid] } })).statusCode).toBe(200);
    // Remove the cross-space reference explicitly before testing compatible synchronization.
    expect((await admin.patch(`/api/databases/${source.id}/views/${viewId}`, { config: { filters: [] } })).statusCode).toBe(200);
    expect((await admin.get(`/api/sync/${local}/changes?since=0`)).statusCode).toBe(400);
    const pull = await admin.get(`/api/sync/${local}/changes?since=0&relationIdentityFilters=1`);
    expect(pull.statusCode, pull.body).toBe(200);
    expect(pull.json().relationIdentityFilters).toBe(true);
    const change = pull.json().changes.find((c: { entity: string; id: string }) => c.entity === "view" && c.id === sameView);
    expect(change.data.config.filters).toEqual([valid]);
    const push = (config: object, supports = true) => admin.post(`/api/sync/${local}/push`, {
      peer: "synthetic-peer", ...(supports ? { relationIdentityFilters: true } : {}),
      changes: [{ ...change, data: { ...change.data, syncClock: Date.now() + 10000, config } }],
    });
    expect((await push({ filters: [] }, false)).statusCode).toBe(400);
    for (const value of [null, a.id]) {
      const left = await push({ filters: [filter(q.id, value)] });
      expect([left.statusCode, left.json().applied], left.body).toEqual([200, 0]);
    }
    expect((await admin.get(`/api/databases/${sameSpace.id}`)).json().database.views[0].config.filters).toEqual([valid]);
    const changed = filter(q.id, b.id, "not_contains_id");
    const accepted = await push({ filters: [changed] });
    expect(accepted.statusCode, accepted.body).toBe(200);
    expect((await admin.get(`/api/databases/${sameSpace.id}`)).json().database.views[0].config.filters).toEqual([changed]);
  });

  it("rejects malformed, wrong-database, template, trashed and out-of-scope targets without a negative or OR result", async () => {
    const source = await database(), target = await database(remote);
    const p = await relation(source, target);
    const a = await row(target, "Synthetic target");
    const own = await row(source, "Synthetic source", { [p.id]: [a.id] });
    const template = (await admin.post(`/api/databases/${target.id}/templates`)).json().template.id;
    const deleted = await row(target, "Trashed");
    expect((await admin.delete(`/api/pages/${deleted.id}`)).statusCode).toBe(200);
    const malformed = [filter(p.id, "title"), filter(p.id, null), filter(p.id, 12), filter(source.properties[0]!.id, a.id)];
    for (const f of malformed) expect((await query(admin, source, { filters: [f] })).statusCode).toBe(400);
    const known = filter(p.id, a.id, "not_contains_id");
    const viewId = source.views[0]!.id;
    expect((await admin.patch(`/api/databases/${source.id}/views/${viewId}`, { config: { filters: [known] } })).statusCode).toBe(200);
    const bearer = await token([local]);
    const scoped = new Client(app);
    const always = filter(source.properties[0]!.id, "impossible", "is_not");
    const unavailable = [];
    for (const id of [own.id, template, deleted.id, randomUUID()]) {
      const res = await query(admin, source, { filters: [always, filter(p.id, id, "not_contains_id")], filterMode: "or" });
      expect(res.statusCode, res.body).toBe(400);
      unavailable.push(res.json());
    }
    const scopedRes = await query(scoped, source, { filters: [known] }, bearer);
    expect(scopedRes.statusCode, scopedRes.body).toBe(400);
    for (const err of unavailable) expect(err).toEqual(scopedRes.json());
    const scopedSaved = await query(scoped, source, { viewId }, bearer);
    expect(scopedSaved.statusCode).toBe(400);
    const discovered = await scoped.request("GET", `/api/databases/${source.id}`, undefined, { authorization: `Bearer ${bearer}` });
    expect(discovered.statusCode).toBe(200);
    expect(discovered.body).not.toContain(a.id);
    const projected: DatabaseData = discovered.json().database;
    expect(projected.views[0]!.config.filters).toEqual([filter(p.id, null, "not_contains_id")]);
    expect(applyViewOrUnavailable(projected, projected.views[0]!.config)).toBeNull();
    const scopedWriter = await token([local], false);
    const headers = { authorization: `Bearer ${scopedWriter}` };
    const roundtrip = await scoped.request("PATCH", `/api/databases/${source.id}/views/${viewId}`, { config: projected.views[0]!.config }, headers);
    expect(roundtrip.statusCode).toBe(400);
    const partial = await scoped.request("PATCH", `/api/databases/${source.id}/views/${viewId}`, { configPatch: { cardSize: "large" } }, headers);
    expect(partial.statusCode).toBe(400);
    expect((await admin.get(`/api/databases/${source.id}`)).json().database.views[0].config.filters).toEqual([known]);
    expect((await admin.patch(`/api/databases/${source.id}/views/${viewId}`, { config: { filters: [filter(p.id, null)] } })).statusCode).toBe(400);

    const host = await admin.createPage(remote, "Synthetic host");
    await writeContent(app.collab, app.db, host, { type: "doc", content: [{ type: "databaseBlock", attrs: { pageId: source.id, linked: true, linkId: "synthetic-linked" } }] }, null);
    const localView = (await admin.get(`/api/databases/${source.id}?page=${host}&block=synthetic-linked`)).json().database.views[0].id;
    expect((await query(scoped, source, { viewId: localView }, bearer)).statusCode).toBe(404);
  });

  it("evaluates, validates and projects identity predicates nested in a saved filter tree", async () => {
    const source = await database(), target = await database();
    const p = await relation(source, target);
    const a = await row(target, "Synthetic A"), b = await row(target, "Synthetic B");
    const one = await row(source, "One", { [p.id]: [a.id] }), two = await row(source, "Two", { [p.id]: [b.id] });
    await row(source, "Empty");
    const viewId = source.views[0]!.id;
    const title = source.properties[0]!.id;
    const tree = { mode: "or", children: [
      { mode: "and", children: [filter(p.id, a.id), filter(title, "One", "contains")] },
      { mode: "or", children: [filter(p.id, b.id)] },
    ] };
    const saved = await admin.patch(`/api/databases/${source.id}/views/${viewId}`, { config: { filterGroup: tree } });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(ids(await query(admin, source, { viewId }))).toEqual([one.id, two.id]);
    const refused = await admin.patch(`/api/databases/${source.id}/views/${viewId}`, { config: { filterGroup: { mode: "and", children: [tree, filter(p.id, randomUUID())] } } });
    expect(refused.statusCode, refused.body).toBe(400);
    const stored = (await admin.get(`/api/databases/${source.id}`)).json().database as DatabaseData;
    expect(stored.views[0]!.config.filterGroup).toEqual(tree);
  });

  it("lets the advanced filter set last win, so clearing a tree never revives dormant flat rules", async () => {
    const source = await database();
    const viewId = source.views[0]!.id;
    const title = source.properties[0]!.id;
    const patch = async (configPatch: Record<string, unknown>) => {
      const res = await admin.patch(`/api/databases/${source.id}/views/${viewId}`, { configPatch });
      expect(res.statusCode, res.body).toBe(200);
      return ((await admin.get(`/api/databases/${source.id}`)).json().database as DatabaseData).views[0]!.config;
    };
    const flat = filter(title, "One", "contains");
    expect(await patch({ filters: [flat], filterMode: "or" })).toMatchObject({ filters: [flat], filterMode: "or" });
    const tree = { mode: "and", children: [flat, { mode: "or", children: [filter(title, "Two", "contains")] }] };
    const withTree = await patch({ filterGroup: tree });
    expect(withTree.filterGroup).toEqual(tree);
    expect(withTree.filters).toBeUndefined();
    expect(withTree.filterMode).toBeUndefined();
    expect((await patch({ cardSize: "large" })).filterGroup).toEqual(tree);
    const cleared = await patch({ filterGroup: null });
    expect(cleared.filterGroup).toBeNull();
    expect(cleared.filters).toBeUndefined();
    await patch({ filterGroup: tree });
    const backToFlat = await patch({ filters: [flat] });
    expect(backToFlat.filters).toEqual([flat]);
    expect(backToFlat.filterGroup).toBeUndefined();
  });

  it("reads a nested identity the reader cannot see as a null condition, never its id", async () => {
    const source = await database(), target = await database(remote);
    const p = await relation(source, target);
    const a = await row(target, "Synthetic remote target");
    const viewId = source.views[0]!.id;
    const tree = { mode: "and", children: [{ mode: "or", children: [filter(p.id, a.id, "not_contains_id")] }] };
    expect((await admin.patch(`/api/databases/${source.id}/views/${viewId}`, { config: { filterGroup: tree } })).statusCode).toBe(200);
    const bearer = await token([local]);
    const discovered = await new Client(app).request("GET", `/api/databases/${source.id}`, undefined, { authorization: `Bearer ${bearer}` });
    expect(discovered.statusCode).toBe(200);
    expect(discovered.body).not.toContain(a.id);
    const projected: DatabaseData = discovered.json().database;
    expect(projected.views[0]!.config.filterGroup).toEqual({ mode: "and", children: [{ mode: "or", children: [filter(p.id, null, "not_contains_id")] }] });
    expect(applyViewOrUnavailable(projected, projected.views[0]!.config)).toBeNull();
  });
});
