import { forInputMethod } from "../../lib/focus";

/** What ends the microphone and the voice at once, wherever they are used. */

const running = new Set<() => void>();

/** Ends every voice chat, voice command and reading, for who signs out: nothing said after that is for this account. */
export function endVoice() {
  for (const stop of [...running]) stop();
}

/**
 * Calls `stop` when the person presses Escape, hides the tab, leaves the page or signs out. `busy` says that the app is
 * asking for the microphone, which may cover it for a moment on a phone. Escape ends only this, and not what is around it
 * (`within`); pressed in something else, such as a dialog, it closes that as well. `hides`: what is done in its place when the tab
 * is hidden, as the page goes on. Returns how to stop listening.
 */
export function watchLeaving(stop: () => void, { busy, within, hides = stop }: { busy: () => boolean; within: () => Element | null; hides?: () => void }): () => void {
  const key = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || forInputMethod(e)) return;
    // An explanation that is open is closed by it, and nothing else (components/HelpSign.tsx).
    if (document.querySelector('[data-help-sign][aria-expanded="true"]')) return;
    const at = e.target as Node | null;
    if (!at || at === document.body || within()?.contains(at)) {
      e.preventDefault();
      e.stopPropagation();
    }
    stop();
  };
  const hidden = () => {
    if (document.visibilityState === "hidden" && !busy()) hides();
  };
  running.add(stop);
  window.addEventListener("keydown", key, true);
  window.addEventListener("pagehide", stop);
  document.addEventListener("visibilitychange", hidden);
  return () => {
    running.delete(stop);
    window.removeEventListener("keydown", key, true);
    window.removeEventListener("pagehide", stop);
    document.removeEventListener("visibilitychange", hidden);
  };
}

/** Whether the app is on screen, or is again in a moment: a phone covers it while it asks for the microphone. */
export function onScreen(within = 1500): Promise<boolean> {
  if (document.visibilityState !== "hidden") return Promise.resolve(true);
  return new Promise((resolve) => {
    const look = () => {
      if (document.visibilityState !== "hidden") settle(true);
    };
    const settle = (is: boolean) => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", look);
      resolve(is);
    };
    const timer = window.setTimeout(() => settle(false), within);
    document.addEventListener("visibilitychange", look);
  });
}
