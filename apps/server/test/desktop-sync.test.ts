import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { apiTokens, databaseProperties, databaseViews, pages, syncChanges } from "../src/db/schema.js";
import { openDb } from "../src/db/index.js";
import { readContent, type ProseMirrorNode } from "../src/collab.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

const TOKEN = "desktop-token-0123456789-0123456789";

// A real Whispmind server listening on a port, and the desktop app's local Whispmind talking to it.
let server: FastifyInstance;
let serverUrl: string;
let local: FastifyInstance;
let onServer: Client;
let onLocal: Client;
/** What the computer asks the server goes through this, so that a test can answer in the server's place. */
const realFetch = globalThis.fetch;
let asked: MockInstance<typeof fetch>;

beforeEach(async () => {
  asked = vi.spyOn(globalThis, "fetch");
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-sync-server-"));
  const probe = await makeApp();
  await probe.close();
  server = await buildApp({
    db: openDb(":memory:"),
    config: loadConfig({ APP_SECRET: "server-secret-0123456789", DATA_DIR: dataDir, DEMO_PAGE: "false", UPDATE_CHECK: "false", APP_URL: "http://127.0.0.1:1" }),
  });
  serverUrl = await server.listen({ port: 0, host: "127.0.0.1" });
  onServer = await setupAdmin(server);

  local = await makeApp(undefined, { WHISPMIND_DESKTOP_TOKEN: TOKEN, APP_URL: "http://127.0.0.1:45678" });
  onLocal = new Client(local);
  const ticket = (await local.inject({ method: "POST", url: "/api/desktop/ticket", headers: { "x-whispmind-desktop-token": TOKEN } })).json().ticket;
  await onLocal.get(`/api/desktop/session?ticket=${ticket}`);
});

afterEach(async () => {
  await server.close();
  await local.close();
  vi.restoreAllMocks();
});

/** Links server spaces as the user would: consent page on the server, back to the app with a code. */
async function link(...workspaceIds: string[]) {
  const start = await onLocal.post("/api/desktop/sync/link", { serverUrl });
  expect(start.statusCode, start.body).toBe(200);
  const url = new URL(start.json().authorizeUrl);
  expect(url.origin + url.pathname).toBe(`${serverUrl}/oauth/authorize`);
  const consent = await onServer.post("/api/oauth/authorize", {
    clientId: url.searchParams.get("client_id"),
    redirectUri: url.searchParams.get("redirect_uri"),
    codeChallenge: url.searchParams.get("code_challenge"),
    state: url.searchParams.get("state"),
    workspaceIds,
    readOnly: false,
  });
  expect(consent.statusCode, consent.body).toBe(200);
  const back = new URL(consent.json().redirectUrl);
  expect(back.pathname).toBe("/api/desktop/sync/callback");
  const done = await onLocal.get(back.pathname + back.search);
  expect(done.headers.location).toBe("/sync?linked=1");
}

const upload = async (c: Client, pageId: string, bytes: string) => {
  const boundary = "----whispmind";
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="photo.png"\r\nContent-Type: image/png\r\n\r\n`),
    Buffer.from(bytes),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const res = await c.request("POST", `/api/pages/${pageId}/attachments`, body, { "content-type": `multipart/form-data; boundary=${boundary}` });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().attachment.id as string;
};
const syncNow = async (ws: string) => expect((await onLocal.post(`/api/desktop/sync/${ws}/now`)).json().links[0].lastError).toBeNull();
type Thread = { id: string; resolvedAt: string | null; comments: { authorId: string; authorName: string; body: string }[] };
const threads = async (c: Client, page: string) => (await c.get(`/api/pages/${page}/comments`)).json().threads as Thread[];
const newSpace = async (name: string) => (await onServer.post("/api/workspaces", { name })).json().workspace.id as string;
/** Where a page is, on the server or on the computer, for whoever may open it or not. */
const placeIn = (app: FastifyInstance, id: string) =>
  app.db.select({ space: pages.workspaceId, parent: pages.parentId }).from(pages).where(eq(pages.id, id)).get() ?? null;
/** The pages that the sidebar shows at the top of a space: those without a parent in it. */
async function atTheTop(c: Client, ws: string): Promise<string[]> {
  const list = (await c.get(`/api/workspaces/${ws}/pages`)).json().pages as { id: string; parentId: string | null }[];
  const ids = new Set(list.map((p) => p.id));
  return list.filter((p) => !p.parentId || !ids.has(p.parentId)).map((p) => p.id).sort();
}
/** Someone else on the server, with this role in these spaces. */
async function memberOf(role: "editor" | "viewer", name: string, ...spaces: string[]): Promise<Client> {
  const c = await inviteUser(server, onServer, { name, email: `${name.toLowerCase()}@example.com`, password: `${name}-password`, locale: "en" });
  for (const ws of spaces) expect((await onServer.put(`/api/workspaces/${ws}/members`, { userId: await c.id(), role })).statusCode).toBe(200);
  return c;
}
const editorOf = (name: string, ...spaces: string[]) => memberOf("editor", name, ...spaces);
/** How many changes the server took of a push that somebody else makes. */
async function pushedBy(c: Client, ws: string, ...changes: object[]): Promise<number> {
  const res = await c.post(`/api/sync/${ws}/push`, { peer: "computer-0002", changes });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().applied;
}
/** A space on the server as it is stored, times included, and how many changes its computers were told of. */
const everythingIn = (ws: string) => ({
  pages: server.db.select().from(pages).where(eq(pages.workspaceId, ws)).orderBy(pages.id).all(),
  changes: server.db.select({ seq: syncChanges.seq }).from(syncChanges).where(eq(syncChanges.workspaceId, ws)).all().length,
});
/** A new page as a push brings it, changed at `at` by the clock of the computer that sends it. */
function pushedPage(id: string, workspaceId: string, parentId: string | null, title: string, at = Date.now()) {
  const look = { icon: null, fullWidth: false, cover: null, coverPosition: 50, position: 0, template: false, defaultTemplateId: null };
  const rest = { createdBy: null, createdAt: Date.now(), deletedAt: null, deletedBy: null, props: null, content: null };
  return { entity: "page", id, data: { id, workspaceId, parentId, kind: "page", title, ...look, ...rest, fieldClock: { parentId: at, title: at } } };
}

describe("desktop app: linking a space of a server", () => {
  it("brings the space, then keeps both sides in sync", async () => {
    const ws = (await onServer.post("/api/workspaces", { name: "Famille" })).json().workspace.id;
    const page = (await onServer.post("/api/pages", { workspaceId: ws, title: "Vacances", parentId: null })).json().page.id;

    await link(ws);

    const links = (await onLocal.get("/api/desktop/sync")).json().links;
    expect(links).toEqual([expect.objectContaining({ workspaceId: ws, name: "Famille", serverUrl, lastError: null })]);
    expect((await onLocal.get(`/api/pages/${page}`)).json().page.title).toBe("Vacances");

    // Written on the computer, then synced.
    const mine = (await onLocal.post("/api/pages", { workspaceId: ws, title: "Valises", parentId: null })).json().page.id;
    expect((await onLocal.get("/api/desktop/sync")).json().links[0].pending).toBeGreaterThan(0);
    await onLocal.post(`/api/desktop/sync/${ws}/now`);
    expect((await onServer.get(`/api/pages/${mine}`)).json().page.title).toBe("Valises");
    expect((await onLocal.get("/api/desktop/sync")).json().links[0].pending).toBe(0);

    // And the other way.
    await onServer.patch(`/api/pages/${page}`, { title: "Vacances d'été" });
    await onLocal.post(`/api/desktop/sync/${ws}/now`);
    expect((await onLocal.get(`/api/pages/${page}`)).json().page.title).toBe("Vacances d'été");
  });

  it("round-trips supported identity views, and sends none that names a row of another space", async () => {
    const ws = (await onServer.post("/api/workspaces", { name: "Synthetic linked space" })).json().workspace.id;
    const source = (await onServer.post("/api/databases", { workspaceId: ws, title: "Source" })).json().database;
    const target = (await onServer.post("/api/databases", { workspaceId: ws, title: "Target" })).json().database;
    const property = (await onServer.post(`/api/databases/${source.id}/properties`, {
      name: "Links", type: "relation", config: { databaseId: target.id },
    })).json().property;
    const row = (await onServer.post(`/api/databases/${target.id}/rows`, { title: "Target row" })).json().row;
    const viewId = source.views[0].id;
    const positive = { propertyId: property.id, operator: "contains_id", value: row.id };
    expect((await onServer.patch(`/api/databases/${source.id}/views/${viewId}`, { config: { filters: [positive] } })).statusCode).toBe(200);
    await link(ws);
    expect((await onLocal.get(`/api/databases/${source.id}`)).json().database.views[0].config.filters).toEqual([positive]);
    const negative = { ...positive, operator: "not_contains_id" };
    expect((await onLocal.patch(`/api/databases/${source.id}/views/${viewId}`, { config: { filters: [negative] } })).statusCode).toBe(200);
    await syncNow(ws);
    expect((await onServer.get(`/api/databases/${source.id}`)).json().database.views[0].config.filters).toEqual([negative]);

    const other = (await onLocal.post("/api/workspaces", { name: "Synthetic separate space" })).json().workspace.id;
    const outside = (await onLocal.post("/api/databases", { workspaceId: other, title: "Other target" })).json().database;
    const outsideRow = (await onLocal.post(`/api/databases/${outside.id}/rows`, { title: "Other row" })).json().row;
    const p = (await onLocal.post(`/api/databases/${source.id}/properties`, {
      name: "Other links", type: "relation", config: { databaseId: outside.id },
    })).json().property;
    const blocked = { propertyId: p.id, operator: "contains_id", value: outsideRow.id };
    expect((await onLocal.patch(`/api/databases/${source.id}/views/${viewId}`, { config: { filters: [blocked] } })).statusCode).toBe(200);
    asked.mockClear();
    const [linked] = (await onLocal.post(`/api/desktop/sync/${ws}/now`)).json().links;
    expect(linked).toMatchObject({ lastError: null, pending: 0 });
    const pushed = asked.mock.calls.flatMap(([url, init]) => (String(url).endsWith("/push") ? [String(init!.body)] : []));
    expect(pushed).toHaveLength(1);
    expect(pushed[0]).toContain(p.id);
    expect(pushed[0]).not.toContain(outsideRow.id);
    expect((await onServer.get(`/api/databases/${source.id}`)).json().database.views[0].config.filters).toEqual([negative]);
    // The computer keeps its own version until the view is changed on the server (docs/DESKTOP.md).
    const here = async () => (await onLocal.get(`/api/databases/${source.id}`)).json().database.views[0];
    expect((await here()).config.filters).toEqual([blocked]);
    expect((await onServer.patch(`/api/databases/${source.id}/views/${viewId}`, { name: "Renamed" })).statusCode).toBe(200);
    await syncNow(ws);
    expect(await here()).toMatchObject({ name: "Renamed", config: { filters: [negative] } });
  });

  it("brings the server's personal space as a space of its own", async () => {
    const personal = (await onServer.get("/api/workspaces")).json().workspaces.find((w: { kind: string }) => w.kind === "personal").id;
    await link(personal);
    const here = (await onLocal.get("/api/workspaces")).json().workspaces.find((w: { id: string }) => w.id === personal);
    expect(here).toMatchObject({ kind: "shared", name: `Personal space · ${new URL(serverUrl).host}` });
  });

  it("brings attached files both ways, and their deletion", async () => {
    const ws = (await onServer.post("/api/workspaces", { name: "Famille" })).json().workspace.id;
    const page = (await onServer.post("/api/pages", { workspaceId: ws, title: "Photos", parentId: null })).json().page.id;
    const theirs = await upload(onServer, page, "photo du serveur");
    await link(ws);
    const here = await onLocal.get(`/api/attachments/${theirs}`);
    expect(here.statusCode).toBe(200);
    expect(here.body).toBe("photo du serveur");

    const mine = await upload(onLocal, page, "photo de l'ordinateur");
    await syncNow(ws);
    expect((await onServer.get(`/api/attachments/${mine}`)).body).toBe("photo de l'ordinateur");

    // Deleted with its page on the server: gone here too (files without an attachment are cleaned at start).
    await onServer.delete(`/api/pages/${page}`);
    await onServer.delete(`/api/pages/${page}/permanent`);
    await syncNow(ws);
    expect((await onLocal.get(`/api/attachments/${mine}`)).statusCode).toBe(404);
    expect((await onLocal.get(`/api/attachments/${theirs}`)).statusCode).toBe(404);
  });

  it("brings the three files of a new page whole, also when the round breaks off between them and they are sent again", async () => {
    const ws = await newSpace("Ideas");
    await link(ws);
    const page = await onLocal.createPage(ws, "Trip");
    const files = [await upload(onLocal, page, "photo one"), await upload(onLocal, page, "photo two"), await upload(onLocal, page, "photo three")];
    const sent: string[] = [];
    let broken = false;
    asked.mockImplementation(async (input, init) => {
      const url = String(input);
      if (init?.method !== "PUT" || !url.includes(`/api/sync/${ws}/attachments/`)) return realFetch(input, init);
      const id = url.split("/").at(-1)!;
      sent.push(id);
      const res = await realFetch(input, init);
      if (broken || id !== files[1]) return res;
      // The server has the second file, but its answer doesn't arrive.
      broken = true;
      throw new Error("The connection broke off");
    });
    const [link1] = (await onLocal.post(`/api/desktop/sync/${ws}/now`)).json().links;
    expect(link1.lastError).toBe("unreachable");
    expect((await onServer.get(`/api/pages/${page}`)).statusCode).toBe(404);
    await syncNow(ws);
    expect(sent).toEqual([files[0], files[1], ...files]);
    expect((await onLocal.get("/api/desktop/sync")).json().links[0].pending).toBe(0);
    for (const [i, bytes] of ["photo one", "photo two", "photo three"].entries()) expect((await onServer.get(`/api/attachments/${files[i]}`)).body).toBe(bytes);
  });

  it("brings a file whose page went ahead of it, though somebody who read that page sends another one under its id first", async () => {
    const ws = await newSpace("Ideas");
    const robin = await memberOf("viewer", "Robin", ws);
    const own = await robin.personalWorkspace();
    const his = await robin.createPage(own, "Mine");
    await link(ws);
    const trip = await onLocal.createPage(ws, "Trip");
    // More than one push holds, so the page goes with the first, as it is by then, and the file with the second.
    for (let i = 0; i < 100; i++) await onLocal.createPage(ws, `Page ${i}`);
    const file = await upload(onLocal, trip, "the photo");
    expect((await onLocal.put(`/api/pages/${trip}/content`, { markdown: `![photo](/api/attachments/${file})` })).statusCode).toBe(200);
    const taken: number[] = [];
    asked.mockImplementation(async (input, init) => {
      if (init?.method === "PUT" && String(input).endsWith(`/api/sync/${ws}/attachments/${file}`)) {
        expect(JSON.stringify((await robin.get(`/api/pages/${trip}/content`)).json().content)).toContain(`/api/attachments/${file}`);
        const put = await robin.request("PUT", `/api/sync/${own}/attachments/${file}`, Buffer.from("another"), { "content-type": "application/octet-stream" });
        expect(put.statusCode).toBe(200);
        const data = { id: file, pageId: his, filename: "photo.png", mimeType: "image/png", size: 7, createdBy: null, createdAt: Date.now(), syncClock: 0 };
        taken.push(await pushedBy(robin, own, { entity: "attachment", id: file, data }));
      }
      return realFetch(input, init);
    });
    await syncNow(ws);
    expect(taken).toEqual([0]);
    expect((await onServer.get(`/api/attachments/${file}`)).body).toBe("the photo");
  });

  /** A file of a new synced space, and how to read its name on either side. */
  async function syncedFile() {
    const ws = (await onServer.post("/api/workspaces", { name: "Famille" })).json().workspace.id as string;
    const page = (await onServer.post("/api/pages", { workspaceId: ws, title: "Photos", parentId: null })).json().page.id as string;
    const file = await upload(onServer, page, "photo du serveur");
    await link(ws);
    const name = async (c: Client) => (await c.get(`/api/attachments/${file}/info`)).json().attachment.filename as string;
    const rename = async (c: Client, filename: string) => {
      // Each rename a little later than the one before: the name given last wins.
      await new Promise((r) => setTimeout(r, 5));
      const res = await c.patch(`/api/attachments/${file}`, { filename });
      expect(res.statusCode, res.body).toBe(200);
    };
    return { ws, page, file, name, rename };
  }

  it("brings a file's new name both ways, without sending the file again", async () => {
    const { ws, name, rename } = await syncedFile();
    expect(await name(onLocal)).toBe("photo.png");

    await rename(onServer, "Plage");
    await syncNow(ws);
    expect(await name(onLocal)).toBe("Plage.png");

    let uploads = 0;
    const observe = (req: import("node:http").IncomingMessage) => {
      if (req.method === "PUT" && req.url?.startsWith(`/api/sync/${ws}/attachments/`)) uploads++;
    };
    server.server.on("request", observe);
    try {
      await rename(onLocal, "Dune");
      await syncNow(ws);
    } finally {
      server.server.off("request", observe);
    }
    expect(await name(onServer)).toBe("Dune.png");
    // The server had the file: only its name went there.
    expect(uploads).toBe(0);
    // Nothing comes back: the next round leaves both sides as they are.
    await syncNow(ws);
    expect([await name(onLocal), await name(onServer)]).toEqual(["Dune.png", "Dune.png"]);
  });

  it("keeps the name given last to a file renamed on both sides, and takes none from a peer that doesn't date it", async () => {
    const { ws, page, file, name, rename } = await syncedFile();
    await rename(onLocal, "Mer");
    await rename(onServer, "Montagne");
    await syncNow(ws);
    expect([await name(onLocal), await name(onServer)]).toEqual(["Montagne.png", "Montagne.png"]);
    await rename(onServer, "Lac");
    await rename(onLocal, "Rivière");
    await syncNow(ws);
    expect([await name(onLocal), await name(onServer)]).toEqual(["Rivière.png", "Rivière.png"]);

    const push = (data: object) => onServer.post(`/api/sync/${ws}/push`, { peer: "other-peer-0001", changes: [{ entity: "attachment", id: file, data }] });
    const data = { id: file, pageId: page, filename: "Ancien.png", mimeType: "image/png", size: 16, createdBy: null, createdAt: 1 };
    // A peer older than renaming sends no time with the file: its name is not taken.
    expect((await push(data)).json().applied).toBe(0);
    expect(await name(onServer)).toBe("Rivière.png");
    // A later one is, its extension kept as for a rename made on the server.
    expect((await push({ ...data, filename: "Plage.html", syncClock: Date.now() + 60_000 })).json().applied).toBe(1);
    expect(await name(onServer)).toBe("Plage.html.png");
  });

  it("keeps comments with their authors, the computer's account being the server's one", async () => {
    const ws = (await onServer.post("/api/workspaces", { name: "Famille" })).json().workspace.id;
    const alice = await inviteUser(server, onServer, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const aliceId = await alice.id();
    await onServer.put(`/api/workspaces/${ws}/members`, { userId: aliceId, role: "editor" });
    const page = (await onServer.post("/api/pages", { workspaceId: ws, title: "Menu", parentId: null })).json().page.id;
    await alice.post(`/api/pages/${page}/comments`, { body: "On fait des crêpes ?" });
    await onServer.post(`/api/pages/${page}/comments`, { body: "Écrit sur le serveur" });
    await link(ws);

    const me = await onLocal.id();
    const here = await threads(onLocal, page);
    expect(here.map((t) => t.comments[0])).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ authorId: aliceId, authorName: "Alice", body: "On fait des crêpes ?" }),
        expect.objectContaining({ authorId: me, body: "Écrit sur le serveur" }),
      ]),
    );
    // Alice's account here can't be used to sign in.
    expect((await new Client(local).post("/api/auth/login", { email: `${aliceId}@sync.invalid`, password: "x" })).statusCode).not.toBe(200);

    // Answered and resolved on the computer.
    const crepes = here.find((t) => t.comments[0].authorId === aliceId)!;
    await onLocal.post(`/api/comments/threads/${crepes.id}/replies`, { body: "Oui, avec <@" + me + ">" });
    await onLocal.post(`/api/comments/threads/${crepes.id}/resolve`, { resolved: true });
    await syncNow(ws);
    const serverMe = await onServer.id();
    const there = (await threads(onServer, page)).find((t) => t.id === crepes.id)!;
    expect(there.resolvedAt).not.toBeNull();
    expect(there.comments[1]).toMatchObject({ authorId: serverMe, body: `Oui, avec <@${serverMe}>` });
  });

  describe("a relation from one linked space into another", () => {
    type Column = { id: string; name: string; type: string; config: { databaseId?: string; twinPropertyId?: string | null } };
    let projects: string;
    let people: string;
    const makeSpace = async (name: string) => (await onServer.post("/api/workspaces", { name })).json().workspace.id as string;
    const makeDatabase = async (c: Client, workspaceId: string, title: string) => {
      const res = await c.post("/api/databases", { workspaceId, parentId: null, title });
      expect(res.statusCode, res.body).toBe(200);
      return res.json().database.id as string;
    };
    const relate = async (database: string, databaseId: string, twoWay: boolean) => {
      const res = await onLocal.post(`/api/databases/${database}/properties`, { name: "Link", type: "relation", config: { databaseId }, twoWay });
      expect(res.statusCode, res.body).toBe(200);
      return res.json().property as Column;
    };
    const there = async (database: string, column: string) =>
      ((await onServer.get(`/api/databases/${database}`)).json().database.properties as Column[]).find((p) => p.id === column);
    /** One round for each of these spaces, one after the other. */
    const rounds = async (...spaces: string[]) => {
      for (const ws of spaces) {
        const links = (await onLocal.post(`/api/desktop/sync/${ws}/now`)).json().links as { workspaceId: string; lastError: string | null }[];
        expect(links.find((l) => l.workspaceId === ws)!.lastError).toBeNull();
      }
    };
    const waiting = async () => ((await onLocal.get("/api/desktop/sync")).json().links as { pending: number }[]).reduce((n, l) => n + l.pending, 0);

    beforeEach(async () => {
      projects = await makeSpace("Projects");
      people = await makeSpace("People");
    });

    it("reaches the server when each space was linked on its own", async () => {
      const tasks = await makeDatabase(onServer, projects, "Tasks");
      const contacts = await makeDatabase(onServer, people, "Contacts");
      await link(projects);
      await link(people);
      const oneWay = await relate(tasks, contacts, false);
      const twoWay = await relate(tasks, contacts, true);
      await rounds(projects, people);
      expect(await there(tasks, oneWay.id)).toMatchObject({ type: "relation", config: { databaseId: contacts } });
      expect(await there(tasks, twoWay.id)).toMatchObject({ config: { databaseId: contacts, twinPropertyId: twoWay.config.twinPropertyId } });
      expect(await there(contacts, twoWay.config.twinPropertyId!)).toMatchObject({ config: { databaseId: tasks, twinPropertyId: twoWay.id } });
      expect(await waiting()).toBe(0);
    });

    it("reaches the server when it was sent before the database it leads to", async () => {
      const tasks = await makeDatabase(onServer, projects, "Tasks");
      await link(projects, people);
      const contacts = await makeDatabase(onLocal, people, "Contacts");
      const oneWay = await relate(tasks, contacts, false);
      const twoWay = await relate(tasks, contacts, true);
      await rounds(projects);
      expect(await there(tasks, oneWay.id)).toBeUndefined();
      await rounds(people);
      // The relations wait for the next round of their space again, which comes by itself.
      expect(await waiting()).toBe(2);
      await rounds(projects);
      expect(await there(tasks, oneWay.id)).toMatchObject({ name: "Link", type: "relation", config: { databaseId: contacts } });
      expect(await there(tasks, twoWay.id)).toMatchObject({ config: { databaseId: contacts, twinPropertyId: twoWay.config.twinPropertyId } });
      expect(await there(contacts, twoWay.config.twinPropertyId!)).toMatchObject({ config: { databaseId: tasks, twinPropertyId: twoWay.id } });
      expect(await waiting()).toBe(0);

      // Only once: a later change of the database sends nothing but itself.
      expect((await onLocal.patch(`/api/pages/${contacts}`, { title: "Address book" })).statusCode).toBe(200);
      await rounds(people);
      expect(await waiting()).toBe(0);
    });

    it("reaches the server when both databases are new, whatever the order of the spaces", async () => {
      await link(projects);
      await link(people);
      const tasks = await makeDatabase(onLocal, projects, "Tasks");
      const contacts = await makeDatabase(onLocal, people, "Contacts");
      const forth = await relate(tasks, contacts, true);
      const back = await relate(contacts, tasks, false);
      // As the app does it: all spaces at once, then again what still waits.
      for (let i = 0; i < 2; i++) await Promise.all([rounds(projects), rounds(people)]);
      expect(await there(tasks, forth.id)).toMatchObject({ config: { databaseId: contacts, twinPropertyId: forth.config.twinPropertyId } });
      expect(await there(contacts, forth.config.twinPropertyId!)).toMatchObject({ config: { databaseId: tasks, twinPropertyId: forth.id } });
      expect(await there(contacts, back.id)).toMatchObject({ config: { databaseId: tasks } });
      expect(await waiting()).toBe(0);
    });
  });

  describe("a page whose place changed meanwhile", () => {
    it("reaches the server with its columns and rows when its new parent comes with a later push", async () => {
      const ws = await newSpace("Projects");
      await link(ws);
      const made = await onLocal.post("/api/databases", { workspaceId: ws, parentId: null, title: "Tasks" });
      const tasks = made.json().database.id as string;
      const done = (await onLocal.post(`/api/databases/${tasks}/properties`, { name: "Done", type: "checkbox" })).json().property.id as string;
      const row = (await onLocal.post(`/api/databases/${tasks}/rows`, { title: "Paint the fence", values: { [done]: true } })).json().row.id as string;
      // More than one push takes (100 changes), then a new page, and the database moved under it.
      for (let i = 0; i < 110; i++) await onLocal.createPage(ws, `Page ${i}`);
      const year = await onLocal.createPage(ws, "This year");
      expect((await onLocal.post(`/api/pages/${tasks}/move`, { parentId: year })).statusCode).toBe(200);
      let pushes = 0;
      const observe = (req: import("node:http").IncomingMessage) => void (req.method === "POST" && req.url === `/api/sync/${ws}/push` && pushes++);
      server.server.on("request", observe);
      try {
        await syncNow(ws);
      } finally {
        server.server.off("request", observe);
      }
      expect(pushes).toBeGreaterThan(1);
      expect(placeIn(server, tasks)).toEqual({ space: ws, parent: year });
      const there = (await onServer.get(`/api/databases/${tasks}`)).json().database;
      expect(there.properties.map((p: { name: string }) => p.name)).toContain("Done");
      expect(there.rows).toEqual([expect.objectContaining({ id: row, values: expect.objectContaining({ [done]: true }) })]);
    });

    type Meanwhile = { projects: string; people: string; plans: string; tasks: string; done: string; row: string; sub: string; deeper: string; file: string; other: string };
    /**
     * A page and a database that the server moves from Projects to People before the computer hears of it, which adds a row, a
     * subpage with a file, one below that with a comment, and a page elsewhere in Projects.
     */
    async function addedMeanwhile(peopleLinked: boolean): Promise<Meanwhile> {
      const [projects, people] = [await newSpace("Projects"), await newSpace("People")];
      const plans = await onServer.createPage(projects, "Plans");
      const tasks = (await onServer.post("/api/databases", { workspaceId: projects, parentId: null, title: "Tasks" })).json().database.id as string;
      const done = (await onServer.post(`/api/databases/${tasks}/properties`, { name: "Done", type: "checkbox" })).json().property.id as string;
      await onServer.post(`/api/databases/${tasks}/rows`, { title: "Known row", values: {} });
      await link(...(peopleLinked ? [projects, people] : [projects]));
      for (const id of [plans, tasks]) expect((await onServer.post(`/api/pages/${id}/move`, { workspaceId: people, parentId: null })).statusCode).toBe(200);
      const row = (await onLocal.post(`/api/databases/${tasks}/rows`, { title: "Added meanwhile", values: { [done]: true } })).json().row.id as string;
      const sub = await onLocal.createPage(projects, "Written meanwhile", plans);
      const file = await upload(onLocal, sub, "a photo");
      const deeper = await onLocal.createPage(projects, "Below it", sub);
      expect((await onLocal.post(`/api/pages/${deeper}/comments`, { body: "Looks good" })).statusCode).toBe(200);
      const other = await onLocal.createPage(projects, "Another page");
      return { projects, people, plans, tasks, done, row, sub, deeper, file, other };
    }
    const titlesIn = async (c: Client, database: string) =>
      ((await c.get(`/api/databases/${database}`)).json().database.rows as { title: string }[]).map((r) => r.title).sort();
    const waiting = async () => ((await onLocal.get("/api/desktop/sync")).json().links as { pending: number }[]).reduce((n, l) => n + l.pending, 0);
    /** What the server holds of what was added on the computer: only what isn't below something that moved. */
    async function serverHasOnlyTheOther(m: Meanwhile) {
      expect(placeIn(server, m.other)).toEqual({ space: m.projects, parent: null });
      for (const id of [m.row, m.sub, m.deeper]) expect(placeIn(server, id)).toBeNull();
      expect((await onServer.get(`/api/attachments/${m.file}`)).statusCode).toBe(404);
      expect(await titlesIn(onServer, m.tasks)).toEqual(["Known row"]);
    }

    for (const first of ["Projects", "People"])
      it(`stays on the computer when its parent moved to another linked space, with ${first} synced first`, async () => {
        const m = await addedMeanwhile(true);
        const order = first === "Projects" ? [m.projects, m.people] : [m.people, m.projects];
        for (let i = 0; i < 2; i++) for (const ws of order) await syncNow(ws);
        await serverHasOnlyTheOther(m);
        // On the computer, what moved followed, and what was added is all there: the row in its database, the subpage at the top of
        // the space it was written in, with its own subpage, file and comment. Nothing says that it wasn't taken.
        for (const id of [m.plans, m.tasks]) expect(placeIn(local, id)).toEqual({ space: m.people, parent: null });
        expect([placeIn(local, m.row), placeIn(local, m.sub), placeIn(local, m.deeper)]).toEqual([
          { space: m.projects, parent: m.tasks },
          { space: m.projects, parent: m.plans },
          { space: m.projects, parent: m.sub },
        ]);
        expect(await titlesIn(onLocal, m.tasks)).toEqual(["Added meanwhile", "Known row"]);
        expect(await atTheTop(onLocal, m.projects)).toEqual([m.sub, m.other].sort());
        expect((await onLocal.get(`/api/attachments/${m.file}`)).body).toBe("a photo");
        expect((await threads(onLocal, m.deeper)).map((t) => t.comments[0].body)).toEqual(["Looks good"]);
        expect(await waiting()).toBe(0);

        // A later change is sent, and left out again.
        expect((await onLocal.patch(`/api/pages/${m.sub}`, { title: "Written again" })).statusCode).toBe(200);
        expect((await onLocal.patch(`/api/databases/${m.tasks}/rows/${m.row}`, { title: "Changed" })).statusCode).toBe(200);
        expect(await waiting()).toBeGreaterThan(0);
        for (const ws of order) await syncNow(ws);
        expect(await waiting()).toBe(0);
        await serverHasOnlyTheOther(m);

        // What helps: a copy of the row is a row of the space where the database is now. A page moved to a place of its own space
        // goes there without what is below it, which was sent before; a copy of it takes all of that along.
        const again = (await onLocal.post(`/api/databases/${m.tasks}/rows/${m.row}/duplicate`, {})).json().row.id as string;
        expect((await onLocal.post(`/api/pages/${m.sub}/move`, { parentId: null })).statusCode).toBe(200);
        for (const ws of order) await syncNow(ws);
        expect(placeIn(server, again)).toEqual({ space: m.people, parent: m.tasks });
        expect((await onServer.get(`/api/databases/${m.tasks}/rows/${again}`)).json().row.values[m.done]).toBe(true);
        expect([placeIn(server, m.sub), placeIn(server, m.deeper)]).toEqual([{ space: m.projects, parent: null }, null]);
        const copy = (await onLocal.post(`/api/pages/${m.sub}/duplicate`, {})).json().page.id as string;
        await syncNow(m.projects);
        const below = server.db.select({ title: pages.title }).from(pages).where(eq(pages.parentId, copy)).all();
        expect(below).toEqual([{ title: "Below it" }]);
      });

    it("stays in its page on the computer when it is a synced block, with its comments, and reaches the server with a copy of the page", async () => {
      const m = await addedMeanwhile(true);
      const text = [{ type: "paragraph", content: [{ type: "text", text: "Bring the tent" }] }];
      const block = (await onLocal.post(`/api/pages/${m.plans}/synced-blocks`, { content: text })).json().id as string;
      const shown = { content: { type: "doc", content: [{ type: "syncedBlock", attrs: { sourceId: block } }] } };
      expect((await onLocal.put(`/api/pages/${m.plans}/content`, shown)).statusCode).toBe(200);
      expect((await onLocal.post(`/api/pages/${block}/comments`, { body: "Looks good" })).statusCode).toBe(200);
      // The new space first: so the page keeps on the computer what was written there.
      for (let i = 0; i < 2; i++) for (const ws of [m.people, m.projects]) await syncNow(ws);
      expect(placeIn(server, block)).toBeNull();
      expect([placeIn(local, m.plans), placeIn(local, block)]).toEqual([{ space: m.people, parent: null }, { space: m.projects, parent: m.plans }]);
      expect((await threads(onLocal, m.plans)).map((t) => t.comments[0].body)).toEqual(["Looks good"]);
      expect((await onLocal.get(`/api/pages/${block}`)).json().page.parentId).toBe(m.plans);
      const copy = (await onLocal.post(`/api/pages/${m.plans}/duplicate`, {})).json().page.id as string;
      await syncNow(m.people);
      expect((await onServer.get(`/api/pages/${copy}/content`)).json().markdown).toContain("Bring the tent");
    });

    it("stays on the computer when its parent moved to a space that isn't linked", async () => {
      const m = await addedMeanwhile(false);
      for (let i = 0; i < 2; i++) await syncNow(m.projects);
      await serverHasOnlyTheOther(m);
      // On the computer, what moved is gone. The subpage shows at the top of the space with all that is its own; the row is still
      // there and found by its words, but in no database.
      for (const id of [m.plans, m.tasks]) expect(placeIn(local, id)).toBeNull();
      expect([placeIn(local, m.row), placeIn(local, m.sub)]).toEqual([{ space: m.projects, parent: m.tasks }, { space: m.projects, parent: m.plans }]);
      expect(await atTheTop(onLocal, m.projects)).toEqual([m.sub, m.other].sort());
      const found = (await onLocal.get("/api/search?q=Added")).json().results as { id: string }[];
      expect(found.map((r) => r.id)).toContain(m.row);
      expect((await onLocal.get(`/api/pages/${m.row}`)).statusCode).toBe(200);
      expect(await waiting()).toBe(0);
      // A later change is left out again.
      expect((await onLocal.patch(`/api/pages/${m.sub}`, { title: "Written again" })).statusCode).toBe(200);
      await syncNow(m.projects);
      await serverHasOnlyTheOther(m);
      // One of the page further down, sent without the page above it, is taken: that one isn't on the server, so it may still come.
      expect((await onLocal.patch(`/api/pages/${m.deeper}`, { title: "Below it, changed" })).statusCode).toBe(200);
      await syncNow(m.projects);
      expect(placeIn(server, m.deeper)).toEqual({ space: m.projects, parent: m.sub });
      expect(await atTheTop(onServer, m.projects)).toEqual([m.deeper, m.other].sort());
      // Moved to a place of its own space, the page above goes there too, and the other one is below it again.
      expect((await onLocal.post(`/api/pages/${m.sub}/move`, { parentId: null })).statusCode).toBe(200);
      await syncNow(m.projects);
      expect(placeIn(server, m.sub)).toEqual({ space: m.projects, parent: null });
      expect(await atTheTop(onServer, m.projects)).toEqual([m.sub, m.other].sort());
    });

    it("reaches the server once it is moved to a place of its own space, though somebody who only reads that space tried to use its id", async () => {
      const m = await addedMeanwhile(false);
      await syncNow(m.projects);
      expect((await onLocal.patch(`/api/pages/${m.deeper}`, { title: "Below it, changed" })).statusCode).toBe(200);
      await syncNow(m.projects);
      expect([placeIn(server, m.sub), placeIn(server, m.deeper)]).toEqual([null, { space: m.projects, parent: m.sub }]);
      const vera = await memberOf("viewer", "Vera", m.projects);
      const veras = await vera.personalWorkspace();
      const list = (await vera.get(`/api/workspaces/${m.projects}/pages`)).json().pages as { id: string; parentId: string | null }[];
      expect(list.find((p) => p.id === m.deeper)!.parentId).toBe(m.sub);
      const before = everythingIn(m.projects);
      expect(await pushedBy(vera, veras, pushedPage(m.sub, veras, null, "Taken"), pushedPage(randomUUID(), veras, m.sub, "Below it"))).toBe(0);
      expect(placeIn(server, m.sub)).toBeNull();
      expect(everythingIn(m.projects)).toEqual(before);
      await syncNow(m.projects);
      expect((await onLocal.post(`/api/pages/${m.sub}/move`, { parentId: null })).statusCode).toBe(200);
      await syncNow(m.projects);
      for (const side of [server, local]) expect([placeIn(side, m.sub), placeIn(side, m.deeper)]).toEqual([{ space: m.projects, parent: null }, { space: m.projects, parent: m.sub }]);
      expect(await atTheTop(onServer, m.projects)).toEqual([m.sub, m.other].sort());
    });

    /** Two pages at the top of a new space, on the server and on the computer. */
    async function twoPages() {
      const ws = await newSpace("Projects");
      const [ideas, plans] = [await onServer.createPage(ws, "Ideas"), await onServer.createPage(ws, "Plans")];
      await link(ws);
      await syncNow(ws);
      return { ws, ideas, plans };
    }
    const moveTo = async (c: Client, id: string, parentId: string | null) => expect((await c.post(`/api/pages/${id}/move`, { parentId })).statusCode).toBe(200);
    const parents = (app: FastifyInstance, ...ids: string[]) => ids.map((id) => placeIn(app, id)?.parent);

    it("isn't put below itself when two people move two pages below each other: each side keeps its own move, and both pages show", async () => {
      const { ws, ideas, plans } = await twoPages();
      await moveTo(onServer, ideas, plans);
      await moveTo(onLocal, plans, ideas);
      for (let i = 0; i < 2; i++) await syncNow(ws);
      expect(parents(server, ideas, plans)).toEqual([plans, null]);
      expect(parents(local, ideas, plans)).toEqual([null, ideas]);
      expect([await atTheTop(onServer, ws), await atTheTop(onLocal, ws)]).toEqual([[plans], [ideas]]);
      // Once the way is free, a move goes from one side to the other as ever.
      await moveTo(onServer, ideas, null);
      await syncNow(ws);
      await moveTo(onLocal, plans, null);
      await moveTo(onLocal, plans, ideas);
      await syncNow(ws);
      for (const side of [server, local]) expect(parents(side, ideas, plans)).toEqual([null, ideas]);
    });

    it("reaches the server with all it holds when it is new, and was put between two pages that were moved on both sides", async () => {
      const { ws, ideas, plans } = await twoPages();
      await moveTo(onServer, ideas, plans);
      // Offline: a new page below the one, with text and a subpage that has a comment, and the other page moved below it.
      const group = (await onLocal.post("/api/pages", { workspaceId: ws, title: "Group", parentId: ideas, markdown: "Bring the tent" })).json().page.id as string;
      const note = await onLocal.createPage(ws, "Note", group);
      expect((await onLocal.post(`/api/pages/${note}/comments`, { body: "Looks good" })).statusCode).toBe(200);
      await moveTo(onLocal, plans, group);
      for (let i = 0; i < 3; i++) await syncNow(ws);
      // Each side keeps the place of the page that it moved itself, and nothing is missing on either.
      expect(parents(server, ideas, plans, group, note)).toEqual([plans, null, ideas, group]);
      expect(parents(local, ideas, plans, group, note)).toEqual([null, group, ideas, group]);
      for (const side of [onServer, onLocal]) {
        expect((await side.get(`/api/pages/${group}/content`)).json().markdown).toContain("Bring the tent");
        expect((await threads(side, note)).map((t) => t.comments[0].body)).toEqual(["Looks good"]);
      }
      expect([await atTheTop(onServer, ws), await atTheTop(onLocal, ws)]).toEqual([[plans], [ideas]]);
    });

    it("is at the top of the space, on the server and here, when it is new and the circle shows only with a later push", async () => {
      const { ws, ideas, plans } = await twoPages();
      await moveTo(onServer, ideas, plans);
      // Offline: a new page with the other one moved below it, more changes than one push takes, and then a page below Ideas, with
      // text and a subpage that has a comment, under which the first new page goes. So that one is sent before the page above it.
      const group = await onLocal.createPage(ws, "Group");
      await moveTo(onLocal, plans, group);
      for (let i = 0; i < 110; i++) await onLocal.createPage(ws, `Page ${i}`);
      const later = (await onLocal.post("/api/pages", { workspaceId: ws, title: "Later", parentId: ideas, markdown: "Bring the tent" })).json().page.id as string;
      const note = await onLocal.createPage(ws, "Note", later);
      expect((await onLocal.post(`/api/pages/${note}/comments`, { body: "Looks good" })).statusCode).toBe(200);
      await moveTo(onLocal, group, later);
      await syncNow(ws);
      expect(parents(server, later, note, group, plans, ideas)).toEqual([null, later, later, group, plans]);
      // The next round brings that place here, and with it out of the way the move of Ideas too.
      await syncNow(ws);
      expect(parents(local, later, note, group, plans, ideas)).toEqual([null, later, later, group, plans]);
      expect(await atTheTop(onServer, ws)).toContain(later);
      expect(await atTheTop(onLocal, ws)).toContain(later);
      for (const side of [onServer, onLocal]) {
        expect((await side.get(`/api/pages/${later}/content`)).json().markdown).toContain("Bring the tent");
        expect((await threads(side, note)).map((t) => t.comments[0].body)).toEqual(["Looks good"]);
      }
      const titles = async (c: Client) => ((await c.get(`/api/workspaces/${ws}/pages`)).json().pages as { title: string }[]).map((p) => p.title).sort();
      expect(await titles(onServer)).toEqual(await titles(onLocal));
      // It is a page like any other from here on: what is done with it on either side reaches the other.
      await moveTo(onLocal, later, null);
      const attic = await onLocal.createPage(ws, "Attic");
      await moveTo(onLocal, later, attic);
      await syncNow(ws);
      for (const side of [server, local]) expect(parents(side, later)).toEqual([attic]);
      await moveTo(onServer, later, null);
      await syncNow(ws);
      for (const side of [server, local]) expect(parents(side, later)).toEqual([null]);
    }, 120_000);

    it("stays in its database on both sides when it is a row, and the database is new too and goes to the top", async () => {
      const { ws, ideas, plans } = await twoPages();
      await moveTo(onServer, ideas, plans);
      const group = await onLocal.createPage(ws, "Group");
      await moveTo(onLocal, plans, group);
      for (let i = 0; i < 110; i++) await onLocal.createPage(ws, `Page ${i}`);
      const tasks = (await onLocal.post("/api/databases", { workspaceId: ws, parentId: ideas, title: "Tasks" })).json().database.id as string;
      const row = (await onLocal.post(`/api/databases/${tasks}/rows`, { title: "Paint the fence", values: {} })).json().row.id as string;
      await moveTo(onLocal, group, row);
      for (let i = 0; i < 3; i++) await syncNow(ws);
      for (const [side, client] of [[server, onServer], [local, onLocal]] as const) {
        expect(parents(side, tasks, row, group, plans)).toEqual([null, tasks, row, group]);
        expect((await client.get(`/api/databases/${tasks}`)).json().database.rows.map((r: { id: string }) => r.id)).toEqual([row]);
      }
    }, 120_000);

    it("stays in its database on both sides when it is a row and the database went ahead: the page that waited for it goes to the top", async () => {
      const { ws, ideas, plans } = await twoPages();
      await moveTo(onServer, ideas, plans);
      const tasks = (await onLocal.post("/api/databases", { workspaceId: ws, parentId: ideas, title: "Tasks" })).json().database.id as string;
      const group = await onLocal.createPage(ws, "Group");
      await moveTo(onLocal, plans, group);
      for (let i = 0; i < 110; i++) await onLocal.createPage(ws, `Page ${i}`);
      const row = (await onLocal.post(`/api/databases/${tasks}/rows`, { title: "Paint the fence", values: {} })).json().row.id as string;
      await moveTo(onLocal, group, row);
      for (let i = 0; i < 3; i++) await syncNow(ws);
      for (const [side, client] of [[server, onServer], [local, onLocal]] as const) {
        expect(parents(side, tasks, row, group, plans)).toEqual([ideas, tasks, null, group]);
        expect((await client.get(`/api/databases/${tasks}`)).json().database.rows.map((r: { id: string }) => r.id)).toEqual([row]);
        expect(await atTheTop(client, ws)).toContain(group);
      }
    }, 120_000);

    it("comes to the computer at the top of the space when an earlier version of the server stored it below itself", async () => {
      const ws = await newSpace("Projects");
      const [ideas, plans] = [await onServer.createPage(ws, "Ideas"), await onServer.createPage(ws, "Plans")];
      const below = await onServer.createPage(ws, "Below it", ideas);
      server.db.update(pages).set({ parentId: plans }).where(eq(pages.id, ideas)).run();
      server.db.update(pages).set({ parentId: ideas }).where(eq(pages.id, plans)).run();
      await link(ws);
      await syncNow(ws);
      expect(parents(local, ideas, plans, below)).toEqual([null, null, ideas]);
      // Nothing of that goes back to the server.
      expect(parents(server, ideas, plans, below)).toEqual([plans, ideas, ideas]);
      // Taken out of the circle there, each has its place here as soon as it is sent again.
      await moveTo(onServer, ideas, null);
      expect((await onServer.patch(`/api/pages/${plans}`, { title: "New plans" })).statusCode).toBe(200);
      await syncNow(ws);
      for (const side of [server, local]) expect(parents(side, ideas, plans, below)).toEqual([null, ideas, ideas]);
    });

    it("changes places with the page above it, in more changes than one push takes", async () => {
      const { ws, ideas, plans } = await twoPages();
      await moveTo(onServer, plans, ideas);
      await syncNow(ws);
      // The first push has this page with the place it is given last, before the server hears that the other one has left it.
      expect((await onLocal.patch(`/api/pages/${ideas}`, { title: "Old ideas" })).statusCode).toBe(200);
      for (let i = 0; i < 110; i++) await onLocal.createPage(ws, `Page ${i}`);
      await moveTo(onLocal, plans, null);
      await moveTo(onLocal, ideas, plans);
      await syncNow(ws);
      for (const side of [server, local]) expect(parents(side, ideas, plans)).toEqual([plans, null]);
    });

    it("comes to the server in part when it is more than one push takes: what is sent later than the page above it", async () => {
      const [projects, people] = [await newSpace("Projects"), await newSpace("People")];
      const plans = await onServer.createPage(projects, "Plans");
      await link(projects);
      expect((await onServer.post(`/api/pages/${plans}/move`, { workspaceId: people, parentId: null })).statusCode).toBe(200);
      const tasks = (await onLocal.post("/api/databases", { workspaceId: projects, parentId: plans, title: "Tasks" })).json().database.id as string;
      const rows: string[] = [];
      for (let i = 0; i < 150; i++) rows.push((await onLocal.post(`/api/databases/${tasks}/rows`, { title: `Errand ${i}`, values: {} })).json().row.id);
      const file = await upload(onLocal, rows[149]!, "a photo");
      for (let i = 0; i < 2; i++) await syncNow(projects);
      expect(await waiting()).toBe(0);
      // Left out with the first push: the database, its columns and the rows that went with it. The later rows don't know of that:
      // to the server, their database isn't there yet. They are stored with their files, and only a search finds them.
      const arrived = rows.filter((id) => placeIn(server, id));
      expect(arrived.length).toBeGreaterThan(0);
      expect(arrived.length).toBeLessThan(100);
      expect(arrived).toEqual(rows.slice(-arrived.length));
      for (const id of arrived) expect(placeIn(server, id)).toEqual({ space: projects, parent: tasks });
      expect(placeIn(server, tasks)).toBeNull();
      expect((await onServer.get(`/api/attachments/${file}`)).body).toBe("a photo");
      expect((await onServer.get(`/api/databases/${tasks}`)).statusCode).toBe(404);
      expect(await atTheTop(onServer, projects)).toEqual([]);
      const found = (await onServer.get("/api/search?q=Errand%20149")).json().results as { id: string }[];
      expect(found.map((r) => r.id)).toContain(rows[149]);

      // Moved to a place of its own space, the database comes alone: those rows are in it, but its columns and the others are not.
      expect((await onLocal.post(`/api/pages/${tasks}/move`, { parentId: null })).statusCode).toBe(200);
      await syncNow(projects);
      const read = async (c: Client, id: string) => (await c.get(`/api/databases/${id}`)).json().database as { rows: { id: string }[]; properties: unknown[]; views: unknown[] };
      const there = await read(onServer, tasks);
      expect(there.rows.map((r) => r.id).sort()).toEqual([...arrived].sort());
      expect([there.properties, there.views]).toEqual([[], []]);
      const here = await read(onLocal, tasks);
      expect(here.rows).toHaveLength(150);
      // A copy made on the computer after the move takes everything along.
      const copy = (await onLocal.post(`/api/pages/${tasks}/duplicate`, {})).json().page.id as string;
      await syncNow(projects);
      const copied = await read(onServer, copy);
      expect([copied.rows.length, copied.properties.length, copied.views.length]).toEqual([150, here.properties.length, here.views.length]);
    }, 120_000);

    it("ends the same when the other space can't be read once", async () => {
      const m = await addedMeanwhile(true);
      let refused = 0;
      asked.mockImplementation(async (input, init) => {
        if (refused || !String(input).includes(`/api/sync/${m.people}/changes`)) return realFetch(input, init);
        refused++;
        return new Response("bad gateway", { status: 502 });
      });
      const errors: (string | null)[] = [];
      for (let i = 0; i < 3; i++)
        for (const ws of [m.projects, m.people]) {
          const links = (await onLocal.post(`/api/desktop/sync/${ws}/now`)).json().links as { workspaceId: string; lastError: string | null }[];
          errors.push(links.find((l) => l.workspaceId === ws)!.lastError);
        }
      // Told where it happened, and gone with the next round. The space beside it isn't held up.
      expect([refused, errors]).toEqual([1, [null, "server_refused", null, null, null, null]]);
      await serverHasOnlyTheOther(m);
      expect(placeIn(local, m.tasks)).toEqual({ space: m.people, parent: null });
      expect(await titlesIn(onLocal, m.tasks)).toEqual(["Added meanwhile", "Known row"]);
      expect(await waiting()).toBe(0);
    });

    /** Moved offline below a page that the server moved on: the page itself, and what somebody else wrote about it there. */
    const stillThere = async (id: string, place: { space: string; parent: string | null }, reader: Client) => {
      expect(placeIn(server, id)).toEqual(place);
      expect((await reader.get(`/api/pages/${id}`)).json().page.title).toBe("Made on the computer");
      expect((await threads(reader, id)).map((t) => t.comments.map((c) => c.body))).toEqual([["Written by Ana"]]);
    };
    for (const first of ["People", "Team"])
      it(`stays on the server with everybody's comments when it was moved here below a page that moved on there, with ${first} synced first`, async () => {
        const [projects, people, team] = [await newSpace("Projects"), await newSpace("People"), await newSpace("Team")];
        const plans = await onServer.createPage(projects, "Plans");
        const next = await onServer.createPage(people, "Next year");
        const ana = await editorOf("Ana", projects, people, team);
        await link(projects, people, team);
        const mine = await onLocal.createPage(projects, "Made on the computer", plans);
        await syncNow(projects);
        // The server moves its parent, and it, to People; the computer hears of it from there first.
        expect((await onServer.post(`/api/pages/${plans}/move`, { workspaceId: people, parentId: null })).statusCode).toBe(200);
        for (const ws of [people, projects, people]) await syncNow(ws);
        expect(placeIn(local, mine)).toEqual({ space: people, parent: plans });
        expect((await ana.post(`/api/pages/${mine}/comments`, { body: "Written by Ana" })).statusCode).toBe(200);
        await syncNow(people);
        // Offline, it goes below a page that the server moves to Team meanwhile.
        expect((await onLocal.post(`/api/pages/${mine}/move`, { parentId: next })).statusCode).toBe(200);
        expect((await onServer.post(`/api/pages/${next}/move`, { workspaceId: team, parentId: null })).statusCode).toBe(200);
        for (let i = 0; i < 3; i++) for (const ws of first === "People" ? [people, team] : [team, people]) await syncNow(ws);
        await stillThere(mine, { space: people, parent: plans }, ana);
      });

    it("stays on the server with everybody's comments when the spaces are linked again after such a move", async () => {
      const [projects, people] = [await newSpace("Projects"), await newSpace("People")];
      const plans = await onServer.createPage(projects, "Plans");
      const ana = await editorOf("Ana", projects, people);
      expect((await ana.post(`/api/pages/${plans}/comments`, { body: "Known on the computer from the start" })).statusCode).toBe(200);
      await link(projects, people);
      const mine = await onLocal.createPage(projects, "Made on the computer");
      await syncNow(projects);
      expect((await ana.post(`/api/pages/${mine}/comments`, { body: "Written by Ana" })).statusCode).toBe(200);
      expect((await onLocal.post(`/api/pages/${mine}/move`, { parentId: plans })).statusCode).toBe(200);
      expect((await onServer.post(`/api/pages/${plans}/move`, { workspaceId: people, parentId: null })).statusCode).toBe(200);
      // As the app asks for once its access has run out: everything here is then sent again.
      await link(projects, people);
      for (let i = 0; i < 2; i++) for (const ws of [people, projects]) await syncNow(ws);
      await stillThere(mine, { space: projects, parent: null }, ana);
    });
  });

  describe("more changes than one push takes", () => {
    /** Everything of a space that hangs on a page, by the id of the page. */
    const treeOf = (app: FastifyInstance, ws: string) =>
      Object.fromEntries(
        app.db.select().from(pages).where(eq(pages.workspaceId, ws)).all().map((p) => [p.id, { parent: p.parentId, kind: p.kind, title: p.title, cells: p.props }]),
      );
    /** Syncs until nothing waits, and says how many pushes the first round took. */
    async function rounds(ws: string): Promise<number> {
      const before = asked.mock.calls.length;
      await syncNow(ws);
      const pushes = asked.mock.calls.slice(before).filter(([url]) => String(url).endsWith(`/api/sync/${ws}/push`)).length;
      for (let i = 0; i < 2; i++) await syncNow(ws);
      expect((await onLocal.get("/api/desktop/sync")).json().links[0].pending).toBe(0);
      return pushes;
    }
    /**
     * On the computer, a page with a database of `rows` rows. A copy is written in the order of the originals' ids, and this
     * database's comes after all others: its copy is sent after the rows of the copy.
     */
    async function projectWithTasks(ws: string, rows: number): Promise<string> {
      const page = await onLocal.createPage(ws, "Project");
      const [tasks, done] = ["ffffffff-ffff-4fff-bfff-ffffffffffff", randomUUID()];
      local.db.insert(pages).values({ id: tasks, kind: "database", workspaceId: ws, parentId: page, title: "Tasks" }).run();
      local.db.insert(databaseProperties).values([{ id: randomUUID(), databaseId: tasks, name: "Name", type: "title", position: 0 }, { id: done, databaseId: tasks, name: "Done", type: "checkbox", position: 1 }]).run();
      local.db.insert(databaseViews).values({ id: randomUUID(), databaseId: tasks, name: "All tasks", type: "table", position: 0 }).run();
      for (let i = 0; i < rows; i++) expect((await onLocal.post(`/api/databases/${tasks}/rows`, { title: `Task ${i}`, values: { [done]: i % 2 === 0 } })).statusCode).toBe(200);
      return page;
    }
    /** The database below a page, and how many rows were written to the computer's log before it. */
    function databaseBelow(page: string) {
      const id = local.db.select({ id: pages.id }).from(pages).where(sql`${pages.parentId} = ${page} AND ${pages.kind} = 'database'`).get()!.id;
      const first = (entityId: string) => local.db.select({ seq: sql<number>`min(${syncChanges.seq})` }).from(syncChanges).where(eq(syncChanges.entityId, entityId)).get()!.seq;
      const rows = local.db.select({ id: pages.id }).from(pages).where(eq(pages.parentId, id)).all();
      return { id, rows: rows.length, before: rows.filter((r) => first(r.id) < first(id)).length };
    }
    async function sameOnBothSides(ws: string, database: string, rows: number) {
      expect(treeOf(server, ws)).toEqual(treeOf(local, ws));
      const [here, there] = [(await onLocal.get(`/api/databases/${database}`)).json().database, (await onServer.get(`/api/databases/${database}`)).json().database];
      expect(there.rows).toHaveLength(rows);
      for (const part of ["properties", "views"]) expect(there[part].map((x: { id: string; name: string }) => [x.id, x.name])).toEqual(here[part].map((x: { id: string; name: string }) => [x.id, x.name]));
      const cellsOf = (d: { rows: { id: string; title: string; values: Record<string, unknown> }[]; properties: { id: string; type: string }[] }) => {
        const done = d.properties.find((p) => p.type === "checkbox")!.id;
        return Object.fromEntries(d.rows.map((r) => [r.id, [r.title, r.values[done]]]));
      };
      expect(cellsOf(there)).toEqual(cellsOf(here));
    }

    it("brings every row of a database that is copied with its page", async () => {
      const ws = await newSpace("Projects");
      await link(ws);
      const page = await projectWithTasks(ws, 250);
      await rounds(ws);
      const copy = (await onLocal.post(`/api/pages/${page}/duplicate`, {})).json().page.id as string;
      const tasks = databaseBelow(copy);
      expect(tasks).toMatchObject({ rows: 250, before: 250 });
      expect(await rounds(ws)).toBeGreaterThan(2);
      await sameOnBothSides(ws, tasks.id, 250);
      expect(await atTheTop(onServer, ws)).toEqual([page, copy].sort());
    }, 120_000);

    it("brings every row of a copied database when others try to use its id in spaces of their own meanwhile", async () => {
      const [ws, club] = [await newSpace("Projects"), await newSpace("Club")];
      const vera = await memberOf("viewer", "Vera", ws);
      expect((await onServer.put(`/api/workspaces/${club}/members`, { userId: await vera.id(), role: "editor" })).statusCode).toBe(200);
      const ana = await editorOf("Ana", ws, club);
      const token = (await ana.post("/api/tokens", { name: "Computer", workspaceIds: [club], readOnly: false, expiresInDays: null })).json().token as string;
      await link(ws);
      const page = await projectWithTasks(ws, 150);
      await rounds(ws);
      const copy = (await onLocal.post(`/api/pages/${page}/duplicate`, {})).json().page.id as string;
      const tasks = databaseBelow(copy);
      expect(tasks).toMatchObject({ rows: 150, before: 150 });
      // The connection breaks after the first push, which held rows without their database.
      let pushes = 0;
      asked.mockImplementation(async (input, init) => {
        if (String(input).endsWith(`/api/sync/${ws}/push`) && ++pushes > 1) throw new TypeError("fetch failed");
        return realFetch(input, init);
      });
      expect((await onLocal.post(`/api/desktop/sync/${ws}/now`)).json().links[0].lastError).toBe("unreachable");
      expect(placeIn(server, tasks.id)).toBeNull();
      const before = everythingIn(ws);
      expect(before.pages.filter((p) => p.parentId === tasks.id).length).toBeGreaterThan(50);

      // Vera, who only reads the space, sees which page they wait for. She tries in both spaces that are hers to edit; Ana, who
      // may edit this one too, with a token that doesn't cover it.
      expect((await vera.get(`/api/pages/${before.pages.find((p) => p.parentId === tasks.id)!.id}`)).body).toContain(tasks.id);
      for (const theirs of [await vera.personalWorkspace(), club]) {
        expect(await pushedBy(vera, theirs, pushedPage(tasks.id, theirs, null, "Taken"))).toBe(0);
        expect(await pushedBy(vera, theirs, pushedPage(randomUUID(), theirs, tasks.id, "Waiting too"))).toBe(0);
      }
      const byToken = await server.inject({
        method: "POST",
        url: `/api/sync/${club}/push`,
        headers: { authorization: `Bearer ${token}` },
        payload: { peer: "computer-0003", changes: [pushedPage(tasks.id, club, null, "Taken")] },
      });
      expect([byToken.statusCode, byToken.json()]).toEqual([200, expect.objectContaining({ applied: 0 })]);
      expect(placeIn(server, tasks.id)).toBeNull();
      // Nor can Ana, without that token, put a page of the club below that id: the club can't come to wait for it as well.
      const below = randomUUID();
      expect(await pushedBy(ana, club, pushedPage(below, club, tasks.id, "Waiting too"))).toBe(0);
      expect(everythingIn(ws)).toEqual(before);

      asked.mockImplementation(realFetch);
      await rounds(ws);
      await sameOnBothSides(ws, tasks.id, 150);
      expect(databaseBelow(copy)).toMatchObject({ id: tasks.id, rows: 150 });
      expect(placeIn(server, below)).toBeNull();
    }, 120_000);

    it("brings every row of a database that a template puts on a page", async () => {
      const ws = await newSpace("Projects");
      await link(ws);
      const template = await projectWithTasks(ws, 150);
      local.db.update(pages).set({ template: true }).where(eq(pages.id, template)).run();
      await rounds(ws);
      const page = await onLocal.createPage(ws, "From the template");
      const applied = await onLocal.post(`/api/pages/${page}/apply-template`, { templateId: template });
      expect(applied.statusCode, applied.body).toBe(200);
      const tasks = databaseBelow(page);
      expect(tasks).toMatchObject({ rows: 150, before: 150 });
      expect(await rounds(ws)).toBeGreaterThan(1);
      await sameOnBothSides(ws, tasks.id, 150);
    }, 120_000);

    it("keeps every subpage of a copied page in its place", async () => {
      const ws = await newSpace("Projects");
      await link(ws);
      const make = async (title: string, parentId: string | null) =>
        (await onLocal.post("/api/pages", { workspaceId: ws, title, parentId, linkInParent: false })).json().page.id as string;
      const page = await make("Handbook", null);
      for (let i = 0; i < 40; i++) {
        const chapter = await make(`Chapter ${i}`, page);
        for (let k = 0; k < 5; k++) await make(`Part ${i}.${k}`, chapter);
      }
      await rounds(ws);
      const copy = (await onLocal.post(`/api/pages/${page}/duplicate`, {})).json().page.id as string;
      expect(await rounds(ws)).toBeGreaterThan(2);
      expect(Object.keys(treeOf(server, ws))).toHaveLength(2 * 241);
      expect(treeOf(server, ws)).toEqual(treeOf(local, ws));
      expect(await atTheTop(onServer, ws)).toEqual([page, copy].sort());
    }, 120_000);
  });

  describe("the id of a page, taken up in another space", () => {
    /** What Mallory, an editor of Club only, sees of the page written below it on the computer. Ana may edit both spaces. */
    async function secretBelowPlans() {
      const [team, club] = [await newSpace("Team"), await newSpace("Club")];
      const plans = await onServer.createPage(team, "Plans");
      const mallory = await editorOf("Mallory", club);
      const ana = await editorOf("Ana", team, club);
      await link(team, club);
      const secret = await onLocal.createPage(team, "Secret of the team", plans);
      expect((await onServer.delete(`/api/pages/${plans}`)).statusCode).toBe(200);
      expect((await onServer.delete(`/api/pages/${plans}/permanent`)).statusCode).toBe(200);
      const takeUp = (c: Client) => pushedBy(c, club, pushedPage(plans, club, null, "Club plans"));
      const seen = async () => ({
        page: (await mallory.get(`/api/pages/${secret}`)).statusCode,
        search: ((await mallory.get("/api/search?q=Secret")).json().results as unknown[]).length,
        tree: await atTheTop(mallory, club),
        feed: JSON.stringify((await mallory.get(`/api/sync/${club}/changes?since=0`)).json()).includes(secret),
      });
      return { team, club, plans, secret, mallory, ana, takeUp, seen };
    }

    for (const order of ["Team", "Club"])
      it(`draws nothing written on a computer into that space, with ${order} synced first`, async () => {
        const { team, club, plans, secret, mallory, takeUp, seen } = await secretBelowPlans();
        expect(await takeUp(mallory)).toBe(1);
        for (let i = 0; i < 2; i++) for (const ws of order === "Team" ? [team, club] : [club, team]) await syncNow(ws);
        // Left out, as its parent is in another space; the computer keeps it.
        expect(placeIn(server, secret)).toBeNull();
        expect(placeIn(local, secret)).toMatchObject({ space: team });
        expect(await seen()).toEqual({ page: 404, search: 0, tree: [plans], feed: false });
      });

    it("isn't, while a page that a computer sent before waits for it, by somebody who may not edit the space of that page", async () => {
      const { team, club, plans, secret, mallory, takeUp, seen } = await secretBelowPlans();
      await syncNow(team);
      const before = everythingIn(team);
      expect(await takeUp(mallory)).toBe(0);
      expect(await seen()).toEqual({ page: 404, search: 0, tree: [], feed: false });
      for (let i = 0; i < 2; i++) for (const ws of [club, team]) await syncNow(ws);
      expect(everythingIn(team)).toEqual(before);
      for (const side of [server, local]) expect(placeIn(side, secret)).toEqual({ space: team, parent: plans });
    });

    it("lets go of what a computer had sent before, when it is by somebody who may edit both spaces", async () => {
      const { team, club, plans, secret, ana, takeUp, seen } = await secretBelowPlans();
      await syncNow(team);
      expect(placeIn(server, secret)).toEqual({ space: team, parent: plans });
      expect(await takeUp(ana)).toBe(1);
      expect(placeIn(server, secret)).toEqual({ space: team, parent: null });
      expect(await seen()).toEqual({ page: 404, search: 0, tree: [plans], feed: false });
      // The computer takes it over, and sends nothing back.
      for (let i = 0; i < 2; i++) for (const ws of [club, team]) await syncNow(ws);
      for (const side of [server, local]) expect(placeIn(side, secret)).toEqual({ space: team, parent: null });
      expect(await atTheTop(onLocal, team)).toEqual([secret]);
    });

    it("is let go of on every computer, also when its own time was ahead, but only on the server with the latest time there is", async () => {
      const [team, club] = [await newSpace("Team"), await newSpace("Club")];
      await link(team);
      const push = async (ws: string, change: object) =>
        expect((await onServer.post(`/api/sync/${ws}/push`, { peer: "computer-0002", changes: [change] })).json()).toMatchObject({ applied: 1 });
      // Pushed from a computer whose clock is an hour ahead; and with the latest time there is.
      const [ahead, last] = [randomUUID(), randomUUID()];
      await push(team, pushedPage(ahead, team, "not-there-yet", "Ahead", Date.now() + 3_600_000));
      await push(team, pushedPage(last, team, "not-there-yet", "Last", Number.MAX_SAFE_INTEGER));
      await syncNow(team);
      for (const id of [ahead, last]) expect(placeIn(local, id)).toEqual({ space: team, parent: "not-there-yet" });
      await push(club, pushedPage("not-there-yet", club, null, "Of the club"));
      for (let i = 0; i < 2; i++) await syncNow(team);
      expect([placeIn(server, ahead), placeIn(local, ahead)]).toEqual([{ space: team, parent: null }, { space: team, parent: null }]);
      // No time is later than this one, so the computer keeps the parent it knows.
      expect([placeIn(server, last), placeIn(local, last)]).toEqual([{ space: team, parent: null }, { space: team, parent: "not-there-yet" }]);
      // Both can still be changed on the computer and sent.
      for (const id of [ahead, last]) expect((await onLocal.patch(`/api/pages/${id}`, { icon: "🌱" })).statusCode).toBe(200);
      await syncNow(team);
      expect((await onServer.get(`/api/pages/${last}`)).json().page.icon).toBe("🌱");
    });
  });

  describe("a page with a kind of block that the other side doesn't know", () => {
    const line = (text: string): ProseMirrorNode => ({ type: "paragraph", content: [{ type: "text", text }] });
    const outline: ProseMirrorNode = { type: "doc", content: [{ type: "nestedBlock", content: [line("Above"), line("Under")] }] };
    const textOn = (on: FastifyInstance, id: string) => JSON.stringify(readContent(on.collab, on.db, id));
    const statusOf = async () => (await onLocal.get("/api/desktop/sync")).json().links[0] as { lastError: string | null; pending: number; held: { id: string; title: string }[] };
    /** The server as it was up to 6.2.5: it neither hears of versions nor tells its own. */
    const isOlder = () =>
      asked.mockImplementation(async (input, init) => {
        const res = await realFetch(String(input).replace(/&contentVersion=\d+/, ""), init);
        if (!String(input).includes("/changes?")) return res;
        const { contentVersion: _new, ...body } = (await res.json()) as object & { contentVersion?: number };
        return new Response(JSON.stringify(body), { status: res.status, headers: { "content-type": "application/json" } });
      });

    it("goes to an older server without its text, which waits here and is sent once the server is updated", async () => {
      const ws = await newSpace("Ideas");
      await link(ws);
      isOlder();
      const add = async (title: string, content: ProseMirrorNode, parentId: string | null = null) => {
        const id = (await onLocal.post("/api/pages", { workspaceId: ws, title, parentId })).json().page.id as string;
        expect((await onLocal.put(`/api/pages/${id}/content`, { content })).statusCode).toBe(200);
        return id;
      };
      const page = await add("Outline", outline);
      const below = await add("Below", { type: "doc", content: [line("Plain")] }, page);
      const photo = await upload(onLocal, page, "bytes");
      // The hidden page of a synced block has no title: the one it lives in is named, once.
      const host = await add("Host", { type: "doc", content: [line("Plain")] });
      const blocks = [outline.content, outline.content].map(async (content) => expect((await onLocal.post(`/api/pages/${host}/synced-blocks`, { content })).statusCode).toBe(200));
      await Promise.all(blocks);
      await syncNow(ws);
      expect((await onServer.get(`/api/pages/${page}`)).json().page.title).toBe("Outline");
      expect(textOn(server, page)).not.toContain("Under");
      expect(textOn(server, below)).toContain("Plain");
      expect((await onServer.get(`/api/attachments/${photo}`)).statusCode).toBe(200);
      const status = await statusOf();
      expect(status).toMatchObject({ lastError: null, pending: 0 });
      expect(status.held.sort((a, b) => a.title.localeCompare(b.title))).toEqual([{ id: host, title: "Host" }, { id: page, title: "Outline" }]);
      // Everything else about the page goes on, also its text from there.
      await onServer.patch(`/api/pages/${page}`, { icon: "🌱" });
      await onServer.post(`/api/pages/${page}/content`, { markdown: "From the server" });
      await onLocal.patch(`/api/pages/${page}`, { title: "Our outline" });
      await syncNow(ws);
      expect((await onLocal.get(`/api/pages/${page}`)).json().page.icon).toBe("🌱");
      expect((await onServer.get(`/api/pages/${page}`)).json().page.title).toBe("Our outline");
      expect(textOn(local, page)).toContain("From the server");
      expect(textOn(server, page)).not.toContain("Under");

      asked.mockImplementation(realFetch);
      await syncNow(ws);
      for (const text of ["Above", "Under", "nestedBlock", "From the server"]) expect(textOn(server, page)).toContain(text);
      expect(textOn(local, page)).toContain("nestedBlock");
      expect(await statusOf()).toMatchObject({ lastError: null, pending: 0, held: [] });
    });

    it("isn't waited for any more once such a block is out of the page", async () => {
      const ws = await newSpace("Ideas");
      await link(ws);
      isOlder();
      const page = (await onLocal.post("/api/pages", { workspaceId: ws, title: "Outline", parentId: null })).json().page.id as string;
      await onLocal.put(`/api/pages/${page}/content`, { content: outline });
      await syncNow(ws);
      expect((await statusOf()).held).toHaveLength(1);
      await onLocal.put(`/api/pages/${page}/content`, { content: { type: "doc", content: [line("Above")] } });
      await syncNow(ws);
      expect(textOn(server, page)).toContain("Above");
      expect(await statusOf()).toMatchObject({ pending: 0, held: [] });
    });

    it("stops the sync of the space when the server is newer, says to update the app, and loses nothing", async () => {
      const ws = await newSpace("Ideas");
      const page = await onServer.createPage(ws, "Newer");
      await link(ws);
      // The server doesn't send a page that this version of the app is too old for.
      asked.mockImplementation(async (input, init) => realFetch(String(input).replace(/&contentVersion=\d+/, ""), init));
      await onServer.put(`/api/pages/${page}/content`, { content: outline });
      const mine = (await onLocal.post("/api/pages", { workspaceId: ws, title: "Mine", parentId: null })).json().page.id as string;
      await onLocal.post(`/api/desktop/sync/${ws}/now`);
      const status = await statusOf();
      expect(status.lastError).toBe("app_outdated");
      expect(status.pending).toBeGreaterThan(0);
      expect(textOn(local, page)).not.toContain("Under");

      asked.mockImplementation(realFetch);
      await syncNow(ws);
      expect(textOn(local, page)).toContain("Under");
      expect((await onServer.get(`/api/pages/${mine}`)).json().page.title).toBe("Mine");
    });
  });

  it("says when the address isn't a Whispmind server", async () => {
    const res = await onLocal.post("/api/desktop/sync/link", { serverUrl: "http://127.0.0.1:9" });
    expect(res.statusCode).toBe(400);
  });

  it("unlinks: the server forgets the app, the space stays here", async () => {
    const ws = (await onServer.post("/api/workspaces", { name: "Travail" })).json().workspace.id;
    await link(ws);
    expect((await onLocal.delete(`/api/desktop/sync/${ws}`)).statusCode).toBe(200);
    expect((await onLocal.get("/api/desktop/sync")).json().links).toEqual([]);
    // What others wrote on the server is still there: it goes on counting as theirs for the assistant (ai-words.ts).
    expect((await onLocal.get("/api/ai/spaces")).json().spaces).toMatchObject([{ id: ws, people: 0, trusted: false }]);
    expect((await onLocal.get(`/api/workspaces`)).json().workspaces.some((w: { id: string }) => w.id === ws)).toBe(true);
    const tokens = (await onServer.get("/api/tokens")).json();
    expect(JSON.stringify(tokens)).not.toContain("Whispmind pour ordinateur");
  });

  it("doesn't exist on a server", async () => {
    const res = await onServer.get("/api/desktop/sync");
    expect(res.statusCode).toBe(404);
  });

  it("is refused after 90 days without use, keeps what was written on the computer, and sends it once linked again", async () => {
    const ws = await newSpace("Ideas");
    await link(ws);
    const mine = (await onLocal.post("/api/pages", { workspaceId: ws, title: "Written offline", parentId: null })).json().page.id;

    // As if the app had not been opened for 91 days: the server last heard from it then.
    const at = new Date(Date.now() - 91 * 86_400_000);
    const idle = { createdAt: at, lastUsedAt: at, expiresAt: new Date(at.getTime() + 3600_000) };
    expect(server.db.update(apiTokens).set(idle).run().changes).toBe(1);
    const [refused] = (await onLocal.post(`/api/desktop/sync/${ws}/now`)).json().links;
    expect(refused.lastError).toBe("server_refused");
    expect(refused.pending).toBeGreaterThan(0);
    expect((await onLocal.get(`/api/pages/${mine}`)).json().page.title).toBe("Written offline");
    expect((await onServer.get(`/api/pages/${mine}`)).statusCode).toBe(404);
    expect((await onServer.get("/api/tokens")).json().tokens).toEqual([]);

    await link(ws);
    expect((await onServer.get(`/api/pages/${mine}`)).json().page.title).toBe("Written offline");
    expect((await onLocal.get("/api/desktop/sync")).json().links).toEqual([expect.objectContaining({ workspaceId: ws, lastError: null, pending: 0 })]);
  });
});
