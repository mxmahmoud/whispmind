import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { pages, syncChanges } from "../src/db/schema.js";
import { undoFileImport } from "../src/import-files.js";
import { changesSince } from "../src/sync.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// Up to 6.1.0, a sync push could leave a page of one space below a page of another. What is done to a page takes along the pages
// below it, and ends where a page of another space comes. Robin owns "Office"; "Team" is a space of the administrator where Robin
// has no role, with pages that hang below Robin's.
let app: FastifyInstance;
let admin: Client;
let robin: Client;
let office: string;
let team: string;
/** In the office: a page, a subpage and a database with a row. */
let plans: string;
let sub: string;
let tasks: string;
let task: string;
/** In the team: a page below the subpage, one below that, a row in the database of the office, and a page that hangs nowhere. */
let theirs: string;
let deeper: string;
let theirRow: string;
let apart: string;

const makeSpace = async (c: Client, name: string) => (await c.post("/api/workspaces", { name })).json().workspace.id as string;
const makeDatabase = async (c: Client, workspaceId: string, parentId: string | null) =>
  (await c.post("/api/databases", { workspaceId, parentId, title: "Tasks" })).json().database.id as string;
const makeRow = async (c: Client, database: string, title: string) => (await c.post(`/api/databases/${database}/rows`, { title, values: {} })).json().row.id as string;
const stored = (id: string) => app.db.select().from(pages).where(eq(pages.id, id)).get();
const place = (id: string) => (stored(id) ? [stored(id)!.workspaceId, stored(id)!.parentId] : null);
const status = async (c: Client, id: string) => (await c.get(`/api/pages/${id}`)).statusCode;
/** Writes a page below another one, whichever space that is in. `at`: the time of its place, by the clock of the computer it came from. */
function hang(id: string, parentId: string, at = Date.now()) {
  app.db.update(pages).set({ parentId }).where(eq(pages.id, id)).run();
  app.db.update(pages).set({ fieldClock: { ...stored(id)!.fieldClock, parentId: at } }).where(eq(pages.id, id)).run();
}
/** The pages of a space as they are stored, and the last change its computers were told of. */
const everythingIn = (space: string) => ({
  pages: Object.fromEntries(app.db.select().from(pages).where(eq(pages.workspaceId, space)).all().map((p) => [p.id, p])),
  seq: app.db.select().from(syncChanges).where(eq(syncChanges.workspaceId, space)).all().at(-1)?.seq ?? 0,
});
/** Only these pages of the team lost their parent, nothing else of it changed, and every computer of the team is told so. */
function onlyLetGo(before: ReturnType<typeof everythingIn>, ...ids: string[]) {
  const now = everythingIn(team).pages;
  const wanted = Object.fromEntries(
    Object.entries(before.pages).map(([id, page]) => {
      if (!ids.includes(id)) return [id, page];
      const at = now[id]?.fieldClock?.parentId;
      expect(at, page.title).toBeGreaterThan(page.fieldClock!.parentId!);
      return [id, { ...page, parentId: null, fieldClock: { ...page.fieldClock, parentId: at }, syncClock: now[id]!.syncClock }];
    }),
  );
  expect(now).toEqual(wanted);
  const told = changesSince(app.db, team, before.seq, "computer-0001").changes;
  expect(told.map((c) => c.id).sort()).toEqual([...ids].sort());
  for (const c of told) expect(c).toMatchObject({ entity: "page", data: { workspaceId: team, parentId: null } });
}

beforeEach(async () => {
  app = await makeApp();
  admin = await setupAdmin(app);
  robin = await inviteUser(app, admin, { name: "Robin", email: "robin@example.com", password: "robin-password", locale: "en" });
  [office, team] = [await makeSpace(robin, "Office"), await makeSpace(admin, "Team")];
  plans = await robin.createPage(office, "Plans");
  sub = await robin.createPage(office, "Subpage", plans);
  tasks = await makeDatabase(robin, office, plans);
  task = await makeRow(robin, tasks, "Paint the fence");
  theirs = await admin.createPage(team, "Theirs");
  deeper = await admin.createPage(team, "Deeper", theirs);
  theirRow = await makeRow(admin, await makeDatabase(admin, team, null), "Their row");
  apart = await admin.createPage(team, "Apart");
  // One of them by a clock that is an hour ahead.
  hang(theirs, sub, Date.now() + 3_600_000);
  hang(theirRow, tasks);
});

describe("a page of another space below one", () => {
  /** What is put in the trash as an earlier version did it, with everything below it. */
  const trashed = () => app.db.update(pages).set({ deletedAt: new Date(), deletedBy: null }).where(eq(pages.id, plans)).run();

  it("that is moved to another space stays in its own, at the top", async () => {
    const own = await robin.personalWorkspace();
    const before = everythingIn(team);
    const moved = await robin.post(`/api/pages/${plans}/move`, { workspaceId: own, parentId: null });
    expect([moved.statusCode, moved.json().moved]).toEqual([200, 4]);
    expect([plans, sub, tasks, task].map(place)).toEqual([[own, null], [own, plans], [own, plans], [own, tasks]]);
    onlyLetGo(before, theirs, theirRow);
    // The old space is told of its own pages only.
    const left = changesSince(app.db, office, 0, null, 1000).changes.filter((c) => c.deleted && c.entity === "page");
    expect(left.map((c) => c.id).sort()).toEqual([plans, sub, tasks, task].sort());
    for (const id of [theirs, deeper, theirRow]) expect([await status(admin, id), await status(robin, id)]).toEqual([200, 404]);
  });

  it("that is moved into its own space stays below it", async () => {
    expect((await admin.put(`/api/workspaces/${team}/members`, { userId: await robin.id(), role: "editor" })).statusCode).toBe(200);
    const before = everythingIn(team);
    const moved = await robin.post(`/api/pages/${plans}/move`, { workspaceId: team, parentId: apart });
    expect([moved.statusCode, moved.json().moved]).toEqual([200, 4]);
    expect([plans, sub, tasks, task].map(place)).toEqual([[team, apart], [team, plans], [team, plans], [team, tasks]]);
    // Nothing crosses a border any more: the row is in the database, which it couldn't be put back into.
    for (const id of [theirs, deeper, theirRow]) expect(stored(id)).toEqual(before.pages[id]);
    const rows = (await admin.get(`/api/databases/${tasks}`)).json().database.rows as { id: string }[];
    expect(rows.map((r) => r.id).sort()).toEqual([task, theirRow].sort());
  });

  it("that is put in the trash doesn't go there", async () => {
    const before = everythingIn(team);
    expect((await robin.delete(`/api/pages/${plans}`)).statusCode).toBe(200);
    onlyLetGo(before, theirs, theirRow);
    for (const id of [plans, sub, task]) expect(await status(robin, id)).toBe(404);
    for (const id of [theirs, deeper, theirRow]) expect([await status(admin, id), await status(robin, id)]).toEqual([200, 404]);
    const top = (await admin.get(`/api/workspaces/${team}/pages`)).json().pages as { id: string; parentId: string | null }[];
    expect(top.filter((p) => !p.parentId).map((p) => p.id)).toContain(theirs);
  });

  it("that is restored comes out of the trash where an earlier version put it, in its own space", async () => {
    trashed();
    expect(await status(admin, theirs)).toBe(404);
    const before = everythingIn(team);
    expect((await robin.post(`/api/pages/${plans}/restore`)).statusCode).toBe(200);
    onlyLetGo(before, theirs, theirRow);
    for (const id of [plans, sub, task]) expect(await status(robin, id)).toBe(200);
    for (const id of [theirs, deeper, theirRow]) expect([await status(admin, id), await status(robin, id)]).toEqual([200, 404]);
  });

  it("that is deleted for good isn't, nor what is below it", async () => {
    trashed();
    // Of the office again, below the page of the team: its way to the deleted page leads through another space.
    const beyond = await robin.createPage(office, "Beyond");
    hang(beyond, deeper);
    const before = everythingIn(team);
    expect((await robin.delete(`/api/pages/${plans}/permanent`)).statusCode).toBe(200);
    expect([plans, sub, tasks, task].map(stored)).toEqual([undefined, undefined, undefined, undefined]);
    onlyLetGo(before, theirs, theirRow);
    for (const id of [theirs, deeper, theirRow]) expect(await status(admin, id)).toBe(200);
    expect([place(beyond), await status(robin, beyond)]).toEqual([[office, deeper], 200]);
  });

  it("that is a row stays when the row is put in the trash from its database", async () => {
    hang(theirs, task);
    const before = everythingIn(team);
    expect((await robin.post(`/api/databases/${tasks}/rows/delete`, { ids: [task] })).statusCode).toBe(200);
    onlyLetGo(before, theirs);
    expect([await status(robin, task), await status(admin, theirs), await status(admin, deeper)]).toEqual([404, 200, 200]);
  });

  it("that an import made stays when the import is undone", async () => {
    const before = everythingIn(team);
    const job = { created: [plans, sub] } as unknown as Parameters<typeof undoFileImport>[1];
    expect(undoFileImport(app.db, job, await robin.id())).toBe(2);
    onlyLetGo(before, theirs, theirRow);
    expect([await status(robin, sub), await status(admin, theirs), await status(admin, theirRow)]).toEqual([404, 200, 200]);
  });

  it("that it has below itself as well is let go of, and keeps the other one", async () => {
    // Each below the other, and so in neither space's list.
    hang(plans, deeper);
    const before = everythingIn(team);
    expect((await robin.delete(`/api/pages/${plans}`)).statusCode).toBe(200);
    onlyLetGo(before, theirs, theirRow);
    expect((await robin.delete(`/api/pages/${plans}/permanent`)).statusCode).toBe(200);
    expect([stored(plans), stored(sub)]).toEqual([undefined, undefined]);
    for (const id of [theirs, deeper, theirRow]) expect(await status(admin, id)).toBe(200);
  });

  describe.each([
    { who: "by somebody who has no role in its space", role: null },
    { who: "by an editor of both", role: "editor" },
  ])("that a sync push, $who,", ({ role }) => {
    beforeEach(async () => {
      if (role) expect((await admin.put(`/api/workspaces/${team}/members`, { userId: await robin.id(), role })).statusCode).toBe(200);
    });
    /** Whether Robin opens the pages of the team. */
    const seen = role ? 200 : 404;
    /** Sent by Robin's computer as it sends a page whose place in the trash or in the tree changed. */
    const push = async (...changes: object[]) => {
      const res = await robin.post(`/api/sync/${office}/push`, { peer: "computer-0002", changes });
      expect(res.statusCode, res.body).toBe(200);
      return res.json().applied as number;
    };
    let at = Date.now() + 7_200_000;
    const change = (id: string, fields: Partial<{ deletedAt: number | null; parentId: string | null }>) => {
      const mine = changesSince(app.db, office, 0, null, 1000).changes.find((c) => c.id === id)!;
      if (mine.deleted) throw new Error("not there");
      const time = ++at;
      return { entity: "page", id, data: { ...mine.data, ...fields, fieldClock: Object.fromEntries(Object.keys(fields).map((f) => [f, time])) } };
    };
    const gone = (id: string) => ({ entity: "page", id, deleted: true });
    /** What Robin's computer is told of its own space afterwards: nothing, as all of it was its own doing. */
    const told = (since: number) => changesSince(app.db, office, since, "computer-0002").changes;

    it("puts in the trash doesn't go there", async () => {
      const before = everythingIn(team);
      const { seq } = everythingIn(office);
      expect(await push(change(plans, { deletedAt: Date.now() }))).toBe(1);
      onlyLetGo(before, theirs, theirRow);
      expect(told(seq)).toEqual([]);
      for (const id of [plans, sub, task]) expect(await status(robin, id)).toBe(404);
      for (const id of [theirs, deeper, theirRow]) expect([await status(admin, id), await status(robin, id)]).toEqual([200, seen]);
    });

    it("restores comes out of the trash where an earlier version put it, in its own space", async () => {
      trashed();
      const before = everythingIn(team);
      expect(await push(change(plans, { deletedAt: null }))).toBe(1);
      onlyLetGo(before, theirs, theirRow);
      for (const id of [plans, sub, task]) expect(await status(robin, id)).toBe(200);
      for (const id of [theirs, deeper, theirRow]) expect([await status(admin, id), await status(robin, id)]).toEqual([200, seen]);
    });

    it("deletes for good stays, whichever of the pages above it is named first", async () => {
      const before = everythingIn(team);
      // In two pushes, as the app sends a hundred at a time: the page at the top of the others first.
      expect(await push(gone(plans))).toBe(1);
      onlyLetGo(before, theirs, theirRow);
      expect(await push(gone(sub), gone(tasks), gone(task))).toBeGreaterThan(0);
      expect([plans, sub, tasks].map(stored)).toEqual([undefined, undefined, undefined]);
      onlyLetGo(before, theirs, theirRow);
      for (const id of [theirs, deeper, theirRow]) expect(await status(admin, id)).toBe(200);
    });

    it("moves to another place of its space isn't written to", async () => {
      const beside = await robin.createPage(office, "Beside");
      const before = everythingIn(team);
      expect(await push(change(plans, { parentId: beside }))).toBe(1);
      expect(everythingIn(team)).toEqual(before);
    });
  });

  it("isn't written to when the page only changes its place in its own space", async () => {
    const before = everythingIn(team);
    const beside = await robin.createPage(office, "Beside");
    expect((await robin.post(`/api/pages/${plans}/move`, { parentId: beside })).statusCode).toBe(200);
    expect(everythingIn(team)).toEqual(before);
  });
});
