import fs from "node:fs";
import type { ServerResponse } from "node:http";
import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import yauzl from "yauzl";
import { IN_TRASH, PAGE_DELETED, TRASH_AT_ONCE_MAX, type InTrash, type TrashResult } from "@whispmind/shared";
import * as collab from "../src/collab.js";
import type { ProseMirrorNode } from "../src/collab.js";
import { attachments, auditEvents, pages, publicLinks } from "../src/db/schema.js";
import { ACT_AS_HEADER, INTERNAL_HEADER, INTERNAL_SECRET } from "../src/internal.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// What leads to a page while that is in the trash, once it is back, and after it was deleted for good. And the trash itself: several
// entries of it at once.

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let eve: Client;
let team: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  // A member who only reads, and somebody from elsewhere.
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  eve = await inviteUser(app, boris, { name: "Eve", email: "eve@example.com", password: "eve-password" });
  team = (await boris.post("/api/workspaces", { name: "Hotel" })).json().workspace.id;
  await as("viewer");
});
afterEach(() => app.close());

const ok = <T extends { statusCode: number; body: string }>(res: T) => (expect(res.statusCode, res.body).toBe(200), res);
const as = async (role: string) => ok(await boris.put(`/api/workspaces/${team}/members`, { userId: await alice.id(), role }));
const p = (...content: ProseMirrorNode[]): ProseMirrorNode => ({ type: "paragraph", ...(content.length ? { content } : {}) });
const text = (words: string): ProseMirrorNode => ({ type: "text", text: words });
const link = (pageId: string, title: string): ProseMirrorNode => ({ type: "pageLink", attrs: { pageId, title } });
const write = async (page: string, ...content: ProseMirrorNode[]) => ok(await boris.put(`/api/pages/${page}/content`, { content: { type: "doc", content } }));
const stored = (id: string) => app.db.select().from(pages).where(eq(pages.id, id)).get();
const textOf = (id: string) => (({ contentState, contentJson, contentText }) => ({ contentState, contentJson, contentText }))(stored(id)!);
/** The pages that the lines of a page lead to, one for each line. */
const linesOf = (id: string) => ((stored(id)!.contentJson as ProseMirrorNode).content ?? []).map((node) => collab.linkLineTo(node));
const trash = async (...ids: string[]) => {
  for (const id of ids) ok(await boris.delete(`/api/pages/${id}`));
};
const many = async (c: Client, what: "restore" | "delete", ids: string[]) => ok(await c.post(`/api/trash/${what}`, { ids })).json() as TrashResult;
/** What somebody is told of a page that can't be opened. */
const told = async (c: Client, id: string, route = "pages") => {
  const res = await c.get(`/api/${route}/${id}`);
  expect(res.statusCode).toBe(404);
  const { error, details } = res.json() as { error: string; details?: InTrash };
  return details ? { error, ...details } : error;
};

describe("what leads to a page in the trash", () => {
  it("stays as it is written, to the last byte, when the page goes and when it comes back", async () => {
    const parent = await boris.createPage(team, "Rooms");
    const children = [];
    for (const title of ["Attic", "Cellar", "Lobby"]) children.push(await boris.createPage(team, title, parent));
    const before = textOf(parent);
    expect(linesOf(parent)).toEqual(expect.arrayContaining(children));
    await trash(...children);
    expect(textOf(parent)).toEqual(before);
    ok(await boris.post(`/api/pages/${children[0]}/restore`));
    expect((await many(boris, "restore", children.slice(1))).done).toBe(2);
    expect(textOf(parent)).toEqual(before);
    for (const id of children) ok(await boris.get(`/api/pages/${id}`));
  });

  it("says so to whoever could read it, and who of them may bring it back", async () => {
    const page = await boris.createPage(team, "Pool");
    ok(await boris.patch(`/api/pages/${page}`, { icon: "🏊" }));
    await trash(page);
    const pool = { error: IN_TRASH, kind: "page", title: "Pool", icon: "🏊", restoreId: page };
    expect(await told(boris, page)).toEqual({ ...pool, mayRestore: true });
    expect(await told(alice, page)).toEqual({ ...pool, mayRestore: false });
    // To anybody else it is a page that isn't there, like one that never was.
    expect(await told(eve, page)).toBe("not_found");
    expect(await told(eve, "no-such-page")).toBe("not_found");
    expect((await eve.get(`/api/pages/${page}`)).body).toBe((await eve.get("/api/pages/no-such-page")).body);
  });

  it("names the page above that was put there, for one below it, and the nearest of two", async () => {
    const top = await boris.createPage(team, "House");
    const middle = await boris.createPage(team, "Floor", top);
    const page = await boris.createPage(team, "Room", middle);
    await trash(top);
    expect(await told(boris, page)).toMatchObject({ title: "Room", restoreId: top });
    ok(await boris.post(`/api/pages/${top}/restore`));
    await trash(middle, top);
    expect(await told(boris, page)).toMatchObject({ title: "Room", restoreId: middle });
    // That is enough, also while the one further up stays there.
    ok(await boris.post(`/api/pages/${middle}/restore`));
    ok(await boris.get(`/api/pages/${page}`));
  });

  it("names no page above that isn't shared with whoever asks", async () => {
    const top = await boris.createPage(team, "House");
    const middle = await boris.createPage(team, "Floor", top);
    const page = await boris.createPage(team, "Room", middle);
    ok(await boris.put(`/api/pages/${middle}/shares`, { userId: await eve.id(), role: "full" }));
    await trash(top);
    const res = await eve.get(`/api/pages/${page}`);
    expect(res.json().details).toEqual({ kind: "page", title: "Room", icon: null, restoreId: middle, mayRestore: false });
    expect(res.body).not.toContain(top);
    // What is shared with them they can bring back by themselves.
    ok(await boris.post(`/api/pages/${top}/restore`));
    await trash(middle);
    expect(await told(eve, page)).toMatchObject({ restoreId: middle, mayRestore: true });
  });

  it("says it of a database and of a synced block, which goes by the page it lives in", async () => {
    const database = ok(await boris.post("/api/databases", { workspaceId: team, parentId: null, title: "Tasks" })).json().database.id as string;
    const host = await boris.createPage(team, "Notices");
    const block = ok(await boris.post(`/api/pages/${host}/synced-blocks`, { content: [p(text("Breakfast from 7"))] })).json().id as string;
    await trash(database, host);
    expect(await told(alice, database, "databases")).toMatchObject({ error: IN_TRASH, kind: "database", title: "Tasks", restoreId: database });
    expect(await told(alice, block, "synced-blocks")).toMatchObject({ error: IN_TRASH, title: "Notices", restoreId: host });
    for (const [id, route] of [[database, "databases"], [block, "synced-blocks"]] as const) expect(await told(eve, id, route)).toBe("not_found");
  });

  it("tells nothing to an API token, nor to the server's own requests, which are the assistant's too", async () => {
    const [page, gone] = [await boris.createPage(team, "Pool"), await boris.createPage(team, "Sauna")];
    await trash(page, gone);
    ok(await boris.delete(`/api/pages/${gone}/permanent`));
    const token = ok(await boris.post("/api/tokens", { name: "Script", workspaceIds: [team], readOnly: false, expiresInDays: null })).json().token as string;
    const asked = [{ authorization: `Bearer ${token}` }, { [ACT_AS_HEADER]: await boris.id(), [INTERNAL_HEADER]: INTERNAL_SECRET }];
    for (const headers of asked)
      for (const id of [page, gone]) {
        const res = await app.inject({ url: `/api/pages/${id}`, headers });
        expect([res.statusCode, res.json().error, res.json().details]).toEqual([404, "not_found", undefined]);
        expect(res.body).not.toContain("Pool");
      }
  });

  it("is what an older version of a page leads to as well, once that is brought back", async () => {
    const parent = await boris.createPage(team, "Rooms");
    const page = await boris.createPage(team, "Attic", parent);
    await write(parent, p(link(page, "Attic")), p(text("One")));
    await write(parent, p(text("Two")));
    await trash(page);
    const versions = ok(await boris.get(`/api/pages/${parent}/history`)).json().versions as { id: string }[];
    let brought = false;
    for (const { id } of versions) {
      if (!ok(await boris.get(`/api/pages/${parent}/history/${id}`)).body.includes(page)) continue;
      ok(await boris.post(`/api/pages/${parent}/history/${id}/restore`));
      brought = true;
      break;
    }
    expect(brought).toBe(true);
    expect(linesOf(parent)).toContain(page);
    expect(await told(boris, page)).toMatchObject({ error: IN_TRASH, title: "Attic" });
  });

  it("is the same after a deletion and a restore that come from a computer's sync", async () => {
    const parent = await boris.createPage(team, "Rooms");
    const page = await boris.createPage(team, "Attic", parent);
    const before = textOf(parent);
    const at = Date.now() + 60_000;
    const push = async (deletedAt: number | null, clock: number) => {
      const row = stored(page)!;
      const data = {
        id: page, workspaceId: team, parentId: parent, kind: "page", title: row.title, icon: null, fullWidth: false, cover: null, coverPosition: 50, position: row.position,
        createdBy: null, createdAt: clock, deletedBy: null, template: false, defaultTemplateId: null, content: null, props: null, deletedAt, fieldClock: { deletedAt: clock },
      };
      ok(await boris.post(`/api/sync/${team}/push`, { peer: "computer-0001", changes: [{ entity: "page", id: page, data }] }));
    };
    app.liveEvents.flush();
    const tab = openTab(await alice.id());
    await push(at, at);
    expect(await told(alice, page)).toMatchObject({ error: IN_TRASH, title: "Attic", restoreId: page });
    app.liveEvents.flush();
    expect(tab.splice(0)).toContainEqual({ type: "trash", pageIds: [page] });
    await push(null, at + 1);
    ok(await alice.get(`/api/pages/${page}`));
    app.liveEvents.flush();
    expect(tab).toContainEqual({ type: "trash", pageIds: [page] });
    expect(textOf(parent)).toEqual(before);
  });
});

/** The files of a zip, as text. */
const unzip = (zip: Buffer) =>
  new Promise<Record<string, string>>((resolve, reject) => {
    const files: Record<string, string> = {};
    yauzl.fromBuffer(zip, { lazyEntries: true }, (err, opened) => {
      if (err) return reject(err);
      opened.on("entry", (entry: yauzl.Entry) =>
        opened.openReadStream(entry, (failed, stream) => {
          if (failed) return reject(failed);
          const parts: Buffer[] = [];
          stream.on("data", (part: Buffer) => parts.push(part));
          stream.on("end", () => {
            files[entry.fileName] = Buffer.concat(parts).toString("utf8");
            opened.readEntry();
          });
        }),
      );
      opened.on("end", () => resolve(files));
      opened.readEntry();
    });
  });

/** A fake open tab: keeps what it is sent. */
function openTab(userId: string) {
  const got: unknown[] = [];
  const res = { write: (chunk: string) => void got.push(JSON.parse(chunk.replace(/^data: /, ""))), end() {} } as unknown as ServerResponse;
  app.liveEvents.connect(userId, res);
  return got;
}

describe("open tabs", () => {
  it("hear of a page, a row or a database that goes to the trash, comes back or is deleted for good", async () => {
    const database = ok(await boris.post("/api/databases", { workspaceId: team, parentId: null, title: "Tasks" })).json().database.id as string;
    const row = ok(await boris.post(`/api/databases/${database}/rows`, { title: "Towels" })).json().row.id as string;
    const page = await boris.createPage(team, "Pool");
    app.liveEvents.flush();
    const [aliceTab, eveTab] = [openTab(await alice.id()), openTab(await eve.id())];
    const heard = () => {
      app.liveEvents.flush();
      return aliceTab.splice(0).filter((event) => (event as { type: string }).type === "trash");
    };
    ok(await boris.post(`/api/databases/${database}/rows/delete`, { ids: [row] }));
    expect(heard()).toEqual([{ type: "trash", pageIds: [row] }]);
    for (const id of [page, database]) {
      await trash(id);
      expect(heard()).toEqual([{ type: "trash", pageIds: [id] }]);
    }
    expect((await many(boris, "restore", [page])).done).toBe(1);
    expect(heard()).toEqual([{ type: "trash", pageIds: [page] }]);
    await trash(page);
    heard();
    ok(await boris.delete(`/api/pages/${page}/permanent`));
    expect(heard()).toEqual([{ type: "trash", pageIds: [page] }]);
    expect(eveTab).toEqual([]);
  });

  it("are told once of all that go together, by name while there aren't too many", async () => {
    const database = ok(await boris.post("/api/databases", { workspaceId: team, parentId: null, title: "Tasks" })).json().database.id as string;
    for (let i = 0; i < 101; i++) await boris.post(`/api/databases/${database}/rows`, { title: `Task ${i}` });
    const ids = app.db.select({ id: pages.id }).from(pages).where(eq(pages.parentId, database)).all().map((row) => row.id);
    app.liveEvents.flush();
    const tab = openTab(await alice.id());
    ok(await boris.post(`/api/databases/${database}/rows/delete`, { ids: ids.slice(0, 100) }));
    app.liveEvents.flush();
    expect(tab).toHaveLength(1);
    expect((tab.splice(0)[0] as { pageIds: string[] }).pageIds.sort()).toEqual(ids.slice(0, 100).sort());
    app.db.update(pages).set({ deletedAt: null }).where(eq(pages.parentId, database)).run();
    app.liveEvents.flush();
    tab.length = 0;
    ok(await boris.post(`/api/databases/${database}/rows/delete`, { ids }));
    app.liveEvents.flush();
    expect(tab).toEqual([{ type: "trash", pageIds: null }]);
  });
});

describe("a page deleted for good", () => {
  it("takes the lines of the page above it along, also one that /page made, and nothing else", async () => {
    const parent = await boris.createPage(team, "Rooms");
    const [attic, cellar] = [await boris.createPage(team, "Attic", parent), await boris.createPage(team, "Cellar", parent)];
    const other = await boris.createPage(team, "List");
    const sentence = p(text("See "), link(attic, "Attic"));
    await write(parent, p(text("All rooms")), p(link(attic, "Attic")), sentence, p(link(cellar, "Cellar"), text(" ")), p());
    await write(other, p(link(attic, "Attic")));
    const before = textOf(other);
    await trash(attic, cellar);
    ok(await boris.delete(`/api/pages/${attic}/permanent`));
    expect((await many(boris, "delete", [cellar])).done).toBe(1);
    expect((stored(parent)!.contentJson as ProseMirrorNode).content).toEqual([p(text("All rooms")), sentence, p()]);
    expect(textOf(other)).toEqual(before);
    // Whoever is in the space could read it, and may know that it is gone. Nobody else learns that there was one.
    for (const c of [boris, alice]) expect(await told(c, attic)).toBe(PAGE_DELETED);
    expect(await told(eve, attic)).toBe("not_found");
  });

  it("says nothing of itself to somebody it was only shared with, nor to the members of a space it had left", async () => {
    const [shared, moved] = [await boris.createPage(team, "Menu"), await boris.createPage(team, "Diary")];
    ok(await boris.put(`/api/pages/${shared}/shares`, { userId: await eve.id(), role: "viewer" }));
    await trash(shared);
    expect(await told(eve, shared)).toMatchObject({ error: IN_TRASH, title: "Menu", mayRestore: false });
    ok(await boris.delete(`/api/pages/${shared}/permanent`));
    expect(await told(eve, shared)).toBe("not_found");
    ok(await boris.post(`/api/pages/${moved}/move`, { workspaceId: await boris.personalWorkspace(), parentId: null }));
    expect(await told(alice, moved)).toBe("not_found");
    await trash(moved);
    expect(await told(alice, moved)).toBe("not_found");
    ok(await boris.delete(`/api/pages/${moved}/permanent`));
    expect(await told(alice, moved)).toBe("not_found");
    expect(await told(boris, moved)).toBe(PAGE_DELETED);
  });

  it("is gone also when the page above it is locked, or can't be written to", async () => {
    const parent = await boris.createPage(team, "Rooms");
    const [attic, cellar] = [await boris.createPage(team, "Attic", parent), await boris.createPage(team, "Cellar", parent)];
    await trash(attic, cellar);
    ok(await boris.patch(`/api/pages/${parent}`, { locked: true }));
    ok(await boris.delete(`/api/pages/${attic}/permanent`));
    expect([stored(attic), linesOf(parent).includes(attic)]).toEqual([undefined, true]);
    ok(await boris.patch(`/api/pages/${parent}`, { locked: false }));
    const unlink = vi.spyOn(collab, "unlinkChildPage").mockRejectedValue(new Error("The disk is full"));
    try {
      expect(await many(boris, "delete", [cellar])).toEqual({ done: 1, failed: [] });
      expect(unlink).toHaveBeenCalledTimes(1);
    } finally {
      unlink.mockRestore();
    }
    expect([stored(cellar), linesOf(parent).includes(cellar)]).toEqual([undefined, true]);
  });
});

describe("several entries of the trash at once", () => {
  it("brings a page back below the one it was in, when both are among them", async () => {
    const parent = await boris.createPage(team, "Rooms");
    const child = await boris.createPage(team, "Attic", parent);
    await trash(child, parent);
    // The child first: the order in which they were ticked doesn't matter.
    expect(await many(boris, "restore", [child, parent])).toEqual({ done: 2, failed: [] });
    expect(stored(child)).toMatchObject({ parentId: parent, deletedAt: null });
  });

  it("does what it can, and says why the others stay", async () => {
    const database = ok(await boris.post("/api/databases", { workspaceId: team, parentId: null, title: "Rooms" })).json().database.id as string;
    const number = ok(await boris.post(`/api/databases/${database}/properties`, { name: "Number", type: "text" })).json().property.id as string;
    ok(await boris.put(`/api/databases/${database}/unique-constraints`, { constraints: [{ propertyIds: [number] }] }));
    const row = async (title: string) => ok(await boris.post(`/api/databases/${database}/rows`, { title, values: { [number]: "12" } })).json().row.id as string;
    const first = await row("Attic");
    ok(await boris.post(`/api/databases/${database}/rows/delete`, { ids: [first] }));
    await row("Cellar");
    const [page, live, own] = [await boris.createPage(team, "Pool"), await boris.createPage(team, "Bar"), await eve.createPage(await eve.personalWorkspace(), "Diary")];
    ok(await eve.delete(`/api/pages/${own}`));
    await trash(page);
    const { done, failed } = await many(boris, "restore", [first, page, live, own, "no-such-page"]);
    // The one that is there already is as it was asked for, whoever brought it back.
    expect(done).toBe(2);
    expect(stored(page)!.deletedAt).toBeNull();
    const reasons = new Map(failed.map(({ id, reason }) => [id, reason]));
    expect([...reasons.keys()].sort()).toEqual([first, own, "no-such-page"].sort());
    expect(reasons.get(first)).toMatch(/12|Number/);
    // One of somebody else is like one that isn't there.
    expect(reasons.get(own)).toBe(reasons.get("no-such-page"));
    expect([stored(first)!.deletedAt, stored(own)!.deletedAt]).not.toContain(null);
  });

  it("is well with two people who bring the same ones back at the same moment", async () => {
    await as("editor");
    const pages = [await boris.createPage(team, "Pool"), await boris.createPage(team, "Bar"), await boris.createPage(team, "Attic")];
    await trash(...pages);
    const both = await Promise.all([many(boris, "restore", pages), many(alice, "restore", [...pages].reverse())]);
    expect(both).toEqual([{ done: 3, failed: [] }, { done: 3, failed: [] }]);
    expect(pages.map((id) => stored(id)!.deletedAt)).toEqual([null, null, null]);
  });

  it("asks for each of them whether the person may", async () => {
    const [page, shared] = [await boris.createPage(team, "Pool"), await boris.createPage(team, "Bar")];
    ok(await boris.put(`/api/pages/${shared}/shares`, { userId: await alice.id(), role: "full" }));
    await trash(page, shared);
    for (const what of ["restore", "delete"] as const) {
      expect(await many(alice, what, [page, shared])).toMatchObject({ done: 1, failed: [{ id: page }] });
      if (what === "restore") await trash(shared);
    }
    expect([stored(page)!.deletedAt === null, stored(shared)]).toEqual([false, undefined]);
  });

  it("deletes for good as one by one: with what is below, the files, public links and synced blocks, and a line in the activity log for each", async () => {
    const [first, second] = [await boris.createPage(team, "Attic"), await boris.createPage(team, "Cellar")];
    const below = await boris.createPage(team, "Shelf", first);
    const block = ok(await boris.post(`/api/pages/${second}/synced-blocks`, { content: [p(text("Mind the step"))] })).json().id as string;
    ok(await boris.put(`/api/pages/${second}/public-link`, { includeSubpages: false }));
    const form = new FormData();
    form.append("file", new Blob(["hello"], { type: "text/plain" }), "a.txt");
    const sent = new Request("http://localhost", { method: "POST", body: form });
    const upload = await app.inject({ method: "POST", url: `/api/pages/${below}/attachments`, headers: { cookie: boris.cookie, "content-type": sent.headers.get("content-type")! }, payload: Buffer.from(await sent.arrayBuffer()) });
    const file = `${app.config.dataDir}/uploads/${ok(upload).json().attachment.id}`;
    expect(fs.existsSync(file)).toBe(true);
    const revalidated = vi.spyOn(app.collab, "revalidateAll");
    await trash(below, first, second);
    revalidated.mockClear();
    // The one below is gone with its page by the time its turn comes.
    expect(await many(boris, "delete", [below, second, first])).toEqual({ done: 3, failed: [] });
    expect(revalidated).toHaveBeenCalledTimes(1);
    expect(app.db.select().from(pages).where(inArray(pages.id, [first, second, below, block])).all()).toEqual([]);
    expect([app.db.select().from(attachments).all(), app.db.select().from(publicLinks).all(), fs.existsSync(file)]).toEqual([[], [], false]);
    const lines = app.db.select().from(auditEvents).where(eq(auditEvents.action, "page.deleted")).all();
    expect(lines.map((line) => line.targetId).sort()).toEqual([first, second].sort());
  });

  it("deletes nothing that isn't in the trash, and takes no more at once than it says", async () => {
    const page = await boris.createPage(team, "Pool");
    expect(await many(boris, "delete", [page])).toMatchObject({ done: 0, failed: [{ id: page }] });
    expect(stored(page)).toBeDefined();
    for (const ids of [[], Array.from({ length: TRASH_AT_ONCE_MAX + 1 }, (_, i) => `page-${i}`)]) expect((await boris.post("/api/trash/restore", { ids })).statusCode).toBe(400);
  });

  it("isn't for API tokens", async () => {
    const page = await boris.createPage(team, "Pool");
    await trash(page);
    const token = ok(await boris.post("/api/tokens", { name: "Script", workspaceIds: [team], readOnly: false, expiresInDays: null })).json().token as string;
    for (const what of ["restore", "delete"]) {
      const res = await app.inject({ method: "POST", url: `/api/trash/${what}`, payload: { ids: [page] }, headers: { authorization: `Bearer ${token}` } });
      expect([res.statusCode, res.json().error]).toEqual([403, "token_not_allowed"]);
    }
    expect((await new Client(app).post("/api/trash/restore", { ids: [page] })).statusCode).toBe(401);
    expect(stored(page)!.deletedAt).not.toBeNull();
  });

  it("lists the entries of a space", async () => {
    const page = await boris.createPage(team, "Pool");
    await trash(page);
    expect(ok(await boris.get(`/api/workspaces/${team}/trash`)).json()).toEqual({ pages: [{ id: page, kind: "page", title: "Pool", icon: null, deletedAt: stored(page)!.deletedAt!.toISOString() }] });
  });
});

describe("for those who only read", () => {
  const list = (...items: ProseMirrorNode[][]): ProseMirrorNode => ({ type: "bulletList", content: items.map((content) => ({ type: "listItem", content })) });

  it("a public page has no line that leads to a page in the trash, and in a sentence its name alone", async () => {
    const site = await boris.createPage(team, "Hotel");
    const [pool, bar] = [await boris.createPage(team, "Pool", site), await boris.createPage(team, "Bar", site)];
    const staff = await boris.createPage(team, "Salaries");
    const database = ok(await boris.post("/api/databases", { workspaceId: team, parentId: site, title: "Prices" })).json().database.id as string;
    const content = [
      p(text("Welcome")),
      p(link(pool, "Pool")),
      p(link(pool, "Pool"), text(" ")),
      p(text("Swim in the "), link(pool, "Pool"), text(" or ask "), link(staff, "Salaries")),
      list([p(link(pool, "Pool"))], [p(link(bar, "Bar"))]),
      list([p(link(pool, "Pool")), list([p(text("Warm"))])]),
      list([p(link(staff, "Salaries"))]),
      { type: "callout", content: [p(link(pool, "Pool"))] },
      { type: "databaseBlock", attrs: { pageId: database } },
    ];
    await write(site, ...content);
    const { token } = ok(await boris.put(`/api/pages/${site}/public-link`, { includeSubpages: true })).json().link as { token: string };
    const shown = async () => (ok(await new Client(app).get(`/api/public/${token}/pages/${site}`)).json().page.content as ProseMirrorNode).content!;
    const live = JSON.stringify(await shown());
    expect(live).toContain(pool);
    await trash(pool, staff, database);
    const left = await shown();
    const inSentence = left[1]!.content!;
    expect(inSentence.slice(0, 3)).toEqual([text("Swim in the "), text("Pool"), text(" or ask ")]);
    // What was never published is no more so now.
    expect(inSentence[3]).toMatchObject({ type: "pageLink", attrs: { pageId: null } });
    expect(JSON.stringify(left)).not.toMatch(new RegExp(`Salaries|${pool}|${staff}|${database}`));
    expect([left[0], ...left.slice(2)]).toMatchObject([
      p(text("Welcome")),
      { type: "bulletList", content: [{ content: [{ content: [{ type: "pageLink", attrs: { pageId: bar } }] }] }] },
      { type: "bulletList", content: [{ content: [{ type: "paragraph" }, { type: "bulletList" }] }] },
      { type: "callout", content: [{ type: "paragraph" }] },
    ]);
    expect(left).toHaveLength(5);
    expect((await many(boris, "restore", [pool, staff, database])).done).toBe(3);
    expect(JSON.stringify(await shown())).toBe(live);
  });

  it("a public page doesn't name a page that was in the trash already when the link was made", async () => {
    const site = await boris.createPage(team, "Hotel");
    const [before, after] = [await boris.createPage(team, "Closing down", site), await boris.createPage(team, "Pool", site)];
    await write(site, p(text("See "), link(before, "Closing down"), text(" and "), link(after, "Pool")));
    await trash(before);
    await new Promise((resolve) => setTimeout(resolve, 5));
    const { token } = ok(await boris.put(`/api/pages/${site}/public-link`, { includeSubpages: true })).json().link as { token: string };
    await trash(after);
    const { body } = ok(await new Client(app).get(`/api/public/${token}/pages/${site}`));
    expect(body).not.toContain("Closing down");
    expect(body).toContain('{"type":"text","text":"Pool"}');
  });

  it("an export leaves such a line out, and keeps the name in a sentence without a link", async () => {
    const parent = await boris.createPage(team, "Rooms");
    const attic = await boris.createPage(team, "Attic", parent);
    await write(parent, p(text("All rooms")), p(link(attic, "Attic")), p(text("Not the "), link(attic, "Attic"), text(" yet")));
    const markdown = async () => {
      const files = await unzip(ok(await boris.get(`/api/pages/${parent}/export`)).rawPayload);
      return Object.entries(files).find(([name]) => name.endsWith("Rooms.md"))![1].split("# Rooms\n\n")[1];
    };
    expect(await markdown()).toMatch(/^All rooms\n\n\[Attic\]\(.+\)\n\nNot the \[Attic\]\(.+\) yet\n$/);
    await trash(attic);
    expect(await markdown()).toBe("All rooms\n\nNot the Attic yet\n");
  });
});
