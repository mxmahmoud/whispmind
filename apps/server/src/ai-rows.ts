import type { AiStepOutput } from "@whispmind/shared";
import { cellsOf, fold } from "./ai-changes.js";
import { createSanitizer, type SanitizeScope } from "./ai-sanitize.js";
import { fillColumns } from "./ai-step.js";
import { webAddress } from "./ai-web.js";
import { listProperties, listRowPages, toRow } from "./databases.js";
import type { Db } from "./db/index.js";
import { HttpError } from "./http.js";

/** Query parameters that only say where a visitor came from: the same page without them. */
const TRACKING = /^(utm_\w+|fbclid|gclid|mc_[ce]id)$/i;

/** An address as two spellings of the same page share it; null when it isn't one. */
export function linkKey(value: unknown): string | null {
  const url = typeof value === "string" ? webAddress(value) : null;
  if (!url) return null;
  const query = [...url.searchParams].filter(([name]) => !TRACKING.test(name)).map(([name, v]) => `${name}=${v}`);
  return `${url.host.replace(/^www\./, "")}${url.pathname.replace(/\/+$/, "")}${query.length ? `?${query.sort().join("&")}` : ""}`;
}

/** Rows an AI step worked out, to be added to a database. */
export interface AiRows {
  output: Extract<AiStepOutput, { kind: "rows" }>;
  /** The cells of each, by column id, as the run left them (ai-recipes.ts). */
  rows: readonly Record<string, unknown>[];
  /** The author's own cells, the same for each row: they win over the run's. */
  values: Record<string, unknown>;
  scope: SanitizeScope;
  /** Adds one row with its author's rights, through the same route as their own rows. */
  add: (values: Record<string, unknown>) => Promise<{ id: string; title: string }>;
}

/**
 * Adds the rows an AI step worked out, at most as many as its author allowed. The cells are checked again with the
 * columns as they are now: what no longer fits (an option that was deleted, an address the run didn't gather) stays
 * empty. A row that the database already has is left out: the same link or, for a row without one, the same title.
 * So is one that a unique column refuses. Gives the rows added, and how many were left out.
 */
export async function addAiRows(db: Db, { output, rows, values, scope, add }: AiRows): Promise<{ added: { id: string; title: string }[]; known: number }> {
  const properties = listProperties(db, output.databaseId);
  const columns = fillColumns(properties, output.values);
  const title = properties.find((p) => p.type === "title");
  const links = columns.filter((c) => c.type === "url").map((c) => c.id);
  const sanitizer = createSanitizer(scope);
  const linksOf = (cells: Record<string, unknown>) => links.flatMap((id) => linkKey(cells[id]) ?? []);
  const titleOf = (cells: Record<string, unknown>) => (title && typeof cells[title.id] === "string" ? fold(cells[title.id] as string) : "");

  const taken = { links: new Set<string>(), titles: new Set<string>() };
  const take = (cells: Record<string, unknown>) => {
    for (const link of linksOf(cells)) taken.links.add(link);
    if (titleOf(cells)) taken.titles.add(titleOf(cells));
  };
  for (const page of listRowPages(db, output.databaseId)) {
    const row = toRow(page, properties);
    take(title ? { ...row.values, [title.id]: row.title } : row.values);
  }

  const added: { id: string; title: string }[] = [];
  let known = 0;
  for (const row of rows.slice(0, output.max)) {
    const cells = cellsOf(columns, row, { sanitizer });
    if (!Object.keys(cells).length) continue;
    const own = linksOf(cells);
    if (own.length ? own.some((link) => taken.links.has(link)) : taken.titles.has(titleOf(cells))) {
      known++;
      continue;
    }
    try {
      added.push(await add({ ...cells, ...values }));
    } catch (err) {
      if (!(err instanceof HttpError) || err.code !== "unique_violation") throw err;
      known++;
    }
    take(cells);
  }
  return { added, known };
}
