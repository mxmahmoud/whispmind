import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { pages, syncChanges, syncLinks } from "../src/db/schema.js";
import { idsBelow, letGoOfOtherSpaces, listWorkspacePages } from "../src/pages.js";
import { changesSince } from "../src/sync.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// Up to 6.1.0, a sync push could leave a page of one space below a page of another. Here "Office" and "Team" are two spaces that Robin
// edits both, and pages of the team hang below pages of the office: what a move of the office's page into the team does to them, and
// where the list of the team, which the sidebar is built from, shows them.
let app: FastifyInstance;
let admin: Client;
let robin: Client;
let office: string;
let team: string;
let club: string;
/** In the office: a page, a subpage, and a database with a row. */
let plans: string;
let sub: string;
let tasks: string;
let task: string;
/** In the team: a page below the subpage, one below that, and a row in the database of the office. */
let theirs: string;
let deeper: string;
let theirRow: string;
/** In the club, a third space: a page below the subpage. */
let clubs: string;

const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  expect(res.statusCode, res.body).toBe(200);
  return res;
};
const makeSpace = async (name: string) => ok(await admin.post("/api/workspaces", { name })).json().workspace.id as string;
const makeDatabase = async (workspaceId: string, parentId: string | null, title: string) =>
  ok(await admin.post("/api/databases", { workspaceId, parentId, title })).json().database.id as string;
const makeRow = async (database: string, title: string) => ok(await admin.post(`/api/databases/${database}/rows`, { title, values: {} })).json().row.id as string;
/** The content of a synced block, as a hidden page of this space below a page. */
const makeBlock = (workspaceId: string, parentId: string) => app.db.insert(pages).values({ id: randomUUID(), workspaceId, parentId, kind: "block" }).returning().get().id;
/** Writes a page below another one, whichever space that is in. */
const hang = (id: string, parentId: string | null) => app.db.update(pages).set({ parentId }).where(eq(pages.id, id)).run();
const stored = (id: string) => app.db.select().from(pages).where(eq(pages.id, id)).get()!;
const place = (id: string) => [stored(id).workspaceId, stored(id).parentId];
const status = async (c: Client, id: string) => (await c.get(`/api/pages/${id}`)).statusCode;
const lastChange = (space: string) => app.db.select().from(syncChanges).where(eq(syncChanges.workspaceId, space)).all().at(-1)?.seq ?? 0;
type Listed = { id: string; parentId: string | null; title: string; position: number };
const list = async (c: Client, space: string) => ok(await c.get(`/api/workspaces/${space}/pages`)).json().pages as Listed[];
const titlesOfRows = async (c: Client, id: string) => (ok(await c.get(`/api/databases/${id}`)).json().database.rows as { title: string }[]).map((r) => r.title).sort();
/** Makes this the desktop app's own Whispmind, which keeps these spaces in sync with a server. */
const linked = (...spaces: string[]) => {
  const link = { serverUrl: "https://notes.example.com", clientId: "client", accessToken: "-", refreshToken: "-", accessExpiresAt: new Date(), peerId: "computer-0001" };
  for (const workspaceId of spaces) app.db.insert(syncLinks).values({ ...link, workspaceId }).run();
};

beforeEach(async () => {
  app = await makeApp();
  admin = await setupAdmin(app);
  robin = await inviteUser(app, admin, { name: "Robin", email: "robin@example.com", password: "robin-password", locale: "en" });
  [office, team, club] = [await makeSpace("Office"), await makeSpace("Team"), await makeSpace("Club")];
  for (const space of [office, team]) ok(await admin.put(`/api/workspaces/${space}/members`, { userId: await robin.id(), role: "editor" }));
  plans = await admin.createPage(office, "Plans");
  sub = await admin.createPage(office, "Subpage", plans);
  tasks = await makeDatabase(office, plans, "Tasks");
  task = await makeRow(tasks, "Paint the fence");
  theirs = await admin.createPage(team, "Theirs");
  deeper = await admin.createPage(team, "Deeper", theirs);
  theirRow = await makeRow(await makeDatabase(team, null, "Orders"), "Their row");
  clubs = await admin.createPage(club, "Of the club");
  for (const id of [theirs, clubs]) hang(id, sub);
  hang(theirRow, tasks);
});

describe("a page that is moved into the space of a page left below it", () => {
  let pat: Client;
  let visitor: Client;
  let token: string;
  beforeEach(async () => {
    // Pat is in none of the spaces: the page of the office is shared with Pat, and published.
    pat = await inviteUser(app, admin, { name: "Pat", email: "pat@example.com", password: "pat-password", locale: "en" });
    ok(await admin.put(`/api/pages/${plans}/shares`, { userId: await pat.id(), role: "editor" }));
    token = ok(await admin.put(`/api/pages/${plans}/public-link`, { includeSubpages: true })).json().link.token;
    visitor = new Client(app);
  });
  const published = async (id: string) => (await visitor.get(`/api/public/${token}/pages/${id}`)).statusCode;
  /** What the share and the public link of the page of the office open. */
  const opens = async (...ids: string[]) => Promise.all(ids.map(async (id) => [await status(pat, id), await published(id)]));
  const CLOSED = [404, 404];
  const OPEN = [200, 200];

  it("doesn't take that one along: its share and its public link still don't reach it", async () => {
    expect(await opens(sub, theirs, deeper)).toEqual([OPEN, CLOSED, CLOSED]);
    const since = [lastChange(team), lastChange(club)];
    const moved = ok(await robin.post(`/api/pages/${plans}/move`, { workspaceId: team, parentId: null }));
    // The page, its subpage, its database and the row of that: those that changed space.
    expect(moved.json().moved).toBe(4);
    expect([plans, sub, tasks, task].map(place)).toEqual([[team, null], [team, plans], [team, plans], [team, tasks]]);
    expect(await opens(sub, theirs, deeper)).toEqual([OPEN, CLOSED, CLOSED]);
    expect(ok(await visitor.get(`/api/public/${token}`)).json().pages.map((p: Listed) => p.id).sort()).toEqual([sub, tasks].sort());

    // They are at the top of their own space, with what is below them, and their computers are told so. The row stays (see below).
    expect([theirs, deeper, theirRow, clubs].map(place)).toEqual([[team, null], [team, theirs], [team, tasks], [club, null]]);
    const told = (space: string, seq: number) => changesSince(app.db, space, seq, "computer-0001").changes.filter((c) => [theirs, deeper, theirRow, clubs].includes(c.id));
    for (const [space, seq, ids] of [[team, since[0]!, [theirs]], [club, since[1]!, [clubs]]] as const) {
      const changes = told(space, seq);
      expect(changes.map((c) => c.id).sort()).toEqual([...ids].sort());
      for (const change of changes) expect(change).toMatchObject({ entity: "page", data: { workspaceId: space, parentId: null } });
    }
    for (const id of [theirs, deeper, theirRow]) expect(await status(robin, id)).toBe(200);
    expect(await status(admin, clubs)).toBe(200);
  });

  it("has it below itself once somebody who may edit both puts it there", async () => {
    ok(await robin.post(`/api/pages/${plans}/move`, { workspaceId: team, parentId: null }));
    ok(await robin.post(`/api/pages/${theirs}/move`, { parentId: sub }));
    expect([place(theirs), place(deeper)]).toEqual([[team, sub], [team, theirs]]);
    expect(await opens(theirs, deeper)).toEqual([OPEN, OPEN]);
  });

  it("leaves what hangs below that one where it is, also a page of the space it came from", async () => {
    const beyond = await robin.createPage(office, "Beyond");
    hang(beyond, deeper);
    ok(await robin.post(`/api/pages/${plans}/move`, { workspaceId: team, parentId: null }));
    expect([place(deeper), place(beyond)]).toEqual([[team, theirs], [office, deeper]]);
    expect(await status(robin, beyond)).toBe(200);
  });

  it("lets go of one in the trash too, which is restored at the top of its space", async () => {
    ok(await robin.delete(`/api/pages/${theirs}`));
    ok(await robin.post(`/api/pages/${plans}/move`, { workspaceId: team, parentId: null }));
    expect(place(theirs)).toEqual([team, null]);
    ok(await robin.post(`/api/pages/${theirs}/restore`));
    expect(await opens(theirs)).toEqual([CLOSED]);
    expect(await status(robin, theirs)).toBe(200);
  });
});

describe("a row and a synced block that were left in another space", () => {
  let pat: Client;
  let visitor: Client;
  let amount: string;
  let clubRow: string;
  beforeEach(async () => {
    // Pat is in none of the spaces.
    pat = await inviteUser(app, admin, { name: "Pat", email: "pat@example.com", password: "pat-password", locale: "en" });
    visitor = new Client(app);
    amount = ok(await robin.post(`/api/databases/${tasks}/properties`, { name: "Amount", type: "number", config: {} })).json().property.id;
    app.db.update(pages).set({ props: { [amount]: 12.5 } }).where(eq(pages.id, theirRow)).run();
    clubRow = await makeRow(await makeDatabase(club, null, "Members"), "Row of the club");
    hang(clubRow, tasks);
  });
  /** Shares this page with Pat, and publishes it. */
  async function publish(id: string): Promise<string> {
    ok(await admin.put(`/api/pages/${id}/shares`, { userId: await pat.id(), role: "viewer" }));
    return ok(await admin.put(`/api/pages/${id}/public-link`, { includeSubpages: true })).json().link.token;
  }
  /** What somebody finds of the row of the team in the database: in its table, in the list of its rows, and on the row's own page. */
  const asARow = async (c: Client) => {
    const own = await c.get(`/api/pages/${theirRow}`);
    const cells = await c.get(`/api/databases/${tasks}/rows/${theirRow}`);
    return {
      table: await titlesOfRows(c, tasks),
      list: (ok(await c.post(`/api/databases/${tasks}/query`, {})).json().rows as { title: string }[]).map((r) => r.title).sort(),
      page: own.statusCode === 200 ? own.json().page.parentId : own.statusCode,
      amount: cells.statusCode === 200 ? cells.json().row.values[amount] : cells.statusCode,
    };
  };
  /** The same with a public link, which has no list of rows. */
  const published = async (token: string) => {
    const database = ok(await visitor.get(`/api/public/${token}/databases/${tasks}`)).json().database as { rows: { title: string }[] };
    const own = await visitor.get(`/api/public/${token}/pages/${theirRow}`);
    return { table: database.rows.map((r) => r.title).sort(), amount: own.statusCode === 200 ? own.json().page.row.values[amount] : own.statusCode };
  };
  const ONLY = ["Paint the fence"];
  const BOTH = ["Paint the fence", "Their row"];

  it.each([
    { what: "the database", withPage: false, moved: 2 },
    { what: "the page that the database is in", withPage: true, moved: 4 },
  ])("a row is one of the database again once $what is moved into its space", async ({ withPage, moved }) => {
    const [top, token] = [withPage ? plans : tasks, await publish(withPage ? plans : tasks)];
    for (const c of [robin, admin]) expect(await asARow(c)).toEqual({ table: ONLY, list: ONLY, page: null, amount: 404 });
    expect(await asARow(pat)).toEqual({ table: ONLY, list: ONLY, page: 404, amount: 404 });
    expect(await published(token)).toEqual({ table: ONLY, amount: 404 });

    const before = stored(theirRow);
    const since = [lastChange(team), lastChange(club)];
    // The row changes no space, and isn't counted.
    expect(ok(await robin.post(`/api/pages/${top}/move`, { workspaceId: team, parentId: null })).json().moved).toBe(moved);
    expect(stored(theirRow)).toEqual(before);
    // For the people of its space, and as the other rows are for somebody the database is shared with and by its public link.
    for (const c of [robin, admin, pat]) expect(await asARow(c)).toEqual({ table: BOTH, list: BOTH, page: tasks, amount: 12.5 });
    expect(await published(token)).toEqual({ table: BOTH, amount: 12.5 });

    // The row of a third space goes to the top of that one.
    expect(place(clubRow)).toEqual([club, null]);
    expect([await status(pat, clubRow), (await visitor.get(`/api/public/${token}/pages/${clubRow}`)).statusCode]).toEqual([404, 404]);
    const told = (space: string, seq: number) => changesSince(app.db, space, seq, "computer-0001").changes.map((c) => c.id);
    expect(told(team, since[0]!)).not.toContain(theirRow);
    expect(told(club, since[1]!)).toContain(clubRow);
  });

  it("a row isn't one of the database once that is moved to a third space", async () => {
    ok(await admin.post(`/api/pages/${tasks}/move`, { workspaceId: club, parentId: null }));
    expect([theirRow, clubRow].map(place)).toEqual([[team, null], [club, tasks]]);
    expect(await titlesOfRows(admin, tasks)).toEqual(["Paint the fence", "Row of the club"]);
  });

  it("a row in the trash stays there, and is restored into the database", async () => {
    ok(await robin.delete(`/api/pages/${theirRow}`));
    ok(await robin.post(`/api/pages/${tasks}/move`, { workspaceId: team, parentId: null }));
    expect(await titlesOfRows(robin, tasks)).toEqual(ONLY);
    ok(await robin.post(`/api/pages/${theirRow}/restore`));
    expect(await titlesOfRows(robin, tasks)).toEqual(BOTH);
  });

  it("a synced block is one of the page again once that is moved into its space", async () => {
    const [block, clubBlock] = [makeBlock(team, sub), makeBlock(club, sub)];
    ok(await robin.put(`/api/pages/${block}/content`, { markdown: "Bring the tent" }));
    ok(await robin.post(`/api/pages/${block}/comments`, { body: "Which one?" }));
    ok(await robin.put(`/api/pages/${sub}/content`, { content: { type: "doc", content: [{ type: "syncedBlock", attrs: { sourceId: block } }] } }));
    ok(await admin.put(`/api/pages/${plans}/shares`, { userId: await pat.id(), role: "viewer" }));
    const words = async (c: Client) => {
      const res = await c.get(`/api/synced-blocks/${block}`);
      return res.statusCode === 200 ? JSON.stringify(res.json()).includes("Bring the tent") : res.statusCode;
    };
    const comments = async () => (ok(await robin.get(`/api/pages/${sub}/comments`)).json().threads as unknown[]).length;
    expect([await words(robin), await words(pat), await comments()]).toEqual([true, 404, 0]);

    ok(await robin.post(`/api/pages/${plans}/move`, { workspaceId: team, parentId: null }));
    expect([block, clubBlock].map(place)).toEqual([[team, sub], [club, null]]);
    expect([await words(robin), await words(pat), await comments()]).toEqual([true, true, 1]);
  });

  it("a page of its space below such a row stays below it; pages of any other space there are let go of", async () => {
    const token = await publish(tasks);
    const below = await admin.createPage(team, "Below the row", theirRow);
    const block = makeBlock(team, below);
    const [ofTheClub, ofTheOffice, clubBlock] = [await admin.createPage(club, "Of the club"), await admin.createPage(office, "Of the office"), makeBlock(club, below)];
    for (const id of [ofTheClub, ofTheOffice]) hang(id, theirRow);
    ok(await robin.post(`/api/pages/${tasks}/move`, { workspaceId: team, parentId: null }));
    expect([below, block].map(place)).toEqual([[team, theirRow], [team, below]]);
    expect([ofTheClub, ofTheOffice, clubBlock].map(place)).toEqual([[club, null], [office, null], [club, null]]);
    // It is read as the pages below the other rows are.
    const reached = async (id: string) => [await status(pat, id), (await visitor.get(`/api/public/${token}/pages/${id}`)).statusCode];
    expect(await reached(below)).toEqual([200, 200]);
    for (const id of [ofTheClub, ofTheOffice]) expect(await reached(id)).toEqual([404, 404]);
  });

  it("the database isn't moved below a page that such a row has below it", async () => {
    const below = await robin.createPage(team, "Below the row", theirRow);
    const refused = await robin.post(`/api/pages/${tasks}/move`, { workspaceId: team, parentId: below });
    expect([refused.statusCode, refused.json().error]).toEqual([400, "cycle"]);
    expect([tasks, theirRow, below].map(place)).toEqual([[office, plans], [team, tasks], [team, theirRow]]);
  });
});

describe("a synced block that was left in a page of another space", () => {
  const trashAndRestore = async () => {
    ok(await robin.delete(`/api/pages/${plans}`));
    ok(await robin.post(`/api/pages/${plans}/restore`));
  };

  it("is let go of on a server when the page is put in the trash, like a row", async () => {
    const block = makeBlock(team, sub);
    await trashAndRestore();
    expect([block, theirRow, theirs].map(place)).toEqual([[team, null], [team, null], [team, null]]);
  });

  it("stays in it on a computer that keeps spaces in sync, like a row, but a page doesn't", async () => {
    linked(club);
    const block = makeBlock(team, sub);
    const below = await admin.createPage(team, "Below the row", theirRow);
    await trashAndRestore();
    expect([block, theirRow, below, theirs, clubs].map(place)).toEqual([[team, sub], [team, tasks], [team, theirRow], [team, null], [club, null]]);
    expect(await titlesOfRows(robin, tasks)).toEqual(["Paint the fence", "Their row"]);
  });
});

describe("on a computer that keeps another space in sync", () => {
  let block: string;
  let clubRow: string;
  beforeEach(async () => {
    linked(club);
    block = makeBlock(team, sub);
    clubRow = await makeRow(await makeDatabase(club, null, "Members"), "Row of the club");
    hang(clubRow, tasks);
  });

  it("a page that is moved between two others keeps the rows and synced blocks, and lets go of the pages", async () => {
    expect(await titlesOfRows(admin, tasks)).toEqual(["Paint the fence", "Row of the club", "Their row"]);
    const moved = ok(await robin.post(`/api/pages/${plans}/move`, { workspaceId: team, parentId: null }));
    expect(moved.json().moved).toBe(4);
    expect([plans, sub, tasks, task].map(place)).toEqual([[team, null], [team, plans], [team, plans], [team, tasks]]);
    // Of the space it is moved into and of a third one alike.
    expect([block, theirRow, clubRow].map(place)).toEqual([[team, sub], [team, tasks], [club, tasks]]);
    expect(await titlesOfRows(admin, tasks)).toEqual(["Paint the fence", "Row of the club", "Their row"]);
    expect([theirs, deeper, clubs].map(place)).toEqual([[team, null], [team, theirs], [club, null]]);
  });

  it("lets go of them when what they are in is deleted for good, with its space too", async () => {
    ok(await robin.delete(`/api/pages/${tasks}`));
    expect([theirRow, clubRow].map(place)).toEqual([[team, tasks], [club, tasks]]);
    ok(await robin.delete(`/api/pages/${tasks}/permanent`));
    expect([theirRow, clubRow].map(place)).toEqual([[team, null], [club, null]]);
    expect(place(block)).toEqual([team, sub]);
    ok(await admin.delete(`/api/workspaces/${office}`));
    expect([block, theirs, clubs].map(place)).toEqual([[team, null], [team, null], [club, null]]);
  });

  it("lets go of them when what they are in goes with the account of its only member", async () => {
    const own = await robin.personalWorkspace();
    const page = await robin.createPage(own, "Diary");
    for (const id of [block, theirs]) hang(id, page);
    ok(await robin.request("DELETE", "/api/auth/me", { password: "robin-password" }));
    expect([block, theirs].map(place)).toEqual([[team, null], [team, null]]);
  });

  // The app's data folder may be run as a server, and take a push itself.
  it("keeps them when a push puts what they are in into the trash, and lets go of them when one deletes it for good", async () => {
    const push = async (change: object) => expect(ok(await robin.post(`/api/sync/${office}/push`, { peer: "computer-0002", changes: [change] })).json().applied).toBe(1);
    const mine = changesSince(app.db, office, 0, null, 1000).changes.find((c) => c.id === tasks)!;
    if (mine.deleted) throw new Error("not there");
    const at = Date.now() + 3_600_000;
    await push({ entity: "page", id: tasks, data: { ...mine.data, deletedAt: Date.now(), fieldClock: { deletedAt: at } } });
    expect(stored(tasks).deletedAt).not.toBeNull();
    expect([theirRow, clubRow].map(place)).toEqual([[team, tasks], [club, tasks]]);
    await push({ entity: "page", id: tasks, deleted: true });
    expect(app.db.select().from(pages).where(eq(pages.id, tasks)).get()).toBeUndefined();
    expect([theirRow, clubRow].map(place)).toEqual([[team, null], [club, null]]);
  });
});

it.each([
  { where: "on a server", links: false },
  { where: "on a computer that keeps spaces in sync", links: true },
])("letting go ends where the walk down does, $where", ({ links }) => {
  if (links) linked(club);
  // Below a page of the office, a database of it, and a row of the team in that: one of each kind, of each space.
  const add = (workspaceId: string, parentId: string, kind: "page" | "database" | "row" | "block") =>
    app.db.insert(pages).values({ id: randomUUID(), workspaceId, parentId, kind }).returning().get().id;
  for (const parent of [sub, tasks, theirRow, deeper])
    for (const space of [office, team, club]) for (const kind of ["page", "database", "row", "block"] as const) add(space, add(space, parent, kind), "page");
  const parents = () => new Map(app.db.select({ id: pages.id, parentId: pages.parentId }).from(pages).all().map((p) => [p.id, p.parentId]));
  const [before, walked] = [parents(), new Set([plans, ...idsBelow(app.db, plans, { keptRows: true })])];
  app.db.transaction((tx) => letGoOfOtherSpaces(tx, { id: plans, workspaceId: office }));
  const wanted = [...before].map(([id, parentId]) => [id, parentId !== null && walked.has(parentId) && !walked.has(id) ? null : parentId]);
  expect(Object.fromEntries(parents())).toEqual(Object.fromEntries(wanted));
  expect(wanted.filter(([id, parentId]) => parentId !== before.get(id!)).length).toBeGreaterThan(5);
});

it("a move into a space keeps its rows and synced blocks where they are, and lets go of all else of another space", () => {
  // One of each kind and space below pages, rows and the database of the office, and the same again below each of these.
  type Kind = "page" | "database" | "row" | "block";
  const added: { id: string; space: string; kind: Kind; parent: string }[] = [];
  const add = (parent: string) =>
    [office, team, club].flatMap((space) =>
      (["page", "database", "row", "block"] as const).map((kind) => {
        const { id } = app.db.insert(pages).values({ id: randomUUID(), workspaceId: space, parentId: parent, kind }).returning().get();
        added.push({ id, space, kind, parent });
        return id;
      }),
    );
  for (const parent of [plans, tasks]) for (const id of add(parent)) add(id);
  app.db.transaction((tx) => letGoOfOtherSpaces(tx, { id: plans, workspaceId: office }, { to: team }));

  // Page by page, by the rule itself: whether one stays below the page above it, or goes to the top, and ends the way down there.
  const reached = new Map([[plans, office], [tasks, office]]);
  const wanted = added.map(({ id, space, kind, parent }) => {
    const above = reached.get(parent);
    const stays = space === above || (space === team && (kind === "row" || kind === "block"));
    if (above && stays) reached.set(id, space);
    return [id, !above || stays ? parent : null];
  });
  expect(Object.fromEntries(added.map(({ id }) => [id, stored(id).parentId]))).toEqual(Object.fromEntries(wanted));
});

describe("the list of a space's pages", () => {
  it("names no parent for a page left below a page of another space, as the page itself doesn't", async () => {
    for (const c of [robin, admin]) {
      const listed = await list(c, team);
      for (const page of listed) expect(ok(await c.get(`/api/pages/${page.id}`)).json().page.parentId, page.title).toBe(page.parentId);
      expect(Object.fromEntries(listed.map((p) => [p.title, p.parentId]))).toEqual({ Theirs: null, Deeper: theirs, Orders: null });
    }
    expect((await robin.get(`/api/workspaces/${team}/pages`)).body).not.toContain(sub);
    const all = ok(await robin.get("/api/pages/all")).json().pages as Listed[];
    expect([theirs, deeper, sub].map((id) => all.find((p) => p.id === id)!.parentId)).toEqual([null, theirs, plans]);
  });

  it("of the other space is the same with it and without", async () => {
    const listed = await list(robin, office);
    expect(listed.map((p) => p.id).sort()).toEqual([plans, sub, tasks].sort());
    for (const id of [theirs, clubs, theirRow]) hang(id, null);
    expect(await list(robin, office)).toEqual(listed);
  });

  it("still names a parent that isn't there yet", async () => {
    const waiting = randomUUID();
    hang(theirs, waiting);
    expect((await list(robin, team)).find((p) => p.id === theirs)!.parentId).toBe(waiting);
    expect(ok(await robin.get(`/api/pages/${theirs}`)).json().page.parentId).toBe(waiting);
  });

  it("names the database of a row that a computer keeps there, and still not the page of another space", async () => {
    const parentOf = (id: string) => listWorkspacePages(app.db, team, { rows: true }).find((p) => p.id === id)!.parentId;
    expect([theirRow, theirs].map(parentOf)).toEqual([null, null]);
    linked(club);
    expect([theirRow, theirs].map(parentOf)).toEqual([tasks, null]);
    expect((await list(robin, team)).find((p) => p.id === theirs)!.parentId).toBeNull();
  });
});

describe("in the sidebar, a page left below a page of another space", () => {
  /** What the sidebar shows at the top of the team, from the top down (buildTree in the web app). */
  const top = async () => {
    const listed = await list(robin, team);
    const ids = new Set(listed.map((p) => p.id));
    return listed
      .filter((p) => !p.parentId || !ids.has(p.parentId))
      .sort((a, b) => a.position - b.position)
      .map((p) => p.title);
  };
  /** Drops a page just before or after another one: the request that PageTree.tsx makes of the list. */
  const drop = async (dragged: string, zone: "before" | "after", target: string) => {
    const listed = await list(robin, team);
    const [from, page] = [dragged, target].map((title) => listed.find((p) => p.title === title)!) as [Listed, Listed];
    const siblings = listed.filter((p) => p.parentId === page.parentId && p.id !== from.id).sort((a, b) => a.position - b.position);
    const at = siblings.findIndex((p) => p.id === page.id);
    return robin.post(`/api/pages/${from.id}/move`, { parentId: page.parentId, index: zone === "before" ? at : at + 1 });
  };
  beforeEach(async () => {
    // At the top of the team: "Theirs", "Orders" and two pages more.
    for (const title of ["Notes", "Agenda"]) await robin.createPage(team, title);
    expect(await top()).toEqual(["Theirs", "Orders", "Notes", "Agenda"]);
  });

  it("can have another page dropped just before and after it", async () => {
    ok(await drop("Agenda", "before", "Theirs"));
    expect(await top()).toEqual(["Agenda", "Theirs", "Orders", "Notes"]);
    ok(await drop("Agenda", "after", "Theirs"));
    expect(await top()).toEqual(["Theirs", "Agenda", "Orders", "Notes"]);
    // It isn't moved by that, but for its place in the order.
    expect(place(theirs)).toEqual([team, sub]);
    expect(await status(robin, theirs)).toBe(200);
  });

  it("counts among the pages at the top when a page is dropped beside another one, or duplicated", async () => {
    ok(await drop("Agenda", "before", "Notes"));
    expect(await top()).toEqual(["Theirs", "Orders", "Agenda", "Notes"]);
    ok(await drop("Notes", "after", "Orders"));
    expect(await top()).toEqual(["Theirs", "Orders", "Notes", "Agenda"]);
    const notes = (await list(robin, team)).find((p) => p.title === "Notes")!.id;
    ok(await robin.post(`/api/pages/${notes}/duplicate`));
    expect(await top()).toEqual(["Theirs", "Orders", "Notes", "Notes (copy)", "Agenda"]);
    ok(await robin.post(`/api/pages/${theirs}/duplicate`));
    expect(await top()).toEqual(["Theirs", "Theirs (copy)", "Orders", "Notes", "Notes (copy)", "Agenda"]);
  });

  it("comes before a new page, which is the last one at the top", async () => {
    for (const title of ["Notes", "Agenda"]) hang((await list(robin, team)).find((p) => p.title === title)!.id, sub);
    // Numbers all of them.
    ok(await drop("Orders", "before", "Theirs"));
    expect(await top()).toEqual(["Orders", "Theirs", "Notes", "Agenda"]);
    await robin.createPage(team, "New");
    await makeDatabase(team, null, "New table");
    expect(await top()).toEqual(["Orders", "Theirs", "Notes", "Agenda", "New", "New table"]);
    // Below a page, those of that page count.
    const [first, second] = [await robin.createPage(team, "First", deeper), await robin.createPage(team, "Second", deeper)];
    expect([first, second].map((id) => stored(id).position)).toEqual([0, 1]);
  });

  it("can itself be dropped elsewhere, at the top and below a page", async () => {
    ok(await drop("Theirs", "after", "Notes"));
    expect(await top()).toEqual(["Orders", "Notes", "Theirs", "Agenda"]);
    expect(place(theirs)).toEqual([team, null]);
    const notes = (await list(robin, team)).find((p) => p.title === "Notes")!.id;
    ok(await robin.post(`/api/pages/${theirs}/move`, { parentId: notes }));
    expect(await top()).toEqual(["Orders", "Notes", "Agenda"]);
  });

  it("is let go of together with rows, which don't count among the pages at the top", async () => {
    const orders = (await list(robin, team)).find((p) => p.title === "Orders")!.id;
    const rows = [theirRow];
    for (const title of ["Second row", "Third row"]) rows.push(await makeRow(orders, title));
    for (const id of rows) hang(id, tasks);
    ok(await robin.delete(`/api/pages/${plans}`));
    expect([theirs, ...rows].map(place)).toEqual([theirs, ...rows].map(() => [team, null]));
    ok(await drop("Agenda", "after", "Orders"));
    expect(await top()).toEqual(["Theirs", "Orders", "Agenda", "Notes"]);
    ok(await drop("Notes", "before", "Orders"));
    expect(await top()).toEqual(["Theirs", "Notes", "Orders", "Agenda"]);
  });
});
