import { useSyncExternalStore } from "react";
import { CONTENT_VERSION, t, type CellValue, type DatabaseData, type DatabaseRow, type PageDetail } from "@whispmind/shared";
import { api, ApiError, isOfflineError, isOnline } from "./api";
import { askSession } from "./askServer";
import { forgetStartupLog } from "./startupLog";
import { forgetTree, readTreeAnew } from "./treeOpen";

/**
 * Changes made while the server can't be reached: database cells and page settings (title, icon, width).
 * They are kept in this browser, shown at once, and sent in order when the connection comes back.
 * Each one overwrites the value on the server: the last change of a cell wins.
 * Page content doesn't go through here: it is a Yjs document, kept on the device and merged by the editor.
 */
export interface QueuedChange {
  path: string;
  method: "PATCH";
  body: Record<string, unknown>;
}

// Moved from their former nootion-* names by storage-migration.ts before this module loads.
const QUEUE_KEY = "whispmind-offline-queue";
const USER_KEY = "whispmind-offline-user";

function load(): QueuedChange[] {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) ?? "[]") as QueuedChange[];
  } catch {
    return [];
  }
}

/** Whose the kept data is, as the storage says it to all tabs. Undefined when it can't be read. */
function named(): string | null | undefined {
  try {
    return localStorage.getItem(USER_KEY);
  } catch {
    return undefined;
  }
}

let queue = load();
let failures: string[] = [];
let state = { pending: queue.length, failures };
const listeners = new Set<() => void>();

/**
 * Whom the storage named when this tab loaded its queue, and after each claim. Every tab has a queue of its own while the
 * name is one for all: once it is another, this tab's queue is not that person's. It stays when a sign-in ends by itself.
 */
let held = named();
/** The person signed in in this tab, as `keptFor` tells it. */
let person: string | null | undefined;

/** Whether another tab has claimed this device for somebody else. */
function isSomeoneElses(): boolean {
  const now = named();
  return typeof now === "string" && now !== held;
}

/**
 * Whose changes are kept here: undefined as long as nobody was signed in since the app was loaded, null once that is over
 * or this device is somebody else's. Whoever saves something typed sends nothing while it is null: the server would take
 * it as the next person's. Not null when the storage names nobody: the server refuses by itself what comes after a sign-out,
 * and a browser that has cleaned up its storage must not keep an open table from being saved without a word.
 */
export const keptFor = (): string | null | undefined => (isSomeoneElses() ? null : person);

/** Nobody is signed in here any more, or somebody else is. What waits for the server goes on waiting for the same person. */
export function personLeft() {
  person = null;
}

/**
 * Whether this tab's queue still belongs to the person the storage names. It doesn't once somebody has signed out in
 * another tab, or signed in there: then none of it may be sent, or stay on the device. A sign-in that ends by itself
 * leaves the name, and the queue waits for the same person.
 */
function isOurs(): boolean {
  const now = named();
  return now === undefined || now === held;
}

function tell() {
  state = { pending: queue.length, failures };
  listeners.forEach((l) => l());
}

function changed() {
  if (isOurs()) {
    try {
      if (queue.length) localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
      else localStorage.removeItem(QUEUE_KEY);
    } catch {
      // Storage full or blocked: the queue still lives until the page is closed.
    }
  } else {
    // What the storage holds by now is somebody else's, or removed for good: this tab only lets go of its own.
    queue = [];
    failures = [];
  }
  tell();
}

/** Number of changes waiting for the server, and the errors of those it refused. */
export function useOfflineQueue() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

/** The same for whoever asks once. */
export const offlineQueue = () => state;

export function dismissFailures() {
  failures = [];
  changed();
}

/** The change that is on its way to the server. */
let sending: QueuedChange | null = null;

/** Keeps a change for later. Fails when that can't be, so that nobody takes it for saved. */
function enqueue(change: QueuedChange) {
  // Several edits of the same row or page in a row make one request, unless the one before is on its way already.
  const last = queue[queue.length - 1];
  if (last && last !== sending && last.path === change.path) {
    const values = last.body.values && change.body.values ? { values: { ...(last.body.values as object), ...(change.body.values as object) } } : {};
    queue[queue.length - 1] = { ...last, body: { ...last.body, ...change.body, ...values } };
  } else queue.push(change);
  changed();
  // The queue isn't this person's any more, and was let go of with this change. After the sign-in there is nobody to tell.
  if (!queue.length && keptFor() !== null) throw new ApiError(0, "offline", t("offline.unavailable"));
}

/**
 * A 401 says that a sign-in is missing, and nothing about this change: the server's own ("unauthorized"), or that of a proxy
 * in front of it, which has no code of the server's. Only the question for a page's password is about the change itself.
 */
const needsSignIn = (e: unknown): e is ApiError => e instanceof ApiError && e.status === 401 && e.code !== "password_required";

/**
 * Sends a change, or keeps it for later when the server can't be reached, also when that is because a proxy in front of it
 * wants a sign-in of its own first. That the server itself knows nobody any more is a refusal.
 * Returns the server's answer, or null when the change was queued, or belongs to nobody who is signed in here any more.
 */
export async function sendOrQueue<T>(path: string, body: Record<string, unknown>): Promise<T | null> {
  // Somebody else has signed in in another tab, and this one is about to hear of it: the server would take it as theirs.
  if (isSomeoneElses()) return null;
  // Earlier changes go first, so the order is kept.
  if (!isOnline() || queue.length) {
    enqueue({ path, method: "PATCH", body });
    void flush();
    return null;
  }
  const whose = held;
  try {
    return await api<T>(path, { method: "PATCH", body });
  } catch (e) {
    if (!isOfflineError(e) && !(needsSignIn(e) && e.code !== "unauthorized")) throw e;
    // The answer took so long that somebody else is signed in here by now: it would wait, and be sent, as theirs.
    if (held !== whose) return null;
    enqueue({ path, method: "PATCH", body });
    return null;
  }
}

let flushing: Promise<void> | null = null;
let onFlushed: () => void = () => {};

/** Called once queued changes have reached the server, to reload what they changed. */
export function setFlushedHandler(fn: () => void) {
  onFlushed = fn;
}

/**
 * Sends the queued changes in order. Stops at the first one that can't reach the server, or needs a sign-in first.
 *
 * Before the first of them it asks the server who is signed in: another person may have signed in in another tab whom the
 * storage doesn't name yet, and the server would take the changes as theirs. No answer means no connection, and any other
 * than the person whose they are means that they go on waiting. One question is enough for a run. What is left is the time
 * between it and the last change: a person who signs in within it is noticed once the storage names them.
 */
export function flush(): Promise<void> {
  if (flushing) return flushing;
  flushing = (async () => {
    let sent = 0;
    /** Who is signed in, as the server has said in this run. */
    let signedIn: string | null = null;
    while (queue.length && person !== null) {
      if (!isOurs()) {
        changed();
        break;
      }
      // Not known only where nobody has been signed in and the storage names nobody: there is nobody to compare with.
      const whose = person ?? held;
      if (whose && whose !== signedIn) {
        if ((await askSession(whose)) !== "in") break;
        signedIn = whose;
        // Meanwhile the queue may have been cleared, or have become another person's.
        continue;
      }
      const change = queue[0];
      let refused: string | null = null;
      sending = change;
      try {
        await api(change.path, { method: change.method, body: change.body });
      } catch (e) {
        if (isOfflineError(e) || needsSignIn(e)) break;
        // Refused (deleted row, access taken away…): dropped, and the user is told.
        refused = e instanceof ApiError ? e.message : String(e);
      } finally {
        sending = null;
      }
      // The queue may have been cleared meanwhile, and hold another person's changes by now.
      if (queue[0] !== change) continue;
      if (refused !== null) failures = [...failures, refused];
      queue = queue.slice(1);
      sent++;
      changed();
    }
    if (sent) onFlushed();
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

/** Tries again when the device comes back online, and every few seconds while changes are waiting. */
export function startOfflineSync() {
  window.addEventListener("online", () => void flush());
  window.setInterval(() => {
    if (queue.length && person !== null) void flush();
    // Tells whether the server is back, even when nothing on screen asks it.
    else if (!isOnline() && navigator.onLine) void api("/health").catch(() => {});
  }, 10_000);
  void flush();
}

const ROW_PATH = /^\/databases\/([^/]+)\/rows\/([^/]+)$/;
const PAGE_PATH = /^\/pages\/([^/]+)$/;

/** What has a name of its own as a page: a page in a list, a database, or a row, which is a page too. */
interface Named {
  id: string;
  title: string;
  icon: string | null;
}

/** The same with the title and the icon of a change to the page's settings, when that is a change to this page. */
function renamedBy<T extends Named>(change: QueuedChange, page: T): T {
  if (PAGE_PATH.exec(change.path)?.[1] !== page.id) return page;
  const { title, icon } = change.body as Partial<Named>;
  return { ...page, ...(title !== undefined && { title }), ...(icon !== undefined && { icon }) };
}

/** A row with the changes still waiting for the server: those of its cells, and of its title and icon on its page. */
export function withQueuedRow(databaseId: string, row: DatabaseRow, titleProp?: string): DatabaseRow {
  let out = row;
  for (const change of queue) {
    const cells = ROW_PATH.exec(change.path);
    if (cells?.[1] === databaseId && cells[2] === row.id) {
      const values = change.body.values as Record<string, CellValue>;
      const title = titleProp && titleProp in values ? String(values[titleProp] ?? "") : out.title;
      out = { ...out, title, values: { ...out.values, ...values } };
    } else out = renamedBy(change, out);
  }
  return out;
}

/** A database with the changes still waiting for the server: those of its cells, and of its own title and icon. */
export function withQueuedChanges(data: DatabaseData): DatabaseData {
  if (!queue.length) return data;
  const titleProp = data.properties.find((p) => p.type === "title")?.id;
  const named = queue.reduce((database, change) => renamedBy(change, database), data);
  return { ...named, rows: data.rows.map((r) => withQueuedRow(data.id, r, titleProp)) };
}

/** Page lists (sidebar) with the titles and icons changed offline. */
export function withQueuedPages<T extends Named>(pages: T[]): T[] {
  if (!queue.some((c) => PAGE_PATH.test(c.path))) return pages;
  return pages.map((page) => queue.reduce((out, change) => renamedBy(change, out), page));
}

/** A page with the settings changes still waiting for the server. */
export function withQueuedPage(page: PageDetail): PageDetail {
  let out = page;
  for (const c of queue) {
    const m = PAGE_PATH.exec(c.path);
    if (m && m[1] === page.id) out = { ...out, ...(c.body as Partial<PageDetail>) };
  }
  return out;
}

/**
 * Removes everything kept on this device for offline use: queued changes, saved answers of the server
 * and page contents. Done at sign-out and when another account signs in on this browser.
 * The log of the app's last starts (My account › Diagnostics) and the pages unfolded in the sidebar go too: they name the
 * account's pages.
 */
export async function clearOfflineData() {
  person = null;
  queue = [];
  failures = [];
  try {
    localStorage.removeItem(QUEUE_KEY);
    localStorage.removeItem(USER_KEY);
  } catch {
    // Nothing saved.
  }
  tell();
  forgetStartupLog();
  forgetTree();
  await Promise.all([
    // The service worker's saved answers, under its current name and the one it had before the rename. Without HTTPS there
    // are none, and a frame of the page may go by that name: reading it would throw, and the page contents would stay.
    ...(window.isSecureContext && "caches" in window ? API_CACHES.map((name) => caches.delete(name)) : []),
    indexedDB.databases?.().then((dbs) => Promise.all(dbs.filter((d) => d.name?.startsWith(PAGE_DB_PREFIX)).map((d) => deleteDb(d.name!)))),
  ]).catch(() => {});
}

/** The service worker's cache of API answers (public/sw.js API_CACHE), and its name before the rename. */
const API_CACHES = ["whispmind-api", "nootion-api"];

/** Kept from Nootion: the offline copies of pages already stored in browsers use this name; never rename. A sign-out in any tab deletes all of them. */
export const PAGE_DB_PREFIX = "nootion-page-";

/**
 * The name of this device's copy of a page. All tabs of a browser share it, also one from before an update, whose editor deletes in the copy
 * what it doesn't know; the next tab would take that to the server. So the copies of each content version have a name of their own.
 */
export const pageCopy = (id: string) => `${PAGE_DB_PREFIX}v${CONTENT_VERSION}-${id}`;
/** The names it had before, the oldest first. What such a copy holds is taken over as the page is opened (liveDocument.ts). */
export const olderPageCopies = (id: string) => [`${PAGE_DB_PREFIX}${id}`, ...Array.from({ length: CONTENT_VERSION - 2 }, (_, i) => `${PAGE_DB_PREFIX}v${i + 2}-${id}`)];

/** The document that a copy is of, by the copy's name, also one from before an update. The ids of pages never begin with a "v". */
const COPY_OF = new RegExp(`^${PAGE_DB_PREFIX}(?:v\\d+-)?(.+)$`);

/** Whether `mark` stands beside a copy, in the store that y-indexeddb has for such things. Nothing of the page itself is read. */
const hasMark = (name: string, mark: string) =>
  new Promise<boolean>((resolve) => {
    const req = indexedDB.open(name);
    // Deleted meanwhile: it isn't made anew by looking into it.
    req.onupgradeneeded = () => req.transaction!.abort();
    req.onerror = () => resolve(false);
    req.onsuccess = () => {
      const db = req.result;
      const is = (marked: boolean) => {
        db.close();
        resolve(marked);
      };
      if (!db.objectStoreNames.contains("custom")) return is(false);
      const found = db.transaction("custom").objectStore("custom").get(mark);
      found.onsuccess = () => is(found.result !== undefined);
      found.onerror = () => is(false);
    };
  });

/** How long, in milliseconds, the browser's storage may say nothing before the copies not looked at by then are left so. */
const STORAGE_SILENCE = 3000;

/**
 * The ids of the documents that have `mark` beside a copy on this device, whichever tab has put it there (`marked`), and of those
 * with a copy that wasn't looked at in time (`unknown`): it may stand there, too. A list of the copies that doesn't come in time
 * counts as one of those, without an id. None in a browser that can't say which copies there are: it keeps them at a sign-out too.
 */
export async function markedCopies(mark: string): Promise<{ marked: string[]; unknown: string[] }> {
  const idOf = (name: string) => COPY_OF.exec(name)![1]!;
  const marked = new Set<string>();
  /** The copies still to be looked at, by name; null until they are listed. */
  let waiting: Set<string> | null = null;
  let timer: number | undefined;
  let stop = () => {};
  const silent = new Promise<void>((resolve) => (stop = resolve));
  // A browser whose storage doesn't answer must not hold up whoever asks for ever. One with many copies takes its time, and
  // each of them that answers shows that it goes on.
  const heard = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(stop, STORAGE_SILENCE);
  };
  const look = async () => {
    const dbs = (await indexedDB.databases?.().catch(() => [])) ?? [];
    const copies = new Set(dbs.flatMap(({ name }) => (name && COPY_OF.test(name) ? [name] : [])));
    waiting = copies;
    heard();
    await Promise.all(
      [...copies].map(async (name) => {
        if (await hasMark(name, mark)) marked.add(idOf(name));
        copies.delete(name);
        heard();
      }),
    );
  };
  heard();
  await Promise.race([look().catch(() => {}), silent]);
  window.clearTimeout(timer);
  const left = waiting as Set<string> | null;
  return { marked: [...marked], unknown: left ? [...new Set([...left].map(idOf))].filter((id) => !marked.has(id)) : [""] };
}

const deleteDb = (name: string) =>
  new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(name);
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });

/** Clears the data of another account before this one uses the offline copy. */
export async function claimOfflineData(userId: string) {
  if (named() !== userId) {
    await clearOfflineData();
    try {
      localStorage.setItem(USER_KEY, userId);
    } catch {
      // Checked again next time.
    }
  } else if (held !== userId) {
    // Another tab has done so already. This one still holds the changes of the person before and the pages they unfolded,
    // and nothing else of theirs: what the browser keeps is the new person's by now, perhaps changed by them without a
    // connection.
    queue = [];
    failures = [];
    tell();
    readTreeAnew();
  }
  // Read back, as writing it can fail.
  held = named();
  person = userId;
}
