import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import yauzl from "yauzl";
import { attachments, commentThreads, comments, databaseProperties, pages, syncChanges } from "../src/db/schema.js";
import { changesSince, letGoOfOthers } from "../src/sync.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { fakeS3Env, startFakeS3 } from "./s3-fake.js";

// What a push to a server (POST /api/sync/:space/push) leaves alone: everything outside the space it goes to, whatever the
// changes name. Robin pushes into a space of their own; "Office" is a space of the administrator, with a database of customers.
let app: FastifyInstance;
let admin: Client;
let robin: Client;
let own: string;
let office: string;
let clock = 0;

type Config = Record<string, unknown>;
type Column = { id: string; name: string; type: string; config: Config };
type Send = (method: "GET" | "POST" | "PATCH" | "DELETE", url: string, body?: object) => Promise<{ statusCode: number; body: string; json: () => any }>;

const bySession = (c: Client): Send => (method, url, body) => c.request(method, url, body);
/** Requests with a token of Robin's that covers their own space only. */
async function byToken(): Promise<Send> {
  const res = await robin.post("/api/tokens", { name: "Computer", workspaceIds: [own], readOnly: false, expiresInDays: null });
  expect(res.statusCode, res.body).toBe(200);
  const authorization = `Bearer ${res.json().token}`;
  return async (method, url, body) => app.inject({ method, url, payload: body, headers: { authorization } });
}

const makeDatabase = async (c: Client, workspaceId: string, title: string) => {
  const res = await c.post("/api/databases", { workspaceId, parentId: null, title });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().database.id as string;
};
const makeColumn = async (c: Client, database: string, name: string, type: string, config: Config = {}, more: Config = {}) => {
  const res = await c.post(`/api/databases/${database}/properties`, { name, type, config, ...more });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().property as Column;
};
const makeRow = async (c: Client, database: string, title: string, values: Config = {}) => {
  const res = await c.post(`/api/databases/${database}/rows`, { title, values });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().row.id as string;
};
const stored = (id: string) => app.db.select().from(pages).where(eq(pages.id, id)).get();
const cells = (id: string) => stored(id)?.props ?? {};
const columnsOf = (database: string) => app.db.select().from(databaseProperties).where(eq(databaseProperties.databaseId, database)).all();
const columnOf = (id: string) => app.db.select().from(databaseProperties).where(eq(databaseProperties.id, id)).get();

/** A pushed page, each later than the one before. `fields`: the ones besides its title and its place that changed too. */
function pageChange(id: string, parentId: string | null, more: { kind?: string; props?: Config; [field: string]: unknown } = {}, workspaceId = own) {
  const at = ++clock;
  const { props = null, ...fields } = more;
  const fieldClock: Record<string, number> = { parentId: at, title: at };
  for (const f of Object.keys(fields)) fieldClock[f] = at;
  for (const p of Object.keys(props ?? {})) fieldClock[`p:${p}`] = at;
  const base = { title: `Pushed ${id}`, icon: null, fullWidth: false, cover: null, coverPosition: 50, position: 0, createdBy: null, createdAt: at };
  const rest = { kind: "page", deletedAt: null, deletedBy: null, template: false, defaultTemplateId: null, content: null };
  return { entity: "page", id, data: { id, workspaceId, parentId, ...base, ...rest, props, ...fields, fieldClock } };
}
function columnChange(id: string, databaseId: string, type: string, config: Config = {}, name = "Pushed") {
  const at = ++clock;
  return { entity: "property", id, data: { id, databaseId, name, type, config, position: 9, createdAt: at, syncClock: at } };
}
const gone = (entity: string, id: string) => ({ entity, id, deleted: true });
/** How many of these changes the server took, pushed into this space. */
async function pushTo(space: string, send: Send, ...changes: object[]): Promise<number> {
  const res = await send("POST", `/api/sync/${space}/push`, { peer: "computer-0001", changes });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().applied;
}
const push = (send: Send, ...changes: object[]) => pushTo(own, send, ...changes);

const start = async (env: Record<string, string> = {}) => {
  clock = Date.now() + 60_000;
  app = await makeApp(undefined, env);
  admin = await setupAdmin(app);
  robin = await inviteUser(app, admin, { name: "Robin", email: "robin@example.com", password: "robin-password", locale: "en" });
  own = await robin.personalWorkspace();
  office = (await admin.post("/api/workspaces", { name: "Office" })).json().workspace.id;
};
beforeEach(() => start());
const join = async (role: string) => expect((await admin.put(`/api/workspaces/${office}/members`, { userId: await robin.id(), role })).statusCode).toBe(200);
/** A shared space of this person's. */
const makeSpace = async (c: Client, name: string) => {
  const res = await c.post("/api/workspaces", { name });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().workspace.id as string;
};

/** The pages of a space as they are stored, times included, and how many changes its computers were told of. */
const everythingIn = (space: string) => ({
  pages: app.db.select().from(pages).where(eq(pages.workspaceId, space)).orderBy(pages.id).all(),
  changes: app.db.select().from(syncChanges).where(eq(syncChanges.workspaceId, space)).all().length,
});

it("reads nothing of a push or a file from somebody who may not send it", async () => {
  // A body that can't be read answers 400 to whoever may send one, and to nobody else.
  const answers = async (cookie: string) =>
    Promise.all(
      ([["POST", "push", "application/json", "{"], ["PUT", "attachments/none", "application/octet-stream", ""]] as const).map(async ([method, path, type, payload]) => {
        const res = await app.inject({ method, url: `/api/sync/${office}/${path}`, headers: { "content-type": type, ...(cookie ? { cookie } : {}) }, payload });
        return res.statusCode;
      }),
    );
  expect(await answers("")).toEqual([401, 401]);
  expect(await answers(robin.cookie)).toEqual([404, 404]);
  await join("viewer");
  expect(await answers(robin.cookie)).toEqual([404, 404]);
  await join("editor");
  expect(await answers(robin.cookie)).toEqual([400, 400]);
});

describe("a pushed page", () => {
  let customers: string;
  let notes: string;
  beforeEach(async () => {
    customers = await makeDatabase(admin, office, "Customers");
    notes = await robin.createPage(own, "Notes");
  });
  const rowsOf = async (c: Client, database: string) => ((await c.get(`/api/databases/${database}`)).json().database.rows as { id: string }[]).map((r) => r.id);

  it("stays in the space it is pushed to: with a parent elsewhere it is left out, and the rest goes through", async () => {
    const plans = await admin.createPage(office, "Plans");
    const send = bySession(robin);
    const applied = await push(
      send,
      pageChange("under-page", plans),
      pageChange("in-database", customers, { kind: "row" }),
      pageChange("in-block", plans, { kind: "block" }),
      // Under a page that is left out itself.
      pageChange("deeper", "under-page"),
      // Parents of the space itself are fine, one that this push adds after its child too.
      pageChange("child", "parent"),
      pageChange("parent", notes),
    );
    expect(applied).toBe(2);
    for (const id of ["under-page", "in-database", "in-block", "deeper"]) expect(stored(id), id).toBeUndefined();
    expect([stored("child")!.parentId, stored("parent")!.parentId]).toEqual(["parent", notes]);
    expect(await rowsOf(admin, customers)).toEqual([]);
    expect((await robin.get(`/api/databases/${customers}/rows/in-database`)).statusCode).toBe(404);
  });

  it("isn't let in by a push that calls the database elsewhere a page of its own", async () => {
    const own = pageChange(customers, null, { kind: "database" });
    expect(await push(bySession(robin), own, pageChange("in-database", customers, { kind: "row" }))).toBe(0);
    expect(stored("in-database")).toBeUndefined();
    expect(stored(customers)).toMatchObject({ workspaceId: office, title: "Customers" });
  });

  it("isn't moved out of the space, and keeps its other changes", async () => {
    const mine = await makeDatabase(robin, own, "Ideas");
    const row = await makeRow(robin, mine, "An idea");
    const send = bySession(robin);
    expect(await push(send, pageChange(row, customers, { title: "A better idea" }), pageChange(notes, customers, { title: "New notes" }))).toBe(2);
    expect(stored(row)).toMatchObject({ parentId: mine, title: "A better idea" });
    expect(stored(notes)).toMatchObject({ parentId: null, title: "New notes" });
    expect(await rowsOf(admin, customers)).toEqual([]);
    expect((await robin.get(`/api/databases/${customers}/rows/${row}`)).statusCode).toBe(404);
  });

  it("isn't put there with a token either, also when the person may edit that space", async () => {
    await join("editor");
    const send = await byToken();
    expect(await push(send, pageChange("in-database", customers, { kind: "row" }))).toBe(0);
    expect(await rowsOf(admin, customers)).toEqual([]);
    expect((await send("GET", `/api/databases/${customers}/rows/in-database`)).statusCode).toBe(404);
  });

  it("moves inside its space: under another page, and a row into another database", async () => {
    const [ideas, plans] = [await makeDatabase(robin, own, "Ideas"), await makeDatabase(robin, own, "Plans")];
    const row = await makeRow(robin, ideas, "An idea");
    const page = await robin.createPage(own, "Loose");
    expect(await push(bySession(robin), pageChange(row, plans), pageChange(page, notes))).toBe(2);
    expect([await rowsOf(robin, ideas), await rowsOf(robin, plans)]).toEqual([[], [row]]);
    expect(stored(page)!.parentId).toBe(notes);
  });

  it("that comes before its parent, in an earlier push, is stored with the parent it names, and with all that belongs to it", async () => {
    const send = bySession(robin);
    const file = randomUUID();
    const uploaded = await robin.request("PUT", `/api/sync/${own}/attachments/${file}`, Buffer.from("a photo"), { "content-type": "application/octet-stream" });
    expect(uploaded.statusCode, uploaded.body).toBe(200);
    const at = ++clock;
    const view = { entity: "view", id: "view-1", data: { id: "view-1", databaseId: "database-1", name: "All", type: "table", config: {}, position: 0, createdAt: at, syncClock: at } };
    const attachment = { entity: "attachment", id: file, data: { id: file, pageId: "row-1", filename: "photo.png", mimeType: "image/png", size: 7, createdBy: null, createdAt: at } };
    const thread = { entity: "thread", id: "thread-1", data: { id: "thread-1", pageId: "page-1", anchorStart: null, anchorEnd: null, quote: "", resolvedAt: at, resolvedBy: null, resolvedAgent: "Claude", createdAt: at, syncClock: at } };
    const comment = { entity: "comment", id: "comment-1", data: { id: "comment-1", threadId: "thread-1", authorId: await robin.id(), body: "Looks good", agent: "Claude", editedAt: null, createdAt: at, syncClock: at } };
    // The computer sends 100 changes at a time in the order of its log: any child may come before its parent. First a row alone.
    expect(await push(send, pageChange("row-1", "database-1", { kind: "row" }))).toBe(1);
    expect(stored("row-1")).toMatchObject({ workspaceId: own, parentId: "database-1" });
    // Then its database, a page and a synced block, all three below a page that isn't there either, and a page moved under it.
    const moved = pageChange(notes, "parent-1");
    const early = [pageChange("page-1", "parent-1"), pageChange("block-1", "parent-1", { kind: "block" }), pageChange("database-1", "parent-1", { kind: "database" })];
    expect(await push(send, ...early, moved, columnChange("title-1", "database-1", "title", {}, "Name"), view, attachment, thread, comment)).toBe(9);
    for (const id of ["page-1", "block-1", "database-1", notes]) expect(stored(id)!.parentId, id).toBe("parent-1");
    // The move has the time it was made at, so nothing older takes it back.
    expect(stored(notes)!.fieldClock).toMatchObject({ parentId: moved.data.fieldClock.parentId });
    // Nothing is sent a second time: once the parent is there, everything hangs on it.
    expect(await push(send, pageChange("parent-1", null))).toBe(1);
    const tree = (await robin.get(`/api/workspaces/${own}/pages`)).json().pages as { id: string; parentId: string | null }[];
    expect(tree.filter((p) => p.parentId === "parent-1").map((p) => p.id).sort()).toEqual(["database-1", notes, "page-1"].sort());
    expect((await robin.get("/api/databases/database-1")).json().database).toMatchObject({ properties: [{ id: "title-1" }], views: [{ id: "view-1" }], rows: [{ id: "row-1" }] });
    expect((await robin.get(`/api/attachments/${file}`)).body).toBe("a photo");
    expect((await robin.get("/api/pages/page-1/comments")).json().threads).toMatchObject([{ id: "thread-1", resolvedByAgent: "Claude", comments: [{ body: "Looks good", agent: "Claude" }] }]);
    // An older app sends the thread back without saying what it was resolved with: that stays, until it is opened again.
    const { resolvedAgent: _resolvedAgent, ...older } = thread.data;
    const again = async (data: object) => {
      expect(await push(send, { ...thread, data: { ...older, ...data, syncClock: ++clock } })).toBe(1);
      return (await robin.get("/api/pages/page-1/comments")).json().threads[0];
    };
    expect(await again({ quote: "Hours" })).toMatchObject({ quote: "Hours", resolvedByAgent: "Claude" });
    expect(await again({ resolvedAt: null })).toMatchObject({ resolvedAt: null, resolvedByAgent: null });
  });

  it("finds its place in a long chain of new pages without asking for the same parents again", async () => {
    const plans = await admin.createPage(office, "Plans");
    const send = bySession(robin);
    const length = 120;
    /** Pages each below the one before, the first one below `top`. */
    const chain = (name: string, top: string | null) => Array.from({ length }, (_, i) => pageChange(`${name}-${i}`, i ? `${name}-${i - 1}` : top));
    /** How many statements a push of these pages takes, and how many of them the server took. */
    const cost = async (changes: object[]) => {
      const statements = vi.spyOn(app.db.$client, "prepare");
      const applied = await push(send, ...changes);
      const count = statements.mock.calls.length;
      statements.mockRestore();
      return { applied, count };
    };
    const inOrder = await cost(chain("in-order", notes));
    expect(inOrder.applied).toBe(length);
    const childrenFirst = await cost(chain("children-first", notes).reverse());
    expect(childrenFirst.applied).toBe(length);
    for (let i = 0; i < length; i++) expect(stored(`children-first-${i}`)!.parentId).toBe(i ? `children-first-${i - 1}` : notes);
    expect(childrenFirst.count).toBeLessThan(2 * inOrder.count);

    // Below a page of another space all of it is left out, and in a circle all of it goes to the top, as quickly.
    const elsewhere = await cost(chain("elsewhere", plans).reverse());
    const circle = await cost(chain("circle", `circle-${length - 1}`));
    expect([elsewhere.applied, circle.applied]).toEqual([0, length]);
    expect(Math.max(elsewhere.count, circle.count)).toBeLessThan(2 * inOrder.count);
    for (let i = 0; i < length; i++) expect(stored(`circle-${i}`)!.parentId).toBeNull();
    // Below a page that isn't there yet: all of it is stored, as quickly.
    const early = await cost(chain("early", "later").reverse());
    expect(early.applied).toBe(length);
    expect(early.count).toBeLessThan(2 * inOrder.count);
    expect([stored("early-0")!.parentId, stored(`early-${length - 1}`)!.parentId]).toEqual(["later", `early-${length - 2}`]);
  });

  it("is credited to the person who pushes, whoever the computer names", async () => {
    const [me, other] = [await robin.id(), await admin.id()];
    const old = await robin.createPage(own, "Old");
    const deletedAt = Date.now();
    const send = bySession(robin);
    await push(
      send,
      pageChange("made", null, { createdBy: other }),
      pageChange("made-and-deleted", null, { createdBy: other, deletedAt, deletedBy: other }),
      pageChange("never-deleted", null, { deletedBy: other }),
      pageChange(old, null, { deletedAt, deletedBy: other }),
      pageChange(notes, null, { deletedAt, deletedBy: null }),
    );
    expect(stored("made")).toMatchObject({ createdBy: me, deletedBy: null });
    expect(stored("made-and-deleted")).toMatchObject({ createdBy: me, deletedBy: me });
    expect(stored("never-deleted")).toMatchObject({ deletedAt: null, deletedBy: null });
    expect(stored(old)).toMatchObject({ deletedAt: new Date(deletedAt), deletedBy: me });
    expect(stored(notes)).toMatchObject({ deletedAt: new Date(deletedAt), deletedBy: me });
    // Said to be deleted by somebody else, without being deleted again; then restored.
    await push(send, pageChange(old, null, { deletedAt, deletedBy: other }));
    expect(stored(old)!.deletedBy).toBe(me);
    await push(send, pageChange(old, null, { deletedAt: null, deletedBy: null }));
    expect(stored(old)).toMatchObject({ deletedAt: null, deletedBy: null });
  });

  it("holds files and threads that are the pusher's doing too, and a thread resolved here stays with who did", async () => {
    const [me, other] = [await robin.id(), await admin.id()];
    const file = randomUUID();
    await robin.request("PUT", `/api/sync/${own}/attachments/${file}`, Buffer.from("a photo"), { "content-type": "application/octet-stream" });
    const at = Date.now();
    const thread = (id: string, resolvedAt: number | null, more: object = {}) => {
      const data = { id, pageId: notes, anchorStart: null, anchorEnd: null, quote: "", resolvedAt, resolvedBy: other, createdAt: at, syncClock: ++clock, ...more };
      return { entity: "thread", id, data };
    };
    const attachment = { entity: "attachment", id: file, data: { id: file, pageId: notes, filename: "photo.png", mimeType: "image/png", size: 7, createdBy: other, createdAt: at } };
    const send = bySession(robin);
    await push(send, attachment, thread("resolved", at), thread("open", null));
    expect(app.db.select().from(attachments).where(eq(attachments.id, file)).get()).toMatchObject({ createdBy: me });
    const threadOf = (id: string) => app.db.select().from(commentThreads).where(eq(commentThreads.id, id)).get();
    expect(threadOf("resolved")).toMatchObject({ resolvedAt: new Date(at), resolvedBy: me });
    expect(threadOf("open")).toMatchObject({ resolvedAt: null, resolvedBy: null });

    // Somebody else resolved it here meanwhile, and the computer sends it again with another change of its own.
    app.db.update(commentThreads).set({ resolvedAt: new Date(at + 5), resolvedBy: other }).where(eq(commentThreads.id, "open")).run();
    await push(send, thread("open", at + 5, { quote: "moved", resolvedBy: me }));
    expect(threadOf("open")).toMatchObject({ quote: "moved", resolvedBy: other });
    // Resolved anew on the computer, it is the pusher's again; opened, nobody's.
    await push(send, thread("open", at + 9));
    expect(threadOf("open")!.resolvedBy).toBe(me);
    await push(send, thread("open", null));
    expect(threadOf("open")).toMatchObject({ resolvedAt: null, resolvedBy: null });
  });
});

describe("pages below an id that isn't there yet", () => {
  /** An editor of both spaces, who may so change the pages of the one with a push into the other. */
  let sam: Client;
  beforeEach(async () => {
    own = await makeSpace(robin, "Crew");
    sam = await inviteUser(app, admin, { name: "Sam", email: "sam@example.com", password: "sam-password", locale: "en" });
    for (const [owner, space] of [[robin, own], [admin, office]] as const)
      expect((await owner.put(`/api/workspaces/${space}/members`, { userId: await sam.id(), role: "editor" })).statusCode).toBe(200);
  });
  const parked = ["parked-row", "parked-page", "parked-block", "parked-in-trash"];
  /** Robin stores a row, pages and a synced block of the crew's space below it. */
  const park = async (send: Send, id: string) => {
    const deletedAt = Date.now();
    const pushed = [
      pageChange("parked-row", id, { kind: "row", title: "Harbour row" }),
      pageChange("parked-page", id, { title: "Harbour page" }),
      pageChange("parked-block", id, { kind: "block" }),
      pageChange("parked-in-trash", id, { title: "Harbour trash", deletedAt }),
      pageChange("deeper", "parked-page", { title: "Harbour deeper" }),
    ];
    expect(await push(send, ...pushed)).toBe(5);
    for (const p of parked) expect(stored(p)!.parentId, p).toBe(id);
  };
  const treeOf = async (c: Client, space: string) => ((await c.get(`/api/workspaces/${space}/pages`)).json().pages as { id: string; parentId: string | null }[]);
  const found = async (c: Client, filter = "") => ((await c.get(`/api/search?q=Harbour${filter}`)).json().results as { id: string }[]).map((r) => r.id).sort();
  const feed = async (c: Client, space: string, since = 0) => (await c.get(`/api/sync/${space}/changes?since=${since}&peer=computer-0001`)).json() as { seq: number; changes: { id: string; data: { parentId: string | null; fieldClock: Record<string, number> } }[] };

  for (const both of [false, true])
    it(`aren't drawn into another space that a page of that id is pushed to, ${both ? "by an editor of both" : "by somebody who isn't in it"}`, async () => {
      if (both) await join("editor");
      await park(bySession(robin), "late");
      const times = new Map(parked.map((p) => [p, stored(p)!.fieldClock!.parentId!]));
      const { seq } = await feed(robin, own);
      const theirs = [pageChange("late", null, { kind: "database", title: "Harbours" }, office), columnChange("late-title", "late", "title"), pageChange("late-row", "late", { kind: "row", title: "Harbour Ltd" }, office)];
      // The push is taken in full, with what belongs to it.
      expect(await pushTo(office, bySession(sam), ...theirs)).toBe(3);
      expect(stored("late")).toMatchObject({ workspaceId: office, parentId: null, kind: "database" });
      for (const p of parked) expect(stored(p), p).toMatchObject({ workspaceId: own, parentId: null });
      expect(stored("deeper")!.parentId).toBe("parked-page");

      // Whoever may open the database finds nothing of the crew's in it, or under it, or in what a computer is sent of its space.
      const [mine, open] = [["deeper", "parked-page", "parked-row"], both ? [admin, robin] : [admin]];
      for (const c of open) {
        expect((await c.get("/api/databases/late")).json().database.rows.map((r: { id: string }) => r.id)).toEqual(["late-row"]);
        expect((await treeOf(c, office)).map((p) => p.id)).toEqual(["late"]);
        expect(await found(c, "&databaseId=late")).toEqual(["late-row"]);
        const sent = (await feed(c, office)).changes.map((x) => x.id);
        for (const p of [...parked, "deeper"]) expect(sent).not.toContain(p);
      }
      expect(await found(admin)).toEqual(["late", "late-row"]);
      expect(await found(robin)).toEqual([...mine, ...(both ? ["late", "late-row"] : [])].sort());
      for (const c of [admin, robin]) expect((await c.get("/api/databases/late/rows/parked-row")).statusCode).toBe(404);
      if (!both) for (const url of ["/api/databases/late", `/api/workspaces/${office}/pages`, `/api/sync/${office}/changes`]) expect((await robin.get(url)).statusCode, url).toBe(404);

      // Robin has all of it still, and the computers of that space hear that it has no parent any more: also one that goes by the
      // name this push was made under, and with a time that counts there, though the pages were changed ahead of the server's.
      expect((await treeOf(robin, own)).filter((p) => mine.includes(p.id)).map((p) => [p.id, p.parentId]).sort()).toEqual([["deeper", "parked-page"], ["parked-page", null]]);
      const after = (await feed(robin, own, seq)).changes;
      expect(after.map((x) => x.id).sort()).toEqual([...parked].sort());
      for (const x of after) {
        expect(x.data.parentId).toBeNull();
        expect(x.data.fieldClock.parentId).toBeGreaterThan(times.get(x.id)!);
      }
      // Sent once more, they are left where they are.
      await push(bySession(robin), pageChange("parked-row", "late", { kind: "row" }), pageChange("parked-page", "late"));
      expect([stored("parked-row")!.parentId, stored("parked-page")!.parentId]).toEqual([null, null]);
    });

  it("are its children when it is pushed to their own space", async () => {
    await park(bySession(robin), "late");
    const title = columnChange("late-title", "late", "title");
    expect(await push(bySession(robin), pageChange("late", null, { kind: "database" }), title)).toBe(2);
    for (const p of parked) expect(stored(p), p).toMatchObject({ workspaceId: own, parentId: "late" });
    expect((await robin.get("/api/databases/late")).json().database.rows.map((r: { id: string }) => r.id)).toEqual(["parked-row"]);
  });

  it("are let go of when its id was a page's that was deleted for good", async () => {
    const plans = await robin.createPage(own, "Plans");
    expect((await robin.delete(`/api/pages/${plans}`)).statusCode).toBe(200);
    expect((await robin.delete(`/api/pages/${plans}/permanent`)).statusCode).toBe(200);
    await park(bySession(robin), plans);
    expect(await pushTo(office, bySession(sam), pageChange(plans, null, {}, office))).toBe(1);
    for (const p of parked) expect(stored(p), p).toMatchObject({ workspaceId: own, parentId: null });
  });

  it("are let go of only in spaces that whoever pushes may push into", async () => {
    await park(bySession(robin), "late");
    const crew = everythingIn(own);
    app.db.insert(pages).values({ id: "late", workspaceId: office, title: "Harbours" }).run();
    const mayPush = vi.fn((_space: string) => false);
    letGoOfOthers(app.db, office, "computer-0001", ["late"], mayPush);
    expect(mayPush).toHaveBeenCalledWith(own);
    expect(everythingIn(own)).toEqual(crew);
  });

  // No push makes a second space wait for an id. An earlier version did: its pages are written here as it left them.
  describe("in two spaces, as an earlier version stored them", () => {
    const theirs = ["row-1", "row-2"];
    const late = () => [pageChange("late", null, { kind: "database" }, office), columnChange("late-title", "late", "title")];
    /** Both spaces as they are stored. */
    const both = () => [everythingIn(own), everythingIn(office)];
    beforeEach(async () => {
      await park(bySession(robin), "late");
      const at = Date.now();
      app.db.insert(pages).values(theirs.map((id) => ({ id, workspaceId: office, parentId: "late", kind: "row" as const, title: id, fieldClock: { parentId: at, title: at }, syncClock: at }))).run();
    });

    it("don't get it from somebody who may push into one of them only", async () => {
      expect((await admin.get(`/api/workspaces/${own}/pages`)).statusCode).toBe(404);
      expect((await robin.get(`/api/workspaces/${office}/pages`)).statusCode).toBe(404);
      const res = await sam.post("/api/tokens", { name: "Computer", workspaceIds: [own], readOnly: false, expiresInDays: null });
      const headers = { authorization: `Bearer ${res.json().token}` };
      const withToken: Send = (method, url, body) => app.inject({ method, url, payload: body, headers });
      const before = both();
      expect(await pushTo(office, bySession(admin), ...late())).toBe(0);
      for (const send of [bySession(robin), withToken]) expect(await push(send, pageChange("late", null, { kind: "database" }), columnChange("late-title", "late", "title"))).toBe(0);
      expect(stored("late")).toBeUndefined();
      expect(both()).toEqual(before);
    });

    it("are joined by more of either space, also in a push that brings the page itself, and nothing changes in the other", async () => {
      const [crew, team] = both();
      expect(await pushTo(office, bySession(admin), pageChange("row-3", "late", { kind: "row" }, office))).toBe(1);
      expect(await pushTo(office, bySession(admin), pageChange("late", null, {}, office), pageChange("row-4", "late", { kind: "row" }, office))).toBe(1);
      expect(await pushTo(office, bySession(admin), pageChange("row-5", "late", { kind: "row" }, office), pageChange("late", null, {}, office))).toBe(1);
      expect(everythingIn(own)).toEqual(crew);
      const more = everythingIn(office);
      expect(more.pages.map((p) => [p.id, p.parentId])).toEqual([...theirs, "row-3", "row-4", "row-5"].map((id) => [id, "late"]));
      expect(more.pages.filter((p) => theirs.includes(p.id))).toEqual(team!.pages);
      expect(await push(bySession(robin), pageChange("parked-too", "late"))).toBe(1);
      expect(stored("parked-too")).toMatchObject({ workspaceId: own, parentId: "late" });
      expect(everythingIn(office)).toEqual(more);
    });

    it("are let go of in the one when somebody who may push into both adds it to the other", async () => {
      const [before] = both();
      const { seq } = await feed(robin, own);
      expect(await pushTo(office, bySession(sam), ...late())).toBe(2);
      expect(stored("late")).toMatchObject({ workspaceId: office, parentId: null, kind: "database" });
      const { rows } = (await admin.get("/api/databases/late")).json().database as { rows: { id: string }[] };
      expect(rows.map((r) => r.id).sort()).toEqual(theirs);

      // The crew's pages are at the top of their space, and nothing else of them is changed.
      const placeless = (p: (typeof before)["pages"][number]) => ({ ...p, parentId: null, fieldClock: { ...p.fieldClock, parentId: 0 }, syncClock: 0, updatedAt: null });
      const after = everythingIn(own).pages;
      expect(after.filter((p) => !parked.includes(p.id))).toEqual(before!.pages.filter((p) => !parked.includes(p.id)));
      expect(after.filter((p) => parked.includes(p.id)).map(placeless)).toEqual(before!.pages.filter((p) => parked.includes(p.id)).map(placeless));
      for (const p of parked) expect(stored(p)!.parentId, p).toBeNull();
      // Its computers hear of it, with a time that counts there.
      const told = (await feed(robin, own, seq)).changes;
      expect(told.map((x) => x.id).sort()).toEqual([...parked].sort());
      for (const x of told) {
        expect(x.data.parentId).toBeNull();
        expect(x.data.fieldClock.parentId).toBeGreaterThan(before!.pages.find((p) => p.id === x.id)!.fieldClock!.parentId!);
      }
    });

    it("wait still or no more as it was before the push, in whatever order that sends its changes", async () => {
      const [crew] = both();
      // Both rows go elsewhere in the push that adds another one: their space had waited, so that one is stored.
      const away = () => theirs.map((id) => pageChange(id, null, { kind: "row" }, office));
      expect(await pushTo(office, bySession(admin), ...away(), pageChange("row-3", "late", { kind: "row" }, office))).toBe(3);
      expect(await pushTo(office, bySession(admin), pageChange("row-4", "late", { kind: "row" }, office), pageChange("row-3", null, { kind: "row" }, office))).toBe(2);
      expect(["row-3", "row-4"].map((id) => stored(id)!.parentId)).toEqual([null, "late"]);
      // The last one goes, and the page is still not theirs to add: the crew waits for it.
      expect(await pushTo(office, bySession(admin), pageChange("row-4", null, { kind: "row" }, office), ...late())).toBe(1);
      expect(stored("late")).toBeUndefined();
      expect(await pushTo(office, bySession(admin), pageChange("row-5", "late", { kind: "row" }, office))).toBe(0);
      expect(everythingIn(own)).toEqual(crew);
      // To the crew it comes from any of its editors, now that no other space waits.
      expect(await push(bySession(robin), pageChange("late", null))).toBe(1);
      for (const p of parked) expect(stored(p), p).toMatchObject({ workspaceId: own, parentId: "late" });
    });

    it("don't come to wait for one that a push deletes for good: the page of the other space below it is let go of", async () => {
      const plans = await admin.createPage(office, "Plans");
      const child = await admin.createPage(office, "Of this year", plans);
      app.db.insert(pages).values({ id: "left-below", workspaceId: own, parentId: plans, title: "Of the crew" }).run();
      expect(await pushTo(office, bySession(admin), gone("page", plans))).toBe(1);
      expect([stored(child)!.parentId, stored("left-below")!.parentId]).toEqual([plans, null]);
      // So only its own space still waits for it, and gets it.
      const before = both();
      expect(await push(bySession(robin), pageChange(plans, null))).toBe(0);
      expect(both()).toEqual(before);
      expect(await pushTo(office, bySession(admin), pageChange(plans, null, {}, office))).toBe(1);
      expect(everythingIn(own)).toEqual(before[0]);
    });
  });
});

describe("an id that pages of another space are waiting for", () => {
  /** Who tries to use it in a space of their own, with what role in the office. */
  const people = [
    { who: "a stranger to that space", role: null, shared: false, token: false },
    { who: "a viewer of that space", role: "viewer", shared: false, token: false },
    { who: "a viewer of that space who edits a shared one", role: "viewer", shared: true, token: false },
    { who: "a token that doesn't cover that space, of an editor of both", role: "editor", shared: true, token: true },
  ] as const;
  const early = ["row-1", "row-2", "subpage"];
  let before: ReturnType<typeof everythingIn>;
  /** The administrator's computer sends two rows and a subpage of a database before the database. */
  const firstPart = async () => {
    const sent = [pageChange("row-1", "late", { kind: "row" }, office), pageChange("row-2", "late", { kind: "row" }, office), pageChange("subpage", "late", {}, office)];
    expect(await pushTo(office, bySession(admin), ...sent)).toBe(3);
    before = everythingIn(office);
  };
  /** How many changes the server takes of the rest, sent by the administrator: the database, its column and a last row. */
  const sendRest = () =>
    pushTo(office, bySession(admin), pageChange("late", null, { kind: "database" }, office), columnChange("late-title", "late", "title"), pageChange("row-3", "late", { kind: "row" }, office));
  /** Nothing happened in the office, and what comes after finds its place there. */
  const restArrives = async () => {
    expect(everythingIn(office)).toEqual(before);
    expect(await sendRest()).toBe(3);
    expect(stored("late")).toMatchObject({ workspaceId: office, kind: "database" });
    for (const id of early) expect(stored(id), id).toMatchObject({ workspaceId: office, parentId: "late" });
    const rows = (await admin.get("/api/databases/late")).json().database.rows as { id: string }[];
    expect(rows.map((r) => r.id).sort()).toEqual(["row-1", "row-2", "row-3"]);
  };
  for (const { who, role, shared, token } of people)
    describe(`isn't used by ${who}`, () => {
      let send: Send;
      beforeEach(async () => {
        if (role) await join(role);
        if (shared) {
          own = await makeSpace(admin, "Club");
          expect((await admin.put(`/api/workspaces/${own}/members`, { userId: await robin.id(), role: "editor" })).statusCode).toBe(200);
        }
        send = token ? await byToken() : bySession(robin);
        await firstPart();
      });

      it("for a page of their own, nor for what the push puts under it", async () => {
        const mine = await robin.createPage(own, "Mine");
        const place = stored(mine)!;
        const taking = pageChange("late", null, { kind: "database", title: "Taken" });
        const under = [columnChange("late-title", "late", "title"), pageChange("row-of-mine", "late", { kind: "row" }), pageChange("below", "row-of-mine")];
        // Of a page that is there, only the move is left out. The rest of the push goes through.
        expect(await push(send, taking, ...under, pageChange(mine, "late", { title: "Renamed" }), pageChange("beside", null))).toBe(2);
        for (const id of ["late", "row-of-mine", "below"]) expect(stored(id), id).toBeUndefined();
        expect(columnOf("late-title")).toBeUndefined();
        expect(stored(mine)).toMatchObject({ workspaceId: own, parentId: null, title: "Renamed" });
        expect(stored(mine)!.fieldClock!.parentId).toBe(place.fieldClock!.parentId);
        expect(stored("beside")).toMatchObject({ workspaceId: own });
        await restArrives();
      });

      it("as the parent of a page of their own, so that nothing there keeps the page from coming", async () => {
        const mine = await robin.createPage(own, "Mine");
        const place = stored(mine)!;
        expect(await push(send, pageChange("waiting-too", "late"), pageChange("below", "waiting-too"))).toBe(0);
        for (const id of ["waiting-too", "below"]) expect(stored(id), id).toBeUndefined();
        expect(await push(send, pageChange(mine, "late", { title: "Renamed" }))).toBe(1);
        expect(stored(mine)).toMatchObject({ parentId: null, title: "Renamed" });
        // Without its time: the same move, sent again, would be taken if the id were free.
        expect(stored(mine)!.fieldClock!.parentId).toBe(place.fieldClock!.parentId);
        await restArrives();
        // Now that it is there, it is a page of another space like any other.
        expect(await push(send, pageChange("waiting-too", "late"), pageChange("late", null))).toBe(0);
        expect(stored("late")).toMatchObject({ workspaceId: office });
      });

      it("by a push that brings it and a page that names it, whichever comes first, nor after such pushes", async () => {
        const mine = await robin.createPage(own, "Mine");
        const inTrash = { deletedAt: Date.now() };
        const pushes = [
          [pageChange("waiting-too", "late"), pageChange("late", null)],
          [pageChange("late", null), pageChange("waiting-too", "late")],
          // One after the other: none of them makes their space one that waits for it.
          [pageChange("waiting-too", "late")],
          [pageChange("in-trash", "late", inTrash)],
          [pageChange("late", null)],
          [pageChange("in-trash", "late", inTrash), pageChange("late", null, inTrash)],
        ];
        for (const changes of pushes) expect(await push(send, ...changes)).toBe(0);
        // Of the page that is there, only the title is taken.
        expect(await push(send, pageChange(mine, "late", { title: "Renamed" }), pageChange("late", null))).toBe(1);
        expect(await push(send, pageChange("late", null), pageChange(mine, "late", { title: "Renamed again" }))).toBe(1);
        expect(await push(send, pageChange("late", null))).toBe(0);
        for (const id of ["late", "waiting-too", "in-trash"]) expect(stored(id), id).toBeUndefined();
        expect(stored(mine)).toMatchObject({ parentId: null, title: "Renamed again" });
        await restArrives();
      });
    });

  describe("is named by no page of a second space, whoever sends it", () => {
    /** Robin edits the office and a shared space, Club, where Sam is an editor too. Sam has nothing to do with the office. */
    let sam: Client;
    let club: string;
    const inClub = (id: string, parentId: string | null, more = {}) => pageChange(id, parentId, more, club);
    const parents = () => early.map((id) => stored(id)?.parentId);
    /** The spaces whose pages name an id as their parent. */
    const spacesNaming = (id: string) => [...new Set(app.db.select({ space: pages.workspaceId }).from(pages).where(eq(pages.parentId, id)).all().map((p) => p.space))];
    beforeEach(async () => {
      sam = await inviteUser(app, admin, { name: "Sam", email: "sam@example.com", password: "sam-password", locale: "en" });
      club = await makeSpace(admin, "Club");
      await join("editor");
      for (const c of [robin, sam]) expect((await admin.put(`/api/workspaces/${club}/members`, { userId: await c.id(), role: "editor" })).statusCode).toBe(200);
      await firstPart();
    });
    const stillWaiting = early.map(() => "late");

    it("so that it still comes from an editor of the first who isn't in the second", async () => {
      expect((await admin.get(`/api/workspaces/${own}/pages`)).statusCode).toBe(404);
      const named = await push(bySession(robin), pageChange("waiting-too", "late"));
      const rest = await sendRest();
      expect({ named, rest, parents: parents() }).toEqual({ named: 0, rest: 3, parents: stillWaiting });
      expect(stored("waiting-too")).toBeUndefined();
    });

    it("whatever kind of page it is, new or moved there, below others or in the trash", async () => {
      const mine = await robin.createPage(own, "Mine");
      const place = stored(mine)!;
      const send = bySession(robin);
      const untouched = everythingIn(own);
      const refused = [
        [pageChange("a-page", "late"), pageChange("below", "a-page")],
        [pageChange("below", "a-page"), pageChange("a-page", "late")],
        [pageChange("a-row", "late", { kind: "row" }), pageChange("a-block", "late", { kind: "block" }), pageChange("a-database", "late", { kind: "database" })],
        [pageChange("in-trash", "late", { deletedAt: Date.now() })],
        // Below a page that comes too, but is left out itself: below one that the office waits for, or has.
        [pageChange("above", "late"), pageChange("a-page", "above")],
        [pageChange("late", "subpage"), pageChange("a-page", "late")],
      ];
      for (const changes of refused) expect(await push(send, ...changes)).toBe(0);
      expect(everythingIn(own)).toEqual(untouched);
      // Of a page that is there, only the move is left out, without its time.
      expect(await push(send, pageChange(mine, "late", { title: "Renamed" }))).toBe(1);
      expect(stored(mine)).toMatchObject({ parentId: null, title: "Renamed" });
      expect(stored(mine)!.fieldClock!.parentId).toBe(place.fieldClock!.parentId);
      expect(spacesNaming("late")).toEqual([office]);
      await restArrives();
    });

    it("so that somebody who edited the first and doesn't any more can't use it in the second", async () => {
      const send = bySession(robin);
      const named = await push(send, pageChange("waiting-too", "late"));
      expect((await admin.delete(`/api/workspaces/${office}/members/${await robin.id()}`)).statusCode).toBe(200);
      const used = await push(send, pageChange("late", null));
      expect({ named, used, parents: parents() }).toEqual({ named: 0, used: 0, parents: stillWaiting });
      expect(await push(send, pageChange("waiting-too", "late"), pageChange("late", null))).toBe(0);
      await restArrives();
    });

    it("so that an editor of the second who was never in the first can't use it there", async () => {
      const named = await pushTo(club, bySession(robin), inClub("waiting-too", "late"));
      const used = await pushTo(club, bySession(sam), inClub("late", null));
      expect({ named, used, parents: parents() }).toEqual({ named: 0, used: 0, parents: stillWaiting });
      expect(await pushTo(club, bySession(sam), inClub("waiting-too", "late"), inClub("late", null))).toBe(0);
      await restArrives();
    });

    it("until the page is there: an editor of both may add it to the second, with pages below it, and the first is let go of", async () => {
      expect(await pushTo(club, bySession(robin), inClub("in-club", "late"), inClub("late", null))).toBe(2);
      expect([stored("late")!.workspaceId, stored("in-club")!.parentId]).toEqual([club, "late"]);
      expect(spacesNaming("late")).toEqual([club]);
      expect(parents()).toEqual(early.map(() => null));
      expect(everythingIn(office).pages.map((p) => [p.id, p.title])).toEqual(before.pages.map((p) => [p.id, p.title]));
    });

    it("until no page of the first names it any more: then the second may, and nothing changes in the first", async () => {
      // Named while the office waits, and left out. So the page still comes when the last page there that waited is gone or moved.
      expect(await push(bySession(robin), pageChange("waiting-too", "late"))).toBe(0);
      expect(await pushTo(office, bySession(admin), gone("page", "row-1"), gone("page", "row-2"), pageChange("subpage", null, {}, office))).toBe(3);
      expect(await pushTo(office, bySession(admin), pageChange("late", null, {}, office))).toBe(1);
      expect(await pushTo(office, bySession(admin), gone("page", "late"))).toBe(1);

      // Named once it is free, it belongs to that space: a page with it is left out of the office, and so is a move below it.
      before = everythingIn(office);
      expect(await push(bySession(robin), pageChange("waiting-too", "late"))).toBe(1);
      expect(everythingIn(office)).toEqual(before);
      const mine = everythingIn(own);
      expect(await pushTo(office, bySession(admin), pageChange("late", null, {}, office), pageChange("subpage", "late", { title: "Renamed" }, office))).toBe(1);
      expect(stored("late")).toBeUndefined();
      expect(stored("subpage")).toMatchObject({ workspaceId: office, parentId: null, title: "Renamed" });
      expect(everythingIn(own)).toEqual(mine);
    });
  });

  it("is asked about once in a push, however many pages name it, and each space once", async () => {
    const send = bySession(robin);
    for (let i = 0; i < 3; i++) expect(await pushTo(office, bySession(admin), pageChange(`waiting-${i}`, `late-${i}`, {}, office))).toBe(1);
    const statements = vi.spyOn(app.db.$client, "prepare");
    const cost = async (...changes: object[]) => {
      statements.mockClear();
      expect(await push(send, ...changes)).toBe(0);
      return statements.mock.calls.length;
    };
    const one = await cost(pageChange("mine-0", "late-0"));
    const many = await cost(...Array.from({ length: 30 }, (_, i) => pageChange(`mine-${i}`, `late-${i % 3}`)));
    statements.mockRestore();
    // For each more page: whether it is there, and whether its parent is there.
    expect(many - one).toBeLessThanOrEqual(29 * 2);
  });
});

describe("a page whose pushed parent would lead back to it", () => {
  let send: Send;
  const parentOf = (id: string) => stored(id)?.parentId;
  /** New pages at the top of Robin's space. */
  const make = (...titles: string[]) => Promise.all(titles.map((title) => robin.createPage(own, title)));
  /** A push of a page's place alone. */
  const to = (id: string, parentId: string | null, at = ++clock) => {
    const change = pageChange(id, parentId);
    return { ...change, data: { ...change.data, fieldClock: { parentId: at } } };
  };
  /** These changes in every order. */
  const orders = <T>(list: readonly T[]): T[][] => (list.length < 2 ? [[...list]] : list.flatMap((one, i) => orders(list.filter((_, j) => j !== i)).map((rest) => [one, ...rest])));
  /** The pages from which the way up leads back to them, whichever space they are in. */
  const inCircles = () => {
    const parents = new Map(app.db.select({ id: pages.id, parentId: pages.parentId }).from(pages).all().map((p) => [p.id, p.parentId]));
    return [...parents.keys()].filter((id) => {
      const met = new Set<string>();
      let at = parents.get(id);
      while (at && at !== id && !met.has(at)) at = (met.add(at), parents.get(at));
      return at === id;
    });
  };
  /** What a computer that asks for the changes of the space is given: all of them, or those that it didn't make itself. */
  const everythingFor = (peer: string | null = null, since = 0) => changesSince(app.db, own, since, peer, 1000) as { seq: number; changes: { id: string; data: any }[] };
  beforeEach(() => {
    send = bySession(robin);
  });

  it("is stored at the top of the space when it is new and a page of an earlier push waits for it", async () => {
    const pairs = Array.from({ length: 10 }, (_, i) => [`first-${i}`, `second-${i}`] as const);
    // Ten pages, each below one that isn't there yet: they wait. Then those, each below the page that waits for it.
    expect(await push(send, ...pairs.map(([first, second]) => to(first, second)))).toBe(10);
    const places = pairs.map(([first, second]) => to(second, first));
    const since = everythingFor().seq;
    expect(await push(send, ...places, to("along", "second-0"))).toBe(11);
    for (const [first, second] of pairs) expect([parentOf(first), parentOf(second)]).toEqual([second, null]);
    expect(parentOf("along")).toBe("second-0");
    expect(inCircles()).toEqual([]);
    // Every computer of the space hears of that place, also the one that sent another: with a time later than the one it sent. Of
    // what was stored as it came, that one hears nothing.
    const sent = new Map(places.map((change) => [change.id, change.data.fieldClock.parentId]));
    const back = everythingFor("computer-0001", since).changes;
    expect(back.map((c) => c.id).sort()).toEqual([...sent.keys()].sort());
    for (const c of back) {
      expect(c).toMatchObject({ entity: "page", data: { parentId: null } });
      expect(c.data.fieldClock.parentId, c.id).toBeGreaterThan(sent.get(c.id)!);
    }
    expect(everythingFor("computer-0002", since).changes.map((c) => c.id).sort()).toEqual([...sent.keys(), "along"].sort());
    // Sent once more as it was, nothing changes, and a later move is taken.
    const before = everythingIn(own);
    expect(await push(send, ...places)).toBe(0);
    expect(everythingIn(own)).toEqual(before);
    const notes = await robin.createPage(own, "Notes");
    expect(await push(send, to("second-0", notes))).toBe(1);
    expect([parentOf("second-0"), parentOf("first-0")]).toEqual([notes, "second-0"]);
  });

  it("isn't moved there: it keeps its place, the time of that and its other changes, and goes there once the way is free", async () => {
    const [ideas, plans, trips] = (await make("Ideas", "Plans", "Trips")) as [string, string, string];
    // By the app this time, as somebody else may do while a computer is away.
    expect((await robin.post(`/api/pages/${ideas}/move`, { parentId: plans })).statusCode).toBe(200);
    expect((await robin.post(`/api/pages/${plans}/move`, { parentId: trips })).statusCode).toBe(200);
    const times = stored(trips)!.fieldClock!;
    const move = pageChange(trips, ideas, { title: "Journeys" });
    expect(await push(send, move)).toBe(1);
    expect(stored(trips)).toMatchObject({ title: "Journeys", parentId: null });
    expect(stored(trips)!.fieldClock!.parentId).toBe(times.parentId);
    // Sent again as it was, it changes nothing.
    const before = everythingIn(own);
    expect(await push(send, move)).toBe(0);
    expect(everythingIn(own)).toEqual(before);
    // The pages in between go elsewhere, and the same move is taken.
    expect((await robin.post(`/api/pages/${plans}/move`, { parentId: null })).statusCode).toBe(200);
    expect(await push(send, move)).toBe(1);
    expect([parentOf(trips), parentOf(ideas), parentOf(plans)]).toEqual([ideas, plans, null]);
  });

  it("isn't moved when a push brings the whole circle, in whatever order", async () => {
    const [a, b, c] = (await make("A", "B", "C")) as [string, string, string];
    for (const round of orders([[a, b], [b, a]] as const)) {
      expect(await push(send, ...round.map(([id, parent]) => to(id, parent)))).toBe(0);
      expect([a, b, c].map(parentOf)).toEqual([null, null, null]);
    }
    for (const round of orders([[a, b], [b, c], [c, a]] as const)) {
      expect(await push(send, ...round.map(([id, parent]) => to(id, parent)))).toBe(0);
      expect([a, b, c].map(parentOf)).toEqual([null, null, null]);
    }
    // Through a new page, which is taken, and with one that only hangs below the circle.
    for (const [i, round] of orders([[a, "new"], ["new", b], [b, a], ["below", a]] as const).entries()) {
      const named = (id: string) => (id === "new" || id === "below" ? `${id}-${i}` : id);
      expect(await push(send, ...round.map(([id, parent]) => to(named(id), named(parent))))).toBe(2);
      expect([a, b, `new-${i}`, `below-${i}`].map(parentOf)).toEqual([null, null, b, a]);
    }
    // New pages alone are all at the top, and what hangs below them stays there.
    for (const [i, round] of orders([["one", "two"], ["two", "three"], ["three", "one"], ["under", "one"]] as const).entries()) {
      expect(await push(send, ...round.map(([id, parent]) => to(`${id}-${i}`, `${parent}-${i}`)))).toBe(4);
      expect(["one", "two", "three", "under"].map((id) => parentOf(`${id}-${i}`))).toEqual([null, null, null, `one-${i}`]);
    }
  });

  it("is taken with all it holds when it is new, and a page that is there closes the circle: that one stays where it is", async () => {
    const [ideas, plans] = (await make("Ideas", "Plans")) as [string, string];
    expect((await robin.post(`/api/pages/${ideas}/move`, { parentId: plans })).statusCode).toBe(200);
    const place = stored(plans)!.fieldClock!.parentId;
    const at = ++clock;
    const thread = { id: "thread", pageId: "notes", anchorStart: null, anchorEnd: null, quote: "", resolvedAt: null, resolvedBy: null, createdAt: at, syncClock: at };
    const comment = { id: "comment", threadId: "thread", authorId: await robin.id(), body: "Looks good", editedAt: null, createdAt: at, syncClock: at };
    // On the computer Ideas is still at the top. A new page below it, a new table below that, and Plans was moved below the table's row.
    const applied = await push(
      send,
      to(plans, "row"),
      pageChange("row", "table", { kind: "row", props: { amount: 3 } }),
      columnChange("amount", "table", "number", {}, "Amount"),
      pageChange("table", "group", { kind: "database" }),
      pageChange("notes", "group"),
      pageChange("group", ideas),
      { entity: "thread", id: "thread", data: thread },
      { entity: "comment", id: "comment", data: comment },
    );
    expect(applied).toBe(7);
    expect([ideas, plans, "group", "notes", "table", "row"].map(parentOf)).toEqual([plans, null, ideas, "group", "group", "table"]);
    expect(stored(plans)!.fieldClock!.parentId).toBe(place);
    const database = (await robin.get("/api/databases/table")).json().database;
    expect(database.rows).toEqual([expect.objectContaining({ id: "row", values: expect.objectContaining({ amount: 3 }) })]);
    expect((await robin.get("/api/pages/notes/comments")).json().threads[0].comments[0].body).toBe("Looks good");
    expect(inCircles()).toEqual([]);
  });

  it("stays in its database when it is a row and a new page or the database can go to the top instead", async () => {
    for (const [i, round] of orders(["row", "table", "group"] as const).entries()) {
      // A page of an earlier push waits for the row. The row is in a new table, that is in a new page, and that below the page that waits.
      const [waits, row, table, group] = ["waits", "row", "table", "group"].map((id) => `${id}-${i}`) as [string, string, string, string];
      expect(await push(send, to(waits, row))).toBe(1);
      const since = everythingFor().seq;
      const changes = {
        row: pageChange(row, table, { kind: "row", props: { [`amount-${i}`]: 3 } }),
        table: pageChange(table, group, { kind: "database" }),
        group: pageChange(group, waits),
      };
      expect(await push(send, ...round.map((name) => changes[name]), columnChange(`amount-${i}`, table, "number", {}, "Amount"))).toBe(4);
      expect([group, table, row, waits].map(parentOf)).toEqual([null, null, table, row]);
      const database = (await robin.get(`/api/databases/${table}`)).json().database;
      expect(database.rows).toEqual([expect.objectContaining({ id: row, values: expect.objectContaining({ [`amount-${i}`]: 3 }) })]);
      // The computer that sent them is told of the two that are elsewhere now.
      expect(everythingFor("computer-0001", since).changes.map((c) => c.id).sort()).toEqual([group, table].sort());
    }
    expect(inCircles()).toEqual([]);
  });

  describe("stays in its database when it is a row and nothing else on the circle is new: the page that waited for it goes to the top", () => {
    /** That page, with another one below it and the database below that, from an earlier push. */
    const wait = async (waits: string, table: string) =>
      expect(await push(send, to(waits, `row of ${table}`), pageChange(`above ${table}`, waits), pageChange(table, `above ${table}`, { kind: "database" }))).toBe(3);

    it("in whatever order the rows and the page itself come", async () => {
      for (const [i, round] of orders(["row", "beside", "waits", "below"] as const).entries()) {
        const [waits, table] = [`waits-${i}`, `table-${i}`];
        await wait(waits, table);
        const since = everythingFor().seq;
        const row = `row of ${table}`;
        const changes = {
          row: pageChange(row, table, { kind: "row" }),
          beside: pageChange(`beside-${i}`, table, { kind: "row" }),
          // Once more below the row, with a later time and a new title.
          waits: pageChange(waits, row, { title: "Waited" }),
          below: pageChange(`below-${i}`, row),
        };
        await push(send, ...round.map((name) => changes[name]));
        expect([waits, `above ${table}`, table, row, `beside-${i}`, `below-${i}`].map(parentOf)).toEqual([null, waits, `above ${table}`, table, table, row]);
        expect(stored(waits)!.title).toBe("Waited");
        const rows = (await robin.get(`/api/databases/${table}`)).json().database.rows as { id: string }[];
        expect(rows.map((r) => r.id).sort()).toEqual([row, `beside-${i}`].sort());
        // Only of that page hears the computer that sent all this, with a time later than the one it sent.
        const back = everythingFor("computer-0001", since).changes;
        expect(back.map((c) => [c.id, c.data.parentId])).toEqual([[waits, null]]);
        expect(back[0]!.data.fieldClock.parentId).toBeGreaterThan(changes.waits.data.fieldClock.parentId!);
        // It is a page like any other: the next place it gets is taken.
        expect(await push(send, to(waits, null, back[0]!.data.fieldClock.parentId + 1), pageChange(`later-${i}`, null))).toBe(2);
      }
      expect(inCircles()).toEqual([]);
    });

    it("also when that is a page of another space, for an editor of both; else the row is left out as any id that others wait for", async () => {
      const plans = await admin.createPage(office, "Plans");
      const table = await makeDatabase(robin, own, "Tasks");
      // As an earlier version could store it: a page of the office waits for the row, and the database is below that page.
      const hang = (id: string, parentId: string) => app.db.update(pages).set({ parentId }).where(eq(pages.id, id)).run();
      hang(plans, "late");
      hang(table, plans);
      const before = everythingIn(office);
      expect(await push(send, pageChange("late", table, { kind: "row" }))).toBe(0);
      expect(stored("late")).toBeUndefined();
      expect(everythingIn(office)).toEqual(before);
      await join("editor");
      const { seq } = changesSince(app.db, office, 0, null, 1000);
      expect(await push(send, pageChange("late", table, { kind: "row" }))).toBe(1);
      expect([plans, table, "late"].map(parentOf)).toEqual([null, plans, table]);
      expect(stored(plans)!.workspaceId).toBe(office);
      expect(changesSince(app.db, office, seq, "computer-0001").changes).toEqual([expect.objectContaining({ id: plans, data: expect.objectContaining({ parentId: null }) })]);
      expect(inCircles()).toEqual([]);
    });

    it("and so does the hidden page of a synced block", async () => {
      expect(await push(send, to("first", "block"), pageChange("second", "first"))).toBe(2);
      expect(await push(send, pageChange("block", "second", { kind: "block" }))).toBe(1);
      expect(["first", "second", "block"].map(parentOf)).toEqual([null, "first", "second"]);
      // A row or a block that waited doesn't go there either, but the nearest page that can.
      expect(await push(send, pageChange("hidden", "late", { kind: "block" }), pageChange("page", "hidden"), pageChange("list", "page", { kind: "database" }))).toBe(3);
      expect(await push(send, pageChange("late", "list", { kind: "row" }))).toBe(1);
      expect(["hidden", "page", "list", "late"].map(parentOf)).toEqual(["late", null, "page", "list"]);
      expect(inCircles()).toEqual([]);
    });
  });

  it("is still left out when it is new and something else keeps it out: an id that others wait for, or a parent elsewhere", async () => {
    const plans = await admin.createPage(office, "Plans");
    expect(await pushTo(office, bySession(admin), pageChange("waits", "awaited", {}, office))).toBe(1);
    const before = [everythingIn(own), everythingIn(office)];
    for (const round of orders([["awaited", "below"], ["below", "beside"], ["beside", "awaited"]] as const))
      expect(await push(send, ...round.map(([id, parent]) => to(id, parent)))).toBe(0);
    for (const round of orders([["one", "two"], ["two", plans], [plans, "one"]] as const))
      expect(await push(send, ...round.map(([id, parent]) => to(id, parent)))).toBe(0);
    expect([everythingIn(own), everythingIn(office)]).toEqual(before);
  });

  it("is told by where every page stands once the whole push is stored", async () => {
    const plans = await admin.createPage(office, "Plans");
    const swap = async (titles: [string, string], changes: (under: string, over: string) => object[]) => {
      const [under, over] = (await make(...titles)) as [string, string];
      expect(await push(send, to(under, over))).toBe(1);
      const applied = await push(send, ...changes(under, over));
      return [applied, parentOf(under) === over ? "over" : parentOf(under), parentOf(over) === under ? "under" : parentOf(over)];
    };
    // The two change places: the one above goes below, and the one below goes to the top, whichever comes first.
    expect(await swap(["A", "B"], (under, over) => [to(over, under), to(under, null)])).toEqual([2, null, "under"]);
    expect(await swap(["C", "D"], (under, over) => [to(under, null), to(over, under)])).toEqual([2, null, "under"]);
    // The one below doesn't go: its move is older than the one it had, or leads out of the space.
    const old = (under: string) => to(under, null, 1);
    expect(await swap(["E", "F"], (under, over) => [old(under), to(over, under)])).toEqual([0, "over", null]);
    expect(await swap(["G", "H"], (under, over) => [to(over, under), old(under)])).toEqual([0, "over", null]);
    expect(await swap(["I", "J"], (under, over) => [to(under, plans), to(over, under)])).toEqual([0, "over", null]);
    // A page that stays because of a circle can close another one with the place it keeps.
    const [a, x, y] = (await make("K", "L", "M")) as [string, string, string];
    expect(await push(send, to(x, a))).toBe(1);
    for (const round of orders([[x, y], [y, x], [a, x]] as const)) {
      expect(await push(send, ...round.map(([id, parent]) => to(id, parent)))).toBe(0);
      expect([a, x, y].map(parentOf)).toEqual([null, a, null]);
    }
  });

  it("isn't stored by a page that is its own parent, or that comes twice in a push", async () => {
    const [a, b] = (await make("A", "B")) as [string, string];
    expect(await push(send, to(a, a), to("own", "own"))).toBe(1);
    expect([parentOf(a), parentOf("own")]).toEqual([null, null]);
    // The later of its two moves counts, wherever it stands in the push. The app sends each page once.
    const [toB, toTop] = [to(a, b), to(a, null)];
    await push(send, toTop, to(b, a), toB);
    expect([parentOf(a), parentOf(b)]).toEqual([null, a]);
    const [top, below] = [to(b, null), to("twice", b)];
    await push(send, below, top, to("twice", null), to(b, "twice"));
    expect(inCircles()).toEqual([]);
    expect([parentOf("twice"), parentOf(b)]).toEqual([null, "twice"]);
  });

  it("isn't taken through the trash, through a page of another space or at the end of a very long way either", async () => {
    const [a, b] = (await make("A", "B")) as [string, string];
    expect((await robin.post(`/api/pages/${a}/move`, { parentId: b })).statusCode).toBe(200);
    expect((await robin.delete(`/api/pages/${a}`)).statusCode).toBe(200);
    expect(await push(send, to(b, a))).toBe(0);
    expect((await robin.delete(`/api/pages/${b}`)).statusCode).toBe(200);
    expect(await push(send, to(b, a))).toBe(0);
    // An earlier version could leave a page of one space below a page of another.
    const [plans, c] = [await admin.createPage(office, "Plans"), await robin.createPage(own, "C")];
    app.db.update(pages).set({ parentId: plans }).where(eq(pages.id, b)).run();
    app.db.update(pages).set({ parentId: c }).where(eq(pages.id, plans)).run();
    expect(await push(send, to(c, a))).toBe(0);
    // Further up than the app looks when it opens a page.
    const far = (i: number) => `far-${i}`;
    app.db.transaction((tx) => {
      for (let i = 0; i < 1500; i++) tx.insert(pages).values({ id: far(i), workspaceId: own, parentId: i ? far(i - 1) : null }).run();
    });
    expect(await push(send, to(far(0), far(1499)))).toBe(0);
    expect(await push(send, to(far(0), "joint"), to("joint", far(1499)))).toBe(1);
    expect([parentOf(far(0)), parentOf("joint")]).toEqual([null, far(1499)]);
    expect(inCircles()).toEqual([]);
  });

  it("asks nothing more for each page of a large push", async () => {
    const ideas = await makeDatabase(robin, own, "Ideas");
    const cost = async (n: number, name: string) => {
      const rows = Array.from({ length: n }, (_, i) => pageChange(`${name}-${i}`, ideas, { kind: "row" }));
      const statements = vi.spyOn(app.db.$client, "prepare");
      expect(await push(send, ...rows)).toBe(n);
      const count = statements.mock.calls.length;
      statements.mockRestore();
      return count;
    };
    const [few, many] = [await cost(100, "few"), await cost(300, "many")];
    // What one more row costs: it is looked up and written.
    expect((many - few) / 200).toBeLessThan(3);
  });

  it("leaves no circle after any pushes, and the order of the changes in each makes no difference", async () => {
    // The same pushes go into two spaces, into the second one with the changes of each in another order.
    const spaces = [own, await makeSpace(robin, "Crew")] as const;
    let seed = 20;
    const random = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2147483648), Math.floor((seed / 2147483648) * n));
    const names = Array.from({ length: 7 }, (_, i) => `page-${i}`);
    const inSpace = (space: number, name: string) => `${space}-${name}`;
    const placesIn = (space: number) => {
      const rows = app.db.select({ id: pages.id, parentId: pages.parentId }).from(pages).where(eq(pages.workspaceId, spaces[space]!)).all();
      return Object.fromEntries(rows.filter((r) => r.id.includes("-page-")).map((r) => [r.id.slice(2), r.parentId?.slice(2) ?? null]));
    };
    let [left, honest, top] = [0, 0, 0];
    for (let round = 0; round < 90; round++) {
      const before = placesIn(0) as Record<string, string | null>;
      const moves = Array.from({ length: 1 + random(4) }, () => ({ name: names[random(7)]!, parent: random(5) ? names[random(7)]! : null }));
      const at = moves.map(() => (clock += 1));
      const changes = (space: number) =>
        moves.map(({ name, parent }, i) => {
          const change = pageChange(inSpace(space, name), parent && inSpace(space, parent), {}, spaces[space]!);
          return { ...change, data: { ...change.data, title: name, fieldClock: { parentId: at[i]!, title: at[i]! } } };
        });
      const since = everythingFor().seq;
      await pushTo(spaces[0], send, ...changes(0));
      await pushTo(spaces[1], send, ...changes(1).sort(() => random(3) - 1));
      expect(inCircles(), JSON.stringify({ round, before, moves })).toEqual([]);
      const after = placesIn(0) as Record<string, string | null>;
      expect(placesIn(1), JSON.stringify({ round, before, moves })).toEqual(after);
      // Where nothing leads back, everything is where the push puts it.
      const wanted: Record<string, string | null> = { ...before };
      for (const { name, parent } of moves) wanted[name] = parent;
      const leadsBack = Object.keys(wanted).some((name) => {
        const met = new Set<string>();
        let to: string | null | undefined = name;
        while (to && !met.has(to)) to = (met.add(to), wanted[to]);
        return !!to;
      });
      // No new page is left out: it is where the push puts it or at the top, and in that case the computer that sent it hears of it.
      const added = Object.keys(wanted).filter((name) => !(name in before));
      for (const name of added) expect([wanted[name], null], JSON.stringify({ name, round, before, moves })).toContain(after[name]);
      const elsewhere = added.filter((name) => after[name] !== wanted[name]);
      expect(everythingFor("computer-0001", since).changes.map((c) => c.id).sort()).toEqual(elsewhere.map((name) => inSpace(0, name)).sort());
      top += elsewhere.length;
      if (leadsBack) left++;
      else {
        honest++;
        expect(after, JSON.stringify({ round, before, moves })).toEqual(wanted);
      }
      // Now and then everything starts anew, or little would still move.
      if (round % 10 === 9) for (const space of [0, 1]) await pushTo(spaces[space]!, send, ...names.map((name) => gone("page", inSpace(space, name))));
    }
    expect(Math.min(left, honest, top)).toBeGreaterThan(10);
  });
});

describe("the other side of a two-way relation", () => {
  /** The database elsewhere, its columns by name, and a row with something in each. */
  let customers: string;
  let col: Record<"Note" | "Kinds" | "Approved by" | "Links" | "Pair", string>;
  let customer: string;
  /** Where the pair of the column "Pair" is. */
  let firms: string;
  let mine: string;

  beforeEach(async () => {
    customers = await makeDatabase(admin, office, "Customers");
    firms = await makeDatabase(admin, office, "Firms");
    mine = await makeDatabase(robin, own, "Ideas");
    const kinds = [{ id: "kind-1", name: "Big", color: "red" }, { id: "kind-2", name: "Loyal", color: "blue" }];
    col = {
      Note: (await makeColumn(admin, customers, "Note", "text")).id,
      Kinds: (await makeColumn(admin, customers, "Kinds", "multi_select", { options: kinds })).id,
      "Approved by": (await makeColumn(admin, customers, "Approved by", "person")).id,
      Links: (await makeColumn(admin, customers, "Links", "relation", { databaseId: customers })).id,
      Pair: (await makeColumn(admin, customers, "Pair", "relation", { databaseId: firms }, { twoWay: true })).id,
    };
    customer = await makeRow(admin, customers, "Harbour Ltd", { [col.Note]: "abc", [col.Kinds]: ["kind-1", "kind-2"], [col["Approved by"]]: [await admin.id()] });
  });
  const there = () => ({ cells: cells(customer), columns: columnsOf(customers), firms: columnsOf(firms) });
  /** Stores a column as a push did before it was looked at. */
  const store = (id: string, databaseId: string, config: Config) =>
    app.db.insert(databaseProperties).values({ id, databaseId, name: "Stored", type: "relation", config, position: 9 }).run();

  /** Who tries it, and the database that the pushed relation leads to: their own, or the other one where they may edit it. */
  const people = [
    { who: "a stranger to the space", role: null, token: false },
    { who: "a viewer of the space", role: "viewer", token: false },
    { who: "a token that doesn't cover the space, of an editor", role: "editor", token: true },
  ] as const;
  for (const { who, role, token } of people) {
    describe(`isn't written by ${who}`, () => {
      let send: Send;
      let target: string;
      beforeEach(async () => {
        if (role) await join(role);
        send = token ? await byToken() : bySession(robin);
        target = token ? customers : mine;
      });
      /** The relation, by a push, or stored by an earlier version. */
      const aim = async (how: "pushed" | "stored", id: string, twinPropertyId: string) => {
        const config = { databaseId: target, twinPropertyId };
        if (how === "stored") store(id, mine, config);
        else await push(send, columnChange(id, mine, "relation", config));
      };

      for (const how of ["pushed", "stored"] as const) {
        it(`with a ${how} relation, when a row is duplicated`, async () => {
          for (const [i, twin] of [col.Note, col.Kinds, col["Approved by"], col.Links, col.Pair, "no-column"].entries()) {
            const before = there();
            await aim(how, `aimed-${i}`, twin);
            await push(send, pageChange(`row-${i}`, mine, { kind: "row", props: { [`aimed-${i}`]: [customer] } }));
            const copy = await send("POST", `/api/databases/${mine}/rows/row-${i}/duplicate`, {});
            expect(copy.statusCode, copy.body).toBe(200);
            expect.soft(there(), twin).toEqual(before);
          }
        });

        it(`with a ${how} relation, when a cell is emptied`, async () => {
          // The pushed row has the id of what is to go from the cell there.
          for (const [i, [twin, value]] of ([[col.Kinds, "kind-1"], [col["Approved by"], await admin.id()]] as const).entries()) {
            const before = there();
            await aim(how, `aimed-${i}`, twin);
            await push(send, pageChange(value, mine, { kind: "row", props: { [`aimed-${i}`]: [customer] } }));
            await send("PATCH", `/api/databases/${mine}/rows/${value}`, { values: { [`aimed-${i}`]: null } });
            expect.soft(there(), twin).toEqual(before);
          }
        });

        it(`with a ${how} relation, when a row is made from a template`, async () => {
          for (const [i, twin] of [col.Note, col.Links].entries()) {
            const before = there();
            await aim(how, `aimed-${i}`, twin);
            await push(send, pageChange(`template-${i}`, mine, { kind: "row", template: true, props: { [`aimed-${i}`]: [customer] } }));
            const made = await send("POST", `/api/databases/${mine}/rows`, { templateId: `template-${i}` });
            expect(made.statusCode, made.body).toBe(200);
            expect.soft(there(), twin).toEqual(before);
          }
        });

        it(`with a ${how} relation, when that column is deleted`, async () => {
          for (const [i, twin] of [col.Pair, col.Links].entries()) {
            const before = there();
            await aim(how, `aimed-${i}`, twin);
            const left = await send("DELETE", `/api/databases/${mine}/properties/aimed-${i}`);
            expect.soft(left.statusCode).toBe(how === "pushed" ? 404 : 200);
            expect.soft(there(), twin).toEqual(before);
            // The same by a push.
            await aim(how, `again-${i}`, twin);
            await push(send, gone("property", `again-${i}`));
            expect.soft(there(), twin).toEqual(before);
          }
        });
      }
    });
  }

  it("is no column of another database, nor one that has its own other side or isn't a relation leading back", async () => {
    const send = bySession(robin);
    const plans = await makeDatabase(robin, own, "Plans");
    const text = (await makeColumn(robin, plans, "Text", "text")).id;
    const elsewhere = (await makeColumn(robin, plans, "Elsewhere", "relation", { databaseId: plans })).id;
    const taken = (await makeColumn(robin, plans, "Taken", "relation", { databaseId: mine }, { twoWay: true })).config.twinPropertyId as string;
    const pairOf = columnsOf(plans).find((c) => c.name === "Taken")!.id;
    for (const twinPropertyId of [col.Note, col.Pair, text, elsewhere, pairOf, [text], { id: text }]) {
      expect(await push(send, columnChange("new-relation", mine, "relation", { databaseId: plans, twinPropertyId })), String(twinPropertyId)).toBe(0);
      expect(columnOf("new-relation")).toBeUndefined();
    }
    // Nor does a stored relation get one of these.
    const oneWay = (await makeColumn(robin, mine, "Plan", "relation", { databaseId: plans })).id;
    expect(await push(send, columnChange(oneWay, mine, "relation", { databaseId: plans, twinPropertyId: pairOf }))).toBe(0);
    expect(columnOf(oneWay)!.config.twinPropertyId).toBeNull();
    expect([columnOf(taken)!.config.twinPropertyId, columnOf(pairOf)!.config.twinPropertyId]).toEqual([pairOf, taken]);
  });

  it("stays when somebody who can't edit its database pushes the relation without it", async () => {
    // Made by the administrator, who may edit both.
    await join("viewer");
    const team = (await admin.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    expect((await admin.put(`/api/workspaces/${team}/members`, { userId: await robin.id(), role: "editor" })).statusCode).toBe(200);
    const tickets = await makeDatabase(admin, team, "Tickets");
    const link = await makeColumn(admin, tickets, "Customer", "relation", { databaseId: customers }, { twoWay: true });
    const twin = link.config.twinPropertyId as string;
    const pushThere = async (config: Config, name: string) => {
      const res = await robin.post(`/api/sync/${team}/push`, { peer: "computer-0001", changes: [columnChange(link.id, tickets, "relation", config, name)] });
      expect(res.statusCode, res.body).toBe(200);
      return res.json().applied as number;
    };
    expect(await pushThere({ databaseId: customers, twinPropertyId: null }, "Cut")).toBe(0);
    expect(await pushThere({ databaseId: customers }, "Cut")).toBe(0);
    expect(columnOf(link.id)).toMatchObject({ name: "Customer", config: { twinPropertyId: twin } });
    // They may rename it as before.
    expect(await pushThere(link.config, "Client")).toBe(1);
    // Gone there, as when it was deleted by somebody who may.
    app.db.delete(databaseProperties).where(eq(databaseProperties.id, twin)).run();
    expect(await pushThere({ databaseId: customers, twinPropertyId: null }, "Client")).toBe(1);
    expect(columnOf(link.id)!.config.twinPropertyId).toBeNull();
  });

  it("is kept in step in both directions, whichever side was pushed first", async () => {
    await join("editor");
    const send = bySession(robin);
    const pushOffice = async (...changes: object[]) => {
      const res = await robin.post(`/api/sync/${office}/push`, { peer: "computer-0001", changes });
      expect(res.statusCode, res.body).toBe(200);
      return res.json().applied as number;
    };
    // Each side in a push of its own space, one way round and the other.
    const [a, b] = [columnChange("a", mine, "relation", { databaseId: customers, twinPropertyId: "b" }), columnChange("b", customers, "relation", { databaseId: mine, twinPropertyId: "a" })];
    expect([await push(send, a), await pushOffice(b)]).toEqual([1, 1]);
    const [c, d] = [columnChange("c", mine, "relation", { databaseId: customers, twinPropertyId: "d" }), columnChange("d", customers, "relation", { databaseId: mine, twinPropertyId: "c" })];
    expect([await pushOffice(d), await push(send, c)]).toEqual([1, 1]);
    // Both in one push: two databases of the space, and one that leads to itself.
    const plans = await makeDatabase(robin, own, "Plans");
    const both = [columnChange("e", mine, "relation", { databaseId: plans, twinPropertyId: "f" }), columnChange("f", plans, "relation", { databaseId: mine, twinPropertyId: "e" })];
    const self = [columnChange("g", mine, "relation", { databaseId: mine, twinPropertyId: "h" }), columnChange("h", mine, "relation", { databaseId: mine, twinPropertyId: "g" })];
    expect(await push(send, ...both, ...self)).toBe(4);
    // Stored one-way while the pair was being made (an import): the two sides follow one after the other.
    expect(await push(send, columnChange("i", mine, "relation", { databaseId: plans }), columnChange("j", plans, "relation", { databaseId: mine }))).toBe(2);
    expect(await push(send, columnChange("i", mine, "relation", { databaseId: plans, twinPropertyId: "j" }))).toBe(1);
    expect(await push(send, columnChange("j", plans, "relation", { databaseId: mine, twinPropertyId: "i" }))).toBe(1);

    const [idea, second, plan] = [await makeRow(robin, mine, "An idea"), await makeRow(robin, mine, "Another idea"), await makeRow(robin, plans, "A plan")];
    const pairs = [["a", "b", mine, idea, customers, customer], ["c", "d", mine, idea, customers, customer], ["e", "f", mine, idea, plans, plan], ["g", "h", mine, idea, mine, second], ["i", "j", mine, idea, plans, plan]] as const;
    for (const [one, two, here, row, target, other] of pairs) {
      const write = async (database: string, id: string, column: string, value: string[] | null) => {
        const res = await robin.patch(`/api/databases/${database}/rows/${id}`, { values: { [column]: value } });
        expect(res.statusCode, res.body).toBe(200);
      };
      await write(here, row, one, [other]);
      expect(cells(other)[two], `${one} to ${two}`).toEqual([row]);
      await write(target, other, two, null);
      expect(cells(row)[one], `${two} to ${one}`).toBeUndefined();
      await write(target, other, two, [row]);
      expect(cells(row)[one]).toEqual([other]);
      // A copy is linked too, also to a row that went to the trash, which stays in step when the link goes.
      const copy = (await robin.post(`/api/databases/${here}/rows/${row}/duplicate`, {})).json().row.id as string;
      expect(cells(other)[two]).toContain(copy);
      app.db.update(pages).set({ deletedAt: new Date() }).where(eq(pages.id, other)).run();
      await write(here, row, one, null);
      expect(cells(other)[two]).toEqual([copy]);
      app.db.update(pages).set({ deletedAt: null }).where(eq(pages.id, other)).run();
      // Deleting one side leaves the other one, one-way.
      expect((await robin.delete(`/api/databases/${here}/properties/${one}`)).statusCode).toBe(200);
      expect(columnOf(two)).toMatchObject({ type: "relation", config: { twinPropertyId: null } });
    }
    expect(cells(customer)[col.Note]).toBe("abc");
  });

  it("is written over a cell of the wrong shape", async () => {
    const plans = await makeDatabase(robin, own, "Plans");
    const link = await makeColumn(robin, mine, "Plan", "relation", { databaseId: plans }, { twoWay: true });
    const twin = link.config.twinPropertyId as string;
    const [idea, plan] = [await makeRow(robin, mine, "An idea"), await makeRow(robin, plans, "A plan")];
    const send = bySession(robin);
    for (const wrong of [5, true, { a: 1 }, "text"]) {
      expect(await push(send, pageChange(idea, mine, { kind: "row", props: { [link.id]: wrong } }), pageChange(plan, plans, { kind: "row", props: { [twin]: wrong } }))).toBe(2);
      const res = await robin.patch(`/api/databases/${mine}/rows/${idea}`, { values: { [link.id]: [plan] } });
      expect(res.statusCode, res.body).toBe(200);
      expect([cells(idea)[link.id], cells(plan)[twin]]).toEqual([[plan], [idea]]);
    }
  });

  it("leaves rows elsewhere alone when a sub-item gets another parent", async () => {
    expect((await robin.put(`/api/databases/${mine}/structure`, { subItems: true })).statusCode).toBe(200);
    const role = (name: string) => columnsOf(mine).find((c) => c.config.role === name)!.id;
    const [parent, child] = [await makeRow(robin, mine, "Parent"), await makeRow(robin, mine, "Child")];
    await push(bySession(robin), pageChange(child, mine, { kind: "row", props: { [role("parent")]: [customer] } }));
    const before = stored(customer)!;
    await new Promise((r) => setTimeout(r, 5));
    const res = await robin.patch(`/api/databases/${mine}/rows/${parent}`, { values: { [role("children")]: [child] } });
    expect(res.statusCode, res.body).toBe(200);
    expect(cells(child)[role("parent")]).toEqual([parent]);
    expect(stored(customer)).toEqual(before);
  });
});

describe("a pushed cell of the wrong shape", () => {
  it("leaves the rest of its list readable", async () => {
    const database = await makeDatabase(robin, own, "Ideas");
    const people = (await makeColumn(robin, database, "People", "person")).id;
    const row = await makeRow(robin, database, "A row");
    const me = await robin.id();
    await push(bySession(robin), pageChange(row, database, { kind: "row", props: { [people]: [5, me, null] } }));
    const opened = (await robin.get(`/api/databases/${database}`)).json();
    expect(opened.database.rows[0].values[people]).toEqual([me]);
  });

  for (const type of ["person", "multi_select", "relation", "file", "date"]) {
    it(`reads as empty in a ${type} column, and everything still answers`, async () => {
      const database = await makeDatabase(robin, own, "Ideas");
      const kinds = [{ id: "kind-1", name: "Big", color: "red" }, { id: "kind-2", name: "Loyal", color: "blue" }];
      const config = type === "relation" ? { databaseId: database } : type === "multi_select" ? { options: kinds } : {};
      const column = (await makeColumn(robin, database, "Column", type, config)).id;
      // Another database reads it through a relation, a rollup and a formula.
      const reader = await makeDatabase(robin, own, "Reader");
      const link = (await makeColumn(robin, reader, "Link", "relation", { databaseId: database })).id;
      const rollup = (await makeColumn(robin, reader, "Rollup", "rollup", { relationPropertyId: link, ...(type === "relation" ? {} : { targetPropertyId: column, rollupFunction: "show_original" }) })).id;
      await makeColumn(robin, database, "Formula", "formula", { expression: 'format(prop("Column"))' });
      const row = await makeRow(robin, database, "A row");
      await makeRow(robin, reader, "Reads it", { [link]: [row] });
      for (const wrong of [5, true, { a: 1 }, "text", [5], [true], [null], [{ a: 1 }], [["x"]]]) {
        const what = JSON.stringify(wrong);
        expect(await push(bySession(robin), pageChange(row, database, { kind: "row", props: { [column]: wrong } })), what).toBe(1);
        const opened = await robin.get(`/api/databases/${database}`);
        expect(opened.statusCode, `${what} ${opened.body}`).toBe(200);
        expect(opened.json().database.rows[0].values[column] ?? [], what).toEqual([]);
        const filtered = { filters: [{ propertyId: column, operator: "is_not_empty" }] };
        const answers = [
          await robin.get(`/api/databases/${database}/rows/${row}?includeFileProperties=true`),
          await robin.post(`/api/databases/${database}/query`, {}),
          await robin.post(`/api/databases/${database}/query`, filtered),
          await robin.post(`/api/databases/${database}/query`, { sorts: [{ propertyId: column, direction: "asc" }] }),
          await robin.get(`/api/databases/${database}/export?format=csv`),
          await robin.get(`/api/databases/${database}/export?format=json`),
          await robin.get(`/api/databases/${reader}`),
          await robin.post(`/api/databases/${reader}/query`, {}),
          await robin.get(`/api/databases/${reader}/export?format=csv`),
        ];
        for (const a of answers) expect(a.statusCode, `${what} ${a.body}`).toBe(200);
        expect(answers[6]!.json().database.rows[0].values[rollup] ?? null, what).toBeNull();
      }
      // An option can be taken from the column whatever the cells hold, and the cell can be filled again.
      if (type === "multi_select") {
        await push(bySession(robin), pageChange(row, database, { kind: "row", props: { [column]: 5 } }));
        expect((await robin.patch(`/api/databases/${database}/properties/${column}`, { config: { options: [kinds[0]] } })).statusCode).toBe(200);
      }
      const value = { person: [await robin.id()], relation: [row], multi_select: ["kind-1"], date: { start: "2026-05-01", end: null } }[type] ?? null;
      const res = await robin.patch(`/api/databases/${database}/rows/${row}`, { values: { [column]: value } });
      expect(res.statusCode, res.body).toBe(200);
      expect(res.json().row.values[column] ?? null).toEqual(value);
    });
  }
});

describe("a pushed cell of the wrong shape, where the stored cells are read", () => {
  const day = (start: string, end: string | null = null) => ({ start, end });
  /** A database where moving a row also moves the rows it blocks. */
  const makeTasks = async () => {
    const tasks = await makeDatabase(robin, own, "Tasks");
    const when = (await makeColumn(robin, tasks, "When", "date")).id;
    expect((await robin.put(`/api/databases/${tasks}/structure`, { dependencies: true })).statusCode).toBe(200);
    const blocks = columnsOf(tasks).find((c) => c.config.role === "blocks")!;
    expect((await robin.patch(`/api/databases/${tasks}/properties/${blocks.id}`, { config: { ...blocks.config, shiftDependents: true } })).statusCode).toBe(200);
    return { tasks, when, blocks };
  };

  it("is no date for the rows that move along with the ones they wait for", async () => {
    const { tasks, when, blocks } = await makeTasks();
    const second = await makeRow(robin, tasks, "Second", { [when]: day("2026-05-10", "2026-05-12") });
    const first = await makeRow(robin, tasks, "First", { [when]: day("2026-05-01"), [blocks.id]: [second] });
    const change = async (body: object) => {
      const res = await robin.patch(`/api/databases/${tasks}/rows/${first}`, body);
      expect(res.statusCode, res.body).toBe(200);
    };
    const wrongDates: unknown[] = [{ start: 5 }, { start: 5, end: null }, { start: "2026-05-01", end: 5 }, { start: { a: 1 } }, { start: null, end: "2026-05-01" }, [day("2026-05-01")], 5, "text"];
    // Texts that are no day of the calendar.
    wrongDates.push(day("someday"), day("2026-05-01", "someday"), day("someday", "2026-05-01"), day("2026-13-45"), day(""));
    for (const wrong of wrongDates) {
      // In the row that is changed: any change of it goes through, and moves nothing.
      expect(await push(bySession(robin), pageChange(first, tasks, { kind: "row", props: { [when]: wrong } }))).toBe(1);
      await change({ title: "First, changed" });
      await change({ values: { [when]: day("2026-05-01") } });
      expect(cells(second)[when], JSON.stringify(wrong)).toEqual(day("2026-05-10", "2026-05-12"));
      // In the row that waits for it: it stays as it is.
      expect(await push(bySession(robin), pageChange(second, tasks, { kind: "row", props: { [when]: wrong } }))).toBe(1);
      await change({ values: { [when]: day("2026-05-03") } });
      expect(cells(second)[when]).toEqual(wrong);
      expect(await push(bySession(robin), pageChange(first, tasks, { kind: "row", props: { [when]: day("2026-05-01") } }), pageChange(second, tasks, { kind: "row", props: { [when]: day("2026-05-10", "2026-05-12") } }))).toBe(2);
    }
    // Real dates move as before.
    await change({ values: { [when]: day("2026-05-03") } });
    expect(cells(second)[when]).toEqual(day("2026-05-12", "2026-05-14"));
  });

  it("leaves out what names no row where a row moves the rows it blocks", async () => {
    const { tasks, when, blocks } = await makeTasks();
    const third = await makeRow(robin, tasks, "Third", { [when]: day("2026-05-20") });
    const second = await makeRow(robin, tasks, "Second", { [when]: day("2026-05-10"), [blocks.id]: [third] });
    const first = await makeRow(robin, tasks, "First", { [when]: day("2026-05-01"), [blocks.id]: [second] });
    const wrong = [{ a: 1 }, null, 5, true, ["x"]];
    // In the row that is moved, and in one that moves along.
    for (const [row, id] of [[first, second], [second, third]] as const)
      expect(await push(bySession(robin), pageChange(row, tasks, { kind: "row", props: { [blocks.id]: [...wrong, id] } }))).toBe(1);
    const res = await robin.patch(`/api/databases/${tasks}/rows/${first}`, { values: { [when]: day("2026-05-03") } });
    expect(res.statusCode, res.body).toBe(200);
    expect([first, second, third].map((row) => cells(row)[when])).toEqual([day("2026-05-03"), day("2026-05-12"), day("2026-05-22")]);
  });

  /** The rows of an exported zip, by title, and the files that it names, with the SHA-256 it gives them. */
  const unzip = async (bytes: Buffer) => {
    const entries = await new Promise<Record<string, string>>((resolve, reject) =>
      yauzl.fromBuffer(bytes, { lazyEntries: true }, (err, zip) => {
        if (err || !zip) return reject(err);
        const out: Record<string, string> = {};
        zip.on("end", () => resolve(out));
        zip.on("entry", (entry: yauzl.Entry) =>
          zip.openReadStream(entry, (e, stream) => {
            if (e || !stream) return reject(e);
            const chunks: Buffer[] = [];
            stream.on("data", (c: Buffer) => chunks.push(c));
            stream.on("end", () => {
              out[entry.fileName] = Buffer.concat(chunks).toString("utf8");
              zip.readEntry();
            });
          }),
        );
        zip.readEntry();
      }),
    );
    const rows = entries["rows.jsonl"]!.split("\n").filter(Boolean).map((l) => JSON.parse(l) as { title: string; values: Config });
    const files = JSON.parse(entries["database.json"]!).files as { attachmentId: string; name: string; sha256: string | null }[];
    return {
      cells: Object.fromEntries(rows.map((r) => [r.title, r.values])),
      files: files.map((f) => [f.attachmentId, f.name]),
      hashes: files.map((f) => f.sha256),
    };
  };

  for (const type of ["file", "relation"] as const)
    it(`is left out of the zip export in a ${type} column, which still answers`, async () => {
      const database = await makeDatabase(robin, own, "Ideas");
      const column = (await makeColumn(robin, database, "Column", type, type === "relation" ? { databaseId: database } : {})).id;
      const other = await makeRow(robin, database, "Other");
      const row = await makeRow(robin, database, "A row");
      const [good, id] = type === "file" ? [{ id: randomUUID(), name: "plan.pdf" }, "id"] : [other, null];
      const mixed = [null, ["x"], { id: null, name: 7 }, { a: 1 }, 5, good];
      for (const [wrong, kept] of [[[null], []], [[{ a: 1 }], []], [[null, ["x"], { id: null, name: 7 }], []], [mixed, [good]], [5, undefined], [{ a: 1 }, undefined], ["text", undefined]]) {
        const what = JSON.stringify(wrong);
        expect(await push(bySession(robin), pageChange(row, database, { kind: "row", title: "A row", props: { [column]: wrong } })), what).toBe(1);
        // As the app downloads it, and as an agent does with the address that create_database_export gives.
        const ticket = await robin.post(`/api/databases/${database}/export-urls`, {});
        expect(ticket.statusCode, ticket.body).toBe(200);
        for (const url of [`/api/databases/${database}/export?format=whispmind`, new URL(ticket.json().url).pathname]) {
          const res = await robin.get(url);
          expect(res.statusCode, `${what} ${res.body.slice(0, 200)}`).toBe(200);
          const zip = await unzip(res.rawPayload);
          expect(zip.cells["A row"]![column], what).toEqual(kept);
          expect(zip.files, what).toEqual(id && (kept as object[] | undefined)?.length ? [[(good as { id: string }).id, "plan.pdf"]] : []);
        }
      }
    });

  it("names a file that isn't there where its id is no file id, also with the files in a bucket", async () => {
    const s3 = await startFakeS3();
    try {
      await start(fakeS3Env(s3));
      const database = await makeDatabase(robin, own, "Ideas");
      const column = (await makeColumn(robin, database, "Column", "file")).id;
      const row = await makeRow(robin, database, "A row");
      const plan = { id: randomUUID(), name: "plan.pdf" };
      s3.objects.set(plan.id, { data: Buffer.from("a plan"), type: "application/pdf", modified: new Date() });
      const wrong = ["no file", "../up", "", "a".repeat(65)].map((id) => ({ id, name: "none.pdf" }));
      expect(await push(bySession(robin), pageChange(row, database, { kind: "row", title: "A row", props: { [column]: [...wrong, plan] } }))).toBe(1);
      const asked = s3.requests.length;
      const res = await robin.get(`/api/databases/${database}/export?format=whispmind`);
      expect(res.statusCode, res.body.slice(0, 200)).toBe(200);
      // As for a file that is gone: no SHA-256. The bucket is asked for the real one only.
      expect((await unzip(res.rawPayload)).hashes).toEqual([null, null, null, null, createHash("sha256").update("a plan").digest("hex")]);
      expect(s3.requests.slice(asked).map((r) => r.path.split("/").at(-1))).toEqual([plan.id]);
    } finally {
      await s3.close();
    }
  });
});

describe("a pushed id", () => {
  // Half of an emoji: the database would keep another character in its place, so the id would no longer be the one that was sent.
  const HALF = "note-\ud83d";
  const at = { createdAt: 1, syncClock: 1 };

  it("that isn't well-formed text is refused with the whole push, wherever it stands", async () => {
    const notes = await robin.createPage(own, "Notes");
    const file = (id: string, pageId: string) => ({ entity: "attachment", id, data: { id, pageId, filename: "a.png", mimeType: "image/png", size: 1, createdBy: null, ...at } });
    const thread = (id: string, pageId: string) => ({ entity: "thread", id, data: { id, pageId, anchorStart: null, anchorEnd: null, quote: "", resolvedAt: null, resolvedBy: null, ...at } });
    const comment = (id: string, threadId: string) => ({ entity: "comment", id, data: { id, threadId, authorId: "someone", body: "Hello", editedAt: null, ...at } });
    const wrong: Record<string, object> = {
      page: pageChange(HALF, null),
      "the other half": pageChange("\udcdd-note", null),
      parent: pageChange("child", HALF),
      "page as its data names it": { ...pageChange(HALF, null), id: "child" },
      column: columnChange(HALF, notes, "text"),
      "database of a column": columnChange("column", HALF, "text"),
      file: file(HALF, notes),
      "page of a file": file(randomUUID(), HALF),
      thread: thread(HALF, notes),
      "page of a thread": thread("thread", HALF),
      comment: comment(HALF, "thread"),
      "thread of a comment": comment("comment", HALF),
      "deleted page": gone("page", HALF),
    };
    const before = everythingIn(own);
    for (const [what, change] of Object.entries(wrong)) {
      const res = await robin.post(`/api/sync/${own}/push`, { peer: "computer-0001", changes: [pageChange("beside", null), change] });
      expect(res.statusCode, what).toBe(400);
      expect(res.json().error, what).toBe("invalid_input");
    }
    expect(everythingIn(own)).toEqual(before);
  });

  it("with whole characters of any kind is kept as it is", async () => {
    const ids = ["note-\u{1f4dd}", "caf\u00e9 \u6f22", randomUUID()];
    expect(await push(bySession(robin), ...ids.map((id) => pageChange(id, null)))).toBe(ids.length);
    for (const id of ids) expect(stored(id)?.id).toBe(id);
  });
});

describe("a pushed time that no date can hold", () => {
  const TOO_LARGE = 9_000_000_000_000_000;
  const isNow = (at: Date | null | undefined) => Math.abs((at?.getTime() ?? NaN) - Date.now()) < 60_000;

  it("becomes the time of the server, and the rest of the push is stored", async () => {
    const file = randomUUID();
    const sent = await robin.request("PUT", `/api/sync/${own}/attachments/${file}`, Buffer.from("a plan"), { "content-type": "application/octet-stream" });
    expect(sent.statusCode, sent.body).toBe(200);
    const me = await robin.id();
    const at = { createdAt: TOO_LARGE, syncClock: 1 };
    const column = columnChange("words", "ideas", "text");
    const applied = await push(
      bySession(robin),
      pageChange("before", null),
      pageChange("ideas", null, { kind: "database", createdAt: TOO_LARGE }),
      { ...column, data: { ...column.data, createdAt: TOO_LARGE } },
      { entity: "attachment", id: file, data: { id: file, pageId: "before", filename: "plan.pdf", mimeType: "application/pdf", size: 6, createdBy: me, ...at } },
      { entity: "thread", id: "thread", data: { id: "thread", pageId: "before", anchorStart: null, anchorEnd: null, quote: "", resolvedAt: TOO_LARGE, resolvedBy: me, ...at } },
      { entity: "comment", id: "comment", data: { id: "comment", threadId: "thread", authorId: me, body: "Seen", editedAt: TOO_LARGE, ...at } },
      pageChange("after", null),
    );
    expect(applied).toBe(7);
    expect(stored("after")).toMatchObject({ title: "Pushed after" });
    const thread = app.db.select().from(commentThreads).where(eq(commentThreads.id, "thread")).get()!;
    const comment = app.db.select().from(comments).where(eq(comments.id, "comment")).get()!;
    const attachment = app.db.select().from(attachments).where(eq(attachments.id, file)).get()!;
    const times = { page: stored("ideas")!.createdAt, column: columnOf("words")!.createdAt, file: attachment.createdAt, thread: thread.createdAt, resolved: thread.resolvedAt, comment: comment.createdAt, edited: comment.editedAt };
    for (const [what, time] of Object.entries(times)) expect(isNow(time), `${what}: ${time}`).toBe(true);
    // What reads them answers, and a page keeps the time it has when it is sent again.
    expect((await robin.get("/api/databases/ideas")).statusCode).toBe(200);
    expect((await robin.get(`/api/sync/${own}/changes?peer=another-0001`)).statusCode).toBe(200);
    expect(await push(bySession(robin), pageChange("ideas", null, { kind: "database", title: "Ideas", createdAt: TOO_LARGE }))).toBe(1);
    expect(stored("ideas")).toMatchObject({ title: "Ideas", createdAt: times.page });
  });

  it("neither puts a page that is there in the trash nor takes it out", async () => {
    const [here, trashed] = [await robin.createPage(own, "Here"), await robin.createPage(own, "Trashed")];
    const me = await robin.id();
    const since = new Date(Date.now() - 86_400_000);
    app.db.update(pages).set({ deletedAt: since, deletedBy: me }).where(eq(pages.id, trashed)).run();
    const removed = { deletedAt: TOO_LARGE, deletedBy: me };
    expect(await push(bySession(robin), pageChange(here, null, removed), pageChange(trashed, null, removed), pageChange("new", null, removed))).toBe(3);
    expect(stored(here)).toMatchObject({ title: `Pushed ${here}`, deletedAt: null, deletedBy: null });
    expect(stored(trashed)).toMatchObject({ title: `Pushed ${trashed}`, deletedAt: since, deletedBy: me });
    // One that is new comes as the computer has it: in the trash, from now on.
    expect(isNow(stored("new")!.deletedAt)).toBe(true);
    expect(stored("new")!.deletedBy).toBe(me);
  });
});

describe("the title column", () => {
  const titles = (database: string) => columnsOf(database).filter((c) => c.type === "title").map((c) => c.id);

  it("isn't deleted by a push, unless its database goes too", async () => {
    const database = await makeDatabase(robin, own, "Ideas");
    const [title] = titles(database);
    const other = columnsOf(database).find((c) => c.type !== "title")!.id;
    const send = bySession(robin);
    expect(await push(send, gone("property", title!), gone("property", other))).toBe(1);
    expect(columnsOf(database).map((c) => c.id)).toEqual([title]);
    // With its database, in either order, and once that is gone already.
    expect(await push(send, gone("page", database), gone("property", title!))).toBe(2);
    expect([stored(database), columnOf(title!)]).toEqual([undefined, undefined]);
    expect(await push(send, gone("property", title!))).toBe(0);
  });

  it("isn't joined by a second one, and comes with a new database", async () => {
    const database = await makeDatabase(robin, own, "Ideas");
    const [title] = titles(database);
    const send = bySession(robin);
    expect(await push(send, columnChange("title-2", database, "title"), columnChange("words", database, "text"))).toBe(1);
    expect(titles(database)).toEqual([title]);
    expect(columnOf("words")).toBeDefined();
    // Its own title column it can rename.
    expect(await push(send, columnChange(title!, database, "title", {}, "Idea"))).toBe(1);
    expect(columnOf(title!)!.name).toBe("Idea");
    expect(await push(send, columnChange("new-title", "new-database", "title", {}, "Name"), pageChange("new-database", null, { kind: "database" }), columnChange("late", "new-database", "title"))).toBe(2);
    expect(titles("new-database")).toEqual(["new-title"]);
  });
});

describe("a page that a push deletes for good", () => {
  const deletions = async () =>
    ((await admin.get("/api/admin/audit?action=page.deleted")).json().events as { actor: { name: string } | null; target: { id: string; label: string }; details: Config | null }[]).map((e) => ({
      by: e.actor?.name,
      id: e.target.id,
      label: e.target.label,
      details: e.details,
    }));

  it("is in the activity log, with the person who pushed and their token", async () => {
    const [notes, plans, ideas] = [await robin.createPage(own, "Notes"), await robin.createPage(own, "Plans"), await robin.createPage(own, "Ideas")];
    const elsewhere = await admin.createPage(office, "Budget");
    const send = await byToken();
    // Never in the trash: the computer sends one that was trashed and deleted there as one deletion.
    expect(await push(send, gone("page", notes), gone("page", plans), gone("page", elsewhere), gone("page", "nowhere"))).toBe(2);
    expect(await push(bySession(robin), gone("page", ideas))).toBe(1);
    const lines = await deletions();
    expect(lines).toHaveLength(3);
    expect(lines).toEqual(
      expect.arrayContaining([
        { by: "Robin", id: notes, label: "Notes", details: { pages: 1, token: "Computer" } },
        { by: "Robin", id: plans, label: "Plans", details: { pages: 1, token: "Computer" } },
        { by: "Robin", id: ideas, label: "Ideas", details: { pages: 1 } },
      ]),
    );
    expect(stored(elsewhere)).toBeDefined();
  });
});
