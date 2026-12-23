import { useEffect, useRef, useState } from "react";
import { HocuspocusProvider, MessageType, WebSocketStatus, type AuthorizedScope, type onMessageParameters } from "@hocuspocus/provider";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { IndexeddbPersistence } from "y-indexeddb";
import * as Y from "yjs";
import { t, type PublicUser } from "@whispmind/shared";
import { api, ApiError } from "./api";
import { PAGE_DB_PREFIX } from "./offline";
import { useSession } from "./session";

/*
 * The live connection of a document open in an editor: a page, or the hidden page of a synced block. The server ends it
 * when access, the sign-in or the lock may have changed (collab.ts), without saying which. The app then asks where the
 * person stands before anything more is sent, and goes on, becomes read-only, or takes the editor away.
 */

/** Asks the server itself: the service worker's copy of an answer says what was true once. */
async function askServer<T>(path: string): Promise<T> {
  let copy = false;
  // An answer that doesn't come counts as no connection, so that the editor doesn't wait for it.
  const late = new AbortController();
  const timer = window.setTimeout(() => late.abort(), 10_000);
  try {
    const answer = await api<T>(path, { signal: late.signal, onCopy: () => (copy = true) });
    if (copy) throw new ApiError(0, "offline", t("offline.unavailable"));
    return answer;
  } finally {
    window.clearTimeout(timer);
  }
}
type Ask = typeof askServer;

/** Where the person stands with a document: "gone" when they may no longer open it, "unknown" when the server can't be asked. */
type Standing<T> = { is: "in"; found: T } | { is: "gone" | "signedOut" | "someoneElse" | "unknown" };

async function askStanding<T>(userId: string | undefined, read: (ask: Ask) => Promise<T>): Promise<Standing<T>> {
  const [me, document] = await Promise.allSettled([askServer<{ user: PublicUser }>("/auth/me"), read(askServer)]);
  const refused = (reason: unknown, ...statuses: number[]) => reason instanceof ApiError && statuses.includes(reason.status);
  if (me.status === "rejected") return { is: refused(me.reason, 401) ? "signedOut" : "unknown" };
  // Something else answered in the server's place, such as the sign-in page of a proxy.
  if (!me.value?.user) return { is: "unknown" };
  if (me.value.user.id !== userId) return { is: "someoneElse" };
  if (document.status === "fulfilled") return { is: "in", found: document.value };
  return { is: refused(document.reason, 403, 404) ? "gone" : "unknown" };
}

/** "asking" from the moment the server ended the connection until it is open again; "down" when it is the network's doing. */
export type Connection = "open" | "asking" | "down";

/** The codes the server closes a connection with by itself: to have it checked again, or for want of a sign-in. */
const ENDED_BY_SERVER = [4000, 4401];

interface Followed<T> {
  ask: () => Promise<Standing<T>>;
  /** Whether the editor takes changes now. */
  editable: () => boolean;
  onConnection: (connection: Connection) => void;
  onFound: (found: T) => void;
  /** The connection stays closed. */
  onOver: (why: "gone" | "signedOut" | "someoneElse") => void;
}

/** Follows the connection of a document as described above. Returns what stops it. */
function followConnection<T>(provider: HocuspocusProvider, { ask, editable, onConnection, onFound, onOver }: Followed<T>) {
  const socket = provider.configuration.websocketProvider;
  let stopped = false;
  let asking = false;
  let goOn = false;
  /** Endings in a row, without the document having been opened in between. */
  let endings = 0;
  let endedAt = -Infinity;
  let timer: number | undefined;

  const connect = () => {
    // One that is still closing can't be opened again: this is called once more when it has.
    if (!goOn || socket.status === WebSocketStatus.Connected) return;
    goOn = asking = false;
    void provider.connect();
  };
  const findOut = async () => {
    const standing = await ask();
    if (stopped) return;
    if (standing.is === "in") onFound(standing.found);
    else if (standing.is !== "unknown") return onOver(standing.is);
    goOn = true;
    connect();
  };
  const ended = () => {
    if (asking) return;
    asking = true;
    // Kept from opening the document although the person may: that is no better than no connection.
    onConnection(endings ? "down" : "asking");
    // Nor does it connect again by itself.
    provider.disconnect();
    // It asks at once, but a second later when it was ended a moment ago: every page that goes to the trash ends the
    // connections of all, and many may go one after another. Kept from opening it, it asks less and less often, as
    // after a lost network.
    const pause = endings ? Math.min(1000 * 2 ** (endings - 1), 30_000) : Date.now() - endedAt < 2000 ? 1000 : 0;
    endings++;
    endedAt = Date.now();
    if (pause) timer = window.setTimeout(() => void findOut(), pause);
    else void findOut();
  };

  const onStatus = ({ status }: { status: WebSocketStatus }) => {
    if (asking) return;
    if (status === WebSocketStatus.Connected) onConnection("open");
    else if (status === WebSocketStatus.Disconnected) onConnection("down");
  };
  const onClose = ({ event }: { event: { code: number } }) => {
    if (asking) connect();
    // With the socket still open, it is the document alone that was closed: it would not be opened again for half a minute.
    else if (ENDED_BY_SERVER.includes(event.code) || socket.status === WebSocketStatus.Connected) ended();
  };
  const onSynced = () => (endings = 0);
  const onAuthenticated = async ({ scope }: { scope: AuthorizedScope }) => {
    // The role was lowered, or the page locked, while there was no connection to be ended.
    if (scope !== "readonly" || !editable()) return;
    const standing = await ask();
    if (!stopped && standing.is === "in") onFound(standing.found);
  };
  provider.on("status", onStatus);
  provider.on("close", onClose);
  provider.on("authenticationFailed", ended);
  provider.on("authenticated", onAuthenticated);
  provider.on("synced", onSynced);
  return () => {
    stopped = true;
    window.clearTimeout(timer);
    provider.off("status", onStatus);
    provider.off("close", onClose);
    provider.off("authenticationFailed", ended);
    provider.off("authenticated", onAuthenticated);
    provider.off("synced", onSynced);
  };
}

/**
 * Tells whether changes are really written to this device's copy of a document. They are not while the browser gives no
 * storage, after another tab has deleted the copies (signing out does) and once the disk is full. A copy that is lost is
 * let go: its next write would fail, and keep the change from the connection too.
 */
function followCopy(local: IndexeddbPersistence, onKept: (kept: boolean) => void) {
  void local.whenSynced.then(() => {
    onKept(true);
    const lost = () => {
      onKept(false);
      void local.destroy();
    };
    for (const event of ["versionchange", "close", "abort"]) local.db?.addEventListener(event, lost, { once: true });
  });
}

/** Kept beside this device's copy of a document while the copy holds changes of the person that the server may lack. */
const NOT_TAKEN = "notTaken";

/**
 * Tells whether the server has refused changes that the person made on this device, now or before the page was loaded
 * anew: they still stand in the page. Only what they changed while the editor took it counts. The document also changes
 * when this device's copy is read, and that copy may hold an empty last line which an editor put there by itself.
 */
function followChanges(provider: HocuspocusProvider, local: IndexeddbPersistence, takesInput: () => boolean, onNotTaken: (notTaken: boolean) => void) {
  let stopped = false;
  /** The person changed something that the server hasn't confirmed yet. */
  let theirs = false;
  /** The server lacks something of the document, and doesn't take it. */
  let refused = false;
  let marked = false;
  // Read-only, the server refuses each change it is sent, also one it has already. It is therefore asked to compare all of
  // the document: `compared` once it has, and its next word is the answer.
  let asking = false;
  let compared = false;

  const tell = () => onNotTaken(theirs && refused);
  const mark = (needed: boolean) => {
    if (marked === needed) return;
    marked = needed;
    // Without a copy there is no mark either.
    void (needed ? local.set(NOT_TAKEN, 1) : local.del(NOT_TAKEN)).catch(() => {});
  };
  void local.whenSynced
    .then(() => local.get(NOT_TAKEN))
    .then((found) => {
      if (stopped || marked || !found) return;
      marked = true;
      theirs ||= provider.hasUnsyncedChanges;
      mark(theirs);
      tell();
    })
    .catch(() => {});

  const onUpdate = (_: Uint8Array, origin: unknown) => {
    if (origin === provider || origin === local || !takesInput()) return;
    theirs = true;
    // The page may be left before the connection is back.
    if (!provider.isSynced) mark(true);
    tell();
  };
  const onUnsynced = ({ number }: { number: number }) => {
    if (number) return;
    theirs = refused = false;
    mark(false);
    tell();
  };
  const onMessage = ({ message }: onMessageParameters) => {
    message.readVarString();
    const type = message.readVarUint();
    // The server asks for what it lacks: the client answers with all it has.
    if (type === MessageType.Sync && (message.readVarUint() as number) === 0) compared = asking;
    if (type !== MessageType.SyncStatus) return;
    const taken = (message.readVarUint() as number) === 1;
    if (compared) {
      asking = compared = false;
      refused = !taken;
      tell();
    } else if (!taken && !asking && !refused) {
      asking = true;
      provider.forceSync();
    }
  };
  const onClose = () => {
    asking = compared = false;
    if (theirs) mark(true);
  };
  provider.document.on("update", onUpdate);
  provider.on("unsyncedChanges", onUnsynced);
  provider.on("message", onMessage);
  provider.on("close", onClose);
  return () => {
    stopped = true;
    provider.document.off("update", onUpdate);
    provider.off("unsyncedChanges", onUnsynced);
    provider.off("message", onMessage);
    provider.off("close", onClose);
  };
}

function collabUrl(): string {
  return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/collab`;
}

export interface LiveDocument {
  doc: Y.Doc;
  provider: HocuspocusProvider;
  /** This device's copy: the document opens and can be edited offline. */
  local: IndexeddbPersistence;
  connection: Connection;
  /** Whether changes are written to this device's copy. */
  kept: boolean;
  /** Whether the server refused changes of the person that still stand in the document. */
  notTaken: boolean;
}

/**
 * One Yjs document with its connection and this device's copy, for as long as the component shows it. `read` asks for
 * what the app holds of it under `queryKey` (its role and lock among it), which is brought up to date when the server ended
 * the connection. Null before it is made, and once the editor has to go.
 */
export function useLiveDocument<T>(id: string, about: { queryKey: QueryKey; read: (ask: Ask) => Promise<T>; canEdit: boolean }): LiveDocument | null {
  const { user, refresh } = useSession();
  const userId = user?.id;
  const qc = useQueryClient();
  const [made, setMade] = useState<Pick<LiveDocument, "doc" | "provider" | "local"> | null>(null);
  const [connection, setConnection] = useState<Connection>("open");
  const [kept, setKept] = useState(false);
  const [notTaken, setNotTaken] = useState(false);
  const now = useRef({ ...about, refresh });
  now.current = { ...about, refresh };
  useEffect(() => {
    const doc = new Y.Doc();
    const local = new IndexeddbPersistence(PAGE_DB_PREFIX + id, doc);
    // The token says whom the editor was opened for: the server opens nothing on it for anyone else who signs in here.
    const provider = new HocuspocusProvider({ url: collabUrl(), name: id, document: doc, token: userId ?? "session" });
    setConnection("open");
    setKept(false);
    setNotTaken(false);
    followCopy(local, setKept);
    const unfollowChanges = followChanges(provider, local, () => now.current.canEdit, setNotTaken);
    const unfollow = followConnection<T>(provider, {
      ask: () => askStanding(userId, now.current.read),
      editable: () => now.current.canEdit,
      onConnection: setConnection,
      onFound: (found) => qc.setQueryData(now.current.queryKey, found),
      onOver: (why) => {
        setMade(null);
        // Forgotten and asked for again, there is nothing to show.
        if (why === "gone") void qc.resetQueries({ queryKey: now.current.queryKey, exact: true });
        else if (why === "signedOut") void now.current.refresh();
        // Everything the tab holds is another person's.
        else window.location.reload();
      },
    });
    setMade({ doc, provider, local });
    return () => {
      unfollow();
      unfollowChanges();
      provider.destroy();
      void local.destroy();
      doc.destroy();
    };
  }, [id, userId, qc]);
  return made && { ...made, connection, kept, notTaken };
}

/** What the line above a page says about its connection; null when there is nothing to say. */
export function connectionText(state: {
  connection: Connection;
  /** Whether the server's copy has come in. */
  synced: boolean;
  /** Whether this device had the page already; null while that is being looked up. */
  hasLocal: boolean | null;
  kept: boolean;
  canEdit: boolean;
  /** Changes have been waiting for the server for a while. */
  slowSave: boolean;
  /** The server refused changes of the person that are on the screen. */
  notTaken: boolean;
}): { text: string; help?: string; warning?: boolean } | null {
  if (state.connection === "asking") return { text: t("editor.reconnecting") };
  if (state.connection === "down") {
    if (!state.hasLocal && !state.synced) return { text: t("editor.offlineNotSaved"), warning: true };
    if (!state.kept) return { text: t("editor.offlineNotKept"), warning: true };
    return { text: t("editor.offline"), help: t("editor.offlineHelp"), warning: true };
  }
  if (!state.synced) return { text: t("common.loading") };
  // Read-only, nothing is being saved: what the server lacks stays so.
  if (!state.canEdit) return state.notTaken ? { text: t("editor.notTaken"), warning: true } : null;
  return state.slowSave ? { text: t("editor.saving") } : null;
}
