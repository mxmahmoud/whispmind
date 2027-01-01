import { isDeepStrictEqual } from "node:util";
import type { FastifyInstance } from "fastify";
import { Hocuspocus, isTransactionOrigin, type Document, type onStoreDocumentPayload, type WebSocketLike } from "@hocuspocus/server";
import type {} from "@fastify/websocket";
import { and, eq } from "drizzle-orm";
import * as Y from "yjs";
import { APP_OUTDATED, atLeast, CONTENT_VERSION, drawingText, readContentVersion } from "@whispmind/shared";
import type { Db } from "./db/index.js";
import { pages, reminders, users } from "./db/schema.js";
import { findSessionUserByHash, LEGACY_SESSION_COOKIE, SESSION_COOKIE } from "./auth/sessions.js";
import { hashToken } from "./auth/tokens.js";
import { guestsAllowed, isGuest } from "./guests.js";
import { getChain, getPageRole } from "./permissions.js";
import { recordSnapshot } from "./history.js";
import { syncReminders } from "./reminders.js";
import { isLocked } from "./locks.js";
import type { InsertionTarget } from "./dashboard-blocks.js";
import { HttpError } from "./http.js";
import { noteHands } from "./ai-made.js";
import { watchWriters, type Writers } from "./writers.js";
import { pagesBeyond, versionNeededLive } from "./content-version.js";

/** Name of the Y.XmlFragment holding the page body (TipTap's default). */
export const CONTENT_FIELD = "default";

/** What editors sent as their token before they said whom they were opened for: tabs older than the update still do. */
const ANY_PERSON = "session";

interface CollabContext {
  userId: string;
  /** Hash of the token of the session the socket was opened with. */
  session: string;
  /** The content version of the app that opened it (packages/shared/src/content.ts). The server's own connections have none. */
  version?: number;
}

const versionOf = ({ version }: Pick<CollabContext, "version">) => version ?? 1;

/** What a change that the server makes in an open page says of itself (editContent). */
interface ServerChange {
  writer: string | null;
}

/** An open socket: whose it is, and whether the server has begun to close it. */
interface OpenSocket extends CollabContext {
  ended: boolean;
}

export interface ProseMirrorNode {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: ProseMirrorNode[];
}

type OnBlock = (element: Y.XmlElement, node: ProseMirrorNode) => void;

/** Converts the Yjs representation written by y-prosemirror back to ProseMirror JSON, without needing the editor schema. */
function yToJson(item: Y.XmlElement | Y.XmlText | Y.XmlFragment, onBlock?: OnBlock): ProseMirrorNode[] {
  if (item instanceof Y.XmlText) {
    return (item.toDelta() as { insert: unknown; attributes?: Record<string, Record<string, unknown> | null> }[])
      .filter((d) => typeof d.insert === "string" && d.insert.length > 0)
      .map((d) => {
        const node: ProseMirrorNode = { type: "text", text: d.insert as string };
        const marks = Object.entries(d.attributes ?? {}).map(([name, attrs]) => {
          const type = name.split("--")[0];
          return attrs && Object.keys(attrs).length ? { type, attrs } : { type };
        });
        if (marks.length) node.marks = marks;
        return node;
      });
  }
  const children = item.toArray().flatMap((c) => yToJson(c as Y.XmlElement | Y.XmlText, onBlock));
  if (item instanceof Y.XmlElement) {
    const node: ProseMirrorNode = { type: item.nodeName };
    const attrs = item.getAttributes();
    if (Object.keys(attrs).length) node.attrs = attrs;
    if (children.length) node.content = children;
    onBlock?.(item, node);
    return [node];
  }
  return children;
}

/** The content of a page's document. `onBlock` is told of each element in it, with what became of it. */
export function yDocToProsemirrorJSON(doc: Y.Doc, field = CONTENT_FIELD, onBlock?: OnBlock): ProseMirrorNode {
  return { type: "doc", content: yToJson(doc.getXmlFragment(field), onBlock) };
}

/** Writes ProseMirror JSON into a Yjs element the way y-prosemirror does (the editor reads it back as is). */
export function fillY(parent: Y.XmlFragment | Y.XmlElement, nodes: ProseMirrorNode[], at = parent.length) {
  let run: ProseMirrorNode[] = [];
  const items: (Y.XmlElement | Y.XmlText)[] = [];
  const pending: { el: Y.XmlElement; node: ProseMirrorNode }[] = [];
  const texts: { el: Y.XmlText; run: ProseMirrorNode[] }[] = [];
  const flush = () => {
    if (!run.length) return;
    const el = new Y.XmlText();
    items.push(el);
    texts.push({ el, run });
    run = [];
  };
  for (const node of nodes) {
    if (node.type === "text") {
      if (node.text) run.push(node);
      continue;
    }
    flush();
    const el = new Y.XmlElement(node.type);
    items.push(el);
    pending.push({ el, node });
  }
  flush();
  parent.insert(at, items);
  for (const { el, run } of texts) {
    // All in one go: to insert each piece at its place, Yjs would look for that place from the start of the text.
    const pieces: { insert: string; attributes: Record<string, unknown> }[] = [];
    for (const n of run) {
      // Also where there are no marks: a piece doesn't take those of the one before.
      const attributes = Object.fromEntries((n.marks ?? []).map((m) => [m.type, m.attrs ?? {}]));
      const last = pieces.at(-1);
      // Neighbours with the same marks are one text, as the editor has them.
      if (last && isDeepStrictEqual(last.attributes, attributes)) last.insert += n.text!;
      else pieces.push({ insert: n.text!, attributes });
    }
    el.applyDelta(pieces);
  }
  for (const { el, node } of pending) {
    for (const [key, value] of Object.entries(node.attrs ?? {})) if (value !== null && value !== undefined) el.setAttribute(key, value as string);
    if (node.content?.length) fillY(el, node.content);
  }
}

/** Replaces the body of a Yjs document with ProseMirror JSON. */
export function setProsemirrorJSON(doc: Y.Doc, json: ProseMirrorNode, field = CONTENT_FIELD) {
  const fragment = doc.getXmlFragment(field);
  doc.transact(() => {
    fragment.delete(0, fragment.length);
    fillY(fragment, json.content ?? []);
  });
}

/**
 * Replaces the body of a document some thousand blocks at a time: Yjs takes a time that grows with the square of what is put in at
 * once. `ready` is given each part just before it is written, so that a changed copy of a long page is never in memory as a whole.
 */
export function writeInParts(doc: Y.Doc, blocks: ProseMirrorNode[], ready = (part: ProseMirrorNode[]) => part) {
  const step = 2000;
  setProsemirrorJSON(doc, { type: "doc", content: ready(blocks.slice(0, step)) });
  for (let i = step; i < blocks.length; i += step) doc.transact(() => fillY(doc.getXmlFragment(CONTENT_FIELD), ready(blocks.slice(i, i + step))));
}

/** Blocks that hold text or other blocks: one with nothing in it holds nothing. */
export const BLOCK_TYPES = new Set([
  "paragraph",
  "heading",
  "listItem",
  "taskItem",
  "blockquote",
  "codeBlock",
  "tableCell",
  "tableHeader",
  "callout",
  "detailsSummary",
  "nestedBlock",
]);

/** Blocks that are a line of text: what they hold (texts, mentions, links) follows on without a break. */
const TEXT_LINES = new Set(["paragraph", "heading", "codeBlock", "detailsSummary"]);

/**
 * Plain text of a document, one line per block. Used for search. Each block within another one has a line of its own too: a
 * search finds whole words, and wouldn't find one that is glued to the block before it.
 */
export function prosemirrorToText(node: ProseMirrorNode): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  if (node.type === "pageLink" || node.type === "pageMention") return String(node.attrs?.title ?? "");
  if (node.type === "dateMention") return String(node.attrs?.date ?? "").replace("T", " ");
  if (node.type === "userMention") return `@${String(node.attrs?.name ?? "")}`;
  if (node.type === "drawing") return drawingText(node.attrs?.strokes);
  if (node.type === "mathInline" || node.type === "mathBlock") return String(node.attrs?.latex ?? "");
  if (node.type === "buttonBlock") return String((node.attrs?.config as { label?: string } | undefined)?.label ?? "");
  const inner = (node.content ?? []).map(prosemirrorToText).join(TEXT_LINES.has(node.type) ? "" : "\n");
  return inner.replace(/\n{2,}/g, "\n");
}

export function encodeContent(doc: Y.Doc) {
  const json = yDocToProsemirrorJSON(doc);
  return { state: Buffer.from(Y.encodeStateAsUpdate(doc)), json, text: prosemirrorToText(json).trim() };
}

/**
 * The account a session (its token's hash) still lets in, or null. Asked when a socket opens, when a page is opened on it
 * and every minute (live-sessions.ts), so that the three always agree. Guests only while administrators allow them.
 */
export function liveUser(db: Db, session: string) {
  const user = findSessionUserByHash(db, session);
  return isGuest(user) && !guestsAllowed(db) ? null : user;
}

/** Starts noting who writes the mentions and dates of a page's document, once it holds what is stored of the page. */
function noteWriters(db: Db, pageId: string, document: Y.Doc, json: unknown, whose: (transaction: Y.Transaction) => string | null | undefined): Writers {
  const set = db
    .select({ mentionId: reminders.mentionId, userId: reminders.userId })
    .from(reminders)
    .where(and(eq(reminders.pageId, pageId), eq(reminders.source, "mention")))
    .all();
  return watchWriters(document, document.getXmlFragment(CONTENT_FIELD), { content: json as ProseMirrorNode | null, reminders: set }, whose);
}

/** The person behind a change of an open page: whose connection it came by, or who asked the server for it. */
function personBehind({ origin }: Y.Transaction): string | null | undefined {
  if (!isTransactionOrigin(origin)) return undefined;
  if (origin.source === "connection") return (origin.connection.context as Partial<CollabContext>).userId;
  return origin.source === "local" ? (origin.context as Partial<ServerChange> | undefined)?.writer : undefined;
}

/** After a save that failed, the time until each next try, in milliseconds; from the last one on, it stays the same. */
const RETRY_AFTER = [5_000, 15_000, 60_000];
/** How long a page that can't be saved is kept in memory once nobody has it open any more. */
const KEEP_UNSAVED = 10 * 60_000;

/** The parts of a save, in their order. The text is what must never be lost, and the others are done only once it is stored. */
const PARTS = ["text", "reminders", "onStored", "version"] as const;
type Part = (typeof PARTS)[number];
/** What a page nobody has open is kept in memory for. A version isn't: it can be made when the page is opened again. */
const KEPT_FOR: readonly Part[] = ["text", "reminders", "onStored"];

/** A page whose last save failed, or was done only in part: a text that isn't stored is only in the server's memory. */
interface Unsaved {
  save: onStoreDocumentPayload<CollabContext>;
  /** The parts not done yet, for the text as it is now. */
  owed: Set<Part>;
  /** The content as it was last stored: as long as it is the same, the text isn't written again. */
  stored?: Buffer;
  tries: number;
  retry?: NodeJS.Timeout;
  /** Runs once nobody has the page open. */
  end?: NodeJS.Timeout;
  /** The last editor has left since the last try: the page is tried once more. */
  left: boolean;
  /** The time without anybody on the page is over, and it goes as it is. */
  over: boolean;
  /** The log has named it as unsaved at the end of the server. */
  named: boolean;
}

/** How long an export waits, in milliseconds, for the pages being stored. */
const STORES_WAIT = 3000;

/** Hocuspocus starts the stores that wait and doesn't say when they are done: whoever reads the database next would be too early. */
class LiveEditing extends Hocuspocus<CollabContext> {
  /**
   * Stores what was typed in the open pages a moment ago, and resolves once it is stored. A store that fails counts as done:
   * it is tried again by itself. One that takes too long is no longer waited for, so that an export doesn't hang on it.
   */
  override async flushPendingStores(): Promise<void> {
    const stores = [...this.documents.values()]
      .filter((document) => !document.isLoading)
      // The store that waits, which itself waits for one under way. Without it, the one under way that somebody else started.
      .map((document) => (this.debouncer.executeNow(`onStoreDocument-${document.name}`) as Promise<unknown> | undefined) ?? document.saveMutex.waitForUnlock());
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<void>((resolve) => (timer = setTimeout(resolve, STORES_WAIT)));
    await Promise.race([Promise.allSettled(stores), late]);
    clearTimeout(timer);
  }
}

/**
 * Real-time editing server. Each page is one Yjs document named after the page id.
 * Access is checked against the same permission rules as the REST API, per document.
 */
export function createCollab(db: Db, log: { error: (o: unknown, msg: string) => void }) {
  const sockets = new Map<WebSocketLike & { close(code?: number, reason?: string): void }, OpenSocket>();
  /**
   * Closes the sockets concerned. Their clients connect again within a second or two and are checked again: whoever
   * lost their access or their sign-in is cut off, the others go on.
   */
  const end = (concerned: (opened: OpenSocket, socket: WebSocketLike) => boolean) => {
    for (const [socket, opened] of sockets) {
      if (opened.ended || !concerned(opened, socket)) continue;
      opened.ended = true;
      socket.close(4000, "revalidate");
    }
  };
  // Who edited each page since its last version: open pages, and those whose last version could not be made, also when it
  // would name nobody, as after a change by the server.
  const editors = new Map<string, Set<string>>();
  // The pages that have gone without a version since one failed at their opening or closing: the log has the stack already.
  const withoutVersion = new Set<string>();
  const versionMade = (pageId: string) => {
    editors.delete(pageId);
    withoutVersion.delete(pageId);
  };
  // Who changed each document last since it was stored, for "Last edited by".
  const lastEditors = new Map<string, string>();
  // Set by the app: what else to do once a page's content is saved. It throws when that has to be done again: an error in
  // something it only starts would be lost, and with it the next tries.
  const storeHooks: { onStored?: (pageId: string, json: ProseMirrorNode, writers: Writers | null) => void } = {};
  // Who wrote the mentions and dates of each open page, for as long as it is open.
  const writers = new WeakMap<Y.Doc, Writers>();
  // The content version that each open page needs.
  const needed = new WeakMap<Y.Doc, number>();
  /**
   * Notes what an open page needs, from now on too. As a block comes into it that an older app doesn't know, the connections of
   * such apps are closed: before the block is sent to them, since their editors would delete it for everybody. They come back,
   * and are refused as they open the page.
   */
  const watchVersion = (document: Document) => {
    const content = document.getXmlFragment(CONTENT_FIELD);
    needed.set(document, versionNeededLive(content));
    content.observeDeep((events) => {
      const items = events.flatMap((event) => [...event.changes.added]);
      const needs = items.reduce((most, item) => (item.content instanceof Y.ContentType ? Math.max(most, versionNeededLive(item.content.type)) : most), 1);
      if (needs === 1) return;
      needed.set(document, Math.max(needs, needed.get(document) ?? 1));
      const open = new Set(document.getConnections().map((connection) => connection.webSocket));
      end((opened, socket) => versionOf(opened) < needs && open.has(socket));
    });
  };

  // The pages whose last save failed, as on a full disk. By itself Hocuspocus saves a page only after a change, and lets go of it
  // when its last editor closes with no save due: these are tried again until one works, and kept for a while.
  const unsaved = new Map<string, Unsaved>();
  let stopped = false;
  /** Nothing waits for what a timer starts: an error nobody handles would end the server. Nor does a timer keep it from ending. */
  const later = (pageId: string, ms: number, work: () => Promise<void>) =>
    stopped ? undefined : setTimeout(() => void work().catch((err) => log.error({ pageId, err }, "Couldn't save a page again")), ms).unref();
  /**
   * One line for a try that failed: the page's id, the parts and what their errors say, never what the page holds. Only the
   * first of a page has the stack: it is the same at every try, and a full disk fails for all open pages every minute.
   */
  const logFailure = (pageId: string, errors: Map<Part, unknown>, first: boolean, msg: string) => {
    const failed = Object.fromEntries([...errors].map(([part, err]) => [part, err instanceof Error ? err.message : String(err)]));
    log.error({ pageId, failed, ...(first ? { err: [...errors.values()][0] } : {}) }, msg);
  };
  const stopTimers = (failed: Unsaved) => {
    clearTimeout(failed.retry);
    clearTimeout(failed.end);
  };
  const forgetUnsaved = (pageId: string) => {
    const failed = unsaved.get(pageId);
    if (failed) stopTimers(failed);
    unsaved.delete(pageId);
  };
  const mustStay = (failed: Unsaved) => KEPT_FOR.some((part) => failed.owed.has(part));
  /** The way every save goes: after one under way, and a page nobody has open is let go of once it worked. */
  const saveAgain = async (pageId: string, failed: Unsaved) => {
    await hocuspocus.storeDocumentHooks(failed.save.document, failed.save, true);
    return unsaved.get(pageId) !== failed;
  };
  const tryLater = (pageId: string, failed: Unsaved) => {
    const wait = RETRY_AFTER[Math.min(failed.tries++, RETRY_AFTER.length - 1)]!;
    failed.retry = later(pageId, wait, async () => {
      if (!(await saveAgain(pageId, failed))) tryLater(pageId, failed);
    });
  };
  /** Nobody has the page open now. Somebody may open it again meanwhile: the time starts anew when they leave. */
  const keepForNow = (pageId: string, failed: Unsaved) => {
    clearTimeout(failed.end);
    const { document } = failed.save;
    failed.end = later(pageId, KEEP_UNSAVED, async () => {
      if (document.getConnectionsCount() || (await saveAgain(pageId, failed)) || document.getConnectionsCount() || !mustStay(failed)) return;
      failed.over = true;
      log.error(
        // The version is still tried as the page goes.
        { pageId, notDone: KEPT_FOR.filter((part) => failed.owed.has(part)) },
        failed.owed.has("text")
          ? "Let go of a page that couldn't be saved for ten minutes, without what was typed since its last save"
          : "Let go of a page whose text is saved, without what couldn't be done after that for ten minutes",
      );
      await hocuspocus.unloadDocument(document);
      // Opened again at that very moment, it stayed.
      failed.over = false;
    });
  };

  const storeText = (pageId: string, { state, json, text }: ReturnType<typeof encodeContent>) => {
    // Whoever typed last may have deleted their account since: then nobody is named, as on the other pages they changed last.
    // Naming them would be refused, and with it the text, that of the others too.
    const by = lastEditors.get(pageId);
    const account = by === undefined ? undefined : db.select({ id: users.id }).from(users).where(eq(users.id, by)).get();
    db.update(pages)
      .set({
        contentState: state,
        contentJson: json,
        contentText: text,
        updatedAt: new Date(),
        ...(by === undefined ? {} : { updatedBy: account?.id ?? null }),
      })
      .where(eq(pages.id, pageId))
      .run();
    // Of several who typed since the last save, only one is named above.
    noteHands(db, pageId, editors.get(pageId) ?? []);
    lastEditors.delete(pageId);
  };
  /**
   * Saves a page, or the part of it that the last try left. It never throws: what fails is logged, stays owed and is tried
   * again. With `parts`, only those are done.
   */
  const save = (payload: onStoreDocumentPayload<CollabContext>, parts: readonly Part[] = PARTS) => {
    const { document, documentName: pageId } = payload;
    const before = unsaved.get(pageId);
    const errors = new Map<Part, unknown>();
    let owed = new Set(PARTS);
    let stored = before?.stored;
    const attempt = (part: Part, work: () => void) => {
      if (!owed.has(part) || !parts.includes(part)) return;
      try {
        work();
        owed.delete(part);
      } catch (err) {
        errors.set(part, err);
      }
    };
    attempt("text", () => {
      const content = encodeContent(document);
      // Nobody typed since it was stored: writing it again would only move "last edited".
      if (before && stored?.equals(content.state)) owed = new Set(before.owed);
      else storeText(pageId, content);
      stored = content.state;
      const { json } = content;
      const wrote = writers.get(document)!;
      attempt("reminders", () => syncReminders(db, pageId, json, wrote));
      attempt("onStored", () => storeHooks.onStored?.(pageId, json, wrote));
      // A version every few minutes while people edit.
      attempt("version", () => {
        if (recordSnapshot(db, pageId, { content: json, authors: editors.get(pageId) })) versionMade(pageId);
      });
    });

    const failed: Unsaved = before ?? { save: payload, owed, tries: 0, left: false, over: false, named: false };
    failed.owed = owed;
    failed.stored = stored;
    failed.left = false;
    if (!owed.size) return forgetUnsaved(pageId);
    // While the server stops, a page can be tried twice, for its last change and as its editors are closed: it is named once.
    if (errors.size && !failed.named) {
      failed.named = stopped;
      const what = errors.has("text") ? "Couldn't save a page" : "Saved the text of a page, but not all that goes with it";
      // Only the version's stack is in the log already: another part that fails here for the first time brings its own.
      const known = withoutVersion.has(pageId) && [...errors.keys()].every((part) => part === "version");
      logFailure(pageId, errors, !before && !known, stopped ? `${what}, and the server stops` : `${what}: it is tried again`);
    }
    if (before) return;
    unsaved.set(pageId, failed);
    tryLater(pageId, failed);
    if (!document.getConnectionsCount()) keepForNow(pageId, failed);
  };

  const hocuspocus = new LiveEditing({
    debounce: 1500,
    maxDebounce: 10000,
    quiet: true,

    async onAuthenticate({ context, documentName, connectionConfig, token }) {
      // A socket outlives the check made when it opened: it opens no further page once its session has ended.
      if (!liveUser(db, context.session)) {
        end((opened) => opened.session === context.session);
        throw new Error("signed out");
      }
      // The cookie is the browser's, the editor is one person's: a tab left open must not go on under the sign-in of whoever
      // uses the browser next. The token is no secret and gives no right, it only says whom the editor was opened for.
      if (token !== context.userId && token !== ANY_PERSON) throw new Error("opened for another person");
      const role = getPageRole(db, context.userId, documentName);
      if (!atLeast(role, "viewer")) throw new Error("forbidden");
      const version = versionOf(context);
      if (version < CONTENT_VERSION) {
        const open = hocuspocus.documents.get(documentName);
        // An error without a message isn't logged: a tab left open from before an update asks again for as long as it is there.
        if (open ? (needed.get(open) ?? 1) > version : pagesBeyond(db, [documentName], version).length)
          throw Object.assign(new Error(), { reason: APP_OUTDATED });
      }
      // Viewers and commenters receive updates but cannot send any; nor can anyone while the page is locked.
      connectionConfig.readOnly = !atLeast(role, "editor") || isLocked(db, documentName);
    },

    async onLoadDocument({ document, documentName }) {
      const row = db.select({ state: pages.contentState, json: pages.contentJson }).from(pages).where(eq(pages.id, documentName)).get();
      if (row?.state) Y.applyUpdate(document, new Uint8Array(row.state));
      writers.set(document, noteWriters(db, documentName, document, row?.json, personBehind));
      watchVersion(document);
      // The content as it was before anyone edits it, if the history doesn't have it yet. An entry here, even an empty one,
      // says that the version from when it was last open failed: it is made now, however young the last one is.
      const authors = editors.get(documentName);
      try {
        if (row?.json) recordSnapshot(db, documentName, { content: row.json as ProseMirrorNode, authors, force: !!authors });
        versionMade(documentName);
      } catch (err) {
        // A page can be read without it, on a full disk too.
        logFailure(documentName, new Map([["version", err]]), !withoutVersion.has(documentName), "Couldn't keep a version of a page as it was opened");
        withoutVersion.add(documentName);
      }
      return document;
    },

    async beforeHandleMessage({ context, document }) {
      // Let in a moment before such a block came, and not yet among the page's connections then.
      if (versionOf(context) < (needed.get(document) ?? 1)) throw Object.assign(new Error(), { code: 4000, reason: "revalidate" });
    },

    async onChange({ documentName, context }) {
      const userId = (context as CollabContext | undefined)?.userId;
      if (!userId) return;
      let set = editors.get(documentName);
      if (!set) editors.set(documentName, (set = new Set()));
      set.add(userId);
      lastEditors.set(documentName, userId);
    },

    async onStoreDocument(payload) {
      // It never throws: Hocuspocus would log each failure twice, with the stack and without the page.
      save(payload);
    },

    async onDisconnect({ document, documentName }) {
      const failed = unsaved.get(documentName);
      if (!failed || document.getConnectionsCount()) return;
      failed.left = true;
      keepForNow(documentName, failed);
    },

    async beforeUnloadDocument({ document, documentName }) {
      const failed = unsaved.get(documentName);
      if (failed && mustStay(failed)) {
        // The last of them left after a save that failed. The version comes below.
        if (failed.left) save(failed.save, KEPT_FOR);
        // This keeps the page in memory. Hocuspocus logs only an error that has a message, and save has logged why.
        if (mustStay(failed) && !failed.over) throw new Error();
      }
      try {
        // And a version when the last of them leaves.
        recordSnapshot(db, documentName, { content: encodeContent(document).json, authors: editors.get(documentName), force: true });
        versionMade(documentName);
      } catch (err) {
        // The text is stored: the page goes all the same. Who edited it stays noted for onLoadDocument, and that a version is
        // missing also when it was nobody: changes made through the API note no one.
        if (!failed?.owed.has("text")) {
          if (!editors.has(documentName)) editors.set(documentName, new Set());
          const first = !failed && !withoutVersion.has(documentName);
          logFailure(documentName, new Map([["version", err]]), first, "Couldn't keep the last version of a page: it is made when the page is opened again");
          withoutVersion.add(documentName);
          return;
        }
      }
      editors.delete(documentName);
    },

    async afterUnloadDocument({ documentName }) {
      forgetUnsaved(documentName);
      lastEditors.delete(documentName);
    },
  });
  const closePages = (pageIds: string[]) => {
    const open = new Set(pageIds.flatMap((id) => hocuspocus.documents.get(id)?.getConnections() ?? []).map((connection) => connection.webSocket));
    end((_, socket) => open.has(socket));
  };
  return Object.assign(hocuspocus, {
    sockets,
    storeHooks,
    /** Who has edited a page since its last version, also when that isn't stored yet. */
    editorsOf: (pageId: string): string[] => [...(editors.get(pageId) ?? [])],
    /**
     * What follows a change stored while nobody has the page open. The change itself has worked, so a failure is only
     * logged. Nothing of the page is in memory to try again with: its next save does this part too.
     */
    afterStored(pageId: string, json: ProseMirrorNode, writers: Writers) {
      try {
        storeHooks.onStored?.(pageId, json, writers);
      } catch (err) {
        logFailure(pageId, new Map([["onStored", err]]), true, "Saved a change to a page nobody has open, but not all that goes with it: its next save does that");
      }
    },
    /**
     * Drops every live socket. Clients reconnect within a second and are authenticated again,
     * so anyone who just lost access is cut off while everybody else keeps editing.
     * For changes of access whose people aren't known: when they are, closeUsers spares everybody else.
     */
    revalidateAll() {
      end(() => true);
    },
    /** Drops the sockets of these people, whose access to pages may have changed. */
    closeUsers(userIds: Iterable<string>) {
      const ids = new Set(userIds);
      if (ids.size) end((opened) => ids.has(opened.userId));
    },
    /** Drops the sockets that have this page open: it was locked or unlocked, and is opened again read-only, or editable. */
    closePage(pageId: string) {
      closePages([pageId]);
    },
    /** Drops the sockets that have one of these pages open, or a page below one of them: they went to the trash. */
    closeTree(pageIds: Iterable<string>) {
      const gone = new Set(pageIds);
      closePages([...hocuspocus.documents.keys()].filter((id) => getChain(db, id).some((page) => gone.has(page.id))));
    },
    /** The server stops: the pages whose last save failed are tried once more, those still open as their editors are closed. */
    stopRetrying() {
      stopped = true;
      for (const [pageId, failed] of unsaved) {
        stopTimers(failed);
        if (!failed.save.document.getConnectionsCount()) void saveAgain(pageId, failed);
      }
    },
    /** Drops the sockets opened with this session, which has ended. */
    closeSession(session: string) {
      end((opened) => opened.session === session);
    },
    /** The sessions that have a socket open. */
    sessions(): Set<string> {
      return new Set([...sockets.values()].filter((opened) => !opened.ended).map((opened) => opened.session));
    },
  });
}

export type Collab = ReturnType<typeof createCollab>;

/** Mounts the WebSocket endpoint `/collab`. The session cookie authenticates the socket. */
export async function registerCollabRoute(app: FastifyInstance, collab: Collab) {
  app.get("/collab", { websocket: true }, (socket, req) => {
    // Browsers send cookies on cross-site WebSocket handshakes: only accept our own origin.
    const origin = req.headers.origin;
    const allowed = [app.config.appUrl, `${req.protocol}://${req.host}`];
    const token = req.cookies[SESSION_COOKIE] ?? req.cookies[LEGACY_SESSION_COOKIE];
    const session = token ? hashToken(token) : null;
    const user = session ? liveUser(app.db, session) : null;
    if ((origin && !allowed.includes(origin)) || !session || !user) {
      socket.close(4401, "unauthorized");
      return;
    }
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
    const request = new Request(`http://localhost${req.url}`, { headers });
    const version = readContentVersion((req.query as { contentVersion?: unknown }).contentVersion);
    const connection = collab.handleConnection(socket, request, { userId: user.id, session, version });
    const opened: OpenSocket = { userId: user.id, session, version, ended: false };
    collab.sockets.set(socket, opened);
    // Closing is a handshake, and a client that doesn't answer it stays connected for up to half a minute: from the moment
    // the server closes a socket, nothing it sends is passed on. An editor that comes back sends what was missed.
    socket.on("message", (data: Buffer) => {
      if (!opened.ended) connection.handleMessage(new Uint8Array(data));
    });
    socket.on("pong", () => connection.touch());
    socket.on("close", (code: number, reason: Buffer) => {
      collab.sockets.delete(socket);
      connection.handleClose({ code, reason: reason.toString() });
    });
  });
}

/**
 * Changes a page's content, through the live editing server when someone has it open, else on its stored state
 * (devices that edited offline still merge their changes with it).
 *
 * `writer`: the person who asked for the change. The mentions it writes are theirs, and it sets reminders for them only, whatever
 * the content says (see writers.ts). It also counts as their work on a page that the assistant made for somebody else (ai-made.ts). Null
 * only when the names in it can be believed as they are: it holds none, or it comes from the server that this computer keeps in step with.
 * `tells`: when false, the people it mentions hear of it with the next change of the page, unless somebody has it open.
 */
export async function editContent(collab: Collab, db: Db, pageId: string, change: (doc: Y.Doc) => void, writer: string | null, tells = true) {
  if (writer !== null) noteHands(db, pageId, [writer]);
  if (collab.documents.has(pageId)) {
    const connection = await collab.openDirectConnection(pageId, { writer } satisfies ServerChange as unknown as CollabContext);
    try {
      await connection.transact(change);
    } finally {
      await connection.disconnect();
    }
    return;
  }
  const y = new Y.Doc();
  const row = db.select({ state: pages.contentState, json: pages.contentJson }).from(pages).where(eq(pages.id, pageId)).get();
  if (row?.state) Y.applyUpdate(y, new Uint8Array(row.state));
  const writers = noteWriters(db, pageId, y, row?.json, () => writer);
  change(y);
  const { state, json, text } = encodeContent(y);
  db.update(pages).set({ contentState: state, contentJson: json, contentText: text }).where(eq(pages.id, pageId)).run();
  syncReminders(db, pageId, json, writers);
  if (tells) collab.afterStored(pageId, json, writers);
}

/**
 * The names Yjs has for the blocks at the top of a page, in their order: a block keeps its name while it is edited or others are
 * put before it, and a new one that reads the same has another. Null for what isn't a block.
 */
export function blockNames(doc: Y.Doc): (string | null)[] {
  return doc
    .getXmlFragment(CONTENT_FIELD)
    .toArray()
    .map((item) => (item instanceof Y.XmlElement && item._item ? `${item._item.id.client}:${item._item.id.clock}` : null));
}

/** The document of a page as it is now: the one being edited, else as it is stored. Only to be read. */
export function readDoc(collab: Collab, db: Db, pageId: string): Y.Doc {
  const live = collab.documents.get(pageId);
  if (live) return live;
  const doc = new Y.Doc();
  const row = db.select({ state: pages.contentState }).from(pages).where(eq(pages.id, pageId)).get();
  if (row?.state) Y.applyUpdate(doc, new Uint8Array(row.state));
  return doc;
}

/** Resolve an element by its physical ProseMirror path, not a raw Yjs offset. */
function physicalElement(fragment: Y.XmlFragment | Y.XmlElement, path: number[]): Y.XmlElement | undefined {
  let parent = fragment;
  let element: Y.XmlElement | undefined;
  for (const index of path) {
    let offset = 0;
    element = undefined;
    for (const item of parent.toArray()) {
      const length = yToJson(item as Y.XmlElement | Y.XmlText).length;
      if (index >= offset && index < offset + length) {
        if (item instanceof Y.XmlElement && index === offset && length === 1) element = item;
        break;
      }
      offset += length;
    }
    if (!element) return undefined;
    parent = element;
  }
  return element;
}

/** Insert only into the root or a native column, resolving the live physical parent before mutation.
 * Call verify before any associated SQL write. A null result is a verified no-op. */
export async function insertPageBlock(collab: Collab, db: Db, pageId: string, node: ProseMirrorNode,
  resolve: (doc: ProseMirrorNode, verify: (target: InsertionTarget) => void) => number | InsertionTarget | null) {
  await editContent(collab, db, pageId, d => d.transact(() => {
    const fragment = d.getXmlFragment(CONTENT_FIELD);
    const doc = yDocToProsemirrorJSON(d);
    const physical = (target: InsertionTarget) => {
      const parent = target.parentPath.length ? physicalElement(fragment, target.parentPath) : fragment;
      if (!parent || (parent instanceof Y.XmlElement && parent.nodeName !== "column") ||
          parent.toArray().some(item => !(item instanceof Y.XmlElement)) ||
          !Number.isSafeInteger(target.index) || target.index < 0 || target.index > parent.length) {
        throw new HttpError(409, "conflict", "Invalid physical placement; list again.");
      }
      return parent;
    };
    const position = resolve(doc, target => { physical(target); });
    if (position === null) return;
    const target = typeof position === "number" ? { parentPath: [], index: position } : position;
    fillY(physical(target), [node], target.index);
  }), null);
}

/** Patch one physical native element, preserving its Yjs identity, children and all other attributes.
 * Resolve a ProseMirror path inside the same transaction. Text runs can represent multiple
 * ProseMirror children, so use their actual JSON lengths rather than assuming equal indices.
 * With a `node` instead of `attrs`, the element is replaced in place by another block, or removed when the node is
 * null, in the same transaction: only for a block of the root or of a native column, checked before the first write.
 * A root or column left empty keeps an empty paragraph, as the editor would. A column itself is only removed, out of a
 * group of three: the two that stay share the row equally, as their widths no longer add up.
 */
export async function updatePageBlockAttributes(collab: Collab, db: Db, pageId: string,
  resolve: (doc: ProseMirrorNode) => { path: number[]; attrs: Record<string, unknown> } | { path: number[]; node: ProseMirrorNode | null } | null) {
  await editContent(collab, db, pageId, d => d.transact(() => {
    const target = resolve(yDocToProsemirrorJSON(d));
    if (!target) return;
    const element = physicalElement(d.getXmlFragment(CONTENT_FIELD), target.path);
    if (!element) throw new Error("Invalid physical block path.");
    if ("node" in target) {
      const parent = element.parent;
      const siblings = parent instanceof Y.XmlFragment ? parent.toArray() : [];
      const index = siblings.indexOf(element);
      const third = !target.node && element.nodeName === "column" && parent instanceof Y.XmlElement && parent.nodeName === "columns" && siblings.length === 3;
      if (!(parent instanceof Y.XmlFragment) || (parent instanceof Y.XmlElement && parent.nodeName !== "column" && !third) ||
          index < 0 || siblings.some(item => !(item instanceof Y.XmlElement))) {
        throw new HttpError(409, "conflict", "Only a block of the root or of a native column can be replaced or removed; list again.");
      }
      parent.delete(index, 1);
      if (third) for (const column of parent.toArray()) (column as Y.XmlElement).removeAttribute("width");
      else if (target.node) fillY(parent, [target.node], index);
      else if (parent.length === 0) fillY(parent, [{ type: "paragraph" }], 0);
      return;
    }
    for (const [key, value] of Object.entries(target.attrs)) {
      if (value === null || value === undefined) element.removeAttribute(key);
      else element.setAttribute(key, value as string);
    }
  }), null);
}

/** Resolve and preflight the whole physical group before the first width write:
 * a Yjs transaction does not roll back on error. Never reconstruct children.
 */
export async function resizePageColumns(collab: Collab, db: Db, pageId: string,
  resolve: (doc: ProseMirrorNode) => { path: number[]; blockId: string; columnIds: string[]; widths: (number | null)[] | null; keepRow?: boolean }) {
  let changed = false;
  await editContent(collab, db, pageId, d => d.transact(() => {
    const target = resolve(yDocToProsemirrorJSON(d));
    const group = physicalElement(d.getXmlFragment(CONTENT_FIELD), target.path);
    const children = group?.toArray() ?? [];
    if (!group || group.nodeName !== "columns" || group.getAttribute("blockId") !== target.blockId ||
        children.length !== target.columnIds.length || (target.widths && children.length !== target.widths.length) ||
        children.some((child, i) => !(child instanceof Y.XmlElement) || child.nodeName !== "column" ||
          child.getAttribute("blockId") !== target.columnIds[i])) {
      throw new HttpError(409, "conflict", "Column group changed; list again.");
    }
    if (target.keepRow !== undefined && target.keepRow !== ((group.getAttribute("keepRow") as unknown) === true)) {
      if (target.keepRow) group.setAttribute("keepRow", true as unknown as string);
      else group.removeAttribute("keepRow");
      changed = true;
    }
    // Without widths they stay as they are.
    for (const [i, column] of target.widths ? (children as Y.XmlElement[]).entries() : []) {
      const before: unknown = column.getAttribute("width");
      const next = target.widths![i]!;
      if (next === null ? before == null : before === next) continue;
      if (next === null) column.removeAttribute("width");
      else column.setAttribute("width", next as unknown as string);
      changed = true;
    }
  }), null);
  return changed;
}

/** Replaces a page's content. `writer`: see editContent. */
export async function writeContent(collab: Collab, db: Db, pageId: string, doc: ProseMirrorNode, writer: string | null) {
  await editContent(collab, db, pageId, (d) => setProsemirrorJSON(d, doc), writer);
}

/**
 * Whether a top-level block is an empty line. A line typed on and then emptied can keep an empty text inside it (the
 * editor clears the text rather than removing it), so it counts as empty too.
 */
function isBlankLine(node: unknown): boolean {
  return node instanceof Y.XmlElement && node.nodeName === "paragraph" &&
    node.toArray().every((child) => child instanceof Y.XmlText && child.length === 0);
}

/** Whether a page ends with an empty line below its other blocks: the one people type on, which the editor puts there. */
export function endsWithBlankLine(d: Y.Doc): boolean {
  const fragment = d.getXmlFragment(CONTENT_FIELD);
  return fragment.length > 1 && isBlankLine(fragment.get(fragment.length - 1));
}

export interface AppendOptions {
  /**
   * They go as if someone had written them there: before the empty line kept at the end of a page (the one people type on), and in place
   * of the only line of an empty page.
   */
  beforeBlankLine?: boolean;
  /** Called at the very moment they are written; when it throws, nothing is. */
  before?: () => void;
  /** See editContent. */
  tells?: boolean;
}

/** Adds blocks at the end of a page. `writer`: see editContent. */
export async function appendContent(collab: Collab, db: Db, pageId: string, nodes: ProseMirrorNode[], writer: string | null, opts: AppendOptions = {}) {
  const append = (d: Y.Doc) => {
    opts.before?.();
    d.transact(() => {
      const fragment = d.getXmlFragment(CONTENT_FIELD);
      if (!opts.beforeBlankLine || !fragment.length || !nodes.length) return fillY(fragment, nodes);
      const last = fragment.get(fragment.length - 1);
      if (!isBlankLine(last)) return fillY(fragment, nodes);
      if (fragment.length === 1) {
        fragment.delete(0, 1);
        return fillY(fragment, nodes);
      }
      fillY(fragment, nodes, fragment.length - 1);
    });
  };
  await editContent(collab, db, pageId, append, writer, opts.tells);
}

/**
 * Adds a link to a new subpage at the end of its parent, as if someone had written it there (it can be removed
 * like any link). It goes before a trailing empty paragraph, so the line people type on stays last.
 */
export async function linkChildPage(collab: Collab, db: Db, parentId: string, page: { id: string; title: string }) {
  // A locked page's content stays as it is: the subpage is still in the sidebar.
  if (isLocked(db, parentId)) return;
  const block = { type: "paragraph", content: [{ type: "pageLink", attrs: { pageId: page.id, title: page.title } }] };
  await editContent(collab, db, parentId, (d) =>
    d.transact(() => {
      const fragment = d.getXmlFragment(CONTENT_FIELD);
      const last = fragment.length ? fragment.get(fragment.length - 1) : null;
      const blankLast = isBlankLine(last) && fragment.length > 1;
      fillY(fragment, [block], blankLast ? fragment.length - 1 : fragment.length);
    }),
    null,
  );
}

/** The page that a block leads to when it is a line with only a link: spaces beside it don't count, "/page" writes one. */
export function linkLineTo(node: ProseMirrorNode): string | null {
  if (node.type !== "paragraph") return null;
  const [link, ...more] = (node.content ?? []).filter((child) => child.type !== "text" || child.text?.trim());
  return link?.type === "pageLink" && !more.length && typeof link.attrs?.pageId === "string" ? link.attrs.pageId : null;
}

/** Whether a page's content has a line with only a link to one of these pages. */
export function hasLinkLine(collab: Collab, db: Db, parentId: string, ...pageIds: string[]): boolean {
  const wanted = new Set<string | null>(pageIds);
  return (readContent(collab, db, parentId).content ?? []).some((node) => wanted.has(linkLineTo(node)));
}

/** Removes the lines holding only a link to one of these pages, which moved out of this one or are gone (links within text stay). */
export async function unlinkChildPage(collab: Collab, db: Db, parentId: string, ...pageIds: string[]) {
  if (isLocked(db, parentId)) return;
  if (!hasLinkLine(collab, db, parentId, ...pageIds)) return;
  const wanted = new Set<string | null>(pageIds);
  await editContent(collab, db, parentId, (d) =>
    d.transact(() => {
      const fragment = d.getXmlFragment(CONTENT_FIELD);
      for (let i = fragment.length - 1; i >= 0; i--) {
        const block = fragment.get(i);
        if (block instanceof Y.XmlElement && block.nodeName === "paragraph" && wanted.has(linkLineTo(yToJson(block)[0]!))) fragment.delete(i, 1);
      }
    }),
    null,
  );
}

/** A page's content as it is now, with what people are typing included. */
export function readContent(collab: Collab, db: Db, pageId: string): ProseMirrorNode {
  const live = collab.documents.get(pageId);
  if (live) return yDocToProsemirrorJSON(live);
  const row = db.select({ json: pages.contentJson }).from(pages).where(eq(pages.id, pageId)).get();
  return (row?.json as ProseMirrorNode | null) ?? { type: "doc", content: [] };
}

/** Replace ranges of root blocks, in order, resolved inside the same transaction; other blocks keep their Yjs identity.
 * resolve returns none for a no-op and must throw before any write when a range is invalid. `writer`: see editContent. */
export async function replaceRootBlocks(collab: Collab, db: Db, pageId: string,
  resolve: (doc: ProseMirrorNode) => { from: number; to: number; nodes: ProseMirrorNode[] }[], writer: string | null) {
  await editContent(collab, db, pageId, d => d.transact(() => {
    const fragment = d.getXmlFragment(CONTENT_FIELD);
    const targets = resolve(yDocToProsemirrorJSON(d));
    if (!targets.length) return;
    if (fragment.toArray().some(item => !(item instanceof Y.XmlElement)) ||
        targets.some(({ from, to }, i) => from < (targets[i - 1]?.to ?? 0) || to < from || to > fragment.length)) {
      throw new Error("Invalid root block range.");
    }
    // From the end, so that the places of those before stay what they are.
    for (const { from, to, nodes } of [...targets].reverse()) {
      if (to > from) fragment.delete(from, to - from);
      if (nodes.length) fillY(fragment, nodes, from);
    }
  }), writer);
}
