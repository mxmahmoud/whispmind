import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { MoreHorizontal } from "lucide-react";
import { t } from "@whispmind/shared";
import { menuStep } from "../components/ReminderDialog";
import { Popover } from "../database/Popover";

export interface RoutineMenuItem {
  id: string;
  label: string;
  danger?: boolean;
  run: () => void;
}

/** The "⋯" of a saved routine. Each entry carries data-routine-<id>. */
export function RoutineMenu({ items }: { items: RoutineMenuItem[] }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const menu = useRef<HTMLDivElement>(null);
  const entries = () => [...(menu.current?.querySelectorAll<HTMLElement>("[role='menuitem']") ?? [])];

  useEffect(() => {
    if (anchor) entries()[0]?.focus();
  }, [anchor]);

  /** Back to the button, which a dialog opened by the entry then gives the focus back to. */
  const close = () => {
    anchor?.focus?.({ preventScroll: true });
    setAnchor(null);
  };

  function onKeyDown(e: KeyboardEvent) {
    // The menu is drawn at the end of the page: Tab closes it and goes on from its button.
    if (e.key === "Tab") return close();
    const list = entries();
    const to = menuStep(e.key, list.indexOf(document.activeElement as HTMLElement), list.length);
    if (to === null) return;
    e.preventDefault();
    list[to]?.focus();
  }

  return (
    <>
      <button
        type="button"
        aria-label={t("routine.editor.menu")}
        title={t("routine.editor.menu")}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
        className="-me-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-neutral-600 outline-none hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-neutral-400/60 dark:text-neutral-300 dark:hover:bg-neutral-800"
        data-routine-menu
      >
        <MoreHorizontal size={18} aria-hidden />
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={close} width={230}>
          <div ref={menu} role="menu" aria-label={t("routine.editor.menu")} onKeyDown={onKeyDown}>
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => {
                  close();
                  item.run();
                }}
                className={`flex min-h-11 w-full items-center rounded px-2 text-start outline-none hover:bg-neutral-100 focus-visible:bg-neutral-100 md:min-h-8 dark:hover:bg-neutral-800 dark:focus-visible:bg-neutral-800 ${
                  item.danger ? "text-red-600 dark:text-red-400" : ""
                }`}
                {...{ [`data-routine-${item.id}`]: true }}
              >
                {item.label}
              </button>
            ))}
          </div>
        </Popover>
      )}
    </>
  );
}
