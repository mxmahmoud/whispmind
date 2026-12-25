import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { Modal } from "../components/ui";
import "./sheet.css";

const NARROW = "(max-width: 767px)";

/** A phone-sized screen. False where there is no window to ask (rendering to text). */
export function useNarrow(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(NARROW);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia(NARROW).matches,
    () => false,
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/** Where the focus was when something opened, to give it back when it goes. */
function useFocusReturn() {
  const [from] = useState(() => (typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null)));
  useEffect(
    () => () => {
      // After the dialog has left the page, and only if the focus went with it.
      window.setTimeout(() => {
        if (from?.isConnected && (!document.activeElement || document.activeElement === document.body)) from.focus();
      });
    },
    [from],
  );
}

/**
 * The app's dialog for AI runs, the whole screen on a phone. Its content scrolls, and `footer` (its buttons) stays in
 * sight below it. Drawn where it is used (no portal), so that it stays inside a full-size panel, which keeps the focus
 * to itself; Escape and Tab are dealt with here and go no further.
 */
export function Sheet({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useFocusReturn();
  // The dialog's own animated close.
  const close = useRef<(() => void) | null>(null);

  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      (close.current ?? onClose)();
    } else if (e.key === "Tab") {
      e.stopPropagation();
      const items = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      const [first, last] = [items[0], items[items.length - 1]];
      const at = document.activeElement;
      if (!first || !last) e.preventDefault();
      else if (e.shiftKey && (at === first || !items.includes(at as HTMLElement))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && at === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  return (
    // A click in it must not close a row opened in a peek behind it. It takes the focus of a click on a part of the
    // dialog that takes none, so that the keys still come here.
    <div data-peek-keep tabIndex={-1} onKeyDown={keys} className="outline-none">
      <Modal title={title} onClose={onClose} wide={wide} closeRef={close}>
        <SheetBody room={footer ? "max-h-[max(8rem,calc(80vh-9rem))]" : "max-h-[70vh]"}>{children}</SheetBody>
        {footer && <div className="mt-3 flex shrink-0 flex-wrap justify-end gap-2 border-t border-neutral-200 pt-3 touch:[&>button]:min-h-11 dark:border-neutral-800">{footer}</div>}
      </Modal>
    </div>
  );
}

/** `room`: the most of the window's height it takes, so that the dialog fits in it with its title and buttons. */
function SheetBody({ room, children }: { room: string; children: ReactNode }) {
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (body.current && !body.current.contains(document.activeElement)) body.current.focus();
  }, []);
  return (
    <div ref={body} data-ai-sheet tabIndex={-1} className={`${room} overflow-y-auto outline-none`}>
      {children}
    </div>
  );
}
