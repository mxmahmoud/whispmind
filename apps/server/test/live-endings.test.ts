import { randomUUID } from "node:crypto";
import fs from "node:fs";
import type { ServerResponse } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import WebSocket from "ws";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import * as collab from "../src/collab.js";
import { pages, sessions, users } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { startFakeOidc, type FakeOidc } from "./oidc-fake.js";

/*
 * What is open when access or a sign-in ends: the editors (the websocket /collab) and the stream of live updates
 * (GET /api/events). Both are let in once, when they open, so the server has to end them, and only those concerned.
 */

let app: FastifyInstance;
let base: string;
let boris: Client;
let alice: Client;
let eve: Client;
let aliceId: string;
let mails: { text: string }[];
const providers: HocuspocusProvider[] = [];
const lines: HocuspocusProviderWebsocket[] = [];
const streams: AbortController[] = [];

beforeEach(async () => {
  mails = [];
  app = await makeApp(undefined, {}, { mailSender: async (m) => void mails.push(m) });
  await app.listen({ port: 0, host: "127.0.0.1" });
  base = `127.0.0.1:${(app.server.address() as { port: number }).port}`;
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  eve = await inviteUser(app, boris, { name: "Eve", email: "eve@example.com", password: "eve-password" });
  aliceId = await alice.id();
});

afterEach(async () => {
  for (const s of streams.splice(0)) s.abort();
  for (const p of providers.splice(0)) p.destroy();
  for (const l of lines.splice(0)) l.destroy();
  await app.close();
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** An editor that was closed tries again after a second, then after up to two, four… */
const SOON = { timeout: 8000 };

/** The connection of a device. Like a browser, it sends the cookie the device has now each time it connects. */
function connect(c: Client) {
  const codes: number[] = [];
  class CookieWebSocket extends WebSocket {
    constructor(url: string, protocols?: string | string[]) {
      super(url, protocols, { headers: { cookie: c.cookie } });
      // Destroying the provider while it connects again makes ws emit an error nobody listens to any more.
      this.on("error", () => {});
      this.on("close", (code: number) => codes.push(code));
    }
  }
  const websocketProvider = new HocuspocusProviderWebsocket({ url: `ws://${base}/collab`, WebSocketPolyfill: CookieWebSocket });
  lines.push(websocketProvider);
  return { websocketProvider, codes };
}

function openPage({ websocketProvider, codes }: ReturnType<typeof connect>, pageId: string) {
  const doc = new Y.Doc();
  let refused = false;
  const provider = new HocuspocusProvider({ websocketProvider, name: pageId, document: doc, token: "session", onAuthenticationFailed: () => (refused = true) });
  provider.attach();
  providers.push(provider);
  // Turned away: refused the page, or the whole connection for want of a sign-in.
  return { doc, synced: () => provider.isSynced, turnedAway: () => refused || codes.includes(4401) };
}

/** A page open in an editor of this device, with the server's side of its connection and the codes it was closed with. */
async function edit(c: Client, pageId: string) {
  const before = new Set(app.collab.sockets.keys());
  const line = connect(c);
  const page = openPage(line, pageId);
  await expect.poll(page.synced, SOON).toBe(true);
  const socket = [...app.collab.sockets.keys()].find((s) => !before.has(s))!;
  return { ...page, socket, codes: line.codes, stillOpen: () => app.collab.sockets.has(socket) };
}
type Editor = Awaited<ReturnType<typeof edit>>;

function write(doc: Y.Doc, text: string) {
  const fragment = doc.getXmlFragment("default");
  const p = new Y.XmlElement("paragraph");
  p.insert(0, [new Y.XmlText(text)]);
  fragment.insert(fragment.length, [p]);
}
const textOf = (doc: Y.Doc) => doc.getXmlFragment("default").toString();
const receives = (editor: Pick<Editor, "doc">, text: string) => expect.poll(() => textOf(editor.doc), SOON).toContain(text);

let count = 0;

/**
 * The editor is cut off, now and once it has tried again: it gets nothing of what the owner writes, and what it writes
 * reaches nobody. The owner's editor was not closed for it. Returns what the owner wrote.
 */
async function expectCutOff(editor: Editor, owner: Editor) {
  const [news, typed] = [`News ${++count} of the owner`, `Line ${count} of the other`];
  write(owner.doc, news);
  write(editor.doc, typed);
  await wait(300);
  expect(textOf(editor.doc)).not.toContain(news);
  expect(textOf(owner.doc)).not.toContain(typed);
  await expect.poll(editor.turnedAway, SOON).toBe(true);
  await wait(200);
  expect(textOf(editor.doc)).not.toContain(news);
  expect(textOf(owner.doc)).not.toContain(typed);
  expect(editor.stillOpen()).toBe(false);
  expect(owner.stillOpen()).toBe(true);
  return news;
}

/** The editor writes no more, now and once it is back, and still receives. The owner's editor was not closed for it. */
async function expectReadOnly(editor: Editor, owner: Editor) {
  const [news, typed] = [`News ${++count} of the owner`, `Line ${count} of the other`];
  write(editor.doc, typed);
  write(owner.doc, news);
  await wait(300);
  expect(textOf(owner.doc)).not.toContain(typed);
  await receives(editor, news);
  await wait(200);
  expect(textOf(owner.doc)).not.toContain(typed);
  expect(editor.stillOpen()).toBe(false);
  expect(owner.stillOpen()).toBe(true);
}

/** The stream of live updates of a device. */
async function listen(c: Client) {
  const abort = new AbortController();
  streams.push(abort);
  const res = await fetch(`http://${base}/api/events`, { headers: { cookie: c.cookie }, signal: abort.signal });
  expect(res.status).toBe(200);
  const reader = res.body!.getReader();
  let ended = false;
  void (async () => {
    while (!(await reader.read()).done);
    ended = true;
  })().catch(() => {});
  return { ended: () => ended };
}

/** Another device of someone. */
async function signIn(email: string, password: string) {
  const c = new Client(app);
  expect((await c.post("/api/auth/login", { email, password })).statusCode).toBe(200);
  return c;
}

const ok = (res: { statusCode: number; body: string }) => expect(res.statusCode, res.body).toBe(200);

async function makeGroup(...members: string[]) {
  const id = (await boris.post("/api/admin/groups", { name: `Group ${++count}` })).json().group.id as string;
  for (const userId of members) ok(await boris.put(`/api/admin/groups/${id}/members`, { userId }));
  return id;
}

const makeSpace = async (name = "Team") => (await boris.post("/api/workspaces", { name })).json().workspace.id as string;
const makePage = async () => boris.createPage(await boris.personalWorkspace(), "Ideas");
const share = async (page: string, userId: string, role = "editor") => ok(await boris.put(`/api/pages/${page}/shares`, { userId, role }));

/** The administrator's settings of the SSO provider's directory. */
async function directory() {
  const idp: FakeOidc = await startFakeOidc();
  await boris.put("/api/admin/sso", { label: "Provider", issuer: idp.issuer, clientId: idp.clientId, clientSecret: idp.clientSecret });
  const token = (await boris.post("/api/admin/sso/scim-token", {})).json().token as string;
  await idp.close();
  return (method: string, url: string, body?: unknown) =>
    app.inject({
      method: method as "GET",
      url: `/api/scim/v2${url}`,
      headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/scim+json" } : {}) },
      payload: body ? JSON.stringify(body) : undefined,
    });
}
const PATCH = "urn:ietf:params:scim:api:messages:2.0:PatchOp";

describe("an open editor when access changes", { timeout: 40_000 }, () => {
  it("taking someone out of a group a page is shared with ends their editor", async () => {
    const page = await makePage();
    const group = await makeGroup(aliceId);
    ok(await boris.put(`/api/pages/${page}/group-shares`, { groupId: group, role: "editor" }));
    const owner = await edit(boris, page);
    const other = await edit(alice, page);
    ok(await boris.delete(`/api/admin/groups/${group}/members/${aliceId}`));
    await expectCutOff(other, owner);

    // Back in the group: the editor that was turned away opens the page again by itself.
    ok(await boris.put(`/api/admin/groups/${group}/members`, { userId: aliceId }));
    write(owner.doc, "Welcome back");
    await receives(other, "Welcome back");
  });

  it("a group share lowered to viewer or removed ends the editors of the group's members", async () => {
    const page = await makePage();
    const group = await makeGroup(aliceId);
    ok(await boris.put(`/api/pages/${page}/group-shares`, { groupId: group, role: "editor" }));
    const owner = await edit(boris, page);
    const other = await edit(alice, page);
    ok(await boris.put(`/api/pages/${page}/group-shares`, { groupId: group, role: "viewer" }));
    await expectReadOnly(other, owner);

    const again = await edit(alice, page);
    // Saved again as it is: nobody's access changed.
    ok(await boris.put(`/api/pages/${page}/group-shares`, { groupId: group, role: "viewer" }));
    await wait(200);
    expect(again.stillOpen()).toBe(true);
    ok(await boris.delete(`/api/pages/${page}/group-shares/${group}`));
    await expectCutOff(again, owner);
  });

  it("deleting a group ends its members' editors", async () => {
    const page = await makePage();
    const group = await makeGroup(aliceId);
    ok(await boris.put(`/api/pages/${page}/group-shares`, { groupId: group, role: "editor" }));
    const owner = await edit(boris, page);
    const other = await edit(alice, page);
    ok(await boris.delete(`/api/admin/groups/${group}`));
    await expectCutOff(other, owner);
  });

  it("a group given a lower role in a space, or taken off it, ends its members' editors", async () => {
    const space = await makeSpace();
    const page = await boris.createPage(space, "Ideas");
    const group = await makeGroup(aliceId);
    ok(await boris.put(`/api/workspaces/${space}/groups`, { groupId: group, role: "editor" }));
    const owner = await edit(boris, page);
    const other = await edit(alice, page);
    ok(await boris.put(`/api/workspaces/${space}/groups`, { groupId: group, role: "viewer" }));
    await expectReadOnly(other, owner);

    const again = await edit(alice, page);
    ok(await boris.delete(`/api/workspaces/${space}/groups/${group}`));
    await expectCutOff(again, owner);
  });

  it("SCIM: a member patched out of a group, a group replaced, a group deleted", async () => {
    const scim = await directory();
    const eveId = await eve.id();
    const page = await makePage();
    const group = (await scim("POST", "/Groups", { displayName: "Sales", members: [{ value: aliceId }, { value: eveId }] })).json().id as string;
    ok(await boris.put(`/api/pages/${page}/group-shares`, { groupId: group, role: "editor" }));
    const owner = await edit(boris, page);
    const other = await edit(alice, page);
    const stays = await edit(eve, page);

    // The operation after it isn't supported and the request fails, but the member is out already.
    const patched = await scim("PATCH", `/Groups/${group}`, { schemas: [PATCH], Operations: [{ op: "Remove", path: `members[value eq "${aliceId}"]` }, { op: "Move" }] });
    expect(patched.statusCode).toBe(400);
    await expectCutOff(other, owner);
    expect(stays.stillOpen()).toBe(true);

    ok(await scim("PUT", `/Groups/${group}`, { displayName: "Sales", members: [{ value: aliceId }] }));
    await expectCutOff(stays, owner);

    const again = await edit(alice, page);
    expect((await scim("DELETE", `/Groups/${group}`)).statusCode).toBe(204);
    await expectCutOff(again, owner);
  });

  it("inviting an existing account again with a lower role stops their open editor from writing", async () => {
    const page = await makePage();
    await share(page, aliceId);
    const owner = await edit(boris, page);
    const other = await edit(alice, page);
    expect((await boris.post(`/api/pages/${page}/guests`, { email: "alice@example.com", role: "viewer" })).json()).toEqual({ shared: true });
    await expectReadOnly(other, owner);
  });

  it("moving a page out from under a shared page ends the editor of the person it was shared with, not a member's", async () => {
    const space = await makeSpace();
    ok(await boris.put(`/api/workspaces/${space}/members`, { userId: await eve.id(), role: "editor" }));
    const parent = await boris.createPage(space, "Project");
    const page = await boris.createPage(space, "Ideas", parent);
    await share(parent, aliceId);
    const owner = await edit(boris, page);
    const member = await edit(eve, page);
    const other = await edit(alice, page);

    // Among the same siblings, nobody's access changes.
    ok(await boris.post(`/api/pages/${page}/move`, { parentId: parent, index: 0 }));
    await wait(200);
    expect(other.stillOpen()).toBe(true);

    ok(await boris.post(`/api/pages/${page}/move`, { parentId: null }));
    await receives(member, await expectCutOff(other, owner));
    expect(member.stillOpen()).toBe(true);

    // Moved back under it: open to them again.
    ok(await boris.post(`/api/pages/${page}/move`, { parentId: parent }));
    write(owner.doc, "Back in the project");
    await receives(other, "Back in the project");
  });

  it("a move whose links can't be rewritten still ends the editors of those who lost the page", async () => {
    const space = await makeSpace();
    ok(await boris.put(`/api/workspaces/${space}/members`, { userId: await eve.id(), role: "editor" }));
    const parent = await boris.createPage(space, "Project");
    const page = await boris.createPage(space, "Ideas", parent);
    await share(parent, aliceId);
    const owner = await edit(boris, page);
    const other = await edit(alice, page);
    const member = await edit(eve, page);
    const place = () => app.db.select({ parentId: pages.parentId, workspaceId: pages.workspaceId }).from(pages).where(eq(pages.id, page)).get();

    // The page has moved by the time its link is taken out of the page it was under, and that fails.
    const unlink = vi.spyOn(collab, "unlinkChildPage").mockRejectedValue(new Error("The link stays"));
    try {
      expect((await boris.post(`/api/pages/${page}/move`, { parentId: null })).statusCode).toBe(500);
      expect(place()).toEqual({ parentId: null, workspaceId: space });
      await receives(member, await expectCutOff(other, owner));
      expect(member.stillOpen()).toBe(true);

      // To another space: everybody's editors, as whoever was in the old one may have lost it.
      ok(await boris.post(`/api/pages/${page}/move`, { parentId: parent }));
      const personal = await boris.personalWorkspace();
      expect((await boris.post(`/api/pages/${page}/move`, { workspaceId: personal, parentId: null })).statusCode).toBe(500);
      expect(place()).toEqual({ parentId: null, workspaceId: personal });
      await expect.poll(member.stillOpen, SOON).toBe(false);
      await expect.poll(member.turnedAway, SOON).toBe(true);
      expect(unlink).toHaveBeenCalledTimes(2);
    } finally {
      unlink.mockRestore();
    }
  });

  it("lowering or removing a page share closes that person's editors only", async () => {
    const page = await makePage();
    await share(page, aliceId);
    await share(page, await eve.id());
    const owner = await edit(boris, page);
    const other = await edit(alice, page);
    const stays = await edit(eve, page);
    await share(page, aliceId, "viewer");
    await expectReadOnly(other, owner);

    const again = await edit(alice, page);
    ok(await boris.delete(`/api/pages/${page}/shares/${aliceId}`));
    await receives(stays, await expectCutOff(again, owner));
    expect(stays.stillOpen()).toBe(true);
  });

  it("a member of a space given a lower role, or removed, has their editors closed, and nobody else", async () => {
    const space = await makeSpace();
    const page = await boris.createPage(space, "Ideas");
    ok(await boris.put(`/api/workspaces/${space}/members`, { userId: aliceId, role: "editor" }));
    const owner = await edit(boris, page);
    const other = await edit(alice, page);
    ok(await boris.put(`/api/workspaces/${space}/members`, { userId: aliceId, role: "viewer" }));
    await expectReadOnly(other, owner);

    const again = await edit(alice, page);
    ok(await boris.delete(`/api/workspaces/${space}/members/${aliceId}`));
    await expectCutOff(again, owner);
  });

  it("a page put in the trash still closes everybody's editors", async () => {
    const page = await makePage();
    const owner = await edit(boris, page);
    ok(await boris.delete(`/api/pages/${page}`));
    await expect.poll(owner.stillOpen, SOON).toBe(false);
    await expect.poll(owner.turnedAway, SOON).toBe(true);
  });

  it("removing a group share, deleting a group and taking a group off a space start no file cleaning", async () => {
    const space = await makeSpace();
    const page = await boris.createPage(space, "Ideas");
    const group = await makeGroup(aliceId);
    // A file no page has: the next cleaning removes it.
    const uploads = `${app.config.dataDir}/uploads`;
    fs.mkdirSync(uploads, { recursive: true });
    const file = `${uploads}/${randomUUID()}`;
    fs.writeFileSync(file, "left over");

    ok(await boris.put(`/api/pages/${page}/group-shares`, { groupId: group, role: "editor" }));
    ok(await boris.delete(`/api/pages/${page}/group-shares/${group}`));
    ok(await boris.put(`/api/workspaces/${space}/groups`, { groupId: group, role: "editor" }));
    ok(await boris.delete(`/api/workspaces/${space}/groups/${group}`));
    ok(await boris.delete(`/api/admin/groups/${group}/members/${aliceId}`));
    ok(await boris.delete(`/api/admin/groups/${group}`));
    await wait(200);
    expect(fs.existsSync(file)).toBe(true);

    ok(await boris.delete(`/api/pages/${page}`));
    expect(fs.existsSync(file)).toBe(false);
  });
});

/*
 * A deletion can break off when part of it is stored: the database fails, or the person may no longer delete. The answer says
 * that it failed, and the pages that are gone are gone.
 */
describe("an open editor when a deletion breaks off", { timeout: 40_000 }, () => {
  /** What follows the change is done within a second. */
  const AT_ONCE = { timeout: 1000, interval: 10 };
  const run = (statement: string) => app.db.$client.exec(statement);
  const there = (page: string) => app.db.select({ deletedAt: pages.deletedAt }).from(pages).where(eq(pages.id, page)).get();
  /** The database refuses this change of this page or space, as it does when the disk is full, until `mended`. */
  const refuse = (change: string, table: string, id: string) =>
    run(`CREATE TRIGGER refused BEFORE ${change} ON ${table} WHEN old.id = '${id}' BEGIN SELECT RAISE(ABORT, 'database or disk is full'); END`);
  const mended = () => run("DROP TRIGGER refused");

  async function expectClosed(editor: Editor) {
    await expect.poll(editor.stillOpen, AT_ONCE).toBe(false);
    await expect.poll(() => editor.codes, AT_ONCE).toContain(4000);
    await expect.poll(editor.turnedAway, SOON).toBe(true);
  }

  /** A space of 35 pages, emptied ten at a time, that Eve can edit. Returns its pages in the order they go. */
  async function fullSpace() {
    const space = await makeSpace();
    ok(await boris.put(`/api/workspaces/${space}/members`, { userId: await eve.id(), role: "editor" }));
    app.db
      .insert(pages)
      .values(Array.from({ length: 35 }, (_, position) => ({ id: randomUUID(), workspaceId: space, title: "Ideas", position })))
      .run();
    const ids = app.db.select({ id: pages.id }).from(pages).where(eq(pages.workspaceId, space)).limit(100).all().map((p) => p.id);
    return { space, ids, left: () => ids.filter(there).length };
  }

  it("the owner loses the role while the space is emptied: the editors of the pages already gone are closed", async () => {
    const { space, ids, left } = await fullSpace();
    ok(await boris.put(`/api/workspaces/${space}/members`, { userId: aliceId, role: "owner" }));
    const editor = await edit(eve, ids[0]!);
    // Another owner's change, between the first batch and the next.
    run(`CREATE TRIGGER lowered AFTER DELETE ON pages WHEN old.id = '${ids[9]}' BEGIN
      UPDATE workspace_members SET role = 'viewer' WHERE workspace_id = '${space}' AND user_id = '${await boris.id()}'; END`);
    expect((await boris.delete(`/api/workspaces/${space}/content`)).statusCode).toBe(404);
    expect(left()).toBe(25);
    await expectClosed(editor);
  });

  for (const [what, path] of [
    ["emptied", "/content"],
    ["deleted", ""],
  ] as const)
    it(`a database error in a late batch of a space being ${what}: the same`, async () => {
      const { space, ids, left } = await fullSpace();
      const editor = await edit(eve, ids[0]!);
      refuse("DELETE", "pages", ids.at(-1)!);
      expect((await boris.delete(`/api/workspaces/${space}${path}`)).statusCode).toBe(500);
      expect(left()).toBe(5);
      await expectClosed(editor);
    });

  it("a space whose pages are gone but which itself can't be deleted", async () => {
    const { space, ids, left } = await fullSpace();
    const editor = await edit(eve, ids[0]!);
    refuse("DELETE", "workspaces", space);
    expect((await boris.delete(`/api/workspaces/${space}`)).statusCode).toBe(500);
    expect(left()).toBe(0);
    await expectClosed(editor);
  });

  it("nobody's editor is closed when nothing was deleted", async () => {
    const { space, ids, left } = await fullSpace();
    const editor = await edit(eve, ids[0]!);
    for (const path of ["", "/content"]) {
      // Refused, and failed in the first batch.
      expect((await eve.delete(`/api/workspaces/${space}${path}`)).statusCode).toBeGreaterThanOrEqual(400);
      refuse("DELETE", "pages", ids[3]!);
      expect((await boris.delete(`/api/workspaces/${space}${path}`)).statusCode).toBe(500);
      mended();
    }
    refuse("UPDATE", "pages", ids[0]!);
    expect((await boris.delete(`/api/pages/${ids[0]}`)).statusCode).toBe(500);
    await wait(300);
    expect(left()).toBe(35);
    expect(editor.stillOpen()).toBe(true);
    expect(editor.codes).toEqual([]);
  });

  it("an account deleted with its space, when what follows fails", async () => {
    // Alice's own space goes with her account; Eve has a page of it open.
    const page = await alice.createPage(await alice.personalWorkspace(), "Ideas");
    ok(await alice.put(`/api/pages/${page}/shares`, { userId: await eve.id(), role: "editor" }));
    const editor = await edit(eve, page);
    // Her picture can't be removed.
    fs.mkdirSync(`${app.config.dataDir}/avatars/kept`, { recursive: true });
    app.db.update(users).set({ avatar: "kept" }).where(eq(users.id, aliceId)).run();
    expect((await alice.request("DELETE", "/api/auth/me", { password: "alice-password" })).statusCode).toBe(500);
    expect(there(page)).toBeUndefined();
    await expectClosed(editor);
  });

  it("a page put in the trash, when what follows fails", async () => {
    const space = await makeSpace();
    ok(await boris.put(`/api/workspaces/${space}/members`, { userId: await eve.id(), role: "editor" }));
    const token = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [space], readOnly: false, expiresInDays: null })).json().token as string;
    const page = await boris.createPage(space, "Ideas");
    const editor = await edit(eve, page);
    // What an app does with a token is noted for its owner before the answer goes out.
    run("CREATE TRIGGER refused BEFORE INSERT ON agent_activity BEGIN SELECT RAISE(ABORT, 'database or disk is full'); END");
    const res = await app.inject({ method: "DELETE", url: `/api/pages/${page}`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(500);
    expect(there(page)?.deletedAt).toBeTruthy();
    await expectClosed(editor);
  });

  it("rows put in the trash together: the editors of the rows and of the pages below them, and nobody else's", async () => {
    const space = await makeSpace();
    ok(await boris.put(`/api/workspaces/${space}/members`, { userId: await eve.id(), role: "editor" }));
    const database = (await boris.post("/api/databases", { workspaceId: space, title: "Plans" })).json().database.id as string;
    const row = async () => (await boris.post(`/api/databases/${database}/rows`, { values: {} })).json().row.id as string;
    const [first, second, stays] = [await row(), await row(), await row()];
    const below = await boris.createPage(space, "Below", second);
    const [ofFirst, ofBelow, ofStays] = [await edit(eve, first), await edit(eve, below), await edit(eve, stays)];
    const failing = vi.spyOn(app.automations, "rowsRemoved").mockRejectedValue(new Error("database or disk is full"));
    // Only rows that a routine waits for are handed over.
    const made = await boris.post(`/api/databases/${database}/automations`, {
      name: "Note",
      trigger: { type: "row_removed" },
      steps: [{ type: "notify", to: [{ kind: "runner" }], title: "Gone" }],
    });
    try {
      const res = await boris.post(`/api/databases/${database}/rows/delete`, { ids: [first, second] });
      expect([made.statusCode, res.statusCode]).toEqual([200, 500]);
    } finally {
      failing.mockRestore();
    }
    await expectClosed(ofFirst);
    await expectClosed(ofBelow);
    expect(ofStays.stillOpen()).toBe(true);
    expect(ofStays.codes).toEqual([]);

    // As when all goes well.
    const again = await edit(eve, stays);
    ok(await boris.post(`/api/databases/${database}/rows/delete`, { ids: [stays] }));
    await expectClosed(again);
  });

  it("an import undone in part: the editors of what is in the trash, and nobody else's", async () => {
    const space = await makeSpace();
    ok(await boris.put(`/api/workspaces/${space}/members`, { userId: await eve.id(), role: "editor" }));
    const form = new FormData();
    form.append("workspaceId", space);
    for (const name of ["One.md", "Two.md"]) form.append("files", new Blob(["Text"]), name);
    const sent = await fetch(`http://${base}/api/import/files`, { method: "POST", headers: { cookie: boris.cookie }, body: form });
    const { job } = (await sent.json()) as { job: { id: string } };
    const status = async () => (await boris.get(`/api/import/files?workspaceId=${space}`)).json().job.status as string;
    await expect.poll(status, { timeout: 20_000 }).toBe("done");
    // In the order they were made, which is the order they go.
    const [one, two] = app.db.select({ id: pages.id }).from(pages).where(eq(pages.workspaceId, space)).orderBy(sql`rowid`).all();
    const [ofOne, ofTwo] = [await edit(eve, one!.id), await edit(eve, two!.id)];

    refuse("UPDATE", "pages", two!.id);
    expect((await boris.post(`/api/import/files/${job.id}/undo`)).statusCode).toBe(500);
    expect([there(one!.id)?.deletedAt === null, there(two!.id)?.deletedAt === null]).toEqual([false, true]);
    await expectClosed(ofOne);
    expect(ofTwo.stillOpen()).toBe(true);

    mended();
    ok(await boris.post(`/api/import/files/${job.id}/undo`));
    await expectClosed(ofTwo);
  });
});

describe("an open editor when a sign-in ends", { timeout: 40_000 }, () => {
  it("signing out ends the editors opened with that sign-in, on that device only", async () => {
    const page = await makePage();
    await share(page, aliceId);
    const phone = await signIn("alice@example.com", "alice-password");
    const owner = await edit(boris, page);
    const here = await edit(alice, page);
    const there = await edit(phone, page);
    ok(await alice.post("/api/auth/logout"));
    await receives(there, await expectCutOff(here, owner));
    expect(there.stillOpen()).toBe(true);

    // Also with the cookie from before the rename to Whispmind.
    const old = await signIn("alice@example.com", "alice-password");
    old.cookie = old.cookie.replace("whispmind_session", "nootion_session");
    const oldEditor = await edit(old, page);
    ok(await old.post("/api/auth/logout"));
    await expectCutOff(oldEditor, owner);
    expect(there.stillOpen()).toBe(true);
  });

  it("signing a device out from another one ends its editors and its stream at once, and nobody else's", async () => {
    const page = await makePage();
    await share(page, aliceId);
    const phone = await signIn("alice@example.com", "alice-password");
    const laptop = await signIn("alice@example.com", "alice-password");
    const owner = await edit(boris, page);
    const here = await edit(alice, page);
    const [onPhone, onLaptop] = [await edit(phone, page), await edit(laptop, page)];
    const [news, phoneNews, laptopNews] = [await listen(alice), await listen(phone), await listen(laptop)];
    const { signIns } = (await phone.get("/api/auth/sessions")).json() as { signIns: { id: string; current: boolean }[] };
    ok(await alice.delete(`/api/auth/sessions/${signIns.find((s) => s.current)!.id}`));
    await expect.poll(phoneNews.ended, SOON).toBe(true);
    await receives(here, await expectCutOff(onPhone, owner));
    expect([onLaptop.stillOpen(), laptopNews.ended()]).toEqual([true, false]);

    ok(await alice.delete("/api/auth/sessions"));
    await expect.poll(laptopNews.ended, SOON).toBe(true);
    await receives(here, await expectCutOff(onLaptop, owner));
    expect([here.stillOpen(), news.ended()]).toEqual([true, false]);
  });

  it("a sign-out with a made-up cookie, or with none, closes nobody's editor", async () => {
    const page = await makePage();
    const owner = await edit(boris, page);
    const stranger = new Client(app);
    for (const cookie of ["", "whispmind_session=made-up", "nootion_session=made-up"]) {
      stranger.cookie = cookie;
      ok(await stranger.post("/api/auth/logout"));
    }
    await wait(300);
    expect(owner.stillOpen()).toBe(true);
  });

  it("changing the password ends the other devices' editors; the device that changed it keeps editing", async () => {
    const page = await makePage();
    await share(page, aliceId);
    const phone = await signIn("alice@example.com", "alice-password");
    const owner = await edit(boris, page);
    const here = await edit(alice, page);
    const there = await edit(phone, page);
    ok(await alice.patch("/api/auth/me", { currentPassword: "alice-password", newPassword: "a-new-password" }));
    const news = await expectCutOff(there, owner);

    // It came back with its new session, without being refused on the way, and writes as before.
    await receives(here, news);
    expect(here.turnedAway()).toBe(false);
    write(here.doc, "Written after the change");
    await receives(owner, "Written after the change");
  });

  it("a password change closes nothing before its answer, with the new cookie, has gone out", async () => {
    const order: string[] = [];
    app.server.prependListener("request", (_req, res: ServerResponse) => res.on("finish", () => order.push("answered")));
    const { endUser } = app.liveSessions;
    app.liveSessions.endUser = (userId) => {
      order.push("ended");
      endUser(userId);
    };
    const res = await fetch(`http://${base}/api/auth/me`, {
      method: "PATCH",
      headers: { cookie: alice.cookie, "content-type": "application/json" },
      body: JSON.stringify({ currentPassword: "alice-password", newPassword: "a-new-password" }),
    });
    expect(res.status).toBe(200);
    await expect.poll(() => order).toEqual(["answered", "ended"]);
  });

  it("another change of one's account closes nothing", async () => {
    const page = await makePage();
    const owner = await edit(boris, page);
    ok(await boris.patch("/api/auth/me", { name: "Boris B." }));
    await wait(300);
    expect(owner.stillOpen()).toBe(true);
  });

  it("an editor refused for want of a sign-in comes back by itself once the cookie is good", async () => {
    const page = await makePage();
    const device = new Client(app);
    device.cookie = "whispmind_session=made-up";
    const editor = openPage(connect(device), page);
    await expect.poll(editor.turnedAway, SOON).toBe(true);
    device.cookie = boris.cookie;
    const owner = await edit(boris, page);
    write(owner.doc, "Signed in again");
    await receives(editor, "Signed in again");
  });

  it("a password reset ends the person's editors", async () => {
    const smtp = { host: "smtp.example.com", port: 587, security: "starttls", user: "whispmind", password: "s3cret" };
    ok(await boris.put("/api/admin/mail", { provider: "smtp", from: "Whispmind <whispmind@example.com>", smtp }));
    const page = await makePage();
    await share(page, aliceId);
    const owner = await edit(boris, page);
    const other = await edit(alice, page);
    const anybody = new Client(app);
    await anybody.post("/api/auth/forgot", { email: "alice@example.com" });
    await app.mailer.idle();
    const token = /\/reset\/([\w-]+)/.exec(mails.at(-1)!.text)![1]!;
    ok(await anybody.post("/api/auth/reset", { token, password: "a-new-password" }));
    await expectCutOff(other, owner);
  });

  it("an administrator disabling an account, or changing its role, ends its editors and nobody else's", async () => {
    const page = await makePage();
    await share(page, aliceId);
    const owner = await edit(boris, page);
    const other = await edit(alice, page);
    ok(await boris.patch(`/api/admin/users/${aliceId}`, { role: "admin" }));
    await expect.poll(other.stillOpen, SOON).toBe(false);
    // Still signed in: it comes back.
    write(owner.doc, "To the new administrator");
    await receives(other, "To the new administrator");
    expect(owner.stillOpen()).toBe(true);

    const again = await edit(alice, page);
    ok(await boris.patch(`/api/admin/users/${aliceId}`, { disabled: true }));
    await expectCutOff(again, owner);
  });

  it("resetting someone's two-step sign-in closes no editor", async () => {
    const page = await makePage();
    await share(page, aliceId);
    const owner = await edit(boris, page);
    const other = await edit(alice, page);
    ok(await boris.delete(`/api/admin/users/${aliceId}/2fa`));
    await wait(300);
    expect([owner.stillOpen(), other.stillOpen()]).toEqual([true, true]);
  });

  it("SCIM deactivation ends that person's editors, and nobody else's", async () => {
    const scim = await directory();
    const page = await makePage();
    await share(page, aliceId);
    const owner = await edit(boris, page);
    const other = await edit(alice, page);
    ok(await scim("PATCH", `/Users/${aliceId}`, { schemas: [PATCH], Operations: [{ op: "Replace", path: "active", value: "False" }] }));
    await expectCutOff(other, owner);
  });

  it("turning guests off ends the guests' editors and event streams, not the members'", async () => {
    const page = await makePage();
    await share(page, aliceId);
    const { url } = (await boris.post(`/api/pages/${page}/guests`, { email: "guest@example.com", role: "editor" })).json() as { url: string };
    const guest = new Client(app);
    ok(await guest.post(`/api/invitations/${url.split("/invite/")[1]}/accept`, { name: "Guest", email: "guest@example.com", password: "guest-password" }));
    const owner = await edit(boris, page);
    const member = await edit(alice, page);
    const other = await edit(guest, page);
    const memberStream = await listen(alice);
    const guestStream = await listen(guest);

    ok(await boris.put("/api/admin/settings", { allowGuests: false }));
    await receives(member, await expectCutOff(other, owner));
    expect(guestStream.ended()).toBe(true);
    expect(member.stillOpen()).toBe(true);
    expect(memberStream.ended()).toBe(false);
  });

  const expire = (userId: string) => app.db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.userId, userId)).run();

  it("a session that ran out opens no further page", async () => {
    const [page, further] = [await makePage(), await makePage()];
    await share(page, aliceId);
    await share(further, aliceId);
    const owner = await edit(boris, page);
    const device = connect(alice);
    const first = openPage(device, page);
    await expect.poll(first.synced, SOON).toBe(true);
    expire(aliceId);
    const second = openPage(device, further);
    await wait(500);
    expect(second.synced()).toBe(false);
    // Nor does the page open already go on.
    await expect.poll(first.turnedAway, SOON).toBe(true);
    expect([first.synced(), second.synced()]).toEqual([false, false]);
    write(owner.doc, "After the end");
    await wait(300);
    expect(textOf(first.doc)).not.toContain("After the end");
    expect(owner.stillOpen()).toBe(true);
  });

  it("the minute check ends the editors and event streams of a session that ran out", async () => {
    const page = await makePage();
    await share(page, aliceId);
    const owner = await edit(boris, page);
    const other = await edit(alice, page);
    const ownerStream = await listen(boris);
    const otherStream = await listen(alice);
    app.liveSessions.sweep();
    await wait(200);
    expect([owner.stillOpen(), other.stillOpen(), ownerStream.ended(), otherStream.ended()]).toEqual([true, true, false, false]);

    expire(aliceId);
    app.liveSessions.sweep();
    expect(app.liveEvents.connected(aliceId)).toBe(false);
    await expectCutOff(other, owner);
    expect([ownerStream.ended(), otherStream.ended()]).toEqual([false, true]);
  });

  it("a socket being closed hands nothing more to the editor backend", async () => {
    const page = await makePage();
    await share(page, aliceId);
    const owner = await edit(boris, page);
    const other = await edit(alice, page);
    // Closing is a handshake: a client that never answers it stays connected for a while.
    const { close } = other.socket;
    other.socket.close = () => {};
    try {
      ok(await boris.delete(`/api/pages/${page}/shares/${aliceId}`));
      write(other.doc, "Typed after the end");
      write(owner.doc, "Typed by the owner");
      await wait(300);
      expect(other.stillOpen()).toBe(true);
      expect(textOf(owner.doc)).not.toContain("Typed after the end");
      // Nor is it saved.
      const stored = () => (app.db.$client.prepare("SELECT content_text AS text FROM pages WHERE id = ?").get(page) as { text: string }).text;
      await expect.poll(stored, SOON).toBe("Typed by the owner");
    } finally {
      other.socket.close = close;
    }
  });

  it("a personal token opens neither an editor nor the event stream", async () => {
    const space = await boris.personalWorkspace();
    const { token } = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [space], readOnly: false, expiresInDays: 30 })).json() as { token: string };
    const headers = { authorization: `Bearer ${token}` };
    const code = await new Promise((resolve) => new WebSocket(`ws://${base}/collab`, { headers }).on("close", resolve));
    expect(code).toBe(4401);
    const events = await app.inject({ method: "GET", url: "/api/events", headers });
    expect(events.statusCode).toBe(403);
    expect(events.json().error).toBe("token_not_allowed");
  });
});
