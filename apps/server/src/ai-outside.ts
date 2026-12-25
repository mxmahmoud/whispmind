import { eq, sql } from "drizzle-orm";
import type { AiRunSource, ChangeOrigin } from "@whispmind/shared";
import type { ProseMirrorNode } from "./collab.js";
import type { Db } from "./db/index.js";
import { outsidePages, publicForms } from "./db/schema.js";
import { getChain, type ChainEntry } from "./permissions.js";

/**
 * Which pages, rows and databases hold text that comes from outside: a calendar kept in step or followed by its address, the answers
 * of a public form, a file that was imported, the web, a page a guest may write in, or once could. Whoever wrote it isn't a member, so it may be written to
 * have an assistant do something: a change of an answer that was given such a text is never applied without a look (ai-waits.ts).
 *
 * A page is noted once such a text comes into it, with the way it came, and stays noted: the rows are still there when the calendar is
 * no longer followed, and the words when a page is copied. What stands below a noted page counts too: its path names it. Where a guest or
 * a form may write is looked up as things are now, and noted only for copies, which are no longer where they were written.
 */

/**
 * `synced`, `form`: strangers write rows into this database, or did; a copy of one counts as `form`, as nothing is sent back from it.
 * `copy`: a copy of any other, or a page that has left one above it where this was so (triggers of migration 0083). `answer`: a change of
 * an answer that was given such a text.
 */
export type OutsideWay = "synced" | "form" | "import" | "web" | "routine" | "answer" | "copy";

/** How text from outside came into this very page, as far as it is noted. */
const wayOf = (db: Db, pageId: string): string | null => db.select({ way: outsidePages.way }).from(outsidePages).where(eq(outsidePages.pageId, pageId)).get()?.way ?? null;

/** Notes that these pages, rows or databases hold text from outside. The first way noted stays, but for a calendar, which counts for more (isSynced). */
export function noteOutside(db: Db, pageIds: Iterable<unknown>, way: OutsideWay = "synced") {
  for (const id of new Set(pageIds)) {
    if (typeof id !== "string" || !id) continue;
    const noted = wayOf(db, id);
    if (noted === way || (noted && way !== "synced")) continue;
    // Nothing for one that is gone.
    db.run(sql`INSERT INTO outside_pages (page_id, way) SELECT id, ${way} FROM pages WHERE id = ${id} ON CONFLICT (page_id) DO UPDATE SET way = excluded.way`);
  }
}

/** Notes a database when a change to one of its rows came from a plugin or a form. */
export function noteOrigin(db: Db, databaseId: string, origin: ChangeOrigin) {
  if (origin === "integration") noteOutside(db, [databaseId]);
  if (origin === "form") noteOutside(db, [databaseId], "form");
}

/** Whether a plugin brings rows from outside into this database, or did: it may send what is changed here back. */
export const isSynced = (db: Db, databaseId: string): boolean => wayOf(db, databaseId) === "synced";

/** The databases that the public forms of buttons add rows to. */
function filledByButtons(db: Db): ReadonlySet<string> {
  const found = new Set<string>();
  const links = db.all<{ blockId: string; content: string | null }>(sql`SELECT f.block_id AS blockId, p.content_json AS content FROM ${publicForms} f JOIN pages p ON p.id = f.page_id`);
  for (const { blockId, content } of links) {
    const walk = (node: ProseMirrorNode) => {
      if (node.type === "buttonBlock" && node.attrs?.id === blockId) {
        const steps = (node.attrs.config as { steps?: unknown } | null | undefined)?.steps;
        for (const step of Array.isArray(steps) ? (steps as { type?: unknown; databaseId?: unknown }[]) : []) {
          if (step?.type === "add_row" && typeof step.databaseId === "string") found.add(step.databaseId);
        }
      }
      node.content?.forEach(walk);
    };
    if (content) walk(JSON.parse(content) as ProseMirrorNode);
  }
  return found;
}

/** What is known of the text of single pages, each looked up once: for one answer, or one question asked of many pages. */
export interface OutsideFacts {
  /** Whether strangers write rows into this database: a calendar that is followed, or a public form. Its names they can't write. */
  strangers(page: Pick<ChainEntry, "id" | "kind">): boolean;
  /** Whether it is noted, whatever the way, but for the rows of strangers. */
  noted(pageId: string): boolean;
  /** Whether a guest may write in it by a share of its own, or once could. */
  guest(pageId: string): boolean;
}

export function outsideFacts(db: Db): OutsideFacts {
  const marked = db.$client.prepare("SELECT way FROM outside_pages WHERE page_id = ?").pluck();
  const formed = db.$client.prepare("SELECT 1 FROM database_forms WHERE database_id = ?").pluck();
  const shared = db.$client
    .prepare(
      `SELECT EXISTS (SELECT 1 FROM effective_page_permissions p JOIN users u ON u.id = p.user_id WHERE p.page_id = :page AND p.role IN ('full', 'editor') AND u.role = 'guest')
           OR EXISTS (SELECT 1 FROM past_page_writers WHERE page_id = :page AND guest)`,
    )
    .pluck();
  let buttons: ReadonlySet<string> | null = null;
  return {
    strangers: ({ id, kind }) => {
      if (kind !== "database") return false;
      const way = marked.get(id);
      return way === "synced" || way === "form" || !!formed.get(id) || (buttons ??= filledByButtons(db)).has(id);
    },
    noted: (id) => !["synced", "form", undefined].includes(marked.get(id) as string | undefined),
    guest: (id) => !!shared.get({ page: id }),
  };
}

/**
 * Whether what this page holds, its title or the path it is found at may come from outside: it, or a page above it, is noted, takes
 * answers from people without an account, or may be written in by a guest.
 */
export function isOutside(db: Db, pageId: string, facts = outsideFacts(db)): boolean {
  return getChain(db, pageId).some((page) => page.cut || facts.noted(page.id) || facts.strangers(page) || facts.guest(page.id));
}

/** Notes pages that something was written into which may hold the words of another one, when those come from outside. */
export function carryOutside(db: Db, from: string | null | undefined, to: readonly string[], way: OutsideWay = "routine") {
  if (from && isOutside(db, from)) noteOutside(db, to.filter((id) => !isOutside(db, id)), way);
}

/** Whether something of the web or from outside is among what a run or an answer read. */
export const readsOutside = (db: Db, result: { web?: unknown; outside?: unknown; sources?: unknown } | null | undefined): boolean => {
  const sources = (Array.isArray(result?.sources) ? result.sources : []) as Partial<Pick<AiRunSource, "type" | "id">>[];
  const facts = outsideFacts(db);
  return (
    result?.web === true || result?.outside === true || sources.some((s) => s?.type === "web" || (s?.type !== "help" && typeof s?.id === "string" && isOutside(db, s.id, facts)))
  );
};

/** Copies of pages hold what the pages did: `copies` has the copy of each, `root` is the one the others are below. */
export function noteCopies(db: Db, root: string, copies: ReadonlyMap<string, string>) {
  const facts = outsideFacts(db);
  const kinds = db.all<{ id: string; kind: ChainEntry["kind"] }>(sql`SELECT id, kind FROM pages WHERE id IN (SELECT value FROM json_each(${JSON.stringify([...copies.keys()])}))`);
  noteOutside(db, kinds.filter(facts.strangers).map((page) => copies.get(page.id)), "form");
  const copyOfRoot = copies.get(root);
  // What is above the root isn't above its copy, unless that stands beside it.
  if (copyOfRoot && isOutside(db, root, facts) && !isOutside(db, copyOfRoot, facts)) noteOutside(db, [copyOfRoot], "copy");
  noteOutside(db, kinds.filter((page) => page.id !== root && (facts.noted(page.id) || facts.guest(page.id))).map((page) => copies.get(page.id)), "copy");
}
