import { createHash, randomUUID } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { CALL_BYTE_BUDGET, hostAllowed, importedAttachmentId, setImportBudgetsForTests } from "../src/image-import.js";
import { attachments, imageImports, instanceSettings, pages } from "../src/db/schema.js";
import { avifExtension } from "../src/images.js";
import { fileStore } from "../src/files.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

const PNG = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex");
/** The start of an ISO media file: an `ftyp` box with a major brand, `avif` for an AVIF image. */
const ftyp = (brand: string) => Buffer.concat([Buffer.from([0, 0, 0, 0x1c]), Buffer.from(`ftyp${brand}`), Buffer.alloc(4), Buffer.from("avifmif1miaf")]);
const AVIF = ftyp("avif");
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c();
});

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(check: () => boolean | Promise<boolean>, what: string) {
  for (let i = 0; i < 200; i++) {
    if (await check()) return;
    await pause(10);
  }
  throw new Error(`Still waiting for ${what}`);
}

/**
 * A stand-in image host: counts requests, serves PNGs, an AVIF and a HEIC image, a text file, a PNG of 129 bytes, an
 * oversized file, a PNG whose connection breaks off midway and redirections. `/slow/…` waits until `open()` (and
 * again after `hold()`).
 */
async function imageHost() {
  const hits: string[] = [];
  let origin = "";
  let held: (() => void)[] = [];
  let holding = true;
  const server = http.createServer((req, res) => {
    const p = new URL(req.url ?? "/", "http://x").pathname;
    hits.push(req.url ?? "/");
    const png = () => {
      res.writeHead(200, { "content-type": "image/png" });
      res.end(PNG);
    };
    if (p.startsWith("/img/")) return png();
    if (p.startsWith("/slow/")) return holding ? void held.push(png) : png();
    if (p === "/pic.avif" || p === "/pic.heic") {
      res.writeHead(200, { "content-type": p === "/pic.avif" ? "image/avif" : "image/heic" });
      return res.end(p === "/pic.avif" ? AVIF : ftyp("heic"));
    }
    if (p === "/text.png") {
      res.writeHead(200, { "content-type": "image/png" });
      return res.end("<html>no</html>");
    }
    if (p === "/medium.png") {
      res.writeHead(200, { "content-type": "image/png" });
      return res.end(Buffer.concat([PNG, Buffer.alloc(100)]));
    }
    if (p === "/cut.png") {
      // The start of a PNG, of 1000 bytes more announced, then the connection closes.
      res.writeHead(200, { "content-type": "image/png", "content-length": String(PNG.length + 1000) });
      return void res.write(PNG, () => res.socket?.destroy());
    }
    if (p === "/big.png") {
      res.writeHead(200, { "content-type": "image/png" });
      return res.end(Buffer.concat([PNG, Buffer.alloc(1024 * 1024)]));
    }
    // To the same server under another name, then to the local network on the usual port.
    if (p === "/hop.png") {
      res.writeHead(302, { location: `${origin.replace("127.0.0.1", "localhost")}/img/redirected.png` });
      return res.end();
    }
    if (p === "/private.png") {
      res.writeHead(302, { location: "http://localhost/img/x.png" });
      return res.end();
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  cleanups.push(
    () =>
      new Promise((r) => {
        for (const send of held.splice(0)) send();
        server.closeAllConnections();
        server.close(() => r());
      }),
  );
  return {
    origin,
    hits,
    waitFor: (n: number) => until(() => hits.length >= n, `${n} requests`),
    open() {
      holding = false;
      for (const send of held.splice(0)) send();
    },
    hold() {
      holding = true;
      held = [];
    },
  };
}

/**
 * A server with image imports on (unless `on: false`), a database with a file column "Images" and a text column "Note".
 * Without `local: false`, the stand-in host counts as public (buildApp's testPrivateOrigins, for tests only).
 */
async function fixture(opts: { on?: boolean; local?: boolean } = {}) {
  const host = await imageHost();
  const local = opts.local === false ? {} : { testPrivateOrigins: [host.origin, host.origin.replace("127.0.0.1", "localhost")] };
  const app = await makeApp(undefined, { MAX_UPLOAD_MB: "1" }, local);
  cleanups.push(() => app.close());
  const admin = await setupAdmin(app);
  const adminId = await admin.id();
  const space = await admin.personalWorkspace();
  if (opts.on !== false) expect((await admin.put("/api/admin/settings", { imageImports: true })).statusCode).toBe(200);
  const database = (await admin.post("/api/databases", { workspaceId: space, parentId: null, title: "Synthetic items" })).json().database;
  const databaseId = database.id as string;
  const property = async (name: string, type: string) => (await admin.post(`/api/databases/${databaseId}/properties`, { name, type })).json().property.id as string;
  const file = await property("Images", "file");
  const note = await property("Note", "text");
  const row = async (title = "Item") => (await admin.post(`/api/databases/${databaseId}/rows`, { title, values: {} })).json().row.id as string;
  const send = (items: unknown[], c: Client = admin) => c.post(`/api/databases/${databaseId}/image-imports`, { items });
  const token = async (readOnly = false, workspaceIds = [space]) =>
    (await admin.post("/api/tokens", { name: readOnly ? "Reader" : "Writer", workspaceIds, readOnly, expiresInDays: null })).json().token as string;
  const sendAs = (bearer: string, items: unknown[]) =>
    app.inject({ method: "POST", url: `/api/databases/${databaseId}/image-imports`, headers: { authorization: `Bearer ${bearer}` }, payload: { items } });
  const cell = async (rowId: string) => ((await admin.get(`/api/databases/${databaseId}/rows/${rowId}`)).json().row.values[file] ?? []) as { id: string; name: string }[];
  const values = async (rowId: string) => (await admin.get(`/api/databases/${databaseId}/rows/${rowId}`)).json().row.values as Record<string, unknown>;
  const idOf = (rowId: string, key: string) => importedAttachmentId(app.config.appSecret, adminId, rowId, key);
  const stored = (id: string) => fileStore(app.config.dataDir).size(id);
  /** A cell as stored, also for a row in the trash. */
  const rawCell = (rowId: string, propertyId: string) => app.db.select({ props: pages.props }).from(pages).where(eq(pages.id, rowId)).get()?.props?.[propertyId];
  const claimOf = (id: string) => app.db.select().from(imageImports).where(eq(imageImports.id, id)).get();
  return { app, admin, adminId, space, host, databaseId, file, note, row, send, token, sendAs, cell, values, idOf, stored, rawCell, claimOf };
}

type Result = { status: string; code?: string; retryable?: boolean; attachmentId?: string };
const codes = (res: { json(): { results: Result[] } }) => res.json().results.map((r) => r.code ?? r.status);

async function connect(base: string, bearer: string) {
  const client = new McpClient({ name: "synthetic", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${bearer}` } } }));
  cleanups.push(() => client.close());
  return client;
}

describe("importing images from addresses", () => {
  it("is off until an administrator turns it on: refused, and no MCP tool", async () => {
    const f = await fixture({ on: false });
    const row = await f.row();
    const item = { rowId: row, url: `${f.host.origin}/img/a.png`, operationKey: "k" };
    const off = await f.send([item]);
    expect(off.statusCode).toBe(403);
    expect(off.json().error).toBe("image_imports_off");
    expect(off.json().message).toContain("Administration");
    expect(f.host.hits).toEqual([]);
    expect((await f.admin.get("/api/admin/settings")).json().settings).toMatchObject({ imageImports: false, imageImportHosts: [] });
    const base = await f.app.listen({ port: 0, host: "127.0.0.1" });
    const writer = await connect(base, await f.token());
    expect((await writer.listTools()).tools.map((t) => t.name)).not.toContain("import_images_from_urls");

    expect((await f.admin.put("/api/admin/settings", { imageImports: true })).statusCode).toBe(200);
    expect((await f.send([item])).json().summary).toEqual({ attached: 1 });
    // A settings row the server can't read leaves them off.
    f.app.db.update(instanceSettings).set({ config: { imageImports: true, imageImportHosts: "not a list" } }).run();
    expect((await f.send([{ ...item, operationKey: "j" }])).statusCode).toBe(403);
  });

  it("attaches images to rows and file cells, reports each failure, and never downloads a repeat twice", async () => {
    const f = await fixture();
    const [a, b, c] = [await f.row("A"), await f.row("B"), await f.row("C")];
    const res = await f.send([
      { rowId: a, url: `${f.host.origin}/img/one.png`, propertyId: "Images", operationKey: "k1" },
      { rowId: b, url: `${f.host.origin}/img/two.png`, operationKey: "k2", name: "Front" },
      { rowId: c, url: `${f.host.origin}/text.png`, propertyId: f.file, operationKey: "k3" },
      { rowId: c, url: `${f.host.origin}/big.png`, propertyId: f.file, operationKey: "k4" },
      { rowId: c, url: `${f.host.origin}/missing.png`, propertyId: f.file, operationKey: "k5" },
      { rowId: c, url: "ftp://example.org/x.png", operationKey: "k6" },
      { rowId: c, url: `${f.host.origin}/img/x.png`, propertyId: f.note, operationKey: "k7" },
      { rowId: c, url: `${f.host.origin}/img/x.png`, propertyId: "Nope", operationKey: "k8" },
    ]);
    expect(res.statusCode).toBe(200);
    const { results, summary } = res.json();
    expect(summary).toEqual({ attached: 2, failed: 3, rejected: 3 });
    expect(codes(res)).toEqual(["attached", "attached", "not_an_image", "too_large", "download_failed", "invalid_url", "not_a_file_property", "unknown_property"]);
    expect(results[4].retryable).toBe(true);
    expect(results[2].retryable).toBe(false);
    expect(results[0].attachmentId).toBe(f.idOf(a, "k1"));
    expect(await f.cell(a)).toEqual([{ id: results[0].attachmentId, name: "one.png" }]);
    expect(await f.cell(b)).toEqual([]);
    expect((await f.admin.get(`/api/attachments/${results[1].attachmentId}`)).statusCode).toBe(200);
    // Nothing of a refused download stays.
    expect(await f.stored(f.idOf(c, "k3"))).toBeNull();

    // The same keys again: nothing is downloaded, nothing is duplicated.
    const before = f.host.hits.length;
    const again = await f.send([
      { rowId: a, url: `${f.host.origin}/img/one.png`, propertyId: "Images", operationKey: "k1" },
      { rowId: b, url: `${f.host.origin}/img/two.png`, operationKey: "k2" },
    ]);
    expect(again.json().results.map((r: Result) => [r.status, r.attachmentId])).toEqual([
      ["replayed", results[0].attachmentId],
      ["replayed", results[1].attachmentId],
    ]);
    expect(f.host.hits.length).toBe(before);
    expect(await f.cell(a)).toHaveLength(1);
    // A new key on the same row adds a second file; an image attached without a cell can still be put in one later.
    const more = await f.send([
      { rowId: a, url: `${f.host.origin}/img/three.png`, propertyId: "Images", operationKey: "k9" },
      { rowId: b, url: `${f.host.origin}/img/two.png`, propertyId: "Images", operationKey: "k2" },
    ]);
    expect(more.json().summary).toEqual({ attached: 1, replayed: 1 });
    expect(await f.cell(a)).toHaveLength(2);
    expect(await f.cell(b)).toEqual([{ id: results[1].attachmentId, name: "Front.png" }]);
  });

  it("names files from the address, escapes decoded when they are valid", async () => {
    const f = await fixture();
    const row = await f.row();
    const res = await f.send([
      { rowId: row, url: `${f.host.origin}/img/caf%C3%A9.png?size=large`, propertyId: f.file, operationKey: "good" },
      { rowId: row, url: `${f.host.origin}/img/caf%E9%.png`, propertyId: f.file, operationKey: "bad" },
    ]);
    expect(res.json().summary).toEqual({ attached: 2 });
    expect((await f.cell(row)).map((file) => file.name).sort()).toEqual(["caf%E9%.png", "café.png"]);
    // The query string is part of the address fetched.
    expect(f.host.hits).toContain("/img/caf%C3%A9.png?size=large");
  });

  it("takes 100 images in one call, and refuses 101 or a repeated key", async () => {
    const f = await fixture();
    const rows = await Promise.all(Array.from({ length: 100 }, (_, i) => f.row(`Row ${i}`)));
    const items = rows.map((rowId, i) => ({ rowId, url: `${f.host.origin}/img/${i}.png`, propertyId: f.file, operationKey: `sku-${i}` }));
    const res = await f.send(items);
    expect(res.json().summary).toEqual({ attached: 100 });
    expect(f.host.hits).toHaveLength(100);
    expect(await f.cell(rows[99]!)).toHaveLength(1);
    expect((await f.send([...items, items[0]!])).statusCode).toBe(400);
    const repeated = await f.send([items[0]!, items[0]!]);
    expect(repeated.statusCode).toBe(400);
    expect(repeated.json().error).toBe("duplicate_operation_key");
  });

  it("runs every item over a real connection", async () => {
    const f = await fixture();
    const base = await f.app.listen({ port: 0, host: "127.0.0.1" });
    const rows = await Promise.all(Array.from({ length: 9 }, (_, i) => f.row(`Row ${i}`)));
    const items = rows.map((rowId, i) => ({ rowId, url: `${f.host.origin}/img/${i}.png`, propertyId: f.file, operationKey: `k${i}` }));
    const res = await fetch(`${base}/api/databases/${f.databaseId}/image-imports`, {
      method: "POST",
      headers: { authorization: `Bearer ${await f.token()}`, "content-type": "application/json" },
      body: JSON.stringify({ items }),
    });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { summary: unknown }).summary).toEqual({ attached: 9 });
    expect(f.host.hits).toHaveLength(9);
  });

  it("starts nothing more once the caller has gone, over HTTP or over MCP", async () => {
    const f = await fixture();
    const base = await f.app.listen({ port: 0, host: "127.0.0.1" });
    const bearer = await f.token();
    const rows = await Promise.all(Array.from({ length: 8 }, (_, i) => f.row(`Row ${i}`)));
    const items = (prefix: string) => rows.map((rowId, i) => ({ rowId, url: `${f.host.origin}/slow/${prefix}${i}.png`, operationKey: `${prefix}${i}` }));
    const attached = () => f.app.db.select().from(attachments).all().length;

    const stop = new AbortController();
    const call = fetch(`${base}/api/databases/${f.databaseId}/image-imports`, {
      method: "POST",
      headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
      body: JSON.stringify({ items: items("http") }),
      signal: stop.signal,
    }).catch(() => null);
    await f.host.waitFor(4);
    stop.abort();
    await call;
    await pause(200);
    f.host.open();
    // The four downloads under way end; the others never start.
    await until(() => attached() === 4, "the downloads under way");
    await pause(200);
    expect(f.host.hits).toHaveLength(4);
    expect(attached()).toBe(4);

    f.host.hold();
    const agent = await connect(base, bearer);
    const tool = agent.callTool({ name: "import_images_from_urls", arguments: { databaseId: f.databaseId, items: items("mcp") } }).catch(() => null);
    await f.host.waitFor(8);
    await agent.close();
    await tool;
    await pause(200);
    f.host.open();
    await until(() => attached() === 8, "the downloads under way");
    await pause(200);
    expect(f.host.hits).toHaveLength(8);
  });

  // Guests are refused before any of this (guests.test.ts).
  it("keeps each row's own rights: locked, trashed and template rows, other databases, people who cannot edit", async () => {
    const f = await fixture();
    const locked = await f.row("Locked");
    await f.admin.patch(`/api/pages/${locked}`, { locked: true });
    const trashed = await f.row("Trashed");
    await f.admin.delete(`/api/pages/${trashed}`);
    const template = (await f.admin.post(`/api/databases/${f.databaseId}/templates`)).json().template.id as string;
    const other = (await f.admin.post("/api/databases", { workspaceId: f.space, parentId: null, title: "Other" })).json().database.id as string;
    const foreign = (await f.admin.post(`/api/databases/${other}/rows`, { values: {} })).json().row.id as string;
    const open = await f.row("Open");
    const item = (rowId: string, key: string) => ({ rowId, url: `${f.host.origin}/img/${key}.png`, operationKey: key });
    const res = await f.send([item(locked, "a"), item(trashed, "b"), item(template, "c"), item(foreign, "d"), item(open, "e"), item("missing", "f")]);
    expect(codes(res)).toEqual(["locked", "not_found", "not_found", "not_found", "attached", "not_found"]);
    expect(f.host.hits).toEqual(["/img/e.png"]);

    const alice = await inviteUser(f.app, f.admin, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    expect((await f.send([item(open, "g")], alice)).statusCode).toBe(404);
    // A read-only token, and a token for another space.
    const readOnly = await f.sendAs(await f.token(true), [item(open, "h")]);
    expect(readOnly.statusCode).toBe(403);
    const team = (await f.admin.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    expect((await f.sendAs(await f.token(false, [team]), [item(open, "i")])).statusCode).toBe(404);
    // A database in the trash takes nothing.
    await f.admin.delete(`/api/pages/${f.databaseId}`);
    expect((await f.send([item(open, "j")])).statusCode).toBe(404);
    expect(f.host.hits).toEqual(["/img/e.png"]);
  });

  it("checks the row again once the image is downloaded, and keeps nothing when it changed", async () => {
    const f = await fixture();
    const row = await f.row();
    const item = { rowId: row, url: `${f.host.origin}/slow/a.png`, propertyId: f.file, operationKey: "k" };
    const call = f.send([item]);
    await f.host.waitFor(1);
    expect((await f.admin.patch(`/api/pages/${row}`, { locked: true })).statusCode).toBe(200);
    f.host.open();
    expect((await call).json().results[0]).toMatchObject({ status: "rejected", code: "locked" });
    expect(await f.cell(row)).toEqual([]);
    expect(await f.stored(f.idOf(row, "k"))).toBeNull();
    expect((await f.admin.get(`/api/attachments/${f.idOf(row, "k")}`)).statusCode).toBe(404);
    // Unlocked, the same key downloads again.
    await f.admin.patch(`/api/pages/${row}`, { locked: false });
    expect((await f.send([item])).json().results[0]).toMatchObject({ status: "attached", attachmentId: f.idOf(row, "k") });
    expect(await f.cell(row)).toHaveLength(1);
  });

  it("keeps nothing when the row goes to the trash, the column changes or the caller loses edit access during the download", async () => {
    const f = await fixture();
    const column = async (name: string) => (await f.admin.post(`/api/databases/${f.databaseId}/properties`, { name, type: "file" })).json().property.id as string;
    let n = 0;
    /** Sends one slow item, makes `change` while it downloads, and checks that the item left no trace. */
    async function meanwhile(opts: { change: (rowId: string) => Promise<{ statusCode: number }>; code: string; propertyId?: string; caller?: Client; callerId?: string; databaseId?: string; rowId?: string }) {
      const rowId = opts.rowId ?? (await f.row());
      const propertyId = opts.propertyId ?? f.file;
      const key = `k${++n}`;
      f.host.hold();
      const call = (opts.caller ?? f.admin).post(`/api/databases/${opts.databaseId ?? f.databaseId}/image-imports`, {
        items: [{ rowId, url: `${f.host.origin}/slow/${key}.png`, propertyId, operationKey: key }],
      });
      await until(() => f.host.hits.includes(`/slow/${key}.png`), "the download");
      expect((await opts.change(rowId)).statusCode).toBe(200);
      f.host.open();
      expect((await call).json().results[0]).toMatchObject({ status: "rejected", code: opts.code, retryable: false });
      const id = importedAttachmentId(f.app.config.appSecret, opts.callerId ?? f.adminId, rowId, key);
      expect(f.rawCell(rowId, propertyId)).toBeUndefined();
      expect(await f.stored(id)).toBeNull();
      expect(f.app.db.select().from(attachments).where(eq(attachments.id, id)).all()).toEqual([]);
      expect((await f.admin.get(`/api/attachments/${id}`)).statusCode).toBe(404);
      // The key is free again.
      expect(f.claimOf(id)).toBeUndefined();
    }

    await meanwhile({ code: "not_found", change: (rowId) => f.admin.delete(`/api/pages/${rowId}`) });
    const photos = await column("Photos");
    await meanwhile({ code: "not_a_file_property", propertyId: photos, change: () => f.admin.patch(`/api/databases/${f.databaseId}/properties/${photos}`, { type: "text" }) });
    const gallery = await column("Gallery");
    await meanwhile({ code: "not_a_file_property", propertyId: gallery, change: () => f.admin.delete(`/api/databases/${f.databaseId}/properties/${gallery}`) });

    // Alice edits a space's database until she is made a reader there.
    const alice = await inviteUser(f.app, f.admin, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    const aliceId = await alice.id();
    const team = (await f.admin.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    expect((await f.admin.put(`/api/workspaces/${team}/members`, { userId: aliceId, role: "editor" })).statusCode).toBe(200);
    const shared = (await f.admin.post("/api/databases", { workspaceId: team, parentId: null, title: "Shared items" })).json().database.id as string;
    const sharedFile = (await f.admin.post(`/api/databases/${shared}/properties`, { name: "Images", type: "file" })).json().property.id as string;
    const sharedRow = (await f.admin.post(`/api/databases/${shared}/rows`, { title: "Item", values: {} })).json().row.id as string;
    await meanwhile({
      code: "not_found",
      caller: alice,
      callerId: aliceId,
      databaseId: shared,
      rowId: sharedRow,
      propertyId: sharedFile,
      change: () => f.admin.put(`/api/workspaces/${team}/members`, { userId: aliceId, role: "viewer" }),
    });

    // The whole database to the trash.
    await meanwhile({ code: "not_found", change: () => f.admin.delete(`/api/pages/${f.databaseId}`) });
  });

  it("stops at the call's byte budget, counting what failed downloads received, and frees the keys it didn't use", async () => {
    const f = await fixture();
    const row = await f.row();
    const item = (path: string, key: string) => ({ rowId: row, url: `${f.host.origin}${path}`, operationKey: key });
    const three = [item("/img/a.png", "a"), item("/img/b.png", "b"), item("/img/c.png", "c")];
    // 40 bytes: the first image (29 bytes) takes the whole budget before it arrives.
    setImportBudgetsForTests(f.app, { callBytes: 40 });
    const res = await f.send(three);
    expect(codes(res)).toEqual(["attached", "byte_budget_exhausted", "byte_budget_exhausted"]);
    expect(res.json().results[1]).toMatchObject({ status: "failed", retryable: true });
    expect(f.host.hits).toEqual(["/img/a.png"]);
    expect(f.claimOf(f.idOf(row, "b"))).toBeUndefined();
    // The keys left are taken by the next calls.
    expect(codes(await f.send(three))).toEqual(["replayed", "attached", "byte_budget_exhausted"]);
    expect(codes(await f.send(three))).toEqual(["replayed", "replayed", "attached"]);

    // An image larger than what is left of the budget, though under the upload limit.
    setImportBudgetsForTests(f.app, { callBytes: 100 });
    expect((await f.send([item("/medium.png", "m")])).json().results[0]).toMatchObject({ status: "failed", code: "byte_budget_exhausted", retryable: true });
    setImportBudgetsForTests(f.app, { callBytes: CALL_BYTE_BUDGET });
    expect((await f.send([item("/medium.png", "m")])).json().results[0]).toMatchObject({ status: "attached", attachmentId: f.idOf(row, "m") });

    // 4 MiB: an oversized file (refused once more than 1 MiB has arrived) and three slow images take it all. What the
    // refused file received stays counted, so the fifth item finds nothing left.
    setImportBudgetsForTests(f.app, { callBytes: 4 * 1024 * 1024 });
    f.host.hold();
    const before = f.host.hits.length;
    const call = f.send([item("/big.png", "big"), item("/slow/1.png", "s1"), item("/slow/2.png", "s2"), item("/slow/3.png", "s3"), item("/img/after.png", "after")]);
    await until(() => f.host.hits.includes("/big.png") && f.host.hits.length >= before + 4, "the first downloads");
    // The oversized file's claim goes as it is refused; by then the fifth item has had its turn.
    await until(() => !f.claimOf(f.idOf(row, "big")), "the oversized file's refusal");
    f.host.open();
    expect(codes(await call)).toEqual(["too_large", "attached", "attached", "attached", "byte_budget_exhausted"]);
    expect(f.host.hits).not.toContain("/img/after.png");
  });

  it("starts nothing after its time budget, waiting for a download slot included", async () => {
    const f = await fixture();
    const row = await f.row();
    const [one, two] = [await f.token(), await f.token()];
    setImportBudgetsForTests(f.app, { startMs: 300 });
    const slow = (key: string) => ({ rowId: row, url: `${f.host.origin}/slow/${key}.png`, operationKey: key });
    const six = ["a", "b", "c", "d", "e", "f"].map(slow);
    const first = f.sendAs(one, six);
    await f.host.waitFor(4);
    // The server's four slots are taken: another caller's item waits for one, until its own time is up.
    const second = await f.sendAs(two, [slow("g")]);
    expect(second.json().results[0]).toMatchObject({ status: "not_attempted", code: "time_budget_exhausted", retryable: true });
    expect(f.claimOf(f.idOf(row, "g"))).toBeUndefined();
    f.host.open();
    const res = (await first).json();
    expect(res.summary).toEqual({ attached: 4, not_attempted: 2 });
    expect(res.results.slice(4)).toMatchObject([
      { status: "not_attempted", code: "time_budget_exhausted", retryable: true },
      { status: "not_attempted", code: "time_budget_exhausted", retryable: true },
    ]);
    expect(f.host.hits).toHaveLength(4);
    // Retried, they go through.
    expect((await f.sendAs(one, [six[4], six[5], slow("g")])).json().summary).toEqual({ attached: 3 });
  });

  it("keeps its time budget when the server's clock is set back meanwhile", async () => {
    const f = await fixture();
    const row = await f.row();
    setImportBudgetsForTests(f.app, { startMs: 300 });
    const call = f.send(["a", "b", "c", "d", "e"].map((key) => ({ rowId: row, url: `${f.host.origin}/slow/${key}.png`, operationKey: key })));
    await f.host.waitFor(4);
    const real = Date.now;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => real() - 10_000);
    try {
      await pause(320);
      f.host.open();
      expect(codes(await call)).toEqual(["attached", "attached", "attached", "attached", "time_budget_exhausted"]);
    } finally {
      clock.mockRestore();
    }
    expect(f.host.hits).toHaveLength(4);
  });

  it("shares four download slots between all callers", async () => {
    const f = await fixture();
    const row = await f.row();
    const [one, two] = [await f.token(), await f.token()];
    const four = (prefix: string) => Array.from({ length: 4 }, (_, i) => ({ rowId: row, url: `${f.host.origin}/slow/${prefix}${i}.png`, operationKey: `${prefix}${i}` }));
    const first = f.sendAs(one, four("a"));
    const second = f.sendAs(two, four("b"));
    await f.host.waitFor(4);
    await pause(300);
    expect(f.host.hits).toHaveLength(4);
    f.host.open();
    expect((await first).json().summary).toEqual({ attached: 4 });
    expect((await second).json().summary).toEqual({ attached: 4 });
    expect(f.host.hits).toHaveLength(8);
  });

  it("handles a key's other states: an id already taken, a file deleted since, a call that never finished", async () => {
    const f = await fixture();
    const row = await f.row();
    const item = (key: string, path = `/img/${key}.png`) => ({ rowId: row, url: `${f.host.origin}${path}`, operationKey: key });

    // An attachment that already has the id the key stands for (brought by sync, say) is never overwritten.
    const taken = f.idOf(row, "taken");
    f.app.db.insert(attachments).values({ id: taken, pageId: row, filename: "synced.png", mimeType: "image/png", size: 1, createdBy: f.adminId }).run();
    expect((await f.send([item("taken")])).json().results[0]).toMatchObject({ status: "rejected", code: "operation_key_conflict", retryable: false });
    expect(f.host.hits).toEqual([]);
    expect(f.claimOf(taken)).toBeUndefined();
    expect(f.app.db.select({ filename: attachments.filename }).from(attachments).where(eq(attachments.id, taken)).get()).toEqual({ filename: "synced.png" });

    // A file deleted since it was attached is downloaded again, under the same id.
    const first = (await f.send([item("gone")])).json().results[0];
    expect(first).toMatchObject({ status: "attached", attachmentId: f.idOf(row, "gone") });
    expect((await f.admin.delete(`/api/pages/${row}/attachments/${first.attachmentId}`)).statusCode).toBe(200);
    expect((await f.send([item("gone")])).json().results[0]).toMatchObject({ status: "attached", attachmentId: first.attachmentId });
    expect(f.host.hits).toEqual(["/img/gone.png", "/img/gone.png"]);
    expect((await f.admin.get(`/api/attachments/${first.attachmentId}`)).statusCode).toBe(200);

    // A claim left by a call that never finished (the server stopped): kept for five minutes, then taken over.
    const claim = (key: string, minutesAgo: number) =>
      f.app.db
        .insert(imageImports)
        .values({
          id: f.idOf(row, key),
          pageId: row,
          userId: f.adminId,
          urlDigest: createHash("sha256").update(new URL(item(key).url).href).digest("hex"),
          claimedAt: new Date(Date.now() - minutesAgo * 60_000),
        })
        .run();
    claim("recent", 1);
    expect((await f.send([item("recent")])).json().results[0]).toMatchObject({ status: "failed", code: "operation_in_progress", retryable: true });
    claim("stale", 6);
    expect((await f.send([item("stale")])).json().results[0]).toMatchObject({ status: "attached", attachmentId: f.idOf(row, "stale") });
    expect(f.claimOf(f.idOf(row, "stale"))?.completedAt).toBeInstanceOf(Date);
    expect(f.host.hits).not.toContain("/img/recent.png");
  });

  it("downloads a key once while it is running, and refuses it with another address", async () => {
    const f = await fixture();
    const row = await f.row();
    const item = { rowId: row, url: `${f.host.origin}/slow/a.png`, propertyId: f.file, operationKey: "k" };
    const first = f.send([item]);
    await f.host.waitFor(1);
    // The same person through a token: the same attachment, already being fetched.
    const second = await f.sendAs(await f.token(), [item]);
    expect(second.json().results[0]).toMatchObject({ status: "failed", code: "operation_in_progress", retryable: true });
    f.host.open();
    expect((await first).json().results[0]).toMatchObject({ status: "attached" });
    const changed = await f.send([{ ...item, url: `${f.host.origin}/img/other.png` }]);
    expect(changed.json().results[0]).toMatchObject({ status: "rejected", code: "operation_key_conflict", retryable: false });
    expect(f.host.hits).toEqual(["/slow/a.png"]);
    expect(await f.cell(row)).toHaveLength(1);
  });

  it("fills a cell up to its 50 files", async () => {
    const f = await fixture();
    const row = await f.row();
    const items = Array.from({ length: 51 }, (_, i) => ({ rowId: row, url: `${f.host.origin}/img/${i}.png`, propertyId: f.file, operationKey: `k${i}` }));
    const res = await f.send(items);
    expect(res.json().summary).toEqual({ attached: 50, rejected: 1 });
    const refused = res.json().results.findIndex((r: Result) => r.status === "rejected");
    expect(res.json().results[refused]).toMatchObject({ code: "file_cell_full", retryable: false });
    expect(await f.cell(row)).toHaveLength(50);
    expect(await f.stored(f.idOf(row, `k${refused}`))).toBeNull();
    expect((await f.send([{ ...items[0]!, operationKey: "more" }])).json().results[0]).toMatchObject({ status: "rejected", code: "file_cell_full" });
    // The same call again, as after a lost answer: the files already in the full cell are replayed, not refused.
    const hits = f.host.hits.length;
    const again = await f.send(items);
    expect(again.json().summary).toEqual({ replayed: 50, rejected: 1 });
    expect(again.json().results[refused]).toMatchObject({ status: "rejected", code: "file_cell_full" });
    for (const [i, r] of (again.json().results as Result[]).entries()) if (i !== refused) expect(r).toMatchObject({ status: "replayed", attachmentId: f.idOf(row, `k${i}`) });
    expect(f.host.hits.length).toBe(hits);
    expect(await f.cell(row)).toHaveLength(50);
  });

  it("fails an image whose download breaks off, keeps nothing of it, and downloads it again on a retry", async () => {
    const f = await fixture();
    const row = await f.row();
    const item = { rowId: row, url: `${f.host.origin}/cut.png`, propertyId: f.file, operationKey: "cut" };
    for (const attempt of [1, 2]) {
      const res = await f.send([item]);
      expect(res.json().results[0]).toMatchObject({ status: "failed", code: "download_failed", retryable: true });
      expect(f.host.hits).toHaveLength(attempt);
    }
    expect(await f.cell(row)).toEqual([]);
    expect(await f.stored(f.idOf(row, "cut"))).toBeNull();
    expect(f.app.db.select().from(attachments).where(eq(attachments.id, f.idOf(row, "cut"))).get()).toBeUndefined();
    expect(f.claimOf(f.idOf(row, "cut"))).toBeUndefined();
  });

  it("refuses a column name that two columns share", async () => {
    const f = await fixture();
    const row = await f.row();
    await f.admin.post(`/api/databases/${f.databaseId}/properties`, { name: "images", type: "file" });
    const item = (propertyId: string, key: string) => ({ rowId: row, url: `${f.host.origin}/img/${key}.png`, propertyId, operationKey: key });
    expect(codes(await f.send([item("Images", "a"), item("IMAGES", "b"), item(f.file, "c")]))).toEqual(["ambiguous_property", "ambiguous_property", "attached"]);
  });

  it("sets off automations once its images are in the cells", async () => {
    const f = await fixture();
    const created = await f.admin.post(`/api/databases/${f.databaseId}/automations`, {
      name: "Photo",
      trigger: { type: "property_changed", propertyId: f.file, to: null },
      steps: [{ type: "update_row", values: { [f.note]: "{{row.title}} has a photo" } }],
    });
    expect(created.statusCode).toBe(200);
    const [a, b] = [await f.row("A"), await f.row("B")];
    const res = await f.send([
      { rowId: a, url: `${f.host.origin}/img/a.png`, propertyId: f.file, operationKey: "a" },
      { rowId: b, url: `${f.host.origin}/img/b.png`, operationKey: "b" },
    ]);
    expect(res.json().summary).toEqual({ attached: 2 });
    await f.app.automations.idle();
    expect((await f.values(a))[f.note]).toBe("A has a photo");
    expect((await f.values(b))[f.note]).toBeFalsy();
  });

  it("limits calls per token or person, not per address: one at a time, and 20 a minute", async () => {
    const f = await fixture();
    const row = await f.row();
    const [one, two] = [await f.token(), await f.token()];
    const running = f.sendAs(one, [{ rowId: row, url: `${f.host.origin}/slow/a.png`, operationKey: "slow" }]);
    await f.host.waitFor(1);
    const busy = await f.sendAs(one, [{ rowId: row, url: `${f.host.origin}/img/b.png`, operationKey: "b" }]);
    expect(busy.statusCode).toBe(429);
    expect(busy.json().error).toBe("image_import_running");
    expect((await f.sendAs(two, [{ rowId: row, url: `${f.host.origin}/img/c.png`, operationKey: "c" }])).json().summary).toEqual({ attached: 1 });
    f.host.open();
    expect((await running).json().summary).toEqual({ attached: 1 });

    // Two calls already made with the first token; nothing is downloaded for these.
    const quick = (key: string) => [{ rowId: row, url: "ftp://example.org/x.png", operationKey: key }];
    for (let i = 0; i < 18; i++) expect((await f.sendAs(one, quick(`q${i}`))).statusCode).toBe(200);
    expect((await f.sendAs(one, quick("late"))).statusCode).toBe(429);
    expect((await f.sendAs(two, quick("other"))).statusCode).toBe(200);
    expect((await f.send(quick("person"))).statusCode).toBe(200);
  });

  it("refuses the local network and other ports without the tests' exception", async () => {
    const f = await fixture({ local: false });
    const row = await f.row();
    const item = (url: string, key: string) => ({ rowId: row, url, operationKey: key });
    const res = await f.send([
      item("http://localhost/x.png", "a"),
      item("http://127.0.0.1/x.png", "b"),
      item("http://169.254.169.254/latest/meta-data", "c"),
      item("http://[::1]/x.png", "d"),
      item(`${f.host.origin}/img/a.png`, "e"),
      item("https://example.org:8443/x.png", "f"),
      item("http://user:secret@example.org/x.png", "g"),
    ]);
    expect(codes(res)).toEqual(["url_not_allowed", "url_not_allowed", "url_not_allowed", "url_not_allowed", "port_not_allowed", "port_not_allowed", "invalid_url"]);
    expect(f.host.hits).toHaveLength(0);
  });

  it("checks every redirection: the local network, and the administrators' host list", async () => {
    const f = await fixture();
    const row = await f.row();
    const send = (path: string, key: string) => f.send([{ rowId: row, url: `${f.host.origin}${path}`, operationKey: key }]).then((res) => res.json().results[0]);
    // An allowed host sending the server to the local network.
    expect(await send("/private.png", "p")).toMatchObject({ status: "rejected", code: "url_not_allowed" });
    expect(f.host.hits).toEqual(["/private.png"]);

    const hosts = (imageImportHosts: string[]) => f.admin.put("/api/admin/settings", { imageImports: true, imageImportHosts });
    expect((await hosts(["example.org"])).statusCode).toBe(200);
    expect(await send("/img/a.png", "a")).toMatchObject({ status: "rejected", code: "host_not_allowed" });
    expect(f.host.hits).toHaveLength(1);
    await hosts(["127.0.0.1"]);
    expect(await send("/img/a.png", "a")).toMatchObject({ status: "attached" });
    // Allowed here, but the redirection leaves the list.
    expect(await send("/hop.png", "b")).toMatchObject({ status: "rejected", code: "host_not_allowed" });
    expect(f.host.hits).toEqual(["/private.png", "/img/a.png", "/hop.png"]);
    expect((await hosts(["not a host"])).statusCode).toBe(400);
    expect(hostAllowed(["example.org"], new URL("https://cdn.example.org/a.png"))).toBe(true);
    expect(hostAllowed(["example.org"], new URL("https://example.org./a.png"))).toBe(true);
    expect(hostAllowed(["example.org"], new URL("https://badexample.org/a.png"))).toBe(false);
    expect(hostAllowed([], new URL("https://anything.example/a.png"))).toBe(true);
  });

  it("derives one stable attachment id per person, row and key, from the server's secret", () => {
    const id = importedAttachmentId("secret-one", "u1", "r1", "k");
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(importedAttachmentId("secret-one", "u1", "r1", "k")).toBe(id);
    expect(importedAttachmentId("secret-two", "u1", "r1", "k")).not.toBe(id);
    const others = [importedAttachmentId("secret-one", "u2", "r1", "k"), importedAttachmentId("secret-one", "u1", "r2", "k"), importedAttachmentId("secret-one", "u1", "r1", "j")];
    expect(new Set([id, ...others]).size).toBe(4);
  });

  it("is an MCP tool for write tokens, with each changed row in the token's activity", async () => {
    const f = await fixture();
    const [a, b] = [await f.row("A"), await f.row("B")];
    const base = await f.app.listen({ port: 0, host: "127.0.0.1" });
    expect((await (await connect(base, await f.token(true))).listTools()).tools.map((t) => t.name)).not.toContain("import_images_from_urls");
    const writer = await connect(base, await f.token());
    expect((await writer.listTools()).tools.map((t) => t.name)).toContain("import_images_from_urls");
    const out = (await writer.callTool({
      name: "import_images_from_urls",
      arguments: {
        databaseId: f.databaseId,
        items: [
          { rowId: a, url: `${f.host.origin}/img/a.png`, propertyId: "Images", operationKey: "sku-1" },
          { rowId: b, url: `${f.host.origin}/img/b.png`, operationKey: "sku-2" },
        ],
      },
    })) as { isError?: boolean; content: { text: string }[] };
    expect(out.isError ?? false).toBe(false);
    expect(JSON.parse(out.content[0]!.text).summary).toEqual({ attached: 2 });
    expect(await f.cell(a)).toHaveLength(1);
    const activity = (await f.admin.get("/api/tokens/activity")).json().activity as { action: string; pageId: string }[];
    expect(activity.filter((e) => e.action === "file.upload").map((e) => e.pageId).sort()).toEqual([a, b].sort());
    const tooMany = (await writer.callTool({
      name: "import_images_from_urls",
      arguments: { databaseId: f.databaseId, items: Array.from({ length: 101 }, (_, i) => ({ rowId: a, url: `${f.host.origin}/img/${i}.png`, operationKey: `k${i}` })) },
    })) as { isError?: boolean };
    expect(tooMany.isError).toBe(true);
    expect(f.app.db.select().from(attachments).where(eq(attachments.pageId, a)).all()).toHaveLength(1);
  });
});

describe("setting row covers in bulk", () => {
  type Fixture = Awaited<ReturnType<typeof fixture>>;
  const sendCovers = (f: Fixture, items: unknown[], c: Client = f.admin) => c.post(`/api/databases/${f.databaseId}/cover-imports`, { items });
  const coverOf = async (f: Fixture, rowId: string) => (await f.admin.get(`/api/pages/${rowId}`)).json().page as { cover: string | null; coverPosition: number };
  /** An attachment of the row as an upload leaves it (the bytes are not needed to make it a cover). */
  const attach = (f: Fixture, rowId: string, mimeType: string, filename: string) => {
    const id = randomUUID();
    f.app.db.insert(attachments).values({ id, pageId: rowId, filename, mimeType, size: 29, createdBy: f.adminId }).run();
    return id;
  };

  it("sets covers from addresses and from files of the row, and replays a repeat without downloading", async () => {
    const f = await fixture();
    const [a, b, c] = [await f.row("A"), await f.row("B"), await f.row("C")];
    const first = await sendCovers(f, [
      { rowId: a, url: `${f.host.origin}/img/one.png`, coverPosition: 20, operationKey: "k1" },
      { rowId: b, url: `${f.host.origin}/pic.avif`, operationKey: "k2" },
    ]);
    expect(first.statusCode).toBe(200);
    expect(first.json().summary).toEqual({ applied: 2 });
    const [one, two] = first.json().results as Result[];
    expect(one!.attachmentId).toBe(f.idOf(a, "k1"));
    expect(await coverOf(f, a)).toMatchObject({ cover: `/api/attachments/${one!.attachmentId}`, coverPosition: 20 });
    expect(await coverOf(f, b)).toMatchObject({ cover: `/api/attachments/${two!.attachmentId}`, coverPosition: 50 });
    expect(f.app.db.select({ mimeType: attachments.mimeType, filename: attachments.filename }).from(attachments).where(eq(attachments.id, two!.attachmentId!)).get()).toEqual({
      mimeType: "image/avif",
      filename: "pic.avif",
    });
    expect((await f.admin.get(`/api/attachments/${two!.attachmentId}`)).statusCode).toBe(200);
    const hits = f.host.hits.length;

    // A repeat downloads nothing and writes nothing; another position moves the image only; without one, it stays.
    const again = await sendCovers(f, [{ rowId: a, url: `${f.host.origin}/img/one.png`, coverPosition: 20, operationKey: "k1" }]);
    expect(again.json().results[0]).toMatchObject({ status: "replayed", attachmentId: one!.attachmentId });
    expect(f.host.hits.length).toBe(hits);
    const moved = await sendCovers(f, [{ rowId: a, attachmentId: one!.attachmentId, coverPosition: 80, operationKey: "k1" }]);
    expect(moved.json().results[0]).toMatchObject({ status: "applied", attachmentId: one!.attachmentId });
    expect((await coverOf(f, a)).coverPosition).toBe(80);
    expect((await sendCovers(f, [{ rowId: a, attachmentId: one!.attachmentId, operationKey: "k1" }])).json().results[0].status).toBe("replayed");
    // The same address under another key is another image; the key of an image import gives its file back.
    expect((await f.send([{ rowId: c, url: `${f.host.origin}/img/c.png`, propertyId: f.file, operationKey: "photo" }])).json().summary).toEqual({ attached: 1 });
    const reused = await sendCovers(f, [{ rowId: c, url: `${f.host.origin}/img/c.png`, operationKey: "photo" }]);
    expect(reused.json().results[0]).toMatchObject({ status: "applied", attachmentId: f.idOf(c, "photo") });
    expect(f.host.hits.length).toBe(hits + 1);
    expect((await sendCovers(f, [{ rowId: c, url: `${f.host.origin}/img/other.png`, operationKey: "photo" }])).json().results[0]).toMatchObject({
      status: "rejected",
      code: "operation_key_conflict",
    });
    expect((await coverOf(f, c)).cover).toBe(`/api/attachments/${f.idOf(c, "photo")}`);
  });

  it("refuses each item on its own, and a call that names a row twice or no image", async () => {
    const f = await fixture();
    const [a, c, d, e, g, h, locked] = [await f.row("A"), await f.row("C"), await f.row("D"), await f.row("E"), await f.row("G"), await f.row("H"), await f.row("Locked")];
    const ofA = attach(f, a, "image/png", "a.png");
    const text = attach(f, g, "text/plain", "notes.txt");
    await f.admin.patch(`/api/pages/${locked}`, { locked: true });
    const res = await sendCovers(f, [
      { rowId: c, url: `${f.host.origin}/text.png`, operationKey: "k1" },
      { rowId: d, attachmentId: ofA, operationKey: "k2" },
      { rowId: "no-such-row", url: `${f.host.origin}/img/x.png`, operationKey: "k3" },
      { rowId: e, url: "ftp://example.org/x.png", operationKey: "k4" },
      { rowId: g, attachmentId: text, operationKey: "k5" },
      { rowId: h, url: `${f.host.origin}/pic.heic`, operationKey: "k6" },
      { rowId: locked, url: `${f.host.origin}/img/locked.png`, operationKey: "k7" },
    ]);
    expect(codes(res)).toEqual(["not_an_image", "attachment_not_found", "not_found", "invalid_url", "not_a_cover_image", "not_an_image", "locked"]);
    expect(res.json().results[6]).toMatchObject({ status: "rejected", retryable: false });
    for (const rowId of [c, d, e, g, h, locked]) expect((await coverOf(f, rowId)).cover).toBeNull();
    expect([...f.host.hits].sort()).toEqual(["/pic.heic", "/text.png"]);
    expect(await f.stored(f.idOf(c, "k1"))).toBeNull();

    const twice = await sendCovers(f, [
      { rowId: a, attachmentId: ofA, operationKey: "k8" },
      { rowId: a, url: `${f.host.origin}/img/z.png`, operationKey: "k9" },
    ]);
    expect(twice.statusCode).toBe(400);
    expect(twice.json().error).toBe("duplicate_row");
    expect((await sendCovers(f, [{ rowId: a, operationKey: "k10" }])).statusCode).toBe(400);
    expect((await sendCovers(f, [{ rowId: a, attachmentId: ofA, url: `${f.host.origin}/img/z.png`, operationKey: "k11" }])).statusCode).toBe(400);
    expect((await coverOf(f, a)).cover).toBeNull();
    // Someone who can't edit the database, and a read-only token.
    const alice = await inviteUser(f.app, f.admin, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    expect((await sendCovers(f, [{ rowId: a, attachmentId: ofA, operationKey: "k12" }], alice)).statusCode).toBe(404);
    const readOnly = await f.app.inject({
      method: "POST",
      url: `/api/databases/${f.databaseId}/cover-imports`,
      headers: { authorization: `Bearer ${await f.token(true)}` },
      payload: { items: [{ rowId: a, attachmentId: ofA, operationKey: "k13" }] },
    });
    expect(readOnly.statusCode).toBe(403);
    expect((await coverOf(f, a)).cover).toBeNull();
  });

  it("downloads nothing while image imports are off, and still sets covers from files", async () => {
    const f = await fixture({ on: false });
    const [a, b] = [await f.row("A"), await f.row("B")];
    const file = attach(f, a, "image/png", "a.png");
    const res = await sendCovers(f, [
      { rowId: a, attachmentId: file, operationKey: "a" },
      { rowId: b, url: `${f.host.origin}/img/b.png`, operationKey: "b" },
    ]);
    expect(res.statusCode).toBe(200);
    expect(codes(res)).toEqual(["applied", "image_imports_off"]);
    expect(res.json().results[1]).toMatchObject({ status: "rejected", retryable: false });
    expect(f.host.hits).toEqual([]);
    expect((await coverOf(f, a)).cover).toBe(`/api/attachments/${file}`);
    expect((await coverOf(f, b)).cover).toBeNull();
    expect(f.claimOf(f.idOf(b, "b"))).toBeUndefined();
    // The tool is there all the same, unlike import_images_from_urls.
    const base = await f.app.listen({ port: 0, host: "127.0.0.1" });
    const names = (await (await connect(base, await f.token())).listTools()).tools.map((t) => t.name);
    expect(names).toContain("set_page_covers");
    expect(names).not.toContain("import_images_from_urls");
  });

  it("downloads under the image imports' rules: host list, one call at a time, byte budget, checks after the download", async () => {
    const f = await fixture();
    const row = await f.row();
    const item = (path: string, key: string) => ({ rowId: row, url: `${f.host.origin}${path}`, operationKey: key });
    const result = async (path: string, key: string) => (await sendCovers(f, [item(path, key)])).json().results[0] as Result;

    const hosts = (imageImportHosts: string[]) => f.admin.put("/api/admin/settings", { imageImports: true, imageImportHosts });
    expect((await hosts(["example.org"])).statusCode).toBe(200);
    expect(await result("/img/a.png", "a")).toMatchObject({ status: "rejected", code: "host_not_allowed" });
    // Allowed here, but the redirection leaves the list.
    await hosts(["127.0.0.1"]);
    expect(await result("/hop.png", "b")).toMatchObject({ status: "rejected", code: "host_not_allowed" });
    await hosts([]);
    expect(await result("/private.png", "p")).toMatchObject({ status: "rejected", code: "url_not_allowed" });
    expect(await result("/cut.png", "cut")).toMatchObject({ status: "failed", code: "download_failed", retryable: true });
    expect(f.host.hits).toEqual(["/hop.png", "/private.png", "/cut.png"]);
    expect((await coverOf(f, row)).cover).toBeNull();

    // One call at a time per token, image imports included.
    const bearer = await f.token();
    const running = f.sendAs(bearer, [item("/slow/a.png", "slow")]);
    await until(() => f.host.hits.includes("/slow/a.png"), "the download");
    const busy = await f.app.inject({
      method: "POST",
      url: `/api/databases/${f.databaseId}/cover-imports`,
      headers: { authorization: `Bearer ${bearer}` },
      payload: { items: [item("/img/b.png", "busy")] },
    });
    expect(busy.statusCode).toBe(429);
    expect(busy.json().error).toBe("image_import_running");
    f.host.open();
    expect((await running).json().summary).toEqual({ attached: 1 });

    // The call's byte budget.
    const [x, y] = [await f.row("X"), await f.row("Y")];
    setImportBudgetsForTests(f.app, { callBytes: 40 });
    const budget = await sendCovers(f, [
      { rowId: x, url: `${f.host.origin}/img/x.png`, operationKey: "x" },
      { rowId: y, url: `${f.host.origin}/img/y.png`, operationKey: "y" },
    ]);
    expect(codes(budget)).toEqual(["applied", "byte_budget_exhausted"]);
    expect((await coverOf(f, y)).cover).toBeNull();
    setImportBudgetsForTests(f.app, { callBytes: CALL_BYTE_BUDGET });

    // The row is checked again once the image is downloaded.
    f.host.hold();
    const late = sendCovers(f, [item("/slow/late.png", "late")]);
    await until(() => f.host.hits.includes("/slow/late.png"), "the download");
    expect((await f.admin.patch(`/api/pages/${row}`, { locked: true })).statusCode).toBe(200);
    f.host.open();
    expect((await late).json().results[0]).toMatchObject({ status: "rejected", code: "locked" });
    expect((await coverOf(f, row)).cover).toBeNull();
    expect(await f.stored(f.idOf(row, "late"))).toBeNull();
    expect(f.claimOf(f.idOf(row, "late"))).toBeUndefined();
  });

  it("is an MCP tool for write tokens, with each changed row in the token's activity", async () => {
    const f = await fixture();
    const [a, b] = [await f.row("A"), await f.row("B")];
    const file = attach(f, b, "image/webp", "b.webp");
    const base = await f.app.listen({ port: 0, host: "127.0.0.1" });
    expect((await (await connect(base, await f.token(true))).listTools()).tools.map((t) => t.name)).not.toContain("set_page_covers");
    const writer = await connect(base, await f.token());
    const out = (await writer.callTool({
      name: "set_page_covers",
      arguments: {
        databaseId: f.databaseId,
        items: [
          { rowId: a, url: `${f.host.origin}/img/a.png`, coverPosition: 10, operationKey: "sku-1" },
          { rowId: b, attachmentId: file, operationKey: "sku-2" },
        ],
      },
    })) as { isError?: boolean; content: { text: string }[] };
    expect(out.isError ?? false).toBe(false);
    expect(JSON.parse(out.content[0]!.text).summary).toEqual({ applied: 2 });
    expect(await coverOf(f, a)).toMatchObject({ cover: `/api/attachments/${f.idOf(a, "sku-1")}`, coverPosition: 10 });
    const activity = (await f.admin.get("/api/tokens/activity")).json().activity as { action: string; pageId: string }[];
    expect(activity.filter((e) => e.action === "page.update").map((e) => e.pageId).sort()).toEqual([a, b].sort());
    expect(activity.filter((e) => e.action === "file.upload").map((e) => e.pageId)).toEqual([a]);
    expect(activity.filter((e) => e.action === "database.update")).toEqual([]);
    const neither = (await writer.callTool({ name: "set_page_covers", arguments: { databaseId: f.databaseId, items: [{ rowId: a, operationKey: "k" }] } })) as { isError?: boolean };
    expect(neither.isError).toBe(true);
  });

  it("recognises AVIF by the major brand of its ftyp box", () => {
    expect(avifExtension(AVIF)).toBe(".avif");
    expect(avifExtension(ftyp("avis"))).toBe(".avif");
    expect(avifExtension(ftyp("heic"))).toBeNull();
    expect(avifExtension(ftyp("mif1"))).toBeNull();
    expect(avifExtension(AVIF.subarray(0, 11))).toBeNull();
    expect(avifExtension(PNG)).toBeNull();
  });
});
