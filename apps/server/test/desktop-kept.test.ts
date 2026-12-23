import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDb } from "../src/db/index.js";
import { attachments, commentThreads, pages } from "../src/db/schema.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";

// The server moves a page and a database to another space while a computer adds a row to the database, and a synced block to the page and
// to a row of it. The server doesn't take them (docs/DESKTOP.md): they stay on the computer, in the space they were written in, and are
// shown there where they were added. What is done to the page and the database on the computer has to leave them there.
const TOKEN = "desktop-token-0123456789-0123456789";

let server: FastifyInstance;
let local: FastifyInstance;
let onServer: Client;
let onLocal: Client;
/** Both on the server too, moved from "Projects" to "People". */
let projects: string;
let people: string;
let plans: string;
let tasks: string;
let known: string;
/** Only on the computer, in "Projects": a row of the database, and the hidden pages of the synced blocks in the page and in the known row. */
let row: string;
let block: string;
let rowBlock: string;

const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  expect(res.statusCode, res.body).toBe(200);
  return res;
};
const newSpace = async (name: string) => ok(await onServer.post("/api/workspaces", { name })).json().workspace.id as string;
const syncNow = async (ws: string) => expect(ok(await onLocal.post(`/api/desktop/sync/${ws}/now`)).json().links[0].lastError).toBeNull();
const syncAll = async () => {
  for (let i = 0; i < 2; i++) for (const ws of [people, projects]) await syncNow(ws);
};
const stored = (app: FastifyInstance, id: string) => app.db.select().from(pages).where(eq(pages.id, id)).get();
/** The space, the parent and the trash of the three, as an instance has them stored. */
const keptIn = (app: FastifyInstance) =>
  [row, block, rowBlock].map((id) => {
    const page = stored(app, id);
    return page && { space: page.workspaceId, parent: page.parentId, trashed: page.deletedAt !== null };
  });
const kept = () => [tasks, plans, known].map((parent) => ({ space: projects, parent, trashed: false }));
const comments = async (page: string) =>
  (ok(await onLocal.get(`/api/pages/${page}/comments`)).json().threads as { comments: { body: string }[] }[]).flatMap((thread) => thread.comments.map((c) => c.body));

/** Links the spaces as the person would: the server's page of consent, and back to the app with a code. */
async function link(...workspaceIds: string[]) {
  const address = new URL(ok(await onLocal.post("/api/desktop/sync/link", { serverUrl: await server.listen({ port: 0, host: "127.0.0.1" }) })).json().authorizeUrl);
  const asked = (name: string) => address.searchParams.get(name);
  const consent = await onServer.post("/api/oauth/authorize", {
    clientId: asked("client_id"),
    redirectUri: asked("redirect_uri"),
    codeChallenge: asked("code_challenge"),
    state: asked("state"),
    workspaceIds,
    readOnly: false,
  });
  const back = new URL(ok(consent).json().redirectUrl);
  expect((await onLocal.get(back.pathname + back.search)).headers.location).toBe("/sync?linked=1");
}

beforeEach(async () => {
  server = await buildApp({
    db: openDb(":memory:"),
    config: loadConfig({
      APP_SECRET: "server-secret-0123456789",
      DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-kept-server-")),
      DEMO_PAGE: "false",
      UPDATE_CHECK: "false",
      APP_URL: "http://127.0.0.1:1",
    }),
  });
  onServer = await setupAdmin(server);
  local = await makeApp(undefined, { WHISPMIND_DESKTOP_TOKEN: TOKEN, APP_URL: "http://127.0.0.1:45678" });
  onLocal = new Client(local);
  const { ticket } = (await local.inject({ method: "POST", url: "/api/desktop/ticket", headers: { "x-whispmind-desktop-token": TOKEN } })).json();
  await onLocal.get(`/api/desktop/session?ticket=${ticket}`);

  [projects, people] = [await newSpace("Projects"), await newSpace("People")];
  plans = await onServer.createPage(projects, "Plans");
  tasks = ok(await onServer.post("/api/databases", { workspaceId: projects, parentId: null, title: "Tasks" })).json().database.id;
  known = ok(await onServer.post(`/api/databases/${tasks}/rows`, { title: "Known row", values: {} })).json().row.id;
  await link(projects, people);
  for (const id of [plans, tasks]) ok(await onServer.post(`/api/pages/${id}/move`, { workspaceId: people, parentId: null }));

  row = ok(await onLocal.post(`/api/databases/${tasks}/rows`, { title: "Added meanwhile", values: {} })).json().row.id;
  /** A synced block with a comment, made in this page. */
  const blockIn = async (page: string, text: string) => {
    const content = [{ type: "paragraph", content: [{ type: "text", text }] }];
    const id = ok(await onLocal.post(`/api/pages/${page}/synced-blocks`, { content })).json().id as string;
    ok(await onLocal.put(`/api/pages/${page}/content`, { content: { type: "doc", content: [{ type: "syncedBlock", attrs: { sourceId: id } }] } }));
    ok(await onLocal.post(`/api/pages/${id}/comments`, { body: `About ${text}` }));
    return id;
  };
  block = await blockIn(plans, "the tent");
  rowBlock = await blockIn(known, "the stove");
  // The new space first: so the pages keep on the computer what was written in them.
  await syncAll();
  await shown();
  expect(keptIn(server)).toEqual([undefined, undefined, undefined]);
});

afterEach(async () => {
  await server.close();
  await local.close();
});

/** On the computer all three are where they were added, and the pages show them. */
async function shown() {
  expect(keptIn(local)).toEqual(kept());
  const { rows } = ok(await onLocal.get(`/api/databases/${tasks}`)).json().database as { rows: { title: string }[] };
  expect(rows.map((r) => r.title).sort()).toEqual(["Added meanwhile", "Known row"]);
  expect([await comments(plans), await comments(known)]).toEqual([["About the tent"], ["About the stove"]]);
  for (const [id, parentId] of [[row, tasks], [block, plans], [rowBlock, known]]) expect(ok(await onLocal.get(`/api/pages/${id}`)).json().page).toMatchObject({ parentId });
  for (const [page, text] of [[plans, "the tent"], [known, "the stove"]]) expect(ok(await onLocal.get(`/api/pages/${page}/content`)).json().markdown).toContain(text);
}

describe("what a computer keeps in a page and a database that the server moved to another space", () => {
  it("is there again when they are put in the trash on the computer and restored", async () => {
    for (const id of [tasks, plans]) ok(await onLocal.delete(`/api/pages/${id}`));
    expect(keptIn(local)).toEqual(kept());
    for (const id of [tasks, plans]) expect((await onLocal.get(`/api/pages/${id}`)).statusCode).toBe(404);
    for (const id of [tasks, plans]) ok(await onLocal.post(`/api/pages/${id}/restore`));
    await shown();
    // The server is told of the trash and of the way back, and of nothing else.
    await syncAll();
    await shown();
    expect(keptIn(server)).toEqual([undefined, undefined, undefined]);
    for (const id of [tasks, plans]) expect(stored(server, id)).toMatchObject({ workspaceId: people, parentId: null, deletedAt: null });
  });

  it("is there again too when the server hears of the trash before they are restored", async () => {
    for (const id of [tasks, plans]) ok(await onLocal.delete(`/api/pages/${id}`));
    await syncAll();
    for (const id of [tasks, plans]) expect(stored(server, id)!.deletedAt).not.toBeNull();
    for (const id of [tasks, plans]) ok(await onServer.post(`/api/pages/${id}/restore`));
    await syncAll();
    await shown();
  });

  it("stays in a row that is removed from its database and restored", async () => {
    ok(await onLocal.post(`/api/databases/${tasks}/rows/delete`, { ids: [known] }));
    expect(keptIn(local)).toEqual(kept());
    ok(await onLocal.post(`/api/pages/${known}/restore`));
    await shown();
  });

  it("can be put in the trash and restored by itself", async () => {
    ok(await onLocal.post(`/api/databases/${tasks}/rows/delete`, { ids: [row] }));
    expect(keptIn(local)[0]).toEqual({ space: projects, parent: tasks, trashed: true });
    ok(await onLocal.post(`/api/pages/${row}/restore`));
    await shown();
  });

  it("isn't deleted for good with them: it goes to the top of its own space, and reaches the server there", async () => {
    for (const id of [tasks, plans]) ok(await onLocal.delete(`/api/pages/${id}`));
    expect(keptIn(local)).toEqual(kept());
    for (const id of [tasks, plans]) ok(await onLocal.delete(`/api/pages/${id}/permanent`));
    expect([plans, tasks, known].map((id) => stored(local, id))).toEqual([undefined, undefined, undefined]);
    const top = [1, 2, 3].map(() => ({ space: projects, parent: null, trashed: false }));
    expect(keptIn(local)).toEqual(top);
    await syncAll();
    expect([keptIn(local), keptIn(server)]).toEqual([top, top]);
    // The people of that space find the row by a search, and the words of the blocks are stored there.
    const found = ok(await onServer.get("/api/search?q=meanwhile")).json().results as { id: string }[];
    expect(found.map((r) => r.id)).toContain(row);
    expect([block, rowBlock].map((id) => stored(server, id)!.contentText!.trim())).toEqual(["the tent", "the stove"]);
    // On the computer their comments are still with them.
    expect([await comments(block), await comments(rowBlock)]).toEqual([["About the tent"], ["About the stove"]]);
  });

  it("then reaches the server as a page alone: its files, comments and subpages, left out before, stay on the computer", async () => {
    const lists = ok(await onServer.post("/api/databases", { workspaceId: projects, parentId: null, title: "Lists" })).json().database.id as string;
    const place = ok(await onServer.post(`/api/databases/${lists}/properties`, { name: "Place", type: "text", config: {} })).json().property.id as string;
    await syncAll();
    ok(await onServer.post(`/api/pages/${lists}/move`, { workspaceId: people, parentId: null }));
    const packing = ok(await onLocal.post(`/api/databases/${lists}/rows`, { title: "Packing", values: { [place]: "Attic" } })).json().row.id as string;
    ok(await onLocal.put(`/api/pages/${packing}/content`, { markdown: "Two blankets" }));
    ok(await onLocal.post(`/api/pages/${packing}/comments`, { body: "Three" }));
    const below = await onLocal.createPage(projects, "Below it", packing);
    const file = [
      '--b\r\nContent-Disposition: form-data; name="file"; filename="list.txt"\r\nContent-Type: text/plain\r\n\r\n',
      "blankets",
      "\r\n--b--\r\n",
    ].join("");
    ok(await onLocal.request("POST", `/api/pages/${packing}/attachments`, file, { "content-type": "multipart/form-data; boundary=b" }));
    await syncAll();
    expect([packing, below].map((id) => stored(server, id))).toEqual([undefined, undefined]);

    ok(await onLocal.delete(`/api/pages/${lists}`));
    ok(await onLocal.delete(`/api/pages/${lists}/permanent`));
    await syncAll();
    expect(stored(server, packing)).toMatchObject({ workspaceId: projects, parentId: null, title: "Packing", props: { [place]: "Attic" } });
    expect(stored(server, packing)!.contentText).toContain("Two blankets");
    const has = (app: FastifyInstance) => [attachments, commentThreads].map((table) => app.db.select().from(table).where(eq(table.pageId, packing)).all().length);
    expect([stored(local, below)?.parentId, ...has(local)]).toEqual([packing, 1, 1]);
    expect([stored(server, below), ...has(server)]).toEqual([undefined, 0, 0]);
  });
});
