/**
 * What the Whispmind apps for phones add to a server's pages (`server_page_script` in apps/desktop/src-tauri/src/lib.rs):
 * `window.whispmindApp.switchServer()`, which leads to the app's list of servers, since the app has no menu bar for
 * it, and the ways to what the phone itself can do: `speech`, its speech recognition and voices (ai/voice/phone.ts), and
 * `notices`, its notifications (lib/appNotices.ts). It is absent in a browser and in the desktop app, which has its menu;
 * an older app has no `speech` or no `notices`. The app for iPhone and iPad has neither, and says `system: "ios"` instead.
 */
import { leaveFor } from "./leaving";

/** Not a page of this app: whatever is asked before leaving must not take it for the page it lies on. */
const LIST_OF_SERVERS = "/~servers";

/**
 * What the app's script has put on the window, if it has. A frame that goes by this name, or an element with this id, is
 * found there too: a video block shows other sites, and WebKit goes by the name such a site gives itself. Those are not
 * the window's own, and are no plain object. Of another site's frame nothing can be read: that throws, and must not take
 * the page with it.
 */
function fromTheApp(): { app: object; go: () => void } | undefined {
  try {
    const app = Object.getOwnPropertyDescriptor(globalThis, "whispmindApp")?.value as unknown;
    if (typeof app !== "object" || app === null || Object.getPrototypeOf(app) !== Object.prototype) return undefined;
    const go = (app as { switchServer?: unknown }).switchServer;
    return typeof go === "function" ? { app, go: go as () => void } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The way to the list of servers, or nothing where there is none. To be called each time it is needed: an older web view
 * may run the app's script only after the page's own.
 */
export function switchServer(): (() => void) | undefined {
  const found = fromTheApp();
  return found && (() => leaveFor(LIST_OF_SERVERS, () => found.go.call(found.app)));
}

/** What Android's web view puts on the page for messages to the app and back (addWebMessageListener). */
export interface AppPort {
  postMessage: (message: string) => void;
  addEventListener: (type: "message", listener: (e: { data: unknown }) => void) => void;
}

const portOf = (port: Partial<AppPort> | null | undefined): AppPort | undefined =>
  typeof port?.postMessage === "function" && typeof port.addEventListener === "function" ? (port as AppPort) : undefined;

/** The way to the phone's speech, or nothing where there is none. To be called each time, as `switchServer`. */
export function speechPort(): AppPort | undefined {
  return portOf((fromTheApp()?.app as { speech?: Partial<AppPort> } | undefined)?.speech);
}

/**
 * The way to the phone's notifications; nothing outside the Android app. Where the app is there without that way, what is
 * too old for it: the app, or the web view that shows its pages. The app for iPhone and iPad has none at all, whatever its
 * age: there it is as in a browser. To be called each time, as `switchServer`.
 */
export function noticesPort(): AppPort | "oldApp" | "oldView" | undefined {
  const app = fromTheApp()?.app as { notices?: Partial<AppPort>; system?: unknown } | undefined;
  if (!app || app.system === "ios") return undefined;
  return portOf(app.notices) ?? ("notices" in app ? "oldView" : "oldApp");
}

/** Whether this page is shown by the app for computers: Tauri puts its own object on every page of a window. */
export function inDesktopApp(): boolean {
  try {
    return !fromTheApp() && !!Object.getOwnPropertyDescriptor(globalThis, "__TAURI_INTERNALS__");
  } catch {
    return false;
  }
}
