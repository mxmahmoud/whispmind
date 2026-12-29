import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { eq, inArray } from "drizzle-orm";
import {
  BUILTIN_TEMPLATES,
  dayIn,
  LOCALES,
  parseTemplateFile,
  type PropertyConfig,
  ROUTINE_LIMITS,
  ROUTINES_LEFT_HEADER,
  templateFileName,
  templateFileSchema,
  type AutomationTrigger,
  type ButtonStep,
  type GalleryTemplate,
  type TemplateFile,
  type TemplateFileAutomation,
  type AiStep,
  type Automation,
  tIn,
  usesAi,
} from "@whispmind/shared";
import { aiRuns, auditEvents, automationRuns, automations, databaseProperties, databaseViews, pages, serverTemplates } from "../src/db/schema.js";
import type { ProseMirrorNode } from "../src/collab.js";
import { builtinTemplate } from "../src/gallery-builtins.js";
import { BUILTIN_TEXT } from "../src/gallery-builtins-text.js";
import { TEMPLATE_MAX_PARTS } from "../src/routes/gallery.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// A ready-made template with automations, while a test asks for it: the "project" one gains those `extra` gives.
const builtins = vi.hoisted(() => ({ extra: null as null | ((file: TemplateFile) => TemplateFileAutomation[]) }));
vi.mock("../src/gallery-builtins.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/gallery-builtins.js")>();
  return {
    ...actual,
    builtinTemplate: (...args: Parameters<typeof actual.builtinTemplate>) => {
      const file = actual.builtinTemplate(...args);
      return args[0] === "project" && builtins.extra ? { ...file, automations: builtins.extra(file) } : file;
    },
  };
});

let app: FastifyInstance;
let boris: Client;
let alice: Client;

async function start(extra: Parameters<typeof makeApp>[2] = {}) {
  app = await makeApp(undefined, {}, extra);
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
}

beforeEach(async () => {
  await start();
});

afterEach(async () => {
  builtins.extra = null;
  await app.close();
});

const list = async (c: Client) => (await c.get("/api/gallery")).json() as { enabled: boolean; templates: GalleryTemplate[] };
const page = (id: string) => app.db.select().from(pages).where(eq(pages.id, id)).get()!;
const children = (id: string) => app.db.select().from(pages).where(eq(pages.parentId, id)).all();

/** Sends a template file as a form, like the browser does. */
async function upload(c: Client, url: string, file: unknown, fields: Record<string, string> = {}) {
  const boundary = "----whispmind";
  const parts = Object.entries(fields).map(([k, v]) => `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`);
  const body = Buffer.concat([
    Buffer.from(parts.join("")),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="t.whispmind-template.json"\r\nContent-Type: application/json\r\n\r\n`),
    Buffer.from(typeof file === "string" ? file : JSON.stringify(file)),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return c.request("POST", url, body, { "content-type": `multipart/form-data; boundary=${boundary}` });
}

/** A template page with a subpage and a database of two rows, one of them a row template. */
async function makeTemplate(c: Client) {
  const ws = await c.personalWorkspace();
  const root = await c.createPage(ws, "Projet type");
  await c.patch(`/api/pages/${root}`, { template: true, icon: "🚀" });
  const sub = await c.createPage(ws, "Notes", root);
  const d = (await c.post("/api/databases", { workspaceId: ws, parentId: root, title: "Tâches" })).json().database;
  const owner = (await c.post(`/api/databases/${d.id}/properties`, { name: "Responsable", type: "person" })).json().property;
  const row = (await c.post(`/api/databases/${d.id}/rows`, { values: { [d.properties[0].id]: "Écrire le plan", [owner.id]: [await c.id()] } })).json().row;
  app.db
    .update(pages)
    .set({
      contentJson: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "pageLink", attrs: { pageId: sub, title: "Notes" } }] },
          { type: "databaseBlock", attrs: { pageId: d.id } },
        ],
      },
    })
    .where(eq(pages.id, root))
    .run();
  return { ws, root, sub, database: d.id as string, title: d.properties[0].id as string, owner: owner.id as string, row: row.id as string };
}

describe("ready-made templates", () => {
  it("are valid template files in every language, with the same keys", () => {
    for (const locale of LOCALES) {
      expect(Object.keys(BUILTIN_TEXT[locale]).sort()).toEqual(Object.keys(BUILTIN_TEXT.en).sort());
      for (const key of BUILTIN_TEMPLATES) {
        const file = builtinTemplate(key, locale);
        const parsed = templateFileSchema.safeParse(JSON.parse(JSON.stringify(file)));
        expect(parsed.success, `${key} (${locale}): ${parsed.error?.message}`).toBe(true);
      }
    }
  });

  it("are listed in the reader's language, and can be turned off", async () => {
    let gallery = await list(boris);
    expect(gallery.enabled).toBe(true);
    const builtins = gallery.templates.filter((t) => t.source === "builtin");
    expect(builtins.map((t) => t.id)).toEqual(BUILTIN_TEMPLATES.map((k) => `builtin:${k}`));
    expect(builtins.find((t) => t.id === "builtin:project")).toMatchObject({ name: "Suivi de projet", category: "work" });
    expect(builtins.find((t) => t.id === "builtin:crm")!.contents.map((c) => c.title)).toEqual(["Contacts", "Affaires"]);

    await boris.put("/api/admin/settings", { builtinTemplates: false });
    gallery = await list(alice);
    expect(gallery.templates.some((t) => t.source === "builtin")).toBe(false);
    const ws = await alice.personalWorkspace();
    expect((await alice.post("/api/gallery/use", { id: "builtin:crm", workspaceId: ws })).statusCode).toBe(404);
  });

  it("make a new page with their databases, views and rows", async () => {
    const ws = await alice.personalWorkspace();
    const res = await alice.post("/api/gallery/use", { id: "builtin:crm", workspaceId: ws });
    expect(res.statusCode, res.body).toBe(200);
    const root = page(res.json().pageId);
    expect(root).toMatchObject({ title: "CRM", workspaceId: ws, parentId: null, template: false, icon: "🤝" });
    const dbs = children(root.id).filter((p) => p.kind === "database");
    expect(dbs.map((d) => d.title).sort()).toEqual(["Affaires", "Contacts"]);
    const deals = dbs.find((d) => d.title === "Affaires")!;
    const contacts = dbs.find((d) => d.title === "Contacts")!;
    // The relation points to the new Contacts, and the rows to its rows.
    const relation = app.db
      .select()
      .from(databaseProperties)
      .where(eq(databaseProperties.databaseId, deals.id))
      .all()
      .find((p) => p.type === "relation")!;
    expect((relation.config as { databaseId: string }).databaseId).toBe(contacts.id);
    const contactRows = children(contacts.id).map((r) => r.id);
    for (const r of children(deals.id)) expect(contactRows).toContain(((r.props as Record<string, string[]>)[relation.id] ?? [])[0]);
    expect(
      app.db
        .select()
        .from(databaseViews)
        .where(eq(databaseViews.databaseId, deals.id))
        .all()
        .map((v) => v.type),
    ).toEqual(["board", "table", "calendar"]);
    // The page shows the new databases.
    const blocks = JSON.stringify(root.contentJson);
    expect(blocks).toContain(deals.id);
    expect(blocks).toContain(contacts.id);
    // The database works as any other.
    const data = (await alice.get(`/api/databases/${deals.id}`)).json().database;
    expect(data.rows.length).toBe(2);
  });

  it("fill an empty page, keeping its title", async () => {
    const ws = await alice.personalWorkspace();
    const target = await alice.createPage(ws, "Mon budget");
    const res = await alice.post("/api/gallery/use", { id: "builtin:budget", pageId: target });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().pageId).toBe(target);
    expect(page(target)).toMatchObject({ title: "Mon budget", icon: "💰" });
    expect(children(target).map((c) => c.title)).toEqual(["Opérations"]);
    expect(JSON.stringify(page(target).contentJson)).toContain('"chart"');
    // The default row template comes with the meeting notes.
    const meeting = await alice.createPage(ws, "");
    await alice.post("/api/gallery/use", { id: "builtin:meeting", pageId: meeting });
    const db = children(meeting).find((c) => c.kind === "database")!;
    const tpl = children(db.id).find((r) => r.template)!;
    expect(page(db.id).defaultTemplateId).toBe(tpl.id);
  });

  it("leave a page that shows something as it is", async () => {
    const ws = await alice.personalWorkspace();
    const target = await alice.createPage(ws, "Déjà écrite");
    const kept = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "À garder" }] }] };
    app.db.update(pages).set({ contentJson: kept }).where(eq(pages.id, target)).run();
    const res = await alice.post("/api/gallery/use", { id: "builtin:budget", pageId: target });
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe("page_not_empty");
    expect(page(target)).toMatchObject({ title: "Déjà écrite", contentJson: kept });
    expect(children(target)).toEqual([]);
  });

  it("need the right to write where they go", async () => {
    const borisWs = await boris.personalWorkspace();
    expect((await alice.post("/api/gallery/use", { id: "builtin:wiki", workspaceId: borisWs })).statusCode).toBe(404);
    const borisPage = await boris.createPage(borisWs, "À moi");
    expect((await alice.post("/api/gallery/use", { id: "builtin:wiki", pageId: borisPage })).statusCode).toBe(404);
    expect((await new Client(app).get("/api/gallery")).statusCode).toBe(401);
  });
});

describe("template files", () => {
  it("export a template page with its subpages, database and rows, without people", async () => {
    const t = await makeTemplate(boris);
    const res = await boris.get(`/api/gallery/${t.root}/file`);
    expect(res.statusCode, res.body).toBe(200);
    const file = parseTemplateFile(res.body)!;
    expect(file).not.toBeNull();
    expect(file).toMatchObject({ format: "whispmind-template", version: 1, name: "Projet type", icon: "🚀", root: t.root });
    expect(file.pages.map((p) => p.title).sort()).toEqual(["Notes", "Projet type", "Tâches", "Écrire le plan"]);
    const row = file.pages.find((p) => p.id === t.row)!;
    expect(row.props).not.toHaveProperty(t.owner);
    expect(row.title).toBe("Écrire le plan");
    expect(file.pages.find((p) => p.id === t.root)!.template).toBe(false);
  });

  it("are imported into a space as a template page, with new ids everywhere", async () => {
    const t = await makeTemplate(boris);
    const file = (await boris.get(`/api/gallery/${t.root}/file`)).json() as TemplateFile;
    const ws = await alice.personalWorkspace();
    const res = await upload(alice, "/api/gallery/import", file, { workspaceId: ws });
    expect(res.statusCode, res.body).toBe(200);
    const imported = page(res.json().page.id);
    expect(imported).toMatchObject({ title: "Projet type", template: true, workspaceId: ws, parentId: null });
    expect(imported.id).not.toBe(t.root);
    const sub = children(imported.id).find((p) => p.kind === "page")!;
    const db = children(imported.id).find((p) => p.kind === "database")!;
    expect(sub.id).not.toBe(t.sub);
    // Links inside the copy follow it.
    const json = JSON.stringify(imported.contentJson);
    expect(json).toContain(sub.id);
    expect(json).toContain(db.id);
    expect(json).not.toContain(t.sub);
    // Offered in Alice's templates, and usable as any template page.
    expect((await alice.get("/api/pages/templates")).json().pages.map((p: { id: string }) => p.id)).toContain(imported.id);
    const target = await alice.createPage(ws, "");
    expect((await alice.post("/api/gallery/use", { id: imported.id, pageId: target })).statusCode).toBe(200);
    expect(
      children(target)
        .map((c) => c.title)
        .sort(),
    ).toEqual(["Notes", "Tâches"]);
  });

  it("leave out what reads a database outside the page, and keep only exact row conditions on rows of the template", async () => {
    const t = await makeTemplate(boris);
    // A database outside the template, related to the template's one; a second database inside, related to it.
    const outside = (await boris.post("/api/databases", { workspaceId: t.ws, parentId: null, title: "Clients" })).json().database;
    const client = (await boris.post(`/api/databases/${outside.id}/rows`, { title: "ACME", values: {} })).json().row;
    const score = (await boris.post(`/api/databases/${outside.id}/properties`, { name: "Score", type: "number", config: {} })).json().property;
    const relation = (databaseId: string, name: string, to: string) =>
      boris.post(`/api/databases/${databaseId}/properties`, { name, type: "relation", config: { databaseId: to } });
    const link = (await relation(t.database, "Client", outside.id)).json().property;
    const total = (
      await boris.post(`/api/databases/${t.database}/properties`, {
        name: "Score client",
        type: "rollup",
        config: { relationPropertyId: link.id, targetPropertyId: score.id, rollupFunction: "sum" },
      })
    ).json().property;
    const steps = (await boris.post("/api/databases", { workspaceId: t.ws, parentId: t.root, title: "Étapes" })).json().database;
    const task = (await relation(steps.id, "Tâche", t.database)).json().property;
    // A rollup of the rollup that goes with the outside relation.
    const nested = await boris.post(`/api/databases/${steps.id}/properties`, {
      name: "Score",
      type: "rollup",
      config: { relationPropertyId: task.id, targetPropertyId: total.id, rollupFunction: "sum" },
    });
    expect(nested.statusCode, nested.body).toBe(200);
    // Exact row conditions: on the outside relation, and on a row of the template.
    const tasksView = (await boris.get(`/api/databases/${t.database}`)).json().database.views[0].id as string;
    const outsideFilter = { propertyId: link.id, operator: "contains_id", value: client.id };
    expect((await boris.patch(`/api/databases/${t.database}/views/${tasksView}`, { config: { filters: [outsideFilter] } })).statusCode).toBe(200);
    const stepsView = steps.views[0].id as string;
    const insideFilter = { propertyId: task.id, operator: "contains_id", value: t.row };
    expect((await boris.patch(`/api/databases/${steps.id}/views/${stepsView}`, { config: { filters: [insideFilter] } })).statusCode).toBe(200);

    const file = (await boris.get(`/api/gallery/${t.root}/file`)).json() as TemplateFile;
    const kept = file.properties.map((p) => p.id);
    for (const gone of [link.id, total.id, nested.json().property.id]) expect(kept).not.toContain(gone);
    expect(kept).toContain(task.id);
    expect(file.views.find((v) => v.id === tasksView)!.config.filters).toEqual([]);
    expect(file.views.find((v) => v.id === stepsView)!.config.filters).toEqual([insideFilter]);
    expect(JSON.stringify(file)).not.toContain(client.id);

    // Used elsewhere, the condition names the copy of the row, and the page can be copied again.
    const ws = await alice.personalWorkspace();
    const imported = await upload(alice, "/api/gallery/import", file, { workspaceId: ws });
    expect(imported.statusCode, imported.body).toBe(200);
    const root = imported.json().page.id as string;
    const newTasks = children(root).find((p) => p.title === "Tâches")!;
    const newSteps = children(root).find((p) => p.title === "Étapes")!;
    const newRow = children(newTasks.id).find((r) => r.kind === "row" && !r.template)!;
    const filtersOf = (databaseId: string) => app.db.select().from(databaseViews).where(eq(databaseViews.databaseId, databaseId)).get()!.config.filters;
    expect(filtersOf(newSteps.id)).toEqual([{ ...insideFilter, propertyId: expect.any(String), value: newRow.id }]);
    const target = await alice.createPage(ws, "");
    const copied = await alice.post("/api/gallery/use", { id: root, pageId: target });
    expect(copied.statusCode, copied.body).toBe(200);

    // A file naming a row the user can't read: that condition goes, the view stays.
    const unreadable = { filters: [{ ...insideFilter, value: client.id }] };
    const crafted = { ...file, views: file.views.map((v) => (v.id === stepsView ? { ...v, config: unreadable } : v)) };
    const strip = await upload(alice, "/api/gallery/import", crafted, { workspaceId: ws });
    expect(strip.statusCode, strip.body).toBe(200);
    expect(filtersOf(children(strip.json().page.id).find((p) => p.title === "Étapes")!.id)).toEqual([]);

    // When that condition was the whole filter tree, the flat filters the tree replaced don't come back.
    const tree = { filters: [insideFilter], filterMode: "or", filterGroup: { mode: "and", children: [{ ...insideFilter, value: client.id }] } };
    const treeFile = { ...file, views: file.views.map((v) => (v.id === stepsView ? { ...v, config: tree } : v)) };
    const pruned = await upload(alice, "/api/gallery/import", treeFile, { workspaceId: ws });
    expect(pruned.statusCode, pruned.body).toBe(200);
    const prunedSteps = children(pruned.json().page.id).find((p) => p.title === "Étapes")!.id;
    const prunedConfig = app.db.select().from(databaseViews).where(eq(databaseViews.databaseId, prunedSteps)).get()!.config;
    expect(prunedConfig.filterGroup).toBeNull();
    expect(prunedConfig).not.toHaveProperty("filters");
    expect(prunedConfig).not.toHaveProperty("filterMode");
  });

  it("turn away files that aren't template files, or that break the tree", async () => {
    const ws = await alice.personalWorkspace();
    const bad = async (file: unknown) => (await upload(alice, "/api/gallery/import", file, { workspaceId: ws })).statusCode;
    expect(await bad("not json")).toBe(400);
    expect(await bad({ format: "whispmind-theme", version: 1 })).toBe(400);
    const good = builtinTemplate("project", "fr");
    expect(await bad({ ...good, version: 2 })).toBe(400);
    // A file saved before the rename to Whispmind names the format "nootion-template": still a template file.
    expect(parseTemplateFile(JSON.stringify({ ...good, format: "nootion-template" }))).not.toBeNull();
    expect(await bad({ ...good, format: "nootion-template" })).toBe(200);
    // A page whose parent isn't in the file.
    expect(await bad({ ...good, pages: [...good.pages, { ...good.pages[1]!, id: crypto.randomUUID(), parentId: crypto.randomUUID() }] })).toBe(400);
    // A row outside a database.
    expect(await bad({ ...good, pages: [...good.pages, { ...good.pages[0]!, id: crypto.randomUUID(), parentId: good.root, kind: "row" }] })).toBe(400);
    // Ids must be UUIDs: they are replaced everywhere in the file.
    expect(await bad({ ...good, root: "x", pages: good.pages.map((p) => (p.id === good.root ? { ...p, id: "x" } : p)) })).toBe(400);
    // A relation to a database of the server, or whose twin is a column of the server: an export never writes one.
    const crm = builtinTemplate("crm", "fr");
    const relation = crm.properties.find((p) => p.type === "relation")!;
    const withRelation = (config: Record<string, unknown>) => ({ ...crm, properties: crm.properties.map((p) => (p.id === relation.id ? { ...p, config: { ...p.config, ...config } } : p)) });
    expect(await bad(withRelation({ databaseId: crypto.randomUUID() }))).toBe(400);
    expect(await bad(withRelation({ twinPropertyId: crypto.randomUUID() }))).toBe(400);
    expect(await bad(crm)).toBe(200);
    // A space where Alice can't write.
    expect((await upload(alice, "/api/gallery/import", good, { workspaceId: await boris.personalWorkspace() })).statusCode).toBe(404);
    expect(await bad(good)).toBe(200);
  });

  it("have a plain file name", () => {
    expect(templateFileName("Suivi de projet : équipe/2026")).toBe("Suivi de projet equipe 2026.whispmind-template.json");
    expect(templateFileName("…")).toBe("template.whispmind-template.json");
  });
});

describe("templates of the whole server", () => {
  it("are shared by administrators from a template page, and offered to everyone", async () => {
    const t = await makeTemplate(boris);
    expect((await alice.post("/api/admin/gallery/publish", { pageId: t.root })).statusCode).toBe(403);
    const res = await boris.post("/api/admin/gallery/publish", { pageId: t.root, description: "Pour démarrer un projet" });
    expect(res.statusCode, res.body).toBe(200);
    const shared = res.json().template as GalleryTemplate;
    expect(res.json().left).toBe(0);
    expect(shared).toMatchObject({ source: "server", name: "Projet type", description: "Pour démarrer un projet", sourcePageId: t.root });
    expect(shared.contents.map((c) => c.title)).toEqual(["Notes", "Tâches"]);

    // Alice can't read Boris's page, but finds the copy and uses it.
    const forAlice = (await list(alice)).templates.find((x) => x.id === shared.id)!;
    expect(forAlice.sourcePageId).toBeNull();
    const ws = await alice.personalWorkspace();
    const used = await alice.post("/api/gallery/use", { id: shared.id, workspaceId: ws });
    expect(used.statusCode, used.body).toBe(200);
    expect(
      children(used.json().pageId)
        .map((c) => c.title)
        .sort(),
    ).toEqual(["Notes", "Tâches"]);

    // A copy stored before the rename to Whispmind names the format "nootion-template": it is still used.
    const stored = app.db.select().from(serverTemplates).where(eq(serverTemplates.id, shared.id)).get()!;
    app.db
      .update(serverTemplates)
      .set({ data: { ...(stored.data as object), format: "nootion-template" } })
      .where(eq(serverTemplates.id, shared.id))
      .run();
    expect((await alice.post("/api/gallery/use", { id: shared.id, workspaceId: ws })).statusCode).toBe(200);

    // Shared again: the same copy, updated.
    await boris.patch(`/api/pages/${t.root}`, { title: "Projet modèle" });
    const again = (await boris.post("/api/admin/gallery/publish", { pageId: t.root })).json().template;
    expect(again).toMatchObject({ id: shared.id, name: "Projet modèle", description: "Pour démarrer un projet" });
    expect((await boris.get(`/api/gallery/shared/${t.root}`)).json().template.id).toBe(shared.id);
    expect((await boris.get("/api/admin/gallery")).json().templates).toHaveLength(1);
  });

  it("only come from template pages", async () => {
    const ws = await boris.personalWorkspace();
    const plain = await boris.createPage(ws, "Pas un modèle");
    expect((await boris.post("/api/admin/gallery/publish", { pageId: plain })).statusCode).toBe(400);
  });

  it("are imported from files, renamed and removed by administrators", async () => {
    const file = builtinTemplate("reading", "en");
    expect((await upload(alice, "/api/admin/gallery/import", file)).statusCode).toBe(403);
    const res = await upload(boris, "/api/admin/gallery/import", file);
    expect(res.statusCode, res.body).toBe(200);
    const id = res.json().template.id as string;
    expect(res.json().template).toMatchObject({ name: "Reading list", sourcePageId: null });

    expect((await boris.patch(`/api/admin/gallery/${id}`, { name: "Lectures", description: "Club de lecture" })).json().template).toMatchObject({
      name: "Lectures",
      description: "Club de lecture",
    });
    // The file downloaded from the gallery carries the new name.
    expect((await alice.get(`/api/gallery/${id}/file`)).json()).toMatchObject({ name: "Lectures", description: "Club de lecture" });

    expect((await alice.request("DELETE", `/api/admin/gallery/${id}`)).statusCode).toBe(403);
    expect((await boris.delete(`/api/admin/gallery/${id}`)).statusCode).toBe(200);
    expect((await list(alice)).templates.some((x) => x.id === id)).toBe(false);
  });

  it("are listed without their data being read, and with the number of routines each has now", async () => {
    const reading = { ...builtinTemplate("reading", "en"), automations: undefined };
    const picture = { id: randomUUID(), pageId: reading.root, filename: "pool.png", mimeType: "image/png", data: "A".repeat(400_000) };
    const plain = (await upload(boris, "/api/admin/gallery/import", { ...reading, files: [picture] })).json().template as GalleryTemplate;
    const { root } = await automatedTemplate(boris);
    const shared = (await boris.post("/api/admin/gallery/publish", { pageId: root })).json().template as GalleryTemplate;
    expect([plain.automations, shared.automations]).toEqual([0, 4]);
    app.db.delete(automations).where(eq(automations.name, "La veille")).run();
    // As in a file, some stay behind: the answer says how many.
    expect((await boris.post("/api/admin/gallery/publish", { pageId: root })).json()).toMatchObject({ template: { automations: 3 }, left: 3 });

    const parsed = vi.spyOn(JSON, "parse");
    const lists = [await list(alice), (await boris.get("/api/admin/gallery")).json() as { templates: GalleryTemplate[] }];
    const longest = Math.max(...parsed.mock.calls.map(([text]) => String(text).length));
    parsed.mockRestore();
    for (const { templates } of lists) expect([plain, shared].map(({ id }) => templates.find((one) => one.id === id)!.automations)).toEqual([0, 3]);
    expect(longest).toBeLessThan(200_000);
  });

  it("go away with the gallery, while the templates of the spaces stay", async () => {
    const t = await makeTemplate(boris);
    const shared = (await boris.post("/api/admin/gallery/publish", { pageId: t.root })).json().template;
    await boris.put("/api/admin/settings", { templateGallery: false });
    const gallery = await list(boris);
    expect(gallery.enabled).toBe(false);
    expect(gallery.templates.map((x) => x.source)).toEqual(["space"]);
    const ws = await boris.personalWorkspace();
    expect((await boris.post("/api/gallery/use", { id: shared.id, workspaceId: ws })).statusCode).toBe(403);
    expect((await boris.post("/api/gallery/use", { id: "builtin:wiki", workspaceId: ws })).statusCode).toBe(403);
    expect((await boris.post("/api/gallery/use", { id: t.root, workspaceId: ws })).statusCode).toBe(200);
  });
});

/** A client that authenticates with a personal token instead of the session cookie. */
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

/** A personal token of this person, for their personal space, as a client. */
async function tokenOf(c: Client): Promise<TokenClient> {
  const res = await c.post("/api/tokens", { name: "Script", workspaceIds: [await c.personalWorkspace()], readOnly: false, expiresInDays: null });
  expect(res.statusCode, res.body).toBe(200);
  return new TokenClient(app, res.json().token);
}

/** A guest Boris invites to edit a page of a shared space, signed in. */
async function inviteGuest(pageId: string): Promise<Client> {
  const res = await boris.post(`/api/pages/${pageId}/guests`, { email: "gina@dehors.fr", role: "editor" });
  expect(res.statusCode, res.body).toBe(200);
  const gina = new Client(app);
  const accepted = await gina.post(`/api/invitations/${res.json().url.split("/invite/")[1]}/accept`, { name: "Gina", email: "gina@dehors.fr", password: "gina-password", locale: "fr" });
  expect(accepted.statusCode, accepted.body).toBe(200);
  expect(accepted.json().user.role).toBe("guest");
  return gina;
}

/** An empty page of a new shared space of Boris's, which a guest is invited to edit. */
async function guestPage(): Promise<{ page: string; gina: Client }> {
  const team = (await boris.post("/api/workspaces", { name: "Équipe" })).json().workspace.id as string;
  const page = await boris.createPage(team, "Pour Gina");
  return { page, gina: await inviteGuest(page) };
}

const automationsOf = (databaseIds: string[]) =>
  app.db
    .select()
    .from(automations)
    .where(inArray(automations.databaseId, databaseIds))
    .all()
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.name.localeCompare(b.name));
const databasesUnder = (id: string) => children(id).filter((p) => p.kind === "database");

/**
 * The template of makeTemplate with a status, a date and a second database, and automations of each kind: some a file
 * carries (a notify step to a column, a date ahead, a schedule), some it doesn't (a webhook, a database outside the
 * template, a weather condition), some only in part (people named, a link to open).
 */
async function automatedTemplate(c: Client) {
  const t = await makeTemplate(c);
  const done = randomUUID();
  const status = (await c.post(`/api/databases/${t.database}/properties`, {
    name: "Statut",
    type: "select",
    config: { options: [{ id: "a", name: "À faire" }, { id: done, name: "Fait" }] },
  })).json().property.id as string;
  const due = (await c.post(`/api/databases/${t.database}/properties`, { name: "Échéance", type: "date" })).json().property.id as string;
  const log = (await c.post("/api/databases", { workspaceId: t.ws, parentId: t.root, title: "Journal" })).json().database;
  const outside = (await c.post("/api/databases", { workspaceId: t.ws, parentId: null, title: "Ailleurs" })).json().database;
  const alice = (await c.get("/api/users")).json().users.find((u: { name: string }) => u.name === "Alice").id as string;
  const notDone = { type: "row", filter: { mode: "and", children: [{ propertyId: status, operator: "is_not", value: done }] } };
  const add = async (body: Record<string, unknown>) => {
    const res = await c.post(`/api/databases/${t.database}/automations`, { enabled: true, ...body });
    expect(res.statusCode, res.body).toBe(200);
    return res.json().automation.id as string;
  };
  const tell = await add({
    name: "Prévenir",
    trigger: { type: "property_changed", propertyId: status, to: done },
    conditions: [notDone],
    steps: [{ type: "notify", to: [{ kind: "people", propertyId: t.owner }, { kind: "users", userIds: [alice] }], title: "Tâche {{row.title}}", body: "Merci de vérifier" }],
  });
  const eve = await add({
    name: "La veille",
    trigger: { type: "date_reached", propertyId: due, offset: { n: 1, unit: "days" } },
    steps: [{ type: "add_row", databaseId: log.id, values: { [log.properties[0].id]: "Rappel {{row.title}}" } }],
  });
  const monday = await add({
    name: "Chaque lundi",
    enabled: false,
    trigger: { type: "schedule", frequency: "weekly", weekdays: [1], time: "08:00", timeZone: "Europe/Paris", startDate: "2026-01-05", endDate: "2026-03-30" },
    steps: [{ type: "add_row", databaseId: log.id, values: { [log.properties[0].id]: "Revue" } }],
  });
  const stamp = await add({ name: "Lien et statut", trigger: { type: "row_added" }, steps: [{ type: "open", url: "/page/x" }, { type: "update_row", values: { [status]: "À faire" } }] });
  const hook = await add({ name: "Appel", trigger: { type: "row_added" }, steps: [{ type: "webhook", url: "https://example.org/secret-path" }] });
  const away = await add({ name: "Ailleurs", trigger: { type: "row_added" }, steps: [{ type: "add_row", databaseId: outside.id, values: {} }] });
  // A weather condition needs the weather turned on to be saved: written as it is stored.
  const rain = randomUUID();
  app.db
    .insert(automations)
    .values({
      id: rain,
      databaseId: t.database,
      name: "S'il pleut",
      trigger: { type: "row_added" },
      steps: [{ type: "update_row", values: { [status]: "À faire" } }],
      conditions: [{ type: "weather", place: { name: "Town", latitude: 1, longitude: 2 }, day: 1, is: "rain" }],
      createdBy: await c.id(),
    })
    .run();
  return { ...t, status, due, done, log: log.id as string, outside: outside.id as string, alice, ids: { tell, eve, monday, stamp, hook, away, rain } };
}

describe("automations in templates", () => {
  it("travel in template files, without what belongs to the server or to people", async () => {
    const t = await automatedTemplate(boris);
    const answer = await boris.get(`/api/gallery/${t.root}/file`);
    const file = answer.json() as TemplateFile;
    expect(parseTemplateFile(JSON.stringify(file))).not.toBeNull();
    // Three stay behind: the answer says so, the file doesn't.
    expect(answer.headers[ROUTINES_LEFT_HEADER]).toBe("3");
    expect((await boris.get("/api/gallery/builtin:hub/file")).headers).not.toHaveProperty(ROUTINES_LEFT_HEADER);
    const carried = file.automations!;
    expect(carried.map((a) => a.name)).toEqual(["Prévenir", "La veille", "Chaque lundi", "Lien et statut"]);
    const byName = (name: string) => carried.find((a) => a.name === name)!;
    // People named go, the column stays; the link to open goes, the change stays.
    expect(byName("Prévenir").steps).toEqual([
      { type: "notify", to: [{ kind: "people", propertyId: t.owner, fallback: "none" }], title: "Tâche {{row.title}}", body: "Merci de vérifier" },
    ]);
    expect(byName("Prévenir")).toMatchObject({ databaseId: t.database, enabled: true, trigger: { type: "property_changed", propertyId: t.status, to: t.done } });
    expect(byName("Lien et statut").steps.map((s) => s.type)).toEqual(["update_row"]);
    expect(byName("Chaque lundi").enabled).toBe(false);
    const json = JSON.stringify(carried);
    for (const gone of [t.alice, t.outside, "example.org", "Town"]) expect(json).not.toContain(gone);

    // Imported: new ids everywhere, paused, run as the person importing, in their time zone.
    const ws = await alice.personalWorkspace();
    const res = await upload(alice, "/api/gallery/import", file, { workspaceId: ws, timeZone: "America/New_York" });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().automations).toEqual({ added: 4, paused: 4, left: 0 });
    const root = res.json().page.id as string;
    const tasks = children(root).find((p) => p.title === "Tâches")!;
    const log = children(root).find((p) => p.title === "Journal")!;
    const made = automationsOf([tasks.id, log.id]);
    expect(made.map((a) => a.name).sort()).toEqual(["Chaque lundi", "La veille", "Lien et statut", "Prévenir"]);
    const aliceId = await alice.id();
    for (const a of made) {
      expect(a).toMatchObject({ databaseId: tasks.id, enabled: false, createdBy: aliceId, timeZone: "America/New_York", pausedReason: null });
      expect(Object.values(t.ids)).not.toContain(a.id);
    }
    const columns = app.db.select().from(databaseProperties).where(eq(databaseProperties.databaseId, tasks.id)).all();
    const column = (name: string) => columns.find((p) => p.name === name)!.id;
    const tell = made.find((a) => a.name === "Prévenir")!;
    expect(tell.trigger).toEqual({ type: "property_changed", propertyId: column("Statut"), to: t.done });
    expect((tell.steps as ButtonStep[])[0]).toMatchObject({ to: [{ kind: "people", propertyId: column("Responsable") }] });
    expect(JSON.stringify(tell.conditions)).toContain(column("Statut"));
    const eve = made.find((a) => a.name === "La veille")!;
    expect(eve.trigger).toMatchObject({ propertyId: column("Échéance"), offset: { n: 1, unit: "days" } });
    expect((eve.steps as ButtonStep[])[0]).toMatchObject({ type: "add_row", databaseId: log.id });
    // A schedule starts the day the template is used, in the time zone given, and keeps its length (12 weeks).
    const monday = made.find((a) => a.name === "Chaque lundi")!.trigger as AutomationTrigger;
    const start = dayIn(new Date(), "America/New_York");
    const end = new Date(Date.parse(`${start}T00:00:00Z`) + 84 * 86_400_000).toISOString().slice(0, 10);
    expect(monday).toMatchObject({ type: "schedule", timeZone: "America/New_York", startDate: start, endDate: end });

    // Exported again, they come back the same.
    const again = (await alice.get(`/api/gallery/${root}/file`)).json() as TemplateFile;
    const shape = (list: TemplateFileAutomation[]) => list.map((a) => [a.name, a.trigger.type, a.steps.map((s) => s.type), a.conditions.length]).sort();
    expect(shape(again.automations!)).toEqual(shape(carried));

    // A time zone the server doesn't know is turned away.
    expect((await upload(alice, "/api/gallery/import", file, { workspaceId: ws, timeZone: "Mars/Olympus" })).statusCode).toBe(400);
  });

  it("leave out choices and a view that were deleted, not the routine that names them", async () => {
    const t = await makeTemplate(boris);
    const add = async (name: string, type: string, config: object = {}) => (await boris.post(`/api/databases/${t.database}/properties`, { name, type, config })).json().property.id as string;
    const options = (...ids: string[]) => ({ options: ids.map((id) => ({ id, name: id, color: "red" })) });
    const [kind, opinion, rating] = [await add("Genre", "select", options("music", "food")), await add("Avis", "select", options("good", "bad")), await add("Note", "number")];
    const outside = (await boris.post("/api/databases", { workspaceId: t.ws, parentId: null, title: "Ailleurs" })).json().database.views[0].id as string;
    const view = (await boris.post(`/api/databases/${t.database}/views`, { name: "Triée", type: "table" })).json().view.id as string;
    const createdBy = await boris.id();
    const finds = (name: string, optionIds: string[], rate: object = {}) => {
      const output = { kind: "rows", databaseId: t.database, max: 2, values: {}, each: { propertyId: kind, optionIds }, rate: { propertyId: rating, marks: { propertyId: opinion, liked: ["good"], disliked: ["bad"] }, ...rate } };
      app.db.insert(automations).values({ id: randomUUID(), databaseId: t.database, name, trigger: { type: "manual" }, steps: [{ type: "ai", instructions: "x", sources: { web: true }, output }], createdBy }).run();
    };
    finds("One left", ["music", "food"], { viewId: view });
    finds("None left", ["music"]);
    finds("Another database's view", ["food"], { viewId: outside });
    for (const [column, left] of [[kind, "food"], [opinion, "good"]] as const) expect((await boris.patch(`/api/databases/${t.database}/properties/${column}`, { config: options(left) })).statusCode).toBe(200);
    expect((await boris.delete(`/api/databases/${t.database}/views/${view}`)).statusCode).toBe(200);

    const res = await boris.get(`/api/gallery/${t.root}/file`);
    const carried = parseTemplateFile(res.body)!.automations ?? [];
    expect(carried.map((a) => a.name)).toEqual(["One left"]);
    expect(carried[0]!.steps[0]).toMatchObject({ output: { each: { propertyId: kind, optionIds: ["food"] }, rate: { propertyId: rating, marks: { propertyId: opinion, liked: ["good"], disliked: [] } } } });
    expect(res.body).not.toContain(view);
    // The routine itself stays as it was.
    expect(JSON.stringify(automationsOf([t.database]).find((a) => a.name === "One left")!.steps)).toContain(view);
    const used = await upload(alice, "/api/gallery/import", res.json(), { workspaceId: await alice.personalWorkspace() });
    expect(used.json().automations).toEqual({ added: 1, paused: 1, left: 0 });
  });

  it("turn away files whose automations reach outside the file, or do what a file doesn't carry", async () => {
    const t = await automatedTemplate(boris);
    const file = (await boris.get(`/api/gallery/${t.root}/file`)).json() as TemplateFile;
    const ws = await alice.personalWorkspace();
    const tell = file.automations!.find((a) => a.name === "Prévenir")!;
    const eve = file.automations!.find((a) => a.name === "La veille")!;
    const status = async (...extra: Record<string, unknown>[]) =>
      (await upload(alice, "/api/gallery/import", { ...file, automations: [...file.automations!, ...extra] }, { workspaceId: ws })).statusCode;
    const step = (s: Record<string, unknown>) => ({ ...tell, id: randomUUID(), steps: [s] });
    // A database, a page, a column or a person of a server: named in a step, a trigger, or in a text.
    expect(await status(step({ type: "add_row", databaseId: randomUUID(), values: {} }))).toBe(400);
    expect(await status(step({ type: "append_page", pageId: randomUUID(), content: "x" }))).toBe(400);
    expect(await status(step({ type: "update_row", values: { [randomUUID()]: "x" } }))).toBe(400);
    expect(await status(step({ type: "update_row", values: { [t.status]: `voir /page/${randomUUID()}` } }))).toBe(400);
    expect(await status({ ...tell, id: randomUUID(), trigger: { type: "property_changed", propertyId: randomUUID(), to: null } })).toBe(400);
    expect(await status({ ...eve, id: randomUUID(), databaseId: t.sub })).toBe(400);
    // What only works on a server, or for people of it.
    expect(await status(step({ type: "webhook", url: "https://example.org/hook" }))).toBe(400);
    expect(await status(step({ type: "open", url: "/page/x" }))).toBe(400);
    expect(await status(step({ type: "notify", to: [{ kind: "users", userIds: [t.alice] }], title: "" }))).toBe(400);
    expect(await status({ ...tell, id: randomUUID(), conditions: [{ type: "weather", place: { name: "Town", latitude: 1, longitude: 2 }, day: 0, is: "rain" }] })).toBe(400);
    // What the app refuses when an automation is saved: a schedule has no row to change, nor ends before it starts.
    expect(await status({ ...eve, id: randomUUID(), trigger: { type: "schedule", frequency: "daily", time: "08:00", timeZone: "UTC", startDate: "2026-01-01" }, steps: tell.steps })).toBe(400);
    const monday = file.automations!.find((a) => a.name === "Chaque lundi")!;
    expect(await status({ ...monday, id: randomUUID(), trigger: { ...monday.trigger, endDate: "2025-12-31" } })).toBe(400);
    // Ids are unique in the whole file.
    expect(await status({ ...tell, id: t.root })).toBe(400);
    expect(await status({ ...tell, id: randomUUID() })).toBe(200);
  });

  it("are written for the person using the file alone, with none of the pages, databases or web pages they read", async () => {
    const t = await makeTemplate(boris);
    const chosen = await boris.createPage(t.ws, "Source");
    const named = ["https://example.org/pool/hours"];
    const step: AiStep = {
      type: "ai",
      instructions: "Sum up.",
      sources: {
        row: false,
        rowUrl: null,
        viewId: null,
        workspace: false,
        web: true,
        domains: ["example.org"],
        pages: [{ id: chosen, subpages: true }],
        databases: [{ id: t.database, viewId: null }],
        addresses: named,
      },
      depth: "quick",
      output: { kind: "text" },
    };
    app.db
      .insert(automations)
      .values({
        id: randomUUID(),
        databaseId: t.database,
        name: "Summary",
        trigger: { type: "schedule", frequency: "daily", interval: 1, weekdays: [1], monthDay: 1, time: "09:00", timeZone: "UTC", startDate: "2030-01-01", endDate: null },
        steps: [step, { type: "append_page", pageId: t.sub, content: "{{ai.text}}" }],
        access: { edit: "editors", ask: true },
        createdBy: await boris.id(),
      })
      .run();

    const file = (await boris.get(`/api/gallery/${t.root}/file`)).json() as TemplateFile;
    const [carried] = file.automations!;
    expect(carried).not.toHaveProperty("access");
    expect((carried!.steps[0] as AiStep).sources).not.toHaveProperty("pages");
    expect((carried!.steps[0] as AiStep).sources).not.toHaveProperty("databases");
    // Nor the web pages named to be read at every run; the websites the search keeps to are only a limit, and stay.
    expect((carried!.steps[0] as AiStep).sources).not.toHaveProperty("addresses");
    expect((carried!.steps[0] as AiStep).sources).toMatchObject({ web: true, domains: ["example.org"] });
    expect(JSON.stringify(file)).not.toContain("/pool/hours");

    const ws = await alice.personalWorkspace();
    const res = await upload(alice, "/api/gallery/import", file, { workspaceId: ws });
    expect(res.statusCode, res.body).toBe(200);
    const [made] = automationsOf(databasesUnder(res.json().page.id).map((d) => d.id));
    expect(made).toMatchObject({ enabled: false, createdBy: await alice.id(), access: { edit: "owner", ask: false } });
    expect((made!.steps as AiStep[])[0]!.sources).not.toHaveProperty("pages");
    expect((made!.steps as AiStep[])[0]!.sources).not.toHaveProperty("addresses");

    // A file that brings who may change it, or what to read, is turned away as a whole.
    const status = async (more: object) => (await upload(alice, "/api/gallery/import", { ...file, automations: [{ ...carried, ...more }] }, { workspaceId: ws })).statusCode;
    expect(await status({ access: { edit: "editors", ask: false } })).toBe(400);
    expect(await status({ steps: [step, carried!.steps[1]] })).toBe(400);
    const withNamed = { ...carried!.steps[0], sources: { ...(carried!.steps[0] as AiStep).sources, addresses: named } };
    expect(await status({ steps: [withNamed, carried!.steps[1]] })).toBe(400);
    expect(await status({})).toBe(200);

    // A copy of the page and the template used in the app bring the routine in the same way: without what it was told to read.
    const copy = (await boris.post(`/api/pages/${t.root}/duplicate`)).json().page.id as string;
    const used = (await boris.post("/api/gallery/use", { id: t.root, workspaceId: t.ws })).json().pageId as string;
    for (const root of [copy, used]) {
      const [brought] = automationsOf(databasesUnder(root).map((d) => d.id));
      expect(brought).toMatchObject({ enabled: false, name: "Summary" });
      const { sources } = (brought!.steps as AiStep[])[0]!;
      for (const key of ["pages", "databases", "addresses"]) expect(sources).not.toHaveProperty(key);
      expect(sources).toMatchObject({ web: true, domains: ["example.org"] });
    }
    // The routine they came from keeps its own.
    expect((automationsOf([t.database])[0]!.steps as AiStep[])[0]!.sources.addresses).toEqual(named);
  });

  it("are counted as missing in a file when they belong to no database but fill it, for their owner alone", async () => {
    const t = await automatedTemplate(boris);
    const owner = await boris.id();
    const personal = (createdBy: string, ...steps: object[]) =>
      app.db.insert(automations).values({ id: randomUUID(), databaseId: null, name: "Every morning", trigger: { type: "manual" }, steps, createdBy }).run();
    const left = async () => {
      const file = await boris.get(`/api/gallery/${t.root}/file`);
      expect(file.body).not.toContain("Every morning");
      const { left: shared } = (await boris.post("/api/admin/gallery/publish", { pageId: t.root })).json();
      return [Number(file.headers[ROUTINES_LEFT_HEADER]), shared];
    };
    // The three of its databases that can't come along.
    expect(await left()).toEqual([3, 3]);
    // Elsewhere, only from the template, or somebody else's.
    personal(owner, { type: "add_row", databaseId: t.outside, values: {} });
    personal(owner, { type: "create_page", parentId: null, templateId: t.root, title: "Week" });
    personal(t.alice, { type: "add_row", databaseId: t.log, values: {} });
    expect(await left()).toEqual([3, 3]);
    // One that fills two places counts once.
    personal(owner, { type: "add_row", databaseId: t.outside, values: {} }, { type: "add_row", databaseId: t.log, values: {} }, { type: "append_page", pageId: t.root, text: "Hello" });
    expect(await left()).toEqual([4, 4]);
    personal(owner, { type: "create_page", parentId: t.root, title: "Today" });
    expect(await left()).toEqual([5, 5]);
  });

  it("come along paused when a page is copied, and stay behind for someone who can't edit the original", async () => {
    const t = await automatedTemplate(boris);
    const borisId = await boris.id();
    // Boris may change them: everything comes, paused, with him as its author.
    const copy = (await boris.post(`/api/pages/${t.root}/duplicate`)).json().page.id as string;
    const copied = automationsOf(databasesUnder(copy).map((d) => d.id));
    expect(copied).toHaveLength(7);
    for (const a of copied) expect(a).toMatchObject({ enabled: false, createdBy: borisId });
    expect(JSON.stringify(copied)).toContain("example.org");
    expect(copied.find((a) => a.name === "Ailleurs")!.steps).toEqual([{ type: "add_row", databaseId: t.outside, values: {}, open: false }]);
    expect(copied.find((a) => a.name === "La veille")!.steps).toMatchObject([{ databaseId: databasesUnder(copy).find((d) => d.title === "Journal")!.id }]);
    // The original ones are unchanged.
    expect(automationsOf([t.database]).filter((a) => a.enabled)).toHaveLength(6);

    // Alice only reads the template: she sees of each what kind of steps it has, and a copy or a file tells her no more,
    // also where every editor of the database may change them. The rest of the template comes along.
    app.db.update(automations).set({ access: { edit: "editors", ask: false } }).where(eq(automations.databaseId, t.database)).run();
    expect((await boris.put(`/api/pages/${t.root}/shares`, { userId: t.alice, role: "viewer" })).statusCode).toBe(200);
    const shown = (await alice.get(`/api/databases/${t.database}/automations`)).json().automations as { name: string; steps: ButtonStep[] }[];
    expect(shown.find((a) => a.name === "Prévenir")!.steps).toEqual([{ type: "notify" }]);
    const hidden = [t.outside, "example.org", "Town", '"notify"', "Tâche {{row.title}}", "Merci de vérifier", "Rappel {{row.title}}", "Revue"];
    const ws = await alice.personalWorkspace();
    const used = await alice.post("/api/gallery/use", { id: t.root, workspaceId: ws });
    expect(used.statusCode, used.body).toBe(200);
    expect(used.json().automations).toEqual({ added: 0, paused: 0, left: 7 });
    const databases = databasesUnder(used.json().pageId);
    expect(databases.map((d) => d.title).sort()).toEqual(["Journal", "Tâches"]);
    expect(automationsOf(databases.map((d) => d.id))).toEqual([]);
    const file = await alice.get(`/api/gallery/${t.root}/file`);
    expect((file.json() as TemplateFile).pages.length).toBeGreaterThan(3);
    expect(file.json()).not.toHaveProperty("automations");
    // As many as the app shows her there, and as a copy counts.
    expect(file.headers[ROUTINES_LEFT_HEADER]).toBe("7");
    for (const gone of hidden) expect(file.body).not.toContain(gone);
    // Boris may change them: his file tells.
    expect(JSON.stringify((await boris.get(`/api/gallery/${t.root}/file`)).json())).toContain("Merci de vérifier");
  });

  it("keep their state only for a ready-made template used in the app, unless asked for paused", async () => {
    builtins.extra = (file) => {
      const tasks = file.pages.find((p) => p.kind === "database")!;
      const columns = file.properties.filter((p) => p.databaseId === tasks.id);
      const status = columns.find((p) => p.type === "status")!;
      const done = status.config.options!.find((o) => o.group === "done")!.id;
      const person = columns.find((p) => p.type === "person")!;
      const title = columns.find((p) => p.type === "title")!;
      return [
        {
          id: randomUUID(),
          databaseId: tasks.id,
          name: "Tell",
          enabled: true,
          trigger: { type: "property_changed", propertyId: person.id, to: null },
          steps: [{ type: "notify", to: [{ kind: "people", propertyId: person.id, fallback: "none" }], title: "" }],
          conditions: [{ type: "row", filter: { mode: "and", children: [{ propertyId: status.id, operator: "is_not", value: done }] } }],
          timeZone: null,
        },
        {
          id: randomUUID(),
          databaseId: tasks.id,
          name: "Weekly",
          enabled: false,
          trigger: { type: "schedule", frequency: "weekly", interval: 1, weekdays: [1], monthDay: 1, time: "09:00", timeZone: "UTC", startDate: "2026-01-05", endDate: null },
          steps: [{ type: "add_row", databaseId: tasks.id, values: { [title.id]: "Review" }, open: false }],
          conditions: [],
          timeZone: null,
        },
      ];
    };
    // Valid in every language (option ids of a ready-made template are UUIDs: they may be named).
    for (const locale of LOCALES) expect(templateFileSchema.safeParse(JSON.parse(JSON.stringify(builtinTemplate("project", locale)))).success).toBe(true);

    const ws = await alice.personalWorkspace();
    const use = async (c: Client, body: Record<string, unknown> = {}) => {
      const res = await c.post("/api/gallery/use", { id: "builtin:project", workspaceId: ws, timeZone: "Europe/Berlin", ...body });
      expect(res.statusCode, res.body).toBe(200);
      const made = automationsOf(databasesUnder(res.json().pageId).map((d) => d.id));
      return { added: res.json().automations, state: Object.fromEntries(made.map((a) => [a.name, a.enabled])), made };
    };
    const inApp = await use(alice);
    expect(inApp.added).toEqual({ added: 2, paused: 1, left: 0 });
    expect(inApp.state).toEqual({ Tell: true, Weekly: false });
    for (const a of inApp.made) expect(a).toMatchObject({ createdBy: await alice.id(), timeZone: "Europe/Berlin" });
    expect(inApp.made.find((a) => a.name === "Weekly")!.trigger).toMatchObject({ timeZone: "Europe/Berlin", startDate: dayIn(new Date(), "Europe/Berlin") });

    expect((await use(alice, { automations: "paused" })).state).toEqual({ Tell: false, Weekly: false });

    // With a token (an agent, a script), all are paused.
    const res = await alice.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null });
    expect(res.statusCode, res.body).toBe(200);
    const token = new TokenClient(app, res.json().token);
    const byToken = await use(token);
    expect(byToken.added).toEqual({ added: 2, paused: 2, left: 0 });
    expect(byToken.state).toEqual({ Tell: false, Weekly: false });

    // A server's template, and a template page copied with a token: paused as well.
    const file = builtinTemplate("project", "fr");
    const shared = (await upload(boris, "/api/admin/gallery/import", file)).json().template as GalleryTemplate;
    expect(shared.automations).toBe(2);
    expect((await use(alice, { id: shared.id })).state).toEqual({ Tell: false, Weekly: false });
    const target = await alice.createPage(ws, "");
    const template = (await use(alice)).made[0]!.databaseId!;
    const templatePage = page(template).parentId!;
    await alice.patch(`/api/pages/${templatePage}`, { template: true });
    expect((await token.post(`/api/pages/${target}/apply-template`, { templateId: templatePage })).statusCode).toBe(200);
    expect(automationsOf(databasesUnder(target).map((d) => d.id)).map((a) => a.enabled)).toEqual([false, false]);
  });
});

describe("the planning hub", () => {
  const text = (key: keyof typeof BUILTIN_TEXT.en) => BUILTIN_TEXT.fr[key];
  const columnsOf = (databaseId: string) =>
    app.db.select().from(databaseProperties).where(eq(databaseProperties.databaseId, databaseId)).all() as (Omit<typeof databaseProperties.$inferSelect, "config"> & { config: PropertyConfig })[];
  const column = (databaseId: string, name: string) => columnsOf(databaseId).find((p) => p.name === name)!;
  const titleOf = (databaseId: string) => columnsOf(databaseId).find((p) => p.type === "title")!.id;
  const told = async (c: Client) =>
    ((await c.get("/api/comments/notifications")).json().notifications as { kind: string; title: string; pageId: string }[]).filter((n) => n.kind === "automation");

  /** The hub as Alice uses it in the app: its root page, and its databases by their names. */
  async function useHub(c: Client = alice) {
    const res = await c.post("/api/gallery/use", { id: "builtin:hub", workspaceId: await c.personalWorkspace(), timeZone: "UTC" });
    expect(res.statusCode, res.body).toBe(200);
    const root = res.json().pageId as string;
    const databases = Object.fromEntries(databasesUnder(root).map((d) => [d.title, d.id])) as Record<string, string>;
    return { root, databases, tasks: databases[text("hub.tasks")]!, payments: databases[text("hub.payments")]!, appointments: databases[text("hub.appointments")]!, ideas: databases[text("hub.ideas")]! };
  }
  const addRow = async (c: Client, databaseId: string, values: Record<string, unknown>) => {
    const res = await c.post(`/api/databases/${databaseId}/rows`, { values });
    expect(res.statusCode, res.body).toBe(200);
    return res.json().row as { id: string; values: Record<string, unknown> };
  };

  /** The names of the two automations that ask the AI. */
  const aiNames = () => [text("hub.autoAiSummary"), text("hub.autoAiEvents")];
  const code = (res: { statusCode: number; json: () => { error: string } }) => [res.statusCode, res.json().error];
  const allowAi = async () => expect((await boris.put("/api/admin/settings", { aiRuns: true, aiAutomations: true })).statusCode).toBe(200);

  it("is a ready-made template for teams and households, with a dashboard, its own reminders and no person named", () => {
    const placeholders = (s: string) => (s.match(/\{\{[^}]*\}\}/g) ?? []).sort().join();
    for (const locale of LOCALES) {
      const file = builtinTemplate("hub", locale);
      expect(file.pages.filter((p) => p.kind === "database")).toHaveLength(4);
      expect(file.pages.find((p) => p.parentId === file.root && p.kind === "page")).toBeTruthy();
      const list = file.automations ?? [];
      expect(list).toHaveLength(13);
      // Everything is on, but the weekly review, which waits to be checked, and the two that ask the AI.
      expect(list.filter((a) => !a.enabled).map((a) => a.trigger.type)).toEqual(["schedule", "schedule", "schedule"]);
      const people = new Set(file.properties.filter((p) => p.type === "person").map((p) => p.id));
      for (const a of list) {
        expect(a.timeZone).toBeNull();
        for (const step of a.steps) {
          expect(["webhook", "open"]).not.toContain(step.type);
          if (step.type !== "notify") continue;
          // What the AI worked out goes to whoever turned it on.
          if (usesAi(a.steps)) {
            expect(step.to).toEqual([{ kind: "runner" }]);
            continue;
          }
          // Reminders tell the person of a column, and nobody when it is empty: never a person chosen by name.
          expect(step.to).toHaveLength(1);
          expect(step.to[0]).toMatchObject({ kind: "people", fallback: "none" });
          expect(people.has((step.to[0] as { propertyId: string }).propertyId)).toBe(true);
        }
      }
      // The sample rows name nobody, and the columns that name people start with the person adding a row.
      for (const row of file.pages.filter((p) => p.kind === "row")) for (const id of people) expect(row.props?.[id]).toBeUndefined();
      for (const id of people) expect(file.properties.find((p) => p.id === id)!.config.default).toEqual({ kind: "creator" });
      // A default is an option of its column.
      for (const prop of file.properties.filter((p) => p.config.options && p.config.default !== undefined))
        expect(prop.config.options!.map((o) => o.id)).toContain(prop.config.default);
      // No view, widget or automation names anything but ids of the file (the schema checks the automations too).
      const ids = new Set([...file.pages, ...file.properties, ...file.views].map((x) => x.id));
      for (const prop of file.properties) for (const o of prop.config.options ?? []) ids.add(o.id);
      for (const view of file.views) for (const rule of view.config.formatRules ?? []) ids.add(rule.id);
      const named = JSON.stringify([file.views, file.pages.map((p) => p.content)]).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g) ?? [];
      for (const id of named) expect(ids.has(id), `${locale}: ${id}`).toBe(true);
    }
    // Every language keeps the variables of the texts, as the reminders read them.
    for (const key of Object.keys(BUILTIN_TEXT.en).filter((k) => k.startsWith("hub.")) as (keyof typeof BUILTIN_TEXT.en)[])
      for (const locale of LOCALES) expect(placeholders(BUILTIN_TEXT[locale][key]), `${locale} ${key}`).toBe(placeholders(BUILTIN_TEXT.en[key]));
  });

  it("shows everything at one look: compact over the full width, with its lists side by side and its welcome on a page of its own", () => {
    type Block = { type: string; attrs?: Record<string, unknown>; content?: Block[]; text?: string };
    for (const locale of LOCALES) {
      const file = builtinTemplate("hub", locale);
      const root = file.pages.find((p) => p.id === file.root)!;
      expect(root).toMatchObject({ compact: true, fullWidth: true });
      // No other page of it, and no other ready-made template, is one.
      expect(file.pages.filter((p) => p.compact || p.fullWidth)).toEqual([root]);
      const view = (id: unknown) => file.views.find((v) => v.id === id)!.name;
      const words = BUILTIN_TEXT[locale];
      const blocks = (root.content as unknown as Block).content!;
      expect(blocks.map((b) => b.type)).toEqual(["columns", "columns", "columns", "paragraph"]);
      // Four figures, three lists, and a list beside a chart, each alone in its column.
      const inColumns = (row: Block) => row.content!.map((column) => (expect(column.content).toHaveLength(1), column.content![0]!));
      const [figures, lists, below] = blocks.slice(0, 3).map(inColumns);
      expect(figures!.map((b) => [b.type, b.attrs!.label])).toEqual(["hub.openTasks", "hub.overdueTasks", "hub.openPayments", "hub.due30"].map((key) => ["metric", words[key as "hub.openTasks"]]));
      expect(lists!.map((b) => b.type)).toEqual(["databaseRows", "upcomingEvents", "databaseRows"]);
      expect([view(lists![0]!.attrs!.viewId), view(lists![2]!.attrs!.viewId)]).toEqual([words["hub.dueSoon"], words["hub.open"]]);
      expect(below!.map((b) => b.type)).toEqual(["databaseRows", "chart"]);
      // None lists more rows than fit.
      for (const list of [...lists!, ...below!]) if (list.type === "databaseRows") expect(list.attrs!.limit).toBe(5);
      // The links: one line, to the four databases and the page that explains the hub.
      const start = file.pages.find((p) => p.parentId === file.root && p.kind === "page")!;
      const links = blocks[3]!.content!.filter((n) => n.type === "pageLink").map((n) => n.attrs!.pageId);
      expect(links).toHaveLength(5);
      expect(links.at(-1)).toBe(start.id);
      expect(new Set(links)).toEqual(new Set(file.pages.filter((p) => p.parentId === file.root).map((p) => p.id)));
      // The welcome and its three steps open that page, and are no longer on the dashboard.
      const said = (page: typeof start) => JSON.stringify(page.content);
      const first = (start.content as unknown as Block).content![0]!;
      expect(first.type).toBe("callout");
      for (const key of ["hub.intro", "hub.step1", "hub.step2", "hub.step3"] as const) {
        expect(JSON.stringify(first), `${locale} ${key}`).toContain(JSON.stringify(words[key]).slice(1, -1));
        expect(said(root), `${locale} ${key}`).not.toContain(JSON.stringify(words[key]).slice(1, -1));
      }
    }
    for (const key of BUILTIN_TEMPLATES.filter((k) => k !== "hub")) expect(builtinTemplate(key, "en").pages.some((p) => p.compact), key).toBe(false);
  });

  it("is listed for work and for personal use alike", async () => {
    const hub = (await list(alice)).templates.find((t) => t.id === "builtin:hub")!;
    expect(hub).toMatchObject({ source: "builtin", category: "both", name: text("hub.name"), automations: 13 });
    expect(hub.contents.map((c) => c.kind).sort()).toEqual(["database", "database", "database", "database", "page"]);
  });

  it("makes four databases and a dashboard whose blocks show their own views, with automations on but the weekly review", async () => {
    const hub = await useHub();
    expect(Object.keys(hub.databases).sort()).toEqual([text("hub.appointments"), text("hub.ideas"), text("hub.payments"), text("hub.tasks")].sort());
    const made = automationsOf(Object.values(hub.databases));
    expect(made).toHaveLength(13);
    expect(made.filter((a) => !a.enabled).map((a) => a.name).sort()).toEqual([text("hub.autoWeekly"), ...aiNames()].sort());
    for (const a of made) expect(a).toMatchObject({ createdBy: await alice.id(), timeZone: "UTC" });
    expect(made.find((a) => a.name === text("hub.autoWeekly"))!.trigger).toMatchObject({ timeZone: "UTC", startDate: dayIn(new Date(), "UTC") });
    // Its dashboard blocks read the views and columns of the new databases.
    const owned = new Map(app.db.select().from(databaseViews).all().map((v) => [v.id, v.databaseId]));
    const blocks: { type: string; attrs: Record<string, unknown> }[] = [];
    const walk = (node: { type?: string; attrs?: Record<string, unknown>; content?: unknown[] }) => {
      if (["metric", "databaseRows", "chart", "upcomingEvents"].includes(node.type ?? "")) blocks.push(node as (typeof blocks)[number]);
      for (const child of node.content ?? []) walk(child as typeof node);
    };
    walk(page(hub.root).contentJson as never);
    expect(blocks.map((b) => b.type).sort()).toEqual(["chart", "databaseRows", "databaseRows", "databaseRows", "metric", "metric", "metric", "metric", "upcomingEvents"]);
    const theirs = new Set(Object.values(hub.databases));
    const properties = new Set(Object.values(hub.databases).flatMap((d) => columnsOf(d).map((p) => p.id)));
    for (const block of blocks) {
      if (block.type === "upcomingEvents") {
        const sources = block.attrs.sources as { databaseId: string; propertyId: string }[];
        expect(sources).toHaveLength(3);
        for (const s of sources) expect(theirs.has(s.databaseId) && properties.has(s.propertyId)).toBe(true);
        continue;
      }
      expect(theirs.has(block.attrs.databaseId as string)).toBe(true);
      expect(owned.get(block.attrs.viewId as string)).toBe(block.attrs.databaseId);
      for (const id of [...((block.attrs.properties as string[] | undefined) ?? []), block.attrs.property, block.attrs.groupBy, block.attrs.measure]) {
        if (typeof id === "string" && id !== "count") expect(properties.has(id), `${block.type}: ${id}`).toBe(true);
      }
    }
    // Every link of the dashboard leads to a page the hub made.
    const links = JSON.stringify(page(hub.root).contentJson).match(/"pageId":"([^"]+)"/g) ?? [];
    expect(links.length).toBeGreaterThanOrEqual(5);
    for (const link of links) expect(page(link.slice(10, -1)).workspaceId).toBe(page(hub.root).workspaceId);
  });

  it("brings all its automations off to a person they take over the limit, and leaves none out", async () => {
    const aliceId = await alice.id();
    const mine = (n: number) => {
      for (let i = 0; i < n; i++)
        app.db.insert(automations).values({ id: randomUUID(), databaseId: null, name: `Mine ${i}`, trigger: { type: "manual" }, steps: [], createdBy: aliceId }).run();
    };
    const use = async () => {
      const res = await alice.post("/api/gallery/use", { id: "builtin:hub", workspaceId: await alice.personalWorkspace(), timeZone: "UTC" });
      expect(res.statusCode, res.body).toBe(200);
      const made = automationsOf(databasesUnder(res.json().pageId).map((d) => d.id));
      return { said: res.json().automations, on: made.filter((a) => a.enabled).length, made: made.length };
    };
    // Up to the limit, those without AI are on.
    mine(ROUTINE_LIMITS.perPerson - 13);
    const last = await use();
    expect(last).toMatchObject({ made: 13, said: { added: 13, paused: 13 - last.on } });
    expect(last.on).toBeGreaterThan(5);

    app.db.delete(automations).run();
    mine(ROUTINE_LIMITS.perPerson - 12);
    expect(await use()).toEqual({ made: 13, on: 0, said: { added: 13, paused: 13, left: 0 } });
  });

  it("gives every automation it brings to the person using it alone, those without AI on and those with it off", async () => {
    const hub = await useHub();
    const made = automationsOf(Object.values(hub.databases));
    expect(made).toHaveLength(13);
    for (const a of made) expect(a.access).toEqual({ edit: "owner", ask: false });
    expect(made.filter((a) => usesAi(a.steps as ButtonStep[])).map((a) => a.enabled)).toEqual([false, false]);
    expect(made.filter((a) => a.enabled)).toHaveLength(10);
  });

  it("calls them routines in every language, and says where to find them", () => {
    const routine = { en: /routine/i, de: /Routine/, fr: /routine/i, es: /rutina/i, it: /routine/i, tr: /rutin/i, ar: /روتين/ };
    const automation = { en: /automation/i, de: /automation/i, fr: /automatisation/i, es: /automatizaci/i, it: /automazion/i, tr: /otomasyon/i, ar: /أتمت/ };
    for (const locale of LOCALES) {
      for (const key of ["hub.gsRemindersText", "hub.gsSuggestionsText", "hub.gsRecurringText"] as const) {
        expect(BUILTIN_TEXT[locale][key], `${locale} ${key}`).toMatch(routine[locale]);
        expect(BUILTIN_TEXT[locale][key], `${locale} ${key}`).not.toMatch(automation[locale]);
      }
      // By the name of the entry in the sidebar.
      expect(BUILTIN_TEXT[locale]["hub.gsRemindersText"], locale).toContain(tIn(locale, "routine.nav.title"));
    }
  });

  it("gives the lists of its dashboard no tick box", async () => {
    const hub = await useHub();
    const listed = [...JSON.stringify(page(hub.root).contentJson).matchAll(/"type":"databaseRows","attrs":\{[^}]*?"databaseId":"([^"]+)"/g)].map((m) => m[1]!);
    expect(listed).toHaveLength(3);
    expect(listed).toContain(hub.payments);
    // A rows widget takes the first checkbox column of its database as the tick box of every row.
    for (const id of listed) expect(columnsOf(id).filter((p) => p.type === "checkbox")).toEqual([]);
  });

  it("fills a new row with the usual start and the person adding it", async () => {
    const hub = await useHub();
    const aliceId = await alice.id();
    const row = await addRow(alice, hub.tasks, { [titleOf(hub.tasks)]: "Écrire" });
    const status = column(hub.tasks, text("common.status"));
    const todo = status.config.options!.find((o) => o.name === text("hub.todo"))!.id;
    expect(row.values[status.id]).toBe(todo);
    expect(row.values[column(hub.tasks, text("hub.assignee")).id]).toEqual([aliceId]);
    expect(row.values[column(hub.tasks, text("hub.priority")).id]).toBe(column(hub.tasks, text("hub.priority")).config.options!.find((o) => o.name === text("hub.medium"))!.id);
    const payment = await addRow(alice, hub.payments, { [titleOf(hub.payments)]: "Loyer" });
    expect(payment.values[column(hub.payments, text("hub.responsible")).id]).toEqual([aliceId]);
    expect(payment.values[column(hub.payments, text("common.status")).id]).toBe(
      column(hub.payments, text("common.status")).config.options!.find((o) => o.name === text("hub.open"))!.id,
    );
  });

  it("tells nobody when it is used, nor for its sample rows, and reminds the person named in a row", async () => {
    const hub = await useHub();
    expect(await told(alice)).toEqual([]);
    // The sample rows name no person: the reminders for their dates, the next days, tell nobody.
    const reminders = automationsOf([hub.tasks, hub.payments, hub.appointments]).filter((a) => (a.trigger as AutomationTrigger).type === "date_reached");
    expect(reminders).toHaveLength(4);
    for (let days = 0; days <= 45; days++) await app.automations.tick(new Date(Date.now() + days * 86_400_000 + 3_600_000));
    await app.automations.idle();
    const ran = app.db.select().from(automationRuns).where(inArray(automationRuns.automationId, reminders.map((a) => a.id))).all();
    expect(ran.length).toBeGreaterThan(0);
    expect(await told(alice)).toEqual([]);

    // A row with a person: the day before its deadline, that person is told.
    const task = await addRow(alice, hub.tasks, {
      [titleOf(hub.tasks)]: "Déclarer",
      [column(hub.tasks, text("hub.deadline")).id]: { start: "2030-06-10", end: null },
    });
    await app.automations.tick(new Date("2030-06-09T08:00:00Z"));
    expect(await told(alice)).toEqual([]);
    await app.automations.tick(new Date("2030-06-09T09:05:00Z"));
    await app.automations.idle();
    expect(await told(alice)).toMatchObject([{ title: "Pour demain : Déclarer", pageId: task.id }]);

    // A finished task is not reminded of.
    const status = column(hub.tasks, text("common.status"));
    await addRow(alice, hub.tasks, {
      [titleOf(hub.tasks)]: "Classer",
      [status.id]: status.config.options!.find((o) => o.name === text("hub.done"))!.id,
      [column(hub.tasks, text("hub.deadline")).id]: { start: "2030-07-10", end: null },
    });
    await app.automations.tick(new Date("2030-07-09T09:05:00Z"));
    await app.automations.idle();
    expect((await told(alice)).map((n) => n.title)).toEqual(["Pour demain : Déclarer"]);
  });

  it("tells a person a task was given to them, but not the person who gave it to themselves", async () => {
    const hub = await useHub();
    const borisId = await boris.id();
    expect((await alice.put(`/api/pages/${hub.tasks}/shares`, { userId: borisId, role: "editor" })).statusCode).toBe(200);
    const assignee = column(hub.tasks, text("hub.assignee")).id;
    const row = await addRow(alice, hub.tasks, { [titleOf(hub.tasks)]: "Réserver" });
    expect((await alice.patch(`/api/databases/${hub.tasks}/rows/${row.id}`, { values: { [assignee]: [borisId] } })).statusCode).toBe(200);
    await app.automations.idle();
    expect(await told(boris)).toMatchObject([{ title: "Une tâche vous a été confiée : Réserver", pageId: row.id }]);
    expect(await told(alice)).toEqual([]);
    // Taking it back to themselves tells nobody.
    expect((await alice.patch(`/api/databases/${hub.tasks}/rows/${row.id}`, { values: { [assignee]: [await alice.id()] } })).statusCode).toBe(200);
    await app.automations.idle();
    expect(await told(alice)).toEqual([]);
  });

  it("stamps the day a payment is paid, and makes the next one of a repeating payment", async () => {
    const hub = await useHub();
    const col = (name: string) => column(hub.payments, name);
    const status = col(text("common.status"));
    const option = (c: typeof status, name: string) => c.config.options!.find((o) => o.name === name)!.id;
    const repeats = col(text("hub.repeats"));
    const category = col(text("hub.category"));
    const due = col(text("hub.due")).id;
    const amount = col(text("hub.amount")).id;
    const rowOf = async (id: string) => (await alice.get(`/api/databases/${hub.payments}/rows/${id}`)).json().row as { id: string; title: string; values: Record<string, unknown> };
    const paidRows = async () => (await alice.post(`/api/databases/${hub.payments}/query`, {})).json().rows as { id: string; title: string; values: Record<string, unknown> }[];

    const monthly = await addRow(alice, hub.payments, {
      [titleOf(hub.payments)]: "Abonnement test",
      [amount]: 100,
      [due]: { start: "2030-01-31", end: null },
      [repeats.id]: option(repeats, text("hub.monthly")),
      [category.id]: option(category, text("hub.utilities")),
    });
    const single = await addRow(alice, hub.payments, { [titleOf(hub.payments)]: "Ponctuel test", [due]: { start: "2030-01-15", end: null } });
    for (const row of [monthly, single]) {
      expect((await alice.patch(`/api/databases/${hub.payments}/rows/${row.id}`, { values: { [status.id]: option(status, text("hub.paid")) } })).statusCode).toBe(200);
    }
    await app.automations.idle();
    const rows = (await paidRows()).filter((r) => r.title.endsWith("test"));
    expect(rows).toHaveLength(3);
    const paidOn = col(text("hub.paidOn")).id;
    for (const id of [monthly.id, single.id]) expect(((await rowOf(id)).values[paidOn] as { start: string }).start).toBe(dayIn(new Date(), "UTC"));
    // One new row for the monthly payment only: a month later (the last day of a shorter month), open, the same amount and category.
    const next = rows.find((r) => r.id !== monthly.id && r.id !== single.id)!;
    expect(next.title).toBe("Abonnement test");
    expect(next.values).toMatchObject({
      [due]: { start: "2030-02-28" },
      [amount]: 100,
      [category.id]: option(category, text("hub.utilities")),
      [repeats.id]: option(repeats, text("hub.monthly")),
      [status.id]: option(status, text("hub.open")),
    });
    expect(next.values[paidOn] ?? null).toBeNull();
  });

  it("adds the next payment only once, whatever the repeat, when a payment is marked Paid again", async () => {
    const hub = await useHub();
    const col = (name: string) => column(hub.payments, name);
    const status = col(text("common.status"));
    const repeats = col(text("hub.repeats"));
    const added = col(text("hub.nextAdded")).id;
    const option = (c: typeof status, name: string) => c.config.options!.find((o) => o.name === name)!.id;
    const rows = async () => (await alice.post(`/api/databases/${hub.payments}/query`, {})).json().rows as { id: string; title: string; values: Record<string, unknown> }[];
    const set = async (rowId: string, state: keyof typeof BUILTIN_TEXT.en) => {
      const res = await alice.patch(`/api/databases/${hub.payments}/rows/${rowId}`, { values: { [status.id]: option(status, text(state)) } });
      expect(res.statusCode, res.body).toBe(200);
      await app.automations.idle();
    };

    for (const [repeat, dueNext] of [["hub.monthly", "2030-02-10"], ["hub.quarterly", "2030-04-10"], ["hub.yearly", "2031-01-10"]] as const) {
      const title = `Essai ${text(repeat)}`;
      const row = await addRow(alice, hub.payments, {
        [titleOf(hub.payments)]: title,
        [col(text("hub.due")).id]: { start: "2030-01-10", end: null },
        [repeats.id]: option(repeats, text(repeat)),
      });
      const made = async () => (await rows()).filter((r) => r.title === title && r.id !== row.id);

      await set(row.id, "hub.paid");
      expect(await made()).toHaveLength(1);
      // Corrected, then paid again: the row remembers that its next one is there.
      await set(row.id, "hub.open");
      await set(row.id, "hub.paid");
      const [next, ...more] = await made();
      expect(more).toEqual([]);
      expect(next!.values[col(text("hub.due")).id]).toMatchObject({ start: dueNext });
      expect((await rows()).find((r) => r.id === row.id)!.values[added]).toMatchObject({ start: dayIn(new Date(), "UTC") });
      // The new one carries the repeat on: paid in turn, it adds the one after it.
      expect(next!.values[added] ?? null).toBeNull();
      await set(next!.id, "hub.paid");
      expect(await made()).toHaveLength(2);
    }
    expect((await alice.get("/api/comments/notifications")).json().notifications).toEqual([]);
  });

  it("copies by column names, which keep working when a column or an option is renamed", async () => {
    const hub = await useHub();
    // No automation shows a column's id where its name can be written: the editor names what stays an id (an option).
    const made = automationsOf(Object.values(hub.databases));
    const columns = Object.values(hub.databases).flatMap((d) => columnsOf(d).map((p) => p.id));
    for (const a of made) {
      for (const step of a.steps as ButtonStep[]) {
        const values = step.type === "add_row" || step.type === "update_row" ? Object.values(step.values) : [];
        for (const value of values) for (const id of columns) expect(value, a.name).not.toContain(id);
      }
    }
    const rename = async (databaseId: string, propertyId: string, body: Record<string, unknown>) => {
      const res = await alice.patch(`/api/databases/${databaseId}/properties/${propertyId}`, body);
      expect(res.statusCode, res.body).toBe(200);
    };
    const col = (name: string) => column(hub.payments, name);
    const amount = col(text("hub.amount")).id;
    const category = col(text("hub.category"));
    const repeats = col(text("hub.repeats"));
    const status = col(text("common.status"));
    const utilities = category.config.options!.find((o) => o.name === text("hub.utilities"))!.id;
    const monthly = repeats.config.options!.find((o) => o.name === text("hub.monthly"))!.id;
    const open = status.config.options!.find((o) => o.name === text("hub.open"))!.id;
    const paid = status.config.options!.find((o) => o.name === text("hub.paid"))!.id;
    await rename(hub.payments, amount, { name: "Somme" });
    await rename(hub.payments, category.id, { name: "Rubrique", config: { options: category.config.options!.map((o) => ({ ...o, name: `${o.name} 2` })) } });
    await rename(hub.payments, repeats.id, { name: "Rythme", config: { options: repeats.config.options!.map((o) => ({ ...o, name: `${o.name} 2` })) } });
    await rename(hub.payments, status.id, { config: { options: status.config.options!.map((o) => ({ ...o, name: `${o.name} 2` })) } });

    const row = await addRow(alice, hub.payments, {
      [titleOf(hub.payments)]: "Renommé",
      [amount]: 12.5,
      [category.id]: utilities,
      [repeats.id]: monthly,
      [col(text("hub.due")).id]: { start: "2030-01-10", end: null },
    });
    expect((await alice.patch(`/api/databases/${hub.payments}/rows/${row.id}`, { values: { [status.id]: paid } })).statusCode).toBe(200);
    await app.automations.idle();
    const rows = (await alice.post(`/api/databases/${hub.payments}/query`, {})).json().rows as { id: string; title: string; values: Record<string, unknown> }[];
    const next = rows.find((r) => r.title === "Renommé" && r.id !== row.id)!;
    expect(next.values).toMatchObject({ [amount]: 12.5, [category.id]: utilities, [repeats.id]: monthly, [status.id]: open });

    const iCol = (name: string) => column(hub.ideas, name);
    const place = iCol(text("hub.place")).id;
    const state = iCol(text("common.status"));
    await rename(hub.ideas, place, { name: "Adresse" });
    const idea = await addRow(alice, hub.ideas, { [titleOf(hub.ideas)]: "Balade", [place]: "Au lac" });
    const planned = state.config.options!.find((o) => o.name === text("hub.planned"))!.id;
    expect((await alice.patch(`/api/databases/${hub.ideas}/rows/${idea.id}`, { values: { [state.id]: planned } })).statusCode).toBe(200);
    await app.automations.idle();
    const appointments = (await alice.post(`/api/databases/${hub.appointments}/query`, {})).json().rows as { title: string; values: Record<string, unknown> }[];
    expect(appointments.find((r) => r.title === "Balade")!.values[column(hub.appointments, text("hub.where")).id]).toBe("Au lac");
  });

  it("creates no next payment, and reports no failure, when a repeating payment has no due day", async () => {
    const hub = await useHub();
    const status = column(hub.payments, text("common.status"));
    const repeats = column(hub.payments, text("hub.repeats"));
    const option = (c: typeof status, name: string) => c.config.options!.find((o) => o.name === name)!.id;
    const before = ((await alice.post(`/api/databases/${hub.payments}/query`, {})).json().rows as unknown[]).length;
    const row = await addRow(alice, hub.payments, { [titleOf(hub.payments)]: "Sans date", [repeats.id]: option(repeats, text("hub.monthly")) });
    expect((await alice.patch(`/api/databases/${hub.payments}/rows/${row.id}`, { values: { [status.id]: option(status, text("hub.paid")) } })).statusCode).toBe(200);
    await app.automations.idle();
    const after = ((await alice.post(`/api/databases/${hub.payments}/query`, {})).json().rows as unknown[]).length;
    expect(after).toBe(before + 1);
    // A failed run would tell its author (a notice of kind system), so no notice at all means no failure.
    expect((await alice.get("/api/comments/notifications")).json().notifications).toEqual([]);
    const next = automationsOf([hub.payments]).filter((a) => a.name === text("hub.autoNextMonthly"));
    expect(next).toHaveLength(1);
    expect(next[0].enabled).toBe(true);
  });

  it("adds an idea that becomes planned to the appointments", async () => {
    const hub = await useHub();
    const status = column(hub.ideas, text("common.status"));
    const planned = status.config.options!.find((o) => o.name === text("hub.planned"))!.id;
    const idea = await addRow(alice, hub.ideas, {
      [titleOf(hub.ideas)]: "Pique-nique",
      [column(hub.ideas, text("hub.date")).id]: { start: "2030-05-04", end: null },
      [column(hub.ideas, text("hub.place")).id]: "Au parc",
    });
    expect((await alice.patch(`/api/databases/${hub.ideas}/rows/${idea.id}`, { values: { [status.id]: planned } })).statusCode).toBe(200);
    await app.automations.idle();
    const rows = (await alice.post(`/api/databases/${hub.appointments}/query`, {})).json().rows as { title: string; values: Record<string, unknown> }[];
    const made = rows.find((r) => r.title === "Pique-nique")!;
    expect(made.values[column(hub.appointments, text("hub.when")).id]).toMatchObject({ start: "2030-05-04" });
    expect(made.values[column(hub.appointments, text("hub.where")).id]).toBe("Au parc");
  });

  it("is added with every automation paused with a token", async () => {
    const ws = await alice.personalWorkspace();
    const made = await alice.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null });
    const token = new TokenClient(app, made.json().token);
    const res = await token.post("/api/gallery/use", { id: "builtin:hub", workspaceId: ws, timeZone: "UTC" });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().automations).toEqual({ added: 13, paused: 13, left: 0 });
    const file = (await boris.get("/api/gallery/builtin:hub/file")).json() as TemplateFile;
    expect(file.name).toBe(text("hub.name"));
    expect(file.automations).toHaveLength(13);
  });

  const notifies = (a: { steps: unknown }) => (a.steps as ButtonStep[]).some((s) => s.type === "notify");
  const enable = (c: Client, id: string, enabled = true) => c.post(`/api/automations/${id}/enabled`, { enabled });

  it("has its automations that notify people turned on by a member in the app, never with a token", async () => {
    const token = await tokenOf(alice);
    const res = await token.post("/api/gallery/use", { id: "builtin:hub", workspaceId: await alice.personalWorkspace(), timeZone: "UTC" });
    expect(res.statusCode, res.body).toBe(200);
    const made = automationsOf(databasesUnder(res.json().pageId).map((d) => d.id));
    const tell = made.find((a) => a.name === text("hub.autoAssigned"))!;
    const stamp = made.find((a) => a.name === text("hub.autoStamp"))!;
    expect([notifies(tell), notifies(stamp)]).toEqual([true, false]);
    const refused = await enable(token, tell.id);
    expect(refused.statusCode).toBe(403);
    expect(refused.json().error).toBe("notify_token");
    expect(automationsOf([tell.databaseId!]).find((a) => a.id === tell.id)!.enabled).toBe(false);
    // One that tells nobody may be turned on with it.
    expect((await enable(token, stamp.id)).statusCode).toBe(200);
    // Alice may, in the app; the token may pause it again, not turn it back on.
    expect((await enable(alice, tell.id)).statusCode).toBe(200);
    expect((await enable(token, tell.id, false)).statusCode).toBe(200);
    expect((await enable(token, tell.id)).statusCode).toBe(403);
    expect(automationsOf([tell.databaseId!]).find((a) => a.id === tell.id)!.enabled).toBe(false);
  });

  it("has its automations that notify people turned on by their owner only, and never by a guest", async () => {
    const { page: shared, gina } = await guestPage();
    const res = await gina.post("/api/gallery/use", { id: "builtin:hub", pageId: shared, timeZone: "UTC" });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().automations).toEqual({ added: 13, paused: 13, left: 0 });
    const made = automationsOf(databasesUnder(shared).map((d) => d.id));
    const tell = made.find((a) => a.name === text("hub.autoDayBefore"))!;
    const stamp = made.find((a) => a.name === text("hub.autoStamp"))!;
    expect([notifies(tell), notifies(stamp)]).toEqual([true, false]);
    const refused = await enable(gina, tell.id);
    expect(refused.statusCode).toBe(403);
    expect(refused.json().error).toBe("guest_forbidden");
    expect((await enable(gina, stamp.id)).statusCode).toBe(200);
    // Nor by Boris, a member who may edit the page: it runs as Gina, and only its owner turns a routine on.
    const other = await enable(boris, tell.id);
    expect(other.statusCode).toBe(409);
    expect(other.json().error).toBe("not_owner");
    expect(automationsOf([tell.databaseId!]).find((a) => a.id === tell.id)!.enabled).toBe(false);
  });

  it("lets a member who can edit the database take over a routine a guest brought, and then turn it on", async () => {
    const { page: shared, gina } = await guestPage();
    expect((await gina.post("/api/gallery/use", { id: "builtin:hub", pageId: shared, timeZone: "UTC" })).statusCode).toBe(200);
    const made = automationsOf(databasesUnder(shared).map((d) => d.id));
    expect(made).toHaveLength(13);
    for (const a of made) expect(a).toMatchObject({ enabled: false, createdBy: await gina.id(), access: { edit: "editors", ask: false } });
    const tell = made.find((a) => a.name === text("hub.autoDayBefore"))!;
    const stored = () => automationsOf([tell.databaseId!]).find((a) => a.id === tell.id)!;
    const before = stored();
    // Saved as it is shown: nothing about it is changed but who it runs as.
    const shown = (await boris.get(`/api/automations/${tell.id}`)).json().automation as Automation;
    const unchanged = { name: shown.name, trigger: shown.trigger, conditions: shown.conditions, timeZone: shown.timeZone, steps: shown.steps };
    const save = (c: Client) => c.put(`/api/automations/${tell.id}`, unchanged);

    // A viewer of the database can neither take it over nor turn it on.
    expect((await boris.put(`/api/pages/${shared}/shares`, { userId: await alice.id(), role: "viewer" })).statusCode).toBe(200);
    expect((await save(alice)).statusCode).toBe(404);
    expect((await enable(alice, tell.id)).statusCode).toBe(404);
    // Nor can the guest, who may not set up a routine that tells people.
    expect(code(await save(gina))).toEqual([403, "guest_forbidden"]);
    expect(code(await enable(gina, tell.id))).toEqual([403, "guest_forbidden"]);
    // Nor an API token of a member who may edit the database.
    const space = app.db.select({ id: pages.workspaceId }).from(pages).where(eq(pages.id, shared)).get()!.id;
    const created = await boris.post("/api/tokens", { name: "Script", workspaceIds: [space], readOnly: false, expiresInDays: null });
    const token = new TokenClient(app, created.json().token);
    expect(code(await save(token))).toEqual([403, "notify_token"]);
    expect(code(await enable(token, tell.id))).toEqual([403, "notify_token"]);
    // Turning it on without saving it first is not a takeover.
    expect(code(await enable(boris, tell.id))).toEqual([409, "not_owner"]);
    expect(stored()).toEqual(before);

    const taken = await save(boris);
    expect(taken.statusCode, taken.body).toBe(200);
    expect(taken.json().automation).toMatchObject({ enabled: false, createdBy: await boris.id(), access: { edit: "owner", ask: false } });
    expect(stored()).toMatchObject({ createdBy: await boris.id(), access: { edit: "owner", ask: false }, steps: before.steps });
    const on = await enable(boris, tell.id);
    expect(on.statusCode, on.body).toBe(200);
    expect(stored()).toMatchObject({ enabled: true, createdBy: await boris.id() });
  });

  it("ships two automations that ask the AI, switched off: a summary of the tasks due soon, and events nearby", () => {
    for (const locale of LOCALES) {
      const file = builtinTemplate("hub", locale);
      expect(templateFileSchema.safeParse(file).success, locale).toBe(true);
      const L = BUILTIN_TEXT[locale];
      const ai = (file.automations ?? []).filter((a) => usesAi(a.steps));
      expect(ai.map((a) => [a.name, a.enabled, a.trigger.type])).toEqual([
        [L["hub.autoAiSummary"], false, "schedule"],
        [L["hub.autoAiEvents"], false, "schedule"],
      ]);
      const [summary, events] = ai.map((a) => a.steps[0] as AiStep);
      expect(summary!.sources).toMatchObject({ row: false, web: false, workspace: false });
      expect(file.views.find((v) => v.id === summary!.sources.viewId)!.name).toBe(L["hub.dueSoon"]);
      expect(summary!.output).toEqual({ kind: "text" });
      expect(events!.sources).toMatchObject({ row: false, web: true, workspace: false, viewId: null });
      const output = events!.output as Extract<AiStep["output"], { kind: "rows" }>;
      expect(output).toMatchObject({ kind: "rows", max: 5 });
      // A suggestion is new and marked as suggested: the model is not asked for either.
      const given = Object.entries(output.values).map(([columnId, optionId]) => {
        const column = file.properties.find((p) => p.id === columnId && p.databaseId === output.databaseId)!;
        return [column.name, column.config.options!.find((o) => o.id === optionId)!.name];
      });
      expect(given).toEqual([
        [L["common.status"], L["hub.new"]],
        [L["hub.source"], L["hub.suggested"]],
      ]);
      // The area is left to whoever turns it on, and "Getting started" says so in the same words.
      const area = /\[[^\]]+\]/.exec(events!.instructions)![0];
      expect(L["hub.gsSuggestionsText"]).toContain(area);
    }
  });

  it("has its AI automations turned on by a member in the app, once an administrator allows AI in automations", async () => {
    const hub = await useHub();
    const ai = automationsOf(Object.values(hub.databases)).filter((a) => usesAi(a.steps as ButtonStep[]));
    expect(ai.map((a) => [a.name, a.enabled]).sort()).toEqual(aiNames().map((name) => [name, false]).sort());
    for (const a of ai) expect(code(await enable(alice, a.id))).toEqual([400, "ai_off"]);
    await allowAi();
    const token = await tokenOf(alice);
    for (const a of ai) expect(code(await enable(token, a.id))).toEqual([403, "notify_token"]);
    for (const a of ai) expect((await enable(alice, a.id)).statusCode).toBe(200);
    expect(automationsOf(Object.values(hub.databases)).filter((a) => usesAi(a.steps as ButtonStep[])).map((a) => a.enabled)).toEqual([true, true]);

    // In a template file they keep what they read and write, inside the file; imported, they are paused again.
    const file = (await alice.get(`/api/gallery/${hub.root}/file`)).json() as TemplateFile;
    expect(parseTemplateFile(JSON.stringify(file))).not.toBeNull();
    const carried = file.automations!.filter((a) => usesAi(a.steps));
    expect(carried.map((a) => [a.name, a.enabled]).sort()).toEqual(aiNames().map((name) => [name, true]).sort());
    const imported = await upload(alice, "/api/gallery/import", file, { workspaceId: await alice.personalWorkspace(), timeZone: "UTC" });
    expect(imported.statusCode, imported.body).toBe(200);
    const again = automationsOf(databasesUnder(imported.json().page.id).map((d) => d.id)).filter((a) => usesAi(a.steps as ButtonStep[]));
    expect(again.map((a) => a.enabled)).toEqual([false, false]);
  });

  it("adds an AI step paused, even from a ready-made template used in the app, and never turns it on with a token", async () => {
    await allowAi();
    builtins.extra = (file) => [
      {
        id: randomUUID(),
        databaseId: file.pages.find((p) => p.kind === "database")!.id,
        name: "Demander",
        enabled: true,
        trigger: { type: "row_added" },
        steps: [{ type: "ai", instructions: "Sum up.", sources: { row: true, rowUrl: null, viewId: null, workspace: false, web: false, domains: [] }, depth: "quick", output: { kind: "text" } }],
        conditions: [],
        timeZone: null,
      },
    ];
    const res = await alice.post("/api/gallery/use", { id: "builtin:project", workspaceId: await alice.personalWorkspace() });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().automations).toEqual({ added: 1, paused: 1, left: 0 });
    const [made] = automationsOf(databasesUnder(res.json().pageId).map((d) => d.id));
    expect(made!.enabled).toBe(false);
    expect(code(await enable(await tokenOf(alice), made!.id))).toEqual([403, "ai_token"]);
    expect((await enable(alice, made!.id)).statusCode).toBe(200);
  });

  it("runs both AI automations: the summary reaches whoever turned it on, and what is found becomes new ideas", async () => {
    // Rows from the web are only added when a page of it was read.
    const site = http.createServer((_req, res) => void res.writeHead(200, { "content-type": "text/plain" }).end("Marché de nuit, le 4 mai 2030."));
    await new Promise<void>((resolve) => site.listen(0, "127.0.0.1", resolve));
    onTestFinished(() => void site.close());
    const origin = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
    await app.close();
    await start({ testPrivateOrigins: [origin] });
    await allowAi();
    expect((await boris.put("/api/admin/settings", { aiWeb: true })).statusCode).toBe(200);
    const found = "Marché de nuit";
    const asked: string[] = [];
    app.aiRuns.provide({
      info: () => ({ available: true, provider: "anthropic", model: "test-model", service: "anthropic", guests: false, efforts: ["default"], search: true, searchHost: null }),
      budget: () => ({ limit: 0, used: 0 }),
      async complete(req) {
        if (req.system.startsWith("You choose what to search")) return { text: '{"queries":["concerts"]}', ended: "ok" };
        const said = req.messages.map((m) => m.content).join("\n");
        asked.push(said);
        if (!said.includes(text("hub.aiEvents").slice(0, 40))) return { text: "Une tâche est en retard.", ended: "ok" };
        // A model that says an idea is planned is not heard: the status is the automation's own.
        const rows = [{ [text("common.name")]: found, [text("hub.date")]: "2030-05-04", [text("common.status")]: text("hub.planned") }];
        return { text: JSON.stringify({ rows }), ended: "ok" };
      },
      retrieve: async () => ({ sources: [], passages: [] }),
      search: async () => ({ results: [{ url: `${origin}/agenda`, title: "Agenda", snippet: "" }] }),
    });
    const hub = await useHub();
    const ai = automationsOf(Object.values(hub.databases)).filter((a) => usesAi(a.steps as ButtonStep[]));
    for (const a of ai) {
      expect((await enable(alice, a.id)).statusCode).toBe(200);
      expect((await alice.post(`/api/automations/${a.id}/run`)).statusCode).toBe(200);
      for (let i = 0; i < 4; i++) {
        await app.automations.idle();
        await app.aiRuns.idle();
      }
    }
    const lines = app.db.select().from(automationRuns).where(inArray(automationRuns.automationId, ai.map((a) => a.id))).all();
    expect(lines.map((l) => l.status)).toEqual(["ok", "ok"]);

    // The summary was given the tasks due soon and today's date, not the done ones or those further out.
    const summed = asked.find((said) => said.includes(text("hub.task1")))!;
    expect(summed).toContain(dayIn(new Date(), "UTC"));
    expect(summed).toContain(text("hub.task5"));
    expect(summed).not.toContain(text("hub.task3"));
    expect(summed).not.toContain(text("hub.task4"));

    const notices = (await alice.get("/api/comments/notifications")).json().notifications as { title: string; excerpt: string }[];
    expect(notices.map((n) => n.title).sort()).toEqual([text("hub.noticeAiSummary"), text("hub.noticeAiEvents").replace("{{ai.count}}", "1")].sort());
    expect(notices.find((n) => n.title === text("hub.noticeAiSummary"))!.excerpt).toBe("Une tâche est en retard.");
    expect(notices.find((n) => n.title !== text("hub.noticeAiSummary"))!.excerpt).toContain(found);

    const ideas = (await alice.post(`/api/databases/${hub.ideas}/query`, {})).json().rows as { title: string; values: Record<string, unknown> }[];
    const idea = ideas.find((r) => r.title === found)!;
    const option = (columnName: string, name: string) => column(hub.ideas, columnName).config.options!.find((o) => o.name === name)!.id;
    expect(idea.values[column(hub.ideas, text("common.status")).id]).toBe(option(text("common.status"), text("hub.new")));
    expect(idea.values[column(hub.ideas, text("hub.source")).id]).toBe(option(text("hub.source"), text("hub.suggested")));
    expect(idea.values[column(hub.ideas, text("hub.date")).id]).toMatchObject({ start: "2030-05-04" });
  });

  it("keeps making the next payment once the Due column is renamed", async () => {
    const hub = await useHub();
    const due = column(hub.payments, text("hub.due"));
    const nextMonthly = () => automationsOf([hub.payments]).find((a) => a.name === text("hub.autoNextMonthly"))!;
    const before = nextMonthly();
    const renamed = await alice.patch(`/api/databases/${hub.payments}/properties/${due.id}`, { name: "Date limite" });
    expect(renamed.statusCode, renamed.body).toBe(200);
    // The formula of its steps names the new name; who it runs as and when it was changed stay as they were.
    const after = nextMonthly();
    expect(JSON.stringify(after.steps)).toContain('prop(\\"Date limite\\")');
    expect(JSON.stringify(after.steps)).not.toContain(text("hub.due"));
    expect([after.createdBy, after.updatedAt]).toEqual([before.createdBy, before.updatedAt]);

    const status = column(hub.payments, text("common.status"));
    const repeats = column(hub.payments, text("hub.repeats"));
    const option = (c: typeof status, name: string) => c.config.options!.find((o) => o.name === name)!.id;
    const row = await addRow(alice, hub.payments, {
      [titleOf(hub.payments)]: "Loyer test",
      [due.id]: { start: "2030-03-31", end: null },
      [repeats.id]: option(repeats, text("hub.monthly")),
    });
    expect((await alice.patch(`/api/databases/${hub.payments}/rows/${row.id}`, { values: { [status.id]: option(status, text("hub.paid")) } })).statusCode).toBe(200);
    await app.automations.idle();
    const rows = ((await alice.post(`/api/databases/${hub.payments}/query`, {})).json().rows as { id: string; title: string; values: Record<string, unknown> }[]).filter(
      (r) => r.title === "Loyer test",
    );
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.id !== row.id)!.values[due.id]).toMatchObject({ start: "2030-04-30" });
    // No failure was reported.
    expect((await alice.get("/api/comments/notifications")).json().notifications).toEqual([]);
  });

  it("writes the automations it adds in the activity log, as the person using it or copying it", async () => {
    const logged = () => app.db.select().from(auditEvents).where(eq(auditEvents.action, "automation.created")).all();
    const hub = await useHub();
    const aliceId = await alice.id();
    const made = automationsOf(Object.values(hub.databases));
    const used = logged();
    expect(used.map((l) => l.targetId).sort()).toEqual(made.map((a) => a.id).sort());
    for (const line of used) {
      const a = made.find((x) => x.id === line.targetId)!;
      expect(line).toMatchObject({ actorId: aliceId, targetType: "automation", targetLabel: a.name, details: { database: a.databaseId, via: "template" } });
    }
    // A copy of the page: written as such.
    const copy = (await alice.post(`/api/pages/${hub.root}/duplicate`)).json().page.id as string;
    const copied = logged().filter((l) => !used.some((u) => u.id === l.id));
    expect(copied.map((l) => l.targetId).sort()).toEqual(automationsOf(databasesUnder(copy).map((d) => d.id)).map((a) => a.id).sort());
    for (const line of copied) expect(line).toMatchObject({ actorId: aliceId, details: { via: "copy" } });
    // With a token, the line names it.
    const token = await tokenOf(alice);
    expect((await token.post("/api/gallery/use", { id: "builtin:hub", workspaceId: await alice.personalWorkspace() })).statusCode).toBe(200);
    const scripted = logged().filter((l) => !used.some((u) => u.id === l.id) && !copied.some((c) => c.id === l.id));
    expect(scripted).toHaveLength(13);
    for (const line of scripted) expect(line).toMatchObject({ actorId: aliceId, details: { via: "template", token: "Script" } });
  });
});

describe("button columns in templates and copies", () => {
  /** A template page of Boris's with a database whose button column stamps the row and tells whoever clicks it. */
  async function buttonTemplate() {
    const ws = await boris.personalWorkspace();
    const root = await boris.createPage(ws, "Modèle à bouton");
    expect((await boris.patch(`/api/pages/${root}`, { template: true })).statusCode).toBe(200);
    const d = (await boris.post("/api/databases", { workspaceId: ws, parentId: root, title: "Demandes" })).json().database;
    const note = (await boris.post(`/api/databases/${d.id}/properties`, { name: "Note", type: "text" })).json().property.id as string;
    const button = await boris.post(`/api/databases/${d.id}/properties`, {
      name: "Signaler",
      type: "button",
      config: { button: { label: "Signaler", steps: [{ type: "update_row", values: { [note]: "vu" } }, { type: "notify", to: [{ kind: "runner" }], title: "Signalé" }] } },
    });
    expect(button.statusCode, button.body).toBe(200);
    return { ws, root };
  }
  /** The step types of the button column of the database under a page. */
  const buttonSteps = (pageId: string) => {
    const [database] = databasesUnder(pageId);
    const prop = app.db.select().from(databaseProperties).where(eq(databaseProperties.databaseId, database!.id)).all().find((p) => p.type === "button")!;
    return (prop.config as PropertyConfig).button!.steps.map((s) => s.type);
  };

  it("come without their notify steps when copied with a token, and with them for a member in the app", async () => {
    const { ws, root } = await buttonTemplate();
    const token = await tokenOf(boris);
    const inApp = await boris.post("/api/gallery/use", { id: root, workspaceId: ws });
    expect(inApp.statusCode, inApp.body).toBe(200);
    expect(buttonSteps(inApp.json().pageId)).toEqual(["update_row", "notify"]);
    const byToken = await token.post("/api/gallery/use", { id: root, workspaceId: ws });
    expect(byToken.statusCode, byToken.body).toBe(200);
    expect(buttonSteps(byToken.json().pageId)).toEqual(["update_row"]);
    const blank = await boris.createPage(ws, "");
    expect((await token.post(`/api/pages/${blank}/apply-template`, { templateId: root })).statusCode).toBe(200);
    expect(buttonSteps(blank)).toEqual(["update_row"]);
    // The template itself keeps them.
    expect(buttonSteps(root)).toEqual(["update_row", "notify"]);
  });

  it("come without their notify steps from a template of the server used with a token or by a guest", async () => {
    const { ws, root } = await buttonTemplate();
    const published = await boris.post("/api/admin/gallery/publish", { pageId: root });
    expect(published.statusCode, published.body).toBe(200);
    const id = published.json().template.id as string;
    const inApp = await boris.post("/api/gallery/use", { id, workspaceId: ws });
    expect(buttonSteps(inApp.json().pageId)).toEqual(["update_row", "notify"]);
    const byToken = await (await tokenOf(boris)).post("/api/gallery/use", { id, workspaceId: ws });
    expect(byToken.statusCode, byToken.body).toBe(200);
    expect(buttonSteps(byToken.json().pageId)).toEqual(["update_row"]);
    const { page, gina } = await guestPage();
    const byGuest = await gina.post("/api/gallery/use", { id, pageId: page });
    expect(byGuest.statusCode, byGuest.body).toBe(200);
    expect(buttonSteps(page)).toEqual(["update_row"]);
  });
});

describe("runs of a personal routine in the activity list", () => {
  it("carry its name for its owner, lead to no page, and are nobody else's to see", async () => {
    const owner = await alice.id();
    const originId = randomUUID();
    app.db
      .insert(automations)
      .values({ id: originId, databaseId: null, name: "Weekly summary", trigger: { type: "manual" }, steps: [{ type: "notify", to: [{ kind: "runner" }], title: "Done" }], createdBy: owner })
      .run();
    const run = randomUUID();
    app.db.insert(aiRuns).values({ id: run, userId: owner, origin: "automation", originId, recipe: "task", input: {}, status: "done" }).run();

    const listed = async (c: Client) => (await c.get("/api/ai/runs")).json().runs as { id: string; title: string | null; pageId: string | null }[];
    expect(await listed(alice)).toMatchObject([{ id: run, title: "Weekly summary", pageId: null }]);
    // Not even an administrator.
    expect(await listed(boris)).toEqual([]);
  });
});

describe("large template files", () => {
  const file = (...contents: unknown[]) => {
    const ids = contents.map(() => randomUUID());
    return {
      format: "whispmind-template",
      version: 1,
      name: "Large",
      root: ids[0]!,
      pages: contents.map((content, i) => ({ id: ids[i]!, parentId: i ? ids[0]! : null, kind: "page", title: `Page ${i}`, content: { type: "doc", content } })),
    };
  };

  it("are refused when they hold more than the server takes at once, with the number and what to do", async () => {
    const ws = await boris.personalWorkspace();
    const before = app.db.select().from(pages).all().length;
    const half = `[${'{"type":"a"},'.repeat(TEMPLATE_MAX_PARTS / 2)}{"type":"a"}]`;
    const texts = {
      "over all pages together": JSON.stringify(file("HALF", "HALF")).replaceAll('"HALF"', () => half),
      "in a list of a block": JSON.stringify(file([{ type: "drawing", attrs: { strokes: "ALL" } }])).replace('"ALL"', () => `[${"{},".repeat(TEMPLATE_MAX_PARTS)}{}]`),
      "one in the other": JSON.stringify(file("DEEP")).replace('"DEEP"', () => "[".repeat(TEMPLATE_MAX_PARTS * 5) + "]".repeat(TEMPLATE_MAX_PARTS * 5)),
    };
    for (const [what, text] of Object.entries(texts))
      for (const url of ["/api/gallery/import", "/api/admin/gallery/import"]) {
        const res = await upload(boris, url, text, { workspaceId: ws });
        expect(res.statusCode, `${what} ${url}`).toBe(413);
        expect(res.json()).toMatchObject({
          error: "template_too_many_blocks",
          message: tIn("fr", "gallery.tooManyBlocks", { max: TEMPLATE_MAX_PARTS }),
          details: { maxBlocks: TEMPLATE_MAX_PARTS },
        });
      }
    expect(app.db.select().from(pages).all()).toHaveLength(before);
    expect(app.db.select().from(serverTemplates).all()).toHaveLength(0);
    for (const locale of LOCALES) expect(tIn(locale, "gallery.tooManyBlocks", { max: 120_000 })).toMatch(/120\D?000/);
  }, 60_000);

  it("come in when they are exported from a page as long as an import makes it", async () => {
    const { ws, root, sub } = await makeTemplate(boris);
    const link = { type: "link", attrs: { href: "https://example.org/", target: "_blank", rel: "noopener noreferrer nofollow", class: null } };
    const long: ProseMirrorNode[] = Array.from({ length: 33_333 }, (_, i) => ({
      type: "paragraph",
      content: i % 1_500 ? [{ type: "text", text: `${i} ` }, { type: "text", text: "a", marks: [{ type: "bold" }, link] }] : [{ type: "pageLink", attrs: { pageId: sub, title: "Notes" } }],
    }));
    app.db.update(pages).set({ contentJson: { type: "doc", content: long } }).where(eq(pages.id, root)).run();
    const exported = (await boris.get(`/api/gallery/${root}/file`)).json() as TemplateFile;
    const same = (id: string) => {
      const notes = children(id).find((p) => p.title === "Notes")!.id;
      const expected = JSON.stringify({ type: "doc", content: long }).replaceAll(sub, notes);
      // Compared as texts: a difference in so many blocks would take minutes to describe.
      expect(JSON.stringify(page(id).contentJson) === expected).toBe(true);
    };
    const imported = await upload(boris, "/api/gallery/import", exported, { workspaceId: ws });
    expect(imported.statusCode).toBe(200);
    same(imported.json().page.id);
    // Used in an empty page, it is written in the page's document.
    const { template } = (await upload(boris, "/api/admin/gallery/import", exported)).json();
    const empty = await boris.createPage(ws, "Empty");
    expect((await boris.post("/api/gallery/use", { id: template.id, pageId: empty })).statusCode).toBe(200);
    same(empty);
  }, 120_000);
});
