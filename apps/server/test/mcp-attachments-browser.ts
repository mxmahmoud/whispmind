import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import WebSocket from "ws";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDb } from "../src/db/index.js";
import { Client, setupAdmin } from "./helpers.js";
import { fakeNotion } from "./notion-fake.js";
import { attachments, notionLinks, notionPropertyLinks, notionViewLinks, pages } from "../src/db/schema.js";

async function eventually<T>(fn: () => Promise<T | undefined>, message: string): Promise<T> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const result = await fn();
    if (result !== undefined) return result;
    await sleep(200);
  }
  throw new Error(message);
}

// A long build version (release tag plus a full commit hash) must never widen the sidebar on a phone.
process.env.WHISPMIND_VERSION = "1.2.3-example.0123456789abcdef0123456789abcdef01234567";
const root = await fs.mkdtemp(path.join(os.tmpdir(), "whispmind-mcp-browser-"));
const dataDir = path.join(root, "data");
const notion = fakeNotion();
notion.enableViews(true);
const notionBase = await notion.start();

const config = loadConfig({
  APP_SECRET: "synthetic-browser-test-secret", APP_URL: "http://localhost:3000",
  DATA_DIR: dataDir, WEB_DIR: path.resolve(import.meta.dirname, "../../web/dist"),
  DEMO_PAGE: "false", UPDATE_CHECK: "false",
  NOTION_API_URL: notionBase, NOTION_REQUEST_INTERVAL: "0",
});
const dbFile = path.join(dataDir, "nootion.db");
let app = await buildApp({ db: openDb(dbFile), config });
let client: McpClient | undefined;
let browser: ReturnType<typeof spawn> | undefined;
let socket: WebSocket | undefined;
try {
  let base = await app.listen({ port: 0, host: "127.0.0.1" });
  const admin = await setupAdmin(app);
  const workspaceId = await admin.personalWorkspace();
  const bearer = (await admin.post("/api/tokens", { name: "Browser smoke", workspaceIds: [workspaceId], readOnly: false, expiresInDays: null })).json().token;
  async function connect() {
    const c = new McpClient({ name: "browser-smoke", version: "1.0.0" });
    await c.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { authorization: "Bearer " + bearer } } }));
    return c;
  }
  async function call(name: string, args: Record<string, unknown>) {
    const response = await client!.callTool({ name, arguments: args }) as { isError?: boolean; content: { text: string }[] };
    assert(!response.isError, name + " failed");
    return JSON.parse(response.content[0]!.text);
  }
  client = await connect();
  const database = await call("create_database", { spaceId: workspaceId, title: "Synthetic attachments", columns: [{ name: "Image", type: "file" }, { name: "Alternate", type: "file" }, { name: "Score", type: "number" }, { name: "Group", type: "text" }] });
  const title = database.columns.find((p: { type: string }) => p.type === "title").name;
  const row = await call("add_database_row", { databaseId: database.id, values: { [title]: "Synthetic row", Score: 10, Group: "A" } });
  const bytes = await fs.readFile(path.join(import.meta.dirname, "fixtures/invoice.png"));
  const attachment = await call("upload_attachment", { pageId: row.id, filename: "invoice.png", mimeType: "image/png", data: bytes.toString("base64") });
  await call("update_database_row", { databaseId: database.id, rowId: row.id, values: { Image: [{ id: attachment.id, name: attachment.filename }] } });
  const score = database.columns.find((p: { name: string }) => p.name === "Score").id;
  const group = database.columns.find((p: { name: string }) => p.name === "Group").id;
  const low = await call("add_database_row", { databaseId: database.id, values: { [title]: "Low score row", Score: 2, Group: "B" } });
  const filtered = await call("create_database_view", { databaseId: database.id, name: "High scores", type: "table" });
  await call("update_database_view", { databaseId: database.id, viewId: filtered.id, config: { filters: [{ propertyId: score, operator: "gt", value: 5 }] } });
  const gallery = await call("create_database_view", { databaseId: database.id, name: "Gallery", type: "gallery" });
  await call("update_database_view", { databaseId: database.id, viewId: gallery.id, config: { cardSize: "large", showPreview: true } });
  const fileGallery = await call("create_database_view", { databaseId: database.id, name: "File gallery", type: "gallery" });
  const imageProperty = database.columns.find((p: { name: string }) => p.name === "Image").id;
  await call("update_database_view", { databaseId: database.id, viewId: fileGallery.id, config: { previewPropertyId: imageProperty, cardSize: "large" } });
  const coverControl = await admin.patch(`/api/pages/${low.id}`, { cover: "gradient:ocean" });
  assert.equal(coverControl.statusCode, 200);
  const contentControl = await admin.put(`/api/pages/${row.id}/content`, { markdown: `![Legacy control](/api/attachments/${attachment.id})` });
  assert.equal(contentControl.statusCode, 200);
  const publicLink = (await admin.put(`/api/pages/${database.id}/public-link`, { includeSubpages: true })).json().link;
  const galleryHost = await call("create_page", { spaceId: workspaceId, title: "Synthetic gallery host" });
  const galleryA = await call("create_linked_database_view", { pageId: galleryHost.id, databaseId: database.id, linkId: "file-gallery-a", name: "Gallery A", type: "gallery", config: { previewPropertyId: imageProperty, cardSize: "small", filters: [{ propertyId: score, operator: "gt", value: 5 }] } });
  const galleryB = await call("create_linked_database_view", { pageId: galleryHost.id, databaseId: database.id, linkId: "file-gallery-b", name: "Gallery B", type: "gallery", config: { previewPropertyId: imageProperty, cardSize: "small", filters: [{ propertyId: score, operator: "gt", value: 5 }] } });
  const dashboard = await call("create_page", { spaceId: workspaceId, title: "Synthetic dashboard" });
  await call("append_database_chart", { pageId: dashboard.id, databaseId: database.id, viewId: filtered.id, kind: "bar", groupBy: group, measure: score });
  const publications = await call("create_database", { spaceId: workspaceId, title: "Synthetic publications", columns: [{ name: "Published", type: "date" }, { name: "Score", type: "number" }, { name: "Category", type: "text" }, { name: "Completed", type: "checkbox" }] });
  const pubTitle = publications.columns.find((p: { type: string }) => p.type === "title").name;
  const property = (name: string) => publications.columns.find((p: { name: string }) => p.name === name).id;
  const date = property("Published");
  const pubScore = property("Score");
  const category = property("Category");
  const completed = property("Completed");
  const today = new Date();
  const day = (d: Date) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const recent = await call("add_database_row", { databaseId: publications.id, values: { [pubTitle]: "Recent article", Published: { start: day(today) }, Score: 9, Category: "A" } });
  const earlier = await call("add_database_row", { databaseId: publications.id, values: { [pubTitle]: "Earlier article", Published: { start: day(yesterday) }, Score: 7, Category: "B" } });
  const omitted = await call("add_database_row", { databaseId: publications.id, values: { [pubTitle]: "Omitted article", Published: { start: day(today) }, Score: 1, Category: "B" } });
  const pubDashboard = await call("create_page", { spaceId: workspaceId, title: "Linked dashboard", markdown: "Editorial introduction.\n\nEditorial conclusion." });
  const linkedArgs = { pageId: pubDashboard.id, databaseId: publications.id };
  const pubOriginal = await call("list_database_views", { databaseId: publications.id });
  const empty = await call("list_linked_database_views", { pageId: pubDashboard.id });
  const table = await call("create_linked_database_view", { ...linkedArgs, linkId: "publications-table", name: "Latest", type: "table", placement: { index: 1, expectedRevision: empty.revision }, config: { filters: [{ propertyId: pubScore, operator: "gt", value: 5 }], sorts: [{ propertyId: date, direction: "desc" }], columns: [{ propertyId: pubScore, hidden: true }] } });
  await call("create_linked_database_view", { ...linkedArgs, linkId: "publications-calendar", name: "Publication dates", type: "calendar", config: { dateProperty: date, filters: [{ propertyId: pubScore, operator: "gt", value: 5 }] } });
  for (const [type, name, config] of [["board", "By category", { groupBy: category }], ["list", "Publication list", {}], ["gallery", "Publication gallery", { cardSize: "large" }], ["timeline", "Publication timeline", { dateProperty: date }]] as const) {
    await call("add_linked_database_view", { ...linkedArgs, linkId: "publications-table", requestId: type, type, name, config });
  }
  await call("update_linked_database_view", { ...linkedArgs, linkId: "publications-table", viewId: table.views[0].id, name: "Latest articles" });
  const expectedLinked = (await call("list_linked_database_views", { pageId: pubDashboard.id })).blocks;
  const widgetsPage = await call("create_page", { spaceId: workspaceId, title: "Synthetic widgets dashboard", markdown: "Widgets introduction.\n\nWidgets conclusion." });
  const eventsDb = await call("create_database", { spaceId: workspaceId, title: "Synthetic events", columns: [{ name: "Event date", type: "date" }] });
  const eventTitle = eventsDb.columns.find((p: { type: string }) => p.type === "title").name;
  const eventDate = eventsDb.columns.find((p: { name: string }) => p.name === "Event date").id;
  const eventRow = await call("add_database_row", { databaseId: eventsDb.id, values: { [eventTitle]: "Synthetic event", "Event date": { start: day(today) } } });
  const widgetView = await call("create_database_view", { databaseId: publications.id, name: "Widget filter", type: "table" });
  await call("update_database_view", { databaseId: publications.id, viewId: widgetView.id, config: { filters: [{ propertyId: pubScore, operator: "gt", value: 8 }], sorts: [{ propertyId: date, direction: "desc" }] } });
  const expectedPubViews = await call("list_database_views", { databaseId: publications.id });
  const widgetList = () => call("list_dashboard_widgets", { pageId: widgetsPage.id });
  const commonWidget = { databaseId: publications.id, viewId: widgetView.id };
  const sources = [{ databaseId: publications.id, propertyId: date, color: "blue" }, { databaseId: eventsDb.id, propertyId: eventDate, color: "red" }];
  const configs = [
    { kind: "databaseRows", ...commonWidget, limit: 5 },
    { kind: "progressBar", ...commonWidget, checkbox: completed, label: "Synthetic completion" },
    { kind: "chart", ...commonWidget, chartType: "donut", groupBy: category, measure: pubScore },
    { kind: "calendarBlock", sources, mode: "week" },
    { kind: "upcomingEvents", sources, days: 14 },
    { kind: "quoteOfDay", ...commonWidget, authorProp: null },
  ];
  const patches = [{ kind: "databaseRows", limit: 3 }, { kind: "progressBar", label: "Synthetic progress" }, { kind: "chart", chartType: "bar" }, { kind: "calendarBlock", mode: "month" }, { kind: "upcomingEvents", days: 7 }, { kind: "quoteOfDay", authorProp: category }];
  const widgetIds: string[] = [];
  for (const [i, configuration] of configs.entries()) {
    const expectedRevision = (await widgetList()).revision;
    const blockId = randomUUID();
    widgetIds.push(blockId);
    await call("create_dashboard_widget", { pageId: widgetsPage.id, blockId, expectedRevision, config: configuration, ...(i === 0 ? { placement: { index: 1, expectedRevision } } : {}) });
    await call("update_dashboard_widget", { pageId: widgetsPage.id, blockId, expectedRevision: (await widgetList()).revision, config: patches[i] });
  }
  const expectedWidgets = (await widgetList()).blocks;
  assert.equal(expectedWidgets.length, 6);
  const layoutPage = await call("create_page", { spaceId: workspaceId, title: "Synthetic native layout", markdown: "Keep layout introduction.\n\nKeep layout conclusion." });
  const layoutList = () => call("list_dashboard_layout", { pageId: layoutPage.id });
  const layoutIds = [randomUUID(), randomUUID()];
  const layoutGroupId = randomUUID();
  const layoutRevision = (await layoutList()).revision;
  await call("create_dashboard_column_group", { pageId: layoutPage.id, blockId: layoutGroupId, columnIds: layoutIds, widths: [0.6, 0.4], expectedRevision: layoutRevision, placement: { index: 1, expectedRevision: layoutRevision } });
  await call("create_linked_database_view", { pageId: layoutPage.id, databaseId: publications.id, linkId: "native-layout-table", name: "Layout articles", type: "table", placement: { parentColumnId: layoutIds[0], index: 1, expectedRevision: (await layoutList()).revision } });
  for (const [i, configuration] of configs.entries()) {
    const expectedRevision = (await layoutList()).revision;
    await call("create_dashboard_widget", { pageId: layoutPage.id, blockId: randomUUID(), expectedRevision, config: configuration, placement: { parentColumnId: layoutIds[1], index: i + 1, expectedRevision } });
  }
  const resizeLayout = async (widths: number[] | null) => call("resize_dashboard_column_group", {
    pageId: layoutPage.id, blockId: layoutGroupId, columnIds: layoutIds, expectedRevision: (await layoutList()).revision, widths,
  });
  await resizeLayout([0.65, 0.35]);
  const expectedLayout = await layoutList();
  const expectedLayoutLinked = await call("list_linked_database_views", { pageId: layoutPage.id });
  const expectedLayoutWidgets = await call("list_dashboard_widgets", { pageId: layoutPage.id });
  const minimalPage = await call("create_page", { spaceId: workspaceId, title: "Synthetic minimal columns", markdown: "Minimal editorial control." });
  const minimalList = () => call("list_dashboard_layout", { pageId: minimalPage.id });
  const minimalIds = [randomUUID(), randomUUID()];
  const minimalRevision = (await minimalList()).revision;
  await call("create_dashboard_column_group", { pageId: minimalPage.id, blockId: randomUUID(), columnIds: minimalIds, widths: [0.6, 0.4], expectedRevision: minimalRevision });
  const expectedMinimal = await minimalList();
  const nativeControl = await call("create_page", { spaceId: workspaceId, title: "Synthetic native editor control", markdown: "Native editorial control." });
  // Reuse the already-created numeric source and the existing server/browser
  // lifecycle. Only two databases and one row per level are needed.
  const nativePost = async (url: string, payload: Record<string, unknown>) => {
    const res = await admin.post(url, payload);
    assert.equal(res.statusCode, 200, res.body);
    return res.json();
  };
  const calcDb = async (title: string) => (await nativePost("/api/databases", { workspaceId, title })).database;
  const calcProp = async (databaseId: string, name: string, type: string, config: object) =>
    (await nativePost(`/api/databases/${databaseId}/properties`, { name, type, config })).property;
  const calcRow = async (databaseId: string, values: object) =>
    (await nativePost(`/api/databases/${databaseId}/rows`, { values })).row;
  const calcMiddle = await calcDb("Synthetic calculation group");
  const calcRoot = await calcDb("Synthetic calculation summary");
  const calcItems = await calcProp(calcMiddle.id, "Items", "relation", { databaseId: database.id });
  const calcSubtotal = await calcProp(calcMiddle.id, "Subtotal", "rollup", { relationPropertyId: calcItems.id, targetPropertyId: score, rollupFunction: "sum" });
  const calcWeighted = await calcProp(calcMiddle.id, "Weighted", "formula", { expression: 'prop("Subtotal") * 3' });
  const calcGroups = await calcProp(calcRoot.id, "Groups", "relation", { databaseId: calcMiddle.id });
  const calcTotal = await calcProp(calcRoot.id, "Total", "rollup", { relationPropertyId: calcGroups.id, targetPropertyId: calcWeighted.id, rollupFunction: "sum" });
  await calcProp(calcRoot.id, "Derived", "formula", { expression: 'prop("Total") + 1' });
  const goal = await calcProp(calcRoot.id, "Goal", "number", {});
  const completion = await calcProp(calcRoot.id, "Completion", "formula", { expression: 'prop("Total") / prop("Goal")' });
  const signed = await calcProp(database.id, "Signed", "formula", { expression: 'prop("Score") - 5' });
  const computedGroup = await calcProp(database.id, "Computed group", "formula", { expression: 'prop("Score") > 5' });
  const calcGroup = await calcRow(calcMiddle.id, { [calcItems.id]: [row.id] });
  const calcParent = await calcRow(calcRoot.id, { [calcRoot.properties[0].id]: "Calculation row", [calcGroups.id]: [calcGroup.id], [goal.id]: 60 });
  const calcDashboard = await call("create_page", { spaceId: workspaceId, title: "Synthetic calculated visualization", markdown: "Calculated visualization control." });
  const calcWidgetList = () => call("list_dashboard_widgets", { pageId: calcDashboard.id });
  const calcConfigs = [
    { kind: "chart", databaseId: calcRoot.id, groupBy: calcRoot.properties[0].id, measure: calcTotal.id, chartType: "bar" },
    { kind: "chart", databaseId: database.id, groupBy: computedGroup.id, measure: signed.id, chartType: "column" },
    { kind: "chart", databaseId: database.id, groupBy: computedGroup.id, measure: signed.id, chartType: "line" },
    { kind: "chart", databaseId: database.id, groupBy: computedGroup.id, measure: signed.id, chartType: "donut" },
    { kind: "progressBar", databaseId: calcRoot.id, calculation: { propertyId: completion.id, unit: "ratio" }, label: "Computed completion" },
  ];
  for (const config of calcConfigs) {
    await call("create_dashboard_widget", { pageId: calcDashboard.id, blockId: randomUUID(), expectedRevision: (await calcWidgetList()).revision, config });
  }
  const expectedCalcWidgets = (await calcWidgetList()).blocks;
  const assertCalculation = async (expected: number) => {
    const values = (await call("query_database", { databaseId: calcRoot.id })).rows.find((r: { id: string }) => r.id === calcParent.id).values;
    assert.deepEqual(values.Total, { kind: "number", value: expected });
    assert.deepEqual(values.Derived, { kind: "number", value: expected + 1 });
  };
  assert.ok(calcSubtotal.id);
  await assertCalculation(30);
  const cookie = admin.cookie;
  await client.close();
  client = undefined;
  await app.close();
  app.db.$client.close();
  app = await buildApp({ db: openDb(dbFile), config });
  base = await app.listen({ port: 0, host: "127.0.0.1" });
  const activeEventStreams = new Set<object>();
  app.server.on("request", (req, res) => {
    if (req.url !== "/api/events") return;
    activeEventStreams.add(res);
    res.once("close", () => activeEventStreams.delete(res));
  });
  client = await connect();
  const result = await call("download_attachment", { attachmentId: attachment.id });
  assert.equal(result.total, bytes.length);
  assert.equal(result.nextOffset, null);
  assert.equal(result.sha256, createHash("sha256").update(bytes).digest("hex"));
  assert.deepEqual(Buffer.from(result.data, "base64"), bytes);
  const rows = await call("query_database", { databaseId: database.id });
  assert.deepEqual(rows.rows.find((r: { id: string }) => r.id === row.id).values.Image, ["invoice.png"]);
  console.log("MCP attachment and row association survived database/server restart.");
  await assertCalculation(30);
  console.log("Nested native rollup and formula recomputed after database/server restart.");
  assert.deepEqual((await calcWidgetList()).blocks, expectedCalcWidgets);
  console.log("Calculated chart and progress configurations survived restart.");
  assert.deepEqual((await call("list_linked_database_views", { pageId: pubDashboard.id })).blocks, expectedLinked);
  assert.deepEqual(await call("list_database_views", { databaseId: publications.id }), expectedPubViews);
  assert.deepEqual(expectedPubViews.filter((v: { id: string }) => v.id !== widgetView.id), pubOriginal);
  assert.deepEqual((await widgetList()).blocks, expectedWidgets);
  console.log("All six native widget identities and configurations survived database/server restart.");
  console.log("Linked block identities and independent local tabs survived database/server restart.");
  assert.deepEqual(await layoutList(), expectedLayout);
  assert.deepEqual(await call("list_linked_database_views", { pageId: layoutPage.id }), expectedLayoutLinked);
  assert.deepEqual(await call("list_dashboard_widgets", { pageId: layoutPage.id }), expectedLayoutWidgets);
  console.log("Native layout, nested linked view and all six nested widgets survived restart.");

  let seq = 0;
  async function cdp(method: string, params: Record<string, unknown> = {}) {
    const id = ++seq;
    return new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => { socket!.off("message", handler); reject(new Error(method + " timed out")); }, 10_000);
      function handler(raw: WebSocket.RawData) {
        const reply = JSON.parse(raw.toString());
        if (reply.id !== id) return;
        clearTimeout(timer);
        socket!.off("message", handler);
        if (reply.error) reject(new Error(method + " failed"));
        else resolve(reply.result);
      }
      socket!.on("message", handler);
      socket!.send(JSON.stringify({ id, method, params }));
    });
  }
  const layoutExceptions: string[] = [];
  const browserNetwork: string[] = [];
  const browserRequests = new Map<string, string>();
  const pendingRequests = new Map<string, string>();
  const loadedFrames = new Set<string>();
  async function startBrowser(name: string) {
    const profile = path.join(root, name);
    layoutExceptions.length = 0;
    browserNetwork.length = 0;
    browserRequests.clear();
    pendingRequests.clear();
    loadedFrames.clear();
    browser = spawn(process.env.CHROME_BIN ?? "google-chrome", ["--headless", "--window-size=1280,900", "--no-sandbox", "--disable-dev-shm-usage", "--disable-background-networking", "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank"], { stdio: "ignore" });
    browser.on("error", () => {});
    const port = await eventually(async () => {
    try { return (await fs.readFile(path.join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0]; } catch { return undefined; }
  }, "Chrome did not start");
      const targets = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json() as { type: string; webSocketDebuggerUrl: string }[];
  const target = targets.find((t) => t.type === "page");
    assert(target, "Chrome page missing");
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await once(socket, "open");
    socket!.on("message", raw => {
    const event = JSON.parse(raw.toString()), p = event.params;
    if (event.method === "Page.lifecycleEvent" && p.name === "load") loadedFrames.add(p.loaderId);
    if (event.method === "Runtime.exceptionThrown") {
      const details = p.exceptionDetails;
      layoutExceptions.push(String(details.exception?.description ?? details.text ?? "Unknown client exception").slice(0, 1200));
    }
    if (event.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(p.type)) {
      layoutExceptions.push(p.args.map((a: { value?: unknown; description?: string }) => String(a.description ?? a.value ?? "")).join(" ").slice(0, 1200));
    }
    if (event.method === "Network.requestWillBeSent") {
      const url = new URL(p.request.url);
      if (url.origin === base && url.pathname.startsWith("/api/")) { browserRequests.set(p.requestId, url.pathname); pendingRequests.set(p.requestId, url.pathname); }
    }
    if (event.method === "Network.responseReceived" && browserRequests.has(p.requestId)) browserNetwork.push(p.response.status + " " + browserRequests.get(p.requestId));
    if (event.method === "Network.loadingFailed" && browserRequests.has(p.requestId)) browserNetwork.push(p.errorText + " " + browserRequests.get(p.requestId));
    if (event.method === "Network.loadingFailed" || event.method === "Network.loadingFinished") pendingRequests.delete(p.requestId);
    if (event.method === "Network.webSocketHandshakeResponseReceived") browserNetwork.push("WebSocket " + p.response.status);
    if (event.method === "Network.webSocketFrameError") browserNetwork.push("WebSocket error: " + p.errorMessage);
  });
  await cdp("Runtime.enable");
  await cdp("Network.enable");
  await cdp("Page.enable");
  await cdp("Page.setLifecycleEventsEnabled", { enabled: true });
  const eq = cookie.indexOf("=");
  assert(eq > 0, "Session cookie missing");
  const set = await cdp("Network.setCookie", { name: cookie.slice(0, eq), value: cookie.slice(eq + 1), url: base, path: "/" });
  assert(set.success, "Browser authentication cookie rejected");
  }

  async function stopBrowser() {
    socket?.close();
    socket = undefined;
    if (browser && browser.exitCode === null && browser.signalCode === null) {
      const exited = once(browser, "exit");
      browser.kill("SIGTERM");
      await Promise.race([exited, sleep(3000)]);
      if (browser.exitCode === null && browser.signalCode === null) {
        browser.kill("SIGKILL");
        await exited;
      }
    }
    browser = undefined;
    await eventually(async () => activeEventStreams.size === 0 ? true : undefined, "Previous browser event streams did not close");
  }
  await startBrowser("chrome-existing");
  // Bind each assertion to the new document, not a stale DOM from an asynchronous reload.
  async function navigate(url: string) {
    const navigation = await cdp("Page.navigate", { url });
    assert(!navigation.errorText && navigation.loaderId, "Navigation failed: " + navigation.errorText);
    await eventually(async () => loadedFrames.has(navigation.loaderId) ? true : undefined, "New document did not load");
    return navigation;
  }
  async function reload() {
    const before = (await cdp("Page.getFrameTree")).frameTree.frame.loaderId;
    await cdp("Page.reload");
    await eventually(async () => {
      const current = (await cdp("Page.getFrameTree")).frameTree.frame.loaderId;
      return current !== before && loadedFrames.has(current) ? true : undefined;
    }, "Reloaded document did not load");
  }
  await navigate(base + "/page/" + database.id);
  const href = "/api/attachments/" + attachment.id;
  async function visible(expression: string) {
    return eventually(async () => {
      try {
        const result = await cdp("Runtime.evaluate", { expression, returnByValue: true });
        return result.result.value === true ? true : undefined;
      } catch { return undefined; }
    }, "Expected browser rendering was not observed: " + expression);
  }
  async function editorReady(pageId: string, text: string) {
    try {
      await visible("location.pathname === " + JSON.stringify("/page/" + pageId) + " && !!document.querySelector('.whispmind-content') && document.querySelector('.whispmind-content').textContent.includes(" + JSON.stringify(text) + ")");
    } catch (error) {
      const state = await cdp("Runtime.evaluate", { expression: "({path:location.pathname, ready:document.readyState, online:navigator.onLine, editorCount:document.querySelectorAll('.whispmind-content').length, body:document.body?.innerText.slice(0,700)})", returnByValue: true });
      console.log("Synthetic editor state:", JSON.stringify(state.result.value));
      console.log("Synthetic browser errors:", JSON.stringify(layoutExceptions.slice(-10)));
      console.log("Synthetic browser network:", JSON.stringify(browserNetwork.slice(-40)));
      console.log("Synthetic pending API requests:", JSON.stringify([...pendingRequests.values()].slice(-30)));
      throw error;
    }
  }
  await visible("Array.from(document.querySelectorAll('a')).some(a => a.getAttribute('href') === " + JSON.stringify(href) + " && a.textContent.includes('invoice.png') && a.getBoundingClientRect().width > 0)");
  await navigate(base + href);
  await visible("Array.from(document.images).some(i => i.complete && i.naturalWidth > 0 && i.naturalHeight > 0 && i.getBoundingClientRect().width > 0)");
  console.log("Chromium rendered the native file cell and decoded the original PNG.");
  await navigate(base + "/page/" + database.id);
  async function selectTab(name: string) {
    await visible("(() => { const t = Array.from(document.querySelectorAll('[role=tab]')).find(t => t.textContent.trim() === " + JSON.stringify(name) + "); if (!t) return false; if (t.getAttribute('aria-selected') !== 'true') t.click(); return true; })()");
  }
  await selectTab("High scores");
  const highSelector = '[data-row-id="' + row.id + '"]';
  const lowSelector = '[data-row-id="' + low.id + '"]';
  await visible("!!document.querySelector(" + JSON.stringify(highSelector) + ") && !document.querySelector(" + JSON.stringify(lowSelector) + ")");
  await selectTab("Gallery");
  await visible("!!document.querySelector('[data-card-size=large] article[aria-label=\"Synthetic row\"] [data-preview]') && !!document.querySelector('[data-card-size=large] article[aria-label=\"Low score row\"]')");
  await visible("(() => { const i = document.querySelector('article[aria-label=\\\"Synthetic row\\\"] [data-preview] img'); const g = document.querySelector('article[aria-label=\\\"Low score row\\\"] [data-preview] div[style]'); return !!i && i.complete && i.naturalWidth > 0 && !!g && g.style.background.includes('gradient'); })()");
  await selectTab("File gallery");
  const fileCard = 'article[aria-label="Synthetic row"] [data-preview] img';
  const rendered = "(() => { const i = document.querySelector(" + JSON.stringify(fileCard) + "); return !!i && i.src.startsWith('blob:') && i.complete && i.naturalWidth > 0 && i.naturalHeight > 0 && i.getBoundingClientRect().width > 0; })()";
  await visible(rendered);
  const pixels = await cdp("Runtime.evaluate", { expression: "(async () => { const i = document.querySelector(" + JSON.stringify(fileCard) + "); const original = new Image(); original.src = " + JSON.stringify(href) + "; await original.decode(); const raster = x => { const c = document.createElement('canvas'); c.width=x.naturalWidth; c.height=x.naturalHeight; c.getContext('2d').drawImage(x,0,0); return c.toDataURL(); }; return raster(i) === raster(original); })()", awaitPromise: true, returnByValue: true });
  assert.equal(pixels.result.value, true, "Card pixels differ from the original");
  await visible("!document.querySelector('article[aria-label=\"Low score row\"] [data-preview] img')");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
  await visible(rendered);
  await cdp("Emulation.clearDeviceMetricsOverride");
  await visible("!!navigator.serviceWorker.controller");
  const previewCount = browserNetwork.filter(e => e.startsWith("200 ") && e.endsWith("/preview")).length;
  assert(previewCount > 0, "No native preview response observed");
  await cdp("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await visible("!navigator.onLine && !document.querySelector(" + JSON.stringify(fileCard) + ")");
  await cdp("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await reload();
  await selectTab("File gallery");
  await visible(rendered);
  const cached = await cdp("Runtime.evaluate", { expression: "(async () => { for (const name of await caches.keys()) { const cache = await caches.open(name); if ((await cache.keys()).some(req => new URL(req.url).pathname.endsWith('/preview'))) return true; } return false; })()", awaitPromise: true, returnByValue: true });
  assert.equal(cached.result.value, false, "PWA stored a private preview");
  const publicBefore = browserNetwork.filter(e => e.endsWith("/preview")).length;
  await navigate(base + "/p/" + publicLink.token);
  await selectTab("File gallery");
  await visible("!!document.querySelector('article[aria-label=\"Synthetic row\"] [data-file-preview-unavailable]') && !document.querySelector('[data-file-preview]')");
  assert.equal(browserNetwork.filter(e => e.endsWith("/preview")).length, publicBefore, "Public gallery made a private preview request");
  console.log("Gallery original bytes:", bytes.length, "successful visible preview requests:", browserNetwork.filter(e => e.startsWith("200 ") && e.endsWith("/preview")).length);
  await navigate(base + "/page/" + galleryHost.id);
  await visible("document.querySelectorAll('[data-linked-view]').length === 2");
  for (let index = 0; index < 2; index++) {
    await visible("(() => { const b = document.querySelectorAll('[data-linked-view]')[" + index + "]; const i = b?.querySelector('img[data-file-preview]'); if (!i) b?.scrollIntoView({block:'center'}); return !!i && i.complete && i.naturalWidth > 0; })()");
  }
  const galleryPaths = [galleryA.views[0].id, galleryB.views[0].id].map(id => "/api/databases/" + database.id + "/views/" + id + "/rows/" + row.id + "/preview");
  const galleryCounts = galleryPaths.map(p => browserNetwork.filter(e => e === "200 " + p).length);
  assert(galleryCounts.every(n => n >= 1), "Both independent linked galleries must load their scoped original");
  console.log("Two linked galleries: successful original requests", galleryCounts.join(","), "original bytes", galleryCounts.reduce((a,b)=>a+b,0)*bytes.length);

  // Hold a real network response while leaving the gallery. The late response must not mount.
  let paused: string | undefined;
  const hold = (raw: WebSocket.RawData) => {
    const event = JSON.parse(raw.toString());
    if (event.method === "Fetch.requestPaused") paused = event.params.requestId;
  };
  socket!.on("message", hold);
  await cdp("Fetch.enable", { patterns: [{ urlPattern: "*/views/*/rows/*/preview?*", requestStage: "Response" }] });
  try {
    await navigate(base + "/page/" + database.id);
    await selectTab("File gallery");
    await eventually(async () => paused, "No delayed native preview response");
    await selectTab("Gallery");
    await visible("!!document.querySelector('[data-preview] img:not([data-file-preview])') && !document.querySelector('[data-file-preview]')");
  } finally {
    await cdp("Fetch.disable");
    socket!.off("message", hold);
  }
  await visible("!!document.querySelector('[data-preview] img:not([data-file-preview])') && !document.querySelector('[data-file-preview]')");
  const alternate = database.columns.find((p: { name: string }) => p.name === "Alternate").id;
  await call("update_database_view", { databaseId: database.id, viewId: fileGallery.id, config: { previewPropertyId: alternate } });
  await reload();
  await selectTab("File gallery");
  await visible("!!document.querySelector('article[aria-label=\\\"Synthetic row\\\"] [data-file-preview-unavailable]') && !document.querySelector('[data-file-preview]')");
  await call("update_database_view", { databaseId: database.id, viewId: fileGallery.id, config: { previewPropertyId: null } });
  await reload();
  await selectTab("File gallery");
  await visible("!!document.querySelector('[data-preview] img:not([data-file-preview])')");
  await call("update_database_view", { databaseId: database.id, viewId: fileGallery.id, config: { previewPropertyId: imageProperty, showPreview: false } });
  await reload();
  await selectTab("File gallery");
  await visible("!!document.querySelector('article[aria-label=\\\"Synthetic row\\\"]') && !document.querySelector('[data-preview]')");
  await call("update_database_view", { databaseId: database.id, viewId: fileGallery.id, config: { showPreview: true } });
  await reload();
  await selectTab("File gallery");
  await visible(rendered);
  console.log("Chromium verified linked gallery request costs, obsolete-response discard, source change, reset and preview suppression.");

  // Close the gallery scenario\'s event streams and paused network work before the existing dashboard scenarios.
  await stopBrowser();
  await startBrowser("chrome-dashboards-after-gallery");
  await navigate(base + "/page/" + dashboard.id);
  await visible("(() => { const c = document.querySelector('[data-chart=bar]'); return !!c && /A/.test(c.textContent) && /10/.test(c.textContent) && !/B/.test(c.textContent); })()");
  await call("update_database_row", { databaseId: database.id, rowId: row.id, values: { Score: 13 } });
  await reload();
  await visible("(() => { const c = document.querySelector('[data-chart=bar]'); return !!c && /A/.test(c.textContent) && /13/.test(c.textContent); })()");
  console.log("Chromium verified filtered table, gallery layout and recalculated native chart.");
  await navigate(base + "/page/" + pubDashboard.id);
  await visible("(() => { const blocks = document.querySelectorAll('[data-linked-view]'); return blocks.length === 2 && document.body.textContent.includes('Editorial introduction.') && document.body.textContent.includes('Editorial conclusion.'); })()");
  const firstLinked = "document.querySelectorAll('[data-linked-view]')[0]";
  const secondLinked = "document.querySelectorAll('[data-linked-view]')[1]";
  await visible("(() => { const b = " + firstLinked + "; const ids = [...b.querySelectorAll('[data-row-id]')].map(e => e.getAttribute('data-row-id')); return ids.indexOf(" + JSON.stringify(recent.id) + ") >= 0 && ids.indexOf(" + JSON.stringify(earlier.id) + ") > ids.indexOf(" + JSON.stringify(recent.id) + ") && !ids.includes(" + JSON.stringify(omitted.id) + "); })()");
  await visible("(() => { const b = " + secondLinked + "; const ids = [...b.querySelectorAll('[role=grid] [data-row]')].map(e => e.getAttribute('data-row')); return ids.includes(" + JSON.stringify(recent.id) + ") && !ids.includes(" + JSON.stringify(omitted.id) + "); })()");
  async function linkedTab(name: string) {
    await visible("(() => { const b = " + firstLinked + "; const t = Array.from(b.querySelectorAll('[role=tab]')).find(t => t.textContent.trim() === " + JSON.stringify(name) + "); if (!t) return false; if (t.getAttribute('aria-selected') !== 'true') { t.click(); return false; } return true; })()");
  }
  async function linkedHas(selector: string) {
    await visible("!!(" + firstLinked + ").querySelector(" + JSON.stringify(selector) + ")");
    console.log("Verified linked view selector: " + selector);
  }
  await linkedTab("By category");
  await linkedHas('section article[aria-label="Recent article"]');
  // On a phone, the board and its view tools scroll inside their own strips; the page itself never scrolls sideways.
  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await visible("(() => { const m = document.querySelector('main'); return !!m && innerWidth === 390 && !!(" + firstLinked + ").querySelector('section article') && document.documentElement.scrollWidth <= innerWidth && m.scrollWidth <= m.clientWidth; })()");
  // The sidebar drawer does not scroll sideways either, whatever the length of the build version in its footer.
  await visible("(() => { const a = document.querySelector('aside'); const v = a && a.querySelector('[data-version]'); return !!v && v.textContent.length > 40 && a.scrollWidth <= a.clientWidth && v.getBoundingClientRect().right <= a.getBoundingClientRect().right; })()");
  await cdp("Emulation.clearDeviceMetricsOverride");
  console.log("Chromium verified that a page with a linked board view does not scroll horizontally on a phone.");
  await linkedTab("Publication list");
  await linkedHas('ul li[aria-label="Recent article"]');
  await linkedTab("Publication gallery");
  await linkedHas('[data-card-size=large] article[aria-label="Recent article"]');
  await linkedTab("Publication timeline");
  await linkedHas('[data-timeline] [data-row="' + recent.id + '"]');
  console.log("Chromium verified all six native linked view types, source sharing, local filters, date configuration and editorial preservation.");
  // Separate source/view correctness from browser transport or mounting failures.
  const widgetSource = await call("query_database", { databaseId: publications.id, viewId: widgetView.id });
  assert.deepEqual(widgetSource.rows.map((r: { id: string }) => r.id), [recent.id]);
  await navigate(base + "/page/" + widgetsPage.id);
  try {
    await visible("(() => { const w = document.querySelector('[data-widget=rows]'); return !!w && w.textContent.includes('Recent article') && !w.textContent.includes('Omitted article') && !w.textContent.includes('Earlier article'); })()");
  } catch (error) {
    const state = await cdp("Runtime.evaluate", { expression: "({path:location.pathname, ready:document.readyState, editorCount:document.querySelectorAll('.whispmind-content').length, widget:document.querySelector('[data-widget=rows]')?.textContent, body:document.body?.innerText.slice(0,500)})", returnByValue: true });
    console.log("Synthetic rows widget state:", JSON.stringify(state.result.value));
    console.log("Synthetic rows widget errors:", JSON.stringify(layoutExceptions.slice(-10)));
    console.log("Synthetic rows widget network:", JSON.stringify(browserNetwork.slice(-40)));
    console.log("Synthetic rows widget pending:", JSON.stringify([...pendingRequests.values()].slice(-30)), "active event streams:", activeEventStreams.size);
    throw error;
  }
  await visible("!!document.querySelector('[data-widget=progress] [data-progress=\"0\"]')");
  await visible("(() => { const c = document.querySelector('[data-chart=bar]'); return !!c && /A/.test(c.textContent) && /9/.test(c.textContent); })()");
  const recentSelector = "[data-row=\"" + recent.id + "\"]";
  const eventSelector = "[data-row=\"" + eventRow.id + "\"]";
  for (const selector of ["[data-calendar-block]", "[data-widget=upcoming]"]) {
    await visible("!!document.querySelector(" + JSON.stringify(selector + " " + recentSelector) + ") && !!document.querySelector(" + JSON.stringify(selector + " " + eventSelector) + ")");
  }
  await visible("(() => { const q = document.querySelector('[data-widget=quote] [data-quote]'); return !!q && q.textContent.includes('Recent article') && q.querySelector('figcaption')?.textContent.includes('A'); })()");
  await visible("document.body.textContent.includes('Widgets introduction.') && document.body.textContent.includes('Widgets conclusion.')");
  // Exercise an attribute-only update while the native editor is open.
  await call("update_dashboard_widget", { pageId: widgetsPage.id, blockId: widgetIds[1], expectedRevision: (await widgetList()).revision, config: { kind: "progressBar", label: "Live widget edit" } });
  await visible("document.querySelector('[data-widget=progress]')?.textContent.includes('Live widget edit') === true");
  await call("update_database_row", { databaseId: publications.id, rowId: recent.id, values: { Completed: true, Score: 11 } });
  await reload();
  await visible("!!document.querySelector('[data-widget=progress] [data-progress=\"100\"]')");
  await visible("(() => { const c = document.querySelector('[data-chart=bar]'); return !!c && /11/.test(c.textContent); })()");
  console.log("Chromium verified all six database-backed native widgets, two calendar sources, filtered rendering, targeted live edit and recalculation.");
  // The preceding independent attachment/widget scenarios have used several full CDP navigations.
  // Isolate the native layout scenario in a fresh browser HTTP connection pool, retaining the same persisted server.
  // Never disable the live event stream, service worker, schema initialization or collaborative transport.
  console.log("Active event streams before browser isolation:", activeEventStreams.size, "CDP pending event requests:", [...pendingRequests.values()].filter(p => p === "/api/events").length);
  await stopBrowser();
  console.log("Previous browser event streams closed:", activeEventStreams.size);
  await startBrowser("chrome-layout");
  // A plain page is the negative control: no MCP layout is involved in mounting its editor.
  await navigate(base + "/page/" + nativeControl.id);
  await editorReady(nativeControl.id, "Native editorial control.");
  await visible("(() => { const editor = document.querySelector('.whispmind-content')?.editor; if (!editor) return false; editor.commands.focus('end'); return editor.commands.insertColumns(2); })()");
  await eventually(async () => (await call("list_dashboard_layout", { pageId: nativeControl.id })).blocks.filter((b: { kind: string }) => b.kind === "column").length === 2 ? true : undefined, "Native editor column command did not synchronize");
  await reload();
  await editorReady(nativeControl.id, "Native editorial control.");
  await visible("document.querySelectorAll('.whispmind-content [data-columns] > [data-column]').length === 2");
  console.log("Plain control and native editor columns rendered after navigation and reload.");
  // Isolate empty MCP columns from the fully populated dashboard.
  await navigate(base + "/page/" + minimalPage.id);
  await editorReady(minimalPage.id, "Minimal editorial control.");
  await visible("document.querySelectorAll('.whispmind-content [data-columns] > [data-column]').length === 2");
  assert.deepEqual((await minimalList()).blocks.filter((b: { kind: string }) => b.kind === "column"), expectedMinimal.blocks.filter((b: { kind: string }) => b.kind === "column"));
  console.log("Minimal MCP columns rendered with preserved identities.");
  const layoutNavigation = await navigate(base + "/page/" + layoutPage.id);
  assert(!layoutNavigation.errorText, "Native layout page navigation failed: " + layoutNavigation.errorText);
  await editorReady(layoutPage.id, "Keep layout introduction.");
  const layoutSelector = ".whispmind-content [data-columns]";
  const layoutMetrics = `(() => {
    const group = document.querySelector(${JSON.stringify(layoutSelector)});
    if (!group) return { viewport: innerWidth, groups: document.querySelectorAll('[data-columns]').length, editors: document.querySelectorAll('.whispmind-content').length, readyState: document.readyState, title: document.title, syntheticPageText: document.body?.innerText.slice(0, 500) };
    const children = [...group.querySelectorAll(':scope > [data-column]')];
    const style = getComputedStyle(group);
    return { viewport: innerWidth, display: style.display, tracks: style.gridTemplateColumns, flow: style.gridAutoFlow,
      widths: children.map(c => c.getAttribute('data-width')),
      rects: children.map(c => { const r = c.getBoundingClientRect(); return { x:r.x,y:r.y,width:r.width,bottom:r.bottom }; }) };
  })()`;
  const layoutGeometry = `(() => { const m = ${layoutMetrics}; if (m.display !== 'grid' || m.rects?.length !== 2) return false; const [a,b] = m.rects; return a.width > b.width && b.x > a.x && Math.abs(a.y-b.y)<3 && Math.abs(a.width/(a.width+b.width)-0.65)<0.05 && m.widths[0] === '0.65' && m.widths[1] === '0.35'; })()`;
  async function checkLayout(expression: string) {
    try { await visible(expression); }
    catch (error) {
      const diagnostic = await cdp("Runtime.evaluate", { expression: layoutMetrics, returnByValue: true });
      console.log("Synthetic native column geometry:", JSON.stringify(diagnostic.result.value));
      console.log("Synthetic layout client exceptions:", JSON.stringify(layoutExceptions.slice(-10)));
      console.log("Synthetic browser network:", JSON.stringify(browserNetwork.slice(-40)));
      throw error;
    }
  }
  await checkLayout(layoutGeometry);
  await visible("!!document.querySelector('.columns > .column [data-linked-view]') && !!document.querySelector('.columns > .column [data-widget=rows]') && !!document.querySelector('.columns > .column [data-widget=progress]') && !!document.querySelector('.columns > .column [data-chart=donut]') && !!document.querySelector('.columns > .column [data-calendar-block]') && !!document.querySelector('.columns > .column [data-widget=upcoming]') && !!document.querySelector('.columns > .column [data-widget=quote]') && document.body.textContent.includes('Keep layout introduction.') && document.body.textContent.includes('Keep layout conclusion.')");
  const liveRevision = (await layoutList()).revision;
  await call("create_linked_database_view", { pageId: layoutPage.id, databaseId: publications.id, linkId: "layout-live-insertion", name: "Live layout insertion", type: "list", placement: { parentColumnId: layoutIds[0], index: 2, expectedRevision: liveRevision } });
  await visible("document.querySelectorAll('.columns > .column [data-linked-view]').length === 2");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
  await checkLayout(`(() => { const m = ${layoutMetrics}; if (m.display !== 'grid' || m.rects?.length !== 2) return false; const [a,b] = m.rects; return m.viewport < 640 && Math.abs(a.x-b.x)<3 && b.y>=a.bottom; })()`);
  await cdp("Emulation.clearDeviceMetricsOverride");
  await checkLayout(layoutGeometry);
  const linkedAfterInsert = (await call("list_linked_database_views", { pageId: layoutPage.id })).blocks;
  const widgetsAfterInsert = (await call("list_dashboard_widgets", { pageId: layoutPage.id })).blocks;
  await resizeLayout([0.35, 0.65]);
  await checkLayout(`(() => { const m = ${layoutMetrics}; if (m.rects?.length !== 2) return false; const [a,b] = m.rects; return b.width > a.width && b.x > a.x && Math.abs(a.width/(a.width+b.width)-0.35)<0.05 && m.widths[0] === '0.35' && m.widths[1] === '0.65'; })()`);
  await reload();
  await editorReady(layoutPage.id, "Keep layout introduction.");
  await checkLayout(`(() => { const m = ${layoutMetrics}; return m.widths?.[0] === '0.35' && m.widths?.[1] === '0.65'; })()`);
  await resizeLayout(null);
  await checkLayout(`(() => { const m = ${layoutMetrics}; if (m.rects?.length !== 2) return false; const [a,b] = m.rects; return b.x > a.x && Math.abs(a.width/(a.width+b.width)-0.5)<0.05 && m.widths.every(w => w === null); })()`);
  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
  await checkLayout(`(() => { const m = ${layoutMetrics}; if (m.rects?.length !== 2) return false; const [a,b] = m.rects; return m.viewport < 640 && Math.abs(a.x-b.x)<3 && b.y>=a.bottom; })()`);
  await cdp("Emulation.clearDeviceMetricsOverride");
  assert.deepEqual((await call("list_linked_database_views", { pageId: layoutPage.id })).blocks, linkedAfterInsert);
  assert.deepEqual((await call("list_dashboard_widgets", { pageId: layoutPage.id })).blocks, widgetsAfterInsert);
  console.log("Chromium verified native column shares, in-place resize/reset, mobile stacking, all nested dashboard blocks and live insertion.");
  await stopBrowser();
  await startBrowser("chrome-invalid-view");
  await navigate(base + "/page/" + widgetsPage.id);
  await editorReady(widgetsPage.id, "Widgets introduction.");
  // A later deletion must not silently switch a configured widget to the default view.
  const deletedView = await app.inject({ method: "DELETE", url: "/api/databases/" + publications.id + "/views/" + widgetView.id, headers: { cookie } });
  assert.equal(deletedView.statusCode, 200, deletedView.body);
  await reload();
  await visible("document.querySelectorAll('[data-widget-invalid-view]').length === 4 && !document.querySelector('[data-widget=rows] [data-row]') && !document.querySelector('[data-chart=bar]') && !document.querySelector('[data-progress]') && !document.querySelector('[data-quote]')");
  assert.equal((await widgetList()).blocks.filter((b: { valid: boolean }) => !b.valid).length, 4);
  console.log("Deleted explicit ordinary view fails closed in all four widgets and MCP discovery.");

  // Reuse the final, isolated browser pool for the independent calculation scenario.
  await navigate(base + "/page/" + calcRoot.id);
  const calculationSelector = JSON.stringify('[data-row-id="' + calcParent.id + '"]');
  const calculationVisible = (value: number) => visible("(() => { const r = document.querySelector(" + calculationSelector + "); return !!r && ["
    + value + "," + (value + 1) + "].every(v => [...r.querySelectorAll('div,span')].some(e => e.textContent.trim() === String(v) && e.getBoundingClientRect().width > 0)); })()");
  await calculationVisible(39);
  await call("update_database_row", { databaseId: database.id, rowId: row.id, values: { Score: 14 } });
  // The open database's existing conditional polling observes the second-hop update.
  await calculationVisible(42);
  await assertCalculation(42);
  console.log("Chromium and MCP verified the same nested calculations after a second-hop source edit.");

  await navigate(base + "/page/" + calcDashboard.id);
  const has = (selector: string) => "!!document.querySelector(" + JSON.stringify(selector) + ")";
  const visual = (total: number, progress: number) => visible(
    has(`[data-chart=bar] [data-chart-value="${total}"]`) + " && " + has(`[data-widget=progress] [data-progress="${progress}"]`)
  );
  await visual(42, 70);
  await visible(`(() => { const c = document.querySelector("[data-chart=column]"); const n = c?.querySelector('[data-chart-value="-3"]'); const p = c?.querySelector('[data-chart-value="9"]'); const zero = c?.querySelector("[data-chart-zero]"); return !!n && !!p && !!zero && Number(n.getAttribute("height")) > 0 && Number(p.getAttribute("height")) > 0 && Math.abs(Number(n.getAttribute("y")) - Number(zero.getAttribute("y1"))) < 0.1 && Number(p.getAttribute("y")) < Number(zero.getAttribute("y1")); })()`);
  await visible(`(() => { const c = document.querySelector("[data-chart=line]"); const n = c?.querySelector('[data-chart-value="-3"]'); const p = c?.querySelector('[data-chart-value="9"]'); const z = c?.querySelector("[data-chart-zero]"); return !!n && !!p && !!z && Number(n.getAttribute("cy")) > Number(z.getAttribute("y1")) && Number(p.getAttribute("cy")) < Number(z.getAttribute("y1")); })()`);
  await visible("document.querySelectorAll('[data-widget=chart] [data-widget-value-unavailable]').length === 1 && !document.querySelector('[data-chart=donut]')");
  await call("update_database_row", { databaseId: database.id, rowId: row.id, values: { Score: 16 } });
  // Existing dependency-aware polling, without a reload or a second computation engine.
  await visual(48, 80);
  await visible(has('[data-chart=column] [data-chart-value="11"]'));
  await call("update_database_row", { databaseId: calcRoot.id, rowId: calcParent.id, values: { Goal: 0 } });
  await visible("!!document.querySelector('[data-widget=progress] [data-widget-value-unavailable]') && !document.querySelector('[data-widget=progress] [data-progress]')");
  await call("update_database_row", { databaseId: calcRoot.id, rowId: calcParent.id, values: { Goal: 60 } });
  await call("update_database_row", { databaseId: database.id, rowId: row.id, values: { Score: 0 } });
  await visual(0, 0);
  await assertCalculation(0);
  console.log("Chromium verified signed columns/line, negative donut refusal, nested rollup and computed progress recalculation, unavailable versus legitimate zero.");

  // Exercise the real import route and native projections, not an injected browser response or
  // a manually fabricated marker. Each linked container has one tab, with matching outcomes.
  const importAdmin = new Client(app);
  importAdmin.cookie = cookie;
  notion.enableReportExtras();
  notion.enableReportCollisions();
  const gate = notion.pauseViews();
  const collectionGate = notion.pauseCollection();
  const linkedGate = notion.pauseLinkedDiscovery();
  const writingGate = notion.pauseContentFile();
  const reportStatus = async () => (await importAdmin.get("/api/import/notion?workspaceId=" + workspaceId)).json().job;
  const importUiFailures: string[] = [];
  const checkImportScreen = async (label: string, expression: string) => {
    try {
      await visible(expression);
      console.log("Chromium import screen: " + label + " PASS");
    } catch {
      const state = await cdp("Runtime.evaluate", { expression: "({path:location.pathname, screen:!!document.querySelector('#notion'), body:document.body?.innerText.slice(0,200)})", returnByValue: true });
      console.log("Chromium import screen: " + label + " FAILED", JSON.stringify(state.result.value), JSON.stringify(layoutExceptions.slice(-5)));
      importUiFailures.push(label);
    }
  };
  await navigate(base + "/account#import");
  await visible("!!document.querySelector('#notion input[type=password]') && !!document.querySelector('#notion button[type=submit]')");
  await visible(`(() => {
    const input = document.querySelector('#notion input[type=password]');
    if (!input) return false;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'secret_good_token');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await visible("(() => { const b = document.querySelector('#notion button[type=submit]'); if (!b || b.disabled) return false; b.click(); return true; })()");
  try {
    await eventually(async () => { const j = await reportStatus(); return j?.status === "running" && j.phase === "views" ? true : undefined; }, "Real import did not reach views phase");
    await checkImportScreen("running views", "!!document.querySelector('#notion [aria-live=polite]') && /views|vues/i.test(document.querySelector('#notion [aria-live=polite]').textContent)");
    gate.release();
    await eventually(async () => { const j = await reportStatus(); return j?.status === "running" && j.phase === "content_collect" ? j : undefined; }, "Real import did not reach content collection");
    await checkImportScreen("collecting content", "!!document.querySelector('#notion [aria-live=polite]') && /Collecte des contenus/.test(document.querySelector('#notion [aria-live=polite]').textContent) && /0 \\/ [1-9][0-9]*/.test(document.querySelector('#notion [aria-live=polite]').textContent)");
    collectionGate.release();
    await eventually(async () => { const j = await reportStatus(); return j?.status === "running" && j.phase === "content_links" ? j : undefined; }, "Real import did not reach linked discovery");
    await checkImportScreen("resolving linked blocks", "!!document.querySelector('#notion [aria-live=polite]') && /Résolution des blocs liés/.test(document.querySelector('#notion [aria-live=polite]').textContent)");
    linkedGate.release();
    await eventually(async () => { const j = await reportStatus(); return j?.status === "running" && j.phase === "content" ? j : undefined; }, "Real import did not reach content writing");
    await checkImportScreen("writing native content", "!!document.querySelector('#notion [aria-live=polite]') && /Copie du contenu et des fichiers/i.test(document.querySelector('#notion [aria-live=polite]').textContent)");
  } finally {
    gate.release();
    collectionGate.release();
    linkedGate.release();
    writingGate.release();
  }
  const importReport = await eventually(async () => {
    const job = (await importAdmin.get("/api/import/notion?workspaceId=" + workspaceId)).json().job;
    if (job.status === "running") return undefined;
    assert.equal(job.status, "done", JSON.stringify(job));
    return job.report;
  }, "Synthetic native import did not complete");
  assert.equal(importReport.notes.degraded, 4);
  assert.equal(importReport.details.degraded.length, 4);
  assert.ok(importReport.notes.converted > 0);
  assert.ok(importReport.notes.omitted > 0);
  assert.ok(importReport.notes.unresolved > 0);
  await checkImportScreen("completed report", "!!document.querySelector('#notion [aria-live=polite]') && /import finished|import terminé/i.test(document.querySelector('#notion [aria-live=polite]').textContent) && /converted|converties/i.test(document.querySelector('#notion [aria-live=polite]').textContent)");
  await reload();
  await checkImportScreen("reopened existing report", "!!document.querySelector('#notion [aria-live=polite]') && /import finished|import terminé/i.test(document.querySelector('#notion [aria-live=polite]').textContent)");
  assert.deepEqual(importUiFailures, [], "Import UI must remain usable while running, after completion and when reopened");
  const importSectionText = (text: string) => "!!document.querySelector('#notion [aria-live=polite]') && document.querySelector('#notion [aria-live=polite]').textContent.includes(" + JSON.stringify(text) + ")";
  for (const label of ["Vues converties avec succès", "Vues converties avec limitations", "Éléments non pris en charge omis", "Éléments non résolus"]) {
    await visible(importSectionText(label));
  }
  await visible("(() => { const s = Array.from(document.querySelectorAll('#notion summary')).find(e => e.textContent.includes('Vues converties avec limitations')); if (!s) return false; s.click(); return true; })()");
  await visible(importSectionText("Davantage de lignes autorisées peuvent apparaître."));
  await visible(importSectionText("Vues converties avec limitations (4)"));
  await visible(importSectionText("Mixed ordinary table 2"));
  const downloadDir = path.join(root, "import-report-download");
  await fs.mkdir(downloadDir);
  await cdp("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: downloadDir });
  await visible("(() => { const b = Array.from(document.querySelectorAll('#notion button')).find(e => e.textContent.includes('Télécharger la liste (CSV)')); if (!b) return false; b.click(); return true; })()");
  const csv = await eventually(async () => {
    try { return await fs.readFile(path.join(downloadDir, "notion-import.csv"), "utf8"); } catch { return undefined; }
  }, "Native CSV download missing");
  assert.ok(csv.includes('"Total signalé";"Détails listés"'));
  for (const label of ["Vues converties avec succès", "Vues converties avec limitations", "Éléments non pris en charge omis", "Éléments non résolus"]) assert.ok(csv.includes(label));
  assert.ok(csv.includes("Davantage de lignes autorisées peuvent apparaître."));
  assert.ok(csv.includes('"Vues converties avec limitations";"";"";"";"";"4";"4"'));
  assert.ok(csv.includes("Mixed ordinary table 2"));
  assert.equal(csv.split("\r\n").filter(line => line.startsWith('"Vues converties avec limitations";')).length, 5);
  assert.ok(!csv.includes("secret_good_token"));
  console.log("Chromium downloaded the actual import CSV with translated outcome counts and safe diagnostics.");
  const importedPages = (await importAdmin.get("/api/workspaces/" + workspaceId + "/pages")).json().pages as { id: string; title: string }[];
  const importedSource = importedPages.find(p => p.title === "Synthetic view source")!;
  const importedHome = importedPages.find(p => p.title === "Home")!;
  assert.ok(importedSource && importedHome);
  const importedViews = await call("list_database_views", { databaseId: importedSource.id }) as { id: string; name: string; importState?: string }[];
  const faithful = importedViews.find(v => v.name === "Scored tasks")!;
  const degraded = importedViews.find(v => v.name === "Mixed ordinary table")!;
  assert.equal(faithful.importState, "converted");
  assert.equal(degraded.importState, "degraded");
  const importedLinked = (await call("list_linked_database_views", { pageId: importedHome.id })).blocks;
  assert.equal(importedLinked.length, 2);
  assert.equal(importedLinked[0].views.length, 1);
  assert.equal(importedLinked[0].views[0].importState, "degraded");

  // A nonzero painted box with accessible alert semantics must precede actual row rendering.
  const warningVisible = (scope: string, modified = false) => visible(`(() => {
    const container = ${scope};
    const warning = container?.querySelector('[data-import-view-warning][role=alert]');
    const row = container?.querySelector('[data-row-id]');
    if (!warning || !row) return false;
    const rect = warning.getBoundingClientRect();
    const style = getComputedStyle(warning);
    return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none'
      && Boolean(warning.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING)
      && ${modified ? "/modifi|modified/i" : "/lignes autoris|authorized rows/i"}.test(warning.textContent);
  })()`);
  await stopBrowser();
  await startBrowser("chrome-import-warnings");
  await navigate(base + "/page/" + importedSource.id);
  await visible("Array.from(document.querySelectorAll('[role=tab][aria-selected=true]')).some(t => t.textContent.trim() === 'Scored tasks') && !!document.querySelector('[data-row-id]') && !document.querySelector('[data-import-view-warning]')");
  await selectTab("Mixed ordinary table");
  await warningVisible("document");
  await reload();
  await warningVisible("document");
  await selectTab("Scored tasks");
  await call("update_database_view", { databaseId: importedSource.id, viewId: faithful.id, config: { filters: [] } });
  await reload();
  await warningVisible("document", true);
  await visible("Array.from(document.querySelectorAll('[role=tab][aria-selected=true]')).some(t => t.textContent.trim() === 'Scored tasks')");
  await navigate(base + "/page/" + importedHome.id);
  await visible("document.querySelectorAll('[data-linked-view]').length === 2");
  await warningVisible("document.querySelector('[data-linked-view]')");
  console.log("Chromium rendered imported ordinary and single-tab linked warnings before rows; local selection and modified-state warning survived reload.");

  // Use native deletion and sharing to obtain an actual public, read-only single-view database.
  for (const view of importedViews.filter(v => v.id !== degraded.id)) {
    const deleted = await importAdmin.delete("/api/databases/" + importedSource.id + "/views/" + view.id);
    assert.equal(deleted.statusCode, 200, deleted.body);
  }
  const single = await call("list_database_views", { databaseId: importedSource.id });
  assert.equal(single.length, 1);
  assert.equal(single[0].id, degraded.id);
  const publicImport = await importAdmin.put("/api/pages/" + importedSource.id + "/public-link", { includeSubpages: true });
  assert.equal(publicImport.statusCode, 200, publicImport.body);
  await navigate(base + "/p/" + publicImport.json().link.token);
  await warningVisible("document", single[0].importState === "locally_modified");
  await visible("!document.querySelector('[role=tablist]')");
  console.log("Chromium rendered the single read-only imported view warning with no tab bar.");

  // Move the entire imported subtree through the native API. Keep the original space and its
  // source bindings. Reopening and retrying the import must report conflicts, not empty discovery.
  // The preceding editor visit can append its native trailing paragraph and flush
  // Yjs on unload. Establish the witness only once those independent edits are stored.
  await stopBrowser();
  await eventually(async () => app.collab.documents.size === 0 && app.collab.sockets.size === 0 ? true : undefined,
    "Collaborative documents did not unload before moved-subtree witness");
  await startBrowser("chrome-import-report-retry");
  const spare = (await importAdmin.post("/api/workspaces", { name: "Synthetic unused destination" })).json().workspace.id;
  const archive = (await importAdmin.post("/api/workspaces", { name: "Synthetic moved import" })).json().workspace.id;
  assert.ok(spare && archive);
  await navigate(base + "/account#import");
  const selectImportSpace = async (id: string) => {
    await visible("(() => { const s = document.querySelector('#notion select'); if (!s || s.disabled || !Array.from(s.options).some(o => o.value === " + JSON.stringify(id) + ")) return false; if (s.value !== " + JSON.stringify(id) + ") { s.value = " + JSON.stringify(id) + "; s.dispatchEvent(new Event('change', { bubbles: true })); } return s.value === " + JSON.stringify(id) + "; })()");
  };
  // Exercise switching away and selecting an existing report, not only refreshing the document.
  await selectImportSpace(spare);
  await visible("!!document.querySelector('#notion input[type=password]') && !document.querySelector('#notion [aria-live=polite]')");
  await selectImportSpace(workspaceId);
  await visible(importSectionText("Import terminé avec des diagnostics."));
  const bindingIds = new Set(app.db.select().from(notionLinks).all().filter(l => l.workspaceId === workspaceId).map(l => l.pageId));
  const roots = app.db.select().from(pages).all().filter(p => bindingIds.has(p.id) && p.parentId === null && ["page", "database"].includes(p.kind));
  assert.ok(roots.some(p => p.id === importedHome.id));
  for (const p of roots) {
    const moved = await importAdmin.post("/api/pages/" + p.id + "/move", { workspaceId: archive, parentId: null });
    assert.equal(moved.statusCode, 200, moved.body);
  }
  const snapshots = () => ({
    pageBindings: app.db.select().from(notionLinks).all(),
    propertyBindings: app.db.select().from(notionPropertyLinks).all(),
    viewBindings: app.db.select().from(notionViewLinks).all(),
    files: app.db.select().from(attachments).all(),
    local: app.db.select().from(pages).all().filter(p => bindingIds.has(p.id)),
  });
  const preserved = snapshots();
  const priorJob = (await reportStatus()).id;
  notion.editNotes("Synthetic remote change after move.");
  await visible("(() => { const b = Array.from(document.querySelectorAll('#notion button')).find(e => e.textContent.trim() === 'Importer à nouveau'); if (!b || b.disabled) return false; b.click(); return true; })()");
  const movedJob = await eventually(async () => {
    const j = await reportStatus();
    return j && j.id !== priorJob && j.status !== "running" ? j : undefined;
  }, "Moved-subtree retry did not complete");
  assert.equal(movedJob.status, "done");
  assert.equal(movedJob.report.pages + movedJob.report.databases + movedJob.report.rows + movedJob.report.files + movedJob.report.updated + movedJob.report.unchanged, 0);
  assert.ok(movedJob.report.notes.conflict > 0);
  assert.ok(movedJob.report.details.conflict.some((d: { info?: string }) => ["moved", "unavailable"].includes(d.info ?? "")));
  const afterMoveRetry = snapshots();
  for (const key of Object.keys(preserved) as (keyof typeof preserved)[]) {
    assert.equal(createHash("sha256").update(JSON.stringify(afterMoveRetry[key])).digest("hex"),
      createHash("sha256").update(JSON.stringify(preserved[key])).digest("hex"), "Moved-subtree witness changed: " + key);
  }
  await visible(importSectionText("Import terminé sans création ni mise à jour d’objets."));
  await visible("(() => { const s = Array.from(document.querySelectorAll('#notion summary')).find(e => e.textContent.includes('Conflits d’import')); if (!s) return false; if (!s.parentElement.open) s.click(); return true; })()");
  await visible(importSectionText("Cible déplacée"));
  assert.ok(!(await cdp("Runtime.evaluate", { expression: importSectionText("Aucun objet source accessible n’a été trouvé."), returnByValue: true })).result.value);
  console.log("Chromium moved-subtree retry reported conflicts; existing pages, files and provenance unchanged.");

  // Actual empty discovery, then a failure after view outcomes in a separate destination.
  // The failed report must stay readable when the user leaves and re-selects its space.
  await selectImportSpace(spare);
  await visible("!!document.querySelector('#notion input[type=password]')");
  const startInSpare = async (token: boolean) => {
    if (token) {
      await visible("(() => { const i = document.querySelector('#notion input[type=password]'); if (!i) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'secret_good_token'); i.dispatchEvent(new Event('input',{bubbles:true})); return true; })()");
      await visible("(() => { const b = document.querySelector('#notion button[type=submit]'); if (!b || b.disabled) return false; b.click(); return true; })()");
    } else {
      await visible("(() => { const b = Array.from(document.querySelectorAll('#notion button')).find(e => e.textContent.trim() === 'Importer à nouveau'); if (!b || b.disabled) return false; b.click(); return true; })()");
    }
  };
  const spareStatus = async () => (await importAdmin.get("/api/import/notion?workspaceId=" + spare)).json().job;
  notion.emptyDiscovery(true);
  await startInSpare(true);
  const emptyJob = await eventually(async () => { const j = await spareStatus(); return j?.status === "done" ? j : undefined; }, "Empty discovery did not finish");
  assert.equal(emptyJob.report.pages + emptyJob.report.databases + emptyJob.report.rows, 0);
  assert.deepEqual(emptyJob.report.notes, {});
  await visible(importSectionText("Aucun objet source accessible n’a été trouvé."));
  notion.emptyDiscovery(false);
  notion.breakContent(true);
  await startInSpare(false);
  const failedJob = await eventually(async () => { const j = await spareStatus(); return j?.id !== emptyJob.id && j?.status === "failed" ? j : undefined; }, "Partial import did not fail as expected");
  assert.ok(failedJob.report.notes.converted > 0 && failedJob.report.notes.degraded > 0);
  await visible(importSectionText("L'import s'est arrêté :"));
  await visible(importSectionText("Vues converties avec succès"));
  const partialBindings = snapshots();
  await selectImportSpace(workspaceId);
  await visible(importSectionText("Import terminé sans création ni mise à jour d’objets."));
  await selectImportSpace(spare);
  await visible(importSectionText("L'import s'est arrêté :"));
  await visible(importSectionText("Vues converties avec limitations"));
  assert.deepEqual(snapshots(), partialBindings);
  notion.breakContent(false);
  console.log("Chromium distinguished empty discovery from a failed partial import and reopened the stored failed report.");
  assert.ok(!layoutExceptions.some(message => /Cannot read properties of undefined \(reading 'other'\)/.test(message)));

} finally {
  socket?.close();
  if (browser && browser.exitCode === null && browser.signalCode === null) {
    const exited = once(browser, "exit");
    browser.kill("SIGTERM");
    await Promise.race([exited, sleep(3000)]);
    if (browser.exitCode === null && browser.signalCode === null) {
      browser.kill("SIGKILL");
      await exited;
    }
  }
  await client?.close();
  await notion.stop();
  // Chromium's last collaborative session may still be flushing its document after the
  // process exits. Keep SQLite and the server alive until Hocuspocus has finished storing
  // and unloading every document, including its final history snapshot.
  await eventually(async () => app.collab.documents.size === 0 && app.collab.sockets.size === 0 ? true : undefined,
    "Collaborative documents did not unload before database shutdown");
  await app.close();
  app.db.$client.close();
  await fs.rm(root, { recursive: true, force: true });
  console.log("Browser, collaborative documents and database shut down cleanly.");
}
