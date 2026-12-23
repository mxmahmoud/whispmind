import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import yauzl from "yauzl";
import { scopeSet } from "../src/ai-scope.js";
import { attachments, databaseProperties, groupMembers, groups, pageGroupPermissions, pagePermissions, pages, reminders } from "../src/db/schema.js";
import { listDescendants, withoutTrashed } from "../src/pages.js";
import { getChain, getPageRole, isTrashed, pageReader, roleFromChain } from "../src/permissions.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// Up to 6.1.0 a sync push could store pages in a circle, or nested without an end. Such rows stay as they are: every way up or
// down the pages has to end, and nothing may become readable because it does. They are written into the table here, as no route
// stores a circle any more (sync-push.test.ts).
let app: FastifyInstance;
let dataDir: string;
/** Who runs the server, and owns the space. */
let owner: Client;
let viewer: Client;
/** Somebody who isn't in the space. */
let outsider: Client;
let office: string;

beforeEach(async () => {
  app = await makeApp((dir) => (dataDir = dir));
  owner = await setupAdmin(app);
  viewer = await inviteUser(app, owner, { name: "Robin", email: "robin@example.com", password: "robin-password", locale: "en" });
  outsider = await inviteUser(app, owner, { name: "Alex", email: "alex@example.com", password: "alex-password", locale: "en" });
  office = (await owner.post("/api/workspaces", { name: "Office" })).json().workspace.id;
  expect((await owner.put(`/api/workspaces/${office}/members`, { userId: await viewer.id(), role: "viewer" })).statusCode).toBe(200);
});

const status = async (c: Client, id: string) => (await c.get(`/api/pages/${id}`)).statusCode;
const breadcrumb = async (c: Client, id: string) => ((await c.get(`/api/pages/${id}`)).json().page.breadcrumb as { title: string }[]).map((p) => p.title);
const parentOf = (id: string) => app.db.select({ parentId: pages.parentId }).from(pages).where(eq(pages.id, id)).get()?.parentId;
const listed = async (c: Client) => ((await c.get(`/api/workspaces/${office}/pages`)).json().pages as { id: string }[]).map((p) => p.id);
const share = async (c: Client, id: string) =>
  expect((await owner.put(`/api/pages/${id}/shares`, { userId: await c.id(), role: "viewer" })).statusCode).toBe(200);
const todo = (text: string) => ({
  type: "doc",
  content: [{ type: "taskList", content: [{ type: "taskItem", attrs: { checked: false }, content: [{ type: "paragraph", content: [{ type: "text", text }] }] }] }],
});
/** Pages with these titles, each with a to-do, below the one before, and the first one below `top`. */
function nest(titles: string[], top: string | null = null): string[] {
  const ids = titles.map(() => randomUUID());
  app.db.transaction((tx) => {
    for (const [i, title] of titles.entries())
      tx.insert(pages).values({ id: ids[i]!, workspaceId: office, parentId: i ? ids[i - 1]! : top, title, contentJson: todo(`Do ${title}`) }).run();
  });
  return ids;
}
/** The names of the files in a zip. */
function filesIn(zipped: Buffer): Promise<string[]> {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(zipped, (err, zip) => {
      if (err) return reject(err);
      const names: string[] = [];
      zip.on("entry", (entry: yauzl.Entry) => names.push(entry.fileName));
      zip.on("end", () => resolve(names.sort()));
    });
  });
}

describe("pages stored in a circle", () => {
  let first: string;
  let second: string;
  let third: string;
  /** Below the second one, not in the circle itself. */
  let leaf: string;
  let all: string[];
  beforeEach(() => {
    [first, second, third] = nest(["First", "Second", "Third"]) as [string, string, string];
    [leaf] = nest(["Leaf"], second) as [string];
    app.db.update(pages).set({ parentId: third }).where(eq(pages.id, first)).run();
    all = [first, second, third, leaf].sort();
  });

  it("open for those who may read them, with each page above them once", async () => {
    for (const c of [owner, viewer]) {
      expect(await breadcrumb(c, first)).toEqual(["Second", "Third"]);
      expect(await breadcrumb(c, leaf)).toEqual(["Third", "First", "Second"]);
      expect((await listed(c)).sort()).toEqual(all);
      const everywhere = (await c.get("/api/pages/all")).json().pages as { id: string; path: string[] }[];
      expect(everywhere.find((p) => p.id === first)!.path).toEqual(["Second", "Third"]);
      expect(everywhere.find((p) => p.id === leaf)!.path).toEqual(["Third", "First", "Second"]);
      expect((await c.get(`/api/pages/${first}/shares`)).statusCode).toBe(200);
    }
    for (const id of all) expect(await status(outsider, id)).toBe(404);
  });

  it("are listed once each where the pages below one are: shared, published, for a plugin and for a routine", async () => {
    await share(outsider, first);
    for (const id of all) expect(await status(outsider, id)).toBe(200);
    const shared = (await outsider.get("/api/pages/shared")).json().pages as { id: string; parentId: string | null }[];
    expect(shared.map((p) => p.id).sort()).toEqual(all);
    expect(shared.find((p) => p.id === first)!.parentId).toBeNull();
    const tasks = (await outsider.get("/api/tasks")).json().tasks as { pageId: string }[];
    expect(tasks.map((entry) => entry.pageId).sort()).toEqual(all);
    const link = await owner.put(`/api/pages/${first}/public-link`, { includeSubpages: true });
    expect(link.statusCode, link.body).toBe(200);
    const published = (await new Client(app).get(`/api/public/${link.json().link.token}`)).json();
    expect([published.root.id, ...published.pages.map((p: { id: string }) => p.id)].sort()).toEqual(all);
    const scope = scopeSet(app.db, await owner.id(), { pages: [{ id: first, subpages: true }], databases: [] });
    expect([...scope.pages].sort()).toEqual(all);

    const dir = path.join(dataDir, "plugins", "scope");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ id: "scope", name: "scope", version: "1.0.0", server: "server.js" }));
    fs.writeFileSync(path.join(dir, "server.js"), `export function activate(w) { w.route("POST", "/within", ({ body }) => ({ ids: w.pages.within(body.id) })); }`);
    await app.plugins.rescan();
    await owner.patch("/api/admin/plugins/scope", { enabled: true });
    expect((await owner.post("/api/plugins/scope/within", { id: first })).json().ids.sort()).toEqual(all);
  });

  it("are listed as shared with somebody once, however many of them are", async () => {
    const [aside] = nest(["Aside"]) as [string];
    const [under] = nest(["Under"], leaf) as [string];
    // Two of the circle, one below it that is below another shared one too, and one that has nothing to do with it.
    for (const id of [third, under, first, leaf, aside]) await share(outsider, id);
    const shared = (await outsider.get("/api/pages/shared")).json().pages as { id: string; shared: boolean }[];
    expect(shared.map((p) => p.id).sort()).toEqual([...all, under, aside].sort());
    const roots = shared.filter((p) => p.shared).map((p) => p.id);
    expect(roots).toHaveLength(2);
    expect(roots).toContain(aside);
    expect([first, third]).toContain(roots.find((id) => id !== aside));
  });

  it("can be moved out of it, not below what is below them", async () => {
    for (const parentId of [second, leaf, first]) {
      const refused = await owner.post(`/api/pages/${first}/move`, { parentId });
      expect([refused.statusCode, refused.json().error]).toEqual([400, "cycle"]);
    }
    expect((await viewer.post(`/api/pages/${first}/move`, { parentId: null })).statusCode).toBe(404);
    expect((await owner.post(`/api/pages/${first}/move`, { parentId: null })).statusCode).toBe(200);
    expect(await breadcrumb(owner, third)).toEqual(["First", "Second"]);
    expect(await breadcrumb(owner, first)).toEqual([]);
  });

  it("go to another space together", async () => {
    const other = (await owner.post("/api/workspaces", { name: "Other" })).json().workspace.id as string;
    const moved = await owner.post(`/api/pages/${second}/move`, { workspaceId: other, parentId: null });
    expect([moved.statusCode, moved.json().moved]).toEqual([200, 4]);
    expect(await listed(owner)).toEqual([]);
    expect(await breadcrumb(owner, first)).toEqual(["Second", "Third"]);
    for (const id of all) expect(await status(viewer, id)).toBe(404);
  });

  it("go to the trash together, and come back at the top of the space", async () => {
    expect((await owner.delete(`/api/pages/${second}`)).statusCode).toBe(200);
    for (const id of all) expect(await status(owner, id)).toBe(404);
    expect(await listed(owner)).toEqual([]);
    const trash = async () => ((await owner.get(`/api/workspaces/${office}/trash`)).json().pages as { id: string }[]).map((p) => p.id);
    expect(await trash()).toEqual([second]);
    expect((await owner.post(`/api/pages/${second}/restore`)).statusCode).toBe(200);
    expect(parentOf(second)).toBeNull();
    expect(await breadcrumb(owner, first)).toEqual(["Second", "Third"]);
    expect(await trash()).toEqual([]);
  });

  it("are deleted for good with what is below them, and nothing else is", async () => {
    const beside = await owner.createPage(office, "Beside");
    expect((await owner.delete(`/api/pages/${third}`)).statusCode).toBe(200);
    expect((await owner.delete(`/api/pages/${third}/permanent`)).statusCode).toBe(200);
    expect(all.map(parentOf)).toEqual([undefined, undefined, undefined, undefined]);
    expect(await listed(owner)).toEqual([beside]);
  });

  it("are copied and exported once each", async () => {
    const res = await owner.post(`/api/pages/${first}/duplicate`);
    expect(res.statusCode, res.body).toBe(200);
    const copy = res.json().page.id as string;
    expect(parentOf(copy)).toBe(third);
    const below = listDescendants(app.db, copy);
    expect(below.map((p) => p.title).sort()).toEqual(["Leaf", "Second", "Third"]);
    expect(await listed(owner)).toHaveLength(8);
    expect((await owner.delete(`/api/pages/${copy}`)).statusCode).toBe(200);

    const zip = await owner.get(`/api/pages/${first}/export`);
    expect(zip.statusCode).toBe(200);
    expect(await filesIn(zip.rawPayload)).toEqual(["First.md", "First/Second.md", "First/Second/Leaf.md", "First/Second/Third.md"]);
    expect((await owner.get(`/api/workspaces/${office}/export`)).statusCode).toBe(200);
  });

  it("may be a single page that is its own parent", async () => {
    app.db.update(pages).set({ parentId: leaf }).where(eq(pages.id, leaf)).run();
    expect(await breadcrumb(viewer, leaf)).toEqual([]);
    expect(listDescendants(app.db, leaf)).toEqual([]);
    expect((await owner.delete(`/api/pages/${leaf}`)).statusCode).toBe(200);
    expect((await owner.post(`/api/pages/${leaf}/restore`)).statusCode).toBe(200);
    expect(parentOf(leaf)).toBeNull();
  });
});

describe("a chain of 1,000 pages below one", () => {
  const titles = Array.from({ length: 1001 }, (_, i) => `Link ${i}`);
  let chain: string[];
  let last: string;
  beforeEach(() => {
    chain = nest(titles);
    last = chain.at(-1)!;
  });

  it("opens to its end, and is listed whole", async () => {
    expect(await breadcrumb(viewer, last)).toEqual(titles.slice(0, -1));
    expect(await listed(viewer)).toHaveLength(1001);
    expect((await viewer.get("/api/pages/all")).json().pages).toHaveLength(1001);
    expect((await viewer.get("/api/tasks")).json().tasks).toHaveLength(1001);
  });

  it("is moved, put in the trash, restored and deleted for good", async () => {
    expect((await owner.post(`/api/pages/${last}/move`, { parentId: chain[0]! })).statusCode).toBe(200);
    expect((await owner.post(`/api/pages/${last}/move`, { parentId: chain[999]! })).statusCode).toBe(200);
    expect((await owner.post(`/api/pages/${chain[0]}/move`, { parentId: last })).json().error).toBe("cycle");
    expect((await owner.delete(`/api/pages/${chain[0]}`)).statusCode).toBe(200);
    expect(await status(owner, last)).toBe(404);
    expect((await owner.post(`/api/pages/${chain[0]}/restore`)).statusCode).toBe(200);
    expect(await status(owner, last)).toBe(200);
    await owner.delete(`/api/pages/${chain[0]}`);
    expect((await owner.delete(`/api/pages/${chain[0]}/permanent`)).statusCode).toBe(200);
    expect(app.db.select().from(pages).where(eq(pages.workspaceId, office)).all()).toEqual([]);
  });

  it("is duplicated", async () => {
    const res = await owner.post(`/api/pages/${chain[0]}/duplicate`);
    expect(res.statusCode, res.body).toBe(200);
    expect(listDescendants(app.db, res.json().page.id)).toHaveLength(1000);
  });

  it("is exported", async () => {
    const zip = await viewer.get(`/api/pages/${chain[0]}/export`);
    expect(zip.statusCode).toBe(200);
    expect(await filesIn(zip.rawPayload)).toHaveLength(1001);
  });
});

describe("many pages below a long chain", () => {
  const ROWS = 600;
  /** Pages below the last one of a chain of 300, each with what `more` gives it. */
  let top: string;
  const add = (more: (i: number) => Partial<typeof pages.$inferInsert> = () => ({})) => {
    const ids = Array.from({ length: ROWS }, () => randomUUID());
    app.db.transaction((tx) => {
      for (const [i, id] of ids.entries()) tx.insert(pages).values({ id, workspaceId: office, parentId: top, title: `Entry ${i}`, ...more(i) }).run();
    });
    return ids;
  };
  /** What a request answers, and how often it reads from the database. */
  async function cost(ask: () => ReturnType<Client["get"]>) {
    const statement = Object.getPrototypeOf(app.db.$client.prepare("SELECT 1")) as { get: () => unknown; all: () => unknown };
    const reads = [vi.spyOn(statement, "get"), vi.spyOn(statement, "all")];
    const res = await ask();
    const count = reads.reduce((n, spy) => n + spy.mock.calls.length, 0);
    for (const spy of reads) spy.mockRestore();
    return { body: res.json(), count };
  }
  beforeEach(() => {
    top = nest(Array.from({ length: 300 }, (_, i) => `Link ${i}`)).at(-1)!;
  });

  it("are listed with each page above them read once: the trash, templates, databases, backlinks, synced blocks and reminders", async () => {
    const me = await owner.id();
    const [target] = nest(["Target"]) as [string];
    const [trashed, templates, databases] = [add(() => ({ deletedAt: new Date() })), add(() => ({ template: true })), add(() => ({ kind: "database" }))];
    const linking = add(() => ({ contentJson: { type: "doc", content: [{ type: "paragraph", content: [{ type: "pageLink", attrs: { pageId: target } }] }] } }));
    add(() => ({ kind: "block", contentText: "Something" }));
    app.db.transaction((tx) => {
      for (const databaseId of databases) tx.insert(databaseProperties).values({ id: randomUUID(), databaseId, name: "Name", type: "title" }).run();
      for (const pageId of linking)
        tx.insert(reminders).values({ id: randomUUID(), pageId, mentionId: randomUUID(), userId: me, date: "2030-01-01", remindAt: new Date("2030-01-01") }).run();
    });
    const lists: [url: string, listed: (body: any) => { id?: string; pageId?: string }[], ids: string[]][] = [
      [`/api/workspaces/${office}/trash`, (body) => body.pages, trashed],
      ["/api/pages/templates", (body) => body.pages, templates],
      ["/api/databases", (body) => body.databases, databases],
      [`/api/pages/${target}/backlinks`, (body) => body.pages, linking],
      // Read to the last one, since none has this word.
      ["/api/synced-blocks?q=nowhere", (body) => body.blocks, []],
      ["/api/reminders", (body) => body.reminders, linking],
    ];
    for (const [url, listed, ids] of lists) {
      const { body, count } = await cost(() => owner.get(url));
      expect(listed(body).map((entry) => entry.pageId ?? entry.id).sort(), url).toEqual([...ids].sort());
      // The 600 pages and the 300 above them, and a few questions about the person. One by one it would be three for each page.
      expect(count, url).toBeLessThan(1000);
    }
    const gallery = await cost(() => owner.get("/api/gallery"));
    expect(JSON.stringify(gallery.body)).toContain(templates[599]!);
    expect(gallery.count).toBeLessThan(1000);
    // Somebody who only reads the space sees the same, but nothing to restore; somebody who isn't in it sees nothing.
    expect((await viewer.get("/api/pages/templates")).json().pages).toHaveLength(ROWS);
    expect((await viewer.get(`/api/workspaces/${office}/trash`)).json().pages).toEqual([]);
    for (const [url, listed] of lists.slice(0, 3)) expect(listed((await outsider.get(url)).json()), url).toEqual([]);
  });

  it("are named as the pages that use a file, those in the trash too, with each page above them read once", async () => {
    const file = randomUUID();
    const [host] = nest(["Host"]) as [string];
    app.db.insert(attachments).values({ id: file, pageId: host, filename: "photo.png", mimeType: "image/png", size: 1, createdBy: await owner.id() }).run();
    const unused = await cost(() => owner.delete(`/api/attachments/${randomUUID()}`));
    expect(unused.body.error).toBe("not_found");
    const using = add((i) => ({ cover: `/api/attachments/${file}`, deletedAt: i % 2 ? new Date() : null }));
    const { body, count } = await cost(() => owner.delete(`/api/attachments/${file}`));
    expect(body.error).toBe("file_in_use");
    expect((body.pages as { id: string }[]).map((p) => p.id).sort()).toEqual([...using].sort());
    expect((body.pages as { trashed: boolean }[]).filter((p) => p.trashed)).toHaveLength(ROWS / 2);
    expect(count).toBeLessThan(1500);
  });
});

describe("more pages below one than a statement takes values", () => {
  it("are deleted for good with it, and their to-dos are listed for somebody they are shared with", async () => {
    const [root] = nest(["Root"]) as [string];
    await share(outsider, root);
    const task = nest(["Entry"], root)[0]!;
    // 32,766 is the most. The index of the search is emptied: every page that goes is looked for in the whole of it.
    app.db.$client
      .prepare(
        `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 33000)
         INSERT INTO pages (id, workspace_id, parent_id, title) SELECT 'many-' || i, ?, ?, 'Entry' FROM n`,
      )
      .run(office, root);
    app.db.$client.prepare("DELETE FROM pages_fts").run();
    const tasks = await outsider.get("/api/tasks");
    expect([tasks.statusCode, (tasks.json().tasks as { pageId: string }[]).map((entry) => entry.pageId).sort()]).toEqual([200, [root, task].sort()]);
    expect((await owner.delete(`/api/pages/${root}`)).statusCode).toBe(200);
    expect((await owner.delete(`/api/pages/${root}/permanent`)).statusCode).toBe(200);
    expect(app.db.select({ id: pages.id }).from(pages).where(eq(pages.workspaceId, office)).all()).toEqual([]);
  });
});

describe("a page further down than the app looks up", () => {
  /** 1,000 pages above one are looked at: the page of that number is the last that can be opened. */
  const [LAST, BEYOND, FAR] = [1000, 1001, 1090];
  let chain: string[];
  beforeEach(() => {
    chain = nest(Array.from({ length: 1100 }, (_, i) => `Link ${i}`));
  });

  it("is open to nobody, however it is asked for", async () => {
    await share(outsider, chain[LAST]!);
    app.db.insert(pagePermissions).values({ pageId: chain[FAR]!, userId: await outsider.id(), role: "full", grantedBy: await owner.id() }).run();
    for (const c of [owner, viewer, outsider]) expect([await status(c, chain[LAST]!), await status(c, chain[BEYOND]!), await status(c, chain[FAR]!)]).toEqual([200, 404, 404]);
    const found = (await owner.get("/api/search?q=link&limit=50")).json().results as { id: string }[];
    expect(found.length).toBeGreaterThan(0);
    expect(found.filter((r) => chain.indexOf(r.id) > LAST)).toEqual([]);
    expect((await owner.get(`/api/pages/${chain[FAR]}/export`)).statusCode).toBe(404);
  });

  it("isn't published by a link of its own, nor by one of a page above", async () => {
    const link = await owner.put(`/api/pages/${chain[500]}/public-link`, { includeSubpages: true });
    expect(link.statusCode, link.body).toBe(200);
    const token = link.json().link.token as string;
    const visitor = new Client(app);
    const seen = async (i: number) => (await visitor.get(`/api/public/${token}/pages/${chain[i]}`)).statusCode;
    expect([await seen(LAST), await seen(BEYOND), await seen(FAR)]).toEqual([200, 404, 404]);
    // The link was made when the page was further up.
    app.db.$client.prepare("UPDATE public_links SET page_id = ?").run(chain[FAR]!);
    expect((await visitor.get(`/api/public/${token}`)).statusCode).toBe(404);
  });

  it("doesn't open when a page above it is in the trash, and is deleted for good with that", async () => {
    expect((await owner.delete(`/api/pages/${chain[0]}`)).statusCode).toBe(200);
    for (const i of [1, LAST, BEYOND, FAR]) expect(await status(owner, chain[i]!), `${i}`).toBe(404);
    expect(await listed(owner)).toEqual([]);
    expect((await owner.delete(`/api/pages/${chain[0]}/permanent`)).statusCode).toBe(200);
    expect(await listed(owner)).toEqual([]);
    expect(app.db.select().from(pages).where(eq(pages.workspaceId, office)).all()).toEqual([]);
  });

  it("opens once a page above it is moved up, and takes no page below it", async () => {
    // The way up from it isn't known whole: it could lead back to the page that is moved.
    expect((await owner.post(`/api/pages/${chain[0]}/move`, { parentId: chain[FAR]! })).statusCode).toBe(404);
    expect(parentOf(chain[0]!)).toBeNull();
    expect((await owner.post(`/api/pages/${chain[500]}/move`, { parentId: null })).statusCode).toBe(200);
    expect([await status(owner, chain[FAR]!), await status(viewer, chain.at(-1)!)]).toEqual([200, 200]);
  });

  it("comes back from the trash at the top of the space, and can be deleted for good", async () => {
    app.db.update(pages).set({ deletedAt: new Date() }).where(eq(pages.id, chain[FAR]!)).run();
    app.db.update(pages).set({ deletedAt: new Date() }).where(eq(pages.id, chain[1050]!)).run();
    const trash = async () => ((await owner.get(`/api/workspaces/${office}/trash`)).json().pages as { id: string }[]).map((p) => p.id).sort();
    expect(await trash()).toEqual([chain[FAR]!, chain[1050]!].sort());
    expect((await owner.post(`/api/pages/${chain[FAR]}/restore`)).statusCode).toBe(200);
    expect(parentOf(chain[FAR]!)).toBeNull();
    expect(await status(viewer, chain.at(-1)!)).toBe(200);
    expect((await owner.delete(`/api/pages/${chain[1050]}/permanent`)).statusCode).toBe(200);
    expect([parentOf(chain[1050]!), parentOf(chain[FAR - 1]!), parentOf(chain[1049]!)]).toEqual([undefined, undefined, chain[1048]]);
  });
});

describe("the ways up and down", () => {
  it("tell what is in the trash at any depth, whatever the order of the rows", () => {
    // Children first: each row is asked about before anything is known of those above it.
    const rows = Array.from({ length: 30_000 }, (_, i) => ({ id: `${i}`, parentId: i ? `${i - 1}` : null, deletedAt: null as Date | null })).reverse();
    expect(withoutTrashed(rows)).toHaveLength(30_000);
    rows.find((r) => r.id === "10000")!.deletedAt = new Date();
    expect(withoutTrashed(rows)).toHaveLength(10_000);
  });

  it("give the same answers for many pages read together as for each by itself", async () => {
    const [robin, alex] = [await viewer.id(), await outsider.id()];
    const other = (await owner.post("/api/workspaces", { name: "Other" })).json().workspace.id as string;
    let seed = 7;
    const random = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2147483648), Math.floor((seed / 2147483648) * n));
    // Any page may be below any other, in either space, or below one that isn't there: circles come by themselves.
    const ids = Array.from({ length: 120 }, (_, i) => `page-${i}`);
    app.db.transaction((tx) => {
      for (const id of ids) {
        const parentId = random(6) ? ids[random(ids.length)]! : random(3) ? null : "nowhere";
        tx.insert(pages).values({ id, workspaceId: random(4) ? office : other, parentId, deletedAt: random(25) ? null : new Date() }).run();
      }
      tx.insert(groups).values({ id: "crew", name: "Crew" }).run();
      tx.insert(groupMembers).values({ groupId: "crew", userId: alex }).run();
      for (const [i, role] of (["viewer", "commenter", "editor", "full"] as const).entries()) {
        tx.insert(pagePermissions).values({ pageId: ids[i * 7]!, userId: i % 2 ? alex : robin, role }).run();
        tx.insert(pageGroupPermissions).values({ pageId: ids[i * 11 + 1]!, groupId: "crew", role }).run();
      }
    });
    const deep = nest(Array.from({ length: 1010 }, (_, i) => `Link ${i}`));
    app.db.insert(pagePermissions).values({ pageId: deep[3]!, userId: alex, role: "editor" }).run();
    const asked = [...ids, ...deep.slice(1000), deep[5]!, deep[2]!, "nowhere"];
    let circles = 0;
    for (const user of [robin, alex, await owner.id()]) {
      const reader = pageReader(app.db, user);
      for (const id of asked) {
        const chain = getChain(app.db, id);
        expect(new Set(chain.map((p) => p.id)).size).toBe(chain.length);
        if (chain.some((p) => p.id === chain.at(-1)!.parentId)) circles++;
        expect(reader.chain(id)).toEqual(chain);
        expect(reader.role(id), id).toBe(getPageRole(app.db, user, id));
        expect(reader.role(id, { includeTrashed: true }), id).toBe(getPageRole(app.db, user, id, { includeTrashed: true }));
        if (isTrashed(chain)) continue;
        expect(reader.roles(chain).slice(0, 12), id).toEqual(chain.slice(0, 12).map((above) => roleFromChain(app.db, user, getChain(app.db, above.id))));
      }
    }
    expect(circles).toBeGreaterThan(30);
  });
});
