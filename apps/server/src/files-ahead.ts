import { createHmac } from "node:crypto";
import { fileRemovalsSettled, fileStore, removeStoredFile, type FileStore } from "./files.js";
import { secretKey } from "./secrets.js";

/**
 * Files that a computer sends ahead of the sync push that adds them (routes/sync.ts). Until that push, no attachment says whose
 * they are, and the id they come with is no secret: it stands in the text of a page already. So each is stored under a name made
 * of the space, the person and the id. Whoever else sends a file under the same id, or the same person to another space, writes
 * another file, and a push takes only what its own person sent to its space. A token doesn't count: the app renews its own
 * between the two requests.
 */
const PREFIX = "ahead-";

/**
 * How long a file waits for its push. The app pushes right after it sent the files, 100 changes at a time, and sends them again
 * when a round breaks off. Between the two requests, though, a computer can be asleep for days.
 */
export const AHEAD_KEPT_MS = 7 * 86_400_000;

/** Whether a stored file waits for its push. Attachments are named by UUIDs, which never look like this. */
export const isAheadFile = (name: string) => name.startsWith(PREFIX);

/**
 * The name under which a file waits. It is made with the server's secret, so that nobody can work it out and name the file in a
 * cell or a page. In the form of a file id (files.ts), at most 64 characters.
 */
export function aheadName(appSecret: string, workspaceId: string, userId: string, id: string): string {
  const key = secretKey(appSecret, "files-ahead");
  return PREFIX + createHmac("sha256", key).update(JSON.stringify([workspaceId, userId, id])).digest("hex").slice(0, 64 - PREFIX.length);
}

// The last one in line for each name.
const line = new Map<string, Promise<void>>();

/** Waits until all who asked for one of these names before are done, then keeps the names until the returned function is called. */
async function inTurn(names: string[]): Promise<() => void> {
  const before = names.map((n) => line.get(n));
  let leave!: () => void;
  const mine = new Promise<void>((resolve) => (leave = resolve));
  for (const n of names) line.set(n, mine);
  await Promise.all(before);
  return () => {
    for (const n of names) if (line.get(n) === mine) line.delete(n);
    leave();
  };
}

/** Requests to a bucket at a time. */
const AT_ONCE = 8;

/** Runs `fn` for each, a few at a time. When some fail, the others of that group end first. */
async function forEachFile<T>(list: T[], fn: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < list.length; i += AT_ONCE) {
    const failed = (await Promise.allSettled(list.slice(i, i + AT_ONCE).map(fn))).find((r) => r.status === "rejected");
    if (failed) throw failed.reason;
  }
}

// The names sent again while files are being cleared: a set for each clearing under way.
const sentMeanwhile = new Set<Set<string>>();

/**
 * Keeps a file under its waiting name (aheadName), in place of the one sent before. A push that is taking that one ends first, so
 * `needed` is asked only then: once the attachment is there, its file never changes.
 */
export async function keepFileAhead(store: FileStore, name: string, data: Buffer, needed: () => boolean): Promise<void> {
  const leave = await inTurn([name]);
  try {
    if (!needed()) return;
    await store.putBuffer(name, data);
    for (const names of sentMeanwhile) names.add(name);
  } finally {
    leave();
  }
}

/**
 * For a push, which keeps `ids` from being removed meanwhile (keepFiles): puts the files that wait for these attachments under
 * their ids, for those that `exists` doesn't know yet. Returns the ids that have a file now. `done`, once the attachments are
 * stored or were left out, takes the waiting files away, or keeps them for a later push and takes the others away. Until then, no
 * other push takes a file for the same attachments, or one person's attachment could get the file of another.
 */
export async function takeFilesAhead(store: FileStore, ids: string[], nameOf: (id: string) => string, exists: (id: string) => boolean) {
  const files = [...new Set(ids)].map((id) => ({ id, name: nameOf(id) }));
  const leave = await inTurn(files.flatMap((f) => [f.id, f.name]));
  const taken: typeof files = [];
  const removeOne = async ({ id, name }: (typeof files)[number]) => {
    if (exists(id)) await store.remove(name);
    else await removeStoredFile(store, id, () => !exists(id));
  };
  const done = async () => {
    try {
      // What can't be removed now goes later: a waiting file with its time, one without an attachment with the orphan cleaner.
      await forEachFile(taken, (f) => removeOne(f).catch(() => undefined));
    } finally {
      leave();
    }
  };
  try {
    // An attachment with this id may just have been deleted: its file goes before the new one comes.
    await fileRemovalsSettled();
    await forEachFile(files, async (f) => {
      if (!exists(f.id) && (await store.link(f.name, f.id))) taken.push(f);
    });
  } catch (err) {
    await done();
    throw err;
  }
  return { ids: taken.map((f) => f.id), done };
}

/** Removes the files that no push came for in time (AHEAD_KEPT_MS); returns how many. */
export async function clearFilesAhead(dataDir: string, now = Date.now()): Promise<number> {
  const store = fileStore(dataDir);
  const sent = new Set<string>();
  sentMeanwhile.add(sent);
  try {
    const late: string[] = [];
    for await (const f of store.list()) if (isAheadFile(f.id) && now - f.modified.getTime() > AHEAD_KEPT_MS) late.push(f.id);
    let removed = 0;
    for (const name of late) {
      const leave = await inTurn([name]);
      try {
        // Sent again since the files were listed: its time starts anew.
        if (sent.has(name)) continue;
        await store.remove(name);
        removed++;
      } finally {
        leave();
      }
    }
    return removed;
  } finally {
    sentMeanwhile.delete(sent);
  }
}
