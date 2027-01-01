import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation } from "react-router-dom";
import { ChevronsLeft, ChevronsRight, Menu } from "lucide-react";
import { isMac } from "./QuickCapture";
import { controlKey } from "../lib/keys";
import { inlineKey, inlineSign } from "../lib/direction";
import { forInputMethod } from "../lib/focus";
import { usePageHeader } from "../lib/pageHeader";
import { useScrollMemory } from "../lib/scrollMemory";
import { useTabs } from "../lib/tabs";
import { t } from "@whispmind/shared";

interface SidebarState {
  /** Opens the drawer on phones. */
  open: () => void;
  /** Wide screens: the sidebar is put away, and shows over the content while hovered. */
  collapsed: boolean;
  toggle: () => void;
  peek: (on: boolean) => void;
  /** The tab bar stands over the content, once it is on. */
  tabBar: boolean;
}
const SidebarContext = createContext<SidebarState | null>(null);
const COLLAPSED_KEY = "whispmind-sidebar-collapsed";
/** How long the page takes to fade in (--nt-dur-slow in index.css). */
const SLIDE_MS = 240;
/** The keys that put the sidebar away or bring it back, as a tooltip names them. */
const toggleKeys = () => `${isMac() ? "⌘" : `${controlKey()}+`}\\`;
const reducedMotion = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const WIDTH_KEY = "whispmind-sidebar-width";
const DEFAULT_WIDTH = 256;
const MIN_WIDTH = 200;
const MAX_WIDTH = 480;
const clampWidth = (w: number) =>
  Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, w)));

function readWidth() {
  try {
    const w = Number(localStorage.getItem(WIDTH_KEY));
    return w ? clampWidth(w) : DEFAULT_WIDTH;
  } catch {
    return DEFAULT_WIDTH;
  }
}

function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Sidebar next to the content on wide screens, which can be put away (« or Ctrl+\) and then shows over the content
 * when the menu button or the edge it stands at is hovered. The button « lies over the first line of the sidebar, which leaves
 * it its room (--beside-toggle). On phones it slides in over the content from the menu button, and closes when a link is
 * followed.
 */
export function SidebarLayout({
  sidebar,
  top,
  children,
}: {
  sidebar: ReactNode;
  /** Over the content, outside its scrolling (the tab bar). */
  top?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [width, setWidth] = useState(readWidth);
  const [resizing, setResizing] = useState(false);
  const [peeking, setPeeking] = useState(false);
  // Put away, it floats as a card over the content when hovered; it only takes that shape once it has slid out,
  // so that putting it away is one smooth movement.
  const [floating, setFloating] = useState(collapsed);
  useEffect(() => {
    if (!collapsed) return setFloating(false);
    // Normally when the slide ends (onTransitionEnd below); this in case no slide plays (a narrow window).
    const timer = window.setTimeout(() => setFloating(true), reducedMotion() ? 0 : 1000);
    return () => window.clearTimeout(timer);
  }, [collapsed]);
  const hideTimer = useRef<number | undefined>(undefined);
  const location = useLocation();
  const main = useRef<HTMLElement>(null);
  const aside = useRef<HTMLElement>(null);
  const content = useRef<HTMLDivElement>(null);
  useScrollMemory(main);
  useEffect(() => setOpen(false), [location.pathname]);
  // A gentle fade when moving to another page; nothing is remounted for it.
  useEffect(() => {
    if (reducedMotion()) return;
    main.current?.animate?.(
      [
        { opacity: 0, transform: "translateY(4px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: SLIDE_MS, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
    );
  }, [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !forInputMethod(e) && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const toggle = useCallback(() => {
    setPeeking(false);
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSED_KEY, c ? "0" : "1");
      } catch {
        // Private browsing: not remembered.
      }
      return !c;
    });
  }, []);
  // What has the focus may be out of reach now, in the sidebar or as the button that brought it back: the other button takes it over.
  // The browser only drops it once this has run. In a narrow window nothing moves, and an open drawer keeps the focus.
  useLayoutEffect(() => {
    const focused = document.activeElement;
    const button = aside.current?.querySelector<HTMLElement>("[data-sidebar-toggle]");
    if (!focused || !button?.offsetParent || !(collapsed ? aside.current?.contains(focused) : focused.matches("[data-menu-button]"))) return;
    const menu = () => [...(content.current?.querySelectorAll<HTMLElement>("[data-menu-button]") ?? [])].find((other) => other.offsetParent);
    (collapsed ? menu() : button)?.focus({ preventScroll: true });
  }, [collapsed]);
  // Ctrl+\ (⌘\ on a Mac) puts the sidebar away or brings it back.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "\\") {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);
  // Leaving it hides it a moment later, so that the mouse can go from the button to the sidebar. While it slides out, nothing brings
  // it back: the page glides along under the mouse that has just pressed «, and the menu button with it.
  const peek = useCallback(
    (on: boolean) => {
      window.clearTimeout(hideTimer.current);
      if (!on) hideTimer.current = window.setTimeout(() => setPeeking(false), 300);
      else if (floating) setPeeking(true);
    },
    [floating],
  );
  // Following a link from it puts it away.
  useEffect(() => setPeeking(false), [location.pathname]);
  const saveWidth = useCallback((w: number) => {
    try {
      localStorage.setItem(WIDTH_KEY, String(w));
    } catch {
      // Private browsing: not remembered.
    }
  }, []);
  // The edge: dragged, it resizes the sidebar; clicked, it puts it away (or docks it back).
  const onHandleDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startWidth = width;
    const sign = inlineSign(handle);
    let moved = false;
    let last = startWidth;
    const move = (ev: PointerEvent) => {
      if (!moved && Math.abs(ev.clientX - startX) < 3) return;
      if (!moved) setResizing(true);
      moved = true;
      last = clampWidth(startWidth + sign * (ev.clientX - startX));
      setWidth(last);
    };
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
      setResizing(false);
      if (moved) saveWidth(last);
      else toggle();
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  };
  const onHandleKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 48 : 16;
    const key = inlineKey(e.key, inlineSign(e.currentTarget));
    const next =
      key === "ArrowLeft"
        ? width - step
        : key === "ArrowRight"
          ? width + step
          : key === "Home"
            ? MIN_WIDTH
            : key === "End"
              ? MAX_WIDTH
              : null;
    if (next === null) {
      if (e.key === "Enter" || e.key === " ") (e.preventDefault(), toggle());
      return;
    }
    e.preventDefault();
    const w = clampWidth(next);
    setWidth(w);
    saveWidth(w);
  };

  const tabBar = !!top;
  const state = useMemo(
    () => ({ open: () => setOpen(true), collapsed, toggle, peek, tabBar }),
    [collapsed, toggle, peek, tabBar],
  );

  // On phones it takes the visible height (above the browser's toolbars) and scrolls as a whole, so that its
  // footer (account, administration) can always be reached; on wide screens only its page list scrolls.
  // On wide screens it is always fixed, and a spacer beside the content takes its width: putting it away, the spacer
  // narrows while the sidebar slides out, so the content glides over instead of jumping.
  // Its shadow comes and goes with the slide: out of sight, it would still fall on the page. That of the phone's drawer stays
  // with the phone, as a window can be widened while the drawer is open.
  const desktop = collapsed
    ? `${floating ? "md:top-12 md:bottom-3 md:rounded-e-xl md:border md:border-s-0" : "md:bottom-0"} ${peeking ? "md:translate-x-0 md:shadow-2xl" : "md:translate-x-[calc(-100%*var(--nt-dir))]"}`
    : "md:bottom-0 md:z-30 md:translate-x-0";
  return (
    <SidebarContext.Provider value={state}>
      {/* overflow-hidden: the fade-in nudges the page down 4px, which must not make the window scroll. */}
      <div
        className={`flex h-full overflow-hidden print:block print:h-auto print:overflow-visible ${resizing ? "cursor-col-resize select-none" : ""}`}
        style={{ "--sidebar-w": `${width}px` } as React.CSSProperties}
      >
        {open && (
          <div
            className="nt-backdrop fixed inset-0 z-40 bg-black/30 md:hidden"
            onClick={() => setOpen(false)}
            aria-hidden
          />
        )}
        {/* Put away: hovering the edge it stood at brings it out. */}
        {collapsed && (
          <div
            className="fixed inset-y-0 start-0 z-40 hidden w-2 md:block"
            onMouseEnter={() => peek(true)}
            onMouseLeave={() => peek(false)}
            aria-hidden
          />
        )}
        <aside
          ref={aside}
          aria-label={t("sidebar.label")}
          data-sidebar
          inert={collapsed && !peeking && !open ? true : undefined}
          onMouseEnter={collapsed ? () => peek(true) : undefined}
          onMouseLeave={collapsed ? () => peek(false) : undefined}
          onTransitionEnd={(e) => collapsed && e.target === e.currentTarget && e.propertyName === "translate" && setFloating(true)}
          className={`print:hidden [--beside-toggle:--spacing(10)] touch:[--beside-toggle:--spacing(13)] fixed top-0 start-0 z-50 flex h-dvh w-72 max-w-[85vw] shrink-0 flex-col overflow-y-auto overscroll-y-contain border-e pb-[env(safe-area-inset-bottom)] md:h-auto md:overflow-visible md:pb-0 border-neutral-200 bg-neutral-50 transition-[translate,box-shadow] duration-(--nt-dur-slow) ease-(--nt-ease-in-out) md:w-(--sidebar-w) dark:border-neutral-800 dark:bg-neutral-950 ${open ? "translate-x-0 max-md:shadow-2xl" : "translate-x-[calc(-100%*var(--nt-dir))]"} ${desktop}`}
        >
          <button
            onClick={toggle}
            title={`${collapsed ? t("sidebar.dock") : t("sidebar.collapse")} (${toggleKeys()})`}
            aria-label={collapsed ? t("sidebar.dock") : t("sidebar.collapse")}
            data-sidebar-toggle
            className="absolute top-3.25 end-2 z-10 hidden size-7 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-200 md:flex touch:top-1.75 touch:size-10 dark:hover:bg-neutral-800"
          >
            {collapsed ? (
              <ChevronsRight size={18} />
            ) : (
              <ChevronsLeft size={18} />
            )}
          </button>
          {sidebar}
          {/* The edge, to resize or put away (wide screens). */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={t("sidebar.resize")}
            aria-valuemin={MIN_WIDTH}
            aria-valuemax={MAX_WIDTH}
            aria-valuenow={width}
            tabIndex={0}
            title={`${collapsed ? t("sidebar.edgeDock") : t("sidebar.edgeClose", { keys: toggleKeys() })}\n${t("sidebar.edgeResize")}`}
            onPointerDown={onHandleDown}
            onKeyDown={onHandleKey}
            data-sidebar-resize
            className="group/edge absolute top-0 -end-1.5 bottom-0 z-20 hidden w-3 cursor-col-resize outline-none md:block"
          >
            <div
              className={`mx-auto h-full w-0.5 transition-colors ${resizing ? "bg-blue-500/70" : "bg-transparent group-hover/edge:bg-neutral-300 group-focus-visible/edge:bg-blue-500/70 dark:group-hover/edge:bg-neutral-700"}`}
            />
          </div>
        </aside>
        <div
          className={`hidden shrink-0 md:block print:hidden ${resizing ? "" : "transition-[width] duration-(--nt-dur-slow) ease-(--nt-ease-in-out)"} ${collapsed ? "w-0" : "w-(--sidebar-w)"}`}
          aria-hidden
        />
        <div ref={content} className="flex min-w-0 flex-1 flex-col print:block">
          {top}
          <main ref={main} className="min-h-0 min-w-0 flex-1 overflow-y-auto print:overflow-visible">
            {children}
          </main>
        </div>
      </div>
    </SidebarContext.Provider>
  );
}

/**
 * Opens the sidebar: the drawer on phones; on wide screens, shown only when the sidebar is put away. It stands in the corner of the
 * window then: in the tab bar (`inTabBar`) while that is on, and in the head of what is shown otherwise.
 */
export function MenuButton({ className = "", inTabBar = false }: { className?: string; inTabBar?: boolean }) {
  const ctx = useContext(SidebarContext);
  const { enabled } = useTabs();
  if (!ctx) return null;
  const onWide = ctx.collapsed && (inTabBar || !(ctx.tabBar && enabled));
  return (
    <button
      onClick={() =>
        window.matchMedia?.("(min-width: 768px)").matches
          ? ctx.toggle()
          : ctx.open()
      }
      onMouseEnter={() => ctx.collapsed && ctx.peek(true)}
      onMouseLeave={() => ctx.collapsed && ctx.peek(false)}
      aria-label={t("sidebar.open")}
      title={onWide ? `${t("sidebar.dock")} (${toggleKeys()})` : undefined}
      data-menu-button
      className={`-ms-1 rounded-md p-2 text-neutral-600 hover:bg-neutral-100 md:touch:-my-0.5 md:touch:p-2.5 dark:text-neutral-300 dark:hover:bg-neutral-800 ${onWide ? "" : "md:hidden"} ${className}`}
    >
      <Menu size={20} />
    </button>
  );
}

/**
 * Top bar of the pages that have no header of their own, shown on phones. `over`: it lies over a page of text, whose headings
 * a jump leads to (a public page).
 */
export function MobileBar({ over = false, children }: { over?: boolean; children?: ReactNode }) {
  const bar = useRef<HTMLElement>(null);
  usePageHeader(bar, over);
  // Also on wide screens while the sidebar is put away, for its menu button.
  const collapsed = useContext(SidebarContext)?.collapsed;
  return (
    <header
      ref={bar}
      className={`sticky top-0 z-30 flex items-center gap-1 border-b border-neutral-200 bg-white/95 px-3 py-1.5 backdrop-blur dark:border-neutral-800 dark:bg-neutral-900/95 ${collapsed ? "md:border-b-0" : "md:hidden"}`}
    >
      <MenuButton />
      <span className="flex-1" />
      {children}
    </header>
  );
}
