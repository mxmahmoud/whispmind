import { createHash, randomBytes, randomUUID } from "node:crypto";
import readline from "node:readline";
import { Readable } from "node:stream";
import type { FastifyInstance, FastifyPluginAsync, FastifyReply } from "fastify";
import { and, count, eq, gt, inArray, isNotNull, isNull, lte, or } from "drizzle-orm";
import yauzl from "yauzl";
import yazl from "yazl";
import { z } from "zod";
import {
  allViewFilters,
  assertRelationIdentityFilters,
  columnDefault,
  currentLocale,
  hasRelationIdentityFilters,
  isLocale,
  PROPERTY_TYPES,
  propertyConfigSchema,
  RelationIdentityFilterError,
  t,
  uniqueConstraintsInputSchema,
  VIEW_TYPES,
  viewConfigSchema,
  type CellValue,
  type DatabaseProperty,
  type PageRole,
  type PropertyConfig,
} from "@whispmind/shared";
import { attachments, databaseProperties, databaseUniqueConstraints, databaseViews, downloadTickets, pages, users } from "./db/schema.js";
import type { Db } from "./db/index.js";
import { currentTokenScope, tokenScopeById, withTokenScope } from "./api-tokens.js";
import { audit } from "./audit.js";
import { canReadAs, type CanRead, findView, isFile, isText, listOf, listProperties, listRowPages, listUniqueConstraints, listViews, loadDatabase, validateIdentityConfig } from "./databases.js";
import { fileStore, isFileId } from "./files.js";
import { mayStillEnter } from "./guests.js";
import { attachmentHeader, HttpError, notFound, parseBody, requireUser } from "./http.js";
import { withLocale } from "./i18n.js";
import { nextPosition, rowOf, type PageMeta } from "./pages.js";
import { noteOutside } from "./ai-outside.js";
import { CAN_CREATE_ROOT_PAGES, requirePageRole, requireWorkspaceRole } from "./permissions.js";
import { databaseCsv, databaseJson, safeName } from "./export.js";
import { withoutSources } from "./button-choices.js";
import { sourceInReach, stepsInReach } from "./step-targets.js";
import { keepsNotifySteps, withoutNotifySteps } from "./templates.js";
import { redactSecretAfter } from "./upload-urls.js";

/**
 * Lossless export of one database, and its import as a new database.
 *
 * A zip holds `database.json` (the schema: properties with their ids, types and settings, views, unique constraints, and
 * the files cells refer to) and `rows.jsonl` (one row per line: id, title, icon, position and the stored cell values).
 * Computed columns (formulas, rollups, creation and edit times) are definitions only: they are computed again. Relations
 * name rows by id. Files are listed by reference (id, name, size, SHA-256), never their bytes. See docs/API.md.
 */
export const EXPORT_FORMAT = "whispmind-database/v1";
/** The format's name in exports made before the rename to Whispmind: still imported. */
export const LEGACY_EXPORT_FORMAT = "nootion-database/v1";
const MAX_ROWS = 200_000;
const MAX_PROPERTIES = 500;
const MAX_VIEWS = 200;
const MAX_META_BYTES = 16 * 1024 * 1024;
const MAX_ROWS_BYTES = 512 * 1024 * 1024;
const MAX_LINE_BYTES = 2 * 1024 * 1024;
/** How many examples of each kind of problem a report lists. */
const SAMPLES = 20;
/** Cells computed by the server: nothing is stored for them. */
const DERIVED = new Set<string>(["title", "created_time", "last_edited_time", "created_by", "last_edited_by", "formula", "rollup", "button"]);

// --- The file's format ---------------------------------------------------------------------------

const cellValues = z.record(z.string(), z.unknown());
const propertySchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(200),
  type: z.enum(PROPERTY_TYPES),
  config: z.record(z.string(), z.unknown()).default({}),
});
const viewSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().max(200),
  type: z.string().min(1).max(40),
  config: z.record(z.string(), z.unknown()).default({}),
});
const fileRefSchema = z.object({
  rowId: z.string(),
  propertyId: z.string(),
  attachmentId: z.string(),
  name: z.string(),
  size: z.number(),
  sha256: z.string().nullable(),
});
const bundleSchema = z.object({
  format: z.enum([EXPORT_FORMAT, LEGACY_EXPORT_FORMAT]),
  exportedAt: z.string().optional(),
  database: z.object({
    id: z.string().min(1).max(64),
    title: z.string().max(500),
    icon: z.string().nullable().default(null),
    description: z.string().max(5000).default(""),
  }),
  properties: z.array(propertySchema).min(1).max(MAX_PROPERTIES),
  views: z.array(viewSchema).max(MAX_VIEWS).default([]),
  uniqueConstraints: uniqueConstraintsInputSchema.shape.constraints.default([]),
  files: z.array(fileRefSchema).default([]),
  counts: z.object({ rows: z.number().int().min(0) }),
});
type Bundle = z.infer<typeof bundleSchema>;
const rowSchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().max(500).default(""),
  icon: z.string().max(200).nullable().default(null),
  position: z.number().int().default(0),
  values: cellValues.default({}),
});
type BundleRow = z.infer<typeof rowSchema>;

// --- Export --------------------------------------------------------------------------------------

/**
 * The SHA-256 of a stored file, or null when it is missing. A cell that a desktop sync pushed may name any text as a file: one
 * that is no file id is missing too, and the store isn't asked, as a bucket's throws for it.
 */
async function fileHash(app: FastifyInstance, id: string): Promise<string | null> {
  if (!isFileId(id)) return null;
  const opened = await fileStore(app.config.dataDir).open(id);
  if (!opened) return null;
  const hash = createHash("sha256");
  for await (const chunk of opened.stream) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

/**
 * The database as the reader can see it: rows they cannot read are left out, and so are relation targets they cannot
 * read. Resolves to the zip's stream and the number of rows in it.
 */
export async function exportDatabase(
  app: FastifyInstance,
  userId: string,
  databaseId: string,
): Promise<{ stream: NodeJS.ReadableStream; title: string; rows: number }> {
  const { db } = app;
  await app.collab.flushPendingStores();
  const page = db
    .select()
    .from(pages)
    .where(and(eq(pages.id, databaseId), eq(pages.kind, "database")))
    .get();
  if (!page) throw notFound();
  const canRead = canReadAs(db, userId);
  const properties = listProperties(db, databaseId);
  const stored = properties.filter((p) => !DERIVED.has(p.type));
  const all = listRowPages(db, databaseId);
  // One query for the rows that read like their database; a row with a share of its own is asked about separately.
  const inherited =
    canRead.children?.(
      databaseId,
      all.map((r) => r.id),
    ) ?? new Set<string>();
  const rows = all.filter((r) => inherited.has(r.id) || canRead(r.id));

  const files: Bundle["files"] = [];
  const hashes = new Map<string, Promise<string | null>>();
  const lines: string[] = [];
  // Which relation targets exist and are readable, per target database, checked once.
  const readable = new Map<string, boolean>();
  const canSee = (id: string) => {
    let ok = readable.get(id);
    if (ok === undefined) readable.set(id, (ok = inherited.has(id) || canRead(id)));
    return ok;
  };
  for (const r of rows) {
    const values: Record<string, unknown> = {};
    for (const p of stored) {
      let v = (r.props ?? {})[p.id] as CellValue | undefined;
      // Stored cells are read here: what doesn't belong in a list of rows or files is left out, as everywhere (toRow).
      if (p.type === "relation" || p.type === "file") v = listOf(v, p.type === "file" ? isFile : isText);
      if (v === undefined || v === null) continue;
      if (p.type === "relation") v = (v as string[]).filter((id) => canSee(id));
      if (p.type === "file") {
        for (const f of v as { id: string; name: string }[]) {
          if (!hashes.has(f.id)) {
            const hash = fileHash(app, f.id);
            // All start now and are awaited one after another below: with a bucket that can't be reached the others fail
            // while nothing awaits them yet, and a failure nothing handles stops the server. The await still sees it.
            hash.catch(() => {});
            hashes.set(f.id, hash);
          }
          const stored = db.select({ filename: attachments.filename, size: attachments.size }).from(attachments).where(eq(attachments.id, f.id)).get();
          files.push({ rowId: r.id, propertyId: p.id, attachmentId: f.id, name: stored?.filename ?? f.name, size: stored?.size ?? 0, sha256: null });
        }
      }
      values[p.id] = v;
    }
    lines.push(JSON.stringify({ id: r.id, title: r.title, icon: r.icon, position: r.position, values }));
  }
  for (const f of files) f.sha256 = (await hashes.get(f.attachmentId)) ?? null;

  const meta: Bundle = {
    format: EXPORT_FORMAT,
    exportedAt: new Date().toISOString(),
    database: { id: page.id, title: page.title, icon: page.icon, description: page.description },
    properties: properties.map((p) => ({ id: p.id, name: p.name, type: p.type, config: p.config as Record<string, unknown> })),
    views: listViews(db, databaseId)
      // A view that names a particular row of another database is not for everyone: it stays out.
      .filter((v) => !hasRelationIdentityFilters(v.config))
      .map((v) => ({ id: v.id, name: v.name, type: v.type, config: v.config as Record<string, unknown> })),
    uniqueConstraints: listUniqueConstraints(db, databaseId).map((c) => ({ propertyIds: c.propertyIds, caseInsensitive: c.caseInsensitive, trim: c.trim })),
    files,
    counts: { rows: rows.length },
  };
  const zip = new yazl.ZipFile();
  zip.addBuffer(Buffer.from(JSON.stringify(meta)), "database.json");
  zip.addReadStream(Readable.from(chunked(lines)), "rows.jsonl");
  zip.end();
  return { stream: zip.outputStream, title: page.title, rows: rows.length };
}

/** Lines joined a few thousand at a time, so that a large export streams instead of one string. */
function* chunked(lines: string[], size = 2000): Generator<string> {
  for (let i = 0; i < lines.length; i += size) yield `${lines.slice(i, i + size).join("\n")}\n`;
}

// --- Reading a file ------------------------------------------------------------------------------

/** Reads the two entries of an export, within limits that a hostile file cannot exceed (sizes are checked as they are read). */
async function readBundle(file: string): Promise<{ meta: Bundle; rows: BundleRow[]; badLines: number }> {
  const bad = () => new HttpError(400, "bad_export_file", t("databaseImport.badFile"));
  const zip = await new Promise<yauzl.ZipFile>((resolve, reject) =>
    yauzl.open(file, { lazyEntries: true, autoClose: true, validateEntrySizes: true, strictFileNames: true }, (err, z) =>
      err || !z ? reject(bad()) : resolve(z),
    ),
  );
  let metaText: string | null = null;
  const rows: BundleRow[] = [];
  let sawRows = false;
  let badLines = 0;
  await new Promise<void>((resolve, reject) => {
    let entries = 0;
    zip.on("error", () => reject(bad()));
    zip.on("end", resolve);
    zip.on("entry", (entry: yauzl.Entry) => {
      if (++entries > 50) return reject(bad());
      const name = entry.fileName;
      if (name !== "database.json" && name !== "rows.jsonl") return zip.readEntry();
      if (entry.uncompressedSize > (name === "database.json" ? MAX_META_BYTES : MAX_ROWS_BYTES))
        return reject(new HttpError(413, "export_too_large", t("databaseImport.tooLarge")));
      zip.openReadStream(entry, (err, stream) => {
        if (err || !stream) return reject(bad());
        stream.on("error", () => reject(bad()));
        if (name === "database.json") {
          const chunks: Buffer[] = [];
          stream.on("data", (c: Buffer) => chunks.push(c));
          stream.on("end", () => {
            metaText = Buffer.concat(chunks).toString("utf8");
            zip.readEntry();
          });
          return;
        }
        sawRows = true;
        const lines = readline.createInterface({ input: stream, crlfDelay: Infinity });
        lines.on("line", (line) => {
          if (!line.trim()) return;
          if (line.length > MAX_LINE_BYTES || rows.length >= MAX_ROWS) return void (badLines += 1);
          try {
            const parsed = rowSchema.safeParse(JSON.parse(line));
            if (parsed.success) rows.push(parsed.data);
            else badLines += 1;
          } catch {
            badLines += 1;
          }
        });
        lines.on("close", () => zip.readEntry());
      });
    });
    zip.readEntry();
  });
  if (metaText === null || !sawRows) throw bad();
  let json: unknown;
  try {
    json = JSON.parse(metaText);
  } catch {
    throw bad();
  }
  const meta = bundleSchema.safeParse(json);
  if (!meta.success)
    throw new HttpError(400, "bad_export_file", t("databaseImport.badFile"), {
      issues: meta.error.issues.slice(0, 10).map((i) => `${i.path.join(".")}: ${i.message}`),
    });
  return { meta: meta.data, rows, badLines };
}

// --- Import --------------------------------------------------------------------------------------

export interface ImportReport {
  format: string;
  dryRun: boolean;
  /** Set once the database exists. */
  databaseId: string | null;
  title: string;
  counts: { properties: number; views: number; rows: number; uniqueConstraints: number };
  relations: {
    /** Relation cells pointing at rows of the imported database (new ids). */
    inside: number;
    /** Cells pointing at rows of other databases that still exist: kept by id. */
    outside: number;
    /** Cells pointing at rows that do not exist (or that you cannot read): left out, never invented. */
    missing: number;
    /** Relations to other databases are one-way in the new database: its twin columns stay as they are. */
    oneWay: string[];
    missingSamples: { row: string; property: string; target: string }[];
  };
  dropped: {
    /** File cells: only references are exported; no cell is restored. */
    files: number;
    people: number;
    invalid: number;
    badLines: number;
    /**
     * With an API token: steps of buttons that reach outside its spaces, the questions of their forms that took their choices from
     * there, and the columns these buttons were in.
     */
    steps: number;
    choices: number;
    stepColumns: string[];
    samples: { row: string; property: string; reason: string }[];
  };
  /** Why the file cannot be imported at all; empty when it can. */
  blocking: string[];
}

const stringList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** Replaces ids (as values or object keys) anywhere in a settings tree: filters, sorts, columns, rollups, groups… */
function remap(value: unknown, ids: Map<string, string>): unknown {
  if (typeof value === "string") return ids.get(value) ?? value;
  if (Array.isArray(value)) return value.map((v) => remap(v, ids));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [ids.get(k) ?? k, remap(v, ids)]));
  return value;
}

/** Existing rows of a database among these ids, the reader being allowed to read them. */
function existingRows(db: Db, databaseId: string, ids: string[], canRead: CanRead): Set<string> {
  const found = new Set<string>();
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    for (const r of db
      .select({ id: pages.id })
      .from(pages)
      .where(and(rowOf(databaseId), eq(pages.kind, "row"), isNull(pages.deletedAt), inArray(pages.id, chunk)))
      .all())
      found.add(r.id);
  }
  // Rows that read like their database in one query; the others one by one.
  const inherited = canRead.children?.(databaseId, [...found]) ?? new Set<string>();
  for (const id of found) if (!inherited.has(id) && !canRead(id)) found.delete(id);
  return found;
}

/**
 * The settings of the columns of a file as the app saves them (propertyConfigSchema), keys it doesn't know left out;
 * null for a column whose settings it refuses. A default goes when its column doesn't take it or is in a unique
 * constraint, as when one is set in the app. A button's notify steps go for someone who can't set them up (a guest, or
 * with an API token), as in a copy.
 */
function importedConfigs(db: Db, userId: string, meta: Bundle): (Record<string, unknown> | null)[] {
  const constrained = new Set(meta.uniqueConstraints.flatMap((c) => c.propertyIds));
  const keepNotify = keepsNotifySteps(db, userId);
  return meta.properties.map((p) => {
    const { default: given, ...rest } = p.config;
    const parsed = propertyConfigSchema.strip().safeParse(rest);
    if (!parsed.success) return null;
    const config: PropertyConfig = keepNotify ? parsed.data : withoutNotifySteps(parsed.data);
    const fit = given === undefined || constrained.has(p.id) ? null : columnDefault({ type: p.type, config: { ...config, default: given as PropertyConfig["default"] } });
    if (fit !== null) config.default = fit;
    return config;
  });
}

/**
 * Turns an export into a new database. With `dryRun` nothing is written and the report says what would happen. The
 * new database gets new ids everywhere (properties, views, rows); relations inside the file follow the new row ids.
 */
export function importDatabase(
  app: FastifyInstance,
  user: { id: string },
  parsed: { meta: Bundle; rows: BundleRow[]; badLines: number },
  target: { workspaceId: string; parentId: string | null; title?: string },
  dryRun: boolean,
): ImportReport {
  const { db } = app;
  const { rows } = parsed;
  const configs = importedConfigs(db, user.id, parsed.meta);
  const meta: Bundle = { ...parsed.meta, properties: parsed.meta.properties.map((p, i) => ({ ...p, config: configs[i] ?? p.config })) };
  const canRead = canReadAs(db, user.id);
  // Views are kept only when their settings are valid. A view that names a particular row of another database is never
  // exported (see exportDatabase), so one in a file was not made by an export: it is left out too.
  const views = meta.views.flatMap((v) => {
    const config = viewConfigSchema.safeParse(v.config);
    if (!(VIEW_TYPES as readonly string[]).includes(v.type) || !config.success || hasRelationIdentityFilters(config.data)) return [];
    return [{ ...v, config: config.data as Record<string, unknown> }];
  });
  const blocking: string[] = [];
  meta.properties.forEach((p, i) => {
    if (!configs[i]) blocking.push(t("databaseImport.badSettings", { name: p.name }));
  });
  const titles = meta.properties.filter((p) => p.type === "title");
  if (titles.length !== 1) blocking.push(t("databaseImport.oneTitle"));
  const propertyIds = new Set(meta.properties.map((p) => p.id));
  if (propertyIds.size !== meta.properties.length) blocking.push(t("databaseImport.duplicateIds"));
  if (new Set(rows.map((r) => r.id)).size !== rows.length) blocking.push(t("databaseImport.duplicateIds"));
  if (rows.length !== meta.counts.rows || parsed.badLines) blocking.push(t("databaseImport.rowsMismatch", { expected: meta.counts.rows, found: rows.length }));

  // Relations to another database need that database: it keeps being the target, one-way.
  const oneWay: string[] = [];
  for (const p of meta.properties) {
    if (p.type !== "relation") continue;
    const other = typeof p.config.databaseId === "string" ? p.config.databaseId : null;
    if (!other || other === meta.database.id) continue;
    const exists = db
      .select({ id: pages.id })
      .from(pages)
      .where(and(eq(pages.id, other), eq(pages.kind, "database"), isNull(pages.deletedAt)))
      .get();
    if (!exists || !canRead(other)) blocking.push(t("databaseImport.relationTarget", { name: p.name }));
    else oneWay.push(p.name);
  }
  for (const p of meta.properties) {
    if (p.type === "rollup" && typeof p.config.relationPropertyId === "string" && !propertyIds.has(p.config.relationPropertyId))
      blocking.push(t("databaseImport.rollupRelation", { name: p.name }));
  }

  const report: ImportReport = {
    format: meta.format,
    dryRun,
    databaseId: null,
    title: target.title ?? meta.database.title,
    counts: { properties: meta.properties.length, views: views.length, rows: rows.length, uniqueConstraints: meta.uniqueConstraints.length },
    relations: { inside: 0, outside: 0, missing: 0, oneWay, missingSamples: [] },
    dropped: { files: 0, people: 0, invalid: 0, badLines: parsed.badLines, steps: 0, choices: 0, stepColumns: [], samples: [] },
    blocking,
  };
  if (blocking.length) return report;

  // New ids, and the target of each relation resolved before any row is written.
  const newDb = randomUUID();
  const propMap = new Map(meta.properties.map((p) => [p.id, randomUUID()] as const));
  const rowMap = new Map(rows.map((r) => [r.id, randomUUID()] as const));
  const viewMap = new Map(views.map((v) => [v.id, randomUUID()] as const));
  const idMap = new Map<string, string>([...propMap, [meta.database.id, newDb]]);
  const byId = new Map(meta.properties.map((p) => [p.id, p] as const));
  const sample = (list: { row: string; property: string; reason: string }[], row: BundleRow, property: string, reason: string) => {
    if (list.length < SAMPLES) list.push({ row: row.title || row.id, property, reason });
  };

  // Rows of other databases and people that the file names, looked up in a few queries.
  const outsideIds = new Map<string, Set<string>>();
  const people = new Set<string>();
  for (const r of rows)
    for (const [pid, v] of Object.entries(r.values)) {
      const p = byId.get(pid);
      if (!p) continue;
      if (p.type === "relation") {
        const other = String(p.config.databaseId ?? "");
        if (other && other !== meta.database.id)
          for (const id of stringList(v)) (outsideIds.get(other) ?? outsideIds.set(other, new Set()).get(other)!).add(id);
      } else if (p.type === "person") for (const id of stringList(v)) people.add(id);
    }
  const outsideFound = new Map<string, Set<string>>([...outsideIds].map(([dbId, ids]) => [dbId, existingRows(db, dbId, [...ids], canRead)] as const));
  const knownPeople = new Set<string>();
  const peopleList = [...people];
  for (let i = 0; i < peopleList.length; i += 500)
    for (const u of db
      .select({ id: users.id })
      .from(users)
      .where(inArray(users.id, peopleList.slice(i, i + 500)))
      .all())
      knownPeople.add(u.id);

  const newRows = rows.map((r) => {
    const values: Record<string, unknown> = {};
    for (const [pid, v] of Object.entries(r.values)) {
      const p = byId.get(pid);
      if (!p || v === null || v === undefined || DERIVED.has(p.type)) continue;
      const out = (value: unknown) => void (values[propMap.get(pid)!] = value);
      const invalid = (reason: string) => {
        report.dropped.invalid += 1;
        sample(report.dropped.samples, r, p.name, reason);
      };
      switch (p.type) {
        case "relation": {
          const self = p.config.databaseId === meta.database.id;
          const kept: string[] = [];
          for (const id of stringList(v)) {
            const mapped = self ? rowMap.get(id) : outsideFound.get(String(p.config.databaseId))?.has(id) ? id : undefined;
            if (mapped) {
              kept.push(mapped);
              report.relations[self ? "inside" : "outside"] += 1;
            } else {
              report.relations.missing += 1;
              if (report.relations.missingSamples.length < SAMPLES)
                report.relations.missingSamples.push({ row: r.title || r.id, property: p.name, target: id });
            }
          }
          if (kept.length) out(kept);
          break;
        }
        case "file":
          report.dropped.files += stringList(Array.isArray(v) ? (v as { id?: string }[]).map((f) => f?.id) : []).length;
          break;
        case "person": {
          const ids = stringList(v);
          const kept = ids.filter((id) => knownPeople.has(id));
          report.dropped.people += ids.length - kept.length;
          if (kept.length) out(kept);
          break;
        }
        case "select":
        case "status": {
          const options = (p.config.options as { id: string }[] | undefined) ?? [];
          if (typeof v === "string" && options.some((o) => o.id === v)) out(v);
          else invalid("unknown option");
          break;
        }
        case "multi_select": {
          const options = new Set(((p.config.options as { id: string }[] | undefined) ?? []).map((o) => o.id));
          const kept = stringList(v).filter((id) => options.has(id));
          if (kept.length !== stringList(v).length) invalid("unknown option");
          if (kept.length) out(kept);
          break;
        }
        case "number":
        case "currency":
        case "percent":
        case "unique_id":
          if (typeof v === "number" && Number.isFinite(v)) out(v);
          else invalid("not a number");
          break;
        case "checkbox":
          if (typeof v === "boolean") out(v);
          else invalid("not a boolean");
          break;
        case "date":
          if (typeof v === "object" && v !== null && typeof (v as { start?: unknown }).start === "string") out(v);
          else invalid("not a date");
          break;
        case "text":
        case "url":
        case "email":
        case "phone":
          if (typeof v === "string") out(v);
          else invalid("not a text");
          break;
        default:
          out(v);
      }
    }
    return { row: r, id: rowMap.get(r.id)!, values };
  });

  const columns = meta.properties.map((p, position): DatabaseProperty => {
    const config = remap(p.config, idMap) as PropertyConfig;
    // A relation to another database is one-way here: its twin column belongs to that database and stays untouched.
    if (p.type === "relation" && config.databaseId !== newDb) delete config.twinPropertyId;
    else if (p.type === "relation" && typeof p.config.twinPropertyId === "string" && !propMap.has(p.config.twinPropertyId)) delete config.twinPropertyId;
    return { id: propMap.get(p.id)!, name: p.name, type: p.type, config, position };
  });
  // Set up with a token, a button is held to its spaces (step-targets.ts): what a file brings beyond them stays out.
  if (currentTokenScope())
    for (const column of columns) {
      if (!column.config.button) continue;
      const { button, left } = withoutSources(column.config.button, (source) => sourceInReach(db, user.id, source, { databaseId: newDb, columns }));
      const steps = button.steps.filter((step) => stepsInReach(db, user.id, [step], { databaseId: newDb, columns, viewsMustExist: true }));
      if (steps.length === button.steps.length && !left) continue;
      report.dropped.steps += button.steps.length - steps.length;
      report.dropped.choices += left;
      report.dropped.stepColumns.push(column.name);
      column.config = { ...column.config, button: { ...button, steps } };
    }
  if (dryRun) return report;

  const position = nextPosition(db, target.workspaceId, target.parentId);
  db.transaction((tx) => {
    tx.insert(pages)
      .values({
        id: newDb,
        kind: "database",
        workspaceId: target.workspaceId,
        parentId: target.parentId,
        title: report.title,
        icon: meta.database.icon,
        description: meta.database.description,
        position,
        createdBy: user.id,
      })
      .run();
    for (const column of columns)
      tx.insert(databaseProperties)
        .values({ ...column, databaseId: newDb })
        .run();
    views.forEach((v, index) => {
      tx.insert(databaseViews)
        .values({
          id: viewMap.get(v.id)!,
          databaseId: newDb,
          name: v.name,
          type: v.type,
          config: remap(v.config, idMap) as Record<string, unknown>,
          position: index,
        })
        .run();
    });
    if (!views.length)
      tx.insert(databaseViews)
        .values({ id: randomUUID(), databaseId: newDb, name: t("view.defaultTable"), type: "table", position: 0 })
        .run();
    meta.uniqueConstraints.forEach((c, index) => {
      tx.insert(databaseUniqueConstraints)
        .values({
          id: randomUUID(),
          databaseId: newDb,
          position: index,
          propertyIds: c.propertyIds.map((id) => propMap.get(id) ?? id),
          caseInsensitive: c.caseInsensitive ?? true,
          trim: c.trim ?? true,
        })
        .run();
    });
    for (let i = 0; i < newRows.length; i += 250) {
      tx.insert(pages)
        .values(
          newRows.slice(i, i + 250).map(({ row, id, values }) => ({
            id,
            kind: "row" as const,
            workspaceId: target.workspaceId,
            parentId: newDb,
            title: row.title,
            icon: row.icon,
            props: values as Record<string, CellValue>,
            position: row.position,
            createdBy: user.id,
          })),
        )
        .run();
    }
  });
  noteOutside(db, [newDb], "import");
  report.databaseId = newDb;
  return report;
}

// --- Routes --------------------------------------------------------------------------------------

const DEFAULT_TTL_SECONDS = 5 * 60;
const MAX_TTL_SECONDS = 15 * 60;
const MAX_OUTSTANDING = 20;
const hashSecret = (secret: string) => createHash("sha256").update(secret).digest("hex");
const today = () => new Date().toISOString().slice(0, 10);

/** The request address with a download secret hidden, for logs: found as redactRequestUrl finds an upload's. */
export function redactDownloadUrl(url: string): string {
  return redactSecretAfter(url, "/api/downloads/");
}

export function purgeDownloadTickets(db: Db) {
  db.delete(downloadTickets)
    .where(or(lte(downloadTickets.expiresAt, new Date()), isNotNull(downloadTickets.consumedAt)))
    .run();
}

const importInput = z.object({
  /** An export file attached to a page you can read (upload it with the page's attachments or an upload URL). */
  attachmentId: z.string().min(1).max(64),
  workspaceId: z.string().min(1).max(64),
  parentId: z.string().min(1).max(64).nullable().default(null),
  title: z.string().trim().min(1).max(500).optional(),
});

/** The files a database can be had as: the lossless zip, or its rows as a table or a list, with computed columns worked out. */
export const EXPORT_FILES = ["whispmind", "csv", "csv_semicolon", "json"] as const;
type ExportFile = (typeof EXPORT_FILES)[number];
const extension = (format: ExportFile) => (format === "whispmind" ? "zip" : format === "json" ? "json" : "csv");

/** Sends the rows of a database as CSV or JSON, as `userId` can read them: all of them, or those of a view with its columns, in its order. */
export function sendDatabaseRows(db: Db, reply: FastifyReply, userId: string, page: PageMeta, role: PageRole, format: Exclude<ExportFile, "whispmind">, viewId?: string | null) {
  const canRead = canReadAs(db, userId);
  // A linked view's view is exported as well, with the same identity authorization.
  const selected = viewId ? findView(db, page.id, viewId) : undefined;
  if (selected && hasRelationIdentityFilters(selected.config)) {
    const owner = db.select({ pageId: databaseViews.ownerPageId }).from(databaseViews).where(eq(databaseViews.id, selected.id)).get()?.pageId;
    if (owner) requirePageRole(db, userId, owner, "viewer");
    validateIdentityConfig(db, listProperties(db, page.id), selected.config, canRead);
  }
  const views = listViews(db, page.id);
  if (selected && !views.some((v) => v.id === selected.id)) views.push(selected);
  const data = loadDatabase(db, page, role, canRead, undefined, views);
  const effective = data.views.find((v) => v.id === viewId);
  if (effective && hasRelationIdentityFilters(effective.config)) {
    try {
      assertRelationIdentityFilters(data, allViewFilters(effective.config));
    } catch (error) {
      if (error instanceof RelationIdentityFilterError) throw new HttpError(400, "unavailable_relation_reference", "Relation filter reference unavailable.");
      throw error;
    }
  }
  reply.header("content-disposition", attachmentHeader(`${safeName(page.title)}.${extension(format)}`));
  return format === "json"
    ? reply.header("content-type", "application/json; charset=utf-8").send(JSON.stringify(databaseJson(data, viewId ?? undefined), null, 2))
    : reply.header("content-type", "text/csv; charset=utf-8").send(databaseCsv(data, viewId ?? undefined, format === "csv_semicolon" ? ";" : ","));
}

/** Sends the export zip of a database, as `userId` can read it. */
export async function sendDatabaseExport(app: FastifyInstance, reply: FastifyReply, userId: string, databaseId: string) {
  const out = await exportDatabase(app, userId, databaseId);
  return reply
    .header("content-type", "application/zip")
    .header("content-disposition", attachmentHeader(`${safeName(out.title || "database")} ${today()}.zip`))
    .send(out.stream);
}

export const databaseTransferRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  // A short-lived, single-use address for the same file, for an agent that cannot take a large body through its tools.
  app.post<{ Params: { id: string } }>("/databases/:id/export-urls", async (req) => {
    const user = requireUser(req);
    const { page } = requirePageRole(db, user.id, req.params.id, "viewer");
    if (page.kind !== "database") throw notFound();
    const { expiresInSeconds = DEFAULT_TTL_SECONDS, format, viewId } = parseBody(
      z.object({ expiresInSeconds: z.number().int().min(30).max(MAX_TTL_SECONDS).optional(), format: z.enum(EXPORT_FILES).default("whispmind"), viewId: z.string().min(1).max(64).optional() }),
      req.body ?? {},
    );
    if (viewId && format === "whispmind") throw new HttpError(400, "invalid_input", "The zip holds the whole database: a view comes as csv, csv_semicolon or json.");
    if (viewId && !findView(db, page.id, viewId)) throw notFound();
    const now = new Date();
    db.delete(downloadTickets)
      .where(and(eq(downloadTickets.userId, user.id), lte(downloadTickets.expiresAt, now)))
      .run();
    const open = db
      .select({ n: count() })
      .from(downloadTickets)
      .where(and(eq(downloadTickets.userId, user.id), isNull(downloadTickets.consumedAt)))
      .get()!.n;
    if (open >= MAX_OUTSTANDING) throw new HttpError(429, "too_many_requests", t("error.tooManyRequests"));
    const secret = randomBytes(24).toString("base64url");
    const expiresAt = new Date(now.getTime() + expiresInSeconds * 1000);
    db.insert(downloadTickets)
      .values({ id: randomUUID(), secretHash: hashSecret(secret), userId: user.id, databaseId: page.id, expiresAt, tokenId: currentTokenScope()?.tokenId, format, viewId })
      .run();
    return {
      url: `${app.config.appUrl}/api/downloads/${secret}`,
      method: "GET",
      filename: format === "whispmind" ? `${safeName(page.title || "database")} ${today()}.zip` : `${safeName(page.title)}.${extension(format)}`,
      expiresAt: expiresAt.toISOString(),
    };
  });

  // No session: the secret in the address is the only credential, and it stops working once used or expired.
  app.get<{ Params: { secret: string } }>("/downloads/:secret", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (req, reply) => {
    const ticket = db
      .update(downloadTickets)
      .set({ consumedAt: new Date() })
      .where(and(eq(downloadTickets.secretHash, hashSecret(req.params.secret)), isNull(downloadTickets.consumedAt), gt(downloadTickets.expiresAt, new Date())))
      .returning()
      .get();
    if (!ticket) throw notFound();
    const issuer = db.select().from(users).where(eq(users.id, ticket.userId)).get();
    if (!mayStillEnter(db, issuer)) throw notFound();
    const format = EXPORT_FILES.find((one) => one === ticket.format) ?? "whispmind";
    // Asked for with a token, it gives no more than that reaches: the names of linked rows come from other databases.
    const scope = ticket.tokenId ? tokenScopeById(db, ticket.tokenId) : null;
    if (ticket.tokenId && !scope) throw notFound();
    return withTokenScope(scope, async () => {
      // The issuer's rights now, not when the address was made.
      const { page, role } = requirePageRole(db, ticket.userId, ticket.databaseId, "viewer");
      // A view that is gone by now isn't the whole database.
      if (ticket.viewId && !findView(db, page.id, ticket.viewId)) throw notFound();
      audit(db, null, {
        actor: { id: issuer.id, name: issuer.name, email: issuer.email },
        action: "export.database",
        target: { type: "page", id: ticket.databaseId, label: null },
        details: { via: "download address", ...(format === "whispmind" ? {} : { format }) },
      });
      if (format === "whispmind") return sendDatabaseExport(app, reply, ticket.userId, ticket.databaseId);
      // Nobody is signed in here: "Yes" and "No" in the language of whoever asked for it.
      return withLocale(isLocale(issuer.locale) ? issuer.locale : currentLocale(), () => sendDatabaseRows(db, reply, ticket.userId, page, role, format, ticket.viewId));
    });
  });

  // Import an export as a NEW database. `?dryRun=true` only reports.
  app.post<{ Querystring: { dryRun?: string } }>("/databases/import", async (req) => {
    const user = requireUser(req);
    const input = parseBody(importInput, req.body);
    const dryRun = req.query.dryRun === "true" || req.query.dryRun === "1";
    if (input.parentId) {
      const { page: parent } = requirePageRole(db, user.id, input.parentId, "editor");
      if (parent.workspaceId !== input.workspaceId) throw notFound();
      if (parent.kind === "database") throw new HttpError(400, "database_parent", t("error.databaseInDatabase"));
    } else requireWorkspaceRole(db, user.id, input.workspaceId, CAN_CREATE_ROOT_PAGES);
    const file = db.select().from(attachments).where(eq(attachments.id, input.attachmentId)).get();
    if (!file) throw notFound();
    requirePageRole(db, user.id, file.pageId, "viewer");
    const parsed = await fileStore(app.config.dataDir).withLocalFile(file.id, (local) => readBundle(local));
    if (!parsed) throw notFound();
    const report = importDatabase(
      app,
      user,
      parsed,
      { workspaceId: input.workspaceId, parentId: input.parentId, ...(input.title ? { title: input.title } : {}) },
      dryRun,
    );
    if (report.blocking.length) throw new HttpError(400, "import_blocked", report.blocking.join(" "), { report });
    if (!dryRun)
      audit(db, req, {
        action: "import.database",
        target: { type: "page", id: report.databaseId, label: report.title },
        details: { rows: report.counts.rows, properties: report.counts.properties },
      });
    return { report };
  });
};
