import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { attachmentReferences } from "../src/attachments.js";
import { fullBackupZip } from "../src/backups.js";
import { CONTENT_FIELD, readContent, writeContent, type ProseMirrorNode } from "../src/collab.js";
import { aiRunProposals, aiRuns, aiRunSteps, attachments, pages, pluginRecords, syncLinks } from "../src/db/schema.js";
import { fileRemovalsHeld, fileStore, holdFileRemovals } from "../src/files.js";
import { recordSnapshot } from "../src/history.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let ws: string;
let page: string;
let other: string;
let file: { id: string; url: string };

const fixture = (name: string) => fs.readFileSync(path.join(import.meta.dirname, "fixtures", name));

async function upload(pageId: string, name = "invoice.png", type = "image/png", by: Client = boris) {
  const boundary = "----whispmind";
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`),
    fixture(name.endsWith(".pdf") ? "rent.pdf" : "invoice.png"),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const res = await by.request("POST", `/api/pages/${pageId}/attachments`, body, { "content-type": `multipart/form-data; boundary=${boundary}` });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().attachment as { id: string; url: string };
}

const doc = (...content: ProseMirrorNode[]): ProseMirrorNode => ({ type: "doc", content });
const image = (url: string): ProseMirrorNode => ({ type: "image", attrs: { src: url, alt: "Invoice" } });
const remove = () => boris.delete(`/api/pages/${page}/attachments/${file.id}`);
const stored = async () => (await fileStore(app.config.dataDir).size(file.id)) !== null;
const row = () => app.db.select().from(attachments).where(eq(attachments.id, file.id)).get();

/** The file is still there, whole: its row, its bytes, and the answer to who asks for it. */
async function kept(res: Awaited<ReturnType<typeof remove>>, named: string) {
  expect(res.statusCode, res.body).toBe(409);
  expect(res.json().error).toBe("attachment_in_use");
  expect(res.json().message).toContain(named);
  expect(row()).toBeTruthy();
  expect(await stored()).toBe(true);
  expect((await boris.get(file.url)).statusCode).toBe(200);
}

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  ws = await boris.personalWorkspace();
  page = await boris.createPage(ws, "Factures");
  other = await boris.createPage(ws, "Lectures");
  file = await upload(page);
});

describe("deleting an attached file for good", () => {
  it("is refused while the page's own content shows it, then done once nothing does", async () => {
    await writeContent(app.collab, app.db, page, doc(image(file.url)), null);
    await kept(await remove(), "Factures");

    await writeContent(app.collab, app.db, page, doc({ type: "paragraph" }), null);
    const res = await remove();
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, deleted: { id: file.id, filename: "invoice.png" } });
    expect(row()).toBeUndefined();
    expect(await stored()).toBe(false);
    expect((await boris.get(file.url)).statusCode).toBe(404);
  });

  it("is refused while another page shows it, in a block or as a link in its text", async () => {
    await writeContent(app.collab, app.db, other, doc(image(file.url)), null);
    await kept(await remove(), "Lectures");

    const link = { type: "text", text: "the invoice", marks: [{ type: "link", attrs: { href: file.url } }] };
    await writeContent(app.collab, app.db, other, doc({ type: "paragraph", content: [link] }), null);
    await kept(await remove(), "Lectures");
  });

  it("is refused while a page in the trash shows it: the page can be restored", async () => {
    await writeContent(app.collab, app.db, other, doc(image(file.url)), null);
    expect((await boris.delete(`/api/pages/${other}`)).statusCode).toBe(200);
    await kept(await remove(), "Lectures");
  });

  it("is refused while a synced block shows it: its content is a page of its own", async () => {
    const res = await boris.post(`/api/pages/${other}/synced-blocks`, {});
    expect(res.statusCode, res.body).toBe(200);
    const block = res.json().id as string;
    await writeContent(app.collab, app.db, block, doc(image(file.url)), null);
    await kept(await remove(), block);
  });

  it("is refused while a template shows it: pages made from it later show the file too", async () => {
    const template = await boris.createPage(ws, "Modèle de facture");
    expect((await boris.patch(`/api/pages/${template}`, { template: true })).statusCode).toBe(200);
    await writeContent(app.collab, app.db, template, doc(image(file.url)), null);
    await kept(await remove(), "Modèle de facture");
  });

  it("is refused while a cover or a file cell uses it", async () => {
    const cover = await boris.patch(`/api/pages/${page}`, { cover: file.url });
    expect(cover.statusCode, cover.body).toBe(200);
    await kept(await remove(), "Factures");

    // Taking the cover off keeps its file among the page's files (the sweep may take it 7 days later: attachment-sweep.test.ts).
    expect((await boris.patch(`/api/pages/${page}`, { cover: null })).statusCode).toBe(200);
    expect(row()).toBeTruthy();
    expect(await stored()).toBe(true);

    // A file cell of a row names the file by its id.
    app.db
      .update(pages)
      .set({ props: { scan: [{ id: file.id, name: "invoice.png" }] } })
      .where(eq(pages.id, other))
      .run();
    await kept(await remove(), "Lectures");
  });

  it("is refused while a page being edited right now shows it, before that page is stored", async () => {
    // Someone has the other page open and has just put the image in it: what they see is ahead of what is stored.
    const connection = await app.collab.openDirectConnection(other);
    try {
      const live = app.collab.documents.get(other)!;
      live.transact(() => {
        const block = new Y.XmlElement("image");
        block.setAttribute("src", file.url);
        live.getXmlFragment(CONTENT_FIELD).insert(0, [block]);
      });
      const onDisk = app.db.select({ json: pages.contentJson }).from(pages).where(eq(pages.id, other)).get()?.json ?? null;
      expect(JSON.stringify(onDisk)).not.toContain(file.id);
      // The stored content alone would let the file go.
      expect(attachmentReferences(app.db, file.id)).toEqual([]);
      expect(attachmentReferences(app.db, file.id, 20, app.collab).map((p) => p.id)).toEqual([other]);

      await kept(await remove(), "Lectures");
    } finally {
      await connection.disconnect();
    }
  });

  it("leaves a file nothing shows among the page's files until it is deleted, on purpose or by the sweep 7 days later", async () => {
    // Uploaded and never placed, or left by a deleted block: it is still listed, and still served.
    expect((await boris.get(`/api/pages/${page}/attachments`)).json().attachments.map((a: { id: string }) => a.id)).toEqual([file.id]);
    expect((await boris.get(file.url)).statusCode).toBe(200);
    expect((await remove()).statusCode).toBe(200);
    expect((await boris.get(`/api/pages/${page}/attachments`)).json().attachments).toEqual([]);
  });
});

describe("Delete file (DELETE /api/attachments/:id)", () => {
  let alice: Client;
  let eve: Client;
  const url = (id: string) => `/api/attachments/${id}`;
  const pdf = (id: string): ProseMirrorNode => ({ type: "fileAttachment", attrs: { url: url(id), name: "rent.pdf", size: 1234, mimeType: "application/pdf" } });
  const picture = (id: string): ProseMirrorNode => ({ type: "image", attrs: { src: url(id) } });
  const sound = (id: string): ProseMirrorNode => ({ type: "audio", attrs: { src: url(id), name: "memo.mp3" } });
  const clip = (id: string): ProseMirrorNode => ({ type: "video", attrs: { src: url(id) } });
  const text = (t: string): ProseMirrorNode => ({ type: "paragraph", content: [{ type: "text", text: t }] });
  const rowOf = (id: string) => app.db.select().from(attachments).where(eq(attachments.id, id)).get();
  const bytes = (id: string) => fileStore(app.config.dataDir).size(id);
  const del = (c: Client, id: string, from?: string) => c.delete(`/api/attachments/${id}${from ? `?page=${from}` : ""}`);

  beforeEach(async () => {
    alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    eve = await inviteUser(app, boris, { name: "Eve", email: "eve@example.com", password: "eve-password" });
    expect((await boris.put(`/api/pages/${page}/shares`, { userId: await alice.id(), role: "editor" })).statusCode).toBe(200);
    expect((await boris.put(`/api/pages/${page}/shares`, { userId: await eve.id(), role: "commenter" })).statusCode).toBe(200);
  });

  it("takes the file and the blocks that show it out of the page: PDF, image, video, sound and file blocks", async () => {
    const rent = await upload(page, "rent.pdf", "application/pdf");
    const column = (...content: ProseMirrorNode[]): ProseMirrorNode => ({ type: "column", content });
    await writeContent(
      app.collab,
      app.db,
      page,
      doc(text("Bail"), pdf(rent.id), picture(file.id), { type: "columns", content: [column(pdf(rent.id)), column(text("À droite"))] }),
      null,
    );

    const res = await del(alice, rent.id, page);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ deleted: true, blocks: 2, cells: 0 });
    // The column left empty keeps a blank line: a column can't be empty.
    expect(readContent(app.collab, app.db, page)).toEqual(
      doc(text("Bail"), picture(file.id), { type: "columns", content: [column({ type: "paragraph" }), column(text("À droite"))] }),
    );
    expect(rowOf(rent.id)).toBeUndefined();
    expect(await bytes(rent.id)).toBeNull();
    expect((await boris.get(url(rent.id))).statusCode).toBe(404);
    // The other file stays.
    expect(await bytes(file.id)).not.toBeNull();
    // In the activity log, with who did it.
    const log = JSON.stringify((await boris.get("/api/admin/audit?action=file.deleted")).json());
    expect(log).toContain("rent.pdf");
    expect(log).toContain("Alice");

    // Images, videos and sounds go with their blocks too.
    for (const block of [picture, clip, sound]) {
      const f = await upload(page);
      await writeContent(app.collab, app.db, page, doc(text("Avant"), block(f.id)), null);
      const r = await del(boris, f.id, page);
      expect(r.json(), block(f.id).type).toEqual({ deleted: true, blocks: 1, cells: 0 });
      expect(readContent(app.collab, app.db, page)).toEqual(doc(text("Avant")));
    }
  });

  it("is refused while another page shows the file, and changes nothing; a page in the trash counts", async () => {
    await writeContent(app.collab, app.db, page, doc(picture(file.id)), null);
    await writeContent(app.collab, app.db, other, doc(text("Copie"), picture(file.id)), null);

    const res = await del(boris, file.id, page);
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: "file_in_use", pages: [{ id: other, title: "Lectures", trashed: false }], elsewhere: 0 });
    expect(res.json().message).toContain("Lectures");
    expect(readContent(app.collab, app.db, page)).toEqual(doc(picture(file.id)));
    expect(await stored()).toBe(true);

    expect((await boris.delete(`/api/pages/${other}`)).statusCode).toBe(200);
    const trashed = await del(boris, file.id, page);
    expect(trashed.json().pages).toEqual([{ id: other, title: "Lectures", trashed: true }]);
    expect(trashed.json().message).toContain("Lectures (dans la corbeille)");

    // Once that page is gone for good, the file can go.
    expect((await boris.delete(`/api/pages/${other}/permanent`)).statusCode).toBe(200);
    expect((await del(boris, file.id, page)).statusCode).toBe(200);
  });

  it("names only the pages the user can see, nor says anything else of the others", async () => {
    const secret = await boris.createPage(ws, "Budget secret");
    await writeContent(app.collab, app.db, secret, doc(picture(file.id)), null);
    for (const res of [await del(alice, file.id, page), await alice.delete(`/api/pages/${page}/attachments/${file.id}`)]) {
      expect(res.statusCode).toBe(409);
      expect(res.body).not.toContain("Budget secret");
      expect(res.body).not.toContain(secret);
    }
    const res = await del(alice, file.id, page);
    expect(res.json()).toMatchObject({ error: "file_in_use", pages: [], elsewhere: 1 });
    expect(res.json().message).toContain("ailleurs");
    // Boris sees that page: it is named to him.
    expect((await del(boris, file.id, page)).json().pages).toEqual([{ id: secret, title: "Budget secret", trashed: false }]);
  });

  it("is refused while the file is a cover, an icon, a link in the page's own text, a template's, a comment's or a mini-site's", async () => {
    const elsewhere = async (where: string) => {
      const res = await del(boris, file.id, page);
      expect(res.statusCode, where).toBe(409);
      return res.json() as { pages: { id: string }[]; elsewhere: number };
    };
    app.db
      .update(pages)
      .set({ cover: url(file.id) })
      .where(eq(pages.id, other))
      .run();
    expect((await elsewhere("cover")).pages).toEqual([{ id: other, title: "Lectures", trashed: false }]);
    app.db
      .update(pages)
      .set({ cover: null, icon: url(file.id) })
      .where(eq(pages.id, other))
      .run();
    expect((await elsewhere("icon")).pages).toEqual([{ id: other, title: "Lectures", trashed: false }]);
    app.db.update(pages).set({ icon: null }).where(eq(pages.id, other)).run();

    // A link in a sentence stays when its blocks go: the page itself is named.
    const linked = { type: "paragraph", content: [{ type: "text", text: "le scan", marks: [{ type: "link", attrs: { href: url(file.id) } }] }] };
    await writeContent(app.collab, app.db, page, doc(picture(file.id), linked), null);
    expect((await elsewhere("link")).pages).toEqual([{ id: page, title: "Factures", trashed: false }]);
    await writeContent(app.collab, app.db, page, doc(picture(file.id)), null);

    // A template: pages made from it later would show the file too.
    const template = await boris.createPage(ws, "Modèle de facture");
    expect((await boris.patch(`/api/pages/${template}`, { template: true })).statusCode).toBe(200);
    await writeContent(app.collab, app.db, template, doc(picture(file.id)), null);
    expect((await elsewhere("template")).pages).toEqual([{ id: template, title: "Modèle de facture", trashed: false }]);
    await writeContent(app.collab, app.db, template, doc(text("Sans image")), null);

    // The image of the page's mini-site: published, it shows the file to anyone with the link.
    expect((await boris.put(`/api/pages/${page}/public-link`, {})).statusCode).toBe(200);
    const site = await boris.put(`/api/pages/${page}/public-link/site`, { enabled: true, imageId: file.id });
    expect(site.statusCode, site.body).toBe(200);
    expect((await elsewhere("mini-site")).pages).toEqual([{ id: page, title: "Factures", trashed: false }]);
    expect((await boris.put(`/api/pages/${page}/public-link/site`, { imageId: null })).statusCode).toBe(200);

    // A comment that links to it.
    const thread = await boris.post(`/api/pages/${other}/comments`, { body: `Voir ${url(file.id)}` });
    expect(thread.statusCode, thread.body).toBe(200);
    expect((await elsewhere("comment")).pages).toEqual([{ id: other, title: "Lectures", trashed: false }]);
  });

  it("goes even though older versions of the page show it", async () => {
    await writeContent(app.collab, app.db, page, doc(picture(file.id)), null);
    recordSnapshot(app.db, page, { content: doc(picture(file.id)), force: true });
    expect((await del(boris, file.id, page)).statusCode).toBe(200);
  });

  it("goes even though a conversation with the assistant or an AI run names it: nobody else could tell what holds it back", async () => {
    await writeContent(app.collab, app.db, page, doc(picture(file.id)), null);
    const userId = await alice.id();
    const said = `The invoice: ${url(file.id)}`;
    app.db.insert(pluginRecords).values({ pluginId: "assistant", userId, kind: "msg", id: "m1", data: JSON.stringify({ content: said }) }).run();
    app.db
      .insert(aiRuns)
      .values({ id: "run", userId, origin: "chat", originId: "chat", recipe: "answer", input: { request: { question: said } }, status: "done", result: { text: said } })
      .run();
    app.db.insert(aiRunSteps).values({ id: "step", runId: "run", seq: 0, kind: "draft", output: { text: said } }).run();
    app.db.insert(aiRunProposals).values({ id: "proposal", runId: "run", seq: 0, tool: "create_page", arguments: { markdown: said }, summary: "A page" }).run();
    expect((await del(boris, file.id, page)).statusCode).toBe(200);
  });

  it("takes the file out of a database's file cell, a row in the trash or a row template holding it back", async () => {
    const database = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Pièces" })).json().database;
    const prop = (await boris.post(`/api/databases/${database.id}/properties`, { name: "Scans", type: "file", config: {} })).json().property;
    const created = (await boris.post(`/api/databases/${database.id}/rows`, { values: {} })).json().row;
    const scan = await upload(created.id, "rent.pdf", "application/pdf");
    const keptFile = await upload(created.id);
    const set = await boris.patch(`/api/databases/${database.id}/rows/${created.id}`, {
      values: {
        [prop.id]: [
          { id: scan.id, name: "rent.pdf" },
          { id: keptFile.id, name: "invoice.png" },
        ],
      },
    });
    expect(set.statusCode, set.body).toBe(200);

    // Another row listing it holds it back (as a copied row would), in the trash too, and so does a row template.
    const second = (await boris.post(`/api/databases/${database.id}/rows`, { values: {} })).json().row;
    app.db
      .update(pages)
      .set({ props: { [prop.id]: [{ id: scan.id, name: "rent.pdf" }] } })
      .where(eq(pages.id, second.id))
      .run();
    expect((await boris.delete(`/api/pages/${second.id}`)).statusCode).toBe(200);
    expect((await del(boris, scan.id, created.id)).json().pages).toMatchObject([{ id: second.id, trashed: true }]);
    app.db.update(pages).set({ props: {} }).where(eq(pages.id, second.id)).run();
    const template = (await boris.post(`/api/databases/${database.id}/templates`, {})).json().template;
    app.db
      .update(pages)
      .set({ props: { [prop.id]: [scan.id] } })
      .where(eq(pages.id, template.id))
      .run();
    expect((await del(boris, scan.id, created.id)).json().pages).toMatchObject([{ id: template.id }]);
    app.db.update(pages).set({ props: {} }).where(eq(pages.id, template.id)).run();

    const res = await del(boris, scan.id, created.id);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ deleted: true, blocks: 0, cells: 1 });
    const props = app.db.select({ props: pages.props }).from(pages).where(eq(pages.id, created.id)).get()!.props!;
    expect(props[prop.id]).toEqual([{ id: keptFile.id, name: "invoice.png" }]);
  });

  it("sets off the row's automations when the file leaves its file cell, as the cell's × does", async () => {
    const database = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Pièces" })).json().database;
    const prop = (await boris.post(`/api/databases/${database.id}/properties`, { name: "Scans", type: "file", config: {} })).json().property;
    const note = (await boris.post(`/api/databases/${database.id}/properties`, { name: "Note", type: "text", config: {} })).json().property;
    const created = (await boris.post(`/api/databases/${database.id}/rows`, { values: {} })).json().row;
    const scan = await upload(created.id, "rent.pdf", "application/pdf");
    const set = await boris.patch(`/api/databases/${database.id}/rows/${created.id}`, { values: { [prop.id]: [{ id: scan.id, name: "rent.pdf" }] } });
    expect(set.statusCode, set.body).toBe(200);
    const made = await boris.post(`/api/databases/${database.id}/automations`, {
      name: "Scan retiré",
      trigger: { type: "property_changed", propertyId: prop.id, to: null },
      steps: [{ type: "update_row", values: { [note.id]: "Scan retiré" } }],
    });
    expect(made.statusCode, made.body).toBe(200);

    const res = await del(boris, scan.id, created.id);
    expect(res.json()).toEqual({ deleted: true, blocks: 0, cells: 1 });
    await app.automations.idle();
    const row = (await boris.get(`/api/databases/${database.id}/rows/${created.id}`)).json().row;
    expect(row.values[note.id]).toBe("Scan retiré");
    // Left empty, as the cell's × leaves it: the app saving the cell next changes nothing, and sets off nothing more.
    expect(row.values[prop.id]).toBeNull();
    expect((await boris.patch(`/api/databases/${database.id}/rows/${created.id}`, { values: { [prop.id]: [] } })).statusCode).toBe(200);
    await app.automations.idle();
    const runs = (await boris.get(`/api/databases/${database.id}/automations`)).json().automations[0].runs;
    expect(runs).toHaveLength(1);
    expect(runs).toMatchObject([{ rowId: created.id, error: null }]);
  });

  it("deletes a file nothing shows, without a page", async () => {
    expect((await del(boris, file.id)).statusCode).toBe(200);
    expect(rowOf(file.id)).toBeUndefined();
  });

  it("needs an editor of the file's page and of the page it is deleted from, both unlocked", async () => {
    await writeContent(app.collab, app.db, page, doc(picture(file.id)), null);
    // A commenter, like someone the page isn't shared with, gets a 404 (nothing about the page is told).
    expect((await del(eve, file.id, page)).statusCode).toBe(404);
    // Alice can edit the file's page, not this one.
    expect((await del(alice, file.id, other)).statusCode).toBe(404);
    expect((await boris.patch(`/api/pages/${other}`, { locked: true })).statusCode).toBe(200);
    expect((await del(boris, file.id, other)).statusCode).toBe(423);
    expect((await boris.patch(`/api/pages/${page}`, { locked: true })).statusCode).toBe(200);
    expect((await del(boris, file.id, page)).statusCode).toBe(423);
    expect(await stored()).toBe(true);
  });

  it("keeps the file of a locked page when it is deleted from another page that shows it", async () => {
    // Only the other page shows it, and only the page it belongs to is locked.
    await writeContent(app.collab, app.db, other, doc(picture(file.id)), null);
    expect((await boris.patch(`/api/pages/${page}`, { locked: true })).statusCode).toBe(200);
    expect((await del(boris, file.id, other)).statusCode).toBe(423);
    expect(rowOf(file.id)).toBeTruthy();
    expect(await stored()).toBe(true);
  });

  it("is refused to guests and to API tokens, which keep the older request", async () => {
    // A guest who may edit the page: a file deleted for good can't come back, like a page deleted for good.
    const invited = await boris.post(`/api/pages/${page}/guests`, { email: "gina@dehors.fr", role: "editor" });
    expect(invited.statusCode, invited.body).toBe(200);
    const gina = new Client(app);
    const token = invited.json().url.split("/invite/")[1];
    expect(
      (await gina.post(`/api/invitations/${token}/accept`, { name: "Gina", email: "gina@dehors.fr", password: "gina-password", locale: "fr" })).statusCode,
    ).toBe(200);
    expect((await gina.get(url(file.id))).statusCode).toBe(200);
    for (const res of [await del(gina, file.id, page), await gina.delete(`/api/pages/${page}/attachments/${file.id}`)]) {
      expect(res.statusCode).toBe(403);
      expect(res.json().error).toBe("guest_forbidden");
    }
    expect(rowOf(file.id)).toBeTruthy();

    const made = await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null });
    expect(made.statusCode, made.body).toBe(200);
    // A client with the token alone, no session.
    const script = new Client(app);
    const bearer = { authorization: `Bearer ${made.json().token}` };
    const refused = await script.request("DELETE", `/api/attachments/${file.id}?page=${page}`, undefined, bearer);
    expect(refused.statusCode).toBe(403);
    expect(refused.json().error).toBe("token_not_allowed");
    expect(rowOf(file.id)).toBeTruthy();
    const done = await script.request("DELETE", `/api/pages/${page}/attachments/${file.id}`, undefined, bearer);
    expect(done.statusCode, done.body).toBe(200);
    expect(rowOf(file.id)).toBeUndefined();
  });

  it("leaves the files of a space synced with a server (desktop app) to that server", async () => {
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
    for (const res of [await del(boris, file.id, page), await remove()]) {
      expect(res.statusCode).toBe(409);
      expect(res.json().error).toBe("file_space_synced");
    }
    expect(rowOf(file.id)).toBeTruthy();
    expect(await stored()).toBe(true);
  });

  it("takes 30 deletions a minute from each person and each token, whatever their address", async () => {
    // Each one reads the whole database. A file that doesn't exist counts too.
    const missing = randomUUID();
    for (let i = 0; i < 30; i++) expect((await boris.delete(`/api/pages/${page}/attachments/${missing}`)).statusCode).toBe(404);
    const refused = await boris.delete(`/api/pages/${page}/attachments/${missing}`);
    expect(refused.statusCode).toBe(429);
    expect((await del(boris, missing, page)).statusCode).toBe(404);
    // Alice comes from the same address (as agents' calls all do): her own count.
    expect((await alice.delete(`/api/pages/${page}/attachments/${missing}`)).statusCode).toBe(404);
    // And so has a token, even Boris's.
    const made = await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null });
    const bearer = { authorization: `Bearer ${made.json().token}` };
    expect((await new Client(app).request("DELETE", `/api/pages/${page}/attachments/${missing}`, undefined, bearer)).statusCode).toBe(404);
  });
});

describe("deleting files while a backup is written", () => {
  const bytes = (id: string) => fileStore(app.config.dataDir).size(id);
  const rowOf = (id: string) => app.db.select().from(attachments).where(eq(attachments.id, id)).get();
  const readAll = async (stream: NodeJS.ReadableStream) => {
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks);
  };

  it("keeps a deleted file until the backup that lists it is written, then removes it", async () => {
    const { stream } = await fullBackupZip(app);
    // Its copy of the database still has the file's row: the file goes in the zip too.
    const res = await boris.delete(`/api/attachments/${file.id}`);
    expect(res.statusCode, res.body).toBe(200);
    expect(rowOf(file.id)).toBeUndefined();
    expect(await bytes(file.id)).not.toBeNull();
    expect((await readAll(stream)).includes(`uploads/${file.id}`)).toBe(true);
    await vi.waitFor(async () => expect(await bytes(file.id)).toBeNull());
  });

  it("keeps the files of a page deleted for good until the backup is done, through either request", async () => {
    const second = await upload(page, "rent.pdf", "application/pdf");
    const kept = await upload(other);
    const release = holdFileRemovals();
    try {
      expect((await remove()).statusCode).toBe(200);
      expect((await boris.delete(`/api/pages/${other}`)).statusCode).toBe(200);
      expect((await boris.delete(`/api/pages/${other}/permanent`)).statusCode).toBe(200);
      expect(rowOf(file.id)).toBeUndefined();
      expect(rowOf(kept.id)).toBeUndefined();
      for (const id of [file.id, kept.id]) expect(await bytes(id), id).not.toBeNull();
    } finally {
      release();
    }
    for (const id of [file.id, kept.id]) await vi.waitFor(async () => expect(await bytes(id), id).toBeNull());
    // The others stay.
    expect(await bytes(second.id)).not.toBeNull();
  });

  it("fails the backup, not the server, when a stored file goes away while it is written", async () => {
    // Removed by hand, behind the server's back.
    const stray = path.join(app.config.dataDir, "uploads", randomUUID());
    fs.writeFileSync(stray, "x".repeat(4096));
    const { stream } = await fullBackupZip(app);
    fs.rmSync(stray);
    const sink = new Writable({ write: (_chunk, _encoding, done) => done() });
    await expect(pipeline(stream, sink)).rejects.toThrow(/ENOENT/);
    // Nothing is held back afterwards.
    expect(fileRemovalsHeld()).toBe(false);
  });
});
