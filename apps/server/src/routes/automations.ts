import { randomUUID } from "node:crypto";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { and, asc, eq } from "drizzle-orm";
import {
  askRequired,
  automationCreateInput,
  automationSaveInput,
  automationTriggerSchema,
  buttonStepSchema,
  calcVariables,
  COMPUTED_TYPES,
  currentLocale,
  filterGroupLeaves,
  FORMULA_TEMPLATE,
  isActiveFilter,
  isRelationIdentityOperator,
  isTimeZone,
  namesAiResult,
  parseCalcVariable,
  readConditions,
  RESULT_VARIABLE,
  ROUTINE_LIMITS,
  runAutomationInput,
  scheduleRules,
  scopeOf,
  startsOff,
  t,
  textsOf,
  usesAi,
  type AutomationAccess,
  type AutomationCondition,
  type AutomationHold,
  type AutomationRun,
  type AutomationTrigger,
  type ButtonStep,
  type PageRole,
  type RoutineRights,
} from "@whispmind/shared";
import { z } from "zod";
import { automationRuns, automations, databaseViews } from "../db/schema.js";
import { forbidden, HttpError, notFound, parseBody, requireUser } from "../http.js";
import { getPageRole, requirePageRole } from "../permissions.js";
import { withoutTokenScope } from "../api-tokens.js";
import { findView, listProperties } from "../databases.js";
import { accessOf, auditPlace, canTry, CONDITION_REFUSED_TYPES, forgetRunTexts, SHOWN_RUNS, toAutomation, triggerOf } from "../automations.js";
import { hasNoRow, knownNames, listRoutines, ownedBy, reducedView, rightsOf, routineDetail, shownTo, type Standing } from "../routine-list.js";
import { dismissHold, listHolds } from "../routine-holds.js";
import { checkNotifyColumns, checkNotifySteps, conditionColumns } from "../buttons.js";
import { findProperty } from "../query-rows.js";
import { databasesBehind } from "../reach.js";
import { aiReadsRow, checkAiAuthor, checkAiStep } from "../ai-step.js";
import { guestForbidden, isGuest } from "../guests.js";
import { isInternal } from "../internal.js";
import { getInstanceSettings } from "../settings.js";
import { importCaller } from "../image-import.js";
import { audit, automationTarget, changedKeys } from "../audit.js";
import { withoutAbout, withoutGoneChoices } from "../routine-steps.js";
import { whyNotCopied } from "../templates.js";
import type { UserRow } from "../users.js";

type Input = ReturnType<typeof automationSaveInput.parse>;
type AutomationRow = typeof automations.$inferSelect;
/** What the rules of saving are about: of a request, or of what is stored when it is turned on. */
type Checked = Pick<Input, "trigger" | "steps" | "conditions" | "timeZone">;

/** What an AI step may read, for the activity log: ids only to compare them, which the log never shows. */
function readScope(a: AutomationRow) {
  const steps = Array.isArray(a.steps) ? (a.steps as ButtonStep[]) : [];
  const sources = steps[0]?.type === "ai" ? steps[0].sources : null;
  return { ...scopeOf(steps), view: sources?.viewId ?? null, all: !!sources?.workspace };
}

/** What a person sets of an automation, for the activity log's "changed: …" (the keys only, never the values). */
const settings = (a: AutomationRow) => ({
  name: a.name,
  enabled: a.enabled,
  trigger: a.trigger,
  conditions: a.conditions ?? [],
  steps: a.steps,
  timeZone: a.timeZone,
  access: accessOf(a),
  readScope: readScope(a),
  readsAll: readScope(a).all,
  runsAs: a.createdBy,
});

/**
 * A trigger as it is stored. The further times of a schedule that a change leaves out stay as they were (`before`): an app
 * or an agent that doesn't know them would drop them unawares. An empty list removes them, and is not stored.
 */
function triggerToStore(trigger: AutomationTrigger, before?: AutomationTrigger): AutomationTrigger {
  if (trigger.type !== "schedule") return trigger;
  const { alsoAt = before?.type === "schedule" ? before.alsoAt : undefined, ...first } = trigger;
  return alsoAt?.length ? { ...first, alsoAt } : first;
}

/** The keys of what a change changed. That it reads everything is said when it comes to that, not when it stops. */
function changes(before: AutomationRow, after: AutomationRow): string[] {
  return changedKeys(settings(before), settings(after)).filter((key) => key !== "readsAll" || readScope(after).all);
}

/** A step that reads or changes the current row, which a schedule or a start by hand doesn't have. */
const needsRow = (s: ButtonStep) =>
  s.type === "update_row" ||
  (s.type === "append_page" && !s.pageId) ||
  (s.type === "notify" && s.to.some((target) => target.kind === "people")) ||
  aiReadsRow(s);

/** A step that can only act in a routine of a database: it is about a row, the current page or a view of the database. */
const needsDatabase = (s: ButtonStep) => needsRow(s) || (s.type === "create_page" && !s.parentId) || (s.type === "ai" && !!s.sources.viewId);

/** A step that leaves something at a place others may open, which {{result}} then tells about. */
const writesSomewhere = (s: ButtonStep) =>
  s.type === "add_row" || s.type === "update_row" || s.type === "create_page" || s.type === "append_page" || (s.type === "ai" && s.output.kind === "rows");

const NAMES_RESULT = new RegExp(`\\{\\{\\s*${RESULT_VARIABLE}\\s*\\}\\}`, "i");

/** Whether a result can wait for its owner's OK: there is one of an AI step, and the row it is about isn't gone. */
const canAsk = (trigger: AutomationTrigger, steps: readonly ButtonStep[]) => usesAi(steps) && trigger.type !== "row_removed";

const sameAccess = (a: AutomationAccess, b: AutomationAccess) => a.edit === b.edit && a.ask === b.ask;

/** A request of the app itself: not one with an API token, nor one the server makes for someone (a plugin's, say). */
const inApp = (req: FastifyRequest) => !req.tokenScope && !isInternal(req.headers);

/** A member signed in to the app: personal routines, and the list of one's own, are for them alone. */
function requireMember(req: FastifyRequest): UserRow {
  const user = requireUser(req);
  if (isGuest(user)) throw guestForbidden();
  if (!inApp(req)) throw forbidden();
  return user;
}

const listQuery = z.object({ database: z.string().min(1).max(64).optional(), cursor: z.string().max(1000).optional() });

/** `seen`: that of the preview they looked at (AutomationHold). */
const applyInput = z.strictObject({ seen: z.string().min(1).max(200) });

/** The runs asked for with ?runs=: 5 by default, up to the 20 kept. */
const runsAsked = (runs: string | undefined) => (Number.isInteger(Number(runs)) && Number(runs) > 0 ? Number(runs) : SHOWN_RUNS);

/**
 * What a new automation has when nobody says who may change it, whether the app, a script or an agent made it: its owner alone
 * may, as everyone who may change one reads all of it, the addresses it calls included.
 */
const NEW_ACCESS: AutomationAccess = { edit: "owner", ask: false };

const incomplete = () => new HttpError(409, "incomplete", t("error.routine.incomplete"));

/**
 * Automations, which the app calls routines: those of a database, set up by the people who may edit it, and those that
 * belong to one person alone. Who may do what with one is decided in one place (routine-list.ts, rightsOf).
 */
export const automationRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  function requireDatabase(userId: string, databaseId: string, role: PageRole) {
    const found = requirePageRole(db, userId, databaseId, role);
    if (found.page.kind !== "database") throw notFound();
    return { id: found.page.id, role: found.role };
  }

  // --- The rules of saving, in the order they are checked ----------------------------------------------------------------

  /** The columns a trigger, a condition or a step may name: those of the database, and none for a personal routine. */
  const columnsOf = (databaseId: string | null) => (databaseId ? listProperties(db, databaseId) : []);

  /** `access` is said by the automation's owner, in the app. A script or a guest may only send back what is stored. */
  function checkAccess(req: FastifyRequest, user: UserRow, current: AutomationRow | null, access: AutomationAccess | undefined) {
    if (!access) return;
    const same = !!current && sameAccess(access, accessOf(current));
    if (!same && (isGuest(user) || !inApp(req))) throw new HttpError(403, "access_token", t("error.routine.access_token"));
    if (current && current.createdBy !== user.id) throw new HttpError(403, "not_owner_access", t("error.routine.not_owner_access"));
  }

  /** A personal routine has no row, no current page and no columns: nothing of it may need one. */
  function checkPersonal({ trigger, conditions, steps }: Checked) {
    if (!hasNoRow(trigger) || conditions?.some((c) => c.type === "row") || steps.some(needsDatabase))
      throw new HttpError(400, "needs_database", t("error.routine.needs_database"));
  }

  /** Whether the columns a trigger names exist and fit it: a date to wait for, or one that people fill in to change. */
  function columnsFit(databaseId: string | null, trigger: AutomationTrigger): boolean {
    const typeOf = (id: string) => columnsOf(databaseId).find((p) => p.id === id)?.type;
    switch (trigger.type) {
      case "row_added":
      case "row_removed":
      case "schedule":
      case "manual":
        return true;
      case "property_changed":
        return typeOf(trigger.propertyId) !== undefined;
      case "date_reached":
        return typeOf(trigger.propertyId) === "date";
      case "row_changed": {
        const types = trigger.propertyIds.map(typeOf);
        return types.every((type) => type !== undefined && !COMPUTED_TYPES.includes(type));
      }
    }
  }

  /** The trigger's columns must fit it, the steps what it has, and the time zone must be one the server knows. */
  function checkTrigger(databaseId: string | null, { trigger, steps, timeZone }: Checked) {
    if (timeZone && !isTimeZone(timeZone)) throw new HttpError(400, "bad_time_zone", t("recurrence.badTimeZone"));
    if (!columnsFit(databaseId, trigger)) throw new HttpError(400, "bad_trigger", t("automation.badTrigger"));
    // A removed row is in the trash: its values as they were can be read (automations.ts, rowRemoved), it can't be changed
    // or written into.
    if (trigger.type === "row_removed" && steps.some((s) => s.type === "update_row" || (s.type === "append_page" && !s.pageId)))
      throw new HttpError(400, "bad_step", t("automation.removedNoChange"));
    if (trigger.type === "schedule") {
      if (scheduleRules(trigger).some((rule) => rule.frequency === "weekly" && !rule.weekdays.length)) throw new HttpError(400, "no_weekday", t("recurrence.noWeekday"));
      if (!isTimeZone(trigger.timeZone)) throw new HttpError(400, "bad_time_zone", t("recurrence.badTimeZone"));
      if (trigger.endDate && trigger.endDate < trigger.startDate) throw new HttpError(400, "bad_trigger", t("automation.badEndDate"));
    }
    // No row to change or read: it adds rows, creates pages, tells chosen people or calls webhooks.
    if (hasNoRow(trigger) && steps.some(needsRow))
      throw new HttpError(400, "bad_step", t(trigger.type === "manual" ? "error.routine.manualNoRow" : "automation.scheduleNoRow"));
  }

  /** A condition about a row needs one. */
  function checkConditionRow({ trigger, conditions }: Checked) {
    if (hasNoRow(trigger) && conditions?.some((c) => c.type === "row"))
      throw new HttpError(400, "bad_condition", t(trigger.type === "manual" ? "error.routine.manualNoRow" : "automation.conditionNoRow"));
  }

  /**
   * Row conditions name columns of the database that hold their value, with an operator and a value that fit them.
   * Weather conditions need the weather turned on.
   */
  function checkConditions(databaseId: string | null, conditions: readonly AutomationCondition[]) {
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

  /**
   * An automation runs later as whoever saved it, with all their rights. Saved with an API token, its steps may
   * therefore only name databases, pages and templates the token reaches: a token never sets up work outside its spaces. The
   * same goes for the views whose calculations they write ({{calc.<view>…}}), which are read with the owner's rights as well,
   * and for every database that a calculation or a {{= formula}} takes from by a relation, as the columns are set up now. What
   * somebody makes of those columns later, with a token or without, or shares with the owner, isn't seen here.
   */
  function checkTargets(req: FastifyRequest, userId: string, databaseId: string | null, steps: readonly ButtonStep[]) {
    if (!req.tokenScope) return;
    const { pages, databases } = scopeOf(steps);
    const targets: (string | null)[] = [...pages, ...databases].map(({ id }) => id);
    for (const step of steps) {
      if (step.type === "add_row") targets.push(step.databaseId);
      if (step.type === "create_page") targets.push(step.parentId, step.templateId);
      if (step.type === "append_page") targets.push(step.pageId);
      if (step.type === "ai" && step.output.kind === "rows") targets.push(step.output.databaseId);
    }
    // The run follows relations as far as the person can read. Going further here would refuse steps for columns that have no
    // part in their values, and tell what columns there are in a database that neither the token nor the person can open.
    const may = (id: string) => withoutTokenScope(() => !!getPageRole(db, userId, id));
    const texts = textsOf(steps);
    // Found as the run finds them (buttons.ts). One that is no calculation, or whose view is gone, reads nothing: the run fails
    // and says which it was, as before.
    const calcs = new Map<string, Set<string>>();
    for (const name of texts.flatMap(calcVariables)) {
      const calc = parseCalcVariable(name);
      if (calc) calcs.set(calc.viewId, (calcs.get(calc.viewId) ?? new Set()).add(calc.propertyId ?? ""));
    }
    for (const [viewId, columns] of calcs) {
      const of = db.select({ id: databaseViews.databaseId }).from(databaseViews).where(eq(databaseViews.id, viewId)).get()?.id;
      const view = of && findView(db, of, viewId);
      if (!view) continue;
      const properties = listProperties(db, of);
      const over = [...columns].flatMap((key) => (key && findProperty(properties, key)?.id) || []);
      targets.push(of, ...databasesBehind(db, of, { ids: [...over, ...conditionColumns(view.config)] }, may));
    }
    // A personal routine has no row, and so no columns to read.
    const formulas = databaseId ? texts.flatMap((text) => [...text.matchAll(FORMULA_TEMPLATE)].map((m) => m[1]!)) : [];
    if (formulas.length) targets.push(...databasesBehind(db, databaseId!, { formulas: [...new Set(formulas)] }, may));
    for (const id of targets) if (id && !getPageRole(db, userId, id)) throw notFound();
  }

  /** People chosen by name are in the directory of the person saving. One answer, whether somebody else has them or nobody. */
  function checkPeople(user: UserRow, steps: readonly ButtonStep[]) {
    const chosen = steps.flatMap((s) => (s.type === "notify" ? s.to.flatMap((target) => (target.kind === "users" ? target.userIds : [])) : []));
    const known = knownNames(db, user, chosen);
    if (chosen.some((id) => !known.has(id))) throw new HttpError(400, "unknown_person", t("error.routine.unknown_person"));
  }

  /**
   * Waiting for the owner's OK needs a result to wait, and is not left to choice where a run reads everything its owner can
   * read and the result goes to others.
   */
  function checkAsk({ trigger, steps }: Checked, ask: boolean) {
    if (ask && !canAsk(trigger, steps)) throw new HttpError(400, "ask_needs_ai", t("error.routine.ask_needs_ai"));
    if (!ask && askRequired(steps)) throw new HttpError(400, "ask_required", t("error.routine.ask_required"));
  }

  /**
   * What an AI step wrote may rest on pages that only the owner can read: it is told to nobody else, and never becomes the
   * title of a page, which others meet in their lists and searches. {{result}} names a place; a personal routine that wrote
   * to none has nothing to tell others with it.
   */
  function checkAiTexts(databaseId: string | null, steps: readonly ButtonStep[]) {
    for (const [i, step] of steps.entries()) {
      if (step.type !== "notify" || step.to.every((target) => target.kind === "runner")) continue;
      const texts = [step.title, step.body ?? ""];
      if (texts.some(namesAiResult)) throw new HttpError(400, "ai_text_to_others", t("error.routine.ai_text_to_others"));
      if (!databaseId && texts.some((text) => NAMES_RESULT.test(text)) && !steps.slice(0, i).some(writesSomewhere))
        throw new HttpError(400, "ai_text_to_others", t("error.routine.resultNowhere"));
    }
    if (steps.some((s) => s.type === "create_page" && namesAiResult(s.title))) throw new HttpError(400, "ai_in_title", t("error.routine.ai_in_title"));
  }

  /**
   * The rules of saving an automation, against the person who does it: it runs as them from then on. `stored`: it is turned
   * on as it is, by its owner. Its conditions were checked when saved, and what they name may be gone since, which makes them
   * not hold; a column its trigger names that is gone is asked for instead (checkComplete).
   */
  function checkRules(
    req: FastifyRequest,
    user: UserRow,
    databaseId: string | null,
    checked: Checked,
    { ask, conditionsKept = false, stored = false }: { ask: boolean; conditionsKept?: boolean; stored?: boolean },
  ) {
    const { steps } = checked;
    if (!databaseId) checkPersonal(checked);
    if (!stored) {
      checkTrigger(databaseId, checked);
      checkConditionRow(checked);
      if (!conditionsKept) checkConditions(databaseId, checked.conditions ?? []);
    }
    checkNotifyColumns(columnsOf(databaseId), steps);
    checkAiStep(req, user, databaseId, steps);
    checkTargets(req, user.id, databaseId, steps);
    checkPeople(user, steps);
    checkAsk(checked, ask);
    checkAiTexts(databaseId, steps);
  }

  /** Who may set up such steps at all: checked before anything else is said about them. */
  function checkAuthor(req: FastifyRequest, user: UserRow, steps: readonly ButtonStep[]) {
    checkNotifySteps(req, user, steps);
    checkAiAuthor(req, user, steps);
  }

  /** At most this many automations run as one person. `more`: how many this adds to those they have, or 0 to turn one on. */
  function checkNumber(user: UserRow, more: 0 | 1) {
    const max = ROUTINE_LIMITS.perPerson;
    if (ownedBy(db, user.id) + more > max) throw new HttpError(409, "too_many", t("error.routine.too_many", { max }));
  }

  /**
   * What is on must be able to run: the columns its trigger waits for exist, an address is there to call, and a page to
   * create a page in (without one, it is the row's, which a schedule, a start by hand and a removed row don't have). And nobody
   * may edit the template of such a page who can't edit where its copy goes; for a row's, that is asked of its database.
   */
  function checkComplete(user: UserRow, databaseId: string | null, { trigger, steps }: Checked) {
    const noPage = hasNoRow(trigger) || trigger.type === "row_removed";
    const lacks = (s: ButtonStep) => (s.type === "webhook" && !s.url.trim()) || (s.type === "create_page" && !s.parentId && noPage);
    if (!columnsFit(databaseId, trigger) || steps.some(lacks)) throw incomplete();
    for (const step of steps) {
      if (step.type !== "create_page" || !step.templateId) continue;
      const why = whyNotCopied(db, user, currentLocale(), step.templateId, (step.parentId ?? databaseId)!);
      if (why) throw new HttpError(400, "template_editors", why);
    }
  }

  /**
   * Who may change it from now on, and whether it asks. Someone else's automation becomes theirs alone who save it. Left
   * out, `ask` stays as it was, with two exceptions, as whoever takes it over can't send it: it is turned on where it has to
   * be, and off where nothing is left to ask about.
   */
  function accessAfter(current: AutomationRow, user: UserRow, { access, trigger, steps }: Input): unknown {
    const stored = accessOf(current);
    const mine = current.createdBy === user.id;
    const ask = canAsk(trigger, steps) && (stored.ask || (!mine && askRequired(steps)));
    const next: AutomationAccess = access ?? { edit: mine ? stored.edit : "owner", ask };
    // As it is stored, when it says the same: null for one from before `access` existed.
    return sameAccess(next, stored) ? current.access : next;
  }

  // --- Reading -------------------------------------------------------------------------------------------------------------

  /**
   * An automation this person may see, and may do `need` with. One they may not see doesn't exist for them, and one they may
   * see but not change is answered the same way.
   */
  function own(user: UserRow, id: string, need?: keyof RoutineRights) {
    const row = db.select().from(automations).where(eq(automations.id, id)).get();
    const standing = row && rightsOf(db, user, row);
    if (!row || !standing?.see) throw notFound();
    if (need) allow(row, standing, need);
    return { row, ...standing };
  }

  /** The owner of a personal routine lacks a right only once they became a guest. */
  function allow(row: AutomationRow, { rights }: Pick<Standing, "rights">, need: keyof RoutineRights) {
    if (!rights[need]) throw row.databaseId ? notFound() : guestForbidden();
  }

  // Readers may list them (an agent with a read-only token reads the runs); who may not change one gets the reduced view.
  app.get<{ Params: { id: string }; Querystring: { runs?: string } }>("/databases/:id/automations", async (req) => {
    const user = requireUser(req);
    const { id, role } = requireDatabase(user.id, req.params.id, "viewer");
    const list = db.select().from(automations).where(eq(automations.databaseId, id)).orderBy(asc(automations.createdAt)).all();
    const seen = list.map((a) => ({ a, ...rightsOf(db, user, a, () => role) }));
    const owners = knownNames(
      db,
      user,
      seen.filter(({ reduced }) => reduced).map(({ a }) => a.createdBy),
    );
    return {
      automations: seen.map(({ a, reduced }) => {
        const automation = toAutomation(db, a, user.id, runsAsked(req.query.runs));
        return reduced ? reducedView(automation, owners.get(a.createdBy) ?? null) : automation;
      }),
    };
  });

  // The person's own routines, those of databases included, or those of one database (also for a guest who may open it).
  app.get("/automations", async (req) => {
    const { database, cursor } = parseBody(listQuery, req.query);
    const user = database ? requireUser(req) : requireMember(req);
    return listRoutines(db, user, { databaseId: database ? requireDatabase(user.id, database, "viewer").id : null, cursor });
  });

  app.get<{ Params: { id: string }; Querystring: { runs?: string } }>("/automations/:id", async (req) => {
    const user = requireUser(req);
    const { row, ...standing } = own(user, req.params.id);
    return routineDetail(db, user, row, standing, runsAsked(req.query.runs));
  });

  /** The steps as they are stored: without choices that were deleted, as long as a kind to look for is left. */
  const stepsToStore = (steps: readonly ButtonStep[]) =>
    withoutGoneChoices(steps, ({ databaseId }, propertyId) => listProperties(db, databaseId).find((p) => p.id === propertyId)?.config.options);

  // --- Changing ------------------------------------------------------------------------------------------------------------

  /**
   * The automation an earlier request made under this id, sent again because no answer came: this person's own, in the same
   * database (and so the same space) or in none. Any other that has the id gets one answer, whoever's it is and wherever.
   */
  function madeBefore(user: UserRow, databaseId: string | null, id: string): AutomationRow | undefined {
    const row = db.select().from(automations).where(eq(automations.id, id)).get();
    if (row && (row.createdBy !== user.id || row.databaseId !== databaseId)) throw new HttpError(409, "id_taken", t("error.routine.id_taken"));
    return row;
  }

  /**
   * Adds an automation of a database, or (null) one of the person's own. From here to the end nothing waits, so of two equal
   * requests at the same moment the second finds what the first has made.
   */
  function create(req: FastifyRequest, user: UserRow, databaseId: string | null) {
    const { id, ...input } = parseBody(automationCreateInput, req.body);
    // Before the rules: the first one may have been the last this person can have. What is stored is answered, never changed.
    const before = id && madeBefore(user, databaseId, id);
    if (before) return { automation: toAutomation(db, before, user.id) };
    checkAuthor(req, user, input.steps);
    checkAccess(req, user, null, input.access);
    checkRules(req, user, databaseId, input, { ask: !!input.access?.ask });
    checkNumber(user, 1);
    // Left out: what costs money, tells other people or calls out waits until somebody turns it on.
    const enabled = input.enabled ?? !startsOff(input.steps);
    if (enabled) checkComplete(user, databaseId, input);
    const row = db
      .insert(automations)
      .values({
        id: id ?? randomUUID(),
        databaseId,
        name: input.name,
        enabled,
        trigger: triggerToStore(input.trigger),
        steps: stepsToStore(input.steps),
        conditions: input.conditions?.length ? input.conditions : null,
        timeZone: input.timeZone ?? null,
        access: input.access ?? NEW_ACCESS,
        createdBy: user.id,
      })
      .returning()
      .get();
    audit(db, req, { action: "automation.created", target: automationTarget(row), details: auditPlace(row) });
    return { automation: toAutomation(db, row, user.id) };
  }

  app.post<{ Params: { id: string } }>("/databases/:id/automations", async (req) => {
    const user = requireUser(req);
    return create(req, user, requireDatabase(user.id, req.params.id, "editor").id);
  });

  app.post("/automations", async (req) => create(req, requireMember(req), null));

  // Whoever changes an automation becomes the one it runs as, and the only one who may change it from then on. What is left
  // out of conditions, the time zone, a schedule's further times, `enabled` and `access` stays as it was (an older app or an
  // agent that doesn't know them doesn't drop them, nor turns on what was off). What the owner before wrote about themselves was
  // theirs to give: the text of the new one is used only where they say so (`ownAbout`). Dates and times already due when it changes
  // don't set it off (automations.ts).
  app.put<{ Params: { id: string } }>("/automations/:id", async (req) => {
    const user = requireUser(req);
    const { row: current } = own(user, req.params.id, "edit");
    const parsed = parseBody(automationSaveInput, req.body);
    const kept = parsed.conditions === undefined;
    const takesOver = current.createdBy !== user.id;
    const input: Input = {
      ...parsed,
      steps: takesOver && !parsed.ownAbout ? withoutAbout(parsed.steps) : parsed.steps,
      trigger: triggerToStore(parsed.trigger, triggerOf(current)),
      conditions: kept ? (readConditions(current.conditions) ?? []) : parsed.conditions,
      timeZone: parsed.timeZone === undefined ? current.timeZone : parsed.timeZone,
    };
    checkAuthor(req, user, input.steps);
    checkAccess(req, user, current, input.access);
    const access = accessAfter(current, user, input);
    // New conditions are checked; kept ones were when saved (a column or the weather may be gone since, which makes them not
    // hold), as long as the trigger still has a row for them.
    checkRules(req, user, current.databaseId, input, { ask: accessOf({ access }).ask, conditionsKept: kept });
    // One whose trigger could not be read is listed as off, and stays off until somebody says otherwise.
    const enabled = input.enabled ?? (current.enabled && automationTriggerSchema.safeParse(current.trigger).success);
    if (takesOver) checkNumber(user, 1);
    else if (enabled && !current.enabled) checkNumber(user, 0);
    if (enabled) checkComplete(user, current.databaseId, input);
    // Before it is theirs, as they read its log from then on.
    if (takesOver) forgetRunTexts(db, current.id);
    const row = db
      .update(automations)
      .set({
        name: input.name,
        enabled,
        trigger: input.trigger,
        steps: stepsToStore(input.steps),
        conditions: kept ? current.conditions : input.conditions?.length ? input.conditions : null,
        timeZone: input.timeZone ?? null,
        access,
        // Saved turned on, it is no longer paused by Whispmind either.
        pausedReason: enabled ? null : current.pausedReason,
        createdBy: user.id,
        updatedAt: new Date(),
      })
      .where(eq(automations.id, current.id))
      .returning()
      .get();
    // Choices that went by themselves are no change of whoever saves: no result that waits is dismissed for them.
    const before = Array.isArray(current.steps) ? { ...current, steps: stepsToStore(current.steps as ButtonStep[]) } : current;
    const keys = changes(before, row!);
    // Taken over: the line says whose it was.
    const ranAs = takesOver ? { ranAs: current.createdBy } : {};
    if (keys.length) audit(db, req, { action: "automation.changed", target: automationTarget(row!), details: { ...auditPlace(current), keys, ...ranAs } });
    // What its AI step still works on answers the automation as it was, and so does a result that waits for an OK: the one
    // looked at must be the one that is applied, by the person it ran as.
    const changed = keys.some((key) => ["trigger", "steps", "runsAs"].includes(key));
    if (changed || (current.enabled && !row!.enabled)) app.automations.abandon(current.id);
    if (changed || keys.includes("access")) app.automations.dismissHolds(current.id);
    return { automation: toAutomation(db, row!, user.id) };
  });

  /**
   * Turning an automation on and running it by hand act in the name of the person it runs as, and only they may. Others who
   * may pause it know that it exists, and are told so.
   */
  function ownerOnly(user: UserRow, { row, rights }: Pick<Standing, "rights"> & { row: AutomationRow }, code: "not_owner" | "not_author") {
    if (row.createdBy !== user.id) throw new HttpError(code === "not_owner" ? 409 : 403, code, t(`error.routine.${code}`));
    // An owner who can't edit its database any more: it could only fail.
    allow(row, { rights }, "turnOn");
  }

  // Pausing doesn't change who it runs as, and is open to every editor of the database. Turning it on clears why Whispmind
  // paused it, and is held to the rules of saving it: steps that notify people, and AI steps, are turned on by a member in
  // the app, never by a guest nor with an API token (which get such automations paused from a template or a copy), and a
  // token only turns on steps that stay within its spaces. For a schedule it counts as a change: what came due while it was
  // off isn't made up for (automations.ts), which would be a run that nobody expects any more.
  app.post<{ Params: { id: string } }>("/automations/:id/enabled", async (req) => {
    const user = requireUser(req);
    const found = own(user, req.params.id, "pause");
    const current = found.row;
    const { enabled } = parseBody(automationSaveInput.pick({ enabled: true }).required(), req.body);
    const turnsOn = enabled && !current.enabled;
    // Who may turn such steps on at all is read from their types as stored, and said first, as when they are saved.
    const stored = Array.isArray(current.steps) ? (current.steps as ButtonStep[]) : [];
    if (turnsOn) checkAuthor(req, user, stored);
    if (enabled) ownerOnly(user, found, "not_owner");
    if (turnsOn) {
      // What they name is read from the steps that can be read.
      const trigger = automationTriggerSchema.safeParse(current.trigger).data;
      if (!trigger) throw incomplete();
      const checked = { trigger, steps: stored.filter((s) => buttonStepSchema.safeParse(s).success), conditions: readConditions(current.conditions) ?? [] };
      checkRules(req, user, current.databaseId, checked, { ask: accessOf(current).ask, stored: true });
      // Copies and templates may bring more than a person can have: those stay off until there are few enough.
      checkNumber(user, 0);
      checkComplete(user, current.databaseId, checked);
    }
    const row = db
      .update(automations)
      .set({ enabled, ...(enabled ? { pausedReason: null } : {}), ...(turnsOn && triggerOf(current).type === "schedule" ? { updatedAt: new Date() } : {}) })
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
    // Someone who may pause it and not change it learns no more of it here than from the list.
    return { automation: shownTo(db, user, row!, found.reduced) };
  });

  // "Run now": an automation without a row runs once at once, as the person it runs as, which only they may ask. It may be
  // off, and its schedule is unchanged. "Run again" (`runId`): the same for one of its runs that failed or was skipped,
  // whatever the trigger, on that run's row. "Try it once" (`trial`): one run that changes nothing by itself (canTry), on the
  // row named or one picked for it. Not open to API tokens (api-tokens.ts).
  app.post<{ Params: { id: string } }>(
    "/automations/:id/run",
    { config: { rateLimit: { max: 6, timeWindow: "1 minute", keyGenerator: importCaller } } },
    async (req) => {
      const user = requireUser(req);
      const found = own(user, req.params.id, "pause");
      const current = found.row;
      ownerOnly(user, found, "not_author");
      const { runId, trial, rowId } = parseBody(runAutomationInput, req.body ?? {});
      const line = runId
        ? db
            .select({ id: automationRuns.id, rowId: automationRuns.rowId, status: automationRuns.status, outcome: automationRuns.outcome })
            .from(automationRuns)
            .where(and(eq(automationRuns.id, runId), eq(automationRuns.automationId, current.id)))
            .get()
        : null;
      if (runId && !line) throw notFound();
      // A trial must change nothing by itself, also one that is done again: never a run like any other in its place.
      if ((trial || line?.outcome?.trial) && !canTry(current)) throw new HttpError(400, "no_trial", t("error.routine.no_trial"));
      let run: string | null;
      if (line) {
        if (line.status !== "error" && line.status !== "skipped") throw new HttpError(400, "not_failed", t("automation.runAgainState"));
        // Asked for as a trial, it is one, whatever the first was.
        run = await app.automations.runAgain(current, trial ? { ...line, outcome: { ...line.outcome, trial } } : line);
        if (!run) throw new HttpError(400, "row_gone", t("automation.runAgainRow"));
      } else if (trial) {
        const tried = await app.automations.tryOut(current, rowId);
        if (!tried) throw new HttpError(400, "no_row", t("error.routine.no_row"));
        run = tried.id;
      } else {
        if (!hasNoRow(triggerOf(current))) throw new HttpError(400, "not_scheduled", t("error.routine.not_scheduled"));
        run = await app.automations.runNow(current);
      }
      const row = db.select().from(automations).where(eq(automations.id, current.id)).get();
      return { automation: toAutomation(db, row ?? current, user.id), run: run ? { id: run } : null };
    },
  );

  // --- Results that wait for an OK -------------------------------------------------------------------------------------------

  /**
   * An automation whose results this person decides on: the one it runs as, signed in to the app. Neither an API token, nor a
   * guest, nor a plugin acting for them; and for anyone else, whatever their role, it doesn't exist here.
   */
  function ofOwner(req: FastifyRequest, id: string, need?: keyof RoutineRights): AutomationRow {
    const user = requireMember(req);
    const { row } = own(user, id, need);
    if (row.createdBy !== user.id) throw notFound();
    return row;
  }

  app.get<{ Params: { id: string } }>("/automations/:id/holds", async (req, reply): Promise<{ holds: AutomationHold[] }> => {
    const row = ofOwner(req, req.params.id);
    // Like an AI run and what it suggests, a result stays out of the browser's copies for offline use.
    reply.header("cache-control", "private, no-store");
    return { holds: listHolds(db, row, row.createdBy, app.config.appUrl) };
  });

  // The steps that are left run now, as they would have by themselves: only for an owner who may still run it.
  app.post<{ Params: { id: string; runId: string } }>("/automations/:id/runs/:runId/apply", async (req): Promise<{ run: AutomationRun }> => {
    const row = ofOwner(req, req.params.id, "turnOn");
    const { seen } = parseBody(applyInput, req.body);
    // Logged as its steps begin: a result that isn't applied after all changed nothing.
    const run = await app.automations.applyHold(row, req.params.runId, seen, () =>
      audit(db, req, { action: "ai.proposal_applied", target: automationTarget(row), details: { ...auditPlace(row), run: req.params.runId } }),
    );
    if (!run) throw notFound();
    return { run };
  });

  app.post<{ Params: { id: string; runId: string } }>("/automations/:id/runs/:runId/dismiss", async (req) => {
    const row = ofOwner(req, req.params.id);
    dismissHold(db, row.id, req.params.runId);
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>("/automations/:id", async (req) => {
    const { row: current } = own(requireUser(req), req.params.id, "delete");
    db.delete(automations).where(eq(automations.id, current.id)).run();
    // With the AI runs of its AI step: those not over are stopped.
    app.aiRuns.forget("automation", current.id);
    audit(db, req, { action: "automation.deleted", target: automationTarget(current), details: auditPlace(current) });
    return { ok: true };
  });
};
