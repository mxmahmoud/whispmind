import { MemoryRouter } from "react-router-dom";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { localDay, shiftDate, type DatabaseProperty, type DatabaseRow } from "@whispmind/shared";

// The entries of a day in a calendar: by the clock, whatever the order of the rows.

vi.hoisted(() => {
  // The shared UI components read the page as they load; the editor, reached through the row preview, too.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});

import { CalendarGrid, placeRow, type CalendarEntry } from "../src/database/Calendar";

const today = localDay(new Date());
const due = { id: "due", databaseId: "db", name: "Due", type: "date", config: {}, position: 0 } as DatabaseProperty;

/** What the calendar of this week lists on a day, for rows with these dates in this order. */
function listed(day: string, dates: Record<string, { start: string; end?: string }>) {
  const entries = new Map<string, CalendarEntry[]>();
  for (const [id, value] of Object.entries(dates)) {
    const row = { id, title: id, icon: null, values: { due: value } } as unknown as DatabaseRow;
    placeRow(entries, { key: id, row, href: `/page/${id}`, movable: false }, due);
  }
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <CalendarGrid mode="week" onMode={() => {}} entries={entries} />
    </MemoryRouter>,
  );
  const cell = html.split('role="gridcell"').find((part) => part.includes(`data-day="${day}"`))!;
  return [...cell.matchAll(/data-row="([^"]*)"/g)].map((m) => m[1]);
}

it("stand by the clock, also where the afternoon begins with 1 again", () => {
  const at = (time: string) => ({ start: `${today}T${time}` });
  expect(listed(today, { evening: at("18:00"), one: at("13:00"), ten: at("10:00"), nine: at("09:00") })).toEqual(["nine", "ten", "one", "evening"]);
});

it("begin with those over several days, the earliest first, and those without a time", () => {
  expect(
    listed(today, {
      early: { start: `${today}T07:00` },
      "all day": { start: today },
      trip: { start: today, end: shiftDate(today, 2) },
      "also all day": { start: today },
      fair: { start: `${shiftDate(today, -1)}T12:00`, end: shiftDate(today, 1) },
    }),
  ).toEqual(["fair", "trip", "all day", "also all day", "early"]);
});
