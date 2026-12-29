import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { AI_LOOK_LIMITS } from "@whispmind/shared";
import { aiFence } from "../src/ai-fence.js";
import { createAiRuns, type AiRuns } from "../src/ai-runs.js";
import type { AiCompleteRequest, AiProvider, AiRecipe } from "../src/ai-types.js";
import { withTokenScope } from "../src/api-tokens.js";
import { aiRuns } from "../src/db/schema.js";
import { ACT_AS_HEADER, INTERNAL_HEADER, INTERNAL_SECRET } from "../src/internal.js";
import type { ServerPluginApi } from "../src/plugins.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

const DEMO_SERVER = `
let ticks = 0;
export function activate(whispmind) {
  whispmind.route("GET", "/hello/:name", ({ params, user }) => ({ hello: params.name, user: user.name, token: whispmind.settings.token, mode: whispmind.settings.mode }));
  whispmind.route("GET", "/open", () => ({ open: true }), { public: true });
  whispmind.route("POST", "/fail", () => { throw new whispmind.HttpError(418, "teapot", "Je suis une théière."); });
  whispmind.route("GET", "/ticks", () => ({ ticks }));
  whispmind.every(1000, () => { ticks++; });
  whispmind.formulaFunction("ttc", { min: 1, max: 1, help: "ttc(x) : x × 1,2", run: ([x]) => Math.round(x * 120) / 100 });
}
`;

function writeDemo(dataDir: string) {
  const dir = path.join(dataDir, "plugins", "demo");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "manifest.json"),
    JSON.stringify({
      id: "demo",
      name: "Démo",
      version: "0.1.0",
      server: "server.js",
      client: "client.js",
      blocks: [{ id: "hello", title: "Hello" }],
      settings: [
        { key: "token", label: "Jeton", type: "password" },
        {
          key: "mode",
          label: "Mode",
          type: "select",
          default: "a",
          options: [
            { value: "a", label: "A" },
            { value: "b", label: "B" },
          ],
        },
      ],
    }),
  );
  fs.writeFileSync(path.join(dir, "server.js"), DEMO_SERVER);
  fs.writeFileSync(path.join(dir, "client.js"), "export function activate() {}");
  // A broken one is reported, not fatal.
  fs.mkdirSync(path.join(dataDir, "plugins", "broken"));
  fs.writeFileSync(path.join(dataDir, "plugins", "broken", "manifest.json"), '{"id": "Bad Id"}');
}

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let dataDir = "";

beforeEach(async () => {
  app = await makeApp((d) => {
    dataDir = d;
    writeDemo(d);
  });
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
});
afterEach(() => app.close());

describe("plugins", () => {
  it("lists plugins: the built-in embed is on, others (the AI assistant…) are off by default", async () => {
    const admin = (await boris.get("/api/admin/plugins")).json();
    expect(admin.plugins.map((p: { id: string; enabled: boolean; builtin: boolean }) => [p.id, p.enabled, p.builtin])).toEqual([
      ["assistant", false, true],
      ["caldav", false, true],
      ["embed", true, true],
      ["google_calendar", false, true],
      ["map", false, true],
      ["nextcloud", false, true],
      ["qa", false, true],
      ["rating", false, true],
      ["demo", false, false],
    ]);
    expect(admin.broken).toHaveLength(1);
    expect((await alice.get("/api/admin/plugins")).statusCode).toBe(403);
    expect((await alice.patch("/api/admin/plugins/demo", { enabled: true })).statusCode).toBe(403);

    // Anyone (public pages too) gets the blocks of every installed plugin, and the code of enabled ones.
    const anon = new Client(app);
    const list = (await anon.get("/api/plugins")).json().plugins;
    expect(list.find((p: { id: string }) => p.id === "demo")).toMatchObject({ enabled: false, clientUrl: null, blocks: [{ id: "hello" }] });
    expect(list.find((p: { id: string }) => p.id === "embed").clientUrl).toMatch(/^\/api\/plugins\/embed\/client\.js/);
    expect((await anon.get("/api/plugins/embed/client.js")).body).toContain("registerBlock");
    expect((await anon.get("/api/plugins/demo/client.js")).statusCode).toBe(404);
    expect((await alice.get("/api/plugins/demo/hello/x")).statusCode).toBe(404);
  });

  describe("the files of a plugin", () => {
    const CODE = "/api/plugins/demo/client.js?v=0.1.0";
    const LIBRARY = "/api/plugins/demo/assets/library.js";
    const dir = () => path.join(dataDir, "plugins", "demo");
    const library = () => path.join(dir(), "assets", "library.js");
    /** Asks as a browser does that has a copy. */
    const ask = (url: string, copy?: string) => new Client(app).request("GET", url, undefined, copy ? { "if-none-match": copy } : {});

    beforeEach(async () => {
      fs.mkdirSync(path.dirname(library()));
      fs.writeFileSync(library(), "const version = 1;");
      expect((await boris.patch("/api/admin/plugins/demo", { enabled: true })).statusCode).toBe(200);
    });

    it.each([CODE, LIBRARY])("are asked for each time, and only sent again when they have changed: %s", async (url) => {
      const first = await ask(url);
      expect(first.statusCode).toBe(200);
      expect(first.headers["cache-control"]).toBe("no-cache");
      expect(first.headers["content-type"]).toContain("text/javascript");
      expect(first.headers["x-content-type-options"]).toBe("nosniff");
      const etag = first.headers.etag as string;
      expect(etag).toMatch(/^"[\w-]{20,}"$/);

      // Also as a proxy that compresses passes it on, and among others.
      for (const copy of [etag, `W/${etag}`, `"older", W/${etag}`]) {
        const again = await ask(url, copy);
        expect([again.statusCode, again.body], copy).toEqual([304, ""]);
        expect(again.headers).toMatchObject({ etag, "cache-control": "no-cache" });
      }
      const other = await ask(url, '"older"');
      expect([other.statusCode, other.body]).toEqual([200, first.body]);
    });

    it("have another ETag once they hold something else, also with the same size and date", async () => {
      const { mtime } = fs.statSync(library());
      const first = await ask(LIBRARY);
      fs.writeFileSync(library(), "const version = 2;");
      fs.utimesSync(library(), mtime, mtime);
      const changed = await ask(LIBRARY, first.headers.etag as string);
      expect([changed.statusCode, changed.body]).toEqual([200, "const version = 2;"]);
      expect(changed.headers.etag).not.toBe(first.headers.etag);
      // The earlier version put back is the earlier version.
      fs.writeFileSync(library(), "const version = 1;");
      expect((await ask(LIBRARY, first.headers.etag as string)).statusCode).toBe(304);
    });

    it("that are missing are not found, and the other plugins stay", async () => {
      const first = await ask(CODE);
      for (const url of [CODE, LIBRARY]) expect((await ask(url)).statusCode).toBe(200);
      fs.rmSync(library());
      fs.rmSync(path.join(dir(), "client.js"));
      expect((await ask(LIBRARY)).statusCode).toBe(404);
      expect((await ask(CODE)).statusCode).toBe(404);
      // Nor is a copy confirmed that has nothing behind it.
      expect((await ask(CODE, first.headers.etag as string)).statusCode).toBe(404);
      expect((await ask("/api/plugins/demo/assets/")).statusCode).toBe(404);
      const list = await ask("/api/plugins");
      expect(list.statusCode).toBe(200);
      expect(list.json().plugins.map((p: { id: string }) => p.id)).toEqual(expect.arrayContaining(["embed", "demo", "map"]));
    });
  });

  it("refuses a number outside the bounds of its setting, and says which they are", async () => {
    const save = (values: Record<string, unknown>) => boris.patch("/api/admin/plugins/assistant", { values });
    const message = async (values: Record<string, unknown>) => {
      const res = await save(values);
      expect(res.statusCode, res.body).toBe(400);
      expect(res.json().error).toBe("invalid_setting");
      return res.json().message;
    };
    expect(await message({ maxSeconds: 99_999_999 })).toMatch(/10.*3.?600/);
    expect(await message({ maxSeconds: 9 })).toMatch(/10.*3.?600/);
    expect(await message({ dailyLimit: -5 })).toMatch(/0/);
    expect(await message({ chatRetentionDays: 4000 })).toMatch(/3.?650/);

    const ok = await save({ maxSeconds: 3600, dailyLimit: 0, dailyLimitAll: 200, chatRetentionDays: 30 });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json().plugin.values).toMatchObject({ maxSeconds: 3600, dailyLimit: 0, dailyLimitAll: 200, chatRetentionDays: 30 });
    // Emptied: the default again. The form knows the bounds.
    const back = (await save({ maxSeconds: null })).json().plugin;
    expect(back.values.maxSeconds).toBe(300);
    expect(back.settings.find((s: { key: string }) => s.key === "maxSeconds")).toMatchObject({ min: 10, max: 3600 });
  });

  it("turning a plugin on: routes, encrypted settings, formula functions; turning it off stops everything", async () => {
    const res = await boris.patch("/api/admin/plugins/demo", { enabled: true, values: { token: "s3cret-value", mode: "b" } });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().plugin.values).toEqual({ token: { set: true }, mode: "b" });
    // Stored encrypted.
    const raw = app.db.$client.prepare("select settings from plugins where id = 'demo'").get() as { settings: string };
    expect(raw.settings).not.toContain("s3cret-value");

    expect((await alice.get("/api/plugins/demo/hello/monde")).json()).toEqual({ hello: "monde", user: "Alice", token: "s3cret-value", mode: "b" });
    expect((await new Client(app).get("/api/plugins/demo/hello/x")).statusCode).toBe(401);
    expect((await new Client(app).get("/api/plugins/demo/open")).json()).toEqual({ open: true });
    const fail = await alice.post("/api/plugins/demo/fail");
    expect([fail.statusCode, fail.json().message]).toEqual([418, "Je suis une théière."]);
    expect((await boris.patch("/api/admin/plugins/demo", { values: { mode: "zzz" } })).statusCode).toBe(400);
    expect((await boris.patch("/api/admin/plugins/demo", { values: { nope: 1 } })).statusCode).toBe(400);

    // Formula function from the plugin
    const ws = await boris.personalWorkspace();
    const d = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "F" })).json().database;
    const ht = (await boris.post(`/api/databases/${d.id}/properties`, { name: "HT", type: "number", config: {} })).json().property;
    const f = await boris.post(`/api/databases/${d.id}/properties`, { name: "TTC", type: "formula", config: { expression: 'ttc(prop("HT"))' } });
    expect(f.statusCode, f.body).toBe(200);
    await boris.post(`/api/databases/${d.id}/rows`, { values: { [ht.id]: 100 } });
    const row = () => boris.get(`/api/databases/${d.id}`).then((r) => r.json().database.rows[0].values[f.json().property.id]);
    expect(await row()).toEqual({ kind: "number", value: 120 });
    expect((await boris.get("/api/plugins")).json().plugins.find((p: { id: string }) => p.id === "demo").formulaFunctions).toEqual([
      { name: "ttc", min: 1, max: 1, help: "ttc(x) : x × 1,2" },
    ]);

    // Scheduled task
    await new Promise((r) => setTimeout(r, 1300));
    expect((await alice.get("/api/plugins/demo/ticks")).json().ticks).toBeGreaterThanOrEqual(1);

    // Turned off: routes gone, formulas show an error instead of failing the page.
    await boris.patch("/api/admin/plugins/demo", { enabled: false });
    expect((await alice.get("/api/plugins/demo/hello/x")).statusCode).toBe(404);
    expect(await row()).toMatchObject({ kind: "error" });
    // Password survives a restart of the plugin.
    await boris.patch("/api/admin/plugins/demo", { enabled: true });
    expect((await alice.get("/api/plugins/demo/hello/x")).json().token).toBe("s3cret-value");
    expect(fs.existsSync(path.join(dataDir, "plugin-data", "demo"))).toBe(true);
  });

  it("embed: link preview, local network refused unless allowed", async () => {
    const server = http.createServer((req, res) => {
      if (req.url === "/go") return res.writeHead(302, { location: "/page" }).end();
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(`<html><head><title>Titre &amp; co</title>
        <meta property="og:description" content="Une &quot;belle&quot; page">
        <meta content="/img.png" property="og:image"><meta property="og:site_name" content="Exemple"></head></html>`);
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/go`;
    try {
      const refused = (await alice.get(`/api/plugins/embed/preview?url=${encodeURIComponent(url)}`)).json();
      expect(refused).toMatchObject({ title: "127.0.0.1", description: "", image: null });
      expect((await alice.get("/api/plugins/embed/preview?url=ftp://x")).statusCode).toBe(400);

      await boris.patch("/api/admin/plugins/embed", { values: { allowPrivateNetworks: true } });
      const ok = (await alice.get(`/api/plugins/embed/preview?url=${encodeURIComponent(url)}`)).json();
      expect(ok).toEqual({
        url: url.replace("/go", "/page"),
        title: "Titre & co",
        description: 'Une "belle" page',
        image: url.replace("/go", "/img.png"),
        site: "Exemple",
      });
    } finally {
      server.close();
    }
  });
});

describe("plugin column types", () => {
  it("adds columns whose cells keep a text, only while the plugin is on", async () => {
    const ws = await boris.personalWorkspace();
    const db = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Films" })).json().database.id;
    const stars = { name: "Note", type: "plugin", config: { plugin: { id: "rating", type: "stars" } } };
    expect((await boris.post(`/api/databases/${db}/properties`, stars)).statusCode).toBe(400);
    await boris.patch("/api/admin/plugins/rating", { enabled: true });
    const types = (await boris.get("/api/plugins")).json().plugins.find((p: { id: string }) => p.id === "rating").propertyTypes;
    expect(types).toEqual([{ id: "stars", name: "Note", description: "D'une à cinq étoiles", icon: "⭐" }]);
    expect((await boris.post(`/api/databases/${db}/properties`, { ...stars, config: { plugin: { id: "rating", type: "nope" } } })).statusCode).toBe(400);
    const prop = (await boris.post(`/api/databases/${db}/properties`, stars)).json().property;
    expect(prop).toMatchObject({ type: "plugin", config: { plugin: { id: "rating", type: "stars" } } });

    const row = (await boris.post(`/api/databases/${db}/rows`, { title: "Alien", values: { [prop.id]: "5" } })).json().row;
    expect(row.values[prop.id]).toBe("5");
    expect((await boris.patch(`/api/databases/${db}/rows/${row.id}`, { values: { [prop.id]: 4 } })).statusCode).toBe(400);
    // Its type stays, and it filters and sorts as a text.
    await boris.patch(`/api/databases/${db}/properties/${prop.id}`, { config: { plugin: { id: "embed", type: "x" } } });
    expect((await boris.get(`/api/databases/${db}`)).json().database.properties.find((p: { id: string }) => p.id === prop.id).config.plugin).toEqual({
      id: "rating",
      type: "stars",
    });
    expect((await boris.patch(`/api/databases/${db}/properties/${prop.id}`, { type: "text" })).statusCode).toBe(400);
    const q = (await boris.post(`/api/databases/${db}/query`, { filter: { propertyId: prop.id, operator: "is", value: "5" } })).json();
    expect(q.rows.map((r: { title: string }) => r.title)).toEqual(["Alien"]);
  });
});

describe("the pages under a page, for a plugin", () => {
  it("are those there now, at any depth, databases and rows included, without the trash", async () => {
    const dir = path.join(dataDir, "plugins", "scope");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ id: "scope", name: "scope", version: "1.0.0", server: "server.js" }));
    fs.writeFileSync(
      path.join(dir, "server.js"),
      `export function activate(w) { w.route("POST", "/within", ({ body }) => ({ ids: w.pages.within(body.id) })); }`,
    );
    await app.plugins.rescan();
    await boris.patch("/api/admin/plugins/scope", { enabled: true });
    const within = async (id: unknown) => (await boris.post("/api/plugins/scope/within", { id })).json().ids.sort();

    const ws = await boris.personalWorkspace();
    const root = await boris.createPage(ws, "Root");
    const child = await boris.createPage(ws, "Child", root);
    const other = await boris.createPage(ws, "Other");
    const db = (await boris.post("/api/databases", { workspaceId: ws, parentId: child, title: "Table" })).json().database.id as string;
    const row = (await boris.post(`/api/databases/${db}/rows`, { title: "Row" })).json().row.id as string;
    expect(await within(root)).toEqual([root, child, db, row].sort());
    expect(await within(row)).toEqual([row]);

    expect((await boris.post(`/api/pages/${child}/move`, { parentId: other })).statusCode).toBe(200);
    expect(await within(root)).toEqual([root]);
    expect(await within(other)).toEqual([other, child, db, row].sort());

    // In the trash with all that is under it, though only the page itself is marked.
    await boris.delete(`/api/pages/${child}`);
    expect(await within(other)).toEqual([other]);
    for (const gone of [child, db, row]) expect(await within(gone)).toEqual([]);
    for (const unknown of ["no-such-page", 42, null]) expect(await within(unknown)).toEqual([]);
  });
});

describe("the bounds of what an answer looks up, for a plugin", () => {
  it("are those of the app: a plugin gives them to a quick answer by the effort a person chose", async () => {
    const dir = path.join(dataDir, "plugins", "bounds");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ id: "bounds", name: "bounds", version: "1.0.0", server: "server.js" }));
    fs.writeFileSync(path.join(dir, "server.js"), `export function activate(w) { w.route("GET", "/bounds", () => ({ turns: w.ai.lookLimits.turns, lookMs: w.ai.lookLimits.lookMs })); }`);
    await app.plugins.rescan();
    await boris.patch("/api/admin/plugins/bounds", { enabled: true });
    expect((await alice.get("/api/plugins/bounds/bounds")).json()).toEqual({ turns: AI_LOOK_LIMITS.turns, lookMs: AI_LOOK_LIMITS.lookMs });
    // More effort means more rounds of looking up, and never fewer than one.
    const { fast, default: usual, thorough, max } = AI_LOOK_LIMITS.turns;
    expect([fast >= 2, usual >= fast, thorough >= usual, max >= thorough]).toEqual([true, true, true, true]);
  });
});

describe("whether the web can be used for somebody, for a plugin", () => {
  it("is what the app says at that moment: the administrators' switches, never a guest, and the search service there is", async () => {
    const dir = path.join(dataDir, "plugins", "webguard");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ id: "webguard", name: "webguard", version: "1.0.0", server: "server.js" }));
    fs.writeFileSync(
      path.join(dir, "server.js"),
      `export function activate(w) { globalThis.__wmWebGuard = w.ai.webGuard; w.route("GET", "/web", ({ user, query }) => w.ai.webGuard(query.of || user.id)); }`,
    );
    await app.plugins.rescan();
    await boris.patch("/api/admin/plugins/webguard", { enabled: true });
    const guard = async (of = "") => (await alice.get(`/api/plugins/webguard/web${of ? `?of=${of}` : ""}`)).json();
    const settings = async (values: Record<string, unknown>) => expect((await boris.put("/api/admin/settings", values)).statusCode).toBe(200);

    expect(await guard()).toEqual({ web: false, search: false, searchHost: null });
    // Both switches of the administrators: AI runs, and the web for them.
    await settings({ aiRuns: true });
    expect(await guard()).toEqual({ web: false, search: false, searchHost: null });
    await settings({ aiWeb: true });
    expect(await guard()).toEqual({ web: true, search: false, searchHost: null });
    // A service that searches, and where its words go.
    const searching = (search: boolean): AiProvider => ({
      info: () => ({ available: true, provider: "test", model: "m", service: "test", guests: true, efforts: ["default"], search, searchHost: "search.example.org" }),
      budget: () => ({ limit: 0, used: 0 }),
      complete: async () => ({ text: "", ended: "ok" }),
      search: async () => ({ results: [] }),
    });
    const withdraw = app.aiRuns.provide(searching(true));
    expect(await guard()).toEqual({ web: true, search: true, searchHost: "search.example.org" });
    // One that says it can't search at the moment doesn't.
    app.aiRuns.provide(searching(false));
    expect(await guard()).toEqual({ web: true, search: false, searchHost: null });
    app.aiRuns.provide(searching(true));
    // Never for a request made with an API token: scripts and apps look nothing up with this model.
    const asked = (globalThis as { __wmWebGuard?: (userId: string) => unknown }).__wmWebGuard!;
    const aliceId = await alice.id();
    expect(asked(aliceId)).toEqual({ web: true, search: true, searchHost: "search.example.org" });
    expect(withTokenScope({ tokenId: "t", name: "Script", workspaceIds: [], readOnly: false }, () => asked(aliceId))).toEqual({ web: false, search: true, searchHost: "search.example.org" });
    // Never a guest, an account that is turned off, or nobody.
    app.db.$client.prepare("INSERT INTO users (id, email, name, password_hash, role) VALUES ('g', 'guest@example.com', 'Guest', 'x', 'guest')").run();
    app.db.$client.prepare("INSERT INTO users (id, email, name, password_hash, role, disabled) VALUES ('d', 'gone@example.com', 'Gone', 'x', 'member', 1)").run();
    for (const of of ["g", "d", "nobody"]) expect(await guard(of)).toEqual({ web: false, search: true, searchHost: "search.example.org" });
    await settings({ aiRuns: false });
    expect(await guard()).toEqual({ web: false, search: true, searchHost: "search.example.org" });
    withdraw?.();
  });
});

describe("whether a question names the web, for a plugin", () => {
  it("is read from the person's own words as the app reads them, in its five languages, and never from a sentence that says not to", async () => {
    const dir = path.join(dataDir, "plugins", "webwords");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ id: "webwords", name: "webwords", version: "1.0.0", server: "server.js" }));
    fs.writeFileSync(path.join(dir, "server.js"), `export function activate(w) { w.route("POST", "/names", ({ body }) => ({ names: w.ai.namesTheWeb(body.message), refuses: w.ai.refusesTheWeb(body.message), plain: w.ai.plainConsent(body.message), address: w.ai.holdsAddress(body.message) })); }`);
    await app.plugins.rescan();
    await boris.patch("/api/admin/plugins/webwords", { enabled: true });
    const names = async (message: unknown) => (await alice.post("/api/plugins/webwords/names", { message })).json().names;
    for (const message of ["Search the web for the opening hours of the pool", "Such im Internet nach den Öffnungszeiten", "Cherche en ligne les horaires", "Búscalo en internet", "Cercalo online"])
      expect(await names(message), message).toBe(true);
    for (const message of ["When does the pool open?", "Don't search the internet for this", "Such nicht im Internet", "Join the webinar on Friday"]) expect(await names(message), message).toBe(false);
    // What is no text names nothing.
    for (const message of [null, 42, { web: true }]) expect(await names(message)).toBe(false);
    // Whether it says not to, and whether an answer to the question about the web is that and nothing more.
    const read = async (message: unknown) => (await alice.post("/api/plugins/webwords/names", { message })).json();
    expect(await read("Such nicht im Internet")).toEqual({ names: false, refuses: true, plain: false, address: false });
    expect(await read("Ja, gern")).toEqual({ names: false, refuses: false, plain: true, address: false });
    for (const message of [null, 42]) expect(await read(message)).toEqual({ names: false, refuses: false, plain: false, address: false });
    // An address, also as people type one, and none that leads to the app itself, for mail, or that nobody could read.
    for (const message of ["Read https://example.org/hours", "What does www.example.org say?", "example.org/hours"]) expect((await read(message)).address, message).toBe(true);
    for (const message of [`See ${app.config.appUrl}/page/pool`, "Write to max@example.org", "Add milk/eggs", "https://"]) expect(await read(message), message).toEqual({ names: false, refuses: false, plain: false, address: false });
  });
});

describe("who sent a request, for a plugin", () => {
  it("is the person themselves with their session only: not the server in their name, and a token never arrives", async () => {
    const dir = path.join(dataDir, "plugins", "sender");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ id: "sender", name: "sender", version: "1.0.0", server: "server.js" }));
    fs.writeFileSync(
      path.join(dir, "server.js"),
      `export function activate(w) {
        w.route("GET", "/sent", ({ user, session }) => ({ user: user.name, session }));
        w.route("POST", "/sent", ({ user, session }) => ({ user: user.name, session }));
        w.route("GET", "/open", ({ user, session }) => ({ user: user && user.name, session }), { public: true });
        // What a plugin asks in a person's name comes in as theirs, and isn't from them.
        w.route("GET", "/for-me", ({ user }) => w.request(user.id, "GET", "/plugins/sender/sent"));
      }`,
    );
    await app.plugins.rescan();
    await boris.patch("/api/admin/plugins/sender", { enabled: true });

    expect((await alice.get("/api/plugins/sender/sent")).json()).toEqual({ user: "Alice", session: true });
    expect((await alice.post("/api/plugins/sender/sent")).json()).toEqual({ user: "Alice", session: true });
    expect((await alice.get("/api/plugins/sender/for-me")).json()).toEqual({ user: "Alice", session: false });
    // The server's own requests, whatever else they carry: a session cookie beside them changes nothing.
    const inside = { [ACT_AS_HEADER]: await alice.id(), [INTERNAL_HEADER]: INTERNAL_SECRET };
    expect((await new Client(app).request("GET", "/api/plugins/sender/sent", undefined, inside)).json()).toEqual({ user: "Alice", session: false });
    expect((await alice.request("GET", "/api/plugins/sender/sent", undefined, inside)).json()).toEqual({ user: "Alice", session: false });
    expect((await alice.request("GET", "/api/plugins/sender/sent", undefined, { [INTERNAL_HEADER]: INTERNAL_SECRET })).json()).toEqual({ user: "Alice", session: false });
    // The header alone, without the secret of this process, is anybody's: the session still counts.
    expect((await alice.request("GET", "/api/plugins/sender/sent", undefined, { [INTERNAL_HEADER]: "guessed" })).json()).toEqual({ user: "Alice", session: true });

    // On a route open to everyone: nobody, or a person who is signed in.
    expect((await new Client(app).get("/api/plugins/sender/open")).json()).toEqual({ user: null, session: false });
    expect((await alice.get("/api/plugins/sender/open")).json()).toEqual({ user: "Alice", session: true });

    const made = await alice.post("/api/tokens", { name: "Script", workspaceIds: [await alice.personalWorkspace()], readOnly: false, expiresInDays: null });
    expect(made.statusCode, made.body).toBe(200);
    const byToken = await new Client(app).request("GET", "/api/plugins/sender/sent", undefined, { authorization: `Bearer ${made.json().token}` });
    expect([byToken.statusCode, byToken.json().error]).toEqual([403, "token_not_allowed"]);
  });
});

describe("whoever leaves before a plugin has answered", () => {
  it("is told to the route by its signal, and a stream it returns after that is ended without being read", async () => {
    const dir = path.join(dataDir, "plugins", "leaver");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ id: "leaver", name: "leaver", version: "1.0.0", server: "server.js" }));
    fs.writeFileSync(
      path.join(dir, "server.js"),
      `const seen = [];
      export function activate(w) {
        w.route("GET", "/seen", () => ({ seen }));
        w.route("GET", "/quick", ({ signal }) => { signal.addEventListener("abort", () => seen.push("quick")); return { left: signal.aborted }; });
        w.route("GET", "/slow", async ({ signal }) => {
          seen.push("asked");
          await new Promise((resolve) => signal.addEventListener("abort", resolve, { once: true }));
          seen.push("left");
          return w.stream({
            [Symbol.asyncIterator]() { return this; },
            next: async () => (seen.push("read"), { done: false, value: "x" }),
            return: async () => (seen.push("ended"), { done: true }),
          });
        });
      }`,
    );
    await app.plugins.rescan();
    await boris.patch("/api/admin/plugins/leaver", { enabled: true });
    const address = await app.listen({ port: 0, host: "127.0.0.1" });
    const seen = async () => (await alice.get("/api/plugins/leaver/seen")).json().seen as string[];
    const until = async (what: string) => {
      for (let i = 0; i < 200 && !(await seen()).includes(what); i++) await new Promise((resolve) => setTimeout(resolve, 10));
    };
    // One that is answered: nobody left, also once the connection closes.
    expect((await fetch(`${address}/api/plugins/leaver/quick`, { headers: { cookie: alice.cookie, connection: "close" } }).then((res) => res.json()))).toEqual({ left: false });
    const req = http.get(`${address}/api/plugins/leaver/slow`, { headers: { cookie: alice.cookie } });
    req.on("error", () => {});
    await until("asked");
    req.destroy();
    await until("ended");
    expect(await seen()).toEqual(["asked", "left", "ended"]);
  });
});

describe("a plugin's AI service", () => {
  /** What each test plugin does when it starts, and the object it was given (the last one, if it started again). */
  const given: Record<string, ServerPluginApi> = {};
  const starting: Record<string, (w: ServerPluginApi) => unknown> = {};
  const SERVER = `export function activate(w) { return globalThis.__wmAiPlugins(w); }`;

  /** A service that answers with its name; its calls can be held until they are told to stop. */
  function service(name: string) {
    const calls: AiCompleteRequest[] = [];
    const state = { held: false };
    const provider: AiProvider = {
      info: () => ({ available: true, provider: name, model: "m", service: name, guests: false, efforts: ["default"], search: false }),
      budget: () => ({ limit: 0, used: 0 }),
      complete: (req) => {
        calls.push(req);
        if (!state.held) return Promise.resolve({ text: `From ${name}`, ended: "ok" });
        return new Promise((_resolve, reject) => req.signal.addEventListener("abort", () => reject(req.signal.reason), { once: true }));
      },
    };
    return { provider, calls, state };
  }

  /** One step, one call. */
  const recipe: AiRecipe = {
    request: (input) => ({ question: String((input as { question?: unknown }).question) }),
    steps: () => [{ kind: "draft" }],
    estimate: () => ({ minCalls: 1, maxCalls: 1 }),
    run: async (ctx) => ({
      output: { text: (await ctx.call({ system: "S", messages: [{ role: "user", content: String(ctx.run.input.request.question) }] })).text },
    }),
    result: (steps) => steps[0]!.output,
  };

  let engine: AiRuns;
  let aliceId = "";
  let borisId = "";

  const setOn = async (id: string, enabled = true) => {
    const res = await boris.patch(`/api/admin/plugins/${id}`, { enabled });
    expect(res.statusCode, res.body).toBe(200);
    return res.json().plugin as { enabled: boolean; error: string | null };
  };
  const until = async (check: () => boolean) => {
    for (const end = Date.now() + 5000; !check(); await new Promise((r) => setTimeout(r, 5))) if (Date.now() > end) throw new Error("Timed out");
  };

  beforeEach(async () => {
    for (const all of [given, starting]) for (const id of Object.keys(all)) delete all[id];
    (globalThis as { __wmAiPlugins?: unknown }).__wmAiPlugins = (w: ServerPluginApi) => {
      given[w.id] = w;
      return starting[w.id]?.(w);
    };
    for (const id of ["alpha", "beta"]) {
      const dir = path.join(dataDir, "plugins", id);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ id, name: id, version: "1.0.0", server: "server.js" }));
      fs.writeFileSync(path.join(dir, "server.js"), SERVER);
    }
    await app.plugins.rescan();
    // The test's engine, with its recipe, works on the runs instead of the server's.
    await app.aiRuns.stop();
    engine = createAiRuns(app, { recipes: { answer: recipe, task: recipe } });
    expect((await boris.put("/api/admin/settings", { aiRuns: true, aiAutomations: true })).statusCode).toBe(200);
    aliceId = await alice.id();
    borisId = await boris.id();
  });
  afterEach(async () => {
    await engine.stop();
    delete (globalThis as { __wmAiPlugins?: unknown }).__wmAiPlugins;
  });

  it("is one of a plugin that runs once, also when several changes come at the same moment", async () => {
    const services = new Map<number, AiProvider>();
    const running = new Set<number>();
    const ticks: number[] = [];
    let starts = 0;
    starting.alpha = async (w) => {
      const n = ++starts;
      await new Promise((r) => setTimeout(r, 20));
      w.every(1000, () => ticks.push(n));
      running.add(n);
      services.set(n, service(`alpha ${n}`).provider);
      w.ai.provide(services.get(n)!);
      return async () => {
        await new Promise((r) => setTimeout(r, 5));
        running.delete(n);
      };
    };
    await setOn("alpha");
    expect([...running]).toEqual([1]);

    // Each change restarts it: what the others started is stopped, timers and all.
    await Promise.all([setOn("alpha"), setOn("alpha"), setOn("alpha")]);
    expect(running.size).toBe(1);
    const [last] = running;
    expect(engine.provider()).toBe(services.get(last!));
    ticks.length = 0;
    await new Promise((r) => setTimeout(r, 1100));
    expect([...new Set(ticks)]).toEqual([last]);

    // Turned off while another change starts it: it is off, as it is saved.
    await Promise.all([setOn("alpha"), setOn("alpha", false)]);
    const { plugins } = (await boris.get("/api/admin/plugins")).json() as { plugins: { id: string; enabled: boolean }[] };
    expect(plugins.find((p) => p.id === "alpha")!.enabled).toBe(false);
    expect(running.size).toBe(0);
    expect(engine.provider()).toBeNull();
  });

  it("stays off when its plugin is turned off or removed while another change waits for it to stop", async () => {
    const running = new Set<number>();
    /** Lets the instance that is stopping go on. */
    const stops: (() => void)[] = [];
    let starts = 0;
    starting.alpha = (w) => {
      const n = ++starts;
      running.add(n);
      w.ai.provide(service(`alpha ${n}`).provider);
      return async () => {
        await new Promise<void>((resolve) => stops.push(resolve));
        running.delete(n);
      };
    };
    // Two restarts at the same moment: one starts an instance, which the other then waits for to stop.
    await setOn("alpha");
    const restarts = [setOn("alpha"), setOn("alpha")];
    await until(() => stops.length === 1);
    await Promise.race(restarts);
    stops[0]!();
    await until(() => stops.length === 2);
    await setOn("alpha", false);
    stops[1]!();
    await Promise.all(restarts);
    expect([running.size, starts]).toEqual([0, 2]);
    expect(engine.provider()).toBeNull();

    // Turned on again while it is removed: what was started goes with it.
    stops.length = 0;
    await setOn("alpha");
    const removed = app.plugins.uninstall("alpha");
    await until(() => stops.length === 1);
    await setOn("alpha");
    expect(running.size).toBe(2);
    stops[0]!();
    await until(() => stops.length === 2);
    stops[1]!();
    await removed;
    expect(running.size).toBe(0);
    expect(engine.provider()).toBeNull();
  });

  it("is used by the runs once the plugin has started, one at a time, until it stops", async () => {
    const [a, b] = [service("a"), service("b")];
    let start = () => {};
    starting.alpha = async (w) => {
      w.ai.provide(a.provider);
      await new Promise<void>((resolve) => (start = resolve));
    };
    starting.beta = (w) => w.ai.provide(b.provider);
    expect(engine.provider()).toBeNull();

    // Not while it is starting: a run would use a service half set up.
    const on = setOn("alpha");
    await until(() => !!given.alpha);
    expect(engine.provider()).toBeNull();
    await new Promise((r) => setTimeout(r, 20));
    start();
    await on;
    expect(engine.provider()).toBe(a.provider);

    // The last one given takes its place, and leaves none when its plugin stops.
    await setOn("beta");
    expect(engine.provider()).toBe(b.provider);
    await setOn("alpha", false);
    expect(engine.provider()).toBe(b.provider);
    await setOn("beta", false);
    expect(engine.provider()).toBeNull();
    // A plugin that has stopped can't give one any more.
    given.beta!.ai.provide(b.provider);
    expect(engine.provider()).toBeNull();

    // A running plugin may give one later, and another in its place.
    starting.beta = () => {};
    await setOn("beta");
    expect(engine.provider()).toBeNull();
    given.beta!.ai.provide(b.provider);
    expect(engine.provider()).toBe(b.provider);
    given.beta!.ai.provide(a.provider);
    expect(engine.provider()).toBe(a.provider);
    await setOn("beta", false);
    expect(engine.provider()).toBeNull();
  });

  it("isn't taken from a plugin that fails to start, nor when it lacks what the runs need", async () => {
    const a = service("a");
    starting.alpha = (w) => {
      w.ai.provide(a.provider);
      throw new Error("no luck");
    };
    expect(await setOn("alpha")).toMatchObject({ error: "no luck" });
    expect(engine.provider()).toBeNull();

    starting.beta = () => {};
    await setOn("beta");
    const { provide } = given.beta!.ai;
    const { info, budget, complete } = a.provider;
    for (const wrong of [null, undefined, {}, { info, budget }, { info, complete }, { budget, complete }, { info, budget, complete, search: "yes" }]) {
      expect(() => provide(wrong as unknown as AiProvider)).toThrow(TypeError);
    }
    expect(engine.provider()).toBeNull();
  });

  it("stops the calls of a service whose plugin restarts, and the run goes on with the next one", async () => {
    const services = [service("first"), service("second")];
    services[0]!.state.held = true;
    let n = 0;
    starting.alpha = (w) => w.ai.provide(services[n++]!.provider);
    await setOn("alpha");
    const { id } = await given.alpha!.ai.runs.start(aliceId, { originId: "chat-1", recipe: "answer", request: { question: "Q" } });
    await until(() => services[0]!.calls.length === 1);
    expect(services[0]!.calls[0]!.signal.aborted).toBe(false);

    // Any change of its settings restarts it.
    await setOn("alpha");
    expect(services[0]!.calls[0]!.signal.aborted).toBe(true);
    await engine.idle();
    await until(() => given.alpha!.ai.runs.get(aliceId, id)?.status === "done");
    expect(given.alpha!.ai.runs.get(aliceId, id)).toMatchObject({ result: { text: "From second" }, calls: 2, error: null });
    expect(services.map((s) => s.calls.length)).toEqual([1, 1]);
  });

  it("starts, follows, stops and deletes the runs of a person's conversations, and no others", async () => {
    const a = service("a");
    a.state.held = true;
    starting.alpha = (w) => w.ai.provide(a.provider);
    await setOn("alpha");
    const { runs, fence } = given.alpha!.ai;
    expect(fence).toBe(aiFence);
    const input = { originId: "chat-1", originKey: "message-1", recipe: "answer" as const, request: { question: "Q" } };

    // The origin is always a conversation, whatever is asked; the same message gives the same run.
    const { id, created } = await runs.start(aliceId, { ...input, origin: "automation" } as typeof input);
    expect(created).toBe(true);
    expect(await runs.start(aliceId, input)).toEqual({ id, created: false });
    expect(runs.get(aliceId, id)).toMatchObject({ id, origin: "chat", originId: "chat-1" });
    await expect(runs.start(aliceId, { ...input, originKey: "message-2" })).rejects.toMatchObject({ statusCode: 409, code: "ai_run_busy" });
    await expect(runs.start(aliceId, { ...input, recipe: "nope" as "answer", originKey: null })).rejects.toMatchObject({ statusCode: 400 });

    // Nobody else's.
    expect(runs.get(borisId, id)).toBeNull();
    expect(runs.cancel(borisId, id)).toBe(false);
    expect(runs.delete(borisId, { id })).toBe(0);

    // Never with an API token (a script, an MCP client).
    const scope = { tokenId: "t", name: "Script", workspaceIds: [], readOnly: false };
    await expect(withTokenScope(scope, () => runs.start(aliceId, { ...input, originId: "chat-2" }))).rejects.toMatchObject({
      statusCode: 403,
      code: "token_not_allowed",
    });

    // The run of an automation is out of reach.
    const automation = { userId: aliceId, origin: "automation" as const, originId: "auto-1", recipe: "task", input: {} };
    app.db
      .insert(aiRuns)
      .values({ ...automation, id: "auto-run", status: "queued", notBefore: new Date(Date.now() + 3600_000) })
      .run();
    expect(runs.get(aliceId, "auto-run")).toBeNull();
    expect(runs.cancel(aliceId, "auto-run")).toBe(false);
    expect(runs.delete(aliceId, { id: "auto-run" })).toBe(0);
    expect(runs.delete(aliceId, { originId: "auto-1" })).toBe(0);

    await until(() => a.calls.length === 1);
    expect(runs.cancel(aliceId, id)).toBe(true);
    await engine.idle();
    expect(runs.get(aliceId, id)).toMatchObject({ status: "cancelled" });
    expect(runs.cancel(aliceId, id)).toBe(false);

    // Deleting says what to delete: nothing by mistake.
    for (const by of [{}, null, { id: undefined }, { originId: "" }, { all: "yes" }] as unknown[]) {
      expect(() => runs.delete(aliceId, by as { all: true })).toThrow(TypeError);
    }
    a.state.held = false;
    await runs.start(aliceId, { ...input, originId: "chat-2" });
    await engine.idle();
    expect(runs.delete(aliceId, { originId: "chat-1" })).toBe(1);
    expect(runs.get(aliceId, id)).toBeNull();
    expect(runs.delete(aliceId, { all: true })).toBe(1);
    expect(engine.list(aliceId).map((r) => r.id)).toEqual(["auto-run"]);

    // Runs off: none starts.
    await boris.put("/api/admin/settings", { aiRuns: false });
    await expect(runs.start(aliceId, { ...input, originId: "chat-3" })).rejects.toMatchObject({ statusCode: 404 });
    await engine.stop();
    await expect(runs.start(aliceId, { ...input, originId: "chat-3" })).rejects.toMatchObject({ statusCode: 409, code: "ai_unavailable" });
  });
});
