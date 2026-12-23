import http from "node:http";
import net from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import WebSocket from "ws";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { createSession, findSessionUser } from "../src/auth/sessions.js";
import { pages, workspaces } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/*
 * What is open ends with the access or the sign-in it was opened with (live-endings.test.ts), also when the client that asked
 * for the change is gone before its answer: a phone that loses its network, a tab closed at once. The change is made all the
 * same. The connections here are real ones, as a request injected into the server has none that could break.
 */

let app: FastifyInstance;
let port: number;
let boris: Client;
let alice: Client;
let aliceId: string;
const cleanUp: (() => void)[] = [];
const warnings: string[] = [];
const noteWarning = (warning: Error) => void warnings.push(warning.name);

beforeEach(async () => {
  app = await makeApp();
  await app.listen({ port: 0, host: "127.0.0.1" });
  port = (app.server.address() as net.AddressInfo).port;
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  aliceId = await alice.id();
  warnings.length = 0;
  process.on("warning", noteWarning);
});
afterEach(async () => {
  process.off("warning", noteWarning);
  for (const fn of cleanUp.splice(0)) fn();
  vi.restoreAllMocks();
  await app.close();
});

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** How long after its change something may still be open: long before the check of every minute could close it (live-sessions.ts). */
const SOON = { timeout: 5000, interval: 20 };
/** For what the test itself waits for, on a busy computer too. */
const LONG = { timeout: 20_000, interval: 20 };
/** When the connection breaks, in milliseconds after the request was sent: before it is read, during its work, after it. */
const DELAYS = [0, 2, 8, 30];
const TRIES = 3;

/** A page open in an editor of this sign-in; tells whether the server still has its connection open. */
async function edit(cookie: string, pageId: string) {
  class CookieWebSocket extends WebSocket {
    constructor(url: string, protocols?: string | string[]) {
      super(url, protocols, { headers: { cookie } });
      this.on("error", () => {});
    }
  }
  const before = new Set(app.collab.sockets.keys());
  const line = new HocuspocusProviderWebsocket({ url: `ws://127.0.0.1:${port}/collab`, WebSocketPolyfill: CookieWebSocket });
  const doc = new Y.Doc();
  const provider = new HocuspocusProvider({ websocketProvider: line, name: pageId, document: doc, token: "session" });
  provider.attach();
  cleanUp.push(() => {
    provider.destroy();
    line.destroy();
  });
  await expect.poll(() => provider.isSynced, LONG).toBe(true);
  const socket = [...app.collab.sockets.keys()].find((s) => !before.has(s))!;
  return { doc, stillOpen: () => app.collab.sockets.has(socket) };
}

/** The stream of live updates of this sign-in; tells whether the server ended it. */
async function listen(cookie: string) {
  let ended = false;
  let got = "";
  const req = http.get({ host: "127.0.0.1", port, path: "/api/events", headers: { cookie }, agent: false }, (res) => {
    res.on("data", (chunk) => (got += chunk));
    res.on("end", () => (ended = true));
    res.on("error", () => {});
  });
  req.on("error", () => {});
  cleanUp.push(() => req.destroy());
  await expect.poll(() => got, LONG).toContain("retry");
  return { ended: () => ended };
}

let clients = 0;
const request = (method: string, url: string, cookie: string, body?: object) => {
  const json = body ? JSON.stringify(body) : "";
  // As a proxy tells it, each from another address: a password can be changed ten times a minute from one.
  const from = `192.0.2.${++clients}`;
  const headers = { host: `127.0.0.1:${port}`, "x-forwarded-for": from, cookie, ...(body ? { "content-type": "application/json", "content-length": String(Buffer.byteLength(json)) } : {}) };
  return `${method} ${url} HTTP/1.1\r\n${Object.entries(headers).map(([name, value]) => `${name}: ${value}\r\n`).join("")}\r\n${json}`;
};

/** Sends these requests over a connection of its own and breaks it off `delay` milliseconds later. Nothing reads an answer. */
function sendAndBreakOff(requests: string, delay: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, "127.0.0.1", () => socket.write(requests, () => setTimeout(() => socket.destroy(), delay)));
    socket.on("error", reject);
    socket.on("close", () => resolve());
  });
}

/** Sends a request over a connection that stays, and returns the answer. */
function sendOver(agent: http.Agent, method: string, path: string, cookie: string, body?: object): Promise<{ status: number; reused: boolean }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, method, path, agent, headers: { cookie, ...(body ? { "content-type": "application/json" } : {}) } }, (res) => {
      res.resume().on("end", () => resolve({ status: res.statusCode!, reused: req.reusedSocket }));
    });
    req.on("error", reject);
    req.end(body ? JSON.stringify(body) : undefined);
  });
}

const signIn = (userId: string) => `whispmind_session=${createSession(app.db, userId).token}`;
const signedIn = (cookie: string) => findSessionUser(app.db, cookie.split("=")[1]!) !== null;

describe("a new password whose answer reaches nobody", { timeout: 120_000 }, () => {
  /** Alice's other device, with a page and the live updates open. */
  async function otherDevice() {
    const page = await boris.createPage(await boris.personalWorkspace(), "Ideas");
    expect((await boris.put(`/api/pages/${page}/shares`, { userId: aliceId, role: "editor" })).statusCode).toBe(200);
    const cookie = signIn(aliceId);
    return { cookie, editor: await edit(cookie, page), stream: await listen(cookie) };
  }

  it("ends what is open on the other devices, once, and not before the change is made", async () => {
    const end = app.liveSessions.endUser;
    const endUser = vi.spyOn(app.liveSessions, "endUser");
    let password = "alice-password";
    for (const delay of DELAYS)
      for (let i = 0; i < TRIES; i++) {
        const where = `broken off after ${delay} ms, try ${i + 1}`;
        const { cookie, editor, stream } = await otherDevice();
        endUser.mockClear();
        const signedInThen: boolean[] = [];
        endUser.mockImplementation((userId) => {
          signedInThen.push(signedIn(cookie));
          end(userId);
        });
        const next = `password-${delay}-${i}`;
        await sendAndBreakOff(request("PATCH", "/api/auth/me", signIn(aliceId), { currentPassword: password, newPassword: next }), delay);
        password = next;
        await expect.poll(() => signedIn(cookie), { ...LONG, message: where }).toBe(false);
        await expect.poll(() => [editor.stillOpen(), stream.ended()], { ...SOON, message: where }).toEqual([false, true]);
        await wait(100);
        expect(signedInThen, where).toEqual([false]);
      }
  });

  it("leaves everything open when the password isn't changed", async () => {
    const endUser = vi.spyOn(app.liveSessions, "endUser");
    const { cookie, editor, stream } = await otherDevice();
    for (const delay of DELAYS)
      await sendAndBreakOff(request("PATCH", "/api/auth/me", signIn(aliceId), { currentPassword: "another-password", newPassword: "new-password" }), delay);
    await wait(1000);
    expect([signedIn(cookie), editor.stillOpen(), stream.ended()]).toEqual([true, true, false]);
    expect(endUser).not.toHaveBeenCalled();
  });
});

describe("pages that go while the answer reaches nobody", { timeout: 240_000 }, () => {
  const spaceOf = (space: string) => app.db.select().from(workspaces).where(eq(workspaces.id, space)).get();
  const pageOf = (page: string) => app.db.select().from(pages).where(eq(pages.id, page)).get();
  const kinds: [string, (page: string, space: string) => [method: string, url: string], (page: string, space: string) => boolean][] = [
    ["a page put in the trash", (page) => ["DELETE", `/api/pages/${page}`], (page) => !!pageOf(page)?.deletedAt],
    ["a page deleted for good", (page) => ["DELETE", `/api/pages/${page}/permanent`], (page) => !pageOf(page)],
    ["a space emptied", (_, space) => ["DELETE", `/api/workspaces/${space}/content`], (page) => !pageOf(page)],
    ["a space deleted", (_, space) => ["DELETE", `/api/workspaces/${space}`], (_, space) => !spaceOf(space)],
  ];

  async function sharedPage(kind: string) {
    const space = (await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    const page = await boris.createPage(space, "Ideas");
    // Enough pages that the space is emptied in several steps, and the connection can break between two.
    if (kind.startsWith("a space"))
      app.db
        .insert(pages)
        .values(Array.from({ length: 1200 }, (_, i) => ({ id: `${page}-${i}`, workspaceId: space, title: "More", position: i })))
        .run();
    expect((await boris.put(`/api/pages/${page}/shares`, { userId: aliceId, role: "editor" })).statusCode).toBe(200);
    const editor = await edit(alice.cookie, page);
    // Only a page in the trash can be deleted for good, and putting it there closes its editors: here it is there already.
    if (kind === "a page deleted for good") app.db.update(pages).set({ deletedAt: new Date() }).where(eq(pages.id, page)).run();
    return { space, page, editor };
  }

  it.each(kinds)("%s closes the editors of others, once", async (kind, ask, gone) => {
    const close = vi.spyOn(app.collab, "revalidateAll");
    for (const delay of DELAYS)
      for (let i = 0; i < TRIES; i++) {
        const where = `broken off after ${delay} ms, try ${i + 1}`;
        const { space, page, editor } = await sharedPage(kind);
        close.mockClear();
        await sendAndBreakOff(request(...ask(page, space), boris.cookie), delay);
        await expect.poll(() => gone(page, space), { ...LONG, message: where }).toBe(true);
        await expect.poll(editor.stillOpen, { ...SOON, message: where }).toBe(false);
        await wait(100);
        expect(close, where).toHaveBeenCalledTimes(1);
      }
  });

  it("does so for each of several requests sent at once", async () => {
    const [one, two] = [await sharedPage("a page"), await sharedPage("a page")];
    const close = vi.spyOn(app.collab, "revalidateAll");
    // Their answers wait for the one to the request in front, which never goes out: the hash of a password takes a while.
    const slow = request("PATCH", "/api/auth/me", signIn(aliceId), { currentPassword: "another-password", newPassword: "new-password" });
    await sendAndBreakOff([slow, ...[one, two].map(({ page }) => request("DELETE", `/api/pages/${page}`, boris.cookie))].join(""), 5);
    for (const { page, editor } of [one, two]) {
      await expect.poll(() => !!pageOf(page)?.deletedAt, LONG).toBe(true);
      await expect.poll(editor.stillOpen, SOON).toBe(false);
    }
    await wait(500);
    expect(close).toHaveBeenCalledTimes(2);
  });

  it("does so once for each request of a connection that stays", async () => {
    const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
    cleanUp.push(() => agent.destroy());
    const space = (await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    const ids: string[] = [];
    for (let i = 0; i < 15; i++) ids.push(await boris.createPage(space, `Page ${i}`));
    const close = vi.spyOn(app.collab, "revalidateAll");
    for (const [i, id] of ids.entries()) {
      expect(await sendOver(agent, "DELETE", `/api/pages/${id}`, boris.cookie)).toEqual({ status: 200, reused: i > 0 });
      await expect.poll(() => close.mock.calls.length, SOON).toBe(i + 1);
    }
    // Nor again when the connection closes in the end; and nothing was left behind on it meanwhile, which Node would warn of.
    agent.destroy();
    await wait(300);
    expect(close).toHaveBeenCalledTimes(ids.length);
    expect(warnings).toEqual([]);
  });
});
