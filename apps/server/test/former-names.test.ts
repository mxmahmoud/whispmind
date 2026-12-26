import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { and, eq } from "drizzle-orm";
import { type ButtonConfigInput } from "@whispmind/shared";
import { readContent } from "../src/collab.js";
import { automationRuns, automations, formerColumnNames, pages } from "../src/db/schema.js";
import { currentNames, FORMER_NAMES_KEPT, namedIn, renameStepReferences } from "../src/property-conversion.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// A button in the text of a page names the columns by the names they had when it was written: no rename changes a page.

let app: FastifyInstance;
let boris: Client;
let ws: string;
const NOW = "2026-11-02T08:30";
const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  expect(res.statusCode, res.body).toBe(200);
  return res;
};

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  ws = await boris.personalWorkspace();
});
afterEach(() => app.close());

type Property = { id: string; name: string; type: string; formerNames?: string[] };
const propertiesOf = async (db: string) => ok(await boris.get(`/api/databases/${db}`)).json().database.properties as Property[];
async function makeDb(title: string) {
  const d = ok(await boris.post("/api/databases", { workspaceId: ws, parentId: null, title })).json().database;
  return { id: d.id as string, title: d.properties.find((p: Property) => p.type === "title").id as string };
}
const column = async (db: string, name: string, type = "text", config: object = {}) =>
  ok(await boris.post(`/api/databases/${db}/properties`, { name, type, config })).json().property.id as string;
const rename = async (db: string, id: string, name: string) => ok(await boris.patch(`/api/databases/${db}/properties/${id}`, { name }));
const addRow = async (db: string, title: string, values: object = {}) => ok(await boris.post(`/api/databases/${db}/rows`, { title, values })).json().row.id as string;
/** Puts a button in the text of a page or a row. */
const putButton = async (page: string, config: ButtonConfigInput) =>
  ok(await boris.put(`/api/pages/${page}/content`, { content: { type: "doc", content: [{ type: "buttonBlock", attrs: { id: "btn-1", config: { label: "Go", ...config } } }] } }));
/** Presses the button of a page: a copy of it has another id. */
const click = async (page: string, more: object = {}) => {
  const [, blockId] = /"type":"buttonBlock","attrs":\{"id":"([^"]+)"/.exec(JSON.stringify(readContent(app.collab, app.db, page)))!;
  return boris.post("/api/buttons/run", { source: { kind: "block", pageId: page, blockId }, now: NOW, ...more });
};
const cell = async (db: string, row: string, property: string) => ok(await boris.get(`/api/databases/${db}/rows/${row}`)).json().row.values[property];

describe("a button in a row's page, after a column got another name", () => {
  /** A database with a row whose page has a button that writes a text into "Note". */
  async function orders(text: string) {
    const db = await makeDb("Orders");
    const amount = await column(db.id, "Amount", "number");
    const note = await column(db.id, "Note");
    const row = await addRow(db.id, "Paper", { [amount]: 12 });
    await putButton(row, { steps: [{ type: "update_row", values: { [note]: text } }] });
    const noted = async () => {
      const res = ok(await click(row));
      return { note: await cell(db.id, row, note), notes: res.json().notes };
    };
    return { db, amount, note, row, noted };
  }
  const BOTH = '{{ ROW.amount }} / {{= prop("Amount") * 2}}';

  it("writes its value, by name and in a calculation, and leaves the page as it is", async () => {
    const { db, amount, row, noted } = await orders(BOTH);
    await rename(db.id, amount, "Sum");
    expect(await noted()).toEqual({ note: "12 / 24", notes: undefined });
    expect(JSON.stringify(ok(await boris.get(`/api/pages/${row}/content`)).json())).not.toContain("Sum");
    expect((await propertiesOf(db.id)).filter((p) => "formerNames" in p)).toMatchObject([{ id: amount, name: "Sum", formerNames: ["Amount"] }]);
  });

  it("also renamed twice, and back, and to a name that can't be written in a text", async () => {
    const { db, amount, noted } = await orders(BOTH);
    await rename(db.id, amount, "Sum");
    await rename(db.id, amount, "Total");
    expect((await noted()).note).toBe("12 / 24");
    expect((await propertiesOf(db.id)).find((p) => p.id === amount)!.formerNames).toEqual(["Sum", "Amount"]);
    await rename(db.id, amount, "Amount");
    expect((await noted()).note).toBe("12 / 24");
    // The name it has now isn't one of before.
    expect((await propertiesOf(db.id)).find((p) => p.id === amount)!.formerNames).toEqual(["Total", "Sum"]);
    await rename(db.id, amount, "Url");
    expect((await noted()).note).toBe("12 / 24");
  });

  it("reads the column that has the name now, when another one got it since", async () => {
    const { db, amount, noted } = await orders(BOTH);
    await rename(db.id, amount, "Sum");
    const other = await column(db.id, "Amount", "number");
    expect((await noted()).note).toBe("/ 0");
    // Of two that had it, the one renamed last.
    await rename(db.id, other, "Other");
    expect((await noted()).note).toBe("/ 0");
    ok(await boris.request("DELETE", `/api/databases/${db.id}/properties/${other}`));
    expect((await noted()).note).toBe("12 / 24");
  });

  it("keeps the last names only", async () => {
    const { db, amount, noted } = await orders("{{row.Amount}}{{row.title}}");
    for (let i = 1; i <= FORMER_NAMES_KEPT; i++) await rename(db.id, amount, `Name ${i}`);
    expect((await noted()).note).toBe("12Paper");
    await rename(db.id, amount, "One too many");
    expect(app.db.select().from(formerColumnNames).all()).toHaveLength(FORMER_NAMES_KEPT);
    expect(await noted()).toEqual({ note: "Paper", notes: ["« Amount » n'existe plus : sa place est restée vide.".replace(/(?<=«) | (?=[»:])/g, "\u00a0")] });
  });

  it("says once what a column that was deleted, or an answer that isn't asked any more, left empty", async () => {
    const { db, amount, note, row } = await orders("");
    await putButton(row, {
      form: { title: "", fields: [{ id: "f1", label: "Who", type: "text", required: false }] },
      steps: [
        { type: "update_row", values: { [note]: "{{row.Amount}}{{form.Whom}}{{form.Who}}{{row.title}}" } },
        { type: "append_page", pageId: null, content: "{{row.amount}}!" },
      ],
    });
    ok(await boris.request("DELETE", `/api/databases/${db.id}/properties/${amount}`));
    const { notes } = ok(await click(row, { form: { f1: "Alex" } })).json();
    expect(notes).toHaveLength(2);
    expect(notes[0]).toContain("Amount");
    expect(notes[1]).toContain("Whom");
    expect(await cell(db.id, row, note)).toBe("AlexPaper");
  });

  it("works from a row template, and in a copy of the database", async () => {
    const { db, amount, note } = await orders("");
    const template = ok(await boris.post(`/api/databases/${db.id}/templates`)).json().template.id as string;
    await putButton(template, { steps: [{ type: "update_row", values: { [note]: BOTH } }] });
    await rename(db.id, amount, "Sum");
    const row = ok(await boris.post(`/api/databases/${db.id}/rows`, { title: "Ink", values: { [amount]: 3 }, templateId: template })).json().row.id as string;
    ok(await click(row));
    expect(await cell(db.id, row, note)).toBe("3 / 6");

    const copy = ok(await boris.post(`/api/pages/${db.id}/duplicate`)).json().page.id as string;
    const columns = await propertiesOf(copy);
    const [sum, noteThere] = ["Sum", "Note"].map((name) => columns.find((p) => p.name === name)!);
    expect(sum!.formerNames).toEqual(["Amount"]);
    const there = (ok(await boris.post(`/api/databases/${copy}/query`, {})).json().rows as { id: string; title: string }[]).find((r) => r.title === "Ink")!;
    ok(await boris.patch(`/api/databases/${copy}/rows/${there.id}`, { values: { [sum!.id]: 5 } }));
    ok(await click(there.id));
    expect(await cell(copy, there.id, noteThere!.id)).toBe("5 / 10");
  });
});

describe("a name of before", () => {
  const nameOf = (answer: { body: string }) => answer.body.includes("Private word");
  const invite = (name: string) => inviteUser(app, boris, { name, email: `${name.toLowerCase()}@example.com`, password: "a-long-password-1" });

  it("is told to those who may edit the database, and to nobody else", async () => {
    const db = await makeDb("Orders");
    const note = await column(db.id, "Private word");
    await rename(db.id, note, "Note");
    const ada = await invite("Ada");
    const share = async (role: string) => ok(await boris.put(`/api/pages/${db.id}/shares`, { userId: await ada.id(), role }));
    let etag = "";
    for (const [role, told] of [["viewer", false], ["commenter", false], ["editor", true], ["viewer", false]] as const) {
      await share(role);
      // The answer she has isn't good any more once she has other rights.
      const res = ok(await ada.request("GET", `/api/databases/${db.id}`, undefined, { "if-none-match": etag }));
      expect(nameOf(res), role).toBe(told);
      etag = res.headers.etag as string;
    }
  });

  it("isn't told by way of a copy either, unless a button in it names the column so", async () => {
    const team = ok(await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    const template = await boris.createPage(team, "Plan");
    ok(await boris.patch(`/api/pages/${template}`, { template: true }));
    const db = ok(await boris.post("/api/databases", { workspaceId: team, parentId: template, title: "Orders" })).json().database.id as string;
    for (const old of ["Private word", "Amount"]) await rename(db, await column(db, old), `${old.slice(0, 1)} now`);
    const row = await addRow(db, "Paper");
    await putButton(row, { steps: [{ type: "append_page", pageId: null, content: '{{= prop("Amount")}}' }] });
    const ada = await invite("Ada");
    ok(await boris.put(`/api/pages/${template}/shares`, { userId: await ada.id(), role: "viewer" }));
    const copyBy = async (who: Client) => {
      const page = await who.createPage(await who.personalWorkspace(), "Mine");
      ok(await who.post(`/api/pages/${page}/apply-template`, { templateId: template }));
      const { id } = app.db.select({ id: pages.id }).from(pages).where(and(eq(pages.parentId, page), eq(pages.kind, "database"))).get()!;
      return (ok(await who.get(`/api/databases/${id}`)).json().database.properties as Property[]).flatMap((p) => p.formerNames ?? []).sort();
    };
    expect(await copyBy(ada)).toEqual(["Amount"]);
    expect(await copyBy(boris)).toEqual(["Amount", "Private word"]);
  });

  it("is looked for in steps and pages however it is written there", () => {
    const written = namedIn([{ a: "{{ ROW.Amount }}", b: '{{= prop("Size 5\\"") + prop(\'a\\\\b\') + prop("\\Kind") }}', c: "{{row.ΟΔΟΣ}} Sum" }]);
    for (const name of ["amount", 'Size 5"', "a\\b", "Kind", "οδοσ"]) expect(written(name), name).toBe(true);
    for (const name of ["Sum", "Size", "mount"]) expect(written(name), name).toBe(false);
  });
});

it("tells a routine's owner in its history what stayed empty, and leaves its steps as they are", async () => {
  const db = await makeDb("Orders");
  const amount = await column(db.id, "Amount", "number");
  const steps = [{ type: "notify", to: [{ kind: "runner" }], title: "{{row.title}}: {{row.Amount}}" }];
  const { id } = ok(await boris.post(`/api/databases/${db.id}/automations`, { name: "R", enabled: true, trigger: { type: "row_added" }, steps })).json().automation;
  const last = () => app.db.select().from(automationRuns).where(eq(automationRuns.automationId, id)).all().at(-1)!;
  await addRow(db.id, "Paper", { [amount]: 2 });
  await app.automations.idle();
  expect(last()).toMatchObject({ status: "ok", error: null });
  ok(await boris.request("DELETE", `/api/databases/${db.id}/properties/${amount}`));
  await addRow(db.id, "Ink");
  await app.automations.idle();
  expect(last()).toMatchObject({ status: "ok", error: expect.stringContaining("Amount") });
  expect(app.db.select().from(automations).where(eq(automations.id, id)).get()!.steps).toEqual(steps);
});

it("says nothing to somebody without an account", async () => {
  const db = await makeDb("Ideas");
  const page = await boris.createPage(ws, "Form");
  await putButton(page, {
    form: { title: "F", fields: [{ id: "f1", label: "Idea", type: "text", required: false }] },
    steps: [{ type: "add_row", databaseId: db.id, values: { [db.title]: "{{form.Idea}}{{form.Old secret}}" } }],
  });
  const { token } = ok(await boris.put("/api/buttons/public-link", { pageId: page, blockId: "btn-1" })).json().link;
  const res = ok(await new Client(app).post(`/api/forms/${token}`, { now: NOW, form: { f1: "Picnic" } }));
  expect(res.body).not.toContain("secret");
  // Whoever is signed in and presses the button is told.
  expect(ok(await click(page, { form: { f1: "Walk" } })).body).toContain("Old secret");
});

it("doesn't let what a stranger wrote choose a webhook's address by a name of before", async () => {
  const seen: string[] = [];
  const server = http.createServer((req, res) => {
    req.resume();
    req.on("end", () => (seen.push(req.url!), res.end("ok")));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  try {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    ok(await boris.put("/api/admin/settings", { webhookPrivateNetworks: true }));
    const db = await makeDb("Orders");
    const target = await column(db.id, "Target");
    const { token } = ok(await boris.put(`/api/databases/${db.id}/form`, { config: { questions: [{ propertyId: db.title }, { propertyId: target }] } })).json().form;
    ok(await new Client(app).post(`/api/database-forms/${token}`, { now: NOW, answers: { [db.title]: "x", [target]: `${base}/chosen` } }));
    ok(await new Client(app).post(`/api/database-forms/${token}`, { now: NOW, answers: { [db.title]: "y", [target]: "../up?all=1" } }));
    const rows = ok(await boris.post(`/api/databases/${db.id}/query`, {})).json().rows as { id: string; title: string }[];
    const [whole, part] = ["x", "y"].map((title) => rows.find((r) => r.title === title)!.id) as [string, string];
    await rename(db.id, target, "Place");
    for (const url of ["{{row.Target}}", '{{= prop("Target")}}']) {
      await putButton(whole, { steps: [{ type: "webhook", url }] });
      const refused = await click(whole);
      expect([refused.statusCode, refused.json().error], url).toEqual([400, "bad_url"]);
      await putButton(part, { steps: [{ type: "webhook", url: `${base}/hook/${url}` }] });
      ok(await click(part));
    }
    expect(seen).toEqual(["/hook/..%2Fup%3Fall%3D1", "/hook/..%2Fup%3Fall%3D1"]);
  } finally {
    await new Promise<void>((done) => server.close(() => done()));
  }
});

it("answers a database that didn't change with 304, and with its columns once one was renamed", async () => {
  const db = await makeDb("Orders");
  const amount = await column(db.id, "Amount", "number");
  const { etag } = ok(await boris.get(`/api/databases/${db.id}`)).headers as { etag: string };
  expect((await boris.request("GET", `/api/databases/${db.id}`, undefined, { "if-none-match": etag })).statusCode).toBe(304);
  await rename(db.id, amount, "Sum");
  const res = ok(await boris.request("GET", `/api/databases/${db.id}`, undefined, { "if-none-match": etag }));
  expect((res.json().database.properties as Property[]).find((p) => p.id === amount)).toMatchObject({ name: "Sum", formerNames: ["Amount"] });
  // Nothing of it in what a public page or another reader's list of columns says.
  expect(ok(await boris.post(`/api/databases/${db.id}/query`, {})).body).not.toContain("formerNames");
});

it("reads the names of one database only", async () => {
  const [a, b] = [await makeDb("A"), await makeDb("B")];
  const amount = await column(a.id, "Amount", "number");
  await rename(a.id, amount, "Sum");
  const steps = [{ type: "append_page", pageId: null, content: '{{row.Amount}} {{= prop("Amount")}}' }];
  expect(currentNames(app.db, b.id, steps)).toBe(steps);
  expect(currentNames(app.db, a.id, steps)).toEqual([{ ...steps[0], content: '{{row.Sum}} {{= prop("Sum")}}' }]);
  renameStepReferences(app.db, a.id, amount, "Sum", "a}b");
  expect(currentNames(app.db, a.id, steps)[0]!.content).toContain("{{row.Sum}}");
});
