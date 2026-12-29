import { describe, expect, it } from "vitest";
import { hugPlace, outgrown, panelLeft, panelTop } from "../src/database/Popover";

const WINDOW = 700;

describe("where a floating panel goes", () => {
  it("is under its anchor, or above it when there is no room below", () => {
    expect(panelTop({ top: 100, bottom: 130 }, 200, WINDOW)).toBe(134);
    expect(panelTop({ top: 500, bottom: 530 }, 200, WINDOW)).toBe(296);
    // No room above either: from the top of the window.
    expect(panelTop({ top: 300, bottom: 330 }, 500, WINDOW)).toBe(8);
  });

  it("begins where its anchor does, or ends where it does", () => {
    // "New routine" at the right of its page, in a window of 1280 px.
    const button = { left: 999, right: 1120 };
    expect(panelLeft(button, 420, 1280)).toBe(852);
    expect(panelLeft({ left: 300, right: 420 }, 420, 1280)).toBe(300);
    expect(panelLeft(button, 420, 1280, "end")).toBe(700);
    // Never out of the window, on either side.
    expect(panelLeft({ left: 40, right: 160 }, 420, 1280, "end")).toBe(8);
    expect(panelLeft({ left: 1200, right: 1279 }, 420, 1280, "end")).toBe(852);
  });

  it("begins at the right of its anchor in a right-to-left interface, and ends at its left", () => {
    const button = { left: 160, right: 281 };
    expect(panelLeft({ left: 860, right: 980 }, 420, 1280, "start", true)).toBe(560);
    expect(panelLeft(button, 420, 1280, "end", true)).toBe(160);
    expect(panelLeft(button, 420, 1280, "start", true)).toBe(8);
    expect(panelLeft({ left: 1240, right: 1270 }, 420, 1280, "end", true)).toBe(852);
    // A right-click: a point, from which the menu opens towards the end of the line.
    expect(panelLeft({ left: 700, right: 700 }, 240, 1280, "start", true)).toBe(460);
  });

  it("moves a panel that has grown out of the window", () => {
    // "Later" on a small screen: the date field and its button open in a menu that fitted without them.
    const anchor = { top: 516, bottom: 552 };
    const top = panelTop(anchor, 128, WINDOW);
    expect(top).toBe(556);
    expect(outgrown(top, 128, anchor, WINDOW)).toBe(false);
    expect(outgrown(top, 194, anchor, WINDOW)).toBe(true);
    const above = panelTop(anchor, 194, WINDOW);
    expect(above + 194).toBeLessThanOrEqual(anchor.top);
    expect(outgrown(above, 194, anchor, WINDOW)).toBe(false);
    // Above its anchor, growing further would cover it.
    expect(outgrown(above, 230, anchor, WINDOW)).toBe(true);
  });

  it("leaves a panel that got smaller, or still fits, where it is", () => {
    const anchor = { top: 516, bottom: 552 };
    const above = panelTop(anchor, 300, WINDOW);
    expect(outgrown(above, 60, anchor, WINDOW)).toBe(false);
    expect(outgrown(134, 400, { top: 100, bottom: 130 }, WINDOW)).toBe(false);
  });
});

describe("where a panel that keeps a field against its cell goes", () => {
  const cell = (top: number) => ({ top, bottom: top + 34 });

  it("opens under the cell when it fits", () => {
    expect(hugPlace(cell(100), 300, WINDOW)).toEqual({ top: 138, side: "below" });
  });

  it("opens above a cell near the bottom, its bottom edge against the cell", () => {
    const placed = hugPlace(cell(600), 300, WINDOW);
    expect(placed.side).toBe("above");
    expect(placed.top + 300).toBe(596);
  });

  it("stays above while its list gets shorter, still against the cell", () => {
    // One option left: there is room under the cell now, but the field must not jump there while one types.
    const placed = hugPlace(cell(600), 60, WINDOW, "above");
    expect(placed.side).toBe("above");
    expect(placed.top + 60).toBe(596);
  });

  it("goes above when what it shows grows past the bottom of the window", () => {
    // The relation menu: it opens with its field alone, then the rows of the other database arrive.
    const opened = hugPlace(cell(450), 40, WINDOW);
    expect(opened).toEqual({ top: 488, side: "below" });
    const loaded = hugPlace(cell(450), 300, WINDOW, opened.side);
    expect(loaded.side).toBe("above");
    expect(loaded.top + 300).toBe(446);
  });

  it("never goes past the top of the window", () => {
    expect(hugPlace(cell(400), 500, WINDOW)).toEqual({ top: 8, side: "above" });
  });

  it("goes back under the cell once it is too tall for the room above and there is room below", () => {
    expect(hugPlace(cell(200), 180, WINDOW, "above")).toEqual({ top: 16, side: "above" });
    // From above it would cover its cell.
    expect(hugPlace(cell(200), 300, WINDOW, "above")).toEqual({ top: 238, side: "below" });
  });

  it("stays above, from the top of the window, when there is no room on either side", () => {
    expect(hugPlace(cell(300), 500, WINDOW, "above")).toEqual({ top: 8, side: "above" });
  });
});
