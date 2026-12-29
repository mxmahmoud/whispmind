import {
  aiStepProblem,
  askRequired,
  NO_AI_SOURCES,
  routineFormOf,
  taskOf,
  taskSteps,
  usesAi,
  type AiStepSources,
  type Automation,
  type AutomationAccess,
  type AutomationCondition,
  type AutomationSaveInput,
  type ButtonStep,
  type DatabaseData,
  type MessageKey,
  type NotifyStep,
  type PublicUser,
  type RoutineFormKind,
  type TaskForm,
  type TaskResult,
} from "@whispmind/shared";
import { aiStepFormProblem } from "../buttons/aiStepForm";
import {
  automationBody,
  browserTimeZone,
  conditionsFor,
  conditionsProblem,
  defaultTrigger,
  hasRow,
  incompleteProblem,
  triggerStepsProblem,
} from "../database/automationForm";
import type { Offers } from "./offers";
import { goneOf, kindsLookedFor, type RowsSettings } from "./rowsFound";
import { isStarterId, shownStarters, STARTER_FORMS } from "./starters";
import { needsDatabase, whenChoiceOf, type WhenForm } from "./when";

/*
 * What the overlay of one routine holds, how it is read from a stored automation and written back, what is still
 * missing in it, and which rows it draws. No React here, so it can be tested alone. The server checks all of it again.
 */

export interface RoutineForm {
  /** Null until the first save. */
  id: string | null;
  /** Null for a personal routine, and for one that has not chosen its database yet. */
  databaseId: string | null;
  name: string;
  enabled: boolean;
  /** Which of the three forms "What it does" shows. */
  kind: RoutineFormKind;
  when: WhenForm;
  /** The notify step of a message. */
  message: NotifyStep;
  /** The task in words. */
  task: TaskForm;
  /** The fixed steps. Only read while `kind` is "steps"; the other two build theirs (stepsOf). */
  steps: ButtonStep[];
  conditions: AutomationCondition[];
  timeZone: string | null;
  access: AutomationAccess;
  /** It runs as the person looking at it. Only then is `access` sent (someone else's save takes the routine over). */
  owned: boolean;
  /** A guest never sends `access`. */
  guest: boolean;
  /** Set by the starter whose point is what it reads: reading nothing is then listed as missing. Never saved. */
  wantsRead: boolean;
}

export type FormUser = Pick<PublicUser, "id" | "role">;

/** The rows of the overlay, in the order they are drawn. */
export const SECTION_IDS = ["when", "what", "read", "result", "told", "permissions", "more"] as const;
export type SectionId = (typeof SECTION_IDS)[number];

export interface LeftItem {
  section: SectionId;
  key: MessageKey;
}

/** A stored trigger or step this version can't read arrives as `{ type: "unreadable" }`, which the types don't list. */
export const isUnreadable = (part: { type: string }): boolean => part.type === "unreadable";

/** Whether it runs only with a certain forecast: without the weather each of its runs is skipped. */
export const needsWeather = (conditions: readonly { type: string }[]): boolean => conditions.some((c) => c.type === "weather");

export const hasUnreadable = (form: RoutineForm): boolean => isUnreadable(form.when) || (form.kind === "steps" && form.steps.some(isUnreadable));

const AI_TEXT = "{{ai.text}}";
/** What a notice says when the result is somewhere else: written by the server from what the run did. */
const RESULT = "{{result}}";

export const runnerStep = (body?: string): NotifyStep => ({ type: "notify", to: [{ kind: "runner" }], title: "", ...(body ? { body } : {}) });

const blankTask = (about = false): TaskForm => ({
  instructions: "",
  // On for a new task of somebody who wrote about themselves: the switch is in view, and nothing is turned on later without a word.
  sources: { ...NO_AI_SOURCES, domains: [], ...(about ? { about: true } : {}) },
  depth: "quick",
  result: { to: "message" },
  told: runnerStep(AI_TEXT),
});

/* ---------- A new routine ---------- */

export interface NewRoutineOptions {
  databaseId?: string | null;
  /** The id of a ready-made start, as the address names it. One this server can't run is ignored. */
  starter?: string | null;
  now?: Date;
}

/** A new routine: owner only, off, every week on today's weekday at 8:00, on this device's clock. */
export function newForm(user: FormUser, offers: Offers, { databaseId = null, starter, now = new Date() }: NewRoutineOptions = {}): RoutineForm {
  const guest = user.role === "guest";
  const zone = browserTimeZone();
  const blank: RoutineForm = {
    id: null,
    databaseId,
    name: "",
    enabled: false,
    // A guest has no choice: fixed steps, starting with one that adds a row.
    kind: guest ? "steps" : offers.ai ? "task" : "message",
    when: defaultTrigger("schedule", [], undefined, now, zone),
    message: runnerStep(),
    task: blankTask(offers.about),
    steps: guest ? [{ type: "add_row", databaseId: databaseId ?? "", values: {}, open: false }] : [],
    conditions: [],
    timeZone: zone,
    access: { edit: "owner", ask: false },
    owned: true,
    guest,
    wantsRead: false,
  };
  if (!starter || !isStarterId(starter) || !shownStarters(offers).includes(starter)) return blank;
  // What a guest is offered must stay something a guest may save.
  if (guest && starter !== "weekly") return blank;
  return STARTER_FORMS[starter](blank);
}

/* ---------- Reading a stored routine ---------- */

/** Whether a step came with its fields: the reduced view names only its type, and nothing can be read from that. */
const whole = (step: ButtonStep) => (step.type === "notify" ? "to" in step : step.type === "ai" ? "output" in step : true);

/**
 * The steps of somebody else's routine, without what its owner wrote about themselves being gone by: saving it takes it over, and whoever
 * does decides about their own text.
 */
function withoutAbout(steps: ButtonStep[]): ButtonStep[] {
  const [first, ...rest] = steps;
  if (first?.type !== "ai" || !first.sources?.about) return steps;
  const { about: _about, ...sources } = first.sources;
  return [{ ...first, sources }, ...rest];
}

/** The form of a stored routine. What a short form cannot carry makes it "steps", so nothing is ever changed unasked. */
export function formOf(automation: Automation, user: FormUser): RoutineForm {
  const steps = automation.createdBy === user.id ? automation.steps : withoutAbout(automation.steps);
  const kind: RoutineFormKind = steps.every(whole) ? routineFormOf(steps) : "steps";
  return {
    id: automation.id,
    databaseId: automation.databaseId,
    name: automation.name,
    enabled: automation.enabled,
    kind,
    when: automation.trigger,
    message: kind === "message" ? (steps[0] as NotifyStep) : runnerStep(),
    task: kind === "task" ? taskOf(steps)! : blankTask(),
    steps,
    conditions: automation.conditions,
    timeZone: automation.timeZone,
    access: automation.access,
    owned: automation.createdBy === user.id,
    guest: user.role === "guest",
    wantsRead: false,
  };
}

/* ---------- Writing it back ---------- */

/** The steps the form stands for, before what the trigger can't have is left out. */
export function stepsOf(form: RoutineForm): ButtonStep[] {
  if (form.kind === "steps") return form.steps;
  return form.kind === "task" ? taskSteps(form.task) : [form.message];
}

/** The title a new page gets when none was stored: the routine's name and the day. */
export const pageTitle = (name: string) => `${name.trim()} {{today}}`.trim();

/**
 * Whether a run will wait for the owner's OK: as chosen, and always where askRequired says so. The server refuses "ask
 * first" without an AI step or for a removed row. What is saved and what the sentence says both rest on this answer.
 */
export function asksFirst(form: RoutineForm): boolean {
  const steps = stepsOf(form);
  return usesAi(steps) && form.when.type !== "row_removed" && (form.access.ask || askRequired(steps));
}

/** What is sent to save the form. */
export function bodyOf(form: RoutineForm): AutomationSaveInput {
  const { result } = form.task;
  const named =
    form.kind === "task" && form.id === null && result.to === "page" && !result.title.trim()
      ? { ...form, task: { ...form.task, result: { ...result, title: pageTitle(form.name) } } }
      : form;
  const body = automationBody({
    name: form.name,
    enabled: form.enabled,
    trigger: form.when,
    conditions: form.conditions,
    timeZone: form.timeZone,
    steps: stepsOf(named),
  });
  return {
    ...body,
    // Kept as it is, a schedule's too: the server prefers it to the one in the trigger.
    timeZone: form.timeZone,
    ...(form.owned && !form.guest ? { access: { ...form.access, ask: asksFirst(form) } } : {}),
  };
}

/* ---------- Changing what it does ---------- */

const readsNothing = (s: AiStepSources) => !s.workspace && !s.web && !s.row && !s.rowUrl && !s.viewId && !s.pages?.length && !s.databases?.length;

/** A task in words as a new routine has it: no words, nothing to read and no place for its result. */
const isEmptyTask = ({ instructions, sources, result }: TaskForm) => !instructions.trim() && readsNothing(sources) && result.to === "message";

/** The one step of a new message with nothing written in it. */
const isBlankStep = (steps: readonly ButtonStep[]) => steps.length === 1 && JSON.stringify(steps[0]) === JSON.stringify(runnerStep());

/**
 * Whether "What it does" can be switched: back from fixed steps only while they still have that form's shape, or hold
 * nothing that could be lost.
 */
export function canUseKind(form: RoutineForm, kind: RoutineFormKind): boolean {
  return kind === form.kind || kind === "steps" || form.kind !== "steps" || routineFormOf(form.steps) === kind || isBlankStep(form.steps);
}

/** Switches "What it does". A task that holds nothing yet becomes the step of a message: nobody asked for an AI step. */
export function withKind(form: RoutineForm, kind: RoutineFormKind): RoutineForm {
  if (kind === form.kind || !canUseKind(form, kind)) return form;
  if (kind === "steps") return { ...form, kind, steps: form.kind === "task" && isEmptyTask(form.task) ? [form.message] : stepsOf(form) };
  if (form.kind !== "steps") return { ...form, kind };
  return kind === "message" ? { ...form, kind, message: form.steps[0] as NotifyStep } : { ...form, kind, task: taskOf(form.steps) ?? form.task };
}

/*
 * Only the owner's save carries `access`; anyone else's takes the routine over and keeps what is stored. So their form
 * is never changed there, or "Ask me first" would show as on although the save does not turn it on.
 */
const sendsAccess = (form: RoutineForm) => form.owned && !form.guest;

/** A change that makes "Ask me first" required turns it on, so that it stays on if the requirement goes again. */
function turnedOn(before: RoutineForm, after: RoutineForm): RoutineForm {
  return sendsAccess(after) && askRequired(stepsOf(after)) && !askRequired(stepsOf(before)) ? { ...after, access: { ...after.access, ask: true } } : after;
}

/**
 * Where the result goes. The model's text is only for the owner, so "only into the message" tells nobody else; with a
 * place the others can open, the notice says what the run did.
 */
export function withResult(form: RoutineForm, result: TaskResult): RoutineForm {
  const was = form.task.result.to;
  let { told } = form.task;
  if (result.to === "message") {
    told = { type: "notify", to: [{ kind: "runner" }], title: told?.title ?? "", body: AI_TEXT, ...(told?.quiet ? { quiet: true } : {}), ...(told?.daily ? { daily: true } : {}) };
  } else if (was === "message" && told?.body === AI_TEXT) {
    told = { ...told, body: RESULT };
  }
  const placed = result.to === "page" && !result.title && form.id !== null ? { ...result, title: pageTitle(form.name) } : result;
  return turnedOn(form, { ...form, task: { ...form.task, result: placed, told } });
}

/** Who is told: the message itself, or the notice after a task. Fixed steps say it in their own steps. */
export const toldOf = (form: RoutineForm): NotifyStep | null => (form.kind === "message" ? form.message : form.kind === "task" ? form.task.told : null);

/**
 * Whether a notice of this routine takes the place of the one before it: those about one row, page or database do. Without a place, about a
 * page made for it or about a row that was removed, each stands by itself.
 */
export function replacesNotices(form: RoutineForm): boolean {
  if (form.when.type === "row_removed") return false;
  if (hasRow(form.when)) return true;
  const to = form.kind === "task" ? form.task.result.to : "message";
  return to === "rows" || to === "append" || (to !== "page" && form.databaseId !== null);
}

/** A message cannot go without its step; a task without one tells only when it fails. */
export function withTold(form: RoutineForm, told: NotifyStep | null): RoutineForm {
  if (form.kind === "message") return told ? { ...form, message: told } : form;
  return form.kind === "task" ? turnedOn(form, { ...form, task: { ...form.task, told } }) : form;
}

/** What the run may read: of a task, or of fixed steps that begin with an AI step. */
export function sourcesOf(form: RoutineForm): AiStepSources | null {
  if (form.kind === "task") return form.task.sources;
  const first = form.kind === "steps" ? form.steps[0] : undefined;
  return first?.type === "ai" ? (first.sources ?? null) : null;
}

/** Other sources. Choosing "everything" turns "Ask me first" on. */
export function withSources(form: RoutineForm, sources: AiStepSources): RoutineForm {
  const before = sourcesOf(form);
  if (!before) return form;
  const access = sendsAccess(form) && sources.workspace && !before.workspace ? { ...form.access, ask: true } : form.access;
  if (form.kind === "task") return { ...form, access, task: { ...form.task, sources } };
  return { ...form, access, steps: form.steps.map((s, i) => (i === 0 && s.type === "ai" ? { ...s, sources } : s)) };
}

/**
 * The form of an unsaved routine without the database picked for it, and without what only that database could give:
 * a condition on its rows, the reading of the row or of one of its views, and editing by its editors.
 */
export function withoutDatabase(form: RoutineForm): RoutineForm {
  const next: RoutineForm = {
    ...form,
    databaseId: null,
    conditions: form.conditions.filter((c) => c.type !== "row"),
    access: { ...form.access, edit: "owner" },
  };
  const sources = sourcesOf(next);
  return sources ? withSources(next, { ...sources, row: false, rowUrl: null, viewId: null }) : next;
}

/**
 * What was typed while a save was on its way, kept on top of what the save made of the routine: its id, whose it is,
 * and the title a new page got with its first save. `sent` is the form that was saved.
 */
export function keptAfterSave(typed: RoutineForm, saved: RoutineForm, sent: RoutineForm): RoutineForm {
  const next: RoutineForm = { ...typed, id: saved.id, databaseId: saved.databaseId, owned: saved.owned };
  const { result } = next.task;
  if (sent.id === null && next.kind === "task" && result.to === "page" && !result.title.trim() && saved.task.result.to === "page")
    return { ...next, task: { ...next.task, result: { ...result, title: saved.task.result.title } } };
  return next;
}

/* ---------- What is still missing ---------- */

const nobody = (step: NotifyStep) =>
  !step.to?.length || step.to.some((t) => (t.kind === "people" && !t.propertyId) || (t.kind === "users" && !t.userIds.length));

const noWords = (step: NotifyStep) => !step.title?.trim() && !step.body?.trim();

/** Steps that write something: a notice without words after one of them is called by what it wrote, and leads there. */
const writes = (step: ButtonStep) => ["add_row", "update_row", "create_page", "append_page"].includes(step.type) || (step.type === "ai" && step.output?.kind === "rows");

/** The short line for each thing the old dialog's check of the steps can find. */
const STEP_PROBLEMS: Partial<Record<MessageKey, MessageKey>> = {
  "automation.stepNoDatabase": "routine.left.database",
  "automation.stepNoAddress": "routine.left.address",
  "button.badUrl": "routine.left.address",
  "automation.stepNobody": "routine.left.person",
  "button.notifyNoPeopleColumn": "routine.left.column",
};

/** `personal`: a routine of no database, so there is no current page to put a new one under. */
function stepsLeft(form: RoutineForm, personal: boolean): MessageKey[] {
  if (!form.steps.length) return ["routine.left.step"];
  const left: MessageKey[] = [];
  // As for a message: what a notice without words would be called by.
  let named = hasRow(form.when);
  for (const step of form.steps) {
    if (isUnreadable(step)) {
      left.push("button.step.unreadable");
      continue;
    }
    // Asked one step at a time, so that each missing thing counts; the trigger's own column is listed with "When".
    const problem = incompleteProblem({ type: "row_added" }, [step]);
    if (problem) left.push(STEP_PROBLEMS[problem] ?? "routine.left.step");
    // A person target can also name nobody: "people chosen by name" before anyone is chosen.
    else if (step.type === "notify" && nobody(step)) left.push("routine.left.person");
    if (step.type === "notify" && !named && noWords(step)) left.push("routine.left.message");
    named ||= writes(step);
    if (step.type === "create_page" && !step.parentId && personal) left.push("routine.left.page");
    if (step.type === "ai" && !step.instructions?.trim()) left.push("routine.left.instructions");
    if (step.type === "ai" && step.output?.kind === "rows" && !step.output.databaseId) left.push("routine.left.database");
  }
  // What else the AI step can be refused for: a value without a name or with another's, a variable in its
  // instructions, not being the first step. No instruction and no database are listed above.
  const ai = aiStepFormProblem(form.steps);
  if (ai && ai !== "automation.aiEmpty" && ai !== "automation.aiNoDatabase") left.push("routine.left.step");
  // Without the parts of an AI step that are not sent without a row.
  const sent = automationBody({ name: "", enabled: false, trigger: form.when, conditions: [], timeZone: null, steps: form.steps }).steps;
  if (triggerStepsProblem(form.when, sent)) left.push("routine.left.stepFits");
  return left;
}

/** The settings of the rows a task or an AI step among fixed steps adds; null when it adds none. */
export function rowsOf(form: RoutineForm): RowsSettings | null {
  if (form.kind === "task") return form.task.result.to === "rows" ? form.task.result : null;
  const first = form.kind === "steps" ? form.steps[0] : undefined;
  return first?.type === "ai" && first.output?.kind === "rows" ? first.output : null;
}

/** The form with those settings changed, wherever it has them. */
export function withRows(form: RoutineForm, change: <T extends RowsSettings>(rows: T) => T): RoutineForm {
  if (form.kind === "task") {
    const { result } = form.task;
    return result.to === "rows" ? { ...form, task: { ...form.task, result: change(result) } } : form;
  }
  if (form.kind !== "steps") return form;
  return { ...form, steps: form.steps.map((s, i) => (i === 0 && s.type === "ai" && s.output?.kind === "rows" ? { ...s, output: change(s.output) } : s)) };
}

/** The database whose columns have to be known to say whether the kinds and the rating still fit; null when none do. */
export const ratedDatabaseOf = (form: RoutineForm): string | null => {
  const rows = rowsOf(form);
  return (rows?.each || rows?.rate) && rows.databaseId ? rows.databaseId : null;
};

/** The columns of the database that rows go to, and its views where they are known. */
export type RowsTarget = Pick<DatabaseData, "properties"> & Partial<Pick<DatabaseData, "views">>;

/** What of the kinds and the rating isn't chosen, or is gone. `target`: once it is loaded. */
function findsLeft(form: RoutineForm, target: RowsTarget | null | undefined): MessageKey[] {
  const { each, rate } = rowsOf(form) ?? {};
  const has = (id: string, ...types: string[]) => !target || target.properties.some((p) => p.id === id && types.includes(p.type));
  const kinds = each && target && !kindsLookedFor(target.properties.find((p) => p.id === each.propertyId), each).length;
  const gone = rate && target ? goneOf(rate, target) : null;
  return [
    ...(each && (kinds || !has(each.propertyId, "select", "multi_select")) ? (["routine.left.kinds"] as const) : []),
    ...(rate && (!rate.propertyId || !has(rate.propertyId, "number") || gone?.reason || gone?.over || gone?.marks) ? (["routine.left.rating"] as const) : []),
    ...(gone?.view ? (["routine.left.rateView"] as const) : []),
  ];
}

/**
 * What still has to be filled in before the routine can be turned on, by the row it belongs to, in the order of the
 * rows. `database`: the columns of the routine's database, once they are loaded; `target`: those of the one that rows go to, and its views.
 */
export function leftToDo(
  form: RoutineForm,
  ctx: { database?: Pick<DatabaseData, "properties"> | null; target?: RowsTarget | null } = {},
): LeftItem[] {
  const left: LeftItem[] = [];
  const add = (section: SectionId, key: MessageKey) => left.push({ section, key });
  const trigger = form.when;
  const properties = ctx.database?.properties;
  // An unreadable trigger is of no kind: nothing else of "When" can be asked about it.
  const unreadable = isUnreadable(trigger);
  const choice = unreadable ? null : whenChoiceOf(trigger, form.conditions);
  const wantsDatabase = !!choice && needsDatabase(choice);

  if (unreadable) add("when", "automation.trigger.unreadable");
  if (wantsDatabase && !form.databaseId) add("when", "routine.left.database");
  if (trigger.type === "date_reached" || trigger.type === "property_changed") {
    const column = properties?.find((p) => p.id === trigger.propertyId);
    if (!trigger.propertyId || (properties && (!column || (trigger.type === "date_reached" && column.type !== "date")))) add("when", "routine.left.column");
  }
  if (trigger.type === "row_changed" && properties && trigger.propertyIds?.some((id) => !properties.some((p) => p.id === id)))
    add("when", "routine.left.column");
  if (trigger.type === "schedule" && [trigger, ...(trigger.alsoAt ?? [])].some((at) => at.frequency === "weekly" && !at.weekdays?.length))
    add("when", "routine.left.weekday");
  const conditions = conditionsFor(trigger, form.conditions);
  conditions.forEach((c, i) => {
    if (c.type === "weather" && !c.place.name.trim()) add(i === 0 && choice === "weather" ? "when" : "more", "routine.left.place");
  });

  if (form.kind === "message") {
    // With a row an empty title means the row's name; without one there is nothing to say.
    if (!hasRow(trigger) && noWords(form.message)) add("what", "routine.left.message");
  } else if (form.kind === "task") {
    if (!form.task.instructions.trim()) add("what", "routine.left.instructions");
    // The server takes no other variable in instructions, and would refuse the save.
    else if (aiStepProblem(taskSteps(form.task)) === "variables") add("what", "routine.what.onlyTodayNow");
    if (form.wantsRead && readsNothing(form.task.sources)) add("read", "routine.left.read");
    const { result } = form.task;
    if (result.to === "rows" && !result.databaseId) add("result", "routine.left.database");
    for (const key of findsLeft(form, ctx.target)) add("result", key);
    if ((result.to === "append" && !result.pageId) || (result.to === "page" && !result.parentId)) add("result", "routine.left.page");
  } else {
    // Until a database is chosen for a trigger that needs one, it is not yet known to be a personal routine.
    for (const key of [...stepsLeft(form, !form.databaseId && !wantsDatabase), ...findsLeft(form, ctx.target)]) add("what", key);
  }

  const told = toldOf(form);
  if (told && nobody(told)) add("told", "routine.left.person");
  const rowConditions = conditions.filter((c) => c.type === "row");
  if (properties && conditionsProblem(rowConditions, { properties } as DatabaseData)) add("more", "routine.left.condition");
  return left;
}

/* ---------- Which rows are drawn ---------- */

/** The rows of the overlay for this form; a row that does not apply is not drawn. */
export function rowsFor(form: RoutineForm): SectionId[] {
  const drawn: Record<SectionId, boolean> = {
    when: true,
    what: true,
    read: form.kind === "task" || (form.kind === "steps" && form.steps[0]?.type === "ai"),
    result: form.kind === "task",
    told: form.kind !== "steps",
    permissions: form.databaseId !== null,
    more: true,
  };
  return SECTION_IDS.filter((id) => drawn[id]);
}
