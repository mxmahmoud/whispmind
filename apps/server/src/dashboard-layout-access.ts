import type { Db } from "./db/index.js";
import { requirePageRole } from "./permissions.js";
import { HttpError } from "./http.js";
import { widgetKind, sourceIds, checkIdentity } from "./dashboard-widget-address.js";
import type { BlockAddress } from "./dashboard-blocks.js";

// No generic traversal of arbitrary containers or reference-bearing blocks. These kinds reveal structure only.
const structural = new Set(["columns", "column", "paragraph", "heading", "blockquote", "bulletList", "orderedList", "taskList", "codeBlock", "horizontalRule", "callout", "details", "table", "nestedBlock"]);

export function visibleLayoutBlock(db: Db, userId: string, blocks: BlockAddress[], block: BlockAddress): boolean {
  const { node } = block;
  try {
    if (structural.has(node.type)) return true;
    if (node.type === "databaseBlock") {
      const attrs = node.attrs;
      if (attrs?.linked !== true || typeof attrs.linkId !== "string" || !attrs.linkId || typeof attrs.pageId !== "string" ||
          blocks.filter(b => b.node.type === "databaseBlock" && b.node.attrs?.linked === true && b.node.attrs?.linkId === attrs.linkId).length !== 1) return false;
      return requirePageRole(db, userId, attrs.pageId, "viewer").page.kind === "database";
    }
    if (!widgetKind(node)) return false;
    checkIdentity(blocks, node);
    return sourceIds(node).every(id => requirePageRole(db, userId, id, "viewer").page.kind === "database");
  } catch (error) {
    if (error instanceof HttpError) return false;
    throw error;
  }
}
