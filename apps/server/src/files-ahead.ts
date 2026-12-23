import { createHash, createHmac } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { Db, DbLike } from "./db/index.js";
import { attachments, pages, syncState } from "./db/schema.js";
import { fileRemovalsSettled, fileStore, removeStoredFile, type FileStore } from "./files.js";
import { secretKey } from "./secrets.js";

/**
 * Files that a computer sends ahead of the sync push that adds them (routes/sync.ts). Until that push, no attachment says whose
 * they are, and the id they come with is no secret: it stands in the text of a page already. So each is stored under a name made
 * of the space, the person and the id. Whoever else sends a file under the same id, or the same person to another space, writes
 * another file, and a push takes only what its own person sent to its space. A token doesn't count: the app renews its own
 * between the two requests. Nor may a push add an attachment under an id that somebody else brought here first (belongsToOthers).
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

/** Who sends files or changes, and to which space. */
export interface Sender {
  space: string;
  person: string;
}

/**
 * An attachment's id is there once on the whole server, and stays with whoever adds it first. A computer sends 100 changes at a
 * time, so a page often names a file some time before the file comes, and whoever reads the page could add another file under
 * that id. So until its attachment is there, an id belongs to whoever brought it here first, in a page or with a file (see
 * belongsToOthers). That is noted beside the sync's own state, one row for each id, for as long as a file waits.
 */
const NOTE = "file:";
const noteOf = (id: string) => eq(syncState.key, NOTE + id);

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const NAMED = new RegExp(`/api/attachments/(${UUID})|"id":"(${UUID})"`, "g");
/** The most ids that one push notes, so that a page full of made-up ones doesn't fill the database. */
const NAMED_MAX = 1000;

/**
 * Notes who brought them first for the files that pushed pages name, in their text (a Yjs update, which holds an address as it
 * is), cover and file cells: those that have neither an attachment nor a note.
 */
export function noteNamedFiles(db: DbLike, { space, person }: Sender, named: { content: string | null; cover: string | null; props: unknown }[]): void {
  const ids = new Set<string>();
  for (const p of named)
    for (const text of [Buffer.from(p.content ?? "", "base64").toString("latin1"), p.cover ?? "", JSON.stringify(p.props ?? {})])
      for (const m of text.matchAll(NAMED)) ids.add((m[1] ?? m[2])!);
  if (!ids.size) return;
  db.run(sql`
    INSERT INTO sync_state (key, value)
    SELECT ${NOTE} || named.value, json_object('space', ${space}, 'person', ${person}, 'at', ${Date.now()})
    FROM json_each(${JSON.stringify([...ids])}) AS named
    WHERE NOT EXISTS (SELECT 1 FROM attachments AS a WHERE a.id = named.value)
      AND NOT EXISTS (SELECT 1 FROM sync_state AS s WHERE s.key = ${NOTE} || named.value)
    LIMIT ${NAMED_MAX}
  `);
}

/** The same for a file that is being sent, unless its id has a note. Sent again, it starts the time of its own note anew. */
function noteSentFile(db: DbLike, { space, person }: Sender, id: string): void {
  db.run(sql`
    INSERT INTO sync_state (key, value) VALUES (${NOTE + id}, json_object('space', ${space}, 'person', ${person}, 'at', ${Date.now()}))
    ON CONFLICT (key) DO UPDATE SET value = excluded.value WHERE json_remove(value, '$.at') = json_remove(excluded.value, '$.at')
  `);
}

/**
 * Whether a push may not add an attachment because its id belongs to somebody else: a person who brought it to another space, or
 * one who brought it to this space and whose file waits here. A page alone doesn't keep the others of its space from adding the
 * file, and the very same file is taken from any of them: a computer that is linked to the space anew, with another account, sends
 * everything again.
 */
async function belongsToOthers(db: Db, store: FileStore, from: Sender, id: string, nameOf: NameOf): Promise<boolean> {
  const note = db.select({ value: syncState.value }).from(syncState).where(noteOf(id)).get()?.value;
  const first = note ? (JSON.parse(note) as Sender) : null;
  if (!first || first.person === from.person) return false;
  if (first.space !== from.space) return true;
  const theirs = nameOf(first, id);
  return (await store.size(theirs)) !== null && !(await sameFile(store, theirs, nameOf(from, id)));
}

async function sameFile(store: FileStore, a: string, b: string): Promise<boolean> {
  if ((await store.size(a)) !== (await store.size(b))) return false;
  const digest = async (name: string) => {
    const hash = createHash("sha256");
    for await (const chunk of (await store.open(name))?.stream ?? []) hash.update(chunk as Buffer);
    return hash.digest("hex");
  };
  return (await digest(a)) === (await digest(b));
}

/** The name under which a file waits (aheadName), for a push. */
export type NameOf = (from: Sender, id: string) => string;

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

/** The space of the attachment with this id, if there is one. */
const spaceOf = (db: Db, id: string) =>
  db.select({ space: pages.workspaceId }).from(attachments).innerJoin(pages, eq(pages.id, attachments.pageId)).where(eq(attachments.id, id)).get()?.space;

/**
 * Keeps a file under its waiting name, in place of the one sent before. An attachment never changes, so there is nothing to keep
 * for one that the space has. Of one in another space nothing is said, and nothing done differently, or the time it takes would
 * tell: the file waits, and no push takes it. A push that is taking the file sent before ends first.
 */
export async function keepFileAhead(db: Db, store: FileStore, from: Sender, id: string, nameOf: NameOf, data: Buffer): Promise<void> {
  const name = nameOf(from, id);
  const leave = await inTurn([name]);
  try {
    const space = spaceOf(db, id);
    if (space === from.space) return;
    // Noted for the space that has the attachment: should it be deleted there, it can also come back there.
    noteSentFile(db, { ...from, space: space ?? from.space }, id);
    await store.putBuffer(name, data);
    for (const names of sentMeanwhile) names.add(name);
  } finally {
    leave();
  }
}

/**
 * For a push, which keeps `ids` from being removed meanwhile (keepFiles): puts the files that wait for these attachments under
 * their ids, for those that aren't there yet and don't belong to others. Returns the ids that have a file now. `done`, once the
 * attachments are stored or were left out, takes the waiting files away, or keeps them for a later push and takes the others away.
 * Until then, no other push takes a file for the same attachments, or an attachment could get the file meant for another one.
 */
export async function takeFilesAhead(db: Db, store: FileStore, from: Sender, ids: string[], nameOf: NameOf) {
  const exists = (id: string) => spaceOf(db, id) !== undefined;
  const files = [...new Set(ids)].map((id) => ({ id, name: nameOf(from, id) }));
  const leave = await inTurn(files.flatMap((f) => [f.id, f.name]));
  const taken: typeof files = [];
  const removeOne = async ({ id, name }: (typeof files)[number]) => {
    if (!exists(id)) return removeStoredFile(store, id, () => !exists(id));
    db.delete(syncState).where(noteOf(id)).run();
    await store.remove(name);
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
      if (exists(f.id) || (await belongsToOthers(db, store, from, f.id, nameOf))) return;
      if (await store.link(f.name, f.id)) taken.push(f);
    });
  } catch (err) {
    await done();
    throw err;
  }
  return { ids: taken.map((f) => f.id), done };
}

/**
 * The files that a pass over stored files couldn't remove: how many, and why the first one couldn't. Not each error: a store that refuses
 * every removal would have the pass hold one for each file.
 */
export interface NotRemoved {
  count: number;
  first?: unknown;
}
export function countNotRemoved(failed: NotRemoved, err: unknown): void {
  if (!failed.count++) failed.first = err;
}

/** What such a pass ends with when there are any: it went through all files, and the next one tries these again. */
export const notAllRemoved = (failed: NotRemoved, of: number) => new Error(`${failed.count} of ${of} files couldn't be removed`, { cause: failed.first });

/**
 * Removes the files that no push came for in time (AHEAD_KEPT_MS), and the notes on whose an id is; returns how many files. Fails
 * once it is through when some couldn't be removed (notAllRemoved).
 */
export async function clearFilesAhead(db: Db, dataDir: string, now = Date.now()): Promise<number> {
  // Only notes are JSON in that table.
  db.run(sql`DELETE FROM sync_state WHERE CASE WHEN key LIKE ${NOTE + "%"} THEN json_extract(value, '$.at') < ${now - AHEAD_KEPT_MS} END`);
  const store = fileStore(dataDir);
  const sent = new Set<string>();
  sentMeanwhile.add(sent);
  try {
    const late: string[] = [];
    for await (const f of store.list()) if (isAheadFile(f.id) && now - f.modified.getTime() > AHEAD_KEPT_MS) late.push(f.id);
    const failed: NotRemoved = { count: 0 };
    let removed = 0;
    for (const name of late) {
      const leave = await inTurn([name]);
      try {
        // Sent again since the files were listed: its time starts anew.
        if (sent.has(name)) continue;
        await store.remove(name);
        removed++;
      } catch (err) {
        countNotRemoved(failed, err);
      } finally {
        leave();
      }
    }
    if (failed.count) throw notAllRemoved(failed, late.length);
    return removed;
  } finally {
    sentMeanwhile.delete(sent);
  }
}
