import { randomUUID } from "node:crypto";
import { and, eq, inArray, max } from "drizzle-orm";
import {
  MAX_CHAIN_DEPTH,
  daysBetween,
  dependencyProps,
  isCalendarDay,
  reaches,
  roleProperty,
  shiftDate,
  subItemProps,
  t,
  type CellValue,
  type DatabaseProperty,
  type DateValue,
  type RelationRole,
} from "@whispmind/shared";
import { databaseProperties, pages } from "./db/schema.js";
import type { DbLike } from "./db/index.js";
import { HttpError } from "./http.js";
import { isDate, isText, listProperties, listRowPages } from "./databases.js";
import { rowOf } from "./pages.js";

/**
 * Sub-items ("parent" / "children") and dependencies ("blocks" / "blockedBy") are relations of a database to itself
 * with a role. Here: turning them on and off, refusing loops, keeping one parent per row, and moving the rows a row
 * blocks when its dates move.
 */

type Props = Record<string, CellValue>;

const PAIRS = {
  subItems: { roles: ["parent", "children"], names: ["subItems.parentColumn", "subItems.childrenColumn"] },
  dependencies: { roles: ["blockedBy", "blocks"], names: ["dependencies.blockedByColumn", "dependencies.blocksColumn"] },
} as const;
export type Structure = keyof typeof PAIRS;

/** The rows a relation cell names. As it is stored it may hold something else, which is left out, as everywhere (toRow). */
const idsOf = (props: Props | undefined, propId: string): string[] => {
  const v = props?.[propId];
  return Array.isArray(v) ? (v as unknown[]).filter((id): id is string => isText(id)) : [];
};

/** The columns of sub-items or dependencies there are. */
const columnsOf = (properties: DatabaseProperty[], kind: Structure) => properties.filter((p) => p.type === "relation" && PAIRS[kind].roles.includes(p.config.role as never));
/** The columns that go with all that is in them when one of the two is turned on or off: both, or half a pair that an older version left. */
export function structureColumnsToGo(properties: DatabaseProperty[], kind: Structure, enabled: boolean): DatabaseProperty[] {
  const existing = columnsOf(properties, kind);
  return enabled && existing.length === 2 ? [] : existing;
}

/** Adds the two columns of sub-items or dependencies to a database (nothing when they are there), or removes them. */
export function setStructure(db: DbLike, databaseId: string, kind: Structure, enabled: boolean) {
  const { roles, names } = PAIRS[kind];
  const existing = columnsOf(listProperties(db, databaseId), kind);
  if (!enabled) {
    for (const p of existing) removeRoleColumn(db, databaseId, p);
    return;
  }
  if (existing.length === 2) return;
  // Half a pair (left by an older version): start again with a whole one.
  for (const p of existing) removeRoleColumn(db, databaseId, p);
  const taken = new Set(listProperties(db, databaseId).map((p) => p.name.toLowerCase()));
  const free = (base: string) => {
    let name = base;
    for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base} ${i}`;
    return name;
  };
  const position =
    (db
      .select({ max: max(databaseProperties.position) })
      .from(databaseProperties)
      .where(eq(databaseProperties.databaseId, databaseId))
      .get()?.max ?? -1) + 1;
  const [a, b] = [randomUUID(), randomUUID()];
  db.insert(databaseProperties)
    .values([
      { id: a, databaseId, name: free(t(names[0])), type: "relation", config: { databaseId, twinPropertyId: b, role: roles[0] }, position },
      { id: b, databaseId, name: free(t(names[1])), type: "relation", config: { databaseId, twinPropertyId: a, role: roles[1] }, position: position + 1 },
    ])
    .run();
}

/** Deletes a column with a role and its values (its twin is handled by the caller or the next call). */
function removeRoleColumn(db: DbLike, databaseId: string, prop: DatabaseProperty) {
  for (const r of listRowPages(db, databaseId)) {
    if (!r.props || !(prop.id in r.props)) continue;
    const { [prop.id]: _removed, ...rest } = r.props;
    db.update(pages).set({ props: rest }).where(eq(pages.id, r.id)).run();
  }
  db.delete(databaseProperties).where(eq(databaseProperties.id, prop.id)).run();
}

/** The twin of a column with a role, which goes with it when it is deleted. */
export function roleTwin(properties: DatabaseProperty[], prop: DatabaseProperty): DatabaseProperty | undefined {
  if (prop.type !== "relation" || !prop.config.role) return undefined;
  return properties.find((p) => p.id === prop.config.twinPropertyId && p.config.role);
}

/** The cells of every row of a database, by row: what checkRoleLinks follows the links in. */
export const linkedRows = (db: DbLike, databaseId: string): Map<string, Props> => new Map(listRowPages(db, databaseId).map((r) => [r.id, (r.props ?? {}) as Props]));

/**
 * Refuses values that would give a row two parents, link a row to itself, or close a loop (a row inside its own
 * sub-items, a task that ends up waiting for itself). `rowId` is null for a new row, which nothing links to yet. `known`: the
 * rows as they are now, where many are checked one after the other and reading them all for each would take too long.
 */
export function checkRoleLinks(db: DbLike, databaseId: string, properties: DatabaseProperty[], rowId: string | null, values: Props, known?: ReadonlyMap<string, Props>) {
  const written = properties.filter((p) => p.type === "relation" && p.config.role && p.id in values);
  if (!written.length) return;
  const rows = known ?? linkedRows(db, databaseId);
  const prop = (role: RelationRole) => roleProperty(properties, role);
  // Links as they would be once these values are written.
  const linked = (id: string, role: RelationRole): string[] => {
    const p = prop(role);
    if (!p) return [];
    return id === rowId && p.id in values ? idsOf(values, p.id) : idsOf(rows.get(id), p.id);
  };
  const up = (id: string) => linked(id, "parent");
  const next = (id: string) => linked(id, "blocks");
  for (const p of written) {
    const targets = idsOf(values, p.id);
    if (rowId && targets.includes(rowId)) throw new HttpError(400, "self_link", t("error.selfLink", { name: p.name }));
    if (p.config.role === "parent" && targets.length > 1) throw new HttpError(400, "one_parent", t("error.oneParent"));
    if (!rowId) continue;
    for (const target of targets) {
      const loop =
        p.config.role === "parent"
          ? reaches(up, target, rowId)
          : p.config.role === "children"
            ? reaches(up, rowId, target)
            : p.config.role === "blockedBy"
              ? reaches(next, rowId, target)
              : reaches(next, target, rowId);
      if (loop)
        throw new HttpError(400, "link_loop", t(p.config.role === "parent" || p.config.role === "children" ? "error.subItemLoop" : "error.dependencyLoop"));
    }
  }
}

/**
 * After a row's sub-items were written (and their twin cells updated): each new sub-item leaves its previous parent,
 * so that a row always has one parent at most. Returns the ids of the rows written.
 */
export function keepOneParent(db: DbLike, properties: DatabaseProperty[], rowId: string, before: string[], after: string[]): string[] {
  const sub = subItemProps(properties);
  const written: string[] = [];
  if (!sub) return written;
  for (const child of after.filter((id) => !before.includes(id))) {
    const row = db.select({ props: pages.props }).from(pages).where(eq(pages.id, child)).get();
    if (!row) continue;
    const props = { ...(row.props ?? {}) } as Props;
    const others = idsOf(props, sub.parent.id).filter((id) => id !== rowId);
    if (!others.length) continue;
    props[sub.parent.id] = [rowId];
    db.update(pages).set({ props }).where(eq(pages.id, child)).run();
    written.push(child);
    for (const old of db.select({ id: pages.id, props: pages.props }).from(pages).where(inArray(pages.id, others)).all()) {
      const p = { ...(old.props ?? {}) } as Props;
      // A pushed cell may name any page as the parent: one that doesn't hold this sub-item stays as it is.
      if (!idsOf(p, sub.children.id).includes(child)) continue;
      const kept = idsOf(p, sub.children.id).filter((id) => id !== child);
      if (kept.length) p[sub.children.id] = kept;
      else delete p[sub.children.id];
      db.update(pages).set({ props: p, updatedAt: new Date() }).where(eq(pages.id, old.id)).run();
      written.push(old.id);
    }
  }
  return written;
}

/** A date cell whose days can be counted. As it is stored it may hold something else, or a text that is no day: that is no date. */
const dateOf = (v: CellValue | undefined): DateValue | null => {
  if (!isDate(v)) return null;
  const d = v as DateValue;
  return [d.start, d.end || d.start].every((at) => isCalendarDay(at.slice(0, 10))) ? d : null;
};

/** The day a date cell ends on. */
const endDay = (v: CellValue | undefined): string | null => {
  const d = dateOf(v);
  return d && (d.end || d.start).slice(0, 10);
};

/**
 * When "move the rows it blocks" is on and a row's date moved, the rows it blocks (and the rows they block, and so
 * on) move by as many days, so the gaps between them stay. Each row moves once. Returns the ids of the rows moved. `own`: rows
 * that are given a date of their own by the same change. They don't move with this one, and those they block follow them.
 */
export function shiftDependents(db: DbLike, databaseId: string, properties: DatabaseProperty[], rowId: string, before: Props, after: Props, own: ReadonlySet<string> = new Set()): string[] {
  const deps = dependencyProps(properties);
  if (!deps?.blocks.config.shiftDependents) return [];
  const moved: string[] = [];
  for (const date of properties.filter((p) => p.type === "date")) {
    const from = endDay(before[date.id]);
    const to = endDay(after[date.id]);
    if (!from || !to || from === to) continue;
    const days = daysBetween(from, to);
    const seen = new Set([rowId, ...own]);
    let wave = idsOf(after, deps.blocks.id);
    for (let depth = 0; wave.length && depth < MAX_CHAIN_DEPTH; depth++) {
      const nextWave: string[] = [];
      const found = db
        .select({ id: pages.id, props: pages.props })
        .from(pages)
        .where(
          and(
            inArray(
              pages.id,
              wave.filter((id) => !seen.has(id)),
            ),
            rowOf(databaseId),
          ),
        )
        .all();
      for (const r of found) {
        if (seen.has(r.id)) continue;
        seen.add(r.id);
        const props = { ...(r.props ?? {}) } as Props;
        const v = dateOf(props[date.id]);
        if (v) {
          props[date.id] = { start: shiftDate(v.start, days), end: v.end ? shiftDate(v.end, days) : null };
          db.update(pages).set({ props, updatedAt: new Date() }).where(eq(pages.id, r.id)).run();
          if (!moved.includes(r.id)) moved.push(r.id);
        }
        nextWave.push(...idsOf(props, deps.blocks.id));
      }
      wave = nextWave;
    }
  }
  return moved;
}
