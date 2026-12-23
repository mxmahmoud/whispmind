import { and, eq, gt, lt } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { sessions, users } from "../db/schema.js";
import { hashToken, newToken } from "./tokens.js";

export const SESSION_COOKIE = "whispmind_session";
/** The session cookie's name before the rename to Whispmind: still read, so that people stay signed in. */
export const LEGACY_SESSION_COOKIE = "nootion_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function createSession(db: Db, userId: string, ttlMs = SESSION_TTL_MS): { token: string; expiresAt: Date } {
  const token = newToken();
  const expiresAt = new Date(Date.now() + ttlMs);
  db.insert(sessions).values({ tokenHash: hashToken(token), userId, expiresAt }).run();
  return { token, expiresAt };
}

export function findSessionUser(db: Db, token: string) {
  return findSessionUserByHash(db, hashToken(token));
}

/** The same by the token's hash: all that an open editor or event stream keeps of the session it was opened with. */
export function findSessionUserByHash(db: Db, tokenHash: string) {
  const row = db
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date())))
    .get();
  if (!row || row.user.disabled) return null;
  return row.user;
}

/** Ends the session of this token; returns whether there was one. */
export function deleteSession(db: Db, token: string): boolean {
  return db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token))).run().changes > 0;
}

export function deleteUserSessions(db: Db, userId: string): void {
  db.delete(sessions).where(eq(sessions.userId, userId)).run();
}

export function purgeExpiredSessions(db: Db): void {
  db.delete(sessions).where(lt(sessions.expiresAt, new Date())).run();
}
