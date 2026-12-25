import { and, eq, gt, lt } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { sessions, users } from "../db/schema.js";
import { hashToken, newToken } from "./tokens.js";

export const SESSION_COOKIE = "whispmind_session";
/** The session cookie's name before the rename to Whispmind: still read, so that people stay signed in. */
export const LEGACY_SESSION_COOKIE = "nootion_session";
const DAY_MS = 24 * 60 * 60 * 1000;
export const SESSION_TTL_MS = 30 * DAY_MS;
/** A sign-in is prolonged when its person opens the app and less than this is left: at most once in nine days. */
export const SESSION_PROLONG_BELOW_MS = 21 * DAY_MS;
/** However often it is prolonged, a sign-in ends this long after the person signed in. */
export const SESSION_MAX_MS = 365 * DAY_MS;

/**
 * How the token of a sign-in that may be prolonged begins; no random token has a dot. Only the hash of the whole token
 * is stored, so nobody can give the mark to a sign-in that was made without it.
 */
const LASTING = "l.";

/** Signs a person in. With `ttlMs` (single sign-on) the sign-in lasts exactly that long and is never prolonged. */
export function createSession(db: Db, userId: string, ttlMs?: number): { token: string; expiresAt: Date } {
  const token = ttlMs === undefined ? LASTING + newToken() : newToken();
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + (ttlMs ?? SESSION_TTL_MS));
  db.insert(sessions).values({ tokenHash: hashToken(token), userId, createdAt, expiresAt }).run();
  return { token, expiresAt };
}

const storedSession = (db: Db, token: string) =>
  db
    .select({ createdAt: sessions.createdAt, expiresAt: sessions.expiresAt, disabled: users.disabled, ssoSubject: users.ssoSubject })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.tokenHash, hashToken(token)))
    .get();

/**
 * Whether a sign-in may be prolonged. Of the tokens made before the mark existed: those given the full 30 days (to the
 * minute: both times were read one after the other), to somebody who never came through single sign-on, whose sign-ins may
 * have been given as long.
 */
const isLasting = (token: string, row: NonNullable<ReturnType<typeof storedSession>>) =>
  token.startsWith(LASTING) || (!row.ssoSubject && row.expiresAt.getTime() - row.createdAt.getTime() > SESSION_TTL_MS - 60_000);

/**
 * What is left, in milliseconds, of a sign-in that was given a length of its own; undefined for any other. The one that
 * takes its place, after a new password, is given no more.
 */
export function ownLengthLeft(db: Db, token: string): number | undefined {
  const row = storedSession(db, token);
  return row && !isLasting(token, row) ? row.expiresAt.getTime() - Date.now() : undefined;
}

/**
 * Makes a sign-in last 30 days from now, when less than three weeks of it are left; returns its new end, or null when
 * nothing changed. It never brings back one that has ended, never shortens one (a clock that was set back), and never
 * goes past SESSION_MAX_MS. Whether the person is there is for the caller to know.
 */
export function prolongSession(db: Db, token: string): Date | null {
  const row = storedSession(db, token);
  if (!row || row.disabled) return null;
  const now = Date.now();
  const [created, expires] = [row.createdAt.getTime(), row.expiresAt.getTime()];
  if (expires <= now || expires - now >= SESSION_PROLONG_BELOW_MS) return null;
  if (!isLasting(token, row)) return null;
  const until = new Date(Math.min(now + SESSION_TTL_MS, created + SESSION_MAX_MS));
  if (until <= row.expiresAt) return null;
  return db.update(sessions).set({ expiresAt: until }).where(eq(sessions.tokenHash, hashToken(token))).run().changes > 0 ? until : null;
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
