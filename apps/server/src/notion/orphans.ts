import { and, eq, isNotNull, or, sql, type Column } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { databaseViews, notionLinks, notionViewLinks, pages } from "../db/schema.js";

/**
 * Source bindings whose local target was permanently deleted. Bindings outlive deletion on purpose, so that a deleted
 * page is not imported again; once nothing can restore the target, only an explicit release lets a new import recreate it.
 * Trashed targets still exist and are never orphans.
 */
const noPage = (id: Column) => sql`not exists (select 1 from ${pages} where ${pages.id} = ${id})`;

const orphanedLinks = (workspaceId: string) => and(eq(notionLinks.workspaceId, workspaceId), noPage(notionLinks.pageId));

// A view binding is orphaned when its view is gone and so is what a new import would recreate it on.
const orphanedViews = (workspaceId: string) =>
  and(
    eq(notionViewLinks.workspaceId, workspaceId),
    sql`not exists (select 1 from ${databaseViews} where ${databaseViews.id} = ${notionViewLinks.viewId})`,
    or(noPage(notionViewLinks.databaseId), and(isNotNull(notionViewLinks.ownerPageId), noPage(notionViewLinks.ownerPageId))),
  );

export function countOrphanedBindings(db: Db, workspaceId: string): number {
  const links = db
    .select({ n: sql<number>`count(*)` })
    .from(notionLinks)
    .where(orphanedLinks(workspaceId))
    .get()!.n;
  const views = db
    .select({ n: sql<number>`count(*)` })
    .from(notionViewLinks)
    .where(orphanedViews(workspaceId))
    .get()!.n;
  return links + views;
}

/** Deletes the orphaned bindings only, never a page or a view; null when their number is no longer `expected`. */
export function releaseOrphanedBindings(db: Db, workspaceId: string, expected: number): { links: number; views: number } | null {
  return db.transaction(() => {
    if (countOrphanedBindings(db, workspaceId) !== expected) return null;
    const links = db.delete(notionLinks).where(orphanedLinks(workspaceId)).run().changes;
    const views = db.delete(notionViewLinks).where(orphanedViews(workspaceId)).run().changes;
    return { links, views };
  });
}
