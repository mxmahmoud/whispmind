import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDb } from "../src/db/index.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

const TOKEN = "desktop-token-0123456789-0123456789";

// A real Whispmind server listening on a port, and the desktop app's local Whispmind talking to it.
let server: FastifyInstance;
let serverUrl: string;
let local: FastifyInstance;
let onServer: Client;
let onLocal: Client;

beforeEach(async () => {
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

  it("round-trips supported identity views and validates the outgoing replica scope before sending a batch", async () => {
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
    let pushes = 0;
    const observe = (req: import("node:http").IncomingMessage) => {
      if (req.method === "POST" && req.url === `/api/sync/${ws}/push`) pushes++;
    };
    server.server.on("request", observe);
    try {
      const result = await onLocal.post(`/api/desktop/sync/${ws}/now`);
      expect(result.json().links[0]).toMatchObject({ lastError: "server_refused" });
      expect(result.json().links[0].pending).toBeGreaterThan(0);
      expect(pushes).toBe(0);
      expect((await onServer.get(`/api/databases/${source.id}`)).json().database.views[0].config.filters).toEqual([negative]);
    } finally { server.server.off("request", observe); }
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
    const placeOf = async (c: Client, id: string) => {
      const res = await c.get(`/api/pages/${id}`);
      return res.statusCode === 200 ? { space: res.json().page.workspaceId as string, parent: res.json().page.parentId as string | null } : null;
    };
    const makeSpace = async (name: string) => (await onServer.post("/api/workspaces", { name })).json().workspace.id as string;

    it("reaches the server with its columns and rows when its new parent comes with a later push", async () => {
      const ws = await makeSpace("Projects");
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
      expect(await placeOf(onServer, tasks)).toEqual({ space: ws, parent: year });
      const there = (await onServer.get(`/api/databases/${tasks}`)).json().database;
      expect(there.properties.map((p: { name: string }) => p.name)).toContain("Done");
      expect(there.rows).toEqual([expect.objectContaining({ id: row, values: expect.objectContaining({ [done]: true }) })]);
    });

    /** Two linked spaces, with a page and a database of the first that the server moves away before the computer hears of it. */
    async function movedMeanwhile(to: "linked" | "not linked") {
      const [projects, people] = [await makeSpace("Projects"), await makeSpace("People")];
      const plans = await onServer.createPage(projects, "Plans");
      const known = await onServer.createPage(projects, "Known page");
      const tasks = (await onServer.post("/api/databases", { workspaceId: projects, parentId: null, title: "Tasks" })).json().database.id as string;
      const done = (await onServer.post(`/api/databases/${tasks}/properties`, { name: "Done", type: "checkbox" })).json().property.id as string;
      await onServer.post(`/api/databases/${tasks}/rows`, { title: "Known row", values: {} });
      await link(projects);
      if (to === "linked") await link(people);
      // Made on the computer, and sent before anything moved.
      const sent = await onLocal.createPage(projects, "Sent before");
      await syncNow(projects);
      for (const id of [plans, tasks]) expect((await onServer.post(`/api/pages/${id}/move`, { workspaceId: people, parentId: null })).statusCode).toBe(200);
      return { projects, people, plans, tasks, done, known, sent };
    }
    const titlesIn = async (c: Client, database: string) =>
      ((await c.get(`/api/databases/${database}`)).json().database.rows as { title: string }[]).map((r) => r.title).sort();
    const waiting = async () => ((await onLocal.get("/api/desktop/sync")).json().links as { pending: number }[]).reduce((n, l) => n + l.pending, 0);
    const orders = [["new", "old"], ["old", "new"]] as const;

    it.each(orders)("goes along to another linked space with its parent, when the %s space is synced before the %s one", async (first) => {
      const { projects, people, plans, tasks, done } = await movedMeanwhile("linked");
      const row = (await onLocal.post(`/api/databases/${tasks}/rows`, { title: "Added meanwhile", values: { [done]: true } })).json().row.id as string;
      const sub = await onLocal.createPage(projects, "Written meanwhile", plans);
      const deeper = await onLocal.createPage(projects, "Below it", sub);
      const file = await upload(onLocal, sub, "a photo");
      expect((await onLocal.post(`/api/pages/${deeper}/comments`, { body: "Looks good" })).statusCode).toBe(200);
      const other = await onLocal.createPage(projects, "Another page");

      for (const ws of first === "new" ? [people, projects] : [projects, people]) await syncNow(ws);
      for (const side of [onServer, onLocal]) {
        expect(await placeOf(side, sub)).toEqual({ space: people, parent: plans });
        expect(await placeOf(side, deeper)).toEqual({ space: people, parent: sub });
        expect(await placeOf(side, row)).toEqual({ space: people, parent: tasks });
        expect(await placeOf(side, other)).toEqual({ space: projects, parent: null });
        expect(await titlesIn(side, tasks)).toEqual(["Added meanwhile", "Known row"]);
        expect((await side.get(`/api/databases/${tasks}/rows/${row}`)).json().row.values[done]).toBe(true);
        expect((await side.get(`/api/attachments/${file}`)).body).toBe("a photo");
        expect((await threads(side, deeper)).map((t) => t.comments[0].body)).toEqual(["Looks good"]);
      }
      expect(await waiting()).toBe(0);
      // Later changes go to the new space.
      expect((await onLocal.patch(`/api/databases/${tasks}/rows/${row}`, { values: { [done]: false } })).statusCode).toBe(200);
      await syncNow(people);
      expect((await onServer.get(`/api/databases/${tasks}/rows/${row}`)).json().row.values[done]).toBe(false);
    });

    it.each(orders)("keeps its space when the server has it there already, also with the %s space synced before the %s one", async (first) => {
      const { projects, people, plans, known, sent } = await movedMeanwhile("linked");
      for (const id of [known, sent]) {
        expect((await onLocal.post(`/api/pages/${id}/move`, { parentId: plans })).statusCode).toBe(200);
        expect((await onLocal.patch(`/api/pages/${id}`, { title: `New title of ${id}` })).statusCode).toBe(200);
      }
      for (const ws of first === "new" ? [people, projects] : [projects, people]) await syncNow(ws);
      for (const id of [known, sent]) {
        // Only the move is left out: the page would be shown in a space that it isn't in.
        expect(await placeOf(onServer, id)).toEqual({ space: projects, parent: null });
        expect((await onServer.get(`/api/pages/${id}`)).json().page.title).toBe(`New title of ${id}`);
        expect((await placeOf(onLocal, id))!.space).toBe(projects);
      }
    });

    it("stays on the computer when its parent went to a space that isn't linked, until it is moved to a place of its own space", async () => {
      const { projects, plans, tasks } = await movedMeanwhile("not linked");
      const row = (await onLocal.post(`/api/databases/${tasks}/rows`, { title: "Added meanwhile", values: {} })).json().row.id as string;
      const sub = await onLocal.createPage(projects, "Written meanwhile", plans);
      const other = await onLocal.createPage(projects, "Another page");
      for (let i = 0; i < 2; i++) await syncNow(projects);
      // The server takes the rest.
      expect(await placeOf(onServer, other)).toEqual({ space: projects, parent: null });
      for (const id of [row, sub]) expect(await placeOf(onServer, id)).toBeNull();
      expect(await titlesIn(onServer, tasks)).toEqual(["Known row"]);

      expect(await placeOf(onLocal, sub)).toEqual({ space: projects, parent: plans });
      expect((await onLocal.post(`/api/pages/${sub}/move`, { parentId: null })).statusCode).toBe(200);
      await syncNow(projects);
      expect(await placeOf(onServer, sub)).toEqual({ space: projects, parent: null });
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
    expect((await onLocal.get(`/api/workspaces`)).json().workspaces.some((w: { id: string }) => w.id === ws)).toBe(true);
    const tokens = (await onServer.get("/api/tokens")).json();
    expect(JSON.stringify(tokens)).not.toContain("Whispmind pour ordinateur");
  });

  it("doesn't exist on a server", async () => {
    const res = await onServer.get("/api/desktop/sync");
    expect(res.statusCode).toBe(404);
  });
});
