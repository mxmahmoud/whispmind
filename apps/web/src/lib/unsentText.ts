import { HocuspocusProvider, MessageType, type onMessageParameters } from "@hocuspocus/provider";
import { IndexeddbPersistence } from "y-indexeddb";
import * as Y from "yjs";
import { askSession } from "./askServer";
import { collabUrl, NOT_TAKEN, openTexts, takeOlderCopies } from "./liveDocument";
import { markedCopies, pageCopy } from "./offline";

/*
 * What somebody wrote in pages and the server lacks. An open page sends it by itself once its connection is back (liveDocument.ts).
 * That of a page left before stays in this device's copy, which a sign-out deletes: so it is sent before that.
 */

/** How long, in milliseconds, the browser's storage or the server may say nothing before a text can't be sent now. */
const SILENCE = 5000;
/** So many texts are on their way at the same time. */
const AT_A_TIME = 4;

/** "silent": no answer, which the others wouldn't get either. */
type Outcome = "sent" | "refused" | "silent";

/**
 * Sends all that was written in pages on this device and that the server may lack: in pages left before the connection was
 * back, in any tab, and in those open in this one. Returns the ids of the documents of which it couldn't send all, and of those
 * whose copy couldn't be looked at in time: what they hold may be lacking as well.
 *
 * The marks beside the copies stay: an open page takes its own away once it hears that the server has all of it.
 */
export async function sendTexts(userId: string | undefined): Promise<string[]> {
  const copies = await markedCopies(NOT_TAKEN);
  const marked = new Set(copies.marked);
  const ids = new Set([...marked, ...[...openTexts].filter((text) => text.unsent()).map((text) => text.id)]);
  const unknown = copies.unknown.filter((id) => !ids.has(id));
  if (!ids.size) return unknown;
  let answers = (await inTime(askSession(userId), "unknown")) === "in";
  const waiting = [...ids];
  const unsent: string[] = [];
  const sendNext = async () => {
    for (let id = waiting.shift(); id; id = waiting.shift()) {
      const outcome = await sendText(id, { userId, hasCopy: marked.has(id), answers: () => answers }).catch((): Outcome => "refused");
      if (outcome === "silent") answers = false;
      if (outcome !== "sent") unsent.push(id);
    }
  };
  await Promise.all(Array.from({ length: AT_A_TIME }, sendNext));
  return [...unsent, ...unknown];
}

/** What `promise` leads to, or `late` when that takes too long. */
async function inTime<T>(promise: Promise<T>, late: T): Promise<T> {
  let timer: number | undefined;
  const over = new Promise<T>((resolve) => (timer = window.setTimeout(() => resolve(late), SILENCE)));
  return Promise.race([promise, over]).finally(() => window.clearTimeout(timer));
}

/** Reads a copy into `doc` and lets go of it. Returns whether it holds something that the server may lack; null when it can't be read. */
async function readCopy(id: string, doc: Y.Doc): Promise<boolean | null> {
  const copy = new IndexeddbPersistence(pageCopy(id), doc);
  const read = async () => {
    await copy.whenSynced;
    await takeOlderCopies(id, doc, copy);
    // The mark beside a copy from before an update stays there after its text was taken over, and sent.
    return !!(await copy.get(NOT_TAKEN));
  };
  return inTime<boolean | null>(read(), null).finally(() => void copy.destroy());
}

/** Sends one document, over a connection of its own: that of an open page may be waiting for its next try, or be dead. */
async function sendText(id: string, { userId, hasCopy, answers }: { userId: string | undefined; hasCopy: boolean; answers: () => boolean }): Promise<Outcome> {
  const doc = new Y.Doc();
  const open = [...openTexts].filter((text) => text.id === id);
  /** Takes over what stands in the open page, also when the browser keeps no copy of it. Returns whether that was anything new. */
  const takeOpen = () => {
    const news = open.map((text) => Y.encodeStateAsUpdate(text.doc)).filter((update) => !Y.snapshotContainsUpdate(Y.snapshot(doc), update));
    for (const update of news) Y.applyUpdate(doc, update);
    return news.length > 0;
  };
  let provider: HocuspocusProvider | undefined;
  let timer: number | undefined;
  try {
    const mayLack = hasCopy && (await readCopy(id, doc));
    if (mayLack === null) return "refused";
    if (!mayLack && !open.some((text) => text.unsent())) return "sent";
    takeOpen();
    if (!answers()) return "silent";
    // The token says whose the text is: the server takes it from nobody else who has signed in here meanwhile. Nobody is told
    // that the person has the page open.
    provider = new HocuspocusProvider({ url: collabUrl(), name: id, document: doc, awareness: null, token: userId ?? "session" });
    const connection = provider;
    return await new Promise<Outcome>((resolve) => {
      const heard = () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => resolve("silent"), SILENCE);
      };
      heard();
      connection.on("message", ({ message }: onMessageParameters) => {
        heard();
        message.readVarString();
        // For reading only, the server takes nothing that it lacks.
        if (message.readVarUint() === MessageType.SyncStatus && (message.readVarUint() as number) !== 1) resolve("refused");
      });
      connection.on("authenticationFailed", () => resolve("refused"));
      // The server has all of it, unless something was written in the open page meanwhile.
      connection.on("unsyncedChanges", ({ number }: { number: number }) => void (number || takeOpen() || resolve("sent")));
    });
  } finally {
    window.clearTimeout(timer);
    provider?.destroy();
    doc.destroy();
  }
}
