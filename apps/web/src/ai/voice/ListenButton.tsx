import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Square, Volume2 } from "lucide-react";
import { t } from "@whispmind/shared";
import { onVoiceLanguage, readingLanguage, voiceLanguage } from "./language";
import { watchLeaving } from "./leaving";
import { makeMouth, type VoiceInfo, type VoiceRequest } from "./means";
import { deviceVoice, failedText, silentText } from "./mouth";
import { onPhoneSpeech, phoneSpeech } from "./phone";
import { sentencesToRead } from "./plain";
import { sleepSound, wakeSound } from "./sound";

/** Ends the reading of an answer under way, if there is one: only one is read at a time. */
let reading: (() => void) | null = null;
/** To be called before the microphone is opened, or another voice speaks: it would hear, or talk over, the one that reads. */
export const stopReading = () => reading?.();
/** Something else reads now, or listens: how to end it; null once it is over. */
export const nowReading = (end: (() => void) | null) => void (reading = end);

const synthesis = () => (typeof window === "undefined" ? undefined : window.speechSynthesis);
/** Whether this device has a voice of its own for the language that answers are read in. */
export const deviceCanRead = () => !!phoneSpeech(readingLanguage())?.read || (!!synthesis() && !!deviceVoice(synthesis()!.getVoices(), readingLanguage()));
/**
 * Browsers know their voices only a moment after they are first asked, and so does the Android app what the phone can do.
 * Another language chosen to speak in is another voice, and on a phone another answer.
 */
const onVoices = (listener: () => void) => {
  const from = synthesis();
  from?.addEventListener?.("voiceschanged", listener);
  const off = onPhoneSpeech(listener);
  const unchosen = onVoiceLanguage(listener);
  return () => {
    from?.removeEventListener?.("voiceschanged", listener);
    off();
    unchosen();
  };
};
const nothing = () => "";
/** All that is drawn from it: also what the phone hears with, as `canVoice` is asked anew when this changes. */
const onDevice = () => `${voiceLanguage()} ${deviceCanRead()} ${phoneSpeech()?.listen}`;

/** Whether answers can be read aloud here: by the speech service, or by a voice of the device. No microphone is needed. */
export function useCanRead(voice: VoiceInfo | null | undefined): boolean {
  // The phone is asked nothing where no voice is offered.
  useSyncExternalStore(onVoices, voice ? onDevice : nothing, nothing);
  return !!voice && (voice.speak === "service" || deviceCanRead());
}

export interface ListenButtonProps {
  voice: VoiceInfo;
  request: VoiceRequest;
  describe: (error: unknown) => string;
  /** The answer, as it was written. */
  text: string;
  /** Why it isn't read, or not by the service; null when a reading begins. */
  onProblem: (problem: string | null) => void;
  disabled?: boolean;
  className?: string;
}

/** Reads one answer aloud, with the voice and by the rules of the voice chat, and stops it. */
export function ListenButton({ voice, request, describe, text, onProblem, disabled, className }: ListenButtonProps) {
  const [on, setOn] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const stop = useRef<(() => void) | null>(null);
  // Also when the chat is closed, or shows something else.
  useEffect(() => () => stop.current?.(), []);

  const listen = () => {
    stopReading();
    // Now, while it is the person's press that asks: a browser keeps a page silent otherwise.
    wakeSound();
    onProblem(null);
    const end = () => {
      if (stop.current !== end) return;
      stop.current = reading = null;
      mouth.stop();
      unwatch();
      sleepSound();
      setOn(false);
    };
    const language = readingLanguage();
    const on = {
      onStart: () => {},
      onDone: end,
      onFallback: (e: unknown) => onProblem(failedText(e, describe)),
      onSilent: (failed?: unknown) => onProblem(silentText(failed, describe)),
    };
    const mouth = makeMouth(voice, request, on, language);
    const unwatch = watchLeaving(end, { busy: () => false, within: () => button.current?.closest("aside") ?? null });
    stop.current = reading = end;
    setOn(true);
    mouth.add(sentencesToRead(text, true, language));
    mouth.end();
  };

  const label = t(on ? "ai.voice.stopReading" : "ai.voice.listen");
  const Icon = on ? Square : Volume2;
  return (
    <button
      ref={button}
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled && !on}
      className={className}
      data-voice-listen={on ? "on" : "off"}
      onClick={() => (stop.current ? stop.current() : listen())}
    >
      <Icon size={15} aria-hidden="true" />
    </button>
  );
}
