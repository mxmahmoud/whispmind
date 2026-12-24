import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { AI_QUICK, tIn, type AiChangeEntry, type AiProposalPreview, type AiRunProposalView, type AuditEvent, type DatabaseProperty } from "@whispmind/shared";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { findBlocks, forgetOldUndo, NO_CONVERSATION, resumeUndo } from "../src/ai-undo.js";
import { CONTENT_FIELD, editContent, readContent, type ProseMirrorNode } from "../src/collab.js";
import { aiRunProposals, aiRuns, pages, users } from "../src/db/schema.js";
import { ACT_AS_HEADER, INTERNAL_HEADER, INTERNAL_SECRET } from "../src/internal.js";
import { parseMarkdown } from "../src/markdown-in.js";

let app: FastifyInstance;
let boris: Client;
let borisId: string;
let alice: Client;
let aliceId: string;
let team: string;

const fr = (key: Parameters<typeof tIn>[1], params?: Record<string, string | number>) => tIn("fr", key, params);
const DAY = 24 * 3600_000;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  borisId = await boris.id();
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  aliceId = await alice.id();
  team = (await boris.post("/api/workspaces", { name: "Garden team" })).json().workspace.id;
  ok(await boris.put("/api/admin/settings", { aiRuns: true }));
});
afterEach(async () => {
  await app.close();
});

const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  if (res.statusCode >= 300) throw new Error(`${res.statusCode} ${res.body}`);
  return res;
};
const code = (res: { statusCode: number; json(): { error?: string } }) => [res.statusCode, res.json().error];

type Suggested = { id: string; runId: string; url: string };
/** A finished answer of this person with suggestions, as the engine stores them. */
function suggest(changes: [tool: string, args: Record<string, unknown>][], more: { userId?: string; recipe?: string; originId?: string } = {}): Suggested[] {
  const runId = randomUUID();
  app.db
    .insert(aiRuns)
    .values({
      id: runId,
      userId: more.userId ?? borisId,
      origin: "chat",
      originId: more.originId ?? "chat",
      recipe: more.recipe ?? "answer",
      input: { request: { question: "Tidy up the garden" } },
      status: "done",
      result: { text: "Done.", sources: [], notices: [], web: false },
    })
    .run();
  return changes.map(([tool, args], seq) => {
    const id = randomUUID();
    const targetId = (args.rowId ?? args.databaseId ?? args.pageId ?? args.spaceId) as string;
    app.db.insert(aiRunProposals).values({ id, runId, seq, tool, targetId, arguments: args, summary: "A change" }).run();
    return { id, runId, url: `/api/ai/runs/${runId}/proposals/${id}` };
  });
}
/** Applies suggestions one after the other. */
async function applied(changes: [tool: string, args: Record<string, unknown>][], more: Parameters<typeof suggest>[1] = {}, client = boris): Promise<Suggested[]> {
  const made = suggest(changes, more);
  for (const one of made) {
    const { revision } = ok(await client.get(`${one.url}/preview`)).json() as AiProposalPreview;
    const { proposal } = ok(await client.post(`${one.url}/apply`, { revision })).json() as { proposal: AiRunProposalView };
    if (!["applied", "failed"].includes(proposal.status)) throw new Error(JSON.stringify(proposal));
  }
  return made;
}
const one = async (tool: string, args: Record<string, unknown>, ...more: [Parameters<typeof suggest>[1]?, Client?]) => (await applied([[tool, args]], ...more))[0]!;
const undo = async (s: Suggested, client = boris) => (ok(await client.post(`${s.url}/undo`)).json() as { proposal: AiRunProposalView }).proposal;
const redo = async (s: Suggested, client = boris) => (ok(await client.post(`${s.url}/redo`)).json() as { proposal: AiRunProposalView }).proposal;

const OPTIONS = { options: [{ id: "todo", name: "To do" }, { id: "done", name: "Done" }] };
type Base = { id: string; ids: Record<string, string> };
async function database(title: string, columns: [name: string, type: string, config?: object][] = []): Promise<Base> {
  const made = ok(await boris.post("/api/databases", { workspaceId: team, parentId: null, title })).json().database as { id: string; properties: DatabaseProperty[] };
  const ids: Record<string, string> = { title: made.properties.find((p) => p.type === "title")!.id };
  for (const [name, type, config = {}] of columns) ids[name] = ok(await boris.post(`/api/databases/${made.id}/properties`, { name, type, config })).json().property.id;
  return { id: made.id, ids };
}
const rowsOf = async (base: Base) => (await boris.get(`/api/databases/${base.id}`)).json().database.rows as { id: string; title: string; values: Record<string, unknown> }[];
const titles = async (base: Base) => (await rowsOf(base)).map((r) => r.title);
const newRow = async (base: Base, values: Record<string, unknown>) => ok(await boris.post(`/api/databases/${base.id}/rows`, { values })).json().row.id as string;
const setCells = async (base: Base, row: string, values: Record<string, unknown>, client = boris) => ok(await client.patch(`/api/databases/${base.id}/rows/${row}`, { values }));
const contentOf = async (id: string) => ((await boris.get(`/api/pages/${id}/content`)).json().markdown as string).trim();
const inTrash = (id: string) => app.db.select({ at: pages.deletedAt }).from(pages).where(eq(pages.id, id)).get()?.at !== null;
const stored = (s: Suggested) => app.db.select().from(aiRunProposals).where(eq(aiRunProposals.id, s.id)).get()!;

describe("undoing an applied change", () => {
  it("puts new rows into the trash, and brings them back", async () => {
    const base = await database("Shopping");
    await newRow(base, { [base.ids.title!]: "Butter" });
    const s = await one("add_database_row", { databaseId: base.id, rows: [{ values: { [base.ids.title!]: "Milk" } }, { values: { [base.ids.title!]: "Bread" }, markdown: "Rye" }] });
    const [milk, bread] = (await rowsOf(base)).slice(1).map((r) => r.id);
    expect(await undo(s)).toMatchObject({ status: "applied", undo: "undone", left: [] });
    expect(await titles(base)).toEqual(["Butter"]);
    expect([inTrash(milk!), inTrash(bread!)]).toEqual([true, true]);
    expect(await redo(s)).toMatchObject({ undo: "redone", left: [] });
    expect(await titles(base)).toEqual(["Butter", "Milk", "Bread"]);
    // That was the last time.
    expect(code(await boris.post(`${s.url}/undo`))).toEqual([409, "proposal_undone"]);
    expect(code(await boris.post(`${s.url}/redo`))).toEqual([409, "proposal_undone"]);
  });

  it("puts a new page, and one made from a template with all that is in it, into the trash", async () => {
    const page = await one("create_page", { spaceId: team, title: "Beds", markdown: "# Beds" });
    const pageId = stored(page).appliedRef!;
    await undo(page);
    expect(inTrash(pageId)).toBe(true);
    await redo(page);
    expect((await boris.get(`/api/pages/${pageId}`)).statusCode).toBe(200);
    expect(await contentOf(pageId)).toContain("Beds");

    const hub = await one("use_template", { templateId: "builtin:hub", spaceId: team });
    const hubId = stored(hub).appliedRef!;
    expect((await boris.get(`/api/pages/${hubId}`)).statusCode).toBe(200);
    await undo(hub);
    expect(inTrash(hubId)).toBe(true);
    await redo(hub);
    expect((await boris.get(`/api/pages/${hubId}`)).statusCode).toBe(200);
  });

  it("gives cells their values back, but for those that somebody changed since, which it names", async () => {
    const base = await database("Tasks", [["When", "date"], ["State", "select", OPTIONS], ["Place", "text"], ["Sure", "checkbox"], ["Cost", "number"]]);
    const { When, State, Place, Sure, Cost, title } = base.ids as Record<string, string>;
    const row = await newRow(base, { [title!]: "Dentist", [When!]: { start: "2027-03-04T15:00" }, [State!]: "todo", [Cost!]: 12 });
    const after = { [title!]: "Dentist, Alex", [When!]: { start: "2027-03-05T15:00" }, [State!]: "done", [Place!]: "Main street", [Sure!]: true, [Cost!]: null };
    const s = await one("update_database_row", { databaseId: base.id, rowId: row, values: after });
    // Shown as it was made, whatever the cells hold now.
    const seen = ok(await boris.get(`${s.url}/preview`)).json() as AiProposalPreview;
    expect(seen).toMatchObject({ overwrites: 0, problem: null });
    expect((seen.changes[0] as { cells: { property: { name: string }; current: unknown; proposed: unknown; effect: string }[] }).cells.map((c) => [c.property.name, c.current, c.proposed, c.effect]).slice(1)).toEqual([
      ["When", { start: "2027-03-04T15:00" }, { start: "2027-03-05T15:00" }, "replace"],
      ["State", "todo", "done", "replace"],
      ["Place", null, "Main street", "fill"],
      ["Sure", null, true, "fill"],
      ["Cost", 12, null, "clear"],
    ]);
    ok(await alice.get("/api/auth/me"));
    ok(await boris.put(`/api/pages/${base.id}/shares`, { userId: aliceId, role: "editor" }));
    await setCells(base, row, { [Place!]: "Station road" }, alice);
    expect(await undo(s)).toMatchObject({ undo: "undone", left: ["Place"] });
    const now = async () => (await rowsOf(base))[0]!;
    expect(await now()).toMatchObject({ title: "Dentist", values: { [When!]: { start: "2027-03-04T15:00" }, [State!]: "todo", [Place!]: "Station road", [Cost!]: 12 } });
    expect((await now()).values[Sure!]).toBeFalsy();
    // Made again: only what was taken back, and only where nobody wrote since.
    await setCells(base, row, { [State!]: null }, alice);
    expect(await redo(s)).toMatchObject({ undo: "redone", left: ["State"] });
    expect(await now()).toMatchObject({ title: "Dentist, Alex", values: { [When!]: { start: "2027-03-05T15:00" }, [Place!]: "Station road", [Cost!]: null } });
    expect((await now()).values[State!] ?? null).toBeNull();
  });

  it("changes nothing when all of it was changed since, and can then be tried again", async () => {
    const base = await database("Tasks", [["Place", "text"]]);
    const row = await newRow(base, { [base.ids.title!]: "Dentist" });
    const s = await one("update_database_row", { databaseId: base.id, rowId: row, values: { [base.ids.Place!]: "Main street" } });
    await setCells(base, row, { [base.ids.Place!]: "Station road" });
    const res = await boris.post(`${s.url}/undo`);
    expect([...code(res), res.json().message]).toEqual([409, "proposal_stays", fr("error.aiUndoChanged", { what: "Place" })]);
    await setCells(base, row, { [base.ids.Place!]: "Main street" });
    expect(await undo(s)).toMatchObject({ undo: "undone" });
  });

  it("takes out exactly the blocks it added to a page, those still as they were", async () => {
    const page = await boris.createPage(team, "Ideas");
    ok(await boris.post(`/api/pages/${page}/content`, { markdown: "First\n\nMilk" }));
    const s = await one("append_to_page", { pageId: page, markdown: "Milk\n\n- one\n- two\n\nLast" });
    expect(await contentOf(page)).toBe("First\n\nMilk\n\nMilk\n\n- one\n- two\n\nLast");
    // Somebody writes above, below and into the list meanwhile.
    await editContent(app.collab, app.db, page, (d) => {
      const root = d.getXmlFragment(CONTENT_FIELD);
      const line = (text: string) => {
        const p = new Y.XmlElement("paragraph");
        p.insert(0, [new Y.XmlText(text)]);
        return p;
      };
      root.insert(0, [line("Above")]);
      root.insert(root.length, [line("Below")]);
      const list = root.toArray().find((n) => n instanceof Y.XmlElement && n.nodeName === "bulletList") as Y.XmlElement;
      const words = ((list.get(0) as Y.XmlElement).get(0) as Y.XmlElement).get(0) as Y.XmlText;
      words.insert(words.length, " more");
    });
    const undone = await undo(s);
    expect(undone.undo).toBe("undone");
    expect(undone.left).toEqual(["one more two"].map(() => "one two"));
    expect(await contentOf(page)).toBe("Above\n\nFirst\n\nMilk\n\n- one more\n- two\n\nBelow");
    expect(await redo(s)).toMatchObject({ undo: "redone" });
    expect(await contentOf(page)).toBe("Above\n\nFirst\n\nMilk\n\n- one more\n- two\n\nBelow\n\nMilk\n\nLast");
  });

  it("leaves an empty line in a page that held nothing else, and does it for people who have it open", async () => {
    const page = await boris.createPage(team, "Ideas");
    const s = await one("append_to_page", { pageId: page, markdown: "Only this" });
    const open = await app.collab.openDirectConnection(page);
    try {
      await undo(s);
      expect(readContent(app.collab, app.db, page).content).toEqual([{ type: "paragraph" }]);
    } finally {
      await open.disconnect();
    }
    expect(await contentOf(page)).toBe("");
  });

  it("brings a row and a page out of the trash", async () => {
    const base = await database("Tasks");
    const row = await newRow(base, { [base.ids.title!]: "Dentist" });
    const page = await boris.createPage(team, "Old plan");
    const [r, p] = await applied([["trash_row", { pageId: row }], ["trash_row", { pageId: page }]]);
    expect([inTrash(row), inTrash(page)]).toEqual([true, true]);
    expect(ok(await boris.get(`${r!.url}/preview`)).json()).toMatchObject({ changes: [{ kind: "trash", title: "Dentist", what: "row" }], problem: null, proposal: { undo: "ready" } });
    await undo(r!);
    await undo(p!);
    expect(await titles(base)).toEqual(["Dentist"]);
    expect(inTrash(page)).toBe(false);
    await redo(p!);
    expect(inTrash(page)).toBe(true);
  });

  it("undoes what was made of a change that was refused halfway", async () => {
    const base = await database("Tasks", [["Code", "text"]]);
    ok(await boris.put(`/api/databases/${base.id}/unique-constraints`, { constraints: [{ id: "c", propertyIds: [base.ids.Code] }] }));
    const row = (name: string, value: string) => ({ values: { [base.ids.title!]: name, [base.ids.Code!]: value } });
    const s = await one("add_database_row", { databaseId: base.id, rows: [row("A", "1"), row("B", "2"), row("C", "1"), row("D", "4")] });
    expect(stored(s)).toMatchObject({ status: "failed" });
    expect(await titles(base)).toEqual(["A", "B"]);
    expect(await undo(s)).toMatchObject({ status: "failed", undo: "undone", added: 2 });
    expect(await titles(base)).toEqual([]);
  });

  it("has nothing to do for what is gone already, and then can't be redone", async () => {
    const base = await database("Tasks");
    const s = await one("add_database_row", { databaseId: base.id, rows: [{ values: { [base.ids.title!]: "Milk" } }] });
    const { id } = (await rowsOf(base))[0]!;
    ok(await boris.delete(`/api/pages/${id}`));
    ok(await boris.delete(`/api/pages/${id}/permanent`));
    expect(await undo(s)).toMatchObject({ undo: "final", left: [] });
    expect(code(await boris.post(`${s.url}/redo`))).toEqual([409, "proposal_undone"]);
  });

  it("needs the rights of that moment, and stays possible without them", async () => {
    const base = await database("Tasks", [["Place", "text"]]);
    const row = await newRow(base, { [base.ids.title!]: "Dentist" });
    const page = await boris.createPage(team, "Ideas");
    for (const id of [base.id, page]) ok(await boris.put(`/api/pages/${id}/shares`, { userId: aliceId, role: "editor" }));
    const made = await applied(
      [
        ["update_database_row", { databaseId: base.id, rowId: row, values: { [base.ids.Place!]: "Main street" } }],
        ["add_database_row", { databaseId: base.id, rows: [{ values: { [base.ids.title!]: "Milk" } }] }],
        ["append_to_page", { pageId: page, markdown: "More" }],
      ],
      { userId: aliceId },
      alice,
    );
    for (const id of [base.id, page]) ok(await boris.put(`/api/pages/${id}/shares`, { userId: aliceId, role: "viewer" }));
    for (const s of made) expect(code(await alice.post(`${s.url}/undo`))).toEqual([409, "proposal_stays"]);
    expect(await titles(base)).toEqual(["Dentist", "Milk"]);
    expect(await contentOf(page)).toBe("More");
    ok(await boris.put(`/api/pages/${base.id}/shares`, { userId: aliceId, role: "editor" }));
    expect(await undo(made[0]!, alice)).toMatchObject({ undo: "undone" });
    // A locked page stays as it is.
    ok(await boris.put(`/api/pages/${page}/shares`, { userId: aliceId, role: "editor" }));
    ok(await boris.patch(`/api/pages/${page}`, { locked: true }));
    expect(code(await alice.post(`${made[2]!.url}/undo`))).toEqual([409, "proposal_stays"]);
    expect(await contentOf(page)).toBe("More");
  });

  describe("by somebody who may edit a shared place, but hasn't full access to it", () => {
    let base: Base;
    let page: string;
    beforeEach(async () => {
      base = await database("Tasks", [["Code", "text"]]);
      page = await boris.createPage(team, "Ideas");
    });
    const share = async (userId: string, role = "editor") => {
      for (const id of [base.id, page]) ok(await boris.put(`/api/pages/${id}/shares`, { userId, role }));
    };
    async function guest(): Promise<Client> {
      ok(await boris.put("/api/admin/settings", { aiRunGuests: true }));
      const { url } = ok(await boris.post(`/api/pages/${page}/guests`, { email: "gina@example.org", role: "editor" })).json() as { url: string };
      const gina = new Client(app);
      ok(await gina.post(`/api/invitations/${url.split("/invite/")[1]}/accept`, { name: "Gina", email: "gina@example.org", password: "gina-password", locale: "fr" }));
      return gina;
    }

    it.each(["member", "guest"])("works for every tool they could use, and so does making it again: a %s", async (who) => {
      const client = who === "guest" ? await guest() : alice;
      const userId = await client.id();
      await share(userId);
      const row = await newRow(base, { [base.ids.title!]: "Dentist" });
      const [gone, below, added] = await applied(
        [
          ["trash_row", { pageId: row }],
          ["create_page", { spaceId: team, parentId: page, title: "Beds", markdown: "Tulips" }],
          ["add_database_row", { databaseId: base.id, rows: [{ values: { [base.ids.title!]: "Milk" } }, { values: { [base.ids.title!]: "Bread" } }] }],
        ],
        { userId },
        client,
      );
      const pageId = stored(below!).appliedRef!;
      expect([gone, below, added].map((s) => stored(s!).status)).toEqual(["applied", "applied", "applied"]);
      expect([await titles(base), inTrash(pageId)]).toEqual([["Milk", "Bread"], false]);

      for (const s of [gone, below, added]) expect(await undo(s!, client)).toMatchObject({ undo: "undone", left: [] });
      expect([await titles(base), inTrash(pageId)]).toEqual([["Dentist"], true]);
      for (const s of [gone, below, added]) expect(await redo(s!, client)).toMatchObject({ undo: "redone", left: [] });
      expect([await titles(base), inTrash(pageId)]).toEqual([["Milk", "Bread"], false]);
      expect(await contentOf(pageId)).toBe("Tulips");
      // In the app, that still takes full access.
      expect((await client.delete(`/api/pages/${pageId}`)).statusCode).toBe(404);
      expect((await client.post(`/api/pages/${row}/restore`)).statusCode).toBe(404);
      const { events } = (await boris.get("/api/admin/audit?limit=100")).json() as { events: AuditEvent[] };
      expect(events.filter((e) => ["page.trashed", "page.restored"].includes(e.action) && e.target?.id === pageId).map((e) => e.action)).toEqual(["page.restored", "page.trashed"]);
    });

    it("doesn't bring back a row whose unique value is taken by now, nor one that somebody else moved to the trash", async () => {
      await share(aliceId);
      ok(await boris.put(`/api/databases/${base.id}/unique-constraints`, { constraints: [{ id: "c", propertyIds: [base.ids.Code] }] }));
      const row = await newRow(base, { [base.ids.title!]: "Dentist", [base.ids.Code!]: "1" });
      const s = await one("trash_row", { pageId: row }, { userId: aliceId }, alice);
      const other = await newRow(base, { [base.ids.title!]: "Rent", [base.ids.Code!]: "1" });
      expect(code(await alice.post(`${s.url}/undo`))).toEqual([409, "proposal_stays"]);
      await setCells(base, other, { [base.ids.Code!]: "2" });
      ok(await boris.post(`/api/pages/${row}/restore`));
      ok(await boris.delete(`/api/pages/${row}`));
      expect(code(await alice.post(`${s.url}/undo`))).toEqual([409, "proposal_stays"]);
      expect(inTrash(row)).toBe(true);
    });

    it("leaves a page where other people added theirs, one whose place is gone, and all of it to who may only read by now", async () => {
      await share(aliceId);
      const make = (title: string): [string, Record<string, unknown>] => ["create_page", { spaceId: team, parentId: page, title }];
      const [first, second] = await applied([make("Beds"), make("Pots")], { userId: aliceId }, alice);
      const [beds, pots] = [first!, second!].map((s) => stored(s).appliedRef!);
      const inside = ok(await boris.post("/api/pages", { workspaceId: team, parentId: beds, title: "Tulips" })).json().page.id as string;
      const res = await alice.post(`${first!.url}/undo`);
      expect([...code(res), res.json().message]).toEqual([409, "proposal_stays", fr("error.aiUndoRefused", { what: "Beds", reason: fr("error.aiUndoHoldsOthers") })]);
      expect([inTrash(beds!), inTrash(inside)]).toEqual([false, false]);
      // Once that is in the trash itself, nothing of theirs goes along.
      ok(await boris.delete(`/api/pages/${inside}`));
      expect(await undo(first!, alice)).toMatchObject({ undo: "undone" });

      await share(aliceId, "viewer");
      expect(code(await alice.post(`${second!.url}/undo`))).toEqual([409, "proposal_stays"]);
      expect(code(await alice.post(`${first!.url}/redo`))).toEqual([409, "proposal_stays"]);
      await share(aliceId);
      ok(await boris.delete(`/api/pages/${page}`));
      expect(code(await alice.post(`${first!.url}/redo`))).toEqual([409, "proposal_stays"]);
      ok(await boris.post(`/api/pages/${page}/restore`));
      expect(await redo(first!, alice)).toMatchObject({ undo: "redone" });
      expect([inTrash(beds!), inTrash(pots!)]).toEqual([false, false]);
    });
  });

  it("is written into the activity and the log like the change, and keeps the page's history", async () => {
    const page = await boris.createPage(team, "Ideas");
    const s = await one("append_to_page", { pageId: page, markdown: "More" });
    const versions = async () => ((await boris.get(`/api/pages/${page}/history`)).json().versions as { agent: string | null }[]).length;
    const before = await versions();
    await undo(s);
    expect(await versions()).toBeGreaterThanOrEqual(before);
    const activity = (await boris.get("/api/tokens/activity")).json().activity as { agent: string; action: string; pageId: string }[];
    expect(activity.map((a) => [a.agent, a.action, a.pageId])).toEqual([[fr("ai.assistant"), "content.replace", page], [fr("ai.assistant"), "content.append", page]]);
    await redo(s);
    const { events } = (await boris.get("/api/admin/audit?limit=50")).json() as { events: AuditEvent[] };
    expect(events.filter((e) => e.action.startsWith("ai.")).map((e) => [e.action, e.details])).toEqual([
      ["ai.proposal_applied", { tool: "append_to_page" }],
      ["ai.proposal_undone", { tool: "append_to_page" }],
      ["ai.proposal_applied", { tool: "append_to_page" }],
    ]);
  });

  it("is made once, also when it is asked for twice at the same moment", async () => {
    const base = await database("Tasks");
    const s = await one("add_database_row", { databaseId: base.id, rows: [{ values: { [base.ids.title!]: "Milk" } }] });
    const both = await Promise.all([boris.post(`${s.url}/undo`), boris.post(`${s.url}/undo`)]);
    expect(both.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(await titles(base)).toEqual([]);
  });

  it("can be tried again after the server stopped in the middle of it", async () => {
    const base = await database("Tasks");
    const s = await one("add_database_row", { databaseId: base.id, rows: [{ values: { [base.ids.title!]: "Milk" } }] });
    app.db.update(aiRunProposals).set({ undo: { ...stored(s).undo, state: "working", from: "ready" } }).where(eq(aiRunProposals.id, s.id)).run();
    expect(code(await boris.post(`${s.url}/undo`))).toEqual([409, "proposal_undone"]);
    resumeUndo(app.db);
    expect(await undo(s)).toMatchObject({ undo: "undone" });
  });
});

describe("undoing all of an answer", () => {
  it("takes the last change back first, and names what stays of all of them", async () => {
    const base = await database("Tasks", [["Place", "text"]]);
    const row = await newRow(base, { [base.ids.title!]: "Dentist", [base.ids.Place!]: "Home" });
    const page = await boris.createPage(team, "Ideas");
    const cells = (value: string): [string, Record<string, unknown>] => ["update_database_row", { databaseId: base.id, rowId: row, values: { [base.ids.Place!]: value } }];
    const [first] = await applied([cells("Main street"), cells("Station road"), ["append_to_page", { pageId: page, markdown: "More" }]]);
    await editContent(app.collab, app.db, page, (d) => d.getXmlFragment(CONTENT_FIELD).delete(0, 1));
    const res = ok(await boris.post(`/api/ai/runs/${first!.runId}/undo`)).json() as { changes: AiProposalPreview[]; left: string[] };
    expect(res.left).toEqual(["More"]);
    expect(res.changes.map((c) => c.proposal.undo)).toEqual(["undone", "undone", "ready"]);
    expect((await rowsOf(base))[0]!.values[base.ids.Place!]).toBe("Home");
    const again = ok(await boris.post(`/api/ai/runs/${first!.runId}/redo`)).json() as typeof res;
    expect(again.changes.map((c) => c.proposal.undo)).toEqual(["redone", "redone", "ready"]);
    expect((await rowsOf(base))[0]!.values[base.ids.Place!]).toBe("Station road");
    expect(code(await boris.post(`/api/ai/runs/${first!.runId}/redo`))).toEqual([409, "proposal_undone"]);
    // Left alone, the one that stayed says why.
    expect(code(await boris.post(`/api/ai/runs/${first!.runId}/undo`))).toEqual([409, "proposal_stays"]);
  });
});

describe("whose changes these are", () => {
  it("answers somebody else as if there were none, and no token or plugin undoes anything", async () => {
    const base = await database("Tasks");
    ok(await boris.put(`/api/pages/${base.id}/shares`, { userId: aliceId, role: "full" }));
    const s = await one("add_database_row", { databaseId: base.id, rows: [{ values: { [base.ids.title!]: "Milk" } }] });
    const { token } = ok(await boris.post("/api/tokens", { name: "Script", workspaceIds: [team], readOnly: false, expiresInDays: null })).json();
    const own = { [ACT_AS_HEADER]: borisId, [INTERNAL_HEADER]: INTERNAL_SECRET };
    for (const url of [`${s.url}/undo`, `${s.url}/redo`, `/api/ai/runs/${s.runId}/undo`, `/api/ai/runs/${s.runId}/redo`]) {
      expect((await alice.post(url)).statusCode, url).toBe(404);
      expect((await app.inject({ method: "POST", url, headers: { authorization: `Bearer ${token}` } })).statusCode, url).toBe(403);
      expect((await app.inject({ method: "POST", url, headers: own })).statusCode, url).toBe(403);
      expect((await app.inject({ method: "POST", url })).statusCode, url).toBe(401);
    }
    expect((await alice.get(`/api/ai/runs/${s.runId}/changes`)).statusCode).toBe(404);
    expect((await alice.get("/api/ai/changes")).json()).toEqual({ changes: [] });
    // The route behind the text of a page is for the server's own requests.
    const page = await boris.createPage(team, "Ideas");
    const body = { at: 0, blocks: [{ type: "paragraph" }] };
    expect((await boris.post(`/api/pages/${page}/blocks/take-back`, body)).statusCode).toBe(404);
    expect((await app.inject({ method: "POST", url: `/api/pages/${page}/blocks/take-back`, headers: { authorization: `Bearer ${token}` }, payload: body })).statusCode).toBe(403);
    // And so are those to the trash and back, which ask for less than full access; what they do is bound to the person's own doing.
    ok(await boris.put(`/api/pages/${page}/shares`, { userId: aliceId, role: "editor" }));
    const sub = ok(await boris.post("/api/pages", { workspaceId: team, parentId: page, title: "Beds" })).json().page.id as string;
    const hers = { [ACT_AS_HEADER]: aliceId, [INTERNAL_HEADER]: INTERNAL_SECRET };
    for (const way of ["trash", "restore"]) {
      if (way === "restore") ok(await boris.delete(`/api/pages/${sub}`));
      const url = `/api/pages/${sub}/take-back/${way}`;
      expect((await boris.post(url)).statusCode, way).toBe(404);
      expect((await app.inject({ method: "POST", url, headers: { authorization: `Bearer ${token}` } })).statusCode, way).toBe(403);
      expect((await app.inject({ method: "POST", url, headers: hers })).statusCode, way).toBe(404);
    }
    expect(inTrash(sub)).toBe(true);
    expect(await titles(base)).toEqual(["Milk"]);
  });

  it("lists what was changed in the last 30 days, the latest first, also while AI runs are off", async () => {
    const base = await database("Tasks");
    const add = (title: string): [string, Record<string, unknown>] => ["add_database_row", { databaseId: base.id, rows: [{ values: { [base.ids.title!]: title } }] }];
    const [old, last] = [await one(...add("Old")), await one(...add("New"), { recipe: AI_QUICK })];
    suggest([add("Never applied")]);
    const ancient = await one(...add("Ancient"));
    app.db.update(aiRunProposals).set({ decidedAt: new Date(Date.now() - 5_000) }).where(eq(aiRunProposals.id, old.id)).run();
    app.db.update(aiRunProposals).set({ decidedAt: new Date(Date.now() - 31 * DAY) }).where(eq(aiRunProposals.id, ancient.id)).run();
    ok(await boris.put("/api/admin/settings", { aiRuns: false }));
    const list = async () => (ok(await boris.get("/api/ai/changes")).json() as { changes: AiChangeEntry[] }).changes;
    expect((await list()).map((c) => [c.answer, c.via, c.question, c.proposal.place?.title, c.proposal.undo])).toEqual([
      [last.runId, "quick", "Tidy up the garden", "Tasks", "ready"],
      [old.runId, "steps", "Tidy up the garden", "Tasks", "ready"],
    ]);
    // Too long ago, it can't be undone either.
    expect(code(await boris.post(`${ancient.url}/undo`))).toEqual([409, "proposal_undone"]);
    await undo(last);
    expect((await list())[0]!.proposal.undo).toBe("undone");
    expect(ok(await boris.get(`/api/ai/runs/${last.runId}/changes`)).json()).toMatchObject({ changes: [{ proposal: { id: last.id }, changes: [{ kind: "row" }] }] });
  });
});

describe("how long it is kept", () => {
  it("is 30 days, and as long as the conversation and the account", async () => {
    const base = await database("Tasks");
    const add = (title: string): [string, Record<string, unknown>] => ["add_database_row", { databaseId: base.id, rows: [{ values: { [base.ids.title!]: title } }] }];
    const kept = await one(...add("A"), { originId: "kept" });
    const loose = await one(...add("B"), { recipe: AI_QUICK, originId: NO_CONVERSATION });
    const hers = suggest([add("C")], { userId: aliceId })[0]!;
    forgetOldUndo(app.db, Date.now() + 29 * DAY);
    expect(stored(kept).undo).not.toBeNull();
    forgetOldUndo(app.db, Date.now() + 31 * DAY);
    // The change itself stays part of a conversation that is kept; an answer that belongs to none goes.
    expect(stored(kept)).toMatchObject({ status: "applied", undo: null });
    expect(stored(loose)).toBeUndefined();
    expect(await titles(base)).toEqual(["A", "B"]);
    app.aiRuns.delete(borisId, { originId: "kept" });
    expect(stored(kept)).toBeUndefined();
    app.db.delete(users).where(eq(users.id, aliceId)).run();
    expect(stored(hers)).toBeUndefined();
  });
});

describe("finding the blocks that were added", () => {
  const blocks = (markdown: string) => parseMarkdown(markdown).content ?? [];
  it("keeps their order, takes the nearest of equal ones, and names an editor gave them don't count", () => {
    const page = blocks("A\n\nX\n\nB\n\nX\n\nC\n\nX");
    expect(findBlocks(page, blocks("X\n\nC"), 3)).toEqual([3, 4]);
    expect(findBlocks(page, blocks("X\n\nC"), 1)).toEqual([1, 4]);
    expect(findBlocks(page, blocks("C\n\nB"), 2)).toEqual([4, null]);
    expect(findBlocks(page, blocks("Y"), 0)).toEqual([null]);
    const named: ProseMirrorNode[] = page.map((n, i) => ({ ...n, attrs: { ...n.attrs, blockId: `b${i}`, textAlign: null } }));
    expect(findBlocks(named, blocks("X"), 5)).toEqual([5]);
    expect(findBlocks([{ ...page[0]!, attrs: { indent: 1 } }], blocks("A"), 0)).toEqual([null]);
  });
});
