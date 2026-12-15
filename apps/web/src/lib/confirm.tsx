import { useEffect, useId, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Editor } from "@tiptap/core";
import { t } from "@whispmind/shared";
import { Button, useClosing } from "../components/ui";

// The app's own dialogs, used instead of the browser's confirm(), alert() and prompt(): the macOS desktop app
// (WKWebView) shows none of them. There confirm() answers false at once, alert() shows nothing and prompt() answers
// null, so the action never happened, the error message was lost, the link was never added.
//
// One dialog is on screen at a time; the others wait their turn, in the order they were asked for (see placeDialog).
// Each one opens once the one before it has gone, keeps the keys typed and the focus to itself, and gives the focus
// back where it found it once answered.

/**
 * Asks the user to confirm, in a dialog of the app's own. Resolves true on "Confirm", false on Cancel,
 * Escape or a click beside it.
 *
 * Unlike window.confirm(), the answer comes later: what the caller does with the event that asked (preventDefault)
 * is done before asking. Asked while another question is on screen or waiting (a shortcut pressed again), it answers
 * false at once. Asked while an alert is on screen, it opens once the alert is closed.
 */
export function askConfirm(message: string, options: { confirmLabel?: string; danger?: boolean } = {}): Promise<boolean> {
  return ask({ kind: "confirm", ...options }, message, false, (ok) => ok);
}

/**
 * Shows a message, as plain text with its line breaks, and an OK button, in a dialog of the app's own. Enter, Escape
 * and a click beside it close it too. Resolves once it is closed: a caller that only informs needn't wait (void).
 *
 * Several alerts show one after the other, after the question on screen if there is one. A message already on screen
 * or waiting is not shown again (several changes failing for the same reason): that call resolves when it is closed.
 */
export function showAlert(message: string): Promise<void> {
  return ask({ kind: "alert" }, message, undefined, () => undefined);
}

/**
 * Asks for a line of text, in a dialog of the app's own: `message` labels its field, which has the focus. Resolves
 * with the text on OK or Enter (as typed, possibly empty), null on Cancel, Escape or a click beside it. With `type:
 * "url"`, phones show the keyboard for addresses. As with askConfirm, asked while another question is on screen or
 * waiting, it answers null at once.
 */
export function askText(
  message: string,
  options: { placeholder?: string; initial?: string; type?: "text" | "url"; confirmLabel?: string } = {},
): Promise<string | null> {
  return ask({ kind: "text", ...options }, message, null, (ok, text) => (ok ? text : null));
}

/** A dialog on screen or waiting its turn, as far as its place among the others goes. */
export interface QueuedDialog {
  /** Asked by askConfirm or askText, and answered by the user; an alert is only closed. */
  question: boolean;
  message: string;
  /** Answered, or closed for an alert: it is going away and no longer counts. */
  answered: boolean;
}

/**
 * Where a dialog asked for goes, among those already there (`queue`: the one on screen first, then those waiting):
 * - "refuse": a question while another question is still to be answered. It is answered "no" (false, null) at once,
 *   as askConfirm always did: a shortcut pressed again, a second click on what asked.
 * - the index of an alert with the same message, on screen or waiting: an alert asked for again is shown once, and
 *   that call is done when it is closed.
 * - "queue": it opens after those before it. An alert never takes the place of a question nor the other way round:
 *   one asked for while a question is on screen shows once it is answered, and a question asked while an alert is on
 *   screen opens once the alert is closed, to be answered by the user.
 */
export function placeDialog(queue: readonly QueuedDialog[], next: { question: boolean; message: string }): "queue" | "refuse" | number {
  if (next.question) return queue.some((d) => d.question && !d.answered) ? "refuse" : "queue";
  const same = queue.findIndex((d) => !d.question && !d.answered && d.message === next.message);
  return same < 0 ? "queue" : same;
}

/**
 * A press this soon after the dialog opened ends a double click on what asked, whose second click lands on the dialog:
 * it is not an answer, on the backdrop nor on a button (the confirm button above all).
 */
const SETTLE_MS = 400;

/** Whether a press at `pressedAt` on a dialog shown at `shownAt` (both from performance.now()) can answer it. */
export const settled = (shownAt: number, pressedAt: number) => pressedAt - shownAt >= SETTLE_MS;

/**
 * Whether a key is the input method's, not the dialog's: the Enter that ends a word typed in Japanese or Chinese, the
 * Escape that cancels it. WebKit (Safari, the macOS desktop app) ends the composition before that key's keydown, which
 * then says isComposing false; its keyCode 229 still tells it.
 */
export const forInputMethod = (e: { isComposing: boolean; keyCode: number }) => e.isComposing || e.keyCode === 229;

type DialogSpec =
  | { kind: "confirm"; confirmLabel?: string; danger?: boolean }
  | { kind: "alert" }
  | { kind: "text"; placeholder?: string; initial?: string; type?: "text" | "url"; confirmLabel?: string };

interface Entry extends QueuedDialog {
  spec: DialogSpec;
  /** Those waiting for its answer: one call, or for an alert every call that asked for the same message meanwhile. */
  callers: Array<(ok: boolean, text: string) => void>;
  /** Once on screen: what holds it, and how to take it away unanswered. */
  host?: HTMLElement;
  drop?: () => void;
}

/** The dialog on screen first, then those waiting their turn. */
const queue: Entry[] = [];

function ask<T>(spec: DialogSpec, message: string, refused: T, answerOf: (ok: boolean, text: string) => T): Promise<T> {
  // A dialog whose host was taken off the page unanswered doesn't hold the others back.
  if (queue[0]?.host && !queue[0].host.isConnected) queue[0].drop?.();
  // Plugins may pass anything: it is shown as text.
  const text = String(message);
  const question = spec.kind !== "alert";
  const place = placeDialog(queue, { question, message: text });
  if (place === "refuse") return Promise.resolve(refused);
  return new Promise((resolve) => {
    const caller = (ok: boolean, value: string) => resolve(answerOf(ok, value));
    if (place !== "queue") {
      queue[place]!.callers.push(caller);
      return;
    }
    queue.push({ spec, question, message: text, answered: false, callers: [caller] });
    if (queue.length === 1) show(queue[0]!);
  });
}

/** Puts a dialog on screen, in a root of its own above everything; the next one follows once it has gone. */
function show(entry: Entry) {
  const giveFocusBack = focusToRestore();
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  const answer = (ok: boolean, text: string) => {
    if (entry.answered) return;
    entry.answered = true;
    giveFocusBack();
    for (const caller of entry.callers) caller(ok, text);
  };
  const gone = () => {
    if (!entry.host) return;
    entry.host = undefined;
    root.unmount();
    host.remove();
    queue.splice(queue.indexOf(entry), 1);
    if (queue[0]) show(queue[0]);
  };
  entry.host = host;
  entry.drop = () => {
    answer(false, "");
    gone();
  };
  root.render(<AppDialog message={entry.message} spec={entry.spec} onAnswer={answer} onClosed={gone} />);
}

/** The page's editor, as TipTap keeps itself on its element. */
const editorOf = (el: HTMLElement | null) => {
  const editor = (el as (HTMLElement & { editor?: Editor }) | null)?.editor;
  return editor && !editor.isDestroyed ? editor : null;
};

/**
 * Notes where the focus is, to give it back once the dialog is answered.
 *
 * The page's editor gets it back through its view, which shows its own selection again: ProseMirror keeps it while the
 * dialog has the focus, through the changes made meanwhile (a collaborator's, a file put in). The browser's selection,
 * noted now, would be out of date by then (a text node written again moves it to the node's start), and the editor
 * would take it for its own.
 *
 * Another editable area gets its selection back as it was: given the focus again, the browser puts the caret at its
 * start (WebKit also drops the selection when the dialog takes the focus).
 */
export function focusToRestore(): () => void {
  const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const selection = focused?.isContentEditable && !editorOf(focused) ? document.getSelection() : null;
  const ranges = selection ? Array.from({ length: selection.rangeCount }, (_, i) => selection.getRangeAt(i).cloneRange()) : [];
  return () => {
    if (!focused?.isConnected) return;
    const editor = editorOf(focused);
    if (editor) {
      editor.view.focus();
      return;
    }
    focused.focus({ preventScroll: true });
    if (!ranges.length || !ranges.every((r) => focused.contains(r.commonAncestorContainer))) return;
    const now = document.getSelection();
    now?.removeAllRanges();
    for (const range of ranges) now?.addRange(range);
  };
}

function AppDialog({
  message,
  spec,
  onAnswer,
  onClosed,
}: {
  message: string;
  spec: DialogSpec;
  onAnswer: (ok: boolean, text: string) => void;
  onClosed: () => void;
}) {
  const { closing, close } = useClosing(onClosed);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const ok = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(spec.kind === "text" ? (spec.initial ?? "") : "");
  const shownAt = useRef(performance.now());
  /** The last press in the dialog came too soon to answer it (see SETTLE_MS). */
  const early = useRef(false);
  /** Answered: while it fades out, Escape goes to what is behind it (the dialog it was asked from). */
  const answered = useRef(false);
  /** What last had the focus in the dialog, to give it back to. */
  const lastFocused = useRef<HTMLElement | null>(null);
  /** The message is too long for its box and scrolls: Tab stops on it, so that the arrow keys scroll it. */
  const [scrolls, setScrolls] = useState(false);
  const messageId = `${id}-message`;
  const fieldId = `${id}-field`;
  const reply = (yes: boolean) => {
    answered.current = true;
    onAnswer(yes, text);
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
    // The text field has the focus, or else the button that answers: Enter answers, as with the browser's own dialogs.
    if (field.current) {
      field.current.focus();
      field.current.select();
    } else ok.current?.focus();
    // Escape cancels this dialog only, not the menu or the dialog it was opened from.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || forInputMethod(e) || answered.current) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      replyRef.current(false);
    };
    // The focus stays in the dialog until it is answered: taken by something behind it (the editor, as a file uploaded
    // meanwhile goes in), it comes back, so that the keys typed never go to the page behind.
    const inside = (el: EventTarget | null) => el instanceof Node && !!box.current?.contains(el);
    const keepFocus = (e: FocusEvent) => {
      if (answered.current) return;
      if (inside(e.target)) {
        lastFocused.current = e.target as HTMLElement;
        return;
      }
      // Back where it was in the dialog, or else (the message no longer scrolls) where it started.
      for (const el of [lastFocused.current, field.current, ok.current]) {
        el?.focus({ preventScroll: true });
        if (inside(document.activeElement)) break;
      }
    };
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("focusin", keepFocus, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("focusin", keepFocus, true);
    };
  }, []);

  useEffect(() => {
    const el = document.getElementById(messageId);
    if (!el) return;
    const measure = () => setScrolls(el.scrollHeight > el.clientHeight);
    measure();
    // The window made taller or smaller.
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [messageId]);

  // A message too long for its box (an import's report) scrolls, and Tab then stops on it.
  const messageProps = {
    id: messageId,
    tabIndex: scrolls ? 0 : undefined,
    className: `${spec.kind === "text" ? "max-h-[40vh]" : "max-h-[60vh]"} block overflow-y-auto whitespace-pre-line break-words rounded-sm text-neutral-800 outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/60 dark:text-neutral-200`,
  };
  const okLabel = spec.kind === "alert" ? t("common.ok") : (spec.confirmLabel ?? t(spec.kind === "confirm" ? "common.confirm" : "common.ok"));
  return (
    <div
      className="nt-backdrop fixed inset-0 z-[60] flex items-start justify-center bg-black/30 p-4 pt-[20vh]"
      data-closing={closing || undefined}
      // A click here is not "outside" for the menu it was opened from: that menu stays until the answer.
      onMouseDown={(e) => {
        e.stopPropagation();
        early.current = !settled(shownAt.current, performance.now());
        if (e.target !== e.currentTarget) return;
        // Pressed beside the dialog: the focus stays in it, or where it was given back, not on the page's body.
        e.preventDefault();
        if (!early.current) reply(false);
      }}
      // Keys typed here don't reach the shortcuts of the page behind (a drawing's undo, a menu's Delete…).
      onKeyDown={(e) => {
        e.stopPropagation();
        // Enter held down since it asked (on a menu entry, say) repeats: that is not an answer either.
        if (e.key === "Enter" && e.repeat) e.preventDefault();
        // An alert closes on Enter wherever its focus is (on its message, once clicked).
        else if (e.key === "Enter" && spec.kind === "alert") {
          e.preventDefault();
          reply(true);
        }
        // Tab goes round the dialog's message when it scrolls, field and buttons, never to the page behind.
        if (e.key === "Tab") {
          e.preventDefault();
          const stops = Array.from(box.current?.querySelectorAll<HTMLElement>("[tabindex='0'], input, button") ?? []);
          const at = stops.indexOf(document.activeElement as HTMLElement);
          const step = e.shiftKey ? -1 : 1;
          stops[at < 0 ? (step > 0 ? 0 : stops.length - 1) : (at + step + stops.length) % stops.length]?.focus();
        }
      }}
      data-app-dialog={spec.kind}
      data-confirm-dialog={spec.kind === "confirm" || undefined}
    >
      <div
        ref={box}
        role={spec.kind === "text" ? "dialog" : "alertdialog"}
        aria-modal="true"
        // Named by its message, which screen readers then read as the focus comes in.
        aria-labelledby={messageId}
        // Focusable, so that a click on the message keeps the focus, and the keys, in the dialog.
        tabIndex={-1}
        className="nt-dialog w-full max-w-sm rounded-xl border border-neutral-200 bg-white p-5 text-sm shadow-xl outline-none dark:border-neutral-800 dark:bg-neutral-900"
      >
        {spec.kind === "text" ? (
          <>
            <label htmlFor={fieldId} {...messageProps}>
              {message}
            </label>
            <input
              ref={field}
              id={fieldId}
              type={spec.type ?? "text"}
              value={text}
              placeholder={spec.placeholder}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                // Not the Enter that ends a word typed with an input method.
                if (e.key !== "Enter" || forInputMethod(e.nativeEvent)) return;
                e.preventDefault();
                if (!e.repeat) reply(true);
              }}
              autoComplete="off"
              autoCapitalize={spec.type === "url" ? "off" : undefined}
              autoCorrect={spec.type === "url" ? "off" : undefined}
              spellCheck={spec.type === "url" ? false : undefined}
              className="mt-3 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-neutral-500 focus:ring-2 focus:ring-neutral-200 dark:border-neutral-700 dark:bg-neutral-800 dark:focus:ring-neutral-700"
            />
          </>
        ) : (
          <p {...messageProps}>{message}</p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          {spec.kind !== "alert" && (
            <Button type="button" variant="ghost" onClick={clicked(false)} data-confirm-cancel>
              {t("common.cancel")}
            </Button>
          )}
          <Button
            ref={ok}
            type="button"
            // Important: over the primary button's own colours, dark mode's included.
            className={spec.kind === "confirm" && spec.danger ? "bg-red-600! text-white! hover:bg-red-700!" : ""}
            onClick={clicked(true)}
            data-confirm
          >
            {okLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
