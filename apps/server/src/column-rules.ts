import { STRUCTURAL_TYPES, type DatabaseProperty, type PageRole, type PropertyType } from "@whispmind/shared";

/**
 * What a column may become, whichever way the change comes in: the column routes (routes/databases.ts) and a sync push
 * (sync.ts) both ask here, so that neither lets through what the other refuses.
 */

const structural = (type: string) => STRUCTURAL_TYPES.includes(type as PropertyType);

/**
 * Why a stored column can't take another type, or null when nothing speaks against it: the title stays the title, and a column
 * that needs settings of its own is neither made from another one nor turned into one.
 */
export function typeChangeRefusal(from: string, to: string): "title_type" | "structural_type" | null {
  if (from === to) return null;
  if (from === "title" || to === "title") return "title_type";
  return structural(from) || structural(to) ? "structural_type" : null;
}

/** The role a relation needs on the database it leads to: reading it, and changing it for a two-way one, which has a column there. */
export const relationTargetRole = (twoWay: boolean): PageRole => (twoWay ? "editor" : "viewer");

/** A column as it is stored, with the database it is in. */
type StoredColumn = { databaseId: string; type: string; config: Record<string, unknown> };

/**
 * Whether `other`, the column that a two-way relation names as its other side, really is that: a relation of the database that
 * this one leads to, which names it in turn. The settings of a pushed column can name any column of any space: whatever writes
 * to the other side asks here first.
 */
export function isOtherSide(relation: Pick<DatabaseProperty, "id" | "config">, other: StoredColumn | undefined): boolean {
  return !!other && other.type === "relation" && other.databaseId === relation.config.databaseId && other.config.twinPropertyId === relation.id;
}
