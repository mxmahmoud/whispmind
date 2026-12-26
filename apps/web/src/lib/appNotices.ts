/**
 * Notifications in Whispmind's app for Android (apps/desktop/android/Notices.kt). Its web view has no Web Push, so the app
 * asks the server by itself what is new and sets alarms for the reminders. The page only says who is signed in, turns it on
 * and off, and says when something may have changed. The app answers the main page of a server in its list and nobody else.
 */
import { useEffect } from "react";
import type { CommentNotification, Reminder } from "@whispmind/shared";
import { noticesPort, type AppPort } from "./whispmindApp";

/** On; on, though Android may hold the app back to save battery; off; or not allowed by Android. */
type Answer = "on" | "held" | "off" | "denied";
const STATES: readonly unknown[] = ["on", "held", "off", "denied"] satisfies Answer[];
/** Or no answer at all: the app gives none to a page whose address isn't in its list of servers. */
export type AppNotices = Answer | "silent";

/** How long the app may take to answer (ms). Not where it asks the person first. */
const PATIENCE = 3000;

let port: AppPort | undefined;
let last = 0;
const asked = new Map<number, (state: Answer) => void>();

/** Told anew each time: an older web view may let the app add it only after the page's own scripts. */
function connect(): AppPort | undefined {
  const found = noticesPort();
  if (typeof found !== "object") return undefined;
  if (found !== port) {
    port = found;
    found.addEventListener("message", (e) => {
      if (port !== found || typeof e.data !== "string") return;
      const answer = JSON.parse(e.data) as { id: number; state?: unknown };
      if (STATES.includes(answer.state)) asked.get(answer.id)?.(answer.state as Answer);
    });
  }
  return found;
}

const tell = (message: Record<string, unknown>) => connect()?.postMessage(JSON.stringify(message));

function ask(message: Record<string, unknown>, patience?: number): Promise<AppNotices> {
  const id = ++last;
  return new Promise<AppNotices>((resolve) => {
    const timer = patience === undefined ? undefined : setTimeout(() => resolve("silent"), patience);
    asked.set(id, (state) => {
      clearTimeout(timer);
      resolve(state);
    });
    tell({ id, ...message });
  }).finally(() => asked.delete(id));
}

/** How it stands for the person who is signed in: what another account had on this device ends with the question. */
export const appNotices = (user: string) => ask({ do: "can", user }, PATIENCE);
/** Android asks the person the first time. */
export const appNoticesOn = (user: string) => ask({ do: "on", user });
/** Nothing of the account is shown or kept by the app any more. */
export const appNoticesOff = () => ask({ do: "off" }, PATIENCE);
/**
 * The server has just answered. Without HTTPS the app asks it by itself only in the network where that was last: a page can
 * stay open while the phone goes from one to another.
 */
export const appNoticesHere = () => tell({ do: "here" });
/** Opens Android's settings for the app: for its notifications, or for all of it, its use of the battery included. */
export const openAppSettings = (of: "notices" | "app") => void tell({ do: "settings", of });

/** Whether the app can show notifications for this page. */
export const hasAppNotices = () => connect() !== undefined;

/**
 * Tells the app who is signed in, and has it look at the server at once when the reminders or the unread entries of the feed
 * changed: a reminder set just now has to be there when the app is closed. When the app comes back to the front, `ask` asks
 * the server something, so that its answer is noticed (appNoticesHere).
 */
export function useAppNotices(user: string | undefined, reminders: Reminder[] | undefined, feed: CommentNotification[] | undefined, ask?: () => unknown) {
  useEffect(() => {
    if (user && hasAppNotices()) void appNotices(user);
  }, [user]);
  useEffect(() => {
    if (!user || !ask || !hasAppNotices()) return;
    const back = () => void (document.visibilityState === "visible" && ask());
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [user, ask]);
  const now =
    reminders &&
    feed &&
    JSON.stringify([reminders.map((r) => [r.id, r.remindAt, r.snoozedUntil, r.text]), feed.filter((n) => !n.read).map((n) => [n.id, n.createdAt])]);
  useEffect(() => {
    if (now) tell({ do: "look" });
  }, [now]);
}
