import { expect, it } from "vitest";
import { labelledOnCard, shownOnCard } from "../src/database/cardValues";

it("keeps unchecked checkboxes visible on cards, and hides other empty values", () => {
  expect(shownOnCard({ type: "checkbox" }, false)).toBe(true);
  expect(shownOnCard({ type: "checkbox" }, null)).toBe(true);
  expect(shownOnCard({ type: "checkbox" }, undefined)).toBe(true);
  expect(shownOnCard({ type: "text" }, "")).toBe(false);
  expect(shownOnCard({ type: "multi_select" }, [])).toBe(false);
  expect(shownOnCard({ type: "number" }, 0)).toBe(true);
});

it("names the property of values that don't say what they are", () => {
  for (const type of ["checkbox", "number", "currency", "percent", "file", "relation", "rollup", "formula"]) expect(labelledOnCard({ type })).toBe(true);
  for (const type of ["text", "select", "status", "multi_select", "date", "person", "url", "unique_id"]) expect(labelledOnCard({ type })).toBe(false);
});
