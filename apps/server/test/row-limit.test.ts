import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { rowLimitOf, type DatabaseData } from "@whispmind/shared";
import { Client, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let admin: Client;
let ws: string;

beforeEach(async () => {
  app = await makeApp();
  admin = await setupAdmin(app);
  ws = await admin.personalWorkspace();
});

const database = async () => (await admin.post("/api/databases", { workspaceId: ws, parentId: null, title: "Items" })).json().database as DatabaseData;

describe("view row limits", () => {
  it("leaves existing views unlimited and validates explicit limits", async () => {
    const d = await database();
    const path = `/api/databases/${d.id}/views/${d.views[0]!.id}`;
    expect(d.views[0]!.config).not.toHaveProperty("rowLimit");
    expect(rowLimitOf(d.views[0])).toBeNull();
    for (const body of [
      { configPatch: { rowLimit: 0 } },
      { configPatch: { rowLimit: 501 } },
      { configPatch: { rowLimit: 2.5 } },
      { configPatch: { rowLimit: "10" } },
      { type: "calendar", configPatch: { rowLimit: 10 } },
    ]) expect((await admin.patch(path, body)).statusCode, JSON.stringify(body)).toBe(400);
    expect((await admin.patch(path, { configPatch: { rowLimit: 10 } })).statusCode).toBe(200);
    let view = (await admin.get(`/api/databases/${d.id}`)).json().database.views[0];
    expect(view.config.rowLimit).toBe(10);
    expect(rowLimitOf(view)).toBe(10);
    // Another type keeps the saved limit dormant; whole-config saves of an unchanged limit stay accepted.
    expect((await admin.patch(path, { type: "calendar" })).statusCode).toBe(200);
    view = (await admin.get(`/api/databases/${d.id}`)).json().database.views[0];
    expect(view.config.rowLimit).toBe(10);
    expect(rowLimitOf(view)).toBeNull();
    expect((await admin.patch(path, { config: view.config })).statusCode).toBe(200);
    expect((await admin.patch(path, { type: "board", configPatch: { rowLimit: null } })).statusCode).toBe(200);
    expect(rowLimitOf((await admin.get(`/api/databases/${d.id}`)).json().database.views[0])).toBeNull();
  });

  it("keeps linked views' limits on their own tabs", async () => {
    const d = await database();
    const host = (await admin.post("/api/pages", { workspaceId: ws, parentId: null, title: "Host" })).json().page.id as string;
    const created = await admin.post(`/api/pages/${host}/linked-database-views`, { databaseId: d.id, linkId: "latest", name: "Latest", type: "list", config: { rowLimit: 5 } });
    expect(created.statusCode, created.body).toBe(200);
    expect(created.json().views[0].config.rowLimit).toBe(5);
    expect((await admin.post(`/api/pages/${host}/linked-database-views`, { databaseId: d.id, linkId: "month", type: "calendar", config: { rowLimit: 5 } })).statusCode).toBe(400);
    const tab = await admin.post(`/api/pages/${host}/linked-database-views/tabs`, { databaseId: d.id, linkId: "latest", requestId: "cards", name: "Cards", type: "gallery", config: { rowLimit: 25 } });
    expect(tab.statusCode, tab.body).toBe(200);
    expect((await admin.post(`/api/pages/${host}/linked-database-views/tabs`, { databaseId: d.id, linkId: "latest", requestId: "cal", name: "Cal", type: "calendar", config: { rowLimit: 25 } })).statusCode).toBe(400);
    const update = (body: object) => admin.patch(`/api/pages/${host}/linked-database-views/tabs`, { databaseId: d.id, linkId: "latest", viewId: tab.json().id, ...body });
    expect((await update({ config: { rowLimit: 50 } })).json().config.rowLimit).toBe(50);
    expect((await update({ type: "calendar", config: { rowLimit: 5 } })).statusCode).toBe(400);
    // The source database's own view is unchanged.
    expect((await admin.get(`/api/databases/${d.id}`)).json().database.views[0].config).not.toHaveProperty("rowLimit");
  });
});
