import type { FastifyInstance, FastifyReply } from "fastify";
import { deviceOf } from "../auth/devices.js";
import { createSession, LEGACY_SESSION_COOKIE, noteOpening, prolongSession, SESSION_COOKIE } from "../auth/sessions.js";

/** Signs a person in on the device that asks; returns the token of the sign-in. */
export function startSession(app: FastifyInstance, reply: FastifyReply, userId: string, ttlMs?: number): string {
  const { token, expiresAt } = newSession(app, reply, userId, ttlMs);
  setSessionCookie(app, reply, token, expiresAt);
  return token;
}

/** The same without the cookie, for a sign-in that more than one answer hands out (routes/desktop.ts). */
export function newSession(app: FastifyInstance, reply: FastifyReply, userId: string, ttlMs?: number): { token: string; expiresAt: Date } {
  return createSession(app.db, userId, ttlMs, deviceAsking(app, reply));
}

/** The kind of device a request comes from. On somebody's own computer, only the app opens Whispmind. */
function deviceAsking(app: FastifyInstance, reply: FastifyReply) {
  const device = deviceOf(reply.request.headers["user-agent"]);
  return app.config.desktop ? { system: null, ...device, app: true, browser: null } : device;
}

/** Notes, for the list of where a person is signed in, that they have just opened the app. It never makes a request fail. */
export function noteAppOpened(app: FastifyInstance, reply: FastifyReply, token: string): void {
  try {
    noteOpening(app.db, token, deviceAsking(app, reply));
  } catch (err) {
    app.log.warn({ err }, "Couldn't note that the app was opened");
  }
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

export function setSessionCookie(app: FastifyInstance, reply: FastifyReply, token: string, expiresAt: Date): void {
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
