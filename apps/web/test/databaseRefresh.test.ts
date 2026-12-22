import { describe, expect, it, vi } from "vitest";
import { dbKey, staleAfterCell } from "../src/database/hooks";

// The shared UI components read the page's branding tag when they load; there is no page here.
vi.hoisted(() => {
  (globalThis as { document?: unknown }).document = { querySelector: () => null, documentElement: {} };
});

describe("what is read again after a changed cell", () => {
  const queries = [dbKey("db1"), ["database", "db1", "page1", "block1"], dbKey("db2"), ["databases"], ["page", "db1"]];
  const stale = (others: boolean) => queries.filter((key) => staleAfterCell(key, "db1", others));

  it("leaves the database of the cell alone: the answer holds the row", () => {
    expect(stale(false)).toEqual([dbKey("db2")]);
  });

  it("reads it again, in every view that shows it, when other rows may have changed", () => {
    expect(stale(true)).toEqual([dbKey("db1"), ["database", "db1", "page1", "block1"], dbKey("db2")]);
  });
});
