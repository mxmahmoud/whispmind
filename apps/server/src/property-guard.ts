import { and, eq, inArray, isNull } from "drizzle-orm";
import { atLeast, filterGroupLeaves, isFilterGroup, formulaReferences, parseFormula, type DatabaseProperty, type FilterNode, type FormulaNode } from "@whispmind/shared";
import { databaseProperties, pages, propertySnapshots } from "./db/schema.js";
import type { Db } from "./db/index.js";
import { HttpError } from "./http.js";
import { getChain, getPageRole, isTrashed } from "./permissions.js";
import { listRowPages, listTrashedRowPages } from "./databases.js";

/** A property whose calculation reads the one being removed. */
export interface PropertyDependent {
  databaseId: string;
  propertyId: string;
  name: string;
  type: "formula" | "rollup";
}

/** Guard options requested by a caller (MCP) on a removal, a merge or a move; absent for ordinary native requests. */
export interface RemovalGuard {
  confirm: boolean;
}

export function removalGuard(query: unknown): RemovalGuard | null {
  const q = (query ?? {}) as Record<string, unknown>;
  if (q.guard !== "removal") return null;
  return { confirm: q.confirm === "true" };
}

const parse = (expression: unknown): FormulaNode | null => {
  if (typeof expression !== "string" || !expression.trim()) return null;
  try {
    return parseFormula(expression);
  } catch {
    return null;
  }
};

/** Names read through current.prop("…"), i.e. columns of a related database. */
export function relatedReferences(node: FormulaNode): string[] {
  const out = new Set<string>();
  const walk = (n: FormulaNode) => {
    if (n.type === "prop") {
      if (n.of) {
        out.add(n.name);
        walk(n.of);
      }
    } else if (n.type === "call") n.args.forEach(walk);
    else if (n.type === "list") n.items.forEach(walk);
    else if (n.type === "unary") walk(n.arg);
    else if (n.type === "binary") {
      walk(n.left);
      walk(n.right);
    } else if (n.type === "cond") {
      walk(n.test);
      walk(n.then);
      walk(n.else);
    }
  };
  walk(node);
  return [...out];
}

/**
 * Formulas and rollups, in any live database, that read `prop` of `databaseId`.
 * Related formula references (current.prop, possibly over several relations) are matched by name in every database: conservative.
 */
export function propertyDependents(db: Db, databaseId: string, prop: DatabaseProperty): PropertyDependent[] {
  const rows = db
    .select({ id: databaseProperties.id, databaseId: databaseProperties.databaseId, name: databaseProperties.name, type: databaseProperties.type, config: databaseProperties.config })
    .from(databaseProperties)
    .innerJoin(pages, eq(pages.id, databaseProperties.databaseId))
    .where(and(inArray(databaseProperties.type, ["formula", "rollup", "relation"]), isNull(pages.deletedAt)))
    .all();
  const out: PropertyDependent[] = [];
  for (const r of rows) {
    if (r.id === prop.id) continue;
    let uses = false;
    if (r.type === "rollup") {
      // Its target, its relation, the date that orders its rows and the properties its filter reads.
      const filter = r.config.rollupFilter as FilterNode | null | undefined;
      const filtered = filter ? filterGroupLeaves(isFilterGroup(filter) ? filter : { mode: "and", children: [filter] }).some((f) => f.propertyId === prop.id) : false;
      uses = r.config.targetPropertyId === prop.id || r.config.rollupDateProperty === prop.id || filtered ||
        (r.databaseId === databaseId && r.config.relationPropertyId === prop.id);
    } else if (r.type === "formula") {
      const node = parse(r.config.expression);
      if (node) {
        uses = (r.databaseId === databaseId && formulaReferences(node).includes(prop.name)) || relatedReferences(node).includes(prop.name);
      }
    }
    if (uses && !isTrashed(getChain(db, r.databaseId))) out.push({ databaseId: r.databaseId, propertyId: r.id, name: r.name, type: r.type as "formula" | "rollup" });
  }
  return out;
}

/** Whether a cell with this in it holds anything. */
export const isHeld = (v: unknown): boolean => v !== null && v !== undefined && v !== "" && v !== false && !(Array.isArray(v) && !v.length);

/** How many of these rows hold a value for `prop` (restricted to `optionIds` when given), or are named in `also`. */
function rowsWithValues(rows: readonly { id: string; props: unknown }[], prop: DatabaseProperty, optionIds?: Set<string>, also?: ReadonlySet<string>): number {
  let count = 0;
  for (const row of rows) {
    if (also?.has(row.id)) {
      count++;
      continue;
    }
    const v = (row.props as Record<string, unknown> | null)?.[prop.id];
    if (!isHeld(v)) continue;
    if (optionIds && !(Array.isArray(v) ? v : [v]).some((x) => typeof x === "string" && optionIds.has(x))) continue;
    count++;
  }
  return count;
}

/**
 * Refuses a guarded removal while calculations depend on it (for options: on values they hold), or while it would erase values without confirmation.
 * Dependents the caller cannot read (or that are outside the token's scope) are counted, never named.
 */
export function assertRemovable(db: Db, userId: string, databaseId: string, prop: DatabaseProperty, guard: RemovalGuard, removedOptions?: Set<string>) {
  // What a conversion cleared can be put back while the column is there: it is lost with the column, like the values of now.
  const before = removedOptions ? undefined : new Set(db.select({ cells: propertySnapshots.cells }).from(propertySnapshots).where(eq(propertySnapshots.propertyId, prop.id)).all().flatMap(({ cells }) => Object.keys(cells)));
  // Removing options no row uses changes no calculated result.
  const used = rowsWithValues(listRowPages(db, databaseId), prop, removedOptions, before);
  // A row in the trash can come back, and would be without its value then: put there first, it would be lost without a word.
  const trashed = rowsWithValues(listTrashedRowPages(db, databaseId), prop, removedOptions, before);
  const count = used + trashed;
  if (!removedOptions || used) {
    const dependents = propertyDependents(db, databaseId, prop);
    if (dependents.length) {
      const visible = dependents.filter((d) => atLeast(getPageRole(db, userId, d.databaseId), "viewer"));
      const hidden = dependents.length - visible.length;
      const names = visible.map((d) => `${d.type} "${d.name}" (${d.propertyId}) in database ${d.databaseId}`);
      if (hidden) names.push(`${hidden} inaccessible ${hidden === 1 ? "property" : "properties"}`);
      throw new HttpError(409, "property_in_use", `Property is used by: ${names.join("; ")}. Update or remove them first.`);
    }
  }
  if (count && !guard.confirm) {
    throw new HttpError(409, "values_present", `${count} ${count === 1 ? "row holds" : "rows hold"} values that would be erased${before?.size ? ", counting those that its conversion cleared and that can still be put back" : ""}${trashed ? ", counting those in the trash" : ""}. Repeat with confirm: true to remove them.`, { rows: count });
  }
}

/**
 * Refuses, until it is confirmed, what can't be undone or shows a page to others, where the caller asked for that; `about` says what it
 * is, for a question to the person. Called last, once all else allows it: nobody is asked about what is refused anyway.
 */
export function assertConfirmed(guard: RemovalGuard | null, about: Record<string, unknown>) {
  if (guard && !guard.confirm) throw new HttpError(409, "not_confirmed", "Nothing was done yet: this has to be confirmed. Repeat with confirm=true.", about);
}

/**
 * Refuses a guarded removal of the columns of sub-items, dependencies or both (`pair`) while calculations depend on one of them, or while
 * rows are linked by them without confirmation.
 */
export function assertStructureRemovable(db: Db, userId: string, databaseId: string, pair: DatabaseProperty[], guard: RemovalGuard) {
  for (const prop of pair) assertRemovable(db, userId, databaseId, prop, { confirm: true });
  // Those in the trash too, as for a column.
  const count = [...listRowPages(db, databaseId), ...listTrashedRowPages(db, databaseId)].filter((row) => pair.some((prop) => isHeld((row.props as Record<string, unknown> | null)?.[prop.id]))).length;
  if (count && !guard.confirm) {
    const names = new Intl.ListFormat("en").format(pair.map(({ name }) => `"${name}"`));
    throw new HttpError(409, "values_present", `${count} ${count === 1 ? "row holds" : "rows hold"} links in ${names} that would be erased for good. Repeat with confirm: true to remove them.`, { rows: count, names: pair.map(({ name }) => name) });
  }
}
