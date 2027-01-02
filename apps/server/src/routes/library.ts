import type { FastifyPluginAsync } from "fastify";
import { inArray } from "drizzle-orm";
import { graphTagKey, type GraphTagProperty, type LibraryPage, type PageGraph } from "@whispmind/shared";
import type { Db } from "../db/index.js";
import { databaseProperties, pages, users, workspaces } from "../db/schema.js";
import { requireUser } from "../http.js";
import { scopeAllows } from "../api-tokens.js";
import { getChain, isTrashed, memberWorkspaceIds, sharedPageIdsOf } from "../permissions.js";
import { getPageMeta, leftElsewhere, listDescendants, listWorkspacePages, inTree, inTreeOrRow, toSummary, type PageMeta } from "../pages.js";
import { homePageOf } from "../home.js";
import type { ProseMirrorNode } from "../collab.js";

/**
 * Every page and database the user can read, outside the trash: those of their spaces, and those shared with them
 * (with their subpages). Their own home page is left out, as in the sidebar. With `rows`, database rows are there too.
 */
export function readablePages(db: Db, userId: string, opts: { rows?: boolean } = {}): PageMeta[] {
  const keep = opts.rows ? inTreeOrRow : inTree;
  const byId = new Map<string, PageMeta>();
  for (const id of memberWorkspaceIds(db, userId)) for (const p of listWorkspacePages(db, id, opts)) byId.set(p.id, p);
  for (const pageId of sharedPageIdsOf(db, userId)) {
    if (byId.has(pageId) || isTrashed(getChain(db, pageId))) continue;
    const root = getPageMeta(db, pageId);
    if (!root) continue;
    if (keep(root)) byId.set(root.id, root);
    for (const d of listDescendants(db, pageId).filter(keep)) byId.set(d.id, d);
  }
  const home = homePageOf(db, userId);
  if (home) byId.delete(home);
  // With a personal token: its spaces only.
  return [...byId.values()].filter((p) => scopeAllows(p.workspaceId));
}

const PAGE_HREF = /\/page\/([0-9a-f-]{36})/g;

/** The pages a page's content links to or mentions. */
function linkedIds(node: ProseMirrorNode, found = new Set<string>()): Set<string> {
  if (["pageLink", "pageMention", "blockMention"].includes(node.type) && typeof node.attrs?.pageId === "string") found.add(node.attrs.pageId);
  for (const m of node.marks ?? []) {
    if (m.type === "link" && typeof m.attrs?.href === "string") for (const [, id] of m.attrs.href.matchAll(PAGE_HREF)) found.add(id!);
  }
  for (const c of node.content ?? []) linkedIds(c, found);
  return found;
}

/** The columns of the databases in the graph that matter to it: relations, and those holding tags. */
function graphProperties(db: Db, list: PageMeta[]) {
  const databaseIds = [...new Set(list.filter((p) => p.kind === "database").map((p) => p.id))];
  /** By the id of a relation column: its database, and the one it leads to. */
  const relations = new Map<string, { from: string; to: unknown }>();
  const tags: GraphTagProperty[] = [];
  const titles = new Map(list.map((p) => [p.id, p.title]));
  for (let i = 0; i < databaseIds.length; i += 500) {
    for (const p of db
      .select()
      .from(databaseProperties)
      .where(inArray(databaseProperties.databaseId, databaseIds.slice(i, i + 500)))
      .orderBy(databaseProperties.position)
      .all()) {
      if (p.type === "relation") relations.set(p.id, { from: p.databaseId, to: p.config.databaseId });
      if (p.type !== "select" && p.type !== "multi_select") continue;
      const options = Array.isArray(p.config.options) ? (p.config.options as { id?: unknown; name?: unknown; color?: unknown }[]) : [];
      const valid = options.filter((o) => typeof o.id === "string" && typeof o.name === "string");
      if (!valid.length) continue;
      tags.push({
        databaseId: p.databaseId,
        databaseTitle: titles.get(p.databaseId) ?? "",
        propertyId: p.id,
        propertyName: p.name,
        options: valid.map((o) => ({ key: graphTagKey(p.id, o.id as string), name: o.name as string, color: typeof o.color === "string" ? o.color : "gray" })),
      });
    }
  }
  return { relations, tags };
}

/**
 * The rows' tags (their select and multi-select options), and the links between rows that a relation cell joins.
 * A two-way relation is kept once, and a row already linked to another (by a mention in its content) isn't linked
 * to it twice.
 */
function rowLinksAndTags(
  db: Db,
  list: PageMeta[],
  byId: Map<string, PageMeta>,
  seen: Set<string>,
  links: PageGraph["links"],
  properties: ReturnType<typeof graphProperties>,
) {
  const tagsOf = new Map<string, string[]>();
  const rowIds = list.filter((p) => p.kind === "row").map((p) => p.id);
  const tagProps = new Map(properties.tags.map((p) => [p.propertyId, p.databaseId]));
  if (!rowIds.length || (!properties.relations.size && !tagProps.size)) return tagsOf;
  // A row that an earlier version left in a database of another space is none of its rows: neither the cells it has from there count, which
  // stay stored even once that database has let go of it, nor does a relation to that database lead to it.
  const mayBeIn = (row: PageMeta, database: unknown) =>
    typeof database !== "string" || byId.get(database)?.workspaceId === row.workspaceId || (row.parentId === database && !leftElsewhere(db, row.id));
  for (let i = 0; i < rowIds.length; i += 500) {
    const rows = db
      .select({ id: pages.id, props: pages.props })
      .from(pages)
      .where(inArray(pages.id, rowIds.slice(i, i + 500)))
      .all();
    for (const row of rows) {
      const from = byId.get(row.id)!;
      for (const [propId, value] of Object.entries(row.props ?? {})) {
        const tagsIn = tagProps.get(propId);
        if (tagsIn) {
          if (!mayBeIn(from, tagsIn)) continue;
          const chosen = (Array.isArray(value) ? value : [value]).filter((v): v is string => typeof v === "string");
          if (chosen.length) tagsOf.set(row.id, [...(tagsOf.get(row.id) ?? []), ...chosen.map((o) => graphTagKey(propId, o))]);
          continue;
        }
        const relation = properties.relations.get(propId);
        if (!relation || !Array.isArray(value) || !mayBeIn(from, relation.from)) continue;
        for (const target of value) {
          const to = typeof target === "string" && target !== row.id ? byId.get(target) : undefined;
          if (!to || !mayBeIn(to, relation.to)) continue;
          if (seen.has(`${row.id} ${target}`) || seen.has(`${target} ${row.id}`)) continue;
          seen.add(`${row.id} ${target}`);
          links.push({ source: row.id, target, kind: "link" });
        }
      }
    }
  }
  return tagsOf;
}

/** "All pages" and the graph of the links between them. */
export const libraryRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  app.get("/all", async (req) => {
    const user = requireUser(req);
    const list = readablePages(db, user.id);
    const byId = new Map(list.map((p) => [p.id, p]));
    const spaceIds = [...new Set(list.map((p) => p.workspaceId))];
    const spaces = new Map(
      (spaceIds.length ? db.select().from(workspaces).where(inArray(workspaces.id, spaceIds)).all() : []).map((w) => [
        w.id,
        w.kind === "personal" ? null : w.name,
      ]),
    );
    const authorIds = [...new Set(list.map((p) => p.createdBy).filter((id): id is string => !!id))];
    const authors = new Map(
      (authorIds.length ? db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, authorIds)).all() : []).map((u) => [u.id, u.name]),
    );
    const pathOf = (p: PageMeta) => {
      const path: string[] = [];
      // Each page once, also where pages are stored in a circle, and none of another space (see permissions.ts).
      const met = new Set([p.id]);
      for (
        let parent = p.parentId ? byId.get(p.parentId) : undefined;
        parent && parent.workspaceId === p.workspaceId && path.length < 50 && !met.has(parent.id);
        parent = parent.parentId ? byId.get(parent.parentId) : undefined
      ) {
        met.add(parent.id);
        path.unshift(parent.title);
      }
      return path;
    };
    const result: LibraryPage[] = list.map((p) => ({
      ...toSummary(p),
      workspaceName: spaces.get(p.workspaceId) ?? null,
      path: pathOf(p),
      createdByName: p.createdBy ? (authors.get(p.createdBy) ?? null) : null,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    }));
    result.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return { pages: result };
  });

  app.get<{ Querystring: { rows?: string } }>("/graph", async (req) => {
    const user = requireUser(req);
    // Database rows are left out unless asked for: a database can have hundreds of them.
    const withRows = req.query.rows === "1" || req.query.rows === "true";
    // What is being typed is saved first, so that its links are there.
    await app.collab.flushPendingStores();
    const list = readablePages(db, user.id, { rows: withRows });
    const byId = new Map(list.map((p) => [p.id, p]));
    const links: PageGraph["links"] = [];
    const seen = new Set<string>();
    for (const p of list) {
      const parent = p.parentId ? byId.get(p.parentId) : undefined;
      if (!p.parentId || !parent) continue;
      // None to what an earlier version left below a page of another space.
      if (parent.workspaceId !== p.workspaceId && leftElsewhere(db, p.id)) continue;
      links.push({ source: p.parentId, target: p.id, kind: "child" });
      seen.add(`${p.parentId} ${p.id}`);
    }
    // Contents are read in batches, not all at once.
    const all = [...byId.keys()];
    for (let i = 0; i < all.length; i += 500) {
      const rows = db
        .select({ id: pages.id, content: pages.contentJson })
        .from(pages)
        .where(inArray(pages.id, all.slice(i, i + 500)))
        .all();
      for (const row of rows) {
        if (!row.content) continue;
        for (const target of linkedIds(row.content as ProseMirrorNode)) {
          // A subpage's link in its parent is already its "child" line.
          if (target === row.id || !byId.has(target) || seen.has(`${row.id} ${target}`)) continue;
          seen.add(`${row.id} ${target}`);
          links.push({ source: row.id, target, kind: "link" });
        }
      }
    }
    // The tags are offered even without rows: choosing one shows them.
    const properties = graphProperties(db, list);
    const tagsOf = withRows ? rowLinksAndTags(db, list, byId, seen, links, properties) : new Map<string, string[]>();
    const graph: PageGraph = {
      nodes: list.map((p) => {
        const tags = tagsOf.get(p.id);
        return { id: p.id, title: p.title, icon: p.icon, kind: p.kind, workspaceId: p.workspaceId, ...(tags ? { tags } : {}) };
      }),
      links,
      tags: properties.tags,
    };
    return graph;
  });
};
