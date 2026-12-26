import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { fromOlderPage, withChangedOption, type DatabaseProperty, type SelectOption } from "@whispmind/shared";
import { databaseProperties } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// One option of a column changed or deleted, sent on its own: whoever's older copy of the column it was made from, no other option
// goes, and no cell but those of a deleted one is emptied. Pages of the app from before that still send every option they know.

const option = (id: string, name = id, group?: SelectOption["group"]): SelectOption => ({ id, name, color: "gray", ...(group ? { group } : {}) });

describe("the options that a page from before the update sends", () => {
  const stored = [option("a"), option("b"), option("c")];
  const ids = (options: SelectOption[]) => options.map((o) => o.id);

  it("lose the one that was deleted, when that is all that is different", () => {
    expect(ids(fromOlderPage("select", stored, [option("a"), option("c")], true))).toEqual(["a", "c"]);
  });

  it("keep what the page didn't know of", () => {
    const red = { ...option("a"), color: "red" as const };
    // One was recoloured, renamed, added or moved to another category, or another setting was changed.
    expect(fromOlderPage("select", stored, [red, option("b")], true)).toEqual([red, option("b"), option("c")]);
    expect(ids(fromOlderPage("select", stored, [option("a", "A!"), option("b")], true))).toEqual(["a", "b", "c"]);
    expect(ids(fromOlderPage("select", stored, [option("a"), option("b"), option("new")], true))).toEqual(["a", "b", "new", "c"]);
    expect(ids(fromOlderPage("select", stored, [option("a"), option("b")], false))).toEqual(["a", "b", "c"]);
    // Two are missing: one may have been deleted, but nobody can say which. The person sees both again, and deletes it once more.
    expect(ids(fromOlderPage("select", stored, [option("a")], true))).toEqual(["a", "b", "c"]);
    const stages = [option("new", "New", "todo"), option("done", "Finished", "done")];
    expect(fromOlderPage("status", stages, [option("new", "New", "in_progress")], true)).toEqual([option("new", "New", "in_progress"), option("done", "Finished", "done")]);
  });

  it("change one by its id, and nothing when it isn't there", () => {
    expect(withChangedOption("select", stored, { id: "b", color: "red" })).toEqual([option("a"), { ...option("b"), color: "red" }, option("c")]);
    expect(withChangedOption("select", stored, { id: "z", name: "Z" })).toEqual(stored);
  });
});

describe("one option of a column", () => {
  let app: FastifyInstance;
  let boris: Client;
  let db: string;
  let path: string;
  let prop: DatabaseProperty;
  /** The column as a page loaded it, before somebody else added "now" and used it in a row. */
  let older: DatabaseProperty["config"];
  let row: string;

  const column = async () => ((await boris.get(`/api/databases/${db}`)).json().database.properties as DatabaseProperty[]).find((p) => p.id === prop.id)!;
  const options = async () => (await column()).config.options!;
  const cell = async (id = row) => (await boris.get(`/api/databases/${db}/rows/${id}`)).json().row.values[prop.id] ?? null;
  const addRow = async (value: unknown): Promise<string> => (await boris.post(`/api/databases/${db}/rows`, { values: { [prop.id]: value } })).json().row.id;
  const change = async (body: object, c: Client = boris, headers?: Record<string, string>) => {
    const res = await c.request("PATCH", path, body, headers);
    expect(res.statusCode, res.body).toBe(200);
    return res.json().property.config.options as SelectOption[];
  };
  const make = async (type: string, list: SelectOption[], used: unknown) => {
    prop = (await boris.post(`/api/databases/${db}/properties`, { name: type, type, config: { options: list, pageVisibility: "hideEmpty" } })).json().property;
    path = `/api/databases/${db}/properties/${prop.id}`;
    older = prop.config;
    await change({ addOption: { id: "now", name: "At once", color: "green" } });
    row = await addRow(used);
  };

  beforeEach(async () => {
    app = await makeApp();
    boris = await setupAdmin(app);
    db = (await boris.post("/api/databases", { workspaceId: await boris.personalWorkspace(), parentId: null, title: "Ideas" })).json().database.id;
    await make("select", [option("low", "Low"), option("high", "High")], "now");
  });
  afterEach(() => app.close());

  it("gets another name, color or category, and everything else stays as it is stored", async () => {
    expect(await change({ updateOption: { id: "low", color: "red" } })).toEqual([{ ...option("low", "Low"), color: "red" }, option("high", "High"), { id: "now", name: "At once", color: "green" }]);
    expect((await change({ updateOption: { id: "low", name: " Later " } }))[0]).toEqual({ id: "low", name: "Later", color: "red" });
    expect(await cell()).toBe("now");
    expect((await column()).config.pageVisibility).toBe("hideEmpty");

    await make("status", [option("new", "New", "todo"), option("done", "Finished", "done")], "now");
    expect((await change({ updateOption: { id: "new", group: "done" } })).map((o) => [o.id, o.group])).toEqual([["now", "todo"], ["new", "done"], ["done", "done"]]);
    expect(await cell()).toBe("now");
  });

  it("is deleted alone, with the cells that hold it and the default value that names it", async () => {
    await make("multi_select", [option("low", "Low"), option("high", "High")], ["now", "low"]);
    await change({ config: { default: ["low", "high"] } });
    expect((await change({ deleteOption: "low" })).map((o) => o.id)).toEqual(["high", "now"]);
    expect(await cell()).toEqual(["now"]);
    expect((await column()).config.default).toEqual(["high"]);
    const written = () => app.db.select({ at: databaseProperties.syncClock }).from(databaseProperties).where(eq(databaseProperties.id, prop.id)).get()!.at;
    // Gone already: nothing is written, and so nothing sent to the desktop apps.
    app.db.update(databaseProperties).set({ syncClock: 5 }).where(eq(databaseProperties.id, prop.id)).run();
    const before = written();
    await change({ deleteOption: "low" });
    await change({ updateOption: { id: "high", name: "High" } });
    expect(written()).toBe(before);
  });

  it("can't be changed once somebody deleted it, and the message says so", async () => {
    await change({ deleteOption: "low" });
    const res = await boris.patch(path, { updateOption: { id: "low", color: "red" } });
    expect([res.statusCode, res.json().error]).toEqual([404, "unknown_option"]);
    expect(res.json().message).toBe("Cette option n'existe plus\u00a0: quelqu'un l'a supprimée.");
    expect((await options()).map((o) => o.id)).toEqual(["high", "now"]);
  });

  it("is refused with settings, a type or a second change, and on a column without options", async () => {
    for (const other of [{ config: {} }, { type: "text" }, { optionOrder: ["high"] }, { addOption: option("x") }, { deleteOption: "high" }]) {
      expect((await boris.patch(path, { updateOption: { id: "low", name: "X" }, ...other })).statusCode, JSON.stringify(other)).toBe(400);
    }
    const note = (await boris.post(`/api/databases/${db}/properties`, { name: "Note", type: "text" })).json().property;
    expect((await boris.patch(`/api/databases/${db}/properties/${note.id}`, { deleteOption: "low" })).statusCode).toBe(400);
    expect(await options()).toHaveLength(3);
  });

  it("is only changed by those who may change the column", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    await boris.put(`/api/pages/${db}/shares`, { userId: await alice.id(), role: "viewer" });
    for (const body of [{ updateOption: { id: "low", name: "X" } }, { deleteOption: "low" }]) expect((await alice.patch(path, body)).statusCode).toBe(404);
    await boris.patch(`/api/pages/${db}`, { locked: true });
    expect((await boris.patch(path, { deleteOption: "low" })).statusCode).toBe(423);
  });

  it("can be counted before it is deleted: the entries that have it, without those in the trash", async () => {
    const count = async (operator: string, value: string) => {
      const res = await boris.post(`/api/databases/${db}/query`, { filters: [{ propertyId: prop.id, operator, value }], limit: 1, columns: [prop.id] });
      expect(res.statusCode, res.body).toBe(200);
      return res.json().total as number;
    };
    await addRow("now");
    const gone = await addRow("now");
    expect([await count("is", "now"), await count("is", "low")]).toEqual([3, 0]);
    await boris.delete(`/api/pages/${gone}`);
    expect(await count("is", "now")).toBe(2);
    await make("multi_select", [option("low", "Low"), option("high", "High")], ["now", "low"]);
    await addRow(["high"]);
    expect([await count("contains", "now"), await count("contains", "high"), await count("contains", "low")]).toEqual([1, 1, 1]);
    await make("status", [option("new", "New", "todo"), option("done", "Finished", "done")], "done");
    expect([await count("is", "done"), await count("is", "new")]).toEqual([1, 0]);
  });

  it("that is to go only while it is unused stays when an entry has got it by then, and goes otherwise", async () => {
    const unused = `${path}?guard=removal`;
    const refused = await boris.patch(unused, { deleteOption: "now" });
    expect([refused.statusCode, refused.json().error]).toEqual([409, "values_present"]);
    expect(await cell()).toBe("now");
    expect(await options()).toHaveLength(3);
    expect((await boris.patch(unused, { deleteOption: "low" })).statusCode).toBe(200);
    expect((await options()).map((o) => o.id)).toEqual(["high", "now"]);
    expect(await cell()).toBe("now");
  });

  it("stays when the settings are changed without the options", async () => {
    await change({ config: { default: "high" } });
    expect((await column()).config).toEqual({ options: await options(), default: "high" });
    expect(await options()).toHaveLength(3);
    expect(await cell()).toBe("now");
  });

  describe("in the whole list that a page from before the update sends", () => {
    const sent = (list: SelectOption[], rest: object = {}) => change({ config: { ...older, ...rest, options: list } });

    it("is recoloured, renamed or deleted there, and one that the page doesn't know of stays with its cells", async () => {
      const [low, high] = older.options!;
      expect((await sent([{ ...low!, color: "red" }, high!])).map((o) => [o.id, o.color])).toEqual([["low", "red"], ["high", "gray"], ["now", "green"]]);
      expect(await cell()).toBe("now");
      // Two are missing by now, and nobody can say which of them was meant: none goes.
      expect(await sent([high!])).toHaveLength(3);
      // The page has read the column again since, and it is deleted.
      const known = await options();
      expect((await sent(known.filter((o) => o.id !== "low"))).map((o) => o.id)).toEqual(["high", "now"]);
      expect(await cell()).toBe("now");
      expect((await sent((await options()).filter((o) => o.id !== "now"))).map((o) => o.id)).toEqual(["high"]);
      expect(await cell()).toBeNull();
    });

    it("stays too when another setting is changed with the older list", async () => {
      await sent(older.options!, { default: "low" });
      expect((await options()).map((o) => o.id)).toEqual(["low", "high", "now"]);
      expect((await column()).config.default).toBe("low");
      expect(await cell()).toBe("now");
    });
  });

  it("goes when a program leaves it out of the list it sends with a token, as the API says", async () => {
    const token = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [await boris.personalWorkspace()], readOnly: false, expiresInDays: null })).json().token as string;
    const script = new Client(app);
    const list = [{ ...option("low", "Low"), color: "red" }, option("new", "New")];
    expect((await change({ config: { options: list } }, script, { authorization: `Bearer ${token}` })).map((o) => o.id)).toEqual(["low", "new"]);
    expect(await cell()).toBeNull();
  });
});
