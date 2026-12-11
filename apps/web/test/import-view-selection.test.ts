import { expect, it } from "vitest";
import { initialDatabaseView, type DatabaseViewInfo } from "@whispmind/shared";

const view = (id: string, importState?: DatabaseViewInfo["importState"]): DatabaseViewInfo =>
  ({ id, name: id, type: "table", config: {}, position: 0, importState });

it("prefers faithful imported views without overriding an existing selection", () => {
  const fallback = view("fallback");
  const degraded = view("degraded", "degraded");
  const faithful = view("faithful", "converted");
  const repaired = view("repaired", "locally_modified");
  const views = [fallback, degraded, faithful, repaired];
  expect(initialDatabaseView(views, null)).toBe(faithful);
  expect(initialDatabaseView(views, "degraded")).toBe(degraded);
  expect(initialDatabaseView(views, "repaired")).toBe(repaired);
  expect(initialDatabaseView([degraded, fallback], null)).toBe(fallback);
  expect(initialDatabaseView([degraded], null)).toBe(degraded);
  expect(initialDatabaseView([], null)).toBeUndefined();
});
