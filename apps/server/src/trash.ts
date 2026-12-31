import type { FastifyInstance, FastifyRequest } from "fastify";
import { eq, sql } from "drizzle-orm";
import { t } from "@whispmind/shared";
import { audit } from "./audit.js";
import { unlinkChildPage } from "./collab.js";
import { pages } from "./db/schema.js";
import { HttpError } from "./http.js";
import { getPageMeta, letGoOfOtherSpaces, placeAmongSiblings, type PageMeta } from "./pages.js";
import { getPageRole, inCircle, isTrashed, type ChainEntry } from "./permissions.js";
import { subtreeIds } from "./spaces-move.js";
import { assertUnique } from "./unique-constraints.js";

/*
 * Out of the trash, by either way: back, or deleted for good. What leads to a page keeps its link while the page is in the trash, and is
 * only drawn otherwise, so nothing has to be put back in any text when it is restored.
 */

/** A page, as the activity log names it. */
const target = (page: PageMeta) => ({ type: "page" as const, id: page.id, label: page.title });

/** Brings a page back from the trash; the caller has checked that this person may. */
export function restoreFromTrash({ db }: FastifyInstance, req: FastifyRequest, user: { id: string }, page: PageMeta, chain: ChainEntry[]) {
  if (!page.deletedAt) throw new HttpError(400, "not_trashed", t("error.notInTrash"));
  // If an ancestor is itself in the trash, the page comes back at the root of its workspace. So does a page of a circle, which
  // nothing in the space leads to: what was the circle is then below it.
  const parentTrashed = isTrashed(chain.slice(1)) || inCircle(chain);
  db.transaction((tx) => {
    // A row comes back into its database only if its values still respect the database's unique constraints:
    // while it was in the trash, another row may have taken one of them.
    if (page.kind === "row" && page.parentId && !page.template && !parentTrashed) {
      const stored = tx.select({ props: pages.props }).from(pages).where(eq(pages.id, page.id)).get();
      assertUnique(db, page.parentId, page.id, (stored?.props ?? {}) as Record<string, unknown>, null, (rowId) => getPageRole(db, user.id, rowId) !== null);
    }
    letGoOfOtherSpaces(tx, page);
    tx.update(pages)
      .set({ deletedAt: null, deletedBy: null, ...(parentTrashed ? { parentId: null } : {}) })
      .where(eq(pages.id, page.id))
      .run();
    if (parentTrashed) placeAmongSiblings(tx, getPageMeta(tx, page.id)!, undefined);
  });
  audit(db, req, { action: "page.restored", target: target(page) });
}

/**
 * Deletes a page of the trash for good, with all that is below it, whose ids it returns; the caller has checked that this person may.
 * `unlinkDeleted` comes once this is done.
 */
export function deleteForGood({ db }: FastifyInstance, req: FastifyRequest, page: PageMeta): string[] {
  if (!page.deletedAt) throw new HttpError(400, "not_trashed", t("error.trashFirst"));
  const ids = subtreeIds(db, page);
  db.transaction((tx) => {
    letGoOfOtherSpaces(tx, page, { forGood: true });
    // One value for all of them: a statement takes no more than 32,766.
    tx.delete(pages).where(sql`${pages.id} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`).run();
  });
  audit(db, req, { action: "page.deleted", target: target(page), details: { pages: ids.length } });
  return ids;
}

/**
 * Takes the lines that led to these pages, deleted for good, out of the pages they were in. That stops nothing: the pages are gone, and a
 * line that stays says so.
 */
export async function unlinkDeleted({ collab, db, log }: FastifyInstance, deleted: readonly Pick<PageMeta, "id" | "parentId">[]) {
  for (const parentId of new Set(deleted.map((page) => page.parentId))) {
    if (!parentId || !getPageMeta(db, parentId)) continue;
    try {
      await unlinkChildPage(collab, db, parentId, ...deleted.flatMap((page) => (page.parentId === parentId ? [page.id] : [])));
    } catch (err) {
      log.warn({ err, pageId: parentId }, "Couldn't take the links to pages deleted for good out of the page they were in");
    }
  }
}
