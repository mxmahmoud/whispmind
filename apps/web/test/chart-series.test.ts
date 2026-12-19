import { describe, expect, it } from "vitest";
import { chartGroups, type DatabaseProperty, type DatabaseRow, type VisualRowKeys } from "@whispmind/shared";

const amount: DatabaseProperty = { id: "n", name: "Amount", type: "number", config: {}, position: 0 };
const row = (id: string, g: string, n: number) => ({ id, title: id, values: { g, n } }) as unknown as DatabaseRow;
// Two groups of synthetic rows; the group keys sort in time (2026-01 before 2026-02 before 2026-03).
const rows = [row("1", "2026-02", 10), row("2", "2026-01", 4), row("3", "2026-02", 2), row("4", "2026-03", -3), row("5", "2026-01", 6)];
const keys = (r: DatabaseRow): VisualRowKeys => {
  const g = r.values.g as string;
  return [{ key: g, label: g, order: Number(g.replace("-", "")) }];
};
const values = (options: Parameters<typeof chartGroups>[5]) => chartGroups(rows, amount, keys, false, "auto", options)!.groups.map((g) => g.value);

describe("chart functions and running total", () => {
  it("sums by default, so existing charts do not change", () => expect(values({})).toEqual([10, 12, -3]));
  it("averages, takes the minimum and the maximum of each group", () => {
    expect(values({ fn: "average" })).toEqual([5, 6, -3]);
    expect(values({ fn: "min" })).toEqual([4, 2, -3]);
    expect(values({ fn: "max" })).toEqual([6, 10, -3]);
  });
  it("adds each group to those before it in axis order, whatever the sort", () => {
    expect(values({ cumulative: true })).toEqual([10, 22, 19]);
    const reversed = chartGroups(rows, amount, keys, false, "valueDesc", { cumulative: true })!.groups;
    expect(reversed.map((g) => g.label)).toEqual(["2026-02", "2026-03", "2026-01"]);
    expect(reversed.map((g) => g.value)).toEqual([22, 19, 10]);
  });
  it("ignores the running total for an average, and the function without a measured column", () => {
    expect(values({ fn: "average", cumulative: true })).toEqual([5, 6, -3]);
    expect(chartGroups(rows, undefined, keys, false, "auto", { fn: "max" })!.groups.map((g) => g.value)).toEqual([2, 2, 1]);
  });
});
