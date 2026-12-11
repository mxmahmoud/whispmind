import { describe, expect, it } from "vitest";
import { chartGroups, statTileValue, type DatabaseData, type DatabaseProperty, type DatabaseRow, type VisualRowKeys } from "@whispmind/shared";

const number: DatabaseProperty = { id: "n", name: "Amount", type: "number", config: {}, position: 0 };
const formula: DatabaseProperty = { id: "f", name: "Computed", type: "formula", config: { expression: "x" }, position: 1 };
const row = (id: string, values: Record<string, unknown>) => ({ id, title: id, values } as unknown as DatabaseRow);
const byGroup = (row: DatabaseRow): VisualRowKeys => {
  const g = row.values.g as string | null | undefined;
  return g === undefined ? { empty: true, computed: true } : g === null ? { empty: true, computed: false } : [{ key: g, label: g }];
};
const empty = { key: "", label: "Empty", order: 1e9 };

// 20 synthetic rows, 3 of them with an empty computed value.
const rows = Array.from({ length: 20 }, (_, i) => row(`r${i}`, { g: i < 3 ? undefined : i % 2 ? "a" : "b", f: i < 3 ? null : { kind: "number", value: 1 } }));

describe("chart empty values", () => {
  it("stays unavailable by default", () => {
    expect(chartGroups(rows, undefined, byGroup, false)).toBeNull();
    expect(chartGroups(rows, formula, () => [{ key: "all", label: "All" }], false)).toBeNull();
  });
  it("groups rows without a group as Empty", () => {
    const result = chartGroups(rows, undefined, byGroup, false, "auto", { emptyValues: "group", emptyKey: empty })!;
    expect(result.groups.find(g => g.label === "Empty")?.value).toBe(3);
    expect(result.groups.reduce((n, g) => n + g.value, 0)).toBe(20);
  });
  it("leaves rows out and counts them", () => {
    const grouped = chartGroups(rows, undefined, byGroup, false, "auto", { emptyValues: "exclude", emptyKey: empty })!;
    expect(grouped.groups.reduce((n, g) => n + g.value, 0)).toBe(17);
    expect(grouped.leftOut).toBe(3);
    const summed = chartGroups(rows, formula, () => [{ key: "all", label: "All" }], false, "auto", { emptyValues: "group", emptyKey: empty })!;
    expect(summed).toMatchObject({ groups: [{ value: 17 }], leftOut: 3 });
  });
  it("keeps formula errors unavailable in every mode", () => {
    const broken = [...rows, row("x", { g: "a", f: { kind: "error", value: "Division by zero." } })];
    for (const emptyValues of ["exclude", "group"] as const) expect(chartGroups(broken, formula, byGroup, false, "auto", { emptyValues, emptyKey: empty })).toBeNull();
  });
  it("keeps stored empty groups in the empty group by default", () => {
    const stored = [row("1", { g: null }), row("2", { g: "a" }), row("3", { g: "a" })];
    expect(chartGroups(stored, undefined, byGroup, false, "auto", { emptyKey: empty })).toEqual({ groups: [{ key: "group:a", label: "a", value: 2 }, { key: "group:", label: "Empty", order: 1e9, value: 1 }], leftOut: 0 });
  });
});

describe("chart groups per linked row", () => {
  // A row linked to several rows counts once in each; identical titles stay distinct groups.
  const links = (ids: string[]): VisualRowKeys => ids.length ? ids.map(id => ({ key: `row:${id}`, label: id.startsWith("same") ? "Same title" : id })) : { empty: true, computed: false };
  const linked = [row("1", { r: ["p1"] }), row("2", { r: ["p1", "p2"] }), row("3", { r: [] }), row("4", { r: ["same1"] }), row("5", { r: ["same2"] })];
  it("counts rows per linked row", () => {
    const groups = chartGroups(linked, undefined, r => links(r.values.r as string[]), false, "auto", { emptyKey: empty })!.groups;
    expect(groups.filter(g => g.label === "Same title")).toHaveLength(2);
    expect(Object.fromEntries(groups.filter(g => g.label !== "Same title").map(g => [g.label, g.value]))).toEqual({ p1: 2, p2: 1, Empty: 1 });
  });
});

describe("chart Others", () => {
  const many = Array.from({ length: 15 }, (_, i) => row(String(i), { n: 15 - i }));
  const keys = (r: DatabaseRow): VisualRowKeys => [{ key: r.id, label: `G${r.id}` }];
  it("folds beyond 12 groups by default", () => expect(chartGroups(many, number, keys, false)!.groups).toHaveLength(12));
  it("lists every group when off", () => expect(chartGroups(many, number, keys, false, "auto", { others: { enabled: false, maxGroups: 6, label: "Rest" } })!.groups).toHaveLength(15));
  it("folds from the chosen rank under the chosen name", () => {
    const groups = chartGroups(many, number, keys, false, "auto", { others: { enabled: true, maxGroups: 6, label: "Rest" } })!.groups;
    expect(groups).toHaveLength(6);
    expect(groups.at(-1)).toMatchObject({ key: "other", label: "Rest", value: 10 * 11 / 2 });
  });
});

describe("stat tiles", () => {
  const data = { properties: [number, formula], rollupTargets: {} } as unknown as Pick<DatabaseData, "properties" | "rollupTargets">;
  const values = [row("1", { n: 10, f: { kind: "number", value: 2 } }), row("2", { n: 30, f: null }), row("3", { n: null, f: { kind: "number", value: 4 } })];
  it("computes like column calculations", () => {
    expect(statTileValue(data, values, { calc: "sum", propertyId: "n" })).toEqual({ kind: "value", result: { kind: "number", value: 40 } });
    expect(statTileValue(data, values, { calc: "count_all", propertyId: null })).toEqual({ kind: "value", result: { kind: "count", value: 3 } });
    expect(statTileValue(data, values, { calc: "average", propertyId: "f" })).toEqual({ kind: "value", result: { kind: "number", value: 3 } });
    expect(statTileValue(data, values, { calc: "max", propertyId: "n" })).toMatchObject({ result: { value: 30 } });
  });
  it("divides by a second calculation", () => {
    expect(statTileValue(data, values, { calc: "sum", propertyId: "n" }, { calc: "count_all", propertyId: null })).toEqual({ kind: "ratio", value: 40 / 3 });
    expect(statTileValue(data, values, { calc: "count_empty", propertyId: "n" }, { calc: "count_all", propertyId: null })).toEqual({ kind: "ratio", value: 1 / 3 });
  });
  it("shows a dash for no rows or a zero divisor, and is unavailable for a missing column", () => {
    expect(statTileValue(data, [], { calc: "count_all", propertyId: null })).toEqual({ kind: "empty" });
    expect(statTileValue(data, values, { calc: "sum", propertyId: "n" }, { calc: "count_empty", propertyId: "f" })).toEqual({ kind: "ratio", value: 40 });
    expect(statTileValue(data, values, { calc: "sum", propertyId: "n" }, { calc: "sum", propertyId: "missing" })).toEqual({ kind: "unavailable" });
    expect(statTileValue(data, [row("1", { n: 0 })], { calc: "count_all", propertyId: null }, { calc: "sum", propertyId: "n" })).toEqual({ kind: "empty" });
  });
});
