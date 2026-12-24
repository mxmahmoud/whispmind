/*
 * Whether the page is being left: closed, loaded anew, or exchanged for another one. What is typed is saved then, and a
 * request made in that moment has to outlive the page (api.ts). A browser may also keep the page and show it again later.
 */

let left = false;
/** The window that is listened to. */
let heard: Window | undefined;

/** The window of the moment, listened to from now on: a test makes one of its own after this file was loaded. */
function here(): Window | undefined {
  if (typeof window === "undefined") return undefined;
  if (window !== heard) {
    heard = window;
    left = false;
    heard.addEventListener("pagehide", () => (left = true));
    heard.addEventListener("pageshow", () => (left = false));
  }
  return heard;
}
here();

/** True from the moment the page is left until it is shown again. */
export function isPageLeft(): boolean {
  here();
  return left;
}

/** Calls `fn` when the page is left, once `isPageLeft()` says so. Returns how to stop. */
export function onPageLeft(fn: () => void): () => void {
  const page = here();
  const leaving = () => fn();
  page?.addEventListener("pagehide", leaving);
  return () => page?.removeEventListener("pagehide", leaving);
}
