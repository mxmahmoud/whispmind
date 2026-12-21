import { randomUUID } from "node:crypto";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { asc, eq } from "drizzle-orm";
import { atLeast, automationInput, t, type ButtonStep } from "@whispmind/shared";
import { automations } from "../db/schema.js";
import { HttpError, notFound, parseBody, requireUser } from "../http.js";
import { getPageRole, requirePageRole } from "../permissions.js";
import { listProperties } from "../databases.js";
import { SHOWN_RUNS, toAutomation } from "../automations.js";
import { checkNotifyColumns, checkNotifySteps } from "../buttons.js";
import type { UserRow } from "../users.js";

/** A step that reads or changes the current row, which a schedule doesn't have. */
const needsRow = (s: ButtonStep) =>
  s.type === "update_row" || (s.type === "append_page" && !s.pageId) || (s.type === "notify" && s.to.some((target) => target.kind === "people"));

/** A step as someone who can't edit the database sees it: only its type, for those that can hold secrets or name people. */
function hidden(step: ButtonStep): ButtonStep {
  if (step.type === "webhook") return { type: "webhook", url: "" };
  if (step.type === "notify") return { type: "notify", to: [], title: "" };
  return step;
}

/** A database's automations, set up by the people who may edit it. */
export const automationRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  function requireDatabase(userId: string, databaseId: string) {
    const { page } = requirePageRole(db, userId, databaseId, "editor");
    if (page.kind !== "database") throw notFound();
    return page;
  }

  /** The trigger's column must exist, with the right type. */
  function checkTrigger(databaseId: string, input: ReturnType<typeof automationInput.parse>) {
    if (input.trigger.type === "row_added") return;
    if (input.trigger.type === "schedule") {
      const trigger = input.trigger;
      if (trigger.frequency === "weekly" && !trigger.weekdays.length) throw new HttpError(400, "no_weekday", t("recurrence.noWeekday"));
      try {
        new Intl.DateTimeFormat("en", { timeZone: trigger.timeZone });
      } catch {
        throw new HttpError(400, "bad_time_zone", t("recurrence.badTimeZone"));
      }
      if (trigger.endDate && trigger.endDate < trigger.startDate) throw new HttpError(400, "bad_trigger", t("automation.badEndDate"));
      // No row to change or read: a schedule adds rows, creates pages, tells chosen people or calls webhooks.
      if (input.steps.some(needsRow)) throw new HttpError(400, "bad_step", t("automation.scheduleNoRow"));
      return;
    }
    const prop = listProperties(db, databaseId).find((p) => p.id === (input.trigger as { propertyId: string }).propertyId);
    if (!prop || (input.trigger.type === "date_reached" && prop.type !== "date")) throw new HttpError(400, "bad_trigger", t("automation.badTrigger"));
  }

  /** What the steps need of the database, and who may set them up. */
  function checkSteps(req: FastifyRequest, user: UserRow, databaseId: string, input: ReturnType<typeof automationInput.parse>) {
    checkNotifySteps(req, user, input.steps);
    checkNotifyColumns(listProperties(db, databaseId), input.steps);
  }

  /**
   * An automation runs later as whoever saved it, with all their rights. Saved with an API token, its steps may
   * therefore only name databases, pages and templates the token reaches: a token never sets up work outside its spaces.
   */
  function checkTargets(req: FastifyRequest, userId: string, input: ReturnType<typeof automationInput.parse>) {
    if (!req.tokenScope) return;
    for (const step of input.steps) {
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
  // and whom a notify step tells, and what.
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
        const automation = toAutomation(db, a, runs);
        return editor ? automation : { ...automation, steps: automation.steps.map(hidden) };
      }),
    };
  });

  app.post<{ Params: { id: string } }>("/databases/:id/automations", async (req) => {
    const user = requireUser(req);
    const database = requireDatabase(user.id, req.params.id);
    const input = parseBody(automationInput, req.body);
    checkTrigger(database.id, input);
    checkSteps(req, user, database.id, input);
    checkTargets(req, user.id, input);
    const row = db
      .insert(automations)
      .values({
        id: randomUUID(),
        databaseId: database.id,
        name: input.name,
        enabled: input.enabled,
        trigger: input.trigger,
        steps: input.steps,
        createdBy: user.id,
      })
      .returning()
      .get();
    return { automation: toAutomation(db, row) };
  });

  function own(userId: string, id: string) {
    const row = db.select().from(automations).where(eq(automations.id, id)).get();
    if (!row) throw notFound();
    requireDatabase(userId, row.databaseId);
    return row;
  }

  // Whoever changes an automation becomes the one it runs as.
  app.put<{ Params: { id: string } }>("/automations/:id", async (req) => {
    const user = requireUser(req);
    const current = own(user.id, req.params.id);
    const input = parseBody(automationInput, req.body);
    checkTrigger(current.databaseId, input);
    checkSteps(req, user, current.databaseId, input);
    checkTargets(req, user.id, input);
    const row = db
      .update(automations)
      .set({ name: input.name, enabled: input.enabled, trigger: input.trigger, steps: input.steps, createdBy: user.id })
      .where(eq(automations.id, current.id))
      .returning()
      .get();
    return { automation: toAutomation(db, row!) };
  });

  // Pausing doesn't change who it runs as.
  app.post<{ Params: { id: string } }>("/automations/:id/enabled", async (req) => {
    const user = requireUser(req);
    const current = own(user.id, req.params.id);
    const { enabled } = parseBody(automationInput.pick({ enabled: true }).required(), req.body);
    const row = db.update(automations).set({ enabled }).where(eq(automations.id, current.id)).returning().get();
    return { automation: toAutomation(db, row!) };
  });

  app.delete<{ Params: { id: string } }>("/automations/:id", async (req) => {
    const user = requireUser(req);
    const current = own(user.id, req.params.id);
    db.delete(automations).where(eq(automations.id, current.id)).run();
    return { ok: true };
  });
};
