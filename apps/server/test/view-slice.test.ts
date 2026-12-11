import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { applyView, columnCalc, groupRows, type DatabaseData, type DatabaseViewInfo } from "@whispmind/shared";
import { Client, makeApp, setupAdmin } from "./helpers.js";

// A limited linked view gets only its first rows from the server: the same rows, in the same order, with the same
// total and footer calculations as the whole database filtered in the app.
let app: FastifyInstance;
let admin: Client;
let ws: string;
const serverZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

beforeEach(async () => {
  app = await makeApp();
  admin = await setupAdmin(app);
  ws = await admin.personalWorkspace();
});

async function ledger() {
  const create = async (title: string) => (await admin.post("/api/databases", { workspaceId: ws, parentId: null, title })).json().database as DatabaseData;
  const accounts = await create("Accounts");
  const accountIds: string[] = [];
  for (const title of ["Main", "Savings"]) accountIds.push((await admin.post(`/api/databases/${accounts.id}/rows`, { values: {}, title })).json().row.id);
  const d = await create("Ledger");
  const prop = async (name: string, type: string, config: object = {}) =>
    (await admin.post(`/api/databases/${d.id}/properties`, { name, type, config })).json().property.id as string;
  const kind = await prop("Kind", "select", { options: [{ id: "out", name: "Spending", color: "gray" }, { id: "in", name: "Income", color: "gray" }] });
  const amount = await prop("Amount", "number");
  const day = await prop("Day", "text");
  const when = await prop("When", "date");
  const account = await prop("Account", "relation", { databaseId: accounts.id });
  const expense = await prop("Expense", "formula", { expression: 'if(prop("Kind") == "Spending", prop("Amount"), 0)' });
  for (let i = 0; i < 40; i++) {
    const values = { [kind]: i % 3 ? "out" : "in", [amount]: (i * 37) % 101, [day]: `2026-01-${String((i % 28) + 1).padStart(2, "0")}`,
      [when]: { start: `2026-02-${String((i % 28) + 1).padStart(2, "0")}`, end: null }, [account]: [accountIds[i % 2]] };
    expect((await admin.post(`/api/databases/${d.id}/rows`, { values, title: `Payment ${i}` })).statusCode).toBe(200);
  }
  const host = (await admin.post("/api/pages", { workspaceId: ws, parentId: null, title: "Host" })).json().page.id as string;
  return { d, host, kind, amount, day, when, account, expense, accountIds };
}

const linked = async (host: string, linkId: string, databaseId: string, config: object) => {
  const res = await admin.post(`/api/pages/${host}/linked-database-views`, { databaseId, linkId, type: "table", config });
  expect(res.statusCode, res.body).toBe(200);
};
const read = async (databaseId: string, host: string, linkId: string, extra: Record<string, string> = {}, headers: Record<string, string> = {}) =>
  admin.request("GET", `/api/databases/${databaseId}?${new URLSearchParams({ page: host, block: linkId, ...extra })}`, undefined, headers);

describe("linked view slices", () => {
  it("sends the first rows in order with the view's total and calculations, and only their related rows", async () => {
    const { d, host, kind, amount, day, expense, account } = await ledger();
    await linked(host, "spending", d.id, {
      filters: [{ propertyId: kind, operator: "is", value: "out" }], sorts: [{ propertyId: day, direction: "desc" }],
      calculations: { [amount]: "sum", [expense]: "sum", [account]: "count_values" }, rowLimit: 10,
    });
    const full = (await read(d.id, host, "spending")).json().database as DatabaseData;
    expect(full.slice).toBeUndefined();
    const view = full.views[0] as DatabaseViewInfo;
    const expected = applyView({ ...full, me: null }, view.config);

    const res = await read(d.id, host, "spending", { view: view.id, tz: serverZone });
    expect(res.statusCode).toBe(200);
    const sliced = res.json().database as DatabaseData;
    expect(sliced.rows.map((r) => r.id)).toEqual(expected.slice(0, 10).map((r) => r.id));
    expect(sliced.slice).toMatchObject({ viewId: view.id, shown: 10, total: expected.length, rowCount: 40 });
    for (const [propId, fn] of Object.entries(view.config.calculations!)) {
      const prop = full.properties.find((p) => p.id === propId)!;
      expect(sliced.slice!.calcs[propId], prop.name).toEqual(columnCalc(full, prop, fn, expected));
    }
    const linkedIds = new Set(sliced.rows.flatMap((r) => (r.values[account] as string[]) ?? []));
    expect(Object.keys(sliced.related).sort()).toEqual([...linkedIds].sort());

    // Show more: the next rows; past the matching rows, all of them.
    const more = (await read(d.id, host, "spending", { view: view.id, shown: "20", tz: serverZone })).json().database as DatabaseData;
    expect(more.rows.map((r) => r.id)).toEqual(expected.slice(0, 20).map((r) => r.id));
    const all = (await read(d.id, host, "spending", { view: view.id, shown: "500", tz: serverZone })).json().database as DatabaseData;
    expect(all.rows.map((r) => r.id)).toEqual(expected.map((r) => r.id));
    expect(all.slice!.total).toBe(expected.length);
    // Out of range: every row, as before.
    expect((await read(d.id, host, "spending", { view: view.id, shown: "501" })).json().database.rows).toHaveLength(40);
  });

  it("answers not modified only for the same slice", async () => {
    const { d, host, kind } = await ledger();
    await linked(host, "spending", d.id, { filters: [{ propertyId: kind, operator: "is", value: "out" }], rowLimit: 5 });
    const viewId = (await read(d.id, host, "spending")).json().database.views[0].id;
    const ten = await read(d.id, host, "spending", { view: viewId, shown: "10", tz: serverZone });
    const tag = ten.headers.etag as string;
    expect((await read(d.id, host, "spending", { view: viewId, shown: "10", tz: serverZone }, { "if-none-match": tag })).statusCode).toBe(304);
    expect((await read(d.id, host, "spending", { view: viewId, shown: "20", tz: serverZone }, { "if-none-match": tag })).statusCode).toBe(200);
    expect((await read(d.id, host, "spending", {}, { "if-none-match": tag })).statusCode).toBe(200);
    // Naming the first view or not: the same answer.
    const first = await read(d.id, host, "spending", { view: "", tz: serverZone });
    expect((await read(d.id, host, "spending", { view: viewId, tz: serverZone }, { "if-none-match": first.headers.etag as string })).statusCode).toBe(304);
  });

  it("sends the first rows of each group, with each group's count and calculations", async () => {
    const { d, host, amount, day, expense, account, accountIds } = await ledger();
    await linked(host, "grouped", d.id, {
      groupBy: account, sorts: [{ propertyId: day, direction: "asc" }], filters: [{ propertyId: amount, operator: "gt", value: 10 }],
      calculations: { [amount]: "sum", [expense]: "average" }, rowLimit: 3,
    });
    const full = (await read(d.id, host, "grouped")).json().database as DatabaseData;
    const view = full.views[0] as DatabaseViewInfo;
    const expected = applyView({ ...full, me: null }, view.config);
    const groups = groupRows(full.properties.find((p) => p.id === account)!, expected, { ...full, me: null }).filter((g) => g.rows.length);
    expect(groups.map((g) => g.key).sort()).toEqual([...accountIds].sort());

    const sliced = (await read(d.id, host, "grouped", { view: view.id, tz: serverZone })).json().database as DatabaseData;
    const firsts = new Set(groups.flatMap((g) => g.rows.slice(0, 3).map((r) => r.id)));
    expect(sliced.rows.map((r) => r.id)).toEqual(expected.filter((r) => firsts.has(r.id)).map((r) => r.id));
    expect(sliced.slice!.total).toBe(expected.length);
    for (const g of groups) {
      expect(sliced.slice!.groups![g.key]!.count).toBe(g.rows.length);
      for (const [propId, fn] of Object.entries(view.config.calculations!)) {
        expect(sliced.slice!.groups![g.key]!.calcs[propId]).toEqual(columnCalc(full, full.properties.find((p) => p.id === propId)!, fn, g.rows));
      }
    }
    // Grouped the same way in the app, from the rows sent.
    const again = groupRows(full.properties.find((p) => p.id === account)!, sliced.rows, { ...sliced, me: null }).filter((g) => g.rows.length);
    expect(again.map((g) => [g.key, g.label])).toEqual(groups.map((g) => [g.key, g.label]));
    expect(again.map((g) => g.rows.map((r) => r.id))).toEqual(groups.map((g) => g.rows.slice(0, 3).map((r) => r.id)));
  });

  it("slices views with identity filters, and leaves unlimited and other-zone date views whole", async () => {
    const { d, host, kind, account, when, accountIds } = await ledger();
    await linked(host, "main", d.id, { filters: [{ propertyId: account, operator: "contains_id", value: accountIds[0] }], rowLimit: 5 });
    const main = (await read(d.id, host, "main", { view: "", tz: serverZone })).json().database as DatabaseData;
    expect(main.slice).toMatchObject({ shown: 5, total: 20 });
    expect(main.rows.every((r) => (r.values[account] as string[]).includes(accountIds[0]!))).toBe(true);
    expect(main.related[accountIds[0]!]).toBeTruthy();

    await linked(host, "unlimited", d.id, { filters: [{ propertyId: kind, operator: "is", value: "out" }] });
    for (const linkId of ["unlimited"]) {
      const res = (await read(d.id, host, linkId, { view: "", tz: serverZone })).json().database as DatabaseData;
      expect(res.slice, linkId).toBeUndefined();
      expect(res.rows, linkId).toHaveLength(40);
    }
    await linked(host, "dated", d.id, { sorts: [{ propertyId: when, direction: "asc" }], rowLimit: 5 });
    expect((await read(d.id, host, "dated", { view: "", tz: serverZone })).json().database.slice).toBeTruthy();
    expect((await read(d.id, host, "dated", { view: "", tz: "Pacific/Kiritimati" === serverZone ? "UTC" : "Pacific/Kiritimati" })).json().database.slice).toBeUndefined();
  });
});
