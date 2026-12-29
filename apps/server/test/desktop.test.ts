import { afterEach, describe, expect, it, vi } from "vitest";
import { createUser } from "../src/users.js";
import { ADMIN, Client, makeApp } from "./helpers.js";

const TOKEN = "desktop-token-0123456789-0123456789";
type App = Awaited<ReturnType<typeof makeApp>>;

async function ticket(app: App, token = TOKEN) {
  return app.inject({ method: "POST", url: "/api/desktop/ticket", headers: { "x-whispmind-desktop-token": token } });
}

const count = (app: App, table: "users" | "sessions") => (app.db.$client.prepare(`select count(*) as n from ${table}`).get() as { n: number }).n;

/** Lets the time pass that tickets and sign-ins are measured by. */
function later(ms: number) {
  const now = Date.now();
  vi.spyOn(Date, "now").mockReturnValue(now + ms);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("desktop local mode", () => {
  it("doesn't exist on a normal server", async () => {
    const app = await makeApp();
    expect((await ticket(app)).statusCode).toBe(404);
    expect((await new Client(app).get("/api/desktop/session?ticket=x")).statusCode).toBe(404);
    expect((await new Client(app).get("/api/health")).json().desktop).toBeUndefined();
  });

  it("tells the web app it runs on the computer", async () => {
    const app = await makeApp(undefined, { WHISPMIND_DESKTOP_TOKEN: TOKEN });
    expect((await new Client(app).get("/api/health")).json()).toMatchObject({ ok: true, desktop: true });
  });

  it("refuses a wrong token and an unknown ticket", async () => {
    const app = await makeApp(undefined, { WHISPMIND_DESKTOP_TOKEN: TOKEN });
    expect((await ticket(app, "wrong")).statusCode).toBe(404);
    expect((await ticket(app, TOKEN.slice(0, -1) + "X")).statusCode).toBe(404);
    expect((await new Client(app).get("/api/desktop/session?ticket=nope")).statusCode).toBe(404);
  });

  it("creates the account on the first launch, then signs in to it", async () => {
    const app = await makeApp(undefined, { WHISPMIND_DESKTOP_TOKEN: TOKEN, WHISPMIND_DESKTOP_USER: "Boris" });
    const t1 = (await ticket(app)).json().ticket as string;
    const c = new Client(app);
    const res = await c.get(`/api/desktop/session?ticket=${t1}`);
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe("/");
    const me = (await c.get("/api/auth/me")).json().user;
    expect(me).toMatchObject({ name: "Boris", role: "admin", email: "me@whispmind.local" });
    expect((await c.get("/api/setup")).json().needsSetup).toBe(false);

    // Next launch: same account, no new one.
    const t2 = (await ticket(app)).json().ticket as string;
    const other = new Client(app);
    await other.get(`/api/desktop/session?ticket=${t2}`);
    expect((await other.get("/api/auth/me")).json().user.id).toBe(me.id);
  });

  it("gives the same sign-in when the web view opens the address twice", async () => {
    const app = await makeApp(undefined, { WHISPMIND_DESKTOP_TOKEN: TOKEN });
    const url = `/api/desktop/session?ticket=${(await ticket(app)).json().ticket}`;
    const c = new Client(app);
    await c.get(url);
    const { cookie } = c;
    // Once with the cookie of the first answer, once by a web view that didn't keep it.
    for (const again of [c, new Client(app)]) {
      const res = await again.get(url);
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toBe("/");
      expect(again.cookie).toBe(cookie);
    }
    expect((await c.get("/api/auth/me")).statusCode).toBe(200);
    expect(count(app, "sessions")).toBe(1);
  });

  it("makes one account and one sign-in of openings at the same moment, also with two tickets", async () => {
    const app = await makeApp(undefined, { WHISPMIND_DESKTOP_TOKEN: TOKEN });
    const [t1, t2] = [(await ticket(app)).json().ticket, (await ticket(app)).json().ticket];
    const windows = [t1, t1, t2].map((t) => ({ t, client: new Client(app) }));
    const answers = await Promise.all(windows.map(({ t, client }) => client.get(`/api/desktop/session?ticket=${t}`)));
    expect(answers.map((res) => res.statusCode)).toEqual([302, 302, 302]);
    expect(count(app, "users")).toBe(1);
    expect(count(app, "sessions")).toBe(1);
    for (const { client } of windows) expect((await client.get("/api/auth/me")).statusCode).toBe(200);
  });

  it("ends a used ticket after some seconds, but not the way home of a window that is signed in", async () => {
    const app = await makeApp(undefined, { WHISPMIND_DESKTOP_TOKEN: TOKEN });
    const url = `/api/desktop/session?ticket=${(await ticket(app)).json().ticket}`;
    const c = new Client(app);
    await c.get(url);
    const { cookie } = c;
    later(16_000);
    expect((await new Client(app).get(url)).statusCode).toBe(404);
    const res = await c.get(url);
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe("/");
    expect(c.cookie).toBe(cookie);
    expect(count(app, "sessions")).toBe(1);
  });

  it("ends a ticket nobody used after a minute", async () => {
    const app = await makeApp(undefined, { WHISPMIND_DESKTOP_TOKEN: TOKEN });
    const url = `/api/desktop/session?ticket=${(await ticket(app)).json().ticket}`;
    later(61_000);
    expect((await new Client(app).get(url)).statusCode).toBe(404);
    expect(count(app, "users")).toBe(0);
  });

  it("signs in anew when the last sign-in was ended in the meantime", async () => {
    const app = await makeApp(undefined, { WHISPMIND_DESKTOP_TOKEN: TOKEN });
    const c = new Client(app);
    await c.get(`/api/desktop/session?ticket=${(await ticket(app)).json().ticket}`);
    const { cookie } = c;
    expect((await c.post("/api/auth/logout")).statusCode).toBe(200);
    await c.get(`/api/desktop/session?ticket=${(await ticket(app)).json().ticket}`);
    expect(c.cookie).not.toBe(cookie);
    expect((await c.get("/api/auth/me")).statusCode).toBe(200);
    expect(count(app, "sessions")).toBe(1);
  });

  it("tries again after a sign-in that failed", async () => {
    const app = await makeApp(undefined, { WHISPMIND_DESKTOP_TOKEN: TOKEN });
    const url = `/api/desktop/session?ticket=${(await ticket(app)).json().ticket}`;
    app.db.$client.exec("create trigger refuse before insert on sessions begin select raise(abort, 'no room'); end");
    expect((await new Client(app).get(url)).statusCode).toBe(500);
    app.db.$client.exec("drop trigger refuse");
    const c = new Client(app);
    expect((await c.get(url)).statusCode).toBe(302);
    expect((await c.get("/api/auth/me")).statusCode).toBe(200);
    expect(count(app, "users")).toBe(1);
  });

  it("keeps one sign-in, that of the last start", async () => {
    const app = await makeApp(undefined, { WHISPMIND_DESKTOP_TOKEN: TOKEN });
    const start = async () => {
      const c = new Client(app);
      expect((await c.get(`/api/desktop/session?ticket=${(await ticket(app)).json().ticket}`)).statusCode).toBe(302);
      return c;
    };
    const first = await start();
    // Of a version that noted no device.
    app.db.$client.prepare("update sessions set device = null").run();
    later(16_000);
    const second = await start();
    const { signIns } = (await second.get("/api/auth/sessions")).json();
    expect(signIns).toMatchObject([{ current: true, device: { app: true } }]);
    expect(count(app, "sessions")).toBe(1);
    expect((await first.get("/api/auth/sessions")).statusCode).toBe(401);
  });

  it("never offers setup: only the app makes the first account", async () => {
    const app = await makeApp(undefined, { WHISPMIND_DESKTOP_TOKEN: TOKEN });
    const someone = new Client(app);
    expect((await someone.get("/api/setup")).json().needsSetup).toBe(false);
    expect((await someone.post("/api/setup", ADMIN)).statusCode).toBe(409);
    expect(count(app, "users")).toBe(0);
  });

  it("signs in to the existing administrator", async () => {
    const app = await makeApp(undefined, { WHISPMIND_DESKTOP_TOKEN: TOKEN });
    await createUser(app.db, { ...ADMIN, role: "admin", locale: "fr" });
    const c = new Client(app);
    await c.get(`/api/desktop/session?ticket=${(await ticket(app)).json().ticket}`);
    expect((await c.get("/api/auth/me")).json().user.email).toBe(ADMIN.email);
  });

  it("needs a long token", async () => {
    await expect(makeApp(undefined, { WHISPMIND_DESKTOP_TOKEN: "short" })).rejects.toThrow("at least 32");
  });
});
