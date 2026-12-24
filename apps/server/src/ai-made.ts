import { createHash } from "node:crypto";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { atLeast, t, type AiAddedKind, type AiStays } from "@whispmind/shared";
import { readContent, type Collab, type ProseMirrorNode } from "./collab.js";
import type { Db, DbLike } from "./db/index.js";
import { aiMadePages, attachments, comments, commentThreads, pages, pageSnapshots, pdfHighlights } from "./db/schema.js";
import { getChain, getPageRole, isTrashed } from "./permissions.js";

/**
 * Pages and rows the assistant made for a person, and what others did to them since. Undoing such a change moves them to the trash, with
 * all that is in and below them: not once somebody else has worked on them (ai-undo.ts).
 *
 * Each is noted as it was made, for as long as it can be undone. Whether somebody else has written in it since is noted by a trigger on
 * `pages.updated_by`, which every change of cells or text writes, and by what follows for the changes that name nobody there. Who
 * only opened a page may have had their editor give its blocks names: so what it holds is compared as well.
 */

/** Names an open editor gives to blocks by itself. */
const OWN_NAMES = ["blockId", "id"];

/** A block as its content goes: without what has no value, and without the names an editor gave it since (`against` has none). */
export function plainBlock(node: ProseMirrorNode, against: ProseMirrorNode | undefined): unknown {
  const attrs = Object.entries(node.attrs ?? {})
    .filter(([key, value]) => value !== null && value !== undefined && !(OWN_NAMES.includes(key) && !against?.attrs?.[key]))
    .sort(([a], [b]) => (a < b ? -1 : 1));
  const { type, text, marks } = node as ProseMirrorNode & { text?: string; marks?: { type: string; attrs?: Record<string, unknown> }[] };
  return {
    type,
    attrs,
    text: text ?? null,
    marks: (marks ?? []).map((m) => [m.type, Object.entries(m.attrs ?? {}).filter(([, v]) => v !== null && v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1))]),
    content: (node.content ?? []).map((child, i) => plainBlock(child, against?.content?.[i])),
  };
}

const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("base64url").slice(0, 22);

/** The text of a page as it reads: an empty line at its end, which editors add, makes no difference. */
function bodyOf(content: ProseMirrorNode | null | undefined): string {
  const blocks = [...(content?.content ?? [])];
  while (blocks.length && blocks.at(-1)!.type === "paragraph" && !blocks.at(-1)!.content?.length) blocks.pop();
  return hash(blocks.map((block) => plainBlock(block, undefined)));
}
const cellsOf = ({ title, props }: { title: string; props: Record<string, unknown> | null }): string =>
  hash([title, Object.entries(props ?? {}).filter(([, v]) => v !== null && v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1))]);

/** A page with all that is below it, without what is in the trash by itself. */
function treeOf(db: Db, pageId: string) {
  const ids = db.all<{ id: string }>(sql`
    WITH RECURSIVE below(id) AS (
      SELECT ${pageId}
      UNION
      SELECT p.id FROM pages p JOIN below ON p.parent_id = below.id JOIN pages up ON up.id = below.id
       WHERE p.deleted_at IS NULL AND p.workspace_id = up.workspace_id
    )
    SELECT id FROM below`);
  return db
    .select({
      id: pages.id,
      kind: pages.kind,
      title: pages.title,
      props: pages.props,
      template: pages.template,
      createdBy: pages.createdBy,
      updatedBy: pages.updatedBy,
      updatedAt: pages.updatedAt,
      position: pages.position,
      parentId: pages.parentId,
    })
    .from(pages)
    .where(sql`${pages.id} IN (SELECT value FROM json_each(${JSON.stringify(ids.map(({ id }) => id))}))`)
    .all();
}

/** Notes pages and rows as the assistant has just made them for this person, with all that came with them. */
export function noteMade(db: Db, collab: Collab, userId: string, pageIds: readonly string[]) {
  for (const root of pageIds) {
    for (const page of treeOf(db, root)) {
      const body = page.kind === "database" ? "" : bodyOf(readContent(collab, db, page.id));
      db.insert(aiMadePages).values({ pageId: page.id, userId, cells: cellsOf(page), body }).onConflictDoNothing().run();
    }
  }
}

/** Notes that these people wrote in a page, where `updated_by` names none or only one of them. Null: somebody, nobody knows who. */
export function noteHands(db: DbLike, pageId: string, userIds: Iterable<string | null>) {
  for (const userId of userIds) {
    db.run(sql`UPDATE ai_made_pages SET touched = 1 WHERE page_id = ${pageId} AND touched = 0 AND user_id IS NOT ${userId}`);
  }
}

const isTouched = (db: DbLike, pageId: string) => db.select({ touched: aiMadePages.touched }).from(aiMadePages).where(eq(aiMadePages.pageId, pageId)).get()?.touched ?? null;

/** Makes a change that a routine is behind, which is no work of the person whose rights it has: it doesn't count as theirs. */
export function byRoutine<T>(db: DbLike, pageId: string, change: () => T): T {
  const before = isTouched(db, pageId);
  const done = change();
  if (before === false && isTouched(db, pageId)) {
    const page = db.select({ title: pages.title, props: pages.props }).from(pages).where(eq(pages.id, pageId)).get();
    db.update(aiMadePages).set({ touched: false, ...(page ? { cells: cellsOf(page) } : {}) }).where(eq(aiMadePages.pageId, pageId)).run();
  }
  return done;
}

/** Forgets pages made before then: they can't be undone any more. */
export const forgetMade = (db: Db, before: Date) => void db.delete(aiMadePages).where(lt(aiMadePages.createdAt, before)).run();

/** Titles named at most. */
const NAMED = 20;

/**
 * A page or row that the assistant made for this person, with what others did to it and below it since; `added` is empty when that is
 * nothing. Null when it is gone, in the trash, or out of their reach.
 */
export function staysOf(db: Db, collab: Collab, userId: string, pageId: string): AiStays | null {
  const chain = getChain(db, pageId);
  const role = !isTrashed(chain) && getPageRole(db, userId, pageId);
  const [root] = chain;
  if (!root || !role || (root.kind !== "page" && root.kind !== "row")) return null;
  const tree = treeOf(db, pageId);
  const ids = tree.map((page) => page.id);
  const made = new Map(
    db.select().from(aiMadePages).where(and(eq(aiMadePages.userId, userId), sql`${aiMadePages.pageId} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`)).all().map((one) => [one.pageId, one]),
  );
  const list = sql`(SELECT value FROM json_each(${JSON.stringify(ids)}))`;
  /** Whether somebody else wrote in a page that wasn't noted as made: by who wrote last, and by those its versions name. */
  const byOthers = (page: (typeof tree)[number]): boolean =>
    (page.updatedBy !== null && page.updatedBy !== userId) ||
    collab.editorsOf(page.id).some((id) => id !== userId) ||
    db
      .select({ authors: pageSnapshots.authors })
      .from(pageSnapshots)
      .where(eq(pageSnapshots.pageId, page.id))
      .all()
      .some(({ authors }) => authors.some((id) => id !== userId));

  const added = new Set<AiAddedKind>();
  for (const page of tree) {
    const noted = made.get(page.id);
    const top = page.id === pageId;
    if (!top && page.createdBy !== userId) added.add(page.kind === "block" ? "text" : "pages");
    else if (noted) {
      if (!noted.touched && !collab.editorsOf(page.id).some((id) => id !== userId)) continue;
      if (noted.cells !== cellsOf(page)) added.add("cells");
      if (page.kind !== "database" && noted.body !== bodyOf(readContent(collab, db, page.id))) added.add("text");
    } else if (byOthers(page)) added.add(top ? "text" : "pages");
  }
  const said = db
    .select({ id: comments.id, authorId: comments.authorId, at: comments.syncClock })
    .from(comments)
    .innerJoin(commentThreads, eq(commentThreads.id, comments.threadId))
    .where(sql`${commentThreads.pageId} IN ${list}`)
    .all();
  const files = db.select({ id: attachments.id, by: attachments.createdBy }).from(attachments).where(sql`${attachments.pageId} IN ${list}`).all();
  const marked = files.length
    ? db.select({ id: pdfHighlights.id, by: pdfHighlights.createdBy }).from(pdfHighlights).where(inArray(pdfHighlights.attachmentId, files.map((file) => file.id).slice(0, 500))).all()
    : [];
  if (said.some((one) => one.authorId !== userId) || marked.some((one) => one.by !== userId)) added.add("comments");
  if (files.some((file) => file.by !== userId)) added.add("files");

  const below = tree.filter((page) => page.id !== pageId && page.kind !== "block" && !page.template).sort((a, b) => a.position - b.position);
  const database = root.kind === "row" && root.parentId;
  return {
    id: pageId,
    kind: root.kind,
    title: titleIn(root.title),
    added: (["cells", "text", "comments", "files", "pages"] as const).filter((kind) => added.has(kind)),
    pages: below.slice(0, NAMED).map((page) => titleIn(page.title)),
    more: Math.max(0, below.length - NAMED),
    // As in the app: a row by an editor of its database, a page by who has full access to it.
    mayTrash: database ? atLeast(getPageRole(db, userId, database), "editor") : role === "full",
    revision: hash([tree.map((page) => [page.id, page.updatedAt.getTime()]).sort(([a], [b]) => (a! < b! ? -1 : 1)), said.map((one) => [one.id, one.at]), files.map((file) => file.id), marked.map((one) => one.id)]),
  };
}

/** A title on one line, as it is named. */
export const titleIn = (title: string): string => title.replace(/\s+/g, " ").trim().slice(0, 100) || t("common.untitled");
