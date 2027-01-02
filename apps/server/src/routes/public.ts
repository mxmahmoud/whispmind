import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import { attachments, pages, publicLinks } from "../db/schema.js";
import { sendAttachment } from "../attachments.js";
import { prosemirrorToText, type ProseMirrorNode } from "../collab.js";
import { HttpError, notFound, parseBody } from "../http.js";
import { verifyPassword } from "../auth/password.js";
import { isExpired, requireOpen, setUnlockCookie, tooManyAttempts, unlockLimiter } from "../public-access.js";
import { getChain, isTrashed, linkReaches } from "../permissions.js";
import { withoutDeadLines } from "../dead-lines.js";
import { publicContent } from "../synced-blocks.js";
import { getPageMeta, leftElsewhere, listDescendants, inTree, toSummary } from "../pages.js";
import { enrichRows, listProperties, listViews, loadDatabase, rowPageCover, toRow } from "../databases.js";
import {
  BUTTON_LABEL_MAX,
  BUTTON_LAYOUTS,
  calendarSources,
  hasRelationIdentityFilters,
  publicLinkUnlockInput,
  SITE_SEARCH_LIMIT,
  t,
  type DatabaseProperty,
  type PublicSiteSearchResult,
} from "@whispmind/shared";
import { isSite, siteView } from "../sites.js";
import { openMatches, pageMatches, type OpenMatch } from "../search-matches.js";
import { ftsQuery } from "./search.js";

/** Read-only access through a public link. No account needed. */
export const publicRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;

  const find = (token: string) => {
    const link = db.select().from(publicLinks).where(eq(publicLinks.token, token)).get();
    if (!link || isTrashed(getChain(db, link.pageId))) throw notFound();
    return link;
  };

  /** The link, once it is known to be open to this visitor: not expired, and its password typed if it has one. */
  const resolve = (req: FastifyRequest<{ Params: { token: string } }>, reply: FastifyReply) => {
    const link = find(req.params.token);
    requireOpen(app, req, reply, "page", link);
    return link;
  };

  const attempts = unlockLimiter();

  // The visitor types the link's password; the right one is remembered by a cookie for this link only.
  app.post<{ Params: { token: string } }>("/:token/unlock", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (req, reply) => {
    const link = find(req.params.token);
    const { password } = parseBody(publicLinkUnlockInput, req.body);
    if (isExpired(link)) return requireOpen(app, req, reply, "page", link);
    if (!link.passwordHash) return { ok: true };
    if (!attempts(link.token)) throw tooManyAttempts();
    if (!(await verifyPassword(link.passwordHash, password))) throw new HttpError(403, "bad_password", t("public.badPassword"));
    setUnlockCookie(app, reply, "page", link);
    return { ok: true };
  });

  /** Whether the page is reachable through this link: the same test as for who reads what a step writes (readersOf). */
  const inScope = (link: typeof publicLinks.$inferSelect, pageId: string) => linkReaches(db, link, pageId);

  /**
   * Whether the link led to a page until that went to the trash: its name was published, and may stay where it stands in a sentence. Not
   * where it was there before the link was made: no visitor has ever seen its name.
   */
  const inTrashOf = (link: typeof publicLinks.$inferSelect, pageId: string) => {
    const chain = getChain(db, pageId);
    const since = link.createdAt.getTime();
    return isTrashed(chain) && chain.every((c) => c.deletedAt === null || c.deletedAt >= since) && linkReaches(db, link, pageId, chain.map((c) => ({ ...c, deletedAt: null })));
  };

  /** What the visitors of a link get of stored content (see sanitize), without the lines that only lead to a page that is gone. */
  const published = (link: typeof publicLinks.$inferSelect, content: ProseMirrorNode, untitled?: string) => sanitize(link, withoutDeadLines(db, content), untitled);

  /**
   * Makes stored content safe to publish: links to pages outside the link's scope lose their title,
   * and files are served through the public link instead of the private API. `untitled`: what such a link says instead.
   */
  const sanitize = (link: typeof publicLinks.$inferSelect, node: ProseMirrorNode, untitled = t("page.private")): ProseMirrorNode => {
    const out: ProseMirrorNode = { ...node };
    const attrs = node.attrs ? { ...node.attrs } : undefined;
    if (attrs && node.type === "databaseBlock" && (typeof attrs.pageId !== "string" || !inScope(link, attrs.pageId))) attrs.pageId = null;
    // Calendars only show the databases the link already publishes.
    if (attrs && node.type === "calendarBlock") attrs.sources = calendarSources(attrs.sources).filter((s) => inScope(link, s.databaseId));
    if (attrs && (node.type === "pageLink" || node.type === "pageMention")) {
      const pageId = typeof attrs.pageId === "string" ? attrs.pageId : null;
      if (!pageId || !inScope(link, pageId)) {
        if (pageId && inTrashOf(link, pageId)) return { type: "text", text: String(attrs.title || t("common.untitled")) };
        attrs.pageId = null;
        attrs.title = untitled;
      }
    }
    // Leads only within what the link publishes, and shows nothing of the block.
    if (attrs && node.type === "blockMention" && (typeof attrs.pageId !== "string" || !inScope(link, attrs.pageId))) Object.assign(attrs, { target: null, pageId: null });
    if (attrs && node.type === "buttonBlock") attrs.config = publicButton(attrs.config);
    // Who set a reminder, and when, is nobody else's business.
    if (attrs && node.type === "dateMention") Object.assign(attrs, { reminder: null, remindAt: null, remindUser: null });
    // A carousel's images are served through the link too; database widgets show nothing.
    if (attrs && node.type === "imageCarousel" && Array.isArray(attrs.images))
      attrs.images = attrs.images.map((src) =>
        typeof src === "string" ? src.replace(/^\/api\/attachments\/([0-9a-f-]{36})/, `/api/public/${link.token}/attachments/$1`) : src,
      );
    if (attrs && "databaseId" in attrs) Object.assign(attrs, { databaseId: null, viewId: null, ...("rowId" in attrs ? { rowId: null } : {}) });
    if (attrs) {
      // Nor who wrote a block last, and when.
      for (const key of ["editedBy", "editedByName", "editedAt"]) delete attrs[key];
      for (const key of ["src", "url"]) {
        const value = attrs[key];
        const m = typeof value === "string" ? /^\/api\/attachments\/([0-9a-f-]{36})/.exec(value) : null;
        if (m) attrs[key] = `/api/public/${link.token}/attachments/${m[1]}`;
      }
      out.attrs = attrs;
    }
    if (node.content) out.content = node.content.map((c) => sanitize(link, c, untitled));
    return out;
  };

  /**
   * What visitors get of a button in a page: its label and where it stands. What it does (databases, webhooks) is not published: it shows
   * without it, and does nothing. A page can hold anything as settings, so only a text and a known position are passed on.
   */
  const publicButton = (config: unknown) => {
    const { label, layout } = Object(config) as { label?: unknown; layout?: unknown };
    const known = BUTTON_LAYOUTS.find((l) => l === layout);
    return { label: typeof label === "string" ? label.slice(0, BUTTON_LABEL_MAX) : "", steps: [], form: null, ...(known ? { layout: known } : {}) };
  };

  // Button columns are published without what they do, and all of them without what they are for: a note among those who edit.
  const publicProperty = (p: DatabaseProperty): DatabaseProperty =>
    p.config.button || p.config.description ? { ...p, config: { ...p.config, button: undefined, description: undefined } } : p;
  const publicProperties = (properties: DatabaseProperty[]) => properties.map(publicProperty);
  /** What the rollups compute: columns too, of other databases. */
  const publicTargets = (targets: Record<string, DatabaseProperty | null>) => Object.fromEntries(Object.entries(targets).map(([id, target]) => [id, target && publicProperty(target)]));

  /**
   * The properties a row's public page publishes: those its page shows. A property set to "Always hide" on the pages
   * of its rows is left out with its value, and a page that hides its properties publishes none (visitors get no "N more
   * properties" to open). Those set to "Hide when empty" have no value to leave out.
   */
  const publicRow = (link: typeof publicLinks.$inferSelect, p: typeof pages.$inferSelect, databaseId: string) => {
    if (p.propertiesDisplay === "hidden") return null;
    const all = listProperties(db, databaseId);
    const data = toRow(p, all);
    // Computed with every property: a formula or rollup shown may read one that is not.
    const { related, rollupTargets } = enrichRows(db, all, [data], (id) => inScope(link, id));
    const properties = all.filter((prop) => prop.type === "title" || prop.config.pageVisibility !== "hide");
    const shown = new Set(properties.map((prop) => prop.id));
    const relatedIds = new Set(properties.flatMap((prop) => (prop.type === "relation" ? ((data.values[prop.id] as string[] | null) ?? []) : [])));
    return {
      properties: publicProperties(properties),
      values: Object.fromEntries(Object.entries(data.values).filter(([id]) => shown.has(id))),
      related: Object.fromEntries(Object.entries(related).filter(([id]) => relatedIds.has(id))),
      rollupTargets: publicTargets(Object.fromEntries(Object.entries(rollupTargets).filter(([id]) => shown.has(id)))),
    };
  };

  const publicPage = (link: typeof publicLinks.$inferSelect, p: typeof pages.$inferSelect) => {
    // Of a row left in a database of another space, not even the names of that one's columns are said.
    const row = p.kind === "row" && p.parentId && !leftElsewhere(db, p.id) ? publicRow(link, p, p.parentId) : null;
    // A cover from a column is a value of that column: only where the page publishes it.
    const column = row && rowPageCover(db, p);
    const fromColumn = column && row.properties.some((prop) => prop.id === column.property.id) ? column.cover : null;
    return {
      ...toSummary(p),
      updatedAt: p.updatedAt.toISOString(),
      description: p.description,
      fullWidth: p.fullWidth,
      compact: p.compact,
      font: p.font ?? null,
      propertiesDisplay: p.propertiesDisplay ?? null,
      cover: (fromColumn ?? p.cover)?.replace(/^\/api\/attachments\//, `/api/public/${link.token}/attachments/`) ?? null,
      coverPosition: p.coverPosition,
      coverCredit: fromColumn ? null : (p.coverCredit ?? null),
      content: p.contentJson ? published(link, publicContent(db, link, p.id, p.contentJson as ProseMirrorNode)) : null,
      row,
    };
  };

  app.get<{ Params: { token: string } }>("/:token", async (req, reply) => {
    const link = resolve(req, reply);
    const root = getPageMeta(db, link.pageId)!;
    const subpages = link.includeSubpages ? listDescendants(db, root.id).filter(inTree).map(toSummary) : [];
    return { root: { ...toSummary(root), parentId: null }, pages: subpages, site: siteView(db, link, root.title) };
  });

  // What visitors get of the pages that a search looks at, read as the server's index reads them (migration 0038).
  const shown = new Database(":memory:");
  shown.exec("CREATE VIRTUAL TABLE shown USING fts5(title, body, tokenize = 'unicode61 remove_diacritics 2')");
  app.addHook("onClose", async () => void shown.close());
  const addShown = shown.prepare("INSERT INTO shown (rowid, title, body) VALUES (?, ?, ?)");
  const clearShown = shown.prepare("DELETE FROM shown");
  const findShown = shown.prepare<[string, number], { row: number; body: string | null }>(
    "SELECT rowid AS row, snippet(shown, 1, char(1), char(2), '…', 14) AS body FROM shown WHERE shown MATCH ? ORDER BY bm25(shown, 8, 1) LIMIT ?",
  );

  // Pages of a site that one search reads at most: each is read whole.
  const MOST_LOOKED_AT = 300;

  // The search box of a mini-site: titles and text of the pages it publishes (not the values of database rows,
  // which may name people), best first. The index also has the titles of private pages that a page links to: it only says
  // where to look, and what is found and shown comes from what visitors get of these pages.
  app.get<{ Params: { token: string }; Querystring: { q?: string } }>("/:token/search", async (req, reply) => {
    const link = resolve(req, reply);
    if (!isSite(db, link)) throw notFound();
    const query = ftsQuery(String(req.query.q ?? "").slice(0, 200));
    if (!query) return { results: [] };
    // Below the page of the link, in its space, or not at all.
    const { workspaceId } = getPageMeta(db, link.pageId)!;
    const matches = openMatches(db, pageMatches(db, `{title body} : (${query})`, [workspaceId], { weights: [8, 1, 0] }), {
      opens: (id) => inScope(link, id),
      anyway: [link.pageId],
    });
    const found: OpenMatch[] = [];
    const search = () => findShown.all(query, SITE_SEARCH_LIMIT);
    try {
      for (const r of matches) {
        if (r.template || r.kind === "block") continue;
        const content = db.select({ json: pages.contentJson }).from(pages).where(eq(pages.id, r.id)).get()?.json as ProseMirrorNode | null | undefined;
        addShown.run(found.push(r) - 1, r.title, content ? prosemirrorToText(published(link, content, "")).trim() : "");
        // Enough of them: the others have less to do with these words.
        if (found.length === MOST_LOOKED_AT || (found.length % SITE_SEARCH_LIMIT === 0 && search().length === SITE_SEARCH_LIMIT)) break;
      }
      const results = search().map(({ row, body }): PublicSiteSearchResult => {
        const { id, title, icon, kind } = found[row]!;
        return { id, title, icon, kind, snippet: body ?? "" };
      });
      return { results };
    } finally {
      clearShown.run();
    }
  });

  app.get<{ Params: { token: string; pageId: string } }>("/:token/pages/:pageId", async (req, reply) => {
    const link = resolve(req, reply);
    if (!inScope(link, req.params.pageId)) throw notFound();
    const page = db.select().from(pages).where(eq(pages.id, req.params.pageId)).get();
    // The hidden page of a synced block is no page of its own: visitors get it where a page shows it, by the rule for that place.
    if (!page || page.kind === "block") throw notFound();
    return { page: publicPage(link, page) };
  });

  // Read-only database. Names of people are not published.
  // `page` and `block`: shown in a linked view, with that block's views (the database's own until it has some).
  app.get<{ Params: { token: string; id: string }; Querystring: { page?: string; block?: string } }>("/:token/databases/:id", async (req, reply) => {
    const link = resolve(req, reply);
    if (!inScope(link, req.params.id)) throw notFound();
    const meta = getPageMeta(db, req.params.id);
    if (!meta || meta.kind !== "database") throw notFound();
    let views = listViews(db, meta.id);
    if (req.query.page && req.query.block && inScope(link, req.query.page)) {
      const own = listViews(db, meta.id, { pageId: req.query.page, blockId: req.query.block });
      if (own.length) views = own;
    }
    const data = loadDatabase(db, meta, "viewer", (id) => inScope(link, id), undefined, views);
    if (views.some(v => hasRelationIdentityFilters(v.config))) reply.header("cache-control", "private, no-store");
    return { database: { ...data, properties: publicProperties(data.properties), rollupTargets: publicTargets(data.rollupTargets), people: {}, templates: [], defaultTemplateId: null } };
  });

  app.get<{ Params: { token: string; id: string } }>("/:token/attachments/:id", async (req, reply) => {
    const link = resolve(req, reply);
    const a = db.select().from(attachments).where(eq(attachments.id, req.params.id)).get();
    if (!a || !inScope(link, a.pageId)) throw notFound();
    return sendAttachment(reply, app.config.dataDir, a, false, req.headers.range);
  });
};
