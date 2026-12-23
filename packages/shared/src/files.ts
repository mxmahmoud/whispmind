import { z } from "zod";

/** Files attached to pages: how they are named in text, and told apart. */

// Control characters, line and paragraph separators, the marks that reorder text (the Arabic letter mark, the
// left-to-right and right-to-left marks, bidirectional overrides and isolates), and half of a character written with two
// code units (an emoji cut in two), which no address or header can hold.
const UNSAFE_CHARS = /[\p{Cc}\p{Cs}\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu;

/** A name without these characters and marks, nor spaces around it: possibly nothing. For a file name of its own, plainFileName. */
export const withoutUnsafe = (name: string) => name.replace(UNSAFE_CHARS, "").trim();

/** Whether only dots are left of a name once cleaned: "." and ".." are folders, not files. */
export function isOnlyDots(name: string): boolean {
  return /^\.+$/.test(withoutUnsafe(name));
}

/**
 * A file name as plain text, to write in a page or a label: without control characters or the marks that would
 * make it read in another order. A name that is empty or only dots falls back to "file".
 */
export function plainFileName(name: string): string {
  return isOnlyDots(name) ? "file" : withoutUnsafe(name) || "file";
}

/**
 * A file name cut to at most `max` code units (what `length` counts), never inside a character: an emoji that doesn't
 * fit goes whole.
 */
export function cutFileName(name: string, max = 255): string {
  const cut = name.slice(0, max);
  return cut.length < name.length && /[\ud800-\udbff]$/.test(cut) ? cut.slice(0, -1) : cut;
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

/**
 * The blocks that show an attached file, with the attribute that holds its address ("/api/attachments/<id>"): what
 * "Delete file" takes out of a page along with the file (`DELETE /api/attachments/:id`). PDFs are file blocks.
 */
export const FILE_BLOCKS: Readonly<Record<string, string>> = { image: "src", video: "src", audio: "src", fileAttachment: "url" };

/** The attached file a block shows (an image, a video, a sound, a PDF or another file); null for any other block. */
export function blockAttachmentId(node: { type: string | { name: string }; attrs?: Record<string, unknown> | null }): string | null {
  const type = typeof node.type === "string" ? node.type : node.type.name;
  const attr = Object.hasOwn(FILE_BLOCKS, type) ? FILE_BLOCKS[type] : undefined;
  return attr ? attachmentIdFromUrl(node.attrs?.[attr]) : null;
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
  return cutFileName(base, 255 - ext.length).trimEnd() + ext;
}
