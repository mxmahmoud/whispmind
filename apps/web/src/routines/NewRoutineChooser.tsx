import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { AlignLeft, Bell, Clock, Database, Globe, Plus, Sun, type LucideIcon } from "lucide-react";
import { t, type MessageKey } from "@whispmind/shared";
import { menuStep } from "../components/ReminderDialog";
import { Button } from "../components/ui";
import { Popover } from "../database/Popover";
import { focusIsLost } from "../lib/dialogFocus";
import { useIsMobile } from "../lib/mobile";
import { useSession } from "../lib/session";
import { useOffers, type Offers } from "./offers";
import { Overlay, useOverlayClose, type OverlayHandle } from "./Overlay";

/** The ready-made starts; `needs` says what the server must allow for one to be offered. */
const STARTERS: { id: string; icon: LucideIcon; needs?: (offers: Offers) => boolean }[] = [
  { id: "times", icon: Clock },
  { id: "remind", icon: Bell },
  { id: "added", icon: Database },
  { id: "weekly", icon: Plus },
  { id: "rain", icon: Sun, needs: (o) => o.weather },
  { id: "web", icon: Globe, needs: (o) => o.ai && o.web },
  { id: "summary", icon: AlignLeft, needs: (o) => o.ai },
];

/**
 * The starters this person is offered. While the server hasn't said what it offers, only those that need nothing, so
 * that nothing is offered and then taken back; `hidden` once it is known that some are left out. A guest has only fixed
 * steps that add a row.
 */
export function startersFor(offers: Offers | undefined, guest: boolean) {
  if (guest) return { starters: STARTERS.filter((s) => s.id === "weekly"), hidden: false };
  const starters = STARTERS.filter((s) => !s.needs || (offers && s.needs(offers)));
  return { starters, hidden: !!offers && starters.length < STARTERS.length };
}

const row =
  "flex min-h-11 w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm outline-none hover:bg-neutral-100 focus-visible:bg-neutral-100 dark:hover:bg-neutral-800 dark:focus-visible:bg-neutral-800";
const note = "px-3 py-2 text-xs text-neutral-500";

/** The starters, "Start from scratch" and where pages that repeat are set up. `menu`: drawn in a menu of its own. */
export function NewRoutineChooser({ onChoose, menu = false }: { onChoose: (starter?: string) => void; menu?: boolean }) {
  const guest = useSession().user?.role === "guest";
  const { starters, hidden } = startersFor(useOffers(), guest);
  const item = menu ? { role: "menuitem", tabIndex: -1 } : {};
  return (
    <div data-routine-chooser>
      {starters.map((s) => (
        <button key={s.id} type="button" {...item} className={row} data-routine-starter={s.id} onClick={() => onChoose(s.id)}>
          <s.icon size={16} className="shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">{t(`routine.starter.${s.id}` as MessageKey)}</span>
        </button>
      ))}
      <div className="my-1 border-t border-neutral-200 dark:border-neutral-800" role={menu ? "separator" : undefined} />
      <button type="button" {...item} className={row} data-routine-scratch onClick={() => onChoose()}>
        {t("routine.home.scratch")}
      </button>
      <p className={note}>{t("routine.home.repeatHint", { button: t("recurrence.button") })}</p>
      {hidden && <p className={note}>{t("routine.home.moreStarters")}</p>}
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
    <Popover anchor={anchor} onClose={onClose} width={420}>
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
export function NewRoutineButton({ onOpen }: { onOpen: (id: "new", starter?: string) => void }) {
  const phone = useIsMobile();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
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
