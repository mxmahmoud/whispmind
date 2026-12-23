import { and, eq, inArray, sql } from "drizzle-orm";
import { atLeast, maxRole, WORKSPACE_ROLE_TO_PAGE_ROLE, type PageKind, type PageRole, type WorkspaceRole } from "@whispmind/shared";
import type { ProseMirrorNode } from "./collab.js";
import type { Db } from "./db/index.js";
import { effectivePagePermissions, effectiveWorkspaceMembers, groupMembers, pages, publicLinks } from "./db/schema.js";
import { notFound } from "./http.js";
import { getPageMeta } from "./pages.js";
import { currentTokenScope, scopeAllows } from "./api-tokens.js";
import { isExpired } from "./public-access.js";

/**
 * Single source of truth for who can see what. Every route that touches a page goes through here.
 *
 * Effective role on a page = the best of:
 *  - the user's role in the page's workspace (mapped to a page role), given to them or to one of their groups,
 *  - any share granted to the user or to one of their groups on the page or on one of its ancestors (shares are
 *    inherited).
 * A page in the trash (itself or through an ancestor) is invisible unless explicitly asked for.
 */

export interface ChainEntry {
  id: string;
  parentId: string | null;
  workspaceId: string;
  kind: PageKind;
  title: string;
  icon: string | null;
  deletedAt: number | null;
}

/** The page followed by its ancestors, up to the root. Empty if the page does not exist. */
export function getChain(db: Db, pageId: string): ChainEntry[] {
  return db.all<ChainEntry>(sql`
    WITH RECURSIVE chain(id, parent_id, workspace_id, kind, title, icon, deleted_at, depth) AS (
      SELECT id, parent_id, workspace_id, kind, title, icon, deleted_at, 0 FROM pages WHERE id = ${pageId}
      UNION ALL
      SELECT p.id, p.parent_id, p.workspace_id, p.kind, p.title, p.icon, p.deleted_at, chain.depth + 1
      FROM pages p JOIN chain ON p.id = chain.parent_id
      WHERE chain.depth < 1000
    )
    SELECT id, parent_id AS parentId, workspace_id AS workspaceId, kind, title, icon, deleted_at AS deletedAt
    FROM chain ORDER BY depth
  `);
}

const WORKSPACE_RANK: Record<WorkspaceRole, number> = { viewer: 1, commenter: 2, editor: 3, owner: 4 };

/** The better of two space roles. */
export function bestWorkspaceRole(a: WorkspaceRole | null, b: WorkspaceRole | null): WorkspaceRole | null {
  if (!a) return b;
  if (!b) return a;
  return WORKSPACE_RANK[a] >= WORKSPACE_RANK[b] ? a : b;
}

export function getWorkspaceRole(db: Db, userId: string, workspaceId: string): WorkspaceRole | null {
  // A request made with a personal token only reaches the token's spaces, and only reads with a read-only one.
  if (!scopeAllows(workspaceId)) return null;
  // Given to the person, or to one of their groups: the best one counts.
  const rows = db
    .select({ role: effectiveWorkspaceMembers.role })
    .from(effectiveWorkspaceMembers)
    .where(and(eq(effectiveWorkspaceMembers.workspaceId, workspaceId), eq(effectiveWorkspaceMembers.userId, userId)))
    .all();
  const role = rows.reduce<WorkspaceRole | null>((best, r) => bestWorkspaceRole(best, r.role), null);
  if (role && currentTokenScope()?.readOnly) return "viewer";
  return role;
}

/** The spaces a user is in, by themselves or through a group. */
export function memberWorkspaceIds(db: Db, userId: string): string[] {
  return db
    .selectDistinct({ id: effectiveWorkspaceMembers.workspaceId })
    .from(effectiveWorkspaceMembers)
    .where(eq(effectiveWorkspaceMembers.userId, userId))
    .all()
    .map((r) => r.id);
}

/** The pages shared with a user, or with one of their groups (their subpages not listed). */
export function sharedPageIdsOf(db: Db, userId: string): string[] {
  return db
    .selectDistinct({ id: effectivePagePermissions.pageId })
    .from(effectivePagePermissions)
    .where(eq(effectivePagePermissions.userId, userId))
    .all()
    .map((r) => r.id);
}

/** The people these pages are shared with, by themselves or through a group. */
export function sharedWith(db: Db, pageIds: string[]): string[] {
  if (!pageIds.length) return [];
  return db
    .selectDistinct({ id: effectivePagePermissions.userId })
    .from(effectivePagePermissions)
    .where(inArray(effectivePagePermissions.pageId, pageIds))
    .all()
    .map((r) => r.id);
}

/** The groups a user is in. */
export function groupIdsOf(db: Db, userId: string): string[] {
  return db
    .select({ id: groupMembers.groupId })
    .from(groupMembers)
    .where(eq(groupMembers.userId, userId))
    .all()
    .map((r) => r.id);
}

export function roleFromChain(db: Db, userId: string, chain: ChainEntry[]): PageRole | null {
  if (chain.length === 0 || !scopeAllows(chain[0].workspaceId)) return null;
  const wsRole = getWorkspaceRole(db, userId, chain[0].workspaceId);
  let role: PageRole | null = wsRole ? WORKSPACE_ROLE_TO_PAGE_ROLE[wsRole] : null;
  const shares = db
    .select({ role: effectivePagePermissions.role })
    .from(effectivePagePermissions)
    .where(and(eq(effectivePagePermissions.userId, userId), inArray(effectivePagePermissions.pageId, chain.map((c) => c.id))))
    .all();
  for (const s of shares) role = maxRole(role, s.role);
  if (role && currentTokenScope()?.readOnly) return "viewer";
  return role;
}

export function isTrashed(chain: ChainEntry[]): boolean {
  return chain.some((c) => c.deletedAt !== null);
}

export function getPageRole(db: Db, userId: string, pageId: string, opts: { includeTrashed?: boolean } = {}): PageRole | null {
  const chain = getChain(db, pageId);
  if (chain.length === 0) return null;
  if (!opts.includeTrashed && isTrashed(chain)) return null;
  return roleFromChain(db, userId, chain);
}

/** Whether a page's content shows this database. */
function embeds(db: Db, pageId: string, databaseId: string): boolean {
  const p = db.select({ content: pages.contentJson }).from(pages).where(eq(pages.id, pageId)).get();
  const walk = (n: ProseMirrorNode | null | undefined): boolean =>
    !!n && ((n.type === "databaseBlock" && n.attrs?.pageId === databaseId) || (n.content ?? []).some(walk));
  return walk(p?.content as ProseMirrorNode | null);
}

/**
 * Whether a public link leads to a page: its own, a live page below it when the link includes subpages, or a database
 * embedded in a page it leads to (and its rows), since it is part of that page's content. Whether the link is open to
 * anybody now is another question (public-access.ts). `chain`: the page's, for who has it already.
 */
export function linkReaches(db: Db, link: { pageId: string; includeSubpages: boolean }, pageId: string, chain?: ChainEntry[]): boolean {
  if (pageId === link.pageId) return true;
  const up = chain ?? getChain(db, pageId);
  const root = up.findIndex((c) => c.id === link.pageId);
  if (root < 0 || isTrashed(up)) return false;
  if (link.includeSubpages) return true;
  return up.slice(0, root).every((c) => c.kind === "row" || c.kind === "block" || (c.kind === "database" && c.parentId !== null && embeds(db, c.parentId, c.id)));
}

export interface PageReaders {
  /** The accounts with a role on the page, disabled ones and guests too. */
  accounts: ReadonlySet<string>;
  /** Whether a public link leads to the page, its own or one of a page above, with or without a password. One that has ended doesn't. */
  link: boolean;
}

/**
 * Everyone who can open a page: the other way round of getPageRole, for all people at once. It says what is so, whoever asks:
 * the spaces of an API token don't narrow it. In doubt it counts one too many, as it is asked before something is written
 * where these people read it.
 */
export function readersOf(db: Db, pageId: string): PageReaders {
  const chain = getChain(db, pageId);
  if (!chain.length) return { accounts: new Set(), link: false };
  const ids = chain.map((page) => page.id);
  const members = db
    .selectDistinct({ id: effectiveWorkspaceMembers.userId })
    .from(effectiveWorkspaceMembers)
    .where(eq(effectiveWorkspaceMembers.workspaceId, chain[0]!.workspaceId))
    .all();
  const shared = db.selectDistinct({ id: effectivePagePermissions.userId }).from(effectivePagePermissions).where(inArray(effectivePagePermissions.pageId, ids)).all();
  // What a visitor could open now (routes/public.ts): nothing with a link that has ended.
  const links = db
    .select({ pageId: publicLinks.pageId, includeSubpages: publicLinks.includeSubpages, expiresAt: publicLinks.expiresAt })
    .from(publicLinks)
    .where(inArray(publicLinks.pageId, ids))
    .all();
  const link = links.some((one) => !isExpired(one) && linkReaches(db, one, pageId, chain));
  return { accounts: new Set([...members, ...shared].map(({ id }) => id)), link };
}

/**
 * Which of these pages, all children of `parentId`, the user can read, worked out in two queries whatever their number.
 * Space roles and shares only ever add access down the tree, so a live child of a page the user can read, in the
 * same space, can be read too. Pages that do not qualify are left out: ask getPageRole about them (a share on the
 * child itself can still open it).
 */
export function readableChildren(db: Db, userId: string, parentId: string, ids: readonly string[]): Set<string> {
  const readable = new Set<string>();
  if (!ids.length || !atLeast(getPageRole(db, userId, parentId), "viewer")) return readable;
  const parent = db.select({ workspaceId: pages.workspaceId }).from(pages).where(eq(pages.id, parentId)).get();
  if (!parent) return readable;
  for (let i = 0; i < ids.length; i += 500) {
    const rows = db.select({ id: pages.id, parentId: pages.parentId, workspaceId: pages.workspaceId, deletedAt: pages.deletedAt })
      .from(pages).where(inArray(pages.id, ids.slice(i, i + 500))).all();
    for (const r of rows) if (r.parentId === parentId && r.workspaceId === parent.workspaceId && r.deletedAt === null) readable.add(r.id);
  }
  return readable;
}

/**
 * Throws 404 (never 403, so existence is not leaked) unless the user has at least `min` on the page.
 * Returns the page row, its chain and the user's role.
 */
export function requirePageRole(db: Db, userId: string, pageId: string, min: PageRole, opts: { includeTrashed?: boolean } = {}) {
  const chain = getChain(db, pageId);
  if (chain.length === 0) throw notFound();
  if (!opts.includeTrashed && isTrashed(chain)) throw notFound();
  const role = roleFromChain(db, userId, chain);
  if (!atLeast(role, "viewer")) throw notFound();
  if (!atLeast(role, min)) throw notFound();
  const page = getPageMeta(db, pageId)!;
  return { page, chain, role: role! };
}

/** Same rule for workspaces: non-members get a 404. */
export function requireWorkspaceRole(db: Db, userId: string, workspaceId: string, allowed: readonly WorkspaceRole[]): WorkspaceRole {
  const role = getWorkspaceRole(db, userId, workspaceId);
  if (!role || !allowed.includes(role)) throw notFound();
  return role;
}

export const CAN_CREATE_ROOT_PAGES: readonly WorkspaceRole[] = ["owner", "editor"];
