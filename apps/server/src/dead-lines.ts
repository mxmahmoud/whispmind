import { linkLineTo, type ProseMirrorNode } from "./collab.js";
import type { Db } from "./db/index.js";
import { once } from "./once.js";
import { getChain, isTrashed, pageReader } from "./permissions.js";

/** The parts of lists, which go once nothing is left in them. Every other block then keeps an empty line, as it can't be without any. */
const LIST_PARTS = new Set(["bulletList", "orderedList", "taskList", "listItem", "taskItem"]);
const ITEMS = new Set(["listItem", "taskItem"]);
const blankLine = (): ProseMirrorNode => ({ type: "paragraph" });

/**
 * Content for those who only read it, as a public page or an export has them, without the lines that hold nothing but a link to a page in
 * the trash or deleted for good, and without the databases that are there. The page itself keeps them: once restored, everything is where
 * it was.
 */
export function withoutDeadLines(db: Db, content: ProseMirrorNode): ProseMirrorNode {
  const dead = once((pageId: string) => {
    const chain = getChain(db, pageId);
    return !chain.length || isTrashed(chain);
  });
  const leadsTo = (node: ProseMirrorNode) => linkLineTo(node) ?? (node.type === "databaseBlock" && typeof node.attrs?.pageId === "string" ? node.attrs.pageId : null);
  const without = (node: ProseMirrorNode): ProseMirrorNode => {
    if (!node.content) return node;
    const left = node.content.flatMap((child) => {
      const pageId = leadsTo(child);
      if (pageId && dead(pageId)) return [];
      const kept = without(child);
      return LIST_PARTS.has(kept.type) && child.content?.length && !kept.content?.length ? [] : [kept];
    });
    if (left.length === node.content.length) return { ...node, content: left };
    // The first block of an item is a line of text.
    if (LIST_PARTS.has(node.type) ? !left.length || !ITEMS.has(node.type) || left[0]!.type === "paragraph" : left.length) return { ...node, content: left };
    return { ...node, content: [blankLine(), ...left] };
  };
  return without(content);
}

const LINKS = new Set(["pageLink", "pageMention", "databaseBlock"]);
/** How many links of a page are looked up. */
const LINKS_LOOKED_UP = 1_000;

/** The pages and databases in the trash that this content leads to, of those this person could read: its lines stay, and say nothing of it. */
export function linksToTrash(db: Db, userId: string, content: ProseMirrorNode): string[] {
  const linked = new Set<string>();
  const look = (node: ProseMirrorNode) => {
    if (LINKS.has(node.type) && typeof node.attrs?.pageId === "string") linked.add(node.attrs.pageId);
    node.content?.forEach(look);
  };
  look(content);
  const reader = pageReader(db, userId);
  return [...linked].slice(0, LINKS_LOOKED_UP).filter((id) => isTrashed(reader.chain(id)) && reader.role(id, { includeTrashed: true }));
}
