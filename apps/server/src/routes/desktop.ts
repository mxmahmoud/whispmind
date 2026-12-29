import { randomBytes, timingSafeEqual } from "node:crypto";
import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { asc, eq } from "drizzle-orm";
import { users } from "../db/schema.js";
import { HttpError } from "../http.js";
import { requestLocale } from "../i18n.js";
import { createUser } from "../users.js";
import { deleteUserSessions, findSessionUser } from "../auth/sessions.js";
import { newSession, setSessionCookie } from "./session-cookie.js";
import { createDesktopSync, SyncError } from "../desktop-sync.js";
import { requireUser } from "../http.js";
import { requireWorkspaceRole } from "../permissions.js";

/** How long a ticket waits to be used. */
const TICKET_TTL_MS = 60_000;

/** How long after a sign-in every opening of the window belongs to it: the same address again, or that of a second ticket. */
const SAME_OPENING_MS = 15_000;

type Session = ReturnType<typeof newSession>;

/**
 * Signing in on the desktop app's local mode, where Whispmind runs on the computer for one person and has no password
 * to type. Only registered when the app started the server with WHISPMIND_DESKTOP_TOKEN (see config.ts).
 *
 * 1. The app asks for a ticket with the token, from Rust: `POST /api/desktop/ticket`, header `x-whispmind-desktop-token`.
 * 2. Its window opens `GET /api/desktop/session?ticket=…`, which signs in (creating the account on the first launch)
 *    and goes to the home page.
 *
 * The token never goes through the web view or the logs. A web view may open the address twice, even at the same moment
 * (that of macOS does), so for some seconds after a sign-in a valid ticket gives that same sign-in once more. A ticket
 * never outlives the sign-in it was used for by more than that: one that shows up in a log is soon of no use.
 */
export const desktopRoutes: FastifyPluginAsync = async (app) => {
  const desktop = app.config.desktop;
  if (!desktop) return;
  const expected = Buffer.from(desktop.token);
  const tickets = new Map<string, number>();
  /** The last sign-in, from the moment it began. */
  let latest: { at: number; session: Promise<Session> } | null = null;

  const signIn = async (reply: FastifyReply): Promise<Session> => {
    // The person using this computer: the first administrator, or a new account on the first launch.
    let user = app.db.select().from(users).where(eq(users.role, "admin")).orderBy(asc(users.createdAt)).limit(1).get();
    if (!user) {
      user = await createUser(app.db, {
        name: desktop.userName,
        email: "me@whispmind.local",
        password: randomBytes(32).toString("base64url"),
        role: "admin",
        locale: requestLocale(reply.request),
      });
    }
    const session = newSession(app, reply, user.id);
    // Only the app's one window signs in here, anew at each start: the sign-ins of earlier starts are nobody's any more.
    for (const ended of deleteUserSessions(app.db, user.id, session.token).sessions) app.liveSessions.endSession(ended);
    return session;
  };

  /** The sign-in this opening of the window belongs to, or a new one. */
  const currentSignIn = async (reply: FastifyReply): Promise<Session> => {
    if (latest && Date.now() - latest.at < SAME_OPENING_MS) {
      const same = latest;
      const session = await same.session;
      if (findSessionUser(app.db, session.token)) return session;
      // Signed out since. Another request may have noticed it first and begun a new one.
      if (latest === same) latest = null;
      return currentSignIn(reply);
    }
    const started = { at: Date.now(), session: signIn(reply) };
    latest = started;
    try {
      return await started.session;
    } catch (err) {
      if (latest === started) latest = null;
      throw err;
    }
  };

  const sameToken = (value: unknown) => {
    if (typeof value !== "string") return false;
    const given = Buffer.from(value);
    return given.length === expected.length && timingSafeEqual(given, expected);
  };

  app.post("/ticket", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (req) => {
    if (!sameToken(req.headers["x-whispmind-desktop-token"])) throw new HttpError(404, "not_found", "Not found");
    const now = Date.now();
    for (const [t, exp] of tickets) if (exp < now) tickets.delete(t);
    const ticket = randomBytes(24).toString("base64url");
    tickets.set(ticket, now + TICKET_TTL_MS);
    return { ticket };
  });

  // The app is quitting: close the database cleanly (on Windows, killing the process can't be caught).
  app.post("/quit", async (req, reply) => {
    if (!sameToken(req.headers["x-whispmind-desktop-token"])) throw new HttpError(404, "not_found", "Not found");
    reply.raw.once("finish", () => setImmediate(() => process.emit("SIGTERM")));
    return { ok: true };
  });

  app.get<{ Querystring: { ticket?: string } }>("/session", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (req, reply) => {
    const ticket = req.query.ticket ?? "";
    const exp = tickets.get(ticket);
    if (!exp || exp <= Date.now()) {
      tickets.delete(ticket);
      // The address opened again later (a reload, a window that is restored): the sign-in it gave is still there.
      if (req.sessionToken) return reply.redirect("/");
      throw new HttpError(404, "not_found", "Not found");
    }
    const session = currentSignIn(reply);
    // From its first use, the ticket lasts only as long as this sign-in is given again: it never begins a second one.
    if (latest) tickets.set(ticket, Math.min(exp, latest.at + SAME_OPENING_MS));
    const { token, expiresAt } = await session;
    setSessionCookie(app, reply, token, expiresAt);
    return reply.redirect("/");
  });

  // Keeping spaces in sync with a Whispmind server (desktop-sync.ts).
  const sync = createDesktopSync({ db: app.db, collab: app.collab, config: app.config, log: app.log });
  if (!process.env.VITEST) sync.startTimers();
  app.addHook("onClose", async () => sync.stop());

  app.get("/sync", async (req) => {
    requireUser(req);
    return { links: sync.status() };
  });

  app.post<{ Body: { serverUrl?: unknown } }>("/sync/link", async (req) => {
    const user = requireUser(req);
    if (typeof req.body?.serverUrl !== "string") throw new HttpError(400, "invalid_url", "Missing address");
    try {
      return { authorizeUrl: await sync.start(req.body.serverUrl, user.id) };
    } catch (err) {
      if (err instanceof SyncError) throw new HttpError(400, err.code, err.message);
      throw err;
    }
  });

  app.get<{ Querystring: { code?: string; state?: string; error?: string } }>("/sync/callback", async (req, reply) => {
    const { code, state, error } = req.query;
    if (error || !code || !state) return reply.redirect(`/sync?error=${encodeURIComponent(error ?? "cancelled")}`);
    try {
      await sync.finish(code, state);
      return reply.redirect("/sync?linked=1");
    } catch (err) {
      return reply.redirect(`/sync?error=${encodeURIComponent(err instanceof SyncError ? err.code : "failed")}`);
    }
  });

  app.post<{ Params: { workspaceId: string } }>("/sync/:workspaceId/now", async (req) => {
    const user = requireUser(req);
    requireWorkspaceRole(app.db, user.id, req.params.workspaceId, ["owner", "editor"]);
    await sync.syncNow(req.params.workspaceId);
    return { links: sync.status() };
  });

  app.delete<{ Params: { workspaceId: string } }>("/sync/:workspaceId", async (req) => {
    const user = requireUser(req);
    requireWorkspaceRole(app.db, user.id, req.params.workspaceId, ["owner"]);
    await sync.unlink(req.params.workspaceId);
    return { links: sync.status() };
  });
};
