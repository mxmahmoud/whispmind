import { describe, expect, it } from "vitest";
import { menuPlace } from "../src/editor/selectionMenuPlace";

// The text of a page from 432 to 1104, of which the window shows 860 pixels.
const text = { left: 432, right: 1104 };
const seen = { top: 0, bottom: 860 };
const sides = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
const of = (selection: ReturnType<typeof sides>) => {
  const { left, top, right, bottom, x, y, width, height } = menuPlace(selection, text, seen);
  expect([x, y, width, height]).toEqual([left, top, right - left, bottom - top]);
  return [left, top, right, bottom];
};

describe("the menu at a selection", () => {
  it("stands at the selection where all of it is seen, above it or below", () => {
    for (const all of [sides(500, 300, 700, 330), sides(500, 10, 700, 200), sides(500, 300, 700, 900)]) expect(of(all)).toEqual([all.left, all.top, all.right, all.bottom]);
  });

  it("stands at the code that is seen of a long line that was scrolled, and not over the sidebar", () => {
    expect(of(sides(-1200, 320, 1090, 336))).toEqual([432, 320, 1090, 336]);
    expect(of(sides(500, 320, 2600, 336))).toEqual([500, 320, 1104, 336]);
    // Scrolled away sideways, with nothing of it left.
    expect(of(sides(-1200, 320, -900, 336))).toEqual([432, 320, 432, 336]);
  });

  it("stands over the end of a selection that fills all that is seen, with room for itself", () => {
    const [, top, , bottom] = of(sides(500, -700, 700, 868));
    expect(top).toBe(-700);
    // 8 pixels between them, and 38 of its own.
    expect(bottom! + 8 + 38).toBeLessThanOrEqual(860);
    expect(bottom).toBeGreaterThan(780);
    // Not when the page was scrolled on, and the selection is out of sight.
    expect(of(sides(500, -900, 700, -200))).toEqual([500, -900, 700, -200]);
    expect(of(sides(500, 900, 700, 1700))).toEqual([500, 900, 700, 1700]);
  });
});
