import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient, type Query, type QueryClient } from "@tanstack/react-query";
import { APP_OPENED_HEADER, currentLocale, t, type PublicUser } from "@whispmind/shared";
import { api, ApiError, isOfflineError, isOnline } from "./api";
import { askServer, askSession, together } from "./askServer";
import { setHotkeys } from "./hotkeys";
import { setLocale } from "./i18n";
import { appNoticesOff, hasAppNotices } from "./appNotices";
import { askConfirm, showAlert } from "./confirm";
import { claimOfflineData, clearOfflineData, flush, offlineQueue, personLeft, setFlushedHandler, startOfflineSync } from "./offline";
import { keepPush } from "./pushHere";
import { pageNames } from "./queries";
import { endVoice } from "../ai/voice/leaving";
import { forgetPlaces } from "./scrollMemory";
import { sendTexts } from "./unsentText";

let syncStarted = false;

/** Coming back to a window counts as opening the app when the last opening is longer ago than this (ms). */
const OPENING_COUNTS_AFTER = 24 * 60 * 60 * 1000;

interface SessionState {
  user: PublicUser | null;
  /** Whether somebody has been signed in since the app was loaded. */
  wasSignedIn: boolean;
  /** Whether the person signed out by their own click, and nobody has signed in since. */
  signedOut: boolean;
  needsSetup: boolean;
  /** Nothing can be shown yet: also while the server is `away`. */
  loading: boolean;
  /** The server can't say who is signed in, or whether it has any account. It is asked again by itself. */
  away: boolean;
  refresh: () => Promise<void>;
  /** The person looks at the app again (useComingBack). */
  cameBack: () => Promise<void>;
  /**
   * Signs out by the person's own click: `end` has the server end the sign-in, and when it fails nothing has happened,
   * unless its answer alone was lost. Then nothing of the account stays on the device or in the app, and App.tsx goes to
   * the sign-in page by itself. Changes being saved are waited for before, and those that wait for the server are sent, also
   * the text of pages. False when the person would rather stay, as some of these can't be sent now: `end` isn't called then.
   */
  signOut: (end: () => Promise<unknown>) => Promise<boolean>;
}

/**
 * How soon a question that got no answer is asked again: after 2, 4, 6, 8, then every 10 seconds. Public pages ask it too,
 * and strangers may have them open for long.
 */
const untilAnswered = ({ state }: Query<any, any, any, any>) => state.data === undefined && state.status === "error" && Math.min(2000 * state.errorUpdateCount, 10_000);

/** Resolves once no change is on its way to the server any more, or after three seconds: some answers never come. */
function changesSaved(qc: QueryClient): Promise<void> {
  return new Promise((resolve) => {
    const over = () => {
      stop();
      window.clearTimeout(timer);
      resolve();
    };
    const stop = qc.getMutationCache().subscribe(() => void (qc.isMutating() || over()));
    const timer = window.setTimeout(over, 3000);
  });
}

/** So many of the pages whose text would be lost are named in the question; more are only counted. */
const PAGES_NAMED = 10;

/**
 * Has all that was changed here reach the server before a sign-out: it would refuse what comes later, and what still waits
 * goes from the device with the sign-in. That is the queue of cells and page settings, and the text of pages, which waits in
 * their copies on this device. When some of it can't be sent the person decides, and it returns whether to go on.
 */
async function readyToLeave(qc: QueryClient, userId: string | undefined): Promise<boolean> {
  if (qc.isMutating()) await changesSaved(qc);
  const { pending, failures } = offlineQueue();
  const [texts] = await Promise.all([sendTexts(userId), pending && Promise.race([flush(), new Promise((resolve) => window.setTimeout(resolve, 3000))])]);
  if (!pending && !texts.length) return true;
  // What was changed meanwhile.
  if (qc.isMutating()) await changesSaved(qc);
  // The page that says so otherwise is about to go.
  const refused = offlineQueue().failures.slice(failures.length);
  if (refused.length) await showAlert([t("offline.failed", { count: refused.length }), ...refused].join("\n"));
  const count = offlineQueue().pending;
  if (!count && !texts.length) return true;
  // The sign-out wouldn't get through either. Not tried, it can't do so after all and take with it what goes on waiting.
  if (!isOnline()) throw new ApiError(0, "offline", t("offline.unavailable"));
  const lost = count ? [t("offline.unsent", { count })] : [];
  if (texts.length) {
    const names = await pageNames(qc, texts.slice(0, PAGES_NAMED));
    lost.push([t("offline.unsentText", { count: texts.length }), ...names, ...(names.length && texts.length > PAGES_NAMED ? ["…"] : [])].join("\n"));
  }
  return askConfirm(lost.join("\n\n"), { danger: true });
}

const SessionContext = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const setup = useQuery({
    queryKey: ["setup"],
    queryFn: async () => {
      try {
        return await api<{ needsSetup: boolean }>("/setup");
      } catch (e) {
        // Refused, by a proxy that closes this address once the first setup is done: nothing else depends on it.
        if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) return { needsSetup: false };
        throw e;
      }
    },
    // There is an account when somebody is signed in.
    refetchInterval: (query) => !qc.getQueryData(["me"]) && untilAnswered(query),
  });
  const answered = useRef(false);
  /** When the server last heard that the person opened the app (ms); 0 for a page that was loaded out of sight. */
  const openedAt = useRef(0);
  const heard = (opened: boolean) => {
    answered.current = true;
    if (opened) openedAt.current = Date.now();
  };
  const me = useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      // Until the server has answered once, this is the page being loaded. Later the app asks by itself, also in a tab nobody
      // looks at, which must not make the sign-in last longer; nor does a page that is loaded out of sight. This device's
      // copy is no answer: the server, away as the app was opened, hasn't heard of it yet.
      const opened = !answered.current && document.visibilityState !== "hidden";
      let copy = false;
      try {
        const { user } = await api<{ user: PublicUser }>("/auth/me", { onCopy: () => (copy = true), ...(opened && { headers: { [APP_OPENED_HEADER]: "1" } }) });
        if (!copy) heard(opened);
        return user;
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 401)) throw e;
        heard(opened);
        return null;
      }
    },
    refetchInterval: untilAnswered,
  });
  // An app or a tab can stay in memory for weeks, used every day and never loaded anew. Without an answer it isn't counted,
  // and said again the next time. What the answer says is for those who ask who is signed in.
  const cameBack = useCallback(async () => {
    if (Date.now() - openedAt.current <= OPENING_COUNTS_AFTER) return;
    await together("opened", () => askServer("/auth/me", { [APP_OPENED_HEADER]: "1" })).then(
      () => heard(true),
      () => {},
    );
  }, []);
  // By the failures so far, and not by the last one: each new try would look like a first one.
  const away = me.data === undefined ? me.errorUpdateCount > 0 : !me.data && setup.data === undefined && setup.errorUpdateCount > 0;
  // The offline copy belongs to one account: another one's is cleared before anything uses it.
  const [claimed, setClaimed] = useState<string | null>(null);
  const userId = me.data?.id ?? null;
  const wasSignedIn = useRef(false);
  if (userId) wasSignedIn.current = true;
  const signedOut = useRef(false);
  const signingOut = useRef<Promise<boolean> | null>(null);
  const lastPerson = useRef<string | null>(null);
  // Where the pages were left is one person's, and ends with their sign-in. Nothing is drawn yet for another person, and
  // nothing any more after a sign-out. Who signs in again after a sign-in that ended by itself finds the pages as they were.
  useEffect(() => {
    if (userId ? userId !== lastPerson.current : signedOut.current) forgetPlaces();
    if (!userId) return;
    lastPerson.current = userId;
    signedOut.current = false;
  }, [userId]);
  useEffect(() => {
    if (!userId) return;
    void claimOfflineData(userId).then(() => {
      setClaimed(userId);
      // What waited while this person was not signed in goes out now.
      if (syncStarted) return void flush();
      syncStarted = true;
      setFlushedHandler(() => void qc.invalidateQueries());
      startOfflineSync();
    });
  }, [userId, qc]);
  // This device's notifications belong to the sign-in it has now.
  useEffect(() => {
    if (userId) void keepPush();
  }, [userId]);
  // Only when the server says so: nothing is known while everything is read anew, as after a saved setting.
  const nobody = me.data === null;
  useEffect(() => {
    if (!nobody) return;
    personLeft();
    // Nothing is drawn for whoever signs in next, also the same person, until the device is claimed for them again: what
    // they typed before that would belong to nobody, and never be sent.
    setClaimed(null);
  }, [nobody]);
  // The signed-in user's language wins over the browser's; set before the app below renders.
  if (me.data && me.data.locale !== currentLocale()) setLocale(me.data.locale);
  setHotkeys(me.data?.shortcuts);
  // Reset every cached query so nothing from a previous account leaks into the next one.
  const refresh = () => qc.resetQueries();
  const value: SessionState = {
    user: me.data ?? null,
    wasSignedIn: wasSignedIn.current,
    signedOut: signedOut.current,
    needsSetup: setup.data?.needsSetup ?? false,
    loading: away || (setup.isLoading && !setup.errorUpdateCount) || me.isLoading || (!!userId && claimed !== userId),
    away,
    refresh,
    cameBack,
    signOut: (end) => {
      endVoice();
      const signOut = async () => {
        if (!(await readyToLeave(qc, userId ?? undefined))) return false;
        // Before the server is asked: it ends the live connections at once, and the app may hear of that first.
        signedOut.current = true;
        try {
          await end();
        } catch (e) {
          // Without an answer the sign-in may be over all the same, and only the server can say so.
          if (!isOfflineError(e) || (await askSession(userId ?? undefined)) !== "signedOut") {
            signedOut.current = false;
            throw e;
          }
        }
        // The Android app, too, keeps the reminders to come; a sign-out has turned that off before, a deleted account hasn't.
        if (hasAppNotices()) await appNoticesOff();
        await clearOfflineData();
        return true;
      };
      // Pressed again meanwhile, it is still the same one.
      signingOut.current ??= signOut().finally(() => (signingOut.current = null));
      return signingOut.current.then(async (over) => {
        if (over) await refresh();
        return over;
      });
    },
  };
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession outside SessionProvider");
  return ctx;
}

/** Tells the server that the person has opened the app when they come back to its window: for the pages of who is signed in. */
export function useComingBack() {
  const { user, cameBack } = useSession();
  const signedIn = !!user;
  useEffect(() => {
    if (!signedIn) return;
    const page = window;
    const shown = () => {
      if (document.visibilityState === "visible") void cameBack();
    };
    page.addEventListener("visibilitychange", shown);
    return () => page.removeEventListener("visibilitychange", shown);
  }, [signedIn, cameBack]);
}
