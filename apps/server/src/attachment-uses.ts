import fs from "node:fs";
import path from "node:path";
import * as Y from "yjs";
import type { FastifyInstance } from "fastify";
import { eq, getTableName } from "drizzle-orm";
import { blockAttachmentId, FILE_BLOCKS, type FileValue } from "@whispmind/shared";
import type { Db } from "./db/index.js";
import { attachments, attachmentUnused, pages, pluginUserData, syncLinks } from "./db/schema.js";
import { yDocToProsemirrorJSON, type Collab, type ProseMirrorNode } from "./collab.js";
import { fileRemovalsHeld, fileStore, isFileBusy, removeStoredFile } from "./files.js";
import { audit } from "./audit.js";
import { getInstanceSettings } from "./settings.js";

/**
 * Which attached files are still used, and where. A file is named by its id: in page content and history
 * ("/api/attachments/<id>"), covers, file cells ({ id, name }), a mini-site's image, templates, comments, an image
 * import's key… Rather than a list of those places, that may miss the next one, every column of the database that may
 * hold text is read (the collaborative state of pages too), but for the tables that name files without showing them:
 * the files themselves, this sweep's notes, the sync journal, the activity log, search indexes and work queues. The
 * pages being edited right now count as they are on screen. A false "still used" only keeps a file; a missed use
 * would lose one.
 */
const NOT_USES = /^(attachments|attachment_unused|sync_changes|sync_state|audit_events|search_stale|page_tasks_stale|content_text_stale|__drizzle_migrations)$|^sqlite_|_fts/;

/**
 * Tables whose mention of a file keeps it from the sweep, but doesn't stop someone from deleting it on purpose:
 * older versions of pages and of converted cells (they show it missing afterwards), highlights of a PDF (deleted with
 * it), the keys of image imports and Notion imports (a repeat says the file was deleted, or downloads it again), and
 * text that only its owner reads: what plugins keep for a person (conversations with the assistant) and AI runs. A
 * conversation that quotes a file's address would otherwise stop everyone from deleting it, without a word on where.
 */
const KEPT_ONLY = new Set([
  "page_snapshots",
  "property_snapshots",
  "pdf_highlights",
  "image_imports",
  "notion_links",
  "plugin_records",
  "ai_runs",
  "ai_run_steps",
  "ai_run_proposals",
]);

/** The columns of the page a file is deleted from (`except`) that are read as they will be once it is out of them. */
const EXCEPT_COLUMNS = new Set(["content_state", "content_json", "content_text", "props", "cells_text"]);

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const IS_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = 24 * 3_600_000;

/** How long a file stays after nothing shows it any more: an undo, a restored page or a late sync can bring it back. */
export const UNUSED_GRACE = 7 * DAY;
/** When the sweep runs: a minute after the server starts, then every 6 hours. */
export const SWEEP_FIRST_DELAY = 60_000;
export const SWEEP_INTERVAL = 6 * 3_600_000;
/** How long one sweep may take, the server answering others all along; past it, the sweep gives up until the next one. */
const SWEEP_BUDGET_MS = 15 * 60_000;
/** How long the sweep reads before it lets the server answer other requests. */
const SLICE_MS = 20;
const BATCH = 200;

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;
const literal = (text: string) => `'${text.replace(/'/g, "''")}'`;

interface Table {
  name: string;
  /** The columns that may hold text: TEXT, JSON, BLOB or without a type. */
  columns: { name: string; blob: boolean }[];
  /** The SQL that names the page a row belongs to (the page itself, a database for its columns…), if any. */
  page: string | null;
  rowid: boolean;
  keptOnly: boolean;
}

/** The tables that may name a file, read again each time: a plugin may have added one since the server started. */
function tables(db: Db): Table[] {
  const client = db.$client;
  const found = client.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table'").all() as { name: string; sql: string | null }[];
  const out: Table[] = [];
  for (const { name, sql } of found) {
    if (NOT_USES.test(name) || /^\s*CREATE\s+VIRTUAL/i.test(sql ?? "")) continue;
    const cols = client.prepare("SELECT name, type FROM pragma_table_info(?)").all(name) as { name: string; type: string }[];
    const columns = cols.filter((c) => /^$|TEXT|CHAR|CLOB|JSON|BLOB/i.test(c.type.trim())).map((c) => ({ name: c.name, blob: /BLOB/i.test(c.type) }));
    if (!columns.length) continue;
    const has = (c: string) => cols.some((x) => x.name === c);
    const pageColumn = ["page_id", "database_id", "template_id"].find(has);
    const page =
      name === "pages"
        ? `"id"`
        : pageColumn
          ? quote(pageColumn)
          : name === "comments" && has("thread_id")
            ? `(SELECT "page_id" FROM "comment_threads" WHERE "comment_threads"."id" = "comments"."thread_id")`
            : null;
    out.push({ name, columns, page, rowid: !/WITHOUT\s+ROWID/i.test(sql ?? ""), keptOnly: KEPT_ONLY.has(name) });
  }
  return out;
}

/** A page being edited, as text: its content, and everything else its collaborative document holds. */
function liveText(doc: Y.Doc): string {
  return JSON.stringify(yDocToProsemirrorJSON(doc)) + Buffer.from(Y.encodeStateAsUpdate(doc)).toString("latin1");
}

/** Where a file is still shown: pages (by id), and the count of uses that belong to no page (a shared template…). */
export interface AttachmentUses {
  pageIds: Set<string>;
  elsewhere: number;
}

/**
 * Where a file is still used, but for what deleting it from `except` takes away with it: its file blocks and file
 * cells there. With `history` false (a deletion asked for), the tables of KEPT_ONLY don't count: older versions of
 * pages then show it missing. Reads the whole database at once: for one file, deleted on purpose.
 */
export function attachmentUses(db: Db, collab: Collab | null, id: string, opts: { except?: string | null; history?: boolean } = {}): AttachmentUses {
  const uses: AttachmentUses = { pageIds: new Set(), elsewhere: 0 };
  const except = opts.except ?? null;
  const pattern = `%${id.replace(/[\\%_]/g, "\\$&")}%`;
  for (const table of tables(db)) {
    if (table.keptOnly && opts.history === false) continue;
    for (const column of table.columns) {
      // `except`'s content and cells are looked at below, as they will be once the file is out of them.
      const skipExcept = except !== null && table.name === "pages" && EXCEPT_COLUMNS.has(column.name);
      // A collaborative state is binary: looked for byte by byte.
      const match = column.blob ? `instr(${quote(column.name)}, ?) > 0` : `${quote(column.name)} LIKE ? ESCAPE '\\'`;
      const sql = `SELECT ${table.page ?? "NULL"} FROM ${quote(table.name)} WHERE ${match}` + (skipExcept ? ` AND "id" != ?` : "");
      const rows = db.$client
        .prepare(sql)
        .raw()
        .all(column.blob ? Buffer.from(id) : pattern, ...(skipExcept ? [except] : [])) as [unknown][];
      for (const [page] of rows) {
        if (typeof page === "string") uses.pageIds.add(page);
        else uses.elsewhere++;
      }
    }
  }
  const lower = id.toLowerCase();
  for (const [pageId, doc] of collab?.documents ?? []) {
    if (pageId !== except && liveText(doc).toLowerCase().includes(lower)) uses.pageIds.add(pageId);
  }
  if (except) {
    const live = collab?.documents.get(except);
    const row = db.select({ json: pages.contentJson, props: pages.props }).from(pages).where(eq(pages.id, except)).get();
    const json = live ? yDocToProsemirrorJSON(live) : ((row?.json as ProseMirrorNode | null) ?? null);
    const props = row?.props ?? null;
    // Left once its blocks and cells are gone: a link to it in a sentence, for instance.
    const left = (value: unknown) => JSON.stringify(value).toLowerCase().includes(lower);
    if ((json && left(withoutFileBlocks(json, id))) || (props && left(withoutFileCells(props, id).props))) uses.pageIds.add(except);
  }
  return uses;
}

/** A page's content without the blocks that show the file. */
export function withoutFileBlocks(node: ProseMirrorNode, id: string): ProseMirrorNode {
  if (!node.content) return node;
  return { ...node, content: node.content.filter((c) => blockAttachmentId(c) !== id).map((c) => withoutFileBlocks(c, id)) };
}

/**
 * A row's cells without the file: the file cells that list it ({ id, name }, or its id alone) lose it. A cell left
 * empty goes, as the cell's × leaves it (validateValues): the app saving the cell next changes nothing more.
 */
export function withoutFileCells(props: Record<string, unknown>, id: string): { props: Record<string, unknown>; removed: number } {
  let removed = 0;
  const out: Record<string, unknown> = {};
  const isIt = (v: unknown) => v === id || (isFileValue(v) && v.id === id);
  for (const [key, value] of Object.entries(props)) {
    if (Array.isArray(value) && value.some(isIt)) {
      const kept = value.filter((v) => !isIt(v));
      removed += value.length - kept.length;
      if (kept.length) out[key] = kept;
      continue;
    }
    out[key] = value;
  }
  return { props: out, removed };
}

const isFileValue = (v: unknown): v is FileValue =>
  !!v && typeof v === "object" && typeof (v as FileValue).id === "string" && typeof (v as FileValue).name === "string";

/**
 * Takes the blocks that show the file out of a page's collaborative document. A block alone in its column, callout or
 * toggle makes way for an empty line, as those can't be left empty.
 */
export function removeFileBlocks(parent: Y.XmlFragment | Y.XmlElement, id: string): number {
  let removed = 0;
  const children = parent.toArray();
  for (let i = children.length - 1; i >= 0; i--) {
    const child = children[i];
    if (!(child instanceof Y.XmlElement)) continue;
    const attr = Object.hasOwn(FILE_BLOCKS, child.nodeName) ? FILE_BLOCKS[child.nodeName]! : null;
    if (attr && blockAttachmentId({ type: child.nodeName, attrs: { [attr]: child.getAttribute(attr) } }) === id) {
      if (parent instanceof Y.XmlElement && parent.length === 1) parent.insert(i + 1, [new Y.XmlElement("paragraph")]);
      parent.delete(i, 1);
      removed++;
      continue;
    }
    removed += removeFileBlocks(child, id);
  }
  return removed;
}

// --- The sweep ----------------------------------------------------------------------------------

/**
 * What a sweep did: the files it found unused, those it deleted, and why it deleted none, if so. "changed": another
 * program wrote to the database, or a table came or changed, while it read; what they wrote can't be told apart.
 */
export interface SweepReport {
  unused: number;
  deleted: number;
  held: "off" | "plugins" | "reading" | "budget" | "changed" | null;
}

class OverBudget extends Error {}

type Found = (text: string) => void;
type Pause = () => Promise<void>;

/** Looks for the ids of `wanted` in texts; `used` gets those found. */
function finder(wanted: Set<string>, used: Set<string>): Found {
  return (text: string) => {
    for (const m of text.matchAll(UUID)) {
      const id = m[0].toLowerCase();
      if (wanted.has(id)) used.add(id);
    }
  };
}

const asText = (value: unknown): string | null =>
  typeof value === "string" ? value : value instanceof Uint8Array ? Buffer.from(value).toString("latin1") : null;

/** Looks for ids in each value of rows, from the `from`th on. */
function scanRows(rows: unknown[][], from: number, found: Found) {
  for (const row of rows)
    for (let i = from; i < row.length; i++) {
      const text = asText(row[i]);
      if (text) found(text);
    }
}

/** Reads a table in batches, by row id, letting the server answer others between them. */
async function readTable(db: Db, table: Table, found: Found, pause: Pause) {
  const cols = table.columns.map((c) => quote(c.name)).join(", ");
  if (table.rowid) {
    const stmt = db.$client.prepare(`SELECT rowid, ${cols} FROM ${quote(table.name)} WHERE rowid > ? ORDER BY rowid LIMIT ${BATCH}`).raw();
    for (let last: number = Number.MIN_SAFE_INTEGER; ;) {
      const rows = stmt.all(last) as unknown[][];
      if (!rows.length) return;
      scanRows(rows, 1, found);
      last = Number(rows[rows.length - 1]![0]);
      await pause();
    }
  }
  const stmt = db.$client.prepare(`SELECT ${cols} FROM ${quote(table.name)} LIMIT ${BATCH} OFFSET ?`).raw();
  for (let offset = 0; ; offset += BATCH) {
    const rows = stmt.all(offset) as unknown[][];
    if (!rows.length) return;
    scanRows(rows, 0, found);
    await pause();
  }
}

/**
 * Reads every file of a folder (the plugins' own files), as bytes, or only those changed since `since` (a time in ms):
 * a file that can't be read throws.
 */
async function readFolder(dir: string, found: Found, pause: Pause, since = 0) {
  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return;
    throw err;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) await readFolder(full, found, pause, since);
    else if (e.isFile()) {
      if (since) {
        const changed = await fs.promises.stat(full).then(
          (s) => s.mtimeMs >= since,
          (err: NodeJS.ErrnoException) => {
            // Removed meanwhile: it names nothing any more.
            if (err.code === "ENOENT") return false;
            throw err;
          },
        );
        if (!changed) continue;
      }
      // An id cut in two by the end of a chunk is found with the next one.
      let carry = "";
      for await (const chunk of fs.createReadStream(full, { highWaterMark: 1 << 20 })) {
        const text = carry + (chunk as Buffer).toString("latin1");
        found(text);
        carry = text.slice(-35);
        await pause();
      }
    }
  }
}

/** How far a page being edited went: its state vector, which any addition to it changes. */
const reached = (doc: Y.Doc) => Buffer.from(Y.encodeStateVector(doc)).toString("base64");

/** Reads the pages being edited, those that went further since `seen` noted them (all at first), one at a time. */
async function readLive(collab: Collab | null, seen: WeakMap<Y.Doc, string>, found: Found, pause: Pause) {
  for (const doc of [...(collab?.documents.values() ?? [])]) {
    const at = reached(doc);
    if (seen.get(doc) === at) continue;
    seen.set(doc, at);
    found(liveText(doc));
    await pause();
  }
}

const liveChanged = (collab: Collab | null, seen: WeakMap<Y.Doc, string>) => [...(collab?.documents.values() ?? [])].some((doc) => seen.get(doc) !== reached(doc));

/** The rows written while a pass reads, by table: their row ids, or null for a table without row ids (read whole). */
type Written = Map<string, Set<number> | null>;

const WATCH_FUNCTION = "whispmind_sweep_written";
// The rows written meanwhile, by connection (one pass at a time on each), and the connections that know the function.
const watching = new WeakMap<object, { written: Written }>();
const watchable = new WeakSet<object>();

/**
 * Notes the rows added or changed in the tables of `list` from now on, until `stop()`: what a pass read may have
 * changed since. Temporary triggers of the server's connection note them (as events.ts does), whatever request,
 * automation or plugin writes. Another program writing to the database file goes unnoticed: `data_version` tells that
 * one did.
 */
function watchWrites(db: Db, list: Table[]) {
  const client = db.$client;
  const state = { written: new Map() as Written };
  if (!watchable.has(client)) {
    client.function(WATCH_FUNCTION, { deterministic: false, varargs: false }, (table: unknown, rowid: unknown) => {
      const written = watching.get(client)?.written;
      if (!written || typeof table !== "string") return null;
      if (rowid === null) written.set(table, null);
      else if (written.get(table) !== null) {
        const rows = written.get(table) ?? new Set<number>();
        rows.add(Number(rowid));
        written.set(table, rows);
      }
      return null;
    });
    watchable.add(client);
  }
  watching.set(client, state);
  const triggers: string[] = [];
  const stop = () => {
    watching.delete(client);
    for (const name of triggers) {
      try {
        client.exec(`DROP TRIGGER IF EXISTS temp.${name}`);
      } catch {
        // The connection is closed (the server stopping): its temporary triggers went with it.
      }
    }
  };
  try {
    for (const table of list)
      for (const event of ["INSERT", "UPDATE"]) {
        const name = quote(`whispmind_sweep_${event.toLowerCase()}_${table.name}`);
        triggers.push(name);
        client.exec(`DROP TRIGGER IF EXISTS temp.${name}`);
        client.exec(
          `CREATE TEMP TRIGGER ${name} AFTER ${event} ON main.${quote(table.name)} ` +
            `BEGIN SELECT ${WATCH_FUNCTION}(${literal(table.name)}, ${table.rowid ? "NEW.rowid" : "NULL"}); END`,
        );
      }
  } catch (err) {
    stop();
    throw err;
  }
  return {
    /** The rows written since the last call (since the watch began, at first). */
    take(): Written {
      const out = state.written;
      state.written = new Map();
      return out;
    },
    stop,
  };
}

/** Reads again, in batches, the rows `written` names: by row id, or a whole table (one without row ids). */
async function readWritten(db: Db, list: Table[], written: Written, found: Found, pause: Pause) {
  for (const table of list) {
    if (!written.has(table.name)) continue;
    const rowids = written.get(table.name);
    if (!table.rowid || !rowids) {
      await readTable(db, table, found, pause);
      continue;
    }
    const cols = table.columns.map((c) => quote(c.name)).join(", ");
    const stmt = db.$client.prepare(`SELECT ${cols} FROM ${quote(table.name)} WHERE rowid IN (SELECT value FROM json_each(?))`).raw();
    const ids = [...rowids];
    for (let i = 0; i < ids.length; i += BATCH) {
      scanRows(stmt.all(JSON.stringify(ids.slice(i, i + BATCH))) as unknown[][], 0, found);
      await pause();
    }
  }
}

/** Changes with each write another connection (another program) makes to the database, and only then. */
const dataVersion = (db: Db) => db.$client.pragma("data_version", { simple: true }) as number;

/** The tables and their columns, to tell whether one came or changed while a pass read. */
const shape = (list: Table[]) => JSON.stringify(list.map((t) => [t.name, t.rowid, t.columns]));

/** Plugins' data for users is kept encrypted: read again whole, decrypted, once some of it is written. */
const PLUGIN_USER_DATA = getTableName(pluginUserData);
/** How much older than the pass a plugin's file may look and still be read again (file systems keep coarse times). */
const MTIME_SLACK_MS = 2000;

// The pass running, per server.
const sweeping = new WeakMap<FastifyInstance, Promise<SweepReport>>();

interface SweepOptions {
  /** The time the pass counts from (tests: days later). */
  now?: Date;
  /** How long it may read, in milliseconds (default SWEEP_BUDGET_MS). */
  budgetMs?: number;
  /** Tests: what happens once the database has been read in batches, before anything is noted or deleted. */
  afterReading?: () => void | Promise<void>;
}

/**
 * Deletes the files nothing has shown for UNUSED_GRACE (a block deleted, a cell emptied, an image dropped before it
 * was placed): their row, then their file. Each pass notes the files it finds unused (attachment_unused), and forgets
 * those used again. Older versions of pages, the trash, templates, imports' keys, highlights, plugins' data and the
 * pages being edited all count as uses. One pass at a time; an administrator can turn it off (deleteUnusedFiles).
 *
 * The database is read in batches, the server answering other requests between them, and so is, before anything is
 * deleted, what was written meanwhile (temporary triggers note it, watchWrites), until nothing new is left. Then, at
 * once and without reading anything more, the files still unused since UNUSED_GRACE are deleted: nothing can name them
 * in between. Deletes nothing while a backup or an export reads the files, while a plugin that didn't come with
 * Whispmind keeps data (it may name files where the server can't read), when another program wrote to the database
 * meanwhile, nor files of spaces kept in sync with a server (desktop app): that server sees every page that may show
 * them.
 */
export function sweepUnusedAttachments(app: FastifyInstance, opts: SweepOptions = {}): Promise<SweepReport> {
  const running = sweeping.get(app);
  if (running) return running;
  const pass = sweep(app, opts).finally(() => sweeping.delete(app));
  sweeping.set(app, pass);
  return pass;
}

async function sweep(app: FastifyInstance, opts: SweepOptions): Promise<SweepReport> {
  const { db, collab } = app;
  const now = opts.now ?? new Date();
  if (!getInstanceSettings(db).deleteUnusedFiles) {
    // Turned on again later, files get their 7 days from then.
    db.delete(attachmentUnused).run();
    return { unused: 0, deleted: 0, held: "off" };
  }
  const started = Date.now();
  const budget = opts.budgetMs ?? SWEEP_BUDGET_MS;
  let slice = Date.now();
  const pause = async () => {
    if (Date.now() - slice < SLICE_MS) return;
    await new Promise((resolve) => setImmediate(resolve));
    if (Date.now() - started > budget) throw new OverBudget();
    slice = Date.now();
  };

  // The files that may go: those of spaces not kept in sync with a server, under an id as this server makes them.
  const syncedSpaces = () =>
    new Set(
      db
        .select({ ws: syncLinks.workspaceId })
        .from(syncLinks)
        .all()
        .map((r) => r.ws),
    );
  const synced = syncedSpaces();
  const ids = new Map<string, string>();
  for (const r of db.select({ id: attachments.id, ws: pages.workspaceId }).from(attachments).innerJoin(pages, eq(pages.id, attachments.pageId)).all())
    if (!synced.has(r.ws) && IS_UUID.test(r.id)) ids.set(r.id.toLowerCase(), r.id);
  const candidates = new Set(ids.keys());

  const list = tables(db);
  const version = dataVersion(db);
  // From before the first read on: what is written meanwhile is read again before anything is deleted.
  const watch = watchWrites(db, list);
  const gone: { id: string; pageId: string; filename: string; since: Date }[] = [];

  const decide = async (): Promise<SweepReport> => {
    const used = new Set<string>();
    const found = finder(candidates, used);
    const live = new WeakMap<Y.Doc, string>();
    const plugins = app.plugins.storedForSweep();
    let unreadable = false;
    const pluginFiles = (look: Found, since = 0) =>
      readFolder(plugins.folder, look, pause, since).catch((err: unknown) => {
        if (err instanceof OverBudget) throw err;
        app.log.warn({ err }, "Couldn't read the plugins' files: no attached file is deleted");
        unreadable = true;
      });
    try {
      for (const table of list) await readTable(db, table, found, pause);
      for (const text of plugins.texts) found(text);
      await pluginFiles(found);
      await readLive(collab, live, found, pause);
    } catch (err) {
      if (!(err instanceof OverBudget)) throw err;
      app.log.warn("Looking for unused attached files took too long: none is deleted this time");
      return { unused: 0, deleted: 0, held: "budget" };
    }
    await opts.afterReading?.();

    const unused = new Set([...candidates].filter((id) => !used.has(id)));
    // Turned off meanwhile: nothing noted any more.
    if (!getInstanceSettings(db).deleteUnusedFiles) {
      db.delete(attachmentUnused).run();
      return { unused: 0, deleted: 0, held: "off" };
    }
    // Noted since now, unless noted before; forgotten when used again, or no longer one that may go.
    const noted = db.transaction((tx) => {
      const note = db.$client.prepare(
        `INSERT INTO "attachment_unused" ("attachment_id", "since") SELECT "id", ? FROM "attachments" WHERE "id" = ? ON CONFLICT DO NOTHING`,
      );
      for (const id of unused) note.run(now.getTime(), ids.get(id)!);
      const rows = new Map(
        tx
          .select()
          .from(attachmentUnused)
          .all()
          .map((r) => [r.attachmentId.toLowerCase(), r]),
      );
      for (const [id, r] of [...rows]) {
        if (unused.has(id)) continue;
        tx.delete(attachmentUnused).where(eq(attachmentUnused.attachmentId, r.attachmentId)).run();
        rows.delete(id);
      }
      return rows;
    });
    const unusedFor = (held: SweepReport["held"]): SweepReport => {
      if (held) app.log.info(`${unused.size} attached file(s) unused; none deleted (${held})`);
      return { unused: unused.size, deleted: 0, held };
    };
    if (plugins.foreign.length || unreadable) return unusedFor("plugins");
    if (fileRemovalsHeld()) return unusedFor("reading");
    const cutoff = now.getTime() - UNUSED_GRACE;
    const expired = new Set([...noted].filter(([, r]) => r.since.getTime() <= cutoff).map(([id]) => id));
    if (!expired.size) return unusedFor(null);

    // Looked for again where something was written while the database was read: rows, plugins' files, pages being
    // edited; in batches too, then where something was written meanwhile, until nothing new is left.
    const named = new Set<string>();
    const foundAgain = finder(expired, named);
    try {
      await pluginFiles(foundAgain, started - MTIME_SLACK_MS);
      if (unreadable) return unusedFor("plugins");
      for (;;) {
        const written = watch.take();
        if (!written.size && !liveChanged(collab, live)) break;
        await readWritten(db, list, written, foundAgain, pause);
        if (written.has(PLUGIN_USER_DATA)) for (const text of app.plugins.storedForSweep().texts) foundAgain(text);
        await readLive(collab, live, foundAgain, pause);
      }
    } catch (err) {
      if (!(err instanceof OverBudget)) throw err;
      app.log.warn("Looking for unused attached files took too long: none is deleted this time");
      return { unused: unused.size, deleted: 0, held: "budget" };
    }

    // From here to the deletions, nothing else runs, and nothing was written since the last look: what is still
    // unused can't be named meanwhile. Unless another program wrote to the database, or a table came or changed.
    if (dataVersion(db) !== version || shape(tables(db)) !== shape(list)) return unusedFor("changed");
    if (!getInstanceSettings(db).deleteUnusedFiles) return unusedFor("off");
    if (app.plugins.storedForSweep().foreign.length) return unusedFor("plugins");
    if (fileRemovalsHeld()) return unusedFor("reading");
    const stillSynced = syncedSpaces();
    db.transaction((tx) => {
      for (const id of expired) {
        if (named.has(id)) continue;
        const a = tx
          .select({ id: attachments.id, pageId: attachments.pageId, filename: attachments.filename, ws: pages.workspaceId })
          .from(attachments)
          .innerJoin(pages, eq(pages.id, attachments.pageId))
          .where(eq(attachments.id, ids.get(id)!))
          .get();
        if (!a || stillSynced.has(a.ws) || isFileBusy(a.id)) continue;
        tx.delete(attachments).where(eq(attachments.id, a.id)).run();
        gone.push({ id: a.id, pageId: a.pageId, filename: a.filename, since: noted.get(id)!.since });
      }
    });
    return { unused: unused.size, deleted: gone.length, held: null };
  };

  let report: SweepReport;
  try {
    report = await decide();
  } finally {
    watch.stop();
  }
  const store = fileStore(app.config.dataDir);
  for (const a of gone) {
    const page = db.select({ title: pages.title }).from(pages).where(eq(pages.id, a.pageId)).get();
    audit(db, null, {
      action: "file.deleted",
      target: { type: "page", id: a.pageId, label: page?.title ?? null },
      details: { file: a.filename, unusedSince: a.since.toISOString(), automatic: true },
    });
    // While a backup or an export reads the files (one started since), the file is removed once it is done.
    await removeStoredFile(store, a.id, () => !db.select({ id: attachments.id }).from(attachments).where(eq(attachments.id, a.id)).get()).catch(
      (err: unknown) => app.log.warn({ err }, "Couldn't remove a deleted file"),
    );
  }
  return report;
}

/** Since when nothing shows a file, as the last sweep saw; null for a file in use (or not looked at yet). */
export const unusedSince = (db: Db, id: string) =>
  db.select({ since: attachmentUnused.since }).from(attachmentUnused).where(eq(attachmentUnused.attachmentId, id)).get()?.since ?? null;
