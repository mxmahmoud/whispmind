import { and, asc, eq, isNull, max, sql, type SQL } from "drizzle-orm";
import type { PageDetail, PageRole, PageSummary } from "@whispmind/shared";
import type { Db, DbLike } from "./db/index.js";
import { pages } from "./db/schema.js";
import type { ChainEntry } from "./permissions.js";

export type PageRow = typeof pages.$inferSelect;

export function toSummary(p: Pick<PageRow, "id" | "kind" | "workspaceId" | "parentId" | "title" | "icon" | "position">): PageSummary {
  return { id: p.id, kind: p.kind, workspaceId: p.workspaceId, parentId: p.parentId, title: p.title, icon: p.icon, position: p.position };
}

/** The cover that a row gets from a file column of its database (rowPageCover), and that column. */
export interface ColumnCover {
  cover: string;
  property: { id: string; name: string };
}

export function toDetail(p: PageMeta, role: PageRole, breadcrumb: PageDetail["breadcrumb"], home = false, journal = false, fromColumn: ColumnCover | null = null): PageDetail {
  return {
    ...toSummary(p),
    role,
    breadcrumb,
    description: p.description,
    fullWidth: p.fullWidth,
    compact: p.compact,
    font: p.font ?? null,
    propertiesDisplay: p.propertiesDisplay ?? null,
    cover: fromColumn?.cover ?? p.cover,
    coverPosition: p.coverPosition,
    // The credit is that of the cover set by hand.
    coverCredit: fromColumn ? null : (p.coverCredit ?? null),
    coverProperty: fromColumn?.property ?? null,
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
  compact: pages.compact,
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

/**
 * The live pages of a space that page trees list; with `rows`, its database rows too. One left below a page of another space names no
 * parent, as requirePageRole gives it: trees show it at the top, and what is dropped beside it there goes to the top as well.
 */
export function listWorkspacePages(db: Db, workspaceId: string, opts: { rows?: boolean } = {}): PageMeta[] {
  const parentId = sql<string | null>`CASE WHEN ${isLeftElsewhere} THEN NULL ELSE pages.parent_id END`;
  const rows = db.select({ ...pageMeta, parentId }).from(pages).where(eq(pages.workspaceId, workspaceId)).all();
  return sortPages(withoutTrashed(rows)).filter(opts.rows ? inTreeOrRow : inTree);
}

/**
 * Whether `space`, a column, is the space of this page, as a condition of a walk down that looks up more than one parent at a time
 * (childOf has it already). The plus keeps the index of the space out of it: for every page, all pages of the space would be gone through.
 */
export const inSpaceOf = (space: SQL | typeof pages.workspaceId, pageId: string): SQL =>
  sql`+${space} = (SELECT home.workspace_id FROM pages home WHERE home.id = ${pageId})`;

/**
 * The pages right below one, as a condition. They are pages of its own space. Up to 6.1.0 a sync push could leave a page of another space
 * that names it as its parent: the way up from that page ends at the border of its space (see wayUp in permissions.ts), and so does the
 * way down to it. Ask this, or rowOf, wherever pages are looked up by their parent.
 */
export const childOf = (parentId: string): SQL => sql`(${pages.parentId} = ${parentId} AND ${inSpaceOf(pages.workspaceId, parentId)})`;

/**
 * Whether a page of this kind has its place in one database or page only: a row, or the hidden page of a synced block. Neither shows at
 * the top of a space, and once it is out of its place nobody puts it back: a row can't be moved (routes/pages.ts), and a block shows nowhere.
 */
const hasOnePlace = (kind: SQL | typeof pages.kind): SQL => sql`(${kind} IN ('row', 'block'))`;

/**
 * Whether a page of this kind stays where it was added also when that is a page of another space: a row or the hidden page of a synced
 * block, in the desktop app's own Whispmind on a computer that keeps spaces in sync with a server. A server has no such links. When the
 * server moves a database to another space, what was added to it on the computer meanwhile stays a row of the old space, and the server
 * doesn't take it (docs/DESKTOP.md): the person who uses that computer, the only one there, finds it in its database, and can copy it.
 * The one place that says so: for what is shown there (rowOf, blockOf, idsBelow, leftElsewhere) and for what is let go of
 * (letGoOfOtherSpaces).
 */
const keptOnComputer = (kind: SQL): SQL => sql`(${hasOnePlace(kind)} AND EXISTS (SELECT 1 FROM sync_links))`;

/** The rows of a database, as a condition: childOf, and on a computer that keeps spaces in sync also the rows of its other spaces. */
export const rowOf = (databaseId: string): SQL =>
  sql`(${pages.parentId} = ${databaseId} AND (${inSpaceOf(pages.workspaceId, databaseId)} OR ${keptOnComputer(sql`${pages.kind}`)}))`;

/** The hidden pages of the synced blocks made in a page, as a condition. The computer keeps those like the rows: the page still shows them. */
export const blockOf = rowOf;

/**
 * leftElsewhere, as a condition on the rows of a query of pages. Its columns are written out: in the fields of a query, drizzle would name
 * them without their table, and they would be those of `up`.
 */
const isLeftElsewhere = sql`(
  EXISTS (SELECT 1 FROM pages up WHERE up.id = pages.parent_id AND up.workspace_id <> pages.workspace_id) AND NOT ${keptOnComputer(sql`pages.kind`)}
)`;

/**
 * Whether a page names a page of another space as its parent and isn't below it (see childOf, and rowOf for a row or a synced block). It is
 * at the top of its own space then; a row is in no database. False for one whose parent isn't there (yet).
 */
export function leftElsewhere(db: DbLike, pageId: string): boolean {
  return !!db.get(sql`SELECT 1 FROM pages WHERE id = ${pageId} AND ${isLeftElsewhere}`);
}

/**
 * Whether the walk down goes on from a page, `sub`, to a page that names it as its parent, `p`: see idsBelow for what `keptRows` adds. The
 * plus is there for the reason given at inSpaceOf.
 */
const isBelow = (keptRows: boolean): SQL =>
  keptRows ? sql`(+p.workspace_id = sub.space OR ${keptOnComputer(sql`p.kind`)})` : sql`(+p.workspace_id = sub.space)`;

/**
 * Ids of the pages below one (not the page itself), nearest first; with `live`, not those in the trash nor what is below them.
 * The walk ends at pages of other spaces (see childOf): what is done to a page, or said of what is below it, is about pages of its own
 * space. What another space left there is only looked for where it is let go of (letGoOfOtherSpaces).
 * `keptRows`: with the rows that a computer keeps in a database of another space (see rowOf), the synced blocks it keeps in a page of
 * another space, and what is below them. For what brings a page or a database along as the app shows it (a copy, an export), not for what
 * is done to the pages themselves: they stay pages of their own space.
 * UNION comes to each page once, which ends the walk where pages are stored in a circle. How deep it goes has no other limit: a page
 * left out when the ones above it are deleted for good would lose its parent, and be out of the trash.
 */
export function idsBelow(db: Db, pageId: string, opts: { live?: boolean; keptRows?: boolean } = {}): string[] {
  return db
    .all<{ id: string }>(
      sql`
      WITH RECURSIVE sub(id, space) AS (
        SELECT id, workspace_id FROM pages WHERE id = ${pageId}
        UNION
        SELECT p.id, p.workspace_id FROM sub CROSS JOIN pages p ON p.parent_id = sub.id AND ${isBelow(!!opts.keptRows)} ${opts.live ? sql`AND p.deleted_at IS NULL` : sql``}
      )
      SELECT id FROM sub WHERE id <> ${pageId}
    `,
    )
    .map((r) => r.id);
}

/**
 * Before a page is moved to another space, put in the trash, restored or deleted for good (also with its whole space): the pages of other
 * spaces that hang below it go to the top of their own space, with what is below them. Up to 6.1.0 a sync push could leave a page so. It
 * isn't for somebody of this space to take it away from the people of the other one. Nor does a page that is moved to their space take
 * them along: the people it is shared with, and whoever has its public link, would come to read them without anybody having decided that.
 *
 * `to`: the space that the page is moved to. Its rows and synced blocks stay where they hang, with the pages of that space below them:
 * once the page is moved, they are in one space with their database or page, which has them as its own again (rowOf, blockOf), also for
 * whoever it is shared with. If they were let go of, nobody could bring them back (hasOnePlace).
 *
 * What a computer keeps in a page or a database of another space (keptOnComputer) stays there, with what is below it, and so is shown again
 * once that is restored, or where it was moved to. `forGood`: these go to the top too, as there will be nothing left to show them. A page
 * of another space is never deleted along.
 *
 * As where a sync push lets go of pages (letGoOfOthers in sync.ts), the new place has a time later than the one before, so that every
 * computer of that space takes it.
 *
 * With several ids, all that is below them is gone through once.
 */
export function letGoOfOtherSpaces(
  tx: DbLike,
  page: { id: string | readonly string[]; workspaceId: string },
  opts: { forGood?: boolean; to?: string } = {},
): void {
  const comesHome = opts.to === undefined ? sql`` : sql`OR (+p.workspace_id = ${opts.to} AND ${hasOnePlace(sql`p.kind`)})`;
  // The walk of idsBelow, and the pages right after its end.
  const others = tx.all<{ id: string }>(sql`
    WITH RECURSIVE sub(id, space, other) AS (
      SELECT value, ${page.workspaceId}, 0 FROM json_each(${JSON.stringify([page.id].flat())})
      UNION
      SELECT p.id, p.workspace_id, NOT (${isBelow(!opts.forGood)} ${comesHome}) FROM sub CROSS JOIN pages p ON p.parent_id = sub.id WHERE NOT sub.other
    )
    SELECT id FROM sub WHERE other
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
 * All live descendants of a page (not including the page itself), in its own space: whoever may open the page may open them too.
 * `keptRows`: see idsBelow.
 */
export function listDescendants(db: Db, pageId: string, opts: { includeTrashed?: boolean; keptRows?: boolean } = {}): PageMeta[] {
  const ids = idsBelow(db, pageId, { keptRows: opts.keptRows });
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

/**
 * How many pages, rows and databases go to the trash along with a page: all below it that aren't there by themselves already. Whoever may
 * open the page may open them too (see listDescendants). The hidden pages of synced blocks and the templates of rows are in no list, and
 * aren't counted.
 */
export function countBelow(db: Db, pageId: string): number {
  const ids = JSON.stringify(idsBelow(db, pageId, { live: true }));
  return db.get<{ n: number }>(sql`SELECT count(*) AS n FROM pages WHERE id IN (SELECT value FROM json_each(${ids})) AND kind <> 'block' AND NOT template`)!.n;
}

/**
 * The pages of a place, as a condition. At the top of a space they are those that its list shows there, as the web app counts them to say
 * where a page is dropped: also one left below a page of another space, and no row or synced block that was let go of.
 */
const standsAt = ({ workspaceId, parentId }: Pick<PageMeta, "workspaceId" | "parentId">) =>
  and(
    eq(pages.workspaceId, workspaceId),
    parentId ? eq(pages.parentId, parentId) : sql`(NOT ${hasOnePlace(pages.kind)} AND (${pages.parentId} IS NULL OR ${isLeftElsewhere}))`,
  );

/** The position after the last page of a place; those in the trash count, as they may come back. */
export function nextPosition(db: Db, workspaceId: string, parentId: string | null): number {
  const row = db
    .select({ max: max(pages.position) })
    .from(pages)
    .where(standsAt({ workspaceId, parentId }))
    .get();
  return (row?.max ?? -1) + 1;
}

/** The live pages of a place, in order. */
export function siblingsAt(db: DbLike, place: Pick<PageMeta, "workspaceId" | "parentId">): PageMeta[] {
  return sortPages(db.select(pageMeta).from(pages).where(and(standsAt(place), isNull(pages.deletedAt))).all());
}

/** Renumbers live siblings so that `pageId` sits at `index`. */
export function placeAmongSiblings(db: DbLike, page: PageMeta, index: number | undefined): void {
  const siblings = siblingsAt(db, page).filter((p) => p.id !== page.id);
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
