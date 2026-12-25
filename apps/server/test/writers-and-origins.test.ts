import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import type { AiProposalPreview, AiRunProposalView, DatabaseProperty } from "@whispmind/shared";
import { isOutside, noteOutside } from "../src/ai-outside.js";
import { placesOf } from "../src/ai-words.js";
import { readContent, type ProseMirrorNode } from "../src/collab.js";
import { aiRunProposals, aiRuns, carriedWords, pageMentions, pages, publicForms, reminders } from "../src/db/schema.js";
import { findTasks } from "../src/tasks.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/*
 * Two things are noted of a text: whose it is, for mentions, reminders and rights (writers.ts, public_forms.approved), and where it comes
 * from, for what the assistant may do at once or take back (ai-outside.ts, ai-made.ts). Here are the places where both count.
 */

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let [borisId, aliceId]: string[] = [];
let team: string;

const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  if (res.statusCode >= 300) throw new Error(`${res.statusCode} ${res.body}`);
  return res;
};

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  ok(await boris.patch("/api/auth/me", { locale: "en" }));
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password", locale: "en" });
  [borisId, aliceId] = [await boris.id(), await alice.id()];
  team = ok(await boris.post("/api/workspaces", { name: "Garden team" })).json().workspace.id;
  ok(await boris.put(`/api/workspaces/${team}/members`, { userId: aliceId, role: "editor" }));
  ok(await boris.put("/api/admin/settings", { aiRuns: true }));
});
afterEach(() => app.close());

type Base = { id: string; title: string };
async function database(title: string, space = team, parentId: string | null = null): Promise<Base> {
  const made = ok(await boris.post("/api/databases", { workspaceId: space, parentId, title })).json().database as { id: string; properties: DatabaseProperty[] };
  return { id: made.id, title: made.properties.find((p) => p.type === "title")!.id };
}
const newRow = async (base: Base, title: string, values: Record<string, unknown> = {}, who = boris) =>
  ok(await who.post(`/api/databases/${base.id}/rows`, { values: { [base.title]: title, ...values } })).json().row.id as string;
/** A relation from one database to another, two-way: its column, and the one on the other side. */
async function twoWay(from: Base, to: Base): Promise<{ here: string; there: string }> {
  const { property } = ok(await boris.post(`/api/databases/${from.id}/properties`, { name: "Links", type: "relation", config: { databaseId: to.id }, twoWay: true })).json() as { property: DatabaseProperty };
  return { here: property.id, there: property.config.twinPropertyId! };
}
const cell = (row: string, column: string) => (app.db.select({ props: pages.props }).from(pages).where(eq(pages.id, row)).get()?.props?.[column] as unknown) ?? null;
const inTrash = (id: string) => app.db.select({ at: pages.deletedAt }).from(pages).where(eq(pages.id, id)).get()?.at !== null;

type Change = { id: string; url: string; made: string };
/** A change that the assistant suggested to Boris and that he applied. */
async function applied(tool: string, args: Record<string, unknown>): Promise<Change> {
  const [runId, id] = [randomUUID(), randomUUID()];
  app.db
    .insert(aiRuns)
    .values({ id: runId, userId: borisId!, origin: "chat", originId: "chat", recipe: "answer", input: {}, status: "done", result: { text: "Done.", sources: [], notices: [], web: false } })
    .run();
  const targetId = (args.rowId ?? args.databaseId ?? args.pageId ?? args.spaceId) as string;
  app.db.insert(aiRunProposals).values({ id, runId, seq: 0, tool, targetId, arguments: args, summary: "A change" }).run();
  const url = `/api/ai/runs/${runId}/proposals/${id}`;
  const { revision } = ok(await boris.get(`${url}/preview`)).json() as AiProposalPreview;
  const { proposal } = ok(await boris.post(`${url}/apply`, { revision })).json() as { proposal: AiRunProposalView };
  expect(proposal).toMatchObject({ status: "applied", error: null });
  return { id, url, made: app.db.select().from(aiRunProposals).where(eq(aiRunProposals.id, id)).get()!.appliedRef! };
}
const asked = async (s: Change, way: "undo" | "redo") => (ok(await boris.post(`${s.url}/${way}`)).json() as { proposal: AiRunProposalView }).proposal;
/** The row that a change added, whether the change names it or its database. */
const rowOf = async (s: Change, base: Base) => (s.made === base.id ? (ok(await boris.post(`/api/databases/${base.id}/query`, {})).json().rows as { id: string }[])[0]!.id : s.made);

const words = (text: string): ProseMirrorNode => ({ type: "text", text });
const line = (...content: ProseMirrorNode[]): ProseMirrorNode => ({ type: "paragraph", content });
const mention = (id: string, userId: string, by: string): ProseMirrorNode => ({ type: "userMention", attrs: { id, userId, name: "Somebody", by } });
const date = (id: string, remindUser: string): ProseMirrorNode => ({ type: "dateMention", attrs: { id, date: "2099-01-05", reminder: 0, remindAt: "2099-01-05T08:00:00.000Z", remindUser } });
const fill = async (who: Client, id: string, ...content: ProseMirrorNode[]) => ok(await who.put(`/api/pages/${id}/content`, { content: { type: "doc", content } }));
const told = () => app.db.select().from(pageMentions).all().map((m) => [m.pageId, m.userId, m.actorId]);
/** Whose words a page holds for Boris: from outside, and those of others in these spaces. */
const wordsIn = (id: string) => {
  const { outside, others } = placesOf(app.db, borisId!).page(id);
  return { outside, others: [...others] };
};
const reminded = () => app.db.select().from(reminders).all().map((r) => [r.pageId, r.mentionId, r.userId]);

describe("where a button's public form lets strangers write", () => {
  const button = (base: Base) => ({
    label: "Send",
    form: { title: "Opinion", fields: [{ id: "f1", label: "Note", type: "text", required: true }] },
    steps: [{ type: "add_row", databaseId: base.id, values: { [base.title]: "{{form.Note}}" } }],
  });
  const block = (base: Base) => ({ type: "buttonBlock", attrs: { id: "btn-1", config: button(base) } });

  it("goes by the copy that runs, not by what the page holds, and by the page only as long as no copy is approved", async () => {
    const [opinions, bills] = [await database("Opinions"), await database("Bills")];
    const page = await boris.createPage(team, "Form");
    await fill(boris, page, block(opinions));
    const publish = async (more: object = {}) => ok(await boris.put("/api/buttons/public-link", { pageId: page, blockId: "btn-1", ...more })).json().link.token as string;
    const token = await publish();
    const open = () => [isOutside(app.db, opinions.id), isOutside(app.db, bills.id)];
    expect(open()).toEqual([true, false]);

    // Changed by somebody else, the form goes on as it was published.
    await fill(alice, page, block(bills));
    expect(open()).toEqual([true, false]);

    // From before there were copies, and closed until somebody publishes it.
    for (const approved of [null, false] as const) {
      app.db.update(publicForms).set({ approved }).where(eq(publicForms.token, token)).run();
      expect(open()).toEqual([false, true]);
    }

    await publish({ config: button(opinions) });
    expect(open()).toEqual([true, false]);
    ok(await new Client(app).post(`/api/forms/${token}`, { now: "2026-11-02T08:30", form: { f1: "A stranger's words" } }));
    // What came in stays a stranger's once the form writes elsewhere, or is gone.
    await publish({ config: button(bills) });
    expect(open()).toEqual([true, true]);
    ok(await boris.request("DELETE", "/api/buttons/public-link", { pageId: page, blockId: "btn-1" }));
    expect(open()).toEqual([true, false]);
  });

  it("notes what the copy that runs writes as a stranger's, and the words of members that it brings along as theirs", async () => {
    const own = await boris.personalWorkspace();
    const [inbox, visits, bills] = [await database("Inbox", own), await database("Visits", own), await database("Bills", own)];
    const page = await boris.createPage(team, "Form");
    const [asks] = button(inbox).steps;
    const config = { ...button(inbox), steps: [{ ...asks, content: "Sent from {{page.title}}" }, { type: "add_row", databaseId: visits.id, values: { [visits.title]: "One more" } }] };
    await fill(boris, page, { type: "buttonBlock", attrs: { id: "btn-1", config } });
    const { token } = ok(await boris.put("/api/buttons/public-link", { pageId: page, blockId: "btn-1" })).json().link;
    // Alice has the button write elsewhere: her steps don't run, and nothing is noted for them. The page's title is hers.
    await fill(alice, page, block(bills));
    ok(await alice.patch(`/api/pages/${page}`, { title: "Alice's words" }));
    ok(await new Client(app).post(`/api/forms/${token}`, { now: "2026-11-02T08:30", form: { f1: "A stranger's words" } }));
    // Also once the form is gone.
    ok(await boris.request("DELETE", "/api/buttons/public-link", { pageId: page, blockId: "btn-1" }));
    const rowsIn = (base: Base) => app.db.select({ id: pages.id, title: pages.title, text: pages.contentText }).from(pages).where(eq(pages.parentId, base.id)).all();
    const [asked, visit] = [rowsIn(inbox), rowsIn(visits)];
    expect([asked, visit, rowsIn(bills)]).toMatchObject([[{ title: "A stranger's words", text: "Sent from Alice's words" }], [{ title: "One more" }], []]);
    expect(wordsIn(asked[0]!.id)).toEqual({ outside: true, others: [team] });
    expect(wordsIn(visit[0]!.id)).toEqual({ outside: true, others: [] });
    expect(wordsIn(bills.id)).toEqual({ outside: false, others: [] });
  });
});

describe("work of others on what the assistant made", () => {
  it("keeps a page out of the trash also when the server wrote it for them: a to-do ticked in the list of tasks", async () => {
    const list = await applied("create_page", { spaceId: team, title: "Shopping", markdown: "- [ ] Milk\n- [ ] Bread" });
    const tick = async (who: Client, page: string, text: string) => {
      const task = findTasks(readContent(app.collab, app.db, page)).find((one) => one.text === text)!;
      ok(await who.post("/api/tasks/check", { pageId: page, key: task.blockId ? `b:${task.blockId}` : `i:${task.position}`, text, checked: true, today: "2026-12-25" }));
    };
    await tick(boris, list.made, "Milk");
    await asked(list, "undo");
    expect(inTrash(list.made)).toBe(true);
    await asked(list, "redo");
    expect(inTrash(list.made)).toBe(false);

    const second = await applied("create_page", { spaceId: team, title: "Errands", markdown: "- [ ] Letters" });
    await tick(alice, second.made, "Letters");
    const refused = await boris.post(`${second.url}/undo`);
    expect([refused.statusCode, refused.json().error, refused.json().details.stays[0].added]).toEqual([409, "proposal_stays", ["text"]]);
    expect(inTrash(second.made)).toBe(false);
  });

  it("counts a link made from the other side of a two-way relation, but not the person's own nor a routine's", async () => {
    const [tasks, projects] = [await database("Tasks"), await database("Projects")];
    const links = await twoWay(tasks, projects);
    const add = async (title: string) => {
      const s = await applied("add_database_row", { databaseId: tasks.id, rows: [{ values: { [tasks.title]: title } }] });
      const rows = ok(await boris.post(`/api/databases/${tasks.id}/query`, {})).json().rows as { id: string; title: string }[];
      return { ...s, row: rows.find((r) => r.title === title)!.id };
    };
    const own = await add("Own");
    await newRow(projects, "House", { [links.there]: [own.row] });
    expect(cell(own.row, links.here)).toHaveLength(1);
    expect(await asked(own, "undo")).toMatchObject({ undo: "undone", left: [] });
    expect(inTrash(own.row)).toBe(true);

    // Alice's routine links it: what a routine does is nobody's work.
    const byRoutine = await add("Routine");
    ok(await alice.post(`/api/databases/${projects.id}/automations`, { name: "Link", trigger: { type: "row_added" }, steps: [{ type: "update_row", values: { [links.there]: byRoutine.row } }] }));
    await newRow(projects, "Cellar");
    await app.automations.idle();
    expect(cell(byRoutine.row, links.here)).toHaveLength(1);
    expect(await asked(byRoutine, "undo")).toMatchObject({ undo: "undone", left: [] });

    const hers = await add("Hers");
    const project = await newRow(projects, "Garden", {}, alice);
    ok(await alice.patch(`/api/databases/${projects.id}/rows/${project}`, { values: { [links.there]: [hers.row] } }));
    const refused = await boris.post(`${hers.url}/undo`);
    expect([refused.statusCode, refused.json().error, refused.json().details.stays[0].added]).toEqual([409, "proposal_stays", ["cells"]]);
    // Once she takes the link away, there is nothing of hers left.
    ok(await alice.patch(`/api/databases/${projects.id}/rows/${project}`, { values: { [links.there]: [] } }));
    expect(await asked(hers, "undo")).toMatchObject({ undo: "undone", left: [] });

    // A sub-item is such a link too; a relation that has no other side isn't seen from here.
    ok(await boris.put(`/api/databases/${tasks.id}/structure`, { subItems: true }));
    const { properties } = ok(await boris.get(`/api/databases/${tasks.id}`)).json().database as { properties: DatabaseProperty[] };
    const parent = properties.find((p) => p.config.role === "parent")!.id;
    const above = await add("Above");
    await newRow(tasks, "Below", { [parent]: [above.row] }, alice);
    expect((await boris.post(`${above.url}/undo`)).json()).toMatchObject({ error: "proposal_stays", details: { stays: [{ added: ["cells"] }] } });
    const { property } = ok(await boris.post(`/api/databases/${projects.id}/properties`, { name: "One way", type: "relation", config: { databaseId: tasks.id } })).json() as { property: DatabaseProperty };
    const named = await add("Named");
    await newRow(projects, "Shed", { [property.id]: [named.row] }, alice);
    expect(await asked(named, "undo")).toMatchObject({ undo: "undone", left: [] });
  });

  it("counts an older version that somebody else put back, and takes the assistant's text out of one all the same", async () => {
    const page = await applied("create_page", { spaceId: team, title: "Beds", markdown: "Tulips" });
    ok(await boris.put(`/api/pages/${page.made}/content`, { markdown: "Tulips and roses" }));
    const text = await applied("append_to_page", { pageId: page.made, markdown: "Water twice" });
    const { versions } = ok(await alice.get(`/api/pages/${page.made}/history`)).json() as { versions: { id: string }[] };
    ok(await alice.post(`/api/pages/${page.made}/history/${versions[0]!.id}/restore`));
    expect(await asked(text, "undo")).toMatchObject({ undo: "undone", left: [] });
    const refused = await boris.post(`${page.url}/undo`);
    expect([refused.statusCode, refused.json().details.stays[0].added]).toEqual([409, ["text"]]);
  });
});

describe("mentions and reminders where the assistant writes, undoes and makes again", () => {
  it.each([["closed", false], ["open", true]])("stay those of their writers, in a page that is %s", async (_, open) => {
    const page = await boris.createPage(team, "Plan");
    await fill(alice, page, line(words("See "), mention("m1", borisId!, aliceId!), date("d1", aliceId!)));
    const before = [told(), reminded()];
    expect(before).toEqual([[[page, borisId, aliceId]], [[page, expect.any(String), aliceId]]]);
    const live = open ? await app.collab.openDirectConnection(page) : null;
    const text = await applied("append_to_page", { pageId: page, markdown: "More\n\n- one" });
    await asked(text, "undo");
    await asked(text, "redo");
    await live?.disconnect();
    expect(readContent(app.collab, app.db, page).content).toHaveLength(3);
    expect([told(), reminded()]).toEqual(before);
  });

  it("are those of whoever fills a page of the assistant's from a template, which is then their work too", async () => {
    const template = await boris.createPage(team, "Visit");
    await fill(boris, template, line(words("Ask "), mention("m1", borisId!, borisId!), date("d1", borisId!)));
    ok(await boris.patch(`/api/pages/${template}`, { template: true }));
    const page = await applied("create_page", { spaceId: team, title: "Tuesday" });
    ok(await alice.post(`/api/pages/${page.made}/apply-template`, { templateId: template }));
    expect([told(), reminded()]).toEqual([[[page.made, borisId, aliceId]], []]);
    const refused = await boris.post(`${page.url}/undo`);
    expect([refused.statusCode, refused.json().error, inTrash(page.made)]).toEqual([409, "proposal_stays", false]);
  });
});

describe("rows that start from a template", () => {
  const defaultTemplate = async (base: Base, cells: Record<string, unknown> = {}) => {
    const id = ok(await boris.post(`/api/databases/${base.id}/templates`)).json().template.id as string;
    if (Object.keys(cells).length) ok(await boris.patch(`/api/databases/${base.id}/rows/${id}`, { values: cells }));
    ok(await boris.put(`/api/databases/${base.id}/default-template`, { templateId: id }));
    return id;
  };
  const guestOn = async (page: string) => {
    const { url } = ok(await boris.post(`/api/pages/${page}/guests`, { email: "kim@example.com", role: "editor" })).json() as { url: string };
    const guest = new Client(app);
    ok(await guest.post(`/api/invitations/${url.split("/").pop()}/accept`, { name: "Kim", email: "kim@example.com", password: "guest-password", locale: "en" }));
    return guest;
  };

  it("bring the mark of a text from outside along, unless the template is left out: for a routine and for the assistant", async () => {
    const [orders, log] = [await database("Orders"), await database("Log")];
    ok(await boris.post(`/api/databases/${orders.id}/automations`, { name: "Note", trigger: { type: "row_added" }, steps: [{ type: "add_row", databaseId: log.id, values: { [log.title]: "One more" } }] }));
    const template = await defaultTemplate(log);
    await fill(boris, template, line(words("A stranger's words")));
    noteOutside(app.db, [template], "import");
    const rows = () => app.db.select({ id: pages.id, text: pages.contentText }).from(pages).where(eq(pages.parentId, log.id)).all().filter((p) => p.id !== template);
    const addByRoutine = async () => {
      const known = new Set(rows().map((r) => r.id));
      await newRow(orders, "Order");
      await app.automations.idle();
      return rows().find((r) => !known.has(r.id))!;
    };
    const addByAssistant = async () => {
      const known = new Set(rows().map((r) => r.id));
      const change = await applied("add_database_row", { databaseId: log.id, rows: [{ values: { [log.title]: "Asked for" } }] });
      return { change, row: rows().find((r) => !known.has(r.id))! };
    };
    for (const row of [await addByRoutine(), (await addByAssistant()).row]) expect([row.text, isOutside(app.db, row.id)]).toEqual(["A stranger's words", true]);

    // Somebody who may write in the template, and not in the database, writes nothing there through it.
    await guestOn(template);
    const { change, row } = await addByAssistant();
    for (const one of [await addByRoutine(), row]) expect([one.text ?? "", isOutside(app.db, one.id)]).toEqual(["", false]);
    await asked(change, "undo");
    expect(inTrash(row.id)).toBe(true);
    await asked(change, "redo");
    expect([inTrash(row.id), rows().find((r) => r.id === row.id)!.text ?? ""]).toEqual([false, ""]);
  });

  it("tell nobody of a mention when the assistant adds them, and never as from somebody else", async () => {
    const tasks = await database("Tasks");
    await fill(alice, await defaultTemplate(tasks), line(words("Ask "), mention("m1", aliceId!, borisId!)));
    app.db.delete(pageMentions).run();
    const row = await rowOf(await applied("add_database_row", { databaseId: tasks.id, rows: [{ values: { [tasks.title]: "Call" } }] }), tasks);
    expect(told()).toEqual([]);
    ok(await boris.post(`/api/pages/${row}/content`, { markdown: "Today" }));
    expect(told()).toEqual([[row, aliceId, null]]);
  });
});

describe("a template that somebody else could edit once", () => {
  it("is copied by a schedule and a routine again, and its copies hold their words", async () => {
    const own = await boris.personalWorkspace();
    const [journal, tasks] = [await boris.createPage(own, "Journal"), await database("Tasks", own)];
    const template = await boris.createPage(own, "Minutes");
    ok(await boris.patch(`/api/pages/${template}`, { template: true }));
    ok(await boris.put(`/api/pages/${template}/shares`, { userId: aliceId, role: "editor" }));
    await fill(alice, template, line(words("Alice's words")));
    const rule = { frequency: "daily", interval: 1, weekdays: [], monthDay: 1, time: "08:00", timeZone: "Europe/Paris", startDate: "2026-01-01", parentId: journal, dateProperty: null, enabled: true };
    const steps = [{ type: "create_page", title: "{{row.title}}", parentId: journal, templateId: template }];
    const schedule = () => boris.put(`/api/pages/${template}/recurrence`, rule);
    const routine = () => boris.post(`/api/databases/${tasks.id}/automations`, { name: "R", enabled: true, trigger: { type: "row_added" }, steps });
    // While she can edit it, nobody copies it unseen to where she can't write.
    expect([(await schedule()).json().error, (await routine()).json().error]).toEqual(["template_editors", "template_editors"]);

    ok(await boris.delete(`/api/pages/${template}/shares/${aliceId}`));
    ok(await schedule());
    ok(await routine());
    const next = ok(await boris.get(`/api/pages/${template}/recurrence`)).json().recurrence.nextRunAt as string;
    await app.recurrences.tick(new Date(new Date(next).getTime() + 1000));
    await newRow(tasks, "Tuesday");
    await app.automations.idle();
    const copies = app.db.select({ id: pages.id, text: pages.contentText }).from(pages).where(eq(pages.parentId, journal)).all();
    expect(copies.map((c) => c.text)).toEqual(["Alice's words", "Alice's words"]);
    // Hers until Boris trusts the space they were written in, while the journal itself stays his own.
    for (const { id } of copies) expect(wordsIn(id)).toEqual({ outside: false, others: [own] });
    expect(wordsIn(journal)).toEqual({ outside: false, others: [] });
    expect(app.db.select().from(carriedWords).all().map((c) => c.pageId).sort()).toEqual(copies.map((c) => c.id).sort());
  });
});

describe("two-way links of a row that the assistant adds from a template", () => {
  it("are there on both sides, also when the row was undone and made again", async () => {
    const own = await boris.personalWorkspace();
    const [tasks, projects] = [await database("Tasks"), await database("Projects", own)];
    const links = await twoWay(tasks, projects);
    const garden = await newRow(projects, "Garden");
    const template = ok(await boris.post(`/api/databases/${tasks.id}/templates`)).json().template.id as string;
    ok(await boris.patch(`/api/databases/${tasks.id}/rows/${template}`, { values: { [links.here]: [garden] } }));
    ok(await boris.put(`/api/databases/${tasks.id}/default-template`, { templateId: template }));
    const before = (cell(garden, links.there) ?? []) as string[];
    const added = await applied("add_database_row", { databaseId: tasks.id, rows: [{ values: { [tasks.title]: "Water" } }] });
    const water = (ok(await boris.post(`/api/databases/${tasks.id}/query`, {})).json().rows as { id: string; title: string }[]).find((r) => r.title === "Water")!.id;
    expect([cell(water, links.here), cell(garden, links.there)]).toEqual([[garden], [...before, water]]);
    await asked(added, "undo");
    await asked(added, "redo");
    expect([cell(water, links.here), cell(garden, links.there)]).toEqual([[garden], [...before, water]]);
  });

  it("aren't written from a template into a database that the person can't edit", async () => {
    const hers = ok(await alice.post("/api/workspaces", { name: "Alice's" })).json().workspace.id as string;
    ok(await alice.put(`/api/workspaces/${hers}/members`, { userId: borisId, role: "editor" }));
    const [tasks, books] = [await database("Tasks"), await database("Invoices", hers)];
    const links = await twoWay(tasks, books);
    const invoice = await newRow(books, "Invoice 42");
    const template = ok(await boris.post(`/api/databases/${tasks.id}/templates`)).json().template.id as string;
    ok(await boris.patch(`/api/databases/${tasks.id}/rows/${template}`, { values: { [links.here]: [invoice] } }));
    ok(await boris.put(`/api/databases/${tasks.id}/default-template`, { templateId: template }));
    ok(await alice.put(`/api/workspaces/${hers}/members`, { userId: borisId, role: "viewer" }));
    const before = cell(invoice, links.there);
    const added = await applied("add_database_row", { databaseId: tasks.id, rows: [{ values: { [tasks.title]: "Pay" } }] });
    const pay = await rowOf(added, tasks);
    expect([cell(pay, links.here), cell(invoice, links.there)]).toEqual([null, before]);
    await asked(added, "undo");
    await asked(added, "redo");
    expect([cell(pay, links.here), cell(invoice, links.there)]).toEqual([null, before]);
  });
});
