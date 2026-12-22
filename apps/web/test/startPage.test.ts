import { describe, expect, it, vi } from "vitest";

// The session and API modules read the page when they load; there is no page here.
vi.hoisted(() => {
  (globalThis as { document?: unknown }).document = { querySelector: () => null, documentElement: {} };
});

import { QueryClient } from "@tanstack/react-query";
import { canBeStartPage, hasHome, homeKey } from "../src/lib/home";
import { refreshTree } from "../src/lib/live";
import { refreshPages } from "../src/lib/queries";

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

describe("what opens at start", () => {
  const stale = (qc: QueryClient) => qc.getQueryState(homeKey)?.isInvalidated;
  const loaded = () => {
    const qc = new QueryClient();
    qc.setQueryData(homeKey, { pageId: "p1", personalPageId: "p0", custom: true });
    return qc;
  };

  it("is asked for again when a page went to the trash or came back, here or elsewhere", async () => {
    const here = loaded();
    expect(stale(here)).toBe(false);
    await refreshPages(here);
    expect(stale(here)).toBe(true);
    for (const workspaceId of ["w1", undefined]) {
      const elsewhere = loaded();
      await refreshTree(elsewhere, workspaceId);
      expect(stale(elsewhere)).toBe(true);
    }
  });

  it("is not asked for by guests, who have none, nor before someone has signed in", () => {
    expect(hasHome({ role: "guest" })).toBe(false);
    expect(hasHome(null)).toBe(false);
    expect(hasHome({ role: "member" })).toBe(true);
    expect(hasHome({ role: "admin" })).toBe(true);
  });
});
