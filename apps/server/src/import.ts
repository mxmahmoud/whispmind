import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { OPTION_COLORS, type CellValue, type DatabaseProperty, type PropertyConfig, type PropertyType, type SelectOption } from "@whispmind/shared";
import { parseDate, parseNumber, TRUE_WORDS } from "./databases.js";
import type { DbLike } from "./db/index.js";
import { pages, users } from "./db/schema.js";
import { rowOf } from "./pages.js";

export const IMPORT_MAX_ROWS = 5000;
/** Columns that one import makes, at most: a line can name hundreds of thousands. */
const IMPORT_MAX_COLUMNS = 5000;

// prettier-ignore
const BOOLEAN_WORDS = new Set([
  "oui", "non", "yes", "no", "true", "false", "vrai", "faux", "ja", "nein", "wahr", "falsch",
  "sí", "si", "verdadero", "falso", "vero", "✓", "✔",
]);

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
  /** Columns to create (as text), by header index. */
  /** Columns to create, by header index, typed after their values (number, amount, date, checkbox or text). */
  newColumns: { index: number; name: string; type: PropertyType; config: PropertyConfig }[];
  ignored: string[];
  /** Options added to select columns, by property id. */
  options: Map<string, SelectOption[]>;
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
  /** canLink: whether the user may fill a relation column (sees the other database, may edit it for two-way links). */
  opts: { createColumns: boolean; canLink: (prop: DatabaseProperty) => boolean },
): ImportPlan {
  const [header = [], ...lines] = csv;
  const byName = new Map(properties.map((p) => [p.name.trim().toLowerCase(), p]));
  const title = properties.find((p) => p.type === "title")!;
  const titleIndex = header.findIndex((h) => h.trim().toLowerCase() === title.name.trim().toLowerCase());
  const plan: ImportPlan = { newColumns: [], ignored: [], options: new Map(), rows: [] };

  const targets: (DatabaseProperty | "new" | null)[] = header.map((h, i) => {
    if (i === (titleIndex >= 0 ? titleIndex : 0)) return title;
    const name = h.trim();
    const prop = byName.get(name.toLowerCase());
    if (prop && prop.type !== "title") {
      if (IMPORTABLE.has(prop.type)) return prop;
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
  const option = (prop: DatabaseProperty, name: string) => {
    let known = choices.get(prop.id);
    if (!known) {
      const list = [...(prop.config.options ?? [])];
      // Of two with the same name, the first one is taken.
      known = { list, idOf: new Map(list.map((o) => [o.name.toLowerCase(), o.id] as const).reverse()), ids: new Set(list.map((o) => o.id)) };
      choices.set(prop.id, known);
      plan.options.set(prop.id, list);
    }
    const { list, idOf, ids } = known;
    const kept = name.slice(0, 100);
    const key = kept.toLowerCase();
    let id = idOf.get(key);
    if (id === undefined) {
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
  for (const line of lines.slice(0, IMPORT_MAX_ROWS)) {
    const values: Record<string, CellValue> = {};
    let rowTitle = "";
    for (const { index, target } of taken) {
      const raw = (line[index] ?? "").trim();
      if (!raw) continue;
      if (target === "new") {
        values[`new:${index}`] = raw.slice(0, 20000);
        continue;
      }
      const value = convert(target, raw);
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
    if (every((v) => parseNumber(v) !== null)) {
      Object.assign(
        c,
        raws.some((v) => /[€$£]/.test(v))
          ? {
              type: "currency",
              config: { currency: raws.some((v) => v.includes("$")) ? "USD" : raws.some((v) => v.includes("£")) ? "GBP" : "EUR", decimals: 2 },
            }
          : { type: "number" },
      );
    } else if (every((v) => BOOLEAN_WORDS.has(v.toLowerCase()))) c.type = "checkbox";
    else if (every((v) => !!parseDate(v.split(/\s*(?:→|->)\s*/)[0]!))) c.type = "date";
    if (c.type === "text") continue;
    const prop = { id: key, name: c.name, type: c.type, config: c.config, position: 0 } as DatabaseProperty;
    for (const row of plan.rows) {
      const raw = row.values[key] as string | undefined;
      if (raw) row.values[key] = convert(prop, raw);
    }
  }
  return plan;

  function convert(prop: DatabaseProperty, raw: string): CellValue {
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
        return parseNumber(raw);
      case "checkbox":
        return TRUE_WORDS.has(raw.toLowerCase());
      case "date": {
        const [start, end] = raw.split(/\s*(?:→|->)\s*/).map(parseDate);
        return start ? { start, end: end ?? null } : null;
      }
      case "select":
      case "status":
        return option(prop, raw);
      case "multi_select":
        // "Red, red" is one choice.
        return [...new Set(split(raw).map((n) => option(prop, n)))];
      case "person": {
        const ids = split(raw)
          .map(personId)
          .filter((x): x is string => !!x);
        return ids.length ? ids : null;
      }
      case "relation": {
        const ids = split(raw)
          .map((n) => relatedId(prop, n))
          .filter((x): x is string => !!x);
        return ids.length ? ids : null;
      }
      default:
        return null;
    }
  }
}
