/**
 * What the Whispmind app for Android adds to a server's pages (`server_page_script` in apps/desktop/src-tauri/src/lib.rs):
 * `window.whispmindApp.switchServer()`, which leads to the app's list of servers, since the app has no menu bar for
 * it. It is absent in a browser and in the desktop app, which has its menu.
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
