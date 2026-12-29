import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { applyView, initialDatabaseView, NOTION_DETAILS_MAX, type DatabaseData, type DatabaseProperty, type NotionImportReport } from "@whispmind/shared";
import { createImportNoteRecorder } from "../src/notion/importer.js";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { eq } from "drizzle-orm";
import { attachments, auditEvents, databaseProperties, notionLinks, notionPropertyLinks, notionViewLinks, outsidePages, pages } from "../src/db/schema.js";
import { buildApp } from "../src/app.js";
import { openDb } from "../src/db/index.js";
import { editContent, setProsemirrorJSON, type ProseMirrorNode } from "../src/collab.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { fakeNotion } from "./notion-fake.js";

let app: FastifyInstance;
let boris: Client;
let notion: ReturnType<typeof fakeNotion>;
let ws = "";

beforeEach(async () => {
  notion = fakeNotion();
  const base = await notion.start();
  app = await makeApp(undefined, { NOTION_API_URL: base, NOTION_REQUEST_INTERVAL: "0" });
  boris = await setupAdmin(app);
  ws = await boris.personalWorkspace();
});
afterEach(async () => {
  await app.close();
  app.db.$client.close();
  await notion.stop();
});

async function runImport(body: Record<string, unknown> = { token: "secret_good_token" }, expected = "done", who = boris) {
  const res = await who.post("/api/import/notion", { workspaceId: ws, ...body });
  expect(res.statusCode, res.body).toBe(200);
  return waitImport(expected, who);
}

async function waitImport(expected = "done", who = boris) {
  for (let i = 0; i < 200; i++) {
    const status = (await who.get(`/api/import/notion?workspaceId=${ws}`)).json();
    if (status.job.status !== "running") {
      if (expected === "done") expect(status.job.error).toBeNull();
      expect(status.job.status).toBe(expected);
      return status;
    }
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error("import never finished");
}

type TreePage = { id: string; title: string; parentId: string | null; kind: string };
const tree = async (): Promise<TreePage[]> => (await boris.get(`/api/workspaces/${ws}/pages`)).json().pages;
const content = (id: string) => app.db.select({ c: pages.contentJson }).from(pages).where(eq(pages.id, id)).get()!.c as ProseMirrorNode;
const types = (n: ProseMirrorNode): string[] => [n.type, ...(n.content ?? []).flatMap(types)];
const getDb = async (id: string): Promise<DatabaseData> => (await boris.get(`/api/databases/${id}`)).json().database;
const prop = (d: DatabaseData, name: string) => d.properties.find((p) => p.name === name) as DatabaseProperty;

describe("Notion import", () => {
  it("deduplicates repeated identity events and bounds details independently of full totals", () => {
    const report: NotionImportReport = { pages: 0, databases: 0, rows: 0, files: 0, updated: 0, unchanged: 0, notes: {}, details: {}, formulas: [] };
    const note = createImportNoteRecorder(report);
    const detail = { where: "Host", item: "view", info: "unsupported_filter_expression" };
    for (let i = 0; i <= NOTION_DETAILS_MAX; i++) {
      const identity = ["view", "linked_view", "container", i];
      note("degraded", detail, identity);
      note("degraded", { ...detail, item: "renamed label" }, identity);
    }
    expect(report.notes.degraded).toBe(NOTION_DETAILS_MAX + 1);
    expect(report.details.degraded).toHaveLength(NOTION_DETAILS_MAX);
    const unresolved = { where: "Host", item: "view", info: "incomplete_view_identity" };
    note("unresolved", unresolved, ["view", "container", "unresolved", 0]);
    note("unresolved", unresolved, ["view", "container", "unresolved", 1]);
    note("unresolved", unresolved, ["view", "container", "unresolved", 1]);
    expect(report.notes.unresolved).toBe(2);
    expect(report.details.unresolved).toHaveLength(2);
    expect(JSON.stringify(report)).not.toContain("container");
  });

  it("counts distinct ordinary and linked view outcomes even when reasons and host labels match", async () => {
    notion.enableViews();
    notion.enableReportCollisions();
    const { job: { report } } = await runImport();
    const all = await tree();
    const source = all.find(p => p.title === "Synthetic view source")!;
    const home = all.find(p => p.title === "Home")!;
    const ordinary = (await getDb(source.id)).views.filter(v => v.importState === "degraded");
    const linked = (await boris.get(`/api/pages/${home.id}/linked-database-views`)).json().blocks;
    expect(ordinary).toHaveLength(2);
    expect(linked).toHaveLength(2);
    expect(linked.flatMap((b: { views: { importState: string }[] }) => b.views).filter((v: { importState: string }) => v.importState === "degraded")).toHaveLength(4);
    expect.soft(report.notes.degraded).toBe(6);
    const details = report.details.degraded.filter((d: { info: string }) => d.info === "unsupported_filter_expression");
    expect.soft(details).toHaveLength(6);
    expect.soft(new Set(details.map((d: { item: string; url: string }) => JSON.stringify([d.item, d.url]))).size).toBe(6);
    const unresolved = report.details.unresolved.filter((d: { info: string }) => d.info === "incomplete_view_identity");
    expect.soft(unresolved).toHaveLength(2);
    expect.soft(new Set(unresolved.map((d: { item: string }) => d.item)).size).toBe(2);
    expect(JSON.stringify(report)).not.toContain("30000000-0000-4000-8000-000000000099");
    expect(JSON.stringify(report)).not.toContain("Unresolved source one");
    expect(JSON.stringify(report)).not.toContain("Unresolved source two");
  });

  it("counts same-title row conflicts separately", async () => {
    notion.duplicateRowTitles();
    notion.editRef(1, undefined);
    notion.editRef(2, undefined);
    const { job: { report } } = await runImport();
    const conflicts = report.details.conflict.filter((d: { where: string; item: string; info: string }) =>
      d.where === "Buy paint" && d.item === "cells: Ref" && d.info === "incomplete_source");
    expect.soft(conflicts).toHaveLength(2);
    expect.soft(new Set(conflicts.map((d: { url?: string }) => d.url)).size).toBe(2);
  });
  it.each(["unavailable", "incomplete"] as const)("retries %s linked placement without completing or replacing Yjs", async mode => {
    notion.enableViews();
    notion.linkedAvailability(mode);
    const first = await runImport();
    const before = await tree();
    const home = before.find(p => p.title === "Home")!;
    const notes = before.find(p => p.title === "Notes")!;
    const source = before.find(p => p.title === "Synthetic view source")!;
    const provenance = () => app.db.select().from(notionLinks).where(eq(notionLinks.pageId, home.id)).get()!.provenance!.content!;
    expect(first.job.report.notes.unresolved).toBeGreaterThan(0);
    expect(provenance().status).toBe("pending");
    expect(content(home.id)).toBeNull();
    const otherBefore = app.db.select().from(pages).where(eq(pages.id, notes.id)).get()!.contentState;
    const idsBefore = before.map(p => p.id).sort();
    const fileIds = app.db.select().from(attachments).all().map(a => a.id);
    notion.linkedAvailability("available");
    await runImport({});
    expect(provenance().status).toBe("complete");
    expect(JSON.stringify(content(home.id))).toContain("Welcome");
    const result = () => boris.get("/api/pages/" + home.id + "/linked-database-views");
    const links = (await result()).json().blocks;
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({ databaseId: source.id });
    expect(links[0].views).toHaveLength(3);
    const finished = app.db.select().from(pages).where(eq(pages.id, home.id)).get()!.contentState;
    await runImport({});
    await runImport({ refresh: true });
    expect((await result()).json().blocks).toEqual(links);
    expect((await tree()).map(p => p.id).sort()).toEqual(idsBefore);
    expect(app.db.select().from(pages).where(eq(pages.id, home.id)).get()!.contentState).toEqual(finished);
    expect(app.db.select().from(pages).where(eq(pages.id, notes.id)).get()!.contentState).toEqual(otherBefore);
    expect(app.db.select().from(attachments).all().map(a => a.id)).toEqual(expect.arrayContaining(fileIds));
    expect(app.db.select().from(attachments).all()).toHaveLength(3);
  });

  it("does not certify placement when the source moves after discovery, and never replaces an intervening local document", async () => {
    notion.enableViews(false, true);
    const gate = notion.pauseContentFile();
    let source!: TreePage;
    let home!: TreePage;
    try {
      expect((await boris.post("/api/import/notion", { workspaceId: ws, token: "secret_good_token" })).statusCode).toBe(200);
      await gate.entered;
      const all = await tree();
      source = all.find(p => p.title === "Synthetic view source")!;
      home = all.find(p => p.title === "Home")!;
      expect(source.parentId).toBeNull();
      app.db.update(pages).set({ parentId: all.find(p => p.title === "Notes")!.id }).where(eq(pages.id, source.id)).run();
    } finally { gate.release(); }
    const result = await waitImport();
    expect(result.job.report.notes.conflict).toBeGreaterThan(0);
    const provenance = () => app.db.select().from(notionLinks).where(eq(notionLinks.pageId, home.id)).get()!.provenance!.content!;
    expect(provenance().status).toBe("pending");
    expect(content(home.id)).toBeNull();
    app.db.update(pages).set({ parentId: source.parentId }).where(eq(pages.id, source.id)).run();
    await editContent(app.collab, app.db, home.id, doc => setProsemirrorJSON(doc, { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Synthetic local document" }] }] }), null);
    const local = app.db.select().from(pages).where(eq(pages.id, home.id)).get()!.contentState;
    const ids = (await tree()).map(p => p.id).sort();
    await runImport({});
    await runImport({ refresh: true });
    expect(provenance().status).toBe("pending");
    expect(app.db.select().from(pages).where(eq(pages.id, home.id)).get()!.contentState).toEqual(local);
    expect(JSON.stringify(content(home.id))).toContain("Synthetic local document");
    expect((await boris.get("/api/pages/" + home.id + "/linked-database-views")).json().blocks).toEqual([]);
    expect((await tree()).map(p => p.id).sort()).toEqual(ids);
  });

  it("reports a definitively multi-source physical container as an omission, not a pending replacement", async () => {
    notion.enableViews();
    notion.linkedAvailability("mixed");
    const first = await runImport();
    const home = (await tree()).find(p => p.title === "Home")!;
    expect(first.job.report.details.omitted).toEqual(expect.arrayContaining([expect.objectContaining({ item: "linked view", info: "unsupported_multi_source_container" })]));
    expect(app.db.select().from(notionLinks).where(eq(notionLinks.pageId, home.id)).get()!.provenance!.content!.status).toBe("complete");
    expect(JSON.stringify(content(home.id))).toContain("Welcome");
    expect((await boris.get("/api/pages/" + home.id + "/linked-database-views")).json().blocks).toEqual([]);
  });

  it("marks initially faithful ordinary and linked views locally modified, without overriding an explicit selection", async () => {
    notion.enableViews();
    await runImport();
    const all = await tree();
    const source = all.find(p => p.title === "Synthetic view source")!;
    const home = all.find(p => p.title === "Home")!;
    const ordinary = (await getDb(source.id)).views;
    const good = ordinary.find(v => v.name === "Scored tasks")!;
    const linkedUrl = "/api/pages/" + home.id + "/linked-database-views";
    const block = (await boris.get(linkedUrl)).json().blocks[0];
    const schedule = block.views.find((v: { name: string }) => v.name === "Schedule");
    expect(good.importState).toBe("converted");
    expect(schedule.importState).toBe("converted");
    expect(initialDatabaseView(ordinary, null)?.id).toBe(good.id);
    expect((await boris.patch("/api/databases/" + source.id + "/views/" + good.id, { configPatch: { filters: [] } })).statusCode).toBe(200);
    expect((await boris.patch(linkedUrl + "/tabs", { databaseId: source.id, linkId: block.linkId, viewId: schedule.id, name: "Local schedule" })).statusCode).toBe(200);
    const modified = (await getDb(source.id)).views;
    const linked = (await boris.get(linkedUrl)).json().blocks[0].views;
    expect.soft(modified.find(v => v.id === good.id)?.importState).toBe("locally_modified");
    expect.soft(linked.find((v: { id: string }) => v.id === schedule.id).importState).toBe("locally_modified");
    expect.soft(initialDatabaseView(modified, null)?.id).not.toBe(good.id);
    expect(initialDatabaseView(modified, good.id)?.id).toBe(good.id);
    const before = app.db.select().from(notionViewLinks).all();
    notion.editViews();
    await runImport({});
    await runImport({ refresh: true });
    expect((await getDb(source.id)).views.find(v => v.id === good.id)).toEqual(modified.find(v => v.id === good.id));
    expect((await boris.get(linkedUrl)).json().blocks[0].views.find((v: { id: string }) => v.id === schedule.id))
      .toEqual(linked.find((v: { id: string }) => v.id === schedule.id));
    const after = app.db.select().from(notionViewLinks).all();
    for (const id of [good.id, schedule.id]) expect(after.find(v => v.viewId === id)).toEqual(before.find(v => v.viewId === id));
    // An editor clears the warning: on the ordinary view alone, on the linked one with other settings.
    const viewPath = "/api/databases/" + source.id + "/views/" + good.id;
    const linkedView = async () => (await boris.get(linkedUrl)).json().blocks[0].views.find((v: { id: string }) => v.id === schedule.id);
    expect((await boris.patch(viewPath, { markImportReviewed: true })).statusCode).toBe(200);
    expect((await boris.patch(linkedUrl + "/tabs", { databaseId: source.id, linkId: block.linkId, viewId: schedule.id, name: "Reviewed schedule", markImportReviewed: true })).statusCode).toBe(200);
    const reviewed = (await getDb(source.id)).views;
    expect(reviewed.find(v => v.id === good.id)?.importState).toBe("converted");
    expect(await linkedView()).toMatchObject({ name: "Reviewed schedule", importState: "converted" });
    // What a refresh import compares the view with is untouched: only the confirmation was added.
    const confirmed = app.db.select().from(notionViewLinks).all();
    for (const id of [good.id, schedule.id]) {
      const was = before.find(v => v.viewId === id)!;
      expect(confirmed.find(v => v.viewId === id)).toEqual({ ...was, provenance: { ...was.provenance, reviewed: true } });
    }
    // Later edits do not bring the warning back, and a refresh import still refuses to overwrite the edited views.
    const reviewedGood = reviewed.find(v => v.id === good.id)!;
    expect(reviewedGood.config.sorts).toHaveLength(1);
    expect((await boris.patch(viewPath, { configPatch: { sorts: [] } })).statusCode).toBe(200);
    expect((await boris.patch(linkedUrl + "/tabs", { databaseId: source.id, linkId: block.linkId, viewId: schedule.id, name: "Edited schedule" })).statusCode).toBe(200);
    const edited = (await getDb(source.id)).views.find(v => v.id === good.id)!;
    const editedLinked = await linkedView();
    expect(edited.config.sorts ?? []).toEqual([]);
    expect(edited).toEqual({ ...reviewedGood, config: edited.config });
    expect(edited.importState).toBe("converted");
    expect(editedLinked).toMatchObject({ name: "Edited schedule", importState: "converted" });
    await runImport({ refresh: true });
    expect((await getDb(source.id)).views.find(v => v.id === good.id)).toEqual(edited);
    expect(await linkedView()).toEqual(editedLinked);
    // A view that was never imported ignores the flag, and anything but true is refused.
    const native = (await boris.post("/api/databases/" + source.id + "/views", { name: "Plain native view", type: "table" })).json().view;
    expect((await boris.patch("/api/databases/" + source.id + "/views/" + native.id, { markImportReviewed: true })).statusCode).toBe(200);
    expect((await getDb(source.id)).views.find(v => v.id === native.id)?.importState).toBeUndefined();
    expect((await boris.patch(viewPath, { markImportReviewed: false })).statusCode).toBe(400);
  });

  it("imports modern saved views, exposes authorized degradation diagnostics and preserves MCP repairs", async () => {
    notion.enableViews();
    ws = (await boris.post("/api/workspaces", { name: "Synthetic fidelity" })).json().workspace.id;
    const viewer = await inviteUser(app, boris, { name: "Synthetic viewer", email: "viewer@example.org", password: "viewer-password" });
    await boris.put(`/api/workspaces/${ws}/members`, { userId: await viewer.id(), role: "viewer" });
    const outsider = await inviteUser(app, boris, { name: "Synthetic outsider", email: "outsider@example.org", password: "outsider-password" });
    const status = await runImport();
    expect(notion.observedVersions()).toEqual(["2026-03-11"]);
    expect(status.job.report.notes.degraded).toBeGreaterThan(0);
    const all = await tree();
    const source = all.find(p => p.title === "Synthetic view source")!;
    const home = all.find(p => p.title === "Home")!;
    expect(source.kind).toBe("database");
    expect(all.filter(p => p.title === "Synthetic view source")).toHaveLength(1);
    expect(all.some(p => p.title === "Synthetic linked source")).toBe(false);
    const database = await getDb(source.id);
    expect(database.rows).toHaveLength(5);
    expect(database.views.map(v => v.name)).toEqual(["Imported data (local table)", "Scored tasks", "Mixed ordinary table"]);
    const score = prop(database, "Score").id;
    const statusId = prop(database, "Status").id;
    const images = prop(database, "Images").id;
    const good = database.views.find(v => v.name === "Scored tasks")!;
    const bad = database.views.find(v => v.name === "Mixed ordinary table")!;
    expect(good.importState).toBe("converted");
    expect(bad.importState).toBe("degraded");
    expect(bad.config.filters).toBeUndefined();
    expect(applyView(database, bad.config).map(r => r.title)).toEqual(["D", "A", "B", "C", "E"]);
    expect(database.rows.find(r => r.title === "A")?.values[images]).toEqual([expect.objectContaining({ id: expect.any(String), name: "fixture.png" })]);
    expect(database.rows.find(r => r.title === "E")?.values[images] ?? null).toBeNull();
    expect(status.job.report.notes.externalFile).toBeGreaterThan(0);

    const base = await app.listen({ port: 0, host: "127.0.0.1" });
    const bearer = (await boris.post("/api/tokens", { name: "Synthetic import repair", workspaceIds: [ws], readOnly: false, expiresInDays: null })).json().token;
    const client = new McpClient({ name: "fixture", version: "1" });
    await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { authorization: "Bearer " + bearer } } }));
    const call = async (name: string, args: Record<string, unknown>) => {
      const result = await client.callTool({ name, arguments: args }) as { isError?: boolean; content: { text: string }[] };
      expect(result.isError ?? false, result.content[0]?.text).toBe(false);
      return JSON.parse(result.content[0]!.text);
    };
    try {
      const ordinary = await call("list_database_views", { databaseId: source.id });
      const diagnostic = ordinary.find((v: { id: string }) => v.id === bad.id).importDiagnostics;
      expect(diagnostic).toMatchObject({ databaseId: source.id, viewId: bad.id, mayShowMoreAuthorizedRows: true,
        effectiveFilter: { filters: [], simpleFilters: [] }, issues: [{ reason: "unsupported_filter_expression", sourceConfiguration: { kind: "and" } }] });
      expect(JSON.stringify(database.views)).not.toContain("sourceConfiguration");
      const viewerRead = await viewer.get("/api/databases/" + source.id + "?importDiagnostics=1");
      expect(viewerRead.statusCode).toBe(200);
      expect(JSON.stringify(viewerRead.json())).not.toContain("sourceConfiguration");
      expect(viewerRead.json().database.views.find((v: { id: string }) => v.id === bad.id).importState).toBe("degraded");
      expect((await outsider.get("/api/databases/" + source.id + "?importDiagnostics=1")).statusCode).toBe(404);
      expect((await outsider.get("/api/pages/" + home.id + "/linked-database-views?importDiagnostics=1")).statusCode).toBe(404);
      const viewerLinked = await viewer.get("/api/pages/" + home.id + "/linked-database-views?importDiagnostics=1");
      expect(viewerLinked.statusCode).toBe(200);
      expect(JSON.stringify(viewerLinked.json())).not.toContain("sourceConfiguration");
      const viewerToken = (await viewer.post("/api/tokens", { name: "Synthetic read-only", workspaceIds: [ws], readOnly: true, expiresInDays: null })).json().token;
      const reader = new McpClient({ name: "fixture-reader", version: "1" });
      await reader.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { authorization: "Bearer " + viewerToken } } }));
      try {
        for (const [name, args] of [["list_database_views", { databaseId: source.id }], ["list_linked_database_views", { pageId: home.id }]] as const) {
          const result = await reader.callTool({ name, arguments: args });
          expect(result.isError ?? false).toBe(false);
          expect(JSON.stringify(result)).not.toContain("sourceConfiguration");
          expect(JSON.stringify(result)).not.toContain("importDiagnostics");
        }
      } finally { await reader.close(); }
      const linked = await call("list_linked_database_views", { pageId: home.id });
      expect(linked.blocks).toHaveLength(1);
      const block = linked.blocks[0];
      expect(block.databaseId).toBe(source.id);
      expect(block.views.map((v: { name: string }) => v.name)).toEqual(["Mixed conditions", "Schedule", "Mixed linked table"]);
      const local = block.views.find((v: { name: string }) => v.name === "Mixed linked table");
      expect(local.importDiagnostics).toMatchObject({ databaseId: source.id, hostPageId: home.id, linkId: block.linkId,
        viewId: local.id, mayShowMoreAuthorizedRows: true, effectiveFilter: { filters: [], simpleFilters: [] } });
      expect(local.config.columns[1]).toMatchObject({ propertyId: score, hidden: true, width: 180 });
      expect(bad.config.columns?.[1]).toMatchObject({ propertyId: statusId, hidden: true, width: 140 });
      // Both asymmetric roles may repair the same real local tab, but not plain viewers,
      // locked hosts, read-only tokens or users missing either side of the native boundary.
      const linkedUrl = "/api/pages/" + home.id + "/linked-database-views";
      const share = (pageId: string, userId: string, role: string) => boris.put("/api/pages/" + pageId + "/shares", { userId, role });
      const sourceEditor = await inviteUser(app, boris, { name: "Source editor", email: "source-editor@example.org", password: "synthetic-password" });
      const hostEditor = await inviteUser(app, boris, { name: "Host editor", email: "host-editor@example.org", password: "synthetic-password" });
      const sourceEditorId = await sourceEditor.id();
      const hostEditorId = await hostEditor.id();
      expect((await share(source.id, sourceEditorId, "editor")).statusCode).toBe(200);
      expect((await sourceEditor.get(linkedUrl + "?importDiagnostics=1")).statusCode).toBe(404);
      // Source is a child of Home, so an editor share on Home would also edit it.
      // Move only the test source to root after initial import, then restore before reimport.
      app.db.update(pages).set({ parentId: null }).where(eq(pages.id, source.id)).run();
      expect((await share(home.id, hostEditorId, "editor")).statusCode).toBe(200);
      expect((await hostEditor.get(linkedUrl + "?importDiagnostics=1")).json().blocks).toEqual([]);
      expect((await share(home.id, sourceEditorId, "viewer")).statusCode).toBe(200);
      expect((await share(source.id, hostEditorId, "viewer")).statusCode).toBe(200);
      // Workspace viewer membership permits scoped tokens but does not confer either editor role.
      for (const userId of [sourceEditorId, hostEditorId]) {
        expect((await boris.put(`/api/workspaces/${ws}/members`, { userId, role: "viewer" })).statusCode).toBe(200);
      }
      try {
        for (const actor of [sourceEditor, hostEditor]) {
          const read = await actor.get(linkedUrl + "?importDiagnostics=1");
          expect(read.statusCode).toBe(200);
          expect(read.headers["cache-control"]).toBe("private, no-store");
          expect(read.json().blocks[0].canEditViews).toBe(true);
          expect(read.json().blocks[0].views.find((v: { id: string }) => v.id === local.id).importDiagnostics).toMatchObject({ viewId: local.id, mayShowMoreAuthorizedRows: true });
          const token = (await actor.post("/api/tokens", { name: "Synthetic asymmetric editor", workspaceIds: [ws], readOnly: false, expiresInDays: null })).json().token;
          const agent = new McpClient({ name: "fixture-asymmetric", version: "1" });
          await agent.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { authorization: "Bearer " + token } } }));
          try {
            const response = await agent.callTool({ name: "list_linked_database_views", arguments: { pageId: home.id } }) as { isError?: boolean; content: { text: string }[] };
            expect(response.isError ?? false).toBe(false);
            expect(JSON.parse(response.content[0]!.text).blocks[0].views.find((v: { id: string }) => v.id === local.id).importDiagnostics)
              .toMatchObject({ viewId: local.id, mayShowMoreAuthorizedRows: true });
            const updated = await agent.callTool({ name: "update_linked_database_view", arguments: { pageId: home.id, databaseId: source.id, linkId: block.linkId, viewId: local.id, name: local.name } });
            expect(updated.isError ?? false).toBe(false);
          } finally { await agent.close(); }
        }
        app.db.update(pages).set({ locked: true }).where(eq(pages.id, home.id)).run();
        for (const actor of [sourceEditor, hostEditor]) {
          const read = await actor.get(linkedUrl + "?importDiagnostics=1");
          expect(read.json().blocks[0].canEditViews).toBe(false);
          expect(JSON.stringify(read.json())).not.toContain("sourceConfiguration");
          expect((await actor.patch(linkedUrl + "/tabs", { databaseId: source.id, linkId: block.linkId, viewId: local.id, name: local.name })).statusCode).not.toBe(200);
        }
      } finally {
        app.db.update(pages).set({ locked: false }).where(eq(pages.id, home.id)).run();
        app.db.update(pages).set({ parentId: home.id }).where(eq(pages.id, source.id)).run();
      }
      const repair = {
        simpleFilters: [{ propertyId: score, operator: "gt", value: 2 }], filterMode: "or",
        filters: [{ propertyId: statusId, operator: "is", value: "todo" }, { propertyId: score, operator: "gt", value: 7 }],
      };
      await call("update_database_view", { databaseId: source.id, viewId: bad.id, config: repair });
      await call("update_linked_database_view", { pageId: home.id, databaseId: source.id, linkId: block.linkId, viewId: local.id, config: repair });
      const repaired = (await getDb(source.id)).views.find(v => v.id === bad.id)!;
      expect(repaired.importState).toBe("locally_modified");
      expect(applyView(database, repaired.config).map(r => r.title)).toEqual(["D", "A"]);
      const repairedLinked = (await call("list_linked_database_views", { pageId: home.id })).blocks[0].views.find((v: { id: string }) => v.id === local.id);
      expect(applyView(database, repairedLinked.config).map(r => r.title)).toEqual(["A", "D"]);
      const before = app.db.select().from(notionViewLinks).all();
      await runImport({});
      notion.editViews();
      await runImport({});
      await runImport({ refresh: true });
      expect((await getDb(source.id)).views.find(v => v.id === bad.id)?.config).toEqual(repaired.config);
      const after = (await call("list_linked_database_views", { pageId: home.id })).blocks[0].views.find((v: { id: string }) => v.id === local.id);
      expect(after.config).toEqual(repairedLinked.config);
      expect(app.db.select().from(notionViewLinks).all().map(v => v.viewId).sort()).toEqual(before.map(v => v.viewId).sort());
      // The same confirmation through MCP, on its own (no other setting) and on the linked view.
      await call("update_database_view", { databaseId: source.id, viewId: bad.id, markImportReviewed: true });
      await call("update_linked_database_view", { pageId: home.id, databaseId: source.id, linkId: block.linkId, viewId: local.id, markImportReviewed: true });
      expect((await getDb(source.id)).views.find(v => v.id === bad.id)?.importState).toBe("converted");
      expect((await call("list_linked_database_views", { pageId: home.id })).blocks[0].views.find((v: { id: string }) => v.id === local.id).importState).toBe("converted");
    } finally {
      await client.close();
    }
  });

  it("imports pages, databases, rows and content", async () => {
    const status = await runImport();
    expect(status.connected).toBe(true);
    const report = status.job.report;
    expect(report).toMatchObject({ pages: 2, databases: 3, rows: 3, files: 2 });
    expect(Object.keys(report.notes)).toEqual(expect.arrayContaining(["table_of_contents"]));
    expect(Object.keys(report.notes)).not.toEqual(expect.arrayContaining(["toggle"]));
    expect(report.formulas).toEqual([expect.objectContaining({ database: "Tasks", name: "Weird" })]);
    // Each note says where it is, with a link to Notion (to the block for page contents).
    // Status columns are kept as status columns: nothing to report.
    expect(report.details.status).toBeUndefined();
    expect(report.details.propertyType).toEqual([expect.objectContaining({ where: "Tasks", item: "Button", info: "button" })]);
    expect(report.details.icon).toEqual([expect.objectContaining({ where: "Notes", info: "i.png" })]);
    expect(report.details.table_of_contents).toEqual([{ where: "Home", url: "https://www.notion.so/11111111111111111111111111111111#b14" }]);
    expect(report.formulas[0].url).toBe("https://www.notion.so/33333333333333333333333333333333");

    const all = await tree();
    const byTitle = (t: string) => all.find((p) => p.title === t)!;
    const home = byTitle("Home");
    expect(home.parentId).toBeNull();
    expect(byTitle("Notes").parentId).toBe(home.id);
    expect(byTitle("Tasks")).toMatchObject({ parentId: home.id, kind: "database" });
    expect(byTitle("Projects")).toMatchObject({ parentId: null, kind: "database" });
    // A database inside a database goes next to it.
    expect(byTitle("Glossary")).toMatchObject({ parentId: home.id, kind: "database" });

    // Covers: Notion's files are copied, links are kept.
    const detail = async (id: string) => (await boris.get(`/api/pages/${id}`)).json().page;
    expect((await detail(home.id)).cover).toMatch(/^\/api\/attachments\/[0-9a-f-]{36}$/);
    expect((await detail(byTitle("Notes").id)).cover).toBe("https://www.notion.so/images/page-cover/gradients_8.png");
    expect((await detail(byTitle("Tasks").id)).cover).toBeNull();
    // A database's description is kept, shown under its title.
    expect((await detail(byTitle("Projects").id)).description).toBe("Every project, by client.");
    expect((await detail(byTitle("Tasks").id)).description).toBe("");
    // Icons: emojis as they are, Notion's images as icons of the server; images elsewhere are left out.
    expect((await detail(home.id)).icon).toBe("🏠");
    expect((await detail(byTitle("Projects").id)).icon).toMatch(/^icon:[0-9a-f-]{36}$/);
    expect((await detail(byTitle("Notes").id)).icon).toBeNull();
    expect(report.notes.icon).toBe(1);

    // Home's content, with its links pointing to the imported pages.
    const doc = content(home.id);
    const kinds = types(doc);
    for (const k of [
      "heading",
      "pageLink",
      "bulletList",
      "taskList",
      "callout",
      "codeBlock",
      "blockquote",
      "horizontalRule",
      "image",
      "table",
      "databaseBlock",
      "details",
      "detailsSummary",
      "columns",
      "column",
    ])
      expect(kinds).toContain(k);
    const json = JSON.stringify(doc);
    expect(json).toContain(`"pageId":"${byTitle("Notes").id}"`);
    expect(json).toContain(`"pageId":"${byTitle("Tasks").id}"`);
    expect(json).toMatch(/"src":"\/api\/attachments\//);
    expect(json).toContain('"checked":true');
    // Toggles, with a heading toggle keeping its level, and columns side by side.
    const toggles = doc.content!.filter((n) => n.type === "details");
    expect(toggles.map((n) => [n.attrs?.level ?? null, n.content![0]!.content![0]!.text])).toEqual([
      [null, "More"],
      [2, "Folded"],
    ]);
    expect(JSON.stringify(toggles[1])).toContain("Under the heading");
    const columns = doc.content!.find((n) => n.type === "columns")!;
    expect(columns.content!.map((c) => c.content![0]!.content![0]!.text)).toEqual(["Left", "Right"]);
    // Their widths, as resized in Notion.
    expect(columns.content!.map((c) => c.attrs?.width)).toEqual([0.3, 0.7]);
    expect(json).toContain("https://example.org/doc.pdf");
    // Callouts keep every block inside; one without an icon stays without one.
    const callouts = doc.content!.filter((n) => n.type === "callout");
    expect(callouts.map((c) => c.attrs?.emoji)).toEqual(["⚠️", ""]);
    expect(callouts[1]!.content!.map((n) => n.type)).toEqual(["heading", "bulletList"]);
    // The nested list item stays nested.
    const list = doc.content!.find((n) => n.type === "bulletList")!;
    expect(list.content).toHaveLength(2);
    expect(types(list.content![0]!).filter((t) => t === "bulletList")).toHaveLength(1);

    // Columns and their types.
    const tasks = await getDb(byTitle("Tasks").id);
    // Status columns keep their options' categories.
    expect(prop(tasks, "Status").type).toBe("status");
    expect(prop(tasks, "Status").config.options).toEqual([
      { id: "s1", name: "To do", color: "gray", group: "todo" },
      { id: "s2", name: "Doing", color: "blue", group: "in_progress" },
      { id: "s3", name: "Shipped", color: "green", group: "done" },
    ]);
    expect(prop(tasks, "Price")).toMatchObject({ type: "currency", config: { currency: "EUR" } });
    expect(prop(tasks, "Done").type).toBe("checkbox");
    expect(prop(tasks, "Assignee").type).toBe("person");
    expect(prop(tasks, "Project").type).toBe("relation");
    expect(prop(tasks, "Double")).toMatchObject({ type: "formula", config: { expression: 'prop("Price") * 2' } });
    expect(prop(tasks, "Label")).toMatchObject({ type: "formula", config: { expression: 'upper(prop("Name"))' } });
    expect(prop(tasks, "Weird").type).toBe("text");
    expect(tasks.properties.find((p) => p.name === "Button")).toBeUndefined();
    expect(prop(tasks, "Phone").type).toBe("phone");
    expect(prop(tasks, "Ref")).toMatchObject({ type: "unique_id", config: { prefix: "TASK" } });
    expect(prop(tasks, "Editor").type).toBe("last_edited_by");

    // Rows and their values.
    expect(tasks.rows.map((r) => r.title).sort()).toEqual(["Buy paint", "Call plumber"]);
    const paint = tasks.rows.find((r) => r.title === "Buy paint")!;
    const v = (name: string) => paint.values[prop(tasks, name).id];
    expect(v("Price")).toBe(120);
    expect(v("Progress")).toBe(50);
    const optionName = (name: string, id: string) => prop(tasks, name).config.options!.find((o) => o.id === id)?.name;
    expect(optionName("Status", v("Status") as string)).toBe("Doing");
    expect((v("Tags") as string[]).map((id) => optionName("Tags", id))).toEqual(["paint", "urgent"]);
    expect(v("Due")).toMatchObject({ start: "2024-02-01" });
    expect(v("Assignee")).toEqual([await boris.id()]);
    expect(v("Weird")).toBe("Buy paint");
    expect(v("Phone")).toBe("+33 6 12 34 56 78");
    // Notion's numbers are kept; a row without one gets the next.
    expect(v("Ref")).toBe(7);
    expect(tasks.rows.find((r) => r.title === "Call plumber")!.values[prop(tasks, "Ref").id]).toBe(8);
    // Last edited by Ada in Notion, who is Boris here.
    expect(v("Editor")).toEqual([await boris.id()]);
    expect(prop(tasks, "TagList")).toMatchObject({ type: "formula", config: { expression: 'join(map(prop("Tags"), name(current)), ",")' } });
    expect(v("TagList")).toEqual({ kind: "text", value: "paint,urgent" });
    expect(v("Double")).toMatchObject({ value: 240 });
    expect(v("Label")).toMatchObject({ value: "BUY PAINT" });

    const projects = await getDb(byTitle("Projects").id);
    const house = projects.rows[0]!;
    expect(house.title).toBe("House");
    expect(v("Project")).toEqual([house.id]);
    // The relation's other side is the twin column, not a second relation.
    expect(prop(projects, "Tasks").type).toBe("relation");
    expect((house.values[prop(projects, "Tasks").id] as string[]).length).toBe(2);
    expect(house.values[prop(projects, "Total").id]).toMatchObject({ value: 200 });
    // Only "Call plumber" is done.
    expect(prop(projects, "Spent")).toMatchObject({
      type: "formula",
      config: { expression: 'sum(map(filter(prop("Tasks"), current.prop("Done")), current.prop("Price")))' },
    });
    expect(house.values[prop(projects, "Spent").id]).toEqual({ kind: "number", value: 80 });
    // "Call plumber" had too many relations to come with the row.
    const plumber = tasks.rows.find((r) => r.title === "Call plumber")!;
    expect(plumber.values[prop(tasks, "Project").id]).toEqual([house.id]);

    // A row's own content.
    expect(JSON.stringify(content(paint.id))).toContain("Two coats.");
  });

  it("imports incrementally without duplicates and preserves existing Yjs content", async () => {
    await runImport();
    const before = await tree();
    notion.editNotes("Second notes.", "Renamed remotely");
    notion.addPage();
    notion.editPrice(140);
    // The saved token is used.
    const status = await runImport({});
    expect(status.job.report.notes.conflict).toBeGreaterThan(0);
    const after = await tree();
    expect(after.map((p) => p.id)).toEqual(expect.arrayContaining(before.map((p) => p.id)));
    expect(after).toHaveLength(before.length + 1);
    const notes = after.find((p) => p.title === "Renamed remotely")!;
    expect(JSON.stringify(content(notes.id))).toContain("First notes.");
    expect(after.some((p) => p.title === "Incremental page")).toBe(true);
    const tasks = await getDb(after.find((p) => p.title === "Tasks")!.id);
    expect(tasks.rows).toHaveLength(2);
    expect(tasks.properties.filter((p) => p.name === "Price")).toHaveLength(1);
    expect(tasks.rows.find((r) => r.title === "Buy paint")!.values[prop(tasks, "Price").id]).toBe(140);
    notion.editPrice("incomplete");
    const incomplete = await runImport({});
    expect(incomplete.job.report.notes.conflict).toBeGreaterThan(0);
    expect((await getDb(tasks.id)).rows.find((r) => r.title === "Buy paint")!.values[prop(tasks, "Price").id]).toBe(140);
    const row = tasks.rows.find((r) => r.title === "Buy paint")!;
    expect(app.db.select().from(notionLinks).where(eq(notionLinks.pageId, row.id)).get()!.provenance!.cells!.status).toBe("pending");
  });

  it("counts what it brings as from outside, unless the person says that they wrote it, and later what it changes", async () => {
    await runImport({ token: "secret_good_token", own: true });
    const marked = () => app.db.select({ title: pages.title, way: outsidePages.way }).from(outsidePages).innerJoin(pages, eq(pages.id, outsidePages.pageId)).all().map((o) => [o.title, o.way]);
    expect((await tree()).length).toBeGreaterThan(1);
    expect(marked()).toEqual([]);
    // Again, and nobody says so of what is new or changed since.
    notion.editNotes("Second notes.", "Renamed remotely");
    notion.addPage();
    notion.editPrice(140);
    await runImport({});
    expect(marked().sort()).toEqual([["Buy paint", "import"], ["Incremental page", "import"], ["Renamed remotely", "import"]]);
  });

  it("allocates unique IDs only for valid explicit nulls and retries incomplete source values", async () => {
    notion.editRef(2, undefined);
    let result = await runImport();
    const tasks = await getDb((await tree()).find((p) => p.title === "Tasks")!.id);
    const ref = prop(tasks, "Ref").id;
    const paint = tasks.rows.find((r) => r.title === "Buy paint")!;
    const plumber = tasks.rows.find((r) => r.title === "Call plumber")!;
    const state = (id: string) => app.db.select().from(notionLinks).where(eq(notionLinks.pageId, id)).get()!.provenance!.cells!;
    const value = (id: string) => app.db.select().from(pages).where(eq(pages.id, id)).get()!.props?.[ref];
    expect(value(paint.id)).toBe(7);
    expect(value(plumber.id)).toBeUndefined();
    expect(state(plumber.id).status).toBe("pending");
    expect(result.job.report.details.conflict).toContainEqual(expect.objectContaining({ where: "Call plumber", item: "cells: Ref", info: "incomplete_source" }));

    const explicitNull = { id: "rf", type: "unique_id", unique_id: { prefix: "TASK", number: null } };
    notion.editRef(2, explicitNull);
    await runImport({});
    expect(value(plumber.id)).toBe(8);
    expect(state(plumber.id).status).toBe("complete");

    for (const property of [undefined, { id: "rf", type: "unique_id" }, { id: "rf", type: "unique_id", unique_id: { prefix: "TASK" } }, { id: "rf", type: "unique_id", unique_id: { prefix: "TASK", number: "bad" } }, { id: "rf", type: "unique_id", unique_id: { prefix: "TASK", number: 1.5 } }]) {
      notion.editRef(1, property);
      result = await runImport({});
      expect(value(paint.id)).toBe(7);
      expect(state(paint.id).status).toBe("pending");
      expect(result.job.report.details.conflict).toContainEqual(expect.objectContaining({ where: "Buy paint", item: "cells: Ref", info: "incomplete_source" }));
    }
    notion.editRef(1, explicitNull);
    await runImport({});
    expect(value(paint.id)).toBe(7);
    expect(state(paint.id).status).toBe("complete");
  });

  it("preserves a numeric formula snapshot on incompatible results and retries explicit nulls", async () => {
    notion.editSnapshot(1, { type: "number", number: 12 });
    notion.editSnapshot(2, { type: "number", number: 34 });
    await runImport();
    const tasks = await getDb((await tree()).find((p) => p.title === "Tasks")!.id);
    const snapshot = prop(tasks, "Weird");
    expect(snapshot.type).toBe("number");
    const row = tasks.rows.find((r) => r.title === "Call plumber")!;
    const state = () => app.db.select().from(notionLinks).where(eq(notionLinks.pageId, row.id)).get()!.provenance!.cells!;
    const value = () => app.db.select().from(pages).where(eq(pages.id, row.id)).get()!.props?.[snapshot.id];
    expect(value()).toBe(34);
    expect(state().status).toBe("complete");
    notion.editSnapshot(2, { type: "string", string: "incompatible" });
    const result = await runImport({});
    expect(value()).toBe(34);
    expect(state().status).toBe("pending");
    expect(result.job.report.details.conflict).toContainEqual(expect.objectContaining({ where: "Tasks › Call plumber", item: "Weird", info: "incomplete_source" }));
    notion.editSnapshot(2, { type: "number", number: null });
    await runImport({});
    expect(value()).toBeUndefined();
    expect(state().status).toBe("complete");
  });

  it("preserves a page cover when omitted and accepts explicit null on retry", async () => {
    await runImport();
    const all = await tree();
    const home = all.find((p) => p.title === "Home")!;
    const tasks = all.find((p) => p.title === "Tasks")!;
    const state = (id: string) => app.db.select().from(notionLinks).where(eq(notionLinks.pageId, id)).get()!.provenance!.metadata;
    const cover = () => app.db.select().from(pages).where(eq(pages.id, home.id)).get()!.cover;
    const original = cover();
    expect(original).toMatch(/^\/api\/attachments\//);
    expect(state(home.id).status).toBe("complete");
    // Database cover omission is valid in the legacy API shape.
    expect(state(tasks.id).status).toBe("complete");
    notion.editHomeCover("omitted");
    const result = await runImport({});
    expect(cover()).toBe(original);
    expect(state(home.id).status).toBe("pending");
    expect(result.job.report.details.conflict).toContainEqual(expect.objectContaining({ where: "Home", item: "metadata: cover", info: "incomplete_source" }));
    notion.editHomeCover("empty");
    await runImport({});
    expect(cover()).toBeNull();
    expect(state(home.id).status).toBe("complete");
  });

  it("keeps synced blocks synced: the original and its copies show the same block", async () => {
    await runImport();
    const pagesNow = await tree();
    const home = pagesNow.find((p) => p.title === "Home")!;
    const notes = pagesNow.find((p) => p.title === "Notes")!;
    const syncedIn = (id: string) =>
      (content(id).content ?? []).filter((n) => n.type === "syncedBlock").map((n) => n.attrs!.sourceId as string);
    const [original] = syncedIn(home.id);
    const [copy, orphan] = syncedIn(notes.id);
    expect(original).toBeTruthy();
    expect(copy).toBe(original);
    // Its content lives in a hidden page under Home, not in the tree.
    const hidden = app.db.select().from(pages).where(eq(pages.id, original!)).get()!;
    expect(hidden).toMatchObject({ kind: "block", parentId: home.id });
    expect(JSON.stringify(hidden.contentJson)).toContain("Shared notice");
    expect(pagesNow.map((p) => p.id)).not.toContain(original);
    // A copy whose original wasn't imported becomes the original, under the page it was in.
    const elsewhere = app.db.select().from(pages).where(eq(pages.id, orphan!)).get()!;
    expect(elsewhere).toMatchObject({ kind: "block", parentId: notes.id });
    expect(JSON.stringify(elsewhere.contentJson)).toContain("From elsewhere");

    // Imported again: the same synced blocks, no new hidden pages.
    notion.editNotes("Second notes.");
    await runImport({});
    expect(syncedIn(notes.id)).toEqual([original, orphan]);
    expect(app.db.select().from(pages).where(eq(pages.kind, "block")).all()).toHaveLength(2);
  });

  it("preserves historical identities and never adopts or upgrades unknown baselines", async () => {
    await runImport();
    let tasks = await getDb((await tree()).find((p) => p.title === "Tasks")!.id);
    const status = prop(tasks, "Status");
    const doing = tasks.rows.find((r) => r.values[status.id] === "s2")!;
    // As an older version left it: no reliable baseline and different property types.
    app.db.update(notionLinks).set({ provenance: null }).run();
    app.db.update(notionPropertyLinks).set({ provenance: null }).run();
    app.db
      .update(databaseProperties)
      .set({ type: "select", config: { options: status.config.options!.map(({ group: _g, ...o }) => o) } })
      .where(eq(databaseProperties.id, status.id))
      .run();
    const ref = prop(tasks, "Ref");
    for (const name of ["Phone", "Ref"]) app.db.update(databaseProperties).set({ type: "text", config: {} }).where(eq(databaseProperties.id, prop(tasks, name).id)).run();
    for (const r of tasks.rows) {
      const props = { ...(app.db.select({ props: pages.props }).from(pages).where(eq(pages.id, r.id)).get()!.props ?? {}) };
      props[ref.id] = `TASK-${r.values[ref.id]}`;
      app.db.update(pages).set({ props }).where(eq(pages.id, r.id)).run();
    }
    const result = await runImport({ refresh: true });
    expect(result.job.report.notes.conflict).toBeGreaterThan(0);
    tasks = await getDb(tasks.id);
    expect(prop(tasks, "Status")).toMatchObject({ id: status.id, type: "select" });
    expect(app.db.select().from(notionLinks).all().every((x) => x.provenance === null)).toBe(true);
    expect(app.db.select().from(notionPropertyLinks).all().every((x) => x.provenance === null)).toBe(true);
    expect(tasks.rows.find((r) => r.id === doing.id)!.values[status.id]).toBe("s2");
    expect(prop(tasks, "Phone").type).toBe("text");
    expect(prop(tasks, "Ref")).toMatchObject({ type: "text" });
    expect(tasks.rows.map((r) => r.values[ref.id]).sort()).toEqual(["TASK-7", "TASK-8"]);
  });

  it("refresh preserves local Yjs, metadata, schema and cells and reuses attachments", async () => {
    await runImport();
    const home = (await tree()).find((p) => p.title === "Home")!;
    const tasks = await getDb((await tree()).find((p) => p.title === "Tasks")!.id);
    const paint = tasks.rows.find((r) => r.title === "Buy paint")!;
    const price = prop(tasks, "Price");
    await editContent(app.collab, app.db, home.id, (doc) =>
      setProsemirrorJSON(doc, { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Local edit" }] }] }), null);
    const before = app.db.select().from(pages).where(eq(pages.id, home.id)).get()!;
    app.db.update(pages).set({ title: "Local title" }).where(eq(pages.id, home.id)).run();
    app.db.update(databaseProperties).set({ name: "Local price" }).where(eq(databaseProperties.id, price.id)).run();
    const row = app.db.select().from(pages).where(eq(pages.id, paint.id)).get()!;
    app.db.update(pages).set({ props: { ...row.props, [price.id]: 999 } }).where(eq(pages.id, paint.id)).run();
    const files = app.db.select().from(attachments).all().map((a) => a.id).sort();
    notion.editPrice(140);
    const refreshed = await runImport({ refresh: true });
    expect(refreshed.job.report.notes.conflict).toBeGreaterThan(0);
    const after = app.db.select().from(pages).where(eq(pages.id, home.id)).get()!;
    expect(after.title).toBe("Local title");
    expect(after.contentState).toEqual(before.contentState);
    expect(JSON.stringify(after.contentJson)).toContain("Local edit");
    expect(app.db.select().from(databaseProperties).where(eq(databaseProperties.id, price.id)).get()!.name).toBe("Local price");
    expect(app.db.select().from(pages).where(eq(pages.id, paint.id)).get()!.props?.[price.id]).toBe(999);
    expect(app.db.select().from(attachments).all().map((a) => a.id).sort()).toEqual(files);
    expect((await boris.get("/api/icons")).json().icons).toHaveLength(1);
  });

  it("retains tombstones after local page and property deletion", async () => {
    await runImport();
    const all = await tree();
    const notes = all.find((p) => p.title === "Notes")!;
    const tasks = await getDb(all.find((p) => p.title === "Tasks")!.id);
    const price = prop(tasks, "Price");
    expect((await boris.delete(`/api/databases/${tasks.id}/properties/${price.id}`)).statusCode).toBe(200);
    expect((await boris.delete(`/api/pages/${notes.id}`)).statusCode).toBe(200);
    await runImport({ refresh: true });
    expect(app.db.select().from(pages).where(eq(pages.id, notes.id)).get()!.deletedAt).not.toBeNull();
    expect((await boris.delete(`/api/pages/${notes.id}/permanent`)).statusCode).toBe(200);
    const result = await runImport({ refresh: true });
    expect(result.job.report.notes.conflict).toBeGreaterThan(0);
    expect((await tree()).some((p) => p.title === "Notes")).toBe(false);
    expect((await getDb(tasks.id)).properties.some((p) => p.name === "Price")).toBe(false);
    expect(app.db.select().from(notionLinks).where(eq(notionLinks.pageId, notes.id)).get()).toBeDefined();
    expect(app.db.select().from(notionPropertyLinks).where(eq(notionPropertyLinks.propertyId, price.id)).get()).toBeDefined();
  });

  it("releases bindings to permanently deleted targets only on the owner's explicit request", async () => {
    notion.enableViews();
    await runImport();
    const all = await tree();
    const notes = all.find((p) => p.title === "Notes")!;
    // A database with imported ordinary views, so that view bindings are orphaned with it.
    const viewDb = app.db.select().from(notionViewLinks).all().find((l) => l.kind === "view")!.databaseId;
    const tasks = all.find((p) => p.id === viewDb)!;
    const status = async (who = boris) => (await who.get(`/api/import/notion?workspaceId=${ws}`)).json();
    const release = (expected: number, who = boris) => who.post("/api/import/notion/release", { workspaceId: ws, expected });
    expect((await status()).releasable).toBe(0);
    // Trashed targets can still be restored: they keep their bindings.
    for (const page of [notes, tasks]) expect((await boris.delete(`/api/pages/${page.id}`)).statusCode).toBe(200);
    expect((await status()).releasable).toBe(0);
    for (const page of [notes, tasks]) expect((await boris.delete(`/api/pages/${page.id}/permanent`)).statusCode).toBe(200);
    // Without a release, the deleted targets stay tombstones.
    await runImport({ refresh: true });
    expect((await tree()).some((p) => p.id === notes.id || p.id === tasks.id || p.title === "Notes")).toBe(false);
    const orphaned = (await status()).releasable as number;
    expect(orphaned).toBeGreaterThan(2);
    const liveIds = (await tree()).map((p) => p.id);
    const existing = new Set(app.db.select({ id: pages.id }).from(pages).all().map((p) => p.id));
    const liveLinks = app.db.select().from(notionLinks).all().filter((l) => existing.has(l.pageId));
    expect(app.db.select().from(notionViewLinks).all().some((l) => l.databaseId === tasks.id)).toBe(true);

    // Owners only: an editor of a shared space can import into it but not release its bindings.
    const editor = await inviteUser(app, boris, { name: "Synthetic editor", email: "editor@example.org", password: "editor-password" });
    const shared = (await boris.post("/api/workspaces", { name: "Synthetic shared space" })).json().workspace.id as string;
    expect((await boris.put(`/api/workspaces/${shared}/members`, { userId: await editor.id(), role: "editor" })).statusCode).toBe(200);
    expect((await editor.get(`/api/import/notion?workspaceId=${shared}`)).json().releasable).toBeNull();
    expect((await editor.post("/api/import/notion/release", { workspaceId: shared, expected: 1 })).statusCode).toBe(404);
    expect((await release(orphaned, editor)).statusCode).toBe(404);
    const stale = await release(orphaned - 1);
    expect(stale.statusCode).toBe(409);
    expect(stale.json().error).toBe("bindings_changed");
    expect((await status()).releasable).toBe(orphaned);

    const done = await release(orphaned);
    expect(done.statusCode, done.body).toBe(200);
    expect(done.json().released).toBe(orphaned);
    expect((await status()).releasable).toBe(0);
    // Only orphaned bindings went; live pages and their bindings are untouched.
    expect((await tree()).map((p) => p.id).sort()).toEqual([...liveIds].sort());
    const remaining = app.db.select().from(notionLinks).all();
    expect(remaining).toEqual(liveLinks);
    expect(app.db.select().from(notionViewLinks).all().some((l) => l.databaseId === tasks.id)).toBe(false);
    const event = app.db.select().from(auditEvents).where(eq(auditEvents.action, "import.bindings_released")).get()!;
    expect(event.details).toEqual({ bindings: orphaned });
    expect((await release(1)).statusCode).toBe(409);

    // The next import recreates the released sources.
    await runImport({ refresh: true });
    const recreated = await tree();
    expect(recreated.some((p) => p.title === "Notes" && p.id !== notes.id)).toBe(true);
    const again = recreated.find((p) => p.title === tasks.title && p.id !== tasks.id)!;
    expect(again).toBeDefined();
    expect((await getDb(again.id)).views.length).toBeGreaterThan(0);
  });

  it("does not certify incomplete pagination or infer deletion from absence", async () => {
    await runImport();
    const before = await tree();
    notion.omitNotes(true);
    await runImport({});
    expect((await tree()).map((p) => p.id).sort()).toEqual(before.map((p) => p.id).sort());
    notion.breakPagination(true);
    await runImport({}, "failed");
    expect((await tree()).map((p) => p.id).sort()).toEqual(before.map((p) => p.id).sort());
  });

  it("preserves locked metadata and resumes an incomplete file import without duplicates", async () => {
    notion.breakFile(true);
    const first = await runImport();
    expect(first.job.report.notes.fileMissing).toBeGreaterThan(0);
    const home = (await tree()).find((p) => p.title === "Home")!;
    expect(app.db.select().from(notionLinks).where(eq(notionLinks.pageId, home.id)).get()!.provenance!.content!.status).toBe("pending");
    expect(content(home.id)).toBeNull();
    notion.breakFile(false);
    const gate = notion.pauseFile();
    try {
      expect((await boris.post("/api/import/notion", { workspaceId: ws })).statusCode).toBe(200);
      await gate.entered;
      app.db.update(pages).set({ locked: true }).where(eq(pages.id, home.id)).run();
    } finally {
      gate.release();
    }
    expect((await waitImport()).job.report.notes.conflict).toBeGreaterThan(0);
    expect(content(home.id)).toBeNull();
    expect(app.db.select().from(attachments).all()).toHaveLength(1);
    app.db.update(pages).set({ locked: false }).where(eq(pages.id, home.id)).run();
    await runImport({});
    expect(JSON.stringify(content(home.id))).toContain("Welcome");
    expect(app.db.select().from(attachments).all()).toHaveLength(2);
    const notes = (await tree()).find((p) => p.title === "Notes")!;
    app.db.update(pages).set({ locked: true }).where(eq(pages.id, notes.id)).run();
    notion.editNotes("Remote body", "Remote title");
    const result = await runImport({ refresh: true });
    expect(result.job.report.notes.conflict).toBeGreaterThan(0);
    expect(app.db.select().from(pages).where(eq(pages.id, notes.id)).get()!.title).toBe("Notes");
  });

  it("writes no cells of a row whose database was edited locally while a file of the row was transferred", async () => {
    notion.enableViews();
    const gate = notion.pauseFile();
    let sourceId = "";
    try {
      expect((await boris.post("/api/import/notion", { workspaceId: ws, token: "secret_good_token" })).statusCode).toBe(200);
      await gate.entered;
      sourceId = (await tree()).find((p) => p.title === "Synthetic view source")!.id;
      app.db.update(databaseProperties).set({ name: "Renamed locally" }).where(eq(databaseProperties.databaseId, sourceId)).run();
    } finally {
      gate.release();
    }
    expect((await waitImport()).job.report.notes.conflict).toBeGreaterThan(0);
    const rows = app.db.select().from(pages).where(eq(pages.parentId, sourceId)).all();
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(Object.keys(row.props ?? {})).toHaveLength(0);
  });

  it("finishes an import after interruption and reopening persistent storage, without duplicates", async () => {
    const config = app.config;
    const file = path.join(config.dataDir, "import-restart.sqlite");
    await app.close();
    app.db.$client.close();
    app = await buildApp({ db: openDb(file), config });
    boris = await setupAdmin(app);
    ws = await boris.personalWorkspace();
    notion.enableViews();
    notion.breakContent(true);
    const failed = await runImport(undefined, "failed");
    expect(failed.job.error).toContain("Broken on purpose");
    expect(failed.job.phase).toBe("content_collect");
    const before = await tree();
    const home = before.find(p => p.title === "Home")!;
    const source = before.find(p => p.title === "Synthetic view source")!;
    expect(content(home.id)).toBeNull();
    const ordinary = await getDb(source.id);
    expect(ordinary.rows).toHaveLength(5);
    const good = ordinary.views.find(v => v.name === "Scored tasks")!;
    expect(good.importState).toBe("converted");
    expect((await boris.patch("/api/databases/" + source.id + "/views/" + good.id, { configPatch: { filters: [] } })).statusCode).toBe(200);
    const editedView = (await getDb(source.id)).views.find(v => v.id === good.id);
    expect(editedView?.importState).toBe("locally_modified");
    const bindings = app.db.select().from(notionLinks).all();
    const propertyBindings = app.db.select().from(notionPropertyLinks).all();
    const viewBindings = app.db.select().from(notionViewLinks).all();
    expect(viewBindings).toHaveLength(2);
    // OCR indexing may complete or fail independently of an import or restart. Compare
    // immutable attachment metadata and authorized bytes, not asynchronous OCR state.
    const attachmentIdentity = () => app.db.select().from(attachments).all().map(({ text: _text, textStatus: _status, ...file }) => file);
    const existingFiles = attachmentIdentity();
    const existingBytes = await Promise.all(existingFiles.map(async file => {
      const response = await boris.get("/api/attachments/" + file.id);
      expect(response.statusCode).toBe(200);
      return response.rawPayload;
    }));
    const cookie = boris.cookie;
    await app.close();
    app.db.$client.close();
    app = await buildApp({ db: openDb(file), config });
    boris = new Client(app);
    boris.cookie = cookie;
    expect(app.db.select().from(notionLinks).all()).toEqual(bindings);
    expect(app.db.select().from(notionPropertyLinks).all()).toEqual(propertyBindings);
    expect(app.db.select().from(notionViewLinks).all()).toEqual(viewBindings);
    expect((await boris.get("/api/import/notion?workspaceId=" + ws)).json().job).toBeNull();
    notion.breakContent(false);
    const resumed = await runImport({});
    expect(resumed.job.phase).toBe("linked_views");
    expect(resumed.job.done).toBe(resumed.job.total);
    const after = await tree();
    const restored = await getDb(source.id);
    expect(restored.rows.map(r => r.id).sort()).toEqual(ordinary.rows.map(r => r.id).sort());
    expect(restored.properties.map(p => p.id)).toEqual(ordinary.properties.map(p => p.id));
    expect(restored.views.find(v => v.id === good.id)).toEqual(editedView);
    expect(restored.views.map(v => v.id)).toEqual(ordinary.views.map(v => v.id));
    const linked = (await boris.get("/api/pages/" + home.id + "/linked-database-views")).json().blocks;
    expect(linked).toHaveLength(1);
    expect(linked[0]).toMatchObject({ databaseId: source.id });
    expect(linked[0].views).toHaveLength(3);
    const viewLinks = app.db.select().from(notionViewLinks).all();
    expect(viewLinks).toHaveLength(5);
    expect(viewLinks).toEqual(expect.arrayContaining(viewBindings));
    expect(attachmentIdentity()).toEqual(expect.arrayContaining(existingFiles));
    for (const [index, file] of existingFiles.entries()) {
      const response = await boris.get("/api/attachments/" + file.id);
      expect(response.statusCode).toBe(200);
      expect(response.rawPayload).toEqual(existingBytes[index]);
    }
    const state = app.db.select().from(pages).where(eq(pages.id, home.id)).get()!.contentState;
    await runImport({ refresh: true });
    expect((await boris.get("/api/pages/" + home.id + "/linked-database-views")).json().blocks).toEqual(linked);
    expect((await getDb(source.id)).views.find(v => v.id === good.id)).toEqual(editedView);
    expect(app.db.select().from(pages).where(eq(pages.id, home.id)).get()!.contentState).toEqual(state);
    expect(app.db.select().from(notionViewLinks).all()).toEqual(viewLinks);
    expect(after.map((p) => p.id).sort()).toEqual(before.map((p) => p.id).sort());
    const tasks = await getDb(after.find((p) => p.title === "Tasks")!.id);
    expect(tasks.rows).toHaveLength(2);
    expect(prop(tasks, "Price").type).toBe("currency");
    const paint = tasks.rows.find((r) => r.title === "Buy paint")!;
    expect(paint.values[prop(tasks, "Price").id]).toBe(120);
    expect(JSON.stringify(content(after.find((p) => p.title === "Home")!.id))).toContain("Welcome");
  });

  it("preserves moved pages without rebinding or duplicating them", async () => {
    ws = (await boris.post("/api/workspaces", { name: "Startup" })).json().workspace.id;
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    await boris.put(`/api/workspaces/${ws}/members`, { userId: await alice.id(), role: "editor" });
    await runImport();
    const personal = await boris.personalWorkspace();
    const notes = (await tree()).find((p) => p.title === "Notes")!;
    const count = (await tree()).length;

    // A move changes the local binding; neither importer may rewrite or duplicate it.
    expect((await boris.post(`/api/pages/${notes.id}/move`, { workspaceId: personal, parentId: null })).statusCode).toBe(200);
    notion.editNotes("Second notes.");
    expect((await runImport({})).job.report.notes.conflict).toBeGreaterThan(0);
    expect(JSON.stringify(content(notes.id))).toContain("First notes.");
    expect((await tree()).length).toBe(count - 1);
    expect((await tree()).some((p) => p.title === "Notes")).toBe(false);

    // Alice imports too, but can't see Boris's private space: the page is left alone, and not imported again.
    notion.editNotes("Third notes.");
    const status = await runImport({ refresh: true }, "done", alice);
    expect(status.job.report.notes.conflict).toBeGreaterThan(0);
    expect(JSON.stringify(content(notes.id))).toContain("First notes.");
    expect((await tree()).length).toBe(count - 1);
    expect((await boris.get(`/api/pages/${notes.id}`)).json().page.workspaceId).toBe(personal);
  });

  it("rechecks workspace authorization after asynchronous discovery", async () => {
    ws = (await boris.post("/api/workspaces", { name: "Synthetic" })).json().workspace.id;
    const editor = await inviteUser(app, boris, { name: "Editor", email: "editor@example.org", password: "editor-password" });
    await boris.put(`/api/workspaces/${ws}/members`, { userId: await editor.id(), role: "editor" });
    await runImport();
    const before = await tree();
    notion.addPage();
    const gate = notion.pauseSearch();
    try {
      expect((await editor.post("/api/import/notion", { workspaceId: ws })).statusCode).toBe(200);
      await gate.entered;
      await boris.put(`/api/workspaces/${ws}/members`, { userId: await editor.id(), role: "viewer" });
    } finally {
      gate.release();
    }
    const result = await waitImport();
    expect(result.job.report.notes.conflict).toBeGreaterThan(0);
    expect((await tree()).map((p) => p.id).sort()).toEqual(before.map((p) => p.id).sort());
  });

  it("refuses bad tokens and people outside the space", async () => {
    const bad = await boris.post("/api/import/notion", { workspaceId: ws, token: "secret_wrong" });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().code ?? bad.json().error).toBeDefined();
    expect((await boris.post("/api/import/notion", { workspaceId: ws })).statusCode).toBe(400);
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    expect((await alice.post("/api/import/notion", { workspaceId: ws, token: "secret_good_token" })).statusCode).toBe(404);
    expect((await alice.get(`/api/import/notion?workspaceId=${ws}`)).statusCode).toBe(404);
  });
});
