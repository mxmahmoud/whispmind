import type { EditorState, Transaction } from "@tiptap/pm/state";
import {
  metricSeries,
  numberFormat,
  PERCENT_CALCS,
  statFormats,
  statTileValue,
  STAT_CALCS,
  type CalcResult,
  type DatabaseData,
  type DatabaseProperty,
  type DatabaseRow,
  type CalcFunction,
  type MetricPeriod,
  type MetricPoint,
  type StatCalc,
  type StatFormat,
  type StatMeasure,
  type StatTileValue,
} from "@whispmind/shared";
import { formatCalc, numberFormatOf } from "../../database/format";

/** Whether a stored setting is a calculation and its property (a tile's own, or the one it is divided by). */
export const isStatMeasure = (v: unknown): v is StatMeasure =>
  !!v && typeof v === "object" && (STAT_CALCS as readonly string[]).includes((v as StatMeasure).calc) &&
  ((v as StatMeasure).propertyId === null || typeof (v as StatMeasure).propertyId === "string");

/** Property whose number format a calculation's result takes (a rollup's target for rollups). */
export function formatProp(data: DatabaseData, propertyId: string | null): DatabaseProperty | null {
  const prop = propertyId === null ? undefined : data.properties.find((p) => p.id === propertyId);
  const target = prop?.type === "rollup" ? (data.rollupTargets[prop.id] ?? null) : prop;
  return target ? numberFormatOf(target) : null;
}

/** The tile's text: the calculation in its column's format, or as a number or a percentage when chosen. */
export function statText(value: StatTileValue, format: StatFormat, data: DatabaseData, propertyId: string | null): string {
  if (value.kind === "empty" || value.kind === "unavailable") return "—";
  const n = value.kind === "ratio" ? value.value : value.result.kind === "percent" ? value.result.value / 100 : value.result.value;
  if (format === "percent" || (format === "auto" && value.kind === "value" && value.result.kind === "percent")) {
    return numberFormat({ style: "percent", maximumFractionDigits: 1 }).format(n);
  }
  if (format === "number" || value.kind === "ratio") return numberFormat({ maximumFractionDigits: 2 }).format(n);
  return formatCalc(value.result as CalcResult, formatProp(data, propertyId));
}

/** What a value tile shows: the text, and the number behind it when there is one (for thresholds and the animation). */
export interface Shown {
  text: string;
  number: number | null;
  format: ((n: number) => string) | null;
  /** The figure cannot be computed (missing property, ratio of an unavailable figure): shown as a dash, flagged. */
  unavailable?: boolean;
}

/**
 * What a value tile draws: its number in its format (`n`, the number it glides through when the data changes, by
 * default its own), else its text (a dash, a date). The number in its format must read as the text.
 */
export function shownText(shown: Shown, n: number | null = shown.number): string {
  return shown.number !== null && n !== null && shown.format ? shown.format(n) : shown.text;
}

export interface AggregateSettings {
  property: string | null;
  fn: CalcFunction;
  ratio: StatMeasure | null;
  format: StatFormat;
}

const dash: Shown = { text: "—", number: null, format: null };

/** The calculation of an aggregate Value block: without a property, the number of rows. */
const calcOf = (a: AggregateSettings) => (a.property ? a.fn : "count_all") as CalcFunction;
const isStatCalc = (calc: CalcFunction): calc is StatCalc => (STAT_CALCS as readonly string[]).includes(calc);

/**
 * A calculation's value, or a ratio, as a figure that reads like a Stat tile shows it. A percent calculation (without a
 * divisor) gives 0 to 100; the figure is a percentage when chosen, or by default for such a calculation. Thresholds, the
 * animation and the curve read the number as shown, which the figure's format writes as its text: 25 for 25 %, and 0.5
 * for a percent calculation of 50 shown as a number.
 */
function shownUnits(a: AggregateSettings) {
  const fromPercent = a.ratio === null && PERCENT_CALCS.includes(calcOf(a));
  const asPercent = a.format === "percent" || (a.format === "auto" && fromPercent);
  return {
    number: (raw: number) => (fromPercent === asPercent ? raw : asPercent ? raw * 100 : raw / 100),
    format: asPercent
      ? (x: number) => numberFormat({ style: "percent", maximumFractionDigits: 1 }).format(x / 100)
      : (x: number) => numberFormat({ maximumFractionDigits: 2 }).format(x),
  };
}

/**
 * The figure of an aggregate Value block when it must read like a Stat tile: a ratio of two calculations, a chosen number
 * format, or no row to compute over (a dash, never a misleading 0). Null for a calculation a Stat tile does not offer
 * (earliest, latest, date range) and for a plain figure in the property's own format, which keep the block's own display.
 */
export function aggregateShown(data: DatabaseData, rows: DatabaseRow[], a: AggregateSettings): Shown | null {
  const calc = calcOf(a);
  if (!isStatCalc(calc)) return null;
  const plain = a.ratio === null && a.format === "auto";
  if (plain && rows.length > 0) return null;
  const value = statTileValue(data, rows, { calc, propertyId: a.property }, a.ratio);
  const units = shownUnits(a);
  // A divisor of 0 over all the rows can still leave periods of the curve to label in the figure's format.
  if (value.kind === "empty") return { ...dash, format: units.format };
  if (value.kind === "unavailable") return { ...dash, unavailable: true };
  const raw = value.kind === "ratio" ? value.value : value.result.value;
  return { text: statText(value, a.format, data, a.property), number: units.number(raw), format: units.format };
}

/**
 * The curve under an aggregate Value block, in the figure's units: each period is computed as the figure is (divided by
 * the same calculation, then as a percentage or a number when chosen), so that the points, their labels and the change
 * since the previous period read like the figure.
 */
export function aggregateSeries(
  data: DatabaseData,
  rows: DatabaseRow[],
  a: AggregateSettings,
  curve: { dateProp: string; period: MetricPeriod; cumulative: boolean; now?: Date },
): MetricPoint[] {
  const calc = calcOf(a);
  const points = metricSeries(data, rows, a.property, calc, curve.dateProp, curve.period, {
    cumulative: curve.cumulative,
    limit: 12,
    now: curve.now,
    ratio: isStatCalc(calc) ? a.ratio : null,
  });
  // A calculation a Stat tile does not offer keeps the block's own display, as its figure does (a plain figure's units
  // are the calculation's own as well).
  if (!isStatCalc(calc)) return points;
  const units = shownUnits(a);
  return points.map((p) => ({ key: p.key, value: units.number(p.value) }));
}

/** A calculation of the Value block in its own display: the property's format, a rollup's target for rollups. */
export function shownCalc(result: CalcResult | null, prop: DatabaseProperty | null, data: DatabaseData): Shown {
  if (!result) return { text: "–", number: null, format: null };
  const fmtProp = prop?.type === "rollup" ? (data.rollupTargets[prop.id] ?? null) : prop;
  const format = (n: number) => formatCalc({ ...result, value: n } as CalcResult, fmtProp);
  if (result.kind === "date") return { text: formatCalc(result, fmtProp), number: null, format: null };
  return { text: format(result.value), number: result.value, format };
}

/**
 * A stat tile, the block of earlier versions that the Value block replaced, read as the Value block that shows the same
 * figure: the same view, calculation, divisor, number format and label. A setting the tile could not use falls back as
 * the tile itself did (the number of rows, no divisor, the property's format).
 */
export function statAsMetric(attrs: Record<string, unknown>) {
  const measure: StatMeasure = isStatMeasure({ calc: attrs.calc, propertyId: attrs.propertyId ?? null })
    ? { calc: attrs.calc as StatCalc, propertyId: (attrs.propertyId as string | null) ?? null }
    : { calc: "count_all", propertyId: null };
  return {
    mode: "aggregate",
    databaseId: typeof attrs.databaseId === "string" ? attrs.databaseId : null,
    viewId: typeof attrs.viewId === "string" ? attrs.viewId : null,
    rowId: null,
    property: measure.propertyId,
    fn: measure.calc as CalcFunction,
    label: typeof attrs.label === "string" ? attrs.label : "",
    icon: null,
    size: "m",
    color: "blue",
    rules: [],
    dateProp: null,
    period: "month",
    cumulative: false,
    invertTrend: false,
    ratio: isStatMeasure(attrs.ratio) ? attrs.ratio : null,
    format: (statFormats as readonly string[]).includes(attrs.format as string) ? (attrs.format as StatFormat) : "auto",
  };
}

/**
 * Turns the stat tile at `pos` into a Value block with the same settings and `change` applied. It keeps the tile's block
 * id, or takes `newId()` when it had none, so that the new block can be found again. Null when no stat tile is there.
 */
export function statTileToValueBlock(
  state: EditorState,
  pos: number,
  change: Record<string, unknown>,
  newId: () => string,
): { tr: Transaction; blockId: string } | null {
  const node = state.doc.nodeAt(pos);
  const metric = state.schema.nodes.metric;
  if (!node || node.type.name !== "stat" || !metric) return null;
  const blockId = typeof node.attrs.blockId === "string" && node.attrs.blockId ? node.attrs.blockId : newId();
  return { tr: state.tr.setNodeMarkup(pos, metric, { ...statAsMetric(node.attrs), ...change, blockId }), blockId };
}
