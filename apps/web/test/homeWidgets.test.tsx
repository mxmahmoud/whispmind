import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { CalendarSource, DatabaseData, DatabaseProperty, DatabaseRow } from "@whispmind/shared";

// The shared UI components read the page's branding tag when they load; there is no page here.
vi.hoisted(() => {
  (globalThis as { document?: unknown }).document = { querySelector: () => null, documentElement: { style: {} } };
});

import { ColumnValues } from "../src/buttons/ButtonEditor";
import { settingsAnchor, upcomingOf } from "../src/editor/HomeWidgets";

const property = (id: string, type: DatabaseProperty["type"], config: DatabaseProperty["config"] = {}) =>
  ({ id, databaseId: "db", name: id, type, config, position: 0 }) as DatabaseProperty;

const row = (id: string, values: Record<string, unknown>) => ({ id, title: id, icon: null, values }) as unknown as DatabaseRow;

const status = property("state", "status", {
  options: [
    { id: "open", name: "Open", color: "gray", group: "todo" },
    { id: "doing", name: "Scheduled", color: "blue", group: "in_progress" },
    { id: "paid", name: "Paid", color: "green", group: "done" },
  ],
});

const source: CalendarSource = { databaseId: "db", propertyId: "due", color: "green" };
const loaded = (properties: DatabaseProperty[], rows: DatabaseRow[]) => [
  { source, data: { id: "db", title: "Payments", properties, rows } as unknown as DatabaseData },
];
const upcoming = (properties: DatabaseProperty[], rows: DatabaseRow[]) =>
  upcomingOf(loaded(properties, rows), "2030-01-01", "2030-01-15").map((e) => e.row.id);
const due = (day: string) => ({ start: day, end: null });

describe("the upcoming widget", () => {
  const dated = property("due", "date");

  it("leaves out rows whose status is done, whatever the option is called", () => {
    const rows = [
      row("open", { due: due("2030-01-02"), state: "open" }),
      row("paid", { due: due("2030-01-02"), state: "paid" }),
      row("scheduled", { due: due("2030-01-03"), state: "doing" }),
      row("none", { due: due("2030-01-04") }),
    ];
    expect(upcoming([dated, status], rows)).toEqual(["open", "scheduled", "none"]);
  });

  it("keeps every dated row of a database without a status column", () => {
    const box = property("sent", "checkbox");
    const choice = property("kind", "select", { options: [{ id: "paid", name: "Done", color: "gray" }] });
    const rows = [row("ticked", { due: due("2030-01-02"), sent: true }), row("chosen", { due: due("2030-01-03"), kind: "paid" })];
    expect(upcoming([dated, box, choice], rows)).toEqual(["ticked", "chosen"]);
  });

  it("lists the days of the period, soonest first", () => {
    const rows = [row("later", { due: due("2030-01-10") }), row("past", { due: due("2029-12-31") }), row("soon", { due: due("2030-01-01") }), row("far", { due: due("2030-02-01") })];
    expect(upcoming([dated], rows)).toEqual(["soon", "later"]);
  });

  it("lists a day by the clock, also where the afternoon begins with 1 again", () => {
    const rows = ["2030-01-02T13:00", "2030-01-02T10:00", "2030-01-02", "2030-01-02T09:00"].map((at) => row(at.slice(11) || "all day", { due: due(at) }));
    expect(upcoming([dated], rows)).toEqual(["all day", "09:00", "10:00", "13:00"]);
  });

  it("goes on with a time that can't be read, as a script may store one, and shows none", () => {
    const found = upcomingOf(loaded([dated], [row("ten", { due: due("2030-01-02T10:00") }), row("odd", { due: due("2030-01-02T25:70") })]), "2030-01-01", "2030-01-15");
    expect(found.map((e) => [e.row.id, e.time?.replace(/\u202f/g, " ")])).toEqual([["odd", undefined], ["ten", "10:00 AM"]]);
  });
});

describe("the settings of a rows widget", () => {
  it("stay beside the block's own element, which outlives the button that opened them", () => {
    const block = {} as HTMLElement;
    const inBlock = { closest: (selector: string) => (selector === ".react-renderer" ? block : null) } as unknown as HTMLElement;
    expect(settingsAnchor(inBlock)).toBe(block);
    const alone = { closest: () => null } as unknown as HTMLElement;
    expect(settingsAnchor(alone)).toBe(alone);
  });
});

describe("the column values of a step", () => {
  const draw = (values: Record<string, string>) => renderToStaticMarkup(<ColumnValues properties={[status]} values={values} onChange={() => {}} />);

  it("shows an option named by its id by the option's name", () => {
    const out = draw({ state: "open" });
    expect(out).toContain('value="Open"');
    expect(out).not.toContain('value="open"');
  });

  it("shows any other text as it is written", () => {
    expect(draw({ state: "{{row.state}}" })).toContain('value="{{row.state}}"');
    expect(draw({ state: "Paid" })).toContain('value="Paid"');
  });
});
