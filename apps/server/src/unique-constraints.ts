import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import {
  t,
  UNIQUE_CONSTRAINTS_MAX,
  UNIQUE_CONSTRAINT_TYPES,
  type CellValue,
  type DatabaseProperty,
  type PropertyType,
  type UniqueConstraint,
} from "@whispmind/shared";
import { databaseUniqueConstraints } from "./db/schema.js";
import type { Db, DbLike } from "./db/index.js";
import { HttpError } from "./http.js";
import { listProperties, listUniqueConstraints } from "./databases.js";
import { rowOf } from "./pages.js";

export { listUniqueConstraints };

type Reader = DbLike;

const TEXT_TYPES: readonly PropertyType[] = ["text", "url", "email", "phone"];
const GROUPS_MAX = 100;
const ROWS_PER_GROUP = 10;

/** One cell as a constraint compares it: trimmed and folded when it is text, null when empty. */
function part(constraint: UniqueConstraint, type: PropertyType | undefined, value: unknown): string | number | null {
  if (typeof value === "number") return value;
  if (typeof value !== "string") return null;
  const text = TEXT_TYPES.includes(type as PropertyType);
  let s = text && constraint.trim ? value.trim() : value;
  if (!s) return null;
  if (text && constraint.caseInsensitive) s = s.toLowerCase();
  return s;
}

/** The key of a row under a constraint, or null when a column is empty (empty values are never compared). */
export function constraintKey(constraint: UniqueConstraint, types: ReadonlyMap<string, PropertyType>, cells: (propertyId: string) => unknown): string | null {
  const parts: (string | number)[] = [];
  for (const id of constraint.propertyIds) {
    const p = part(constraint, types.get(id), cells(id));
    if (p === null) return null;
    parts.push(p);
  }
  return JSON.stringify(parts);
}

interface StoredRow {
  id: string;
  title: string;
  cells: Record<string, unknown>;
}

/** The rows of a database with only the columns the constraints read (no full page is loaded). */
function loadRows(db: Reader, databaseId: string, propertyIds: string[], except: string | null): StoredRow[] {
  return scan(db, databaseId, propertyIds)
    .filter((r) => r[0] !== except)
    .map((r) => ({ id: r[0] as string, title: r[1] as string, cells: Object.fromEntries(propertyIds.map((id, i) => [id, r[2 + i]])) }));
}

/** Raw rows `[id, title, ...cells]`, read straight from SQLite: this runs on every write to a constrained database. */
function scan(db: Reader, databaseId: string, propertyIds: string[]): unknown[][] {
  const columns = [sql`id`, sql`title`, ...propertyIds.map((id) => sql`json_extract(props, ${`$."${id.replace(/"/g, "")}"`})`)];
  return db.values(sql`select ${sql.join(columns, sql`, `)} from pages where ${rowOf(databaseId)} and kind = 'row' and template = 0 and deleted_at is null`);
}

const typesOf = (properties: DatabaseProperty[]) => new Map(properties.map((p) => [p.id, p.type]));
const namesOf = (c: UniqueConstraint, properties: DatabaseProperty[]) =>
  c.propertyIds.map((id) => `"${properties.find((p) => p.id === id)?.name ?? id}"`).join(" + ");

const columnsOf = (c: UniqueConstraint, properties: DatabaseProperty[]) => c.propertyIds.map((id) => properties.find((p) => p.id === id)?.name ?? id).join(" + ");

/** Another row has the value already; `row` null: one the person can't read. */
function taken(c: UniqueConstraint, properties: DatabaseProperty[], row: { id: string; title: string } | null): HttpError {
  const columns = columnsOf(c, properties);
  const message = row ? t("error.uniqueTaken", { columns, row: row.title || t("common.untitled") }) : t("error.uniqueTakenHidden", { columns });
  return new HttpError(409, "unique_violation", message, { constraintId: c.id, propertyIds: c.propertyIds, row: row && { id: row.id, title: row.title } });
}

/** Several rows would get the same value at once. */
const repeated = (c: UniqueConstraint, properties: DatabaseProperty[]) =>
  new HttpError(409, "unique_violation", t("error.uniqueRepeated", { columns: columnsOf(c, properties) }), { constraintId: c.id, propertyIds: c.propertyIds, row: null });

/**
 * Refuses a row write that would repeat a value declared unique. `props` is the row as it will be stored; with
 * `touched`, only the constraints that read one of those columns are checked. Synchronous, so that run inside
 * the write's transaction nothing can slip in between the check and the write. The message is for people; the error's
 * details name the constraint, its columns and the other row by their ids (`row` null: one the person can't read).
 */
export function assertUnique(
  db: Db,
  databaseId: string,
  rowId: string | null,
  props: Record<string, unknown>,
  touched: Iterable<string> | null,
  visible?: (rowId: string) => boolean,
): void {
  const all = listUniqueConstraints(db, databaseId);
  if (!all.length) return;
  const changed = touched ? new Set(touched) : null;
  const relevant = all.filter((c) => !changed || c.propertyIds.some((id) => changed.has(id)));
  if (!relevant.length) return;
  const properties = listProperties(db, databaseId);
  const types = typesOf(properties);
  // What this row will hold under each constraint; a constraint with an empty column has nothing to compare.
  const candidates = relevant.map((c) => ({ c, parts: c.propertyIds.map((id) => part(c, types.get(id), props[id])) })).filter((x) => x.parts.every((p) => p !== null));
  if (!candidates.length) return;
  const ids = [...new Set(candidates.flatMap((x) => x.c.propertyIds))];
  const at = new Map(ids.map((id, i) => [id, 2 + i]));
  for (const r of scan(db, databaseId, ids)) {
    if (r[0] === rowId) continue;
    for (const { c, parts } of candidates) {
      if (!c.propertyIds.every((id, i) => part(c, types.get(id), r[at.get(id)!]) === parts[i])) continue;
      throw taken(c, properties, !visible || visible(r[0] as string) ? { id: r[0] as string, title: r[1] as string } : null);
    }
  }
}

/**
 * Refuses a change of one column in several rows, once it is written and before its transaction ends, when it repeats a value
 * declared unique: with another row, or among these rows. As assertUnique does for each, but the database is read once.
 */
export function assertRowsUnique(db: Db, databaseId: string, rowIds: ReadonlySet<string>, propertyId: string, visible: (rowId: string) => boolean): void {
  const relevant = listUniqueConstraints(db, databaseId).filter((c) => c.propertyIds.includes(propertyId));
  if (!relevant.length || !rowIds.size) return;
  const properties = listProperties(db, databaseId);
  const types = typesOf(properties);
  for (const c of relevant) {
    // For each value, a row that holds it: one that wasn't changed, if there is any.
    const holders = new Map<string, StoredRow>();
    const rows = loadRows(db, databaseId, c.propertyIds, null);
    for (const r of [...rows.filter((one) => !rowIds.has(one.id)), ...rows.filter((one) => rowIds.has(one.id))]) {
      const key = constraintKey(c, types, (id) => r.cells[id]);
      if (key === null) continue;
      const holder = holders.get(key);
      if (!holder) holders.set(key, r);
      else if (rowIds.has(r.id)) throw rowIds.has(holder.id) ? repeated(c, properties) : taken(c, properties, visible(holder.id) ? holder : null);
    }
  }
}

/**
 * The rows that hold the key a constraint reads from `values` (cells by property id, as they would be stored): none,
 * one, or several when rows were written without the check (offline sync, say). Null when a column of the key is
 * empty, since empty values are never compared. Trashed rows and templates are not rows of the database.
 */
export function findRowsByKey(db: Reader, databaseId: string, constraint: UniqueConstraint, properties: DatabaseProperty[], values: Record<string, unknown>): string[] | null {
  const types = typesOf(properties);
  const wanted = constraintKey(constraint, types, (id) => values[id]);
  if (wanted === null) return null;
  const ids = constraint.propertyIds;
  return scan(db, databaseId, ids)
    .filter((r) => constraintKey(constraint, types, (id) => r[2 + ids.indexOf(id)]) === wanted)
    .map((r) => r[0] as string);
}

/**
 * Rows written in bulk (a CSV import, inside its transaction) follow the same rule as rows added one by one: refused
 * when they repeat a value a unique constraint forbids, among themselves or with the rows already there. One pass per
 * constraint, however many rows were added. Rows the person may not read are named "another row".
 */
export function assertUniqueAfterImport(db: Reader, databaseId: string, added: ReadonlySet<string>, visible: (rowId: string) => boolean): void {
  if (!added.size) return;
  const constraints = listUniqueConstraints(db, databaseId);
  if (!constraints.length) return;
  const properties = listProperties(db, databaseId);
  const types = typesOf(properties);
  for (const c of constraints) {
    const byKey = new Map<string, StoredRow[]>();
    for (const r of loadRows(db, databaseId, c.propertyIds, null)) {
      const key = constraintKey(c, types, (id) => r.cells[id]);
      if (key === null) continue;
      byKey.set(key, [...(byKey.get(key) ?? []), r]);
    }
    const groups: DuplicateGroup[] = [...byKey.entries()]
      .filter(([, rows]) => rows.length > 1 && rows.some((r) => added.has(r.id)))
      .map(([key, rows]) => ({
        value: JSON.parse(key) as (string | number)[],
        rows: rows
          .slice(0, ROWS_PER_GROUP)
          .map((r) => (added.has(r.id) || visible(r.id) ? { id: r.id, title: r.title } : { id: "", title: "another row" })),
        count: rows.length,
      }));
    if (groups.length) {
      const shown = groups.slice(0, GROUPS_MAX);
      throw new HttpError(
        409,
        "unique_violation",
        `Unique constraint on ${namesOf(c, properties)} (${c.id}) refused the import: ${groups.length} value(s) would be repeated. ${describeGroups(shown, groups.length)}`,
        { groups: shown, total: groups.length },
      );
    }
  }
}

export interface DuplicateGroup {
  value: (string | number)[];
  rows: { id: string; title: string }[];
  count: number;
}

/** The sets of rows that already share a key under `constraint`, at most 100 sets (`override` tests values not stored yet). */
export function findDuplicateGroups(
  db: Reader,
  databaseId: string,
  constraint: UniqueConstraint,
  properties: DatabaseProperty[],
  override?: { propertyId: string; type: PropertyType; values: ReadonlyMap<string, CellValue>; replaceAll: boolean },
): { groups: DuplicateGroup[]; total: number } {
  const types = typesOf(properties);
  if (override) types.set(override.propertyId, override.type);
  const groups = new Map<string, { value: (string | number)[]; rows: { id: string; title: string }[]; count: number }>();
  for (const r of loadRows(db, databaseId, constraint.propertyIds, null)) {
    const key = constraintKey(constraint, types, (id) => (override && id === override.propertyId && (override.replaceAll || override.values.has(r.id)) ? (override.values.get(r.id) ?? null) : r.cells[id]));
    if (key === null) continue;
    const group = groups.get(key) ?? { value: JSON.parse(key) as (string | number)[], rows: [], count: 0 };
    group.count++;
    if (group.rows.length < ROWS_PER_GROUP) group.rows.push({ id: r.id, title: r.title });
    groups.set(key, group);
  }
  const duplicated = [...groups.values()].filter((g) => g.count > 1);
  return { groups: duplicated.slice(0, GROUPS_MAX), total: duplicated.length };
}

const sameConstraint = (a: Pick<UniqueConstraint, "propertyIds" | "caseInsensitive" | "trim">, b: Pick<UniqueConstraint, "propertyIds" | "caseInsensitive" | "trim">) =>
  a.caseInsensitive === b.caseInsensitive && a.trim === b.trim && [...a.propertyIds].sort().join() === [...b.propertyIds].sort().join();

const describeGroups = (groups: DuplicateGroup[], total: number) =>
  groups.slice(0, 20).map((g) => `${g.value.map((v) => JSON.stringify(v)).join(" + ")}: ${g.rows.map((r) => `"${r.title || "Untitled"}" (${r.id})`).join(", ")}${g.count > g.rows.length ? ` and ${g.count - g.rows.length} more` : ""}`).join("; ")
  + (total > 20 ? `; and ${total - 20} more group(s)` : "");

export interface ConstraintInput {
  propertyIds: string[];
  caseInsensitive?: boolean | undefined;
  trim?: boolean | undefined;
}

/** Replaces the constraints of a database. Refused while rows already share a value that a new constraint forbids. */
export function setUniqueConstraints(db: Db, databaseId: string, inputs: ConstraintInput[]): UniqueConstraint[] {
  if (inputs.length > UNIQUE_CONSTRAINTS_MAX) throw new HttpError(400, "too_many_constraints", `At most ${UNIQUE_CONSTRAINTS_MAX} unique constraints.`);
  const properties = listProperties(db, databaseId);
  const existing = listUniqueConstraints(db, databaseId);
  const next: UniqueConstraint[] = inputs.map((input) => {
    const ids = input.propertyIds;
    if (new Set(ids).size !== ids.length) throw new HttpError(400, "invalid_constraint", "A constraint cannot name a property twice.");
    for (const id of ids) {
      const prop = properties.find((p) => p.id === id);
      if (!prop) throw new HttpError(400, "unknown_property", `Unknown property ${id}.`);
      if (!UNIQUE_CONSTRAINT_TYPES.includes(prop.type)) {
        throw new HttpError(400, "invalid_constraint", `"${prop.name}" is a ${prop.type} property: only ${UNIQUE_CONSTRAINT_TYPES.join(", ")} can be unique.`);
      }
    }
    const candidate = { propertyIds: ids, caseInsensitive: input.caseInsensitive ?? true, trim: input.trim ?? true };
    return { id: existing.find((e) => sameConstraint(e, candidate))?.id ?? randomUUID(), ...candidate };
  });
  for (let i = 0; i < next.length; i++) {
    if (next.some((o, j) => j > i && sameConstraint(o, next[i]!))) throw new HttpError(400, "invalid_constraint", "Two constraints are the same.");
  }
  for (const c of next) {
    if (existing.some((e) => e.id === c.id)) continue;
    const { groups, total } = findDuplicateGroups(db, databaseId, c, properties);
    if (total) {
      throw new HttpError(
        409,
        "unique_duplicates",
        `${total} group(s) of rows already share a value on ${namesOf(c, properties)}; fix them first. ${describeGroups(groups, total)}`,
        { groups, total },
      );
    }
  }
  db.transaction((tx) => {
    tx.delete(databaseUniqueConstraints).where(eq(databaseUniqueConstraints.databaseId, databaseId)).run();
    next.forEach((c, position) => tx.insert(databaseUniqueConstraints).values({ id: c.id, databaseId, position, propertyIds: c.propertyIds, caseInsensitive: c.caseInsensitive, trim: c.trim }).run());
  });
  return next;
}

/** Constraints that read a column. */
export const constraintsUsing = (db: Reader, databaseId: string, propertyId: string) => listUniqueConstraints(db, databaseId).filter((c) => c.propertyIds.includes(propertyId));

/** Refuses an operation on a column that a unique constraint reads, naming the constraint. */
export function assertNotConstrained(db: Reader, databaseId: string, prop: DatabaseProperty, what: string): void {
  const used = constraintsUsing(db, databaseId, prop.id);
  if (used.length) {
    throw new HttpError(409, "property_in_use", `Property "${prop.name}" is used by a unique constraint (${used.map((c) => c.id).join(", ")}). Remove the constraint before ${what}.`);
  }
}

/** For a column about to take new values or a new type: refuses what would leave a unique constraint with duplicates. */
/** `values` holds the new value of every row (`replaceAll`, a type change) or only of the rows that change. */
export function assertStillUnique(db: Reader, databaseId: string, prop: DatabaseProperty, type: PropertyType, values: ReadonlyMap<string, CellValue>, replaceAll: boolean): void {
  const used = constraintsUsing(db, databaseId, prop.id);
  if (!used.length) return;
  const properties = listProperties(db, databaseId);
  if (!UNIQUE_CONSTRAINT_TYPES.includes(type)) {
    throw new HttpError(409, "property_in_use", `Property "${prop.name}" is used by a unique constraint, which cannot hold ${type} values. Remove the constraint first.`);
  }
  for (const c of used) {
    const { groups, total } = findDuplicateGroups(db, databaseId, c, properties, { propertyId: prop.id, type, values, replaceAll });
    if (total) throw new HttpError(409, "unique_violation", `This change would leave ${total} group(s) of rows sharing a value on ${namesOf(c, properties)}: ${describeGroups(groups, total)}`);
  }
}
