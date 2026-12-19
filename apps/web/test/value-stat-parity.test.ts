import { describe, expect, it } from "vitest";
import {
  calcFunctionsFor,
  metricCalc,
  statFormats,
  statTileValue,
  STAT_CALCS,
  type DatabaseData,
  type DatabaseProperty,
  type DatabaseRow,
  type StatFormat,
  applyView,
  type StatMeasure,
} from "@whispmind/shared";
import { aggregateShown, shownCalc, shownText, statText } from "../src/editor/widgets/statValue";

const prop = (id: string, type: DatabaseProperty["type"], config: DatabaseProperty["config"] = {}): DatabaseProperty => ({ id, name: id, type, config, position: 0 });
const properties = [
  prop("amount", "number"),
  prop("price", "currency", { currency: "EUR", decimals: 2 }),
  prop("share", "percent", { decimals: 1 }),
  prop("done", "checkbox"),
  prop("note", "text"),
];
const row = (id: string, values: Record<string, unknown>) => ({ id, title: id, values } as unknown as DatabaseRow);
const rows = [
  row("1", { amount: 10, price: 12.5, share: 25, done: true, note: "a" }),
  row("2", { amount: 20, price: 7, share: 50, done: false, note: "b" }),
  row("3", { amount: null, price: null, share: null, done: true, note: "" }),
  row("4", { amount: 5, price: 100, share: 10, done: false, note: "a" }),
];
const data = { title: "Synthetic", properties, rows, rollupTargets: {}, people: {} } as unknown as DatabaseData;

/** What a Value block draws for one aggregate setting (its number in its format, as the block does), which must read as its text. */
const valueText = (subset: DatabaseRow[], property: string | null, fn: StatMeasure["calc"], ratio: StatMeasure | null, format: StatFormat) => {
  const shown = aggregateShown(data, subset, { property, fn, ratio, format }) ?? shownCalc(metricCalc(data, subset, property, property ? fn : "count_all"), properties.find((p) => p.id === property) ?? null, data);
  expect(shownText(shown), `${property} ${fn} ${format}: drawn and text differ`).toBe(shown.text);
  return shownText(shown);
};
/** What a Stat tile shows for the same setting. */
const statTextOf = (subset: DatabaseRow[], measure: StatMeasure, ratio: StatMeasure | null, format: StatFormat) =>
  statText(statTileValue(data, subset, measure, ratio), format, data, measure.propertyId);

describe("Value block parity with the Stat tile", () => {
  it("shows the same text for every calculation, property and format a Stat tile offers", () => {
    let compared = 0;
    for (const p of properties) {
      for (const calc of STAT_CALCS) {
        if (!calcFunctionsFor(p.type).includes(calc)) continue;
        for (const format of statFormats) {
          expect(valueText(rows, p.id, calc, null, format), `${p.id} ${calc} ${format}`).toBe(statTextOf(rows, { calc, propertyId: p.id }, null, format));
          compared++;
        }
      }
    }
    for (const format of statFormats) {
      expect(valueText(rows, null, "count_all", null, format)).toBe(statTextOf(rows, { calc: "count_all", propertyId: null }, null, format));
    }
    expect(compared).toBeGreaterThan(40);
  });

  it("divides two calculations over the same rows", () => {
    const ratio = { calc: "count_all", propertyId: null } as StatMeasure;
    for (const format of statFormats) {
      expect(valueText(rows, "amount", "sum", ratio, format)).toBe(statTextOf(rows, { calc: "sum", propertyId: "amount" }, ratio, format));
    }
    const checked = { calc: "checked", propertyId: "done" } as StatMeasure;
    expect(valueText(rows, "done", "unchecked", checked, "percent")).toBe(statTextOf(rows, { calc: "unchecked", propertyId: "done" }, checked, "percent"));
    // Percent of checked boxes, as a calculation of its own.
    expect(valueText(rows, "done", "percent_checked", null, "auto")).toBe(statTextOf(rows, { calc: "percent_checked", propertyId: "done" }, null, "auto"));
  });

  it("shows a dash, never 0, for a source without rows or a ratio over a zero divisor", () => {
    expect(valueText([], null, "count_all", null, "auto")).toBe("—");
    expect(valueText([], "amount", "sum", null, "auto")).toBe(statTextOf([], { calc: "sum", propertyId: "amount" }, null, "auto"));
    const noneChecked = [row("1", { done: false }), row("2", { done: false })];
    const divisor = { calc: "checked", propertyId: "done" } as StatMeasure;
    expect(valueText(noneChecked, null, "count_all", divisor, "auto")).toBe("—");
    expect(statTextOf(noneChecked, { calc: "count_all", propertyId: null }, divisor, "auto")).toBe("—");
  });

  it("flags a figure that cannot be computed", () => {
    expect(aggregateShown(data, rows, { property: "missing", fn: "sum", ratio: null, format: "number" })).toMatchObject({ text: "—", unavailable: true });
    expect(aggregateShown(data, rows, { property: "amount", fn: "sum", ratio: { calc: "sum", propertyId: "missing" }, format: "auto" })).toMatchObject({ unavailable: true });
  });

  it("reads thresholds on the number as shown", () => {
    expect(aggregateShown(data, rows, { property: "done", fn: "checked", ratio: { calc: "count_all", propertyId: null }, format: "percent" })?.number).toBeCloseTo(50);
    expect(aggregateShown(data, rows, { property: "amount", fn: "sum", ratio: null, format: "number" })?.number).toBe(35);
    // A percent calculation shown as a number reads 0.5 for half the boxes checked, as the Stat tile wrote it.
    expect(aggregateShown(data, rows, { property: "done", fn: "percent_checked", ratio: null, format: "number" })?.number).toBe(0.5);
    expect(aggregateShown(data, rows, { property: "done", fn: "percent_checked", ratio: null, format: "percent" })?.number).toBe(50);
  });

  it("counts every row the view's filters keep, whatever a row limit would show", () => {
    // A view limited to a few rows still computes over all of its filtered rows: the limit only slices what a table draws.
    const many = Array.from({ length: 40 }, (_, i) => row(String(i), { amount: 1 }));
    expect(valueText(many, "amount", "sum", null, "auto")).toBe(statTextOf(many, { calc: "sum", propertyId: "amount" }, null, "auto"));
    expect(valueText(many, "amount", "sum", null, "number")).toBe("40");
    // The rows both blocks read come from applyView, which never applies a view's row limit.
    const limited = applyView({ ...data, rows: many, me: null } as never, { rowLimit: 10 } as never);
    expect(limited).toHaveLength(40);
  });
});
