import { z } from "zod";

/** Files attached to pages: how they are named in text, and told apart. */

// Control characters, line and paragraph separators, and the marks that reorder text (the Arabic letter mark, the
// left-to-right and right-to-left marks, bidirectional overrides and isolates).
const UNSAFE_CHARS = /[\p{Cc}\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu;

/**
 * A file name as plain text, to write in a page or a label: without control characters or the marks that would
 * make it read in another order. An empty name falls back to "file".
 */
export function plainFileName(name: string): string {
  return name.replace(UNSAFE_CHARS, "").trim() || "file";
}

/** Whether a value is an id as this server makes them (letters, digits and dashes), safe to put in an address. */
export function isPlainId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9-]{1,64}$/.test(value);
}

/** The id of an attached file from its address in a page ("/api/attachments/<id>"); null for anything else. */
export function attachmentIdFromUrl(url: unknown): string | null {
  if (typeof url !== "string") return null;
  const m = /^\/api\/attachments\/([A-Za-z0-9-]{1,64})(?:[?#].*)?$/.exec(url);
  return m ? m[1]! : null;
}

/** Whether a file attached to a page is a PDF, from its type or, failing that, its name. */
export function isPdfFile(mimeType: unknown, name?: unknown): boolean {
  if (mimeType === "application/pdf") return true;
  return !mimeType && typeof name === "string" && /\.pdf$/i.test(name);
}

/** A new name for an attached file (`PATCH /api/attachments/:id`). */
export const renameAttachmentInput = z.object({ filename: z.string().max(1000) });

/**
 * The name a file takes when renamed to `wanted`: trimmed, without path separators, line breaks or the marks that
 * reorder text, at most 255 characters, and keeping the extension it had (".pdf"), added back when left out, so that
 * the file still opens the same way once downloaded. Null for a name that is empty or only spaces.
 */
export function renamedFilename(current: string, wanted: string): string | null {
  const name = wanted
    .trim()
    .replace(/[\\/\r\n\t]/g, "_")
    .replace(UNSAFE_CHARS, "")
    .trim();
  const ext = /(\.[A-Za-z0-9]{1,10})$/.exec(current)?.[1] ?? "";
  const base = ext && name.toLowerCase().endsWith(ext.toLowerCase()) ? name.slice(0, -ext.length).trimEnd() : name;
  if (!base || /^\.+$/.test(base)) return null;
  return base.slice(0, 255 - ext.length).trimEnd() + ext;
}
