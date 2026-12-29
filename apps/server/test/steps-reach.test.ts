import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { AI_RUN_LIMITS, FORMULA_TEMPLATE, staysWithRunner, type AutomationRun, type ButtonStep, type DatabaseProperty } from "@whispmind/shared";
import type { AiProvider } from "../src/ai-types.js";
import { evaluateExpression, listProperties } from "../src/databases.js";
import { automations, databaseProperties, pages, publicLinks, users } from "../src/db/schema.js";
import { readersOf } from "../src/permissions.js";
import { matchingRows } from "../src/query-rows.js";
import { databasesBehind, reachOf } from "../src/reach.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/**
 * What the computed values of steps, {{= formula}} and {{calc…}}, may take from: they are worked out with the rights of the
 * person the steps run as, and written where others read them. Alex owns Tickets, which Kim edits, and Customers, which Kim
 * can't open; Lee is there for what only some may open.
 */

let app: FastifyInstance;
let admin: Client;
let alex: Client;
let kim: Client;
let lee: Client;
let kimId: string;
let leeId: string;

const limits = AI_RUN_LIMITS as unknown as { automationCoolDownMs: number };
const coolDown = limits.automationCoolDownMs;

beforeEach(async () => {
  limits.automationCoolDownMs = 0;
  app = await makeApp();
  admin = await setupAdmin(app);
  const member = (name: string) => inviteUser(app, admin, { name, email: `${name.toLowerCase()}@example.com`, password: "a-long-password", locale: "en" });
  [alex, kim, lee] = [await member("Alex"), await member("Kim"), await member("Lee")];
  [kimId, leeId] = [await kim.id(), await lee.id()];
});
afterEach(async () => {
  limits.automationCoolDownMs = coolDown;
  await app.close();
});

const NAME = "CUSTOMER-NAME";
const PHONE = "CUSTOMER-PHONE";
const CREDIT = 7103771;
/** What Kim may read nowhere: anything of the customer, and that there is a database of that name. */
const HIDDEN = /CUSTOMER-|7103771|Customers/;
const TO_PHONE = 'prop("Customer").map(current.prop("Phone")).join(", ")';

interface Made {
  id: string;
  view: string;
  /** Column ids by name; "title" too. */
  col: Record<string, string>;
}
async function newDatabase(
  title: string,
  columns: [name: string, type: string, config?: Record<string, unknown>][] = [],
  client = alex,
  parentId: string | null = null,
  workspaceId?: string,
): Promise<Made> {
  const res = await client.post("/api/databases", { workspaceId: workspaceId ?? (await client.personalWorkspace()), parentId, title });
  expect(res.statusCode, res.body).toBe(200);
  const { id, properties, views } = res.json().database as { id: string; properties: DatabaseProperty[]; views: { id: string }[] };
  const made: Made = { id, view: views[0]!.id, col: { title: properties.find((p) => p.type === "title")!.id } };
  for (const [name, type, config] of columns) await newColumn(made, name, type, config, client);
  return made;
}
async function newColumn(db: Made, name: string, type: string, config: Record<string, unknown> = {}, client = alex) {
  const res = await client.post(`/api/databases/${db.id}/properties`, { name, type, config });
  expect(res.statusCode, res.body).toBe(200);
  db.col[name] = res.json().property.id;
}
const cellsOf = (db: Made, values: Record<string, unknown>) => Object.fromEntries(Object.entries(values).map(([name, value]) => [db.col[name]!, value]));
async function newRow(db: Made, title: string, values: Record<string, unknown> = {}, client = alex): Promise<string> {
  const res = await client.post(`/api/databases/${db.id}/rows`, { title, values: cellsOf(db, values) });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().row.id;
}
async function change(client: Client, db: Made, row: string, values: Record<string, unknown>) {
  const res = await client.patch(`/api/databases/${db.id}/rows/${row}`, { values: cellsOf(db, values) });
  expect(res.statusCode, res.body).toBe(200);
}
async function setFormula(client: Client, db: Made, name: string, expression: string) {
  const res = await client.patch(`/api/databases/${db.id}/properties/${db.col[name]}`, { config: { expression } });
  expect(res.statusCode, res.body).toBe(200);
}
const filterView = async (client: Client, db: Made, filters: unknown[]) => {
  const res = await client.patch(`/api/databases/${db.id}/views/${db.view}`, { config: { filters } });
  expect(res.statusCode, res.body).toBe(200);
};
async function share(id: string, userId: string, role = "viewer", client = alex) {
  const res = await client.put(`/api/pages/${id}/shares`, { userId, role });
  expect(res.statusCode, res.body).toBe(200);
}
const publish = async (id: string) => expect((await alex.put(`/api/pages/${id}/public-link`, {})).statusCode).toBe(200);
const cell = async (client: Client, db: Made, row: string, name: string) => (await client.get(`/api/databases/${db.id}/rows/${row}`)).json().row.values[db.col[name]!] ?? null;
const textOf = async (client: Client, page: string) => (await client.get(`/api/pages/${page}/content`)).json().markdown as string;
const noticesOf = async (client: Client) => (await client.get("/api/comments/notifications")).json().notifications as { title: string; excerpt: string }[];

/**
 * Customers with one customer, and Tickets with one ticket about it, which Kim edits; `shared` false: which only Alex opens.
 * `workspaceId`: the space Tickets is in, where it isn't Alex's own.
 */
async function tickets({ shared = true, workspaceId }: { shared?: boolean; workspaceId?: string } = {}) {
  const customers = await newDatabase("Customers", [
    ["Phone", "text"],
    ["Credit", "number"],
  ]);
  const customer = await newRow(customers, NAME, { Phone: PHONE, Credit: CREDIT });
  const columns: Parameters<typeof newDatabase>[1] = [
    ["Note", "text"],
    ["Summary", "text"],
    ["Amount", "number"],
    ["Info", "formula", { expression: 'prop("Note")' }],
    ["Customer", "relation", { databaseId: customers.id }],
  ];
  const db = await newDatabase("Tickets", columns, alex, null, workspaceId);
  const throughCustomer = { relationPropertyId: db.col.Customer };
  await newColumn(db, "Phones", "rollup", { ...throughCustomer, targetPropertyId: customers.col.Phone, rollupFunction: "show_original" });
  await newColumn(db, "Credits", "rollup", { ...throughCustomer, targetPropertyId: customers.col.Credit, rollupFunction: "sum" });
  // A relation between the rows of the database itself.
  await newColumn(db, "Before", "relation", { databaseId: db.id });
  if (shared) await share(db.id, kimId, "editor");
  expect((await kim.get(`/api/databases/${customers.id}`)).statusCode).toBe(404);
  const earlier = await newRow(db, "Earlier", { Note: "NOTE-BEFORE", Amount: 2 });
  const row = await newRow(db, "Ticket", { Note: "NOTE", Amount: 21, Customer: [customer], Before: [earlier] });
  // The app shows Kim nothing of the customer.
  expect((await kim.get(`/api/databases/${db.id}`)).body).not.toMatch(HIDDEN);
  return { db, row, customers, customer };
}

const onChange = { type: "row_changed", propertyIds: [] as string[] };
const manual = { type: "manual" };
const runner = { kind: "runner" };
const setSummary = (db: Made, text: string) => ({ type: "update_row", values: { [db.col.Summary!]: text } });
const append = (pageId: string | null, content: string) => ({ type: "append_page", pageId, content });
const tell = (to: unknown[], title: string, body = "") => ({ type: "notify", to, title, body });

/** A routine of Alex's, or of `client`'s, that every editor of its database may see whole. */
async function routine(db: Made, steps: unknown[], trigger: Record<string, unknown> = onChange, client = alex): Promise<string> {
  const res = await client.post(`/api/databases/${db.id}/automations`, { name: "Sum up", enabled: true, access: { edit: "editors", ask: false }, trigger, steps });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().automation.id;
}
async function settle() {
  for (let i = 0; i < 3; i++) {
    await app.automations.idle();
    await app.aiRuns.idle();
  }
}
const lastRun = async (id: string, client = alex) => ((await client.get(`/api/automations/${id}`)).json().automation.runs as AutomationRun[])[0];
async function byHand(id: string, more: Record<string, unknown> = {}, client = alex) {
  const res = await client.post(`/api/automations/${id}/run`, more);
  expect(res.statusCode, res.body).toBe(200);
  await settle();
  return lastRun(id, client);
}

const press = (client: Client, source: Record<string, unknown>) => client.post("/api/buttons/run", { now: "2026-11-02T08:30", source });
/** A button column that Kim, or `client`, sets up in Tickets. */
async function buttonIn(db: Made, steps: unknown[], client = kim) {
  await newColumn(db, `Button ${randomUUID()}`, "button", { button: { label: "Go", steps } }, client);
  return Object.values(db.col).at(-1)!;
}

const SHARE = "Not everyone who can open “Tickets” can open “Customers”, so this step can't use values from it. Share “Customers” with them first.";
const ONLY_YOU = "Or let the steps only notify you.";
const refused = { status: "error", error: `Step 1: ${SHARE} ${ONLY_YOU}` };

describe("a formula in a routine's step", () => {
  it("takes nothing from a database that not every reader can open, and says so to its owner alone", async () => {
    const { db, row, customers } = await tickets();
    const id = await routine(db, [setSummary(db, '{{= prop("Info")}}')]);
    await change(kim, db, row, { Amount: 1 });
    await settle();
    expect(await cell(kim, db, row, "Summary")).toBe("NOTE");

    await setFormula(kim, db, "Info", TO_PHONE);
    await change(kim, db, row, { Amount: 2 });
    await settle();
    expect(await lastRun(id)).toMatchObject(refused);
    // Not even emptied.
    expect(await cell(kim, db, row, "Summary")).toBe("NOTE");
    expect(JSON.stringify(await noticesOf(alex))).toContain(SHARE);

    // Kim learns that it failed, and nothing of why.
    expect(await lastRun(id, kim)).toMatchObject({ status: "error", error: null, note: null });
    const seen = [
      await kim.get(`/api/automations/${id}?runs=20`),
      await kim.get(`/api/databases/${db.id}/automations?runs=20`),
      await kim.get("/api/automations"),
      await kim.get("/api/comments/notifications"),
      await kim.get(`/api/databases/${db.id}`),
    ];
    for (const res of seen) expect(res.body).not.toMatch(HIDDEN);
    expect((await admin.get("/api/admin/audit")).body).not.toMatch(HIDDEN);

    await share(customers.id, kimId);
    await change(kim, db, row, { Amount: 3 });
    await settle();
    expect(await lastRun(id)).toMatchObject({ status: "ok", error: null });
    expect(await cell(kim, db, row, "Summary")).toBe(PHONE);
  });

  it("is refused before the step writes anything, also when it reads a column of another one's name", async () => {
    const { db, row } = await tickets();
    const doubled = await routine(db, [setSummary(db, '{{= prop("Amount") * 2}}')]);
    await change(kim, db, row, { Note: "one" });
    await settle();
    expect(await cell(kim, db, row, "Summary")).toBe("42");
    await newColumn(db, "Amount", "formula", { expression: 'prop("Customer").map(current.prop("Credit")).sum()' }, kim);
    await change(kim, db, row, { Note: "two" });
    await settle();
    expect(await lastRun(doubled)).toMatchObject(refused);
    expect(await cell(kim, db, row, "Summary")).toBe("42");
  });

  it("is refused in every text of a step, and leaves no page behind", async () => {
    const { db, row } = await tickets();
    const board = await alex.createPage(await alex.personalWorkspace(), "Board");
    const value = `{{= ${TO_PHONE}}}`;
    const steps = [
      { type: "create_page", parentId: board, title: "Digest", content: value, open: false },
      { type: "create_page", parentId: board, title: value, content: "", open: false },
      { type: "add_row", databaseId: db.id, values: { [db.col.title!]: "New", [db.col.Summary!]: value } },
      append(null, value),
      tell([{ kind: "users", userIds: [kimId] }], "Digest", value),
      { type: "webhook", url: "https://hooks.example.com/", body: value },
    ];
    for (const step of steps) {
      const id = await routine(db, [step]);
      await change(alex, db, row, { Amount: Math.random() });
      await settle();
      expect(await lastRun(id), JSON.stringify(step)).toMatchObject(refused);
      await alex.delete(`/api/automations/${id}`);
    }
    expect(app.db.select().from(pages).where(eq(pages.parentId, board)).all()).toEqual([]);
    expect((await alex.get(`/api/databases/${db.id}`)).json().database.rows).toHaveLength(2);
    expect(await textOf(kim, row)).toBe("");
    expect(JSON.stringify(await noticesOf(kim))).not.toMatch(HIDDEN);
  });

  it("goes by the names of columns and what they lead to, not by what the cells hold", async () => {
    const { db, row } = await tickets();
    const id = await routine(db, [setSummary(db, `{{= if(prop("Amount") > 1000, ${TO_PHONE}, "few")}}`)]);
    for (const values of [{ Amount: 1 }, { Customer: [] }]) {
      await change(alex, db, row, values);
      await settle();
      expect(await lastRun(id)).toMatchObject(refused);
    }
  });

  it("holds link by link: what a reader of the database in between can't open stays out", async () => {
    const { db, row, customers, customer } = await tickets();
    const regions = await newDatabase("Regions", [["Head", "text"]]);
    const north = await newRow(regions, "North", { Head: "REGION-HEAD" });
    await newColumn(customers, "Region", "relation", { databaseId: regions.id });
    await newColumn(customers, "Heads", "formula", { expression: 'prop("Region").map(current.prop("Head")).join(", ")' });
    await change(alex, customers, customer, { Region: [north] });
    for (const id of [customers.id, regions.id]) await share(id, kimId);
    // Everyone who opens Tickets opens all three. Lee opens only Customers.
    await share(customers.id, leeId);
    await newColumn(db, "Far", "formula", { expression: 'prop("Customer").map(current.prop("Heads")).join(", ")' });

    const far = await routine(db, [setSummary(db, '{{= prop("Far")}}')]);
    await change(alex, db, row, { Amount: 1 });
    await settle();
    expect(await lastRun(far)).toMatchObject({ status: "error", error: expect.stringContaining("Not everyone who can open “Customers” can open “Regions”") });
    // Nor by another way, while the one through Customers is there.
    await newColumn(db, "Region", "relation", { databaseId: regions.id });
    await change(alex, db, row, { Region: [north] });
    await alex.delete(`/api/automations/${far}`);
    const direct = await routine(db, [setSummary(db, '{{= prop("Region")}}')]);
    await change(alex, db, row, { Amount: 2 });
    await settle();
    expect(await lastRun(direct)).toMatchObject({ status: "error", error: expect.stringContaining("Not everyone who can open “Customers” can open “Regions”") });
    expect(await cell(alex, db, row, "Summary")).toBeNull();
    // Customers itself is open to all of them.
    await alex.delete(`/api/automations/${direct}`);
    await routine(db, [setSummary(db, '{{= prop("Phones")}}')]);
    await change(alex, db, row, { Amount: 3 });
    await settle();
    expect(await cell(kim, db, row, "Summary")).toBe(PHONE);

    await share(regions.id, leeId);
    await routine(db, [append(null, '{{= prop("Far")}} of {{= prop("Region")}}')]);
    await change(alex, db, row, { Amount: 4 });
    await settle();
    expect(await textOf(kim, row)).toBe("REGION-HEAD of North");
  });

  it("isn't kept from a database by a relation that leads back into it", async () => {
    const { db, row, customers, customer } = await tickets();
    // Lee opens Regions, which lists its customers, and not Customers.
    const regions = await newDatabase("Regions", [["Members", "relation", { databaseId: customers.id }]]);
    await newColumn(regions, "Reached at", "formula", { expression: 'prop("Members").map(current.prop("Phone")).join(", ")' });
    const north = await newRow(regions, "North", { Members: [customer] });
    await newColumn(customers, "Region", "relation", { databaseId: regions.id });
    await change(alex, customers, customer, { Region: [north] });
    for (const id of [customers.id, regions.id]) await share(id, kimId);
    await share(regions.id, leeId);
    const good = await routine(db, [setSummary(db, '{{= prop("Phones")}} {{= prop("Customer").map(current.prop("Region")).join(", ")}}')]);
    await change(alex, db, row, { Amount: 1 });
    await settle();
    expect(await lastRun(good)).toMatchObject({ status: "ok" });
    expect(await cell(kim, db, row, "Summary")).toBe(`${PHONE} North`);
    await alex.delete(`/api/automations/${good}`);
    // The way back itself is one that Lee can't go.
    const back = await routine(db, [setSummary(db, '{{= prop("Customer").map(current.prop("Region").map(current.prop("Reached at"))).join(", ")}}')]);
    await change(alex, db, row, { Amount: 2 });
    await settle();
    expect(await lastRun(back)).toMatchObject({ status: "error", error: expect.stringContaining("Not everyone who can open “Regions” can open “Customers”") });
  });

  it("counts whoever a group brings, and everyone where a link publishes the place", async () => {
    const { db, row, customers } = await tickets();
    const group = (await admin.post("/api/admin/groups", { name: "Support" })).json().group.id as string;
    await admin.put(`/api/admin/groups/${group}/members`, { userId: kimId });
    const res = await alex.put(`/api/pages/${customers.id}/group-shares`, { groupId: group, role: "viewer" });
    expect(res.statusCode, res.body).toBe(200);
    const id = await routine(db, [setSummary(db, '{{= prop("Phones")}}')]);
    await change(alex, db, row, { Amount: 1 });
    await settle();
    expect(await lastRun(id)).toMatchObject({ status: "ok" });
    expect(await cell(kim, db, row, "Summary")).toBe(PHONE);

    await change(alex, db, row, { Summary: "" });
    await settle();
    expect(await cell(kim, db, row, "Summary")).toBe(PHONE);
    // Every account can open both databases now, and whoever has the link opens one of them.
    await publish(db.id);
    await alex.patch(`/api/databases/${db.id}/rows/${row}`, { values: cellsOf(db, { Summary: "before" }) });
    await settle();
    expect(await lastRun(id)).toMatchObject({
      status: "error",
      error: `Step 1: “Tickets” can be opened with a public link, so this step can't use values from “Customers”. Turn the link off first. ${ONLY_YOU}`,
    });
    expect(await cell(kim, db, row, "Summary")).toBe("before");
    // Its own columns are what the link shows.
    await alex.delete(`/api/automations/${id}`);
    await routine(db, [setSummary(db, '{{= prop("Info") + "/" + prop("Before").map(current.prop("Note")).join(", ")}}')]);
    await change(alex, db, row, { Amount: 2 });
    await settle();
    expect(await cell(kim, db, row, "Summary")).toBe("NOTE/NOTE-BEFORE");
  });

  it("counts a link that publishes a page above it", async () => {
    const above = await alex.createPage(await alex.personalWorkspace(), "Above");
    const others = await newDatabase("Others", [["Word", "text"]]);
    const db = await newDatabase("Below", [["Summary", "text"], ["Note", "text"], ["Other", "relation", { databaseId: others.id }]], alex, above);
    const row = await newRow(db, "Row", { Other: [await newRow(others, "OTHER")] });
    const id = await routine(db, [setSummary(db, '{{= prop("Other")}}')]);
    await change(alex, db, row, { Note: "1" });
    await settle();
    expect(await cell(alex, db, row, "Summary")).toBe("OTHER");
    await publish(above);
    await change(alex, db, row, { Note: "2" });
    await settle();
    expect(await lastRun(id)).toMatchObject({ status: "error", error: expect.stringContaining("“Below” can be opened with a public link") });
  });
});

describe("a calculation in a routine's step", () => {
  /** A page that Kim reads. */
  async function report() {
    const page = await alex.createPage(await alex.personalWorkspace(), "Report");
    await share(page, kimId);
    return page;
  }

  it("counts no rows by a value that not every reader may open", async () => {
    const { db } = await tickets();
    const page = await report();
    const id = await routine(db, [append(page, `Open: {{calc.${db.view}.count_all}}`)], manual);
    expect(await byHand(id)).toMatchObject({ status: "ok" });
    expect(await textOf(kim, page)).toBe("Open: 2");
    // A right guess and a wrong one end the same way.
    for (const value of [PHONE, "CUSTOMER-FAX"]) {
      await filterView(kim, db, [{ propertyId: db.col.Phones, operator: "contains", value }]);
      expect(await byHand(id)).toMatchObject(refused);
    }
    // Nor in a group of conditions, one of which would do.
    const either = [{ propertyId: db.col.Amount, operator: "gt", value: 0 }, { mode: "and", children: [{ propertyId: db.col.Phones, operator: "is_empty" }] }];
    expect((await kim.patch(`/api/databases/${db.id}/views/${db.view}`, { config: { filterGroup: { mode: "or", children: either } } })).statusCode).toBe(200);
    expect(await byHand(id)).toMatchObject(refused);
    expect(await textOf(kim, page)).toBe("Open: 2");
    // A condition without a value keeps no row out, and asks for none.
    await filterView(kim, db, [{ propertyId: db.col.Phones, operator: "contains", value: "" }, { propertyId: db.col.Amount, operator: "gt", value: 10 }]);
    expect(await byHand(id)).toMatchObject({ status: "ok" });
    expect(await textOf(kim, page)).toBe("Open: 2\n\nOpen: 1");
  });

  it("makes no sum over cells that not every reader may open, and no 0 of them", async () => {
    const { db, customers } = await tickets();
    await newColumn(db, "Said", "formula", { expression: 'prop("Customer").map(current.prop("Credit")).sum()' }, kim);
    const page = await report();
    const calc = (name: string, fn: string) => `{{calc.${db.view}.${db.col[name]}.${fn}}}`;
    const sum = await routine(db, [append(page, `Sum: ${calc("Credits", "sum")}`)], manual);
    expect(await byHand(sum)).toMatchObject(refused);
    // As in the other ways to name one, and a column by its name.
    for (const value of [calc("Said", "sum"), calc("Phones", "count_values"), calc("Customer", "count_values"), `{{calc.${db.view}.Credits.sum}}`]) {
      const id = await routine(db, [append(page, value)], onChange);
      await newRow(db, "Another", { Amount: 0 });
      const row = (await alex.get(`/api/databases/${db.id}`)).json().database.rows[0].id as string;
      await change(alex, db, row, { Amount: Math.random() });
      await settle();
      expect(await lastRun(id), value).toMatchObject(refused);
      await alex.delete(`/api/automations/${id}`);
    }
    expect(await textOf(kim, page)).toBe("");
    await share(customers.id, kimId);
    expect(await byHand(sum)).toMatchObject({ status: "ok" });
    expect(await textOf(kim, page)).toBe(`Sum: ${CREDIT}`);
  });

  it("reads a view elsewhere only where everyone who can open the routine's database can", async () => {
    const { db } = await tickets();
    const costs = await newDatabase("Costs", [["Cost", "number"]]);
    await newRow(costs, "Rent", { Cost: 700 });
    const page = await report();
    const id = await routine(db, [append(page, `{{calc.${costs.view}.${costs.col.Cost}.sum}} in {{calc.${costs.view}.count_all}}`)], manual);
    expect(await byHand(id)).toMatchObject({ status: "error", error: expect.stringContaining("Not everyone who can open “Tickets” can open “Costs”") });
    expect(await textOf(kim, page)).toBe("");
    await share(costs.id, kimId);
    expect(await byHand(id)).toMatchObject({ status: "ok" });
    expect(await textOf(kim, page)).toBe("700 in 1");
  });

  it("fails too where the routine's owner can't open what it reads, without naming it", async () => {
    const { db, row } = await tickets();
    const id = await routine(db, [append(null, `{{calc.${db.view}.${db.col.Credits}.sum}}`)], onChange, kim);
    await change(kim, db, row, { Amount: 1 });
    await settle();
    expect(await lastRun(id, kim)).toMatchObject({ status: "error", error: "Step 1: The column “Customer” has an error." });
    await kim.delete(`/api/automations/${id}`);
    const formula = await routine(db, [append(null, '{{= prop("Credits")}}')], onChange, kim);
    await change(kim, db, row, { Amount: 2 });
    await settle();
    const run = await lastRun(formula, kim);
    expect(run).toMatchObject({ status: "error", error: expect.stringContaining("has an error") });
    expect(run!.error).not.toMatch(HIDDEN);
    expect(await textOf(alex, row)).toBe("");
  });

  it("holds a condition that names a row to the same rule", async () => {
    const { db, customers, customer } = await tickets();
    const page = await report();
    const id = await routine(db, [append(page, `{{calc.${db.view}.count_all}}`)], manual);
    await filterView(alex, db, [{ propertyId: db.col.Customer, operator: "contains_id", value: customer }]);
    expect(await byHand(id)).toMatchObject(refused);
    await share(customers.id, kimId);
    expect(await byHand(id)).toMatchObject({ status: "ok" });
    expect(await textOf(kim, page)).toBe("1");
  });
});

describe("steps that tell only the person they run as", () => {
  it("are those that tell nobody else and write nowhere", () => {
    const told = tell([runner], "Digest") as ButtonStep;
    const ask = (kind: string) => ({ type: "ai", output: { kind } }) as unknown as ButtonStep;
    for (const steps of [[told], [told, told], [ask("text"), told], [ask("text")]]) expect(staysWithRunner(steps), JSON.stringify(steps)).toBe(true);
    const leaving = [
      tell([runner, { kind: "users", userIds: [kimId] }], "Digest"),
      tell([{ kind: "people", propertyId: "who", fallback: "runner" }], "Digest"),
      { type: "open", url: "/page/x" },
      { type: "webhook", url: "https://hooks.example.com/" },
      append(null, "x"),
      { type: "update_row", values: {} },
    ] as unknown as ButtonStep[];
    for (const step of leaving) expect(staysWithRunner([told, step]), JSON.stringify(step)).toBe(false);
    for (const steps of [[ask("rows")], [ask("fields"), told], [told, ask("text")]]) expect(staysWithRunner(steps), JSON.stringify(steps)).toBe(false);
  });

  it("are worked out with all that person may read, and tried out the same way", async () => {
    const { db, row } = await tickets();
    const id = await routine(db, [tell([runner], "Digest", `{{= prop("Phones")}} {{calc.${db.view}.${db.col.Credits}.sum}}`)]);
    await change(kim, db, row, { Amount: 1 });
    await settle();
    expect(await lastRun(id)).toMatchObject({ status: "ok" });
    const told = () => noticesOf(alex).then((all) => all.filter((n) => n.title === "Digest").map((n) => n.excerpt));
    expect(await told()).toEqual([`${PHONE} ${CREDIT}`]);
    await alex.post(`/api/comments/notifications/read-all`);
    expect(await byHand(id, { trial: true, rowId: row })).toMatchObject({ status: "ok", outcome: { trial: true } });
    expect(await told()).toContain(`${PHONE} ${CREDIT}`);
    expect(JSON.stringify(await noticesOf(kim))).not.toMatch(HIDDEN);
  });

  it("aren't those of a trial, which only tells its owner in place of the others", async () => {
    const { db, row } = await tickets();
    const id = await routine(db, [tell([runner, { kind: "users", userIds: [kimId] }], "Digest", '{{= prop("Phones")}}')]);
    expect(await byHand(id, { trial: true, rowId: row })).toMatchObject({ ...refused, outcome: { trial: true } });
    await change(alex, db, row, { Amount: 1 });
    await settle();
    expect(await lastRun(id)).toMatchObject(refused);
    expect(JSON.stringify(await noticesOf(alex))).not.toContain(PHONE);
  });
});

describe("how a run went, which everyone who can open its database is shown", () => {
  /** All that Kim is told of the latest run but when it was and how long it took. */
  const seenByKim = async (id: string) => {
    const { status, reason, error, note, outcome } = (await lastRun(id, kim))!;
    return { status, reason, error, note, outcome };
  };
  const digest = async () => (await noticesOf(alex)).find((n) => n.title === "Digest")?.excerpt;
  /** 1 where the customer's phone number holds `guess`, else what `other` gives. */
  const guessing = (guess: string, other: string) => `if(contains(${TO_PHONE}, "${guess}"), 1, ${other})`;
  const RIGHT = PHONE.slice(0, -2);
  const WRONG = "CUSTOMER-XX";
  const OUT_OF_RANGE = 'dateAdd(now(), 10 ^ 300, "hours")';

  it("says nothing of a value that they can't open, and its owner is told what went wrong with it", async () => {
    const { db, row } = await tickets();
    // The one ticket about the customer.
    await filterView(alex, db, [{ propertyId: db.col.Customer, operator: "is_not_empty" }]);
    const failed = 'Formula “prop("Info")”: ';
    const unfit = "This calculation is not available for this column.";
    const cases: [body: string, other: string, told: string][] = [
      ['{{= prop("Info")}}', "1 / 0", `${failed}Division by zero.`],
      ['{{= prop("Info")}}', OUT_OF_RANGE, `${failed}The formula can't be worked out with these values.`],
      [`{{calc.${db.view}.${db.col.Info}.sum}}`, '"none"', unfit],
      [`{{calc.${db.view}.Info.average}}`, "true", unfit],
    ];
    for (const [body, other, told] of cases) {
      const id = await routine(db, [tell([runner], "Digest", body)]);
      for (const [guess, says] of [[RIGHT, "1"], [WRONG, told]] as const) {
        await setFormula(kim, db, "Info", guessing(guess, other));
        await change(kim, db, row, { Note: randomUUID() });
        await settle();
        expect(await seenByKim(id), `${body} ${guess}`).toEqual({ status: "ok", reason: null, error: null, note: null, outcome: { told: 1 } });
        expect(await digest(), `${body} ${guess}`).toBe(says);
      }
      await alex.delete(`/api/automations/${id}`);
    }
  });

  it("doesn't hang on a column that no step names", async () => {
    const { db, row } = await tickets();
    const steps = [[tell([runner], "Digest", '{{= prop("Amount")}}')], [setSummary(db, "Seen on {{today}}")], [setSummary(db, '{{= prop("Amount")}}')]];
    for (const [i, step] of steps.entries()) {
      const id = await routine(db, step);
      const seen = [];
      for (const [n, guess] of [RIGHT, WRONG].entries()) {
        await setFormula(kim, db, "Info", guessing(guess, OUT_OF_RANGE));
        await change(kim, db, row, { Amount: 10 * i + n });
        await settle();
        seen.push(await seenByKim(id));
      }
      expect(seen[0]).toMatchObject({ status: "ok" });
      expect(seen[1]).toEqual(seen[0]);
      await alex.delete(`/api/automations/${id}`);
    }
    // It is the error of its cells, and the rest of the database can be read.
    const res = await alex.get(`/api/databases/${db.id}`);
    expect(res.statusCode).toBe(200);
    const shown = (res.json().database.rows as { id: string; values: Record<string, unknown> }[]).find((r) => r.id === row)!;
    expect(shown.values[db.col.Info!]).toEqual({ kind: "error", value: "The formula can't be worked out with these values." });
    expect(shown.values[db.col.Note!]).toBe("NOTE");
  });

  it("is still a failure when what went wrong is open to all of them", async () => {
    const { db, row } = await tickets();
    const id = await routine(db, [tell([runner], "Digest", '{{= prop("Info")}}')]);
    await setFormula(kim, db, "Info", 'prop("Amount") / 0');
    await change(kim, db, row, { Amount: 1 });
    await settle();
    expect(await lastRun(id)).toMatchObject({ status: "error", error: 'Step 1: Formula “prop("Info")”: Division by zero.' });
    expect(await seenByKim(id)).toMatchObject({ status: "error", error: null, outcome: {} });
    expect(await digest()).toBeUndefined();
    // A calculation over what the owner can't open themselves tells them nothing of it, as before.
    const own = await routine(db, [tell([runner], "Digest", `Credits: {{calc.${db.view}.${db.col.Credits}.count_values}}`)], onChange, kim);
    await change(alex, db, row, { Amount: 2 });
    await settle();
    expect(await lastRun(own, kim)).toMatchObject({ status: "ok", error: null });
    expect(JSON.stringify(await noticesOf(kim))).not.toMatch(HIDDEN);
  });
});

describe("the steps after an AI step", () => {
  const provider: AiProvider = {
    info: () => ({ available: true, provider: "anthropic", model: "test-model", service: "anthropic", guests: false, efforts: ["default"], search: true, searchHost: null }),
    budget: () => ({ limit: 0, used: 0 }),
    complete: async () => ({ text: "Summed up.", ended: "ok" }),
    retrieve: async () => ({ sources: [], passages: [] }),
    search: async () => ({ results: [] }),
  };

  it("follow the same rule, and say why", async () => {
    expect((await admin.put("/api/admin/settings", { aiRuns: true, aiAutomations: true })).statusCode).toBe(200);
    app.aiRuns.provide(provider);
    const { db, row } = await tickets();
    const ask = { type: "ai", instructions: "Sum it up.", sources: {} };
    const id = await routine(db, [ask, setSummary(db, '{{ai.text}} {{= prop("Phones")}}')]);
    await change(kim, db, row, { Amount: 1 });
    await settle();
    expect(await lastRun(id)).toMatchObject({ status: "error", error: `Step 2: ${SHARE} ${ONLY_YOU}` });
    expect(await cell(kim, db, row, "Summary")).toBeNull();
    await alex.delete(`/api/automations/${id}`);

    const own = await routine(db, [ask, tell([runner], "Digest", '{{ai.text}} {{= prop("Phones")}}')]);
    await change(kim, db, row, { Amount: 2 });
    await settle();
    expect(await lastRun(own)).toMatchObject({ status: "ok" });
    expect(JSON.stringify(await noticesOf(alex))).toContain(`Summed up. ${PHONE}`);
  });

  it("count the readers of the database that it adds rows to, also for the titles that a later step names", async () => {
    expect((await admin.put("/api/admin/settings", { aiRuns: true, aiAutomations: true })).statusCode).toBe(200);
    app.aiRuns.provide({ ...provider, complete: async () => ({ text: JSON.stringify({ rows: [{ Word: "one" }] }), ended: "ok" }) });
    const { db, row } = await tickets({ shared: false });
    const ideas = await newDatabase("Ideas", [["Word", "text"], ["From", "text"]]);
    const list = await alex.createPage(await alex.personalWorkspace(), "List");
    await share(list, leeId);
    const collect = (values: Record<string, unknown>) => ({ type: "ai", instructions: "Collect.", sources: { row: true }, output: { kind: "rows", databaseId: ideas.id, max: 1, values: cellsOf(ideas, values) } });
    const run = async (steps: unknown[]) => {
      const id = await routine(db, steps);
      await change(alex, db, row, { Amount: Math.random() });
      await settle();
      const { error } = (await lastRun(id))!;
      await alex.delete(`/api/automations/${id}`);
      return error;
    };
    const words = async () => (await rowsOf(alex, ideas.id)).map((r) => [r.title, r.values[ideas.col.From!] ?? null]);
    expect(await run([collect({ From: '{{= prop("Phones")}}' })])).toBeNull();
    expect(await words()).toEqual([["", PHONE]]);
    expect(await run([collect({ title: '{{= prop("Phones")}}' }), append(list, "Added:\n{{ai.text}}")])).toBe(`Step 2: ${cant("List")} ${ONLY_YOU}`);
    expect(await words()).toContainEqual([PHONE, null]);
    expect(await textOf(lee, list)).toBe("");
    for (const variable of ["{{\nai.text}}", "{{ai.text\t}}", "{{\n\tcreated.title}}"]) {
      const steps = [collect({ title: '{{= prop("Phones")}}' }), append(list, `Added:\n${variable}`)];
      expect(await run(steps), JSON.stringify(variable)).toBe(`Step 2: ${cant("List")} ${ONLY_YOU}`);
    }
    expect(await textOf(lee, list)).toBe("");
    await share(ideas.id, leeId);
    const before = await words();
    expect(await run([collect({ From: '{{= prop("Phones")}}' })])).toBe(`Step 1: ${cant("Ideas")} ${ONLY_YOU}`);
    expect(await words()).toEqual(before);
  });
});

describe("a button", () => {
  it("in a column takes nothing from what not every reader of its database can open, whoever presses it", async () => {
    const { db, row, customers } = await tickets();
    const button = { kind: "column", databaseId: db.id, rowId: row, propertyId: await buttonIn(db, [setSummary(db, `{{= ${TO_PHONE}}}`)]) };
    const answer = await press(alex, button);
    expect(answer.statusCode, answer.body).toBe(403);
    // Whoever presses a button isn't told by it, so that is no way out here.
    expect(answer.json().message).toBe(`Step 1: ${SHARE}`);
    const byCalc = await press(alex, { ...button, propertyId: await buttonIn(db, [setSummary(db, `{{calc.${db.view}.${db.col.Credits}.sum}}`)]) });
    expect(byCalc.json().message).toBe(`Step 1: ${SHARE}`);
    expect(await cell(kim, db, row, "Summary")).toBeNull();
    // Opened in the presser's browser, on somebody's server.
    const opens = await press(alex, { ...button, propertyId: await buttonIn(db, [{ type: "open", url: `https://example.com/?q={{= ${TO_PHONE}}}` }]) });
    expect(opens.statusCode).toBe(403);
    // Kim, who can't open it, isn't told its name.
    const hers = await press(kim, button);
    expect(hers.statusCode).toBe(400);
    expect(hers.body).not.toMatch(HIDDEN);

    const telling = { ...button, propertyId: await buttonIn(db, [tell([runner], "Digest", `{{= ${TO_PHONE}}}`)]) };
    expect((await press(alex, telling)).statusCode).toBe(200);
    expect(JSON.stringify(await noticesOf(kim))).not.toMatch(HIDDEN);

    await share(customers.id, kimId);
    expect((await press(alex, button)).statusCode).toBe(200);
    expect(await cell(kim, db, row, "Summary")).toBe(PHONE);
  });

  it("names no database to someone who can press it and not open that", async () => {
    const { db, row, customers } = await tickets();
    const button = { kind: "column", databaseId: db.id, rowId: row, propertyId: await buttonIn(db, [setSummary(db, '{{= prop("Phones")}}')]) };
    // Lee opens this one ticket, and Customers.
    await share(row, leeId, "editor");
    await share(customers.id, leeId);
    const refusal = await press(lee, button);
    expect(refusal.statusCode).toBe(403);
    expect(refusal.json().message).toContain("Not everyone who can open “Ticket” can open “Customers”");
    expect(refusal.body).not.toContain("Tickets");
  });

  /** A page with one button in its content. */
  async function pageWithButton(page: string, steps: unknown[]) {
    const content = { type: "doc", content: [{ type: "buttonBlock", attrs: { id: "go", config: { label: "Go", steps } } }] };
    const res = await alex.put(`/api/pages/${page}/content`, { content });
    expect(res.statusCode, res.body).toBe(200);
    return { kind: "block", pageId: page, blockId: "go" };
  }

  it("in a page goes by who can open the page", async () => {
    const { db } = await tickets();
    const board = await alex.createPage(await alex.personalWorkspace(), "Board");
    const count = await pageWithButton(board, [append(board, `{{calc.${db.view}.count_all}}`)]);
    expect((await press(alex, count)).statusCode).toBe(200);
    expect(await textOf(alex, board)).toMatch(/2$/);
    await share(board, leeId);
    expect((await press(alex, count)).json().message).toBe("Step 1: Not everyone who can open “Board” can open “Tickets”, so this step can't use values from it. Share “Tickets” with them first.");
    await share(db.id, leeId);
    expect((await press(alex, count)).statusCode).toBe(200);
  });

  it("in a row's page gives that row's own values to whoever can open only that page", async () => {
    const { db, row } = await tickets();
    await share(row, leeId);
    expect((await lee.get(`/api/databases/${db.id}`)).statusCode).toBe(404);
    const own = await pageWithButton(row, [setSummary(db, '{{= prop("Info") + prop("Amount")}}')]);
    expect((await press(alex, own)).statusCode).toBe(200);
    expect(await cell(alex, db, row, "Summary")).toBe("NOTE21");
    // Another row of the database is nothing Lee can open.
    const other = await pageWithButton(row, [setSummary(db, '{{= prop("Before")}}')]);
    expect((await press(alex, other)).json().message).toContain("Not everyone who can open “Ticket” can open “Tickets”");
    // Lee may press it, and isn't told what the database is called.
    await share(row, leeId, "editor");
    const refusal = await press(lee, other);
    expect(refusal.statusCode).toBeGreaterThanOrEqual(400);
    expect(refusal.body).not.toContain("Tickets");
  });
});

const cant = (from: string, to = "Customers") => `Not everyone who can open “${from}” can open “${to}”, so this step can't use values from it. Share “${to}” with them first.`;
const linked = (from: string, to = "Customers") => `“${from}” can be opened with a public link, so this step can't use values from “${to}”. Turn the link off first.`;
const rowsOf = async (client: Client, id: string) => (await client.get(`/api/databases/${id}`)).json().database.rows as { id: string; title: string; values: Record<string, unknown> }[];
const under = (id: string) => app.db.select().from(pages).where(eq(pages.parentId, id)).all();

describe("where a step writes", () => {
  /** What Kim has for herself and lets Alex write in: a database, and a page with a list of its own. */
  async function kimsOwn() {
    const inbox = await newDatabase("Inbox", [["Word", "text"]], kim);
    const list = await kim.createPage(await kim.personalWorkspace(), "List");
    const alexId = await alex.id();
    for (const id of [inbox.id, list]) await share(id, alexId, "editor", kim);
    return { inbox, list };
  }
  type Own = Awaited<ReturnType<typeof kimsOwn>>;
  /** A step of each kind that writes there, with the title of where it does. */
  const writing = ({ inbox, list }: Own, value: string): [step: unknown, where: string][] => [
    [{ type: "add_row", databaseId: inbox.id, values: { [inbox.col.title!]: value } }, "Inbox"],
    [{ type: "add_row", databaseId: inbox.id, values: { [inbox.col.title!]: "New" }, content: value }, "Inbox"],
    [append(list, value), "List"],
    [{ type: "create_page", parentId: list, title: value, content: "", open: false }, "List"],
    [{ type: "create_page", parentId: list, title: "New", content: value, open: false }, "List"],
  ];
  const untouched = async ({ inbox, list }: Own) => {
    expect(await rowsOf(kim, inbox.id)).toEqual([]);
    expect(await textOf(kim, list)).toBe("");
    expect(under(list)).toEqual([]);
  };
  const VALUE = `{{= ${TO_PHONE}}}`;

  it("counts for a button in a copy that whoever set it up can't open", async () => {
    const { db, customers } = await tickets();
    const own = await kimsOwn();
    const steps = writing(own, VALUE);
    for (const [step] of steps) await buttonIn(db, [step]);
    const made = await alex.post(`/api/pages/${db.id}/duplicate`);
    expect(made.statusCode, made.body).toBe(200);
    const copy = made.json().page.id as string;
    for (const id of [copy, customers.id]) expect((await kim.get(`/api/databases/${id}`)).statusCode).toBe(404);
    const row = (await rowsOf(alex, copy)).find((r) => r.title === "Ticket")!.id;
    const buttons = listProperties(app.db, copy).filter((p) => p.type === "button");
    expect(buttons).toHaveLength(steps.length);
    const go = (i: number) => press(alex, { kind: "column", databaseId: copy, rowId: row, propertyId: buttons[i]!.id });
    for (const [i, [step, where]] of steps.entries()) {
      const answer = await go(i);
      expect(answer.statusCode, JSON.stringify(step)).toBe(403);
      expect(answer.json().message).toBe(`Step 1: ${cant(where)}`);
    }
    await untouched(own);
    await share(customers.id, kimId);
    for (const i of steps.keys()) expect((await go(i)).statusCode).toBe(200);
    expect((await rowsOf(kim, own.inbox.id)).map((r) => r.title).sort()).toEqual([PHONE, "New"]);
    expect(await textOf(kim, own.list)).toContain(PHONE);
  });

  it("counts for a button after whoever set it up has left the space", async () => {
    const team = (await alex.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    await alex.put(`/api/workspaces/${team}/members`, { userId: kimId, role: "editor" });
    const { db, row } = await tickets({ shared: false, workspaceId: team });
    const own = await kimsOwn();
    const byCalc = `{{calc.${db.view}.${db.col.Credits}.sum}}`;
    const steps = [...writing(own, VALUE), ...writing(own, byCalc)];
    const buttons: string[] = [];
    for (const [step] of steps) buttons.push(await buttonIn(db, [step]));
    const go = (propertyId: string) => press(alex, { kind: "column", databaseId: db.id, rowId: row, propertyId });
    expect((await go(buttons[0]!)).json().message).toBe(`Step 1: ${SHARE}`);
    expect((await kim.delete(`/api/workspaces/${team}/members/${kimId}`)).statusCode).toBe(200);
    expect((await kim.get(`/api/databases/${db.id}`)).statusCode).toBe(404);
    for (const [i, [step, where]] of steps.entries()) {
      const answer = await go(buttons[i]!);
      expect(answer.statusCode, JSON.stringify(step)).toBe(403);
      expect(answer.json().message).toBe(`Step 1: ${cant(where)}`);
    }
    await untouched(own);
  });

  it("counts for a routine whose formula somebody changed before they lost access", async () => {
    const { db, row } = await tickets();
    const own = await kimsOwn();
    const ids: [id: string, where: string][] = [];
    for (const [step, where] of writing(own, '{{= prop("Info")}}').slice(0, 4)) ids.push([await routine(db, [step]), where]);
    await setFormula(kim, db, "Info", TO_PHONE);
    expect((await alex.delete(`/api/pages/${db.id}/shares/${kimId}`)).statusCode).toBe(200);
    expect((await kim.get(`/api/databases/${db.id}`)).statusCode).toBe(404);
    await change(alex, db, row, { Amount: 1 });
    await settle();
    for (const [id, where] of ids) expect(await lastRun(id)).toMatchObject({ status: "error", error: `Step 1: ${cant(where)} ${ONLY_YOU}` });
    await untouched(own);
    // What the row holds itself goes where the steps say, as {{row.…}} does.
    await setFormula(alex, db, "Info", 'prop("Note")');
    await change(alex, db, row, { Amount: 2 });
    await settle();
    for (const [id] of ids) expect(await lastRun(id)).toMatchObject({ status: "ok" });
    expect(await textOf(kim, own.list)).toMatch(/^NOTE\n/);
  });

  it("counts the row the steps run on, published or shared by itself", async () => {
    const { db, row } = await tickets({ shared: false });
    const button = { kind: "column", databaseId: db.id, rowId: row, propertyId: await buttonIn(db, [setSummary(db, VALUE)], alex) };
    const id = await routine(db, [setSummary(db, '{{= prop("Phones")}}')]);
    const set = async (amount: number) => {
      await change(alex, db, row, { Amount: amount });
      await settle();
      return lastRun(id);
    };
    expect((await press(alex, button)).statusCode).toBe(200);
    expect(await set(1)).toMatchObject({ status: "ok" });
    await alex.patch(`/api/databases/${db.id}/rows/${row}`, { values: cellsOf(db, { Summary: "before" }) });
    await settle();

    await publish(row);
    expect((await press(alex, button)).json().message).toBe(`Step 1: ${linked("Ticket")}`);
    expect(await set(2)).toMatchObject({ status: "error", error: `Step 1: ${linked("Ticket")} ${ONLY_YOU}` });
    expect((await alex.delete(`/api/pages/${row}/public-link`)).statusCode).toBe(200);
    // Lee opens this row, and neither database.
    await share(row, leeId);
    await alex.patch(`/api/databases/${db.id}/rows/${row}`, { values: cellsOf(db, { Summary: "before" }) });
    await settle();
    expect((await press(alex, button)).json().message).toBe(`Step 1: ${cant("Ticket")}`);
    expect(await set(3)).toMatchObject({ status: "error", error: `Step 1: ${cant("Ticket")} ${ONLY_YOU}` });
    expect(await cell(alex, db, row, "Summary")).toBe("before");
    // The other row isn't open to anybody else, and other rows of the database are no other database.
    const other = (await rowsOf(alex, db.id)).find((r) => r.title === "Earlier")!.id;
    expect((await press(alex, { ...button, rowId: other })).statusCode).toBe(200);
    const own = await buttonIn(db, [setSummary(db, '{{= prop("Before").map(current.prop("Note")).join(", ")}}')], alex);
    expect((await press(alex, { ...button, propertyId: own })).statusCode).toBe(200);
    expect(await cell(alex, db, row, "Summary")).toBe("NOTE-BEFORE");
  });

  it("counts what a notice to others is about", async () => {
    const { db, row } = await tickets({ shared: false });
    await newColumn(db, "Who", "person");
    await share(row, leeId);
    await change(alex, db, row, { Who: [leeId] });
    const toWho = tell([{ kind: "people", propertyId: db.col.Who, fallback: "none" }], "Digest", '{{= prop("Phones")}}');
    const id = await routine(db, [toWho]);
    await change(alex, db, row, { Amount: 1 });
    await settle();
    expect(await lastRun(id)).toMatchObject({ status: "error", error: `Step 1: ${cant("Ticket")} ${ONLY_YOU}` });
    const button = { kind: "column", databaseId: db.id, rowId: row, propertyId: await buttonIn(db, [toWho], alex) };
    expect((await press(alex, button)).json().message).toBe(`Step 1: ${cant("Ticket")}`);
    expect((await lee.get("/api/comments/notifications")).body).not.toMatch(HIDDEN);
    await alex.delete(`/api/automations/${id}`);

    // Without a row, it is about what the steps before it wrote to: here a page that Lee opens.
    const page = await alex.createPage(await alex.personalWorkspace(), "Report");
    await share(page, leeId);
    const count = `{{calc.${db.view}.${db.col.Credits}.sum}}`;
    const weekly = await routine(db, [append(page, "Done."), tell([{ kind: "users", userIds: [leeId] }], "Digest", count)], manual);
    expect(await byHand(weekly)).toMatchObject({ status: "error", error: `Step 2: ${cant("Report")} ${ONLY_YOU}` });
    expect((await lee.get("/api/comments/notifications")).body).not.toMatch(HIDDEN);
    expect(await textOf(lee, page)).toBe("Done.");
  });

  it("is judged step by step: those before a refused one have been done, those after it are not", async () => {
    const { db, row } = await tickets({ shared: false });
    const own = await kimsOwn();
    const id = await routine(db, [setSummary(db, '{{= prop("Phones")}}'), append(own.list, '{{= prop("Phones")}}'), setSummary(db, "after")]);
    await change(alex, db, row, { Amount: 1 });
    await settle();
    expect(await lastRun(id)).toMatchObject({ status: "error", error: `Step 2: ${cant("List")} ${ONLY_YOU}`, outcome: { updated: 1 } });
    expect(await cell(alex, db, row, "Summary")).toBe(PHONE);
    await untouched(own);
    await alex.delete(`/api/automations/${id}`);
    // A calculation is worked out once for all steps, and asked about for each.
    const sum = `{{calc.${db.view}.${db.col.Credits}.sum}}`;
    const twice = await buttonIn(db, [setSummary(db, sum), append(own.list, sum)], alex);
    expect((await press(alex, { kind: "column", databaseId: db.id, rowId: row, propertyId: twice })).json().message).toBe(`Step 2: ${cant("List")}`);
    expect(await cell(alex, db, row, "Summary")).toBe(String(CREDIT));
    await untouched(own);
  });

  it("counts for a title that a later step passes on", async () => {
    const { db, row } = await tickets({ shared: false });
    const own = await kimsOwn();
    const board = await alex.createPage(await alex.personalWorkspace(), "Board");
    const go = async (steps: unknown[]) => press(alex, { kind: "column", databaseId: db.id, rowId: row, propertyId: await buttonIn(db, steps, alex) });
    const titled = (title: string) => ({ type: "create_page", parentId: board, title, content: "", open: false });
    const added = { type: "add_row", databaseId: db.id, values: { [db.col.title!]: `Sum {{calc.${db.view}.${db.col.Credits}.sum}}` } };
    for (const first of [titled(VALUE), added]) {
      expect((await go([first, append(own.list, "Made {{ Created.title }}")])).json().message).toBe(`Step 2: ${cant("List")}`);
      // By way of another title too.
      expect((await go([first, titled("On {{created.title}}"), append(own.list, "{{created.title}}")])).json().message).toBe(`Step 3: ${cant("List")}`);
    }
    await untouched(own);
    // Where it was made is no secret, and a title of its own words neither.
    expect((await go([titled(VALUE), append(own.list, "{{created.url}}")])).statusCode).toBe(200);
    expect((await go([titled(VALUE), titled("Plain"), append(own.list, "{{created.title}}")])).statusCode).toBe(200);
    expect(await textOf(kim, own.list)).toContain("Plain");
    expect(await textOf(kim, own.list)).not.toMatch(HIDDEN);
  });

  // White space around the name of a variable is no part of it (fillTemplate), a line break or a tab as little as a space.
  const spelled = (name: string) => [`{{${name}}}`, `{{\n${name}}}`, `{{\r\n\t${name}}}`, `{{${name}\t}}`, `{{ ${name}\n}}`];

  it("counts however the braces of a variable are written, with a line break or a tab in them too", async () => {
    const { db, row } = await tickets({ shared: false });
    const own = await kimsOwn();
    const board = await alex.createPage(await alex.personalWorkspace(), "Board");
    const sum = `calc.${db.view}.${db.col.Credits}.sum`;
    const titled = { type: "create_page", parentId: board, title: VALUE, content: "", open: false };
    const ways: [first: unknown, name: string][] = [
      [append(board, `{{${sum}}}`), sum],
      [titled, "created.title"],
    ];
    for (const [first, name] of ways) {
      for (const variable of spelled(name)) {
        const steps = [first, append(own.list, `Got ${variable}`)];
        const answer = await press(alex, { kind: "column", databaseId: db.id, rowId: row, propertyId: await buttonIn(db, steps, alex) });
        expect([answer.statusCode, answer.json().error, answer.json().message], JSON.stringify(variable)).toEqual([403, "beyond_readers", `Step 2: ${cant("List")}`]);
      }
    }
    // The same of a routine: by hand and without a row, or about one.
    for (const variable of spelled(sum)) {
      const id = await routine(db, [append(board, `{{${sum}}}`), append(own.list, `Got ${variable}`)], manual);
      expect(await byHand(id), JSON.stringify(variable)).toMatchObject({ status: "error", error: `Step 2: ${cant("List")} ${ONLY_YOU}` });
    }
    for (const variable of spelled("created.title")) {
      const id = await routine(db, [titled, append(own.list, `Got ${variable}`)]);
      await change(alex, db, row, { Amount: Math.random() });
      await settle();
      expect(await lastRun(id), JSON.stringify(variable)).toMatchObject({ status: "error", error: `Step 2: ${cant("List")} ${ONLY_YOU}` });
      await alex.delete(`/api/automations/${id}`);
    }
    await untouched(own);
  });

  it("leaves a variable with white space in its braces alone where its value may be written", async () => {
    const { db, row } = await tickets({ shared: false });
    const board = await alex.createPage(await alex.personalWorkspace(), "Board");
    const go = async (steps: unknown[]) => press(alex, { kind: "column", databaseId: db.id, rowId: row, propertyId: await buttonIn(db, steps, alex) });
    const sum = `calc.${db.view}.${db.col.Credits}.sum`;
    for (const variable of [`{{  ${sum}  }}`, ...spelled(sum)]) {
      const page = await alex.createPage(await alex.personalWorkspace(), "Sums");
      expect((await go([append(page, `Sum: ${variable}`)])).statusCode, JSON.stringify(variable)).toBe(200);
      expect(await textOf(alex, page), JSON.stringify(variable)).toBe(`Sum: ${CREDIT}`);
    }
    const titled = { type: "create_page", parentId: board, title: VALUE, content: "", open: false };
    for (const variable of ["{{  created.title  }}", ...spelled("created.title")]) {
      const page = await alex.createPage(await alex.personalWorkspace(), "Titles");
      expect((await go([titled, append(page, `Made ${variable}`)])).statusCode, JSON.stringify(variable)).toBe(200);
      expect(await textOf(alex, page), JSON.stringify(variable)).toBe(`Made ${PHONE}`);
    }
    // Braces that belong to no variable are text, wherever the next ones stand.
    const stray = await alex.createPage(await alex.personalWorkspace(), "Stray");
    expect((await go([{ type: "create_page", parentId: stray, title: "Open {{calc.", content: "closed }} here", open: false }])).statusCode).toBe(200);
  });

  it("takes what a cell holds as it is stored, also when a step before it wrote it there", async () => {
    const { db, row } = await tickets({ shared: false });
    const own = await kimsOwn();
    const propertyId = await buttonIn(db, [setSummary(db, VALUE), append(own.list, "{{row.Summary}}")], alex);
    expect((await press(alex, { kind: "column", databaseId: db.id, rowId: row, propertyId })).statusCode).toBe(200);
    expect(await textOf(kim, own.list)).toBe(PHONE);
  });

  it("holds for a value that comes back through the place", async () => {
    const { db, row } = await tickets({ shared: false });
    const { inbox, list } = await kimsOwn();
    // Alex links Kim's database with his: she sees neither the rows nor what is worked out from them.
    await newColumn(inbox, "Tickets", "relation", { databaseId: db.id });
    await newColumn(inbox, "Owed", "formula", { expression: 'prop("Tickets").map(current.prop("Credits")).sum()' });
    await newColumn(inbox, "Amounts", "formula", { expression: 'prop("Tickets").map(current.prop("Amount")).sum()' });
    await newRow(inbox, "Linked", { Tickets: [row] });
    const go = async (name: string) =>
      press(alex, { kind: "column", databaseId: db.id, rowId: row, propertyId: await buttonIn(db, [append(list, `{{calc.${inbox.view}.${inbox.col[name]}.sum}}`)], alex) });
    expect((await go("Owed")).json().message).toBe(`Step 1: ${cant("List")}`);
    expect(await textOf(kim, list)).toBe("");
    // The place's own cells are what its steps may write.
    expect((await go("Amounts")).statusCode).toBe(200);
    expect(await textOf(kim, list)).toBe("21");
  });

  it("leaves a step alone that writes where everyone can open what it takes from, or where the steps belong", async () => {
    const { db, row, customers } = await tickets({ shared: false });
    const report = await newDatabase("Reports", [["Word", "text"]]);
    await share(report.id, leeId);
    await share(customers.id, leeId);
    const add = (to: Made) => ({ type: "add_row", databaseId: to.id, values: { [to.col.title!]: '{{= prop("Phones")}}' }, content: `{{calc.${db.view}.${db.col.Credits}.sum}}` });
    const go = async (steps: unknown[]) => press(alex, { kind: "column", databaseId: db.id, rowId: row, propertyId: await buttonIn(db, steps, alex) });
    expect((await go([add(report), add(db), append(null, VALUE), { type: "create_page", parentId: null, title: "Digest", content: VALUE, open: false }])).statusCode).toBe(200);
    expect((await rowsOf(lee, report.id)).map((r) => r.title)).toEqual([PHONE]);
    // Into a database what is worked out from its own rows, whoever has a link to it.
    await publish(customers.id);
    const back = { type: "add_row", databaseId: customers.id, values: { [customers.col.title!]: '{{= prop("Phones")}}' } };
    expect((await go([back])).statusCode).toBe(200);
  });

  it("says nothing about a place that whoever runs the steps can't open", async () => {
    const { db, row } = await tickets({ shared: false });
    const secret = await newDatabase("Kim's secret", [], kim);
    const propertyId = await buttonIn(db, [{ type: "add_row", databaseId: secret.id, values: { [secret.col.title!]: VALUE } }], alex);
    const answer = await press(alex, { kind: "column", databaseId: db.id, rowId: row, propertyId });
    const plain = await buttonIn(db, [{ type: "add_row", databaseId: secret.id, values: { [secret.col.title!]: "Word" } }], alex);
    const same = await press(alex, { kind: "column", databaseId: db.id, rowId: row, propertyId: plain });
    expect([answer.statusCode, answer.json().message]).toEqual([same.statusCode, same.json().message]);
    expect(answer.statusCode).toBe(404);
  });

  it("changes nothing for a notice to oneself, an opened address or a webhook", async () => {
    const { db, row } = await tickets({ shared: false });
    await publish(row);
    const go = async (steps: unknown[]) => press(alex, { kind: "column", databaseId: db.id, rowId: row, propertyId: await buttonIn(db, steps, alex) });
    const opened = await go([{ type: "open", url: `https://example.com/?q=${VALUE}` }]);
    expect(opened.json().open).toContain(PHONE);
    // Not refused: there is no network here.
    expect((await go([{ type: "webhook", url: "https://hooks.example.com/", body: VALUE }])).json().error).toBe("webhook_failed");
    // Beside a step that writes, too, a notice to the owner alone is theirs.
    const id = await routine(db, [setSummary(db, "Seen"), tell([runner], "Digest", '{{= prop("Phones")}}')]);
    await change(alex, db, row, { Amount: 1 });
    await settle();
    expect(await lastRun(id)).toMatchObject({ status: "ok" });
  });

  it("stops no step of the ready-made templates: none takes from another database", async () => {
    const space = await alex.personalWorkspace();
    const all = (await alex.get("/api/gallery")).json().templates as { id: string }[];
    const builtin = all.filter(({ id }) => id.startsWith("builtin:"));
    expect(builtin.length).toBeGreaterThan(5);
    for (const { id } of builtin) expect((await alex.post("/api/gallery/use", { id, workspaceId: space })).statusCode, id).toBe(200);
    const steps: [databaseId: string, step: unknown][] = [
      ...app.db.select().from(automations).all().flatMap((a) => (a.steps as unknown[]).map((step): [string, unknown] => [a.databaseId!, step])),
      ...app.db.select().from(databaseProperties).all().flatMap((p) => ((p.config as { button?: { steps: unknown[] } }).button?.steps ?? []).map((step): [string, unknown] => [p.databaseId, step])),
    ];
    let formulas = 0;
    for (const [databaseId, step] of steps) {
      const text = JSON.stringify(step);
      expect(text).not.toMatch(/\{\{\s*calc\./i);
      for (const [, expression] of text.matchAll(FORMULA_TEMPLATE)) {
        formulas++;
        expect([...databasesBehind(app.db, databaseId, { formulas: [JSON.parse(`"${expression}"`) as string] }, () => true)], expression).toEqual([]);
      }
    }
    expect(formulas).toBeGreaterThan(0);
  });
});

describe("a public link on a page above", () => {
  /** A page, a database under it that takes from another one, and a button and a routine there. */
  async function below() {
    const above = await alex.createPage(await alex.personalWorkspace(), "Above");
    const others = await newDatabase("Others", [["Word", "text"]]);
    const db = await newDatabase("Below", [["Summary", "text"], ["Note", "text"], ["Other", "relation", { databaseId: others.id }]], alex, above);
    const row = await newRow(db, "Row", { Other: [await newRow(others, "OTHER")] });
    const propertyId = await buttonIn(db, [setSummary(db, '{{= prop("Other")}}')], alex);
    const id = await routine(db, [setSummary(db, '{{= prop("Other")}}')]);
    const link = async (settings: Record<string, unknown>, page = above) => {
      const res = await alex.put(`/api/pages/${page}/public-link`, settings);
      expect(res.statusCode, res.body).toBe(200);
      return res.json().link.token as string;
    };
    /** What the button and the routine answer: null when both write the value. */
    const refusal = async () => {
      const pressed = await press(alex, { kind: "column", databaseId: db.id, rowId: row, propertyId });
      await change(alex, db, row, { Note: randomUUID() });
      await settle();
      const run = await lastRun(id);
      expect(run!.status).toBe(pressed.statusCode === 200 ? "ok" : "error");
      if (pressed.statusCode === 200) return null;
      expect(run!.error).toBe(`${pressed.json().message} ${ONLY_YOU}`);
      return pressed.json().message as string;
    };
    /** What a visitor with the link gets of the page above and of the database. */
    const visit = async (token: string) => {
      const visitor = new Client(app);
      return [(await visitor.get(`/api/public/${token}/pages/${above}`)).statusCode, (await visitor.get(`/api/public/${token}/databases/${db.id}`)).statusCode];
    };
    return { above, db, link, refusal, visit };
  }
  const PUBLISHED = `Step 1: ${linked("Below", "Others")}`;

  it("doesn't count when it publishes that page alone, and the page doesn't show the database", async () => {
    const { above, db, link, refusal, visit } = await below();
    const token = await link({ includeSubpages: false });
    expect(await visit(token)).toEqual([200, 404]);
    expect(await refusal()).toBeNull();
    // Shown in the page, the database is a part of what is published.
    const content = { type: "doc", content: [{ type: "databaseBlock", attrs: { pageId: db.id } }] };
    expect((await alex.put(`/api/pages/${above}/content`, { content })).statusCode).toBe(200);
    expect(await visit(token)).toEqual([200, 200]);
    expect(await refusal()).toBe(PUBLISHED);
  });

  it("counts when it publishes the pages under it, and so does one on the database itself", async () => {
    const { above, db, link, refusal, visit } = await below();
    const token = await link({ includeSubpages: false });
    await link({ includeSubpages: true });
    expect(await visit(token)).toEqual([200, 200]);
    expect(await refusal()).toBe(PUBLISHED);
    await alex.delete(`/api/pages/${above}/public-link`);
    expect(await refusal()).toBeNull();
    await link({ includeSubpages: false }, db.id);
    expect(await refusal()).toBe(PUBLISHED);
  });

  it("counts with a password, and no longer once it has ended", async () => {
    const { above, db, link, refusal, visit } = await below();
    const token = await link({ password: "a-long-password", expiresAt: new Date(Date.now() + 3_600_000).toISOString() });
    expect(await visit(token)).toEqual([401, 401]);
    expect(await refusal()).toBe(PUBLISHED);
    const ended = { expiresAt: new Date(Date.now() - 1000) };
    app.db.update(publicLinks).set(ended).where(eq(publicLinks.pageId, above)).run();
    expect(await visit(token)).toEqual([410, 410]);
    expect(await refusal()).toBeNull();
    await link({}, db.id);
    expect(await refusal()).toBe(PUBLISHED);
    app.db.update(publicLinks).set(ended).where(eq(publicLinks.pageId, db.id)).run();
    expect(await refusal()).toBeNull();
  });
});

describe("a token limited to one space", () => {
  /** Team, which the token covers, with Tickets in it; Customers is in Alex's own space. */
  async function limited() {
    const team = (await alex.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    const made = await tickets({ shared: false, workspaceId: team });
    const bearer = async (...workspaceIds: string[]) =>
      ({ authorization: `Bearer ${(await alex.post("/api/tokens", { name: "Script", workspaceIds, readOnly: false, expiresInDays: null })).json().token}` });
    const token = await bearer(team);
    const script = (method: string, url: string, body?: unknown, auth = token) => new Client(app).request(method, url, body, auth);
    expect((await script("GET", `/api/databases/${made.db.id}`)).statusCode).toBe(200);
    expect((await script("GET", `/api/databases/${made.customers.id}`)).statusCode).toBe(404);
    return { ...made, script, both: await bearer(team, await alex.personalWorkspace()) };
  }
  const body = (steps: unknown[], more: Record<string, unknown> = {}) => ({ name: "Sum up", trigger: onChange, steps, ...more });
  const byToken = async (script: Awaited<ReturnType<typeof limited>>["script"], db: Made, row: string, name: string) =>
    (await script("GET", `/api/databases/${db.id}/rows/${row}`)).json().row.values[db.col[name]!] ?? null;

  it("sets up no routine that takes a value from another space", async () => {
    const { db, script, both } = await limited();
    const url = `/api/databases/${db.id}/automations`;
    await newColumn(db, "Far", "formula", { expression: 'prop("Phones") + "!"' });
    const filtered = (await alex.post(`/api/databases/${db.id}/views`, { name: "Theirs", type: "table" })).json().view.id as string;
    expect(
      (await alex.patch(`/api/databases/${db.id}/views/${filtered}`, { config: { filters: [{ propertyId: db.col.Phones, operator: "contains", value: "CUSTOMER" }] } })).statusCode,
    ).toBe(200);
    const calc = (view: string, column: string) => `{{calc.${view}.${column}}}`;
    const outside = [VALUE, '{{= prop("Customer")}}', '{{= prop("Phones")}}', '{{= prop("Far")}}', '{{= if(false, prop("Credits"), 1)}}', calc(db.view, `${db.col.Credits}.sum`), calc(filtered, "count_all")];
    const inside = ['{{= prop("Note")}}', '{{= prop("Info") + prop("Before").map(current.prop("Note")).join()}}', "{{= today()}}", "{{row.Customer}}", calc(db.view, `${db.col.Amount}.sum`), calc(db.view, "count_all")];
    const kept = (await script("POST", url, body([setSummary(db, "Seen")]))).json().automation.id as string;
    for (const text of outside) {
      const steps = [setSummary(db, "Seen"), append(null, `Now: ${text}`)];
      for (const res of [await script("POST", url, body(steps)), await script("PUT", `/api/automations/${kept}`, body(steps))]) {
        expect([res.statusCode, res.json().error], text).toEqual([404, "not_found"]);
        expect(res.body).not.toMatch(HIDDEN);
      }
      // One saved in the app, off, isn't turned on with it.
      const off = await alex.post(url, body(steps, { enabled: false }));
      expect(off.statusCode, off.body).toBe(200);
      const { id } = off.json().automation as { id: string };
      expect((await script("POST", `/api/automations/${id}/enabled`, { enabled: true })).statusCode, text).toBe(404);
      expect((await script("POST", `/api/automations/${id}/enabled`, { enabled: true }, both)).statusCode, text).toBe(200);
      expect((await script("DELETE", `/api/automations/${id}`)).statusCode).toBe(200);
    }
    for (const text of inside) expect((await script("POST", url, body([append(null, text)]))).statusCode, text).toBe(200);
    expect((await script("POST", url, body([append(null, VALUE)]), both)).statusCode).toBe(200);
  });
  const VALUE = `{{= ${TO_PHONE}}}`;

  it("sets up none either whose calculation stands after a line break or before a tab in its braces", async () => {
    const { db, script } = await limited();
    const url = `/api/databases/${db.id}/automations`;
    const kept = (await script("POST", url, body([setSummary(db, "Seen")]))).json().automation.id as string;
    const spelled = (column: string) => [`{{\ncalc.${db.view}.${column}}}`, `{{\tcalc.${db.view}.${column}}}`, `{{calc.${db.view}.${column}\t}}`, `{{ calc.${db.view}.${column} }}`];
    for (const text of spelled(`${db.col.Credits}.sum`)) {
      const steps = [append(null, `Now: ${text}`)];
      for (const res of [await script("POST", url, body(steps)), await script("PUT", `/api/automations/${kept}`, body(steps))])
        expect([res.statusCode, res.json().error], JSON.stringify(text)).toEqual([404, "not_found"]);
    }
    for (const text of spelled(`${db.col.Amount}.sum`)) expect((await script("POST", url, body([append(null, text)]))).statusCode, JSON.stringify(text)).toBe(200);
  });

  it("sets up none either that names a column as it was called before", async () => {
    const { db, script, both } = await limited();
    const url = `/api/databases/${db.id}/automations`;
    const kept = (await script("POST", url, body([setSummary(db, "Seen")]))).json().automation.id as string;
    const rename = async (column: string, name: string) => expect((await script("PATCH", `/api/databases/${db.id}/properties/${db.col[column]}`, { name })).statusCode).toBe(200);
    await rename("Phones", "Telephone");
    const steps = [setSummary(db, '{{= prop("Phones")}}')];
    for (const res of [await script("POST", url, body(steps)), await script("PUT", `/api/automations/${kept}`, body(steps))])
      expect([res.statusCode, res.json().error]).toEqual([404, "not_found"]);
    const off = (await alex.post(url, body(steps, { enabled: false }))).json().automation.id as string;
    expect((await script("POST", `/api/automations/${off}/enabled`, { enabled: true })).statusCode).toBe(404);
    expect((await script("POST", url, body(steps), both)).statusCode).toBe(200);
    // One that takes nothing from there may still be named so.
    await rename("Note", "Remark");
    expect((await script("POST", url, body([setSummary(db, '{{= prop("Note")}}')]))).statusCode).toBe(200);
  });

  it("sets up none that links rows of another space, whichever way the relation goes", async () => {
    const { db, customers, customer, script, both } = await limited();
    const url = `/api/databases/${db.id}/automations`;
    const added = async (body: Record<string, unknown>) => {
      const res = await alex.post(`/api/databases/${db.id}/properties`, { type: "relation", ...body });
      expect(res.statusCode, res.body).toBe(200);
      return res.json().property.id as string;
    };
    const ideas = await newDatabase("Ideas", [], alex, null, (await alex.get("/api/workspaces")).json().workspaces.find((w: { name: string }) => w.name === "Team").id);
    db.col.Account = await added({ name: "Account", config: { databaseId: customers.id }, twoWay: true });
    db.col.Idea = await added({ name: "Idea", config: { databaseId: ideas.id }, twoWay: true });
    const linking = (values: Record<string, string>) => [
      { type: "update_row", values: cellsOf(db, values) },
      { type: "add_row", databaseId: db.id, values: cellsOf(db, values) },
    ];
    const kept = (await script("POST", url, body([setSummary(db, "Seen")]))).json().automation.id as string;
    for (const step of [...linking({ Customer: customer }), ...linking({ Account: "{{row.Customer}}" })]) {
      for (const res of [await script("POST", url, body([step])), await script("PUT", `/api/automations/${kept}`, body([step]))])
        expect([res.statusCode, res.json().error], JSON.stringify(step)).toEqual([404, "not_found"]);
      const off = (await alex.post(url, body([step], { enabled: false }))).json().automation.id as string;
      expect((await script("POST", `/api/automations/${off}/enabled`, { enabled: true })).statusCode).toBe(404);
      expect((await script("POST", url, body([step]), both)).statusCode).toBe(200);
    }
    // One that is named and left as it is links nothing.
    for (const step of linking({ Idea: "{{row.Idea}}", Customer: " " })) expect((await script("POST", url, body([step]))).statusCode).toBe(200);
  });

  it("presses no button", async () => {
    const { db, row, script } = await limited();
    const propertyId = await buttonIn(db, [setSummary(db, VALUE)], alex);
    const res = await script("POST", "/api/buttons/run", { now: "2026-11-02T08:30", source: { kind: "column", databaseId: db.id, rowId: row, propertyId } });
    expect([res.statusCode, res.json().error]).toEqual([403, "token_not_allowed"]);
    expect(await cell(alex, db, row, "Summary")).toBeNull();
  });

  // What the check when saving can't see: columns are changed later. The steps that a person saved run with all of their rights, those
  // saved with the token within its spaces (token-spaces.test.ts).
  it("can still change a column that a routine reads: one a person saved then reads what they can open, its own one nothing", async () => {
    const { db, row, script } = await limited();
    const url = `/api/databases/${db.id}/automations`;
    const steps = [setSummary(db, '{{= prop("Info")}}')];
    for (const [save, written] of [[() => alex.post(url, body(steps)), PHONE], [() => script("POST", url, body(steps)), "before"]] as const) {
      const saved = await save();
      expect(saved.statusCode, saved.body).toBe(200);
      const info = `/api/databases/${db.id}/properties/${db.col.Info}`;
      expect((await script("PATCH", info, { config: { expression: TO_PHONE } })).statusCode).toBe(200);
      // The column itself shows it nothing.
      expect(JSON.stringify(await byToken(script, db, row, "Info"))).not.toMatch(HIDDEN);
      expect((await script("PATCH", `/api/databases/${db.id}/rows/${row}`, { values: cellsOf(db, { Amount: Math.random() }) })).statusCode).toBe(200);
      await settle();
      expect(await byToken(script, db, row, "Summary")).toBe(written);
      await alex.delete(`/api/automations/${saved.json().automation.id}`);
      expect((await script("PATCH", info, { config: { expression: 'prop("Note")' } })).statusCode).toBe(200);
      await change(alex, db, row, { Summary: "before" });
    }
  });

  it("sets up no button either that takes a value from another space once its person presses it", async () => {
    const { db, row, script, both } = await limited();
    const add = (auth?: typeof both) =>
      script("POST", `/api/databases/${db.id}/properties`, { name: "Go", type: "button", config: { button: { label: "Go", steps: [setSummary(db, VALUE)] } } }, auth);
    const refusal = await add();
    expect([refusal.statusCode, refusal.json().error]).toEqual([403, "button_out_of_scope"]);
    expect(refusal.body).not.toMatch(HIDDEN);
    expect(listProperties(app.db, db.id).some((p) => p.type === "button")).toBe(false);
    // One for both spaces reads the value itself.
    const made = await add(both);
    expect(made.statusCode, made.body).toBe(200);
    expect((await press(alex, { kind: "column", databaseId: db.id, rowId: row, propertyId: made.json().property.id })).statusCode).toBe(200);
    expect(await byToken(script, db, row, "Summary")).toBe(PHONE);
  });
});

describe("a date that no calendar holds", () => {
  it("is the error of its cell, and fails the step that writes it", async () => {
    const { db, row } = await tickets();
    const far = 'dateAdd(today(), 99999999, "years")';
    await setFormula(alex, db, "Info", far);
    const error = "The formula can't be worked out with these values.";
    expect(await cell(kim, db, row, "Info")).toEqual({ kind: "error", value: error });
    const id = await routine(db, [setSummary(db, `Far: {{= formatDate(${far}, "DD.MM.YYYY")}}`)]);
    await change(kim, db, row, { Amount: 1 });
    await settle();
    expect(await lastRun(id)).toMatchObject({ status: "error", error: expect.stringContaining(error) });
    expect(await cell(kim, db, row, "Summary")).toBeNull();
  });
});

describe("the rights that a value is read with", () => {
  it("hold by themselves: a reading that asks for more than was named fails, and leaves nothing empty", async () => {
    const { db, row, customers } = await tickets();
    const user = app.db.select().from(users).where(eq(users.name, "Alex")).get()!;
    const reach = reachOf(app.db, user, { place: db.id, page: db.id, mayTell: true });
    // As if the column had been changed after it was looked at.
    const canRead = reach.ofFormula(db.id, 'prop("Before")');
    expect(evaluateExpression(app.db, 'prop("Before")', { databaseId: db.id, id: row }, canRead)).toEqual({ kind: "list", value: ["Earlier"] });
    expect(() => evaluateExpression(app.db, 'prop("Customer")', { databaseId: db.id, id: row }, canRead)).toThrow("has an error");

    const { canRead: strict, columns } = reach.ofCalculation(db.id, [db.col.Before!]);
    expect([...columns]).toEqual([db.col.Before]);
    expect(strict(db.id)).toBe(true);
    expect(() => strict(customers.id)).toThrow("This calculation is not available");
    const properties = listProperties(app.db, db.id);
    const read = { databaseId: db.id, properties, view: undefined, conditions: {}, reader: { id: user.id, canRead: strict } };
    expect(matchingRows(app.db, { ...read, columns: properties.filter((p) => columns.has(p.id)) }).rows).toHaveLength(2);
    expect(() => matchingRows(app.db, read)).toThrow("This calculation is not available");
  });

  it("count everyone with a role, also who has no use of it now", async () => {
    const { db, customers } = await tickets();
    const [alexId, all] = [await alex.id(), () => [...readersOf(app.db, db.id).accounts].sort()];
    expect(all()).toEqual([alexId, kimId].sort());
    expect([...readersOf(app.db, customers.id).accounts]).toEqual([alexId]);
    app.db.update(users).set({ disabled: true }).where(eq(users.id, kimId)).run();
    expect(all()).toEqual([alexId, kimId].sort());
    expect(readersOf(app.db, db.id).link).toBe(false);
    await publish(db.id);
    expect(readersOf(app.db, db.id).link).toBe(true);
  });
});

describe("what stays as it was", () => {
  it("gives a row's stored cells and nothing that is worked out: no formula, no rollup, a relation as ids", async () => {
    const { db, row, customer } = await tickets();
    await routine(db, [setSummary(db, "[{{row.Info}}|{{row.Phones}}|{{row.Credits}}|{{row.Customer}}|{{row.Note}}]")]);
    await change(kim, db, row, { Amount: 1 });
    await settle();
    expect(await cell(kim, db, row, "Summary")).toBe(`[|||${customer}|NOTE]`);
  });

  it("works out what the row and its database hold themselves", async () => {
    const { db, row } = await tickets();
    await newColumn(db, "Notes before", "rollup", { relationPropertyId: db.col.Before, targetPropertyId: db.col.Note, rollupFunction: "show_original" });
    const steps = [setSummary(db, `{{= prop("Info")}} {{= prop("Notes before")}} {{= prop("Before")}} {{calc.${db.view}.${db.col.Amount}.sum}} {{= 1 + 1}}`)];
    const id = await routine(db, steps);
    await change(kim, db, row, { Amount: 21 });
    await change(kim, db, row, { Amount: 22 });
    await settle();
    expect(await lastRun(id)).toMatchObject({ status: "ok" });
    expect(await cell(kim, db, row, "Summary")).toBe("NOTE NOTE-BEFORE Earlier 24 2");
  });

  it("works out what a relation leads to where everyone can open both databases", async () => {
    const { db, row, customers } = await tickets();
    await share(customers.id, kimId);
    await filterView(kim, db, [{ propertyId: db.col.Phones, operator: "contains", value: PHONE }]);
    await routine(db, [setSummary(db, `{{= prop("Customer")}} {{= prop("Phones")}} {{calc.${db.view}.${db.col.Credits}.sum}} {{calc.${db.view}.count_all}}`)]);
    await change(kim, db, row, { Amount: 1 });
    await settle();
    expect(await cell(kim, db, row, "Summary")).toBe(`${NAME} ${PHONE} ${CREDIT} 1`);
  });
});
