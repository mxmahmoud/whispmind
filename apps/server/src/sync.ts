import type { CoverCredit, PropertiesDisplay } from "@whispmind/shared";
/**
 * Sync of a space between two Whispmind servers: the desktop app's local server and a Whispmind server.
 *
 * Every change of a page, a database column or a view is recorded in `sync_changes` by SQLite triggers (migration
 * 0034), which also stamp when each field changed (`field_clock`, `sync_clock`). A peer pulls what changed since
 * its last pull (`changesSince`) and pushes what changed on its side (`applyChanges`):
 *
 * - page content is a Yjs document: both sides' updates are merged. What was written on either side is then on both, and what was
 *   deleted on either is gone on both, also when nothing else changed (see bringsContent). The page's history keeps what goes (see
 *   takeContent);
 * - every other field of a page, and each cell of a row ("p:<property id>"), is kept from whichever side changed it
 *   last;
 * - columns and views are kept whole from the side that changed them last, and stay in their database. A column
 *   renamed on one side is renamed in the steps of the other side's automations and button columns too;
 * - a page, column or view deleted for good on one side is deleted on the other;
 * - attached files are added, renamed or deleted: the file itself never changes, and is fetched apart (`fetchFile`, or
 *   uploaded before a push, which takes only what its own person sent to that space, and only under an id that nobody else
 *   brought first: files-ahead.ts); a name is kept from the side that renamed the file last;
 * - comment threads and comments are kept whole from the side that changed them last. On a server, a push can only
 *   add, change or delete its own comments;
 * - on a server, a push never adds or changes a button column's steps that notify people (see pushedButton), nor sets up
 *   a column in the ways that refusedColumn names;
 * - where blocks went that left a page goes along with that page, so that links to them lead on everywhere (see takeMoves in block-links.ts);
 * - a view with a condition that names a row is left out where that row is of another space (see identityViewTravels), and a push never
 *   writes over one that it couldn't have been sent;
 * - no page is put below itself: a parent from which the way up leads back to the page is left out, whichever side it comes from. A
 *   new page is then stored at the top of the space (see findCircles);
 * - on a server, a pushed page stays in the space it is pushed to: with a parent in another space, the page or the move is left
 *   out (see placeOf). A parent that isn't there yet may come with a later push. Until then its id belongs to the space whose
 *   pages name it: no other space can come to wait for it (see mayWaitFor), and a page with that id is added to another space only
 *   by somebody who may push into the one that waits (see isTaken), whose pages are then let go of (see letGoOfOthers). Who
 *   pushes a page or its deletion is who made or deleted it, and what is deleted for good is reported, for the activity log;
 * - on a server, no push changes a page of a space that its person may not push into, with one exception: when it puts a page in
 *   the trash, restores it or deletes it for good, pages of other spaces that an earlier version left below that page lose their
 *   parent, whoever pushes (see letGoOfOtherSpaces in pages.ts). They would go along with it otherwise.
 *
 * People are sent along with the changes that name them (`users`): the desktop app creates a disabled account for
 * each one it doesn't know, so that comments keep their author.
 *
 * Changes applied from a peer are recorded with its id as `origin`, so they aren't sent back to it.
 */
import { randomBytes } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { atLeast, hasRelationIdentityFilters, renamedFilename, type ButtonStep, type PageRole } from "@whispmind/shared";
import { noteHands } from "./ai-made.js";
import { withoutTokenScope } from "./api-tokens.js";
import { movesFrom, takeMoves, type BlockMove } from "./block-links.js";
import { canonical } from "./canonical.js";
import { isOtherSide, relationTargetRole, typeChangeRefusal } from "./column-rules.js";
import { inTree, letGoOfOtherSpaces } from "./pages.js";
import { CAN_CREATE_ROOT_PAGES, getPageRole, getWorkspaceRole } from "./permissions.js";
import { identitySyncUnavailable, mayPushIdentityView } from "./relation-identity-sync.js";
import * as Y from "yjs";
import { and, eq, gt, inArray, ne, sql } from "drizzle-orm";
import { fileStore, keepFiles, removeStoredFile } from "./files.js";
import { noteNamedFiles, takeFilesAhead, type NameOf } from "./files-ahead.js";
import { hashPassword } from "./auth/password.js";
import { recordSnapshot } from "./history.js";
import type { Collab } from "./collab.js";
import { BLOCK_TYPES, CONTENT_FIELD, editContent, encodeContent, yDocToProsemirrorJSON, type ProseMirrorNode } from "./collab.js";
import type { Db, DbLike } from "./db/index.js";
import { attachments, commentThreads, comments, databaseProperties, databaseViews, pages, syncChanges, syncLinks, syncState, users } from "./db/schema.js";
import { renameStepReferences } from "./property-conversion.js";

/** The fields of a page kept from the side that changed them last, as named in `field_clock`. */
export const PAGE_FIELDS = [
  "parentId",
  "kind",
  "title",
  "icon",
  "fullWidth",
  "cover",
  "coverPosition",
  "position",
  "deletedAt",
  "deletedBy",
  "template",
  "defaultTemplateId",
  "locked",
  "description",
  "font",
  "propertiesDisplay",
  "compact",
] as const;
type PageField = (typeof PAGE_FIELDS)[number];

export interface SyncPage {
  id: string;
  workspaceId: string;
  parentId: string | null;
  kind: "page" | "database" | "row" | "block";
  title: string;
  icon: string | null;
  fullWidth: boolean;
  cover: string | null;
  coverPosition: number;
  position: number;
  createdBy: string | null;
  createdAt: number;
  deletedAt: number | null;
  deletedBy: string | null;
  props: Record<string, unknown> | null;
  template: boolean;
  defaultTemplateId: string | null;
  /** Absent from peers older than the lock. */
  locked?: boolean;
  /** Absent from peers older than database descriptions. */
  description?: string;
  /** Absent from peers older than page fonts. */
  font?: string | null;
  /** Absent from peers older than hiding page properties. */
  propertiesDisplay?: PropertiesDisplay | null;
  /** Absent from peers older than compact pages. */
  compact?: boolean;
  /** Travels with `cover` (same clock). Absent from peers older than cover search. */
  coverCredit?: CoverCredit | null;
  fieldClock: Record<string, number>;
  /** The Yjs document, base64. */
  content: string | null;
  /** The blocks that went from it to other pages of the space. Absent where there are none, and from peers older than moved blocks. */
  moved?: BlockMove[];
}

export interface SyncColumn {
  id: string;
  databaseId: string;
  name: string;
  type: string;
  config: Record<string, unknown>;
  position: number;
  createdAt: number;
  syncClock: number;
  /** Views of a linked view: the page showing it, and its block there. */
  ownerPageId?: string | null;
  ownerBlockId?: string | null;
}

export interface SyncAttachment {
  id: string;
  pageId: string;
  filename: string;
  mimeType: string;
  size: number;
  createdBy: string | null;
  createdAt: number;
  /** When the file was last renamed, 0 if never. Absent from peers older than renaming. */
  syncClock?: number;
}

export interface SyncThread {
  id: string;
  pageId: string;
  anchorStart: string | null;
  anchorEnd: string | null;
  quote: string;
  resolvedAt: number | null;
  resolvedBy: string | null;
  /** The app or agent that resolved it. Absent from older peers. */
  resolvedAgent?: string | null;
  createdAt: number;
  syncClock: number;
}

export interface SyncComment {
  id: string;
  threadId: string;
  authorId: string;
  body: string;
  /** The app or agent that wrote the text. Absent from older peers. */
  agent?: string | null;
  editedAt: number | null;
  createdAt: number;
  syncClock: number;
}

/** Someone named by the changes (author of a page or a comment…). */
export interface SyncUser {
  id: string;
  name: string;
}

export type SyncEntity = "page" | "property" | "view" | "attachment" | "thread" | "comment";

export type SyncChange =
  | { entity: "page"; id: string; deleted?: false; data: SyncPage }
  | { entity: "property" | "view"; id: string; deleted?: false; data: SyncColumn }
  | { entity: "attachment"; id: string; deleted?: false; data: SyncAttachment }
  | { entity: "thread"; id: string; deleted?: false; data: SyncThread }
  | { entity: "comment"; id: string; deleted?: false; data: SyncComment }
  | { entity: SyncEntity; id: string; deleted: true };

/** The ids of people a change names. */
export function usersOf(c: SyncChange): (string | null)[] {
  if (c.deleted) return [];
  switch (c.entity) {
    case "page":
      return [c.data.createdBy, c.data.deletedBy];
    case "attachment":
      return [c.data.createdBy];
    case "thread":
      return [c.data.resolvedBy];
    case "comment":
      return [c.data.authorId];
    default:
      return [];
  }
}

/**
 * The same changes with one person's id replaced by another (the desktop app's account and the account it has on
 * the server are the same person), mentions in comments included.
 */
export function renameUser(changes: SyncChange[], from: string, to: string): SyncChange[] {
  const swap = <T extends string | null>(id: T): T => (id === from ? (to as T) : id);
  return changes.map((c): SyncChange => {
    if (c.deleted) return c;
    switch (c.entity) {
      case "page":
        return { ...c, data: { ...c.data, createdBy: swap(c.data.createdBy), deletedBy: swap(c.data.deletedBy) } };
      case "attachment":
        return { ...c, data: { ...c.data, createdBy: swap(c.data.createdBy) } };
      case "thread":
        return { ...c, data: { ...c.data, resolvedBy: swap(c.data.resolvedBy) } };
      case "comment":
        return { ...c, data: { ...c.data, authorId: swap(c.data.authorId), body: c.data.body.split(`<@${from}>`).join(`<@${to}>`) } };
      default:
        return c;
    }
  });
}

/** The last change recorded, to start pulling from. */
export function currentSeq(db: Db): number {
  return (
    db
      .select({ seq: sql<number>`coalesce(max(${syncChanges.seq}), 0)` })
      .from(syncChanges)
      .get()?.seq ?? 0
  );
}

const toSyncPage = (r: typeof pages.$inferSelect): SyncPage => ({
  id: r.id,
  workspaceId: r.workspaceId,
  parentId: r.parentId,
  kind: r.kind,
  title: r.title,
  icon: r.icon,
  description: r.description,
  font: r.font,
  propertiesDisplay: r.propertiesDisplay,
  compact: r.compact,
  fullWidth: r.fullWidth,
  cover: r.cover,
  coverPosition: r.coverPosition,
  coverCredit: r.coverCredit ?? null,
  position: r.position,
  createdBy: r.createdBy,
  createdAt: r.createdAt.getTime(),
  deletedAt: r.deletedAt?.getTime() ?? null,
  deletedBy: r.deletedBy,
  props: r.props ?? null,
  template: r.template,
  defaultTemplateId: r.defaultTemplateId,
  locked: r.locked,
  fieldClock: r.fieldClock ?? {},
  content: r.contentState ? Buffer.from(r.contentState).toString("base64") : null,
});

const toSyncColumn = (r: typeof databaseProperties.$inferSelect | typeof databaseViews.$inferSelect): SyncColumn => ({
  id: r.id,
  databaseId: r.databaseId,
  name: r.name,
  type: r.type,
  config: r.config,
  position: r.position,
  createdAt: r.createdAt.getTime(),
  syncClock: r.syncClock,
  ...("ownerPageId" in r && r.ownerPageId ? { ownerPageId: r.ownerPageId, ownerBlockId: r.ownerBlockId } : {}),
});

const ms = (d: Date | null) => d?.getTime() ?? null;

const toSyncAttachment = (r: typeof attachments.$inferSelect): SyncAttachment => ({
  id: r.id,
  pageId: r.pageId,
  filename: r.filename,
  mimeType: r.mimeType,
  size: r.size,
  createdBy: r.createdBy,
  createdAt: r.createdAt.getTime(),
  syncClock: r.syncClock,
});

const toSyncThread = (r: typeof commentThreads.$inferSelect): SyncThread => ({
  id: r.id,
  pageId: r.pageId,
  anchorStart: r.anchorStart,
  anchorEnd: r.anchorEnd,
  quote: r.quote,
  resolvedAt: ms(r.resolvedAt),
  resolvedBy: r.resolvedBy,
  resolvedAgent: r.resolvedAgent,
  createdAt: r.createdAt.getTime(),
  syncClock: r.syncClock,
});

const toSyncComment = (r: typeof comments.$inferSelect): SyncComment => ({
  id: r.id,
  threadId: r.threadId,
  authorId: r.authorId,
  body: r.body,
  agent: r.agent,
  editedAt: ms(r.editedAt),
  createdAt: r.createdAt.getTime(),
  syncClock: r.syncClock,
});

/** The texts of one answer, in bytes as they are stored: with all of 200 long pages in memory at once, a small server runs out of it. */
export const BATCH_TEXTS = 8 * 1024 * 1024;

/**
 * What changed in a space after `since`, as the objects are now (or their deletion), oldest change first.
 * Changes applied from `peer` are left out. `seq` is where the next pull starts; `more` says it should come at once: there are at most
 * `limit` objects in one answer, and texts of BATCH_TEXTS, or one longer text.
 * With `entity`, only the changes of objects of that kind.
 */
export function changesSince(
  db: Db,
  workspaceId: string,
  since: number,
  peer: string | null,
  limit = 200,
  entity?: SyncEntity,
): { seq: number; more: boolean; changes: SyncChange[]; users: SyncUser[] } {
  const rows = db
    .select()
    .from(syncChanges)
    .where(and(eq(syncChanges.workspaceId, workspaceId), gt(syncChanges.seq, since), entity && eq(syncChanges.entity, entity)))
    .orderBy(syncChanges.seq)
    .limit(limit * 5)
    .all();
  if (!rows.length) return { seq: since, more: false, changes: [], users: [] };
  const lengths = db
    .select({ id: pages.id, bytes: sql<number | null>`length(${pages.contentState})` })
    .from(pages)
    .where(inArray(pages.id, [...new Set(rows.flatMap((r) => (r.entity === "page" ? [r.entityId] : [])))]))
    .all();
  const lengthOf = new Map(lengths.map(({ id, bytes }) => [`page:${id}`, bytes ?? 0]));
  let texts = 0;
  // Each object once; one only changed by the peer itself (its own changes coming back) stays out.
  const latest = new Map<string, (typeof rows)[number]>();
  const fromOthers = new Set<string>();
  let seq = since;
  for (const r of rows) {
    const key = `${r.entity}:${r.entityId}`;
    if (latest.size >= limit && !latest.has(key)) break;
    if ((!peer || r.origin !== peer) && !fromOthers.has(key)) {
      const bytes = lengthOf.get(key) ?? 0;
      if (texts && texts + bytes > BATCH_TEXTS) break;
      texts += bytes;
      fromOthers.add(key);
    }
    seq = r.seq;
    latest.set(key, r);
  }
  const more = seq < rows[rows.length - 1].seq || rows.length === limit * 5;
  const wanted = [...latest.entries()].filter(([key]) => fromOthers.has(key)).map(([, r]) => r);
  const ids = (entity: string) => wanted.filter((r) => r.entity === entity).map((r) => r.entityId);
  const pageRows = new Map(
    ids("page").length
      ? db
          .select()
          .from(pages)
          .where(inArray(pages.id, ids("page")))
          .all()
          .map((r) => [r.id, r])
      : [],
  );
  const propRows = new Map(
    ids("property").length
      ? db
          .select()
          .from(databaseProperties)
          .where(inArray(databaseProperties.id, ids("property")))
          .all()
          .map((r) => [r.id, r])
      : [],
  );
  const viewRows = new Map(
    ids("view").length
      ? db
          .select()
          .from(databaseViews)
          .where(inArray(databaseViews.id, ids("view")))
          .all()
          .map((r) => [r.id, r])
      : [],
  );
  // Attachments and threads belong to a page, comments to a thread: they count only while it is in this space.
  const attachmentRows = new Map(
    ids("attachment").length
      ? db
          .select({ a: attachments })
          .from(attachments)
          .innerJoin(pages, eq(pages.id, attachments.pageId))
          .where(and(inArray(attachments.id, ids("attachment")), eq(pages.workspaceId, workspaceId)))
          .all()
          .map((r) => [r.a.id, r.a])
      : [],
  );
  const threadRows = new Map(
    ids("thread").length
      ? db
          .select({ t: commentThreads })
          .from(commentThreads)
          .innerJoin(pages, eq(pages.id, commentThreads.pageId))
          .where(and(inArray(commentThreads.id, ids("thread")), eq(pages.workspaceId, workspaceId)))
          .all()
          .map((r) => [r.t.id, r.t])
      : [],
  );
  const commentRows = new Map(
    ids("comment").length
      ? db
          .select({ c: comments })
          .from(comments)
          .innerJoin(commentThreads, eq(commentThreads.id, comments.threadId))
          .innerJoin(pages, eq(pages.id, commentThreads.pageId))
          .where(and(inArray(comments.id, ids("comment")), eq(pages.workspaceId, workspaceId)))
          .all()
          .map((r) => [r.c.id, r.c])
      : [],
  );
  const moves = movesFrom(db, ids("page"), workspaceId);
  const changes: SyncChange[] = [];
  for (const r of wanted) {
    if (r.entity === "attachment" || r.entity === "thread" || r.entity === "comment") {
      const id = r.entityId;
      const a = r.entity === "attachment" ? attachmentRows.get(id) : undefined;
      const t = r.entity === "thread" ? threadRows.get(id) : undefined;
      const c = r.entity === "comment" ? commentRows.get(id) : undefined;
      if (a) changes.push({ entity: "attachment", id, data: toSyncAttachment(a) });
      else if (t) changes.push({ entity: "thread", id, data: toSyncThread(t) });
      else if (c) changes.push({ entity: "comment", id, data: toSyncComment(c) });
      else changes.push({ entity: r.entity, id, deleted: true });
    } else if (r.entity === "page") {
      const row = pageRows.get(r.entityId);
      // Moved to another space: gone from this one.
      if (row && row.workspaceId === workspaceId) changes.push({ entity: "page", id: r.entityId, data: { ...toSyncPage(row), ...(moves.has(row.id) ? { moved: moves.get(row.id) } : {}) } });
      else changes.push({ entity: "page", id: r.entityId, deleted: true });
    } else {
      const row = (r.entity === "property" ? propRows : viewRows).get(r.entityId);
      if (row) changes.push({ entity: r.entity, id: r.entityId, data: toSyncColumn(row) });
      else changes.push({ entity: r.entity, id: r.entityId, deleted: true });
    }
  }
  const named = [...new Set(changes.flatMap(usersOf).filter((u): u is string => !!u))];
  const people = named.length ? db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, named)).all() : [];
  return { seq, more, changes, users: people };
}

/** Runs `fn` with the changes it makes recorded as `peer`'s, and their clocks kept as given. */
function asPeer<T>(db: Db, peer: string, fn: () => T): T {
  db.insert(syncState)
    .values({ key: "applying", value: peer })
    .onConflictDoUpdate({ target: syncState.key, set: { value: peer } })
    .run();
  try {
    return fn();
  } finally {
    db.update(syncState).set({ value: null }).where(eq(syncState.key, "applying")).run();
  }
}

/** Whether a number is a time that a date can hold. A push written by hand may send a larger one. */
const isTime = (ms: number) => !Number.isNaN(new Date(ms).getTime());
/** A time that came with a change. One that no date can hold counts as missing, or the whole push would fail: it becomes now. */
const time = (ms: number) => (isTime(ms) ? new Date(ms) : new Date());
const date = (ms: number | null) => (ms === null ? null : time(ms));

/** A user id kept only if that account exists here (the author of a page made elsewhere may not). */
function knownUser(db: Db, id: string | null): string | null {
  if (!id) return null;
  return db.select({ id: users.id }).from(users).where(eq(users.id, id)).get() ? id : null;
}

/**
 * A column's settings as pushed to a server, with its button steps that notify people held to the ones the column has
 * here. Steps that notify people are set up in the app by a member (checkNotifySteps refuses them with an API token),
 * and a push is made with a token: the desktop app's, but any token that may write in the space can push. So a push
 * neither adds nor changes one:
 * - a pushed notify step that the column has here, as it is, stays where the push puts it;
 * - one that differs (changed on the computer, or added there) takes back, in its place, the next notify step here
 *   that no pushed one is the same as, or is left out when none is left. A step changed on the computer keeps its
 *   version here, and one added there stays there: it is set up in the web app.
 * Notify steps here that the push no longer has are removed, as a token may do through the API.
 */
function pushedButton(config: Record<string, unknown>, stored: unknown): Record<string, unknown> {
  const stepsOf = (c: unknown): Partial<ButtonStep>[] | null => {
    const steps = (c as { button?: { steps?: unknown } } | null | undefined)?.button?.steps;
    return Array.isArray(steps) ? (steps as Partial<ButtonStep>[]) : null;
  };
  const steps = stepsOf(config);
  if (!steps?.some((s) => s?.type === "notify")) return config;
  const here = (stepsOf(stored) ?? []).filter((s) => s?.type === "notify");
  const hereText = here.map(canonical);
  const free = here.map(() => true);
  // First the pushed notify steps the column has as they are, each matched to one of its own.
  const same = steps.map((s) => {
    if (s?.type !== "notify") return false;
    const text = canonical(s);
    const i = hereText.findIndex((h, j) => free[j] && h === text);
    if (i < 0) return false;
    free[i] = false;
    return true;
  });
  // Then the others, in order, each in place of a notify step of the column that is left.
  const kept: Partial<ButtonStep>[] = [];
  for (const [n, s] of steps.entries()) {
    if (s?.type !== "notify" || same[n]) {
      kept.push(s);
      continue;
    }
    const i = free.indexOf(true);
    if (i < 0) continue;
    free[i] = false;
    kept.push(here[i]!);
  }
  const unchanged = kept.length === steps.length && kept.every((s, n) => s === steps[n]);
  return unchanged ? config : { ...config, button: { ...(config.button as object), steps: kept } };
}

/**
 * Whether a pushed column is left out, for what the app's own column routes would refuse the person who pushes it (not all that
 * they refuse: a locked database, plugin columns, columns that must stay unique and the settings of rollups and formulas aren't
 * looked at):
 * - a stored column doesn't become the title, or one that needs settings of its own, nor the other way round; a database that
 *   has a title column gets no second one;
 * - a relation leads to a database they can read, one they can edit when it is two-way (a value written here is then written
 *   there too), and it stays with that database. Only what is new is asked about: others go on changing the rest of a relation
 *   whose database they can't open;
 * - the other side of a two-way relation is a relation of that database that leads back here, and isn't another column's. One
 *   that isn't there yet comes later, in this push or in one of its own space: until then, nothing is written there (syncTwin).
 *   A relation loses its other side only when that is gone, or when they can edit its database.
 * Neither the lock nor the trash counts for that database: a relation made before its database was locked or removed comes
 * after that news, as pages go first.
 *
 * It is the person's role that counts, also for a database in a space that the token they push with doesn't cover: the desktop
 * app has a token of its own for each space linked by itself, and would lose every relation from one into another. The column
 * holds only the database's id, and reading its rows or linking them through the API still takes a token that covers them.
 * Not a whole boundary: routines and buttons run with all the person's rights (docs/API.md, on automations saved with a
 * token).
 */
function refusedColumn(db: Db, pusher: string, column: SyncColumn, stored: Pick<SyncColumn, "type" | "config"> | undefined): boolean {
  if (stored && typeChangeRefusal(stored.type, column.type)) return true;
  if (!stored && column.type === "title")
    return !!db
      .select({ id: databaseProperties.id })
      .from(databaseProperties)
      .where(and(eq(databaseProperties.databaseId, column.databaseId), eq(databaseProperties.type, "title")))
      .get();
  if (column.type !== "relation") return false;
  const named = (config: Record<string, unknown> | undefined, key: "databaseId" | "twinPropertyId") => config?.[key] || null;
  const [target, twin] = [named(column.config, "databaseId"), named(column.config, "twinPropertyId")];
  const [storedTarget, storedTwin] = [named(stored?.config, "databaseId"), named(stored?.config, "twinPropertyId")];
  if (storedTarget && target !== storedTarget) return true;
  const columnNamed = (id: unknown) => (typeof id === "string" ? db.select().from(databaseProperties).where(eq(databaseProperties.id, id)).get() : undefined);
  if (target === storedTarget) {
    if (twin === storedTwin) return false;
    if (!twin && !isOtherSide({ id: column.id, config: stored!.config }, columnNamed(storedTwin))) return false;
  }
  // One that isn't there is refused like one they can't open: the answer tells nobody which of the two it is.
  if (typeof target !== "string") return true;
  const kind = db.select({ kind: pages.kind }).from(pages).where(eq(pages.id, target)).get()?.kind;
  const role = withoutTokenScope(() => getPageRole(db, pusher, target, { includeTrashed: true }));
  const needed: PageRole = relationTargetRole(!!twin || (target === storedTarget && !!storedTwin));
  if (kind !== "database" || !atLeast(role, needed)) return true;
  if (!twin) return false;
  if (typeof twin !== "string") return true;
  const other = columnNamed(twin);
  if (!other) return false;
  const leadsBack = other.type === "relation" && other.databaseId === target && other.config.databaseId === column.databaseId;
  return !leadsBack || ![null, column.id].includes(named(other.config, "twinPropertyId") as string | null);
}

/** Merges the incoming fields and cells into the page as it is here. Returns the fields to write, or null if nothing changes. */
export function mergePage(
  local: SyncPage,
  incoming: SyncPage,
): {
  fields: Partial<Record<PageField, unknown>>;
  props: Record<string, unknown> | null;
  fieldClock: Record<string, number>;
  coverCredit?: CoverCredit | null;
} | null {
  const clock = { ...local.fieldClock };
  const fields: Partial<Record<PageField, unknown>> = {};
  let changed = false;
  for (const f of PAGE_FIELDS) {
    const theirs = incoming.fieldClock[f] ?? 0;
    if (theirs > (clock[f] ?? 0)) {
      clock[f] = theirs;
      changed = true;
      if (JSON.stringify(local[f]) !== JSON.stringify(incoming[f])) fields[f] = incoming[f];
    }
  }
  let props = local.props ? { ...local.props } : null;
  const keys = new Set([
    ...Object.keys(incoming.fieldClock)
      .filter((k) => k.startsWith("p:"))
      .map((k) => k.slice(2)),
  ]);
  let propsChanged = false;
  for (const k of keys) {
    const theirs = incoming.fieldClock[`p:${k}`] ?? 0;
    if (theirs <= (clock[`p:${k}`] ?? 0)) continue;
    clock[`p:${k}`] = theirs;
    changed = true;
    const inValue = incoming.props && k in incoming.props ? incoming.props[k] : undefined;
    const localValue = props && k in props ? props[k] : undefined;
    if (JSON.stringify(inValue) === JSON.stringify(localValue)) continue;
    props = props ?? {};
    if (inValue === undefined) delete props[k];
    else props[k] = inValue;
    propsChanged = true;
  }
  if (!changed) return null;
  // The credit has no clock of its own: it comes with the cover that won. An older peer sends none: a new cover of
  // theirs has no credit, the same cover keeps its own.
  const coverWon = (incoming.fieldClock.cover ?? 0) > (local.fieldClock.cover ?? 0);
  const credit = incoming.coverCredit !== undefined ? incoming.coverCredit : incoming.cover === local.cover ? (local.coverCredit ?? null) : null;
  const creditChanged = coverWon && JSON.stringify(credit ?? null) !== JSON.stringify(local.coverCredit ?? null);
  return { fields, props: propsChanged ? props : (local.props ?? null), fieldClock: clock, ...(creditChanged ? { coverCredit: credit } : {}) };
}

/** The Yjs state of a page as it comes with a change. */
export const contentOf = (page: Pick<SyncPage, "content">): Uint8Array | null => (page.content ? Buffer.from(page.content, "base64") : null);

/** What a Yjs state holds that a state vector doesn't tell of: the pieces of text past it, and all that is deleted. */
function pastVector(state: Uint8Array, vector: Uint8Array) {
  // Read piece by piece: of a long page, only what is new is kept in memory.
  const { structs, ds: deleted } = Y.decodeUpdate(Y.diffUpdate(state, vector));
  const written = Y.createDeleteSet();
  for (const { id, length: len } of structs.filter((s) => !(s instanceof Y.Skip))) {
    const ranges = written.clients.get(id.client);
    if (ranges) ranges.push({ clock: id.clock, len });
    else written.clients.set(id.client, [{ clock: id.clock, len }]);
  }
  return { written, deleted };
}

type Ranges = ReturnType<typeof Y.createDeleteSet>;
/** Whether these ranges hold all of the others. */
function holds(ranges: Ranges, others: Ranges): boolean {
  const own = Y.mergeDeleteSets([ranges]);
  return Y.equalDeleteSets(own, Y.mergeDeleteSets([own, others]));
}

/**
 * Whether a Yjs state brings something to another one: a text that isn't there, or a deletion. A deletion moves no state vector:
 * versions up to 6.2.2, which compared nothing else, dropped an edit that only deletes. Two sides that took each other's state bring
 * each other nothing any more, so an exchange comes to rest.
 */
export function bringsContent(local: Uint8Array | null, incoming: Uint8Array | null): boolean {
  if (!incoming) return false;
  if (!local) return true;
  if (Buffer.compare(local, incoming) === 0) return false;
  const vector = Y.encodeStateVectorFromUpdate(local);
  const [here, there] = [pastVector(local, vector), pastVector(incoming, vector)];
  return !holds(here.written, there.written) || !holds(here.deleted, there.deleted);
}

/** What a block holds for its reader: its words, or all of it when it has none, as a picture. Null for an empty line, and for a block of blocks. */
const holdingOf = (node: ProseMirrorNode): string | null => {
  if (node.content?.length) return node.content.some((n) => n.type === "text") ? canonical(node.content) : null;
  return node.attrs && !BLOCK_TYPES.has(node.type) ? canonical(node) : null;
};
/** What all the blocks of a page hold. */
function holdingsOf(node: ProseMirrorNode, found = new Set<string>()): Set<string> {
  const holding = holdingOf(node);
  if (holding) found.add(holding);
  for (const n of node.content ?? []) holdingsOf(n, found);
  return found;
}

/**
 * Takes the other side's state into a page's text. When something that is here goes with it, the page's history gets the text as it
 * was before, unless it has one that is a few minutes old, as while people edit.
 *
 * It always does when a whole block goes that the last version doesn't have as it was. Words typed here may have come to a side that
 * had deleted their block already, where nobody saw them, and the state that comes from there doesn't tell: it knows of them. Words
 * that go from a block that stays were deleted by somebody who had them. The same holds for a setting of a block without words, as the
 * caption of a picture, that gives way to one written without knowing of it.
 */
function takeContent(db: Db, pageId: string, doc: Y.Doc, update: Uint8Array): void {
  const blocks = new Map<unknown, ProseMirrorNode>();
  const before = yDocToProsemirrorJSON(doc, CONTENT_FIELD, (element, node) => blocks.set(element, node));
  let gone = false;
  /** The blocks that went, or a part of them that isn't words. */
  const went = new Set<unknown>();
  doc.transact((transaction) => {
    Y.applyUpdate(doc, update);
    Y.iterateDeletedStructs(transaction, transaction.deleteSet, (item) => {
      // What came already deleted was never here.
      if (!(item instanceof Y.Item) || item.id.clock >= (transaction.beforeState.get(item.id.client) ?? 0)) return;
      gone = true;
      const { parent, content, right } = item;
      if (content instanceof Y.ContentType) went.add(content.type).add(parent);
      // A setting names the one that it was written over.
      else if (item.parentSub !== null && right && !Y.compareIDs(right.origin, item.lastId) && !(parent as Y.XmlElement).length) went.add(parent);
    });
  });
  if (!gone) return;
  const force = (last: ProseMirrorNode) => {
    const lost = [...went].flatMap((block) => blocks.get(block) ?? []).flatMap((node) => holdingOf(node) ?? []);
    if (!lost.length) return false;
    const kept = holdingsOf(last, holdingsOf(yDocToProsemirrorJSON(doc)));
    return lost.some((holding) => !kept.has(holding));
  };
  recordSnapshot(db, pageId, { content: before, force });
}

export interface ApplyOptions {
  /** Where attached files are kept. Without it, attachments are left out. */
  dataDir?: string;
  /** Gets an attached file this side doesn't have yet (the desktop app, from the server). */
  fetchFile?: (id: string) => Promise<Buffer | null>;
  /** The people the changes name: those unknown here get a disabled account (the desktop app only). */
  users?: SyncUser[];
  /**
   * Who pushed the changes, on a server: comments other than theirs are left alone, columns are held to their rights, and pages
   * stay in the space.
   */
  pusher?: string;
  /** For a push: the names under which files sent ahead wait. Without it, a push adds no attachments. */
  nameAhead?: NameOf;
  /** Told which pages were deleted for good, once everything is applied. */
  onPagesDeleted?: (deleted: { id: string; title: string }[]) => void;
  /** Whether the peer knows conditions that name a row. Without it, a push of a view that has one, or had one here, is refused as a whole. */
  relationIdentityFilters?: boolean;
  /** The desktop app, applying the server's changes: pages the server moved between two synced spaces follow. */
  followMoves?: boolean;
}

/** Ids of attachments are used as file names: only the server's own kind (UUIDs) are taken. */
export const isAttachmentId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);

/** Creates, disabled and unable to sign in, the accounts of the people named by changes from a server. */
async function addPeople(db: Db, people: SyncUser[]): Promise<void> {
  for (const u of people) {
    if (db.select({ id: users.id }).from(users).where(eq(users.id, u.id)).get()) continue;
    const passwordHash = await hashPassword(randomBytes(32).toString("base64url"));
    db.insert(users)
      .values({ id: u.id, name: u.name.slice(0, 200) || "?", email: `${u.id}@sync.invalid`, passwordHash, disabled: true })
      .onConflictDoNothing()
      .run();
  }
}

/**
 * Whether this person could push into a space with the request they make now, as the route asks it for the space it pushes to
 * (routes/sync.ts): an owner or an editor of it, and with a token only when that covers the space. Each space is asked about once.
 */
function pushRights(db: Db, pusher: string): (space: string) => boolean {
  const known = new Map<string, boolean>();
  return (space) => {
    let may = known.get(space);
    if (may === undefined) {
      const role = getWorkspaceRole(db, pusher, space);
      may = !!role && CAN_CREATE_ROOT_PAGES.includes(role);
      known.set(space, may);
    }
    return may;
  };
}

/**
 * After a push added pages to a space, under ids that the computer chose: pages of other spaces that name one of them as their
 * parent go to the top of their own space, or they would show below a page that isn't theirs. They may name it because a parent
 * that isn't there is taken as it is (see placeOf). It is a change made here, not the peer's: with a time of its own, later than
 * the one it had, so that every computer of that space takes it. Only a page that already has the latest time there is, which
 * no computer gives by itself, keeps its parent on the computers.
 *
 * It changes only pages of spaces where the person who pushes could have made the change with a push of their own (`mayPush`).
 * An id that others wait for isn't given to a page in the first place (see isTaken), but this doesn't rest on that.
 *
 * Exported for the tests: a push doesn't get here with pages of a space that its person may not change.
 */
export function letGoOfOthers(tx: DbLike, workspaceId: string, peer: string, added: string[], mayPush: (space: string) => boolean): void {
  const others = tx
    .select({ id: pages.id, space: pages.workspaceId, fieldClock: pages.fieldClock })
    .from(pages)
    .where(and(sql`${pages.parentId} IN (SELECT value FROM json_each(${JSON.stringify(added)}))`, ne(pages.workspaceId, workspaceId)))
    .all()
    .filter((p) => mayPush(p.space));
  if (!others.length) return;
  asOwnChange(tx, peer, () => {
    for (const p of others) {
      const at = laterThan(p.fieldClock?.parentId ?? 0);
      tx.update(pages).set({ parentId: null }).where(eq(pages.id, p.id)).run();
      // The trigger gave it the time of this server, which the clock of a computer may be ahead of.
      tx.update(pages).set({ fieldClock: { ...p.fieldClock, parentId: at } }).where(eq(pages.id, p.id)).run();
    }
  });
}

/** Now, or right after these times: the clock of a computer may be ahead of this one. */
const laterThan = (...times: number[]) => Math.min(Number.MAX_SAFE_INTEGER, Math.max(Date.now(), ...times.map((at) => at + 1)));

/** While a push of `peer` is applied: what `fn` changes is recorded as changed here, so that every computer hears of it. */
function asOwnChange(tx: DbLike, peer: string, fn: () => void): void {
  const applying = (value: string | null) => tx.update(syncState).set({ value }).where(eq(syncState.key, "applying")).run();
  applying(null);
  fn();
  applying(peer);
}

/**
 * Applies a peer's changes to a space. Pages come first (columns, views, files and comments belong to a page),
 * deletions last. Changes for another space are refused. Returns how many objects changed here.
 */
export async function applyChanges(
  db: Db,
  collab: Collab | null,
  workspaceId: string,
  peer: string,
  changes: SyncChange[],
  opts: ApplyOptions = {},
): Promise<number> {
  let applied = 0;
  const order = { page: 0, property: 1, view: 2, attachment: 3, thread: 4, comment: 5 } as const;
  const upserts = changes.filter((c) => !c.deleted).sort((a, b) => order[a.entity] - order[b.entity]);
  const deletions = changes.filter((c) => c.deleted).sort((a, b) => order[b.entity] - order[a.entity]);
  const contentToMerge: { id: string; update: Uint8Array }[] = [];
  const filesToRemove: string[] = [];
  const pagesDeleted: { id: string; title: string }[] = [];
  const pagesAdded: string[] = [];
  /** Stored pages that a push puts in the trash or restores. */
  const trashChanged: string[] = [];
  /** Stored pages that these changes lock or unlock. */
  const lockChanged: string[] = [];

  if (opts.users && !opts.pusher) await addPeople(db, opts.users);
  // Files first, outside the transaction: an attachment is added only once its file is here.
  const { dataDir } = opts;
  const filed = new Set<string>();
  // Kept from the orphan cleaner until their rows are in.
  const release = keepFiles(upserts.filter((c) => c.entity === "attachment").map((c) => c.id));
  let ahead: Awaited<ReturnType<typeof takeFilesAhead>> | null = null;
  try {
    if (opts.pusher) {
      const ids = upserts.flatMap((c) => (c.entity === "attachment" && !c.deleted && isAttachmentId(c.id) && c.data.id === c.id ? [c.id] : []));
      if (dataDir && opts.nameAhead && ids.length) ahead = await takeFilesAhead(db, fileStore(dataDir), { space: workspaceId, person: opts.pusher }, ids, opts.nameAhead);
      for (const id of ahead?.ids ?? []) filed.add(id);
    } else for (const c of upserts) {
      if (c.entity !== "attachment" || c.deleted || !dataDir || !isAttachmentId(c.id) || c.data.id !== c.id) continue;
      if (db.select({ id: attachments.id }).from(attachments).where(eq(attachments.id, c.id)).get()) continue;
      const store = fileStore(dataDir);
      let here = (await store.size(c.id)) !== null;
      if (!here && opts.fetchFile) {
        const bytes = await opts.fetchFile(c.id);
        if (bytes) {
          await store.putBuffer(c.id, bytes);
          here = true;
        }
      }
      if (here) filed.add(c.id);
    }
    const pageIn = (tx: Pick<Db, "select">, pageId: string) =>
      tx.select({ ws: pages.workspaceId }).from(pages).where(eq(pages.id, pageId)).get()?.ws === workspaceId;
    const threadIn = (tx: Pick<Db, "select">, threadId: string) => {
      const t = tx.select({ pageId: commentThreads.pageId }).from(commentThreads).where(eq(commentThreads.id, threadId)).get();
      return !!t && pageIn(tx, t.pageId);
    };
    /**
     * The place that these changes give each page, and since when. A computer sends a page once; of several changes of one page the
     * latest counts, whatever their order, as it does for every field.
     */
    const pushedPages = new Map<string, { parentId: string | null; at: number; kind: SyncPage["kind"] }>();
    for (const c of upserts) {
      if (c.entity !== "page" || c.deleted || c.data.id !== c.id || c.data.workspaceId !== workspaceId) continue;
      const at = c.data.fieldClock.parentId ?? 0;
      if (at > (pushedPages.get(c.id)?.at ?? -1)) pushedPages.set(c.id, { parentId: c.data.parentId, at, kind: c.data.kind });
    }
    /** Where the pages were before anything of this was stored: the pages above, those named as their parents, and all above these. */
    const storedPages = new Map<string, { parentId: string | null; space: string; at: number; kind: SyncPage["kind"] }>();
    const readPlaces = (tx: Pick<Db, "all">) => {
      const ids = new Set([...pushedPages].flatMap(([id, { parentId }]) => [id, parentId]));
      if (!ids.size) return;
      // One question for all of them. UNION comes to each page once, so the way up ends in a circle that is stored already.
      const found = tx.all<{ id: string; parentId: string | null; space: string; at: number | null; kind: SyncPage["kind"] }>(sql`
        WITH RECURSIVE above(id) AS (
          SELECT value FROM json_each(${JSON.stringify([...ids].filter((id) => id !== null))})
          UNION
          SELECT p.parent_id FROM pages p JOIN above ON p.id = above.id WHERE p.parent_id IS NOT NULL
        )
        SELECT p.id, p.parent_id AS parentId, p.workspace_id AS space, json_extract(p.field_clock, '$.parentId') AS at, p.kind
        FROM above CROSS JOIN pages p ON p.id = above.id
      `);
      for (const { id, parentId, space, at, kind } of found) storedPages.set(id, { parentId, space, at: at ?? 0, kind });
    };
    const mayPush = opts.pusher ? pushRights(db, opts.pusher) : () => true;
    /**
     * The spaces that wait for an id that no page has yet: pages of theirs, maybe in the trash, name it as their parent (see
     * placeOf). For every id that this push gives to a page or names as a parent, as it was before anything of the push was
     * stored, so that the order of its changes makes no difference.
     */
    const waiting = new Map<string, Set<string>>();
    const askWhoWaits = (tx: Pick<Db, "all">) => {
      const ids = new Set(upserts.flatMap((c) => (c.entity === "page" && !c.deleted ? [c.id, c.data.parentId] : [])));
      if (!ids.size) return;
      // An id that a page has is passed over before the pages below it are read: they may be all rows of a large database.
      const found = tx.all<{ id: string; space: string }>(sql`
        SELECT DISTINCT named.value AS id, below.workspace_id AS space
        FROM json_each(${JSON.stringify([...ids])}) AS named CROSS JOIN pages AS below ON below.parent_id = named.value
        WHERE NOT EXISTS (SELECT 1 FROM pages AS there WHERE there.id = named.value)
      `);
      for (const { id, space } of found) waiting.set(id, (waiting.get(id) ?? new Set<string>()).add(space));
    };
    /**
     * Whether an id that no page has yet can't be given to a page of this push: pages of another space wait for it, and the
     * pusher may not push there. Whoever may read that space sees the id. A page with it here would take the place of the one that
     * is waited for, which could then never arrive. Somebody who may push into every other space that waits can add the page here;
     * the pages there are then let go of (see letGoOfOthers).
     *
     * That this space waits for the id as well makes no difference. A push makes no second space wait (see mayWaitFor), but an
     * earlier version did, and it could leave a page below one of another space, which may be deleted since.
     */
    const isTaken = (id: string): boolean => [...(waiting.get(id) ?? [])].some((space) => space !== workspaceId && !mayPush(space));
    /**
     * Whether pages of this push may wait for an id that no page has and that the push doesn't bring either: not when pages of
     * another space wait for it and none of this one does yet, whoever pushes. If this space came to wait too, only somebody who
     * may push into both could still add the page to the other one (see isTaken), and not every editor of it.
     *
     * So an id belongs to the space that names it first. Others learn it from the pages that name it. Somebody who knew it before,
     * from a page deleted for good, may be first; then the pages of the other space are left out, as with any parent in another
     * space, and none is changed.
     */
    const mayWaitFor = (id: string): boolean => {
      const spaces = waiting.get(id);
      return !spaces || spaces.has(workspaceId);
    };
    /**
     * Whether a push may put a page under `parentId`: "here" for a page of the space, or one that this push adds to it;
     * "elsewhere" for one of another space, maybe one that the pusher isn't in, for one that isn't there and that another space
     * waits for (see mayWaitFor), or under a page that is left out for that. What is stored counts first: a push that calls a page
     * of another space its own changes nothing about where that is.
     * "missing" for any other page that isn't there: the computer sends a number of changes at a time, in the order they were
     * made, so a page may come in an earlier push than its parent. It is taken with the parent it names, whatever its kind:
     * nothing of it is sent again. Should that parent come into being in another space, see letGoOfOthers.
     *
     * The answer for a pushed page is kept for the pages below it, or a long chain sent children first would be walked again
     * for each of them. It stays right for the whole push: it follows from what was stored before, and from the push itself.
     */
    type Place = "here" | "elsewhere" | "missing";
    const places = new Map<string, Place>();
    const placeOf = (parentId: string | null): Place => {
      if (parentId === null) return "here";
      const stored = storedPages.get(parentId);
      if (stored) return stored.space === workspaceId ? "here" : "elsewhere";
      const known = places.get(parentId);
      if (known) return known;
      // A page that the push brings but may not add is as if it didn't come.
      const parent = isTaken(parentId) ? undefined : pushedPages.get(parentId);
      if (!parent) return mayWaitFor(parentId) ? "missing" : "elsewhere";
      // Until its own parents have answered: new pages that are each other's parents go to the top of the space (see findCircles).
      places.set(parentId, "here");
      const place = placeOf(parent.parentId) === "elsewhere" ? "elsewhere" : "here";
      places.set(parentId, place);
      return place;
    };
    /**
     * The pages whose new parent isn't taken, since the way up from it would lead back to the page itself: through what is stored and
     * what these changes bring, with every page where it will stand once all of them are stored. Nothing leads to such pages from the
     * top of the space, and the way up from them has no end. It happens without anybody's fault when two people move two pages below
     * each other, one of them on a computer that is offline.
     *
     * Of the pages whose changes close a circle, those that are stored already keep their place: all of them, so that the order of the
     * changes makes no difference. The new pages among them are then taken as they come. Where every such page is new, as when the
     * circle comes in several pushes and this one closes it, they are stored at the top of the space. A new page is never left out for
     * a circle: it would be lost with all it holds, as nothing sends it again. Pages that keep their old place may close another circle
     * with it: it is looked at again until none is left.
     *
     * Two kinds don't go to the top while anything else can: a row, which only its database shows and which nobody can move back into
     * it, and the hidden page of a synced block, which is shown nowhere by itself and has its readers from the page it was made in.
     * If they are all that is new on the circle, the stored page that waited for one goes to the top instead (see waitedFor).
     */
    const circling = new Set<string>();
    /** The stored pages that go to the top of their space in place of a new row. */
    const waited = new Set<string>();
    const findCircles = (followed: ReadonlySet<string>) => {
      /** Whether a page gets the place that these changes give it, by the same rules as where it is stored below. */
      const moves = (id: string, to: { parentId: string | null; at: number }): boolean => {
        if (circling.has(id)) return false;
        const stored = storedPages.get(id);
        if (stored) {
          if (stored.space !== workspaceId && !followed.has(stored.space)) return false;
          if (to.at <= stored.at || to.parentId === stored.parentId) return false;
        } else if (opts.pusher && isTaken(id)) return false;
        return !opts.pusher || placeOf(to.parentId) !== "elsewhere";
      };
      // Only these changes move a page: on the way up through others, all that matters is the first page of theirs that it comes to.
      const joins = new Map<string, string | null>();
      const joinOf = (from: string | null): string | null => {
        const passed: string[] = [];
        let at = from;
        while (at !== null && !pushedPages.has(at) && !joins.has(at)) {
          // Until the way has been made: a circle that is stored already leads to none of them.
          joins.set(at, null);
          passed.push(at);
          at = storedPages.get(at)?.parentId ?? null;
        }
        const join = at !== null && joins.has(at) ? joins.get(at)! : at;
        for (const id of passed) joins.set(id, join);
        return join;
      };
      /**
       * The last stored page on the way up from a new row, before that comes back to it: the one that names the row as its parent. It is
       * of this space, or of one that the pusher may push into, or the row's id would be taken (see isTaken).
       */
      const waitedFor = (rows: string[]): string | null => {
        // Always the same one, whatever the order of the changes.
        const row = [...rows].sort()[0]!;
        let found: string | null = null;
        for (let at = pushedPages.get(row)!.parentId; at !== null && at !== row; ) {
          const stored = storedPages.get(at);
          if (stored && inTree(stored) && (stored.space === workspaceId || mayPush(stored.space))) found = at;
          at = (stored ?? pushedPages.get(at))?.parentId ?? null;
        }
        return found;
      };
      for (let more = true; more; ) {
        more = false;
        const moved = new Set([...pushedPages].filter(([id, to]) => moves(id, to)).map(([id]) => id));
        const up = new Map([...pushedPages].map(([id, to]) => [id, joinOf(moved.has(id) ? to.parentId : (storedPages.get(id)?.parentId ?? null))]));
        const cameFrom = new Map<string, string>();
        for (const start of pushedPages.keys()) {
          let at: string | null = start;
          while (at !== null && !cameFrom.has(at)) {
            cameFrom.set(at, start);
            at = up.get(at) ?? null;
          }
          // Back at a page of this same way: a circle. Once around it.
          const movedOnIt: string[] = [];
          for (let on = at; on !== null && cameFrom.get(on) === start; on = up.get(on)!) {
            cameFrom.set(on, "");
            if (moved.has(on)) movedOnIt.push(on);
          }
          const keepTheirPlace = movedOnIt.filter((id) => storedPages.has(id));
          const canGoToTheTop = movedOnIt.filter((id) => inTree(pushedPages.get(id)!));
          const instead = keepTheirPlace.length || canGoToTheTop.length || !movedOnIt.length ? null : waitedFor(movedOnIt);
          if (instead !== null) {
            waited.add(instead);
            // Whatever these changes say of its place would lead back to the row.
            circling.add(instead);
            storedPages.set(instead, { ...storedPages.get(instead)!, parentId: null });
            joins.clear();
          } else for (const id of [keepTheirPlace, canGoToTheTop, movedOnIt].find((list) => list.length) ?? []) circling.add(id);
          if (movedOnIt.length) more = true;
        }
      }
    };

    asPeer(db, peer, () =>
      db.transaction((tx) => {
        // The views here with a condition that names a row, which this push may not write over or delete (see mayPushIdentityView): they
        // stay as they are. Asked before anything of the push is stored, which could make it look as if it might.
        const keptViews = new Set<string>();
        if (opts.pusher) for (const c of changes) {
          if (c.entity !== "view") continue;
          const previous = tx.select().from(databaseViews).where(eq(databaseViews.id, c.id)).get();
          const names = !!previous && hasRelationIdentityFilters(previous.config);
          if (!names && (c.deleted || !hasRelationIdentityFilters(c.data.config))) continue;
          if (!opts.relationIdentityFilters) throw identitySyncUnavailable();
          if (names && !mayPushIdentityView(db, tx, workspaceId, opts.pusher, previous)) keptViews.add(c.id);
          // It stays with its database and its block, too.
          if (previous && !c.deleted && (c.data.databaseId !== previous.databaseId ||
            (c.data.ownerPageId ?? null) !== previous.ownerPageId ||
            (c.data.ownerBlockId ?? null) !== previous.ownerBlockId)) keptViews.add(c.id);
        }
        if (opts.pusher) askWhoWaits(tx);
        readPlaces(tx);
        findCircles(new Set(opts.followMoves ? tx.select({ id: syncLinks.workspaceId }).from(syncLinks).all().map((l) => l.id) : []));
        const giveWay = () => {
          for (const id of waited) {
            const { fieldClock } = tx.select({ fieldClock: pages.fieldClock }).from(pages).where(eq(pages.id, id)).get()!;
            const at = opts.pusher ? laterThan(fieldClock?.parentId ?? 0, pushedPages.get(id)?.at ?? 0) : 0;
            tx.update(pages).set({ parentId: null }).where(eq(pages.id, id)).run();
            tx.update(pages).set({ fieldClock: { ...fieldClock, parentId: at } }).where(eq(pages.id, id)).run();
          }
        };
        // Told to every computer and with such a time, as for a new page that goes to the top (below).
        if (waited.size && opts.pusher) asOwnChange(tx, peer, giveWay);
        else giveWay();
        for (const c of upserts) {
          if (c.deleted) continue;
          if (c.entity === "attachment") {
            const a = c.data;
            if (a.id !== c.id || !pageIn(tx, a.pageId)) continue;
            const row = tx
              .select({ pageId: attachments.pageId, filename: attachments.filename, syncClock: attachments.syncClock })
              .from(attachments)
              .where(eq(attachments.id, c.id))
              .get();
            if (row) {
              // Renamed there after any rename here: the name follows, its extension kept as for a rename made here.
              const clock = a.syncClock ?? 0;
              if (!dataDir || row.pageId !== a.pageId || clock <= row.syncClock) continue;
              const filename = renamedFilename(row.filename, a.filename) ?? row.filename;
              tx.update(attachments).set({ filename, syncClock: clock }).where(eq(attachments.id, c.id)).run();
              if (filename !== row.filename) applied++;
              continue;
            }
            if (!filed.has(c.id)) continue;
            tx.insert(attachments)
              .values({
                id: a.id,
                pageId: a.pageId,
                filename: a.filename,
                mimeType: a.mimeType,
                size: a.size,
                // On a server, a file is added by the pusher, whoever the computer names.
                createdBy: opts.pusher ?? knownUser(db, a.createdBy),
                createdAt: time(a.createdAt),
                syncClock: a.syncClock ?? 0,
              })
              .onConflictDoNothing()
              .run();
            applied++;
            continue;
          }
          if (c.entity === "thread") {
            const th = c.data;
            if (th.id !== c.id || !pageIn(tx, th.pageId)) continue;
            const row = tx.select().from(commentThreads).where(eq(commentThreads.id, th.id)).get();
            if (row && row.pageId !== th.pageId) continue;
            const resolvedAt = date(th.resolvedAt);
            // On a server, the pusher resolved it, whoever the computer names, unless it is resolved here since that very time.
            const known = row?.resolvedAt && row.resolvedAt.getTime() === resolvedAt?.getTime();
            const resolvedBy = !opts.pusher ? knownUser(db, th.resolvedBy) : !resolvedAt ? null : known ? row.resolvedBy : opts.pusher;
            // An older app doesn't say what it was resolved with.
            const resolvedAgent = !resolvedAt ? null : known && (opts.pusher || th.resolvedAgent === undefined) ? row.resolvedAgent : (th.resolvedAgent ?? null);
            const values = {
              anchorStart: th.anchorStart,
              anchorEnd: th.anchorEnd,
              quote: th.quote,
              resolvedAt,
              resolvedBy,
              resolvedAgent,
              syncClock: th.syncClock,
            };
            if (!row)
              tx.insert(commentThreads)
                .values({ id: th.id, pageId: th.pageId, createdAt: time(th.createdAt), ...values })
                .run();
            else if (th.syncClock > row.syncClock) tx.update(commentThreads).set(values).where(eq(commentThreads.id, th.id)).run();
            else continue;
            applied++;
            continue;
          }
          if (c.entity === "comment") {
            const cm = c.data;
            if (cm.id !== c.id || !threadIn(tx, cm.threadId) || !knownUser(db, cm.authorId)) continue;
            if (opts.pusher && cm.authorId !== opts.pusher) continue;
            const row = tx.select().from(comments).where(eq(comments.id, cm.id)).get();
            if (row && (row.threadId !== cm.threadId || row.authorId !== cm.authorId)) continue;
            if (!row) {
              tx.insert(comments)
                .values({
                  id: cm.id,
                  threadId: cm.threadId,
                  authorId: cm.authorId,
                  body: cm.body,
                  agent: cm.agent ?? null,
                  editedAt: date(cm.editedAt),
                  createdAt: time(cm.createdAt),
                  syncClock: cm.syncClock,
                })
                .run();
            } else if (cm.syncClock > row.syncClock) {
              tx.update(comments)
                .set({ body: cm.body, agent: cm.agent ?? null, editedAt: date(cm.editedAt), syncClock: cm.syncClock })
                .where(eq(comments.id, cm.id))
                .run();
            } else continue;
            applied++;
            continue;
          }
          if (c.entity === "page") {
            let p = c.data;
            if (p.workspaceId !== workspaceId || p.id !== c.id) continue;
            let row = tx.select().from(pages).where(eq(pages.id, p.id)).get();
            if (row && row.workspaceId !== workspaceId) {
              // Moved on the server from another space it keeps in sync here: moved here too (its old space's
              // deletion, pulled later, then leaves it alone). Any other page of another space stays out of reach.
              if (!opts.followMoves || !tx.select({ id: syncLinks.workspaceId }).from(syncLinks).where(eq(syncLinks.workspaceId, row.workspaceId)).get())
                continue;
              tx.update(pages).set({ workspaceId }).where(eq(pages.id, p.id)).run();
              row = { ...row, workspaceId };
            }
            if (opts.pusher && !row && isTaken(p.id)) continue;
            // For a page that comes more than once.
            const place = pushedPages.get(p.id)!;
            if (p.parentId !== place.parentId) p = { ...p, parentId: place.parentId, fieldClock: { ...p.fieldClock, parentId: place.at } };
            // A new page of a circle goes to the top of the space. A server decides that for every computer, also the one that sent the
            // page: with a time later than the one it came with, and with a line in the changes that isn't the peer's (below). On a
            // computer that gets the changes of a server it has no time: the next place that the server sends is taken.
            const toTheTop = !row && circling.has(p.id);
            if (toTheTop) {
              const at = opts.pusher ? laterThan(place.at) : 0;
              p = { ...p, parentId: null, fieldClock: { ...p.fieldClock, parentId: at } };
            } else if (circling.has(p.id) || (opts.pusher && p.parentId !== (row?.parentId ?? null) && placeOf(p.parentId) === "elsewhere")) {
              if (!row) continue;
              // The move is left out. Its time isn't kept: the same move, sent again once the parent is in this space or no longer below
              // the page, is taken.
              p = { ...p, parentId: row.parentId, fieldClock: { ...p.fieldClock, parentId: 0 } };
            }
            if (!row) {
              tx.insert(pages)
                .values({
                  id: p.id,
                  workspaceId,
                  parentId: p.parentId,
                  kind: p.kind,
                  title: p.title,
                  icon: p.icon,
                  fullWidth: p.fullWidth,
                  cover: p.cover,
                  coverPosition: p.coverPosition,
                  coverCredit: p.coverCredit ?? null,
                  position: p.position,
                  // On a server, what is added or deleted is the pusher's doing, whoever the computer names.
                  createdBy: opts.pusher ?? knownUser(db, p.createdBy),
                  createdAt: time(p.createdAt),
                  deletedAt: date(p.deletedAt),
                  deletedBy: opts.pusher ? (p.deletedAt === null ? null : opts.pusher) : knownUser(db, p.deletedBy),
                  props: p.props,
                  template: p.template,
                  defaultTemplateId: p.defaultTemplateId,
                  locked: p.locked ?? false,
                  description: p.description ?? "",
                  font: p.font ?? null,
                  propertiesDisplay: p.propertiesDisplay ?? null,
                  compact: p.compact ?? false,
                  fieldClock: p.fieldClock,
                  syncClock: Math.max(0, ...Object.values(p.fieldClock)),
                })
                .run();
              if (toTheTop && opts.pusher) tx.insert(syncChanges).values({ entity: "page", entityId: p.id, workspaceId, at: Date.now() }).run();
              const content = contentOf(p);
              if (content) contentToMerge.push({ id: p.id, update: content });
              pagesAdded.push(p.id);
              applied++;
              continue;
            }
            // A page never becomes one of another kind. A push that says so could bring it under a public link that leads to rows and
            // blocks alone, or make the hidden page of a synced block one that visitors can open.
            if (opts.pusher && p.kind !== row.kind) p = { ...p, kind: row.kind, fieldClock: { ...p.fieldClock, kind: 0 } };
            // A time of removal that no date can hold counts as missing: the page stays in the trash, or out of it, as it is here.
            if (p.deletedAt !== null && !isTime(p.deletedAt)) p = { ...p, deletedAt: ms(row.deletedAt) };
            const merged = mergePage(toSyncPage(row), p);
            if (merged) {
              const f = merged.fields;
              const set: Partial<typeof pages.$inferInsert> = { fieldClock: merged.fieldClock, props: merged.props };
              if ("parentId" in f) set.parentId = f.parentId as string | null;
              if ("kind" in f) set.kind = f.kind as SyncPage["kind"];
              if ("title" in f) set.title = f.title as string;
              if ("icon" in f) set.icon = f.icon as string | null;
              if ("fullWidth" in f) set.fullWidth = f.fullWidth as boolean;
              if ("cover" in f) set.cover = f.cover as string | null;
              if ("coverCredit" in merged) set.coverCredit = merged.coverCredit ?? null;
              if ("coverPosition" in f) set.coverPosition = f.coverPosition as number;
              if ("position" in f) set.position = f.position as number;
              if ("deletedAt" in f) set.deletedAt = date(f.deletedAt as number | null);
              if (opts.pusher) {
                if ("deletedAt" in f) set.deletedBy = f.deletedAt === null ? null : opts.pusher;
              } else if ("deletedBy" in f) set.deletedBy = knownUser(db, f.deletedBy as string | null);
              if ("template" in f) set.template = f.template as boolean;
              if ("defaultTemplateId" in f) set.defaultTemplateId = f.defaultTemplateId as string | null;
              if ("locked" in f) set.locked = Boolean(f.locked);
              if ("description" in f) set.description = (f.description as string | undefined) ?? "";
              if ("font" in f) set.font = (f.font as string | null | undefined) ?? null;
              if ("propertiesDisplay" in f) set.propertiesDisplay = (f.propertiesDisplay as PropertiesDisplay | null | undefined) ?? null;
              if ("compact" in f) set.compact = Boolean(f.compact);
              tx.update(pages).set(set).where(eq(pages.id, p.id)).run();
              // Whoever sent it wrote in it: `updated_by` doesn't say so.
              if ("title" in f || !isDeepStrictEqual(row.props ?? {}, merged.props ?? {})) noteHands(tx, p.id, [opts.pusher ?? null]);
              if ("deletedAt" in f) trashChanged.push(p.id);
              if (set.locked !== undefined && set.locked !== row.locked) lockChanged.push(p.id);
              applied++;
            }
            const content = contentOf(p);
            if (content && bringsContent(row.contentState, content)) {
              contentToMerge.push({ id: p.id, update: content });
              noteHands(tx, p.id, [opts.pusher ?? null]);
              if (!merged) applied++;
            }
          } else {
            const col = c.data;
            const table = c.entity === "property" ? databaseProperties : databaseViews;
            const db_ = tx.select({ ws: pages.workspaceId }).from(pages).where(eq(pages.id, col.databaseId)).get();
            if (!db_ || db_.ws !== workspaceId || col.id !== c.id) continue;
            const row = tx.select().from(table).where(eq(table.id, col.id)).get();
            const identity = c.entity === "view" && hasRelationIdentityFilters(col.config);
            if (opts.pusher && c.entity === "view" && (keptViews.has(col.id) || (identity && !mayPushIdentityView(db, tx, workspaceId, opts.pusher, col)))) continue;
            // A column or a view stays in its database: an id that names one of another database, maybe of another
            // space, changes nothing.
            if (row && row.databaseId !== col.databaseId) continue;
            if (opts.pusher && c.entity === "property" && refusedColumn(db, opts.pusher, col, row)) continue;
            const config = opts.pusher && c.entity === "property" ? pushedButton(col.config, row?.config ?? null) : col.config;
            const values = { databaseId: col.databaseId, name: col.name, type: col.type, config, position: col.position, syncClock: col.syncClock };
            // A linked view's views need its page, in this space (pages come first in a batch). Without their owner they would be views
            // of the database itself.
            const owner =
              c.entity === "view" && col.ownerPageId && col.ownerBlockId
                ? tx.select({ ws: pages.workspaceId }).from(pages).where(eq(pages.id, col.ownerPageId)).get()?.ws === workspaceId
                  ? { ownerPageId: col.ownerPageId, ownerBlockId: col.ownerBlockId }
                  : null
                : {};
            if (!owner) continue;
            if (!row) {
              tx.insert(table)
                .values({ id: col.id, createdAt: time(col.createdAt), ...values, ...owner })
                .run();
              applied++;
            } else if (col.syncClock > row.syncClock) {
              // The steps of automations and button columns here that name a renamed column follow it, as when it is
              // renamed here (automations are not synced).
              if (c.entity === "property" && row.name !== col.name) renameStepReferences(tx, col.databaseId, col.id, row.name, col.name);
              tx.update(table).set(values).where(eq(table.id, col.id)).run();
              applied++;
            }
          }
        }
        // In the same go as the pages, before anybody can read in them of files that are still to come.
        if (opts.pusher) noteNamedFiles(tx, { space: workspaceId, person: opts.pusher }, upserts.flatMap((c) => (c.entity === "page" && !c.deleted ? [c.data] : [])));
        if (opts.pusher && pagesAdded.length) letGoOfOthers(tx, workspaceId, peer, pagesAdded, mayPush);
        if (opts.pusher) {
          // As where the app does the same (routes/pages.ts), and for every other space, also one that the pusher may not push into: it
          // only cuts what leads from one space into another. Before the deletions, whose pages lead to those below them until then; with
          // these also of the rows and synced blocks that a computer keeps where they are as long as there is something to show them.
          const deleted = deletions.filter((c) => c.entity === "page" && pageIn(tx, c.id)).map((c) => c.id);
          if (trashChanged.length) asOwnChange(tx, peer, () => letGoOfOtherSpaces(tx, { id: trashChanged, workspaceId }));
          if (deleted.length) asOwnChange(tx, peer, () => letGoOfOtherSpaces(tx, { id: deleted, workspaceId }, { forGood: true }));
        }
        for (const c of deletions) {
          if (c.entity === "attachment") {
            const row = tx.select({ pageId: attachments.pageId }).from(attachments).where(eq(attachments.id, c.id)).get();
            if (!row || !pageIn(tx, row.pageId)) continue;
            tx.delete(attachments).where(eq(attachments.id, c.id)).run();
            if (dataDir && isAttachmentId(c.id)) filesToRemove.push(c.id);
            applied++;
            continue;
          }
          if (c.entity === "thread") {
            const row = tx.select({ pageId: commentThreads.pageId }).from(commentThreads).where(eq(commentThreads.id, c.id)).get();
            if (!row || !pageIn(tx, row.pageId)) continue;
            // On a server, a thread goes only with comments of the one who pushed.
            if (
              opts.pusher &&
              tx
                .select({ a: comments.authorId })
                .from(comments)
                .where(eq(comments.threadId, c.id))
                .all()
                .some((r) => r.a !== opts.pusher)
            )
              continue;
            tx.delete(commentThreads).where(eq(commentThreads.id, c.id)).run();
            applied++;
            continue;
          }
          if (c.entity === "comment") {
            const row = tx.select({ threadId: comments.threadId, authorId: comments.authorId }).from(comments).where(eq(comments.id, c.id)).get();
            if (!row || !threadIn(tx, row.threadId)) continue;
            if (opts.pusher && row.authorId !== opts.pusher) continue;
            tx.delete(comments).where(eq(comments.id, c.id)).run();
            applied++;
            continue;
          }
          if (c.entity === "page") {
            const row = tx.select({ ws: pages.workspaceId, title: pages.title }).from(pages).where(eq(pages.id, c.id)).get();
            if (row?.ws !== workspaceId) continue;
            // Columns, views and rows of a database go with it; rows' pages are its children.
            tx.delete(pages).where(eq(pages.id, c.id)).run();
            pagesDeleted.push({ id: c.id, title: row.title });
            applied++;
          } else {
            const table = c.entity === "property" ? databaseProperties : databaseViews;
            if (c.entity === "view" && keptViews.has(c.id)) continue;
            const row = tx.select({ ws: pages.workspaceId, databaseId: table.databaseId, type: table.type }).from(table).innerJoin(pages, eq(pages.id, table.databaseId)).where(eq(table.id, c.id)).get();
            if (row?.ws !== workspaceId) continue;
            // As in the app, a database keeps its title column for as long as it is there itself.
            if (opts.pusher && c.entity === "property" && row.type === "title" && !deletions.some((d) => d.entity === "page" && d.id === row.databaseId)) continue;
            tx.delete(table).where(eq(table.id, c.id)).run();
            applied++;
          }
        }
      }),
    );
    // As where the app does the same (routes/pages.ts), and before anything is waited for: an open editor could write on to a locked page.
    for (const id of lockChanged) collab?.closePage(id);
  } finally {
    release();
    await ahead?.done();
  }
  if (pagesDeleted.length) opts.onPagesDeleted?.(pagesDeleted);

  // While a backup or an export reads the files, they are removed once it is done, if their rows are still gone.
  if (dataDir) {
    const store = fileStore(dataDir);
    for (const id of filesToRemove)
      await removeStoredFile(store, id, () => !db.select({ id: attachments.id }).from(attachments).where(eq(attachments.id, id)).get()).catch(() => undefined);
  }

  // Content goes through the live editing server when someone has the page open, so their editor gets it too.
  for (const { id, update } of contentToMerge) {
    if (collab) {
      // On a server, what a push writes is the pusher's; a computer takes the server's word for who wrote what.
      await editContent(collab, db, id, (doc) => takeContent(db, id, doc, update), opts.pusher ?? null);
      continue;
    }
    const y = new Y.Doc();
    const row = db.select({ state: pages.contentState }).from(pages).where(eq(pages.id, id)).get();
    if (row?.state) Y.applyUpdate(y, new Uint8Array(row.state));
    takeContent(db, id, y, update);
    const { state, json, text } = encodeContent(y);
    db.update(pages).set({ contentState: state, contentJson: json, contentText: text }).where(eq(pages.id, id)).run();
  }
  // With the texts of both pages in, which say where a block is.
  if (collab) for (const c of upserts) if (c.entity === "page" && !c.deleted && c.data.moved?.length) takeMoves(db, collab, workspaceId, c.id, c.data.moved);
  return applied;
}
