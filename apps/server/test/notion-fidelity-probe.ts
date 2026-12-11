// Same disposable source and native HTTP path for both immutable revisions.
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import type { DatabaseData, DatabaseViewInfo } from "@whispmind/shared";
import os from "node:os";
import path from "node:path";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDb } from "../src/db/index.js";
import { setupAdmin } from "./helpers.js";
import { fakeNotion } from "./notion-fake.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-fidelity-probe-"));
const notion = fakeNotion();
notion.enableViews();
const base = await notion.start();
const db = openDb(":memory:");
const app = await buildApp({ db, config: loadConfig({
  APP_SECRET: "synthetic-fidelity-comparison-secret", APP_URL: "http://localhost:3000", DATA_DIR: dir,
  DEMO_PAGE: "false", UPDATE_CHECK: "false", NOTION_API_URL: base, NOTION_REQUEST_INTERVAL: "0",
}) });
try {
  const admin = await setupAdmin(app);
  const workspaceId = await admin.personalWorkspace();
  const started = await admin.post("/api/import/notion", { workspaceId, token: "secret_good_token" });
  assert.equal(started.statusCode, 200, started.body);
  let done = false;
  for (let i = 0; i < 500; i++) {
    const res = await admin.get("/api/import/notion?workspaceId=" + workspaceId);
    const job = res.json().job;
    if (job.status !== "running") {
      assert.equal(job.status, "done", JSON.stringify(job));
      done = true;
      break;
    }
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  assert.ok(done, "Import did not finish");
  const pages = (await admin.get("/api/workspaces/" + workspaceId + "/pages")).json().pages as { id: string; title: string; kind: string; parentId: string | null }[];
  const source = pages.find(p => p.title === "Synthetic view source" && p.kind === "database");
  const host = pages.find(p => p.title === "Home");
  assert.ok(source && host, "Fixture database and host must exist");
  const dbResponse = await admin.get("/api/databases/" + source.id);
  assert.equal(dbResponse.statusCode, 200, dbResponse.body);
  const database = dbResponse.json().database as DatabaseData;
  const score = database.properties.find(p => p.name === "Score")!.id;
  const status = database.properties.find(p => p.name === "Status")!.id;
  const linkedResponse = await admin.get("/api/pages/" + host.id + "/linked-database-views");
  assert.equal(linkedResponse.statusCode, 200, linkedResponse.body);
  const blocks = linkedResponse.json().blocks as { databaseId: string; views: DatabaseViewInfo[] }[];
  const linked = blocks.filter(b => b.databaseId === source.id);
  const byId = new Map<string, string>(pages.map(p => [p.id, p.title]));
  byId.set(await admin.id(), "fixture-admin");
  const data: { title: string; database: DatabaseData }[] = [];
  for (const p of pages.filter(p => p.kind === "database").sort((a, b) => a.title.localeCompare(b.title))) {
    const response = await admin.get("/api/databases/" + p.id);
    assert.equal(response.statusCode, 200, response.body);
    const d = response.json().database as DatabaseData;
    data.push({ title: p.title, database: d });
    for (const property of d.properties) byId.set(property.id, p.title + "/" + property.name);
    for (const row of d.rows) byId.set(row.id, p.title + "/" + row.title);
  }
  const fileEvidence = [];
  const files = db.$client.prepare("SELECT id, page_id, filename, mime_type, size FROM attachments ORDER BY filename, size").all() as
    { id: string; page_id: string; filename: string; mime_type: string; size: number }[];
  for (const file of files) {
    const owner = byId.get(file.page_id);
    assert.ok(owner, "Attachment owner must resolve to an imported page or row");
    const response = await admin.get("/api/attachments/" + file.id);
    assert.equal(response.statusCode, 200);
    assert.equal(response.rawPayload.length, file.size);
    byId.set(file.id, owner + "/" + file.filename);
    fileEvidence.push({ owner, name: file.filename, mime: file.mime_type, size: file.size,
      sha256: createHash("sha256").update(response.rawPayload).digest("hex") });
  }
  fileEvidence.sort((a, b) => (a.owner + "/" + a.name).localeCompare(b.owner + "/" + b.name));
  function normalized(value: unknown): unknown {
    if (typeof value === "string") {
      if (value.startsWith("/api/attachments/")) return "/api/attachments/" + (byId.get(value.slice("/api/attachments/".length)) ?? "unresolved");
      return byId.get(value) ?? value;
    }
    if (Array.isArray(value)) return value.map(normalized);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value)
      .map(([key, item]) => [byId.get(key) ?? key, normalized(item)]));
    return value;
  }
  // Capture the native persisted document, not Markdown. Only ephemeral node IDs are excluded.
  type Node = { type: string; attrs?: Record<string, unknown>; text?: string; marks?: unknown[]; content?: Node[] };
  const nodes = (node: Node): Node[] => [node, ...(node.content ?? []).flatMap(nodes)];
  function nodeEvidence(node: Node): unknown {
    return { type: node.type, ...(node.attrs ? { attrs: normalized(Object.fromEntries(Object.entries(node.attrs)
      .filter(([key]) => !["id", "blockId", "linkId"].includes(key)))) } : {}),
      ...(node.text !== undefined ? { text: node.text } : {}), ...(node.marks ? { marks: normalized(node.marks) } : {}),
      ...(node.content ? { content: node.content.map(nodeEvidence) } : {}) };
  }
  const native = db.$client.prepare("SELECT id, content_json FROM pages WHERE workspace_id = ? AND content_json IS NOT NULL").all(workspaceId) as
    { id: string; content_json: string }[];
  const contentEvidence = native.filter(p => byId.has(p.id)).map(p => {
    const all = nodes(JSON.parse(p.content_json) as Node);
    return { page: byId.get(p.id), callouts: all.filter(n => n.type === "callout").map(nodeEvidence),
      mentions: all.filter(n => n.type === "pageLink" || n.type === "dateMention").map(nodeEvidence),
      blocks: Object.fromEntries([...new Set(all.map(n => n.type))].sort().map(type => [type, all.filter(n => n.type === type).length])) };
  }).sort((a, b) => a.page!.localeCompare(b.page!));
  const viewEvidence = (v: DatabaseViewInfo) => ({ name: v.name, type: v.type, config: normalized(v.config) });
  const structure = pages.map(p => ({ title: p.title, kind: p.kind, parent: p.parentId ? byId.get(p.parentId) ?? "unresolved" : null }))
    .sort((a, b) => a.title.localeCompare(b.title));
  const schemas = data.map(({ title, database: d }) => ({ title, properties: d.properties.map(p => ({
    name: p.name, type: p.type, config: normalized(p.config),
  })) }));
  const values = data.map(({ title, database: d }) => ({ title, rows: d.rows.map(row => ({
    title: row.title,
    values: Object.fromEntries(d.properties.filter(p => !["created_time", "last_edited_time"].includes(p.type))
      .map(p => [p.name, normalized(row.values[p.id] ?? null)])),
  })).sort((a, b) => a.title.localeCompare(b.title)) }));
  console.log("NOTION_FIDELITY " + JSON.stringify({
    structure, schemas, values, contentEvidence, fileEvidence,
    viewSettings: { ordinary: database.views.map(viewEvidence), linked: linked.flatMap(b => b.views.map(viewEvidence)) },
    versions: notion.observedVersions(),
    sourceDatabases: pages.filter(p => p.title === "Synthetic view source").length,
    duplicateLinkedDatabases: pages.filter(p => p.title === "Synthetic linked source").length,
    rows: database.rows.map((r: { title: string; values: Record<string, unknown> }) =>
      ({ title: r.title, score: r.values[score] ?? null, status: r.values[status] ?? null }))
      .sort((a: { title: string }, b: { title: string }) => a.title.localeCompare(b.title)),
    ordinary: database.views.map((v: { name: string; type: string }) => ({ name: v.name, type: v.type })),
    linked: linked.flatMap(b => b.views.map(v => ({ name: v.name, type: v.type }))),
  }));
} finally {
  await app.close();
  db.$client.close();
  await notion.stop();
  fs.rmSync(dir, { recursive: true, force: true });
}
