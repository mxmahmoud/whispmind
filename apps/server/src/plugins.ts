import { decryptSecret, encryptSecret, secretKey } from "./secrets.js";
import { isPrivateAddress, outboundRequest } from "./net.js";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { FastifyBaseLogger, FastifyReply, FastifyRequest } from "fastify";
import { and, eq } from "drizzle-orm";
import {
  AI_LOOK_LIMITS,
  changedTies,
  inRange,
  numberFormat,
  pluginManifestSchema,
  registerFormulaFunction,
  type AdminPluginInfo,
  type ClientPluginInfo,
  type ConnectedAccount,
  type FValue,
  type PageRole,
  type PluginFormulaFunction,
  type PluginManifest,
  localizeBlock,
  localizePropertyType,
  localizeSetting,
  localized,
  currentLocale,
  type Locale,
  atLeast,
  namesTheWeb,
  plainConsent,
  refusesTheWeb,
} from "@whispmind/shared";
import type { Db } from "./db/index.js";
import { attachments, pluginUserData, plugins } from "./db/schema.js";
import { fileStore, streamToTemp } from "./files.js";
import { HttpError, notFound, unauthorized } from "./http.js";
import { guestPluginForbidden, isGuest } from "./guests.js";
import { isInternal } from "./internal.js";
import { getChain, getPageRole, isTrashed, pageReader, requirePageRole } from "./permissions.js";
import { idsBelow } from "./pages.js";
import { parseMarkdown } from "./markdown-in.js";
import type { ProseMirrorNode } from "./collab.js";
import { cutFileName, plainFileName, t, type AiProposalPreview, type AiRunView } from "@whispmind/shared";
import { unpackPluginArchive } from "./plugin-install.js";
import { databasesOn, readableDatabases, readDatabaseRows, type DatabaseNames, type DatabaseText } from "./ai-databases.js";
import { aiFence, type AiFence } from "./ai-fence.js";
import { isOutside, noteOutside, readsOutside } from "./ai-outside.js";
import { noteRead } from "./ai-words.js";
import { noteKeptCalendars } from "./calendars-kept.js";
import { holdsAddress, webGuard, withoutOwnAddresses } from "./ai-look.js";
import { answerNote, type QuickHistory, type QuickQuestion, type QuickTurn } from "./ai-quick.js";
import type { AnswerNews } from "./ai-run-log.js";
import { aiRunsOf, type AiRuns } from "./ai-runs.js";
import { undoWords } from "./ai-undo-words.js";
import { aboutMe, aboutPrompt } from "./about-me.js";
import type { AiProvider, AiRunStart } from "./ai-types.js";
import { currentTokenScope } from "./api-tokens.js";

/** Why a number setting refuses a value (see `min` and `max` in the manifest). */
function rangeText(s: PluginManifest["settings"][number]): string {
  const name = localized(s.label);
  const [min, max] = [s.min, s.max].map((n) => (n === undefined ? "" : numberFormat({ maximumFractionDigits: 20 }).format(n))) as [string, string];
  if (s.max === undefined) return t("error.invalidValueMin", { name, min });
  if (s.min === undefined) return t("error.invalidValueMax", { name, max });
  return t("error.invalidValueRange", { name, min, max });
}

/** A page and all that is under it, out of the trash (see ServerPluginApi.pages.within). */
function pagesWithin(db: Db, pageId: string): string[] {
  if (typeof pageId !== "string") return [];
  const chain = getChain(db, pageId);
  if (!chain.length || isTrashed(chain)) return [];
  return [pageId, ...idsBelow(db, pageId, { live: true, keptRows: true })];
}

/** Pages changed after a point, with their text, for a plugin's own index (see ServerPluginApi.content). */
function changedContent(db: Db, after: { updatedAt: number; id: string } | null, limit: number): PluginContentPage[] {
  const n = Math.min(1000, Math.max(1, Math.floor(limit) || 200));
  const t = after ? Number(after.updatedAt) || 0 : -1;
  const id = after ? String(after.id ?? "") : "";
  const rows = db.$client
    .prepare(
      `SELECT id, kind, title, icon, workspace_id AS workspaceId, parent_id AS parentId, updated_at AS updatedAt,
              coalesce(content_text, '') AS body, coalesce(cells_text, '') AS cells
         FROM pages
        WHERE deleted_at IS NULL AND template = 0 AND kind <> 'block' AND (updated_at > ? OR (updated_at = ? AND id > ?))
        ORDER BY updated_at, id
        LIMIT ?`,
    )
    .all(t, t, id, n) as (Omit<PluginContentPage, "text"> & { body: string; cells: string })[];
  return rows.map(({ body, cells, ...r }) => ({ ...r, text: [cells, body].filter(Boolean).join("\n\n") }));
}

/** An error's message, with where a manifest is wrong ("blocks.0.id: …"). */
function describeError(e: unknown): string {
  if (e && typeof e === "object" && "issues" in e && Array.isArray(e.issues)) {
    return e.issues
      .slice(0, 3)
      .map((i: { path: PropertyKey[]; message: string }) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message))
      .join(" · ");
  }
  return e instanceof Error ? e.message : String(e);
}

/** Files a plugin may ship in its assets/ folder, by extension. */
const ASSET_TYPES: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

/** Built-in plugins ship next to the server code (src/ in dev, dist/ in the image). */
export function builtinPluginsDir(): string {
  if (process.env.BUILTIN_PLUGINS_DIR) return path.resolve(process.env.BUILTIN_PLUGINS_DIR);
  return path.join(path.dirname(fileURLToPath(import.meta.url)), "../plugins");
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** What a plugin's route handler receives. */
export interface PluginRequest {
  /** The signed-in user, or null on public routes. */
  user: { id: string; name: string; email: string; role: "admin" | "member" | "guest" } | null;
  params: Record<string, string>;
  query: Record<string, string>;
  body: unknown;
  headers: Record<string, string | string[] | undefined>;
  /**
   * Whether the person themselves sent this from the app they are signed in to: with their session, not a request that the server
   * makes in their name (`request` of a plugin, a routine). For what only they may decide: such a request has `user` too, and nobody
   * pressed anything for it. An API token reaches no route of a plugin.
   */
  session: boolean;
  /**
   * Aborted when the connection closes before the reply is over: the person left, or their network did. For work that nobody
   * waits for then. A stream the route returns is ended by itself (see `stream`), also one that it returns only after that.
   */
  signal: AbortSignal;
}

/** Sends the browser to another address (e.g. a sign-in page of another service). */
export class PluginRedirect {
  constructor(readonly url: string) {}
}

/** A file a plugin's route sends back as is (e.g. an image), instead of JSON. */
export class PluginBinary {
  constructor(
    readonly data: Buffer | Readable,
    readonly contentType: string,
  ) {}
}

/** Text a plugin's route sends as it is written (a model's answer), instead of JSON once done. */
export class PluginStream {
  constructor(
    readonly data: Readable,
    readonly contentType: string,
    readonly headers: Record<string, string> = {},
  ) {}
}

/** A file attached to a page, as the upload route returns it. */
export interface PluginAttachment {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  url: string;
}

/** The object given to a plugin's server code: `export function activate(whispmind) { … }`. */
export interface ServerPluginApi {
  id: string;
  /** Setting values (passwords decrypted). The plugin is restarted when they change. */
  settings: Record<string, unknown>;
  /** A folder of its own under /data, for files the plugin keeps. */
  dataDir: string;
  log: { info: (msg: string) => void; warn: (msg: string) => void; error: (msg: string) => void };
  /** Adds an API route, served at /api/plugins/<id><path>. Paths may hold parameters: /items/:itemId. */
  route: (method: Method, path: string, handler: (req: PluginRequest) => unknown, opts?: { public?: boolean }) => void;
  /** Runs a task every `ms` milliseconds (at least one second) while the plugin is enabled. */
  every: (ms: number, task: () => unknown) => void;
  /** Adds a formula function, computed on the server: register("tva", { min: 1, max: 1, help, run: ([x]) => x * 0.2 }). */
  formulaFunction: (name: string, spec: { min: number; max: number; help: string; run: (args: FValue[]) => FValue }) => void;
  /** Access checks: a plugin only shows users what they may see. */
  pages: {
    role: (userId: string, pageId: string) => PageRole | null;
    /** Those of the pages given that the user may read (out of the trash), in the same order. */
    readable: (userId: string, pageIds: string[]) => string[];
    /**
     * The page given and everything under it at any depth, databases and their rows included, as it is now: without what
     * is in the trash, and nothing when the page is there itself, or gone. Says nothing of who may read them (see `readable`).
     */
    within: (pageId: string) => string[];
    /**
     * Whether a page, database or row is still there, in the trash or not: false once it is deleted for good. Says
     * nothing of who may read it (see `role` and `readable`), so that what a plugin keeps about a page can wait for it
     * to come back from the trash, and be deleted once it can't.
     */
    exists: (pageId: string) => boolean;
  };
  /**
   * The text of every page, to build an index of one's own (the AI assistant's questions on everything one can read).
   * What a plugin reads with `changed` must only be shown to users through `pages.readable`; the databases and their rows
   * are given as the user may read them.
   */
  content: {
    /**
     * Pages, databases and rows changed after `after` (oldest first, at most `limit`), templates and trash left out:
     * their title, text (and a row's values), where they are. Pass the last one's { updatedAt, id } to read on.
     */
    changed: (after: { updatedAt: number; id: string } | null, limit?: number) => PluginContentPage[];
    /** Ids of all the pages, databases and rows out of the trash (to forget the others). */
    ids: () => string[];
    /**
     * The databases a user may read now, by their names (title, views, columns, options), those changed last first: to
     * tell which ones a question is about. `within`: only those under this page, or shown on it (not the one a row
     * belongs to). Those in a template are left out, unless that page is in it too.
     */
    databases: (userId: string, opts?: { within?: string }) => DatabaseNames[];
    /** Those these pages are, belong to (rows) or show, in the order of the pages: only what the user may read now. */
    databasesOn: (userId: string, pageIds: string[]) => string[];
    /**
     * The rows of a database as the user may read them now, as text for a model: counts and sums over all of them, then a
     * table of the first ones (not done and nearest in time first) within `room` characters, and the names of the columns
     * that hold no value. Null when the user can't read the database, or when it is in a template that the page `within`
     * isn't in. It is other people's text: put it between the tags of `ai.fence`.
     */
    rows: (userId: string, databaseId: string, opts?: { within?: string; room?: number }) => DatabaseText | null;
    /**
     * Says that rows of these databases come from outside (a calendar kept in step): call it when the plugin starts and when
     * it begins to fill one. The assistant then never changes something without a look because of what such a row says. It is
     * remembered, also when the plugin is gone.
     */
    fromOutside: (databaseIds: string[]) => void;
  };
  /** Throw this from a route to answer with an error status and message. */
  HttpError: typeof HttpError;
  /** Language of the user being served ("en", "fr"…), to write messages in it. */
  locale: () => Locale;
  /** What the plugin keeps for each user (an account on another service…), stored encrypted. Any JSON value. */
  userSecrets: {
    get: (userId: string) => unknown;
    set: (userId: string, value: unknown) => void;
    delete: (userId: string) => void;
  };
  /**
   * Small JSON records the plugin keeps for each user (a chat, and its messages under it), in the database. Each plugin
   * only sees its own. Stored as plain JSON, like page content: keep secrets in `userSecrets`. Deleted with the user;
   * kept when the plugin is turned off or uninstalled, as its settings are. At most RECORD_MAX_BYTES a record, and
   * RECORDS_MAX records and RECORDS_MAX_BYTES per user: past them, `put` throws an HttpError (413 `record_too_large`,
   * 409 `plugin_storage_full`) and keeps nothing. Check `usage` before work whose result must not be lost.
   */
  records: PluginRecords;
  /** Attaches a file to a page, as if the user had uploaded it (they must be able to edit the page). */
  attachments: {
    create: (input: {
      userId: string;
      pageId: string;
      filename: string;
      mimeType: string;
      data: Buffer | Readable | ReadableStream<Uint8Array>;
    }) => Promise<PluginAttachment>;
  };
  /** Return this from a route to send a file (an image…) instead of JSON. */
  binary: (data: Buffer | Readable, contentType: string) => PluginBinary;
  /** Return this from a route to send the browser to another address. */
  redirect: (url: string) => PluginRedirect;
  /**
   * Return this from a route to send text as it is written (each chunk reaches the browser at once), from a stream
   * or an async generator of strings. When the browser goes away, the stream is destroyed (the generator returns).
   * `headers`: more to say with it, under names of the plugin's own that begin with "x-"; others are left out.
   */
  stream: (data: Readable | Iterable<string | Buffer> | AsyncIterable<string | Buffer>, contentType?: string, headers?: Record<string, string>) => PluginStream;
  /** Page blocks (as in the editor) from Markdown: headings, lists, to-dos, quotes, code, tables, links… */
  markdown: (text: string) => ProseMirrorNode[];
  /** Address of Whispmind as people open it (APP_URL), without a trailing slash. */
  appUrl: string;
  /**
   * For addresses people type: `request(url, { maxRedirects, maxBytes, allowPrivate… })` is an http(s) request that
   * refuses the server's own network (it throws) unless `allowPrivate` is set; `isPrivateAddress(ip)` tells such addresses.
   */
  net: { request: typeof outboundRequest; isPrivateAddress: typeof isPrivateAddress };
  /**
   * Calls Whispmind's API as a user, with their rights (as if they had made the request): request(userId, "POST",
   * "/databases/<id>/query", { limit: 100 }). Resolves with the JSON answer; throws an HttpError on an error.
   */
  request: <T = any>(userId: string, method: Method, path: string, body?: unknown) => Promise<T>;
  /**
   * Lists the user's account on another service in "My account › Connected services": `describe` gives what to show
   * ("ada@gmail.com"), or null when they haven't connected one; `disconnect` forgets (and revokes) it.
   */
  connectedAccount: (spec: { describe: (userId: string) => string | null; disconnect: (userId: string) => unknown }) => void;
  /** For a plugin that brings an AI service (the AI assistant): AI runs use it, and it can start them for a person. */
  ai: PluginAi;
}

/** What starts a run from a plugin: the conversation it is for (`originId`), the message (`originKey`), the request. */
export type PluginAiRunStart = Omit<AiRunStart, "origin">;

/** The AI side of the plugin API (ServerPluginApi.ai). */
export interface PluginAi {
  /**
   * Makes the plugin's service the one AI runs use (see AiProvider in ai-types.ts), once the plugin has started. There
   * is one at a time: the last one given takes the place of the one before, even another plugin's, and none is left
   * once its plugin stops. The model calls under way of a service replaced or stopped are aborted (their `signal`), and
   * their runs wait for the next one. The key of the service stays in the plugin: nothing the provider gives back or
   * throws may hold it.
   */
  provide: (provider: AiProvider) => void;
  /**
   * Keeps text that isn't the person's request (a page, a passage, a web page) apart from it: `tag(name)` makes a tag for
   * one request, `block(tag, text, { title })` gives the text between <tag title="…"> and </tag>, `wrap(text, tag)` only
   * the text, which can't close the tag, and `attr(value)` a value for one of its attributes.
   */
  fence: AiFence;
  /** The person's runs that come from a conversation. Those of automations are out of a plugin's reach. */
  runs: {
    /**
     * Starts a run for a person, with their rights and limits, and gives it at once: it works on its own. The same
     * `originId` and `originKey` give the same run (`created` false). Throws an HttpError when it can't start: 404 with
     * runs off, 403 for a guest who may not or a request made with an API token, 409 (`ai_unavailable`, `ai_run_busy`),
     * 429 (`ai_run_limit`, or `ai_daily_limit` with `details.scope`: the person's requests of the day or the whole
     * server's are used up), 400 for a request that can't be used.
     */
    start: (userId: string, input: PluginAiRunStart) => Promise<{ id: string; created: boolean }>;
    /** The run with its steps and, once done, its result; null when it isn't theirs, or is gone. */
    get: (userId: string, id: string) => AiRunView | null;
    /** Stops a run; false when it isn't theirs or is over. */
    cancel: (userId: string, id: string) => boolean;
    /** Deletes one run, those of a conversation, or all of the person's (stopped first); how many. */
    delete: (userId: string, by: { id: string } | { originId: string } | { all: true }) => number;
  };
  /**
   * Prepares a quick answer to a question of the chat (ai-quick.ts), which may also look things up and change something: gives
   * what to ask the model (`system`, `messages`), a `reader()` for each reply that tells the text to show from what is for the
   * server, `next()`, which does what a reply asks for and says whether the model is to be called again with `messages` as they
   * are then, and `finish()`, which ends the answer. `said` is set when no model is needed. The plugin checks who may ask, and
   * counts the requests.
   */
  quick: (userId: string, question: QuickQuestion) => Promise<QuickTurn>;
  /** The bounds of what one answer of `quick` looks up: `turns` and `lookMs` are given to it by the effort the person chose. */
  lookLimits: typeof AI_LOOK_LIMITS;
  /**
   * Whether the web can be used for a person now, as `quick` asks before it looks anything up there: `web` when the administrators
   * allow it and they are no guest, `search` when a search service is set up, and `searchHost`, where the words of a search go. For
   * what the plugin tells the browser. It says nothing of whether the person agreed, and nothing is allowed to a request with an API token.
   */
  webGuard: (userId: string) => { web: boolean; search: boolean; searchHost: string | null };
  /**
   * The end of the system text of a question of theirs that holds what the person wrote about themselves (About me, in their account):
   * for the plugin whose service answers, and "" for any other one, for a request with an API token, or when they wrote nothing.
   */
  about: (userId: string) => string;
  /**
   * What the last answer of a conversation was given that isn't the person's own words, for one that isn't a quick answer: `turns` as
   * `quick` takes its `history`, up to this answer, with the pages it was given in `sources`. Keep it with the answer (`outside`, `others`).
   */
  read: (userId: string, turns: readonly QuickHistory[]) => { outside: boolean; others: string[] };
  /** Whether a message only says, in plain words, that the last change is to be undone or redone: `quick` then needs no model. */
  isUndo: (message: string) => boolean;
  /**
   * Whether a question itself asks for the web, by naming it in plain words of the app's languages ("search the web for…",
   * "google…") or by an address that isn't this app's: the person then needs no further question before `quick` looks something up there. A sentence that names the web and
   * holds a "not" counts for nothing.
   */
  namesTheWeb: (message: string) => boolean;
  /**
   * Whether a question says that the web is not to be used for it ("don't search the web", "ohne Internet"), in the same languages:
   * that holds for its answer, whatever the person has allowed before.
   */
  refusesTheWeb: (message: string) => boolean;
  /**
   * Whether a question holds an address of the web that `quick` can read: http or https, or as people type it without one
   * ("www.example.org", "example.org/hours"). An address of this app is none: its pages are read without the web.
   */
  holdsAddress: (message: string) => boolean;
  /** Whether a message is a yes or a no to "Look this up on the web?" and nothing more: any other words of it are to be handed on. */
  plainConsent: (message: string) => boolean;
  /** The id under which the changes are kept that a question caused, by the id the browser gave it (`askId`); null when it caused none. */
  asked: (userId: string, askId: string) => string | null;
  /** The changes of an answer as they are now, by that id; none for somebody else's. */
  changes: (userId: string, answer: string) => AiProposalPreview[];
  /**
   * The note that stood under the changes of a quick answer, by that id: the server's sentence that some of those the model wrote were
   * left out, with their number. For a message that is made again from what it changed; null when all were used, or for somebody else's.
   */
  noteOf: (userId: string, answer: string) => string | null;
  /**
   * An answer was put into a page by hand: `read` says what it had read (`web`, `outside`, or its `sources`, and `others`: the spaces whose
   * others may have written some of it). When something of it came from outside, the page is noted, and what stands there causes no change at
   * once later; words of others go on counting as theirs. Nothing for a page that the person can't edit.
   */
  placed: (userId: string, pageId: string, read: { web?: boolean; outside?: boolean; sources?: unknown[]; others?: unknown }) => void;
  /**
   * Tells a person on their devices that an answer has come in this conversation of theirs (`chatId`) which they left while it was
   * written: for an answer that ended by itself, and only when they haven't looked for it since. `kind`: "done", "changed" (what it changed
   * is made, and can be undone), "part" (some of it is made, and `count` changes wait or some couldn't be made), "suggestions" (nothing is
   * made, `count` changes wait for them), "asks" (it waits for their answer) or "failed". Nothing of its text is told.
   */
  tellAnswer: (userId: string, news: AnswerNews) => void;
}

/** A page as `content.changed` gives it. */
export interface PluginContentPage {
  id: string;
  kind: "page" | "database" | "row";
  title: string;
  icon: string | null;
  workspaceId: string;
  parentId: string | null;
  /** Milliseconds since 1970. */
  updatedAt: number;
  /** The page's text (blocks separated by blank lines), and for a row its values ("Status: Done · Owner: Ada"). */
  text: string;
}

// --- Records plugins keep for each user (ServerPluginApi.records) ----------------------------------

/** Largest record, in bytes of its JSON. */
export const RECORD_MAX_BYTES = 1024 * 1024;
/** Records a plugin may keep for one user. */
export const RECORDS_MAX = 20_000;
/** Bytes of JSON a plugin may keep for one user, all its records together. */
export const RECORDS_MAX_BYTES = 20 * 1024 * 1024;
/** Longest title of a record, in characters: a longer one is cut. */
export const RECORD_TITLE_MAX = 200;
/** Most records one `list` returns. */
export const RECORDS_LIST_MAX = 1000;
const RECORDS_LIST_DEFAULT = 100;

/** A record, as `records` gives it back. */
export interface PluginRecord<T = unknown> {
  kind: string;
  id: string;
  /** The record it belongs to (the chat of a message), or null. */
  parent: string | null;
  title: string;
  data: T;
  /** Bytes of `data` as stored (JSON), counted in the limits. */
  size: number;
  /** Milliseconds since 1970. Kept when the record is replaced. */
  createdAt: number;
  /** Milliseconds since 1970. */
  updatedAt: number;
}

/** What a plugin keeps for one user, and the limits. */
export interface PluginRecordUsage {
  records: number;
  bytes: number;
  maxRecords: number;
  maxBytes: number;
  maxRecordBytes: number;
}

/**
 * A plugin's records, by user and kind. `kind` names the sort of record (1 to 64 letters, digits, "_", ".", ":" or
 * "-"); `id` and `parent` are any text of 1 to 200 characters without control characters. A wrong argument throws a
 * TypeError.
 */
export interface PluginRecords {
  /**
   * The user's records of a kind, newest first, at most `limit` (100 by default, 1,000 at most): all of them, or those
   * under `parent` (null: those under none). `before`: the id of a record of this kind, to read on with the ones made
   * before it (none if it is gone).
   */
  list: <T = unknown>(userId: string, kind: string, opts?: { parent?: string | null; limit?: number; before?: string }) => PluginRecord<T>[];
  get: <T = unknown>(userId: string, kind: string, id: string) => PluginRecord<T> | null;
  /**
   * Keeps `data` (any JSON value) as a record, in place of the one of that kind and id if there is one. `title` and
   * `parent` left out stay as they were (none, for a new record). Returns the record as kept.
   */
  put: <T = unknown>(userId: string, kind: string, id: string, data: T, opts?: { title?: string; parent?: string | null }) => PluginRecord<T>;
  /** Deletes a record; whether there was one. The records under it stay: see `deleteWhere`. */
  delete: (userId: string, kind: string, id: string) => boolean;
  /** Deletes the user's records of a kind under `parent` (null: those under none); how many. */
  deleteWhere: (userId: string, kind: string, where: { parent: string | null }) => number;
  /** Deletes every record of the user, or those of one kind; how many. */
  clear: (userId: string, kind?: string) => number;
  /** How many records of a kind the user has: all of them, or those under `parent` (null: under none). */
  count: (userId: string, kind: string, opts?: { parent?: string | null }) => number;
  /** What the user's records take, all kinds together, and the limits. */
  usage: (userId: string) => PluginRecordUsage;
  /** The users who have records, for a clean-up that goes through them all (an age limit…). */
  users: () => string[];
}

const RECORD_KIND = /^[A-Za-z0-9][\w.:-]{0,63}$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

function recordUser(userId: unknown): string {
  if (typeof userId !== "string" || !userId) throw new TypeError("records: a user id is needed");
  return userId;
}

function recordKind(kind: unknown): string {
  if (typeof kind !== "string" || !RECORD_KIND.test(kind)) {
    throw new TypeError(`records: invalid kind ${JSON.stringify(kind)} (1 to 64 letters, digits, "_", ".", ":" or "-")`);
  }
  return kind;
}

function recordKey(value: unknown, what: string): string {
  if (typeof value !== "string" || !value || value.length > 200 || CONTROL_CHARS.test(value)) {
    throw new TypeError(`records: invalid ${what} (1 to 200 characters, without control characters)`);
  }
  return value;
}

/** A `parent` option: undefined (any), null (none) or a record's id. */
function recordParent(parent: unknown): string | null | undefined {
  return parent === undefined || parent === null ? parent : recordKey(parent, "parent");
}

function recordTitle(title: unknown): string {
  if (typeof title !== "string") throw new TypeError("records: a title is text");
  if (title.length <= RECORD_TITLE_MAX) return title;
  const cut = title.slice(0, RECORD_TITLE_MAX);
  // Not half of a character written with two code units (an emoji…).
  return /[\ud800-\udbff]$/.test(cut) ? cut.slice(0, -1) : cut;
}

interface RecordRow {
  kind: string;
  id: string;
  parent: string | null;
  title: string;
  data: string;
  size: number;
  createdAt: number;
  updatedAt: number;
}

const RECORD_COLUMNS = `kind, id, parent, title, data, size, created_at AS createdAt, updated_at AS updatedAt`;

// `any`: the data is whatever the plugin kept, typed by the caller of list, get or put.
const toRecord = (r: RecordRow): PluginRecord<any> => ({
  kind: r.kind,
  id: r.id,
  parent: r.parent,
  title: r.title,
  data: JSON.parse(r.data),
  size: r.size,
  createdAt: Number(r.createdAt),
  updatedAt: Number(r.updatedAt),
});

/**
 * The records of one plugin (plugin_records). Listed by when they were made, then by the order they were written in
 * (rowid, which replacing a record keeps), so that records made in the same millisecond keep their order. The limits
 * are checked in the transaction that writes, against what the user already has.
 */
function pluginRecords(db: Db, pluginId: string, pluginName: () => string): PluginRecords {
  const sql = db.$client;
  const totals = (userId: string) =>
    sql
      .prepare(`SELECT count(*) AS records, coalesce(sum(size), 0) AS bytes FROM plugin_records WHERE plugin_id = ? AND user_id = ?`)
      .get(pluginId, userId) as {
      records: number;
      bytes: number;
    };
  const full = (limit: "records" | "bytes") =>
    new HttpError(409, "plugin_storage_full", t("error.pluginStorageFull", { plugin: pluginName() }), {
      limit,
      maxRecords: RECORDS_MAX,
      maxBytes: RECORDS_MAX_BYTES,
    });
  /** The records of a kind, under a parent when one is given (null: under none). */
  const scope = (userId: string, kind: string, parent: string | null | undefined) => {
    const where = ["plugin_id = ?", "user_id = ?", "kind = ?"];
    const args: unknown[] = [pluginId, recordUser(userId), recordKind(kind)];
    if (parent !== undefined) {
      where.push("parent IS ?");
      args.push(parent);
    }
    return { where, args };
  };
  const write = sql.transaction(
    (userId: string, kind: string, id: string, json: string, size: number, title: string | undefined, parent: string | null | undefined) => {
      if (!sql.prepare(`SELECT 1 FROM users WHERE id = ?`).get(userId)) throw new Error("records: unknown user");
      const old = sql.prepare(`SELECT size FROM plugin_records WHERE plugin_id = ? AND user_id = ? AND kind = ? AND id = ?`).get(pluginId, userId, kind, id) as
        { size: number } | undefined;
      const now = totals(userId);
      if (!old && now.records + 1 > RECORDS_MAX) throw full("records");
      // A record that doesn't grow is always kept: it frees room or takes none more.
      if (size > (old?.size ?? 0) && now.bytes - (old?.size ?? 0) + size > RECORDS_MAX_BYTES) throw full("bytes");
      const at = Date.now();
      const set = ["data = excluded.data", "size = excluded.size", "updated_at = excluded.updated_at"];
      if (title !== undefined) set.push("title = excluded.title");
      if (parent !== undefined) set.push("parent = excluded.parent");
      return sql
        .prepare(
          `INSERT INTO plugin_records (plugin_id, user_id, kind, id, parent, title, data, size, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (plugin_id, user_id, kind, id) DO UPDATE SET ${set.join(", ")}
           RETURNING ${RECORD_COLUMNS}`,
        )
        .get(pluginId, userId, kind, id, parent ?? null, title ?? "", json, size, at, at) as RecordRow;
    },
  );
  return {
    list: (userId, kind, opts = {}) => {
      const { where, args } = scope(userId, kind, recordParent(opts.parent));
      if (opts.before !== undefined) {
        const from = sql
          .prepare(`SELECT created_at AS createdAt, rowid AS rid FROM plugin_records WHERE plugin_id = ? AND user_id = ? AND kind = ? AND id = ?`)
          .get(pluginId, userId, kind, recordKey(opts.before, "before")) as { createdAt: number; rid: number } | undefined;
        if (!from) return [];
        where.push("(created_at < ? OR (created_at = ? AND rowid < ?))");
        args.push(from.createdAt, from.createdAt, from.rid);
      }
      const n = Number(opts.limit ?? RECORDS_LIST_DEFAULT);
      const limit = Number.isNaN(n) ? RECORDS_LIST_DEFAULT : Math.min(RECORDS_LIST_MAX, Math.max(1, Math.floor(n)));
      const rows = sql
        .prepare(`SELECT ${RECORD_COLUMNS} FROM plugin_records WHERE ${where.join(" AND ")} ORDER BY created_at DESC, rowid DESC LIMIT ?`)
        .all(...args, limit) as RecordRow[];
      return rows.map((r) => toRecord(r));
    },
    get: (userId, kind, id) => {
      const row = sql
        .prepare(`SELECT ${RECORD_COLUMNS} FROM plugin_records WHERE plugin_id = ? AND user_id = ? AND kind = ? AND id = ?`)
        .get(pluginId, recordUser(userId), recordKind(kind), recordKey(id, "id")) as RecordRow | undefined;
      return row ? toRecord(row) : null;
    },
    put: (userId, kind, id, data, opts = {}) => {
      const user = recordUser(userId);
      const k = recordKind(kind);
      const key = recordKey(id, "id");
      const parent = recordParent(opts.parent);
      const title = opts.title === undefined ? undefined : recordTitle(opts.title);
      const json = JSON.stringify(data) as string | undefined;
      if (json === undefined) throw new TypeError("records: data must be a JSON value");
      const size = Buffer.byteLength(json, "utf8");
      if (size > RECORD_MAX_BYTES) {
        throw new HttpError(413, "record_too_large", t("error.pluginRecordTooLarge", { plugin: pluginName(), max: RECORD_MAX_BYTES / 1024 / 1024 }), {
          maxRecordBytes: RECORD_MAX_BYTES,
        });
      }
      return toRecord(write(user, k, key, json, size, title, parent));
    },
    delete: (userId, kind, id) =>
      sql
        .prepare(`DELETE FROM plugin_records WHERE plugin_id = ? AND user_id = ? AND kind = ? AND id = ?`)
        .run(pluginId, recordUser(userId), recordKind(kind), recordKey(id, "id")).changes > 0,
    deleteWhere: (userId, kind, where) => {
      if (!where || typeof where !== "object" || !("parent" in where)) throw new TypeError("records: deleteWhere needs { parent }");
      const { where: cond, args } = scope(userId, kind, recordParent(where.parent));
      return sql.prepare(`DELETE FROM plugin_records WHERE ${cond.join(" AND ")}`).run(...args).changes;
    },
    clear: (userId, kind) => {
      const user = recordUser(userId);
      if (kind === undefined) return sql.prepare(`DELETE FROM plugin_records WHERE plugin_id = ? AND user_id = ?`).run(pluginId, user).changes;
      return sql.prepare(`DELETE FROM plugin_records WHERE plugin_id = ? AND user_id = ? AND kind = ?`).run(pluginId, user, recordKind(kind)).changes;
    },
    count: (userId, kind, opts = {}) => {
      const { where, args } = scope(userId, kind, recordParent(opts.parent));
      return (sql.prepare(`SELECT count(*) AS n FROM plugin_records WHERE ${where.join(" AND ")}`).get(...args) as { n: number }).n;
    },
    usage: (userId) => ({ ...totals(recordUser(userId)), maxRecords: RECORDS_MAX, maxBytes: RECORDS_MAX_BYTES, maxRecordBytes: RECORD_MAX_BYTES }),
    users: () =>
      (sql.prepare(`SELECT DISTINCT user_id AS userId FROM plugin_records WHERE plugin_id = ? ORDER BY user_id`).all(pluginId) as { userId: string }[]).map(
        (r) => r.userId,
      ),
  };
}

// --- AI runs (ServerPluginApi.ai) ------------------------------------------------------------------

/** Checks what a plugin gives as its AI service: plain JavaScript may give anything. */
function checkProvider(provider: AiProvider): AiProvider {
  const given = (provider ?? {}) as unknown as Record<string, unknown>;
  for (const name of ["info", "budget", "complete"]) if (typeof given[name] !== "function") throw new TypeError(`ai.provide: the service needs ${name}()`);
  for (const name of ["retrieve", "search"]) {
    if (given[name] !== undefined && typeof given[name] !== "function") throw new TypeError(`ai.provide: ${name} must be a function`);
  }
  return provider;
}

/** The runs a plugin can start and follow: those of conversations only. */
function pluginRuns(db: Db): PluginAi["runs"] {
  const engine = (): AiRuns => {
    const runs = aiRunsOf(db);
    if (!runs) throw new HttpError(409, "ai_unavailable", t("error.aiUnavailable"));
    return runs;
  };
  const get = (userId: string, id: string) => {
    const run = engine().get(userId, id);
    return run?.origin === "chat" ? run : null;
  };
  return {
    start: async (userId, input) => {
      // Scripts and apps have their own model: they don't start runs of this one.
      if (currentTokenScope()) throw new HttpError(403, "token_not_allowed", t("error.tokenNotAllowed"));
      return engine().start(userId, { ...input, origin: "chat" });
    },
    get,
    cancel: (userId, id) => !!get(userId, id) && engine().cancel(userId, id),
    delete: (userId, by) => {
      const { id, originId, all } = (by ?? {}) as { id?: unknown; originId?: unknown; all?: unknown };
      if (typeof id === "string" && id) return engine().delete(userId, { origin: "chat", id });
      if (typeof originId === "string" && originId) return engine().delete(userId, { origin: "chat", originId });
      if (all === true) return engine().delete(userId, { origin: "chat" });
      throw new TypeError("ai.runs.delete needs { id }, { originId } or { all: true }");
    },
  };
}

/** Types a plugin route may send to be shown in the browser; anything else is downloaded. */
const INLINE_PLUGIN_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"]);

interface Route {
  method: Method;
  parts: string[];
  handler: (req: PluginRequest) => unknown;
  public: boolean;
}

interface Runtime {
  routes: Route[];
  timers: NodeJS.Timeout[];
  formulas: { info: PluginFormulaFunction; remove: () => void }[];
  account?: { describe: (userId: string) => string | null; disconnect: (userId: string) => unknown };
  /** Its AI service, handed to the runs once the plugin has started, and what takes it back. */
  ai?: AiProvider;
  withdrawAi?: () => void;
  started?: boolean;
  /** Stopped, maybe while it was still starting: what it asks for from then on isn't set up. */
  closed?: boolean;
  deactivate?: () => unknown;
}

interface Installed {
  manifest: PluginManifest;
  dir: string;
  builtin: boolean;
  runtime: Runtime | null;
  error: string | null;
}

export class PluginManager {
  private installed = new Map<string, Installed>();
  /** Plugin folders that couldn't be read, with why. */
  readonly broken: { dir: string; error: string }[] = [];
  private key: Buffer;
  private userKey: Buffer;

  constructor(
    private db: Db,
    private opts: {
      dirs: { path: string; builtin: boolean }[];
      dataDir: string;
      appSecret: string;
      log: FastifyBaseLogger;
      maxUploadMb: number;
      appUrl: string;
      /** Calls the API in the process, as the given user, for the given plugin (whose changes count as an integration's). */
      inject: (userId: string, method: Method, path: string, body: unknown, pluginId: string) => Promise<{ status: number; json: any }>;
      /** Called after a plugin attached a file (to read its text for search). */
      onAttachment?: () => void;
      /** Tells a person of an answer that came while they were away (ai.tellAnswer). */
      tellAnswer?: (userId: string, news: AnswerNews) => Promise<void>;
      /** Lets administrators install and remove plugins from the interface (PLUGIN_INSTALL). */
      allowInstall?: boolean;
    },
  ) {
    // Kept from Nootion: part of the key for stored secrets; never rename.
    this.key = secretKey(opts.appSecret, "nootion-plugin-settings");
    this.userKey = secretKey(opts.appSecret, "nootion-plugin-user-data");
  }

  /** Reads every manifest, then starts the enabled plugins. */
  async start() {
    for (const { path: root, builtin } of this.opts.dirs) {
      for (const dir of this.folders(root)) this.load(dir, builtin);
    }
    noteKeptCalendars(this.db, path.join(this.opts.dataDir, "plugin-data"));
    for (const p of this.installed.values()) if (this.isEnabled(p)) await this.activate(p);
  }

  /** Plugin folders (those holding a manifest.json) of a root, by name. */
  private folders(root: string): string[] {
    if (!fs.existsSync(root)) return [];
    return fs
      .readdirSync(root, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith(".") && fs.existsSync(path.join(root, e.name, "manifest.json")))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((e) => path.join(root, e.name));
  }

  /** Reads a plugin folder's manifest; a folder that can't be read goes in `broken`. */
  private load(dir: string, builtin: boolean): Installed | null {
    try {
      const p = { manifest: this.readManifest(dir), dir, builtin, runtime: null, error: null };
      if (this.installed.has(p.manifest.id)) throw new Error(`plugin "${p.manifest.id}" is already installed elsewhere`);
      this.installed.set(p.manifest.id, p);
      return p;
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      this.broken.push({ dir, error });
      this.opts.log.warn(`Plugin skipped (${dir}): ${error}`);
      return null;
    }
  }

  private readManifest(dir: string): PluginManifest {
    const manifest = pluginManifestSchema.parse(JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8")));
    for (const f of [manifest.server, manifest.client]) if (f) this.resolveFile(dir, f);
    return manifest;
  }

  async stop() {
    for (const p of this.installed.values()) await this.deactivate(p);
  }

  /** A file of the plugin; refuses paths that leave its folder. */
  private resolveFile(dir: string, file: string): string {
    const full = path.resolve(dir, file);
    if (!full.startsWith(dir + path.sep)) throw new Error(`file outside the plugin folder: ${file}`);
    if (!fs.existsSync(full)) throw new Error(`fichier introuvable : ${file}`);
    return full;
  }

  private row(id: string) {
    return this.db.select().from(plugins).where(eq(plugins.id, id)).get();
  }

  private isEnabled(p: Installed): boolean {
    const row = this.row(p.manifest.id);
    return row ? row.enabled : p.builtin && p.manifest.enabledByDefault;
  }

  // --- Settings ---------------------------------------------------------------------------------

  private encrypt(value: string): string {
    return encryptSecret(this.key, value);
  }

  private decrypt(value: string): string | null {
    return decryptSecret(this.key, value);
  }

  /** Setting values with defaults filled in and passwords decrypted. */
  private settingsOf(p: Installed): Record<string, unknown> {
    const stored = this.row(p.manifest.id)?.settings ?? {};
    const out: Record<string, unknown> = {};
    for (const s of p.manifest.settings) {
      const v = stored[s.key];
      if (s.type === "password") out[s.key] = typeof v === "string" ? this.decrypt(v) : null;
      else out[s.key] = v ?? s.default ?? (s.type === "boolean" ? false : null);
    }
    return out;
  }

  private checkValue(s: PluginManifest["settings"][number], v: string | number | boolean): string | number | boolean {
    const bad = () => new HttpError(400, "invalid_setting", t("error.invalidValue", { name: localized(s.label) }));
    switch (s.type) {
      case "boolean":
        if (typeof v !== "boolean") throw bad();
        return v;
      case "number":
        if (typeof v !== "number" || !Number.isFinite(v)) throw bad();
        if (!inRange(s, v)) throw new HttpError(400, "invalid_setting", rangeText(s));
        return v;
      case "select":
        if (typeof v !== "string" || !s.options?.some((o) => o.value === v)) throw bad();
        return v;
      default:
        if (typeof v !== "string") throw bad();
        return v;
    }
  }

  // --- Lifecycle --------------------------------------------------------------------------------

  /**
   * Starts a plugin with its settings as they are now, in the place of the one that runs (two changes at a time). Not one
   * that was turned off, replaced or removed while the one before it took its time to stop.
   */
  private async activate(p: Installed) {
    while (p.runtime) await this.deactivate(p);
    if (this.installed.get(p.manifest.id) !== p || !this.isEnabled(p)) return;
    const runtime: Runtime = { routes: [], timers: [], formulas: [] };
    p.runtime = runtime;
    p.error = null;
    const id = p.manifest.id;
    if (!p.manifest.server) return;
    const dataDir = path.join(this.opts.dataDir, "plugin-data", id);
    const log = this.opts.log;
    /** What a person wrote about themselves, while this plugin's service is the one that answers them. */
    const aboutOf = (userId: string) => (runtime.ai && aiRunsOf(this.db)?.provider() === runtime.ai && !currentTokenScope() ? aboutMe(this.db, userId) : "");
    const api: ServerPluginApi = {
      id,
      settings: this.settingsOf(p),
      dataDir,
      log: {
        info: (m) => log.info(`[plugin ${id}] ${m}`),
        warn: (m) => log.warn(`[plugin ${id}] ${m}`),
        error: (m) => log.error(`[plugin ${id}] ${m}`),
      },
      route: (method, routePath, handler, opts) => {
        if (!routePath.startsWith("/")) throw new Error('A route path starts with "/".');
        runtime.routes.push({ method, parts: routePath.split("/").filter(Boolean), handler, public: !!opts?.public });
      },
      every: (ms, task) => {
        if (runtime.closed) return;
        const t = setInterval(
          () => {
            Promise.resolve()
              .then(task)
              .catch((e) => log.error(`[plugin ${id}] task: ${e instanceof Error ? e.message : e}`));
          },
          Math.max(1000, ms),
        );
        t.unref();
        runtime.timers.push(t);
      },
      formulaFunction: (name, spec) => {
        if (runtime.closed) return;
        const remove = registerFormulaFunction(name, { min: spec.min, max: spec.max, help: spec.help, run: (args) => spec.run(args) });
        runtime.formulas.push({ info: { name, min: spec.min, max: spec.max === Infinity ? 99 : spec.max, help: spec.help }, remove });
      },
      pages: {
        role: (userId, pageId) => getPageRole(this.db, userId, pageId),
        readable: (userId, pageIds) => {
          const reader = pageReader(this.db, userId);
          return pageIds.filter((pageId) => typeof pageId === "string" && atLeast(reader.role(pageId), "viewer"));
        },
        within: (pageId) => pagesWithin(this.db, pageId),
        exists: (pageId) => typeof pageId === "string" && !!this.db.$client.prepare(`SELECT 1 FROM pages WHERE id = ?`).get(pageId),
      },
      content: {
        changed: (after, limit = 200) => changedContent(this.db, after, limit),
        ids: () =>
          (this.db.$client.prepare(`SELECT id FROM pages WHERE deleted_at IS NULL AND template = 0 AND kind <> 'block'`).all() as { id: string }[]).map(
            (r) => r.id,
          ),
        databases: (userId, opts) => readableDatabases(this.db, userId, { within: opts?.within }),
        databasesOn: (userId, pageIds) => databasesOn(this.db, userId, pageIds),
        rows: (userId, databaseId, opts) => readDatabaseRows(this.db, userId, databaseId, { within: opts?.within, room: opts?.room }),
        fromOutside: (databaseIds) => noteOutside(this.db, Array.isArray(databaseIds) ? databaseIds : []),
      },
      HttpError,
      locale: currentLocale,
      userSecrets: {
        get: (userId) => this.getUserSecret(id, userId),
        set: (userId, value) => this.setUserSecret(id, userId, value),
        delete: (userId) => {
          this.db
            .delete(pluginUserData)
            .where(and(eq(pluginUserData.pluginId, id), eq(pluginUserData.userId, userId)))
            .run();
        },
      },
      records: pluginRecords(this.db, id, () => localized(p.manifest.name)),
      attachments: { create: (input) => this.createAttachment(input) },
      binary: (data, contentType) => new PluginBinary(data, contentType),
      redirect: (url) => new PluginRedirect(url),
      stream: (data, contentType = "text/plain; charset=utf-8", headers) =>
        new PluginStream(data instanceof Readable ? data : Readable.from(data, { objectMode: false }), contentType, headers),
      markdown: (text) => parseMarkdown(String(text ?? "")).content ?? [],
      appUrl: this.opts.appUrl,
      net: { request: outboundRequest, isPrivateAddress },
      request: async (userId, method, apiPath, body) => {
        if (!apiPath.startsWith("/")) throw new Error('An API path starts with "/".');
        const res = await this.opts.inject(userId, method, apiPath, body, id);
        if (res.status >= 400) throw new HttpError(res.status, res.json?.error ?? "error", res.json?.message ?? `HTTP ${res.status}`);
        return res.json;
      },
      connectedAccount: (spec) => {
        runtime.account = spec;
      },
      ai: {
        provide: (provider) => {
          runtime.ai = checkProvider(provider);
          this.provideAi(p, runtime);
        },
        fence: aiFence,
        runs: pluginRuns(this.db),
        quick: async (userId, question) => {
          // As for a run: scripts and apps have their own model.
          if (currentTokenScope()) throw new HttpError(403, "token_not_allowed", t("error.tokenNotAllowed"));
          const engine = aiRunsOf(this.db);
          if (!engine) throw new HttpError(409, "ai_unavailable", t("error.aiUnavailable"));
          return engine.quick(userId, { ...question, about: aboutOf(userId) }, currentLocale());
        },
        lookLimits: AI_LOOK_LIMITS,
        webGuard: (userId) => {
          const { web, search, searchHost } = webGuard(this.db, userId, aiRunsOf(this.db)?.provider() ?? null);
          // Scripts and apps have their own model: they look nothing up with this one.
          return { web: web && !currentTokenScope(), search, searchHost };
        },
        about: (userId) => aboutPrompt(aboutOf(userId)),
        read: (userId, turns) => aiRunsOf(this.db)?.answerRead(userId, turns) ?? { outside: true, others: [] },
        isUndo: (message) => typeof message === "string" && undoWords(message) !== null,
        namesTheWeb: (message) => typeof message === "string" && namesTheWeb(withoutOwnAddresses(message, this.opts.appUrl)),
        refusesTheWeb: (message) => typeof message === "string" && refusesTheWeb(message),
        holdsAddress: (message) => typeof message === "string" && holdsAddress(message, this.opts.appUrl),
        plainConsent: (message) => typeof message === "string" && plainConsent(message),
        asked: (userId, askId) => aiRunsOf(this.db)?.asked(userId, askId) ?? null,
        changes: (userId, answer) => aiRunsOf(this.db)?.changes(userId, answer) ?? [],
        noteOf: (userId, answer) => answerNote(this.db, userId, answer),
        placed: (userId, pageId, read) => {
          if (!atLeast(getPageRole(this.db, userId, pageId), "editor")) return;
          if (!isOutside(this.db, pageId) && readsOutside(this.db, read)) noteOutside(this.db, [pageId], "answer");
          noteRead(this.db, userId, pageId, Array.isArray(read?.others) ? read.others.filter((id): id is string => typeof id === "string") : []);
        },
        tellAnswer: (userId, news) =>
          void this.opts.tellAnswer?.(userId, news).catch((e) => log.warn(`[plugin ${id}] notice of an answer: ${e instanceof Error ? e.message : e}`)),
      },
    };
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      // The query string makes Node load the code again after an update or a restart of the plugin.
      const mod = await import(`${pathToFileURL(this.resolveFile(p.dir, p.manifest.server)).href}?v=${Date.now()}`);
      const activate = mod.activate ?? mod.default;
      if (typeof activate !== "function") throw new Error("the server code must export an activate(whispmind) function");
      const result = await activate(api);
      runtime.deactivate = typeof mod.deactivate === "function" ? mod.deactivate : typeof result === "function" ? result : undefined;
      if (runtime.closed) return await this.close(p, runtime);
      runtime.started = true;
      this.provideAi(p, runtime);
    } catch (e) {
      // Stopped while it was starting: its error isn't the one of the plugin that took its place.
      if (runtime.closed) return;
      p.error = e instanceof Error ? e.message : String(e);
      log.error(`Plugin ${id}: failed to start: ${p.error}`);
      await this.deactivate(p);
      p.error ??= "failed to start";
    }
  }

  /**
   * Hands a plugin's AI service to the runs. Not before the plugin has started (runs that waited for a service go on at
   * once, and would use one half set up), nor once it has stopped (it would stay with nothing to take it back).
   */
  private provideAi(p: Installed, runtime: Runtime) {
    if (!runtime.ai || !runtime.started || p.runtime !== runtime) return;
    runtime.withdrawAi = aiRunsOf(this.db)?.provide(runtime.ai);
  }

  /** Stops the plugin that runs. Another change may start it again while it stops: `while (p.runtime)` until none runs. */
  private async deactivate(p: Installed) {
    const r = p.runtime;
    if (!r) return;
    p.runtime = null;
    await this.close(p, r);
  }

  /** Takes back what a plugin set up. Done again for one stopped while it was starting, once it knows how to stop. */
  private async close(p: Installed, r: Runtime) {
    r.closed = true;
    // First, so that the runs stop their calls and wait for the next service, instead of failing with this one.
    r.withdrawAi?.();
    for (const t of r.timers.splice(0)) clearInterval(t);
    for (const f of r.formulas.splice(0)) f.remove();
    try {
      await r.deactivate?.();
    } catch (e) {
      this.opts.log.warn(`Plugin ${p.manifest.id}: error while stopping: ${e instanceof Error ? e.message : e}`);
    }
  }

  // --- Per-user data and files ----------------------------------------------------------------

  /**
   * What plugins keep, for the sweep of unused attached files (attachment-uses.ts), which must not delete a file a
   * plugin may still name: each user's data, decrypted (a value that can't be decrypted can't be read by its plugin
   * either), and the folder that holds the plugins' own files. `foreign`: the plugins that didn't come with Whispmind
   * and are installed, couldn't be read, or left settings, user data or files behind. What they keep, and where,
   * can't be told: while there are any, the sweep deletes nothing.
   */
  storedForSweep(): { texts: string[]; folder: string; foreign: string[] } {
    const builtin = new Set([...this.installed.values()].filter((p) => p.builtin).map((p) => p.manifest.id));
    const folder = path.join(this.opts.dataDir, "plugin-data");
    const ids = new Set<string>([...this.installed.keys()]);
    for (const row of this.db.select({ id: plugins.id }).from(plugins).all()) ids.add(row.id);
    const texts: string[] = [];
    for (const row of this.db.select().from(pluginUserData).all()) {
      ids.add(row.pluginId);
      const text = decryptSecret(this.userKey, row.value);
      if (text !== null) texts.push(text);
    }
    if (fs.existsSync(folder)) for (const e of fs.readdirSync(folder, { withFileTypes: true })) ids.add(e.name);
    const foreign = [...ids].filter((id) => !builtin.has(id));
    // A plugin folder that couldn't be read, outside the plugins that come with Whispmind.
    const builtinRoots = this.opts.dirs.filter((d) => d.builtin).map((d) => path.resolve(d.path));
    for (const b of this.broken) if (!builtinRoots.includes(path.dirname(path.resolve(b.dir)))) foreign.push(path.basename(b.dir));
    return { texts, folder, foreign };
  }

  private getUserSecret(pluginId: string, userId: string): unknown {
    const row = this.db
      .select()
      .from(pluginUserData)
      .where(and(eq(pluginUserData.pluginId, pluginId), eq(pluginUserData.userId, userId)))
      .get();
    const text = row ? decryptSecret(this.userKey, row.value) : null;
    return text === null ? null : JSON.parse(text);
  }

  private setUserSecret(pluginId: string, userId: string, value: unknown) {
    const encrypted = encryptSecret(this.userKey, JSON.stringify(value ?? null));
    this.db
      .insert(pluginUserData)
      .values({ pluginId, userId, value: encrypted, updatedAt: new Date() })
      .onConflictDoUpdate({ target: [pluginUserData.pluginId, pluginUserData.userId], set: { value: encrypted, updatedAt: new Date() } })
      .run();
  }

  private async createAttachment(input: Parameters<ServerPluginApi["attachments"]["create"]>[0]): Promise<PluginAttachment> {
    requirePageRole(this.db, input.userId, input.pageId, "editor");
    const max = this.opts.maxUploadMb * 1024 * 1024;
    const source = Buffer.isBuffer(input.data)
      ? Readable.from([input.data])
      : input.data instanceof Readable
        ? input.data
        : Readable.fromWeb(input.data as never);
    const id = randomUUID();
    const store = fileStore(this.opts.dataDir);
    const tmp = await streamToTemp(store, source, max, () => new HttpError(413, "too_large", t("error.fileTooLarge", { max: max / 1024 / 1024 })));
    const size = await store.putFile(id, tmp.file);
    const filename = cutFileName(plainFileName((input.filename || "file").replace(/[\\/\r\n]/g, "_")));
    const mimeType = input.mimeType.split(";")[0]!.trim().toLowerCase() || "application/octet-stream";
    this.db.insert(attachments).values({ id, pageId: input.pageId, filename, mimeType, size, createdBy: input.userId }).run();
    this.opts.onAttachment?.();
    return { id, filename, mimeType, size, url: `/api/attachments/${id}` };
  }

  // --- Admin ------------------------------------------------------------------------------------

  adminList(): AdminPluginInfo[] {
    return [...this.installed.values()].map((p) => this.adminInfo(p));
  }

  private adminInfo(p: Installed): AdminPluginInfo {
    const stored = this.row(p.manifest.id)?.settings ?? {};
    const values: AdminPluginInfo["values"] = {};
    const current = this.settingsOf(p);
    for (const s of p.manifest.settings) {
      values[s.key] = s.type === "password" ? { set: typeof stored[s.key] === "string" } : (current[s.key] as string | number | boolean);
    }
    return {
      id: p.manifest.id,
      name: localized(p.manifest.name),
      version: p.manifest.version,
      description: localized(p.manifest.description),
      summary: p.manifest.summary === undefined ? null : localized(p.manifest.summary),
      author: p.manifest.author ?? null,
      homepage: p.manifest.homepage ?? null,
      builtin: p.builtin,
      enabled: this.isEnabled(p),
      error: p.error,
      settings: p.manifest.settings.map(localizeSetting),
      values,
    };
  }

  // --- Installing -------------------------------------------------------------------------------

  /** The folder of plugins added by the administrator (<DATA_DIR>/plugins). */
  get installDir(): string | null {
    return this.opts.dirs.find((d) => !d.builtin)?.path ?? null;
  }

  /** Whether plugins may be installed and removed from the interface. */
  get canInstall(): boolean {
    return this.opts.allowInstall !== false && !!this.installDir;
  }

  private requireInstall(): string {
    const root = this.installDir;
    if (!this.canInstall || !root) throw new HttpError(403, "plugin_install_off", t("plugins.installError.off"));
    return path.resolve(root);
  }

  /**
   * Installs or updates a plugin from a .zip archive, without restarting: it is unpacked and checked aside, then takes
   * the place of the plugin's folder in one move. A new plugin stays off until the administrator turns it on; an
   * updated one keeps its settings and is restarted if it was on. Plugins that ship with Whispmind can't be replaced.
   */
  async install(archive: string): Promise<{ plugin: AdminPluginInfo; updated: boolean }> {
    const root = this.requireInstall();
    fs.mkdirSync(root, { recursive: true });
    // In the same folder as the plugins, so that moving it into place is a rename, not a copy.
    const work = fs.mkdtempSync(path.join(root, ".install-"));
    try {
      const unpacked = await unpackPluginArchive(archive, path.join(work, "new"));
      let manifest: PluginManifest;
      try {
        manifest = this.readManifest(unpacked);
      } catch (e) {
        throw new HttpError(400, "invalid_manifest", t("plugins.installError.manifest", { error: describeError(e) }));
      }
      const id = manifest.id;
      const existing = this.installed.get(id);
      if (existing?.builtin) throw new HttpError(409, "builtin_plugin", t("plugins.installError.builtin", { id }));
      const taken = new Set([...this.installed.values()].filter((p) => p !== existing).map((p) => p.dir));
      let dest = existing?.dir ?? path.join(root, id);
      for (let n = 2; taken.has(dest); n++) dest = path.join(root, `${id}-${n}`);

      while (existing?.runtime) await this.deactivate(existing);
      const old = path.join(work, "old");
      if (fs.existsSync(dest)) fs.renameSync(dest, old);
      try {
        fs.renameSync(unpacked, dest);
      } catch (e) {
        if (fs.existsSync(old)) fs.renameSync(old, dest);
        if (existing && this.isEnabled(existing)) await this.activate(existing);
        throw e;
      }
      // A folder of that name that couldn't be read before has just been replaced.
      this.forgetBroken(dest);
      const p: Installed = { manifest, dir: dest, builtin: false, runtime: null, error: null };
      this.installed.set(id, p);
      if (this.isEnabled(p)) await this.activate(p);
      return { plugin: this.adminInfo(p), updated: !!existing };
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  }

  /** Stops a plugin added by the administrator and deletes its folder. Its settings stay, for a later reinstall. */
  async uninstall(id: string) {
    const root = this.requireInstall();
    const p = this.installed.get(id);
    if (!p) throw notFound();
    if (p.builtin || path.dirname(path.resolve(p.dir)) !== root) {
      throw new HttpError(409, "builtin_plugin", t("plugins.installError.builtinUninstall"));
    }
    while (p.runtime) await this.deactivate(p);
    this.installed.delete(id);
    if (this.row(id)) this.db.update(plugins).set({ enabled: false }).where(eq(plugins.id, id)).run();
    fs.rmSync(p.dir, { recursive: true, force: true });
  }

  /**
   * Looks at the plugin folders again, for plugins copied or removed by hand: new folders are read (and started if
   * they were on before), plugins whose folder is gone are stopped, and those whose version changed are restarted.
   */
  async rescan(): Promise<{ added: string[]; updated: string[]; removed: string[] }> {
    const out = { added: [] as string[], updated: [] as string[], removed: [] as string[] };
    for (const p of [...this.installed.values()]) {
      if (p.builtin) continue;
      if (!fs.existsSync(path.join(p.dir, "manifest.json"))) {
        while (p.runtime) await this.deactivate(p);
        this.installed.delete(p.manifest.id);
        out.removed.push(p.manifest.id);
        continue;
      }
      let manifest: PluginManifest;
      try {
        manifest = this.readManifest(p.dir);
      } catch {
        continue; // Half copied, perhaps: it keeps running as it was.
      }
      if (manifest.id !== p.manifest.id || manifest.version === p.manifest.version) continue;
      const wasOn = !!p.runtime;
      await this.deactivate(p);
      p.manifest = manifest;
      if (wasOn) await this.activate(p);
      out.updated.push(manifest.id);
    }
    this.broken.length = 0;
    const known = new Set([...this.installed.values()].map((p) => p.dir));
    for (const { path: root, builtin } of this.opts.dirs) {
      for (const dir of this.folders(root)) {
        if (known.has(dir)) continue;
        const p = this.load(dir, builtin);
        if (!p) continue;
        out.added.push(p.manifest.id);
        if (this.isEnabled(p)) await this.activate(p);
      }
    }
    return out;
  }

  private forgetBroken(dir: string) {
    const kept = this.broken.filter((b) => b.dir !== dir);
    this.broken.splice(0, this.broken.length, ...kept);
  }

  /**
   * Turns a plugin on or off and / or changes its settings; a running plugin restarts with the new settings. Returns
   * the keys of the saved secrets the change dropped (see `tiedTo`).
   */
  async update(id: string, input: { enabled?: boolean; values?: Record<string, string | number | boolean | null> }): Promise<{ dropped: string[] }> {
    const p = this.installed.get(id);
    if (!p) throw notFound();
    const before = this.row(id)?.settings ?? {};
    const settings = { ...before };
    for (const [key, v] of Object.entries(input.values ?? {})) {
      const s = p.manifest.settings.find((x) => x.key === key);
      if (!s) throw new HttpError(400, "invalid_setting", t("error.unknownSetting", { key }));
      if (v === null) delete settings[key];
      else if (s.type === "password") settings[key] = this.encrypt(String(this.checkValue(s, v)));
      else settings[key] = this.checkValue(s, v);
    }
    // A saved secret only goes where it was typed for: when a setting it is tied to changes (the address it is sent to,
    // the service, the client it belongs to), it is dropped, unless this save brings a new one.
    const dropped = p.manifest.settings
      .filter((s) => s.type === "password" && typeof settings[s.key] === "string" && typeof input.values?.[s.key] !== "string")
      .filter((s) => changedTies(p.manifest.settings, s, before, settings).length > 0)
      .map((s) => s.key);
    for (const key of dropped) delete settings[key];
    const enabled = input.enabled ?? this.isEnabled(p);
    this.db
      .insert(plugins)
      .values({ id, enabled, settings, updatedAt: new Date() })
      .onConflictDoUpdate({ target: plugins.id, set: { enabled, settings, updatedAt: new Date() } })
      .run();
    await this.deactivate(p);
    p.error = null;
    // As it is saved now: another change may have come meanwhile.
    if (this.isEnabled(p)) await this.activate(p);
    return { dropped };
  }

  // --- Accounts on other services -----------------------------------------------------------------

  /** Plugins that keep an account of the user on another service, and that account. */
  userAccounts(userId: string): ConnectedAccount[] {
    const out: ConnectedAccount[] = [];
    for (const p of this.installed.values()) {
      const spec = p.runtime?.account;
      if (!spec) continue;
      let account: string | null = null;
      try {
        account = spec.describe(userId);
      } catch (e) {
        this.opts.log.warn(`Plugin ${p.manifest.id}: describing an account failed: ${e instanceof Error ? e.message : e}`);
      }
      out.push({ pluginId: p.manifest.id, name: localized(p.manifest.name), account });
    }
    return out;
  }

  async disconnectAccount(pluginId: string, userId: string) {
    const spec = this.installed.get(pluginId)?.runtime?.account;
    if (!spec) throw notFound();
    await spec.disconnect(userId);
  }

  // --- Browser side -----------------------------------------------------------------------------

  /** Every installed plugin's blocks (so pages keep them even when a plugin is off), and the enabled ones' code. */
  clientList(): ClientPluginInfo[] {
    return [...this.installed.values()].map((p) => {
      const enabled = !!p.runtime;
      return {
        id: p.manifest.id,
        name: localized(p.manifest.name),
        version: p.manifest.version,
        enabled,
        clientUrl: enabled && p.manifest.client ? `/api/plugins/${p.manifest.id}/client.js?v=${encodeURIComponent(p.manifest.version)}` : null,
        blocks: p.manifest.blocks.map(localizeBlock),
        propertyTypes: p.manifest.propertyTypes.map(localizePropertyType),
        formulaFunctions: p.runtime?.formulas.map((f) => f.info) ?? [],
      };
    });
  }

  /** A column type of an enabled plugin. */
  propertyType(pluginId: string, typeId: string) {
    const p = this.installed.get(pluginId);
    return p?.runtime ? p.manifest.propertyTypes.find((x) => x.id === typeId) : undefined;
  }

  /** The browser code of an enabled plugin; null when it has none, or none any more (its folder was removed by hand). */
  clientFile(id: string): string | null {
    const p = this.installed.get(id);
    if (!p?.runtime || !p.manifest.client) return null;
    try {
      return this.resolveFile(p.dir, p.manifest.client);
    } catch {
      return null;
    }
  }

  /**
   * A static file of an enabled plugin's `assets/` folder (a library, a stylesheet, images…), with its content type;
   * null when there is none or the type isn't one served.
   */
  assetFile(id: string, rest: string): { file: string; contentType: string } | null {
    const p = this.installed.get(id);
    if (!p?.runtime) return null;
    const contentType = ASSET_TYPES[path.extname(rest).toLowerCase()];
    if (!contentType) return null;
    const root = path.join(p.dir, "assets");
    const file = path.resolve(root, rest);
    if (!file.startsWith(root + path.sep)) return null;
    try {
      if (!fs.statSync(file).isFile()) return null;
    } catch {
      return null;
    }
    return { file, contentType };
  }

  /** The route of a running plugin that serves a request to /api/plugins/<id>/<rest>, with its parameters. */
  private findRoute(p: Installed, method: string, rest: string): { route: Route; params: Record<string, string> } | null {
    if (!p.runtime) return null;
    let parts: string[];
    try {
      parts = rest.split("?")[0]!.split("/").filter(Boolean).map(decodeURIComponent);
    } catch {
      return null; // an address with a malformed escape ("%ZZ") matches no route
    }
    for (const route of p.runtime.routes) {
      if (route.method !== method || route.parts.length !== parts.length) continue;
      const params: Record<string, string> = {};
      const ok = route.parts.every((seg, i) => (seg.startsWith(":") ? ((params[seg.slice(1)] = parts[i]!), true) : seg === parts[i]));
      if (ok) return { route, params };
    }
    return null;
  }

  /**
   * Guests may only use the routes of plugins whose manifest says `"guests": true` (the plugin's own checks still apply
   * then), and public routes, open to everyone.
   */
  private refusesGuests(p: Installed, route: Route): boolean {
    return !p.manifest.guests && !route.public;
  }

  /**
   * For a guest's request to a plugin's own routes (/api/plugins/<id>/<rest>), before its body is read: the plugin's
   * name when it is refused, else null. handle() checks again when it runs the route: the plugin may have been turned
   * on, restarted or replaced in between.
   */
  guestRefusal(id: string, method: string, rest: string): string | null {
    const p = this.installed.get(id);
    const found = p && this.findRoute(p, method, rest);
    return p && found && this.refusesGuests(p, found.route) ? localized(p.manifest.name) : null;
  }

  /** Serves /api/plugins/<id>/<path> from the plugin's routes. */
  async handle(id: string, rest: string, req: FastifyRequest, reply: FastifyReply) {
    const p = this.installed.get(id);
    const found = p && this.findRoute(p, req.method, rest);
    if (!p || !found) throw notFound();
    const { route, params } = found;
    if (!route.public && !req.user) throw unauthorized();
    // The plugin as it is now, the request's body read: guestRefusal() saw it before, perhaps off or restarting.
    if (isGuest(req.user) && this.refusesGuests(p, route)) throw guestPluginForbidden(localized(p.manifest.name));
    const u = req.user;
    const gone = new AbortController();
    reply.raw.on("close", () => {
      if (!reply.raw.writableFinished) gone.abort();
    });
    const result = await route.handler({
      user: u ? { id: u.id, name: u.name, email: u.email, role: u.role } : null,
      params,
      query: (req.query ?? {}) as Record<string, string>,
      body: req.body,
      headers: req.headers,
      session: !!req.sessionToken && !req.tokenScope && !isInternal(req.headers),
      signal: gone.signal,
    });
    if (result instanceof PluginRedirect) return reply.redirect(result.url);
    if (result instanceof PluginStream) {
      const stream = result.data;
      // The browser left (closed the panel, stopped): the plugin stops too (and its request to another service).
      reply.raw.on("close", () => {
        if (!stream.destroyed) stream.destroy();
      });
      stream.on("error", (e) => this.opts.log.warn(`Plugin ${id}: stream: ${e instanceof Error ? e.message : e}`));
      // They left before there was anything to send: nobody will read it, and nothing else would end it.
      if (gone.signal.aborted) stream.destroy();
      return reply
        .headers(Object.fromEntries(Object.entries(result.headers).filter(([name]) => /^x-/i.test(name))))
        .header("content-type", result.contentType)
        .header("cache-control", "no-store")
        .header("x-accel-buffering", "no")
        .header("x-content-type-options", "nosniff")
        .send(stream);
    }
    if (result instanceof PluginBinary) {
      const inline = INLINE_PLUGIN_TYPES.has(result.contentType);
      return reply
        .header("content-type", inline ? result.contentType : "application/octet-stream")
        .header("content-disposition", inline ? "inline" : "attachment")
        .header("x-content-type-options", "nosniff")
        .header("content-security-policy", "default-src 'none'; sandbox")
        .header("cache-control", "private, max-age=3600")
        .send(result.data);
    }
    return reply.send(result ?? { ok: true });
  }
}
