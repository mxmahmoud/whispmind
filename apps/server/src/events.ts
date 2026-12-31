import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import type { ServerResponse } from "node:http";
import { LEGACY_SESSION_COOKIE, SESSION_COOKIE } from "./auth/sessions.js";
import { hashToken } from "./auth/tokens.js";
import type { Db } from "./db/index.js";
import { requireUser } from "./http.js";
import { once } from "./once.js";
import { getChain } from "./permissions.js";

/**
 * What the open tabs are told, so that they refetch it:
 * - "pages": the page tree of a space changed (a page added, renamed, moved, trashed…);
 * - "access": the spaces or the pages shared with you changed;
 * - "page": a page, a row or a database was given another title or icon, or was locked or unlocked, so that open tabs show
 *   it as it is now; also sent to the person who applied a change an AI run suggested, for the row or database changed
 *   (ai-proposals.ts);
 * - "trash": pages, rows or databases went to the trash, came back from it, or were deleted for good there, so that what
 *   leads to them, or to a page below them, is shown as it is now. All that went or came together make one message, as a tab
 *   reads its lists again after each. Null: any of them, when there are too many to name;
 * - "ai_run": one of the person's AI runs moved on (a step, its status, the text being written), see ai-runs.ts.
 * Only the fact that something changed is sent, never what: the tab asks for it with its usual access checks. Somebody whom only some
 * pages of a space are shared with hears of these alone by their ids: no other page is to be known to them.
 */
export type LiveEvent =
  | { type: "pages"; workspaceId: string }
  | { type: "access" }
  | { type: "page"; pageId: string }
  | { type: "trash"; pageIds: string[] | null }
  | { type: "ai_run"; runId: string };

/** How many pages that went to the trash together, or left it, are named to a space. */
const TRASHED_NAMED = 100;

/** An open tab's connection. */
interface Stream {
  res: ServerResponse;
  /** Hash of the token of the session it was opened with, if any. */
  session: string | null;
  /** Called when the server ends it. */
  onEnd?: () => void;
}

/**
 * Tells the people concerned when the page tree changes. The changes are caught by triggers of the database itself,
 * so every way of changing pages (the interface, the API, agents, buttons, automations, imports) is covered.
 */
export function createLiveEvents(db: Db, log: { warn: (o: unknown, msg: string) => void }) {
  const sqlite = db.$client;
  const clients = new Map<string, Set<Stream>>();
  const changedSpaces = new Set<string>();
  const changedUsers = new Set<string>();
  const renamedSpaces = new Set<string>();
  const changedPages = new Set<string>();
  /** By their space, each with the page it was in: one that was deleted can't be asked for either any more. */
  const trashedPages = new Map<string, Map<string, string | null>>();
  let timer: NodeJS.Timeout | null = null;

  const flush = () => {
    timer = null;
    try {
      if (clients.size) tell();
      for (const told of [changedSpaces, changedUsers, renamedSpaces, changedPages, trashedPages]) told.clear();
    } catch (err) {
      // Nothing waits for the timer: an error thrown in it would end the server, as when the disk fails for a moment. What
      // wasn't told is kept, and told with the next change; an open tab that hears of the same change twice only asks twice.
      log.warn({ err }, "Couldn't tell open tabs what changed");
    }
  };

  function tell() {
    const members = sqlite.prepare("SELECT DISTINCT user_id AS userId FROM effective_workspace_members WHERE workspace_id = ?");
    const shares = sqlite.prepare("SELECT pp.user_id AS userId, pp.page_id AS pageId FROM effective_page_permissions pp JOIN pages p ON p.id = pp.page_id WHERE p.workspace_id = ?");
    /**
     * Who may have a page of a space open: its members, who can read all of them, and the others with a tab open, each with the pages that
     * are shared with them. Asked once for each space: many rows may be given their titles together.
     */
    const audienceOf = once((workspaceId: string) => {
      const people = new Set((members.all(workspaceId) as { userId: string }[]).map(({ userId }) => userId));
      const others = new Map<string, Set<string>>();
      for (const { userId, pageId } of shares.all(workspaceId) as { userId: string; pageId: string }[]) {
        if (clients.has(userId) && !people.has(userId)) others.set(userId, (others.get(userId) ?? new Set()).add(pageId));
      }
      return { members: people, others };
    });
    /** A page and those above it, up to the border of its space. Empty once it is gone. */
    const upFrom = once((pageId: string) => getChain(db, pageId).map(({ id }) => id));
    for (const id of renamedSpaces) for (const { userId } of members.all(id) as { userId: string }[]) changedUsers.add(userId);
    for (const workspaceId of changedSpaces) {
      const { members, others } = audienceOf(workspaceId);
      for (const userId of [...members, ...others.keys()]) send(userId, { type: "pages", workspaceId });
    }
    for (const userId of changedUsers) send(userId, { type: "access" });
    const spaceOf = sqlite.prepare("SELECT workspace_id AS workspaceId FROM pages WHERE id = ?");
    for (const pageId of changedPages) {
      const row = spaceOf.get(pageId) as { workspaceId: string } | undefined;
      if (!row) continue;
      const { members, others } = audienceOf(row.workspaceId);
      for (const userId of members) send(userId, { type: "page", pageId });
      for (const [userId, shared] of others) if (upFrom(pageId).some((id) => shared.has(id))) send(userId, { type: "page", pageId });
    }
    for (const [workspaceId, ids] of trashedPages) {
      const { members, others } = audienceOf(workspaceId);
      const pageIds = ids.size > TRASHED_NAMED ? null : [...ids.keys()];
      for (const userId of members) send(userId, { type: "trash", pageIds });
      for (const [userId, shared] of others) {
        // Those that they could read; and where one above a page of theirs went, that page of theirs went with it.
        const theirs = pageIds?.flatMap((id) => {
          const parentId = ids.get(id);
          const up = upFrom(id).length ? upFrom(id) : [id, ...(parentId ? upFrom(parentId) : [])];
          return up.some((one) => shared.has(one)) ? [id] : [...shared].filter((one) => upFrom(one).includes(id));
        });
        if (theirs?.length !== 0) send(userId, { type: "trash", pageIds: theirs ? [...new Set(theirs)] : null });
      }
    }
  }

  const changed = (kind: string, id: string | null) => {
    if (!id) return null;
    (kind === "space" ? changedSpaces : kind === "renamed" ? renamedSpaces : kind === "page" ? changedPages : changedUsers).add(id);
    // A burst of changes (an import, a copied template) makes one message.
    timer ??= setTimeout(flush, 150);
    return null;
  };
  sqlite.function("whispmind_changed", { deterministic: false, varargs: false }, changed);
  sqlite.function("whispmind_trashed", { deterministic: false, varargs: false }, (workspaceId: string, id: string, parentId: string | null) => {
    trashedPages.set(workspaceId, (trashedPages.get(workspaceId) ?? new Map<string, string | null>()).set(id, parentId));
    timer ??= setTimeout(flush, 150);
    return null;
  });

  // Temporary triggers: they live with this connection, and need no migration.
  const tree = "title, icon, parent_id, position, deleted_at, workspace_id, kind";
  sqlite.exec(`
    CREATE TEMP TRIGGER IF NOT EXISTS live_page_insert AFTER INSERT ON main.pages WHEN NEW.kind NOT IN ('row', 'block')
      BEGIN SELECT whispmind_changed('space', NEW.workspace_id); END;
    CREATE TEMP TRIGGER IF NOT EXISTS live_page_update AFTER UPDATE OF ${tree} ON main.pages
      WHEN NEW.kind NOT IN ('row', 'block') OR OLD.kind NOT IN ('row', 'block')
      BEGIN SELECT whispmind_changed('space', OLD.workspace_id), whispmind_changed('space', NEW.workspace_id); END;
    CREATE TEMP TRIGGER IF NOT EXISTS live_page_delete AFTER DELETE ON main.pages WHEN OLD.kind NOT IN ('row', 'block')
      BEGIN SELECT whispmind_changed('space', OLD.workspace_id); END;
    CREATE TEMP TRIGGER IF NOT EXISTS live_page_rename AFTER UPDATE OF title, icon ON main.pages
      WHEN NEW.kind <> 'block' AND (OLD.title IS NOT NEW.title OR OLD.icon IS NOT NEW.icon)
      BEGIN SELECT whispmind_changed('page', NEW.id); END;
    CREATE TEMP TRIGGER IF NOT EXISTS live_page_lock AFTER UPDATE OF locked ON main.pages WHEN OLD.locked IS NOT NEW.locked
      BEGIN SELECT whispmind_changed('page', NEW.id); END;
    CREATE TEMP TRIGGER IF NOT EXISTS live_page_trash AFTER UPDATE OF deleted_at ON main.pages
      WHEN NEW.kind <> 'block' AND (OLD.deleted_at IS NULL) <> (NEW.deleted_at IS NULL)
      BEGIN SELECT whispmind_trashed(NEW.workspace_id, NEW.id, NEW.parent_id); END;
    CREATE TEMP TRIGGER IF NOT EXISTS live_page_trash_emptied AFTER DELETE ON main.pages WHEN OLD.kind <> 'block' AND OLD.deleted_at IS NOT NULL
      BEGIN SELECT whispmind_trashed(OLD.workspace_id, OLD.id, OLD.parent_id); END;
    CREATE TEMP TRIGGER IF NOT EXISTS live_space_rename AFTER UPDATE OF name ON main.workspaces
      BEGIN SELECT whispmind_changed('renamed', NEW.id); END;
    CREATE TEMP TRIGGER IF NOT EXISTS live_member_insert AFTER INSERT ON main.workspace_members
      BEGIN SELECT whispmind_changed('user', NEW.user_id); END;
    CREATE TEMP TRIGGER IF NOT EXISTS live_member_update AFTER UPDATE ON main.workspace_members
      BEGIN SELECT whispmind_changed('user', NEW.user_id); END;
    CREATE TEMP TRIGGER IF NOT EXISTS live_member_delete AFTER DELETE ON main.workspace_members
      BEGIN SELECT whispmind_changed('user', OLD.user_id); END;
    CREATE TEMP TRIGGER IF NOT EXISTS live_share_insert AFTER INSERT ON main.page_permissions
      BEGIN SELECT whispmind_changed('user', NEW.user_id); END;
    CREATE TEMP TRIGGER IF NOT EXISTS live_share_update AFTER UPDATE ON main.page_permissions
      BEGIN SELECT whispmind_changed('user', NEW.user_id); END;
    CREATE TEMP TRIGGER IF NOT EXISTS live_share_delete AFTER DELETE ON main.page_permissions
      BEGIN SELECT whispmind_changed('user', OLD.user_id); END;
    CREATE TEMP TRIGGER IF NOT EXISTS live_group_member_insert AFTER INSERT ON main.group_members
      BEGIN SELECT whispmind_changed('user', NEW.user_id); END;
    CREATE TEMP TRIGGER IF NOT EXISTS live_group_member_delete AFTER DELETE ON main.group_members
      BEGIN SELECT whispmind_changed('user', OLD.user_id); END;
    ${["workspace_group_members", "page_group_permissions"]
      .flatMap((table) =>
        (["INSERT", "UPDATE", "DELETE"] as const).map(
          (op) => `CREATE TEMP TRIGGER IF NOT EXISTS live_${table}_${op.toLowerCase()} AFTER ${op} ON main.${table}
      BEGIN SELECT whispmind_changed('user', user_id) FROM main.group_members WHERE group_id = ${op === "DELETE" ? "OLD" : "NEW"}.group_id; END;`,
        ),
      )
      .join("\n    ")}
  `);

  function send(userId: string, event: LiveEvent) {
    for (const { res } of clients.get(userId) ?? []) res.write(`data: ${JSON.stringify(event)}\n\n`);
  }

  /** Tells one person's open tabs at once (nothing is sent when none is open). */
  function notify(userId: string, event: LiveEvent) {
    send(userId, event);
  }

  /** Whether the person has a tab on the events channel (a notice may then wait for them there). */
  function connected(userId: string): boolean {
    return (clients.get(userId)?.size ?? 0) > 0;
  }

  /** Adds an open tab; returns what to call once it is gone. */
  function connect(userId: string, res: ServerResponse, opts: { session?: string | null; onEnd?: () => void } = {}) {
    const stream: Stream = { res, session: opts.session ?? null, onEnd: opts.onEnd };
    const set = clients.get(userId) ?? new Set();
    set.add(stream);
    clients.set(userId, set);
    return () => remove(userId, set, stream);
  }

  function remove(userId: string, set: Set<Stream>, stream: Stream) {
    set.delete(stream);
    // Only their own entry: once the server ended all their streams, the person may have opened new ones, kept in another.
    if (!set.size && clients.get(userId) === set) clients.delete(userId);
  }

  /** Ends the streams concerned. Forgotten first, so that the person doesn't count as present any more. */
  function end(userId: string, concerned: (stream: Stream) => boolean) {
    const set = clients.get(userId);
    if (!set) return;
    for (const stream of [...set]) {
      if (!concerned(stream)) continue;
      remove(userId, set, stream);
      stream.onEnd?.();
      stream.res.end();
    }
  }

  /** Ends every stream of a person whose sign-ins have ended. A browser that is still signed in opens it again. */
  function endUser(userId: string) {
    end(userId, () => true);
  }

  /** Ends the streams opened with this session, which has ended. */
  function endSession(session: string) {
    for (const userId of [...clients.keys()]) end(userId, (stream) => stream.session === session);
  }

  /** The sessions that have a stream open. */
  function sessions(): Set<string> {
    const open = new Set<string>();
    for (const set of clients.values()) for (const { session } of set) if (session) open.add(session);
    return open;
  }

  function stop() {
    if (timer) clearTimeout(timer);
    for (const set of clients.values()) for (const { res } of set) res.end();
    clients.clear();
  }

  return { connect, notify, connected, endUser, endSession, sessions, stop, flush };
}

export type LiveEvents = ReturnType<typeof createLiveEvents>;

/** GET /api/events: a stream of server-sent events for the signed-in person. */
export const liveEventRoutes: FastifyPluginAsync = async (app: FastifyInstance) => {
  app.get("/events", (req, reply) => {
    const user = requireUser(req);
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      // Tells nginx not to hold the stream back.
      "x-accel-buffering": "no",
    });
    res.write("retry: 5000\n\n");
    // Keeps proxies from closing a quiet connection.
    const ping = setInterval(() => res.write(": ping\n\n"), 25_000);
    // It ends with the sign-in it was opened with (live-sessions.ts), and nothing is written into it from then on.
    const token = req.cookies[SESSION_COOKIE] ?? req.cookies[LEGACY_SESSION_COOKIE];
    const disconnect = app.liveEvents.connect(user.id, res, { session: token ? hashToken(token) : null, onEnd: () => clearInterval(ping) });
    req.raw.on("close", () => {
      clearInterval(ping);
      disconnect();
    });
  });
};
