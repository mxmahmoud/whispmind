import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { and, eq } from "drizzle-orm";
import { columnDefault, columnDefaultCell, dayIn, rowInput, type DatabaseProperty, type PropertyConfig } from "@whispmind/shared";
import { databaseProperties, pages } from "../src/db/schema.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let borisId: string;
let ws: string;
let db: string;
let title: string;
/** Column ids by name. */
let col: Record<string, string>;

/** A YYYY-MM-DD day moved by some days. */
const shift = (day: string, days: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const utcToday = () => new Date().toISOString().slice(0, 10);
const serverToday = () => dayIn(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");

const addProp = async (database: string, name: string, type: string, config: Record<string, unknown> = {}) => {
  const res = await boris.post(`/api/databases/${database}/properties`, { name, type, config });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().property as DatabaseProperty;
};

/** Adds a row and returns it as the answer gives it. */
const addRow = async (values: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => {
  const res = await boris.post(`/api/databases/${db}/rows`, { values, ...extra });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().row as { id: string; title: string; values: Record<string, unknown> };
};
const valuesOf = async (rowId: string) => (await boris.get(`/api/databases/${db}/rows/${rowId}`)).json().row.values as Record<string, unknown>;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  borisId = await boris.id();
  ws = await boris.personalWorkspace();
  const database = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Tâches" })).json().database;
  db = database.id;
  title = database.properties.find((p: DatabaseProperty) => p.type === "title").id;
  col = {};
  const add = async (name: string, type: string, config: Record<string, unknown> = {}) => (col[name] = (await addProp(db, name, type, config)).id);
  await add("Priorité", "select", { options: [{ id: "haute", name: "Haute" }, { id: "normale", name: "Normale" }], default: "normale" });
  await add("Note", "text", { default: "À faire" });
  await add("Montant", "number", { default: 10 });
  await add("Fait", "checkbox", { default: true });
  await add("Étiquettes", "multi_select", { options: [{ id: "a", name: "A" }, { id: "b", name: "B" }], default: ["a", "b", "a"] });
  await add("Responsable", "person", { default: { kind: "creator" } });
  await add("Échéance", "date", { default: { kind: "today", plusDays: 3 } });
  await add("Lien", "url", { default: "  https://example.com/doc  " });
  await add("Jour", "date");
});

afterEach(async () => {
  await app.close();
});

describe("column default values", () => {
  it("are kept as the cells hold them", async () => {
    const properties = (await boris.get(`/api/databases/${db}`)).json().database.properties as DatabaseProperty[];
    const byId = (id: string) => properties.find((p) => p.id === id)!.config.default;
    expect(byId(col["Étiquettes"]!)).toEqual(["a", "b"]);
    expect(byId(col.Lien!)).toBe("https://example.com/doc");
    expect(byId(col["Responsable"]!)).toEqual({ kind: "creator" });
    expect(byId(col.Jour!)).toBeUndefined();

    // Days are counted on the calendar, across a month, a year and a leap day.
    const due = { type: "date" as const, config: { default: { kind: "today" as const, plusDays: 3 } } };
    expect(columnDefaultCell(due, { userId: null, today: "2026-12-30" })).toEqual({ start: "2027-01-02", end: null });
    expect(columnDefaultCell(due, { userId: null, today: "2028-02-26" })).toEqual({ start: "2028-02-29", end: null });
    // Nobody adding the row, no person; a rule of another type, or an option that is gone, is no default.
    expect(columnDefaultCell({ type: "person", config: { default: { kind: "creator" } } }, { userId: null, today: "2026-01-01" })).toBeUndefined();
    expect(columnDefault({ type: "text", config: { default: { kind: "creator" } } })).toBeNull();
    expect(columnDefault({ type: "select", config: { options: [], default: "normale" } })).toBeNull();
    expect(columnDefault({ type: "formula", config: { default: 1 } })).toBeNull();
    // The day a request gives must be one of the calendar.
    expect(rowInput.safeParse({ values: {}, today: "2026-02-30" }).success).toBe(false);
    expect(rowInput.safeParse({ values: {}, today: "2026-02-28" }).success).toBe(true);
  });

  it("fill the cells a new row doesn't name, and leave the values and the empty cells it gives", async () => {
    const today = utcToday();
    const row = await addRow({}, { today });
    expect(row.values).toMatchObject({
      [col["Priorité"]!]: "normale",
      [col.Note!]: "À faire",
      [col["Montant"]!]: 10,
      [col.Fait!]: true,
      [col["Étiquettes"]!]: ["a", "b"],
      [col["Responsable"]!]: [borisId],
      [col["Échéance"]!]: { start: shift(today, 3), end: null },
      [col.Lien!]: "https://example.com/doc",
      [col.Jour!]: null,
    });
    // The people of the new row are named in the answer.
    expect(row.values[col["Responsable"]!]).toEqual([borisId]);

    // A value given wins, an option may be named, and a null (or an empty text) given stays empty.
    const own = await addRow(
      {
        [col.Note!]: "",
        [col["Montant"]!]: null,
        [col["Priorité"]!]: "Haute",
        [col["Responsable"]!]: null,
        [col["Échéance"]!]: { start: "2027-03-01", end: null },
        [col.Fait!]: false,
      },
      { title: "Appeler" },
    );
    const stored = await valuesOf(own.id);
    expect(stored).toMatchObject({
      [col.Note!]: null,
      [col["Montant"]!]: null,
      [col["Priorité"]!]: "haute",
      [col["Responsable"]!]: null,
      [col["Échéance"]!]: { start: "2027-03-01", end: null },
      [col.Fait!]: false,
      [col["Étiquettes"]!]: ["a", "b"],
    });

    // Changing a row later never fills a cell with a default.
    await boris.patch(`/api/databases/${db}/rows/${own.id}`, { values: { [col.Jour!]: { start: "2027-01-01", end: null } } });
    expect((await valuesOf(own.id))[col.Note!]).toBeNull();
  });

  it("give way to the cells of the row template, which give way to the values asked for", async () => {
    const template = (await boris.post(`/api/databases/${db}/templates`)).json().template.id as string;
    const set = await boris.patch(`/api/databases/${db}/rows/${template}`, { values: { [title]: "Modèle", [col.Note!]: "Depuis le modèle", [col["Priorité"]!]: "haute" } });
    expect(set.statusCode, set.body).toBe(200);
    expect((await boris.put(`/api/databases/${db}/default-template`, { templateId: template })).statusCode).toBe(200);
    // The template's cells were not filled with defaults when it was made.
    expect((await boris.get(`/api/databases/${db}/rows/${template}`)).json().row.values[col["Montant"]!]).toBeNull();

    const fromTemplate = await addRow({}, { today: utcToday() });
    expect(fromTemplate.values).toMatchObject({
      [col.Note!]: "Depuis le modèle",
      [col["Priorité"]!]: "haute",
      // What the template leaves empty takes the column's default.
      [col["Montant"]!]: 10,
      [col["Responsable"]!]: [borisId],
      [col["Échéance"]!]: { start: shift(utcToday(), 3), end: null },
    });
    const asked = await addRow({ [col.Note!]: "Le mien", [col["Priorité"]!]: null });
    expect(asked.values).toMatchObject({ [col.Note!]: "Le mien", [col["Priorité"]!]: null, [col["Montant"]!]: 10 });
    // A blank row asked for: only the defaults.
    const blank = await addRow({}, { templateId: null });
    expect(blank.values).toMatchObject({ [col.Note!]: "À faire", [col["Priorité"]!]: "normale" });
  });

  it("count from the caller's day within a day of the date in UTC, else from the server's", async () => {
    const due = async (today?: string) => (await addRow({}, today === undefined ? {} : { today })).values[col["Échéance"]!];
    const utc = utcToday();
    // A browser a day ahead of UTC (east of it, after its midnight) or behind it (west of it, before its midnight).
    expect(await due(shift(utc, 1))).toEqual({ start: shift(utc, 4), end: null });
    expect(await due(shift(utc, -1))).toEqual({ start: shift(utc, 2), end: null });
    // Further off is a wrong clock: the server's day counts, as when no day is given.
    for (const off of [shift(utc, 2), shift(utc, -2), "2001-01-01", undefined]) {
      const before = serverToday();
      const got = await due(off);
      expect([shift(before, 3), shift(serverToday(), 3)]).toContain((got as { start: string }).start);
    }
    // Not a day of the calendar: refused.
    const bad = await boris.post(`/api/databases/${db}/rows`, { values: {}, today: "2026-02-30" });
    expect(bad.statusCode).toBe(400);
  });

  it("follow the time zone of an automation that adds the row, whatever the server's", async () => {
    const tz = process.env.TZ;
    process.env.TZ = "UTC";
    try {
      const source = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Demandes" })).json().database.id as string;
      const made = await boris.post(`/api/databases/${source}/automations`, {
        name: "Suivre",
        timeZone: "Pacific/Kiritimati",
        trigger: { type: "row_added" },
        steps: [{ type: "add_row", databaseId: db, values: { [title]: "Suivi" } }],
      });
      expect(made.statusCode, made.body).toBe(200);
      // UTC+14: from 10:00 UTC on, it is already the next day there.
      const before = dayIn(new Date(), "Pacific/Kiritimati");
      expect((await boris.post(`/api/databases/${source}/rows`, { title: "Demande", values: {} })).statusCode).toBe(200);
      await app.automations.idle();
      const after = dayIn(new Date(), "Pacific/Kiritimati");
      const rows = (await boris.get(`/api/databases/${db}`)).json().database.rows as { title: string; values: Record<string, unknown> }[];
      const followed = rows.find((r) => r.title === "Suivi")!;
      expect(followed).toBeDefined();
      expect([shift(before, 3), shift(after, 3)]).toContain((followed.values[col["Échéance"]!] as { start: string }).start);
      // Added as the automation's author.
      expect(followed.values[col["Responsable"]!]).toEqual([borisId]);
    } finally {
      if (tz === undefined) delete process.env.TZ;
      else process.env.TZ = tz;
    }
  });

  it("fill what a form's answer, a button or a recurring template leaves out", async () => {
    // A public form: added as its author, counted from the visitor's day; unanswered questions take the default.
    const { form } = (await boris.put(`/api/databases/${db}/form`, {})).json();
    const visitor = new Client(app);
    const day = shift(utcToday(), 1);
    const answered = await visitor.post(`/api/database-forms/${form.token}`, { now: `${day}T10:00`, answers: { [title]: "Réponse", [col["Montant"]!]: 25 } });
    expect(answered.statusCode, answered.body).toBe(200);
    const rows = async () => (await boris.get(`/api/databases/${db}`)).json().database.rows as { id: string; title: string; values: Record<string, unknown> }[];
    const answer = (await rows()).find((r) => r.title === "Réponse")!;
    expect(answer.values).toMatchObject({
      [col["Montant"]!]: 25,
      [col.Note!]: "À faire",
      [col["Responsable"]!]: [borisId],
      [col["Échéance"]!]: { start: shift(day, 3), end: null },
    });
    // A visitor's clock far off: the server's day.
    const before = serverToday();
    expect((await visitor.post(`/api/database-forms/${form.token}`, { now: "2001-05-01T10:00", answers: { [title]: "Ancienne" } })).statusCode).toBe(200);
    const late = (await rows()).find((r) => r.title === "Ancienne")!;
    expect([shift(before, 3), shift(serverToday(), 3)]).toContain((late.values[col["Échéance"]!] as { start: string }).start);

    // A button: counted from the day of the click.
    const page = await boris.createPage(ws, "Tableau");
    const content = {
      type: "doc",
      content: [{ type: "buttonBlock", attrs: { id: "btn-1", config: { label: "Ajouter", steps: [{ type: "add_row", databaseId: db, values: { [title]: "Bouton", [col.Note!]: "Par le bouton" } }] } } }],
    };
    expect((await boris.put(`/api/pages/${page}/content`, { content })).statusCode).toBe(200);
    const clicked = shift(utcToday(), -1);
    const run = await boris.post("/api/buttons/run", { source: { kind: "block", pageId: page, blockId: "btn-1" }, form: {}, now: `${clicked}T09:00` });
    expect(run.statusCode, run.body).toBe(200);
    const byButton = await valuesOf(run.json().created[0].id);
    expect(byButton).toMatchObject({
      [col.Note!]: "Par le bouton",
      [col["Priorité"]!]: "normale",
      [col["Responsable"]!]: [borisId],
      [col["Échéance"]!]: { start: shift(clicked, 3), end: null },
    });

    // A recurring row template: counted from the day it is made for, in its time zone.
    const template = (await boris.post(`/api/databases/${db}/templates`)).json().template.id as string;
    await boris.patch(`/api/pages/${template}`, { title: "Revue" });
    const scheduled = await boris.put(`/api/pages/${template}/recurrence`, {
      frequency: "daily",
      interval: 1,
      weekdays: [],
      monthDay: 1,
      time: "08:00",
      timeZone: "Europe/Paris",
      startDate: "2026-01-01",
      dateProperty: col.Jour,
      enabled: true,
    });
    expect(scheduled.statusCode, scheduled.body).toBe(200);
    const due = new Date(scheduled.json().recurrence.nextRunAt);
    await app.recurrences.tick(new Date(due.getTime() + 60_000));
    const recurring = (await rows()).find((r) => r.title.startsWith("Revue"))!;
    expect(recurring).toBeDefined();
    const made = dayIn(due, "Europe/Paris");
    expect(recurring.values).toMatchObject({
      [col.Jour!]: { start: made, end: null },
      [col["Échéance"]!]: { start: shift(made, 3), end: null },
      [col["Responsable"]!]: [borisId],
    });
  });

  it("let a bulk item sent again another day be the same operation", async () => {
    const token = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null })).json().token as string;
    const operationId = app.bulkLifecycle!.issue({ userId: borisId, databaseId: db }, [{ kind: "create" }]).operationIds[0]!;
    const send = (body: Record<string, unknown>) =>
      app.inject({ method: "POST", url: `/api/databases/${db}/rows`, headers: { authorization: `Bearer ${token}` }, payload: { bulkOperation: { operationId }, ...body } });
    const utc = utcToday();
    const first = await send({ values: { [title]: "Lot" }, today: shift(utc, -1) });
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json().bulkReceipt).toMatchObject({ status: "committed" });
    const rowId = first.json().bulkReceipt.rowId as string;
    expect((await valuesOf(rowId))[col["Échéance"]!]).toEqual({ start: shift(utc, 2), end: null });

    // The next day, or without a day: replayed, and the row stays as it was made.
    for (const again of [{ today: shift(utc, 1) }, {}]) {
      const replay = await send({ values: { [title]: "Lot" }, ...again });
      expect(replay.statusCode, replay.body).toBe(200);
      expect(replay.json().bulkReceipt).toMatchObject({ status: "replayed", rowId });
    }
    expect((await valuesOf(rowId))[col["Échéance"]!]).toEqual({ start: shift(utc, 2), end: null });
    // Other values with the same identity are still another operation.
    const other = await send({ values: { [title]: "Autre" }, today: shift(utc, -1) });
    expect(other.json().bulkReceipt).toMatchObject({ status: "conflict", code: "operation_key_conflict" });
    expect((await boris.get(`/api/databases/${db}`)).json().database.rows).toHaveLength(1);
  });

  it("are refused on a column that must stay unique, and a column with one can't be made unique", async () => {
    const constrain = (ids: string[]) => boris.put(`/api/databases/${db}/unique-constraints`, { constraints: [{ propertyIds: ids }] });
    const refused = await constrain([col.Note!]);
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe("default_unique");
    expect(refused.json().message).toBe("«\u00a0Note\u00a0» ne peut pas à la fois rester unique et avoir une valeur par défaut.");

    const code = (await addProp(db, "Code", "text")).id;
    expect((await constrain([code])).statusCode).toBe(200);
    const withDefault = await boris.patch(`/api/databases/${db}/properties/${code}`, { config: { default: "X-1" } });
    expect(withDefault.statusCode).toBe(400);
    expect(withDefault.json().error).toBe("default_unique");
    // Taking the default away from a column lets it be unique.
    const cleared = await boris.patch(`/api/databases/${db}/properties/${col.Note}`, { config: { default: null } });
    expect(cleared.statusCode, cleared.body).toBe(200);
    expect(cleared.json().property.config).not.toHaveProperty("default");
    expect((await constrain([code, col.Note!])).statusCode).toBe(200);

    // A default written past the routes (an imported file, say) is never given to a unique column.
    app.db
      .update(databaseProperties)
      .set({ config: { default: "X-1" } })
      .where(eq(databaseProperties.id, code))
      .run();
    const first = await addRow({ [col.Note!]: "a" });
    const second = await addRow({ [col.Note!]: "b" });
    expect(first.values[code]).toBeNull();
    expect(second.values[code]).toBeNull();
    // It blocks neither keeping the constraint nor other changes of the column, where it goes; a new one is still refused.
    expect((await constrain([code, col.Note!])).statusCode).toBe(200);
    const other = await boris.patch(`/api/databases/${db}/properties/${code}`, { config: { default: "X-2" } });
    expect(other.statusCode).toBe(400);
    expect(other.json().error).toBe("default_unique");
    const same = await boris.patch(`/api/databases/${db}/properties/${code}`, { config: { default: "X-1" } });
    expect(same.statusCode, same.body).toBe(200);
    expect(same.json().property.config).not.toHaveProperty("default");
  });

  it("are skipped when what is stored is not a default, and the row is still added", async () => {
    const due = col["Échéance"]!;
    const store = (config: unknown) =>
      app.db
        .update(databaseProperties)
        .set({ config: config as PropertyConfig })
        .where(eq(databaseProperties.id, due))
        .run();
    // As an imported database file may hold them: days out of range or missing, keys a rule doesn't have.
    const rules: unknown[] = [
      { kind: "today", plusDays: 1e9 },
      { kind: "today", plusDays: -1e9 },
      { kind: "today", plusDays: 2.5 },
      { kind: "today", plusDays: "3" },
      { kind: "today" },
      { kind: "today", plusDays: 3, extra: true },
    ];
    for (const rule of rules) {
      store({ default: rule });
      expect(columnDefault({ type: "date", config: { default: rule } as PropertyConfig }), JSON.stringify(rule)).toBeNull();
      const row = await addRow({}, { today: utcToday() });
      expect(row.values[due], JSON.stringify(rule)).toBeNull();
    }
    // A new default given in the column's menu replaces it.
    const set = await boris.patch(`/api/databases/${db}/properties/${due}`, { config: { default: { kind: "today", plusDays: 1 } } });
    expect(set.statusCode, set.body).toBe(200);
    expect((await addRow({}, { today: utcToday() })).values[due]).toEqual({ start: shift(utcToday(), 1), end: null });
  });

  it("must fit the column's type and options", async () => {
    const bad = async (type: string, config: Record<string, unknown>, code = "bad_default") => {
      const res = await boris.post(`/api/databases/${db}/properties`, { name: `Essai ${type}`, type, config });
      expect(res.statusCode, `${type} ${JSON.stringify(config)}`).toBe(400);
      expect(res.json().error).toBe(code);
    };
    await bad("text", { default: { kind: "creator" } });
    await bad("text", { default: 12 });
    await bad("number", { default: "12" });
    await bad("person", { default: [borisId] });
    await bad("date", { default: "2026-01-01" });
    await bad("date", { default: { kind: "today", plusDays: 400 } }, "invalid_input");
    await bad("select", { options: [{ id: "x", name: "X" }], default: "y" });
    await bad("multi_select", { options: [{ id: "x", name: "X" }], default: ["x", "y"] });
    await bad("url", { default: "javascript:alert(1)" });
    for (const type of ["created_time", "created_by", "unique_id", "file", "formula"]) await bad(type, { default: "x" });
    const titled = await boris.patch(`/api/databases/${db}/properties/${title}`, { config: { default: "Sans titre" } });
    expect(titled.statusCode).toBe(400);
    expect(titled.json().error).toBe("bad_default");
    // An empty one is none.
    const empty = await addProp(db, "Vide", "text", { default: "" });
    expect(empty.config).not.toHaveProperty("default");
  });

  it("follow the column's options and type when they change", async () => {
    const get = async (id: string) => ((await boris.get(`/api/databases/${db}`)).json().database.properties as DatabaseProperty[]).find((p) => p.id === id)!;
    // Removing the option a default names takes it out of the default, as out of the cells.
    const priority = await get(col["Priorité"]!);
    const removed = await boris.patch(`/api/databases/${db}/properties/${priority.id}`, { config: { ...priority.config, options: [{ id: "haute", name: "Haute" }] } });
    expect(removed.statusCode, removed.body).toBe(200);
    expect(removed.json().property.config).not.toHaveProperty("default");
    const tags = await get(col["Étiquettes"]!);
    const fewer = await boris.patch(`/api/databases/${db}/properties/${tags.id}`, { config: { ...tags.config, options: [{ id: "b", name: "B" }] } });
    expect(fewer.json().property.config.default).toEqual(["b"]);

    // A stored default its options no longer have (merged into another, say) doesn't block other changes: it goes.
    app.db
      .update(databaseProperties)
      .set({ config: { options: [{ id: "haute", name: "Haute", color: "gray" }], default: "disparue" } })
      .where(eq(databaseProperties.id, priority.id))
      .run();
    const stale = await get(priority.id);
    expect(columnDefault(stale)).toBeNull();
    const renamed = await boris.patch(`/api/databases/${db}/properties/${priority.id}`, { config: { ...stale.config, options: [{ id: "haute", name: "Urgente" }] } });
    expect(renamed.statusCode, renamed.body).toBe(200);
    expect(renamed.json().property.config).not.toHaveProperty("default");
    expect((await addRow()).values[priority.id]).toBeNull();

    // A new type keeps a default given with it when it fits; the one stored until now goes when it doesn't.
    const note = await get(col.Note!);
    const asUrl = await boris.patch(`/api/databases/${db}/properties/${note.id}`, { type: "url", config: { default: "https://example.com" } });
    expect(asUrl.statusCode, asUrl.body).toBe(200);
    expect(asUrl.json().property.config.default).toBe("https://example.com");
    const asNumber = await boris.patch(`/api/databases/${db}/properties/${note.id}`, { type: "number", config: { default: "https://example.com" } });
    expect(asNumber.statusCode, asNumber.body).toBe(200);
    expect(asNumber.json().property.config).not.toHaveProperty("default");
    const amount = await boris.patch(`/api/databases/${db}/properties/${col["Montant"]}`, { type: "text" });
    expect(amount.json().property.config).not.toHaveProperty("default");
    // One given anew that doesn't fit the new type is refused, and the column stays as it was.
    const misfit = await boris.patch(`/api/databases/${db}/properties/${note.id}`, { type: "checkbox", config: { default: "oui" } });
    expect(misfit.statusCode).toBe(400);
    expect(misfit.json().error).toBe("bad_default");
    expect((await get(note.id)).type).toBe("number");
    const none = await boris.patch(`/api/databases/${db}/properties/${note.id}`, { type: "text", config: { default: "" } });
    expect(none.statusCode, none.body).toBe(200);
    expect(none.json().property.config).not.toHaveProperty("default");
  });

  it("travel with the database in a template file", async () => {
    const kit = await boris.createPage(ws, "Kit");
    const inner = (await boris.post("/api/databases", { workspaceId: ws, parentId: kit, title: "Suivi" })).json().database.id as string;
    const step = (await addProp(inner, "Étape", "status", { default: "in_progress" })).id;
    const who = (await addProp(inner, "Qui", "person", { default: { kind: "creator" } })).id;
    const when = (await addProp(inner, "Pour", "date", { default: { kind: "today", plusDays: 7 } })).id;

    const file = (await boris.get(`/api/gallery/${kit}/file`)).json() as { properties: { id: string; config: Record<string, unknown> }[] };
    expect(file.properties.find((p) => p.id === step)!.config.default).toBe("in_progress");
    expect(file.properties.find((p) => p.id === who)!.config.default).toEqual({ kind: "creator" });
    expect(file.properties.find((p) => p.id === when)!.config.default).toEqual({ kind: "today", plusDays: 7 });

    const boundary = "----whispmind";
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="workspaceId"\r\n\r\n${ws}\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="t.whispmind-template.json"\r\nContent-Type: application/json\r\n\r\n`),
      Buffer.from(JSON.stringify(file)),
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const imported = await boris.request("POST", "/api/gallery/import", body, { "content-type": `multipart/form-data; boundary=${boundary}` });
    expect(imported.statusCode, imported.body).toBe(200);
    const used = await boris.post("/api/gallery/use", { id: imported.json().page.id, workspaceId: ws });
    expect(used.statusCode, used.body).toBe(200);
    const copy = app.db
      .select({ id: pages.id })
      .from(pages)
      .where(and(eq(pages.parentId, used.json().pageId), eq(pages.kind, "database")))
      .get()!;
    expect(copy.id).not.toBe(inner);
    const properties = (await boris.get(`/api/databases/${copy.id}`)).json().database.properties as DatabaseProperty[];
    const named = (name: string) => properties.find((p) => p.name === name)!;
    expect(named("Étape").config.default).toBe("in_progress");
    expect(named("Pour").config.default).toEqual({ kind: "today", plusDays: 7 });

    const row = (await boris.post(`/api/databases/${copy.id}/rows`, { values: {}, today: utcToday() })).json().row;
    expect(row.values).toMatchObject({
      [named("Étape").id]: "in_progress",
      [named("Qui").id]: [borisId],
      [named("Pour").id]: { start: shift(utcToday(), 7), end: null },
    });
  });
});
