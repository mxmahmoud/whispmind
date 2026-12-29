import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canSliceView, sliceDatabase, t, type DatabaseData, type DatabaseRow, type DatabaseViewInfo } from "@whispmind/shared";
import { FakeDocument, press } from "./fakeDom";
import { settled } from "./settled";

// A gallery in a linked view that limits its rows gets only its first ones from the server: what is left must be offered all the
// same, although no more rows are there than cards.

const { server } = vi.hoisted(() => {
  // The shared UI components read the page as they load; the editor, reached through the row preview, too.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return { server: { data: null as unknown } };
});
vi.mock("../src/lib/mobile", async (original) => ({ ...(await original<object>()), useIsMobile: () => false }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  isOnline: () => true,
  useOnline: () => true,
  api: async () => ({}),
  apiIfChanged: async (path: string) => {
    const data = structuredClone(server.data) as DatabaseData;
    const query = new URL(path, "http://localhost").searchParams;
    // As the server answers: of a view that limits its rows the first ones, of any other all.
    const view = data.views[0]!;
    const database = canSliceView(data, view, true) ? sliceDatabase(data, { ...data, me: "u1" }, view, Number(query.get("shown")) || undefined) : data;
    return { data: { database }, etag: null, fromOffline: false, nativeGeneration: 1 };
  },
}));

import { DatabaseTable } from "../src/database/DatabaseTable";

let page: FakeDocument;
let client: QueryClient;
let root: { render: (node: React.ReactNode) => void; unmount: () => void } | null = null;
let blocks = 0;

beforeEach(() => {
  page = new FakeDocument();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, networkMode: "always" } } });
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: page, innerWidth: 1200, innerHeight: 800, matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) }));
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => setTimeout(fn, 0));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  client.clear();
  vi.unstubAllGlobals();
});

/** A gallery of so many rows in a linked view, on a page of its own. */
async function draw(count: number, rowLimit?: number) {
  const time = "2026-01-01T00:00:00.000Z";
  const rows = Array.from({ length: count }, (_, i) => ({ id: `r${i + 1}`, title: `Idea ${i + 1}`, icon: null, cover: null, coverPosition: 50, values: {}, createdAt: time, updatedAt: time, createdBy: "u2" }) as DatabaseRow);
  const view = { id: "v1", name: "Cards", type: "gallery", config: { showPreview: false, ...(rowLimit ? { rowLimit } : {}) }, position: 0 } as unknown as DatabaseViewInfo;
  const owner = { pageId: "page1", blockId: `block${++blocks}` };
  const properties = [{ id: "p_title", name: "Name", type: "title", config: {}, position: 0 }];
  server.data = { id: "db1", title: "Ideas", icon: null, role: "editor", locked: false, properties, views: [view], rows, people: {}, related: {}, rollupTargets: {}, templates: [], defaultTemplateId: null, linked: { ...owner, canEditViews: true } };
  const { createRoot } = await import("react-dom/client");
  root = createRoot(page.body.appendChild(page.createElement("div")) as unknown as Element);
  await act(async () =>
    root!.render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <DatabaseTable id="db1" owner={owner} />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  await settled();
}
const cards = () => page.body.querySelectorAll("article").length;
const paging = () => page.body.querySelectorAll("[data-row-paging]");
const more = () => page.body.querySelectorAll("[data-show-more]");

describe("a gallery in a linked view", () => {
  it("says how many rows its limit leaves out, and brings the next ones", async () => {
    await draw(17, 5);
    expect(cards()).toBe(5);
    expect(paging()).toHaveLength(1);
    expect(paging()[0]!.textContent).toContain(t("view.rowsShown", { count: 5, total: 17 }));
    expect(more().map((n) => n.textContent)).toEqual([t("view.showNext", { count: 5 })]);
    await act(async () => press(more()[0]));
    await settled();
    expect(cards()).toBe(10);
    expect(paging()[0]!.textContent).toContain(t("view.rowsShown", { count: 10, total: 17 }));
  });

  it.each([
    ["when its limit leaves out none", 5, 5],
    ["without a limit", 17, undefined],
  ])("offers nothing %s", async (_, count, limit) => {
    await draw(count, limit);
    expect(cards()).toBe(count);
    expect(paging()).toHaveLength(0);
    expect(more()).toHaveLength(0);
  });
});
