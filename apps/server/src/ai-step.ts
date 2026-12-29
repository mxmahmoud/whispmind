import net from "node:net";
import { eq } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  AI_STEP_KINDS_MAX,
  AI_STEP_ROWS_ALL_MAX,
  aiStepProblem,
  AI_INSTRUCTION_VARIABLES,
  allViewFilters,
  applyView,
  cellText,
  fillTemplate,
  hasOptions,
  isRelationIdentityOperator,
  rowsEachMax,
  t,
  usesAi,
  VALUELESS_OPERATORS,
  type AiRunNotice,
  type AiRunSource,
  type AiStep,
  type AiStepEach,
  type AiStepOutput,
  type AiStepSources,
  type AiTaskResult,
  type AutomationSkipReason,
  type ButtonStep,
  type CellValue,
  type DatabaseProperty,
  type DatabaseRow,
  type FormulaResult,
  type MessageKey,
  type RelatedRow,
  type RollupValue,
  type ViewConfig,
} from "@whispmind/shared";
import { canFill, cellsOf, type FillColumn } from "./ai-changes.js";
import type { OnlyPages } from "./ai-databases.js";
import { entriesOf } from "./ai-finds.js";
import { rateColumns, toRate, writtenCells } from "./ai-rate.js";
import { scopeOfSources, type TaskResult } from "./ai-recipes.js";
import { createSanitizer, endsInTag, leadsTo, type SanitizeScope } from "./ai-sanitize.js";
import { blockLivesIn, inScope, isSource, scopeSet } from "./ai-scope.js";
import { webAddress, webDomain, webHostAllowed } from "./ai-web.js";
import type { ProseMirrorNode } from "./collab.js";
import {
  canReadAs,
  collectPeople,
  enrichRows,
  findView,
  listProperties,
  listRowPages,
  requireRelationIdentityTargets,
  toRow,
  type CanRead,
} from "./databases.js";
import type { Db } from "./db/index.js";
import { databaseViews, pages } from "./db/schema.js";
import { guestForbidden, isGuest } from "./guests.js";
import { HttpError, notFound } from "./http.js";
import { toModelMarkdown } from "./markdown.js";
import { parseMarkdown } from "./markdown-in.js";
import { isPrivateAddress } from "./net.js";
import { changeOrigin } from "./origin.js";
import { getPageRole, requirePageRole } from "./permissions.js";
import { columnsOutside } from "./reach.js";
import { getInstanceSettings } from "./settings.js";
import { canReadSynced, inlineSyncedBlocks } from "./synced-blocks.js";
import type { UserRow } from "./users.js";
import { inAddress } from "./webhook-address.js";

/**
 * The AI step of an automation: who may set one up, what its run is asked (ai-recipes.ts, the recipe `task`), and how
 * the steps after it use the result. The author's instructions are the only instructions: what a row, a view, a page or
 * a web page holds goes to the model as data. What comes back is somebody else's text: it was cleaned by the run
 * (ai-sanitize.ts), and is never let choose an address that the author didn't write or the run didn't gather.
 */

/** The columns of a database a run is told of, and the options of each: what a request may hold of them. */
const MAX_COLUMNS = 60;
const MAX_OPTIONS = 200;
/** Characters given of the row (its page included), and of the rows of a view; and how many rows. */
const ROW_CHARS = 30_000;
const VIEW_CHARS = 30_000;
const VIEW_ROWS = 200;
/** Sources listed by {{ai.sources}}. */
const MAX_SOURCES = 20;

// --- Setting one up --------------------------------------------------------------------------------------------------------

export const AI_STEP_PROBLEMS: Record<NonNullable<ReturnType<typeof aiStepProblem>>, MessageKey> = {
  place: "automation.aiFirst",
  variables: "automation.aiVariables",
  names: "automation.aiNames",
};

/** Whether administrators let automations start AI runs. */
export function aiStepsAllowed(db: Db): boolean {
  const settings = getInstanceSettings(db);
  return settings.aiRuns && settings.aiAutomations;
}

/** The columns a run may fill in: those a model can (canFill) and the author gave no value of their own. */
export function fillColumns(properties: readonly DatabaseProperty[], values: Record<string, string>): FillColumn[] {
  return properties
    .filter((p) => canFill(p.type) && !values[p.id]?.trim())
    .slice(0, MAX_COLUMNS)
    .map((p) => ({
      id: p.id,
      name: p.name.slice(0, 200) || p.type,
      type: p.type,
      ...(hasOptions(p.type) ? { options: (p.config.options ?? []).slice(0, MAX_OPTIONS).map((o) => ({ id: o.id, name: o.name.slice(0, 100) })) } : {}),
      // The euro when the column names none, as in the app.
      ...(p.type === "currency" ? { currency: p.config.currency ?? "EUR" } : {}),
      ...(p.config.description ? { about: p.config.description } : {}),
    }));
}

export type RowsOutput = Extract<AiStepOutput, { kind: "rows" }>;

/** The columns of the rows that the app fills in itself: the kind that was looked for, the rating and its reason. */
const ownColumns = ({ each, rate }: RowsOutput) => new Set([each?.propertyId, rate?.propertyId, rate?.reasonId]);

/** The author's own values of the rows, by column: one for a column that the app fills in is left alone. */
export function fixedValues(output: RowsOutput): Record<string, string> {
  const own = ownColumns(output);
  return Object.fromEntries(Object.entries(output.values).filter(([id]) => !own.has(id)));
}

/** The columns of the rows that a run is asked to fill in: not the one in which people mark what they liked, which is theirs. */
export function rowColumns(properties: readonly DatabaseProperty[], output: RowsOutput): FillColumn[] {
  const own = ownColumns(output);
  return fillColumns(
    properties.filter((p) => !own.has(p.id) && p.id !== output.rate?.marks?.propertyId),
    output.values,
  );
}

/** All the columns of the rows that hold what a run worked out: also those that the app fills in. */
export function foundColumns(properties: readonly DatabaseProperty[], output: RowsOutput): FillColumn[] {
  const own = ownColumns(output);
  return [
    ...rowColumns(properties, output),
    ...fillColumns(
      properties.filter((p) => own.has(p.id)),
      {},
    ),
  ];
}

/** The rows a run may add at most: for each of its kinds, when it looks for several. */
export const mostRows = ({ max, each }: RowsOutput): number => (each ? AI_STEP_ROWS_ALL_MAX : max);

/** The choices of a column that a routine looks for one by one, as they are now; none when the column or all of them are gone. */
export function kindsOf(properties: readonly DatabaseProperty[], { propertyId, optionIds }: AiStepEach): { id: string; name: string }[] {
  const column = properties.find((p) => p.id === propertyId && EACH_TYPES.includes(p.type));
  const options = column?.config.options ?? [];
  const chosen = optionIds ? optionIds.flatMap((id) => options.find((o) => o.id === id) ?? []) : options;
  return chosen.slice(0, AI_STEP_KINDS_MAX).map(({ id, name }) => ({ id, name: name.slice(0, 100) }));
}
const EACH_TYPES: readonly string[] = ["select", "multi_select"];

/**
 * Who may set up an AI step, or turn on an automation with one: a member, in the app; never a guest, nor a script or an
 * agent (a run costs requests and reads what its author can read).
 */
export function checkAiAuthor(req: FastifyRequest, user: UserRow, steps: readonly { type: string }[]) {
  if (!usesAi(steps)) return;
  if (isGuest(user)) throw guestForbidden();
  if (changeOrigin(req).origin !== "person") throw new HttpError(403, "ai_token", t("automation.aiToken"));
}

/**
 * Checks an automation's AI step as it is saved, or turned on: by someone who may (checkAiAuthor), where administrators
 * allow it. What it reads and writes to must be the author's to read and to edit. A null `databaseId`: an automation of no
 * database, which has no row, and so no column of one to check.
 *
 * A chosen page or database that can't be read gets one answer, whatever the reason: whether it exists, is in the trash
 * or belongs to someone else isn't told apart.
 */
export function checkAiStep(req: FastifyRequest, user: UserRow, databaseId: string | null, steps: readonly ButtonStep[]) {
  if (!usesAi(steps)) return;
  const { db } = req.server;
  checkAiAuthor(req, user, steps);
  if (!aiStepsAllowed(db)) throw new HttpError(400, "ai_off", t("automation.aiOff"));
  const problem = aiStepProblem(steps);
  if (problem) throw new HttpError(400, "bad_step", t(AI_STEP_PROBLEMS[problem]));
  const { sources, output } = steps[0] as AiStep;
  const unreadable = sources.domains.find((entry) => webDomain(entry) === null);
  if (unreadable !== undefined) throw new HttpError(400, "bad_step", t("error.aiWebDomain", { entry: unreadable }));
  const refused = namedPageProblem(req.server, sources);
  // `details` says that it is one of these addresses: they are typed in another row of the editor than the rest of the step.
  if (refused) throw new HttpError(400, "bad_step", t(refused.key, { entry: entryShown(refused.entry) }), { address: entryShown(refused.entry) });
  if (databaseId && sources.rowUrl && !listProperties(db, databaseId).some((p) => p.id === sources.rowUrl && p.type === "url"))
    throw new HttpError(400, "bad_step", t("automation.aiUrlColumn"));
  if (sources.viewId) {
    const view = db.select({ databaseId: databaseViews.databaseId }).from(databaseViews).where(eq(databaseViews.id, sources.viewId)).get();
    if (!view || !getPageRole(db, user.id, view.databaseId)) throw new HttpError(400, "bad_step", t("automation.aiView"));
  }
  const readable =
    (sources.pages ?? []).every((p) => isSource(db, user.id, p.id, "page")) &&
    (sources.databases ?? []).every((d) => isSource(db, user.id, d.id, "database") && (!d.viewId || isViewOf(db, d.viewId, d.id)));
  if (!readable) throw new HttpError(400, "unknown_source", t("error.routineSource"));
  if (output.kind === "rows") {
    const { page } = requirePageRole(db, user.id, output.databaseId, "editor");
    if (page.kind !== "database") throw notFound();
    const properties = listProperties(db, page.id);
    if (!rowColumns(properties, output).length) throw new HttpError(400, "bad_step", t("automation.aiColumn"));
    checkKinds(properties, output);
    checkRating(db, properties, output);
  }
}

/** The ports on which the reader of web pages asks for one (ai-web.ts): those of http and https. */
const PAGE_PORTS: readonly string[] = ["", "80", "443"];
/** An entry as an error names it: its beginning, when it is as long as an address may be. */
const entryShown = (entry: string) => (entry.length > 200 ? `${entry.slice(0, 200)}…` : entry);

/**
 * The first of the web pages an AI step's author named that no run could read, with the message that says why: it is no http(s)
 * address or holds a user name, asks for another port, is the server itself or an address of a local network written as numbers,
 * or, while the step uses the web, lies outside the author's own list of websites. That list is only compared while the web is
 * on: turned off, the pages aren't read.
 *
 * This is what can be told from the address alone, so that a page that could never be read is refused when it is typed. Every run
 * has the reader check all of it again (ai-web.ts), with what a name leads to and the administrators' lists as they are then.
 * Tests' stand-in sites count as on the internet here as they do there.
 */
function namedPageProblem(app: FastifyInstance, sources: AiStepSources): { entry: string; key: MessageKey } | null {
  for (const entry of sources.addresses ?? []) {
    // White space inside is refused, not left out as the parser does with a line break: the list would show another page than is read.
    const url = /\s/.test(entry) ? null : webAddress(entry);
    const host = (url?.hostname ?? "").replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
    const local = host === "localhost" || host.endsWith(".localhost") || (net.isIP(host) !== 0 && isPrivateAddress(host));
    if (!url || (!app.allowTestOrigin(url) && (local || !PAGE_PORTS.includes(url.port)))) return { entry, key: "error.aiWebAddress" };
    if (sources.web && !webHostAllowed({ only: sources.domains }, url)) return { entry, key: "error.aiWebAddressOutside" };
  }
  return null;
}

/** Checks the kinds that rows are looked for by: choices that the column has, and no more rows than a run may add. */
function checkKinds(properties: readonly DatabaseProperty[], { each, max }: RowsOutput) {
  if (!each) return;
  const kinds = kindsOf(properties, each);
  // One that is gone is passed over; there has to be another one.
  if (!kinds.length) throw new HttpError(400, "bad_finds", t("error.routine.kinds"));
  // Without a choice of kinds, those that come are looked for too: fewer rows of each then, and no refusal now.
  if (each.optionIds && max > rowsEachMax(kinds.length)) throw new HttpError(400, "bad_finds", t("error.routine.kindsTooMany", { count: AI_STEP_ROWS_ALL_MAX }));
}

/** Checks the columns, the view and the marks of a rating: all are of the database the rows go to, and each column has one use. */
function checkRating(db: Db, properties: readonly DatabaseProperty[], { rate, each, databaseId }: RowsOutput) {
  if (!rate) return;
  const columns = rateColumns(properties, rate);
  const uses = [rate.propertyId, rate.reasonId, each?.propertyId].filter((id) => id !== undefined);
  const fits =
    !!columns &&
    !!columns.reason === !!rate.reasonId &&
    !!columns.over === !!rate.overId &&
    !!columns.marks === !!rate.marks &&
    new Set(uses).size === uses.length &&
    (!rate.viewId || isViewOf(db, rate.viewId, databaseId));
  if (!fits) throw new HttpError(400, "bad_finds", t("error.routine.rating"));
}

/** An AI step that reads the row that set the automation off, which a schedule doesn't have. */
export const aiReadsRow = (step: ButtonStep) => step.type === "ai" && (step.sources.row || !!step.sources.rowUrl);

const isViewOf = (db: Db, viewId: string, databaseId: string) =>
  db.select({ databaseId: databaseViews.databaseId }).from(databaseViews).where(eq(databaseViews.id, viewId)).get()?.databaseId === databaseId;

// --- What a run is asked -----------------------------------------------------------------------------------------------------

interface CellNames {
  properties: DatabaseProperty[];
  people: Record<string, string>;
  related: Record<string, RelatedRow>;
  rollupTargets: Record<string, DatabaseProperty | null>;
}

/**
 * A cell as text. An amount says its currency ("12.5 EUR"), which its column knows and the cell doesn't: the columns of
 * currencies, formulas shown as one, and rollups of either (a count of amounts is no amount).
 */
function valueText(p: DatabaseProperty, value: CellValue, names: CellNames): string {
  const text = cellText(p, value, names).trim();
  let source: DatabaseProperty | null = p;
  if (p.type === "rollup") {
    const result = value as RollupValue | null;
    const target = names.rollupTargets[p.id] ?? null;
    if (target && result?.kind === "list") return result.values.flatMap((v) => valueText(target, v, names) || []).join(", ");
    if (result?.kind !== "number") return text;
    source = target;
  } else if (p.type === "formula" && (value as FormulaResult | null)?.kind !== "number") return text;
  const amount = source?.type === "currency" || (source?.type === "formula" && source.config.formulaFormat === "currency");
  // The euro when the column names no currency, as in the app.
  return text && amount ? `${text} ${source!.config.currency ?? "EUR"}` : text;
}

/** A cell as text, with the last day of a date that has one. */
function dayOrValue(p: DatabaseProperty, value: CellValue, names: CellNames): string {
  const end = p.type === "date" && value && typeof value === "object" && "end" in value ? value.end : null;
  const text = valueText(p, value, names);
  return text && end ? `${text} – ${end}` : text;
}

/** A row's cells as lines "Column: value", empty ones left out. */
function cellLines(row: DatabaseRow, columns: readonly DatabaseProperty[], names: CellNames): string[] {
  return columns.flatMap((p) => {
    if (p.type === "button" || p.type === "plugin") return [];
    const text = dayOrValue(p, (p.type === "title" ? row.title : row.values[p.id]) ?? null, names);
    return text ? [`${p.name}: ${text}`] : [];
  });
}

interface ReadRows {
  rows: DatabaseRow[];
  names: CellNames;
}

/** Rows as they read to someone who may read these databases only, computed columns worked out. The rows given stay as they are. */
function readAs(db: Db, properties: DatabaseProperty[], given: readonly DatabaseRow[], canRead: CanRead): ReadRows {
  const rows = given.map((row) => ({ ...row, values: { ...row.values } }));
  const { related, rollupTargets } = enrichRows(db, properties, rows, canRead);
  return { rows, names: { properties, people: collectPeople(db, properties, rows, rollupTargets), related, rollupTargets } };
}

/** How many of these columns say something in one reading of some rows, and nothing in another reading of the same rows. */
const columnsLost = (columns: readonly DatabaseProperty[], from: ReadRows, to: ReadRows) =>
  columns.filter((p) => from.rows.some((row, i) => cellLines(row, [p], from.names).length > cellLines(to.rows[i]!, [p], to.names).length)).length;

/** Whether a database has a column that leads to another one: the only way by which values from elsewhere come. */
const leadsElsewhere = (properties: readonly DatabaseProperty[], databaseId: string) =>
  properties.some((p) => p.type === "relation" && p.config.databaseId !== databaseId);

/** Said at the end of a row that is longer than a run is given, as of the rows of a view that aren't (viewText). */
const ROW_REST = "(The rest of the row isn't given.)";

/**
 * The beginning of a row's text, ROW_CHARS at most, and whether that is less than all of it. It ends with a line where one ends
 * in its last 2,000 characters, and never with half of a character; what is given then says that there is more, so that nobody
 * takes it for the whole.
 */
function rowStart(text: string): { text: string; cut: boolean } {
  if (text.length <= ROW_CHARS) return { text, cut: false };
  let end = ROW_CHARS - ROW_REST.length - 2;
  const line = text.lastIndexOf("\n", end);
  const last = text.charCodeAt(end - 1);
  if (line > end - 2_000) end = line;
  else if (last >= 0xd800 && last <= 0xdbff) end--;
  return { text: `${text.slice(0, end).trimEnd()}\n\n${ROW_REST}`, cut: true };
}

/**
 * The row that set the automation off: its cells, computed ones included, and (unless it was removed) its page's text. As its
 * author reads it when the result stays with them. Otherwise as every reader of the row does: what the author's rights alone
 * open, others would learn from the result, though nobody checked it (mustCheck takes the row for harmless). So nothing comes
 * from another database, by a relation, a rollup or a formula, whoever added that column, nor from a synced block of another
 * page. `columns` and `blocks`: how many of them held something of that kind. `cut`: the row is longer than what is given.
 */
function rowData(
  db: Db,
  { author, removed, staysWithOwner }: AiStepInput,
  databaseId: string,
  row: DatabaseRow,
): { text: string; cut: boolean; columns: number; blocks: number } {
  const properties = listProperties(db, databaseId);
  // Worked out for each reader from the row as it was given: a removed one can't be read again.
  const readable = canReadAs(db, author.id);
  const all = readAs(db, properties, [row], readable);
  const cells = staysWithOwner || !leadsElsewhere(properties, databaseId) ? all : readAs(db, properties, [row], (id) => id === databaseId && readable(id));

  const page = removed ? null : db.select({ content: pages.contentJson }).from(pages).where(eq(pages.id, row.id)).get();
  const readableBlock = canReadSynced(db, author.id);
  const blocksLeft = new Set<string>();
  const given = (id: string) => {
    if (!readableBlock(id)) return false;
    if (staysWithOwner || blockLivesIn(db, id, row.id)) return true;
    blocksLeft.add(id);
    return false;
  };
  const content = page?.content ? inlineSyncedBlocks(db, page.content as ProseMirrorNode, given) : null;
  const text = toModelMarkdown(content);
  return {
    ...rowStart([cellLines(cells.rows[0]!, properties, cells.names).join("\n"), text].filter(Boolean).join("\n\n")),
    columns: columnsLost(properties, all, cells),
    blocks: blocksLeft.size,
  };
}

/** Calls the API as the author (buttons.ts, caller). */
export type AuthorCall = <T>(method: "GET" | "POST" | "PATCH", url: string, body?: unknown) => Promise<T>;

/** The first rows of a view, as its author has the API filter and sort them. */
const queryView = (call: AuthorCall, databaseId: string, viewId: string) =>
  call<{ rows: DatabaseRow[]; total: number } & CellNames>("POST", `/databases/${databaseId}/query`, { viewId, limit: VIEW_ROWS });

/** The columns a view shows, of those that were read. */
function shownColumns(properties: readonly DatabaseProperty[], config: unknown): DatabaseProperty[] {
  const hidden = new Set(((config as ViewConfig | null)?.columns ?? []).filter((c) => c.hidden).map((c) => c.propertyId));
  return properties.filter((p) => p.type === "title" || !hidden.has(p.id));
}

/** Rows as text, one line each with these columns, as many as fit, and whether that is all of them. */
function viewText(
  rows: readonly DatabaseRow[],
  total: number,
  names: CellNames,
  columns: readonly DatabaseProperty[],
  room: number,
): { text: string; whole: boolean } {
  let text = "";
  let given = 0;
  for (const row of rows) {
    const line = `- ${cellLines(row, columns, names).join("; ").replace(/\s+/g, " ").slice(0, 2_000)}\n`;
    if (text.length + line.length > room) break;
    text += line;
    given++;
  }
  return given < total ? { text: `${text}(${total - given} more rows aren't given.)`, whole: false } : { text, whole: true };
}

/** The conditions a view applies, those left without a value apart. */
export const conditionsOf = ({ simpleFilters, filters, filterGroup }: ViewConfig) =>
  allViewFilters(filterGroup ? { simpleFilters, filterGroup } : { simpleFilters, filters }).filter(
    (f) => VALUELESS_OPERATORS.includes(f.operator) || (f.value !== null && f.value !== undefined && f.value !== ""),
  );

interface ViewRows {
  text: string;
  whole: boolean;
  /** None of the rows are given: the text only says why. */
  none?: true;
  /** How many of the view's columns hold something that has no part in the text, since it comes from outside of the scope. */
  leftOut: () => number;
}

interface ShownRows {
  view: NonNullable<ReturnType<typeof findView>>;
  properties: DatabaseProperty[];
  /** All rows of the database by their ids, as they are stored, and with their computed values worked out. */
  stored: Map<string, DatabaseRow>;
  all: ReadRows;
  /** Those of the view, in its order. */
  matching: DatabaseRow[];
}

/**
 * The rows of a view as they are chosen within a scope: by the values of its own database, and of others in the scope, alone. `unchecked`:
 * how many of the columns its conditions go by take their values from elsewhere, in which case there are no rows. Null when it is gone.
 */
async function rowsWithin(db: Db, input: Pick<AiStepInput, "author" | "call">, { id, viewId }: { id: string; viewId: string }, only: OnlyPages): Promise<ShownRows | { unchecked: number } | null> {
  const { author } = input;
  const readable = canReadAs(db, author.id);
  requirePageRole(db, author.id, id, "viewer");
  const view = findView(db, id, viewId);
  if (!view) return null;
  const properties = listProperties(db, id);
  const chooses: CanRead = (databaseId) => (databaseId === id || only(databaseId)) && readable(databaseId);
  const outside = columnsOutside(db, id, chooses, readable);
  const unchecked = new Set(conditionsOf(view.config).flatMap((f) => (outside.has(f.propertyId) ? [f.propertyId] : [])));
  if (unchecked.size) return { unchecked: unchecked.size };

  const conditions = allViewFilters(view.config);
  // Conditions that name a row have checks of their own there.
  if (conditions.some((f) => isRelationIdentityOperator(f.operator))) await queryView(input.call, id, viewId);
  const relationIdentityTargets = requireRelationIdentityTargets(db, properties, conditions, readable);
  const stored = new Map(listRowPages(db, id).map((page) => [page.id, toRow(page, properties)]));
  const all = readAs(db, properties, [...stored.values()], chooses);
  const matching = applyView({ ...all.names, rows: all.rows, me: author.id, relationIdentityTargets }, view.config);
  return { view, properties, stored, all, matching };
}

/**
 * The first rows of a view as text, `room` characters at most. The view says which rows and columns. Without `only`, their
 * values are given as the author sees them there; with it, as they read within that scope: what a relation, a rollup or a
 * formula takes from a database outside of it is left out, whoever added that column.
 *
 * Which rows these are, and their order, tells of the values the view goes by. So unless the result stays with the author,
 * who may read them all, it goes by those within the scope alone (and by the relations between the rows of its own
 * database). A condition on any other value can't be checked then: none of the rows are given, since those that it keeps
 * out of the view would be among them. Null when the view is gone.
 */
async function viewRows(db: Db, input: AiStepInput, { id, viewId }: { id: string; viewId: string }, room: number, only?: OnlyPages): Promise<ViewRows | null> {
  const { author } = input;
  const readable = canReadAs(db, author.id);
  const within: CanRead = (databaseId) => !!only?.(databaseId) && readable(databaseId);
  if (!only || input.staysWithOwner) {
    const { rows, total, ...read } = await queryView(input.call, id, viewId);
    const view = findView(db, id, viewId);
    if (!view) return null;
    const { properties } = read;
    const seen = { rows, names: { properties, people: read.people ?? {}, related: read.related ?? {}, rollupTargets: read.rollupTargets ?? {} } };
    const given = only ? readAs(db, properties, rows, within) : seen;
    const shown = shownColumns(properties, view.config);
    return { ...viewText(given.rows, total, given.names, shown, room), leftOut: () => (only ? columnsLost(shown, seen, given) : 0) };
  }

  const found = await rowsWithin(db, input, { id, viewId }, only);
  if (!found) return null;
  if ("unchecked" in found)
    return {
      text: "(Its rows aren't given: which ones they are depends on values that this task isn't given.)",
      whole: false,
      none: true,
      leftOut: () => found.unchecked,
    };
  const { view, properties, stored, all, matching } = found;
  const rows = matching.slice(0, VIEW_ROWS);
  const given = only(id) ? { rows, names: all.names } : readAs(db, properties, rows, within);
  const shown = shownColumns(properties, view.config);
  // A chosen view doesn't lead to the other rows of its own database either.
  const loses = only(id) ? leadsElsewhere(properties, id) : properties.some((p) => p.type === "relation");
  return {
    ...viewText(given.rows, matching.length, given.names, shown, room),
    // As the author reads the same rows.
    leftOut: () => (loses ? columnsLost(shown, readAs(db, properties, rows.map((row) => stored.get(row.id)!), readable), given) : 0),
  };
}

/**
 * The first rows of the view named by `viewId`, by the rule of the row itself (rowData): as their author reads them when
 * the result stays with them, otherwise without what comes from another database than the view's own. A view that is gone,
 * or that its author can't read any more, ends the run.
 */
async function viewData(db: Db, input: AiStepInput, viewId: string): Promise<ViewRows> {
  const view = db.select({ databaseId: databaseViews.databaseId }).from(databaseViews).where(eq(databaseViews.id, viewId)).get();
  const only = input.staysWithOwner ? undefined : (id: string) => id === view?.databaseId;
  const read = view ? await viewRows(db, input, { id: view.databaseId, viewId }, VIEW_CHARS, only) : null;
  if (!read) throw new HttpError(400, "bad_step", t("automation.aiView"));
  return read;
}

/** Answers of the API that say that something is gone, or was never the author's to read. */
const LOST = [400, 403, 404];

/**
 * The first rows of a view chosen as a source, its share of the text at most, within the run's scope (`only`): the view's
 * own database is outside of it too, unless it was chosen whole, since the view doesn't show its other rows. Null when the
 * author can't read it any more: such a source is skipped, and doesn't fail the run.
 */
async function chosenViewData(db: Db, input: AiStepInput, chosen: { id: string; viewId: string }, only: OnlyPages, room: number): Promise<ViewRows | null> {
  if (!isSource(db, input.author.id, chosen.id, "database") || !isViewOf(db, chosen.viewId, chosen.id)) return null;
  return viewRows(db, input, chosen, room, only).catch((err: unknown) => {
    if (err instanceof HttpError && LOST.includes(err.statusCode)) return null;
    throw err;
  });
}

/**
 * Which entries of the database that rows go to are rated anew (ai-rate.ts), by their ids, with the author's rights now. The rows of a view
 * are chosen by the values of its own database: others would learn from the ratings which rows a value of another one keeps in it.
 * Nothing for a rating whose column is gone. Only the rows found are rated when the view is gone, or its rows can't be told that way.
 * The run says either (`unrated`).
 */
async function ratingAsked(db: Db, input: AiStepInput, output: RowsOutput, today: string): Promise<Record<string, unknown>> {
  const { rate, databaseId } = output;
  if (!rate) return {};
  const entries = entriesOf(db, databaseId);
  const columns = rateColumns(entries.properties, rate);
  if (!columns) return { unrated: true };
  let rows = entries.rows;
  let unrated = false;
  if (rate.viewId) {
    const shown = isViewOf(db, rate.viewId, databaseId) ? await rowsWithin(db, input, { id: databaseId, viewId: rate.viewId }, (id) => id === databaseId) : null;
    unrated = !shown || "unchecked" in shown;
    const ids = new Set(shown && !("unchecked" in shown) ? shown.matching.map((row) => row.id) : []);
    rows = rows.filter((row) => ids.has(row.id));
  }
  const written = writtenCells(db, [columns.rating.id, columns.reason?.id]);
  return {
    rate: {
      propertyId: columns.rating.id,
      ...(columns.reason ? { reasonId: columns.reason.id } : {}),
      ...toRate(entries, rows, columns, written, today, rate.onlyNew),
      ...(rate.marks && columns.marks ? { marks: rate.marks } : {}),
    },
    ...(unrated ? { unrated } : {}),
  };
}

/** What an AI step's run works from. */
export interface AiStepInput {
  author: UserRow;
  call: AuthorCall;
  /** Null for an automation of no database, which has no row. */
  databaseId: string | null;
  /** The row that set the automation off, as it is now, or as it was before it was removed. */
  row: DatabaseRow | null;
  removed: boolean;
  /**
   * Whether the automation's author alone learns the result (resultStaysWithOwner, on all of its steps). They are given their
   * row, and the rows of the view named by `viewId`, as they read them then; without a word on it, nothing that comes from
   * another database (rowData, viewData).
   */
  staysWithOwner?: boolean;
  /** Whether the address in the row may be read: not while a public form fills in its column. */
  mayReadUrl: () => boolean;
  /** The time the automation runs at, "2026-11-18T09:00" in its time zone. */
  now: string;
}

/** The request of an AI step's run, with its author's rights now. */
export async function aiStepRequest(db: Db, step: AiStep, input: AiStepInput): Promise<Record<string, unknown>> {
  const { sources, output } = step;
  const { row } = input;
  const data: { title: string; text: string; chosen?: "whole" | "part" }[] = [];
  const own = sources.row && row && input.databaseId ? rowData(db, input, input.databaseId, row) : null;
  // `chosen`: the run says so when the row, or the rows of the view, aren't all in the text, here or once it is fitted to a call.
  if (own) data.push({ title: "The row that set the routine off", text: own.text, chosen: own.cut ? "part" : "whole" });
  const view = sources.viewId && input.databaseId ? await viewData(db, input, sources.viewId) : null;
  if (view) data.push({ title: "Rows of a view", text: view.text, chosen: view.whole ? "whole" : "part" });
  // Told with what the run read of the chosen sources, and what it didn't: counts, for its owner alone. The row and the views
  // go with the request, so that the run doesn't read them itself.
  let read = (own ? 1 : 0) + (view && !view.none ? 1 : 0);
  let withheld = view?.none ? 1 : 0;
  let columnsLeft = (own?.columns ?? 0) + (view?.leftOut() ?? 0);
  // The chosen pages and databases go as ids: the run reads them itself. Only a view needs its author to be asked for.
  const scope = {
    pages: sources.pages ?? [],
    databases: (sources.databases ?? []).filter((d) => !d.viewId).map(({ id }) => ({ id })),
    skipped: 0,
  };
  const views = (sources.databases ?? []).flatMap(({ id, viewId }) => (viewId ? [{ id, viewId }] : []));
  if (views.length) {
    const set = scopeSet(db, input.author.id, scope);
    for (const view of views) {
      const rows = await chosenViewData(db, input, view, (id) => inScope(db, set, id), Math.floor(VIEW_CHARS / views.length));
      if (rows) {
        data.push({ title: "Rows of a view", text: rows.text, chosen: rows.whole ? "whole" : "part" });
        // `chosen` speaks of the rows only: a view can be given whole, without all of its columns.
        columnsLeft += rows.leftOut();
        if (rows.none) withheld++;
        else read++;
      } else scope.skipped++;
    }
  }
  const leftOut = columnsLeft + (own?.blocks ?? 0);
  const address = sources.rowUrl && row && input.databaseId ? row.values[sources.rowUrl] : null;
  const written = typeof address === "string" && address.trim() && address.length <= 2048 ? address.trim() : null;
  const rowUrl = written && input.mayReadUrl() ? written : null;
  // The pages to read at every run: the step's own list as its author saved it, and only while the step uses the web. No row,
  // answer of a form, variable or text of a model ever adds an address to it.
  const addresses = sources.web ? (sources.addresses ?? []) : [];
  const given: Record<(typeof AI_INSTRUCTION_VARIABLES)[number], string> = { today: input.now.slice(0, 10), now: input.now };
  let asked: Record<string, unknown> = output;
  if (output.kind === "rows") {
    const properties = listProperties(db, output.databaseId);
    const columns = rowColumns(properties, output);
    if (!columns.length) throw new HttpError(400, "bad_step", t("automation.aiColumn"));
    const kinds = output.each ? kindsOf(properties, output.each) : [];
    if (output.each && !kinds.length) throw new HttpError(400, "bad_finds", t("error.routine.kinds"));
    asked = {
      kind: "rows",
      max: output.each ? Math.min(output.max, rowsEachMax(kinds.length)) : output.max,
      columns,
      databaseId: output.databaseId,
      ...(output.each ? { each: { propertyId: output.each.propertyId, kinds } } : {}),
      ...(output.rate?.overId ? { over: output.rate.overId } : {}),
      ...(output.within ? { within: output.within } : {}),
      ...(output.oneStory ? { oneStory: true } : {}),
      ...(await ratingAsked(db, input, output, given.today)),
    };
  }
  return {
    // Only the author's text, and the date: a variable that names anything else was refused, and gives nothing here.
    instructions: fillTemplate(step.instructions, given),
    today: given.today,
    data,
    rowUrl,
    // There is an address, which may not be read: the run says that it went without it. An empty cell holds nothing to miss.
    ...(written && !rowUrl ? { rowUrlLeft: true } : {}),
    ...(addresses.length ? { addresses } : {}),
    scope: {
      ...scope,
      ...(read ? { given: read } : {}),
      ...(leftOut ? { leftOut } : {}),
      ...(columnsLeft ? { columns: columnsLeft } : {}),
      ...(withheld ? { withheld } : {}),
    },
    workspace: sources.workspace,
    web: sources.web,
    domains: sources.domains,
    depth: step.depth,
    ...(sources.about ? { about: input.staysWithOwner ? "own" : "choose" } : {}),
    output: asked,
  };
}

// --- When it ends without a result ------------------------------------------------------------------------------------------

/** Ends that say nothing about the automation: the service or an administrator's limits kept it from working. */
const SKIPPED: Record<string, AutomationSkipReason> = {
  provider_unavailable: "provider_unavailable",
  runs_off: "ai_off",
  rate_limited: "provider_unavailable",
  too_fast: "provider_unavailable",
  down: "provider_unavailable",
  timeout: "provider_unavailable",
  daily_limit: "budget",
  quota_exhausted: "budget",
};
/** Ends that are nobody's fault: they are shown as errors, but don't count towards pausing the automation. */
const UNCOUNTED = new Set(["cancelled", "interrupted", "delivery_interrupted", "too_late", "gone"]);

/** What an AI run that ended without a result means for its automation's run: a skip, or an error that counts or not. */
export function aiFailure(code: string | null): { reason: AutomationSkipReason | null; counts: boolean } {
  const reason = SKIPPED[code ?? ""] ?? null;
  return { reason, counts: !reason && !UNCOUNTED.has(code ?? "") };
}

// --- What the steps after it use ----------------------------------------------------------------------------------------------

/** What an AI step worked out, and what its texts may link to. */
export interface AiOutcome {
  result: TaskResult;
  scope: SanitizeScope;
}

/** The result of an AI run as the steps use it; null when it isn't one. */
export function aiOutcome(result: unknown, appUrl: string): AiOutcome | null {
  const read = result as Partial<TaskResult> | null;
  if (!read || typeof read !== "object" || !read.output || !Array.isArray(read.sources) || !Array.isArray(read.notices)) return null;
  return { result: read as TaskResult, scope: scopeOfSources(read.sources, appUrl) };
}

/**
 * The cells of a row that an AI step worked out for a database, as text, in the order of its columns: for its owner to look at
 * before they are written. Fitted to the columns once more, as when the row is added (ai-rows.ts), so that what is shown is
 * what would be written, and all of it.
 */
export function proposedCells(
  properties: DatabaseProperty[],
  output: RowsOutput,
  row: Record<string, unknown>,
  scope: SanitizeScope,
): { property: DatabaseProperty; value: string }[] {
  const cells = cellsOf(foundColumns(properties, output), row, { sanitizer: createSanitizer(scope) }) as Record<string, CellValue>;
  // A model fills in no column that names a person or another row.
  const names: CellNames = { properties, people: {}, related: {}, rollupTargets: {} };
  return properties
    .filter((p) => p.id in cells)
    .map((property) => {
      const value = cells[property.id]!;
      // An unticked box is an answer too.
      return { property, value: typeof value === "boolean" ? t(value ? "common.yes" : "common.no") : dayOrValue(property, value, names) };
    });
}

/**
 * Why a run ends without a word when its AI step had nothing to report and is to say nothing then: the steps after it have nothing to
 * write or to tell. Null when it has something. "nothing_to_say" only when all that it was to read was there: it is a run that went
 * well. With any other reason nobody knows whether there was something, and its owner has to hear of what stays away.
 */
export function whyQuiet(step: ButtonStep | undefined, result: unknown): AutomationSkipReason | null {
  if (step?.type !== "ai" || step.output.kind !== "text") return null;
  const { output, notices, webRead } = (result ?? {}) as Partial<AiTaskResult>;
  if (output?.kind !== "text" || output.text.trim()) return null;
  const told = (...some: AiRunNotice[]) => Array.isArray(notices) && some.some((notice) => notices.includes(notice));
  // Words in a source that are addressed to an AI may be why nothing is left.
  if (told("instructions_in_sources")) return "instructions";
  if (webRead !== true && told("web_failed", "web_off")) return "no_web";
  if (told("sources_missing")) return "sources_missing";
  return told("link_not_read") ? "link_not_read" : "nothing_to_say";
}

/**
 * Whether an AI step was to add rows from the web, but its run read no page there: the search found none, or none could
 * be read, those its author named included. What it worked out all the same would come from the model's memory, or from the
 * few words the search service says of a page, which are enough for an answer that names its sources but not for rows added
 * unseen. Not when it rated the rows there already, for which it needs no page: there are no new ones in its result then.
 */
export function lacksWeb(step: ButtonStep | undefined, result: unknown): boolean {
  if (step?.type !== "ai" || step.output.kind !== "rows") return false;
  const { webRead, notices, output } = (result ?? {}) as Partial<AiTaskResult>;
  // The address of the row's own column is only missed when there was one to read, or one that might not be.
  const missed = Array.isArray(notices) && (notices.includes("web_failed") || notices.includes("web_off") || notices.includes("link_not_read"));
  if (output?.kind === "rows" && !output.rows.length && output.rated?.length) return false;
  return webRead !== true && (step.sources.web || missed);
}

/**
 * Whether all that such a run went without (lacksWeb) is the address in its row, which might not be opened: it was to
 * search no web, and nothing failed or was turned off there. That is a rule about the row, which its owner is told as such:
 * nothing on the web, and no setting, changes it.
 */
export function onlyLinkLeft(step: ButtonStep | undefined, result: unknown): boolean {
  if (step?.type !== "ai" || step.sources.web) return false;
  const { notices } = (result ?? {}) as Partial<AiTaskResult>;
  return Array.isArray(notices) && notices.includes("link_not_read") && !notices.includes("web_failed") && !notices.includes("web_off");
}

/** The gathered sources as a Markdown list of links. */
function sourceList(sources: readonly AiRunSource[], origin: string): string {
  return sources
    .flatMap((s) => {
      const to = s.type === "web" ? s.url : s.type === "page" && s.id ? `${origin}/page/${s.id}` : null;
      const label = s.title
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 200)
        .replace(/[\\[\]]/g, "\\$&");
      return to ? [`- [${label || to}](${to})`] : [];
    })
    .slice(0, MAX_SOURCES)
    .join("\n");
}

/**
 * The variables an AI step gives: {{ai.text}}, {{ai.field.<name>}}, {{ai.count}} (rows added, set as they are) and
 * {{ai.sources}}. Named values are {{ai.text}} too, as a Markdown list to read: yes and no in the author's language,
 * while {{ai.field.<name>}} gives true or false, as a checkbox column takes them.
 */
export function aiVariables({ result, scope }: AiOutcome): Record<string, string> {
  const sanitizer = createSanitizer(scope);
  const { output } = result;
  const vars: Record<string, string> = { "ai.text": "", "ai.count": "0", "ai.sources": sanitizer.text(sourceList(result.sources, scope.origin ?? "")) };
  if (output.kind === "text") vars["ai.text"] = sanitizer.text(output.text);
  if (output.kind === "fields") {
    const lines: string[] = [];
    for (const [name, value] of Object.entries(output.fields)) {
      const text = value === null ? "" : typeof value === "string" ? (sanitizer.url(value) ?? sanitizer.text(value)) : String(value);
      vars[`ai.field.${name}`] = text;
      const said = typeof value === "boolean" ? t(value ? "common.yes" : "common.no") : text;
      // The other lines of a longer value stay in its item of the list.
      if (said) lines.push(`- ${name}: ${said.replace(/\n/g, "\n  ")}`);
    }
    vars["ai.text"] = lines.join("\n");
  }
  return vars;
}

const VARIABLE = /\{\{([^{}]+)\}\}/g;
const isAi = (name: string) => /^\s*ai\./i.test(name);

/** Whether a step's text uses what the AI step worked out. */
export const holdsAi = (text: string) => [...text.matchAll(VARIABLE)].some((m) => isAi(m[1]!));

/** The variables, with those of the AI step (or others that `byAi` names) turned into something else. */
const aiAs = (vars: Record<string, string>, to: (value: string) => string, byAi = isAi) =>
  Object.fromEntries(Object.entries(vars).map(([name, value]) => [name, byAi(name) ? to(value) : value]));

const originOf = (address: string) => {
  try {
    return new URL(address).origin;
  } catch {
    return null;
  }
};

/**
 * An address written with the AI's values: they are a part of its path or its query, and never choose the server it
 * leads to. Null when the author wrote no server.
 */
export function aiAddress(text: string, vars: Record<string, string>): string | null {
  const address = fillTemplate(text, aiAs(vars, inAddress)).trim();
  const origin = originOf(address);
  return origin &&
    origin !== "null" &&
    origin ===
      originOf(
        fillTemplate(
          text,
          aiAs(vars, () => ""),
        ).trim(),
      )
    ? address
    : null;
}

/** The address for a url column: one the run gathered, or the author's with the AI's values in it; else null. */
export function aiUrlCell(text: string, vars: Record<string, string>, scope: SanitizeScope): string | null {
  return createSanitizer(scope).url(fillTemplate(text, vars)) ?? aiAddress(text, vars);
}

/**
 * A line of a Markdown document as plain text: the signs of its marks are gone, and a link is its text with its address
 * behind it, unless the text is the address.
 */
function plainLine(nodes: readonly ProseMirrorNode[] = []): string {
  const linkOf = (node: ProseMirrorNode | undefined) => node?.marks?.find((m) => m.type === "link")?.attrs?.href;
  let line = "";
  let label = "";
  for (const [i, node] of nodes.entries()) {
    const text = node.type === "hardBreak" ? "\n" : node.type === "mathInline" ? String(node.attrs?.latex ?? "") : (node.text ?? "");
    line += text;
    const href = linkOf(node);
    if (!href) continue;
    label += text;
    // A link with a bold word in it is several nodes.
    if (linkOf(nodes[i + 1]) === href) continue;
    if (label.trim() !== href) line += ` (${href})`;
    label = "";
  }
  return line;
}

/** A block of a Markdown document as plain text: a line for each paragraph, item of a list and row of a table. */
function plainBlock(node: ProseMirrorNode): string {
  const inner = node.content ?? [];
  switch (node.type) {
    case "paragraph":
    case "heading":
    case "codeBlock":
      return plainLine(inner);
    case "mathBlock":
      return String(node.attrs?.latex ?? "");
    case "image":
      return String(node.attrs?.alt ?? "");
    case "tableRow":
      return inner.map((cell) => plainBlock(cell).replace(/\s+/g, " ").trim()).join(" | ");
    case "bulletList":
    case "orderedList":
    case "taskList":
      return inner
        .map((item, i) => {
          const mark = node.type === "orderedList" ? `${Number(node.attrs?.start ?? 1) + i}. ` : node.type === "taskList" ? (item.attrs?.checked ? "[x] " : "[ ] ") : "- ";
          return mark + plainBlock(item).replace(/\n/g, `\n${" ".repeat(mark.length)}`);
        })
        .join("\n");
    default:
      return inner.map(plainBlock).filter(Boolean).join("\n");
  }
}

/** Markdown the AI wrote as the plain text of a notice, which shows its signs as they are typed. */
export function plainText(markdown: string): string {
  // An address by itself has no marks, only signs of its own ("https://example.org/_a_").
  if (/^[a-z][a-z0-9+.-]*:\/\/\S+$/i.test(markdown.trim())) return markdown;
  // Each line stays one: Markdown would join those of a paragraph.
  const lines = markdown.split("\n").map((line) => (line.trim() ? `${line.trimEnd()}  ` : ""));
  let text = "";
  let before = "";
  for (const block of parseMarkdown(lines.join("\n")).content ?? []) {
    const plain = plainBlock(block);
    if (!plain) continue;
    // An empty line between two parts, but not after a heading.
    if (text) text += before === "heading" ? "\n" : "\n\n";
    text += plain;
    before = block.type;
  }
  return text
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n");
}

/** What a text says: without spaces and the signs Markdown is written with. Not without "~", as a struck text says something else. */
const said = (text: string) => text.replace(/[\s\\`*_#>|$\-+:.[\]()]/g, "");

/**
 * Markdown the AI wrote, as plain text for somebody to approve. Reading Markdown leaves things out without a word: the cells a
 * row has more than its table, what stands beside the marks of code. A text that would lose any of what it says is shown as it
 * was written.
 */
export function plainOrWritten(markdown: string): string {
  const plain = plainText(markdown);
  return said(plain) === said(markdown) ? plain : markdown;
}

/** The variables for a notice: what the AI wrote is Markdown, and a notice is plain text. */
export const noticeVariables = (vars: Record<string, string>) => aiAs(vars, plainText);

/** A link or an image that ends before a text does. */
const CLOSED_LINK = /!?\[[^[\]]*\]\([^()]*\)/g;
/** A link definition that a text ends in: its address may be on the next line. */
const OPEN_DEFINITION = /(?:^|\n)[ \t>]*\[(?:\\[\s\S]|[^[\]\\]){1,999}\]:(?:[ \t]*\n)?[^\n]*$/;

/**
 * Whether what comes after a text would be inside an address begun in it: a link's, or anything else's (an image, a
 * tag, a link definition). An address may go on after a line break, but not after an empty line.
 */
function addressAfter(before: string): "link" | "other" | null {
  const text = before.split(/\n\s*\n/).at(-1)!;
  const open = text.lastIndexOf("](");
  if (open >= 0) {
    let depth = 1;
    for (const c of text.slice(open + 2)) {
      if (c === "(") depth++;
      else if (c === ")" && --depth === 0) break;
    }
    if (depth > 0) return text.slice(0, open).replace(CLOSED_LINK, "").includes("![") ? "other" : "link";
  }
  return endsInTag(text) || OPEN_DEFINITION.test(text) ? "other" : null;
}

/**
 * Markdown written with the AI's values. Each was made safe on its own; here, one put inside an address (a link or an
 * image the author began) is only a part of it, unless the run gathered that address and it is a link's. Should the
 * whole still hold more links, images or tags than the author's text does, should one of the row's values begin an
 * address that the AI's would go on with, or should the page lead to an address that is neither the author's nor one the
 * run gathered, it is made safe as a whole. `titles`: other variables that hold what the AI wrote, in lower case.
 */
export function aiMarkdown(text: string, vars: Record<string, string>, scope: SanitizeScope, titles: readonly string[] = []): string {
  const sanitizer = createSanitizer(scope);
  const byAi = (name: string) => isAi(name) || titles.includes(name.trim().toLowerCase());
  const withoutAi = aiAs(vars, () => "", byAi);
  // The text up to the variable read, with the other values in it.
  let before = "";
  let read = 0;
  let begunByValue = false;
  const placed = text.replace(VARIABLE, (all: string, name: string, at: number) => {
    if (!byAi(name)) return all;
    before += fillTemplate(text.slice(read, at), withoutAi);
    read = at;
    const place = addressAfter(text.slice(0, at));
    const filledPlace = addressAfter(before);
    if (!place) {
      if (filledPlace) begunByValue = true;
      return all;
    }
    const value = fillTemplate(all, vars).trim();
    const gathered = place === "link" && filledPlace !== "other" ? sanitizer.url(value) : null;
    return gathered ? gathered.replace(/[(){}<>\\]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`) : inAddress(value);
  });
  const filled = fillTemplate(placed, vars);
  const whole = createSanitizer(scope);
  const safe = whole.text(filled);
  const own = createSanitizer(scope);
  own.text(fillTemplate(placed, withoutAi));
  if (begunByValue || (["images", "links", "html"] as const).some((kind) => whole.removed[kind] > own.removed[kind])) return safe;
  // With no more links than before, one of them may be another: a value can end the author's link early, with an address of
  // its own. So the text is read as the page will read it. The author's addresses are those it has around an empty value, or
  // around a word.
  const { links, images } = leadsTo(filled);
  const theirs = [withoutAi, aiAs(vars, () => "x", byAi)].map((values) => leadsTo(fillTemplate(placed, values)));
  const loads = (address: string) => theirs.some((own) => own.images.has(address));
  const leads = (address: string) => loads(address) || sanitizer.allows(address) || theirs.some((own) => own.links.has(address));
  return [...images].every(loads) && [...links].every(leads) ? filled : safe;
}
