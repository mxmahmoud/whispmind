import { OPTION_COLORS, type CellValue, type DatabaseProperty, type DatabaseRow } from "./databases.js";

type VisualProperty = Pick<DatabaseProperty, "type" | "config">;
type NumericKind = "number" | "count" | "percent" | "days";

const numericTypes = ["number", "currency", "percent"];
export const nativeChartGroupTypes = ["title", "status", "select", "multi_select", "checkbox", "person", "created_by", "last_edited_by", "date", "created_time", "last_edited_time", "text", "url", "email", "number", "relation"] as const;
export const isComputedVisualProperty = (prop: VisualProperty) => prop.type === "formula" || prop.type === "rollup";

/** A rollup's configured function fixes its scalar kind; formulas are typed at evaluation time. */
export function visualRollupKind(prop: VisualProperty): NumericKind | null {
  if (prop.type !== "rollup" || !prop.config.relationPropertyId || !prop.config.targetPropertyId) return null;
  const fn = prop.config.rollupFunction;
  if (!fn) return null;
  if (["sum", "average", "median", "min", "max", "range"].includes(fn)) return "number";
  if (["count_all", "count_values", "count_unique", "count_empty", "count_not_empty", "checked", "unchecked"].includes(fn)) return "count";
  if (["percent_empty", "percent_not_empty", "percent_checked", "percent_unchecked"].includes(fn)) return "percent";
  if (fn === "date_range") return "days";
  return null;
}

export function visualNumericProperty(prop: VisualProperty): boolean {
  return numericTypes.includes(prop.type) || prop.type === "formula" || visualRollupKind(prop) !== null;
}

export function visualGroupProperty(prop: VisualProperty): boolean {
  return (nativeChartGroupTypes as readonly string[]).includes(prop.type) || prop.type === "formula" || visualRollupKind(prop) !== null;
}

/** Decode the native resolved cell; never coerce null, errors, strings or booleans to numbers. */
export function visualNumber(prop: VisualProperty, cell: CellValue | undefined): number | null {
  if (numericTypes.includes(prop.type)) return typeof cell === "number" && Number.isFinite(cell) ? cell : null;
  const kind = prop.type === "formula" ? "number" : visualRollupKind(prop);
  return kind !== null && cell && typeof cell === "object" && "kind" in cell && cell.kind === kind &&
    "value" in cell && typeof cell.value === "number" && Number.isFinite(cell.value) ? cell.value : null;
}

export type VisualGroupValue = { kind: "number"; value: number } | { kind: "text"; value: string } | { kind: "boolean"; value: boolean };

/** A computed grouping key uses the scalar kind and exact value, never a formatted label. */
export function visualGroupValue(prop: VisualProperty, cell: CellValue | undefined): VisualGroupValue | null {
  const number = visualNumber(prop, cell);
  if (number !== null) return { kind: "number", value: number };
  if (prop.type === "formula" && cell && typeof cell === "object" && "kind" in cell) {
    if (cell.kind === "text" && typeof cell.value === "string") return { kind: "text", value: cell.value };
    if (cell.kind === "boolean" && typeof cell.value === "boolean") return { kind: "boolean", value: cell.value };
  }
  return null;
}

export const visualGroupIdentity = (scalar: VisualGroupValue) => JSON.stringify([scalar.kind, scalar.value]);

export type ProgressCalculation = { propertyId: string; unit: "ratio" | "percent" };
export function isProgressCalculation(value: unknown): value is ProgressCalculation {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  return Object.keys(v).length === 2 && typeof v.propertyId === "string" && v.propertyId.length > 0 && v.propertyId.length <= 64 &&
    (v.unit === "ratio" || v.unit === "percent");
}

/** No averaging, implicit units or clamping: one selected row, one native scalar. */
export function visualProgress(rows: readonly DatabaseRow[], prop: DatabaseProperty | undefined, unit: ProgressCalculation["unit"]): number | null {
  if (rows.length !== 1 || !prop || !visualNumericProperty(prop)) return null;
  const value = visualNumber(prop, rows[0]!.values[prop.id]);
  const max = unit === "ratio" ? 1 : unit === "percent" ? 100 : 0;
  return value !== null && max > 0 && value >= 0 && value <= max ? value / max : null;
}

export interface VisualGroupKey {
  key: string;
  label: string;
  color?: string;
  order?: number;
  /** Natural position of a numeric group on its axis; `order`, then the label, otherwise. */
  sortKey?: number | string;
  /** Value type shown after the label only when another group displays the same label (a formula's 0 and "0"). */
  typeLabel?: string;
}

/** Chart display settings, shared by the editor and the MCP/API contracts. */
export const chartSorts = ["auto", "view", "axisAsc", "axisDesc", "valueAsc", "valueDesc"] as const;
export type ChartSort = (typeof chartSorts)[number];
export const chartValueLabels = ["auto", "horizontal", "vertical", "hover"] as const;
export type ChartValueLabels = (typeof chartValueLabels)[number];
/** Chart text size in pixels; null keeps the automatic size. */
export const CHART_TEXT_MIN = 8;
export const CHART_TEXT_MAX = 32;
export const CHART_TEXT_AUTO = 11;
export const chartHeights = ["compact", "normal", "tall"] as const;
export type ChartHeight = (typeof chartHeights)[number];
export const chartColors = ["auto", ...OPTION_COLORS] as const;
export type ChartColor = (typeof chartColors)[number];
export const CHART_TITLE_MAX = 200;
/**
 * Rows whose grouping or measured value is empty: `unavailable` (the default) keeps the chart unavailable when a computed
 * value is empty, as before; `exclude` leaves those rows out; `group` puts rows without a group in the empty group.
 * Formula errors and non-finite values keep the chart unavailable in every mode.
 */
export const chartEmptyValues = ["unavailable", "exclude", "group"] as const;
export type ChartEmptyValues = (typeof chartEmptyValues)[number];
/** Groups shown before the rest is folded into "Others". */
export const CHART_OTHERS_MIN = 2;
export const CHART_OTHERS_MAX = 50;
export const CHART_OTHERS_DEFAULT = 12;
export const CHART_OTHERS_LABEL_MAX = 100;
export const chartDisplayDefaults = {
  chartTitle: "", sort: "auto" as ChartSort, valueLabels: "auto" as ChartValueLabels, valueAxis: true, fromZero: true, textSize: null as number | null,
  chartHeight: "normal" as ChartHeight, color: "auto" as ChartColor, grid: true,
  emptyValues: "unavailable" as ChartEmptyValues, others: true, othersMaxGroups: CHART_OTHERS_DEFAULT, othersLabel: "",
};

const NONE_GROUP = "group:";
function compareAxis(a: VisualGroup, b: VisualGroup): number {
  const natural = (g: VisualGroup) => g.sortKey ?? (g.order !== undefined && g.order < 1e9 ? g.order : g.label);
  const x = natural(a);
  const y = natural(b);
  if (typeof x === "number" && typeof y === "number") return x - y;
  if (typeof x !== typeof y) return typeof x === "number" ? -1 : 1;
  return String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: "base" });
}

function sortGroups(list: VisualGroup[], sort: ChartSort): VisualGroup[] {
  // "view": first appearance in the view's own row order.
  if (sort === "view") return list;
  if (sort === "valueAsc") return list.sort((a, b) => a.value - b.value);
  if (sort === "valueDesc") return list.sort((a, b) => b.value - a.value);
  if (sort === "axisAsc" || sort === "axisDesc") {
    const sign = sort === "axisAsc" ? 1 : -1;
    // The empty group stays last whatever the direction.
    return list.sort((a, b) => (a.key === NONE_GROUP ? 1 : 0) - (b.key === NONE_GROUP ? 1 : 0) || sign * compareAxis(a, b));
  }
  const ordered = list.some(g => g.order !== undefined && g.order < 1e9);
  return list.sort((a, b) => ordered ? (a.order ?? 1e8) - (b.order ?? 1e8) : b.value - a.value);
}

/** A value scale with a few round ticks. `fromZero` keeps zero in range; `integer` avoids fractional ticks for counts. */
export function chartScale(values: readonly number[], fromZero: boolean, integer: boolean, count = 4): { min: number; max: number; ticks: number[] } {
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  if (fromZero) {
    lo = Math.min(lo, 0);
    hi = Math.max(hi, 0);
  }
  // With zero in range, a flat series is all zeros; otherwise widen around the single value.
  if (lo === hi) {
    const pad = Math.abs(lo) / 10 || 1;
    lo = lo === 0 ? 0 : lo - pad;
    hi += pad;
  }
  // The smallest round step that needs at most count + 1 intervals.
  const exp = 10 ** Math.floor(Math.log10((hi - lo) / count));
  const steps = [0.1, 1, 10].flatMap(e => [1, 2, 2.5, 5].map(m => Number((m * e * exp).toPrecision(6)))).filter(st => !integer || (Number.isInteger(st) && st >= 1));
  const step = steps.find(st => Math.ceil(hi / st) - Math.floor(lo / st) <= count + 1) ?? Math.max(10 * exp, integer ? 1 : 0);
  const min = Math.floor(lo / step) * step;
  const max = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let i = 0; min + i * step <= max + step / 1e6 && i <= 20; i++) ticks.push(Number((min + i * step).toPrecision(12)));
  return { min, max: max > min ? max : min + step, ticks };
}
export interface VisualGroup extends VisualGroupKey { value: number }

/** What a row is grouped under: its keys, an empty value (`computed`: a formula or rollup gave no result), or null when unavailable. */
export type VisualRowKeys = VisualGroupKey[] | { empty: true; computed: boolean } | null;

/** How the rows of a group make its value when a column is measured (without one: the number of rows). */
export const chartFunctions = ["sum", "average", "min", "max"] as const;
export type ChartFunction = (typeof chartFunctions)[number];

export interface ChartGroupOptions {
  /** Default `sum`. Ignored without a measured column. */
  fn?: ChartFunction;
  /** Each group adds up those before it, in axis order (a balance rather than a total per period). Sum only. */
  cumulative?: boolean;
  emptyValues?: ChartEmptyValues;
  /** The group of rows without a value, when they are grouped. */
  emptyKey?: VisualGroupKey;
  /** Fold the smallest groups beyond `maxGroups` into one group named `label`. */
  others?: { enabled: boolean; maxGroups: number; label: string };
}

/**
 * Group the already authorized, filtered native rows. Null means the entire result is unavailable; `leftOut` counts the
 * rows left out because their value or group was empty.
 */
export function chartGroups(
  rows: readonly DatabaseRow[],
  measure: DatabaseProperty | undefined,
  keysOf: (row: DatabaseRow) => VisualRowKeys,
  donut: boolean,
  sort: ChartSort = "auto",
  options: ChartGroupOptions = {},
): { groups: VisualGroup[]; leftOut: number } | null {
  const mode = options.emptyValues ?? "unavailable";
  const emptyKey = options.emptyKey ?? { key: "", label: "", order: 1e9 };
  const others = options.others ?? { enabled: true, maxGroups: CHART_OTHERS_DEFAULT, label: "Others" };
  const fn = measure ? (options.fn ?? "sum") : "sum";
  const map = new Map<string, VisualGroup>();
  // Rows counted per group, for an average.
  const counts = new Map<string, number>();
  let leftOut = 0;
  for (const row of rows) {
    let keys = keysOf(row);
    if (!keys) return null;
    if (!Array.isArray(keys)) {
      if (mode === "exclude") {
        leftOut++;
        continue;
      }
      if (mode === "unavailable" && keys.computed) return null;
      keys = [emptyKey];
    }
    const raw = measure ? row.values[measure.id] : undefined;
    const n = measure ? visualNumber(measure, raw) : 1;
    if (n === null) {
      if (raw != null) return null;
      // A genuinely empty stored numeric cell is left out of a sum; an empty computed one only when asked.
      if (measure && isComputedVisualProperty(measure) && mode === "unavailable") return null;
      leftOut++;
      continue;
    }
    for (const key of keys) {
      const id = "group:" + key.key;
      const seen = counts.get(id) ?? 0;
      const group = map.get(id) ?? { ...key, key: id, value: 0 };
      group.value = fn === "min" ? (seen ? Math.min(group.value, n) : n) : fn === "max" ? (seen ? Math.max(group.value, n) : n) : group.value + n;
      if (!Number.isFinite(group.value)) return null;
      counts.set(id, seen + 1);
      map.set(id, group);
    }
  }
  let list = [...map.values()];
  if (fn === "average") for (const group of list) group.value /= counts.get(group.key) ?? 1;
  if (options.cumulative && fn === "sum") {
    let sum = 0;
    for (const group of [...list].sort((a, b) => (a.key === NONE_GROUP ? 1 : 0) - (b.key === NONE_GROUP ? 1 : 0) || compareAxis(a, b))) group.value = sum += group.value;
    if (!Number.isFinite(sum)) return null;
  }
  // Distinct keys can display alike (number 0 and text "0"): only those labels name their type.
  const shown = new Map<string, number>();
  for (const group of list) shown.set(group.label, (shown.get(group.label) ?? 0) + 1);
  list = list.map(({ typeLabel, ...group }) => typeLabel && shown.get(group.label)! > 1 ? { ...group, label: `${group.label} · ${typeLabel}` } : group);
  // Validate the full set before folding "Others": a negative must never be hidden by that fold.
  if (donut && list.length) {
    const total = list.reduce((sum, group) => sum + group.value, 0);
    if (list.some(group => group.value < 0) || !Number.isFinite(total) || total <= 0) return null;
  }
  list = sortGroups(list, sort);
  const maxGroups = Math.min(Math.max(Math.trunc(others.maxGroups) || CHART_OTHERS_DEFAULT, CHART_OTHERS_MIN), CHART_OTHERS_MAX);
  if (others.enabled && list.length > maxGroups) {
    const rest = list.slice(maxGroups - 1);
    // The folded group is worth what the function says over its groups: their sum, minimum or maximum, their average
    // weighted by rows, or (a running total) the total reached at the last of them on the axis.
    const value =
      fn === "min" ? Math.min(...rest.map(group => group.value))
      : fn === "max" ? Math.max(...rest.map(group => group.value))
      : fn === "average" ? rest.reduce((sum, group) => sum + group.value * (counts.get(group.key) ?? 1), 0) / rest.reduce((sum, group) => sum + (counts.get(group.key) ?? 1), 0)
      : options.cumulative ? [...rest].sort((a, b) => (a.key === NONE_GROUP ? 1 : 0) - (b.key === NONE_GROUP ? 1 : 0) || compareAxis(a, b)).at(-1)!.value
      : rest.reduce((sum, group) => sum + group.value, 0);
    if (!Number.isFinite(value)) return null;
    list = [...list.slice(0, maxGroups - 1), { key: "other", label: others.label, value }];
  }
  return { groups: list, leftOut };
}

/** `chartGroups` with the default settings (computed empties unavailable, "Others" beyond 12 groups). */
export function aggregateVisualGroups(
  rows: readonly DatabaseRow[],
  measure: DatabaseProperty | undefined,
  keysOf: (row: DatabaseRow) => VisualGroupKey[] | null,
  donut: boolean,
  otherLabel: string,
  sort: ChartSort = "auto",
): VisualGroup[] | null {
  return chartGroups(rows, measure, keysOf, donut, sort, { others: { enabled: true, maxGroups: CHART_OTHERS_DEFAULT, label: otherLabel } })?.groups ?? null;
}

/** Whether a property can restrict a chart to the rows linked to the page that shows it. */
export function hostRelationProperty(prop: VisualProperty): boolean {
  return prop.type === "relation" && !!prop.config.databaseId;
}

/** Rows whose relation `prop` links to the host page; none when the page is unknown. */
export function rowsLinkedToHost(rows: DatabaseRow[], prop: Pick<DatabaseProperty, "id">, hostPageId: string | null | undefined): DatabaseRow[] {
  if (!hostPageId) return [];
  return rows.filter(row => {
    const v = row.values[prop.id];
    return Array.isArray(v) && (v as unknown[]).includes(hostPageId);
  });
}
