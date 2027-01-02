import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { APP_OPENED_HEADER, AVATAR_MAX_BYTES, changedShortcuts, deleteMeInput, listText, loginInput, t, updateMeInput } from "@whispmind/shared";
import { and, count, countDistinct, eq, inArray, ne, sql } from "drizzle-orm";
import { burnPasswordCheck, hashPassword, verifyPassword } from "../auth/password.js";
import { deleteSession, deleteUserSessions, LEGACY_SESSION_COOKIE, ownLengthLeft, replaceSession, SESSION_COOKIE } from "../auth/sessions.js";
import { hashToken } from "../auth/tokens.js";
import { effectiveWorkspaceMembers, pages, users, workspaceMembers, workspaces } from "../db/schema.js";
import { forbidden, HttpError, parseBody, requireUser } from "../http.js";
import { avatarsDir, toPublicUser, type UserRow } from "../users.js";
import { imageExtension } from "../images.js";
import { isInternal } from "../internal.js";
import { letGoOfOtherSpaces } from "../pages.js";
import { clearSessionCookie, keepSignedIn, noteAppOpened, startSession } from "./session-cookie.js";
import { guestsAllowed, guestsOff, isGuest } from "../guests.js";
import { passwordAllowed, ssoOnlyMessage } from "./sso.js";
import { startTwoFactorChallenge } from "./two-factor.js";
import { audit } from "../audit.js";
import { placesOf } from "../home.js";

/** Wrong passwords allowed for one account before it has to wait. */
const LOGIN_FAILURES_MAX = 20;
const LOGIN_FAILURE_WINDOW_MS = 15 * 60_000;

export const authRoutes: FastifyPluginAsync = async (app) => {
  // Wrong passwords for one account, whatever address they come from (the limit per address is spread over many by a botnet).
  const failures = new Map<string, number[]>();
  const recentFailures = (email: string, now = Date.now()) => (failures.get(email) ?? []).filter((at) => now - at < LOGIN_FAILURE_WINDOW_MS);
  const failed = (req: FastifyRequest, email: string, user?: UserRow) => {
    audit(app.db, req, { action: "auth.login_failed", actor: user ?? null, details: { email, reason: "bad_credentials" } });
    const now = Date.now();
    failures.set(email, [...recentFailures(email, now), now]);
    if (failures.size > 5000) for (const [k] of failures) if (!recentFailures(k, now).length) failures.delete(k);
    return new HttpError(401, "bad_credentials", t("error.badCredentials"));
  };

  app.post("/login", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req, reply) => {
    const input = parseBody(loginInput, req.body);
    if (recentFailures(input.email).length >= LOGIN_FAILURES_MAX) throw new HttpError(429, "too_many_requests", t("error.tooManyRequests"));
    const user = app.db.select().from(users).where(eq(users.email, input.email)).get();
    if (!user) {
      await burnPasswordCheck(input.password);
      throw failed(req, input.email);
    }
    if (!(await verifyPassword(user.passwordHash, input.password))) throw failed(req, input.email, user);
    const refused = (reason: string) => audit(app.db, req, { action: "auth.login_failed", actor: user, details: { email: input.email, reason } });
    if (user.disabled) {
      refused("disabled");
      throw new HttpError(403, "disabled", t("error.accountDisabled"));
    }
    if (!passwordAllowed(app, user.role)) {
      refused("sso_only");
      throw new HttpError(403, "sso_only", ssoOnlyMessage());
    }
    if (isGuest(user) && !guestsAllowed(app.db)) {
      refused("guests_off");
      throw guestsOff();
    }
    failures.delete(input.email);
    // The password alone is not enough: the code from the authenticator app comes next (POST /login/2fa).
    if (user.totpSecret) {
      startTwoFactorChallenge(app, reply, user.id);
      return { twoFactorRequired: true };
    }
    startSession(app, reply, user.id);
    audit(app.db, req, { action: "auth.login", actor: user, details: { method: "password" } });
    return { user: toPublicUser(user) };
  });

  app.post("/logout", async (req, reply) => {
    if (req.user) audit(app.db, req, { action: "auth.logout" });
    // Both names: a browser may still hold the cookie from before the rename to Whispmind next to the new one.
    for (const name of [SESSION_COOKIE, LEGACY_SESSION_COOKIE]) {
      const token = req.cookies[name];
      // Only the end of a real session closes something: anybody can send this request, with any cookie.
      if (token && deleteSession(app.db, token)) app.liveSessions.endSession(hashToken(token));
    }
    clearSessionCookie(reply);
    return { ok: true };
  });

  // With `places=true`, also the ids of their home page, start page, inbox and journal.
  app.get<{ Querystring: { places?: string } }>("/me", async (req, reply) => {
    const user = requireUser(req);
    // The app says when its person has just opened it: it asks this at other times too, by itself. Where single sign-on
    // has become the only way in, sign-ins from before end when they were going to.
    if (req.sessionToken && req.headers[APP_OPENED_HEADER]) {
      noteAppOpened(app, reply, req.sessionToken);
      if (passwordAllowed(app, user.role)) keepSignedIn(app, reply, req.sessionToken);
    }
    return { user: toPublicUser(user), ...(req.query.places === "true" ? { places: placesOf(app.db, user.id) } : {}) };
  });

  app.patch("/me", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req, reply) => {
    const user = requireUser(req);
    const input = parseBody(updateMeInput, req.body);
    // Only the person decides, in the app, that the assistant's changes need no press: no plugin acting for them does.
    if (input.applyAiChanges !== undefined && isInternal(req.headers)) throw forbidden();
    const changesEmail = input.email !== undefined && input.email !== user.email;
    if (changesEmail || input.newPassword) {
      if (!input.currentPassword || !(await verifyPassword(user.passwordHash, input.currentPassword))) {
        throw new HttpError(400, "bad_password", t("error.badCurrentPassword"));
      }
    }
    if (
      changesEmail &&
      app.db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.email, input.email!), ne(users.id, user.id)))
        .get()
    ) {
      throw new HttpError(409, "email_taken", t("error.emailUsed"));
    }
    const set: Partial<typeof users.$inferInsert> = {};
    if (input.name !== undefined) set.name = input.name;
    if (input.locale !== undefined) set.locale = input.locale;
    if (input.dailyNotes !== undefined) set.dailyNotes = input.dailyNotes;
    if (input.localGraph !== undefined) set.localGraph = input.localGraph;
    if (input.blockRestore !== undefined) set.blockRestore = input.blockRestore;
    if (input.pdfPreview !== undefined) set.pdfPreview = input.pdfPreview;
    if (input.pageProperties !== undefined) set.pageProperties = input.pageProperties;
    if (input.nameNewPages !== undefined) set.nameNewPages = input.nameNewPages;
    if (input.fullWidthPages !== undefined) set.fullWidthPages = input.fullWidthPages;
    if (input.defaultCurrency !== undefined) set.defaultCurrency = input.defaultCurrency;
    if (input.shortcuts !== undefined) set.shortcuts = changedShortcuts(input.shortcuts);
    if (input.applyAiChanges !== undefined) set.applyAiChanges = input.applyAiChanges;
    if (changesEmail) set.email = input.email;
    if (input.newPassword) set.passwordHash = await hashPassword(input.newPassword);
    const updated = Object.keys(set).length ? app.db.update(users).set(set).where(eq(users.id, user.id)).returning().get() : user;
    if (changesEmail) audit(app.db, req, { action: "account.email_changed", details: { from: user.email, to: input.email } });
    if (input.newPassword) audit(app.db, req, { action: "account.password_changed" });
    if (input.newPassword) {
      // Signs out every other device; this one gets a fresh session. One through single sign-on still ends when it was
      // going to: the provider has to be asked again by then.
      const left = req.sessionToken ? ownLengthLeft(app.db, req.sessionToken) : undefined;
      deleteUserSessions(app.db, user.id, req.sessionToken);
      const token = startSession(app, reply, user.id, left);
      if (req.sessionToken) replaceSession(app.db, req.sessionToken, token);
      // Once the answer has gone out: this device's editors come back at once, and need the new cookie by then.
      (req.afterReply ??= []).push(() => app.liveSessions.endUser(user.id));
    }
    return { user: toPublicUser(updated) };
  });

  app.post("/me/avatar", async (req) => {
    const user = requireUser(req);
    const file = await req.file();
    if (!file) throw new HttpError(400, "no_file", t("error.noFile"));
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of file.file) {
      size += chunk.length;
      if (size > AVATAR_MAX_BYTES) throw new HttpError(413, "too_large", t("error.imageTooLarge"));
      chunks.push(chunk);
    }
    const data = Buffer.concat(chunks);
    // The type comes from the file content, not from what the browser claims.
    const ext = imageExtension(data);
    if (!ext) throw new HttpError(400, "bad_image", t("error.imageFormat"));
    const dir = avatarsDir(app.config.dataDir);
    fs.mkdirSync(dir, { recursive: true });
    const name = `${user.id}-${randomBytes(6).toString("hex")}${ext}`;
    fs.writeFileSync(path.join(dir, name), data);
    removeAvatarFile(user.avatar);
    const updated = app.db.update(users).set({ avatar: name }).where(eq(users.id, user.id)).returning().get();
    return { user: toPublicUser(updated) };
  });

  app.delete("/me/avatar", async (req) => {
    const user = requireUser(req);
    removeAvatarFile(user.avatar);
    const updated = app.db.update(users).set({ avatar: null }).where(eq(users.id, user.id)).returning().get();
    return { user: toPublicUser(updated) };
  });

  // Deletes the account and everything only it had: its personal space, and the shared spaces nobody else is in.
  app.delete("/me", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req, reply) => {
    const user = requireUser(req);
    const input = parseBody(deleteMeInput, req.body);
    if (!(await verifyPassword(user.passwordHash, input.password))) throw new HttpError(400, "bad_password", t("error.badCurrentPassword"));
    const db = app.db;
    const others = db.select({ n: count() }).from(users).where(ne(users.id, user.id)).get()?.n ?? 0;
    if (user.role === "admin" && others > 0) {
      const otherAdmins =
        db
          .select({ n: count() })
          .from(users)
          .where(and(eq(users.role, "admin"), eq(users.disabled, false), ne(users.id, user.id)))
          .get()?.n ?? 0;
      if (otherAdmins === 0) throw new HttpError(409, "last_admin", t("error.lastAdminDelete"));
    }

    const mine = db
      .select({ id: workspaces.id, name: workspaces.name, kind: workspaces.kind, role: workspaceMembers.role })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .where(eq(workspaceMembers.userId, user.id))
      .all();
    // Others in the space, by themselves or through a group.
    const members = (workspaceId: string, role?: "owner") =>
      db
        .select({ n: countDistinct(effectiveWorkspaceMembers.userId) })
        .from(effectiveWorkspaceMembers)
        .where(
          and(
            eq(effectiveWorkspaceMembers.workspaceId, workspaceId),
            ne(effectiveWorkspaceMembers.userId, user.id),
            ...(role ? [eq(effectiveWorkspaceMembers.role, role)] : []),
          ),
        )
        .get()?.n ?? 0;
    const toDelete: string[] = [];
    const blocking: string[] = [];
    for (const ws of mine) {
      if (ws.kind === "personal" || members(ws.id) === 0) toDelete.push(ws.id);
      // Others work in it: someone has to own it first.
      else if (ws.role === "owner" && members(ws.id, "owner") === 0) blocking.push(ws.name);
    }
    if (blocking.length) throw new HttpError(409, "sole_owner", t("error.soleOwner", { names: listText(blocking) }));

    // Written before the account goes: the line keeps the person's name.
    audit(db, req, { action: "account.deleted", details: { spacesDeleted: toDelete.length } });
    // Their AI runs stop at once, the call to the AI service under way too, instead of at their next step.
    app.aiRuns.delete(user.id);
    db.transaction((tx) => {
      for (const workspaceId of toDelete) {
        // Pages of other spaces that an earlier version left below theirs stay, at the top of their own space.
        const own = tx.select({ id: pages.id }).from(pages).where(eq(pages.workspaceId, workspaceId)).all();
        letGoOfOtherSpaces(tx, { id: own.map((p) => p.id), workspaceId }, { forGood: true });
      }
      if (toDelete.length) tx.delete(workspaces).where(inArray(workspaces.id, toDelete)).run();
      // Rows that name them are written anew for the search, without the name (search-index.ts).
      tx.run(sql`INSERT OR IGNORE INTO search_stale (page_id) SELECT id FROM pages WHERE kind = 'row' AND instr(props, ${user.id}) > 0`);
      // Sessions, memberships and shares go with the account; what it wrote in shared spaces stays.
      tx.delete(users).where(eq(users.id, user.id)).run();
    });
    // Everybody's editors are closed too, whatever comes of the rest: others may have had pages of the deleted spaces open.
    req.pagesGone = true;
    app.liveSessions.endUser(user.id);
    removeAvatarFile(user.avatar);
    clearSessionCookie(reply);
    return { ok: true };
  });

  function removeAvatarFile(name: string | null) {
    if (name) fs.rmSync(path.join(avatarsDir(app.config.dataDir), path.basename(name)), { force: true });
  }
};
