import { t, type PublicUser } from "@whispmind/shared";
import { api, ApiError } from "./api";
import { personLeft } from "./offline";

/*
 * Who is signed in, asked of the server itself, and what the app does when it is nobody any more, or somebody else. An
 * open document (liveDocument.ts), the line with the news (live.ts) and a sign-out (session.tsx) find that out.
 */

/** Asks the server itself: the service worker's copy of an answer says what was true once. */
export async function askServer<T>(path: string, headers?: Record<string, string>): Promise<T> {
  let copy = false;
  // An answer that doesn't come counts as no connection, so that the editor doesn't wait for it.
  const late = new AbortController();
  const timer = window.setTimeout(() => late.abort(), 10_000);
  try {
    const answer = await api<T>(path, { signal: late.signal, onCopy: () => (copy = true), headers });
    if (copy) throw new ApiError(0, "offline", t("offline.unavailable"));
    return answer;
  } finally {
    window.clearTimeout(timer);
  }
}
export type Ask = typeof askServer;

/** What several places wait for together, by the address that was asked or by a name of its own. */
const waitedFor = new Map<string, Promise<unknown>>();
/** Starts it, unless it is under way: then whoever asks waits for that one. */
export function together<T>(what: string, start: () => Promise<T>): Promise<T> {
  const underWay = waitedFor.get(what) as Promise<T> | undefined;
  if (underWay) return underWay;
  const answer = start().finally(() => waitedFor.delete(what));
  waitedFor.set(what, answer);
  return answer;
}

/** How long it waits, in milliseconds, before it asks again: the last one for as long as it takes. */
const ASK_AGAIN = [1000, 2000, 5000, 10_000];
/** The same after it has asked so many times. */
export const askAgainIn = (asked: number) => ASK_AGAIN[Math.min(asked, ASK_AGAIN.length) - 1]!;

/**
 * Whether the person `userId` is still the one signed in here; "unknown" when the server can't be asked. Only this address
 * says that nobody is: others refuse a request in the same way for reasons of their own, such as a page's password.
 */
export async function askSession(userId: string | undefined, ask: Ask = askServer): Promise<"in" | "signedOut" | "someoneElse" | "unknown"> {
  try {
    const me = await ask<{ user: PublicUser }>("/auth/me");
    // Something else answered in the server's place.
    if (!me?.user) return "unknown";
    return me.user.id === userId ? "in" : "someoneElse";
  } catch (e) {
    return e instanceof ApiError && e.status === 401 ? "signedOut" : "unknown";
  }
}

/** What the app does with all it holds once the person is no longer signed in here. */
export function leaveSession(why: "signedOut" | "someoneElse", refresh: () => Promise<void>) {
  // That reads all the app holds anew, and every open document may find out at the same moment: once is enough for all.
  if (why === "signedOut") return void together("session", refresh);
  // Everything the tab holds is another person's. What is typed into it is saved as the page is left, which would store it
  // as theirs.
  personLeft();
  window.location.reload();
}
