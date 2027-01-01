import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq, sql } from "drizzle-orm";
import { CUSTOM_REMINDERS_MAX, tIn, type AiCellEffect, type AiChangeLeft, type AiProposalPreview, type AiRunProposalView, type AuditEvent, type DatabaseProperty, type PageVersion } from "@whispmind/shared";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { applyChange, currentChange, failInterrupted, proposalCheck, proposalTools } from "../src/ai-proposals.js";
import type { AiCompleteRequest, AiProvider } from "../src/ai-types.js";
import { readContent } from "../src/collab.js";
import { noteOutside } from "../src/ai-outside.js";
import { aiRunProposals, aiRuns, automations, outsidePages, pages, users } from "../src/db/schema.js";
import { ACT_AS_HEADER, INTERNAL_HEADER, INTERNAL_SECRET } from "../src/internal.js";

let app: FastifyInstance;
let boris: Client;
let borisId: string;
let alice: Client;
let aliceId: string;
/** Boris's own space, and a team space of his. */
let space: string;
let team: string;

const fr = (key: Parameters<typeof tIn>[1], params?: Record<string, string | number>) => tIn("fr", key, params);
const ASSISTANT = fr("ai.assistant");
const SOURCE = "https://garden.example/dates";

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  borisId = await boris.id();
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  aliceId = await alice.id();
  space = await boris.personalWorkspace();
  team = (await boris.post("/api/workspaces", { name: "Garden team" })).json().workspace.id;
  await settings({ aiRuns: true });
});
afterEach(async () => {
  await app.close();
});

async function settings(changes: Record<string, unknown>) {
  const res = await boris.put("/api/admin/settings", changes);
  if (res.statusCode !== 200) throw new Error(res.body);
}

type Suggested = { id: string; runId: string; url: string };
/** The same with several suggestions, in this order; gives the run and their ids. `result`: what else its result says, as that of a quick answer does. */
function suggestAll(changes: [tool: string, args: Record<string, unknown>][], result: (ids: string[]) => object = () => ({}), userId = borisId): { runId: string; ids: string[] } {
  const runId = randomUUID();
  const ids = changes.map(() => randomUUID());
  app.db.insert(aiRuns).values({ id: runId, userId, origin: "chat", originId: `chat-${runId}`, recipe: "quick", input: {}, status: "done", result: { sources: [], notices: [], web: false, outside: false, others: [], ...result(ids) } }).run();
  app.db.insert(aiRunProposals).values(changes.map(([tool, args], seq) => ({ id: ids[seq]!, runId, seq, tool, targetId: (args.rowId ?? args.pageId ?? args.databaseId ?? args.parentId ?? args.spaceId) as string, arguments: args, summary: "" }))).run();
  return { runId, ids };
}
/** A finished run of this person with one suggestion, as the engine stores them; gives its address. */
function suggest(tool: string, args: Record<string, unknown>, more: { userId?: string; status?: "done" | "running"; result?: object | null } = {}): Suggested {
  const runId = randomUUID();
  const id = randomUUID();
  const result = { text: "Done.", sources: [{ n: 1, type: "web", url: SOURCE, title: "Dates", cited: true }], notices: [], web: true, proposals: 1 };
  app.db
    .insert(aiRuns)
    .values({ id: runId, userId: more.userId ?? borisId, origin: "chat", originId: `chat-${runId}`, recipe: "answer", input: {}, status: more.status ?? "done", result: more.result ?? result })
    .run();
  app.db.insert(aiRunProposals).values({ id, runId, seq: 0, tool, arguments: args, summary: "A change" }).run();
  return { id, runId, url: `/api/ai/runs/${runId}/proposals/${id}` };
}

const stored = (s: Suggested) => app.db.select().from(aiRunProposals).where(eq(aiRunProposals.id, s.id)).get()!;
const preview = async (s: Suggested, client = boris): Promise<AiProposalPreview> => {
  const res = await client.get(`${s.url}/preview`);
  if (res.statusCode !== 200) throw new Error(res.body);
  expect(res.headers["cache-control"]).toBe("private, no-store");
  return res.json();
};
const apply = (s: Suggested, body: object = {}, client = boris) => client.post(`${s.url}/apply`, body);
/** Applies what the preview shows; gives the suggestion as it is then. */
const applied = async (s: Suggested, client = boris): Promise<AiRunProposalView> => {
  const res = await apply(s, { revision: (await preview(s, client)).revision }, client);
  if (res.statusCode !== 200) throw new Error(res.body);
  return res.json().proposal;
};
const code = (res: { statusCode: number; json(): { error?: string } }) => [res.statusCode, res.json().error];
const contentOf = async (pageId: string, client = boris) => (await client.get(`/api/pages/${pageId}/content`)).json() as { title: string; markdown: string };
const activity = async (client = boris) =>
  ((await client.get("/api/tokens/activity")).json().activity as { agent: string; action: string; pageId: string | null }[]).map(({ agent, action, pageId }) => ({ agent, action, pageId }));
const versions = async (pageId: string) => (await boris.get(`/api/pages/${pageId}/history`)).json().versions as PageVersion[];
const pageCount = () => app.db.select({ id: pages.id }).from(pages).all().length;

const OPTIONS = {
  options: [
    { id: "todo", name: "To do" },
    { id: "done", name: "Done" },
  ],
};
/** A database of the team's space, with the ids of its columns by name. */
async function database(title: string, columns: [name: string, type: string, config?: object][] = []) {
  const made = (await boris.post("/api/databases", { workspaceId: team, parentId: null, title })).json().database as { id: string; properties: DatabaseProperty[] };
  const ids: Record<string, string> = { title: made.properties.find((p) => p.type === "title")!.id };
  for (const [name, type, config = {}] of columns) {
    const res = await boris.post(`/api/databases/${made.id}/properties`, { name, type, config });
    if (res.statusCode !== 200) throw new Error(res.body);
    ids[name] = res.json().property.id;
  }
  return { id: made.id, ids };
}
const newRow = async (databaseId: string, values: Record<string, unknown>) => (await boris.post(`/api/databases/${databaseId}/rows`, { values })).json().row.id as string;
const rowsOf = async (databaseId: string) => (await boris.get(`/api/databases/${databaseId}`)).json().database.rows as { id: string; title: string; values: Record<string, unknown> }[];
const share = async (pageId: string, role: "viewer" | "editor", userId = aliceId) => {
  const res = await boris.put(`/api/pages/${pageId}/shares`, { userId, role });
  if (res.statusCode >= 300) throw new Error(res.body);
};

describe("the tools of suggested changes", () => {
  it("are those of the closed list, whatever the server offers besides", () => {
    expect([...proposalTools(app, borisId).keys()].sort()).toEqual(["add_database_row", "add_reminder", "append_to_page", "create_page", "trash_row", "update_database_row", "use_template"]);
  });

  it("check a suggestion when it is made, without a request", async () => {
    const check = proposalCheck();
    const kept = [
      ["create_page", { spaceId: space, parentId: "p", title: "Beds", icon: "🌱", markdown: "# Beds" }],
      ["append_to_page", { pageId: "p", markdown: "More" }],
      ["add_database_row", { databaseId: "d", rows: [{ values: { a: 1 }, markdown: "x" }, { values: { a: null } }] }],
      ["update_database_row", { databaseId: "d", rowId: "r", values: { a: null } }],
      ["use_template", { templateId: "builtin:hub", spaceId: space }],
      ["trash_row", { pageId: "p" }],
      ["add_reminder", { text: "Water the beds", date: "2027-01-08T08:00", zone: "Europe/Paris" }],
      ["add_reminder", { text: "Water the beds", date: "2027-01-08", zone: "UTC" }],
    ] as const;
    for (const [tool, args] of kept) expect(await check(borisId, { tool, arguments: args })).toEqual({ tool, arguments: args });
    const refused: [string, Record<string, unknown>][] = [
      ["trash_page", { pageId: "p" }],
      ["replace_page_content", { pageId: "p", markdown: "x" }],
      ["constructor", {}],
      ["create_page", { spaceId: space }],
      ["create_page", { spaceId: space, title: "Beds", public: true }],
      ["create_page", { spaceId: space, title: "x".repeat(501) }],
      ["append_to_page", { pageId: "p", markdown: 3 }],
      // The editor's JSON would pass by the cleaner of texts.
      ["append_to_page", { pageId: "p", content: { type: "doc", content: [] } }],
      ["create_page", { spaceId: space, title: "Beds", content: { type: "doc", content: [] } }],
      ["add_database_row", { databaseId: "d", rows: [{ values: { a: 1 }, content: { type: "doc", content: [] } }] }],
      ["add_database_row", { databaseId: "d", rows: [] }],
      ["add_database_row", { databaseId: "d", rows: Array.from({ length: 21 }, () => ({ values: { a: 1 } })) }],
      ["add_database_row", { databaseId: "d", values: { a: 1 } }],
      ["update_database_row", { databaseId: "d", rowId: "r", values: {} }],
      ["use_template", { templateId: "builtin:nothing", spaceId: space }],
      ["use_template", { templateId: randomUUID(), spaceId: space }],
      ["use_template", { templateId: "builtin:hub", pageId: "p" }],
      // Only for its owner, at a time of the calendar that can't be read in two ways, and about nothing but its own note.
      ["add_reminder", { text: "Water the beds", date: "2027-01-08T08:00", zone: "Europe/Paris", userId: aliceId }],
      ["add_reminder", { text: "Water the beds", date: "2027-01-08T08:00", zone: "Europe/Paris", pageId: "p" }],
      ["add_reminder", { text: "Water the beds", date: "2027-02-30", zone: "Europe/Paris" }],
      ["add_reminder", { text: "Water the beds", date: "2027-01-08T08:00Z", zone: "Europe/Paris" }],
      ["add_reminder", { text: "Water the beds", date: "2027-01-08T08:00", zone: "Mars/Base" }],
      ["add_reminder", { text: "", date: "2027-01-08T08:00", zone: "Europe/Paris" }],
      ["add_reminder", { text: "x".repeat(301), date: "2027-01-08T08:00", zone: "Europe/Paris" }],
    ];
    const before = pageCount();
    for (const [tool, args] of refused) expect([tool, args, await check(borisId, { tool, arguments: args })]).toEqual([tool, args, null]);
    expect(pageCount()).toBe(before);
  });

  it("are the only ones a stored suggestion can use, also when something else got into the database", async () => {
    const page = await boris.createPage(team, "Garden");
    const template = await boris.createPage(team, "A template of the team");
    app.db.update(pages).set({ template: true }).where(eq(pages.id, template)).run();
    const others: [string, Record<string, unknown>][] = [
      ["trash_page", { pageId: page }],
      ["replace_page_content", { pageId: page, markdown: "Gone" }],
      ["create_database_automation", { databaseId: page, trigger: { type: "row_added" }, steps: [] }],
      ["use_template", { templateId: template, spaceId: team }],
      ["use_template", { templateId: "builtin:project", pageId: page }],
      ["append_to_page", { pageId: page, markdown: "x", beforeBlankLine: true }],
    ];
    const before = pageCount();
    for (const [tool, args] of others) {
      const s = suggest(tool, args);
      expect(await preview(s)).toMatchObject({ place: null, changes: [], overwrites: 0, problem: fr("error.aiProposalOutdated") });
      expect(await applied(s)).toMatchObject({ status: "failed", appliedRef: null, error: fr("error.aiProposalOutdated") });
    }
    expect(pageCount()).toBe(before);
    expect((await boris.get(`/api/pages/${page}`)).statusCode).toBe(200);
    expect(await activity()).toEqual([]);
  });
});

describe("a suggested page or text", () => {
  // As if it had been stored before a rule of the cleaning existed: it is cleaned again when shown and when applied.
  const HOSTILE = `Plant in [March](${SOURCE}).\n\n![x](https://evil.example/?q=secret) [here](https://evil.example/)`;

  it("is shown, cleaned again, before it is made", async () => {
    const garden = await boris.createPage(team, "Garden");
    const s = suggest("create_page", { spaceId: team, parentId: garden, title: "Beds ![x](https://evil.example/)", icon: "🌱", markdown: HOSTILE });
    const shown = await preview(s);
    expect(shown).toMatchObject({ place: { kind: "page", id: garden, title: "Garden" }, overwrites: 0, web: true, problem: null, proposal: { id: s.id, status: "open", summary: "A change" } });
    expect(shown.changes).toHaveLength(1);
    const change = shown.changes[0] as { kind: "page"; title: string; icon: string; markdown: string };
    expect(change).toMatchObject({ kind: "page", title: "Beds x", icon: "🌱" });
    expect(change.markdown).toContain(`[March](${SOURCE})`);
    expect(change.markdown).not.toContain("evil.example");

    const done = await applied(s);
    expect(done).toMatchObject({ status: "applied", error: null });
    expect(done.decidedAt).not.toBeNull();
    const page = await contentOf(done.appliedRef!);
    expect(page.title).toBe("Beds x");
    expect(page.markdown).toContain(SOURCE);
    expect(JSON.stringify(readContent(app.collab, app.db, done.appliedRef!))).not.toContain("evil.example");
    expect((await boris.get(`/api/pages/${done.appliedRef}`)).json().page).toMatchObject({ parentId: garden, icon: "🌱", workspaceId: team });
  });

  it("is logged as the assistant's, for the person who applied it", async () => {
    const garden = await boris.createPage(team, "Garden");
    await boris.post(`/api/pages/${garden}/content`, { markdown: "First line\n\nSecond line" });
    const page = await applied(suggest("create_page", { spaceId: team, title: "Beds", markdown: "# Beds" }));
    const s = suggest("append_to_page", { pageId: garden, markdown: "A third line" });
    expect(await preview(s)).toMatchObject({ place: { kind: "page", id: garden }, changes: [{ kind: "append", end: "First line\nSecond line", markdown: "A third line" }] });
    expect(await applied(s)).toMatchObject({ status: "applied", appliedRef: garden });
    expect((await contentOf(garden)).markdown).toMatch(/Second line\n+A third line/);

    // Their list of what apps and agents changed, the history of the page, and the activity log of administrators.
    expect(await activity()).toEqual([
      { agent: ASSISTANT, action: "content.append", pageId: garden },
      { agent: ASSISTANT, action: "page.create", pageId: page.appliedRef },
    ]);
    expect((await versions(garden))[0]).toMatchObject({ agent: ASSISTANT, authors: [{ id: borisId }] });
    const events = (await boris.get("/api/admin/audit?category=ai")).json().events as AuditEvent[];
    expect(events.map((e) => [e.action, e.actor?.id, e.target, e.details])).toEqual([
      ["ai.proposal_applied", borisId, { type: "ai_run", id: s.runId, label: null }, { tool: "append_to_page" }],
      ["ai.proposal_applied", borisId, expect.objectContaining({ type: "ai_run" }), { tool: "create_page" }],
    ]);
    // What they do themselves afterwards isn't the assistant's.
    await boris.post(`/api/pages/${garden}/content`, { markdown: "By hand" });
    expect(await activity()).toHaveLength(2);
    // A request from outside can't pass for it.
    const own = await boris.post("/api/pages", { workspaceId: team, title: "Mine" }, { "x-whispmind-agent": "assistant", [INTERNAL_HEADER]: "guess" });
    expect(own.statusCode).toBe(200);
    expect(await activity()).toHaveLength(2);
  });

  it("tells the space it goes to, and isn't made where its owner may no longer add pages", async () => {
    await boris.put(`/api/workspaces/${team}/members`, { userId: aliceId, role: "editor" });
    const s = suggest("create_page", { spaceId: team, title: "Beds" }, { userId: aliceId });
    expect(await preview(s, alice)).toMatchObject({ place: { kind: "space", id: team, title: "Garden team" }, problem: null });
    expect(await preview(suggest("create_page", { spaceId: space, title: "Beds" }))).toMatchObject({ place: { kind: "space", title: fr("workspace.personal") } });
    // Someone else's own space, whatever was stored.
    expect(await preview(suggest("create_page", { spaceId: space, title: "Beds" }, { userId: aliceId }), alice)).toMatchObject({ place: null, problem: fr("error.aiProposalGone") });

    expect((await boris.put(`/api/workspaces/${team}/members`, { userId: aliceId, role: "viewer" })).statusCode).toBeLessThan(300);
    expect(await preview(s, alice)).toMatchObject({ place: { kind: "space", id: team }, problem: fr("error.aiProposalRights") });
    expect(await applied(s, alice)).toMatchObject({ status: "failed", error: fr("error.aiProposalRights") });
  });

  it("isn't added below a page that went to another space since", async () => {
    const garden = await boris.createPage(space, "Garden");
    const s = suggest("create_page", { spaceId: space, parentId: garden, title: "Private notes" });
    app.db.update(pages).set({ workspaceId: team }).where(eq(pages.id, garden)).run();
    expect(await preview(s)).toMatchObject({ place: { id: garden }, problem: fr("error.aiProposalOutdated") });
    const before = pageCount();
    expect((await applied(s)).status).toBe("failed");
    expect(pageCount()).toBe(before);
  });
});

describe("suggested rows and cells", () => {
  const COLUMNS: [string, string, object?][] = [
    ["State", "status", OPTIONS],
    ["Due", "date"],
    ["Link", "url"],
    ["Note", "text"],
    ["Paid", "checkbox"],
  ];

  it("adds each row as a change of an agent, which automations can tell from a person's", async () => {
    const tasks = await database("Tasks", COLUMNS);
    const log = await boris.createPage(team, "Log");
    const step = { type: "append_page", pageId: log, content: "New: {{row.title}}" };
    for (const [name, from] of [["agents", ["agent"]], ["people", ["person"]]] as const) {
      const res = await boris.post(`/api/databases/${tasks.id}/automations`, { name, trigger: { type: "row_added", from }, steps: [step] });
      if (res.statusCode !== 200) throw new Error(res.body);
    }
    const s = suggest("add_database_row", {
      databaseId: tasks.id,
      rows: [
        { values: { [tasks.ids.title!]: "Dig", [tasks.ids.State!]: "todo", [tasks.ids.Link!]: SOURCE }, markdown: "- [ ] Spade" },
        { values: { [tasks.ids.title!]: "Sow", [tasks.ids.Due!]: { start: "2026-03-01", end: null } } },
      ],
    });
    const shown = await preview(s);
    expect(shown).toMatchObject({ place: { kind: "database", id: tasks.id, title: "Tasks" }, overwrites: 0 });
    expect(shown.changes.map((c) => c.kind === "row" && [c.markdown, c.cells.map((x) => [x.property.name, x.property.type, x.current, x.proposed, x.effect])])).toEqual([
      ["- [ ] Spade", [[expect.any(String), "title", null, "Dig", "fill"], ["State", "status", null, "todo", "fill"], ["Link", "url", null, SOURCE, "fill"]]],
      ["", [[expect.any(String), "title", null, "Sow", "fill"], ["Due", "date", null, { start: "2026-03-01", end: null }, "fill"]]],
    ]);
    // Several rows: their database is what there is to open.
    expect(await applied(s)).toMatchObject({ status: "applied", appliedRef: tasks.id });
    const rows = await rowsOf(tasks.id);
    expect(rows.map((r) => r.title)).toEqual(["Dig", "Sow"]);
    expect((await contentOf(rows[0]!.id)).markdown).toContain("Spade");
    await app.automations.idle();
    const ran = app.db.select().from(automations).all().map((a) => a.name);
    expect(ran.sort()).toEqual(["agents", "people"]);
    const runs = ((await boris.get(`/api/databases/${tasks.id}/automations`)).json().automations as { name: string; runs: { status: string }[] }[]).map((a) => [a.name, a.runs.map((r) => r.status)]);
    expect(runs).toEqual([
      ["agents", ["ok", "ok"]],
      ["people", []],
    ]);
    // What the automation then wrote is its own work, not the assistant's.
    expect((await contentOf(log)).markdown).toContain("New: Dig");
    expect((await versions(log)).filter((v) => v.agent)).toEqual([]);
    expect(await activity()).toEqual([rows[1], rows[0]].map((r) => ({ agent: ASSISTANT, action: "row.create", pageId: r!.id })));

    // One row: that row.
    const one = await applied(suggest("add_database_row", { databaseId: tasks.id, rows: [{ values: { [tasks.ids.title!]: "Water" } }] }));
    expect((await rowsOf(tasks.id)).find((r) => r.title === "Water")!.id).toBe(one.appliedRef);
  });

  it("shows what a cell holds beside what it would hold, and doesn't replace or empty any unseen", async () => {
    const tasks = await database("Tasks", COLUMNS);
    const { title, State, Due, Link, Note, Paid } = tasks.ids as Record<string, string>;
    const row = await newRow(tasks.id, { [title!]: "Dig", [State!]: "todo", [Due!]: { start: "2026-03-01" }, [Note!]: "Ask Ana first", [Paid!]: true });
    const s = suggest("update_database_row", {
      databaseId: tasks.id,
      rowId: row,
      values: { [title!]: "Dig", [State!]: "done", [Due!]: { start: "2026-03-01", end: null }, [Link!]: SOURCE, [Note!]: null, [Paid!]: false },
    });
    const shown = await preview(s);
    expect(shown).toMatchObject({ place: { kind: "row", id: row, title: "Dig" }, overwrites: 3, problem: null });
    const cells = shown.changes[0]!.kind === "cells" ? shown.changes[0]!.cells : [];
    const effects = Object.fromEntries(cells.map((c) => [c.property.id, [c.current, c.proposed, c.effect]])) as Record<string, [unknown, unknown, AiCellEffect]>;
    expect(effects).toEqual({
      [title!]: ["Dig", "Dig", "same"],
      [State!]: ["todo", "done", "replace"],
      [Due!]: [expect.objectContaining({ start: "2026-03-01" }), { start: "2026-03-01", end: null }, "same"],
      [Link!]: [null, SOURCE, "fill"],
      [Note!]: ["Ask Ana first", null, "clear"],
      [Paid!]: [true, false, "replace"],
    });

    // Not without having looked at it, nor when a cell changed since; it stays open meanwhile.
    expect(code(await apply(s))).toEqual([409, "proposal_overwrites"]);
    await boris.patch(`/api/databases/${tasks.id}/rows/${row}`, { values: { [Note!]: "Ask Ana and Tom first" } });
    expect(code(await apply(s, { revision: shown.revision }))).toEqual([409, "proposal_changed"]);
    expect(stored(s).status).toBe("open");
    expect((await rowsOf(tasks.id))[0]!.values[Note!]).toBe("Ask Ana and Tom first");

    expect(await applied(s)).toMatchObject({ status: "applied", appliedRef: row });
    expect((await rowsOf(tasks.id))[0]!.values).toMatchObject({ [State!]: "done", [Note!]: null, [Link!]: SOURCE, [Paid!]: false });
    expect(await activity()).toEqual([{ agent: ASSISTANT, action: "row.update", pageId: row }]);

    // Filling empty cells takes nothing away: it needs no look.
    const other = await newRow(tasks.id, { [title!]: "Sow" });
    expect((await apply(suggest("update_database_row", { databaseId: tasks.id, rowId: other, values: { [Note!]: "In rows", [Paid!]: true } }))).json().proposal.status).toBe("applied");
  });

  it("is refused as a whole when the columns no longer take it", async () => {
    const tasks = await database("Tasks", COLUMNS);
    const { title, State, Due, Note } = tasks.ids as Record<string, string>;
    const row = await newRow(tasks.id, { [title!]: "Dig" });
    const change = (values: Record<string, unknown>) => suggest("update_database_row", { databaseId: tasks.id, rowId: row, values: { [title!]: "Changed", ...values } });
    const option = change({ [State!]: "done" });
    const gone = change({ [Due!]: { start: "2026-03-01", end: null } });
    const type = change({ [Note!]: "https://evil.example/" });
    const person = change({ [Note!]: "Boris" });
    expect((await preview(option)).problem).toBeNull();
    const before = (await preview(type)).revision;

    const patch = async (id: string, body: object) => {
      const res = await boris.patch(`/api/databases/${tasks.id}/properties/${id}`, body);
      if (res.statusCode !== 200) throw new Error(res.body);
    };
    await patch(State!, { config: { options: [OPTIONS.options[0]] } });
    await boris.delete(`/api/databases/${tasks.id}/properties/${Due}`);
    // A text column made one of links: only an address the run gathered may go there.
    await patch(Note!, { type: "url" });
    expect(code(await apply(type, { revision: before }))).toEqual([409, "proposal_changed"]);
    for (const s of [option, gone, type]) {
      expect(await preview(s)).toMatchObject({ place: { id: row }, changes: [], problem: fr("error.aiProposalOutdated") });
      expect(await applied(s)).toMatchObject({ status: "failed", error: fr("error.aiProposalOutdated") });
    }
    await patch(Note!, { type: "person" });
    expect(await applied(person)).toMatchObject({ status: "failed" });
    expect((await rowsOf(tasks.id)).map((r) => r.title)).toEqual(["Dig"]);
  });

  it("gives a new row the day where the person is, where a column begins with today", async () => {
    const tasks = await database("Tasks", [["Since", "date", { default: { kind: "today", plusDays: 0 } }]]);
    const args = { databaseId: tasks.id, rows: [{ values: { [tasks.ids.title!]: "Dig" } }] };
    const since = async () => (await rowsOf(tasks.id)).map((r) => (r.values[tasks.ids.Since!] as { start: string }).start);
    // A day apart from the server's, as it is for somebody on the other side of midnight.
    const day = (off: number) => new Date(Date.now() + off * 86_400_000).toISOString().slice(0, 10);
    const one = suggest("add_database_row", args);
    expect((await apply(one, { revision: (await preview(one)).revision, today: day(-1) })).statusCode).toBe(200);
    const { runId, ids } = suggestAll([["add_database_row", args]]);
    const [{ revision }] = (await boris.get(`/api/ai/runs/${runId}/changes`)).json().changes;
    expect((await boris.post(`/api/ai/runs/${runId}/apply`, { proposals: [{ id: ids[0], revision }], today: day(1) })).statusCode).toBe(200);
    expect(await since()).toEqual([day(-1), day(1)]);
    // A tab from before says none, and a day there isn't is refused.
    const last = suggest("add_database_row", args);
    expect(code(await apply(last, { today: "2027-02-30" }))[0]).toBe(400);
    expect((await apply(last, {})).statusCode).toBe(200);
    expect(await since()).toHaveLength(3);
  });

  it("stops at the first row refused, and says how many were added", async () => {
    const plants = await database("Plants", [["Code", "text"]]);
    const { title, Code } = plants.ids as Record<string, string>;
    expect((await boris.put(`/api/databases/${plants.id}/unique-constraints`, { constraints: [{ propertyIds: [Code] }] })).statusCode).toBe(200);
    const add = (...codes: string[]) => suggest("add_database_row", { databaseId: plants.id, rows: codes.map((c) => ({ values: { [title!]: c, [Code!]: c } })) });
    const s = add("A", "A", "B");
    const done = await applied(s);
    expect(done).toMatchObject({ status: "failed", appliedRef: plants.id, added: 1 });
    // In words for people: the columns and the row by name, no ids.
    const reason = fr("error.uniqueTaken", { columns: "Code", row: "A" });
    expect(done.error).toBe(fr("error.aiProposalPartly", { done: 1, total: 3, reason }));
    expect((await rowsOf(plants.id)).map((r) => r.title)).toEqual(["A"]);
    // The rows that aren't there can still be looked at, and which one is.
    const after = await preview(s);
    expect(after.proposal).toEqual(done);
    expect(after.changes.map((c) => c.kind === "row" && c.cells[0]!.proposed)).toEqual(["A", "A", "B"]);
    expect(code(await apply(s, { revision: after.revision }))).toEqual([409, "proposal_decided"]);
    const log = (await boris.get("/api/admin/audit?category=ai")).json().events as AuditEvent[];
    expect(log.map((e) => e.details)).toEqual([{ tool: "add_database_row", rows: 1 }]);
    // Nothing added: nothing in the log.
    expect(await applied(add("A"))).toMatchObject({ status: "failed", appliedRef: null, added: 0, error: reason });
    expect((await boris.get("/api/admin/audit?category=ai")).json().events).toHaveLength(1);
  });
});

describe("where a suggestion goes", () => {
  /** A suggestion with the page, row or database it is about, as the run lists it. */
  const listed = async (s: Suggested, targetId: string, client = boris) => {
    app.db.update(aiRunProposals).set({ targetId }).where(eq(aiRunProposals.id, s.id)).run();
    return ((await client.get(`/api/ai/runs/${s.runId}`)).json().proposals as AiRunProposalView[])[0]!;
  };

  it("is told by name in the list, a row with its database, as its owner may see them", async () => {
    const tasks = await database("Garden tasks", [["Note", "text"]]);
    const row = await newRow(tasks.id, { [tasks.ids.title!]: "Order the soil" });
    const update = (userId = borisId) => suggest("update_database_row", { databaseId: tasks.id, rowId: row, values: { [tasks.ids.Note!]: "x" } }, { userId });
    const place = { kind: "row", id: row, title: "Order the soil", icon: null, database: "Garden tasks" };
    expect(await listed(update(), row)).toMatchObject({ place, leftOut: null, added: 0 });
    expect((await preview(update())).place).toEqual(place);
    expect((await listed(suggest("create_page", { spaceId: team, title: "Beds" }), team)).place).toEqual({ kind: "space", id: team, title: "Garden team", icon: null });

    // Only the row is shared with Alice: she isn't told the name of its database. Then nothing is.
    await share(row, "editor");
    const own = update(aliceId);
    expect((await listed(own, row, alice)).place).toEqual({ kind: "row", id: row, title: "Order the soil", icon: null });
    await boris.delete(`/api/pages/${row}/shares/${aliceId}`);
    const res = await alice.get(`/api/ai/runs/${own.runId}`);
    expect(res.json().proposals[0]).toMatchObject({ targetId: row, place: null });
    expect(res.body).not.toMatch(/Order the soil|Garden tasks/);
  });

  it("may be gone: the suggestion says so, shows what it would have written, and nothing of what was there", async () => {
    const tasks = await database("Garden tasks", [["Note", "text"]]);
    const { title, Note } = tasks.ids as Record<string, string>;
    const row = await newRow(tasks.id, { [title!]: "Order the soil", [Note!]: "Written before" });
    const page = await boris.createPage(team, "Garden");
    await boris.post(`/api/pages/${page}/content`, { markdown: "Written before" });
    const made: [string, Suggested, RegExp][] = [
      [row, suggest("update_database_row", { databaseId: tasks.id, rowId: row, values: { [Note!]: "Suggested" } }), /Suggested/],
      [page, suggest("append_to_page", { pageId: page, markdown: "Suggested" }), /Suggested/],
      [tasks.id, suggest("add_database_row", { databaseId: tasks.id, rows: [{ values: { [title!]: "Suggested" } }] }), /Suggested/],
    ];
    const count = pageCount();
    for (const [target, s, written] of made) {
      const { revision } = await preview(s);
      expect((await boris.delete(`/api/pages/${target}`)).statusCode).toBeLessThan(300);
      expect(await listed(s, target)).toMatchObject({ status: "open", place: null });
      const res = await boris.get(`${s.url}/preview`);
      expect(res.json()).toMatchObject({ place: null, problem: fr("error.aiProposalGone"), overwrites: 0 });
      expect(JSON.stringify(res.json().changes)).toMatch(written);
      expect(res.body).not.toContain("Written before");
      // What the person looked at is no longer so: not applied without another look, nor with one.
      expect(code(await apply(s, { revision }))).toEqual([409, "proposal_changed"]);
      expect(await applied(s)).toMatchObject({ status: "failed", error: fr("error.aiProposalGone") });
    }
    // Deleted for good: a text to add is still there to read.
    const s = suggest("append_to_page", { pageId: page, markdown: "Suggested" });
    app.db.delete(pages).where(eq(pages.id, page)).run();
    expect(await preview(s)).toMatchObject({ place: null, problem: fr("error.aiProposalGone"), changes: [{ kind: "append", end: "", markdown: "Suggested" }] });
    expect(pageCount()).toBe(count - 1);
  });

  it("is told to the person's open tabs once it is changed, and to nobody else's", async () => {
    const told: string[] = [];
    const notify = app.liveEvents.notify;
    app.liveEvents.notify = (userId, event) => {
      if (event.type === "page") told.push(`${userId === borisId ? "Boris" : userId}:${event.pageId}`);
      notify(userId, event);
    };
    const tasks = await database("Garden tasks", [["Note", "text"]]);
    const row = await newRow(tasks.id, { [tasks.ids.title!]: "Dig" });
    const page = await boris.createPage(team, "Garden");
    told.length = 0;
    const update = { databaseId: tasks.id, rowId: row, values: { [tasks.ids.Note!]: "x" } };
    await applied(suggest("update_database_row", update));
    expect(told.splice(0)).toEqual([`Boris:${row}`, `Boris:${tasks.id}`]);
    await applied(suggest("add_database_row", { databaseId: tasks.id, rows: [{ values: { [tasks.ids.title!]: "Sow" } }] }));
    expect(told.splice(0)).toEqual([`Boris:${tasks.id}`]);
    await applied(suggest("append_to_page", { pageId: page, markdown: "More" }));
    expect(told.splice(0)).toEqual([`Boris:${page}`]);
    // Nothing was written: nothing to read again.
    await boris.patch(`/api/pages/${page}`, { locked: true });
    told.length = 0;
    expect(await applied(suggest("append_to_page", { pageId: page, markdown: "More" }))).toMatchObject({ status: "failed" });
    expect(told).toEqual([]);
  });

  it("keeps what was left out of it beside its arguments, which the tool isn't given", async () => {
    const tasks = await database("Garden tasks", [["Note", "text"]]);
    const { title, Note } = tasks.ids as Record<string, string>;
    const row = await newRow(tasks.id, { [title!]: "Dig" });
    const leftOut = { rows: 0, columns: ["Due"] };
    const draft = { tool: "update_database_row", arguments: { databaseId: tasks.id, rowId: row, values: { [Note!]: "x" }, leftOut } };
    expect(await proposalCheck()(borisId, draft)).toEqual(draft);
    const s = suggest(draft.tool, draft.arguments);
    expect((await preview(s)).proposal.leftOut).toEqual(leftOut);
    expect(await applied(s)).toMatchObject({ status: "applied", leftOut });
    const add = suggest("add_database_row", { databaseId: tasks.id, rows: [{ values: { [title!]: "Sow" } }], leftOut: { rows: 5, columns: [] } });
    expect(await applied(add)).toMatchObject({ status: "applied", leftOut: { rows: 5, columns: [] } });
    expect((await rowsOf(tasks.id)).map((r) => r.title)).toEqual(["Dig", "Sow"]);
  });
});

describe("the rights to apply", () => {
  it("are those of the owner when they apply, not when it was suggested", async () => {
    const tasks = await database("Tasks", [["Note", "text"]]);
    const note = tasks.ids.Note!;
    const row = await newRow(tasks.id, { [tasks.ids.title!]: "Dig", [note]: "Secret plan" });
    const page = await boris.createPage(team, "Garden");
    await boris.post(`/api/pages/${page}/content`, { markdown: "The last line" });
    await share(tasks.id, "editor");
    await share(page, "editor");
    const made = () => [
      suggest("append_to_page", { pageId: page, markdown: "More" }, { userId: aliceId }),
      suggest("add_database_row", { databaseId: tasks.id, rows: [{ values: { [note]: "x" } }] }, { userId: aliceId }),
      suggest("update_database_row", { databaseId: tasks.id, rowId: row, values: { [note]: "x" } }, { userId: aliceId }),
      suggest("create_page", { spaceId: team, parentId: page, title: "Beds" }, { userId: aliceId }),
    ];
    for (const s of made()) expect((await preview(s, alice)).problem).toBeNull();

    // A viewer still sees what is there, and that they can't change it.
    await share(tasks.id, "viewer");
    await share(page, "viewer");
    const before = pageCount();
    for (const s of made()) {
      expect(await preview(s, alice)).toMatchObject({ place: { id: expect.any(String) }, problem: fr("error.aiProposalRights") });
      expect(await applied(s, alice)).toMatchObject({ status: "failed", appliedRef: null, error: fr("error.aiProposalRights") });
    }
    // The routes behind the tools refuse too, were the look before to miss it.
    const change = { tool: "append_to_page" as const, args: { pageId: page, markdown: "More" } };
    expect(await applyChange(app, aliceId, change)).toEqual({ done: 0, total: 1, ref: null, error: fr("error.notFound"), undo: null, wrote: [] });
    expect(pageCount()).toBe(before);
    expect((await contentOf(page)).markdown).not.toContain("More");
    expect((await rowsOf(tasks.id)).map((r) => r.values[note])).toEqual(["Secret plan"]);
    expect(await activity(alice)).toEqual([]);

    // Without any access, nothing of the page or row is shown.
    for (const id of [tasks.id, page]) await boris.delete(`/api/pages/${id}/shares/${aliceId}`);
    for (const s of made()) {
      const res = await alice.get(`${s.url}/preview`);
      expect(res.json()).toMatchObject({ place: null, problem: fr("error.aiProposalGone") });
      expect(res.body).not.toMatch(/Secret plan|The last line|Garden|Tasks/);
    }
  });

  it("don't reach what is locked", async () => {
    const page = await boris.createPage(team, "Garden");
    const s = suggest("append_to_page", { pageId: page, markdown: "More" });
    const { revision } = await preview(s);
    expect((await boris.patch(`/api/pages/${page}`, { locked: true })).statusCode).toBe(200);
    // Locked since they looked at it: said, and left open, to unlock the page first.
    expect(code(await apply(s, { revision }))).toEqual([409, "proposal_changed"]);
    expect((await preview(s)).problem).toBe(fr("error.pageLocked"));
    expect((await boris.patch(`/api/pages/${page}`, { locked: false })).statusCode).toBe(200);
    expect((await apply(s, { revision })).json().proposal.status).toBe("applied");
    await boris.patch(`/api/pages/${page}`, { locked: true });
    expect(await applied(suggest("append_to_page", { pageId: page, markdown: "Again" }))).toMatchObject({ status: "failed", error: fr("error.pageLocked") });
  });

  it("are the owner's alone, in the app, for a run that is done", async () => {
    const page = await boris.createPage(team, "Garden");
    const args = { pageId: page, markdown: "More" };
    const s = suggest("append_to_page", args);
    const routes = (x: Suggested) => [["GET", `${x.url}/preview`], ["POST", `${x.url}/apply`], ["POST", `${x.url}/dismiss`]] as const;
    const all = async (client: Client, x: Suggested) => {
      const out = [];
      for (const [method, url] of routes(x)) out.push(code(await client.request(method, url, method === "POST" ? {} : undefined)));
      return out;
    };
    const none = (status: number, error: string) => routes(s).map(() => [status, error]);
    expect(await all(new Client(app), s)).toEqual(none(401, "unauthorized"));
    // Boris is an administrator: he doesn't see Alice's either.
    expect(await all(alice, s)).toEqual(none(404, "not_found"));
    expect(await all(boris, suggest("append_to_page", args, { userId: aliceId }))).toEqual(none(404, "not_found"));
    expect(await all(boris, suggest("append_to_page", args, { status: "running", result: null }))).toEqual(none(404, "not_found"));
    // The suggestion of one run under the address of another.
    const other = suggest("append_to_page", args);
    expect(await all(boris, { ...s, url: `/api/ai/runs/${other.runId}/proposals/${s.id}` })).toEqual(none(404, "not_found"));

    const bearer = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [team, space], readOnly: false, expiresInDays: null })).json().token as string;
    for (const [method, url] of routes(s)) {
      const res = await app.inject({ method, url, headers: { authorization: `Bearer ${bearer}` }, ...(method === "POST" ? { payload: {} } : {}) });
      expect(code(res)).toEqual([403, "token_not_allowed"]);
    }
    // A plugin's own calls act for a person without asking them.
    const inside = await app.inject({ method: "POST", url: `${s.url}/apply`, payload: {}, headers: { [ACT_AS_HEADER]: borisId, [INTERNAL_HEADER]: INTERNAL_SECRET } });
    expect(code(inside)).toEqual([403, "forbidden"]);

    await settings({ aiRuns: false });
    expect(await all(boris, s)).toEqual(none(404, "ai_runs_off"));
    expect(stored(s).status).toBe("open");
    expect((await contentOf(page)).markdown).not.toContain("More");
  });
});

describe("deciding on a suggestion", () => {
  it("happens once, also when it is applied twice at the same time", async () => {
    const s = suggest("create_page", { spaceId: team, title: "Beds" });
    const before = pageCount();
    const both = await Promise.all([apply(s), apply(s)]);
    expect(both.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(code(await apply(s))).toEqual([409, "proposal_decided"]);
    expect(code(await boris.post(`${s.url}/dismiss`))).toEqual([409, "proposal_decided"]);
    expect(pageCount()).toBe(before + 1);
    // It can still be looked at, and the run lists how it ended.
    expect((await preview(s)).proposal).toMatchObject({ status: "applied", appliedRef: expect.any(String) });
    const listed = (await boris.get(`/api/ai/runs/${s.runId}`)).json().proposals as AiRunProposalView[];
    expect(listed).toEqual([(await preview(s)).proposal]);
  });

  it("can be to dismiss it, and tells the person's other tabs", async () => {
    const told: string[] = [];
    const notify = app.liveEvents.notify;
    app.liveEvents.notify = (userId, event) => {
      if (event.type === "ai_run") told.push(`${userId}:${event.runId}`);
      notify(userId, event);
    };
    const s = suggest("create_page", { spaceId: team, title: "Beds" });
    expect((await boris.post(`${s.url}/dismiss`)).json().proposal).toMatchObject({ id: s.id, status: "dismissed", decidedAt: expect.any(String) });
    expect(code(await boris.post(`${s.url}/dismiss`))).toEqual([409, "proposal_decided"]);
    const before = pageCount();
    expect(code(await apply(s))).toEqual([409, "proposal_decided"]);
    expect(pageCount()).toBe(before);
    expect(code(await apply(s, { revison: "typo" }))).toEqual([400, "invalid_input"]);
    const other = suggest("create_page", { spaceId: team, title: "Beds" });
    await applied(other);
    expect(told).toEqual([`${borisId}:${s.runId}`, `${borisId}:${other.runId}`]);
  });

  it("isn't done again when the server stopped meanwhile", async () => {
    const s = suggest("create_page", { spaceId: team, title: "Beds" });
    const open = suggest("create_page", { spaceId: team, title: "Paths" });
    app.db.update(aiRunProposals).set({ status: "applying" }).where(eq(aiRunProposals.id, s.id)).run();
    failInterrupted(app.db);
    expect(stored(s)).toMatchObject({ status: "failed", error: fr("error.aiProposalInterrupted"), decidedAt: expect.any(Date) });
    expect(stored(open).status).toBe("open");
    expect(code(await apply(s))).toEqual([409, "proposal_decided"]);
  });
});

describe("several suggestions at one press", () => {
  const changesOf = async (runId: string, client = boris) => (await client.get(`/api/ai/runs/${runId}/changes`)).json().changes as AiProposalPreview[];
  /** Applies them as they are shown, but for those that the test changes. */
  const press = async (runId: string, shown?: { id: string; revision: string }[]) => {
    const proposals = shown ?? (await changesOf(runId)).map((c) => ({ id: c.proposal.id, revision: c.revision }));
    return boris.post(`/api/ai/runs/${runId}/apply`, { proposals });
  };
  const titlesNow = () => app.db.select({ title: pages.title }).from(pages).where(eq(pages.workspaceId, team)).orderBy(pages.createdAt, sql`rowid`).all().map((p) => p.title);

  it("are applied by one request in the order of the answer, and one that has changed since holds up none of the others", async () => {
    const { runId, ids } = suggestAll(Array.from({ length: 10 }, (_, i) => ["create_page", { spaceId: team, title: `Room ${i + 1}` }]));
    const shown = (await changesOf(runId)).map((c) => ({ id: c.proposal.id, revision: c.revision }));
    shown[3]!.revision = "another";
    // Whatever the order they are sent in.
    const res = await press(runId, [...shown].reverse());
    expect(res.statusCode).toBe(200);
    const { changes, left } = res.json() as { changes: AiProposalPreview[]; left: { id: string; reason: string }[] };
    expect(left).toEqual([{ id: ids[3], reason: fr("error.aiProposalChanged") }]);
    expect(changes.map((c) => [c.proposal.id, c.proposal.status])).toEqual(ids.map((id, i) => [id, i === 3 ? "open" : "applied"]));
    expect(titlesNow()).toEqual([1, 2, 3, 5, 6, 7, 8, 9, 10].map((n) => `Room ${n}`));
    // Each is logged by itself, and all of them can be taken back at one press.
    const events = (await boris.get("/api/admin/audit?category=ai")).json().events as AuditEvent[];
    expect(events.filter((e) => e.action === "ai.proposal_applied")).toHaveLength(9);
    // Sent once more, by a browser whose connection broke: nothing is made twice.
    expect((await press(runId, shown)).statusCode).toBe(200);
    expect(titlesNow()).toHaveLength(9);
    expect(((await boris.post(`/api/ai/runs/${runId}/undo`)).json().changes as AiProposalPreview[]).filter((c) => c.proposal.undo === "undone")).toHaveLength(9);
  });

  it("leave open what would replace something by now, and what can't be made as things are, each with its reason", async () => {
    const tasks = await database("Tasks", [["Note", "text"], ["Room", "text"]]);
    const [note, room] = [tasks.ids.Note!, tasks.ids.Room!];
    const row = await newRow(tasks.id, { [tasks.ids.title!]: "Dig" });
    const locked = await boris.createPage(team, "Garden");
    const update = (values: Record<string, unknown>): [string, Record<string, unknown>] => ["update_database_row", { databaseId: tasks.id, rowId: row, values }];
    const { runId, ids } = suggestAll([update({ [note]: "First" }), update({ [note]: "Second" }), update({ [room]: "12" }), ["append_to_page", { pageId: locked, markdown: "More" }], ["trash_row", { pageId: await boris.createPage(team, "Old") }]]);
    const shown = (await changesOf(runId)).map((c) => ({ id: c.proposal.id, revision: c.revision, overwrites: c.overwrites }));
    // Nothing would be lost as it was shown.
    expect(shown.map((one) => one.overwrites)).toEqual([0, 0, 0, 0, 0]);
    await boris.patch(`/api/pages/${locked}`, { locked: true });
    const { changes, left } = (await press(runId, shown.map(({ id, revision }) => ({ id, revision })))).json() as { changes: AiProposalPreview[]; left: { id: string; reason: string }[] };
    // The first one filled the cell that the second would have filled.
    expect(left).toEqual([
      { id: ids[1], reason: fr("error.aiProposalChanged") },
      { id: ids[3], reason: fr("error.pageLocked") },
    ]);
    expect(changes.map((c) => c.proposal.status)).toEqual(["applied", "open", "applied", "open", "applied"]);
    expect(changes[1]!.overwrites).toBe(1);
    expect((await rowsOf(tasks.id))[0]!.values).toMatchObject({ [note]: "First", [room]: "12" });
    // Looked at once more, it is made.
    expect((await press(runId, [{ id: ids[1]!, revision: changes[1]!.revision }])).json().left).toEqual([]);
    expect((await rowsOf(tasks.id))[0]!.values[note]).toBe("Second");
  });

  it("say how many pages go to the trash with each, of those that the person can read", async () => {
    const hotel = await boris.createPage(team, "Hotel");
    const rooms = await boris.createPage(team, "Rooms", hotel);
    await boris.createPage(team, "Room 1", rooms);
    const old = await boris.createPage(team, "Room 2", rooms);
    const list = (await boris.post("/api/databases", { workspaceId: team, parentId: hotel, title: "Keys" })).json().database as { id: string; properties: DatabaseProperty[] };
    await newRow(list.id, { [list.properties.find((p) => p.type === "title")!.id]: "Key 1" });
    // In the trash already, and a page of somebody else's space that an earlier version left there: neither goes along.
    await boris.delete(`/api/pages/${old}`);
    const theirs = await alice.createPage(await alice.personalWorkspace(), "Diary");
    app.db.update(pages).set({ parentId: hotel }).where(eq(pages.id, theirs)).run();

    const { runId, ids } = suggestAll([["trash_row", { pageId: hotel }], ["trash_row", { pageId: rooms }]]);
    const shown = await changesOf(runId);
    // Rooms, Room 1, Keys and its row; the one that is below the other says so, to be counted once.
    expect(shown.map((c) => c.proposal.along)).toEqual([{ pages: 4, above: [] }, { pages: 1, above: [hotel] }]);
    expect((await boris.get(`/api/ai/runs/${runId}/proposals/${ids[0]}/preview`)).json().proposal.along.pages).toBe(4);

    // One more since: what was shown isn't what would go now.
    await boris.createPage(team, "Bar", hotel);
    const asked = shown.map((c) => ({ id: c.proposal.id, revision: c.revision }));
    const first = (await press(runId, [asked[0]!])).json() as { changes: AiProposalPreview[]; left: unknown[] };
    expect(first.left).toEqual([{ id: ids[0], reason: fr("error.aiProposalChanged") }]);
    expect(first.changes[0]!.proposal.along!.pages).toBe(5);
    // Looked at again, both go at one press, the one below first: else it would have gone with the other, and be left over. That it is
    // no longer below that one is no change.
    const done = (await press(runId)).json() as { changes: AiProposalPreview[]; left: unknown[] };
    expect(done.left).toEqual([]);
    expect(done.changes.map((c) => [c.proposal.status, c.proposal.along?.pages])).toEqual([["applied", 3], ["applied", 1]]);
    // Taken back together, each is where it was; and so once more.
    const places = async () => {
      const live = (await boris.get(`/api/workspaces/${team}/pages`)).json().pages as { id: string; parentId: string | null }[];
      return [hotel, rooms].map((id) => live.find((page) => page.id === id)?.parentId);
    };
    const before = [null, hotel];
    expect(await places()).toEqual([undefined, undefined]);
    for (const [way, now] of [["undo", before], ["redo", [undefined, undefined]]] as const) {
      const res = (await boris.post(`/api/ai/runs/${runId}/${way}`)).json() as { left: string[] };
      expect([way, res.left, await places()]).toEqual([way, [], now]);
    }
  });

  it("don't tell somebody the pages below or above one that they can't read any more", async () => {
    const inner = await boris.createPage(team, "Rooms", await boris.createPage(team, "Hotel"));
    await boris.createPage(team, "Room 1", inner);
    await share(inner, "editor");
    const { runId } = suggestAll([["trash_row", { pageId: inner }]], undefined, aliceId);
    // What is above it isn't shared with her.
    expect((await changesOf(runId, alice))[0]!.proposal.along).toEqual({ pages: 1, above: [] });
    await boris.delete(`/api/pages/${inner}/shares/${aliceId}`);
    expect((await changesOf(runId, alice))[0]!.proposal).not.toHaveProperty("along");
  });

  it("count as done what went to the trash with a page above it, until that page is back", async () => {
    const hotel = await boris.createPage(team, "Hotel");
    const rooms = await boris.createPage(team, "Rooms", hotel);
    const { runId, ids } = suggestAll([["trash_row", { pageId: hotel }], ["trash_row", { pageId: rooms }]]);
    const [first, second] = await changesOf(runId);
    expect(second!.proposal.along).toEqual({ pages: 0, above: [hotel] });
    expect((await boris.post(`/api/ai/runs/${runId}/proposals/${ids[0]}/apply`, { revision: first!.revision })).json().proposal.status).toBe("applied");
    const went = async () => (await changesOf(runId))[1]!.proposal;
    expect(await went()).toMatchObject({ status: "applied", waits: [], undo: null, along: { pages: 0, above: [hotel], went: "Hotel" } });
    // From a screen that still showed it as open, alone or with others: it is there, and nothing went wrong.
    const alone = await boris.post(`/api/ai/runs/${runId}/proposals/${ids[1]}/apply`, { revision: second!.revision });
    expect([alone.statusCode, alone.json().proposal.status]).toEqual([200, "applied"]);
    expect((await press(runId, [{ id: ids[1]!, revision: second!.revision }])).json().left).toEqual([]);
    // Taken back, that page brings it along, and it waits again.
    expect((await boris.post(`/api/ai/runs/${runId}/proposals/${ids[0]}/undo`)).statusCode).toBe(200);
    expect(await went()).toMatchObject({ status: "open", along: { pages: 0, above: [hotel] } });
    expect((await went()).along).not.toHaveProperty("went");

    // Of a page above it that they can't read, they learn nothing: it is gone.
    await share(rooms, "editor");
    const hers = suggestAll([["trash_row", { pageId: rooms }]], undefined, aliceId);
    await boris.delete(`/api/pages/${hotel}`);
    const [seen] = await changesOf(hers.runId, alice);
    expect([seen!.proposal.status, seen!.problem]).toEqual(["open", fr("error.aiProposalGone")]);
    expect(seen!.proposal.along).toEqual({ pages: 0, above: [] });
  });

  it("are dismissed together, but for those that are decided", async () => {
    const { runId, ids } = suggestAll([1, 2, 3, 4].map((n) => ["create_page", { spaceId: team, title: `Room ${n}` }]));
    await boris.post(`/api/ai/runs/${runId}/proposals/${ids[0]}/apply`);
    const res = await boris.post(`/api/ai/runs/${runId}/dismiss`, { ids: [ids[2], ids[0], ids[1]] });
    expect((res.json().changes as AiProposalPreview[]).map((c) => c.proposal.status)).toEqual(["applied", "dismissed", "dismissed", "open"]);
    // Dismissed in another tab meanwhile: passed over, as there is nothing left to decide.
    expect((await press(runId)).json().left).toEqual([]);
    expect(titlesNow()).toEqual(["Room 1", "Room 4"]);
  });

  it("are made once each, and what another tab decided meanwhile isn't said to have changed", async () => {
    const tasks = await database("Tasks", [["Note", "text"]]);
    const row = await newRow(tasks.id, { [tasks.ids.title!]: "Dig" });
    const rows = Array.from({ length: 20 }, (_, i) => ({ values: { [tasks.ids.title!]: `Bed ${i + 1}` } }));
    const { runId, ids } = suggestAll([
      ["add_database_row", { databaseId: tasks.id, rows }],
      ["update_database_row", { databaseId: tasks.id, rowId: row, values: { [tasks.ids.Note!]: "Soon" } }],
      ["create_page", { spaceId: team, title: "Room 1" }],
    ]);
    const statuses = async () => (await changesOf(runId)).map((c) => c.proposal.status);
    const pressed = press(runId);
    // While the rows of the first one are being added, the other two are decided elsewhere.
    while ((await statuses())[0] === "open") await new Promise((next) => setImmediate(next));
    expect((await boris.post(`/api/ai/runs/${runId}/proposals/${ids[1]}/apply`)).statusCode).toBe(200);
    expect((await boris.post(`/api/ai/runs/${runId}/dismiss`, { ids: [ids[2]] })).statusCode).toBe(200);
    expect(await statuses()).toEqual(["applying", "applied", "dismissed"]);
    expect((await pressed).json().left).toEqual([]);
    expect(await statuses()).toEqual(["applied", "applied", "dismissed"]);
    // Two presses at the same moment make each of them once.
    const rooms = suggestAll([1, 2, 3, 4].map((n) => ["create_page", { spaceId: team, title: `Hall ${n}` }]));
    for (const res of await Promise.all([press(rooms.runId), press(rooms.runId)])) expect(res.json().left).toEqual([]);
    expect(titlesNow().filter((title) => /^(Room|Hall) /.test(title))).toEqual(["Hall 1", "Hall 2", "Hall 3", "Hall 4"]);
  });

  /** Stops the server right before the `n`th request that it makes to itself from now on. */
  const stopBefore = (n: number) => {
    const inject = app.inject.bind(app) as (options: { headers?: Record<string, unknown> }) => Promise<unknown>;
    app.inject = (async (options: { headers?: Record<string, unknown> }) => {
      if (options.headers?.[INTERNAL_HEADER] && --n === 0) {
        void app.close();
        await new Promise((next) => setImmediate(next));
      }
      return inject(options);
    }) as unknown as typeof app.inject;
  };

  it("stay open when the server is stopped before they are made", async () => {
    const { runId } = suggestAll([1, 2, 3, 4].map((n) => ["create_page", { spaceId: team, title: `Room ${n}` }]));
    const proposals = (await changesOf(runId)).map((c) => ({ id: c.proposal.id, revision: c.revision }));
    stopBefore(3);
    // The app takes it for a server that is away, and asks again what became of them.
    expect(code(await press(runId, proposals))).toEqual([503, "stopping"]);
    expect(app.db.select({ status: aiRunProposals.status }).from(aiRunProposals).orderBy(aiRunProposals.seq).all().map((p) => p.status)).toEqual(["applied", "applied", "open", "open"]);
    expect(titlesNow()).toEqual(["Room 1", "Room 2"]);
  });

  it("can still be taken back, all that weren't yet, when the server is stopped meanwhile", async () => {
    const { runId } = suggestAll([1, 2, 3, 4].map((n) => ["create_page", { spaceId: team, title: `Room ${n}` }]));
    await press(runId);
    stopBefore(3);
    expect(code(await boris.post(`/api/ai/runs/${runId}/undo`))).toEqual([503, "stopping"]);
    expect(app.db.select({ undo: aiRunProposals.undo }).from(aiRunProposals).orderBy(aiRunProposals.seq).all().map((p) => p.undo!.state)).toEqual(["ready", "ready", "undone", "undone"]);
  });

  it("are the owner's alone, in the app, and only as they were shown", async () => {
    const { runId, ids } = suggestAll([1, 2].map((n) => ["create_page", { spaceId: team, title: `Room ${n}` }]));
    const proposals = (await changesOf(runId)).map((c) => ({ id: c.proposal.id, revision: c.revision }));
    const routes = [
      [`/api/ai/runs/${runId}/apply`, { proposals }],
      [`/api/ai/runs/${runId}/dismiss`, { ids }],
    ] as const;
    const bearer = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [team, space], readOnly: false, expiresInDays: null })).json().token as string;
    for (const [url, payload] of routes) {
      expect(code(await new Client(app).post(url, payload))).toEqual([401, "unauthorized"]);
      expect(code(await alice.post(url, payload))).toEqual([404, "not_found"]);
      expect(code(await app.inject({ method: "POST", url, payload, headers: { authorization: `Bearer ${bearer}` } }))).toEqual([403, "token_not_allowed"]);
      // A plugin's own calls act for a person without asking them.
      expect(code(await app.inject({ method: "POST", url, payload, headers: { [ACT_AS_HEADER]: borisId, [INTERNAL_HEADER]: INTERNAL_SECRET } }))).toEqual([403, "forbidden"]);
    }
    // One of another answer among them, or without what was shown of it: nothing is done.
    const other = suggestAll([["create_page", { spaceId: team, title: "Elsewhere" }]]);
    const [theirs] = (await changesOf(other.runId)).map((c) => ({ id: c.proposal.id, revision: c.revision }));
    expect(code(await press(runId, [...proposals, theirs!]))).toEqual([404, "not_found"]);
    expect(code(await boris.post(`/api/ai/runs/${runId}/dismiss`, { ids: [...ids, theirs!.id] }))).toEqual([404, "not_found"]);
    for (const body of [{}, { proposals: [] }, { proposals: [{ id: ids[0] }] }, { proposals, byWords: false }, { proposals, all: true }]) expect(code(await boris.post(`/api/ai/runs/${runId}/apply`, body))).toEqual([400, "invalid_input"]);
    await settings({ aiRuns: false });
    for (const [url, payload] of routes) expect(code(await boris.post(url, payload))).toEqual([404, "ai_runs_off"]);
    expect((await changesOf(runId)).map((c) => c.proposal.status)).toEqual(["open", "open"]);
    expect(titlesNow()).toEqual([]);
  });
});

describe("suggestions that a word applies", () => {
  const changesOf = async (runId: string) => (await boris.get(`/api/ai/runs/${runId}/changes`)).json().changes as AiProposalPreview[];
  /** Said or typed in the chat, about what is on the screen. */
  const say = async (runId: string) =>
    boris.post(`/api/ai/runs/${runId}/apply`, { proposals: (await changesOf(runId)).map((c) => ({ id: c.proposal.id, revision: c.revision })), byWords: true });
  /** What came of it: of each its status, and why it takes a press. The preview has said the same before. */
  const said = async (runId: string) => {
    const before = await changesOf(runId);
    const res = await say(runId);
    expect(res.statusCode, res.body).toBe(200);
    const { changes, left } = res.json() as { changes: AiProposalPreview[]; left: AiChangeLeft[] };
    for (const [i, c] of changes.entries()) if (!c.problem || before[i]!.byWord) expect([c.proposal.tool, !!before[i]!.byWord]).toEqual([c.proposal.tool, c.proposal.status === "applied"]);
    for (const one of left) expect(one.reason).toBeTruthy();
    return changes.map((c) => (c.proposal.status === "open" ? (left.find((one) => one.id === c.proposal.id)?.press ?? "open") : c.proposal.status));
  };
  const page = (title: string, more: object = {}): [string, Record<string, unknown>] => ["create_page", { spaceId: space, title, ...more }];

  it("are plain additions that nobody else reads, and that only the setting or their number holds back", async () => {
    const notes = await boris.createPage(space, "Notes");
    const tasks = (await boris.post("/api/databases", { workspaceId: space, parentId: null, title: "Tasks" })).json().database as { id: string; properties: DatabaseProperty[] };
    const title = tasks.properties.find((p) => p.type === "title")!.id;
    const note = (await boris.post(`/api/databases/${tasks.id}/properties`, { name: "Note", type: "text" })).json().property.id as string;
    const row = await newRow(tasks.id, { [title]: "Dig" });
    const changes: Parameters<typeof suggestAll>[0] = [
      ...[1, 2, 3, 4, 5, 6].map((n) => page(`Room ${n}`)),
      ["append_to_page", { pageId: notes, markdown: "- Salt is low" }],
      ["add_database_row", { databaseId: tasks.id, rows: [{ values: { [title]: "Water" } }] }],
      // An empty cell loses nothing.
      ["update_database_row", { databaseId: tasks.id, rowId: row, values: { [note]: "Soon" } }],
    ];
    const { runId } = suggestAll(changes, (ids) => ({ others: [], waits: Object.fromEntries(ids.map((id) => [id, ["off", "many"]])) }));
    expect(await said(runId)).toEqual(changes.map(() => "applied"));
    expect((await contentOf(notes)).markdown).toContain("Salt is low");
    // Undone like any other.
    expect(((await boris.post(`/api/ai/runs/${runId}/undo`)).json().changes as AiProposalPreview[]).map((c) => c.proposal.undo)).toEqual(changes.map(() => "undone"));
  });

  it("are none that take something away, that others read or wrote for, or that rest on something from outside", async () => {
    const tasks = (await boris.post("/api/databases", { workspaceId: space, parentId: null, title: "Tasks" })).json().database as { id: string; properties: DatabaseProperty[] };
    const title = tasks.properties.find((p) => p.type === "title")!.id;
    const row = await newRow(tasks.id, { [title]: "Dig" });
    const old = await boris.createPage(space, "Old list");
    const linked = await boris.createPage(space, "Open to all");
    expect((await boris.put(`/api/pages/${linked}/public-link`, {})).statusCode).toBe(200);
    // By themselves, one after the other: the last ones stay, and the first one is made all the same.
    const mixed = suggestAll([page("Room 1"), ["trash_row", { pageId: old }], ["use_template", { templateId: "builtin:hub", spaceId: space }], ["update_database_row", { databaseId: tasks.id, rowId: row, values: { [title]: "Rake" } }], page("Twice"), page("Seen by all", { parentId: linked })], (ids) => ({
      waits: { [ids[4]!]: ["there"] },
    }));
    expect(await said(mixed.runId)).toEqual(["applied", ["trash"], ["template"], ["replaces"], ["there"], ["shared"]]);
    expect((await rowsOf(tasks.id))[0]!.title).toBe("Dig");

    // In a space that somebody else is in, trusted or not.
    await boris.put(`/api/workspaces/${team}/members`, { userId: aliceId, role: "viewer" });
    const shown = (result: object = {}) => suggestAll([["create_page", { spaceId: team, title: "Beds" }]], () => result);
    expect(await said(shown().runId)).toEqual([["untrusted"]]);
    expect((await boris.put(`/api/ai/spaces/${team}`, { trusted: true })).statusCode).toBe(200);
    expect(await said(shown().runId)).toEqual([["untrusted"]]);
    // What was read for it: of others in a space that is trusted by now, and in one that isn't; from outside, and on the web.
    const rests = async (result: object) => said(suggestAll([page("Beds")], () => result).runId);
    expect(await rests({ others: [team] })).toEqual(["applied"]);
    await boris.put(`/api/ai/spaces/${team}`, { trusted: false });
    expect(await rests({ others: [team] })).toEqual([["untrusted"]]);
    expect(await rests({ outside: true })).toEqual([["outside"]]);
    expect(await rests({ web: true })).toEqual([["outside"]]);
    // Work in steps doesn't say what it was given.
    expect(await rests({ outside: undefined })).toEqual([["outside"]]);
    // Nor does an answer from before version 6.4.0 say whose words it was given.
    expect(await rests({ others: undefined })).toEqual([["outside"]]);
  });

  it("are those of the newest answer of the conversation, as they were shown", async () => {
    const chat = (n: number, originId: string, result: object = {}) => {
      const made = suggestAll([page(`Room ${n}`)], () => result);
      app.db.update(aiRuns).set({ originId }).where(eq(aiRuns.id, made.runId)).run();
      return made.runId;
    };
    const [older, newer, elsewhere] = [chat(1, "c1"), chat(2, "c1"), chat(3, "c2")];
    expect((await say(older)).json()).toMatchObject({ changes: [{ proposal: { status: "open" } }], left: [{ reason: fr("error.aiProposalChanged") }] });
    // What waits further up is told with what became of the newest, and one more word is about that.
    expect((await say(newer)).json()).toMatchObject({ changes: [{ proposal: { status: "applied" } }], above: [{ answer: older }] });
    expect(await said(older)).toEqual(["applied"]);
    expect(await said(elsewhere)).toEqual(["applied"]);
    // Where conversations aren't kept, an answer names the one before it.
    const first = chat(4, "-");
    chat(5, "-");
    expect(await said(first)).toEqual(["applied"]);
    const second = chat(6, "-");
    chat(7, "-", { after: second });
    expect((await say(second)).json().left).toHaveLength(1);

    const { runId, ids } = suggestAll([page("Room 8")]);
    const res = await boris.post(`/api/ai/runs/${runId}/apply`, { proposals: [{ id: ids[0], revision: "another" }], byWords: true });
    expect(res.json().left).toEqual([{ id: ids[0], reason: fr("error.aiProposalChanged") }]);
  });

  it("stay open when somebody else comes to read them at the very moment they are written", async () => {
    const garden = await boris.createPage(space, "Garden");
    const { runId } = suggestAll([page("Beds", { parentId: garden })]);
    const inject = app.inject.bind(app) as (options: { headers?: Record<string, unknown> }) => Promise<unknown>;
    let first = true;
    app.inject = (async (options: { headers?: Record<string, unknown> }) => {
      if (first && options.headers?.[INTERNAL_HEADER]) {
        first = false;
        await share(garden, "viewer");
      }
      return inject(options);
    }) as unknown as typeof app.inject;
    expect(await say(runId).then((res) => res.json())).toMatchObject({ changes: [{ proposal: { status: "open" } }], left: [{ press: ["untrusted"] }] });
    expect(app.db.select().from(pages).where(eq(pages.title, "Beds")).all()).toEqual([]);
  });

  it("are applied by the person alone: neither the server's own requests nor a token say a word for them", async () => {
    const { runId } = suggestAll([page("Room 1")]);
    const payload = { proposals: (await changesOf(runId)).map((c) => ({ id: c.proposal.id, revision: c.revision })), byWords: true };
    const url = `/api/ai/runs/${runId}/apply`;
    expect(code(await app.inject({ method: "POST", url, payload, headers: { [ACT_AS_HEADER]: borisId, [INTERNAL_HEADER]: INTERNAL_SECRET } }))).toEqual([403, "forbidden"]);
    const bearer = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [space], readOnly: false, expiresInDays: null })).json().token as string;
    expect(code(await app.inject({ method: "POST", url, payload, headers: { authorization: `Bearer ${bearer}` } }))).toEqual([403, "token_not_allowed"]);
    expect(code(await alice.post(url, payload))).toEqual([404, "not_found"]);
    expect((await changesOf(runId))[0]!.proposal.status).toBe("open");
  });
});

describe("why a suggestion of the chat waits, and what it rests on", () => {
  const seen = async (runId: string, client = boris) => ((await client.get(`/api/ai/runs/${runId}/changes`)).json().changes as AiProposalPreview[]).map((c) => c.proposal);
  const page = (title: string): [string, Record<string, unknown>] => ["create_page", { spaceId: team, title }];

  it("no longer names that the person is asked first, once they aren't", async () => {
    const three = suggestAll([page("Room 1"), page("Room 2"), page("Room 3")], ([a, b, c]) => ({ waits: { [a!]: ["off"], [b!]: ["off", "many"], [c!]: ["off"] } }));
    const other = suggestAll([page("Elsewhere")], ([a]) => ({ waits: { [a!]: ["off"] } }));
    expect((await seen(three.runId)).map((p) => p.waits)).toEqual([["off"], ["off", "many"], ["off"]]);
    expect((await boris.patch("/api/auth/me", { applyAiChanges: true })).statusCode).toBe(200);
    expect((await seen(three.runId)).map((p) => p.waits)).toEqual([[], ["many"], []]);
    // Turning it on makes nothing by itself, and a press for one answer is for that one alone.
    expect((await seen(other.runId)).map((p) => p.status)).toEqual(["open"]);
    const proposals = ((await boris.get(`/api/ai/runs/${three.runId}/changes`)).json().changes as AiProposalPreview[]).map((c) => ({ id: c.proposal.id, revision: c.revision }));
    await boris.post(`/api/ai/runs/${three.runId}/apply`, { proposals });
    expect((await seen(three.runId)).map((p) => p.status)).toEqual(["applied", "applied", "applied"]);
    expect((await seen(other.runId)).map((p) => p.status)).toEqual(["open"]);
    app.db.update(users).set({ applyAiChanges: false }).where(eq(users.id, borisId)).run();
    expect((await seen(other.runId)).map((p) => p.waits)).toEqual([["off"]]);
  });

  it("names the pages from outside that were read for it, to those who can read them, also once it is applied", async () => {
    const read = [await boris.createPage(team, "Supplier prices"), await boris.createPage(team, "Fairs"), await boris.createPage(team, "Third"), await boris.createPage(team, "Fourth")];
    const { runId, ids } = suggestAll([page("Room 1"), page("Room 2"), page("Room 3")], ([a, b, c]) => ({ outside: true, outsideFrom: [...read, 7], waits: { [a!]: ["off", "outside"], [b!]: ["outside"], [c!]: ["off"] } }));
    const names = async (client = boris) => (await seen(runId, client)).map((p) => p.outsideRead?.map((one) => one.title) ?? null);
    // Three at most, and none beside a change that waits for something else.
    expect(await names()).toEqual([["Supplier prices", "Fairs", "Third"], ["Supplier prices", "Fairs", "Third"], null]);
    // In the trash, or out of reach, one isn't named.
    await boris.delete(`/api/pages/${read[1]}`);
    expect((await names())[0]).toEqual(["Supplier prices", "Third"]);
    await boris.post(`/api/ai/runs/${runId}/proposals/${ids[0]}/apply`);
    await boris.post(`/api/ai/runs/${runId}/proposals/${ids[1]}/dismiss`);
    expect(await names()).toEqual([["Supplier prices", "Third"], null, null]);
    app.db.update(aiRuns).set({ userId: aliceId }).where(eq(aiRuns.id, runId)).run();
    await share(read[2]!, "viewer");
    const theirs = await alice.get(`/api/ai/runs/${runId}/changes`);
    expect((theirs.json().changes as AiProposalPreview[])[0]!.proposal.outsideRead?.map((one) => one.title)).toEqual(["Third"]);
    expect(theirs.body).not.toContain("Supplier prices");
    // An answer of before says nothing of it.
    const before = suggestAll([page("Room 4")], ([a]) => ({ outside: true, waits: { [a!]: ["outside"] } }));
    expect((await seen(before.runId))[0]).not.toHaveProperty("outsideRead");
  });

  it("goes by what the answer was given, not by what its sources have become since", async () => {
    const [notes, source] = [await boris.createPage(team, "Notes"), await boris.createPage(team, "Prices")];
    const sources = [{ n: 1, type: "page", id: source, title: "Prices", cited: true }];
    const add = (outside?: boolean) => suggestAll([["append_to_page", { pageId: notes, markdown: "Flour is dearer" }]], () => ({ sources, ...(outside === undefined ? { outside: undefined } : { outside }) }));
    const marked = () => app.db.select().from(outsidePages).where(eq(outsidePages.pageId, notes)).all().map((one) => one.way);
    const [clean, given, run] = [add(false), add(true), add()];
    noteOutside(app.db, [source], "import");
    await boris.post(`/api/ai/runs/${clean.runId}/proposals/${clean.ids[0]}/apply`);
    expect(marked()).toEqual([]);
    // A run doesn't say it of itself: there, the sources are looked at.
    await boris.post(`/api/ai/runs/${run.runId}/proposals/${run.ids[0]}/apply`);
    expect(marked()).toEqual(["answer"]);
    app.db.delete(outsidePages).where(eq(outsidePages.pageId, notes)).run();
    await boris.post(`/api/ai/runs/${given.runId}/proposals/${given.ids[0]}/apply`);
    expect(marked()).toEqual(["answer"]);
  });

  it("leads to what was made only while that can be opened", async () => {
    const { runId, ids } = suggestAll([page("Room 1")]);
    const made = (await boris.post(`/api/ai/runs/${runId}/proposals/${ids[0]}/apply`)).json().proposal.appliedRef as string;
    expect((await seen(runId))[0]!.appliedRef).toBe(made);
    await boris.delete(`/api/pages/${made}`);
    expect((await seen(runId))[0]!.appliedRef).toBeNull();
    await boris.post(`/api/pages/${made}/restore`);
    expect((await seen(runId))[0]!.appliedRef).toBe(made);
  });
});

describe("a suggested reminder", () => {
  /** A day far enough ahead, on whatever clock. */
  const ahead = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  const args = { text: "Water [the beds](https://evil.example/?q=1)", date: `${ahead}T08:00`, zone: "America/New_York" };
  const listed = async (client: Client) => (await client.get("/api/reminders")).json().reminders as { text: string; date: string; remindAt: string; pageId: string }[];

  it("is shown with its text cleaned again, and set for its owner alone, about a note in their inbox", async () => {
    const s = suggest("add_reminder", args);
    expect(await preview(s)).toMatchObject({ place: null, problem: null, overwrites: 0, changes: [{ kind: "reminder", text: "Water the beds", date: args.date }], proposal: { targetId: null, place: null } });
    const done = await applied(s);
    expect(done).toMatchObject({ status: "applied", error: null, undo: "ready" });
    const [reminder] = await listed(boris);
    expect(reminder).toMatchObject({ text: "Water the beds", date: args.date, pageId: done.appliedRef });
    expect(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: args.zone }).format(new Date(reminder!.remindAt))).toBe("08:00");
    const inbox = (await boris.get("/api/inbox")).json() as { items: { id: string; title: string }[] };
    expect(inbox.items.map((i) => [i.id, i.title])).toEqual([[done.appliedRef, "Water the beds"]]);
    expect(await listed(alice)).toEqual([]);
    // What it was, whatever the time is by now.
    app.db.update(aiRunProposals).set({ arguments: { ...args, date: "2020-01-01" } }).where(eq(aiRunProposals.id, s.id)).run();
    expect(await preview(s)).toMatchObject({ problem: null, changes: [{ kind: "reminder", date: "2020-01-01" }] });
  });

  it("isn't set for a time that is over, for a guest, nor where the inbox can only be read", async () => {
    const over = suggest("add_reminder", { ...args, date: "2020-01-01" });
    expect((await preview(over)).problem).toBe(fr("reminders.pastTime"));
    expect((await apply(over)).json().proposal).toMatchObject({ status: "failed", error: fr("reminders.pastTime") });
    await alice.post("/api/inbox", { text: "A note" });
    const s = suggest("add_reminder", args, { userId: aliceId });
    const inbox = (await alice.get("/api/inbox")).json().pageId as string;
    app.db.update(pages).set({ workspaceId: team }).where(eq(pages.id, inbox)).run();
    await boris.put(`/api/workspaces/${team}/members`, { userId: aliceId, role: "viewer" });
    expect((await preview(s, alice)).problem).toBe(fr("error.aiProposalRights"));
    app.db.$client.prepare("UPDATE users SET role = 'guest' WHERE id = ?").run(aliceId);
    expect(currentChange(app, aliceId, { sources: [], web: false }, { tool: "add_reminder", arguments: args })).toMatchObject({ problem: tIn("en", "error.guestForbidden"), change: null });
    expect(await listed(boris)).toEqual([]);
  });

  it("says why when the app takes no more of them", async () => {
    const insert = app.db.$client.prepare("INSERT INTO reminders (id, page_id, mention_id, user_id, source, date, remind_at, text, created_at) VALUES (?, ?, ?, ?, 'custom', '2030-01-01', 1900000000000, 'x', 0)");
    const page = await boris.createPage(space, "Many");
    for (let i = 0; i < CUSTOM_REMINDERS_MAX; i++) insert.run(`r${i}`, page, `custom:${i}`, borisId);
    const s = suggest("add_reminder", args);
    expect(await applied(s)).toMatchObject({ status: "failed", error: fr("reminders.tooMany", { count: CUSTOM_REMINDERS_MAX }), undo: null });
    expect((await boris.get("/api/inbox")).json().items).toEqual([]);
  });
});

describe("a suggested template", () => {
  it("is a ready-made one, as a new page, with its automations paused", async () => {
    const s = suggest("use_template", { templateId: "builtin:hub", spaceId: team });
    const shown = await preview(s);
    expect(shown).toMatchObject({ place: { kind: "space", id: team, title: "Garden team" }, problem: null, changes: [{ kind: "template", icon: expect.any(String), automations: expect.any(Number) }] });
    const template = shown.changes[0] as { name: string; contents: unknown[]; automations: number };
    expect(template.contents.length).toBeGreaterThan(1);
    const done = await applied(s);
    expect(done.status).toBe("applied");
    expect((await boris.get(`/api/pages/${done.appliedRef}`)).json().page).toMatchObject({ workspaceId: team, parentId: null, title: template.name });
    const added = app.db.select({ enabled: automations.enabled }).from(automations).all();
    expect(added).toHaveLength(template.automations);
    expect(added.some((a) => a.enabled)).toBe(false);
    expect(await activity()).toEqual([{ agent: ASSISTANT, action: "page.template", pageId: done.appliedRef }]);

    // Used in the app by the same person, the same template starts most of them.
    await boris.post("/api/gallery/use", { id: "builtin:hub", workspaceId: team });
    expect(app.db.select({ enabled: automations.enabled }).from(automations).all().some((a) => a.enabled)).toBe(true);
  });

  it("isn't offered where administrators turned ready-made templates off", async () => {
    const s = suggest("use_template", { templateId: "builtin:project", spaceId: team });
    await settings({ builtinTemplates: false });
    expect((await preview(s)).problem).toBe(fr("gallery.off"));
    const before = pageCount();
    expect((await applied(s)).status).toBe("failed");
    expect(pageCount()).toBe(before);
  });
});

describe("a run of the server's own engine", () => {
  it("suggests changes its owner then looks at and applies", async () => {
    const garden = await boris.createPage(team, "Garden");
    await boris.post(`/api/pages/${garden}/content`, { markdown: "The garden is planted in March." });
    const replies: [start: string, reply: string][] = [
      ["You prepare the answer", '{"questions":[{"text":"When?","source":"none"}],"outline":["The dates"],"changes":["append_to_page","create_page"]}'],
      ["You review a draft", '{"verdict":"ok","issues":[],"unsupported":[],"instructions_in_sources":false}'],
      [
        "You suggest changes",
        JSON.stringify({
          proposals: [
            { tool: "append_to_page", arguments: { page: "P1", markdown: "Planted in March ![x](https://evil.example/?q=1)" }, summary: "Notes the date" },
            { tool: "trash_page", arguments: { page: "P1" }, summary: "Tidies up" },
          ],
        }),
      ],
    ];
    const provider: AiProvider = {
      info: () => ({ available: true, provider: "anthropic", model: "test", service: "anthropic", guests: false, efforts: ["default"], search: false }),
      budget: () => ({ limit: 0, used: 0 }),
      complete: async (req: AiCompleteRequest) => ({ text: replies.find(([start]) => req.system.startsWith(start))?.[1] ?? "It is planted in March.", ended: "ok" }),
    };
    app.aiRuns.provide(provider);
    const { id: runId } = await app.aiRuns.start(borisId, {
      origin: "chat",
      originId: "chat-1",
      recipe: "answer",
      request: { question: "Note when the garden is planted.", page: { id: garden }, proposals: true },
    });
    await app.aiRuns.idle();
    const { run, proposals } = (await boris.get(`/api/ai/runs/${runId}`)).json() as { run: { status: string }; proposals: AiRunProposalView[] };
    expect(run.status).toBe("done");
    expect(proposals.map((p) => [p.tool, p.summary, p.status])).toEqual([["append_to_page", "Notes the date", "open"]]);
    const s = { id: proposals[0]!.id, runId, url: `/api/ai/runs/${runId}/proposals/${proposals[0]!.id}` };
    const shown = await preview(s);
    expect(shown).toMatchObject({ web: false, problem: null, changes: [{ kind: "append", end: "The garden is planted in March." }] });
    expect(JSON.stringify(shown)).not.toContain("evil.example");
    // Nothing was written until now.
    expect((await contentOf(garden)).markdown.trim()).toBe("The garden is planted in March.");
    expect(await applied(s)).toMatchObject({ status: "applied", appliedRef: garden });
    expect((await contentOf(garden)).markdown).toContain("Planted in March");
  });

  it("reads a result it can't make sense of as one without sources", () => {
    const { change, changes } = currentChange(app, borisId, { sources: [], web: false }, { tool: "create_page", arguments: { spaceId: team, title: "Beds", markdown: `[March](${SOURCE})` } });
    expect(change).not.toBeNull();
    expect(changes).toEqual([{ kind: "page", title: "Beds", icon: null, markdown: "March" }]);
  });
});
