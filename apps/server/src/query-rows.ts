import { and, eq } from "drizzle-orm";
import {
  allViewFilters,
  applyView,
  assertRelationIdentityFilters,
  calcFunctionsFor,
  columnCalc,
  columnCalcInput,
  FILTER_OPERATORS_BY_KIND,
  filterKind,
  isCalendarDay,
  isRelationIdentityOperator,
  LIST_ROLLUP_FUNCTIONS,
  parseDateRange,
  parseRelativePeriod,
  RELATIVE_DATES,
  RelationIdentityFilterError,
  resolveOptionKey,
  t,
  VALUELESS_OPERATORS,
  type CalcFunction,
  type CalcResult,
  type DatabaseData,
  type DatabaseProperty,
  type DatabaseViewInfo,
  type FilterGroup,
  type FormulaResult,
  type RollupFunction,
  type RollupValue,
  type ViewContext,
  type ViewFilter,
  type ViewSort,
} from "@whispmind/shared";
import { collectPeople, enrichRows, getRowPage, listRowPages, requireRelationIdentityTargets, toRow, unknownOption, type CanRead } from "./databases.js";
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

/** A day that a date is compared with: its date, a moment, or one that moves with today. */
const isDay = (value: string) =>
  (RELATIVE_DATES as readonly string[]).includes(value) || (isCalendarDay(value.slice(0, 10)) && (value.length === 10 || !Number.isNaN(Date.parse(value))));

/**
 * Refuses a condition that a request names and that can't be applied, and says what would be right (`details`): the comparisons of the
 * column, the form of the value or the choices there are. In a view such a condition is passed over, as somebody is still writing it;
 * whoever asks for the rows of this week would get all of them for it.
 */
function checkCondition(f: ViewFilter, ctx: Pick<ViewContext, "properties" | "rows">) {
  const prop = ctx.properties.find((p) => p.id === f.propertyId)!;
  if (isRelationIdentityOperator(f.operator)) return;
  // What a computed column gives is told by its values: with none, any comparison may be right.
  const known = (value: unknown) => !!value && (value as RollupValue | FormulaResult).kind !== "error";
  if ((prop.type === "formula" || prop.type === "rollup") && !ctx.rows.some((row) => known(row.values[prop.id]))) return;
  const refusal = (more: object) => new HttpError(400, "invalid_filter", t("error.invalidFilter", { name: prop.name }), { column: prop.name, operator: f.operator, ...more });
  const kind = filterKind(prop, ctx);
  const operators = FILTER_OPERATORS_BY_KIND[kind];
  if (!operators.includes(f.operator)) throw refusal({ kind, operators });
  if (VALUELESS_OPERATORS.includes(f.operator)) return;
  const value = f.value === null || f.value === undefined ? "" : String(f.value).trim();
  if (!value) throw refusal({ takes: "value" });
  if (kind === "number" && !Number.isFinite(Number(value))) throw refusal({ takes: "number" });
  if (kind === "date") {
    if (f.operator === "within") {
      if (!parseRelativePeriod(f.value)) throw refusal({ takes: "period" });
    } else if (f.operator === "between") {
      if (!parseDateRange(f.value)?.every(isDay)) throw refusal({ takes: "range" });
    } else if (!isDay(value)) throw refusal({ takes: "day" });
  }
  if ((kind === "select" || kind === "multi_select") && !(prop.config.options ?? []).some((o) => o.id === resolveOptionKey(prop, String(f.value)))) throw unknownOption(prop);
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
  /** The conditions are those of a request and not of a view: one that can't be applied is refused. */
  asked?: boolean;
}

/** The rows that these conditions keep, sorted, as this reader sees them, with the names their values need. */
export function matchingRows(db: Db, { databaseId, properties, view, conditions, reader, columns = properties, now, asked }: RowQuery) {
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
  if (asked) for (const f of conditions.filters ?? []) checkCondition(f, { properties, rows: all });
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
