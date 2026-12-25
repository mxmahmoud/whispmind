import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import type { FastifyInstance } from "fastify";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { buildApp } from "../src/app.js";
import { CONTENT_FIELD, editContent, fillY, readContent, type ProseMirrorNode } from "../src/collab.js";
import { loadConfig } from "../src/config.js";
import { openDb } from "../src/db/index.js";
import { pages, pageSnapshots, reminders, syncChanges, syncState } from "../src/db/schema.js";
import { bringsContent, type SyncChange } from "../src/sync.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";

/**
 * What is only deleted from the text of a page reaches the other side of the desktop app's sync: a deletion moves no state vector, by
 * which versions up to 6.2.2 told whether a text brings anything new.
 */

const TOKEN = "desktop-token-0123456789-0123456789";

// A real Whispmind server listening on a port, and the desktop app's local Whispmind talking to it.
let server: FastifyInstance;
let serverUrl: string;
let local: FastifyInstance;
let onServer: Client;
let onLocal: Client;
let ws: string;
const realFetch = globalThis.fetch;
let asked: MockInstance<typeof fetch>;
/** What the computer's rounds asked the server for: "GET 1" for a pull that brought one change, "POST 2" for a push of two. */
let told: string[] = [];
/** The sides that still are of a version up to 6.2.2, as far as the sync goes. */
const old = { server: false, local: false };

const stateOf = (app: FastifyInstance, id: string) => app.db.select({ state: pages.contentState }).from(pages).where(eq(pages.id, id)).get()?.state ?? null;
/** What such a version takes of the changes it gets: no text whose state vector tells of nothing new. */
function asOldTakesThem(app: FastifyInstance, changes: SyncChange[]): SyncChange[] {
  const vector = (state: Uint8Array) => Buffer.from(Y.encodeStateVectorFromUpdate(state));
  return changes.map((c) => {
    if (c.entity !== "page" || c.deleted || !c.data.content) return c;
    const here = stateOf(app, c.id);
    if (!here || !vector(here).equals(vector(Y.mergeUpdates([new Uint8Array(here), new Uint8Array(Buffer.from(c.data.content, "base64"))])))) return c;
    return { ...c, data: { ...c.data, content: null } };
  });
}

beforeEach(async () => {
  old.server = old.local = false;
  asked = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (init?.method === "POST" && url.endsWith("/push")) {
      const body = JSON.parse(String(init.body)) as { changes: SyncChange[] };
      told.push(`POST ${body.changes.length}`);
      return realFetch(input, old.server ? { ...init, body: JSON.stringify({ ...body, changes: asOldTakesThem(server, body.changes) }) } : init);
    }
    const res = await realFetch(input, init);
    if (!url.includes("/changes?") || !res.ok) return res;
    const body = (await res.json()) as { changes: SyncChange[]; takesDeletions?: boolean };
    told.push(`GET ${body.changes.length}`);
    // Neither does an old server say that it takes deletions, nor does an old computer look for it.
    if (old.server || old.local) delete body.takesDeletions;
    return Response.json(old.local ? { ...body, changes: asOldTakesThem(local, body.changes) } : body);
  });
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-sync-server-"));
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
  ws = (await onServer.post("/api/workspaces", { name: "Home" })).json().workspace.id;
});

afterEach(async () => {
  await server.close();
  await local.close();
  vi.restoreAllMocks();
});

/** Links the space as its user would: consent page on the server, back to the app with a code. */
async function link() {
  const url = new URL((await onLocal.post("/api/desktop/sync/link", { serverUrl })).json().authorizeUrl);
  const consent = await onServer.post("/api/oauth/authorize", {
    clientId: url.searchParams.get("client_id"),
    redirectUri: url.searchParams.get("redirect_uri"),
    codeChallenge: url.searchParams.get("code_challenge"),
    state: url.searchParams.get("state"),
    workspaceIds: [ws],
    readOnly: false,
  });
  const back = new URL(consent.json().redirectUrl);
  expect((await onLocal.get(back.pathname + back.search)).headers.location).toBe("/sync?linked=1");
}

/** One round, and the error it ended with. */
async function round(): Promise<string | null> {
  const note = eq(syncState.key, `texts:${ws}`);
  const noted = local.db.select().from(syncState).where(note).get();
  told = [];
  const { lastError } = (await onLocal.post(`/api/desktop/sync/${ws}/now`)).json().links[0];
  // An old computer knows nothing of the comparison: what a later version noted of it stays as it is.
  if (old.local) {
    local.db.delete(syncState).where(note).run();
    if (noted) local.db.insert(syncState).values(noted).run();
  }
  return lastError;
}
/** One round, and what it asked the server for. */
async function sync(): Promise<string[]> {
  expect(await round()).toBeNull();
  return told;
}

const paragraph = (...content: (string | ProseMirrorNode)[]): ProseMirrorNode => ({
  type: "paragraph",
  content: content.map((c) => (typeof c === "string" ? { type: "text", text: c } : c)),
});
/** A page with these lines, on the server. */
async function pageWith(...lines: (string | ProseMirrorNode)[]): Promise<string> {
  const id = await onServer.createPage(ws, "Notes");
  await edit(server, id, (body) => fillY(body, lines.map((l) => (typeof l === "string" ? paragraph(l) : l))));
  return id;
}
/** Changes a page as an editor would, on one side. */
const edit = (app: FastifyInstance, id: string, change: (body: Y.XmlFragment) => void) =>
  editContent(app.collab, app.db, id, (doc) => doc.transact(() => change(doc.getXmlFragment(CONTENT_FIELD))), null);
const textIn = (body: Y.XmlFragment, line: number) => (body.get(line) as Y.XmlElement).get(0) as Y.XmlText;
const textOf = (n: ProseMirrorNode): string => n.text ?? (n.content ?? []).map(textOf).join("");
/** The lines of a page as somebody reads them there. */
const lines = (app: FastifyInstance, id: string) => (readContent(app.collab, app.db, id).content ?? []).map(textOf);
/** All that a sync must leave alone once both sides are the same: the text, "last edited", the versions, and the log of changes. */
const everythingOf = (id: string) =>
  [server, local].map((app) => ({
    page: app.db.select().from(pages).where(eq(pages.id, id)).get(),
    versions: app.db.select().from(pageSnapshots).where(eq(pageSnapshots.pageId, id)).all().length,
    changes: app.db.select({ seq: syncChanges.seq }).from(syncChanges).all().length,
  }));
const versionsOf = (app: FastifyInstance, id: string) =>
  app.db.select({ content: pageSnapshots.content }).from(pageSnapshots).where(eq(pageSnapshots.pageId, id)).orderBy(pageSnapshots.createdAt).all().map((v) => ((v.content as ProseMirrorNode).content ?? []).map(textOf));

/** The rounds after this ask for changes, get none, and leave everything as it is. */
async function expectRest(id: string) {
  const before = everythingOf(id);
  expect(await sync()).toEqual(["GET 0"]);
  expect(await sync()).toEqual(["GET 0"]);
  expect(everythingOf(id)).toEqual(before);
}

describe("what is only deleted from a page's text, and the desktop app's sync", () => {
  it("goes from the server to the computer, once", async () => {
    const page = await pageWith("one", "two", "three");
    await link();
    await sync();
    expect(lines(local, page)).toEqual(["one", "two", "three"]);

    await edit(server, page, (body) => body.delete(1, 1));
    // What the computer writes is told to the server like any text it takes in, and brings nothing there.
    expect(await sync()).toEqual(["GET 1", "POST 1"]);
    expect(lines(local, page)).toEqual(["one", "three"]);
    expect(lines(server, page)).toEqual(["one", "three"]);
    await expectRest(page);
  });

  it("goes from the computer to the server, once", async () => {
    const page = await pageWith("one", "two", "three");
    await link();
    await sync();

    await edit(local, page, (body) => body.delete(2, 1));
    expect(await sync()).toEqual(["GET 0", "POST 1"]);
    expect(lines(server, page)).toEqual(["one", "two"]);
    const before = everythingOf(page);
    // The server's text changed, so it is asked for once more.
    expect(await sync()).toEqual(["GET 1"]);
    expect(everythingOf(page)).toEqual(before);
    await expectRest(page);
  });

  it("goes both ways at once, also where both sides deleted the same line", async () => {
    const page = await pageWith("one", "two", "three", "four", "five");
    await link();
    await sync();
    await edit(server, page, (body) => body.delete(0, 2));
    await edit(local, page, (body) => {
      body.delete(4, 1);
      body.delete(1, 1);
    });
    await sync();
    expect(lines(local, page)).toEqual(["three", "four"]);
    expect(lines(server, page)).toEqual(["three", "four"]);
    await sync();
    await expectRest(page);

    // The same line, and nothing else: there is nothing to take on either side.
    for (const app of [server, local]) await edit(app, page, (body) => body.delete(0, 1));
    const written = everythingOf(page).map((side) => side.changes);
    await sync();
    await sync();
    expect([lines(local, page), lines(server, page)]).toEqual([["four"], ["four"]]);
    expect(everythingOf(page).map((side) => side.changes)).toEqual(written);
    await expectRest(page);
  });

  it("keeps what one side typed in the line where the other deleted words", async () => {
    const page = await pageWith("milk and bread");
    await link();
    await sync();
    for (const [typing, deleting] of [[server, local], [local, server]] as const) {
      const now = lines(server, page)[0]!;
      await edit(typing, page, (body) => textIn(body, 0).insert(now.length, " and tea"));
      await edit(deleting, page, (body) => textIn(body, 0).delete(0, 4));
      await sync();
      await sync();
      const left = `${now.slice(4)} and tea`;
      expect([lines(server, page), lines(local, page)]).toEqual([[left], [left]]);
    }
    await sync();
    await expectRest(page);
  });

  it("keeps in the page's history what was typed in a line that the other side deleted", async () => {
    const page = await pageWith("one", "two");
    await link();
    await sync();
    // Open in an editor, and typed since its last version: no version of this side has the words yet.
    const open = await local.collab.openDirectConnection(page);
    await open.transact((doc) => textIn(doc.getXmlFragment(CONTENT_FIELD), 1).insert(3, ", three"));
    expect(versionsOf(local, page)).not.toContainEqual(["one", "two, three"]);
    await edit(server, page, (body) => body.delete(1, 1));
    await sync();
    expect([lines(server, page), lines(local, page)]).toEqual([["one"], ["one"]]);
    expect(versionsOf(local, page)).toContainEqual(["one", "two, three"]);
    await sync();
    await expectRest(page);
    await open.disconnect();
  });

  /** A page on both sides whose last version on the server was made a moment ago. */
  async function justOpened(...text: (string | ProseMirrorNode)[]) {
    const page = await pageWith(...text);
    await link();
    await sync();
    await (await server.collab.openDirectConnection(page)).disconnect();
    expect(versionsOf(server, page)).toHaveLength(1);
    return page;
  }

  it.each(["closed", "open"])("keeps in the server's history what was typed there in a line that the computer deleted, with the page %s", async (how) => {
    const page = await justOpened("one", "two");
    const open = how === "open" ? await server.collab.openDirectConnection(page) : null;
    // The round brings the words to the computer first, where their line is gone: nobody sees them there.
    await edit(server, page, (body) => textIn(body, 1).insert(3, ", three"));
    await edit(local, page, (body) => body.delete(1, 1));
    await sync();
    expect([lines(server, page), lines(local, page)]).toEqual([["one"], ["one"]]);
    expect(versionsOf(server, page)).toEqual([["one", "two"], ["one", "two, three"]]);
    await sync();
    await expectRest(page);
    await open?.disconnect();
  });

  it("keeps in the computer's history what was typed there in a line that the server deleted while the round was under way", async () => {
    const page = await pageWith("one", "two");
    await link();
    await sync();
    await (await local.collab.openDirectConnection(page)).disconnect();
    await edit(local, page, (body) => textIn(body, 1).insert(3, ", three"));
    const answer = asked.getMockImplementation()!;
    asked.mockImplementationOnce(answer).mockImplementationOnce(async (input, init) => {
      expect(init?.method).toBe("POST");
      await edit(server, page, (body) => body.delete(1, 1));
      return answer(input, init);
    });
    await sync();
    await sync();
    expect([lines(server, page), lines(local, page)]).toEqual([["one"], ["one"]]);
    expect(versionsOf(local, page)).toContainEqual(["one", "two, three"]);
    await sync();
    await expectRest(page);
  });

  it.each(["server", "computer"])("keeps in the history the caption that gives way to one written on the other side at the same time, on the %s", async (where) => {
    const image = (caption: string): ProseMirrorNode => ({ type: "imageBlock", attrs: { src: "/a.png", caption } });
    const page = await justOpened("one", image("Sea"));
    await (await local.collab.openDirectConnection(page)).disconnect();
    // Of two values written at the same time, Yjs keeps that of the editor with the higher number.
    const loser = where === "server" ? server : local;
    for (const [app, caption] of [[server, "Sea at noon"], [local, "Sea at night"]] as const) {
      await edit(app, page, (body) => {
        body.doc!.clientID = app === loser ? 1 : 2;
        (body.get(1) as Y.XmlElement).setAttribute("caption", caption);
      });
    }
    await sync();
    await sync();
    const [stays, gaveWay] = where === "server" ? ["Sea at night", "Sea at noon"] : ["Sea at noon", "Sea at night"];
    for (const app of [server, local]) expect(readContent(app.collab, app.db, page).content![1]).toEqual(image(stays!));
    const kept = loser.db.select({ content: pageSnapshots.content }).from(pageSnapshots).where(eq(pageSnapshots.pageId, page)).all();
    expect(kept.map((v) => (v.content as ProseMirrorNode).content![1])).toContainEqual(image(gaveWay!));
    await sync();
    await expectRest(page);
  });

  it("keeps the text as it was before in the history, but not a version for every round", async () => {
    const page = await pageWith("one", "two", "three", "four");
    await link();
    await sync();
    for (const left of [3, 2, 1]) {
      await edit(local, page, (body) => body.delete(left, 1));
      await sync();
    }
    expect(lines(server, page)).toEqual(["one"]);
    expect(versionsOf(server, page)).toEqual([["one", "two", "three", "four"]]);
    // Written on the computer in a new line, with letters taken back, empty lines that go again, and the line put elsewhere.
    const emptyLine = (editedAt: number): ProseMirrorNode => ({ type: "paragraph", attrs: { editedAt } });
    await edit(local, page, (body) => fillY(body, [paragraph("fi"), emptyLine(0)]));
    await sync();
    for (const [n, letters] of ["vee", "fo", "ur"].entries()) {
      await edit(local, page, (body) => {
        const text = textIn(body, 1);
        text.insert(text.length, letters);
        text.delete(text.length - 1, 1);
        body.delete(2, 1);
        fillY(body, [emptyLine(n + 1)]);
      });
      await sync();
    }
    await edit(local, page, (body) => {
      body.delete(1, 2);
      fillY(body, [paragraph("fivefu")], 0);
    });
    await sync();
    expect(lines(server, page)).toEqual(["fivefu", "one"]);
    expect(versionsOf(server, page)).toHaveLength(1);
  });

  it("takes back what goes with the deleted text, as after an edit in the app", async () => {
    const target = await onServer.createPage(ws, "Target");
    const reminder = { type: "dateMention", attrs: { id: "date-1", date: "2099-01-05", remindAt: "2099-01-05T08:00:00.000Z", remindUser: await onServer.id() } };
    const page = await pageWith("one", paragraph("Dentist ", { type: "pageLink", attrs: { pageId: target, title: "Target" } }, " ", reminder));
    const goesWithIt = async (app: FastifyInstance, c: Client) => ({
      reminders: app.db.select().from(reminders).where(eq(reminders.pageId, page)).all().length,
      backlinks: (await c.get(`/api/pages/${target}/backlinks`)).json().pages.length,
      search: app.db.select({ text: pages.contentText }).from(pages).where(eq(pages.id, page)).get()?.text?.includes("Dentist"),
    });
    await link();
    await sync();
    const there = await goesWithIt(server, onServer);
    expect(there).toEqual({ reminders: 1, backlinks: 1, search: true });
    expect(await goesWithIt(local, onLocal)).toMatchObject({ backlinks: 1, search: true });
    await edit(local, page, (body) => body.delete(1, 1));
    await sync();
    for (const [app, c] of [[server, onServer], [local, onLocal]] as const) expect(await goesWithIt(app, c)).toEqual({ reminders: 0, backlinks: 0, search: false });
  });

  it("reaches a page that somebody has open", async () => {
    const page = await pageWith("one", "two", "three");
    await link();
    await sync();
    const open = await server.collab.openDirectConnection(page);
    await edit(local, page, (body) => body.delete(1, 1));
    await sync();
    expect(open.document!.getXmlFragment(CONTENT_FIELD).toArray().length).toBe(2);
    expect(lines(server, page)).toEqual(["one", "three"]);
    await sync();
    await expectRest(page);
    await open.disconnect();
  });
});

describe("the sync with a version up to 6.2.2, which drops what is only deleted", () => {
  /** A page where each side deleted a line that the other still shows, as such versions left it. */
  async function apart() {
    const page = await pageWith("one", "two", "three", "four");
    await link();
    await sync();
    await edit(server, page, (body) => body.delete(0, 1));
    await sync();
    await edit(local, page, (body) => body.delete(3, 1));
    await sync();
    await sync();
    expect([lines(server, page), lines(local, page)]).toEqual([
      ["two", "three", "four"],
      ["one", "two", "three"],
    ]);
    return page;
  }

  it("makes pages the same that such versions left apart, at the first sync of the new ones", async () => {
    old.server = old.local = true;
    const page = await apart();
    const same = await pageWith("alike");
    await sync();
    await sync();
    const untouched = everythingOf(same).map(({ page, versions }) => ({ page, versions }));

    old.server = old.local = false;
    // Everything is asked for one time, and only the page that differs is sent.
    expect(await sync()).toEqual(["GET 0", expect.stringMatching(/^GET [2-9]$/), "POST 1"]);
    // Nothing deleted comes back, and what either side has besides stays.
    expect([lines(server, page), lines(local, page)]).toEqual([
      ["two", "three"],
      ["two", "three"],
    ]);
    // The lines that go now are kept in the history of the side that still showed them.
    expect(versionsOf(server, page).flat()).toContain("four");
    expect(versionsOf(local, page).flat()).toContain("one");
    expect(everythingOf(same).map(({ page, versions }) => ({ page, versions }))).toEqual(untouched);
    await sync();
    await expectRest(page);
  });

  it("goes through the pages again after a break where it stopped, and once the server was old again", async () => {
    old.server = old.local = true;
    const page = await apart();
    old.server = old.local = false;
    const answer = asked.getMockImplementation()!;
    asked.mockImplementation(async (input, init) => {
      if (String(input).includes("/changes?since=0")) throw new Error("The connection broke off");
      return answer(input, init);
    });
    expect((await onLocal.post(`/api/desktop/sync/${ws}/now`)).json().links[0].lastError).toBe("unreachable");
    asked.mockImplementation(answer);
    await sync();
    expect([lines(server, page), lines(local, page)]).toEqual([["two", "three"], ["two", "three"]]);

    old.server = true;
    await edit(local, page, (body) => body.delete(0, 1));
    await sync();
    await sync();
    expect(lines(server, page)).toEqual(["two", "three"]);
    old.server = false;
    await sync();
    expect(lines(server, page)).toEqual(["three"]);
    await sync();
    await expectRest(page);
  });

  it("goes through the pages again after an old computer ran in between, which leaves the note of the comparison", async () => {
    const page = await pageWith("one", "two", "three");
    await link();
    await sync();
    await expectRest(page);
    old.local = true;
    await edit(server, page, (body) => body.delete(1, 1));
    await sync();
    await sync();
    old.local = false;
    expect([lines(server, page), lines(local, page)]).toEqual([["one", "three"], ["one", "two", "three"]]);
    await sync();
    expect([lines(server, page), lines(local, page)]).toEqual([["one", "three"], ["one", "three"]]);
    await sync();
    await expectRest(page);
    // Compared again only then: a change after it comes with one request, like any other.
    await edit(server, page, (body) => textIn(body, 0).insert(3, "!"));
    expect((await sync()).filter((request) => request.startsWith("GET"))).toEqual(["GET 1"]);
    await sync();
    await expectRest(page);
  });

  it.each(["before", "after"])("keeps the words typed on the server in a line that the computer had deleted, %s the old computer took them", async (when) => {
    old.server = old.local = true;
    const page = await pageWith("one", "two");
    await link();
    await sync();
    await edit(local, page, (body) => body.delete(1, 1));
    await sync();
    await sync();
    await (await server.collab.openDirectConnection(page)).disconnect();
    await edit(server, page, (body) => textIn(body, 1).insert(3, ", three"));
    if (when === "after") await sync();
    old.server = old.local = false;
    await sync();
    expect([lines(server, page), lines(local, page)]).toEqual([["one"], ["one"]]);
    expect(versionsOf(server, page)).toContainEqual(["one", "two, three"]);
    await sync();
    await expectRest(page);
  });

  it("goes through the pages also where a view is filtered on a row in the trash, for which the server refuses the view", async () => {
    old.server = old.local = true;
    const page = await apart();
    const [source, target] = await Promise.all(["Source", "Target"].map(async (title) => (await onServer.post("/api/databases", { workspaceId: ws, title })).json().database));
    const { property } = (await onServer.post(`/api/databases/${source.id}/properties`, { name: "Links", type: "relation", config: { databaseId: target.id } })).json();
    const { row } = (await onServer.post(`/api/databases/${target.id}/rows`, { title: "Row" })).json();
    const filters = [{ propertyId: property.id, operator: "contains_id", value: row.id }];
    expect((await onServer.patch(`/api/databases/${source.id}/views/${source.views[0].id}`, { config: { filters } })).statusCode).toBe(200);
    await sync();
    expect((await onServer.delete(`/api/pages/${row.id}`)).statusCode).toBe(200);
    await sync();
    const written = await onLocal.createPage(ws, "Written on the computer");

    old.server = old.local = false;
    await sync();
    expect((await onServer.get(`/api/pages/${written}`)).statusCode).toBe(200);
    expect([lines(server, page), lines(local, page)]).toEqual([["two", "three"], ["two", "three"]]);
    await sync();
    await expectRest(page);
  });

  it("sends what was written on the computer also while the pages can't be compared, and compares them once they can", async () => {
    old.server = old.local = true;
    const page = await apart();
    const written = await onLocal.createPage(ws, "Written on the computer");
    old.server = old.local = false;
    const answer = asked.getMockImplementation()!;
    // The comparison is what asks for changes without saying for whom.
    asked.mockImplementation(async (input, init) =>
      String(input).includes("/changes?") && !String(input).includes("peer=") ? new Response("No", { status: 500 }) : answer(input, init));
    expect(await round()).toBe("server_refused");
    expect((await onServer.get(`/api/pages/${written}`)).statusCode).toBe(200);
    expect(lines(server, page)).toEqual(["two", "three", "four"]);
    asked.mockImplementation(answer);
    await sync();
    expect([lines(server, page), lines(local, page)]).toEqual([["two", "three"], ["two", "three"]]);
    await sync();
    await expectRest(page);
  });

  it("comes to rest with an old server, and takes its deletions", async () => {
    old.server = true;
    const page = await pageWith("one", "two", "three");
    await link();
    await sync();
    await edit(server, page, (body) => body.delete(0, 1));
    await sync();
    expect(lines(local, page)).toEqual(["two", "three"]);
    await edit(local, page, (body) => body.delete(1, 1));
    await sync();
    // Dropped there, as before, until something is added to the page.
    expect(lines(server, page)).toEqual(["two", "three"]);
    await expectRest(page);
    await edit(local, page, (body) => fillY(body, [paragraph("four")]));
    await sync();
    expect(lines(server, page)).toEqual(["two", "four"]);
    await sync();
    await expectRest(page);
  });

  it("comes to rest with an old computer, and takes its deletions", async () => {
    old.local = true;
    const page = await pageWith("one", "two", "three");
    await link();
    await sync();
    await edit(local, page, (body) => body.delete(0, 1));
    await sync();
    expect(lines(server, page)).toEqual(["two", "three"]);
    await sync();
    await edit(server, page, (body) => body.delete(1, 1));
    await sync();
    expect(lines(local, page)).toEqual(["two", "three"]);
    await expectRest(page);
    // A text that still has the line, pushed for another change, brings it back nowhere.
    await onLocal.patch(`/api/pages/${page}`, { title: "Renamed" });
    await sync();
    expect(lines(server, page)).toEqual(["two"]);
    await sync();
    await expectRest(page);
  });
});

describe("whether a text brings something to another one", () => {
  it("tells it of what is written, of what is deleted, and of a piece that waits for the one before it", () => {
    const doc = new Y.Doc();
    const text = doc.getText(CONTENT_FIELD);
    const updates: Uint8Array[] = [];
    doc.on("update", (update) => updates.push(update));
    for (const word of ["one ", "two ", "three"]) text.insert(text.length, word);
    const [one, two, three] = updates as [Uint8Array, Uint8Array, Uint8Array];
    const state = (...parts: Uint8Array[]) => {
      const held = new Y.Doc();
      for (const part of parts) Y.applyUpdate(held, part);
      return Y.encodeStateAsUpdate(held);
    };
    const whole = state(one, two, three);
    text.delete(0, 4);
    const less = state(whole, updates[3]!);
    const waits = state(one, three);

    expect([bringsContent(null, null), bringsContent(whole, null), bringsContent(null, whole)]).toEqual([false, false, true]);
    expect([bringsContent(state(one), whole), bringsContent(whole, state(one))]).toEqual([true, false]);
    expect([bringsContent(whole, less), bringsContent(less, whole)]).toEqual([true, false]);
    expect([bringsContent(state(one), waits), bringsContent(waits, state(one)), bringsContent(waits, state(one, three))]).toEqual([true, false, false]);
    expect([bringsContent(waits, whole), bringsContent(whole, waits)]).toEqual([true, false]);
    // The same words, stored in pieces of another size.
    expect([bringsContent(whole, Y.mergeUpdates([one, two, three])), bringsContent(Y.mergeUpdates([one, two, three]), whole)]).toEqual([false, false]);
  });
});

describe("two sides that type, format and delete at random", () => {
  /** Always the same numbers for a seed. */
  const random = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  it.each([1, 2, 3, 4, 5, 6, 7, 8])("end with the same text, and rest, and lose nothing that the other side never had (%i)", async (seed) => {
    const next = random(seed);
    const upTo = (n: number) => Math.floor(next() * n);
    const page = await pageWith("alpha beta", "gamma delta", "epsilon");
    await link();
    const typed = new Map([[server, new Set<string>()], [local, new Set<string>()]]);
    let words = 0;
    const change = (app: FastifyInstance) => (body: Y.XmlFragment) => {
      const line = upTo(body.length);
      const text = body.length ? textIn(body, line) : undefined;
      const at = upTo((text?.length ?? 0) + 1);
      const long = Math.min(1 + upTo(5), (text?.length ?? 0) - at);
      switch (upTo(7)) {
        case 0:
          return fillY(body, [paragraph(`line ${upTo(1000)}`)], upTo(body.length + 1));
        case 1:
        case 2: {
          const word = `<${++words}>`;
          if (text) typed.get(app)!.add(word);
          return text?.insert(at, word);
        }
        case 3:
          return long > 0 ? text!.format(at, long, { bold: next() < 0.5 ? {} : null }) : undefined;
        case 4:
          return body.length ? body.delete(line, 1) : undefined;
        default:
          return long > 0 ? text!.delete(at, long) : undefined;
      }
    };
    for (let round = 0; round < 25; round++) {
      for (const app of [server, local]) {
        for (let n = upTo(4); n > 0; n--) await edit(app, page, change(app));
      }
      if (next() >= 0.6) continue;
      const shown = (app: FastifyInstance) => lines(app, page).join("\n");
      const there = [...typed].map(([app, own]) => ({ app, own: [...own].filter((word) => shown(app).includes(word)) }));
      await sync();
      // Typed since the last sync, and gone with it: the line was deleted on the other side.
      for (const { app, own } of there) {
        const gone = own.filter((word) => !shown(app).includes(word));
        const kept = versionsOf(app, page).flat().join("\n");
        expect(gone.filter((word) => !kept.includes(word))).toEqual([]);
        typed.get(app)!.clear();
      }
    }
    // A text that is merged may be tidied, which is a change to tell: a few rounds, not one after the other for ever.
    let rounds = 0;
    while ((await sync()).join() !== "GET 0") expect(++rounds).toBeLessThan(6);
    expect(readContent(local.collab, local.db, page)).toEqual(readContent(server.collab, server.db, page));
    await expectRest(page);
  });
});
