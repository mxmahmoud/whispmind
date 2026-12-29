import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import type { DatabaseProperty } from "@whispmind/shared";
import { databaseProperties, pages, pageSnapshots } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/**
 * A button runs with the rights of whoever presses it. So one written with an API token may only name what the token reaches, as
 * the steps of a routine do. Alex's token covers the space Team. Tickets is there, with relations into Alex's own space.
 */

let app: FastifyInstance;
let alex: Client;
let kim: Client;
let team: string;
let own: string;
let token: string;
let both: string;
/** In Team. */
let tickets: Made;
let ideas: Made;
let page: string;
let template: string;
let row: string;
/** In Alex's own space. */
let customers: Made;
let customer: string;
let diary: string;
let privateTemplate: string;

interface Made {
  id: string;
  view: string;
  col: Record<string, string>;
}

const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  expect(res.statusCode, res.body).toBe(200);
  return res;
};
async function newDatabase(title: string, workspaceId: string, columns: [name: string, type: string, config?: object, twoWay?: boolean][] = []): Promise<Made> {
  const { id, properties, views } = ok(await alex.post("/api/databases", { workspaceId, parentId: null, title })).json().database;
  const made: Made = { id, view: views[0].id, col: { title: properties.find((p: DatabaseProperty) => p.type === "title").id } };
  for (const [name, type, config = {}, twoWay] of columns)
    made.col[name] = ok(await alex.post(`/api/databases/${id}/properties`, { name, type, config, ...(twoWay ? { twoWay } : {}) })).json().property.id;
  return made;
}
const newRow = async (db: Made, title: string, values: object = {}) => ok(await alex.post(`/api/databases/${db.id}/rows`, { title, values })).json().row.id as string;

/** A request with the token for Team alone, or with another one. */
const script = (method: string, url: string, body?: unknown, bearer = token) => new Client(app).request(method, url, body, { authorization: `Bearer ${bearer}` });
const buttonNode = (config: unknown, id: string = randomUUID()) => ({ type: "buttonBlock", attrs: { id, config } });
const docOf = (...content: object[]) => ({ type: "doc", content });
const button = (steps: unknown[], more: object = {}) => ({ label: "Go", color: "default", steps, form: null, ...more });

beforeAll(async () => {
  app = await makeApp();
  const admin = await setupAdmin(app);
  const member = (name: string) => inviteUser(app, admin, { name, email: `${name.toLowerCase()}@example.com`, password: "a-long-password", locale: "en" });
  [alex, kim] = [await member("Alex"), await member("Kim")];
  own = await alex.personalWorkspace();
  team = ok(await alex.post("/api/workspaces", { name: "Team" })).json().workspace.id;
  customers = await newDatabase("Customers", own, [["Phone", "text"]]);
  customer = await newRow(customers, "Ms Brown", { [customers.col.Phone!]: "0123-456" });
  ideas = await newDatabase("Ideas", team);
  tickets = await newDatabase("Tickets", team, [
    ["Summary", "text"],
    ["Customer", "relation", { databaseId: customers.id }],
    ["Account", "relation", { databaseId: customers.id }, true],
    ["Idea", "relation", { databaseId: ideas.id }, true],
  ]);
  tickets.col.Phones = ok(
    await alex.post(`/api/databases/${tickets.id}/properties`, {
      name: "Phones",
      type: "rollup",
      config: { relationPropertyId: tickets.col.Customer, targetPropertyId: customers.col.Phone, rollupFunction: "show_original" },
    }),
  ).json().property.id;
  row = await newRow(tickets, "Ticket", { [tickets.col.Customer!]: [customer] });
  page = await alex.createPage(team, "Board");
  diary = await alex.createPage(own, "Diary");
  [template, privateTemplate] = [await alex.createPage(team, "Minutes"), await alex.createPage(own, "Letter")];
  for (const id of [template, privateTemplate]) ok(await alex.patch(`/api/pages/${id}`, { template: true }));
  const bearer = async (...workspaceIds: string[]) => ok(await alex.post("/api/tokens", { name: "Script", workspaceIds, readOnly: false, expiresInDays: null })).json().token as string;
  [token, both] = [await bearer(team), await bearer(team, own)];
  expect((await script("GET", `/api/databases/${customers.id}`)).statusCode).toBe(404);
});
afterAll(() => app.close());

const addRow = (db: { id: string; col?: Made["col"] }, values: Record<string, string> = {}) => ({ type: "add_row", databaseId: db.id, values });
const appendTo = (pageId: string | null, content = "Hello") => ({ type: "append_page", pageId, content });
const createIn = (parentId: string | null, templateId: string | null = null, more: object = {}) => ({ type: "create_page", parentId, templateId, title: "New", ...more });
const setSummary = (text: string) => ({ type: "update_row", values: { [tickets.col.Summary!]: text } });

type Write = (steps: unknown[], bearer?: string) => Promise<{ statusCode: number; body: string }>;
const contentOf = async (id: string) => JSON.stringify(ok(await alex.get(`/api/pages/${id}/content`)).json().content);
const historyOf = (id: string) => app.db.select().from(pageSnapshots).where(eq(pageSnapshots.pageId, id)).all().length;
const allPages = () => app.db.select({ id: pages.id }).from(pages).all().length;
const columnsStored = () => JSON.stringify(app.db.select().from(databaseProperties).where(eq(databaseProperties.databaseId, tickets.id)).all());

/** Each way a token has to write a button. They nest it, too: it is looked for in all of the content. */
const WAYS: Record<string, Write> = {
  "a new page": (steps, bearer) =>
    script("POST", "/api/pages", { workspaceId: team, parentId: null, title: "Made by a script", content: docOf({ type: "paragraph" }, buttonNode(button(steps))) }, bearer),
  "a page's new content": (steps, bearer) =>
    script("PUT", `/api/pages/${page}/content`, { content: docOf({ type: "callout", attrs: { emoji: "x" }, content: [buttonNode(button(steps))] }) }, bearer),
  "content added to a page": (steps, bearer) => script("POST", `/api/pages/${page}/content`, { content: docOf(buttonNode(button([setSummary("fine")])), buttonNode(button(steps))) }, bearer),
  "a new column": (steps, bearer) => script("POST", `/api/databases/${tickets.id}/properties`, { name: `Go ${randomUUID()}`, type: "button", config: { button: button(steps) } }, bearer),
  "a column's settings": (steps, bearer) => script("PATCH", `/api/databases/${tickets.id}/properties/${tickets.col.Summary}`, { config: { button: button(steps) } }, bearer),
};
const ways = Object.entries(WAYS);
/** Those of a button with a row whose columns its formulas can read. */
const WITH_ROW: [string, Write][] = [
  ...ways.filter(([way]) => way.includes("column")),
  ["the page of a row", (steps, bearer) => script("PUT", `/api/pages/${row}/content`, { content: docOf(buttonNode(button(steps))) }, bearer)],
];

const REFUSAL = { error: "button_out_of_scope", message: "With an API token, a button can only use databases and pages in the token's spaces." };
async function refused(write: Write, step: unknown, why: string) {
  const before = [await contentOf(page), historyOf(page), await contentOf(row), historyOf(row), allPages(), columnsStored()];
  const res = await write([step]);
  expect([res.statusCode, JSON.parse(res.body)], why).toEqual([403, REFUSAL]);
  expect([await contentOf(page), historyOf(page), await contentOf(row), historyOf(row), allPages(), columnsStored()], why).toEqual(before);
}

describe("a button written with a token", () => {
  it.each(ways)("names nothing outside its spaces, in %s", async (_, write) => {
    const nowhere = randomUUID();
    const steps: [string, unknown][] = [
      ["a row elsewhere", addRow(customers)],
      ["a row nowhere", addRow({ id: nowhere })],
      ["text elsewhere", appendTo(diary)],
      ["text nowhere", appendTo(nowhere)],
      ["a page elsewhere", createIn(diary)],
      ["a page nowhere", createIn(nowhere)],
      ["a template elsewhere", createIn(page, privateTemplate)],
      ["a template nowhere", createIn(page, nowhere)],
      ["a calculation elsewhere", appendTo(null, `{{calc.${customers.view}.count_all}}`)],
      ["a calculation nowhere", appendTo(null, `{{calc.${nowhere}.count_all}}`)],
      ["a calculation over a relation", { type: "webhook", url: "https://hooks.example.com/", body: `{{calc.${tickets.view}.${tickets.col.Phones}.count_values}}` }],
      ["a calculation after a line break", appendTo(null, `{{\ncalc.${customers.view}.count_all}}`)],
      ["a calculation before a tab", createIn(null, null, { title: `{{calc.${customers.view}.count_all\t}}` })],
      ["a linked row elsewhere", addRow(tickets, { [tickets.col.Customer!]: customer })],
      ["a row linked both ways elsewhere", addRow(tickets, { [tickets.col.Account!]: "{{form.Who}}" })],
    ];
    for (const [why, step] of steps) await refused(write, step, why);
  });

  // The settings of a column are read as a whole before anything is asked about them.
  it.each(ways.filter(([way]) => !way.includes("column")))("holds no step that can't be read, in %s: nobody can say where it leads once a later version reads it", async (_, write) => {
    await refused(write, { type: "add_rows", databaseId: customers.id }, "of an unknown kind");
    await refused(write, { type: "ai", instructions: "Look", output: { kind: "rows", databaseId: customers.id } }, "of routines");
    await refused(write, null, "nothing");
    // Without steps, there is nothing to hold.
    for (const config of [null, undefined, {}]) ok(await script("POST", `/api/pages/${page}/content`, { content: docOf(buttonNode(config)) }));
  });

  it("is refused with the place of what no app could read in its settings", async () => {
    const question = (more: object) => button([], { label: "Book", form: { title: "", fields: [{ id: "f1", label: "Nights", type: "number", ...more }] } });
    const wrong: [unknown, string][] = [
      [question({ type: "telepathy" }), 'button "Book": form.fields.0.type: '],
      [question({ label: "" }), 'button "Book": form.fields.0.label: '],
      [question({ label: undefined }), 'button "Book": form.fields.0.label: '],
      [button([], { color: "beige" }), 'button "Go": color: '],
      [{ steps: "x" }, "button: steps: "],
      ["x", "button: "],
    ];
    const before = [await contentOf(page), historyOf(page), allPages()];
    for (const [config, place] of wrong) {
      const content = docOf({ type: "callout", attrs: { emoji: "x" }, content: [buttonNode(config)] });
      for (const [method, url, more] of [["PUT", `/api/pages/${page}/content`, {}], ["POST", `/api/pages/${page}/content`, {}], ["POST", "/api/pages", { workspaceId: team, parentId: null, title: "New" }]] as const) {
        const res = await script(method, url, { ...more, content });
        expect([res.statusCode, res.json().error], place).toEqual([400, "bad_content"]);
        expect(res.json().message).toContain(`Content refused: ${place}`);
      }
    }
    expect([await contentOf(page), historyOf(page), allPages()]).toEqual(before);
    for (const config of [question({}), null]) ok(await script("POST", `/api/pages/${page}/content`, { content: docOf(buttonNode(config)) }));
  });

  it.each(WITH_ROW)("reads nothing outside its spaces by a formula, in %s", async (_, write) => {
    const formulas = ['{{= prop("Customer")}}', '{{= prop("Phones")}}', '{{= prop("Customer").map(current.prop("Phone")).join()}}', '{{= if(false, prop("Phones"), 1)}}'];
    for (const text of [...formulas, formulas[1]!.replace("{{", "{{\n"), formulas[1]!.replace("{{", "{{\t")]) await refused(write, setSummary(text), JSON.stringify(text));
    await refused(write, { type: "update_row", values: { [tickets.col.Customer!]: customer } }, "a linked row");
    await refused(write, { type: "update_row", values: { [tickets.col.Account!]: "x" } }, "a row linked both ways");
    for (const text of ['{{= prop("Summary")}}', '{{= prop("Idea")}}', "{{= today()}}", "{{row.Customer}}"]) ok(await write([setSummary(text)]));
  });

  it.each(WITH_ROW)("reads nothing outside them either by a name that a column had before, in %s", async (_, write) => {
    const rename = async (column: string, name: string) => ok(await script("PATCH", `/api/databases/${tickets.id}/properties/${tickets.col[column]}`, { name }));
    try {
      for (const name of ["Telephone", "Tel."]) await rename("Phones", name);
      await rename("Customer", "Client");
      await rename("Idea", "Thought");
      for (const text of ['{{= prop("Phones")}}', '{{= prop("Telephone")}}', '{{= prop("Customer").map(current.prop("Phone")).join()}}']) await refused(write, setSummary(text), text);
      // Inside, they go on working. And a name that another column has now is that column's.
      ok(await write([setSummary('{{= prop("Idea")}}')]));
      await rename("Summary", "Phones");
      ok(await write([setSummary('{{= prop("Phones")}}')]));
    } finally {
      for (const name of ["Summary", "Phones", "Customer", "Idea"]) await rename(name, name);
    }
  });

  it("is refused before any columns are read, however many steps it has", async () => {
    const steps = Array.from({ length: 2000 }, () => addRow({ id: randomUUID() }));
    const asked = vi.spyOn(app.db, "select");
    try {
      for (const [way, write] of ways.slice(0, 3)) {
        asked.mockClear();
        expect((await write(steps)).statusCode, way).toBe(403);
        expect(asked.mock.calls.length, way).toBeLessThan(200);
      }
    } finally {
      asked.mockRestore();
    }
  });

  it.each([...ways, WITH_ROW.at(-1)!])("goes everywhere in its spaces, in %s", async (_, write) => {
    const steps = [
      addRow(ideas, { [ideas.col.title!]: "{{form.Idea}}" }),
      addRow(tickets, { [tickets.col.Idea!]: "x", [tickets.col.Customer!]: " " }),
      { type: "update_row", values: { [tickets.col.Idea!]: "x" } },
      appendTo(page, `{{calc.${tickets.view}.count_all}} {{calc.nothing}} {{ not a variable`),
      appendTo(null),
      createIn(page, template),
      { type: "open", url: "https://example.com/" },
      { type: "webhook", url: "https://hooks.example.com/{{today}}" },
    ];
    ok(await write(steps));
    ok(await write([]));
    // A token for both spaces, too.
    ok(await write([addRow(customers), appendTo(diary), addRow(tickets, { [tickets.col.Account!]: customer })], both));
  });

  it("has no row to read in a page that is none: a formula there takes from no database", async () => {
    const made = ok(await WAYS["a new page"]!([appendTo(null, 'Phone: {{= prop("Phones")}}')])).body;
    const { id } = JSON.parse(made).page as { id: string };
    const { content } = ok(await alex.get(`/api/pages/${id}/content`)).json();
    const blockId = content.content.find((n: { type: string }) => n.type === "buttonBlock").attrs.id;
    const pressed = await alex.post("/api/buttons/run", { now: "2026-11-02T08:30", source: { kind: "block", pageId: id, blockId } });
    expect([pressed.statusCode, pressed.json().error]).toEqual([400, "bad_formula"]);
    expect(await contentOf(id)).not.toContain("0123-456");
  });

  it("takes the right to edit where a relation goes both ways", async () => {
    // Kim reads Team and edits Tickets in it: a link from there would change the rows of Ideas.
    const userId = await kim.id();
    ok(await alex.put(`/api/workspaces/${team}/members`, { userId, role: "viewer" }));
    ok(await alex.put(`/api/pages/${tickets.id}/shares`, { userId, role: "editor" }));
    const inTeam = ok(await kim.post("/api/tokens", { name: "Script", workspaceIds: [team], readOnly: false, expiresInDays: null })).json().token as string;
    const write = (step: unknown) => WAYS["a new column"]!([step], inTeam);
    expect(JSON.parse((await write({ type: "update_row", values: { [tickets.col.Idea!]: "x" } })).body)).toEqual(REFUSAL);
    ok(await write(setSummary("fine")));
  });
});

describe("a button that a person set up", () => {
  const theirs = () => [addRow(customers, { [customers.col.title!]: "{{form.Who}}" }), { ...createIn(diary, privateTemplate), content: `{{calc.${customers.view}.count_all}}` }];
  const form = { title: "Who", fields: [{ id: "f1", label: "Who", type: "text", required: true }] };

  it("may be written back with the page it is in, also with another label, color and form", async () => {
    const id = await alex.createPage(team, "Office");
    const unfinished = button([addRow({ id: "" })]);
    ok(await alex.put(`/api/pages/${id}/content`, { content: docOf(buttonNode(button(theirs(), { form }), "b1"), buttonNode(unfinished, "b2")) }));
    const put = (content: unknown, to = id) => script("PUT", `/api/pages/${to}/content`, { content });
    const read = async () => ok(await script("GET", `/api/pages/${id}/content`)).json().content;
    ok(await put(await read()));
    const { content } = await read();
    expect(content[0].attrs.config.steps).toMatchObject(theirs());
    ok(await put(docOf({ type: "paragraph" }, buttonNode(button(theirs(), { label: "Add", color: "green", form: { ...form, title: "Whom" } }), "b1"), content[1])));
    // Without what the server fills in, and with its keys in another order.
    const reversed = theirs().map((step) => ({ open: false, ...Object.fromEntries(Object.entries(step).reverse()) }));
    ok(await script("POST", `/api/pages/${id}/content`, { content: docOf(buttonNode({ steps: reversed })) }));

    const history = historyOf(id);
    const now = await contentOf(id);
    for (const changed of [[...theirs(), setSummary("x")], [...theirs()].reverse(), theirs().slice(1), [addRow({ id: " " })]]) {
      const res = await put(docOf(buttonNode(button(changed), "b1")));
      expect([res.statusCode, res.json()], JSON.stringify(changed)).toEqual([403, REFUSAL]);
    }
    expect([await contentOf(id), historyOf(id)]).toEqual([now, history]);
    // Another page has none of it.
    expect((await put(docOf(buttonNode(button(theirs()), "b1")), page)).json()).toEqual(REFUSAL);
    expect((await script("POST", "/api/pages", { workspaceId: team, parentId: id, title: "Copy", content: await read() })).json()).toEqual(REFUSAL);
  });

  it("may be written back also when no app can read it, but is nothing to make another of", async () => {
    const id = await alex.createPage(team, "Later");
    const unread = (label: string) => button([], { label, form: { title: "", fields: [{ id: "f1", label: "Who", type: "telepathy" }] } });
    // Nobody is in the way of a person in the app: blocks that are moved to another page come this way.
    ok(await alex.put(`/api/pages/${id}/content`, { content: docOf(buttonNode(unread("Ask"), "b1"), { type: "paragraph" }) }));
    const { content } = ok(await script("GET", `/api/pages/${id}/content`)).json().content;
    const put = (...blocks: object[]) => script("PUT", `/api/pages/${id}/content`, { content: docOf(...blocks) });
    ok(await put({ type: "paragraph", content: [{ type: "text", text: "New" }] }, ...content));
    ok(await put({ type: "callout", attrs: { emoji: "x" }, content: [content[0]] }));
    expect(await contentOf(id)).toContain("telepathy");
    const now = await contentOf(id);
    expect((await put(buttonNode(unread("Ask them"), "b1"))).json()).toMatchObject({ error: "bad_content" });
    expect((await script("PUT", `/api/pages/${page}/content`, { content: docOf(content[0]) })).json()).toMatchObject({ error: "bad_content" });
    expect(await contentOf(id)).toBe(now);
  });

  it("stays out of reach in a block that was moved into a column with other steps", async () => {
    const id = await alex.createPage(team, "Moved");
    ok(await alex.put(`/api/pages/${id}/content`, { content: docOf(buttonNode(button(theirs(), { form }), "b1")) }));
    const { content } = ok(await script("GET", `/api/pages/${id}/content`)).json().content;
    const inColumns = (block: object) => script("PUT", `/api/pages/${id}/content`, { content: docOf({ type: "columns", content: [{ type: "column", content: [block] }, { type: "column", content: [{ type: "paragraph" }] }] }) });
    const before = [await contentOf(id), historyOf(id)];
    const { attrs } = content[0];
    const res = await inColumns({ type: "buttonBlock", attrs: { ...attrs, config: { ...attrs.config, steps: [...attrs.config.steps, appendTo(diary)] } } });
    expect([res.statusCode, res.json()]).toEqual([403, REFUSAL]);
    expect([await contentOf(id), historyOf(id)]).toEqual(before);
    ok(await inColumns(content[0]));
    expect(await contentOf(id)).toContain('"column"');
  });

  it("may be written back with the column it is", async () => {
    const steps = [...theirs(), setSummary('{{= prop("Phones")}}')];
    const made = ok(await alex.post(`/api/databases/${tickets.id}/properties`, { name: "Office", type: "button", config: { button: button(steps) } })).json().property as DatabaseProperty;
    const url = `/api/databases/${tickets.id}/properties`;
    ok(await script("PATCH", `${url}/${made.id}`, { config: made.config }));
    ok(await script("PATCH", `${url}/${made.id}`, { name: "Desk", config: { button: { ...made.config.button, label: "Add", color: "red", form } } }));
    ok(await script("PATCH", `${url}/${made.id}`, { name: "Desk 2" }));
    expect((await script("PATCH", `${url}/${made.id}`, { config: { button: button([...steps, appendTo(diary)]) } })).json()).toEqual(REFUSAL);
    expect((await script("PATCH", `${url}/${tickets.col.Summary}`, { config: { button: button(steps) } })).json()).toEqual(REFUSAL);
    expect((await script("POST", url, { name: "Again", type: "button", config: { button: button(steps) } })).json()).toEqual(REFUSAL);
    const { config } = app.db.select().from(databaseProperties).where(eq(databaseProperties.id, made.id)).get()!;
    expect(config).toMatchObject({ button: { label: "Add", steps } });
  });

  it("may be written back with the column also when it notifies people, whom a token can't choose", async () => {
    const tell = { type: "notify", to: [{ kind: "users", userIds: [await kim.id()] }], title: "For {{form.Who}}" };
    const steps = [setSummary("Told"), tell];
    const url = `/api/databases/${tickets.id}/properties`;
    const { id, config } = ok(await alex.post(url, { name: "Tell", type: "button", config: { button: button(steps, { form }) } })).json().property as DatabaseProperty;
    ok(await script("PATCH", `${url}/${id}`, { config }));
    ok(await script("PATCH", `${url}/${id}`, { config: { button: button(steps, { label: "Tell them", color: "green" }) } }));
    const stored = () => app.db.select().from(databaseProperties).where(eq(databaseProperties.id, id)).get()!.config;
    expect(stored()).toMatchObject({ button: { label: "Tell them", color: "green", form: null, steps } });
    const before = JSON.stringify(stored());
    const refusal = { error: "notify_token" };
    for (const changed of [[tell], [...steps, setSummary("More")], [steps[0], { ...tell, title: "Else" }], [steps[0], { ...tell, to: [{ kind: "users", userIds: [await alex.id()] }] }]])
      expect((await script("PATCH", `${url}/${id}`, { config: { button: button(changed) } })).json(), JSON.stringify(changed)).toMatchObject(refusal);
    // Another column doesn't have them.
    expect((await script("PATCH", `${url}/${tickets.col.Summary}`, { config: { button: button(steps) } })).json()).toMatchObject(refusal);
    expect((await script("POST", url, { name: "Again", type: "button", config: { button: button(steps) } })).json()).toMatchObject(refusal);
    expect(JSON.stringify(stored())).toBe(before);
  });

  it("goes where they like without a token", async () => {
    const id = await alex.createPage(team, "Own");
    ok(await alex.put(`/api/pages/${id}/content`, { content: docOf(buttonNode(button(theirs()))) }));
    ok(await alex.post(`/api/pages/${id}/content`, { content: docOf(buttonNode(button([addRow({ id: randomUUID() }), { type: "unknown" }]))) }));
    ok(await alex.post("/api/pages", { workspaceId: team, parentId: null, title: "Another", content: docOf(buttonNode(button(theirs()))) }));
  });
});
