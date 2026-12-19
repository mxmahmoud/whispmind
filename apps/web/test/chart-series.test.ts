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

  // 15 groups ("g01".."g15", in axis order), 2 rows each: values 10 and 30, so each group sums 40, averages 20 and ranges 10 to 30.
  describe("folding beyond 12 groups", () => {
    const many = Array.from({ length: 15 }, (_, i) => [row(`a${i}`, `g${String(i + 1).padStart(2, "0")}`, 10), row(`b${i}`, `g${String(i + 1).padStart(2, "0")}`, 30)]).flat();
    const keys2 = (r: DatabaseRow): VisualRowKeys => {
      const g = r.values.g as string;
      return [{ key: g, label: g, order: Number(g.slice(1)) }];
    };
    const fold = (options: Parameters<typeof chartGroups>[5]) => {
      const groups = chartGroups(many, amount, keys2, false, "auto", options)!.groups;
      return { count: groups.length, last: groups.at(-1)!.value };
    };
    it("sums the folded groups", () => expect(fold({})).toEqual({ count: 12, last: 40 * 4 }));
    it("keeps an average an average (rows weighted)", () => expect(fold({ fn: "average" })).toEqual({ count: 12, last: 20 }));
    it("keeps the smallest and the largest of the folded groups", () => {
      expect(fold({ fn: "min" })).toEqual({ count: 12, last: 10 });
      expect(fold({ fn: "max" })).toEqual({ count: 12, last: 30 });
    });
    it("gives the folded group the running total reached at its last group", () => expect(fold({ cumulative: true })).toEqual({ count: 12, last: 40 * 15 }));
  });
});
