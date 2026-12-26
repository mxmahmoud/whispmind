import type { FocusEvent } from "react";
import type { Editor } from "@tiptap/core";

/**
 * Takes the focus out of the page when a full-screen preview (PDF, image) opens over it: the soft keyboard of a phone
 * closes, and typing no longer writes into the block that was being edited behind the preview.
 *
 * Tapping a block to preview it does not always move the focus: Safari, Firefox and the phones leave it in the editor
 * when a button is clicked, so the preview takes it out itself. Nothing is focused again when the preview closes, so
 * the caret does not come back in a block the reader did not tap.
 */
export function leaveEditor(): void {
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && focused !== document.body) focused.blur();
  // Firefox can leave the caret of an editable block in the page once it has lost the focus: drop it too.
  const selection = window.getSelection();
  const node = selection?.rangeCount ? selection.anchorNode : null;
  const element = node instanceof Element ? node : node?.parentElement;
  if (element?.closest("[contenteditable='true']")) selection!.removeAllRanges();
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

/**
 * Whether a key is the input method's, not the dialog's: the Enter that ends a word typed in Japanese or Chinese, the
 * Escape that cancels it. WebKit (Safari, the macOS desktop app) ends the composition before that key's keydown, which
 * then says isComposing false; its keyCode 229 still tells it.
 */
export const forInputMethod = (e: { isComposing: boolean; keyCode: number }) => e.isComposing || e.keyCode === 229;

/**
 * The text of a field that keeps its own, as it was when the field got the focus. A field left with the same text saves
 * nothing: somebody else may have changed meanwhile what it shows, and the old text would come over that.
 */
const textAtFocus = new WeakMap<HTMLInputElement, string>();
export const noteText = (e: Pick<FocusEvent<HTMLInputElement>, "target">) => void textAtFocus.set(e.target, e.target.value);
export const isUntouched = (field: HTMLInputElement) => textAtFocus.get(field) === field.value;
