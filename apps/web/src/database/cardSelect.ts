import { useEffect, useRef, type DragEvent, type MouseEvent, type PointerEvent } from "react";
import { TAP_SLOP_PX } from "../editor/tap";

/** The rows ticked in a view, and what is done with them. */
export interface RowSelection {
  selected: ReadonlySet<string>;
  set: (selected: Set<string>) => void;
  /** Moves them to the trash, after a question. */
  remove: () => void;
  /** Opens what changes a column of them, beside the button; turned off without a connection. */
  edit?: { open: (anchor: HTMLElement) => void; disabled: boolean };
  /** The same for choosing a template for them, where the database has one. */
  template?: { open: (anchor: HTMLElement) => void; disabled: boolean };
}

/** A press held this long ticks a card: a little before the browser's own long press, which takes the finger away for a menu or a drag. */
const HOLD_MS = 450;

export function toggled(selected: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (!next.delete(id)) next.add(id);
  return next;
}

/**
 * Cards of rows that are ticked with a long press; while one is, a tap ticks or unticks another instead of opening it. Gives what
 * each card listens to, nothing where rows can't be ticked.
 */
export function useCardSelect(selection: RowSelection | undefined) {
  const now = useRef(selection);
  now.current = selection;
  const press = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  /** The press ticked the card: the click that ends it does nothing more. */
  const held = useRef(false);
  const stop = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  };
  useEffect(() => stop, []);

  return (id: string) => {
    if (!selection) return {};
    const toggle = () => now.current?.set(toggled(now.current.selected, id));
    return {
      onPointerDown: (e: PointerEvent) => {
        stop();
        held.current = false;
        if (!e.isPrimary || e.button !== 0) return;
        const timer = setTimeout(() => {
          press.current = null;
          held.current = true;
          toggle();
        }, HOLD_MS);
        press.current = { x: e.clientX, y: e.clientY, timer };
      },
      // The finger scrolls the page.
      onPointerMove: (e: PointerEvent) => {
        if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > TAP_SLOP_PX) stop();
      },
      onPointerUp: stop,
      onPointerCancel: stop,
      // Before a link in the card, which would open.
      onClickCapture: (e: MouseEvent) => {
        // A key makes a click too, without a count: it ends no press.
        const endsPress = held.current && e.detail > 0;
        held.current = false;
        if (!endsPress) {
          // The box itself says what it is now.
          if (!now.current?.selected.size || (e.target as Partial<Element>).closest?.("[data-card-select]")) return;
          toggle();
        }
        e.preventDefault();
        e.stopPropagation();
      },
      // No menu for a link or a text under the finger that ticks the card.
      onContextMenu: (e: MouseEvent) => {
        if (press.current || held.current) e.preventDefault();
      },
      // In a page, the block around the view would be dragged by a long press.
      draggable: true,
      onDragStart: (e: DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
      },
    };
  };
}
