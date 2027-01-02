import { redactRequestUrl, uploadRoutes } from "./upload-urls.js";
import { databaseTransferRoutes, redactDownloadUrl } from "./database-transfer.js";
import { BulkLifecycle } from "./bulk-lifecycle.js";
import { bulkReceiptAdminRoutes } from "./routes/bulk-receipts.js";
import { createSearchIndexer } from "./search-index.js";
import fs from "node:fs";
import path from "node:path";
import { Transform } from "node:stream";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import multipart from "@fastify/multipart";
import websocket from "@fastify/websocket";
import { createCollab, registerCollabRoute, type Collab } from "./collab.js";
import { syncMentions } from "./mentions.js";
import { attachmentRoutes } from "./routes/attachments.js";
import { pdfRoutes } from "./routes/pdf.js";
import { coverRoutes } from "./routes/covers.js";
import { weatherRoutes } from "./routes/weather.js";
import { createWeather, type Weather, type WeatherEndpoints } from "./weather.js";
import { createCoverSearch, NO_PRIVATE, type AllowPrivate, type CoverEndpoints, type CoverSearch } from "./covers.js";
import { databaseRoutes } from "./routes/databases.js";
import { bulkReceiptStatusRoutes } from "./routes/bulk-receipt-status.js";
import { cleanOrphanFiles } from "./attachments.js";
import { configureFileStore, fileStore } from "./files.js";
import { DEFAULT_TRUST_PROXY, type Config } from "./config.js";
import type { Db } from "./db/index.js";
import { findSessionUser, LEGACY_SESSION_COOKIE, SESSION_COOKIE } from "./auth/sessions.js";
import { HttpError, isDryRun, notFound, routedPath, unauthorized, withoutWords } from "./http.js";
import { guestForbidden, guestPluginForbidden, guestRefused, guestsAllowed, isGuest } from "./guests.js";
import { withRequestLocale } from "./i18n.js";
import { RELEASES_URL, t } from "@whispmind/shared";
import type { UserRow } from "./users.js";
import { setupRoutes } from "./routes/setup.js";
import { desktopRoutes } from "./routes/desktop.js";
import { deviceWidgetRoutes } from "./routes/device-widgets.js";
import { syncRoutes } from "./routes/sync.js";
import { authRoutes } from "./routes/auth.js";
import { signInRoutes } from "./routes/sign-ins.js";
import { groupAdminRoutes, groupRoutes } from "./routes/groups.js";
import { twoFactorRoutes } from "./routes/two-factor.js";
import { passkeyRoutes } from "./routes/passkeys.js";
import { favoriteRoutes } from "./routes/favorites.js";
import { calendarFeedRoutes, icalRoutes } from "./routes/calendar.js";
import { homeRoutes } from "./routes/home.js";
import { inboxRoutes } from "./routes/inbox.js";
import { journalRoutes } from "./routes/journal.js";
import { adminRoutes } from "./routes/admin.js";
import { invitationRoutes } from "./routes/invitations.js";
import { workspaceRoutes } from "./routes/workspaces.js";
import { pageRoutes } from "./routes/pages.js";
import { trashRoutes } from "./routes/trash.js";
import { ownWordsRoutes } from "./routes/own-words.js";
import { linkedDatabaseViewRoutes } from "./routes/linked-database-views.js";
import { dashboardWidgetRoutes } from "./routes/dashboard-widgets.js";
import { mapBlockRoutes } from "./routes/map-blocks.js";
import { dashboardLayoutRoutes } from "./routes/dashboard-layout.js";
import { commentRoutes } from "./routes/comments.js";
import { syncedBlockRoutes } from "./routes/synced-blocks.js";
import { blockLinkRoutes } from "./routes/block-links.js";
import { automationRoutes } from "./routes/automations.js";
import { createAutomations, type Automations } from "./automations.js";
import { proposalCheck } from "./ai-proposals.js";
import { createAiRecipes } from "./ai-recipes.js";
import { createAiRuns, type AiRuns } from "./ai-runs.js";
import { tellAnswer, watchAiRuns } from "./ai-run-log.js";
import { createRecurrences, type Recurrences } from "./recurrences.js";
import { recurrenceRoutes } from "./routes/recurrences.js";
import { createBackups, type Backups } from "./backups.js";
import { backupRoutes } from "./routes/backups.js";
import { mailRoutes, passwordResetRoutes } from "./routes/mail.js";
import { createMailer, type Mailer, type MailSender } from "./mail.js";
import { createSso, SCIM_PATH, type Sso } from "./sso.js";
import { ssoAdminRoutes, ssoLoginRoutes } from "./routes/sso.js";
import { scimRoutes } from "./routes/scim.js";
import { createUpdates, type Updates } from "./updates.js";
import { updateRoutes } from "./routes/updates.js";
import { whatsNewRoutes } from "./routes/whats-new.js";
import { createLiveEvents, liveEventRoutes, type LiveEvents } from "./events.js";
import { createLiveSessions, type LiveSessions } from "./live-sessions.js";
import { iconRoutes } from "./routes/icons.js";
import { libraryRoutes } from "./routes/library.js";
import { userRoutes } from "./routes/users.js";
import { publicRoutes } from "./routes/public.js";
import { pluginAdminRoutes, pluginRoutes } from "./routes/plugins.js";
import { exportRoutes } from "./routes/export.js";
import { fileImportRoutes } from "./routes/import-files.js";
import { notionRoutes } from "./routes/notion.js";
import { searchRoutes } from "./routes/search.js";
import { taskRoutes } from "./routes/tasks.js";
import { createTaskIndexer } from "./tasks.js";
import { builtinPluginsDir, PluginManager } from "./plugins.js";
import { createExtractor, type Extractor } from "./extract.js";
import { createNotifier, type Notifier, type PushSender } from "./reminders.js";
import { reminderRoutes } from "./routes/reminders.js";
import { apiTokenRoutes } from "./routes/api-tokens.js";
import { auditRoutes } from "./routes/audit.js";
import { aiAdminRoutes, aiRoutes } from "./routes/ai.js";
import { aiProposalRoutes } from "./routes/ai-proposals.js";
import { oauthDiscoveryRoutes, oauthRoutes } from "./routes/oauth.js";
import { appDocuments } from "./app-documents.js";
import { mcpRoutes } from "./mcp.js";
import { rateLimiter } from "./rate-limiter.js";
import { pageSectionRoutes } from "./routes/page-sections.js";
import { pageBlockRoutes } from "./routes/page-blocks.js";
import { ACT_AS_HEADER, AGENT_HEADER, ASSISTANT_AGENT, INTERNAL_HEADER, INTERNAL_SECRET, isInternal, withAgent } from "./internal.js";
import { originHeader } from "./origin.js";
import { publicLinks, users } from "./db/schema.js";
import { eq } from "drizzle-orm";
import { buttonRoutes, publicFormRoutes } from "./routes/buttons.js";
import { databaseFormRoutes, publicDatabaseFormRoutes } from "./routes/database-forms.js";
import { settingsRoutes } from "./routes/settings.js";
import { brandingRoutes } from "./routes/branding.js";
import { fontRoutes } from "./routes/fonts.js";
import { themeRoutes } from "./routes/themes.js";
import { galleryRoutes } from "./routes/gallery.js";
import { getInstanceSettings, loadAppName, watchInstanceSettings } from "./settings.js";
import { brandIndexHtml, brandManifest, getBranding, logoType } from "./branding.js";
import { domainUrl, previewTags, siteForHost, sitePageHtml } from "./sites.js";
import { agentAction, findTokenUser, recordActivity, tokenRefusal, withTokenScope, type TokenScope } from "./api-tokens.js";

declare module "fastify" {
  interface FastifyInstance {
    db: Db;
    bulkLifecycle: BulkLifecycle | null;
    config: Config;
    collab: Collab;
    plugins: PluginManager;
    extractor: Extractor;
    notifier: Notifier;
    automations: Automations;
    /** AI runs: a model's work in steps on the server (ai-runs.ts). */
    aiRuns: AiRuns;
    recurrences: Recurrences;
    backups: Backups;
    mailer: Mailer;
    sso: Sso;
    updates: Updates;
    liveEvents: LiveEvents;
    /** Ends the open editors and event streams of a sign-in that ended (live-sessions.ts). */
    liveSessions: LiveSessions;
    coverSearch: CoverSearch;
    weather: Weather;
    /** Whether a cover or image download may reach this address of the server's own network: never, outside tests. */
    allowTestOrigin: AllowPrivate;
  }
  interface FastifyRequest {
    user: UserRow | null;
    tokenScope: TokenScope | null;
    /** The session cookie's token, when it is what signed `user` in: null with an API token, or for the server's own requests. */
    sessionToken: string | null;
    /** What a route wants done once its answer has gone out, or can't any more: the client may be gone by then. */
    afterReply: (() => void)[] | null;
    /** Set by a route as soon as it has made pages go: everybody's editors are closed after its answer, also if that is an error. */
    pagesGone: boolean;
    /** The page or database that the request changed, for the activity of an app or agent, where neither its address nor its answer names it. */
    changedPage: string | null;
  }
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
/** The route that serves plugins' own routes (routes/plugins.ts). */
const PLUGIN_ROUTES = "/api/plugins/:id/*";
// Called by apps from anywhere, without cookies: no cross-site check.
const APP_ENDPOINTS = /^\/api\/oauth\/(token|register|revoke)$/;
/**
 * What was typed, which may be somebody's name or address, stands in the address of a search. Browsers write addresses and
 * answers to their own cache on the disk, unless told not to. The copies for offline use are the service worker's
 * (apps/web/public/sw.js), which keeps none of these either.
 */
const SEARCHES =
  /^\/api\/(search|covers\/search|users\/lookup|synced-blocks|weather\/places|admin\/audit(\/export)?|public\/[^/]+\/search|plugins\/[^/]+\/(search|reverse))\/?$/;

/**
 * What the interface may load. Scripts: this server only (the app and its plugins). Images, media, frames and
 * requests: anywhere over http(s), since pages embed videos, maps and pictures from other sites.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https: http:",
  "media-src 'self' data: blob: https: http:",
  "font-src 'self' data:",
  "connect-src 'self' https: wss: ws:",
  "frame-src https: http:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
];

/**
 * The longest body that is read of somebody who isn't signed in. It is read as a whole before a route asks who sent it: a hundred of
 * 5 MB at once would take all the memory of a small server.
 */
const STRANGERS_BODY = 256 * 1024;
/** Where strangers may send something of their own, which may just be too long: public forms, and the public routes of plugins. */
const OPEN_TO_STRANGERS = /^\/api\/(forms|database-forms|plugins)\//;

/** The AI assistant, as the logs name it to this user, on a change it suggested (internal.ts); null on any other request. */
const assistantName = (req: FastifyRequest): string | null =>
  isInternal(req.headers) && req.headers[AGENT_HEADER] === ASSISTANT_AGENT ? withRequestLocale(req, () => t("ai.assistant")) : null;

/** Requests a personal token can make per minute. */
const TOKEN_REQUESTS_PER_MINUTE = Number(process.env.API_RATE_LIMIT ?? 300);

export async function buildApp(opts: {
  db: Db;
  config: Config;
  logger?: boolean;
  pushSender?: PushSender;
  mailSender?: MailSender;
  bulkLifecycle?: BulkLifecycle | null;
  /** Stand-ins of the photo libraries, in tests. */
  coverEndpoints?: Partial<CoverEndpoints>;
  /**
   * Tests only: origins ("http://127.0.0.1:1234") of stand-in servers on this computer that cover searches, image
   * downloads and weather requests may reach, on any port. index.ts never sets it, so a running server never downloads
   * from its own network.
   */
  testPrivateOrigins?: readonly string[];
  /** Stand-ins of Open-Meteo, in tests. */
  weatherEndpoints?: Partial<WeatherEndpoints>;
}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger
      ? { serializers: { req: (req) => ({ method: req.method, url: withoutWords(redactDownloadUrl(redactRequestUrl(req.url))), host: req.host, remoteAddress: req.ip, remotePort: req.socket?.remotePort }) } }
      : false,
    trustProxy: opts.config.trustProxy ?? DEFAULT_TRUST_PROXY,
    bodyLimit: 5 * 1024 * 1024,
  });
  app.decorate("db", opts.db);
  // Receipt failures affect bulk admission/maintenance, not native application startup.
  const lifecycle = (() => {
    if (opts.bulkLifecycle !== undefined) return opts.bulkLifecycle;
    try {
      return new BulkLifecycle(opts.db, opts.config.bulkRetentionDays, opts.config.bulkMaintenance);
    } catch (err) {
      app.log.error({ err }, "Bulk receipt initialization failed; new bulk admission disabled");
      return null;
    }
  })();
  app.decorate("bulkLifecycle", lifecycle);
  if (lifecycle) {
    const timer = setInterval(() => {
      try { lifecycle.checkpoint(); } catch { app.log.warn("Bulk receipt checkpoint failed"); }
    }, 60_000).unref();
    app.addHook("onClose", async () => { clearInterval(timer); lifecycle.close(); });
  }
  // Texts say the name administrators gave the app ("Administration › Branding").
  loadAppName(opts.db);
  app.decorate("config", opts.config);
  // Attached files: the data folder, or a bucket when FILES_S3_BUCKET is set.
  configureFileStore(opts.config.dataDir, opts.config.files ?? null);
  const collab = createCollab(opts.db, app.log);
  app.decorate("collab", collab);
  // It throws when the mentions can't be written: the save then does this part again.
  collab.storeHooks.onStored = (pageId, json, writers) => syncMentions(app, pageId, json, writers);
  app.addHook("onClose", async () => {
    // Started before the others and waited for after them: a page that can't be stored now isn't tried again later.
    const stored = collab.flushPendingStores();
    collab.stopRetrying();
    collab.closeConnections();
    await stored;
  });
  app.decorateRequest("user", null);
  app.decorateRequest("tokenScope", null);
  app.decorateRequest("sessionToken", null);
  app.decorateRequest("afterReply", null);
  app.decorateRequest("pagesGone", false);
  app.decorateRequest("changedPage", null);
  const tokenLimiter = rateLimiter(TOKEN_REQUESTS_PER_MINUTE);
  // Reads the text of attached files in the background, for search.
  const extractor = createExtractor(opts.db, opts.config.dataDir, app.log);
  app.decorate("extractor", extractor);
  app.addHook("onReady", async () => extractor.wake());
  app.addHook("onClose", async () => extractor.stop());
  // Indexes the values of database rows for search, as rows and columns change.
  const searchIndexer = createSearchIndexer(opts.db, app.log);
  app.addHook("onReady", async () => searchIndexer.wake());
  app.addHook("onClose", async () => searchIndexer.stop());
  // Reads the to-dos of pages for "Tasks", as their content changes.
  const taskIndexer = createTaskIndexer(opts.db, app.log);
  app.addHook("onReady", async () => taskIndexer.wake());
  app.addHook("onClose", async () => taskIndexer.stop());
  // Sends reminders to the devices of their users as they fall due.
  // E-mail, once administrators set a provider.
  const mailer = createMailer({ db: opts.db, appSecret: opts.config.appSecret, appUrl: opts.config.appUrl, log: app.log, sender: opts.mailSender });
  app.decorate("mailer", mailer);
  const testOrigins = new Set((opts.testPrivateOrigins ?? []).map((o) => new URL(o).origin));
  const allowTestOrigin: AllowPrivate = testOrigins.size ? (url) => testOrigins.has(url.origin) : NO_PRIVATE;
  app.decorate("allowTestOrigin", allowTestOrigin);
  app.decorate("coverSearch", createCoverSearch({ db: opts.db, appSecret: opts.config.appSecret, endpoints: opts.coverEndpoints, allowPrivate: allowTestOrigin, log: app.log }));
  // The weather widget's forecasts, once administrators turn it on.
  app.decorate("weather", createWeather({ endpoints: opts.weatherEndpoints, allowPrivate: allowTestOrigin, log: app.log }));
  // Single sign-on, once administrators set a provider.
  app.decorate("sso", createSso({ db: opts.db, appSecret: opts.config.appSecret, appUrl: opts.config.appUrl }));
  // Tells administrators when a newer Whispmind is out, once they turn that on, or where the environment does.
  const { updateCheck, updateCheckUrl = RELEASES_URL } = opts.config;
  const updates = createUpdates({ enabled: () => (updateCheck ? updateCheck === "on" : getInstanceSettings(opts.db).updateCheck), url: updateCheckUrl, log: app.log });
  app.decorate("updates", updates);
  const unwatchUpdates = watchInstanceSettings(opts.db, updates.follow);
  app.addHook("onReady", async () => updates.start());
  app.addHook("onClose", async () => {
    unwatchUpdates();
    updates.stop();
  });
  app.addHook("onClose", async () => mailer.idle());
  const notifier = createNotifier(opts.db, {
    dataDir: opts.config.dataDir,
    appUrl: opts.config.appUrl,
    log: app.log,
    send: opts.pushSender,
    email: mailer.notifyLater,
  });
  app.decorate("notifier", notifier);
  app.addHook("onClose", async () => notifier.stop());
  const automationRunner = createAutomations(app);
  app.decorate("automations", automationRunner);
  app.addHook("onClose", async () => automationRunner.stop());
  const recurrenceRunner = createRecurrences(app);
  app.decorate("recurrences", recurrenceRunner);
  app.addHook("onClose", async () => recurrenceRunner.stop());
  const backupRunner = createBackups(app);
  app.decorate("backups", backupRunner);
  app.addHook("onClose", async () => backupRunner.stop());
  // Tells open tabs when the page tree changes.
  const liveEvents = createLiveEvents(opts.db, app.log);
  app.decorate("liveEvents", liveEvents);
  app.addHook("preClose", async () => liveEvents.stop());
  // Ends what is open with a sign-in that ended. A session that runs out does so without a request: looked up every minute.
  const liveSessions = createLiveSessions(opts.db, collab, liveEvents);
  app.decorate("liveSessions", liveSessions);
  const sweeper = setInterval(() => {
    try { liveSessions.sweep(); } catch (err) { app.log.warn({ err }, "Couldn't look for ended sessions"); }
  }, 60_000).unref();
  app.addHook("onClose", async () => clearInterval(sweeper));
  // AI runs: queued work of a model in steps, which goes on without the tab (after a restart too).
  // The changes they suggest are checked with the tools that would make them, and applied only by their owner.
  const aiRunner = createAiRuns(app, { recipes: createAiRecipes({ checkChange: proposalCheck() }) });
  app.decorate("aiRuns", aiRunner);
  watchAiRuns(app);
  // Before a service lets the runs of the last stop go on (pluginManager.start).
  automationRunner.follow(aiRunner, new Promise((resolve) => app.addHook("onReady", async () => resolve())));
  app.addHook("onReady", async () => aiRunner.wake());
  app.addHook("onClose", async () => aiRunner.stop());

  await app.register(cookie, { secret: opts.config.appSecret });
  await app.register(rateLimit, {
    global: false,
    // Someone who went too fast is told in their language, as an API token is (see the hook below).
    errorResponseBuilder: (req) => withRequestLocale(req, () => new HttpError(429, "too_many_requests", t("error.tooManyRequests"))),
  });
  await app.register(multipart, { limits: { fileSize: opts.config.maxUploadMb * 1024 * 1024, files: 1 } });
  await app.register(websocket, { options: { maxPayload: 10 * 1024 * 1024 } });

  const https = opts.config.appUrl.startsWith("https://");
  app.addHook("onRequest", async (req, reply) => {
    // "GET http://host/api/… HTTP/1.1": a full address is what a client sends a forward proxy. The router would answer it
    // by its path, but every check made by path (here, for guests and after access changes) sees the address as it was
    // sent and would let it through. Neither browsers nor reverse proxies send it to a server like this one: refused.
    if (!req.url.startsWith("/"))
      throw new HttpError(
        400,
        "bad_request_target",
        withRequestLocale(req, () => t("error.badRequestTarget")),
      );
    // Decisions by path look at the path the router matches, not at how the client spelled it.
    const routed = routedPath(req.url);
    if (req.routeOptions.url === "/api/databases/:id/views/:viewId/rows/:rowId/preview" || SEARCHES.test(routed)) reply.header("cache-control", "private, no-store");
    // Browsers: don't guess types, don't show Whispmind inside another site (clickjacking), don't tell other sites
    // which page a link was followed from (public links hold their secret in the address), stay on HTTPS.
    reply.header("x-content-type-options", "nosniff").header("referrer-policy", "same-origin");
    if (https) reply.header("strict-transport-security", "max-age=15552000");
    // Public pages and forms may be shown inside another site; the rest of Whispmind may not, and the page where
    // users allow apps not even inside Whispmind.
    const frames = /^\/(p|f|form)\//.test(routed) ? null : routed.startsWith("/oauth/") ? "'none'" : "'self'";
    if (frames) reply.header("x-frame-options", frames === "'none'" ? "DENY" : "SAMEORIGIN");
    // The interface only runs its own code and the plugins' (served by this server). Files and API answers set their own.
    if (!routed.startsWith("/api/")) {
      const policy = opts.config.contentSecurityPolicy === false ? [] : CONTENT_SECURITY_POLICY;
      reply.header("content-security-policy", [...policy, ...(frames ? [`frame-ancestors ${frames}`] : [])].join("; "));
      // The assistant's voice chat asks for the microphone: only the app itself may, never a site shown inside a page, nor
      // the pages anyone can open.
      reply.header("permissions-policy", `microphone=(${frames === "'self'" ? "self" : ""})`);
    }
    // CSRF: browsers always send Origin on cross-site mutations; reject those not coming from the app itself.
    if (!SAFE_METHODS.has(req.method) && routed.startsWith("/api/") && !APP_ENDPOINTS.test(routed)) {
      const origin = req.headers.origin;
      if (origin && origin !== opts.config.appUrl && origin !== `${req.protocol}://${req.host}`) {
        throw new HttpError(
          403,
          "bad_origin",
          withRequestLocale(req, () => t("error.badOrigin")),
        );
      }
    }
    // Personal API tokens ("Authorization: Bearer nt_…"), for scripts and other apps.
    // (SCIM has its own token, checked by its routes.)
    const bearer = routed.startsWith("/api/") && !routed.startsWith(SCIM_PATH) ? /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? "")?.[1] : undefined;
    if (bearer) {
      const say = (key: "error.badToken" | "error.tokenNotAllowed" | "error.tokenReadOnly" | "error.tooManyRequests") =>
        withRequestLocale(req, () => t(key));
      const found = findTokenUser(opts.db, bearer);
      if (!found) throw new HttpError(401, "bad_token", say("error.badToken"));
      req.user = found.user;
      const refusal = tokenRefusal(found.scope, req.method, req.url);
      if (refusal) throw new HttpError(403, `token_${refusal}`, say(refusal === "read_only" ? "error.tokenReadOnly" : "error.tokenNotAllowed"));
      const allowed = tokenLimiter(found.scope.tokenId);
      if (allowed !== true) {
        reply.header("retry-after", String(allowed));
        throw new HttpError(429, "too_many_requests", say("error.tooManyRequests"));
      }
      req.tokenScope = found.scope;
      return;
    }
    // The server calling its own API as a user (see internal.ts); only from inside the process.
    const actAs = req.headers[ACT_AS_HEADER];
    if (typeof actAs === "string" && req.headers[INTERNAL_HEADER] === INTERNAL_SECRET) {
      req.user = opts.db.select().from(users).where(eq(users.id, actAs)).get() ?? null;
      if (req.user?.disabled) req.user = null;
      return;
    }
    const token = req.cookies[SESSION_COOKIE] ?? req.cookies[LEGACY_SESSION_COOKIE];
    if (token) req.user = findSessionUser(opts.db, token);
    if (token && req.user) req.sessionToken = token;
  });
  // Guests: signed out while administrators have turned guests off, and refused what only members may do.
  app.addHook("onRequest", async (req) => {
    if (!isGuest(req.user)) return;
    if (!guestsAllowed(opts.db)) {
      if (req.tokenScope)
        throw new HttpError(
          401,
          "guests_off",
          withRequestLocale(req, () => t("error.guestsOff")),
        );
      req.user = null;
      return;
    }
    if (req.tokenScope || guestRefused(req.method, req.url)) throw withRequestLocale(req, () => guestForbidden());
    // A plugin's own routes: only those of plugins whose manifest lets guests in, and public ones.
    if (req.routeOptions.url === PLUGIN_ROUTES) {
      const { id, "*": rest } = req.params as { id: string; "*": string };
      const refused = withRequestLocale(req, () => {
        const plugin = app.plugins.guestRefusal(id, req.method, rest);
        return plugin === null ? null : guestPluginForbidden(plugin);
      });
      if (refused) throw refused;
    }
  });
  app.addHook("preParsing", async (req, _reply, body) => {
    // An uploaded file is no body in memory.
    if (req.user || /^multipart\/form-data\b/i.test(req.headers["content-type"] ?? "")) return body;
    const routed = routedPath(req.url);
    // These have asked for a token of their own by now (mcp.ts, routes/scim.ts).
    if (!req.is404 && (routed === "/mcp" || routed.startsWith(SCIM_PATH))) return body;
    const refusal = () =>
      OPEN_TO_STRANGERS.test(routed) ? Object.assign(new Error("Request body is too large"), { statusCode: 413 }) : withRequestLocale(req, unauthorized);
    if (Number(req.headers["content-length"]) > STRANGERS_BODY) throw refusal();
    if (req.headers["transfer-encoding"] === undefined) return body;
    // Sent without its length: counted as it comes.
    let length = 0;
    const counter = new Transform({
      transform(part: Buffer, _encoding, done) {
        length += part.length;
        if (length > STRANGERS_BODY) done(refusal());
        else done(null, part);
      },
    });
    // Whoever goes away in the middle ends the reading, too.
    body.on("error", (err) => counter.destroy(err));
    return body.pipe(counter);
  });
  // From here on (the body is parsed), t() speaks the user's language until the response is sent,
  // and permission checks stay within the token's scope for requests made with one.
  app.addHook("preValidation", (req, _reply, done) => withRequestLocale(req, () => withTokenScope(req.tokenScope, () => withAgent(assistantName(req), done))));

  // What apps and agents change with a token, and what the assistant suggested and its reader applied, is logged for
  // "My account".
  app.addHook("onSend", async (req, reply, payload) => {
    const agent = req.tokenScope?.name ?? assistantName(req);
    if (!agent || !req.user || reply.statusCode >= 400) return payload;
    // Opted-in row mutations record activity with the durable completion marker, not on response delivery.
    if (typeof payload === "string" && (req.routeOptions.url === "/api/databases/:id/rows" || req.routeOptions.url === "/api/databases/:id/rows/:rowId")) {
      try {
        const receipt = (JSON.parse(payload) as { bulkReceipt?: { status?: string } }).bulkReceipt;
        if (receipt) return payload;
      } catch { /* ordinary native response */ }
    }
    const action = agentAction(req.method, req.routeOptions.url);
    // What was only tried changed nothing. By route: on any other one, the word would keep a change out of the list.
    const route = req.routeOptions.url;
    const dryRun = (req.query as { dryRun?: string } | undefined)?.dryRun;
    const isTried =
      route === "/api/databases/:id/properties/:propId"
        ? req.method === "PATCH" ? (req.body as { dryRun?: boolean } | null)?.dryRun === true : isDryRun(dryRun)
        : dryRun === "true" && (route === "/api/databases/import" || route === "/api/databases/:id/import");
    if (!action || isTried) return payload;
    const params = req.params as { id?: string; rowId?: string; pageId?: string };
    // The page changed, or the one made (named in the answer).
    let pageId = req.changedPage ?? params.rowId ?? params.pageId ?? params.id ?? null;
    // A comment thread names its page in the answer.
    if (action.startsWith("comment.") && !req.changedPage && !params.pageId && typeof payload === "string") {
      try {
        pageId = (JSON.parse(payload) as { thread?: { pageId?: string } }).thread?.pageId ?? null;
      } catch {
        pageId = null;
      }
    }
    if (action.endsWith(".create") && typeof payload === "string") {
      try {
        const body = JSON.parse(payload) as { page?: { id?: string }; database?: { id?: string }; row?: { id?: string }; template?: { id?: string }; created?: boolean };
        // A daily note that was there already was only opened: nothing was made.
        if (req.routeOptions.url === "/api/journal/day" && body.created === false) return payload;
        pageId = body.page?.id ?? body.database?.id ?? body.row?.id ?? body.template?.id ?? null;
      } catch {
        // Not JSON: no page named.
      }
    }
    // A template of the gallery fills a page or makes one: the answer names it.
    if (req.routeOptions.url === "/api/gallery/use" && typeof payload === "string") {
      try {
        pageId = (JSON.parse(payload) as { pageId?: string }).pageId ?? null;
      } catch {
        pageId = null;
      }
    }
    recordActivity(opts.db, { userId: req.user.id, agent, action, pageId });
    return payload;
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) {
      return reply.status(err.statusCode).send({ error: err.code, message: err.message, ...(err.details !== undefined ? { details: err.details } : {}) });
    }
    const { statusCode, message } = err as { statusCode?: number; message?: string };
    if (statusCode && statusCode < 500) {
      return reply.status(statusCode).send({ error: "request_error", message });
    }
    req.log.error(err);
    return reply.status(500).send({ error: "internal", message: withRequestLocale(req, () => t("error.internal")) });
  });

  // After these, everybody's live editing sessions are dropped: clients reconnect at once and go through the permission
  // check again. Only where pages go, since anyone may have had them open (a space's new name matches too). When the answer is an
  // error, only if the route says that pages were gone by then (req.pagesGone). Routes that change the access or the sign-in of
  // people they know close the editors of these people themselves (collab.closeUsers, live-sessions.ts).
  const CLOSES_ALL_EDITORS = [/^\/api\/pages\/[^/]+(\/permanent)?$/, /^\/api\/workspaces\/[^/]+(\/content)?$/];
  // After a deletion among these, the files nothing has any more are removed.
  const CLEANS_FILES = [
    /^\/api\/pages\/[^/]+\/shares/,
    /^\/api\/pages\/[^/]+(\/permanent)?$/,
    /^\/api\/workspaces\/[^/]+(\/members.*|\/content)?$/,
    /^\/api\/admin\/users\//,
  ];
  const closesAllEditors = (req: FastifyRequest, reply: FastifyReply): boolean => {
    if (SAFE_METHODS.has(req.method) || reply.statusCode >= 400) return false;
    const url = routedPath(req.url);
    const accountDeleted = req.method === "DELETE" && url === "/api/auth/me";
    if (!accountDeleted && !CLOSES_ALL_EDITORS.some((r) => r.test(url))) return false;
    return !(req.method === "PATCH" && url.startsWith("/api/pages/")); // title/icon edits
  };
  // Whatever the answer was: the route asked for it once its change was made. Taken off the list first, so each is done once.
  const doAfterReply = (req: FastifyRequest) => {
    for (const task of req.afterReply?.splice(0) ?? []) {
      try {
        task();
      } catch (err) {
        // An answer that closes calls this too: nothing would handle the error there, and it would end the server.
        req.log.warn({ err }, "Couldn't finish what follows a request");
      }
    }
  };
  // The route is done, its answer isn't sent yet. onResponse comes only for an answer that was written: when the client is gone
  // by now, or goes before that, the answer is closed instead, and this is done all the same.
  app.addHook("onSend", async (req, reply, payload) => {
    if (req.pagesGone || closesAllEditors(req, reply)) (req.afterReply ??= []).push(() => collab.revalidateAll());
    if (!req.afterReply?.length) return payload;
    if (reply.raw.destroyed) doAfterReply(req);
    else reply.raw.once("close", () => doAfterReply(req));
    return payload;
  });
  app.addHook("onResponse", async (req) => doAfterReply(req));
  // Deletions take the files of what they deleted: from the data folder before answering (quick), from a bucket in
  // the background (it has to be listed).
  app.addHook("onSend", async (req, reply, payload) => {
    if (SAFE_METHODS.has(req.method) || reply.statusCode >= 400) return payload;
    const url = routedPath(req.url);
    const deletes = req.method === "DELETE" ? url === "/api/auth/me" || CLEANS_FILES.some((r) => r.test(url)) : url === "/api/trash/delete";
    if (!deletes) return payload;
    const cleaning = cleanOrphanFiles(opts.db, opts.config.dataDir).catch((err) => req.log.warn({ err }, "Couldn't remove the files of deleted pages"));
    if (fileStore(opts.config.dataDir).kind === "folder") await cleaning;
    return payload;
  });

  // `desktop`: the desktop app's own Whispmind, which can keep spaces in sync with a server (routes/desktop.ts).
  // Says only that the server answers: the running version is for administrators (/api/admin/update).
  app.get("/api/health", async () => ({ ok: true, ...(app.config.desktop ? { desktop: true } : {}) }));
  await app.register(setupRoutes, { prefix: "/api" });
  await app.register(desktopRoutes, { prefix: "/api/desktop" });
  await app.register(syncRoutes, { prefix: "/api/sync" });
  await app.register(authRoutes, { prefix: "/api/auth" });
  await app.register(signInRoutes, { prefix: "/api/auth/sessions" });
  await app.register(twoFactorRoutes, { prefix: "/api/auth" });
  await app.register(passkeyRoutes, { prefix: "/api/auth" });
  await app.register(adminRoutes, { prefix: "/api/admin" });
  await app.register(groupAdminRoutes, { prefix: "/api/admin/groups" });
  await app.register(groupRoutes, { prefix: "/api/groups" });
  await app.register(auditRoutes, { prefix: "/api/admin/audit" });
  await app.register(aiAdminRoutes, { prefix: "/api/admin/ai" });
  await app.register(invitationRoutes, { prefix: "/api/invitations" });
  await app.register(workspaceRoutes, { prefix: "/api/workspaces" });
  await app.register(pageRoutes, { prefix: "/api/pages" });
  await app.register(trashRoutes, { prefix: "/api/trash" });
  await app.register(ownWordsRoutes, { prefix: "/api/pages" });
  await app.register(linkedDatabaseViewRoutes, { prefix: "/api/pages" });
  await app.register(dashboardWidgetRoutes, { prefix: "/api/pages" });
  await app.register(mapBlockRoutes, { prefix: "/api/pages" });
  await app.register(dashboardLayoutRoutes, { prefix: "/api/pages" });
  await app.register(pageSectionRoutes, { prefix: "/api/pages" });
  await app.register(pageBlockRoutes, { prefix: "/api/pages" });
  await app.register(libraryRoutes, { prefix: "/api/pages" });
  await app.register(commentRoutes, { prefix: "/api" });
  await app.register(syncedBlockRoutes, { prefix: "/api" });
  await app.register(blockLinkRoutes, { prefix: "/api" });
  await app.register(automationRoutes, { prefix: "/api" });
  await app.register(aiRoutes, { prefix: "/api/ai" });
  await app.register(aiProposalRoutes, { prefix: "/api/ai" });
  await app.register(recurrenceRoutes, { prefix: "/api/pages" });
  await app.register(backupRoutes, { prefix: "/api/admin/backups" });
  await app.register(mailRoutes, { prefix: "/api" });
  await app.register(passwordResetRoutes, { prefix: "/api/auth" });
  await app.register(ssoAdminRoutes, { prefix: "/api/admin/sso" });
  await app.register(ssoLoginRoutes, { prefix: "/api/auth/sso" });
  await app.register(scimRoutes, { prefix: SCIM_PATH });
  await app.register(updateRoutes, { prefix: "/api/admin/update" });
  await app.register(whatsNewRoutes, { prefix: "/api/whats-new" });
  await app.register(favoriteRoutes, { prefix: "/api/favorites" });
  await app.register(calendarFeedRoutes, { prefix: "/api/calendar-feeds" });
  await app.register(icalRoutes, { prefix: "/api/ical" });
  await app.register(homeRoutes, { prefix: "/api" });
  await app.register(inboxRoutes, { prefix: "/api" });
  await app.register(journalRoutes, { prefix: "/api" });
  await app.register(taskRoutes, { prefix: "/api" });
  await app.register(liveEventRoutes, { prefix: "/api" });
  await app.register(iconRoutes, { prefix: "/api/icons" });
  await app.register(reminderRoutes, { prefix: "/api/reminders" });
  await app.register(deviceWidgetRoutes, { prefix: "/api/device" });
  await app.register(apiTokenRoutes, { prefix: "/api/tokens" });
  await app.register(buttonRoutes, { prefix: "/api/buttons" });
  await app.register(publicFormRoutes, { prefix: "/api/forms" });
  await app.register(databaseFormRoutes, { prefix: "/api" });
  await app.register(publicDatabaseFormRoutes, { prefix: "/api/database-forms" });
  await app.register(settingsRoutes, { prefix: "/api" });
  await app.register(brandingRoutes, { prefix: "/api" });
  await app.register(fontRoutes, { prefix: "/api" });
  await app.register(themeRoutes, { prefix: "/api" });
  await app.register(galleryRoutes, { prefix: "/api" });
  const documents = appDocuments();
  await app.register(oauthRoutes, { prefix: "/api/oauth", documents });
  await app.register(oauthDiscoveryRoutes, { documents });
  await app.register(mcpRoutes, { limiter: rateLimiter(TOKEN_REQUESTS_PER_MINUTE) });
  await app.register(userRoutes, { prefix: "/api/users" });
  await app.register(publicRoutes, { prefix: "/api/public" });
  await app.register(attachmentRoutes, { prefix: "/api" });
  await app.register(pdfRoutes, { prefix: "/api" });
  await app.register(uploadRoutes, { prefix: "/api" });
  await app.register(databaseTransferRoutes, { prefix: "/api" });
  await app.register(coverRoutes, { prefix: "/api" });
  await app.register(weatherRoutes, { prefix: "/api" });
  await app.register(databaseRoutes, { prefix: "/api/databases" });
  await app.register(bulkReceiptStatusRoutes, { prefix: "/api/databases" });
  await app.register(bulkReceiptAdminRoutes, { prefix: "/api/admin/bulk-receipts" });
  await app.register(exportRoutes, { prefix: "/api" });
  await app.register(searchRoutes, { prefix: "/api/search" });
  await app.register(notionRoutes, { prefix: "/api/import/notion" });
  await app.register(fileImportRoutes, { prefix: "/api/import/files" });
  const pluginManager = new PluginManager(opts.db, {
    dirs: [
      { path: builtinPluginsDir(), builtin: true },
      { path: path.join(opts.config.dataDir, "plugins"), builtin: false },
    ],
    dataDir: opts.config.dataDir,
    appSecret: opts.config.appSecret,
    log: app.log,
    maxUploadMb: opts.config.maxUploadMb,
    appUrl: opts.config.appUrl,
    onAttachment: () => extractor.wake(),
    tellAnswer: (userId, news) => tellAnswer(app, userId, news),
    allowInstall: opts.config.pluginInstall !== false,
    // What a plugin changes counts as an integration's change (automations may tell it apart from a person's).
    inject: async (userId, method, apiPath, body, pluginId) => {
      const res = await app.inject({
        method,
        url: `/api${apiPath}`,
        headers: {
          [ACT_AS_HEADER]: userId,
          [INTERNAL_HEADER]: INTERNAL_SECRET,
          ...originHeader("integration", pluginId),
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
      });
      return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : null };
    },
  });
  app.decorate("plugins", pluginManager);
  app.addHook("onClose", () => pluginManager.stop());

  await app.register(pluginRoutes, { prefix: "/api/plugins" });
  await app.register(pluginAdminRoutes, { prefix: "/api/admin/plugins" });
  await registerCollabRoute(app, collab);
  await pluginManager.start();

  const webDir = opts.config.webDir;
  if (webDir && fs.existsSync(path.join(webDir, "index.html"))) {
    // The page and the manifest carry the instance's name and logo: they are made below, not served as they are.
    await app.register(fastifyStatic, {
      root: webDir,
      wildcard: false,
      index: false,
      globIgnore: ["index.html", "manifest.webmanifest"],
      cacheControl: false,
      setHeaders: (res, file) => {
        // Built files carry a hash in their name: browsers may keep them for good.
        // The rest (the page, the service worker, icons) is checked on every visit, so a new version reaches installed apps at once.
        res.header("cache-control", file.includes(`${path.sep}assets${path.sep}`) ? "public, max-age=31536000, immutable" : "no-cache");
      },
    });
    const indexFile = path.join(webDir, "index.html");
    const manifestFile = path.join(webDir, "manifest.webmanifest");
    app.get("/manifest.webmanifest", async (_req, reply) => {
      if (!fs.existsSync(manifestFile)) throw notFound();
      const { logo } = getInstanceSettings(app.db);
      const manifest = brandManifest(JSON.parse(fs.readFileSync(manifestFile, "utf8")), getBranding(app.db), logoType(logo));
      return reply.header("content-type", "application/manifest+json").header("cache-control", "no-cache").send(JSON.stringify(manifest));
    });
    // Single-page app: unknown non-API GET routes serve index.html, with the instance's name and logo in it.
    app.setNotFoundHandler((req, reply) => {
      if (req.method === "GET" && !req.url.startsWith("/api/")) {
        let html = brandIndexHtml(fs.readFileSync(indexFile, "utf8"), getBranding(app.db), logoType(getInstanceSettings(app.db).logo));
        // A mini-site on its own domain, or a public link: its title and the tags of shared-link previews.
        const path = req.url.split("?")[0]!;
        const domainSite = siteForHost(app.db, req.host);
        const publicMatch = domainSite ? null : /^\/p\/([A-Za-z0-9_-]+)(?:\/([0-9a-f-]{36}))?\/?$/.exec(path);
        const link = domainSite ?? (publicMatch ? (app.db.select().from(publicLinks).where(eq(publicLinks.token, publicMatch[1]!)).get() ?? null) : null);
        // A site on an address of its own is open to anyone, as the pages under /p/ are.
        if (domainSite) reply.header("permissions-policy", "microphone=()");
        if (link) {
          const pageId = domainSite ? (/^\/([0-9a-f-]{36})\/?$/.exec(path)?.[1] ?? null) : (publicMatch?.[2] ?? null);
          const origin = domainSite ? domainUrl(opts.config.appUrl, domainSite.siteDomain!) : opts.config.appUrl;
          html = sitePageHtml(html, previewTags(app.db, link, origin, pageId), domainSite ? { token: domainSite.token } : null);
        }
        return reply.header("content-type", "text/html; charset=utf-8").header("cache-control", "no-cache").send(html);
      }
      return reply.status(404).send({ error: "not_found", message: withRequestLocale(req, () => t("error.notFound")) });
    });
  } else {
    app.setNotFoundHandler((req, reply) => reply.status(404).send({ error: "not_found", message: withRequestLocale(req, () => t("error.notFound")) }));
  }

  return app;
}
