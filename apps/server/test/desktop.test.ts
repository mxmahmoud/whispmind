import { describe, expect, it } from "vitest";
import { createUser } from "../src/users.js";
import { ADMIN, Client, makeApp } from "./helpers.js";

const TOKEN = "desktop-token-0123456789-0123456789";

async function ticket(app: Awaited<ReturnType<typeof makeApp>>, token = TOKEN) {
  return app.inject({ method: "POST", url: "/api/desktop/ticket", headers: { "x-whispmind-desktop-token": token } });
}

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

  it("creates the account on the first launch, then signs in to it, each ticket once", async () => {
    const app = await makeApp(undefined, { WHISPMIND_DESKTOP_TOKEN: TOKEN, WHISPMIND_DESKTOP_USER: "Boris" });
    const t1 = (await ticket(app)).json().ticket as string;
    const c = new Client(app);
    const res = await c.get(`/api/desktop/session?ticket=${t1}`);
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe("/");
    const me = (await c.get("/api/auth/me")).json().user;
    expect(me).toMatchObject({ name: "Boris", role: "admin", email: "me@whispmind.local" });
    expect((await c.get("/api/setup")).json().needsSetup).toBe(false);

    // The same ticket can't be used twice.
    expect((await new Client(app).get(`/api/desktop/session?ticket=${t1}`)).statusCode).toBe(404);

    // Next launch: same account, no new one.
    const t2 = (await ticket(app)).json().ticket as string;
    const other = new Client(app);
    await other.get(`/api/desktop/session?ticket=${t2}`);
    expect((await other.get("/api/auth/me")).json().user.id).toBe(me.id);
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
    const second = await start();
    const { signIns } = (await second.get("/api/auth/sessions")).json();
    expect(signIns).toMatchObject([{ current: true, device: { app: true } }]);
    expect((app.db.$client.prepare("select count(*) as n from sessions").get() as { n: number }).n).toBe(1);
    expect((await first.get("/api/auth/sessions")).statusCode).toBe(401);
  });

  it("never offers setup: only the app makes the first account", async () => {
    const app = await makeApp(undefined, { WHISPMIND_DESKTOP_TOKEN: TOKEN });
    const someone = new Client(app);
    expect((await someone.get("/api/setup")).json().needsSetup).toBe(false);
    expect((await someone.post("/api/setup", ADMIN)).statusCode).toBe(409);
    expect((app.db.$client.prepare("select count(*) as n from users").get() as { n: number }).n).toBe(0);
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
