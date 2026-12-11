import { describe, expect, it } from "vitest";
import { shortcutsFolded, shortcutsStyleOf, SHORTCUTS_FOLDED_KEY } from "../src/lib/shortcuts";

describe("sidebar shortcuts", () => {
  it("default to icons on phones and to the list elsewhere", () => {
    expect(shortcutsStyleOf(null, true)).toBe("icons");
    expect(shortcutsStyleOf(null, false)).toBe("list");
    expect(shortcutsStyleOf("", true)).toBe("icons");
    expect(shortcutsStyleOf("garbage", false)).toBe("list");
  });

  it("keep a saved choice on any screen", () => {
    expect(shortcutsStyleOf("list", true)).toBe("list");
    expect(shortcutsStyleOf("icons", false)).toBe("icons");
  });

  it("are shown unless folded, and survive unreadable storage", () => {
    expect(shortcutsFolded({ getItem: () => null })).toBe(false);
    expect(shortcutsFolded({ getItem: (k) => (k === SHORTCUTS_FOLDED_KEY ? "1" : null) })).toBe(true);
    expect(
      shortcutsFolded({
        getItem: () => {
          throw new Error("blocked");
        },
      }),
    ).toBe(false);
  });
});
