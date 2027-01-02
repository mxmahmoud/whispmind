import { and, count, eq, isNull } from "drizzle-orm";
import { initialDatabaseView, orderedColumns, t, type DatabaseViewInfo } from "@whispmind/shared";
import { noteOutside } from "./ai-outside.js";
import { giveDatabase, NO_SPACE, noteWords, nothingGiven, placesOf } from "./ai-words.js";
import { readContent, type Collab, type ProseMirrorNode } from "./collab.js";
import { canReadAs, listProperties } from "./databases.js";
import type { Db } from "./db/index.js";
import { pages } from "./db/schema.js";
import { textOf } from "./device-lists.js";
import { HttpError } from "./http.js";
import { rowOf } from "./pages.js";
import { matchingRows } from "./query-rows.js";
import { databasesBehind } from "./reach.js";

/** What a simple table that a database becomes holds at most: the page draws all its cells at once, and sends their text in one piece. */
export const SIMPLE_TABLE_CELLS = 5000;
export const SIMPLE_TABLE_CHARACTERS = 1_000_000;

/** Whether a page has a block that shows this database: a linked one (`linkId`), or one of its own. */
export function showsDatabase(collab: Collab, db: Db, pageId: string, databaseId: string, linkId: string | null): boolean {
  const shows = (node: ProseMirrorNode): boolean =>
    (node.type === "databaseBlock" && node.attrs?.pageId === databaseId && (linkId ? node.attrs.linked === true && node.attrs.linkId === linkId : !node.attrs.linked)) || !!node.content?.some(shows);
  return shows(readContent(collab, db, pageId));
}

/**
 * The rows of a database as the lines of a simple table, the names of its columns first, each cell as the app writes it. As in the view: its
 * columns, in their order, and its sort. All rows are there, also those that a filter hides, as nobody would miss them otherwise. `others`:
 * the databases that it shows something of besides, in the titles of linked rows say.
 */
export function simpleTable(db: Db, userId: string, databaseId: string, views: DatabaseViewInfo[], viewId: string | null, tz: string): { cells: string[][]; others: string[] } {
  const properties = listProperties(db, databaseId);
  const view = initialDatabaseView(views, viewId);
  const columns = orderedColumns(properties, view?.config.columns)
    .filter(({ prop, col }) => prop.type === "title" || (prop.type !== "button" && !col.hidden))
    .map(({ prop }) => prop);
  const tooLarge = () => new HttpError(400, "table_too_large", t("error.tableTooLarge"));
  // Counted first: what the cells of a large database show is not worked out for nothing.
  const live = and(rowOf(databaseId), eq(pages.kind, "row"), eq(pages.template, false), isNull(pages.deletedAt));
  if ((db.select({ n: count() }).from(pages).where(live).get()!.n + 1) * columns.length > SIMPLE_TABLE_CELLS) throw tooLarge();
  const canRead = canReadAs(db, userId);
  const { rows, ...names } = matchingRows(db, { databaseId, properties, view: undefined, conditions: { sorts: view?.config.sorts ?? [] }, reader: { id: userId, canRead } });
  const text = { properties, ...names };
  const cells = [columns.map((p) => p.name), ...rows.map((row) => columns.map((p) => (p.type === "title" ? row.title : textOf(p, row.values[p.id] ?? null, text, tz))))];
  if (cells.reduce((sum, line) => line.reduce((n, cell) => n + cell.length, sum), 0) > SIMPLE_TABLE_CHARACTERS) throw tooLarge();
  return { cells, others: [...databasesBehind(db, databaseId, { ids: columns.map((p) => p.id) }, canRead)].filter((id) => id !== databaseId && canRead(id)) };
}

/**
 * Notes in a page whose words the rows of a database are that come into it as plain text, with what they show of `others`: nothing tells
 * there any more that they were rows, and an assistant would take them for the person's own.
 */
export function noteWordsOfRows(db: Db, userId: string, databaseId: string, others: string[], pageId: string) {
  const places = placesOf(db, userId);
  const given = nothingGiven();
  for (const id of [databaseId, ...others]) giveDatabase(db, places, given, id);
  if (given.outside) noteOutside(db, [pageId], places.page(databaseId).strangers ? "form" : "copy");
  given.others.delete(NO_SPACE);
  noteWords(db, userId, pageId, { outside: false, others: given.others });
}
