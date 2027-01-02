import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { API_TOKEN_PREFIX, atLeast, TOOL_GROUPS, type AgentAction, type AgentActivity, type ApiToken, type CreateApiTokenInput, type ToolGroup, type UpdateApiTokenInput } from "@whispmind/shared";
import type { Db, DbLike } from "./db/index.js";
import { agentActivity, apiTokens, pages, users } from "./db/schema.js";
import { pageReader } from "./permissions.js";
import { hashToken, newToken } from "./auth/tokens.js";
import { routedPath } from "./http.js";

/** What a request made with a personal token may reach. */
export interface TokenScope {
  tokenId: string;
  /** The token's name, shown on what it changed. */
  name: string;
  workspaceIds: string[];
  readOnly: boolean;
  /** The groups of tools an agent is offered over MCP; none for all. Nothing else goes by them. */
  toolGroups?: ToolGroup[] | null;
  /** Nobody is there to be asked: over MCP, the agent's own word is enough before what can't be undone. */
  unattended?: boolean;
}

// The scope of the token the current request was made with; nothing for the app's own requests.
const storage = new AsyncLocalStorage<TokenScope | undefined>();

/** Runs `fn` with the permission checks limited to a token's scope. */
export function withTokenScope<T>(scope: TokenScope | null, fn: () => T): T {
  return scope ? storage.run(scope, fn) : fn();
}

/**
 * Runs `fn` with the user's own rights, whatever token the request was made with. Only to learn whether something of
 * theirs exists out of the token's reach (so as not to make a second one), never to read or change it for the request;
 * or for work of its own that the request merely woke (an AI run, whose owner may be someone else).
 */
export function withoutTokenScope<T>(fn: () => T): T {
  return storage.run(undefined, fn);
}

export const currentTokenScope = (): TokenScope | undefined => storage.getStore();

// The spaces that a run set up with a token keeps to. Apart from the token's scope, by which much else is decided: such a run is its
// owner's, in their name in the history and the activity log, as any other.
const limits = new AsyncLocalStorage<readonly string[] | undefined>();

/**
 * Runs `fn`, something that was set up earlier, within the spaces that the token reached with which it was set up. Null: a person set it
 * up, and it has all of their rights, also when a run that keeps to some spaces set it off. The requests it makes to the server itself
 * are within them as well.
 */
export function withinSpaces<T>(spaces: readonly string[] | null, fn: () => T): T {
  return limits.run(spaces ?? undefined, fn);
}

/** Whether the current request may reach this space: always, unless made with a token, or by a run, limited to other spaces. */
export function scopeAllows(workspaceId: string): boolean {
  return [storage.getStore()?.workspaceIds, limits.getStore()].every((spaces) => !spaces || spaces.includes(workspaceId));
}

/**
 * The spaces that what is set up now, to run later, has to keep to: those of the token, or of the run that sets it up. Null in the app,
 * for all that the person reaches. `kept`: those that what is copied kept to.
 */
export function spacesForLater(kept: readonly string[] | null = null): string[] | null {
  const lists = [storage.getStore()?.workspaceIds, limits.getStore(), kept].filter((spaces) => !!spaces);
  return lists.length ? [...new Set(lists[0])].filter((id) => lists.every((spaces) => spaces!.includes(id))) : null;
}

const toApiToken = (r: typeof apiTokens.$inferSelect): ApiToken => ({
  id: r.id,
  name: r.name,
  prefix: r.prefix,
  workspaceIds: r.workspaceIds,
  readOnly: r.readOnly,
  toolGroups: r.toolGroups,
  unattended: r.unattended,
  app: r.clientId !== null,
  // One that registered has an id of ours.
  ...(r.clientId?.startsWith("https://") ? { appHost: new URL(r.clientId).host } : {}),
  expiresAt: r.expiresAt?.toISOString() ?? null,
  lastUsedAt: r.lastUsedAt?.toISOString() ?? null,
  createdAt: r.createdAt.toISOString(),
});

export function listApiTokens(db: Db, userId: string): ApiToken[] {
  return db.select().from(apiTokens).where(eq(apiTokens.userId, userId)).orderBy(desc(apiTokens.createdAt)).all().map(toApiToken);
}

/** The groups of tools as they are kept: none for all of them, and for a token that only reads, which has few tools. */
export const groupsKept = (groups: readonly ToolGroup[] | null | undefined, readOnly: boolean): ToolGroup[] | null =>
  !groups || readOnly || TOOL_GROUPS.every((group) => groups.includes(group)) ? null : TOOL_GROUPS.filter((group) => groups.includes(group));

/** Changes what an agent is offered with a token, and whether the person is asked; null when the user has no such token. */
export function changeApiToken(db: Db, userId: string, id: string, { toolGroups, unattended }: UpdateApiTokenInput): ApiToken | null {
  const own = and(eq(apiTokens.id, id), eq(apiTokens.userId, userId));
  const token = db.select().from(apiTokens).where(own).get();
  const row =
    token &&
    db
      .update(apiTokens)
      .set({ toolGroups: toolGroups === undefined ? token.toolGroups : groupsKept(toolGroups, token.readOnly), unattended: unattended ?? token.unattended })
      .where(own)
      .returning()
      .get();
  return row ? toApiToken(row) : null;
}

/** Makes a token; the value returned is the only time it is seen. */
export function createApiToken(db: Db, userId: string, input: CreateApiTokenInput): { token: string; apiToken: ApiToken } {
  const token = API_TOKEN_PREFIX + newToken();
  const row = db
    .insert(apiTokens)
    .values({
      id: randomUUID(),
      userId,
      name: input.name,
      tokenHash: hashToken(token),
      prefix: token.slice(0, API_TOKEN_PREFIX.length + 6),
      workspaceIds: [...new Set(input.workspaceIds)],
      readOnly: input.readOnly,
      toolGroups: groupsKept(input.toolGroups, input.readOnly),
      expiresAt: input.expiresInDays ? new Date(Date.now() + input.expiresInDays * 86_400_000) : null,
    })
    .returning()
    .get();
  return { token, apiToken: toApiToken(row) };
}

export function deleteApiToken(db: Db, userId: string, id: string): boolean {
  return (
    db
      .delete(apiTokens)
      .where(and(eq(apiTokens.id, id), eq(apiTokens.userId, userId)))
      .run().changes > 0
  );
}

/** The user and scope of a token, and the app it was given to, if any; null when it is unknown, expired, or its user disabled. */
export function findTokenUser(db: Db, token: string, now = new Date()) {
  if (!token.startsWith(API_TOKEN_PREFIX)) return null;
  const row = db
    .select({ t: apiTokens, user: users })
    .from(apiTokens)
    .innerJoin(users, eq(users.id, apiTokens.userId))
    .where(eq(apiTokens.tokenHash, hashToken(token)))
    .get();
  if (!row || row.user.disabled || (row.t.expiresAt && row.t.expiresAt <= now)) return null;
  // Written at most once a minute.
  if (!row.t.lastUsedAt || now.getTime() - row.t.lastUsedAt.getTime() > 60_000) {
    db.update(apiTokens).set({ lastUsedAt: now }).where(eq(apiTokens.id, row.t.id)).run();
  }
  return { user: row.user, scope: scopeOf(row.t), clientId: row.t.clientId };
}

const scopeOf = (r: typeof apiTokens.$inferSelect): TokenScope => ({ tokenId: r.id, name: r.name, workspaceIds: r.workspaceIds, readOnly: r.readOnly, toolGroups: r.toolGroups, unattended: r.unattended });

/** What a token may reach, for a request that carries an address it was given instead of the token itself (upload-urls.ts). */
export function tokenScopeById(db: Db, id: string): TokenScope | null {
  const row = db.select().from(apiTokens).where(eq(apiTokens.id, id)).get();
  return row ? scopeOf(row) : null;
}

// What a token can do: work with pages, databases, files, comments, to-dos, recurring templates, daily notes, templates and search, and
// set reminders for its own person, whom alone they tell. Not: the account, sharing, public links,
// deleting pages for good on their own routes, administration, other tokens. A sync push does delete pages for good, with any
// token that may write in the space: the desktop app needs it, and the activity log names them (routes/sync.ts). A file
// nothing uses any more can be deleted through its page (DELETE /api/pages/:id/attachments/:attachmentId); not with the app's
// "Delete file" (DELETE /api/attachments/:id), which also takes blocks and cells out of a page, nor renamed
// (PATCH /api/attachments/:id).
const ALLOWED: [methods: string, path: RegExp][] = [
  ["GET", /^\/api\/auth\/me$/],
  // Sync with the desktop app (routes/sync.ts).
  ["GET", /^\/api\/sync\/[^/]+\/changes$/],
  ["POST", /^\/api\/sync\/[^/]+\/push$/],
  ["PUT", /^\/api\/sync\/[^/]+\/attachments\/[^/]+$/],
  ["GET", /^\/api\/users$/],
  ["GET", /^\/api\/workspaces$/],
  ["GET", /^\/api\/workspaces\/[^/]+\/(pages|trash)$/],
  ["GET", /^\/api\/search$/],
  ["GET", /^\/api\/attachments\/[^/]+(\/text)?$/],
  ["GET POST", /^\/api\/pages\/[^/]+\/attachments$/],
  ["DELETE", /^\/api\/pages\/[^/]+\/attachments\/[^/]+$/],
  ["POST", /^\/api\/pages\/[^/]+\/upload-urls$/],
  ["GET POST", /^\/api\/pages$/],
  ["GET PATCH DELETE", /^\/api\/pages\/(?!shared$)[^/]+$/],
  ["GET PUT POST", /^\/api\/pages\/[^/]+\/content$/],
  ["PUT", /^\/api\/pages\/[^/]+\/section$/],
  ["GET POST", /^\/api\/pages\/[^/]+\/linked-database-views$/],
  ["GET POST PATCH", /^\/api\/pages\/[^/]+\/dashboard-widgets$/],
  ["GET POST PATCH", /^\/api\/pages\/[^/]+\/map-blocks$/],
  ["POST", /^\/api\/pages\/[^/]+\/blocks\/delete$/],
  ["GET POST PATCH", /^\/api\/pages\/[^/]+\/dashboard-layout$/],
  ["POST PATCH", /^\/api\/pages\/[^/]+\/linked-database-views\/tabs$/],
  ["POST", /^\/api\/pages\/[^/]+\/(move|restore|apply-template|duplicate)$/],
  ["GET", /^\/api\/pages\/[^/]+\/(backlinks|history(\/[^/]+)?)$/],
  ["GET POST", /^\/api\/pages\/[^/]+\/comments$/],
  ["POST", /^\/api\/comments\/threads\/[^/]+\/(replies|resolve)$/],
  // A comment by its id; "notifications" (the user's own, from every space) stays out of a token's reach.
  ["PATCH DELETE", /^\/api\/comments\/(?!notifications$)[^/]+$/],
  ["GET", /^\/api\/tasks$/],
  ["POST", /^\/api\/tasks\/check$/],
  // The person's own reminders: those there are, a new one, and done. Changing, deleting and putting off stay in the app, and so
  // do the devices that get them.
  ["GET POST", /^\/api\/reminders$/],
  ["POST", /^\/api\/reminders\/[^/]+\/dismiss$/],
  ["GET PUT DELETE", /^\/api\/pages\/[^/]+\/recurrence$/],
  ["PUT DELETE", /^\/api\/automations\/[^/]+$/],
  ["POST", /^\/api\/automations\/[^/]+\/enabled$/],
  ["GET", /^\/api\/icons$/],
  // The fonts a page chooses from, daily notes (not the template they start from) and the template gallery (not
  // sharing a template with the server, template files or its administration).
  ["GET", /^\/api\/fonts$/],
  ["GET", /^\/api\/journal$/],
  ["POST", /^\/api\/journal\/day$/],
  ["GET", /^\/api\/gallery$/],
  ["POST", /^\/api\/gallery\/use$/],
  // The inbox is in the personal space: its routes check that the token reaches it.
  ["GET POST", /^\/api\/inbox$/],
  ["POST", /^\/api\/pages\/[^/]+\/history\/[^/]+\/restore$/],
  ["GET POST", /^\/api\/databases$/],
  ["GET POST PUT PATCH DELETE", /^\/api\/databases\/[^/]+(\/.*)?$/],
];
// Reading with a request body: allowed to read-only tokens.
const READS = [/^\/api\/databases\/[^/]+\/query$/, /^\/api\/databases\/[^/]+\/bulk-receipts\/status$/, /^\/api\/databases\/[^/]+\/properties\/[^/]+\/convert\/preview$/, /^\/api\/databases\/[^/]+\/export-urls$/];

/** Why a token can't make this request, or null when it can. */
export function tokenRefusal(scope: TokenScope, method: string, url: string): "not_allowed" | "read_only" | null {
  const path = routedPath(url);
  const m = method === "HEAD" ? "GET" : method;
  // A database's public form is a public link, like a page's: tokens can't make, read or remove it.
  if (/^\/api\/databases\/[^/]+\/form\/?$/.test(path)) return "not_allowed";
  if (/^\/api\/databases\/[^/]+\/views\/[^/]+\/rows\/[^/]+\/preview\/?$/.test(path)) return "not_allowed";
  // The app's own changes of the rows ticked in a table: tokens have their bulk changes with receipts. A template brings buttons and
  // words of whoever wrote it, which have rules of their own where nobody looks.
  if (/^\/api\/databases\/[^/]+\/rows\/(update|apply-template)\/?$/.test(path)) return "not_allowed";
  // What a database block of the editor becomes: a program writes the rows into a page as it likes.
  if (/^\/api\/databases\/[^/]+\/simple-table\/?$/.test(path)) return "not_allowed";
  if (path === "/api/admin/bulk-receipts" || path.startsWith("/api/admin/bulk-receipts/")) return "not_allowed";
  if (/^\/api\/databases\/[^/]+\/bulk-operation-ids\/?$/.test(path) && m !== "POST") return "not_allowed";
  if (/^\/api\/databases\/[^/]+\/bulk-receipt-capacity\/?$/.test(path) && m !== "GET") return "not_allowed";
  if (!ALLOWED.some(([methods, re]) => methods.split(" ").includes(m) && re.test(path))) return "not_allowed";
  if (scope.readOnly && m !== "GET" && !READS.some((re) => re.test(path))) return "read_only";
  // The trash names what may be restored, which a token that only reads can't do.
  if (scope.readOnly && /^\/api\/workspaces\/[^/]+\/trash$/.test(path)) return "read_only";
  return null;
}

// What a change made with a token is, by method and route.
const ACTIONS: Record<string, AgentAction> = {
  "POST /api/pages": "page.create",
  "PATCH /api/pages/:id": "page.update",
  "DELETE /api/pages/:id": "page.trash",
  "POST /api/pages/:id/duplicate": "page.create",
  "POST /api/pages/:id/move": "page.move",
  "POST /api/pages/:id/restore": "page.restore",
  "POST /api/pages/:id/take-back/trash": "page.trash",
  "POST /api/pages/:id/take-back/restore": "page.restore",
  "POST /api/pages/:id/apply-template": "page.template",
  "POST /api/journal/day": "page.create",
  "POST /api/inbox": "page.create",
  "POST /api/gallery/use": "page.template",
  "POST /api/pages/:id/history/:versionId/restore": "page.restoreVersion",
  "PUT /api/pages/:id/content": "content.replace",
  "PUT /api/pages/:id/section": "content.replace",
  "POST /api/pages/:id/content": "content.append",
  "POST /api/pages/:id/linked-database-views": "content.append",
  "POST /api/pages/:id/dashboard-widgets": "content.append",
  "POST /api/pages/:id/dashboard-layout": "content.append",
  "PATCH /api/pages/:id/dashboard-layout": "page.update",
  "PATCH /api/pages/:id/dashboard-widgets": "page.update",
  "POST /api/pages/:id/map-blocks": "content.append",
  "PATCH /api/pages/:id/map-blocks": "page.update",
  "POST /api/pages/:id/blocks/delete": "content.replace",
  "POST /api/pages/:id/blocks/take-back": "content.replace",
  "POST /api/pages/:id/linked-database-views/tabs": "database.update",
  "PATCH /api/pages/:id/linked-database-views/tabs": "database.update",
  "POST /api/pages/:id/attachments": "file.upload",
  "DELETE /api/pages/:id/attachments/:attachmentId": "file.delete",
  "POST /api/pages/:pageId/comments": "comment.add",
  "POST /api/comments/threads/:threadId/replies": "comment.add",
  "POST /api/comments/threads/:threadId/resolve": "comment.resolve",
  "PATCH /api/comments/:id": "comment.update",
  "DELETE /api/comments/:id": "comment.delete",
  "POST /api/tasks/check": "task.check",
  "POST /api/reminders": "reminder.add",
  "POST /api/reminders/:id/dismiss": "reminder.done",
  "PUT /api/pages/:id/recurrence": "recurrence.set",
  "DELETE /api/pages/:id/recurrence": "recurrence.remove",
  "POST /api/databases": "database.create",
  "POST /api/databases/import": "database.create",
  "POST /api/databases/:id/rows": "row.create",
  "PATCH /api/databases/:id/rows/:rowId": "row.update",
  "POST /api/databases/:id/rows/:rowId/duplicate": "row.create",
  "POST /api/databases/:id/rows/:rowId/move": "row.update",
  "POST /api/databases/:id/templates": "row.create",
  "POST /api/databases/:id/rows/delete": "row.trash",
  "PUT /api/automations/:id": "database.update",
  "DELETE /api/automations/:id": "database.update",
  "POST /api/automations/:id/enabled": "database.update",
};

/**
 * What a successful request made with a token changed, or null when it only read. Image and cover imports record each
 * row they changed themselves (image-import.ts).
 */
export function agentAction(method: string, route: string | undefined): AgentAction | null {
  if (!route || method === "GET" || method === "HEAD" || route === "/api/databases/:id/image-imports" || route === "/api/databases/:id/cover-imports" || route === "/api/databases/:id/query" || route === "/api/databases/:id/rows/match" || route === "/api/databases/:id/properties/:propId/convert/preview" || route === "/api/databases/:id/bulk-receipts/status" || route === "/api/databases/:id/export-urls") return null;
  return ACTIONS[`${method} ${route}`] ?? (route.startsWith("/api/databases/") ? "database.update" : null);
}

/** Latest first, as they were recorded: not by date, which goes back when the server's clock is corrected. */
const latestActivity = desc(sql`${agentActivity}.rowid`);

/** How many changes made with a user's tokens are kept, and shown. */
const ACTIVITY_KEPT = 1000;

export function recordActivity(db: DbLike, entry: { userId: string; agent: string; action: AgentAction; pageId: string | null }) {
  db.insert(agentActivity).values({ id: randomUUID(), ...entry }).run();
  const old = db
    .select({ id: agentActivity.id })
    .from(agentActivity)
    .where(eq(agentActivity.userId, entry.userId))
    .orderBy(latestActivity)
    .limit(ACTIVITY_KEPT)
    .offset(ACTIVITY_KEPT)
    .all();
  if (old.length)
    db.delete(agentActivity)
      .where(inArray(agentActivity.id, old.map((r) => r.id)))
      .run();
}

export function listActivity(db: Db, userId: string, limit = ACTIVITY_KEPT): AgentActivity[] {
  const rows = db.select().from(agentActivity).where(eq(agentActivity.userId, userId)).orderBy(latestActivity).limit(limit).all();
  const ids = [...new Set(rows.flatMap((r) => (r.pageId ? [r.pageId] : [])))];
  const reader = pageReader(db, userId);
  const found = new Map(
    ids.length
      ? db
          .select({ id: pages.id, title: pages.title, icon: pages.icon })
          .from(pages)
          .where(inArray(pages.id, ids))
          .all()
          .filter((p) => atLeast(reader.role(p.id), "viewer"))
          .map((p) => [p.id, p])
      : [],
  );
  return rows.map((r) => ({
    id: r.id,
    agent: r.agent,
    action: r.action as AgentAction,
    pageId: r.pageId,
    pageTitle: r.pageId ? (found.get(r.pageId)?.title ?? null) : null,
    pageIcon: r.pageId ? (found.get(r.pageId)?.icon ?? null) : null,
    createdAt: r.createdAt.toISOString(),
  }));
}
