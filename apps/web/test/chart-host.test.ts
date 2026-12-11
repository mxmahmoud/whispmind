import { expect, it } from "vitest";
import { hostRelationProperty, rowsLinkedToHost, type DatabaseRow } from "@whispmind/shared";

const row = (id: string, links: unknown): DatabaseRow => ({ id, title: id, values: { rel: links } } as unknown as DatabaseRow);

it("keeps only rows whose relation links to the host page", () => {
  const rows = [row("a", ["host", "other"]), row("b", ["other"]), row("c", null), row("d", "host")];
  expect(rowsLinkedToHost(rows, { id: "rel" }, "host").map(r => r.id)).toEqual(["a"]);
  expect(rowsLinkedToHost(rows, { id: "rel" }, null)).toEqual([]);
});

it("accepts only configured relation properties as host relations", () => {
  expect(hostRelationProperty({ type: "relation", config: { databaseId: "x" } })).toBe(true);
  expect(hostRelationProperty({ type: "relation", config: {} })).toBe(false);
  expect(hostRelationProperty({ type: "text", config: {} })).toBe(false);
});
