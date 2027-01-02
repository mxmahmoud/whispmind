import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { atLeast, type BlockPreview, type ViewConfig } from "@whispmind/shared";
import type { Db } from "./db/index.js";
import { blockMoves, databaseViews, pages } from "./db/schema.js";
import { prosemirrorToText, readContent, type Collab, type ProseMirrorNode } from "./collab.js";
import { canReadAs, listProperties, validateIdentityConfig } from "./databases.js";
import { getPageRole } from "./permissions.js";
import { SYNCED_NODE } from "./synced-blocks.js";

/*
 * Links to blocks ("/page/<page>#block-<id>") name the page that the block was in as the link was made. Where a block went from there is
 * noted as it moves. An id is only ever looked for in the page a link names and in the one noted for it, so a copy of a page may
 * keep the ids of its blocks: a link within it leads to the copy.
 */

const BLOCK_ID = /^[\w-]{1,100}$/;

/** What `read` says of each node in a content, where it says something. */
function collect(node: ProseMirrorNode, read: (node: ProseMirrorNode) => unknown, out = new Set<string>()): Set<string> {
  const found = read(node);
  if (typeof found === "string" && found) out.add(found);
  for (const child of node.content ?? []) collect(child, read, out);
  return out;
}

/** The ids of the blocks in a content that a link can name. */
export const blockIdsIn = (node: ProseMirrorNode) => collect(node, ({ attrs }) => typeof attrs?.blockId === "string" && BLOCK_ID.test(attrs.blockId) && attrs.blockId);

/** The linked databases in a content, by the id that their views are kept under. */
export const linkIdsIn = (node: ProseMirrorNode) => collect(node, ({ type, attrs }) => type === "databaseBlock" && attrs?.linked === true && attrs.linkId);

/** The same content, where blocks with one of these ids have none. */
export function withoutBlockIds(nodes: ProseMirrorNode[], ids: ReadonlySet<string>): ProseMirrorNode[] {
  return nodes.map((node) => ({
    ...node,
    ...(ids.has(node.attrs?.blockId as string) ? { attrs: { ...node.attrs, blockId: null } } : {}),
    ...(node.content ? { content: withoutBlockIds(node.content, ids) } : {}),
  }));
}

/** Notes that blocks went from one page to another. One look is enough after several moves, and none leads in a circle. */
export function noteMoved(db: Db, ids: Iterable<string>, from: string, to: string): void {
  // All in one go: a page may send thousands, and one after the other each of them would be looked for among all.
  const moved = sql`(SELECT value FROM json_each(${JSON.stringify([...ids])}))`;
  db.transaction((tx) => {
    tx.delete(blockMoves).where(and(eq(blockMoves.fromPageId, to), sql`${blockMoves.blockId} IN ${moved}`)).run();
    tx.update(blockMoves).set({ toPageId: to }).where(and(eq(blockMoves.toPageId, from), sql`${blockMoves.blockId} IN ${moved}`)).run();
    tx.run(sql`INSERT INTO block_moves (from_page_id, block_id, to_page_id) SELECT ${from}, value, ${to} FROM ${moved} WHERE true
      ON CONFLICT (from_page_id, block_id) DO UPDATE SET to_page_id = excluded.to_page_id`);
  });
}

export interface BlockMove {
  blockId: string;
  toPageId: string;
}

/** The moves that go along with one page in a sync, at most: the latest. */
const MOVES_SYNCED = 1000;

/** What is noted for blocks that left these pages for others of the space: what somebody took elsewhere isn't told. */
export function movesFrom(db: Db, pageIds: string[], workspaceId: string): Map<string, BlockMove[]> {
  const out = new Map<string, BlockMove[]>();
  if (!pageIds.length) return out;
  const rows = db
    .select({ from: blockMoves.fromPageId, blockId: blockMoves.blockId, toPageId: blockMoves.toPageId })
    .from(blockMoves)
    .innerJoin(pages, eq(pages.id, blockMoves.toPageId))
    .where(and(inArray(blockMoves.fromPageId, pageIds), eq(pages.workspaceId, workspaceId)))
    .orderBy(desc(sql`${blockMoves}.rowid`))
    .all();
  for (const { from, blockId, toPageId } of rows) {
    const of = out.get(from);
    if (!of) out.set(from, [{ blockId, toPageId }]);
    else if (of.length < MOVES_SYNCED) of.push({ blockId, toPageId });
  }
  return out;
}

/**
 * Notes the moves that came with a page from another Whispmind (sync.ts). The other one may be behind: what is noted here holds, unless the
 * block really is where the other one says, and a block that is still in the page hasn't moved.
 */
export function takeMoves(db: Db, collab: Collab, workspaceId: string, from: string, moves: BlockMove[]): void {
  const noted = new Map(db.select().from(blockMoves).where(eq(blockMoves.fromPageId, from)).all().map((m) => [m.blockId, m.toPageId]));
  const news = moves.slice(0, MOVES_SYNCED).filter(({ blockId, toPageId }) => BLOCK_ID.test(blockId) && toPageId !== from && noted.get(blockId) !== toPageId);
  if (!news.length) return;
  const here = new Set(
    db
      .select({ id: pages.id })
      .from(pages)
      .where(and(eq(pages.workspaceId, workspaceId), sql`${pages.id} IN (SELECT value FROM json_each(${JSON.stringify([from, ...news.map((m) => m.toPageId)])}))`))
      .all()
      .map((p) => p.id),
  );
  if (!here.has(from)) return;
  const held = new Map<string, Set<string>>();
  const holds = (pageId: string, blockId: string) => {
    if (!held.has(pageId)) held.set(pageId, blockIdsIn(readContent(collab, db, pageId)));
    return held.get(pageId)!.has(blockId);
  };
  const gone = new Map<string, string[]>();
  for (const { blockId, toPageId } of news)
    if (here.has(toPageId) && !holds(from, blockId) && (!noted.has(blockId) || holds(toPageId, blockId))) gone.set(toPageId, [...(gone.get(toPageId) ?? []), blockId]);
  for (const [to, ids] of gone) noteMoved(db, ids, from, to);
}

export interface BlockPlace {
  pageId: string;
  blockId: string;
  /** The synced block in that page that shows it. */
  syncedId?: string;
}

/** Of these synced blocks, those that hold a block of this id. Their stored text is looked through in one go: a page may show hundreds. */
const holding = (db: Db, syncedIds: Iterable<string>, blockId: string) =>
  db.all<{ id: string }>(sql`SELECT id FROM pages WHERE id IN (SELECT value FROM json_each(${JSON.stringify([...syncedIds])})) AND instr(content_json, ${`"${blockId}"`})`).map(({ id }) => id);

function blockIn(node: ProseMirrorNode, blockId: string): ProseMirrorNode | undefined {
  if (node.attrs?.blockId === blockId) return node;
  for (const child of node.content ?? []) {
    const found = blockIn(child, blockId);
    if (found) return found;
  }
}

/** placeOf, with the block itself. */
function find(db: Db, collab: Collab, userId: string, pageId: string, blockId: string): { place: BlockPlace; block: ProseMirrorNode } | null {
  if (!BLOCK_ID.test(blockId)) return null;
  const readable = (id: string) => atLeast(getPageRole(db, userId, id), "viewer");
  const within = (id: string) => {
    if (!readable(id)) return null;
    const content = readContent(collab, db, id);
    const own = blockIn(content, blockId);
    if (own) return { place: { pageId: id, blockId }, block: own };
    // Turned into a synced block, it is still there.
    for (const syncedId of holding(db, collect(content, ({ type, attrs }) => type === SYNCED_NODE && attrs?.sourceId), blockId)) {
      const block = readable(syncedId) && blockIn(readContent(collab, db, syncedId), blockId);
      if (block) return { place: { pageId: id, blockId, syncedId }, block };
    }
    return null;
  };
  if (!readable(pageId)) return null;
  const here = within(pageId);
  if (here) return here;
  const noted = db.select({ to: blockMoves.toPageId }).from(blockMoves).where(and(eq(blockMoves.fromPageId, pageId), eq(blockMoves.blockId, blockId))).get();
  return noted ? within(noted.to) : null;
}

/**
 * Where a block is that a link names with its page, for somebody who follows it. Null for whatever they can't read, as for what never
 * was: it isn't told that there is such a block elsewhere.
 */
export const placeOf = (db: Db, collab: Collab, userId: string, pageId: string, blockId: string): BlockPlace | null => find(db, collab, userId, pageId, blockId)?.place ?? null;

const PREVIEW_MAX = 120;

/** What a reference to a block shows to this person: asked anew each time, as a page that holds one only has the ids. Null as for placeOf. */
export function previewOf(db: Db, collab: Collab, userId: string, pageId: string, blockId: string): BlockPreview | null {
  const found = find(db, collab, userId, pageId, blockId);
  const page = found && db.select({ title: pages.title, icon: pages.icon }).from(pages).where(eq(pages.id, found.place.pageId)).get();
  if (!found || !page) return null;
  const text = prosemirrorToText(found.block).replace(/\s+/g, " ").trim();
  return { pageId: found.place.pageId, blockId, pageTitle: page.title, pageIcon: page.icon, text: text.length > PREVIEW_MAX ? `${text.slice(0, PREVIEW_MAX - 1)}…` : text, type: found.block.type };
}

/**
 * Gives linked databases that move to another page the views they had: copies, as the ones there are go by themselves once the block has
 * left (databases.ts), and Undo brings it back with them. `there`: the linked databases that page shows already. Nobody brings what
 * they can't see to other readers: the views of such a database stay, and one with a condition that names such a row.
 */
export function copyLinkedViews(db: Db, userId: string, linkIds: Iterable<string>, from: string, to: string, there: ReadonlySet<string>): void {
  const owned = (pageId: string, linkId: string) => and(eq(databaseViews.ownerPageId, pageId), eq(databaseViews.ownerBlockId, linkId));
  const canRead = canReadAs(db, userId);
  const travels = (view: { databaseId: string; config: unknown }) => {
    try {
      validateIdentityConfig(db, listProperties(db, view.databaseId), view.config as ViewConfig, canRead);
      return canRead(view.databaseId);
    } catch {
      return false;
    }
  };
  db.transaction((tx) => {
    for (const linkId of linkIds) {
      if (there.has(linkId)) continue;
      const views = tx.select().from(databaseViews).where(owned(from, linkId)).all().filter(travels);
      if (!views.length) continue;
      // Left behind there as the block moved away from that page once.
      tx.delete(databaseViews).where(owned(to, linkId)).run();
      tx.insert(databaseViews)
        .values(views.map(({ databaseId, name, type, config, position }) => ({ id: randomUUID(), databaseId, name, type, config, position, ownerPageId: to, ownerBlockId: linkId })))
        .run();
    }
  });
}
