import { act, type ComponentProps, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sliceDatabase, t, type DatabaseData, type DatabaseRow, type DatabaseViewInfo, type ViewConfig, type ViewOwner } from "@whispmind/shared";
import { FakeDocument, FakeNode, press } from "./fakeDom";

// What a database shows when the server can't tell anything about it for a while: the rows it had, or that they are on
// their way, as an open page does (pageRead.test.tsx). Only the server's answer that there is no such database, or none
// for this person, says so. The app's own requests are used here, over a server that answers with any status.

vi.hoisted(() => {
  // The shared UI components read the page as they load; the editor, reached through the row preview, too. Without a window
  // the app's queries take themselves to be on a server, and are not repeated.
  const g = globalThis as Record<string, unknown>;
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/mobile", async (original) => ({ ...(await original<object>()), useIsMobile: () => false }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));

import { SyncStatus } from "../src/components/SyncStatus";
import { DatabaseBlockView } from "../src/database/DatabaseBlockView";
import { DatabaseTable } from "../src/database/DatabaseTable";

const NOT_FOUND = t("database.notFound");
const UNAVAILABLE = t("linkedView.unavailable");
const AGAIN = t("editor.reconnecting");

/**
 * `status`: how the server answers a read of the database. `between`: something else, such as a proxy, answers it with a
 * page of its own. `reads`: when it was read, in seconds from the start.
 */
const server = { data: null as unknown as DatabaseData, status: 200, between: false, reads: [] as number[], start: 0 };
const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
async function answer(url: string) {
  if (!url.startsWith("/api/databases/db1")) return json({ pages: [], users: [] });
  server.reads.push((Date.now() - server.start) / 1000);
  // As on the way over a network, so that what shows between the question and the answer is seen.
  await new Promise((done) => setTimeout(done, 300));
  if (server.between) return new Response("<h1>Sign in to the proxy</h1>", { headers: { "content-type": "text/html" } });
  if (server.status !== 200) return json({ error: server.status === 502 ? "Bad Gateway" : "some_error", message: "Something went wrong." }, server.status);
  const query = new URL(url, "http://localhost").searchParams;
  if (!query.has("view")) return json({ database: server.data });
  // A linked view gets its first rows.
  const view = server.data.views.find((v) => v.id === query.get("view")) ?? server.data.views[0]!;
  return json({ database: sliceDatabase(server.data, { ...server.data, me: "u1" }, view, Number(query.get("shown")) || undefined) });
}

let page: FakeDocument;
let client: QueryClient;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
beforeEach(() => {
  vi.useFakeTimers();
  page = Object.assign(new FakeDocument(), { visibilityState: "visible" });
  // As the app sets it up (main.tsx): a request that fails is not repeated by itself.
  client = new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: "always" } } });
  vi.stubGlobal("fetch", answer);
  vi.stubGlobal("navigator", { onLine: true, platform: "", userAgent: "", maxTouchPoints: 0 });
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: page, innerWidth: 1200, innerHeight: 800, matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) }));
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  client.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const says = () => page.body.textContent;
const rows = () => page.body.querySelectorAll("[data-row-id]").map((n) => n.getAttribute("data-row-id"));
const loading = () => page.body.querySelectorAll(".nt-skeleton").length > 0;
/** What shows for so long, every tenth of a second, without what repeats. */
async function watch(ms: number) {
  const seen: string[] = [];
  for (let at = 0; at < ms; at += 100) {
    await pass(100);
    const now = `${loading() ? "[loading] " : ""}${rows().length ? `[${rows().join()}] ` : ""}${[NOT_FOUND, UNAVAILABLE, AGAIN].filter((text) => says().includes(text)).join()}`.trim();
    if (seen.at(-1) !== now) seen.push(now);
  }
  return seen;
}

const properties = [{ id: "p_title", name: "Name", type: "title", config: {}, position: 0 }];
const row = (id: string, title: string) => ({ id, title, icon: null, cover: null, coverPosition: 50, values: {}, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", createdBy: "u2" }) as DatabaseRow;
const viewOf = (id: string, config: Partial<ViewConfig>) => ({ id, name: id, type: "table", config, position: 0 }) as unknown as DatabaseViewInfo;

const block = (attrs: object) => {
  const props = { node: { attrs: { pageId: "db1", ...attrs } }, extension: { options: { pageId: "page1", publicToken: null } }, editor: { isEditable: true }, updateAttributes: () => {} };
  return <DatabaseBlockView {...(props as unknown as ComponentProps<typeof DatabaseBlockView>)} />;
};
let blocks = 0;
/** Where a database shows, and what it says there when it is gone. */
const PLACES: [string, () => ReactNode, string][] = [
  ["on its own page", () => <DatabaseTable id="db1" />, NOT_FOUND],
  ["in a page", () => block({}), t("page.noAccess")],
  // What a linked view asks for is kept by its block: each test has its own.
  ["in a linked view", () => block({ linked: true, linkId: `block${++blocks}` }), UNAVAILABLE],
];

async function draw(node: ReactNode, status = 200) {
  const owner: ViewOwner = { pageId: "page1", blockId: `block${blocks}` };
  const data = { id: "db1", title: "Ideas", icon: null, role: "editor", locked: false, properties, views: [viewOf("v1", { rowLimit: 2 }), viewOf("v2", { rowLimit: 3 })], rows: ["Boat", "Shed", "Path", "Lake"].map((title, i) => row(`r${i + 1}`, title)), people: {}, related: {}, rollupTargets: {}, templates: [], defaultTemplateId: null, linked: { ...owner, canEditViews: true } };
  Object.assign(server, { data, status, between: false, reads: [], start: Date.now() });
  const { createRoot } = await import("react-dom/client");
  root = createRoot(page.body.appendChild(page.createElement("div")) as unknown as Element);
  await act(async () =>
    root!.render(
      <QueryClientProvider client={client}>
        <MemoryRouter>{node}</MemoryRouter>
      </QueryClientProvider>,
    ),
  );
}

describe.each(PLACES)("a database that the server can't answer for (%s)", (_, node, gone) => {
  it.each([500, 502, 503, 429])("keeps its rows, and comes up to date by itself (%i)", async (status) => {
    await draw(node());
    await pass(1000);
    expect(rows()).toEqual(["r1", "r2"]);
    server.status = status;
    expect(await watch(12_000)).toEqual(["[r1,r2]"]);
    server.data.rows[0]!.title = "Canoe";
    server.status = 200;
    await pass(5500);
    expect(rows()).toEqual(["r1", "r2"]);
    expect(says()).toContain("Canoe");
  });

  it.each([500, 502, 503, 429])("says that it is asked for again when it was never read, and appears without a click (%i)", async (status) => {
    await draw(node(), status);
    expect(await watch(12_000)).toEqual(["[loading]", `[loading] ${AGAIN}`]);
    server.status = 200;
    await pass(5500);
    expect(rows()).toEqual(["r1", "r2"]);
    expect(says()).not.toContain(AGAIN);
    expect(loading()).toBe(false);
  });

  it.each([403, 404])("is gone when the server says so, also after it could not answer (%i)", async (status) => {
    await draw(node());
    await pass(1000);
    server.status = 500;
    await pass(5000);
    server.status = status;
    await pass(5500);
    expect(rows()).toEqual([]);
    expect(says()).toContain(gone);
    expect(says()).not.toContain(AGAIN);
  });

  it.each([403, 404])("is gone at once, and nothing says that it is on its way (%i)", async (status) => {
    await draw(node(), status);
    await pass(400);
    expect(says()).toContain(gone);
    // Nor does what says so go and come back each time it is asked for again.
    const seen = new Set<string>();
    for (let at = 0; at < 20_000; at += 100) {
      await pass(100);
      seen.add(says());
    }
    expect([...seen]).toEqual([gone === t("page.noAccess") ? `🔒 ${gone}` : says()]);
    expect([says().includes(gone), says().includes(AGAIN), loading(), server.reads.length]).toEqual([true, false, false, 4]);
  });

  it.each([200, 404, 429, 500, 503])("is read every five seconds, however the server answers (%i)", async (status) => {
    await draw(node(), status);
    await pass(20_000);
    expect(server.reads).toEqual([0, 5.3, 10.6, 15.9]);
  });

  it("does not stay on the screen once nobody is signed in", async () => {
    await draw(node());
    await pass(1000);
    server.status = 401;
    await pass(5500);
    expect(rows()).toEqual([]);
  });

  it("keeps its rows and says that the app is offline when something in between answers with a page of its own", async () => {
    await draw(
      <>
        <SyncStatus />
        <SyncStatus short />
        {node()}
      </>,
    );
    await pass(1000);
    expect(says()).not.toContain(t("offline.label"));
    server.between = true;
    expect(await watch(12_000)).toEqual(["[r1,r2]"]);
    // Once in full, and once with words that a phone only tells a screen reader, beside the button of the menu.
    expect(says().split(t("offline.label"))).toHaveLength(3);
    server.data.rows[0]!.title = "Canoe";
    server.between = false;
    await pass(5500);
    expect(rows()).toEqual(["r1", "r2"]);
    expect(says()).toContain("Canoe");
    expect(says()).not.toContain(t("offline.label"));
  });

  it("is asked for again when such a page was the first answer", async () => {
    const drawn = draw(node());
    server.between = true;
    await drawn;
    expect(await watch(12_000)).toEqual(["[loading]", `[loading] ${AGAIN}`]);
    server.between = false;
    await pass(5500);
    expect(rows()).toEqual(["r1", "r2"]);
  });
});

describe("a view of a linked block picked while the server can't answer", () => {
  it.each([500, 429])("is on its way until its rows are there (%i)", async (status) => {
    await draw(block({ linked: true, linkId: `block${++blocks}` }));
    await pass(1000);
    server.status = status;
    await act(async () => press(page.body.querySelectorAll("[role='tab']").find((n) => n.textContent.trim() === "v2")));
    expect((await watch(12_000)).at(-1)).toBe(`[loading] ${AGAIN}`);
    server.status = 200;
    await pass(5500);
    expect(rows()).toEqual(["r1", "r2", "r3"]);
    expect(says()).not.toContain(AGAIN);
  });
});
