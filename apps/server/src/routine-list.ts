import { and, count, eq, inArray, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import {
  atLeast,
  calcVariables,
  collator,
  filterGroupLeaves,
  nextScheduledRun,
  parseCalcVariable,
  t,
  textsOf,
  type Automation,
  type AutomationRunOutcome,
  type AutomationTrigger,
  type PageRole,
  type RoutineDetail,
  type RoutineRefs,
  type RoutineRights,
  type RoutineSummary,
} from "@whispmind/shared";
import { z } from "zod";
import { currentTokenScope } from "./api-tokens.js";
import { accessOf, loggedAhead, pausedReasonOf, runStatus, skipReason, toAutomation, triggerOf } from "./automations.js";
import { peopleNames } from "./buttons.js";
import { listProperties } from "./databases.js";
import type { Db, DbLike } from "./db/index.js";
import { automationRuns, automations, databaseViews, workspaces } from "./db/schema.js";
import { isGuest } from "./guests.js";
import { HttpError } from "./http.js";
import { getChain, getPageRole, isTrashed, memberWorkspaceIds, roleFromChain } from "./permissions.js";
import { knownUserIds, type UserRow } from "./users.js";

/**
 * Routines (automations.ts) as one person sees them: what they may do with each, what is shown of one they may not
 * change, the names that belong to the ids it holds, and the lists. Every route about routines asks here for the rights.
 */

type AutomationRow = typeof automations.$inferSelect;
/** What rights are read from; the lists load no more of a routine than they show. */
type Owned = Pick<AutomationRow, "databaseId" | "createdBy" | "access" | "trigger">;

// --- Rights ----------------------------------------------------------------------------------------------------------------

export interface Standing {
  /** Whether it exists for this person at all. */
  see: boolean;
  rights: RoutineRights;
  /** They may see it, not change it, and are shown the reduced view. */
  reduced: boolean;
}

/** A trigger that has no row: its automation can be started by hand, and no step or condition of it may need a row. */
export const hasNoRow = (trigger: AutomationTrigger): boolean => trigger.type === "schedule" || trigger.type === "manual";

/**
 * What a person may do with a routine. A personal one is its owner's, in the app, and doesn't exist for anyone else,
 * administrators and the owner's own tokens included. One of a database is there for whoever can read the database; its
 * owner changes it, and the database's other editors too where `access` says so.
 *
 * An owner who can't edit the database any more, or who became a guest and has a personal routine, may still stop what
 * runs in their name and delete it. Nothing else: it could only fail.
 */
export function rightsOf(
  db: Db,
  user: Pick<UserRow, "id" | "role">,
  a: Owned,
  roleOf: (databaseId: string) => PageRole | null = (id) => getPageRole(db, user.id, id),
): Standing {
  const mine = a.createdBy === user.id;
  const token = currentTokenScope();
  const role = a.databaseId ? roleOf(a.databaseId) : null;
  const see = a.databaseId ? atLeast(role, "viewer") : mine && !token;
  if (!see) return { see, rights: { edit: false, pause: false, turnOn: false, run: false, delete: false }, reduced: true };
  // A read-only token counts as a viewer of the database, whoever's it is, and stops nothing either.
  const writes = !token?.readOnly;
  const works = writes && (a.databaseId ? atLeast(role, "editor") : !isGuest(user));
  const edit = works && (mine || accessOf(a).edit === "editors");
  return {
    see,
    rights: {
      edit,
      pause: works || (mine && writes),
      turnOn: mine && works,
      run: mine && works && hasNoRow(triggerOf(a)),
      delete: edit || (mine && writes) || atLeast(role, "full"),
    },
    reduced: !edit,
  };
}

/** How many routines run as this person, which ROUTINE_LIMITS.perPerson limits however they came to be theirs. */
export const ownedBy = (db: DbLike, userId: string): number => db.select({ n: count() }).from(automations).where(eq(automations.createdBy, userId)).get()!.n;

// --- The reduced view --------------------------------------------------------------------------------------------------------

const typeOnly = <T extends { type: string }>(part: T) => ({ type: part.type }) as T;

const COUNTS = ["rows", "pages", "appended", "updated", "told", "untold", "unread", "rated"] as const satisfies (keyof AutomationRunOutcome)[];

/** What a run did, for someone who may not change the routine: the counts and codes listed here, whatever else is stored. */
function countsOf(outcome: AutomationRunOutcome | null): AutomationRunOutcome | null {
  if (!outcome) return null;
  const counts: AutomationRunOutcome = {};
  for (const key of COUNTS) if (typeof outcome[key] === "number") counts[key] = outcome[key];
  if (outcome.trial) counts.trial = true;
  if (outcome.hold) {
    const { proposed, rated, until, why, state } = outcome.hold;
    counts.hold = { proposed, ...(typeof rated === "number" ? { rated } : {}), until, why, state };
  }
  return counts;
}

/**
 * A routine as someone who may not change it sees it: its name, its state, the type of its trigger, and of each run when
 * it was and how it went, in codes and counts. It is written out from the fields named here, and never made by taking
 * fields away: what a trigger, a condition, a step or a run holds, also what a later version adds, stays hidden until it
 * is listed. `ownerName` is null when they don't know the owner.
 */
export function reducedView(a: Automation, ownerName: string | null): Automation {
  return {
    id: a.id,
    databaseId: a.databaseId,
    name: a.name,
    enabled: a.enabled,
    pausedReason: a.pausedReason,
    trigger: typeOnly(a.trigger),
    conditions: a.conditions.map(typeOnly),
    timeZone: null,
    steps: a.steps.map(typeOnly),
    access: { edit: a.access.edit, ask: a.access.ask },
    createdBy: ownerName === null ? "" : a.createdBy,
    createdByName: ownerName ?? "",
    runs: a.runs.map((r) => ({
      id: r.id,
      aiRunId: null,
      at: r.at,
      rowId: null,
      rowTitle: "",
      error: null,
      note: null,
      status: r.status,
      reason: r.reason,
      durationMs: r.durationMs,
      outcome: countsOf(r.outcome),
    })),
  };
}

// --- Names -------------------------------------------------------------------------------------------------------------------

/** The names of these people, by id, as far as this person has them in their directory. */
export function knownNames(db: Db, user: Pick<UserRow, "id" | "role">, ids: Iterable<string>): Map<string, string> {
  const wanted = [...new Set(ids)];
  if (!wanted.length) return new Map();
  // Null for administrators, who know everyone.
  const known = wanted.some((id) => id !== user.id) ? knownUserIds(db, user) : null;
  return peopleNames(db, known ? wanted.filter((id) => known.has(id)) : wanted);
}

/**
 * The names behind ids, as this person may read them now: an id of a page, a view or a person that isn't theirs to see,
 * is in the trash or doesn't exist is left out, and nothing tells which. Each distinct page costs one check.
 */
function refsFor(
  db: Db,
  user: Pick<UserRow, "id" | "role">,
  ids: { pages: Iterable<string>; views?: Iterable<string>; people?: Iterable<string>; choicesOf?: { databaseId: string; propertyId: string } | null },
): RoutineRefs {
  const refs: RoutineRefs = { pages: {}, views: {}, people: {} };
  const wanted = [...new Set(ids.views ?? [])];
  const views = wanted.length
    ? db
        .select({ id: databaseViews.id, name: databaseViews.name, databaseId: databaseViews.databaseId })
        .from(databaseViews)
        .where(inArray(databaseViews.id, wanted))
        .all()
    : [];
  // A view is named along with its database, which says whether it may be.
  for (const id of new Set([...ids.pages, ...views.map((v) => v.databaseId)])) {
    const chain = getChain(db, id);
    const page = chain[0];
    if (!page || page.kind === "block" || isTrashed(chain) || !atLeast(roleFromChain(db, user.id, chain), "viewer")) continue;
    refs.pages[id] = { title: page.title, icon: page.icon, kind: page.kind };
  }
  for (const v of views) if (refs.pages[v.databaseId]) refs.views[v.id] = { name: v.name, databaseId: v.databaseId };
  for (const [id, name] of knownNames(db, user, ids.people ?? [])) refs.people[id] = { name };
  // The choices of the column that rows are looked for by: its runs are counted by them.
  const column = ids.choicesOf && refs.pages[ids.choicesOf.databaseId] ? listProperties(db, ids.choicesOf.databaseId).find((p) => p.id === ids.choicesOf!.propertyId) : null;
  if (column) refs.options = Object.fromEntries((column.config.options ?? []).map((o) => [o.id, { name: o.name }]));
  return refs;
}

/** The pages, databases, views and people a routine names in its trigger, its conditions and its steps. */
function idsIn(a: Automation) {
  const pages = new Set<string>();
  const views = new Set<string>();
  const people = new Set([a.createdBy]);
  let choicesOf: { databaseId: string; propertyId: string } | null = null;
  const add = (to: Set<string>, id: unknown) => {
    if (typeof id === "string" && id) to.add(id);
  };
  add(pages, a.databaseId);
  // What a person column is to become, or is compared with, is somebody's id. The value of another column is nobody's.
  if (a.trigger.type === "property_changed") add(people, a.trigger.to);
  for (const c of a.conditions) if (c.type === "row") for (const leaf of filterGroupLeaves(c.filter)) add(people, leaf.value);
  for (const step of a.steps) {
    // A step that can't be read ("unreadable") names nothing.
    if (step.type === "add_row") add(pages, step.databaseId);
    if (step.type === "append_page") add(pages, step.pageId);
    if (step.type === "create_page") [step.parentId, step.templateId].forEach((id) => add(pages, id));
    if (step.type === "notify") for (const target of step.to) if (target.kind === "users") target.userIds.forEach((id) => add(people, id));
    if (step.type === "ai") {
      const { sources, output } = step;
      add(views, sources.viewId);
      for (const page of sources.pages ?? []) add(pages, page.id);
      for (const database of sources.databases ?? []) {
        add(pages, database.id);
        add(views, database.viewId);
      }
      if (output.kind === "rows") {
        add(pages, output.databaseId);
        add(views, output.rate?.viewId);
        if (output.each) choicesOf = { databaseId: output.databaseId, propertyId: output.each.propertyId };
      }
    }
  }
  for (const name of textsOf(a.steps).flatMap(calcVariables)) add(views, parseCalcVariable(name)?.viewId);
  return { pages, views, people, choicesOf };
}

// --- One routine --------------------------------------------------------------------------------------------------------------

/**
 * When it runs next by itself: for a schedule that is on. Not known for one in a time zone this system doesn't know (a
 * backup from a newer one may bring it): the minute check passes over it, and the lists must still open.
 */
function nextRunAt(enabled: boolean, trigger: AutomationTrigger, now: Date): string | null {
  if (!enabled || trigger.type !== "schedule") return null;
  try {
    return nextScheduledRun(trigger, now)?.toISOString() ?? null;
  } catch {
    return null;
  }
}

/** A routine as every answer about one shows it to someone who may see it: whole, or the reduced view (Standing). */
export function shownTo(db: Db, user: UserRow, a: AutomationRow, reduced: boolean, runs?: number): Automation {
  const whole = toAutomation(db, a, user.id, runs);
  return reduced ? reducedView(whole, knownNames(db, user, [a.createdBy]).get(a.createdBy) ?? null) : whole;
}

/** The names of the spaces that a routine set up with an API token keeps to, of those this person is in; null when it keeps to none. */
function limitedTo(db: Db, user: Pick<UserRow, "id">, { spaces }: Pick<AutomationRow, "spaces">): string[] | null {
  if (!spaces) return null;
  const mine = memberWorkspaceIds(db, user.id).filter((id) => spaces.includes(id));
  const found = mine.length ? db.select({ name: workspaces.name, kind: workspaces.kind }).from(workspaces).where(inArray(workspaces.id, mine)).all() : [];
  return found.map(({ name, kind }) => (kind === "personal" ? t("workspace.personal") : name)).sort(collator({ sensitivity: "base", numeric: true }).compare);
}

/** One routine, with its latest runs, for someone who may see it (rightsOf). */
export function routineDetail(db: Db, user: UserRow, a: AutomationRow, { rights, reduced }: Standing, runs: number): RoutineDetail {
  const automation = shownTo(db, user, a, reduced, runs);
  return {
    automation,
    can: rights,
    reduced,
    nextRunAt: nextRunAt(automation.enabled, triggerOf(a), new Date()),
    // The names of what is shown: the reduced view holds the ids of its database and its owner, and no other.
    refs: refsFor(db, user, reduced ? { pages: a.databaseId ? [a.databaseId] : [], people: [automation.createdBy] } : idsIn(automation)),
    limitedTo: reduced ? null : limitedTo(db, user, a),
  };
}

// --- The lists ---------------------------------------------------------------------------------------------------------------

/** Lines of one answer of the list. */
const PAGE = 50;

/** Where a line stands: those that need a look first, then by name, then by id, which makes every place a different one. */
const cursorSchema = z.tuple([z.union([z.literal(0), z.literal(1)]), z.string(), z.string()]);
type Place = z.infer<typeof cursorSchema>;

function readCursor(cursor: string): Place {
  try {
    return cursorSchema.parse(JSON.parse(Buffer.from(cursor, "base64url").toString()));
  } catch {
    throw new HttpError(400, "invalid_input", t("error.invalidInput"));
  }
}

/**
 * Whether a stored list holds something of this type, asked where it is stored: steps can hold long texts, which a list of
 * routines has no use for. An entry that is no object, which only a later version could have written, is of no type.
 */
const holdsType = (list: SQLWrapper, type: string) =>
  sql`EXISTS (SELECT 1 FROM json_each(${list}) part WHERE CASE part.type WHEN 'object' THEN json_extract(part.value, '$.type') END = ${type})`.mapWith(Boolean);
/** Whether a routine has an AI step, and whether it runs only with a certain forecast. */
const asksAi = holdsType(automations.steps, "ai");
const asksForecast = holdsType(automations.conditions, "weather");

/**
 * One page of the routines of a database, or of the person's own when `databaseId` is null: those of a database only
 * while they can read it. The caller has checked that they may ask.
 *
 * What the lines show is read for all of them at once, whatever their number: the routines, the last run of each and the
 * results that wait for the person's OK. The order rests on all three, so they are read before the page is cut; a person
 * owns 100 routines or so.
 */
export function listRoutines(
  db: Db,
  user: UserRow,
  { databaseId, cursor }: { databaseId: string | null; cursor?: string },
): { routines: RoutineSummary[]; refs: RoutineRefs; nextCursor: string | null } {
  const after = cursor === undefined ? null : readCursor(cursor);
  const listed = databaseId ? eq(automations.databaseId, databaseId) : eq(automations.createdBy, user.id);
  const roles = new Map<string, PageRole | null>();
  const roleOf = (id: string) => {
    if (!roles.has(id)) roles.set(id, getPageRole(db, user.id, id));
    return roles.get(id)!;
  };
  const rows = db
    .select({
      id: automations.id,
      name: automations.name,
      databaseId: automations.databaseId,
      enabled: automations.enabled,
      pausedReason: automations.pausedReason,
      trigger: automations.trigger,
      access: automations.access,
      createdBy: automations.createdBy,
      usesAi: asksAi,
      usesWeather: asksForecast,
    })
    .from(automations)
    .where(listed)
    .all();
  // The newest line of each in the run log, found through its index: one from later than now only where there is no other, as in the
  // history (latestRuns in automations.ts). What a held run holds is never read here.
  const newest = (when: SQL) =>
    sql`(SELECT newest.id FROM automation_runs newest WHERE newest.automation_id = ${automations.id} ${when} ORDER BY newest.created_at DESC, newest.rowid DESC LIMIT 1)`;
  const lastRuns = new Map(
    db
      .select({
        automationId: automationRuns.automationId,
        id: automationRuns.id,
        at: automationRuns.createdAt,
        status: automationRuns.status,
        error: automationRuns.error,
        outcome: automationRuns.outcome,
      })
      .from(automations)
      .innerJoin(
        automationRuns,
        eq(automationRuns.id, sql`coalesce(${newest(sql`AND newest.created_at <= ${loggedAhead().getTime()}`)}, ${newest(sql``)})`),
      )
      .where(listed)
      .all()
      .map((r) => [r.automationId, r]),
  );
  const waiting = new Map(
    db
      .select({ id: automationRuns.automationId, holds: count() })
      .from(automationRuns)
      .innerJoin(automations, eq(automations.id, automationRuns.automationId))
      .where(and(listed, eq(automations.createdBy, user.id), eq(automationRuns.status, "held")))
      .groupBy(automationRuns.automationId)
      .all()
      .map((r) => [r.id, r.holds]),
  );

  const names = collator({ sensitivity: "base", numeric: true });
  const compare = (a: Place, b: Place) => a[0] - b[0] || names.compare(a[1], b[1]) || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0);
  const lines = rows
    .flatMap((a) => {
      const standing = rightsOf(db, user, a, roleOf);
      if (!standing.see) return [];
      const run = lastRuns.get(a.id);
      const holds = waiting.get(a.id) ?? 0;
      // As the app groups them: paused by the server, a result waiting for the person, or a last run that failed or was missed.
      const look = !!pausedReasonOf(a) || holds > 0 || (!!run && (runStatus(run) === "error" || skipReason(run) === "missed"));
      const place: Place = [look ? 0 : 1, a.name, a.id];
      return !after || compare(place, after) > 0 ? [{ a, standing, run, holds, place }] : [];
    })
    .sort((x, y) => compare(x.place, y.place));
  const page = lines.slice(0, PAGE);

  const owners = knownNames(
    db,
    user,
    page.map(({ a }) => a.createdBy),
  );
  const now = new Date();
  return {
    routines: page.map(({ a, standing: { rights, reduced }, run, holds }) => {
      const trigger = triggerOf(a);
      // One whose trigger can't be read never runs, and is off, whatever is saved (toAutomation).
      const enabled = a.enabled && (trigger.type as string) !== "unreadable";
      return {
        id: a.id,
        name: a.name,
        databaseId: a.databaseId,
        enabled,
        pausedReason: pausedReasonOf(a),
        mine: a.createdBy === user.id,
        ownerName: owners.get(a.createdBy) ?? null,
        trigger: reduced ? typeOnly(trigger) : trigger,
        nextRunAt: nextRunAt(enabled, trigger, now),
        lastRun: run ? { id: run.id, at: run.at.toISOString(), status: runStatus(run), reason: skipReason(run), outcome: countsOf(run.outcome) } : null,
        holds,
        can: rights,
        reduced,
        usesAi: a.usesAi,
        usesWeather: a.usesWeather,
      };
    }),
    refs: refsFor(db, user, { pages: page.flatMap(({ a }) => a.databaseId ?? []) }),
    nextCursor: lines.length > PAGE ? Buffer.from(JSON.stringify(page.at(-1)!.place)).toString("base64url") : null,
  };
}
