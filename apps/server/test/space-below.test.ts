import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import yauzl from "yauzl";
import { eq, inArray } from "drizzle-orm";
import type { DatabaseData, TemplateFile } from "@whispmind/shared";
import { scopeSet } from "../src/ai-scope.js";
import { databasesOn, readDatabaseRows, readRowCells } from "../src/ai-databases.js";
import { changeTargets } from "../src/ai-changes.js";
import { currentChange } from "../src/ai-proposals.js";
import { attachments, automationNotices, automationRuns, automations, commentThreads, comments, databaseProperties, pages, recurrences, serverTemplates, syncChanges, syncLinks, users, workspaces } from "../src/db/schema.js";
import { fileStore } from "../src/files.js";
import { calendarEvents } from "../src/ical.js";
import { idsBelow, listDescendants } from "../src/pages.js";
import { changesSince } from "../src/sync.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// Up to 6.1.0, a sync push could leave a page or a row of one space below a page, or in a database, of another. What is below a page
// are pages of its own space, for everybody: also for somebody who may open both. Robin owns "Office"; "Team" is a space of the
// administrator, with pages and rows that name pages of the office as their parent.
let app: FastifyInstance;
let admin: Client;
let robin: Client;
let robinId: string;
let office: string;
let team: string;
/** In the office: a page with a file, a subpage, and a database with the columns "Amount" and "Due" and one row. */
let plans: string;
let sub: string;
let tasks: string;
let amount: string;
let due: string;
let task: string;
/** In the team: a page with a file below the subpage, one below that, and a row and a row template in the database of the office. */
let theirs: string;
let deeper: string;
let theirRow: string;
let theirTemplate: string;

/** What is only in the team: a text that has any of it holds something of the other space. */
const OF_THE_TEAM = /Theirs|Deeper|Their row|Their template|Persimmon|1234\.5|2027-02-02/;

type Row = typeof pages.$inferSelect;
const stored = (id: string) => app.db.select().from(pages).where(eq(pages.id, id)).get();
const inSpace = (space: string): Row[] => app.db.select().from(pages).where(eq(pages.workspaceId, space)).all();
/** The pages of a space as they are stored, but for what the search's own indexer writes. */
const everythingIn = (space: string) => Object.fromEntries(inSpace(space).map((p) => [p.id, { ...p, cellsText: null }]));
const titles = (list: { title: string }[]) => list.map((p) => p.title).sort();
/** Writes a page below another one, whichever space that is in. */
const hang = (id: string, parentId: string | null) => app.db.update(pages).set({ parentId }).where(eq(pages.id, id)).run();
const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  expect(res.statusCode, res.body).toBe(200);
  return res;
};
const makeSpace = async (c: Client, name: string) => ok(await c.post("/api/workspaces", { name })).json().workspace.id as string;
const makeDatabase = async (c: Client, workspaceId: string, parentId: string | null, title: string) =>
  ok(await c.post("/api/databases", { workspaceId, parentId, title })).json().database.id as string;
const makeColumn = async (c: Client, database: string, name: string, type: string, config: object = {}) =>
  ok(await c.post(`/api/databases/${database}/properties`, { name, type, config })).json().property.id as string;
const makeRow = async (c: Client, database: string, title: string, values: object = {}) =>
  ok(await c.post(`/api/databases/${database}/rows`, { title, values })).json().row.id as string;
const write = async (c: Client, id: string, markdown: string) => ok(await c.put(`/api/pages/${id}/content`, { markdown }));
const attach = (pageId: string, filename: string) => app.db.insert(attachments).values({ id: randomUUID(), pageId, filename, mimeType: "text/plain", size: 1 }).run();
const setCells = (id: string, props: Record<string, unknown>) => app.db.update(pages).set({ props }).where(eq(pages.id, id)).run();
const database = async (c: Client, id = tasks) => ok(await c.get(`/api/databases/${id}`)).json().database as DatabaseData;
const query = async (c: Client, id: string, body: object) => ok(await c.post(`/api/databases/${id}/query`, body)).json();
type Graph = { nodes: { id: string; tags?: string[] }[]; links: { source: string; target: string; kind: string }[] };
/** The tags of these rows in the graph, and the pairs of pages that a link or a relation joins. */
const inGraph = async (c: Client, ...rows: string[]) => {
  const graph = ok(await c.get("/api/pages/graph?rows=1")).json() as Graph;
  return { tags: rows.map((id) => graph.nodes.find((n) => n.id === id)?.tags), joined: graph.links.filter((l) => l.kind === "link").map((l) => [l.source, l.target]) };
};
/** Gives the database of the office a column of tags and a relation to itself; its row and the one of the team have the tag and name each other. */
const tagAndRelate = async () => {
  const stage = await makeColumn(robin, tasks, "Stage", "select", { options: [{ id: "open", name: "Open", color: "blue" }] });
  const jobs = await makeColumn(robin, tasks, "Jobs", "relation", { databaseId: tasks });
  setCells(task, { [stage]: "open", [jobs]: [theirRow] });
  setCells(theirRow, { [stage]: "open", [jobs]: [task] });
  return `${stage}:open`;
};
/** The pages and tables in the export of the team: all it has, whether it hangs in the office or was let go of by it. */
const EXPORT_OF_THE_TEAM = ["Orders.csv", "Their row.md", "Their template.md", "Theirs.md", "Theirs/Deeper.md"];
const exportOf = async (c: Client, space: string) => unzip(ok(await c.get(`/api/workspaces/${space}/export`)).rawPayload);

/** The files of a zip, by name. */
function unzip(buf: Buffer): Promise<Record<string, string>> {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(buf, { lazyEntries: true }, (err, zip) => {
      if (err) return reject(err);
      const out: Record<string, string> = {};
      zip.on("entry", (entry: yauzl.Entry) =>
        zip.openReadStream(entry, (failed, stream) => {
          if (failed) return reject(failed);
          const chunks: Buffer[] = [];
          stream.on("data", (c: Buffer) => chunks.push(c));
          stream.on("end", () => {
            out[entry.fileName] = Buffer.concat(chunks).toString("utf8");
            zip.readEntry();
          });
        }),
      );
      zip.on("end", () => resolve(out));
      zip.readEntry();
    });
  });
}
const pagesIn = (files: Record<string, string>) =>
  Object.keys(files)
    .filter((name) => /\.(md|csv)$/.test(name))
    .sort();

beforeEach(async () => {
  app = await makeApp();
  admin = await setupAdmin(app);
  robin = await inviteUser(app, admin, { name: "Robin", email: "robin@example.com", password: "robin-password", locale: "en" });
  robinId = await robin.id();
  [office, team] = [await makeSpace(robin, "Office"), await makeSpace(admin, "Team")];
  plans = await robin.createPage(office, "Plans");
  await write(robin, plans, "What to do this year");
  attach(plans, "plan.txt");
  sub = await robin.createPage(office, "Subpage", plans);
  tasks = await makeDatabase(robin, office, plans, "Tasks");
  amount = await makeColumn(robin, tasks, "Amount", "number");
  due = await makeColumn(robin, tasks, "Due", "date");
  task = await makeRow(robin, tasks, "Paint the fence", { [amount]: 10, [due]: { start: "2027-01-10" } });

  theirs = await admin.createPage(team, "Theirs");
  await write(admin, theirs, "Persimmon harvest");
  attach(theirs, "Theirs.txt");
  deeper = await admin.createPage(team, "Deeper", theirs);
  const own = await makeDatabase(admin, team, null, "Orders");
  theirRow = await makeRow(admin, own, "Their row");
  await write(admin, theirRow, "Persimmon jam");
  theirTemplate = ok(await admin.post(`/api/databases/${own}/templates`)).json().template.id;
  app.db.update(pages).set({ title: "Their template" }).where(eq(pages.id, theirTemplate)).run();
  // As a sync push could leave them.
  hang(theirs, sub);
  for (const id of [theirRow, theirTemplate]) hang(id, tasks);
  setCells(theirRow, { [amount]: 1234.5, [due]: { start: "2027-02-02" } });
});

describe.each([
  { who: "somebody who has no role in the other space", role: null },
  { who: "an editor of both spaces", role: "editor" },
])("for $who", ({ role }) => {
  beforeEach(async () => {
    if (role) ok(await admin.put(`/api/workspaces/${team}/members`, { userId: robinId, role }));
  });

  describe("a page of another space below a page", () => {
    /** The pages that `make` adds to the office; it writes nothing in the team. */
    const added = async (make: () => Promise<unknown>) => {
      const before = everythingIn(team);
      const known = new Set(Object.keys(everythingIn(office)));
      await make();
      expect(everythingIn(team)).toEqual(before);
      return inSpace(office).filter((p) => !known.has(p.id));
    };
    /** Nothing of the team is in these pages, nor among their files. */
    const onlyOurs = (made: Row[], ...expected: string[]) => {
      expect(titles(made)).toEqual(expected.sort());
      expect(JSON.stringify(made.map((p) => ({ ...p, contentState: null })))).not.toMatch(OF_THE_TEAM);
      const files = app.db.select().from(attachments).where(inArray(attachments.pageId, made.map((p) => p.id))).all();
      expect(files.map((f) => f.filename)).not.toContain("Theirs.txt");
    };

    it("isn't below it", () => {
      // With `live`, as a plugin is given the pages under one.
      for (const opts of [{}, { live: true }]) {
        expect(idsBelow(app.db, plans, opts).sort()).toEqual([sub, tasks, task].sort());
        expect(idsBelow(app.db, sub, opts)).toEqual([]);
      }
      expect(titles(listDescendants(app.db, plans, { includeTrashed: true }))).toEqual(["Paint the fence", "Subpage", "Tasks"]);
      // Its own subpages are below it as ever.
      expect(idsBelow(app.db, theirs)).toEqual([deeper]);
    });

    it("isn't copied when the page is duplicated", async () => {
      onlyOurs(await added(async () => ok(await robin.post(`/api/pages/${plans}/duplicate`))), "Plans (copy)", "Subpage", "Tasks", "Paint the fence");
    });

    it("isn't copied when the row it hangs below is duplicated", async () => {
      hang(theirs, task);
      onlyOurs(await added(async () => ok(await robin.post(`/api/databases/${tasks}/rows/${task}/duplicate`))), "Paint the fence");
    });

    it("isn't copied from a template, whichever way that is used", async () => {
      ok(await robin.patch(`/api/pages/${plans}`, { template: true }));
      const empty = await robin.createPage(office, "Empty");
      onlyOurs(await added(async () => ok(await robin.post(`/api/pages/${empty}/apply-template`, { templateId: plans }))), "Subpage", "Tasks", "Paint the fence");
      onlyOurs(await added(async () => ok(await robin.post("/api/gallery/use", { id: plans, workspaceId: office }))), "Plans", "Subpage", "Tasks", "Paint the fence");
    });

    it("isn't in a template file, nor in a template published for the whole server", async () => {
      ok(await robin.patch(`/api/pages/${plans}`, { template: true }));
      const file = ok(await robin.get(`/api/gallery/${plans}/file`)).json() as TemplateFile;
      expect(titles(file.pages)).toEqual(["Paint the fence", "Plans", "Subpage", "Tasks"]);
      app.db.update(users).set({ role: "admin" }).where(eq(users.id, robinId)).run();
      ok(await robin.post("/api/admin/gallery/publish", { pageId: plans }));
      const { data, contents } = app.db.select().from(serverTemplates).get()!;
      expect(titles((data as TemplateFile).pages)).toEqual(["Paint the fence", "Plans", "Subpage", "Tasks"]);
      expect(JSON.stringify([data, contents])).not.toMatch(OF_THE_TEAM);
    });

    it("isn't in the export of the page, nor of its space", async () => {
      const one = await unzip(ok(await robin.get(`/api/pages/${plans}/export`)).rawPayload);
      const all = await unzip(ok(await robin.get(`/api/workspaces/${office}/export`)).rawPayload);
      for (const files of [one, all]) {
        expect(pagesIn(files)).toEqual(["Plans.md", "Plans/Subpage.md", "Plans/Tasks.csv", "Plans/Tasks/Paint the fence.md"]);
        expect(JSON.stringify(files)).not.toMatch(OF_THE_TEAM);
      }
    });

    it("isn't named by a public link of the page", async () => {
      const { token } = ok(await robin.put(`/api/pages/${plans}/public-link`, { includeSubpages: true })).json().link as { token: string };
      const visitor = new Client(app);
      expect(titles(ok(await visitor.get(`/api/public/${token}`)).json().pages)).toEqual(["Subpage", "Tasks"]);
      const shown = ok(await visitor.get(`/api/public/${token}/databases/${tasks}`));
      expect(titles(shown.json().database.rows)).toEqual(["Paint the fence"]);
      expect(shown.body).not.toMatch(OF_THE_TEAM);
    });

    it("isn't read by an AI step that was given the page with its subpages, nor counted", () => {
      const scope = scopeSet(app.db, robinId, { pages: [{ id: plans, subpages: true }], databases: [{ id: tasks }] });
      expect({ pages: scope.pages, databases: scope.databases, skipped: scope.skipped, leftOut: scope.leftOut }).toEqual({
        pages: [plans, sub],
        databases: [tasks],
        skipped: 0,
        leftOut: 0,
      });
    });

    it("isn't joined to it in the graph, nor named to somebody who can't open it for what a synced block left in it links to", async () => {
      const block = randomUUID();
      const link = { type: "doc", content: [{ type: "paragraph", content: [{ type: "pageLink", attrs: { pageId: task, title: "" } }] }] };
      app.db.insert(pages).values({ id: block, workspaceId: office, parentId: theirs, kind: "block", contentJson: link }).run();
      const graph = ok(await robin.get("/api/pages/graph?rows=1")).json() as { links: { source: string; target: string; kind: string }[] };
      const joined = graph.links.filter((l) => l.kind === "child").map((l) => [l.source, l.target].join());
      expect(joined).toEqual(expect.arrayContaining([[plans, sub].join(), [tasks, task].join()]));
      for (const pair of [[sub, theirs], [tasks, theirRow]]) expect(joined).not.toContain(pair.join());
      expect(titles(ok(await robin.get(`/api/pages/${task}/backlinks`)).json().pages)).toEqual(role ? ["Theirs"] : []);
    });

    it("leaves the comments of its synced block out of the page's", async () => {
      const block = randomUUID();
      app.db.insert(pages).values({ id: block, workspaceId: team, parentId: sub, kind: "block" }).run();
      app.db.insert(commentThreads).values({ id: "thread", pageId: block, quote: "Persimmon" }).run();
      app.db.insert(comments).values({ id: "comment", threadId: "thread", authorId: await admin.id(), body: "Theirs" }).run();
      expect(ok(await robin.get(`/api/pages/${sub}/comments`)).json().threads).toEqual([]);
    });

    it("isn't a note of somebody's inbox or journal", async () => {
      const inbox = ok(await robin.get("/api/inbox")).json().pageId as string;
      ok(await robin.post("/api/inbox", { text: "Buy nails" }));
      hang(theirs, inbox);
      expect(titles(ok(await robin.get("/api/inbox")).json().items)).toEqual(["Buy nails"]);
      const journal = ok(await robin.get("/api/journal?from=2027-01-01&to=2027-01-31")).json().pageId as string;
      app.db.update(pages).set({ parentId: journal, journalDate: "2027-01-05" }).where(eq(pages.id, deeper)).run();
      const days = ok(await robin.get("/api/journal?from=2027-01-01&to=2027-01-31")).json();
      expect([days.days, days.before, days.after]).toEqual([[], null, null]);
      const opened = ok(await robin.post("/api/journal/day", { date: "2027-01-05" })).json();
      expect([opened.created, stored(opened.page.id)!.workspaceId]).toEqual([true, await robin.personalWorkspace()]);
    });
  });

  describe("a row of another space in a database", () => {
    it("isn't in its table, nor are the row templates of that space", async () => {
      const shown = await database(robin);
      expect([titles(shown.rows), shown.templates]).toEqual([["Paint the fence"], []]);
      expect(JSON.stringify(shown)).not.toMatch(OF_THE_TEAM);
      app.db.update(pages).set({ defaultTemplateId: theirTemplate }).where(eq(pages.id, tasks)).run();
      expect((await robin.post(`/api/databases/${tasks}/rows`, { templateId: theirTemplate, values: {} })).statusCode).toBe(404);
      const plain = await makeRow(robin, tasks, "Mow the lawn");
      expect(stored(plain)).toMatchObject({ workspaceId: office, contentText: null });
    });

    it("isn't found by the rows' query, nor counted or added up by it", async () => {
      const found = await query(robin, tasks, {});
      expect([titles(found.rows), found.total]).toEqual([["Paint the fence"], 1]);
      expect(await query(robin, tasks, { calc: { fn: "count_all" } })).toMatchObject({ calc: { value: 1 } });
      expect(await query(robin, tasks, { calc: { propertyId: amount, fn: "sum" } })).toMatchObject({ calc: { value: 10 } });
    });

    it("isn't reached by a relation, a rollup or a formula", async () => {
      const budget = await makeDatabase(robin, office, null, "Budget");
      const relation = await makeColumn(robin, budget, "Jobs", "relation", { databaseId: tasks });
      const rollup = (name: string, targetPropertyId: string, rollupFunction: string) =>
        makeColumn(robin, budget, name, "rollup", { relationPropertyId: relation, targetPropertyId, rollupFunction });
      const title = (await database(robin)).properties.find((p) => p.type === "title")!.id;
      const [sum, number, names] = [await rollup("Total", amount, "sum"), await rollup("Number", title, "count_all"), await rollup("Names", title, "show_original")];
      const twice = await makeColumn(robin, budget, "Twice", "formula", { expression: 'prop("Total") * 2' });
      const line = await makeRow(robin, budget, "2027");
      setCells(line, { [relation]: [task, theirRow] });
      const shown = await database(robin, budget);
      expect(shown.rows[0]!.values).toMatchObject({
        [relation]: [task],
        [sum]: { value: 10 },
        [number]: { value: 1 },
        [names]: { values: ["Paint the fence"] },
        [twice]: { value: 20 },
      });
      expect(Object.keys(shown.related)).toEqual([task]);
      // Nor can it be linked to: neither by its id nor by its title, from a file.
      const refused = await robin.patch(`/api/databases/${budget}/rows/${line}`, { values: { [relation]: [theirRow] } });
      expect([refused.statusCode, refused.json().error]).toEqual([400, "unknown_row"]);
      ok(await robin.post(`/api/databases/${budget}/import`, { csv: 'Name,Jobs\n2028,"Their row, Paint the fence"\n' }));
      const added = inSpace(office).find((p) => p.parentId === budget && p.title === "2028")!;
      expect(added.props![relation]).toEqual([task]);
      // Nor by a file with the other database: for somebody who can open the row, that still names it.
      const file = randomUUID();
      const bundle = ok(await robin.get(`/api/databases/${budget}/export?format=whispmind`)).rawPayload;
      await fileStore(app.config.dataDir).putBuffer(file, bundle, "application/zip");
      app.db.insert(attachments).values({ id: file, pageId: plans, filename: "budget.zip", mimeType: "application/zip", size: bundle.length }).run();
      const { report } = ok(await robin.post("/api/databases/import", { attachmentId: file, workspaceId: office })).json();
      expect(report.relations).toMatchObject({ outside: 2, missing: role ? 1 : 0 });
    });

    it("has no tag of the database in the graph, nor is it joined to its rows by a relation", async () => {
      const tag = await tagAndRelate();
      // As it was left there, and once the database has let go of it, when its cells are stored still.
      for (const parent of [tasks, null]) {
        hang(theirRow, parent);
        expect(await inGraph(robin, task, theirRow)).toEqual({ tags: [[tag], undefined], joined: [] });
      }
    });

    it("isn't in an export of the database", async () => {
      for (const address of ["export", "export?format=json"]) {
        const res = ok(await robin.get(`/api/databases/${tasks}/${address}`));
        expect(res.body, address).toContain("Paint the fence");
        expect(res.body, address).not.toMatch(OF_THE_TEAM);
      }
      const { url } = ok(await robin.post(`/api/databases/${tasks}/export-urls`)).json() as { url: string };
      const files = await unzip(ok(await new Client(app).get(new URL(url).pathname)).rawPayload);
      expect(JSON.stringify(files)).toContain("Paint the fence");
      expect(JSON.stringify(files)).not.toMatch(OF_THE_TEAM);
    });

    it("isn't found by a search in the database", async () => {
      const search = async (q: string) => titles(ok(await robin.get(`/api/search?databaseId=${tasks}&q=${q}`)).json().results);
      expect([await search(""), await search("row"), await search("fence")]).toEqual([["Paint the fence"], [], ["Paint the fence"]]);
      const file = randomUUID();
      app.db.insert(attachments).values({ id: file, pageId: theirRow, filename: "Persimmon.txt", mimeType: "text/plain", size: 1 }).run();
      expect(await search("Persimmon")).toEqual([]);
    });

    it("isn't in a calendar of the database", () => {
      const calendar = { type: "doc", content: [{ type: "calendarBlock", attrs: { id: "calendar", sources: [{ databaseId: tasks, propertyId: due, color: "green" }] } }] };
      app.db.update(pages).set({ contentJson: calendar }).where(eq(pages.id, sub)).run();
      expect(titles(calendarEvents(app.db, robinId, sub, "calendar", "http://localhost")!.events)).toEqual(["Paint the fence"]);
    });

    it("isn't read by an AI with the database, nor does it lead there", async () => {
      const text = readDatabaseRows(app.db, robinId, tasks)!.text;
      expect(text).toContain("Paint the fence");
      expect(text).not.toMatch(OF_THE_TEAM);
      expect(databasesOn(app.db, robinId, [task])).toEqual([tasks]);
      expect(databasesOn(app.db, robinId, [theirRow])).toEqual([]);
      expect(readRowCells(app.db, robinId, task)).toContain("Amount: 10");
      expect(readRowCells(app.db, robinId, theirRow)).toBeNull();
      const targets = changeTargets(app.db, {
        userId: robinId,
        guest: false,
        locale: "en",
        request: "",
        current: null,
        pageIds: [theirRow, task],
        tools: ["update_database_row"],
        templates: false,
      });
      expect(targets.map((target) => target.id)).toEqual([task, tasks]);
      const change = { tool: "update_database_row", arguments: { databaseId: tasks, rowId: theirRow, values: { [amount]: 7 } } };
      expect(currentChange(app, robinId, { sources: [], web: false }, change)).toMatchObject({ change: null, changes: [], problem: expect.any(String) });
    });

    it("can't be read, written, copied, moved or removed as one of its rows", async () => {
      const before = everythingIn(team);
      const row = `/api/databases/${tasks}/rows/${theirRow}`;
      const refused = [
        await robin.get(row),
        await robin.patch(row, { values: { [amount]: 1 } }),
        await robin.post(`${row}/duplicate`),
        await robin.post(`${row}/move`, { after: null }),
        await robin.post(`/api/databases/${tasks}/rows/delete`, { ids: [task, theirRow] }),
      ];
      expect(refused.map((res) => res.statusCode)).toEqual([404, 404, 404, 404, 404]);
      expect(everythingIn(team)).toEqual(before);
      expect(stored(task)!.deletedAt).toBeNull();
      const image = randomUUID();
      app.db.insert(attachments).values({ id: image, pageId: theirRow, filename: "cover.png", mimeType: "image/png", size: 1 }).run();
      const covers = ok(await robin.post(`/api/databases/${tasks}/cover-imports`, { items: [{ rowId: theirRow, attachmentId: image, operationKey: "cover" }] }));
      expect(covers.json().results).toMatchObject([{ rowId: theirRow, status: "rejected", code: "not_found" }]);
      expect(stored(theirRow)!.cover).toBeNull();
      const view = (await database(robin)).views[0]!.id;
      ok(await robin.patch(`/api/databases/${tasks}/views/${view}`, { type: "list", configPatch: { bodyPreview: "full" } }));
      const bodies = ok(await robin.get(`/api/databases/${tasks}/views/${view}/bodies?rows=${task},${theirRow}`)).json();
      expect([bodies.rows[task], bodies.rows[theirRow]]).toEqual([expect.any(Object), null]);
    });

    it("doesn't press a button column of the database", async () => {
      const button = await makeColumn(robin, tasks, "Go", "button", { button: { label: "Go", steps: [{ type: "open", url: "https://example.com/" }] } });
      const press = (rowId: string) => robin.post("/api/buttons/run", { source: { kind: "column", databaseId: tasks, propertyId: button, rowId }, now: "2027-01-10T09:00" });
      expect([(await press(task)).statusCode, (await press(theirRow)).statusCode]).toEqual([200, 404]);
    });

    it("sets off no automation of the database", async () => {
      app.db.update(pages).set({ createdAt: new Date("2027-01-01T00:00:00Z") }).where(eq(pages.id, tasks)).run();
      const automation = async (trigger: object) =>
        ok(await robin.post(`/api/databases/${tasks}/automations`, { name: "Tell", enabled: true, trigger, steps: [{ type: "notify", to: [{ kind: "runner" }], title: "{{row.title}}" }] })).json()
          .automation.id as string;
      const dated = await automation({ type: "date_reached", propertyId: due });
      for (const at of ["2027-01-10T23:59:00Z", "2027-02-02T23:59:00Z"]) await app.automations.tick(new Date(at));
      await app.automations.idle();
      const runs = (id: string) => app.db.select().from(automationRuns).where(eq(automationRuns.automationId, id)).all();
      expect(runs(dated).map((run) => run.rowId)).toEqual([task]);
      // Nor is one tried on it, though it changed last.
      app.db.update(pages).set({ updatedAt: new Date("2028-01-01T00:00:00Z") }).where(eq(pages.id, theirRow)).run();
      const added = await automation({ type: "row_added" });
      const tried = await app.automations.tryOut(app.db.select().from(automations).where(eq(automations.id, added)).get()!, undefined);
      expect(runs(added).map((run) => [run.id, run.rowId])).toEqual([[tried!.id, task]]);
      // Nor is one that failed for it, before, done again.
      const removed = await automation({ type: "row_removed" });
      app.db.insert(automationRuns).values({ id: "earlier", automationId: removed, rowId: theirRow, status: "error", error: "failed" }).run();
      const again = await robin.post(`/api/automations/${removed}/run`, { runId: "earlier" });
      expect([again.statusCode, again.json().error]).toEqual([400, "row_gone"]);
      await app.automations.idle();
      expect(JSON.stringify(app.db.select().from(automationNotices).all())).not.toMatch(OF_THE_TEAM);
    });

    it("doesn't keep a value from a row of the database, nor is it written to with the others", async () => {
      ok(await robin.put(`/api/databases/${tasks}/unique-constraints`, { constraints: [{ propertyIds: [amount] }] }));
      const before = everythingIn(team);
      const mow = await makeRow(robin, tasks, "Mow the lawn", { [amount]: 1234.5 });
      ok(await robin.post(`/api/databases/${tasks}/rows/${mow}/move`, { after: null }));
      // Numbers for the rows, a column's new type, and links written on both sides.
      const number = await makeColumn(robin, tasks, "Number", "unique_id");
      expect((await database(robin)).rows.map((row) => row.values[number]).sort()).toEqual([1, 2]);
      const jobs = await makeColumn(robin, tasks, "Jobs", "relation", { databaseId: tasks });
      const twin = randomUUID();
      app.db.insert(databaseProperties).values({ id: twin, databaseId: tasks, name: "Back", type: "relation", config: { databaseId: tasks, twinPropertyId: jobs }, position: 9 }).run();
      app.db.update(databaseProperties).set({ config: { databaseId: tasks, twinPropertyId: twin } }).where(eq(databaseProperties.id, jobs)).run();
      setCells(task, { ...stored(task)!.props, [jobs]: [mow, theirRow] });
      ok(await robin.patch(`/api/databases/${tasks}/rows/${task}`, { values: { [jobs]: [] } }));
      ok(await robin.put(`/api/databases/${tasks}/structure`, { dependencies: true }));
      const blocks = (await database(robin)).properties.find((p) => p.config.role === "blocks")!;
      ok(await robin.patch(`/api/databases/${tasks}/properties/${blocks.id}`, { config: { ...blocks.config, shiftDependents: true } }));
      setCells(task, { ...stored(task)!.props, [blocks.id]: [theirRow] });
      ok(await robin.patch(`/api/databases/${tasks}/rows/${task}`, { values: { [due]: { start: "2027-01-12" } } }));
      expect(everythingIn(team)).toEqual(before);
    });

    it("isn't sent to the computers of that space, as ever", () => {
      const sent = changesSince(app.db, office, 0, null, 1000).changes.map((c) => c.id);
      expect(sent).toContain(task);
      for (const id of [theirs, deeper, theirRow, theirTemplate]) expect(sent).not.toContain(id);
    });
  });
});

describe("what hangs in another space", () => {
  it("is in the export of its own space, at the top", async () => {
    const files = await exportOf(admin, team);
    expect(pagesIn(files)).toEqual(EXPORT_OF_THE_TEAM);
    expect(files["Theirs.md"]).toContain("Persimmon harvest");
    expect(files["Their row.md"]).toContain("Persimmon jam");
    expect(JSON.stringify(files)).not.toMatch(/Amount|Paint the fence|Plans/);
  });

  it("is in that export too once the page it hung below is in the trash", async () => {
    ok(await robin.delete(`/api/pages/${plans}`));
    expect([theirs, theirRow, theirTemplate].map((id) => stored(id)!.parentId)).toEqual([null, null, null]);
    expect(pagesIn(await exportOf(admin, team))).toEqual(EXPORT_OF_THE_TEAM);
    // A row that is itself in the trash isn't.
    ok(await admin.delete(`/api/pages/${theirRow}`));
    expect(pagesIn(await exportOf(admin, team))).toEqual(EXPORT_OF_THE_TEAM.filter((name) => name !== "Their row.md"));
  });

  it("is shown to its own people without a page above it, and without the columns of the other space", async () => {
    expect(ok(await admin.get(`/api/pages/${theirs}`)).json().page).toMatchObject({ parentId: null, breadcrumb: [] });
    expect(ok(await admin.get(`/api/pages/${deeper}`)).json().page).toMatchObject({ parentId: theirs });
    expect(ok(await admin.get(`/api/pages/${theirRow}`)).json().page).toMatchObject({ kind: "row", parentId: null });
    expect((await admin.get(`/api/databases/${tasks}/rows/${theirRow}`)).statusCode).toBe(404);
    const { token } = ok(await admin.put(`/api/pages/${theirRow}/public-link`, { includeSubpages: false })).json().link as { token: string };
    const published = ok(await new Client(app).get(`/api/public/${token}/pages/${theirRow}`));
    expect([published.json().page.title, published.json().page.row]).toEqual(["Their row", null]);
    expect(published.body).not.toMatch(/Amount|Due/);
  });

  it("is duplicated in its own space, at the top", async () => {
    const before = everythingIn(office);
    const { page } = ok(await admin.post(`/api/pages/${theirs}/duplicate`)).json();
    expect(page).toMatchObject({ workspaceId: team, parentId: null });
    expect(titles(listDescendants(app.db, page.id))).toEqual(["Deeper"]);
    expect(everythingIn(office)).toEqual(before);
  });

  it("is no row of the database either once that is moved into its space", async () => {
    ok(await admin.put(`/api/workspaces/${team}/members`, { userId: robinId, role: "editor" }));
    const seen = ok(await robin.get(`/api/databases/${tasks}`));
    ok(await robin.post(`/api/pages/${plans}/move`, { workspaceId: team, parentId: null }));
    const now = await robin.request("GET", `/api/databases/${tasks}`, undefined, { "if-none-match": seen.headers.etag as string });
    expect(titles(ok(now).json().database.rows)).toEqual(["Paint the fence"]);
    // Its cells are stored as they were.
    expect(stored(theirRow)).toMatchObject({ workspaceId: team, parentId: null, props: { [amount]: 1234.5, [due]: { start: "2027-02-02" } } });
  });

  it("keeps a number of the database to itself, as that isn't given to another row while it is left there", async () => {
    ok(await admin.put(`/api/workspaces/${team}/members`, { userId: robinId, role: "editor" }));
    const number = await makeColumn(robin, tasks, "Number", "unique_id");
    setCells(theirRow, { [number]: 2 });
    const before = everythingIn(team);
    const mow = await makeRow(robin, tasks, "Mow the lawn");
    expect(everythingIn(team)).toEqual(before);
    ok(await robin.post(`/api/pages/${plans}/move`, { workspaceId: team, parentId: null }));
    const numbers = Object.fromEntries((await database(robin)).rows.map((row) => [row.id, row.values[number]]));
    expect(numbers).toEqual({ [task]: 1, [mow]: 3 });
    expect(stored(theirRow)!.props![number]).toBe(2);
  });

  it("can't be set to repeat when it is a row template, as no row could be made from it; what was set before can be removed", async () => {
    const rule = { frequency: "daily", interval: 1, weekdays: [], monthDay: 1, time: "08:00", timeZone: "UTC", startDate: "2027-01-01", parentId: null, dateProperty: null, enabled: true };
    const address = `/api/pages/${theirTemplate}/recurrence`;
    for (const parent of [tasks, null]) {
      hang(theirTemplate, parent);
      for (const dateProperty of [null, due]) {
        const refused = await admin.put(address, { ...rule, dateProperty });
        expect([refused.statusCode, refused.json().error]).toEqual([400, "not_a_template"]);
      }
      expect(app.db.select().from(recurrences).all()).toEqual([]);
    }
    app.db.insert(recurrences).values({ templateId: theirTemplate, rule, createdBy: await admin.id() }).run();
    ok(await admin.delete(address));
    expect(app.db.select().from(recurrences).all()).toEqual([]);
  });

  // As before: the words of a row's cells, with the names of their columns, are kept with the row for the search, and so its own people
  // still find it by them.
  it("is still found by its cells, by the people of its own space", async () => {
    const found = ok(await admin.get("/api/search?q=1234.5")).json().results as { id: string; snippet: string }[];
    expect(found.map((r) => r.id)).toEqual([theirRow]);
    expect(found[0]!.snippet).toContain("Amount");
  });
});

// The desktop app's own Whispmind: what was added to a database while the server moved it to another space stays a row of the old one.
describe("on a computer that keeps the spaces in sync with a server", () => {
  beforeEach(async () => {
    ok(await admin.put(`/api/workspaces/${team}/members`, { userId: robinId, role: "editor" }));
    const link = { serverUrl: "https://notes.example.com", clientId: "client", accessToken: "-", refreshToken: "-", accessExpiresAt: new Date(), peerId: "computer-0001" };
    for (const workspaceId of [office, team]) app.db.insert(syncLinks).values({ ...link, workspaceId }).run();
  });

  it("a row of another space stays in its database, and can be written and copied there", async () => {
    expect(titles((await database(robin)).rows)).toEqual(["Paint the fence", "Their row"]);
    expect(ok(await robin.get(`/api/pages/${theirRow}`)).json().page.parentId).toBe(tasks);
    const row = `/api/databases/${tasks}/rows/${theirRow}`;
    ok(await robin.patch(row, { values: { [amount]: 7 } }));
    const copy = ok(await robin.post(`${row}/duplicate`)).json().row.id as string;
    expect(stored(copy)).toMatchObject({ workspaceId: office, parentId: tasks, props: { [amount]: 7 } });
  });

  it("such a row has the tags and relations of its database in the graph", async () => {
    const tag = await tagAndRelate();
    expect(await inGraph(robin, task, theirRow)).toEqual({ tags: [[tag], [tag]], joined: [expect.arrayContaining([task, theirRow])] });
  });

  it("a synced block of another space stays in its page, with its comments, and comes along with a copy", async () => {
    const block = randomUUID();
    app.db.insert(pages).values({ id: block, workspaceId: team, parentId: sub, kind: "block", contentText: "Persimmon" }).run();
    app.db.update(pages).set({ contentJson: { type: "doc", content: [{ type: "syncedBlock", attrs: { sourceId: block } }] } }).where(eq(pages.id, sub)).run();
    ok(await robin.post(`/api/pages/${block}/comments`, { body: "Looks good" }));
    const { threads } = ok(await robin.get(`/api/pages/${sub}/comments`)).json() as { threads: { pageId: string }[] };
    expect(threads.map((thread) => thread.pageId)).toEqual([block]);
    // Its address leads to the page.
    expect(ok(await robin.get(`/api/pages/${block}`)).json().page).toMatchObject({ kind: "block", parentId: sub });
    const { page } = ok(await robin.post(`/api/pages/${sub}/duplicate`)).json();
    const copied = inSpace(office).find((p) => p.parentId === page.id)!;
    expect(copied).toMatchObject({ kind: "block" });
    expect(JSON.stringify(stored(page.id)!.contentJson)).toContain(copied.id);
  });

  it("comes along with a copy and an export of the database, but a page doesn't", async () => {
    hang(deeper, theirRow);
    const { page } = ok(await robin.post(`/api/pages/${plans}/duplicate`)).json();
    const made = listDescendants(app.db, page.id);
    expect(titles(made)).toEqual(["Deeper", "Paint the fence", "Subpage", "Tasks", "Their row", "Their template"]);
    expect(new Set(made.map((p) => p.workspaceId))).toEqual(new Set([office]));
    const file = ok(await robin.get(`/api/gallery/${plans}/file`)).json() as TemplateFile;
    expect(titles(file.pages)).toEqual(["Deeper", "Paint the fence", "Plans", "Subpage", "Tasks", "Their row", "Their template"]);
    const files = pagesIn(await unzip(ok(await robin.get(`/api/workspaces/${office}/export`)).rawPayload));
    expect(files).toContain("Plans/Tasks/Their row/Deeper.md");
    expect(files.filter((name) => name.includes("Theirs"))).toEqual([]);
    // Each is in one export only.
    expect(pagesIn(await exportOf(robin, team))).toEqual(["Orders.csv", "Theirs.md"]);
  });

  it("isn't deleted for good with the database", async () => {
    // In the trash as an earlier version put it there.
    app.db.update(pages).set({ deletedAt: new Date() }).where(eq(pages.id, tasks)).run();
    ok(await robin.delete(`/api/pages/${tasks}/permanent`));
    expect([stored(tasks), stored(task)]).toEqual([undefined, undefined]);
    expect(stored(theirRow)).toMatchObject({ workspaceId: team, parentId: null, deletedAt: null });
  });
});

describe("a space that is deleted", () => {
  let since: number;
  beforeEach(() => {
    since = app.db.select().from(syncChanges).where(eq(syncChanges.workspaceId, team)).all().at(-1)!.seq;
  });
  /** The pages of the team are all there and in its export, those that hung in the office at the top, and every computer of the team is told so. */
  const letGo = async () => {
    expect(inSpace(office)).toEqual([]);
    expect([theirs, deeper, theirRow, theirTemplate].map((id) => stored(id)?.parentId)).toEqual([null, theirs, null, null]);
    const told = changesSince(app.db, team, since, "computer-0001").changes;
    expect(told.map((c) => c.id).sort()).toEqual([theirs, theirRow, theirTemplate].sort());
    for (const c of told) expect(c).toMatchObject({ entity: "page", data: { workspaceId: team, parentId: null } });
    for (const id of [theirs, deeper, theirRow]) ok(await admin.get(`/api/pages/${id}`));
    expect(pagesIn(await exportOf(admin, team))).toEqual(EXPORT_OF_THE_TEAM);
  };

  it("lets go of the pages of other spaces below its pages", async () => {
    // More pages than go in one batch.
    for (let i = 0; i < 25; i++) app.db.insert(pages).values({ id: `filler-${i}`, workspaceId: office, parentId: plans, title: "Filler" }).run();
    ok(await robin.delete(`/api/workspaces/${office}`));
    await letGo();
    expect(app.db.select().from(workspaces).where(eq(workspaces.id, office)).get()).toBeUndefined();
  });

  it("or only emptied, lets go of them too", async () => {
    expect(ok(await robin.delete(`/api/workspaces/${office}/content`)).json().deleted).toBe(4);
    await letGo();
  });

  it("with the account of its only member, lets go of them too", async () => {
    ok(await robin.request("DELETE", "/api/auth/me", { password: "robin-password" }));
    await letGo();
    expect(app.db.select().from(workspaces).where(eq(workspaces.id, office)).get()).toBeUndefined();
  });
});
