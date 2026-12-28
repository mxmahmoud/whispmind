import { and, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  buttonStepSchema,
  mustCheck,
  namesAiResult,
  ROUTINE_LIMITS,
  t,
  textsOf,
  type AiRated,
  type AiStep,
  type AutomationHold,
  type AutomationHoldPreview,
  type AutomationRunOutcome,
  type AutomationSkipReason,
  type ButtonStep,
} from "@whispmind/shared";
import { z } from "zod";
import { aiOutcome, aiVariables, mostRows, plainOrWritten, proposedCells, type AiOutcome } from "./ai-step.js";
import { listProperties } from "./databases.js";
import type { Db } from "./db/index.js";
import { automationRuns, pages, type automations } from "./db/schema.js";
import { HttpError, notFound } from "./http.js";

/**
 * Results of a routine's AI step that wait for the owner's OK. The run's line in the log is `held` and keeps the result
 * (`held`), which nobody but the owner is shown, and only by listHolds: what everyone else who may see the line learns is that
 * something waits, and how much (`outcome.hold`). It is decided once. Applying it runs the steps that are left (automations.ts,
 * applyHold); otherwise it is dismissed, by the owner or because the routine changed, or runs out after ROUTINE_LIMITS.holdDays.
 * The result is gone from the line as soon as it no longer waits. The routine's next runs for its owner read it too, to compare
 * what they find with it (ai-finds.ts, waitingOf): no model and no note is told what it holds.
 */

type AutomationRow = typeof automations.$inferSelect;
type RunLine = typeof automationRuns.$inferSelect;
type Hold = NonNullable<AutomationRunOutcome["hold"]>;

const DAY = 24 * 3600_000;

/** How a run asks: as its routine says (`access.ask`), or because it is a trial. */
export interface Asks {
  ask: boolean;
  trial: boolean;
}

/** Whether a run may end up waiting: one that asks, and one whose result is held when the review finds instructions, or fails. */
export const mayHold = (steps: readonly ButtonStep[], { ask, trial }: Asks) => ask || trial || mustCheck(steps);

/** Whether a text of a step comes out empty with these values of the AI step. Any other variable, or formula, counts as text. */
const comesOutEmpty = (text: string, vars: Record<string, string>) =>
  !text.replace(/\{\{([^{}]+)\}\}/g, (variable, name: string) => vars[name.trim()] ?? variable).trim();

/**
 * Whether the steps would write nothing with this result: it holds no row and rates none anew, or holds no text and no value, and none of them would add
 * a text, a page or a row of its own, or call an address, all the same. Whom they tell doesn't count.
 */
function writesNothing(steps: readonly ButtonStep[], ai: AiOutcome): boolean {
  const { output } = ai.result;
  const vars = aiVariables(ai);
  if (output.kind === "rows" ? output.rows.length || output.rated?.length : vars["ai.text"]!.trim()) return false;
  return steps.slice(1).every((step) => {
    if (step.type === "append_page") return comesOutEmpty(step.content, vars);
    // Texts that come out empty leave their cells as they are.
    if (step.type === "update_row") return Object.values(step.values).every((text) => comesOutEmpty(text, vars));
    return step.type === "notify";
  });
}

/**
 * Why a result waits, or null when its steps run at once. What the review says of it comes before the other reasons, as the
 * owner has to know it when they look at the result: that something the run read holds instructions for an AI, or that a result
 * which has to be checked could not be, or not against all it was written from. So does one that says nothing of a review: its
 * run began before it had to be checked. And so does one whose review asked for corrections that could not be made: the draft
 * it found wrong is all there is. Such a one waits whatever is in it, as does that of a trial, which is there to be
 * looked at; one that waits only because the routine asks first has to hold something to decide on.
 */
export function whyHeld(steps: readonly ButtonStep[], { ask, trial }: Asks, ai: AiOutcome): Hold["why"] | null {
  const { notices, reviewed } = ai.result;
  const checked = mustCheck(steps);
  if (notices.includes("instructions_in_sources") && (checked || ask || trial)) return "instructions";
  if (checked && (!reviewed || notices.includes("not_reviewed") || notices.includes("not_revised"))) return "unchecked";
  if (trial) return "trial";
  return ask && !writesNothing(steps, ai) ? "ask" : null;
}

/** Whether as many results of a routine wait as may, those included that its runs at work may still bring. */
export function holdsFull(db: Db, automationId: string): boolean {
  const open = db
    .select({ n: count() })
    .from(automationRuns)
    .where(and(eq(automationRuns.automationId, automationId), inArray(automationRuns.status, ["held", "waiting"])))
    .get();
  return (open?.n ?? 0) >= ROUTINE_LIMITS.openHolds;
}

/**
 * Keeps the result of a run under way until its owner decides. `at`: when the run was set off, which is the day its steps
 * write when it is applied; `vars`: what the conditions gave them (the forecast), which can't be read again later. False when
 * the line is gone.
 */
export function holdResult(
  db: Db,
  lineId: string,
  steps: readonly ButtonStep[],
  { ai, at, vars, why, trial, ms }: { ai: AiOutcome; at: Date; vars: Record<string, string>; why: Hold["why"]; trial: boolean; ms: number },
): boolean {
  const { output, unread } = ai.result;
  const asked = (steps[0] as AiStep).output;
  // No more rows than the step may add.
  const proposed = output.kind === "rows" ? Math.min(output.rows.length, asked.kind === "rows" ? mostRows(asked) : Infinity) : 1;
  const rated = output.kind === "rows" ? (output.rated?.length ?? 0) : 0;
  const until = new Date(Date.now() + ROUTINE_LIMITS.holdDays * DAY).toISOString();
  return !!db
    .update(automationRuns)
    .set({
      status: "held",
      error: null,
      durationMs: ms,
      held: { ai: ai.result, at: at.toISOString(), ...(Object.keys(vars).length ? { vars } : {}) },
      outcome: { ...(unread ? { unread } : {}), ...(trial ? { trial } : {}), hold: { proposed, ...(rated ? { rated } : {}), until, why, state: "open" } },
    })
    .where(and(eq(automationRuns.id, lineId), eq(automationRuns.status, "running")))
    .run().changes;
}

// --- Decided -----------------------------------------------------------------------------------------------------------------

const decided = () => new HttpError(409, "decided", t("error.routine.decided"));

/** The outcome of a line whose hold is no longer open. */
const withState = (outcome: AutomationRunOutcome | null, state: Hold["state"]): AutomationRunOutcome | null =>
  outcome?.hold ? { ...outcome, hold: { ...outcome.hold, state } } : outcome;

/** When a result can't be applied any more. */
const endOf = (line: Pick<RunLine, "outcome" | "createdAt">) =>
  Date.parse(line.outcome?.hold?.until ?? "") || line.createdAt.getTime() + ROUTINE_LIMITS.holdDays * DAY;

/** What `seen` stands for: this result, of the routine as it was last saved. */
const seenOf = (a: Pick<AutomationRow, "updatedAt">, runId: string) => `${runId}:${a.updatedAt?.getTime() ?? 0}`;

/** Ends a hold without applying it: one that waits, or one `taken` whose turn is still to come. False when it was decided. */
function close(db: Db, line: Pick<RunLine, "id" | "outcome">, reason: Extract<AutomationSkipReason, "dismissed" | "expired">, taken = false): boolean {
  return !!db
    .update(automationRuns)
    .set({ status: "skipped", error: reason, held: null, outcome: withState(line.outcome, reason) })
    .where(and(eq(automationRuns.id, line.id), eq(automationRuns.status, taken ? "running" : "held")))
    .run().changes;
}

const openLines = (db: Db, automationId?: string) =>
  db
    .select({ id: automationRuns.id, outcome: automationRuns.outcome, createdAt: automationRuns.createdAt })
    .from(automationRuns)
    .where(and(eq(automationRuns.status, "held"), automationId === undefined ? undefined : eq(automationRuns.automationId, automationId)))
    .all();

/** Ends the holds that waited too long: of one routine, or of all. */
export function expireHolds(db: Db, automationId?: string) {
  const now = Date.now();
  for (const line of openLines(db, automationId)) if (endOf(line) <= now) close(db, line, "expired");
}

/** Ends all open holds of a routine, which is no longer the one they are results of. */
export function dismissHolds(db: Db, automationId: string) {
  for (const line of openLines(db, automationId)) close(db, line, "dismissed");
}

/** A line of a routine whose result waits, or did. Any other doesn't exist here. */
function lineOf(db: Db, automationId: string, runId: string): RunLine & { outcome: AutomationRunOutcome & { hold: Hold } } {
  const line = db
    .select()
    .from(automationRuns)
    .where(and(eq(automationRuns.id, runId), eq(automationRuns.automationId, automationId)))
    .get();
  if (!line?.outcome?.hold) throw notFound();
  return line as ReturnType<typeof lineOf>;
}

/** Ends one hold, as its owner asked. Nothing of the result is used. */
export function dismissHold(db: Db, automationId: string, runId: string) {
  if (!close(db, lineOf(db, automationId, runId), "dismissed")) throw decided();
}

/** A result taken to be applied, with its line, which is under way from now on. */
export interface TakenHold {
  line: RunLine;
  ai: unknown;
  at: Date;
  vars: Record<string, string>;
}

/**
 * Takes a result to apply it: once, whatever comes at the same time, and only the one the owner looked at (`seen`, of the
 * preview), of the routine as it still is. From here on the line no longer holds it: should the server stop now, the run is
 * cut off like any other, and not applied a second time.
 */
export function takeHold(db: Db, a: AutomationRow, runId: string, seen: string): TakenHold {
  // One whose time is up says so, also when nobody noticed yet.
  expireHolds(db, a.id);
  const line = lineOf(db, a.id, runId);
  if (seen !== seenOf(a, line.id)) throw new HttpError(409, "changed", t("error.routine.changed"));
  if (line.outcome.hold.state === "expired") throw new HttpError(410, "expired", t("error.routine.expired"));
  if (!line.held) throw decided();
  const { ai, at, vars = {} } = line.held;
  const outcome = withState(line.outcome, "applied");
  const taken = db
    .update(automationRuns)
    .set({ status: "running", held: null, outcome })
    .where(and(eq(automationRuns.id, line.id), eq(automationRuns.status, "held")))
    .run();
  if (!taken.changes) throw decided();
  return { line: { ...line, status: "running", held: null, outcome }, ai, at: new Date(at), vars };
}

/** Ends a result taken to be applied, whose routine became another one before its turn: like those that still waited then. */
export const dismissTaken = (db: Db, { line }: TakenHold) => close(db, line, "dismissed", true);

// --- Looked at ---------------------------------------------------------------------------------------------------------------

/** The variables in all texts of some steps, in small letters: their case makes no difference. */
const variablesIn = (value: unknown): string[] =>
  typeof value === "string"
    ? [...value.matchAll(/\{\{([^{}]+)\}\}/g)].map((m) => m[1]!.trim().toLowerCase())
    : Object.values(value ?? {}).flatMap(variablesIn);

/**
 * Where the first step that takes the AI's text puts it. A cell of the row counts as text added to the row, and a new row as
 * a page made in its database; what is only told, or sent to an address, has no place.
 */
function placeOf(steps: readonly ButtonStep[], here: string | null): Pick<Extract<AutomationHoldPreview, { kind: "text" }>, "to" | "pageId"> {
  for (const step of steps.slice(1)) {
    if (!textsOf(step).some(namesAiResult)) continue;
    if (step.type === "append_page") return { to: "append", pageId: step.pageId ?? here };
    if (step.type === "update_row") return { to: "append", pageId: here };
    if (step.type === "create_page") return { to: "page", pageId: step.parentId ?? here };
    if (step.type === "add_row") return { to: "page", pageId: step.databaseId };
  }
  return { to: "message", pageId: null };
}

/**
 * What the owner is shown of a result, as plain text: the model wrote it, maybe after reading what somebody else did. All that
 * applying it writes is there, and nothing is cut: what matters could otherwise be put behind the part they look at. The limits
 * of the result itself (ai-recipes.ts) keep it short enough.
 */
function previewOf(db: Db, steps: readonly ButtonStep[], here: string | null, ai: AiOutcome): AutomationHoldPreview {
  const later = steps.slice(1);
  const vars = aiVariables(ai);
  // The content of a page and a notice read the Markdown of a value. Anything else (a cell, a request) takes it as it is
  // written, and so it is shown then: a named value also when it is taken with all the others, by {{ai.text}}.
  const written = variablesIn(later.filter((step) => step.type !== "notify").map((step) => ({ ...step, content: undefined })));
  const shown = (name: string) => {
    const value = vars[name] ?? "";
    const asWritten = written.includes(name.toLowerCase()) || (name.startsWith("ai.field.") && written.includes("ai.text"));
    return asWritten ? value : plainOrWritten(value);
  };
  const sources = variablesIn(later).includes("ai.sources") ? shown("ai.sources") : "";
  return { ...resultOf(db, steps, here, ai, shown), ...(sources ? { sources } : {}) };
}

/** The entries that would get another rating or reason, by what they are called now; one that is gone gets none. */
function ratedPreview(db: Db, rated: readonly AiRated[]) {
  return rated.flatMap(({ rowId, rating, reason, was }) => {
    const row = db.select({ title: pages.title }).from(pages).where(and(eq(pages.id, rowId), isNull(pages.deletedAt))).get();
    return row ? [{ title: row.title || t("common.untitled"), from: was, to: rating ?? was, ...(reason !== undefined ? { reason } : {}) }] : [];
  });
}

/** The result itself in a preview. `shown`: a variable of the AI step as its owner is shown it. */
function resultOf(db: Db, steps: readonly ButtonStep[], here: string | null, ai: AiOutcome, shown: (name: string) => string): AutomationHoldPreview {
  const { output } = ai.result;
  if (output.kind === "rows") {
    const asked = (steps[0] as AiStep).output;
    if (asked.kind !== "rows") return { kind: "rows", databaseId: "", titles: [], cells: [] };
    const properties = listProperties(db, asked.databaseId);
    const rated = asked.rate ? ratedPreview(db, output.rated ?? []) : [];
    const rows = output.rows.slice(0, mostRows(asked)).map((row) => proposedCells(properties, asked, row, ai.scope));
    const isTitle = ({ property }: (typeof rows)[number][number]) => property.type === "title";
    return {
      kind: "rows",
      databaseId: asked.databaseId,
      // A row is named by its title, or by its first text where the author sets the title.
      titles: rows.map((cells) => {
        const name = cells.find(isTitle) ?? cells.find(({ property: { type } }) => type === "text" || type === "url");
        return name?.value.replace(/\s+/g, " ").trim() || t("common.untitled");
      }),
      cells: rows.map((cells) => cells.filter((cell) => !isTitle(cell)).map(({ property, value }) => ({ name: property.name, value }))),
      ...(rated.length ? { rated } : {}),
    };
  }
  if (output.kind === "fields") {
    const names = Object.keys(output.fields);
    return { kind: "fields", names, values: names.map((name) => shown(`ai.field.${name}`)) };
  }
  return { kind: "text", ...placeOf(steps, here), text: shown("ai.text") };
}

/** The results of a routine that wait, the latest first, for the person it runs as. Nobody else is shown any. */
export function listHolds(db: Db, a: AutomationRow, userId: string, appUrl: string): AutomationHold[] {
  if (a.createdBy !== userId) return [];
  expireHolds(db, a.id);
  const steps = z.array(buttonStepSchema).safeParse(a.steps).data ?? [];
  return db
    .select()
    .from(automationRuns)
    .where(and(eq(automationRuns.automationId, a.id), eq(automationRuns.status, "held")))
    .orderBy(desc(automationRuns.createdAt), desc(sql`rowid`))
    .all()
    .flatMap((line) => {
      const { outcome, held } = line;
      const ai = aiOutcome(held?.ai, appUrl);
      if (!outcome?.hold || !held || !ai) return [];
      const { until, why } = outcome.hold;
      const preview = previewOf(db, steps, line.rowId ?? a.databaseId, ai);
      return [{ runId: line.id, at: held.at, until, trial: outcome.trial === true, why, preview, seen: seenOf(a, line.id) }];
    });
}
