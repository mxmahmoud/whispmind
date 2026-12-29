import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance, InjectOptions } from "fastify";
import { tIn, zonedMinute, type AiProposalPreview, type AiSpaceTrust, type AiWaitReason, type DatabaseProperty } from "@whispmind/shared";
import type { QuickEvent } from "../src/ai-quick.js";
import { automations, pages, pastPageWriters, pastSpaceWriters, publicLinks, syncLinks } from "../src/db/schema.js";
import { AGENT_HEADER } from "../src/internal.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/**
 * Where a change may be made at once, whatever was read for it: only where nobody but the person who asks can read what it writes, or in a
 * space they trust. All that the model is given here is the person's own words.
 */

let app: FastifyInstance;
/** Who asks, alone in the space "Office", and somebody else with an account. */
let alex: Client;
let sam: Client;
let samId: string;
let office: string;
/** A page of the office with a table and a page in it. */
let board: string;
let jobs: Base;
let paint: string;
let ideas: string;

const ZONE = "Europe/Paris";
const day = (n = 0) => zonedMinute(new Date(Date.now() + n * 86_400_000), ZONE).slice(0, 10);
const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  if (res.statusCode >= 300) throw new Error(`${res.statusCode} ${res.body}`);
  return res;
};
const sql = (text: string) => app.db.$client.exec(text);

type Base = { id: string; ids: Record<string, string>; name: string };
async function database(where: string, title: string, columns: [name: string, type: string, config?: object][] = [], parentId: string | null = null): Promise<Base> {
  const made = ok(await alex.post("/api/databases", { workspaceId: where, parentId, title })).json().database as { id: string; properties: DatabaseProperty[] };
  const first = made.properties.find((p) => p.type === "title")!;
  const ids: Record<string, string> = { title: first.id };
  for (const [name, type, config = {}] of columns) ids[name] = ok(await alex.post(`/api/databases/${made.id}/properties`, { name, type, config })).json().property.id;
  return { id: made.id, ids, name: first.name };
}
const newRow = async (base: Base, cells: Record<string, unknown>): Promise<string> =>
  ok(await alex.post(`/api/databases/${base.id}/rows`, { values: Object.fromEntries(Object.entries(cells).map(([name, value]) => [base.ids[name], value])) })).json().row.id;
const cell = async (base: Base, row: string, name: string) => ((await alex.get(`/api/databases/${base.id}/rows/${row}`)).json().row.values as Record<string, unknown>)[base.ids[name]!];
const spaceOf = async (name: string) => ok(await alex.post("/api/workspaces", { name })).json().workspace.id as string;
const trust = async (space: string, trusted = true) => ok(await alex.put(`/api/ai/spaces/${space}`, { trusted }));
const spaces = async () => (ok(await alex.get("/api/ai/spaces")).json() as { spaces: AiSpaceTrust[] }).spaces;

beforeEach(async () => {
  app = await makeApp();
  alex = await setupAdmin(app);
  sam = await inviteUser(app, alex, { name: "Sam", email: "sam@example.com", password: "sam-password-1", locale: "en" });
  samId = await sam.id();
  ok(await alex.put("/api/admin/settings", { aiRuns: true }));
  ok(await alex.patch("/api/auth/me", { applyAiChanges: true }));
  office = await spaceOf("Office");
  board = await alex.createPage(office, "Board");
  jobs = await database(office, "Jobs", [["When", "date"], ["Note", "text"]], board);
  paint = await newRow(jobs, { title: "Paint", When: { start: day(1) }, Note: "mine" });
  ideas = await alex.createPage(office, "Ideas", board);
});
afterEach(async () => {
  await app.close();
});

type Ref = (title: string) => string;
type Written = { tool: string; arguments: Record<string, unknown> };
/** Asks for a change with a question that names all there is, and has the model make it. */
async function make(told: (ref: Ref) => Written | Written[]): Promise<{ change: AiProposalPreview; changes: AiProposalPreview[]; answer: string }> {
  const turn = await app.aiRuns.quick(await alex.id(), { question: "Change the board, the ideas, the jobs and the paint", tz: ZONE }, "en");
  const text = turn.messages.at(-1)!.content;
  const ref: Ref = (title) => {
    const found = text.split("\n").find((line) => line.split(" | ")[2] === title)?.split(" | ")[0] ?? [...text.matchAll(/ ref="(\w+)"[^>]* title="([^"]*)"/g)].find((m) => m[2] === title)?.[1];
    if (!found) throw new Error(`No ref for ${title} in\n${text}`);
    return found;
  };
  const reader = turn.reader();
  reader.push(`Sure.<${/<(act-[0-9a-f]{12})>/.exec(turn.system)![1]}>${JSON.stringify({ changes: [told(ref)].flat().map((one) => ({ ...one, summary: "A change" })) })}`);
  reader.end();
  const end = await turn.finish();
  // Nothing of anybody else's was read for it (whose words stand in a space of a server isn't known).
  if (!app.db.select().from(syncLinks).all().length) expect(end.kept).toMatchObject({ outside: false, others: [] });
  const event = end.events.find((e): e is Extract<QuickEvent, { type: "changes" }> => e.type === "changes")!;
  return { change: event.changes[0]!, changes: event.changes, answer: event.answer };
}
const stateOf = ({ proposal: p }: AiProposalPreview) => [p.status, p.waits];
const AT_ONCE = ["applied", []];
const waits = (...why: AiWaitReason[]) => ["open", why];

/** The kinds of change. `top`: made at the top of the space, which only its members can read. */
interface Kind {
  what: string;
  top?: true;
  told: (ref: Ref) => Written;
  /** Whether it was made. */
  made: () => Promise<boolean>;
}
const titles = () => app.db.select({ title: pages.title }).from(pages).all().map((p) => p.title);
const KINDS: Kind[] = [
  { what: "a new page at the top of the space", top: true, told: (ref) => ({ tool: "create_page", arguments: { in: ref("Office"), title: "Made" } }), made: async () => titles().includes("Made") },
  { what: "a new page below another", told: (ref) => ({ tool: "create_page", arguments: { in: ref("Ideas"), title: "Made", markdown: "Text" } }), made: async () => titles().includes("Made") },
  {
    what: "a text at the end of a page",
    told: (ref) => ({ tool: "append_to_page", arguments: { page: ref("Ideas"), markdown: "Made" } }),
    made: async () => (await alex.get(`/api/pages/${ideas}/content`)).json().markdown.includes("Made"),
  },
  {
    what: "new rows",
    told: (ref) => ({ tool: "add_database_row", arguments: { database: ref("Jobs"), rows: [{ values: { [jobs.name]: "Made" } }, { values: { [jobs.name]: "Made too" }, markdown: "Text" }] } }),
    made: async () => titles().includes("Made"),
  },
  { what: "a cell", told: (ref) => ({ tool: "update_database_row", arguments: { row: ref("Paint"), values: { Note: "Made" } } }), made: async () => (await cell(jobs, paint, "Note")) === "Made" },
  { what: "a new name of a row", told: (ref) => ({ tool: "update_database_row", arguments: { row: ref("Paint"), values: { [jobs.name]: "Made" } } }), made: async () => titles().includes("Made") },
];

const share = async (page: string, role = "viewer") => ok(await alex.put(`/api/pages/${page}/shares`, { userId: samId, role }));
const group = (rest: string) => sql(`INSERT INTO groups (id, name) VALUES ('g', 'Friends'); INSERT INTO group_members (group_id, user_id) VALUES ('g', '${samId}'); ${rest}`);
const publish = async (page: string, more: object = {}) =>
  void app.db.insert(publicLinks).values({ token: randomUUID(), pageId: page, includeSubpages: true, ...more }).run();
async function guest(page: string) {
  const { url } = ok(await alex.post(`/api/pages/${page}/guests`, { email: "kim@example.com", role: "viewer" })).json() as { url: string };
  ok(await new Client(app).post(`/api/invitations/${url.split("/").pop()}/accept`, { name: "Kim", email: "kim@example.com", password: "guest-password", locale: "en" }));
}

describe("a change made of one's own words", () => {
  /** Who else can read there; `whole`: the whole space, else the board and all below it. */
  const PLACES: { who: string; set: () => unknown; why: AiWaitReason[]; whole?: true }[] = [
    { who: "nobody else", set: () => undefined, why: [] },
    { who: "a member who may only read", set: async () => ok(await alex.put(`/api/workspaces/${office}/members`, { userId: samId, role: "viewer" })), why: ["untrusted"], whole: true },
    { who: "a member who may comment", set: async () => ok(await alex.put(`/api/workspaces/${office}/members`, { userId: samId, role: "commenter" })), why: ["untrusted"], whole: true },
    { who: "somebody the page above is shared with", set: () => share(board), why: ["untrusted"] },
    { who: "a group that is in the space", set: () => group(`INSERT INTO workspace_group_members (workspace_id, group_id, role) VALUES ('${office}', 'g', 'viewer')`), why: ["untrusted"], whole: true },
    { who: "a group the page above is shared with", set: () => group(`INSERT INTO page_group_permissions (page_id, group_id, role) VALUES ('${board}', 'g', 'viewer')`), why: ["untrusted"] },
    { who: "a guest", set: () => guest(board), why: ["shared"] },
    { who: "whoever has a public link", set: () => publish(board), why: ["shared"] },
    { who: "nobody any more by a public link that has ended", set: () => publish(board, { expiresAt: new Date(Date.now() - 1000) }), why: [] },
    {
      who: "a member of a space that is trusted",
      set: async () => {
        ok(await alex.put(`/api/workspaces/${office}/members`, { userId: samId, role: "viewer" }));
        await trust(office);
      },
      why: [],
    },
    { who: "whoever is in the space on the server, for a space kept in step with one", set: () => link(office), why: ["untrusted"], whole: true },
  ];
  for (const { who, set, why, whole } of PLACES) {
    it.each(KINDS)(`${who} can read there: $what`, async ({ told, made, top }) => {
      await set();
      const expected = top && !whole ? [] : why;
      const { change, answer } = await make(told);
      expect(stateOf(change)).toEqual(expected.length ? waits(...expected) : AT_ONCE);
      expect(await made()).toBe(!expected.length);
      if (!expected.length) return;
      // The space is offered where that helps, and stands in the list.
      expect(change.proposal.trust).toEqual(expected.includes("untrusted") ? [{ id: office, name: "Office" }] : []);
      const { revision, proposal } = change;
      if (expected.includes("untrusted")) {
        expect((await spaces()).map((s) => s.id)).toEqual([office]);
        await trust(office);
        const read = ok(await alex.get(`/api/ai/runs/${answer}/changes`)).json().changes[0] as AiProposalPreview;
        expect(read.proposal).toMatchObject({ status: "open", waits: [], trust: [] });
      }
      // A press makes it.
      expect(ok(await alex.post(`/api/ai/runs/${answer}/proposals/${proposal.id}/apply`, { revision })).json().proposal.status).toBe("applied");
      expect(await made()).toBe(true);
    });
  }

  const link = async (space: string) => {
    const tokens = { clientId: "c", accessToken: "-", refreshToken: "-", accessExpiresAt: new Date() };
    app.db.insert(syncLinks).values({ workspaceId: space, serverUrl: "https://notes.example.com", peerId: randomUUID(), userId: await alex.id(), ...tokens }).run();
  };

  it("is made at once in one's own space, whatever others can read in the next one", async () => {
    const trip = await spaceOf("Trip");
    ok(await alex.put(`/api/workspaces/${trip}/members`, { userId: samId, role: "viewer" }));
    expect((await make((ref) => ({ tool: "update_database_row", arguments: { row: ref("Paint"), values: { Note: "Made" } } }))).change.proposal.waits).toEqual([]);
    expect(await spaces()).toEqual([{ id: trip, name: "Trip", people: 0, readers: 1, guests: false, trusted: false }]);
  });

  it("waits each by its own place when an answer has several", async () => {
    await share(ideas);
    const { changes } = await make((ref) => [
      { tool: "append_to_page", arguments: { page: ref("Ideas"), markdown: "Made" } },
      { tool: "update_database_row", arguments: { row: ref("Paint"), values: { Note: "Made" } } },
    ]);
    expect(changes.map(stateOf)).toEqual([waits("untrusted"), AT_ONCE]);
  });
});

describe("what changes in the very moment a change is written", () => {
  /** Lets something happen right before the route that writes is called, however often it was asked before. */
  function before(happens: () => unknown, call = 1) {
    const inject = app.inject.bind(app);
    let seen = 0;
    app.inject = (async (opts: InjectOptions) => {
      if (opts.headers?.[AGENT_HEADER] && opts.method !== "GET" && ++seen === call) await happens();
      return inject(opts);
    }) as typeof app.inject;
  }
  const join = async (role = "viewer") => ok(await alex.put(`/api/workspaces/${office}/members`, { userId: samId, role }));

  const MOMENTS: { what: string; first?: () => unknown; then: () => unknown; why: AiWaitReason[]; whole?: true }[] = [
    { what: "the space is no longer trusted", first: async () => (await join(), await trust(office)), then: () => trust(office, false), why: ["untrusted"], whole: true },
    { what: "somebody comes into the space", then: () => join(), why: ["untrusted"], whole: true },
    { what: "the page above is shared", then: () => share(board), why: ["untrusted"] },
    { what: "the page above is published", then: () => publish(board), why: ["shared"] },
    { what: "the person turns it off", then: async () => ok(await alex.patch("/api/auth/me", { applyAiChanges: false })), why: ["off"], whole: true },
  ];
  for (const { what, first, then, why, whole } of MOMENTS) {
    it.each(KINDS)(`${what}: $what`, async ({ told, made, top }) => {
      await first?.();
      before(then);
      const { change, answer } = await make(told);
      const applied = top && !whole;
      expect(stateOf(change)).toEqual(applied ? AT_ONCE : waits(...why));
      expect(await made()).toBe(!!applied);
      if (applied) return;
      expect(change.proposal.trust.map((s) => s.id)).toEqual(why.includes("untrusted") ? [office] : []);
      // It is there to be pressed, like any other that waits.
      expect(ok(await alex.post(`/api/ai/runs/${answer}/proposals/${change.proposal.id}/apply`, { revision: change.revision })).json().proposal.status).toBe("applied");
      expect(await made()).toBe(true);
    });
  }

  it("between two rows: the first stays, and the change says why the second isn't there", async () => {
    before(() => share(board), 2);
    const { change } = await make(KINDS.find((k) => k.what === "new rows")!.told);
    expect(change.proposal).toMatchObject({ status: "failed", added: 1, waits: [] });
    // In Alex's language, as every refusal of a route.
    expect(change.proposal.error).toContain(tIn("fr", "ai.waits.untrusted"));
    expect(titles().filter((t) => t.startsWith("Made"))).toEqual(["Made"]);
  });

  it("while the page is open in an editor, where nothing of the text is seen", async () => {
    const connection = await app.collab.openDirectConnection(ideas);
    before(() => share(ideas));
    const { change } = await make((ref) => ({ tool: "append_to_page", arguments: { page: ref("Ideas"), markdown: "Made" } }));
    expect(stateOf(change)).toEqual(waits("untrusted"));
    expect((await alex.get(`/api/pages/${ideas}/content`)).json().markdown).not.toContain("Made");
    await connection.disconnect();
  });
});

describe("what a change writes to besides its place", () => {
  /** A table of a space that Sam can read too, with a two-way relation to the jobs. */
  async function linked() {
    const club = await spaceOf("Club");
    const people = await database(club, "People");
    const relation = ok(await alex.post(`/api/databases/${jobs.id}/properties`, { name: "Who", type: "relation", config: { databaseId: people.id }, twoWay: true })).json().property as DatabaseProperty;
    const twin = relation.config.twinPropertyId!;
    expect(twin).toBeTruthy();
    const kim = await newRow(people, { title: "Kim" });
    const isLinked = async () => (((await alex.get(`/api/databases/${people.id}/rows/${kim}`)).json().row.values as Record<string, string[] | null>)[twin] ?? []).length > 0;
    return { club, people, relation: relation.id, kim, isLinked };
  }
  const reads = async (space: string) => ok(await alex.put(`/api/workspaces/${space}/members`, { userId: samId, role: "viewer" }));

  it("rows that move along with a date", async () => {
    // As the app sets it up: a row that blocks another moves its dates along.
    ok(await alex.put(`/api/databases/${jobs.id}/structure`, { dependencies: true }));
    const { properties } = (await alex.get(`/api/databases/${jobs.id}`)).json().database as { properties: DatabaseProperty[] };
    const blocks = properties.find((p) => p.config.role === "blocks")!;
    ok(await alex.patch(`/api/databases/${jobs.id}/properties/${blocks.id}`, { config: { ...blocks.config, shiftDependents: true } }));
    const dry = await newRow(jobs, { title: "Dry", When: { start: day(3) } });
    ok(await alex.patch(`/api/databases/${jobs.id}/rows/${paint}`, { values: { [blocks.id]: [dry] } }));
    const move = () => make((ref) => ({ tool: "update_database_row", arguments: { row: ref("Paint"), values: { When: day(2) } } }));
    // Only the row that follows is shared.
    await share(dry);
    const { change } = await move();
    expect(stateOf(change)).toEqual(waits("untrusted"));
    expect(change.proposal.trust).toEqual([{ id: office, name: "Office" }]);
    expect(await cell(jobs, dry, "When")).toMatchObject({ start: day(3) });
    expect(await cell(jobs, paint, "When")).toMatchObject({ start: day(1) });
    ok(await alex.delete(`/api/pages/${dry}/shares/${samId}`));
    expect(stateOf((await move()).change)).toEqual(AT_ONCE);
    expect(await cell(jobs, dry, "When")).toMatchObject({ start: day(4) });
  });

  it("the other side of a two-way relation, in a row that starts from a template", async () => {
    const { club, relation, kim, isLinked } = await linked();
    const template = ok(await alex.post(`/api/databases/${jobs.id}/templates`)).json().template.id as string;
    ok(await alex.patch(`/api/databases/${jobs.id}/rows/${template}`, { values: { [relation]: [kim] } }));
    sql(`UPDATE pages SET props = '{}' WHERE id = '${kim}'`);
    ok(await alex.put(`/api/databases/${jobs.id}/default-template`, { templateId: template }));
    const add = (title = "Made") => make((ref) => ({ tool: "add_database_row", arguments: { database: ref("Jobs"), rows: [{ values: { [jobs.name]: title } }] } }));
    await reads(club);
    const { change, answer } = await add();
    expect(stateOf(change)).toEqual(waits("untrusted"));
    expect(change.proposal.trust).toEqual([{ id: club, name: "Club" }]);
    // Nothing of it is left: not the row, nor what was copied for it.
    expect(titles().filter((t) => t === "Made")).toEqual([]);
    expect(app.db.select().from(pages).all().filter((p) => p.parentId === jobs.id && !p.template)).toHaveLength(1);
    expect(await isLinked()).toBe(false);
    ok(await alex.post(`/api/ai/runs/${answer}/proposals/${change.proposal.id}/apply`, { revision: change.revision }));
    expect(await isLinked()).toBe(true);
    await trust(club);
    expect(stateOf((await add("Made too")).change)).toEqual(AT_ONCE);
  });

  it("the other side of a two-way relation that a routine fills in", async () => {
    const { club, people, relation, kim, isLinked } = await linked();
    const step = { type: "update_row", values: { [relation]: kim } };
    app.db.insert(automations).values({ id: randomUUID(), databaseId: jobs.id, name: "R", enabled: true, trigger: { type: "property_changed", propertyId: jobs.ids.Note, to: null }, steps: [step], createdBy: await alex.id() }).run();
    const change = async (n: number) => stateOf((await make((ref) => ({ tool: "update_database_row", arguments: { row: ref("Paint"), values: { Note: `Made ${n}` } } }))).change);
    await reads(club);
    expect(await change(1)).toEqual(waits("untrusted"));
    expect(await isLinked()).toBe(false);
    // Only one row of the other table is shared: which one the routine will link isn't known.
    ok(await alex.delete(`/api/workspaces/${club}/members/${samId}`));
    await share(await newRow(people, { title: "Lee" }));
    expect(await change(2)).toEqual(waits("untrusted"));
    sql("DELETE FROM page_permissions");
    expect(await change(3)).toEqual(AT_ONCE);
    await app.automations.idle();
    expect(await isLinked()).toBe(true);
  });
});

it("a space in which others only read stands in the list, with how many they are, until they are gone", async () => {
  expect(await spaces()).toEqual([]);
  await share(ideas);
  const entry = { id: office, name: "Office", people: 0, readers: 1, guests: false, trusted: false };
  expect(await spaces()).toEqual([entry]);
  // Who may write in one page of it isn't counted a second time as a reader.
  await share(board, "editor");
  expect(await spaces()).toEqual([{ ...entry, people: 1, readers: 0 }]);
  sql("DELETE FROM page_permissions");
  app.db.delete(pastPageWriters).run();
  app.db.delete(pastSpaceWriters).run();
  expect(await spaces()).toEqual([]);
});
