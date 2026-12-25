import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import WebSocket from "ws";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let base: string;
let boris: Client;
let alice: Client;
let eve: Client;
const providers: HocuspocusProvider[] = [];

beforeEach(async () => {
  app = await makeApp();
  await app.listen({ port: 0, host: "127.0.0.1" });
  const port = (app.server.address() as { port: number }).port;
  base = `127.0.0.1:${port}`;
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  eve = await inviteUser(app, boris, { name: "Eve", email: "eve@example.com", password: "eve-password" });
});

afterEach(async () => {
  for (const p of providers.splice(0)) {
    p.destroy();
    p.configuration.websocketProvider.destroy();
  }
  await app.close();
});

/** Opens a collaborative session on a page as the given client (cookie auth, like the browser). */
function connect(c: Client, pageId: string, origin?: string) {
  const cookie = c.cookie;
  class CookieWebSocket extends WebSocket {
    constructor(url: string, protocols?: string | string[]) {
      super(url, protocols, { headers: { cookie, ...(origin ? { origin } : {}) } });
      // A refused session keeps reconnecting: closing it in afterEach while a new attempt is still connecting makes
      // ws emit "closed before the connection was established", with no listener left once the provider is destroyed.
      this.on("error", () => {});
    }
  }
  const doc = new Y.Doc();
  const websocketProvider = new HocuspocusProviderWebsocket({ url: `ws://${base}/collab`, WebSocketPolyfill: CookieWebSocket });
  let failed = false;
  const provider = new HocuspocusProvider({ websocketProvider, name: pageId, document: doc, token: "session", onAuthenticationFailed: () => (failed = true) });
  provider.attach();
  providers.push(provider);
  const synced = new Promise<boolean>((resolve) => {
    provider.on("synced", () => resolve(true));
    provider.on("authenticationFailed", () => resolve(false));
    setTimeout(() => resolve(false), 3000);
  });
  return { doc, provider, synced, failed: () => failed };
}

function write(doc: Y.Doc, text: string) {
  const frag = doc.getXmlFragment("default");
  const p = new Y.XmlElement("paragraph");
  p.insert(0, [new Y.XmlText(text)]);
  frag.insert(frag.length, [p]);
}

const textOf = (doc: Y.Doc) => doc.getXmlFragment("default").toString();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("real-time editing", { timeout: 15000 }, () => {
  it("syncs two editors and saves the content", async () => {
    const ws = await boris.personalWorkspace();
    const page = await boris.createPage(ws, "Notes");
    await boris.put(`/api/pages/${page}/shares`, { userId: await alice.id(), role: "editor" });

    const a = connect(boris, page);
    const b = connect(alice, page);
    expect(await a.synced).toBe(true);
    expect(await b.synced).toBe(true);

    write(a.doc, "Bonjour Alice");
    await wait(300);
    expect(textOf(b.doc)).toContain("Bonjour Alice");
    write(b.doc, "Salut Boris");
    await wait(300);
    expect(textOf(a.doc)).toContain("Salut Boris");

    // Saved (debounced) to the database, as ProseMirror JSON and plain text.
    await wait(2000);
    const row = app.db.$client.prepare("SELECT content_text, content_json FROM pages WHERE id = ?").get(page) as { content_text: string; content_json: string };
    expect(row.content_text).toBe("Bonjour Alice\nSalut Boris");
    expect(JSON.parse(row.content_json).content[0]).toEqual({ type: "paragraph", content: [{ type: "text", text: "Bonjour Alice" }] });
  });

  it("inserts a linked block into a live page without replacing editor content", async () => {
    const ws = await boris.personalWorkspace();
    const pageId = await boris.createPage(ws, "Dashboard");
    const databaseId = (await boris.post("/api/databases", { workspaceId: ws, title: "Publications" })).json().database.id;
    const endpoint = "/api/pages/" + pageId + "/linked-database-views";
    const live = connect(boris, pageId);
    expect(await live.synced).toBe(true);
    write(live.doc, "Editorial introduction");
    await wait(300);
    const before = (await boris.get(endpoint)).json();
    write(live.doc, "Concurrent paragraph");
    await wait(300);
    const stale = await boris.post(endpoint, { databaseId, linkId: "stale", placement: { index: 0, expectedRevision: before.revision } });
    expect(stale.statusCode, stale.body).toBe(409);
    const current = (await boris.get(endpoint)).json();
    const args = { databaseId, linkId: "live-block", name: "Linked table", type: "table", placement: { index: 1, expectedRevision: current.revision } };
    const created = await boris.post(endpoint, args);
    expect(created.statusCode, created.body).toBe(200);
    const retry = await boris.post(endpoint, args);
    expect(retry.statusCode, retry.body).toBe(200);
    expect(retry.json().views[0].id).toBe(created.json().views[0].id);
    await wait(400);
    const fragment = live.doc.getXmlFragment("default");
    expect(fragment.toArray().map(n => n instanceof Y.XmlElement ? n.nodeName : "text")).toEqual(["paragraph", "databaseBlock", "paragraph"]);
    expect(textOf(live.doc)).toContain("Editorial introduction");
    expect(textOf(live.doc)).toContain("Concurrent paragraph");
  });

  it("preserves native column identity and concurrent edits across two live editors", async () => {
    const ws = await boris.personalWorkspace();
    const pageId = await boris.createPage(ws, "Synthetic layout");
    const databaseId = (await boris.post("/api/databases", { workspaceId: ws, title: "Synthetic publications" })).json().database.id;
    await boris.put(`/api/pages/${pageId}/shares`, { userId: await alice.id(), role: "editor" });
    const endpoint = "/api/pages/" + pageId + "/dashboard-layout";
    const linked = "/api/pages/" + pageId + "/linked-database-views";
    const a = connect(boris, pageId), b = connect(alice, pageId);
    expect(await a.synced).toBe(true);
    expect(await b.synced).toBe(true);
    write(a.doc, "Keep root text");
    await wait(300);
    const groupId = randomUUID(), columnIds = [randomUUID(), randomUUID()];
    const created = await boris.post(endpoint, { blockId: groupId, columnIds, expectedRevision: (await boris.get(endpoint)).json().revision, widths: [0.6, 0.4] });
    expect(created.statusCode, created.body).toBe(200);
    await wait(400);
    const getGroup = (doc: Y.Doc) => doc.getXmlFragment("default").toArray().find(n => n instanceof Y.XmlElement && n.getAttribute("blockId") === groupId) as Y.XmlElement;
    const aGroup = getGroup(a.doc), bGroup = getGroup(b.doc);
    expect(aGroup).toBeDefined();
    expect(bGroup).toBeDefined();
    const aColumn = aGroup.get(0) as Y.XmlElement, bColumn = bGroup.get(1) as Y.XmlElement;
    // Capture a second replica before insertion, then replay an independently authored late update.
    const offline = new Y.Doc();
    Y.applyUpdate(offline, Y.encodeStateAsUpdate(a.doc));
    const offlineState = Y.encodeStateVector(offline);
    const offlineColumn = getGroup(offline).get(1) as Y.XmlElement;
    const offlineParagraph = new Y.XmlElement("paragraph");
    offlineParagraph.insert(0, [new Y.XmlText("Keep offline column text")]);
    offlineColumn.insert(offlineColumn.length, [offlineParagraph]);
    const before = (await boris.get(endpoint)).json();
    const p = new Y.XmlElement("paragraph");
    p.insert(0, [new Y.XmlText("Keep concurrent column text")]);
    bColumn.insert(bColumn.length, [p]);
    await wait(400);
    const stale = await boris.post(linked, { databaseId, linkId: "stale-layout", placement: { parentColumnId: columnIds[0], index: 1, expectedRevision: before.revision } });
    expect(stale.statusCode, stale.body).toBe(409);
    const current = (await boris.get(endpoint)).json();
    const resize = { blockId: groupId, columnIds, widths: [0.25, 0.75], expectedRevision: before.revision };
    expect((await boris.patch(endpoint, resize)).statusCode).toBe(409);
    const identity = (el: Y.XmlElement) => Y.createRelativePositionFromTypeIndex(el, 0).type;
    const groupIdentity = identity(aGroup), leftIdentity = identity(aColumn), rightIdentity = identity(bColumn);
    expect(groupIdentity).not.toBeNull();
    const resized = await boris.patch(endpoint, { ...resize, expectedRevision: current.revision });
    expect(resized.statusCode, resized.body).toBe(200);
    await expect.poll(() => [aGroup.get(0), bGroup.get(1)].map(c => (c as Y.XmlElement).getAttribute("width"))).toEqual([0.25, 0.75]);
    expect(identity(getGroup(a.doc))).toEqual(groupIdentity);
    expect(identity(getGroup(a.doc).get(0) as Y.XmlElement)).toEqual(leftIdentity);
    expect(identity(getGroup(b.doc).get(1) as Y.XmlElement)).toEqual(rightIdentity);
    const args = { databaseId, linkId: "live-layout", placement: { parentColumnId: columnIds[0], index: 1, expectedRevision: resized.json().revision } };
    expect((await alice.post(linked, args)).statusCode).toBe(404);
    const inserted = await boris.post(linked, args);
    expect(inserted.statusCode, inserted.body).toBe(200);
    await wait(400);
    expect(getGroup(a.doc)).toBe(aGroup);
    expect(getGroup(b.doc)).toBe(bGroup);
    expect(aGroup.get(0)).toBe(aColumn);
    expect(bGroup.get(1)).toBe(bColumn);
    expect((aColumn.get(1) as Y.XmlElement).getAttribute("linkId")).toBe("live-layout");
    expect(textOf(a.doc)).toContain("Keep concurrent column text");
    expect(textOf(b.doc)).toContain("Keep root text");
    Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(offline, offlineState));
    offline.destroy();
    await wait(400);
    expect(textOf(b.doc)).toContain("Keep offline column text");
    expect(textOf(b.doc)).toContain("Keep concurrent column text");
    expect(identity(getGroup(b.doc))).toEqual(groupIdentity);
    expect(identity(getGroup(b.doc).get(0) as Y.XmlElement)).toEqual(leftIdentity);
    expect(identity(getGroup(b.doc).get(1) as Y.XmlElement)).toEqual(rightIdentity);
    expect((getGroup(b.doc).get(1) as Y.XmlElement).getAttribute("width")).toBe(0.75);
    expect(getGroup(a.doc)).toBe(aGroup);
    expect(aGroup.get(0)).toBe(aColumn);
    // A user with host access but not source access cannot discover the linked block or anchor to it.
    const hidden = (await alice.get(endpoint)).json();
    expect(hidden.blocks.some((entry: { kind: string }) => entry.kind === "databaseBlock")).toBe(false);
    const ownDb = (await alice.post("/api/databases", { workspaceId: await alice.personalWorkspace(), title: "Synthetic own source" })).json().database.id;
    const hiddenAnchor = await alice.post(linked, { databaseId: ownDb, linkId: "hidden-anchor", placement: { parentColumnId: columnIds[0], beforeBlockId: inserted.json().blockId, expectedRevision: hidden.revision } });
    expect(hiddenAnchor.statusCode, hiddenAnchor.body).toBe(409);
    const ownerList = (await boris.get(endpoint)).json();
    expect(ownerList.blocks.some((entry: { kind: string }) => entry.kind === "databaseBlock")).toBe(true);
    const retry = await boris.post(linked, args);
    expect(retry.statusCode, retry.body).toBe(200);
    expect(retry.json().views[0].id).toBe(inserted.json().views[0].id);
  });

  it("a viewer receives changes but can't change anything", async () => {
    const ws = await boris.personalWorkspace();
    const page = await boris.createPage(ws, "Notes");
    await boris.put(`/api/pages/${page}/shares`, { userId: await alice.id(), role: "viewer" });

    const a = connect(boris, page);
    const b = connect(alice, page);
    await a.synced;
    expect(await b.synced).toBe(true);
    write(a.doc, "Version officielle");
    await wait(300);
    expect(textOf(b.doc)).toContain("Version officielle");

    write(b.doc, "Modification pirate");
    await wait(500);
    expect(textOf(a.doc)).not.toContain("pirate");
    await wait(2000);
    const row = app.db.$client.prepare("SELECT content_text FROM pages WHERE id = ?").get(page) as { content_text: string };
    expect(row.content_text).toBe("Version officielle");
  });

  it("refuses a user without access, an anonymous visitor and another origin", async () => {
    const ws = await boris.personalWorkspace();
    const page = await boris.createPage(ws, "Secret");
    const owner = connect(boris, page);
    await owner.synced;
    write(owner.doc, "Code du coffre : 1234");
    await wait(300);

    const intruder = connect(eve, page);
    expect(await intruder.synced).toBe(false);
    expect(textOf(intruder.doc)).toBe("");

    const anon = connect(new Client(app), page);
    expect(await anon.synced).toBe(false);

    const crossSite = connect(boris, page, "https://evil.example.com");
    expect(await crossSite.synced).toBe(false);
    expect(textOf(crossSite.doc)).toBe("");
  });

  it("removing the share ends the current session", async () => {
    const ws = await boris.personalWorkspace();
    const page = await boris.createPage(ws, "Notes");
    const aliceId = await alice.id();
    await boris.put(`/api/pages/${page}/shares`, { userId: aliceId, role: "editor" });
    const a = connect(boris, page);
    const b = connect(alice, page);
    await a.synced;
    expect(await b.synced).toBe(true);

    await boris.delete(`/api/pages/${page}/shares/${aliceId}`);
    await wait(1500);
    write(a.doc, "Après le retrait");
    await wait(500);
    expect(textOf(b.doc)).not.toContain("Après le retrait");

    // The owner was reconnected transparently and keeps collaborating.
    const again = connect(boris, page);
    expect(await again.synced).toBe(true);
    await wait(300);
    expect(textOf(again.doc)).toContain("Après le retrait");
  });

  it("the content is visible through the public link, without leaking linked private pages", async () => {
    const ws = await boris.personalWorkspace();
    const page = await boris.createPage(ws, "Recette");
    const secret = await boris.createPage(ws, "Journal intime");
    const a = connect(boris, page);
    await a.synced;
    write(a.doc, "Farine, oeufs");
    const frag = a.doc.getXmlFragment("default");
    const p = new Y.XmlElement("paragraph");
    const link = new Y.XmlElement("pageLink");
    link.setAttribute("pageId", secret);
    link.setAttribute("title", "Journal intime");
    p.insert(0, [link]);
    // Who wrote a block last, as the app notes it.
    for (const [name, value] of Object.entries({ editedBy: "someone-1", editedByName: "Zoé", editedAt: "1798174633572" })) p.setAttribute(name, value);
    frag.insert(frag.length, [p]);
    await wait(2200);

    const pub = (await boris.put(`/api/pages/${page}/public-link`, {})).json().link;
    const res = (await new Client(app).get(`/api/public/${pub.token}/pages/${page}`)).json();
    expect(JSON.stringify(res.page.content)).toContain("Farine, oeufs");
    expect(JSON.stringify(res.page.content)).not.toContain("Journal intime");
    expect(JSON.stringify(res.page.content)).not.toContain(secret);
    expect(JSON.stringify((await boris.get(`/api/pages/${page}/content`)).json().content)).toContain("Zoé");
    expect(JSON.stringify(res.page.content)).not.toMatch(/edited|someone-1|Zoé/);
  });
});

describe("attached files", () => {
  async function upload(c: Client, pageId: string, name: string, type: string, body: string) {
    const form = new FormData();
    form.append("file", new Blob([body], { type }), name);
    return fetch(`http://${base}/api/pages/${pageId}/attachments`, { method: "POST", body: form, headers: { cookie: c.cookie } });
  }

  it("only those who see the page see its files", async () => {
    const ws = await boris.personalWorkspace();
    const page = await boris.createPage(ws, "Factures");
    const res = await upload(boris, page, "facture.pdf", "application/pdf", "%PDF-1.4 facture");
    expect(res.status).toBe(200);
    const { attachment } = (await res.json()) as { attachment: { id: string; url: string } };

    const own = await boris.get(attachment.url);
    expect(own.statusCode).toBe(200);
    expect(own.body).toBe("%PDF-1.4 facture");
    expect(own.headers["content-type"]).toBe("application/pdf");

    expect((await alice.get(attachment.url)).statusCode).toBe(404);
    expect((await new Client(app).get(attachment.url)).statusCode).toBe(401);
    expect((await upload(alice, page, "x.txt", "text/plain", "x")).status).toBe(404);

    await boris.put(`/api/pages/${page}/shares`, { userId: await alice.id(), role: "viewer" });
    expect((await alice.get(attachment.url)).statusCode).toBe(200);
    expect((await upload(alice, page, "x.txt", "text/plain", "x")).status).toBe(404);

    const link = (await boris.put(`/api/pages/${page}/public-link`, {})).json().link;
    expect((await new Client(app).get(`/api/public/${link.token}/attachments/${attachment.id}`)).statusCode).toBe(200);
  });

  it("an HTML or SVG file is always downloaded, never displayed", async () => {
    const ws = await boris.personalWorkspace();
    const page = await boris.createPage(ws, "Pièges");
    for (const [name, type] of [["x.html", "text/html"], ["x.svg", "image/svg+xml"]]) {
      const { attachment } = (await (await upload(boris, page, name, type, "<script>alert(1)</script>")).json()) as { attachment: { url: string } };
      const res = await boris.get(attachment.url);
      expect(res.headers["content-type"]).toBe("application/octet-stream");
      expect(res.headers["content-disposition"]).toMatch(/^attachment/);
    }
  });

  it("permanent deletion also removes the files from disk", async () => {
    const ws = await boris.personalWorkspace();
    const page = await boris.createPage(ws, "Temp");
    const { attachment } = (await (await upload(boris, page, "a.txt", "text/plain", "hello")).json()) as { attachment: { id: string } };
    const fs = await import("node:fs");
    const file = `${app.config.dataDir}/uploads/${attachment.id}`;
    expect(fs.existsSync(file)).toBe(true);
    await boris.delete(`/api/pages/${page}`);
    await boris.delete(`/api/pages/${page}/permanent`);
    expect(fs.existsSync(file)).toBe(false);
  });
});
