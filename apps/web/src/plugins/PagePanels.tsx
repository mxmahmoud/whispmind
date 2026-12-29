import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { ChevronsLeft, ChevronsRight, Maximize2, Minimize2, X } from "lucide-react";
import { t } from "@whispmind/shared";
import { pagePanels } from "./registry";
import { showAlert } from "../lib/confirm";
import { forInputMethod } from "../lib/focus";
import { anchoredPage, askForPanel, availablePanels, panelContext, useAskedPanel, type HostPage } from "./hostPages";
import { escapeStep, initialSize, restingSize, saveSize, savedSize, toggleFull, toggleWide, type PanelSizeState } from "./panelSize";

type Panels = ReturnType<typeof pagePanels>;
const NONE: readonly string[] = [];

/** A panel kept open when the page it was open beside is left, for this long (a page loads, a row opens…). */
const GAP = 3000;

/** How long a panel that an address asks for may take to be there, should the plugins not come: each asks the server whether it is set up. */
const ASKED = 10_000;

const keeps = (all: Panels, id: string | null) => !!id && !!all.find((p) => p.id === id)?.panel.keepOpen?.();

// On a phone every size takes the whole screen, clear of the notch and the home bar: a sheet that left a strip of the page
// showing left the conversation too little room, above all with the keyboard up.
const PHONE = "max-md:inset-0 max-md:h-dvh max-md:pt-[env(safe-area-inset-top)] max-md:pb-[env(safe-area-inset-bottom)]";

/** Where `PHONE` above applies (`max-md`): the panel then covers every page. */
const COVERS = "(max-width: 767px)";

// Where the panel sits, by size.
const BOX: Record<PanelSizeState["size"], string> = {
  compact: `${PHONE} md:right-5 md:bottom-5 md:h-[min(640px,calc(100dvh-6rem))] md:w-[400px] md:rounded-xl md:border`,
  wide: `${PHONE} md:top-5 md:right-5 md:bottom-5 md:w-[min(720px,calc(100vw-2.5rem))] md:rounded-xl md:border`,
  full: "inset-0 h-dvh pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] md:inset-6 md:h-auto md:rounded-xl md:border md:pt-0 md:pb-0",
};

// The layer of the buttons and the panel: above a row opened in a peek, but never above the page's comments, which open
// in the same corner. The comments take the buttons' place, and come in front of a panel that was open before them. The
// buttons are only raised for a peek: otherwise they stay under the backdrop of the sidebar on a phone.
const BUTTONS_LAYER = "z-30 [body:has([data-row-peek])_&]:z-40 [body:has([data-comments-panel])_&]:hidden";
const PANEL_LAYER = "z-40 [body:has([data-comments-panel])_&]:z-30";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Round buttons at the bottom right of the screen, one per plugin page panel (the AI assistant's chat…), and the panel
 * the open one shows beside the page: a column on wide screens, the whole screen on phones. Panels that are
 * `resizable` can grow wider, or fill the window (then it is a dialog, which keeps the focus to itself).
 *
 * They sit above a row opened in a peek (its layer, later in the page) and are marked `data-peek-keep`, so a click on
 * them or in the panel does not close the peek. A panel that is about one page stays open when a row is opened over
 * that page; it closes when the page it was opened beside is gone.
 *
 * On a phone it covers the page, so it closes when a click in it opens one (a cited page, a source of a run). A part
 * of a panel marked `data-panel-stays` takes the panel along instead (a conversation chosen from the history).
 */
export function PagePanels({
  all,
  unknown = NONE,
  complete = false,
  host,
  pages,
  touch,
}: {
  all: Panels;
  /** Those that may be there, whose plugin hasn't heard from its server yet. */
  unknown?: readonly string[];
  /** The plugins are loaded: a panel that isn't there now won't come. */
  complete?: boolean;
  host: HostPage | null;
  pages: HostPage[];
  touch: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  // The page it was opened beside (null if there was none).
  const [anchor, setAnchor] = useState<string | null>(null);
  const [size, setSize] = useState<PanelSizeState>(() => initialSize(undefined));
  const aside = useRef<HTMLElement>(null);
  const allNow = useRef(all);
  allNow.current = all;
  const pagesNow = useRef({ pages, anchor });
  pagesNow.current = { pages, anchor };

  // A panel that is about one page stays beside it when a row is opened over it (it is still that page's panel); one
  // that follows the person from page to page is beside the page on top.
  const bound = open && !keeps(all, open) ? anchoredPage(pages, anchor) : null;
  const view = bound ?? host;
  const panels = availablePanels(all, view);
  const current = panels.find((p) => p.id === open);

  // The page it is about is gone (another page was opened, or the row it was opened beside closed): the panel closes,
  // because what it said was about that page, unless it isn't about one page. On a desktop, one that stays open in full
  // size (a chat about everything, whose source was opened) would hide the page: it goes back to the size before. On a
  // phone that would uncover nothing: see `makeWay`.
  const pageIds = pages.map((p) => p.pageId).join("\n");
  useEffect(() => {
    setOpen((id) => (keeps(allNow.current, id) || anchoredPage(pagesNow.current.pages, pagesNow.current.anchor) ? id : null));
    setSize((s) => (s.size === "full" ? toggleFull(s) : s));
  }, [pageIds]);
  // A panel that stays open is hidden while no page is there (the next one is loading); it goes if none comes.
  const shown = !!current;
  useEffect(() => {
    if (!open || shown) return;
    const timer = window.setTimeout(() => setOpen((id) => (id === open ? null : id)), GAP);
    return () => window.clearTimeout(timer);
  }, [open, shown]);

  const openPanel = (id: string) => {
    setSize(initialSize(savedSize(id)));
    setAnchor(host?.pageId ?? null);
    setOpen(id);
  };
  // One that an address asks for ("/?panel=assistant") opens with the page beside which it stays: before, it would close as
  // soon as that page comes. On a screen without a page it opens after a moment.
  const asked = useAskedPanel();
  const [there, beside] = [panels.some((p) => p.id === asked), !!host];
  useEffect(() => {
    if (!asked) return;
    const answer = () => {
      askForPanel(null);
      if (there) openPanel(asked);
      else if (asked === "assistant") void showAlert(t(unknown.includes(asked) ? "panel.assistantAway" : "panel.noAssistant"));
    };
    const timer = window.setTimeout(answer, there ? (beside ? 0 : GAP) : complete ? 0 : ASKED);
    return () => window.clearTimeout(timer);
    // `openPanel` and `unknown` are read when the time has come; the first sets the same whenever that is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked, there, beside, complete]);
  /** Closes it; when the person did (a click, Escape), the focus goes back to the round button it came from. */
  const closePanel = (byPerson = true) => {
    const id = open;
    setOpen(null);
    if (byPerson && id) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-page-panel="${CSS.escape(id)}"]`)?.focus());
  };
  const resize = (next: PanelSizeState) => {
    setSize(next);
    if (open) saveSize(open, restingSize(next));
  };
  // Listens for the page a click opens: the handlers of what was clicked move there at once, or not at all.
  const makeWay = (e: ReactMouseEvent) => {
    if ((e.target as Element).closest("[data-panel-stays]") || !window.matchMedia?.(COVERS).matches) return;
    const close = () => closePanel(false);
    window.addEventListener("popstate", close, { once: true });
    window.setTimeout(() => window.removeEventListener("popstate", close));
  };
  const escape = () => {
    const step = escapeStep(size);
    if (step.close) closePanel();
    else resize(step.state);
  };

  const full = size.size === "full" && !!current;
  // A dialog in full size: the focus goes in, and Escape works wherever it is.
  useEffect(() => {
    if (!full) return;
    if (!aside.current?.contains(document.activeElement)) aside.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || aside.current?.contains(e.target as Node)) return;
      e.preventDefault();
      escape();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // `escape` is read when the key is pressed, after the state it reads has changed with this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full, size]);

  // On a phone, the editing bar takes the bottom of the screen while typing: the buttons step aside.
  const hidden = touch && !!host?.canEdit && host.typing;
  if (!panels.length) return null;

  const ctx = current ? panelContext(current.panel.scope, view, () => closePanel()) : null;

  return (
    <>
      {!current && !hidden && (
        <div data-peek-keep className={`fixed right-5 bottom-5 flex flex-col gap-2 pb-[env(safe-area-inset-bottom)] print:hidden ${BUTTONS_LAYER}`}>
          {panels.map(({ id, panel }) => {
            const news = panel.badge?.() ?? false;
            const label = news ? t(news === "working" ? "panel.working" : "panel.news", { label: panel.label }) : panel.label;
            return (
              <button
                key={id}
                type="button"
                title={label}
                aria-label={label}
                data-page-panel={id}
                onClick={() => openPanel(id)}
                className="relative flex h-12 w-12 items-center justify-center rounded-full border border-neutral-200 bg-white text-xl shadow-lg transition hover:scale-105 hover:shadow-xl motion-reduce:transition-none motion-reduce:hover:scale-100 dark:border-neutral-700 dark:bg-neutral-800"
              >
                {panel.icon ?? "🧩"}
                {news && <span aria-hidden="true" data-panel-badge className="absolute top-0 right-0 h-3.5 w-3.5 rounded-full bg-red-500 ring-2 ring-white dark:ring-neutral-800" />}
              </button>
            );
          })}
        </div>
      )}
      {current && ctx && (
        <>
          {full && <div aria-hidden="true" data-peek-keep className="fixed inset-0 z-40 bg-black/40 print:hidden" onMouseDown={() => escape()} />}
          <aside
            ref={aside}
            // In full size it is a dialog: the rest of the page is out of reach, and Tab stays inside.
            role={full ? "dialog" : "complementary"}
            aria-modal={full || undefined}
            aria-label={current.panel.label}
            tabIndex={-1}
            onClickCapture={makeWay}
            onKeyDown={(e) => {
              // The one that drops an input method's word in a field of the panel leaves it open.
              if (forInputMethod(e.nativeEvent)) return;
              if (e.key === "Escape") {
                e.stopPropagation();
                escape();
              } else if (e.key === "Tab" && full) {
                const items = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
                const first = items[0];
                const last = items[items.length - 1];
                if (!first || !last) {
                  e.preventDefault();
                  e.currentTarget.focus();
                } else if (e.shiftKey && (document.activeElement === first || document.activeElement === e.currentTarget)) {
                  e.preventDefault();
                  last.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                  e.preventDefault();
                  first.focus();
                }
              }
            }}
            data-panel-size={size.size}
            data-peek-keep
            className={`nt-dialog fixed flex flex-col overflow-hidden border-neutral-200 bg-white shadow-2xl outline-none dark:border-neutral-700 dark:bg-neutral-900 print:hidden ${full ? "z-40" : PANEL_LAYER} ${BOX[size.size]}`}
          >
            <div className="flex items-center gap-1 border-b border-neutral-200 px-4 py-2.5 max-md:py-1 max-md:pr-2 dark:border-neutral-800" data-panel-head>
              <span className="text-lg">{current.panel.icon}</span>
              <span className="mr-auto flex-1 truncate pl-1 font-semibold">{current.panel.label}</span>
              {current.panel.resizable && (
                <>
                  {/* On a phone the panel is one size already: only full size, the dialog, is a choice. */}
                  <HeaderButton label={t("panel.wide")} pressed={size.size === "wide"} onClick={() => resize(toggleWide(size))} className="max-md:hidden" data-panel-wide>
                    {size.size === "wide" ? <ChevronsRight size={18} /> : <ChevronsLeft size={18} />}
                  </HeaderButton>
                  <HeaderButton label={t("panel.full")} pressed={full} onClick={() => resize(toggleFull(size))} data-panel-full>
                    {full ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
                  </HeaderButton>
                </>
              )}
              <HeaderButton label={t("common.close")} onClick={() => closePanel()}>
                <X size={18} />
              </HeaderButton>
            </div>
            <div className="min-h-0 flex-1">{(current.panel.render as (c: unknown) => ReactNode)(ctx)}</div>
          </aside>
        </>
      )}
    </>
  );
}

function HeaderButton({
  label,
  pressed,
  onClick,
  className = "",
  children,
  ...rest
}: { label: string; pressed?: boolean; onClick: () => void; className?: string; children: ReactNode } & Record<`data-${string}`, boolean | undefined>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      {...rest}
      // A finger needs 44 px; the icon stays in the middle of it.
      className={`rounded p-1 max-md:h-11 max-md:w-11 max-md:[&>svg]:mx-auto touch:h-11 touch:w-11 touch:[&>svg]:mx-auto text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 ${pressed ? "bg-neutral-100 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200" : ""} ${className}`}
    >
      {children}
    </button>
  );
}
