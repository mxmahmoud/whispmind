import { and, eq, isNull, ne, sql } from "drizzle-orm";
import type { Backlink } from "@whispmind/shared";
import type { Db } from "./db/index.js";
import { pages } from "./db/schema.js";
import { prosemirrorToText, type ProseMirrorNode } from "./collab.js";
import { pageReader } from "./permissions.js";
import { toSummary } from "./pages.js";

const EXCERPT = 160;

/** What leads to a page within a text. */
const LINKS = ["pageLink", "pageMention", "blockMention"];

/** Whether a node is (or holds) a link to the page: a page link or mention, one to a block of it, or a text link to /page/<id>. */
function linksTo(node: ProseMirrorNode, pageId: string): boolean {
  if (LINKS.includes(node.type) && node.attrs?.pageId === pageId) return true;
  if (node.marks?.some((m) => m.type === "link" && typeof m.attrs?.href === "string" && m.attrs.href.includes(`/page/${pageId}`))) return true;
  return (node.content ?? []).some((c) => linksTo(c, pageId));
}

/** Text of the first block that holds the link. */
function excerpt(node: ProseMirrorNode, pageId: string): string | null {
  for (const child of node.content ?? []) {
    if (!linksTo(child, pageId)) continue;
    const isTextBlock = (child.content ?? []).some((c) => c.type === "text" || LINKS.includes(c.type));
    if (isTextBlock || !child.content?.length) {
      const text = prosemirrorToText(child).replace(/\s+/g, " ").trim();
      return text.length > EXCERPT ? `${text.slice(0, EXCERPT - 1)}…` : text;
    }
    return excerpt(child, pageId);
  }
  return null;
}

/** Pages the user can read that link to or mention a page, most recently edited first. */
export function listBacklinks(db: Db, userId: string, pageId: string): Backlink[] {
  // Page ids are unique strings: a quick text search narrows down the pages, then their content is checked.
  const candidates = db
    .select()
    .from(pages)
    .where(and(ne(pages.id, pageId), isNull(pages.deletedAt), sql`instr(${pages.contentJson}, ${pageId}) > 0`))
    .orderBy(sql`${pages.updatedAt} desc`)
    .all();
  const reader = pageReader(db, userId);
  const result: Backlink[] = [];
  const seen = new Set<string>();
  for (const p of candidates) {
    const content = p.contentJson as ProseMirrorNode | null;
    if (!content || !linksTo(content, pageId)) continue;
    if (!reader.role(p.id)) continue;
    // A link in a synced block is listed under the page where the block lives.
    const shown = p.kind === "block" && p.parentId ? db.select().from(pages).where(eq(pages.id, p.parentId)).get() : p;
    if (!shown || shown.kind === "block" || shown.id === pageId || seen.has(shown.id)) continue;
    // Whoever reads the block reads that page, unless it is of another space (see childOf in pages.ts).
    if (!reader.role(shown.id)) continue;
    seen.add(shown.id);
    result.push({ ...toSummary(shown), excerpt: excerpt(content, pageId) ?? "" });
  }
  return result;
}
