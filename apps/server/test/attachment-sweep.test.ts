import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { PassThrough } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDb } from "../src/db/index.js";
import { CONTENT_FIELD, readContent, writeContent, type ProseMirrorNode } from "../src/collab.js";
import { attachments, imageImports, notionLinks, pages, pdfHighlights, pluginRecords, propertySnapshots, serverTemplates, syncLinks } from "../src/db/schema.js";
import { fileStore, holdFileRemovals, holdFileRemovalsWhile } from "../src/files.js";
import { recordSnapshot } from "../src/history.js";
import { sweepUnusedAttachments, UNUSED_GRACE, unusedSince } from "../src/attachment-uses.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let borisId: string;
let ws: string;
let page: string;
let other: string;
let dataDir = "";

const fixture = (name: string) => fs.readFileSync(path.join(import.meta.dirname, "fixtures", name));

async function upload(pageId: string, name = "invoice.png", type = "image/png") {
  const boundary = "----whispmind";
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`),
    fixture(name.endsWith(".pdf") ? "rent.pdf" : "invoice.png"),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const res = await boris.request("POST", `/api/pages/${pageId}/attachments`, body, { "content-type": `multipart/form-data; boundary=${boundary}` });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().attachment.id as string;
}

const url = (id: string) => `/api/attachments/${id}`;
const doc = (...content: ProseMirrorNode[]): ProseMirrorNode => ({ type: "doc", content });
const image = (id: string): ProseMirrorNode => ({ type: "image", attrs: { src: url(id) } });
const text = (s: string): ProseMirrorNode => ({ type: "paragraph", content: [{ type: "text", text: s }] });
const rowOf = (id: string) => app.db.select().from(attachments).where(eq(attachments.id, id)).get();
const bytes = (id: string) => fileStore(app.config.dataDir).size(id);
// Passes as they run on the server, the clock moved on by the test.
const start = Date.now();
const at = (ms: number) => new Date(start + ms);
const sweep = (ms = 0, opts: Parameters<typeof sweepUnusedAttachments>[1] = {}) => sweepUnusedAttachments(app, { now: at(ms), ...opts });
const AFTER = UNUSED_GRACE + 60_000;

async function database(title = "Pièces") {
  const d = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title })).json().database as { id: string };
  const prop = (await boris.post(`/api/databases/${d.id}/properties`, { name: "Scans", type: "file", config: {} })).json().property as { id: string };
  const row = (await boris.post(`/api/databases/${d.id}/rows`, { values: {} })).json().row as { id: string };
  return { id: d.id, prop: prop.id, row: row.id };
}

beforeEach(async () => {
  app = await makeApp((d) => (dataDir = d));
  boris = await setupAdmin(app);
  borisId = await boris.id();
  ws = await boris.personalWorkspace();
  page = await boris.createPage(ws, "Logement");
  other = await boris.createPage(ws, "Archives");
});
afterEach(() => app.close());

describe("sweeping unused files", () => {
  it("notes a file nothing shows, and deletes it once nothing has shown it for 7 days", async () => {
    const used = await upload(page, "rent.pdf", "application/pdf");
    const dropped = await upload(page);
    await writeContent(app.collab, app.db, page, doc(image(used)), null);

    // First pass: noted, not deleted (an undo can bring the block back).
    expect(await sweep()).toEqual({ unused: 1, deleted: 0, held: null });
    expect(unusedSince(app.db, dropped)).toEqual(at(0));
    expect(unusedSince(app.db, used)).toBeNull();
    expect((await sweep(UNUSED_GRACE / 2)).deleted).toBe(0);
    // Noted once: the 7 days count from the first pass that found it unused.
    expect(unusedSince(app.db, dropped)).toEqual(at(0));

    expect(await sweep(AFTER)).toEqual({ unused: 1, deleted: 1, held: null });
    expect(rowOf(dropped)).toBeUndefined();
    expect(await bytes(dropped)).toBeNull();
    expect((await boris.get(url(dropped))).statusCode).toBe(404);
    expect(rowOf(used)).toBeTruthy();
    expect(await bytes(used)).not.toBeNull();

    // In the activity log, done by nobody: the server did it.
    const log = (await boris.get("/api/admin/audit?action=file.deleted")).json();
    expect(JSON.stringify(log)).toContain("invoice.png");
    expect(JSON.stringify(log)).toContain('"automatic":true');
  });

  it("forgets a file shown again, and counts its 7 days anew once it is unused again", async () => {
    const back = await upload(page);
    await sweep();
    expect(unusedSince(app.db, back)).not.toBeNull();

    // Put back (an undo) before the 7 days were over.
    await writeContent(app.collab, app.db, page, doc(image(back)), null);
    expect((await sweep(UNUSED_GRACE / 2)).deleted).toBe(0);
    expect(unusedSince(app.db, back)).toBeNull();

    // Taken out again: noted from then. (No version recorded it here: editContent makes none.)
    await writeContent(app.collab, app.db, page, doc(text("Rien")), null);
    expect((await sweep(AFTER)).deleted).toBe(0);
    expect(unusedSince(app.db, back)).toEqual(at(AFTER));
    expect((await sweep(AFTER + UNUSED_GRACE / 2)).deleted).toBe(0);
    expect((await sweep(2 * AFTER)).deleted).toBe(1);
    expect(rowOf(back)).toBeUndefined();
  });

  /** Each way a file can be named: the file must stay, however long it waits; a spare file nothing shows goes. */
  const USES: { name: string; use: (id: string) => Promise<void> | void }[] = [
    { name: "shown in a page", use: (id) => writeContent(app.collab, app.db, page, doc(image(id)), null) },
    {
      name: "kept only in a page's collaborative state",
      use: async (id) => {
        await writeContent(app.collab, app.db, page, doc(image(id)), null);
        app.db.update(pages).set({ contentJson: null, contentText: "" }).where(eq(pages.id, page)).run();
      },
    },
    {
      name: "named in a page's text copy only",
      use: (id) =>
        void app.db
          .update(pages)
          .set({ contentText: `Voir ${url(id)}` })
          .where(eq(pages.id, page))
          .run(),
    },
    {
      name: "shown in a sound's block",
      use: (id) => writeContent(app.collab, app.db, page, doc({ type: "audio", attrs: { src: url(id), name: "memo.mp3" } }), null),
    },
    {
      name: "named in a block's settings (a value block, a dashboard widget)",
      use: (id) => writeContent(app.collab, app.db, page, doc({ type: "dashboard", attrs: { widgets: JSON.stringify([{ kind: "image", src: url(id) }]) } }), null),
    },
    {
      name: "shown by an older version of a page only",
      use: (id) => void recordSnapshot(app.db, page, { content: doc(image(id)), force: true }),
    },
    {
      name: "shown by a page in the trash",
      use: async (id) => {
        await writeContent(app.collab, app.db, other, doc(image(id)), null);
        expect((await boris.delete(`/api/pages/${other}`)).statusCode).toBe(200);
      },
    },
    {
      name: "shown by a template",
      use: async (id) => {
        const template = await boris.createPage(ws, "Modèle");
        expect((await boris.patch(`/api/pages/${template}`, { template: true })).statusCode).toBe(200);
        await writeContent(app.collab, app.db, template, doc(image(id)), null);
      },
    },
    {
      name: "kept by a template shared with the whole server, after its page stopped showing it",
      use: async (id) => {
        const template = await boris.createPage(ws, "Modèle partagé");
        expect((await boris.patch(`/api/pages/${template}`, { template: true })).statusCode).toBe(200);
        await writeContent(app.collab, app.db, template, doc(image(id)), null);
        const shared = await boris.post("/api/admin/gallery/publish", { pageId: template });
        expect(shared.statusCode, shared.body).toBe(200);
        await writeContent(app.collab, app.db, template, doc(text("Plus d'image")), null);
        expect(JSON.stringify(app.db.select().from(serverTemplates).all())).toContain(id);
      },
    },
    {
      name: "shown in a synced block",
      use: async (id) => {
        const res = await boris.post(`/api/pages/${other}/synced-blocks`, {});
        expect(res.statusCode, res.body).toBe(200);
        await writeContent(app.collab, app.db, res.json().id, doc(image(id)), null);
      },
    },
    {
      name: "listed by a file cell",
      use: async (id) => {
        const d = await database();
        // A file cell takes the row's own files: this one moves there.
        app.db.update(attachments).set({ pageId: d.row }).where(eq(attachments.id, id)).run();
        expect((await boris.patch(`/api/databases/${d.id}/rows/${d.row}`, { values: { [d.prop]: [{ id, name: "invoice.png" }] } })).statusCode).toBe(200);
      },
    },
    {
      name: "listed by a row in the trash",
      use: async (id) => {
        const d = await database();
        // A file cell takes the row's own files: this one moves there.
        app.db.update(attachments).set({ pageId: d.row }).where(eq(attachments.id, id)).run();
        expect((await boris.patch(`/api/databases/${d.id}/rows/${d.row}`, { values: { [d.prop]: [{ id, name: "invoice.png" }] } })).statusCode).toBe(200);
        expect((await boris.delete(`/api/pages/${d.row}`)).statusCode).toBe(200);
      },
    },
    {
      name: "listed by a row template",
      use: async (id) => {
        const d = await database();
        const template = (await boris.post(`/api/databases/${d.id}/templates`, {})).json().template.id as string;
        app.db
          .update(pages)
          .set({ props: { [d.prop]: [id] } })
          .where(eq(pages.id, template))
          .run();
      },
    },
    {
      name: "named by a column's or a view's settings",
      use: async (id) => {
        const d = await database();
        app.db.$client.prepare("UPDATE database_properties SET config = ? WHERE id = ?").run(JSON.stringify({ note: url(id) }), d.prop);
      },
    },
    { name: "a page's cover", use: async (id) => expect((await boris.patch(`/api/pages/${page}`, { cover: url(id) })).statusCode).toBe(200) },
    {
      name: "a page's icon",
      use: (id) =>
        void app.db
          .update(pages)
          .set({ icon: url(id) })
          .where(eq(pages.id, other))
          .run(),
    },
    {
      name: "a page in the trash's cover",
      use: async (id) => {
        expect((await boris.patch(`/api/pages/${page}`, { cover: url(id) })).statusCode).toBe(200);
        expect((await boris.delete(`/api/pages/${page}`)).statusCode).toBe(200);
      },
    },
    {
      name: "a row's cover, set in bulk",
      use: async (id) => {
        const d = await database();
        // The cover must be a file of the row: this one moves there.
        app.db.update(attachments).set({ pageId: d.row }).where(eq(attachments.id, id)).run();
        const res = await boris.post(`/api/databases/${d.id}/cover-imports`, { items: [{ rowId: d.row, attachmentId: id, operationKey: "cover-1" }] });
        expect(res.statusCode, res.body).toBe(200);
        expect(res.json().summary).toEqual({ applied: 1 });
      },
    },
    {
      name: "the key of an image import, which a repeat would give again",
      use: (id) =>
        void app.db
          .insert(imageImports)
          .values({ id, pageId: page, userId: borisId, urlDigest: "x".repeat(64), claimedAt: new Date(), completedAt: new Date() })
          .run(),
    },
    {
      name: "a Notion import's record",
      use: (id) =>
        void app.db
          .insert(notionLinks)
          .values({ workspaceId: ws, notionId: "n-1", pageId: page, provenance: { files: { "https://notion.example/f": { attachmentId: id } } } as never })
          .run(),
    },
    {
      name: "a comment",
      use: async (id) => {
        const res = await boris.post(`/api/pages/${other}/comments`, { body: `Le scan : ${url(id)}` });
        expect(res.statusCode, res.body).toBe(200);
      },
    },
    {
      name: "a conversation with the assistant",
      use: (id) =>
        void app.db
          .insert(pluginRecords)
          .values({ pluginId: "assistant", userId: borisId, kind: "msg", id: "m1", data: JSON.stringify({ content: url(id) }) })
          .run(),
    },
    {
      name: "a highlight of the PDF",
      use: (id) =>
        void app.db
          .insert(pdfHighlights)
          .values({ id: randomUUID(), attachmentId: id, page: 1, rects: [{ x: 0, y: 0, w: 1, h: 0.1 }], text: "Loyer" })
          .run(),
    },
    {
      name: "a converted column's previous cells",
      use: async (id) => {
        const d = await database();
        app.db
          .insert(propertySnapshots)
          .values({
            id: randomUUID(),
            databaseId: d.id,
            propertyId: d.prop,
            fromType: "file",
            fromConfig: {},
            toType: "text",
            toConfig: {},
            cells: { [d.row]: [{ id, name: "invoice.png" }] },
            views: {},
          })
          .run();
      },
    },
    {
      name: "a mini-site's image",
      use: async (id) => {
        expect((await boris.put(`/api/pages/${page}/public-link`, {})).statusCode).toBe(200);
        const site = await boris.put(`/api/pages/${page}/public-link/site`, { enabled: true, imageId: id });
        expect(site.statusCode, site.body).toBe(200);
      },
    },
    {
      name: "a plugin's data for a user (stored encrypted)",
      use: (id) => {
        const plugins = app.plugins as unknown as { setUserSecret(plugin: string, user: string, value: unknown): void };
        plugins.setUserSecret("caldav", borisId, { lastPicture: url(id) });
      },
    },
    {
      name: "a plugin's own files",
      use: (id) => {
        fs.mkdirSync(path.join(dataDir, "plugin-data", "embed", "cache"), { recursive: true });
        // Long enough to be read in several chunks: an id cut by the end of one is found all the same.
        fs.writeFileSync(path.join(dataDir, "plugin-data", "embed", "cache", "previews.json"), `${"x".repeat((1 << 20) - 20)}"${url(id).toUpperCase()}"`);
      },
    },
    {
      name: "a table the server doesn't know (a plugin's)",
      use: (id) => {
        app.db.$client.exec("CREATE TABLE plugin_notes (id INTEGER PRIMARY KEY, body TEXT) WITHOUT ROWID");
        app.db.$client.prepare("INSERT INTO plugin_notes (id, body) VALUES (1, ?)").run(`![](${url(id)})`);
      },
    },
  ];

  for (const { name, use } of USES)
    it(`keeps a file ${name}`, async () => {
      const kept = await upload(page);
      const spare = await upload(page, "rent.pdf", "application/pdf");
      await use(kept);
      expect(rowOf(kept), "still a file").toBeTruthy();
      expect((await sweep()).deleted).toBe(0);
      expect(unusedSince(app.db, kept)).toBeNull();
      expect(await sweep(AFTER)).toMatchObject({ deleted: 1, held: null });
      expect(rowOf(kept)).toBeTruthy();
      expect(await bytes(kept)).not.toBeNull();
      expect(rowOf(spare)).toBeUndefined();
    });

  it("keeps a file a page being edited right now shows, before that page is stored", async () => {
    const kept = await upload(page);
    await sweep();
    const connection = await app.collab.openDirectConnection(other);
    try {
      const live = app.collab.documents.get(other)!;
      live.transact(() => {
        const block = new Y.XmlElement("image");
        block.setAttribute("src", url(kept));
        live.getXmlFragment(CONTENT_FIELD).insert(0, [block]);
      });
      expect(JSON.stringify(app.db.select({ json: pages.contentJson }).from(pages).where(eq(pages.id, other)).get())).not.toContain(kept);
      expect((await sweep(AFTER)).deleted).toBe(0);
      expect(rowOf(kept)).toBeTruthy();
    } finally {
      await connection.disconnect();
    }
  });

  it("keeps the file of a deleted block a version holds, so that restoring the block shows it", async () => {
    const photo = await upload(page);
    await writeContent(app.collab, app.db, page, doc(text("Bail"), image(photo)), null);
    recordSnapshot(app.db, page, { content: doc(text("Bail"), image(photo)), force: true });
    await writeContent(app.collab, app.db, page, doc(text("Bail")), null);
    await sweep();
    expect((await sweep(AFTER)).deleted).toBe(0);

    const version = (await boris.get(`/api/pages/${page}/history`)).json().versions.find((v: { id: string }) => v.id) as { id: string };
    const restored = await boris.post(`/api/pages/${page}/history/${version.id}/restore-block`, { path: [1] });
    expect(restored.statusCode, restored.body).toBe(200);
    expect(readContent(app.collab, app.db, page)).toEqual(doc(text("Bail"), image(photo)));
    expect((await boris.get(url(photo))).statusCode).toBe(200);
  });

  it("looks again, right before deleting, for what was named while the database was read", async () => {
    const late = await upload(page);
    const gone = await upload(page, "rent.pdf", "application/pdf");
    await sweep();
    // The pages were read; then someone puts the image back in one, before anything is deleted.
    const report = await sweep(AFTER, {
      afterReading: async () => {
        await writeContent(app.collab, app.db, page, doc(image(late)), null);
      },
    });
    expect(report).toMatchObject({ deleted: 1 });
    expect(rowOf(late)).toBeTruthy();
    expect(rowOf(gone)).toBeUndefined();
  });

  it("keeps a file named, while the database was read, in any table, a page being edited or a plugin's data", async () => {
    app.db.$client.exec("CREATE TABLE plugin_notes (id INTEGER PRIMARY KEY, body TEXT) WITHOUT ROWID");
    const inTable = await upload(page);
    const inVersion = await upload(page);
    const inPlugin = await upload(page);
    const inLive = await upload(page);
    const inCell = await upload(page);
    const gone = await upload(page, "rent.pdf", "application/pdf");
    const d = await database();
    await sweep();
    const connection = await app.collab.openDirectConnection(other);
    try {
      const report = await sweep(AFTER, {
        afterReading: async () => {
          app.db.$client.prepare("INSERT INTO plugin_notes (id, body) VALUES (1, ?)").run(`![](${url(inTable)})`);
          recordSnapshot(app.db, page, { content: doc(image(inVersion)), force: true });
          (app.plugins as unknown as { setUserSecret(plugin: string, user: string, value: unknown): void }).setUserSecret("caldav", borisId, { picture: url(inPlugin) });
          const live = app.collab.documents.get(other)!;
          live.transact(() => {
            const block = new Y.XmlElement("image");
            block.setAttribute("src", url(inLive));
            live.getXmlFragment(CONTENT_FIELD).insert(0, [block]);
          });
          app.db.update(attachments).set({ pageId: d.row }).where(eq(attachments.id, inCell)).run();
          const cell = await boris.patch(`/api/databases/${d.id}/rows/${d.row}`, { values: { [d.prop]: [{ id: inCell, name: "invoice.png" }] } });
          expect(cell.statusCode, cell.body).toBe(200);
        },
      });
      expect(report).toEqual({ unused: 6, deleted: 1, held: null });
      for (const id of [inTable, inVersion, inPlugin, inLive, inCell]) expect(rowOf(id), id).toBeTruthy();
      expect(rowOf(gone)).toBeUndefined();
    } finally {
      await connection.disconnect();
    }
  });

  it("reads again only what was written meanwhile, and still deletes what nothing names", async () => {
    const dropped = await upload(page);
    await sweep();
    const triggers = () =>
      (app.db.$client.prepare("SELECT count(*) AS n FROM sqlite_temp_master WHERE type = 'trigger' AND name LIKE 'whispmind_sweep_%'").get() as { n: number }).n;
    let during = 0;
    const report = await sweep(AFTER, {
      afterReading: async () => {
        // The server goes on working meanwhile: pages renamed and written, comments, notes of a plugin.
        for (let i = 0; i < 5; i++) expect((await boris.patch(`/api/pages/${other}`, { title: `Archives ${i}` })).statusCode).toBe(200);
        await writeContent(app.collab, app.db, other, doc(text("Rien à voir")), null);
        expect((await boris.post(`/api/pages/${other}/comments`, { body: "Rien à voir" })).statusCode).toBe(200);
        during = triggers();
      },
    });
    expect(report).toEqual({ unused: 1, deleted: 1, held: null });
    expect(rowOf(dropped)).toBeUndefined();
    // Its temporary triggers lived as long as the pass.
    expect(during).toBeGreaterThan(0);
    expect(triggers()).toBe(0);
  });

  it("deletes nothing when a table came while the database was read: its rows weren't followed", async () => {
    const dropped = await upload(page);
    await sweep();
    const report = await sweep(AFTER, {
      afterReading: () => void app.db.$client.exec("CREATE TABLE plugin_late (id INTEGER PRIMARY KEY, body TEXT)"),
    });
    expect(report).toEqual({ unused: 1, deleted: 0, held: "changed" });
    expect(rowOf(dropped)).toBeTruthy();
    // The next pass reads it.
    expect(await sweep(AFTER)).toMatchObject({ deleted: 1, held: null });
  });

  it("deletes nothing when another program wrote to the database while it was read", async () => {
    // A database in a file, that a second connection can open.
    await app.close();
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-sweep-"));
    const file = path.join(dataDir, "nootion.db");
    app = await buildApp({
      db: openDb(file),
      config: loadConfig({ APP_SECRET: "test-secret-0123456789", APP_URL: "http://localhost:3000", DATA_DIR: dataDir, DEMO_PAGE: "false", UPDATE_CHECK: "false" }),
    });
    boris = await setupAdmin(app);
    page = await boris.createPage(await boris.personalWorkspace(), "Logement");
    const dropped = await upload(page);
    await sweep();
    const elsewhere = new Database(file);
    try {
      const report = await sweep(AFTER, {
        afterReading: () => void elsewhere.prepare("UPDATE pages SET title = 'Logement 2' WHERE id = ?").run(page),
      });
      expect(report).toEqual({ unused: 1, deleted: 0, held: "changed" });
      expect(rowOf(dropped)).toBeTruthy();
    } finally {
      elsewhere.close();
    }
    expect(await sweep(AFTER)).toMatchObject({ deleted: 1, held: null });
  });

  it("does nothing while an administrator has turned it off, and starts the 7 days again once on", async () => {
    const dropped = await upload(page);
    await sweep();
    expect(unusedSince(app.db, dropped)).not.toBeNull();

    const off = await boris.put("/api/admin/settings", { deleteUnusedFiles: false });
    expect(off.statusCode, off.body).toBe(200);
    expect(off.json().settings.deleteUnusedFiles).toBe(false);
    expect(await sweep(AFTER)).toEqual({ unused: 0, deleted: 0, held: "off" });
    expect(unusedSince(app.db, dropped)).toBeNull();
    expect(await sweep(10 * AFTER)).toMatchObject({ deleted: 0, held: "off" });
    expect(rowOf(dropped)).toBeTruthy();
    // "Delete file" works either way.
    const other = await upload(page);
    expect((await boris.delete(`/api/attachments/${other}?page=${page}`)).statusCode).toBe(200);

    expect((await boris.put("/api/admin/settings", { deleteUnusedFiles: true })).statusCode).toBe(200);
    expect((await sweep(10 * AFTER)).deleted).toBe(0);
    expect(unusedSince(app.db, dropped)).toEqual(at(10 * AFTER));
    expect((await sweep(11 * AFTER)).deleted).toBe(1);
    // The change is in the activity log.
    expect(JSON.stringify((await boris.get("/api/admin/audit?action=settings.changed")).json())).toContain("deleteUnusedFiles");
  });

  it("leaves the files of a space synced with a server (desktop app) to that server", async () => {
    const dropped = await upload(page);
    app.db
      .insert(syncLinks)
      .values({
        workspaceId: ws,
        serverUrl: "https://whispmind.example.com",
        clientId: "c",
        accessToken: "a",
        refreshToken: "r",
        accessExpiresAt: new Date(),
        peerId: "p",
      })
      .run();
    expect(await sweep()).toMatchObject({ unused: 0 });
    expect(await sweep(AFTER)).toMatchObject({ unused: 0, deleted: 0 });
    expect(unusedSince(app.db, dropped)).toBeNull();
    expect(rowOf(dropped)).toBeTruthy();
  });

  it("deletes nothing while a backup or an export reads the files", async () => {
    const dropped = await upload(page);
    await sweep();
    const release = holdFileRemovals();
    expect(await sweep(AFTER)).toMatchObject({ unused: 1, deleted: 0, held: "reading" });
    release();
    const stream = new PassThrough();
    holdFileRemovalsWhile(stream);
    expect(await sweep(AFTER)).toMatchObject({ deleted: 0, held: "reading" });
    stream.end();
    stream.resume();
    await new Promise((resolve) => stream.once("end", resolve));
    expect(await sweep(AFTER)).toMatchObject({ deleted: 1, held: null });
    expect(rowOf(dropped)).toBeUndefined();
  });

  it("only notes files while a plugin that didn't come with Whispmind keeps data: it may name them", async () => {
    const dropped = await upload(page);
    fs.mkdirSync(path.join(dataDir, "plugin-data", "custom-notes"), { recursive: true });
    await sweep();
    expect(unusedSince(app.db, dropped)).not.toBeNull();
    expect(await sweep(AFTER)).toMatchObject({ unused: 1, deleted: 0, held: "plugins" });
    expect(rowOf(dropped)).toBeTruthy();

    // Its folder gone (the plugin removed with its data), the file goes.
    fs.rmSync(path.join(dataDir, "plugin-data", "custom-notes"), { recursive: true });
    expect(await sweep(AFTER)).toMatchObject({ deleted: 1, held: null });
  });

  it("runs one pass at a time", async () => {
    await upload(page);
    const first = sweep();
    expect(sweep()).toBe(first);
    await first;
  });
});
