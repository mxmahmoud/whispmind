import { act } from "react";
import { MemoryRouter } from "react-router-dom";
import { renderToStaticMarkup } from "react-dom/server";
import type { NodeViewProps } from "@tiptap/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CalendarSource, DatabaseData, DatabaseProperty, DatabaseRow } from "@whispmind/shared";

// The widgets of a dashboard in little room: a figure's whole name, the head of the upcoming events in one line, the values
// of a list beside its names, and what a compact page shows of them.

const shown = vi.hoisted(() => {
  // The shared UI components and the language read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({ getContext: () => null }), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
  return { data: null as unknown, loaded: [] as unknown[] };
});

vi.mock("@tiptap/react", () => ({
  NodeViewWrapper: ({ children, contentEditable: _, ...props }: { children?: React.ReactNode; contentEditable?: boolean }) => <div {...props}>{children}</div>,
}));
vi.mock("../src/lib/api", async (original) => ({ ...(await original<object>()), useOnline: () => true }));
vi.mock("../src/lib/session", async (original) => ({ ...(await original<object>()), useSession: () => ({ user: { id: "u1", name: "Alex" } }) }));
vi.mock("../src/database/hooks", async (original) => ({
  ...(await original<object>()),
  useDatabase: () => ({ data: shown.data, isError: false, isSuccess: true, isFetching: false, isFetchedAfterMount: true }),
  useDatabaseActions: () => ({ updateCell: { mutate: () => {} } }),
  useDatabaseList: () => ({ data: [] }),
}));
vi.mock("../src/lib/queries", async (original) => ({ ...(await original<object>()), useUserDirectory: () => ({ data: [] }) }));
vi.mock("../src/tasks/queries", async (original) => ({ ...(await original<object>()), useCheckTask: () => () => {}, useTasks: () => ({ data: { tasks: [] } }) }));
vi.mock("../src/database/CalendarBlockView", () => ({ SourcesPanel: () => null, useSourceDatabases: () => ({ loaded: shown.loaded, trashed: [], hidden: 0 }) }));
vi.mock("../src/database/Cell", () => ({ Cell: ({ prop, value }: { prop: { id: string }; value: unknown }) => <i>{`${prop.id}:${JSON.stringify(value)}`}</i> }));
vi.mock("../src/editor/widgets/shared", async (original) => ({
  ...(await original<object>()),
  useViewRows: () => ({ db: { isError: false, isFetching: false }, data: shown.data, rows: (shown.data as DatabaseData).rows, calculationReady: true }),
}));

import { DatabaseRowsView, UpcomingEventsView } from "../src/editor/HomeWidgets";
import { MetricView } from "../src/editor/widgets/Metric";
import { ChartView } from "../src/editor/widgets/Chart";
import { TasksListView } from "../src/tasks/TasksWidget";
import { CompactPage } from "../src/lib/compact";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { localDay, shiftDate } from "@whispmind/shared";
import { propsOf } from "./fakeDom";
import { drawApp, find, pass, says, setup, teardown } from "./liveStandIn";

const property = (id: string, type: DatabaseProperty["type"], config: DatabaseProperty["config"] = {}) => ({ id, databaseId: "db", name: id, type, config, position: 0 }) as DatabaseProperty;
const row = (id: string, values: Record<string, unknown>) => ({ id, title: id, icon: null, values }) as unknown as DatabaseRow;
const database = (properties: DatabaseProperty[], rows: DatabaseRow[]) =>
  ({ id: "db", title: "Payments", icon: null, role: "full", properties: [property("name", "title"), ...properties], rows, views: [{ id: "v", name: "Open", config: {} }], people: {}, related: {}, rollupTargets: {} }) as unknown as DatabaseData;

const node = (type: string, attrs: object) =>
  ({ node: { type: { name: type }, attrs }, updateAttributes: () => {}, editor: { isEditable: true }, extension: { options: {} }, getPos: () => 0 }) as unknown as NodeViewProps;
const around = (what: React.ReactNode, compact: boolean) => (
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter>
      <CompactPage.Provider value={compact}>{what}</CompactPage.Provider>
    </MemoryRouter>
  </QueryClientProvider>
);
const draw = (what: React.ReactNode, compact = false) => renderToStaticMarkup(around(what, compact));
/** The classes of the element that `find` matches the start of. */
const classesAt = (html: string, attribute: string) => {
  const tag = html.match(new RegExp(`<[a-z]+[^>]*${attribute}[^>]*>`))?.[0] ?? "";
  return (tag.match(/class="([^"]*)"/)?.[1] ?? "").replace(/&(amp|gt);/g, (_, name) => (name === "gt" ? ">" : "&")).split(" ");
};

const today = localDay(new Date());

describe("a figure", () => {
  const attrs = { mode: "aggregate", databaseId: "db", viewId: "v", rowId: null, property: null, fn: "count_all", label: "Tasks that nobody has begun", icon: null, size: "m", color: "blue", rules: [], dateProp: null, period: "month", cumulative: false, invertTrend: false };
  beforeEach(() => void (shown.data = database([], [row("a", {}), row("b", {})])));

  it.each([false, true])("has its whole name as title and text, and ends it before the settings button (compact: %s)", (compact) => {
    const html = draw(<MetricView {...node("metric", attrs)} />, compact);
    expect(html).toContain('title="Tasks that nobody has begun"');
    expect(html).toContain(">Tasks that nobody has begun</span></a>");
    const name = classesAt(html.slice(html.indexOf('title="Tasks')), "class=");
    expect(name).toEqual(expect.arrayContaining(["truncate", "touch:line-clamp-2"]));
    // The room of the button: on the first line, or on a compact page beside the figure.
    const room = "[@media(hover:none)]:pe-6";
    if (compact) expect(html).not.toContain(room);
    else expect(html).toContain(room);
    expect(classesAt(html.slice(html.indexOf("absolute end-2") - 200), "absolute end-2")).toContain(compact ? "bottom-1" : "top-2");
  });
});

describe("the settings button of a figure on a compact page", () => {
  const attrs = { mode: "aggregate", databaseId: "db", viewId: null, rowId: null, property: null, fn: "count_all", label: "Open tasks", icon: null, size: "m", color: "blue", rules: [], dateProp: null, period: "month", cumulative: false, invertTrend: false };
  const button = (change: object) => {
    const html = draw(<MetricView {...node("metric", { ...attrs, ...change })} />, true);
    return classesAt(html.slice(html.indexOf("absolute end-2") - 200), "absolute end-2");
  };
  beforeEach(() => void (shown.data = database([property("cost", "number")], [row("a", { cost: 3 })])));

  it.each([
    ["the number of rows", {}],
    ["the value of a row", { mode: "row", rowId: "a", property: "cost" }],
  ])("stands beside the figure (%s)", (_, change) => {
    expect(button(change)).toContain("bottom-1");
  });

  it.each([
    ["no database is chosen", { databaseId: null }],
    ["no row is chosen", { mode: "row" }],
    ["the row is gone", { mode: "row", rowId: "gone", property: "cost" }],
    ["the row's column is gone", { mode: "row", rowId: "a", property: "gone" }],
  ])("leaves the message in the place of the figure free, which can be pressed itself (%s)", (_, change) => {
    expect(button(change)).toContain("top-2");
    expect(button(change)).not.toContain("bottom-1");
  });
});

describe("the upcoming events", () => {
  const source: CalendarSource = { databaseId: "db", propertyId: "due", color: "green" };
  const attrs = { sources: [source], days: 14 };
  const events = (n: number) => {
    const data = database([property("due", "date")], Array.from({ length: n }, (_, i) => row(`event ${i}`, { due: { start: shiftDate(today, i), end: null } })));
    shown.loaded = [{ source, data }];
  };

  it("have their head in one line: the range gives way before the name does, and says itself whole when pointed at", () => {
    events(1);
    const html = draw(<UpcomingEventsView {...node("upcomingEvents", attrs)} />);
    const head = html.slice(html.indexOf("data-widget-head"), html.indexOf("data-upcoming-day"));
    expect(head).toMatch(/<span class="-me-0\.5 ms-auto flex min-w-10 shrink-\[100000\]"[^>]*><button class="[^"]*\bmin-w-0\b[^"]*" title="Next 14 days"><span class="truncate">Next 14 days<\/span><\/button>/);
    // The button of the settings keeps its place.
    expect(head).toMatch(/<span class="shrink-0 flex items-center gap-1"/);
  });

  it("are all listed on an ordinary page, with their days in full", () => {
    events(8);
    const html = draw(<UpcomingEventsView {...node("upcomingEvents", attrs)} />);
    expect(html.match(/data-row="/g)).toHaveLength(8);
    expect(html).not.toContain("data-upcoming-more");
    expect(html).toContain(new Date(`${shiftDate(today, 3)}T00:00:00`).toLocaleDateString("en", { weekday: "long" }));
  });

  describe("on a compact page", () => {
    beforeEach(() => setup());
    afterEach(() => teardown());

    it("are the first five, and the rest at a press, which folds them up again", async () => {
      events(8);
      expect(draw(<UpcomingEventsView {...node("upcomingEvents", attrs)} />, true)).not.toContain(new Date(`${shiftDate(today, 3)}T00:00:00`).toLocaleDateString("en", { weekday: "long" }) + "</div>");
      await drawApp(
        <CompactPage.Provider value={true}>
          <UpcomingEventsView {...node("upcomingEvents", attrs)} />
        </CompactPage.Provider>,
      );
      expect(says()).toContain("event 4");
      expect(says()).not.toContain("event 5");
      const more = find("[data-upcoming-more]")!;
      const press = async () => {
        await act(async () => void propsOf(more).onClick({ currentTarget: more }));
        await pass(20);
        // The same button all the while: the keyboard's focus stays on it.
        expect(find("[data-upcoming-more]")).toBe(more);
        return [more.textContent, more.getAttribute("aria-expanded")];
      };
      expect([more.textContent, more.getAttribute("aria-expanded")]).toEqual(["3 more", "false"]);
      expect(await press()).toEqual(["Collapse", "true"]);
      expect(says()).toContain("event 7");
      expect(await press()).toEqual(["3 more", "false"]);
      expect(says()).not.toContain("event 5");
    });

    it("have no such button when all of them are there", () => {
      events(5);
      expect(draw(<UpcomingEventsView {...node("upcomingEvents", attrs)} />, true)).not.toContain("data-upcoming-more");
    });

    it("say the database of each for who can't tell the colors apart", () => {
      events(1);
      const html = draw(<UpcomingEventsView {...node("upcomingEvents", attrs)} />, true);
      expect(html).toContain('title="event 0 · Payments"');
      expect(html).toMatch(/class="sr-only[^"]*">Payments</);
    });
  });
});

describe("the rows of a database", () => {
  const attrs = (...properties: string[]) => ({ databaseId: "db", viewId: "v", limit: 5, properties });
  const cells = [property("amount", "number"), property("due", "date"), property("note", "text")];

  it("take for each value what it needs, up to the width it had, and one width for all only where the list has room", () => {
    shown.data = database(cells, [row("Rent", { amount: 3, due: { start: today, end: null }, note: "x" })]);
    for (const [columns, room] of [[["amount"], "@[17.25rem]:min-w-28"], [["amount", "due"], "@[24.75rem]:min-w-28"], [["amount", "due", "note"], "@[32.25rem]:min-w-28"]] as const) {
      const html = draw(<DatabaseRowsView {...node("databaseRows", attrs(...columns))} />);
      const value = classesAt(html, "data-column");
      expect(value).toEqual(expect.arrayContaining(["max-w-36", "shrink-0", room]));
      // No fixed width that would put a value under its name although there is room beside it.
      expect(value).not.toContain("w-28");
      expect(value).not.toContain("sm:w-36");
      expect(html).toContain('class="@container ');
    }
  });

  it("leave room for the tick box in a list that has one", () => {
    shown.data = database([...cells, property("done", "checkbox")], [row("Rent", { amount: 3 })]);
    const html = draw(<DatabaseRowsView {...node("databaseRows", attrs("amount"))} />);
    expect(classesAt(html, "data-column")).toContain("@[18.75rem]:min-w-28");
    expect(html).toMatch(/<label class="contents [^"]*"><input type="checkbox"/);
  });
});

describe("every widget named for a compact page", () => {
  it("has denser rows, no text under 13 px, and 40 px for what is pressed on a touch screen", () => {
    const data = database([property("amount", "number"), property("kind", "select", { options: [{ id: "a", name: "Rent", color: "blue" }] })], Array.from({ length: 7 }, (_, i) => row(`r${i}`, { amount: i + 1, kind: "a" })));
    shown.data = data;
    const rows = draw(<DatabaseRowsView {...node("databaseRows", { databaseId: "db", viewId: "v", limit: 5, properties: ["amount"] })} />, true);
    expect(classesAt(rows, 'data-row="r0"')).toEqual(expect.arrayContaining(["compact:py-1", "compact:text-[13px]"]));
    expect(rows).toContain("compact:touch:leading-10");
    const chart = draw(<ChartView {...node("chart", { databaseId: "db", viewId: "v", kind: "bar", groupBy: "kind", measure: "amount" })} />, true);
    expect(chart).toMatch(/data-chart-group="[^"]*"/);
    expect(chart).toContain("font-size:13px");
    expect(classesAt(chart, "data-chart-group")).toContain("compact:touch:min-h-10");
    // As before without the setting: a chart's own text size.
    expect(draw(<ChartView {...node("chart", { databaseId: "db", viewId: "v", kind: "bar", groupBy: "kind", measure: "amount" })} />)).toContain("font-size:12px");
    const tasks = draw(<TasksListView {...node("tasksList", { limit: 5 })} />, true);
    expect(classesAt(tasks, 'href="/tasks"')).toEqual(expect.arrayContaining(["compact:text-[13px]", "compact:touch:min-h-10"]));
  });
});
