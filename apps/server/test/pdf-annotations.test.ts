import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import {
  PDF_AREAS_PER_FILE,
  PDF_AREAS_PER_PAGE,
  PDF_HIGHLIGHT_RECTS,
  PDF_HIGHLIGHT_TEXT,
  PDF_HIGHLIGHTS_PER_FILE,
  PDF_HIGHLIGHTS_PER_PERSON,
  type PdfDocumentInfo,
  type PdfHighlight,
} from "@whispmind/shared";
import { eq } from "drizzle-orm";
import { readContent } from "../src/collab.js";
import { attachments, comments, commentThreads, pages, pdfHighlights } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let eve: Client;
let ws: string;
let page: string;
let file: string;

const fixture = (name: string) => fs.readFileSync(path.join(import.meta.dirname, "fixtures", name));

async function upload(c: Client, pageId: string, name: string, type: string, data: Buffer) {
  const boundary = "----whispmind";
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`),
    data,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const res = await c.request("POST", `/api/pages/${pageId}/attachments`, body, { "content-type": `multipart/form-data; boundary=${boundary}` });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().attachment.id as string;
}

const RECTS = [
  { x: 0.1, y: 0.2, w: 0.5, h: 0.02 },
  { x: 0.1, y: 0.23, w: 0.3, h: 0.02 },
];

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  eve = await inviteUser(app, boris, { name: "Eve", email: "eve@example.com", password: "eve-password" });
  ws = await boris.personalWorkspace();
  page = await boris.createPage(ws, "Bail");
  await boris.put(`/api/pages/${page}/shares`, { userId: await alice.id(), role: "commenter" });
  await boris.put(`/api/pages/${page}/shares`, { userId: await eve.id(), role: "viewer" });
  file = await upload(boris, page, "quittance.pdf", "application/pdf", fixture("rent.pdf"));
});

const pdfOf = async (c: Client) => (await c.get(`/api/attachments/${file}/pdf`)).json().pdf as PdfDocumentInfo;
const highlight = async (c: Client, body: Record<string, unknown> = {}) =>
  c.post(`/api/attachments/${file}/highlights`, { page: 1, rects: RECTS, text: "Loyer de mars", ...body });

/** Highlights written straight into the database, past the rate limit of the route (null: by a deleted account). */
function addRows(n: number, createdBy: string | null, { page = 1, rects = RECTS }: { page?: number; rects?: typeof RECTS } = {}) {
  for (let i = 0; i < n; i++) {
    app.db
      .insert(pdfHighlights)
      .values({ id: randomUUID(), attachmentId: file, page, rects, text: `Ligne ${i}`, createdBy })
      .run();
  }
}

/** As many rectangles as a highlight may have, one per line. */
const LINES = Array.from({ length: PDF_HIGHLIGHT_RECTS }, (_, i) => ({ x: 0.1, y: i / 100, w: 0.5, h: 0.009 }));

describe("PDF highlights", () => {
  it("are added by commenters and read by everyone who can read the page", async () => {
    expect(await pdfOf(boris)).toMatchObject({
      attachmentId: file,
      pageId: page,
      filename: "quittance.pdf",
      url: `/api/attachments/${file}?noredirect`,
      canAnnotate: true,
      highlights: [],
    });

    const res = await highlight(alice, { color: "green", page: 2 });
    expect(res.statusCode, res.body).toBe(200);
    const h: PdfHighlight = res.json().highlight;
    expect(h).toMatchObject({ page: 2, rects: RECTS, text: "Loyer de mars", color: "green", threadId: null, authorName: "Alice", canEdit: true });
    await highlight(boris, { page: 1 });

    // Sorted by page; a viewer reads them but can't add any.
    const seen = await pdfOf(eve);
    expect(seen.canAnnotate).toBe(false);
    expect(seen.highlights.map((x) => [x.page, x.authorName, x.canEdit])).toEqual([
      [1, "Boris", false],
      [2, "Alice", false],
    ]);
    expect((await highlight(eve)).statusCode).toBe(403);

    // Nobody outside the page, and only PDFs.
    const zoe = await inviteUser(app, boris, { name: "Zoé", email: "zoe@example.com", password: "zoe-password" });
    expect((await zoe.get(`/api/attachments/${file}/pdf`)).statusCode).toBe(404);
    expect((await highlight(zoe)).statusCode).toBe(404);
    const text = await upload(boris, page, "notes.txt", "text/plain", Buffer.from("bonjour"));
    expect((await boris.get(`/api/attachments/${text}/pdf`)).statusCode).toBe(404);
  });

  it("refuse rectangles off the page and empty words", async () => {
    expect((await highlight(boris, { rects: [{ x: 0.9, y: 0.1, w: 1.5, h: 0.1 }] })).statusCode).toBe(400);
    // Each number is a fraction, but the rectangle ends past the page's edge.
    expect((await highlight(boris, { rects: [{ x: 0.9, y: 0.1, w: 0.5, h: 0.1 }] })).statusCode).toBe(400);
    expect((await highlight(boris, { rects: [{ x: 0.1, y: 0.95, w: 0.2, h: 0.1 }] })).statusCode).toBe(400);
    expect((await highlight(boris, { rects: [] })).statusCode).toBe(400);
    expect((await highlight(boris, { text: "   " })).statusCode).toBe(400);
    expect((await highlight(boris, { color: "orange" })).statusCode).toBe(400);
    // Up to the edge, rounding included.
    expect((await highlight(boris, { rects: [{ x: 0.9167, y: 0.0625, w: 0.0833, h: 0.9375 }] })).statusCode).toBe(200);
  });

  it("stay small: a few rectangles kept to four decimals, and words on one line", async () => {
    expect((await highlight(boris, { rects: LINES })).statusCode).toBe(200);
    expect((await highlight(boris, { rects: [...LINES, RECTS[0]] })).statusCode).toBe(400);
    expect((await highlight(boris, { text: "a".repeat(PDF_HIGHLIGHT_TEXT) })).statusCode).toBe(200);
    expect((await highlight(boris, { text: "a".repeat(PDF_HIGHLIGHT_TEXT + 1) })).statusCode).toBe(400);
    for (const text of ["Loyer\u0000de mars", "Loyer\nde mars", "Loyer\u001bde mars"]) expect((await highlight(boris, { text })).statusCode).toBe(400);

    // Whatever the precision sent, the server keeps a ten-thousandth of the page, still inside it.
    const sent = Array.from({ length: PDF_HIGHLIGHT_RECTS }, (_, i) => {
      const x = 0.123456789 + i * 0.0137;
      const y = 0.00005 + i * 0.0191;
      return { x, y, w: 1 - x, h: Math.min(0.0123456, 1 - y) };
    });
    const res = await highlight(boris, { rects: sent });
    expect(res.statusCode, res.body).toBe(200);
    const rects = (res.json().highlight as PdfHighlight).rects;
    expect(rects[0]!.x).toBe(0.1235);
    for (const r of rects) {
      for (const v of [r.x, r.y, r.w, r.h]) expect(Math.round(v * 10_000) / 10_000).toBe(v);
      expect(r.x + r.w).toBeLessThanOrEqual(1 + 1e-9);
      expect(r.y + r.h).toBeLessThanOrEqual(1 + 1e-9);
    }
    const stored = app.db.select().from(pdfHighlights).where(eq(pdfHighlights.id, res.json().highlight.id)).get()!;
    expect(stored.rects).toEqual(rects);
  });

  it("are changed and removed by their author or an editor", async () => {
    const mine = (await highlight(alice)).json().highlight as PdfHighlight;
    const boris1 = (await highlight(boris)).json().highlight as PdfHighlight;
    // Alice (commenter) can't touch Boris's; Boris (owner) can touch Alice's.
    expect((await alice.patch(`/api/pdf-highlights/${boris1.id}`, { color: "pink" })).statusCode).toBe(403);
    expect((await alice.delete(`/api/pdf-highlights/${boris1.id}`)).statusCode).toBe(403);
    expect((await alice.patch(`/api/pdf-highlights/${mine.id}`, { color: "blue" })).json().highlight.color).toBe("blue");
    expect((await boris.patch(`/api/pdf-highlights/${mine.id}`, { color: "pink" })).json().highlight.color).toBe("pink");
    expect((await eve.delete(`/api/pdf-highlights/${mine.id}`)).statusCode).toBe(403);
    expect((await boris.delete(`/api/pdf-highlights/${mine.id}`)).statusCode).toBe(200);
    expect((await pdfOf(alice)).highlights.map((h) => h.id)).toEqual([boris1.id]);
  });

  it("stay out of reach of their author once only allowed to read", async () => {
    const mine = (await highlight(alice)).json().highlight as PdfHighlight;
    await boris.put(`/api/pages/${page}/shares`, { userId: await alice.id(), role: "viewer" });
    expect((await pdfOf(alice)).highlights[0]).toMatchObject({ id: mine.id, canEdit: false });
    expect((await alice.patch(`/api/pdf-highlights/${mine.id}`, { color: "blue" })).statusCode).toBe(403);
    expect((await alice.delete(`/api/pdf-highlights/${mine.id}`)).statusCode).toBe(403);
    expect((await highlight(alice)).statusCode).toBe(403);
    expect((await pdfOf(boris)).highlights.map((h) => [h.id, h.color])).toEqual([[mine.id, "yellow"]]);
  });

  it("are limited in number, per file and per person", async () => {
    addRows(PDF_HIGHLIGHTS_PER_PERSON, await alice.id());
    const own = await highlight(alice);
    expect(own.statusCode).toBe(409);
    expect(own.json().error).toBe("too_many_highlights");
    // Others still can, up to the limit of the file.
    expect((await highlight(boris)).statusCode).toBe(200);
    addRows(PDF_HIGHLIGHTS_PER_FILE - PDF_HIGHLIGHTS_PER_PERSON - 1, null, { page: 2 });
    const full = await highlight(boris);
    expect(full.statusCode).toBe(409);
    expect(full.json().error).toBe("too_many_highlights");
    expect((await pdfOf(eve)).highlights).toHaveLength(PDF_HIGHLIGHTS_PER_FILE);
    // Deleting one makes room again.
    const one = (await pdfOf(boris)).highlights.find((h) => h.authorName === "Boris")!;
    expect((await boris.delete(`/api/pdf-highlights/${one.id}`)).statusCode).toBe(200);
    expect((await highlight(boris)).statusCode).toBe(200);
  });

  it("are limited in areas drawn, per page of the file and per file", async () => {
    // A page full of areas takes no more, the next page still does.
    const perPage = PDF_AREAS_PER_PAGE / PDF_HIGHLIGHT_RECTS;
    addRows(perPage, null, { page: 1, rects: LINES });
    const page1 = await highlight(boris, { page: 1, rects: [RECTS[0]] });
    expect(page1.statusCode).toBe(409);
    expect(page1.json().error).toBe("too_many_highlights");
    expect((await highlight(boris, { page: 2, rects: [RECTS[0]] })).statusCode).toBe(200);
    // The file full of areas, on other pages: none anywhere, well under the number of highlights it may have.
    for (let n = 0; n < (PDF_AREAS_PER_FILE - PDF_AREAS_PER_PAGE) / PDF_AREAS_PER_PAGE; n++) addRows(perPage, null, { page: 3 + n, rects: LINES });
    const full = await highlight(boris, { page: 500, rects: [RECTS[0]] });
    expect(full.statusCode).toBe(409);
    expect(full.json().error).toBe("too_many_highlights");
    expect((await pdfOf(eve)).highlights.length).toBeLessThan(PDF_HIGHLIGHTS_PER_FILE);
  });

  it("start a comment thread on the page, shown with the file and the page of the PDF", async () => {
    const h = (await highlight(alice, { page: 3, text: "Charges : 45 €" })).json().highlight as PdfHighlight;
    const res = await alice.post(`/api/pages/${page}/comments`, { body: "Les charges ont augmenté ?", pdfHighlight: h.id, quote: "ignored" });
    expect(res.statusCode, res.body).toBe(200);
    const thread = res.json().thread;
    expect(thread).toMatchObject({
      anchor: null,
      quote: "Charges : 45 €",
      pdf: { highlightId: h.id, attachmentId: file, filename: "quittance.pdf", page: 3 },
      comments: [{ authorName: "Alice", body: "Les charges ont augmenté ?" }],
    });
    expect((await pdfOf(boris)).highlights[0]!.threadId).toBe(thread.id);
    // Seen in the page's comments too, and only one thread per highlight.
    const threads = (await boris.get(`/api/pages/${page}/comments`)).json().threads;
    expect(threads[0].pdf.highlightId).toBe(h.id);
    expect((await boris.post(`/api/pages/${page}/comments`, { body: "Encore", pdfHighlight: h.id })).statusCode).toBe(409);

    // A highlight of another page's file isn't one of this page.
    const other = await boris.createPage(ws, "Autre");
    expect((await boris.post(`/api/pages/${other}/comments`, { body: "?", pdfHighlight: h.id })).statusCode).toBe(404);

    // Deleting the highlight keeps the discussion, without the link to the file.
    await boris.delete(`/api/pdf-highlights/${h.id}`);
    const after = (await boris.get(`/api/pages/${page}/comments`)).json().threads;
    expect(after[0]).toMatchObject({ id: thread.id, quote: "Charges : 45 €", pdf: null });
  });

  it("in a synced block are discussed and linked to in the page the block lives in", async () => {
    // A synced block made in the page, with a PDF its editor attached to the block's hidden page.
    const block = (await boris.post(`/api/pages/${page}/synced-blocks`, {})).json().id as string;
    const inBlock = await upload(boris, block, "bail.pdf", "application/pdf", fixture("rent.pdf"));
    expect(app.db.select().from(attachments).where(eq(attachments.id, inBlock)).get()!.pageId).toBe(block);
    const info = (await alice.get(`/api/attachments/${inBlock}/pdf`)).json().pdf as PdfDocumentInfo;
    expect(info.pageId).toBe(page);
    const h = (await alice.post(`/api/attachments/${inBlock}/highlights`, { page: 2, rects: RECTS, text: "Clause 4" })).json().highlight as PdfHighlight;

    // Not a thread of the hidden page, which never shows.
    expect((await alice.post(`/api/pages/${block}/comments`, { body: "?", pdfHighlight: h.id })).statusCode).toBe(404);
    // A thread of the page: listed with its comments, answered there, and what mentions lead to.
    const borisId = await boris.id();
    const res = await alice.post(`/api/pages/${page}/comments`, { body: `<@${borisId}> à vérifier`, pdfHighlight: h.id });
    expect(res.statusCode, res.body).toBe(200);
    const thread = res.json().thread;
    expect(thread).toMatchObject({ pageId: page, quote: "Clause 4", pdf: { highlightId: h.id, attachmentId: inBlock, filename: "bail.pdf", page: 2 } });
    expect(app.db.select().from(commentThreads).where(eq(commentThreads.id, thread.id)).get()!.pageId).toBe(page);
    expect((await boris.get(`/api/pages/${page}/comments`)).json().threads.map((th: { id: string }) => th.id)).toEqual([thread.id]);
    expect((await boris.post(`/api/comments/threads/${thread.id}/replies`, { body: "Vu" })).statusCode).toBe(200);
    const mention = (await boris.get("/api/comments/notifications")).json().notifications.find((n: { threadId: string }) => n.threadId === thread.id);
    expect(mention).toMatchObject({ kind: "mention", pageId: page });

    // A quote links back to the passage through the page too.
    const notes = await boris.createPage(ws, "Notes");
    expect((await boris.post(`/api/pdf-highlights/${h.id}/quote`, { pageId: notes })).statusCode).toBe(200);
    const content = readContent(app.collab, app.db, notes).content ?? [];
    const link = content.flatMap((n) => n.content ?? []).find((n) => n.marks?.some((m) => m.type === "link"));
    expect(link?.marks?.[0]?.attrs?.href).toBe(`/page/${page}?pdf=${inBlock}&hl=${h.id}`);
  });

  it("in a synced block keep the threads kept on the block's hidden page, shown with the page's", async () => {
    // As an earlier version left them: a thread on the hidden page of a synced block made in the page.
    const block = (await boris.post(`/api/pages/${page}/synced-blocks`, {})).json().id as string;
    const inBlock = await upload(boris, block, "bail.pdf", "application/pdf", fixture("rent.pdf"));
    const h = (await alice.post(`/api/attachments/${inBlock}/highlights`, { page: 1, rects: RECTS, text: "Clause 9" })).json().highlight as PdfHighlight;
    const older = randomUUID();
    app.db.insert(commentThreads).values({ id: older, pageId: block, quote: "Clause 9" }).run();
    app.db.insert(comments).values({ id: randomUUID(), threadId: older, authorId: await alice.id(), body: "Avant" }).run();
    app.db.update(pdfHighlights).set({ threadId: older }).where(eq(pdfHighlights.id, h.id)).run();
    const own = (await boris.post(`/api/pages/${page}/comments`, { body: "Sur la page" })).json().thread.id as string;

    const threads = (await eve.get(`/api/pages/${page}/comments`)).json().threads as { id: string; pdf: { highlightId: string } | null }[];
    expect(threads.map((th) => th.id).sort()).toEqual([older, own].sort());
    expect(threads.find((th) => th.id === older)!.pdf?.highlightId).toBe(h.id);
    // Answered as before; in the trash, the block's threads go with it.
    expect((await alice.post(`/api/comments/threads/${older}/replies`, { body: "Toujours là" })).statusCode).toBe(200);
    app.db.update(pages).set({ deletedAt: new Date() }).where(eq(pages.id, block)).run();
    expect((await eve.get(`/api/pages/${page}/comments`)).json().threads.map((th: { id: string }) => th.id)).toEqual([own]);
  });

  it("start a new thread once the old one is gone, and refuse a thread about a passage and a highlight", async () => {
    const h = (await highlight(alice)).json().highlight as PdfHighlight;
    const first = (await alice.post(`/api/pages/${page}/comments`, { body: "Premier", pdfHighlight: h.id })).json().thread;
    // Its only comment deleted, the thread goes and the highlight is free again.
    expect((await alice.delete(`/api/comments/${first.comments[0].id}`)).statusCode).toBe(200);
    expect((await pdfOf(alice)).highlights[0]!.threadId).toBeNull();
    const second = await alice.post(`/api/pages/${page}/comments`, { body: "Second", pdfHighlight: h.id });
    expect(second.statusCode, second.body).toBe(200);
    expect((await pdfOf(alice)).highlights[0]!.threadId).toBe(second.json().thread.id);

    // About a passage of the page or about a highlight, not both; a refused request leaves nothing behind.
    const h2 = (await highlight(alice)).json().highlight as PdfHighlight;
    const both = await alice.post(`/api/pages/${page}/comments`, { body: "Les deux", pdfHighlight: h2.id, anchor: { start: "AAAA", end: "AAAB" }, quote: "x" });
    expect(both.statusCode).toBe(400);
    const threads = (await alice.get(`/api/pages/${page}/comments`)).json().threads as { id: string }[];
    expect(threads.map((th) => th.id)).toEqual([second.json().thread.id]);
    expect((await pdfOf(alice)).highlights.find((x) => x.id === h2.id)!.threadId).toBeNull();
  });

  it("never leave half a thread: the thread, its link from the highlight and its first comment go together", async () => {
    const h = (await highlight(alice)).json().highlight as PdfHighlight;
    // The first comment can't be written, after the thread and the link were.
    app.db.$client.exec("CREATE TEMP TRIGGER no_comment BEFORE INSERT ON comments BEGIN SELECT RAISE(ABORT, 'no comment'); END");
    try {
      const res = await alice.post(`/api/pages/${page}/comments`, { body: "Perdu", pdfHighlight: h.id });
      expect(res.statusCode).toBeGreaterThanOrEqual(500);
    } finally {
      app.db.$client.exec("DROP TRIGGER no_comment");
    }
    expect(app.db.select().from(commentThreads).all()).toHaveLength(0);
    expect(app.db.select().from(comments).all()).toHaveLength(0);
    expect((await pdfOf(alice)).highlights[0]!.threadId).toBeNull();
    // Nothing is in the way of the next try.
    const again = await alice.post(`/api/pages/${page}/comments`, { body: "Trouvé", pdfHighlight: h.id });
    expect(again.statusCode, again.body).toBe(200);
    expect((await pdfOf(alice)).highlights[0]!.threadId).toBe(again.json().thread.id);
  });

  it("are quoted at the end of another page, linked back to the passage", async () => {
    const h = (await highlight(alice, { page: 2, text: "Montant total : 845 €" })).json().highlight as PdfHighlight;
    const notes = await boris.createPage(ws, "Notes");
    // Quoting takes editing the other page.
    await boris.put(`/api/pages/${notes}/shares`, { userId: await alice.id(), role: "commenter" });
    expect((await alice.post(`/api/pdf-highlights/${h.id}/quote`, { pageId: notes })).statusCode).toBe(404);
    const res = await boris.post(`/api/pdf-highlights/${h.id}/quote`, { pageId: notes });
    expect(res.statusCode, res.body).toBe(200);

    const content = readContent(app.collab, app.db, notes).content ?? [];
    const quote = content.find((n) => n.type === "blockquote");
    expect(quote?.content?.[0]?.content?.[0]?.text).toBe("Montant total : 845 €");
    const source = content[content.indexOf(quote!) + 1]!;
    const link = source.content?.find((n) => n.marks?.some((m) => m.type === "link"));
    expect(link?.text).toBe("quittance.pdf, p. 2");
    expect(link?.marks?.[0]?.attrs?.href).toBe(`/page/${page}?pdf=${file}&hl=${h.id}`);

    // Not into a locked page, nor into a database.
    await boris.patch(`/api/pages/${notes}`, { locked: true });
    expect((await boris.post(`/api/pdf-highlights/${h.id}/quote`, { pageId: notes })).statusCode).toBe(423);
    const database = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Factures" })).json().database.id as string;
    const refused = await boris.post(`/api/pdf-highlights/${h.id}/quote`, { pageId: database });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe("not_a_page");
  });

  it("are quoted as any other edit of the page, under a file name that reads in order", async () => {
    // A name with a bidirectional override and a control character, as an upload may bring.
    app.db.update(attachments).set({ filename: "quit\u202etance\u0007.pdf\u2066" }).where(eq(attachments.id, file)).run();
    const h = (await highlight(boris, { page: 4 })).json().highlight as PdfHighlight;
    const notes = await boris.createPage(ws, "Notes");
    await boris.put(`/api/pages/${notes}/shares`, { userId: await alice.id(), role: "editor" });
    const before = app.db.select({ updatedAt: pages.updatedAt }).from(pages).where(eq(pages.id, notes)).get()!.updatedAt;
    await new Promise((resolve) => setTimeout(resolve, 5));

    expect((await alice.post(`/api/pdf-highlights/${h.id}/quote`, { pageId: notes })).statusCode).toBe(200);

    const row = app.db.select({ updatedAt: pages.updatedAt, updatedBy: pages.updatedBy }).from(pages).where(eq(pages.id, notes)).get()!;
    expect(row.updatedBy).toBe(await alice.id());
    expect(row.updatedAt.getTime()).toBeGreaterThan(before.getTime());
    const content = readContent(app.collab, app.db, notes).content ?? [];
    const link = content.flatMap((n) => n.content ?? []).find((n) => n.marks?.some((m) => m.type === "link"));
    expect(link?.text).toBe("quittance.pdf, p. 4");
  });

  it("go with their file, hide with its page in the trash and come back with it", async () => {
    await highlight(boris);
    const count = () => app.db.select().from(pdfHighlights).all().length;
    expect(count()).toBe(1);
    // A page in the trash: its files and their highlights can't be read, nor added to.
    await boris.delete(`/api/pages/${page}`);
    expect((await boris.get(`/api/attachments/${file}/pdf`)).statusCode).toBe(404);
    expect((await highlight(boris)).statusCode).toBe(404);
    // Restored, they are back as they were.
    expect((await boris.post(`/api/pages/${page}/restore`)).statusCode).toBe(200);
    expect((await pdfOf(boris)).highlights.map((h) => h.text)).toEqual(["Loyer de mars"]);
    // The file gone, its highlights go too.
    app.db.delete(attachments).where(eq(attachments.id, file)).run();
    expect(count()).toBe(0);
  });

  it("are not open to personal tokens", async () => {
    const created = await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null });
    expect(created.statusCode, created.body).toBe(200);
    const auth = { authorization: `Bearer ${created.json().token}` };
    const call = (method: string, url: string, body?: unknown) => app.inject({ method: method as "GET", url, headers: auth, payload: body as object });
    const refused = async (method: string, url: string, body?: unknown) => {
      const res = await call(method, url, body);
      expect(res.statusCode, `${method} ${url}`).toBe(403);
      expect(res.json().error).toBe("token_not_allowed");
    };
    await refused("GET", `/api/attachments/${file}/pdf`);
    await refused("POST", `/api/attachments/${file}/highlights`, { page: 1, rects: RECTS, text: "x" });
    expect(app.db.select().from(pdfHighlights).all()).toHaveLength(0);

    // One made in the app stays as it is.
    const h = (await highlight(boris)).json().highlight as PdfHighlight;
    const notes = await boris.createPage(ws, "Notes");
    await refused("PATCH", `/api/pdf-highlights/${h.id}`, { color: "pink" });
    await refused("DELETE", `/api/pdf-highlights/${h.id}`);
    await refused("POST", `/api/pdf-highlights/${h.id}/quote`, { pageId: notes });
    // Nor does a token start a thread on it, though it may comment on the page.
    await refused("POST", `/api/pages/${page}/comments`, { body: "Par script", pdfHighlight: h.id });
    expect((await call("POST", `/api/pages/${page}/comments`, { body: "Par script" })).statusCode).toBe(200);
    expect(app.db.select().from(pdfHighlights).all()).toEqual([expect.objectContaining({ id: h.id, color: "yellow", threadId: null })]);
    expect(readContent(app.collab, app.db, notes).content?.some((n) => n.type === "blockquote") ?? false).toBe(false);
  });

  it("are written at a limited pace", async () => {
    // Made without the route, whose allowance is counted below.
    addRows(1, await boris.id());
    const h = app.db.select().from(pdfHighlights).get()!;
    // Refused or not, every request counts; each way of writing has its own allowance.
    const writes: [string, string, unknown][] = [
      ["POST", `/api/attachments/${file}/highlights`, { page: 1, rects: [], text: "x" }],
      ["PATCH", `/api/pdf-highlights/${h.id}`, { color: "orange" }],
      ["POST", `/api/pdf-highlights/${h.id}/quote`, { pageId: "missing" }],
      ["DELETE", `/api/pdf-highlights/${randomUUID()}`, undefined],
    ];
    for (const [method, url, body] of writes) {
      const codes: number[] = [];
      for (let i = 0; i < 121; i++) codes.push((await boris.request(method, url, body)).statusCode);
      expect(
        codes.slice(0, 120).filter((c) => c === 429),
        `${method} ${url}`,
      ).toHaveLength(0);
      expect(codes[120], `${method} ${url}`).toBe(429);
    }
    // Reading isn't limited this way, and the highlight is untouched.
    expect((await pdfOf(boris)).highlights).toEqual([expect.objectContaining({ id: h.id, color: "yellow" })]);
  });
});

describe("PDF preview setting", () => {
  it("is on until the person turns it off", async () => {
    expect((await boris.get("/api/auth/me")).json().user.pdfPreview).toBe(true);
    const res = await boris.patch("/api/auth/me", { pdfPreview: false });
    expect(res.statusCode, res.body).toBe(200);
    expect((await boris.get("/api/auth/me")).json().user.pdfPreview).toBe(false);
  });
});

describe("attachment info", () => {
  it("tells readers of the page what a linked file is, and nobody else", async () => {
    const res = await eve.get(`/api/attachments/${file}/info`);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().attachment).toMatchObject({ id: file, filename: "quittance.pdf", mimeType: "application/pdf", url: `/api/attachments/${file}` });

    const mallory = await inviteUser(app, boris, { name: "Mallory", email: "mallory@example.com", password: "mallory-password" });
    // Without access, the file is as unknown as a missing one.
    expect((await mallory.get(`/api/attachments/${file}/info`)).statusCode).toBe(404);
    expect((await boris.get("/api/attachments/00000000-0000-0000-0000-000000000000/info")).statusCode).toBe(404);
    // Nor signed out.
    expect((await app.inject({ method: "GET", url: `/api/attachments/${file}/info` })).statusCode).toBe(401);
  });
});
