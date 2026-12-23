import { and, asc, eq, isNull, max, sql } from "drizzle-orm";
import type { PageDetail, PageRole, PageSummary } from "@whispmind/shared";
import type { Db, DbLike } from "./db/index.js";
import { pages } from "./db/schema.js";
import type { ChainEntry } from "./permissions.js";

export type PageRow = typeof pages.$inferSelect;

export function toSummary(p: Pick<PageRow, "id" | "kind" | "workspaceId" | "parentId" | "title" | "icon" | "position">): PageSummary {
  return { id: p.id, kind: p.kind, workspaceId: p.workspaceId, parentId: p.parentId, title: p.title, icon: p.icon, position: p.position };
}

export function toDetail(p: PageMeta, role: PageRole, breadcrumb: PageDetail["breadcrumb"], home = false, journal = false): PageDetail {
  return {
    ...toSummary(p),
    role,
    breadcrumb,
    description: p.description,
    fullWidth: p.fullWidth,
    font: p.font ?? null,
    propertiesDisplay: p.propertiesDisplay ?? null,
    cover: p.cover,
    coverPosition: p.coverPosition,
    coverCredit: p.coverCredit ?? null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    home,
    template: p.template,
    locked: p.locked,
    journalDate: p.journalDate ?? null,
    journal,
  };
}

/**
 * Drops pages that are in the trash, directly or through an ancestor.
 * `rows` must contain every page of the subtrees involved (typically a whole workspace).
 */
export function withoutTrashed<T extends { id: string; parentId: string | null; deletedAt: Date | null }>(rows: T[]): T[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const memo = new Map<string, boolean>();
  const trashed = (id: string): boolean => {
    // Up to a page that is in the trash or known already, or to the end of the way; in a circle, that is where it would come to a
    // page again. In a loop: pages may be nested deeper than a function can call itself.
    const passed = new Set<string>();
    let result = false;
    let at: string | null = id;
    while (at && !passed.has(at)) {
      const row = byId.get(at);
      const known = memo.get(at);
      result = known ?? !!row?.deletedAt;
      if (result || known === false || !row) break;
      passed.add(at);
      at = row.parentId;
    }
    for (const each of passed) memo.set(each, result);
    return result;
  };
  return rows.filter((r) => !trashed(r.id));
}

export function sortPages<T extends { position: number; createdAt: Date }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => a.position - b.position || a.createdAt.getTime() - b.createdAt.getTime());
}

/** Page columns without the (possibly large) content. */
export const pageMeta = {
  id: pages.id,
  workspaceId: pages.workspaceId,
  parentId: pages.parentId,
  kind: pages.kind,
  title: pages.title,
  icon: pages.icon,
  description: pages.description,
  fullWidth: pages.fullWidth,
  font: pages.font,
  propertiesDisplay: pages.propertiesDisplay,
  cover: pages.cover,
  coverPosition: pages.coverPosition,
  coverCredit: pages.coverCredit,
  position: pages.position,
  createdBy: pages.createdBy,
  createdAt: pages.createdAt,
  updatedAt: pages.updatedAt,
  deletedAt: pages.deletedAt,
  deletedBy: pages.deletedBy,
  template: pages.template,
  defaultTemplateId: pages.defaultTemplateId,
  locked: pages.locked,
  journalDate: pages.journalDate,
};
export type PageMeta = Omit<PageRow, "contentState" | "contentJson" | "contentText" | "cellsText" | "props" | "syncClock" | "fieldClock" | "updatedBy">;

/**
 * Pages listed in page trees. Database rows are pages too, but they are listed inside their database; the content of a
 * synced block is a hidden page, shown only where the block is.
 */
export const inTree = <T extends { kind: string }>(p: T) => p.kind !== "row" && p.kind !== "block";
/** The same, with database rows. */
export const inTreeOrRow = <T extends { kind: string }>(p: T) => p.kind !== "block";

export function getPageMeta(db: DbLike, id: string): PageMeta | undefined {
  return db.select(pageMeta).from(pages).where(eq(pages.id, id)).get();
}

/** The live pages of a space that page trees list; with `rows`, its database rows too. */
export function listWorkspacePages(db: Db, workspaceId: string, opts: { rows?: boolean } = {}): PageMeta[] {
  const rows = db.select(pageMeta).from(pages).where(eq(pages.workspaceId, workspaceId)).all();
  return sortPages(withoutTrashed(rows)).filter(opts.rows ? inTreeOrRow : inTree);
}

/**
 * Ids of the pages below one (not the page itself), nearest first; with `live`, not those in the trash nor what is below them.
 * With `space`, the walk ends at pages of other spaces: what is done to a page takes along only those it leads to in its own space
 * (see letGoOfOtherSpaces).
 * UNION comes to each page once, which ends the walk where pages are stored in a circle. How deep it goes has no other limit: a page
 * left out when the ones above it are deleted for good would lose its parent, and be out of the trash.
 */
export function idsBelow(db: Db, pageId: string, opts: { live?: boolean; space?: string } = {}): string[] {
  // The plus keeps the index of the space out of it: for every page, all pages of the space would be gone through.
  const which = sql`${opts.live ? sql`AND p.deleted_at IS NULL` : sql``} ${opts.space ? sql`AND +p.workspace_id = ${opts.space}` : sql``}`;
  return db
    .all<{ id: string }>(
      sql`
      WITH RECURSIVE sub(id) AS (
        SELECT p.id FROM pages p WHERE p.parent_id = ${pageId} ${which}
        UNION
        SELECT p.id FROM pages p JOIN sub ON p.parent_id = sub.id ${which}
      )
      SELECT id FROM sub WHERE id <> ${pageId}
    `,
    )
    .map((r) => r.id);
}

/**
 * Before a page is moved to another space, put in the trash, restored or deleted for good: the pages of other spaces that hang below it
 * go to the top of their own space, with what is below them. Up to 6.1.0 a sync push could leave a page so. It isn't for somebody of
 * this space to take it away from the people of the other one.
 *
 * As where a sync push lets go of pages (letGoOfOthers in sync.ts), the new place has a time later than the one before, so that every
 * computer of that space takes it.
 *
 * `to`: the space that the page is moved to. The pages of that one stay below it, as all of them are in one space then.
 * With several ids, all that is below them is gone through once.
 */
export function letGoOfOtherSpaces(tx: DbLike, page: { id: string | readonly string[]; workspaceId: string }, to = page.workspaceId): void {
  const others = tx.all<{ id: string }>(sql`
    WITH RECURSIVE sub(id, other) AS (
      SELECT value, 0 FROM json_each(${JSON.stringify([page.id].flat())})
      UNION
      SELECT p.id, p.workspace_id <> ${page.workspaceId} FROM sub CROSS JOIN pages p ON p.parent_id = sub.id WHERE NOT sub.other
    )
    SELECT p.id FROM sub CROSS JOIN pages p ON p.id = sub.id WHERE sub.other AND p.workspace_id <> ${to}
  `);
  for (const { id } of others) {
    const before = tx.select({ fieldClock: pages.fieldClock }).from(pages).where(eq(pages.id, id)).get()?.fieldClock;
    const at = Math.min(Number.MAX_SAFE_INTEGER, Math.max(Date.now(), (before?.parentId ?? 0) + 1));
    tx.update(pages).set({ parentId: null }).where(eq(pages.id, id)).run();
    // The trigger gave it the time of this server, which the clock of a computer may be ahead of.
    tx.update(pages).set({ fieldClock: { ...before, parentId: at } }).where(eq(pages.id, id)).run();
  }
}

/**
 * All live descendants of a page (not including the page itself). With `space`, the page's own, those that whoever may open the page
 * may open too: a share or a public link ends at the border of the space (see permissions.ts).
 */
export function listDescendants(db: Db, pageId: string, opts: { includeTrashed?: boolean; space?: string } = {}): PageMeta[] {
  const ids = idsBelow(db, pageId, { space: opts.space });
  if (ids.length === 0) return [];
  const rows = db
    .select(pageMeta)
    .from(pages)
    .where(sql`${pages.id} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`)
    .all();
  if (opts.includeTrashed) return sortPages(rows);
  // The root itself is live here; drop subtrees that were trashed individually.
  const live = withoutTrashed(rows.map((r) => (r.parentId === pageId ? { ...r, parentId: null } : r)));
  const liveIds = new Set(live.map((r) => r.id));
  return sortPages(rows.filter((r) => liveIds.has(r.id)));
}

export function nextPosition(db: Db, workspaceId: string, parentId: string | null): number {
  const row = db
    .select({ max: max(pages.position) })
    .from(pages)
    .where(and(eq(pages.workspaceId, workspaceId), parentId ? eq(pages.parentId, parentId) : isNull(pages.parentId)))
    .get();
  return (row?.max ?? -1) + 1;
}

/** Renumbers live siblings so that `pageId` sits at `index`. */
export function placeAmongSiblings(db: DbLike, page: PageMeta, index: number | undefined): void {
  const siblings = sortPages(
    db
      .select(pageMeta)
      .from(pages)
      .where(and(eq(pages.workspaceId, page.workspaceId), page.parentId ? eq(pages.parentId, page.parentId) : isNull(pages.parentId), isNull(pages.deletedAt)))
      .all(),
  ).filter((p) => p.id !== page.id);
  const at = index === undefined ? siblings.length : Math.min(index, siblings.length);
  siblings.splice(at, 0, page);
  siblings.forEach((p, i) => {
    if (p.position !== i || p.id === page.id) db.update(pages).set({ position: i }).where(eq(pages.id, p.id)).run();
  });
}

export function breadcrumbFor(chain: ChainEntry[], canSee: (entry: ChainEntry) => boolean): PageDetail["breadcrumb"] {
  // chain = [page, parent, ..., root]; keep visible ancestors, root first.
  return chain
    .slice(1)
    .reverse()
    .filter(canSee)
    .map((c) => ({ id: c.id, kind: c.kind, title: c.title, icon: c.icon }));
}

export const orderByPosition = [asc(pages.position), asc(pages.createdAt)];
