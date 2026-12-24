/** The sound of the page. Browsers only let it work, and be heard, once it was woken by a person's press. */

let context: AudioContext | null = null;

/** To be called from the press itself. */
export function wakeSound() {
  const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (Context) {
    context ??= new Context();
    // It may be put away before it is awake: nobody waits for it here.
    context.resume().catch(() => {});
  }
  // Safari lets a page speak later only if it has spoken at a press: a sentence without words does.
  if (window.speechSynthesis && typeof SpeechSynthesisUtterance !== "undefined") window.speechSynthesis.speak(new SpeechSynthesisUtterance(""));
}

export function sound(): AudioContext {
  if (!context) wakeSound();
  return context!;
}

/** Lets go of the speakers. */
export function sleepSound() {
  context?.close().catch(() => {});
  context = null;
}
