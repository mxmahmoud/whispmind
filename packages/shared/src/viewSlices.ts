import type { CellValue, DatabaseData, DatabaseProperty, DatabaseRow, DatabaseViewInfo, PropertyType } from "./databases.js";
import { rowLimitOf } from "./databases.js";
import { calcFunctionsFor, computeCalc, formulaCalcInput, rollupCalcInput, type CalcFunction, type CalcResult } from "./calculations.js";
import { allViewFilters, applyView, canGroupBy, filterKind, groupRows, type ViewContext } from "./views.js";
import { subItemProps } from "./subitems.js";

/**
 * A linked view with a row limit can be served as a slice: the server applies its filters and sorts, and sends only the
 * first rows it shows, with how many it shows in all and its column calculations over all of them; a grouped table
 * gets the first rows of each group, with each group's count and calculations. Views whose rows depend on the others
 * they show (sub-item trees, boards, calendars, timelines) always get every row.
 */
export const SLICE_VIEW_TYPES = ["table", "list", "gallery"] as const;

/** The first rows of one view, as the server sent them instead of every row of the database. */
export interface DatabaseSlice {
  viewId: string;
  /** Rows the server was asked for: the rows sent, unless fewer match. */
  shown: number;
  /** Rows the view shows in all, after its filters. */
  total: number;
  /** Rows of the database the reader can see, before the view's filters. */
  rowCount: number;
  /** The view's column calculations over all `total` rows, by property id. */
  calcs: Record<string, CalcResult | null>;
  /** A grouped table: by group key, the rows in the group and its calculations over all of them. */
  groups?: Record<string, { count: number; calcs: Record<string, CalcResult | null> }>;
}

const groupPropOf = (data: Pick<DatabaseData, "properties">, view: DatabaseViewInfo) =>
  data.properties.find((p) => p.id === view.config.groupBy && canGroupBy(p.type));

/** Whether a view's rows depend on the day it is in some time zone: date filters and sorts read local days. */
function readsLocalDays(data: Pick<DatabaseData, "properties" | "rows">, view: DatabaseViewInfo): boolean {
  const ids = [...allViewFilters(view.config).map((f) => f.propertyId), ...(view.config.sorts ?? []).map((s) => s.propertyId), view.config.groupBy];
  return ids.some((id) => {
    const prop = data.properties.find((p) => p.id === id);
    return !!prop && filterKind(prop, data) === "date";
  });
}

/** Whether the server may answer this view with a slice. `sameTimeZone`: the reader's clock reads days as the server's. */
export function canSliceView(data: Pick<DatabaseData, "properties" | "rows">, view: DatabaseViewInfo | undefined, sameTimeZone: boolean): view is DatabaseViewInfo {
  if (!view || rowLimitOf(view) === null || !(SLICE_VIEW_TYPES as readonly string[]).includes(view.type)) return false;
  if (view.type !== "table" && groupPropOf(data, view)) return false;
  if (subItemProps(data.properties)) return false;
  return sameTimeZone || !readsLocalDays(data, view);
}

/** A column's values as calculations read them (rollups and formulas use what they compute). */
export function columnCalcInput(data: Pick<DatabaseData, "rollupTargets">, prop: DatabaseProperty, rows: DatabaseRow[]): { values: CellValue[]; type: PropertyType } {
  const values = rows.map((r) => (prop.type === "title" ? r.title : (r.values[prop.id] ?? null)));
  if (prop.type === "rollup") return rollupCalcInput(values, data.rollupTargets[prop.id] ?? null);
  if (prop.type === "formula") return formulaCalcInput(values);
  return { values, type: prop.type };
}

/** One calculation of a column over some rows, or null when the column cannot compute it. */
export function columnCalc(data: Pick<DatabaseData, "rollupTargets">, prop: DatabaseProperty, fn: CalcFunction, rows: DatabaseRow[]): CalcResult | null {
  const { values, type } = columnCalcInput(data, prop, rows);
  return calcFunctionsFor(type).includes(fn) ? computeCalc(fn, values, type) : null;
}

/**
 * The database cut to the first `shown` rows of `view` (its row limit when not given): the rows sent are in the view's
 * order, already filtered, and only the related rows they refer to are kept.
 */
export function sliceDatabase(data: DatabaseData, ctx: ViewContext, view: DatabaseViewInfo, shown: number | undefined): DatabaseData {
  const limit = shown ?? rowLimitOf(view)!;
  const rows = applyView(ctx, view.config);
  const calcsOf = (of: DatabaseRow[]) => {
    const out: Record<string, CalcResult | null> = {};
    for (const [propId, fn] of Object.entries(view.config.calculations ?? {})) {
      const prop = data.properties.find((p) => p.id === propId);
      if (prop && fn) out[propId] = columnCalc(data, prop, fn, of);
    }
    return out;
  };
  const groupProp = groupPropOf(data, view);
  let sliced = rows.slice(0, limit);
  let groups: DatabaseSlice["groups"];
  if (groupProp) {
    // The first rows of every group (the app shows at most `limit` in all, across the groups not folded), in view order.
    groups = {};
    const sent = new Set<string>();
    for (const g of groupRows(groupProp, rows, ctx)) {
      if (!g.rows.length) continue;
      groups[g.key] = { count: g.rows.length, calcs: calcsOf(g.rows) };
      for (const r of g.rows.slice(0, limit)) sent.add(r.id);
    }
    sliced = rows.filter((r) => sent.has(r.id));
  }
  const relations = data.properties.filter((p) => p.type === "relation");
  const related: DatabaseData["related"] = {};
  for (const row of sliced) {
    for (const p of relations) {
      const value = row.values[p.id];
      if (Array.isArray(value)) for (const id of value) if (typeof id === "string" && data.related[id]) related[id] = data.related[id]!;
    }
  }
  // Identity filters name their target rows: kept even when no row sent links to them.
  for (const f of allViewFilters(view.config)) if (typeof f.value === "string" && data.related[f.value]) related[f.value] = data.related[f.value]!;
  const slice: DatabaseSlice = { viewId: view.id, shown: limit, total: rows.length, rowCount: data.rows.length, calcs: calcsOf(rows), ...(groups ? { groups } : {}) };
  return { ...data, rows: sliced, related, slice };
}
