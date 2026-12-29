import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TemplateFile } from "@whispmind/shared";
import { applyMigrations, openDb } from "../src/db/index.js";
import { pages, workspaceMembers, workspaces } from "../src/db/schema.js";
import { applyChanges, changesSince, type SyncChange } from "../src/sync.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// "Compact" is a setting of the page, for everybody who opens it. It goes wherever "Full width" goes: the API, copies,
// templates and their files, public links and the desktop app's sync.

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  while (cleanup.length) await cleanup.pop()!();
});

describe("the migration", () => {
  const migrations = fileURLToPath(new URL("../migrations/", import.meta.url));
  const TAG = "0082_compact_pages";

  /** A database that ran every migration before 0082, as a data folder of the previous release has. */
  function databaseAt0081(): Database.Database {
    const previous = fs.mkdtempSync(path.join(os.tmpdir(), "migration-0082-"));
    cleanup.push(() => fs.rmSync(previous, { recursive: true, force: true }));
    fs.cpSync(migrations, previous, { recursive: true });
    const journalPath = path.join(previous, "meta", "_journal.json");
    const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
    const index = journal.entries.findIndex((entry: { tag: string }) => entry.tag === TAG);
    expect(index).toBeGreaterThan(0);
    expect(journal.entries[index - 1].tag).toBe("0081_personal_routines");
    journal.entries = journal.entries.slice(0, index);
    fs.writeFileSync(journalPath, JSON.stringify(journal));
    const sqlite = new Database(":memory:");
    cleanup.push(() => sqlite.close());
    sqlite.pragma("foreign_keys = ON");
    applyMigrations(drizzle(sqlite), previous);
    return sqlite;
  }
  const triggers = (sqlite: Database.Database) =>
    Object.fromEntries(
      sqlite.prepare<[], { name: string; sql: string }>("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' ORDER BY name").all().map((t) => [t.name, t.sql]),
    );
  const clockOf = (sqlite: Database.Database, id: string) =>
    JSON.parse(sqlite.prepare<[string], { field_clock: string }>("SELECT field_clock FROM pages WHERE id = ?").get(id)!.field_clock) as Record<string, number>;

  it("adds the setting to every page, off, and keeps the pages as they are", () => {
    const sqlite = databaseAt0081();
    sqlite.exec(`
      INSERT INTO workspaces (id, name, kind) VALUES ('w', 'Space', 'shared');
      INSERT INTO pages (id, workspace_id, title, full_width, props) VALUES ('p', 'w', 'Ideas', 1, '{"a":"b"}');
    `);
    const before = sqlite.prepare("SELECT * FROM pages").all();
    const told = sqlite.prepare("SELECT count(*) AS n FROM sync_changes").get();
    applyMigrations(drizzle(sqlite), migrations);
    expect(sqlite.prepare("SELECT * FROM pages").all()).toEqual(before.map((page) => ({ ...(page as object), compact: 0 })));
    // No page counts as changed: a linked computer has nothing new to fetch.
    expect(sqlite.prepare("SELECT count(*) AS n FROM sync_changes").get()).toEqual(told);
    expect(sqlite.pragma("foreign_key_check")).toEqual([]);
  });

  it("changes nothing of the sync's triggers but that they date the setting", () => {
    const old = triggers(databaseAt0081());
    const sqlite = openDb(":memory:").$client;
    cleanup.push(() => sqlite.close());
    // Those of 0083 are about the assistant, and none of the sync's.
    const now = Object.fromEntries(Object.entries(triggers(sqlite)).filter(([name]) => !/^(ai|past_writers)_/.test(name)));
    expect(Object.keys(now)).toEqual(Object.keys(old));
    // Those of the search index were written anew by 0092.
    const changed = Object.keys(now).filter((name) => now[name] !== old[name] && !name.startsWith("pages_fts_"));
    expect(changed).toEqual(["sync_pages_insert", "sync_pages_update"]);
    const stamp = "CAST(unixepoch('subsec') * 1000 AS INTEGER)";
    expect(now.sync_pages_insert!.replace(`, 'compact', ${stamp}`, "")).toBe(old.sync_pages_insert);
    expect(
      now
        .sync_pages_update!.replace("properties_display, compact, content_state", "properties_display, content_state")
        .replace("field_clock = json_patch(", "field_clock = ")
        .replace(` CASE WHEN OLD.compact IS NEW.compact THEN '{}' ELSE json_object('compact', ${stamp}) END),`, ""),
    ).toBe(old.sync_pages_update);
  });

  it("dates the setting when it changes, and only then", async () => {
    const sqlite = openDb(":memory:").$client;
    cleanup.push(() => sqlite.close());
    sqlite.exec(`
      INSERT INTO workspaces (id, name, kind) VALUES ('w', 'Space', 'shared');
      INSERT INTO pages (id, workspace_id, title) VALUES ('p', 'w', 'Ideas');
    `);
    const first = clockOf(sqlite, "p");
    expect(first.compact).toBe(first.fullWidth);
    await new Promise((done) => setTimeout(done, 5));
    sqlite.exec("UPDATE pages SET title = 'Plans' WHERE id = 'p'");
    expect(clockOf(sqlite, "p").compact).toBe(first.compact);
    sqlite.exec("UPDATE pages SET compact = 1 WHERE id = 'p'");
    const last = clockOf(sqlite, "p");
    expect(last.compact).toBeGreaterThan(first.compact!);
    expect(last.fullWidth).toBe(first.fullWidth);
  });
});

describe("a compact page", () => {
  let app: FastifyInstance;
  let boris: Client;
  let ws: string;
  const pageOf = async (c: Client, id: string) => (await c.get(`/api/pages/${id}`)).json().page as { compact: boolean; fullWidth: boolean };
  const stored = (id: string) => app.db.select({ compact: pages.compact, fullWidth: pages.fullWidth }).from(pages).where(eq(pages.id, id)).get();

  beforeEach(async () => {
    app = await makeApp();
    cleanup.push(() => app.close());
    boris = await setupAdmin(app);
    ws = await boris.personalWorkspace();
  });

  it("is one because somebody who may edit it said so, and is one for everybody", async () => {
    const page = await boris.createPage(ws, "Ideas");
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    await boris.put(`/api/pages/${page}/shares`, { userId: await alice.id(), role: "commenter" });
    expect((await pageOf(alice, page)).compact).toBe(false);
    // Told as every change that a person may not make.
    expect((await alice.patch(`/api/pages/${page}`, { compact: true })).statusCode).toBe(404);
    expect((await boris.patch(`/api/pages/${page}`, { compact: "yes" })).statusCode).toBe(400);
    expect(await pageOf(boris, page)).toMatchObject({ compact: false, fullWidth: false });

    const res = await boris.patch(`/api/pages/${page}`, { compact: true });
    expect(res.statusCode, res.body).toBe(200);
    expect(await pageOf(alice, page)).toMatchObject({ compact: true, fullWidth: false });
    // Another change of the page leaves it as it is.
    await boris.patch(`/api/pages/${page}`, { title: "Plans" });
    expect((await pageOf(alice, page)).compact).toBe(true);
    await boris.patch(`/api/pages/${page}`, { compact: false });
    expect((await pageOf(alice, page)).compact).toBe(false);
  });

  it("can be made one while it is locked, like full width: its content stays as it is", async () => {
    const page = await boris.createPage(ws, "Ideas");
    await boris.patch(`/api/pages/${page}`, { locked: true });
    expect((await boris.patch(`/api/pages/${page}`, { compact: true })).statusCode).toBe(200);
    expect((await pageOf(boris, page)).compact).toBe(true);
  });

  it("stays one in a copy, with its subpages, and gives it to the page that a template fills", async () => {
    const page = await boris.createPage(ws, "Ideas");
    const below = await boris.createPage(ws, "Plans", page);
    for (const id of [page, below]) await boris.patch(`/api/pages/${id}`, { compact: true });
    const copy = (await boris.post(`/api/pages/${page}/duplicate`)).json().page.id as string;
    expect(stored(copy)).toEqual({ compact: true, fullWidth: false });
    const copied = app.db.select({ compact: pages.compact }).from(pages).where(eq(pages.parentId, copy)).all();
    expect(copied).toEqual([{ compact: true }]);

    await boris.patch(`/api/pages/${page}`, { template: true });
    const empty = await boris.createPage(ws, "");
    const applied = await boris.post(`/api/pages/${empty}/apply-template`, { templateId: page });
    expect(applied.statusCode, applied.body).toBe(200);
    expect(stored(empty)).toEqual({ compact: true, fullWidth: false });
  });

  it("travels in a template file; an older file, which doesn't say, makes ordinary pages", async () => {
    const page = await boris.createPage(ws, "Ideas");
    await boris.patch(`/api/pages/${page}`, { template: true, compact: true });
    const file = (await boris.get(`/api/gallery/${page}/file`)).json() as TemplateFile;
    expect(file.pages.map((p) => p.compact)).toEqual([true]);
    const bring = async (what: unknown) => {
      const boundary = "----whispmind";
      const body = Buffer.concat([
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="workspaceId"\r\n\r\n${ws}\r\n`),
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="ideas.json"\r\nContent-Type: application/json\r\n\r\n`),
        Buffer.from(JSON.stringify(what)),
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);
      const res = await boris.request("POST", "/api/gallery/import", body, { "content-type": `multipart/form-data; boundary=${boundary}` });
      expect(res.statusCode, res.body).toBe(200);
      return res.json().page.id as string;
    };
    expect(stored(await bring(file))).toEqual({ compact: true, fullWidth: false });
    const older = { ...file, pages: file.pages.map(({ compact: _, ...rest }) => rest) };
    expect(stored(await bring(older))).toEqual({ compact: false, fullWidth: false });

    // Shared with the whole server, it makes a compact page, and makes an empty page that it fills one.
    const { template } = (await boris.post("/api/admin/gallery/publish", { pageId: page })).json();
    const used = await boris.post("/api/gallery/use", { id: template.id, workspaceId: ws });
    expect(used.statusCode, used.body).toBe(200);
    expect(stored(used.json().pageId)?.compact).toBe(true);
    const empty = await boris.createPage(ws, "");
    const filled = await boris.post("/api/gallery/use", { id: template.id, pageId: empty });
    expect(filled.statusCode, filled.body).toBe(200);
    expect(stored(empty)?.compact).toBe(true);
  });

  it("is shown as one to visitors of its public link", async () => {
    const page = await boris.createPage(ws, "Ideas");
    const link = (await boris.put(`/api/pages/${page}/public-link`, { includeSubpages: false })).json().link as { token: string };
    const seen = async () => (await new Client(app).get(`/api/public/${link.token}/pages/${page}`)).json().page.compact;
    expect(await seen()).toBe(false);
    await boris.patch(`/api/pages/${page}`, { compact: true });
    expect(await seen()).toBe(true);
  });
});

describe("in the sync with the desktop app", () => {
  let server: FastifyInstance;
  let local: FastifyInstance;
  let onServer: Client;
  let onLocal: Client;
  let ws: string;
  let pulled = 0;
  let pushed = 0;

  /** A round of the desktop app: first what the server has, then what the computer has. `older`: the peers don't know the setting. */
  async function sync(older = false) {
    const known = (changes: SyncChange[]) =>
      older ? changes.map((c) => ("data" in c && c.entity === "page" ? { ...c, data: { ...c.data, compact: undefined } } : c)) as SyncChange[] : changes;
    const res = await onServer.get(`/api/sync/${ws}/changes?since=${pulled}&peer=computer-0001`);
    expect(res.statusCode, res.body).toBe(200);
    await applyChanges(local.db, local.collab, ws, "server", known(res.json().changes as SyncChange[]));
    pulled = res.json().seq;
    const mine = changesSince(local.db, ws, pushed, "server", 10_000);
    const sent = await onServer.post(`/api/sync/${ws}/push`, { peer: "computer-0001", changes: known(mine.changes) });
    expect(sent.statusCode, sent.body).toBe(200);
    pushed = mine.seq;
  }
  const compactOn = (app: FastifyInstance, id: string) => app.db.select({ compact: pages.compact }).from(pages).where(eq(pages.id, id)).get()?.compact;
  const later = () => new Promise((done) => setTimeout(done, 5));

  beforeEach(async () => {
    pulled = pushed = 0;
    server = await makeApp();
    local = await makeApp();
    cleanup.push(() => server.close(), () => local.close());
    onServer = await setupAdmin(server);
    onLocal = await setupAdmin(local);
    ws = (await onServer.post("/api/workspaces", { name: "Office" })).json().workspace.id;
    const me = await onLocal.id();
    local.db.insert(workspaces).values({ id: ws, name: "Office", kind: "shared", createdBy: me }).run();
    local.db.insert(workspaceMembers).values({ workspaceId: ws, userId: me, role: "owner" }).run();
  });

  it("goes both ways, and the side that changed it last keeps it", async () => {
    const page = (await onServer.post("/api/pages", { workspaceId: ws, title: "Ideas", parentId: null })).json().page.id as string;
    await onServer.patch(`/api/pages/${page}`, { compact: true });
    await sync();
    expect(compactOn(local, page)).toBe(true);

    await onLocal.patch(`/api/pages/${page}`, { compact: false });
    await sync();
    expect(compactOn(server, page)).toBe(false);

    // Changed on both sides while apart: the later change stands, beside a title typed on the other side.
    await onServer.patch(`/api/pages/${page}`, { title: "Plans" });
    await onServer.patch(`/api/pages/${page}`, { compact: false });
    await later();
    await onLocal.patch(`/api/pages/${page}`, { compact: true });
    await sync();
    await sync();
    for (const app of [server, local]) {
      expect(compactOn(app, page)).toBe(true);
      expect(app.db.select({ title: pages.title }).from(pages).where(eq(pages.id, page)).get()?.title).toBe("Plans");
    }
  });

  it("is kept on this side when the other one is older and doesn't send it", async () => {
    const page = (await onServer.post("/api/pages", { workspaceId: ws, title: "Ideas", parentId: null })).json().page.id as string;
    await onServer.patch(`/api/pages/${page}`, { compact: true });
    await sync(true);
    expect(compactOn(local, page)).toBe(false);
    await later();
    await onLocal.patch(`/api/pages/${page}`, { title: "Plans" });
    await sync(true);
    const both = server.db.select({ title: pages.title, compact: pages.compact }).from(pages).where(eq(pages.id, page)).get();
    expect(both).toEqual({ title: "Plans", compact: true });
  });
});
