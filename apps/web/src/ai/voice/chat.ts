/**
 * The voice chat, without its picture: it listens, hands what was said to the conversation when the person pauses, reads
 * the answer and listens again, until it is ended. What is said is only ever handed over as words. What they are is for the
 * conversation to know: a plain yes or no where an answer waits to be allowed to look something up on the web, and a
 * question otherwise. No word applies a suggested change: that takes a press.
 */
import { tIn, type Locale, type MessageKey } from "@whispmind/shared";
import { EarError, type Ear, type Turn } from "./ear";
import { voiceLanguage } from "./language";
import { failedText, silentText, type Mouth, type MouthOptions } from "./mouth";
import { sentencesToRead } from "./plain";

/**
 * listening; thinking: what was said is being understood, or the answer is thought about or looked up; speaking; paused:
 * the microphone is let go of until the person wants to go on; over: ended for good.
 */
export type VoiceState = "starting" | "listening" | "thinking" | "speaking" | "paused" | "over";

/** The answer to the last question, as the conversation shows it now. */
export interface VoiceAnswer {
  /** Its text so far. It only grows: what was read of it stays as it is. */
  text: string;
  done: boolean;
  /** The text was whole when this was first said, though the answer isn't over: what it changes is being worked out. */
  written?: boolean;
  /** It is looking something up now: its text is whole so far, and more may follow once that is done. */
  looking?: boolean;
  /** What it is looking up is on the web: a search, or a page. */
  web?: boolean;
  /** It ended with an error, which the conversation shows. */
  failed: boolean;
  /** The connection broke, and what became of the question is being asked. */
  lost?: boolean;
  /** The connection broke on its way: what came of it is said, also when that is nothing. */
  broke?: boolean;
  /** Changes it suggests that wait for a press. */
  changes: number;
  /** What to say of its changes as soon as they are known: what was changed, and what wasn't. More may be known later. */
  made?: string[];
  /** How to take back what it changed: said once it is over, as nobody is listened to before. */
  undo?: string;
  /** What to say once it is over, after its text: what failed. */
  after?: string[];
  /**
   * It stopped to ask whether it may look something up on the web, and waits for a yes or a no. `words`: what it would
   * search for, when that is one search and short enough to be said.
   */
  consent?: { words: string | null } | null;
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
  /** While it speaks: only sentences of its own so far, and none of the answer. A press then stops the answer. */
  aside: boolean;
}

export interface VoiceChatOptions {
  ear: Ear;
  mouth: (on: Omit<MouthOptions, "fetchSound" | "context" | "language">) => Mouth;
  /** The language its own sentences are said in, and answers are cut into sentences for; absent: the one listened in now. */
  language?: Locale;
  /** Whether the conversation takes a question now. It says itself why not. */
  ready: () => boolean;
  /**
   * Asked each time before it listens: true when another chat takes the place of this one, as another language was chosen.
   * Whoever says so has ended this one.
   */
  another?: () => boolean;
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

/** An answer that is thought about for this long without a word of it says that it is still thinking (ms). */
export const THINKS_MS = 6000;
/**
 * An answer that is worked on says that it takes a moment more when nothing was said for this long (ms), and again after
 * twice as long each time: often enough that nobody takes it for gone, and not so often that it is all one hears.
 */
export const QUIET_MS = 8000;
/**
 * The conversation took what was said and shows no answer to it this long (ms) after it said that all is over: the person
 * is listened to again. An answer has its place in the conversation as soon as its question is taken.
 */
export const NOTHING_MS = 2000;

export function createVoiceChat(options: VoiceChatOptions) {
  const { ear } = options;
  const language = options.language ?? voiceLanguage();
  /** A sentence of its own, in the language it speaks: that of the interface may be another one. */
  const words = (key: MessageKey, params?: Record<string, string | number>) => tIn(language, key, params);
  let shown: VoiceShown = { state: "starting", heard: "", problem: null, note: null, aside: false };
  const listeners = new Set<() => void>();
  let turn: Turn | null = null;
  let mouth: Mouth | null = null;
  /** How many sentences of the answer were given to the mouth, and which. */
  let given = 0;
  let read: string[] = [];
  /** The answer is over, or it waits for a yes or a no that the voice has asked for: nothing more of it is read. */
  let answered = false;
  /** The conversation showed an answer to what was said. */
  let seen = false;
  /** The reading was stopped while the answer was still being written: the rest of it is only shown. */
  let silenced = false;
  /** Said once for an answer: that the connection broke, and that it is looking on the web. */
  let toldLost = false;
  let toldWeb = false;
  /**
   * What was said of its changes. `asking`: it then stopped to ask whether it may look something up; `toldBefore`: what
   * was said when words were handed over that may be the answer to that. An answer that goes on shows its changes once
   * more, and they are not said twice.
   */
  let toldMade = new Set<string>();
  let asking = false;
  let toldBefore = new Set<string>();
  /** It goes on after it had asked, and "Okay" waits until it shows that it does. */
  let agrees = false;
  /** It ended with an error: once what is being said is said, the microphone rests. */
  let rests = false;
  /** What said that the text is whole so far (see `whole`), and how long the text was when it last began to. */
  let claimed = 0;
  let wholeAt = -1;
  /** More of its text is being written now. */
  let writing = false;
  /** All that was given to the voice is said. */
  let still = false;
  /** Waits to say that the answer takes longer, and how long it waits before it says so again. */
  let quiet: ReturnType<typeof setTimeout> | undefined;
  let patience = QUIET_MS;
  /** Waits whether an answer is shown at all (see NOTHING_MS). */
  let nothing: ReturnType<typeof setTimeout> | undefined;
  let waitedEnough = false;
  /** Counts the questions: what comes for an earlier one is not listened to. */
  let round = 0;

  const is = (state: VoiceState) => shown.state === state;
  const show = (now: Partial<VoiceShown>) => {
    if (is("over")) return;
    shown = { ...shown, ...now };
    for (const l of [...listeners]) l();
  };
  const hush = () => {
    clearTimeout(quiet);
    clearTimeout(nothing);
    mouth?.stop();
    mouth = null;
  };
  /** Begins the reading of another answer, or of the same one from its beginning. */
  const anew = () => {
    given = 0;
    read = [];
    toldMade = new Set();
    answered = seen = silenced = toldLost = toldWeb = asking = agrees = rests = writing = still = waitedEnough = false;
    claimed = 0;
    wholeAt = -1;
    patience = QUIET_MS;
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
    if (is("over") || options.another?.()) return;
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
    toldBefore = asking ? toldMade : new Set();
    anew();
    const mine = ++round;
    show({ state: "thinking", heard: question, note: null });
    thinks();
    const sent = await options.ask(question).catch(() => false);
    if (mine !== round || answered) return;
    // Refused: the conversation says why, and has what was said in its text field, to be sent again.
    if (!sent) return pause();
    // Taken, and over by now, and the conversation never showed an answer to it: nobody is kept waiting for one.
    if (seen) return;
    nothing = setTimeout(() => {
      if (mine !== round || seen) return;
      // What is just being said is said to its end first.
      waitedEnough = true;
      if (is("thinking")) listen();
    }, NOTHING_MS);
  }
  /** Says that it still thinks, unless there is something of the answer to say before. */
  const thinks = () =>
    later(THINKS_MS, () => {
      // It was heard, then: no "Okay" after that.
      agrees = false;
      voice().add([words("ai.voice.stillThinking")]);
    });

  /**
   * The one voice of an answer. Its own sentences (that it is looking something up, that it takes a moment more) are read
   * by it among those of the answer, in the order they come: none is cut off by what follows, and none talks over another.
   */
  const voice = (): Mouth =>
    (mouth ??= options.mouth({
      onStart: () => {
        still = false;
        show({ state: "speaking", aside: aside() });
      },
      onQuiet: () => {
        if (waitedEnough && !seen) return listen();
        // All that there was to say is said, and the answer isn't over. So that nobody wonders whether it still works, it
        // says so after a while, and then more rarely.
        still = true;
        between();
        later(patience, () => {
          patience *= 2;
          voice().add([words("ai.voice.moment")]);
        });
      },
      onDone: () => {
        mouth = null;
        if (rests) pause();
        else listen();
      },
      onFallback: (e) => show({ note: failedText(e, options.describe) }),
      onSilent: (failed) => show({ note: silentText(failed, options.describe) }),
    }));
  /** Whether nothing of the answer itself was given to the voice yet: what it says is about it. */
  const aside = () => !given && !answered;
  /**
   * Nothing is being said, and the answer isn't over: it is thought about again, or looked up, and can be stopped. In the
   * middle of its text it is still being read: a press between two sentences does what it does during one.
   */
  function between() {
    if (still && is("speaking") && !answered && !(given && writing)) show({ state: "thinking" });
  }
  /** Does something after a while, if an answer is still awaited then and nothing was said meanwhile. */
  function later(ms: number, then: () => void) {
    clearTimeout(quiet);
    quiet = setTimeout(() => {
      if (!answered && !silenced && !turn && (is("thinking") || is("speaking"))) then();
    }, ms);
  }
  /** Gives the voice sentences of the answer, or about it. */
  function say(sentences: string[]) {
    clearTimeout(quiet);
    patience = QUIET_MS;
    if (shown.aside !== aside()) show({ aside: aside() });
    voice().add(sentences);
  }

  async function start() {
    if (options.another?.()) return;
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
    if (!is("thinking") && !is("speaking")) return;
    if (turn || answered) return;
    seen = true;
    if (a.consent) {
      // The voice asks what the card on screen asks, and then listens: what is said next is handed to the conversation as
      // any words are, and the conversation knows a yes and a no. What the answer wrote before it stopped is not read on:
      // it is the question that is answered now.
      answered = asking = true;
      if (silenced) return listen();
      // What it changed before it stopped is said first, if it wasn't yet: the question is about something else.
      say([...ofMade(a), a.consent.words ? words("ai.voice.askWebFor", { words: a.consent.words }) : words("ai.voice.askWeb")]);
      return voice().end();
    }
    if (a.lost && !silenced) {
      // Said once, as one more sentence of what is read: the answer may still come, and is then read after it.
      if (!toldLost) say([words("ai.voice.lost")]);
      toldLost = true;
      writing = false;
      return between();
    }
    // It ended with an error and without a word: the conversation shows why, and the microphone rests.
    const failed = a.failed && !a.text && !a.broke;
    if (silenced) {
      if (failed) pause();
      else if (a.done) listen();
      return;
    }
    const ready = sentencesToRead(a.text, whole(a), language);
    const more = a.done ? unread(ready) : ready.slice(given);
    read.push(...more);
    given = Math.max(given, ready.length);
    // It goes on indeed: it looks something up on the web, or writes. Until then its yes may still be refused.
    if (agrees && !a.failed && (a.web || a.text.trim())) {
      more.unshift(words("ai.voice.okay"));
      agrees = false;
    }
    // What became of its changes is said as soon as it is known, and not at the end: the answer may go on for a while to
    // look something up, or be stopped, or break off, and what was changed stays changed.
    more.push(...ofMade(a));
    // Before the first search or page of the web, once for an answer, and after what it wrote before it.
    if (a.web && !toldWeb) more.push(words("ai.voice.looksUp"));
    toldWeb ||= !!a.web;
    if (failed) {
      answered = true;
      if (a.undo) more.push(a.undo);
      // Nothing to say and nothing being said: off at once. Else what is being said is said to its end first.
      if (!more.length && !mouth) return pause();
      rests = true;
      say(more);
      return voice().end();
    }
    if (a.done) answered = true;
    if (a.done && a.undo) more.push(a.undo);
    if (a.done) more.push(...(a.after ?? []));
    if (a.done && a.changes) more.push(words("ai.voice.changes", { count: a.changes }));
    if (!more.length && !a.done) return between();
    // What was said of the voice then was about that connection.
    if (toldLost && shown.note) show({ note: null });
    say(more);
    if (a.done) voice().end();
  }

  /** What to say of its changes that wasn't said yet: a line about them may come after them. */
  function ofMade(a: VoiceAnswer): string[] {
    const fresh = (a.made ?? []).filter((sentence) => !toldMade.has(sentence));
    for (const sentence of fresh) toldMade.add(sentence);
    return fresh;
  }

  /**
   * What is left to read of the final text. Something that was read may have been taken out of it at the end, and then the
   * number of sentences says nothing: it goes on after the last one read that is still there.
   */
  function unread(sentences: string[]): string[] {
    if (read.every((sentence, i) => sentences[i] === sentence)) return sentences.slice(read.length);
    for (let i = read.length - 1; i >= 0; i--) {
      const there = sentences.lastIndexOf(read[i]!, i);
      const at = there < 0 ? sentences.indexOf(read[i]!) : there;
      if (at >= 0) return sentences.slice(at + 1);
    }
    // Another text altogether.
    return sentences;
  }

  /**
   * Whether the text of an answer is whole as it is, so that its last sentence can be read. An answer says so when it goes
   * on to something else: to write down what it changes, or to look something up. It may write more afterwards, as a part
   * of its own: so what it said holds for the text as long as it was then, and is said anew for each part.
   */
  function whole(a: VoiceAnswer): boolean {
    const claims = (a.written ? 1 : 0) | (a.looking ? 2 : 0);
    if (claims & ~claimed) wholeAt = a.text.length;
    claimed = claims;
    writing = !!a.text.trim() && a.text.length !== wholeAt;
    return a.done || (claims !== 0 && a.text.length === wholeAt);
  }

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    shown: () => shown,
    /** Whether an answer is awaited or read, or it asks for a yes or a no, and nobody is listened to. */
    answering: () => (is("thinking") || is("speaking")) && !turn,

    /** Asks for the microphone and begins to listen; also after it was refused, or let go of. */
    start,

    /**
     * The large button. Listening, also for a yes or a no: what was heard is sent now. Thinking, or looking something up:
     * the answer is stopped, and the person is listened to; also while the voice only says so. Speaking: the reading stops. Asking whether it may look
     * something up: the question is skipped, and the answer to it is listened for. Off: on again.
     */
    press() {
      switch (shown.state) {
        case "listening":
          return turn?.finish();
        case "thinking":
          if (!answered) options.stopAnswer();
          return listen();
        case "speaking":
          // All of it is written, or it is the question whether it may look something up: straight to the microphone.
          if (answered) return listen();
          // Nothing of it was read yet: who doesn't want to wait for it wants none of it.
          if (aside()) {
            options.stopAnswer();
            return listen();
          }
          // It is still being written: only the voice stops, and the person can read the rest.
          silenced = true;
          hush();
          return show({ state: "thinking" });
        case "paused":
          return void start();
      }
    },

    answer,

    /**
     * The answer that had stopped to ask whether it may look something up goes on, in the place where it stopped. What it
     * says now is another text, read from its beginning. Whoever was being listened to isn't any more: the yes or the no
     * came by a press, or was what they said. `without`: they said no, and it goes on without the web.
     */
    resumed(without = false) {
      if (!is("listening") && !is("thinking") && !is("speaking")) return;
      deaf();
      hush();
      // What it changed before it stopped was said, and is not said again when it shows the same changes once more.
      const told = asking ? toldMade : toldBefore;
      anew();
      toldMade = told;
      toldBefore = new Set();
      seen = true;
      show({ state: "thinking", problem: null });
      // So that the person knows what was taken: the answer itself may be a while.
      if (without) return say([words("ai.voice.notWeb")]);
      agrees = true;
      thinks();
    },

    /**
     * The answer that was read is no longer in the conversation: that was read anew after an error, or emptied, or is another
     * one. What it shows now says what became of the question, and the microphone rests until the person goes on.
     */
    gone() {
      if ((is("thinking") || is("speaking")) && !turn && !answered) pause();
    },

    /** Ends it: the microphone and the voice stop at once. */
    end,
  };
}

export type VoiceChatEngine = ReturnType<typeof createVoiceChat>;
