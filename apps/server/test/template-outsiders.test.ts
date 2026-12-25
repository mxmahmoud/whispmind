import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { pages, users } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/*
 * A schedule, a routine and a form copy a template with the rights of whoever set them up, and nobody looks. Somebody who may
 * edit the template, or a part of it, but not the place where its copies go, writes nothing there that way.
 */

const WORDS = "written by Alice";
const RULE = { frequency: "daily", interval: 1, weekdays: [], monthDay: 1, time: "08:00", timeZone: "Europe/Paris", startDate: "2026-01-01", parentId: null as string | null, dateProperty: null, enabled: true };

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let aliceId: string;
let ws: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  await boris.patch("/api/auth/me", { locale: "en" });
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  aliceId = await alice.id();
  ws = await boris.personalWorkspace();
});

const share = async (page: string, role: string | null = "editor") => {
  const res = role ? await boris.put(`/api/pages/${page}/shares`, { userId: aliceId, role }) : await boris.delete(`/api/pages/${page}/shares/${aliceId}`);
  expect(res.statusCode, res.body).toBe(200);
};
/** Alice writes in a page she may edit. */
const writes = async (page: string) =>
  expect((await alice.put(`/api/pages/${page}/content`, { content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: WORDS }] }] } })).statusCode).toBe(200);
async function template(title = "Minutes") {
  const id = await boris.createPage(ws, title);
  expect((await boris.patch(`/api/pages/${id}`, { template: true })).statusCode).toBe(200);
  return id;
}
async function database(title: string) {
  const d = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title })).json().database;
  return { id: d.id as string, title: d.properties.find((p: { type: string }) => p.type === "title").id as string };
}
/** A database's default template for new rows, which Alice may edit and has written in. */
async function defaultTemplate(db: string) {
  const id = (await boris.post(`/api/databases/${db}/templates`)).json().template.id as string;
  expect((await boris.put(`/api/databases/${db}/default-template`, { templateId: id })).statusCode).toBe(200);
  await share(id);
  await writes(id);
  return id;
}
const textsIn = (parent: string) =>
  app.db.select().from(pages).where(eq(pages.parentId, parent)).all().filter((p) => !p.template).map((p) => p.contentText ?? "");
const notices = async () =>
  (await boris.get("/api/comments/notifications")).json().notifications as { id: string; kind: string; pageId: string | null; title: string; excerpt: string; read: boolean }[];

describe("a schedule", () => {
  const save = (id: string, rule: object) => boris.put(`/api/pages/${id}/recurrence`, { ...RULE, ...rule });
  const stored = async (id: string) => (await boris.get(`/api/pages/${id}/recurrence`)).json().recurrence as { nextRunAt: string; lastError: string | null };
  /** The next time of the schedule comes. */
  const comes = async (id: string) => app.recurrences.tick(new Date(new Date((await stored(id)).nextRunAt).getTime() + 1000));

  it("isn't saved when somebody who may edit its template can't edit the place, unless it is paused", async () => {
    const journal = await boris.createPage(ws, "Journal");
    const tpl = await template();
    await share(tpl);
    const refused = await save(tpl, { parentId: journal });
    expect(refused.statusCode).toBe(400);
    expect(refused.json()).toMatchObject({ error: "template_editors" });
    expect(refused.json().message).toContain("Alice");
    expect((await save(tpl, { parentId: journal, enabled: false })).statusCode).toBe(200);
    // Somebody who may only read it writes nothing.
    await share(tpl, "commenter");
    expect((await save(tpl, { parentId: journal })).statusCode).toBe(200);
    // Nor does it matter who may edit both, or can't sign in any more.
    await share(tpl);
    await share(journal);
    expect((await save(tpl, { parentId: journal })).statusCode).toBe(200);
    await share(journal, null);
    await boris.patch(`/api/admin/users/${aliceId}`, { disabled: true });
    expect((await save(tpl, { parentId: journal })).statusCode).toBe(200);
  });

  it.each(["the template", "a page below it"])("stops when %s is opened to somebody, and tells its owner once", async (what) => {
    const journal = await boris.createPage(ws, "Journal");
    const tpl = await template();
    const below = await boris.createPage(ws, "Agenda", tpl);
    expect((await save(tpl, { parentId: journal })).statusCode).toBe(200);
    const opened = what === "the template" ? tpl : below;
    await share(opened);
    await writes(opened);
    await comes(tpl);
    expect(textsIn(journal)).toEqual([]);
    expect((await stored(tpl)).lastError).toMatch(/: Alice\. /);
    const [told, ...others] = await notices();
    expect(others).toEqual([]);
    expect(told).toMatchObject({ kind: "system", pageId: tpl, title: "Nothing was made from the template “Minutes”", read: false });
    expect(told!.excerpt).toContain("Alice");

    // The next day, for the same reason: it stands in the list already.
    await boris.post("/api/comments/notifications/read", {});
    await comes(tpl);
    expect((await notices()).map((n) => n.read)).toEqual([true]);

    // Once she may write there as well, it goes on by itself.
    await share(journal);
    await comes(tpl);
    expect(textsIn(journal)).toHaveLength(1);
    expect((await stored(tpl)).lastError).toBeNull();
  });

  it("tells only its owner who stands in the way, and why a run was refused", async () => {
    const gina = await inviteUser(app, boris, { name: "Gina", email: "gina@example.com", password: "gina-password", locale: "en" });
    app.db.update(users).set({ role: "guest" }).where(eq(users.id, await gina.id())).run();
    const journal = await boris.createPage(ws, "Journal");
    const team = (await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    const tpl = await boris.createPage(team, "Minutes");
    expect((await boris.patch(`/api/pages/${tpl}`, { template: true })).statusCode).toBe(200);
    expect((await boris.put(`/api/pages/${tpl}/shares`, { userId: await gina.id(), role: "viewer" })).statusCode).toBe(200);
    expect((await save(tpl, { parentId: journal })).statusCode).toBe(200);
    expect((await boris.put(`/api/workspaces/${team}/members`, { userId: aliceId, role: "editor" })).statusCode).toBe(200);
    const read = async (c: Client) => (await c.get(`/api/pages/${tpl}/recurrence`)).json().recurrence.lastError as string | null;
    expect(await read(gina)).toBeNull();
    await comes(tpl);
    expect(await read(boris)).toMatch(/: Alice\. /);
    // Gina doesn't know that there is an Alice, and Alice isn't told of a page that she can't open.
    expect((await gina.get("/api/users")).body).not.toContain("Alice");
    for (const other of [gina, alice]) {
      const why = await read(other);
      expect(why).toBeTruthy();
      expect(why).not.toMatch(/Alice|place/);
    }
    expect(await read(gina)).toBe("The person who set this up can see why.");
    // What names nobody is for all.
    app.db.delete(pages).where(eq(pages.id, journal)).run();
    await comes(tpl);
    expect([await read(boris), await read(gina)]).toEqual(Array(2).fill("The page to put them in is gone."));
  });

  it("stops for the template of a row that is shared by itself", async () => {
    const db = await database("Appointments");
    const tpl = (await boris.post(`/api/databases/${db.id}/templates`)).json().template.id as string;
    expect((await save(tpl, {})).statusCode).toBe(200);
    await share(tpl);
    await writes(tpl);
    await comes(tpl);
    expect(textsIn(db.id)).toEqual([]);
    expect(await notices()).toHaveLength(1);
    expect((await save(tpl, {})).json().error).toBe("template_editors");
  });
});

describe("a routine", () => {
  const lines = async (db: string) => (await boris.get(`/api/databases/${db}/automations`)).json().automations[0] as { enabled: boolean; runs: { status: string; error: string | null; note?: string }[] };

  it("isn't turned on when a step copies such a template, and stops before its first step when it becomes one", async () => {
    const db = await database("Tasks");
    const journal = await boris.createPage(ws, "Journal");
    const tpl = await template();
    await share(tpl);
    const steps = [
      { type: "add_row", databaseId: db.id, values: { [db.title]: "first step" } },
      { type: "create_page", title: "x", parentId: journal, templateId: tpl },
    ];
    const routine = { name: "R", trigger: { type: "row_added" }, steps };
    const make = (enabled: boolean) => boris.post(`/api/databases/${db.id}/automations`, { ...routine, enabled });
    const refused = await make(true);
    expect([refused.statusCode, refused.json().error]).toEqual([400, "template_editors"]);
    expect(refused.json().message).toContain("Alice");
    const made = await make(false);
    expect(made.statusCode, made.body).toBe(200);
    const { id } = made.json().automation;
    const turnOn = () => boris.post(`/api/automations/${id}/enabled`, { enabled: true });
    expect((await turnOn()).json().error).toBe("template_editors");
    expect((await boris.put(`/api/automations/${id}`, { ...routine, enabled: true })).json().error).toBe("template_editors");
    await share(tpl, null);
    expect((await turnOn()).statusCode).toBe(200);

    await share(tpl);
    await writes(tpl);
    await boris.post(`/api/databases/${db.id}/rows`, { title: "go", values: {} });
    await app.automations.idle();
    expect(textsIn(journal)).toEqual([]);
    expect(textsIn(db.id)).toHaveLength(1);
    expect((await lines(db.id)).runs[0]).toMatchObject({ status: "error" });
    expect((await lines(db.id)).runs[0]!.error).toContain("Alice");
    const [told] = await notices();
    expect(told!.title).toBe("Routine “R” failed");
    expect(told!.excerpt).toContain("Alice");
  });

  it("tells nobody who may edit a template that they can't open", async () => {
    const tpl = await template("Private");
    await share(tpl);
    const eve = await inviteUser(app, boris, { name: "Eve", email: "eve@example.com", password: "eve-password", locale: "en" });
    const own = await eve.personalWorkspace();
    const parentId = await eve.createPage(own, "Journal");
    const { id } = (await eve.post("/api/databases", { workspaceId: own, parentId: null, title: "Tasks" })).json().database;
    const saved = await eve.post(`/api/databases/${id}/automations`, { name: "R", enabled: true, trigger: { type: "row_added" }, steps: [{ type: "create_page", title: "x", parentId, templateId: tpl }] });
    expect(saved.statusCode, saved.body).toBe(200);
    await eve.post(`/api/databases/${id}/rows`, { title: "go", values: {} });
    await app.automations.idle();
    const [run] = (await eve.get(`/api/databases/${id}/automations`)).json().automations[0].runs as { status: string; error: string }[];
    expect(run!.status).toBe("error");
    expect(run!.error).not.toMatch(/Alice|Boris/);
  });

  it("copies one into the row's own page when everyone who may edit it can edit the row", async () => {
    const db = await database("Tasks");
    const tpl = await template();
    await share(tpl);
    await share(db.id);
    await writes(tpl);
    const made = await boris.post(`/api/databases/${db.id}/automations`, { name: "R", enabled: true, trigger: { type: "row_added" }, steps: [{ type: "create_page", title: "x", parentId: null, templateId: tpl }] });
    expect(made.statusCode, made.body).toBe(200);
    const row = (await boris.post(`/api/databases/${db.id}/rows`, { title: "go", values: {} })).json().row.id as string;
    await app.automations.idle();
    expect(textsIn(row)).toEqual([WORDS]);
  });
});

describe("the default template of a database, which somebody else may edit", () => {
  it("isn't used for the row of a routine, whose history says so", async () => {
    const [source, db] = [await database("Tasks"), await database("Orders")];
    await defaultTemplate(db.id);
    const steps = [{ type: "add_row", databaseId: db.id, values: { [db.title]: "x" } }, { type: "add_row", databaseId: db.id, values: { [db.title]: "y" } }];
    expect((await boris.post(`/api/databases/${source.id}/automations`, { name: "R", enabled: true, trigger: { type: "row_added" }, steps })).statusCode).toBe(200);
    await boris.post(`/api/databases/${source.id}/rows`, { title: "go", values: {} });
    await app.automations.idle();
    expect(textsIn(db.id)).toEqual(["", ""]);
    const { runs } = (await boris.get(`/api/databases/${source.id}/automations`)).json().automations[0];
    expect(runs).toMatchObject([{ status: "ok", note: "The default template of the database wasn't used: people who can't edit the database can edit the template." }]);
  });

  it("isn't used for the answers to a form, nor for the rows of a script", async () => {
    const db = await database("Orders");
    await defaultTemplate(db.id);
    const visitor = new Client(app);
    const now = "2026-11-02T08:30";
    const { token } = (await boris.put(`/api/databases/${db.id}/form`, {})).json().form;
    const answer = await visitor.post(`/api/database-forms/${token}`, { now, answers: { [db.title]: "from the form" } });
    expect(answer.statusCode, answer.body).toBe(200);

    const page = await boris.createPage(ws, "Form");
    const config = { label: "Send", form: { title: "F", fields: [{ id: "f1", label: "Note", type: "text", required: false }] }, steps: [{ type: "add_row", databaseId: db.id, values: { [db.title]: "{{form.Note}}" } }] };
    await boris.put(`/api/pages/${page}/content`, { content: { type: "doc", content: [{ type: "buttonBlock", attrs: { id: "btn-1", config } }] } });
    const link = (await boris.put("/api/buttons/public-link", { pageId: page, blockId: "btn-1" })).json().link;
    expect((await visitor.post(`/api/forms/${link.token}`, { now, form: { f1: "from the button" } })).statusCode).toBe(200);

    const bearer = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null })).json().token as string;
    const row = await visitor.post(`/api/databases/${db.id}/rows`, { title: "from a script", values: {} }, { authorization: `Bearer ${bearer}` });
    expect(row.json()).toMatchObject({ row: { title: "from a script" }, templateLeftOut: true });
    // A bulk item says it as well, in its receipt; sent again, it is told only that the row is there.
    const { operationIds } = (await visitor.post(`/api/databases/${db.id}/bulk-operation-ids`, { targets: [{ kind: "create" }] }, { authorization: `Bearer ${bearer}` })).json();
    const bulk = async () => (await visitor.post(`/api/databases/${db.id}/rows`, { values: {}, bulkOperation: { operationId: operationIds[0] } }, { authorization: `Bearer ${bearer}` })).json().bulkReceipt;
    expect(await bulk()).toMatchObject({ status: "committed", templateLeftOut: true });
    expect(await bulk()).not.toHaveProperty("templateLeftOut");
    expect(textsIn(db.id)).toEqual(["", "", "", ""]);
  });

  it("is used for a row that a person adds, and for anybody's while only those who can write there may edit it", async () => {
    const db = await database("Orders");
    const tpl = await defaultTemplate(db.id);
    const byHand = (await boris.post(`/api/databases/${db.id}/rows`, { title: "by hand", values: {} })).json();
    expect(byHand).not.toHaveProperty("templateLeftOut");
    expect(textsIn(db.id)).toEqual([WORDS]);
    await share(tpl, "viewer");
    const { token } = (await boris.put(`/api/databases/${db.id}/form`, {})).json().form;
    await new Client(app).post(`/api/database-forms/${token}`, { now: "2026-11-02T08:30", answers: { [db.title]: "from the form" } });
    expect(textsIn(db.id)).toEqual([WORDS, WORDS]);
  });
});
