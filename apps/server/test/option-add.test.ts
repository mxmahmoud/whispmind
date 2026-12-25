import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { OPTION_NAME_MAX, OPTIONS_MAX, selectOptionSchema, withNewOption, type DatabaseProperty, type SelectOption } from "@whispmind/shared";
import { databaseProperties } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// A new option of a column, sent on its own (`addOption`): it is added to the options the server has, whoever's copy of
// the column it was made from, so it never takes away one that somebody else added meanwhile.

const option = (id: string, name: string, group?: SelectOption["group"]): SelectOption => ({ id, name, color: "gray", ...(group ? { group } : {}) });
const idsOf = (options: { id: string }[] | undefined) => (options ?? []).map((o) => o.id);

describe("a new option among those of a column", () => {
  const stored = [option("a", "Garden"), option("b", "Café")];

  it("goes last, and the others stay as they are", () => {
    const next = withNewOption("select", stored, { ...option("c", "Boat"), color: "red" });
    expect(next).toEqual({ options: [...stored, { id: "c", name: "Boat", color: "red" }], option: { id: "c", name: "Boat", color: "red" }, added: true });
    // The list it was given is left as it was.
    expect(idsOf(stored)).toEqual(["a", "b"]);
  });

  it("is not added when the id is there already, whatever its name", () => {
    const next = withNewOption("select", stored, option("a", "Boat"));
    expect(next).toEqual({ options: stored, option: stored[0], added: false });
  });

  it.each(["Café", "café", "CAFE", " cafe ", "Cafe\u0301"])("is not added when an option has its name, as the menu compares names (%j)", (name) => {
    expect(withNewOption("select", stored, option("new", name))).toEqual({ options: stored, option: stored[1], added: false });
  });

  it("takes the option of exactly that name before one that differs in capitals or accents", () => {
    const twins = [option("a", "cafe"), option("b", "Café")];
    expect(withNewOption("select", twins, option("new", "Café")).option.id).toBe("b");
    expect(withNewOption("select", twins, option("new", "CAFÉ")).option.id).toBe("a");
  });

  it("goes to the end of its category in a status, the first one when it names none", () => {
    const stages = [option("new", "New", "todo"), option("doing", "Under way", "in_progress"), option("done", "Finished", "done")];
    const later = withNewOption("status", stages, option("later", "Later"));
    expect(later.options.map((o) => [o.id, o.group])).toEqual([["new", "todo"], ["later", "todo"], ["doing", "in_progress"], ["done", "done"]]);
    expect(later.option).toEqual(option("later", "Later", "todo"));
    expect(idsOf(withNewOption("status", stages, option("paused", "Paused", "in_progress")).options)).toEqual(["new", "doing", "paused", "done"]);
    // Only a status has categories.
    expect(withNewOption("select", [], option("x", "X", "done")).option).toEqual(option("x", "X"));
  });
});

describe("the longest name of an option", () => {
  it("is the one the fields for it allow", () => {
    expect(selectOptionSchema.safeParse(option("a", "x".repeat(OPTION_NAME_MAX))).success).toBe(true);
    expect(selectOptionSchema.safeParse(option("a", "x".repeat(OPTION_NAME_MAX + 1))).success).toBe(false);
  });
});

describe("an option added to a column", () => {
  let app: FastifyInstance;
  let boris: Client;
  let alice: Client;
  let space: string;
  let db: string;
  let path: string;
  let prop: DatabaseProperty;

  const columns = async (c: Client = boris) => (await c.get(`/api/databases/${db}`)).json().database.properties as DatabaseProperty[];
  const column = async (id = prop.id) => (await columns()).find((p) => p.id === id)!;
  const names = async () => (await column()).config.options!.map((o) => o.name);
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
  const cell = async (row: string) => (await boris.get(`/api/databases/${db}/rows/${row}`)).json().row.values[prop.id] ?? null;
  const setCell = async (row: string, value: unknown) => expect((await boris.patch(`/api/databases/${db}/rows/${row}`, { values: { [prop.id]: value } })).statusCode).toBe(200);
  const clock = () => app.db.select({ at: databaseProperties.syncClock }).from(databaseProperties).where(eq(databaseProperties.id, prop.id)).get()!.at;
  /** Adds an option; the answer is the one to use. */
  const add = async (addOption: object, c: Client = boris): Promise<SelectOption> => {
    const res = await c.patch(path, { addOption });
    expect(res.statusCode, res.body).toBe(200);
    return res.json().option;
  };

  beforeEach(async () => {
    app = await makeApp();
    boris = await setupAdmin(app);
    alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    space = (await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id;
    db = (await boris.post("/api/databases", { workspaceId: space, parentId: null, title: "Ideas" })).json().database.id;
    prop = await addProp("Priority", "select", {
      options: [
        { id: "low", name: "Low", color: "gray" },
        { id: "high", name: "High", color: "red" },
      ],
    });
    path = `/api/databases/${db}/properties/${prop.id}`;
  });
  afterEach(async () => {
    await app.close();
  });

  it("leaves the option somebody else added a moment ago, and the cells that use it", async () => {
    // The column as a page loaded it, before somebody else added an option and used it.
    const older = prop.config;
    await add({ id: "now", name: "At once", color: "green" });
    const row = await addRow("now");

    const res = await boris.patch(path, { addOption: { id: "zz", name: "Zz", color: "red" } });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().option).toEqual({ id: "zz", name: "Zz", color: "red" });
    expect(res.json().property.config.options).toEqual([...older.options!, { id: "now", name: "At once", color: "green" }, { id: "zz", name: "Zz", color: "red" }]);
    expect(await names()).toEqual(["Low", "High", "At once", "Zz"]);
    expect(await cell(row)).toBe("now");

    // A page from before the update sends a new option with the older list: what it didn't know of stays all the same.
    expect((await boris.patch(path, { config: { ...older, options: [...older.options!, { id: "yy", name: "Yy", color: "red" }] } })).statusCode).toBe(200);
    expect(await names()).toEqual(["Low", "High", "Yy", "At once", "Zz"]);
    expect(await cell(row)).toBe("now");
  });

  it("is added once when it is sent twice", async () => {
    const sent = { id: "zz", name: "Zz", color: "red" };
    expect(await add(sent)).toEqual(sent);
    // A clock no write of today can give: any write of the column would replace it.
    app.db.update(databaseProperties).set({ syncClock: 5 }).where(eq(databaseProperties.id, prop.id)).run();
    const before = clock();
    expect(await add(sent)).toEqual(sent);
    // Under another name since: still that option.
    expect(await add({ ...sent, name: "Another" })).toEqual(sent);
    expect(await names()).toEqual(["Low", "High", "Zz"]);
    expect(clock()).toBe(before);
    await add({ id: "yy", name: "Yy" });
    expect(clock()).not.toBe(before);
  });

  it("is one option when two people add the same name at once, and both cells hold it", async () => {
    await boris.put(`/api/pages/${db}/shares`, { userId: await alice.id(), role: "editor" });
    const answers = await Promise.all([
      boris.patch(path, { addOption: { id: "one", name: "Waiting", color: "blue" } }),
      alice.patch(path, { addOption: { id: "two", name: " waiting ", color: "pink" } }),
    ]);
    expect(answers.map((a) => a.statusCode)).toEqual([200, 200]);
    const [mine, theirs] = answers.map((a) => a.json().option as SelectOption);
    expect(theirs).toEqual(mine);
    expect(await names()).toHaveLength(3);
    const rows = [await addRow(mine!.id), await addRow(theirs!.id)];
    expect(await Promise.all(rows.map(cell))).toEqual([mine!.id, mine!.id]);
  });

  it("changes nothing else of the column: its default value, its place on pages and its order stay", async () => {
    const config = { ...prop.config, default: "high", pageVisibility: "hideEmpty" };
    expect((await boris.patch(path, { config })).statusCode).toBe(200);
    const before = await column();
    await add({ id: "zz", name: "Zz" });
    const now = await column();
    expect(now).toEqual({ ...before, config: { ...before.config, options: [...before.config.options!, { id: "zz", name: "Zz", color: "gray" }] } });
  });

  it("works in a multi-select, and in a status within its category", async () => {
    prop = await addProp("Tags", "multi_select", { options: [option("x", "X"), option("y", "Y")] });
    path = `/api/databases/${db}/properties/${prop.id}`;
    const row = await addRow(["y", "x"]);
    expect(await add(option("z", "Z"))).toEqual(option("z", "Z"));
    expect(await cell(row)).toEqual(["y", "x"]);
    await setCell(row, ["y", "x", "z"]);
    expect(await cell(row)).toEqual(["y", "x", "z"]);

    prop = await addProp("Stage", "status", { options: [option("new", "New", "todo"), option("doing", "Under way", "in_progress"), option("done", "Finished", "done")] });
    path = `/api/databases/${db}/properties/${prop.id}`;
    expect(await add(option("later", "Later"))).toEqual(option("later", "Later", "todo"));
    expect(await add(option("paused", "Paused", "in_progress"))).toEqual(option("paused", "Paused", "in_progress"));
    expect((await column()).config.options!.map((o) => [o.id, o.group])).toEqual([
      ["new", "todo"],
      ["later", "todo"],
      ["doing", "in_progress"],
      ["paused", "in_progress"],
      ["done", "done"],
    ]);
  });

  it("comes with a new name or where the column shows on a page, and all of them are kept", async () => {
    const res = await boris.patch(path, { addOption: { id: "zz", name: "Zz" }, pageVisibility: "hideEmpty", name: "Urgency" });
    expect(res.statusCode, res.body).toBe(200);
    const now = await column();
    expect([now.name, now.config.pageVisibility]).toEqual(["Urgency", "hideEmpty"]);
    expect(idsOf(now.config.options)).toEqual(["low", "high", "zz"]);
  });

  it("is told apart from other changes: the answer names an option only when one was to be added", async () => {
    expect((await boris.patch(path, { name: "Urgency" })).json()).not.toHaveProperty("option");
    expect((await boris.patch(path, { optionOrder: ["high"] })).json()).not.toHaveProperty("option");
  });

  it("is refused with a type, settings or an order, on a column without options, and past the limits of an option", async () => {
    const note = await addProp("Note", "text");
    const zz = { id: "zz", name: "Zz", color: "red" };
    const refused = async (at: string, body: object) => {
      const res = await boris.patch(at, body);
      expect([res.statusCode, res.json().error], JSON.stringify(body).slice(0, 80)).toEqual([400, "invalid_input"]);
    };
    await refused(path, { addOption: zz, type: "multi_select" });
    await refused(path, { addOption: zz, type: "select" });
    await refused(path, { addOption: zz, config: prop.config });
    await refused(path, { addOption: zz, optionOrder: ["high"] });
    await refused(`/api/databases/${db}/properties/${note.id}`, { addOption: zz });
    await refused(path, { addOption: { ...zz, id: "" } });
    await refused(path, { addOption: { ...zz, id: "x".repeat(65) } });
    await refused(path, { addOption: { ...zz, name: "  " } });
    await refused(path, { addOption: { ...zz, name: "x".repeat(OPTION_NAME_MAX + 1) } });
    await refused(path, { addOption: { ...zz, color: "gold" } });
    await refused(path, { addOption: "Zz" });
    await refused(path, { addOption: [zz] });
    expect(await column()).toEqual(prop);
    expect((await column(note.id)).config).toEqual(note.config);
  });

  it("is refused when the column has as many options as it may, as settings with one more are", async () => {
    const full = [...prop.config.options!, ...Array.from({ length: OPTIONS_MAX - 2 }, (_, i) => option(`o${i}`, `Option ${i}`))];
    expect((await boris.patch(path, { config: { options: full } })).statusCode).toBe(200);
    const added = await boris.patch(path, { addOption: { id: "zz", name: "Zz" } });
    const whole = await boris.patch(path, { config: { options: [...full, option("zz", "Zz")] } });
    expect([added.statusCode, added.json().error]).toEqual([400, "invalid_input"]);
    expect([whole.statusCode, whole.json().error]).toEqual([400, "invalid_input"]);
    // The message says how many there may be, as that of the settings does.
    expect(added.json().message).toContain(String(OPTIONS_MAX));
    expect((await column()).config.options).toHaveLength(OPTIONS_MAX);
    // One that is there already can still be named.
    expect(await add({ id: "zz", name: "option 7" })).toEqual(full[9]);
    // Nor does an older list come to more with what it lacks.
    const older = await boris.patch(path, { config: { options: [...full.slice(0, -2), option("yy", "Yy"), option("zz", "Zz")] } });
    expect([older.statusCode, older.json().error]).toEqual([400, "invalid_input"]);
    expect((await column()).config.options).toHaveLength(OPTIONS_MAX);
  });

  describe("may be added by those who may change the column, and nobody else", () => {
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
    let made = 0;
    /** The same answer to a new option as to the column's settings with one more option; refused, nothing is added. */
    const asForTheSettings = async (c: Client, allowed: boolean) => {
      const before = await column();
      const n = ++made;
      const added = await c.patch(path, { addOption: option(`n${n}`, `New ${n}`) });
      const after = await column();
      const whole = await c.patch(path, { config: { ...after.config, options: [...after.config.options!, option(`w${n}`, `Whole ${n}`)] } });
      expect(added.statusCode).toBe(whole.statusCode);
      expect(added.json().error).toBe(whole.json().error);
      expect(added.statusCode === 200, added.body).toBe(allowed);
      expect(idsOf(after.config.options)).toEqual([...idsOf(before.config.options), ...(allowed ? [`n${n}`] : [])]);
      return added;
    };
    const share = async (pageId: string, role: string) => {
      const res = await boris.put(`/api/pages/${pageId}/shares`, { userId: await alice.id(), role });
      expect(res.statusCode, res.body).toBe(200);
    };

    it("its owner and an editor of the database", async () => {
      await asForTheSettings(boris, true);
      await share(db, "editor");
      await asForTheSettings(alice, true);
    });

    it("not a viewer or a commenter of the database, nor somebody it is not shared with", async () => {
      expect((await asForTheSettings(alice, false)).statusCode).toBe(404);
      await share(db, "viewer");
      expect((await asForTheSettings(alice, false)).statusCode).toBe(404);
      await share(db, "commenter");
      await asForTheSettings(alice, false);
    });

    it("not an editor of a single row", async () => {
      await share(await addRow("low"), "editor");
      expect((await asForTheSettings(alice, false)).statusCode).toBe(404);
    });

    it("nobody while the database is locked", async () => {
      expect((await boris.patch(`/api/pages/${db}`, { locked: true })).statusCode).toBe(200);
      const res = await asForTheSettings(boris, false);
      expect([res.statusCode, res.json().error]).toEqual([423, "locked"]);
    });

    it("a guest as far as the invitation goes", async () => {
      await asForTheSettings(await guest(db, "viewer", "gina@example.com"), false);
      await asForTheSettings(await guest(db, "editor", "gino@example.com"), true);
    });

    it("not a token that only reads, or that is limited to another space", async () => {
      const reader = await asForTheSettings(await token([space], true), false);
      expect([reader.statusCode, reader.json().error]).toEqual([403, "token_read_only"]);
      expect((await asForTheSettings(await token([await boris.personalWorkspace()], false), false)).statusCode).toBe(404);
      await asForTheSettings(await token([space], false), true);
    });

    it("not somebody who is not signed in", async () => {
      expect((await asForTheSettings(new Client(app), false)).statusCode).toBe(401);
    });
  });
});
