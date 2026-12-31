import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import type { DatabaseProperty } from "@whispmind/shared";
import { panelLeft, panelTop } from "./Popover";
import { dirFor, isRtl } from "../lib/direction";

/** How long the mouse rests on a column's name before the note shows, and how long it stays, to go into it. So it is at a help sign. */
export const REST_MS = 400;
export const LEAVE_MS = 150;

/**
 * What a column is for (its description), shown beside its name: when the mouse rests there, when the keyboard's focus comes,
 * and at a press or a tap where that does nothing else (`toggle`). `on(prop)` goes on the element with the name, `note` anywhere
 * around it. `off`: not now, as a menu is open there.
 */
export function useColumnNote(off = false) {
  const [shown, setShown] = useState<{ prop: DatabaseProperty; anchor: HTMLElement } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const wait = (ms: number, then: () => void) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(then, ms);
  };
  const hide = () => {
    clearTimeout(timer.current);
    setShown(null);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  const on = (prop: DatabaseProperty) =>
    prop.config.description
      ? {
          onPointerEnter: (e: PointerEvent<HTMLElement>) => {
            const anchor = e.currentTarget;
            // A finger has no way to rest on it: it comes and goes with each tap.
            if (e.pointerType !== "touch") wait(REST_MS, () => setShown({ prop, anchor }));
          },
          onPointerLeave: (e: PointerEvent) => e.pointerType !== "touch" && wait(LEAVE_MS, () => setShown(null)),
          onFocus: (e: FocusEvent<HTMLElement>) => (e.target as HTMLElement).matches(":focus-visible") && setShown({ prop, anchor: e.currentTarget }),
          onBlur: hide,
        }
      : {};
  const toggle = (prop: DatabaseProperty, anchor: HTMLElement) => {
    clearTimeout(timer.current);
    setShown((now) => (now?.prop.id === prop.id || !prop.config.description ? null : { prop, anchor }));
  };
  const note = shown && !off && (
    <Note key={shown.prop.id} prop={shown.prop} anchor={shown.anchor} onEnter={() => clearTimeout(timer.current)} onLeave={hide} onGone={() => setShown(null)} />
  );
  return { on, toggle, hide, note };
}

function Note({ prop, anchor, onEnter, onLeave, onGone }: { prop: DatabaseProperty; anchor: HTMLElement; onEnter: () => void; onLeave: () => void; onGone: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const gone = useRef(onGone);
  gone.current = onGone;
  /** Beside the name, wherever that is; false once it is out of sight. */
  const place = useCallback(() => {
    const el = box.current;
    const r = anchor.getBoundingClientRect();
    if (!el || r.bottom < 0 || r.right < 0 || r.top > window.innerHeight || r.left > window.innerWidth) return false;
    el.style.top = `${panelTop(r, el.offsetHeight, window.innerHeight)}px`;
    el.style.left = `${panelLeft(r, el.offsetWidth, window.innerWidth, "start", isRtl())}px`;
    return true;
  }, [anchor]);
  useLayoutEffect(() => void place());
  useEffect(() => {
    // It goes along: the keyboard's focus scrolls the table to the column it comes to.
    const onScroll = (e: Event) => !box.current?.contains(e.target as Node) && !place() && gone.current();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && gone.current();
    const onDown = (e: Event) => !box.current?.contains(e.target as Node) && !anchor.contains(e.target as Node) && gone.current();
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [anchor, place]);
  return createPortal(
    // Said to a screen reader by the element with the name (aria-description). A press in it closes no panel beside.
    <div
      ref={box}
      role="tooltip"
      aria-hidden
      data-column-note
      data-peek-keep
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
      className="nt-fade fixed z-50 max-h-60 max-w-[min(20rem,calc(100vw-16px))] overflow-y-auto rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-700 shadow-lg [overflow-wrap:anywhere] dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
    >
      <p className="font-medium"><bdi>{prop.name}</bdi></p>
      <p dir={dirFor(prop.config.description)} className="whitespace-pre-wrap">{prop.config.description}</p>
    </div>,
    document.body,
  );
}
