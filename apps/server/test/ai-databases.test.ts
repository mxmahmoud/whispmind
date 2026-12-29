import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import type { DatabaseProperty } from "@whispmind/shared";
import { databasesOn, openTitles, readableDatabases, readDatabaseRows, readRowCells, rowsNear, ROWS_SHOWN, type RowConditions } from "../src/ai-databases.js";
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
    const kept = await newRow(db, { title: "Kept", Note: "A | b\nsecond line \\| c", Internal: "MARGIN" });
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
    expect(text).toContain("| Kept | A \\| b second line \\\\\\| c |");
    expect(text).not.toMatch(/MARGIN|Internal|TRASHED|Gone|TEMPLATE|Model/);
    expect(readableDatabases(app.db, borisId)[0]!.columns).not.toContain("Internal");
    // The last row in the trash: an empty database.
    await boris.delete(`/api/pages/${kept}`);
    expect(textOf(db.id)).toContain("has no rows");
  });

  it("name the columns that nobody filled in, apart from those that aren't given", async () => {
    const suppliers = await newDatabase("Suppliers");
    const from = await newDatabase("Hidden");
    const db = await newDatabase("Aufgaben", [
      ["Fällig", "date"],
      ["Zuständig", "person"],
      ["Notes", "text"],
      ["Paid", "checkbox"],
      ["Cost", "number"],
      ["Large", "formula", { expression: 'prop("Cost") > 100' }],
      ["Wrong", "formula", { expression: 'prop("Cost") / 0' }],
      ["Later", "formula", { expression: 'prop("Notes")' }],
      ["Supplier", "relation", { databaseId: suppliers.id }],
      ["From", "relation", { databaseId: from.id }],
      ["Aside", "text"],
    ]);
    await boris.patch(`/api/databases/${db.id}/views/${db.ids.view}`, { config: { columns: [{ propertyId: db.ids.Aside, hidden: true }] } });
    await newRow(db, { title: "Hedge", Fällig: on("2027-01-20"), Cost: 20, From: [await newRow(from, { title: "SECRET" })] });
    await newRow(db, { title: "Roof", Fällig: on("2027-01-22"), Cost: 30 });
    const empty = (text: string) => text.split("\n").filter((l) => l.startsWith("No value in any"));
    const text = textOf(db.id);
    // "Who is responsible?": nobody is entered, which isn't the same as no such column. ("Étiquettes" comes with a new database.)
    expect(empty(text)).toEqual(['No value in any row: "Étiquettes", "Zuständig", "Notes", "Later", "Supplier". These columns exist, but nothing is entered in them.']);
    // A formula that fails holds no value, but isn't one that nobody filled in.
    expect(text).toContain(`Some of its columns aren't given here: "Wrong".`);
    // What isn't ticked, or not so by a formula, is said in the table; a column that every view hides stays unsaid.
    expect(table(text)[1]).toBe("| Hedge | 2027-01-20 | no | 20 | no | SECRET |");
    expect(text).not.toContain("Aside");

    // Who can't read the database a relation leads to isn't told that it holds nothing, whether it does or not.
    await boris.put(`/api/pages/${db.id}/shares`, { userId: aliceId, role: "viewer" });
    const hers = textOf(db.id, aliceId);
    expect(empty(hers)).toEqual(['No value in any row: "Étiquettes", "Zuständig", "Notes", "Later". These columns exist, but nothing is entered in them.']);
    expect(hers).toContain(`Some of its columns aren't given here: "Wrong", "Supplier", "From".`);
    expect(hers).not.toMatch(/SECRET|Suppliers|Hidden/);

    // Of some of the rows only, that is what is said: "Fence", which isn't one of them, has a person.
    await newRow(db, { title: "Fence", Fällig: on("2027-01-10"), Zuständig: [borisId], Notes: "Oak", Supplier: [await newRow(suppliers, { title: "Wood" })] });
    expect(empty(textOf(db.id))).toEqual(['No value in any row: "Étiquettes". This column exists, but nothing is entered in it.']);
    expect(empty(textOf(db.id, borisId, { date: "after_today" }))).toEqual([
      'No value in any of these rows: "Étiquettes", "Zuständig", "Notes", "Later", "Supplier". These columns exist, and other rows may hold a value in them.',
    ]);
  });

  it("name as many of the columns nobody filled in as a line holds, and those there is no room for", async () => {
    const wide = await newDatabase("Wide", [
      ...Array.from({ length: 15 }, (_, i): Column => [`Filled ${i + 1}`, "text"]),
      ...Array.from({ length: 20 }, (_, i): Column => [`Empty ${i + 1} ${"x".repeat(80)}`, "text"]),
    ]);
    await newRow(wide, { title: "One", ...Object.fromEntries(Array.from({ length: 15 }, (_, i) => [`Filled ${i + 1}`, "y"])) });
    const lines = textOf(wide.id).split("\n");
    const named = lines.find((l) => l.startsWith("No value in any row: "))!;
    expect(named).toMatch(/^No value in any row: "Étiquettes", "Empty 1 x+…", .*, and \d+ more\. These columns exist/);
    expect(named.length).toBeLessThan(750);
    expect(lines).toContain(`Some of its columns aren't given here: "Filled 14", "Filled 15".`);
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
    // What is empty in the rows looked at isn't said to be so in the others.
    expect(text).toContain('No value in any of these rows: "Étiquettes". This column exists, and other rows may hold a value in it.');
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

describe("one row by itself", () => {
  it("gives its own cells to who may read it, shared alone too, with nothing of the databases they can't read", async () => {
    const suppliers = await newDatabase("Suppliers");
    const supplier = await newRow(suppliers, { title: "SECRET-SUPPLIER" });
    const db = await newDatabase("Orders", [
      ["Price", "currency", { currency: "CHF" }],
      ["Due", "date"],
      ["Status", "status", STATE],
      ["Checked", "checkbox"],
      ["Who", "person"],
      ["From", "relation", { databaseId: suppliers.id }],
      ["Twice", "formula", { expression: 'prop("Price") * 2' }],
      ["Note", "text"],
      ["Aside", "text"],
      ["Empty", "text"],
    ]);
    const row = await newRow(db, {
      title: "Order 1",
      Price: 12.5,
      Due: on("2027-02-01"),
      Status: "open",
      Who: [aliceId],
      From: [supplier],
      Note: "two\nlines",
      Aside: "MARGIN",
    });
    await newRow(db, { title: "Order 2", Note: "OTHER" });
    const cells = ["Price: 12.50 CHF", "Due: 2027-02-01", "Status: Offen", "Checked: no", "Who: Alice"];
    const rest = ["Twice: 25", "Note: two lines"];
    expect(readRowCells(app.db, borisId, row)!.split("\n")).toEqual([...cells, "From: SECRET-SUPPLIER", ...rest, "Aside: MARGIN"]);
    expect(readRowCells(app.db, aliceId, row)).toBeNull();
    await boris.put(`/api/pages/${row}/shares`, { userId: aliceId, role: "viewer" });
    expect(readRowCells(app.db, aliceId, row)!.split("\n")).toEqual([...cells, ...rest, "Aside: MARGIN"]);
    // Hidden in every view, a column still stands on the page of a row, unless it is hidden there too.
    await boris.patch(`/api/databases/${db.id}/views/${db.ids.view}`, { config: { columns: [{ propertyId: db.ids.Aside, hidden: true }] } });
    expect(readRowCells(app.db, borisId, row)).toContain("MARGIN");
    const hide = await boris.patch(`/api/databases/${db.id}/properties/${db.ids.Aside}`, { pageVisibility: "hide" });
    expect(hide.statusCode, hide.body).toBe(200);
    expect(readRowCells(app.db, borisId, row)).not.toContain("MARGIN");
    // Neither a database nor a page is a row; one in the trash is gone.
    for (const id of [db.id, await boris.createPage(space, "Page"), "no-such-page"]) expect(readRowCells(app.db, borisId, id)).toBeNull();
    await boris.delete(`/api/pages/${row}`);
    expect(readRowCells(app.db, borisId, row)).toBeNull();
  });
});

describe("dates and times", () => {
  /** Runs with the server in that time zone. */
  async function inZone(zone: string, test: () => Promise<void>) {
    const tz = process.env.TZ;
    process.env.TZ = zone;
    try {
      await test();
    } finally {
      if (tz === undefined) delete process.env.TZ;
      else process.env.TZ = tz;
    }
  }

  it("are those of the server's time zone, as today is, in cells, conditions and counts", () =>
    inZone("Europe/Zurich", async () => {
      // The zone is really the one in use.
      expect(new Date("2027-01-14T23:30:00Z").getDate()).toBe(15);
      const db = await newDatabase("Visits", [
        ["When", "date"],
        ["Hour later", "formula", { expression: 'dateAdd(prop("When"), 1, "hours")' }],
        ["Made", "created_time"],
        ["Changed", "last_edited_time"],
      ]);
      const early = await newRow(db, { title: "Early", When: on("2027-01-15T00:30") });
      await newRow(db, { title: "Instant", When: { start: "2027-01-14T23:30:00Z", end: "2027-01-15T10:00:00+05:00" } });
      await newRow(db, { title: "Yesterday", When: on("2027-01-14") });
      // Already the 15th where it was written, still the 14th here.
      await newRow(db, { title: "Elsewhere", When: on("2027-01-15T01:00:00+05:00") });
      const made = new Date("2027-01-14T23:30:00Z");
      app.db.update(pages).set({ createdAt: made, updatedAt: made }).where(eq(pages.parentId, db.id)).run();

      const text = textOf(db.id);
      const [head, ...rows] = table(text);
      const cells = (line: string) => line.slice(2, -2).split(" | ");
      const place = (name: string) => cells(head!).indexOf(name);
      const cell = (title: string, name: string) => cells(rows.find((r) => r.startsWith(`| ${title} |`))!)[place(name)];
      // A time without an offset stays as it was written, and so does a day.
      expect(cell("Early", "When")).toBe("2027-01-15 00:30");
      expect(cell("Yesterday", "When")).toBe("2027-01-14");
      expect(cell("Instant", "When")).toBe("2027-01-15 00:30 to 2027-01-15 06:00");
      expect(cell("Elsewhere", "When")).toBe("2027-01-14 21:00");
      expect(cell("Early", "Hour later")).toBe("2027-01-15 01:30");
      expect(cell("Instant", "Hour later")).toBe("2027-01-15 01:30");
      for (const title of ["Early", "Instant"]) for (const name of ["Made", "Changed"]) expect(cell(title, name)).toBe("2027-01-15");
      expect(text).toContain('- "When" today: 2');
      expect(text).toContain('- "When" before today: 2');
      const titles = (conditions: RowConditions) =>
        table(textOf(db.id, borisId, conditions))
          .slice(1)
          .map((l) => cells(l)[0])
          .sort();
      expect(titles({ date: "today" })).toEqual(["Early", "Instant"]);
      expect(titles({ date: "before_today" })).toEqual(["Elsewhere", "Yesterday"]);

      // Through a relation too: one value worked out, and the values of the related rows.
      const trips = await newDatabase("Trips", [["Visits", "relation", { databaseId: db.id }]]);
      for (const [name, target, fn] of [
        ["Last", "When", "latest"],
        ["All", "When", "show_original"],
        ["Added", "Made", "show_original"],
        ["Later", "Hour later", "show_original"],
      ] as const) {
        const res = await boris.post(`/api/databases/${trips.id}/properties`, {
          name,
          type: "rollup",
          config: { relationPropertyId: trips.ids.Visits, targetPropertyId: db.ids[target], rollupFunction: fn },
        });
        expect(res.statusCode, res.body).toBe(200);
      }
      const instant = app.db.select({ id: pages.id }).from(pages).where(eq(pages.title, "Instant")).get()!.id;
      await newRow(trips, { title: "Tour", Visits: [instant] });
      await newRow(trips, { title: "Walk", Visits: [early] });
      const related = table(textOf(trips.id));
      const tour = cells(related.find((r) => r.startsWith("| Tour |"))!);
      const of = (name: string) => tour[cells(related[0]!).indexOf(name)];
      expect(of("Last")).toBe("2027-01-15 00:30");
      expect(of("All")).toBe("2027-01-15 00:30 to 2027-01-15 06:00");
      expect(of("Added")).toBe("2027-01-15");
      expect(of("Later")).toBe("2027-01-15 01:30");
    }));

  it("take the server's day as today, west of UTC as well", () =>
    inZone("America/Los_Angeles", async () => {
      const db = await newDatabase("Visits", [["When", "date"]]);
      await newRow(db, { title: "Evening", When: on("2027-01-15T01:30:00Z") });
      const { text } = readDatabaseRows(app.db, borisId, db.id, { now: new Date("2027-01-15T02:00:00Z") })!;
      expect(text).toContain("Today is 2027-01-14.");
      expect(text).toContain('- "When" today: 1');
      expect(text).toContain("| Evening | 2027-01-14 17:30 |");
    }));

  it("take the day they are told as today, where the person's day is known", async () => {
    const db = await newDatabase("Visits", [["When", "date"]]);
    await newRow(db, { title: "Late", When: on("2027-01-16") });
    await newRow(db, { title: "Early", When: on("2027-01-15") });
    const told = readDatabaseRows(app.db, borisId, db.id, { now: NOW, today: "2027-01-16" })!.text;
    expect(told).toContain("Today is 2027-01-16.");
    expect(told).toContain('- "When" today: 1');
    expect(told).toContain('- "When" before today: 1');
    expect(table(told)[1]).toContain("| Late |");
    // Without one, the server's day stays.
    expect(textOf(db.id)).toContain("Today is 2027-01-15.");
  });
});

describe("what is near in time", () => {
  const SPAN = { today: "2027-01-15", from: "2027-01-01", to: "2027-03-16" };

  it("is given up to a number of rows, the nearest first, and what else is near is counted by database", async () => {
    const db = await newDatabase("Tasks", [["Due", "date"], ["Status", "status", STATE]]);
    const ids: Record<string, string> = {};
    for (const [title, due] of [["Today", "2027-01-15"], ["Soon", "2027-01-17"], ["Later", "2027-01-20"], ["Much later", "2027-02-20"], ["Before", "2027-01-10"]] as const)
      ids[title] = await newRow(db, { title, Due: on(due), Status: "open" });
    ids.Old = await newRow(db, { title: "Old", Due: on("2026-11-01"), Status: "open" });
    ids.Some = await newRow(db, { title: "Some day", Status: "open" });
    await newRow(db, { title: "Paid long ago", Due: on("2026-11-01"), Status: "paid" });
    await newRow(db, { title: "Too far", Due: on("2027-06-01"), Status: "open" });
    const bases = [{ id: db.id, title: "Tasks" }];
    const near = rowsNear(app.db, borisId, bases, SPAN, 3);
    expect(near.rows.map((r) => r.title)).toEqual(["Today", "Soon", "Later"]);
    const given = new Set(near.rows.map((r) => r.id));
    // "Before" and "Much later" are of the span, the overdue one and the one without a date are still to be done.
    expect(near.rest(given)).toEqual({
      databases: [{ id: db.id, title: "Tasks", rows: 2, from: "2027-01-10", to: "2027-02-20", open: 2 }],
      whole: { from: "2027-01-11", to: "2027-02-19" },
    });
    // A row that the caller gives all the same isn't missing, and one that was given isn't once it is dropped.
    expect(near.rest(new Set([...given, ids.Before!])).whole).toEqual({ from: "2027-01-01", to: "2027-02-19" });
    expect(near.rest(new Set([ids.Soon!, ids.Later!])).whole).toBeNull();
    // Rows that may not be given are left out for another reason: they aren't counted, and no day is said to be whole.
    const without = rowsNear(app.db, borisId, bases, SPAN, 5, undefined, (id) => id !== ids.Before && id !== ids.Some);
    expect(without.rows.map((r) => r.title)).toEqual(["Today", "Soon", "Later", "Much later", "Old"]);
    expect(without.rest(new Set(without.rows.map((r) => r.id)))).toEqual({ databases: [], whole: null });
    const all = rowsNear(app.db, borisId, bases, SPAN, 7);
    expect(all.rest(new Set(all.rows.map((r) => r.id)))).toEqual({ databases: [], whole: { from: SPAN.from, to: SPAN.to } });
    // Days that were asked for: what is on them, the first days first, and nothing of what else is still to be done.
    const asked = { today: SPAN.today, from: "2027-01-16", to: "2027-06-30", asked: true };
    expect(rowsNear(app.db, borisId, bases, asked, 5).rows.map((r) => r.title)).toEqual(["Soon", "Later", "Much later", "Too far"]);
    const some = rowsNear(app.db, borisId, bases, asked, 2);
    expect(some.rows.map((r) => r.title)).toEqual(["Soon", "Later"]);
    expect(some.rest(new Set(some.rows.map((r) => r.id)))).toEqual({
      databases: [{ id: db.id, title: "Tasks", rows: 2, from: "2027-02-20", to: "2027-06-01", open: 0 }],
      whole: { from: "2027-01-16", to: "2027-02-19" },
    });
  });

  it("counts the rows without a date beyond the twelve it keeps of a database", async () => {
    const db = await newDatabase("Shopping", [["Done", "checkbox"]]);
    const at = new Date();
    app.db.insert(pages).values(Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, workspaceId: space, parentId: db.id, kind: "row" as const, title: `Thing ${i}`, props: i < 5 ? { [db.ids.Done!]: true } : {}, createdAt: at }))).run();
    const near = rowsNear(app.db, borisId, [{ id: db.id, title: "Shopping" }], SPAN, 60);
    expect(near.rows).toHaveLength(12);
    expect(near.rest(new Set(near.rows.map((r) => r.id)))).toEqual({
      databases: [{ id: db.id, title: "Shopping", rows: 0, from: null, to: null, open: 13 }],
      whole: { from: SPAN.from, to: SPAN.to },
    });
  });
});

describe("the rows that a new one is compared with", () => {
  it("are those not done, by title and by the day of the person, out of the trash and of the templates", async () => {
    const db = await payments();
    const trashed = await newRow(db, { title: "Internet", Status: "open" });
    const sample = await newRow(db, { title: "Sample", Status: "open" });
    app.db.update(pages).set({ template: true }).where(eq(pages.id, sample)).run();
    app.db.update(pages).set({ deletedAt: NOW }).where(eq(pages.id, trashed)).run();
    await newRow(db, { title: "Gas", Fällig: { start: "2027-01-14T23:30:00.000Z", end: null } });
    await newRow(db, { title: "" });
    const found = (userId = borisId, zone = "Europe/Paris") => openTitles(app.db, userId, db.id, zone);
    const byTitle = (a: { title: string }, b: { title: string }) => a.title.localeCompare(b.title);
    expect(found()).toMatchObject({ title: db.ids.title, date: db.ids["Fällig"], day: null });
    expect(found().rows.sort(byTitle)).toEqual([
      { title: "Gas", day: "2027-01-15" },
      { title: "Power", day: "2027-01-18" },
      { title: "Rent", day: "2027-02-01" },
      { title: "Water", day: "2027-01-10" },
    ]);
    expect(found(borisId, "UTC").rows.find((r) => r.title === "Gas")!.day).toBe("2027-01-14");
    // Nothing of a database that they can't read, not even that there is something.
    expect(found(aliceId).rows).toEqual([]);
    // One that doesn't tell what is done holds only what isn't.
    const plain = await newDatabase("Books");
    await newRow(plain, { title: "Dune" });
    expect(openTitles(app.db, borisId, plain.id, "UTC")).toEqual({ title: plain.ids.title, date: null, day: null, rows: [{ title: "Dune", day: null }] });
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

  it("aren't the one a row belongs to for a question about that row, only those it shows or holds", async () => {
    const db = await payments();
    const row = app.db.select({ id: pages.id }).from(pages).where(eq(pages.title, "Rent")).get()!.id;
    const within = () => readableDatabases(app.db, borisId, { within: row }).map((d) => d.title);
    expect(within()).toEqual([]);
    // One in the page of the row, and one it shows.
    await newDatabase("Meters", [], row);
    expect(within()).toEqual(["Meters"]);
    const other = await newDatabase("Contracts");
    const show = (id: string) =>
      app.db
        .update(pages)
        .set({ contentJson: { type: "doc", content: [{ type: "databaseBlock", attrs: { pageId: id } }] } })
        .where(eq(pages.id, row))
        .run();
    show(other.id);
    expect(within().sort()).toEqual(["Contracts", "Meters"]);
    // A view of its own database that someone put on the row's page is there to be read.
    show(db.id);
    expect(within().sort()).toEqual(["Meters", "Zahlungen"]);
    // A search among all the pages that finds the row leads to its database as before.
    show(other.id);
    expect(databasesOn(app.db, borisId, [row]).sort()).toEqual([db.id, other.id].sort());
  });

  it("aren't those in a template, whose rows are samples, unless the page read is in it too", async () => {
    const real = await payments();
    const hub = await boris.createPage(space, "Planning");
    const part = await boris.createPage(space, "Money", hub);
    const sample = await newDatabase("Payments", [["Amount", "number"]], part);
    await newRow(sample, { title: "Sample invoice", Amount: 4711 });
    // The template of a row, with a database in it.
    const model = await newRow(real, { title: "Model" });
    const inModel = await newDatabase("Checklist", [], model);
    const home = await boris.createPage(space, "Home");
    const show = { type: "doc", content: [{ type: "databaseBlock", attrs: { pageId: sample.id } }] };
    app.db.update(pages).set({ contentJson: show }).where(eq(pages.id, home)).run();
    const listed = (within?: string) => readableDatabases(app.db, borisId, { within }).map((d) => d.id);
    expect(listed().sort()).toEqual([real.id, sample.id, inModel.id].sort());
    expect(read(sample.id)!.text).toContain("4711");

    for (const id of [hub, model]) app.db.update(pages).set({ template: true }).where(eq(pages.id, id)).run();
    expect(listed()).toEqual([real.id]);
    for (const id of [sample.id, inModel.id]) expect(read(id)).toBeNull();
    expect(databasesOn(app.db, borisId, [sample.id, home])).toEqual([]);
    expect(listed(home)).toEqual([]);
    // A question about the template itself, or a page of it, is about them.
    for (const within of [hub, part, sample.id]) {
      expect(listed(within)).toEqual([sample.id]);
      expect(readDatabaseRows(app.db, borisId, sample.id, { within })!.text).toContain("4711");
    }
    expect(listed(model)).toEqual([inModel.id]);
    // Being in the template gives no right to read it.
    expect(readDatabaseRows(app.db, aliceId, sample.id, { within: hub })).toBeNull();
    expect(readableDatabases(app.db, aliceId, { within: hub })).toEqual([]);
  });
});
