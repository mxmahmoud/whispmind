import { useEffect, useRef, useState } from "react";
import { HocuspocusProvider, MessageType, WebSocketStatus, type AuthorizedScope, type onMessageParameters } from "@hocuspocus/provider";
import { hashKey, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { IndexeddbPersistence } from "y-indexeddb";
import * as Y from "yjs";
import { APP_OUTDATED, atLeast, CONTENT_VERSION, t, type PageRole } from "@whispmind/shared";
import { ApiError, onBack } from "./api";
import { askAgainIn, askServer, askSession, leaveSession, together, type Ask } from "./askServer";
import { olderPageCopies, pageCopy } from "./offline";
import { useSession } from "./session";

/*
 * The live connection of a document open in an editor: a page, or the hidden page of a synced block. The server ends it
 * when access, the sign-in or the lock may have changed (collab.ts), without saying which. The app then asks where the
 * person stands before anything more is sent, and goes on, becomes read-only, or takes the editor away.
 */

/**
 * The same as askServer for places that ask at the same moment, such as the synced blocks of a page: one request to an
 * address serves all of them. Not for the connection of an open document: an answer from before the server ended it doesn't
 * count there.
 */
const askTogether: Ask = (path) => together(path, () => askServer(path));

const refused = (reason: unknown, ...statuses: number[]) => reason instanceof ApiError && statuses.includes(reason.status);
/** The server says that there is no such document, or none for this person. No other failure says anything about it. */
export const saysGone = (reason: unknown) => refused(reason, 403, 404);
/**
 * What a failed read has to tell a person: what the server said, or what the app says when there is no server. Null for
 * every other error, such as that of an answer from something else: its message is one for programmers, in English.
 */
export const failureText = (reason: unknown): string | null => (reason instanceof ApiError ? reason.message : null);

/** Where the person stands with a document: "gone" when they may no longer open it, "unknown" when the server can't be asked. */
type Standing<T> = { is: "in"; found: T } | { is: "gone" | "signedOut" | "someoneElse" | "unknown" };

async function askStanding<T>(userId: string | undefined, read: (ask: Ask) => Promise<T>, ask: Ask = askServer): Promise<Standing<T>> {
  const [person, [document]] = await Promise.all([askSession(userId, ask), Promise.allSettled([read(ask)])]);
  if (person !== "in") return { is: person };
  if (document.status === "fulfilled") return { is: "in", found: document.value };
  return { is: saysGone(document.reason) ? "gone" : "unknown" };
}

/** Why there is nothing more to ask about a document in this tab. */
type Over = "gone" | "signedOut" | "someoneElse";

/** What the app does then with what it holds. */
function letGo(why: Over, { qc, queryKey, refresh }: { qc: QueryClient; queryKey: QueryKey; refresh: () => Promise<void> }) {
  // Forgotten and asked for again, there is nothing to show.
  if (why === "gone") void qc.resetQueries({ queryKey, exact: true });
  else leaveSession(why, refresh);
}

/** What the app holds of a document says, beside other things, whether the person may edit it. */
interface Rights {
  role: PageRole;
  locked: boolean;
}
const mayEdit = ({ role, locked }: Rights) => atLeast(role, "editor") && !locked;

/**
 * "asking" from the moment the server ended the connection until it is open again, and while it is open for reading only
 * although the editor still takes input; "down" when it is the network's doing.
 */
export type Connection = "open" | "asking" | "down";

/** The codes the server closes a connection with by itself: to have it checked again, or for want of a sign-in. */
const ENDED_BY_SERVER = [4000, 4401];

/** How long, in milliseconds, before a sign that the server may be back leads to another early try. */
const EARLY_TRIES = 10_000;

interface Followed<T> {
  ask: () => Promise<Standing<T>>;
  /** Whether the app shows the document as the server has opened it. */
  fits: (scope: AuthorizedScope) => boolean;
  /** "readOnly": open, but the server takes no changes. */
  onConnection: (connection: Connection | "readOnly") => void;
  onFound: (found: T) => void;
  /** The connection stays closed. */
  onOver: (why: Over) => void;
  /** It does as well: the document holds a kind of block that this app is too old for. Only loading the app anew helps. */
  onOutdated: () => void;
}

/** Follows the connection of a document as described above. */
function followConnection<T extends Rights>(provider: HocuspocusProvider, { ask, fits, onConnection, onFound, onOver, onOutdated }: Followed<T>) {
  const socket = provider.configuration.websocketProvider;
  let stopped = false;
  let asking = false;
  let goOn = false;
  /** Endings in a row, without the document having been opened in between. */
  let endings = 0;
  let endedAt = -Infinity;
  /** The next asking. */
  let timer: number | undefined;
  /** Askings are counted, as only the answer to the latest one says how things stand now. */
  let latest = 0;
  let unanswered = false;
  /** How often it has asked since the connection was last ended, lost, or opened as the app shows the document. */
  let asked = 0;
  let triedEarly = -Infinity;

  /** Closes the connection, and keeps it from being opened again by itself. */
  const hold = () => {
    asking = true;
    provider.disconnect();
  };
  const connect = () => {
    // One that is still closing can't be opened again: this is called once more when it has.
    if (!goOn || socket.status === WebSocketStatus.Connected) return;
    goOn = asking = false;
    void provider.connect();
  };
  const findOut = async () => {
    const mine = ++latest;
    asked++;
    unanswered = true;
    const standing = await ask();
    if (stopped || mine !== latest) return;
    if (standing.is !== "in" && standing.is !== "unknown") {
      hold();
      return onOver(standing.is);
    }
    const found = standing.is === "in" ? standing.found : null;
    unanswered = !found;
    if (found) onFound(found);
    if (asking) {
      if (found) asked = 0;
    } else {
      // The connection was lost meanwhile. It comes back by itself, and it asks then if it still has to.
      if (!provider.isAuthenticated) return;
      if (!found) return askSoon();
      // The person may edit by now, but the server takes nothing on a connection it opened for reading only.
      if (provider.authorizedScope !== "readonly" || !mayEdit(found)) return;
      hold();
    }
    goOn = true;
    connect();
  };
  /** Asks at once the first time, then less and less often. */
  const askSoon = () => {
    if (!asked) return void findOut();
    timer = window.setTimeout(() => void findOut(), askAgainIn(asked));
  };
  /** The connection is gone: the next asking is a first one again. */
  const reset = () => {
    window.clearTimeout(timer);
    asked = 0;
  };
  const ended = () => {
    if (asking) return;
    reset();
    // An answer still on its way may be from before the ending.
    latest++;
    // Kept from opening the document although the person may: that is no better than no connection.
    onConnection(endings ? "down" : "asking");
    hold();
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
    // Whether it takes changes, and so whether anything is being saved, is known once the document is open on it.
    if (!asking && status === WebSocketStatus.Disconnected) onConnection("down");
  };
  const onClose = ({ event }: { event: { code: number } }) => {
    if (asking) connect();
    // With the socket still open, it is the document alone that was closed: it would not be opened again for half a minute.
    else if (ENDED_BY_SERVER.includes(event.code) || socket.status === WebSocketStatus.Connected) ended();
    else reset();
  };
  const onRefused = ({ reason }: { reason: string }) => {
    if (reason !== APP_OUTDATED) return ended();
    // An answer still on its way would open it again.
    latest++;
    reset();
    hold();
    onOutdated();
  };
  const onSynced = () => (endings = 0);
  const onAuthenticated = ({ scope }: { scope: AuthorizedScope }) => {
    onConnection(scope === "readonly" ? "readOnly" : "open");
    // The role or the lock may have changed while there was no connection to be ended.
    if (unanswered || !fits(scope)) askSoon();
    else asked = 0;
  };
  provider.on("status", onStatus);
  provider.on("close", onClose);
  provider.on("authenticationFailed", onRefused);
  provider.on("authenticated", onAuthenticated);
  provider.on("synced", onSynced);
  return {
    /** The app has read the document again by itself, and got no answer: what it asks here serves for that too. */
    readFailed: () => {
      const waits = unanswered || asking || !provider.isAuthenticated;
      unanswered = true;
      // It is being asked already, or will be once the connection is back.
      if (waits) return;
      reset();
      askSoon();
    },
    /**
     * The server may be back: a lost connection is tried at once, and not only when its turn comes, up to half a minute
     * later. A try under way goes on, and while it asks where the person stands nothing is connected.
     */
    tryNow: () => {
      if (asking || socket.status !== WebSocketStatus.Disconnected || Date.now() - triedEarly < EARLY_TRIES) return;
      triedEarly = Date.now();
      void provider.connect();
    },
    stop: () => {
      stopped = true;
      window.clearTimeout(timer);
      provider.off("status", onStatus);
      provider.off("close", onClose);
      provider.off("authenticationFailed", onRefused);
      provider.off("authenticated", onAuthenticated);
      provider.off("synced", onSynced);
    },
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
export const NOT_TAKEN = "notTaken";

/** How long, in milliseconds, the server may take to confirm a change before the copy is marked, though the connection seems open. */
const CONFIRMED_BY = 1000;

/** The documents open in this tab's editors, and whether the person changed something in them that the server hasn't confirmed. */
export const openTexts = new Set<{ id: string; doc: Y.Doc; unsent: () => boolean }>();

/** Kept beside a copy from before an update: when something new was last found in it. */
const LAST_NEW = "lastNew";
/** After so long without anything new, no tab from before the update is taken to write into its copy any more. */
const OLDER_KEPT = 30 * 24 * 60 * 60_000;

/**
 * Takes over what this device's copies from before an update hold: a page that was typed in without a connection is in there. A tab from
 * that time that has the page open goes on writing into its copy, and may have no other place for the words. Deleting the copy would end
 * that, and nobody can tell from here whether there is such a tab. So the copy stays, and is looked through each time the page is opened,
 * until nothing new has come into it for a month.
 */
export async function takeOlderCopies(id: string, doc: Y.Doc, local: IndexeddbPersistence): Promise<void> {
  // An older browser can't say which there are: looking for one makes it, and with nothing in it, it is deleted again.
  const there = await indexedDB.databases?.();
  for (const name of olderPageCopies(id)) {
    if (there && !there.some((db) => db.name === name)) continue;
    const held = new Y.Doc();
    const copy = new IndexeddbPersistence(name, held);
    try {
      await copy.whenSynced;
      const update = Y.encodeStateAsUpdate(held);
      const isNew = !Y.snapshotContainsUpdate(Y.snapshot(doc), update);
      if (isNew) {
        // Said of what was taken over before, it would be out of date.
        if (await copy.get(NOT_TAKEN)) await local.set(NOT_TAKEN, 1);
        Y.applyUpdate(doc, update, copy);
      }
      const lastNew = isNew ? undefined : ((await copy.get(LAST_NEW)) as number | undefined);
      const isMade = !there && !held.store.clients.size;
      if (isMade || (lastNew && Date.now() - lastNew > OLDER_KEPT)) await copy.clearData();
      else if (!lastNew) await copy.set(LAST_NEW, Date.now());
    } finally {
      await copy.destroy();
      held.destroy();
    }
  }
}

/** Whether a change of a document is only what this device had kept of it. */
const isFromCopy = (origin: unknown) => origin instanceof IndexeddbPersistence;

/**
 * Tells whether the server has refused changes that the person made on this device, now or before the page was loaded
 * anew: they still stand in the page. Only what they changed while the editor took it counts. The document also changes
 * when this device's copy is read, and that copy may hold an empty last line which an editor put there by itself.
 */
function followChanges(provider: HocuspocusProvider, local: IndexeddbPersistence, ready: Promise<unknown>, takesInput: () => boolean, onNotTaken: (notTaken: boolean) => void) {
  let stopped = false;
  let waiting: number | undefined;
  /** The person changed something that the server hasn't confirmed yet. */
  let theirs = false;
  /** The server lacks something of the document, and doesn't take it. */
  let refused = false;
  let marked = false;
  // Read-only, the server refuses each change it is sent, also one it has already. It is therefore asked to compare all of
  // the document: `compared` once it has, and its next word is the answer.
  let asking = false;
  let compared = false;

  const mark = (needed: boolean) => {
    if (marked === needed) return;
    marked = needed;
    // Without a copy there is no mark either.
    void (needed ? local.set(NOT_TAKEN, 1) : local.del(NOT_TAKEN)).catch(() => {});
  };
  const tell = () => {
    // The page may be left before it hears that it is read-only.
    if (theirs && refused) mark(true);
    onNotTaken(theirs && refused);
  };
  void ready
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
    if (origin === provider || isFromCopy(origin) || !takesInput()) return;
    theirs = true;
    // The page may be left before the connection is back. One that is dead looks open for up to half a minute more.
    if (!provider.isSynced) mark(true);
    else waiting ??= window.setTimeout(() => mark(theirs), CONFIRMED_BY);
    tell();
  };
  const onUnsynced = ({ number }: { number: number }) => {
    if (number) return;
    theirs = refused = false;
    window.clearTimeout(waiting);
    waiting = undefined;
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
  return {
    /** Whether the person changed something that the server hasn't confirmed yet. */
    unsent: () => theirs,
    stop: () => {
      stopped = true;
      window.clearTimeout(waiting);
      // Nobody hears any more whether the server has it. Another tab that has the page open may have taken the mark away.
      marked = false;
      if (theirs) mark(true);
      provider.document.off("update", onUpdate);
      provider.off("unsyncedChanges", onUnsynced);
      provider.off("message", onMessage);
      provider.off("close", onClose);
    },
  };
}

/** With the kinds of block that this app knows: a server that was updated since it was loaded doesn't open a page with others for it. */
export function collabUrl(): string {
  return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/collab?contentVersion=${CONTENT_VERSION}`;
}

export interface LiveDocument {
  doc: Y.Doc;
  provider: HocuspocusProvider;
  /** Resolves once what this device has kept of the document is in it: it opens and can be edited offline. */
  local: Promise<unknown>;
  connection: Connection;
  /** Whether changes are written to this device's copy. */
  kept: boolean;
  /** Whether the server refused changes of the person that still stand in the document. */
  notTaken: boolean;
  /** Whether the server doesn't open the document for this app any more, as it is too old for a kind of block in it. */
  outdated: boolean;
}

/**
 * One Yjs document with its connection and this device's copy, for as long as the component shows it. `read` asks for
 * what the app holds of it under `queryKey` (its role and lock among it), which is brought up to date when the server ended
 * the connection, and when the app could not read it again by itself. Null before it is made, and once the editor has to go.
 */
export function useLiveDocument<T extends Rights>(id: string, about: { queryKey: QueryKey; read: (ask: Ask) => Promise<T>; canEdit: boolean }): LiveDocument | null {
  const { user, refresh } = useSession();
  const userId = user?.id;
  const qc = useQueryClient();
  const [made, setMade] = useState<Pick<LiveDocument, "doc" | "provider" | "local"> | null>(null);
  const [connection, setConnection] = useState<Connection | "readOnly">("open");
  const [kept, setKept] = useState(false);
  const [notTaken, setNotTaken] = useState(false);
  const [outdated, setOutdated] = useState(false);
  const now = useRef({ ...about, refresh });
  now.current = { ...about, refresh };
  useEffect(() => {
    const doc = new Y.Doc();
    const local = new IndexeddbPersistence(pageCopy(id), doc);
    // An older copy that can't be read is tried again the next time.
    const ready = local.whenSynced.then(() => takeOlderCopies(id, doc, local)).catch(() => {});
    // The token says whom the editor was opened for: the server opens nothing on it for anyone else who signs in here.
    const provider = new HocuspocusProvider({ url: collabUrl(), name: id, document: doc, token: userId ?? "session" });
    setConnection("open");
    setKept(false);
    setNotTaken(false);
    setOutdated(false);
    followCopy(local, setKept);
    const changes = followChanges(provider, local, ready, () => now.current.canEdit, setNotTaken);
    const text = { id, doc, unsent: changes.unsent };
    openTexts.add(text);
    const connected = followConnection<T>(provider, {
      ask: () => askStanding(userId, now.current.read),
      fits: (scope) => {
        if (scope === "readonly") return !now.current.canEdit;
        if (now.current.canEdit) return true;
        // Read-only although the person may edit it, it is so for a reason of its own: a synced block in a version being
        // shown, or in a page that is only read. The server has nothing to say about that.
        const held = qc.getQueryData<T>(now.current.queryKey);
        return !held || mayEdit(held);
      },
      onConnection: setConnection,
      onFound: (found) => qc.setQueryData(now.current.queryKey, found),
      onOver: (why) => {
        setMade(null);
        letGo(why, { qc, queryKey: now.current.queryKey, refresh: now.current.refresh });
      },
      onOutdated: () => setOutdated(true),
    });
    const held = hashKey(now.current.queryKey);
    const checkRead = (state: { status: string; error: unknown } | undefined) => {
      if (state?.status === "error" && !saysGone(state.error)) connected.readFailed();
    };
    checkRead(qc.getQueryState(now.current.queryKey));
    const unfollowReads = qc.getQueryCache().subscribe((event) => {
      if (event.type === "updated" && event.action.type === "error" && event.query.queryHash === held) checkRead(event.query.state);
    });
    const unfollowServer = onBack(connected.tryNow);
    setMade({ doc, provider, local: ready });
    return () => {
      unfollowServer();
      connected.stop();
      unfollowReads();
      openTexts.delete(text);
      changes.stop();
      provider.destroy();
      void local.destroy();
      doc.destroy();
    };
  }, [id, userId, qc]);
  // Until the app hears why the server takes nothing, what is typed doesn't look as if it were being saved.
  const shown = connection === "readOnly" ? (about.canEdit ? "asking" : "open") : connection;
  return made && { ...made, connection: shown, kept, notTaken, outdated };
}

/**
 * For a document that could not be read while no editor has it open, so that no connection of it is followed: asks for it
 * again, with the same waits, until the server says how things stand. An editor does this itself (useLiveDocument). There
 * may be many of these at a time: what they ask at the same moment is asked once.
 */
export function useAskAgain<T>(failed: boolean, about: { queryKey: QueryKey; read: (ask: Ask) => Promise<T> }): void {
  const { user, refresh } = useSession();
  const userId = user?.id;
  const qc = useQueryClient();
  const now = useRef({ ...about, refresh });
  now.current = { ...about, refresh };
  const held = hashKey(about.queryKey);
  useEffect(() => {
    if (!failed) return;
    let stopped = false;
    let asked = 0;
    let timer: number | undefined;
    const askSoon = () => {
      timer = window.setTimeout(() => void findOut(), askAgainIn(++asked));
    };
    const findOut = async () => {
      const standing = await askStanding(userId, now.current.read, askTogether);
      if (stopped) return;
      if (standing.is === "unknown") askSoon();
      else if (standing.is === "in") qc.setQueryData(now.current.queryKey, standing.found);
      else letGo(standing.is, { qc, queryKey: now.current.queryKey, refresh: now.current.refresh });
    };
    askSoon();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [failed, held, userId, qc]);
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
  /** The app is too old for the page, or can't show all of it (editor/contentGuard.ts): it isn't edited here. */
  outdated?: boolean;
  unreadable?: boolean;
}): { text: string; help?: string; warning?: boolean; reload?: boolean } | null {
  if (state.outdated) return { text: t("editor.appOutdated"), warning: true, reload: true };
  if (state.unreadable) return { text: t("editor.notAllShown"), warning: true, reload: true };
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
