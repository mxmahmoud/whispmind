import { randomUUID } from "node:crypto";
import type { FastifyPluginAsync } from "fastify";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  atLeast,
  currentLocale,
  editedSinceTime,
  hasSearchFilters,
  savedSearchInput,
  searchFiltersSchema,
  t,
  type PageKind,
  type SavedSearch,
  type SearchDatabase,
  type SearchFilters,
  type SearchResult,
  updateSavedSearchInput,
} from "@whispmind/shared";
import { HttpError, notFound, parseBody, requireUser } from "../http.js";
import { isTrashed, pageReader, spacesReadBy } from "../permissions.js";
import { leftElsewhere } from "../pages.js";
import { pages, savedSearches, users } from "../db/schema.js";
import type { Db } from "../db/index.js";
import { personFinder } from "../users.js";
import { refreshCellsText } from "../search-index.js";
import { bestOfBoth, fileMatches, openMatches, pageMatches, phraseAsked, readBy, wordAsked, type Match, type OpenMatch } from "../search-matches.js";

const MAX_WORDS = 12;
/** What stands between quotation marks. They open at the beginning of a word only: 27" is a size. Left open, the phrase is still being typed. */
const QUOTED = /(?<=^|[\s([{])["“”„«»]([^"“”„«»]*)(["“”„«»]?)/gu;

const wordsIn = (text: string) =>
  text
    // The vowel signs of Arabic are written inside its words: they part none.
    .split(/[^\p{L}\p{N}\u064b-\u065f\u0670]+/u)
    .filter((w) => /[\p{L}\p{N}]/u.test(w));

/**
 * FTS5 query from what the user typed: every word must appear, the last one may be unfinished. Words between quotation marks must stand
 * together in that order, as they were typed.
 */
export function ftsQuery(input: string, turkish = currentLocale() === "tr"): string | null {
  const text = input.normalize("NFC");
  const asked: { words: string[]; quoted?: boolean; closed?: boolean }[] = [];
  let at = 0;
  for (const m of text.matchAll(QUOTED)) {
    asked.push(...wordsIn(text.slice(at, m.index)).map((w) => ({ words: [w] })), { words: wordsIn(m[1]!), quoted: true, closed: !!m[2] });
    at = m.index + m[0].length;
  }
  asked.push(...wordsIn(text.slice(at)).map((w) => ({ words: [w] })));
  let left = MAX_WORDS;
  const parts = asked.flatMap((part) => {
    const words = part.words.slice(0, left);
    left -= words.length;
    return words.length ? [{ ...part, words }] : [];
  });
  if (!parts.length) return null;
  const terms = parts.map(({ words, quoted, closed }, i) => {
    const unfinished = i === parts.length - 1 && !closed;
    return quoted ? [phraseAsked(words, unfinished)] : wordAsked(words[0]!, { unfinished, turkish });
  });
  // Between brackets, FTS5 wants its AND written out.
  if (terms.some((ways) => ways.length > 1)) return terms.map((ways) => `(${ways.join(" OR ")})`).join(" AND ");
  return terms.join(" ");
}

const MAX_SAVED = 100;
/** How many results may be passed over, to go on behind them: each time they are all looked for again. */
const MAX_OFFSET = 1000;
const MARK = /\u0001/;

/** Reads the filters from the query string; unknown values are refused (400). */
function readFilters(query: Record<string, unknown>): SearchFilters {
  const raw: Record<string, string> = {};
  for (const key of ["workspaceId", "kind", "databaseId", "authorId", "editedSince"] as const) {
    const v = query[key];
    if (typeof v === "string" && v !== "") raw[key] = v;
  }
  return parseBody(searchFiltersSchema, raw);
}

/** SQL conditions for the filters, on pages `p` (and, for files, attachments `a`). */
function conditions(filters: SearchFilters, forFiles: boolean): { where: string; params: unknown[] } {
  const where: string[] = ["p.deleted_at IS NULL"];
  const params: unknown[] = [];
  if (filters.workspaceId) {
    where.push("p.workspace_id = ?");
    params.push(filters.workspaceId);
  }
  if (filters.kind && filters.kind !== "file" && !forFiles) {
    where.push("p.kind = ?");
    params.push(filters.kind);
  }
  if (filters.databaseId) {
    where.push("p.parent_id = ? AND p.kind = 'row'");
    params.push(filters.databaseId);
  }
  if (filters.authorId) {
    where.push(forFiles ? "a.created_by = ?" : "p.created_by = ?");
    params.push(filters.authorId);
  }
  if (filters.editedSince) {
    const since = editedSinceTime(filters.editedSince);
    if (since !== null) {
      where.push(forFiles ? "a.created_at >= ?" : "p.updated_at >= ?");
      params.push(since);
    }
  }
  return { where: where.join(" AND "), params };
}

/** The pages and files that match the words and the filters, best first, in the spaces given: not all of them may be shown. */
function findMatches(db: Db, query: string | null, filters: SearchFilters, spaces: string[]): Generator<Match, void> {
  const list = (forFiles: boolean) => {
    if (!query) return lastChanged(db, filters, spaces, forFiles);
    const filter = hasSearchFilters(filters) ? conditions(filters, forFiles) : undefined;
    return forFiles ? fileMatches(db, query, spaces, { filter }) : pageMatches(db, query, spaces, { filter });
  };
  if (filters.kind === "file") return list(true);
  // Matches in attached files (their name, or the text read from them) lead to the page holding the file.
  return filters.kind ? list(false) : bestOfBoth(list(false), list(true));
}

/** No words, only filters: the pages, or the files, changed last come first. */
function* lastChanged(db: Db, filters: SearchFilters, spaces: string[], forFiles: boolean): Generator<Match, void> {
  const { where, params } = conditions(filters, forFiles);
  // The plus: pages changed at the same moment stay in the order they were made in, not by their space.
  const inSpaces = `+p.workspace_id IN (${spaces.map(() => "?").join(", ")})`;
  yield* db.$client
    .prepare(
      forFiles
        ? `SELECT p.rowid AS page, a.rowid AS at, -a.created_at AS score, 1 AS file
             FROM attachments a JOIN pages p ON p.id = a.page_id
            WHERE ${where} AND ${inSpaces}
            ORDER BY a.created_at DESC`
        : `SELECT p.rowid AS page, p.rowid AS at, -p.updated_at AS score, 0 AS file
             FROM pages p
            WHERE ${where} AND p.template = 0 AND p.kind <> 'block' AND ${inSpaces}
            ORDER BY p.updated_at DESC`,
    )
    .iterate(...params, ...spaces) as Iterable<Match>;
}

/** What is shown of a text that was found. */
type Extract = { titleSnippet?: string; body?: string; cells?: string; snippet?: string; fileId?: string; fileName?: string };

/** What is shown of the results found in pages, or of those found in files, by where their text stands: read once it is known which ones are shown. */
function extracts(db: Db, query: string | null, results: readonly Match[], file: 0 | 1): Map<number, Extract> {
  const at = results.flatMap((r) => (r.file === file ? [r.at] : []));
  if (!at.length) return new Map();
  // The plus: the index is gone through once for all of them, not once for each.
  const pageTexts = query
    ? `SELECT f.rowid AS at, snippet(pages_fts, 1, char(1), char(2), '…', 14) AS titleSnippet, snippet(pages_fts, 2, char(1), char(2), '…', 14) AS body,
              snippet(pages_fts, 3, char(1), char(2), '…', 14) AS cells
         FROM pages_fts f WHERE pages_fts MATCH ? AND +f.rowid IN (SELECT value FROM json_each(?))`
    : `SELECT rowid AS at, substr(coalesce(content_text, ''), 1, 160) AS body, substr(coalesce(cells_text, ''), 1, 160) AS cells
         FROM pages WHERE rowid IN (SELECT value FROM json_each(?))`;
  const fileTexts = query
    ? `SELECT f.rowid AS at, a.id AS fileId, a.filename AS fileName, snippet(attachments_fts, 3, char(1), char(2), '…', 14) AS snippet
         FROM attachments_fts f CROSS JOIN attachments a ON a.id = f.attachment_id WHERE attachments_fts MATCH ? AND +f.rowid IN (SELECT value FROM json_each(?))`
    : `SELECT rowid AS at, id AS fileId, filename AS fileName, '' AS snippet FROM attachments WHERE rowid IN (SELECT value FROM json_each(?))`;
  const found = db.$client.prepare(file ? fileTexts : pageTexts).all(...(query ? [query] : []), JSON.stringify(at)) as ({ at: number } & Extract)[];
  return new Map(found.map((r) => [r.at, r]));
}

/** The extract shown under a result, and where the words were found. */
function describe(r: Extract & { kind: PageKind }): Pick<SearchResult, "snippet" | "match"> {
  if (r.fileId) return { snippet: r.snippet ?? "" };
  const body = r.body ?? "";
  const cells = r.cells ?? "";
  if (MARK.test(body)) return { snippet: body, match: "content" };
  if (MARK.test(cells)) return { snippet: cells, match: "cells" };
  // Found in the title (or no words): a row shows its values, a page the start of its content.
  return { snippet: r.kind === "row" ? cells || body : body || cells, ...(r.titleSnippet && MARK.test(r.titleSnippet) ? { match: "title" as const } : {}) };
}

export const searchRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  // Full-text search over titles, content, values of database rows and attached files, limited to pages the user
  // can read. Filters: workspaceId, kind (page, database, row, file), databaseId, authorId, editedSince.
  // Without words, the filters alone list the most recently changed pages.
  app.get<{ Querystring: Record<string, string | undefined> }>("/", async (req) => {
    const user = requireUser(req);
    const query = ftsQuery(String(req.query.q ?? "").slice(0, 200));
    const filters = readFilters(req.query);
    if (filters.authorId) filters.authorId = personFinder(db, user.id)(filters.authorId);
    if (!query && !hasSearchFilters(filters)) return { results: [] };
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const offset = Math.min(MAX_OFFSET, Math.max(0, Math.floor(Number(req.query.offset)) || 0));
    // Rows changed a moment ago are found at once, without waiting for the background indexer.
    refreshCellsText(db, 2000);
    const reader = pageReader(db, user.id);
    const spaces = spacesReadBy(db, user.id).filter((id) => !filters.workspaceId || id === filters.workspaceId);
    const matches = openMatches(db, findMatches(db, query, filters, spaces), readBy(db, user.id, reader));

    const found: { match: OpenMatch; page: Pick<SearchResult, "id" | "title" | "icon" | "kind" | "path" | "workspaceId" | "databaseId"> }[] = [];
    const seen = new Set<string>();
    for (const match of matches) {
      // Words found in a synced block lead to the page where it lives.
      const leadsTo = match.kind === "block" ? match.parentId : match.id;
      if (!leadsTo || (!match.file && seen.has(leadsTo))) continue;
      // Of a database, its own rows only, as it shows them.
      if (filters.databaseId && leftElsewhere(db, match.id)) continue;
      const chain = reader.chain(leadsTo);
      const roles = isTrashed(chain) ? [] : reader.roles(chain);
      // Whoever reads that page reads the block, unless it is of another space.
      if (!atLeast(roles[0], "viewer") || chain[0]!.kind === "block") continue;
      if (!match.file) seen.add(leadsTo);
      // Where the page sits, as far as the user can see.
      const parents = chain.filter((_, i) => i > 0 && atLeast(roles[i], "viewer"));
      const { id, title, icon, kind, workspaceId, parentId } = chain[0]!;
      const path = parents.map((c) => c.title || t("common.untitled")).reverse();
      const database = kind === "row" && parentId && atLeast(roles[1], "viewer") ? { databaseId: parentId } : {};
      found.push({ match, page: { id, title, icon, kind: kind as SearchResult["kind"], path, workspaceId, ...database } });
      if (found.length >= offset + limit) break;
    }
    found.splice(0, offset);
    const chosen = found.map((f) => f.match);
    const texts = [extracts(db, query, chosen, 0), extracts(db, query, chosen, 1)] as const;
    const writers = new Map(
      db
        .select({ page: pages.id, id: users.id, name: users.name })
        .from(pages)
        .innerJoin(users, eq(users.id, sql`coalesce(${pages.updatedBy}, ${pages.createdBy})`))
        .where(inArray(pages.id, found.map((f) => f.page.id)))
        .all()
        .map(({ page, ...writer }) => [page, writer]),
    );
    const results = found.map(({ match, page }): SearchResult => {
      const text = texts[match.file].get(match.at) ?? {};
      const updatedBy = writers.get(page.id);
      return {
        ...page,
        // Of a block, its text is shown, not its title.
        ...describe({ ...text, ...(match.kind === "block" ? { titleSnippet: undefined } : {}), kind: page.kind }),
        updatedAt: new Date(match.updatedAt).toISOString(),
        ...(updatedBy ? { updatedBy } : {}),
        ...(text.fileId ? { file: { id: text.fileId, name: text.fileName! } } : {}),
      };
    });
    return { results };
  });

  // The databases the user can read, for the database filter.
  app.get("/databases", async (req) => {
    const user = requireUser(req);
    const spaces = spacesReadBy(db, user.id);
    const rows = db.$client
      .prepare(
        `SELECT id, title, icon, workspace_id AS workspaceId FROM pages
          WHERE kind = 'database' AND deleted_at IS NULL AND template = 0 AND workspace_id IN (${spaces.map(() => "?").join(", ")})
          ORDER BY title COLLATE NOCASE, rowid`,
      )
      .all(...spaces) as SearchDatabase[];
    const reader = pageReader(db, user.id);
    const databases = rows.filter((d) => atLeast(reader.role(d.id), "viewer"));
    return { databases: databases.slice(0, 500) };
  });

  // Saved searches: the user's own, by name.
  const toSaved = (r: typeof savedSearches.$inferSelect): SavedSearch => ({
    id: r.id,
    name: r.name,
    query: r.query,
    filters: searchFiltersSchema.catch({}).parse(r.filters),
    createdAt: r.createdAt.toISOString(),
  });

  app.get("/saved", async (req) => {
    const user = requireUser(req);
    const rows = db.select().from(savedSearches).where(eq(savedSearches.userId, user.id)).orderBy(asc(sql`${savedSearches.name} COLLATE NOCASE`)).all();
    return { searches: rows.map(toSaved) };
  });

  app.post("/saved", async (req, reply) => {
    const user = requireUser(req);
    const input = parseBody(savedSearchInput, req.body);
    const count = db.$client.prepare(`SELECT count(*) AS n FROM saved_searches WHERE user_id = ?`).get(user.id) as { n: number };
    // Saving under an existing name replaces that search.
    const existing = db
      .select()
      .from(savedSearches)
      .where(and(eq(savedSearches.userId, user.id), sql`${savedSearches.name} = ${input.name} COLLATE NOCASE`))
      .get();
    if (existing) {
      db.update(savedSearches).set({ name: input.name, query: input.query, filters: input.filters }).where(eq(savedSearches.id, existing.id)).run();
      return toSaved(db.select().from(savedSearches).where(eq(savedSearches.id, existing.id)).get()!);
    }
    if (count.n >= MAX_SAVED) throw new HttpError(400, "too_many_saved_searches", t("search.tooManySaved", { count: MAX_SAVED }));
    const id = randomUUID();
    db.insert(savedSearches).values({ id, userId: user.id, name: input.name, query: input.query, filters: input.filters }).run();
    reply.code(201);
    return toSaved(db.select().from(savedSearches).where(eq(savedSearches.id, id)).get()!);
  });

  app.patch<{ Params: { id: string } }>("/saved/:id", async (req) => {
    const user = requireUser(req);
    const row = db
      .select()
      .from(savedSearches)
      .where(and(eq(savedSearches.id, req.params.id), eq(savedSearches.userId, user.id)))
      .get();
    if (!row) throw notFound();
    const input = parseBody(updateSavedSearchInput, req.body);
    db.update(savedSearches)
      .set({ ...(input.name !== undefined ? { name: input.name } : {}), ...(input.query !== undefined ? { query: input.query } : {}), ...(input.filters !== undefined ? { filters: input.filters } : {}) })
      .where(eq(savedSearches.id, row.id))
      .run();
    return toSaved(db.select().from(savedSearches).where(eq(savedSearches.id, row.id)).get()!);
  });

  app.delete<{ Params: { id: string } }>("/saved/:id", async (req, reply) => {
    const user = requireUser(req);
    const res = db
      .delete(savedSearches)
      .where(and(eq(savedSearches.id, req.params.id), eq(savedSearches.userId, user.id)))
      .run();
    if (!res.changes) throw notFound();
    return reply.code(204).send();
  });
};
