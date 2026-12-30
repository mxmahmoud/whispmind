import type { DatabaseRow, FileValue } from "@whispmind/shared";
import { uploadFile } from "../editor/upload";
import { api } from "./api";
import { askServer } from "./askServer";

// Files on their way to a row: one after the other through the route of any upload, and then in the row's cell. Nothing here belongs to
// what is on the screen, so it goes on when the button or the cell that began it is gone.

/** What became of some files: those the server has, as a cell holds them, and those it doesn't, each with the reason. */
export interface SentFiles {
  sent: FileValue[];
  failed: { file: File; error: unknown }[];
}

/** Sends files to a row, one after the other, and goes on after one that fails. `onFile` hears of each as its turn comes. */
export async function sendFiles(rowId: string, files: readonly File[], onFile?: () => void): Promise<SentFiles> {
  const all: SentFiles = { sent: [], failed: [] };
  for (const file of files) {
    onFile?.();
    try {
      const { id, filename } = await uploadFile(rowId, file);
      all.sent.push({ id, name: filename });
    } catch (error) {
      all.failed.push({ file, error });
    }
  }
  return all;
}

/** The files that a cell holds now, as the server has it. */
export const filesInCell = async (databaseId: string, rowId: string, propertyId: string): Promise<FileValue[]> =>
  ((await askServer<{ row: DatabaseRow }>(`/databases/${databaseId}/rows/${rowId}`)).row.values[propertyId] as FileValue[] | null | undefined) ?? [];

/** Files for one cell. `stored`: those that the server has by now, though the cell doesn't hold them yet. */
export interface CellToFill {
  databaseId: string;
  rowId: string;
  propertyId: string;
  files: File[];
  stored: FileValue[];
}

/** What is left of cells that were to be filled, and why the first file of it isn't where it should be. */
export interface NotSent {
  cells: CellToFill[];
  names: string[];
  error: unknown;
}

/**
 * Sends each cell its files and writes it, beside what it holds by then: a template or a routine may have put something there. Null once
 * all is done. What is left can be given here again: only that is sent then.
 */
export async function fillCells(cells: readonly CellToFill[], onFile?: () => void): Promise<NotSent | null> {
  const left: CellToFill[] = [];
  const errors: unknown[] = [];
  // Closing the tab would lose those that are still to come: only the browser can ask then, in its own words.
  const hold = (e: Event) => e.preventDefault();
  window.addEventListener("beforeunload", hold);
  for (const cell of cells) {
    const { databaseId, rowId, propertyId } = cell;
    const { sent, failed } = await sendFiles(rowId, cell.files, onFile);
    errors.push(...failed.map(({ error }) => error));
    let stored = [...cell.stored, ...sent];
    if (stored.length) {
      try {
        const there = await filesInCell(databaseId, rowId, propertyId);
        // They may be there already, when only the answer to the last time was lost.
        const added = stored.filter(({ id }) => !there.some((file) => file.id === id));
        if (added.length) await api(`/databases/${databaseId}/rows/${rowId}`, { method: "PATCH", body: { values: { [propertyId]: [...there, ...added] } } });
        stored = [];
      } catch (error) {
        errors.push(error);
      }
    }
    if (failed.length || stored.length) left.push({ ...cell, files: failed.map(({ file }) => file), stored });
  }
  window.removeEventListener("beforeunload", hold);
  if (!left.length) return null;
  const names = left.flatMap(({ files, stored }) => [...stored, ...files].map(({ name }) => name));
  // The same photo may be on its way to two rows.
  return { cells: left, names: [...new Set(names)], error: errors[0] };
}
