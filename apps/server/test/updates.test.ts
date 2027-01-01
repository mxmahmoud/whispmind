import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { RELEASES_URL } from "@whispmind/shared";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { currentVersion, isNewer, parseVersion } from "../src/updates.js";
import { loadConfig } from "../src/config.js";

let release: Record<string, unknown>;
let server: http.Server;
let url: string;
/** The requests that came, each with what was sent along. */
let asked: { method?: string; headers: http.IncomingHttpHeaders }[];
let answer: number;
let app: FastifyInstance;
let boris: Client;

beforeEach(async () => {
  process.env.WHISPMIND_VERSION = "3.1.0";
  release = {
    tag_name: "v3.2.0",
    html_url: "https://github.com/mxmahmoud/whispmind/releases/tag/v3.2.0",
    published_at: "2026-11-20T10:00:00Z",
  };
  asked = [];
  answer = 200;
  server = http.createServer((req, res) => {
    asked.push({ method: req.method, headers: req.headers });
    res.writeHead(answer, { "content-type": "application/json" });
    res.end(JSON.stringify(release));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/releases/latest`;
  app = await makeApp(undefined, {
    UPDATE_CHECK: "true",
    UPDATE_CHECK_URL: url,
  });
  boris = await setupAdmin(app);
});
afterEach(async () => {
  delete process.env.WHISPMIND_VERSION;
  await app.close();
  await new Promise((r) => server.close(r));
});

describe("versions", () => {
  it("compares versions", () => {
    expect(parseVersion("v3.10.2")).toEqual([3, 10, 2]);
    expect(parseVersion("develop")).toBeNull();
    expect(isNewer("3.10.0", "3.9.9")).toBe(true);
    expect(isNewer("3.1.0", "3.1.0-dev")).toBe(false);
    expect(isNewer("v3.1.1", "3.1.0")).toBe(true);
    expect(currentVersion()).toBe("3.1.0");
    process.env.WHISPMIND_VERSION = "develop";
    expect(currentVersion()).toMatch(/^\d+\.\d+\.\d+-dev$/);
  });

  it("still reads NOOTION_VERSION, the variable's name before the rename; WHISPMIND_VERSION wins", () => {
    delete process.env.WHISPMIND_VERSION;
    process.env.NOOTION_VERSION = "3.0.5";
    try {
      expect(currentVersion()).toBe("3.0.5");
      process.env.WHISPMIND_VERSION = "3.1.0";
      expect(currentVersion()).toBe("3.1.0");
    } finally {
      delete process.env.NOOTION_VERSION;
    }
  });
});

describe("update check", () => {
  it("tells administrators about a newer release, until they dismiss it", async () => {
    const alice = await inviteUser(app, boris, {
      name: "Alice",
      email: "alice@example.com",
      password: "alice-password",
    });
    expect((await alice.get("/api/admin/update")).statusCode).toBe(403);
    // The health check tells no one the version; administrators read it in the update status.
    expect(
      (await app.inject({ method: "GET", url: "/api/health" })).json(),
    ).toEqual({ ok: true });

    let s = (await boris.post("/api/admin/update/check")).json();
    expect(s).toMatchObject({
      current: "3.1.0",
      checking: true,
      fixed: "on",
      address: url,
      available: true,
      dismissed: false,
      latest: { version: "3.2.0" },
    });
    expect(s.checkedAt).toBeTruthy();

    s = (
      await boris.post("/api/admin/update/dismiss", { version: "3.2.0" })
    ).json();
    expect(s).toMatchObject({ available: true, dismissed: true });
    expect((await boris.get("/api/admin/update")).json().dismissed).toBe(true);

    // A newer one shows again.
    release = { ...release, tag_name: "v3.3.0" };
    s = (await boris.post("/api/admin/update/check")).json();
    expect(s).toMatchObject({
      available: true,
      dismissed: false,
      latest: { version: "3.3.0" },
    });

    // Pre-releases are skipped; the same version is up to date.
    release = { tag_name: "v4.0.0-rc.1", prerelease: true };
    expect(
      (await boris.post("/api/admin/update/check")).json().latest.version,
    ).toBe("3.3.0");
    process.env.WHISPMIND_VERSION = "3.3.0";
    expect((await boris.get("/api/admin/update")).json()).toMatchObject({
      available: false,
      dismissed: false,
    });
  });

  it("reads no more of an answer than one can have, and makes no link of anything but an address of the web", async () => {
    release = { ...release, html_url: "javascript:alert(1)" };
    expect((await boris.post("/api/admin/update/check")).json()).toMatchObject({ available: true, latest: { version: "3.2.0", url: "" } });
    release = { ...release, tag_name: "v3.4.0", body: "x".repeat(3 * 1024 * 1024) };
    expect((await boris.post("/api/admin/update/check")).json()).toMatchObject({ failed: true, latest: { version: "3.2.0" } });
    // The notes of a long release fit.
    release = { ...release, body: "x".repeat(500_000) };
    expect((await boris.post("/api/admin/update/check")).json()).toMatchObject({ failed: false, latest: { version: "3.4.0" } });
  });

  it("can be turned off", async () => {
    const off = await makeApp(undefined, { UPDATE_CHECK_URL: url });
    const admin = await setupAdmin(off);
    // Not by the setting either.
    expect((await admin.put("/api/admin/settings", { updateCheck: true })).statusCode).toBe(200);
    expect((await admin.post("/api/admin/update/check")).json()).toMatchObject({
      checking: false,
      fixed: "off",
      latest: null,
      available: false,
    });
    expect(asked).toHaveLength(0);
    await off.close();
  });

  it("reads the environment: an address turns it on, false turns it off, and empty is unset", () => {
    const secret = { APP_SECRET: "test-secret-0123456789" };
    const unset = { updateCheck: null, updateCheckUrl: RELEASES_URL };
    expect(loadConfig(secret)).toMatchObject(unset);
    // As docker-compose.yml hands them on when .env has neither.
    expect(loadConfig({ ...secret, UPDATE_CHECK: "", UPDATE_CHECK_URL: "" })).toMatchObject(unset);
    expect(loadConfig({ ...secret, UPDATE_CHECK: "true", UPDATE_CHECK_URL: "  " })).toMatchObject(unset);
    expect(loadConfig({ ...secret, UPDATE_CHECK_URL: ` ${url} ` })).toMatchObject({ updateCheck: "on", updateCheckUrl: url });
    for (const off of ["false", " False ", "off", "0"]) expect(loadConfig({ ...secret, UPDATE_CHECK_URL: url, UPDATE_CHECK: off }).updateCheck).toBe("off");
  });

  it("asks nobody until administrators turn it on, then at once, and forgets it all when it is off again", async () => {
    const real = globalThis.fetch;
    const fetched = vi.spyOn(globalThis, "fetch").mockImplementation((to, init) => real(to === RELEASES_URL ? url : to, init));
    const server = await makeApp(undefined, { UPDATE_CHECK: "" });
    const admin = await setupAdmin(server);
    const status = async () => (await admin.get("/api/admin/update")).json();
    expect(await status()).toMatchObject({ checking: false, fixed: null, address: RELEASES_URL, latest: null, available: false });
    expect((await admin.post("/api/admin/update/check")).json()).toMatchObject({ checking: false, latest: null });
    // Other settings leave it as it is.
    await admin.put("/api/admin/settings", { weather: true });
    expect(asked).toHaveLength(0);

    expect((await admin.put("/api/admin/settings", { updateCheck: true })).json().settings.updateCheck).toBe(true);
    await expect.poll(status).toMatchObject({ checking: true, available: true, failed: false, latest: { version: "3.2.0" } });
    expect(asked).toHaveLength(1);
    // Nothing of the server goes along: not its version, its address or a name.
    expect(asked[0]!.method).toBe("GET");
    expect(JSON.stringify(asked[0]!.headers)).not.toMatch(/3\.1\.0|localhost|boris/i);
    await admin.put("/api/admin/settings", { weather: false });
    expect(asked).toHaveLength(1);

    // It says so when nothing comes back, and keeps what it knew.
    answer = 503;
    expect((await admin.post("/api/admin/update/check")).json()).toMatchObject({ failed: true, available: true });
    answer = 200;
    expect((await admin.post("/api/admin/update/check")).json()).toMatchObject({ failed: false });

    await admin.put("/api/admin/settings", { updateCheck: false });
    expect(await status()).toMatchObject({ checking: false, latest: null, available: false, checkedAt: null });
    expect(fetched.mock.calls.every(([to]) => to === RELEASES_URL)).toBe(true);
    fetched.mockRestore();
    await server.close();
  });
});
