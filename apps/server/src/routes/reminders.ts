import { randomUUID } from "node:crypto";
import type { FastifyPluginAsync } from "fastify";
import { and, count, eq, isNull } from "drizzle-orm";
import { atLeast, CUSTOM_REMINDERS_MAX, pushSubscriptionInput, reminderInput, reminderPatch, SNOOZE_MAX_DAYS, snoozeInput, t } from "@whispmind/shared";
import { z } from "zod";
import { HttpError, notFound, parseBody, requireUser } from "../http.js";
import { hashToken } from "../auth/tokens.js";
import { pages, pushSubscriptions, reminders } from "../db/schema.js";
import { CUSTOM_PREFIX, listReminders, reminderOut } from "../reminders.js";
import { deviceNotices } from "../device-notices.js";
import { capture, ensureInbox } from "../inbox.js";
import { guestForbidden, isGuest } from "../guests.js";
import { writeCheck } from "../internal.js";
import { getPageRole, requirePageRole } from "../permissions.js";
import { importCaller } from "../image-import.js";

/**
 * The reminders of a person: those set on dates in pages, and those they add themselves about a page ("custom"),
 * and the devices that receive them as notifications. Each person sees and changes only their own.
 */
export const reminderRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  /** A reminder of this user, on a page they can still open, with the page; 404 otherwise. */
  const ownReminder = (userId: string, id: string) => {
    const found = db
      .select({ r: reminders, title: pages.title, icon: pages.icon })
      .from(reminders)
      .innerJoin(pages, eq(pages.id, reminders.pageId))
      .where(and(eq(reminders.id, id), eq(reminders.userId, userId)))
      .get();
    if (!found || !atLeast(getPageRole(db, userId, found.r.pageId), "viewer")) throw notFound();
    return found;
  };
  const followsPage = () => new HttpError(409, "reminder_follows_page", t("reminders.followsPage"));

  app.get<{ Querystring: { workspaceId?: string } }>("/", async (req) => ({ reminders: listReminders(db, requireUser(req).id, new Date(), req.query.workspaceId || undefined) }));

  // For the Android app, which has no push service: it asks now and then, and sets its own alarms for the reminders.
  app.get("/device", async (req) => deviceNotices(db, requireUser(req)));

  // A reminder of one's own: about a page one can read (viewer is enough), or about a new note in one's inbox.
  app.post("/", { config: { rateLimit: { max: 30, timeWindow: "1 minute", keyGenerator: importCaller } } }, async (req) => {
    const user = requireUser(req);
    const input = parseBody(reminderInput, req.body);
    // Guests have no inbox: their reminders are about a page shared with them.
    if (!input.pageId && isGuest(user)) throw guestForbidden();
    if (input.pageId) requirePageRole(db, user.id, input.pageId, "viewer");
    const open = db
      .select({ n: count() })
      .from(reminders)
      .where(and(eq(reminders.userId, user.id), eq(reminders.source, "custom"), isNull(reminders.dismissedAt)))
      .get()!.n;
    if (open >= CUSTOM_REMINDERS_MAX) throw new HttpError(409, "too_many_reminders", t("reminders.tooMany", { count: CUSTOM_REMINDERS_MAX }));
    let pageId = input.pageId;
    if (!pageId) {
      const inboxId = ensureInbox(db, user.id);
      requirePageRole(db, user.id, inboxId, "editor");
      // Whoever reads the inbox reads the note, which is made next, before anything else can happen.
      writeCheck(req.headers)?.([inboxId]);
      pageId = (await capture(db, app.collab, user.id, { title: input.text, text: "" })).id;
    }
    const row = db
      .insert(reminders)
      .values({
        id: randomUUID(),
        pageId,
        mentionId: `${CUSTOM_PREFIX}${randomUUID()}`,
        userId: user.id,
        source: "custom",
        date: input.date,
        remindAt: new Date(input.remindAt),
        text: input.text,
      })
      .returning()
      .get();
    req.changedPage = pageId;
    const page = db.select({ title: pages.title, icon: pages.icon }).from(pages).where(eq(pages.id, pageId)).get()!;
    return { reminder: reminderOut(row, page) };
  });

  // Only reminders one added oneself: those of dates change with the date in the page.
  app.patch<{ Params: { id: string } }>("/:id", async (req) => {
    const user = requireUser(req);
    const { r, title, icon } = ownReminder(user.id, req.params.id);
    if (r.source !== "custom") throw followsPage();
    const input = parseBody(reminderPatch, req.body);
    const remindAt = input.remindAt === undefined ? r.remindAt : new Date(input.remindAt);
    // A new time starts again: sent, done and "Later" are forgotten, and it counts as set now (a time long past
    // was not missed).
    const again = remindAt.getTime() !== r.remindAt.getTime();
    const row = db
      .update(reminders)
      .set({
        text: input.text ?? r.text,
        date: input.date ?? r.date,
        remindAt,
        ...(again ? { notifiedAt: null, dismissedAt: null, snoozedUntil: null, createdAt: new Date() } : {}),
      })
      .where(eq(reminders.id, r.id))
      .returning()
      .get()!;
    return { reminder: reminderOut(row, { title, icon }) };
  });

  // Also when the page can't be opened any more: it is one's own, and it still counts towards the limit.
  app.delete<{ Params: { id: string } }>("/:id", async (req) => {
    const user = requireUser(req);
    const r = db
      .select({ source: reminders.source })
      .from(reminders)
      .where(and(eq(reminders.id, req.params.id), eq(reminders.userId, user.id)))
      .get();
    if (!r) throw notFound();
    if (r.source !== "custom") throw followsPage();
    db.delete(reminders).where(eq(reminders.id, req.params.id)).run();
    return { ok: true };
  });

  // "Later", for any reminder: it goes off again then, even if it was sent or done.
  app.post<{ Params: { id: string } }>("/:id/snooze", async (req) => {
    const user = requireUser(req);
    const { r, title, icon } = ownReminder(user.id, req.params.id);
    const until = new Date(parseBody(snoozeInput, req.body).until);
    const now = new Date();
    if (until <= now || until.getTime() > now.getTime() + SNOOZE_MAX_DAYS * 86_400_000)
      throw new HttpError(400, "invalid_input", t("reminders.snoozeRange"));
    const row = db
      .update(reminders)
      .set({ snoozedUntil: until, notifiedAt: null, dismissedAt: null })
      .where(eq(reminders.id, r.id))
      .returning()
      .get()!;
    return { reminder: reminderOut(row, { title, icon }, now) };
  });

  // Done: it leaves the list. Changing the date in the page brings it back. One's own is done with also when its page can't be opened
  // any more, but not with a token, which knows only those of the pages it reaches.
  app.post<{ Params: { id: string } }>("/:id/dismiss", async (req) => {
    const user = requireUser(req);
    if (req.tokenScope) ownReminder(user.id, req.params.id);
    const done = db
      .update(reminders)
      .set({ dismissedAt: new Date() })
      .where(and(eq(reminders.id, req.params.id), eq(reminders.userId, user.id)))
      .returning({ pageId: reminders.pageId })
      .get();
    if (!done) throw notFound();
    req.changedPage = done.pageId;
    return { ok: true };
  });

  app.get("/push-key", async (req) => {
    requireUser(req);
    return { publicKey: app.notifier.publicKey() };
  });

  // It belongs to the sign-in it is made with, and ends with it (auth/sessions.ts).
  app.post("/push-subscriptions", async (req) => {
    const user = requireUser(req);
    const input = parseBody(pushSubscriptionInput, req.body);
    const set = { userId: user.id, p256dh: input.keys.p256dh, auth: input.keys.auth, sessionHash: req.sessionToken ? hashToken(req.sessionToken) : null };
    db.insert(pushSubscriptions)
      .values({ endpoint: input.endpoint, ...set })
      .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set })
      .run();
    return { ok: true };
  });

  // A device says which one it is each time the app is opened there: from then on it belongs to the sign-in it has now. It
  // had another before, or turned notifications on before this was kept. The answer says whether it still gets any.
  app.post("/push-subscriptions/here", async (req) => {
    const user = requireUser(req);
    const { endpoint } = parseBody(z.object({ endpoint: z.string().min(1).max(2000) }), req.body);
    const mine = and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, user.id));
    const found = db.select({ session: pushSubscriptions.sessionHash }).from(pushSubscriptions).where(mine).get();
    const session = req.sessionToken && hashToken(req.sessionToken);
    if (found && session && found.session !== session) db.update(pushSubscriptions).set({ sessionHash: session }).where(mine).run();
    return { on: !!found, user: user.id };
  });

  app.delete("/push-subscriptions", async (req) => {
    const user = requireUser(req);
    const { endpoint } = parseBody(z.object({ endpoint: z.string().min(1).max(2000) }), req.body);
    db.delete(pushSubscriptions)
      .where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, user.id)))
      .run();
    return { ok: true };
  });
};
