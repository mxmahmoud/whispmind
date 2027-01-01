import { AsyncLocalStorage } from "node:async_hooks";
import { Readable } from "node:stream";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import yazl from "yazl";
import {
  applyView,
  t,
  cellText,
  cutFileName,
  uniqueIdText,
  withoutUnsafe,
  type CellValue,
  type DatabaseData,
  type DatabaseProperty,
  type DatabaseRow,
  type DateValue,
  type FileValue,
  type FormulaResult,
  type RollupValue,
} from "@whispmind/shared";
import { fileStore, holdFileRemovalsWhile } from "./files.js";
import type { ProseMirrorNode } from "./collab.js";
import { canReadAs, loadDatabase } from "./databases.js";
import type { Db } from "./db/index.js";
import { attachments, pages } from "./db/schema.js";
import { frontMatter, toMarkdown } from "./markdown.js";
import { withoutDeadLines } from "./dead-lines.js";
import { canReadSynced, inlineSyncedBlocks } from "./synced-blocks.js";
import { listDescendants, type PageMeta } from "./pages.js";
import { pageReader } from "./permissions.js";

// --- Cell values ------------------------------------------------------------------------------

/** A cell as text, the way a spreadsheet shows it (CSV, front matter). */
export function exportText(prop: DatabaseProperty, value: CellValue, data: DatabaseData): string {
  if (value === null || value === undefined) return prop.type === "checkbox" ? t("common.no") : "";
  switch (prop.type) {
    case "checkbox":
      return value === true ? t("common.yes") : t("common.no");
    case "date": {
      const d = value as DateValue;
      return d.end ? `${d.start} → ${d.end}` : d.start;
    }
    case "formula": {
      const f = value as FormulaResult;
      if (f.kind === "boolean") return f.value ? t("common.yes") : t("common.no");
      if (f.kind === "error") return `#${t("export.error")} ${f.value}`;
      return cellText(prop, value, data);
    }
    default:
      return cellText(prop, value, data);
  }
}

/** A cell as plain JSON: numbers stay numbers, options and people become names, relations become titles. */
export function exportJson(prop: DatabaseProperty, value: CellValue, data: DatabaseData): unknown {
  if (value === null || value === undefined) {
    if (prop.type === "checkbox") return false;
    return ["multi_select", "person", "created_by", "last_edited_by", "relation", "file"].includes(prop.type) ? [] : null;
  }
  const names = (ids: string[], lookup: (id: string) => string | undefined) => ids.map((id) => lookup(id) ?? null).filter((x) => x !== null);
  switch (prop.type) {
    case "select":
    case "status":
      return prop.config.options?.find((o) => o.id === value)?.name ?? null;
    case "multi_select":
      return names(value as string[], (id) => prop.config.options?.find((o) => o.id === id)?.name);
    case "unique_id":
      return prop.config.prefix ? uniqueIdText(prop, value) : value;
    case "person":
    case "created_by":
    case "last_edited_by":
      return names(value as string[], (id) => data.people[id]);
    case "relation":
      return names(value as string[], (id) => data.related[id]?.title);
    case "file":
      return (value as FileValue[]).map((f) => f.name);
    case "date": {
      const d = value as DateValue;
      return { start: d.start, end: d.end ?? null };
    }
    case "rollup": {
      const r = value as RollupValue;
      if (r.kind !== "list") return r.value;
      const target = data.rollupTargets[prop.id];
      return target ? r.values.map((v) => exportJson(target, v, data)) : [];
    }
    case "formula": {
      const f = value as FormulaResult;
      return f.kind === "error" ? { error: f.value } : f.value;
    }
    default:
      return value;
  }
}

const cellOf = (prop: DatabaseProperty, row: DatabaseRow): CellValue => (prop.type === "title" ? row.title : (row.values[prop.id] ?? null));

/** Rows of a database, filtered and sorted like a view when one is given. */
export function exportRows(data: DatabaseData, viewId?: string): DatabaseRow[] {
  const view = viewId ? data.views.find((v) => v.id === viewId) : undefined;
  return view ? applyView({ ...data }, view.config) : data.rows;
}

/** Columns in the order of the view (or of the first view), hidden ones included unless a view is asked for. */
function exportColumns(data: DatabaseData, viewId?: string): DatabaseProperty[] {
  const view = data.views.find((v) => v.id === viewId) ?? data.views[0];
  const order = new Map((view?.config.columns ?? []).map((c, i) => [c.propertyId, { i, hidden: !!c.hidden }]));
  return [...data.properties]
    .filter((p) => p.type !== "button" && (!viewId || !order.get(p.id)?.hidden))
    .sort((a, b) => Number(b.type === "title") - Number(a.type === "title") || (order.get(a.id)?.i ?? 1e9) - (order.get(b.id)?.i ?? 1e9));
}

export function csvField(s: string, separator = ","): string {
  return s.includes(separator) || /["\n\r]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** A text that a spreadsheet would work out as a formula: also behind spaces, and behind the quote that says it isn't one. */
const FORMULA = /^'*(?:[\t\r\n]|\s*[=+\-@])/;
/**
 * A cell for a spreadsheet, where a text that looks like a formula gets a quote before it: it may be anybody's, such as an answer to a
 * form. Not so a number, and one written with signs between, as of a telephone. An import takes the quote away again (withoutQuote).
 */
const notFormula = (s: string): string => (FORMULA.test(s) && !/^[+-][\d.,() /-]*(?:e[+-]?\d+)?$/.test(s) ? `'${s}` : s);
export const withoutQuote = (s: string): string => (s.startsWith("'") && FORMULA.test(s) ? s.slice(1) : s);

/** CSV with a byte order mark, so spreadsheet software reads accents correctly. */
export function databaseCsv(data: DatabaseData, viewId?: string, separator = ","): string {
  const columns = exportColumns(data, viewId);
  // Spreadsheets set to French read "12,5" as a number, not "12.5". A text stays as it was written, a version 1.10 too.
  const text = (p: DatabaseProperty, value: CellValue) => {
    const shown = exportText(p, value, data);
    return separator === ";" && /^-?\d+\.\d+$/.test(shown) && typeof exportJson(p, value, data) === "number" ? shown.replace(".", ",") : shown;
  };
  const lines = [columns.map((p) => csvField(notFormula(p.name), separator)).join(separator)];
  for (const row of exportRows(data, viewId)) lines.push(columns.map((p) => csvField(notFormula(text(p, cellOf(p, row))), separator)).join(separator));
  return `﻿${lines.join("\r\n")}\r\n`;
}

export function databaseJson(data: DatabaseData, viewId?: string) {
  const columns = exportColumns(data, viewId);
  return {
    database: { id: data.id, title: data.title },
    properties: columns.map((p) => ({ id: p.id, name: p.name, type: p.type })),
    rows: exportRows(data, viewId).map((row) => ({
      id: row.id,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      values: Object.fromEntries(columns.map((p) => [p.name, exportJson(p, cellOf(p, row), data)])),
    })),
  };
}

// --- Markdown export of pages -----------------------------------------------------------------

const NAME_MAX = 80;
/**
 * Windows keeps these names for devices, whatever their case and also with an ending: PowerShell unpacks nothing of a zip that
 * has one. The small digits 1, 2 and 3 (the only ones in Latin-1) count there as digits too.
 */
const DEVICE = /^(?:con|prn|aux|nul|(?:com|lpt)[1-9\u00b9\u00b2\u00b3])(?= *(?:\.|$))/i;
/** Windows keeps no folder whose name ends with a dot or a space: subpages would be missing from what is unpacked there. */
function withoutEndDots(name: string): string {
  let end = name.length;
  while (end > 0 && (name[end - 1] === "." || name[end - 1] === " ")) end--;
  return name.slice(0, end);
}

/**
 * A file or folder name that works on Windows, macOS and Linux, and shows as it is: without the marks that reorder text, which
 * titles can hold, and names of files that came with a sync or an import. A name Windows keeps for a device gets a "_" after it:
 * "CON_". The name of a file (`file`) keeps its ending when it is cut, or the file would no longer open as what it is; it can't
 * be a device's, as a part of the file's id goes before it.
 */
export function safeName(title: string, fallback = t("common.untitled"), { file = false } = {}): string {
  const shown = withoutEndDots(withoutUnsafe(title.replace(/[\\/:*?"<>|\s\u0000-\u001f]/g, " ")).replace(/ +/g, " "));
  const name = file ? shown : shown.replace(DEVICE, "$&_");
  if (name.length <= NAME_MAX) return name || fallback;
  const ending = (file && /\.[A-Za-z0-9]{1,10}$/.exec(name)?.[0]) || "";
  // Half an emoji at the end would make the download's header fail.
  const cut = cutFileName(name, NAME_MAX - ending.length);
  // The cut can fall right after a dot or a space.
  return ending ? cut + ending : withoutEndDots(cut) || fallback;
}

/**
 * Zip of pages in Markdown: each page is "Titre.md" with its subpages in a "Titre/" folder,
 * databases are "Titre.csv" (+ .json) with their rows as pages, attached files go in "fichiers/".
 * Only pages the user can read are included. `beside`: other texts, as files of these names (without ".md") next to the pages at the top.
 */
export function exportPagesZip(db: Db, dataDir: string, userId: string, roots: PageMeta[], { beside = [] }: { beside?: { name: string; text: string }[] } = {}): yazl.ZipFile {
  const all = new Map<string, PageMeta>();
  for (const root of roots) {
    all.set(root.id, root);
    for (const p of listDescendants(db, root.id, { keptRows: true })) all.set(p.id, p);
  }
  // A page shared alone can sit under a page the user can't open: its subtree is cut there.
  // The content of synced blocks is written in the pages that show them, not as pages of its own.
  const reader = pageReader(db, userId);
  const readable = new Map([...all].filter(([id, p]) => p.kind !== "block" && reader.role(id)));
  const children = new Map<string | null, PageMeta[]>();
  const rootIds = new Set(roots.map((r) => r.id));
  for (const p of readable.values()) {
    const parent = rootIds.has(p.id) || !p.parentId || !readable.has(p.parentId) ? null : p.parentId;
    if (parent === null && !rootIds.has(p.id)) continue;
    const siblings = children.get(parent);
    if (siblings) siblings.push(p);
    else children.set(parent, [p]);
  }

  // Paths, without clashes between siblings with the same title, or with one a disk takes for the same: in another case, or
  // with its accents written as signs of their own.
  const paths = new Map<string, string>();
  const asOnDisk = (name: string) => name.normalize("NFC").toLowerCase();
  const place = (parentDir: string, list: PageMeta[]) => {
    const used = new Set<string>(parentDir ? [] : beside.map(({ name }) => asOnDisk(name)));
    // The number to go on with for each title: thousands of rows without one would all count from 2 again.
    const next = new Map<string, number>();
    for (const p of list) {
      const base = safeName(p.title);
      const key = asOnDisk(base);
      let name = base;
      let number = next.get(key) ?? 2;
      while (used.has(asOnDisk(name))) name = `${base} (${number++})`;
      next.set(key, number);
      used.add(asOnDisk(name));
      const dir = parentDir ? `${parentDir}/${name}` : name;
      paths.set(p.id, dir);
      place(dir, children.get(p.id) ?? []);
    }
  };
  place("", children.get(null) ?? []);

  // One value for all of them: a statement takes no more than 32,766.
  const files = db
    .select({ id: attachments.id, filename: attachments.filename })
    .from(attachments)
    .where(sql`${attachments.pageId} IN (SELECT value FROM json_each(${JSON.stringify([...paths.keys()])}))`)
    .all();
  const filePaths = new Map(files.map((f) => [f.id, `${t("export.filesFolder")}/${f.id.slice(0, 8)}-${safeName(f.filename, t("export.file"), { file: true })}`]));

  const zip = new yazl.ZipFile();
  // A file that can't be read when its turn comes (a bucket that can't be reached) breaks the export off, not the server.
  const fail = (err: Error) => (zip.outputStream as Readable).destroy(err);
  zip.on("error", fail);
  const fileOf = (p: PageMeta) => `${paths.get(p.id)}.${p.kind === "database" ? "csv" : "md"}`;
  const relative = (from: string, to: string) => path.posix.relative(path.posix.dirname(from), to);

  // Each text is read and written only when its turn comes, and the one before is packed and on its way: with some thousand pages, all of
  // them together would take more memory than a small server has. The request is over by then, but its language and its token still count.
  const inRequest = AsyncLocalStorage.snapshot();
  const add = (name: string, text: () => string) =>
    zip.addReadStreamLazy(name, (cb) => {
      let written: Buffer;
      try {
        written = Buffer.from(inRequest(text));
      } catch (err) {
        return cb(err as Error, Readable.from([]));
      }
      cb(null, Readable.from([written]));
    });
  // A slow download may ask for a page hours later, so whether the person can read it is asked again. When they can't, or it was deleted for
  // good meanwhile, the export breaks off: a file without its text would look like an empty page. A page that only went to the trash is
  // still written, but a database there breaks it off too, as its relations and some of its rows would be missing, and so does a row
  // that left its database before that was read: its cells would be missing (pageText).
  // What was read of the pages above and of the shares counts until something is written to the database, by this connection
  // (total_changes) or another one (data_version): so a page far down asks for all that is above it only once.
  const written = db.$client.prepare("SELECT total_changes() AS here, data_version AS elsewhere FROM pragma_data_version()");
  const stand = () => Object.values(written.get() as Record<string, number>).join(" ");
  let now = { stand: stand(), reader: pageReader(db, userId) };
  const roleNow = (id: string, opts: { includeTrashed?: boolean } = {}) => {
    const at = stand();
    if (at !== now.stand) now = { stand: at, reader: pageReader(db, userId) };
    const role = now.reader.role(id, opts);
    if (!role) throw new Error("A page of the export can't be read any more");
    return role;
  };
  const databases = new Map<string, { data: DatabaseData; rows: Map<string, DatabaseRow> }>();
  /** A database, kept until the next one is read, and as long as what is in it is written. */
  const databaseOf = (id: string) => {
    let read = databases.get(id);
    if (!read) {
      for (const other of databases.keys()) if (!paths.get(id)?.startsWith(`${paths.get(other)}/`)) databases.delete(other);
      const data = loadDatabase(db, readable.get(id)!, roleNow(id), canReadAs(db, userId));
      databases.set(id, (read = { data, rows: new Map(data.rows.map((row) => [row.id, row])) }));
    }
    return read;
  };

  const pageText = (p: PageMeta, file: string): string => {
    roleNow(p.id, { includeTrashed: true });
    const links = {
      file: (id: string) => (filePaths.has(id) ? relative(file, filePaths.get(id)!) : null),
      page: (id: string) => (paths.has(id) ? relative(file, fileOf(readable.get(id)!)) : null),
    };
    const meta: Record<string, unknown> = {
      title: p.title || t("common.untitled"),
      icon: p.icon,
      created: p.createdAt.toISOString(),
      updated: p.updatedAt.toISOString(),
      whispmind_id: p.id,
    };
    if (p.kind === "row" && p.parentId && readable.has(p.parentId)) {
      const { data, rows } = databaseOf(p.parentId);
      const row = rows.get(p.id);
      // A row template never is among the rows.
      if (!row && !p.template) throw new Error("A row of the export is no longer in its database");
      if (row) for (const prop of data.properties) if (prop.type !== "title") meta[prop.name] = exportText(prop, cellOf(prop, row), data);
    }
    const json = db.select({ json: pages.contentJson }).from(pages).where(eq(pages.id, p.id)).get()?.json as ProseMirrorNode | null;
    const body = toMarkdown(json ? withoutDeadLines(db, inlineSyncedBlocks(db, json, canReadSynced(db, userId))) : null, links);
    return `${frontMatter(meta)}\n# ${p.title || t("common.untitled")}\n\n${body}\n`;
  };

  for (const { name, text } of beside) zip.addBuffer(Buffer.from(`# ${name}\n\n${text}\n`), `${name}.md`);
  // In the order of the folders: what is in a database comes right after it.
  for (const [id, place] of paths) {
    const p = readable.get(id)!;
    const file = fileOf(p);
    if (p.kind === "database") {
      add(file, () => databaseCsv(databaseOf(id).data));
      add(`${place}.json`, () => JSON.stringify(databaseJson(databaseOf(id).data), null, 2));
    } else add(file, () => pageText(p, file));
  }
  // Read one after the other while the zip is written, from the data folder or the bucket. A file gone missing is
  // left empty; the sweep of unused files deletes none until the zip is written.
  const store = fileStore(dataDir);
  for (const f of files) {
    zip.addReadStreamLazy(filePaths.get(f.id)!, (cb) => {
      store.open(f.id).then(
        // The zip doesn't watch the files it reads: one that stops half-way breaks the export off too.
        (opened) => cb(null, opened?.stream.on("error", fail) ?? Readable.from([])),
        (err) => cb(err, Readable.from([])),
      );
    });
  }
  holdFileRemovalsWhile(zip.outputStream);
  zip.end();
  return zip;
}
