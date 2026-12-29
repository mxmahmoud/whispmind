/**
 * Keeps the screen on while somebody talks with the assistant, where the browser can. A phone that turns its screen off
 * hides the page, which ends the voice chat and stops the answer that is being looked up: nobody touches a screen they
 * are talking to. While the microphone rests nobody talks, and the screen goes off as it would.
 */

/** What the browser gives for it: asked for again each time, as it is taken back whenever the page is hidden. */
interface Held {
  release: () => Promise<void>;
}
interface ScreenLock {
  request: (type: "screen") => Promise<Held>;
}

/** Asks for the screen to stay on, from now until what it returns is called. Does nothing where there is no such thing. */
export function keepAwake(): () => void {
  const lock = typeof navigator === "undefined" ? undefined : (navigator as unknown as { wakeLock?: ScreenLock }).wakeLock;
  if (!lock || typeof lock.request !== "function") return () => {};
  let held: Held | null = null;
  let over = false;
  const letGo = (one: Held) => void one.release().catch(() => {});
  const ask = () => {
    // A hidden page is refused, and one that is shown again has lost what it held.
    if (over || document.visibilityState === "hidden") return;
    let asked: Promise<Held>;
    try {
      asked = lock.request("screen");
    } catch {
      return;
    }
    asked.then(
      (one) => {
        if (over) return letGo(one);
        if (held) letGo(held);
        held = one;
      },
      // Not allowed, or the battery is low: the screen goes off as it would.
      () => {},
    );
  };
  ask();
  document.addEventListener("visibilitychange", ask);
  return () => {
    if (over) return;
    over = true;
    document.removeEventListener("visibilitychange", ask);
    if (held) letGo(held);
    held = null;
  };
}
