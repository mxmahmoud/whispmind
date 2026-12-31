import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { AI_QUICK, tIn, type AiChangeEntry, type AiProposalPreview, type AiRunProposalView, type AuditEvent, type DatabaseProperty } from "@whispmind/shared";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { findBlocks, forgetOldUndo, NO_CONVERSATION, resumeUndo } from "../src/ai-undo.js";
import { CONTENT_FIELD, editContent, readContent, type ProseMirrorNode } from "../src/collab.js";
import { aiRunProposals, aiRuns, automations, pages, users } from "../src/db/schema.js";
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

  it("takes a reminder away with its note, and sets it again with it", async () => {
    const date = `${new Date(Date.now() + 3 * DAY).toISOString().slice(0, 10)}T08:00`;
    const s = await one("add_reminder", { text: "Water the beds", date, zone: "Europe/Paris" });
    const note = stored(s).appliedRef!;
    const listed = async () => ((await boris.get("/api/reminders")).json().reminders as { pageId: string; date: string }[]).map((r) => [r.pageId, r.date]);
    expect(await listed()).toEqual([[note, date]]);
    expect(await undo(s)).toMatchObject({ undo: "undone", left: [] });
    expect([inTrash(note), await listed()]).toEqual([true, []]);
    expect(await redo(s)).toMatchObject({ undo: "redone", left: [] });
    expect([inTrash(note), await listed()]).toEqual([false, [[note, date]]]);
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
    }, null);
    const undone = await undo(s);
    expect(undone.undo).toBe("undone");
    expect(undone.left).toEqual(["one more two"].map(() => "one two"));
    expect(await contentOf(page)).toBe("Above\n\nFirst\n\nMilk\n\n- one more\n- two\n\nBelow");
    expect(await redo(s)).toMatchObject({ undo: "redone" });
    expect(await contentOf(page)).toBe("Above\n\nFirst\n\nMilk\n\n- one more\n- two\n\nBelow\n\nMilk\n\nLast");
  });

  it("adds to a list right below it, before the empty line that the editor keeps at the end of a page", async () => {
    const page = await boris.createPage(team, "Notes");
    ok(await boris.post(`/api/pages/${page}/content`, { markdown: "- Keys" }));
    // As the editor does once the page is open and ends with a list; the line was typed on once, and emptied.
    await editContent(app.collab, app.db, page, (d) => {
      const line = new Y.XmlElement("paragraph");
      line.insert(0, [new Y.XmlText("")]);
      d.getXmlFragment(CONTENT_FIELD).push([line]);
    }, null);
    const types = () => readContent(app.collab, app.db, page).content!.map((n) => n.type);
    const first = await one("append_to_page", { pageId: page, markdown: "- Lamps" });
    const second = await one("append_to_page", { pageId: page, markdown: "- Salt\n\nThat is all" });
    expect(types()).toEqual(["bulletList", "bulletList", "bulletList", "paragraph", "paragraph"]);
    const all = await contentOf(page);
    expect(await undo(first)).toMatchObject({ undo: "undone", left: [] });
    expect(await undo(second)).toMatchObject({ undo: "undone", left: [] });
    expect([types(), (await contentOf(page)).trim()]).toEqual([["bulletList", "paragraph"], "- Keys"]);
    expect(await redo(first)).toMatchObject({ undo: "redone", left: [] });
    expect(await redo(second)).toMatchObject({ undo: "redone", left: [] });
    expect(await contentOf(page)).toBe(all);
    // An empty page has nothing but such a line: what is added takes its place.
    const empty = await boris.createPage(team, "Empty");
    await editContent(app.collab, app.db, empty, (d) => d.getXmlFragment(CONTENT_FIELD).push([new Y.XmlElement("paragraph")]), null);
    const only = await one("append_to_page", { pageId: empty, markdown: "- Milk" });
    expect(readContent(app.collab, app.db, empty).content!.map((n) => n.type)).toEqual(["bulletList"]);
    expect(await undo(only)).toMatchObject({ undo: "undone", left: [] });
  });

  it("takes out callouts and toggles it added, and none of the blocks above them", async () => {
    const page = await boris.createPage(team, "Ideas");
    ok(await boris.post(`/api/pages/${page}/content`, { markdown: "One\n\nTwo\n\nThree" }));
    const before = await contentOf(page);
    const s = await one("append_to_page", { pageId: page, markdown: "<details>\n<summary>More</summary>\n\nFirst\n\nSecond\n\n</details>\n\n> 💡 Tip\n\nLast" });
    const types = () => readContent(app.collab, app.db, page).content!.map((n) => n.type);
    expect(types()).toEqual(["paragraph", "paragraph", "paragraph", "details", "callout", "paragraph"]);
    const with_ = await contentOf(page);
    expect(await undo(s)).toMatchObject({ undo: "undone", left: [] });
    expect(await contentOf(page)).toBe(before);
    expect(await redo(s)).toMatchObject({ undo: "redone", left: [] });
    expect(await contentOf(page)).toBe(with_);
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

  it("says that what was deleted for good doesn't come back, by the name it had", async () => {
    const base = await database("Tasks");
    const forGood = async (...ids: string[]) => {
      for (const id of ids) ok(await boris.delete(`/api/pages/${id}/permanent`));
    };
    const row = await newRow(base, { [base.ids.title!]: "Dentist" });
    const trashed = await one("trash_row", { pageId: row });
    await forGood(row);
    const refused = await boris.post(`${trashed.url}/undo`);
    expect(code(refused)).toEqual([409, "proposal_stays"]);
    expect(refused.json().details).toMatchObject({ left: ["Dentist"], stays: [] });

    const rows = await one("add_database_row", { databaseId: base.id, rows: [{ values: { [base.ids.title!]: "Milk" } }, { values: { [base.ids.title!]: "Bread" } }] });
    const [milk, bread] = (await rowsOf(base)).map((r) => r.id);
    await undo(rows);
    await forGood(milk!);
    expect(await redo(rows)).toMatchObject({ undo: "redone", left: ["Milk"] });
    expect(await titles(base)).toEqual(["Bread"]);

    const page = await one("create_page", { spaceId: team, title: "Beds" });
    await undo(page);
    await forGood(stored(page).appliedRef!);
    expect(code(await boris.post(`${page.url}/redo`))).toEqual([409, "proposal_stays"]);
    expect(inTrash(bread!)).toBe(false);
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
      expect([...code(res), res.json().message]).toEqual([409, "proposal_stays", fr("error.aiUndoAdded", { what: "Beds" })]);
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

describe("what others did since", () => {
  let base: Base;
  /** Milk and bread, added by the assistant in a space that Alice writes in too. */
  let s: Suggested;
  let milk: string;
  let bread: string;
  beforeEach(async () => {
    ok(await boris.put(`/api/workspaces/${team}/members`, { userId: aliceId, role: "editor" }));
    base = await database("Shopping", [["Place", "text"], ["Kind", "select", OPTIONS]]);
    s = await one("add_database_row", { databaseId: base.id, rows: [{ values: { [base.ids.title!]: "Milk" }, markdown: "Two litres" }, { values: { [base.ids.title!]: "Bread" } }] });
    [milk, bread] = (await rowsOf(base)).map((r) => r.id) as [string, string];
  });
  const sharedPage = async () => {
    const page = await one("create_page", { spaceId: team, title: "Beds", markdown: "Tulips" });
    return { page, id: stored(page).appliedRef! };
  };
  const upload = async (client: Client, page: string) => {
    const boundary = "----test";
    const payload = `--${boundary}\r\ncontent-disposition: form-data; name="file"; filename="plan.txt"\r\ncontent-type: text/plain\r\n\r\nA plan\r\n--${boundary}--\r\n`;
    ok(await app.inject({ method: "POST", url: `/api/pages/${page}/attachments`, headers: { cookie: client.cookie, "content-type": `multipart/form-data; boundary=${boundary}` }, payload }));
  };

  it.each([
    ["cells", () => setCells(base, milk, { [base.ids.Place!]: "Market" }, alice)],
    ["cells", async () => ok(await alice.patch(`/api/pages/${milk}`, { title: "Oat milk" }))],
    ["text", async () => ok(await alice.post(`/api/pages/${milk}/content`, { markdown: "Better three" }))],
    ["comments", async () => ok(await alice.post(`/api/pages/${milk}/comments`, { body: "Which one?" }))],
    ["files", () => upload(alice, milk)],
    ["pages", async () => alice.createPage(team, "Recipes", milk)],
  ] as [string, () => Promise<unknown>][])("keep a row out of the trash: %s of somebody else", async (added, change) => {
    await change();
    const undone = await undo(s);
    const title = added === "cells" && (await titles(base)).includes("Oat milk") ? "Oat milk" : "Milk";
    expect(undone).toMatchObject({ undo: "undone", left: [title], stays: [{ id: milk, kind: "row", title, added: [added], pages: added === "pages" ? ["Recipes"] : [], more: 0, mayTrash: true }] });
    expect(await titles(base)).toEqual([title]);
    expect(inTrash(bread)).toBe(true);

    // All the same: a request of its own, with what was looked at.
    const trash = (pages: { id: string; revision: string }[], client = boris) => client.post(`${s.url}/trash`, { pages });
    const [seen] = undone.stays;
    expect(code(await trash([{ id: bread, revision: seen!.revision }]))).toEqual([409, "proposal_undone"]);
    expect((await trash([{ id: milk, revision: seen!.revision }], alice)).statusCode).toBe(404);
    await setCells(base, milk, { [base.ids.Place!]: "Station" }, alice);
    const stale = await trash([{ id: milk, revision: seen!.revision }]);
    expect(code(stale)).toEqual([409, "proposal_stays"]);
    const [now] = (ok(await boris.get(`${s.url}/preview`)).json() as AiProposalPreview).proposal.stays;
    expect(now!.added).toContain("cells");
    expect(stale.json().details.stays).toEqual([now]);
    const gone = ok(await trash([{ id: milk, revision: now!.revision }])).json().proposal as AiRunProposalView;
    expect(gone).toMatchObject({ undo: "undone", left: [], stays: [] });
    expect(await titles(base)).toEqual([]);
    // It is part of the undo: made again, both are back.
    expect(await redo(s)).toMatchObject({ undo: "redone", left: [] });
    expect((await titles(base)).sort()).toEqual(["Bread", title].sort());
  });

  it("keep a page with full access out of the trash too, and nothing is done when all of it stays", async () => {
    const { page, id } = await sharedPage();
    ok(await alice.post(`/api/pages/${id}/content`, { markdown: "And roses" }));
    const below = await alice.createPage(team, "Watering", id);
    const res = await boris.post(`${page.url}/undo`);
    expect([...code(res), res.json().message]).toEqual([409, "proposal_stays", fr("error.aiUndoAdded", { what: "Beds" })]);
    expect(res.json().details).toMatchObject({ left: ["Beds"], stays: [{ id, kind: "page", title: "Beds", added: ["text", "pages"], pages: ["Watering"], mayTrash: true }] });
    expect([inTrash(id), inTrash(below)]).toEqual([false, false]);
    // The card read again says so, and it can be tried again.
    const { proposal } = ok(await boris.get(`${page.url}/preview`)).json() as AiProposalPreview;
    expect(proposal).toMatchObject({ undo: "ready", left: ["Beds"], stays: [{ id }] });
    const gone = ok(await boris.post(`${page.url}/trash`, { pages: [{ id, revision: proposal.stays[0]!.revision }] })).json().proposal as AiRunProposalView;
    expect(gone).toMatchObject({ undo: "undone", left: [], stays: [] });
    expect((await alice.get(`/api/pages/${below}`)).statusCode).toBe(404);
    await redo(page);
    expect((await alice.get(`/api/pages/${below}`)).statusCode).toBe(200);
  });

  it("count while they are still being typed, and also when somebody else wrote last", async () => {
    const { page, id } = await sharedPage();
    const typing = async (userId: string, text: string) => {
      const open = await app.collab.openDirectConnection(id, { userId, session: "" });
      await open.transact((d) => {
        const p = new Y.XmlElement("paragraph");
        p.insert(0, [new Y.XmlText(text)]);
        d.getXmlFragment(CONTENT_FIELD).insert(0, [p]);
      });
      return open;
    };
    const hers = await typing(aliceId, "Hers");
    expect(code(await boris.post(`${page.url}/undo`))).toEqual([409, "proposal_stays"]);
    const his = await typing(borisId, "His");
    await hers.disconnect();
    await his.disconnect();
    expect(app.db.select().from(pages).where(eq(pages.id, id)).get()!.updatedBy).toBe(borisId);
    expect(code(await boris.post(`${page.url}/undo`))).toEqual([409, "proposal_stays"]);
  });

  it("don't when it was the person's own doing, a routine's, or a look at the page only", async () => {
    await setCells(base, milk, { [base.ids.Place!]: "Market" });
    ok(await boris.post(`/api/pages/${milk}/comments`, { body: "Which one?" }));
    await boris.createPage(team, "Recipes", milk);
    app.db
      .insert(automations)
      .values({ id: randomUUID(), databaseId: base.id, name: "R", enabled: true, trigger: { type: "property_changed", propertyId: base.ids.Place, to: null }, steps: [{ type: "update_row", values: { [base.ids.Kind!]: "Done" } }], createdBy: aliceId })
      .run();
    await setCells(base, bread, { [base.ids.Place!]: "Bakery" });
    await app.automations.idle();
    expect((await rowsOf(base)).find((r) => r.id === bread)!.values[base.ids.Kind!]).toBe("done");
    // An editor that is only opened gives the blocks names.
    const { page, id } = await sharedPage();
    const open = await app.collab.openDirectConnection(id, { userId: aliceId, session: "" });
    await open.transact((d) => (d.getXmlFragment(CONTENT_FIELD).get(0) as Y.XmlElement).setAttribute("blockId", "b1"));
    await open.disconnect();
    expect(await undo(s)).toMatchObject({ undo: "undone", left: [], stays: [] });
    expect(await undo(page)).toMatchObject({ undo: "undone", left: [] });
    expect(inTrash(id)).toBe(true);
  });

  it("aren't moved to the trash all the same by who may not move them there in the app", async () => {
    const page = await boris.createPage(team, "Ideas");
    ok(await boris.put(`/api/workspaces/${team}/members`, { userId: aliceId, role: "viewer" }));
    ok(await boris.put(`/api/pages/${page}/shares`, { userId: aliceId, role: "editor" }));
    const made = await one("create_page", { spaceId: team, parentId: page, title: "Beds" }, { userId: aliceId }, alice);
    const id = stored(made).appliedRef!;
    ok(await boris.post(`/api/pages/${id}/content`, { markdown: "Tulips" }));
    const { stays } = (await alice.post(`${made.url}/undo`)).json().details as { stays: AiRunProposalView["stays"] };
    expect(stays).toMatchObject([{ id, mayTrash: false }]);
    expect(code(await alice.post(`${made.url}/trash`, { pages: [{ id, revision: stays[0]!.revision }] }))).toEqual([409, "proposal_stays"]);
    expect(inTrash(id)).toBe(false);
    // Out of reach, nothing of it is shown any more.
    ok(await boris.put(`/api/workspaces/${team}/members`, { userId: aliceId, role: "viewer" }));
    ok(await boris.delete(`/api/pages/${page}/shares/${aliceId}`));
    ok(await boris.delete(`/api/workspaces/${team}/members/${aliceId}`));
    ok(await boris.patch(`/api/pages/${id}`, { title: "Secret beds" }));
    const { proposal } = ok(await alice.get(`${made.url}/preview`)).json() as AiProposalPreview;
    expect(proposal).toMatchObject({ left: ["Beds"], stays: [] });
    expect(JSON.stringify((await alice.post(`${made.url}/undo`)).json())).not.toContain("Secret");
  });
});

describe("giving cells back", () => {
  let base: Base;
  let row: string;
  beforeEach(async () => {
    ok(await boris.put(`/api/workspaces/${team}/members`, { userId: aliceId, role: "editor" }));
    base = await database("Tasks", [["Code", "text"], ["Note", "text"], ["Kind", "select", OPTIONS]]);
    row = await newRow(base, { [base.ids.title!]: "Plan", [base.ids.Code!]: "1", [base.ids.Note!]: "old", [base.ids.Kind!]: "todo" });
  });
  const change = (values: Record<string, unknown>) => one("update_database_row", { databaseId: base.id, rowId: row, values });
  const values = async () => (await rowsOf(base)).find((r) => r.id === row)!.values;

  it("doesn't keep the others from it when one can't have its value back", async () => {
    ok(await boris.put(`/api/databases/${base.id}/unique-constraints`, { constraints: [{ id: "c", propertyIds: [base.ids.Code] }] }));
    const s = await change({ [base.ids.Code!]: "2", [base.ids.Note!]: "new" });
    // Somebody has taken the old code meanwhile.
    await newRow(base, { [base.ids.title!]: "Other", [base.ids.Code!]: "1" });
    expect(await undo(s)).toMatchObject({ undo: "undone", left: ["Code"] });
    expect(await values()).toMatchObject({ [base.ids.Code!]: "2", [base.ids.Note!]: "old" });
    // Made again: only what was taken back.
    expect(await redo(s)).toMatchObject({ undo: "redone", left: [] });
    expect(await values()).toMatchObject({ [base.ids.Code!]: "2", [base.ids.Note!]: "new" });
  });

  it("leaves one whose column takes other values by now, and doesn't write an option's id into a text", async () => {
    const s = await change({ [base.ids.Kind!]: null, [base.ids.Note!]: "new" });
    ok(await boris.post(`/api/databases/${base.id}/properties/${base.ids.Kind}/convert`, { type: "text" }));
    expect(await undo(s)).toMatchObject({ undo: "undone", left: ["Kind"] });
    const now = await values();
    expect([now[base.ids.Kind!] ?? null, now[base.ids.Note!]]).toEqual([null, "old"]);
  });

  it("never writes over an edit of the same moment, whichever comes first", async () => {
    const note = base.ids.Note!;
    for (let i = 0; i < 30; i++) {
      await setCells(base, row, { [note]: "old" });
      const s = await change({ [note]: "new" });
      const edit = () => alice.patch(`/api/databases/${base.id}/rows/${row}`, { values: { [note]: `hers ${i}` } });
      const [first, second] = i % 2 ? [edit(), boris.post(`${s.url}/undo`)] : [boris.post(`${s.url}/undo`), edit()];
      const statuses = (await Promise.all([first, second])).map((r) => r.statusCode);
      expect(statuses[i % 2 ? 0 : 1]).toBe(200);
      expect((await values())[note]).toBe(`hers ${i}`);
    }
  });

  it("compares and writes in one go: a cell that changed on the way is refused, whoever asks", async () => {
    const url = `/api/databases/${base.id}/rows/${row}`;
    const body = { values: { [base.ids.Note!]: "x", [base.ids.Code!]: "y" }, expected: { [base.ids.Note!]: { type: "text", value: "other" }, [base.ids.Code!]: { type: "text", value: "1" } } };
    const headers = { [ACT_AS_HEADER]: borisId, [INTERNAL_HEADER]: INTERNAL_SECRET };
    const res = await app.inject({ method: "PATCH", url, headers, payload: body });
    expect([res.statusCode, res.json().error, res.json().details]).toEqual([409, "cells_changed", { changed: [base.ids.Note] }]);
    expect(await values()).toMatchObject({ [base.ids.Note!]: "old", [base.ids.Code!]: "1" });
    // A person too can say what they saw, as the widgets of the Android app do.
    const theirs = await boris.patch(url, body);
    expect([theirs.statusCode, theirs.json().error]).toEqual([409, "cells_changed"]);
    expect(await values()).toMatchObject({ [base.ids.Note!]: "old" });
    ok(await boris.patch(url, { ...body, expected: { [base.ids.Note!]: { type: "text", value: "old" } } }));
    expect(await values()).toMatchObject({ [base.ids.Note!]: "x" });
  });

  it("takes what a cell is expected to hold by names too, and says so when that can't be said of a column", async () => {
    const url = `/api/databases/${base.id}/rows/${row}`;
    ok(await boris.post(`/api/databases/${base.id}/properties`, { name: "Twice", type: "formula", config: { expression: "1 + 1" } }));
    const state = ok(await boris.post(`/api/databases/${base.id}/properties`, { name: "State", type: "select", config: { options: [{ id: "o1", name: "Open", color: "blue" }] } })).json().property.id as string;
    const sent = async (expected: object, values: object = { Note: "x" }) => {
      const res = await boris.patch(url, { values, expected });
      return [res.statusCode, res.json().error];
    };
    const text = (value: string) => ({ type: "text", value });
    for (const [expected, error] of [
      [{ Twice: { type: "formula", value: 2 } }, "computed_property"],
      [{ Nowhere: text("old") }, "unknown_property"],
      [{ Note: text("old"), [base.ids.Note!]: text("other") }, "ambiguous_property"],
    ] as const)
      expect(await sent(expected)).toEqual([400, error]);
    expect(await sent({ note: text("other") })).toEqual([409, "cells_changed"]);
    expect(await values()).toMatchObject({ [base.ids.Note!]: "old" });
    expect(await sent({ note: text("old"), State: { type: "select", value: null } }, { Note: "x", State: "Open" })).toEqual([200, undefined]);
    // An option by its name, as in the values.
    expect(await sent({ State: { type: "select", value: "open" } }, { Note: "y" })).toEqual([200, undefined]);
    expect(await values()).toMatchObject({ [base.ids.Note!]: "y", [state]: "o1" });
  });

  it("names a column as the person knew it, once they can't see the row any more", async () => {
    const s = await one("update_database_row", { databaseId: base.id, rowId: row, values: { [base.ids.Note!]: "new" } }, { userId: aliceId }, alice);
    ok(await boris.delete(`/api/workspaces/${team}/members/${aliceId}`));
    ok(await boris.patch(`/api/databases/${base.id}/properties/${base.ids.Note}`, { name: "Hidden" }));
    const res = await alice.post(`${s.url}/undo`);
    expect(code(res)).toEqual([409, "proposal_stays"]);
    expect(res.json().details.left).toEqual(["Note"]);
    expect(res.body).not.toContain("Hidden");
  });
});

describe("taking a text out", () => {
  it("never takes somebody else's that reads the same", async () => {
    const page = await boris.createPage(team, "Ideas");
    ok(await boris.post(`/api/pages/${page}/content`, { markdown: "First" }));
    const s = await one("append_to_page", { pageId: page, markdown: "Thanks" });
    await editContent(app.collab, app.db, page, (d) => {
      const root = d.getXmlFragment(CONTENT_FIELD);
      root.delete(1, 1);
      const p = new Y.XmlElement("paragraph");
      p.insert(0, [new Y.XmlText("Thanks")]);
      root.insert(0, [p]);
    }, null);
    const res = await boris.post(`${s.url}/undo`);
    expect([...code(res), res.json().details.left]).toEqual([409, "proposal_stays", ["Thanks"]]);
    expect(await contentOf(page)).toBe("Thanks\n\nFirst");
  });

  it("finds it again in a page that an app wrote anew as a whole", async () => {
    const page = await boris.createPage(team, "Ideas");
    ok(await boris.post(`/api/pages/${page}/content`, { markdown: "First" }));
    const s = await one("append_to_page", { pageId: page, markdown: "Thanks" });
    ok(await boris.put(`/api/pages/${page}/content`, { markdown: "First\n\nThanks\n\nMore" }));
    expect(await undo(s)).toMatchObject({ undo: "undone", left: [] });
    expect(await contentOf(page)).toBe("First\n\nMore");
  });
});

describe("undoing all of an answer", () => {
  it("takes the last change back first, and names what stays of all of them", async () => {
    const base = await database("Tasks", [["Place", "text"]]);
    const row = await newRow(base, { [base.ids.title!]: "Dentist", [base.ids.Place!]: "Home" });
    const page = await boris.createPage(team, "Ideas");
    const cells = (value: string): [string, Record<string, unknown>] => ["update_database_row", { databaseId: base.id, rowId: row, values: { [base.ids.Place!]: value } }];
    const [first] = await applied([cells("Main street"), cells("Station road"), ["append_to_page", { pageId: page, markdown: "More" }]]);
    await editContent(app.collab, app.db, page, (d) => d.getXmlFragment(CONTENT_FIELD).delete(0, 1), null);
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

  it("is still said of what was taken back once that is over: it never passes for made again", async () => {
    const base = await database("Tasks");
    const add = (title: string): [string, Record<string, unknown>] => ["add_database_row", { databaseId: base.id, rows: [{ values: { [base.ids.title!]: title } }] }];
    const [stays, back, again] = [await one(...add("A")), await one(...add("B")), await one(...add("C"))];
    await undo(back);
    await undo(again);
    ok(await boris.post(`${again.url}/redo`));
    const now = async (of: Suggested) => (ok(await boris.get(`/api/ai/runs/${of.runId}/changes`)).json() as { changes: AiProposalPreview[] }).changes[0]!.proposal.undo;
    const all = async () => [await now(stays), await now(back), await now(again)];
    expect(await all()).toEqual(["ready", "undone", "redone"]);
    app.db.update(aiRunProposals).set({ decidedAt: new Date(Date.now() - 31 * DAY) }).run();
    expect(await all()).toEqual([null, "final", null]);
    // What it took is cleared all the same, and nothing brings it back.
    forgetOldUndo(app.db);
    expect([stored(stays).undo, stored(back).undo, stored(again).undo]).toEqual([null, { state: "final" }, null]);
    expect(await all()).toEqual([null, "final", null]);
    expect(code(await boris.post(`${back.url}/redo`))).toEqual([409, "proposal_undone"]);
    expect(await titles(base)).toEqual(["A", "C"]);
  });
});

describe("finding the blocks that were added", () => {
  const blocks = (markdown: string) => parseMarkdown(markdown).content ?? [];
  const named = (from: number, count: number) => Array.from({ length: count }, (_, i) => `n${from + i}`);
  /** "X" and "C", put below "B" in a page that reads "A X B". */
  const added = { blocks: blocks("X\n\nC"), names: ["n3", "n4"], at: 3, above: { block: blocks("B")[0]!, name: "n2" } };

  it("knows a block by its name, wherever it stands, and never takes another one that reads the same", () => {
    expect(findBlocks(blocks("A\n\nX\n\nB\n\nX\n\nC"), named(0, 5), added)).toEqual([3, 4]);
    // Moved up by what was put above, and with somebody's own "X" in its place.
    expect(findBlocks(blocks("X\n\nA\n\nX\n\nB\n\nX\n\nC"), ["m1", ...named(0, 5)], added)).toEqual([4, 5]);
    // Taken out by somebody, who wrote the same at the top, and then in the same place.
    expect(findBlocks(blocks("X\n\nA\n\nX\n\nB\n\nC"), ["m1", "n0", "n1", "n2", "n4"], added)).toEqual([null, 4]);
    expect(findBlocks(blocks("A\n\nX\n\nB\n\nX\n\nC"), ["n0", "n1", "n2", "m1", "n4"], added)).toEqual([null, 4]);
  });

  it("leaves one that was changed, but for the names an editor gave it", () => {
    const page: ProseMirrorNode[] = blocks("A\n\nX\n\nB\n\nX\n\nC").map((n, i) => ({ ...n, attrs: { ...n.attrs, blockId: `b${i}`, textAlign: null } }));
    expect(findBlocks(page, named(0, 5), added)).toEqual([3, 4]);
    expect(findBlocks([...page.slice(0, 3), { ...page[3]!, attrs: { indent: 1 } }, page[4]!], named(0, 5), added)).toEqual([null, 4]);
  });

  it("goes by the place and the block above in a page that was written anew as a whole", () => {
    const anew = (n: number) => Array.from({ length: n }, (_, i) => `other${i}`);
    expect(findBlocks(blocks("A\n\nX\n\nB\n\nX\n\nC"), anew(5), added)).toEqual([3, 4]);
    // Something was put above, and one of them was changed.
    expect(findBlocks(blocks("Z\n\nA\n\nB\n\nX changed\n\nC\n\nMore"), anew(6), added)).toEqual([null, 4]);
    // Of several that read like the one above, the one that has them below it.
    expect(findBlocks(blocks("B\n\nB\n\nX\n\nC"), anew(4), added)).toEqual([2, 3]);
    // The same text elsewhere is somebody's own.
    expect(findBlocks(blocks("X\n\nA\n\nB\n\nD\n\nX\n\nC"), anew(6), added)).toEqual([null, null]);
    expect(findBlocks(blocks("X\n\nC"), anew(2), added)).toEqual([null, null]);
    // Nothing stood above it: whether this is what was added can't be told.
    expect(findBlocks(blocks("X\n\nC"), anew(2), { ...added, at: 0, above: null })).toEqual([null, null]);
  });
});
