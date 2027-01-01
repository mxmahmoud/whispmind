import { and, eq, inArray } from "drizzle-orm";
import {
  COMPUTED_TYPES,
  editedCell,
  isSingleOption,
  rowsEditModes,
  sameCell,
  t,
  valueSchema,
  type CellValue,
  type DatabaseProperty,
  type FileValue,
  type RowsEdited,
  type RowsEditMode,
} from "@whispmind/shared";
import { byRoutine } from "./ai-made.js";
import { getRowPage, isFile, listOf, listRowPages, listUniqueConstraints, syncTwin, toRow, validateValues } from "./databases.js";
import type { Db, DbLike } from "./db/index.js";
import { attachments, pages, users } from "./db/schema.js";
import { HttpError } from "./http.js";
import { rowOf } from "./pages.js";
import { isHeld } from "./property-guard.js";
import { checkRoleLinks, keepOneParent, linkedRows, shiftDependents } from "./subitems.js";
import { assertRowsUnique } from "./unique-constraints.js";

/**
 * Writing the cells of rows: what a change of one row (PATCH /api/databases/:id/rows/:rowId) and one of a column in several
 * (POST /api/databases/:id/rows/update) have in common, and the latter's own rules. Rights and locks are the routes' matter.
 */

type Cells = Record<string, CellValue>;

/** Who writes: the person, or a routine that has this person's rights. */
export interface CellWriter {
  userId: string;
  routine: boolean;
}

/** After a row's links were written: a row given as a sub-item leaves its previous parent. Returns the ids of the rows written. */
export function afterRoleLinks(tx: DbLike, properties: DatabaseProperty[], rowId: string, values: Cells, before: Cells = {}): string[] {
  const children = properties.find((p) => p.type === "relation" && p.config.role === "children");
  if (!children || !(children.id in values)) return [];
  const list = (v: CellValue | undefined) => (Array.isArray(v) ? (v as string[]) : []);
  return keepOneParent(tx, properties, rowId, list(before[children.id]), list(values[children.id]));
}

/**
 * Writes checked cells to a row (null empties one), and with them its title or icon, then what follows from it in other rows: the
 * other side of its relations, one parent for each sub-item, the dates of the rows that wait on it. Read as it is written, so that
 * an edit of this very moment is never written over. `own`: see shiftDependents. Returns the ids of all rows written, this one first.
 */
export function writeCells(
  tx: DbLike,
  databaseId: string,
  properties: DatabaseProperty[],
  rowId: string,
  values: Cells,
  by: CellWriter,
  { title, icon, own }: { title?: string | undefined; icon?: string | null | undefined; own?: ReadonlySet<string> } = {},
): string[] {
  const current = tx.select({ props: pages.props }).from(pages).where(eq(pages.id, rowId)).get()!;
  const before = { ...(current.props ?? {}) } as Cells;
  const props = { ...before };
  for (const [k, v] of Object.entries(values)) {
    if (v === null) delete props[k];
    else props[k] = v;
  }
  const write = () =>
    tx
      .update(pages)
      .set({ props, updatedAt: new Date(), updatedBy: by.userId, ...(title !== undefined ? { title } : {}), ...(icon !== undefined ? { icon } : {}) })
      .where(eq(pages.id, rowId))
      .run();
  if (by.routine) byRoutine(tx, rowId, write);
  else write();
  const linked = properties.flatMap((p) =>
    p.type === "relation" && p.id in values
      ? syncTwin(tx, p, rowId, (before[p.id] as string[] | null) ?? [], (props[p.id] as string[] | null) ?? [], by.routine ? null : by.userId)
      : [],
  );
  const parted = afterRoleLinks(tx, properties, rowId, values, before);
  // Rows waiting on this one follow its dates, when the database asks for it.
  const moved = shiftDependents(tx, databaseId, properties, rowId, before, props, own);
  return [rowId, ...linked, ...parted, ...moved];
}

// --- One column in several rows ----------------------------------------------------------------------------------------------

const invalid = (prop: DatabaseProperty) => new HttpError(400, "invalid_value", t("error.invalidValue", { name: prop.name }));

/** What a row is to hold in the column, from what it holds now; undefined for a row that is to stay as it is. */
export type NextCell = (now: CellValue) => CellValue | undefined;

/**
 * The same value for every row. Only what is given is checked: what a cell holds already stays when something is added to it, also
 * a link to a row in the trash or a person whose account is gone.
 */
export function givenCell(db: DbLike, properties: DatabaseProperty[], prop: DatabaseProperty, value: unknown, mode: RowsEditMode): NextCell {
  if (value === undefined || !rowsEditModes(prop).includes(mode)) throw invalid(prop);
  if (mode !== "set" && !(Array.isArray(value) && value.length)) throw invalid(prop);
  const cells = valueSchema(prop.type);
  if (mode === "remove") {
    // It may be gone by now, and is taken out all the same.
    const gone = cells.safeParse(value);
    if (!gone.success) throw invalid(prop);
    return (now) => editedCell(now, gone.data, mode);
  }
  const given = validateValues(db, properties, null, { [prop.id]: value }).values[prop.id] ?? null;
  return (now) => {
    const next = editedCell(now, given, mode);
    // More than a cell of this column may hold.
    if (mode === "add" && !sameCell(now, next) && !cells.safeParse(next).success) throw invalid(prop);
    return next;
  };
}

/**
 * What a cell held before, as it can be written now. What was deleted for good since is left out, as it would have gone from the
 * cell: an option, an account, a row that isn't even in the trash. Undefined when the column takes no such value.
 */
export function formerCell(db: DbLike, prop: DatabaseProperty, value: unknown): CellValue | undefined {
  const parsed = valueSchema(prop.type).safeParse(value);
  if (!parsed.success) return undefined;
  const cell = parsed.data;
  const option = (id: string) => !!prop.config.options?.some((o) => o.id === id);
  if (isSingleOption(prop.type)) return typeof cell === "string" && option(cell) ? cell : null;
  if (!Array.isArray(cell)) return cell === "" ? null : cell;
  const ids = [...new Set(cell as string[])];
  let there = option;
  if (prop.type === "person" || prop.type === "relation") {
    const found =
      prop.type === "person"
        ? db.select({ id: users.id }).from(users).where(inArray(users.id, ids)).all()
        : db
            .select({ id: pages.id })
            .from(pages)
            .where(and(inArray(pages.id, ids), rowOf(prop.config.databaseId ?? ""), eq(pages.kind, "row"), eq(pages.template, false)))
            .all();
    const known = new Set(found.map(({ id }) => id));
    there = (id) => known.has(id);
  }
  const left = ids.filter(there);
  return left.length ? left : null;
}

/**
 * What a row template puts into the cells of a row that is there: where the row has nothing in them. Left alone are columns that are worked
 * out, those that must not repeat, and those with a meaning of their own, a parent say: given to several rows at once, it could be one of
 * them. `cells`: those of the template, with the files that were copied for this row.
 */
export function cellsToFill(db: DbLike, databaseId: string, properties: DatabaseProperty[], rowId: string, cells: Record<string, unknown>): Cells {
  const page = getRowPage(db, databaseId, rowId);
  if (!page) return {};
  const unique = new Set(listUniqueConstraints(db, databaseId).flatMap((c) => c.propertyIds));
  const own = new Set(db.select({ id: attachments.id }).from(attachments).where(eq(attachments.pageId, rowId)).all().map(({ id }) => id));
  const filled: Cells = {};
  for (const prop of properties) {
    if (prop.type === "title" || COMPUTED_TYPES.includes(prop.type) || prop.config.role || unique.has(prop.id)) continue;
    if (isHeld(page.props?.[prop.id]) || !isHeld(cells[prop.id])) continue;
    const files = prop.type === "file" ? ((listOf(cells[prop.id], isFile) as FileValue[] | null) ?? []).filter((file) => own.has(file.id)) : null;
    const value = files ? (files.length ? files : null) : formerCell(db, prop, cells[prop.id]);
    if (isHeld(value)) filled[prop.id] = value!;
  }
  return filled;
}

/** One row's change, as the database's automations are told of it. */
export interface WrittenRow {
  rowId: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
}

/**
 * Changes one column in several rows, all of them or none, each as a change of that row alone would: only rows that hold something
 * else afterwards are written. The rows are live ones of the database that the person may edit.
 * `staying`: rows that the change left out, as the person can't change them (any more). They don't move with the date of one that they
 * wait on either, and nothing is told of them.
 * `onWritten` is asked last, with the ids of all rows written; when it throws, nothing is.
 */
export function editRows(
  db: Db,
  databaseId: string,
  properties: DatabaseProperty[],
  prop: DatabaseProperty,
  rows: ReadonlyMap<string, NextCell>,
  by: CellWriter,
  { visible, staying = [], onWritten }: { visible: (rowId: string) => boolean; staying?: readonly string[]; onWritten?: ((written: string[]) => void) | undefined },
): { written: WrittenRow[]; cells: RowsEdited["cells"] } {
  return db.transaction((tx) => {
    const own = new Set([...rows.keys(), ...staying]);
    // Each row as it is now: read all at once, and one anew once something was written to it.
    const read = new Map(listRowPages(tx, databaseId, inArray(pages.id, [...rows.keys()])).map((page) => [page.id, toRow(page, properties).values]));
    const valuesOf = (rowId: string) => {
      const values = read.get(rowId) ?? toRow(getRowPage(tx, databaseId, rowId)!, properties).values;
      read.set(rowId, values);
      return values;
    };
    const cellOf = (rowId: string): CellValue => valuesOf(rowId)[prop.id] ?? null;
    const before = new Map([...rows.keys()].map((rowId) => [rowId, cellOf(rowId)]));
    const known = prop.config.role ? linkedRows(tx, databaseId) : undefined;
    const written: WrittenRow[] = [];
    const ids = new Set<string>();
    for (const [rowId, next] of rows) {
      const was = valuesOf(rowId);
      const now = was[prop.id] ?? null;
      const cell = next(now);
      if (cell === undefined || sameCell(now, cell)) continue;
      const values = { [prop.id]: cell };
      checkRoleLinks(tx, databaseId, properties, rowId, values, known);
      for (const id of writeCells(tx, databaseId, properties, rowId, values, by, { own })) {
        ids.add(id);
        read.delete(id);
        known?.set(id, (tx.select({ props: pages.props }).from(pages).where(eq(pages.id, id)).get()?.props ?? {}) as Cells);
      }
      written.push({ rowId, before: was, after: valuesOf(rowId) });
    }
    // Read through `db`: the same connection, so it sees the rows just written in this transaction.
    assertRowsUnique(db, databaseId, new Set(written.map(({ rowId }) => rowId)), prop.id, visible);
    onWritten?.([...ids]);
    return { written, cells: [...before].map(([rowId, cell]) => ({ rowId, before: cell, after: cellOf(rowId) })) };
  });
}
