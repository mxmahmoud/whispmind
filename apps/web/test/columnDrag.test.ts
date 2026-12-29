import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clampOffset, COLUMN_LIFT_PX, columnLefts, dropIndex, moveVisibleColumn, shiftOf, slotOffset, trackColumnDrag } from "../src/database/columnDrag";

// A table column moved by its header: where it lands, what the pointer does, and what its colours are meanwhile.

// The title (260), then columns of 180, 100, 180 and 200.
const widths = [260, 180, 100, 180, 200];

describe("dropIndex", () => {
  it("stays in place until its leading edge passes the middle of a neighbour", () => {
    expect(columnLefts(widths)).toEqual([0, 260, 440, 540, 720]);
    expect(dropIndex(widths, 3, 0)).toBe(3);
    // Going left: the left edge (540) has to pass the middle of column 2 (490).
    expect(dropIndex(widths, 3, -40)).toBe(3);
    expect(dropIndex(widths, 3, -60)).toBe(2);
    // Going right: the right edge (440) has to pass the same middle.
    expect(dropIndex(widths, 1, 40)).toBe(1);
    expect(dropIndex(widths, 1, 60)).toBe(2);
  });

  it("goes as far as the pointer, both ways", () => {
    expect(dropIndex(widths, 4, -500)).toBe(1);
    expect(dropIndex(widths, 1, 500)).toBe(4);
  });

  it("reaches the last place with columns of the same width, held at the table's edge", () => {
    const same = [260, 180, 180, 180];
    expect(dropIndex(same, 2, clampOffset(same, 2, 1000))).toBe(3);
    expect(dropIndex(same, 2, clampOffset(same, 2, -1000))).toBe(0);
  });

  it("reaches both ends with a column wider than its neighbour, held at the edge", () => {
    const wideFirst = [260, 300, 100];
    expect(dropIndex(wideFirst, 1, clampOffset(wideFirst, 1, 1000))).toBe(2);
    const wideLast = [260, 100, 300];
    expect(dropIndex(wideLast, 2, clampOffset(wideLast, 2, -1000), 0)).toBe(1);
  });

  it("never jumps over the fixed title column", () => {
    expect(dropIndex(widths, 2, -1000, 0)).toBe(1);
    expect(dropIndex(widths, 2, -1000)).toBe(0);
  });
});

describe("slotOffset", () => {
  it("is the width of the columns passed over", () => {
    expect(slotOffset(widths, 3, 3)).toBe(0);
    expect(slotOffset(widths, 3, 1)).toBe(-280);
    expect(slotOffset(widths, 1, 3)).toBe(280);
    expect(slotOffset(widths, 1, 4)).toBe(480);
  });
});

describe("shiftOf", () => {
  it("slides the columns between the old and new places by the moved column's width", () => {
    // Column 1 (180 wide) over place 3: columns 2 and 3 slide left.
    expect([0, 2, 3, 4].map((i) => shiftOf(i, 1, 3, 180))).toEqual([0, -180, -180, 0]);
    // Column 4 (200 wide) over place 2: columns 2 and 3 slide right.
    expect([0, 1, 2, 3].map((i) => shiftOf(i, 4, 2, 200))).toEqual([0, 0, 200, 200]);
  });
});

describe("clampOffset", () => {
  it("keeps the column inside the table", () => {
    expect(clampOffset(widths, 1, -1000)).toBe(-260);
    expect(clampOffset(widths, 1, 1000)).toBe(480);
    expect(clampOffset(widths, 1, 50)).toBe(50);
  });
});

describe("moveVisibleColumn", () => {
  const list = (ids: string) => ids.split(" ").map((propertyId) => ({ propertyId, width: propertyId.charCodeAt(0) }));
  const ids = (columns: { propertyId: string }[] | undefined) => columns?.map((c) => c.propertyId).join(" ");
  // H is hidden.
  const all = list("T A H B C");
  const shown = ["T", "A", "B", "C"];

  it("keeps a hidden column beside its neighbour", () => {
    const right = moveVisibleColumn(all, shown, "A", 2);
    expect(ids(right?.columns)).toBe("T H B A C");
    expect(right?.order).toEqual(["T", "B", "A", "C"]);
    const left = moveVisibleColumn(all, shown, "C", 1);
    expect(ids(left?.columns)).toBe("T C A H B");
    expect(left?.order).toEqual(["T", "C", "A", "B"]);
    // Nothing but the place changes.
    expect(left?.columns.find((c) => c.propertyId === "C")).toEqual({ propertyId: "C", width: 67 });
  });

  it("moves to the last place", () => {
    expect(ids(moveVisibleColumn(all, shown, "A", 3)?.columns)).toBe("T H B C A");
    // Also before a hidden column at the end of the list.
    const last = moveVisibleColumn(list("T A B H"), ["T", "A", "B"], "A", 2);
    expect(ids(last?.columns)).toBe("T B A H");
    expect(last?.order).toEqual(["T", "B", "A"]);
  });

  it("returns null for the same place, a column not shown and a place outside", () => {
    expect(moveVisibleColumn(all, shown, "A", 1)).toBeNull();
    expect(moveVisibleColumn(all, shown, "H", 1)).toBeNull();
    expect(moveVisibleColumn(all, shown, "X", 1)).toBeNull();
    expect(moveVisibleColumn(all, shown, "A", 4)).toBeNull();
    expect(moveVisibleColumn(all, shown, "A", -1)).toBeNull();
  });

  it("leaves the list it is given unchanged", () => {
    moveVisibleColumn(all, shown, "C", 1);
    expect(ids(all)).toBe("T A H B C");
    expect(shown).toEqual(["T", "A", "B", "C"]);
  });
});

/** The window as a browser has it for this: what listens to it, and whether it hears what happens inside the page. */
class Listened extends EventTarget {
  listeners: { type: string; fn: unknown; capture: boolean }[] = [];
  override addEventListener(type: string, fn: any, options?: any) {
    const capture = typeof options === "object" ? !!options?.capture : !!options;
    const known = this.listeners.some((l) => l.type === type && l.fn === fn && l.capture === capture);
    if (!known) this.listeners.push({ type, fn, capture });
    super.addEventListener(type, fn, options);
  }
  override removeEventListener(type: string, fn: any, options?: any) {
    const capture = typeof options === "object" ? !!options?.capture : !!options;
    this.listeners = this.listeners.filter((l) => l.type !== type || l.fn !== fn || l.capture !== capture);
    super.removeEventListener(type, fn, options);
  }
  /** What is still listened to. */
  get heard() {
    return this.listeners.map((l) => l.type).sort();
  }
}

describe("trackColumnDrag", () => {
  let target: Listened;
  /** What was reported, in order. */
  let told: unknown[];
  let scroll = 0;
  beforeEach(() => {
    vi.useFakeTimers();
    target = new Listened();
    told = [];
    scroll = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Column 1 of `widths` is pressed at 300. */
  const press = (sign: 1 | -1 = 1) =>
    trackColumnDrag({
      widths,
      from: 1,
      fixed: 0,
      x: 300,
      pointerId: 1,
      sign,
      scrolled: () => scroll,
      onLift: () => told.push("lift"),
      onMove: (dx, to) => told.push([dx, to]),
      onEnd: (to) => told.push({ end: to }),
      target: target as unknown as Window,
    });
  /** Something happens; tells whether its default was prevented and whether it was stopped. */
  const send = (type: string, over: object = {}) => {
    const event = Object.assign(new Event(type, { cancelable: true }), over);
    target.dispatchEvent(event);
    return { prevented: event.defaultPrevented, stopped: event.cancelBubble };
  };
  const pointer = (type: string, clientX: number, over: object = {}) => send(type, { clientX, pointerId: 1, buttons: type === "pointermove" ? 1 : 0, ...over });
  const click = () => send("click");
  const swallowed = { prevented: true, stopped: true };
  const untouched = { prevented: false, stopped: false };

  it("counts along the line where the columns go to the left", () => {
    press(-1);
    // To the left is on: past the middle of the next column, which stands there.
    pointer("pointermove", 240);
    expect(told).toEqual(["lift", [60, 2]]);
    // The table scrolled 40 px further to the left, which counts below zero there.
    scroll = -40;
    pointer("pointermove", 240);
    expect(told.at(-1)).toEqual([100, 2]);
    scroll = 0;
    // To the right is back: no further than the title, whose place it doesn't take.
    pointer("pointermove", 900);
    expect(told.at(-1)).toEqual([-260, 1]);
    pointer("pointerup", 900);
    expect(told.at(-1)).toEqual({ end: 1 });
  });

  it("a press that stays within 4 pixels lifts nothing and swallows no click", () => {
    expect(COLUMN_LIFT_PX).toBe(4);
    press();
    pointer("pointermove", 303);
    pointer("pointermove", 297);
    pointer("pointerup", 297);
    expect(told).toEqual([]);
    expect(click()).toEqual(untouched);
    expect(target.heard).toEqual([]);
  });

  it("lifts once and reports offset and place", () => {
    const track = press();
    pointer("pointermove", 304);
    pointer("pointermove", 360);
    // Beyond the table: the column stops at its edge, the pointer goes on.
    pointer("pointermove", 2000);
    pointer("pointermove", -2000);
    expect(told).toEqual(["lift", [4, 1], [60, 2], [480, 4], [-260, 1]]);
    expect(track.x()).toBe(-2000);
  });

  it("a release drops at the place reached and swallows the click that follows", () => {
    press();
    pointer("pointermove", 360);
    pointer("pointerup", 360);
    expect(told.at(-1)).toEqual({ end: 2 });
    expect(click()).toEqual(swallowed);
    // Only that one.
    expect(click()).toEqual(untouched);
    vi.runAllTimers();
    expect(target.heard).toEqual([]);
  });

  it("a release that brings no click leaves the next one alone", () => {
    press();
    pointer("pointermove", 360);
    pointer("pointerup", 360);
    vi.runAllTimers();
    expect(click()).toEqual(untouched);
  });

  it("a release at its own place is told too", () => {
    press();
    pointer("pointermove", 360);
    pointer("pointermove", 301);
    pointer("pointerup", 301);
    expect(told.at(-1)).toEqual({ end: 1 });
    expect(click()).toEqual(swallowed);
  });

  it("a cancelled pointer is no drop", () => {
    press();
    pointer("pointermove", 360);
    pointer("pointercancel", 360);
    expect(told.at(-1)).toEqual({ end: null });
    expect(target.heard).toEqual([]);
    // Nothing more comes of it.
    pointer("pointerup", 360);
    expect(told.filter((entry) => typeof entry === "object" && "end" in entry!)).toEqual([{ end: null }]);
    expect(click()).toEqual(untouched);
  });

  it("Escape is no drop, goes no further, and the release after it opens nothing", () => {
    press();
    pointer("pointermove", 360);
    expect(send("keydown", { key: "a" })).toEqual(untouched);
    expect(send("keydown", { key: "Escape" })).toEqual(swallowed);
    expect(told.at(-1)).toEqual({ end: null });
    pointer("pointermove", 400);
    expect(told.at(-1)).toEqual({ end: null });
    // A second one is not the column's any more.
    expect(send("keydown", { key: "Escape" })).toEqual(untouched);
    pointer("pointerup", 400);
    expect(click()).toEqual(swallowed);
    vi.runAllTimers();
    expect(target.heard).toEqual([]);
  });

  it("Escape is caught before the rest of the page hears of it", () => {
    press();
    expect(target.listeners.find((l) => l.type === "keydown")?.capture).toBe(true);
  });

  it("Escape before the lift is left alone", () => {
    press();
    pointer("pointermove", 302);
    expect(send("keydown", { key: "Escape" })).toEqual(untouched);
    // The press goes on.
    pointer("pointermove", 360);
    expect(told).toEqual(["lift", [60, 2]]);
  });

  it("the window losing the focus is no drop", () => {
    press();
    pointer("pointermove", 360);
    send("blur");
    expect(told.at(-1)).toEqual({ end: null });
    pointer("pointerup", 360);
    expect(click()).toEqual(swallowed);
    // Only the window's own: a field of the page that loses it would be heard while capturing.
    press();
    expect(target.listeners.find((l) => l.type === "blur")?.capture).toBe(false);
  });

  it("a new press before any release swallows nothing", () => {
    press();
    pointer("pointermove", 360);
    send("keydown", { key: "Escape" });
    // Released outside the window; the next press is a click of its own, wherever it is.
    pointer("pointerdown", 40);
    pointer("pointerup", 40);
    expect(click()).toEqual(untouched);
    expect(target.heard).toEqual([]);
  });

  it("a pointer that moves with no button held is no drop: the release was missed", () => {
    press();
    pointer("pointermove", 360, { buttons: 0 });
    expect(told).toEqual([]);
    expect(target.heard).toEqual([]);
    press();
    pointer("pointermove", 360);
    pointer("pointermove", 380, { buttons: 0 });
    expect(told.at(-1)).toEqual({ end: null });
    expect(target.heard).toEqual([]);
  });

  it("another pointer is ignored", () => {
    press();
    pointer("pointermove", 360, { pointerId: 2 });
    expect(told).toEqual([]);
    pointer("pointermove", 360);
    pointer("pointermove", 100, { pointerId: 2 });
    pointer("pointercancel", 100, { pointerId: 2 });
    pointer("pointerup", 100, { pointerId: 2 });
    expect(told).toEqual(["lift", [60, 2]]);
    pointer("pointerup", 360);
    expect(told.at(-1)).toEqual({ end: 2 });
  });

  it("follows the table as it scrolls", () => {
    const track = press();
    // Not before the lift.
    scroll = 40;
    track.update();
    expect(told).toEqual([]);
    scroll = 0;
    pointer("pointermove", 310);
    scroll = 100;
    track.update();
    expect(told).toEqual(["lift", [10, 1], [110, 2]]);
    pointer("pointerup", 310);
    expect(told.at(-1)).toEqual({ end: 2 });
  });

  it("cancel() gives up a lifted column", () => {
    const track = press();
    pointer("pointermove", 360);
    track.cancel();
    track.cancel();
    expect(told).toEqual(["lift", [60, 2], { end: null }]);
    expect(target.heard).toEqual([]);
    // Before the lift there is nothing to put back.
    told = [];
    press().cancel();
    expect(told).toEqual([]);
    expect(target.heard).toEqual([]);
  });

  it("listens to nothing after the end", () => {
    const track = press();
    expect(target.heard).toEqual(["blur", "keydown", "pointercancel", "pointermove", "pointerup"]);
    pointer("pointermove", 360);
    pointer("pointerup", 360);
    vi.runAllTimers();
    expect(target.heard).toEqual([]);
    const before = told.length;
    pointer("pointermove", 500);
    track.update();
    pointer("pointerup", 500);
    send("blur");
    expect(told).toHaveLength(before);
  });
});

describe("the lifted column and the formatting colours", () => {
  const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");
  /** The declarations of a rule, by its exact selector. */
  const rule = (selector: string) => {
    const at = css.indexOf(`\n${selector} {`);
    expect(at, selector).toBeGreaterThan(0);
    return css.slice(at + 1, css.indexOf("}", at));
  };

  it("lets a cell keep the colour of a rule: of equal weight, the later rule wins", () => {
    // The dark variant adds no weight, or the lifted column's dark background would win.
    expect(css).toContain("@custom-variant dark (&:where(.dark, .dark *));");
    expect(css.indexOf("\n.nt-col-lifted {")).toBeGreaterThan(css.indexOf("\nbody.nt-resizing-columns * {"));
    expect(css.indexOf("\n.nt-col-lifted {")).toBeLessThan(css.indexOf('\n[data-fmt-bg="gray"] {'));
  });

  it("shows the row's colour in a cell that has none of its own", () => {
    expect(rule("[data-fmt-bg] > .nt-col-lifted:not([data-fmt-bg])")).toContain("background-color: inherit;");
  });

  it("covers what it passes over, in light and in dark", () => {
    expect(rule(".nt-col-lifted")).toMatch(/bg-white dark:bg-neutral-900/);
    expect(rule('.nt-col-lifted[role="columnheader"]')).toMatch(/bg-neutral-100 .*dark:bg-neutral-800/);
  });
});
