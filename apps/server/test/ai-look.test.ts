import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { AI_LOOK_LIMITS, shiftDate, zonedMinute, type DatabaseProperty } from "@whispmind/shared";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import type { ChangeTarget, ChangeTool } from "../src/ai-changes.js";
import { aiFence } from "../src/ai-fence.js";
import { addressesAsked, addressesIn, answerSources, answerState, answerTargets, days, find, help, holdsAddress, lookLabel, lookUp, page, pagesLinked, read, table, web, webAsked, webGuard, type LookContext } from "../src/ai-look.js";
import { AiProviderError, type AiPassage, type AiProvider, type AiRetrieveRequest, type AiSearchRequest } from "../src/ai-types.js";
import { placesOf } from "../src/ai-words.js";
import { pages } from "../src/db/schema.js";

describe("what an answer gathers", () => {
  it("numbers each source once, however often it is given, and a page of the web by its address", () => {
    const sources = answerSources();
    expect(sources.number({ type: "page", id: "a", title: "Pool" })).toBe(1);
    // A section of the help may have the id of a page: it is another source.
    expect(sources.number({ type: "help", id: "a", title: "Sharing" })).toBe(2);
    expect(sources.number({ type: "web", url: "https://www.example.org/pool/?utm_source=mail", title: "Opening hours" })).toBe(3);
    expect(sources.number({ type: "page", id: "a", title: "Pool, renamed since" })).toBe(1);
    // The same page of the web, written another way.
    expect(sources.number({ type: "web", url: "https://example.org/pool", title: "" })).toBe(3);
    expect(sources.number({ type: "web", url: "https://example.org/pool?day=sunday", title: "Sundays" })).toBe(4);
    expect(sources.number({ type: "page", id: "b", title: "" })).toBe(5);
    expect(sources.list()).toEqual([
      { n: 1, type: "page", id: "a", title: "Pool" },
      { n: 2, type: "help", id: "a", title: "Sharing" },
      { n: 3, type: "web", url: "https://www.example.org/pool/?utm_source=mail", title: "Opening hours" },
      { n: 4, type: "web", url: "https://example.org/pool?day=sunday", title: "Sundays" },
      { n: 5, type: "page", id: "b", title: "Untitled" },
    ]);
    expect(sources.of(3)).toMatchObject({ type: "web", title: "Opening hours" });
    for (const none of [0, 6, -1, 1.5]) expect(sources.of(none)).toBeUndefined();
    sources.clear();
    expect(sources.list()).toEqual([]);
    expect(sources.number({ type: "page", id: "b", title: "Bills" })).toBe(1);
  });

  const row = (id: string, ref: string, databaseId = "d"): ChangeTarget => ({ ref, kind: "row", id, title: id, spaceId: "s", current: false, databaseId, cells: "" });
  const page = (id: string, ref: string): ChangeTarget => ({ ref, kind: "page", id, title: id, spaceId: "s", current: false });
  const database = (id: string, ref: string): ChangeTarget => ({ ref, kind: "database", id, title: id, columns: [] });
  const space = (id: string, ref: string): ChangeTarget => ({ ref, kind: "space", id, title: id });

  it("keeps the ref that a place got first, and gives what is found later the next one of its kind", () => {
    const targets = answerTargets();
    expect(targets.add([row("a", "R1"), row("b", "R2"), database("d", "D1"), space("s", "S1"), page("p", "P1")]).map((t) => t.ref)).toEqual(["R1", "R2", "D1", "S1", "P1"]);
    // What is found later was numbered from 1 again: here a ref never comes to mean something else.
    const later = targets.add([row("c", "R1", "e"), row("a", "R2"), database("e", "D1"), space("s", "S1"), { ref: "T1", kind: "template", id: "builtin:plan", title: "Plan", about: "" }]);
    expect(later.map((t) => [t.id, t.ref])).toEqual([["c", "R3"], ["a", "R1"], ["e", "D2"], ["s", "S1"], ["builtin:plan", "T1"]]);
    expect(Object.fromEntries(targets.refs())).toEqual({ a: "R1", b: "R2", d: "D1", s: "S1", p: "P1", c: "R3", e: "D2", "builtin:plan": "T1" });
    expect(targets.of(" r3 ")).toMatchObject({ id: "c", databaseId: "e" });
    expect(targets.of("R9")).toBeUndefined();
    // What was handed in stays as it was.
    expect(targets.add([row("c", "R7", "e")])[0]).toMatchObject({ id: "c", ref: "R3" });
  });

  it("lets a change name only what the model was told of", () => {
    const targets = answerTargets();
    const found = targets.add([row("a", "R1"), row("b", "R2"), database("d", "D1"), database("e", "D2")]);
    expect(targets.usable()).toEqual([]);
    targets.tell([found[0]!, { id: "d" }, { id: "never found" }]);
    expect(targets.usable().map((t) => t.ref)).toEqual(["R1", "D1"]);
    expect(targets.untold().map((t) => t.ref)).toEqual(["R2", "D2"]);
    // Found again, it is still told of; and what found no room keeps its ref for when there is.
    targets.add([row("a", "R1"), database("e", "D1")]);
    targets.tell([{ id: "e" }]);
    expect(targets.usable().map((t) => t.ref)).toEqual(["R1", "D1", "D2"]);
    targets.clear();
    expect([targets.usable(), targets.untold(), [...targets.refs()]]).toEqual([[], [], []]);
    expect(targets.add([row("b", "R1")])[0]!.ref).toBe("R1");
  });

  it("names a page of the web by the address that answered, and keeps its number and the addresses it was asked for by", () => {
    const sources = answerSources();
    expect(sources.number({ type: "web", url: "http://example.org/hours", title: "Opening hours" })).toBe(1);
    // Read later, and its site sent the reader elsewhere: it is the same source.
    expect(sources.number({ type: "web", url: "https://pool.example/en/hours", title: "Hours" }, "http://example.org/hours")).toBe(1);
    expect(sources.list()).toEqual([{ n: 1, type: "web", url: "https://pool.example/en/hours", title: "Hours" }]);
    expect(sources.of(1)!.title).toBe("Hours");
    expect(sources.number({ type: "web", url: "https://pool.example/en/hours/", title: "Again" })).toBe(1);
    expect(sources.number({ type: "page", id: "p", title: "Pool" })).toBe(2);
    expect(sources.addresses()).toEqual(["http://example.org/hours", "https://pool.example/en/hours", "https://pool.example/en/hours/"]);
    // Two addresses that lead to one page are one source.
    expect(sources.number({ type: "web", url: "https://pool.example/en/hours", title: "Hours" }, "https://example.org/other")).toBe(1);
    expect(sources.list()).toHaveLength(2);
  });

  it("starts with nothing, and each answer has its own", () => {
    const one = answerState();
    const other = answerState();
    one.given.outside = true;
    one.given.others.add("space");
    one.sources.number({ type: "page", id: "a", title: "Pool" });
    one.targets.add([row("a", "R1")]);
    expect([other.given.outside, [...other.given.others], other.sources.list(), other.targets.untold()]).toEqual([false, [], [], []]);
  });
});

describe("the lookups of an answer", () => {
  let app: FastifyInstance;
  /** Who asks, and a fellow member. */
  let alex: Client;
  let alexId: string;
  let sam: Client;
  let samId: string;
  /** Alex's own space, and one shared with Sam. */
  let own: string;
  let team: string;

  const ZONE = "Europe/Paris";
  const today = () => zonedMinute(new Date(), ZONE).slice(0, 10);
  const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
    if (res.statusCode >= 300) throw new Error(`${res.statusCode} ${res.body}`);
    return res;
  };

  type Base = { id: string; ids: Record<string, string> };
  async function database(who: Client, where: string, title: string, columns: [name: string, type: string, config?: object][] = [["When", "date"]], parentId: string | null = null): Promise<Base> {
    const made = ok(await who.post("/api/databases", { workspaceId: where, parentId, title })).json().database as { id: string; properties: DatabaseProperty[] };
    const ids: Record<string, string> = { title: made.properties.find((p) => p.type === "title")!.id };
    for (const [name, type, config = {}] of columns) ids[name] = ok(await who.post(`/api/databases/${made.id}/properties`, { name, type, config })).json().property.id;
    return { id: made.id, ids };
  }
  async function newRow(who: Client, base: Base, cells: Record<string, unknown>): Promise<string> {
    const values = Object.fromEntries(Object.entries(cells).map(([name, value]) => [base.ids[name], value]));
    return ok(await who.post(`/api/databases/${base.id}/rows`, { values })).json().row.id;
  }
  const on = (day: string) => ({ start: day });
  const write = async (who: Client, page: string, markdown: string) => ok(await who.put(`/api/pages/${page}/content`, { markdown }));
  let guests = 0;
  async function guestOn(page: string, role = "editor"): Promise<Client> {
    const email = `guest${++guests}@example.com`;
    const { url } = ok(await alex.post(`/api/pages/${page}/guests`, { email, role })).json() as { url: string };
    const guest = new Client(app);
    ok(await guest.post(`/api/invitations/${url.split("/").pop()}/accept`, { name: "Kim", email, password: "guest-password", locale: "en" }));
    return guest;
  }

  beforeEach(async () => {
    app = await makeApp();
    alex = await setupAdmin(app);
    alexId = await alex.id();
    sam = await inviteUser(app, alex, { name: "Sam", email: "sam@example.com", password: "sam-password-1", locale: "en" });
    samId = await sam.id();
    own = await alex.personalWorkspace();
    team = ok(await alex.post("/api/workspaces", { name: "Garden" })).json().workspace.id;
    ok(await alex.put(`/api/workspaces/${team}/members`, { userId: samId, role: "editor" }));
    ok(await alex.put("/api/admin/settings", { aiRuns: true }));
  });
  afterEach(async () => {
    await app.close();
  });

  const TOOLS: ChangeTool[] = ["create_page", "append_to_page", "add_database_row", "update_database_row", "trash_row"];
  /** What a lookup works with, for one answer of this person. */
  const looking = (userId: string, more: Partial<LookContext> = {}): LookContext => ({
    app,
    userId,
    locale: "en",
    places: placesOf(app.db, userId),
    state: answerState(),
    tools: TOOLS,
    tag: aiFence.tag("material"),
    everything: true,
    open: null,
    today: today(),
    zone: ZONE,
    now: new Date(),
    room: AI_LOOK_LIMITS.room,
    signal: new AbortController().signal,
    provider: () => null,
    ...more,
  });
  const mine = (more: Partial<LookContext> = {}) => looking(alexId, more);
  /** A page as a source of the answer, as if it had been given before: its number. */
  const numbered = (ctx: LookContext, id: string, title = "") => ctx.state.sources.number({ type: "page", id, title });
  const passage = (id: string, title: string, text: string): AiPassage => ({ id, title, text });
  /** A service that searches: it finds what the test says, whoever asks. */
  const service = (found: (req: AiRetrieveRequest) => AiPassage[]) => (): AiProvider => ({ retrieve: async (req: AiRetrieveRequest) => ({ sources: [], passages: found(req) }) }) as unknown as AiProvider;
  const given = (ctx: LookContext) => ({ outside: ctx.state.given.outside, others: [...ctx.state.given.others] });
  const NOTHING = { outside: false, others: [] };
  /** The blocks of a text that stand between the tags of the answer, and what stands outside of them. */
  const fenced = (ctx: LookContext) => new RegExp(`<${ctx.tag}([^>]*)>\\n([\\s\\S]*?)\\n</${ctx.tag}>`, "g");
  const blocks = (ctx: LookContext, text: string) =>
    [...text.matchAll(fenced(ctx))].map((m) => ({ attrs: Object.fromEntries([...m[1]!.matchAll(/ ([\w-]+)="([^"]*)"/g)].map((a) => [a[1]!, a[2]!])) as Record<string, string>, text: m[2]! }));
  const unfenced = (ctx: LookContext, text: string) => text.replace(fenced(ctx), "").trim();
  /** The line of a row by its title, among lines of rows. */
  const line = (text: string, title: string) => text.split("\n").find((l) => l.split(" | ")[2] === title);

  describe("read with the person's rights, at that moment", () => {
    it("leave out what they may not read, whatever a search, a ref or a number names", async () => {
      const theirs = await sam.personalWorkspace();
      const secret = await sam.createPage(theirs, "Surprise party");
      await write(sam, secret, "The surprise is a boat trip.");
      const presents = await database(sam, theirs, "Presents");
      await newRow(sam, presents, { title: "A boat trip", When: on(today()) });
      const notes = await alex.createPage(own, "Party notes");
      await write(alex, notes, "Bring a cake.");
      // A search that knows too much: the lookup asks about each page itself.
      const ctx = mine({ provider: service(() => [passage(secret, "Surprise party", "The surprise is a boat trip."), passage(notes, "Party notes", "Bring a cake.")]) });
      const found = await find(ctx, "surprise party boat trip");
      expect(found).toMatchObject({ ok: true, shown: { pages: [{ n: 1, id: notes, title: "Party notes" }] } });
      expect(found.text).toContain("Bring a cake.");
      expect(found.text).not.toMatch(/boat|Surprise/);
      // By a number or a ref that a page got while it could be read, or that was made up.
      const n = numbered(ctx, secret);
      const [hidden] = ctx.state.targets.add([{ ref: "P1", kind: "page", id: secret, title: "", spaceId: theirs, current: false }]);
      const list = numbered(ctx, presents.id);
      for (const got of [read(ctx, { n }), read(ctx, { ref: hidden!.ref }), read(ctx, { n: list })]) {
        expect(got).toMatchObject({ ok: false, code: "refused", shown: {} });
        expect(got.text).not.toMatch(/boat|Surprise|Presents/);
      }
      for (const name of ["Presents", String(list)]) expect(table(ctx, { name })).toMatchObject({ ok: false, code: "unknown", shown: {} });
      const rows = days(ctx, { from: today(), to: today() });
      expect(rows).toMatchObject({ ok: true, shown: { rows: 0 } });
      expect(rows.text).not.toContain("boat");
      expect(given(ctx)).toEqual(NOTHING);
    });

    it("ask again at each lookup: what was shared a moment ago may not be any more", async () => {
      const plan = await alex.createPage(team, "Beds");
      await write(alex, plan, "Tomatoes go in bed three.");
      const harvest = await database(alex, team, "Harvest");
      await newRow(alex, harvest, { title: "Pick the beans", When: on(today()) });
      const ctx = looking(samId);
      const n = numbered(ctx, plan);
      expect(read(ctx, { n }).text).toContain("Tomatoes go in bed three.");
      expect(table(ctx, { name: "Harvest" }).text).toContain("Pick the beans");
      expect(ctx.state.targets.refs().get(harvest.id)).toBe("D1");

      ok(await alex.delete(`/api/workspaces/${team}/members/${samId}`));
      expect(read(ctx, { n })).toMatchObject({ ok: false, code: "refused" });
      for (const name of ["Harvest", "D1", "2"]) expect(table(ctx, { name }), name).toMatchObject({ ok: false, code: "unknown" });
      expect(read(ctx, { ref: "D1" })).toMatchObject({ ok: false, code: "refused" });
      const rows = days(ctx, { from: today(), to: today() });
      expect(rows.shown).toEqual({ rows: 0 });
      expect(rows.text).not.toContain("beans");
    });

    it("give a guest what was shared with them, and nothing else", async () => {
      const party = await alex.createPage(own, "Party");
      await write(alex, party, "The party is on Saturday.");
      const bills = await database(alex, own, "Bills");
      const fund = await newRow(alex, bills, { title: "Party fund", When: on(today()) });
      const kim = await guestOn(party, "viewer");
      const ctx = looking(await kim.id(), { tools: [], provider: service(() => [passage(party, "Party", "The party is on Saturday."), passage(fund, "Party fund", "Party fund")]) });
      const found = await find(ctx, "party");
      expect(found.shown).toEqual({ pages: [{ n: 1, id: party, title: "Party" }] });
      expect(found.text).toContain("The party is on Saturday.");
      expect(found.text).not.toContain("fund");
      expect(read(ctx, { n: 1 }).text).toContain("The party is on Saturday.");
      expect(table(ctx, { name: "Bills" })).toMatchObject({ ok: false, code: "unknown" });
      expect(read(ctx, { n: numbered(ctx, fund) })).toMatchObject({ ok: false, code: "refused" });
      const rows = days(ctx, { from: today(), to: today() });
      expect(rows.shown).toEqual({ rows: 0 });
      expect(rows.text).not.toContain("fund");
    });

    it("pass over what is in the trash", async () => {
      const base = await database(alex, own, "Appointments");
      await newRow(alex, base, { title: "Dentist", When: on(today()) });
      const gone = await newRow(alex, base, { title: "Hairdresser", When: on(today()) });
      const old = await alex.createPage(own, "Old plan");
      await write(alex, old, "Meet at the old mill.");
      const ctx = mine({ provider: service(() => [passage(old, "Old plan", "Meet at the old mill."), passage(gone, "Hairdresser", "Hairdresser")]) });
      const [n, row] = [numbered(ctx, old), numbered(ctx, gone)];
      ok(await alex.delete(`/api/pages/${gone}`));
      ok(await alex.delete(`/api/pages/${old}`));

      for (const got of [read(ctx, { n }), read(ctx, { n: row })]) expect(got).toMatchObject({ ok: false, code: "refused" });
      const all = table(ctx, { name: "Appointments" });
      expect(all.shown.rows).toBe(1);
      const rows = days(ctx, { from: today(), to: today() });
      expect(rows.shown.rows).toBe(1);
      const found = await find(ctx, "hairdresser dentist old plan");
      expect(found.shown).toEqual({ pages: [], rows: 1 });
      for (const { text } of [all, rows, found]) {
        expect(text).toContain("Dentist");
        expect(text).not.toMatch(/Hairdresser|mill/);
      }
      // And a database that is there itself.
      ok(await alex.delete(`/api/pages/${base.id}`));
      expect(table(mine(), { name: "Appointments" })).toMatchObject({ ok: false, code: "unknown" });
      expect(read(ctx, { ref: ctx.state.targets.refs().get(base.id)! })).toMatchObject({ ok: false, code: "refused" });
      expect(days(mine(), { from: today(), to: today() }).shown.rows).toBe(0);
    });

    it("pass over templates and what stands in one, but for the template that is open", async () => {
      const orders = await database(alex, own, "Orders");
      await newRow(alex, orders, { title: "A real order", When: on(today()) });
      const model = await newRow(alex, orders, { title: "A sample order", When: on(today()) });
      const letter = await alex.createPage(own, "Letter model");
      await write(alex, letter, "Dear sample,");
      const chapter = await alex.createPage(own, "Sample chapter", letter);
      await write(alex, chapter, "A sample text under a template.");
      const tasks = await database(alex, own, "Sample tasks", [["When", "date"]], letter);
      await newRow(alex, tasks, { title: "A sample task", When: on(today()) });
      for (const id of [model, letter]) app.db.update(pages).set({ template: true }).where(eq(pages.id, id)).run();

      const ctx = mine({ provider: service(() => [passage(letter, "Letter model", "Dear sample,"), passage(chapter, "Sample chapter", "A sample text under a template."), passage(model, "A sample order", "A sample order")]) });
      for (const id of [letter, chapter, model]) expect(read(ctx, { n: numbered(ctx, id) })).toMatchObject({ ok: false, code: "refused" });
      expect(table(ctx, { name: "Sample tasks" })).toMatchObject({ ok: false, code: "unknown" });
      expect(read(ctx, { n: numbered(ctx, tasks.id) })).toMatchObject({ ok: false, code: "refused" });
      const found = await find(ctx, "sample order letter chapter task");
      expect(found.shown).toEqual({ pages: [], rows: 1 });
      for (const { text } of [table(ctx, { name: "Orders" }), days(ctx, { from: today(), to: today() }), found]) {
        expect(text).toContain("A real order");
        expect(text).not.toMatch(/sample/i);
      }
      // Who has the template open asks about it.
      const open = mine({ open: letter });
      expect(read(open, { n: numbered(open, letter) }).text).toContain("Dear sample,");
      expect(read(open, { n: numbered(open, chapter) }).text).toContain("A sample text under a template.");
      expect(read(open, { n: numbered(open, tasks.id) }).text).toContain("A sample task");
    });

    it("stay within the page that is open where questions on everything are turned off", async () => {
      const hub = await alex.createPage(own, "Pool");
      await write(alex, hub, "The pool opens at nine.");
      const hours = await database(alex, own, "Opening hours", [["When", "date"]], hub);
      const monday = await newRow(alex, hours, { title: "Monday", When: on(today()) });
      const bills = await database(alex, own, "Bills");
      await newRow(alex, bills, { title: "Rent", When: on(today()) });
      const diary = await alex.createPage(own, "Diary");
      await write(alex, diary, "A secret.");

      const ctx = mine({ everything: false, open: hub, provider: service(() => [passage(diary, "Diary", "A secret.")]) });
      ctx.state.targets.add([{ ref: "D1", kind: "database", id: bills.id, title: "Bills", columns: [] }]);
      const refused = [await find(ctx, "diary"), days(ctx, { from: today(), to: today() }), read(ctx, { n: numbered(ctx, diary) }), read(ctx, { ref: "D1" }), read(ctx, { n: numbered(ctx, monday) })];
      for (const got of refused) expect(got).toMatchObject({ ok: false, code: "refused", shown: {} });
      const unknown = [table(ctx, { name: "Bills" }), table(ctx, { name: "D1" }), table(ctx, { name: "Bills", from: today(), to: today() })];
      for (const got of unknown) expect(got).toMatchObject({ ok: false, code: "unknown", shown: {} });
      for (const { text } of [...refused, ...unknown]) expect(text).not.toMatch(/Rent|secret|Monday/);
      expect(given(ctx)).toEqual(NOTHING);
      // What the open page holds and shows can be read.
      expect(read(ctx, { n: numbered(ctx, hub) }).text).toContain("The pool opens at nine.");
      expect(table(ctx, { name: "opening hours" }).text).toContain("Monday");
      expect(table(ctx, { name: "Opening hours", from: today(), to: today() }).text).toContain("Monday");

      // With no page open there is nothing to look into; a database that is open is read as its table.
      const none = mine({ everything: false });
      expect(table(none, { name: "Opening hours" })).toMatchObject({ ok: false, code: "unknown" });
      expect(read(none, { n: numbered(none, hub) })).toMatchObject({ ok: false, code: "refused" });
      const onTable = mine({ everything: false, open: hours.id });
      expect(read(onTable, { n: numbered(onTable, hours.id) }).text).toContain("Monday");
      expect(read(onTable, { n: numbered(onTable, hub) })).toMatchObject({ ok: false, code: "refused" });
    });
  });

  describe("note whose words they return", () => {
    it("nothing for the person's own, from outside for a row that a guest wrote, the space for one of a fellow member", async () => {
      const bills = await database(alex, own, "Bills");
      const rent = await newRow(alex, bills, { title: "Rent", When: on(today()) });
      const wishes = await database(alex, own, "Wishes");
      const kim = await guestOn(wishes.id);
      const pony = ok(await kim.post(`/api/databases/${wishes.id}/rows`, { values: { [wishes.ids.title!]: "A pony", [wishes.ids.When!]: on(today()) } })).json().row.id as string;
      const plans = await database(alex, team, "Plans");
      const dig = await newRow(sam, plans, { title: "Dig the beds", When: on(today()) });

      /** What each way of reading a row notes, each in an answer of its own. */
      const noted = async (name: string, row: string, title: string) => {
        const byTable = mine();
        const byDays = mine();
        const byWords = mine({ provider: service(() => []) });
        const byRow = mine();
        const read1 = [table(byTable, { name }), table(byDays, { name, from: today(), to: today() }), await find(byWords, title), read(byRow, { n: numbered(byRow, row) })];
        for (const got of read1) expect(got.text, name).toContain(title);
        return [byTable, byDays, byWords, byRow].map(given);
      };
      expect(await noted("Bills", rent, "Rent")).toEqual([NOTHING, NOTHING, NOTHING, NOTHING]);
      const outside = { outside: true, others: [] };
      expect(await noted("Wishes", pony, "A pony")).toEqual([outside, outside, outside, outside]);
      const others = { outside: false, others: [team] };
      expect(await noted("Plans", dig, "Dig the beds")).toEqual([others, others, others, others]);
      // A space that is trusted is noted all the same: whether that makes a change wait is decided when the change is.
      ok(await alex.put(`/api/ai/spaces/${team}`, { trusted: true }));
      expect(await noted("Plans", dig, "Dig the beds")).toEqual([others, others, others, others]);

      // The rows of some days in all databases hold all three.
      const all = mine();
      expect(days(all, { from: today(), to: today() }).shown).toEqual({ rows: 3 });
      expect(given(all)).toEqual({ outside: true, others: [team] });
    });

    it("the titles and names that a page shows of others, and the names of the databases they say", async () => {
      const beds = await alex.createPage(team, "Beds of the team");
      const notes = await alex.createPage(own, "My notes");
      const shows = [{ type: "pageLink", attrs: { pageId: beds, title: "Beds of the team" } }, { type: "userMention", attrs: { id: "m1", userId: samId, name: "Sam" } }];
      ok(await alex.put(`/api/pages/${notes}/content`, { content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "See " }, ...shows] }] } }));
      const plain = await alex.createPage(own, "Shopping");
      await write(alex, plain, "Milk and bread.");
      const ctx = mine();
      expect(read(ctx, { n: numbered(ctx, plain) }).text).toContain("Milk and bread.");
      expect(given(ctx)).toEqual(NOTHING);
      expect(read(ctx, { n: numbered(ctx, notes) }).text).toContain("See ");
      expect(given(ctx)).toEqual({ outside: false, others: [team] });

      // Two databases of one name are told apart by where they are: those are names of their places.
      await database(alex, own, "Tasks");
      await database(alex, team, "Tasks");
      const asking = mine();
      expect(table(asking, { name: "Tasks" })).toMatchObject({ ok: false, code: "unknown" });
      expect(given(asking)).toEqual({ outside: false, others: [team] });
    });
  });

  describe("keep to their bounds", () => {
    it("cut a page at the characters of its kind and at what is left of the answer, and say so", async () => {
      const minutes = await alex.createPage(own, "Minutes");
      await write(alex, minutes, Array.from({ length: 700 }, (_, i) => `Point ${i}: the pool opens at nine and closes at six.`).join("\n\n"));
      const short = await alex.createPage(own, "Shopping");
      await write(alex, short, "Milk and bread.");
      const ctx = mine();
      const n = numbered(ctx, minutes);
      const whole = read(ctx, { n });
      expect(whole.chars).toBe(whole.text.length);
      expect(whole.chars).toBeGreaterThan(15_000);
      expect(whole.chars).toBeLessThanOrEqual(AI_LOOK_LIMITS.chars.read);
      expect(blocks(ctx, whole.text)[0]!.attrs).toMatchObject({ n: "1", kind: "page", title: "Minutes", given: "in part" });
      expect(whole.shown).toEqual({ pages: [{ n, id: minutes, title: "Minutes", inPart: true }] });
      expect(whole.text).toContain("Point 0:");
      expect(whole.text).not.toContain("Point 699:");
      expect(whole.text).toContain("[…]");

      const less = mine({ room: 3_000 });
      const part = read(less, { n: numbered(less, minutes) });
      expect([part.ok, part.chars <= 3_000, part.chars > 2_000]).toEqual([true, true, true]);
      const full = mine({ room: 999 });
      expect(read(full, { n: numbered(full, minutes) })).toMatchObject({ ok: false, code: "limit", shown: {} });
      expect(table(full, { name: "Minutes" }).code).toBe("unknown");
      // A page that fits is whole.
      const all = read(ctx, { n: numbered(ctx, short) });
      expect(all.shown).toEqual({ pages: [{ n: 2, id: short, title: "Shopping" }] });
      expect(all.text).not.toContain("given=");
    });

    it("give of a table, of rows, of passages and of the help no more than their kind may", async () => {
      const base = await database(alex, own, "Tasks", [["When", "date"], ["Note", "text"], ["Place", "text"], ["Who", "text"]]);
      const note = "A long note about what is to be done here and why. ".repeat(3);
      app.db
        .insert(pages)
        .values(Array.from({ length: 150 }, (_, i) => ({ id: `task-${i}`, workspaceId: own, parentId: base.id, kind: "row" as const, title: `Task ${i}`, props: { [base.ids.When!]: { start: today() }, [base.ids.Note!]: note, [base.ids.Place!]: note, [base.ids.Who!]: note } })))
        .run();
      const ctx = mine();
      const rows = table(ctx, { name: "Tasks" });
      expect(rows.chars).toBeLessThanOrEqual(AI_LOOK_LIMITS.chars.table);
      expect(rows.chars).toBeGreaterThan(5_000);
      expect(rows.shown).toMatchObject({ pages: [{ n: 1, id: base.id, title: "Tasks", inPart: true }] });
      expect(rows.shown.rows).toBeLessThan(150);
      expect(rows.text).toMatch(/\d+ more rows aren't listed\./);
      const onDays = days(mine(), { from: today(), to: today() });
      expect(onDays.chars).toBeLessThanOrEqual(AI_LOOK_LIMITS.chars.days);
      expect(onDays.shown.rows).toBeLessThan(60);
      expect(onDays.text).toContain("There are more rows than are listed above.");
      expect(table(mine({ room: 2_000 }), { name: "Tasks" }).chars).toBeLessThanOrEqual(2_000);
      expect(days(mine({ room: 2_000 }), { from: today(), to: today() }).chars).toBeLessThanOrEqual(2_000);
      for (const got of [table(mine({ room: 500 }), { name: "Tasks" }), days(mine({ room: 500 }), { from: today(), to: today() })]) expect(got).toMatchObject({ ok: false, code: "limit" });

      const long = "The pool opens at nine and closes at six. ".repeat(80);
      const found: AiPassage[] = [];
      for (let i = 0; i < 8; i++) found.push(passage(await alex.createPage(own, `Chapter ${i}`), `Chapter ${i}`, long));
      const searching = mine({ provider: service((req) => (req.source === "help" ? found.map((p, i) => ({ ...p, id: `help-${i}` })) : found)) });
      const passages = await find(searching, "zebra");
      expect(passages.chars).toBeLessThanOrEqual(AI_LOOK_LIMITS.chars.find);
      expect(passages.chars).toBeGreaterThan(10_000);
      expect(passages.shown.pages!.length).toBe(blocks(searching, passages.text).length);
      expect(passages.shown.pages!.length).toBeLessThan(8);
      const sections = await help(searching, "zebra");
      expect(sections.chars).toBeLessThanOrEqual(AI_LOOK_LIMITS.chars.help);
      expect(sections.chars).toBeGreaterThan(6_000);
      expect((await find(mine({ room: 2_500, provider: searching.provider }), "zebra")).chars).toBeLessThanOrEqual(2_500);
      expect((await help(mine({ room: 2_500, provider: searching.provider }), "zebra")).chars).toBeLessThanOrEqual(2_500);
      for (const got of [await find(mine({ room: 500, provider: searching.provider }), "zebra"), await help(mine({ room: 500, provider: searching.provider }), "zebra")]) expect(got).toMatchObject({ ok: false, code: "limit" });
    });
  });

  describe("a database", () => {
    it("is found by its title whatever the case, the accents and the spaces, and gives its rows the refs they are changed by", async () => {
      const menu = await database(alex, own, "Café menu", [["When", "date"], ["Price", "number"]]);
      const soup = await newRow(alex, menu, { title: "Soup", When: on(today()), Price: 4 });
      await newRow(alex, menu, { title: "Cake", Price: 3 });
      for (const name of ["Café menu", "  cafe MENU ", "CAFÉ  MENU"]) expect(table(mine(), { name }).ok, name).toBe(true);
      for (const name of ["Café", "menu", "Café menus", "D1", "1"]) expect(table(mine(), { name }), name).toMatchObject({ ok: false, code: "unknown" });

      const ctx = mine();
      const got = table(ctx, { name: "cafe menu" });
      expect(got).toMatchObject({ ok: true, shown: { pages: [{ n: 1, id: menu.id, title: "Café menu" }], rows: 2 } });
      const [rows, columns, changed] = blocks(ctx, got.text);
      expect(rows!.attrs).toEqual({ n: "1", kind: "database", title: "Café menu", ref: "D1" });
      expect(rows!.text).toContain("This database has 2 rows.");
      expect(rows!.text).toMatch(/\| Soup \|/);
      expect(columns!.attrs).toMatchObject({ ref: "D1", kind: "database", title: "Café menu" });
      expect(columns!.text).toContain("- Price (number)");
      expect(changed!.attrs).toEqual({ kind: "rows of this table that can be changed" });
      expect(line(changed!.text, "Soup")).toMatch(/^R\d \| \w{3} \d{4}-\d{2}-\d{2} \| Soup \| Café menu \(D1\) \| - \| Price: 4$/);
      // All of it stands between the tags of the answer.
      expect(unfenced(ctx, got.text)).toBe("");
      // What it gave can be named in a change; each thing has one ref and one number for the whole answer.
      expect(ctx.state.targets.usable().map((t) => t.kind).sort()).toEqual(["database", "row", "row"]);
      expect(ctx.state.targets.untold()).toEqual([]);
      const again = table(ctx, { name: "D1" });
      expect(blocks(ctx, again.text).map((b) => b.attrs.kind)).toEqual(["database", "rows of this table that can be changed"]);
      expect(again.shown.pages![0]!.n).toBe(1);
      expect(line(blocks(ctx, again.text)[1]!.text, "Soup")).toBe(line(changed!.text, "Soup"));
      expect(read(ctx, { ref: ctx.state.targets.refs().get(soup)! }).text).toContain("Price: 4");

      // Who may change nothing is given no ref: the table, and nothing to name.
      const reading = mine({ tools: [] });
      const plain = table(reading, { name: "Café menu" });
      expect(blocks(reading, plain.text).map((b) => b.attrs)).toEqual([{ n: "1", kind: "database", title: "Café menu" }]);
      expect(reading.state.targets.usable()).toEqual([]);
      // Nor is who can only read it: Sam, in a space where they read.
      ok(await alex.put(`/api/workspaces/${team}/members`, { userId: samId, role: "viewer" }));
      const shared = await database(alex, team, "Rota");
      await newRow(alex, shared, { title: "Water the beds", When: on(today()) });
      const viewer = looking(samId);
      const rota = table(viewer, { name: "rota" });
      expect(rota.text).toContain("Water the beds");
      expect(blocks(viewer, rota.text).map((b) => b.attrs.kind)).toEqual(["database"]);
      expect(viewer.state.targets.refs().size).toBe(0);
    });

    it("says which ones are meant when two have the title, each under a number it is read by", async () => {
      const mineOnly = await database(alex, own, "Tasks");
      await newRow(alex, mineOnly, { title: "Water the plants" });
      const plan = await alex.createPage(team, "Garden plan");
      const shared = await database(alex, team, "tasks", [["When", "date"]], plan);
      await newRow(alex, shared, { title: "Dig the beds" });
      const ctx = mine();
      const got = table(ctx, { name: "TASKS" });
      expect(got).toMatchObject({ ok: false, code: "unknown" });
      const named = [...got.shown.pages!].sort((a, b) => a.title.localeCompare(b.title));
      expect(named.map((p) => [p.id, p.title])).toEqual([[shared.id, "tasks"], [mineOnly.id, "Tasks"]]);
      expect([...named.map((p) => p.n)].sort()).toEqual([1, 2]);
      const [note] = blocks(ctx, got.text);
      expect(note!.attrs).toEqual({ kind: "note" });
      // Each with where it is: the page it is under, or its space.
      const lines = note!.text.split("\n");
      expect(lines).toHaveLength(2);
      expect(lines).toContain(`[${named[0]!.n}] tasks, in Garden plan`);
      expect(lines.find((l) => l.startsWith(`[${named[1]!.n}] Tasks, in `))).toMatch(/, in \S.*$/);
      // The app's own sentence beside it names nothing.
      expect(unfenced(ctx, got.text)).toBe("More than one database has this name. Read the one that is meant by the number it has here.");
      expect(got.text).not.toMatch(/Water|Dig/);
      expect(read(ctx, { n: named[0]!.n! }).text).toContain("Dig the beds");
      expect(table(ctx, { name: String(named[1]!.n) }).text).toContain("Water the plants");
      expect(lookLabel(ctx, { kind: "table", name: "tasks" })).toBe("tasks");
    });

    it("gives its rows of the days that are asked for, in place of its table", async () => {
      const base = await database(alex, own, "Appointments");
      const day = today();
      await newRow(alex, base, { title: "Dentist", When: on(shiftDate(day, 100)) });
      await newRow(alex, base, { title: "Vet", When: on(shiftDate(day, 130)) });
      await newRow(alex, base, { title: "Haircut", When: on(day) });
      const ctx = mine();
      const got = table(ctx, { name: "Appointments", from: shiftDate(day, 95), to: shiftDate(day, 110) });
      expect(got).toMatchObject({ ok: true, shown: { pages: [{ n: 1, id: base.id, title: "Appointments" }], rows: 1 } });
      const [rows] = blocks(ctx, got.text);
      expect(rows!.attrs).toEqual({ kind: "rows of the days asked for", from: shiftDate(day, 95), to: shiftDate(day, 110) });
      expect(line(rows!.text, "Dentist")).toMatch(/^R1 \| /);
      expect(got.text).not.toMatch(/Vet|Haircut/);
      // One day is both; what is no day gives nothing.
      expect(table(mine(), { name: "Appointments", from: shiftDate(day, 130) }).text).toContain("Vet");
      expect(table(mine(), { name: "Appointments", from: "soon", to: "later" })).toMatchObject({ ok: false, code: "unknown" });
    });
  });

  describe("the rows of some days", () => {
    it("are those of 92 days at most, in all the person's databases, in the order of the days", async () => {
      const dates = await database(alex, own, "Appointments");
      const plans = await database(alex, team, "Plans");
      const from = shiftDate(today(), 200);
      await newRow(alex, plans, { title: "On the last day", When: on(shiftDate(from, 91)) });
      await newRow(alex, dates, { title: "On the first day", When: on(from) });
      await newRow(alex, dates, { title: "A day too late", When: on(shiftDate(from, 92)) });
      await newRow(alex, dates, { title: "The day before", When: on(shiftDate(from, -1)) });
      await newRow(alex, dates, { title: "Today", When: on(today()) });
      const ctx = mine();
      const got = days(ctx, { from, to: shiftDate(from, 300) });
      expect(got).toMatchObject({ ok: true, shown: { rows: 2 } });
      const [rows, ...rest] = blocks(ctx, got.text);
      expect(rows!.attrs).toEqual({ kind: "rows of the days asked for", from, to: shiftDate(from, 91) });
      expect(rows!.text.split("\n").slice(1).map((l) => l.split(" | ")[2])).toEqual(["On the first day", "On the last day"]);
      expect(line(rows!.text, "On the first day")).toMatch(/^R1 \| .+ \| Appointments \(D1\) \| - \| $/);
      expect(line(rows!.text, "On the last day")).toMatch(/^R2 \| .+ \| Plans \(D2\) \| - \| $/);
      // The columns of both, for their rows to be changed.
      expect(rest.map((b) => [b.attrs.kind, b.attrs.ref])).toEqual([["database", "D1"], ["database", "D2"], ["their open reminders of these days", undefined]]);
      expect(rest.at(-1)!.text).toBe("(none)");
      expect(unfenced(ctx, got.text)).toBe("");
      expect(given(ctx)).toEqual({ outside: false, others: [team] });
      // The days in the other order are the same days.
      expect(blocks(ctx, days(ctx, { from: shiftDate(from, 91), to: from }).text)[0]!.attrs).toMatchObject({ from, to: shiftDate(from, 91) });
      // A lookup of one of the databases afterwards: its row keeps the ref, and its columns aren't written again.
      const one = table(ctx, { name: "Plans" });
      expect(blocks(ctx, one.text).map((b) => b.attrs.kind)).toEqual(["database", "rows of this table that can be changed"]);
      expect(line(blocks(ctx, one.text)[1]!.text, "On the last day")).toMatch(/^R2 \| /);

      for (const none of [{ from: "next week", to: "2027-02-30" }, { from: "", to: "" }, { from: "2027-13-01", to: "2027-13-02" }]) expect(days(mine(), none)).toMatchObject({ ok: false, code: "unknown", shown: {} });
      // Days on which nothing is are an answer, too.
      const empty = days(mine(), { from: shiftDate(from, 400), to: shiftDate(from, 410) });
      expect(empty).toMatchObject({ ok: true, shown: { rows: 0 } });
      expect(blocks(ctx, empty.text)).toEqual([]);
      expect(empty.text).toContain("(none)");
    });
  });

  describe("one page or row", () => {
    it("is read without its drawings and pictures: only the words in them, and all of the text after them", async () => {
      const strokes = Array.from({ length: 60 }, (_, i) => ({ tool: "pen", color: "default", size: 2, points: Array.from({ length: 80 }, (_, k) => i * 3 + k * 1.7) }));
      const words = { tool: "text", color: "default", size: 2, points: [10, 10], text: "South bed" };
      const plan = await alex.createPage(own, "Garden plan");
      const content = {
        type: "doc",
        content: [
          { type: "drawing", attrs: { strokes: [...strokes, words], height: 400 } },
          { type: "paragraph", content: [{ type: "text", text: "The beds are dug in March." }] },
        ],
      };
      ok(await alex.put(`/api/pages/${plan}/content`, { content }));
      const ctx = mine();
      const got = read(ctx, { n: numbered(ctx, plan) });
      expect(blocks(ctx, got.text)[0]!.text).toBe("South bed\n\nThe beds are dug in March.");
      expect(got.shown.pages).toEqual([{ n: 1, id: plan, title: "Garden plan" }]);
    });

    it("is read in full by its ref or by its number, and a page of the web or a section of the help never is", async () => {
      const recipes = await database(alex, own, "Recipes", [["Serves", "number"]]);
      const pancakes = await newRow(alex, recipes, { title: "Pancakes", Serves: 4 });
      await write(alex, pancakes, "Mix flour, milk and eggs.");
      const ctx = mine();
      table(ctx, { name: "Recipes" });
      const ref = ctx.state.targets.refs().get(pancakes)!;
      expect(ref).toBe("R1");
      const got = read(ctx, { ref: "r1" });
      const [row, ...more] = blocks(ctx, got.text);
      expect(row!.attrs).toEqual({ n: "2", kind: "row", title: "Pancakes", ref: "R1", in: "Recipes", updated: today() });
      expect(row!.text).toBe("Serves: 4\n\nMix flour, milk and eggs.");
      // The columns of its database were given with the table.
      expect(more).toEqual([]);
      expect(got.shown).toEqual({ pages: [{ n: 2, id: pancakes, title: "Pancakes" }] });
      expect(read(ctx, { n: 2 }).text).toBe(got.text);
      // A database is read as its table.
      expect(read(ctx, { ref: "D1" }).text).toContain("This database has 1 row.");
      // A row that is read first brings the columns it is changed by.
      const first = mine();
      expect(blocks(first, read(first, { n: numbered(first, pancakes) }).text).map((b) => [b.attrs.kind, b.attrs.ref])).toEqual([["row", "R1"], ["database", "D1"]]);
      expect(first.state.targets.usable().map((t) => t.ref)).toEqual(["R1", "D1"]);
      // An empty page says so.
      const blank = await alex.createPage(own, "");
      expect(blocks(ctx, read(ctx, { n: numbered(ctx, blank) }).text)[0]).toMatchObject({ attrs: { kind: "page", title: "Untitled" }, text: "(empty)" });

      // The number of a page of the web names an address: the reader of the web takes none from a model.
      const web = ctx.state.sources.number({ type: "web", url: "https://example.org/pool", title: "The pool" });
      const section = ctx.state.sources.number({ type: "help", id: "sharing", title: "Sharing a page" });
      for (const n of [web, section]) {
        const refused = read(ctx, { n });
        expect(refused).toMatchObject({ ok: false, code: "refused", shown: {} });
        expect(refused.text).not.toMatch(/example|pool|Sharing/);
      }
      ctx.state.targets.add([{ ref: "S1", kind: "space", id: own, title: "Mine" }]);
      for (const none of [{ n: 99 }, { ref: "R99" }, { ref: "S1" }, { ref: "https://example.org/pool" }]) expect(read(ctx, none), JSON.stringify(none)).toMatchObject({ ok: false, code: "unknown", shown: {} });
    });
  });

  describe("a search and the help", () => {
    it("give passages under the number of their page, the rows that hold the words with their refs, and more pages by name", async () => {
      const notes = await alex.createPage(own, "Pool notes");
      await write(alex, notes, "The pool opens at nine.");
      const party = await alex.createPage(own, "Pool party");
      const visits = await database(alex, own, "Visits");
      await newRow(alex, visits, { title: "Pool with the children", When: on(today()) });
      const asked: AiRetrieveRequest[] = [];
      const ctx = mine({ provider: service((req) => (asked.push(req), [passage(notes, "Pool notes", "The pool opens at nine."), { id: notes, title: "Pool notes", text: "It closes at six.", in: "", updated: "2027-01-05" }])) });
      const got = await find(ctx, "pool opening hours");
      expect(asked).toHaveLength(1);
      expect(asked[0]).toMatchObject({ userId: alexId, query: "pool opening hours", source: "workspace", language: "en" });
      expect(asked[0]!.signal).toBe(ctx.signal);
      const found = blocks(ctx, got.text);
      expect(found.map((b) => b.attrs.kind)).toEqual(["passage", "passage", "rows whose title or cells hold the words", "database", "note"]);
      expect(found[0]).toEqual({ attrs: { n: "1", kind: "passage", title: "Pool notes", ref: "P1" }, text: "The pool opens at nine." });
      expect(found[1]).toEqual({ attrs: { n: "1", kind: "passage", title: "Pool notes", ref: "P1", updated: "2027-01-05" }, text: "It closes at six." });
      expect(line(found[2]!.text, "Pool with the children")).toMatch(/^R1 \| .+ \| Pool with the children \| Visits \(D1\) \| - \| $/);
      expect(found[3]!.attrs).toMatchObject({ ref: "D1", title: "Visits" });
      expect(found[4]!.text.split("\n").slice(1)).toEqual(["[2] Pool party"]);
      expect(got.shown).toEqual({ pages: [{ n: 1, id: notes, title: "Pool notes" }, { n: 2, id: party, title: "Pool party" }], rows: 1 });
      expect(unfenced(ctx, got.text)).toBe("");
      expect(given(ctx)).toEqual(NOTHING);
      // A page that was only named is read by its number.
      expect(read(ctx, { n: 2 })).toMatchObject({ ok: true, shown: { pages: [{ n: 2, id: party, title: "Pool party" }] } });

      expect(await find(mine({ provider: service(() => []) }), "zebra crossing")).toMatchObject({ ok: false, code: "nothing", shown: {} });
      for (const provider of [() => null, () => ({}) as AiProvider]) expect(await find(mine({ provider }), "pool")).toMatchObject({ ok: false, code: "no_service", shown: {} });
    });

    it("give the sections of the help under numbers of their own: they are nobody's words", async () => {
      const asked: AiRetrieveRequest[] = [];
      const sections = [passage("sharing", "Sharing a page", "Press Share."), passage("guests", "Guests", "Invite somebody by e-mail.")];
      const ctx = mine({ everything: false, provider: service((req) => (asked.push(req), req.source === "help" ? sections : [])) });
      const page = await alex.createPage(own, "Sharing");
      numbered(ctx, page, "Sharing");
      const got = await help(ctx, "share a page");
      expect(asked[0]).toMatchObject({ userId: alexId, query: "share a page", source: "help", language: "en" });
      expect(blocks(ctx, got.text)).toEqual([
        { attrs: { n: "2", kind: "help", title: "Sharing a page" }, text: "Press Share." },
        { attrs: { n: "3", kind: "help", title: "Guests" }, text: "Invite somebody by e-mail." },
      ]);
      expect(got).toMatchObject({ ok: true, shown: { pages: [{ n: 2, title: "Sharing a page" }, { n: 3, title: "Guests" }] } });
      expect(ctx.state.sources.list().map((s) => [s.n, s.type, s.id])).toEqual([[1, "page", page], [2, "help", "sharing"], [3, "help", "guests"]]);
      expect(given(ctx)).toEqual(NOTHING);
      expect(await help(mine({ provider: service(() => []) }), "zebra")).toMatchObject({ ok: false, code: "nothing", shown: {} });
      expect(await help(mine(), "share")).toMatchObject({ ok: false, code: "no_service", shown: {} });
    });
  });

  describe("whatever is asked for", () => {
    it("is looked up by its kind, and a lookup that breaks gives nothing instead of failing the answer", async () => {
      const base = await database(alex, own, "Appointments");
      await newRow(alex, base, { title: "Dentist", When: on(today()) });
      const page = await alex.createPage(own, "Pool");
      await write(alex, page, "The pool opens at nine.");
      const ctx = mine({ provider: service((req) => (req.source === "help" ? [passage("sharing", "Sharing a page", "Press Share.")] : [passage(page, "Pool", "The pool opens at nine.")])) });
      expect((await lookUp(ctx, { kind: "find", words: "pool" })).text).toContain("The pool opens at nine.");
      expect((await lookUp(ctx, { kind: "read", n: 1 })).shown).toEqual({ pages: [{ n: 1, id: page, title: "Pool" }] });
      expect((await lookUp(ctx, { kind: "read", ref: "P1" })).shown).toEqual({ pages: [{ n: 1, id: page, title: "Pool" }] });
      expect((await lookUp(ctx, { kind: "table", name: "appointments" })).text).toContain("Dentist");
      expect((await lookUp(ctx, { kind: "days", from: today(), to: today() })).shown).toEqual({ rows: 1 });
      expect((await lookUp(ctx, { kind: "help", words: "share" })).text).toContain("Press Share.");
      // The web isn't looked into here, and what is no lookup is none.
      for (const web of [{ kind: "web", words: "pool opening hours" }, { kind: "page", handle: "w1" }] as const) expect(await lookUp(ctx, web)).toMatchObject({ ok: false, code: "web_off", shown: {} });
      expect(await lookUp(ctx, { kind: "unknown", written: '{"fetch":"https://example.org"}' })).toMatchObject({ ok: false, code: "unknown", shown: {} });

      const broken = mine({ provider: () => ({ retrieve: async () => Promise.reject(new Error("The index of Alex is being rebuilt")) }) as unknown as AiProvider });
      const failed = await lookUp(broken, { kind: "find", words: "pool" });
      expect(failed).toEqual({ ok: false, code: "failed", text: "This couldn't be looked up.", shown: {}, chars: 27 });
      // An answer that was stopped looks nothing up, and one that is stopped meanwhile gives nothing back.
      const stopped = new AbortController();
      stopped.abort();
      await expect(lookUp(mine({ signal: stopped.signal }), { kind: "days", from: today(), to: today() })).rejects.toThrow();
      const during = new AbortController();
      const slow = mine({ signal: during.signal, provider: () => ({ retrieve: async () => (during.abort(), { sources: [], passages: [passage(page, "Pool", "The pool opens at nine.")] }) }) as unknown as AiProvider });
      await expect(lookUp(slow, { kind: "find", words: "pool" })).rejects.toThrow();
      expect(slow.state.sources.list()).toEqual([]);
    });

    it("has a short name for the answer to show: the words, the days, or the title of what the person may read", async () => {
      const base = await database(alex, own, "Appointments");
      const dentist = await newRow(alex, base, { title: "Dentist", When: on(today()) });
      const theirs = await sam.createPage(await sam.personalWorkspace(), "Surprise party");
      const ctx = mine();
      table(ctx, { name: "Appointments" });
      const hidden = numbered(ctx, theirs, "Surprise party");
      const web = ctx.state.sources.number({ type: "web", url: "https://example.org/pool", title: "The pool" });
      expect(lookLabel(ctx, { kind: "find", words: "pool  opening\nhours" })).toBe("pool opening hours");
      expect(lookLabel(ctx, { kind: "help", words: "x".repeat(300) })).toHaveLength(200);
      expect(lookLabel(ctx, { kind: "web", words: "pool opening hours" })).toBe("pool opening hours");
      expect(lookLabel(ctx, { kind: "page", handle: "w3" })).toBe("w3");
      expect(lookLabel(ctx, { kind: "days", from: "2027-07-01", to: "2027-07-31" })).toBe("2027-07-01 – 2027-07-31");
      expect(lookLabel(ctx, { kind: "days", from: "2027-07-01", to: "2027-07-01" })).toBe("2027-07-01");
      for (const name of ["appointments", "D1", "1"]) expect(lookLabel(ctx, { kind: "table", name })).toBe("Appointments");
      expect(lookLabel(ctx, { kind: "table", name: "Bills" })).toBe("Bills");
      expect(lookLabel(ctx, { kind: "read", ref: ctx.state.targets.refs().get(dentist)! })).toBe("Dentist");
      expect(lookLabel(ctx, { kind: "read", n: 1 })).toBe("Appointments");
      expect(lookLabel(ctx, { kind: "read", ref: "R99" })).toBe("R99");
      expect(lookLabel(ctx, { kind: "read", n: 99 })).toBe("[99]");
      // Nothing of a page that the person may not read, whatever it was numbered as.
      expect(lookLabel(ctx, { kind: "read", n: hidden })).toBe(`[${hidden}]`);
      expect(lookLabel(ctx, { kind: "read", n: web })).toBe("The pool");
      expect(lookLabel(ctx, { kind: "unknown", written: "{}" })).toBe("");
    });
  });

  describe("the web", () => {
    /** A service that can search, as its plugin describes it. */
    const searcher = (info: object = { search: true, searchHost: " search.example.org " }) => ({ info: () => info, search: async () => ({ results: [] }) }) as unknown as AiProvider;

    it("may be used where the administrators allow it and by no guest, and searched only with a service: asked anew each time", async () => {
      const off = { web: false, why: "off", search: false, searchHost: null };
      // AI runs are on here, the web for them isn't.
      expect(webGuard(app.db, alexId, null)).toEqual(off);
      ok(await alex.put("/api/admin/settings", { aiWeb: true }));
      expect(webGuard(app.db, alexId, null)).toEqual({ ...off, web: true, why: null });
      expect(webGuard(app.db, samId, searcher())).toEqual({ web: true, why: null, search: true, searchHost: "search.example.org" });
      // A service that has no search, or says that it can't at the moment.
      expect(webGuard(app.db, alexId, { info: () => ({ search: true }) } as unknown as AiProvider)).toMatchObject({ web: true, search: false, searchHost: null });
      expect(webGuard(app.db, alexId, searcher({ search: false, searchHost: "search.example.org" }))).toMatchObject({ web: true, search: false, searchHost: null });
      // Never a guest, whatever guests may do with the assistant, nor an account that is gone or turned off.
      ok(await alex.put("/api/admin/settings", { aiRunGuests: true }));
      const guest = await guestOn(await alex.createPage(own, "Shared"));
      expect(webGuard(app.db, await guest.id(), searcher())).toEqual({ web: false, why: "guest", search: true, searchHost: "search.example.org" });
      expect(webGuard(app.db, "nobody", searcher())).toMatchObject({ web: false, why: "off" });
      app.db.$client.prepare("UPDATE users SET disabled = 1 WHERE id = ?").run(samId);
      expect(webGuard(app.db, samId, searcher())).toMatchObject({ web: false, why: "off" });
      // The switch of AI runs counts as well as the one of the web: turned off, the next answer to it is no.
      ok(await alex.put("/api/admin/settings", { aiRuns: false }));
      expect(webGuard(app.db, alexId, searcher())).toEqual({ web: false, why: "off", search: true, searchHost: "search.example.org" });
      ok(await alex.put("/api/admin/settings", { aiRuns: true }));
      expect(webGuard(app.db, alexId, searcher()).web).toBe(true);
      // When it can't tell, it says no to all of it.
      const broken = { info: () => { throw new Error("The plugin is restarting"); }, search: async () => ({ results: [] }) } as unknown as AiProvider;
      expect(webGuard(app.db, alexId, broken)).toEqual(off);
    });
  });
});

describe("the web, looked into for an answer", () => {
  let app: FastifyInstance;
  let alex: Client;
  let alexId: string;
  const servers: http.Server[] = [];
  const bounds = AI_LOOK_LIMITS as unknown as { webMs: number };
  const usual = { webMs: bounds.webMs };

  /** A stand-in site on the test machine: what it was asked for, in that order. */
  async function site(handler: http.RequestListener) {
    const seen: string[] = [];
    const server = http.createServer((req, res) => {
      seen.push(req.url ?? "");
      handler(req, res);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    servers.push(server);
    return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen };
  }
  /** A site whose pages say what their address is: "/hours" holds "The page hours." */
  const pagesOf = () =>
    site((req, res) => {
      const name = (req.url ?? "/").slice(1).split("?")[0]!;
      if (name === "gone") return void res.writeHead(404).end();
      // Never answers.
      if (name === "slow") return;
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(`<title>Title of ${name}</title><main><p>The page ${name}.</p></main>`);
    });
  const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
    if (res.statusCode >= 300) throw new Error(`${res.statusCode} ${res.body}`);
    return res;
  };
  const settings = async (values: Record<string, unknown>) => ok(await alex.put("/api/admin/settings", values));
  /** The app with these stand-ins counted as on the internet, and the web allowed by its administrators. */
  async function start(...origins: string[]) {
    app = await makeApp(undefined, {}, { testPrivateOrigins: origins });
    alex = await setupAdmin(app);
    alexId = await alex.id();
    await settings({ aiRuns: true, aiWeb: true });
  }
  afterEach(async () => {
    Object.assign(bounds, usual);
    vi.useRealTimers();
    await app.close();
    for (const server of servers.splice(0)) {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  type Result = { url: string; title: string; snippet?: string };
  /** A search service: it finds what the test says, and keeps what it was asked. */
  function service(results: Result[] | ((query: string) => Result[]) = []) {
    const asked: AiSearchRequest[] = [];
    const errors: Error[] = [];
    const provider = {
      info: () => ({ search: true, searchHost: "search.example.org" }),
      search: async (req: AiSearchRequest) => {
        asked.push(req);
        const error = errors.shift();
        if (error) throw error;
        return { results: typeof results === "function" ? results(req.query) : results };
      },
    } as unknown as AiProvider;
    return { provider, asked, errors, queries: () => asked.map((req) => req.query) };
  }
  /** What a lookup works with, for one answer of somebody who said yes to the web. */
  const looking = (provider: AiProvider | null, more: Partial<LookContext> = {}, userId = alexId): LookContext => ({
    app,
    userId,
    locale: "en",
    places: placesOf(app.db, userId),
    state: answerState(),
    tools: [],
    tag: aiFence.tag("material"),
    everything: true,
    open: null,
    today: "2027-07-01",
    zone: "Europe/Paris",
    now: new Date(),
    room: AI_LOOK_LIMITS.room,
    signal: new AbortController().signal,
    provider: () => provider,
    web: { allowed: true },
    ...more,
  });
  const fenced = (ctx: LookContext) => new RegExp(`<${ctx.tag}([^>]*)>\\n([\\s\\S]*?)\\n</${ctx.tag}>`, "g");
  const blocks = (ctx: LookContext, text: string) =>
    [...text.matchAll(fenced(ctx))].map((m) => ({ attrs: Object.fromEntries([...m[1]!.matchAll(/ ([\w-]+)="([^"]*)"/g)].map((a) => [a[1]!, a[2]!])) as Record<string, string>, text: m[2]! }));
  const unfenced = (ctx: LookContext, text: string) => text.replace(fenced(ctx), "").trim();

  describe("a search", () => {
    it("sends its words as one short line, keeps five results that the lists allow, reads three of them at once and lists the others by handles", async () => {
      const pool = await pagesOf();
      await start(pool.origin);
      await settings({ aiWebDeny: ["refused.example"] });
      const at = (path: string) => `${pool.origin}${path}`;
      const found = service([
        { url: "ftp://files.example/hours.txt", title: "No address of the web" },
        { url: "https://refused.example/hours", title: "On a refused site", snippet: "Never kept." },
        { url: at("/hours"), title: "  Opening\nhours\u200B ", snippet: "Open from nine." },
        { url: at("/hours/?utm_source=mail#top"), title: "The same page again" },
        { url: at("/prices"), title: "", snippet: "Four euros." },
        { url: at("/lanes"), title: 'The "long" lanes' },
        { url: at("/sauna"), title: "Sauna" },
        { url: at("/cafe"), title: "Café" },
        { url: at("/sixth"), title: "One too many" },
      ]);
      const ctx = looking(found.provider, { locale: "de" });
      const words = `swimming pool\n opening\u200B hours ${"and much more ".repeat(20)}`;
      const got = await web(ctx, words);

      // The words: one line of what is seen, 120 characters at most, with the person's language and a way to stop.
      expect(found.asked).toHaveLength(1);
      const [sent] = found.asked;
      expect(sent).toMatchObject({ userId: alexId, max: 10, language: "de" });
      expect(sent!.query).toMatch(/^swimming pool opening hours and much more/);
      expect(sent!.query.length).toBeLessThanOrEqual(120);
      expect(sent!.query).not.toMatch(/[\n\u200B]/);
      expect(sent!.signal).toBeInstanceOf(AbortSignal);
      expect(lookLabel(ctx, { kind: "web", words })).toBe(sent!.query);

      // Three pages are read, and no other address is asked for.
      expect([...pool.seen].sort()).toEqual(["/hours", "/lanes", "/prices"]);
      expect(got).toMatchObject({ ok: true });
      expect(got.shown).toEqual({
        results: [
          { url: at("/hours"), title: "Opening hours" },
          { url: at("/prices"), title: "127.0.0.1" },
          { url: at("/lanes"), title: 'The "long" lanes' },
          { url: at("/sauna"), title: "Sauna" },
          { url: at("/cafe"), title: "Café" },
        ],
        pages: [
          { n: 1, url: at("/hours"), title: "Title of hours" },
          { n: 2, url: at("/prices"), title: "Title of prices" },
          { n: 3, url: at("/lanes"), title: "Title of lanes" },
        ],
      });
      // All of it stands between the tags of the answer: the pages under numbers, the others by their handles, titles and sites.
      expect(unfenced(ctx, got.text)).toBe("");
      expect(got.chars).toBe(got.text.length);
      const host = new URL(pool.origin).host;
      expect(blocks(ctx, got.text)).toEqual([
        { attrs: { n: "1", kind: "web page", title: "Title of hours", url: at("/hours") }, text: "The page hours." },
        { attrs: { n: "2", kind: "web page", title: "Title of prices", url: at("/prices") }, text: "The page prices." },
        { attrs: { n: "3", kind: "web page", title: "Title of lanes", url: at("/lanes") }, text: "The page lanes." },
        { attrs: { kind: "more results of this search, not read: one can be read by its handle" }, text: `w4 "Sauna" ${host}\nw5 "Café" ${host}` },
      ]);
      // They are sources of the answer, and text from outside.
      expect(ctx.state.sources.list()).toEqual([
        { n: 1, type: "web", url: at("/hours"), title: "Title of hours" },
        { n: 2, type: "web", url: at("/prices"), title: "Title of prices" },
        { n: 3, type: "web", url: at("/lanes"), title: "Title of lanes" },
      ]);
      expect([ctx.state.given.outside, ctx.state.web.given, ctx.state.web.searches, ctx.state.web.pages]).toEqual([true, true, 1, 3]);
      expect([...ctx.state.web.handles.keys()]).toEqual(["w1", "w2", "w3", "w4", "w5"]);
    });

    it("keeps to the administrators' list of allowed sites, as it is when the search comes back", async () => {
      const pool = await pagesOf();
      await start(pool.origin);
      const found = service([
        { url: "https://elsewhere.example/hours", title: "Elsewhere" },
        { url: `${pool.origin}/hours`, title: "Hours" },
      ]);
      const slow = found.provider.search!;
      // The list is changed while the search is under way.
      found.provider.search = async (req) => {
        await settings({ aiWebAllow: ["127.0.0.1"] });
        return slow(req);
      };
      const got = await web(looking(found.provider), "pool hours");
      expect(got.shown).toEqual({ results: [{ url: `${pool.origin}/hours`, title: "Hours" }], pages: [{ n: 1, url: `${pool.origin}/hours`, title: "Title of hours" }] });
      expect(pool.seen).toEqual(["/hours"]);
      // Nothing on the sites that are allowed: nothing is found, and nothing counts as given.
      found.provider.search = slow;
      await settings({ aiWebAllow: ["allowed.example"] });
      const ctx = looking(found.provider);
      expect(await web(ctx, "pool prices")).toEqual({ ok: false, code: "nothing", text: "The search of the web found nothing for these words.", shown: {}, chars: 52 });
      expect([ctx.state.given.outside, ctx.state.web.given, ctx.state.sources.list()]).toEqual([false, false, []]);
      expect(pool.seen).toEqual(["/hours"]);
    });

    it("gives what the search said of a page that wasn't read in time or that refused, and shows why", async () => {
      const pool = await pagesOf();
      await start(pool.origin);
      bounds.webMs = 250;
      const at = (path: string) => `${pool.origin}${path}`;
      const found = service([
        { url: at("/slow"), title: "Slow", snippet: "Open  from\nnine, says the search." },
        { url: at("/gone"), title: "Gone", snippet: "Closed for good, says the search." },
        { url: at("/plan.pdf"), title: "The plan", snippet: "A plan of the pool." },
        { url: at("/hours"), title: "Hours", snippet: "Never given." },
        { url: at("/silent"), title: "Silent" },
      ]);
      const ctx = looking(found.provider);
      const started = Date.now();
      const got = await web(ctx, "pool hours");
      expect(Date.now() - started).toBeLessThan(5_000);
      // A file is known by its name and isn't asked for; the three pages before and after it are.
      expect([...pool.seen].sort()).toEqual(["/gone", "/hours", "/slow"]);
      expect(got.ok).toBe(true);
      expect(got.shown.pages).toEqual([
        { n: 1, url: at("/slow"), title: "Slow", error: "timeout" },
        { n: 2, url: at("/gone"), title: "Gone", error: "http_status", status: 404 },
        { n: 3, url: at("/plan.pdf"), title: "The plan", error: "unsupported_type" },
        { n: 4, url: at("/hours"), title: "Title of hours" },
      ]);
      const host = new URL(pool.origin).host;
      expect(blocks(ctx, got.text)).toEqual([
        { attrs: { n: "1", kind: "excerpt of a search result, page not read", title: "Slow", url: at("/slow") }, text: "Open from nine, says the search." },
        { attrs: { n: "2", kind: "excerpt of a search result, page not read", title: "Gone", url: at("/gone") }, text: "Closed for good, says the search." },
        { attrs: { n: "3", kind: "excerpt of a search result, page not read", title: "The plan", url: at("/plan.pdf") }, text: "A plan of the pool." },
        { attrs: { n: "4", kind: "web page", title: "Title of hours", url: at("/hours") }, text: "The page hours." },
        // What may be read yet, asked for by itself: not the file.
        { attrs: { kind: "more results of this search, not read: one can be read by its handle" }, text: `w1 "Slow" ${host}\nw2 "Gone" ${host}\nw5 "Silent" ${host}` },
      ]);
      expect(unfenced(ctx, got.text)).toBe("");
      expect(ctx.state.given.outside).toBe(true);
    });

    it("gives what the search said of a page that is empty without its scripts, and reads such a page of the person's own all the same", async () => {
      const club = await site((_req, res) => void res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end("<title>The club</title><main>Turn on JavaScript.</main>"));
      await start(club.origin);
      const at = (path: string) => `${club.origin}${path}`;
      const said = "Jazz night on 14 March at 20:00, in the town hall.";
      const found = service([
        { url: at("/shows"), title: "Shows", snippet: said },
        // Of this one, the search said nothing: it is what there is.
        { url: at("/club"), title: "Club" },
      ]);
      const ctx = looking(found.provider);
      const got = await web(ctx, "club shows");
      expect(got.shown.pages).toEqual([
        { n: 1, url: at("/shows"), title: "Shows", error: "unreadable" },
        { n: 2, url: at("/club"), title: "The club" },
      ]);
      expect(blocks(ctx, got.text)).toEqual([
        { attrs: { n: "1", kind: "excerpt of a search result, page not read", title: "Shows", url: at("/shows") }, text: said },
        { attrs: { n: "2", kind: "web page", title: "The club", url: at("/club") }, text: "Turn on JavaScript." },
      ]);
      // Asked for by its handle, it is no better.
      expect(await page(ctx, "w1")).toMatchObject({ ok: false, code: "failed", shown: { pages: [{ n: 1, error: "unreadable" }] } });
      const own = looking(null);
      addressesAsked(own.state.web, at("/shows"));
      expect(blocks(own, (await page(own, "u1")).text)[0]!.text).toBe("Turn on JavaScript.");
    });

    it("cuts a page at what one page may take and at the room that is left, and says so", async () => {
      const long = await site((_req, res) => void res.writeHead(200, { "content-type": "text/plain" }).end("The pool is open. ".repeat(600)));
      await start(long.origin);
      const found = service([{ url: `${long.origin}/a`, title: "A" }, { url: `${long.origin}/b`, title: "B" }]);
      const ctx = looking(found.provider);
      const got = await web(ctx, "pool");
      const [a, b] = blocks(ctx, got.text);
      for (const block of [a!, b!]) {
        expect(block.attrs.given).toBe("in part: its beginning");
        expect(block.text.length).toBeLessThanOrEqual(AI_LOOK_LIMITS.chars.webPage);
        expect(block.text.endsWith("[…]")).toBe(true);
      }
      expect(got.shown.pages).toMatchObject([{ n: 1, inPart: true }, { n: 2, inPart: true }]);
      // With little room left in the answer, the pages share it; with none, nothing is searched for.
      const tight = looking(found.provider, { room: 3_000 });
      const less = await web(tight, "pool");
      expect(less.ok).toBe(true);
      expect(less.chars).toBeLessThanOrEqual(3_000);
      const before = found.asked.length;
      expect(await web(looking(found.provider, { room: 500 }), "pool")).toMatchObject({ ok: false, code: "limit", shown: {} });
      expect(found.asked).toHaveLength(before);
    });

    it("asks the service once more after a short refusal, and gives up otherwise", async () => {
      const pool = await pagesOf();
      await start(pool.origin);
      const found = service([{ url: `${pool.origin}/hours`, title: "Hours" }]);
      found.errors.push(new AiProviderError("rate_limited", "rate_limited", 10));
      const ctx = looking(found.provider);
      expect(await web(ctx, "pool hours")).toMatchObject({ ok: true });
      expect(found.queries()).toEqual(["pool hours", "pool hours"]);
      // Asked twice, it is one search of the answer.
      expect(ctx.state.web.searches).toBe(1);
      // A second refusal, a long wait, or an error of another kind: the search didn't work, and nothing was read.
      for (const errors of [[new AiProviderError("down", "down", 10), new AiProviderError("down", "down", 10)], [new AiProviderError("rate_limited", "rate_limited", 60_000)], [new Error("no answer")]]) {
        found.errors.push(...errors);
        const failed = looking(found.provider);
        expect(await web(failed, "pool hours")).toEqual({ ok: false, code: "failed", text: "The search of the web didn't work.", shown: {}, chars: 34 });
        expect(found.errors).toEqual([]);
        expect([failed.state.given.outside, failed.state.web.given]).toEqual([false, false]);
      }
      expect(pool.seen).toEqual(["/hours"]);
      // Words that are none are not sent.
      const asked = found.asked.length;
      expect(await web(looking(found.provider), " \u200B\n ")).toMatchObject({ ok: false, code: "unknown" });
      expect(found.asked).toHaveLength(asked);
    });

    it("gives what the search said of each page that isn't given, as far as there is room", async () => {
      const pool = await pagesOf();
      await start(pool.origin);
      const results = ["one", "two", "three", "four", "five"].map((name) => ({ url: `${pool.origin}/${name}`, title: name, snippet: `Said of ${name}.` }));
      const found = service(results);
      const kinds = (ctx: LookContext, text: string) => blocks(ctx, text).map((block) => [block.attrs.n, block.attrs.kind?.split(" ")[0], block.text]);
      // With room, three pages are read, and the two others come with what the search said of them. They can still be asked for.
      const ctx = looking(found.provider);
      const wide = await web(ctx, "pool");
      expect(kinds(ctx, wide.text).slice(0, 5)).toEqual([
        ["1", "web", "The page one."],
        ["2", "web", "The page two."],
        ["3", "web", "The page three."],
        ["4", "excerpt", "Said of four."],
        ["5", "excerpt", "Said of five."],
      ]);
      expect(blocks(ctx, wide.text).at(-1)!.text).toMatch(/^w4 "four" \S+\nw5 "five" \S+$/);
      // They weren't read, and aren't shown as if they were.
      expect(wide.shown.pages).toHaveLength(3);
      // With little room, no page is asked for that couldn't be given: what the search said of the first ones is.
      pool.seen.length = 0;
      const tight = looking(found.provider, { room: 1_300 });
      const less = await web(tight, "pool");
      expect([less.ok, pool.seen, tight.state.web.pages]).toEqual([true, [], 0]);
      expect(kinds(tight, less.text)[0]).toEqual(["1", "excerpt", "Said of one."]);
      expect(less.chars).toBeLessThanOrEqual(1_300);
      expect(blocks(tight, less.text).at(-1)!.text).toContain('w5 "five"');
      // Once the answer may read no more pages, nothing is offered for it, and what the search said is all there is.
      const last = looking(found.provider);
      last.state.web.pages = AI_LOOK_LIMITS.webPages;
      const none = await web(last, "pool");
      expect(pool.seen).toEqual([]);
      expect(kinds(last, none.text).map(([n, kind]) => [n, kind])).toEqual([1, 2, 3, 4, 5].map((n) => [`${n}`, "excerpt"]));
      expect(none.text).not.toMatch(/w\d "/);
      // What has nothing said of it is named, without a handle.
      const bare = service(results.map(({ url, title }) => ({ url, title })));
      const names = looking(bare.provider);
      names.state.web.pages = AI_LOOK_LIMITS.webPages;
      const host = new URL(pool.origin).host;
      expect(blocks(names, (await web(names, "pool")).text)).toEqual([
        { attrs: { kind: "more results of this search: no more pages can be read for this answer" }, text: results.map((one) => `"${one.title}" ${host}`).join("\n") },
      ]);
    });

    it("shares the room among its pages, and leaves what a short one doesn't need to the others", async () => {
      const long = await site((req, res) => void res.writeHead(200, { "content-type": "text/plain" }).end(req.url === "/b" ? "Short." : "The pool is open. ".repeat(600)));
      await start(long.origin);
      const ctx = looking(service(["/a", "/b", "/c"].map((path) => ({ url: long.origin + path, title: path }))).provider, { room: 8_000 });
      const got = await web(ctx, "pool");
      const lengths = blocks(ctx, got.text).map((block) => block.text.length);
      expect(lengths).toHaveLength(3);
      expect(Math.abs(lengths[0]! - lengths[2]!)).toBeLessThan(20);
      expect(lengths[0]).toBeGreaterThan(3_000);
      expect(lengths[1]).toBe(6);
      expect(got.chars).toBeLessThanOrEqual(8_000);
    });

    it("gives no number and no address to a result that leads to no page of the internet", async () => {
      const pool = await pagesOf();
      const moved = await site((_req, res) => void res.writeHead(302, { location: "http://192.168.1.1/admin" }).end());
      await start(pool.origin, moved.origin);
      const found = service([
        { url: "http://192.168.1.1/admin?reboot=1", title: "Router", snippet: "Restart it here." },
        { url: "https://example.org:8443/", title: "Another port", snippet: "Never given." },
        { url: `${moved.origin}/there`, title: "Moved inside", snippet: "Nor this." },
        { url: `${pool.origin}/hours`, title: "Hours" },
      ]);
      const ctx = looking(found.provider);
      const got = await web(ctx, "pool");
      expect(got.text).not.toMatch(/Restart|Never given|Nor this|192\.168|8443/);
      expect(got.shown.pages).toEqual([
        { title: "Router", error: "private_address" },
        { title: "Another port", error: "port_not_allowed" },
        { title: "Moved inside", error: "private_address" },
        { n: 1, url: `${pool.origin}/hours`, title: "Title of hours" },
      ]);
      expect(got.shown.results).toEqual([{ url: `${pool.origin}/hours`, title: "Hours" }]);
      expect(ctx.state.sources.list()).toHaveLength(1);
      // Only what a site was asked for counts.
      expect(ctx.state.web.pages).toBe(2);
      expect(await page(ctx, "w1")).toMatchObject({ ok: false, code: "failed", text: "This page couldn't be read.", shown: { pages: [{ title: "Router", error: "private_address" }] } });
      expect(ctx.state.sources.list()).toHaveLength(1);
      expect([addressesAsked(ctx.state.web, "http://10.0.0.1/ and https://example.org/").length, webAsked(ctx, [{ kind: "page", handle: "u1" }]), webAsked(ctx, [{ kind: "page", handle: "u1" }, { kind: "page", handle: "u2" }])?.pages]).toEqual([2, null, ["example.org"]]);
    });

    it("gives each page its time from its turn on, and what it has when the time of the lookups is over", async () => {
      const slow = await site(() => {});
      const quick = await pagesOf();
      await start(slow.origin, quick.origin);
      bounds.webMs = 500;
      const found = service((query) => ["a", "b", "c"].map((name) => ({ url: `${query === "slow" ? slow.origin : quick.origin}/${name}`, title: name, snippet: `Said of ${name}.` })));
      // The pages of the first search hold all the turns of the chat until their time is over: those of the second are read after them.
      const ctx = looking(found.provider);
      const [first, second] = await Promise.all([web(ctx, "slow"), web(ctx, "quick")]);
      expect(first!.shown.pages?.map((one) => one.error)).toEqual(["timeout", "timeout", "timeout"]);
      expect(second!.shown.pages?.map((one) => [one.title, one.error])).toEqual([["Title of a", undefined], ["Title of b", undefined], ["Title of c", undefined]]);
      expect(ctx.state.web.pages).toBe(6);
      // A little before the end of the round, the search gives what it said of its pages.
      bounds.webMs = 9_000;
      const at = Date.now();
      const late = looking(found.provider, { until: at + 800 });
      const got = await web(late, "slow");
      expect(Date.now() - at).toBeLessThan(800);
      expect(got.ok).toBe(true);
      expect(blocks(late, got.text).map((block) => block.text).slice(0, 3)).toEqual(["Said of a.", "Said of b.", "Said of c."]);
      // With no time left at all, no page is asked for.
      slow.seen.length = 0;
      const none = looking(found.provider, { until: Date.now() + 300 });
      expect([(await web(none, "slow")).ok, slow.seen, none.state.web.pages]).toEqual([true, [], 0]);
    });

    it("keeps the number and the handle of a page that an earlier search of the answer found, and reads it once", async () => {
      const pool = await pagesOf();
      await start(pool.origin);
      const at = (path: string) => `${pool.origin}${path}`;
      const found = service((query) =>
        query === "pool hours"
          ? [{ url: at("/hours"), title: "Hours" }, { url: at("/prices"), title: "Prices" }]
          : [{ url: `${at("/hours/")}?utm_source=mail`, title: "Hours, once more" }, { url: at("/lanes"), title: "Lanes" }],
      );
      const ctx = looking(found.provider);
      await web(ctx, "pool hours");
      const again = await web(ctx, "pool lanes");
      expect(pool.seen).toEqual(expect.arrayContaining(["/hours", "/prices", "/lanes"]));
      expect(pool.seen).toHaveLength(3);
      expect(again.shown.pages).toEqual([{ n: 3, url: at("/lanes"), title: "Title of lanes" }]);
      expect(blocks(ctx, again.text)).toEqual([
        { attrs: { n: "3", kind: "web page", title: "Title of lanes", url: at("/lanes") }, text: "The page lanes." },
        { attrs: { kind: "note" }, text: "This search also found what you were given before, under the number 1." },
      ]);
      expect([...ctx.state.web.handles.keys()]).toEqual(["w1", "w2", "w3"]);
      expect(ctx.state.sources.list().map((source) => source.n)).toEqual([1, 2, 3]);
    });
  });

  describe("the addresses in a question", () => {
    it("are found as people write them into a sentence: http and https only, each once, without what only ends the sentence", () => {
      expect(
        addressesIn(
          "Read https://example.org/pool. Then (see http://example.org/prices?day=sun&x=1), «https://example.org/a_(b)», https://example.org/pool#hours again, " +
            "HTTPS://Example.ORG/Lanes! And ftp://example.org/file, www.example.org, example.org/plain, https://user:secret@example.org/private or mailto:pool@example.org.",
        ),
      ).toEqual(["https://example.org/pool", "http://example.org/prices?day=sun&x=1", "https://example.org/a_(b)", "https://example.org/Lanes", "https://www.example.org/", "https://example.org/plain"]);
      expect(addressesIn("No address here: http:// and https://.")).toEqual([]);
      expect(addressesIn("")).toEqual([]);
    });

    it("end at the marks that people put around them, in whatever language, and at the comma before the next one", () => {
      for (const sentence of [
        "Lies „https://example.org/pfad“ bitte",
        "Lies ‚https://example.org/pfad‘ bitte",
        "Lies »https://example.org/pfad« bitte",
        "Lis « https://example.org/pfad » s’il te plaît",
        "Read “https://example.org/pfad”, please",
        "siehe https://example.org/pfad…",
        "見て https://example.org/pfad。",
        "（https://example.org/pfad）、",
      ])
        expect(addressesIn(sentence), sentence).toEqual(["https://example.org/pfad"]);
      expect(addressesIn("https://example.org/a,https://example.org/b;http://example.org/c")).toEqual(["https://example.org/a", "https://example.org/b", "http://example.org/c"]);
      // A comma within one stays.
      expect(addressesIn("https://example.org/map?at=47.1,8.5")).toEqual(["https://example.org/map?at=47.1,8.5"]);
    });

    it("are found without https too, with a www. or a path: not in file names, dates, e-mail addresses or sentences", () => {
      expect(addressesIn("What does www.example.org/hours say, or example.org/prices? And WWW.example.org.")).toEqual(["https://www.example.org/hours", "https://example.org/prices", "https://www.example.org/"]);
      expect(addressesIn("Siehe bäder.example/öffnungszeiten")).toEqual(["https://xn--bder-loa.example/%C3%B6ffnungszeiten"]);
      for (const none of ["example.org", "notes.txt and plan.pdf", "pool@example.org/box", "1.5/2 or 3.4./5.4.", "either/or, z.B./usw.", "It ends here.Next/then", "/home/example.org/file", "C:\\example.org/file", "a=b.example/c", "node.js"]) expect(addressesIn(none), none).toEqual([]);
      // Two files with a slash between them are none either, unless it is written like an address from its beginning.
      for (const none of ["What changed in README.md/CHANGELOG.md?", "Compare notes.txt/plan.txt", "node.js/npm", "index.ts/server.py", "Prices.xlsx/2027"]) expect(addressesIn(none), none).toEqual([]);
      expect(addressesIn("https://notes.md/plan, www.notes.md/hours and example.org/README.md")).toEqual(["https://notes.md/plan", "https://www.notes.md/hours", "https://example.org/README.md"]);
      expect(holdsAddress("What changed in README.md/CHANGELOG.md?", "http://localhost:3000")).toBe(false);
      // A text made to hold it up takes no longer than its length.
      const at = Date.now();
      for (const long of ["a.".repeat(30_000), "a.md/".repeat(12_000), "a.md/ ".repeat(10_000), "a".repeat(60_000), "a-".repeat(30_000), "www.".repeat(15_000)]) addressesIn(long);
      expect(Date.now() - at).toBeLessThan(1_500);
    });

    it("of this app itself get no handle: they lead to pages of the person's", () => {
      const state = answerState();
      const question = "What do http://localhost:3000/page/abc-1, https://example.org/page/abc-2 and http://localhost:3000/settings say?";
      expect(addressesAsked(state.web, question, "http://localhost:3000").map((one) => [one.handle, one.url])).toEqual([["u1", "https://example.org/page/abc-2"]]);
      expect(pagesLinked(question, "http://localhost:3000")).toEqual(["abc-1"]);
      expect(pagesLinked(question, "")).toEqual([]);
    });

    it("get handles of their own, five at most, in the order they stand", () => {
      const state = answerState();
      const handles = addressesAsked(state.web, Array.from({ length: 7 }, (_, i) => `https://example.org/${i + 1}`).join(" and "));
      expect(handles.map((one) => [one.handle, one.url])).toEqual([1, 2, 3, 4, 5].map((n) => [`u${n}`, `https://example.org/${n}`]));
      expect([...state.web.handles.keys()]).toEqual(["u1", "u2", "u3", "u4", "u5"]);
      expect(addressesAsked(answerState().web, "When does the pool open?")).toEqual([]);
    });
  });

  describe("one page", () => {
    it("is read by the handle of an address in the person's question, without a search service, and by nothing that isn't a handle", async () => {
      const pool = await pagesOf();
      await start(pool.origin);
      const ctx = looking(null);
      addressesAsked(ctx.state.web, `What does ${pool.origin}/hours say, and ${pool.origin}/gone?`);
      expect(lookLabel(ctx, { kind: "page", handle: "u1" })).toBe(new URL(pool.origin).host);
      const got = await page(ctx, "u1");
      expect(got).toMatchObject({ ok: true, shown: { pages: [{ n: 1, url: `${pool.origin}/hours`, title: "Title of hours" }] } });
      expect(blocks(ctx, got.text)).toEqual([{ attrs: { n: "1", kind: "web page", title: "Title of hours", url: `${pool.origin}/hours` }, text: "The page hours." }]);
      expect(unfenced(ctx, got.text)).toBe("");
      expect(ctx.state.sources.list()).toEqual([{ n: 1, type: "web", url: `${pool.origin}/hours`, title: "Title of hours" }]);
      expect([ctx.state.given.outside, ctx.state.web.given, ctx.state.web.pages]).toEqual([true, true, 1]);
      // A page that its site doesn't have: the answer shows why, and the model is told in the app's own words.
      expect(await page(ctx, "U2 ")).toEqual({ ok: false, code: "failed", text: "This page couldn't be read.", chars: 27, shown: { pages: [{ url: `${pool.origin}/gone`, title: new URL(pool.origin).host, error: "http_status", status: 404 }] } });
      // Read before: it isn't asked for again.
      const again = await page(ctx, "u1");
      expect(blocks(ctx, again.text)).toEqual([{ attrs: { kind: "note" }, text: "You were given this page before, under the number 1." }]);
      expect(pool.seen).toEqual(["/hours", "/gone"]);
      // What has no handle is read by nothing, an address least of all: it never reaches the reader.
      for (const written of ["u3", "w1", "u0", "1", "", `${pool.origin}/prices`, "https://example.org/", "u1/../prices", "u1 w1"]) {
        expect(await page(ctx, written)).toMatchObject({ ok: false, code: "unknown", text: "Nothing has this handle. A page of the web is read by a handle that you were given, never by an address.", shown: {} });
        expect(lookLabel(ctx, { kind: "page", handle: written })).toBe(written);
      }
      expect(pool.seen).toEqual(["/hours", "/gone"]);
      expect(ctx.state.web.pages).toBe(2);
    });

    it("is read by the handle of a result that a search of the answer listed, and what the search said stands for one that can't be", async () => {
      const pool = await pagesOf();
      await start(pool.origin);
      const at = (path: string) => `${pool.origin}${path}`;
      const found = service([
        { url: at("/hours"), title: "Hours" },
        { url: at("/prices"), title: "Prices" },
        { url: at("/lanes"), title: "Lanes" },
        { url: at("/sauna"), title: "Sauna", snippet: "Never given." },
        { url: at("/gone"), title: "Gone", snippet: "Closed for good, says the search." },
        { url: at("/plan.pdf"), title: "The plan", snippet: "A plan of the pool." },
      ]);
      const ctx = looking(found.provider);
      // No search yet: no result has a handle.
      expect(await page(ctx, "w4")).toMatchObject({ ok: false, code: "unknown" });
      await web(ctx, "pool");
      expect(pool.seen).toHaveLength(3);
      const sauna = await page(ctx, "w4");
      expect(sauna.shown).toEqual({ pages: [{ n: 4, url: at("/sauna"), title: "Title of sauna" }] });
      expect(blocks(ctx, sauna.text)).toEqual([{ attrs: { n: "4", kind: "web page", title: "Title of sauna", url: at("/sauna") }, text: "The page sauna." }]);
      // Not there: what the search said of it was given with the search, and isn't again.
      const gone = await page(ctx, "w5");
      expect(gone).toMatchObject({ ok: false, code: "failed", text: "This page couldn't be read.", shown: { pages: [{ n: 5, url: at("/gone"), title: "Gone", error: "http_status", status: 404 }] } });
      // Where there was no room for it then, it is given now, under a number, and only once.
      const other = looking(found.provider);
      other.state.web.handles.set("w1", { handle: "w1", url: at("/gone"), title: "Gone", excerpt: "Closed for good, says the search." });
      const late = await page(other, "w1");
      expect(unfenced(other, late.text)).toBe("This page couldn't be read. What the search said of it:");
      expect(blocks(other, late.text)).toEqual([{ attrs: { n: "1", kind: "excerpt of a search result, page not read", title: "Gone", url: at("/gone") }, text: "Closed for good, says the search." }]);
      expect(await page(other, "w1")).toMatchObject({ ok: false, code: "failed", text: "This page couldn't be read.", shown: { pages: [{ n: 1, error: "http_status" }] } });
      // A page that the search read itself isn't read again.
      expect(blocks(ctx, (await page(ctx, "w1")).text)[0]!.text).toBe("You were given this page before, under the number 1.");
      expect(pool.seen).toEqual(expect.arrayContaining(["/hours", "/prices", "/lanes", "/sauna", "/gone"]));
      expect(pool.seen).toHaveLength(7);
      expect(ctx.state.sources.list().map((source) => [source.n, source.url])).toEqual([[1, at("/hours")], [2, at("/prices")], [3, at("/lanes")], [4, at("/sauna")], [5, at("/gone")]]);
    });

    it("is cut at what a page may take and at the room that is left, and no page is asked for without room", async () => {
      const long = await site((_req, res) => void res.writeHead(200, { "content-type": "text/plain" }).end("The pool is open. ".repeat(600)));
      await start(long.origin);
      const ctx = looking(null);
      addressesAsked(ctx.state.web, `${long.origin}/a ${long.origin}/b ${long.origin}/c`);
      const whole = await page(ctx, "u1");
      expect(whole.shown.pages).toMatchObject([{ n: 1, inPart: true }]);
      expect(whole.chars).toBeLessThanOrEqual(AI_LOOK_LIMITS.chars.page);
      expect(whole.chars).toBeGreaterThan(AI_LOOK_LIMITS.chars.webPage);
      expect(blocks(ctx, whole.text)[0]).toMatchObject({ attrs: { given: "in part: its beginning" }, text: expect.stringMatching(/\[…\]$/) });
      const less = await page(looking(null, { state: ctx.state, room: 2_000 }), "u2");
      expect(less.ok).toBe(true);
      expect(less.chars).toBeLessThanOrEqual(2_000);
      expect(await page(looking(null, { state: ctx.state, room: 500 }), "u3")).toMatchObject({ ok: false, code: "limit", shown: {} });
      expect(long.seen).toEqual(["/a", "/b"]);
    });
  });

  describe("the bounds of the web", () => {
    it("are four searches and eight pages for one answer: a search over them isn't sent, and reads no more", async () => {
      const pool = await pagesOf();
      await start(pool.origin);
      let n = 0;
      const found = service(() => Array.from({ length: 5 }, () => ({ url: `${pool.origin}/page${++n}`, title: "A page" })));
      const ctx = looking(found.provider);
      const read: number[] = [];
      for (const words of ["one", "two", "three", "four"]) {
        const got = await web(ctx, words);
        expect(got.ok).toBe(true);
        read.push(got.shown.pages?.length ?? 0);
      }
      // Three, three, two, and then none: the results of the last search are only listed.
      expect(read).toEqual([3, 3, 2, 0]);
      expect(pool.seen).toHaveLength(AI_LOOK_LIMITS.webPages);
      expect([ctx.state.web.searches, ctx.state.web.pages]).toEqual([AI_LOOK_LIMITS.searches, AI_LOOK_LIMITS.webPages]);
      expect(await web(ctx, "five")).toEqual({ ok: false, code: "limit", text: "No more searches of the web can be made for this answer.", shown: {}, chars: 56 });
      expect(found.queries()).toEqual(["one", "two", "three", "four"]);
      // A page that is asked for by itself counts like those that a search reads: none is left.
      expect(await page(ctx, "w9")).toEqual({ ok: false, code: "limit", text: "No more pages of the web can be read for this answer.", shown: {}, chars: 53 });
      expect(pool.seen).toHaveLength(AI_LOOK_LIMITS.webPages);
      // Another answer has its own.
      expect((await web(looking(found.provider), "five")).ok).toBe(true);
    });

    it("count every page that is asked for by itself, whatever becomes of it", async () => {
      const pool = await pagesOf();
      await start(pool.origin);
      const ctx = looking(null);
      addressesAsked(ctx.state.web, ["/one", "/gone", "/three", "/four", "/five"].map((path) => pool.origin + path).join(" "));
      // Four of them at the same time, and the fifth; then the answer goes on, and reads some of them a second time in vain.
      const first = await Promise.all(["u1", "u2", "u3", "u4"].map((handle) => page(ctx, handle)));
      expect(first.map((one) => one.ok)).toEqual([true, false, true, true]);
      expect((await page(ctx, "u5")).ok).toBe(true);
      for (let i = 0; i < 3; i++) expect((await page(ctx, "u2")).code).toBe("failed");
      expect(ctx.state.web.pages).toBe(AI_LOOK_LIMITS.webPages);
      expect((await page(ctx, "u2")).code).toBe("limit");
      expect(pool.seen).toHaveLength(AI_LOOK_LIMITS.webPages);
    });

    it("are sixty searches an hour for one person, whatever the answers: over them, none is sent until some are an hour old", async () => {
      await start();
      const samId = await (await inviteUser(app, alex, { name: "Sam", email: "sam@example.com", password: "sam-password-1", locale: "en" })).id();
      const found = service([]);
      vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-07-01T10:00:00Z") });
      const search = (userId = alexId) => web(looking(found.provider, {}, userId), `words ${found.asked.length}`);
      for (let i = 0; i < AI_LOOK_LIMITS.searchesPerHour; i++) {
        if (i === 30) vi.setSystemTime(new Date("2027-07-01T10:30:00Z"));
        expect((await search()).code).toBe("nothing");
      }
      expect(found.asked).toHaveLength(60);
      expect(await search()).toEqual({ ok: false, code: "limit", text: "They have had the web searched very often in the last hour: no more for now.", shown: {}, chars: 76 });
      expect(found.asked).toHaveLength(60);
      // It is theirs alone.
      expect((await search(samId)).code).toBe("nothing");
      expect(found.asked).toHaveLength(61);
      // An hour after the first thirty, as many may be made again.
      vi.setSystemTime(new Date("2027-07-01T11:00:01Z"));
      for (let i = 0; i < 30; i++) expect((await search()).code).toBe("nothing");
      expect((await search()).code).toBe("limit");
      expect(found.asked).toHaveLength(91);
    });

    it("let one search wait for the one before it, while their pages are read at the same time", async () => {
      const pool = await pagesOf();
      await start(pool.origin);
      const under: string[] = [];
      let most = 0;
      const found = service((query) => [{ url: `${pool.origin}/${query}`, title: query }]);
      const quick = found.provider.search!;
      found.provider.search = async (req) => {
        under.push(req.query);
        most = Math.max(most, under.length);
        await new Promise((resolve) => setTimeout(resolve, 60));
        under.splice(under.indexOf(req.query), 1);
        return quick(req);
      };
      const ctx = looking(found.provider);
      const all = await Promise.all(["hours", "prices", "lanes"].map((words) => web(ctx, words)));
      expect(all.map((one) => one.ok)).toEqual([true, true, true]);
      expect(most).toBe(1);
      expect(found.queries()).toEqual(["hours", "prices", "lanes"]);
      expect(ctx.state.sources.list()).toHaveLength(3);
    });
  });

  describe("whether it may be used", () => {
    it("is asked before every search: without the person's yes, after their no, for a guest and with a switch turned off, nothing is sent", async () => {
      const pool = await pagesOf();
      await start(pool.origin);
      const found = service([{ url: `${pool.origin}/hours`, title: "Hours" }]);
      const off = { ok: false, code: "web_off", text: "The web can't be used here.", shown: {}, chars: 27 };
      // Nobody said yes: it is as if there were no web.
      for (const said of [undefined, { allowed: false }, { allowed: "yes" as unknown as boolean }]) expect(await web(looking(found.provider, { web: said }), "pool hours")).toEqual(off);
      expect(await lookUp(looking(found.provider, { web: undefined }), { kind: "web", words: "pool hours" })).toEqual(off);
      // They said no: that is what the model is told, whatever else was said.
      expect(await web(looking(found.provider, { web: { allowed: true, refused: true } }), "pool hours")).toEqual({ ok: false, code: "refused", text: "The person doesn't want this looked up on the web.", shown: {}, chars: 50 });
      // No service that searches.
      expect(await web(looking(null), "pool hours")).toMatchObject({ ok: false, code: "no_service", text: "No search service is set up here: the web can't be searched." });
      // A guest, whatever guests may do with the assistant.
      await settings({ aiRunGuests: true });
      const shared = await alex.createPage(await alex.personalWorkspace(), "Shared");
      const { url } = ok(await alex.post(`/api/pages/${shared}/guests`, { email: "guest@example.com", role: "editor" })).json() as { url: string };
      const guest = new Client(app);
      ok(await guest.post(`/api/invitations/${url.split("/").pop()}/accept`, { name: "Kim", email: "guest@example.com", password: "guest-password", locale: "en" }));
      expect(await web(looking(found.provider, {}, await guest.id()), "pool hours")).toEqual(off);
      // The administrators' switches, as they are at that moment: turned off after one search, the next one of the same answer isn't made.
      const ctx = looking(found.provider);
      expect((await web(ctx, "pool hours")).ok).toBe(true);
      expect(found.queries()).toEqual(["pool hours"]);
      await settings({ aiWeb: false });
      expect(await web(ctx, "pool prices")).toEqual(off);
      await settings({ aiWeb: true, aiRuns: false });
      expect(await web(ctx, "pool prices")).toEqual(off);
      expect(found.queries()).toEqual(["pool hours"]);
      expect(pool.seen).toEqual(["/hours"]);
    });

    it("is asked before every page: without the person's yes, after their no, for a guest and with a switch turned off, none is read", async () => {
      const pool = await pagesOf();
      await start(pool.origin);
      const question = `What does ${pool.origin}/hours say, and ${pool.origin}/prices?`;
      const asking = (more: Partial<LookContext> = {}, userId = alexId) => {
        const ctx = looking(null, more, userId);
        addressesAsked(ctx.state.web, question);
        return ctx;
      };
      const off = { ok: false, code: "web_off", text: "The web can't be used here.", shown: {}, chars: 27 };
      for (const said of [undefined, { allowed: false }, { allowed: 1 as unknown as boolean }]) expect(await lookUp(asking({ web: said }), { kind: "page", handle: "u1" })).toEqual(off);
      expect(await page(asking({ web: { allowed: true, refused: true } }), "u1")).toEqual({ ok: false, code: "refused", text: "The person doesn't want this looked up on the web.", shown: {}, chars: 50 });
      await settings({ aiRunGuests: true });
      const shared = await alex.createPage(await alex.personalWorkspace(), "Shared");
      const { url } = ok(await alex.post(`/api/pages/${shared}/guests`, { email: "guest@example.com", role: "editor" })).json() as { url: string };
      const guest = new Client(app);
      ok(await guest.post(`/api/invitations/${url.split("/").pop()}/accept`, { name: "Kim", email: "guest@example.com", password: "guest-password", locale: "en" }));
      expect(await page(asking({}, await guest.id()), "u1")).toEqual(off);
      expect(pool.seen).toEqual([]);
      // Turned off by the administrators between two pages of one answer: the second one isn't read.
      const ctx = asking();
      expect((await page(ctx, "u1")).ok).toBe(true);
      await settings({ aiWeb: false });
      expect(await page(ctx, "u2")).toEqual(off);
      await settings({ aiWeb: true, aiRuns: false });
      expect(await page(ctx, "u2")).toEqual(off);
      expect(pool.seen).toEqual(["/hours"]);
      // And the administrators' lists hold for an address of the person's as for any other.
      await settings({ aiRuns: true, aiWebDeny: ["127.0.0.1"] });
      expect(await page(ctx, "u2")).toMatchObject({ ok: false, code: "failed", shown: { pages: [{ url: `${pool.origin}/prices`, error: "host_not_allowed" }] } });
      expect(pool.seen).toEqual(["/hours"]);
    });

    it("is asked again before every search and every page: a yes that was taken back meanwhile counts as a no", async () => {
      const pool = await pagesOf();
      await start(pool.origin);
      const saidNo = { ok: false, code: "refused", text: "The person doesn't want this looked up on the web.", shown: {}, chars: 50 };
      let holds = true;
      const found = service([{ url: `${pool.origin}/hours`, title: "Hours" }, { url: `${pool.origin}/prices`, title: "Prices" }]);
      const web1 = { allowed: true, still: () => holds };
      const ctx = looking(found.provider, { web: web1 });
      addressesAsked(ctx.state.web, `${pool.origin}/lanes`);
      expect((await web(ctx, "pool hours")).ok).toBe(true);
      holds = false;
      pool.seen.length = 0;
      expect(await web(ctx, "pool prices")).toEqual(saidNo);
      expect(await page(ctx, "u1")).toEqual(saidNo);
      expect([found.queries(), pool.seen]).toEqual([["pool hours"], []]);

      // Taken back while a search is under way: none of its results is read, and the one that waits for it isn't sent.
      holds = true;
      const slow = service(() => ((holds = false), [{ url: `${pool.origin}/hours`, title: "Hours" }]));
      const other = looking(slow.provider, { web: web1 });
      expect(await Promise.all([web(other, "first"), web(other, "second")])).toEqual([saidNo, saidNo]);
      expect([slow.queries(), pool.seen]).toEqual([["first"], []]);

      // When it can't be told, nothing is looked up. And what holds is no yes by itself.
      const broken = () => {
        throw new Error("The plugin is restarting");
      };
      expect(await web(looking(found.provider, { web: { allowed: true, still: broken } }), "pool")).toEqual(saidNo);
      expect(await web(looking(found.provider, { web: { allowed: false, still: () => true } }), "pool")).toMatchObject({ ok: false, code: "web_off" });
      expect(found.queries()).toEqual(["pool hours"]);
    });

    it("is asked again once the search has come back: turned off meanwhile, no page is read and nothing is given", async () => {
      const pool = await pagesOf();
      await start(pool.origin);
      const found = service([{ url: `${pool.origin}/hours`, title: "Hours", snippet: "Open from nine." }]);
      const usualSearch = found.provider.search!;
      found.provider.search = async (req) => {
        await settings({ aiWeb: false });
        return usualSearch(req);
      };
      const ctx = looking(found.provider);
      expect(await web(ctx, "pool hours")).toMatchObject({ ok: false, code: "web_off", shown: {} });
      expect(pool.seen).toEqual([]);
      expect([ctx.state.given.outside, ctx.state.web.given, ctx.state.web.handles.size]).toEqual([false, false, 0]);
    });

    it("ends with the answer: stopped while it searches or reads, it gives nothing and notes nothing", async () => {
      const pool = await pagesOf();
      await start(pool.origin);
      const found = service([{ url: `${pool.origin}/slow`, title: "Slow", snippet: "Open from nine." }]);
      // Stopped before, nothing is asked.
      const before = new AbortController();
      before.abort(new Error("stopped"));
      await expect(lookUp(looking(found.provider, { signal: before.signal }), { kind: "web", words: "pool" })).rejects.toThrow("stopped");
      expect(found.asked).toEqual([]);
      // Stopped while a page is read.
      const during = new AbortController();
      const ctx = looking(found.provider, { signal: during.signal });
      const reading = lookUp(ctx, { kind: "web", words: "pool" });
      for (let i = 0; i < 200 && !pool.seen.length; i++) await new Promise((resolve) => setTimeout(resolve, 10));
      expect(pool.seen).toEqual(["/slow"]);
      during.abort(new Error("stopped"));
      await expect(reading).rejects.toThrow();
      expect([ctx.state.given.outside, ctx.state.web.given, ctx.state.sources.list(), ctx.state.web.handles.size]).toEqual([false, false, [], 0]);
      // The search that was sent still counts.
      expect(ctx.state.web.searches).toBe(1);
    });
  });
});
