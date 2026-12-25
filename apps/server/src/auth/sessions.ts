import { and, eq, gt, isNull, lt, ne, or } from "drizzle-orm";
import type { SignInDevice, SignIns } from "@whispmind/shared";
import type { Db } from "../db/index.js";
import { pushSubscriptions, sessions, users } from "../db/schema.js";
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
/** When a sign-in last opened the app is written down at most this often. */
const OPENING_NOTED_EVERY_MS = 60 * 60 * 1000;

/**
 * How the token of a sign-in that may be prolonged begins; no random token has a dot. Only the hash of the whole token
 * is stored, so nobody can give the mark to a sign-in that was made without it.
 */
const LASTING = "l.";

/** Signs a person in. With `ttlMs` (single sign-on) the sign-in lasts exactly that long and is never prolonged. */
export function createSession(db: Db, userId: string, ttlMs?: number, device: SignInDevice | null = null): { token: string; expiresAt: Date } {
  const token = ttlMs === undefined ? LASTING + newToken() : newToken();
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + (ttlMs ?? SESSION_TTL_MS));
  db.insert(sessions).values({ tokenHash: hashToken(token), userId, createdAt, expiresAt, device, lastOpenedAt: createdAt }).run();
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

/**
 * Notes that the app was opened with this sign-in, unless it was within the last hour, and on what kind of device, for a
 * sign-in from before that was kept.
 */
export function noteOpening(db: Db, token: string, device: SignInDevice | null): void {
  const mine = eq(sessions.tokenHash, hashToken(token));
  const row = db.select({ device: sessions.device, lastOpenedAt: sessions.lastOpenedAt }).from(sessions).where(mine).get();
  const now = new Date();
  if (!row || (row.lastOpenedAt && now.getTime() - row.lastOpenedAt.getTime() < OPENING_NOTED_EVERY_MS)) return;
  db.update(sessions)
    .set({ lastOpenedAt: now, device: row.device ?? device })
    .where(mine)
    .run();
}

/** What a sign-in is called in the list of its person: neither its token nor the hash that is stored, and no way to them. */
const signInId = (tokenHash: string) => hashToken(`sign-in ${tokenHash}`).slice(0, 32);

const validSessions = (db: Db, userId: string) =>
  db
    .select()
    .from(sessions)
    .where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, new Date())))
    .all();

/** Where a person is signed in, the sign-in that asks (its token) first, then those that opened the app last. */
export function listSignIns(db: Db, userId: string, token: string): SignIns {
  const mine = hashToken(token);
  const rows = validSessions(db, userId);
  const known = new Set(rows.map((r) => r.tokenHash));
  const last = (r: (typeof rows)[number]) => (r.lastOpenedAt ?? r.createdAt).getTime();
  const notified = db.select({ session: pushSubscriptions.sessionHash }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId)).all();
  return {
    signIns: rows
      .sort((a, b) => Number(b.tokenHash === mine) - Number(a.tokenHash === mine) || last(b) - last(a))
      .map((r) => ({
        id: signInId(r.tokenHash),
        device: r.device,
        createdAt: r.createdAt.toISOString(),
        lastOpenedAt: r.lastOpenedAt?.toISOString() ?? null,
        current: r.tokenHash === mine,
      })),
    onlyNotified: notified.filter((n) => !n.session || !known.has(n.session)).length,
  };
}

/** The sign-in of this person that goes by this id in their list, or undefined. */
export const findSignIn = (db: Db, userId: string, id: string) => validSessions(db, userId).find((r) => signInId(r.tokenHash) === id);

/**
 * Ends the session with this hash, and the notifications of its device with it; returns whether there was one. Whoever ends
 * one also closes what is open with it (live-sessions.ts). One that merely runs out keeps its notifications: people signed in
 * through single sign-on would lose them every day.
 */
export function endSession(db: Db, tokenHash: string): boolean {
  return db.transaction((tx) => {
    tx.delete(pushSubscriptions).where(eq(pushSubscriptions.sessionHash, tokenHash)).run();
    return tx.delete(sessions).where(eq(sessions.tokenHash, tokenHash)).run().changes > 0;
  });
}

/** Ends the session of this token; returns whether there was one. */
export const deleteSession = (db: Db, token: string): boolean => endSession(db, hashToken(token));

/** Takes away the notifications of the person's devices whose sign-in nobody knows. */
export function forgetUnknownDevices(db: Db, userId: string): void {
  db.delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, userId), isNull(pushSubscriptions.sessionHash)))
    .run();
}

/**
 * Ends every sign-in of a person but `keep` (its token), and all notifications that don't belong to that one, also those of
 * devices whose sign-in ran out or isn't known. Returns the hashes of the sessions that ended, and whether anything did.
 */
export function deleteUserSessions(db: Db, userId: string, keep?: string | null): { sessions: string[]; any: boolean } {
  const kept = keep ? hashToken(keep) : undefined;
  return db.transaction((tx) => {
    const devices = tx
      .delete(pushSubscriptions)
      .where(and(eq(pushSubscriptions.userId, userId), kept ? or(isNull(pushSubscriptions.sessionHash), ne(pushSubscriptions.sessionHash, kept)) : undefined))
      .run().changes;
    const ended = tx
      .delete(sessions)
      .where(and(eq(sessions.userId, userId), kept ? ne(sessions.tokenHash, kept) : undefined))
      .returning({ hash: sessions.tokenHash })
      .all()
      .map((r) => r.hash);
    return { sessions: ended, any: devices + ended.length > 0 };
  });
}

/** Ends a session that another one of the same device takes the place of: its notifications go on with that one. */
export function replaceSession(db: Db, token: string, by: string): void {
  db.transaction((tx) => {
    tx.update(pushSubscriptions).set({ sessionHash: hashToken(by) }).where(eq(pushSubscriptions.sessionHash, hashToken(token))).run();
    tx.delete(sessions).where(eq(sessions.tokenHash, hashToken(token))).run();
  });
}

export function purgeExpiredSessions(db: Db): void {
  db.delete(sessions).where(lt(sessions.expiresAt, new Date())).run();
}
