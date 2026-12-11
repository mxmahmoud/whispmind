import { describe, expect, it } from "vitest";
import type { ViewConfig } from "@whispmind/shared";
import { storedFormatRules } from "../src/database/FormatRules";

describe("conditional formatting panel", () => {
  // The panel adopts the stored rules whenever their identity changes; a fresh empty array on each render
  // made it update itself forever (blank page) as soon as it rendered twice on a view without rules.
  it("sees the same rules on every render of a view that has none", () => {
    expect(storedFormatRules({} as ViewConfig)).toBe(storedFormatRules({} as ViewConfig));
  });

  it("keeps the stored rules as they are", () => {
    const rules = [{ id: "r1", condition: { mode: "and", children: [] }, target: "row", style: { background: "red" } }] as unknown as ViewConfig["formatRules"];
    expect(storedFormatRules({ formatRules: rules } as ViewConfig)).toBe(rules);
  });
});
