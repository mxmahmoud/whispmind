import { describeImportedViews, markImportedViewReviewed } from "../notion/view-diagnostics.js";
import { parseSliceRequest, sliceLinkedView } from "../view-slice.js";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  createDatabaseInput,
  editRowsInput,
  initialDatabaseView,
  createPropertyInput,
  duplicatePropertyInput,
  COMPUTED_TYPES,
  PEOPLE_TYPES,
  PERSON_CELL_MAX,
  listText,
  rowInput,
  rowsEditModes,
  moveRowInput,
  updatePropertyInput,
  updateViewInput,
  createViewInput,
  renameFormulaReference,
  atLeast,
  type CellValue,
  type DatabaseProperty,
  type DatabaseSummary,
  type PropertyConfig,
  type PropertyType,
  mergeViewConfig,
  isRelationIdentityOperator,
  filterGroupLeaves,
  isFilterGroup,
  mapFilterGroup,
  searchRows,
  VALUELESS_OPERATORS,
  type FilterGroup,
  type ViewFilter,
  LIST_ROLLUP_FUNCTIONS,
  type RollupFunction,
  hasRelationIdentityFilters,
  viewFilterSchema,
  uniqueConstraintsInputSchema,
  viewSortSchema,
  hasOptions,
  isSingleOption,
  isTimeZone,
  normalizeOptions,
  optionsInOrder,
  OPTIONS_MAX,
  propertyConfigSchema,
  type SelectOption,
  withNewOption,
  withChangedOption,
  fromOlderPage,
  viewOwnerSchema,
  bodyPreviewOf,
  BODY_PREVIEW_BATCH,
  BODY_PREVIEW_DEFAULT_BLOCKS,
  BODY_PREVIEW_MAX_BLOCKS,
  type DatabaseData,
  type RowBodyPreview,
  type ViewOwner,
  CALC_FUNCTIONS,
  columnCalc,
  columnDefault,
  columnDefaultCell,
  daysBetween,
  dayIn,
  ROWS_AT_ONCE_MAX,
  sameCell,
  type PropertyTried,
  applyRowTemplateInput,
  type RowTemplateApplied,
  type RowsEdited,
} from "@whispmind/shared";
import { and, eq, inArray, isNull, max, sql } from "drizzle-orm";
import { attachments, databaseProperties, databaseViews, pages } from "../db/schema.js";
import { HttpError, isDryRun, notFound, parseBody, requireUser } from "../http.js";
import { CAN_CREATE_ROOT_PAGES, getPageRole, pageReader, requirePageRole, requireWorkspaceRole } from "../permissions.js";
import { getPageMeta, letGoOfOtherSpaces, listDescendants, nextPosition, rowOf } from "../pages.js";
import { copyTree, copyTreeCounted, keepsNotifySteps, tellMentioned, templateOutsiders, withoutNotifySteps } from "../templates.js";
import { readContent, writeContent } from "../collab.js";
import { pageBlocks } from "../dashboard-blocks.js";
import { validateBodyPreview, validateRowLimit, validatePreviewSelection, withOptionIds } from "../view-settings.js";
import { findSessionUser, LEGACY_SESSION_COOKIE, SESSION_COOKIE } from "../auth/sessions.js";
import { guestForbidden, guestsAllowed, isGuest } from "../guests.js";
import { fileGallery, galleryPreviewManifest, selectGalleryPreview } from "../gallery-previews.js";
import { sendGalleryPreview } from "../attachments.js";
import { recordAgentVersion } from "../history.js";
import { limitRemindersIn } from "../reminders.js";
import { canReadSynced, inlineSyncedBlocks } from "../synced-blocks.js";
import { parseSentMarkdown, readSentContent } from "../markdown-in.js";
import { buttonsIn, checkButtons, sameSteps } from "../step-targets.js";
import {
  collectPeople,
  readFileProperties,
  convertColumn,
  assignUniqueIds,
  createDatabase,
  defaultConfig,
  checkFormula,
  enrichRows,
  listProperties,
  listRowPages,
  listTrashedRowPages,
  getRowPage,
  fileEntries,
  findView,
  viewScope,
  listRowTemplates,
  loadDatabase,
  syncTwin,
  toRow,
  validateValues,
  unknownColumn,
  canReadAs,
  applyColumnCovers,
  onlyCoverColumn,
  databaseVersion,
  validateIdentityConfig,
  listViews,
} from "../databases.js";
import type { PageRole } from "@whispmind/shared";
import type { Db, DbLike } from "../db/index.js";
import { decode } from "../ai-web.js";
import { fileStore } from "../files.js";
import { fromHeaders, IMPORT_MAX_BYTES, IMPORT_MAX_ROWS, parseCsv, planImport } from "../import.js";
import { t } from "@whispmind/shared";
import { noteOrigin, noteOutside } from "../ai-outside.js";
import { cellsChanged, expectedCells } from "../ai-undo.js";
import { fromAutomation, removedRows, rowSnapshot, serverTimeZone } from "../automations.js";
import { changeOrigin } from "../origin.js";
import { noteOwnImport, saysOwn } from "./own-words.js";
import { checkNotifyColumns, checkNotifySteps } from "../buttons.js";
import { isOtherSide, relationTargetRole, typeChangeRefusal } from "../column-rules.js";
import { assertUnlocked } from "../locks.js";
import { afterRoleLinks, cellsToFill, editRows, formerCell, givenCell, writeCells, type NextCell } from "../row-cells.js";
import { checkRoleLinks, roleTwin, setStructure, structureColumnsToGo } from "../subitems.js";
import { recordActivity } from "../api-tokens.js";
import { aggregateRows, cursorStart, encodeCursor, projectColumns } from "../query-extras.js";
import { badCalculation, calculate, findProperty, matchingRows, offeredCalcs } from "../query-rows.js";
import { assertConfirmed, assertRemovable, assertStructureRemovable, isHeld, removalGuard } from "../property-guard.js";
import { applyConversion, dryRunConversion, findOption, formerNames, mergeOptions, renameStepReferences, restoreSnapshot } from "../property-conversion.js";
import { assertNotConstrained, assertUnique, assertUniqueAfterImport, findRowsByKey, listUniqueConstraints, setUniqueConstraints } from "../unique-constraints.js";
import { receiptContract } from "../bulk-lifecycle.js";
import { knownUserIds, peopleInReach, personFinder } from "../users.js";
import { bulkIcon, bulkOperation, bulkValues, itemLimitError, issuanceRequest, operationId as operationIdentity, normalizeOperationId, revision, type BulkOperation, type BulkResult } from "../bulk-row-contract.js";
import { sendDatabaseExport, sendDatabaseRows } from "../database-transfer.js";
import { noteWordsOfRows, showsDatabase, simpleTable } from "../simple-table.js";
import { imageImportInput, importCaller, importImages, oneCallAtATime, pageCoversInput, setPageCovers } from "../image-import.js";
import { getInstanceSettings } from "../settings.js";
import { callerSignal, isInternal, writeCheck } from "../internal.js";
import { audit } from "../audit.js";
import { completeReceipt, digest, findReceipt, markConflict, markCore, priorResult, reserveReceipt, rowRevision, type ReceiptKey } from "../bulk-row-receipts.js";

export { attachmentHeader } from "../http.js";

function requireDatabase(db: Db, userId: string, id: string, min: PageRole, opts: { structure?: boolean; shownTo?: FastifyRequest } = {}) {
  const access = requirePageRole(db, userId, id, min, { shownTo: opts.shownTo });
  if (access.page.kind !== "database") throw notFound();
  // Columns, views and row templates of a locked database stay as they are (its rows can still be filled in).
  if (opts.structure) assertUnlocked(access.page);
  return access;
}

/** The linked view a view belongs to, if any. */
const ownerOf = (v: { ownerPageId: string | null; ownerBlockId: string | null } | undefined): ViewOwner | null =>
  v?.ownerPageId && v.ownerBlockId ? { pageId: v.ownerPageId, blockId: v.ownerBlockId } : null;

/**
 * Who may change views: the database's editors; for a linked view, also the editors of the page showing it, as long as
 * they can read the database (filtering rows one can read changes nothing for others).
 */
function requireViewEditor(db: Db, userId: string, databaseId: string, owner: ViewOwner | null) {
  if (!owner) return requireDatabase(db, userId, databaseId, "editor", { structure: true });
  const access = requireDatabase(db, userId, databaseId, "viewer");
  // They belong to the page showing them: its lock counts, not the database's.
  const host = atLeast(access.role, "editor") ? requirePageRole(db, userId, owner.pageId, "viewer") : requirePageRole(db, userId, owner.pageId, "editor");
  assertUnlocked(host.page);
  return access;
}

function requireRow(db: Db, userId: string, databaseId: string, rowId: string, min: PageRole) {
  const access = requirePageRole(db, userId, rowId, min);
  if (access.page.kind !== "row" || access.page.parentId !== databaseId) throw notFound();
  return access;
}

/** Checks the settings of a rollup against the columns of its database. */
/**
 * A rollup's settings: its relation, a target that is not a relation, a function that suits the target, a filter and a
 * date property of the related database, and no loop of rollups reading each other (`self` is the rollup being saved).
 */
function checkRollupConfig(db: Db, properties: DatabaseProperty[], config: PropertyConfig, self?: { id: string; name: string }) {
  const bad = (message: string) => new HttpError(400, "bad_rollup", message);
  if (!config.relationPropertyId) return;
  const relation = properties.find((p) => p.id === config.relationPropertyId);
  if (relation?.type !== "relation") throw bad(t("error.rollupRelation"));
  const related = listProperties(db, relation.config.databaseId!);
  const fn = config.rollupFunction as RollupFunction | undefined;
  if (config.targetPropertyId) {
    const target = related.find((p) => p.id === config.targetPropertyId);
    if (!target || target.type === "relation") throw bad(t("error.rollupProperty"));
    if (target.type === "rollup") {
      if (fn && (LIST_ROLLUP_FUNCTIONS as readonly string[]).includes(fn)) throw bad(t("error.rollupOfRollupList"));
      // Follow the rollups this one reads; coming back to it is a loop.
      const names = [self?.name ?? "", target.name];
      let current = target;
      let props = related;
      for (let hops = 0; current.type === "rollup"; hops++) {
        if (self && current.id === self.id) throw bad(t("error.rollupCycle", { names: listText(names.slice(0, -1).map((n) => `“${n}”`)) }));
        if (hops > 8) throw bad(t("error.rollupTooDeep"));
        const rel = props.find((p) => p.id === current.config.relationPropertyId && p.type === "relation");
        if (!rel?.config.databaseId) break;
        props = listProperties(db, rel.config.databaseId);
        const next = props.find((p) => p.id === current.config.targetPropertyId);
        if (!next) break;
        names.push(next.name);
        current = next;
      }
    }
  }
  if (fn === "latest_value" || fn === "earliest_value") {
    const date = related.find((p) => p.id === config.rollupDateProperty);
    if (!date || !["date", "created_time", "last_edited_time", "formula", "rollup"].includes(date.type)) throw bad(t("error.rollupDateProperty"));
  }
  if (config.rollupFilter) {
    const group: FilterGroup = isFilterGroup(config.rollupFilter) ? config.rollupFilter : { mode: "and", children: [config.rollupFilter] };
    for (const leaf of filterGroupLeaves(group)) {
      if (isRelationIdentityOperator(leaf.operator) || !related.some((p) => p.id === leaf.propertyId)) throw bad(t("error.rollupFilter"));
    }
    // Options may be named like in the query API: the filter keeps their ids, and a name that matches nothing is refused.
    const named = (leaf: ViewFilter): ViewFilter => {
      const prop = related.find((p) => p.id === leaf.propertyId);
      if (!prop || typeof leaf.value !== "string" || leaf.value === "" || !["select", "status", "multi_select"].includes(prop.type) || VALUELESS_OPERATORS.includes(leaf.operator)) return leaf;
      const { option, ambiguous } = findOption(prop.config.options ?? [], leaf.value);
      if (ambiguous) throw bad(t("error.rollupFilterOptionAmbiguous", { property: prop.name, value: leaf.value }));
      if (!option) throw bad(t("error.rollupFilterOption", { property: prop.name, value: leaf.value }));
      return { ...leaf, value: option.id };
    };
    config.rollupFilter = isFilterGroup(config.rollupFilter) ? mapFilterGroup(config.rollupFilter, named) : named(config.rollupFilter);
  }
}

/** What cells are expected to hold (expectedCells), with columns and options by id. Only of columns that hold a value of their own. */
function expectedByIds(properties: DatabaseProperty[], expected: NonNullable<z.infer<typeof expectedCells>>, person: (named: string) => string, files: (value: unknown) => unknown): typeof expected {
  return Object.fromEntries(
    Object.entries(expected).map(([key, was]) => {
      const [[id, value]] = Object.entries(valuesByIds(properties, Object.fromEntries([[key, was.value]]), person)) as [[string, unknown]];
      const prop = properties.find((p) => p.id === id);
      if (!prop) throw new HttpError(400, "unknown_property", t("error.unknownProperty"));
      if (COMPUTED_TYPES.includes(prop.type)) throw new HttpError(400, "computed_property", t("error.computedProperty", { name: prop.name }));
      return [id, { ...was, value: prop.type === "file" ? files(value) : value }];
    }),
  );
}

/** Cell values keyed by column names, with the names of options and people, as scripts write them, turned into ids. `person`: personFinder. */
function valuesByIds(properties: DatabaseProperty[], values: Record<string, unknown>, person: (named: string) => string): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => {
      const prop = findProperty(properties, key);
      // Unknown keys pass through: validateValues refuses them (400 unknown_property).
      if (!prop) return [key, value];
      if (prop.type === "person") {
        const named = typeof value === "string" && value ? [value] : value;
        return [prop.id, Array.isArray(named) ? named.slice(0, PERSON_CELL_MAX + 1).map((one) => (typeof one === "string" ? person(one) : one)) : named];
      }
      const option = (v: unknown) =>
        typeof v === "string" ? (prop.config.options?.find((o) => o.id === v) ?? prop.config.options?.find((o) => o.name.toLowerCase() === v.toLowerCase()))?.id ?? v : v;
      return [prop.id, isSingleOption(prop.type) ? option(value) : prop.type === "multi_select" && Array.isArray(value) ? value.map(option) : value];
    }),
  );
}

/**
 * What the cells that a request names held before it changed them, in the form that `values` takes and under the names it used: sent back,
 * they go back to that. Those that hold what they held are left out. People, rows and files by id, as a name may be somebody else's too.
 * A linked row that is in the trash isn't named, and no cell would take it back.
 */
function previousCells(db: Db, properties: DatabaseProperty[], named: readonly string[], before: Record<string, unknown>, after: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    named.flatMap((key): [string, unknown][] => {
      const prop = findProperty(properties, key);
      if (!prop || sameCell(before[prop.id], after[prop.id])) return [];
      let was = before[prop.id] ?? null;
      if (prop.type === "relation" && Array.isArray(was)) {
        const there = new Set(listRowPages(db, prop.config.databaseId ?? "", inArray(pages.id, was as string[])).map(({ id }) => id));
        was = (was as string[]).filter((id) => there.has(id));
      }
      const options = prop.config.options ?? [];
      const option = (id: string) => {
        const name = options.find((o) => o.id === id)?.name;
        return name && options.filter((o) => o.name.toLowerCase() === name.toLowerCase()).length === 1 ? name : id;
      };
      if (was === null || (Array.isArray(was) && !was.length)) return [[key, null]];
      const written = isSingleOption(prop.type) ? option(String(was)) : prop.type === "multi_select" ? (was as string[]).map(option) : prop.type === "file" ? (was as { id: string }[]).map((f) => f.id) : was;
      return [[key, written]];
    }),
  );
}

const queryInput = z.object({
  viewId: z.string().min(1).optional(),
  filters: z.array(viewFilterSchema.extend({ propertyId: z.string().min(1).max(200) })).max(50).optional(),
  filterMode: z.enum(["and", "or"]).optional(),
  sorts: z.array(viewSortSchema.extend({ propertyId: z.string().min(1).max(200) })).max(20).optional(),
  limit: z.number().int().min(1).max(1000).default(100),
  cursor: z.string().regex(/^(\d+|k1\.[A-Za-z0-9_-]{1,200})$/).optional(),
  includeRowRevision: z.boolean().optional(),
  includeFileProperties: z.boolean().optional(),
  columns: z.array(z.string().min(1).max(200)).min(1).max(100).optional(),
  /** Words to find in the rows the filters keep, as the search box of a view. */
  search: z.string().max(200).optional(),
  groupBy: z.string().min(1).max(200).optional(),
  /** One calculation over all the filtered rows, as a table's column calculation: answers `{ total, calc }`, no rows. */
  calc: z.object({ propertyId: z.string().min(1).max(200).nullable().default(null), fn: z.enum(CALC_FUNCTIONS) }).optional(),
  /** 1–5 column calculations over the filtered rows: per group with `groupBy`, and in total over the distinct rows. */
  measures: z.array(z.object({ propertyId: z.string().min(1).max(200), fn: z.enum(CALC_FUNCTIONS) }).strict()).min(1).max(5).optional(),
});

/**
 * The day a new row is added on, which its columns' default dates count from: the caller's own (`hint`, in their time
 * zone) when it is within a day of the date in UTC, as every time zone's is; otherwise the server's.
 */
function rowDay(hint: string | undefined, now = new Date()): string {
  if (hint && Math.abs(daysBetween(now.toISOString().slice(0, 10), hint)) <= 1) return hint;
  return dayIn(now, serverTimeZone());
}

/** Takes back what was written only to be tried. */
class OnlyTried extends Error {}

/** Runs a change, or with `dry` only tries it: every check and every write is done as for real, and then taken back. */
function triedOr<T>(dry: boolean, change: () => T): T | null {
  try {
    return change();
  } catch (err) {
    if (dry && err instanceof OnlyTried) return null;
    throw err;
  }
}

/** What one call copies of a template into several rows at most, all together: each of them gets the pages below it and its files. */
export const TEMPLATE_COPIES = { pages: 1000, bytes: 1024 * 1024 * 1024 };
const nextTurn = () => new Promise<void>((resolve) => setImmediate(resolve));

/** The largest change of several rows: to go back, it names what a thousand cells held, and long texts may be among it. */
const ROWS_EDIT_BYTES = 32 * 1024 * 1024;

/** Whether a column is one of those a unique constraint of its database reads. */
const constrained = (db: DbLike, databaseId: string, propertyId: string) =>
  listUniqueConstraints(db, databaseId).some((c) => c.propertyIds.includes(propertyId));

/**
 * The cells a new row gets from its columns' default values: those of the columns neither the request names (a null
 * it gives stays empty) nor the row template fills. A column that must stay unique gives none.
 */
function defaultCells(
  db: DbLike,
  databaseId: string,
  properties: DatabaseProperty[],
  given: Record<string, CellValue>,
  template: Record<string, unknown>,
  ctx: { userId: string; today: string },
): Record<string, CellValue> {
  const cells: Record<string, CellValue> = {};
  let unique: Set<string> | undefined;
  for (const p of properties) {
    if (p.id in given || (template[p.id] !== undefined && template[p.id] !== null)) continue;
    const value = columnDefaultCell(p, ctx);
    if (value === undefined) continue;
    unique ??= new Set(listUniqueConstraints(db, databaseId).flatMap((c) => c.propertyIds));
    if (!unique.has(p.id)) cells[p.id] = value;
  }
  return cells;
}

/** A column's settings with what the column is for; an empty text is none. */
function withDescription(config: PropertyConfig, description: string): PropertyConfig {
  const { description: _old, ...rest } = config;
  return description ? { ...rest, description } : rest;
}

/** Whether a default value asked for is none: absent, null, an empty text or an empty list. */
const noDefault = (value: unknown) => value === undefined || value === null || value === "" || (Array.isArray(value) && !value.length);

/**
 * Settles the default value in a column's new settings (`config`, changed in place). Options the same change removes
 * drop out of it, as they do out of the cells; an empty one is none. A default given anew must fit the column (400
 * bad_default), which must not have to stay unique (400 default_unique). One kept as it was stored is dropped instead
 * when it no longer fits (its option merged into another, say) or the column must stay unique (both written by an
 * imported file), so that it never blocks other changes. `prop.config`: the column's settings until now, if it exists.
 */
function settleDefault(db: DbLike, databaseId: string, prop: Pick<DatabaseProperty, "name" | "type"> & { id?: string; config?: PropertyConfig }, config: PropertyConfig) {
  const asked = config.default;
  delete config.default;
  if (asked === undefined || asked === null) return;
  const kept = new Set((config.options ?? []).map((o) => o.id));
  const removed = (id: string) => !kept.has(id) && !!prop.config?.options?.some((o) => o.id === id);
  if (hasOptions(prop.type) && typeof asked === "string" && removed(asked)) return;
  const value = Array.isArray(asked) ? asked.filter((id) => !removed(id)) : asked;
  if (noDefault(value)) return;
  const stored = isDeepStrictEqual(asked, prop.config?.default);
  const fit = columnDefault({ type: prop.type, config: { ...config, default: value } });
  if (fit === null) {
    if (stored) return;
    throw new HttpError(400, "bad_default", t("error.badDefault", { name: prop.name }));
  }
  if (prop.id && constrained(db, databaseId, prop.id)) {
    if (stored) return;
    throw new HttpError(400, "default_unique", t("error.defaultUnique", { name: prop.name }));
  }
  config.default = fit;
}

export const databaseRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;
  /** Whether a user can see a row (to name it when a write is refused for repeating its value). */
  const visibleRow = (userId: string, databaseId: string) => (rowId: string) => canReadAs(db, userId).children?.(databaseId, [rowId])?.has(rowId) ?? false;

  // A proof is tied to the current native session, not a reusable credential or a storage URL.
  const previewSession = (req: FastifyRequest) => {
    const token = req.cookies[SESSION_COOKIE] ?? req.cookies[LEGACY_SESSION_COOKIE];
    if (!req.user || req.headers.authorization !== undefined || req.tokenScope || !token) return null;
    const user = findSessionUser(db, token);
    if (!user || user.id !== req.user.id || (isGuest(user) && !guestsAllowed(db))) return null;
    return { accountId: user.id, sessionEpoch: createHmac("sha256", app.config.appSecret).update("gallery-preview:" + token).digest("base64url") };
  };
  const liveOwner = (userId: string, databaseId: string, owner: ViewOwner) => {
    const host = requirePageRole(db, userId, owner.pageId, "viewer");
    if (host.page.kind === "database" || host.page.kind === "block") throw notFound();
    const matches = pageBlocks(readContent(app.collab, db, owner.pageId)).filter(({ node }) =>
      node.type === "databaseBlock" && node.attrs?.linked === true && node.attrs?.linkId === owner.blockId);
    if (matches.length !== 1 || matches[0]!.node.attrs?.pageId !== databaseId) throw notFound();
  };
  const lifecycle = () => {
    if (!app.bulkLifecycle) throw new HttpError(409, "bulk_admission_closed", "Bulk admission is closed.");
    return app.bulkLifecycle;
  };

  /** Relation cells being written need access to the related database (edit access when it is two-way). */
  const checkRelationAccess = (userId: string, properties: DatabaseProperty[], values: Record<string, unknown>) => {
    for (const p of properties) {
      if (p.type !== "relation" || !(p.id in values) || !p.config.databaseId) continue;
      requireDatabase(db, userId, p.config.databaseId, p.config.twinPropertyId ? "editor" : "viewer");
    }
  };

  /**
   * Cells that a copied row brings along (`cells`, changed in place): a two-way link into a database that the person can't edit
   * goes, as it would change the linked rows there, which writing the cell themselves is refused for (checkRelationAccess).
   * Returns the columns that had such links. A database in the trash may come back, and counts as it did before.
   */
  const dropLinksElsewhere = (userId: string, properties: DatabaseProperty[], cells: Record<string, unknown>): DatabaseProperty[] => {
    const gone = properties.filter(
      (p) =>
        p.type === "relation" && p.id in cells && p.config.twinPropertyId && p.config.databaseId &&
        !atLeast(getPageRole(db, userId, p.config.databaseId, { includeTrashed: true }), relationTargetRole(true)),
    );
    const linked = gone.filter((p) => (cells[p.id] as unknown[] | null)?.length);
    for (const p of gone) delete cells[p.id];
    return linked;
  };

  /** Who links rows with this request, for the rows on the other side of a two-way relation (syncTwin); null for a routine. */
  const whose = (req: FastifyRequest) => (fromAutomation(req) ? null : requireUser(req).id);
  /** Who writes cells with this request (writeCells). */
  const writer = (req: FastifyRequest) => ({ userId: requireUser(req).id, routine: fromAutomation(req) });
  /** Whether a page of the app in somebody's browser sent this, and not a program with a token or the server itself. */
  const sentByPage = (req: FastifyRequest) => !req.tokenScope && !isInternal(req.headers);

  /** A row as the client shows it, with the relation titles it references. */
  const rowResponse = (userId: string, databaseId: string, rowId: string) => {
    const properties = listProperties(db, databaseId);
    // Read on its own: listRowPages leaves out row templates, which are edited like rows.
    const row = toRow(db.select().from(pages).where(eq(pages.id, rowId)).get()!, properties);
    applyColumnCovers(db, properties, [row]);
    const { related, rollupTargets } = enrichRows(db, properties, [row], canReadAs(db, userId));
    // Names of the people in its cells: someone just added would otherwise show without a name until a reload.
    return { row, related, people: collectPeople(db, properties, [row], rollupTargets) };
  };

  // Opt-in bulk receipts use exactly the native route's authentication, rate limit and validation.
  function bulkRequest(req: FastifyRequest, kind: "create" | "update"): BulkOperation | undefined {
    const body = req.body as { bulkOperation?: unknown; values?: unknown; markdown?: unknown } | null;
    if (body?.bulkOperation === undefined) return undefined;
    if (!req.tokenScope) throw new HttpError(403, "bulk_token_required", "Bulk operations require a write token.");
    const allowed = kind === "create" ? ["values", "icon", "markdown", "today", "bulkOperation"] : ["values", "icon", "bulkOperation"];
    if (Object.keys(body).some(k => !allowed.includes(k))) throw new HttpError(400, "invalid_bulk_input", "Unexpected bulk item field.");
    if (typeof body.bulkOperation === "object" && body.bulkOperation !== null && "operationId" in body.bulkOperation
        && !operationIdentity.safeParse(body.bulkOperation.operationId).success) {
      throw new HttpError(400, "invalid_operation_identity", "Invalid operation identity encoding.");
    }
    const operation = parseBody(bulkOperation, body.bulkOperation);
    const values = parseBody(bulkValues, body.values);
    if (kind === "create" && (operation.expectedRevision !== undefined || operation.conflictPolicy !== undefined)) {
      throw new HttpError(400, "invalid_bulk_guard", "Creation does not accept a revision guard.");
    }
    if (kind === "update" && ((operation.conflictPolicy === "unconditional_patch") !== (operation.expectedRevision === undefined))) {
      throw new HttpError(400, "invalid_bulk_guard", "Use a revision or explicitly request unconditional_patch.");
    }
    if (body.markdown !== undefined && typeof body.markdown !== "string") throw new HttpError(400, "invalid_input", "Invalid Markdown.");
    const bounded = { values, ...operation, ...(typeof body.markdown === "string" ? { markdown: body.markdown } : {}) };
    const err = itemLimitError(bounded);
    if (err) throw new HttpError(400, err, "Bulk item limit exceeded.");
    return { ...operation, operationId: normalizeOperationId(operation.operationId) };
  }

  function assertUnambiguousValues(properties: DatabaseProperty[], values: Record<string, unknown>) {
    const seen = new Set<string>();
    for (const key of Object.keys(values)) {
      const byId = properties.find(p => p.id === key);
      const matches = byId ? [byId] : properties.filter(p => p.name.toLowerCase() === key.toLowerCase());
      if (matches.length > 1 || (matches[0] && seen.has(matches[0].id))) {
        throw new HttpError(400, "ambiguous_property", "Use one stable property ID per cell.");
      }
      if (matches[0]) seen.add(matches[0].id);
    }
  }

  // Never disclose a stored row identity that is no longer visible in this database.
  function receiptVisibility(userId: string, databaseId: string, rowId: string): boolean {
    const row = db.select({ id: pages.id }).from(pages).where(eq(pages.id, rowId)).get();
    if (!row) return false;
    const access = requireRow(db, userId, databaseId, rowId, "viewer");
    if (access.page.template) throw notFound();
    return true;
  }

  const bulkResponse = (result: BulkResult) => ({ ...(result.rowId ? { row: { id: result.rowId } } : {}), bulkReceipt: result });

  // Databases the user can link to from a relation.
  app.get<{ Querystring: { includeBulkContract?: string } }>("/", async (req, reply) => {
    const user = requireUser(req);
    const reader = pageReader(db, user.id);
    const list: DatabaseSummary[] = db
      .select({
        id: pages.id,
        title: pages.title,
        icon: pages.icon,
        workspaceId: pages.workspaceId,
      })
      .from(pages)
      .where(and(eq(pages.kind, "database"), isNull(pages.deletedAt)))
      .all()
      .filter((d) => atLeast(reader.role(d.id), "viewer"));
    if (req.query.includeBulkContract === "true") {
      reply.header("Cache-Control", "no-store");
      return { databases: list, bulkContract: app.bulkLifecycle?.contract() ?? receiptContract("closed") };
    }
    // Whether columns for a place can be made, for who wants to know before making a database with one.
    return { databases: list, placeColumns: !!app.plugins.propertyType("map", "place") };
  });

  app.post<{ Params: { id: string } }>("/:id/bulk-operation-ids", async (req) => {
    const user = requireUser(req);
    if (!req.tokenScope || req.tokenScope.readOnly) throw new HttpError(403, "bulk_token_required", "Issuance requires a scoped write token.");
    const { targets } = parseBody(issuanceRequest, req.body);
    for (const target of targets) {
      if (target.kind === "create") requireDatabase(db, user.id, req.params.id, "editor");
      else {
        const { page } = requireRow(db, user.id, req.params.id, target.rowId, "editor");
        if (page.template) throw notFound();
      }
    }
    return lifecycle().issue({ userId: user.id, databaseId: req.params.id }, targets);
  });

  app.get<{ Params: { id: string } }>("/:id/bulk-receipt-capacity", async (req, reply) => {
    const user = requireUser(req);
    requireDatabase(db, user.id, req.params.id, "viewer");
    reply.header("Cache-Control", "no-store");
    return lifecycle().preview({ userId: user.id, databaseId: req.params.id });
  });

  app.post("/", async (req) => {
    const user = requireUser(req);
    const input = parseBody(createDatabaseInput, req.body);
    if (input.parentId) {
      const { page: parent } = requirePageRole(db, user.id, input.parentId, "editor");
      if (parent.workspaceId !== input.workspaceId) throw notFound();
      if (parent.kind === "database") throw new HttpError(400, "database_parent", t("error.databaseInDatabase"));
    } else {
      requireWorkspaceRole(db, user.id, input.workspaceId, CAN_CREATE_ROOT_PAGES);
    }
    const id = createDatabase(db, {
      ...input,
      position: nextPosition(db, input.workspaceId, input.parentId),
      userId: user.id,
      fullWidth: user.fullWidthPages,
    });
    const { page, role } = requireDatabase(db, user.id, id, "viewer");
    // Rows added another way (synced from a device, moved in…) get their number when the database is read.
    assignUniqueIds(db, page.id);
    return { database: loadDatabase(db, page, role, canReadAs(db, user.id)) };
  });

  // `page` and `block`: shown in a linked view, with that block's own views.
  // With `view` and `shown` too (and the reader's `tz`): only the first rows of that linked view, if it can be sliced.
  app.get<{ Params: { id: string }; Querystring: { page?: string; block?: string; importDiagnostics?: string; view?: string; shown?: string; tz?: string } }>("/:id", async (req, reply) => {
    const user = requireUser(req);
    const { page, role } = requireDatabase(db, user.id, req.params.id, "viewer", { shownTo: req });
    const canRead = canReadAs(db, user.id);
    let linked: DatabaseData["linked"];
    if (req.query.page && req.query.block) {
      const owner = parseBody(viewOwnerSchema, { pageId: req.query.page, blockId: req.query.block });
      const host = requirePageRole(db, user.id, owner.pageId, "viewer");
      linked = { ...owner, canEditViews: (atLeast(role, "editor") || atLeast(host.role, "editor")) && !host.page.locked };
    }
    // The app asks again every few seconds: answered "not modified" in a few queries while nothing changed.
    let version = databaseVersion(db, page, role, canRead);
    const currentViews = listViews(db, page.id, linked);
    const slice = linked ? parseSliceRequest(req.query) : null;
    // The same answer whether the app names the view it opens first or leaves it to the server.
    if (slice) slice.view = initialDatabaseView(currentViews, slice.view)?.id ?? slice.view;
    if (linked) version = `${version.slice(0, -1)}:${createHash("sha1").update(JSON.stringify([linked, slice])).digest("base64url").slice(0, 10)}"`;
    reply.header("etag", version).header("cache-control", "private, no-cache");
    // Identity evidence is permission-sensitive. Do not serve a cached 304 on this path,
    // including the initial linked clone of an ordinary view.
    const identity = currentViews.some(v => hasRelationIdentityFilters(v.config)) ||
      (!!linked && !currentViews.length && listViews(db, page.id).some(v => hasRelationIdentityFilters(v.config)));
    const session = previewSession(req);
    const fileMode = !!session && (currentViews.some(fileGallery) ||
      (!!linked && !currentViews.length && listViews(db, page.id).slice(0, 1).some(fileGallery)));
    const imported = currentViews.some(v => v.importState !== undefined) || (!!linked && !currentViews.length && listViews(db, page.id).some(v => v.importState !== undefined));
    if (!identity && !fileMode && !imported && req.query.importDiagnostics !== "1" && req.headers["if-none-match"] === version) return reply.code(304).send();
    if (identity || fileMode || imported || req.query.importDiagnostics === "1") reply.header("cache-control", "private, no-store");
    let database = loadDatabase(db, page, role, canRead, linked);
    if (slice && !fileMode) database = sliceLinkedView(database, slice, user.id);
    if (!linked && req.query.importDiagnostics === "1" && atLeast(role, "editor")) {
      database.views = describeImportedViews(db, page.id, database.views, database.properties);
    }
    if (fileMode && session) {
      // A stale linked block can still have a saved native view, but it cannot certify file previews.
      let live = true;
      if (linked) {
        try { liveOwner(user.id, page.id, linked); } catch { live = false; }
      }
      if (live) database.galleryPreviews = galleryPreviewManifest(db, database, session, canRead);
    }
    // A name taken away before a database was shared stays with those who may change it.
    const former = atLeast(role, "editor") ? formerNames(db, page.id) : null;
    if (former?.size) database = { ...database, properties: database.properties.map((p) => (former.has(p.id) ? { ...p, formerNames: former.get(p.id) } : p)) };
    return { database };
  });

  // Only the selected original, as witnessed by a current private native database snapshot.
  app.get<{ Params: { id: string; viewId: string; rowId: string }; Querystring: { revision?: string } }>(
    "/:id/views/:viewId/rows/:rowId/preview", { exposeHeadRoute: false }, async (req, reply) => {
      reply.header("cache-control", "private, no-store");
      const { id, viewId, rowId } = req.params;
      const revision = req.query.revision;
      if (typeof revision !== "string" || !/^[a-f0-9]{64}$/.test(revision)) throw notFound();
      const resolve = () => {
        const session = previewSession(req);
        if (!session) throw notFound();
        requireDatabase(db, session.accountId, id, "viewer");
        requireRow(db, session.accountId, id, rowId, "viewer");
        const row = getRowPage(db, id, rowId);
        const view = db.select().from(databaseViews).where(and(eq(databaseViews.databaseId, id), eq(databaseViews.id, viewId))).get();
        if (!row || !view || !fileGallery(view) || !!view.ownerPageId !== !!view.ownerBlockId) throw notFound();
        const owner = ownerOf(view);
        if (owner) liveOwner(session.accountId, id, owner);
        const propertyId = view.config.previewPropertyId as string;
        if (!listProperties(db, id).some(p => p.id === propertyId && p.type === "file")) throw notFound();
        const candidate = selectGalleryPreview(db, row.props?.[propertyId], { ...session, databaseId: id, owner, viewId, rowId, propertyId });
        if (!candidate || candidate.revision !== revision) throw notFound();
        return candidate.attachment;
      };
      const attachment = resolve();
      return sendGalleryPreview(reply, app.config.dataDir, attachment, () => resolve().id === attachment.id);
    }
  );

  // The bodies of some rows, as a list or gallery view shows them: read live from each row page, never copied.
  app.get<{ Params: { id: string; viewId: string }; Querystring: { rows?: string } }>("/:id/views/:viewId/bodies", async (req, reply) => {
    reply.header("cache-control", "private, no-store");
    const user = requireUser(req);
    const { id, viewId } = req.params;
    requireDatabase(db, user.id, id, "viewer");
    const view = db.select().from(databaseViews).where(and(eq(databaseViews.databaseId, id), eq(databaseViews.id, viewId))).get();
    const info = view && findView(db, id, viewId);
    const mode = info ? bodyPreviewOf(info) : null;
    if (!view || !info || !mode) throw notFound();
    const owner = ownerOf(view);
    if (owner) requirePageRole(db, user.id, owner.pageId, "viewer");
    const ids = typeof req.query.rows === "string" ? [...new Set(req.query.rows.split(",").filter(Boolean))] : [];
    if (!ids.length || ids.length > BODY_PREVIEW_BATCH || ids.some(r => r.length > 64)) {
      throw new HttpError(400, "invalid_input", `Ask for 1 to ${BODY_PREVIEW_BATCH} rows.`);
    }
    // Stored settings may come from older or synced writes: clamp them rather than trust them.
    const blocks = Number(info.config.bodyPreviewBlocks ?? BODY_PREVIEW_DEFAULT_BLOCKS);
    const limit = mode === "excerpt" ? Math.min(BODY_PREVIEW_MAX_BLOCKS, Math.max(1, Number.isInteger(blocks) ? blocks : BODY_PREVIEW_DEFAULT_BLOCKS)) : Infinity;
    const canSynced = canReadSynced(db, user.id);
    const rows: Record<string, RowBodyPreview> = {};
    for (const rowId of ids) {
      // Missing, trashed, foreign and unreadable rows answer alike.
      if (!getRowPage(db, id, rowId) || !atLeast(getPageRole(db, user.id, rowId), "viewer")) {
        rows[rowId] = null;
        continue;
      }
      const doc = inlineSyncedBlocks(db, readContent(app.collab, db, rowId), canSynced);
      const blocks = doc.content ?? [];
      rows[rowId] = { content: { type: "doc", content: blocks.slice(0, limit) }, truncated: blocks.length > limit };
    }
    return { rows };
  });

  // Rows filtered and sorted (by a view's settings, or by the ones given), a page at a time. For the API.
  app.post<{ Params: { id: string } }>("/:id/query", async (req) => {
    const user = requireUser(req);
    const input = parseBody(queryInput, req.body ?? {});
    const { page } = requireDatabase(db, user.id, req.params.id, "viewer");
    const canRead = canReadAs(db, user.id);
    const properties = listProperties(db, page.id);
    const view = input.viewId ? findView(db, page.id, input.viewId) : undefined;
    if (input.viewId && !view) throw notFound();
    const idOf = (key: string) => {
      const prop = findProperty(properties, key);
      if (!prop) throw unknownColumn(properties, key);
      return prop.id;
    };
    // Options and people may be named too ("Done" for its id).
    const person = personFinder(db, user.id);
    const filters =
      input.filters?.map((f) => {
        const propertyId = idOf(f.propertyId);
        if (isRelationIdentityOperator(f.operator)) return { ...f, propertyId };
        const type = properties.find((p) => p.id === propertyId)!.type;
        if (PEOPLE_TYPES.includes(type)) return { ...f, propertyId, value: typeof f.value === "string" && f.value ? person(f.value) : f.value };
        const multi = type === "multi_select";
        const named = typeof f.value === "string" ? valuesByIds(properties, { [propertyId]: multi ? [f.value] : f.value }, person)[propertyId] : f.value;
        const value = multi && Array.isArray(named) ? named[0] : named;
        return { ...f, propertyId, value: value as typeof f.value };
      }) ?? view?.config.filters;
    const sorts = input.sorts?.map((s) => ({ ...s, propertyId: idOf(s.propertyId) })) ?? view?.config.sorts;
    const simpleFilters = input.filters ? undefined : view?.config.simpleFilters;
    const filterGroup = input.filters ? undefined : view?.config.filterGroup;
    const { rows: matched, people, related, rollupTargets } = matchingRows(db, {
      databaseId: page.id,
      properties,
      view,
      conditions: {
        filters,
        filterMode: input.filterMode ?? view?.config.filterMode,
        filterGroup,
        // Filters sent with the query replace the view's, chips and tree included.
        simpleFilters,
        sorts,
      },
      reader: { id: user.id, canRead },
      asked: !!input.filters,
    });
    // Before anything is counted, so that the total, the groups and the calculations are those of the rows found. It looks in
    // every column, also those left out with `columns`: they shorten the answer, and whoever may open the database may read all.
    const rows = input.search ? searchRows(matched, properties, input.search) : matched;
    if (input.calc) {
      if (input.measures) throw badCalculation();
      const { propertyId, fn } = input.calc;
      const prop = propertyId === null ? null : properties.find((p) => p.id === idOf(propertyId))!;
      return { total: rows.length, calc: calculate(rollupTargets, prop, fn, rows) };
    }
    // Measures: column calculations, as a table's calculation row makes them, each checked against its column first.
    const measures = input.measures?.map((m) => {
      const measured = properties.find((p) => p.id === idOf(m.propertyId))!;
      if (!offeredCalcs(rollupTargets, measured, rows).includes(m.fn)) throw badCalculation();
      return { measured, fn: m.fn };
    });
    const measure = (set: typeof rows) =>
      measures!.map(({ measured, fn }) => ({ propertyId: measured.id, fn, result: set.length ? columnCalc({ rollupTargets }, measured, fn, set) : null }));
    // The total covers the distinct matching rows: a row in several groups counts once there.
    const totals = measures ? { totals: { count: rows.length, measures: measure(rows) } } : {};
    if (input.groupBy) {
      const prop = properties.find((p) => p.id === idOf(input.groupBy!))!;
      // A rollup's values are labelled like the property it reads.
      const relation = prop.type === "rollup" ? properties.find((p) => p.id === prop.config.relationPropertyId) : undefined;
      const target = relation?.config.databaseId ? listProperties(db, relation.config.databaseId).find((p) => p.id === prop.config.targetPropertyId) : undefined;
      const { groups, members, truncated } = aggregateRows(prop, rows, people, related, target);
      return {
        total: rows.length,
        groupBy: prop.id,
        groups: measures ? groups.map((g, i) => ({ ...g, measures: measure(members[i]!) })) : groups,
        truncated,
        ...totals,
      };
    }
    if (measures) return { total: rows.length, ...totals };
    const start = cursorStart(input.cursor, rows);
    const slice = rows.slice(start, start + input.limit);
    applyColumnCovers(db, properties, slice);
    const next = start + input.limit < rows.length ? encodeCursor(slice[slice.length - 1]!.id, start + input.limit) : null;
    const responseRows = input.includeRowRevision || input.includeFileProperties ? slice.map(row => {
      const visible = atLeast(getPageRole(db, user.id, row.id), "viewer");
      return {
        ...row,
        ...(input.includeRowRevision && visible ? { revision: rowRevision(db, page.id, row.id, properties) } : {}),
        ...(input.includeFileProperties ? { fileProperties: visible ? readFileProperties(db, properties, row) : {} } : {}),
      };
    }) : slice;
    // What a rollup reads (to name the options of a select it lists) comes along when there is a rollup.
    const targets = properties.some((p) => p.type === "rollup") ? { rollupTargets } : {};
    if (input.columns) return { ...projectColumns(properties, responseRows, input.columns.map(idOf)), total: rows.length, nextCursor: next, people, related, ...targets };
    return { properties, rows: responseRows, total: rows.length, nextCursor: next, people, related, ...targets };
  });

  // --- Columns ---

  app.post<{ Params: { id: string } }>("/:id/properties", async (req) => {
    const user = requireUser(req);
    const input = parseBody(createPropertyInput, req.body);
    const { page: database } = requireDatabase(db, user.id, req.params.id, "editor", { structure: true });
    // A button that notifies people: set up by members in the app only, from a person column of this database.
    if (input.config.button) {
      checkNotifySteps(req, user, input.config.button.steps);
      checkNotifyColumns(listProperties(db, req.params.id), input.config.button.steps);
      checkButtons(db, user.id, [input.config.button], { databaseId: req.params.id });
    }
    const config: PropertyConfig = withDescription({ ...defaultConfig(input.type, user.defaultCurrency), ...input.config }, input.config.description ?? "");
    delete config.twinPropertyId;
    // Sub-items and dependencies are turned on with PUT /:id/structure.
    delete config.role;
    delete config.shiftDependents;
    if (config.options) config.options = normalizeOptions(input.type, config.options);
    let twin: { databaseId: string; id: string } | null = null;
    if (input.type === "relation") {
      if (!config.databaseId) throw new HttpError(400, "relation_target", t("error.relationTarget"));
      // Linking needs to see the other database; a two-way link also adds a column there.
      requireDatabase(db, user.id, config.databaseId, relationTargetRole(!!input.twoWay), { structure: input.twoWay });
      if (input.twoWay) twin = { databaseId: config.databaseId, id: randomUUID() };
    } else {
      delete config.databaseId;
    }
    if (input.type === "plugin") {
      if (!config.plugin || !app.plugins.propertyType(config.plugin.id, config.plugin.type)) throw new HttpError(400, "plugin_type", t("error.pluginType"));
    } else {
      delete config.plugin;
    }
    if (input.type !== "file" || !config.cover) delete config.cover;
    settleDefault(db, req.params.id, { name: input.name, type: input.type }, config);
    if (input.type === "rollup") checkRollupConfig(db, listProperties(db, req.params.id), config);
    if (input.type === "formula" && config.expression?.trim()) checkFormula(listProperties(db, req.params.id), null, config.expression);
    const nextPos = (databaseId: string) =>
      (db
        .select({ max: max(databaseProperties.position) })
        .from(databaseProperties)
        .where(eq(databaseProperties.databaseId, databaseId))
        .get()?.max ?? -1) + 1;
    const id = randomUUID();
    db.transaction((tx) => {
      tx.insert(databaseProperties)
        .values({
          id,
          databaseId: req.params.id,
          name: input.name,
          type: input.type,
          config: input.type === "relation" ? { ...config, twinPropertyId: twin?.id ?? null } : config,
          position: nextPos(req.params.id),
        })
        .run();
      if (config.cover) onlyCoverColumn(tx, req.params.id, id);
      if (twin) {
        tx.insert(databaseProperties)
          .values({
            id: twin.id,
            databaseId: twin.databaseId,
            name: (database.title || t("common.untitled")).slice(0, 100),
            type: "relation",
            config: { databaseId: req.params.id, twinPropertyId: id },
            position: nextPos(twin.databaseId),
          })
          .run();
      }
    });
    if (input.type === "unique_id") assignUniqueIds(db, req.params.id);
    return {
      property: listProperties(db, req.params.id).find((p) => p.id === id),
    };
  });

  app.patch<{ Params: { id: string; propId: string } }>("/:id/properties/:propId", async (req) => {
    const user = requireUser(req);
    const input = parseBody(updatePropertyInput, req.body);
    requireDatabase(db, user.id, req.params.id, "editor", { structure: true });
    const properties = listProperties(db, req.params.id);
    const prop = properties.find((p) => p.id === req.params.propId);
    if (!prop) throw notFound();
    // The order or a change of one option comes without a type or settings, and alone: beside other options, it would not
    // be clear which of the two counts.
    const ofOptions = [input.optionOrder, input.addOption, input.updateOption, input.deleteOption].filter((change) => change !== undefined);
    if (ofOptions.length && (ofOptions.length > 1 || input.type || input.config || !hasOptions(prop.type))) throw new HttpError(400, "invalid_input", t("error.invalidInput"));
    const options = prop.config.options ?? [];
    if (input.updateOption && !options.some((o) => o.id === input.updateOption!.id)) throw new HttpError(404, "unknown_option", t("error.optionGone"));
    // From here on it is a change of the settings as they are stored now, whatever the page that sent it knows of them.
    if (input.updateOption) input.config = { ...prop.config, options: withChangedOption(prop.type, options, input.updateOption) };
    else if (input.deleteOption) input.config = { ...prop.config, options: options.filter((o) => o.id !== input.deleteOption) };
    else if (input.config && hasOptions(prop.type) && (!input.type || input.type === prop.type)) {
      // Settings that don't name the options leave them as they are.
      if (!input.config.options) input.config = { ...input.config, options };
      // A program says with its list which options there are to be. A page in the app sends one only when it is from before the update.
      else if (sentByPage(req)) {
        const others = (config: PropertyConfig) => ({ ...config, options: undefined });
        const all = fromOlderPage(prop.type, options, input.config.options, isDeepStrictEqual(others(input.config), others(prop.config)));
        if (all.length > Math.max(options.length, OPTIONS_MAX)) parseBody(propertyConfigSchema, { options: all });
        input.config = { ...input.config, options: all };
      }
    }
    if (input.config?.button) {
      checkNotifySteps(req, user, input.config.button.steps, sameSteps(input.config.button, prop.config.button));
      checkNotifyColumns(properties, input.config.button.steps);
      checkButtons(db, user.id, [input.config.button], { databaseId: req.params.id }, () => [prop.config.button]);
    }
    const refusal = input.type ? typeChangeRefusal(prop.type, input.type) : null;
    if (refusal) throw new HttpError(400, refusal, t(refusal === "title_type" ? "error.titleType" : "error.structuralType"));
    if (input.type && input.type !== prop.type) assertNotConstrained(db, req.params.id, prop, "changing its type");
    if (input.config && prop.type === "relation") {
      // The related database and the twin column are fixed once created.
      input.config = {
        ...input.config,
        databaseId: prop.config.databaseId,
        twinPropertyId: prop.config.twinPropertyId ?? null,
        role: prop.config.role,
        // Only the rows a row blocks can move with it.
        shiftDependents: prop.config.role === "blocks" ? input.config.shiftDependents : undefined,
      };
      if (!input.config.role) delete input.config.role;
      if (input.config.shiftDependents === undefined) delete input.config.shiftDependents;
    }
    // Settings without a description leave the one the column has: whoever sent them may not have known of it yet.
    if (input.config && input.config.description === undefined && prop.config.description) input.config = { ...input.config, description: prop.config.description };
    // So is a plugin column's type.
    if (input.config && prop.type === "plugin") input.config = { ...input.config, plugin: prop.config.plugin };
    // Only a column of files gives covers.
    if (input.config && ((input.type ?? prop.type) !== "file" || !input.config.cover)) delete input.config.cover;
    if (input.config && prop.type === "rollup") checkRollupConfig(db, properties, input.config, prop);
    if (input.config?.expression?.trim() && prop.type === "formula" && input.config.expression !== prop.config.expression) {
      checkFormula(properties, prop.id, input.config.expression);
    }
    // A default value is checked against the settings it comes with; with a new type, it stays only if it fits (below).
    if (input.config && (!input.type || input.type === prop.type)) settleDefault(db, req.params.id, prop, input.config);

    const guard = removalGuard(req.query);
    if (guard && hasOptions(prop.type) && input.config?.options && (!input.type || input.type === prop.type)) {
      const kept = new Set(input.config.options.map((o) => o.id));
      const removed = new Set((prop.config.options ?? []).map((o) => o.id).filter((id) => !kept.has(id)));
      if (removed.size) assertRemovable(db, user.id, req.params.id, prop, guard, removed);
    }
    const tried = { cleared: 0, converted: 0 };
    let rowCount = 0;
    // With `addOption`: the option to use, the new one or the one that was there already.
    const option = triedOr(!!input.dryRun, () => db.transaction((tx): SelectOption | undefined => {
      const rows = listRowPages(tx, req.params.id);
      rowCount = rows.length;
      /** Puts a value into the cell of a row, or takes it out. What is only tried is counted: to write and take back every row takes long. */
      const put = (r: (typeof rows)[number], value: CellValue) => {
        const before = r.props?.[prop.id];
        if (isHeld(before) && !sameCell(before, value)) tried[isHeld(value) ? "converted" : "cleared"]++;
        if (input.dryRun) return;
        const { [prop.id]: _before, ...others } = (r.props ?? {}) as Record<string, CellValue>;
        tx.update(pages).set({ props: value === null ? others : { ...others, [prop.id]: value } }).where(eq(pages.id, r.id)).run();
      };
      const set: Partial<typeof databaseProperties.$inferInsert> = {};
      if (input.name && input.name !== prop.name) {
        set.name = input.name;
        // Formulas refer to columns by name: follow the rename.
        for (const f of properties) {
          if (f.type !== "formula" || !f.config.expression || f.id === prop.id) continue;
          const expression = renameFormulaReference(f.config.expression, prop.name, input.name);
          if (expression !== f.config.expression) tx.update(databaseProperties).set({ config: { ...f.config, expression } }).where(eq(databaseProperties.id, f.id)).run();
        }
        // So do the steps of its automations and button columns: prop() in their {{= formula}} parts, and {{row.<name>}}.
        renameStepReferences(tx, req.params.id, prop.id, prop.name, input.name);
      }
      if (input.position !== undefined) set.position = input.position;

      if (input.type && input.type !== prop.type) {
        // Re-type every value, then store the new type and its (possibly generated) options.
        const current = rows.map((r) => toRow(r, properties).values[prop.id]);
        const target = input.type as PropertyType;
        const { values, config } = convertColumn(current, prop, target, {
          ...defaultConfig(target, user.defaultCurrency),
          // A column hidden on the pages of rows, and so on public ones, stays hidden whatever it becomes.
          ...(prop.config.pageVisibility ? { pageVisibility: prop.config.pageVisibility } : {}),
          ...(prop.config.description ? { description: prop.config.description } : {}),
          ...(input.config ?? {}),
        });
        // The default given with the new type must fit it; the one stored until now goes quietly when it doesn't.
        const asked = config.default;
        const fit = columnDefault({ type: target, config });
        if (fit !== null) config.default = fit;
        else if (noDefault(asked) || isDeepStrictEqual(asked, prop.config.default)) delete config.default;
        else throw new HttpError(400, "bad_default", t("error.badDefault", { name: prop.name }));
        const computed = ["created_time", "last_edited_time", "created_by", "last_edited_by", "unique_id"].includes(target);
        rows.forEach((r, i) => put(r, computed ? null : (values[i] ?? null)));
        set.type = target;
        set.config = config;
      } else if (input.config) {
        const config = input.config.options ? { ...input.config, options: normalizeOptions(prop.type, input.config.options) } : input.config;
        // An option that is gone already, or has that name and color: nothing to write, nor to send to the desktop apps.
        if (!isDeepStrictEqual(config, prop.config)) set.config = config;
        // Removing select options clears the cells that used them.
        if (hasOptions(prop.type) && input.config.options) {
          const kept = new Set(input.config.options.map((o) => o.id));
          for (const r of rows) {
            const v = r.props?.[prop.id] as CellValue | undefined;
            if (v == null) continue;
            const next = isSingleOption(prop.type) ? (kept.has(v as string) ? v : null) : Array.isArray(v) ? (v as string[]).filter((x) => kept.has(x)) : null;
            if (JSON.stringify(next) === JSON.stringify(v)) continue;
            put(r, isHeld(next) ? next : null);
          }
        }
      }
      // The order of the options: those stored now are put in it, so none is removed and no cell changes.
      if (input.optionOrder) {
        const stored = prop.config.options ?? [];
        const options = optionsInOrder(prop.type, stored, input.optionOrder);
        if (options.some((o, i) => o.id !== stored[i]!.id)) set.config = { ...prop.config, options };
      }
      // A new option: added to those stored now, so none is removed and no cell changes.
      const now = input.addOption && listProperties(tx, req.params.id).find((p) => p.id === prop.id)!;
      const added = now && withNewOption(now.type, now.config.options ?? [], input.addOption!);
      if (now && added?.added) {
        // One too many: refused with the message that settings with so many options get.
        if (added.options.length > OPTIONS_MAX) parseBody(propertyConfigSchema, { options: added.options });
        set.config = { ...now.config, options: added.options };
      }
      // Where it shows on the rows' pages: only that setting changes, the others stay as stored.
      if (input.pageVisibility) {
        const { pageVisibility: _old, ...rest } = set.config ?? prop.config;
        set.config = input.pageVisibility === "always" ? rest : { ...rest, pageVisibility: input.pageVisibility };
      }
      // What it is for, on its own as well, or with other settings.
      const description = input.description ?? input.config?.description;
      if (description !== undefined) set.config = withDescription(set.config ?? prop.config, description);
      if (Object.keys(set).length) tx.update(databaseProperties).set(set).where(eq(databaseProperties.id, prop.id)).run();
      if (set.config?.cover) onlyCoverColumn(tx, req.params.id, prop.id);
      if (input.dryRun) throw new OnlyTried();
      return added?.option;
    }));
    if (input.dryRun) return { dryRun: true, rows: rowCount, ...tried } satisfies PropertyTried;
    if (input.type === "unique_id") assignUniqueIds(db, req.params.id);
    return {
      property: listProperties(db, req.params.id).find((p) => p.id === prop.id),
      ...(option ? { option } : {}),
    };
  });

  /**
   * Copies a column as it is stored, with its values or without, as a column of its own: a copy of a relation is one-way and
   * means no sub-items or dependencies, a copy of unique ids numbers the rows anew, and a value that must not repeat may
   * repeat in the copy. The rows in the trash and the row templates get the values too, as they hold them in the original.
   *
   * The copy comes last in the database, and the view it is made in shows it beside the original. Moving the columns behind
   * it on would change them all, and a change made to one of them on a computer that is offline would be lost to that.
   */
  app.post<{ Params: { id: string; propId: string } }>("/:id/properties/:propId/duplicate", async (req) => {
    const user = requireUser(req);
    const input = parseBody(duplicatePropertyInput, req.body);
    requireDatabase(db, user.id, req.params.id, "editor", { structure: true });
    const prop = listProperties(db, req.params.id).find((p) => p.id === req.params.propId);
    if (!prop) throw notFound();
    if (prop.type === "title") throw new HttpError(400, "title_duplicate", t("error.titleDuplicate"));
    // As for a new relation: the other database must be one the person can read.
    if (prop.type === "relation") {
      if (!prop.config.databaseId) throw notFound();
      requireDatabase(db, user.id, prop.config.databaseId, relationTargetRole(false));
    }
    const { twinPropertyId: _twin, role: _role, shiftDependents: _shift, cover: _cover, ...own } = prop.config;
    // Steps that notify people are set up by members in the app: a copy is no way around that.
    const settings: PropertyConfig = keepsNotifySteps(db, user.id) ? own : withoutNotifySteps(own);
    const config = prop.type === "relation" ? { ...settings, twinPropertyId: null } : settings;
    const id = randomUUID();
    db.transaction((tx) => {
      const last = tx.select({ max: max(databaseProperties.position) }).from(databaseProperties).where(eq(databaseProperties.databaseId, req.params.id)).get()?.max ?? -1;
      tx.insert(databaseProperties).values({ id, databaseId: req.params.id, name: input.name, type: prop.type, config, position: last + 1 }).run();
      if (!input.values || COMPUTED_TYPES.includes(prop.type)) return;
      const rows = tx.select({ id: pages.id, props: pages.props }).from(pages).where(and(rowOf(req.params.id), eq(pages.kind, "row"))).all();
      for (const row of rows) {
        const value = row.props?.[prop.id];
        if (value !== undefined && value !== null) tx.update(pages).set({ props: { ...row.props, [id]: value } }).where(eq(pages.id, row.id)).run();
      }
    });
    if (prop.type === "unique_id") assignUniqueIds(db, req.params.id);
    return { property: listProperties(db, req.params.id).find((p) => p.id === id) };
  });

  /** The ids of all of these, once each and in a new order: refused when one is missing, as its place would be anybody's guess. */
  const orderedIds = z.array(z.string().min(1).max(64)).min(1).max(1000);
  const newOrder = (ids: string[], there: readonly { id: string }[]) => {
    const known = new Set(there.map((one) => one.id));
    if (ids.length !== known.size || new Set(ids).size !== ids.length || ids.some((id) => !known.has(id))) {
      throw new HttpError(400, "incomplete_order", `Name each of the ${known.size} exactly once.`);
    }
    return ids;
  };

  // The order of all columns at once. Only those whose place changes are written: a change to one on a computer that is offline
  // would be lost to that.
  app.put<{ Params: { id: string } }>("/:id/properties/order", async (req) => {
    const user = requireUser(req);
    requireDatabase(db, user.id, req.params.id, "editor", { structure: true });
    const properties = listProperties(db, req.params.id);
    const ids = newOrder(parseBody(z.object({ ids: orderedIds }).strict(), req.body).ids, properties);
    const now = new Map(properties.map((p) => [p.id, p.position]));
    db.transaction((tx) => {
      for (const [position, id] of ids.entries()) if (now.get(id) !== position) tx.update(databaseProperties).set({ position }).where(eq(databaseProperties.id, id)).run();
    });
    return { ok: true };
  });

  // The same for the views of the database itself, or for those of one linked database block, which belong to its page: any that is still
  // there tells which. `viewIds` is the name that the original project gave them.
  const viewOrder = z.union([z.object({ ids: orderedIds }).strict(), z.object({ viewIds: orderedIds }).strict()]);
  app.put<{ Params: { id: string } }>("/:id/views/order", async (req) => {
    const user = requireUser(req);
    const input = parseBody(viewOrder, req.body);
    const named = "ids" in input ? input.ids : input.viewIds;
    const owner = ownerOf(db.select().from(databaseViews).where(and(inArray(databaseViews.id, named), eq(databaseViews.databaseId, req.params.id))).get());
    requireViewEditor(db, user.id, req.params.id, owner);
    const views = listViews(db, req.params.id, owner);
    const ids = newOrder(named, views);
    const now = new Map(views.map((v) => [v.id, v.position]));
    db.transaction((tx) => {
      for (const [position, id] of ids.entries()) if (now.get(id) !== position) tx.update(databaseViews).set({ position }).where(eq(databaseViews.id, id)).run();
    });
    return { ok: true };
  });

  // `?dryRun=true` deletes nothing, and says how many rows would lose a value.
  app.delete<{ Params: { id: string; propId: string }; Querystring: { dryRun?: string } }>("/:id/properties/:propId", async (req) => {
    const user = requireUser(req);
    requireDatabase(db, user.id, req.params.id, "editor", { structure: true });
    const properties = listProperties(db, req.params.id);
    const prop = properties.find((p) => p.id === req.params.propId);
    if (!prop) throw notFound();
    if (prop.type === "title") throw new HttpError(400, "title_delete", t("error.titleDelete"));
    assertNotConstrained(db, req.params.id, prop, "deleting it");
    // The columns of sub-items and dependencies go in pairs: deleting one turns the option off.
    const pair = roleTwin(properties, prop);
    const guard = removalGuard(req.query);
    if (guard) {
      if (pair || prop.config.role) throw new HttpError(400, "structure_property", "Turn sub-items or dependencies off in the database structure instead (set_database_structure).");
      assertRemovable(db, user.id, req.params.id, prop, guard);
    }
    if (isDryRun(req.query.dryRun)) {
      // Those in the trash too: put back, a row would be without its value.
      const rows = [...listRowPages(db, req.params.id), ...listTrashedRowPages(db, req.params.id)];
      const held = rows.filter((r) => [prop, pair].some((p) => p && isHeld(r.props?.[p.id])));
      return { dryRun: true, rows: rows.length, cleared: held.length, ...(pair ? { alsoDeletes: { id: pair.id, name: pair.name } } : {}) };
    }
    db.transaction((tx) => {
      for (const r of listRowPages(tx, req.params.id)) {
        if (!r.props || !(prop.id in r.props || (pair && pair.id in r.props))) continue;
        const { [prop.id]: _removed, ...rest } = r.props;
        if (pair) delete rest[pair.id];
        tx.update(pages).set({ props: rest }).where(eq(pages.id, r.id)).run();
      }
      tx.delete(databaseProperties).where(eq(databaseProperties.id, prop.id)).run();
      if (pair) tx.delete(databaseProperties).where(eq(databaseProperties.id, pair.id)).run();
      // The other side of a two-way relation stays, as a one-way relation.
      else if (prop.type === "relation" && prop.config.twinPropertyId) {
        const twin = tx.select().from(databaseProperties).where(eq(databaseProperties.id, prop.config.twinPropertyId)).get();
        if (twin && isOtherSide(prop, twin))
          tx.update(databaseProperties)
            .set({ config: { ...twin.config, twinPropertyId: null } })
            .where(eq(databaseProperties.id, twin.id))
            .run();
      }
    });
    return { ok: true };
  });

  // Values that must stay unique: replaces the database's constraints (refused while rows already share a value).
  app.put<{ Params: { id: string } }>("/:id/unique-constraints", async (req) => {
    const user = requireUser(req);
    const input = parseBody(uniqueConstraintsInputSchema, req.body);
    requireDatabase(db, user.id, req.params.id, "editor", { structure: true });
    // Every new row would get the same value: a column with a default value can't be made unique. One that already
    // must stay unique keeps its constraint: new rows don't get a default stored there past the routes (see defaultCells).
    const properties = listProperties(db, req.params.id);
    const unique = new Set(listUniqueConstraints(db, req.params.id).flatMap((c) => c.propertyIds));
    for (const id of new Set(input.constraints.flatMap((c) => c.propertyIds))) {
      const prop = properties.find((p) => p.id === id);
      if (prop && !unique.has(id) && columnDefault(prop) !== null) throw new HttpError(400, "default_unique", t("error.defaultUnique", { name: prop.name }));
    }
    return { uniqueConstraints: setUniqueConstraints(db, req.params.id, input.constraints) };
  });

  // --- Type conversion with a mapping, restore and option merge ---

  /** Counted before the entries are checked: each wrong one costs memory, and a request has room for hundreds of thousands. */
  const conversionMapping = z
    .custom<unknown>((m) => typeof m !== "object" || m === null || Object.keys(m).length <= 500, "At most 500 mapping entries.")
    .pipe(z.record(z.string().max(500), z.union([z.string().max(100), z.number().finite()])));
  const convertInput = z.object({
    type: z.enum(["text", "number", "select", "multi_select"]),
    mapping: conversionMapping.optional(),
    unmatched: z.enum(["keep_as_option", "clear", "refuse"]).optional(),
    confirm: z.boolean().optional(),
  });
  const convertColumnRoute = (preview: boolean) => async (req: { params: { id: string; propId: string }; query: unknown; body: unknown; user?: unknown }) => {
    const user = requireUser(req as never);
    const input = parseBody(convertInput, req.body);
    requireDatabase(db, user.id, req.params.id, "editor", { structure: true });
    const options = { ...(input.mapping ? { mapping: input.mapping } : {}), ...(input.unmatched ? { unmatched: input.unmatched } : {}) };
    const dry = preview || (req.query as { dryRun?: string } | undefined)?.dryRun === "true";
    return dry
      ? dryRunConversion(db, req.params.id, req.params.propId, input.type, options, input.confirm === true)
      : applyConversion(db, req.params.id, req.params.propId, input.type, options, input.confirm === true, user.id);
  };
  app.post<{ Params: { id: string; propId: string } }>("/:id/properties/:propId/convert/preview", convertColumnRoute(true));
  app.post<{ Params: { id: string; propId: string } }>("/:id/properties/:propId/convert", convertColumnRoute(false));

  app.post<{ Params: { id: string; propId: string } }>("/:id/properties/:propId/restore", async (req) => {
    const user = requireUser(req);
    const input = parseBody(z.object({ confirm: z.boolean().optional() }), req.body ?? {});
    requireDatabase(db, user.id, req.params.id, "editor", { structure: true });
    return restoreSnapshot(db, req.params.id, req.params.propId, input.confirm === true);
  });

  app.post<{ Params: { id: string; propId: string } }>("/:id/properties/:propId/merge-options", async (req) => {
    const user = requireUser(req);
    const input = parseBody(z.object({ from: z.array(z.string().min(1).max(64)).min(1).max(100), into: z.string().min(1).max(64) }), req.body);
    requireDatabase(db, user.id, req.params.id, "editor", { structure: true });
    return mergeOptions(db, req.params.id, req.params.propId, input.from, input.into, removalGuard(req.query));
  });

  // Turns sub-items (a parent and its sub-items) or dependencies (blocked by / blocking) on or off. Off, their two columns go with all
  // that is in them: with `guard=removal`, as for a column, only once that is confirmed.
  app.put<{ Params: { id: string } }>("/:id/structure", async (req) => {
    const user = requireUser(req);
    const input = parseBody(z.object({ subItems: z.boolean().optional(), dependencies: z.boolean().optional() }), req.body);
    requireDatabase(db, user.id, req.params.id, "editor", { structure: true });
    const guard = removalGuard(req.query);
    if (guard) {
      const properties = listProperties(db, req.params.id);
      // Both at once: whoever confirms, confirms all that goes.
      assertStructureRemovable(db, user.id, req.params.id, (["subItems", "dependencies"] as const).flatMap((kind) => (input[kind] === undefined ? [] : structureColumnsToGo(properties, kind, input[kind]))), guard);
    }
    db.transaction((tx) => {
      if (input.subItems !== undefined) setStructure(tx, req.params.id, "subItems", input.subItems);
      if (input.dependencies !== undefined) setStructure(tx, req.params.id, "dependencies", input.dependencies);
    });
    return { properties: listProperties(db, req.params.id) };
  });

  // --- Rows ---

  const rowsIn = (databaseId: string) => and(rowOf(databaseId), eq(pages.kind, "row"), eq(pages.template, false), isNull(pages.deletedAt));

  /** Renumbers the rows of a database so that `rowId` comes right after `after` (null: first). */
  function placeRow(tx: DbLike, databaseId: string, rowId: string, after: string | null) {
    const rows = tx
      .select({ id: pages.id, position: pages.position, createdAt: pages.createdAt })
      .from(pages)
      .where(rowsIn(databaseId))
      .all()
      .sort((a, b) => a.position - b.position || a.createdAt.getTime() - b.createdAt.getTime());
    const moved = rows.find((r) => r.id === rowId);
    if (!moved) throw notFound();
    const others = rows.filter((r) => r.id !== rowId);
    const at = after === null ? 0 : others.findIndex((r) => r.id === after) + 1;
    if (after !== null && at === 0) throw new HttpError(400, "unknown_row", t("error.rowNotInDatabase"));
    others.splice(at, 0, moved);
    others.forEach((r, i) => {
      if (r.position !== i) tx.update(pages).set({ position: i }).where(eq(pages.id, r.id)).run();
    });
  }

  // Images copied from addresses into rows (up to 100 a call), each with the caller's own rights on its row; off until an
  // administrator turns it on. Limits count per token, or per person in the app: agents' calls all come from this server.
  app.post<{ Params: { id: string } }>(
    "/:id/image-imports",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute", keyGenerator: importCaller } } },
    async (req, reply) => {
      const user = requireUser(req);
      if (isGuest(user)) throw guestForbidden();
      if (!getInstanceSettings(db).imageImports) throw new HttpError(403, "image_imports_off", t("imageImport.off"));
      requireDatabase(db, user.id, req.params.id, "editor");
      const { items } = parseBody(imageImportInput, req.body);
      const seen = new Set<string>();
      for (const item of items) {
        const key = `${item.rowId}\0${item.operationKey}`;
        if (seen.has(key)) throw new HttpError(400, "duplicate_operation_key", t("imageImport.duplicateKey"));
        seen.add(key);
      }
      // The request's own connection closing, or (an agent's call made in-process) the agent's.
      const signal = callerSignal(req.headers);
      const stopped = () => reply.raw.destroyed || req.raw.aborted || !!signal?.aborted;
      const answer = await oneCallAtATime(app, importCaller(req), () => importImages(app, req, { userId: user.id, databaseId: req.params.id, items, stopped }));
      if (!answer) throw new HttpError(429, "image_import_running", t("imageImport.running"));
      return answer;
    },
  );

  // Row covers set in bulk (up to 100 a call), from a file of the row or from an address, each with the caller's own
  // rights on its row. An address is downloaded as an image import is, under the same switch: while image imports are
  // off, only its items are refused. 20 calls a minute, and one call at a time per token or person, image imports included.
  app.post<{ Params: { id: string } }>(
    "/:id/cover-imports",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute", keyGenerator: importCaller } } },
    async (req, reply) => {
      const user = requireUser(req);
      if (isGuest(user)) throw guestForbidden();
      const downloads = getInstanceSettings(db).imageImports;
      requireDatabase(db, user.id, req.params.id, "editor");
      const { items } = parseBody(pageCoversInput, req.body);
      const seen = new Set<string>();
      for (const item of items) {
        if (seen.has(item.rowId)) throw new HttpError(400, "duplicate_row", t("imageImport.duplicateRow"));
        seen.add(item.rowId);
      }
      const signal = callerSignal(req.headers);
      const stopped = () => reply.raw.destroyed || req.raw.aborted || !!signal?.aborted;
      const answer = await oneCallAtATime(app, importCaller(req), () => setPageCovers(app, req, { userId: user.id, databaseId: req.params.id, items, stopped, downloads }));
      if (!answer) throw new HttpError(429, "image_import_running", t("imageImport.running"));
      return answer;
    },
  );

  // The read half of an upsert: which row, if any, holds the key a unique constraint reads from `values`, and whether
  // writing them would change it. Writes nothing; upsert_database_rows then creates the row (POST /rows), patches it
  // (PATCH /rows/:rowId) or leaves it alone, each with the caller's own rights.
  app.post<{ Params: { id: string } }>("/:id/rows/match", async (req) => {
    const user = requireUser(req);
    const { page: database } = requireDatabase(db, user.id, req.params.id, "editor");
    const input = parseBody(z.object({ constraintId: z.string().min(1).max(64), values: bulkValues, icon: bulkIcon }).strict(), req.body);
    const properties = listProperties(db, database.id);
    const constraint = listUniqueConstraints(db, database.id).find((c) => c.id === input.constraintId);
    if (!constraint) throw new HttpError(400, "unknown_constraint", t("error.unknownConstraint"));
    const limit = itemLimitError({ values: input.values, ...(input.icon !== undefined ? { icon: input.icon } : {}) });
    if (limit) throw new HttpError(400, limit, "Bulk item limit exceeded.");
    assertUnambiguousValues(properties, input.values);
    const named = valuesByIds(properties, input.values, personFinder(db, user.id));
    const keyed = (id: string) => constraint.propertyIds.includes(id);
    // The key's columns (text, number, select, URL, e-mail, phone) are read as they would be stored, before any row is known.
    const key = validateValues(db, properties, null, Object.fromEntries(Object.entries(named).filter(([id]) => keyed(id)))).values;
    const found = findRowsByKey(db, database.id, constraint, properties, key);
    if (found === null) return { match: "empty_key" };
    if (!found.length) return { match: "none" };
    // Several rows with one key (written without the check, by offline sync say): never guessed.
    if (found.length > 1) return { match: "ambiguous" };
    const rowId = found[0]!;
    let row: { title: string; icon: string | null };
    try {
      row = requireRow(db, user.id, database.id, rowId, "editor").page;
    } catch {
      // A row the caller may not edit is not described, as a unique violation on it doesn't name it.
      return { match: "not_editable" };
    }
    // The key's cells already match under the constraint's rules: they stay as stored (another case or spacing is no change).
    const { values, title } = validateValues(db, properties, rowId, Object.fromEntries(Object.entries(named).filter(([id]) => !keyed(id))));
    // Under the names it came with, which the answer to the change uses too.
    const patch = Object.fromEntries(Object.entries(input.values).filter(([name]) => !keyed(findProperty(properties, name)?.id ?? name)));
    const stored = (db.select({ props: pages.props }).from(pages).where(eq(pages.id, rowId)).get()?.props ?? {}) as Record<string, unknown>;
    const same =
      Object.entries(values).every(([k, v]) => isDeepStrictEqual(v === null ? undefined : v, stored[k] ?? undefined)) &&
      (title === undefined || title === row.title) &&
      (input.icon === undefined || input.icon === (row.icon ?? null));
    return same ? { match: "unchanged", rowId } : { match: "changed", rowId, patch };
  });

  app.post<{ Params: { id: string } }>("/:id/rows", async (req) => {
    const user = requireUser(req);
    const input = parseBody(rowInput, req.body);
    const bulk = bulkRequest(req, "create");
    const { page: database } = requireDatabase(db, user.id, req.params.id, "editor");
    const properties = listProperties(db, database.id);
    const { markdown: md, content: json } = (req.body ?? {}) as { markdown?: unknown; content?: unknown };
    if (md !== undefined && json !== undefined) throw new HttpError(400, "invalid_input", t("error.contentMissing"));
    const key: ReceiptKey | undefined = bulk && { userId: user.id, databaseId: database.id, operationId: bulk.operationId };
    // The caller's day is no part of what the row is: the same item sent again another day is the same operation.
    const { today: _today, ...asked } = input;
    const fingerprint = bulk && digest({ kind: "create", input: asked, markdown: md ?? null });
    if (bulk) {
      if (input.title !== undefined || input.templateId !== undefined || input.after !== undefined) throw new HttpError(400, "invalid_bulk_input", "Use values and optional Markdown.");
      assertUnambiguousValues(properties, input.values);
    }
    input.values = valuesByIds(properties, input.values, personFinder(db, user.id));
    checkRelationAccess(user.id, properties, input.values);
    if (key) {
      const prior = findReceipt(db, key);
      if (prior) return bulkResponse(priorResult(prior, fingerprint!, receiptVisibility(user.id, database.id, prior.rowId)));
    }
    const { values, title } = validateValues(db, properties, null, input.values);
    checkRoleLinks(db, database.id, properties, null, values);
    // Asked before the row is there: refused only when it is placed, it would stay, and come twice with the next try.
    if (input.after && !db.select({ id: pages.id }).from(pages).where(and(rowsIn(database.id), eq(pages.id, input.after))).get()) throw new HttpError(400, "unknown_row", t("error.rowNotInDatabase"));
    const position = nextPosition(db, database.workspaceId, database.id);
    // Without a choice, new rows start from the database's default template.
    const templateId = input.templateId === undefined ? database.defaultTemplateId : input.templateId;
    const chosen = templateId ? listRowTemplates(db, database.id).find((tpl) => tpl.id === templateId) : undefined;
    if (input.templateId && !chosen) throw notFound();
    // Nobody looks at what a routine, a form or a script adds: a default template that somebody may edit who can't write in this
    // database stays out of it (see templateOutsiders), and the row is added without.
    const unattended = input.templateId === undefined && (fromAutomation(req) || changeOrigin(req).origin !== "person");
    const templateLeftOut = !!chosen && unattended && templateOutsiders(db, chosen.id, database.id).length > 0;
    const template = templateLeftOut ? undefined : chosen;
    const templateCells = { ...(template && db.select({ props: pages.props }).from(pages).where(eq(pages.id, template.id)).get()?.props) } as Record<string, unknown>;
    dropLinksElsewhere(user.id, properties, templateCells);
    // Columns with a default value fill the cells that neither the request nor the template gives.
    Object.assign(values, defaultCells(db, database.id, properties, values, templateCells, { userId: user.id, today: rowDay(input.today) }));
    {
      // Values declared unique: refused before anything is reserved or written (the template's own cells count).
      const base = { ...templateCells };
      for (const [k, v] of Object.entries(values)) {
        if (v === null) delete base[k];
        else base[k] = v;
      }
      assertUnique(db, database.id, null, base, null, visibleRow(user.id, database.id));
    }
    // The row's page content, given at once through the API, as Markdown or as the editor's JSON. Read before the row is made:
    // refused, it leaves none. Buttons come with JSON only, and stay in the token's spaces as on any page.
    const content = json !== undefined ? readSentContent(json, user.id) : typeof md === "string" && md.trim() ? parseSentMarkdown(md.slice(0, 2_000_000)) : null;
    if (content && json !== undefined) {
      checkButtons(db, user.id, buttonsIn(content), { databaseId: database.id });
      limitRemindersIn(db, user.id, content.content);
    }
    let id: string = randomUUID();
    const check = writeCheck(req.headers);
    /** Links the row on the other side too, as its cells say; gives the ids of the other rows written. */
    const linked = (tx: DbLike, cells: Record<string, CellValue>) => [
      ...properties.flatMap((p) => (p.type === "relation" && cells[p.id] ? syncTwin(tx, p, id, [], cells[p.id] as string[], whose(req)) : [])),
      ...afterRoleLinks(tx, properties, id, cells),
    ];
    if (key) {
      const reservation = reserveReceipt(db, { ...key, kind: "create", rowId: id, digest: fingerprint! }, lifecycle());
      if (!reservation.fresh) return bulkResponse(priorResult(reservation.receipt, fingerprint!, receiptVisibility(user.id, database.id, reservation.receipt.rowId)));
    }
    try {
      if (template) {
        check?.([database.id]);
        id = await copyTree(db, app.collab, app.config.dataDir, template.id, { workspaceId: database.workspaceId, parentId: database.id, position, userId: user.id, tellsLater: true, keepsButtons: true, ...(key ? { rootId: id } : {}) });
      }
      db.transaction((tx) => {
        if (template) {
          const copy = tx.select({ props: pages.props, title: pages.title }).from(pages).where(eq(pages.id, id)).get()!;
          const props = { ...(copy.props ?? {}) } as Record<string, CellValue>;
          dropLinksElsewhere(user.id, properties, props);
          for (const [k, v] of Object.entries(values)) {
            if (v === null) delete props[k];
            else props[k] = v;
          }
          // The copy was made before this check: a writer that got in meanwhile is refused here.
          assertUnique(db, database.id, id, props, null, visibleRow(user.id, database.id));
          tx.update(pages)
            .set({ props, title: title ?? input.title ?? copy.title, ...(input.icon !== undefined ? { icon: input.icon } : {}) })
            .where(eq(pages.id, id))
            .run();
          const others = linked(tx, props);
          check?.([id, ...others]);
          if (key) markCore(tx, key);
          return;
        }
        tx.insert(pages)
          .values({
            id,
            kind: "row",
            workspaceId: database.workspaceId,
            parentId: database.id,
            title: title ?? input.title ?? "",
            icon: input.icon ?? null,
            props: values,
            fullWidth: user.fullWidthPages,
            position,
            createdBy: user.id,
          })
          .run();
        const others = linked(tx, values);
        check?.([id, ...others]);
        if (key) markCore(tx, key);
      });
      if (input.after !== undefined) db.transaction((tx) => placeRow(tx, database.id, id, input.after ?? null));
      assignUniqueIds(db, database.id);
      if (content) {
        await writeContent(app.collab, db, id, content, user.id);
        recordAgentVersion(db, id, readContent(app.collab, db, id), user.id);
      }
      // Now that the row has its title. Not for each answer to a form or row of a script, when nobody asked for the template: that
      // could be hundreds of messages. There the people it mentions are told when somebody changes the row, as in a copied page.
      if (template && !unattended) tellMentioned(db, app.collab, [id, ...listDescendants(db, id, { keptRows: true }).map((p) => p.id)], user.id);
      // What a routine writes is noted where it writes it (buttons.ts): most of its rows hold nothing of a stranger's.
      if (!fromAutomation(req)) noteOrigin(db, database.id, id, changeOrigin(req));
      let ran = false;
      if (!fromAutomation(req)) {
        const after = rowSnapshot(db, database.id, id);
        if (after) ran = await app.automations.rowChanged({ databaseId: database.id, rowId: id, before: null, after, ...changeOrigin(req) });
      }
      if (key) {
        if (!receiptVisibility(user.id, database.id, id)) throw notFound();
        const historicalRevision = rowRevision(db, database.id, id, listProperties(db, database.id));
        db.transaction(tx => {
          recordActivity(tx, { userId: user.id, agent: req.tokenScope!.name, action: "row.create", pageId: id });
          completeReceipt(tx, key, historicalRevision, lifecycle());
        });
        return bulkResponse({ status: "committed", rowId: id, historicalRevision, ...(templateLeftOut ? { templateLeftOut } : {}) });
      }
      return { ...rowResponse(user.id, database.id, id), ...(ran ? { automationsRan: true } : {}), ...(templateLeftOut ? { templateLeftOut } : {}) };
    } catch (error) {
      // A refused copy of a template leaves nothing behind.
      if (template && error instanceof HttpError && ["unique_violation", "change_waits"].includes(error.code)) db.delete(pages).where(eq(pages.id, id)).run();
      if (!key) throw error;
      req.log.error({ err: error }, "Bulk creation did not reach its completion boundary");
      return bulkResponse({ status: "indeterminate", code: "operation_incomplete" });
    }
  });

  // --- Row templates ---

  // A new, empty template; it is then edited like a row.
  app.post<{ Params: { id: string } }>("/:id/templates", async (req) => {
    const user = requireUser(req);
    const { page: database } = requireDatabase(db, user.id, req.params.id, "editor", { structure: true });
    const id = randomUUID();
    db.insert(pages)
      .values({
        id,
        kind: "row",
        template: true,
        workspaceId: database.workspaceId,
        parentId: database.id,
        title: "",
        props: {},
        // Rows made from it take its width.
        fullWidth: user.fullWidthPages,
        createdBy: user.id,
      })
      .run();
    return { template: { id, title: "", icon: null } };
  });

  app.put<{ Params: { id: string } }>("/:id/default-template", async (req) => {
    const user = requireUser(req);
    const { templateId } = parseBody(z.object({ templateId: z.string().min(1).nullable() }), req.body);
    requireDatabase(db, user.id, req.params.id, "editor", { structure: true });
    if (templateId && !listRowTemplates(db, req.params.id).some((tpl) => tpl.id === templateId)) throw notFound();
    db.update(pages).set({ defaultTemplateId: templateId }).where(eq(pages.id, req.params.id)).run();
    return { ok: true };
  });

  // A template of the database for rows that are there, one after the other: only what is empty in a row is filled, and its content goes
  // after that of the row. Rows that the person can't change are left as they are, without a word on why: nobody learns of a row here.
  app.post<{ Params: { id: string } }>("/:id/rows/apply-template", async (req): Promise<RowTemplateApplied> => {
    const user = requireUser(req);
    const { templateId, rowIds } = parseBody(applyRowTemplateInput, req.body);
    const { page: database } = requireDatabase(db, user.id, req.params.id, "viewer");
    const template = listRowTemplates(db, database.id).find((tpl) => tpl.id === templateId);
    if (!template || !atLeast(getPageRole(db, user.id, template.id), "viewer")) throw notFound();
    const properties = listProperties(db, database.id);
    const title = properties.find((p) => p.type === "title")!;
    const several = rowIds.length > 1;
    if (several) {
      const ids = [template.id, ...listDescendants(db, template.id, { keptRows: true }).map((p) => p.id)];
      const bytes = db.select({ sum: sql<number>`total(${attachments.size})` }).from(attachments).where(sql`${attachments.pageId} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`).get()!.sum;
      // A single one always may, as a new row does.
      if (ids.length * rowIds.length > TEMPLATE_COPIES.pages || bytes * rowIds.length > TEMPLATE_COPIES.bytes) throw new HttpError(400, "template_too_large", t("error.templateTooLarge"));
    }

    /** Null for a row that is left as it is; the cells it held and holds, when they changed. */
    const fill = async (rowId: string): Promise<{ changed: { before: Record<string, unknown>; after: Record<string, unknown> } | null } | null> => {
      if (!getRowPage(db, database.id, rowId) || getPageMeta(db, rowId)?.locked || !atLeast(getPageRole(db, user.id, rowId), "editor")) return null;
      let copy: NonNullable<Awaited<ReturnType<typeof copyTreeCounted>>["filled"]>;
      try {
        // Nobody who is mentioned in it is told a hundred times: see the rows of a script below.
        const target = { workspaceId: database.workspaceId, parentId: database.id, position: 0, userId: user.id, keepsButtons: true, tellsLater: several };
        copy = (await copyTreeCounted(db, app.collab, app.config.dataDir, template.id, target, { pageId: rowId, add: true })).filled!;
      } catch (err) {
        // Locked or gone while the files were copied: nothing was written.
        if (err instanceof HttpError && (err.statusCode === 404 || err.statusCode === 423)) return null;
        throw err;
      }
      const before = rowSnapshot(db, database.id, rowId);
      const filled = db.transaction((tx) => {
        const cells = cellsToFill(tx, database.id, properties, rowId, copy.cells);
        dropLinksElsewhere(user.id, properties, cells);
        if (!Object.keys(cells).length) return false;
        writeCells(tx, database.id, properties, rowId, cells, writer(req), { own: new Set(rowIds) });
        return true;
      });
      if (!fromAutomation(req)) noteOrigin(db, database.id, rowId, changeOrigin(req));
      const after = rowSnapshot(db, database.id, rowId);
      return { changed: before && after && (filled || copy.titled) ? { before: copy.titled ? { ...before, [title.id]: "" } : before, after } : null };
    };
    const apply = async () => {
      const changes: { rowId: string; before: Record<string, unknown>; after: Record<string, unknown> }[] = [];
      let applied = 0;
      let ran = false;
      try {
        for (const rowId of rowIds) {
          const done = await fill(rowId);
          if (done) applied++;
          if (done?.changed) changes.push({ rowId, ...done.changed });
          // The others get their turn in between: a hundred copies take seconds.
          await nextTurn();
        }
      } finally {
        // Also for the rows that were done before one failed.
        if (!fromAutomation(req)) ran = await app.automations.rowsChanged(changes.map((change) => ({ databaseId: database.id, ...change, ...changeOrigin(req) })));
      }
      if (!applied) throw new HttpError(403, "cannot_apply_template", t("error.templateRowsReadOnly"));
      return { applied, skipped: rowIds.length - applied, ...(ran ? { automationsRan: true as const } : {}) };
    };
    // Two people may press it on the same empty row: it would get the content twice.
    const answer = await oneCallAtATime(app, `template:${several ? user.id : rowIds[0]}`, apply);
    if (!answer) throw new HttpError(429, "template_running", t("error.templateRunning"));
    return answer;
  });

  app.get<{ Params: { id: string; rowId: string }; Querystring: { includeFileProperties?: string; includeRowRevision?: string } }>("/:id/rows/:rowId", async (req) => {
    const user = requireUser(req);
    // Reading a row only needs access to the row (it may have been shared on its own).
    const { role } = requireRow(db, user.id, req.params.id, req.params.rowId, "viewer");
    const properties = listProperties(db, req.params.id);
    const row = db.select().from(pages).where(eq(pages.id, req.params.rowId)).get()!;
    const data = toRow(row, properties);
    applyColumnCovers(db, properties, [data]);
    const { related, rollupTargets } = enrichRows(db, properties, [data], canReadAs(db, user.id));
    // Whether the reader may change the columns too (an editor of the database, which is not locked): the role above
    // may come from a share of the row alone.
    const database = getPageMeta(db, req.params.id);
    const databaseRole = getPageRole(db, user.id, req.params.id);
    const propertiesEditable = !!database && !database.locked && atLeast(databaseRole, "editor");
    // What an empty row can be filled from, the one for new rows first.
    const templates = !row.template && atLeast(databaseRole, "viewer") ? listRowTemplates(db, req.params.id) : [];
    const first = templates.find((tpl) => tpl.id === database?.defaultTemplateId);
    return {
      properties,
      row: data,
      role,
      propertiesEditable,
      templates: first ? [first, ...templates.filter((tpl) => tpl !== first)] : templates,
      ...(req.query.includeFileProperties === "true" ? { fileProperties: readFileProperties(db, properties, data) } : {}),
      ...(req.query.includeRowRevision === "true" && !row.template ? { revision: rowRevision(db, req.params.id, data.id, properties) } : {}),
      people: collectPeople(db, properties, [data], rollupTargets),
      related,
      rollupTargets,
    };
  });

  // `?previous=true`: also what the changed cells held, and the row's revision now, for a way back.
  app.patch<{ Params: { id: string; rowId: string }; Querystring: { previous?: string } }>("/:id/rows/:rowId", async (req) => {
    const user = requireUser(req);
    const input = parseBody(rowInput, req.body);
    const named = Object.keys(input.values);
    const bulk = bulkRequest(req, "update");
    const { page: row } = requireRow(db, user.id, req.params.id, req.params.rowId, "editor");
    const properties = listProperties(db, req.params.id);
    const key: ReceiptKey | undefined = bulk && { userId: user.id, databaseId: req.params.id, operationId: bulk.operationId };
    const fingerprint = bulk && digest({ kind: "update", rowId: req.params.rowId, input, expectedRevision: bulk.expectedRevision ?? null, conflictPolicy: bulk.conflictPolicy ?? "require_revision" });
    if (bulk) {
      if (row.template) throw notFound();
      if (input.title !== undefined || input.templateId !== undefined || input.after !== undefined || (req.body as { markdown?: unknown }).markdown !== undefined) throw new HttpError(400, "invalid_bulk_input", "Use values and revision guard.");
      assertUnambiguousValues(properties, input.values);
    }
    input.values = valuesByIds(properties, input.values, personFinder(db, user.id));
    checkRelationAccess(user.id, properties, input.values);
    if (key) {
      const prior = findReceipt(db, key);
      if (prior) return bulkResponse(priorResult(prior, fingerprint!, receiptVisibility(user.id, req.params.id, prior.rowId)));
    }
    assertUnlocked(row);
    const { values, title } = validateValues(db, properties, req.params.rowId, input.values);
    checkRoleLinks(db, req.params.id, properties, req.params.rowId, values);
    // What the cells must still hold: how the server gives them back what they held before (ai-undo.ts), and how a widget of the
    // Android app changes a status that it showed a while ago (device-lists.ts).
    const { expected: said, expectedRevision } = parseBody(z.object({ expected: expectedCells, expectedRevision: revision.optional() }), req.body);
    if (said) assertUnambiguousValues(properties, said);
    const expected = said && expectedByIds(properties, said, personFinder(db, user.id), (value) => fileEntries(db, req.params.rowId, value));
    const cellsNow = () => toRow(db.select().from(pages).where(eq(pages.id, req.params.rowId)).get()!, properties).values;
    const before = req.query.previous === "true" ? cellsNow() : null;
    let previous: Record<string, unknown> | undefined;
    {
      // Values declared unique: checked with the row as it will be, before a receipt is reserved. Nothing awaits between
      // this check and the write, so no other writer can get in between.
      const next = { ...(db.select({ props: pages.props }).from(pages).where(eq(pages.id, req.params.rowId)).get()?.props ?? {}) } as Record<string, unknown>;
      for (const [k, v] of Object.entries(values)) {
        if (v === null) delete next[k];
        else next[k] = v;
      }
      assertUnique(db, req.params.id, req.params.rowId, next, Object.keys(values), visibleRow(user.id, req.params.id));
    }
    const snapshot = rowSnapshot(db, req.params.id, req.params.rowId);
    if (key) {
      const reservation = reserveReceipt(db, { ...key, kind: "update", rowId: req.params.rowId, digest: fingerprint! }, lifecycle());
      if (!reservation.fresh) return bulkResponse(priorResult(reservation.receipt, fingerprint!, receiptVisibility(user.id, req.params.id, reservation.receipt.rowId)));
    }
    try {
      const applied = db.transaction((tx) => {
        // Read as they are written, so that an edit of this very moment is never written over.
        const changed = expected ? cellsChanged(tx, req.params.id, req.params.rowId, expected) : [];
        if (changed.length) throw new HttpError(409, "cells_changed", t(isInternal(req.headers) ? "error.aiProposalChanged" : "error.cellsChanged"), { changed });
        if (expectedRevision && (row.template || rowRevision(tx, req.params.id, req.params.rowId, listProperties(tx, req.params.id)) !== expectedRevision)) throw new HttpError(409, "stale_revision", t("error.cellsChanged"));
        if (key && bulk?.expectedRevision && rowRevision(tx, req.params.id, req.params.rowId, listProperties(tx, req.params.id)) !== bulk.expectedRevision) {
          markConflict(tx, key, lifecycle());
          return false;
        }
        const written = writeCells(tx, req.params.id, properties, req.params.rowId, values, writer(req), { title: title ?? input.title, icon: input.icon });
        writeCheck(req.headers)?.(written);
        if (key) markCore(tx, key);
        return true;
      });
      if (!applied) return bulkResponse({ status: "conflict", code: "stale_revision" });
      if (before) previous = previousCells(db, properties, named, before, cellsNow());
      if (!fromAutomation(req)) noteOrigin(db, req.params.id, req.params.rowId, changeOrigin(req));
      const after = rowSnapshot(db, req.params.id, req.params.rowId);
      const ran =
        !!snapshot &&
        !!after &&
        !fromAutomation(req) &&
        (await app.automations.rowChanged({ databaseId: req.params.id, rowId: req.params.rowId, before: snapshot, after, ...changeOrigin(req) }));
      if (key) {
        if (!receiptVisibility(user.id, req.params.id, req.params.rowId)) throw notFound();
        const historicalRevision = rowRevision(db, req.params.id, req.params.rowId, listProperties(db, req.params.id));
        db.transaction(tx => {
          recordActivity(tx, { userId: user.id, agent: req.tokenScope!.name, action: "row.update", pageId: req.params.rowId });
          completeReceipt(tx, key, historicalRevision, lifecycle());
        });
        return { ...bulkResponse({ status: "committed", rowId: req.params.rowId, historicalRevision }), ...(previous ? { previous } : {}) };
      }
      // Steps that ran may have added or changed other rows: the app then reads the database again.
      return {
        ...rowResponse(user.id, req.params.id, req.params.rowId),
        ...(ran ? { automationsRan: true } : {}),
        ...(previous ? { previous, ...(row.template ? {} : { revision: rowRevision(db, req.params.id, req.params.rowId, listProperties(db, req.params.id)) }) } : {}),
      };
    } catch (error) {
      if (!key) throw error;
      req.log.error({ err: error }, "Bulk update did not reach its completion boundary");
      return bulkResponse({ status: "indeterminate", code: "operation_incomplete" });
    }
  });

  // One column of several rows at once, for the rows ticked in a table: all of them or none. And the way back, to what each of
  // them held, but for the rows that somebody has changed since. In the app only: a token changes rows with its receipts.
  app.post<{ Params: { id: string } }>("/:id/rows/update", { bodyLimit: ROWS_EDIT_BYTES, onRequest: async (req) => void requireUser(req) }, async (req): Promise<RowsEdited> => {
    const user = requireUser(req);
    const input = parseBody(editRowsInput, req.body);
    const databaseId = req.params.id;
    const back = "back" in input ? input.back : null;
    const open = back?.filter(({ rowId }) => {
      const page = getPageMeta(db, rowId);
      return page?.kind === "row" && page.parentId === databaseId && !page.template && !page.locked && atLeast(getPageRole(db, user.id, rowId), "editor");
    });
    // Nothing of the database is told to somebody who may not even see it.
    if (open && !open.length) requireDatabase(db, user.id, databaseId, "viewer");
    for (const id of "ids" in input ? input.ids : []) {
      const { page } = requireRow(db, user.id, databaseId, id, "editor");
      if (page.template) throw notFound();
      if (page.locked) throw new HttpError(423, "locked", t("error.rowLocked", { row: page.title || t("common.untitled") }));
    }
    const properties = listProperties(db, databaseId);
    const prop = properties.find((p) => p.id === input.propertyId);
    if (!prop) throw new HttpError(400, "unknown_property", t("error.unknownProperty"));
    checkRelationAccess(user.id, properties, { [prop.id]: null });
    const next = new Map<string, NextCell>();
    if ("ids" in input) {
      const cell = givenCell(db, properties, prop, input.value, input.mode);
      for (const id of input.ids) next.set(id, cell);
    } else {
      if (prop.type !== input.type || !rowsEditModes(prop).length) throw new HttpError(409, "column_changed", t("error.columnChanged", { name: prop.name }));
      for (const { rowId, before, after } of open ?? []) next.set(rowId, (now) => (sameCell(now, after) ? formerCell(db, prop, before) : undefined));
    }
    const { written, cells } = editRows(db, databaseId, properties, prop, next, writer(req), {
      visible: visibleRow(user.id, databaseId),
      staying: back?.map(({ rowId }) => rowId).filter((rowId) => !next.has(rowId)),
      onWritten: writeCheck(req.headers),
    });
    if (!fromAutomation(req)) for (const { rowId } of written) noteOrigin(db, databaseId, rowId, changeOrigin(req));
    const ran = !fromAutomation(req) && (await app.automations.rowsChanged(written.map((row) => ({ databaseId, ...row, ...changeOrigin(req) }))));
    const done = new Set(written.map(({ rowId }) => rowId));
    return {
      changed: written.length,
      // Not those that the change had left as they were.
      stayed: back?.filter(({ rowId, before, after }) => !done.has(rowId) && !sameCell(before, after)).length ?? 0,
      cells,
      ...(ran ? { automationsRan: true as const } : {}),
    };
  });

  // Copies a row (cells, content, subpages, files) right after it.
  app.post<{ Params: { id: string; rowId: string } }>("/:id/rows/:rowId/duplicate", async (req) => {
    const user = requireUser(req);
    const { page: database } = requireDatabase(db, user.id, req.params.id, "editor");
    requireRow(db, user.id, database.id, req.params.rowId, "viewer");
    const source = db.select({ template: pages.template }).from(pages).where(eq(pages.id, req.params.rowId)).get();
    if (!source || source.template) throw notFound();
    const properties = listProperties(db, database.id);
    const { pageId: id, leftOut } = await copyTreeCounted(db, app.collab, app.config.dataDir, req.params.rowId, {
      workspaceId: database.workspaceId,
      parentId: database.id,
      position: nextPosition(db, database.workspaceId, database.id),
      userId: user.id,
    });
    const unlinked = db.transaction((tx) => {
      const props = (tx.select({ props: pages.props }).from(pages).where(eq(pages.id, id)).get()?.props ?? {}) as Record<string, CellValue>;
      // The copy gets a number of its own.
      // Sub-items stay with their parent: the copy has none.
      // Values declared unique are left empty in the copy.
      // Its two-way links stay where the person may write.
      const constrained = new Set(listUniqueConstraints(tx, database.id).flatMap((c) => c.propertyIds));
      const ids = properties.filter((p) => (p.type === "unique_id" || p.config.role === "children" || constrained.has(p.id)) && p.id in props);
      for (const p of ids) delete props[p.id];
      const elsewhere = dropLinksElsewhere(user.id, properties, props);
      if (elsewhere.length || ids.length) tx.update(pages).set({ props }).where(eq(pages.id, id)).run();
      // Two-way relations: the linked rows point to the copy too.
      for (const p of properties) if (p.type === "relation" && Array.isArray(props[p.id]) && (props[p.id] as string[]).length) syncTwin(tx, p, id, [], props[p.id] as string[], whose(req));
      placeRow(tx, database.id, id, req.params.rowId);
      return elsewhere.map((p) => p.name);
    });
    assignUniqueIds(db, database.id);
    let ran = false;
    if (!fromAutomation(req)) {
      const after = rowSnapshot(db, database.id, id);
      if (after) ran = await app.automations.rowChanged({ databaseId: database.id, rowId: id, before: null, after, ...changeOrigin(req) });
    }
    return {
      ...rowResponse(user.id, database.id, id),
      ...(ran ? { automationsRan: true } : {}),
      ...(leftOut || unlinked.length ? { leftOut: { ...leftOut, ...(unlinked.length ? { links: unlinked } : {}) } } : {}),
    };
  });

  // Changes the manual order of the rows (used by views without a sort).
  app.post<{ Params: { id: string; rowId: string } }>("/:id/rows/:rowId/move", async (req) => {
    const user = requireUser(req);
    const { after } = parseBody(moveRowInput, req.body);
    requireDatabase(db, user.id, req.params.id, "editor");
    requireRow(db, user.id, req.params.id, req.params.rowId, "editor");
    db.transaction((tx) => placeRow(tx, req.params.id, req.params.rowId, after));
    return { ok: true };
  });

  // Moves rows to the trash (they can be restored from there like any page).
  app.post<{ Params: { id: string } }>("/:id/rows/delete", async (req) => {
    const user = requireUser(req);
    const { ids } = parseBody(z.object({ ids: z.array(z.string()).min(1).max(ROWS_AT_ONCE_MAX) }), req.body);
    const rows = ids.map((id) => requireRow(db, user.id, req.params.id, id, "editor").page);
    // The rows as they are, for automations that run when a row is removed: read before they go (an automation's own
    // removals set nothing off).
    const origin = changeOrigin(req);
    const removed = fromAutomation(req) ? [] : removedRows(db, req.params.id, ids, origin.origin);
    db.transaction((tx) => {
      for (const row of rows) letGoOfOtherSpaces(tx, row);
      tx.update(pages)
        .set({ deletedAt: new Date(), deletedBy: user.id })
        .where(and(inArray(pages.id, ids), eq(pages.parentId, req.params.id)))
        .run();
    });
    // Asked for before what may fail. Only the editors concerned: calendars kept in step remove rows by themselves, at any time.
    (req.afterReply ??= []).push(() => app.collab.closeTree(ids));
    if (removed.length) await app.automations.rowsRemoved(removed.map((row) => ({ databaseId: req.params.id, rowId: row.id, row, ...origin })));
    return { ok: true };
  });

  // --- Views ---

  app.patch<{ Params: { id: string; viewId: string } }>("/:id/views/:viewId", async (req) => {
    const user = requireUser(req);
    const input = parseBody(updateViewInput, req.body);
    const view = db
      .select()
      .from(databaseViews)
      .where(and(eq(databaseViews.id, req.params.viewId), eq(databaseViews.databaseId, req.params.id)))
      .get();
    requireViewEditor(db, user.id, req.params.id, ownerOf(view));
    if (!view) throw notFound();
    const owner = ownerOf(view);
    if (owner && (input.configPatch !== undefined || input.config?.previewPropertyId !== undefined)) {
      const matches = pageBlocks(readContent(app.collab, db, owner.pageId)).filter(({ node }) =>
        node.type === "databaseBlock" && node.attrs?.linked === true && node.attrs?.linkId === owner.blockId);
      if (matches.length !== 1 || matches[0]!.node.attrs?.pageId !== req.params.id) throw notFound();
    }
    const properties = listProperties(db, req.params.id);
    const named = (c: typeof input.config) => (c ? withOptionIds(properties, c) : c);
    const config = input.configPatch === undefined ? named(input.config) : mergeViewConfig(view.config, named(input.configPatch)!);
    if (input.configPatch !== undefined) validatePreviewSelection(properties, input.type ?? view.type, input.configPatch.previewPropertyId);
    else if (input.config?.previewPropertyId !== view.config.previewPropertyId) validatePreviewSelection(properties, input.type ?? view.type, input.config?.previewPropertyId);
    if (input.configPatch !== undefined) validateBodyPreview(input.type ?? view.type, input.configPatch.bodyPreview);
    else if (input.config !== undefined && input.config.bodyPreview !== view.config.bodyPreview) validateBodyPreview(input.type ?? view.type, input.config.bodyPreview);
    if (input.configPatch !== undefined) validateRowLimit(input.type ?? view.type, input.configPatch.rowLimit);
    else if (input.config !== undefined && input.config.rowLimit !== view.config.rowLimit) validateRowLimit(input.type ?? view.type, input.config.rowLimit);
    if (config !== undefined) validateIdentityConfig(db, properties, config, canReadAs(db, user.id));
    const changes = {
      ...(input.name ? { name: input.name } : {}),
      ...(input.type ? { type: input.type } : {}),
      ...(config !== undefined ? { config } : {}),
      ...(input.position !== undefined ? { position: input.position } : {}),
    };
    if (Object.keys(changes).length) db.update(databaseViews).set(changes).where(eq(databaseViews.id, view.id)).run();
    // After the other settings: what is confirmed is the view as this request leaves it.
    if (input.markImportReviewed) markImportedViewReviewed(db, view.id);
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>("/:id/views", async (req) => {
    const user = requireUser(req);
    const input = parseBody(createViewInput, req.body);
    const owner = input.owner ?? null;
    requireViewEditor(db, user.id, req.params.id, owner);
    let config: Record<string, unknown> = {};
    if (input.duplicateOf) {
      // Any view of the database: a linked view may start from one of the original's.
      const source = findView(db, req.params.id, input.duplicateOf);
      if (!source) throw notFound();
      if (hasRelationIdentityFilters(source.config)) {
        const sourceOwner = ownerOf(db.select().from(databaseViews).where(eq(databaseViews.id, source.id)).get());
        if (sourceOwner) requirePageRole(db, user.id, sourceOwner.pageId, "viewer");
        validateIdentityConfig(db, listProperties(db, req.params.id), source.config, canReadAs(db, user.id));
      }
      config = source.config as Record<string, unknown>;
    }
    const last = db.select({ p: max(databaseViews.position) }).from(databaseViews).where(viewScope(req.params.id, owner)).get();
    const view = { id: randomUUID(), databaseId: req.params.id, name: input.name, type: input.type, config, position: (last?.p ?? -1) + 1 };
    db.insert(databaseViews)
      .values({ ...view, ownerPageId: owner?.pageId ?? null, ownerBlockId: owner?.blockId ?? null })
      .run();
    return { view: { id: view.id, name: view.name, type: view.type, config: view.config, position: view.position } };
  });

  app.delete<{ Params: { id: string; viewId: string } }>("/:id/views/:viewId", async (req) => {
    const user = requireUser(req);
    const view = db
      .select()
      .from(databaseViews)
      .where(and(eq(databaseViews.id, req.params.viewId), eq(databaseViews.databaseId, req.params.id)))
      .get();
    const owner = ownerOf(view);
    requireViewEditor(db, user.id, req.params.id, owner);
    if (!view) throw notFound();
    const views = db.select({ id: databaseViews.id }).from(databaseViews).where(viewScope(req.params.id, owner)).all();
    if (views.length === 1) throw new HttpError(400, "last_view", t("error.lastView"));
    assertConfirmed(removalGuard(req.query), { name: view.name });
    db.delete(databaseViews).where(eq(databaseViews.id, req.params.viewId)).run();
    return { ok: true };
  });

  // --- A database block that becomes a simple table ---

  const simpleTableInput = z.object({ page: z.string().min(1).max(64), block: z.string().max(100).optional(), view: z.string().max(64).optional(), tz: z.string().max(64).optional() }).strict();
  /**
   * Its rows as text, for the app to put in the place of the block: for whoever may read the database and write in the page, which has to
   * have that block. `own`: the database is this page's, and goes to the trash with it. `others`: it shows something of other databases, which
   * not everybody who can open the page may be able to read.
   */
  const tableFor = (userId: string, databaseId: string, asked: unknown) => {
    const { page, block, view, tz } = parseBody(simpleTableInput, asked);
    const { page: database, role } = requireDatabase(db, userId, databaseId, "viewer");
    const { page: host } = requirePageRole(db, userId, page, "editor");
    assertUnlocked(host);
    if (!showsDatabase(app.collab, db, host.id, database.id, block || null)) throw notFound();
    const views = listViews(db, database.id, block ? { pageId: host.id, blockId: block } : null);
    const { cells, others } = simpleTable(db, userId, database.id, views, view || null, tz && isTimeZone(tz) ? tz : serverTimeZone());
    return { host, others, table: { title: database.title, cells, own: !block && database.parentId === host.id && role === "full", others: others.length > 0 } };
  };

  // For the question before it.
  app.get<{ Params: { id: string } }>("/:id/simple-table", async (req, reply) => {
    const { table } = tableFor(requireUser(req).id, req.params.id, req.query);
    reply.header("cache-control", "private, no-store");
    return table;
  });

  // Once the person has said yes: the rows as they are now, as somebody may have changed them while the question stood. Whose words they are
  // is noted in the page before it has them.
  app.post<{ Params: { id: string } }>("/:id/simple-table", async (req) => {
    const user = requireUser(req);
    const { host, others, table } = tableFor(user.id, req.params.id, req.body);
    noteWordsOfRows(db, user.id, req.params.id, others, host.id);
    return table;
  });

  // --- Export / import ---

  app.get<{ Params: { id: string }; Querystring: { viewId?: string; format?: string; sep?: string } }>("/:id/export", async (req, reply) => {
    const user = requireUser(req);
    const { page, role } = requireDatabase(db, user.id, req.params.id, "viewer");
    // `format=whispmind` (or `format=nootion`, its name before the rename): the whole database as a zip that can be
    // imported again (database-transfer.ts).
    if (req.query.format === "whispmind" || req.query.format === "nootion") {
      audit(db, req, { action: "export.database", target: { type: "page", id: page.id, label: page.title } });
      return sendDatabaseExport(app, reply, user.id, page.id);
    }
    return sendDatabaseRows(db, reply, user.id, page, role, req.query.format === "json" ? "json" : req.query.sep === "semicolon" ? "csv_semicolon" : "csv", req.query.viewId);
  });

  const csvInput = z.object({
    csv: z.string().min(1).optional(),
    /** Instead of `csv`: a file attached to a page that the person can read. */
    attachmentId: z.string().min(1).max(64).optional(),
    createColumns: z.boolean().default(true),
    createOptions: z.boolean().default(true),
    /** Which column a header stands for, where it has another name. */
    columns: z.record(z.string().max(200), z.string().max(200)).optional(),
    own: z.boolean().optional(),
  });
  /** The text of a CSV file that is attached to a page the person can read. */
  const attachedText = async (userId: string, attachmentId: string): Promise<string> => {
    const file = db.select().from(attachments).where(eq(attachments.id, attachmentId)).get();
    if (!file) throw notFound();
    requirePageRole(db, userId, file.pageId, "viewer");
    if (file.size > IMPORT_MAX_BYTES) throw new HttpError(413, "too_large", t("error.fileTooLarge", { max: IMPORT_MAX_BYTES / 1024 / 1024 }));
    const text = await fileStore(app.config.dataDir).withLocalFile(file.id, async (local) => decode(await readFile(local), null, false, false));
    if (text === null) throw notFound();
    // A spreadsheet or a picture, say: no text has such a sign.
    if (text.includes("\0")) throw new HttpError(400, "not_csv", t("error.emptyCsv"));
    return text;
  };

  // `?dryRun=true` only says what would come of it. A token is told more of it than the app, which shows the rows right away.
  app.post<{ Params: { id: string }; Querystring: { dryRun?: string } }>("/:id/import", async (req) => {
    const user = requireUser(req);
    const input = parseBody(csvInput, req.body);
    if ((input.csv === undefined) === (input.attachmentId === undefined)) throw new HttpError(400, "invalid_input", "Give `csv` or `attachmentId`.");
    const dryRun = req.query.dryRun === "true";
    const own = saysOwn(req, input.own);
    // An import may add columns and options: not into a locked database.
    requireDatabase(db, user.id, req.params.id, "editor", { structure: true });
    const { text, above } = fromHeaders(input.csv ?? (await attachedText(user.id, input.attachmentId!)), Object.keys(input.columns ?? {}));
    const csv = parseCsv(text);
    // Once more: reading the file took its time.
    const { page: database } = requireDatabase(db, user.id, req.params.id, "editor", { structure: true });
    if (csv.length < 2) throw new HttpError(400, "empty_csv", t("error.emptyCsv"));
    if (csv.length - 1 > IMPORT_MAX_ROWS) throw new HttpError(400, "too_many_rows", t("error.tooManyRows", { max: IMPORT_MAX_ROWS }));
    const properties = listProperties(db, database.id);
    const columns = new Map(
      Object.entries(input.columns ?? {}).map(([header, named]) => {
        const prop = findProperty(properties, named);
        if (!prop) throw unknownColumn(properties, named);
        return [header.trim().toLowerCase(), prop.name];
      }),
    );
    const plan = planImport(db, properties, csv, {
      columns,
      createColumns: input.createColumns,
      createOptions: input.createOptions,
      // For an app or agent only those that it is told of, as where it names somebody in a row (personFinder).
      people: req.tokenScope ? new Set(peopleInReach(db, user.id).map(({ id }) => id)) : knownUserIds(db, user),
      canLink: (p) => atLeast(getPageRole(db, user.id, p.config.databaseId!), p.config.twinPropertyId ? "editor" : "viewer"),
    });
    const added = new Set<string>();
    const write = () => db.transaction((tx) => {
      let position = (tx.select({ max: max(databaseProperties.position) }).from(databaseProperties).where(eq(databaseProperties.databaseId, database.id)).get()?.max ?? -1) + 1;
      const newIds = new Map<string, string>();
      for (const c of plan.newColumns) {
        const id = randomUUID();
        newIds.set(`new:${c.index}`, id);
        tx.insert(databaseProperties).values({ id, databaseId: database.id, name: c.name, type: c.type, config: c.config, position: position++ }).run();
      }
      for (const [propId, options] of plan.options) {
        const prop = properties.find((p) => p.id === propId)!;
        tx.update(databaseProperties).set({ config: { ...prop.config, options } }).where(eq(databaseProperties.id, propId)).run();
      }
      let rowPosition = nextPosition(db, database.workspaceId, database.id);
      // One statement for all rows: what each of them takes in memory is given back only after the request.
      const addRow = tx
        .insert(pages)
        .values({
          id: sql.placeholder("id"),
          kind: "row",
          workspaceId: database.workspaceId,
          parentId: database.id,
          title: sql.placeholder("title"),
          props: sql.placeholder("props"),
          position: sql.placeholder("position"),
          createdBy: user.id,
        })
        .prepare();
      for (const row of plan.rows) {
        const values = Object.fromEntries(Object.entries(row.values).map(([k, v]) => [newIds.get(k) ?? k, v]));
        const id = randomUUID();
        added.add(id);
        addRow.run({ id, title: row.title, props: values, position: rowPosition++ });
        for (const p of properties) if (p.type === "relation" && values[p.id]) syncTwin(tx, p, id, [], values[p.id] as string[], whose(req));
      }
      // Unique constraints, as for rows added one by one: a repeated value refuses the whole import.
      // Read through `db`: the same connection, so it sees the rows just written in this transaction.
      assertUniqueAfterImport(db, database.id, added, visibleRow(user.id, database.id));
      // The file may be anybody's, unless the person says it is theirs; so are the names of its columns and options.
      if (!own) noteOutside(db, plan.newColumns.length || plan.options.size ? [database.id] : added, "import");
      // Written and taken back: so it is known whether a value would be there twice.
      if (dryRun) throw new OnlyTried();
    });
    triedOr(dryRun, write);
    if (!dryRun) {
      assignUniqueIds(db, database.id);
      if (own) noteOwnImport(req, { type: "page", id: database.id, label: database.title });
    }
    return {
      ...(dryRun ? { dryRun } : {}),
      imported: plan.rows.length,
      createdColumns: plan.newColumns.map((c) => c.name),
      ignoredColumns: plan.ignored,
      ...(dryRun || req.tokenScope
        ? {
            ...(above ? { linesAbove: above } : {}),
            matchedColumns: Object.fromEntries(plan.matched.map(({ header, column }) => [header, column])),
            createdOptions: Object.fromEntries(plan.newOptions),
            droppedValues: Object.fromEntries(plan.dropped),
            ...(dryRun ? {} : { rowIds: [...added] }),
          }
        : {}),
    };
  });
};
