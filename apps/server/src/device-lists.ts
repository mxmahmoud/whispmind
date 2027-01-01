import { createHash } from "node:crypto";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import {
  atLeast,
  cellText,
  dayIn,
  formatCalc,
  formatDate,
  formatNumber,
  formatValue,
  hasRelationIdentityFilters,
  iconText,
  labelledOnCard,
  numberFormatOf,
  onDevice,
  optionNameKey,
  orderedColumns,
  orderedOptions,
  statusGroupOf,
  tIn,
  type CellValue,
  type DatabaseProperty,
  type DatabaseViewInfo,
  type DateValue,
  type FormulaResult,
  type Locale,
  type RollupValue,
  type ViewContext,
} from "@whispmind/shared";
import type { Db } from "./db/index.js";
import { favorites, pages, pageVisits, users, workspaces } from "./db/schema.js";
import { canReadAs, databaseVersion, listProperties, listViews } from "./databases.js";
import { HttpError, notFound } from "./http.js";
import { getPageMeta } from "./pages.js";
import { memberWorkspaceIds, pageReader, type PageReader } from "./permissions.js";
import { matchingRows } from "./query-rows.js";

/**
 * The widget "A list" of the Android app: one view of one database, with up to two columns beside the name, and a box that
 * ticks a row where there is a column for it. Here is what it shows, and what its setup offers to choose from. Ticking is the
 * app's own PATCH /api/databases/:id/rows/:rowId.
 */

const ROWS_MAX = 50;
const COLUMNS_MAX = 2;
const TITLE_MAX = 200;
const CELL_MAX = 80;
/** What the setup lists of each: a phone shows no more in a menu, and databases can be searched for. */
const CHOICES_MAX = 100;
const DATABASES_MAX = 50;
/** Part of each tag: another number once an answer is written another way. */
const FORMAT = 1;

const id = z.string().max(100);
/**
 * What a widget of this kind says besides its kind. A wish may be old: a column that is gone is left out. What reads otherwise
 * here, as a later app may write it for another kind, counts as not said.
 */
export const listWish = z.object({
  databaseId: id.optional().catch(undefined),
  viewId: id.optional().catch(undefined),
  columns: z.array(id).max(10).optional().catch(undefined),
  /** The column whose box ticks a row. */
  tick: id.nullish().catch(undefined),
  /** That of the answer the device still has. */
  tag: id.optional().catch(undefined),
});
type ListWish = z.infer<typeof listWish>;

/** A cell that isn't empty: a text, or a date as the device shall write it. `label`: the column, where the value alone doesn't say what it is. */
export interface WidgetCell {
  label?: string;
  text?: string;
  day?: string;
  time?: string;
  /** The last day, if there are several, and the time it ends. */
  last?: string;
  until?: string;
}

/**
 * What a press on the box changes: `on` is how it is now. For a status, `is` is the option the cell holds and `to` the one it gets;
 * the device sends the first along, so that nothing is written over what somebody chose meanwhile.
 */
export interface WidgetTick {
  databaseId: string;
  rowId: string;
  column: string;
  type: "checkbox" | "status";
  on: boolean;
  is?: string | null;
  to?: string | null;
}

export interface WidgetRow {
  what: "row";
  title: string;
  url: string;
  cells: WidgetCell[];
  /** Only where the person may change the row. */
  tick?: WidgetTick;
}

export type ListAnswer =
  /** The database, the view or the access to it is gone: these are never told apart. */
  | { gone: true }
  /** Nothing is new since the answer with this tag. */
  | { tag: string; same: true }
  | {
      tag?: string;
      title: string;
      items: WidgetRow[];
      /** How many there are besides. */
      more: number;
      /** Whether the person may add a row. */
      add: boolean;
    };

/** As many as there is room for, in their order, and how many are left. */
export function fitting<T>(items: T[], most: number, room: number): { items: T[]; more: number } {
  const kept: T[] = [];
  let size = 0;
  for (const item of items) {
    size += Buffer.byteLength(JSON.stringify(item)) + 1;
    if (kept.length === most || size > room) break;
    kept.push(item);
  }
  return { items: kept, more: items.length - kept.length };
}

const oneLine = (text: string, most: number) => text.replace(/\s+/g, " ").trim().slice(0, most);
const named = (page: { icon: string | null; title: string }, locale: Locale) => `${iconText(page.icon)}${page.title || tIn(locale, "common.untitled")}`;
/** The name of the database, and of the view where there are several. */
const titleOf = (page: { icon: string | null; title: string }, view: DatabaseViewInfo, views: DatabaseViewInfo[], locale: Locale) =>
  oneLine(`${named(page, locale)}${views.length > 1 ? ` · ${view.name}` : ""}`, TITLE_MAX);

/** A button does something, and what a plugin keeps in a cell only the plugin can show. */
const canShow = (p: DatabaseProperty) => !["title", "button", "plugin"].includes(p.type);
const doneOptions = (p: DatabaseProperty) => orderedOptions(p).filter((o) => statusGroupOf(o) === "done");
const canTick = (p: DatabaseProperty) => p.type === "checkbox" || (p.type === "status" && doneOptions(p).length > 0);

/** The date in a cell, if it holds one. */
function dateIn(prop: DatabaseProperty, value: CellValue): DateValue | null {
  if (prop.type === "date") return value as DateValue;
  if (prop.type === "created_time" || prop.type === "last_edited_time") return { start: value as string };
  if (prop.type !== "formula" && prop.type !== "rollup") return null;
  const worked = value as FormulaResult | RollupValue;
  return worked.kind === "date" ? { start: worked.value } : null;
}

type Names = Omit<ViewContext, "rows" | "me">;

/** A cell as the app writes it. */
export function textOf(prop: DatabaseProperty, value: CellValue, names: Names, tz: string): string {
  if (value === null || value === undefined) return "";
  const date = dateIn(prop, value);
  if (date) {
    // One of several dates in a cell, written here and not by the device: with the time it is there.
    const [start, end] = [date.start, date.end].map((stored) => (stored ? onDevice(stored, tz) : null)).map((at) => at && [at.day, at.time].filter(Boolean).join("T"));
    return start ? formatDate({ start, end }) : "";
  }
  if (prop.type === "formula") {
    const worked = value as FormulaResult;
    if (worked.kind === "number") return formatNumber(worked.value, numberFormatOf(prop));
    if (worked.kind === "boolean") return worked.value ? "✓" : "";
  }
  if (prop.type === "rollup") {
    const worked = value as RollupValue;
    const target = names.rollupTargets[prop.id];
    if (worked.kind !== "list") return formatCalc(worked, target);
    return target ? worked.values.map((v) => textOf(target, v, names, tz)).filter(Boolean).join(", ") : "";
  }
  return ["number", "currency", "percent", "checkbox"].includes(prop.type) ? formatValue(prop, value, {}) : cellText(prop, value, names);
}

function cellOf(prop: DatabaseProperty, value: CellValue | undefined, names: Names, tz: string): WidgetCell | null {
  if (value === null || value === undefined) return null;
  const label = labelledOnCard(prop) ? { label: oneLine(prop.name, CELL_MAX) } : {};
  const date = dateIn(prop, value);
  if (date) {
    const start = onDevice(date.start, tz);
    const end = date.end ? onDevice(date.end, tz) : null;
    if (!start) return null;
    return { ...label, ...start, ...(end && end.day > start.day ? { last: end.day } : {}), ...(end?.time ? { until: end.time } : {}) };
  }
  const text = oneLine(textOf(prop, value, names, tz), CELL_MAX);
  return text ? { ...label, text } : null;
}

function tickOf(prop: DatabaseProperty, value: CellValue | undefined): Pick<WidgetTick, "type" | "on" | "is" | "to"> {
  if (prop.type === "checkbox") return { type: "checkbox", on: value === true };
  const options = orderedOptions(prop);
  const done = doneOptions(prop);
  const is = typeof value === "string" ? value : null;
  const on = done.some((o) => o.id === is);
  // Taken back later, when nobody knows any more what it was before, it begins anew.
  const open = options.find((o) => statusGroupOf(o) === "todo") ?? options.find((o) => statusGroupOf(o) !== "done");
  return { type: "status", on, is, to: on ? (open?.id ?? null) : done[0]!.id };
}

/** The database, if this person may open it: with whatever else is the matter, it isn't there. */
function databaseFor(db: Db, reader: PageReader, databaseId: string | undefined) {
  const page = databaseId ? getPageMeta(db, databaseId) : undefined;
  const role = page?.kind === "database" ? reader.role(page.id) : null;
  return page && role && atLeast(role, "viewer") ? { page, role } : null;
}

/** The rows a view keeps, in its order, as the app shows them to this person; without the groups of a board or a table. */
export function listAnswer(db: Db, user: typeof users.$inferSelect, wish: ListWish, { tz, now, room }: { tz: string; now: Date; room: number }): ListAnswer {
  const locale = user.locale as Locale;
  const reader = pageReader(db, user.id);
  const found = databaseFor(db, reader, wish.databaseId);
  if (!found) return { gone: true };
  const { page, role } = found;
  // Not those of a linked view on some other page, which not everybody can open who can open the database.
  const views = listViews(db, page.id);
  const view = views.find((v) => v.id === wish.viewId);
  if (!view) return { gone: true };

  const canRead = canReadAs(db, user.id);
  const day = dayIn(now, tz);
  // As in GET /databases/:id: what depends on the rights to single pages is worked out each time.
  const fixed = !hasRelationIdentityFilters(view.config) && view.importState === undefined;
  let tag: string | undefined;
  if (fixed) {
    const shared = db.all(sql`SELECT s.page_id, s.role FROM effective_page_permissions s JOIN pages p ON p.id = s.page_id WHERE s.user_id = ${user.id} AND p.parent_id = ${page.id} ORDER BY 1, 2`);
    const parts = [FORMAT, databaseVersion(db, page, role, canRead), day, tz, room, view.id, wish.columns, wish.tick, shared];
    tag = createHash("sha1").update(JSON.stringify(parts)).digest("base64url").slice(0, 22);
    if (wish.tag === tag) return { tag, same: true };
  }

  const properties = listProperties(db, page.id);
  let kept: ReturnType<typeof matchingRows>;
  try {
    // The conditions count days by the server's clock: at noon there it is the day it is on the device.
    kept = matchingRows(db, { databaseId: page.id, properties, view, conditions: view.config, reader: { id: user.id, canRead }, now: new Date(`${day}T12:00:00`) });
  } catch (error) {
    // A condition names a row that this person can't open.
    if (error instanceof HttpError) return { gone: true };
    throw error;
  }
  const names: Names = { properties, people: kept.people, related: kept.related, rollupTargets: kept.rollupTargets };
  const columns = (wish.columns ?? []).slice(0, COLUMNS_MAX).flatMap((column) => properties.filter((p) => p.id === column && canShow(p)));
  const box = properties.find((p) => p.id === wish.tick && canTick(p));

  const shown = kept.rows.slice(0, ROWS_MAX).filter((row) => atLeast(reader.role(row.id), "viewer"));
  const locked = new Set(
    db.select({ id: pages.id }).from(pages).where(and(inArray(pages.id, shown.map((row) => row.id)), eq(pages.locked, true))).all().map((p) => p.id),
  );
  const items = shown.map((row): WidgetRow => ({
    what: "row",
    title: oneLine(named(row, locale), TITLE_MAX),
    url: `/page/${row.id}`,
    cells: columns.map((p) => cellOf(p, row.values[p.id], names, tz)).filter((cell) => cell !== null),
    ...(box && !locked.has(row.id) && atLeast(reader.role(row.id), "editor") ? { tick: { databaseId: page.id, rowId: row.id, column: box.id, ...tickOf(box, row.values[box.id]) } } : {}),
  }));
  const fit = fitting(items, ROWS_MAX, room);
  return { tag, title: titleOf(page, view, views, locale), items: fit.items, more: kept.rows.length - fit.items.length, add: atLeast(role, "editor") };
}

// --- The setup ------------------------------------------------------------------------------------

export const choicesQuery = z.object({
  /** The database whose views and columns are asked for. */
  database: id.optional(),
  /** Words to look for in the names of the databases. */
  q: z.string().max(200).optional(),
});

/** The databases this person can open: their favorites, then those they opened last, themselves or an entry of theirs, then by name. */
function databasesFor(db: Db, user: typeof users.$inferSelect, q: string) {
  const locale = user.locale as Locale;
  const reader = pageReader(db, user.id);
  const words = optionNameKey(q).split(/\s+/).filter(Boolean);
  const all = db
    .select({ id: pages.id, title: pages.title, icon: pages.icon, parentId: pages.parentId, workspaceId: pages.workspaceId })
    .from(pages)
    .where(and(eq(pages.kind, "database"), isNull(pages.deletedAt)))
    .all()
    .filter((d) => words.every((word) => optionNameKey(d.title).includes(word)) && atLeast(reader.role(d.id), "viewer"));

  const starred = new Set(db.select({ id: favorites.pageId }).from(favorites).where(eq(favorites.userId, user.id)).all().map((f) => f.id));
  const opened = new Map<string, number>();
  const visits = db
    .select({ id: pages.id, kind: pages.kind, parentId: pages.parentId })
    .from(pageVisits)
    .innerJoin(pages, eq(pages.id, pageVisits.pageId))
    .where(eq(pageVisits.userId, user.id))
    .orderBy(desc(pageVisits.visitedAt))
    .all();
  visits.forEach((v, n) => {
    const of = v.kind === "row" && v.parentId ? v.parentId : v.id;
    if (!opened.has(of)) opened.set(of, n);
  });
  // One that stands in a page is opened with it.
  const place = (of: string | null) => (of === null ? undefined : opened.get(of)) ?? visits.length;
  const rank = new Map(all.map((d) => [d.id, starred.has(d.id) ? -1 : Math.min(place(d.id), place(d.parentId))]));
  all.sort((a, b) => rank.get(a.id)! - rank.get(b.id)! || a.title.localeCompare(b.title, locale));

  // Only of the spaces they are in: of a page shared by itself, they don't learn whose space it is in.
  const mine = memberWorkspaceIds(db, user.id);
  const spaces = new Map(db.select({ id: workspaces.id, name: workspaces.name, kind: workspaces.kind }).from(workspaces).where(inArray(workspaces.id, mine)).all().map((w) => [w.id, w]));
  /** Where it is: several may have the same name. */
  const from = (d: (typeof all)[number]) => {
    const space = spaces.get(d.workspaceId);
    const above = d.parentId && atLeast(reader.role(d.parentId), "viewer") ? getPageMeta(db, d.parentId) : null;
    return [above && named(above, locale), space && (space.kind === "personal" ? tIn(locale, "workspace.personal") : space.name)].filter(Boolean).join(" · ");
  };
  return {
    databases: all.slice(0, DATABASES_MAX).map((d) => ({ id: d.id, title: oneLine(named(d, locale), TITLE_MAX), from: oneLine(from(d), TITLE_MAX) })),
    more: Math.max(0, all.length - DATABASES_MAX),
  };
}

/** What can be chosen of one database, and for each view what is chosen beforehand. */
function choicesOf(db: Db, user: typeof users.$inferSelect, databaseId: string) {
  const locale = user.locale as Locale;
  const found = databaseFor(db, pageReader(db, user.id), databaseId);
  if (!found) throw notFound();
  const { page, role } = found;
  const properties = listProperties(db, page.id);
  const short = (p: { id: string; name: string }) => ({ id: p.id, name: oneLine(p.name, CELL_MAX) });
  const ticks = atLeast(role, "editor") ? properties.filter(canTick) : [];
  const views = listViews(db, page.id);
  return {
    id: page.id,
    title: oneLine(named(page, locale), TITLE_MAX),
    views: views.slice(0, CHOICES_MAX).map((view) => {
      const shown = orderedColumns(properties, view.config.columns).filter((c) => !c.col.hidden).map((c) => c.prop);
      const first = (from: DatabaseProperty[], type: string) => from.find((p) => p.type === type && ticks.includes(p));
      // A box that the view hides may mean anything ("Archived"); a status is what its name says.
      const tick = first(shown, "checkbox") ?? first(shown, "status") ?? first(properties, "status");
      const columns = shown.filter((p) => canShow(p) && p !== tick).slice(0, COLUMNS_MAX);
      return { ...short(view), title: titleOf(page, view, views, locale), columns: columns.map((p) => p.id), tick: tick?.id ?? null };
    }),
    columns: properties.filter(canShow).slice(0, CHOICES_MAX).map(short),
    ticks: ticks.slice(0, CHOICES_MAX).map(short),
  };
}

export const widgetChoices = (db: Db, user: typeof users.$inferSelect, { database, q }: z.infer<typeof choicesQuery>) => ({
  user: user.id,
  ...(database === undefined ? databasesFor(db, user, q ?? "") : choicesOf(db, user, database)),
});
