import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type MutableRefObject, type ReactNode } from "react";
import { UNSAFE_NavigationContext as NavigationContext } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { t } from "@whispmind/shared";
import { leaveBeside, useClosing } from "../components/ui";
import { useDialogFocus } from "../lib/dialogFocus";
import { keepPage } from "../lib/leaving";
import { useIsMobile } from "../lib/mobile";
import { ACTIONS, BAR, DIALOG_MAX, DIALOG_WIDTH } from "./sizes";
import "./routines.css";

/** What the owner of an overlay can do with it from its own code. */
export interface OverlayHandle {
  /**
   * Leaves without asking, after a save or a delete: with its animation and then `onClose`, or at once and then `then`.
   */
  close: (then?: () => void) => void;
  /**
   * Changes the address while the overlay stays, e.g. from the one of a new routine to the one it got when saved.
   * `change` has to replace the address (not add one) before it returns.
   */
  navigate: (change: () => void) => void;
}

const CloseContext = createContext<(() => void) | null>(null);

/** Inside an overlay: leaves it as Escape does, asking first where the overlay asks. */
export function useOverlayClose(fallback: () => void) {
  return useContext(CloseContext) ?? fallback;
}

// ----- the browser's Back -----

const MARK = "ntOverlay";
let lastMark = 0;
/** The marks of the overlays on screen: a mark of none of them was left behind (reload, back from a followed link). */
const live = new Set<number>();

/** The page an address stands for. What follows it (?tab=history) changes what is shown there, not where one is. */
const pageOf = (href: string) => new URL(href, window.location.href).pathname;

/**
 * The entry an overlay adds to the browser's history, so that Back closes it rather than the page under it. It keeps
 * the state of the entry below (the router's), at the same address. `back` is called once Back has taken it.
 */
function useHistoryEntry(back: () => void) {
  const latest = useRef(back);
  latest.current = back;
  const [entry] = useState(() => {
    let mark = 0;
    let address = "";
    /** What the router keeps in the entry below. */
    let below: Record<string, unknown> | null = null;
    /** The person has agreed to go, or the owner changes the address itself: nothing more is asked. */
    let free = false;
    /** The leave that waits for the browser to have gone back; `stays` where the overlay remains after it. */
    let leaving: { stays: boolean } | undefined;
    /** What was asked for meanwhile, in order. Nothing follows a leave that is for good. */
    const waiting: { then: () => void; stays: boolean }[] = [];
    let release: ReturnType<typeof setTimeout> | undefined;
    const usable = () => !!window.history?.pushState;
    const onTop = () => usable() && !!mark && window.history.state?.[MARK] === mark;
    const take = () => {
      if (!usable()) return;
      const state = window.history.state;
      mark ||= ++lastMark;
      const next = { ...state, [MARK]: mark };
      const { [MARK]: found, ...kept } = (state ?? {}) as Record<string, unknown> & { [MARK]?: number };
      below = kept;
      if (found !== undefined && !live.has(found)) window.history.replaceState(next, "");
      else window.history.pushState(next, "");
      address = window.location.href;
      live.add(mark);
    };
    /** The browser is at another page already, and the app has not followed. */
    const away = () => usable() && !free && !leaving && !!address && pageOf(window.location.href) !== pageOf(address);
    const onPop = () => {
      // At another address it was not this entry that Back took: the app goes elsewhere.
      if (!leaving && !onTop() && window.location.href === address) latest.current();
    };
    /** Takes the entry out of the history, then calls `then`: the history is as it was before the overlay. */
    const leave = (then: () => void, stays = false) => {
      if (leaving) {
        // Behind a change of address the overlay is still there, so this has its turn. Behind a leave for good (a
        // second press on the back arrow) there is nothing left to do.
        if ((waiting.at(-1) ?? leaving).stays) waiting.push({ then, stays });
        return;
      }
      const done = () => {
        free = true;
        then();
        if (stays) free = false;
        const next = waiting.shift();
        if (next) leave(next.then, next.stays);
      };
      if (!onTop()) return done();
      leaving = { stays };
      let timer: ReturnType<typeof setTimeout> | undefined = undefined;
      const gone = () => {
        clearTimeout(timer);
        window.removeEventListener("popstate", gone);
        leaving = undefined;
        done();
      };
      window.addEventListener("popstate", gone);
      // Should the browser not say that it went back, leaving must still happen.
      timer = setTimeout(gone, 1000);
      window.history.back();
    };
    return {
      /** Puts the entry back after Back took it and the person chose to stay, also from further back or forward. */
      keep() {
        if (away()) {
          const idx = window.history.state?.idx;
          window.history.pushState({ ...below, ...(typeof idx === "number" ? { idx: idx + 1 } : {}) }, "", address);
        }
        if (!onTop()) take();
      },
      take,
      leave,
      away,
      /** Lets the app follow the browser to where it is. */
      follow() {
        free = true;
        window.dispatchEvent(new PopStateEvent("popstate", { state: window.history.state }));
      },
      /** Whether a change of address needs no question: it stays on this page, or was agreed to. */
      passes: (href: string) => free || pageOf(href) === pageOf(address || window.location.href),
      /** The person has agreed to go. */
      release() {
        free = true;
      },
      mount() {
        if (!usable()) return undefined;
        // Drawn again at once (strict mode): the entry is still there, and stays.
        clearTimeout(release);
        if (onTop()) live.add(mark);
        else take();
        window.addEventListener("popstate", onPop);
        return () => {
          window.removeEventListener("popstate", onPop);
          live.delete(mark);
          // Taken off the page without being left (the caller drew something else): its entry goes with it.
          release = setTimeout(() => {
            if (onTop() && !leaving) window.history.back();
          });
        };
      },
    };
  });
  useEffect(() => entry.mount(), [entry]);
  return entry;
}

/**
 * The other ways to another page, each of which would take what is unsaved here along: a link in a run, a step of the
 * browser over several entries, and a way of the app itself (the search opened with Ctrl+K). `ask` calls what it is given
 * once the person may leave, at once when there is nothing to lose. `close`: out of the overlay, for a link to the page
 * under it, which is then in sight; one step back would leave it covered.
 */
function useWaysOut(entry: ReturnType<typeof useHistoryEntry>, ask: (leave: () => void) => void, close: () => void, guarded: boolean) {
  const latest = useRef({ ask, close });
  latest.current = { ask, close };

  useEffect(
    () =>
      keepPage({
        // Asked before the address changes. The overlay's own entry goes first, so that Back leads to the page under it.
        link: (href, go) => {
          const { ask, close } = latest.current;
          ask(entry.passes(href) ? close : () => entry.leave(go));
        },
        // The browser says where it is once it is there. The app stays until the person has answered.
        moved: () => {
          if (!entry.away()) return false;
          let goes = false;
          latest.current.ask(() => (goes = true));
          return !goes;
        },
      }),
    [entry],
  );

  // The router has no way to hold a change of address back outside its data routers, so what it changes it with is held.
  const navigator = useContext(NavigationContext)?.navigator;
  useEffect(() => {
    if (!guarded || !navigator) return;
    const { push, replace } = navigator;
    const held =
      (go: typeof push): typeof push =>
      (to, state, opts) => {
        if (entry.passes(typeof to === "string" ? to : (to.pathname ?? ""))) return go(to, state, opts);
        latest.current.ask(() => {
          entry.release();
          go(to, state, opts);
        });
      };
    navigator.push = held(push);
    navigator.replace = held(replace);
    return () => {
      navigator.push = push;
      navigator.replace = replace;
    };
  }, [entry, guarded, navigator]);
}

// ----- the visible part of a phone screen -----

function readViewport(): string {
  const vv = window.visualViewport;
  if (!vv) return "";
  // Zoomed in by two fingers, the frame keeps its size and is only magnified: it must not squeeze itself.
  const zoomed = vv.scale > 1.01;
  return `${Math.round(zoomed ? vv.height * vv.scale : vv.height)} ${Math.round(zoomed ? 0 : vv.offsetTop)}`;
}

function followViewport(onChange: () => void) {
  const vv = window.visualViewport;
  vv?.addEventListener("resize", onChange);
  vv?.addEventListener("scroll", onChange);
  return () => {
    vv?.removeEventListener("resize", onChange);
    vv?.removeEventListener("scroll", onChange);
  };
}

/**
 * The part of the window that is visible above the on-screen keyboard. `dvh` follows the browser's bars but not the
 * keyboard on every phone browser. Undefined where the browser doesn't say.
 */
export function useVisibleViewport() {
  const size = useSyncExternalStore(followViewport, readViewport);
  if (!size) return undefined;
  const [height, top] = size.split(" ").map(Number) as [number, number];
  return { height, top };
}

/**
 * Scrolls the body, and only it, so that the field with the focus is in sight. A phone's keyboard opens after the field
 * has the focus, and a frame that shrinks under it scrolls nothing by itself. A field in an open row brings the head of
 * that row to the top where both fit: what stands above it is then out of sight, not cut through.
 */
function showFocused(body: HTMLElement | null) {
  const field = document.activeElement;
  if (!body || !field || !body.contains(field)) return;
  const at = field.getBoundingClientRect();
  const area = body.getBoundingClientRect();
  const head = field.closest("[data-routine-section]")?.getBoundingClientRect().top;
  if (head !== undefined && at.bottom - head <= area.bottom - area.top) {
    body.scrollTop += head - area.top;
    return;
  }
  // Too high for what is left, it goes up no further than its top.
  if (at.bottom > area.bottom) body.scrollTop += Math.max(0, Math.min(at.bottom - area.bottom, at.top - area.top));
  else if (at.top < area.top) body.scrollTop -= area.top - at.top;
}

// ----- the frame -----

/** The grey of help and labels is too weak in dark mode, also in the shared editors drawn in here. */
const GREY = "dark:[&_.text-neutral-500]:text-neutral-400";

/**
 * The frame of a routine: a bar and an action row that never scroll, a header under the bar, and the body that does.
 * A dialog on desktop; on a phone the whole screen that can be seen, so that the action row stays above the keyboard.
 * Escape, a press beside it, the back arrow, the browser's Back and every way to another page ask `canClose` first.
 * With a back arrow, Escape and Back go that one step back too; a press beside it closes. `onClose` and `onBack` are
 * called with the history as it was before the overlay opened, so they may navigate.
 */
export function Overlay({
  title,
  bar,
  header,
  children,
  footer,
  onClose,
  onBack,
  backLabel = t("common.back"),
  headerScrolls,
  canClose,
  handle,
  attributes,
}: {
  /** The name of the dialog, for screen readers. */
  title: string;
  /** Stays at the top: name, switch, menu. */
  bar?: ReactNode;
  /** Under the bar: sentence, status line, tabs. */
  header?: ReactNode;
  children?: ReactNode;
  /** The action row. */
  footer?: ReactNode;
  onClose: () => void;
  /** Draws a back arrow in the bar. */
  onBack?: () => void;
  backLabel?: string;
  /** On a phone, the header scrolls away with the body (while a row is open, to leave it room). */
  headerScrolls?: boolean;
  /** Asked before the person leaves; false keeps the overlay (unsaved changes). */
  canClose?: () => boolean | Promise<boolean>;
  /** Filled with what the owner can do with the overlay. */
  handle?: MutableRefObject<OverlayHandle | null>;
  /** Data attributes of the dialog. */
  attributes?: Record<`data-${string}`, string | undefined>;
}) {
  const phone = useIsMobile();
  const visible = useVisibleViewport();
  const asking = useRef(false);
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);

  /** Leaving by the person: asks first, then does it. */
  const ask = (leave: () => void) => {
    if (asking.current) return;
    const answer = canClose?.() ?? true;
    if (answer === true) return leave();
    // Staying: if it was Back that asked, its entry has to be there again for the next time.
    if (answer === false) return entry.keep();
    asking.current = true;
    void answer
      .catch(() => false)
      .then((yes) => {
        asking.current = false;
        // Taken away while the question was on screen: there is nothing left to leave.
        if (gone.current) return;
        if (!yes) entry.keep();
        // The browser went elsewhere, before or behind the question: that is where the person is going.
        else if (entry.away()) entry.follow();
        else leave();
      });
  };

  const entry = useHistoryEntry(() => request());
  // Taken away while it was closing (another routine was opened by a link), it has nothing left to close.
  const { closing, close } = useClosing(() => {
    if (gone.current) return;
    entry.leave(() => {
      if (!gone.current) onClose();
    });
  });
  /** One step back: to the list in the same dialog where there is one, else out of it. */
  const step = () => (onBack ? entry.leave(onBack) : close());
  const request = () => ask(step);
  useWaysOut(entry, ask, close, !!canClose);
  if (handle) {
    handle.current = {
      close: (then) => (then ? entry.leave(then) : close()),
      navigate: (change) =>
        entry.leave(() => {
          change();
          entry.take();
        }, true),
    };
  }

  const body = useRef<HTMLDivElement>(null);
  const height = phone ? visible?.height : undefined;
  const heightBefore = useRef(height);
  useLayoutEffect(() => {
    const was = heightBefore.current;
    heightBefore.current = height;
    if (was !== undefined && height !== undefined && height < was) showFocused(body.current);
  }, [height]);

  const dialog = useRef<HTMLDivElement>(null);
  // The dialog itself, not its first field: a frame around the name would be the heaviest thing on the screen.
  useLayoutEffect(() => dialog.current?.focus({ preventScroll: true }), []);
  useDialogFocus(dialog, request);

  const scrolls = phone && !!headerScrolls;
  const head = header != null && <div className="shrink-0 border-b border-neutral-200 px-5 dark:border-neutral-800">{header}</div>;

  return (
    <div
      className={`nt-backdrop fixed inset-0 z-50 m-0 overflow-hidden overscroll-contain bg-black/30 ${phone ? "" : "flex items-start justify-center px-4"}`}
      // The top stays where a full dialog would have it, centred: opening a row must not move the dialog under the pointer.
      style={phone ? undefined : { paddingTop: `max(2rem, calc((100dvh - ${DIALOG_MAX}px) / 2))` }}
      data-closing={closing || undefined}
      onMouseDown={(e) => !phone && leaveBeside(e, () => ask(close))}
    >
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        {...attributes}
        className={`nt-dialog flex flex-col overflow-hidden bg-white outline-none dark:bg-neutral-900 ${
          phone ? "rt-phone absolute inset-x-0" : "w-full rounded-xl border border-neutral-200 shadow-xl dark:border-neutral-800"
        }`}
        style={
          phone
            ? { top: visible?.top ?? 0, height: visible ? visible.height : "100dvh" }
            : { maxWidth: DIALOG_WIDTH, maxHeight: `min(${DIALOG_MAX}px, 100dvh - 4rem)` }
        }
      >
        <CloseContext.Provider value={request}>
          <div className="flex shrink-0 items-center gap-2 px-5" style={{ height: BAR }} data-overlay-bar>
            {onBack && (
              <button
                type="button"
                aria-label={backLabel}
                title={backLabel}
                onClick={request}
                className="-ml-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-neutral-600 outline-none hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-neutral-400/60 dark:text-neutral-300 dark:hover:bg-neutral-800"
                data-overlay-back
              >
                <ArrowLeft size={18} aria-hidden />
              </button>
            )}
            <div className="flex min-w-0 flex-1 items-center gap-2">{bar}</div>
          </div>
          {!scrolls && head}
          <div ref={body} className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${GREY}`} data-overlay-body>
            {scrolls && head}
            <div className="px-2 py-1">{children}</div>
          </div>
          {footer != null && (
            <div
              className={`flex shrink-0 items-center justify-end gap-2 border-t border-neutral-200 px-4 dark:border-neutral-800 ${phone ? "[&>button]:min-h-11" : ""}`}
              style={{ height: ACTIONS }}
              data-overlay-actions
            >
              {footer}
            </div>
          )}
        </CloseContext.Provider>
      </div>
    </div>
  );
}
