import { createHash, randomUUID } from "node:crypto";
import Database from "better-sqlite3";
import { and, asc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import {
  atLeast,
  VIEW_TYPES,
  type ViewType,
  COMPUTED_TYPES,
  FormulaError,
  computeCalc,
  evaluateFormula,
  formulaCalcInput,
  rollupCalcInput,
  activeGroup,
  filterGroupLeaves,
  isFilterGroup,
  matchesNode,
  type FilterGroup,
  type RollupFunction,
  formulaReferences as formulaReferencesOf,
  makeDate,
  parseFormula,
  toFormulaResult,
  type FValue,
  type FPage,
  type FormulaNode,
  type FormulaResult,
  valueSchema,
  defaultStatusOptions,
  hasOptions,
  isSingleOption,
  isTick,
  normalizeOptions,
  PEOPLE_TYPES,
  uniqueIdText,
  type CalcFunction,
  type RelatedRow,
  type RollupValue,
  type CellValue,
  type DateValue,
  type FileValue,
  type DatabaseData,
  type DatabaseProperty,
  type UniqueConstraint,
  type DatabaseRow,
  type RowTemplate,
  type DatabaseViewInfo,
  type PageRole,
  type PropertyConfig,
  type PropertyType,
  type SelectOption,
  type ViewOwner,
  type ViewFilter,
  type ViewContext,
  type ViewConfig,
  assertRelationIdentityFilters,
  RelationIdentityFilterError,
  hasRelationIdentityFilters,
  isRelationIdentityOperator,
  isActiveFilter,
  allViewFilters,
  mapFilterGroup,
} from "@whispmind/shared";
import { noteHands } from "./ai-made.js";
import { isOtherSide } from "./column-rules.js";
import type { Db, DbLike } from "./db/index.js";
import { attachments, databaseProperties, databaseUniqueConstraints, databaseViews, notionViewLinks, pages, users } from "./db/schema.js";
import { importedViewState } from "./notion/view-diagnostics.js";
import { HttpError } from "./http.js";
import { getPageRole, readableChildren } from "./permissions.js";
import { type ColumnCover, leftElsewhere, type PageMeta, rowOf } from "./pages.js";
import { COVER_IMAGE_TYPES, coverPropertyOf, currentLocale, cutFileName, t, writtenDates } from "@whispmind/shared";

export type PropertyRow = typeof databaseProperties.$inferSelect;

/** The values a database declares unique, in the order they were set. */
export function listUniqueConstraints(db: DbLike, databaseId: string): UniqueConstraint[] {
  return db
    .select()
    .from(databaseUniqueConstraints)
    .where(eq(databaseUniqueConstraints.databaseId, databaseId))
    .orderBy(asc(databaseUniqueConstraints.position), asc(databaseUniqueConstraints.createdAt))
    .all()
    .map((c) => ({ id: c.id, propertyIds: c.propertyIds, caseInsensitive: c.caseInsensitive, trim: c.trim }));
}

export function toProperty(p: PropertyRow): DatabaseProperty {
  return { id: p.id, name: p.name, type: p.type as PropertyType, config: p.config as PropertyConfig, position: p.position };
}

export function listProperties(db: DbLike, databaseId: string): DatabaseProperty[] {
  return db
    .select()
    .from(databaseProperties)
    .where(eq(databaseProperties.databaseId, databaseId))
    .all()
    .map(toProperty)
    .sort((a, b) => a.position - b.position);
}

const toViewInfo = (v: typeof databaseViews.$inferSelect): DatabaseViewInfo => ({
  id: v.id,
  name: v.name,
  type: (VIEW_TYPES as readonly string[]).includes(v.type) ? (v.type as ViewType) : "table",
  config: v.config,
  position: v.position,
});

/** Which views: those of the database itself (no owner), or those of a linked view. */
export const viewScope = (databaseId: string, owner?: ViewOwner | null) =>
  and(
    eq(databaseViews.databaseId, databaseId),
    owner ? and(eq(databaseViews.ownerPageId, owner.pageId), eq(databaseViews.ownerBlockId, owner.blockId)) : isNull(databaseViews.ownerBlockId),
  );

/** The views of a database, or with `owner` those of one of its linked views, in their order. */
export function listViews(db: DbLike, databaseId: string, owner?: ViewOwner | null): DatabaseViewInfo[] {
  return db
    .select({ view: databaseViews, link: notionViewLinks })
    .from(databaseViews)
    .leftJoin(notionViewLinks, eq(notionViewLinks.viewId, databaseViews.id))
    .where(viewScope(databaseId, owner))
    .all()
    .map(({ view, link }) => {
      const state = importedViewState(view, link);
      return { ...toViewInfo(view), ...(state ? { importState: state } : {}) };
    })
    .sort((a, b) => a.position - b.position);
}

/** Any view of a database, its own or a linked view's (the API and exports name views by id). */
export function findView(db: DbLike, databaseId: string, viewId: string): DatabaseViewInfo | undefined {
  const v = db
    .select()
    .from(databaseViews)
    .where(and(eq(databaseViews.id, viewId), eq(databaseViews.databaseId, databaseId)))
    .get();
  return v && toViewInfo(v);
}

/**
 * The views of a linked view, made on first sight from the database's first view (its filters and sorts included):
 * a linked view starts out showing what the database shows.
 */
export function ensureLinkedViews(db: Db, databaseId: string, owner: ViewOwner, canRead?: CanRead): DatabaseViewInfo[] {
  const own = listViews(db, databaseId, owner);
  if (own.length) return own;
  const first = listViews(db, databaseId)[0];
  if (first && hasRelationIdentityFilters(first.config)) {
    if (!canRead) throw new HttpError(400, "unavailable_relation_reference", "Relation filter reference unavailable.");
    validateIdentityConfig(db, listProperties(db, databaseId), first.config, canRead);
  }
  db.insert(databaseViews)
    .values({
      id: randomUUID(),
      databaseId,
      name: first?.name ?? t("view.defaultTable"),
      type: first?.type ?? "table",
      config: (first?.config ?? {}) as Record<string, unknown>,
      position: 0,
      ownerPageId: owner.pageId,
      ownerBlockId: owner.blockId,
    })
    .run();
  return listViews(db, databaseId, owner);
}

/** How long the views of a linked view stay after its block left its page (undo, the page's history). */
export const ORPHAN_VIEW_DAYS = 30;

/** Removes the views of linked views whose block left its page long ago. Returns how many. */
export function purgeOrphanViews(db: Db, now = Date.now()): number {
  return db.$client.prepare(`DELETE FROM database_views WHERE orphaned_at IS NOT NULL AND orphaned_at < ?`).run(now - ORPHAN_VIEW_DAYS * 86_400_000).changes;
}

/** Creates the page holding the database, its title column and a first table view. */
export function createDatabase(
  db: Db,
  input: { workspaceId: string; parentId: string | null; title: string; position: number; userId: string; fullWidth?: boolean },
) {
  return db.transaction((tx) => {
    const id = randomUUID();
    tx.insert(pages)
      .values({
        id,
        kind: "database",
        workspaceId: input.workspaceId,
        parentId: input.parentId,
        title: input.title,
        fullWidth: input.fullWidth,
        position: input.position,
        createdBy: input.userId,
      })
      .run();
    tx.insert(databaseProperties).values({ id: randomUUID(), databaseId: id, name: t("database.defaultTitle"), type: "title", position: 0 }).run();
    tx.insert(databaseProperties).values({ id: randomUUID(), databaseId: id, name: t("database.defaultTags"), type: "multi_select", config: { options: [] }, position: 1 }).run();
    tx.insert(databaseViews).values({ id: randomUUID(), databaseId: id, name: t("view.defaultTable"), type: "table", position: 0 }).run();
    return id;
  });
}

type RowPage = Pick<typeof pages.$inferSelect, "id" | "title" | "icon" | "props" | "cover" | "coverPosition" | "createdAt" | "updatedAt" | "createdBy" | "updatedBy" | "position">;

const rowPageColumns = { id: pages.id, title: pages.title, icon: pages.icon, props: pages.props, cover: pages.cover, coverPosition: pages.coverPosition, createdAt: pages.createdAt, updatedAt: pages.updatedAt, createdBy: pages.createdBy, updatedBy: pages.updatedBy, position: pages.position };
const liveRowOf = (databaseId: string) => and(rowOf(databaseId), eq(pages.kind, "row"), eq(pages.template, false), isNull(pages.deletedAt));

/** One row of a database (not a template, not in the trash), without reading the others. */
export function getRowPage(db: DbLike, databaseId: string, rowId: string): RowPage | undefined {
  return db.select(rowPageColumns).from(pages).where(and(eq(pages.id, rowId), liveRowOf(databaseId))).get();
}

/** Those `only` leaves, where not all are needed. */
export function listRowPages(db: DbLike, databaseId: string, only?: SQL): RowPage[] {
  return db
    .select(rowPageColumns)
    .from(pages)
    .where(and(liveRowOf(databaseId), only))
    .all()
    .sort((a, b) => a.position - b.position || a.createdAt.getTime() - b.createdAt.getTime());
}

/** The rows of a database that are in the trash (no templates), each with the time it was moved there. */
export function listTrashedRowPages(db: DbLike, databaseId: string): (RowPage & { deletedAt: Date })[] {
  return db
    .select({ ...rowPageColumns, deletedAt: pages.deletedAt })
    .from(pages)
    .where(and(rowOf(databaseId), eq(pages.kind, "row"), eq(pages.template, false), sql`${pages.deletedAt} IS NOT NULL`))
    .all()
    .flatMap((row) => (row.deletedAt ? [{ ...row, deletedAt: row.deletedAt }] : []));
}

// The shapes that every reader of rows relies on. A sync push stores cells as they come: a date or a list that is none reads as
// empty, and what doesn't belong in a list is left out of it.
export const isText = (v: unknown) => typeof v === "string";
export const isFile = (v: unknown) => !!v && typeof v === "object" && isText((v as FileValue).id) && isText((v as FileValue).name);
export const isDate = (v: unknown) => !!v && typeof v === "object" && isText((v as DateValue).start) && ((v as DateValue).end == null || isText((v as DateValue).end));
export const listOf = (cell: unknown, fits: (v: unknown) => boolean) => (Array.isArray(cell) ? ((cell.every(fits) ? cell : cell.filter(fits)) as string[] | FileValue[]) : null);

export function toRow(r: RowPage, properties: DatabaseProperty[]): DatabaseRow {
  const stored = (r.props ?? {}) as Record<string, CellValue>;
  const values: Record<string, CellValue> = {};
  for (const p of properties) {
    switch (p.type) {
      case "title":
        values[p.id] = r.title;
        break;
      case "created_time":
        values[p.id] = r.createdAt.toISOString();
        break;
      case "last_edited_time":
        values[p.id] = r.updatedAt.toISOString();
        break;
      case "created_by":
        values[p.id] = r.createdBy ? [r.createdBy] : [];
        break;
      case "last_edited_by": {
        // Rows nobody changed since they were created were last edited by their author.
        const by = r.updatedBy ?? r.createdBy;
        values[p.id] = by ? [by] : [];
        break;
      }
      case "person":
      case "multi_select":
      case "relation":
      case "file":
        values[p.id] = listOf(stored[p.id], p.type === "file" ? isFile : isText);
        break;
      case "date":
        values[p.id] = isDate(stored[p.id]) ? stored[p.id]! : null;
        break;
      default:
        values[p.id] = stored[p.id] ?? null;
    }
  }
  return { id: r.id, title: r.title, icon: r.icon, values, cover: r.cover, coverPosition: r.coverPosition, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString(), createdBy: r.createdBy };
}

/** Exact stored file membership, keyed by native property ID. Null marks a cell that cannot be safely reconciled. */
export type FilePropertyReadback = Record<string, { name: string; files: { id: string; name: string }[] | null }>;

/** Called only after native viewer authorization for the row. Never resolve a reference by filename. */
export function readFileProperties(db: DbLike, properties: DatabaseProperty[], row: DatabaseRow): FilePropertyReadback {
  const cells = properties.filter(p => p.type === "file").map(p => {
    const parsed = valueSchema("file").safeParse(row.values[p.id] ?? null);
    const files = parsed.success
      ? ((parsed.data as { id: string; name: string }[] | null) ?? []).map(f => ({ id: f.id, name: f.name }))
      : null;
    return { property: p, files };
  });
  const ids = [...new Set(cells.flatMap(c => c.files?.map(f => f.id) ?? []))];
  const owned = new Set<string>();
  // Bound SQL parameters independently of the number of references in a stored row.
  for (let offset = 0; offset < ids.length; offset += 500) {
    for (const a of db.select({ id: attachments.id }).from(attachments)
      .where(and(eq(attachments.pageId, row.id), inArray(attachments.id, ids.slice(offset, offset + 500)))).all()) owned.add(a.id);
  }
  return Object.fromEntries(cells.map(({ property, files }) => [property.id, {
    name: property.name,
    files: files?.every(f => owned.has(f.id)) ? files : null,
  }]));
}

/** Names of the users referenced in person and "created by" cells. */
export function collectPeople(
  db: DbLike,
  properties: DatabaseProperty[],
  rows: DatabaseRow[],
  rollupTargets: Record<string, DatabaseProperty | null> = {},
): Record<string, string> {
  const personIds = new Set<string>();
  const isPeople = (t: PropertyType | undefined) => !!t && PEOPLE_TYPES.includes(t);
  for (const p of properties) {
    if (isPeople(p.type)) {
      for (const r of rows) for (const id of (r.values[p.id] as string[] | null) ?? []) personIds.add(id);
    } else if (p.type === "rollup" && isPeople(rollupTargets[p.id]?.type)) {
      for (const r of rows) {
        const v = r.values[p.id] as RollupValue | null;
        if (v?.kind === "list") for (const ids of v.values as string[][]) for (const id of ids) personIds.add(id);
      }
    }
  }
  const people: Record<string, string> = {};
  if (personIds.size) {
    for (const u of db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, [...personIds])).all()) people[u.id] = u.name;
  }
  return people;
}

/** Whether the reader may see the rows of a database (used for relations and rollups). */
export type CanRead = ((databaseId: string) => boolean) & {
  /** The ones of these children of `parentId` the reader can see, checked together (see readableChildren). */
  children?: (parentId: string, ids: readonly string[]) => Set<string>;
};

/** `canRead`, with the rows of a database checked all at once rather than one page at a time. */
export function withReadableRows(canRead: CanRead, databaseId: string, rowIds: readonly string[]): CanRead {
  if (!canRead.children || !rowIds.length) return canRead;
  const readable = canRead.children(databaseId, rowIds);
  return Object.assign((id: string) => readable.has(id) || canRead(id), { children: canRead.children });
}

/** Bounded, request-scoped validation, independent of observed memberships.
 * No global target catalogue is constructed or returned to the caller.
 */
export function requireRelationIdentityTargets(
  db: DbLike,
  properties: DatabaseProperty[],
  filters: readonly ViewFilter[],
  canRead: CanRead,
): ViewContext["relationIdentityTargets"] {
  const identity = filters.filter(f => isRelationIdentityOperator(f.operator));
  if (!identity.length) return undefined;
  const targets: Record<string, string[]> = Object.create(null);
  for (const f of identity) {
    if (!isActiveFilter(f, { properties, rows: [] })) {
      throw new HttpError(400, "invalid_relation_filter", "Invalid relation identity filter.");
    }
  }
  for (const f of identity) {
    const property = properties.find(p => p.id === f.propertyId)!;
    const targetId = property.config.databaseId!;
    const rowId = f.value as string;
    if (targets[property.id]?.includes(rowId)) continue;
    const database = db.select({ id: pages.id }).from(pages)
      .where(and(eq(pages.id, targetId), eq(pages.kind, "database"), isNull(pages.deletedAt))).get();
    if (!database || !canRead(targetId) || !canRead(rowId) || !getRowPage(db, targetId, rowId)) {
      throw new HttpError(400, "unavailable_relation_reference", "Relation filter reference unavailable.");
    }
    (targets[property.id] ??= []).push(rowId);
  }
  return targets;
}

export const identityFilters = (config: ViewConfig) => allViewFilters(config).filter(f => isRelationIdentityOperator(f.operator));

/** Validate the identity part of a view write without changing legacy draft semantics. */
export function validateIdentityConfig(db: DbLike, properties: DatabaseProperty[], config: ViewConfig, canRead: CanRead) {
  if (hasRelationIdentityFilters(config)) requireRelationIdentityTargets(db, properties, identityFilters(config), canRead);
}

/** A read projection only: unavailable IDs are replaced with null, never removed from the filter.
 * A null identity rule is deliberately not evaluable or writable. Callers must explicitly replace/remove it.
 */
export function projectIdentityViews(db: DbLike, properties: DatabaseProperty[], views: DatabaseViewInfo[], canRead: CanRead,
  evaluation?: { rows: DatabaseRow[]; related: Record<string, RelatedRow> }) {
  const targets: Record<string, string[]> = Object.create(null);
  const related: Record<string, RelatedRow> = Object.create(null);
  const projected = views.map(view => {
    if (!hasRelationIdentityFilters(view.config)) return view;
    const projectFilter = (f: ViewFilter): ViewFilter => {
      if (!isRelationIdentityOperator(f.operator)) return f;
      try {
        const evidence = requireRelationIdentityTargets(db, properties, [f], canRead)!;
        if (evaluation) {
          if (evaluation.rows.some(row => !canRead(row.id)) || Object.keys(evaluation.related).some(id => !canRead(id))) {
            throw new HttpError(400, "unavailable_relation_reference", "Relation filter reference unavailable.");
          }
          assertRelationIdentityFilters({ properties, rows: evaluation.rows, people: {}, related: evaluation.related, rollupTargets: {}, relationIdentityTargets: evidence }, [f]);
          const databaseId = properties.find(p => p.id === f.propertyId)!.config.databaseId!;
          const members = new Set(evaluation.rows.flatMap(row => (row.values[f.propertyId] as string[] | null) ?? []));
          for (const member of members) {
            if (getRowPage(db, databaseId, member) && !canRead(member)) {
              throw new HttpError(400, "unavailable_relation_reference", "Relation filter reference unavailable.");
            }
          }
        }
        const id = f.value as string;
        const databaseId = properties.find(p => p.id === f.propertyId)!.config.databaseId!;
        const row = getRowPage(db, databaseId, id)!;
        related[id] = { title: row.title, icon: row.icon, databaseId };
        const ids = targets[f.propertyId] ??= [];
        if (!ids.includes(id)) ids.push(id);
        return f;
      } catch (error) {
        if (!(error instanceof HttpError) && !(error instanceof RelationIdentityFilterError)) throw error;
        return { propertyId: f.propertyId, operator: f.operator, value: null };
      }
    };
    const project = (filters?: ViewFilter[]) => filters?.map(projectFilter);
    return { ...view, config: { ...view.config,
      ...(view.config.filters ? { filters: project(view.config.filters) } : {}),
      ...(view.config.filterGroup ? { filterGroup: mapFilterGroup(view.config.filterGroup, projectFilter) } : {}),
      ...(view.config.simpleFilters ? { simpleFilters: project(view.config.simpleFilters) } : {}),
    } };
  });
  return { views: projected, relationIdentityTargets: targets, identityRelated: related };
}

export function loadDatabase(db: Db, page: PageMeta, role: PageRole, canRead: CanRead, linked?: DatabaseData["linked"], readOnlyViews?: DatabaseViewInfo[]): DatabaseData {
  const properties = listProperties(db, page.id);
  const rawRows = listRowPages(db, page.id).map((r) => toRow(r, properties));
  const views = readOnlyViews ?? (linked ? ensureLinkedViews(db, page.id, linked, canRead) : listViews(db, page.id));
  const protectedViews = views.some(v => hasRelationIdentityFilters(v.config));
  // Degraded source expressions may broaden only the set of authorized rows, never native access.
  const restrictedRows = protectedViews || views.some(v => v.importState !== undefined);
  // Every row is checked on these paths: together, not one page at a time.
  const read = restrictedRows ? withReadableRows(canRead, page.id, rawRows.map(r => r.id)) : canRead;
  const identity = protectedViews
    ? projectIdentityViews(db, properties, views, read, { rows: rawRows, related: {} }) : undefined;
  const rows = restrictedRows ? rawRows.filter(row => read(row.id)) : rawRows;
  applyColumnCovers(db, properties, rows);
  if (views.some((v) => v.type === "gallery")) addImagePreviews(db, rows);
  const { related, rollupTargets } = enrichRows(db, properties, rows, read, restrictedRows);
  const people = collectPeople(db, properties, rows, rollupTargets);
  const templates = listRowTemplates(db, page.id);
  const defaultTemplateId = templates.some((t) => t.id === page.defaultTemplateId) ? page.defaultTemplateId : null;
  const uniqueConstraints = listUniqueConstraints(db, page.id);
  return { id: page.id, title: page.title, icon: page.icon, role, locked: page.locked, properties,
    views: identity?.views ?? views, rows, people, related: identity ? { ...related, ...identity.identityRelated } : related,
    ...(identity ? { relationIdentityTargets: identity.relationIdentityTargets } : {}),
    rollupTargets, templates, defaultTemplateId, ...(uniqueConstraints.length ? { uniqueConstraints } : {}), ...(linked ? { linked } : {}) };
}

/** Formulas that read the clock give another result as time passes. */
const READS_CLOCK = /\b(now|today)\s*\(/i;

// Bound the new multi-hop calculation work independently of the expression language.
// These limits apply to one computed cell, not to the number of rows in a database.
const MAX_RELATION_HOPS = 8;
const MAX_CALC_DEPTH = 32;
const MAX_CALC_WORK = 100_000;
const MAX_VERSION_DATABASES = 128;

/**
 * A short tag that changes whenever what loadDatabase answers may change: the database, its columns, views, rows and
 * row templates, the databases its relations read, the names of people, the reader's access and language. Computed
 * with a few aggregate queries (no row is loaded), so that the app's refresh every few seconds costs almost nothing
 * when nothing changed, whatever the number of rows.
 */
export function databaseVersion(db: DbLike, page: Pick<PageMeta, "id">, role: PageRole, canRead: CanRead): string {
  const parts: unknown[] = [role, currentLocale()];
  const seen = new Set<string>([page.id]);
  const pending = [{ id: page.id, depth: 0 }];
  let clock = false;
  let nested = false;
  let overflow = false;
  // Breadth first, so a database reached through a shorter path is not hidden by a longer one.
  for (const { id: databaseId, depth } of pending) {
    parts.push(
      databaseId,
      db.get(sql`select sync_clock, updated_at, default_template_id, deleted_at, locked, workspace_id from pages where id = ${databaseId}`),
      // Rows (with row templates and rows in the trash): any change of a row moves its sync clock (SQLite trigger).
      db.get(sql`select count(*), total(sync_clock), max(sync_clock), max(updated_at) from pages where parent_id = ${databaseId}`),
      db.get(sql`select count(*), total(sync_clock), max(sync_clock) from database_views where database_id = ${databaseId}`),
      db.all(sql`select id, property_ids, case_insensitive, trim from database_unique_constraints where database_id = ${databaseId} order by position`),
    );
    const props = listProperties(db, databaseId);
    parts.push(props);
    if (depth === 0) nested = props.some(p => p.type === "formula" || p.type === "rollup");
    for (const p of props) {
      if (p.type === "formula" && READS_CLOCK.test(p.config.expression ?? "")) clock = true;
      // A rollup filter may compare with today: refresh like a formula reading the clock.
      if (p.type === "rollup" && p.config.rollupFilter) clock = true;
      if (p.type !== "relation" || !p.config.databaseId || depth >= (nested ? MAX_RELATION_HOPS : 1)) continue;
      const id = p.config.databaseId;
      if (seen.has(id)) continue;
      if (seen.size >= MAX_VERSION_DATABASES) {
        overflow = true;
        continue;
      }
      seen.add(id);
      const readable = canRead(id);
      parts.push(id, readable);
      if (readable) pending.push({ id, depth: depth + 1 });
    }
  }
  // An incomplete dependency fingerprint must never authorize a stale 304.
  if (overflow) parts.push(randomUUID());
  parts.push(db.get(sql`select count(*), group_concat(id || ':' || name) from users`));
  // Formulas reading now() or today(): a new answer every minute.
  if (clock) parts.push(Math.floor(Date.now() / 60_000));
  return `W/"${createHash("sha1").update(JSON.stringify(parts)).digest("base64url").slice(0, 22)}"`;
}

/** Row templates of a database, in the order they were made. */
export function listRowTemplates(db: DbLike, databaseId: string): RowTemplate[] {
  return db
    .select({ id: pages.id, title: pages.title, icon: pages.icon })
    .from(pages)
    .where(and(rowOf(databaseId), eq(pages.kind, "row"), eq(pages.template, true), isNull(pages.deletedAt)))
    .orderBy(pages.createdAt)
    .all();
}

/**
 * The covers that rows get from the file column that gives them (PropertyConfig.cover), by row: the first image in the cell. Only files
 * attached to the row itself count: a pushed cell may name any file of the server.
 */
function columnCovers(db: DbLike, properties: DatabaseProperty[], rows: readonly { id: string; values: Record<string, unknown> }[]): Map<string, string> {
  const covers = new Map<string, string>();
  const column = coverPropertyOf(properties);
  if (!column) return covers;
  const files = rows.map((r) => ({ rowId: r.id, ids: ((listOf(r.values[column.id], isFile) as FileValue[] | null) ?? []).map((f) => f.id) })).filter((r) => r.ids.length);
  const ids = [...new Set(files.flatMap((r) => r.ids))];
  const imageOf = new Map<string, string>();
  // Bound SQL parameters independently of the number of references in the rows.
  for (let offset = 0; offset < ids.length; offset += 500) {
    const images = db
      .select({ id: attachments.id, pageId: attachments.pageId })
      .from(attachments)
      .where(and(inArray(attachments.id, ids.slice(offset, offset + 500)), inArray(attachments.mimeType, [...COVER_IMAGE_TYPES])))
      .all();
    for (const image of images) imageOf.set(image.id, image.pageId);
  }
  for (const { rowId, ids } of files) {
    const first = ids.find((id) => imageOf.get(id) === rowId);
    if (first) covers.set(rowId, `/api/attachments/${first}`);
  }
  return covers;
}

/** Gives rows, as they are shown, the covers of that column. A row without an image there keeps the cover set by hand. */
export function applyColumnCovers(db: DbLike, properties: DatabaseProperty[], rows: DatabaseRow[]) {
  const covers = columnCovers(db, properties, rows);
  for (const r of rows) r.cover = covers.get(r.id) ?? r.cover;
}

/** The same for one page; null when its cover is its own: it is no row, or there is no image in the cell. */
export function rowPageCover(db: DbLike, page: Pick<PageMeta, "id" | "kind" | "parentId">): ColumnCover | null {
  if (page.kind !== "row" || !page.parentId) return null;
  const column = coverPropertyOf(listProperties(db, page.parentId));
  // Of a row left in a database of another space, nothing of that one is said.
  if (!column || leftElsewhere(db, page.id)) return null;
  const values = db.select({ props: pages.props }).from(pages).where(eq(pages.id, page.id)).get()?.props ?? {};
  const cover = columnCovers(db, [column], [{ id: page.id, values }]).get(page.id);
  return cover ? { cover, property: { id: column.id, name: column.name } } : null;
}

/** One column at most gives the rows their covers: the others stop when `propertyId` does. */
export function onlyCoverColumn(db: DbLike, databaseId: string, propertyId: string) {
  for (const p of listProperties(db, databaseId)) {
    if (p.id === propertyId || !p.config.cover) continue;
    const { cover: _cover, ...config } = p.config;
    db.update(databaseProperties).set({ config }).where(eq(databaseProperties.id, p.id)).run();
  }
}

/** Rows without a cover show the first image of their content on gallery cards. */
function addImagePreviews(db: DbLike, rows: DatabaseRow[]) {
  const missing = rows.filter((r) => !r.cover);
  if (!missing.length) return;
  const found = db
    .select({
      id: pages.id,
      src: sql<string | null>`(select j.value from json_tree(${pages.contentJson}) j where j.key = 'src' and j.type = 'text' and j.path like '%.attrs' limit 1)`,
    })
    .from(pages)
    .where(inArray(pages.id, missing.map((r) => r.id)))
    .all();
  const byId = new Map(found.map((f) => [f.id, f.src]));
  for (const r of missing) r.cover = byId.get(r.id) ?? null;
}

interface RelatedRowData {
  row: DatabaseRow;
  properties: DatabaseProperty[];
}

interface FormulaContext {
  relatedPage: (property: DatabaseProperty, id: string) => FPage;
  rollupTarget: (property: DatabaseProperty) => DatabaseProperty | null;
  userName: (id: string) => string;
}

interface CalculationState {
  remaining: number;
  visiting: Set<string>;
  done: Map<string, CellValue>;
}

/** The date (or date and time) of a date cell, a creation time or a computed date, as an ISO string that sorts. */
function dayValue(v: CellValue): string | null {
  if (typeof v === "string") return v;
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  if ("start" in v) return (v as { start: string }).start;
  if ("kind" in v && v.kind === "date" && typeof v.value === "string") return v.value;
  return null;
}

const numericRollups = new Set<CalcFunction>(["sum", "average", "median", "min", "max", "range"]);
const calculationLimit = () => new FormulaError(t("formula.error.tooLong", { fn: "calculation" }));

/**
 * Fill native computed cells on demand. Only the direct relation projection is returned; deeper
 * rows stay in this request-local resolver and are reached through the same native read predicate.
 */
export function enrichRows(db: DbLike, properties: DatabaseProperty[], rows: DatabaseRow[], canRead: CanRead, strictRead = false) {
  const related: Record<string, RelatedRow> = {};
  const rollupTargets: Record<string, DatabaseProperty | null> = {};
  interface Target {
    id: string;
    properties: DatabaseProperty[];
    rows: Map<string, DatabaseRow | null>;
    complete: boolean;
  }
  const targetCache = new Map<string, Target | null>();
  const target = (databaseId: string, eager = false) => {
    if (!targetCache.has(databaseId)) {
      const isDatabase = db.select({ id: pages.id }).from(pages).where(and(eq(pages.id, databaseId), eq(pages.kind, "database"), isNull(pages.deletedAt))).get();
      targetCache.set(databaseId, isDatabase && canRead(databaseId)
        ? { id: databaseId, properties: listProperties(db, databaseId), rows: new Map(), complete: false }
        : null);
    }
    const t = targetCache.get(databaseId)!;
    // Keep the existing batched direct-relation read. For deeper dependencies only
    // fetch referenced live rows; never load the contents of an unrelated database.
    if (t && eager && !t.complete) {
      const live = listRowPages(db, databaseId);
      const read = strictRead ? withReadableRows(canRead, databaseId, live.map(r => r.id)) : canRead;
      for (const r of live) {
        if (!strictRead || read(r.id)) t.rows.set(r.id, toRow(r, t.properties));
      }
      t.complete = true;
    }
    return t;
  };
  const targetRow = (t: Target, id: string): DatabaseRow | null => {
    if (!t.complete && !t.rows.has(id)) {
      const r = getRowPage(db, t.id, id);
      t.rows.set(id, r && (!strictRead || canRead(id)) ? toRow(r, t.properties) : null);
    }
    return t.rows.get(id) ?? null;
  };
  const relationTarget = (p: DatabaseProperty, eager = false) => p.config.databaseId ? target(p.config.databaseId, eager) : null;
  const liveIds = (data: RelatedRowData, p: DatabaseProperty, state?: CalculationState) => {
    const value = data.row.values[p.id];
    const ids = Array.isArray(value) ? value as string[] : [];
    if (state) spend(state, ids.length);
    const t = relationTarget(p);
    // Projection retains historical redaction. Evaluation must not treat a configured
    // but unavailable target as empty, even when the visible membership is empty.
    // The failure is independent of stored membership and exposes no target details.
    if (state && p.config.databaseId && !t) throw columnError(p);
    return t ? ids.filter(id => targetRow(t, id) !== null) : [];
  };
  const rollupRelation = (data: RelatedRowData, p: DatabaseProperty) =>
    data.properties.find(x => x.id === p.config.relationPropertyId && x.type === "relation");
  const targetIn = (properties: DatabaseProperty[], p: DatabaseProperty) => {
    const relation = properties.find(x => x.id === p.config.relationPropertyId && x.type === "relation");
    const t = relation ? relationTarget(relation) : null;
    return t?.properties.find(x => x.id === p.config.targetPropertyId && x.type !== "relation") ?? null;
  };
  const rollupTarget = (data: RelatedRowData, p: DatabaseProperty) => targetIn(data.properties, p);
  /** The property a rollup's values come from in the end: through rollups of rollups, the first one that is not a rollup. */
  const leafTarget = (properties: DatabaseProperty[], p: DatabaseProperty): DatabaseProperty | null => {
    let props = properties;
    let current: DatabaseProperty | null = p;
    for (let hops = 0; current?.type === "rollup" && hops <= MAX_RELATION_HOPS; hops++) {
      const target: DatabaseProperty | null = targetIn(props, current);
      if (!target) return null;
      if (target.type !== "rollup") return target;
      const relation = props.find(x => x.id === current!.config.relationPropertyId && x.type === "relation");
      props = (relation ? relationTarget(relation)?.properties : null) ?? [];
      current = target;
    }
    return null;
  };
  /** The related rows a filtered rollup keeps: its condition read like a view filter on the related database. */
  const filterRows = (p: DatabaseProperty, t: Target, ids: string[], hops: number, state: CalculationState): string[] => {
    const condition = p.config.rollupFilter;
    if (!condition || !ids.length) return ids;
    const group: FilterGroup = isFilterGroup(condition) ? condition : { mode: "and", children: [condition] };
    const byId = new Map(t.properties.map(x => [x.id, x]));
    const read = [...new Set(filterGroupLeaves(group).map(f => f.propertyId))].map(id => byId.get(id)).filter((x): x is DatabaseProperty => !!x);
    const computed = read.filter(x => x.type === "formula" || x.type === "rollup" || x.type === "relation");
    const related: Record<string, RelatedRow> = {};
    const rollupTargets: Record<string, DatabaseProperty | null> = {};
    const rows = ids.map(id => {
      const row = targetRow(t, id)!;
      if (!computed.length) return row;
      const values = { ...row.values };
      for (const x of computed) values[x.id] = readCell({ row, properties: t.properties }, x, hops, state);
      return { ...row, values };
    });
    for (const x of read) {
      if (x.type === "rollup") rollupTargets[x.id] = leafTarget(t.properties, x);
      if (x.type !== "relation") continue;
      const next = relationTarget(x);
      for (const row of rows) for (const id of (row.values[x.id] as string[] | null) ?? []) {
        const r = next ? targetRow(next, id) : null;
        if (r) related[id] = { title: r.title, icon: r.icon, databaseId: x.config.databaseId! };
      }
    }
    const ctx = { properties: t.properties, rows, people: {}, related, rollupTargets };
    const tree = activeGroup(group, ctx);
    if (!tree) return ids;
    const now = new Date();
    return rows.filter(r => matchesNode(r, tree, ctx, now)).map(r => r.id);
  };
  let names: Map<string, string> | null = null;
  const userName = (id: string) => {
    names ??= new Map(db.select({ id: users.id, name: users.name }).from(users).all().map(u => [u.id, u.name]));
    return names.get(id) ?? "";
  };
  const spend = (state: CalculationState, amount = 1) => {
    state.remaining -= amount;
    if (state.remaining < 0) throw calculationLimit();
  };
  const columnError = (p: DatabaseProperty) => new FormulaError(t("formula.error.columnInError", { name: p.name }));
  const follow = (hops: number) => {
    if (hops >= MAX_RELATION_HOPS) throw calculationLimit();
    return hops + 1;
  };

  const context = (data: RelatedRowData, hops: number, state: CalculationState): FormulaContext => ({
    userName,
    rollupTarget: p => rollupTarget(data, p),
    relatedPage: (p, id) => {
      const next = follow(hops);
      spend(state);
      const t = relationTarget(p);
      const row = t ? targetRow(t, id) : null;
      if (!t || !row) throw columnError(p);
      const child: RelatedRowData = { row, properties: t.properties };
      return {
        page: id,
        title: row.title,
        prop: (name) => readProperty(child, name, next, state),
      };
    },
  });
  const propertyNames = new Map<DatabaseProperty[], Map<string, DatabaseProperty>>();
  const readProperty = (data: RelatedRowData, name: string, hops: number, state: CalculationState): FValue => {
    let byName = propertyNames.get(data.properties);
    if (!byName) {
      byName = new Map(data.properties.map(p => [p.name, p]));
      propertyNames.set(data.properties, byName);
    }
    const p = byName.get(name);
    if (!p) throw new FormulaError(t("formula.error.unknownColumn", { name }));
    const value = readCell(data, p, hops, state);
    return p.type === "title" ? data.row.title || null : toFormulaValue(p, value, context(data, hops, state));
  };
  const readCell = (data: RelatedRowData, p: DatabaseProperty, hops: number, state: CalculationState): CellValue => {
    spend(state);
    if (p.type === "title") return data.row.title;
    if (p.type === "relation") {
      follow(hops);
      const ids = liveIds(data, p, state);
      return ids.length ? ids : null;
    }
    if (p.type !== "formula" && p.type !== "rollup") return data.row.values[p.id] ?? null;

    // Identity is independent of the path used to reach a cell. Memoization is local to
    // this evaluation and includes the hop count, so a cached value cannot evade the bound.
    const key = `${data.row.id}:${p.id}`;
    const cacheKey = `${key}:${hops}`;
    if (state.visiting.has(key)) throw new FormulaError(t("formula.error.circular"));
    if (state.done.has(cacheKey)) return state.done.get(cacheKey)!;
    if (state.visiting.size >= MAX_CALC_DEPTH) throw calculationLimit();
    state.visiting.add(key);
    try {
      let result: CellValue = null;
      if (p.type === "formula") {
        if (p.config.expression?.trim()) {
          const formula = toFormulaResult(evaluateFormula(parseCached(p.config.expression), name => readProperty(data, name, hops, state), { rowId: data.row.id }));
          if (formula?.kind === "error") throw new FormulaError(formula.value);
          result = formula;
        }
      } else {
        const fn = p.config.rollupFunction as RollupFunction | undefined;
        // An unconfigured rollup remains empty; an unavailable configured dependency is a failure.
        if (p.config.relationPropertyId && p.config.targetPropertyId && fn) {
          const next = follow(hops);
          const relation = rollupRelation(data, p);
          const t = relation ? relationTarget(relation) : null;
          const targetProp = rollupTarget(data, p);
          if (!relation || !t || !targetProp) throw columnError(p);
          // Rollups of rollups compute; their original values are not listed.
          if (targetProp.type === "rollup" && (fn === "show_original" || fn === "unique_values" || fn === "latest_value" || fn === "earliest_value")) throw columnError(p);
          let ids = liveIds(data, relation, state);
          if (p.config.rollupFilter) ids = filterRows(p, t, ids, next, state);
          if (fn === "latest_value" || fn === "earliest_value") {
            // The related row with the latest (earliest) date, the first one in relation order on a tie.
            const dateProp = t.properties.find(x => x.id === p.config.rollupDateProperty && ["date", "created_time", "last_edited_time", "formula", "rollup"].includes(x.type));
            if (!dateProp) throw columnError(p);
            let best: { id: string; at: string } | null = null;
            for (const id of ids) {
              const at = dayValue(readCell({ row: targetRow(t, id)!, properties: t.properties }, dateProp, next, state));
              if (at !== null && (!best || (fn === "latest_value" ? at > best.at : at < best.at))) best = { id, at };
            }
            const value = best ? readCell({ row: targetRow(t, best.id)!, properties: t.properties }, targetProp, next, state) : null;
            result = value === null || (Array.isArray(value) && !value.length) ? null : { kind: "list", values: [value] };
            state.done.set(cacheKey, result);
            return result;
          }
          const values = ids.map(id => readCell({ row: targetRow(t, id)!, properties: t.properties }, targetProp, next, state));
          if (fn === "show_original" || fn === "unique_values") {
            let shown = values.filter(v => v !== null && !(Array.isArray(v) && v.length === 0));
            if (fn === "unique_values") {
              const seen = new Set<string>();
              shown = shown.filter(v => {
                const key = JSON.stringify(v);
                return seen.has(key) ? false : (seen.add(key), true);
              });
            }
            result = shown.length ? { kind: "list", values: shown } : null;
          } else if (targetProp.type === "rollup") {
            const input = rollupCalcInput(values, leafTarget(t.properties, targetProp));
            if (numericRollups.has(fn) && input.values.some(v => v !== null && (typeof v !== "number" || !Number.isFinite(v)))) throw columnError(p);
            result = computeCalc(fn, input.values, input.type);
          } else if (targetProp.type === "formula") {
            const input = formulaCalcInput(values);
            if (numericRollups.has(fn) && input.values.some(v => v !== null && (typeof v !== "number" || !Number.isFinite(v)))) throw columnError(p);
            result = computeCalc(fn, input.values, input.type);
          } else result = computeCalc(fn, values, targetProp.type);
          const rollup = result as RollupValue | null;
          if (rollup && rollup.kind !== "list" && rollup.kind !== "date" && !Number.isFinite(rollup.value)) throw columnError(p);
        }
      }
      state.done.set(cacheKey, result);
      return result;
    } finally {
      state.visiting.delete(key);
    }
  };

  // Keep the public relation and rollup-target projections exactly one level deep.
  for (const prop of properties) {
    if (prop.type === "relation") {
      const t = relationTarget(prop, true);
      for (const row of rows) {
        const ids = liveIds({ row, properties }, prop);
        row.values[prop.id] = ids.length ? ids : null;
        for (const id of ids) {
          const r = targetRow(t!, id)!;
          related[id] = { title: r.title, icon: r.icon, databaseId: prop.config.databaseId! };
        }
      }
    } else if (prop.type === "rollup") {
      // Only properties and configuration are needed for the target metadata.
      const relation = properties.find(p => p.id === prop.config.relationPropertyId && p.type === "relation");
      const t = relation ? relationTarget(relation) : null;
      const direct = t?.properties.find(p => p.id === prop.config.targetPropertyId && p.type !== "relation") ?? null;
      rollupTargets[prop.id] = direct?.type === "rollup" ? leafTarget(t!.properties, direct) : direct;
    }
  }
  for (const row of rows) {
    const data = { row, properties };
    for (const p of properties) {
      if (p.type !== "rollup" && p.type !== "formula") continue;
      try {
        row.values[p.id] = readCell(data, p, 0, { remaining: MAX_CALC_WORK, visiting: new Set(), done: new Map() });
      } catch (e) {
        // A reading that is refused and a database that fails are no error of the cell.
        if (e instanceof HttpError || e instanceof Database.SqliteError) throw e;
        // What the engine or a plugin's function throws is one (a date out of range): it must neither keep the rest from being
        // read, nor fail the steps of an automation, which would tell others of a value that only its owner can open.
        const message = e instanceof FormulaError ? e.message : t("formula.error.failed");
        // The native rollup shape is nullable, not an error union. Dependent formulas
        // still see the failure (readCell throws) rather than interpreting null as zero.
        row.values[p.id] = p.type === "formula" ? { kind: "error", value: message } : null;
      }
    }
  }
  return { related, rollupTargets };
}

/** Value of a cell as formulas see it: numbers, texts, booleans, dates, lists. */
function toFormulaValue(prop: DatabaseProperty, value: CellValue, ctx: FormulaContext): FValue {
  if (value === null || value === undefined) return prop.type === "checkbox" ? false : null;
  switch (prop.type) {
    case "number":
    case "currency":
    case "percent":
      return value as number;
    case "checkbox":
      return value === true;
    case "date": {
      const d = value as { start: string; end?: string | null };
      return makeDate(d.start, d.end);
    }
    case "created_time":
    case "last_edited_time":
      return makeDate(value as string);
    case "select":
    case "status":
      return prop.config.options?.find((o) => o.id === value)?.name ?? null;
    case "multi_select":
      return (value as string[]).map((id) => prop.config.options?.find((o) => o.id === id)?.name ?? "").filter(Boolean);
    case "person":
    case "created_by":
    case "last_edited_by":
      return (value as string[]).map(ctx.userName);
    case "unique_id":
      return prop.config.prefix ? uniqueIdText(prop, value) : (value as number);
    case "file":
      return (value as { name: string }[]).map((f) => f.name);
    case "relation":
      return (value as string[]).map((id) => ctx.relatedPage(prop, id));
    case "rollup": {
      const r = value as RollupValue;
      if (r.kind === "list") {
        const target = ctx.rollupTarget(prop);
        return target ? r.values.map((v) => toFormulaValue(target, v, ctx)) : [];
      }
      return r.kind === "date" ? makeDate(r.value) : r.value;
    }
    case "formula": {
      const f = value as FormulaResult;
      if (f.kind === "error") throw new FormulaError(t("formula.error.columnInError", { name: prop.name }));
      if (f.kind === "date") return makeDate(f.value);
      return f.value;
    }
    default:
      return String(value);
  }
}

const parsedFormulas = new Map<string, FormulaNode | FormulaError>();
function parseCached(expression: string): FormulaNode {
  let parsed = parsedFormulas.get(expression);
  if (!parsed) {
    try {
      parsed = parseFormula(expression);
    } catch (e) {
      parsed = e instanceof FormulaError ? e : new FormulaError(String(e));
    }
    if (parsedFormulas.size > 1000) parsedFormulas.clear();
    parsedFormulas.set(expression, parsed);
  }
  if (parsed instanceof FormulaError) throw parsed;
  return parsed;
}

/** Checks a formula when it is saved: syntax, known columns, no loop through other formulas. */
export function checkFormula(properties: DatabaseProperty[], propId: string | null, expression: string) {
  let node: FormulaNode;
  try {
    node = parseFormula(expression);
  } catch (e) {
    if (e instanceof FormulaError) throw new HttpError(400, "bad_formula", e.message);
    throw e;
  }
  const byName = new Map(properties.map((p) => [p.name, p]));
  const seen = new Set<string>();
  const visit = (n: FormulaNode, path: string[]) => {
    for (const name of formulaReferencesOf(n)) {
      const p = byName.get(name);
      if (!p) throw new HttpError(400, "bad_formula", t("formula.error.unknownColumn", { name }));
      if (p.type !== "formula") continue;
      if (p.id === propId || path.includes(p.id)) {
        throw new HttpError(400, "bad_formula", t("formula.error.selfReference"));
      }
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      try {
        visit(parseFormula(p.config.expression ?? ""), [...path, p.id]);
      } catch (e) {
        if (!(e instanceof FormulaError)) throw e;
      }
    }
  };
  visit(node, propId ? [propId] : []);
}

/**
 * A file cell may also be given as plain attachment IDs (or a mix): each ID takes the name the attachment was uploaded with.
 * IDs not attached to the row are left as they are, so that validation refuses them.
 */
export function fileEntries(db: DbLike, rowId: string | null, raw: unknown): unknown {
  // Oversized lists are left to the schema, which refuses them before any lookup.
  if (!Array.isArray(raw) || raw.length > 50 || !raw.some(item => typeof item === "string")) return raw;
  const ids = raw.filter((item): item is string => typeof item === "string");
  const names = new Map(
    rowId
      ? db.select({ id: attachments.id, filename: attachments.filename }).from(attachments)
        .where(and(eq(attachments.pageId, rowId), inArray(attachments.id, ids))).all().map(a => [a.id, a.filename])
      : [],
  );
  return raw.map(item => (typeof item === "string" ? { id: item, name: cutFileName(names.get(item) ?? "") } : item));
}

/** How many names a refusal lists, of columns and of choices. */
const NAMES_LISTED = 30;

/** A column that isn't there, with those that are: the caller reads the database, and can so put its request right. */
export const unknownColumn = (properties: readonly DatabaseProperty[], name: string) =>
  new HttpError(400, "unknown_property", t("error.unknownColumnName", { name: name.slice(0, 100) }), {
    columns: properties.slice(0, 3 * NAMES_LISTED).map((p) => p.name),
    total: properties.length,
  });

/** A choice that isn't one of the column's, with those it has. */
export const unknownOption = ({ name, config: { options = [] } }: DatabaseProperty) =>
  new HttpError(400, "unknown_option", t("error.unknownOption", { name }), { column: name, options: options.slice(0, NAMES_LISTED).map((o) => o.name), total: options.length });

/**
 * Checks values sent for a row and returns those to store. Throws 400 on anything invalid:
 * unknown or computed column, wrong type, unknown option, unknown person, file of another page.
 */
export function validateValues(db: DbLike, properties: DatabaseProperty[], rowId: string | null, input: Record<string, unknown>) {
  const byId = new Map(properties.map((p) => [p.id, p]));
  const out: Record<string, CellValue> = {};
  let title: string | undefined;
  for (const [propId, raw] of Object.entries(input)) {
    const prop = byId.get(propId);
    if (!prop) throw unknownColumn(properties.filter((p) => !COMPUTED_TYPES.includes(p.type)), propId);
    if (COMPUTED_TYPES.includes(prop.type)) throw new HttpError(400, "computed_property", t("error.computedProperty", { name: prop.name }));
    const parsed = valueSchema(prop.type).safeParse(prop.type === "file" ? fileEntries(db, rowId, raw) : raw);
    if (!parsed.success) throw new HttpError(400, "invalid_value", t("error.invalidValue", { name: prop.name }), { column: prop.name, type: prop.type });
    let value = parsed.data;
    if (typeof value === "string" && value === "" && prop.type !== "title") value = null;
    if (Array.isArray(value) && value.length === 0) value = null;

    if (prop.type === "title") {
      title = (value as string | null) ?? "";
      continue;
    }
    if (isSingleOption(prop.type) && value !== null && !(prop.config.options ?? []).some((o) => o.id === value)) {
      throw unknownOption(prop);
    }
    if (prop.type === "multi_select" && value !== null) {
      const ids = new Set((prop.config.options ?? []).map((o) => o.id));
      if ((value as string[]).some((v) => !ids.has(v))) throw unknownOption(prop);
      value = [...new Set(value as string[])];
    }
    if (prop.type === "person" && value !== null) {
      const ids = [...new Set(value as string[])];
      const found = db.select({ id: users.id }).from(users).where(inArray(users.id, ids)).all();
      if (found.length !== ids.length) throw new HttpError(400, "unknown_user", t("error.unknownPerson", { name: prop.name }));
      value = ids;
    }
    if (prop.type === "relation" && value !== null) {
      const ids = [...new Set(value as string[])];
      const found = prop.config.databaseId
        ? db
            .select({ id: pages.id })
            .from(pages)
            .where(and(inArray(pages.id, ids), rowOf(prop.config.databaseId), eq(pages.kind, "row"), eq(pages.template, false), isNull(pages.deletedAt)))
            .all()
        : [];
      if (found.length !== ids.length) throw new HttpError(400, "unknown_row", t("error.unknownRow", { name: prop.name }));
      value = ids;
    }
    if (prop.type === "file" && value !== null) {
      const files = value as { id: string; name: string }[];
      const owned = rowId
        ? db
            .select({ id: attachments.id })
            .from(attachments)
            .where(and(eq(attachments.pageId, rowId), inArray(attachments.id, files.map((f) => f.id))))
            .all()
        : [];
      if (owned.length !== new Set(files.map((f) => f.id)).size) throw new HttpError(400, "unknown_file", t("error.unknownFile"));
    }
    out[propId] = value;
  }
  return { values: out, title };
}

// --- Changing a column's type -------------------------------------------------------------

export function parseNumber(s: string): number | null {
  const cleaned = s.replace(/[\s €$£%]/g, "").replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  return Number(cleaned);
}

/** Text shown for a value; used as the pivot when converting between types. */
export function valueToText(value: CellValue, prop: DatabaseProperty): string {
  if (value === null || value === undefined) return "";
  const opts = new Map((prop.config.options ?? []).map((o) => [o.id, o.name]));
  switch (prop.type) {
    case "select":
    case "status":
      return opts.get(value as string) ?? "";
    case "multi_select":
      return (value as string[]).map((v) => opts.get(v) ?? "").filter(Boolean).join(", ");
    case "date": {
      const d = value as { start: string; end?: string | null };
      return d.end ? `${d.start} → ${d.end}` : d.start;
    }
    case "checkbox":
      return value ? t("common.yes") : "";
    case "unique_id":
      return uniqueIdText(prop, value);
    case "last_edited_by":
      return "";
    case "file":
      return (value as { name: string }[]).map((f) => f.name).join(", ");
    case "person":
      return "";
    default:
      return String(value);
  }
}

/**
 * Converts every row's value when a column changes type, the way a spreadsheet would:
 * through the displayed text. Text becoming a select creates one option per distinct value.
 */
export function convertColumn(rowValues: CellValue[], from: DatabaseProperty, toType: PropertyType, toConfig: PropertyConfig) {
  const texts = rowValues.map((v) => valueToText(v, from));
  const config: PropertyConfig = { ...toConfig };
  if (hasOptions(toType)) {
    // Between option columns, the options carry over (ids, colors, statuses' categories).
    // Otherwise a status column starts with its usual options, which values then match by name.
    const options: SelectOption[] = hasOptions(from.type)
      ? [...(from.config.options ?? [])]
      : [...(config.options ?? (toType === "status" ? defaultStatusOptions() : []))];
    const byName = new Map(options.map((o) => [o.name.toLowerCase(), o]));
    const colors = ["gray", "brown", "orange", "yellow", "green", "blue", "purple", "pink", "red"] as const;
    const ensure = (name: string) => {
      const key = name.toLowerCase();
      let o = byName.get(key);
      if (!o) {
        o = { id: randomUUID().slice(0, 8), name: name.slice(0, 100), color: colors[options.length % colors.length] };
        options.push(o);
        byName.set(key, o);
      }
      return o.id;
    };
    const values = texts.map((t) => {
      const parts = (toType === "multi_select" ? t.split(",") : [t]).map((p) => p.trim()).filter(Boolean);
      if (!parts.length) return null;
      return toType === "multi_select" ? [...new Set(parts.map(ensure))] : ensure(parts[0]);
    });
    config.options = normalizeOptions(toType, options);
    return { values: values as CellValue[], config };
  }
  // What one of them means shows in all: "03/04/2026" among others.
  const dates = toType === "date" ? writtenDates(texts) : null;
  // Otherwise the next change of a cell would take its time away.
  if (dates?.withTime) config.includeTime ??= true;
  const values = texts.map((t, i): CellValue => {
    if (!t) return null;
    switch (toType) {
      case "text":
      case "url":
      case "email":
      case "phone":
        return t;
      case "number":
      case "currency":
      case "percent":
        return typeof rowValues[i] === "number" ? (rowValues[i] as number) : parseNumber(t);
      case "checkbox":
        return isTick(t) || rowValues[i] === true;
      case "date":
        return dates!.values[i]!;
      default:
        return null;
    }
  });
  return { values, config };
}

/**
 * Numbers the rows of a database's ID columns that have no number yet, after the highest one given so far
 * (rows in the trash count, so a number is never given twice), in the rows' order. Returns how many were numbered.
 * A row that an earlier version left in it from another space gets none, but counts too: the number it holds isn't given
 * to a second one.
 */
export function assignUniqueIds(db: DbLike, databaseId: string): number {
  const props = listProperties(db, databaseId).filter((p) => p.type === "unique_id");
  if (!props.length) return 0;
  const rows = db
    .select({ id: pages.id, props: pages.props, position: pages.position, createdAt: pages.createdAt, deletedAt: pages.deletedAt, own: sql<number>`${rowOf(databaseId)}` })
    .from(pages)
    .where(and(eq(pages.parentId, databaseId), eq(pages.kind, "row"), eq(pages.template, false)))
    .all()
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.position - b.position);
  const changed = new Map<string, Record<string, unknown>>();
  for (const p of props) {
    let next = Math.max(0, ...rows.map((r) => (typeof r.props?.[p.id] === "number" ? (r.props[p.id] as number) : 0))) + 1;
    for (const r of rows) {
      if (!r.own || r.deletedAt || typeof r.props?.[p.id] === "number") continue;
      const values = changed.get(r.id) ?? { ...(r.props ?? {}) };
      values[p.id] = next++;
      changed.set(r.id, values);
      r.props = values;
    }
  }
  for (const [id, values] of changed) db.update(pages).set({ props: values }).where(eq(pages.id, id)).run();
  return changed.size;
}

/** What a new column of a type starts with; `currency`: that of the person who adds it. */
export function defaultConfig(type: PropertyType, currency = "EUR"): PropertyConfig {
  switch (type) {
    case "select":
    case "multi_select":
      return { options: [] };
    case "status":
      return { options: defaultStatusOptions() };
    case "currency":
      return { currency, decimals: 2 };
    case "percent":
      return { decimals: 0 };
    default:
      return {};
  }
}

/**
 * Keeps a two-way relation consistent: rows added to (or removed from) a relation cell get this row
 * added to (or removed from) the matching cell on their side. Only rows of the database the relation leads to are written
 * (also those in the trash, which may come back), and only in the column that is its other side: the relation's settings and
 * the ids in a cell may come from a sync push, and can name any column and any page. Returns the ids of the rows written.
 * `by`: whose doing it is, which counts for the rows on the other side too (ai-made.ts); null for a routine's.
 */
export function syncTwin(db: DbLike, prop: DatabaseProperty, rowId: string, before: string[], after: string[], by: string | null): string[] {
  const { databaseId, twinPropertyId: twin } = prop.config;
  if (!databaseId || !twin) return [];
  // A pushed cell may hold anything: what is no list links nothing.
  const [was, is] = [before, after].map((cell) => (Array.isArray(cell) ? cell.filter(isText) : [])) as [string[], string[]];
  const added = is.filter((id) => !was.includes(id));
  const removed = was.filter((id) => !is.includes(id));
  if (!added.length && !removed.length) return [];
  if (!isOtherSide(prop, db.select().from(databaseProperties).where(eq(databaseProperties.id, twin)).get())) return [];
  const written: string[] = [];
  for (const id of [...added, ...removed]) {
    const r = db
      .select({ props: pages.props })
      .from(pages)
      .where(and(eq(pages.id, id), rowOf(databaseId), eq(pages.kind, "row")))
      .get();
    if (!r) continue;
    const props = { ...(r.props ?? {}) } as Record<string, CellValue>;
    const current = Array.isArray(props[twin]) ? (props[twin] as string[]) : [];
    const next = added.includes(id) ? [...new Set([...current, rowId])] : current.filter((x) => x !== rowId);
    if (next.length) props[twin] = next;
    else delete props[twin];
    db.update(pages).set({ props, updatedAt: new Date() }).where(eq(pages.id, id)).run();
    if (by !== null) noteHands(db, id, [by]);
    written.push(id);
  }
  return written;
}

/** Relations and rollups only read databases the user can see. */
export const canReadAs = (db: Db, userId: string): CanRead =>
  Object.assign((databaseId: string) => atLeast(getPageRole(db, userId, databaseId), "viewer"), {
    children: (parentId: string, ids: readonly string[]) => readableChildren(db, userId, parentId, ids),
  });

/**
 * Computes an expression as a formula column of a row would (its columns, relations and rollups included), or with no
 * columns at all when there is no row. Throws FormulaError when the expression is wrong or fails.
 */
export function evaluateExpression(db: Db, expression: string, row: { databaseId: string; id: string } | null, canRead: CanRead): FormulaResult | null {
  const node = parseCached(expression);
  if (!row) {
    return toFormulaResult(
      evaluateFormula(node, (name) => {
        throw new FormulaError(t("formula.error.unknownColumn", { name }));
      }),
    );
  }
  const properties = listProperties(db, row.databaseId);
  const page = getRowPage(db, row.databaseId, row.id);
  if (!page) throw new FormulaError(t("button.noRow"));
  // A formula column for the time of the computation, filled like the others.
  const id = `expression-${randomUUID()}`;
  const temporary: DatabaseProperty = { id, name: id, type: "formula", config: { expression }, position: properties.length };
  const rows = [toRow(page, properties)];
  enrichRows(db, [...properties, temporary], rows, canRead);
  const result = (rows[0]!.values[id] as FormulaResult | null) ?? null;
  if (result?.kind === "error") throw new FormulaError(result.value);
  return result;
}
