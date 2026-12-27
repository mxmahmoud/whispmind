import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { beforeEach, describe, expect, it } from "vitest";
import { turns } from "./settled";

// What the service worker keeps of the server's answers for offline use, and what it lets go of; and that changes go past
// it. The worker is the one the app ships, run beside a store of copies that is held in memory.

const code = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const PAGE = "/api/pages/p1";
const ASKING = "/api/pages/p1?visit=false";

/** The browser's stores, by their names: each holds answers by their addresses. */
let stores: Map<string, Map<string, Response>>;
/** `between`: the headers of a page with which something else, such as a proxy, answers in the server's place. */
let server: { status: number; reachable: boolean; between?: Record<string, string> };
let on: Record<string, (event: unknown) => void>;
/** Whether the worker takes over from an earlier one at once, without waiting for the open pages to be closed. */
let takesOver: boolean;

const address = (request: Request | string) => new URL(typeof request === "string" ? request : request.url, "http://app").href;
const caches = {
  keys: async () => [...stores.keys()],
  delete: async (name: string) => stores.delete(name),
  open: async (name: string) => {
    const copies = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, copies);
    return {
      keys: async () => [...copies.keys()].map((url) => new Request(url)),
      put: async (request: Request | string, answer: Response) => void copies.set(address(request), answer),
      delete: async (request: Request | string) => copies.delete(address(request)),
    };
  },
  match: async (request: Request | string, { cacheName }: { cacheName?: string } = {}) =>
    [...stores].filter(([name]) => !cacheName || name === cacheName).map(([, copies]) => copies.get(address(request))?.clone()).find(Boolean),
};
/** The addresses kept of the server's answers. */
const kept = () => [...(stores.get("whispmind-api")?.keys() ?? [])].map((url) => url.replace("http://app", ""));

/** Loads the worker, as a browser does after an update. */
async function start() {
  on = {};
  takesOver = false;
  const self = { location: new URL("http://app/"), addEventListener: (name: string, listener: (event: unknown) => void) => (on[name] = listener), skipWaiting: () => void (takesOver = true), clients: { claim: async () => {} } };
  const fetch = async (request: Request | string) => {
    const of = address(request);
    if (!server.reachable) throw new TypeError("Failed to fetch");
    if (server.between) return new Response("<h1>Sign in to the proxy</h1>", { status: server.status, headers: server.between });
    if (!of.includes("/api/")) return new Response(`the page at ${new URL(of).pathname}`, { status: server.status });
    return new Response(JSON.stringify({ page: { title: "Ideas" } }), { status: server.status });
  };
  runInContext(code, createContext({ self, caches, fetch, URL, Response, Headers }));
  let done: Promise<unknown> | undefined;
  on.activate!({ waitUntil: (work: Promise<unknown>) => (done = work) });
  await done;
}

/** The app asks for an address. Null when the worker leaves that to the browser. */
async function ask(path: string, method = "GET"): Promise<Response | null> {
  let answer: Promise<Response> | null = null;
  on.fetch!({ request: new Request(`http://app${path}`, { method }), respondWith: (given: Promise<Response>) => (answer = given) });
  const got = await (answer as Promise<Response> | null);
  // The copy is put away beside the answer.
  await turns();
  return got;
}

beforeEach(() => {
  stores = new Map();
  server = { status: 200, reachable: true };
});

describe("the copies of the server's answers", () => {
  it("hold a page that was opened, which is answered from them without the server", async () => {
    await start();
    expect((await ask(PAGE))?.status).toBe(200);
    expect(kept()).toEqual([PAGE]);
    server.reachable = false;
    const copy = await ask(PAGE);
    expect(copy?.headers.get("x-whispmind-offline")).toBe("1");
    expect(await copy?.json()).toEqual({ page: { title: "Ideas" } });
  });

  it("don't hold what an open page asks about itself: only the server knows how it stands now", async () => {
    await start();
    await ask(PAGE);
    expect(await ask(ASKING)).toBeNull();
    expect(kept()).toEqual([PAGE]);
  });

  it.each([
    ["a row looked at beside its table", "/api/databases/d1/views/v1/rows/r1/preview"],
    ["the same with a slash at the end", "/api/databases/d1/views/v1/rows/r1/preview/"],
    ["the live events", "/api/events"],
    ["whether the server is well", "/api/health"],
    ["what a search found", "/api/search?q=ideas"],
    ["the pictures found for a cover", "/api/covers/search?q=sea"],
    ["the addresses found for the map", "/api/plugins/map/search?q=Main%20Street%205"],
    ["what lies at a point of the map", "/api/plugins/map/reverse?lat=48.86&lng=2.29"],
    ["the files found on another server", "/api/plugins/nextcloud/search?q=contract"],
    ["the search of a plugin added later", "/api/plugins/my_plugin/search/?q=ideas"],
    ["the person looked up by e-mail", "/api/users/lookup?email=anna%40example.org"],
    ["the synced blocks found", "/api/synced-blocks?q=ideas"],
    ["the synced blocks offered before anything is typed", "/api/synced-blocks?q="],
    ["what a visitor searched on a public page", "/api/public/x/search?q=ideas"],
    ["the places found for the weather", "/api/weather/places?q=Main+Street"],
    ["what was searched in the activity log", "/api/admin/audit?q=anna&tz=0"],
    ["where the person is signed in", "/api/auth/sessions"],
    ["a backup", "/api/admin/backup/latest"],
    ["what an import does", "/api/import/i1"],
    ["a page to download", "/api/pages/p1/export"],
    ["a space to download, with a choice", "/api/workspaces/w1/export?format=zip"],
  ])("don't hold %s, which is left to the browser", async (_, path) => {
    await start();
    expect(await ask(path)).toBeNull();
    expect(kept()).toEqual([]);
    // Nor what an earlier version of the worker kept of it.
    stores.set("whispmind-api", new Map([PAGE, path].map((one) => [address(one), new Response("{}")])));
    await start();
    expect(kept()).toEqual([PAGE]);
  });

  it.each([
    "/api/auth/me",
    "/api/databases/d1",
    "/api/databases/d1/views/v1/rows/r1",
    "/api/pages/exports",
    "/api/synced-blocks/b1",
    "/api/plugins",
    "/api/plugins/map/places?db=d1",
    "/api/plugins/map/config",
    "/api/plugins/map/client.js?v=1.1.0",
    "/api/plugins/map/assets/leaflet/leaflet.js",
    "/api/plugins/nextcloud/files?path=%2Fsearch",
    "/api/users",
    "/api/public/x",
    "/api/public/x/pages/search",
    "/api/weather/forecast?latitude=48.86&longitude=2.29",
    "/api/admin/audit/actors",
  ])("hold %s, which looks like one of those", async (path) => {
    await start();
    expect((await ask(path))?.status).toBe(200);
    expect(kept()).toEqual([path]);
  });

  it("hold nothing of a page once the person may no longer open it", async () => {
    await start();
    await ask(PAGE);
    await ask(ASKING);
    server.status = 404;
    await ask(PAGE);
    expect(kept()).toEqual([]);
  });

  it("no longer have the old logo beside them, and keep the rest of the app", async () => {
    stores.set("whispmind-shell-v1", new Map(["/favicon.svg", "/icon-192.png", "/favicon.svg?v=2", "/index.html"].map((path) => [address(path), new Response("")])));
    await start();
    expect([...stores.get("whispmind-shell-v1")!.keys()]).toEqual([address("/favicon.svg?v=2"), address("/index.html")]);
  });

  it("lose what an earlier version of the worker kept of that, and nothing else", async () => {
    const copy = () => new Response("{}");
    stores.set("whispmind-api", new Map([PAGE, ASKING, "/api/pages/p2?visit=false", "/api/workspaces/w1/pages"].map((path) => [address(path), copy()])));
    stores.set("whispmind-shell-v1", new Map([[address("/index.html"), copy()]]));
    stores.set("nootion-api", new Map([[address(PAGE), copy()]]));
    await start();
    expect(kept()).toEqual([PAGE, "/api/workspaces/w1/pages"]);
    expect([...stores.keys()]).toEqual(["whispmind-api", "whispmind-shell-v1"]);
  });

  it.each([
    ["with status 200", 200, {}],
    ["that isn't to be kept", 200, { "cache-control": "no-store" }],
    ["that refuses", 403, {}],
    ["that finds nothing", 404, {}],
  ])("stay as they are when something in between answers with a page of its own %s", async (_, status, headers) => {
    await start();
    await ask(PAGE);
    Object.assign(server, { status, between: { "content-type": "text/html; charset=utf-8", ...headers } });
    // The app sees it, and takes it for no answer (lib/api.ts).
    expect(await (await ask(PAGE))?.text()).toContain("Sign in to the proxy");
    expect(await (await ask("/api/pages/p2"))?.text()).toContain("Sign in to the proxy");
    expect(kept()).toEqual([PAGE]);
    server.reachable = false;
    expect(await (await ask(PAGE))?.json()).toEqual({ page: { title: "Ideas" } });
  });
});

describe("the page of the app that is kept for when the server is away", () => {
  /** A person opens an address of this server in a tab. */
  async function visit(path: string): Promise<string> {
    let answer: Promise<Response> | null = null;
    on.fetch!({ request: { url: `http://app${path}`, method: "GET", mode: "navigate", headers: new Headers() }, respondWith: (given: Promise<Response>) => (answer = given) });
    const got = await answer!;
    await turns();
    return got.type === "error" ? "nothing" : got.text();
  }

  it.each(["/p/secret", "/p/secret/0b6f7c1e-0000-4000-8000-000000000001", "/f/secret", "/form/secret", "/oauth/authorize?client_id=c1"])(
    "is never the one at %s, whose headers forbid what the app needs",
    async (path) => {
      await start();
      await visit("/page/p1");
      expect(await visit(path)).toBe(`the page at ${path.split("?")[0]}`);
      server.reachable = false;
      expect(await visit("/page/p2")).toBe("the page at /page/p1");
    },
  );

  it("doesn't take a public page or a form from the people who only ever open those", async () => {
    await start();
    await visit("/p/secret");
    server.reachable = false;
    expect(await visit("/p/secret")).toBe("the page at /p/secret");
    // The app itself is not answered with it.
    expect(await visit("/")).toBe("nothing");
  });

  it("is the app's for a page of its own whose address only begins alike", async () => {
    await start();
    await visit("/pages");
    server.reachable = false;
    expect(await visit("/p/secret")).toBe("the page at /pages");
  });
});

describe("changes sent to the server", () => {
  const CHANGES = ["POST", "PUT", "PATCH", "DELETE"];
  /** The browser installs the worker, with what it offers for that. Fails when it would give the worker up. */
  async function install(browser: { addRoutes?: (routes: object[]) => Promise<void> }) {
    await start();
    const waitedFor: unknown[] = [];
    on.install!({ waitUntil: (work: unknown) => waitedFor.push(work), ...browser });
    await Promise.all(waitedFor);
  }

  it("don't wait for the worker where the browser can be told so", async () => {
    const routes: object[] = [];
    await install({ addRoutes: async (more) => void routes.push(...more) });
    expect(routes).toEqual(CHANGES.map((requestMethod) => ({ condition: { requestMethod }, source: "network" })));
    expect(takesOver).toBe(true);
  });

  it.each<[string, { addRoutes?: () => Promise<void> }]>([
    ["doesn't know of that", {}],
    ["refuses it", { addRoutes: () => Promise.reject(new TypeError("Not a rule")) }],
    [
      "refuses it at once",
      {
        addRoutes: () => {
          throw new TypeError("Not a rule");
        },
      },
    ],
  ])("are left to the browser, by a worker that is installed all the same, where that %s", async (_, browser) => {
    await install(browser);
    expect(takesOver).toBe(true);
    for (const method of CHANGES) expect(await ask(PAGE, method)).toBeNull();
    expect(kept()).toEqual([]);
    expect((await ask(PAGE))?.status).toBe(200);
  });
});
