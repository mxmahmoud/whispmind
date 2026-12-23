import { useEffect, useRef, useState, type KeyboardEvent, type MutableRefObject } from "react";
import { createPortal } from "react-dom";
import { AlignLeft, Bell, Clock, Database, Globe, Plus, Sun, type LucideIcon } from "lucide-react";
import { t, type MessageKey } from "@whispmind/shared";
import { menuStep } from "../components/ReminderDialog";
import { Button } from "../components/ui";
import { Popover } from "../database/Popover";
import { focusIsLost } from "../lib/dialogFocus";
import { keepPage } from "../lib/leaving";
import { useIsMobile } from "../lib/mobile";
import { useSession } from "../lib/session";
import { useOffers, type Offers } from "./offers";
import { Overlay, useOverlayClose, type OverlayHandle } from "./Overlay";
import { ROUTINE_STARTER_IDS, shownStarters, STARTER_NEEDS, starterLabel, type RoutineStarterId } from "./starters";
import { andList } from "./summary";

const ICONS: Record<RoutineStarterId, LucideIcon> = {
  times: Clock,
  remind: Bell,
  added: Database,
  weekly: Plus,
  rain: Sun,
  web: Globe,
  summary: AlignLeft,
};

const NOTHING_ALLOWED: Offers = { ai: false, web: false, weather: false };

/** What an administrator can allow, by what a routine needs. */
const NAMES = { ai: "routine.home.more.ai", web: "routine.home.more.web", weather: "routine.home.more.weather" } as const satisfies Record<string, MessageKey>;
type Missing = keyof typeof NAMES;

/**
 * The starters this person is offered. While the server hasn't said what it offers, only those that need nothing, so
 * that nothing is offered and then taken back; `missing` is what is known to be off that the others need. A guest has
 * only fixed steps that add a row.
 */
export function startersFor(offers: Offers | undefined, guest: boolean) {
  const ids: RoutineStarterId[] = guest ? ["weekly"] : shownStarters(offers ?? NOTHING_ALLOWED);
  const missing = new Set<Missing>();
  if (!guest && offers)
    for (const id of ROUTINE_STARTER_IDS) {
      const needs = STARTER_NEEDS[id];
      if (!needs || ids.includes(id)) continue;
      // Without AI the web isn't named: it is AI that would search it.
      missing.add(needs !== "ai+web" ? needs : offers.ai ? "web" : "ai");
    }
  return { starters: ids.map((id) => ({ id, icon: ICONS[id] })), missing: (Object.keys(NAMES) as Missing[]).filter((name) => missing.has(name)) };
}

/** The line about the starters that are left out: only what is off is named. */
export const moreStarters = (missing: readonly Missing[]) => t("routine.home.moreStarters", { what: andList(missing.map((name) => t(NAMES[name]))) });

const row =
  "flex min-h-11 w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm outline-none hover:bg-neutral-100 focus-visible:bg-neutral-100 dark:hover:bg-neutral-800 dark:focus-visible:bg-neutral-800";
const note = "px-3 py-2 text-xs text-neutral-500 dark:text-neutral-400";

/** The starters, "Start from scratch" and where pages that repeat are set up. `menu`: drawn in a menu of its own. */
export function NewRoutineChooser({ onChoose, menu = false }: { onChoose: (starter?: string) => void; menu?: boolean }) {
  const guest = useSession().user?.role === "guest";
  const { starters, missing } = startersFor(useOffers(), guest);
  const item = menu ? { role: "menuitem", tabIndex: -1 } : {};
  return (
    <div data-routine-chooser>
      {starters.map((s) => (
        <button key={s.id} type="button" {...item} className={row} data-routine-starter={s.id} onClick={() => onChoose(s.id)}>
          <s.icon size={16} className="shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">{starterLabel(s.id)}</span>
        </button>
      ))}
      <div className="my-1 border-t border-neutral-200 dark:border-neutral-800" role={menu ? "separator" : undefined} />
      <button type="button" {...item} className={row} data-routine-scratch onClick={() => onChoose()}>
        {t("routine.home.scratch")}
      </button>
      <p className={note}>{t("routine.home.repeatHint", { button: t("recurrence.button") })}</p>
      {missing.length > 0 && (
        <p className={note} data-routine-more>
          {moreStarters(missing)}
        </p>
      )}
    </div>
  );
}

/** The chooser as a menu under its button: the focus goes to the first entry and the arrows move it. */
function ChooserMenu({ anchor, onClose, onChoose }: { anchor: HTMLElement; onClose: () => void; onChoose: (starter?: string) => void }) {
  const menu = useRef<HTMLDivElement>(null);
  const entries = () => [...(menu.current?.querySelectorAll<HTMLElement>("[role='menuitem']") ?? [])];
  useEffect(() => {
    entries()[0]?.focus({ preventScroll: true });
    return () => {
      if (focusIsLost()) anchor.focus({ preventScroll: true });
    };
  }, [anchor]);
  // The browser's Back closes the choices alone, as on a phone: the step it took is taken forward again.
  const latest = useRef(onClose);
  latest.current = onClose;
  useEffect(() => {
    /** The router numbers its entries. */
    const here: unknown = window.history?.state?.idx;
    let closed = false;
    return keepPage({
      moved: () => {
        if (closed) return false;
        closed = true;
        latest.current();
        // Forward leads to what was open before: the app goes there.
        if (window.history.state?.idx > Number(here)) return false;
        window.history.go(1);
        return true;
      },
    });
  }, []);
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Tab") {
      // The menu is drawn at the end of the page: Tab closes it and goes on from the button.
      anchor.focus({ preventScroll: true });
      return onClose();
    }
    const list = entries();
    const to = menuStep(e.key, list.indexOf(document.activeElement as HTMLElement), list.length);
    if (to === null) return;
    e.preventDefault();
    list[to]?.focus();
  };
  return (
    <Popover anchor={anchor} onClose={onClose} width={420} align="end">
      <div ref={menu} role="menu" aria-label={t("routine.home.new")} onKeyDown={keys}>
        <NewRoutineChooser menu onChoose={onChoose} />
      </div>
    </Popover>
  );
}

function Cancel({ onClose }: { onClose: () => void }) {
  const close = useOverlayClose(onClose);
  return (
    <Button type="button" variant="ghost" onClick={close}>
      {t("common.cancel")}
    </Button>
  );
}

/**
 * The chooser on a phone, over the whole screen. Back closes it, and a choice leaves it before the page moves on, so
 * that the browser's history holds no trace of it.
 */
function ChooserSheet({ onClose, onChoose }: { onClose: () => void; onChoose: (starter?: string) => void }) {
  const handle = useRef<OverlayHandle | null>(null);
  return createPortal(
    <Overlay
      title={t("routine.home.new")}
      handle={handle}
      onClose={onClose}
      bar={<h2 className="text-base font-semibold">{t("routine.home.new")}</h2>}
      footer={<Cancel onClose={onClose} />}
    >
      <NewRoutineChooser
        onChoose={(starter) =>
          handle.current?.close(() => {
            onClose();
            onChoose(starter);
          })
        }
      />
    </Overlay>,
    document.body,
  );
}

/** "New routine": a menu of the ways to begin, on a phone a sheet. */
export function NewRoutineButton({
  onOpen,
  choosing,
}: {
  onOpen: (id: "new", starter?: string) => void;
  /** Kept true while the menu or the sheet is up, for what must not move the page from under it. */
  choosing?: MutableRefObject<boolean>;
}) {
  const phone = useIsMobile();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  if (choosing) choosing.current = !!anchor;
  const close = () => setAnchor(null);
  const choose = (starter?: string) => onOpen("new", starter);
  return (
    <>
      <Button
        type="button"
        className="min-h-11"
        aria-haspopup={phone ? "dialog" : "menu"}
        aria-expanded={!!anchor}
        onClick={(e) => {
          // Read now: the event has let go of its element by the time the state is set.
          const button = e.currentTarget;
          setAnchor((open) => (open ? null : button));
        }}
        data-routine-new
      >
        <Plus size={16} aria-hidden /> {t("routine.home.new")}
      </Button>
      {anchor &&
        (phone ? (
          <ChooserSheet onClose={close} onChoose={choose} />
        ) : (
          <ChooserMenu
            anchor={anchor}
            onClose={close}
            onChoose={(starter) => {
              close();
              choose(starter);
            }}
          />
        ))}
    </>
  );
}
