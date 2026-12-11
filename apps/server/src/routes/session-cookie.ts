import type { FastifyInstance, FastifyReply } from "fastify";
import { createSession, LEGACY_SESSION_COOKIE, SESSION_COOKIE } from "../auth/sessions.js";

export function startSession(app: FastifyInstance, reply: FastifyReply, userId: string, ttlMs?: number): void {
  const { token, expiresAt } = createSession(app.db, userId, ttlMs);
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
