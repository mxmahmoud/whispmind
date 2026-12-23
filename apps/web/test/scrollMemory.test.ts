import { describe, expect, it } from "vitest";
import { scrollPlace, whereToArrive } from "../src/lib/scrollMemory";

// Where a page is shown on arriving at it (the hook that does it is in scrollMemoryHook.test.tsx).

const arrive = (type: "POP" | "PUSH" | "REPLACE", over: { samePlace?: boolean; hash?: string; saved?: number } = {}) =>
  whereToArrive({ type, samePlace: false, hash: "", saved: undefined, ...over });

describe("how far down a page is shown", () => {
  it("puts Back and Forward at the remembered height", () => {
    expect(arrive("POP", { saved: 2058 })).toBe(2058);
    expect(arrive("POP", { saved: 0 })).toBe(0);
    // Back out of a side panel, and to a section of My account.
    expect(arrive("POP", { saved: 700, samePlace: true })).toBe(700);
    expect(arrive("POP", { saved: 700, hash: "#api" })).toBe(700);
  });

  it("starts at the top where no height is remembered", () => {
    expect(arrive("POP")).toBe(0);
  });

  it("starts at the top for a followed link, also to a page seen before", () => {
    for (const type of ["PUSH", "REPLACE"] as const) {
      expect(arrive(type)).toBe(0);
      expect(arrive(type, { saved: 900 })).toBe(0);
    }
  });

  it("stays put when only what follows ? or # changes", () => {
    for (const type of ["PUSH", "REPLACE", "POP"] as const) expect(arrive(type, { samePlace: true })).toBeNull();
    expect(arrive("PUSH", { samePlace: true, hash: "#api" })).toBeNull();
  });

  it("leaves a link to a block or a to-do to the editor, on Back too", () => {
    for (const hash of ["#block-ab12", "#task-3"]) {
      expect(arrive("PUSH", { hash })).toBe(0);
      expect(arrive("POP", { hash, saved: 900 })).toBe(0);
      expect(arrive("POP", { hash, saved: 900, samePlace: true })).toBeNull();
    }
  });
});

describe("which addresses are one place", () => {
  it("takes the list of routines and an open routine as one place", () => {
    for (const path of ["/routines", "/routines/abc", "/routines/new"]) expect(scrollPlace(path)).toBe("/routines");
  });

  it("takes two sections of Administration, and two pages, as two places", () => {
    expect(scrollPlace("/admin/users")).not.toBe(scrollPlace("/admin/sso"));
    expect(scrollPlace("/page/a")).not.toBe(scrollPlace("/page/b"));
    expect(scrollPlace("/routines-of-mine")).toBe("/routines-of-mine");
  });
});
