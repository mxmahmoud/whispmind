import type { FastifyRequest } from "fastify";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { atLeast, IN_TRASH, maxRole, PAGE_DELETED, PAGE_ROLES, t, WORKSPACE_ROLE_TO_PAGE_ROLE, type InTrash, type PageKind, type PageRole, type WorkspaceRole } from "@whispmind/shared";
import type { ProseMirrorNode } from "./collab.js";
import type { Db } from "./db/index.js";
import { effectivePagePermissions, effectiveWorkspaceMembers, groupMembers, pages, publicLinks, syncChanges, users } from "./db/schema.js";
import { HttpError, notFound } from "./http.js";
import { isInternal } from "./internal.js";
import { getPageMeta, leftElsewhere } from "./pages.js";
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
 *
 * Ancestors are pages of the same space: the way up from a page ends at the border of its own (see wayUp). Up to 6.1.0 a sync push
 * could leave a page below one of another space, whose people have no say in it: neither their shares nor their trash reach it.
 */

export interface ChainEntry {
  id: string;
  parentId: string | null;
  workspaceId: string;
  kind: PageKind;
  title: string;
  icon: string | null;
  deletedAt: number | null;
  /** On the last page of a chain that goes on above it: there are more than MAX_PAGES_ABOVE, and the others were not looked at. */
  cut?: true;
}

/**
 * How many pages above one are looked at. Nobody nests pages that deep by hand, but a sync push can store it, and every question about
 * a page would then take as long as somebody makes the way up.
 */
export const MAX_PAGES_ABOVE = 1000;

/**
 * Goes up from a page, as far as MAX_PAGES_ABOVE and as long as the pages are of its own space; with `beyondSpace`, through other
 * spaces too. Pages stored in a circle, as up to 6.1.0 a sync push could leave them, are each there once: the way ends before it would
 * come to a page a second time.
 */
function wayUp(pageId: string, read: (id: string) => ChainEntry | undefined, beyondSpace = false): ChainEntry[] {
  const chain = new Map<string, ChainEntry>();
  let page = read(pageId);
  const space = page?.workspaceId;
  while (page && !chain.has(page.id) && (beyondSpace || page.workspaceId === space)) {
    if (chain.size > MAX_PAGES_ABOVE) {
      const entries = [...chain.values()];
      return [...entries.slice(0, -1), { ...entries.at(-1)!, cut: true }];
    }
    chain.set(page.id, page);
    page = page.parentId === null ? undefined : read(page.parentId);
  }
  return [...chain.values()];
}

/**
 * The page followed by its ancestors, up to the root (see wayUp for where it ends otherwise). Empty if the page does not exist.
 * `beyondSpace` is only for the question whether a page would come to be below itself: it says nothing of who may see what.
 */
export function getChain(db: Db, pageId: string, opts: { beyondSpace?: boolean } = {}): ChainEntry[] {
  // UNION takes each id once, so that a circle ends; one more than wayUp keeps, for it to see that the chain goes on.
  const found = db.all<ChainEntry>(sql`
    WITH RECURSIVE above(id) AS (
      SELECT ${pageId}
      UNION
      SELECT p.parent_id FROM pages p JOIN above ON p.id = above.id WHERE p.parent_id IS NOT NULL
      LIMIT ${MAX_PAGES_ABOVE + 2}
    )
    SELECT p.id, p.parent_id AS parentId, p.workspace_id AS workspaceId, p.kind, p.title, p.icon, p.deleted_at AS deletedAt
    FROM above CROSS JOIN pages p ON p.id = above.id
  `);
  const byId = new Map(found.map((page) => [page.id, page]));
  return wayUp(pageId, (id) => byId.get(id), opts.beyondSpace);
}

/** Whether a page is below itself: the way up from it leads back to it. */
export const inCircle = (chain: ChainEntry[]): boolean => chain.length > 0 && chain.at(-1)!.parentId === chain[0]!.id;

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

/** The spaces in which a user may read anything at all, within the reach of the request: those they are in, and those of the pages shared with them. */
export function spacesReadBy(db: Db, userId: string): string[] {
  const shared = db
    .selectDistinct({ id: pages.workspaceId })
    .from(effectivePagePermissions)
    .innerJoin(pages, eq(pages.id, effectivePagePermissions.pageId))
    .where(eq(effectivePagePermissions.userId, userId))
    .all()
    .map((r) => r.id);
  return [...new Set([...memberWorkspaceIds(db, userId), ...shared])].filter(scopeAllows);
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

/**
 * Whether a page is in the trash, itself or through an ancestor. One with more pages above it than are looked at counts as being there:
 * whether one of the others is in the trash isn't known. It opens again once a page above it is moved up.
 */
export function isTrashed(chain: ChainEntry[]): boolean {
  return chain.some((c) => c.deletedAt !== null || c.cut);
}

export function getPageRole(db: Db, userId: string, pageId: string, opts: { includeTrashed?: boolean } = {}): PageRole | null {
  const chain = getChain(db, pageId);
  if (chain.length === 0) return null;
  if (!opts.includeTrashed && isTrashed(chain)) return null;
  return roleFromChain(db, userId, chain);
}

/** What getChain, getPageRole and roleFromChain say, for many pages and one person. */
export interface PageReader {
  chain(pageId: string): ChainEntry[];
  /** The person's role on each page of a chain, as roleFromChain gives it for that page: one pass from the top down. */
  roles(chain: ChainEntry[]): (PageRole | null)[];
  /** As getPageRole gives it. */
  role(pageId: string, opts?: { includeTrashed?: boolean }): PageRole | null;
}

/**
 * For an answer that asks about many pages (a search, the trash, an export): each page is read once, however many of them have it
 * above, and so are the person's shares and their role in each space. Only for the length of that answer: it doesn't see what changes
 * meanwhile.
 */
export function pageReader(db: Db, userId: string): PageReader {
  const read = new Map<string, ChainEntry | undefined>();
  const statement = db.$client.prepare(
    `SELECT id, parent_id AS parentId, workspace_id AS workspaceId, kind, title, icon, deleted_at AS deletedAt FROM pages WHERE id = ?`,
  );
  const pageOf = (id: string) => {
    if (!read.has(id)) read.set(id, statement.get(id) as ChainEntry | undefined);
    return read.get(id);
  };
  let given: Map<string, PageRole | null> | undefined;
  /** The best share the person has on this very page. */
  const shareOn = (id: string): PageRole | null => {
    if (!given) {
      given = new Map();
      const shares = db
        .select({ pageId: effectivePagePermissions.pageId, role: effectivePagePermissions.role })
        .from(effectivePagePermissions)
        .where(eq(effectivePagePermissions.userId, userId))
        .all();
      for (const s of shares) given.set(s.pageId, maxRole(given.get(s.pageId) ?? null, s.role));
    }
    return given.get(id) ?? null;
  };
  const inSpace = new Map<string, PageRole | null>();
  const roleIn = (workspaceId: string): PageRole | null => {
    if (!inSpace.has(workspaceId)) {
      const role = getWorkspaceRole(db, userId, workspaceId);
      inSpace.set(workspaceId, role && WORKSPACE_ROLE_TO_PAGE_ROLE[role]);
    }
    return inSpace.get(workspaceId)!;
  };
  /** The best share on a page or above it, of the pages whose whole chain was looked at. */
  const shared = new Map<string, PageRole | null>();

  /** The best share on each page of a chain or above it. */
  const sharesAlong = (chain: ChainEntry[]): ReadonlyMap<string, PageRole | null> => {
    const last = chain.at(-1);
    if (!last) return shared;
    // Of a cut chain the top isn't known: what comes of it is for this answer only.
    const sharedAt = last.cut ? new Map<string, PageRole | null>() : shared;
    let best: PageRole | null = null;
    let below = chain;
    const known = chain.findIndex((c) => sharedAt.has(c.id));
    if (known >= 0) {
      best = sharedAt.get(chain[known]!.id)!;
      below = chain.slice(0, known);
    } else {
      // Each page of a circle has all the others above it.
      const circle = chain.findIndex((c) => c.id === last.parentId);
      if (circle >= 0) for (const c of chain.slice(circle)) best = maxRole(best, shareOn(c.id));
    }
    for (const c of [...below].reverse()) {
      best = maxRole(best, shareOn(c.id));
      sharedAt.set(c.id, best);
    }
    return sharedAt;
  };
  const roleOn = (page: ChainEntry, share: PageRole | null): PageRole | null => {
    if (!scopeAllows(page.workspaceId)) return null;
    const role = maxRole(roleIn(page.workspaceId), share);
    return role && currentTokenScope()?.readOnly ? "viewer" : role;
  };
  const roles = (chain: ChainEntry[]) => {
    const shares = sharesAlong(chain);
    return chain.map((page) => roleOn(page, shares.get(page.id)!));
  };
  const chain = (pageId: string) => wayUp(pageId, pageOf);
  const role = (pageId: string, opts: { includeTrashed?: boolean } = {}) => {
    const up = chain(pageId);
    if (!up.length || (!opts.includeTrashed && isTrashed(up))) return null;
    return roleOn(up[0]!, sharesAlong(up).get(pageId)!);
  };
  return { chain, roles, role };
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

/** Everyone who can open what stands at the top of a space, as readersOf says it of a page: its members, by themselves or through a group. */
export const readersOfSpace = (db: Db, workspaceId: string): ReadonlySet<string> =>
  new Set(
    db
      .selectDistinct({ id: effectiveWorkspaceMembers.userId })
      .from(effectiveWorkspaceMembers)
      .where(eq(effectiveWorkspaceMembers.workspaceId, workspaceId))
      .all()
      .map(({ id }) => id),
  );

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
  const shared = db.selectDistinct({ id: effectivePagePermissions.userId }).from(effectivePagePermissions).where(inArray(effectivePagePermissions.pageId, ids)).all();
  return { accounts: new Set([...readersOfSpace(db, chain[0]!.workspaceId), ...shared.map(({ id }) => id)]), link: isPublic(db, chain) };
}

/** Whether a public link leads to the page that this chain starts with. What a visitor could open now (routes/public.ts): nothing with a link that has ended. */
export function isPublic(db: Db, chain: ChainEntry[]): boolean {
  const links = db
    .select({ pageId: publicLinks.pageId, includeSubpages: publicLinks.includeSubpages, expiresAt: publicLinks.expiresAt })
    .from(publicLinks)
    .where(inArray(publicLinks.pageId, chain.map((page) => page.id)))
    .all();
  return links.some((one) => !isExpired(one) && linkReaches(db, one, chain[0]!.id, chain));
}

/** The roles in a space, and the shares of a page, with which its pages may be edited. */
const EDITING_MEMBERS = (Object.keys(WORKSPACE_ROLE_TO_PAGE_ROLE) as WorkspaceRole[]).filter((role) => atLeast(WORKSPACE_ROLE_TO_PAGE_ROLE[role], "editor"));
const EDITING_SHARES = PAGE_ROLES.filter((role) => atLeast(role, "editor"));

/** Everyone who may edit the pages of a space through their role in it, without the accounts that are disabled. */
export function editorsOfSpace(db: Db, workspaceId: string): Set<string> {
  const members = db
    .selectDistinct({ id: effectiveWorkspaceMembers.userId })
    .from(effectiveWorkspaceMembers)
    .innerJoin(users, eq(users.id, effectiveWorkspaceMembers.userId))
    .where(and(eq(effectiveWorkspaceMembers.workspaceId, workspaceId), inArray(effectiveWorkspaceMembers.role, EDITING_MEMBERS), eq(users.disabled, false)))
    .all();
  return new Set(members.map(({ id }) => id));
}

/**
 * Everyone who may edit a page: the other way round of getPageRole with "editor", for all people at once, guests too, and
 * without the accounts that are disabled. With `below`, ids of pages below it, also whoever may edit only one of those. Like
 * readersOf it says what is so, whoever asks: the spaces of an API token don't narrow it.
 */
export function editorsOf(db: Db, pageId: string, below: readonly string[] = []): Set<string> {
  const chain = getChain(db, pageId);
  if (!chain.length) return new Set();
  const members = editorsOfSpace(db, chain[0]!.workspaceId);
  // One value for all ids: there can be more pages below than a statement takes values.
  const ids = JSON.stringify([...chain.map((page) => page.id), ...below]);
  const shared = db
    .selectDistinct({ id: effectivePagePermissions.userId })
    .from(effectivePagePermissions)
    .innerJoin(users, eq(users.id, effectivePagePermissions.userId))
    .where(and(sql`${effectivePagePermissions.pageId} IN (SELECT value FROM json_each(${ids}))`, inArray(effectivePagePermissions.role, EDITING_SHARES), eq(users.disabled, false)))
    .all();
  return new Set([...members, ...shared.map(({ id }) => id)]);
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
 * The 404 for a page that a person can't open, for the requests with which the app reads what a page leads to. Whoever could open it but
 * for the trash is told that it is there, and what brings it back. Of a page deleted for good, the members of the space it was in are told
 * so: they could open every page there. Everybody else gets what they get for any page that isn't shared with them, and so do API tokens
 * and the server's own requests, the assistant's among them.
 */
export function noSuchPage(db: Db, req: Pick<FastifyRequest, "tokenScope" | "headers">, userId: string, pageId: string, chain = getChain(db, pageId)): HttpError {
  if (req.tokenScope || isInternal(req.headers)) return notFound();
  const [page] = chain;
  if (!page) {
    const last = db
      .select({ workspaceId: syncChanges.workspaceId, deleted: syncChanges.deleted })
      .from(syncChanges)
      .where(and(eq(syncChanges.entityId, pageId), eq(syncChanges.entity, "page")))
      .orderBy(desc(syncChanges.seq))
      .limit(1)
      .get();
    return last?.deleted && last.workspaceId && getWorkspaceRole(db, userId, last.workspaceId) ? new HttpError(404, PAGE_DELETED, t("error.notFound")) : notFound();
  }
  // Restored while a page above it is in the trash as well, a page comes back at the top of its space: the nearest one is enough.
  const at = chain.findIndex((c) => c.deletedAt !== null);
  if (at < 0 || !roleFromChain(db, userId, chain)) return notFound();
  // The hidden page of a synced block has no name of its own.
  const { kind, title, icon } = page.kind === "block" ? (chain[1] ?? page) : page;
  // That one may not be shared with them: then they are told of the page furthest up that is, and never of another one above it.
  let known = at;
  while (!roleFromChain(db, userId, chain.slice(known))) known--;
  const details: InTrash = { kind, title, icon, restoreId: chain[known]!.id, mayRestore: roleFromChain(db, userId, chain.slice(at)) === "full" };
  return new HttpError(404, IN_TRASH, t("error.notFound"), details);
}

/**
 * Throws 404 (never 403, so existence is not leaked) unless the user has at least `min` on the page.
 * Returns the page row, its chain and the user's role. A page that an earlier version left below one of another space names no parent: it
 * is no subpage of that one, and no row of that database (see leftElsewhere in pages.ts). `shownTo`: the request, where the app reads the
 * page to show it (see noSuchPage).
 */
export function requirePageRole(db: Db, userId: string, pageId: string, min: PageRole, opts: { includeTrashed?: boolean; shownTo?: FastifyRequest } = {}) {
  const chain = getChain(db, pageId);
  if (chain.length === 0 || (!opts.includeTrashed && isTrashed(chain))) throw opts.shownTo ? noSuchPage(db, opts.shownTo, userId, pageId, chain) : notFound();
  const role = roleFromChain(db, userId, chain);
  if (!atLeast(role, "viewer")) throw notFound();
  if (!atLeast(role, min)) throw notFound();
  const stored = getPageMeta(db, pageId)!;
  const page = chain.length === 1 && stored.parentId !== null && leftElsewhere(db, pageId) ? { ...stored, parentId: null } : stored;
  return { page, chain, role: role! };
}

/** Same rule for workspaces: non-members get a 404. */
export function requireWorkspaceRole(db: Db, userId: string, workspaceId: string, allowed: readonly WorkspaceRole[]): WorkspaceRole {
  const role = getWorkspaceRole(db, userId, workspaceId);
  if (!role || !allowed.includes(role)) throw notFound();
  return role;
}

export const CAN_CREATE_ROOT_PAGES: readonly WorkspaceRole[] = ["owner", "editor"];
