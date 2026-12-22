import { randomUUID } from "node:crypto";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { and, asc, eq } from "drizzle-orm";
import {
  atLeast,
  automationInput,
  automationTriggerSchema,
  buttonStepSchema,
  filterGroupLeaves,
  isActiveFilter,
  isRelationIdentityOperator,
  isTimeZone,
  readConditions,
  runAutomationInput,
  t,
  type AutomationCondition,
  type ButtonStep,
} from "@whispmind/shared";
import { automationRuns, automations } from "../db/schema.js";
import { HttpError, notFound, parseBody, requireUser } from "../http.js";
import { getPageRole, requirePageRole } from "../permissions.js";
import { listProperties } from "../databases.js";
import { currentTokenScope } from "../api-tokens.js";
import { auditPlace, CONDITION_REFUSED_TYPES, SHOWN_RUNS, toAutomation } from "../automations.js";
import { checkNotifyColumns, checkNotifySteps } from "../buttons.js";
import { aiReadsRow, checkAiStep, HIDDEN_AI_STEP } from "../ai-step.js";
import { getInstanceSettings } from "../settings.js";
import { importCaller } from "../image-import.js";
import { audit, automationTarget, changedKeys } from "../audit.js";
import type { UserRow } from "../users.js";

type Input = ReturnType<typeof automationInput.parse>;
type AutomationRow = typeof automations.$inferSelect;

/** What a person sets of an automation, for the activity log's "changed: …" (the keys only, never the values). */
const settings = (a: AutomationRow) => ({
  name: a.name,
  enabled: a.enabled,
  trigger: a.trigger,
  conditions: a.conditions ?? [],
  steps: a.steps,
  timeZone: a.timeZone,
  runsAs: a.createdBy,
});

/** A step that reads or changes the current row, which a schedule doesn't have. */
const needsRow = (s: ButtonStep) =>
  s.type === "update_row" ||
  (s.type === "append_page" && !s.pageId) ||
  (s.type === "notify" && s.to.some((target) => target.kind === "people")) ||
  aiReadsRow(s);

/**
 * A step as someone who can't edit the database sees it: only its type, for those that can hold secrets or name people,
 * and for the AI step, whose instructions are its author's.
 */
function hidden(step: ButtonStep): ButtonStep {
  if (step.type === "ai") return HIDDEN_AI_STEP;
  if (step.type === "webhook") return { type: "webhook", url: "" };
  if (step.type === "notify") return { type: "notify", to: [], title: "" };
  return step;
}

/** A condition as someone who can't edit the database sees it: a weather condition without its place. */
function hiddenCondition(condition: AutomationCondition): AutomationCondition {
  return condition.type === "weather" ? { ...condition, place: { name: "", latitude: 0, longitude: 0 } } : condition;
}

/** A database's automations, set up by the people who may edit it. */
export const automationRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  function requireDatabase(userId: string, databaseId: string) {
    const { page } = requirePageRole(db, userId, databaseId, "editor");
    if (page.kind !== "database") throw notFound();
    return page;
  }

  /** The columns a trigger, a condition or a step may name: those of the database, and none for a personal routine. */
  const columnsOf = (databaseId: string | null) => (databaseId ? listProperties(db, databaseId) : []);

  /** The trigger's column must exist, with the right type; the time zone must be one the server knows. */
  function checkTrigger(databaseId: string | null, input: Input) {
    if (input.timeZone && !isTimeZone(input.timeZone)) throw new HttpError(400, "bad_time_zone", t("recurrence.badTimeZone"));
    // The other triggers are about the rows of a database.
    if (!databaseId && input.trigger.type !== "schedule") throw new HttpError(400, "bad_trigger", t("automation.badTrigger"));
    if (input.trigger.type === "row_added") return;
    if (input.trigger.type === "row_removed") {
      // The row is in the trash: its values as they were can be read (automations.ts, rowRemoved), it can't be changed
      // or written into.
      if (input.steps.some((s) => s.type === "update_row" || (s.type === "append_page" && !s.pageId)))
        throw new HttpError(400, "bad_step", t("automation.removedNoChange"));
      return;
    }
    if (input.trigger.type === "schedule") {
      const trigger = input.trigger;
      if (trigger.frequency === "weekly" && !trigger.weekdays.length) throw new HttpError(400, "no_weekday", t("recurrence.noWeekday"));
      if (!isTimeZone(trigger.timeZone)) throw new HttpError(400, "bad_time_zone", t("recurrence.badTimeZone"));
      if (trigger.endDate && trigger.endDate < trigger.startDate) throw new HttpError(400, "bad_trigger", t("automation.badEndDate"));
      // No row to change or read: a schedule adds rows, creates pages, tells chosen people or calls webhooks.
      if (input.steps.some(needsRow)) throw new HttpError(400, "bad_step", t("automation.scheduleNoRow"));
      return;
    }
    const prop = columnsOf(databaseId).find((p) => p.id === (input.trigger as { propertyId: string }).propertyId);
    if (!prop || (input.trigger.type === "date_reached" && prop.type !== "date")) throw new HttpError(400, "bad_trigger", t("automation.badTrigger"));
  }

  /**
   * Row conditions name columns of the database that hold their value, with an operator and a value that fit them, and
   * need a row (not on a schedule). Weather conditions need the weather turned on.
   */
  function checkConditions(databaseId: string | null, input: Input) {
    const conditions = input.conditions ?? [];
    if (conditions.some((c) => c.type === "row") && input.trigger.type === "schedule")
      throw new HttpError(400, "bad_condition", t("automation.conditionNoRow"));
    const properties = columnsOf(databaseId);
    for (const c of conditions) {
      if (c.type === "weather") {
        if (!getInstanceSettings(db).weather) throw new HttpError(400, "weather_off", t("widget.weatherOff"));
        continue;
      }
      for (const f of filterGroupLeaves(c.filter)) {
        const prop = properties.find((p) => p.id === f.propertyId);
        if (!prop || CONDITION_REFUSED_TYPES.includes(prop.type) || isRelationIdentityOperator(f.operator) || !isActiveFilter(f, { properties, rows: [] }))
          throw new HttpError(400, "bad_condition", t("automation.badCondition"));
      }
    }
  }

  /** What the steps need of the database, and who may set them up. */
  function checkSteps(req: FastifyRequest, user: UserRow, databaseId: string | null, steps: readonly ButtonStep[]) {
    checkNotifySteps(req, user, steps);
    checkNotifyColumns(columnsOf(databaseId), steps);
    checkAiStep(req, user, databaseId, steps);
  }

  /**
   * An automation runs later as whoever saved it, with all their rights. Saved with an API token, its steps may
   * therefore only name databases, pages and templates the token reaches: a token never sets up work outside its spaces.
   */
  function checkTargets(req: FastifyRequest, userId: string, steps: readonly ButtonStep[]) {
    if (!req.tokenScope) return;
    for (const step of steps) {
      const targets =
        step.type === "add_row"
          ? [step.databaseId]
          : step.type === "create_page"
            ? [step.parentId, step.templateId]
            : step.type === "append_page"
              ? [step.pageId]
              : [];
      for (const id of targets) if (id && !getPageRole(db, userId, id)) throw notFound();
    }
  }

  // Readers may list them (an agent with a read-only token reads the runs); only editors see a webhook's address and body,
  // whom a notify step tells, and what, and where a weather condition looks.
  app.get<{ Params: { id: string }; Querystring: { runs?: string } }>("/databases/:id/automations", async (req) => {
    const user = requireUser(req);
    const { page: database } = requirePageRole(db, user.id, req.params.id, "viewer");
    if (database.kind !== "database") throw notFound();
    const editor = atLeast(getPageRole(db, user.id, database.id), "editor");
    // The latest runs of each: 5 by default, up to the 20 kept.
    const runs = Number.isInteger(Number(req.query.runs)) && Number(req.query.runs) > 0 ? Number(req.query.runs) : SHOWN_RUNS;
    const list = db.select().from(automations).where(eq(automations.databaseId, database.id)).orderBy(asc(automations.createdAt)).all();
    return {
      automations: list.map((a) => {
        const automation = toAutomation(db, a, user.id, runs);
        return editor ? automation : { ...automation, steps: automation.steps.map(hidden), conditions: automation.conditions.map(hiddenCondition) };
      }),
    };
  });

  app.post<{ Params: { id: string } }>("/databases/:id/automations", async (req) => {
    const user = requireUser(req);
    const database = requireDatabase(user.id, req.params.id);
    const input = parseBody(automationInput, req.body);
    checkTrigger(database.id, input);
    checkConditions(database.id, input);
    checkSteps(req, user, database.id, input.steps);
    checkTargets(req, user.id, input.steps);
    const row = db
      .insert(automations)
      .values({
        id: randomUUID(),
        databaseId: database.id,
        name: input.name,
        enabled: input.enabled,
        trigger: input.trigger,
        steps: input.steps,
        conditions: input.conditions?.length ? input.conditions : null,
        timeZone: input.timeZone ?? null,
        createdBy: user.id,
      })
      .returning()
      .get();
    audit(db, req, { action: "automation.created", target: automationTarget(row), details: { database: database.id } });
    return { automation: toAutomation(db, row, user.id) };
  });

  /**
   * An automation this person may change: one of a database they can edit, or their own personal routine, which doesn't
   * exist for anyone else. A token works inside the spaces it was given, and a personal routine is in none.
   */
  function own(userId: string, id: string) {
    const row = db.select().from(automations).where(eq(automations.id, id)).get();
    if (!row) throw notFound();
    if (row.databaseId) requireDatabase(userId, row.databaseId);
    else if (row.createdBy !== userId || currentTokenScope()) throw notFound();
    return row;
  }

  // Whoever changes an automation becomes the one it runs as. Conditions and the time zone left out stay as they were
  // (an older app or an agent that doesn't know them doesn't drop them). Dates already due when it changes don't set it
  // off (automations.ts).
  app.put<{ Params: { id: string } }>("/automations/:id", async (req) => {
    const user = requireUser(req);
    const current = own(user.id, req.params.id);
    const parsed = parseBody(automationInput, req.body);
    const kept = parsed.conditions === undefined;
    const input: Input = {
      ...parsed,
      conditions: kept ? (readConditions(current.conditions) ?? []) : parsed.conditions,
      timeZone: parsed.timeZone === undefined ? current.timeZone : parsed.timeZone,
    };
    checkTrigger(current.databaseId, input);
    // New conditions are checked; kept ones were when saved (a column or the weather may be gone since, which makes
    // them not hold), as long as the trigger still has a row for them.
    if (!kept) checkConditions(current.databaseId, input);
    else if (input.trigger.type === "schedule" && input.conditions?.some((c) => c.type === "row"))
      throw new HttpError(400, "bad_condition", t("automation.conditionNoRow"));
    checkSteps(req, user, current.databaseId, input.steps);
    checkTargets(req, user.id, input.steps);
    const row = db
      .update(automations)
      .set({
        name: input.name,
        enabled: input.enabled,
        trigger: input.trigger,
        steps: input.steps,
        conditions: kept ? current.conditions : input.conditions?.length ? input.conditions : null,
        timeZone: input.timeZone ?? null,
        // Saved turned on, it is no longer paused by Whispmind either.
        pausedReason: input.enabled ? null : current.pausedReason,
        createdBy: user.id,
        updatedAt: new Date(),
      })
      .where(eq(automations.id, current.id))
      .returning()
      .get();
    const keys = changedKeys(settings(current), settings(row!));
    if (keys.length) audit(db, req, { action: "automation.changed", target: automationTarget(row!), details: { ...auditPlace(current), keys } });
    // What its AI step still works on answers the automation as it was.
    if (keys.some((key) => ["trigger", "steps", "runsAs"].includes(key)) || (current.enabled && !row!.enabled)) app.automations.abandon(current.id);
    return { automation: toAutomation(db, row!, user.id) };
  });

  // Pausing doesn't change who it runs as; turning it on again clears why Whispmind paused it. Turning one on is held to
  // the rules of saving it: steps that notify people, and AI steps, are turned on by a member in the app, never by a
  // guest nor with an API token (which get such automations paused from a template or a copy), and a token only turns on
  // steps that stay within its spaces.
  app.post<{ Params: { id: string } }>("/automations/:id/enabled", async (req) => {
    const user = requireUser(req);
    const current = own(user.id, req.params.id);
    const { enabled } = parseBody(automationInput.pick({ enabled: true }).required(), req.body);
    if (enabled && !current.enabled) {
      // Who may turn them on is read from the step types as stored; what they name, from the steps that can be read.
      const stored = Array.isArray(current.steps) ? (current.steps as ButtonStep[]) : [];
      checkNotifySteps(req, user, stored);
      const steps = stored.filter((s) => buttonStepSchema.safeParse(s).success);
      checkSteps(req, user, current.databaseId, steps);
      checkTargets(req, user.id, steps);
    }
    const row = db
      .update(automations)
      .set({ enabled, ...(enabled ? { pausedReason: null } : {}) })
      .where(eq(automations.id, current.id))
      .returning()
      .get();
    if (enabled !== current.enabled)
      audit(db, req, {
        action: enabled ? "automation.enabled" : "automation.disabled",
        target: automationTarget(row!),
        details: auditPlace(current),
      });
    if (current.enabled && !enabled) app.automations.abandon(current.id);
    return { automation: toAutomation(db, row!, user.id) };
  });

  // "Run now": a scheduled automation runs once at once, as the person it runs as, which only they or an administrator
  // may ask. Its schedule is unchanged. "Run again" (`runId`): the same for one of its runs that failed or was skipped,
  // whatever the trigger, on that run's row. Not open to API tokens (api-tokens.ts).
  app.post<{ Params: { id: string } }>(
    "/automations/:id/run",
    { config: { rateLimit: { max: 6, timeWindow: "1 minute", keyGenerator: importCaller } } },
    async (req) => {
      const user = requireUser(req);
      const current = own(user.id, req.params.id);
      if (current.createdBy !== user.id && user.role !== "admin") throw new HttpError(403, "not_author", t("automation.runNowAuthor"));
      const { runId } = parseBody(runAutomationInput, req.body ?? {});
      if (runId) {
        const line = db
          .select()
          .from(automationRuns)
          .where(and(eq(automationRuns.id, runId), eq(automationRuns.automationId, current.id)))
          .get();
        if (!line) throw notFound();
        if (line.status !== "error" && line.status !== "skipped") throw new HttpError(400, "not_failed", t("automation.runAgainState"));
        if (!(await app.automations.runAgain(current, line))) throw new HttpError(400, "row_gone", t("automation.runAgainRow"));
      } else {
        const trigger = automationTriggerSchema.safeParse(current.trigger);
        if (!trigger.success || trigger.data.type !== "schedule") throw new HttpError(400, "not_scheduled", t("automation.runNowSchedule"));
        await app.automations.runNow(current);
      }
      const row = db.select().from(automations).where(eq(automations.id, current.id)).get();
      return { automation: toAutomation(db, row ?? current, user.id) };
    },
  );

  app.delete<{ Params: { id: string } }>("/automations/:id", async (req) => {
    const user = requireUser(req);
    const current = own(user.id, req.params.id);
    db.delete(automations).where(eq(automations.id, current.id)).run();
    // With the AI runs of its AI step: those not over are stopped.
    app.aiRuns.forget("automation", current.id);
    audit(db, req, { action: "automation.deleted", target: automationTarget(current), details: auditPlace(current) });
    return { ok: true };
  });
};
