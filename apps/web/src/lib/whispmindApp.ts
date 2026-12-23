/**
 * What the Whispmind app for Android adds to a server's pages (`server_page_script` in apps/desktop/src-tauri/src/lib.rs):
 * `window.whispmindApp.switchServer()`, which leads to the app's list of servers, since the app has no menu bar for
 * it. It is absent in a browser and in the desktop app, which has its menu.
 */
import { leaveFor } from "./leaving";

/** Not a page of this app: whatever is asked before leaving must not take it for the page it lies on. */
const LIST_OF_SERVERS = "/~servers";

/**
 * The way to the list of servers, or nothing where there is none. To be called each time it is needed: an older web view
 * may run the app's script only after the page's own.
 */
export function switchServer(): (() => void) | undefined {
  const app = (globalThis as { whispmindApp?: { switchServer?: unknown } | null }).whispmindApp;
  if (typeof app?.switchServer !== "function") return undefined;
  const { switchServer } = app as { switchServer: () => void };
  return () => leaveFor(LIST_OF_SERVERS, () => switchServer.call(app));
}
