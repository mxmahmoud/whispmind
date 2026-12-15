/**
 * A short diary of the app's last starts, kept on this device only (shown in My account, under Diagnostics).
 *
 * Each time the app loads from scratch, it notes how (opened, reloaded, back/forward), and what was happening just
 * before: the page shown, whether the app had gone to the background, and the last touch or click. It tells apart a
 * reload caused by a gesture (a link dropped, a pull to refresh) from the browser unloading the app in the
 * background to free memory. Nothing is sent anywhere. The diary names pages of the account, so it is forgotten with
 * the account's other data on this device (clearOfflineData: at sign-out, and when another account signs in).
 *
 * It is meant to be copied into a bug report, so it notes no address that could hold a secret or name someone: the
 * app's own paths without the token of a public link, form, invitation, password reset or calendar feed
 * (notedPath), and only "external link" for a link elsewhere (notedLink).
 */

const LOG_KEY = "whispmind-startup-log";
const STATE_KEY = "whispmind-startup-state";
const KEEP = 20;

export interface LastGesture {
  /** "tap", or "swipe-down" / "swipe-up" / "swipe" when the finger or mouse moved. */
  kind: string;
  /** Where: "sidebar", "tab bar" or "page", and the link touched, if any (as notedLink gives it). */
  target: string;
  /** How long before the app started again, in ms. */
  msBefore: number;
}

export interface StartupEntry {
  at: string;
  /** From the browser: "navigate" (opened, or a link the browser followed itself), "reload", "back_forward". */
  type: string;
  path: string;
  /** Installed app (PWA) rather than a browser tab. */
  standalone: boolean;
  /** The app's last state before this start, if it was running on this device. */
  before?: {
    path: string;
    /** The app was in the background (another app or tab in front) when it stopped. */
    hidden: boolean;
    /** How long it had been in the background, in ms. */
    hiddenFor?: number;
    /** The browser said it was leaving the page (pagehide): false hints that it was ended without warning. */
    leftNormally: boolean;
    gesture?: LastGesture;
  };
  /** Chrome only: the browser had unloaded the tab to free memory. */
  discarded?: boolean;
}

interface RunState {
  path: string;
  hiddenAt?: number;
  left?: boolean;
  gesture?: { kind: string; target: string; at: number };
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private browsing or storage full: not kept.
  }
}

function remove(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing kept anyway.
  }
}

export function readStartupLog(): StartupEntry[] {
  const log = read<unknown>(LOG_KEY, []);
  return Array.isArray(log) ? (log as StartupEntry[]) : [];
}

/** Empties the list of starts (the "Clear" button). */
export function clearStartupLog() {
  remove(LOG_KEY);
}

/** The state of this run, followed since the app started (null before startStartupLog). */
let run: RunState | null = null;

/**
 * Forgets everything noted, the state of this run included: what is noted next starts afresh. Done with the account's
 * other data on this device, so that its pages don't stay named there.
 */
export function forgetStartupLog() {
  remove(LOG_KEY);
  remove(STATE_KEY);
  if (run) delete run.gesture;
}

/** The entry for this start, from what the browser says and the state the previous run left. */
export function startupEntry(
  now: number,
  nav: { type: string; path: string; standalone: boolean; discarded?: boolean },
  previous: RunState | null,
): StartupEntry {
  const entry: StartupEntry = { at: new Date(now).toISOString(), type: nav.type, path: nav.path, standalone: nav.standalone };
  if (nav.discarded) entry.discarded = true;
  if (previous) {
    entry.before = {
      path: previous.path,
      hidden: previous.hiddenAt !== undefined,
      leftNormally: !!previous.left,
    };
    if (previous.hiddenAt !== undefined) entry.before.hiddenFor = Math.max(0, now - previous.hiddenAt);
    if (previous.gesture)
      entry.before.gesture = { kind: previous.gesture.kind, target: previous.gesture.target, msBefore: Math.max(0, now - previous.gesture.at) };
  }
  return entry;
}

/** The newest first, at most KEEP. */
export function appendEntry(log: StartupEntry[], entry: StartupEntry): StartupEntry[] {
  return [entry, ...log].slice(0, KEEP);
}

/** Describes a gesture from how far it moved. */
export function gestureKind(dx: number, dy: number): string {
  if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return "tap";
  if (Math.abs(dy) >= Math.abs(dx)) return dy > 0 ? "swipe-down" : "swipe-up";
  return "swipe";
}

/**
 * Paths whose next part is a token that opens something to whoever has it: a public link (/p/, its files under
 * /api/public/), a form (/f/, /form/ and their API), an invitation, a password reset, a calendar feed (/api/ical/).
 */
const TOKEN_PATH = /^(\/(?:p|f|form|invite|reset|api\/(?:public|forms|database-forms|invitations|ical))\/)[^/]+/;

/** A path of the app as noted: "/p/:token/…" instead of the token of a public link, form, invitation… */
export function notedPath(path: string): string {
  return path.replace(TOKEN_PATH, "$1:token");
}

/**
 * A link as noted, `here` being the address of the page it is on: a link of the app by its path (notedPath, without
 * what follows "?" or "#"), any other one only as "external link" and its scheme. Such an address (another site, a
 * calendar feed opened in a calendar app, an e-mail address) may hold a key or name someone.
 */
export function notedLink(href: string, here: string): string {
  try {
    const url = new URL(href, here);
    const app = new URL(here);
    if (url.protocol === app.protocol && url.host === app.host) return notedPath(url.pathname);
    return `external link (${url.protocol.replace(/:$/, "")})`;
  } catch {
    return "link";
  }
}

/**
 * Where a gesture began: the app's sidebar (SidebarLayout's data-sidebar), the tab bar (TabBar's data-tab-bar) or
 * the page, followed by the link touched, if any (notedLink). Other panels (comments, a row's peek) count as the
 * page.
 */
export function gestureTarget(el: Pick<Element, "closest"> | null): string {
  if (!el) return "page";
  const where = el.closest("[data-sidebar]") ? "sidebar" : el.closest("[data-tab-bar]") ? "tab bar" : "page";
  const link = el.closest("a")?.getAttribute("href");
  return link ? `${where} ${notedLink(link, location.href)}` : where;
}

/** The path of the page shown, as noted. */
const shownPath = () => notedPath(location.pathname);

const targetOf = (el: EventTarget | null) => gestureTarget(el instanceof Element ? el : null);

/** Notes this start, then follows the run (page, background, gestures) for the next one. */
export function startStartupLog() {
  if (run) return;
  const now = Date.now();
  const nav = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
  const previous = read<RunState | null>(STATE_KEY, null);
  const entry = startupEntry(
    now,
    {
      type: nav?.type ?? "unknown",
      path: shownPath(),
      standalone: !!window.matchMedia?.("(display-mode: standalone)").matches,
      discarded: (document as Document & { wasDiscarded?: boolean }).wasDiscarded,
    },
    previous,
  );
  write(LOG_KEY, appendEntry(readStartupLog(), entry));

  const state: RunState = { path: shownPath() };
  run = state;
  const save = () => {
    state.path = shownPath();
    write(STATE_KEY, state);
  };
  save();

  let down: { x: number; y: number; target: EventTarget | null } | null = null;
  window.addEventListener("pointerdown", (e) => (down = { x: e.clientX, y: e.clientY, target: e.target }), true);
  const up = (e: PointerEvent) => {
    if (!down) return;
    state.gesture = { kind: gestureKind(e.clientX - down.x, e.clientY - down.y), target: targetOf(down.target), at: Date.now() };
    down = null;
    save();
  };
  window.addEventListener("pointerup", up, true);
  // The browser took the gesture over (a scroll, a pull to refresh): noted as it began.
  window.addEventListener(
    "pointercancel",
    () => {
      if (!down) return;
      state.gesture = { kind: "swipe (browser)", target: targetOf(down.target), at: Date.now() };
      down = null;
      save();
    },
    true,
  );
  document.addEventListener("visibilitychange", () => {
    // Once the page is being left (pagehide came first), hiding it is part of leaving, not going to the background.
    if (document.visibilityState === "hidden") {
      if (!state.left) state.hiddenAt = Date.now();
    } else delete state.hiddenAt;
    save();
  });
  window.addEventListener("pagehide", () => {
    state.left = true;
    // Leaving the page (a reload, a link) hides it just before: that isn't time spent in the background.
    if (state.hiddenAt !== undefined && Date.now() - state.hiddenAt < 1000) delete state.hiddenAt;
    save();
  });
  window.addEventListener("pageshow", (e) => {
    // Back from the browser's page cache: still the same run.
    if (e.persisted) {
      delete state.left;
      save();
    }
  });
  // Moves inside the app change the page without any of the events above.
  window.addEventListener("popstate", save);
  const push = history.pushState.bind(history);
  history.pushState = (...args: Parameters<History["pushState"]>) => {
    push(...args);
    save();
  };
}
