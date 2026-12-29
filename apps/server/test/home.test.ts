import { beforeEach, describe, expect, it } from "vitest";
import { READ_AGAIN_HEADER } from "@whispmind/shared";
import type { FastifyInstance } from "fastify";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
});

const home = async (c: Client) => (await c.get("/api/home")).json().pageId as string;

describe("home page", () => {
  it("is created once, with widgets, and kept out of the tree and the trash", async () => {
    const id = await home(boris);
    expect(await home(boris)).toBe(id);
    const page = (await boris.get(`/api/pages/${id}`)).json().page;
    expect(page).toMatchObject({ title: "Accueil", home: true, role: "full" });
    const json = app.db.$client.prepare("SELECT content_json FROM pages WHERE id = ?").get(id) as { content_json: string };
    expect(JSON.parse(json.content_json).content.map((n: { type: string }) => n.type)).toEqual([
      "recentPages",
      "tasksList",
      "upcomingEvents",
      "favoritesList",
      "paragraph",
    ]);

    const ws = await boris.personalWorkspace();
    const other = await boris.createPage(ws, "Notes");
    expect((await boris.get(`/api/pages/${other}`)).json().page.home).toBe(false);
    const tree = (await boris.get(`/api/workspaces/${ws}/pages`)).json().pages.map((p: { id: string }) => p.id);
    expect(tree).toEqual([other]);
    expect((await boris.delete(`/api/pages/${id}`)).statusCode).toBe(400);
  });

  it("belongs to each user", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    const mine = await home(boris);
    const hers = await home(alice);
    expect(hers).not.toBe(mine);
    expect((await alice.get(`/api/pages/${mine}`)).statusCode).toBe(404);
  });

  it("lists recently visited pages, newest first, without the home page or pages gone", async () => {
    const ws = await boris.personalWorkspace();
    const a = await boris.createPage(ws, "A");
    const b = await boris.createPage(ws, "B");
    const c = await boris.createPage(ws, "C");
    await boris.patch(`/api/pages/${b}`, { cover: "gradient:ocean" });
    for (const id of [a, b, c, await home(boris), a]) {
      await boris.get(`/api/pages/${id}`);
      await new Promise((r) => setTimeout(r, 5));
    }
    // An open page that asks what it may still do hasn't been visited by that.
    expect((await boris.get(`/api/pages/${b}?visit=false`)).json().page).toMatchObject({ title: "B", role: "full" });
    // Nor has one that is read again because somebody else has renamed it.
    expect((await boris.request("GET", `/api/pages/${b}`, undefined, { [READ_AGAIN_HEADER]: "1" })).statusCode).toBe(200);
    let recent = (await boris.get("/api/recent")).json().pages;
    expect(recent.map((p: { title: string }) => p.title)).toEqual(["A", "C", "B"]);
    expect(recent[2]).toMatchObject({ cover: "gradient:ocean", coverPosition: 50 });
    expect(typeof recent[0].visitedAt).toBe("string");

    await boris.delete(`/api/pages/${c}`);
    recent = (await boris.get("/api/recent?limit=1")).json().pages;
    expect(recent.map((p: { title: string }) => p.title)).toEqual(["A"]);
    expect((await boris.get("/api/recent")).json().pages.map((p: { title: string }) => p.title)).toEqual(["A", "B"]);
  });
});

describe("start page", () => {
  const put = (c: Client, pageId: string | null) => c.put("/api/home", { pageId });
  const startOf = (id: string) => app.db.$client.prepare("SELECT start_page_id AS s FROM users WHERE id = ?").get(id) as { s: string | null };

  it("is the personal home until a page is chosen, and says which of the two it is", async () => {
    const personal = await home(boris);
    expect((await boris.get("/api/home")).json()).toEqual({ pageId: personal, personalPageId: personal, custom: false });

    const ws = await boris.personalWorkspace();
    const page = await boris.createPage(ws, "Tableau de bord");
    const set = await put(boris, page);
    expect(set.statusCode, set.body).toBe(200);
    expect(set.json()).toEqual({ pageId: page, personalPageId: personal, custom: true });
    expect((await boris.get("/api/home")).json()).toEqual({ pageId: page, personalPageId: personal, custom: true });
    // The page stays an ordinary one, and the personal home keeps its own rules.
    expect((await boris.get(`/api/pages/${page}`)).json().page.home).toBe(false);
    expect((await boris.get(`/api/pages/${personal}`)).json().page.home).toBe(true);

    const back = await put(boris, null);
    expect(back.json()).toEqual({ pageId: personal, personalPageId: personal, custom: false });
    expect(startOf(await boris.id()).s).toBeNull();
  });

  it("can be a database, and choosing the personal home again means no choice", async () => {
    const ws = await boris.personalWorkspace();
    const personal = await home(boris);
    const database = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Suivi" })).json().database.id as string;
    expect((await put(boris, database)).json()).toMatchObject({ pageId: database, custom: true });
    expect((await put(boris, personal)).json()).toEqual({ pageId: personal, personalPageId: personal, custom: false });
    expect(startOf(await boris.id()).s).toBeNull();
  });

  it("refuses templates, rows and unknown pages, and keeps the earlier choice", async () => {
    const ws = await boris.personalWorkspace();
    const keep = await boris.createPage(ws, "Garder");
    await put(boris, keep);
    const template = await boris.createPage(ws, "Modèle");
    await boris.patch(`/api/pages/${template}`, { template: true });
    const refused = await put(boris, template);
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe("not_a_start_page");

    const database = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Suivi" })).json().database.id as string;
    const row = (await boris.post(`/api/databases/${database}/rows`, { values: {} })).json().row.id as string;
    expect((await put(boris, row)).json().error).toBe("not_a_start_page");

    expect((await put(boris, "00000000-0000-4000-8000-000000000000")).statusCode).toBe(404);
    expect((await boris.put("/api/home", {})).statusCode).toBe(400);
    expect((await boris.put("/api/home", { pageId: 12 })).statusCode).toBe(400);
    expect((await boris.put("/api/home", { pageId: "" })).statusCode).toBe(400);
    expect((await boris.get("/api/home")).json()).toMatchObject({ pageId: keep, custom: true });
  });

  it("is refused for a page in the trash, and for a page nobody shared with the person", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    const ws = await boris.personalWorkspace();
    const private_ = await boris.createPage(ws, "Privé");
    const refused = await put(alice, private_);
    // As for any page nobody shared: it is not found, so its existence stays unknown.
    expect(refused.statusCode).toBe(404);
    expect(refused.json().error).toBe("not_found");

    const gone = await boris.createPage(ws, "Corbeille");
    await boris.delete(`/api/pages/${gone}`);
    expect((await put(boris, gone)).statusCode).toBe(404);
    expect((await boris.get("/api/home")).json().custom).toBe(false);
  });

  it("can be a page that someone shared, at any level, and falls back when the access goes", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    const ws = await boris.personalWorkspace();
    const shared = await boris.createPage(ws, "Partagée");
    const aliceId = await alice.id();
    expect((await boris.put(`/api/pages/${shared}/shares`, { userId: aliceId, role: "viewer" })).statusCode).toBe(200);
    const personal = await home(alice);
    expect((await put(alice, shared)).json()).toEqual({ pageId: shared, personalPageId: personal, custom: true });

    expect((await boris.delete(`/api/pages/${shared}/shares/${aliceId}`)).statusCode).toBe(200);
    expect((await alice.get("/api/home")).json()).toEqual({ pageId: personal, personalPageId: personal, custom: false });
    // The choice is kept, so it works again when the access comes back.
    expect(startOf(aliceId).s).toBe(shared);
    await boris.put(`/api/pages/${shared}/shares`, { userId: aliceId, role: "viewer" });
    expect((await alice.get("/api/home")).json()).toMatchObject({ pageId: shared, custom: true });
  });

  it("falls back to the personal home when the page is trashed, made a template or deleted, and returns with the page", async () => {
    const ws = await boris.personalWorkspace();
    const page = await boris.createPage(ws, "Départ");
    const personal = await home(boris);
    await put(boris, page);

    await boris.delete(`/api/pages/${page}`);
    expect((await boris.get("/api/home")).json()).toEqual({ pageId: personal, personalPageId: personal, custom: false });
    expect((await boris.post(`/api/pages/${page}/restore`)).statusCode).toBe(200);
    expect((await boris.get("/api/home")).json()).toMatchObject({ pageId: page, custom: true });

    await boris.patch(`/api/pages/${page}`, { template: true });
    expect((await boris.get("/api/home")).json()).toMatchObject({ pageId: personal, custom: false });
    await boris.patch(`/api/pages/${page}`, { template: false });
    expect((await boris.get("/api/home")).json()).toMatchObject({ pageId: page, custom: true });

    // Deleted for good: the choice is cleared with the page.
    await boris.delete(`/api/pages/${page}`);
    expect((await boris.delete(`/api/pages/${page}/permanent`)).statusCode).toBe(200);
    expect(startOf(await boris.id()).s).toBeNull();
    expect((await boris.get("/api/home")).json()).toMatchObject({ pageId: personal, custom: false });
  });

  it("belongs to each person", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    const ws = await boris.personalWorkspace();
    const page = await boris.createPage(ws, "À moi");
    await put(boris, page);
    expect((await alice.get("/api/home")).json().custom).toBe(false);
    expect((await boris.get("/api/home")).json().custom).toBe(true);
  });

  it("is refused to guests, and to personal tokens", async () => {
    const ws = (await boris.post("/api/workspaces", { name: "Équipe" })).json().workspace.id as string;
    const page = await boris.createPage(ws, "Projet client");
    const invited = await boris.post(`/api/pages/${page}/guests`, { email: "gina@dehors.fr", role: "editor" });
    const gina = new Client(app);
    const accepted = await gina.post(`/api/invitations/${invited.json().url.split("/invite/")[1]}/accept`, {
      name: "Gina",
      email: "gina@dehors.fr",
      password: "gina-password",
      locale: "fr",
    });
    expect(accepted.json().user.role).toBe("guest");
    for (const res of [await put(gina, page), await put(gina, null), await gina.get("/api/home")]) {
      expect(res.statusCode).toBe(403);
      expect(res.json().error).toBe("guest_forbidden");
    }

    const token = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null })).json().token as string;
    const headers = { authorization: `Bearer ${token}` };
    const script = new Client(app);
    expect((await script.request("GET", "/api/home", undefined, headers)).statusCode).toBe(403);
    const viaToken = await script.request("PUT", "/api/home", { pageId: page }, headers);
    expect(viaToken.statusCode).toBe(403);
    expect((await boris.get("/api/home")).json().custom).toBe(false);
  });
});
