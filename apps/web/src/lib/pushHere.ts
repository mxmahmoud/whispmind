import { api } from "./api";

/*
 * The notifications a browser gets with the app closed (Web Push) belong to the sign-in it has on the server, and end with
 * it: signed out from another device, or by a new password. The browser isn't told and keeps its own side of them.
 */

/** Who had notifications on in this browser, by the last word of the server. */
const WHO = "whispmind-push-user";

type Said = { on: boolean; user: string };

/** What the server said last goes for this long (ms): the Notifications page asks each time somebody comes back to it. */
const GOES_FOR = 60_000;
let last: { endpoint: string; at: number; said: Promise<Said> } | undefined;

function ask(endpoint: string): Promise<Said> {
  const said = api<Said>("/reminders/push-subscriptions/here", { method: "POST", body: { endpoint } });
  last = { endpoint, at: Date.now(), said };
  return said;
}

/**
 * Whether the server still sends this browser anything for the person signed in; yes while it doesn't say. It is asked once
 * a minute at most.
 */
export async function stillNotified(endpoint: string): Promise<boolean> {
  try {
    const known = last?.endpoint === endpoint && Math.abs(Date.now() - last.at) < GOES_FOR ? last.said : undefined;
    return (await (known ?? ask(endpoint))).on;
  } catch {
    // Away, or it couldn't answer: nothing says that they ended, and they can still be turned off.
    return true;
  }
}

/**
 * Tells the server that this browser's notifications belong to the sign-in it has now. Where they ended with an earlier
 * one, they are turned on again, but only for the person who had turned them on here. A failure waits for the next time.
 */
export async function keepPush(): Promise<void> {
  // Said to another person, perhaps.
  last = undefined;
  try {
    if (!window.isSecureContext || !("serviceWorker" in navigator)) return;
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager?.getSubscription();
    if (!sub) return;
    const { on, user } = await ask(sub.endpoint);
    if (on) localStorage.setItem(WHO, user);
    else if (localStorage.getItem(WHO) === user) {
      await api("/reminders/push-subscriptions", { method: "POST", body: sub.toJSON() });
      last = undefined;
    }
  } catch {
    // Nothing the person asked for: the app is opened all the same.
  }
}
