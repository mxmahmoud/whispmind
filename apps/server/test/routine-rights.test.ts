import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import type { Automation, AutomationAccess, RoutineDetail, RoutineRights, RoutineSummary } from "@whispmind/shared";
import { automationRuns, automations, users } from "../src/db/schema.js";
import { reducedView } from "../src/routine-list.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/** A client that sends an API token, as scripts do. */
class Script extends Client {
  constructor(
    app: FastifyInstance,
    private token: string,
  ) {
    super(app);
  }
  override request(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
    return super.request(method, url, body, { ...headers, authorization: `Bearer ${this.token}` });
  }
}

const PEOPLE = ["owner", "editor", "viewer", "full", "administrator", "stranger", "guestEditor", "guest", "token", "readToken"] as const;
type Person = (typeof PEOPLE)[number];
type Kind = "personal" | "ownerOnly" | "editors" | "legacy";
const ACCESS: Record<Kind, AutomationAccess | null> = {
  personal: null,
  ownerOnly: { edit: "owner", ask: false },
  editors: { edit: "editors", ask: false },
  legacy: null,
};

let app: FastifyInstance;
let db: string;
let title: string;
const who = {} as Record<Person, Client>;
const ids = {} as Record<Exclude<Person, "token" | "readToken">, string>;

// One server for all of it: who may do what is only read here, and each test makes its own routine.
beforeAll(async () => {
  app = await makeApp();
  who.administrator = await setupAdmin(app);
  const member = (name: string) => inviteUser(app, who.administrator, { name, email: `${name.toLowerCase()}@example.com`, password: "a-long-password", locale: "en" });
  who.full = await member("Finn");
  who.owner = await member("Alex");
  who.editor = await member("Lea");
  who.viewer = await member("Vera");
  who.stranger = await member("Sam");
  // The administrator is in none of the space, nor of its pages.
  const team = (await who.full.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
  for (const [person, role] of [["owner", "editor"], ["viewer", "viewer"]] as const)
    expect((await who.full.put(`/api/workspaces/${team}/members`, { userId: await who[person].id(), role })).statusCode).toBe(200);
  const made = (await who.full.post("/api/databases", { workspaceId: team, parentId: null, title: "Appointments" })).json().database;
  db = made.id;
  title = (made.properties as { id: string; type: string }[]).find((p) => p.type === "title")!.id;
  // Those who edit a whole space have full access to its pages: this one is given the database to edit, and no more.
  expect((await who.full.put(`/api/pages/${db}/shares`, { userId: await who.editor.id(), role: "editor" })).statusCode).toBe(200);
  const elsewhere = await who.full.createPage(team, "Ideas");
  const invited = async (name: string, page: string, role: string) => {
    const email = `${name.toLowerCase()}@example.org`;
    const res = await who.full.post(`/api/pages/${page}/guests`, { email, role });
    if (res.statusCode !== 200) throw new Error(res.body);
    const client = new Client(app);
    const accepted = await client.post(`/api/invitations/${res.json().url.split("/invite/")[1]}/accept`, { name, email, password: "a-long-password", locale: "en" });
    if (accepted.statusCode !== 200) throw new Error(accepted.body);
    return client;
  };
  who.guestEditor = await invited("Gina", db, "editor");
  who.guest = await invited("Ines", elsewhere, "editor");
  for (const [person, readOnly] of [["token", false], ["readToken", true]] as const) {
    const res = await who.owner.post("/api/tokens", { name: person, workspaceIds: [team], readOnly, expiresInDays: null });
    who[person] = new Script(app, res.json().token);
  }
  for (const person of PEOPLE) if (person !== "token" && person !== "readToken") ids[person] = await who[person].id();
});
afterAll(() => app.close());

const schedule = { type: "schedule", frequency: "daily", interval: 1, weekdays: [], monthDay: 1, time: "08:00", timeZone: "UTC", startDate: "2027-01-04", endDate: null };
const steps = () => [{ type: "add_row", databaseId: db, values: { [title]: "What it adds" } }];
/** A routine of Alex's, on, as it is stored. */
function routine(kind: Kind, values: Partial<typeof automations.$inferInsert> = {}): string {
  const id = randomUUID();
  app.db
    .insert(automations)
    .values({ id, databaseId: kind === "personal" ? null : db, name: "Morning", trigger: schedule, steps: steps(), access: ACCESS[kind], createdBy: ids.owner, ...values })
    .run();
  return id;
}
beforeEach(() => {
  app.db.delete(automations).run();
});

/** What each request answers, and what a read shows. */
type Answers = { read: number | "whole" | "reduced"; change: number; off: number; on: number; run: number; remove: number };
const all = (status: number): Answers => ({ read: status, change: status, off: status, on: status, run: status, remove: status });
const mine: Answers = { ...all(200), read: "whole" };
/** An editor who is not the owner, where they may change it and where they may not. */
const other: Answers = { read: "whole", change: 200, off: 200, on: 409, run: 403, remove: 200 };
const locked: Answers = { read: "reduced", change: 404, off: 200, on: 409, run: 403, remove: 404 };
const reads: Answers = { ...all(404), read: "reduced" };
/** A token reaches the list of a database, changing, pausing and deleting: neither this route's reading nor running by hand. */
const byToken: Answers = { ...all(200), read: 403, run: 403 };

const shared = (open: boolean): Record<Person, Answers> => ({
  owner: mine,
  editor: open ? other : locked,
  viewer: reads,
  full: open ? other : { ...locked, remove: 200 },
  administrator: all(404),
  stranger: all(404),
  guestEditor: open ? other : locked,
  guest: all(404),
  token: byToken,
  readToken: all(403),
});
const nobodyElse = Object.fromEntries(PEOPLE.map((person) => [person, all(404)])) as Record<Person, Answers>;
const TABLE: Record<Kind, Record<Person, Answers>> = {
  // No space holds it, so no token reaches it, its owner's included.
  personal: { ...nobodyElse, owner: mine, token: { ...all(404), read: 403, run: 403 }, readToken: all(403) },
  ownerOnly: shared(false),
  editors: shared(true),
  legacy: shared(true),
};

const change = () => ({ name: "Evening", enabled: true, trigger: schedule, steps: steps() });
const requests: Record<Exclude<keyof Answers, "read">, (c: Client, id: string) => ReturnType<Client["post"]>> = {
  change: (c, id) => c.put(`/api/automations/${id}`, change()),
  off: (c, id) => c.post(`/api/automations/${id}/enabled`, { enabled: false }),
  on: (c, id) => c.post(`/api/automations/${id}/enabled`, { enabled: true }),
  run: (c, id) => c.post(`/api/automations/${id}/run`, {}),
  remove: (c, id) => c.delete(`/api/automations/${id}`),
};

describe("who may do what with a routine", () => {
  for (const kind of Object.keys(TABLE) as Kind[]) {
    it(`${kind}: every person, every route`, async () => {
      for (const person of PEOPLE) {
        const client = who[person];
        const expected = TABLE[kind][person];
        const got: Record<string, unknown> = {};

        const id = routine(kind);
        const read = await client.get(`/api/automations/${id}`);
        if (read.statusCode === 200) {
          const { automation, can, reduced, refs } = read.json() as RoutineDetail;
          got.read = reduced ? "reduced" : "whole";
          expect(read.body.includes("What it adds"), `${person} reads the steps`).toBe(!reduced);
          expect(automation.steps, person).toEqual(reduced ? [{ type: "add_row" }] : [{ ...steps()[0], open: false }]);
          expect(Object.keys(refs.pages), person).toEqual([db]);
          // What the answer says they can do is what the routes let them do.
          expect(can, person).toEqual({
            edit: expected.change === 200,
            pause: expected.off === 200,
            turnOn: expected.on === 200,
            run: expected.run === 200,
            delete: expected.remove === 200,
          } satisfies RoutineRights);
        } else got.read = read.statusCode;

        for (const [name, ask] of Object.entries(requests)) {
          const target = routine(kind, { enabled: name !== "on" });
          const res = await ask(client, target);
          got[name] = res.statusCode;
          // Runs by hand are limited to six a minute for each person: asked for once more in one of the four tests only.
          if (res.statusCode === 404 && (name !== "run" || kind === "personal")) {
            // Nothing tells one they may not see from one that doesn't exist.
            const none = await ask(client, randomUUID());
            expect([none.statusCode, none.body], `${person} ${name}`).toEqual([404, res.body]);
          }
          const left = app.db.select().from(automations).where(eq(automations.id, target)).get();
          if (res.statusCode !== 200) expect(left, `${person} ${name}`).toMatchObject({ name: "Morning", enabled: name !== "on", createdBy: ids.owner });
          else if (name === "off" && expected.read === "reduced") expect(res.body, person).not.toContain("What it adds");
        }
        expect(got, `${person}, ${kind}`).toEqual(expected);
      }
      await app.automations.idle();
    });
  }

  it("lists a database's routines whole to those who may change them, reduced to the others, and to nobody else", async () => {
    const locks = routine("ownerOnly");
    const opens = routine("legacy");
    const personal = routine("personal");
    const shown = (list: Automation[]) => Object.fromEntries(list.map((a) => [a.id, "databaseId" in (a.steps[0] ?? {}) ? "whole" : "reduced"]));
    for (const [person, expected] of [
      ["owner", ["whole", "whole"]],
      ["token", ["whole", "whole"]],
      ["editor", ["reduced", "whole"]],
      ["full", ["reduced", "whole"]],
      ["guestEditor", ["reduced", "whole"]],
      ["viewer", ["reduced", "reduced"]],
      ["readToken", ["reduced", "reduced"]],
    ] as const) {
      const res = await who[person].get(`/api/databases/${db}/automations`);
      expect(res.statusCode, person).toBe(200);
      expect(shown(res.json().automations), person).toEqual({ [locks]: expected[0], [opens]: expected[1] });
    }
    for (const person of ["administrator", "stranger", "guest"] as const) {
      expect((await who[person].get(`/api/databases/${db}/automations`)).statusCode, person).toBe(404);
      const list = await who[person].get(`/api/automations?database=${db}`);
      expect([list.statusCode, list.body], person).toEqual([404, (await who[person].get(`/api/automations?database=${randomUUID()}`)).body]);
    }

    const lines = async (person: Person, query: string) => (await who[person].get(`/api/automations${query}`)).json().routines as RoutineSummary[];
    expect((await lines("owner", "")).map((r) => [r.id, r.mine, r.reduced]).sort()).toEqual([[locks, true, false], [opens, true, false], [personal, true, false]].sort());
    expect(await lines("editor", "")).toEqual([]);
    expect(await lines("administrator", "")).toEqual([]);
    for (const person of ["editor", "viewer", "guestEditor"] as const) {
      const list = await lines(person, `?database=${db}`);
      expect(list.map((r) => r.id).sort(), person).toEqual([locks, opens].sort());
      const lock = list.find((r) => r.id === locks)!;
      expect(lock, person).toMatchObject({ mine: false, reduced: true, trigger: { type: "schedule" }, can: { edit: false, turnOn: false, run: false } });
      expect(lock.trigger, person).toEqual({ type: "schedule" });
    }
    // A guest knows the people of the pages shared with them, not everyone of the space.
    expect((await lines("editor", `?database=${db}`))[0]!.ownerName).toBe("Alex");
    expect((await lines("guestEditor", `?database=${db}`)).map((r) => r.ownerName)).toEqual([null, null]);
    expect((await who.guestEditor.get(`/api/automations/${locks}`)).json()).toMatchObject({ automation: { createdBy: "", createdByName: "" }, refs: { people: {} } });
    expect((await who.editor.get(`/api/automations/${locks}`)).json()).toMatchObject({ automation: { createdBy: ids.owner, createdByName: "Alex" }, refs: { people: { [ids.owner]: { name: "Alex" } } } });
  });

  it("lets an owner who can't edit the database any more stop and delete what runs in their name, and nothing else", async () => {
    const id = routine("legacy", { createdBy: ids.viewer });
    expect((await who.viewer.get(`/api/automations/${id}`)).json()).toMatchObject({ reduced: true, can: { edit: false, pause: true, turnOn: false, run: false, delete: true } });
    expect((await who.viewer.put(`/api/automations/${id}`, change())).statusCode).toBe(404);
    expect((await who.viewer.post(`/api/automations/${id}/run`, {})).statusCode).toBe(404);
    const off = await who.viewer.post(`/api/automations/${id}/enabled`, { enabled: false });
    expect(off.statusCode).toBe(200);
    expect(off.json().automation).toMatchObject({ enabled: false, steps: [{ type: "add_row" }] });
    expect((await who.viewer.post(`/api/automations/${id}/enabled`, { enabled: true })).statusCode).toBe(404);
    expect((await who.viewer.delete(`/api/automations/${id}`)).statusCode).toBe(200);
  });

  it("leaves a member who became a guest their personal routines only to stop and delete", async () => {
    const id = routine("personal", { createdBy: ids.stranger });
    app.db.update(users).set({ role: "guest" }).where(eq(users.id, ids.stranger)).run();
    try {
      const code = async (res: ReturnType<Client["post"]>) => [(await res).statusCode, (await res).json().error];
      expect(await code(who.stranger.put(`/api/automations/${id}`, change()))).toEqual([403, "guest_forbidden"]);
      expect(await code(who.stranger.post(`/api/automations/${id}/run`, {}))).toEqual([403, "guest_forbidden"]);
      expect(await code(who.stranger.post(`/api/automations/${id}/enabled`, { enabled: false }))).toEqual([200, undefined]);
      expect(await code(who.stranger.post(`/api/automations/${id}/enabled`, { enabled: true }))).toEqual([403, "guest_forbidden"]);
      expect(await code(who.stranger.delete(`/api/automations/${id}`))).toEqual([200, undefined]);
    } finally {
      app.db.update(users).set({ role: "member" }).where(eq(users.id, ids.stranger)).run();
    }
  });
});

describe("the reduced view", () => {
  const SECRET = "Not for readers";

  it("holds nothing of what a routine reads, writes, says and calls, in any answer", async () => {
    const id = routine("ownerOnly", {
      trigger: { type: "property_changed", propertyId: title, to: SECRET, from: ["person"] },
      conditions: [
        { type: "weather", place: { name: SECRET, latitude: 45.76, longitude: 4.84 }, day: 1, is: "max_above", value: 31.625 },
        { type: "row", filter: { mode: "and", children: [{ propertyId: title, operator: "is", value: SECRET }] } },
      ],
      timeZone: "Europe/Lisbon",
      steps: [
        {
          type: "ai",
          instructions: SECRET,
          sources: {
            row: true,
            rowUrl: "url-column",
            viewId: "a-view",
            workspace: true,
            web: true,
            domains: ["secret.example"],
            pages: [{ id: "a-page", subpages: true }],
            databases: [{ id: "a-database", viewId: null }],
            addresses: ["https://always-read.example/prices"],
          },
          depth: "checked",
          output: { kind: "rows", databaseId: "target", max: 3, values: { [title]: SECRET } },
        },
        { type: "notify", to: [{ kind: "users", userIds: [ids.viewer] }], title: SECRET, body: SECRET },
        { type: "webhook", url: "https://secret.example/path", body: SECRET },
        { type: "add_row", databaseId: "target", values: { [title]: SECRET }, content: SECRET },
        { type: "create_page", parentId: "a-parent", templateId: "a-template", title: SECRET, content: SECRET },
        { type: "append_page", pageId: "a-page", content: SECRET },
        { type: "update_row", values: { [title]: SECRET } },
        { type: "open", url: "https://secret.example/open" },
      ],
    });
    const row = (await who.full.post(`/api/databases/${db}/rows`, { title: SECRET, values: {} })).json().row.id as string;
    app.db
      .insert(automationRuns)
      .values([
        { id: "failed", automationId: id, rowId: row, status: "error", error: SECRET, durationMs: 12, createdAt: new Date(1_000) },
        { id: "noted", automationId: id, rowId: row, status: "ok", error: SECRET, outcome: { rows: 2, said: SECRET } as never, createdAt: new Date(2_000) },
        { id: "held", automationId: id, rowId: row, status: "held", held: { ai: SECRET, at: "2027-01-04" }, createdAt: new Date(3_000) },
      ])
      .run();
    const places = ["secret.example", "always-read.example", "url-column", "a-view", "a-page", "a-database", "a-parent", "a-template", "target"];
    const hidden = [SECRET, ...places, "45.76", "max_above", "31.625", "Lisbon", "checked", title, ids.viewer, row];
    const answers = [
      await who.viewer.get(`/api/automations/${id}?runs=20`),
      await who.viewer.get(`/api/databases/${db}/automations?runs=20`),
      await who.viewer.get(`/api/automations?database=${db}`),
      await who.readToken.get(`/api/databases/${db}/automations?runs=20`),
      await who.editor.post(`/api/automations/${id}/enabled`, { enabled: false }),
    ];
    for (const [i, res] of answers.entries()) {
      expect(res.statusCode, `answer ${i}`).toBe(200);
      for (const text of hidden) expect(res.body, `answer ${i}`).not.toContain(text);
    }
    expect(answers[0]!.json()).toMatchObject({ reduced: true, nextRunAt: null });
    expect(answers[0]!.json().automation).toEqual({
      id,
      databaseId: db,
      name: "Morning",
      enabled: true,
      pausedReason: null,
      trigger: { type: "property_changed" },
      conditions: [{ type: "weather" }, { type: "row" }],
      timeZone: null,
      steps: ["ai", "notify", "webhook", "add_row", "create_page", "append_page", "update_row", "open"].map((type) => ({ type })),
      access: { edit: "owner", ask: false },
      createdBy: ids.owner,
      createdByName: "Alex",
      runs: [
        { id: "held", at: new Date(3_000).toISOString(), status: "held", reason: null, durationMs: null, outcome: null },
        { id: "noted", at: new Date(2_000).toISOString(), status: "ok", reason: null, durationMs: null, outcome: { rows: 2 } },
        { id: "failed", at: new Date(1_000).toISOString(), status: "error", reason: null, durationMs: 12, outcome: null },
      ].map((run) => ({ aiRunId: null, rowId: null, rowTitle: "", error: null, note: null, ...run })),
    });
    // The database itself may be named, as they can open it.
    expect(Object.keys(answers[0]!.json().refs.pages)).toEqual([db]);
    expect(answers[0]!.json().refs.views).toEqual({});
    // Its owner is shown all of it.
    expect((await who.owner.get(`/api/automations/${id}?runs=20`)).json().automation).toMatchObject({ timeZone: "Europe/Lisbon", runs: [{}, { note: SECRET }, { error: SECRET, rowTitle: SECRET }] });
  });

  it("hides a field that nobody listed, wherever a later version adds one", () => {
    const later = { added: SECRET };
    const whole = {
      ...later,
      id: "r",
      databaseId: "d",
      name: "Morning",
      enabled: true,
      pausedReason: null,
      trigger: { ...schedule, ...later },
      conditions: [{ type: "weather", ...later }],
      timeZone: null,
      steps: [{ type: "notify", to: [], title: "", ...later }, { type: "unreadable", ...later }],
      access: { edit: "owner", ask: true, ...later },
      createdBy: "o",
      createdByName: SECRET,
      runs: [{ id: "x", aiRunId: "ai", at: "2027-01-04", rowId: "row", rowTitle: SECRET, error: SECRET, note: SECRET, status: "held", reason: null, durationMs: 1, outcome: { rows: 1, ...later, hold: { proposed: 2, until: "2027-01-18", why: "ask", state: "open", ...later } }, ...later }],
    } as unknown as Automation;
    const seen = reducedView(whole, null);
    expect(JSON.stringify(seen)).not.toContain(SECRET);
    expect(seen).toMatchObject({
      trigger: { type: "schedule" },
      steps: [{ type: "notify" }, { type: "unreadable" }],
      createdBy: "",
      runs: [{ status: "held", outcome: { rows: 1, hold: { proposed: 2, until: "2027-01-18", why: "ask", state: "open" } } }],
    });
  });
});
