import { describe, expect, it } from "vitest";
import { aggregateVisualGroups, chartScale, type DatabaseRow, type VisualGroupKey } from "@whispmind/shared";

// Rows as a view returns them (already sorted by the view), keyed by a synthetic label.
const rows = (labels: string[]) => labels.map((label, i) => ({ id: String(i), title: label, values: {} }) as unknown as DatabaseRow);
const byLabel = (extra: (label: string) => Partial<VisualGroupKey> = () => ({})) => (row: DatabaseRow): VisualGroupKey[] => [{ key: row.title as string, label: row.title as string, ...extra(row.title as string) }];
const order = (labels: string[], sort: Parameters<typeof aggregateVisualGroups>[5], keys = byLabel()) =>
  aggregateVisualGroups(rows(labels), undefined, keys, false, "Others", sort)!.map(g => g.label);

describe("chart group order", () => {
  const months = ["03 Mar", "01 Jan", "10 Oct", "02 Feb", "02 Feb"];
  it("keeps the view's row order", () => expect(order(months, "view")).toEqual(["03 Mar", "01 Jan", "10 Oct", "02 Feb"]));
  it("sorts labels naturally on the axis", () => {
    expect(order(months, "axisAsc")).toEqual(["01 Jan", "02 Feb", "03 Mar", "10 Oct"]);
    expect(order(months, "axisDesc")).toEqual(["10 Oct", "03 Mar", "02 Feb", "01 Jan"]);
  });
  it("sorts by value", () => {
    expect(order(months, "valueDesc")[0]).toBe("02 Feb");
    expect(order(months, "valueAsc").at(-1)).toBe("02 Feb");
  });
  it("uses numeric keys and keeps the empty group last", () => {
    const keys = (row: DatabaseRow): VisualGroupKey[] => row.title === "" ? [{ key: "", label: "Empty", order: 1e9 }] : [{ key: row.title as string, label: row.title as string, sortKey: Number(row.title) }];
    expect(order(["9", "", "10", "1"], "axisAsc", keys)).toEqual(["1", "9", "10", "Empty"]);
    expect(order(["9", "", "10", "1"], "axisDesc", keys)).toEqual(["10", "9", "1", "Empty"]);
  });
  it("keeps option order by default", () => {
    expect(order(["b", "a", "c"], "auto", byLabel(l => ({ order: { a: 2, b: 0, c: 1 }[l] })))).toEqual(["b", "c", "a"]);
  });
});

describe("chart value scale", () => {
  it("covers zero with round ticks", () => {
    const s = chartScale([1200, 3450, 2100], true, false);
    expect(s.min).toBe(0);
    expect(s.max).toBeGreaterThanOrEqual(3450);
    expect(s.ticks).toEqual([0, 1000, 2000, 3000, 4000]);
  });
  it("fits the values when zero is not required", () => {
    const s = chartScale([1200, 3450, 2100], false, false);
    expect(s.min).toBeGreaterThan(0);
    expect(s.min).toBeLessThanOrEqual(1200);
    expect(s.max).toBeGreaterThanOrEqual(3450);
  });
  it("handles negatives, flat series and counts", () => {
    expect(chartScale([-40, 120], true, false).ticks[0]).toBeLessThanOrEqual(-40);
    expect(chartScale([0, 0], true, false)).toMatchObject({ min: 0, max: 1 });
    expect(chartScale([5, 5], false, false).ticks.length).toBeGreaterThan(1);
    expect(chartScale([1, 2], true, true).ticks.every(Number.isInteger)).toBe(true);
  });
});
