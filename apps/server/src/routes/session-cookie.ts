import type { FastifyInstance, FastifyReply } from "fastify";
import { createSession, LEGACY_SESSION_COOKIE, prolongSession, SESSION_COOKIE } from "../auth/sessions.js";

export function startSession(app: FastifyInstance, reply: FastifyReply, userId: string, ttlMs?: number): void {
  const { token, expiresAt } = createSession(app.db, userId, ttlMs);
  setSessionCookie(app, reply, token, expiresAt);
}

/**
 * Prolongs the sign-in of a person who has just opened the app, and its cookie with it, when it is due (prolongSession).
 * When that fails, they are signed in all the same: it is tried again the next time.
 */
export function keepSignedIn(app: FastifyInstance, reply: FastifyReply, token: string): void {
  try {
    const expiresAt = prolongSession(app.db, token);
    if (expiresAt) setSessionCookie(app, reply, token, expiresAt);
  } catch (err) {
    app.log.warn({ err }, "Couldn't prolong a sign-in");
  }
}

function setSessionCookie(app: FastifyInstance, reply: FastifyReply, token: string, expiresAt: Date): void {
  reply.setCookie(SESSION_COOKIE, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: app.config.appUrl.startsWith("https://"),
    expires: expiresAt,
  });
}

/** Clears the session cookie under both its names (the one from before the rename to Whispmind too). */
export function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie(SESSION_COOKIE, { path: "/" });
  reply.clearCookie(LEGACY_SESSION_COOKIE, { path: "/" });
}
