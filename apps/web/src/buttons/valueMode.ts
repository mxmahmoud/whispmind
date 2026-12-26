import { useSyncExternalStore } from "react";
import type { EditorView } from "@tiptap/pm/view";

// How the fields that take values are drawn: with the values as names, or as the text with its braces. Chosen for all of them,
// and kept on this device.

const KEY = "whispmind:values-as-text";

type View = typeof EditorView;
let view: View | null = null;
/**
 * Given once as the app starts (main.tsx): the editor's view asks the page for things as soon as it is loaded, and the fields,
 * the editors around them and what is worked out from them are also used where there is no page.
 */
export const provideView = (given: View): void => void (view = given);
export const editorView = (): View => view!;

/** Whether this browser has what a field with names in it needs. Without it, the plain field does the same. */
export const chipsWork = (): boolean =>
  view !== null &&
  typeof document !== "undefined" &&
  typeof window !== "undefined" &&
  typeof document.createRange === "function" &&
  typeof window.getSelection === "function" &&
  typeof window.MutationObserver === "function";

const listeners = new Set<() => void>();
/** For a browser that keeps nothing (a private window): until the page is closed. */
let here: boolean | null = null;

function asText(): boolean {
  if (here !== null) return here;
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setValuesAsText(text: boolean): void {
  here = text;
  try {
    if (text) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // Not kept: it counts until the page is closed.
  }
  for (const listener of listeners) listener();
}

export const useValuesAsText = (): boolean =>
  useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    asText,
    () => false,
  );
