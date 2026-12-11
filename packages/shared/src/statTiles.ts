import type { DatabaseData, DatabaseRow } from "./databases.js";
import { CALC_FUNCTIONS, calcFunctionsFor, computeCalc, type CalcFunction, type CalcResult } from "./calculations.js";
import { columnCalcInput } from "./viewSlices.js";

/**
 * Stat tiles: one number over the rows of a database view, computed like the view's column calculations (sum, count,
 * average, median, min, max…), optionally divided by a second calculation over the same rows.
 */
export const STAT_CALCS = CALC_FUNCTIONS.filter((fn) => fn !== "earliest" && fn !== "latest" && fn !== "date_range") as Exclude<CalcFunction, "earliest" | "latest" | "date_range">[];
export type StatCalc = (typeof STAT_CALCS)[number];
export const statFormats = ["auto", "number", "percent"] as const;
export type StatFormat = (typeof statFormats)[number];
export const STAT_LABEL_MAX = 200;

/** One calculation: over a column, or with no column, the number of rows (`count_all`). */
export interface StatMeasure {
  calc: StatCalc;
  propertyId: string | null;
}

export type StatTileValue =
  /** No rows in the view, or a ratio over zero: shown as a dash, not as zero. */
  | { kind: "empty" }
  /** The column is missing or cannot compute this calculation. */
  | { kind: "unavailable" }
  | { kind: "value"; result: Exclude<CalcResult, { kind: "date" }> }
  /** A ratio of two calculations, as a plain number (0.25 for a quarter). */
  | { kind: "ratio"; value: number };

/** Whether a column can compute this calculation (no column: only the row count). */
export function statMeasureValid(data: Pick<DatabaseData, "properties" | "rollupTargets" | "rows">, measure: StatMeasure): boolean {
  if (!(STAT_CALCS as readonly string[]).includes(measure.calc)) return false;
  if (measure.propertyId === null) return measure.calc === "count_all";
  const prop = data.properties.find((p) => p.id === measure.propertyId);
  return !!prop && calcFunctionsFor(columnCalcInput(data, prop, data.rows).type).includes(measure.calc);
}

function measureValue(data: Pick<DatabaseData, "properties" | "rollupTargets">, rows: DatabaseRow[], measure: StatMeasure): CalcResult | null {
  if (measure.propertyId === null) return measure.calc === "count_all" ? { kind: "count", value: rows.length } : null;
  const prop = data.properties.find((p) => p.id === measure.propertyId);
  if (!prop) return null;
  const { values, type } = columnCalcInput(data, prop, rows);
  return calcFunctionsFor(type).includes(measure.calc) ? computeCalc(measure.calc, values, type) : null;
}

/** The value a stat tile shows for the view's filtered rows. */
export function statTileValue(
  data: Pick<DatabaseData, "properties" | "rollupTargets">,
  rows: DatabaseRow[],
  measure: StatMeasure,
  ratio: StatMeasure | null = null,
): StatTileValue {
  if (!rows.length) return { kind: "empty" };
  const result = measureValue(data, rows, measure);
  if (!result || result.kind === "date") return { kind: "unavailable" };
  if (!ratio) return Number.isFinite(result.value) ? { kind: "value", result } : { kind: "unavailable" };
  const divisor = measureValue(data, rows, ratio);
  if (!divisor || divisor.kind === "date") return { kind: "unavailable" };
  if (divisor.value === 0) return { kind: "empty" };
  const value = result.value / divisor.value;
  return Number.isFinite(value) ? { kind: "ratio", value } : { kind: "unavailable" };
}
