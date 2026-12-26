import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { APP_OPENED_HEADER } from "@whispmind/shared";
import { createSession, prolongSession, purgeExpiredSessions } from "../src/auth/sessions.js";
import { hashToken, newToken } from "../src/auth/tokens.js";
import { currentStep, totpCode } from "../src/auth/totp.js";
import { sessions, users } from "../src/db/schema.js";
import { ACT_AS_HEADER, INTERNAL_HEADER, INTERNAL_SECRET } from "../src/internal.js";
import { ADMIN, Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { startFakeOidc } from "./oidc-fake.js";

/*
 * How long a sign-in lasts: 30 days, and 30 more each time its person opens the app with less than three weeks left, up
 * to a year. Only the clock is the tests' own.
 */

const DAY = 24 * 60 * 60 * 1000;
const START = Date.parse("2026-03-02T09:00:00Z");
const at = (days: number) => vi.setSystemTime(START + days * DAY);

let app: FastifyInstance;
let boris: Client;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(0);
  app = await makeApp();
  boris = await setupAdmin(app);
});
afterEach(async () => {
  await app.close();
  vi.useRealTimers();
});

const tokenOf = (c: Client) => c.cookie.replace(/^whispmind_session=/, "");
const row = (c: Client) => app.db.select().from(sessions).where(eq(sessions.tokenHash, hashToken(tokenOf(c)))).get();
/** The day on which the sign-in ends, counted from the start; undefined when there is none. */
const endsOn = (c: Client) => {
  const found = row(c);
  return found && (found.expiresAt.getTime() - START) / DAY;
};
/** What the app asks as a page is loaded. */
const openApp = (c: Client, headers: Record<string, string> = {}) => c.request("GET", "/api/auth/me", undefined, { [APP_OPENED_HEADER]: "1", ...headers });
const cookieIn = (res: Awaited<ReturnType<typeof openApp>>) => res.cookies.find((k) => k.name === "whispmind_session");
const signIn = async (email = ADMIN.email, password = ADMIN.password) => {
  const c = new Client(app);
  expect((await c.post("/api/auth/login", { email, password })).statusCode).toBe(200);
  return c;
};
const invite = () => inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });

describe("opening the app", () => {
  it("prolongs the sign-in once less than three weeks are left, and its cookie, which stays the same one", async () => {
    const made = await new Client(app).post("/api/auth/login", { email: ADMIN.email, password: ADMIN.password });
    const c = await signIn();
    const token = tokenOf(c);
    at(9);
    expect(cookieIn(await openApp(c))).toBeUndefined();
    expect(endsOn(c)).toBe(30);

    at(9.5);
    const res = await openApp(c);
    expect(res.json().user.email).toBe(ADMIN.email);
    expect(endsOn(c)).toBe(39.5);
    const cookie = cookieIn(res)!;
    expect(cookie.value).toBe(token);
    expect(cookie.expires!.getTime()).toBe(START + 39.5 * DAY);
    const { value: _v, expires: _e, ...flags } = cookie;
    const { value: _w, expires: _f, ...before } = cookieIn(made)!;
    expect(flags).toEqual(before);
    expect(flags).toMatchObject({ path: "/", httpOnly: true, sameSite: "Lax" });

    // Not again for the next nine days.
    at(18);
    expect(cookieIn(await openApp(c))).toBeUndefined();
    expect(endsOn(c)).toBe(39.5);
    // Past the 30 days the sign-in had at first.
    at(35);
    expect((await openApp(c)).statusCode).toBe(200);
    expect(endsOn(c)).toBe(65);
  });

  it("keeps the cookie Secure behind HTTPS", async () => {
    const secure = await makeApp(undefined, { APP_URL: "https://notes.example.com" });
    const c = await setupAdmin(secure);
    at(10);
    expect(cookieIn(await openApp(c))).toMatchObject({ secure: true, httpOnly: true });
    await secure.close();
  });

  it("goes on for a year from the sign-in and no longer", async () => {
    const c = await signIn();
    let day = 0;
    for (; day < 365; day += 5) {
      at(day);
      expect((await openApp(c)).statusCode, `day ${day}`).toBe(200);
      expect(endsOn(c)).toBeLessThanOrEqual(365);
    }
    expect(endsOn(c)).toBe(365);
    // At its limit nothing is written or sent any more.
    at(364);
    expect(cookieIn(await openApp(c))).toBeUndefined();
    at(365);
    expect((await openApp(c)).statusCode).toBe(401);
    // Signing in anew starts another year.
    const again = await signIn();
    expect(endsOn(again)).toBe(395);
  });

  it.each([
    ["an invitation", async () => invite()],
    [
      "a code",
      async () => {
        const { secret } = (await boris.post("/api/auth/2fa/setup", { password: ADMIN.password })).json();
        await boris.post("/api/auth/2fa/enable", { code: totpCode(secret, currentStep()) });
        const c = new Client(app);
        const first = await c.post("/api/auth/login", { email: ADMIN.email, password: ADMIN.password });
        const challenge = first.cookies.find((k) => k.name === "whispmind_2fa")!.value;
        const res = await c.post("/api/auth/login/2fa", { code: totpCode(secret, currentStep() + 1) }, { cookie: `whispmind_2fa=${challenge}` });
        expect(res.statusCode).toBe(200);
        return c;
      },
    ],
  ])("prolongs a sign-in made with %s too", async (_, make) => {
    const c = await make();
    at(20);
    await openApp(c);
    expect(endsOn(c)).toBe(50);
  });

  it("prolongs a sign-in from before this version, also one whose cookie has the old name", async () => {
    const userId = await boris.id();
    const token = newToken();
    app.db.insert(sessions).values({ tokenHash: hashToken(token), userId, createdAt: new Date(START + 3), expiresAt: new Date(START + 30 * DAY) }).run();
    const old = new Client(app);
    old.cookie = `nootion_session=${token}`;
    at(20);
    const res = await openApp(old);
    expect(cookieIn(res)?.value).toBe(token);
    expect(endsOn(old)).toBe(50);
  });
});

describe("what doesn't prolong a sign-in", () => {
  it("is anything the app does by itself", async () => {
    const pageId = await boris.createPage(await boris.personalWorkspace(), "Notes");
    at(20);
    for (const url of ["/api/auth/me", "/api/workspaces", `/api/pages/${pageId}?visit=false`, "/api/reminders", "/api/setup"]) {
      expect(cookieIn(await boris.get(url)), url).toBeUndefined();
    }
    // The header counts for that one question only.
    await boris.request("GET", "/api/workspaces", undefined, { [APP_OPENED_HEADER]: "1" });
    expect(endsOn(boris)).toBe(30);
  });

  it("is an open stream of live updates", async () => {
    await app.listen({ port: 0, host: "127.0.0.1" });
    const { port } = app.server.address() as { port: number };
    at(20);
    const abort = new AbortController();
    const res = await fetch(`http://127.0.0.1:${port}/api/events`, { headers: { cookie: boris.cookie, [APP_OPENED_HEADER]: "1" }, signal: abort.signal });
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toBeNull();
    app.liveSessions.sweep();
    expect(endsOn(boris)).toBe(30);
    abort.abort();
  });

  it("is a request with an API token, or one of the server's own, even with the cookie beside it", async () => {
    const workspaceId = await boris.personalWorkspace();
    const made = await boris.post("/api/tokens", { name: "Script", readOnly: true, workspaceIds: [workspaceId], expiresInDays: null });
    expect(made.statusCode, made.body).toBe(200);
    const userId = await boris.id();
    at(20);
    const withToken = await openApp(boris, { authorization: `Bearer ${made.json().token}` });
    expect(withToken.statusCode, withToken.body).toBe(200);
    expect(cookieIn(withToken)).toBeUndefined();
    const own = await openApp(boris, { [INTERNAL_HEADER]: INTERNAL_SECRET, [ACT_AS_HEADER]: userId });
    expect(own.statusCode).toBe(200);
    expect(cookieIn(own)).toBeUndefined();
    expect(endsOn(boris)).toBe(30);
  });
});

describe("a sign-in through single sign-on", () => {
  let idp: Awaited<ReturnType<typeof startFakeOidc>>;
  beforeEach(async () => void (idp = await startFakeOidc()));
  afterEach(async () => void (await idp.close()));

  const configure = async (extra: object) => {
    const res = await boris.put("/api/admin/sso", { label: "Ideas", issuer: idp.issuer, clientId: idp.clientId, clientSecret: idp.clientSecret, ...extra });
    expect(res.statusCode, res.body).toBe(200);
  };
  const ssoLogin = async () => {
    const start = await app.inject({ method: "GET", url: "/api/auth/sso/start" });
    const state = start.cookies.find((k) => k.name === "whispmind_sso")!.value;
    const back = idp.authorize(start.headers.location as string, { sub: "sub-alice", email: "alice@example.com" });
    const res = await app.inject({ method: "GET", url: `/api/auth/sso/callback?${back}`, headers: { cookie: `whispmind_sso=${state}` } });
    const c = new Client(app);
    c.cookie = `whispmind_session=${res.cookies.find((k) => k.name === "whispmind_session")!.value}`;
    return c;
  };

  // The longest an administrator can choose is as long as any other sign-in lasts at first.
  it.each([12, 100, 720])("lasts the %i hours that were chosen, however often the app is opened", async (sessionHours) => {
    const alice = await invite();
    await configure({ sessionHours });
    const c = await ssoLogin();
    expect(endsOn(c)).toBeCloseTo(sessionHours / 24, 3);
    for (const part of [0.4, 0.8, 0.99]) {
      at((sessionHours / 24) * part);
      const res = await openApp(c);
      expect(res.statusCode).toBe(200);
      expect(cookieIn(res)).toBeUndefined();
    }
    expect(endsOn(c)).toBeCloseTo(sessionHours / 24, 3);
    // The mark of one that may be prolonged can't be put on it.
    const marked = new Client(app);
    marked.cookie = `whispmind_session=l.${tokenOf(c)}`;
    expect((await openApp(marked)).statusCode).toBe(401);
    // The same person's sign-in with a password is one like any other.
    at(20);
    await openApp(alice);
    expect(endsOn(alice)).toBe(50);
  });

  it("still ends when it was going to after a new password, however often the app is opened", async () => {
    const alice = await invite();
    await configure({ sessionHours: 240 });
    const c = await ssoLogin();
    at(2);
    const before = tokenOf(c);
    const res = await c.patch("/api/auth/me", { currentPassword: "alice-password", newPassword: "another-password" });
    expect(res.statusCode, res.body).toBe(200);
    expect(tokenOf(c)).not.toBe(before);
    expect(cookieIn(res)!.expires!.getTime()).toBe(row(c)!.expiresAt.getTime());
    expect(endsOn(c)).toBeCloseTo(10, 3);
    // The other devices are signed out, as ever.
    expect((await openApp(alice)).statusCode).toBe(401);
    at(9.9);
    expect(cookieIn(await openApp(c))).toBeUndefined();
    at(10.1);
    expect((await openApp(c)).statusCode).toBe(401);
    // Whoever signs in with the new password gets a sign-in like any other, and so does its next new password.
    const own = await signIn("alice@example.com", "another-password");
    at(12);
    expect((await own.patch("/api/auth/me", { currentPassword: "another-password", newPassword: "a-third-password" })).statusCode).toBe(200);
    expect(endsOn(own)).toBe(42);
    at(30);
    await openApp(own);
    expect(endsOn(own)).toBe(60);
  });

  it("from before this version isn't prolonged either, when it was given 30 days", async () => {
    const alice = await invite();
    const token = newToken();
    const userId = await alice.id();
    app.db.update(users).set({ ssoSubject: "sub-alice" }).where(eq(users.id, userId)).run();
    app.db.insert(sessions).values({ tokenHash: hashToken(token), userId, createdAt: new Date(START), expiresAt: new Date(START + 30 * DAY) }).run();
    at(20);
    expect(prolongSession(app.db, token)).toBeNull();
  });

  it("leaves the sign-ins from before to end by themselves where it has become the only way in, but for administrators", async () => {
    const alice = await invite();
    await configure({ passwordLogin: false });
    at(20);
    expect(cookieIn(await openApp(alice))).toBeUndefined();
    expect(endsOn(alice)).toBe(30);
    await openApp(boris);
    expect(endsOn(boris)).toBe(50);
  });
});

describe("a sign-in that is over", () => {
  it("isn't brought back once it ran out, before or after the clean-up", async () => {
    const c = await signIn();
    at(30);
    const res = await openApp(c);
    expect(res.statusCode).toBe(401);
    expect(cookieIn(res)).toBeUndefined();
    expect(prolongSession(app.db, tokenOf(c))).toBeNull();
    expect(endsOn(c)).toBe(30);
    at(30.1);
    purgeExpiredSessions(app.db);
    expect((await openApp(c)).statusCode).toBe(401);
    expect(row(c)).toBeUndefined();
  });

  it("isn't brought back once signed out, even by a request that was let in just before", async () => {
    const c = await signIn();
    const copy = new Client(app);
    copy.cookie = c.cookie;
    at(20);
    await c.post("/api/auth/logout");
    expect((await openApp(copy)).statusCode).toBe(401);
    expect(prolongSession(app.db, tokenOf(copy))).toBeNull();
    expect(row(copy)).toBeUndefined();
  });

  it("isn't brought back by the account being enabled again, and isn't prolonged while it is disabled", async () => {
    const alice = await invite();
    const id = await alice.id();
    at(20);
    app.db.update(users).set({ disabled: true }).where(eq(users.id, id)).run();
    expect((await openApp(alice)).statusCode).toBe(401);
    expect(prolongSession(app.db, tokenOf(alice))).toBeNull();
    app.db.update(users).set({ disabled: false }).where(eq(users.id, id)).run();
    await openApp(alice);
    expect(endsOn(alice)).toBe(50);
    // By an administrator, which ends every sign-in of the account.
    expect((await boris.patch(`/api/admin/users/${id}`, { disabled: true })).statusCode).toBe(200);
    expect((await boris.patch(`/api/admin/users/${id}`, { disabled: false })).statusCode).toBe(200);
    expect((await openApp(alice)).statusCode).toBe(401);
  });

  it("was ended by a new password on another device, however often it was prolonged", async () => {
    const [phone, laptop] = [await signIn(), await signIn()];
    at(20);
    await openApp(phone);
    expect(endsOn(phone)).toBe(50);
    expect((await laptop.patch("/api/auth/me", { currentPassword: ADMIN.password, newPassword: "another-password" })).statusCode).toBe(200);
    expect((await openApp(phone)).statusCode).toBe(401);
    expect((await openApp(laptop)).statusCode).toBe(200);
  });
});

describe("prolonging", () => {
  it("does no harm when two pages are opened at once", async () => {
    const c = await signIn();
    const other = await signIn();
    at(20);
    const both = await Promise.all([openApp(c), openApp(c)]);
    expect(both.map((r) => r.statusCode)).toEqual([200, 200]);
    // One of them has written; what it sent is the cookie the browser has already.
    expect(both.map(cookieIn).filter(Boolean).map((k) => k!.value)).toEqual([tokenOf(c)]);
    expect(endsOn(c)).toBe(50);
    expect(endsOn(other)).toBe(30);
  });

  it("never shortens a sign-in, nor stretches it, when the clock is set back", async () => {
    const c = await signIn();
    at(20);
    await openApp(c);
    for (const day of [10, 0, -400]) {
      at(day);
      expect((await openApp(c)).statusCode).toBe(200);
      expect(endsOn(c)).toBe(50);
    }
    // One made while the clock was ahead, which is right again since.
    at(700);
    const ahead = await signIn();
    at(1);
    await openApp(ahead);
    expect(endsOn(ahead)).toBe(730);
  });

  it("is only for a sign-in that was given no length of its own", async () => {
    const userId = await boris.id();
    const short = createSession(app.db, userId, 10 * DAY).token;
    const full = createSession(app.db, userId).token;
    at(9.5);
    expect(prolongSession(app.db, short)).toBeNull();
    expect(prolongSession(app.db, full)).toEqual(new Date(START + 39.5 * DAY));
    expect(prolongSession(app.db, "l.nobody")).toBeNull();
  });

  it("lets the person in all the same when it can't be stored", async () => {
    const c = await signIn();
    at(20);
    app.db.$client.exec("CREATE TRIGGER full BEFORE UPDATE ON sessions BEGIN SELECT RAISE(FAIL, 'disk full'); END");
    const res = await openApp(c);
    expect(res.statusCode).toBe(200);
    expect(cookieIn(res)).toBeUndefined();
    app.db.$client.exec("DROP TRIGGER full");
    await openApp(c);
    expect(endsOn(c)).toBe(50);
  });
});
