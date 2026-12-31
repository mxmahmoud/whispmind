import { randomUUID } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { atLeast, foldText, t, type PublicLinkInfo, type SyncedBlockInfo, type SyncedBlockSummary } from "@whispmind/shared";
import type { Db } from "./db/index.js";
import { pages, users, type publicLinks } from "./db/schema.js";
import { withoutTokenScope } from "./api-tokens.js";
import { editorsOf, getChain, getPageRole, isTrashed, linkReaches, pageReader, readersOf, roleFromChain } from "./permissions.js";
import { listDescendants, nextPosition } from "./pages.js";
import { once } from "./once.js";
import { readContent, writeContent, type Collab, type ProseMirrorNode } from "./collab.js";

/**
 * Synced blocks: the same blocks shown in several pages.
 *
 * The content lives in a hidden page of its own (kind "block"), child of the page where the block was made, so that
 * live editing, history, permissions, the trash and the desktop sync work as for any page. Each page that shows it
 * holds a node `syncedBlock { sourceId }`, whose view edits that hidden page. Reading a copy needs access to the page
 * where the content lives: anyone else sees that it is deleted or not shared with them, and in exports and public pages
 * "No access to this content".
 */
export const SYNCED_NODE = "syncedBlock";

/** Creates the hidden page of a new synced block under `hostId`, with `content` (blocks of the editor's JSON). */
export async function createSyncedBlock(
  collab: Collab,
  db: Db,
  host: { id: string; workspaceId: string },
  userId: string,
  content: ProseMirrorNode[] | undefined,
): Promise<string> {
  const id = randomUUID();
  db.insert(pages)
    .values({
      id,
      workspaceId: host.workspaceId,
      parentId: host.id,
      kind: "block",
      title: "",
      position: nextPosition(db, host.workspaceId, host.id),
      createdBy: userId,
    })
    .run();
  await writeContent(collab, db, id, { type: "doc", content: content?.length ? content : [{ type: "paragraph" }] }, userId);
  return id;
}

/** Whether a node is (or holds) a synced block showing `id`. */
function shows(node: ProseMirrorNode, id: string): boolean {
  if (node.type === SYNCED_NODE && node.attrs?.sourceId === id) return true;
  return (node.content ?? []).some((c) => shows(c, id));
}

/** Pages (live, readable by the user) that show the synced block, most recently edited first. */
export function syncedBlockPages(db: Db, userId: string, id: string, reader = pageReader(db, userId)): SyncedBlockInfo["pages"] {
  // Page ids are unique strings: a quick text search narrows down the pages, then their content is checked.
  const candidates = db
    .select({ id: pages.id, title: pages.title, icon: pages.icon, kind: pages.kind, content: pages.contentJson })
    .from(pages)
    .where(and(isNull(pages.deletedAt), sql`${pages.kind} <> 'block'`, sql`instr(${pages.contentJson}, ${id}) > 0`))
    .orderBy(sql`${pages.updatedAt} desc`)
    .all();
  return candidates
    .filter((p) => p.content && shows(p.content as ProseMirrorNode, id) && atLeast(reader.role(p.id), "viewer"))
    .map((p) => ({ id: p.id, title: p.title, icon: p.icon }));
}

/** What a page showing the synced block needs: its content, where it lives and where else it is shown. Null: no access. */
export function syncedBlockInfo(collab: Collab, db: Db, userId: string, id: string): SyncedBlockInfo | null {
  const chain = getChain(db, id);
  const block = chain[0] ? db.select({ kind: pages.kind, locked: pages.locked }).from(pages).where(eq(pages.id, id)).get() : undefined;
  if (!block || block.kind !== "block" || isTrashed(chain)) return null;
  const role = roleFromChain(db, userId, chain);
  if (!role || !atLeast(role, "viewer")) return null;
  const host = chain[1];
  return {
    id,
    host: host ? { id: host.id, title: host.title, icon: host.icon } : { id, title: "", icon: null },
    role,
    locked: block.locked,
    content: readContent(collab, db, id),
    pages: syncedBlockPages(db, userId, id),
  };
}

/** Synced blocks the user can read, for "/synced": those whose text or host page matches `query`, latest first. */
export function listSyncedBlocks(db: Db, userId: string, query: string, limit = 30): SyncedBlockSummary[] {
  const q = foldText(query.trim());
  const rows = db
    .select({ id: pages.id, text: pages.contentText, updatedAt: pages.updatedAt, parentId: pages.parentId })
    .from(pages)
    .where(and(eq(pages.kind, "block"), isNull(pages.deletedAt)))
    .orderBy(sql`${pages.updatedAt} desc`)
    .limit(2000)
    .all();
  const reader = pageReader(db, userId);
  const out: SyncedBlockSummary[] = [];
  for (const r of rows) {
    const host = reader.chain(r.id)[1];
    if (!host || !atLeast(reader.role(r.id), "viewer")) continue;
    const lines = (r.text ?? "").split("\n").map((line) => line.trim());
    const text = lines.filter(Boolean).join(" · ").replace(/\s+/g, " ");
    if (q && !foldText(text).includes(q) && !foldText(host.title).includes(q)) continue;
    // Never used: an empty block nobody wrote in, left by a "/synced" given up at once.
    if (!text && !syncedBlockPages(db, userId, r.id, reader).length) continue;
    out.push({ id: r.id, host: { id: host.id, title: host.title, icon: host.icon }, preview: text.slice(0, 160), updatedAt: r.updatedAt.toISOString() });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * How much of synced blocks is written out in one page: the nodes they hold, the length of what they hold and the places that
 * show one, those of blocks within blocks included. Without a bound, a few blocks that show one another several times would
 * come to more than the server can hold. The length counts (texts, formulas, drawings, data of plugins), as a single line may
 * be as long as a book, and the places count by themselves, as a block may hold nothing but others. No page that people write
 * gets near it.
 */
const WRITTEN_OUT_MAX = 100_000;
/** So many characters of a block, as it is stored, count as much as one node: about 10 million characters fill the bound. */
const CHARACTERS_PER_NODE = 100;

/** What a synced block holds, and how much its length counts each time it is written out. */
type Held = { nodes: ProseMirrorNode[]; weight: number };

/** Content that goes to people who couldn't open its synced blocks themselves: a public page, a template of the whole server. */
export interface Published {
  /** The page whose content it is. */
  pageId: string;
  /** The blocks that these people get anyway, as they are a part of what is published. */
  anyway: (id: string) => boolean;
}

/** Everyone who may edit the page, or a block on the way: null in the page itself, for one that holds no synced block. */
type Way = bigint | null;

/**
 * Which blocks such people get, and why not the others: this alone decides, for a page and for what Share counts (leftOutOfLink).
 * People are the bits of a number here, so that a way of any length is one.
 */
function publishing(db: Db, anyway: Published["anyway"], canRead: (id: string) => boolean) {
  let next = 1n;
  const bitOf = once((_userId: string) => {
    const bit = next;
    next <<= 1n;
    return bit;
  });
  const together = (people: Iterable<string>) => [...people].reduce((all, id) => all | bitOf(id), 0n);
  const editors = once((id: string) => together(editorsOf(db, id)));
  const readers = once((id: string) => together(readersOf(db, id).accounts));
  return (pageId: string) => ({
    /** Null when they get the block there. Else who can't read it: one of those who may edit the places on the way, or whoever publishes. */
    whyNot: (id: string, way: Way): keyof PublicLinkInfo["leftOut"] | null => {
      if (!anyway(id) && ((way ?? editors(pageId)) & ~readers(id)) !== 0n) return "editors";
      return canRead(id) ? null : "author";
    },
    through: (id: string, way: Way): Way => (way ?? editors(pageId)) | editors(id),
  });
}
type Rule = ReturnType<ReturnType<typeof publishing>>;

/**
 * Content with the synced blocks replaced by their own content (exports, public pages, Markdown through the API).
 * `canRead` says whether the content of a synced block may be shown; the others become a line saying so. It is asked once
 * for each block, however often the page shows it. Past WRITTEN_OUT_MAX every further synced block becomes that line too.
 *
 * With `published`, a block is shown only when everyone who may edit the page, and each block on the way to it, can read it as
 * well. Any of them can put a block there whose id they know: nobody publishes that way what they can't read themselves.
 */
export function inlineSyncedBlocks(db: Db, node: ProseMirrorNode, canRead: (id: string) => boolean, published?: Published): ProseMirrorNode {
  const readable = once(canRead);
  /** What a synced block holds, or null when it isn't there or may not be shown. */
  const contentOf = once((id: string): Held | null => {
    const row = db
      .select({ kind: pages.kind, json: pages.contentJson, length: sql<number | null>`length(${pages.contentJson})` })
      .from(pages)
      .where(eq(pages.id, id))
      .get();
    if (row?.kind !== "block" || !readable(id)) return null;
    return { nodes: (row.json as ProseMirrorNode | null)?.content ?? [], weight: Math.floor((row.length ?? 0) / CHARACTERS_PER_NODE) };
  });
  return node.content ? { ...node, content: writeOut(node.content, contentOf, published && publishing(db, published.anyway, readable)(published.pageId)) } : node;
}

/** What stands in the place of a synced block that is left out. */
const noAccessLine = (): ProseMirrorNode => ({ type: "paragraph", content: [{ type: "text", text: t("synced.noAccess"), marks: [{ type: "italic" }] }] });

/** The ids of the synced blocks that a node shows itself, without those within them. */
function shownIn(node: ProseMirrorNode, out: string[] = []): string[] {
  if (node.type === SYNCED_NODE && typeof node.attrs?.sourceId === "string") out.push(node.attrs.sourceId);
  for (const child of node.content ?? []) shownIn(child, out);
  return out;
}

/**
 * Whether somebody can read, by their rights, every synced block that these pages show, also by way of another one and in the trash.
 * Those that go out `anyway` don't count, nor do those that are gone for good.
 */
export function readsAllShown(db: Db, userId: string | null, pageIds: readonly string[], anyway: (id: string) => boolean): boolean {
  const holding = db
    .select({ json: pages.contentJson })
    .from(pages)
    .where(and(sql`${pages.id} IN (SELECT value FROM json_each(${JSON.stringify(pageIds)}))`, sql`instr(${pages.contentJson}, ${`"${SYNCED_NODE}"`}) > 0`))
    .all();
  const seen = new Set(holding.flatMap(({ json }) => shownIn(json as ProseMirrorNode)));
  // Grows while it is gone through.
  for (const id of seen) {
    const block = db.select({ kind: pages.kind, json: pages.contentJson }).from(pages).where(eq(pages.id, id)).get();
    if (block?.kind !== "block") continue;
    if (!anyway(id) && !(userId && atLeast(getPageRole(db, userId, id, { includeTrashed: true }), "viewer"))) return false;
    if (block.json) for (const inner of shownIn(block.json as ProseMirrorNode)) seen.add(inner);
  }
  return true;
}

/**
 * For the pages of a copy: their content without the synced blocks that somebody may have put there who can't read them, and who
 * can't edit the place the copy goes to (`there`, everyone who may). In the copy nobody would know of that person any more, and
 * once it is published, a block they know only the id of would be too (inlineSyncedBlocks asks who may edit the published page).
 * One that shows another which they can't read is left out as well. But one that is copied `along` with the pages stays, without
 * the other: this is asked of what it holds itself too.
 */
export function syncedBlocksForCopy(
  db: Db,
  along: (id: string) => boolean,
  there: () => ReadonlySet<string>,
): (pageId: string, content: ProseMirrorNode) => ProseMirrorNode {
  let editors: ReadonlySet<string> | undefined;
  const mayEdit = (id: string) => (editors ??= there()).has(id);
  const readers = once((id: string) => readersOf(db, id).accounts);
  /** Who may edit a page, or a block, and not the place of the copy. */
  const outsiders = once((id: string) => new Set([...editorsOf(db, id)].filter((person) => !mayEdit(person))));
  const allIn = (people: ReadonlySet<string>, others: ReadonlySet<string>) => [...people].every((person) => others.has(person));
  /** Whether all outsiders of a page can read a block. */
  const known = (pageId: string, id: string) => allIn(outsiders(pageId), readers(id));
  const shown = once((id: string) => {
    const json = db.select({ json: pages.contentJson }).from(pages).where(eq(pages.id, id)).get()?.json as ProseMirrorNode | null | undefined;
    return json ? shownIn(json) : [];
  });
  return (pageId, content) => {
    if (!shownIn(content).length || !outsiders(pageId).size) return content;
    const stays = once((id: string) => {
      const seen = new Set([id]);
      // Grows while it is gone through.
      for (const one of seen) {
        if (!known(pageId, one)) return false;
        // Its copy loses whatever the outsiders of this page can't read, as they are among its own.
        if (along(one) && allIn(outsiders(pageId), outsiders(one))) continue;
        // Else, as for a subpage shared by itself, its copy may keep it: only what is sure to be left out of that doesn't count.
        for (const inner of shown(one)) if (!along(one) || known(one, inner)) seen.add(inner);
      }
      return true;
    });
    const without = (node: ProseMirrorNode): ProseMirrorNode => {
      if (node.type === SYNCED_NODE && typeof node.attrs?.sourceId === "string" && !stays(node.attrs.sourceId)) return noAccessLine();
      return node.content ? { ...node, content: node.content.map(without) } : node;
    };
    return without(content);
  };
}

/** The nodes of a page, with what its synced blocks hold in their place. `contentOf` gives null for one that is not shown. */
function writeOut(page: ProseMirrorNode[], contentOf: (id: string) => Held | null, rule?: Rule): ProseMirrorNode[] {
  let written = 0;
  // The synced blocks being written out, each within the one before.
  const within = new Set<string>();
  const write = (nodes: ProseMirrorNode[], out: ProseMirrorNode[], way: Way) => {
    for (const node of nodes) {
      if (node.type !== SYNCED_NODE) {
        if (within.size) written++;
        out.push(node.content ? { ...node, content: write(node.content, [], way) } : node);
        continue;
      }
      const id = typeof node.attrs?.sourceId === "string" ? node.attrs.sourceId : null;
      const room = written++ < WRITTEN_OUT_MAX;
      // A synced block that shows itself, deep down, stops there.
      const held = id && room && !within.has(id) && (!rule || !rule.whyNot(id, way)) ? contentOf(id) : null;
      if (!id || !held) {
        out.push(noAccessLine());
        continue;
      }
      written += held.weight;
      within.add(id);
      write(held.nodes, out, rule ? rule.through(id, way) : null);
      within.delete(id);
    }
    return out;
  };
  return write(page, [], null);
}

type Link = typeof publicLinks.$inferSelect;

/**
 * Which blocks the visitors of a public link get with what it publishes, and which ones whoever made it can read, whoever asks. That
 * person must still have their account.
 */
function visitorsOf(db: Db, link: Link) {
  const author = link.createdBy && db.select({ id: users.id }).from(users).where(and(eq(users.id, link.createdBy), eq(users.disabled, false))).get()?.id;
  const anyway = once((id: string) => linkReaches(db, link, id));
  return { anyway, canRead: once((id: string) => anyway(id) || (!!author && atLeast(withoutTokenScope(() => getPageRole(db, author, id)), "viewer"))) };
}

/**
 * A page's content with its synced blocks written out for the visitors of a public link. They are published with the page when their
 * content is part of what the link publishes. One from elsewhere is when whoever made the link can read it, and so can everyone
 * who may edit the page or a block on the way to it: someone who can edit the page can't publish content they can't see.
 */
export function publicContent(db: Db, link: Link, pageId: string, content: ProseMirrorNode): ProseMirrorNode {
  const { anyway, canRead } = visitorsOf(db, link);
  return inlineSyncedBlocks(db, content, canRead, { pageId, anyway });
}

/**
 * How many synced blocks the visitors of a public link don't see, and why, for whoever shares the page: each once for every page that
 * shows it. The same rule decides as for the page itself (publishing), but nothing is written out: a site may have thousands of
 * pages. After WRITTEN_OUT_MAX showings the rest isn't counted.
 */
export function leftOutOfLink(db: Db, link: Link): PublicLinkInfo["leftOut"] {
  const { anyway, canRead } = visitorsOf(db, link);
  const rules = publishing(db, anyway, canRead);
  const shownBy = (id: string) => {
    const json = db.select({ json: pages.contentJson }).from(pages).where(eq(pages.id, id)).get()?.json as ProseMirrorNode | null | undefined;
    return [...new Set(json ? shownIn(json) : [])];
  };
  const shownByBlock = once(shownBy);
  // One that is gone, or in the trash with the page it lives in, isn't left out: there is nothing to show.
  const isThere = once((id: string) => {
    const chain = getChain(db, id);
    return chain[0]?.kind === "block" && !isTrashed(chain);
  });
  const below = listDescendants(db, link.pageId).filter((page) => page.kind !== "block");
  // Visitors of a database don't get its row templates, nor what is below them.
  const templates = new Set(below.filter((page) => page.kind === "row" && page.template).map(({ id }) => id));
  const holding = db
    .select({ id: pages.id })
    .from(pages)
    .where(and(sql`${pages.id} IN (SELECT value FROM json_each(${JSON.stringify([link.pageId, ...below.map(({ id }) => id)])}))`, sql`instr(${pages.contentJson}, ${`"${SYNCED_NODE}"`}) > 0`))
    .all();
  const found = { author: 0, editors: 0 };
  let steps = 0;
  for (const { id: pageId } of holding) {
    const chain = getChain(db, pageId);
    if (chain.some(({ id }) => templates.has(id)) || !linkReaches(db, link, pageId, chain)) continue;
    const rule = rules(pageId);
    const leftOut = new Map<string, keyof typeof found>();
    // The decision goes by the block and the way alone, so each such pair is looked at once: that also ends a circle.
    const looked = new Set<string>();
    const next: { id: string; way: Way }[] = shownBy(pageId).map((id) => ({ id, way: null }));
    steps += next.length;
    for (let at = next.pop(); at && steps < WRITTEN_OUT_MAX; at = next.pop()) {
      const { id, way } = at;
      if (looked.has(`${id} ${way}`) || !isThere(id)) continue;
      looked.add(`${id} ${way}`);
      const why = rule.whyNot(id, way);
      if (why) {
        leftOut.set(id, why);
        continue;
      }
      const further = rule.through(id, way);
      for (const inner of shownByBlock(id)) next.push({ id: inner, way: further });
      steps += shownByBlock(id).length;
    }
    for (const why of leftOut.values()) found[why]++;
    if (steps >= WRITTEN_OUT_MAX) break;
  }
  return found;
}

/** Whether the user can read a synced block's content (live, and shared with them). */
export const canReadSynced = (db: Db, userId: string) => (id: string) => atLeast(getPageRole(db, userId, id), "viewer");
