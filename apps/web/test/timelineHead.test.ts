import { describe, expect, it, vi } from "vitest";
import { shiftDate } from "@whispmind/shared";

// The shared UI components read the page as they load.
vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { monthHeads } from "../src/database/TimelineView";

const from = (day: string, count: number) => Array.from({ length: count }, (_, i) => shiftDate(day, i));

describe("the months over a timeline", () => {
  // 14 pixels a day in weeks, 36 in days.
  it("leave out the first one where the next would be written over it", () => {
    expect(monthHeads(from("2027-03-28", 60), 14)).toEqual(["2027-04-01", "2027-05-01"]);
    expect(monthHeads(from("2027-03-23", 60), 14)).toEqual(["2027-03-23", "2027-04-01", "2027-05-01"]);
    expect(monthHeads(from("2027-03-30", 42), 36)).toEqual(["2027-04-01", "2027-05-01"]);
    expect(monthHeads(from("2027-03-28", 42), 36)).toEqual(["2027-03-28", "2027-04-01", "2027-05-01"]);
  });

  it("name one that begins with the first day shown once", () => {
    expect(monthHeads(from("2027-04-01", 40), 14)).toEqual(["2027-04-01", "2027-05-01"]);
  });
});
