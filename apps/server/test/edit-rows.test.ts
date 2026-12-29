import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { ROWS_AT_ONCE_MAX, dependencyProps, subItemProps, type DatabaseData, type DatabaseProperty, type RowsEdited } from "@whispmind/shared";
import { pages, users } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// One column changed in several rows at once (POST /api/databases/:id/rows/update), and the way back.

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let ws: string;
let list: DatabaseData;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  ws = await boris.personalWorkspace();
  list = await createDb("Courses");
});
afterEach(async () => {
  await app.close();
});

async function createDb(title: string): Promise<DatabaseData> {
  const res = await boris.post("/api/databases", { workspaceId: ws, parentId: null, title });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().database;
}
async function addProp(name: string, type: string, config: object = {}, more: object = {}, dbId = list.id): Promise<DatabaseProperty> {
  const res = await boris.post(`/api/databases/${dbId}/properties`, { name, type, config, ...more });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().property;
}
async function addRow(title: string, values: object = {}, dbId = list.id): Promise<string> {
  const res = await boris.post(`/api/databases/${dbId}/rows`, { title, values });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().row.id;
}
const getDb = async (id = list.id, c = boris): Promise<DatabaseData> => (await c.get(`/api/databases/${id}`)).json().database;
const cells = async (prop: string, dbId = list.id) => Object.fromEntries((await getDb(dbId)).rows.map((r) => [r.title, r.values[prop] ?? null]));
const patch = (rowId: string, values: object, dbId = list.id) => boris.patch(`/api/databases/${dbId}/rows/${rowId}`, { values });
const send = (body: object, c = boris, dbId = list.id) => c.post(`/api/databases/${dbId}/rows/update`, body);
async function edit(ids: string[], prop: DatabaseProperty, value: unknown, mode?: string, dbId = list.id): Promise<RowsEdited> {
  const res = await send({ ids, propertyId: prop.id, value, ...(mode ? { mode } : {}) }, boris, dbId);
  expect(res.statusCode, res.body).toBe(200);
  return res.json();
}
const wayBack = (prop: DatabaseProperty, done: RowsEdited, c = boris, dbId = list.id) => send({ propertyId: prop.id, type: prop.type, back: done.cells }, c, dbId);
const options = (...names: string[]) => ({ options: names.map((name) => ({ id: name.toLowerCase(), name, color: "gray" })) });

describe("one value for several rows", () => {
  it("goes into every type of column that a person fills in, and back out", async () => {
    const [milk, , tea] = [await addRow("Lait"), await addRow("Pain"), await addRow("Thé")];
    const values: [type: string, config: object, value: unknown][] = [
      ["text", {}, "au marché"],
      ["number", {}, 3],
      ["currency", { currency: "EUR", decimals: 2 }, 1.5],
      ["percent", {}, 20],
      ["date", {}, { start: "2026-12-24", end: null }],
      ["select", options("Froid", "Sec"), "froid"],
      ["status", {}, "done"],
      ["multi_select", options("Bio", "Vrac"), ["bio"]],
      ["checkbox", {}, true],
      ["url", {}, "https://example.com"],
      ["email", {}, "shop@example.com"],
      ["phone", {}, "+33 1 02 03 04 05"],
      ["person", {}, [await alice.id()]],
    ];
    for (const [type, config, value] of values) {
      const prop = await addProp(type, type, config);
      const done = await edit([milk, tea], prop, value);
      expect(done, type).toMatchObject({ changed: 2, stayed: 0, cells: [{ rowId: milk, before: null, after: value }, { rowId: tea, before: null, after: value }] });
      expect(await cells(prop.id), type).toEqual({ Lait: value, Pain: null, Thé: value });
      const back = await wayBack(prop, done);
      expect(back.json(), type).toMatchObject({ changed: 2, stayed: 0 });
      expect(await cells(prop.id), type).toEqual({ Lait: null, Pain: null, Thé: null });
    }
  });

  it("is added to a list, taken out of it or put in its place", async () => {
    const tags = await addProp("Étiquettes", "multi_select", options("A", "B", "C"));
    const [one, two, three] = [await addRow("Un", { [tags.id]: ["a"] }), await addRow("Deux", { [tags.id]: ["b", "c"] }), await addRow("Trois")];
    const all = [one, two, three];
    const added = await edit(all, tags, ["b"], "add");
    // "Deux" has it already: nothing is written there.
    expect(added.changed).toBe(2);
    expect(await cells(tags.id)).toEqual({ Un: ["a", "b"], Deux: ["b", "c"], Trois: ["b"] });
    expect((await wayBack(tags, added)).json()).toMatchObject({ changed: 2, stayed: 0 });
    expect(await cells(tags.id)).toEqual({ Un: ["a"], Deux: ["b", "c"], Trois: null });
    expect((await edit(all, tags, ["a", "b"], "remove")).changed).toBe(2);
    expect(await cells(tags.id)).toEqual({ Un: null, Deux: ["c"], Trois: null });
    expect((await edit(all, tags, ["a"])).changed).toBe(3);
    expect((await edit(all, tags, null)).changed).toBe(3);
    expect(await cells(tags.id)).toEqual({ Un: null, Deux: null, Trois: null });
  });

  it("is refused where it can't be the same for all, and when it is no value of the column", async () => {
    const [one, two] = [await addRow("Un"), await addRow("Deux")];
    const title = list.properties.find((p) => p.type === "title")!;
    const kind = await addProp("Genre", "select", options("A"));
    const files = await addProp("Fichiers", "file");
    const made = await addProp("Créé le", "created_time");
    for (const [prop, value, mode] of [
      [title, "Pareil", "set"],
      [files, null, "set"],
      [made, "2026-12-24", "set"],
      [kind, "z", "set"],
      [kind, "a", "add"],
      [kind, undefined, "set"],
    ] as const) {
      const res = await send({ ids: [one, two], propertyId: prop.id, value, mode });
      expect(res.statusCode, `${prop.type} ${res.body}`).toBe(400);
    }
    expect((await send({ ids: [one, two], propertyId: "none", value: 1 })).json().error).toBe("unknown_property");
    expect((await send({ ids: [one, one], propertyId: kind.id, value: "a" })).statusCode).toBe(400);
    expect((await send({ ids: [one], propertyId: kind.id, value: "a", title: "x" })).statusCode).toBe(400);
    expect((await send({ ids: Array.from({ length: ROWS_AT_ONCE_MAX + 1 }, (_, i) => `r${i}`), propertyId: kind.id, value: "a" })).statusCode).toBe(400);
    expect(await cells(kind.id)).toEqual({ Un: null, Deux: null });
  });
});

describe("rows and rights", () => {
  it("changes no row when one of them can't be changed", async () => {
    const done = await addProp("Fait", "checkbox");
    const [one, two, locked] = [await addRow("Un"), await addRow("Deux"), await addRow("Verrouillée")];
    const elsewhere = await addRow("Ailleurs", {}, (await createDb("Autre")).id);
    const template = (await boris.post(`/api/databases/${list.id}/templates`)).json().template.id as string;
    const gone = await addRow("Jetée");
    await boris.post(`/api/databases/${list.id}/rows/delete`, { ids: [gone] });
    for (const other of [elsewhere, template, gone, "nobody"]) {
      expect((await send({ ids: [one, other, two], propertyId: done.id, value: true })).statusCode, other).toBe(404);
    }
    await boris.patch(`/api/pages/${locked}`, { locked: true });
    const refused = await send({ ids: [one, two, locked], propertyId: done.id, value: true });
    expect(refused.statusCode).toBe(423);
    expect(refused.json().message).toContain("Verrouillée");
    expect(await cells(done.id)).toEqual({ Un: null, Deux: null, Verrouillée: null });
  });

  it("asks for the right to edit each row", async () => {
    const done = await addProp("Fait", "checkbox");
    const [one, two] = [await addRow("Un"), await addRow("Deux")];
    const aliceId = await alice.id();
    await boris.put(`/api/pages/${list.id}/shares`, { userId: aliceId, role: "viewer" });
    await boris.put(`/api/pages/${one}/shares`, { userId: aliceId, role: "editor" });
    expect((await send({ ids: [one, two], propertyId: done.id, value: true }, alice)).statusCode).toBe(404);
    expect(await cells(done.id)).toEqual({ Un: null, Deux: null });
    const res = await send({ ids: [one], propertyId: done.id, value: true }, alice);
    expect(res.statusCode, res.body).toBe(200);
    // Written in her name.
    expect(app.db.select({ by: pages.updatedBy }).from(pages).where(eq(pages.id, one)).get()!.by).toBe(aliceId);
    expect((await send({ ids: [one], propertyId: done.id, value: true }, new Client(app))).statusCode).toBe(401);
  });

  it("is not for API tokens", async () => {
    const done = await addProp("Fait", "checkbox");
    const one = await addRow("Un");
    const token = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null })).json().token as string;
    for (const path of ["rows/update", "rows/%75pdate", "rows/update/"]) {
      const res = await new Client(app).post(`/api/databases/${list.id}/${path}`, { ids: [one], propertyId: done.id, value: true }, { authorization: `Bearer ${token}` });
      expect(res.statusCode, path).toBe(403);
      expect(res.json().error).toBe("token_not_allowed");
    }
    expect(await cells(done.id)).toEqual({ Un: null });
  });

  it("keeps values unique", async () => {
    const code = await addProp("Code", "text");
    const place = await addProp("Rayon", "select", options("A", "B"));
    const [one, two, three] = [await addRow("Un", { [code.id]: "x1", [place.id]: "a" }), await addRow("Deux", { [code.id]: "x1", [place.id]: "b" }), await addRow("Trois", { [code.id]: "x3" })];
    await boris.put(`/api/databases/${list.id}/unique-constraints`, { constraints: [{ propertyIds: [code.id, place.id] }] });
    const twice = await send({ ids: [one, two], propertyId: place.id, value: "b" });
    expect([twice.statusCode, twice.json().error]).toEqual([409, "unique_violation"]);
    expect(twice.json().message).toContain("Deux");
    const same = await send({ ids: [two, three], propertyId: code.id, value: "X1 " });
    expect(same.statusCode).toBe(200);
    // Both would hold it now, and neither did before.
    const both = await send({ ids: [two, three], propertyId: place.id, value: "a" });
    expect(both.statusCode).toBe(409);
    expect(await cells(place.id)).toEqual({ Un: "a", Deux: "b", Trois: null });
    // Empty cells are never compared.
    expect((await edit([one, two, three], place, null)).changed).toBe(2);
    const alone = await send({ ids: [one, two], propertyId: place.id, value: "a" });
    expect(alone.json().message).toContain("plusieurs lignes");
  });
});

describe("links to other rows, and people", () => {
  let shops: DatabaseData;
  let shop: DatabaseProperty;
  let twin: string;
  let market: string;
  let baker: string;

  beforeEach(async () => {
    shops = await createDb("Magasins");
    shop = await addProp("Magasin", "relation", { databaseId: shops.id }, { twoWay: true });
    twin = (await getDb(shops.id)).properties.find((p) => p.type === "relation")!.id;
    market = await addRow("Marché", {}, shops.id);
    baker = await addRow("Boulanger", {}, shops.id);
  });

  it("are added, removed, replaced and emptied, and the other side follows", async () => {
    const [milk, bread] = [await addRow("Lait"), await addRow("Pain", { [shop.id]: [baker] })];
    const both = [milk, bread];
    const added = await edit(both, shop, [market], "add");
    expect(await cells(shop.id)).toEqual({ Lait: [market], Pain: [baker, market] });
    expect(await cells(twin, shops.id)).toEqual({ Marché: [milk, bread], Boulanger: [bread] });
    expect((await wayBack(shop, added)).json()).toMatchObject({ changed: 2, stayed: 0 });
    expect(await cells(shop.id)).toEqual({ Lait: null, Pain: [baker] });
    expect(await cells(twin, shops.id)).toEqual({ Marché: null, Boulanger: [bread] });
    await edit(both, shop, [market]);
    expect(await cells(twin, shops.id)).toEqual({ Marché: [milk, bread], Boulanger: null });
    expect((await edit(both, shop, [baker], "remove")).changed).toBe(0);
    const cleared = await edit(both, shop, null);
    expect(await cells(twin, shops.id)).toEqual({ Marché: null, Boulanger: null });
    await wayBack(shop, cleared);
    expect(await cells(shop.id)).toEqual({ Lait: [market], Pain: [market] });
  });

  it("keep what a cell holds already, in the trash or gone", async () => {
    const who = await addProp("Qui", "person");
    const [aliceId, borisId] = [await alice.id(), await boris.id()];
    const [milk, bread] = [await addRow("Lait", { [shop.id]: [baker], [who.id]: [aliceId] }), await addRow("Pain")];
    await boris.post(`/api/databases/${shops.id}/rows/delete`, { ids: [baker] });
    const added = await edit([milk, bread], shop, [market], "add");
    expect(added.cells[0]).toEqual({ rowId: milk, before: [baker], after: [baker, market] });
    // A row in the trash can't be given anew, but goes back to where it was.
    expect((await send({ ids: [milk, bread], propertyId: shop.id, value: [baker], mode: "add" })).statusCode).toBe(400);
    const replaced = await edit([milk, bread], shop, [market]);
    await wayBack(shop, replaced);
    // The table leaves out what is in the trash; the cell has it.
    expect((app.db.select({ props: pages.props }).from(pages).where(eq(pages.id, milk)).get()!.props as Record<string, unknown>)[shop.id]).toEqual([baker, market]);
    expect((await edit([milk, bread], shop, [baker], "remove")).changed).toBe(1);

    app.db.update(pages).set({ props: { [who.id]: [aliceId, "gone"] } }).where(eq(pages.id, milk)).run();
    const people = await edit([milk, bread], who, [borisId], "add");
    expect(await cells(who.id)).toEqual({ Lait: [aliceId, "gone", borisId], Pain: [borisId] });
    expect((await send({ ids: [milk], propertyId: who.id, value: ["gone"], mode: "add" })).statusCode).toBe(400);
    // Whose account was deleted since is left out on the way back.
    expect((await wayBack(who, people)).json()).toMatchObject({ changed: 2, stayed: 0 });
    expect(await cells(who.id)).toEqual({ Lait: [aliceId], Pain: null });
    expect(app.db.select().from(users).where(eq(users.id, "gone")).get()).toBeUndefined();
  });

  it("need the right to edit the other database when both sides show them, also to go back", async () => {
    const milk = await addRow("Lait");
    const aliceId = await alice.id();
    await boris.put(`/api/pages/${list.id}/shares`, { userId: aliceId, role: "editor" });
    await boris.put(`/api/pages/${shops.id}/shares`, { userId: aliceId, role: "viewer" });
    for (const value of [[market], null]) expect((await send({ ids: [milk], propertyId: shop.id, value }, alice)).statusCode).toBe(404);
    const done = await edit([milk], shop, [market]);
    expect((await wayBack(shop, done, alice)).statusCode).toBe(404);
    expect(await cells(shop.id)).toEqual({ Lait: [market] });
  });

  it("give several rows one parent, but not the same sub-items, and close no loop", async () => {
    const set = await boris.put(`/api/databases/${list.id}/structure`, { subItems: true, dependencies: true });
    const props = set.json().properties as DatabaseProperty[];
    const sub = subItemProps(props)!;
    const deps = dependencyProps(props)!;
    const [party, drinks, tea, milk] = [await addRow("Fête"), await addRow("Boissons"), await addRow("Thé"), await addRow("Lait")];
    await patch(tea, { [sub.parent.id]: [party] });
    const done = await edit([tea, milk], sub.parent, [drinks]);
    expect(await cells(sub.children.id)).toEqual({ Fête: null, Boissons: [tea, milk], Thé: null, Lait: null });
    await wayBack(sub.parent, done);
    expect(await cells(sub.children.id)).toEqual({ Fête: [tea], Boissons: null, Thé: null, Lait: null });

    for (const [prop, value, mode] of [
      [sub.children, [tea], "set"],
      [sub.children, null, "set"],
      [sub.parent, [drinks], "add"],
      [sub.parent, [party, drinks], "set"],
    ] as const)
      expect((await send({ ids: [party, milk], propertyId: prop.id, value, mode })).statusCode).toBe(400);
    // Its own sub-item, and itself.
    expect((await send({ ids: [milk, party], propertyId: sub.parent.id, value: [tea] })).json().error).toBe("link_loop");
    expect((await send({ ids: [milk, party], propertyId: sub.parent.id, value: [party] })).json().error).toBe("self_link");
    // The milk would end up waiting for itself; the party, which could wait for the tea, doesn't either then.
    await patch(tea, { [deps.blockedBy.id]: [drinks] });
    await patch(drinks, { [deps.blockedBy.id]: [milk] });
    expect((await send({ ids: [party, milk], propertyId: deps.blockedBy.id, value: [tea], mode: "add" })).json().error).toBe("link_loop");
    expect((await cells(deps.blockedBy.id)).Fête).toBeNull();
  });
});

describe("dates that other rows wait on", () => {
  it("move those rows once, but not the ones given the date themselves, and back", async () => {
    const date = await addProp("Date", "date");
    const set = await boris.put(`/api/databases/${list.id}/structure`, { dependencies: true });
    const { blocks } = dependencyProps(set.json().properties)!;
    await boris.patch(`/api/databases/${list.id}/properties/${blocks.id}`, { config: { ...blocks.config, shiftDependents: true } });
    const on = (day: string) => ({ [date.id]: { start: `2026-12-${day}`, end: null } });
    const cake = await addRow("Gâteau", on("20"));
    const candles = await addRow("Bougies", { ...on("12"), [blocks.id]: [cake] });
    const flour = await addRow("Farine", { ...on("10"), [blocks.id]: [candles] });
    const starts = async () => Object.fromEntries(Object.entries(await cells(date.id)).map(([title, v]) => [title, (v as { start: string }).start.slice(8)]));
    for (const ids of [[flour, candles], [candles, flour]]) {
      const done = await edit(ids, date, { start: "2026-12-12", end: null });
      // "Bougies" has the day already: it stays there, and so does what waits on it.
      expect(done.changed).toBe(1);
      expect(await starts()).toEqual({ Gâteau: "20", Bougies: "12", Farine: "12" });
      expect((await wayBack(date, done)).json()).toMatchObject({ changed: 1, stayed: 0 });
      expect(await starts()).toEqual({ Gâteau: "20", Bougies: "12", Farine: "10" });
      const later = await edit(ids, date, { start: "2026-12-15", end: null });
      expect(await starts()).toEqual({ Gâteau: "23", Bougies: "15", Farine: "15" });
      await wayBack(date, later);
      expect(await starts()).toEqual({ Gâteau: "20", Bougies: "12", Farine: "10" });
    }
  });
});

describe("the way back of dates that other rows wait on", () => {
  it("leaves a row where it is that is out of reach by now, and what waits on it", async () => {
    const date = await addProp("Date", "date");
    const { blocks } = dependencyProps((await boris.put(`/api/databases/${list.id}/structure`, { dependencies: true })).json().properties)!;
    await boris.patch(`/api/databases/${list.id}/properties/${blocks.id}`, { config: { ...blocks.config, shiftDependents: true } });
    const on = (day: string) => ({ [date.id]: { start: `2026-12-${day}`, end: null } });
    const cake = await addRow("Gâteau", on("24"));
    const candles = await addRow("Bougies", { ...on("20"), [blocks.id]: [cake] });
    const flour = await addRow("Farine", { ...on("10"), [blocks.id]: [candles] });
    const starts = async () => Object.fromEntries(Object.entries(await cells(date.id)).map(([title, v]) => [title, (v as { start: string }).start.slice(8)]));
    const done = await edit([flour, candles], date, { start: "2026-12-15", end: null });
    expect(await starts()).toEqual({ Gâteau: "19", Bougies: "15", Farine: "15" });
    await boris.patch(`/api/pages/${candles}`, { locked: true });
    const back = (await wayBack(date, done)).json() as RowsEdited;
    expect(back).toMatchObject({ changed: 1, stayed: 1 });
    // Nothing is said of the cells of a row that may not even be read any more.
    expect(back.cells.map((c) => c.rowId)).toEqual([flour]);
    expect(await starts()).toEqual({ Gâteau: "19", Bougies: "15", Farine: "10" });

    // Once it can be changed again, it goes back too, and what waits on it.
    await boris.patch(`/api/pages/${candles}`, { locked: false });
    expect((await wayBack(date, done)).json()).toMatchObject({ changed: 1, stayed: 1 });
    expect(await starts()).toEqual({ Gâteau: "24", Bougies: "20", Farine: "10" });
  });
});

describe("what follows a change of several rows", () => {
  it("runs a routine once for each row that changed, and not for the others", async () => {
    const status = await addProp("Statut", "select", options("À faire", "Fait"));
    const log = await createDb("Journal");
    const title = log.properties.find((p) => p.type === "title")!.id;
    const made = await boris.post(`/api/databases/${list.id}/automations`, {
      trigger: { type: "property_changed", propertyId: status.id, to: "fait" },
      steps: [{ type: "add_row", databaseId: log.id, values: { [title]: "{{row.title}}" } }],
    });
    expect(made.statusCode, made.body).toBe(200);
    const [one, two, three] = [await addRow("Un"), await addRow("Deux", { [status.id]: "fait" }), await addRow("Trois")];
    const logged = async () => (await getDb(log.id)).rows.map((r) => r.title).sort();
    const done = await edit([one, two, three], status, "fait");
    expect(done).toMatchObject({ changed: 2, automationsRan: true });
    await app.automations.idle();
    expect(await logged()).toEqual(["Trois", "Un"]);
    expect(await wayBack(status, done).then((res) => res.json().automationsRan)).toBeUndefined();
    await app.automations.idle();
    expect(await logged()).toEqual(["Trois", "Un"]);
  });

  it("reaches the search, a synced desktop and the other people's tables", async () => {
    const note = await addProp("Note", "text");
    const [one, two] = [await addRow("Un"), await addRow("Deux")];
    await boris.put(`/api/pages/${list.id}/shares`, { userId: await alice.id(), role: "viewer" });
    const seen = (await alice.get(`/api/databases/${list.id}`)).headers.etag as string;
    const asks = () => alice.request("GET", `/api/databases/${list.id}`, undefined, { "if-none-match": seen });
    const changes = async (since: number) => (await boris.get(`/api/sync/${ws}/changes?since=${since}&peer=desktop-peer-1`)).json() as { seq: number; changes: { id: string }[] };
    const { seq } = await changes(0);
    expect((await asks()).statusCode).toBe(304);
    await edit([one, two], note, "pastèque");
    expect((await asks()).statusCode).toBe(200);
    expect(new Set((await changes(seq)).changes.map((c) => c.id))).toEqual(new Set([one, two]));
    const found = (await boris.get("/api/search?q=past%C3%A8que")).json().results as { id: string }[];
    expect(found.map((r) => r.id).sort()).toEqual([one, two].sort());
  });

  it("takes hundreds of rows with links in one go", async () => {
    const shops = await createDb("Magasins");
    const shop = await addProp("Magasin", "relation", { databaseId: shops.id }, { twoWay: true });
    const market = await addRow("Marché", {}, shops.id);
    const csv = ["Nom", ...Array.from({ length: 300 }, (_, i) => `Ligne ${i}`)].join("\n");
    expect((await boris.post(`/api/databases/${list.id}/import`, { csv })).statusCode).toBe(200);
    const ids = (await getDb()).rows.map((r) => r.id);
    expect(ids).toHaveLength(300);
    const done = await edit(ids, shop, [market], "add");
    expect(done.changed).toBe(300);
    expect((await wayBack(shop, done)).json()).toMatchObject({ changed: 300, stayed: 0 });
    expect(Object.values(await cells(shop.id)).every((v) => v === null)).toBe(true);
  });
});

describe("the way back", () => {
  it("leaves the rows that somebody changed since, and those out of reach, as they are", async () => {
    const kind = await addProp("Genre", "select", options("A", "B", "C"));
    const names = ["Un", "Changée", "Jetée", "Verrouillée", "Déjà"];
    const ids: string[] = [];
    for (const name of names) ids.push(await addRow(name, { [kind.id]: name === "Déjà" ? "b" : "a" }));
    const done = await edit(ids, kind, "b");
    expect(done.changed).toBe(4);
    await patch(ids[1]!, { [kind.id]: "c" });
    await boris.post(`/api/databases/${list.id}/rows/delete`, { ids: [ids[2]] });
    await boris.patch(`/api/pages/${ids[3]}`, { locked: true });
    // Changed since as well, but not by what is taken back.
    await patch(ids[4]!, { [kind.id]: "c" });
    const res = await wayBack(kind, done);
    expect(res.json()).toMatchObject({ changed: 1, stayed: 3 });
    expect(await cells(kind.id)).toEqual({ Un: "a", Changée: "c", Verrouillée: "b", Déjà: "c" });
    // A second time there is nothing left to do.
    expect((await wayBack(kind, done)).json()).toMatchObject({ changed: 0, stayed: 4 });
  });

  it("takes only values of the column, empties what was deleted since, and stops at another type", async () => {
    const kind = await addProp("Genre", "select", options("A", "B"));
    const one = await addRow("Un", { [kind.id]: "a" });
    const done = await edit([one], kind, "b");
    for (const before of ["z", 5, { start: 1 }, [null]]) {
      const res = await send({ propertyId: kind.id, type: "select", back: [{ rowId: one, before, after: "c" }] });
      expect(res.json(), JSON.stringify(before)).toMatchObject({ changed: 0 });
    }
    expect((await send({ propertyId: kind.id, type: "select", back: [{ rowId: one, before: 5, after: "b" }] })).json()).toMatchObject({ changed: 0, stayed: 1 });
    await boris.patch(`/api/databases/${list.id}/properties/${kind.id}`, { deleteOption: "a" });
    expect((await wayBack(kind, done)).json()).toMatchObject({ changed: 1, cells: [{ rowId: one, before: "b", after: null }] });

    const again = await edit([one], kind, "b");
    await boris.patch(`/api/databases/${list.id}/properties/${kind.id}`, { type: "text" });
    const other = await wayBack(kind, again);
    expect([other.statusCode, other.json().error]).toEqual([409, "column_changed"]);
  });

  it("tells nothing to somebody who can't see the database", async () => {
    const kind = await addProp("Genre", "select", options("A", "B"));
    const one = await addRow("Un", { [kind.id]: "a" });
    const done = await edit([one], kind, "b");
    expect((await wayBack(kind, done, alice)).statusCode).toBe(404);
    await boris.put(`/api/pages/${list.id}/shares`, { userId: await alice.id(), role: "viewer" });
    expect((await wayBack(kind, done, alice)).json()).toMatchObject({ changed: 0, stayed: 1, cells: [] });
    expect(await cells(kind.id)).toEqual({ Un: "b" });
  });
});
