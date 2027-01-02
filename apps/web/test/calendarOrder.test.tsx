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

// A Wednesday: the calendar shows this week only, and on its last day what goes on past midnight would have no second day.
vi.useFakeTimers({ now: new Date(2027, 0, 6, 12), toFake: ["Date"] });
const today = localDay(new Date());
const due = { id: "due", databaseId: "db", name: "Due", type: "date", config: {}, position: 0 } as DatabaseProperty;

/** The calendar of this week, for rows with these dates in this order. */
function drawn(dates: Record<string, { start: string; end?: string }>) {
  const entries = new Map<string, CalendarEntry[]>();
  for (const [id, value] of Object.entries(dates)) {
    const row = { id, title: id, icon: null, values: { due: value } } as unknown as DatabaseRow;
    placeRow(entries, { key: id, row, href: `/page/${id}`, movable: false }, due);
  }
  return renderToStaticMarkup(
    <MemoryRouter>
      <CalendarGrid mode="week" onMode={() => {}} entries={entries} />
    </MemoryRouter>,
  );
}
/** What it lists on a day. */
function listed(day: string, dates: Record<string, { start: string; end?: string }>) {
  const cell = drawn(dates).split('role="gridcell"').find((part) => part.includes(`data-day="${day}"`))!;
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

it("have one that begins at a time and goes on past midnight by the clock on its first day, and on top on the next", () => {
  const night = { start: `${today}T22:00`, end: `${shiftDate(today, 1)}T01:00` };
  expect(listed(today, { night, early: { start: `${today}T06:30` }, late: { start: `${today}T23:00` }, "all day": { start: today } })).toEqual(["all day", "early", "night", "late"]);
  // Another such night, on its second day.
  const last = { start: `${shiftDate(today, -1)}T22:00`, end: `${today}T01:00` };
  expect(listed(today, { early: { start: `${today}T00:30` }, "all day": { start: today }, last })).toEqual(["last", "all day", "early"]);
});

it("have their time as the interface reads it, also beside a name that runs the other way", () => {
  const meeting = { start: `${today}T09:00`, end: `${today}T10:30` };
  const night = { start: `${today}T22:00`, end: `${shiftDate(today, 1)}T01:00` };
  const shown = (name: string, value: { start: string; end: string }) => drawn({ [name]: value }).split(`data-row="${name}"`).slice(1).map((part) => part.slice(0, part.indexOf("</div>")));
  // The name is a box of its own, cut at its own end; what holds the time has no direction of its own.
  const [one] = shown("اجتماع", meeting);
  expect(one).toMatch(/><span class="[^"]*sm:flex"><span class="[^"]*">9:00 AM–10:30 AM<\/span><span dir="rtl" class="[^"]*sm:truncate"><bdi>اجتماع<\/bdi><\/span><\/span>$/);
  const [first, last] = shown("اجتماع", night);
  expect(first).toMatch(/><span class="flex"><span class="[^"]*">10:00 PM<\/span><span dir="rtl"/);
  expect(last).toMatch(/<\/span><span class="[^"]*">→ 1:00 AM<\/span><\/span>$/);
  // One in the direction of the interface is drawn in one line with its time.
  for (const part of [...shown("Meeting", meeting), ...shown("Meeting", night)]) expect(part).not.toMatch(/dir=|flex/);
  const root = document.documentElement;
  root.dir = "rtl";
  try {
    expect(shown("Meeting", meeting)[0]).toMatch(/9:00 AM–10:30 AM<\/span><span dir="ltr"/);
    expect(shown("اجتماع", meeting)[0]).not.toContain("dir=");
  } finally {
    root.dir = "";
  }
});

it("have their time whole on a narrow phone, and the arrows of the calendar stay beside \"Today\"", () => {
  const html = drawn({ early: { start: `${today}T06:30` }, night: { start: `${today}T22:00`, end: `${shiftDate(today, 1)}T01:00` } });
  const time = (text: string) => new RegExp(`<span class="([^"]*)">${text}`).exec(html)![1]!.split(" ");
  // A box of its own, so that a long name begins below it as a whole. Not on the bar of a night, which is one line with dots at its end.
  expect(time("6:30")).toEqual(expect.arrayContaining(["break-normal", "max-sm:inline-block"]));
  expect(time("10:00")).not.toContain("max-sm:inline-block");
  const group = html.slice(html.indexOf("data-calendar-steps"), html.indexOf('role="grid"'));
  expect(group.match(/<button/g)).toHaveLength(3);
  expect(/^[^>]*class="([^"]*)"/.exec(group)![1]!.split(" ")).toEqual(["flex", "items-center", "gap-1"]);
});
