import type { CellValue, DatabaseProperty, RelatedRow } from "@whispmind/shared";
import { isSingleOption } from "@whispmind/shared";
import { HttpError } from "./http.js";

type QueryRow = { id: string; values: Record<string, CellValue> };

const CURSOR = /^k1\.([A-Za-z0-9_-]{1,200})$/;

/** An opaque cursor anchored on the last returned row, with its position as a fallback. */
export function encodeCursor(rowId: string, offset: number): string {
  return "k1." + Buffer.from(JSON.stringify([rowId, offset])).toString("base64url");
}

/**
 * Where a page starts. Anchored cursors resume after their row wherever it moved, so rows inserted or removed
 * before it neither repeat nor skip later rows; when the anchor no longer matches, its recorded position is used.
 * Numeric offsets are still accepted.
 */
export function cursorStart(cursor: string | undefined, rows: QueryRow[]): number {
  if (!cursor) return 0;
  if (/^\d+$/.test(cursor)) return Number(cursor);
  const match = CURSOR.exec(cursor);
  let decoded: unknown;
  try {
    decoded = match ? JSON.parse(Buffer.from(match[1]!, "base64url").toString("utf8")) : null;
  } catch {
    decoded = null;
  }
  if (!Array.isArray(decoded) || typeof decoded[0] !== "string" || !Number.isSafeInteger(decoded[1]) || decoded[1] < 0) {
    throw new HttpError(400, "invalid_cursor", "Invalid cursor.");
  }
  const index = rows.findIndex((row) => row.id === decoded[0]);
  return index >= 0 ? index + 1 : (decoded[1] as number);
}

/** Only the requested properties (and the title) in the answer. */
export function projectColumns<R extends QueryRow>(properties: DatabaseProperty[], rows: R[], ids: string[]) {
  const keep = new Set([...ids, ...properties.filter((p) => p.type === "title").map((p) => p.id)]);
  return {
    properties: properties.filter((p) => keep.has(p.id)),
    rows: rows.map((row) => ({ ...row, values: Object.fromEntries(Object.entries(row.values).filter(([id]) => keep.has(id))) })),
  };
}

export const MAX_GROUPS = 500;

/**
 * Row counts per value of one property over every matching row. Multi-valued cells count once per value. `members`
 * holds the rows of each group returned (a row once per group, in the order of `groups`), for measures over them.
 */
export function aggregateRows<R extends QueryRow>(prop: DatabaseProperty, rows: R[], people: Record<string, string>, related: Record<string, RelatedRow>, labelProp: DatabaseProperty = prop) {
  const groups = new Map<string, { value: string | null; label: string | null; count: number; members: Set<R> }>();
  const add = (row: R, value: string | null, label: string | null) => {
    const key = value === null ? "\u0000" : "v" + value;
    const group = groups.get(key) ?? { value, label, count: 0, members: new Set<R>() };
    group.count++;
    group.members.add(row);
    groups.set(key, group);
  };
  const option = (id: string) => labelProp.config.options?.find((o) => o.id === id)?.name ?? id;
  for (const row of rows) {
    let v: unknown = row.values[prop.id];
    // Calculated cells: { kind, value } or, for rollups showing the original values, { kind: "list", values }.
    if (v !== null && typeof v === "object" && !Array.isArray(v)) {
      const calculated = v as { kind?: string; value?: unknown; values?: unknown };
      if (calculated.kind === "error") {
        add(row, "error", "error");
        continue;
      }
      v = "values" in calculated ? calculated.values : "value" in calculated ? calculated.value : v;
    }
    const list = Array.isArray(v) ? v : v === null || v === undefined || v === "" ? [] : [v];
    if (prop.type === "checkbox") {
      add(row, String(v === true), String(v === true));
      continue;
    }
    if (!list.length) {
      add(row, null, null);
      continue;
    }
    for (const item of list) {
      const type = labelProp.type;
      if (typeof item === "string" && (isSingleOption(type) || type === "multi_select")) add(row, item, option(item));
      else if (typeof item === "string" && ["person", "created_by", "last_edited_by"].includes(type)) add(row, item, people[item] ?? item);
      else if (typeof item === "string" && type === "relation") add(row, item, related[item]?.title ?? null);
      else {
        const text = typeof item === "object" ? JSON.stringify(item) : String(item);
        add(row, text, text);
      }
    }
  }
  const sorted = [...groups.values()].sort((a, b) => b.count - a.count || (a.label ?? "").localeCompare(b.label ?? ""));
  const kept = sorted.slice(0, MAX_GROUPS);
  return {
    groups: kept.map(({ value, label, count }) => ({ value, label, count })),
    members: kept.map((g) => [...g.members]),
    truncated: sorted.length > MAX_GROUPS,
  };
}
