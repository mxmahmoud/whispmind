import type { AiDouble } from "@whispmind/shared";
import { cellsOf } from "./ai-changes.js";
import { settle } from "./ai-doubles.js";
import { comparedBy, comparedEntries, comparedTrash, entriesOf, thingOf } from "./ai-finds.js";
import { createSanitizer, type SanitizeScope } from "./ai-sanitize.js";
import { foundColumns, mostRows, type RowsOutput } from "./ai-step.js";
import type { Db } from "./db/index.js";
import { HttpError } from "./http.js";

/** Rows an AI step worked out, to be added to a database. */
export interface AiRows {
  output: RowsOutput;
  /** The cells of each, by column id, as the run left them (ai-recipes.ts). */
  rows: readonly Record<string, unknown>[];
  /** The author's own cells, the same for each row: they win over the run's. */
  values: Record<string, unknown>;
  scope: SanitizeScope;
  /** The day in the automation's time zone. */
  today: string;
  /** When the run compared them with what was there; absent: it didn't. */
  comparedAt?: string;
  /** Adds one row with its author's rights, through the same route as their own rows. */
  add: (values: Record<string, unknown>) => Promise<{ id: string; title: string }>;
}

/**
 * Adds the rows an AI step worked out, at most as many as its author allowed. The cells are checked again with the
 * columns as they are now: what no longer fits (an option that was deleted, an address the run didn't gather) stays
 * empty. A row that the database has by now is left out, also under another name or from another page (ai-doubles.ts), as is one
 * that a unique column refuses, and one that was added and moved to the trash since. What was there when the run compared them isn't
 * looked at again, in the trash or not: the run knew more, such as what else a page lists, and what it proposed is what its owner said
 * yes to. Gives the rows added, each with the cells that were found, and those left out: with the days (`days`) of what is there by now
 * on another one, and whether what keeps it out is in the trash (`trashed`).
 */
export async function addAiRows(
  db: Db,
  { output, rows, values, scope, today, comparedAt, add }: AiRows,
): Promise<{ added: { id: string; title: string; cells: Record<string, unknown> }[]; doubles: AiDouble[] }> {
  const entries = entriesOf(db, output.databaseId);
  const columns = foundColumns(entries.properties, output);
  const by = comparedBy(columns, output.rate?.overId, entries.properties.find((p) => p.id === output.each?.propertyId));
  const sanitizer = createSanitizer(scope);
  const found = rows
    .slice(0, mostRows(output))
    .map((row) => cellsOf(columns, row, { sanitizer }))
    .filter((cells) => Object.keys(cells).length)
    .map((cells) => ({ item: cells, thing: thingOf(by, columns, cells) }));
  const there = comparedEntries(entries, by);
  // No time zone is known here: the server's says whether something was deleted before its day.
  const gone = comparedTrash(entries, by);
  const since = Date.parse(comparedAt ?? "");
  const before = Number.isNaN(since)
    ? undefined
    : new Set([...there.filter((_, i) => entries.rows[i]!.addedAt.getTime() < since), ...gone.filter((_, i) => entries.trashed[i]!.addedAt.getTime() < since)]);
  const { kept, doubles } = settle(found, [...there, ...gone], { today, dated: !!by.dated, byPage: !output.each && !output.rate, acrossSites: output.oneStory, before });

  const added: { id: string; title: string; cells: Record<string, unknown> }[] = [];
  for (const { items } of kept) {
    const cells = items[0]!;
    try {
      added.push({ ...(await add({ ...cells, ...values })), cells });
    } catch (err) {
      if (!(err instanceof HttpError) || err.code !== "unique_violation") throw err;
      doubles.push({ title: by.title && typeof cells[by.title] === "string" ? (cells[by.title] as string) : "" });
    }
  }
  return { added, doubles };
}
