import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import {
  atLeast,
  BUILTIN_TEMPLATES,
  DAY_REMINDER_HOUR,
  daysBetween,
  hasOptions,
  isSingleOption,
  parseNaturalDate,
  REMINDER_TEXT_MAX,
  shiftDate,
  valueSchema,
  type AiLeftOut,
  type Locale,
  type PropertyType,
} from "@whispmind/shared";
import { amountOf, readNumber } from "./ai-amounts.js";
import { above, isSample } from "./ai-databases.js";
import type { AiFence } from "./ai-fence.js";
import type { AiSanitizer } from "./ai-sanitize.js";
import type { AiProposalDraft, AiStepContext } from "./ai-types.js";
import { listProperties } from "./databases.js";
import type { Db } from "./db/index.js";
import { pages, workspaces } from "./db/schema.js";
import { builtinTemplate } from "./gallery-builtins.js";
import { leftElsewhere } from "./pages.js";
import { CAN_CREATE_ROOT_PAGES, getChain, getPageRole, getWorkspaceRole, memberWorkspaceIds } from "./permissions.js";

/**
 * Changes a model may suggest (the `propose` and `check` steps of ai-recipes.ts). The server lists what the person may
 * change ("targets"), each under a short name of the run: P1, D2… The model answers with these names, never with an
 * id, so whatever a page or a web page told it, a suggestion can only be about a target of the list, with a tool of the
 * catalogue. The server turns it into the arguments of the tool, cleans its texts and leaves out what doesn't fit the
 * columns. Nothing is changed here: a suggestion waits for its owner, whose rights are checked again when it is applied.
 *
 * A reminder names no target: it is for the person who asks, and stands beside a note in their own inbox.
 */

/** The tools a suggestion may use (ai-proposals.ts makes the change); the list is closed. */
export const CHANGE_TOOLS = ["create_page", "append_to_page", "add_database_row", "update_database_row", "use_template", "trash_row"] as const;
export type ChangeTool = (typeof CHANGE_TOOLS)[number];
export const isChangeTool = (value: unknown): value is ChangeTool => (CHANGE_TOOLS as readonly unknown[]).includes(value);

/** Those of the chat, where a person has just asked for the change: a run or a routine reminds nobody. */
export const CHAT_TOOLS = [...CHANGE_TOOLS, "add_reminder"] as const;
export type ChatTool = (typeof CHAT_TOOLS)[number];
export const isChatTool = (value: unknown): value is ChatTool => (CHAT_TOOLS as readonly unknown[]).includes(value);

/** Suggestions kept of a run, and rows one suggestion may add. */
export const MAX_CHANGES = 10;
export const MAX_CHANGE_ROWS = 20;

/** Pages with rows, and databases, that are listed when the caller doesn't say how many. */
export const MOST = { pages: 12, databases: 6 };
const MAX_SPACES = 8;
const MAX_COLUMNS = 40;
const MAX_TITLE = 300;
const MAX_NAME = 100;
const MAX_TEXT_CELL = 5_000;
const MAX_MARKDOWN = 20_000;
/** Databases looked at to find those the person can change, the last changed first. */
const DATABASES_SEEN = 200;

/** Column types a model can fill in: not those that need the id of a person, a row or a file, nor those of a plugin. */
const FILLED: readonly PropertyType[] = [
  "title",
  "text",
  "number",
  "currency",
  "percent",
  "date",
  "select",
  "multi_select",
  "status",
  "checkbox",
  "url",
  "email",
  "phone",
];
export const canFill = (type: PropertyType) => FILLED.includes(type);

/** A column as a model is told of it. */
export interface FillColumn {
  id: string;
  name: string;
  type: PropertyType;
  options?: { id: string; name: string }[];
  /** The currency of an amount, for a routine's rows: it is then read as people write it, with its sign (ai-amounts.ts). */
  currency?: string;
  /** What the column is for, as its database's editors wrote it. */
  about?: string;
}

/** Something the person may change, or a place where something new can go. */
export type ChangeTarget =
  | { ref: string; kind: "space"; id: string; title: string }
  | { ref: string; kind: "page"; id: string; title: string; spaceId: string; current: boolean }
  | { ref: string; kind: "row"; id: string; title: string; spaceId: string; current: boolean; databaseId: string; cells: string }
  | { ref: string; kind: "database"; id: string; title: string; columns: FillColumn[] }
  | { ref: string; kind: "template"; id: string; title: string; about: string };

const isEditor = (db: Db, userId: string, pageId: string) => atLeast(getPageRole(db, userId, pageId), "editor");
const mayCreateIn = (db: Db, userId: string, spaceId: string) => {
  const role = getWorkspaceRole(db, userId, spaceId);
  return !!role && CAN_CREATE_ROOT_PAGES.includes(role);
};

/** Compares names and words: case, accents and spaces around them don't count. */
export const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/**
 * What the suggested changes of a run may be about, with the person's rights now: the pages it found (`pageIds`, the
 * one being read first) that they may edit and that aren't locked; the databases of the rows among them, for their
 * columns, and those new rows may go to (the one being read, those the request names, those found, then the ones changed
 * last); the spaces they may add pages to; the ready-made templates. Only the request and what the server found decide.
 * What is a template or stands in one is left out: its rows and pages are samples (but for the template being read).
 */
export function changeTargets(
  db: Db,
  opts: {
    userId: string;
    guest: boolean;
    locale: Locale;
    request: string;
    /** The page being read. */
    current: string | null;
    pageIds: readonly string[];
    tools: readonly ChatTool[];
    /** Whether the ready-made templates may be offered. */
    templates: boolean;
    /** The databases listed after those that are read, named or found, where not all may be: absent, the ones changed last. */
    others?: readonly string[];
    /** How many pages with rows, and databases, are listed at most. */
    most?: { pages: number; databases: number };
    /** Which pages, rows, databases and spaces may be listed. Absent: all of them. */
    may?: { page(id: string): boolean; database(id: string): boolean; space(id: string): boolean };
    /**
     * What a row holds now, as its reader may see it. Absent, or null for a row: the words kept of it for the search, which
     * leave out dates, checkboxes and relations.
     */
    cells?: (rowId: string) => string | null;
  },
): ChangeTarget[] {
  const { userId, tools, most = MOST, may } = opts;
  const out: ChangeTarget[] = [];
  const wants = (...names: ChatTool[]) => names.some((name) => tools.includes(name));
  const ref = (letter: string, kind: ChangeTarget["kind"]) => `${letter}${out.filter((t) => t.kind === kind).length + 1}`;
  /** The databases found, those of the rows found included, and among them the one being read. */
  const found: string[] = [];
  let reading: string | null = null;
  /** The databases of the rows listed: without their columns, no change to these rows can be written. */
  const needed = new Set<string>();
  const around = above(db, opts.current ?? undefined);
  const inTemplate = (id: string) => isSample(db, getChain(db, id), around);

  const ids = [...new Set(opts.pageIds)].slice(0, 100);
  const rows = ids.length
    ? db
        .select({
          id: pages.id,
          kind: pages.kind,
          title: pages.title,
          parentId: pages.parentId,
          spaceId: pages.workspaceId,
          template: pages.template,
          locked: pages.locked,
          cells: pages.cellsText,
        })
        .from(pages)
        .where(and(inArray(pages.id, ids), isNull(pages.deletedAt)))
        .all()
    : [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  let listed = 0;
  for (const id of ids) {
    const page = byId.get(id);
    if (!page || page.template || page.kind === "block" || !isEditor(db, userId, id) || inTemplate(id)) continue;
    if (may && page.kind !== "database" && !may.page(id)) continue;
    // A row that an earlier version left in a database of another space is in none.
    const database = page.kind === "database" ? id : page.kind === "row" && !leftElsewhere(db, id) ? page.parentId : null;
    if (database) found.push(database);
    if (id === opts.current) reading = database;
    if (page.kind === "database" || listed >= most.pages) continue;
    if (page.kind === "row") {
      if (!database || page.locked || !wants("append_to_page", "update_database_row", "create_page", "trash_row")) continue;
      out.push({
        ref: ref("R", "row"),
        kind: "row",
        id,
        title: page.title,
        spaceId: page.spaceId,
        current: id === opts.current,
        databaseId: database,
        cells: (opts.cells?.(id) ?? page.cells ?? "").slice(0, EXTENTS[0].cells),
      });
      if (wants("update_database_row")) needed.add(database);
      listed++;
    } else if (!page.locked && wants("append_to_page", "create_page", "trash_row")) {
      out.push({ ref: ref("P", "page"), kind: "page", id, title: page.title, spaceId: page.spaceId, current: id === opts.current });
      listed++;
    }
  }

  if (wants("add_database_row", "update_database_row")) {
    const places: string[] = [];
    if (wants("add_database_row")) {
      const asked = fold(opts.request);
      const known = db
        .select({ id: pages.id, title: pages.title })
        .from(pages)
        .where(and(eq(pages.kind, "database"), eq(pages.template, false), isNull(pages.deletedAt)))
        .orderBy(desc(pages.updatedAt))
        .all();
      // The longest name first: a request about "Garden tasks" may hold the names "Tasks" and "Den" too.
      const named = known
        .map((d) => ({ id: d.id, name: fold(d.title) }))
        .filter((d) => d.name.length >= 3 && asked.includes(d.name))
        .sort((a, b) => b.name.length - a.name.length);
      places.push(...(reading ? [reading] : []), ...named.map((d) => d.id), ...found, ...(opts.others ?? known.slice(0, DATABASES_SEEN).map((d) => d.id)));
    }
    const chosen = new Set<string>();
    for (const id of [...places, ...needed]) {
      if (chosen.has(id) || (chosen.size >= most.databases && !needed.has(id)) || !isEditor(db, userId, id) || inTemplate(id)) continue;
      if (may && !may.database(id)) continue;
      chosen.add(id);
    }
    for (const id of chosen) {
      const page = db.select({ title: pages.title, template: pages.template }).from(pages).where(eq(pages.id, id)).get();
      if (!page || page.template) continue;
      const columns = listProperties(db, id)
        .filter((p) => canFill(p.type))
        .slice(0, MAX_COLUMNS)
        .map((p) => ({
          id: p.id,
          name: p.name,
          type: p.type,
          ...(hasOptions(p.type) ? { options: (p.config.options ?? []).map((o) => ({ id: o.id, name: o.name })) } : {}),
          ...(p.config.description ? { about: p.config.description } : {}),
        }));
      if (columns.length) out.push({ ref: ref("D", "database"), kind: "database", id, title: page.title, columns });
    }
  }

  // Guests have no space of their own to add a page or a template to.
  if (!opts.guest && wants("create_page", "use_template")) {
    const spaces = memberWorkspaceIds(db, userId).filter((id) => mayCreateIn(db, userId, id) && (!may || may.space(id)));
    const names = spaces.length
      ? db.select({ id: workspaces.id, name: workspaces.name, kind: workspaces.kind }).from(workspaces).where(inArray(workspaces.id, spaces)).all()
      : [];
    names.sort((a, b) => Number(b.kind === "personal") - Number(a.kind === "personal") || a.name.localeCompare(b.name));
    for (const s of names.slice(0, MAX_SPACES)) out.push({ ref: ref("S", "space"), kind: "space", id: s.id, title: s.name });
    if (names.length && opts.templates && wants("use_template")) {
      for (const key of BUILTIN_TEMPLATES) {
        const file = builtinTemplate(key, opts.locale);
        out.push({ ref: ref("T", "template"), kind: "template", id: `builtin:${key}`, title: file.name, about: file.description });
      }
    }
  }
  return out;
}

/** How much a model is told of what it may change, in characters and options. */
interface Extent {
  cells: number;
  options: number;
  about: number;
  /** What a column is for. */
  columns: number;
}
/** All of it, then less and less: the cells of rows are shortened first. */
const EXTENTS: readonly [Extent, ...Extent[]] = [
  { cells: 500, options: 40, about: 300, columns: 200 },
  { cells: 150, options: 40, about: 300, columns: 200 },
  { cells: 150, options: 12, about: 100, columns: 60 },
  { cells: 80, options: 4, about: 50, columns: 0 },
];

/** The columns as a model reads them: "Status (status: To do, Doing, Done): where the work stands". */
export function describeColumns(columns: readonly FillColumn[], { options: most, columns: longest }: Pick<Extent, "options" | "columns"> = EXTENTS[0]): string {
  return columns
    .map((c) => {
      const options = c.options?.slice(0, most).map((o) => o.name);
      if (options && c.options!.length > most) options.push("…");
      const about = oneLine(c.about ?? "", longest);
      return `- ${c.name} (${c.type}${c.currency ? `, ${c.currency}` : ""}${options ? `: ${options.length ? options.join(", ") : "no option"}` : ""})${about ? `: ${about}` : ""}`;
    })
    .join("\n");
}

/** One target as a model reads it; a row names its database when that is `listed` too. */
function describeTarget(t: ChangeTarget, listed: readonly ChangeTarget[], fence: AiFence, tag: string, extent: Extent): string {
  const text =
    t.kind === "database"
      ? `Columns:\n${describeColumns(t.columns, extent)}`
      : t.kind === "row"
        ? `A row of ${listed.find((d) => d.kind === "database" && d.id === t.databaseId)?.ref ?? "a database"}. ${t.cells.slice(0, extent.cells)}`
        : t.kind === "template"
          ? t.about.slice(0, extent.about)
          : "";
  const open = "current" in t && t.current ? "the page they are reading" : null;
  return fence.block(tag, text, { ref: t.ref, kind: t.kind, title: oneLine(t.title, MAX_TITLE) || "Untitled", open });
}

/**
 * The targets in the order they are given room: spaces and templates, which are short and without which no page can be
 * made, the page being read, then databases, pages and rows in turn. A row brings its database: its columns are needed.
 */
function byNeed(targets: readonly ChangeTarget[]): ChangeTarget[] {
  const kinds = (["database", "page", "row"] as const).map((kind) => targets.filter((t) => t.kind === kind));
  const inTurn: ChangeTarget[] = [];
  for (let i = 0; kinds.some((list) => i < list.length); i++) {
    for (const list of kinds) {
      const t = list[i];
      if (!t) continue;
      inTurn.push(t);
      if (t.kind === "row") inTurn.push(...targets.filter((d) => d.kind === "database" && d.id === t.databaseId));
    }
  }
  return [
    ...new Set([...targets.filter((t) => t.kind === "space" || t.kind === "template"), ...targets.filter((t) => "current" in t && t.current), ...inTurn]),
  ];
}

/**
 * The list of targets as a model reads it, each between the tag of the request (their titles are other people's text),
 * and the targets it holds. When it is longer than `room` characters, less is said of each; when even that is too long,
 * the targets that don't fit are left out, not all those after them.
 */
export function describeTargets(targets: readonly ChangeTarget[], fence: AiFence, tag: string, room: number): { text: string; listed: ChangeTarget[] } {
  let listed: ChangeTarget[] = [];
  let text = "";
  for (const extent of EXTENTS) {
    const fit = new Set<ChangeTarget>();
    let used = 0;
    for (const t of byNeed(targets)) {
      const length = describeTarget(t, [], fence, tag, extent).length + 1;
      if (used + length > room) continue;
      used += length;
      fit.add(t);
    }
    listed = targets.filter((t) => fit.has(t));
    text = listed.map((t) => describeTarget(t, listed, fence, tag, extent)).join("\n");
    if (listed.length === targets.length) break;
  }
  return { text, listed };
}

const DATE = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?$/;

/**
 * A day written with its year as people do: "15.01.2027" (the day first), "15 January 2027", "January 15, 2027", the month by its
 * name in the app's languages. What follows it has to be a time. Nothing else is taken, as it would be a guess: a day without
 * its year, one named by its weekday, or "03/04/2027", whose month may come first.
 */
const WRITTEN_DAY =
  /^(?:\d{1,2}\.\d{1,2}\.|\d{1,2}(?:\.|er|st|nd|rd|th|º)?(?: of| de)? [\p{L}\p{M}]{3,}(?: de)?,? |[\p{L}\p{M}]{3,} \d{1,2}(?:st|nd|rd|th)?,? )(\d{4})(?=$|[ ,])/iu;

/** The day that such a text names, read as the dates that people type are; null when it isn't one of the calendar, in that year. */
function writtenDay(text: string): string | null {
  const year = text.length <= 60 ? WRITTEN_DAY.exec(text)?.[1] : undefined;
  const read = year ? parseNaturalDate(text) : null;
  return read?.date.startsWith(`${year}-`) ? read.date : null;
}

/**
 * A date a model wrote ("2026-11-15", "2026-11-15T09:00"), or null when it isn't one of the calendar. The form it is asked for
 * comes first; a day in the form of a person's own writing is read too (WRITTEN_DAY).
 */
export function dayOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const m = DATE.exec(value.trim());
  if (!m) return writtenDay(value.trim());
  const day = new Date(`${m[1]}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== m[1]) return null;
  if (m[2] && (Number(m[2].slice(0, 2)) > 23 || Number(m[2].slice(3)) > 59)) return null;
  return m[2] ? `${m[1]}T${m[2]}` : m[1]!;
}

/** A number alone as people write it, with a comma or with its thousands set apart: "2,5", "1 200", "1.200,50". No unit, no word. */
const WRITTEN_NUMBER = /^-?(?:[1-9]\d{0,2}(?:[ \u00a0\u202f'’.,]\d{3})+|\d+)(?:[.,]\d{1,2})?$/;
/** One group of three digits behind a comma, "3,141": a thousand in English, three decimals in the other languages. It isn't read. */
const ONE_GROUP = /^-?\d{1,3},\d{3}$/;
const writtenNumber = (text: string) => (WRITTEN_NUMBER.test(text) && !ONE_GROUP.test(text) ? (readNumber(text) ?? NaN) : NaN);

/** A number a model wrote, also as a text ("12.5", or as people write it: "12,5"); null when it isn't one. */
export function numberOf(value: unknown): number | null {
  const n =
    typeof value === "number" ? value : typeof value !== "string" ? NaN : /^\s*-?\d+(\.\d+)?\s*$/.test(value) ? Number(value) : writtenNumber(value.trim());
  return Number.isFinite(n) ? n : null;
}

/** Yes and no as a model may write them, in the app's languages. */
const YES = ["true", "yes", "ja", "oui", "sí", "sì", "si"];
const NO = ["false", "no", "nein", "non"];

/** Yes or no, also as a text; null when it is neither. */
export function yesNo(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  const text = typeof value === "string" ? value.trim().toLowerCase() : "";
  return YES.includes(text) ? true : NO.includes(text) ? false : null;
}

const oneLine = (text: string, max: number) => text.replace(/\s+/g, " ").trim().slice(0, max).trim();

/** The options a model wrote for a multi_select, as a list or as a text ("Red, Blue"). */
const choicesOf = (value: unknown): unknown[] =>
  Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean)
      : [];

/** The word, dash or slash between the two days of a text such as "2027-01-05 to 2027-01-07", in the app's languages. */
const SPAN = /^(.+?)\s*(?:\s(?:to|until|bis|au|à|al|a|hasta)\s|\s-\s|[–—/])\s*(.+)$/iu;

/** The first and the last day of a date as a model gave it: as { start, end }, as a list of two, or in one text. Several days are none. */
function spanOf(value: unknown): { start?: unknown; end?: unknown } {
  if (Array.isArray(value)) return value.length <= 2 ? { start: value[0], end: value[1] } : {};
  if (typeof value !== "string") return typeof value === "object" && value ? (value as { start?: unknown; end?: unknown }) : { start: value };
  // One day first: a time may hold such a word ("a las 20:00"). Two days are no longer than this.
  const m = value.length <= 120 && dayOf(value) === null ? SPAN.exec(value.trim()) : null;
  return m && dayOf(m[1]) && dayOf(m[2]) ? { start: m[1], end: m[2] } : { start: value };
}

/** What turning values into cells needs of the run. */
export interface CellContext {
  sanitizer: AiSanitizer;
  /** The address of a source by its number, for a url given as "[2]". */
  address?: (n: number) => string | undefined;
  /** The time zone of the person who asks, for the time of a reminder. Without it, none can be written. */
  zone?: string;
}

/**
 * A value a model gave for a column, as the routes of rows take it: options by id, a date as { start, end }. Null when
 * it doesn't fit: another type, an option the column doesn't have, an address the run didn't gather.
 */
export function cellOf(column: FillColumn, value: unknown, ctx: CellContext): unknown {
  if (value === null || value === undefined) return null;
  const { type } = column;
  const text = typeof value === "string" ? value : typeof value === "number" || typeof value === "boolean" ? String(value) : null;
  const option = (v: unknown) => (typeof v === "string" ? (column.options?.find((o) => o.id === v || fold(o.name) === fold(v))?.id ?? null) : null);
  let cell: unknown = null;
  if (type === "currency" && column.currency) cell = amountOf(value, column.currency);
  else if (type === "number" || type === "currency" || type === "percent") cell = numberOf(value);
  else if (type === "checkbox") cell = yesNo(value);
  else if (type === "date") {
    const range = spanOf(value);
    const start = dayOf(range.start);
    const end = dayOf(range.end);
    cell = start ? { start, end: end && end >= start ? end : null } : null;
  } else if (isSingleOption(type)) cell = option(value);
  else if (type === "multi_select") {
    const ids = choicesOf(value).map(option).filter((id) => id !== null);
    cell = ids.length ? [...new Set(ids)] : null;
  } else if (type === "url") {
    const n = text ? /^\s*\[?(\d{1,3})\]?\s*$/.exec(text) : null;
    cell = ctx.sanitizer.url(n ? ctx.address?.(Number(n[1])) : text);
  } else if (canFill(type) && text !== null) {
    const clean = ctx.sanitizer.text(text).trim();
    cell = type === "text" ? clean.slice(0, MAX_TEXT_CELL) : oneLine(clean, type === "title" ? MAX_TITLE : type === "email" ? 254 : 50);
  }
  if (cell === null || cell === "") return null;
  const parsed = valueSchema(type).safeParse(cell);
  return parsed.success ? parsed.data : null;
}

/** Whether a model gave nothing for a cell. */
const isBlank = (value: unknown) => value === null || value === undefined || (typeof value === "string" && !value.trim()) || (Array.isArray(value) && !value.length);

/**
 * The cells a model gave by column name, by column id. Unknown columns and values that don't fit are left out; a null
 * empties a cell when `empty` is set (a row that exists), and is left out of a new row. `lost` is told the name of each
 * column whose value, or a part of it, was left out.
 */
export function cellsOf(columns: readonly FillColumn[], values: unknown, ctx: CellContext, empty = false, lost?: (name: string) => void): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!values || typeof values !== "object" || Array.isArray(values)) return out;
  for (const [name, value] of Object.entries(values)) {
    const column = columns.find((c) => c.id === name) ?? columns.find((c) => fold(c.name) === fold(name));
    if (column && column.id in out) continue;
    const cell = column ? cellOf(column, value, ctx) : null;
    if (column && (cell !== null || (empty && value === null && column.type !== "title"))) out[column.id] = cell;
    // Nothing given for a new row is nothing lost; in a row that exists, it was meant to empty the cell.
    else if (empty || !isBlank(value)) lost?.(column?.name ?? name);
    // Of several options, those the column doesn't have.
    if (column && Array.isArray(cell) && cell.length < new Set(choicesOf(value).map((v) => fold(String(v)))).size) lost?.(column.name);
  }
  return out;
}

/** A new start alone, as a model writes it to move a row: a text, or a start without a word on its end. With a time, or a day alone. */
function startAlone(value: unknown): string | null {
  const start = value && typeof value === "object" && !Array.isArray(value) ? ("end" in value ? null : (value as { start?: unknown }).start) : value;
  return dayOf(start);
}

const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/;
/** A stored date with a time as a moment; one without its zone as if it were on the clock of Greenwich, which keeps the hours between two of them. */
const momentOf = (stored: string): { at: number; zone: boolean } | null => {
  const m = MOMENT.exec(stored);
  const at = m ? new Date(m[1] ? stored : `${stored}Z`).getTime() : NaN;
  return m && !Number.isNaN(at) ? { at, zone: !!m[1] } : null;
};

/** The end that comes as long after a new start ("2027-01-08T15:00") as a stored end comes after its start; null where that can't be told. */
function endAfter(start: string, before: { start: string; end?: string | null }): string | null {
  const [from, to, next] = [before.start, before.end ?? "", start].map(momentOf);
  // Both with a time, and both on the same clock.
  if (!from || !to || !next || from.zone !== to.zone || to.at <= from.at) return null;
  return new Date(next.at + Math.round((to.at - from.at) / 60_000) * 60_000).toISOString().slice(0, 16);
}

/**
 * A row that is moved keeps its length, and one moved to another day its time: where a model wrote the new day alone, the time that
 * the row's date has is carried over, and its end is moved by as many days. Where it wrote a new start with a time alone, the end
 * comes as long after it as before, if both the start and the end had a time; any other end stays what it is, a day or a day with its
 * time, moved by as many days, if it then lies after the new start. A word on the end (null too) says otherwise and is taken as written.
 * `values`: the cells made of what was written, by column id; those of such dates are replaced.
 */
function keepTimes(db: Db, rowId: string, columns: readonly FillColumn[], written: unknown, values: Record<string, unknown>): void {
  if (!written || typeof written !== "object" || Array.isArray(written)) return;
  let held: Record<string, unknown> | undefined;
  for (const [name, value] of Object.entries(written)) {
    const column = columns.find((c) => c.id === name) ?? columns.find((c) => fold(c.name) === fold(name));
    const day = column?.type === "date" ? startAlone(value) : null;
    const cell = column && (values[column.id] as { start?: unknown; end?: unknown } | null | undefined);
    // Only where this very value became the cell: of a column written twice, the first one counts.
    if (!column || !day || cell?.start !== day || cell.end) continue;
    held ??= db.select({ props: pages.props }).from(pages).where(eq(pages.id, rowId)).get()?.props ?? {};
    const stored = valueSchema("date").safeParse(held[column.id]);
    const before = stored.success ? (stored.data as { start: string; end?: string | null } | null) : null;
    if (!before) continue;
    if (day.length > 10) {
      // Whole days keep their length too, and so does an end with a time whose start had none: no length in hours can be worked
      // out for them, so the end stays what it is, as many days on.
      const last = before.end ? dayOf(shiftDate(before.end, daysBetween(before.start.slice(0, 10), day.slice(0, 10)))) : null;
      const [at, from] = [last ? momentOf(last) : null, momentOf(day)];
      const after = !!last && (last.length === 10 ? last > day.slice(0, 10) : !!at && !!from && at.zone === from.zone && at.at > from.at);
      values[column.id] = { start: day, end: endAfter(day, before) ?? (after ? last : null) };
      continue;
    }
    const days = daysBetween(before.start.slice(0, 10), day);
    values[column.id] = { start: day + before.start.slice(10), end: before.end ? shiftDate(before.end, days) : null };
  }
}

/** A change as the model wrote it, its shape already read. */
export interface WrittenChange {
  tool: string;
  arguments: Record<string, unknown>;
  summary: string;
}

/** The keys of a new row that aren't columns, when a model wrote its cells beside them. */
const ROW_KEYS = ["database", "rows", "markdown", "again"];

/**
 * A change a model wrote, as the tool's arguments, or null when it can't be one: a tool out of the catalogue or that
 * the plan didn't ask for (`tools`), a target that isn't in the list or that the person may no longer change, nothing
 * left once cleaned. The arguments of `add_database_row` hold a list, one call of the tool for each of its `rows`. What
 * was left out of rows and cells is kept with them (`leftOut`, an AiLeftOut), for the person to know, and so are the places of the
 * rows that are to be added although there is one like them (`again`).
 */
export function changeOf(
  db: Db,
  opts: { userId: string; targets: readonly ChangeTarget[]; tools: readonly ChatTool[] },
  change: WrittenChange,
  ctx: CellContext,
): AiProposalDraft | null {
  const { tool } = change;
  const args = change.arguments;
  if (!isChatTool(tool) || !opts.tools.includes(tool)) return null;
  const target = <K extends ChangeTarget["kind"]>(value: unknown, ...kinds: K[]): Extract<ChangeTarget, { kind: K }> | null => {
    const name = typeof value === "string" ? value.trim().toUpperCase() : "";
    const t = opts.targets.find((one) => one.ref === name);
    if (!t || !(kinds as string[]).includes(t.kind)) return null;
    // Their rights may have changed since the list was made.
    if (t.kind === "space" ? !mayCreateIn(db, opts.userId, t.id) : t.kind !== "template" && !isEditor(db, opts.userId, t.id)) return null;
    return t as Extract<ChangeTarget, { kind: K }>;
  };
  const markdown = (value: unknown) => (typeof value === "string" ? ctx.sanitizer.text(value.slice(0, MAX_MARKDOWN)).trim() : "");
  const title = (value: unknown) => (typeof value === "string" ? oneLine(ctx.sanitizer.text(value), MAX_TITLE) : "");
  const draft = (targetId: string | null, made: Record<string, unknown>): AiProposalDraft => ({ tool, targetId, arguments: made, summary: title(change.summary) });
  /** The columns whose values were left out, by name (one the model made up, by its name for it). */
  const lost = new Set<string>();
  const leftOut = (rows: number): { leftOut?: AiLeftOut } => {
    const columns = [...lost].map((name) => oneLine(ctx.sanitizer.text(name), MAX_NAME)).filter(Boolean).slice(0, MAX_COLUMNS);
    return rows || columns.length ? { leftOut: { rows, columns } } : {};
  };

  switch (tool) {
    case "create_page": {
      const place = target(args.in, "space", "page", "row");
      const name = title(args.title);
      if (!place || !name) return null;
      const icon = typeof args.icon === "string" ? args.icon.trim() : "";
      const body = markdown(args.markdown);
      return draft(place.id, {
        spaceId: place.kind === "space" ? place.id : place.spaceId,
        ...(place.kind === "space" ? {} : { parentId: place.id }),
        title: name,
        ...(icon && icon.length <= 16 && /^\p{Extended_Pictographic}/u.test(icon) && !/[\s\w<>]/.test(icon) ? { icon } : {}),
        ...(body ? { markdown: body } : {}),
      });
    }
    case "append_to_page": {
      const page = target(args.page, "page", "row");
      const body = markdown(args.markdown);
      if (!page || !body) return null;
      return draft(page.id, { pageId: page.id, markdown: body });
    }
    case "add_database_row": {
      const database = target(args.database, "database");
      if (!database) return null;
      const given = Array.isArray(args.rows) ? args.rows : [args];
      const rows = given
        .slice(0, MAX_CHANGE_ROWS)
        .map((row: unknown) => {
          // {"values": {…}, "markdown": "…"}, or the cells alone.
          const one = row && typeof row === "object" && !Array.isArray(row) ? (row as Record<string, unknown>) : {};
          const values = cellsOf(database.columns, one.values ?? one, ctx, false, (name) => (one.values || !ROW_KEYS.includes(name)) && lost.add(name));
          const body = markdown(one.markdown);
          // Beside the values, or beside the cells that stand alone where no column has that name.
          const again = yesNo(one.again) === true && (!!one.values || !database.columns.some((c) => fold(c.name) === "again"));
          return { row: { values, ...(body ? { markdown: body } : {}) }, again };
        })
        .filter(({ row }) => Object.keys(row.values).length > 0);
      const again = rows.flatMap((one, i) => (one.again ? [i] : []));
      return rows.length
        ? draft(database.id, { databaseId: database.id, rows: rows.map(({ row }) => row), ...leftOut(given.length - rows.length), ...(again.length ? { again } : {}) })
        : null;
    }
    case "update_database_row": {
      const row = target(args.row, "row");
      const database = row && opts.targets.find((t) => t.kind === "database" && t.id === row.databaseId);
      if (!row || database?.kind !== "database") return null;
      const values = cellsOf(database.columns, args.values, ctx, true, (name) => lost.add(name));
      keepTimes(db, row.id, database.columns, args.values, values);
      return Object.keys(values).length ? draft(row.id, { databaseId: row.databaseId, rowId: row.id, values, ...leftOut(0) }) : null;
    }
    case "use_template": {
      const template = target(args.template, "template");
      const space = target(args.in, "space");
      return template && space ? draft(space.id, { templateId: template.id, spaceId: space.id }) : null;
    }
    case "trash_row": {
      const gone = target(args.row ?? args.page, "row", "page");
      return gone ? draft(gone.id, { pageId: gone.id }) : null;
    }
    case "add_reminder": {
      const text = typeof args.text === "string" ? oneLine(ctx.sanitizer.text(args.text), REMINDER_TEXT_MAX) : "";
      // A day, or a day with its time on their own clock, and nothing else: a time read wrongly is one that they miss.
      const date = dayOf(args.at);
      return text && date && date === args.at && ctx.zone ? draft(null, { text, date, zone: ctx.zone }) : null;
    }
  }
}

/** The text that tells a model how to write its changes, for the tools it may use. */
export function describeTools(tools: readonly ChatTool[]): string {
  const forms: Record<ChatTool, string> = {
    create_page:
      '- create_page: a new page in a space (S…) or under a page (P… or R…). {"in":"S1","title":"…","icon":"an emoji, or leave it out","markdown":"the content"}',
    append_to_page: '- append_to_page: text added at the end of a page or a row. {"page":"P1","markdown":"…"}',
    add_database_row: `- add_database_row: 1 to ${MAX_CHANGE_ROWS} new rows in one database. {"database":"D1","rows":[{"values":{"Column name":"value"},"markdown":"content of the row's page, or leave it out"}]}`,
    update_database_row:
      '- update_database_row: cells of a row that exists, only the columns to change. {"row":"R1","values":{"Column name":"value"}}. ' +
      "null empties a cell: write it only when the request asks to remove what is in it.",
    use_template: '- use_template: a new page from a ready-made template. {"template":"T1","in":"S1"}',
    trash_row:
      '- trash_row: one row or page to the trash, from where it can be put back. {"row":"R1"} or {"page":"P1"}. Only when the request asks to ' +
      "delete or remove it: a task that is done is changed, not deleted.",
    add_reminder:
      '- add_reminder: reminds the person, and nobody else, on their devices at that time. {"text":"what of, in a few words","at":"2027-01-08T08:00"}. ' +
      `"at" is their local time; a day alone means ${String(DAY_REMINDER_HOUR).padStart(2, "0")}:00. Only when they ask to be reminded: an appointment or a task is a row.`,
  };
  return tools.map((tool) => forms[tool]).join("\n");
}

/** How values of columns are written, for a model. */
export const VALUES_HELP =
  'Values: text; a number without its unit; a date as "YYYY-MM-DD" or "YYYY-MM-DDTHH:MM"; true or false for a checkbox; one of the ' +
  "listed options for a select or a status, a list of them for a multi_select; for a url, the number of the source it comes from. " +
  "Leave a column out when you don't know its value: don't write null for it.";

/** The settings the templates offered depend on. */
export const templatesOn = (settings: AiStepContext["settings"]) => settings.templateGallery && settings.builtinTemplates;
