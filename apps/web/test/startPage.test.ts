import { describe, expect, it, vi } from "vitest";

// The session and API modules read the page when they load; there is no page here.
vi.hoisted(() => {
  (globalThis as { document?: unknown }).document = { querySelector: () => null, documentElement: {} };
});

import { canBeStartPage } from "../src/lib/home";

describe("which pages can be the start page", () => {
  it("accepts a page or a database", () => {
    expect(canBeStartPage({ kind: "page", template: false })).toBe(true);
    expect(canBeStartPage({ kind: "database", template: false })).toBe(true);
  });

  it("refuses rows and templates, as the server does", () => {
    expect(canBeStartPage({ kind: "row", template: false })).toBe(false);
    expect(canBeStartPage({ kind: "page", template: true })).toBe(false);
    expect(canBeStartPage({ kind: "database", template: true })).toBe(false);
  });
});
