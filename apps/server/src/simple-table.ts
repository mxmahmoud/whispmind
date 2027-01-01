import { initialDatabaseView, orderedColumns, t, type DatabaseViewInfo } from "@whispmind/shared";
import { readContent, type Collab, type ProseMirrorNode } from "./collab.js";
import { canReadAs, listProperties } from "./databases.js";
import type { Db } from "./db/index.js";
import { textOf } from "./device-lists.js";
import { HttpError } from "./http.js";
import { matchingRows } from "./query-rows.js";

/** Cells of a simple table that a database becomes, at most: the page draws all of them at once. */
export const SIMPLE_TABLE_CELLS = 5000;

/** Whether a page has a block that shows this database: a linked one (`linkId`), or one of its own. */
export function showsDatabase(collab: Collab, db: Db, pageId: string, databaseId: string, linkId: string | null): boolean {
  const shows = (node: ProseMirrorNode): boolean =>
    (node.type === "databaseBlock" && node.attrs?.pageId === databaseId && (linkId ? node.attrs.linked === true && node.attrs.linkId === linkId : !node.attrs.linked)) || !!node.content?.some(shows);
  return shows(readContent(collab, db, pageId));
}

/**
 * The rows of a database as the lines of a simple table, the names of its columns first, each cell as the app writes it. As in the view: its
 * columns, in their order, and its sort. All rows are there, also those that a filter hides, as nobody would miss them otherwise.
 */
export function simpleTable(db: Db, userId: string, databaseId: string, views: DatabaseViewInfo[], viewId: string | null, tz: string): string[][] {
  const properties = listProperties(db, databaseId);
  const view = initialDatabaseView(views, viewId);
  const columns = orderedColumns(properties, view?.config.columns)
    .filter(({ prop, col }) => prop.type === "title" || (prop.type !== "button" && !col.hidden))
    .map(({ prop }) => prop);
  const { rows, ...names } = matchingRows(db, { databaseId, properties, view: undefined, conditions: { sorts: view?.config.sorts ?? [] }, reader: { id: userId, canRead: canReadAs(db, userId) } });
  if ((rows.length + 1) * columns.length > SIMPLE_TABLE_CELLS) throw new HttpError(400, "table_too_large", t("error.tableTooLarge", { max: SIMPLE_TABLE_CELLS }));
  const text = { properties, ...names };
  return [columns.map((p) => p.name), ...rows.map((row) => columns.map((p) => (p.type === "title" ? row.title : textOf(p, row.values[p.id] ?? null, text, tz))))];
}
