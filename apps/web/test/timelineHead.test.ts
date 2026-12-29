import { describe, expect, it, vi } from "vitest";
import { shiftDate } from "@whispmind/shared";

// The shared UI components read the page as they load.
vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { dependencyPath, monthHeads } from "../src/database/TimelineView";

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

describe("the arrow of a dependency", () => {
  it("leaves the end of a bar and enters the start of the next", () => {
    expect(dependencyPath(100, 10, 200, 44)).toEqual({ d: "M100,10 H108 V44 H199", late: false });
    expect(dependencyPath(100, 10, 60, 44)).toEqual({ d: "M100,10 H108 V27 H50 V44 H59", late: true });
  });

  it("is the same one mirrored where the days go to the left", () => {
    // In a plot 1000 wide: 1000 - x.
    expect(dependencyPath(900, 10, 800, 44, -1)).toEqual({ d: "M900,10 H892 V44 H801", late: false });
    expect(dependencyPath(900, 10, 940, 44, -1)).toEqual({ d: "M900,10 H892 V27 H950 V44 H941", late: true });
  });
});
