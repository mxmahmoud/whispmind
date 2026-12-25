import { eq } from "drizzle-orm";
import { atLeast, hasRelationIdentityFilters, isRelationIdentityValue, viewConfigSchema } from "@whispmind/shared";
import type { Db, DbLike } from "./db/index.js";
import { pages } from "./db/schema.js";
import { identityFilters, listProperties } from "./databases.js";
import { HttpError } from "./http.js";
import { getPageRole } from "./permissions.js";

type SyncView = { databaseId: string; config: unknown; ownerPageId?: string | null; ownerBlockId?: string | null };

/** For a peer that doesn't know conditions which name a row: it would show such a view wrongly, and write over it. */
export const identitySyncUnavailable = () =>
  new HttpError(400, "relation_identity_sync_unavailable", "Relation identity filter synchronization unavailable.");

/** Whether a space can have a page: it is there, maybe in the trash, and this person may read it. Null when no space has it (any more). */
function hasPage(db: Db, tx: DbLike, workspaceId: string, userId: string, id: string): boolean | null {
  const row = tx.select({ workspaceId: pages.workspaceId }).from(pages).where(eq(pages.id, id)).get();
  return row ? row.workspaceId === workspaceId && !!getPageRole(db, userId, id, { includeTrashed: true }) : null;
}

/**
 * Whether a view goes along with the other changes of its space, between the desktop app and a server. Only one with a condition that
 * names a row (`contains_id`) may not: a space that is synced by itself never carries the id of a row or a database of another space, also
 * when whoever syncs may read both. Such a view is left out, and the rest of the space goes on without it. It is never sent without the row
 * it names: that copy would come back one day, and take the place of the original.
 *
 * A row in the trash, or deleted for good, is no reason to leave a view out: that is known on the other side too. The view goes as it is, and
 * both sides say that its condition can't be used until the row is restored or the condition changed. A row that isn't there may also come
 * with a later part of the same round.
 */
export function identityViewTravels(db: Db, tx: DbLike, workspaceId: string, userId: string, view: SyncView): boolean {
  if (!hasRelationIdentityFilters(view.config)) return true;
  const has = (id: string) => hasPage(db, tx, workspaceId, userId, id);
  if (!has(view.databaseId) || !!view.ownerPageId !== !!view.ownerBlockId || (view.ownerPageId && !has(view.ownerPageId))) return false;
  const source = tx.select({ kind: pages.kind }).from(pages).where(eq(pages.id, view.databaseId)).get();
  const parsed = viewConfigSchema.safeParse(view.config);
  if (source?.kind !== "database" || !parsed.success) return false;
  const properties = listProperties(tx, view.databaseId);
  return identityFilters(parsed.data).every((f) => {
    const target = properties.find((p) => p.id === f.propertyId)?.config.databaseId;
    return isRelationIdentityValue(f.value) && has(f.value) !== false && (!target || has(target) !== false);
  });
}

/** Whether a push of this person may write such a view, or over it: as in the app, not in a locked page. */
export function mayPushIdentityView(db: Db, tx: DbLike, workspaceId: string, userId: string, view: SyncView): boolean {
  if (!identityViewTravels(db, tx, workspaceId, userId, view)) return false;
  const edits = (id: string) => atLeast(getPageRole(db, userId, id, { includeTrashed: true }), "editor");
  const lockable = tx.select({ locked: pages.locked }).from(pages).where(eq(pages.id, view.ownerPageId ?? view.databaseId)).get();
  return !!lockable && !lockable.locked && (edits(view.databaseId) || (!!view.ownerPageId && edits(view.ownerPageId)));
}
