import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { isTick, OPTION_COLORS, parseWrittenPeriod, t, writtenDates, yesOrNo, type CellValue, type DatabaseProperty, type PropertyConfig, type PropertyType, type SelectOption } from "@whispmind/shared";
import { parseNumber } from "./databases.js";
import type { DbLike } from "./db/index.js";
import { pages, users } from "./db/schema.js";
import { withoutQuote } from "./export.js";
import { HttpError } from "./http.js";
import { rowOf } from "./pages.js";

export const IMPORT_MAX_ROWS = 5000;
/** The largest CSV file taken: as much as a request may hold. */
export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;
/** Columns that one import makes, at most: a line can name hundreds of thousands. */
const IMPORT_MAX_COLUMNS = 5000;

/**
 * New choices that one import may give a column: one for each row. A file with lists of them can bring a million, which would fill the
 * memory of a small server, and the column would be slow ever after.
 */
export const IMPORT_MAX_OPTIONS = IMPORT_MAX_ROWS;

/** What a column of checkboxes is known by. A column of 1 or "x" may as well be one of numbers, or of texts. */
const isYesOrNo = (text: string) => yesOrNo(text) !== null || text === "✓" || text === "✔";

/** How many of the values that a column couldn't take are named. */
const DROPPED_NAMED = 5;

/** A number without the signs between its thousands, where nothing else can be meant: "1.234,56" and "1,234.56" are 1234.56. */
const withoutGroups = (text: string): string =>
  text.replace(/^(\D*)(\d{1,3}(?:\.\d{3})+,\d+|\d{1,3}(?:,\d{3})+\.\d+)(?=\D*$)/, (_, before: string, number: string) => before + number.replaceAll(number.includes(",") && number.indexOf(",") < number.indexOf(".") ? "," : ".", ""));

/** Stands for a row that is only counted. */
const COUNTED: string[] = [];

/**
 * Parses CSV (RFC 4180), guessing the separator (",", ";" from French spreadsheets, or tab). The rows after the header and
 * IMPORT_MAX_ROWS others are only counted, as empty ones: a file may have millions of them, too many for the memory.
 * `cut`: the text is the beginning of a longer one, whose last row may not be whole: it is left out unless its line ends.
 */
export function parseCsv(text: string, cut = false): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.slice(0, src.search(/\r?\n|$/));
  const count = (c: string) => firstLine.split(c).length;
  const sep = [",", ";", "\t"].reduce((best, c) => (count(c) > count(best) ? c : best), ",");
  const rows: string[][] = [];
  let row: string[] = [];
  const endRow = () => {
    if (row.some((f) => f.trim() !== "")) rows.push(rows.length > IMPORT_MAX_ROWS ? COUNTED : row);
    row = [];
  };
  // Each field is taken in one piece: put together sign by sign, a text takes thirty times its size in memory.
  const fieldEnd = new RegExp(`[${sep}\\r\\n]`, "g");
  let i = 0;
  while (i < src.length) {
    let field = "";
    if (src[i] === '"') {
      let close = src.indexOf('"', i + 1);
      while (close >= 0 && src[close + 1] === '"') close = src.indexOf('"', close + 2);
      if (close < 0) close = src.length;
      field = src.slice(i + 1, close).replaceAll('""', '"');
      i = close + 1;
    }
    fieldEnd.lastIndex = i;
    const end = fieldEnd.exec(src)?.index ?? src.length;
    row.push(field + src.slice(i, end));
    i = end + 1;
    // A separator at the very end: an empty field follows it.
    if (src[end] === sep) {
      if (i === src.length) row.push("");
      else continue;
    }
    if (src[end] === "\r" && src[i] === "\n") i++;
    if (cut && src[end] !== "\r" && src[end] !== "\n") break;
    endRow();
  }
  return rows;
}

/** How many lines of a file are looked through for its headers. */
const HEADERS_WITHIN = 50;

/**
 * A CSV file from the line with its headers on, and how many lines stand above it: a bank often begins with some about the account. That
 * line is the one with most of `headers`, those that whoever imports it has named; without any of them, it is the first.
 */
export function fromHeaders(text: string, headers: readonly string[]): { text: string; above: number } {
  const wanted = new Set(headers.map((header) => header.trim().toLowerCase()));
  let best = { at: 0, above: 0, found: 0 };
  let at = 0;
  for (let line = 0; wanted.size && line < HEADERS_WITHIN && at < text.length; line++) {
    const end = text.slice(at).search(/\r\n?|\n|$/) + at;
    const found = text.slice(at, end).split(/[,;\t]/).filter((field) => wanted.has(field.trim().replace(/^"|"$/g, "").trim().toLowerCase())).length;
    if (found > best.found) best = { at, above: line, found };
    at = end + (text.startsWith("\r\n", end) ? 2 : 1);
  }
  return { text: text.slice(best.at), above: best.above };
}

const IMPORTABLE = new Set([
  "title",
  "text",
  "number",
  "currency",
  "percent",
  "date",
  "select",
  "status",
  "multi_select",
  "checkbox",
  "url",
  "email",
  "phone",
  "person",
  "relation",
]);

export interface ImportPlan {
  /** Columns to create, by header index, typed after their values (number, amount, date, checkbox or text). */
  newColumns: { index: number; name: string; type: PropertyType; config: PropertyConfig }[];
  ignored: string[];
  /** The headers that were taken for a column there is, each with the name of that. */
  matched: { header: string; column: string }[];
  /** The options of the select columns that got new ones, by property id, and the names of the new ones. */
  options: Map<string, SelectOption[]>;
  newOptions: Map<string, string[]>;
  /** What a column couldn't take, by its name: how many values, and some of them. The cells stay empty, or go without it. */
  dropped: Map<string, { count: number; examples: string[] }>;
  rows: { title: string; values: Record<string, CellValue> }[];
}

/**
 * Turns CSV rows into row values for a database. Columns are matched by name; when no column has the
 * title column's name, the first one is the title. Unknown options are created; people and related
 * rows are found by name (unknown ones are left out).
 */
export function planImport(
  db: DbLike,
  properties: DatabaseProperty[],
  csv: string[][],
  /**
   * canLink: whether the user may fill a relation column (sees the other database, may edit it for two-way links). createOptions: false
   * leaves out the choices a column doesn't have. columns: the name of the column that a header, in small letters, stands for. people: the accounts that are looked among for a name, all of them if left out.
   */
  opts: { createColumns: boolean; createOptions?: boolean; canLink: (prop: DatabaseProperty) => boolean; columns?: ReadonlyMap<string, string>; people?: ReadonlySet<string> | null },
): ImportPlan {
  const [first = [], ...lines] = csv;
  const header = first.map(withoutQuote);
  const byName = new Map(properties.map((p) => [p.name.trim().toLowerCase(), p]));
  const title = properties.find((p) => p.type === "title")!;
  /** The column that a header names, in small letters. */
  const meant = (h: string) => (opts.columns?.get(h.trim().toLowerCase()) ?? h).trim().toLowerCase();
  const titleIndex = header.findIndex((h) => meant(h) === title.name.trim().toLowerCase());
  const plan: ImportPlan = { newColumns: [], ignored: [], matched: [], options: new Map(), newOptions: new Map(), dropped: new Map(), rows: [] };
  const drop = (prop: DatabaseProperty, value: string): null => {
    const known = plan.dropped.get(prop.name) ?? { count: 0, examples: [] };
    plan.dropped.set(prop.name, known);
    known.count++;
    if (known.examples.length < DROPPED_NAMED && !known.examples.includes(value.slice(0, 100))) known.examples.push(value.slice(0, 100));
    return null;
  };

  const targets: (DatabaseProperty | "new" | null)[] = header.map((h, i) => {
    const name = h.trim();
    if (i === (titleIndex >= 0 ? titleIndex : 0)) {
      plan.matched.push({ header: name, column: title.name });
      return title;
    }
    const prop = byName.get(meant(h));
    if (prop && prop.type !== "title") {
      if (IMPORTABLE.has(prop.type)) {
        plan.matched.push({ header: name, column: prop.name });
        return prop;
      }
      plan.ignored.push(prop.name);
      return null;
    }
    if (!name || !opts.createColumns || plan.newColumns.length >= IMPORT_MAX_COLUMNS || byName.has(name.toLowerCase())) {
      if (name) plan.ignored.push(name);
      return null;
    }
    plan.newColumns.push({ index: i, name: name.slice(0, 100), type: "text", config: {} });
    byName.set(name.toLowerCase(), title); // a second column with the same name is ignored
    return "new";
  });

  // People and related rows, found by name.
  let people: Map<string, string> | null = null;
  const personId = (name: string) => {
    people ??= new Map(
      db
        .select({ id: users.id, name: users.name, email: users.email })
        .from(users)
        .all()
        .filter(({ id }) => opts.people?.has(id) ?? true)
        .flatMap((u) => [
          [u.name.toLowerCase(), u.id],
          [u.email.toLowerCase(), u.id],
        ]),
    );
    return people.get(name.toLowerCase());
  };
  const relatedRows = new Map<string, Map<string, string>>();
  const relatedId = (prop: DatabaseProperty, name: string) => {
    const dbId = prop.config.databaseId;
    if (!dbId || !opts.canLink(prop)) return undefined;
    let map = relatedRows.get(dbId);
    if (!map) {
      const rows = db
        .select({ id: pages.id, title: pages.title })
        .from(pages)
        .where(and(rowOf(dbId), eq(pages.kind, "row"), eq(pages.template, false), isNull(pages.deletedAt)))
        .all();
      relatedRows.set(dbId, (map = new Map(rows.reverse().map((r) => [r.title.trim().toLowerCase(), r.id]))));
    }
    return map.get(name.toLowerCase());
  };
  // The choices of a column, by name: a file can bring a hundred thousand, too many to be looked through for each value.
  const choices = new Map<string, { list: SelectOption[]; idOf: Map<string, string>; ids: Set<string> }>();
  const option = (prop: DatabaseProperty, name: string): string | null => {
    let known = choices.get(prop.id);
    if (!known) {
      const list = [...(prop.config.options ?? [])];
      // Of two with the same name, the first one is taken.
      known = { list, idOf: new Map(list.map((o) => [o.name.toLowerCase(), o.id] as const).reverse()), ids: new Set(list.map((o) => o.id)) };
      choices.set(prop.id, known);
    }
    const { list, idOf, ids } = known;
    const kept = name.slice(0, 100);
    const key = kept.toLowerCase();
    let id = idOf.get(key);
    if (id === undefined) {
      if (opts.createOptions === false) return drop(prop, name);
      plan.options.set(prop.id, list);
      const added = plan.newOptions.get(prop.name) ?? [];
      plan.newOptions.set(prop.name, added);
      if (added.length >= IMPORT_MAX_OPTIONS) throw new HttpError(400, "too_many_options", t("error.tooManyOptions", { name: prop.name, max: IMPORT_MAX_OPTIONS }));
      added.push(kept);
      // Of so many short ids, two would be the same now and then.
      do id = randomUUID().slice(0, 8);
      while (ids.has(id));
      ids.add(id);
      idOf.set(key, id);
      list.push({ id, name: kept, color: OPTION_COLORS[list.length % OPTION_COLORS.length]! });
    }
    return id;
  };
  const split = (s: string) => [
    ...new Set(
      s
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ];

  // The columns that are taken: a header can name a million others, which no row should go over.
  const taken: { index: number; target: DatabaseProperty | "new" }[] = [];
  for (const [index, target] of targets.entries()) if (target) taken.push({ index, target });
  const textAt = (line: string[], index: number) => withoutQuote((line[index] ?? "").trim());
  // A column of dates is read as a whole: what "03/04/2026" means shows in all of them.
  const dates = new Map<number, CellValue[]>();
  for (const { index, target } of taken) {
    if (target === "new" || target.type !== "date") continue;
    const { values } = writtenDates(lines.slice(0, IMPORT_MAX_ROWS).map((line) => textAt(line, index)));
    // Without "Include time" the column holds days.
    dates.set(index, target.config.includeTime ? values : values.map((v) => v && { start: v.start.slice(0, 10), end: v.end?.slice(0, 10) ?? null }));
  }
  for (const [at, line] of lines.slice(0, IMPORT_MAX_ROWS).entries()) {
    const values: Record<string, CellValue> = {};
    let rowTitle = "";
    for (const { index, target } of taken) {
      const raw = textAt(line, index);
      if (!raw) continue;
      if (target === "new") {
        values[`new:${index}`] = raw.slice(0, 20000);
        continue;
      }
      const value = convert(target, raw, dates.get(index)?.[at]);
      if (target.type === "title") rowTitle = String(value ?? "");
      else if (value !== null) values[target.id] = value;
    }
    plan.rows.push({ title: rowTitle, values });
  }
  // New columns take the type their values share.
  for (const c of plan.newColumns) {
    const key = `new:${c.index}`;
    const raws = plan.rows.map((r) => r.values[key] as string | undefined).filter((v): v is string => !!v);
    const every = (test: (v: string) => boolean) => raws.length > 0 && raws.every(test);
    if (every((v) => parseNumber(withoutGroups(v)) !== null)) {
      Object.assign(
        c,
        raws.some((v) => /[€$£]/.test(v))
          ? {
              type: "currency",
              config: { currency: raws.some((v) => v.includes("$")) ? "USD" : raws.some((v) => v.includes("£")) ? "GBP" : "EUR", decimals: 2 },
            }
          : { type: "number" },
      );
    } else if (every(isYesOrNo)) c.type = "checkbox";
    else if (every((v) => !!parseWrittenPeriod(v))) c.type = "date";
    if (c.type === "text") continue;
    const dates = c.type === "date" ? writtenDates(plan.rows.map((r) => (r.values[key] as string | undefined) ?? "")) : null;
    if (dates?.withTime) c.config = { includeTime: true };
    const prop = { id: key, name: c.name, type: c.type, config: c.config, position: 0 } as DatabaseProperty;
    for (const [at, row] of plan.rows.entries()) {
      const raw = row.values[key] as string | undefined;
      if (raw) row.values[key] = convert(prop, raw, dates?.values[at]);
    }
  }
  return plan;

  /** `date`: what the text means in a column of dates, where it is one. */
  function convert(prop: DatabaseProperty, raw: string, date?: CellValue): CellValue {
    switch (prop.type) {
      case "title":
        return raw.slice(0, 500);
      case "text":
      case "url":
      case "email":
      case "phone":
        return raw.slice(0, prop.type === "text" ? 20000 : 2000);
      case "number":
      case "currency":
      case "percent":
        return parseNumber(withoutGroups(raw)) ?? drop(prop, raw);
      case "checkbox":
        return isTick(raw);
      case "date":
        return date ?? drop(prop, raw);
      case "select":
      case "status":
        return option(prop, raw);
      case "multi_select":
        // "Red, red" is one choice.
        return [...new Set(split(raw).map((n) => option(prop, n)))].filter((x) => x !== null);
      case "person": {
        const ids = split(raw)
          .map((n) => personId(n) ?? drop(prop, n))
          .filter((x): x is string => !!x);
        return ids.length ? ids : null;
      }
      case "relation": {
        const ids = split(raw)
          .map((n) => relatedId(prop, n) ?? drop(prop, n))
          .filter((x): x is string => !!x);
        return ids.length ? ids : null;
      }
      default:
        return null;
    }
  }
}
