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
