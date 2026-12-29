import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import {
  CUSTOM_ICON_PREFIX,
  DESCRIPTION_MAX,
  ICON_MAX_BYTES,
  NOTION_DETAILS_MAX,
  OPTION_COLORS,
  STATUS_GROUPS,
  cutFileName,
  normalizeOptions,
  t,
  type StatusGroup,
  type NotionImportDetail,
  type NotionImportJob,
  type CalcFunction,
  type CellValue,
  type DatabaseProperty,
  type PropertyConfig,
  type PropertyType,
  type SelectOption,
} from "@whispmind/shared";
import type { Db } from "../db/index.js";
import { attachments, customIcons, databaseProperties, databaseViews, notionLinks, notionPropertyLinks, pages, users } from "../db/schema.js";
import { imageExtension } from "../images.js";
import { iconsDir } from "../routes/icons.js";
import { fileStore, holdFiles } from "../files.js";
import { readContent, type Collab, type ProseMirrorNode } from "../collab.js";
import { pageBlocks } from "../dashboard-blocks.js";
import { checkFormula, listProperties } from "../databases.js";
import { nextPosition } from "../pages.js";
import { noteOutside } from "../ai-outside.js";
import { ImportGuard, ImportWriteConflict, complete, type ImportTarget } from "./import-guard.js";
import { decideImportMutation, importFingerprint, type ImportConflictReason } from "./provenance.js";
import {
  NotionClient,
  NotionError,
  type NotionDatabase,
  type NotionIcon,
  type NotionPage,
  type NotionPropertySchema,
  type NotionPropertyValue,
  type Parent,
} from "./api.js";
import { blocksToDoc, fileName, plainText, type BlockTree } from "./blocks.js";
import { FormulaTranslationError, translateFormula } from "./formula.js";
import { persistImportedViews, importedLinkId, type ViewImportScope } from "./view-import.js";
import { FidelityReadError, linkedPlacement, notionObjectId, unsupportedLinkedContainer } from "./fidelity-api.js";
import type { ViewConversionContext } from "./view-convert.js";
import { findByPropertyId, samePropertyId } from "./property-id.js";

export type ImportJob = NotionImportJob & { userId: string };

export interface ImportOptions {
  db: Db;
  collab: Collab;
  client: NotionClient;
  dataDir: string;
  maxFileBytes: number;
  /** Hosts files may be downloaded from (Notion's storage); other files stay links. */
  fileHosts: (url: URL) => boolean;
  workspaceId: string;
  /** Where top-level Notion pages go: a page of the space, or its root. */
  parentId: string | null;
  userId: string;
  /** Whether that person says they wrote it themselves: else what is made or changed is noted as from outside (ai-outside.ts). */
  own?: boolean;
  job: ImportJob;
  /** Reconsider source units without replacing local edits or existing collaborative content. */
  refresh?: boolean;
  /** Progress lines for the server's log. */
  log?: (message: string, data?: Record<string, unknown>) => void;
}

type Item = { kind: "page"; page: NotionPage } | { kind: "database"; database: NotionDatabase } | { kind: "row"; page: NotionPage; databaseId: string };

const NUMBER_FORMATS: Record<string, string> = {
  dollar: "USD",
  canadian_dollar: "CAD",
  euro: "EUR",
  pound: "GBP",
  yen: "JPY",
  ruble: "RUB",
  rupee: "INR",
  won: "KRW",
  yuan: "CNY",
  real: "BRL",
  lira: "TRY",
  rupiah: "IDR",
  franc: "CHF",
  hong_kong_dollar: "HKD",
  new_zealand_dollar: "NZD",
  krona: "SEK",
  norwegian_krone: "NOK",
  mexican_peso: "MXN",
  rand: "ZAR",
  new_taiwan_dollar: "TWD",
  danish_krone: "DKK",
  zloty: "PLN",
  baht: "THB",
  forint: "HUF",
  koruna: "CZK",
  shekel: "ILS",
  chilean_peso: "CLP",
  philippine_peso: "PHP",
  dirham: "AED",
  colombian_peso: "COP",
  riyal: "SAR",
  ringgit: "MYR",
  leu: "RON",
  argentine_peso: "ARS",
  uruguayan_peso: "UYU",
  singapore_dollar: "SGD",
};

const ROLLUP_FUNCTIONS: Record<string, CalcFunction | "show_original"> = {
  show_original: "show_original",
  count: "count_all",
  count_values: "count_values",
  unique: "count_unique",
  empty: "count_empty",
  not_empty: "count_not_empty",
  percent_empty: "percent_empty",
  percent_not_empty: "percent_not_empty",
  sum: "sum",
  average: "average",
  median: "median",
  min: "min",
  max: "max",
  range: "range",
  earliest_date: "earliest",
  latest_date: "latest",
  date_range: "date_range",
  checked: "checked",
  unchecked: "unchecked",
  percent_checked: "percent_checked",
  percent_unchecked: "percent_unchecked",
};

/** Notion's ids, with or without dashes, in one form. */
export const normId = (id: string) => id.replace(/-/g, "").toLowerCase();

const colorOf = (c: string): SelectOption["color"] => ((OPTION_COLORS as readonly string[]).includes(c) ? (c as SelectOption["color"]) : "gray");
const toOptions = (options: { id: string; name: string; color: string }[] = []): SelectOption[] =>
  options.filter((o) => o.name.trim()).map((o) => ({ id: (o.id || randomUUID()).slice(0, 64), name: o.name.trim().slice(0, 100), color: colorOf(o.color) }));

/**
 * Category of each option of a Notion status column, by option id. Notion always has three groups,
 * in workflow order (To-do, In progress, Complete), whose names depend on the language.
 */
export function statusGroups(status: NotionPropertySchema["status"]): Map<string, StatusGroup> {
  const out = new Map<string, StatusGroup>();
  const byName: Record<string, StatusGroup> = { "to-do": "todo", "to do": "todo", "in progress": "in_progress", complete: "done", done: "done" };
  (status?.groups ?? []).forEach((g, i) => {
    const group = byName[g.name.trim().toLowerCase()] ?? STATUS_GROUPS[Math.min(i, STATUS_GROUPS.length - 1)]!;
    for (const id of g.option_ids ?? []) out.set(id, group);
  });
  return out;
}

/** A Notion status column's options, with their categories. */
const toStatusOptions = (status: NotionPropertySchema["status"]): SelectOption[] => {
  const groups = statusGroups(status);
  return normalizeOptions(
    "status",
    toOptions(status?.options).map((o) => ({ ...o, group: groups.get(o.id) ?? "todo" })),
  );
};

const emojiOf = (icon: NotionIcon) => (icon?.type === "emoji" ? icon.emoji : null);

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const nonempty = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const idObject = (value: unknown) => record(value) && nonempty(value.id);
const validText = (value: unknown) => Array.isArray(value) && value.every((part: unknown) => record(part) && typeof part.plain_text === "string");
const validOption = (value: unknown) => record(value) && nonempty(value.id) && value.id.length <= 64 && typeof value.name === "string" && typeof value.color === "string";
const validOptions = (value: unknown) => Array.isArray(value) && value.every(validOption) && new Set(value.map((o) => o.id)).size === value.length;
const validDate = (value: unknown) => value === null || (record(value) && nonempty(value.start) && (value.end === null || typeof value.end === "string"));

/** A malformed or omitted field is not an explicit remote empty value. */
function sourceCellComplete(value: NotionPropertyValue, type: string): boolean {
  if (value.type !== type || !Object.hasOwn(value, type) || (value.has_more && type !== "relation")) return false;
  const raw = (value as unknown as Record<string, unknown>)[type];
  switch (type) {
    case "rich_text": return validText(raw);
    case "number": return raw === null || (typeof raw === "number" && Number.isFinite(raw));
    case "select":
    case "status": return raw === null || validOption(raw);
    case "multi_select": return validOptions(raw);
    case "date": return validDate(raw);
    case "checkbox": return typeof raw === "boolean";
    case "url":
    case "email":
    case "phone_number": return raw === null || typeof raw === "string";
    case "relation":
    case "people": return Array.isArray(raw) && raw.every(idObject);
    case "files": return Array.isArray(raw) && raw.every((entry: unknown) => {
      if (!record(entry) || (entry.type !== "file" && entry.type !== "external")) return false;
      const file = entry[entry.type];
      return record(file) && nonempty(file.url);
    });
    case "unique_id": return record(raw) && (raw.prefix === null || typeof raw.prefix === "string") &&
      (raw.number === null || (typeof raw.number === "number" && Number.isSafeInteger(raw.number) && raw.number > 0));
    case "formula":
      if (!record(raw)) return false;
      switch (raw.type) {
        case "string": return raw.string === null || typeof raw.string === "string";
        case "number": return raw.number === null || (typeof raw.number === "number" && Number.isFinite(raw.number));
        case "boolean": return raw.boolean === null || typeof raw.boolean === "boolean";
        case "date": return validDate(raw.date);
        default: return false;
      }
    default: return false;
  }
}

/** Report identities are job-local deduplication keys, never part of the detail payload. */
export function createImportNoteRecorder(report: NotionImportJob["report"]) {
  report.details ??= {};
  const noted = new Set<string>();
  return (what: string, detail?: NotionImportDetail, identity?: readonly (string | number)[]) => {
    if (detail) {
      const key = JSON.stringify([what, identity
        ? ["identity", ...identity, detail.info ?? ""]
        : ["detail", detail.where, detail.item ?? "", detail.info ?? "", detail.url ?? ""]]);
      if (noted.has(key)) return;
      noted.add(key);
      const list = (report.details[what] ??= []);
      if (list.length < NOTION_DETAILS_MAX) list.push(detail);
    }
    report.notes[what] = (report.notes[what] ?? 0) + 1;
  };
}

/**
 * Imports every page and database shared with a Notion integration into a space.
 * Reimports preserve historical identities and only apply mutations with a trustworthy local precondition.
 */
export async function runNotionImport(o: ImportOptions): Promise<void> {
  const { db, client, job } = o;
  const report = job.report;
  const guard = new ImportGuard(db, o.collab, o.workspaceId, o.userId, !!o.refresh);
  /** The pages that were there already and changed, by their key. The mark of one may have been taken off since the last import. */
  const touched = new Set<string>();
  const touch = (key: string) => {
    touched.add(key);
    if (!o.own) noteOutside(db, [target.get(key)?.id], "import");
  };
  const note = createImportNoteRecorder(report);
  const log = o.log ?? (() => {});
  const step = (phase: string, total: number) => {
    log(`Notion import: ${phase}`, { total });
    Object.assign(job, { phase, done: 0, total });
  };
  // Native SQLite work is synchronous: give the event loop a turn between independent units so that the rest of the
  // server keeps answering. Every unit starts from fresh native state (attempt/guard), so suspending here never
  // relies on a decision taken before the pause.
  let sliceStart = Date.now();
  const breathe = async () => {
    if (Date.now() - sliceStart < 25) return;
    await new Promise<void>((resolve) => setImmediate(resolve));
    sliceStart = Date.now();
  };

  // --- 1. What the integration can see ---------------------------------------------------------
  step("discover", 0);
  const found = (await client.search()).filter((x) => !x.archived && !x.in_trash);
  for (const [index, issue] of client.discoveryIssues.entries()) {
    note("unresolved", { where: t("common.untitled"), item: `data source #${index + 1}`, info: issue.reason }, ["discovery", index]);
  }
  const items = new Map<string, Item>();
  for (const x of found) {
    const id = normId(x.id);
    if (items.has(id)) throw new Error("Ambiguous Notion source identity");
    if (x.object === "database") items.set(id, { kind: "database", database: x });
    else if (x.parent.type !== "database_id") items.set(id, { kind: "page", page: x });
  }
  log("Notion import: shared with the integration", { found: found.length, items: items.size });
  // Rows come from their database, in its order (search doesn't return rows of databases it can't see anyway).
  const rowsByDb = new Map<string, NotionPage[]>();
  const databases = [...items.values()].filter((i): i is Extract<Item, { kind: "database" }> => i.kind === "database");
  step("databases", databases.length);
  for (const { database } of databases) {
    const sourceProperties = Object.values(database.properties ?? {});
    if (!record(database.properties) || sourceProperties.some((prop) => !nonempty(prop.id) || !nonempty(prop.name) || !nonempty(prop.type)) || new Set(sourceProperties.map((prop) => prop.id)).size !== sourceProperties.length) throw new Error("Ambiguous Notion property identity");
    // Wikis and nested databases can list databases among their entries: those come from the search.
    const rows = (await client.queryDatabase(database.id)).filter((r) => r.object === "page" && !r.archived && !r.in_trash);
    rowsByDb.set(normId(database.id), rows);
    for (const row of rows) {
      const id = normId(row.id);
      if (items.has(id) || row.parent.type !== "database_id" || normId(row.parent.database_id) !== normId(database.id)) {
        throw new Error("Ambiguous Notion row identity");
      }
      items.set(id, { kind: "row", page: row, databaseId: normId(database.id) });
    }
    job.done++;
  }

  // Notion people, by id, for person columns: matched to Whispmind accounts by email.
  const emails = new Map<string, string>();
  try {
    for (const u of await client.users()) if (u.person?.email) emails.set(u.id, u.person.email.toLowerCase());
  } catch {
    // The integration may not be allowed to read users: emails in the values are used instead.
  }
  const accounts = new Map(
    db
      .select({ id: users.id, email: users.email })
      .from(users)
      .all()
      .map((u) => [u.email.toLowerCase(), u.id]),
  );
  const personId = (u: { id: string; person?: { email?: string } } | undefined) => {
    const email = u?.person?.email?.toLowerCase() ?? (u ? emails.get(u.id) : undefined);
    return email ? (accounts.get(email) ?? null) : null;
  };

  // Parent of each item among the imported ones. Pages inside a block (a column, a toggle) belong to that block's page.
  const blockParents = new Map<string, Parent>();
  const parentOf = async (parent: Parent): Promise<string | null | undefined> => {
    for (let p = parent, hops = 0; hops < 50; hops++) {
      if (p.type === "page_id") return items.has(normId(p.page_id)) ? normId(p.page_id) : null;
      if (p.type === "database_id") return items.has(normId(p.database_id)) ? normId(p.database_id) : null;
      if (p.type === "data_source_id") return undefined;
      if (p.type !== "block_id") return null;
      const id = normId(p.block_id);
      if (items.has(id)) return id;
      let next = blockParents.get(id);
      if (!next) {
        try {
          next = (await client.block(p.block_id)).parent;
        } catch {
          return undefined;
        }
        blockParents.set(id, next);
      }
      p = next;
    }
    return undefined;
  };

  // --- 2. Pages, databases and rows: created, or found from a previous import ----------------
  // Do not filter trash or join away missing targets: historical links are tombstones.
  const target = new Map<string, ImportTarget>();
  const titleOf = (item: Item) => (item.kind === "database" ? plainText(item.database.title) : pageTitle(item.page));
  // Who last edited a page in Notion, when they have an account here.
  const lastEditor = (item: Item) => (item.kind !== "database" && personId(item.page.last_edited_by)) || null;
  const editedAt = (item: Item) => (item.kind === "database" ? item.database.last_edited_time : item.page.last_edited_time);
  const conflict = (id: string, unit: string, reason: ImportConflictReason, subunitId?: string) => {
    const item = items.get(id);
    const sourceId = item && notionObjectId(id);
    note("conflict", { where: item ? titleOf(item) || t("common.untitled") : t("common.untitled"), item: unit, info: reason,
      ...(sourceId ? { url: `https://www.notion.so/${sourceId}` } : {}) }, ["conflict", id, unit, subunitId ?? ""]);
  };
  const attempt = (p: ImportTarget, unit: "metadata" | "cells" | "content", revision: string, sourceComplete = true) => {
    const decision = guard.decision(p, unit, revision, sourceComplete);
    if (decision.action === "conflict") conflict(p.key, unit, decision.reason);
    return decision.action === "apply";
  };
  const onConflict = (p: ImportTarget, unit: string, error: unknown, subunitId?: string) => {
    if (!(error instanceof ImportWriteConflict)) throw error;
    conflict(p.key, unit, error.reason, subunitId);
  };

  // Parents first, so children can be placed under them.
  const parents = new Map<string, string | null | undefined>();
  for (const [id, item] of items)
    parents.set(id, item.kind === "row" ? item.databaseId : await parentOf(item.kind === "database" ? item.database.parent : item.page.parent));
  // Only rows live inside a database: a page or database placed in one (a wiki) goes next to it.
  for (const [id, item] of items) {
    if (item.kind === "row") continue;
    let p = parents.get(id);
    for (let hops = 0; p && items.get(p)?.kind === "database" && hops < 100; hops++) p = parents.get(p);
    parents.set(id, p);
  }
  const depth = (id: string): number => {
    let d = 0;
    for (let p = parents.get(id); p && d < 100; p = parents.get(p)) d++;
    return d;
  };
  const ordered = [...items.keys()].sort((a, b) => depth(a) - depth(b));
  const knownSources = () => db.select().from(notionLinks).where(eq(notionLinks.workspaceId, o.workspaceId)).all();
  const sourceBoundElsewhere = (id: string, dataSourceId: string) =>
    knownSources().some(l => l.notionId !== id && l.provenance?.dataSourceId === dataSourceId);
  step("pages", ordered.length);
  const rowIndex = new Map<string, number>();
  for (const rows of rowsByDb.values()) rows.forEach((r, i) => rowIndex.set(normId(r.id), i));

  for (const id of ordered) {
    await breathe();
    const item = items.get(id)!;
    job.done++;
    const sourceTitle = item.kind === "database" ? item.database.title : Object.values(item.page.properties ?? {}).find((p) => p.type === "title")?.title;
    if (!validText(sourceTitle) || !editedAt(item)) {
      conflict(id, "metadata", "incomplete_source");
      continue;
    }
    const title = titleOf(item).slice(0, 500);
    const icon = emojiOf(item.kind === "database" ? item.database.icon : item.page.icon);
    const description = item.kind === "database" && validText(item.database.description) ? plainText(item.database.description).slice(0, DESCRIPTION_MAX) : undefined;
    const parentNotion = parents.get(id);
    if (parentNotion === undefined) {
      conflict(id, "metadata", "incomplete_source");
      continue;
    }
    const parent = parentNotion ? target.get(parentNotion) : undefined;
    if (parentNotion && (!parent || guard.reason(parent, false))) {
      conflict(id, "metadata", "unavailable");
      continue;
    }
    const parentId = parent?.id ?? o.parentId;
    const link = guard.link(id);
    const dataSourceId = item.kind === "database" ? item.database.dataSourceId : undefined;
    if (item.kind === "database" && (!dataSourceId || sourceBoundElsewhere(id, dataSourceId) ||
        (link?.provenance?.dataSourceId && link.provenance.dataSourceId !== dataSourceId))) {
      conflict(id, "data source", "moved");
      continue;
    }
    if (link) {
      const existing = guard.page(link.pageId);
      const p: ImportTarget = { key: id, id: link.pageId, title: existing?.title ?? title, parentId, kind: item.kind, isNew: false };
      const reason = guard.reason(p, false);
      if (reason) {
        conflict(id, "metadata", reason);
        continue;
      }
      // A's historical container identity remains unchanged. Record the verified alias without
      // adopting or altering any pre-existing local baseline.
      if (dataSourceId && link.provenance && !link.provenance.dataSourceId && !guard.reason(p)) {
        db.transaction(() => {
          if (guard.reason(p) || sourceBoundElsewhere(id, dataSourceId)) throw new ImportWriteConflict("unavailable");
          guard.setProvenance(p, state => ({ ...state, dataSourceId }));
        });
      }
      target.set(id, p);
    } else {
      if (!guard.canCreate(parentId, item.kind)) {
        conflict(id, "metadata", "unavailable");
        continue;
      }
      const pageId = randomUUID();
      const created = item.kind === "database" ? item.database.created_time : item.page.created_time;
      db.transaction(() => {
        if (!guard.canCreate(parentId, item.kind) || guard.link(id) || (dataSourceId && sourceBoundElsewhere(id, dataSourceId))) throw new ImportWriteConflict("unavailable");
        db.insert(pages).values({
          id: pageId, workspaceId: o.workspaceId, parentId, kind: item.kind, title, icon, description,
          position: item.kind === "row" ? rowIndex.get(id)! : nextPosition(db, o.workspaceId, parentId),
          createdBy: (item.kind !== "database" && personId(item.page.created_by)) || o.userId,
          createdAt: new Date(created), updatedAt: new Date(editedAt(item)), updatedBy: lastEditor(item),
          props: item.kind === "row" ? {} : null,
        }).run();
        if (item.kind === "database") {
          db.insert(databaseViews).values({ id: randomUUID(), databaseId: pageId, name: "Imported data (local table)", type: "table", position: 0 }).run();
        }
        db.insert(notionLinks).values({ workspaceId: o.workspaceId, notionId: id, pageId,
          provenance: { ...guard.initial(guard.page(pageId)!), ...(dataSourceId ? { dataSourceId } : {}) } }).run();
        if (!o.own) noteOutside(db, [pageId], "import");
      });
      target.set(id, { key: id, id: pageId, title, parentId, kind: item.kind, isNew: true });
      report[item.kind === "database" ? "databases" : item.kind === "row" ? "rows" : "pages"]++;
    }
  }
  for (let i = databases.length - 1; i >= 0; i--) {
    const key = normId(databases[i].database.id);
    if (!target.has(key)) {
      rowsByDb.delete(key);
      databases.splice(i, 1);
    }
  }
  const targetByNativeId = new Map([...target.values()].map((p) => [p.id, p]));
  const pageFor = (notionId: string) => {
    const x = target.get(normId(notionId));
    return x && !guard.reason(x, false) ? { id: x.id, title: guard.page(x.id)!.title } : null;
  };
  // For the report: what a page is called ("Database › Row" for a row) and where it is in Notion.
  const nameFor = (id: string): string => {
    const item = items.get(id);
    const title = (item ? titleOf(item) : undefined) || t("common.untitled");
    return item?.kind === "row" ? `${nameFor(item.databaseId)} › ${title}` : title;
  };
  const urlFor = (id: string): string => {
    const item = items.get(id);
    const url = item?.kind === "database" ? item.database.url : item?.page.url;
    return url || `https://www.notion.so/${id}`;
  };
  const at = (id: string, more: Omit<NotionImportDetail, "where" | "url"> = {}, blockId?: string): NotionImportDetail => ({
    where: nameFor(id),
    ...Object.fromEntries(Object.entries(more).filter(([, v]) => v)),
    url: blockId ? `${urlFor(id).split("#")[0]}#${normId(blockId)}` : urlFor(id),
  });

  // --- 3. Columns -----------------------------------------------------------------------------
  // Notion column id → Whispmind column, per database.
  const columns = new Map<string, Map<string, DatabaseProperty>>();
  // Formulas kept as values: Notion column id → type of the values.
  const snapshots = new Map<string, Map<string, PropertyType>>();
  const existingColumns = (dbId: string) =>
    new Map(db.select().from(notionPropertyLinks).where(eq(notionPropertyLinks.databaseId, dbId)).all().map((l) => [l.notionPropertyId, l]));
  const propertyFingerprint = (p: DatabaseProperty) =>
    importFingerprint({ name: p.name, type: p.type, config: p.config, position: p.position });
  const pendingTwins = new Map<string, { owner: ImportTarget; revision: string }>();
  const propertyFor = (dbId: string, id: string) => listProperties(db, dbId).find((p) => p.id === id);
  const saveColumn = (dbId: string, source: NotionPropertySchema, name: string, type: PropertyType, config: PropertyConfig, position: number): DatabaseProperty | undefined => {
    const owner = targetByNativeId.get(dbId)!;
    const dbItem = items.get(owner.key)!;
    const label = "schema: " + source.name;
    const known = existingColumns(dbId).get(source.id);
    const current = known ? propertyFor(dbId, known.propertyId) : undefined;
    const reason = guard.reason(owner);
    const revision = importFingerprint({ source, type, config });
    const dual = type === "relation" && !!source.relation?.dual_property?.synced_property_id;
    const sourceComplete = !!source.id && !!source.name && !!source.type &&
      (source.type !== "select" || Array.isArray(source.select?.options)) &&
      (source.type !== "multi_select" || Array.isArray(source.multi_select?.options)) &&
      (source.type !== "status" || Array.isArray(source.status?.options));
    if (!sourceComplete) {
      conflict(owner.key, label, "incomplete_source", source.id);
      return;
    }
    if (known && !current) {
      conflict(owner.key, label, "unavailable", source.id);
      return;
    }
    if (known && current) {
      // Never convert a local property type or rebind a relation to a different database.
      if (current.type !== type || (type === "relation" && current.config.databaseId !== config.databaseId)) {
        conflict(owner.key, label, "local_edit", source.id);
        return;
      }
      const state = known.provenance;
      if (!state) {
        // Historical links remain usable as identities for new rows, not as permission to modify schema.
        if (o.refresh || guard.link(owner.key)?.notionEditedAt !== editedAt(dbItem)) conflict(owner.key, label, "legacy", source.id);
        return current;
      }
      const decision = decideImportMutation({
        target: reason ? { status: "blocked", reason } : { status: "existing", state, current: propertyFingerprint(current) },
        sourceRevision: revision, sourceComplete, refresh: !!o.refresh, mode: "transactional",
      });
      if (decision.action === "skip") {
        if (state.baseline === propertyFingerprint(current)) return current;
        conflict(owner.key, label, "local_edit", source.id);
        return;
      }
      if (decision.action !== "apply") {
        if (decision.action === "conflict") conflict(owner.key, label, decision.reason, source.id);
        return;
      }
      if (type === "relation" && current.config.twinPropertyId && !dual) {
        conflict(owner.key, label, "incomplete_source", source.id);
        return;
      }
      const merged: PropertyConfig = { ...current.config, ...config };
      if (config.options) {
        // Do not delete options still used by local rows.
        const incoming = new Map(config.options.map((x) => [x.id, x]));
        const ids = new Set((current.config.options ?? []).map((x) => x.id));
        merged.options = normalizeOptions(type, [...(current.config.options ?? []).map((x) => incoming.get(x.id) ?? x), ...config.options.filter((x) => !ids.has(x.id))]);
      }
      const next = { ...current, name, config: merged };
      db.transaction(() => {
        if (guard.reason(owner) || propertyFingerprint(propertyFor(dbId, current.id)!) !== state.baseline) throw new ImportWriteConflict("local_edit");
        if (propertyFingerprint(next) !== propertyFingerprint(current)) db.update(databaseProperties).set({ name, config: merged }).where(eq(databaseProperties.id, current.id)).run();
        const baseline = propertyFingerprint(propertyFor(dbId, current.id)!);
        db.update(notionPropertyLinks).set({ provenance: dual ? { status: "pending", baseline } : complete(baseline, revision) })
          .where(eq(notionPropertyLinks.propertyId, current.id)).run();
      });
      if (dual) pendingTwins.set(current.id, { owner, revision });
      if (propertyFingerprint(next) !== propertyFingerprint(current)) touch(owner.key);
      return next;
    }
    if (reason || !guard.link(owner.key)?.provenance) {
      conflict(owner.key, label, reason ?? "legacy", source.id);
      return;
    }
    if (type === "title" && listProperties(db, dbId).some((p) => p.type === "title")) {
      conflict(owner.key, label, "local_edit", source.id);
      return;
    }
    const id = randomUUID();
    const next: DatabaseProperty = { id, name, type, config, position };
    db.transaction(() => {
      if (guard.reason(owner) || existingColumns(dbId).has(source.id)) throw new ImportWriteConflict("unavailable");
      db.insert(databaseProperties).values({ id, databaseId: dbId, name, type, config, position }).run();
      const baseline = propertyFingerprint(propertyFor(dbId, id)!);
      db.insert(notionPropertyLinks).values({ propertyId: id, databaseId: dbId, notionPropertyId: source.id, provenance: dual ? { status: "pending", baseline } : complete(baseline, revision) }).run();
    });
    if (dual) pendingTwins.set(id, { owner, revision });
    touch(owner.key);
    return next;
  };
  const putColumn = (cols: Map<string, DatabaseProperty>, dbId: string, p: NotionPropertySchema, type: PropertyType, config: PropertyConfig) => {
    try {
      const saved = saveColumn(dbId, p, p.name.slice(0, 100), type, config, nextColumn(dbId));
      if (saved) cols.set(p.id, saved);
    } catch (error) {
      onConflict(targetByNativeId.get(dbId)!, "schema: " + p.name, error, p.id);
    }
  };

  const schemaOf = (d: NotionDatabase) => Object.values(d.properties).sort((a, b) => Number(b.type === "title") - Number(a.type === "title"));
  const position = new Map<string, number>();
  const nextColumn = (dbId: string) => {
    const n = position.get(dbId) ?? Math.max(-1, ...listProperties(db, dbId).map((p) => p.position)) + 1;
    position.set(dbId, n + 1);
    return n;
  };

  // Plain columns first, then relations (they need the other databases), rollups (they need relations) and formulas.
  for (const { database } of databases) {
    const dbId = target.get(normId(database.id))!.id;
    const cols = new Map<string, DatabaseProperty>();
    columns.set(normId(database.id), cols);
    snapshots.set(normId(database.id), new Map());
    for (const p of schemaOf(database)) {
      if ((p.type === "select" && !validOptions(p.select?.options)) || (p.type === "multi_select" && !validOptions(p.multi_select?.options)) || (p.type === "status" && !validOptions(p.status?.options))) {
        conflict(normId(database.id), "schema: " + p.name, "incomplete_source", p.id);
        continue;
      }
      const plain = plainColumn(p, (what, info) => note(what, at(normId(database.id), { item: p.name, info })));
      if (!plain) continue;
      putColumn(cols, dbId, p, plain.type, plain.config);
    }
  }
  for (const { database } of databases) {
    const dbId = target.get(normId(database.id))!.id;
    for (const p of schemaOf(database)) {
      if (p.type !== "relation" || !p.relation) continue;
      const otherKey = client.relationDatabase(p.relation);
      const other = otherKey ? target.get(otherKey) : undefined;
      if (!other || !otherKey || items.get(otherKey)?.kind !== "database") {
        note("relationNotShared", at(normId(database.id), { item: p.name }));
        continue;
      }
      if (!guard.reason(other, false)) putColumn(columns.get(normId(database.id))!, dbId, p, "relation", { databaseId: other.id });
    }
  }
  // Two-way relations: each side points to the other.
  for (const { database } of databases) {
    for (const p of schemaOf(database)) {
      const twin = p.relation?.dual_property?.synced_property_id;
      const mine = columns.get(normId(database.id))!.get(p.id);
      if (!twin || !mine) continue;
      const plan = pendingTwins.get(mine.id);
      if (!plan) continue;
      const otherKey = client.relationDatabase(p.relation);
      const theirs = otherKey ? findByPropertyId(columns.get(otherKey), twin) : undefined;
      const other = otherKey ? target.get(otherKey) : undefined;
      if (!theirs || !other || guard.reason(other, false)) {
        conflict(plan.owner.key, "schema: " + p.name, "incomplete_source", p.id);
        continue;
      }
      try {
        db.transaction(() => {
          const current = propertyFor(plan.owner.id, mine.id);
          const link = existingColumns(plan.owner.id).get(p.id);
          if (guard.reason(plan.owner) || guard.reason(other, false) || !current || !propertyFor(other.id, theirs.id) ||
              link?.provenance?.status !== "pending" || link.provenance.baseline !== propertyFingerprint(current)) throw new ImportWriteConflict("local_edit");
          const config = { ...current.config, twinPropertyId: theirs.id };
          if (current.config.twinPropertyId !== theirs.id) db.update(databaseProperties).set({ config }).where(eq(databaseProperties.id, mine.id)).run();
          db.update(notionPropertyLinks).set({ provenance: complete(propertyFingerprint(propertyFor(plan.owner.id, mine.id)!), plan.revision) })
            .where(eq(notionPropertyLinks.propertyId, mine.id)).run();
          mine.config = config;
        });
      } catch (error) {
        onConflict(plan.owner, "schema: " + p.name, error, p.id);
      }
    }
  }
  const propsOf = (dbNotionId: string) => {
    const d = items.get(dbNotionId);
    return d?.kind === "database" ? Object.values(d.database.properties) : [];
  };
  // A column of the database, or for current.prop(…) a column of a database it is related to.
  const nameOf = (dbNotionId: string) => (notionPropId: string, related: boolean) => {
    const own = propsOf(dbNotionId);
    const sources = related ? [...own.flatMap((p) => (p.type === "relation" && client.relationDatabase(p.relation) ? [propsOf(client.relationDatabase(p.relation)!)] : [])), own] : [own];
    for (const props of sources) {
      const name = props.find((p) => samePropertyId(p.id, notionPropId))?.name;
      if (name !== undefined) return name;
    }
    return undefined;
  };
  for (const { database } of databases) {
    const key = normId(database.id);
    const dbId = target.get(key)!.id;
    const cols = columns.get(key)!;
    for (const p of schemaOf(database)) {
      if (p.type === "rollup" && p.rollup) {
        const relation = findByPropertyId(cols, p.rollup.relation_property_id);
        const relSchema = Object.values(database.properties).find((x) => samePropertyId(x.id, p.rollup!.relation_property_id));
        const relatedKey = client.relationDatabase(relSchema?.relation);
        const targetCols = relatedKey ? columns.get(relatedKey) : undefined;
        const targetProp = findByPropertyId(targetCols, p.rollup.rollup_property_id);
        const fn = ROLLUP_FUNCTIONS[p.rollup.function];
        const source = `${p.rollup.relation_property_name} › ${p.rollup.rollup_property_name}`;
        if (!relation || !targetProp || targetProp.type === "rollup" || targetProp.type === "relation") {
          note("rollup", at(key, { item: p.name, info: source }));
          continue;
        }
        if (!fn) note("rollupFunction", at(key, { item: p.name, info: `${source} (${p.rollup.function})` }));
        putColumn(cols, dbId, p, "rollup", { relationPropertyId: relation.id, targetPropertyId: targetProp.id, rollupFunction: fn ?? "show_original" });
      }
    }
    // Formulas may use each other: added in rounds, each one once the columns it uses exist.
    let pending = schemaOf(database).filter((p) => p.type === "formula");
    const reasons = new Map<string, string>();
    for (let progress = true; pending.length && progress;) {
      progress = false;
      for (const p of [...pending]) {
        try {
          const expression = translateFormula(p.formula?.expression ?? "", nameOf(key));
          checkFormula(listProperties(db, dbId), null, expression);
          putColumn(cols, dbId, p, "formula", { expression });
          pending = pending.filter((x) => x !== p);
          progress = true;
        } catch (e) {
          reasons.set(p.id, e instanceof Error ? e.message : String(e));
          // Whispmind has no equivalent: no point trying again.
          if (e instanceof FormulaTranslationError) {
            pending = pending.filter((x) => x !== p);
            snapshot(p);
          }
        }
      }
    }
    pending.forEach(snapshot);

    // Kept as values, typed after the first one.
    function snapshot(p: NotionPropertySchema) {
      const sample = rowsByDb
        .get(key)
        ?.map((r) => r.properties[p.name]?.formula)
        .find((f) => f && f[f.type] !== null && f[f.type] !== undefined);
      const type: PropertyType = sample?.type === "number" ? "number" : sample?.type === "boolean" ? "checkbox" : sample?.type === "date" ? "date" : "text";
      report.formulas.push({ database: nameFor(key), name: p.name, reason: reasons.get(p.id) ?? "", url: urlFor(key) });
      snapshots.get(key)!.set(p.id, type);
      putColumn(cols, dbId, p, type, {});
    }
  }

  // --- 4. Row values -----------------------------------------------------------------------------
  const allRows = [...items.entries()].filter((e): e is [string, Extract<Item, { kind: "row" }>] => e[1].kind === "row" && target.has(e[0]));
  step("rows", allRows.length);
  for (const [id, item] of allRows) {
    await breathe();
    const row = target.get(id)!;
    const revision = editedAt(item);
    job.done++;
    if (!attempt(row, "cells", revision, !!item.page.properties)) continue;
    try {
      const owner = target.get(item.databaseId)!;
      const d = items.get(item.databaseId) as Extract<Item, { kind: "database" }>;
      const cols = columns.get(item.databaseId)!;
      const values: Record<string, unknown> = { ...(guard.page(row.id)!.props ?? {}) };
      const used = new Map<string, DatabaseProperty>();
      // The owner's access and columns cannot change inside a synchronous stretch: read them once per row and again
      // only after a real suspension (a source read or a file transfer). The write below still rechecks everything.
      let ownerState: { reason: ReturnType<typeof guard.reason>; columns: Map<string, DatabaseProperty> } | undefined;
      const currentOwner = () => (ownerState ??= { reason: guard.reason(owner, false), columns: new Map(listProperties(db, owner.id).map((p) => [p.id, p])) });
      const incoming = new Map<string, NotionPropertyValue>();
      for (const value of Object.values(item.page.properties)) {
        if (!value.id || incoming.has(value.id)) throw new ImportWriteConflict("incomplete_source");
        incoming.set(value.id, value);
      }
      let finished = true;
      for (const schema of schemaOf(d.database)) {
        const prop = cols.get(schema.id);
        const value = incoming.get(schema.id);
        if (!prop) {
          // A known or supported but unavailable property is not a reason to erase any cells.
          if (existingColumns(owner.id).has(schema.id) || ["relation", "rollup", "formula", "select", "multi_select", "status"].includes(schema.type)) finished = false;
          continue;
        }
        if (["title", "formula", "rollup", "created_time", "last_edited_time", "created_by", "last_edited_by"].includes(prop.type)) continue;
        if (!value || !sourceCellComplete(value, schema.type)) {
          finished = false;
          conflict(id, "cells: " + schema.name, "incomplete_source", schema.id);
          continue;
        }
        const state = currentOwner();
        const current = state.columns.get(prop.id);
        if (!current || propertyFingerprint(current) !== propertyFingerprint(prop) || state.reason) {
          finished = false;
          conflict(id, "cells: " + schema.name, "local_edit", schema.id);
          continue;
        }
        if (prop.type === "unique_id" && value.unique_id?.number === null) {
          // Allocate only for an explicit, validated empty value on a still-pending imported row.
          if (guard.link(row.key)?.provenance?.cells?.status === "pending" && typeof values[prop.id] !== "number") used.set(prop.id, prop);
          continue;
        }
        let unresolved = false;
        const v = await cellValue(schema, value, prop, {
          snapshot: snapshots.get(item.databaseId)!.get(schema.id),
          relationIds: async () => {
            if (value.has_more) {
              ownerState = undefined;
              const all = await client.propertyItems(item.page.id, value.id);
              if (all.some((x) => !x.relation?.id)) throw new ImportWriteConflict("incomplete_source");
              return all.map((x) => x.relation!.id);
            }
            if (!Array.isArray(value.relation) || value.relation.some((x) => !x.id)) throw new ImportWriteConflict("incomplete_source");
            return value.relation.map((x) => x.id);
          },
          rowFor: (notionId) => {
            const x = target.get(normId(notionId));
            return x?.kind === "row" && x.parentId === prop.config.databaseId && !guard.reason(x, false) ? x.id : null;
          },
          personId,
          saveFile: (url, name, slot) => { ownerState = undefined; return saveFile(row, "cells", revision, "cell:" + schema.id + ":" + slot, url, name); },
          note: (what, info) => {
            if (["relationNotShared", "fileMissing", "externalFile", "person", "conflict"].includes(what)) unresolved = true;
            note(what, at(id, { item: schema.name, info }), what === "conflict" ? ["cell", id, schema.id] : undefined);
          },
        });
        if (unresolved) {
          finished = false;
          // Preserve a previously stored value when the source result is incomplete or unrepresentable.
          if (Object.hasOwn(values, prop.id)) continue;
        }
        used.set(prop.id, prop);
        if (v !== null && v !== undefined && !(Array.isArray(v) && !v.length)) values[prop.id] = v;
        else delete values[prop.id];
      }
      const changed = guard.commit(row, "cells", revision, () => {
        if (guard.reason(owner, false)) throw new ImportWriteConflict("unavailable");
        const stored = new Map(listProperties(db, owner.id).map((p) => [p.id, p]));
        for (const prop of used.values()) {
          const current = stored.get(prop.id);
          if (!current || propertyFingerprint(current) !== propertyFingerprint(prop)) throw new ImportWriteConflict("local_edit");
          if (prop.type === "unique_id") {
            const local = db.select({ id: pages.id, props: pages.props }).from(pages).where(eq(pages.parentId, owner.id)).all();
            const supplied = values[prop.id];
            if (typeof supplied === "number") {
              if (local.some((r) => r.id !== row.id && r.props?.[prop.id] === supplied)) throw new ImportWriteConflict("local_edit");
            } else {
              const remote = rowsByDb.get(item.databaseId) ?? [];
              const max = Math.max(0, ...local.map((r) => Number(r.props?.[prop.id]) || 0), ...remote.flatMap((r) => Object.values(r.properties).filter((v) => cols.get(v.id)?.id === prop.id && sourceCellComplete(v, "unique_id")).map((v) => v.unique_id?.number ?? 0)));
              if (!Number.isSafeInteger(max + 1)) throw new ImportWriteConflict("incomplete_source");
              values[prop.id] = max + 1;
            }
          }
          if (String(prop.type) === "file" || String(prop.type) === "files") {
            const files = values[prop.id];
            if (Array.isArray(files)) for (const file of files) assertAttachment(row.id, String(file.id));
          }
          // References must still point to visible rows of the same authorized database.
          if (prop.type === "relation") {
            const ids = values[prop.id];
            if (Array.isArray(ids)) {
              for (const nativeId of ids) {
                const related = targetByNativeId.get(String(nativeId));
                if (!related || related.parentId !== prop.config.databaseId || guard.reason(related, false)) throw new ImportWriteConflict("unavailable");
              }
            }
          }
        }
        if (importFingerprint(guard.page(row.id)!.props ?? {}) !== importFingerprint(values)) db.update(pages).set({ props: values }).where(eq(pages.id, row.id)).run();
      }, finished);
      if (changed) touch(id);
    } catch (error) {
      onConflict(row, "cells", error);
    }
  }
  // Do not run the database-wide unique-ID assignment here: it would mutate unrelated local or trashed rows.

  const viewsContext = (owner: ImportTarget): ViewConversionContext => {
    const item = items.get(owner.key);
    if (item?.kind !== "database") return { properties: [] };
    const local = listProperties(db, owner.id);
    const links = existingColumns(owner.id);
    const rows = rowsByDb.get(normId(item.database.id));
    return {
      titlesTruncated: !rows || rows.some(row => pageTitle(row).length > 500),
      sourceProperties: Object.values(item.database.properties),
      properties: Object.values(item.database.properties).flatMap(source => {
        const mapping = links.get(source.id);
        const property = mapping && local.find(p => p.id === mapping.propertyId);
        if (!property) return [];
        return [{ source: { id: source.id, name: source.name, type: source.type,
          options: source.select?.options ?? source.status?.options ?? source.multi_select?.options, groups: source.status?.groups },
          local: property }];
      }),
      relationRowId: (property, sourceRowId) => {
        const row = target.get(normId(sourceRowId));
        return row?.kind === "row" && row.parentId === property.config.databaseId && !guard.reason(row, false) ? row.id : null;
      },
    };
  };
  const linkedContainerNumbers = new Map<string, number>();
  const importViews = (scope: ViewImportScope, sourceViews: Record<string, unknown>[]) => {
    const containerKey = scope.host ? JSON.stringify([scope.host.key, scope.containerId]) : undefined;
    if (containerKey && !linkedContainerNumbers.has(containerKey)) linkedContainerNumbers.set(containerKey, linkedContainerNumbers.size + 1);
    const prefix = containerKey ? `linked view #${linkedContainerNumbers.get(containerKey)}.` : "view #";
    persistImportedViews(guard, scope, sourceViews, () => viewsContext(scope.database), (diagnostic, index, name) => {
      const { workspaceId, kind, scopeId, sourceId } = diagnostic.identity;
      // A missing identity is an unresolved observation, not an association with another view.
      const identity = ["view", workspaceId, kind, scopeId ?? "", sourceId, ...(sourceId === "unresolved" ? [index] : [])];
      const item = prefix + (index + 1) + (name ? ": " + name : "");
      // One that was written: its name counts among those of the database.
      if (!o.own && ["imported", "converted", "degraded"].includes(diagnostic.outcome)) noteOutside(db, [scope.database.id], "import");
      note(diagnostic.outcome, at(scope.host?.key ?? scope.database.key, { item, info: diagnostic.code },
        scope.host ? scope.containerId : undefined), identity);
    });
  };
  const isUnavailableViewRead = (error: unknown) =>
    error instanceof FidelityReadError || (error instanceof NotionError && [403, 404].includes(error.status));
  step("views", databases.length);
  for (const { database } of databases) {
    const owner = target.get(normId(database.id))!;
    if (database.dataSourceId) {
      try {
        const views = await client.fidelity.views({ databaseId: database.id });
        importViews({ database: owner, containerId: owner.key, dataSourceId: database.dataSourceId }, views);
      } catch (error) {
        if (!isUnavailableViewRead(error)) throw error;
        note("unresolved", at(owner.key, { item: "views", info: "unavailable_view_metadata" }));
      }
    }
    job.done++;
  }

  function assertAttachment(owner: string, id: string) {
    const attachment = db.select({ pageId: attachments.pageId }).from(attachments).where(eq(attachments.id, id)).get();
    if (!attachment || attachment.pageId !== owner) throw new ImportWriteConflict("unavailable");
  }

  // --- 5. Page contents --------------------------------------------------------------------------
  async function saveFile(owner: ImportTarget, unit: "metadata" | "cells" | "content", revision: string, sourceSlot: string, url: string, name: string) {
    guard.ensure(owner, unit, revision);
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return null;
    }
    if (!o.fileHosts(parsed)) return null;
    const file = await client.download(url, o.maxFileBytes, o.fileHosts);
    guard.ensure(owner, unit, revision);
    if (!file) return null;
    const filename = cutFileName(name.replace(/[\\/\r\n]/g, "_")) || "file";
    const slot = importFingerprint(sourceSlot);
    const key = importFingerprint([slot, filename, file.type, createHash("sha256").update(file.data).digest("hex")]);
    const store = fileStore(o.dataDir);
    const records = guard.link(owner.key)?.provenance?.files ?? {};
    // A completed but missing attachment is a local deletion or uncertain state, not permission to recreate it.
    for (const record of Object.values(records)) {
      if (record.slot !== slot || record.status !== "complete") continue;
      const attachment = db.select().from(attachments).where(eq(attachments.id, record.id)).get();
      if (!attachment || attachment.pageId !== owner.id) throw new ImportWriteConflict("unavailable");
    }
    const known = records[key];
    const id = known?.id ?? randomUUID();
    if (known?.status === "complete") {
      const attachment = db.select().from(attachments).where(eq(attachments.id, id)).get();
      if (!attachment || attachment.pageId !== owner.id || attachment.filename !== filename || attachment.mimeType !== file.type ||
          attachment.size !== file.data.length || await store.size(id) !== file.data.length) throw new ImportWriteConflict("unavailable");
      guard.ensure(owner, unit, revision);
      assertAttachment(owner.id, id);
      return { url: "/api/attachments/" + id, name: filename, size: file.data.length, mimeType: file.type };
    }
    db.transaction(() => {
      guard.ensure(owner, unit, revision);
      if (db.select({ id: attachments.id }).from(attachments).where(eq(attachments.id, id)).get()) throw new ImportWriteConflict("interrupted");
      guard.setProvenance(owner, (p) => ({ ...p, files: { ...p.files, [key]: { slot, id, status: "pending" } } }));
    });
    await holdFiles([id], async () => {
      await store.putBuffer(id, file.data, file.type);
      db.transaction(() => {
        guard.ensure(owner, unit, revision);
        const reserved = guard.link(owner.key)?.provenance?.files?.[key];
        if (reserved?.status !== "pending" || reserved.id !== id) throw new ImportWriteConflict("interrupted");
        db.insert(attachments).values({ id, pageId: owner.id, filename, mimeType: file.type, size: file.data.length, createdBy: o.userId }).run();
        guard.setProvenance(owner, (p) => ({ ...p, files: { ...p.files, [key]: { slot, id, status: "complete" } } }));
      });
    });
    report.files++;
    return { url: "/api/attachments/" + id, name: filename, size: file.data.length, mimeType: file.type };
  }

  const loadBlocks = async (blockId: string, ancestors = new Set<string>()): Promise<BlockTree[]> => {
    if (ancestors.has(blockId)) throw new Error("Cyclic Notion block tree");
    const branch = new Set(ancestors).add(blockId);
    const blocks: BlockTree[] = await client.blockChildren(blockId);
    const seen = new Set<string>();
    for (const b of blocks) {
      if (b.object !== "block" || !b.id || !b.type || typeof b.has_children !== "boolean" || seen.has(b.id)) throw new Error("Incomplete Notion block list");
      seen.add(b.id);
      if (b.has_children && b.type !== "child_page" && b.type !== "child_database") b.children = await loadBlocks(b.id, branch);
    }
    return blocks;
  };

  // Image icons become icons of the server, shared by everyone, as if uploaded; the same image is stored once.
  const iconByHash = new Map<string, string>();
  const hashOf = (data: Buffer) => createHash("sha256").update(data).digest("hex");
  for (const known of db.select().from(customIcons).all()) {
    try {
      iconByHash.set(hashOf(fs.readFileSync(path.join(iconsDir(o.dataDir), path.basename(known.file)))), known.id);
    } catch {
      // A missing file: that icon can't be reused.
    }
  }
  async function saveIcon(owner: ImportTarget, revision: string, icon: NotionIcon, name: string): Promise<string | null> {
    guard.ensure(owner, "metadata", revision);
    const raw =
      icon?.type === "file" ? icon.file?.url : icon?.type === "external" ? icon.external?.url : icon?.type === "custom_emoji" ? icon.custom_emoji?.url : null;
    if (!raw) return null;
    let url: URL;
    try {
      url = new URL(raw, "https://www.notion.so");
    } catch {
      return null;
    }
    // Only from Notion's storage, like the other files.
    if (!o.fileHosts(url)) return null;
    const oldIcon = guard.page(owner.id)?.icon;
    if (oldIcon?.startsWith(CUSTOM_ICON_PREFIX) && !db.select({ id: customIcons.id }).from(customIcons).where(eq(customIcons.id, oldIcon.slice(CUSTOM_ICON_PREFIX.length))).get()) throw new ImportWriteConflict("unavailable");
    const file = await client.download(url.href, ICON_MAX_BYTES, o.fileHosts);
    guard.ensure(owner, "metadata", revision);
    const ext = file && imageExtension(file.data);
    if (!file || !ext) return null;
    const hash = hashOf(file.data);
    const known = iconByHash.get(hash);
    if (known && db.select({ id: customIcons.id }).from(customIcons).where(eq(customIcons.id, known)).get()) return CUSTOM_ICON_PREFIX + known;
    const id = randomUUID();
    fs.mkdirSync(iconsDir(o.dataDir), { recursive: true });
    fs.writeFileSync(path.join(iconsDir(o.dataDir), id + ext), file.data);
    db.insert(customIcons)
      .values({ id, name: name.slice(0, 100) || t("icon.custom"), file: id + ext, createdBy: o.userId })
      .run();
    iconByHash.set(hash, id);
    return CUSTOM_ICON_PREFIX + id;
  }

  // Metadata, including covers and icons, has its own baseline. Failed file conversion never clears an old value.
  for (const [id, item] of items) {
    await breathe();
    const page = target.get(id);
    if (!page) continue;
    const revision = editedAt(item);
    if (!attempt(page, "metadata", revision)) continue;
    try {
      const source = item.kind === "database" ? item.database : item.page;
      const title = titleOf(item).slice(0, 500);
      let icon: string | null | undefined;
      let cover: string | null | undefined;
      let finished = true;
      if (source.icon === null) icon = null;
      else if (source.icon?.type === "emoji") icon = source.icon.emoji;
      else if (source.icon) {
        const saved = await saveIcon(page, revision, source.icon, title);
        if (saved) icon = saved;
        else {
          finished = false;
          note("icon", at(id, { info: iconName(source.icon) }));
        }
      } else finished = false;
      if (source.cover === null) cover = null;
      else if (source.cover?.type === "file" && source.cover.file?.url) {
        cover = (await saveFile(page, "metadata", revision, "cover", source.cover.file.url, fileName(source.cover.file.url)))?.url;
      } else if (source.cover?.type === "external" && source.cover.external?.url) {
        const url = source.cover.external.url.startsWith("/") ? "https://www.notion.so" + source.cover.external.url : source.cover.external.url;
        if (/^https?:\/\/\S+$/.test(url) && url.length <= 2048) cover = url;
      }
      if (cover === undefined && (source.cover !== undefined || item.kind !== "database")) {
        finished = false;
        if (source.cover === undefined) conflict(id, "metadata: cover", "incomplete_source");
        else note("cover", at(id));
      }
      const description = item.kind === "database" && validText(item.database.description) ? plainText(item.database.description).slice(0, DESCRIPTION_MAX) : undefined;
      if (item.kind === "database" && item.database.description !== undefined && description === undefined) finished = false;
      if (guard.commit(page, "metadata", revision, () => {
        if (cover?.startsWith("/api/attachments/")) assertAttachment(page.id, cover.split("/").pop()!);
        if (icon?.startsWith(CUSTOM_ICON_PREFIX) && !db.select({ id: customIcons.id }).from(customIcons).where(eq(customIcons.id, icon.slice(CUSTOM_ICON_PREFIX.length))).get()) throw new ImportWriteConflict("unavailable");
        const current = guard.page(page.id)!;
        if (title !== current.title || (icon !== undefined && icon !== current.icon) || (description !== undefined && description !== current.description) || (cover !== undefined && cover !== current.cover)) {
          db.update(pages).set({ title, icon, description, cover }).where(eq(pages.id, page.id)).run();
        }
      }, finished)) touch(id);
    } catch (error) {
      onConflict(page, "metadata", error);
    }
  }

  // Plan originals before converting any host. A copy may precede its original; reserve the real hidden page
  // and its identity before writing a reference, so interruption never creates another hidden page.
  const withContent: [string, Exclude<Item, { kind: "database" }>, BlockTree[]][] = [];
  const originalHosts = new Map<string, ImportTarget | null>();
  const scanOriginals = (host: ImportTarget, blocks: BlockTree[]) => {
    for (const b of blocks) {
      if (b.type === "synced_block" && !(b.synced_block as { synced_from?: unknown } | undefined)?.synced_from) {
        const key = "synced:" + normId(b.id);
        const old = originalHosts.get(key);
        if (!originalHosts.has(key)) originalHosts.set(key, host);
        else if (old?.id !== host.id) originalHosts.set(key, null);
      }
      if (b.children) scanOriginals(host, b.children);
    }
  };
  const contentItems = [...items.entries()].filter((entry): entry is [string, Exclude<Item, { kind: "database" }>] =>
    entry[1].kind !== "database" && target.has(entry[0]));
  step("content_collect", contentItems.length);
  for (const [id, item] of contentItems) {
    const page = target.get(id)!;
    if (!attempt(page, "content", editedAt(item))) {
      job.done++;
      continue;
    }
    const blocks = await loadBlocks(item.page.id);
    scanOriginals(page, blocks);
    withContent.push([id, item, blocks]);
    job.done++;
  }
  // Resolve linked source containers from physical blocks, never from a matching name.
  // A retryable unresolved child is not an omitted block: leave the entire uninitialized
  // content unit pending. Only positively verified unsupported containers may be omitted.
  const linkedPlans = new Map<string, { scope: ViewImportScope; views: Record<string, unknown>[] }>();
  const omittedLinked = new Set<string>();
  const unresolvedHosts = new Set<string>();
  const linkedKey = (host: ImportTarget, blockId: string) => host.id + ":" + normId(blockId);
  const discoverLinked = async (host: ImportTarget, blocks: BlockTree[], parent: { type: "page_id" | "block_id"; id: string }) => {
    for (const block of blocks) {
      if (block.type === "child_database") {
        const key = linkedKey(host, block.id);
        const blockId = normId(block.id);
        const ordinary = items.get(blockId);
        if (ordinary?.kind === "database" && pageFor(block.id)) continue;
        try {
          if (!ordinary && notionObjectId(block.id)) {
            const container = await client.fidelity.database(block.id);
            let omission = unsupportedLinkedContainer({ block, parent, container, views: [] });
            const views = omission ? [] : await client.fidelity.views({ databaseId: block.id });
            omission ??= unsupportedLinkedContainer({ block, parent, container, views });
            if (omission) {
              omittedLinked.add(key);
              note("omitted", at(host.key, { item: "linked view", info: omission }, block.id));
              continue;
            }
            const dataSourceId = notionObjectId(views[0]?.data_source_id);
            const owner = databases.find(d => d.database.dataSourceId === dataSourceId)?.database;
            const native = owner && target.get(normId(owner.id));
            if (owner && native && dataSourceId) {
              const ownerContainer = await client.fidelity.database(owner.id);
              const source = await client.fidelity.dataSource(dataSourceId);
              const placement = linkedPlacement({ block, parent, container, views, owner: ownerContainer, source });
              if (placement && !guard.reason(native, false)) {
                const linkId = importedLinkId(host.id, placement.containerId);
                linkedPlans.set(key, { scope: { database: native, containerId: placement.containerId, dataSourceId, host, linkId }, views });
              }
            }
          }
          if (!linkedPlans.has(key)) {
            unresolvedHosts.add(host.id);
            note("unresolved", at(host.key, { item: "linked view", info: "unverified_linked_source" }, block.id));
          }
        } catch (error) {
          if (!isUnavailableViewRead(error)) throw error;
          unresolvedHosts.add(host.id);
          note("unresolved", at(host.key, { item: "linked view", info: "unavailable_view_metadata" }, block.id));
        }
      }
      if (block.children) await discoverLinked(host, block.children, { type: "block_id", id: block.id });
    }
  };
  // Existing collaborative content is not rewritten. Read source blocks only for a host that can
  // contain imported linked views; their tabs can be updated if the native block still exists.
  const plannedHosts = new Set(withContent.map(([id]) => id));
  step("content_links", contentItems.length);
  for (const [id, item, blocks] of withContent) {
    await discoverLinked(target.get(id)!, blocks, { type: "page_id", id: item.page.id });
    job.done++;
  }
  for (const [id, item] of contentItems) {
    if (plannedHosts.has(id)) continue;
    const host = target.get(id)!;
    if (!guard.reason(host) && guard.link(id)?.provenance?.content?.status === "complete" &&
        pageBlocks(readContent(guard.collab, guard.db, host.id)).some(b => b.node.type === "databaseBlock" && b.node.attrs?.linked === true)) {
      const blocks = await loadBlocks(item.page.id);
      await discoverLinked(host, blocks, { type: "page_id", id: item.page.id });
    }
    job.done++;
  }
  const pendingSynced = new Map<string, ImportTarget>();
  const syncedFor = (host: ImportTarget, revision: string) =>
    async (originalId: string, original: boolean, load: () => Promise<ProseMirrorNode[]>): Promise<string | false> => {
      const key = "synced:" + normId(originalId);
      const plan = originalHosts.get(key);
      if (plan === null) throw new ImportWriteConflict("incomplete_source");
      const owner = plan ?? host;
      const ownerRevision = editedAt(items.get(owner.key)!);
      let link = guard.link(key);
      if (!link) {
        guard.ensure(host, "content", revision);
        guard.ensure(owner, "content", ownerRevision);
        if (!guard.canCreate(owner.id, "block")) throw new ImportWriteConflict("unavailable");
        const id = randomUUID();
        db.transaction(() => {
          guard.ensure(owner, "content", ownerRevision);
          if (guard.link(key) || !guard.canCreate(owner.id, "block")) throw new ImportWriteConflict("unavailable");
          db.insert(pages).values({ id, workspaceId: o.workspaceId, parentId: owner.id, kind: "block", title: "", createdBy: o.userId }).run();
          db.insert(notionLinks).values({ workspaceId: o.workspaceId, notionId: key, pageId: id, provenance: guard.initial(guard.page(id)!) }).run();
        });
        link = guard.link(key)!;
      }
      const existing = guard.page(link.pageId);
      const block: ImportTarget = { key, id: link.pageId, title: "", parentId: link.provenance?.parentId ?? existing?.parentId ?? null, kind: "block", isNew: false };
      const reason = guard.reason(block, false);
      if (reason) throw new ImportWriteConflict(reason);
      targetByNativeId.set(block.id, block);
      // A copy never rewrites the existing original. Its native reference retains the original's permissions.
      const state = link.provenance?.content;
      if (!state) {
        if (original || o.refresh) conflict(host.key, "synced content", "legacy", key);
        return block.id;
      }
      if (state.status === "complete") {
        if (original && (o.refresh || state.sourceRevision !== ownerRevision)) conflict(host.key, "synced content", "collaborative_replacement", key);
        return block.id;
      }
      pendingSynced.set(key, block);
      if (block.parentId !== owner.id) throw new ImportWriteConflict("moved");
      if (!original && plan && owner.id !== host.id) return block.id;
      if (!attempt(block, "content", ownerRevision)) throw new ImportWriteConflict("interrupted");
      const nested = await load();
      guard.ensure(host, "content", revision);
      const nestedDoc: ProseMirrorNode = { type: "doc", content: nested.length ? nested : [{ type: "paragraph" }] };
      await guard.initializeContent(block, ownerRevision, nestedDoc, () => validateContent(nestedDoc, host.id));
      pendingSynced.delete(key);
      return block.id;
    };

  function validateContent(node: ProseMirrorNode, ownerId: string) {
    if (node.type === "pageLink" || node.type === "databaseBlock" || node.type === "syncedBlock") {
      const referenced = targetByNativeId.get(String(node.type === "syncedBlock" ? node.attrs?.sourceId : node.attrs?.pageId));
      if (!referenced || guard.reason(referenced, false)) throw new ImportWriteConflict("unavailable");
    }
    for (const attr of ["url", "src"]) {
      const url = node.attrs?.[attr];
      if (typeof url === "string" && url.startsWith("/api/attachments/")) assertAttachment(ownerId, url.split("/").pop()!);
    }
    for (const child of node.content ?? []) validateContent(child, ownerId);
  }

  step("content", withContent.length);
  for (const [id, item, blocks] of withContent) {
    await breathe();
    const page = target.get(id)!;
    const revision = editedAt(item);
    if (!attempt(page, "content", revision)) { job.done++; continue; }
    if (unresolvedHosts.has(page.id)) {
      conflict(id, "content", "incomplete_source");
      job.done++;
      continue;
    }
    try {
      const doc = await blocksToDoc(blocks, {
        pageFor: (notionId) => {
          const x = pageFor(notionId);
          const it = items.get(normId(notionId));
          return x && it ? { ...x, inline: it.kind === "database" && it.database.is_inline !== false } : null;
        },
        linkedDatabase: blockId => {
          const key = linkedKey(page, blockId);
          if (omittedLinked.has(key)) return "omitted";
          if (items.get(normId(blockId))?.kind === "database") {
            if (!pageFor(blockId)) throw new ImportWriteConflict("unavailable");
            return null; // Verified ordinary child; the converter uses pageFor.
          }
          const plan = linkedPlans.get(key);
          if (!plan) throw new ImportWriteConflict("incomplete_source");
          const reason = guard.reason(plan.scope.database, false);
          if (reason) throw new ImportWriteConflict(reason);
          return { databaseId: plan.scope.database.id, linkId: plan.scope.linkId! };
        },
        saveFile: (url, name, slot) => saveFile(page, "content", revision, "block:" + slot, url, name),
        note: (what, detail) => {
          note(what, at(id, { info: detail?.info }, detail?.blockId));
          if (what === "fileMissing") throw new ImportWriteConflict("incomplete_source");
        },
        synced: syncedFor(page, revision),
      });
      await guard.initializeContent(page, revision, doc, () => validateContent(doc, page.id));
      touch(id);
    } catch (error) {
      onConflict(page, "content", error);
    }
    job.done++;
  }
  for (const p of pendingSynced.values()) conflict(p.key, "synced content", "interrupted");
  step("linked_views", linkedPlans.size);
  for (const { scope, views } of linkedPlans.values()) {
    await breathe();
    if (!unresolvedHosts.has(scope.host!.id)) importViews(scope, views);
    job.done++;
  }

  // Provenance was committed per mutation, never advanced merely because the whole job reached its end.
  for (const [id, page] of target) {
    if (!page.isNew) report[touched.has(id) ? "updated" : "unchanged"]++;
  }
}

/** Name of an image icon, for the report: its file's name, or the custom emoji's. */
function iconName(icon: NotionIcon): string {
  if (icon?.type === "custom_emoji") return icon.custom_emoji?.name || fileName(icon.custom_emoji?.url ?? "", "");
  const url = icon?.type === "file" ? icon.file?.url : icon?.type === "external" ? icon.external?.url : "";
  // Notion's own icons have relative addresses.
  return url ? fileName(url.startsWith("/") ? `https://www.notion.so${url}` : url, "") : "";
}

/** Title of a Notion page: its title property. */
export function pageTitle(page: NotionPage): string {
  const title = Object.values(page.properties ?? {}).find((p) => p.type === "title");
  return plainText(title?.title);
}

/** Column types that need nothing else than their own settings. */
function plainColumn(p: NotionPropertySchema, note: (what: string, info?: string) => void): { type: PropertyType; config: PropertyConfig } | null {
  switch (p.type) {
    case "title":
      return { type: "title", config: {} };
    case "rich_text":
      return { type: "text", config: {} };
    case "phone_number":
      return { type: "phone", config: {} };
    case "unique_id": {
      // Whispmind's prefixes are letters, digits and _.
      const prefix = (p.unique_id?.prefix ?? "").replace(/[^\p{L}\p{N}_]/gu, "").slice(0, 20);
      return { type: "unique_id", config: prefix ? { prefix } : {} };
    }
    case "number": {
      const format = p.number?.format ?? "number";
      if (format === "percent") return { type: "percent", config: { decimals: 0 } };
      if (NUMBER_FORMATS[format]) return { type: "currency", config: { currency: NUMBER_FORMATS[format], decimals: 2 } };
      return { type: "number", config: {} };
    }
    case "select":
      return { type: "select", config: { options: toOptions(p.select?.options) } };
    case "status":
      return { type: "status", config: { options: toStatusOptions(p.status) } };
    case "multi_select":
      return { type: "multi_select", config: { options: toOptions(p.multi_select?.options) } };
    case "date":
      return { type: "date", config: {} };
    case "checkbox":
      return { type: "checkbox", config: {} };
    case "url":
      return { type: "url", config: {} };
    case "email":
      return { type: "email", config: {} };
    case "people":
      return { type: "person", config: {} };
    case "files":
      return { type: "file", config: {} };
    case "created_time":
      return { type: "created_time", config: {} };
    case "last_edited_time":
      return { type: "last_edited_time", config: {} };
    case "created_by":
      return { type: "created_by", config: {} };
    case "last_edited_by":
      return { type: "last_edited_by", config: {} };
    case "relation":
    case "rollup":
    case "formula":
      return null;
    default:
      note("propertyType", p.type);
      return null;
  }
}

interface CellContext {
  snapshot: PropertyType | undefined;
  relationIds: () => Promise<string[]>;
  rowFor: (notionId: string) => string | null;
  personId: (u: { id: string; person?: { email?: string } }) => string | null;
  saveFile: (url: string, name: string, slot: string) => Promise<{ url: string; name: string } | null>;
  /** Notes what couldn't be imported as it was in this cell; info names the file, the people… */
  note: (what: string, info?: string) => void;
}

/** A Notion cell as a Whispmind value (null when empty or computed by Whispmind). */
async function cellValue(schema: NotionPropertySchema, v: NotionPropertyValue, prop: DatabaseProperty, c: CellContext): Promise<CellValue> {
  if (c.snapshot) {
    const f = v.formula;
    if (f) {
      const result = f[f.type];
      if (result === null) return null;
      if (c.snapshot === "number" && f.type === "number" && typeof result === "number") return result;
      if (c.snapshot === "checkbox" && f.type === "boolean" && typeof result === "boolean") return result;
      if (c.snapshot === "date" && f.type === "date" && f.date) return { start: f.date.start, end: f.date.end };
      if (c.snapshot === "text" && (typeof result === "string" || typeof result === "number" || typeof result === "boolean")) return String(result);
    }
    c.note("conflict", "incomplete_source");
    return null;
  }
  const option = (o: { id: string; name: string; color: string } | null | undefined) => {
    if (!o) return null;
    const known = prop.config.options?.find((x) => x.id === o.id);
    if (known) return known.id;
    c.note("conflict", "missing_option");
    return null;
  };
  switch (schema.type) {
    case "rich_text":
      return plainText(v.rich_text) || null;
    case "phone_number":
      return v.phone_number ?? null;
    case "unique_id":
      if (prop.type === "unique_id") return typeof v.unique_id?.number === "number" ? v.unique_id.number : null;
      return v.unique_id?.number === null || v.unique_id?.number === undefined
        ? null
        : `${v.unique_id.prefix ? `${v.unique_id.prefix}-` : ""}${v.unique_id.number}`;
    case "number":
      if (typeof v.number !== "number") return null;
      return prop.type === "percent" ? Math.round(v.number * 100 * 1e6) / 1e6 : v.number;
    case "select":
      return option(v.select);
    case "status":
      return option(v.status);
    case "multi_select":
      return (v.multi_select ?? []).map(option).filter((x): x is string => !!x);
    case "date":
      return v.date ? { start: v.date.start, end: v.date.end } : null;
    case "checkbox":
      return v.checkbox ?? null;
    case "url":
      return v.url ?? null;
    case "email":
      return v.email ?? null;
    case "people": {
      const people = v.people ?? [];
      const ids = people.map(c.personId).filter((x): x is string => !!x);
      const missing = people.filter((u) => !c.personId(u));
      if (missing.length) c.note("person", missing.map((u) => u.name || u.person?.email || u.id).join(", "));
      return ids;
    }
    case "files": {
      const out: { id: string; name: string }[] = [];
      for (const [slot, f] of (v.files ?? []).entries()) {
        const url = f.type === "file" ? f.file?.url : undefined;
        const saved = url ? await c.saveFile(url, f.name || fileName(url), String(slot)) : null;
        if (saved) out.push({ id: saved.url.split("/").pop()!, name: saved.name });
        else c.note(f.type === "external" ? "externalFile" : "fileMissing", f.name || fileName(url ?? f.external?.url ?? "", ""));
      }
      return out;
    }
    case "relation": {
      const ids = await c.relationIds();
      const mapped = ids.map(c.rowFor).filter((x): x is string => !!x);
      if (mapped.length < ids.length) c.note("relationNotShared");
      return mapped;
    }
    default:
      return null;
  }
}
