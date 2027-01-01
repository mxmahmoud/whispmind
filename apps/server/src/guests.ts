import { randomUUID } from "node:crypto";
import { t } from "@whispmind/shared";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import type { Db, DbLike } from "./db/index.js";
import { invitations, pagePermissions, users, workspaceMembers, workspaces } from "./db/schema.js";
import { HttpError, routedPath } from "./http.js";
import { getChain, isTrashed, roleFromChain } from "./permissions.js";
import { getInstanceSettings } from "./settings.js";
import type { UserRow } from "./users.js";

/**
 * Guests: people from outside invited on a page. They have an account like anyone, but no space of their own, and
 * only reach the pages shared with them (permissions.ts already decides page by page). What they may not do besides
 * is listed here, refused on the server for every request.
 */

export const isGuest = (user: Pick<UserRow, "role"> | null | undefined) => user?.role === "guest";

/** Administrators can turn guests off: no new ones, and those who exist can't sign in until it is on again. */
export const guestsAllowed = (db: Db) => getInstanceSettings(db).allowGuests;

/**
 * Whether somebody is let in at all now: neither disabled nor a guest while guests are off. Asked where no request of theirs passes
 * the hook of app.ts: at an address whose secret is the only credential, such as an upload address or a calendar feed; before a
 * message goes to them (mail.ts, reminders.ts); and before the server does something in their name by itself, such as a routine.
 */
export const mayStillEnter = <U extends Pick<UserRow, "role" | "disabled">>(db: Db, user: U | null | undefined): user is U =>
  !!user && !user.disabled && (!isGuest(user) || guestsAllowed(db));

/**
 * What a guest may not do, by method and path: create a space, have a home page or an inbox (they live in a space of
 * one's own), make API tokens or connect apps, look people up or list groups, share a page or publish it (nor the form of
 * a button or a database, whose answers would be taken with their rights), invite other guests, import files, have the
 * server download images into rows (image imports, and cover imports, which may), delete an attached file for good, which
 * no version of the page can bring back (as they can't delete a page for good), or have routines of their own and results
 * that wait for their OK. The routines of a database they may open stay open to them as their role on it says
 * (routes/automations.ts).
 * Plugins' own routes (/api/plugins/<id>/…) are refused in the same hook of app.ts, unless the plugin's manifest says
 * `"guests": true` or the route is public (PluginManager.guestRefusal), and again when the route runs (handle()).
 */
const GUEST_DENIED: { methods: string[] | "*"; path: RegExp }[] = [
  { methods: ["POST"], path: /^\/api\/workspaces\/?$/ },
  { methods: "*", path: /^\/api\/(home|inbox|demo)\/?$/ },
  { methods: "*", path: /^\/api\/tokens(\/|$)/ },
  { methods: "*", path: /^\/api\/oauth\/(authorize|clients)(\/|$)/ },
  { methods: ["POST"], path: /^\/api\/desktop\/sync\/link\/?$/ },
  { methods: "*", path: /^\/api\/users\/lookup\/?$/ },
  { methods: "*", path: /^\/api\/groups(\/|$)/ },
  { methods: ["PUT", "DELETE"], path: /^\/api\/pages\/[^/]+\/(shares|group-shares|public-link)(\/|$)/ },
  { methods: "*", path: /^\/api\/pages\/[^/]+\/guests(\/|$)/ },
  { methods: ["PUT", "DELETE"], path: /^\/api\/buttons\/public-link\/?$/ },
  { methods: ["PUT", "DELETE"], path: /^\/api\/databases\/[^/]+\/form\/?$/ },
  { methods: "*", path: /^\/api\/import\// },
  { methods: ["POST"], path: /^\/api\/databases\/[^/]+\/(image|cover)-imports\/?$/ },
  { methods: ["DELETE"], path: /^\/api\/attachments\/[^/]+\/?$/ },
  { methods: ["DELETE"], path: /^\/api\/pages\/[^/]+\/attachments\/[^/]+\/?$/ },
  { methods: ["POST"], path: /^\/api\/automations\/?$/ },
  { methods: "*", path: /^\/api\/automations\/[^/]+\/holds(\/|$)/ },
  { methods: "*", path: /^\/api\/automations\/[^/]+\/runs\/[^/]+\/(apply|dismiss)(\/|$)/ },
];

/** Whether a guest is refused this request. */
export function guestRefused(method: string, url: string): boolean {
  const path = routedPath(url);
  return GUEST_DENIED.some((d) => (d.methods === "*" || d.methods.includes(method)) && d.path.test(path));
}

export const guestForbidden = () => new HttpError(403, "guest_forbidden", t("error.guestForbidden"));
/** A plugin's own route, refused to guests (its manifest doesn't let them in). */
export const guestPluginForbidden = (plugin: string) => new HttpError(403, "guest_forbidden", t("error.guestPluginForbidden", { plugin }));
export const guestsOff = () => new HttpError(403, "guests_off", t("error.guestsOff"));

/**
 * The people a guest sees in the directory: those the pages shared with them are shared with (on the page itself or
 * above it), and those who shared them. Never the members of the space the page is in.
 */
export function guestKnownUserIds(db: Db, guestId: string): Set<string> {
  const known = new Set<string>([guestId]);
  const grants = db
    .select({ pageId: pagePermissions.pageId, grantedBy: pagePermissions.grantedBy })
    .from(pagePermissions)
    .where(eq(pagePermissions.userId, guestId))
    .all();
  const pageIds = new Set<string>();
  for (const g of grants) {
    if (g.grantedBy) known.add(g.grantedBy);
    for (const c of getChain(db, g.pageId)) pageIds.add(c.id);
  }
  if (!pageIds.size) return known;
  const list = sql.join(
    [...pageIds].map((id) => sql`${id}`),
    sql`, `,
  );
  for (const r of db.all<{ id: string; by: string | null }>(sql`SELECT user_id AS id, granted_by AS by FROM page_permissions WHERE page_id IN (${list})`)) {
    known.add(r.id);
    if (r.by) known.add(r.by);
  }
  return known;
}

/** A guest becoming a member gets the space of their own they didn't have. */
export function ensurePersonalWorkspace(db: DbLike, userId: string) {
  const has = db
    .select({ id: workspaces.id })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(and(eq(workspaceMembers.userId, userId), eq(workspaces.kind, "personal")))
    .get();
  if (has) return;
  const workspaceId = randomUUID();
  db.insert(workspaces).values({ id: workspaceId, name: t("workspace.personal"), kind: "personal", createdBy: userId }).run();
  db.insert(workspaceMembers).values({ workspaceId, userId, role: "owner" }).run();
}

type Invitation = typeof invitations.$inferSelect;

/**
 * Whether an invitation can still be used, as far as its author and its page go. It is worth what its author may do now: an
 * administrator invites accounts, a member who manages a page invites guests on it. Else somebody whose rights were taken away
 * could come back, or make an administrator, with a link made before. A guest's also needs guests to be allowed, and its page to
 * be there (not in the trash). Used ones and those that have ended are not asked about here.
 */
export function invitationUsable(db: Db, inv: Invitation): boolean {
  const author = db.select({ role: users.role, disabled: users.disabled }).from(users).where(eq(users.id, inv.createdBy)).get();
  if (!author || author.disabled) return false;
  if (inv.role !== "guest") return author.role === "admin";
  if (isGuest(author) || !guestsAllowed(db) || !inv.pageId) return false;
  const chain = getChain(db, inv.pageId);
  return chain.length > 0 && !isTrashed(chain) && roleFromChain(db, inv.createdBy, chain) === "full";
}

/**
 * Takes back the invitations that somebody made and nobody used yet, so that none works again should the person get their rights
 * back: all of them once their account is disabled, those of accounts once they are no administrator any more.
 */
export function takeBackInvitations(db: DbLike, authorId: string, which: "all" | "accounts") {
  db.delete(invitations)
    .where(and(eq(invitations.createdBy, authorId), isNull(invitations.usedAt), which === "accounts" ? ne(invitations.role, "guest") : undefined))
    .run();
}

/** Once the guest's account exists: the page they were invited on is shared with them. */
export function grantInvitedPage(db: Db, inv: Invitation, userId: string) {
  if (inv.role !== "guest" || !inv.pageId) return;
  const role = inv.pageRole ?? "viewer";
  db.insert(pagePermissions)
    .values({ pageId: inv.pageId, userId, role, grantedBy: inv.createdBy })
    .onConflictDoUpdate({ target: [pagePermissions.pageId, pagePermissions.userId], set: { role } })
    .run();
}
