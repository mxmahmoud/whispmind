import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { APP_OPENED_HEADER, type SignIns } from "@whispmind/shared";
import { purgeExpiredSessions } from "../src/auth/sessions.js";
import { hashToken } from "../src/auth/tokens.js";
import { auditEvents, pushSubscriptions, sessions, users } from "../src/db/schema.js";
import { ACT_AS_HEADER, INTERNAL_HEADER, INTERNAL_SECRET } from "../src/internal.js";
import { ADMIN, Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/*
 * Where a person is signed in: the list of their own sign-ins, the end of one or of all others, and the notifications of a
 * device, which belong to its sign-in. Only the clock is the tests' own.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const START = Date.parse("2026-03-02T09:00:00Z");
const at = (days: number) => vi.setSystemTime(START + days * DAY);

const PHONE = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
/** The app for Android: its web view, by Android's own words. */
const APP = "Mozilla/5.0 (Linux; Android 16; Pixel 9 Build/BP4A.251205.006; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36";
const LAPTOP = "Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0";
const ALICE = { name: "Alice", email: "alice@example.com", password: "alice-password" };

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let mails: { text: string }[];
/** The devices a notification went to. */
let reached: string[];
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(0);
  mails = [];
  reached = [];
  app = await makeApp(undefined, {}, { mailSender: async (m) => void mails.push(m), pushSender: async (sub) => void reached.push(sub.endpoint.split("/").pop()!) });
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, ALICE);
});
afterEach(async () => {
  await app.close();
  vi.useRealTimers();
});

const ok = (res: { statusCode: number; body: string }) => expect(res.statusCode, res.body).toBe(200);
const signIn = async (userAgent = PHONE, { email, password } = ALICE) => {
  const c = new Client(app);
  ok(await c.post("/api/auth/login", { email, password }, { "user-agent": userAgent }));
  return c;
};
const hashOf = (c: Client) => hashToken(c.cookie.replace(/^whispmind_session=/, ""));
const row = (c: Client) => app.db.select().from(sessions).where(eq(sessions.tokenHash, hashOf(c))).get();
const list = async (c: Client) => {
  const res = await c.get("/api/auth/sessions");
  ok(res);
  return res.json() as SignIns;
};
const own = async (c: Client) => (await list(c)).signIns.find((s) => s.current)!;
const isIn = async (c: Client) => (await c.get("/api/auth/me")).statusCode === 200;
const openApp = (c: Client, userAgent = PHONE) => c.request("GET", "/api/auth/me", undefined, { [APP_OPENED_HEADER]: "1", "user-agent": userAgent });

const endpoint = (name: string) => `https://push.example.com/${name}`;
const notify = async (c: Client, name: string) => ok(await c.post("/api/reminders/push-subscriptions", { endpoint: endpoint(name), keys: { p256dh: "key", auth: "secret" } }));
/** As a device does that turned notifications on before their sign-in was kept. */
const unknown = (name: string) => app.db.update(pushSubscriptions).set({ sessionHash: null }).where(eq(pushSubscriptions.endpoint, endpoint(name))).run();
const here = async (c: Client, name: string) => (await c.post("/api/reminders/push-subscriptions/here", { endpoint: endpoint(name) })).json();
/** The devices that a notification to this person reaches. */
const reaches = async (c: Client) => {
  reached.length = 0;
  await app.notifier.push(await idOf(c), { title: "Water the plants", body: "", url: "/", tag: `t${Math.random()}` });
  return [...reached].sort();
};
const ids = new Map<Client, string>();
const idOf = async (c: Client) => ids.get(c) ?? (ids.set(c, await c.id()), ids.get(c)!);

describe("the list of one's own sign-ins", () => {
  it("names each device, since when and when it last opened the app, this one first", async () => {
    const phone = await signIn();
    at(1);
    const laptop = await signIn(LAPTOP);
    at(3);
    ok(await openApp(phone));
    const { signIns, onlyNotified } = await list(laptop);
    expect(onlyNotified).toBe(0);
    expect(signIns).toEqual([
      { id: expect.any(String), device: { app: false, browser: "Firefox", system: "Linux" }, createdAt: "2026-03-03T09:00:00.000Z", lastOpenedAt: "2026-03-03T09:00:00.000Z", current: true },
      { id: expect.any(String), device: { app: false, browser: "Chrome", system: "Android" }, createdAt: "2026-03-02T09:00:00.000Z", lastOpenedAt: "2026-03-05T09:00:00.000Z", current: false },
      { id: expect.any(String), device: null, createdAt: "2026-03-02T09:00:00.000Z", lastOpenedAt: "2026-03-02T09:00:00.000Z", current: false },
    ]);
    // The same ids whoever of them asks.
    expect((await list(phone)).signIns.map((s) => s.id).sort()).toEqual(signIns.map((s) => s.id).sort());
  });

  // What the app asks about every quarter of an hour, with nobody there (apps/desktop/android/NoticeKeeper.kt).
  it("takes the background question of the Android app for no opening, and that doesn't prolong the sign-in", async () => {
    const phone = await signIn(APP);
    expect((await own(phone)).device).toEqual({ app: true, browser: null, system: "Android" });
    const before = row(phone)!;
    at(25);
    for (const headers of [{}, { [APP_OPENED_HEADER]: "1" }] as Record<string, string>[]) {
      const res = await phone.request("GET", "/api/reminders/device", undefined, { "user-agent": "Dalvik/2.1.0 (Linux; U; Android 16; Pixel 9)", ...headers });
      ok(res);
      expect(res.cookies).toEqual([]);
    }
    expect(row(phone)).toEqual(before);
    // The page in the app does both.
    ok(await openApp(phone, APP));
    expect(row(phone)!.lastOpenedAt).toEqual(new Date(START + 25 * DAY));
    expect(row(phone)!.expiresAt).toEqual(new Date(START + 55 * DAY));
  });

  // By that answer the app drops the reminders it keeps.
  it("answers that question with nobody there as soon as the phone is signed out from another device", async () => {
    const phone = await signIn(APP);
    const laptop = await signIn(LAPTOP);
    ok(await phone.get("/api/reminders/device"));
    const id = (await own(phone)).id;
    ok(await laptop.request("DELETE", `/api/auth/sessions/${id}`));
    const res = await phone.get("/api/reminders/device");
    expect(res.statusCode).toBe(401);
    expect(res.json().error).toBe("unauthorized");
  });

  it("gives away no token, no hash of one, no address of the network and nothing of anybody else", async () => {
    const phone = await signIn();
    const said = (await boris.get("/api/auth/sessions")).body + (await phone.get("/api/auth/sessions")).body;
    for (const c of [boris, alice, phone]) {
      expect(said).not.toContain(hashOf(c));
      expect(said).not.toContain(c.cookie.split("=")[1]);
    }
    expect(said).not.toContain("127.0.0.1");
    // Not for an administrator either.
    expect((await list(boris)).signIns).toHaveLength(1);
    expect((await list(alice)).signIns).toHaveLength(2);
  });

  it("leaves out one that has run out", async () => {
    await signIn();
    at(29);
    const laptop = await signIn(LAPTOP);
    at(31);
    expect((await list(laptop)).signIns).toHaveLength(1);
  });

  it("writes down an opening once an hour at most, and none that the app makes by itself", async () => {
    const phone = await signIn();
    const opened = () => row(phone)!.lastOpenedAt!.getTime() - START;
    at(0.5 / 24);
    ok(await openApp(phone));
    expect(opened()).toBe(0);
    at(2 / 24);
    ok(await phone.get("/api/auth/me"));
    expect(opened()).toBe(0);
    ok(await openApp(phone));
    expect(opened()).toBe(2 * HOUR);
  });

  it("learns the device of a sign-in from before when it opens the app, and keeps the one it knows", async () => {
    app.db.update(sessions).set({ device: null, lastOpenedAt: null }).where(eq(sessions.tokenHash, hashOf(alice))).run();
    expect(await own(alice)).toMatchObject({ device: null, lastOpenedAt: null });
    ok(await openApp(alice));
    expect(await own(alice)).toMatchObject({ device: { browser: "Chrome", system: "Android" }, lastOpenedAt: "2026-03-02T09:00:00.000Z" });
    at(1);
    ok(await openApp(alice, LAPTOP));
    expect((await own(alice)).device).toMatchObject({ browser: "Chrome", system: "Android" });
  });

  it("is only for the app: not with an API token, nor for a plugin, nor for a stranger", async () => {
    const phone = await signIn();
    const { id } = await own(phone);
    const workspaceIds = [await alice.personalWorkspace()];
    const { token } = (await alice.post("/api/tokens", { name: "Script", workspaceIds, readOnly: false, expiresInDays: null })).json();
    const plugin = { [INTERNAL_HEADER]: INTERNAL_SECRET, [ACT_AS_HEADER]: await alice.id() };
    for (const [headers, status] of [
      [{ authorization: `Bearer ${token}` }, 403],
      [plugin, 403],
      [{ cookie: "" }, 401],
    ] as const) {
      for (const [method, url] of [["GET", ""], ["DELETE", ""], ["DELETE", `/${id}`]] as const)
        expect((await alice.request(method, `/api/auth/sessions${url}`, undefined, headers)).statusCode, `${method} ${url}`).toBe(status);
    }
    expect([await isIn(phone), await isIn(alice)]).toEqual([true, true]);
  });
});

describe("signing out another device", () => {
  it("ends that sign-in at once and no other", async () => {
    const [phone, laptop] = [await signIn(), await signIn(LAPTOP)];
    ok(await laptop.delete(`/api/auth/sessions/${(await own(phone)).id}`));
    expect([await isIn(phone), await isIn(laptop), await isIn(alice)]).toEqual([false, true, true]);
    // It is gone: asked again, the answer says so.
    expect((await laptop.delete(`/api/auth/sessions/${"0".repeat(32)}`)).statusCode).toBe(404);
  });

  it("never reaches somebody else's sign-in, also not an administrator's hand", async () => {
    const phone = await signIn();
    const { id } = await own(phone);
    expect((await boris.delete(`/api/auth/sessions/${id}`)).statusCode).toBe(404);
    // Nor does the hash of a token, or the token, name one.
    for (const other of [hashOf(phone), phone.cookie.split("=")[1]!]) expect((await alice.delete(`/api/auth/sessions/${other}`)).statusCode).toBe(404);
    expect(await isIn(phone)).toBe(true);
    ok(await boris.delete("/api/auth/sessions"));
    expect(await isIn(phone)).toBe(true);
  });

  it("signs this device out when it is this one, cookie and all", async () => {
    const phone = await signIn();
    ok(await phone.delete(`/api/auth/sessions/${(await own(phone)).id}`));
    expect(phone.cookie).toBe("");
    expect(await isIn(alice)).toBe(true);
  });

  it("everywhere else: this one stays", async () => {
    const [phone, laptop] = [await signIn(), await signIn(LAPTOP)];
    ok(await laptop.delete("/api/auth/sessions"));
    expect([await isIn(phone), await isIn(laptop), await isIn(alice)]).toEqual([false, true, false]);
    expect((await list(laptop)).signIns).toHaveLength(1);
  });

  it("is written in the activity log, without the device, and only when something ended", async () => {
    const [phone, laptop] = [await signIn(), await signIn(LAPTOP)];
    const { id } = await own(phone);
    app.db.delete(auditEvents).run();
    ok(await laptop.delete(`/api/auth/sessions/${id}`));
    ok(await laptop.delete("/api/auth/sessions"));
    ok(await laptop.delete("/api/auth/sessions"));
    const events = (await boris.get("/api/admin/audit?category=auth")).json().events;
    expect(events.map((e: { action: string; actor: { name: string }; details: unknown }) => [e.action, e.actor.name, e.details])).toEqual([
      ["auth.logout_others", "Alice", null],
      ["auth.logout_other", "Alice", null],
    ]);
  });
});

describe("the notifications of a device", () => {
  /** Alice on three devices, each with notifications. */
  const three = async () => {
    const [phone, laptop] = [await signIn(), await signIn(LAPTOP)];
    await notify(alice, "desk");
    await notify(phone, "phone");
    await notify(laptop, "laptop");
    await idOf(alice);
    expect(await reaches(alice)).toEqual(["desk", "laptop", "phone"]);
    return { phone, laptop };
  };

  it("end when it is signed out from another one, and when it signs out itself", async () => {
    const { phone, laptop } = await three();
    ok(await alice.delete(`/api/auth/sessions/${(await own(phone)).id}`));
    expect(await reaches(alice)).toEqual(["desk", "laptop"]);
    ok(await laptop.post("/api/auth/logout"));
    expect(await reaches(alice)).toEqual(["desk"]);
  });

  it("end everywhere else, also where nobody knows the sign-in", async () => {
    const { laptop } = await three();
    unknown("phone");
    expect((await list(laptop)).onlyNotified).toBe(1);
    ok(await laptop.delete("/api/auth/sessions"));
    expect(await reaches(alice)).toEqual(["laptop"]);
    expect((await list(laptop)).onlyNotified).toBe(0);
  });

  it("end with a new password, but for the device it was chosen on, which goes on under its new sign-in", async () => {
    const { phone } = await three();
    await notify(boris, "boris");
    unknown("desk");
    ok(await phone.patch("/api/auth/me", { currentPassword: ALICE.password, newPassword: "a-brand-new-password" }));
    expect(await reaches(alice)).toEqual(["phone"]);
    ok(await phone.post("/api/auth/logout"));
    expect(await reaches(alice)).toEqual([]);
    expect(await reaches(boris)).toEqual(["boris"]);
  });

  it("end with a password reset", async () => {
    await three();
    await boris.put("/api/admin/mail", {
      provider: "smtp",
      from: "Whispmind <whispmind@example.com>",
      smtp: { host: "smtp.example.com", port: 587, security: "starttls", user: "whispmind", password: "s3cret" },
    });
    ok(await new Client(app).post("/api/auth/forgot", { email: ALICE.email }));
    const token = await vi.waitFor(() => /\/reset\/([\w-]+)/.exec(mails[0]!.text)![1]!);
    ok(await new Client(app).post("/api/auth/reset", { token, password: "a-brand-new-password" }));
    expect(await reaches(alice)).toEqual([]);
  });

  it("end when the account is disabled, and don't come back when it is enabled", async () => {
    await three();
    const url = `/api/admin/users/${await idOf(alice)}`;
    ok(await boris.patch(url, { disabled: true }));
    ok(await boris.patch(url, { disabled: false }));
    expect(await reaches(alice)).toEqual([]);
  });

  it("rest for guests while guests are turned off, as their sign-ins do", async () => {
    await three();
    await notify(boris, "boris");
    app.db.update(users).set({ role: "guest" }).where(eq(users.id, await idOf(alice))).run();
    ok(await boris.put("/api/admin/settings", { allowGuests: false }));
    expect(await reaches(alice)).toEqual([]);
    expect(await reaches(boris)).toEqual(["boris"]);
    ok(await boris.put("/api/admin/settings", { allowGuests: true }));
    expect(await reaches(alice)).toEqual(["desk", "laptop", "phone"]);
  });

  it("go on when the sign-in merely runs out, until everywhere else is signed out", async () => {
    await three();
    at(31);
    purgeExpiredSessions(app.db);
    expect(await reaches(alice)).toEqual(["desk", "laptop", "phone"]);
    const again = await signIn();
    // The phone says which one it is, and belongs to its new sign-in.
    expect(await here(again, "phone")).toEqual({ on: true, user: await idOf(alice) });
    expect((await list(again)).onlyNotified).toBe(2);
    ok(await again.delete("/api/auth/sessions"));
    expect(await reaches(alice)).toEqual(["phone"]);
  });

  it("count as unknown as soon as the sign-in has run out, before it is cleared away", async () => {
    await three();
    at(31);
    expect(await list(await signIn())).toMatchObject({ signIns: [{ current: true }], onlyNotified: 3 });
  });

  it("belong to the sign-in that the device opens the app with", async () => {
    const { phone } = await three();
    unknown("phone");
    await here(phone, "phone");
    // Signed in anew without a sign-out.
    const again = await signIn();
    await here(again, "phone");
    ok(await alice.delete(`/api/auth/sessions/${(await own(phone)).id}`));
    expect(await reaches(alice)).toContain("phone");
    ok(await alice.delete(`/api/auth/sessions/${(await own(again)).id}`));
    expect(await reaches(alice)).not.toContain("phone");
    // A device that was signed out hears that it gets none any more, and so does anybody else about it.
    expect(await here(alice, "phone")).toMatchObject({ on: false });
    expect(await here(boris, "desk")).toEqual({ on: false, user: await boris.id() });
    expect(await reaches(alice)).toEqual(["desk", "laptop"]);
  });

  it("end for all that nobody knows the sign-in of, when a sign-in ends that hasn't opened the app since it is kept", async () => {
    const { phone, laptop } = await three();
    app.db.update(sessions).set({ device: null, lastOpenedAt: null }).where(eq(sessions.tokenHash, hashOf(phone))).run();
    unknown("phone");
    const id = (await own(phone)).id;
    // Another one's end leaves it alone.
    ok(await alice.delete(`/api/auth/sessions/${(await own(laptop)).id}`));
    expect(await reaches(alice)).toEqual(["desk", "phone"]);
    ok(await alice.delete(`/api/auth/sessions/${id}`));
    expect(await reaches(alice)).toEqual(["desk"]);
  });

  it("don't reach a device that is signed out while an earlier one is being told", async () => {
    await three();
    await idOf(alice);
    await app.close();
    // As before, with a push service that takes its time.
    let release!: () => void;
    const slow = new Promise<void>((resolve) => (release = resolve));
    app = await makeApp(undefined, {}, { pushSender: async (sub) => (reached.push(sub.endpoint.split("/").pop()!), slow) });
    boris = await setupAdmin(app);
    const other = await signIn(LAPTOP, ADMIN);
    await notify(boris, "a");
    await notify(other, "b");
    reached.length = 0;
    const telling = app.notifier.push(await boris.id(), { title: "Water the plants", body: "", url: "/", tag: "t" });
    await vi.waitFor(() => expect(reached).toHaveLength(1));
    const [first] = reached;
    const [stays, goes] = first === "a" ? [boris, other] : [other, boris];
    ok(await stays.delete(`/api/auth/sessions/${(await own(goes)).id}`));
    release();
    await telling;
    expect(reached).toEqual([first]);
  });
});
