import { and, eq } from "drizzle-orm";
import {
  allViewFilters,
  applyView,
  assertRelationIdentityFilters,
  calcFunctionsFor,
  columnCalc,
  columnCalcInput,
  isRelationIdentityOperator,
  LIST_ROLLUP_FUNCTIONS,
  RelationIdentityFilterError,
  t,
  type CalcFunction,
  type CalcResult,
  type DatabaseData,
  type DatabaseProperty,
  type DatabaseViewInfo,
  type FilterGroup,
  type RollupFunction,
  type ViewFilter,
  type ViewSort,
} from "@whispmind/shared";
import { collectPeople, enrichRows, getRowPage, listRowPages, requireRelationIdentityTargets, toRow, type CanRead } from "./databases.js";
import type { Db } from "./db/index.js";
import { databaseViews } from "./db/schema.js";
import { HttpError } from "./http.js";
import { requirePageRole } from "./permissions.js";

/**
 * The rows of a database that a view or some conditions keep, and the calculations over them: what POST /databases/:id/query
 * answers from, and what {{calc…}} in the steps of a button or an automation writes (buttons.ts). Whoever calls these checks
 * first that the reader may open the database.
 */

/** A column named by its id or, for API users, by its name (any case). */
export function findProperty(properties: DatabaseProperty[], key: string): DatabaseProperty | undefined {
  return properties.find((p) => p.id === key) ?? properties.find((p) => p.name.toLowerCase() === key.toLowerCase());
}

interface RowQuery {
  databaseId: string;
  properties: DatabaseProperty[];
  /** The view asked for, if any: one with a condition that names a row is only for those who can open the page it is in. */
  view: DatabaseViewInfo | undefined;
  conditions: {
    filters?: ViewFilter[];
    filterMode?: "and" | "or";
    filterGroup?: FilterGroup | null;
    simpleFilters?: ViewFilter[];
    sorts?: ViewSort[];
  };
  reader: { id: string; canRead: CanRead };
  /** The columns whose values are worked out, where only some are gone by; the cells of the others stay as they are stored. */
  columns?: DatabaseProperty[];
  /** What "today" is in the conditions, for a reader in another time zone. */
  now?: Date;
}

/** The rows that these conditions keep, sorted, as this reader sees them, with the names their values need. */
export function matchingRows(db: Db, { databaseId, properties, view, conditions, reader, columns = properties, now }: RowQuery) {
  const { canRead } = reader;
  const effective = allViewFilters(conditions);
  const saved = view ? allViewFilters(view.config) : [];
  if (view && [...effective, ...saved].some((f) => isRelationIdentityOperator(f.operator))) {
    const own = db
      .select({ pageId: databaseViews.ownerPageId, blockId: databaseViews.ownerBlockId })
      .from(databaseViews)
      .where(and(eq(databaseViews.id, view.id), eq(databaseViews.databaseId, databaseId)))
      .get();
    if (own?.pageId && own.blockId) requirePageRole(db, reader.id, own.pageId, "viewer");
  }
  const relationIdentityTargets = requireRelationIdentityTargets(db, properties, effective, canRead);
  const all = listRowPages(db, databaseId).map((r) => toRow(r, properties));
  const unavailable = () => new HttpError(400, "unavailable_relation_reference", "Relation filter reference unavailable.");
  if (relationIdentityTargets) {
    if (all.some((row) => !canRead(row.id))) throw unavailable();
    try {
      assertRelationIdentityFilters({ properties, rows: all, people: {}, related: {}, rollupTargets: {}, relationIdentityTargets }, effective);
    } catch (error) {
      if (error instanceof RelationIdentityFilterError) throw new HttpError(400, error.code, error.message);
      throw error;
    }
    for (const prop of columns.filter((p) => p.type === "relation" && p.config.databaseId)) {
      const members = new Set(
        all.flatMap((row) => {
          const value = row.values[prop.id];
          return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
        }),
      );
      for (const member of members) {
        if (getRowPage(db, prop.config.databaseId!, member) && !canRead(member)) throw unavailable();
      }
    }
  }
  const { related, rollupTargets } = enrichRows(db, columns, all, canRead, !!relationIdentityTargets);
  const people = collectPeople(db, columns, all, rollupTargets);
  const rows = applyView({ properties, rows: all, people, related, rollupTargets, me: reader.id, relationIdentityTargets }, conditions, now);
  return { rows, people, related, rollupTargets };
}

/**
 * The calculations a column offers over some rows. Formulas and rollups are typed by their values; when no row gives
 * one (no row, or only empty cells), a formula offers every calculation as its column menu does and a rollup those of
 * what its function returns: original values like its target, a date for earliest and latest, a number otherwise.
 */
export function offeredCalcs(rollupTargets: DatabaseData["rollupTargets"], prop: DatabaseProperty, rows: DatabaseData["rows"]) {
  const { values, type } = columnCalcInput({ rollupTargets }, prop, rows);
  if ((prop.type !== "formula" && prop.type !== "rollup") || values.some((v) => v !== null)) return calcFunctionsFor(type);
  if (prop.type === "formula") return calcFunctionsFor("formula");
  const fn = prop.config.rollupFunction as RollupFunction | undefined;
  if (fn && (LIST_ROLLUP_FUNCTIONS as readonly string[]).includes(fn)) return calcFunctionsFor(rollupTargets[prop.id]?.type ?? "text");
  return calcFunctionsFor(fn === "earliest" || fn === "latest" ? "date" : "number");
}

export const badCalculation = () => new HttpError(400, "bad_calculation", t("error.badCalculation"));

/**
 * One calculation over these rows, as a table's column calculation; without a column (null), their number. Null when there is
 * no row; a calculation that the column doesn't offer is refused.
 */
export function calculate(rollupTargets: DatabaseData["rollupTargets"], prop: DatabaseProperty | null, fn: CalcFunction, rows: DatabaseData["rows"]): CalcResult | null {
  if (!prop) {
    if (fn !== "count_all") throw badCalculation();
    return rows.length ? { kind: "count", value: rows.length } : null;
  }
  if (!offeredCalcs(rollupTargets, prop, rows).includes(fn)) throw badCalculation();
  return rows.length ? columnCalc({ rollupTargets }, prop, fn, rows) : null;
}
