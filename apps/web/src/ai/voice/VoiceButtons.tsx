import { useEffect, useRef, useState, type PointerEvent, type Ref } from "react";
import { AudioLines, Check, Loader2, Mic, X } from "lucide-react";
import { t } from "@whispmind/shared";
import { keepAwake } from "./awake";
import type { Ear } from "./ear";
import { onVoiceLanguage } from "./language";
import { LanguageChoice } from "./LanguageChoice";
import { onScreen, watchLeaving } from "./leaving";
import { stopReading } from "./ListenButton";
import { agreed, asksFirst, findsLanguage, hearer, hearsHow, makeEar, standsIn, type VoiceInfo, type VoiceRequest } from "./means";
import { sleepSound, wakeSound } from "./sound";

/** Who speaks a command thinks about the next words: only after this long without one does it end by itself (ms). */
export const COMMAND_PAUSE = 30_000;
/** For the last of it, the line above the field counts down (ms). */
const COUNT_MS = 10_000;
/** The longest command, for a microphone that was forgotten in a room where somebody speaks (ms). */
export const COMMAND_MOST = 15 * 60_000;
/** How often that is looked at (ms). */
const LOOK_MS = 250;
/** A press at least this long is one that is held while speaking: letting go ends it (ms). */
export const HOLD_MS = 400;
/** The click of a press comes this soon after it was let go of, if it comes at all (ms). */
const CLICK_MS = 700;

export interface VoiceButtonProps {
  voice: VoiceInfo;
  onStart: () => void;
  disabled?: boolean;
  className?: string;
}

/** Begins the voice chat. The microphone is asked for by what it opens. */
export function VoiceButton({ voice, onStart, disabled, className }: VoiceButtonProps) {
  return (
    <button
      type="button"
      title={t("ai.voice.chat")}
      aria-label={t("ai.voice.chat")}
      className={className}
      disabled={disabled}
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
  /** In how many seconds it ends by itself, as nobody speaks; null: not soon. For the same line. */
  onEnding?: (seconds: number | null) => void;
  /** How loud the person is, from 0 to 1, many times a second. */
  onLevel?: (level: number) => void;
  /** It is over, and something was said: it stands in the field, for the person to look over and send. */
  onSaid?: () => void;
  disabled?: boolean;
  className?: string;
}

const join = (before: string, said: string) => (before && said && !/\s$/.test(before) ? `${before} ${said}` : before + said);

/**
 * Puts what is said after what is in the field, over and over as more is understood; what is typed meanwhile stays. `forget` takes it
 * out again: the field is as it was (`first`), or as it was typed since. `first()`: what that is.
 */
export function dictation(read: () => string, write: (value: string) => void, first = read()) {
  let before = read();
  let was = before;
  let written = before;
  let said = "";
  let skip = 0;
  const look = () => {
    const value = read();
    if (value !== written && value !== was) {
      before = first = value;
      skip = said.length;
    }
    return value;
  };
  return {
    put(now: string) {
      const value = look();
      said = now;
      was = value;
      written = join(before, now.slice(skip).trim());
      if (written !== value) write(written);
    },
    forget() {
      if (look() !== first) write(first);
    },
    first: () => first,
  };
}

/**
 * The voice command: writes what is said in the text field, and nothing else; the person looks it over and sends it as any
 * text. Pressed once to speak and once more when they are done, or held while speaking. A pause for thought ends nothing. While it
 * goes on, a second button discards it.
 */
export function DictateButton({ voice, request, describe, value, onChange, onProblem, onState, onEnding, onLevel, onSaid, disabled, className }: DictateButtonProps) {
  const [state, setState] = useState<CommandState>("off");
  const now = useRef({ voice, value, onChange, request, onState, onEnding, onLevel, onSaid });
  now.current = { voice, value, onChange, request, onState, onEnding, onLevel, onSaid };
  const button = useRef<HTMLButtonElement>(null);
  /**
   * What to do to end the one under way: `finish` waits for the last words, `stop` doesn't, and `discard` takes all of it out of the
   * field, which is then as `first` says.
   */
  const under = useRef<{ finish: () => void; stop: () => void; discard: () => void; first: () => string; hears: () => boolean; how: string } | null>(null);
  /** The press that began it: when, and when it was let go of (null: the finger is still down). Null once its click has come. */
  const press = useRef<{ at: number; up: number | null } | null>(null);
  useEffect(() => () => under.current?.stop(), []);

  /** `first`: what stood in the field before the command that this one goes on with. */
  const start = async (first = now.current.value) => {
    stopReading();
    wakeSound();
    if (!(await agreed(voice)) || under.current) return;
    // The ear is one of the language spoken now.
    const how = hearsHow(voice);
    const by = hearer(voice);
    /** The line that says that a part is kept until the service takes it. */
    let waits: string | null = null;
    const ear: Ear = makeEar(voice, (path, init) => now.current.request(path, init), {
      holds: true,
      onWait: (seconds) => {
        if (over || (seconds === null && !waits)) return;
        waits = seconds === null ? null : t("ai.voice.sendsAgain", { seconds });
        onProblem(waits);
      },
    });
    let phase: CommandState = "starting";
    const move = (to: CommandState) => {
      setState((phase = to));
      now.current.onState?.(to);
    };
    let over = false;
    /** When the last word was heard; `spoke`: there was one. */
    let heardAt = 0;
    let spoke = false;
    /** The longest command was reached. */
    let most = false;
    let left: number | null = null;
    const ends = (seconds: number | null) => seconds !== left && now.current.onEnding?.((left = seconds));
    let timer: number | undefined;
    let letSleep = () => {};
    const quiet = () => {
      window.clearInterval(timer);
      now.current.onLevel?.(0);
      ends(null);
    };
    const stop = () => {
      if (over) return;
      over = true;
      ear.close();
      unwatch();
      quiet();
      letSleep();
      sleepSound();
      under.current = null;
      move("off");
    };
    const words = dictation(
      () => now.current.value,
      (text) => now.current.onChange(text),
      first,
    );
    const unwatch = watchLeaving(stop, {
      busy: () => phase === "starting",
      within: () => button.current?.closest("aside") ?? null,
      // What was said until then is still understood. Nothing more is heard.
      hides: () => {
        if (!spoke) return stop();
        under.current?.finish();
        ear.rest();
      },
    });
    const discard = () => {
      words.forget();
      stop();
      onProblem(null);
    };
    under.current = { finish: stop, stop, discard, first: words.first, hears: () => phase === "on", how };
    onProblem(standsIn(voice));
    move("starting");
    try {
      await ear.open();
      if (over) return;
      if (!(await onScreen())) return stop();
      const turn = ear.listen({
        level: (level) => now.current.onLevel?.(level),
        speaking: () => {
          spoke = true;
          heardAt = Date.now();
        },
        heard: (said) => !over && words.put(said),
        missing: (e) => {
          if (over) return;
          onProblem(t("ai.voice.missing", { reason: describe(e) }));
          // No connection, or something else is to hear them: nothing more of what is said now would be understood.
          if (navigator.onLine === false || hearer(voice) !== by) turn.finish();
        },
        over: () => {
          quiet();
          move("writing");
        },
      });
      under.current.finish = turn.finish;
      move("on");
      letSleep = keepAwake();
      const began = (heardAt = Date.now());
      timer = window.setInterval(() => {
        const at = Date.now();
        // Held, it is the hand that says when it is over, and no silence.
        if (press.current?.up === null) heardAt = at;
        const rest = heardAt + COMMAND_PAUSE - at;
        ends(rest <= COUNT_MS ? Math.max(0, Math.ceil(rest / 1000)) : null);
        most = at - began >= COMMAND_MOST;
        if (most || (rest <= 0 && spoke)) return turn.finish();
        if (rest > 0) return;
        stop();
        onProblem(t("ai.voice.error.idle"));
      }, LOOK_MS);
      const said = await turn.text;
      if (over) return;
      if (!said) return onProblem(t("ai.voice.nothing"));
      words.put(said);
      if (most) onProblem(t("ai.voice.longest", { minutes: COMMAND_MOST / 60_000 }));
      now.current.onSaid?.();
    } catch (e) {
      if (over) return;
      const instead = by === "service" ? standsIn(voice, true) : null;
      onProblem(instead ? `${instead} ${t("ai.voice.sayOnceMore")}` : describe(e));
      // What was understood until then stands in the field.
      if (now.current.value !== words.first()) now.current.onSaid?.();
    } finally {
      stop();
    }
  };
  const again = useRef(start);
  again.current = start;
  useEffect(
    () =>
      onVoiceLanguage((chosen) => {
        // Another language was chosen while a command is spoken: it begins anew with an ear for that one, at the press that chose it.
        if (!chosen || !under.current || under.current.how === hearsHow(now.current.voice)) return;
        const first = under.current.first();
        under.current.stop();
        void again.current(first);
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
    <>
      {/* Before the other one, which stays where it is: a finger may be holding it. */}
      {state !== "off" && (
        <button
          type="button"
          title={t("ai.voice.forget")}
          aria-label={t("ai.voice.forget")}
          className={className}
          data-voice-discard
          onClick={() => {
            under.current?.discard();
            // This one is gone then.
            button.current?.focus({ preventScroll: true });
          }}
        >
          <X size={18} aria-hidden="true" />
        </button>
      )}
      <button
        ref={button}
        type="button"
        title={on ? label : t("ai.voice.dictateHow")}
        aria-label={label}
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
          <Check size={18} aria-hidden="true" />
        ) : (
          <Mic size={18} aria-hidden="true" />
        )}
      </button>
    </>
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
  /** In how many seconds it ends by itself, as nobody speaks. */
  ending?: number | null;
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
export function CommandLine({ voice, state, ending = null, said, meter }: CommandLineProps) {
  const words = state === "off" ? (said ? t("ai.voice.check") : "") : SAYS[state]();
  const counts = state === "on" && ending !== null;
  return (
    <>
      {/* Always there, also empty: a screen reader tells what comes into a line it knows. */}
      <p role="status" data-voice-says={state} className={words ? "mb-1.5 flex items-center gap-2 text-sm font-medium" : undefined}>
        {state === "on" && <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-red-600 motion-reduce:animate-none dark:bg-red-400" />}
        {counts ? (
          <>
            {/* Read out once, and not each second. */}
            <span className="sr-only">{t("ai.voice.endsIn", { seconds: COUNT_MS / 1000 })}</span>
            <span aria-hidden="true" className="tabular-nums">
              {t("ai.voice.endsIn", { seconds: ending })}
            </span>
          </>
        ) : (
          words
        )}
        {/* The browser's own recognition doesn't say how loud it is. */}
        {state === "on" && (voice.listen === "service" || hearer(voice) === "phone") && (
          <span aria-hidden="true" className="h-2 max-w-40 flex-1 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-700">
            <span ref={meter} data-voice-level className="block h-full w-full origin-(--nt-start) rounded-full bg-violet-600 dark:bg-violet-400" style={{ transform: "scaleX(var(--voice-level, 0))" }} />
          </span>
        )}
      </p>
      {/* Not in the line that is read out as it changes. */}
      {words && <LanguageChoice auto={findsLanguage(voice)} className="mb-1.5" />}
    </>
  );
}
