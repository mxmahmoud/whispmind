import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import type { DatabaseData, DatabaseProperty } from "@whispmind/shared";
import { pages, pageVisits } from "../src/db/schema.js";
import type { DeviceWidgets } from "../src/device-widgets.js";
import type { WidgetRow, WidgetTick } from "../src/device-lists.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/** The widget "A list" of the Android app: a view of a database, what its setup offers, and the box of a row. */

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let borisId: string;
let aliceId: string;
let ws: string;

const NOW = new Date("2026-12-25T08:00:00Z");
beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  app = await makeApp();
  boris = await setupAdmin(app);
  await boris.patch("/api/auth/me", { locale: "en" });
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password", locale: "en" });
  [borisId, aliceId] = [await boris.id(), await alice.id()];
  ws = await boris.personalWorkspace();
});
afterEach(async () => {
  await app.close();
  vi.useRealTimers();
});

const ok = async (answer: ReturnType<Client["get"]>) => {
  const res = await answer;
  expect(res.statusCode, res.body).toBe(200);
  return res.json();
};

interface List {
  id: string;
  view: string;
  /** Columns by their names, rows by their titles. */
  of: Record<string, string>;
  rows: Record<string, string>;
}
const STATES = [
  { id: "open", name: "Open", color: "gray", group: "todo" },
  { id: "asked", name: "Asked", color: "blue", group: "in_progress" },
  { id: "got", name: "Got it", color: "green", group: "done" },
  { id: "dropped", name: "Dropped", color: "red", group: "done" },
];
/** A shopping list: rows with values by the names of the columns. */
async function shopping(rows: Record<string, Record<string, unknown>>, c = boris, space = ws): Promise<List> {
  const database = (await ok(c.post("/api/databases", { workspaceId: space, parentId: null, title: "Shopping" }))).database as DatabaseData;
  const list: List = { id: database.id, view: database.views[0]!.id, of: Object.fromEntries(database.properties.map((p) => [p.name, p.id])), rows: {} };
  for (const [name, type, config] of [["Shop", "text", {}], ["Price", "currency", {}], ["Bought", "checkbox", {}], ["State", "status", { options: STATES }], ["When", "date", {}], ["Who", "person", {}]] as const)
    list.of[name] = ((await ok(c.post(`/api/databases/${list.id}/properties`, { name, type, config }))) as { property: DatabaseProperty }).property.id;
  for (const [title, values] of Object.entries(rows)) await add(list, title, values, c);
  return list;
}
const cells = (list: List, values: Record<string, unknown>) => Object.fromEntries(Object.entries(values).map(([name, value]) => [list.of[name]!, value]));
const add = async (list: List, title: string, values: Record<string, unknown> = {}, c = boris) =>
  (list.rows[title] = (await ok(c.post(`/api/databases/${list.id}/rows`, { title, values: cells(list, values) }))).row.id as string);
const setView = (list: List, config: unknown) => ok(boris.patch(`/api/databases/${list.id}/views/${list.view}`, { config }));

type Shown = { title: string; items: WidgetRow[]; more: number; add: boolean; tag?: string; same?: true; gone?: true };
const wish = (list: Pick<List, "id" | "view">, more: Record<string, unknown> = {}) => ({ kind: "list", databaseId: list.id, viewId: list.view, ...more });
const ask = async (c: Client, wishes: Record<string, unknown>[], tz = "Europe/Berlin") =>
  ((await ok(c.post("/api/device/widgets", { tz, widgets: wishes.map((w, n) => ({ id: String(n), ...w })) }))) as DeviceWidgets).widgets as unknown as Shown[];
const one = async (c: Client, list: Pick<List, "id" | "view">, more: Record<string, unknown> = {}, tz?: string) => (await ask(c, [wish(list, more)], tz))[0]!;
const titles = (answer: Shown) => answer.items.map((item) => item.title);

describe("the widget with a list", () => {
  it("shows the rows of the view as the app does, with the columns asked for as the app writes them", async () => {
    const list = await shopping({
      Milk: { Shop: "Market", Price: 2.5, When: { start: "2026-12-27", end: null } },
      Bread: { Bought: true, Who: [borisId], When: { start: "2026-12-26T09:30", end: "2026-12-26T11:00" } },
      Paint: { Shop: "  Hardware\nstore ", Price: 1234.5, When: { start: "2026-12-30", end: "2027-01-02" } },
    });
    await ok(boris.patch(`/api/databases/${list.id}/rows/${list.rows.Milk}`, { values: {}, icon: "🥛" }));
    const answer = await one(boris, list, { columns: [list.of.Shop, list.of.Price] });
    expect(answer).toMatchObject({ id: "0", title: "Shopping", more: 0, add: true });
    expect(answer.items).toEqual([
      { what: "row", title: "🥛 Milk", url: `/page/${list.rows.Milk}`, cells: [{ text: "Market" }, { label: "Price", text: "€2.50" }] },
      { what: "row", title: "Bread", url: `/page/${list.rows.Bread}`, cells: [] },
      { what: "row", title: "Paint", url: `/page/${list.rows.Paint}`, cells: [{ text: "Hardware store" }, { label: "Price", text: "€1,234.50" }] },
    ]);
    // Dates go as the device shall write them, and two columns at most.
    const dated = await one(boris, list, { columns: [list.of.When, list.of.Who, list.of.Shop] });
    expect(dated.items.map((item) => item.cells)).toEqual([[{ day: "2026-12-27" }], [{ day: "2026-12-26", time: "09:30", until: "11:00" }, { text: "Boris" }], [{ day: "2026-12-30", last: "2027-01-02" }]]);
    // One that is gone, the name, and one that nobody has are left out; so is a box that is none.
    const odd = await one(boris, list, { columns: [list.of.Name ?? "title", "nowhere"], tick: list.of.Shop });
    expect(odd.items.map((item) => [item.cells, item.tick])).toEqual([[[], undefined], [[], undefined], [[], undefined]]);
  });

  it("writes what is worked out or linked as well, a time in the device's zone, and nothing for what is empty", async () => {
    const list = await shopping({ Milk: { Price: 2.5 }, Bread: {} });
    const other = await shopping({ Dairy: {} });
    const column = async (name: string, type: string, config: unknown) =>
      (list.of[name] = ((await ok(boris.post(`/api/databases/${list.id}/properties`, { name, type, config }))) as { property: DatabaseProperty }).property.id);
    await column("Twice", "formula", { expression: 'prop("Price") * 2', formulaFormat: "currency" });
    await column("Kind", "relation", { databaseId: other.id });
    await column("Made", "created_time", {});
    await ok(boris.patch(`/api/databases/${list.id}/rows/${list.rows.Milk}`, { values: cells(list, { Kind: [other.rows.Dairy] }) }));
    app.db.update(pages).set({ createdAt: NOW }).where(eq(pages.id, list.rows.Milk!)).run();
    const milk = async (columns: string[], tz?: string) => (await one(boris, list, { columns: columns.map((name) => list.of[name]) }, tz)).items[0]!.cells;
    expect(await milk(["Twice", "Kind"])).toEqual([{ label: "Twice", text: "€5.00" }, { label: "Kind", text: "Dairy" }]);
    expect(await milk(["Made", "Bought"], "Pacific/Auckland")).toEqual([{ day: "2026-12-25", time: "21:00" }]);
    // Also where a column brings the times of other rows, on another day there.
    const made = ((await ok(boris.post(`/api/databases/${other.id}/properties`, { name: "Made", type: "created_time" }))) as { property: DatabaseProperty }).property.id;
    app.db.update(pages).set({ createdAt: new Date("2026-12-25T18:30:00Z") }).where(eq(pages.id, other.rows.Dairy!)).run();
    await column("Since", "rollup", { relationPropertyId: list.of.Kind, targetPropertyId: made, rollupFunction: "show_original" });
    await column("From", "rollup", { relationPropertyId: list.of.Kind, targetPropertyId: other.of.When, rollupFunction: "show_original" });
    await ok(boris.patch(`/api/databases/${other.id}/rows/${other.rows.Dairy}`, { values: cells(other, { When: { start: "2026-12-26", end: "2026-12-28" } }) }));
    expect(await milk(["Since", "From"], "Pacific/Auckland")).toEqual([{ label: "Since", text: "Dec 26, 2026, 07:30 AM" }, { label: "From", text: "Dec 26, 2026 → Dec 28, 2026" }]);
    // Nor does she learn the name of a row that she can't open.
    await ok(boris.put(`/api/pages/${list.id}/shares`, { userId: aliceId, role: "viewer" }));
    expect((await one(alice, list, { columns: [list.of.Kind] })).items[0]!.cells).toEqual([]);
  });

  it("goes by the filters, the order and the reader of the view, on the device's day", async () => {
    const list = await shopping({
      b: { Who: [borisId], When: { start: "2026-12-26", end: null }, Price: 1 },
      a: { Who: [borisId], When: { start: "2026-12-26", end: null }, Price: 3 },
      hers: { Who: [aliceId], When: { start: "2026-12-26", end: null } },
      later: { Who: [borisId], When: { start: "2026-12-28", end: null } },
    });
    await setView(list, {
      filters: [{ propertyId: list.of.Who, operator: "contains", value: "me" }],
      simpleFilters: [{ propertyId: list.of.When, operator: "is", value: "today" }],
      sorts: [{ propertyId: list.of.Price, direction: "desc" }],
    });
    // Eight in the morning in London, nine in the evening in Auckland; at noon it is the 26th there.
    expect(titles(await one(boris, list))).toEqual([]);
    vi.setSystemTime(new Date("2026-12-25T12:00:00Z"));
    expect(titles(await one(boris, list, {}, "Pacific/Auckland"))).toEqual(["a", "b"]);
    expect(titles(await one(boris, list))).toEqual([]);
    vi.setSystemTime(new Date("2026-12-26T12:00:00Z"));
    const query = (await ok(boris.post(`/api/databases/${list.id}/query`, { viewId: list.view }))) as { rows: { title: string }[] };
    expect(titles(await one(boris, list))).toEqual(query.rows.map((row) => row.title));
    await ok(boris.put(`/api/pages/${list.id}/shares`, { userId: aliceId, role: "viewer" }));
    expect(titles(await one(alice, list))).toEqual(["hers"]);
  });

  it("names the view where there are several, and shows only those of the database itself", async () => {
    const list = await shopping({ Milk: {} });
    const open = (await ok(boris.post(`/api/databases/${list.id}/views`, { name: "Open", type: "board" }))).view.id as string;
    expect((await one(boris, { id: list.id, view: open })).title).toBe("Shopping · Open");
    const page = await boris.createPage(ws, "Kitchen");
    await ok(boris.put(`/api/pages/${page}/content`, { content: { type: "doc", content: [{ type: "databaseBlock", attrs: { pageId: list.id, linked: true, linkId: "l1" } }] } }));
    const linked = (await ok(boris.post(`/api/databases/${list.id}/views`, { name: "There", type: "list", owner: { pageId: page, blockId: "l1" } }))).view.id as string;
    expect(await one(boris, { id: list.id, view: linked })).toEqual({ id: "0", gone: true });
  });

  it("says no more than that a list is gone, whatever became of it, and answers the others all the same", async () => {
    const [list, other] = [await shopping({ Milk: {} }), await shopping({ Nails: {} })];
    const page = await boris.createPage(ws, "A page");
    const gone = (wishes: Record<string, unknown>[], c = boris) => ask(c, wishes).then((all) => all.map((answer) => Object.keys(answer).filter((key) => key !== "id")));
    expect(await gone([wish({ id: "nowhere", view: list.view }), wish({ id: page, view: list.view }), wish({ id: list.id, view: "nowhere" }), wish({ id: list.id, view: other.view }), { kind: "list" }])).toEqual(Array(5).fill(["gone"]));
    // Hers, once she may, and no longer once that is taken back.
    expect(await gone([wish(list)], alice)).toEqual([["gone"]]);
    await ok(boris.put(`/api/pages/${list.id}/shares`, { userId: aliceId, role: "viewer" }));
    expect(titles(await one(alice, list))).toEqual(["Milk"]);
    await ok(boris.delete(`/api/pages/${list.id}/shares/${aliceId}`));
    expect(await gone([wish(list)], alice)).toEqual([["gone"]]);
    // A condition on a row that is no longer there.
    const link = ((await ok(boris.post(`/api/databases/${other.id}/properties`, { name: "For", type: "relation", config: { databaseId: list.id } }))) as { property: DatabaseProperty }).property.id;
    await ok(boris.patch(`/api/databases/${other.id}/views/${other.view}`, { config: { filters: [{ propertyId: link, operator: "contains_id", value: list.rows.Milk }] } }));
    expect(await one(boris, other)).toMatchObject({ items: [], more: 0 });
    await ok(boris.delete(`/api/pages/${list.rows.Milk}`));
    const [first, second, tasks] = await ask(boris, [wish(other), wish(list), { kind: "tasks" }]);
    expect(first).toEqual({ id: "0", gone: true });
    expect([second!.items, tasks!.items]).toEqual([[], []]);
    await ok(boris.delete(`/api/pages/${list.id}`));
    expect(await gone([wish(list)])).toEqual([["gone"]]);
  });

  it("gives a box only where the person may change the row, and only for a column that has one", async () => {
    const list = await shopping({ Milk: {}, Bread: { Bought: true }, Paint: {} });
    const boxes = async (c: Client, tick = list.of.Bought) => (await one(c, list, { tick })).items.map((item) => item.tick?.on ?? null);
    expect(await boxes(boris)).toEqual([false, true, false]);
    await ok(boris.put(`/api/pages/${list.id}/shares`, { userId: aliceId, role: "viewer" }));
    expect(await one(alice, list, { tick: list.of.Bought })).toMatchObject({ add: false });
    await ok(boris.put(`/api/pages/${list.rows.Bread}/shares`, { userId: aliceId, role: "editor" }));
    expect(await boxes(alice)).toEqual([null, true, null]);
    app.db.update(pages).set({ locked: true }).where(eq(pages.id, list.rows.Milk!)).run();
    expect(await boxes(boris)).toEqual([null, true, false]);
    expect(await boxes(boris, list.of.Price)).toEqual([null, null, null]);
    for (const { id } of STATES.slice(2)) await ok(boris.patch(`/api/databases/${list.id}/properties/${list.of.State}`, { deleteOption: id }));
    expect(await boxes(boris, list.of.State)).toEqual([null, null, null]);
  });

  it("shows the first 50 and counts the rest, and stays small whatever the texts are", async () => {
    const list = await shopping({});
    await ok(boris.post(`/api/databases/${list.id}/import`, { csv: `Name,Shop\n${Array.from({ length: 61 }, (_, n) => `${n} ${"ツ".repeat(300)},${"ツ".repeat(300)}`).join("\n")}` }));
    const answer = await one(boris, list, { columns: [list.of.Shop] });
    expect([answer.items.length, answer.more]).toEqual([50, 11]);
    expect(answer.items[0]!.title).toHaveLength(200);
    expect(answer.items[0]!.cells[0]!.text).toHaveLength(80);
    const eight = await boris.post("/api/device/widgets", { tz: "UTC", widgets: Array.from({ length: 8 }, (_, n) => ({ id: `${n}`, ...wish(list, { columns: [list.of.Shop], tick: list.of.Bought }) })) });
    expect(Buffer.byteLength(eight.body)).toBeLessThan(128 * 1024);
    for (const each of eight.json().widgets as Shown[]) expect([each.items.length < 50, each.items.length + each.more]).toEqual([true, 61]);
  });

  it("follows when choices of a column are merged: in what the view keeps, and in what is written", async () => {
    const list = await shopping({ Milk: {}, Soap: {} });
    const options = [["dairy", "Dairy"], ["milk", "Milk things"], ["bath", "Bath"]].map(([id, name]) => ({ id, name, color: "gray" }));
    list.of.Kind = (await ok(boris.post(`/api/databases/${list.id}/properties`, { name: "Kind", type: "select", config: { options } }))).property.id;
    for (const [title, kind] of [["Milk", "milk"], ["Soap", "bath"]] as const)
      await ok(boris.patch(`/api/databases/${list.id}/rows/${list.rows[title]}`, { values: cells(list, { Kind: kind }) }));
    await setView(list, { filters: [{ propertyId: list.of.Kind, operator: "is", value: "milk" }] });
    const before = await one(boris, list, { columns: [list.of.Kind] });
    expect(before.items.map((item) => [item.title, item.cells])).toEqual([["Milk", [{ text: "Milk things" }]]]);
    await ok(boris.post(`/api/databases/${list.id}/properties/${list.of.Kind}/merge-options`, { from: ["milk"], into: "dairy" }));
    const after = await one(boris, list, { columns: [list.of.Kind], tag: before.tag });
    expect(after.items.map((item) => [item.title, item.cells])).toEqual([["Milk", [{ text: "Dairy" }]]]);
  });

  it("says that nothing is new as long as that is so", async () => {
    const list = await shopping({ Milk: { Who: [aliceId] }, Bread: {} });
    const more = { columns: [list.of.Shop, list.of.Who], tick: list.of.Bought };
    let { tag } = await one(boris, list, more);
    expect(await one(boris, list, { ...more, tag })).toEqual({ id: "0", tag, same: true });
    const changes: [string, () => unknown][] = [
      ["a cell", () => ok(boris.patch(`/api/databases/${list.id}/rows/${list.rows.Milk}`, { values: cells(list, { Shop: "Market" }) }))],
      ["a column", () => ok(boris.patch(`/api/databases/${list.id}/properties/${list.of.Shop}`, { name: "Where" }))],
      ["the view", () => setView(list, { sorts: [{ propertyId: list.of.Shop, direction: "asc" }] })],
      ["the name of the database", () => ok(boris.patch(`/api/pages/${list.id}`, { title: "Groceries" }))],
      ["somebody's name", () => ok(alice.patch("/api/auth/me", { name: "Alicia" }))],
      ["a row that is locked", () => app.db.update(pages).set({ locked: true }).where(eq(pages.id, list.rows.Bread!)).run()],
      ["a row in the trash", () => ok(boris.delete(`/api/pages/${list.rows.Bread}`))],
      ["the day", () => vi.setSystemTime(new Date("2026-12-26T08:00:00Z"))],
    ];
    for (const [what, change] of changes) {
      await change();
      const next = await one(boris, list, { ...more, tag });
      expect(next, what).not.toHaveProperty("same");
      expect(next.tag, what).not.toBe(tag);
      tag = next.tag;
      expect(await one(boris, list, { ...more, tag }), what).toHaveProperty("same");
    }
    expect(await one(boris, list, { ...more, tick: list.of.State, tag })).not.toHaveProperty("same");
    // Hers is another one, and her rights to a single row are part of it.
    await ok(boris.put(`/api/pages/${list.id}/shares`, { userId: aliceId, role: "viewer" }));
    const hers = await one(alice, list, more);
    expect(hers.tag).not.toBe(tag);
    await ok(boris.put(`/api/pages/${list.rows.Milk}/shares`, { userId: aliceId, role: "editor" }));
    expect((await one(alice, list, { ...more, tag: hers.tag })).items[0]).toHaveProperty("tick");
  });
});

describe("the box of a row", () => {
  /** What the app sends: apps/desktop/android/WidgetKeeper.kt. */
  const press = (c: Client, tick: WidgetTick, on: boolean) => {
    const [now, next] = on === tick.on ? [tick.to, tick.is] : [tick.is, tick.to];
    const body = tick.type === "checkbox" ? { values: { [tick.column]: on } } : { values: { [tick.column]: next }, expected: { [tick.column]: { type: tick.type, value: now } } };
    return c.patch(`/api/databases/${tick.databaseId}/rows/${tick.rowId}`, body);
  };
  const row = async (list: List, tick: string) => (await one(boris, list, { tick: list.of[tick] })).items[0]!.tick!;

  it("ticks a checkbox and takes that back", async () => {
    const list = await shopping({ Milk: { Shop: "Market" } });
    const tick = await row(list, "Bought");
    expect(tick).toEqual({ databaseId: list.id, rowId: list.rows.Milk, column: list.of.Bought, type: "checkbox", on: false });
    await ok(press(boris, tick, true));
    expect((await row(list, "Bought")).on).toBe(true);
    await ok(press(boris, tick, false));
    expect((await row(list, "Bought")).on).toBe(false);
  });

  it("gives a status the first choice that is done, and back the one it had", async () => {
    const list = await shopping({ Milk: { State: "asked" } });
    const tick = await row(list, "State");
    expect(tick).toMatchObject({ type: "status", on: false, is: "asked", to: "got" });
    await ok(press(boris, tick, true));
    // Asked anew, nobody knows what it was before.
    expect(await row(list, "State")).toMatchObject({ on: true, is: "got", to: "open" });
    await ok(press(boris, tick, false));
    expect(await row(list, "State")).toMatchObject({ on: false, is: "asked" });
    const empty = await shopping({ Bread: {} });
    expect(await row(empty, "State")).toMatchObject({ on: false, is: null, to: "got" });
    await ok(press(boris, await row(empty, "State"), true));
  });

  it("writes nothing over what somebody chose meanwhile", async () => {
    const list = await shopping({ Milk: { State: "open" } });
    const tick = await row(list, "State");
    await ok(boris.patch(`/api/databases/${list.id}/rows/${list.rows.Milk}`, { values: cells(list, { State: "dropped" }) }));
    const late = await press(boris, tick, true);
    expect([late.statusCode, late.json().error, late.json().message]).toEqual([409, "cells_changed", "Somebody has changed this row meanwhile: nothing was written. Look at it again."]);
    expect(await row(list, "State")).toMatchObject({ is: "dropped" });
    // The column is another one by now.
    await ok(boris.patch(`/api/databases/${list.id}/properties/${list.of.State}`, { type: "text" }));
    expect((await press(boris, { ...tick, is: "dropped" }, true)).statusCode).toBeGreaterThanOrEqual(400);
  });

  it("writes no choice that was deleted meanwhile, and offers the next one that is done", async () => {
    const list = await shopping({ Milk: { State: "open" } });
    const tick = await row(list, "State");
    await ok(boris.patch(`/api/databases/${list.id}/properties/${list.of.State}`, { deleteOption: "got" }));
    expect((await press(boris, tick, true)).statusCode).toBe(400);
    expect(await row(list, "State")).toMatchObject({ on: false, is: "open", to: "dropped" });
    // The one the row had: it is empty now, which the widget didn't see.
    await ok(boris.patch(`/api/databases/${list.id}/properties/${list.of.State}`, { deleteOption: "open" }));
    expect((await press(boris, { ...tick, to: "dropped" }, true)).statusCode).toBe(409);
    expect(await row(list, "State")).toMatchObject({ on: false, is: null });
  });

  it("is refused on a locked row, and to whoever may no longer change it", async () => {
    const list = await shopping({ Milk: {} });
    const tick = await row(list, "Bought");
    app.db.update(pages).set({ locked: true }).where(eq(pages.id, list.rows.Milk!)).run();
    expect([(await press(boris, tick, true)).statusCode, (await press(alice, tick, true)).statusCode]).toEqual([423, 404]);
  });
});

describe("what the setup offers", () => {
  const choices = async (c: Client, query = "") => (await ok(c.get(`/api/device/widget-choices${query}`))) as Record<string, unknown>;
  const names = async (c: Client, query = "") => ((await choices(c, query)).databases as { title: string }[]).map((d) => d.title);
  const make = async (title: string, parentId: string | null = null, c = boris, space = ws) => (await ok(c.post("/api/databases", { workspaceId: space, parentId, title }))).database.id as string;

  it("lists the databases that the person can open: favorites, those opened last, then by name", async () => {
    const [kitchen, secret] = [await boris.createPage(ws, "Kitchen"), await boris.createPage(ws, "Secret")];
    const [zoo, books, cars, ideas, stock] = [await make("Zoo"), await make("Books"), await make("Cars"), await make("Ideas"), await make("Stock", kitchen)];
    await make("");
    expect(await names(boris)).toEqual(["Untitled", "Books", "Cars", "Ideas", "Stock", "Zoo"]);
    await ok(boris.put(`/api/favorites/${ideas}`, {}));
    const row = (await ok(boris.post(`/api/databases/${cars}/rows`, { title: "Old one", values: {} }))).row.id as string;
    // A row of one, a page that shows another, and one by itself.
    for (const [n, pageId] of [zoo, kitchen, row].entries()) app.db.insert(pageVisits).values({ userId: borisId, pageId, visitedAt: new Date(NOW.getTime() + n * 1000) }).run();
    expect(await names(boris)).toEqual(["Ideas", "Cars", "Stock", "Zoo", "Untitled", "Books"]);
    expect((await choices(boris)).databases).toContainEqual({ id: stock, title: "Stock", from: "Kitchen · Personal space" });
    expect(await choices(boris, "?q=nothing")).toEqual({ user: borisId, databases: [], more: 0 });
    expect(await names(boris, `?q=${encodeURIComponent("  ZÒ ")}`)).toEqual(["Zoo"]);
    // Of what was shared with her she sees neither the page above it nor whose space it is in.
    expect(await names(alice)).toEqual([]);
    const inSecret = await make("Presents", secret);
    await ok(boris.put(`/api/pages/${inSecret}/shares`, { userId: aliceId, role: "viewer" }));
    expect((await choices(alice)).databases).toEqual([{ id: inSecret, title: "Presents", from: "" }]);
    await ok(boris.delete(`/api/pages/${books}`));
    expect(await names(boris)).not.toContain("Books");
  });

  it("stops at 50 databases and says how many there are besides", async () => {
    for (let n = 0; n < 53; n++) await make(`List ${n}`);
    const all = await choices(boris);
    expect([(all.databases as unknown[]).length, all.more]).toEqual([50, 3]);
    expect(await names(boris, "?q=list 52")).toEqual(["List 52"]);
  });

  it("chooses beforehand what the view shows, and the box that it has", async () => {
    const list = await shopping({});
    const { of } = list;
    expect(await choices(boris, `?database=${list.id}`)).toEqual({
      user: borisId,
      id: list.id,
      title: "Shopping",
      // A new database comes with a column for tags.
      views: [{ id: list.view, name: "Table", title: "Shopping", columns: [of.Tags, of.Shop], tick: of.Bought }],
      columns: ["Tags", "Shop", "Price", "Bought", "State", "When", "Who"].map((name) => ({ id: of[name], name })),
      ticks: ["Bought", "State"].map((name) => ({ id: of[name], name })),
    });
    const first = async () => ((await choices(boris, `?database=${list.id}`)).views as { title: string; columns: string[]; tick: string | null }[])[0]!;
    await setView(list, { columns: [{ propertyId: of.Price }, { propertyId: of.Tags, hidden: true }, { propertyId: of.Bought, hidden: true }] });
    expect(await first()).toMatchObject({ columns: [of.Price, of.Shop], tick: of.State });
    // A hidden box may mean anything, a hidden status is still one.
    await setView(list, { columns: [of.Tags, of.Bought, of.State, of.Shop, of.Price, of.When, of.Who].map((propertyId) => ({ propertyId, hidden: true })) });
    expect(await first()).toMatchObject({ columns: [], tick: of.State });
    await ok(boris.delete(`/api/databases/${list.id}/properties/${of.State}`));
    await ok(boris.post(`/api/databases/${list.id}/views`, { name: "Open", type: "list" }));
    expect(await first()).toMatchObject({ title: "Shopping · Table", tick: null });
    // Whoever may only read ticks nothing.
    await ok(boris.put(`/api/pages/${list.id}/shares`, { userId: aliceId, role: "viewer" }));
    const hers = await choices(alice, `?database=${list.id}`);
    expect([hers.ticks, (hers.views as { tick: unknown }[]).map((v) => v.tick)]).toEqual([[], [null, null]]);
  });

  it("needs a sign-in, refuses a token, and tells nothing of what one can't open", async () => {
    const list = await shopping({});
    expect((await new Client(app).get("/api/device/widget-choices")).statusCode).toBe(401);
    const { token } = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: 30 })).json();
    expect((await new Client(app).request("GET", "/api/device/widget-choices", undefined, { authorization: `Bearer ${token}` })).statusCode).toBe(403);
    const refused = await Promise.all([list.id, "nowhere", await alice.createPage(await alice.personalWorkspace(), "A page")].map((id) => alice.get(`/api/device/widget-choices?database=${id}`)));
    expect(refused.map((res) => [res.statusCode, res.json().error])).toEqual(Array(3).fill([404, "not_found"]));
  });

  it("changes nothing", async () => {
    const list = await shopping({ Milk: {} });
    const tables = () =>
      (app.db.$client.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND sql NOT LIKE '%VIRTUAL%'").pluck().all() as string[]).map((name) => [name, app.db.$client.prepare(`SELECT * FROM "${name}"`).all()]);
    const before = tables();
    await one(boris, list, { columns: [list.of.Shop], tick: list.of.Bought });
    await choices(boris);
    await choices(boris, `?database=${list.id}`);
    expect(tables()).toEqual(before);
  });
});
