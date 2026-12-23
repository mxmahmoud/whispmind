import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { builtinPluginsDir } from "../src/plugins.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/** A route of each kind: for signed-in people, one that checks the page itself, and a public one. */
const SERVER = `
export function activate(whispmind) {
  whispmind.route("GET", "/me", ({ user }) => ({ role: user.role }));
  whispmind.route("POST", "/notes", ({ body }) => ({ got: body }));
  whispmind.route("GET", "/pages/:pageId", ({ user, params }) => {
    const role = whispmind.pages.role(user.id, params.pageId);
    if (!role) throw new whispmind.HttpError(404, "no_page", "No such page.");
    return { role };
  });
  whispmind.route("GET", "/status", () => ({ up: true }), { public: true });
}
`;

function writePlugin(dataDir: string, id: string, manifest: Record<string, unknown>) {
  const dir = path.join(dataDir, "plugins", id);
  fs.mkdirSync(path.join(dir, "assets"), { recursive: true });
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ id, version: "1.0.0", server: "server.js", client: "client.js", ...manifest }));
  fs.writeFileSync(path.join(dir, "server.js"), SERVER);
  fs.writeFileSync(path.join(dir, "client.js"), "export function activate() {}");
  fs.writeFileSync(path.join(dir, "assets", "style.css"), "p { color: teal }");
}

let app: FastifyInstance;
let dataDir: string;
let boris: Client;
let alice: Client;
let gina: Client;
/** A page shared with Gina, as an editor, and one of the same space that isn't. */
let shared: string;
let secret: string;

beforeEach(async () => {
  app = await makeApp((dir) => {
    dataDir = dir;
    writePlugin(dataDir, "closed", { name: { en: "Closed", fr: "Fermé" } });
    writePlugin(dataDir, "open", { name: "Ouvert", guests: true });
    writePlugin(dataDir, "bad_guests", { name: "Bad", guests: "yes" });
    writePlugin(dataDir, "bad_tie", { name: "Bad", settings: [{ key: "url", label: "URL", type: "text", tiedTo: ["url"] }] });
    writePlugin(dataDir, "bad_tie_key", { name: "Bad", settings: [{ key: "key", label: "Key", type: "password", tiedTo: ["nope"] }] });
  });
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  const ws = (await boris.post("/api/workspaces", { name: "Équipe" })).json().workspace.id as string;
  await boris.put(`/api/workspaces/${ws}/members`, { userId: await alice.id(), role: "editor" });
  shared = await boris.createPage(ws, "Projet client");
  secret = await boris.createPage(ws, "Budget interne");
  gina = await inviteGuest(shared);
});

afterEach(() => app.close());

/** Invites Gina as a guest on the page, as an editor, and makes her account. */
async function inviteGuest(pageId: string) {
  const res = await boris.post(`/api/pages/${pageId}/guests`, { email: "gina@dehors.fr", role: "editor" });
  expect(res.statusCode, res.body).toBe(200);
  const token = res.json().url.split("/invite/")[1];
  const guest = new Client(app);
  const accepted = await guest.post(`/api/invitations/${token}/accept`, { name: "Gina", email: "gina@dehors.fr", password: "gina-password", locale: "fr" });
  expect(accepted.json().user.role).toBe("guest");
  return guest;
}

const enable = async (id: string, values?: Record<string, unknown>) =>
  expect((await boris.patch(`/api/admin/plugins/${id}`, { enabled: true, ...(values ? { values } : {}) })).statusCode).toBe(200);

const refused = (res: { statusCode: number; json: () => any }, plugin?: string) => {
  expect(res.statusCode).toBe(403);
  expect(res.json().error).toBe("guest_forbidden");
  if (plugin) expect(res.json().message).toBe(`Les invités ne peuvent pas utiliser le plugin «\u00a0${plugin}\u00a0».`);
};

/**
 * Gina's POST whose body is held back: once this returns, the request has gone through the hooks that come before the
 * body (or was refused there). `send()` sends the body and gives the answer.
 */
async function heldPost(url: string, body: unknown) {
  let reading!: () => void;
  const read = new Promise<void>((resolve) => (reading = resolve));
  const stream = new Readable({ read: () => reading() });
  const json = JSON.stringify(body);
  const response = app.inject({
    method: "POST",
    url,
    headers: { cookie: gina.cookie, "content-type": "application/json", "content-length": String(Buffer.byteLength(json)) },
    payload: stream,
  });
  await Promise.race([read, response]);
  return {
    send: () => {
      stream.push(json);
      stream.push(null);
      return response;
    },
  };
}

describe("plugins and guests", () => {
  it("refuses guests the routes of a plugin whose manifest doesn't let them in, public ones aside", async () => {
    await enable("closed");
    refused(await gina.get("/api/plugins/closed/me"), "Fermé");
    refused(await gina.post("/api/plugins/closed/notes", { text: "note" }), "Fermé");
    refused(await gina.get(`/api/plugins/closed/pages/${shared}`), "Fermé");
    // Spelled with escapes, it is the same route.
    refused(await gina.get("/api/plugins/closed/%6De"));
    expect([403, 404]).toContain((await gina.get("/api/plugins/%63losed/me")).statusCode);
    // A route open to everyone stays open to them; one that doesn't exist is still not found.
    expect((await gina.get("/api/plugins/closed/status")).json()).toEqual({ up: true });
    expect((await gina.get("/api/plugins/closed/nowhere")).statusCode).toBe(404);
    // Members aren't concerned.
    expect((await alice.get("/api/plugins/closed/me")).json()).toEqual({ role: "member" });
    expect((await alice.get(`/api/plugins/closed/pages/${shared}`)).statusCode).toBe(200);
  });

  it("lets guests reach the plugin's own checks when its manifest says guests: true", async () => {
    await enable("open");
    expect((await gina.get("/api/plugins/open/me")).json()).toEqual({ role: "guest" });
    expect((await gina.post("/api/plugins/open/notes", { text: "note" })).json()).toEqual({ got: { text: "note" } });
    expect((await gina.get(`/api/plugins/open/pages/${shared}`)).json()).toEqual({ role: "editor" });
    // The plugin's own check still refuses what isn't shared with her.
    expect((await gina.get(`/api/plugins/open/pages/${secret}`)).statusCode).toBe(404);
    // Signed out, nobody reaches them.
    expect((await new Client(app).get("/api/plugins/open/me")).statusCode).toBe(401);
  });

  it("checks again when the route runs, as the plugin may have come up or changed while the body was on its way", async () => {
    // Off when the request comes in, so there is no route to refuse yet; on once the body has been read.
    let post = await heldPost("/api/plugins/closed/notes", { text: "note" });
    await enable("closed");
    refused(await post.send(), "Fermé");

    // Open to guests when the request comes in; a new version, read before the body was, no longer lets them in.
    await enable("open");
    post = await heldPost("/api/plugins/open/notes", { text: "note" });
    writePlugin(dataDir, "open", { name: "Ouvert", version: "1.0.1" });
    expect((await boris.post("/api/admin/plugins/rescan")).json().updated).toEqual(["open"]);
    refused(await post.send(), "Ouvert");
    expect((await alice.post("/api/plugins/open/notes", { text: "note" })).json()).toEqual({ got: { text: "note" } });
  });

  it("keeps what pages need open to guests: the list of plugins, their code and their files", async () => {
    await enable("closed");
    const list = (await gina.get("/api/plugins")).json().plugins;
    expect(list.find((p: { id: string }) => p.id === "closed").clientUrl).toMatch(/^\/api\/plugins\/closed\/client\.js/);
    expect((await gina.get("/api/plugins/closed/client.js")).statusCode).toBe(200);
    expect((await gina.get("/api/plugins/closed/assets/style.css")).body).toContain("teal");
    expect((await gina.get("/api/plugins/accounts")).statusCode).toBe(200);
  });

  it("refuses a manifest whose guests or tiedTo is wrong", async () => {
    const broken = (await boris.get("/api/admin/plugins")).json().broken as { dir: string; error: string }[];
    const error = (id: string) => broken.find((b) => path.basename(b.dir) === id)?.error ?? "";
    expect(error("bad_guests")).toContain("guests");
    expect(error("bad_tie")).toContain("only a password can be tied to other settings");
    expect(error("bad_tie_key")).toMatch(/nope.{0,4} is not another setting of this plugin/);
    const ids = (await boris.get("/api/admin/plugins")).json().plugins.map((p: { id: string }) => p.id);
    expect(ids).toEqual(expect.arrayContaining(["closed", "open"]));
    expect(ids).not.toContain("bad_guests");
  });
});

describe("bundled plugins and guests", () => {
  const manifest = (id: string) => JSON.parse(fs.readFileSync(path.join(builtinPluginsDir(), id, "manifest.json"), "utf8"));

  it("lets guests use the blocks of shared pages, not the accounts on other services", () => {
    const open = ["assistant", "embed", "map", "qa"];
    const closed = ["caldav", "google_calendar", "nextcloud"];
    for (const id of open) expect(manifest(id).guests, id).toBe(true);
    for (const id of closed) expect(manifest(id).guests, id).toBeUndefined();
    // Ratings has no server routes: its cells are written through the databases' own API.
    expect(manifest("rating").server).toBeUndefined();
    const all = fs.readdirSync(builtinPluginsDir()).filter((d) => fs.existsSync(path.join(builtinPluginsDir(), d, "manifest.json")));
    expect(all.sort()).toEqual([...open, ...closed, "rating"].sort());
  });

  it("refuses guests the calendar syncs and Nextcloud, which use a person's own account", async () => {
    for (const id of ["caldav", "google_calendar", "nextcloud"]) {
      await enable(id);
      expect((await alice.get(`/api/plugins/${id}/status`)).statusCode, id).toBe(200);
      refused(await gina.get(`/api/plugins/${id}/status`));
    }
    refused(await gina.post("/api/plugins/caldav/account", { url: "https://cal.example.org", username: "gina", password: "x" }), "Agenda CalDAV");
    refused(await gina.put("/api/plugins/google_calendar/own-client", { clientId: "id", clientSecret: "secret" }), "Google Agenda");
    refused(await gina.post("/api/plugins/nextcloud/login/password", { login: "gina", password: "x" }), "Nextcloud");
  });

  it("lets the AI assistant decide, with its own setting", async () => {
    await enable("assistant");
    // Its own answer to people who may not use it, not the server's refusal.
    const info = await gina.get("/api/plugins/assistant/info");
    expect(info.statusCode).toBe(200);
    expect(info.json()).toEqual({ available: false });
    expect((await gina.post("/api/plugins/assistant/run", { action: "summarize", text: "Texte", pageId: shared })).json().message).toBe(
      "L'assistant IA est réservé aux membres.",
    );
  });

  it("shows guests the maps of the pages shared with them, and lets them add places", async () => {
    await enable("map");
    const db = (await boris.post("/api/plugins/map/databases", { pageId: shared })).json().databaseId as string;
    const hidden = (await boris.post("/api/plugins/map/databases", { pageId: secret })).json().databaseId as string;
    expect((await gina.get("/api/plugins/map/config")).statusCode).toBe(200);
    const places = await gina.get(`/api/plugins/map/places?db=${db}`);
    expect(places.statusCode, places.body).toBe(200);
    expect(places.json().database.canEdit).toBe(true);
    const added = await gina.post("/api/plugins/map/places", { db, title: "Mont Saint-Michel", lat: 48.636063, lng: -1.511457 });
    expect(added.statusCode, added.body).toBe(200);
    expect((await gina.get(`/api/plugins/map/places?db=${hidden}`)).statusCode).toBe(404);
    expect((await gina.post("/api/plugins/map/databases", { pageId: secret })).statusCode).toBe(403);
  });

  it("gives guests link previews, never of the local network", async () => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end("<html><head><title>Routeur</title></head></html>");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const url = encodeURIComponent(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
    try {
      await enable("embed", { allowPrivateNetworks: true });
      // A member's preview, read on the local network, isn't given to a guest from the cache either.
      expect((await alice.get(`/api/plugins/embed/preview?url=${url}`)).json().title).toBe("Routeur");
      const preview = await gina.get(`/api/plugins/embed/preview?url=${url}`);
      expect(preview.statusCode).toBe(200);
      expect(preview.json()).toMatchObject({ title: "127.0.0.1", description: "", image: null });
    } finally {
      server.close();
    }
  });

  it("lets guests open the test runs of the pages shared with them, and read tickets only then", async () => {
    await enable("qa");
    // No test set she can open yet: no ticket either.
    const none = await gina.get("/api/plugins/qa/tickets?ids=12");
    expect(none.statusCode).toBe(404);
    expect(none.json().error).toBe("qa_no_set");
    const set = (await boris.post("/api/plugins/qa/sets", { pageId: shared })).json().set as { id: string };
    expect((await gina.get(`/api/plugins/qa/sets/${set.id}`)).statusCode).toBe(200);
    expect((await gina.get("/api/plugins/qa/sets")).json().sets.map((s: { id: string }) => s.id)).toEqual([set.id]);
    // Now she gets as far as Azure DevOps (not set up here).
    expect((await gina.get("/api/plugins/qa/tickets?ids=12")).json().error).toBe("qa_ado_off");
    // Members are not concerned.
    expect((await alice.get("/api/plugins/qa/tickets?ids=12")).json().error).toBe("qa_ado_off");
  });
});
