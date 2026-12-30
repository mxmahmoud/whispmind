import { eq, inArray, or, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  aiNoticeKey,
  allViewFilters,
  buttonConfigSchema,
  CALC_FUNCTIONS,
  calcVariables,
  cellFromText,
  cutFileName,
  dateTimeFormat,
  DEFAULT_LOCALE,
  fillTemplate,
  FORM_FILES_MAX,
  FormulaError,
  intlLocale,
  isCalendarDay,
  isLocale,
  isSingleOption,
  isRelationIdentityOperator,
  FORMULA_TEMPLATE,
  listText,
  namesAiResult,
  NOTIFY_PER_HOUR,
  NOTIFY_RECIPIENTS_MAX,
  notifiesPeople,
  parseCalcVariable,
  PEOPLE_TYPES,
  PERSON_CELL_MAX,
  plainFileName,
  RESULT_VARIABLE,
  shiftDate,
  staysWithRunner,
  type AiRated,
  type AiStepRate,
  type AutomationRunOutcome,
  type CalcFunction,
  type CalcResult,
  uniqueIdText,
  type CellValue,
  t,
  textsOf,
  tIn,
  variableAlone,
  type ButtonConfig,
  type ChangeOrigin,
  type ButtonStep,
  type DatabaseProperty,
  type DatabaseRow,
  type FormField,
  type FormulaResult,
  type Locale,
  type RunButtonInput,
  type RunButtonResult,
  type ViewConfig,
} from "@whispmind/shared";
import type { Db } from "./db/index.js";
import { databaseForms, databaseViews, pages, publicForms, users } from "./db/schema.js";
import { readContent, type Collab, type ProseMirrorNode } from "./collab.js";
import { canReadAs, evaluateExpression, findView, listProperties, getRowPage, toRow } from "./databases.js";
import { isSynced, readsOutside } from "./ai-outside.js";
import { giveAll, giveDatabase, giveRows, giveText, giveWords, noteWords, nothingGiven, placesOf, type GivenWords, type Places } from "./ai-words.js";
import { getPageMeta } from "./pages.js";
import { getPageRole, requirePageRole } from "./permissions.js";
import { HttpError, notFound } from "./http.js";
import { withLocale } from "./i18n.js";
import { badCalculation, calculate, findProperty, matchingRows } from "./query-rows.js";
import { BEYOND_READERS, cellsBehind, columnsOfFormula, databasesBehind, reachOf, type Reach } from "./reach.js";
import { knownUserIds, type UserRow } from "./users.js";
import { ACT_AS_HEADER, INTERNAL_HEADER, INTERNAL_SECRET } from "./internal.js";
import { originHeader } from "./origin.js";
import { AddressNotAllowedError, outboundRequest, PrivateAddressError, type OutboundResponse } from "./net.js";
import { webhookAddress } from "./webhook-address.js";
import { pickedIn, type Picked } from "./button-choices.js";
import { getInstanceSettings } from "./settings.js";
import { currentNames } from "./property-conversion.js";
import { addNotification, countTold, toldLately } from "./notifications.js";
import { addRoutineNotice } from "./routine-notices.js";
import { guestForbidden, isGuest } from "./guests.js";
import { noteWritten } from "./ai-rate.js";
import { routineDayBegan, waitsBeside } from "./ai-finds.js";
import { addAiRows } from "./ai-rows.js";
import { aiMarkdown, aiUrlCell, aiVariables, conditionsOf, fixedValues, foundColumns, holdsAi, kindsOf, noticeVariables, type AiOutcome } from "./ai-step.js";
import { sanitizeText } from "./ai-sanitize.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WEBHOOK_TIMEOUT_MS = 10_000;
/** How long a routine waits before it calls a webhook once more that surely did nothing with the first call. Tests shorten it. */
export const webhookAgain = { afterMs: 2_000 };
/** Answers of a server that was too busy to do anything. */
const TOO_BUSY = [429, 503];

/** Whether a request failed before any connection was made: no address was found for the name, or nobody answered there. */
const neverConnected = (err: unknown): boolean =>
  err instanceof AggregateError ? err.errors.every(neverConnected) : ["connect", "getaddrinfo"].includes((err as NodeJS.ErrnoException).syscall ?? "");

/** A button block's settings, found in its page's content by id. */
export function findButtonBlock(collab: Collab, db: Db, pageId: string, blockId: string): ButtonConfig | null {
  let found: unknown = null;
  const walk = (n: ProseMirrorNode) => {
    if (found) return;
    if (n.type === "buttonBlock" && n.attrs?.id === blockId) found = n.attrs.config ?? {};
    n.content?.forEach(walk);
  };
  walk(readContent(collab, db, pageId));
  if (!found) return null;
  const parsed = buttonConfigSchema.safeParse(found);
  return parsed.success ? parsed.data : null;
}

/**
 * The button of a public form as whoever published it approved it, read with today's schema: a setting added since, with a
 * default, is no change. Null when nothing is approved, or it can't be read any more.
 */
export function approvedButton({ approved }: Pick<typeof publicForms.$inferSelect, "approved">): ButtonConfig | null {
  const parsed = approved ? buttonConfigSchema.safeParse(approved) : null;
  return parsed?.success ? parsed.data : null;
}

/** An answer to a button's form, by itself or as the title of the row that a step before added. */
const HOLDS_ANSWER = /\{\{\s*(?:form\.|created\.title\s*\}\})/i;

/**
 * The columns that people without an account may fill in: the database's public form asks for them, or a button's public form
 * writes an answer in them. Rows don't say whether a form made them, so an automation that must not trust such a value asks this
 * of the column.
 */
export function publicFormColumns(app: FastifyInstance, databaseId: string): Set<string> {
  const { db } = app;
  const form = db.select({ config: databaseForms.config }).from(databaseForms).where(eq(databaseForms.databaseId, databaseId)).get();
  const filled = new Set(form?.config.questions?.map((q) => q.propertyId));
  for (const link of db.select().from(publicForms).all()) {
    // What it runs. One that is closed until somebody approves it ran what its page holds.
    const button = approvedButton(link) ?? findButtonBlock(app.collab, db, link.pageId, link.blockId);
    for (const step of button?.steps ?? []) {
      if (step.type !== "add_row" || step.databaseId !== databaseId) continue;
      for (const [propertyId, text] of Object.entries(step.values)) if (HOLDS_ANSWER.test(text)) filled.add(propertyId);
    }
  }
  return filled;
}

/** Whether people without an account may fill in this column. */
export const publicFormFills = (app: FastifyInstance, databaseId: string, propertyId: string): boolean => publicFormColumns(app, databaseId).has(propertyId);

/**
 * What steps did, noted as they do it, so that a run that stops at a failed step still knows what came before. It names
 * places and people, and stays in memory: what is kept of it are its counts (countsOf).
 */
export interface StepsDone {
  /** How many rows were added, by database. */
  rows: Map<string, number>;
  /** How many of them for each kind an AI step looked for, by the choice's id: of one database, as there is one such step. */
  kinds: Map<string, number>;
  /** The rows there already that an AI step rated anew. */
  rated: Set<string>;
  /** The pages created. `named`: whether its title may be told, which one that a model wrote may not. */
  pages: { id: string; named: boolean }[];
  /** The pages added to. */
  appended: Set<string>;
  /** The rows changed. */
  updated: Set<string>;
  /** The people told; and those a step left out: they can't read what it is about, or were told too much in an hour. */
  told: Set<string>;
  untold: Set<string>;
  /** The page written to last: the database an AI step added rows to, the row or the page made, or the page added to. */
  place: string | null;
}

export const nothingDone = (): StepsDone => ({
  rows: new Map(),
  kinds: new Map(),
  rated: new Set(),
  pages: [],
  appended: new Set(),
  updated: new Set(),
  told: new Set(),
  untold: new Set(),
  place: null,
});

/** Whether the steps wrote anything: a rating alone is nothing new to be told of. */
const wrote = (done: StepsDone) => done.rows.size + done.pages.length + done.appended.size + done.updated.size > 0;

/** What a run's line keeps of what its steps did: counts, without those that are zero, and nothing of what they count. */
export function countsOf(done: StepsDone): AutomationRunOutcome {
  const counts = {
    rows: [...done.rows.values()].reduce((sum, n) => sum + n, 0),
    pages: done.pages.length,
    appended: done.appended.size,
    updated: done.updated.size,
    rated: done.rated.size,
    told: done.told.size,
    untold: done.untold.size,
  };
  return {
    ...Object.fromEntries(Object.entries(counts).filter(([, n]) => n > 0)),
    // Those without any too: that nothing was found for one is worth knowing.
    ...(done.kinds.size ? { kinds: Object.fromEntries(done.kinds) } : {}),
  };
}

/** Where a button was clicked: its page (or row), and the row when there is one. */
export interface ButtonContext {
  config: ButtonConfig;
  /** Null for the steps of a personal routine, which has no page: `routine` says which one it is. */
  pageId: string | null;
  /**
   * Where the steps belong: the database of an automation or of a button's column, the page a button is in. Who can open it
   * decides what {{= }} and {{calc…}} may take from (reach.ts). Absent: `pageId`.
   */
  place?: string | null;
  /** The steps as they were saved, when those of `config` are a trial's: they say who learns of what the steps work out. */
  saved?: readonly ButtonStep[];
  /**
   * The row, if any. `removed`: a row gone to the trash, as it was just before (automations.ts, rowRemoved). Its values
   * are read from there, since the row itself no longer is; {{= }} formulas can't read it, and steps can't change it.
   */
  row: { databaseId: string; id: string; removed?: DatabaseRow } | null;
  /**
   * Names the notices its notify steps send, "<source>:<id>" (`button:<block or column id>`, `automation:<id>`): a
   * person has one entry per page and source, which a newer notice replaces. Absent: `button:<page id>`.
   */
  source?: string;
  /**
   * The person whose own action set the steps off, if any: the click, or their change to a row that set off an
   * automation. A notify step never tells them about it, except an automation's owner what its AI step wrote. Null when no
   * person did it themselves: a form's answer, an API token, an integration or a schedule.
   */
  actor?: string | null;
  /** Whether an answer to a public form set the steps off, by the row it made. */
  fromForm?: boolean;
  /** More variables for the steps, e.g. an automation's {{weather.summary}}; the others win over them. */
  vars?: Record<string, string>;
  /** What the automation's AI step worked out, for that step and those after it. Its run ended before the steps start. */
  ai?: AiOutcome;
  /**
   * The automation these are the steps of, and its run's line in the log: they name the notices of a notify step that has
   * no page to tell about (routine-notices.ts).
   */
  routine?: { automationId: string; runId: string };
  /** Where the steps note what they did, for whoever runs them. */
  done?: StepsDone;
}

/** The variable with the title of what a step made last. */
const CREATED_TITLE = "created.title";

/** Who chose a value that is neither the author's of the steps nor their team's: somebody without an account, or a model. */
type Outsider = "stranger" | "model";
/** The one that counts when several had a part in a value: more is kept from a stranger. */
const outsiderOf = (all: readonly (Outsider | null | undefined)[]): Outsider | null =>
  all.includes("stranger") ? "stranger" : all.includes("model") ? "model" : null;

/** The names of the variables in a text, as fillTemplate reads them. */
const variablesIn = (text: string) => [...text.matchAll(/\{\{([^{}]+)\}\}/g)].map((m) => m[1]!.trim());
/** Whether a text holds this variable. */
const holdsVariable = (text: string, name: string) => variablesIn(text).some((one) => one.toLowerCase() === name);

/** A notice key from an id: on one line and not too long (see notifications.ts). */
const noticeKey = (source: string, id: string) => `${source}:${id.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, "").slice(0, 200) || "-"}`;

/** Finds the button clicked and checks the user may see it. */
export function resolveButton(app: FastifyInstance, user: UserRow, source: RunButtonInput["source"]): ButtonContext {
  const { db } = app;
  if (source.kind === "block") {
    const { page } = requirePageRole(db, user.id, source.pageId, "viewer");
    const config = findButtonBlock(app.collab, db, page.id, source.blockId);
    if (!config) throw notFound();
    return {
      config,
      pageId: page.id,
      place: page.id,
      row: page.kind === "row" && page.parentId ? { databaseId: page.parentId, id: page.id } : null,
      source: noticeKey("button", source.blockId),
      actor: user.id,
    };
  }
  const { page } = requirePageRole(db, user.id, source.rowId, "viewer");
  if (page.kind !== "row" || page.parentId !== source.databaseId) throw notFound();
  const prop = listProperties(db, source.databaseId).find((p) => p.id === source.propertyId);
  if (prop?.type !== "button") throw notFound();
  return {
    config: buttonConfigSchema.parse(prop.config.button ?? {}),
    pageId: page.id,
    place: source.databaseId,
    row: { databaseId: source.databaseId, id: page.id },
    source: noticeKey("button", source.propertyId),
    actor: user.id,
  };
}

/**
 * Whether a public form asks this: people are chosen from a directory that nobody without an account may see, and files are sent to the
 * row by whoever may edit it.
 */
export const askedInPublic = (field: FormField) => field.type !== "person" && field.type !== "file";

/** The names of the files that answer a question. The files themselves follow once there is a row for them, and get their names there. */
function fileNames(field: FormField, value: unknown): string[] {
  const names = value === null || value === undefined || value === "" ? [] : value;
  if (!Array.isArray(names) || !names.every((name) => typeof name === "string")) throw new HttpError(400, "form_invalid", t("button.fieldInvalid", { name: field.label }));
  if (field.required && !names.length) throw new HttpError(400, "form_required", t("button.fieldRequired", { name: field.label }));
  return names.map((name) => cutFileName(plainFileName(name)));
}

/** A form answer as text, checked against its field; those of questions with choices or for files are worked out in runButton. */
function answerText(field: FormField, value: unknown): string {
  if (value === null || value === undefined || value === "" || (Array.isArray(value) && !value.length)) {
    if (field.required) throw new HttpError(400, "form_required", t("button.fieldRequired", { name: field.label }));
    return field.type === "checkbox" ? "false" : "";
  }
  switch (field.type) {
    case "checkbox":
      return value === true ? "true" : "false";
    case "number": {
      const n = Number(String(value).replace(",", "."));
      if (!Number.isFinite(n)) throw new HttpError(400, "form_invalid", t("button.fieldInvalid", { name: field.label }));
      return String(n);
    }
    case "date":
      if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(String(value))) throw new HttpError(400, "form_invalid", t("button.fieldInvalid", { name: field.label }));
      return String(value);
    case "person":
      return (Array.isArray(value) ? value : [value]).map(String).join(", ");
    default:
      return String(value).slice(0, 100_000);
  }
}

/** A cell's value as text, for {{row.<column>}}: option and people names, dates as written. */
export function cellText(prop: DatabaseProperty, value: unknown, names: Map<string, string>): string {
  if (value === null || value === undefined) return "";
  const option = (id: string) => prop.config.options?.find((o) => o.id === id)?.name ?? "";
  switch (prop.type) {
    case "select":
    case "status":
      return option(String(value));
    case "multi_select":
      return (value as string[]).map(option).filter(Boolean).join(", ");
    case "person":
    case "created_by":
    case "last_edited_by":
      return (value as string[]).map((id) => names.get(id) ?? id).join(", ");
    case "unique_id":
      return uniqueIdText(prop, value as CellValue);
    case "date": {
      const d = value as { start: string; end?: string | null };
      return d.start;
    }
    case "checkbox":
      return value ? "true" : "false";
    case "file":
      return (value as { name: string }[]).map((f) => f.name).join(", ");
    case "relation":
      return (value as string[]).join(", ");
    default:
      return typeof value === "object" ? "" : String(value);
  }
}

/** The names of these people, by id; those whose account is gone are left out. */
export function peopleNames(db: Db, ids: readonly string[]): Map<string, string> {
  if (!ids.length) return new Map();
  const found = db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(inArray(users.id, [...ids]))
    .all();
  return new Map(found.map((u) => [u.id, u.name]));
}

type Call = <T>(method: "GET" | "POST" | "PATCH", url: string, body?: unknown) => Promise<T>;

/** Who the steps run as: the person clicking, or (public forms) the author of the form's link. */
export interface Runner {
  user: UserRow;
  /** Headers that authenticate the API calls the steps make. */
  headers: Record<string, string>;
  /** Answers from someone without an account: only adding rows and webhooks run. */
  anonymous: boolean;
}

/** The person making this request. */
export function requestRunner(req: FastifyRequest): Runner {
  const headers: Record<string, string> = {};
  for (const h of ["cookie", "authorization", "accept-language"] as const) if (req.headers[h]) headers[h] = String(req.headers[h]);
  return { user: req.user!, headers, anonymous: false };
}

/**
 * A user the server acts as, with a secret only this process knows (see app.ts). What it changes counts as coming from
 * `origin` (origin.ts): a form's answer unless told otherwise, as public forms are what act this way.
 */
export function actingAs(user: UserRow, locale: string | undefined, origin: ChangeOrigin = "form"): Runner {
  return {
    user,
    headers: { [ACT_AS_HEADER]: user.id, [INTERNAL_HEADER]: INTERNAL_SECRET, ...originHeader(origin), ...(locale ? { "accept-language": locale } : {}) },
    anonymous: true,
  };
}

/** Steps a public form runs: the others need someone signed in. */
export const PUBLIC_STEPS: readonly ButtonStep["type"][] = ["add_row", "webhook"];

/**
 * Steps that notify people are set up by members, in the app: never by a guest, nor with an API token (a script or an
 * agent doesn't decide on its own whom the server notifies). Checked for automations and button columns; a button in
 * a page's content is not checked when saved, so a guest's click on one tells nobody (see runButton). `kept`: whether a
 * button column has these very steps already. Then a token changes only its label, color or form.
 */
export function checkNotifySteps(req: FastifyRequest, user: UserRow, steps: readonly ButtonStep[] | undefined, kept = false) {
  if (!notifiesPeople(steps)) return;
  if (isGuest(user)) throw guestForbidden();
  if (req.tokenScope && !kept) throw new HttpError(403, "notify_token", t("button.notifyToken"));
}

/** The people a notify step tells from a column: it must be a person column of the database. */
export function checkNotifyColumns(properties: readonly DatabaseProperty[], steps: readonly ButtonStep[]) {
  for (const step of steps) {
    if (step.type !== "notify") continue;
    for (const target of step.to) {
      if (target.kind !== "people") continue;
      const prop = properties.find((p) => p.id === target.propertyId);
      if (!prop || !PEOPLE_TYPES.includes(prop.type)) throw new HttpError(400, "bad_step", t("button.notifyNoColumn"));
    }
  }
}

/** Calls the API as the runner, with the same checks as their own requests. */
export function caller(app: FastifyInstance, auth: Record<string, string>): Call {
  return async (method, url, body) => {
    const res = await app.inject({
      method,
      url: `/api${url}`,
      headers: { ...auth, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
    });
    const json = res.body ? JSON.parse(res.body) : {};
    if (res.statusCode >= 400) throw new HttpError(res.statusCode, json.error ?? "step_failed", json.message ?? `HTTP ${res.statusCode}`);
    return json;
  };
}

/**
 * An address of the API with ids in it, each as one part of the path whatever it holds. A step's ids are any text that whoever
 * edits the page or the column wrote, and the call is made as the person who runs the steps: "../pages/<id>/content?" in place
 * of an id would reach another route in their name. Dots alone still would when encoded, and are no id.
 */
function address(parts: TemplateStringsArray, ...ids: string[]): string {
  if (ids.some((id) => id === "." || id === "..")) throw notFound();
  return String.raw({ raw: parts }, ...ids.map(encodeURIComponent));
}

/** The columns that decide which rows a view gives to a calculation: those of its conditions. */
export const conditionColumns = (config: ViewConfig): string[] => {
  const naming = allViewFilters(config).filter((f) => isRelationIdentityOperator(f.operator));
  return [...conditionsOf(config), ...naming].map((f) => f.propertyId);
};

/**
 * The steps with the row's columns named as they are called now, before anything looks at them: who chose a value (chosenBy) and
 * who may learn of it go by a column's name, and one that is called by a name of before must not pass for the author's own text.
 */
function withCurrentNames(db: Db, ctx: ButtonContext, databaseId: string): ButtonContext {
  const { steps, saved } = currentNames(db, databaseId, { steps: ctx.config.steps, saved: ctx.saved });
  return { ...ctx, config: { ...ctx.config, steps }, saved };
}

/** Runs a button's steps in order, as the user; stops at the first step that fails, saying which. */
export async function runButton(app: FastifyInstance, runner: Runner, asked: ButtonContext, input: RunButtonInput): Promise<RunButtonResult> {
  const { user, anonymous } = runner;
  const { db } = app;
  const ctx = asked.row ? withCurrentNames(db, asked, asked.row.databaseId) : asked;
  const { config } = ctx;
  const call = caller(app, runner.headers);
  const base = app.config.appUrl;
  const now = new Date(`${input.now}:00`);

  // Variables offered to the steps.
  const vars: Record<string, string> = {
    ...ctx.vars,
    today: input.now.slice(0, 10),
    now: input.now,
    user: anonymous ? "" : user.name,
    "user.email": anonymous ? "" : user.email,
    me: anonymous ? "" : user.id,
  };
  const page = ctx.pageId === null ? undefined : getPageMeta(db, ctx.pageId);
  if (page) Object.assign(vars, { "page.id": page.id, "page.title": page.title, "page.url": `${base}/page/${page.id}` });
  const form: Record<string, string> = {};
  /** The answers of questions with choices, by their variables. */
  const picked = new Map<string, Picked>();
  /** The same answers for a program, which can't tell a comma in the name of a choice or a file from one between two of them. */
  const lists: Record<string, string[]> = {};
  /** The questions that got files, by their variables, and all of them: of two with one name, the variable holds the last. */
  const withFiles = new Map<string, FormField>();
  const allWithFiles: FormField[] = [];
  let fileCount = 0;
  for (const field of config.form?.fields ?? []) {
    const { label } = field;
    const answer = input.form[field.id];
    const variable = `form.${label}`;
    picked.delete(variable);
    withFiles.delete(variable);
    delete lists[label];
    if (field.type === "select") {
      const one = pickedIn(db, user.id, field, answer);
      if (anonymous && one.rows) throw new HttpError(400, "public_rows", t("button.publicNoRows"));
      const names = one.choices.map(({ name }) => name || t("common.untitled"));
      form[label] = names.join(", ");
      picked.set(variable, one);
      if (field.multiple) lists[label] = names;
    } else if (field.type === "file") {
      const names = anonymous ? [] : fileNames(field, answer);
      form[label] = names.join(", ");
      lists[label] = names;
      fileCount += names.length;
      if (names.length) {
        withFiles.set(variable, field);
        allWithFiles.push(field);
      }
    }
    // Nobody without an account is asked about people (askedInPublic): such a question counts as not answered.
    else form[label] = anonymous && !askedInPublic(field) ? "" : answerText(field, answer);
    vars[variable] = form[label]!;
  }
  if (fileCount > FORM_FILES_MAX) throw new HttpError(400, "form_invalid", t("button.fileMax", { max: FORM_FILES_MAX }));
  /** What `answers` has for a variable, whose name is read as fillTemplate reads it. */
  const answerAs = <A>(answers: ReadonlyMap<string, A>, name: string) => answers.get(Object.keys(vars).find((key) => key.toLowerCase() === name.toLowerCase()) ?? "");
  /** The answer with choices that a variable holds. */
  const pickedAs = (name: string) => answerAs(picked, name);
  /** The answer with choices that a text is, with nothing beside it. */
  const pickedAlone = (text: string) => pickedAs(variableAlone(text) ?? "");
  /** The question whose files a text is, with nothing beside it. */
  const filesAlone = (text: string) => answerAs(withFiles, variableAlone(text) ?? "");
  // Asked before any step runs: there would be a row by then, and the files would be nowhere.
  for (const field of allWithFiles) {
    const taken = config.steps.some(
      (step) => step.type === "add_row" && listProperties(db, step.databaseId).some((p) => p.type === "file" && filesAlone(step.values[p.id] ?? "") === field),
    );
    if (!taken) throw new HttpError(400, "form_file_nowhere", t("button.fileNowhere", { name: field.label }));
  }
  // The variables that hold the title of a page or a row: a notice says "Untitled" for one that is empty.
  const titleVars = new Set(["page.title", "row.title", CREATED_TITLE]);
  let rowValues: Record<string, string> = {};
  /** The same for a person column, with ids for the names of people: who stands in the row is passed on without a look into any directory. */
  let rowPeople: Record<string, string> = {};
  /** The row as it is now, or as it was before it was removed. */
  const readRow = (properties: DatabaseProperty[]): DatabaseRow | null => {
    if (!ctx.row) return null;
    if (ctx.row.removed) return ctx.row.removed;
    const rowPage = getRowPage(db, ctx.row.databaseId, ctx.row.id);
    return rowPage ? toRow(rowPage, properties) : null;
  };
  // The row's values, read again after a step changed it.
  const loadRow = () => {
    if (!ctx.row) return;
    const properties = listProperties(db, ctx.row.databaseId);
    const row = readRow(properties);
    if (row) {
      const names = peopleNames(
        db,
        properties.filter((p) => PEOPLE_TYPES.includes(p.type)).flatMap((p) => (row.values[p.id] as string[] | null) ?? []),
      );
      rowValues = Object.fromEntries(properties.map((p) => [p.name, cellText(p, row.values[p.id], names)]));
      Object.assign(vars, { "row.id": row.id, "row.title": row.title, "row.url": `${base}/page/${row.id}` });
      for (const [name, value] of Object.entries(rowValues)) vars[`row.${name}`] = value;
      // {{row.<column id>}} too, which a column's new name doesn't break; a column named like another's id keeps its name.
      const named = new Set(["row.id", "row.title", "row.url", ...properties.map((p) => `row.${p.name}`)].map((k) => k.toLowerCase()));
      for (const p of properties) if (!named.has(`row.${p.id}`.toLowerCase())) vars[`row.${p.id}`] = cellText(p, row.values[p.id], names);
      const byKey = (key: "id" | "name") => properties.map((p) => [`row.${p[key]}`, cellText(p, row.values[p.id], new Map())] as const);
      rowPeople = Object.fromEntries([...byKey("id"), ...byKey("name")]);
      const title = properties.find((p) => p.type === "title");
      if (title) [title.name, title.id].forEach((key) => titleVars.add(`row.${key}`));
    }
  };
  loadRow();

  const result: RunButtonResult = { open: null, created: [] };
  const done = ctx.done ?? nothingDone();
  const note = (text: string) => (result.notes ??= []).push(text);
  const place = ctx.place ?? ctx.pageId;
  /** Nobody but the runner learns what {{= }} and {{calc…}} give: then they take from all that the runner can read. */
  const stays = staysWithRunner(ctx.saved ?? config.steps);
  /**
   * What they may take from, as others read what the steps write. Null where nobody else learns anything: of a button that tells
   * only whoever presses it, and without a place, which has no row and no views.
   */
  const reach: Reach | null = place === null || (stays && !ctx.routine) ? null : reachOf(db, user, { place, page: ctx.pageId ?? place, mayTell: !!ctx.routine });
  /**
   * What a notice leads to. A button's: its page or row. A routine's: the row it is about (its database, once the row is
   * removed), else what its steps wrote to, else its database; a personal routine that wrote nothing has no page to tell about.
   */
  const noticeAbout = () => (ctx.routine && !ctx.row ? (done.place ?? ctx.pageId) : ctx.pageId);
  /**
   * The pages besides the place whose readers learn what a step works out: the row the steps run on, which may be shared or
   * published by itself, and what it writes to. What an address is called with, or a notice says to the runner alone, is
   * written nowhere that others read.
   */
  const readWhere = (step: ButtonStep, index: number): string[] => {
    const row = ctx.row && !ctx.row.removed ? ctx.row.id : null;
    const where = (target: string | null) => [row, target].filter((id): id is string => id !== null);
    switch (step.type) {
      case "update_row":
        return where(null);
      case "add_row":
        return where(step.databaseId);
      case "ai":
        return step.output.kind === "rows" ? where(step.output.databaseId) : [];
      case "create_page":
        return where(step.parentId ?? ctx.pageId);
      case "append_page":
        return where(step.pageId ?? ctx.pageId);
      case "notify":
        // Of a trial, which tells only its owner, whom the step as it was saved tells.
        return staysWithRunner([ctx.saved?.[index] ?? step]) ? [] : where(noticeAbout());
      default:
        return [];
    }
  };
  /** Those of the step being run. */
  let others: string[] = [];
  /**
   * Works out a value with the rights that `ask` gives, or with all those of the runner (null).
   *
   * How a routine's run went is shown to everyone who can open its database, also when its steps tell only its owner, and
   * whoever may edit a column or a view that a step names chooses when that fails. So a value that not all of them may open never
   * fails the run: what went wrong with it stands in the owner's notice, in its place.
   */
  const workOut = <R>(ask: (reach: Reach) => R, work: (rights: R | null) => string): string => {
    if (!reach) return work(null);
    let rights: R | null = null;
    try {
      rights = ask(reach);
    } catch (err) {
      if (!stays || !(err instanceof HttpError)) throw err;
      if (err.code === BEYOND_READERS) {
        try {
          return work(null);
        } catch (failure) {
          return failure instanceof Error ? failure.message : String(failure);
        }
      }
      // What the runner can't open themselves: worked out without it.
    }
    return work(rights);
  };
  /**
   * {{= formula}}: computed as a formula column of the current row would be, e.g. {{= dateAdd(prop("Due"), 1, "weeks")}}.
   * Someone without an account gets none: a formula reads the row's columns.
   */
  const compute = (expression: string): string => {
    if (anonymous) return "";
    const row = ctx.row ?? null;
    return workOut(
      (within) => (row ? within.ofFormula(row.databaseId, expression, others) : null),
      (canRead) => {
        try {
          return formulaText(evaluateExpression(db, expression, row, canRead ?? canReadAs(db, user.id)));
        } catch (err) {
          if (err instanceof FormulaError) throw new HttpError(400, "bad_formula", t("button.formulaFailed", { expression: expression.trim(), message: err.message }));
          throw err;
        }
      },
    );
  };
  /** The formulas computed so far, by the variable that holds what each gave. */
  const computed = new Map<string, string>();
  /**
   * A text with its formulas computed: each has become a variable of its own ("=1", a name nothing else can have), for
   * fillTemplate to put its result in as it is. Written into the text, a cell that says "{{ai.text}}" would be filled in like
   * a variable of the author's, by whoever may write in the row.
   */
  const formulas = (text: string) =>
    text.replace(FORMULA_TEMPLATE, (_, expression: string) => {
      const name = `=${computed.size + 1}`;
      computed.set(name, expression);
      vars[name] = compute(expression);
      return `{{${name}}}`;
    });
  const fill = (text: string) => fillTemplate(formulas(text), vars);
  /**
   * A notice's text, in the reader's language: a page or a row without a title is "Untitled" there. It is plain text.
   * `said`: the variables that say something else to this reader.
   */
  const fillNotice = (text: string) => {
    const filled = formulas(text);
    const known = ctx.ai && holdsAi(text) ? noticeVariables(vars) : vars;
    const empty = [...titleVars].filter((name) => vars[name]?.trim() === "");
    return (locale: Locale, said: Record<string, string>) =>
      fillTemplate(filled, { ...known, ...Object.fromEntries(empty.map((name) => [name, tIn(locale, "common.untitled")])), ...said });
  };
  /**
   * {{result}}: what the steps wrote so far, in the runner's language ("3 new rows in Ideas"), or nothing when they wrote
   * nothing. It names the places this reader can read, and only counts the others, as it does a page whose title a model
   * wrote.
   */
  const resultFor = (readerId: string): string => {
    const locale = isLocale(user.locale) ? user.locale : DEFAULT_LOCALE;
    const nameOf = (id: string): string | null => {
      const place = getPageRole(db, readerId, id) ? getPageMeta(db, id) : null;
      return place ? place.title || tIn(locale, "common.untitled") : null;
    };
    const parts = [...done.rows].map(([databaseId, count]) => {
      const place = nameOf(databaseId);
      if (place === null) return tIn(locale, "routine.line.rowsAdded", { count });
      const line = tIn(locale, "routine.result.rows", { count, place });
      const list = databaseId === lookedIn ? kindCounts(databaseId, done.kinds, locale) : "";
      return list ? tIn(locale, "routine.line.ofWhich", { line, list }) : line;
    });
    const [made] = done.pages;
    if (made) {
      const place = done.pages.length === 1 && made.named ? nameOf(made.id) : null;
      parts.push(place === null ? tIn(locale, "routine.line.pagesAdded", { count: done.pages.length }) : tIn(locale, "routine.result.page", { place }));
    }
    const [added] = done.appended;
    if (added) {
      const place = done.appended.size === 1 ? nameOf(added) : null;
      parts.push(place === null ? tIn(locale, "routine.line.appended", { count: done.appended.size }) : tIn(locale, "routine.result.appended", { place }));
    }
    if (done.updated.size) parts.push(tIn(locale, "routine.line.updated", { count: done.updated.size }));
    if (done.rated.size) parts.push(tIn(locale, "routine.result.rated", { count: done.rated.size }));
    const text = listText(parts, locale);
    return text.charAt(0).toLocaleUpperCase(intlLocale(locale)) + text.slice(1);
  };
  /** The database in which an AI step looked for rows by kind. */
  let lookedIn: string | null = null;
  /** "Music 5, Food 4": how many rows of each kind there are now, by the names of the choices. */
  const kindCounts = (databaseId: string, kinds: ReadonlyMap<string, number>, locale: Locale) => {
    const names = new Map(listProperties(db, databaseId).flatMap((p) => (p.config.options ?? []).map((o) => [o.id, o.name] as const)));
    return listText([...kinds].flatMap(([id, n]) => (names.has(id) ? [`${names.get(id)} ${n}`] : [])), locale);
  };
  /** A text written into a page as Markdown. */
  const markdown = (text: string) => (ctx.ai && holdsModelText(text) ? aiMarkdown(formulas(text), vars, ctx.ai.scope, titledByModel ? [CREATED_TITLE] : []) : fill(text));
  // Whether a model wrote the title of what a step made last: {{created.title}} is its text then, as {{ai.text}} is.
  let titledByModel = false;
  /** Whether a step's text holds what a model wrote. */
  const holdsModelText = (text: string | undefined) => namesAiResult(text) || (titledByModel && holdsVariable(text ?? "", CREATED_TITLE));
  /**
   * The titles of what a step made, by the variable that a later step passes them on with, each as the author's texts it was
   * worked out from: their computed values are asked about again for where that later step writes.
   */
  const titleTexts = new Map<string, string[]>();
  const passedOnIn = (texts: readonly string[]) => [...titleTexts].flatMap(([name, titles]) => (texts.some((text) => holdsVariable(text, name)) ? titles : []));
  const strangersColumns = new Map<string, Set<string> | "all">();
  /**
   * Whether people without an account may fill in a column: by a public form, or by a calendar or another plugin that brings rows in.
   * Which columns a plugin writes isn't known, so all of such a database count.
   */
  const strangersFill = (databaseId: string, propertyId: string | undefined) => {
    if (!strangersColumns.has(databaseId)) strangersColumns.set(databaseId, isSynced(db, databaseId) ? "all" : publicFormColumns(app, databaseId));
    const columns = strangersColumns.get(databaseId)!;
    return columns === "all" || (propertyId !== undefined && columns.has(propertyId));
  };
  const titleOf = (databaseId: string) => listProperties(db, databaseId).find((p) => p.type === "title")?.id;
  // Asked for an address to call: who chose a part of the title of what a step made last, and of the cells that the steps have
  // written so far, by column. `inRow`: those of the row they run on. `inMade`: those of the rows they added, which only a
  // formula reads.
  let titledBy: Outsider | null = null;
  const inRow = new Map<string, Outsider>();
  const inMade = new Map<string, Outsider>();
  const callsOut = config.steps.some((step) => step.type === "webhook");
  /**
   * Who chose what a variable holds, when it is neither the author nor their team: somebody without an account, who filled in a
   * public form just now or may have filled in the cell it comes from (strangersFill), the title of a row chosen in a form included, or a
   * model, also when a step has stored its text since.
   */
  const chosenBy = (variable: string): Outsider | null => {
    if (variable.startsWith("=")) {
      if (!ctx.row || anonymous) return null;
      const columns = columnsOfFormula(db, ctx.row.databaseId, computed.get(variable) ?? variable.slice(1));
      return outsiderOf(columns.flatMap((c) => [strangersFill(c.databaseId, c.id) ? "stranger" : null, inRow.get(c.id), inMade.get(c.id)]));
    }
    const name = variable.toLowerCase();
    if (name.startsWith("form.")) {
      // Of a row that somebody signed in chose, the title is that of whoever may write in its database.
      const chosenOf = pickedAs(name)?.rows;
      return anonymous || (chosenOf && strangersFill(chosenOf, titleOf(chosenOf))) ? "stranger" : null;
    }
    if (name.startsWith("ai.")) return ctx.ai ? "model" : null;
    if (name === CREATED_TITLE) return titledBy ?? (titledByModel ? "model" : null);
    // The page of a row has its title, as it was before the steps: what they write in it since isn't in this variable.
    if (name === "page.title") return page?.kind === "row" && page.parentId && strangersFill(page.parentId, titleOf(page.parentId)) ? "stranger" : null;
    if (!ctx.row || !name.startsWith("row.")) return null;
    const { databaseId } = ctx.row;
    const names = (p: DatabaseProperty) => [p.name, p.id, ...(p.type === "title" ? ["title"] : [])].map((one) => `row.${one}`.toLowerCase());
    const named = listProperties(db, databaseId).filter((p) => names(p).includes(name));
    return outsiderOf(named.flatMap((p) => [strangersFill(databaseId, p.id) ? "stranger" : null, inRow.get(p.id)]));
  };
  /** Who chose a part of a step's text. */
  const chosenIn = (text = ""): Outsider | null => (callsOut ? outsiderOf(variablesIn(text).map(chosenBy)) : null);
  /** A title may pass on another one itself. */
  const keepTitleText = (name: string, text = "") => {
    titleTexts.set(name, [text, ...passedOnIn([text])]);
    if (name === CREATED_TITLE) titledBy = chosenIn(text);
  };
  /** Notes who chose the cells of a row that a step adds: of several rows, any may be the one that a formula reads later. */
  const noteMade = (id: string, by: Outsider | null) => {
    const all = outsiderOf([inMade.get(id), by]);
    if (all) inMade.set(id, all);
  };
  /**
   * Whose words (ai-words.ts) the title of what was made last holds, and what the AI step wrote: a later step may pass either on, when the
   * cells they came from lead elsewhere.
   */
  let titleWords = nothingGiven();
  let modelWords = nothingGiven();
  /** What the steps take from by themselves: the row, else the page. Of a row that was deleted for good, its database says as much. */
  const takenFrom = () => (ctx.row && !getPageMeta(db, ctx.row.id) ? ctx.row.databaseId : (ctx.row?.id ?? ctx.pageId));
  /** Adds whose words cells of the row show that come from other rows and from people, by its columns and by formulas on it. */
  const giveCells = (places: Places, given: GivenWords, names: (p: DatabaseProperty) => boolean, expressions: readonly string[] = []) => {
    if (!ctx.row) return;
    const properties = listProperties(db, ctx.row.databaseId);
    const ids = properties.filter(names).map((p) => p.id);
    const values = ids.length || expressions.length ? readRow(properties)?.values : null;
    if (!values) return;
    const { rows, people } = cellsBehind(db, { databaseId: ctx.row.databaseId, values }, { ids, formulas: expressions }, canReadAs(db, user.id));
    if (rows.size) giveRows(db, places, given, sql`p.id IN (SELECT value FROM json_each(${JSON.stringify([...rows])}))`);
    for (const id of people) giveWords(given, places.person(id));
  };
  /**
   * Whose words these texts of a step may hold, asked before it writes, which can change what its cells lead to: those of the row the
   * steps run on, or of a form's answer, when a text takes something of them; those of the rows and people that a formula, a rollup, a
   * relation or a person column takes from; and what came with the title of something made before, or with an AI's answer. What a button
   * writes itself is the text of whoever may edit the page or the table it stands in, and not of who presses it. A routine's steps are
   * its owner's own, and those of a public form, which has no `place`, are what its author published.
   */
  const wordsIn = (own: readonly (string | undefined)[]): GivenWords => {
    const given = nothingGiven();
    const texts = own.filter((text) => text !== undefined);
    const taken = texts
      .flatMap((text) => variablesIn(text).map((name) => name.toLowerCase()))
      .filter((name) => !/^(?:(?:today|now|user|me)\b|weather\.|page\.(?:id|url)$|row\.(?:id|url)$)/.test(name));
    const button = ctx.routine ? null : ctx.place;
    if (!taken.length && !(button && texts.some((text) => text.replace(/\{\{[^{}]+\}\}/g, "").trim()))) return given;
    const places = placesOf(db, user.id);
    if (button) giveWords(given, places.names(button));
    if (!taken.length) return given;
    if (anonymous && Object.keys(form).length) given.outside = true;
    const from = takenFrom();
    if (from) giveWords(given, places.page(from));
    // As they are written, in upper and lower case.
    const expressions = texts.flatMap((text) => [...text.matchAll(FORMULA_TEMPLATE)].map((m) => m[1]!));
    giveCells(places, given, (p) => [p.name, p.id].some((name) => taken.includes(`row.${name}`.toLowerCase())), expressions);
    // The names of what somebody chose in the form are those of a column's options, or of rows.
    for (const { choices, rows, from: column } of taken.flatMap((name) => (name.startsWith("form.") ? (pickedAs(name) ?? []) : []))) {
      if (column) giveWords(given, places.names(column.databaseId));
      if (rows) giveRows(db, places, given, sql`p.id IN (SELECT value FROM json_each(${JSON.stringify(choices.map(({ id }) => id))}))`);
    }
    if (taken.includes(CREATED_TITLE)) giveAll(given, titleWords);
    if (texts.some(holdsModelText)) giveAll(given, modelWords);
    return given;
  };
  /**
   * Whose words an AI step's answer may hold: of the web, and of the pages and databases it read, with the titles and names they show. What
   * it was given of its row, of a view and by way of a relation isn't among the sources of its result.
   */
  const wordsRead = ({ sources }: Extract<ButtonStep, { type: "ai" }>, read: AiOutcome["result"]): GivenWords => {
    const given = nothingGiven();
    const places = placesOf(db, user.id);
    if (readsOutside(db, read)) given.outside = true;
    const row = sources.row ? takenFrom() : null;
    if (row) giveCells(places, given, () => true);
    const view = sources.viewId && db.select({ id: databaseViews.databaseId }).from(databaseViews).where(eq(databaseViews.id, sources.viewId)).get();
    const databases = new Set([...(view ? [view.id] : []), ...(sources.databases ?? []).map(({ id }) => id)]);
    for (const id of [...read.sources.flatMap((s) => (s.type === "page" && s.id ? [s.id] : [])), ...(row ? [row] : [])]) {
      if (getPageMeta(db, id)?.kind === "database") databases.add(id);
      else giveText(places, given, id, readContent(app.collab, db, id));
    }
    if (sources.workspace) {
      const readable = canReadAs(db, user.id);
      for (const id of [...databases])
        for (const behind of databasesBehind(db, id, { ids: listProperties(db, id).map((p) => p.id) }, readable)) if (readable(behind)) databases.add(behind);
    }
    for (const id of databases) giveDatabase(db, places, given, id);
    return given;
  };
  const created = (id: string, title: string, byModel: boolean) => {
    titledByModel = byModel;
    result.created.push({ id, title });
    Object.assign(vars, { "created.id": id, [CREATED_TITLE]: title, "created.url": `${base}/page/${id}` });
  };

  let directory: ReturnType<typeof knownUserIds> | undefined;
  /** Whom the runner knows, worked out when it is first needed; null: everyone. */
  const knownPeople = () => (directory === undefined ? (directory = knownUserIds(db, user)) : directory);
  /**
   * The people whom the formulas of a text take from the row. A formula gives their names, and whoever runs the steps can read
   * these in the row: they are passed on like those of {{row.…}}, without a look into any directory.
   */
  const peopleRead = (text: string): ReadonlySet<string> => {
    const { row } = ctx;
    const expressions = [...text.matchAll(FORMULA_TEMPLATE)].map((m) => m[1]!);
    if (!row || anonymous || !expressions.length) return new Set();
    const read = new Set(expressions.flatMap((one) => columnsOfFormula(db, row.databaseId, one)).map(({ id }) => id));
    const columns = listProperties(db, row.databaseId).filter((p) => PEOPLE_TYPES.includes(p.type) && read.has(p.id));
    const values = readRow(columns)?.values ?? {};
    return new Set(columns.flatMap((p) => (values[p.id] as string[] | null | undefined) ?? []));
  };
  /**
   * The people that a text for a person column names, by id, name or e-mail. A name only finds those in the runner's directory, or
   * whoever presses a button learns from it who has an account. As in the app, members may name anybody by their exact address, and
   * guests may not. `read`: those whose names come from the row (peopleRead), who go before others of the same name. Someone
   * without an account isn't told who wasn't found: the others are taken, from the directory of the form's author.
   */
  const people = (prop: DatabaseProperty, written: readonly string[], read: ReadonlySet<string>): string[] => {
    // "me" is nobody for an answer without an account.
    const all = [...new Set(written.filter(Boolean))];
    if (all.length > PERSON_CELL_MAX && !anonymous) throw new HttpError(400, "invalid_value", t("error.invalidValue", { name: prop.name }));
    const named = all.slice(0, PERSON_CELL_MAX);
    // Whether an id is somebody's is checked as the cell is written, which would tell someone without an account.
    if (!anonymous && named.every((one) => UUID.test(one))) return named;
    const emailOf = (one: string) => one.toLowerCase();
    const found = db
      .select({ id: users.id, name: users.name, email: sql<string>`lower(${users.email})`, disabled: users.disabled })
      .from(users)
      .where(or(inArray(users.id, named), inArray(users.name, named), inArray(sql`lower(${users.email})`, named.map(emailOf))))
      .all();
    const known = knownPeople();
    const mayAsk = !anonymous && !isGuest(user);
    return named.flatMap((one) => {
      if (UUID.test(one)) return !anonymous || found.some((u) => u.id === one) ? [one] : [];
      const inDirectory = found.filter((u) => !known || known.has(u.id));
      const person =
        found.find((u) => u.name === one && read.has(u.id)) ??
        inDirectory.find((u) => u.email === emailOf(one)) ??
        inDirectory.find((u) => u.name === one) ??
        (mayAsk ? found.find((u) => u.email === emailOf(one) && !u.disabled) : undefined);
      if (person) return [person.id];
      if (anonymous) return [];
      throw new HttpError(400, "unknown_person", t("button.unknownPerson", { name: one }));
    });
  };

  /**
   * What a column holds of an answer with choices, given as it is and not as a text, which a comma in the name of a choice would take
   * apart. Undefined: nothing was chosen. Null: the column holds no choices, or other rows, and is filled in by the text.
   */
  const pickedCell = (prop: DatabaseProperty, { choices, rows, from }: Picked): unknown => {
    const single = isSingleOption(prop.type);
    if (!single && prop.type !== "multi_select" && !(prop.type === "relation" && rows)) return null;
    if (!choices.length) return undefined;
    // An option of this very column by its id: another one may be called the same but for upper and lower case.
    const values = choices.map(({ id, name }) => (prop.type === "relation" || from?.propertyId === prop.id ? id : name));
    if (single && values.length > 1) throw new HttpError(400, "invalid_value", t("error.invalidValue", { name: prop.name }));
    return single ? values[0] : values;
  };

  /**
   * Cell values from a step's texts, by column id; people may be named by name or email. `takesFiles` is told the columns for files whose
   * text is the answer to a question for some: there is nothing to write in them yet.
   */
  const cells = (databaseId: string, values: Record<string, string>, takesFiles?: (field: FormField, propertyId: string) => void) => {
    const properties = listProperties(db, databaseId);
    const out: Record<string, unknown> = {};
    for (const [key, text] of Object.entries(values)) {
      const prop = properties.find((p) => p.id === key);
      if (!prop) continue;
      if (ctx.ai && prop.type === "url" && holdsAi(text)) {
        // An address the AI's run didn't gather, on a server the author didn't write, stays out.
        const address = aiUrlCell(formulas(text), vars, ctx.ai.scope);
        if (address) out[key] = address;
        continue;
      }
      const asked = prop.type === "file" ? filesAlone(text) : undefined;
      if (asked) {
        takesFiles?.(asked, key);
        continue;
      }
      let value: unknown;
      const answer = pickedAlone(text);
      const cell = answer && pickedCell(prop, answer);
      if (answer && cell !== null) {
        if (cell !== undefined) out[key] = cell;
        continue;
      }
      try {
        const filled = fillTemplate(formulas(text), prop.type === "person" ? { ...vars, ...rowPeople } : vars);
        value = cellFromText(prop.type, filled, { now, userId: anonymous ? "" : user.id, order: user.locale === "en" ? "mdy" : "dmy" });
        if (value === undefined) continue;
        if (prop.type === "person") value = people(prop, value as string[], peopleRead(text));
      } catch (err) {
        // It says what has to be shared, and nothing of a value.
        if (err instanceof HttpError && err.code === BEYOND_READERS) throw err;
        // These errors say the value, and everyone who can open the database reads them in the automation's log. What an
        // AI wrote may rest on pages that only the automation's author can read.
        if (ctx.ai && text.includes("{{")) throw new HttpError(400, "invalid_value", t("error.invalidValue", { name: prop.name }));
        throw err;
      }
      out[key] = value;
    }
    return out;
  };

  /**
   * One calculation over the rows that a view keeps, as the query route answers it to the runner; when others learn of it, only
   * from what they may open as well. `known`: what it gave for a step before this one, which wrote elsewhere.
   */
  const calculation = (databaseId: string, viewId: string, { column, fn }: { column: string | null; fn: string }, known?: string): string => {
    if (!getPageRole(db, user.id, databaseId)) throw notFound();
    const view = findView(db, databaseId, viewId);
    if (!view) throw notFound();
    const properties = listProperties(db, databaseId);
    const prop = column === null ? null : findProperty(properties, column);
    if (prop === undefined) throw new HttpError(400, "unknown_property", t("error.unknownColumnName", { name: column! }));
    if (!(CALC_FUNCTIONS as readonly string[]).includes(fn)) throw badCalculation();
    const goesBy = conditionColumns(view.config);
    return workOut(
      (within) => within.ofCalculation(databaseId, prop ? [prop.id, ...goesBy] : goesBy, others),
      (may) => {
        if (known !== undefined) return known;
        const { rows, rollupTargets } = matchingRows(db, {
          databaseId,
          properties,
          view,
          // In any order: it changes nothing for a calculation, and may go by columns that nothing else needs.
          conditions: { ...view.config, sorts: [] },
          reader: { id: user.id, canRead: may?.canRead ?? canReadAs(db, user.id) },
          ...(may ? { columns: properties.filter((p) => may.columns.has(p.id)) } : {}),
        });
        return calcText(calculate(rollupTargets, prop, fn as CalcFunction, rows));
      },
    );
  };

  /**
   * {{calc.<view>.<column>.<function>}}: the calculation, over the view's filtered rows, as the runner reads them
   * (the same answer as the table's column calculation); empty when the view has no rows. A view that is gone, or a
   * calculation the column cannot make, fails the step before it writes anything. Not for someone without an account, nor
   * for a personal routine, which has no database whose views it could name: there they are empty.
   *
   * Each is worked out once for all steps, and may be written by one of them only where others wouldn't learn too much.
   */
  const calculations = (texts: readonly string[]) => {
    if (anonymous || ctx.pageId === null) return;
    for (const name of new Set(texts.flatMap(calcVariables))) {
      const parsed = parseCalcVariable(name);
      if (!parsed) throw new HttpError(400, "bad_calculation", t("button.calcBad", { name }));
      const view = db.select({ databaseId: databaseViews.databaseId }).from(databaseViews).where(eq(databaseViews.id, parsed.viewId)).get();
      if (!view) throw new HttpError(404, "not_found", t("button.calcMissing", { name }));
      // In the runner's language, whoever set the steps off: a condition may compare texts that are worked out.
      const locale = isLocale(user.locale) ? user.locale : DEFAULT_LOCALE;
      vars[name] = withLocale(locale, () => calculation(view.databaseId, parsed.viewId, { column: parsed.propertyId, fn: parsed.fn }, vars[name]));
    }
  };

  const gone = new Set<string>();
  /**
   * Says once of each value of the row or of the form that nothing gives any more that its place stayed empty. Not where the steps
   * have no row, or are a routine's, which has no form: there never was such a value.
   */
  const noteGone = (texts: readonly string[]) => {
    if (anonymous) return;
    const given = new Set(Object.keys(vars).map((name) => name.toLowerCase()));
    for (const variable of texts.flatMap(variablesIn)) {
      const key = variable.toLowerCase();
      const [, kind, name] = /^(row|form)\.(.+)$/is.exec(variable) ?? [];
      if (!name || given.has(key) || gone.has(key) || (kind!.toLowerCase() === "row" ? !ctx.row : !!ctx.routine)) continue;
      gone.add(key);
      note(t("value.wasGone", { name: name.slice(0, 100) }));
    }
  };

  /** `byModel`: whether a model wrote the row's title. */
  const addRow = async (databaseId: string, values: Record<string, unknown>, byModel: boolean, content = "") => {
    // Said as for a database that is gone, before anything is called.
    if (getPageMeta(db, databaseId)?.kind !== "database") throw notFound();
    // The day of the click, or in the automation's time zone: the columns' default dates count from it.
    const today = input.now.slice(0, 10);
    const { row, templateLeftOut } = await call<{ row: { id: string; title: string }; templateLeftOut?: boolean }>("POST", address`/databases/${databaseId}/rows`, {
      values,
      ...(content.trim() ? { markdown: content } : {}),
      ...(isCalendarDay(today) ? { today } : {}),
    });
    done.rows.set(databaseId, (done.rows.get(databaseId) ?? 0) + 1);
    // Once in a run, however many rows it adds.
    if (templateLeftOut && !anonymous && !result.notes?.includes(t("button.templateLeftOut"))) note(t("button.templateLeftOut"));
    created(row.id, row.title, byModel);
    return row;
  };

  /** Notes what a routine wrote in the cells for a rating and its reason: as long as they hold just that, it may write there again. */
  const noteRated = (databaseId: string, rowId: string, columns: readonly string[]) => {
    const page = columns.length ? getRowPage(db, databaseId, rowId) : null;
    const values = page ? toRow(page, listProperties(db, databaseId)).values : null;
    if (values) for (const id of columns) noteWritten(db, rowId, id, values[id]);
  };
  /**
   * Writes the new rating of a row that was there already, only its two cells, and only while they hold what they held when it was
   * rated: what a person typed meanwhile stays. False when that isn't so any more, or the row can't be changed.
   */
  const writeRating = async (databaseId: string, rate: AiStepRate, one: AiRated, words: GivenWords): Promise<boolean> => {
    const values = {
      ...(one.rating !== undefined ? { [rate.propertyId]: one.rating } : {}),
      ...(one.reason !== undefined && rate.reasonId ? { [rate.reasonId]: one.reason } : {}),
    };
    if (!Object.keys(values).length) return false;
    const expected = {
      [rate.propertyId]: { type: "number", value: one.was },
      ...(one.reason !== undefined && rate.reasonId ? { [rate.reasonId]: { type: "text", value: one.wasReason ?? null } } : {}),
    };
    try {
      await call("PATCH", address`/databases/${databaseId}/rows/${one.rowId}`, { values, expected });
    } catch (err) {
      // No right to it any more, gone, locked, changed, or a number that has to be unique: the others are rated all the same.
      if (err instanceof HttpError && err.statusCode >= 400 && err.statusCode < 500) return false;
      throw err;
    }
    noteRated(databaseId, one.rowId, Object.keys(values));
    if (one.reason !== undefined) noteWords(db, user.id, one.rowId, words);
    done.rated.add(one.rowId);
    if (one.rowId === ctx.row?.id) {
      for (const id of Object.keys(values)) inRow.set(id, "model");
      loadRow();
    }
    return true;
  };

  const run = async (step: ButtonStep, index: number) => {
    others = readWhere(step, index);
    const texts = textsOf(step);
    const titles = passedOnIn(texts);
    noteGone(texts);
    calculations([...texts, ...titles]);
    if (ctx.row && !anonymous)
      for (const title of titles) for (const [, expression] of title.matchAll(FORMULA_TEMPLATE)) reach?.ofFormula(ctx.row.databaseId, expression!, others);
    switch (step.type) {
      case "ai": {
        const { ai } = ctx;
        // Only the automation engine has one work, before the steps; its result is of the kind the step asks for.
        if (!ai || ai.result.output.kind !== step.output.kind) throw new HttpError(400, "bad_step", t("ai.runError.delivery_failed"));
        for (const notice of ai.result.notices) note(t(aiNoticeKey(notice)));
        modelWords = wordsRead(step, ai.result);
        if (step.output.kind === "rows" && ai.result.output.kind === "rows") {
          const { databaseId, each, rate } = step.output;
          const { doubles = [], unread = [], rated = [], comparedAt } = ai.result.output;
          const fixed = fixedValues(step.output);
          const words = wordsIn(["{{ai.text}}", ...Object.values(fixed)]);
          if (each) {
            lookedIn = databaseId;
            for (const { id } of kindsOf(listProperties(db, databaseId), each)) done.kinds.set(id, 0);
          }
          const rateIds = rate ? [rate.propertyId, rate.reasonId].filter((id) => id !== undefined) : [];
          const { added, doubles: since } = await addAiRows(db, {
            output: step.output,
            rows: ai.result.output.rows,
            // The author's own values, before the AI's variables exist: they can't be put in them.
            values: cells(databaseId, fixed),
            scope: ai.scope,
            today: input.now.slice(0, 10),
            comparedAt,
            add: async (values) => {
              const row = await addRow(databaseId, values, true);
              const kind = each ? [values[each.propertyId]].flat()[0] : undefined;
              if (typeof kind === "string") done.kinds.set(kind, (done.kinds.get(kind) ?? 0) + 1);
              noteRated(databaseId, row.id, rateIds);
              return row;
            },
          });
          if (added.length) {
            done.place = databaseId;
            for (const { id } of foundColumns(listProperties(db, databaseId), step.output)) noteMade(id, "model");
            for (const [id, text] of Object.entries(fixed)) noteMade(id, chosenIn(text));
          }
          for (const row of added) noteWords(db, user.id, row.id, words);
          let unwritten = 0;
          if (rate) for (const one of rated) if (!(await writeRating(databaseId, rate, one, words))) unwritten++;
          // {{ai.text}} are the titles of these rows from here on.
          titleWords = modelWords = words;
          // The author's own title, where they wrote one, is every row's.
          const title = fixed[listProperties(db, databaseId).find((p) => p.type === "title")?.id ?? ""];
          for (const name of added.length ? [CREATED_TITLE, "ai.text"] : []) keepTitleText(name, title);
          Object.assign(vars, aiVariables(ai), {
            "ai.count": String(added.length),
            "ai.text": sanitizeText(added.flatMap((row) => (row.title ? [`- ${row.title}`] : [])).join("\n"), ai.scope),
          });
          // What the run left out, and what was left out since: it is there already, in the trash, over, or takes place on other days too.
          // What waits for an OK in an earlier result, which only its owner is shown, is named by no note: one says how many there are,
          // and no more than such results still hold. Applied later, this one may be the last, and what it left out is there or was dismissed.
          const found = [...doubles, ...since];
          const out = found.filter((one) => !one.waiting);
          const waiting = found.length - out.length;
          const waits = waiting && ctx.routine ? Math.min(waiting, waitsBeside(db, ctx.routine.automationId, ctx.routine.runId)) : waiting;
          const [gone, over, later] = [out.filter((one) => one.trashed), out.filter((one) => one.over), out.filter((one) => one.later)];
          const left = out.filter((one) => !one.days && !one.trashed && !one.over && !one.later);
          // The names stand inside the sentence.
          const leftOut = (key: "automation.aiKnown" | "automation.aiOver" | "automation.aiTrashed" | "automation.aiLater", list: readonly { title: string }[], date = "") => {
            const names = namesOf(list.map((one) => one.title));
            const text = t(key, { count: list.length, ...(date ? { date } : {}) });
            return names ? t("automation.aiKnownNames", { text: text.replace(/\.$/, ""), names }) : text;
          };
          if (left.length) note(leftOut("automation.aiKnown", left));
          else if (!added.length && !out.length && !waits) note(t("automation.aiNothing"));
          if (gone.length) note(leftOut("automation.aiTrashed", gone));
          if (over.length) note(leftOut("automation.aiOver", over));
          if (later.length && step.output.within) {
            const until = new Date(`${shiftDate(input.now.slice(0, 10), step.output.within)}T00:00:00Z`);
            note(leftOut("automation.aiLater", later, dateTimeFormat({ dateStyle: "long", timeZone: "UTC" }).format(until)));
          }
          if (waits) note(t("automation.aiWaiting", { count: waits }));
          for (const { title, days } of out.filter((one) => one.title && one.days && !one.trashed).slice(0, NAMES_MAX))
            note(t("automation.aiOtherDays", { title: t("automation.aiNamed", { name: title }), days: daysText(days!) }));
          if (unread.length) {
            const kinds = each ? kindsOf(listProperties(db, databaseId), { propertyId: each.propertyId, optionIds: unread }) : [];
            if (kinds.length) note(t("automation.aiKindsUnread", { names: listText(kinds.map((kind) => kind.name)) }));
          }
          if (unwritten) note(t("automation.aiRatedCell", { count: unwritten }));
        } else Object.assign(vars, aiVariables(ai));
        return;
      }
      case "add_row": {
        const title = listProperties(db, step.databaseId).find((p) => p.type === "title");
        const byModel = !!title && holdsModelText(step.values[title.id]);
        const words = wordsIn([...Object.values(step.values), step.content]);
        const filled: { fieldId: string; propertyId: string }[] = [];
        const values = cells(step.databaseId, step.values, (field, propertyId) => filled.push({ fieldId: field.id, propertyId }));
        const row = await addRow(step.databaseId, values, byModel, step.content ? markdown(step.content) : "");
        for (const { fieldId, propertyId } of filled) (result.files ??= []).push({ fieldId, rowId: row.id, databaseId: step.databaseId, propertyId });
        for (const id of Object.keys(values)) noteMade(id, chosenIn(step.values[id]));
        noteWords(db, user.id, row.id, words);
        titleWords = words;
        keepTitleText(CREATED_TITLE, title && step.values[title.id]);
        done.place = row.id;
        if (step.open) result.open = `/page/${row.id}`;
        return;
      }
      case "update_row": {
        if (!ctx.row) throw new HttpError(400, "no_row", t("button.noRow"));
        const values = cells(ctx.row.databaseId, step.values);
        // Asked before any of them is written: a text may hold what another of these cells held until now.
        const words = wordsIn(Object.values(step.values));
        const chosen = Object.keys(values).map((id) => [id, chosenIn(step.values[id])] as const);
        await call("PATCH", address`/databases/${ctx.row.databaseId}/rows/${ctx.row.id}`, { values });
        for (const [id, by] of chosen) {
          if (by) inRow.set(id, by);
          else inRow.delete(id);
        }
        // Texts that came out empty leave their cells as they are.
        if (chosen.length) done.updated.add(ctx.row.id);
        noteWords(db, user.id, ctx.row.id, words);
        loadRow();
        return;
      }
      case "create_page": {
        const parentId = step.parentId ?? ctx.pageId;
        if (parentId === null) throw new HttpError(400, "no_page", t("routine.notice.noParent"));
        const parent = getPageMeta(db, parentId);
        if (!parent) throw notFound();
        const title = fill(step.title).trim().slice(0, 500);
        // Before the page is made: a formula in it may fail, which must not leave an empty one behind.
        const content = step.content ? markdown(step.content) : "";
        const byModel = holdsModelText(step.title);
        const words = wordsIn([step.title, step.content]);
        const { page: made } = await call<{ page: { id: string; title: string } }>("POST", "/pages", { workspaceId: parent.workspaceId, parentId, title });
        done.pages.push({ id: made.id, named: !byModel });
        done.place = made.id;
        if (step.templateId) await call("POST", address`/pages/${made.id}/apply-template`, { templateId: step.templateId });
        if (content.trim()) await call("POST", address`/pages/${made.id}/content`, { markdown: content });
        noteWords(db, user.id, made.id, words);
        titleWords = words;
        const final = db.select({ title: pages.title }).from(pages).where(eq(pages.id, made.id)).get();
        created(made.id, final?.title ?? title, byModel);
        keepTitleText(CREATED_TITLE, step.title);
        if (step.open) result.open = `/page/${made.id}`;
        return;
      }
      case "open": {
        const url = fill(step.url).trim().replace(base, "");
        if (!/^(\/page\/[\w-]+|https?:\/\/\S+)$/i.test(url)) throw new HttpError(400, "bad_url", t("button.badUrl"));
        result.open = url;
        return;
      }
      case "webhook": {
        // Administrators can turn webhooks off: nothing of the step is even read.
        if (!getInstanceSettings(db).webhooks) throw new HttpError(403, "webhooks_off", t("button.webhooksOff"));
        // What an AI worked out or somebody without an account wrote, also in a calendar, is only ever a part of the address.
        const address = formulas(step.url);
        const outside = new Map<string, Outsider>();
        for (const name of variablesIn(address)) {
          const by = chosenBy(name);
          if (by) outside.set(name.toLowerCase(), by);
        }
        const url = webhookAddress(address, vars, new Set(outside.keys()));
        // Someone without an account never chooses the server called: the host is the one the author wrote.
        if (anonymous && hostOf(url) !== hostOf(fillTemplate(step.url, {}).trim())) throw new HttpError(400, "bad_url", t("button.badUrl"));
        const body = step.body?.trim()
          ? fillTemplate(formulas(step.body), vars, (v) => JSON.stringify(v).slice(1, -1))
          : JSON.stringify({
              button: config.label,
              user: anonymous ? null : { id: user.id, name: user.name, email: user.email },
              page: page ? { id: page.id, title: page.title, url: vars["page.url"] } : null,
              row: ctx.row ? { id: ctx.row.id, values: rowValues } : null,
              form: { ...form, ...lists },
              created: result.created,
            });
        // Somebody without an account who set it off, or wrote a part of the address, isn't to lead it on to another server either.
        const keepsServer = anonymous || ctx.fromForm || [...outside.values()].includes("stranger");
        // The address may hold what a stranger typed in a public form: it only leads to the internet, unless administrators allow the local network.
        let res: OutboundResponse;
        // The servers asked: more than one after a redirection.
        let asked = 0;
        const send = () => {
          asked = 0;
          return outboundRequest(url, {
            method: "POST",
            headers: { "content-type": "application/json", "user-agent": "Whispmind" },
            body,
            timeoutMs: WEBHOOK_TIMEOUT_MS,
            maxRedirects: 3,
            allowPrivate: getInstanceSettings(db).webhookPrivateNetworks,
            acceptUrl: (to: URL) => ++asked === 1 || !keepsServer || to.host === hostOf(url),
          });
        };
        try {
          // Nobody sits before a routine to press again: a service away for a moment is asked once more. Never one that may have
          // done something with the first call, as after a time without an answer.
          const mayRepeat = () => !!ctx.routine && asked === 1;
          const first = await send().catch((err: unknown) => {
            if (mayRepeat() && neverConnected(err)) return null;
            throw err;
          });
          if (first && !(mayRepeat() && TOO_BUSY.includes(first.status))) res = first;
          else {
            await new Promise((resolve) => setTimeout(resolve, webhookAgain.afterMs));
            res = await send();
          }
        } catch (err) {
          if (err instanceof PrivateAddressError) throw new HttpError(400, "webhook_private", t("button.webhookPrivate"));
          // People without an account aren't told why: the reason would describe the server's network.
          const reason = anonymous ? "…" : err instanceof AddressNotAllowedError ? t("button.webhookRedirected") : (err as Error).message;
          throw new HttpError(502, "webhook_failed", t("button.webhookFailed", { reason }));
        }
        if (!res.ok) throw new HttpError(502, "webhook_failed", t("button.webhookFailed", { reason: `HTTP ${res.status}` }));
        return;
      }
      case "notify": {
        // Guests can't set such a step up; one written into a page they edit doesn't tell anyone when they click it.
        if (isGuest(user)) {
          note(t("button.notifyGuest"));
          return;
        }
        if (step.when === "changed" && !wrote(done)) return;
        const recipients = new Set<string>();
        for (const target of step.to) {
          if (target.kind === "runner") recipients.add(user.id);
          else if (target.kind === "users") target.userIds.forEach((id) => recipients.add(id));
          else {
            if (!ctx.row) throw new HttpError(400, "no_row", t("button.notifyNoRow"));
            const properties = listProperties(db, ctx.row.databaseId);
            const prop = properties.find((p) => p.id === target.propertyId);
            if (!prop || !PEOPLE_TYPES.includes(prop.type)) throw new HttpError(400, "bad_step", t("button.notifyNoColumn"));
            const people = (readRow(properties)?.values[prop.id] as string[] | null | undefined) ?? [];
            people.forEach((id) => recipients.add(id));
            if (!people.length && target.fallback === "runner") recipients.add(user.id);
          }
        }
        const texts = [step.title, step.body ?? ""];
        // What a model wrote is the runner's alone. A step saved before that was checked tells them in place of the others.
        const holdsAiText = !!ctx.routine && texts.some(namesAiResult);
        if (holdsAiText && recipients.size) recipients.add(user.id);
        // Nobody is told about what they did themselves. What the AI wrote is not that: after the owner's own change it still
        // reaches them, who would find it in the routine's history only.
        if (ctx.actor && !(holdsAiText && ctx.actor === user.id)) recipients.delete(ctx.actor);
        const about = noticeAbout();
        const saysResult = texts.some((text) => holdsVariable(text, RESULT_VARIABLE));
        // A title that a model wrote is the runner's alone too. The others are told what was made in its place, unless the
        // step says that anyway.
        const hidesTitle = titledByModel && texts.some((text) => holdsVariable(text, CREATED_TITLE));
        // Without a page, there is nothing the readers' rights could be checked against: those in the runner's directory get
        // the words the runner wrote, and never what the run did.
        const runnerOnly = holdsAiText || (about === null && saysResult);
        const known = about === null ? knownPeople() : null;
        const may = [...recipients].filter((id) => id === user.id || (!runnerOnly && (!known || known.has(id))));
        const list = may.slice(0, NOTIFY_RECIPIENTS_MAX);
        if (may.length > list.length) note(t("button.notifyCapped", { count: may.length - list.length, max: NOTIFY_RECIPIENTS_MAX }));
        for (const id of recipients) if (!list.includes(id)) done.untold.add(id);
        const title = fillNotice(step.title);
        const body = fillNotice(step.body ?? "");
        let held = 0;
        for (const userId of list) {
          if (toldLately(app, userId, Date.now()).length >= NOTIFY_PER_HOUR) {
            held++;
            done.untold.add(userId);
            continue;
          }
          const outcome = saysResult || hidesTitle ? resultFor(userId) : "";
          const said = {
            [RESULT_VARIABLE]: outcome,
            ...(hidesTitle && userId !== user.id ? { [CREATED_TITLE]: saysResult ? "" : outcome } : {}),
          };
          const notice = {
            userId,
            kind: "automation" as const,
            title: (locale: Locale) => title(locale, said),
            body: (locale: Locale) => body(locale, said),
            quiet: step.quiet === true,
          };
          let sent: string | null = null;
          if (about !== null) {
            // Each is told only if they may read the page (checked there), in the feed and, unless the step is quiet, on
            // their devices and by e-mail.
            const addsUp = step.daily && ctx.routine ? { since: routineDayBegan(db, ctx.routine.automationId), counted: outcome } : {};
            sent = await addNotification(app, { ...notice, ...addsUp, pageId: about, key: ctx.source ?? noticeKey("button", about), actorId: ctx.actor ?? user.id });
            if (sent) countTold(app, userId, Date.now());
          } else if (ctx.routine) {
            // The notice of a routine that has no page, counted there. A run tells once for each of its notify steps.
            const { automationId, runId } = ctx.routine;
            sent = await addRoutineNotice(app, { ...notice, automationId, key: `step${index}:${runId}` });
          }
          (sent ? done.told : done.untold).add(userId);
        }
        if (held) note(t("button.notifyHeld", { count: held, max: NOTIFY_PER_HOUR }));
        return;
      }
      case "append_page": {
        const target = step.pageId ?? ctx.pageId;
        if (target === null) throw new HttpError(400, "no_page", t("routine.notice.noTarget"));
        const content = markdown(step.content);
        if (!content.trim()) return;
        const words = wordsIn([step.content]);
        // As the runner, who must be able to edit the page: the current page or row when none is chosen.
        await call("POST", address`/pages/${target}/content`, { markdown: content });
        noteWords(db, user.id, target, words);
        done.appended.add(target);
        done.place = target;
        return;
      }
    }
  };

  for (const [i, step] of config.steps.entries()) {
    if (anonymous && !PUBLIC_STEPS.includes(step.type)) continue;
    try {
      await run(step, i);
    } catch (err) {
      // Someone without an account is not told which row already holds a value declared unique.
      if (anonymous && err instanceof HttpError && err.code === "unique_violation") {
        throw new HttpError(409, "unique_violation", t("button.stepFailed", { number: i + 1, message: t("dbForm.duplicate") }));
      }
      const message = err instanceof Error ? err.message : String(err);
      const status = err instanceof HttpError ? err.statusCode : 400;
      throw new HttpError(status, err instanceof HttpError ? err.code : "step_failed", t("button.stepFailed", { number: i + 1, message }));
    }
  }
  return result;
}

/** Entries named in a note, at most. */
const NAMES_MAX = 5;

/** "“Summer jazz”, “Flea market” and 3 more"; "" when none of them has a name. */
function namesOf(titles: readonly string[]): string {
  const named = [...new Set(titles.filter(Boolean))];
  const names = named
    .slice(0, NAMES_MAX)
    .map((name) => t("automation.aiNamed", { name: name.length > 80 ? `${name.slice(0, 79).trimEnd()}…` : name }))
    .join(", ");
  return named.length > NAMES_MAX ? t("automation.aiNamesMore", { names, count: named.length - NAMES_MAX }) : names;
}

/** Some days ("2027-03-05") as they are read: "March 5 and March 12". */
const daysText = (days: readonly string[]) =>
  new Intl.ListFormat(intlLocale(), { type: "conjunction" }).format(
    days.slice(0, NAMES_MAX).map((day) => dateTimeFormat({ day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`))),
  );

/** A calculation as a step writes it: a plain number (no float noise), a date as written, nothing when there is none. */
function calcText(result: CalcResult | null): string {
  if (!result) return "";
  if (typeof result.value === "number") return Number.isFinite(result.value) ? String(Number(result.value.toFixed(10))) : "";
  return result.value;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** A formula's result as a step writes it: a date as "2026-11-18" or "2026-11-18T09:00" (local time), a list with commas. */
export function formulaText(result: FormulaResult | null): string {
  if (!result) return "";
  switch (result.kind) {
    case "date": {
      if (result.value.length <= 10) return result.value;
      const d = new Date(result.value);
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    case "list":
      return result.value.join(", ");
    case "error":
      return "";
    default:
      return String(result.value);
  }
}

/** The host of an address, or null when it has none. */
function hostOf(url: string): string | null {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}
