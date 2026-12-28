/**
 * The voice chat, without its picture: it listens, sends what was said when the person pauses, reads the answer and
 * listens again, until it is ended. What is said is only ever sent as a question: nothing said does what a press does.
 */
import { tIn, type Locale, type MessageKey } from "@whispmind/shared";
import { EarError, type Ear, type Turn } from "./ear";
import { voiceLanguage } from "./language";
import { failedText, silentText, type Mouth, type MouthOptions } from "./mouth";
import { sentencesToRead } from "./plain";

/**
 * listening; thinking: what was said is being understood, or answered; waiting: the assistant's card asks for a press;
 * speaking; paused: the microphone is let go of until the person wants to go on; over: ended for good.
 */
export type VoiceState = "starting" | "listening" | "thinking" | "waiting" | "speaking" | "paused" | "over";

/** The answer to the last question, as the conversation shows it now. */
export interface VoiceAnswer {
  text: string;
  done: boolean;
  /** The text is whole, though the answer isn't over: changes are still being worked out. */
  written?: boolean;
  /** A quick answer: something may still be worked out after its text, without a sign of it. */
  quick?: boolean;
  /** It ended with an error, which the conversation shows. */
  failed: boolean;
  /** The connection broke, and what became of the question is being asked. */
  lost?: boolean;
  /** The connection broke on its way: what came of it is said, also when that is nothing. */
  broke?: boolean;
  /** Changes it suggests that wait for a press. */
  changes: number;
  /** What to say once the text is read: what was changed, and how to take it back. */
  after?: string[];
  /** Nothing is answered yet: a card asks whether to begin. */
  asks: boolean;
}

/** What the picture shows. */
export interface VoiceShown {
  state: VoiceState;
  /** What was understood, while and after it is said. */
  heard: string;
  /** What went wrong, and what to do about it. */
  problem: string | null;
  /** Something to know that stops nothing. */
  note: string | null;
}

export interface VoiceChatOptions {
  ear: Ear;
  mouth: (on: Omit<MouthOptions, "fetchSound" | "context" | "language">) => Mouth;
  /** The language its own sentences are said in, and answers are cut into sentences for; absent: the one listened in now. */
  language?: Locale;
  /** Whether the conversation takes a question now. It says itself why not. */
  ready: () => boolean;
  /** Sends a question to the conversation; false when it was refused, which the conversation shows. */
  ask: (question: string) => Promise<boolean>;
  /** Stops the answer being written. */
  stopAnswer: () => void;
  describe: (error: unknown) => string;
  /** How loud the person is, many times a second. */
  onLevel?: (level: number) => void;
  /** Whether the app is on screen: asking for the microphone may cover it for a moment. */
  onScreen?: () => Promise<boolean>;
  /** Told once when it is over, whoever ended it. */
  onOver?: () => void;
}

/**
 * After the text of a quick answer, the model may go on for a while with what it changes, which nobody sees. When nothing has
 * come for this long (ms) after what looks like the end of a sentence, its last sentence is read without waiting for that.
 */
export const STILL_MS = 500;
/** The end of a sentence, and hardly that of "3." or "Dr.", after which the same sentence may go on. */
const SENTENCE_END = /\p{L}{3}[.!?…]["”“»)]?$/u;

export function createVoiceChat(options: VoiceChatOptions) {
  const { ear } = options;
  const language = options.language ?? voiceLanguage();
  /** A sentence of its own, in the language it speaks: that of the interface may be another one. */
  const words = (key: MessageKey, params?: Record<string, string | number>) => tIn(language, key, params);
  let shown: VoiceShown = { state: "starting", heard: "", problem: null, note: null };
  const listeners = new Set<() => void>();
  let turn: Turn | null = null;
  let mouth: Mouth | null = null;
  /** How many sentences of the answer were given to the mouth. */
  let given = 0;
  let answered = false;
  let card = false;
  /** The reading was stopped while the answer was still being written: the rest of it is only shown. */
  let silenced = false;
  /** It was said that the connection broke. `aside`: with a voice of its own, after which the answer is still waited for. */
  let toldLost = false;
  let aside = false;
  /** Counts the questions: what comes for an earlier one is not listened to. */
  let round = 0;
  /** Waits whether more text comes (see STILL_MS). */
  let still: ReturnType<typeof setTimeout> | undefined;

  const is = (state: VoiceState) => shown.state === state;
  const show = (now: Partial<VoiceShown>) => {
    if (is("over")) return;
    shown = { ...shown, ...now };
    for (const l of [...listeners]) l();
  };
  const hush = () => {
    mouth?.stop();
    mouth = null;
    aside = false;
  };
  const deaf = () => {
    turn?.drop();
    turn = null;
    options.onLevel?.(0);
  };
  const pause = (more: Partial<VoiceShown> = {}) => {
    deaf();
    hush();
    round++;
    // Off as it says, and not only unheard: the sign of the microphone goes out.
    ear.rest();
    show({ state: "paused", ...more });
  };

  function listen() {
    if (is("over")) return;
    deaf();
    hush();
    round++;
    show({ state: "listening", heard: "", problem: null });
    const mine = (turn = ear.listen({
      level: options.onLevel,
      speech: () => show({ note: null }),
      heard: (heard) => show({ heard }),
      over: () => {
        options.onLevel?.(0);
        show({ state: "thinking" });
      },
    }));
    mine.text.then(
      (text) => {
        if (turn !== mine) return;
        turn = null;
        if (text) void send(text);
        else listen();
      },
      (e: unknown) => {
        if (turn !== mine) return;
        const words = options.describe(e);
        // Nobody spoke: something to know, and nothing that failed.
        pause(e instanceof EarError && e.trouble === "idle" ? { note: words } : { problem: words });
      },
    );
  }

  async function send(question: string) {
    given = 0;
    answered = card = silenced = toldLost = false;
    const mine = ++round;
    show({ state: "thinking", heard: question, note: null });
    const sent = await options.ask(question).catch(() => false);
    // Refused: the conversation says why, and has what was said in its text field, to be sent again.
    if (!sent && mine === round && !answered) pause();
  }

  const speaker = (): Mouth =>
    (mouth ??= options.mouth({
      onStart: () => show({ state: "speaking" }),
      onDone: () => {
        mouth = null;
        if (aside) {
          aside = false;
          show({ state: "thinking" });
        } else if (card) show({ state: "waiting" });
        else listen();
      },
      onFallback: (e) => show({ note: failedText(e, options.describe) }),
      onSilent: (failed) => show({ note: silentText(failed, options.describe) }),
    }));

  async function start() {
    // Nobody is asked to say what would be refused.
    if (!options.ready()) return pause({ problem: null, note: null });
    show({ state: "starting", problem: null, note: null });
    try {
      await ear.open();
    } catch (e) {
      return show({ state: "paused", problem: options.describe(e) });
    }
    if (is("over")) return;
    if (options.onScreen && !(await options.onScreen())) return end();
    listen();
  }

  function end() {
    if (is("over")) return;
    deaf();
    hush();
    ear.close();
    show({ state: "over" });
    options.onOver?.();
  }

  /** The answer as it is now; to be called each time it changes. */
  function answer(a: VoiceAnswer) {
    clearTimeout(still);
    if (!is("thinking") && !is("speaking") && !is("waiting")) return;
    if (turn || answered) return;
    if (a.asks) {
      if (card) return;
      card = true;
      // It says so and waits; what it asks about begins with a press, or is taken back.
      const voice = speaker();
      voice.add([words("ai.voice.needsPress")]);
      return voice.end();
    }
    if (card) {
      // Pressed: the work has begun.
      card = false;
      hush();
      show({ state: "thinking" });
    }
    if (a.lost && !silenced) {
      if (toldLost) return;
      toldLost = true;
      aside = !mouth;
      const voice = speaker();
      voice.add([words("ai.voice.lost")]);
      if (aside) voice.end();
      return;
    }
    if (a.failed && !a.text && !a.broke) return pause();
    if (silenced) {
      if (a.done) listen();
      return;
    }
    if (a.quick && !a.done && !a.written && SENTENCE_END.test(a.text.trimEnd())) {
      const mine = round;
      still = setTimeout(() => mine === round && answer({ ...a, written: true }), STILL_MS);
    }
    const ready = sentencesToRead(a.text, a.done || !!a.written, language);
    const more = ready.slice(given);
    given = Math.max(given, ready.length);
    if (a.done) answered = true;
    if (a.done) more.push(...(a.after ?? []));
    if (a.done && a.changes) more.push(words("ai.voice.changes", { count: a.changes }));
    if (!more.length && !a.done) return;
    // The answer is here: it isn't kept waiting for the words that it is being looked for.
    if (aside) hush();
    // What was said of the voice then was about that connection.
    if (toldLost && shown.note) show({ note: null });
    const voice = speaker();
    voice.add(more);
    if (a.done) voice.end();
  }

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    shown: () => shown,

    /** Asks for the microphone and begins to listen; also after it was refused, or let go of. */
    start,

    /** The large button: ends the turn, interrupts the answer or its reading, or goes on after a pause. */
    press() {
      switch (shown.state) {
        case "listening":
          return turn?.finish();
        case "thinking":
          if (!answered) options.stopAnswer();
          return listen();
        case "speaking":
          if (answered || card) return listen();
          // It is still being written: only the voice stops, and the person can read the rest.
          silenced = true;
          hush();
          return show({ state: "thinking" });
        case "waiting":
          return listen();
        case "paused":
          return void start();
      }
    },

    answer,

    /** The card that asked for a press was taken back: nothing is answered. */
    cardGone() {
      if (card && (is("waiting") || is("speaking"))) listen();
    },

    /** Ends it: the microphone and the voice stop at once. */
    end,
  };
}

export type VoiceChatEngine = ReturnType<typeof createVoiceChat>;
