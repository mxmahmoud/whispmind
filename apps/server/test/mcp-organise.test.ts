import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { dayIn, timeIn, type AgentActivity, type DatabaseProperty, type DatabaseViewInfo } from "@whispmind/shared";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { readContent, writeContent, type ProseMirrorNode } from "../src/collab.js";
import { databaseProperties, pages } from "../src/db/schema.js";
import { oneCallAtATime } from "../src/image-import.js";

let app: FastifyInstance;
let boris: Client;
let near: string;
let far: string;
let base: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  near = (await boris.post("/api/workspaces", { name: "Pool" })).json().workspace.id;
  far = (await boris.post("/api/workspaces", { name: "Office" })).json().workspace.id;
  base = await app.listen({ port: 0, host: "127.0.0.1" });
});
afterEach(async () => {
  await app.close();
});

type Tool = <T = any>(name: string, args?: Record<string, unknown>) => Promise<T>;
const ok = (res: { statusCode: number; body: string; json(): any }) => {
  if (res.statusCode >= 300) throw new Error(`${res.statusCode} ${res.body}`);
  return res.json();
};
const newToken = async (workspaceIds: string[], readOnly = false, owner = boris) => (ok(await owner.post("/api/tokens", { name: "Agent", workspaceIds, readOnly, expiresInDays: null })) as { token: string }).token;
/** An agent with a token of its own; a tool that refuses throws what it said. */
async function agent(workspaceIds = [near], readOnly = false, owner = boris): Promise<Tool> {
  const bearer = await newToken(workspaceIds, readOnly, owner);
  const client = new McpClient({ name: "test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${bearer}` } } }));
  return async (name, args = {}) => {
    const res = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    const { text } = res.content[0]!;
    if (res.isError) throw new Error(text);
    return JSON.parse(name === "read_page" ? text.slice(0, text.indexOf("\n\n")) : text);
  };
}
type Base = { id: string; properties: DatabaseProperty[]; views: DatabaseViewInfo[] };
const database = async (title: string, workspaceId = near, parentId: string | null = null) => ok(await boris.post("/api/databases", { workspaceId, parentId, title })).database as Base;
const schema = async (id: string) => ok(await boris.get(`/api/databases/${id}`)).database as Base & { rows: { id: string; title: string; values: Record<string, unknown> }[] };
const column = async (base: string, name: string, type: string, config: object = {}, more: object = {}) => ok(await boris.post(`/api/databases/${base}/properties`, { name, type, config, ...more })).property as DatabaseProperty;
const row = async (base: string, values: Record<string, unknown> = {}) => ok(await boris.post(`/api/databases/${base}/rows`, { values })).row.id as string;
const kids = async (space: string, parentId: string | null) => (ok(await boris.get(`/api/workspaces/${space}/pages`)).pages as { id: string; parentId: string | null; title: string }[]).filter((p) => p.parentId === parentId).map((p) => p.title);
/** What the tokens of this person did, the latest first. */
const activity = async () => (ok(await boris.get("/api/tokens/activity")).activity as AgentActivity[]).map((a) => [a.action, a.pageId]);
const steps = (config: unknown) => (config as { steps: { type: string; databaseId?: string }[] }).steps.map((s) => s.databaseId ?? s.type);
const buttonsOf = (id: string) => (readContent(app.collab, app.db, id).content ?? []).filter((n) => n.type === "buttonBlock").map((n) => steps(n.attrs!.config));

describe("copies made with a token", () => {
  it("copies a page with all that is under it, right after it", async () => {
    const page = await boris.createPage(near, "Lanes");
    await boris.createPage(near, "After");
    await boris.createPage(near, "Rules", page);
    const table = await database("Times", near, page);
    ok(await boris.post(`/api/databases/${table.id}/automations`, { name: "Tidy", trigger: { type: "row_added" }, steps: [{ type: "add_row", databaseId: table.id, values: {} }] }));
    const tool = await agent();
    const copy = await tool("duplicate_page", { pageId: page });
    expect(copy).toEqual({ id: expect.any(String), title: "Lanes (copie)", url: `http://localhost:3000/page/${copy.id}`, automations: { added: 1, paused: 1, left: 0 } });
    expect(await kids(near, null)).toEqual(["Lanes", "Lanes (copie)", "After"]);
    expect(await kids(near, copy.id)).toEqual(["Rules", "Times"]);
    expect((await activity())[0]).toEqual(["page.create", copy.id]);
  });

  it("leaves out the steps of buttons that lead elsewhere, and says so", async () => {
    const [mine, other] = [await database("Mine"), await database("Other", far)];
    const add = (databaseId: string) => ({ type: "add_row", databaseId, values: {} });
    const button = { label: "Go", steps: [add(mine.id), add(other.id), { type: "webhook", url: "https://example.org/hook" }] };
    const block = (config: object): ProseMirrorNode => ({ type: "buttonBlock", attrs: { config } });
    const page = await boris.createPage(near, "Lanes");
    const within = await database("Within", near, page);
    ok(await boris.post(`/api/databases/${within.id}/properties`, { name: "Run", type: "button", config: { button } }));
    // A step to a database that is copied along goes to the copy.
    const content = { type: "doc", content: [block({ ...button, steps: [...button.steps, add(within.id)] }), block({ label: "Empty", steps: [] })] };
    await writeContent(app.collab, app.db, page, content, null);
    const tool = await agent();
    const { id, leftOut } = await tool("duplicate_page", { pageId: page });
    expect(leftOut).toEqual({ steps: 2, columns: ["Run"] });
    const copied = app.db.select().from(pages).where(eq(pages.parentId, id)).get()!.id;
    expect(buttonsOf(id)).toEqual([[mine.id, "webhook", copied], []]);
    expect(steps((await schema(copied)).properties.find((p) => p.name === "Run")!.config.button)).toEqual([mine.id, "webhook"]);
    // The original is as it was, and so is the copy that a person makes, or a token that reaches both spaces.
    expect(buttonsOf(page)[0]).toEqual([mine.id, other.id, "webhook", within.id]);
    expect(buttonsOf(ok(await boris.post(`/api/pages/${page}/duplicate`)).page.id)[0]).toHaveLength(4);
    expect(await (await agent([near, far]))("duplicate_page", { pageId: page })).not.toHaveProperty("leftOut");

    // A row of its own is copied that way too. One that starts from its database's template keeps what a person set up there.
    const base = await database("Rows");
    const { id: template } = await tool("create_row_template", { databaseId: base.id, title: "Swim" });
    await writeContent(app.collab, app.db, template, { type: "doc", content: [block(button)] }, null);
    await tool("set_default_row_template", { databaseId: base.id, templateId: template });
    const added = await tool("add_database_row", { databaseId: base.id, values: {} });
    expect(buttonsOf(added.id)[0]).toHaveLength(3);
    const twin = await tool("duplicate_database_row", { databaseId: base.id, rowId: added.id });
    expect(twin.leftOut).toEqual({ steps: 1, columns: [] });
    expect(buttonsOf(twin.id)[0]).toHaveLength(2);
    // And a template page.
    ok(await boris.patch(`/api/pages/${page}`, { template: true }));
    expect(await tool("use_template", { templateId: page, spaceId: near })).toMatchObject({ leftOut: { steps: 2, columns: ["Run"] } });
  });

  it("are made one at a time for each person, and only where the token may write", async () => {
    const page = await boris.createPage(near, "Lanes");
    const bearer = await newToken([near]);
    const copy = () => new Client(app).post(`/api/pages/${page}/duplicate`, {}, { authorization: `Bearer ${bearer}` });
    // While another one is made. Somebody at the app isn't held up.
    await oneCallAtATime(app, `copy:${await boris.id()}`, async () => {
      const res = await copy();
      expect([res.statusCode, res.json().error]).toEqual([429, "copy_running"]);
      ok(await boris.post(`/api/pages/${page}/duplicate`));
    });
    ok(await copy());
    await expect((await agent([far]))("duplicate_page", { pageId: page })).rejects.toThrow();
    expect((await new Client(app).post(`/api/pages/${page}/duplicate`, {}, { authorization: `Bearer ${await newToken([near], true)}` })).json().error).toBe("token_read_only");
    expect((await kids(near, null)).length).toBe(3);
  });
});

describe("moving pages", () => {
  it("puts a page at its place, and into another space only when that is confirmed", async () => {
    const [a, b, c] = [await boris.createPage(near, "A"), await boris.createPage(near, "B"), await boris.createPage(near, "C")];
    await boris.createPage(near, "Under", c);
    const there = await boris.createPage(far, "There");
    const tool = await agent([near, far]);
    expect(await tool("move_page", { pageId: c, parentId: null, index: 0 })).toEqual({ ok: true });
    expect(await kids(near, null)).toEqual(["C", "A", "B"]);
    await tool("move_page", { pageId: b, parentId: a });
    expect(await kids(near, a)).toEqual(["B"]);
    await expect(tool("move_page", { pageId: c, parentId: null, spaceId: far })).rejects.toThrow("Pass confirm: true");
    expect(await kids(near, null)).toEqual(["C", "A"]);
    // Naming the space it is in asks for nothing.
    expect(await tool("move_page", { pageId: c, parentId: null, spaceId: near })).toEqual({ ok: true });
    expect(await tool("move_page", { pageId: c, parentId: null, spaceId: far, index: 0, confirm: true })).toEqual({ ok: true, movedPages: 2 });
    expect([await kids(near, null), await kids(far, null), await kids(far, c)]).toEqual([["A"], ["C", "There"], ["Under"]]);
    expect((await activity())[0]).toEqual(["page.move", c]);
    await expect(tool("move_page", { pageId: a, parentId: b })).rejects.toThrow();
    // A token of one space can't take a page out of it.
    await expect((await agent([far]))("move_page", { pageId: there, parentId: null, spaceId: near, confirm: true })).rejects.toThrow();
  });

  it("counts the pages that lists show: not the home page, nor the pages of synced blocks", async () => {
    const own = await boris.personalWorkspace();
    ok(await boris.get("/api/home"));
    const tool = await agent([own]);
    for (const parentId of [null, await boris.createPage(own, "Pool")]) {
      if (parentId) for (const word of ["One", "Two"]) ok(await boris.post(`/api/pages/${parentId}/synced-blocks`, { content: [{ type: "paragraph", content: [{ type: "text", text: word }] }] }));
      const ids: Record<string, string> = {};
      for (const title of ["A", "B", "C"]) ids[title] = await boris.createPage(own, title, parentId ?? undefined);
      const order = async (pageId: string, index?: number) => {
        await tool("move_page", { pageId, parentId, ...(index === undefined ? {} : { index }) });
        return (await kids(own, parentId)).filter((title) => title in ids).join("");
      };
      const others = (await kids(own, parentId)).length - 3;
      expect(await order(ids.A!, others + 1)).toBe("BAC");
      expect(await order(ids.B!, others + 2)).toBe("ACB");
      expect(await order(ids.B!, others)).toBe("BAC");
      expect(await order(ids.C!, 0)).toBe("CBA");
      expect(await order(ids.C!, 50)).toBe("BAC");
      expect(await order(ids.B!)).toBe("ACB");
    }
    // Home is still the first of all.
    expect(ok(await boris.get("/api/home")).personalPageId).toBe(app.db.select().from(pages).where(eq(pages.workspaceId, own)).orderBy(pages.position).all().find((p) => p.parentId === null)!.id);
  });

  it("says when a page became public by its new place", async () => {
    const [site, page] = [await boris.createPage(near, "Site"), await boris.createPage(near, "Prices")];
    ok(await boris.put(`/api/pages/${site}/public-link`, {}));
    const tool = await agent();
    expect(await tool("move_page", { pageId: page, parentId: site })).toEqual({ ok: true, public: true });
    ok(await boris.put(`/api/pages/${site}/public-link`, { includeSubpages: false }));
    expect(await tool("move_page", { pageId: page, parentId: site, index: 0 })).toEqual({ ok: true });
    expect(await tool("move_page", { pageId: page, parentId: null })).toEqual({ ok: true });
  });
});

describe("the trash", () => {
  it("is listed and emptied one by one, within the token's spaces", async () => {
    const [page, parent] = [await boris.createPage(near, "Old"), await boris.createPage(near, "Parent")];
    const child = await boris.createPage(near, "Child", parent);
    const elsewhere = await boris.createPage(far, "Elsewhere");
    const tool = await agent();
    for (const id of [child, parent, page]) await tool("trash_page", { pageId: id });
    ok(await boris.delete(`/api/pages/${elsewhere}`));
    const listed = await tool("list_trash", { spaceId: near });
    expect(listed.total).toBe(3);
    expect(listed.pages.map((p: { title: string; kind: string }) => [p.title, p.kind]).sort()).toEqual([["Child", "page"], ["Old", "page"], ["Parent", "page"]]);
    // Its parent is in the trash itself.
    expect(await tool("restore_from_trash", { pageId: child })).toEqual({ ok: true, parentId: null });
    expect(await tool("restore_from_trash", { pageId: page })).toEqual({ ok: true, parentId: null });
    expect((await activity())[0]).toEqual(["page.restore", page]);
    expect((await kids(near, null)).sort()).toEqual(["Child", "Old"]);
    await expect(tool("restore_from_trash", { pageId: page })).rejects.toThrow();
    await expect(tool("list_trash", { spaceId: far })).rejects.toThrow();
    await expect(tool("restore_from_trash", { pageId: elsewhere })).rejects.toThrow();
    const reader = { authorization: `Bearer ${await newToken([near], true)}` };
    expect((await new Client(app).request("GET", `/api/workspaces/${near}/trash`, undefined, reader)).json().error).toBe("token_read_only");
  });
});

describe("rows and their templates", () => {
  it("are copied, moved and set up", async () => {
    const base = await database("Lanes");
    const number = await column(base.id, "No", "unique_id");
    const [first, second] = [await row(base.id), await row(base.id)];
    const tool = await agent();
    const order = async () => (await schema(base.id)).rows.map((r) => r.id);
    const copy = await tool("duplicate_database_row", { databaseId: base.id, rowId: first });
    expect(copy).toEqual({ id: expect.any(String), created: true });
    expect((await activity())[0]).toEqual(["row.create", copy.id]);
    expect(await order()).toEqual([first, copy.id, second]);
    expect((await schema(base.id)).rows.map((r) => r.values[number.id])).toEqual([1, 3, 2]);
    await tool("move_database_row", { databaseId: base.id, rowId: second, afterRowId: null });
    expect(await order()).toEqual([second, first, copy.id]);
    expect((await activity())[0]).toEqual(["row.update", second]);
    // A new row at its place at once.
    const placed = await tool("add_database_row", { databaseId: base.id, values: {}, afterRowId: first });
    const top = await tool("add_database_row", { databaseId: base.id, values: {}, afterRowId: null });
    expect(await order()).toEqual([top.id, second, first, placed.id, copy.id]);
    // Refused, it leaves no row behind: the next try would make a second one.
    const other = await row((await database("Elsewhere")).id);
    await expect(tool("add_database_row", { databaseId: base.id, values: {}, afterRowId: other })).rejects.toThrow("database");
    expect(await order()).toHaveLength(5);
    for (const { id } of [placed, top]) await tool("trash_page", { pageId: id });

    expect(await tool("list_row_templates", { databaseId: base.id })).toEqual({ defaultTemplateId: null, templates: [] });
    const template = await tool("create_row_template", { databaseId: base.id, title: "Training", icon: "🏊" });
    expect((await activity()).slice(0, 2)).toEqual([["page.update", template.id], ["row.create", template.id]]);
    await tool("append_to_page", { pageId: template.id, markdown: "Bring a towel" });
    await tool("set_default_row_template", { databaseId: base.id, templateId: template.id });
    expect(await (await agent([near], true))("list_row_templates", { databaseId: base.id })).toEqual({ defaultTemplateId: template.id, templates: [{ id: template.id, title: "Training", icon: "🏊" }] });
    const added = await tool("add_database_row", { databaseId: base.id, values: {} });
    expect(await tool("read_page", { pageId: added.id })).toMatchObject({ title: "Training", icon: "🏊" });
    await tool("set_default_row_template", { databaseId: base.id, templateId: null });
    await expect(tool("set_default_row_template", { databaseId: base.id, templateId: first })).rejects.toThrow();
    await expect((await agent([far]))("create_row_template", { databaseId: base.id })).rejects.toThrow();
  });

  it("name the relations that a copied row goes without", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    ok(await boris.put(`/api/workspaces/${near}/members`, { userId: await alice.id(), role: "editor" }));
    ok(await boris.put(`/api/workspaces/${far}/members`, { userId: await alice.id(), role: "viewer" }));
    const [here, there] = [await database("Lanes"), await database("Teams", far)];
    const team = await column(here.id, "Team", "relation", { databaseId: there.id }, { twoWay: true });
    const empty = await column(here.id, "Rival", "relation", { databaseId: there.id }, { twoWay: true });
    const linked = await row(here.id, { [team.id]: [await row(there.id)] });
    const tool = await agent([near, far], false, alice);
    const copy = await tool("duplicate_database_row", { databaseId: here.id, rowId: linked });
    expect(copy.leftOut).toEqual({ links: ["Team"] });
    expect(empty.name).toBe("Rival");
    expect((await schema(there.id)).rows).toHaveLength(1);
  });
});

describe("the order of columns and views", () => {
  it("is set in one go, all of them or none", async () => {
    const base = await database("Lanes");
    const added = [await column(base.id, "Depth", "number"), await column(base.id, "Open", "checkbox")];
    const ids = [...base.properties, ...added].map((p) => p.id);
    const tool = await agent();
    const now = async () => (await schema(base.id)).properties.map((p) => p.id);
    const wanted = [ids[0]!, ids[3]!, ids[1]!, ids[2]!];
    await tool("reorder_database_properties", { databaseId: base.id, propertyIds: wanted });
    expect(await now()).toEqual(wanted);
    expect((await activity())[0]).toEqual(["database.update", base.id]);
    for (const propertyIds of [wanted.slice(1), [...wanted, "x"], [wanted[0]!, ...wanted.slice(0, 3)]]) {
      await expect(tool("reorder_database_properties", { databaseId: base.id, propertyIds })).rejects.toThrow("exactly once");
    }
    // Those that stay at their place aren't written again.
    app.db.$client.exec("CREATE TEMP TABLE wrote (id TEXT); CREATE TEMP TRIGGER note AFTER UPDATE ON database_properties BEGIN INSERT INTO wrote VALUES (NEW.id); END");
    await tool("reorder_database_properties", { databaseId: base.id, propertyIds: [wanted[0], wanted[1], wanted[3], wanted[2]] });
    expect(app.db.$client.prepare("SELECT DISTINCT id FROM wrote").all()).toHaveLength(2);
    expect(app.db.select().from(databaseProperties).where(eq(databaseProperties.databaseId, base.id)).all().map((p) => p.position).sort()).toEqual([0, 1, 2, 3]);

    const board = await tool("create_database_view", { databaseId: base.id, name: "Board", type: "board" });
    await tool("reorder_database_views", { databaseId: base.id, viewIds: [board.id, base.views[0]!.id] });
    expect((await schema(base.id)).views.map((v) => v.name)).toEqual(["Board", base.views[0]!.name]);
    await expect(tool("reorder_database_views", { databaseId: base.id, viewIds: [board.id] })).rejects.toThrow("Name each of the 2 exactly once");
    ok(await boris.patch(`/api/pages/${base.id}`, { locked: true }));
    await expect(tool("reorder_database_views", { databaseId: base.id, viewIds: [base.views[0]!.id, board.id] })).rejects.toThrow("locked");
    await expect(tool("reorder_database_properties", { databaseId: base.id, propertyIds: wanted })).rejects.toThrow("locked");
  });
});

describe("templates that repeat", () => {
  it("are set, shown with their next run, and ended, as you and within the connection's spaces", async () => {
    const tool = await agent();
    const reader = await agent([near], true);
    const { id: templateId } = await tool("create_page", { spaceId: near, title: "Weekly review", markdown: "What went well?" });
    await tool("update_page", { pageId: templateId, template: true });
    const { id: parentId } = await tool("create_page", { spaceId: near, title: "Reviews" });
    const rule = { frequency: "weekly", weekdays: ["monday"], time: "08:00", timeZone: "Europe/Berlin", parentId };
    const { schedule } = await tool("set_template_schedule", { templateId, rule });
    expect(schedule).toEqual({ ...rule, interval: 1, startDate: dayIn(new Date(), "Europe/Berlin"), enabled: true, nextRunAt: expect.any(String), lastRunAt: null, lastError: null });
    const next = new Date(schedule.nextRunAt);
    expect([next.getUTCDay(), timeIn(next, "Europe/Berlin"), next > new Date()]).toEqual([1, "08:00", true]);
    expect((await activity())[0]).toEqual(["recurrence.set", templateId]);
    // Shown wherever a template is, for a connection that only reads too.
    expect((await reader("read_page", { pageId: templateId })).schedule).toEqual(schedule);
    const { templates } = await reader("list_templates");
    expect(templates.find((one: { id: string }) => one.id === templateId)).toMatchObject({ source: "space", schedule });
    expect(templates.filter((one: { schedule?: object }) => one.schedule)).toHaveLength(1);
    expect((await (await agent([far]))("list_templates")).templates.filter((one: { schedule?: object }) => one.schedule)).toEqual([]);

    await app.recurrences.tick(new Date(next.getTime() + 1000));
    const [made] = (ok(await boris.get(`/api/workspaces/${near}/pages`)).pages as { id: string; title: string; parentId: string | null }[]).filter((page) => page.parentId === parentId);
    expect(made!.title).toContain("Weekly review");
    // Moved out of what the connection reaches, nothing is made there, and the schedule says so.
    ok(await boris.post(`/api/pages/${parentId}/move`, { parentId: null, workspaceId: far }));
    await app.recurrences.tick(new Date(next.getTime() + 8 * 86_400_000));
    expect((await tool("read_page", { pageId: templateId })).schedule.lastError).toBeTruthy();
    expect(await kids(far, parentId)).toHaveLength(1);
    // That page isn't named any more, as the connection doesn't reach it. The person does.
    expect((await reader("read_page", { pageId: templateId })).schedule).not.toHaveProperty("parentId");
    expect(JSON.stringify(await reader("list_templates"))).not.toContain(parentId);
    expect(ok(await boris.get(`/api/pages/${templateId}/recurrence`)).recurrence.parentId).toBe(parentId);

    // What there was is in the answer, in the form that sets it again: nobody was asked.
    expect(await tool("set_template_schedule", { templateId, rule: null })).toEqual({ templateId, schedule: null, previous: expect.objectContaining({ frequency: "weekly", weekdays: ["monday"], time: "08:00", timeZone: "Europe/Berlin" }) });
    expect((await activity())[0]).toEqual(["recurrence.remove", templateId]);
    expect(await tool("read_page", { pageId: templateId })).not.toHaveProperty("schedule");
  });

  it("give a row the day of its run, and refuse what can't be", async () => {
    const tool = await agent();
    const base = await database("Checks");
    const on = await column(base.id, "On", "date");
    const { id: templateId } = await tool("create_row_template", { databaseId: base.id, title: "Check the pool" });
    const daily = { frequency: "daily", timeZone: "Europe/Berlin" };
    const { schedule } = await tool("set_template_schedule", { templateId, rule: { ...daily, dateProperty: "on" } });
    expect(schedule).toMatchObject({ frequency: "daily", time: "08:00", dateProperty: on.id });
    expect(schedule).not.toHaveProperty("weekdays");
    expect((await tool("list_row_templates", { databaseId: base.id })).templates).toEqual([{ id: templateId, title: "Check the pool", icon: null, schedule }]);
    await app.recurrences.tick(new Date(new Date(schedule.nextRunAt).getTime() + 1000));
    expect((await schema(base.id)).rows[0]!.values[on.id]).toMatchObject({ start: dayIn(new Date(schedule.nextRunAt), "Europe/Berlin") });
    const paused = await tool("set_template_schedule", { templateId, rule: { ...daily, enabled: false } });
    expect(paused.schedule).toMatchObject({ enabled: false, nextRunAt: null });
    expect(paused.previous).toMatchObject({ enabled: true, dateProperty: on.id });

    const no = (rule: object, id = templateId) => tool("set_template_schedule", { templateId: id, rule }).then(() => "not refused", (err: Error) => err.message);
    expect(await no({ ...daily, frequency: "weekly" })).toContain("weekdays");
    expect(await no({ ...daily, weekdays: ["monday"] })).toContain("weekdays");
    expect(await no({ ...daily, frequency: "weekly", weekdays: ["montag"] })).toContain("monday");
    expect(await no({ ...daily, timeZone: "Berlin" })).toContain("IANA");
    expect(await no({ ...daily, dateProperty: "Nom" })).not.toBe("not refused");
    const page = await boris.createPage(near, "No template");
    // In English, as all that an agent is told, whatever the language of the person, and with what would be right.
    expect(await no(daily, page)).toMatch(/^Only a template can repeat\. update_page with template: true/);
    // A page template needs a place for its pages.
    ok(await boris.patch(`/api/pages/${page}`, { template: true }));
    expect(await no(daily, page)).toMatch(/^Pick a page you can edit .*parentId/);
    expect(await no({ ...daily, dateProperty: "Nom" })).toBe("Pick a date column of this database.");
    expect(await no(daily, await boris.createPage(far, "Elsewhere"))).toContain("Not found");
  });
});

describe("sub-items and dependencies", () => {
  it("are turned on, filled, and turned off only when it is confirmed that their links go", async () => {
    const tool = await agent();
    const base = await database("Project");
    const [build, paint, sell] = [await row(base.id), await row(base.id), await row(base.id)];
    const on = await tool("set_database_structure", { databaseId: base.id, subItems: true });
    expect(on).toEqual({ subItems: { parent: { id: expect.any(String), name: expect.any(String) }, children: { id: expect.any(String), name: expect.any(String) } }, dependencies: null });
    expect((await activity())[0]).toEqual(["database.update", base.id]);
    await tool("update_database_row", { databaseId: base.id, rowId: paint, values: { [on.subItems.parent.name]: [build] } });
    expect((await schema(base.id)).rows.find(({ id }) => id === build)!.values[on.subItems.children.id]).toEqual([paint]);
    const both = await tool("set_database_structure", { databaseId: base.id, dependencies: true });
    expect(both.subItems).toEqual(on.subItems);
    await tool("update_database_row", { databaseId: base.id, rowId: sell, values: { [both.dependencies.blockedBy.id]: [build, paint] } });
    // Turned on again, nothing happens.
    expect(await tool("set_database_structure", { databaseId: base.id, subItems: true, dependencies: true })).toEqual(both);

    const off = (args: object) => tool("set_database_structure", { databaseId: base.id, ...args });
    await expect(off({ subItems: false })).rejects.toThrow(/^2 rows hold links.*confirm: true/);
    await expect(off({ dependencies: false })).rejects.toThrow(/^3 rows/);
    await expect(off({})).rejects.toThrow("subItems");
    await expect(tool("delete_database_property", { databaseId: base.id, propertyId: on.subItems.parent.id, confirm: true })).rejects.toThrow("set_database_structure");
    expect((await schema(base.id)).rows.find(({ id }) => id === paint)!.values[on.subItems.parent.id]).toEqual([build]);
    // A calculation reads one of them: it has to go first.
    const count = await column(base.id, "Parts", "rollup", { relationPropertyId: on.subItems.children.id, targetPropertyId: base.properties.find((p) => p.type === "title")!.id, rollupFunction: "count_all" });
    await expect(off({ subItems: false, confirm: true })).rejects.toThrow("Parts");
    ok(await boris.delete(`/api/databases/${base.id}/properties/${count.id}`));
    ok(await boris.patch(`/api/pages/${base.id}`, { locked: true }));
    await expect(off({ subItems: false, confirm: true })).rejects.toThrow("locked");
    ok(await boris.patch(`/api/pages/${base.id}`, { locked: false }));
    expect(await off({ subItems: false, confirm: true })).toEqual({ subItems: null, dependencies: both.dependencies });
    await expect((await agent([far]))("set_database_structure", { databaseId: base.id, subItems: true })).rejects.toThrow("Not found");
    // In the app, where a dialog asks, nothing else is needed.
    expect((await boris.put(`/api/databases/${base.id}/structure`, { dependencies: false })).statusCode).toBe(200);
  });
});
