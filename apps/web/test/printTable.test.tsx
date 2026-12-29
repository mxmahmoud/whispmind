import { readFileSync } from "node:fs";
import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseData, DatabaseRow, ViewConfig } from "@whispmind/shared";
import { FakeDocument, FakeNode, propsOf } from "./fakeDom";
import { settled } from "./settled";

// A database on paper. An upright sheet is as narrow as a phone, and the browser says so while it prints, when the sheets are counted
// already: the table must be the whole one by then, and stay it.

const { server, win, screen } = vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  /** The width that the browser answers for: that of the window, or of the sheet. */
  const screen = Object.assign(new EventTarget(), { matches: false });
  const win = Object.assign(new EventTarget(), { innerWidth: 1200, innerHeight: 800, matchMedia: (query: string) => (query === "(max-width: 767px)" ? screen : Object.assign(new EventTarget(), { matches: false })) });
  // lib/print.ts listens for the printing as it loads.
  g.window = win;
  return { server: { data: null as unknown }, win, screen };
});
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  isOnline: () => true,
  useOnline: () => true,
  api: async () => ({}),
  apiIfChanged: async () => ({ data: { database: structuredClone(server.data) as DatabaseData }, etag: null, fromOffline: false, nativeGeneration: 1 }),
}));

import { DatabaseTable } from "../src/database/DatabaseTable";

let page: FakeDocument;
let client: QueryClient;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;

beforeEach(() => {
  page = new FakeDocument();
  Object.defineProperties(page.documentElement, { dataset: { value: {} }, classList: { value: { contains: () => false, add: () => {}, remove: () => {} } } });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, networkMode: "always" } } });
  screen.matches = false;
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", Object.assign(win, { document: page }));
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => setTimeout(fn, 0));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => void win.dispatchEvent(new Event("afterprint")));
  await act(async () => root?.unmount());
  root = null;
  client.clear();
  vi.unstubAllGlobals();
});

const properties = [
  { id: "p_title", name: "Guest", type: "title", config: {}, position: 0 },
  { id: "p_note", name: "Note", type: "text", config: {}, position: 1 },
  { id: "p_paid", name: "Paid", type: "checkbox", config: {}, position: 2 },
];
const rows = Array.from({ length: 250 }, (_, i) => {
  const time = "2026-01-01T00:00:00.000Z";
  return { id: `r${i + 1}`, title: `Guest ${i + 1}`, icon: null, cover: null, coverPosition: 50, values: {}, createdAt: time, updatedAt: time, createdBy: "u2" } as DatabaseRow;
});
async function draw(config: Partial<ViewConfig> = {}, type = "table") {
  server.data = { id: "db1", title: "Bookings", icon: null, role: "editor", locked: false, properties: type === "calendar" ? [...properties, { id: "p_day", name: "Day", type: "date", config: {}, position: 3 }] : properties, views: [{ id: "v1", name: "All", type, config, position: 0 }], rows, people: {}, related: {}, rollupTargets: {}, templates: [], defaultTemplateId: null };
  const { createRoot } = await import("react-dom/client");
  root = createRoot(page.body.appendChild(page.createElement("div")) as unknown as Element);
  await act(async () =>
    root!.render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <DatabaseTable id="db1" />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  await settled();
}
const all = (selector: string) => page.body.querySelectorAll(selector);
const lines = () => all("[data-row-id]").map((n) => n.getAttribute("data-row-id"));
const cards = () => all("article").length;
const tell = (event: "beforeprint" | "afterprint") => act(async () => void win.dispatchEvent(new Event(event)));
/** The browser says that the page is as narrow as a phone, or no longer. */
const narrow = (matches: boolean) =>
  act(async () => {
    screen.matches = matches;
    screen.dispatchEvent(new Event("change"));
  });

describe("a database on paper", () => {
  it("is the table with every row, in its order, also once the browser takes the sheet for a phone", async () => {
    await draw();
    expect([lines().length, cards()]).toEqual([100, 0]);
    await tell("beforeprint");
    expect(lines()).toEqual(rows.map((r) => r.id));
    await narrow(true);
    expect([lines().length, cards()]).toEqual([250, 0]);
    await tell("afterprint");
    await narrow(false);
    expect([lines().length, cards()]).toEqual([100, 0]);
  });

  it("goes by the window again after the printing, though it was made narrow meanwhile", async () => {
    await draw();
    await tell("beforeprint");
    await narrow(true);
    await tell("afterprint");
    expect([lines().length, cards()]).toEqual([0, 50]);
  });

  it("is a table from a phone, too", async () => {
    screen.matches = true;
    await draw();
    expect([lines().length, cards()]).toEqual([0, 50]);
    await tell("beforeprint");
    expect([lines().length, cards()]).toEqual([250, 0]);
    await tell("afterprint");
    expect([lines().length, cards()]).toEqual([0, 50]);
  });

  it("names every column, a narrow one as well, and shares the sheet out among them", async () => {
    await draw();
    const heads = () => all("[role='columnheader']");
    // On the screen the narrow column shows its icon alone.
    expect(heads().map((h) => h.textContent)).toEqual(["Guest", "Note", ""]);
    await tell("beforeprint");
    expect(heads().map((h) => h.textContent)).toEqual(["Guest", "Note", "Paid"]);
    // Chromium leaves the text of a button out of a row that it repeats on the next sheets.
    expect(heads().flatMap((h) => h.querySelectorAll("button"))).toEqual([]);
    const room = (n: FakeNode) => (propsOf(n).style as Record<string, number>)["--nt-paper"]!;
    const shares = heads().map(room);
    expect(shares.every((n) => n > 0) && shares[2]! < shares[1]!).toBe(true);
    // A row that goes on in a second line breaks where the names above it do.
    expect(all("[data-row-id]")[0]!.querySelectorAll("[data-nav-col]").map(room)).toEqual(shares);
  });

  it("has the sums under the columns they are of, also where a row goes on in a second line", async () => {
    await draw({ calculations: { p_note: "count_values" } });
    await tell("beforeprint");
    const sums = all("[role='row']").at(-1)!.querySelectorAll("button");
    const room = (n: FakeNode) => (propsOf(n).style as Record<string, number>)["--nt-paper"]!;
    expect(sums.map(room)).toEqual(all("[role='columnheader']").map(room));
    // The room is counted in the letters of the cell. A sum has small ones on the screen: on paper they are those of the rows, or it
    // would take less room than they do, and stand under another column.
    expect(sums.every((n) => n.matches(".text-xs") && n.matches(".nt-table-column"))).toBe(true);
    const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");
    const sizes = [...css.slice(css.indexOf("@media print")).matchAll(/^ {2}(\.nt-table [^{]*?) \{([^}]*)\}/gm)].filter(([, , rules]) => rules!.includes("font-size:"));
    expect(sizes.map(([, selector]) => selector)).toEqual([".nt-table .nt-table-column", ".nt-table .text-xs:not(.nt-table-column)"]);
    expect(sizes[0]![2]).toMatch(/font-size: inherit;[^}]*overflow-wrap: anywhere;/);
    // As a flex box that wraps, a sum makes Chromium begin the whole table on a new sheet.
    const sum = /\.nt-table button\.nt-table-column \{([^}]*)\}/.exec(css)![1]!;
    expect([sum.includes("display: block;"), sum.includes("flex-wrap")]).toEqual([true, false]);
  });

  it("cuts neither a line of a list nor a day of a calendar in two", async () => {
    await draw({}, "list");
    expect(all("li").length).toBeGreaterThan(0);
    expect(all("li").every((n) => n.matches(".break-inside-avoid"))).toBe(true);
    await act(async () => root?.unmount());
    client.clear();
    await draw({ dateProperty: "p_day" }, "calendar");
    expect(all("[data-day]").length).toBeGreaterThan(27);
    expect(all("[data-day]").every((n) => n.matches(".break-inside-avoid"))).toBe(true);
  });

  it("says how many rows there are when the view shows only the first of them", async () => {
    await draw({ rowLimit: 5 });
    await tell("beforeprint");
    expect(lines()).toHaveLength(5);
    const paging = all("[data-row-paging]")[0]!;
    expect(paging.closest("[data-print-hide]")).toBeNull();
    expect(paging.querySelectorAll("span")[0]!.textContent).toBe("5 of 250");
    for (const button of paging.querySelectorAll("button")) expect(button.hasAttribute("data-print-hide") || button.hasAttribute("data-show-more")).toBe(true);
  });
});
