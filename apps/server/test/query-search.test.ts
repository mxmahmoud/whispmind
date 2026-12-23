import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import type { DatabaseData, DatabaseProperty, DatabaseRow } from "@whispmind/shared";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// `search` of POST /api/databases/:id/query: the words of a view's search box, looked for on the server.

let app: FastifyInstance;
let admin: Client;
let local: string;
let remote: string;
let db: DatabaseData;
let note: DatabaseProperty;
let kind: DatabaseProperty;
let amount: DatabaseProperty;

beforeEach(async () => {
  app = await makeApp();
  admin = await setupAdmin(app);
  local = await admin.personalWorkspace();
  remote = (await admin.post("/api/workspaces", { name: "Synthetic other space" })).json().workspace.id;
  db = await database();
  note = await property(db, { name: "Note", type: "text" });
  kind = await property(db, {
    name: "Kind",
    type: "select",
    config: { options: [{ id: "o-alpha", name: "Alpha", color: "blue" }, { id: "o-beta", name: "Beta", color: "green" }] },
  });
  amount = await property(db, { name: "Amount", type: "number" });
  await row(db, "Éclair", { [note.id]: "first sample", [kind.id]: "o-alpha", [amount.id]: 120 });
  await row(db, "Second", { [note.id]: "another sample", [kind.id]: "o-beta" });
  await row(db, "Third", { [note.id]: "nothing", [kind.id]: "o-beta" });
});
afterEach(async () => {
  await app.close();
});

async function database(workspaceId = local): Promise<DatabaseData> {
  const res = await admin.post("/api/databases", { workspaceId, title: "Synthetic search" });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().database;
}
async function property(target: DatabaseData, input: Record<string, unknown>): Promise<DatabaseProperty> {
  const res = await admin.post(`/api/databases/${target.id}/properties`, input);
  expect(res.statusCode, res.body).toBe(200);
  return res.json().property;
}
async function row(target: DatabaseData, title: string, values: Record<string, unknown> = {}): Promise<DatabaseRow> {
  const res = await admin.post(`/api/databases/${target.id}/rows`, { title, values });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().row;
}
async function token(workspaceIds: string[], readOnly = true): Promise<string> {
  const res = await admin.post("/api/tokens", { name: "Synthetic scoped token", workspaceIds, readOnly, expiresInDays: null });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().token;
}
async function guest(pageId: string): Promise<Client> {
  const invited = await admin.post(`/api/pages/${pageId}/guests`, { email: "guest@example.org", role: "viewer" });
  expect(invited.statusCode, invited.body).toBe(200);
  const client = new Client(app);
  const accepted = await client.post(`/api/invitations/${invited.json().url.split("/invite/")[1]}/accept`, {
    name: "Alex", email: "guest@example.org", password: "synthetic-password", locale: "en",
  });
  expect(accepted.json().user.role).toBe("guest");
  return client;
}
const send = (client: Client, input: Record<string, unknown>, { bearer, id = db.id }: { bearer?: string; id?: string } = {}) =>
  client.post(`/api/databases/${id}/query`, input, bearer ? { authorization: `Bearer ${bearer}` } : undefined);
async function query(input: Record<string, unknown>) {
  const res = await send(admin, input);
  expect(res.statusCode, res.body).toBe(200);
  return res.json();
}
const titles = (answer: { rows: DatabaseRow[] }) => answer.rows.map((r) => r.title);

describe("searching the rows of a query", () => {
  it("keeps the rows that hold every word, whatever the case and accents", async () => {
    const both = await query({ search: "SAMPLE" });
    expect(both.total).toBe(2);
    expect(titles(both)).toEqual(["Éclair", "Second"]);
    // One word in the title, the other in the name of the chosen option.
    const one = await query({ search: "eclair alpha" });
    expect(one.total).toBe(1);
    expect(titles(one)).toEqual(["Éclair"]);
    expect(await query({ search: "sample missing" })).toMatchObject({ total: 0, rows: [], nextCursor: null });
  });

  it("pages through the matches", async () => {
    const first = await query({ search: "sample", limit: 1 });
    expect(first.total).toBe(2);
    expect(titles(first)).toEqual(["Éclair"]);
    expect(first.nextCursor).toEqual(expect.any(String));
    const second = await query({ search: "sample", limit: 1, cursor: first.nextCursor });
    expect(second.total).toBe(2);
    expect(titles(second)).toEqual(["Second"]);
    expect(second.nextCursor).toBeNull();
  });

  it("searches after the filters and after a view", async () => {
    const filtered = await query({ search: "sample", filters: [{ propertyId: "Kind", operator: "is", value: "Beta" }] });
    expect(filtered.total).toBe(1);
    expect(titles(filtered)).toEqual(["Second"]);
    const viewId = db.views[0]!.id;
    const saved = await admin.patch(`/api/databases/${db.id}/views/${viewId}`, { config: { filters: [{ propertyId: kind.id, operator: "is", value: "o-alpha" }] } });
    expect(saved.statusCode, saved.body).toBe(200);
    const viewed = await query({ viewId, search: "sample" });
    expect(viewed.total).toBe(1);
    expect(titles(viewed)).toEqual(["Éclair"]);
    // In the database, but not in the view.
    expect((await query({ search: "second" })).total).toBe(1);
    expect((await query({ viewId, search: "second" })).total).toBe(0);
  });

  it("keeps every row for a text of only spaces", async () => {
    expect((await query({})).total).toBe(3);
    expect((await query({ search: "   " })).total).toBe(3);
    expect((await query({ search: "" })).total).toBe(3);
  });

  it("refuses a text of more than 200 characters", async () => {
    const res = await send(admin, { search: "a".repeat(201) });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe("invalid_input");
    expect((await query({ search: "a".repeat(200) })).total).toBe(0);
  });

  it("finds through a column left out, and still returns only the columns asked for", async () => {
    const found = await query({ columns: ["Amount"], search: "sample" });
    expect(found.total).toBe(2);
    expect(titles(found)).toEqual(["Éclair", "Second"]);
    expect(found.properties.map((p: DatabaseProperty) => [p.type, p.name]).slice(1)).toEqual([["number", "Amount"]]);
    expect(found.properties[0].type).toBe("title");
    const allowed = found.properties.map((p: DatabaseProperty) => p.id);
    for (const r of found.rows as DatabaseRow[]) expect(Object.keys(r.values).filter((id) => !allowed.includes(id))).toEqual([]);
    expect(found.rows[0].values[amount.id]).toBe(120);
    expect(JSON.stringify(found)).not.toContain("first sample");
  });

  it("does not search numbers, linked rows or computed values", async () => {
    const target = await database();
    const zebra = await row(target, "Zebra");
    const links = await property(db, { name: "Links", type: "relation", config: { databaseId: target.id } });
    await property(db, {
      name: "Linked titles",
      type: "rollup",
      config: { relationPropertyId: links.id, targetPropertyId: target.properties.find((p) => p.type === "title")!.id, rollupFunction: "show_original" },
    });
    await row(db, "Fourth", { [links.id]: [zebra.id] });
    // The answer names the linked row, and still a search for that name finds nothing.
    const everything = await query({});
    expect(everything.total).toBe(4);
    expect(JSON.stringify(everything)).toContain("Zebra");
    expect((await query({ search: "zebra" })).total).toBe(0);
    expect((await query({ search: "120" })).total).toBe(0);
    expect((await query({ search: "fourth" })).total).toBe(1);
  });

  it("narrows calc, measures and groups", async () => {
    expect(await query({ search: "sample", calc: { propertyId: null, fn: "count_all" } })).toEqual({ total: 2, calc: { kind: "count", value: 2 } });
    const grouped = await query({ search: "sample", groupBy: "Kind" });
    expect(grouped.total).toBe(2);
    expect(Object.fromEntries(grouped.groups.map((g: { label: string; count: number }) => [g.label, g.count]))).toEqual({ Alpha: 1, Beta: 1 });
    const measured = await query({ search: "sample", measures: [{ propertyId: "Amount", fn: "sum" }] });
    expect(measured.total).toBe(2);
    expect(measured.totals).toMatchObject({ count: 2, measures: [{ fn: "sum", result: { value: 120 } }] });
    // Nothing is left of a sum when the only amount is in a row the search leaves out.
    const others = await query({ search: "another", groupBy: "Kind", measures: [{ propertyId: "Amount", fn: "count_empty" }] });
    expect(others.groups).toMatchObject([{ label: "Beta", count: 1, measures: [{ fn: "count_empty", result: { value: 1 } }] }]);
    expect(others.totals.count).toBe(1);
  });
});

describe("who may search", () => {
  /** The refusal of a query, which has to be the same with a search as without. */
  async function refusal(client: Client, input: Record<string, unknown>, opts: { bearer?: string; id?: string } = {}) {
    const [plain, searched] = [await send(client, input, opts), await send(client, { ...input, search: "sample" }, opts)];
    expect([searched.statusCode, searched.json()]).toEqual([plain.statusCode, plain.json()]);
    return [searched.statusCode, searched.json().error];
  }

  it("is refused where the query is refused", async () => {
    expect((await refusal(new Client(app), {}))[0]).toBe(401);
    const member = await inviteUser(app, admin, { name: "Alex", email: "alex@example.org", password: "synthetic-password" });
    expect(await refusal(member, {})).toEqual([404, "not_found"]);
    const nobody = new Client(app);
    expect(await refusal(nobody, {}, { bearer: await token([remote]) })).toEqual([404, "not_found"]);

    // A condition on a linked row that the token does not reach.
    const target = await database(remote);
    const hidden = await row(target, "Synthetic target");
    const links = await property(db, { name: "Links", type: "relation", config: { databaseId: target.id } });
    const filters = [{ propertyId: links.id, operator: "contains_id", value: hidden.id }];
    expect(await refusal(nobody, { filters }, { bearer: await token([local]) })).toEqual([400, "unavailable_relation_reference"]);
  });

  it("lets a read-only token and a guest search what they may read", async () => {
    const search = "sample";
    const byToken = await send(new Client(app), { search }, { bearer: await token([local]) });
    expect(byToken.statusCode, byToken.body).toBe(200);
    expect(byToken.json().total).toBe(2);

    const other = await database();
    await row(other, "Another sample");
    const alex = await guest(db.id);
    const byGuest = await send(alex, { search });
    expect(byGuest.statusCode, byGuest.body).toBe(200);
    expect(byGuest.json().total).toBe(2);
    expect((await send(alex, { search }, { id: other.id })).statusCode).toBe(404);
  });
});
