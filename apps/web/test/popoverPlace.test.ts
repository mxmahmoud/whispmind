import { describe, expect, it } from "vitest";
import { outgrown, panelLeft, panelTop } from "../src/database/Popover";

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
