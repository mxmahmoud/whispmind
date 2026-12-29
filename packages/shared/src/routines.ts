import type { AiTaskDepth } from "./ai.js";
import { usesAi, type AiStep, type AiStepEach, type AiStepOutput, type AiStepRate, type AiStepSources, type ButtonStep, type NotifyStep } from "./buttons.js";

/**
 * Routines: what the interface calls an automation (automations.ts). Here is what the browser and the server must read
 * the same way: the limits, the three forms a list of steps can be shown in, and what the steps say about how far a
 * run reads and whom its result reaches. Pure functions, without texts: the server's checks and the form's hints rest
 * on the same answers.
 */

export const ROUTINE_LIMITS = {
  /** Routines a person may own. */
  perPerson: 100,
  /** Runs of one routine in 24 hours; and in an hour, for one about rows. */
  runsPerDay: 200,
  runsPerHour: 60,
  /** Results of one routine waiting for an OK at once, and the days each can still be applied. */
  openHolds: 20,
  holdDays: 14,
  /** Pages read under one chosen page. */
  pagesReadPerSource: 20,
  /** Runs skipped in a row for want of a service or a budget before the owner is told to have a look. */
  looksAfterSkips: 3,
} as const;

export type RoutineFormKind = "message" | "task" | "steps";

/** Where the result of a task in words goes. What is optional is there only when it was chosen, as in the step. */
export type TaskResult =
  | { to: "rows"; databaseId: string; max: number; values: Record<string, string>; each?: AiStepEach; rate?: AiStepRate; within?: number; oneStory?: true }
  | { to: "append"; pageId: string; mayBeEmpty?: true }
  | { to: "page"; parentId: string; title: string; mayBeEmpty?: true }
  | { to: "message"; mayBeEmpty?: true };

/** `depth` is carried as stored and has no control; `told` is the trailing notify step, whole. */
export interface TaskForm {
  instructions: string;
  sources: AiStepSources;
  depth: AiTaskDepth;
  result: TaskResult;
  told: NotifyStep | null;
}

/** All a step of a task writes: the text the AI step worked out, and nothing around it. */
const AI_TEXT = "{{ai.text}}";

/**
 * Whether a text holds a variable of the AI step ({{ai.text}}, {{ai.field.<name>}}…), read as fillTemplate reads
 * names: in any case, with spaces around them.
 */
export const namesAiResult = (text: string | undefined): boolean => /\{\{\s*ai\./i.test(text ?? "");

/** Equal as JSON keeps them: whatever the order of the keys, and a key without a value counts as absent. */
function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && a.length !== (b as unknown[]).length) return false;
  const [left, right] = [a as Record<string, unknown>, b as Record<string, unknown>];
  return [...new Set([...Object.keys(left), ...Object.keys(right)])].every((key) => sameJson(left[key], right[key]));
}

/** What a task's steps would be as a form, going by their kinds and the places they name; taskOf() checks the rest. */
function readTask(steps: readonly ButtonStep[]): TaskForm | null {
  const [ai, ...after] = steps;
  if (ai?.type !== "ai" || ai.output.kind === "fields") return null;
  const last = after.at(-1);
  const told = last?.type === "notify" ? last : null;
  const [place, ...more] = told ? after.slice(0, -1) : after;
  if (more.length) return null;
  const form = (result: TaskResult): TaskForm => ({ instructions: ai.instructions, sources: ai.sources, depth: ai.depth, result, told });
  if (ai.output.kind === "rows") {
    const { databaseId, max, values, each, rate, within, oneStory } = ai.output;
    if (place) return null;
    return form({
      to: "rows",
      databaseId,
      max,
      values,
      ...(each ? { each } : {}),
      ...(rate ? { rate } : {}),
      ...(within ? { within } : {}),
      ...(oneStory ? { oneStory } : {}),
    });
  }
  const { mayBeEmpty } = ai.output;
  const text = mayBeEmpty ? { mayBeEmpty } : {};
  if (!place) return form({ to: "message", ...text });
  if (place.type === "append_page" && place.pageId) return form({ to: "append", pageId: place.pageId, ...text });
  // A title the model wrote would be a page's name in other people's lists: only fixed steps can hold one.
  if (place.type === "create_page" && place.parentId && !namesAiResult(place.title))
    return form({ to: "page", parentId: place.parentId, title: place.title, ...text });
  return null;
}

/**
 * The task form of steps that have its shape; null otherwise. Lossless by construction: it ends by building the steps
 * again and comparing them, and gives null when they differ. A value the form cannot carry (an `open` that is true, a
 * template, a field a later version adds) therefore makes the routine "steps", never a silent change.
 */
export function taskOf(steps: readonly ButtonStep[]): TaskForm | null {
  const form = readTask(steps);
  return form && sameJson(taskSteps(form), steps) ? form : null;
}

/** The steps a task form stands for. */
export function taskSteps(form: TaskForm): ButtonStep[] {
  const { instructions, sources, depth, result, told } = form;
  const output: AiStepOutput =
    result.to === "rows"
      ? {
          kind: "rows",
          databaseId: result.databaseId,
          max: result.max,
          values: result.values,
          ...(result.each ? { each: result.each } : {}),
          ...(result.rate ? { rate: result.rate } : {}),
          ...(result.within ? { within: result.within } : {}),
          ...(result.oneStory ? { oneStory: result.oneStory } : {}),
        }
      : { kind: "text", ...(result.mayBeEmpty ? { mayBeEmpty: result.mayBeEmpty } : {}) };
  const ai: AiStep = { type: "ai", instructions, sources, depth, output };
  const steps: ButtonStep[] = [ai];
  if (result.to === "append") steps.push({ type: "append_page", pageId: result.pageId, content: AI_TEXT });
  if (result.to === "page")
    steps.push({ type: "create_page", parentId: result.parentId, templateId: null, title: result.title, content: AI_TEXT, open: false });
  if (told) steps.push(told);
  return steps;
}

/** Which form these steps have. "message": exactly one notify step. "task": taskOf() is not null. Anything else: "steps". */
export function routineFormOf(steps: readonly ButtonStep[]): RoutineFormKind {
  if (steps.length === 1 && steps[0]!.type === "notify") return "message";
  return taskOf(steps) ? "task" : "steps";
}

/** The AI step of a routine, which is its first step (aiStepProblem). */
const aiStepOf = (steps: readonly ButtonStep[]): AiStep | null => (steps[0]?.type === "ai" ? steps[0] : null);

/** A step that tells the person the routine runs as, and nobody else. */
const tellsOwnerOnly = (step: ButtonStep) => step.type === "notify" && step.to.every((target) => target.kind === "runner");

/** The model's text goes to the owner alone: output "text", and every later step is a notify step to the runner only. */
export function resultStaysWithOwner(steps: readonly ButtonStep[]): boolean {
  return aiStepOf(steps)?.output.kind === "text" && steps.slice(1).every(tellsOwnerOnly);
}

/**
 * Nothing that these steps work out leaves the person they run as: each tells only them, but for a first AI step whose text
 * goes nowhere else. Links that are opened, addresses that are called, cells, pages, rows and notices to others all do.
 */
export function staysWithRunner(steps: readonly ButtonStep[]): boolean {
  return steps.every(tellsOwnerOnly) || resultStaysWithOwner(steps);
}

/**
 * The first step is an AI step that reads more than the row that set it off: chosen pages or databases, a view
 * (`viewId`), or everything (`workspace`). Not: `row`, `rowUrl`, the web.
 */
export function readsBeyondRow(steps: readonly ButtonStep[]): boolean {
  const sources = aiStepOf(steps)?.sources;
  return !!sources && (sources.workspace || !!sources.viewId || !!sources.pages?.length || !!sources.databases?.length);
}

/**
 * readsBeyondRow and not resultStaysWithOwner: such a run is reviewed (depth "checked"), and held when the review finds
 * instructions in what it read or could not be made.
 */
export function mustCheck(steps: readonly ButtonStep[]): boolean {
  return readsBeyondRow(steps) && !resultStaysWithOwner(steps);
}

/** Reads everything the owner can read and the result leaves the owner: only with `ask`. */
export function askRequired(steps: readonly ButtonStep[]): boolean {
  return !!aiStepOf(steps)?.sources.workspace && !resultStaysWithOwner(steps);
}

/** A new routine saved without `enabled`: off when it uses AI, tells anyone but its owner, or calls an address. */
export function startsOff(steps: readonly ButtonStep[]): boolean {
  return usesAi(steps) || steps.some((step) => step.type === "webhook" || (step.type === "notify" && !tellsOwnerOnly(step)));
}

/** The chosen pages and databases of the first step ([] for none). */
export function scopeOf(steps: readonly ButtonStep[]): { pages: { id: string; subpages: boolean }[]; databases: { id: string; viewId: string | null }[] } {
  const sources = aiStepOf(steps)?.sources;
  return { pages: sources?.pages ?? [], databases: sources?.databases ?? [] };
}
