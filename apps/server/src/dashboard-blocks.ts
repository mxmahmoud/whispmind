import { createHash } from "node:crypto";
import type { ProseMirrorNode } from "./collab.js";
import { HttpError } from "./http.js";

export interface BlockAddress {
  node: ProseMirrorNode;
  path: number[];
}

/** Visit physical content only; synced references are not followed. */
export function pageBlocks(doc: ProseMirrorNode): BlockAddress[] {
  const blocks: BlockAddress[] = [];
  function visit(parent: ProseMirrorNode, path: number[]) {
    for (const [index, node] of (parent.content ?? []).entries()) {
      const next = [...path, index];
      blocks.push({ node, path: next });
      if (node.type !== "syncedBlock") visit(node, next);
    }
  }
  visit(doc, []);
  return blocks;
}

// Yjs may reconstruct attribute maps in a different insertion order after persistence.
// Hash canonical object keys, preserving array order and every actual content value. Half a character, as in a label that was cut
// inside an emoji, counts as the sign for an unknown one, which the shared document has in its place.
export const contentRevision = (doc: ProseMirrorNode) => createHash("sha256").update(JSON.stringify(doc, (_key, value: unknown) =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))
    : typeof value === "string" ? value.replace(/\p{Cs}/gu, "\ufffd") : value,
)).digest("hex");
export const conflict = (message: string) => new HttpError(409, "conflict", message);
export const invalid = (message: string) => new HttpError(400, "invalid_input", message);

export function placementIndex(doc: ProseMirrorNode, placement?: { index?: number; expectedRevision?: string; beforeBlockId?: string; afterBlockId?: string }): number {
  const count = doc.content?.length ?? 0;
  if (!placement) return count;
  const { index, expectedRevision, beforeBlockId, afterBlockId } = placement;
  if ([index, beforeBlockId, afterBlockId].filter(x => x !== undefined).length !== 1) throw invalid("Specify exactly one placement index or anchor.");
  if (index !== undefined && !expectedRevision) throw invalid("An index requires the current content revision.");
  if (expectedRevision && expectedRevision !== contentRevision(doc)) throw conflict("Page content changed; list again before inserting.");
  if (index !== undefined) {
    if (index > count) throw invalid("Placement index is out of bounds.");
    return index;
  }
  const matches = pageBlocks(doc).filter(b => b.node.attrs?.blockId === (beforeBlockId ?? afterBlockId));
  if (matches.length !== 1 || matches[0]!.path.length !== 1) throw conflict("Placement anchor is missing, ambiguous or not top-level.");
  return matches[0]!.path[0]! + (afterBlockId ? 1 : 0);
}

export interface DashboardPlacement {
  index?: number;
  expectedRevision?: string;
  beforeBlockId?: string;
  afterBlockId?: string;
  parentColumnId?: string;
}

export interface InsertionTarget {
  parentPath: number[];
  index: number;
}

export function samePath(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

/** A physical chain of native column groups rooted in the host, never through an arbitrary container. */
export function layoutColumn(doc: ProseMirrorNode, path: number[]): ProseMirrorNode | undefined {
  if (!path.length || path.length % 2 !== 0) return undefined;
  let parent = doc;
  for (let i = 0; i < path.length; i += 2) {
    const group = parent.content?.[path[i]!];
    if (group?.type !== "columns" || !group.content?.length || group.content.some(c => c.type !== "column" || !c.content?.length)) return undefined;
    const column = group.content[path[i + 1]!];
    if (!column) return undefined;
    parent = column;
  }
  return parent;
}

export function placementTarget(doc: ProseMirrorNode, placement?: DashboardPlacement, canAnchor?: (block: BlockAddress) => boolean): InsertionTarget {
  if (placement?.parentColumnId === undefined) return { parentPath: [], index: placementIndex(doc, placement) };
  const { parentColumnId, expectedRevision, index, beforeBlockId, afterBlockId } = placement;
  if (!expectedRevision) throw invalid("Nested placement requires the current content revision.");
  if (expectedRevision !== contentRevision(doc)) throw conflict("Page content changed; list again before inserting.");
  if ([index, beforeBlockId, afterBlockId].filter(x => x !== undefined).length !== 1) throw invalid("Specify exactly one placement index or anchor.");
  const blocks = pageBlocks(doc);
  const parents = blocks.filter(b => b.node.attrs?.blockId === parentColumnId);
  const parent = parents[0];
  if (parents.length !== 1 || !parent || !layoutColumn(doc, parent.path)) throw conflict("Column is missing, ambiguous or unsupported.");
  if (index !== undefined) {
    if (!Number.isSafeInteger(index) || index < 0 || index > (parent.node.content?.length ?? 0)) throw invalid("Placement index is out of bounds.");
    return { parentPath: parent.path, index };
  }
  const matches = blocks.filter(b => b.node.attrs?.blockId === (beforeBlockId ?? afterBlockId));
  const anchor = matches[0];
  if (matches.length !== 1 || !anchor || !samePath(anchor.path.slice(0, -1), parent.path) || !canAnchor?.(anchor)) throw conflict("Placement anchor is missing, ambiguous or not an authorized direct child.");
  return { parentPath: parent.path, index: anchor.path.at(-1)! + (afterBlockId ? 1 : 0) };
}

/** For nested retries only: the existing physical block must still be in the requested parent.
 * Never reinterpret a retry as relocation; anchor/index intent must still match. */
export function checkNestedRetry(doc: ProseMirrorNode, path: number[], placement?: DashboardPlacement, canAnchor?: (block: BlockAddress) => boolean) {
  if (placement?.parentColumnId === undefined) return;
  if (!placement.expectedRevision) throw invalid("Nested placement requires a listed revision.");
  const target = placementTarget(doc, { ...placement, expectedRevision: contentRevision(doc) }, canAnchor);
  const actual = path.at(-1)!;
  // After insertion, a before-anchor index has advanced by one; an after-anchor has not.
  const expected = target.index - (placement.beforeBlockId === undefined ? 0 : 1);
  if (!samePath(path.slice(0, -1), target.parentPath) || actual !== expected) throw conflict("Existing block is not at the requested placement; list and reconcile.");
}
