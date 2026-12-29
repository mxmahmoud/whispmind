import { isTextSelection, type Editor } from "@tiptap/core";

/** How long after the bar has come, or the keyboard has moved it, the page is looked at: the tap has set the caret by then. */
const SETTLE_MS = 300;

/** Whether the bar lies over the caret. Not over one that is out of sight elsewhere: the page doesn't jump to it. */
function covers(bar: Pick<HTMLElement, "getBoundingClientRect">, { state, view }: Editor): boolean {
  if (!isTextSelection(state.selection) || !state.selection.empty) return false;
  const caret = view.coordsAtPos(state.selection.head);
  const { top, bottom } = bar.getBoundingClientRect();
  return caret.bottom > top && caret.top < bottom;
}

/**
 * For the formatting bar of a touch screen, once it has come: a tap on the lowest line brings it, and it then lies over the
 * caret. The page scrolls so that the caret stands above it (see clearOfHeader), one time only: not at every tap that follows,
 * and not once the person scrolls. The keyboard often comes later than the bar and takes it along, so that is waited for.
 *
 * Returns what ends the waiting.
 */
export function clearCaret(editor: Editor, bar: Pick<HTMLElement, "getBoundingClientRect">): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const stop = () => {
    clearTimeout(timer);
    window.visualViewport?.removeEventListener("resize", wait);
    for (const type of ["touchmove", "wheel"]) window.removeEventListener(type, stop, true);
  };
  const look = () => {
    if (editor.isDestroyed || !editor.isFocused || !covers(bar, editor)) return;
    stop();
    editor.commands.scrollIntoView();
  };
  const wait = () => {
    clearTimeout(timer);
    timer = setTimeout(look, SETTLE_MS);
  };
  wait();
  window.visualViewport?.addEventListener("resize", wait);
  for (const type of ["touchmove", "wheel"]) window.addEventListener(type, stop, { capture: true, passive: true });
  return stop;
}
