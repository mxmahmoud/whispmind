import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { normalizeOptions, optionsInOrder, type DatabaseProperty, type SelectOption } from "@whispmind/shared";
import { databaseProperties } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// The order of a column's options, changed on its own (`optionOrder`): it never removes an option, whoever's copy of
// the column it was made from.

const option = (id: string, group?: SelectOption["group"]): SelectOption => ({ id, name: `Option ${id}`, color: "gray", ...(group ? { group } : {}) });
const idsOf = (options: { id: string }[] | undefined) => (options ?? []).map((o) => o.id);

describe("options put in another order", () => {
  const stored = ["a", "b", "c", "d"].map((id) => option(id));

  it("puts the named options first, in the order given", () => {
    expect(idsOf(optionsInOrder("select", stored, ["d", "b", "a", "c"]))).toEqual(["d", "b", "a", "c"]);
  });

  it("keeps the options it does not name at the end, in the order they have", () => {
    expect(idsOf(optionsInOrder("multi_select", stored, ["c"]))).toEqual(["c", "a", "b", "d"]);
    expect(idsOf(optionsInOrder("select", stored, []))).toEqual(["a", "b", "c", "d"]);
  });

  it("ignores ids it does not know, and counts a repeated one once, at its first place", () => {
    expect(idsOf(optionsInOrder("select", stored, ["gone", "c", "a", "c"]))).toEqual(["c", "a", "b", "d"]);
  });

  it("keeps a status by category, whatever order is asked for", () => {
    const status = [option("t1", "todo"), option("t2", "todo"), option("p1", "in_progress"), option("d1", "done")];
    const next = optionsInOrder("status", status, ["d1", "p1", "t2", "t1"]);
    expect(next.map((o) => [o.id, o.group])).toEqual([
      ["t2", "todo"],
      ["t1", "todo"],
      ["p1", "in_progress"],
      ["d1", "done"],
    ]);
  });

  it("returns exactly the stored options, also when two of them share an id", () => {
    const twins = [option("a"), { ...option("b"), name: "First" }, option("c"), { ...option("b"), name: "Second" }];
    const next = optionsInOrder("select", twins, ["b", "gone", "c"]);
    expect(next.map((o) => o.name)).toEqual(["First", "Second", "Option c", "Option a"]);
    const byName = (list: SelectOption[]) => [...list].sort((x, y) => x.name.localeCompare(y.name));
    expect(byName(next)).toEqual(byName(normalizeOptions("select", twins)));
    // The list it was given is left as it was.
    expect(twins.map((o) => o.name)).toEqual(["Option a", "First", "Option c", "Second"]);
  });
});

describe("the order of a column's options", () => {
  let app: FastifyInstance;
  let boris: Client;
  let alice: Client;
  let space: string;
  let db: string;
  let path: string;
  let prop: DatabaseProperty;

  const columns = async (c: Client = boris) => (await c.get(`/api/databases/${db}`)).json().database.properties as DatabaseProperty[];
  const column = async () => (await columns()).find((p) => p.id === prop.id)!;
  const order = async () => idsOf((await column()).config.options);
  const addProp = async (name: string, type: string, config: object = {}): Promise<DatabaseProperty> => {
    const res = await boris.post(`/api/databases/${db}/properties`, { name, type, config });
    expect(res.statusCode, res.body).toBe(200);
    return res.json().property;
  };
  const addRow = async (value: unknown): Promise<string> => {
    const res = await boris.post(`/api/databases/${db}/rows`, { values: { [prop.id]: value } });
    expect(res.statusCode, res.body).toBe(200);
    return res.json().row.id;
  };
  const cell = async (row: string) => (await boris.get(`/api/databases/${db}/rows/${row}`)).json().row.values[prop.id];
  const clock = () => app.db.select({ at: databaseProperties.syncClock }).from(databaseProperties).where(eq(databaseProperties.id, prop.id)).get()!.at;

  beforeEach(async () => {
    app = await makeApp();
    boris = await setupAdmin(app);
    alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    space = (await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id;
    db = (await boris.post("/api/databases", { workspaceId: space, parentId: null, title: "Ideas" })).json().database.id;
    prop = await addProp("Priority", "select", {
      options: [
        { id: "low", name: "Low", color: "gray" },
        { id: "mid", name: "Medium", color: "blue" },
        { id: "high", name: "High", color: "red" },
      ],
    });
    path = `/api/databases/${db}/properties/${prop.id}`;
  });
  afterEach(async () => {
    await app.close();
  });

  it("changes on its own: every option keeps its id, name and color, and every cell its value", async () => {
    const rows = [await addRow("low"), await addRow("high"), await addRow(null)];
    const res = await boris.patch(path, { optionOrder: ["high", "low", "mid"] });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().property.config.options).toEqual([
      { id: "high", name: "High", color: "red" },
      { id: "low", name: "Low", color: "gray" },
      { id: "mid", name: "Medium", color: "blue" },
    ]);
    expect(await order()).toEqual(["high", "low", "mid"]);
    expect(await Promise.all(rows.map(cell))).toEqual(["low", "high", null]);
  });

  it("never removes an option somebody added meanwhile, nor empties its cells", async () => {
    // The column as a page loaded it, before somebody else added an option and used it.
    const older = prop.config;
    const added = await boris.patch(path, { config: { ...older, options: [...older.options!, { id: "now", name: "At once", color: "green" }] } });
    expect(added.statusCode, added.body).toBe(200);
    const row = await addRow("now");

    const res = await boris.patch(path, { optionOrder: ["high", "mid", "low"] });
    expect(res.statusCode, res.body).toBe(200);
    expect(await order()).toEqual(["high", "mid", "low", "now"]);
    expect(await cell(row)).toBe("now");

    // The same older list sent whole takes the option away with its cells: what the order alone avoids.
    expect((await boris.patch(path, { config: { ...older, options: [...older.options!].reverse() } })).statusCode).toBe(200);
    expect(await order()).toEqual(["high", "mid", "low"]);
    expect((await cell(row)) ?? null).toBeNull();
  });

  it("keeps the values of a multi-select's cells, in the order they were chosen", async () => {
    prop = await addProp("Tags", "multi_select", { options: ["x", "y", "z"].map((id) => option(id)) });
    const row = await addRow(["z", "x"]);
    expect((await boris.patch(`/api/databases/${db}/properties/${prop.id}`, { optionOrder: ["y", "z", "x"] })).statusCode).toBe(200);
    expect(await order()).toEqual(["y", "z", "x"]);
    expect(await cell(row)).toEqual(["z", "x"]);
  });

  it("keeps a status by category, each option in its own", async () => {
    prop = await addProp("Stage", "status", {
      options: [option("new", "todo"), option("later", "todo"), option("doing", "in_progress"), option("done", "done")],
    });
    const res = await boris.patch(`/api/databases/${db}/properties/${prop.id}`, { optionOrder: ["done", "later", "doing", "new"] });
    expect(res.statusCode, res.body).toBe(200);
    expect((await column()).config.options!.map((o) => [o.id, o.group])).toEqual([
      ["later", "todo"],
      ["new", "todo"],
      ["doing", "in_progress"],
      ["done", "done"],
    ]);
  });

  it("writes nothing when the order stays the same", async () => {
    // A clock no write of today can give: any write of the column would replace it.
    app.db.update(databaseProperties).set({ syncClock: 5 }).where(eq(databaseProperties.id, prop.id)).run();
    const before = clock();
    for (const optionOrder of [["low", "mid", "high"], ["low"], ["gone"], []]) {
      const res = await boris.patch(path, { optionOrder });
      expect(res.statusCode, res.body).toBe(200);
    }
    expect(clock()).toBe(before);
    expect((await boris.patch(path, { optionOrder: ["mid"] })).statusCode).toBe(200);
    expect(clock()).not.toBe(before);
  });

  it("comes with a new name or where the column shows on a page, and all of them are kept", async () => {
    const res = await boris.patch(path, { optionOrder: ["high"], pageVisibility: "hideEmpty", name: "Urgency" });
    expect(res.statusCode, res.body).toBe(200);
    const now = await column();
    expect(now.name).toBe("Urgency");
    expect(now.config.pageVisibility).toBe("hideEmpty");
    expect(idsOf(now.config.options)).toEqual(["high", "low", "mid"]);
  });

  it("is refused with a type or with settings, on a column without options, and past its limits", async () => {
    const note = await addProp("Note", "text");
    const refused = async (at: string, body: object) => {
      const res = await boris.patch(at, body);
      expect([res.statusCode, res.json().error], JSON.stringify(body).slice(0, 80)).toEqual([400, "invalid_input"]);
    };
    await refused(path, { optionOrder: ["high"], type: "multi_select" });
    await refused(path, { optionOrder: ["high"], type: "select" });
    await refused(path, { optionOrder: ["high"], config: prop.config });
    await refused(`/api/databases/${db}/properties/${note.id}`, { optionOrder: ["high"] });
    await refused(path, { optionOrder: Array.from({ length: 501 }, (_, i) => `o${i}`) });
    await refused(path, { optionOrder: ["x".repeat(65)] });
    await refused(path, { optionOrder: [""] });
    await refused(path, { optionOrder: "high" });
    const now = await column();
    expect(now.type).toBe("select");
    expect(now.config).toEqual(prop.config);
  });

  describe("may be changed by those who may change the column, and nobody else", () => {
    /** A client that shows a personal token instead of the session cookie. */
    class TokenClient extends Client {
      constructor(
        app: FastifyInstance,
        private token: string,
      ) {
        super(app);
      }
      request(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
        return super.request(method, url, body, { authorization: `Bearer ${this.token}`, ...headers });
      }
    }
    const token = async (workspaceIds: string[], readOnly: boolean) => {
      const res = await boris.post("/api/tokens", { name: "Script", workspaceIds, readOnly, expiresInDays: null });
      expect(res.statusCode, res.body).toBe(200);
      return new TokenClient(app, res.json().token);
    };
    const guest = async (pageId: string, role: string, email: string) => {
      const res = await boris.post(`/api/pages/${pageId}/guests`, { email, role });
      expect(res.statusCode, res.body).toBe(200);
      const c = new Client(app);
      const accepted = await c.post(`/api/invitations/${res.json().url.split("/invite/")[1]}/accept`, { name: "Gina", email, password: "gina-password", locale: "en" });
      expect(accepted.statusCode, accepted.body).toBe(200);
      return c;
    };
    /** The same answer to a new order as to a new name of the column; refused, the order stays. */
    const asForARename = async (c: Client, allowed: boolean) => {
      const before = await order();
      const wanted = [...before].reverse();
      const reordered = await c.patch(path, { optionOrder: wanted });
      const after = await order();
      const renamed = await c.patch(path, { name: "Renamed" });
      expect(reordered.statusCode).toBe(renamed.statusCode);
      expect(reordered.json().error).toBe(renamed.json().error);
      expect(reordered.statusCode === 200, reordered.body).toBe(allowed);
      expect(after).toEqual(allowed ? wanted : before);
      return reordered;
    };
    const share = async (pageId: string, role: string) => {
      const res = await boris.put(`/api/pages/${pageId}/shares`, { userId: await alice.id(), role });
      expect(res.statusCode, res.body).toBe(200);
    };

    it("its owner and an editor of the database", async () => {
      await asForARename(boris, true);
      await share(db, "editor");
      await asForARename(alice, true);
    });

    it("not a viewer or a commenter of the database, nor somebody it is not shared with", async () => {
      expect((await asForARename(alice, false)).statusCode).toBe(404);
      await share(db, "viewer");
      expect((await asForARename(alice, false)).statusCode).toBe(404);
      await share(db, "commenter");
      await asForARename(alice, false);
    });

    it("not an editor of a single row", async () => {
      await share(await addRow("low"), "editor");
      expect((await asForARename(alice, false)).statusCode).toBe(404);
    });

    it("nobody while the database is locked", async () => {
      expect((await boris.patch(`/api/pages/${db}`, { locked: true })).statusCode).toBe(200);
      const res = await asForARename(boris, false);
      expect([res.statusCode, res.json().error]).toEqual([423, "locked"]);
    });

    it("a guest as far as the invitation goes", async () => {
      await asForARename(await guest(db, "viewer", "gina@example.com"), false);
      const editor = await guest(db, "editor", "gino@example.com");
      const rename = await editor.patch(path, { name: "By the guest" });
      await asForARename(editor, rename.statusCode === 200);
    });

    it("not a token that only reads, or that is limited to another space", async () => {
      const reader = await asForARename(await token([space], true), false);
      expect([reader.statusCode, reader.json().error]).toEqual([403, "token_read_only"]);
      expect((await asForARename(await token([await boris.personalWorkspace()], false), false)).statusCode).toBe(404);
      await asForARename(await token([space], false), true);
    });

    it("not somebody who is not signed in", async () => {
      expect((await asForARename(new Client(app), false)).statusCode).toBe(401);
    });
  });
});
