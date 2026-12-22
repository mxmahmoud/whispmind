import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import type { DatabaseProperty } from "@whispmind/shared";
import { databasesOn, readableDatabases, readDatabaseRows, ROWS_SHOWN, type RowConditions } from "../src/ai-databases.js";
import { pages } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let borisId: string;
let aliceId: string;
let space: string;

/** The day of these tests. */
const NOW = new Date("2027-01-15T12:00:00Z");

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  borisId = await boris.id();
  space = await boris.personalWorkspace();
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  aliceId = await alice.id();
});
afterEach(() => app.close());

type Column = [name: string, type: string, config?: Record<string, unknown>, twoWay?: boolean];
async function newDatabase(title: string, columns: Column[] = [], parentId: string | null = null) {
  const made = await boris.post("/api/databases", { workspaceId: space, parentId, title });
  if (made.statusCode !== 200) throw new Error(made.body);
  const { id, properties, views } = made.json().database as { id: string; properties: DatabaseProperty[]; views: { id: string }[] };
  const ids: Record<string, string> = { title: properties.find((p) => p.type === "title")!.id, view: views[0]!.id };
  for (const [name, type, config = {}] of columns) {
    const res = await boris.post(`/api/databases/${id}/properties`, { name, type, config });
    if (res.statusCode !== 200) throw new Error(res.body);
    ids[name] = res.json().property.id;
  }
  return { id, ids };
}
type Made = Awaited<ReturnType<typeof newDatabase>>;
async function newRow(db: Made, values: Record<string, unknown>) {
  const res = await boris.post(`/api/databases/${db.id}/rows`, {
    values: Object.fromEntries(Object.entries(values).map(([name, value]) => [db.ids[name]!, value])),
  });
  if (res.statusCode !== 200) throw new Error(res.body);
  return res.json().row.id as string;
}
const on = (start: string) => ({ start, end: null });

const STATE = {
  options: [
    { id: "open", name: "Offen", color: "gray", group: "todo" },
    { id: "sent", name: "Geplant", color: "blue", group: "in_progress" },
    { id: "paid", name: "Bezahlt", color: "green", group: "done" },
  ],
};
/** Payments: Water and Rent open, Power planned, Phone paid. */
async function payments() {
  const db = await newDatabase("Zahlungen", [
    ["Betrag", "currency", { currency: "CHF" }],
    ["Fällig", "date"],
    ["Status", "status", STATE],
    ["Wer", "person"],
  ]);
  await newRow(db, { title: "Phone", Betrag: 30, Fällig: on("2027-01-14"), Status: "paid", Wer: [aliceId] });
  await newRow(db, { title: "Rent", Betrag: 900, Fällig: on("2027-02-01"), Status: "open", Wer: [borisId] });
  await newRow(db, { title: "Water", Betrag: 8.5, Fällig: on("2027-01-10"), Status: "open", Wer: [aliceId, borisId] });
  await newRow(db, { title: "Power", Betrag: 60.1, Fällig: on("2027-01-18"), Status: "sent" });
  return db;
}
const read = (id: string, userId = borisId, conditions?: RowConditions) => readDatabaseRows(app.db, userId, id, { conditions, now: NOW });
const textOf = (...args: Parameters<typeof read>) => read(...args)!.text;
/** The lines of the table: names of columns, then rows. */
const table = (text: string) => text.split("\n").filter((l) => l.startsWith("| "));

describe("the rows of a database, for a model", () => {
  it("are a table with the names of columns, options and people, amounts with their currency, and counts and sums", async () => {
    const db = await payments();
    const read_ = read(db.id)!;
    expect(read_).toMatchObject({ id: db.id, title: "Zahlungen" });
    const { text } = read_;
    // Those not done first, the nearest day first.
    const [head, ...rows] = table(text);
    expect(head).toBe("| Name | Betrag | Fällig | Status | Wer |".replace("Name", head!.split(" | ")[0]!.slice(2)));
    expect(rows).toEqual([
      "| Power | 60.10 CHF | 2027-01-18 | Geplant |  |",
      "| Water | 8.50 CHF | 2027-01-10 | Offen | Alice, Boris |",
      "| Rent | 900.00 CHF | 2027-02-01 | Offen | Boris |",
      "| Phone | 30.00 CHF | 2027-01-14 | Bezahlt | Alice |",
    ]);
    expect(text).toContain("This database has 4 rows. Today is 2027-01-15.");
    expect(text).toContain('- all rows: 4; sum of "Betrag" 998.60 CHF');
    expect(text).toContain('- not done (by "Status"): 3; sum of "Betrag" 968.60 CHF');
    expect(text).toContain('- not done, "Fällig" before today: 1; sum of "Betrag" 8.50 CHF');
    expect(text).toContain('- not done, "Fällig" from today to 2027-01-22: 1; sum of "Betrag" 60.10 CHF');
    expect(text).toContain('- not done, "Fällig" in the month 2027-01: 2; sum of "Betrag" 68.60 CHF');
    expect(text).toContain('- by "Status": Offen 2 (908.50 CHF)');
    expect(text).toContain("The 4 rows, those not done first");
    expect(text).not.toContain("aren't listed");
    // No id of a person, an option or a row.
    for (const id of [borisId, aliceId, db.ids.Betrag!, "todo"]) expect(text).not.toContain(id);
  });

  it("are those asked for, by conditions of a closed list", async () => {
    const db = await payments();
    const names = (conditions: RowConditions, userId?: string) =>
      table(textOf(db.id, userId, conditions))
        .slice(1)
        .map((l) => l.split(" | ")[0]!.slice(2));
    expect(names({ status: "open" })).toEqual(["Power", "Water", "Rent"]);
    expect(names({ status: "todo" })).toEqual(["Water", "Rent"]);
    expect(names({ status: "in_progress" })).toEqual(["Power"]);
    expect(names({ status: "done" })).toEqual(["Phone"]);
    expect(names({ date: "before_today" })).toEqual(["Water", "Phone"]);
    expect(names({ status: "open", date: "before_today" })).toEqual(["Water"]);
    expect(names({ date: "after_today" })).toEqual(["Power", "Rent"]);
    expect(names({ person: "me" })).toEqual(["Water", "Rent"]);
    expect(textOf(db.id, borisId, { status: "open", date: "before_today" })).toContain(
      `4 rows, 1 of them asked for (not done, "Fällig" before today). Today is`,
    );
    const none = textOf(db.id, borisId, { date: "today" });
    expect(none).toContain("None of its rows is one asked for.");
    // The counts over all its rows are there all the same.
    expect(none).toContain("- all rows: 4");
    // "me" is the person who asks.
    await boris.put(`/api/pages/${db.id}/shares`, { userId: aliceId, role: "viewer" });
    expect(names({ person: "me" }, aliceId)).toEqual(["Water", "Phone"]);
    // Conditions on columns that a database doesn't have are left out.
    const plain = await newDatabase("Plain", [["Note", "text"]]);
    await newRow(plain, { title: "One", Note: "x" });
    expect(textOf(plain.id, borisId, { status: "open", date: "today", person: "me" })).toContain("This database has 1 row. Today is");
  });

  it("say so when there are none", async () => {
    const db = await newDatabase("Empty", [["Topic", "text"]]);
    const { text } = read(db.id)!;
    expect(text).toMatch(/^This database has no rows\. Its columns: .*Topic\.$/);
  });

  it("leave out the templates of rows, those in the trash, and the columns that every view hides", async () => {
    const db = await newDatabase("Orders", [
      ["Note", "text"],
      ["Internal", "text"],
    ]);
    const kept = await newRow(db, { title: "Kept", Note: "A | b\nsecond line", Internal: "MARGIN" });
    const gone = await newRow(db, { title: "Gone", Note: "TRASHED" });
    const template = await newRow(db, { title: "Model", Note: "TEMPLATE" });
    app.db.update(pages).set({ template: true }).where(eq(pages.id, template)).run();
    expect((await boris.delete(`/api/pages/${gone}`)).statusCode).toBe(200);
    expect(textOf(db.id)).toContain("MARGIN");
    const hide = await boris.patch(`/api/databases/${db.id}/views/${db.ids.view}`, { config: { columns: [{ propertyId: db.ids.Internal, hidden: true }] } });
    expect(hide.statusCode, hide.body).toBe(200);
    const text = textOf(db.id);
    expect(text).toContain("This database has 1 row.");
    // A cell is one line, and its bars don't start another cell.
    expect(text).toContain("| Kept | A \\| b second line |");
    expect(text).not.toMatch(/MARGIN|Internal|TRASHED|Gone|TEMPLATE|Model/);
    expect(readableDatabases(app.db, borisId)[0]!.columns).not.toContain("Internal");
    // The last row in the trash: an empty database.
    await boris.delete(`/api/pages/${kept}`);
    expect(textOf(db.id)).toContain("has no rows");
  });

  it("are read and shown up to a limit, counted and added up over all of them", async () => {
    const db = await newDatabase("Large", [
      ["Hours", "number"],
      ["Text", "text"],
      ["Done", "checkbox"],
    ]);
    const first = await newRow(db, { title: "Row 0", Hours: 1, Text: "long ".repeat(200), Done: true });
    // 300 more, without a request each.
    const model = app.db.select().from(pages).where(eq(pages.id, first)).get()!;
    app.db.transaction((tx) => {
      for (let i = 1; i <= 300; i++)
        tx.insert(pages)
          .values({ ...model, id: `large-${i}`, title: `Row ${i}`, position: model.position + i, props: { ...(model.props as object), [db.ids.Done!]: false } })
          .run();
    });
    const { text } = readDatabaseRows(app.db, borisId, db.id, { now: NOW, room: 40_000 })!;
    expect(table(text)).toHaveLength(1 + ROWS_SHOWN);
    expect(text).toContain('- all rows: 301; sum of "Hours" 301');
    expect(text).toContain('- "Done" not ticked: 300; sum of "Hours" 300');
    expect(text).toContain(`${ROWS_SHOWN} of the 301 rows, those with "Done" not ticked first:`);
    expect(text).toContain(`${301 - ROWS_SHOWN} more rows aren't listed.`);
    expect(text).not.toContain("| Row 0 |");
    for (const row of table(text)) expect(row.length).toBeLessThan(400);
    // Less room: fewer rows, the same counts.
    const short = readDatabaseRows(app.db, borisId, db.id, { now: NOW, room: 2_000 })!.text;
    expect(short.length).toBeLessThanOrEqual(2_000);
    expect(table(short).length).toBeGreaterThan(1);
    expect(short).toContain("- all rows: 301");
    expect(short).toMatch(/\n\d+ more rows aren't listed\.$/);
  });

  it("are those of the moment: a change is never hidden by what was counted before", async () => {
    const db = await payments();
    expect(textOf(db.id)).toBe(textOf(db.id));
    const id = await newRow(db, { title: "Tax", Betrag: 1, Status: "open" });
    expect(textOf(db.id)).toContain("- all rows: 5");
    await boris.patch(`/api/databases/${db.id}/rows/${id}`, { values: { [db.ids.Betrag!]: 101.4 } });
    expect(textOf(db.id)).toContain('- all rows: 5; sum of "Betrag" 1100.00 CHF');
    await boris.delete(`/api/pages/${id}`);
    expect(textOf(db.id)).toContain('- all rows: 4; sum of "Betrag" 998.60 CHF');
    // The day counts too.
    expect(readDatabaseRows(app.db, borisId, db.id, { now: new Date("2027-02-02T12:00:00Z") })!.text).toContain('"Fällig" before today: 3;');
  });

  it("give what formulas come to", async () => {
    const db = await newDatabase("Hours", [["Hours", "number"]]);
    const res = await boris.post(`/api/databases/${db.id}/properties`, {
      name: "Price",
      type: "formula",
      config: { expression: 'prop("Hours") * 2', formulaFormat: "currency", currency: "EUR" },
    });
    expect(res.statusCode, res.body).toBe(200);
    await newRow(db, { title: "A", Hours: 2 });
    await newRow(db, { title: "B", Hours: 3 });
    const text = textOf(db.id);
    expect(text).toContain("4.00 EUR");
    expect(text).toContain('- sum of "Price" over the rows in all: 10.00 EUR');
  });
});

describe("the rights of the person who asks", () => {
  it("decide on every database: one they can't read is neither named nor hinted at", async () => {
    const db = await payments();
    const page = await boris.createPage(space, "Shows it");
    const show = { type: "doc", content: [{ type: "databaseBlock", attrs: { pageId: db.id } }] };
    app.db.update(pages).set({ contentJson: show }).where(eq(pages.id, page)).run();
    expect(databasesOn(app.db, borisId, [page])).toEqual([db.id]);
    expect(readableDatabases(app.db, borisId).map((d) => d.title)).toEqual(["Zahlungen"]);

    const nothing = () => {
      expect(read(db.id, aliceId)).toBeNull();
      expect(readableDatabases(app.db, aliceId)).toEqual([]);
      expect(databasesOn(app.db, aliceId, [db.id, page])).toEqual([]);
    };
    nothing();
    // A page she can read that shows a database she can't says nothing of it.
    await boris.put(`/api/pages/${page}/shares`, { userId: aliceId, role: "viewer" });
    nothing();
    expect(readableDatabases(app.db, aliceId, { within: page })).toEqual([]);
    // One row shared with her opens neither the database nor its other rows.
    const row = app.db.select({ id: pages.id }).from(pages).where(eq(pages.title, "Water")).get()!.id;
    await boris.put(`/api/pages/${row}/shares`, { userId: aliceId, role: "viewer" });
    nothing();
    expect(databasesOn(app.db, aliceId, [row])).toEqual([]);

    // Shared, it is read; taken back or in the trash, it is gone at once.
    await boris.put(`/api/pages/${db.id}/shares`, { userId: aliceId, role: "viewer" });
    expect(textOf(db.id, aliceId)).toContain("| Water |");
    expect(databasesOn(app.db, aliceId, [page, row])).toEqual([db.id]);
    expect(readableDatabases(app.db, aliceId, { within: page }).map((d) => d.id)).toEqual([db.id]);
    await boris.delete(`/api/pages/${db.id}/shares/${aliceId}`);
    await boris.delete(`/api/pages/${row}/shares/${aliceId}`);
    nothing();
    await boris.delete(`/api/pages/${db.id}`);
    expect(read(db.id)).toBeNull();
    expect(readableDatabases(app.db, borisId)).toEqual([]);
    expect(databasesOn(app.db, borisId, [page])).toEqual([]);
    expect(read("no-such-page")).toBeNull();
    expect(read(page)).toBeNull();
  });

  it("hold for a guest: what was shared with them, and what is under it, only", async () => {
    const project = await boris.createPage(space, "Project");
    const inside = await newDatabase("Milestones", [["Day", "date"]], project);
    await newRow(inside, { title: "Start", Day: on("2027-01-20") });
    const outside = await payments();
    const invited = await boris.post(`/api/pages/${project}/guests`, { email: "gina@example.org", role: "viewer" });
    expect(invited.statusCode, invited.body).toBe(200);
    const gina = new Client(app);
    const joined = await gina.post(`/api/invitations/${invited.json().url.split("/invite/")[1]}/accept`, {
      name: "Gina",
      email: "gina@example.org",
      password: "gina-password",
      locale: "fr",
    });
    expect(joined.json().user.role).toBe("guest");
    const ginaId = await gina.id();
    expect(readableDatabases(app.db, ginaId).map((d) => d.title)).toEqual(["Milestones"]);
    expect(textOf(inside.id, ginaId)).toContain("| Start | 2027-01-20 |");
    expect(read(outside.id, ginaId)).toBeNull();
  });

  it("leave relations to databases they can't read without a name", async () => {
    const people = await newDatabase("Suppliers", []);
    const supplier = await newRow(people, { title: "SECRET-SUPPLIER" });
    const db = await newDatabase("Orders", [["From", "relation", { databaseId: people.id }]]);
    await newRow(db, { title: "Order 1", From: [supplier] });
    expect(textOf(db.id)).toContain("SECRET-SUPPLIER");
    await boris.put(`/api/pages/${db.id}/shares`, { userId: aliceId, role: "viewer" });
    const text = textOf(db.id, aliceId);
    expect(text).toContain("Order 1");
    expect(text).not.toMatch(/SECRET-SUPPLIER|Suppliers/);
    expect(text).not.toContain(supplier);
  });
});

describe("the databases a person can read", () => {
  it("are listed by their names, those under a page or shown on it apart", async () => {
    const home = await boris.createPage(space, "Home");
    const under = await newDatabase("Tasks", [["Area", "select", { options: [{ id: "g", name: "Garden", color: "green" }] }]], home);
    const other = await newDatabase("Archive");
    const all = readableDatabases(app.db, borisId);
    expect(all.map((d) => d.id).sort()).toEqual([under.id, other.id].sort());
    expect(all.find((d) => d.id === under.id)).toMatchObject({ title: "Tasks", options: ["Garden"], columns: expect.arrayContaining(["Area"]) });
    expect(readableDatabases(app.db, borisId, { within: home }).map((d) => d.id)).toEqual([under.id]);
    const widgets = [
      { type: "progressBlock", attrs: { databaseId: other.id } },
      { type: "calendarBlock", attrs: { sources: [{ databaseId: under.id }] } },
    ];
    app.db.update(pages).set({ contentJson: { type: "doc", content: widgets } }).where(eq(pages.id, home)).run();
    expect(databasesOn(app.db, borisId, [home])).toEqual([other.id, under.id]);
    expect(readableDatabases(app.db, borisId, { within: home })).toHaveLength(2);
    // A database that is a template isn't one to answer from.
    app.db.update(pages).set({ template: true }).where(eq(pages.id, other.id)).run();
    expect(readableDatabases(app.db, borisId).map((d) => d.id)).toEqual([under.id]);
    expect(read(other.id)).toBeNull();
  });
});
