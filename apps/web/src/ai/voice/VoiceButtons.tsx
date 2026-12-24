import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Square } from "lucide-react";
import { t } from "@whispmind/shared";
import type { Ear } from "./ear";
import { onScreen, watchLeaving } from "./leaving";
import { agreed, makeEar, type VoiceInfo, type VoiceRequest } from "./means";
import { sleepSound, wakeSound } from "./sound";

/** Who dictates thinks about the next words: a longer pause than in the voice chat ends it (ms). */
const DICTATION_PAUSE = 2500;

export interface VoiceButtonProps {
  voice: VoiceInfo;
  onStart: () => void;
  className?: string;
}

/** Begins the voice chat. The microphone is asked for by what it opens. */
export function VoiceButton({ voice, onStart, className }: VoiceButtonProps) {
  return (
    <button
      type="button"
      title={t("ai.voice.chat")}
      aria-label={t("ai.voice.chat")}
      className={className}
      data-voice-start
      onClick={() => {
        // Now, while it is the person's press that asks: a browser keeps a page silent otherwise.
        wakeSound();
        void agreed(voice).then((ok) => ok && onStart());
      }}
    >
      <Mic size={18} aria-hidden="true" />
      <span>{t("ai.voice.chat")}</span>
    </button>
  );
}

export interface DictateButtonProps {
  voice: VoiceInfo;
  request: VoiceRequest;
  describe: (error: unknown) => string;
  /** What is in the text field: the words go after it. */
  value: string;
  onChange: (value: string) => void;
  /** Why it doesn't work, and what to do about it; null when it does. */
  onProblem: (problem: string | null) => void;
  disabled?: boolean;
  className?: string;
}

const join = (before: string, said: string) => (before && said && !/\s$/.test(before) ? `${before} ${said}` : before + said);

/** Puts what is said after what is in the field, over and over as more is understood; what is typed meanwhile stays. */
export function dictation(read: () => string, write: (value: string) => void) {
  let before = read();
  let was = before;
  let written = before;
  let said = "";
  let skip = 0;
  return (now: string) => {
    const value = read();
    if (value !== written && value !== was) {
      before = value;
      skip = said.length;
    }
    said = now;
    was = value;
    written = join(before, now.slice(skip).trim());
    if (written !== value) write(written);
  };
}

/** Writes what is said in the text field, and nothing else: it is sent as any text is, by the person. */
export function DictateButton({ voice, request, describe, value, onChange, onProblem, disabled, className }: DictateButtonProps) {
  const [state, setState] = useState<"off" | "starting" | "on" | "writing">("off");
  const now = useRef({ value, onChange, request });
  now.current = { value, onChange, request };
  const button = useRef<HTMLButtonElement>(null);
  /** What to do to end the one under way: `finish` writes what was said so far, `stop` forgets it. */
  const under = useRef<{ finish: () => void; stop: () => void } | null>(null);
  useEffect(() => () => under.current?.stop(), []);

  const start = async () => {
    wakeSound();
    if (!(await agreed(voice)) || under.current) return;
    const ear: Ear = makeEar(voice, (path, init) => now.current.request(path, init), DICTATION_PAUSE);
    let phase: typeof state = "starting";
    const move = (to: typeof state) => setState((phase = to));
    let over = false;
    const stop = () => {
      if (over) return;
      over = true;
      ear.close();
      unwatch();
      sleepSound();
      under.current = null;
      setState("off");
    };
    const unwatch = watchLeaving(stop, { busy: () => phase === "starting", within: () => button.current?.closest("aside") ?? null });
    under.current = { finish: stop, stop };
    onProblem(null);
    move("starting");
    try {
      await ear.open();
      if (over) return;
      if (!(await onScreen())) return stop();
      const put = dictation(
        () => now.current.value,
        (text) => now.current.onChange(text),
      );
      const turn = ear.listen({ heard: (said) => !over && put(said), over: () => move("writing") });
      under.current.finish = turn.finish;
      move("on");
      const said = await turn.text;
      if (!over && said) put(said);
    } catch (e) {
      if (!over) onProblem(describe(e));
    } finally {
      stop();
    }
  };

  const on = state === "on" || state === "starting";
  const label = t(on ? "ai.voice.dictateStop" : "ai.voice.dictate");
  return (
    <button
      ref={button}
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={on}
      aria-busy={state === "writing" || undefined}
      disabled={disabled && state === "off"}
      className={className}
      data-voice-dictate={state}
      onClick={() => (under.current ? under.current.finish() : void start())}
    >
      {state === "writing" ? (
        <Loader2 size={18} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
      ) : on ? (
        <Square size={18} aria-hidden="true" className="text-red-600 dark:text-red-400" />
      ) : (
        <Mic size={18} aria-hidden="true" />
      )}
    </button>
  );
}
