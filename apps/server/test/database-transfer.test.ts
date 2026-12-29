import { createHash, randomUUID } from "node:crypto";
import { buffer } from "node:stream/consumers";
import yauzl from "yauzl";
import yazl from "yazl";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { attachments } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

type Prop = { id: string; name: string; type: string; config: Record<string, any> };
type Row = { id: string; title: string; values: Record<string, any> };

let app: FastifyInstance;
let boris: Client;
let ws: string;
let base: string;
let projects: string;
let tasks: string;

const PROJECTS = 500;
const TASKS = 50;

async function property(databaseId: string, body: Record<string, unknown>) {
  const res = await boris.post(`/api/databases/${databaseId}/properties`, body);
  expect(res.statusCode, res.body).toBe(200);
  return res.json().property as Prop;
}
const read = async (databaseId: string) => (await boris.get(`/api/databases/${databaseId}`)).json().database as { properties: Prop[]; rows: Row[]; views: { id: string; name: string; config: any }[]; uniqueConstraints?: any[] };
const byName = (db: { properties: Prop[] }, name: string) => db.properties.find((p) => p.name === name)!;

beforeAll(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  ws = await boris.personalWorkspace();
  base = await app.listen({ port: 0, host: "127.0.0.1" });
  // Two synthetic databases: Projects (500 rows) and Tasks (50 rows), related both ways.
  projects = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Projects" })).json().database.id;
  tasks = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Tasks" })).json().database.id;
  const hours = await property(tasks, { name: "Hours", type: "number", config: {} });
  const amount = await property(projects, { name: "Amount", type: "number", config: {} });
  const status = await property(projects, { name: "Phase", type: "select", config: { options: [{ id: "a", name: "Draft", color: "gray" }, { id: "b", name: "Live", color: "green" }] } });
  const notes = await property(projects, { name: "Note", type: "text", config: {} });
  const due = await property(projects, { name: "Due", type: "date", config: {} });
  const done = await property(projects, { name: "Done", type: "checkbox", config: {} });
  const link = await property(projects, { name: "Tasks", type: "relation", twoWay: true, config: { databaseId: tasks } });
  const before = await property(projects, { name: "Blocked by", type: "relation", config: { databaseId: projects } });
  await property(projects, { name: "Double", type: "formula", config: { expression: 'prop("Amount") * 2' } });
  await property(projects, { name: "Task hours", type: "rollup", config: { relationPropertyId: link.id, targetPropertyId: hours.id, rollupFunction: "sum" } });
  const taskIds: string[] = [];
  for (let i = 0; i < TASKS; i++) taskIds.push((await boris.post(`/api/databases/${tasks}/rows`, { title: `Task ${i}`, values: { [hours.id]: i + 0.5 } })).json().row.id);
  const ids: string[] = [];
  for (let i = 0; i < PROJECTS; i++) {
    const values: Record<string, unknown> = { [amount.id]: i * 3, [notes.id]: `N${i}`, [status.id]: i % 2 ? "b" : "a", [done.id]: i % 3 === 0, [due.id]: { start: "2030-01-15" } };
    if (i < TASKS) values[link.id] = [taskIds[i]];
    if (i > 0 && i % 5 === 0) values[before.id] = [ids[i - 1]];
    ids.push((await boris.post(`/api/databases/${projects}/rows`, { title: `Project ${i}`, values })).json().row.id);
  }
  const view = (await boris.get(`/api/databases/${projects}`)).json().database.views[0].id;
  await boris.patch(`/api/databases/${projects}/views/${view}`, { config: { filters: [{ propertyId: status.id, operator: "is", value: "b" }], sorts: [{ propertyId: amount.id, direction: "desc" }] } });
  const constrained = await boris.put(`/api/databases/${projects}/unique-constraints`, { constraints: [{ propertyIds: [notes.id] }] });
  expect(constrained.statusCode, constrained.body).toBe(200);
}, 120_000);

afterAll(async () => {
  await app.close();
});

/** The export as the owner downloads it, then attached to a page so that it can be imported. */
async function exportAndAttach(databaseId: string, owner: Client = boris): Promise<{ attachmentId: string; bytes: Buffer }> {
  const res = await owner.get(`/api/databases/${databaseId}/export?format=whispmind`);
  expect(res.statusCode).toBe(200);
  expect(res.headers["content-type"]).toBe("application/zip");
  const bytes = res.rawPayload;
  return { attachmentId: await attachZip(bytes, owner), bytes };
}
/** A zip attached to a new page, so that it can be imported. */
async function attachZip(bytes: Buffer, owner: Client = boris): Promise<string> {
  const page = await owner.createPage(ws, "Exports");
  const ticket = (await owner.post(`/api/pages/${page}/upload-urls`, {})).json() as { url: string };
  const boundary = "----whispmind";
  const body = Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="export.zip"\r\nContent-Type: application/zip\r\n\r\n`), bytes, Buffer.from(`\r\n--${boundary}--\r\n`)]);
  const up = await app.inject({ method: "POST", url: `/api/uploads/${ticket.url.split("/api/uploads/")[1]}`, payload: body, headers: { "content-type": `multipart/form-data; boundary=${boundary}` } });
  expect(up.statusCode, up.body).toBe(200);
  return up.json().attachment.id as string;
}
/** The files of a zip, as text, by name. */
const unzipText = (bytes: Buffer) =>
  new Promise<Record<string, string>>((resolve, reject) =>
    yauzl.fromBuffer(bytes, { lazyEntries: true }, (err, zip) => {
      if (err || !zip) return reject(err);
      const out: Record<string, string> = {};
      zip.on("end", () => resolve(out));
      zip.on("entry", (entry: yauzl.Entry) =>
        zip.openReadStream(entry, (e, stream) => {
          if (e || !stream) return reject(e);
          const chunks: Buffer[] = [];
          stream.on("data", (c: Buffer) => chunks.push(c));
          stream.on("end", () => {
            out[entry.fileName] = Buffer.concat(chunks).toString("utf8");
            zip.readEntry();
          });
        }),
      );
      zip.readEntry();
    }),
  );
const importBody = (attachmentId: string, extra: Record<string, unknown> = {}) => ({ attachmentId, workspaceId: ws, parentId: null, ...extra });
const local = (url: string) => url.replace("http://localhost:3000", base);
const countPages = () => (app.db.$client.prepare("select count(*) as n from pages").get() as { n: number }).n;

describe("lossless database export and import", () => {
  it("imports an export as a new database with the same schema, values and relations", async () => {
    const { attachmentId } = await exportAndAttach(projects);
    const dry = await boris.post("/api/databases/import?dryRun=true", importBody(attachmentId));
    expect(dry.statusCode, dry.body).toBe(200);
    const pagesBefore = countPages();
    const res = await boris.post("/api/databases/import", importBody(attachmentId, { title: "Projects copy" }));
    expect(res.statusCode, res.body).toBe(200);
    const { report } = res.json();
    expect(report).toMatchObject({
      dryRun: false,
      counts: { properties: 11, views: 1, rows: PROJECTS, uniqueConstraints: 1 },
      relations: { missing: 0, oneWay: ["Tasks"] },
      dropped: { files: 0, people: 0, invalid: 0 },
      blocking: [],
    });
    expect(report.relations.inside).toBeGreaterThan(0);
    expect(report.relations.outside).toBe(TASKS);
    expect(countPages()).toBe(pagesBefore + 1 + PROJECTS);

    const original = await read(projects);
    const copy = await read(report.databaseId);
    // Same properties by name, in order, with the same types; new ids everywhere.
    expect(copy.properties.map((p) => [p.name, p.type])).toEqual(original.properties.map((p) => [p.name, p.type]));
    expect(copy.properties.some((p) => original.properties.some((o) => o.id === p.id))).toBe(false);
    expect(copy.rows).toHaveLength(PROJECTS);
    expect(copy.rows.some((r) => original.rows.some((o) => o.id === r.id))).toBe(false);
    expect(copy.views).toHaveLength(1);
    expect(copy.views[0]!.config.filters[0].propertyId).toBe(byName(copy, "Phase").id);
    expect(copy.views[0]!.config.sorts[0].propertyId).toBe(byName(copy, "Amount").id);
    expect(copy.uniqueConstraints).toMatchObject([{ propertyIds: [byName(copy, "Note").id] }]);

    // Every row: stored values and computed values (formula, rollup) are equal after recalculation; relations follow.
    const originalByTitle = new Map(original.rows.map((r) => [r.title, r]));
    const copyTitleOf = new Map(copy.rows.map((r) => [r.id, r.title]));
    const originalTitleOf = new Map(original.rows.map((r) => [r.id, r.title]));
    for (const row of copy.rows) {
      const source = originalByTitle.get(row.title)!;
      for (const name of ["Amount", "Phase", "Note", "Due", "Done", "Double", "Task hours", "Tasks"]) {
        expect(row.values[byName(copy, name).id], `${row.title} ${name}`).toEqual(source.values[byName(original, name).id]);
      }
      const blocked = (row.values[byName(copy, "Blocked by").id] as string[] | null) ?? [];
      const blockedSource = (source.values[byName(original, "Blocked by").id] as string[] | null) ?? [];
      expect(blocked.map((id) => copyTitleOf.get(id))).toEqual(blockedSource.map((id) => originalTitleOf.get(id)));
    }
    // The original is untouched, and Tasks still point at it only (the new relation is one-way).
    expect(await read(projects)).toEqual(original);
    const tasksNow = await read(tasks);
    const back = byName(tasksNow, "Projects");
    expect(tasksNow.rows.filter((r) => r.values[back.id]?.length).length).toBe(TASKS);
    expect(copy.properties.find((p) => p.name === "Tasks")!.config.twinPropertyId).toBeUndefined();
  }, 120_000);

  it("a dry run changes nothing and reports; a missing relation target is reported, never invented", async () => {
    const extra = (await boris.post(`/api/databases/${tasks}/rows`, { title: "Short-lived", values: {} })).json().row.id as string;
    const link = byName(await read(projects), "Tasks");
    const target = (await boris.post(`/api/databases/${projects}/rows`, { title: "Linked to a short-lived task", values: { [link.id]: [extra] } })).json().row.id as string;
    const { attachmentId } = await exportAndAttach(projects);
    expect((await boris.post(`/api/databases/${tasks}/rows/delete`, { ids: [extra] })).statusCode).toBe(200);
    const pagesBefore = countPages();
    const dry = await boris.post("/api/databases/import?dryRun=true", importBody(attachmentId));
    expect(countPages()).toBe(pagesBefore);
    expect(dry.json().report).toMatchObject({ dryRun: true, databaseId: null, relations: { missing: 1, missingSamples: [{ row: "Linked to a short-lived task", property: "Tasks", target: extra }] } });
    const applied = (await boris.post("/api/databases/import", importBody(attachmentId))).json().report;
    const copy = await read(applied.databaseId);
    const row = copy.rows.find((r) => r.title === "Linked to a short-lived task")!;
    expect(row.values[byName(copy, "Tasks").id] ?? null).toBeNull();
    await boris.post(`/api/databases/${projects}/rows/delete`, { ids: [target] });
  }, 120_000);

  it("refuses a file that is not an export, and import needs a database you can read and a place you can write", async () => {
    const page = await boris.createPage(ws, "Not an export");
    const ticket = (await boris.post(`/api/pages/${page}/upload-urls`, {})).json() as { url: string };
    const boundary = "----whispmind";
    const body = Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="x.zip"\r\nContent-Type: application/zip\r\n\r\n`), Buffer.from("not a zip"), Buffer.from(`\r\n--${boundary}--\r\n`)]);
    const up = await app.inject({ method: "POST", url: `/api/uploads/${ticket.url.split("/api/uploads/")[1]}`, payload: body, headers: { "content-type": `multipart/form-data; boundary=${boundary}` } });
    const bad = await boris.post("/api/databases/import?dryRun=true", importBody(up.json().attachment.id));
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toBe("bad_export_file");

    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.org", password: "alice-password" });
    const { attachmentId } = await exportAndAttach(tasks);
    // Alice cannot see the file, nor the database.
    expect((await alice.post("/api/databases/import?dryRun=true", importBody(attachmentId, { workspaceId: await alice.personalWorkspace() }))).statusCode).toBe(404);
    expect((await alice.get(`/api/databases/${tasks}/export?format=whispmind`)).statusCode).toBe(404);
  }, 60_000);

  it("lists files by reference with their SHA-256, never their bytes, and does not restore them", async () => {
    const db = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "With files" })).json().database.id as string;
    const files = await property(db, { name: "Scan", type: "file", config: {} });
    const row = (await boris.post(`/api/databases/${db}/rows`, { title: "Row with a file", values: {} })).json().row.id as string;
    const ticket = (await boris.post(`/api/pages/${row}/upload-urls`, {})).json() as { url: string };
    const content = Buffer.from("synthetic file content");
    const boundary = "----whispmind";
    const body = Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="scan.txt"\r\nContent-Type: text/plain\r\n\r\n`), content, Buffer.from(`\r\n--${boundary}--\r\n`)]);
    const up = await app.inject({ method: "POST", url: `/api/uploads/${ticket.url.split("/api/uploads/")[1]}`, payload: body, headers: { "content-type": `multipart/form-data; boundary=${boundary}` } });
    const attachment = up.json().attachment as { id: string };
    const set = await boris.patch(`/api/databases/${db}/rows/${row}`, { values: { [files.id]: [{ id: attachment.id, name: "scan.txt" }] } });
    expect(set.statusCode, set.body).toBe(200);

    const exported = await boris.get(`/api/databases/${db}/export?format=whispmind`);
    const entries = await unzipText(exported.rawPayload);
    expect(Object.keys(entries).sort()).toEqual(["database.json", "rows.jsonl"]);
    const meta = JSON.parse(entries["database.json"]!);
    expect(meta.format).toBe("whispmind-database/v1");
    expect(meta.files).toEqual([{ rowId: row, propertyId: files.id, attachmentId: attachment.id, name: "scan.txt", size: content.length, sha256: createHash("sha256").update(content).digest("hex") }]);
    expect(entries["rows.jsonl"]).not.toContain("synthetic file content");

    const { attachmentId } = await exportAndAttach(db);
    const report = (await boris.post("/api/databases/import", importBody(attachmentId))).json().report;
    expect(report.dropped.files).toBe(1);
    const copy = await read(report.databaseId);
    expect(copy.rows).toHaveLength(1);
    expect(copy.rows[0]!.values[byName(copy, "Scan").id] ?? null).toBeNull();
  });

  it("blocks an import whose relation targets another database that is gone", async () => {
    const solo = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Solo" })).json().database.id as string;
    const gone = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Gone soon" })).json().database.id as string;
    await property(solo, { name: "Link", type: "relation", config: { databaseId: gone } });
    const { attachmentId } = await exportAndAttach(solo);
    await boris.delete(`/api/pages/${gone}/permanent`);
    app.db.$client.prepare("delete from pages where id = ?").run(gone);
    const res = await boris.post("/api/databases/import?dryRun=true", importBody(attachmentId));
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: "import_blocked", details: { report: { blocking: [expect.stringContaining("Link")] } } });
  });

  it("still answers format=nootion and imports exports named nootion-database/v1, from before the rename", async () => {
    const db = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Carnet" })).json().database.id as string;
    const note = await property(db, { name: "Note", type: "text", config: {} });
    for (const title of ["Un", "Deux"]) await boris.post(`/api/databases/${db}/rows`, { title, values: { [note.id]: title.toLowerCase() } });
    const legacy = await boris.get(`/api/databases/${db}/export?format=nootion`);
    expect(legacy.statusCode).toBe(200);
    expect(legacy.headers["content-type"]).toBe("application/zip");
    const entries = await unzipText(legacy.rawPayload);
    const meta = JSON.parse(entries["database.json"]!);
    expect(meta.format).toBe("whispmind-database/v1");

    // The same export as Nootion wrote it: only the format's name differs.
    const zip = new yazl.ZipFile();
    zip.addBuffer(Buffer.from(JSON.stringify({ ...meta, format: "nootion-database/v1" })), "database.json");
    zip.addBuffer(Buffer.from(entries["rows.jsonl"]!), "rows.jsonl");
    zip.end();
    const res = await boris.post("/api/databases/import", importBody(await attachZip(await buffer(zip.outputStream))));
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().report).toMatchObject({ format: "nootion-database/v1", blocking: [] });
    const original = await read(db);
    const copy = await read(res.json().report.databaseId);
    const notes = (d: { properties: Prop[]; rows: Row[] }) => d.rows.map((r) => [r.title, r.values[byName(d, "Note").id]]).sort();
    expect(notes(copy)).toEqual(notes(original));
  });

  it("keeps only the valid views of a file, and never a view that names a row of another database", async () => {
    const other = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Elsewhere" })).json().database.id as string;
    const secret = (await boris.post(`/api/databases/${other}/rows`, { title: "Secret row" })).json().row.id as string;
    const db = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Views" })).json().database.id as string;
    const link = await property(db, { name: "Link", type: "relation", config: { databaseId: other } });
    const entries = await unzipText((await boris.get(`/api/databases/${db}/export?format=whispmind`)).rawPayload);
    const meta = JSON.parse(entries["database.json"]!);
    meta.views = [
      { id: "v1", name: "Board", type: "board", config: {} },
      { id: "v2", name: "Unknown type", type: "spreadsheet", config: {} },
      { id: "v3", name: "Bad settings", type: "table", config: { filters: "everything" } },
      { id: "v4", name: "Names a row", type: "table", config: { filters: [{ propertyId: link.id, operator: "contains_id", value: secret }] } },
    ];
    const zip = new yazl.ZipFile();
    zip.addBuffer(Buffer.from(JSON.stringify(meta)), "database.json");
    zip.addBuffer(Buffer.from(entries["rows.jsonl"] ?? ""), "rows.jsonl");
    zip.end();
    const res = await boris.post("/api/databases/import", importBody(await attachZip(await buffer(zip.outputStream))));
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().report.counts.views).toBe(1);
    const copy = await read(res.json().report.databaseId);
    expect(copy.views.map((v) => v.name)).toEqual(["Board"]);
    expect(JSON.stringify(copy.views)).not.toContain(secret);
  });
});

describe("the settings of the columns of an import", () => {
  /** An export of a new database whose columns are then given the settings of `change`, as a file to import. */
  async function crafted(change: (props: Prop[], meta: { database: { id: string } }) => void, unique: (props: Prop[]) => string[] = () => []) {
    const db = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Settings" })).json().database.id as string;
    const options = [{ id: "low", name: "Low", color: "gray" }, { id: "high", name: "High", color: "red" }];
    await property(db, { name: "Level", type: "select", config: { options } });
    await property(db, { name: "Code", type: "text", config: {} });
    await property(db, { name: "Owner", type: "person", config: {} });
    await property(db, { name: "Count", type: "number", config: {} });
    const entries = await unzipText((await boris.get(`/api/databases/${db}/export?format=whispmind`)).rawPayload);
    const meta = JSON.parse(entries["database.json"]!);
    change(meta.properties, meta);
    meta.uniqueConstraints = [{ propertyIds: unique(meta.properties), caseInsensitive: true, trim: true }].filter((c) => c.propertyIds.length);
    const zip = new yazl.ZipFile();
    zip.addBuffer(Buffer.from(JSON.stringify(meta)), "database.json");
    zip.addBuffer(Buffer.from(entries["rows.jsonl"] ?? ""), "rows.jsonl");
    zip.end();
    return attachZip(await buffer(zip.outputStream));
  }
  const named = (props: Prop[], name: string) => props.find((p) => p.name === name)!;

  it("keeps the defaults that fit and drops the others, as the app would refuse them", async () => {
    const attachmentId = await crafted(
      (props) => {
        named(props, "Level").config.default = "high";
        named(props, "Owner").config.default = { kind: "creator" };
        named(props, "Count").config.default = "many";
        named(props, "Code").config.default = "X-1";
      },
      (props) => [named(props, "Code").id],
    );
    const res = await boris.post("/api/databases/import", importBody(attachmentId));
    expect(res.statusCode, res.body).toBe(200);
    const copy = await read(res.json().report.databaseId);
    expect(byName(copy, "Level").config.default).toBe("high");
    expect(byName(copy, "Owner").config.default).toEqual({ kind: "creator" });
    // A number column can't hold "many", and Code must stay unique.
    expect(byName(copy, "Count").config).not.toHaveProperty("default");
    expect(byName(copy, "Code").config).not.toHaveProperty("default");
    expect(copy.uniqueConstraints).toHaveLength(1);
    // A new row gets the defaults kept.
    const row = (await boris.post(`/api/databases/${res.json().report.databaseId}/rows`, { title: "New" })).json().row as Row;
    expect(row.values[byName(copy, "Level").id]).toBe("high");
    expect(row.values[byName(copy, "Owner").id]).toEqual([await boris.id()]);
  });

  it("leaves out settings it doesn't know and refuses settings it can't read", async () => {
    const unknown = await crafted((props) => {
      named(props, "Code").config.colour = "blue";
    });
    const res = await boris.post("/api/databases/import", importBody(unknown));
    expect(res.statusCode, res.body).toBe(200);
    expect(byName(await read(res.json().report.databaseId), "Code").config).not.toHaveProperty("colour");

    const broken = await crafted((props) => {
      named(props, "Level").config.options = "everything";
    });
    const before = countPages();
    const refused = await boris.post("/api/databases/import", importBody(broken));
    expect(refused.statusCode).toBe(400);
    expect(refused.json()).toMatchObject({ error: "import_blocked", details: { report: { blocking: [expect.stringContaining("Level")] } } });
    expect(countPages()).toBe(before);
  });

  it("drops a button's steps that notify people from an import made with a token", async () => {
    const steps = [
      { type: "update_row", values: {} },
      { type: "notify", to: [{ kind: "runner" }], title: "Done" },
    ];
    const withButton = () =>
      crafted((props) => {
        props.push({ id: "button-1", name: "Finish", type: "button", config: { button: { label: "Finish", steps } } });
      });
    const kinds = async (databaseId: string) => (byName(await read(databaseId), "Finish").config.button.steps as { type: string }[]).map((s) => s.type);
    const inApp = await boris.post("/api/databases/import", importBody(await withButton()));
    expect(inApp.statusCode, inApp.body).toBe(200);
    expect(await kinds(inApp.json().report.databaseId)).toEqual(["update_row", "notify"]);
    const bearer = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null })).json().token as string;
    const scripted = await new Client(app).request("POST", "/api/databases/import", importBody(await withButton()), { authorization: `Bearer ${bearer}` });
    expect(scripted.statusCode, scripted.body).toBe(200);
    expect(await kinds(scripted.json().report.databaseId)).toEqual(["update_row"]);
  });

  it("leaves out a button's steps that reach outside the token's spaces, and says so", async () => {
    // Everything of the test is in Boris's own space, which this token doesn't cover: only the file is attached in Team.
    const team = (await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    const inside = (await boris.post("/api/databases", { workspaceId: team, parentId: null, title: "Inside" })).json().database.id as string;
    // A database there that itself leads outside, for a formula to follow.
    const outward = await property(inside, { name: "Outward", type: "relation", config: { databaseId: tasks } });
    const level = await property(projects, { name: "Level", type: "select", config: { options: [{ id: "h", name: "High", color: "gray" }] } });
    const view = (await boris.get(`/api/databases/${tasks}`)).json().database.views[0].id as string;
    const update = (text: string) => ({ type: "update_row", values: { code: text } });
    const kept = [
      { type: "add_row", databaseId: inside, values: {}, open: false },
      update('{{= prop("Code")}} {{= prop("Inside")}} {{row.Code}}'),
      { type: "update_row", values: { inside: "x" } },
      { type: "webhook", url: "https://hooks.example.com/" },
    ];
    const left = [
      { type: "add_row", databaseId: projects, values: {}, open: false },
      { type: "add_row", databaseId: randomUUID(), values: {}, open: false },
      { type: "append_page", pageId: tasks, content: "x" },
      { type: "add_row", databaseId: inside, values: { [outward.id]: "x" }, open: false },
      update(`{{calc.${view}.count_all}}`),
      update('{{= prop("Inside").map(current.prop("Outward")).join()}}'),
    ];
    const file = () =>
      crafted((props, meta) => {
        props.push({ id: "inside", name: "Inside", type: "relation", config: { databaseId: inside } });
        // Rows for the database of the file itself go into the new one.
        const own = { type: "add_row", databaseId: meta.database.id, values: { code: "x" }, open: false };
        props.push({ id: "pick", name: "Pick", type: "select", config: { options: [{ id: "o1", name: "One", color: "gray" }] } });
        const asks = (label: string, databaseId: string, propertyId: string, more: object = {}) => ({ id: label, label, type: "select", required: true, source: { databaseId, propertyId }, ...more });
        // The choices of its questions come from the file itself, from elsewhere, and by a relation that leads elsewhere.
        const fields = [asks("own", meta.database.id, "pick"), asks("stored", projects, level.id, { options: ["High"] }), asks("rows", inside, outward.id)];
        props.push({ id: "button-1", name: "Finish", type: "button", config: { button: { label: "Finish", form: { fields }, steps: [left[0], own, ...kept, ...left.slice(1)] } } });
        props.push({ id: "button-2", name: "Fine", type: "button", config: { button: { label: "Fine", steps: kept } } });
      });
    const bearer = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [team], readOnly: false, expiresInDays: null })).json().token as string;
    const both = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [team, ws], readOnly: false, expiresInDays: null })).json().token as string;
    const attachmentId = await file();
    // The file is where the token reaches it.
    const moved = await boris.createPage(team, "Exports");
    app.db.update(attachments).set({ pageId: moved }).where(eq(attachments.id, attachmentId)).run();
    const load = async (auth: string | null, dryRun = false) => {
      const url = `/api/databases/import${dryRun ? "?dryRun=true" : ""}`;
      const body = { attachmentId, workspaceId: team, parentId: null };
      const res = auth ? await new Client(app).request("POST", url, body, { authorization: `Bearer ${auth}` }) : await boris.post(url, body);
      expect(res.statusCode, res.body).toBe(200);
      return res.json().report as { databaseId: string; dropped: { steps: number; choices: number; stepColumns: string[] } };
    };
    const sourcesOf = async (databaseId: string) =>
      (byName(await read(databaseId), "Finish").config.button.form.fields as { source?: { databaseId: string }; options?: string[]; required: boolean }[]).map((f) => [f.source?.databaseId ?? f.options ?? null, f.required]);
    const stepsOf = async (databaseId: string, name = "Finish") => byName(await read(databaseId), name).config.button.steps as { type: string; databaseId?: string }[];

    const before = countPages();
    expect((await load(bearer, true)).dropped).toMatchObject({ steps: left.length, choices: 2, stepColumns: ["Finish"] });
    expect(countPages()).toBe(before);
    const scripted = await load(bearer);
    expect(scripted.dropped).toMatchObject({ steps: left.length, stepColumns: ["Finish"] });
    const steps = await stepsOf(scripted.databaseId);
    expect(steps.map((s) => s.type)).toEqual(["add_row", "add_row", "update_row", "update_row", "webhook"]);
    expect(steps.slice(0, 2).map((s) => s.databaseId)).toEqual([scripted.databaseId, inside]);
    expect(await stepsOf(scripted.databaseId, "Fine")).toHaveLength(kept.length);
    expect(await sourcesOf(scripted.databaseId)).toEqual([[scripted.databaseId, true], [["High"], true], [null, false]]);
    // A step that names what is nowhere has no place in the spaces of any token.
    expect((await load(both)).dropped).toMatchObject({ steps: 1, choices: 0, stepColumns: ["Finish"] });

    const inApp = await load(null);
    expect(inApp.dropped).toMatchObject({ steps: 0, choices: 0, stepColumns: [] });
    expect(await stepsOf(inApp.databaseId)).toHaveLength(1 + kept.length + left.length);
    expect(await sourcesOf(inApp.databaseId)).toEqual([[inApp.databaseId, true], [projects, true], [inside, true]]);
  });
});

describe("single-use download addresses", () => {
  it("serves the file once, to anyone holding the address, and needs viewer access to issue it", async () => {
    const issued = await boris.post(`/api/databases/${tasks}/export-urls`, {});
    expect(issued.statusCode).toBe(200);
    const { url, filename } = issued.json() as { url: string; filename: string };
    expect(filename).toMatch(/^Tasks .*\.zip$/);
    const path = url.replace("http://localhost:3000", "");
    // No cookie, no token: the secret is the only credential.
    const first = await app.inject({ method: "GET", url: path });
    expect(first.statusCode).toBe(200);
    expect(first.headers["content-type"]).toBe("application/zip");
    expect(first.rawPayload.subarray(0, 2).toString()).toBe("PK");
    expect((await app.inject({ method: "GET", url: path })).statusCode).toBe(404);
    expect((await app.inject({ method: "GET", url: "/api/downloads/not-a-secret" })).statusCode).toBe(404);

    // An address that expired never works.
    const second = (await boris.post(`/api/databases/${tasks}/export-urls`, { expiresInSeconds: 30 })).json().url.replace("http://localhost:3000", "");
    app.db.$client.prepare("update download_tickets set expires_at = ?").run(Date.now() - 1000);
    expect((await app.inject({ method: "GET", url: second })).statusCode).toBe(404);

    // Without viewer access there is no address, and an address stops at the rights its issuer has now.
    const alice = await inviteUser(app, boris, { name: "Bea", email: "bea@example.org", password: "bea-password-1" });
    expect((await alice.post(`/api/databases/${tasks}/export-urls`, {})).statusCode).toBe(404);
    await boris.put(`/api/pages/${tasks}/shares`, { userId: await alice.id(), role: "viewer" });
    const third = (await alice.post(`/api/databases/${tasks}/export-urls`, {})).json().url.replace("http://localhost:3000", "");
    await boris.delete(`/api/pages/${tasks}/shares/${await alice.id()}`);
    expect((await app.inject({ method: "GET", url: third })).statusCode).toBe(404);
  });
});

describe("through MCP", () => {
  async function connect(readOnly: boolean) {
    const bearer = (await boris.post("/api/tokens", { name: "Claude", workspaceIds: [ws], readOnly, expiresInDays: null })).json().token as string;
    const client = new McpClient({ name: "test", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${bearer}` } } }));
    return client;
  }
  const call = async (client: McpClient, name: string, args: Record<string, unknown> = {}) => {
    const res = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    return { error: res.isError ?? false, text: res.content[0]!.text, json: () => JSON.parse(res.content[0]!.text) };
  };

  it("exports through a download URL and imports from an upload URL, without a file in a message", async () => {
    const client = await connect(false);
    try {
      const made = await call(client, "create_database_export", { databaseId: tasks });
      expect(made.error, made.text).toBe(false);
      const file = await fetch(local(made.json().url));
      expect(file.status).toBe(200);
      const bytes = Buffer.from(await file.arrayBuffer());
      const page = (await call(client, "create_page", { spaceId: ws, title: "Transfer" })).json().id as string;
      const upload = (await call(client, "create_upload_url", { pageId: page })).json() as { url: string };
      const form = new FormData();
      form.append("file", new Blob([bytes], { type: "application/zip" }), "export.zip");
      const sent = await fetch(local(upload.url), { method: "POST", body: form });
      expect(sent.status).toBe(200);
      const attachmentId = ((await sent.json()) as { attachment: { id: string } }).attachment.id;
      const dry = await call(client, "import_database", { attachmentId, spaceId: ws, dryRun: true });
      expect(dry.error, dry.text).toBe(false);
      expect(dry.json().report).toMatchObject({ dryRun: true, counts: { rows: TASKS }, relations: { outside: TASKS } });
      const done = (await call(client, "import_database", { attachmentId, spaceId: ws, title: "Tasks restored" })).json().report;
      const copy = await read(done.databaseId);
      expect(copy.rows).toHaveLength(TASKS);
      expect(copy.rows.map((r) => r.title).sort()).toEqual((await read(tasks)).rows.filter((r) => /^Task \d+$/.test(r.title)).map((r) => r.title).sort());
      expect((await call(client, "import_database", { attachmentId: "nope", spaceId: ws })).error).toBe(true);
    } finally {
      await client.close();
    }
  }, 60_000);

  it("lets a read-only token ask for an export address but not import", async () => {
    const client = await connect(true);
    try {
      expect((await call(client, "create_database_export", { databaseId: tasks })).error).toBe(false);
      const names = (await client.listTools()).tools.map((t) => t.name);
      expect(names).toContain("create_database_export");
      expect(names).not.toContain("import_database");
    } finally {
      await client.close();
    }
  });
});
