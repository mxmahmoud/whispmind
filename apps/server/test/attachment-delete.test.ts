import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { attachmentReferences } from "../src/attachments.js";
import { CONTENT_FIELD, writeContent, type ProseMirrorNode } from "../src/collab.js";
import { attachments, pages } from "../src/db/schema.js";
import { fileStore } from "../src/files.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let ws: string;
let page: string;
let other: string;
let file: { id: string; url: string };

const fixture = (name: string) => fs.readFileSync(path.join(import.meta.dirname, "fixtures", name));

async function upload(pageId: string, name = "invoice.png", type = "image/png") {
  const boundary = "----whispmind";
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`),
    fixture("invoice.png"),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const res = await boris.request("POST", `/api/pages/${pageId}/attachments`, body, { "content-type": `multipart/form-data; boundary=${boundary}` });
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
    await writeContent(app.collab, app.db, page, doc(image(file.url)));
    await kept(await remove(), "Factures");

    await writeContent(app.collab, app.db, page, doc({ type: "paragraph" }));
    const res = await remove();
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, deleted: { id: file.id, filename: "invoice.png" } });
    expect(row()).toBeUndefined();
    expect(await stored()).toBe(false);
    expect((await boris.get(file.url)).statusCode).toBe(404);
  });

  it("is refused while another page shows it, in a block or as a link in its text", async () => {
    await writeContent(app.collab, app.db, other, doc(image(file.url)));
    await kept(await remove(), "Lectures");

    const link = { type: "text", text: "the invoice", marks: [{ type: "link", attrs: { href: file.url } }] };
    await writeContent(app.collab, app.db, other, doc({ type: "paragraph", content: [link] }));
    await kept(await remove(), "Lectures");
  });

  it("is refused while a page in the trash shows it: the page can be restored", async () => {
    await writeContent(app.collab, app.db, other, doc(image(file.url)));
    expect((await boris.delete(`/api/pages/${other}`)).statusCode).toBe(200);
    await kept(await remove(), "Lectures");
  });

  it("is refused while a synced block shows it: its content is a page of its own", async () => {
    const res = await boris.post(`/api/pages/${other}/synced-blocks`, {});
    expect(res.statusCode, res.body).toBe(200);
    const block = res.json().id as string;
    await writeContent(app.collab, app.db, block, doc(image(file.url)));
    await kept(await remove(), block);
  });

  it("is refused while a template shows it: pages made from it later show the file too", async () => {
    const template = await boris.createPage(ws, "Modèle de facture");
    expect((await boris.patch(`/api/pages/${template}`, { template: true })).statusCode).toBe(200);
    await writeContent(app.collab, app.db, template, doc(image(file.url)));
    await kept(await remove(), "Modèle de facture");
  });

  it("is refused while a cover or a file cell uses it", async () => {
    const cover = await boris.patch(`/api/pages/${page}`, { cover: file.url });
    expect(cover.statusCode, cover.body).toBe(200);
    await kept(await remove(), "Factures");

    // Taking the cover off keeps its file among the page's files: nothing deletes it on its own.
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

  it("leaves a file nothing shows among the page's files until it is deleted on purpose", async () => {
    // Uploaded and never placed, or left by a deleted block: it is still listed, and still served.
    expect((await boris.get(`/api/pages/${page}/attachments`)).json().attachments.map((a: { id: string }) => a.id)).toEqual([file.id]);
    expect((await boris.get(file.url)).statusCode).toBe(200);
    expect((await remove()).statusCode).toBe(200);
    expect((await boris.get(`/api/pages/${page}/attachments`)).json().attachments).toEqual([]);
  });
});
