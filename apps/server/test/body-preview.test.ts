import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import type { DatabaseData } from "@whispmind/shared";
import { writeContent, type ProseMirrorNode } from "../src/collab.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let ws: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  ws = await boris.personalWorkspace();
});

const para = (text: string): ProseMirrorNode => ({ type: "paragraph", content: [{ type: "text", text }] });
const doc = (...content: ProseMirrorNode[]): ProseMirrorNode => ({ type: "doc", content });

async function articles(title = "Articles") {
  const d = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title })).json().database as DatabaseData;
  const rows: string[] = [];
  for (const name of ["First", "Second"]) {
    const res = await boris.post(`/api/databases/${d.id}/rows`, { values: { [d.properties[0]!.id]: name } });
    expect(res.statusCode, res.body).toBe(200);
    rows.push(res.json().row.id);
  }
  await writeContent(app.collab, app.db, rows[0]!, doc(
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Heading" }] },
    para("One"), para("Two"), para("Three"),
  ), null);
  await writeContent(app.collab, app.db, rows[1]!, doc(para("Short")), null);
  return { d, rows, view: d.views[0]!.id };
}

const bodies = (c: Client, dbId: string, viewId: string, rows: string[]) =>
  c.get(`/api/databases/${dbId}/views/${viewId}/bodies?rows=${rows.join(",")}`);

describe("row body previews", () => {
  it("keeps existing views unchanged and refuses unsupported modes", async () => {
    const { d, view } = await articles();
    const path = `/api/databases/${d.id}/views/${view}`;
    const before = (await boris.get(`/api/databases/${d.id}`)).json().database.views[0];
    expect(before.config).not.toHaveProperty("bodyPreview");
    for (const body of [
      { configPatch: { bodyPreview: "full" } },
      { type: "gallery", configPatch: { bodyPreview: "full" } },
      { type: "board", configPatch: { bodyPreview: "excerpt" } },
      { type: "list", configPatch: { bodyPreview: "full", bodyPreviewBlocks: 0 } },
      { type: "list", configPatch: { bodyPreview: "full", bodyPreviewBlocks: 21 } },
      { type: "list", configPatch: { bodyPreview: "everything" } },
    ]) expect((await boris.patch(path, body)).statusCode, JSON.stringify(body)).toBe(400);
    expect((await boris.patch(path, { type: "gallery", configPatch: { bodyPreview: "excerpt", bodyPreviewBlocks: 2 } })).statusCode).toBe(200);
    expect((await boris.patch(path, { type: "list", configPatch: { bodyPreview: "full" } })).statusCode).toBe(200);
    // Another type keeps the saved mode dormant; whole-config saves of an unchanged mode stay accepted.
    expect((await boris.patch(path, { type: "table" })).statusCode).toBe(200);
    const saved = (await boris.get(`/api/databases/${d.id}`)).json().database.views[0].config;
    expect(saved).toMatchObject({ bodyPreview: "full", bodyPreviewBlocks: 2 });
    expect((await boris.patch(path, { config: { ...saved, sorts: [] } })).statusCode).toBe(200);
    expect((await bodies(boris, d.id, view, ["x"])).statusCode).toBe(404);
  });

  it("reads live bodies of the view's rows, cut to the excerpt", async () => {
    const { d, rows, view } = await articles();
    const path = `/api/databases/${d.id}/views/${view}`;
    expect((await bodies(boris, d.id, view, rows)).statusCode).toBe(404);
    await boris.patch(path, { type: "list", configPatch: { bodyPreview: "full" } });
    let res = await bodies(boris, d.id, view, rows);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.headers["cache-control"]).toBe("private, no-store");
    expect(res.json().rows[rows[0]!]).toMatchObject({ truncated: false, content: { type: "doc" } });
    expect(res.json().rows[rows[0]!].content.content).toHaveLength(4);
    expect(res.json().rows[rows[1]!].content.content[0].content[0].text).toBe("Short");

    await boris.patch(path, { configPatch: { bodyPreview: "excerpt", bodyPreviewBlocks: 2 } });
    res = await bodies(boris, d.id, view, rows);
    expect(res.json().rows[rows[0]!].truncated).toBe(true);
    expect(res.json().rows[rows[0]!].content.content.map((b: ProseMirrorNode) => b.type)).toEqual(["heading", "paragraph"]);
    expect(res.json().rows[rows[1]!].truncated).toBe(false);

    // The body is read where it lives: a later edit shows without copying anything.
    await writeContent(app.collab, app.db, rows[1]!, doc(para("Edited")), null);
    res = await bodies(boris, d.id, view, [rows[1]!]);
    expect(res.json().rows[rows[1]!].content.content[0].content[0].text).toBe("Edited");
  });

  it("answers only for readable rows of that database, in bounded batches", async () => {
    const { d, rows, view } = await articles();
    const other = await articles("Other");
    await boris.patch(`/api/databases/${d.id}/views/${view}`, { type: "list", configPatch: { bodyPreview: "full" } });
    expect((await bodies(alice, d.id, view, rows)).statusCode).toBe(404);
    await boris.put(`/api/pages/${d.id}/shares`, { userId: await alice.id(), role: "viewer" });
    const res = await bodies(alice, d.id, view, [rows[0]!, other.rows[0]!, "missing"]);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().rows).toEqual({ [rows[0]!]: expect.objectContaining({ truncated: false }), [other.rows[0]!]: null, missing: null });
    expect((await boris.post(`/api/databases/${d.id}/rows/delete`, { ids: [rows[1]!] })).statusCode).toBe(200);
    expect((await bodies(alice, d.id, view, [rows[1]!])).json().rows[rows[1]!]).toBeNull();
    expect((await bodies(alice, d.id, view, [])).statusCode).toBe(400);
    expect((await alice.get(`/api/databases/${d.id}/views/${view}/bodies?rows=${rows[0]}&rows=${rows[1]}`)).statusCode).toBe(400);
    expect((await bodies(alice, d.id, view, Array.from({ length: 11 }, (_, i) => `r${i}`))).statusCode).toBe(400);
    expect((await bodies(alice, d.id, other.view, [other.rows[0]!])).statusCode).toBe(404);
  });

  it("serves linked views from their own settings", async () => {
    const { d, rows } = await articles();
    const host = await boris.createPage(ws, "Host");
    const created = await boris.post(`/api/pages/${host}/linked-database-views`, { databaseId: d.id, linkId: "reading", name: "Reading", type: "list", config: { bodyPreview: "full" } });
    expect(created.statusCode, created.body).toBe(200);
    const linkedView = created.json().views[0].id as string;
    expect((await bodies(boris, d.id, linkedView, rows)).json().rows[rows[1]!].content.content).toHaveLength(1);
    expect((await boris.post(`/api/pages/${host}/linked-database-views`, { databaseId: d.id, linkId: "bad", type: "gallery", config: { bodyPreview: "full" } })).statusCode).toBe(400);
    // Readers of the database alone do not reach a linked view of a page they cannot read.
    await boris.put(`/api/pages/${d.id}/shares`, { userId: await alice.id(), role: "viewer" });
    expect((await bodies(alice, d.id, linkedView, rows)).statusCode).toBe(404);
  });
});
