import { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { t } from "@whispmind/shared";
import { Button, useClosing } from "../components/ui";

/** The question on screen, if any: one at a time, as with the browser's own dialog. */
let asking: HTMLElement | null = null;

/**
 * Asks the user to confirm, in a dialog of the app's own. Resolves true on "Confirm", false on Cancel,
 * Escape or a click beside it.
 *
 * Instead of window.confirm(): the macOS desktop app (WKWebView) shows no native dialog at all,
 * window.confirm() there returns false at once and the action never happens.
 *
 * Unlike window.confirm(), the answer comes later: what the caller does with the event that asked (preventDefault)
 * is done before asking. Asked while another question is on screen (a shortcut pressed again), it answers false at
 * once. Once answered, the focus goes back where it was.
 */
export function askConfirm(message: string, options: { confirmLabel?: string; danger?: boolean } = {}): Promise<boolean> {
  if (asking?.isConnected) return Promise.resolve(false);
  const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  return new Promise((resolve) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    asking = host;
    const root = createRoot(host);
    let answered = false;
    const answer = (ok: boolean) => {
      if (answered) return;
      answered = true;
      if (asking === host) asking = null;
      if (focused?.isConnected) focused.focus({ preventScroll: true });
      resolve(ok);
    };
    const remove = () => {
      root.unmount();
      host.remove();
    };
    root.render(<ConfirmDialog message={message} {...options} onAnswer={answer} onClosed={remove} />);
  });
}

/**
 * A press this soon after the dialog opened ends a double click on what asked, whose second click lands on the dialog:
 * it is not an answer, on the backdrop nor on a button (the confirm button above all).
 */
const SETTLE_MS = 400;

/** Whether a press at `pressedAt` on a dialog shown at `shownAt` (both from performance.now()) can answer it. */
export const settled = (shownAt: number, pressedAt: number) => pressedAt - shownAt >= SETTLE_MS;

function ConfirmDialog({
  message,
  confirmLabel = t("common.confirm"),
  danger,
  onAnswer,
  onClosed,
}: {
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onAnswer: (ok: boolean) => void;
  onClosed: () => void;
}) {
  const { closing, close } = useClosing(onClosed);
  const ok = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const shownAt = useRef(performance.now());
  /** The last press in the dialog came too soon to answer it (see SETTLE_MS). */
  const early = useRef(false);
  const reply = (yes: boolean) => {
    onAnswer(yes);
    close();
  };
  // A click of the mouse or a tap (detail > 0) after such a press is not an answer; Enter and Space (detail 0) are.
  const clicked = (yes: boolean) => (e: React.MouseEvent) => {
    if (e.detail > 0 && early.current) return;
    reply(yes);
  };
  const replyRef = useRef(reply);
  replyRef.current = reply;

  useEffect(() => {
    // The confirm button has the focus: Enter confirms, as with the browser's own dialog.
    ok.current?.focus();
    // Escape cancels this dialog only, not the menu or the dialog it was opened from.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      replyRef.current(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  return (
    <div
      className="nt-backdrop fixed inset-0 z-[60] flex items-start justify-center bg-black/30 p-4 pt-[20vh]"
      data-closing={closing || undefined}
      // A click here is not "outside" for the menu it was opened from: that menu stays until the answer.
      onMouseDown={(e) => {
        e.stopPropagation();
        early.current = !settled(shownAt.current, performance.now());
        if (e.target === e.currentTarget && !early.current) reply(false);
      }}
      // Keys typed here don't reach the shortcuts of the page behind (a drawing's undo, a menu's Delete…).
      onKeyDown={(e) => {
        e.stopPropagation();
        // Enter held down since it asked (on a menu entry, say) repeats: that is not an answer either.
        if (e.key === "Enter" && e.repeat) e.preventDefault();
        // Tab goes from one button to the other, never to the page behind.
        if (e.key === "Tab") {
          e.preventDefault();
          (document.activeElement === ok.current ? cancel : ok).current?.focus();
        }
      }}
      data-confirm-dialog
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-describedby="nt-confirm-message"
        // Focusable, so that a click on the message keeps the focus, and the keys, in the dialog.
        tabIndex={-1}
        className="nt-dialog w-full max-w-sm rounded-xl border border-neutral-200 bg-white p-5 text-sm shadow-xl outline-none dark:border-neutral-800 dark:bg-neutral-900"
      >
        <p id="nt-confirm-message" className="whitespace-pre-line text-neutral-800 dark:text-neutral-200">
          {message}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button ref={cancel} type="button" variant="ghost" onClick={clicked(false)} data-confirm-cancel>
            {t("common.cancel")}
          </Button>
          <Button
            ref={ok}
            type="button"
            // Important: over the primary button's own colours, dark mode's included.
            className={danger ? "bg-red-600! text-white! hover:bg-red-700!" : ""}
            onClick={clicked(true)}
            data-confirm
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
