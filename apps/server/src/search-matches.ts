import { atLeast, type PageKind } from "@whispmind/shared";
import type { Db } from "./db/index.js";
import { sharedPageIdsOf, type PageReader } from "./permissions.js";

/**
 * Reads the search index for somebody: the best matches among the pages that they may open, however many others match better. The index
 * knows nothing of rights or of the trash, so its matches are gone through one after the other, best first, until whoever asks has
 * enough. There is no bound but the end of the index: with one, pages that somebody may not see would keep theirs from being found, and
 * so tell of themselves.
 *
 * What is passed over is passed over cheaply, as a word may be in most pages of a server. A match is a few numbers, found in indexes
 * only (which space a page is in, what is below another one); the pages themselves, with their long texts, are read for those that may
 * be shown, and for a few others.
 */

/** A match, before anything is known of its page. */
export interface Match {
  /** The rowid of the page. */
  page: number;
  /** Where the text that holds the words stands in its index: what an extract of it is asked for by. */
  at: number;
  /** The lower, the better. */
  score: number;
  /** 1 for the text of an attached file, 0 for that of the page itself. */
  file: 0 | 1;
}

/** More conditions on the matches, for the page `p` (and, for files, the attachment `a`). */
export interface MatchFilter {
  where: string;
  params: unknown[];
}

const marks = (values: readonly unknown[]) => values.map(() => "?").join(", ");

/** Whether the page `k` is in one of these spaces. The index is named, or the page would be read for it. */
const inSpaces = (spaces: readonly string[]) =>
  `EXISTS (SELECT 1 FROM pages home INDEXED BY pages_workspace_idx WHERE home.workspace_id IN (${marks(spaces)}) AND home.rowid = k.rowid)`;

/** The matches of an FTS5 query among the pages, joined to the page `k` without reading it. */
const PAGES_FOUND = "pages_fts f CROSS JOIN pages_fts_rows r ON r.id = f.rowid CROSS JOIN pages k ON k.id = r.page_id";

/**
 * The pages of these spaces that match an FTS5 query, best first and, among equals, in the order of the index. `weights`: what a word
 * counts in the title, in the text and in the cells.
 */
export function* pageMatches(db: Db, query: string, spaces: readonly string[], opts: { weights?: readonly [number, number, number]; filter?: MatchFilter } = {}): Generator<Match, void> {
  const { weights = [8, 1, 2], filter } = opts;
  // Sorted by the index itself ("rank"): a page is only looked up once its turn comes.
  yield* db.$client
    .prepare(
      `SELECT k.rowid AS page, f.rowid AS at, f.rank AS score, 0 AS file
         FROM ${PAGES_FOUND} ${filter ? `CROSS JOIN pages p ON p.rowid = k.rowid AND ${filter.where}` : ""}
        WHERE pages_fts MATCH ? AND f.rank MATCH 'bm25(0, ${weights.join(", ")})' AND ${inSpaces(spaces)}
        ORDER BY f.rank`,
    )
    .iterate(...(filter?.params ?? []), query, ...spaces) as Iterable<Match>;
}

/** The same for the names and the texts of attached files: matches of the page that holds the file. */
export function* fileMatches(db: Db, query: string, spaces: readonly string[], { filter }: { filter?: MatchFilter } = {}): Generator<Match, void> {
  yield* db.$client
    .prepare(
      `SELECT k.rowid AS page, f.rowid AS at, f.rank AS score, 1 AS file
         FROM attachments_fts f CROSS JOIN attachments a ON a.id = f.attachment_id CROSS JOIN pages k ON k.id = a.page_id
              ${filter ? `CROSS JOIN pages p ON p.rowid = k.rowid AND ${filter.where}` : ""}
        WHERE attachments_fts MATCH ? AND f.rank MATCH 'bm25(0, 0, 4, 1)' AND ${inSpaces(spaces)}
        ORDER BY f.rank`,
    )
    .iterate(...(filter?.params ?? []), query, ...spaces) as Iterable<Match>;
}

/** Whether more than `most` pages match an FTS5 query: of all pages, or of those of these spaces. */
export function matchesMoreThan(db: Db, query: string, most: number, spaces?: readonly string[]): boolean {
  const found = spaces ? `${PAGES_FOUND} WHERE pages_fts MATCH ? AND ${inSpaces(spaces)}` : "pages_fts WHERE pages_fts MATCH ?";
  const count = db.$client.prepare(`SELECT count(*) FROM (SELECT 1 FROM ${found} LIMIT ${most + 1})`).pluck();
  return (count.get(query, ...(spaces ?? [])) as number) > most;
}

/** Two lists of matches as one, best first; between equals, those of the first list. */
export function* bestOfBoth(a: Generator<Match, void>, b: Generator<Match, void>): Generator<Match, void> {
  try {
    let [x, y] = [a.next(), b.next()];
    while (!x.done || !y.done) {
      if (!x.done && (y.done || x.value.score <= y.value.score)) {
        yield x.value;
        x = a.next();
      } else if (!y.done) {
        yield y.value;
        y = b.next();
      }
    }
  } finally {
    // Whoever has enough stops here. Nothing can be written to the database before both statements are closed.
    a.return();
    b.return();
  }
}

/** Which pages may be shown. */
export interface Opens {
  /** Whether this page may be. What is right below one that may not be may not be either, unless it is one of `anyway`. */
  opens(pageId: string): boolean;
  /** Pages that may be shown below others that may not: those shared themselves. */
  anyway: readonly string[];
}

/** The pages that a person may read, out of the trash. */
export const readBy = (db: Db, userId: string, reader: PageReader): Opens => ({
  opens: (id) => atLeast(reader.role(id), "viewer"),
  anyway: sharedPageIdsOf(db, userId),
});

/** A match in a page that may be shown. */
export interface OpenMatch extends Match {
  id: string;
  parentId: string | null;
  kind: PageKind;
  title: string;
  icon: string | null;
  template: 0 | 1;
  updatedAt: number;
}

/** After how many pages that may not be shown right below the same one the others there are passed over unread. */
const CLOSED_BELOW = 20;

/** Of these matches, in their order, those in pages that may be shown. */
export function* openMatches(db: Db, matches: Iterable<Match>, { opens, anyway }: Opens): Generator<OpenMatch, void> {
  const client = db.$client;
  const read = client.prepare<[number], Omit<OpenMatch, keyof Match> & { deletedAt: number | null }>(
    `SELECT id, parent_id AS parentId, kind, title, icon, template, updated_at AS updatedAt, deleted_at AS deletedAt FROM pages WHERE rowid = ?`,
  );
  // What is below a page is of its own space (see permissions.ts).
  const below = client
    .prepare<[string], number>(
      `SELECT p.rowid FROM pages up CROSS JOIN pages p ON p.parent_id = up.id
        WHERE up.id = ? AND EXISTS (SELECT 1 FROM pages home INDEXED BY pages_workspace_idx WHERE home.workspace_id = up.workspace_id AND home.rowid = p.rowid)`,
    )
    .pluck();
  const closed = new Set<number>();
  const refused = new Map<string, number>();
  let open: Set<number> | undefined;
  for (const match of matches) {
    if (closed.has(match.page)) continue;
    const found = read.get(match.page);
    if (!found || found.deletedAt !== null) continue;
    const { deletedAt: _, ...page } = found;
    if (opens(page.id)) {
      yield { ...match, ...page };
      continue;
    }
    if (page.parentId === null) continue;
    const times = (refused.get(page.parentId) ?? 0) + 1;
    refused.set(page.parentId, times);
    if (times !== CLOSED_BELOW || opens(page.parentId)) continue;
    // A database in the trash, mostly, or one that isn't shared: thousands of rows may still come.
    open ??= new Set(client.prepare<[string], number>("SELECT rowid FROM pages WHERE id IN (SELECT value FROM json_each(?))").pluck().all(JSON.stringify(anyway)));
    for (const rowid of below.all(page.parentId)) if (!open.has(rowid)) closed.add(rowid);
  }
}
