import { describe, expect, it } from "vitest";
import {
  calcFunctionsFor,
  metricCalc,
  metricSeries,
  metricTrend,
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
import { aggregateSeries, aggregateShown, shownCalc, shownText, statText } from "../src/editor/widgets/statValue";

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

describe("the Value block's curve", () => {
  const dated = {
    title: "Synthetic dated",
    properties: [prop("hours", "number"), prop("done", "checkbox"), prop("day", "date")],
    rows: [
      row("1", { hours: 4, done: true, day: { start: "2026-01-05" } }),
      row("2", { hours: 6, done: false, day: { start: "2026-01-20" } }),
      row("3", { hours: 9, done: true, day: { start: "2026-03-02" } }),
      row("4", { hours: 3, done: true, day: { start: "2026-03-10" } }),
    ],
    rollupTargets: {},
    people: {},
  } as unknown as DatabaseData;
  const now = new Date(2026, 2, 20);
  const curve = (property: string | null, fn: StatMeasure["calc"], ratio: StatMeasure | null, format: StatFormat, cumulative = false) =>
    aggregateSeries(dated, dated.rows, { property, fn, ratio, format }, { dateProp: "day", period: "month", cumulative, now });
  const perRow = { calc: "count_all", propertyId: null } as StatMeasure;

  it("divides each period as the figure is divided", () => {
    // Hours per task each month, not the hours of the month; a month without tasks has no point rather than 0.
    expect(curve("hours", "sum", perRow, "auto")).toEqual([
      { key: "2026-01", value: 5 },
      { key: "2026-03", value: 6 },
    ]);
    expect(metricTrend(curve("hours", "sum", perRow, "auto"), "2026-03")!.value).toBeCloseTo(20);
    // A running ratio: everything up to the end of each month.
    expect(curve("hours", "sum", perRow, "auto", true).map((p) => p.value)).toEqual([5, 5, 5.5]);
    // Without a divisor, the calculation of each period as before.
    expect(curve("hours", "sum", null, "auto")).toEqual(metricSeries(dated, dated.rows, "hours", "sum", "day", "month", { now, limit: 12 }));
  });

  it("reads in the figure's units, so that its labels read like the figure", () => {
    // Share of tasks checked, as a percentage: 50 then 100.
    expect(curve("done", "checked", perRow, "percent").map((p) => p.value)).toEqual([50, 100]);
    // A percent calculation shown as a number: 0.5 then 1.
    expect(curve("done", "percent_checked", null, "number").map((p) => p.value)).toEqual([0.5, 1]);
    // A sum shown as a percentage: scaled as the figure is.
    expect(curve("hours", "sum", null, "percent").map((p) => p.value)).toEqual([1000, 0, 1200]);
  });

  it("ends, as a running total over dated rows, on the figure", () => {
    let compared = 0;
    for (const p of dated.properties) {
      for (const calc of STAT_CALCS) {
        if (!calcFunctionsFor(p.type).includes(calc)) continue;
        for (const format of statFormats) {
          for (const ratio of [null, perRow]) {
            const settings = { property: p.id, fn: calc, ratio, format };
            const shown = aggregateShown(dated, dated.rows, settings) ?? shownCalc(metricCalc(dated, dated.rows, p.id, calc), p, dated);
            const last = curve(p.id, calc, ratio, format, true).at(-1);
            const label = `${p.id} ${calc} ${format} ${ratio ? "ratio" : ""}`;
            if (shown.number === null) {
              expect(last, label).toBeUndefined();
              continue;
            }
            expect(last!.value, label).toBeCloseTo(shown.number, 9);
            expect(shown.format!(last!.value), label).toBe(shownText(shown));
            compared++;
          }
        }
      }
    }
    expect(compared).toBeGreaterThan(60);
  });
});
