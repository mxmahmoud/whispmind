import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient, type Query } from "@tanstack/react-query";
import { currentLocale, type PublicUser } from "@whispmind/shared";
import { api, ApiError } from "./api";
import { setLocale } from "./i18n";
import { claimOfflineData, clearOfflineData, flush, personLeft, setFlushedHandler, startOfflineSync } from "./offline";
import { forgetPlaces } from "./scrollMemory";

let syncStarted = false;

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
  /**
   * Signs out by the person's own click: `end` has the server end the sign-in, and when it fails nothing has happened.
   * Then nothing of the account stays on the device or in the app, and App.tsx goes to the sign-in page by itself.
   */
  signOut: (end: () => Promise<unknown>) => Promise<void>;
}

/**
 * How soon a question that got no answer is asked again: after 2, 4, 6, 8, then every 10 seconds. Public pages ask it too,
 * and strangers may have them open for long.
 */
const untilAnswered = ({ state }: Query<any, any, any, any>) => state.data === undefined && state.status === "error" && Math.min(2000 * state.errorUpdateCount, 10_000);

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
  const me = useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        return (await api<{ user: PublicUser }>("/auth/me")).user;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    refetchInterval: untilAnswered,
  });
  // By the failures so far, and not by the last one: each new try would look like a first one.
  const away = me.data === undefined ? me.errorUpdateCount > 0 : !me.data && setup.data === undefined && setup.errorUpdateCount > 0;
  // The offline copy belongs to one account: another one's is cleared before anything uses it.
  const [claimed, setClaimed] = useState<string | null>(null);
  const userId = me.data?.id ?? null;
  const wasSignedIn = useRef(false);
  if (userId) wasSignedIn.current = true;
  const signedOut = useRef(false);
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
  // Only when the server says so: nothing is known while everything is read anew, as after a saved setting.
  const nobody = me.data === null;
  useEffect(() => {
    if (nobody) personLeft();
  }, [nobody]);
  // The signed-in user's language wins over the browser's; set before the app below renders.
  if (me.data && me.data.locale !== currentLocale()) setLocale(me.data.locale);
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
    signOut: async (end) => {
      // Before the server is asked: it ends the live connections at once, and the app may hear of that first.
      signedOut.current = true;
      try {
        await end();
      } catch (e) {
        signedOut.current = false;
        throw e;
      }
      await clearOfflineData();
      await refresh();
    },
  };
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession outside SessionProvider");
  return ctx;
}
