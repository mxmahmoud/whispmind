import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { atLeast, ROUTINE_LIMITS } from "@whispmind/shared";
import { isSample } from "./ai-databases.js";
import type { Db } from "./db/index.js";
import { pages } from "./db/schema.js";
import { inSpaceOf } from "./pages.js";
import { getChain, isTrashed, MAX_PAGES_ABOVE, roleFromChain } from "./permissions.js";

/**
 * What an automation's AI step may read when its author chose pages and databases for it: those, and nothing they lead
 * to. Worked out when the run reads, from the workspace as it is then and with its owner's rights then: a page moved
 * under a chosen one is in, a page moved out isn't, and what the owner can no longer read is only counted. A count is all
 * that is ever said of it: its name may be news to the person who reads the run.
 */

/** The ids an author chose, as a run's request holds them. */
export interface ChosenSources {
  pages: readonly { id: string; subpages: boolean }[];
  databases: readonly { id: string }[];
}

/** The chosen sources as they are now. */
export interface ScopeSet {
  /** The databases to read whole. */
  databases: string[];
  /** The pages to read, each once: those chosen, then the ones under them. */
  pages: string[];
  /** The pages and databases chosen themselves, and the pages chosen with what is under them. */
  chosen: ReadonlySet<string>;
  deep: ReadonlySet<string>;
  /** Chosen sources that can't be read now. */
  skipped: number;
  /** Pages under a chosen one that aren't read, since there are too many. */
  leftOut: number;
}

const NO_PAGES: ReadonlySet<string> = new Set();

/**
 * Whether the person may choose this page (an ordinary one or a row), or this database, for a run to read, and the run
 * still read it: with their rights now, out of the trash, and neither a template nor in one, whose samples would pass for
 * the real thing.
 */
export function isSource(db: Db, userId: string, id: string, kind: "page" | "database"): boolean {
  const chain = getChain(db, id);
  const own = chain[0]?.kind;
  if (kind === "database" ? own !== "database" : own !== "page" && own !== "row") return false;
  return !isTrashed(chain) && atLeast(roleFromChain(db, userId, chain), "viewer") && !isSample(db, chain, NO_PAGES);
}

/**
 * The pages under a page, those nearest to it first and in the order of the sidebar: out of the trash and of the
 * templates, without databases and their rows, which are chosen by themselves. Whoever reads a page reads those under it: they are
 * pages of its own space (see childOf in pages.ts).
 */
function pagesUnder(db: Db, id: string): string[] {
  const under: string[] = [];
  const seen = new Set([id]);
  let level = [id];
  // What is further down than that can't be opened (see isTrashed), and so isn't read either.
  for (let depth = 0; level.length && depth < MAX_PAGES_ABOVE; depth++) {
    const children = new Map<string, string[]>(level.map((parent) => [parent, []]));
    for (let i = 0; i < level.length; i += 500) {
      const found = db
        .select({ id: pages.id, parentId: pages.parentId })
        .from(pages)
        .where(
          and(inArray(pages.parentId, level.slice(i, i + 500)), inSpaceOf(pages.workspaceId, id), eq(pages.kind, "page"), eq(pages.template, false), isNull(pages.deletedAt)),
        )
        .orderBy(asc(pages.position), asc(pages.createdAt))
        .all();
      for (const page of found) {
        if (seen.has(page.id)) continue;
        seen.add(page.id);
        children.get(page.parentId!)!.push(page.id);
      }
    }
    level = [...children.values()].flat();
    under.push(...level);
  }
  return under;
}

/** Whether a synced block was made in this page, also inside another block made there: whoever reads the page reads it. */
export function blockLivesIn(db: Db, blockId: string, pageId: string): boolean {
  return getChain(db, blockId).find((page) => page.kind !== "block")?.id === pageId;
}

/** What the person's choice comes to now. Nothing of a page's text is read for it. */
export function scopeSet(db: Db, userId: string, scope: ChosenSources): ScopeSet {
  const all = { databases: new Set(scope.databases.map((d) => d.id)), pages: new Set(scope.pages.map((p) => p.id)) };
  const databases = [...all.databases].filter((id) => isSource(db, userId, id, "database"));
  const listed = [...all.pages].filter((id) => isSource(db, userId, id, "page"));
  const deep = new Set(scope.pages.filter((p) => p.subpages && listed.includes(p.id)).map((p) => p.id));
  const read = new Set(listed);
  const beyond = new Set<string>();
  for (const id of deep) {
    // The chosen page is one of those counted; a page that is read anyway takes no place.
    let room = ROUTINE_LIMITS.pagesReadPerSource - 1;
    for (const page of pagesUnder(db, id)) {
      if (read.has(page)) continue;
      if (room-- > 0) read.add(page);
      else beyond.add(page);
    }
  }
  return {
    databases,
    pages: [...read],
    chosen: new Set([...databases, ...listed]),
    deep,
    skipped: all.databases.size + all.pages.size - databases.length - listed.length,
    leftOut: [...beyond].filter((id) => !read.has(id)).length,
  };
}

/**
 * Whether a page belongs to what was chosen: a page or a database chosen itself, or a page under one chosen with those
 * under it, through ordinary pages only. A row, and the hidden page of a synced block, belong to what holds them. A
 * database is in only when it was chosen itself, wherever it stands. It says nothing of the person's rights, which are
 * checked beside it.
 */
export function inScope(db: Db, set: ScopeSet, pageId: string): boolean {
  const chain = getChain(db, pageId);
  if (!chain.length || isTrashed(chain) || isSample(db, chain, NO_PAGES)) return false;
  // Rows and blocks count as what holds them, until a chosen page or an ordinary one is met.
  const at = chain.findIndex((page) => set.chosen.has(page.id) || (page.kind !== "row" && page.kind !== "block"));
  if (at < 0) return false;
  if (set.chosen.has(chain[at]!.id)) return true;
  for (const page of chain.slice(at)) {
    if (set.deep.has(page.id)) return true;
    if (page.kind !== "page") return false;
  }
  return false;
}
