import type { FastifyInstance } from "fastify";
import { and, eq, isNotNull, isNull, lte } from "drizzle-orm";
import { atLeast, dayIn, intlLocale, nextOccurrence, recurrenceInput, t, tIn, type Locale, type Recurrence, type RecurrenceRule } from "@whispmind/shared";
import type { Db } from "./db/index.js";
import { pages, recurrences, users } from "./db/schema.js";
import { withinSpaces } from "./api-tokens.js";
import { mayStillEnter } from "./guests.js";
import { getPageMeta } from "./pages.js";
import { addNotification } from "./notifications.js";
import { getPageRole, pageReader } from "./permissions.js";
import { whyNotCopied } from "./templates.js";
import { ACT_AS_HEADER, INTERNAL_HEADER, INTERNAL_SECRET } from "./internal.js";
import { originHeader } from "./origin.js";

type RecurrenceRow = typeof recurrences.$inferSelect;

/** Why a run fails, where it says nothing that a reader of the template may not know. */
const GONE = {
  owner: "The person who set this up no longer has an account.",
  template: "The template is gone.",
  parent: "The page to put them in is gone.",
  guests: "The person who set this up is a guest, and guests are turned off on this server.",
};
const FOR_EVERYONE = new Set<string | null>([null, ...Object.values(GONE)]);

/**
 * A schedule as `viewerId` sees it. Only the person it runs as is told why a run failed: the reason comes from what was done with their
 * rights, and may name people and rows that somebody who can only read the template doesn't know of (as shownRuns does for routines).
 */
export function toRecurrence(row: RecurrenceRow, viewerId: string): Recurrence {
  return {
    ...recurrenceInput.parse(row.rule),
    templateId: row.templateId,
    nextRunAt: row.nextRunAt?.toISOString() ?? null,
    lastRunAt: row.lastRunAt?.toISOString() ?? null,
    lastError: row.createdBy === viewerId || FOR_EVERYONE.has(row.lastError) ? row.lastError : t("recurrence.errorForOwner"),
  };
}

/** When a rule runs next, from now on; null when paused. */
export function nextRun(rule: RecurrenceRule, now = new Date()): Date | null {
  return rule.enabled ? nextOccurrence(rule, now) : null;
}

/** A schedule stopped because others may edit its template who can't edit the place it copies it to (whyNotCopied). */
class TemplateStopped extends Error {}

/**
 * Makes the pages and rows of recurring templates when their time comes, as the person who set them up. A run missed
 * while the server was off happens once when it starts again, not once per missed time.
 */
export function createRecurrences(app: FastifyInstance) {
  const { db } = app;

  async function call<T>(userId: string, locale: string, url: string, body: unknown): Promise<T> {
    const res = await app.inject({
      method: "POST",
      url: `/api${url}`,
      // What it makes counts as a schedule's change (automations may tell it apart from a person's).
      headers: {
        [ACT_AS_HEADER]: userId,
        [INTERNAL_HEADER]: INTERNAL_SECRET,
        ...originHeader("schedule"),
        "accept-language": locale,
        "content-type": "application/json",
      },
      payload: JSON.stringify(body),
    });
    const json = res.body ? JSON.parse(res.body) : {};
    if (res.statusCode >= 400) throw new Error(json.message ?? `HTTP ${res.statusCode}`);
    return json as T;
  }

  /** Makes one page or row from the template. */
  async function make(row: RecurrenceRow, at: Date) {
    const rule = recurrenceInput.parse(row.rule);
    const author = db.select().from(users).where(eq(users.id, row.createdBy)).get();
    if (!author || author.disabled) throw new Error(GONE.owner);
    // Not made up for once guests are allowed again: it goes on at the next time.
    if (!mayStillEnter(db, author)) throw new Error(GONE.guests);
    const template = getPageMeta(db, row.templateId);
    /** A page that was moved out of the spaces of the token with which this was set up. */
    const beyond = (page: { workspaceId: string }) => {
      if (row.spaces && !row.spaces.includes(page.workspaceId)) throw new Error(tIn(author.locale as Locale, "routine.notice.beyondToken"));
    };
    if (template) beyond(template);
    if (!template?.template || !atLeast(getPageRole(db, author.id, template.id), "viewer")) throw new Error(GONE.template);
    const locale = author.locale as Locale;
    const date = dayIn(at, rule.timeZone);
    const label = new Date(`${date}T12:00:00Z`).toLocaleDateString(intlLocale(locale), {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
    const name = template.title.trim() || tIn(locale, "common.untitled");
    /** Before anything is made. */
    const mayCopyTo = (target: string) => {
      const why = whyNotCopied(db, author, locale, template.id, target);
      if (why) throw new TemplateStopped(why);
    };
    const title = `${name} — ${label}`;
    if (template.kind === "row" && template.parentId) {
      mayCopyTo(template.parentId);
      const values = rule.dateProperty ? { [rule.dateProperty]: { start: date, end: null } } : {};
      // With its title from the start: the people it mentions are told as it is made, and routines read it then. `today`: the day it
      // is made for, in the rule's time zone, which the columns' default dates count from.
      await call(author.id, locale, `/databases/${template.parentId}/rows`, { templateId: template.id, title, values, today: date });
      return;
    }
    const parent = rule.parentId ? getPageMeta(db, rule.parentId) : null;
    if (!parent) throw new Error(GONE.parent);
    beyond(parent);
    mayCopyTo(parent.id);
    const made = await call<{ page: { id: string } }>(author.id, locale, "/pages", { workspaceId: parent.workspaceId, parentId: parent.id, title });
    await call(author.id, locale, `/pages/${made.page.id}/apply-template`, { templateId: template.id });
  }

  /** Tells whoever set up a schedule that it stopped, which they would otherwise only find in the template. */
  async function tellStopped(row: RecurrenceRow, why: string) {
    const name = getPageMeta(db, row.templateId)?.title.trim();
    await addNotification(app, {
      userId: row.createdBy,
      pageId: row.templateId,
      key: `schedule:${row.templateId}`,
      kind: "system",
      title: (l) => tIn(l, "recurrence.stopped", { name: name || tIn(l, "common.untitled") }),
      body: why,
    });
  }

  let running = false;
  async function tick(now = new Date()) {
    if (running) return;
    running = true;
    try {
      const due = db
        .select()
        .from(recurrences)
        .where(and(isNotNull(recurrences.nextRunAt), lte(recurrences.nextRunAt, now)))
        .all();
      for (const row of due) {
        const rule = recurrenceInput.parse(row.rule);
        // Moved on first: a failing template doesn't run again every minute.
        db.update(recurrences)
          .set({ nextRunAt: nextRun(rule, now) })
          .where(eq(recurrences.templateId, row.templateId))
          .run();
        let error: string | null = null;
        try {
          await withinSpaces(row.spaces, () => make(row, row.nextRunAt!));
        } catch (err) {
          error = err instanceof Error ? err.message : String(err);
          app.log.warn({ err, template: row.templateId }, "A recurring template failed");
          // Once, and not at every time that it still stops for the same reason.
          if (err instanceof TemplateStopped && error !== row.lastError)
            await tellStopped(row, error).catch((failed) => app.log.warn({ err: failed, template: row.templateId }, "Couldn't tell that a schedule stopped"));
        }
        db.update(recurrences).set({ lastRunAt: now, lastError: error }).where(eq(recurrences.templateId, row.templateId)).run();
      }
    } finally {
      running = false;
    }
  }

  const timer = setInterval(() => void tick().catch((err) => app.log.warn({ err }, "Couldn't check recurring templates")), 60_000);
  timer.unref();
  return { tick, stop: () => clearInterval(timer) };
}

export type Recurrences = ReturnType<typeof createRecurrences>;

/** A schedule for who reads its template: the page that the new ones go under is named only to who can read that, too. */
const shownTo = (db: Db, viewerId: string, recurrence: Recurrence): Recurrence =>
  recurrence.parentId && !getPageRole(db, viewerId, recurrence.parentId) ? { ...recurrence, parentId: null } : recurrence;

/** The schedules of all templates this person can read. */
export function listRecurrences(db: Db, viewerId: string): Recurrence[] {
  const reader = pageReader(db, viewerId);
  return db
    .select({ recurrence: recurrences })
    .from(recurrences)
    .innerJoin(pages, eq(pages.id, recurrences.templateId))
    .where(and(eq(pages.template, true), isNull(pages.deletedAt)))
    .all()
    .filter(({ recurrence }) => reader.role(recurrence.templateId))
    .map(({ recurrence }) => shownTo(db, viewerId, toRecurrence(recurrence, viewerId)));
}

export function getRecurrence(db: Db, templateId: string, viewerId: string): Recurrence | null {
  const row = db.select().from(recurrences).where(eq(recurrences.templateId, templateId)).get();
  return row ? shownTo(db, viewerId, toRecurrence(row, viewerId)) : null;
}
