import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { attachments, automations, databaseProperties, databaseViews, pages, serverTemplates, users } from "../src/db/schema.js";
import type { ProseMirrorNode } from "../src/collab.js";
import { isBlankContent } from "../src/templates.js";
import type { AiStep, ButtonStep, TemplateFile } from "@whispmind/shared";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
});

const setContent = (pageId: string, content: unknown[]) => app.db.update(pages).set({ contentJson: { type: "doc", content } }).where(eq(pages.id, pageId)).run();
const content = (pageId: string) => app.db.select({ c: pages.contentJson }).from(pages).where(eq(pages.id, pageId)).get()!.c as ProseMirrorNode;
const upload = async (pageId: string) => {
  const boundary = "----whispmind";
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="plan.png"\r\nContent-Type: image/png\r\n\r\n`),
    Buffer.from("89504e470d0a1a0a", "hex"),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return (await boris.request("POST", `/api/pages/${pageId}/attachments`, body, { "content-type": `multipart/form-data; boundary=${boundary}` })).json().attachment as {
    id: string;
    url: string;
  };
};

async function invoices() {
  const ws = await boris.personalWorkspace();
  const d = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Factures" })).json().database;
  const status = (
    await boris.post(`/api/databases/${d.id}/properties`, {
      name: "Statut",
      type: "select",
      config: {
        options: [
          { id: "todo", name: "À payer", color: "red" },
          { id: "paid", name: "Payée", color: "green" },
        ],
      },
    })
  ).json().property;
  return { id: d.id as string, title: d.properties[0].id as string, status: status.id as string };
}

describe("row templates", () => {
  it("start new rows with the template's values and content, and can be the default", async () => {
    const db = await invoices();
    const tpl = (await boris.post(`/api/databases/${db.id}/templates`)).json().template;
    const edited = await boris.patch(`/api/databases/${db.id}/rows/${tpl.id}`, { values: { [db.title]: "Facture EDF", [db.status]: "todo" } });
    // Edited like a row, and answered like one (it used to fail with a 500, the change saved anyway).
    expect(edited.statusCode, edited.body).toBe(200);
    expect(edited.json().row).toMatchObject({ id: tpl.id, title: "Facture EDF" });
    const file = await upload(tpl.id);
    setContent(tpl.id, [{ type: "paragraph", content: [{ type: "text", text: "Montant :" }] }, { type: "image", attrs: { src: file.url } }]);

    let data = (await boris.get(`/api/databases/${db.id}`)).json().database;
    expect(data.rows).toEqual([]);
    expect(data.templates).toEqual([{ id: tpl.id, title: "Facture EDF", icon: null }]);
    expect(data.defaultTemplateId).toBeNull();

    // No default: a blank row.
    const blank = (await boris.post(`/api/databases/${db.id}/rows`, { values: {} })).json().row;
    expect(blank.title).toBe("");

    const row = (await boris.post(`/api/databases/${db.id}/rows`, { values: { [db.status]: "paid" }, templateId: tpl.id })).json().row;
    expect(row.id).not.toBe(tpl.id);
    expect(row.title).toBe("Facture EDF");
    expect(row.values[db.status]).toBe("paid");
    const body = content(row.id);
    expect(body.content![0]!.content![0]!.text).toBe("Montant :");
    const src = body.content![1]!.attrs!.src as string;
    expect(src).not.toBe(file.url);
    const copied = app.db.select().from(attachments).where(eq(attachments.id, src.split("/").pop()!)).get();
    expect(copied?.pageId).toBe(row.id);
    expect((await boris.get(src)).statusCode).toBe(200);

    expect((await boris.put(`/api/databases/${db.id}/default-template`, { templateId: tpl.id })).statusCode).toBe(200);
    expect((await boris.post(`/api/databases/${db.id}/rows`, { values: {} })).json().row.title).toBe("Facture EDF");
    expect((await boris.post(`/api/databases/${db.id}/rows`, { values: {}, templateId: null })).json().row.title).toBe("");

    data = (await boris.get(`/api/databases/${db.id}`)).json().database;
    expect(data.rows).toHaveLength(4);
    expect(data.defaultTemplateId).toBe(tpl.id);

    await boris.post(`/api/databases/${db.id}/rows/delete`, { ids: [tpl.id] });
    data = (await boris.get(`/api/databases/${db.id}`)).json().database;
    expect(data.templates).toEqual([]);
    expect(data.defaultTemplateId).toBeNull();
    expect((await boris.post(`/api/databases/${db.id}/rows`, { values: {} })).json().row.title).toBe("");
    expect((await boris.post(`/api/databases/${db.id}/rows`, { values: {}, templateId: tpl.id })).statusCode).toBe(404);
  });
});

describe("page templates", () => {
  it("copy a page with its databases and subpages into an empty page, ids renewed", async () => {
    const ws = await boris.personalWorkspace();
    const project = await boris.createPage(ws, "Projet");
    await boris.patch(`/api/pages/${project}`, { icon: "🚀" });
    const tasks = (await boris.post("/api/databases", { workspaceId: ws, parentId: project, title: "Tâches" })).json().database;
    const done = (await boris.post(`/api/databases/${tasks.id}/properties`, { name: "Fait", type: "checkbox", config: {} })).json().property;
    const view = tasks.views[0];
    await boris.patch(`/api/databases/${tasks.id}/views/${view.id}`, { config: { filters: [{ propertyId: done.id, operator: "unchecked" }] } });
    await boris.post(`/api/databases/${tasks.id}/rows`, { values: { [tasks.properties[0].id]: "Cadrage", [done.id]: false } });
    const notes = await boris.createPage(ws, "Notes", project);
    setContent(project, [
      { type: "databaseBlock", attrs: { pageId: tasks.id } },
      { type: "paragraph", content: [{ type: "pageLink", attrs: { pageId: notes, title: "Notes" } }] },
      { type: "calendarBlock", attrs: { id: "cal1", sources: [{ databaseId: tasks.id, propertyId: null, color: "blue" }] } },
    ]);

    expect((await boris.patch(`/api/pages/${project}`, { template: true })).statusCode).toBe(200);
    expect((await boris.get(`/api/pages/${project}`)).json().page.template).toBe(true);
    expect((await boris.get("/api/pages/templates")).json().pages.map((p: { id: string }) => p.id)).toEqual([project]);

    const fresh = await boris.createPage(ws, "");
    expect((await boris.post(`/api/pages/${fresh}/apply-template`, { templateId: project })).statusCode).toBe(200);
    const page = (await boris.get(`/api/pages/${fresh}`)).json().page;
    expect(page).toMatchObject({ title: "Projet", icon: "🚀", template: false });

    const children = app.db.select().from(pages).where(eq(pages.parentId, fresh)).all();
    const newTasks = children.find((c) => c.kind === "database")!;
    const newNotes = children.find((c) => c.kind === "page")!;
    expect(newTasks.title).toBe("Tâches");
    expect(newNotes.title).toBe("Notes");
    const body = content(fresh).content!;
    expect(body[0]!.attrs!.pageId).toBe(newTasks.id);
    expect(body[1]!.content![0]!.attrs!.pageId).toBe(newNotes.id);
    expect(body[2]!.attrs!.sources).toEqual([{ databaseId: newTasks.id, propertyId: null, color: "blue" }]);
    expect(body[2]!.attrs!.id).not.toBe("cal1");

    const newProps = app.db.select().from(databaseProperties).where(eq(databaseProperties.databaseId, newTasks.id)).all();
    const newDone = newProps.find((p) => p.name === "Fait")!;
    expect(newDone.id).not.toBe(done.id);
    const newView = app.db.select().from(databaseViews).where(eq(databaseViews.databaseId, newTasks.id)).get()!;
    expect(newView.config).toEqual({ filters: [{ propertyId: newDone.id, operator: "unchecked" }] });
    const copied = (await boris.get(`/api/databases/${newTasks.id}`)).json().database;
    expect(copied.rows).toHaveLength(1);
    expect(copied.rows[0].values[newDone.id]).toBe(false);
    // The original is untouched.
    expect((await boris.get(`/api/databases/${tasks.id}`)).json().database.rows).toHaveLength(1);
  });

  it("fill only a page that shows nothing yet, as the app offers it", async () => {
    const ws = await boris.personalWorkspace();
    const tpl = await boris.createPage(ws, "Modèle");
    setContent(tpl, [{ type: "paragraph", content: [{ type: "text", text: "Du modèle" }] }]);
    await boris.patch(`/api/pages/${tpl}`, { template: true });
    const kept = [{ type: "paragraph", content: [{ type: "text", text: "Mes notes" }] }];
    const written = await boris.createPage(ws, "Écrite");
    setContent(written, kept);
    const res = await boris.post(`/api/pages/${written}/apply-template`, { templateId: tpl });
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe("page_not_empty");
    expect(content(written).content).toEqual(kept);
    // A divider shows no text and still counts.
    const divided = await boris.createPage(ws, "Séparée");
    setContent(divided, [{ type: "paragraph" }, { type: "horizontalRule" }]);
    expect((await boris.post(`/api/pages/${divided}/apply-template`, { templateId: tpl })).statusCode).toBe(409);
    // Empty lines, an empty heading or an empty list are nothing yet.
    const blank = await boris.createPage(ws, "");
    setContent(blank, [{ type: "heading", attrs: { level: 1 } }, { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph" }] }] }, { type: "paragraph" }]);
    expect((await boris.post(`/api/pages/${blank}/apply-template`, { templateId: tpl })).statusCode).toBe(200);
    expect(JSON.stringify(content(blank))).toContain("Du modèle");
  });

  it("judge a page empty as the app's editor does", () => {
    const text = (s: string): ProseMirrorNode => ({ type: "text", text: s });
    const doc = (...content: ProseMirrorNode[]): ProseMirrorNode => ({ type: "doc", content });
    expect(isBlankContent({ type: "doc" })).toBe(true);
    expect(isBlankContent(doc())).toBe(true);
    expect(isBlankContent(doc({ type: "paragraph" }, { type: "codeBlock" }, { type: "taskList", content: [{ type: "taskItem", attrs: { checked: true }, content: [{ type: "paragraph" }] }] }))).toBe(true);
    for (const node of [
      { type: "paragraph", content: [text("x")] },
      { type: "paragraph", content: [{ type: "hardBreak" }] },
      { type: "paragraph", content: [{ type: "pageLink", attrs: { pageId: "p" } }] },
      { type: "image", attrs: { src: "/api/attachments/a" } },
      { type: "databaseBlock", attrs: { pageId: "d" } },
      { type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [{ type: "paragraph", content: [text("1")] }] }] }] },
    ]) expect(isBlankContent(doc({ type: "paragraph" }, node)), JSON.stringify(node)).toBe(false);
  });

  it("refuses rows, a page inside the template, and templates the user can't read", async () => {
    const ws = await boris.personalWorkspace();
    const tpl = await boris.createPage(ws, "Modèle");
    await boris.patch(`/api/pages/${tpl}`, { template: true });
    const inside = await boris.createPage(ws, "", tpl);
    expect((await boris.post(`/api/pages/${inside}/apply-template`, { templateId: tpl })).statusCode).toBe(400);
    const notTemplate = await boris.createPage(ws, "Autre");
    const target = await boris.createPage(ws, "");
    expect((await boris.post(`/api/pages/${target}/apply-template`, { templateId: notTemplate })).statusCode).toBe(400);

    const db = await invoices();
    const row = (await boris.post(`/api/databases/${db.id}/rows`, { values: {} })).json().row;
    expect((await boris.patch(`/api/pages/${row.id}`, { template: true })).statusCode).toBe(400);

    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    expect((await alice.get("/api/pages/templates")).json().pages).toEqual([]);
    const own = await alice.createPage(await alice.personalWorkspace(), "");
    expect((await alice.post(`/api/pages/${own}/apply-template`, { templateId: tpl })).statusCode).toBe(404);
  });
});

describe("duplicating a page", () => {
  it("copies it with its subpages right after it, and its link in the parent", async () => {
    const ws = await boris.personalWorkspace();
    const parent = await boris.createPage(ws, "Projets");
    const page = (await boris.post("/api/pages", { workspaceId: ws, parentId: parent, title: "Cuisine", linkInParent: true })).json().page.id;
    await boris.createPage(ws, "Devis", page);
    await boris.createPage(ws, "Salle de bain", parent);
    const res = await boris.post(`/api/pages/${page}/duplicate`);
    expect(res.statusCode, res.body).toBe(200);
    const copy = res.json().page;
    expect(copy).toMatchObject({ title: "Cuisine (copie)", parentId: parent });
    const tree = (await boris.get(`/api/workspaces/${ws}/pages`)).json().pages as { id: string; title: string; parentId: string | null }[];
    expect(tree.filter((p) => p.parentId === parent).map((p) => p.title)).toEqual(["Cuisine", "Cuisine (copie)", "Salle de bain"]);
    expect(tree.filter((p) => p.parentId === copy.id).map((p) => p.title)).toEqual(["Devis"]);
    const links = JSON.stringify(content(parent));
    expect(links).toContain(copy.id);

    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    await boris.put(`/api/pages/${page}/shares`, { userId: await alice.id(), role: "viewer" });
    expect((await alice.post(`/api/pages/${page}/duplicate`)).statusCode).toBe(404);
  });
});

describe("automations in a copy", () => {
  /** A template page with a database whose automation reads two chosen pages and a chosen database, and asks first. */
  async function routine(sources: Partial<{ workspace: boolean; chosen: boolean }> = { chosen: true }) {
    const alex = await inviteUser(app, boris, { name: "Alex", email: "alex@example.com", password: "alex-password" });
    const ws = await boris.personalWorkspace();
    const root = await boris.createPage(ws, "Planning");
    const notes = await boris.createPage(ws, "Notes", root);
    const ideas = (await boris.post("/api/databases", { workspaceId: ws, parentId: root, title: "Ideas" })).json().database.id as string;
    // Outside the template, and out of reach of anyone but Boris.
    const first = await boris.createPage(ws, "First source");
    const second = await boris.createPage(ws, "Second source");
    const list = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Appointments" })).json().database.id as string;
    expect((await boris.patch(`/api/pages/${root}`, { template: true })).statusCode).toBe(200);
    expect((await boris.put(`/api/pages/${root}/shares`, { userId: await alex.id(), role: "editor" })).statusCode).toBe(200);
    const id = randomUUID();
    app.db
      .insert(automations)
      .values({
        id,
        databaseId: ideas,
        name: "Summary",
        enabled: true,
        trigger: { type: "schedule", frequency: "daily", interval: 1, weekdays: [1], monthDay: 1, time: "09:00", timeZone: "UTC", startDate: "2030-01-01", endDate: null },
        steps: [
          {
            type: "ai",
            instructions: "Sum up.",
            sources: {
              row: false,
              rowUrl: null,
              viewId: null,
              workspace: !!sources.workspace,
              web: false,
              domains: [],
              ...(sources.chosen ? { pages: [{ id: first, subpages: true }, { id: second, subpages: false }], databases: [{ id: list, viewId: null }] } : {}),
            },
            depth: "quick",
            output: { kind: "text" },
          },
          { type: "append_page", pageId: notes, content: "{{ai.text}}" },
        ],
        access: { edit: "editors", ask: true },
        createdBy: await boris.id(),
      })
      .run();
    const original = () => app.db.select().from(automations).where(eq(automations.id, id)).get()!;
    return { alex, ws, root, notes, ideas, id, chosen: [first, second, list], original };
  }

  /** The automations of every database but the original's. */
  const copiesOf = (id: string) => app.db.select().from(automations).all().filter((a) => a.id !== id);

  it("arrive off, for the person copying alone, and without the pages and databases chosen to be read", async () => {
    const t = await routine();
    const before = t.original();

    expect((await boris.post(`/api/pages/${t.root}/duplicate`)).statusCode).toBe(200);
    // Someone else who may edit the original: the copy is theirs, and holds nothing of what Boris chose.
    const blank = await t.alex.createPage(await t.alex.personalWorkspace(), "");
    const applied = await t.alex.post(`/api/pages/${blank}/apply-template`, { templateId: t.root });
    expect(applied.statusCode, applied.body).toBe(200);

    const copies = copiesOf(t.id);
    expect(copies.map((a) => a.createdBy).sort()).toEqual([await boris.id(), await t.alex.id()].sort());
    for (const a of copies) {
      expect(a).toMatchObject({ enabled: false, access: { edit: "owner", ask: false } });
      const [ai, append] = a.steps as ButtonStep[];
      expect(ai).toMatchObject({ type: "ai", instructions: "Sum up." });
      expect((ai as AiStep).sources).not.toHaveProperty("pages");
      expect((ai as AiStep).sources).not.toHaveProperty("databases");
      expect(append).toMatchObject({ type: "append_page" });
      for (const id of t.chosen) expect(JSON.stringify(a)).not.toContain(id);
    }
    expect(t.original()).toEqual(before);
  });

  it("are open to the editors of their database when a guest made the copy", async () => {
    const t = await routine({ chosen: false });
    const team = (await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    const shared = await boris.createPage(team, "For Gina");
    const invited = await boris.post(`/api/pages/${shared}/guests`, { email: "gina@outside.example", role: "editor" });
    expect(invited.statusCode, invited.body).toBe(200);
    const gina = new Client(app);
    const accepted = await gina.post(`/api/invitations/${invited.json().url.split("/invite/")[1]}/accept`, { name: "Gina", email: "gina@outside.example", password: "gina-password" });
    expect(accepted.json().user.role).toBe("guest");
    expect((await boris.put(`/api/pages/${t.root}/shares`, { userId: await gina.id(), role: "editor" })).statusCode).toBe(200);

    // A template page filling a blank page, and a database duplicated where it is: both are copies for the guest. In
    // this order, as the duplicate stays inside the template.
    const blank = await gina.createPage(team, "", shared);
    const applied = await gina.post(`/api/pages/${blank}/apply-template`, { templateId: t.root });
    expect(applied.statusCode, applied.body).toBe(200);
    const duplicated = await gina.post(`/api/pages/${t.ideas}/duplicate`);
    expect(duplicated.statusCode, duplicated.body).toBe(200);

    const copies = copiesOf(t.id);
    expect(copies).toHaveLength(2);
    for (const a of copies) expect(a).toMatchObject({ enabled: false, createdBy: await gina.id(), access: { edit: "editors", ask: false } });
    expect(t.original().access).toEqual({ edit: "editors", ask: true });
  });

  it("are not made at all by a guest with an API token", async () => {
    const alex = await inviteUser(app, boris, { name: "Alex", email: "alex@example.com", password: "alex-password" });
    const ws = await alex.personalWorkspace();
    const root = await alex.createPage(ws, "Planning");
    const ideas = (await alex.post("/api/databases", { workspaceId: ws, parentId: root, title: "Ideas" })).json().database.id as string;
    expect((await alex.patch(`/api/pages/${root}`, { template: true })).statusCode).toBe(200);
    const added = await alex.post(`/api/databases/${ideas}/automations`, { name: "Note", trigger: { type: "row_added" }, steps: [{ type: "add_row", databaseId: ideas, values: {} }] });
    expect(added.statusCode, added.body).toBe(200);
    const made = await alex.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null });
    const authorization = `Bearer ${made.json().token}`;
    const count = () => app.db.select().from(automations).all().length;
    const blanks = [await alex.createPage(ws, ""), await alex.createPage(ws, "")];
    const use = (page: string) => new Client(app).request("POST", `/api/pages/${page}/apply-template`, { templateId: root }, { authorization });

    // While Alex is a member, the token copies, and the copy is Alex's alone.
    expect((await use(blanks[0]!)).statusCode).toBe(200);
    expect(count()).toBe(2);
    // A token made before its owner's account became a guest's makes no copy at all.
    app.db.update(users).set({ role: "guest" }).where(eq(users.id, await alex.id())).run();
    const refused = await use(blanks[1]!);
    expect([refused.statusCode, refused.json().error]).toEqual([403, "guest_forbidden"]);
    expect(count()).toBe(2);
  });

  it("stay off when what they read needs asking first, and say so to whoever turns them on", async () => {
    expect((await boris.put("/api/admin/settings", { aiRuns: true, aiAutomations: true })).statusCode).toBe(200);
    const t = await routine({ workspace: true });
    expect((await boris.post(`/api/pages/${t.root}/duplicate`)).statusCode).toBe(200);
    const [copy] = copiesOf(t.id);
    // It reads everything and writes what it found to a page: saved only with "ask first", which a copy does not keep.
    const res = await boris.post(`/api/automations/${copy!.id}/enabled`, { enabled: true });
    expect([res.statusCode, res.json().error]).toEqual([400, "ask_required"]);
    expect(copiesOf(t.id)[0]!.enabled).toBe(false);
  });

  it("never include a personal routine, which belongs to no database", async () => {
    const t = await routine();
    const personal = randomUUID();
    app.db
      .insert(automations)
      .values({
        id: personal,
        databaseId: null,
        name: "Only mine",
        trigger: { type: "manual" },
        steps: [{ type: "add_row", databaseId: t.ideas, values: {}, open: false }],
        createdBy: await boris.id(),
      })
      .run();
    expect((await boris.post(`/api/pages/${t.root}/duplicate`)).statusCode).toBe(200);
    expect(app.db.select().from(automations).all().filter((a) => a.name === "Only mine").map((a) => a.id)).toEqual([personal]);
    const file = await boris.get(`/api/gallery/${t.root}/file`);
    expect(file.statusCode, file.body).toBe(200);
    expect(file.body).not.toContain("Only mine");
    expect((file.json() as TemplateFile).automations!.map((a) => a.name)).toEqual(["Summary"]);
  });
});

describe("somebody else's routines in a copy", () => {
  const INSTRUCTION = "Sum up what only Alex may read";
  const NOTICE = "A word for Sam alone";
  const HOOK = "https://hooks.example/secret-path";
  const VALUE = "What a fixed step writes";

  /**
   * A template page of a space with a database under it, both edited by several people, and two routines of Alex's there: one
   * that asks an AI, tells Sam and calls a webhook, and one of a fixed step. Another database holds a row with a database of
   * its own under it, which has the second routine too.
   */
  async function shared(access: { edit: "owner" | "editors"; ask: boolean } | null) {
    const member = (name: string) => inviteUser(app, boris, { name, email: `${name.toLowerCase()}@example.com`, password: "a-long-password", locale: "en" });
    const [alex, lea, sam] = [await member("Alex"), await member("Lea"), await member("Sam")];
    const [alexId, leaId, samId] = [await alex.id(), await lea.id(), await sam.id()];
    const team = (await alex.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    // Editors of a whole space have the role full on its pages.
    expect((await alex.put(`/api/workspaces/${team}/members`, { userId: leaId, role: "editor" })).statusCode).toBe(200);
    const root = await alex.createPage(team, "Planning");
    const database = async (title: string, parentId: string | null) => {
      const made = (await alex.post("/api/databases", { workspaceId: team, parentId, title })).json().database;
      return { id: made.id as string, title: made.properties[0].id as string };
    };
    const ideas = await database("Ideas", root);
    const projects = await database("Projects", null);
    const project = (await alex.post(`/api/databases/${projects.id}/rows`, { title: "One", values: {} })).json().row.id as string;
    const tasks = await database("Tasks", project);
    expect((await alex.patch(`/api/pages/${root}`, { template: true })).statusCode).toBe(200);
    const add = (values: Partial<typeof automations.$inferInsert>) => {
      const id = randomUUID();
      app.db
        .insert(automations)
        .values({ id, databaseId: ideas.id, name: "Digest", enabled: true, trigger: { type: "row_added" }, steps: [], access, createdBy: alexId, ...values })
        .run();
      return id;
    };
    const fixed = (d: { id: string; title: string }) => ({
      name: "Fixed",
      databaseId: d.id,
      trigger: { type: "property_changed", propertyId: d.title, to: null },
      steps: [{ type: "add_row", databaseId: d.id, values: { [d.title]: VALUE }, open: false }],
    });
    const ids: string[] = [
      add({
        steps: [
          { type: "ai", instructions: INSTRUCTION, sources: { row: true, rowUrl: null, viewId: null, workspace: false, web: false, domains: [] }, depth: "quick", output: { kind: "text" } },
          { type: "notify", to: [{ kind: "users", userIds: [samId] }, { kind: "runner" }], title: NOTICE, body: NOTICE },
          { type: "webhook", url: HOOK },
        ],
      }),
      add(fixed(ideas)),
      add(fixed(tasks)),
    ];
    const secrets = [INSTRUCTION, NOTICE, HOOK, VALUE, samId];
    /** What the copies hold: every routine but Alex's three. */
    const copied = () => app.db.select().from(automations).all().filter((a) => !ids.includes(a.id));
    return { alex, lea, team, root, ideas: ideas.id, projects: projects.id, project, secrets, copied };
  }
  type Shared = Awaited<ReturnType<typeof shared>>;

  /** Every way someone may take what others made along: what each answers, checked to be a copy or a file. */
  async function takeAlong(c: Client, t: Shared, under: string | null) {
    const ok = async (sent: ReturnType<Client["post"]>) => {
      const res = await sent;
      expect(res.statusCode, res.body).toBe(200);
      return res;
    };
    const blank = () => c.createPage(t.team, "", under ?? undefined);
    const [applied, used] = [await blank(), await blank()];
    const answers = {
      file: await ok(c.get(`/api/gallery/${t.root}/file`)),
      apply: await ok(c.post(`/api/pages/${applied}/apply-template`, { templateId: t.root })),
      use: await ok(c.post("/api/gallery/use", { id: t.root, pageId: used })),
      row: await ok(c.post(`/api/databases/${t.projects}/rows/${t.project}/duplicate`)),
      // Last, as the copy stays inside the template.
      database: await ok(c.post(`/api/pages/${t.ideas}/duplicate`)),
    };
    // Each made the database that the routines are of, and says nothing of them.
    const databases = app.db.select().from(pages).where(eq(pages.kind, "database")).all();
    expect(databases.filter((d) => d.title.startsWith("Ideas"))).toHaveLength(4);
    expect(databases.filter((d) => d.title === "Tasks")).toHaveLength(2);
    expect((answers.file.json() as TemplateFile).pages.some((p) => p.title === "Ideas")).toBe(true);
    for (const d of databases) {
      const listed = await c.get(`/api/databases/${d.id}/automations`);
      if (listed.statusCode === 200) for (const secret of t.secrets) expect(listed.body, d.title).not.toContain(secret);
    }
    for (const [door, res] of Object.entries(answers)) for (const secret of t.secrets) expect(res.body, door).not.toContain(secret);
    return answers;
  }

  it("stay behind whole when only their owner may change them, whatever the role of the person copying", async () => {
    const t = await shared({ edit: "owner", ask: false });
    // The view this person has of them, which no copy may widen.
    expect((await t.lea.get(`/api/databases/${t.ideas}/automations`)).json().automations.map((a: { steps: unknown }) => a.steps)).toEqual([
      [{ type: "ai" }, { type: "notify" }, { type: "webhook" }],
      [{ type: "add_row" }],
    ]);
    const { file, use } = await takeAlong(t.lea, t, null);
    expect(t.copied()).toEqual([]);
    expect(file.json()).not.toHaveProperty("automations");
    // Not left out in silence.
    expect(use.json().automations).toEqual({ added: 0, paused: 0, left: 2 });
  });

  it("stay behind for a guest who may edit their database, too", async () => {
    const t = await shared({ edit: "owner", ask: false });
    const desk = await t.alex.createPage(t.team, "For Gina");
    const invited = await t.alex.post(`/api/pages/${desk}/guests`, { email: "gina@outside.example", role: "editor" });
    const gina = new Client(app);
    await gina.post(`/api/invitations/${invited.json().url.split("/invite/")[1]}/accept`, { name: "Gina", email: "gina@outside.example", password: "gina-password", locale: "en" });
    for (const id of [t.root, t.projects]) expect((await t.alex.put(`/api/pages/${id}/shares`, { userId: await gina.id(), role: "editor" })).statusCode).toBe(200);
    const { file, use } = await takeAlong(gina, t, desk);
    expect(t.copied()).toEqual([]);
    expect(file.json()).not.toHaveProperty("automations");
    expect(use.json().automations).toEqual({ added: 0, paused: 0, left: 2 });
  });

  it("are not shared with the whole server by an administrator who may edit their database", async () => {
    const t = await shared({ edit: "owner", ask: false });
    expect((await t.alex.put(`/api/pages/${t.root}/shares`, { userId: await boris.id(), role: "full" })).statusCode).toBe(200);
    const published = await boris.post("/api/admin/gallery/publish", { pageId: t.root });
    expect(published.statusCode, published.body).toBe(200);
    const stored = JSON.stringify(app.db.select().from(serverTemplates).all());
    expect(stored).toContain("Ideas");
    for (const secret of t.secrets) expect(stored).not.toContain(secret);
    expect(published.json().template.automations).toBe(0);
    const used = await t.lea.post("/api/gallery/use", { id: published.json().template.id, workspaceId: t.team });
    expect([used.statusCode, used.json().automations]).toEqual([200, { added: 0, paused: 0, left: 0 }]);
    expect(t.copied()).toEqual([]);
  });

  it("come along for whoever may change them: their owner, and the database's editors where they are open to them", async () => {
    const t = await shared({ edit: "owner", ask: false });
    const own = await t.alex.post("/api/gallery/use", { id: t.root, workspaceId: t.team });
    expect(own.json().automations).toEqual({ added: 2, paused: 2, left: 0 });
    expect(JSON.stringify(t.copied())).toContain(HOOK);
    expect(((await t.alex.get(`/api/gallery/${t.root}/file`)).json() as TemplateFile).automations!.map((a) => a.name)).toEqual(["Digest", "Fixed"]);

    // Open to the editors, as said by their owner or because they are from before that was asked.
    for (const access of [{ edit: "editors", ask: false }, null] as const) {
      app.db.update(automations).set({ access }).run();
      const before = t.copied().map((a) => a.id);
      const hers = await t.lea.post("/api/gallery/use", { id: t.root, workspaceId: t.team });
      expect(hers.json().automations).toEqual({ added: 2, paused: 2, left: 0 });
      const made = t.copied().filter((a) => !before.includes(a.id));
      expect(made.map((a) => [a.name, a.enabled, a.createdBy, a.access])).toEqual(["Digest", "Fixed"].map((name) => [name, false, expect.any(String), { edit: "owner", ask: false }]));
      expect(new Set(made.map((a) => a.createdBy))).toEqual(new Set([await t.lea.id()]));
      expect(((await t.lea.get(`/api/gallery/${t.root}/file`)).json() as TemplateFile).automations!.map((a) => a.name)).toEqual(["Digest", "Fixed"]);
    }
  });

  it("stay behind when their access can't be read, which only their owner may change then", async () => {
    const t = await shared(null);
    app.db.update(automations).set({ access: { edit: "somebody" } }).run();
    const used = await t.lea.post("/api/gallery/use", { id: t.root, workspaceId: t.team });
    expect(used.json().automations).toEqual({ added: 0, paused: 0, left: 2 });
    expect(t.copied()).toEqual([]);
  });
});
