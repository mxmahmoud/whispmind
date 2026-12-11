import { describe, expect, it } from "vitest";
import { aggregateVisualGroups, calcFunctionsFor, computeCalc, rollupCalcInput, visualGroupIdentity, visualGroupValue, visualNumber, visualNumericProperty, visualProgress, type DatabaseProperty, type DatabaseRow, type CellValue } from "@whispmind/shared";

describe("column calculations", () => {
  it("numbers", () => {
    const v = [10, null, 2.5, 7.5, 0.1, 0.2];
    expect(computeCalc("sum", v, "number")).toEqual({ kind: "number", value: 20.3 });
    expect(computeCalc("average", [1, 2, null], "number")).toEqual({ kind: "number", value: 1.5 });
    expect(computeCalc("median", [5, 1, 3, 100], "number")).toEqual({ kind: "number", value: 4 });
    expect(computeCalc("range", [5, -1], "number")).toEqual({ kind: "number", value: 6 });
    expect(computeCalc("min", [null], "number")).toBeNull();
    expect(computeCalc("sum", [], "number")).toEqual({ kind: "number", value: 0 });
  });

  it("counts and percentages", () => {
    const v = [["a", "b"], null, ["a"], []];
    expect(computeCalc("count_all", v, "multi_select")).toEqual({ kind: "count", value: 4 });
    expect(computeCalc("count_values", v, "multi_select")).toEqual({ kind: "count", value: 3 });
    expect(computeCalc("count_unique", v, "multi_select")).toEqual({ kind: "count", value: 2 });
    expect(computeCalc("percent_empty", v, "multi_select")).toEqual({ kind: "percent", value: 50 });
    expect(computeCalc("percent_checked", [true, false, null, true], "checkbox")).toEqual({ kind: "percent", value: 50 });
  });

  it("dates", () => {
    const v = [{ start: "2026-03-15" }, { start: "2026-01-01" }, null];
    expect(computeCalc("earliest", v, "date")).toEqual({ kind: "date", value: "2026-01-01" });
    expect(computeCalc("latest", v, "date")).toEqual({ kind: "date", value: "2026-03-15" });
    expect(computeCalc("date_range", v, "date")).toEqual({ kind: "days", value: 73 });
  });

  it("offered functions and rollup columns", () => {
    expect(calcFunctionsFor("checkbox")).toContain("percent_checked");
    expect(calcFunctionsFor("text")).not.toContain("sum");
    const input = rollupCalcInput([{ kind: "number", value: 60 }, null, { kind: "number", value: 84.5 }], null);
    expect(input.type).toBe("number");
    expect(computeCalc("sum", input.values, input.type)).toEqual({ kind: "number", value: 144.5 });
  });
});

describe("native calculated visualization inputs", () => {
  const prop = (type: DatabaseProperty["type"], config: DatabaseProperty["config"] = {}): DatabaseProperty =>
    ({ id: "p", name: "Value", type, config, position: 0 });
  const row = (value: CellValue | undefined) => ({ values: value === undefined ? {} : { p: value } } as DatabaseRow);
  const formula = prop("formula");
  const rollup = (rollupFunction: string) => prop("rollup", { relationPropertyId: "r", targetPropertyId: "t", rollupFunction });

  it("uses resolved scalar kinds without coercing absence, errors or mixed values", () => {
    expect(visualNumber(formula, { kind: "number", value: 0 })).toBe(0);
    expect(visualNumber(formula, { kind: "number", value: -3 })).toBe(-3);
    for (const value of [undefined, null, { kind: "error", value: "private" }, { kind: "text", value: "0" }, { kind: "boolean", value: false }] as const) {
      expect(visualNumber(formula, value)).toBeNull();
    }
    expect(visualNumber(prop("number"), null)).toBeNull();
    expect(visualNumericProperty(rollup("show_original"))).toBe(false);
    expect(visualNumericProperty(rollup("earliest"))).toBe(false);
    expect(visualNumber(rollup("sum"), { kind: "number", value: 0 })).toBe(0);
    expect(visualNumber(rollup("count_all"), { kind: "count", value: 2 })).toBe(2);
    expect(visualNumber(rollup("percent_checked"), { kind: "percent", value: 50 })).toBe(50);
    expect(visualNumber(rollup("date_range"), { kind: "days", value: 3 })).toBe(3);
    expect(visualNumber(rollup("sum"), { kind: "count", value: 2 })).toBeNull();
    expect(visualGroupValue(formula, { kind: "number", value: 0 })).toEqual({ kind: "number", value: 0 });
    expect(visualGroupValue(formula, { kind: "text", value: "0" })).toEqual({ kind: "text", value: "0" });
    expect(visualGroupValue(formula, { kind: "boolean", value: false })).toEqual({ kind: "boolean", value: false });
    const mixed = [{ kind: "number", value: 0 }, { kind: "text", value: "0" }, { kind: "boolean", value: false }] as const;
    expect(new Set(mixed.map(v => visualGroupIdentity(visualGroupValue(formula, v)!))).size).toBe(3);
  });

  it("counts repeated rows, excludes only empty stored numbers, and fails closed before group folding", () => {
    const key = () => [{ key: "same", label: "Same" }];
    expect(aggregateVisualGroups([row(5), row(5), row(-3), row(null)], prop("number"), key, false, "Others")?.[0]?.value).toBe(7);
    expect(aggregateVisualGroups([row(5), row(5), row(null)], undefined, key, false, "Others")?.[0]?.value).toBe(3);
    expect(aggregateVisualGroups([row(null)], prop("number"), key, false, "Others")).toEqual([]);
    expect(aggregateVisualGroups([row({ kind: "number", value: 4 }), row(null)], formula, key, false, "Others")).toBeNull();
    expect(aggregateVisualGroups([row(1e308), row(1e308)], prop("number"), key, false, "Others")).toBeNull();
    expect(aggregateVisualGroups([row(0)], prop("number"), key, true, "Others")).toBeNull();
    const many = Array.from({ length: 14 }, (_, i) => row(i === 13 ? -1 : i + 1));
    const unique = (r: DatabaseRow) => [{ key: String(r.values.p), label: String(r.values.p) }];
    expect(aggregateVisualGroups(many, prop("number"), unique, true, "Others")).toBeNull();
    expect(aggregateVisualGroups(many, prop("number"), unique, false, "Others")).toHaveLength(12);
    expect(aggregateVisualGroups([row(1)], undefined, () => null, false, "Others")).toBeNull();
  });

  it("uses one selected row, explicit units and no progress fallback", () => {
    const f = (value: number) => row({ kind: "number", value });
    expect(visualProgress([f(0)], formula, "ratio")).toBe(0);
    expect(visualProgress([f(0.5)], formula, "ratio")).toBe(0.5);
    expect(visualProgress([f(100)], formula, "percent")).toBe(1);
    for (const rows of [[], [f(0), f(1)], [f(-1)], [f(1.1)], [row(null)], [row({ kind: "error", value: "error" })]]) {
      expect(visualProgress(rows, formula, "ratio")).toBeNull();
    }
  });
});
