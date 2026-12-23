import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import type { ServerResponse } from "node:http";
import { hashToken } from "../src/auth/tokens.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let eve: Client;
let space: string;

/** A fake open tab: keeps what it is sent. */
function tab(userId: string) {
  const got: unknown[] = [];
  const res = { write: (chunk: string) => void got.push(JSON.parse(chunk.replace(/^data: /, ""))), end() {} } as unknown as ServerResponse;
  app.liveEvents.connect(userId, res);
  return got;
}

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  eve = await inviteUser(app, boris, { name: "Eve", email: "eve@example.com", password: "eve-password" });
  space = (await boris.post("/api/workspaces", { name: "Famille" })).json().workspace.id;
  await boris.put(`/api/workspaces/${space}/members`, { userId: await alice.id(), role: "editor" });
  app.liveEvents.flush();
});
afterEach(() => app.close());

describe("live events", () => {
  it("tells the members of a space when its page tree changes, and no one else", async () => {
    const aliceTab = tab(await alice.id());
    const eveTab = tab(await eve.id());
    const page = await boris.createPage(space, "Vacances");
    app.liveEvents.flush();
    expect(aliceTab).toEqual([{ type: "pages", workspaceId: space }]);
    expect(eveTab).toEqual([]);

    // A rename, a move to the trash.
    await boris.patch(`/api/pages/${page}`, { title: "Vacances 2027" });
    await boris.delete(`/api/pages/${page}`);
    app.liveEvents.flush();
    expect(aliceTab).toHaveLength(2);
  });

  it("doesn't speak of database rows, and tells people of new access", async () => {
    const eveId = await eve.id();
    const eveTab = tab(eveId);
    const db = (await boris.post("/api/databases", { workspaceId: space, parentId: null, title: "Tâches" })).json().database.id;
    await boris.put(`/api/pages/${db}/shares`, { userId: eveId, role: "viewer" });
    app.liveEvents.flush();
    expect(eveTab).toContainEqual({ type: "access" });
    eveTab.length = 0;
    expect((await boris.post(`/api/databases/${db}/rows`, {})).statusCode).toBe(200);
    app.liveEvents.flush();
    expect(eveTab).toEqual([]);
  });

  it("tells one person's tabs of their AI runs, and knows whether a tab is open", async () => {
    const aliceId = await alice.id();
    expect(app.liveEvents.connected(aliceId)).toBe(false);
    const aliceTab = tab(aliceId);
    const eveTab = tab(await eve.id());
    expect(app.liveEvents.connected(aliceId)).toBe(true);
    expect(app.liveEvents.connected(await boris.id())).toBe(false);
    app.liveEvents.notify(aliceId, { type: "ai_run", runId: "run-1" });
    expect(aliceTab).toEqual([{ type: "ai_run", runId: "run-1" }]);
    expect(eveTab).toEqual([]);
    // Nobody to tell: nothing happens.
    app.liveEvents.notify(await boris.id(), { type: "ai_run", runId: "run-2" });
  });

  it("streams the events to the signed-in person", async () => {
    await app.listen({ port: 0, host: "127.0.0.1" });
    const { port } = app.server.address() as { port: number };
    const res = await fetch(`http://127.0.0.1:${port}/api/events`, { headers: { cookie: alice.cookie } });
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    const reader = res.body!.getReader();
    await reader.read();
    await boris.createPage(space, "Courses");
    app.liveEvents.flush();
    const { value } = await reader.read();
    expect(new TextDecoder().decode(value)).toContain(`"workspaceId":"${space}"`);
    await reader.cancel();
    expect((await fetch(`http://127.0.0.1:${port}/api/events`)).status).toBe(401);
  });

  /** The real stream of a device, read up to its opening: `next` is what comes then, null once the server ended it. */
  async function stream(c: Client) {
    if (!app.server.listening) await app.listen({ port: 0, host: "127.0.0.1" });
    const { port } = app.server.address() as { port: number };
    const reader = (await fetch(`http://127.0.0.1:${port}/api/events`, { headers: { cookie: c.cookie } })).body!.getReader();
    await reader.read();
    return {
      next: async () => {
        const { done, value } = await reader.read();
        return done ? null : new TextDecoder().decode(value);
      },
    };
  }

  it("ends at sign-out, and the person no longer counts as present", async () => {
    const aliceId = await alice.id();
    const hers = await stream(alice);
    const his = await stream(boris);
    expect(app.liveEvents.connected(aliceId)).toBe(true);
    await alice.post("/api/auth/logout");
    expect(app.liveEvents.connected(aliceId)).toBe(false);
    expect(await hers.next()).toBeNull();

    // An account an administrator disables: at once too. The administrator's own stream goes on.
    const eveId = await eve.id();
    const eves = await stream(eve);
    await boris.patch(`/api/admin/users/${eveId}`, { disabled: true });
    expect(app.liveEvents.connected(eveId)).toBe(false);
    expect(await eves.next()).toBeNull();
    app.liveEvents.notify(await boris.id(), { type: "access" });
    expect(await his.next()).toContain('"access"');
  });

  it("ends on the person's other devices when they change their password", async () => {
    const aliceId = await alice.id();
    const phone = new Client(app);
    await phone.post("/api/auth/login", { email: "alice@example.com", password: "alice-password" });
    const there = await stream(phone);
    expect((await alice.patch("/api/auth/me", { currentPassword: "alice-password", newPassword: "a-new-password" })).statusCode).toBe(200);
    expect(await there.next()).toBeNull();
    // The device that changed it opens its stream again with its new session.
    const here = await stream(alice);
    app.liveEvents.notify(aliceId, { type: "access" });
    expect(await here.next()).toContain('"access"');
  });

  it("doesn't forget a stream opened again when the ended one closes", async () => {
    const aliceId = await alice.id();
    const sent: string[] = [];
    const fake = (name: string) => ({ write: () => void sent.push(name), end: () => void sent.push(`${name} ended`) }) as unknown as ServerResponse;
    const disconnect = app.liveEvents.connect(aliceId, fake("first"), { session: "one", onEnd: () => void sent.push("first told") });
    app.liveEvents.endUser(aliceId);
    expect(app.liveEvents.connected(aliceId)).toBe(false);
    app.liveEvents.connect(aliceId, fake("second"), { session: "two" });
    disconnect();
    expect(app.liveEvents.connected(aliceId)).toBe(true);
    app.liveEvents.notify(aliceId, { type: "access" });
    expect(sent).toEqual(["first told", "first ended", "second"]);
    expect(app.liveEvents.sessions()).toEqual(new Set(["two"]));
  });

  it("ends when the person deletes their account", async () => {
    const aliceId = await alice.id();
    const hers = await stream(alice);
    expect((await alice.request("DELETE", "/api/auth/me", { password: "alice-password" })).statusCode).toBe(200);
    expect(app.liveEvents.connected(aliceId)).toBe(false);
    expect(await hers.next()).toBeNull();
  });

  it("ends within a minute once the session ran out", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const other = await makeApp();
    try {
      const admin = await setupAdmin(other);
      const adminId = await admin.id();
      const session = hashToken(admin.cookie.split("=")[1]!);
      other.liveEvents.connect(adminId, { write() {}, end() {} } as unknown as ServerResponse, { session });
      vi.advanceTimersByTime(60_000);
      expect(other.liveEvents.connected(adminId)).toBe(true);
      other.db.$client.prepare("UPDATE sessions SET expires_at = ?").run(Date.now() - 1000);
      vi.advanceTimersByTime(60_000);
      expect(other.liveEvents.connected(adminId)).toBe(false);
    } finally {
      await other.close();
      vi.useRealTimers();
    }
  });
});
