import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { databaseViews, pages } from "../src/db/schema.js";
import { openDb } from "../src/db/index.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";

/**
 * Views with a condition that names a row, in the sync of the desktop app. Up to 6.2.3 one whose row was in the trash was refused, and
 * with it everything else of its space, for good.
 */

const TOKEN = "desktop-token-0123456789-0123456789";

let server: FastifyInstance;
let serverUrl: string;
let local: FastifyInstance;
let onServer: Client;
let onLocal: Client;
let ws: string;

beforeEach(async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-sync-server-"));
  server = await buildApp({
    db: openDb(":memory:"),
    config: loadConfig({ APP_SECRET: "server-secret-0123456789", DATA_DIR: dataDir, DEMO_PAGE: "false", UPDATE_CHECK: "false", APP_URL: "http://127.0.0.1:1" }),
  });
  serverUrl = await server.listen({ port: 0, host: "127.0.0.1" });
  onServer = await setupAdmin(server);
  local = await makeApp(undefined, { WHISPMIND_DESKTOP_TOKEN: TOKEN, APP_URL: "http://127.0.0.1:45678" });
  onLocal = new Client(local);
  const ticket = (await local.inject({ method: "POST", url: "/api/desktop/ticket", headers: { "x-whispmind-desktop-token": TOKEN } })).json().ticket;
  await onLocal.get(`/api/desktop/session?ticket=${ticket}`);
  ws = await newSpace("Home");
});

afterEach(async () => {
  await server.close();
  await local.close();
  vi.restoreAllMocks();
});

const newSpace = async (name: string) => (await onServer.post("/api/workspaces", { name })).json().workspace.id as string;

/** Links spaces as their user would: consent page on the server, back to the app with a code. */
async function link(...workspaceIds: string[]) {
  const url = new URL((await onLocal.post("/api/desktop/sync/link", { serverUrl })).json().authorizeUrl);
  const consent = await onServer.post("/api/oauth/authorize", {
    clientId: url.searchParams.get("client_id"),
    redirectUri: url.searchParams.get("redirect_uri"),
    codeChallenge: url.searchParams.get("code_challenge"),
    state: url.searchParams.get("state"),
    workspaceIds,
    readOnly: false,
  });
  const back = new URL(consent.json().redirectUrl);
  expect((await onLocal.get(back.pathname + back.search)).headers.location).toBe("/sync?linked=1");
}
/** One round of a space, and the error it ended with. */
const round = async (space = ws): Promise<string | null> =>
  ((await onLocal.post(`/api/desktop/sync/${space}/now`)).json().links as { workspaceId: string; lastError: string | null }[]).find((l) => l.workspaceId === space)!.lastError;

const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  expect(res.statusCode, res.body).toBe(200);
  return res;
};
interface Base {
  id: string;
  view: string;
  relation: string;
}
/** A database whose rows link to those of `target`, on one side. */
async function linkedTo(c: Client, target: string, space = ws): Promise<Base> {
  const { id, views } = ok(await c.post("/api/databases", { workspaceId: space, title: "Tasks" })).json().database;
  const property = ok(await c.post(`/api/databases/${id}/properties`, { name: "Project", type: "relation", config: { databaseId: target } })).json().property;
  return { id, view: views[0].id, relation: property.id };
}
const database = async (c: Client, space = ws) => ok(await c.post("/api/databases", { workspaceId: space, title: "Projects" })).json().database.id as string;
const rowIn = async (c: Client, databaseId: string, title: string, values = {}) => ok(await c.post(`/api/databases/${databaseId}/rows`, { title, values })).json().row.id as string;
const naming = (base: Base, row: string) => [{ propertyId: base.relation, operator: "contains_id", value: row }];
const filterOn = async (c: Client, base: Base, row: string) => ok(await c.patch(`/api/databases/${base.id}/views/${base.view}`, { config: { filters: naming(base, row) } }));
const viewIn = (app: FastifyInstance, id: string) => app.db.select({ name: databaseViews.name, config: databaseViews.config }).from(databaseViews).where(eq(databaseViews.id, id)).get();
const titleIn = (app: FastifyInstance, id: string) => app.db.select({ title: pages.title }).from(pages).where(eq(pages.id, id)).get()?.title;
const shown = async (c: Client, base: Base) => {
  const res = await c.post(`/api/databases/${base.id}/query`, { viewId: base.view });
  return res.statusCode === 200 ? (res.json().rows as { title: string }[]).map((r) => r.title) : (res.json().error as string);
};
const forGood = async (c: Client, id: string) => {
  ok(await c.delete(`/api/pages/${id}`));
  ok(await c.delete(`/api/pages/${id}/permanent`));
};

describe("a view filtered on a row that is in the trash", () => {
  it("comes along as it is when the space is linked, and works on both sides once the row is restored", async () => {
    const projects = await database(onServer);
    const tasks = await linkedTo(onServer, projects);
    const garden = await rowIn(onServer, projects, "Garden");
    await rowIn(onServer, tasks.id, "Dig", { [tasks.relation]: [garden] });
    await rowIn(onServer, tasks.id, "Read");
    await filterOn(onServer, tasks, garden);
    ok(await onServer.delete(`/api/pages/${garden}`));

    await link(ws);
    expect(await round()).toBeNull();
    expect(viewIn(local, tasks.view)!.config).toEqual({ filters: naming(tasks, garden) });
    expect([await shown(onServer, tasks), await shown(onLocal, tasks)]).toEqual(["unavailable_relation_reference", "unavailable_relation_reference"]);

    ok(await onServer.post(`/api/pages/${garden}/restore`));
    expect(await round()).toBeNull();
    expect([await shown(onServer, tasks), await shown(onLocal, tasks)]).toEqual([["Dig"], ["Dig"]]);
  });

  it("stops no round once it is changed, on either side, and can be repaired or deleted from the computer", async () => {
    const projects = await database(onServer);
    const tasks = await linkedTo(onServer, projects);
    const [garden, house] = [await rowIn(onServer, projects, "Garden"), await rowIn(onServer, projects, "House")];
    await filterOn(onServer, tasks, garden);
    await link(ws);
    ok(await onServer.delete(`/api/pages/${garden}`));

    ok(await onServer.patch(`/api/databases/${tasks.id}/views/${tasks.view}`, { name: "In the garden" }));
    const page = await onServer.createPage(ws, "Written later");
    expect(await round()).toBeNull();
    expect([viewIn(local, tasks.view)!.name, titleIn(local, page)]).toEqual(["In the garden", "Written later"]);

    ok(await onLocal.patch(`/api/databases/${tasks.id}/views/${tasks.view}`, { name: "Outside" }));
    expect(await round()).toBeNull();
    expect(viewIn(server, tasks.view)).toEqual({ name: "Outside", config: { filters: naming(tasks, garden) } });

    await filterOn(onLocal, tasks, house);
    expect(await round()).toBeNull();
    expect(viewIn(server, tasks.view)!.config).toEqual({ filters: naming(tasks, house) });

    const second = ok(await onLocal.post(`/api/databases/${tasks.id}/views`, { name: "Second", type: "table" })).json().view.id;
    ok(await onLocal.delete(`/api/pages/${house}`));
    ok(await onLocal.delete(`/api/databases/${tasks.id}/views/${tasks.view}`));
    expect(await round()).toBeNull();
    expect([viewIn(server, tasks.view), viewIn(server, second)?.name]).toEqual([undefined, "Second"]);
  });

  it("comes along also when the row, or the whole database it was in, is deleted for good", async () => {
    const [projects, places] = [await database(onServer), await database(onServer)];
    const [tasks, trips] = [await linkedTo(onServer, projects), await linkedTo(onServer, places)];
    const [garden, sea] = [await rowIn(onServer, projects, "Garden"), await rowIn(onServer, places, "Sea")];
    await filterOn(onServer, tasks, garden);
    await filterOn(onServer, trips, sea);
    await forGood(onServer, garden);
    await forGood(onServer, places);

    await link(ws);
    expect(await round()).toBeNull();
    expect(viewIn(local, tasks.view)!.config).toEqual({ filters: naming(tasks, garden) });
    expect(viewIn(local, trips.view)!.config).toEqual({ filters: naming(trips, sea) });

    // Also when all of it happens between two rounds of a computer that was offline.
    const boat = await rowIn(onLocal, projects, "Boat");
    await filterOn(onLocal, tasks, boat);
    expect(await round()).toBeNull();
    ok(await onLocal.patch(`/api/databases/${tasks.id}/views/${tasks.view}`, { name: "On the water" }));
    await forGood(onLocal, projects);
    const page = await onLocal.createPage(ws, "Written last");
    expect(await round()).toBeNull();
    expect([viewIn(server, tasks.view)!.name, titleIn(server, projects), titleIn(server, page)]).toEqual(["On the water", undefined, "Written last"]);
  });

  it("may name a row that comes with a later part of the same round", async () => {
    await link(ws);
    const projects = await database(onLocal);
    const tasks = await linkedTo(onLocal, projects);
    // More than one part of a round holds, and the view is in the first one.
    let last = "";
    for (let i = 0; i < 110; i++) last = await rowIn(onLocal, projects, `Project ${i}`);
    await filterOn(onLocal, tasks, last);
    expect(await round()).toBeNull();
    expect(viewIn(server, tasks.view)!.config).toEqual({ filters: naming(tasks, last) });
    expect(await shown(onServer, tasks)).toEqual([]);
  });
});

describe("a view filtered on a row of another space", () => {
  it("stays where it is, and everything else of its space comes along", async () => {
    const work = await newSpace("Work");
    const elsewhere = await database(onServer, work);
    const secret = await rowIn(onServer, elsewhere, "Secret");
    const tasks = await linkedTo(onServer, elsewhere);
    const row = await rowIn(onServer, tasks.id, "Dig");
    await filterOn(onServer, tasks, secret);

    const pulled = ok(await onServer.get(`/api/sync/${ws}/changes?since=0&relationIdentityFilters=1`));
    expect(pulled.body).not.toContain(secret);
    await link(ws);
    expect(await round()).toBeNull();
    expect([viewIn(local, tasks.view), titleIn(local, row)]).toEqual([undefined, "Dig"]);

    // Its row in the trash there makes no difference.
    ok(await onServer.delete(`/api/pages/${secret}`));
    ok(await onServer.patch(`/api/databases/${tasks.id}/views/${tasks.view}`, { name: "Changed" }));
    expect(ok(await onServer.get(`/api/sync/${ws}/changes?since=0&relationIdentityFilters=1`)).body).not.toContain(secret);
    expect(await round()).toBeNull();
  });

  it("isn't sent from the computer either, which goes on sending the rest", async () => {
    const work = await newSpace("Work");
    const elsewhere = await database(onServer, work);
    const secret = await rowIn(onServer, elsewhere, "Secret");
    await link(ws, work);
    const tasks = await linkedTo(onLocal, elsewhere);
    await filterOn(onLocal, tasks, secret);
    const page = await onLocal.createPage(ws, "Written last");
    expect(await round()).toBeNull();
    expect([viewIn(server, tasks.view), titleIn(server, tasks.id), titleIn(server, page)]).toEqual([undefined, "Tasks", "Written last"]);
    // Once it names a row of its own space, it goes.
    const own = await database(onLocal);
    const other = await linkedTo(onLocal, own);
    await filterOn(onLocal, other, await rowIn(onLocal, own, "Garden"));
    ok(await onLocal.patch(`/api/databases/${tasks.id}/views/${tasks.view}`, { config: { filters: [] } }));
    expect(await round()).toBeNull();
    expect(viewIn(server, tasks.view)!.config).toEqual({ filters: [] });
  });

  it("is left as it is by a push, with the rest of the push taken", async () => {
    const work = await newSpace("Work");
    const elsewhere = await database(onServer, work);
    const secret = await rowIn(onServer, elsewhere, "Secret");
    const projects = await database(onServer);
    const [hidden, tasks] = [await linkedTo(onServer, elsewhere), await linkedTo(onServer, projects)];
    const garden = await rowIn(onServer, projects, "Garden");
    await filterOn(onServer, tasks, garden);
    const pulled = ok(await onServer.get(`/api/sync/${ws}/changes?since=0&relationIdentityFilters=1`)).json().changes as { entity: string; id: string; data: Record<string, unknown> }[];
    await filterOn(onServer, hidden, secret);
    const of = (id: string, data: object) => {
      const change = pulled.find((c) => c.id === id)!;
      return { ...change, data: { ...change.data, syncClock: Date.now() + 10_000, ...data } };
    };
    const push = (...changes: object[]) => onServer.post(`/api/sync/${ws}/push`, { peer: "computer-0002", relationIdentityFilters: true, changes });
    const renamed = () => {
      const change = pulled.find((c) => c.id === tasks.id)!;
      const at = Date.now() + 20_000;
      const title = randomUUID();
      return { title, change: { ...change, data: { ...change.data, title, fieldClock: { ...(change.data.fieldClock as object), title: at } } } };
    };
    const before = [viewIn(server, hidden.view), viewIn(server, tasks.view)];
    // Written over, deleted, without the row it named, and with one of another space.
    for (const refused of [
      of(hidden.view, { config: { filters: [] } }),
      { entity: "view", id: hidden.view, deleted: true },
      of(tasks.view, { config: { filters: [{ ...naming(tasks, garden)[0], value: null }] } }),
      of(tasks.view, { config: { filters: naming(tasks, secret) } }),
    ]) {
      const { title, change } = renamed();
      const res = await push(refused, change);
      expect(res.statusCode, res.body).toBe(200);
      expect([viewIn(server, hidden.view), viewIn(server, tasks.view)]).toEqual(before);
      expect(titleIn(server, tasks.id)).toBe(title);
    }
    // Nor while the database is locked.
    ok(await onServer.patch(`/api/pages/${tasks.id}`, { locked: true }));
    expect((await push(of(tasks.view, { name: "Other" }))).statusCode).toBe(200);
    expect(viewIn(server, tasks.view)).toEqual(before[1]);
  });
});
