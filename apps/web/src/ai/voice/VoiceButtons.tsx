import { useEffect, useRef, useState, type PointerEvent, type Ref } from "react";
import { AudioLines, Loader2, Mic, Square } from "lucide-react";
import { t } from "@whispmind/shared";
import type { Ear } from "./ear";
import { onVoiceLanguage, voiceLanguage } from "./language";
import { LanguageChoice } from "./LanguageChoice";
import { onScreen, watchLeaving } from "./leaving";
import { stopReading } from "./ListenButton";
import { agreed, asksFirst, hearer, makeEar, type VoiceInfo, type VoiceRequest } from "./means";
import { sleepSound, wakeSound } from "./sound";

/** Who speaks a command thinks about the next words: a longer pause than in the voice chat ends it (ms). */
const COMMAND_PAUSE = 2500;
/** A press at least this long is one that is held while speaking: letting go ends it (ms). */
export const HOLD_MS = 400;
/** The click of a press comes this soon after it was let go of, if it comes at all (ms). */
const CLICK_MS = 700;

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
        stopReading();
        // Now, while it is the person's press that asks: a browser keeps a page silent otherwise.
        wakeSound();
        void agreed(voice).then((ok) => ok && onStart());
      }}
    >
      {/* Not a microphone: that is the voice command's, right beside it. */}
      <AudioLines size={18} aria-hidden="true" />
      <span>{t("ai.voice.chat")}</span>
    </button>
  );
}

/** starting: the microphone is asked for; on: it hears; writing: what was said is being turned into text. */
export type CommandState = "off" | "starting" | "on" | "writing";

export interface DictateButtonProps {
  voice: VoiceInfo;
  request: VoiceRequest;
  describe: (error: unknown) => string;
  /** What is in the text field: the words go after it. */
  value: string;
  onChange: (value: string) => void;
  /** Why it doesn't work, and what to do about it; null when it does. */
  onProblem: (problem: string | null) => void;
  /** Told each time it changes, for the line that says so (CommandLine). */
  onState?: (state: CommandState) => void;
  /** How loud the person is, from 0 to 1, many times a second. */
  onLevel?: (level: number) => void;
  /** It is over, and something was said: it stands in the field, for the person to look over and send. */
  onSaid?: () => void;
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

/**
 * The voice command: writes what is said in the text field, and nothing else; the person looks it over and sends it as any
 * text. Pressed once to speak and once more to stop, or held while speaking.
 */
export function DictateButton({ voice, request, describe, value, onChange, onProblem, onState, onLevel, onSaid, disabled, className }: DictateButtonProps) {
  const [state, setState] = useState<CommandState>("off");
  const now = useRef({ value, onChange, request, onState, onLevel, onSaid });
  now.current = { value, onChange, request, onState, onLevel, onSaid };
  const button = useRef<HTMLButtonElement>(null);
  /** What to do to end the one under way: `finish` writes what was said so far, `stop` forgets it. */
  const under = useRef<{ finish: () => void; stop: () => void; hears: () => boolean; language: string } | null>(null);
  /** The press that began it: when, and when it was let go of (null: the finger is still down). Null once its click has come. */
  const press = useRef<{ at: number; up: number | null } | null>(null);
  useEffect(() => () => under.current?.stop(), []);

  const start = async () => {
    stopReading();
    wakeSound();
    if (!(await agreed(voice)) || under.current) return;
    // The ear is one of the language spoken now.
    const language = voiceLanguage();
    const ear: Ear = makeEar(voice, (path, init) => now.current.request(path, init), {
      pauseMs: COMMAND_PAUSE,
      // Held, it is the hand that says when it is over, and no pause.
      holds: () => press.current?.up === null,
    });
    let phase: CommandState = "starting";
    const move = (to: CommandState) => {
      setState((phase = to));
      now.current.onState?.(to);
    };
    let over = false;
    const stop = () => {
      if (over) return;
      over = true;
      ear.close();
      unwatch();
      sleepSound();
      under.current = null;
      now.current.onLevel?.(0);
      move("off");
    };
    const unwatch = watchLeaving(stop, { busy: () => phase === "starting", within: () => button.current?.closest("aside") ?? null });
    under.current = { finish: stop, stop, hears: () => phase === "on", language };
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
      const turn = ear.listen({
        level: (level) => now.current.onLevel?.(level),
        heard: (said) => !over && put(said),
        over: () => {
          now.current.onLevel?.(0);
          move("writing");
        },
      });
      under.current.finish = turn.finish;
      move("on");
      const said = await turn.text;
      if (over) return;
      if (!said) return onProblem(t("ai.voice.nothing"));
      put(said);
      now.current.onSaid?.();
    } catch (e) {
      if (!over) onProblem(describe(e));
    } finally {
      stop();
    }
  };
  const again = useRef(start);
  again.current = start;
  useEffect(
    () =>
      onVoiceLanguage(() => {
        // Another language was chosen while a command is spoken: it begins anew with an ear for that one, at the press that chose it.
        if (!under.current || under.current.language === voiceLanguage()) return;
        under.current.stop();
        void again.current();
      }),
    [],
  );

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    press.current = null;
    // One under way ends with the click. The first time, a question may come first: it is asked at the click too.
    if (e.button !== 0 || under.current || asksFirst(voice)) return;
    press.current = { at: Date.now(), up: null };
    // The finger may slide off the button while it is held.
    e.currentTarget.setPointerCapture?.(e.pointerId);
    void start();
  };
  const up = () => {
    const held = press.current;
    if (held?.up !== null) return;
    held.up = Date.now();
    // For a touch, only now is it a press that lets the page use its sound.
    if (under.current) wakeSound();
    // Let go of before it could hear (the browser asked something): as if pressed once.
    if (held.up - held.at >= HOLD_MS && under.current?.hears()) under.current.finish();
  };
  const click = () => {
    // The end of the press that began it. A finger that slid off the button brings none; the next one is then another press.
    const up = press.current?.up;
    press.current = null;
    if (typeof up === "number" && Date.now() - up < CLICK_MS) return;
    if (under.current) under.current.finish();
    else void start();
  };

  const on = state === "on" || state === "starting";
  const label = t(on ? "ai.voice.dictateStop" : "ai.voice.dictate");
  return (
    <button
      ref={button}
      type="button"
      title={on ? label : t("ai.voice.dictateHow")}
      aria-label={label}
      aria-pressed={on}
      aria-busy={state === "writing" || undefined}
      disabled={disabled && state === "off"}
      className={`touch-none select-none ${className ?? ""}`}
      data-voice-dictate={state}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={up}
      // A finger held down opens no menu.
      onContextMenu={(e) => e.preventDefault()}
      onClick={click}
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

const SAYS: Record<Exclude<CommandState, "off">, () => string> = {
  starting: () => t("ai.voice.starting"),
  on: () => t("ai.voice.speakNow"),
  writing: () => t("ai.voice.writing"),
};

export interface CommandLineProps {
  voice: VoiceInfo;
  state: CommandState;
  /** What was said stands in the field, and waits to be looked over. */
  said: boolean;
  /** Gets the level of the microphone as its style's --voice-level (0 to 1), without being drawn again. */
  meter: Ref<HTMLSpanElement>;
}

/**
 * The line above the field while a command is spoken, and after it: what is going on, how loud it is, what to do next. Beside
 * it the language that is listened in, to be changed there: words heard in another language are the first thing to look for
 * when the text in the field is not what was said.
 */
export function CommandLine({ voice, state, said, meter }: CommandLineProps) {
  const words = state === "off" ? (said ? t("ai.voice.check") : "") : SAYS[state]();
  return (
    <>
      {/* Always there, also empty: a screen reader tells what comes into a line it knows. */}
      <p role="status" data-voice-says={state} className={words ? "mb-1.5 flex items-center gap-2 text-sm font-medium" : undefined}>
        {state === "on" && <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-red-600 motion-reduce:animate-none dark:bg-red-400" />}
        {words}
        {/* The browser's own recognition doesn't say how loud it is. */}
        {state === "on" && (voice.listen === "service" || hearer(voice) === "phone") && (
          <span aria-hidden="true" className="h-2 max-w-40 flex-1 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-700">
            <span ref={meter} data-voice-level className="block h-full w-full origin-(--nt-start) rounded-full bg-violet-600 dark:bg-violet-400" style={{ transform: "scaleX(var(--voice-level, 0))" }} />
          </span>
        )}
      </p>
      {/* Not in the line that is read out as it changes. */}
      {words && <LanguageChoice className="mb-1.5" />}
    </>
  );
}
