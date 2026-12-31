/**
 * The voice chat, without its picture: it listens, hands what was said to the conversation when the person pauses, reads
 * the answer and listens again, until it is ended. What is said is only ever handed over as words. What they are is for the
 * conversation to know: a plain yes or no where an answer waits to be allowed to look something up on the web, and a
 * question otherwise. Only what applies the suggested changes is known here ("apply it", or a yes where the voice has just asked whether
 * to): no model is asked then, and the server says which of them a word is enough for. The others take a press.
 *
 * Work and talk are two things. While an answer is worked on, a press makes the voice silent and listens, and the work goes on: only
 * "Cancel", pressed or said, ends it. What is said meanwhile waits until the answer is there, and is then sent as one question. It was
 * said before the person knew that answer, so it is never a yes to what it asks, nor an "undo" of what it did.
 *
 * The microphone and the voice never have the room both at once: `hear` alone opens the one, and `say` closes it for the other.
 */
import { actsOnAnswer, agreeWords, applyWords, cancelWords, consentWords, echoes, t, tIn, type Locale, type MessageKey } from "@whispmind/shared";
import { EarError, type Ear, type Turn } from "./ear";
import { voiceLanguage } from "./language";
import { failedText, silentText, type Mouth, type MouthOptions } from "./mouth";
import { sentencesToRead } from "./plain";

/**
 * listening; thinking: what was said is being understood, or the answer is worked on, and nothing is heard or said; speaking; muted: it
 * would listen, if the person hadn't turned the microphone off; paused: the microphone was let go of, as nobody spoke or something
 * failed, until the person wants to go on; over: ended for good.
 */
export type VoiceState = "starting" | "listening" | "thinking" | "speaking" | "muted" | "paused" | "over";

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
  /** What it looked into last are the person's own pages. */
  own?: boolean;
  /** What it changes is being written down now. */
  changing?: boolean;
  /** It ended with an error, which the conversation shows. */
  failed: boolean;
  /** The connection broke, and what became of the question is being asked. */
  lost?: boolean;
  /** The connection broke on its way: what came of it is said, also when that is nothing. */
  broke?: boolean;
  /** Changes it suggests that wait for the person. */
  changes: number;
  /** A word is enough to apply some of them: the voice asks whether to. */
  byWord?: boolean;
  /** The first of these by the words of their cards, where the answer has no words of its own. */
  waits?: string[];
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
  /** While it speaks: only sentences of its own so far, and none of the answer. */
  aside: boolean;
  /** Since when an answer is worked on, as Date.now() has it; null: none is, or it is being stopped. */
  since: number | null;
  /** What was said while an answer was worked on, and waits for its end. */
  waiting: string[];
  /** The person has turned the microphone off: only they turn it on again. */
  muted: boolean;
  /** What was heard and not sent yet when they did. */
  held: string;
  /** While it listens: the voice has just asked whether to apply what waits. */
  offers: boolean;
}

/** Why the conversation didn't take what was said. */
export interface Refusal {
  /** Something is still being written in it: it takes the words later. */
  busy?: boolean;
  /** Any other reason, in words. */
  why?: string;
}

/** What a voice chat hands on to the one that takes its place when another language is chosen. */
export interface VoiceKept {
  muted: boolean;
  held: string;
  waiting: string[];
  /** It was said why a suggested change waits. */
  toldWhy: boolean;
  /** The assistant has asked for a yes or a no, and waits for it. */
  asking: boolean;
}

export interface VoiceChatOptions {
  ear: Ear;
  mouth: (on: Omit<MouthOptions, "fetchSound" | "context" | "language">) => Mouth;
  /** The language its own sentences are said in, and answers are cut into sentences for; absent: the one listened in now. */
  language?: Locale;
  /** Whether anybody can be listened to now, asked before the microphone is. */
  ready: () => boolean;
  /** Whether the conversation takes a question now: asked before it is sent what waited. */
  free?: () => boolean;
  /**
   * Asked each time before it listens: true when another chat takes the place of this one, as another language was chosen.
   * Whoever says so has ended this one.
   */
  another?: () => boolean;
  /** What the chat before this one handed on. */
  kept?: VoiceKept;
  /**
   * Sends what was said to the conversation; true: it was taken. The conversation shows why not. `early`: it was said before the
   * newest answer was there, so that it is neither the yes nor the no to what that one asks.
   */
  ask: (question: string, early: boolean) => Promise<boolean | Refusal>;
  /**
   * Applies what waits in the newest answer, as the person knew it when they began to speak, and gives what to say of it. Null at once when
   * nothing of it does: the words are a question then. `agreed`: they only said yes, which is one to the answer that the voice asked about.
   */
  apply?: (agreed: boolean) => Promise<string[]> | null;
  /** Stops the answer being written. */
  stopAnswer: () => void;
  describe: (error: unknown) => string;
  /** How loud the person is, many times a second. */
  onLevel?: (level: number) => void;
  /** They begin to say what `ask` gets then: what they know now is what they speak of. */
  onSpeech?: () => void;
  /** Whether the app is on screen: asking for the microphone may cover it for a moment. */
  onScreen?: () => Promise<boolean>;
  /** Told what was said and never sent: at its end, or once it is known that it wasn't taken. */
  onLeft?: (words: string) => void;
  /** Told once when it is over, whoever ended it. */
  onOver?: () => void;
}

/** After this long without a word it says what it does: that it still thinks, or goes through the person's pages (ms). */
export const THINKS_MS = 6000;
/** Sooner where it writes down what it changes: that is what takes long, and what the person waits for (ms). */
export const WRITES_MS = 3000;
/**
 * An answer that takes longer than this says so, and that one can go on talking (ms). The person is listened to then, and nothing more
 * is said until the answer is there: how long it takes stands in the window.
 */
export const LONG_MS = 20_000;
/** That it takes longer comes no sooner than this after the last word (ms). */
const APART_MS = 3000;
/**
 * The conversation took what was said and shows no answer to it this long (ms) after it said that all is over: the person
 * is listened to again. An answer has its place in the conversation as soon as its question is taken.
 */
export const NOTHING_MS = 2000;
/** How often it is asked whether the conversation takes what waits (ms), and after how many times somebody is listened to meanwhile. */
const FREE_MS = 250;
const FREE_TRIES = 8;
/** A recognition says that somebody speaks only a moment after they began to (ms). */
const LATE_MS = 1000;
/** What begins this soon after the voice has ended may be its last words, still in the room (ms). */
const ECHO_MS = 1500;

export function createVoiceChat(options: VoiceChatOptions) {
  const { ear, kept } = options;
  const language = options.language ?? voiceLanguage();
  /** A sentence of its own, in the language it speaks: that of the interface may be another one. */
  const words = (key: MessageKey, params?: Record<string, string | number>) => tIn(language, key, params);
  let shown: VoiceShown = {
    state: "starting",
    heard: "",
    problem: null,
    note: null,
    aside: false,
    since: null,
    waiting: kept?.waiting ?? [],
    muted: kept?.muted ?? false,
    held: kept?.held ?? "",
    offers: false,
  };
  const listeners = new Set<() => void>();

  // --- The microphone ---

  /** Somebody is listened to, or what they said is being understood. */
  let turn: Turn | null = null;
  /** They have finished: the microphone hears nothing more, and the text is on its way. */
  let finished = false;
  /** They have begun to speak; `early`: before the answer was there that was worked on. */
  let spoke = false;
  let early = false;
  let spokeAt = 0;
  /** The microphone was given, and hasn't been let go of since. */
  let given = false;
  let opening: Promise<void> | null = null;
  /** Counts who wants the microphone, and the last one that asked for it: where something else came in between, it isn't listened to. */
  let wish = 0;
  let asker = 0;
  /** It failed, in words: it is asked for again only at a press. */
  let broken: string | null = null;

  // --- The answer ---

  /** One is awaited, or worked on. */
  let work = false;
  /** When it was there. */
  let overAt = 0;
  /** As the conversation showed it last. */
  let latest: VoiceAnswer | null = null;
  /** It is there, and is told once the person has finished speaking. */
  let untold = false;
  /** The person is listened to while it is worked on: they pressed, or were told that they can go on talking. */
  let wants = false;
  /** It is being stopped. */
  let cancelled = false;
  /** What was said too early to act on the answer, to be said once more. */
  let repeat: string | null = null;

  // --- What is said ---

  let mouth: Mouth | null = null;
  /** How many sentences of the answer were given to the mouth, and which. */
  let sent = 0;
  let read: string[] = [];
  /** The conversation showed an answer to what was said. */
  let seen = false;
  /** The reading was stopped while the answer was still worked on: the rest of its text is only shown. */
  let silenced = false;
  /** The person has made the voice silent, and said nothing since. */
  let interrupted = false;
  /** The sentences of its own that were said for this answer: each is said once. */
  let told = new Set<"lost" | "web" | "later" | "thinks" | "own" | "writes" | "long">();
  /** It was said why a suggested change waits. */
  let toldWhy = kept?.toldWhy ?? false;
  /**
   * What was said of its changes. `asking`: it then stopped to ask whether it may look something up; `unvoiced`: it did so while
   * it was being stopped, and nobody heard the question; `toldBefore`: what was said when words were handed over that may be the
   * answer to that. An answer that goes on shows its changes once more, and they are not said twice.
   */
  let toldMade = new Set<string>();
  let asking = kept?.asking ?? false;
  let unvoiced = false;
  let toldBefore = new Set<string>();
  /** It goes on after it had asked, and "Okay" waits until it shows that it does. */
  let agrees = false;
  /** Once what is being said is said, the microphone rests. */
  let rests = false;
  /** What said that the text is whole so far (see `whole`), and how long the text was when it last began to. */
  let claimed = 0;
  let wholeAt = -1;
  /** More of its text is being written now. */
  let writing = false;
  /** All that was given to the voice is said, and since when. */
  let still = true;
  let quietAt = 0;
  /** What is being said is a sentence of its own, and nothing of the answer. */
  let apart = false;
  /** The last sentence that was given to the voice, and when it had said all. */
  let last = "";
  let saidAt = 0;
  /** That sentence asked whether to apply what waits, and was said to its end: a yes is one to that. */
  let offered = false;
  /** Waits to say what goes on (see `goesOn`). */
  let quiet: ReturnType<typeof setTimeout> | undefined;
  /** Waits whether an answer is shown at all (see NOTHING_MS). */
  let nothing: ReturnType<typeof setTimeout> | undefined;
  let waitedEnough = false;
  /** Waits until the conversation takes what was said meanwhile. */
  let retry: ReturnType<typeof setTimeout> | undefined;
  /** Counts the questions: what comes for an earlier one is not listened to. */
  let round = 0;

  const is = (state: VoiceState) => shown.state === state;
  /** Whether the person has the word, or gets it as soon as the microphone is given. */
  const listens = () => !!turn || (!!opening && asker === wish);
  const show = (now: Partial<VoiceShown>) => {
    if (is("over")) return;
    shown = { ...shown, ...now };
    for (const l of [...listeners]) l();
  };
  const hush = () => {
    clearTimeout(quiet);
    mouth?.stop();
    mouth = null;
    still = true;
  };
  /** Begins the reading of another answer, or of the same one from its beginning. */
  const anew = () => {
    clearTimeout(nothing);
    clearTimeout(retry);
    sent = 0;
    read = [];
    told = new Set();
    toldMade = new Set();
    seen = silenced = interrupted = asking = offered = unvoiced = agrees = rests = writing = waitedEnough = untold = wants = cancelled = false;
    last = "";
    latest = repeat = null;
    claimed = 0;
    wholeAt = -1;
    work = true;
    quietAt = Date.now();
  };
  /** The answer is there, or waits for a yes or a no. */
  const answered = () => {
    clearTimeout(quiet);
    clearTimeout(nothing);
    work = wants = untold = false;
    overAt = Date.now();
    if (shown.since !== null) show({ since: null });
  };
  /** Nobody is listened to any more, and what they were saying is forgotten. */
  const deaf = () => {
    wish++;
    turn?.drop();
    turn = null;
    options.onLevel?.(0);
  };
  /** Off as it says, and not only unheard: the sign of the microphone goes out. */
  const letGo = () => {
    ear.rest();
    given = false;
  };
  const pause = (more: Partial<VoiceShown> = {}) => {
    deaf();
    hush();
    round++;
    answered();
    letGo();
    show({ state: shown.muted ? "muted" : "paused", ...more });
  };

  /**
   * The one way to the microphone. Whoever wants the person to be listened to comes through here, for whatever reason, and here alone
   * it is decided whether it may be opened: never while the person has turned it off. What is being said is cut off.
   */
  async function hear(): Promise<void> {
    // Somebody is speaking, or what they said is still being understood: it goes on from there.
    if (is("over") || (turn && (spoke || finished))) return;
    // An answer that is worked on goes on to its end in the language it was asked in.
    if (!work && options.another?.()) return;
    deaf();
    hush();
    const mine = wish;
    // Nor while it can't be had: the answer that is worked on is told all the same.
    if (shown.muted || (work && broken)) {
      show(work ? { state: "thinking" } : { state: "muted", heard: "" });
      return goesOn();
    }
    if (broken) return pause({ problem: broken });
    if (!given) {
      // Nobody is asked to say what would be refused.
      if (!options.ready()) return pause({ problem: null, note: null });
      show({ state: work ? "thinking" : "starting", problem: null, note: null });
      asker = mine;
      try {
        await (opening ??= ear.open().finally(() => (opening = null)));
      } catch (e) {
        if (mine === wish) failed(e);
        return;
      }
      if (is("over")) return;
      // Turned off while it was asked for, or come to rest: nobody would know that it is open.
      if (shown.muted || is("paused")) return letGo();
      given = true;
      if (options.onScreen && !(await options.onScreen())) return end();
      if (mine !== wish) return;
    }
    listen();
  }

  function listen() {
    finished = spoke = early = false;
    show({ state: "listening", heard: "", problem: null, offers: offered && !asking });
    const during = work;
    /** They speak: what they say was meant for what they knew when they began. */
    const begins = () => {
      if (spoke) return;
      spoke = true;
      spokeAt = Date.now();
      early = work || (during && Date.now() - overAt < LATE_MS);
      options.onSpeech?.();
    };
    const mine = (turn = ear.listen(
      {
        level: options.onLevel,
        speech: () => {
          begins();
          show({ note: null });
        },
        heard: (heard) => show({ heard }),
        over: () => {
          begins();
          finished = true;
          options.onLevel?.(0);
          show({ state: "thinking" });
        },
      },
      { once: during },
    ));
    mine.text.then(
      (text) => {
        if (turn !== mine) return;
        turn = null;
        if (!text) nobodySpoke();
        else if (early) meanwhile(text);
        else fresh(text);
      },
      (e: unknown) => {
        if (turn !== mine) return;
        deaf();
        failed(e);
      },
    );
  }

  function nobodySpoke() {
    if (untold || !work || ear.steady) return onward();
    // A recognition ends after some silence, and a phone may begin each one with a sound: during the work it isn't begun again and
    // again, but at a press.
    wants = false;
    if (still) show({ state: "thinking" });
    goesOn();
  }

  /** The microphone can't be had, or not any more. */
  function failed(e: unknown) {
    const why = options.describe(e);
    // Nobody spoke: something to know, and nothing that failed. While an answer is worked on, there may be nothing to say.
    const idle = e instanceof EarError && e.trouble === "idle";
    if (idle && (work || untold)) return nobodySpoke();
    if (!idle) broken = why;
    if (!work && !untold) return pause(idle ? { note: why } : { problem: why });
    // The answer goes on, and is still told.
    wants = false;
    letGo();
    show({ state: "thinking", problem: why });
    if (untold) tell(latest!);
    else goesOn();
  }

  // --- What was said ---

  /** What was said once the person knew the last answer. `sent`: at a press, and not just now. */
  function fresh(text: string, sent = false) {
    // What the assistant asks about the web comes first: a yes is one to that.
    const offer = offered && !asking;
    // It heard itself.
    const acts = actsOnAnswer(text) || ((offer || asking) && (agreeWords(text) || consentWords(text) !== null));
    if (acts && !sent && spokeAt - saidAt < ECHO_MS && echoes(text, last)) return void next();
    // "Stop", right after a press had made it silent.
    const enough = interrupted && !asking && !actsOnAnswer(text) && cancelWords(text) !== null;
    interrupted = wants = false;
    if (enough) return next();
    const plainly = applyWords(text);
    const applied = plainly || (offer && agreeWords(text)) ? options.apply?.(!plainly) : null;
    if (applied) return void act(text, applied);
    // "Annulla" is how one turns it down, and also how one takes back what was made beside it, where the voice has just said so.
    if (offer && (consentWords(text) === "no" || cancelWords(text)) && !(latest?.undo && actsOnAnswer(text))) {
      say([words("ai.voice.wont")]);
      return voice().end();
    }
    const { waiting } = shown;
    // What still waits was said before, and goes first; a yes, a no or an "undo" goes alone.
    if (!waiting.length || asking || actsOnAnswer(text) || consentWords(text)) return void send(text, unvoiced);
    show({ waiting: [] });
    void send([...waiting, text].join("\n"), true);
  }

  /** What a word does at once: no question is sent, and the voice tells what came of it. */
  async function act(text: string, doing: Promise<string[]>) {
    const mine = ++round;
    deaf();
    hush();
    last = "";
    show({ state: "thinking", heard: text, note: null });
    const said = await doing;
    // They went on meanwhile: what came of it stands in the conversation.
    if (mine !== round || is("over") || is("paused") || (turn && (spoke || finished))) return;
    // What the assistant asks about the web is still open, and a yes is one to that: they hear it once more.
    say(asking && latest?.consent ? [...said, webQuestion(latest.consent)] : said);
    voice().end();
  }

  /**
   * What was said while an answer was worked on, of which the person knew nothing then: words that end the work, or a question for later.
   * A yes, an "undo" or an "apply it" would be taken for one to an answer that they hadn't heard: these don't count.
   */
  function meanwhile(text: string) {
    const end = cancelWords(text);
    if (end) {
      // "Stop", said to a voice that read aloud, is about the reading.
      if (work && !cancelled && (end === "cancel" || (end === "stop" && !silenced))) return cancel();
      silenced ||= end === "quiet" || !work;
      return onward();
    }
    const yes = consentWords(text);
    // A yes to nothing.
    if (yes === "yes") return onward();
    if (yes || actsOnAnswer(text)) {
      if (work && !cancelled) return remark([words("ai.voice.stillAtIt")]);
      if (!yes) repeat = text;
      return onward();
    }
    show({ waiting: [...shown.waiting, text], heard: "" });
    if (!work) return onward();
    const first = !told.has("later");
    told.add("later");
    remark([words(first ? "ai.voice.later" : "ai.voice.okay")]);
  }
  /** Says something of its own while an answer is worked on, and listens again after it. */
  function remark(sentences: string[]) {
    wants = true;
    say(sentences, true);
  }
  /** Goes on after something was said to which there is nothing to say. */
  function onward() {
    if (untold) return tell(latest!);
    if (!work) return next();
    wants = true;
    // Else once that is said.
    if (still) void hear();
  }

  /** The answer is told: what was said meanwhile is dealt with now, and where nothing was, the person is listened to. */
  function next(tries = 0): Promise<void> | void {
    clearTimeout(retry);
    if (is("over") || work) return;
    if (repeat) {
      const again = words("ai.voice.sayAgain", { words: repeat });
      repeat = null;
      say([again]);
      return voice().end();
    }
    const { waiting } = shown;
    // Behind the yes or the no to what the assistant asks.
    if (!waiting.length || asking) return hear();
    if (options.free?.() ?? true) {
      show({ waiting: [] });
      return void send(waiting.join("\n"), true);
    }
    later(tries);
    // Another window, say, has the conversation for a while.
    if (tries === FREE_TRIES) return hear();
    if (tries < FREE_TRIES) show({ state: "thinking" });
  }
  function later(tries: number, ms = FREE_MS) {
    clearTimeout(retry);
    // Nobody is cut off by it.
    retry = setTimeout(() => (mouth || (turn && (spoke || finished)) ? later(tries) : next(tries + 1)), ms);
  }

  async function send(question: string, before: boolean) {
    const goesOnListening = wants;
    toldBefore = asking ? toldMade : new Set();
    deaf();
    hush();
    anew();
    wants = goesOnListening;
    const mine = ++round;
    show({ state: "thinking", heard: question, note: null, since: Date.now() });
    goesOn();
    const asked = options.ask(question, before).catch(() => false);
    if (goesOnListening) void hear();
    const taken = await asked;
    // Ended before it was known that the words have to wait: nobody else has them.
    if (is("over")) return void (typeof taken === "object" && taken.busy && options.onLeft?.(question));
    if (mine !== round || !work) return;
    if (taken !== true && cancelled) {
      // It was never sent: there is no answer to wait for.
      answered();
      return still ? void next() : voice().end();
    }
    if (taken !== true) return refused(question, before, taken || {});
    // Taken, and over by now, and the conversation never showed an answer to it: nobody is kept waiting for one.
    if (seen) return;
    nothing = setTimeout(() => {
      if (mine !== round || seen) return;
      // What is just being said is said to its end first, by the voice and by the person.
      waitedEnough = true;
      if (turn && (spoke || finished || !shown.waiting.length)) answered();
      else if (turn || is("thinking")) nobodyAnswers();
    }, NOTHING_MS);
  }
  function nobodyAnswers() {
    answered();
    next();
  }
  /** The conversation didn't take it, and says why. */
  function refused(question: string, before: boolean, { busy, why }: Refusal) {
    answered();
    // Who is just speaking isn't cut off.
    const speaks = !!turn && (spoke || finished);
    if (!busy) {
      // What they say goes the same way, and then it is said why.
      if (speaks) return;
      // It has what was said in its text field, to be sent again.
      if (!why) return pause();
      rests = true;
      say([why]);
      return voice().end();
    }
    if (!before && (actsOnAnswer(question) || consentWords(question))) {
      if (speaks) return void (repeat = actsOnAnswer(question) ? question : null);
      say([words("ai.voice.stillAtIt")]);
      return voice().end();
    }
    show({ waiting: [question, ...shown.waiting] });
    if (!before && !speaks) {
      say([words("ai.voice.later")]);
      return voice().end();
    }
    // It said that it was free: asked again in a while, and not at once.
    if (options.free?.() ?? true) later(FREE_TRIES - 1, NOTHING_MS);
    else next();
  }

  // --- What is said ---

  /**
   * Says what goes on while nobody speaks: what it does, after a while, and later that it takes longer. Each sentence comes once for an
   * answer, and none while the person is listened to, or has made the voice silent.
   */
  function goesOn() {
    clearTimeout(quiet);
    if (!work || listens() || !still || silenced || cancelled || told.has("long")) return;
    const does = latest?.changing ? "writes" : latest?.own && !latest.text ? "own" : !told.size && !sent ? "thinks" : null;
    const doesAt = does && !told.has(does) ? quietAt + (does === "writes" ? WRITES_MS : THINKS_MS) : Infinity;
    const longAt = Math.max((shown.since ?? quietAt) + LONG_MS, quietAt + APART_MS);
    quiet = setTimeout(
      () => {
        // It was heard, then: no "Okay" after that.
        agrees = false;
        if (does && doesAt <= longAt) {
          told.add(does);
          return say([words(does === "writes" ? "ai.voice.writes" : does === "own" ? "ai.voice.looks" : "ai.voice.stillThinking")], true);
        }
        told.add("long");
        if (shown.muted || broken) say([words("ai.voice.longer")], true);
        else remark([words("ai.voice.longerTalk")]);
      },
      Math.max(0, Math.min(doesAt, longAt) - Date.now()),
    );
  }

  /**
   * The one voice of an answer. Its own sentences (that it is looking something up, that it takes longer) are read
   * by it among those of the answer, in the order they come: none is cut off by what follows, and none talks over another.
   */
  const voice = (): Mouth =>
    (mouth ??= options.mouth({
      onStart: () => {
        still = false;
        show({ state: "speaking", aside: aside() });
      },
      onQuiet: () => {
        still = true;
        apart = false;
        quietAt = Date.now();
        if (waitedEnough && !seen) return nobodyAnswers();
        // In the middle of its text there is more to read in a moment. Not once it said that it takes longer, and that they can talk.
        if (work && wants && (!reads() || told.has("long"))) return void hear();
        between();
        goesOn();
      },
      onDone: () => {
        mouth = null;
        still = true;
        saidAt = Date.now();
        offered = last === words("ai.voice.shallI");
        if (rests) pause();
        else next();
      },
      onFallback: (e) => show({ note: failedText(e, options.describe) }),
      onSilent: (failed) => {
        // Nobody has heard a question.
        last = "";
        show({ note: silentText(failed, options.describe) });
      },
    }));
  /** Whether it says nothing of the answer itself: what it says is about it. */
  const aside = () => work && (!sent || apart);
  /** Whether its text is read as it is written, and is in the middle of it. */
  const reads = () => sent > 0 && writing && !silenced && !shown.waiting.length;
  /**
   * Nothing is being said, and the answer isn't over: it is thought about again, or looked up. In the middle of its text it is still
   * being read: a press between two sentences does what it does during one.
   */
  function between() {
    if (still && is("speaking") && work && !reads()) show({ state: "thinking" });
  }
  /**
   * Gives the voice sentences of the answer, or about it (`own`). Nobody is listened to while it speaks, also when they were about to
   * be: it would hear itself.
   */
  function say(sentences: string[], own = false) {
    clearTimeout(quiet);
    if (!turn || !finished) deaf();
    apart = own && (still || apart);
    offered = false;
    last = sentences.at(-1) ?? last;
    if (sentences.length) still = false;
    if (!is("speaking")) show({ state: "thinking" });
    if (shown.aside !== aside()) show({ aside: aside() });
    voice().add(sentences);
  }

  function end() {
    if (is("over")) return;
    const left = [...shown.waiting, shown.held].filter(Boolean).join("\n");
    deaf();
    hush();
    clearTimeout(nothing);
    clearTimeout(retry);
    ear.close();
    show({ state: "over" });
    if (left) options.onLeft?.(left);
    options.onOver?.();
  }

  // --- The answer ---

  /** The answer as it is now; to be called each time it changes. */
  function answer(a: VoiceAnswer) {
    if (untold) latest = a;
    if (!work) return;
    seen = true;
    latest = a;
    const there = a.done || !!a.consent;
    if (listens()) {
      // The person has the word: what it writes meanwhile stands in the conversation.
      if (!there) return;
      if (turn && (spoke || finished)) {
        answered();
        untold = true;
        return;
      }
      // Nobody speaks, and there is nothing to tell them: they are simply listened to.
      if (!news(a)) {
        answered();
        // In another language, if one was chosen meanwhile.
        return void options.another?.();
      }
    }
    tell(a);
  }

  const webQuestion = (about: NonNullable<VoiceAnswer["consent"]>) => (about.words ? words("ai.voice.askWebFor", { words: about.words }) : words("ai.voice.askWeb"));
  const failedAtOnce = (a: VoiceAnswer) => a.failed && !a.text && !a.broke;
  /** Whether there is anything to say of an answer that is there, or to do after it. */
  function news(a: VoiceAnswer): boolean {
    if (shown.waiting.length || repeat || !silenced) return true;
    const made = (a.made ?? []).some((sentence) => !toldMade.has(sentence));
    return cancelled ? made : !!a.consent || made || !!a.after?.length || failedAtOnce(a) || a.changes > 0;
  }

  /** Reads an answer, as far as it is there. */
  function tell(a: VoiceAnswer) {
    untold = false;
    const there = a.done || !!a.consent;
    if (cancelled) {
      if (!there) return;
      const stays = ofMade(a).length > 0 && !!a.undo;
      answered();
      // Its question stands in the conversation, and nobody was asked it aloud: a chance "okay" is no yes to it.
      unvoiced = !!a.consent;
      say(stays ? [words("ai.voice.stays")] : []);
      return voice().end();
    }
    if (a.consent) {
      // The voice asks what the card on screen asks, and then listens: what is said next is handed to the conversation as
      // any words are, and the conversation knows a yes and a no. What the answer wrote before it stopped is not read on:
      // it is the question that is answered now.
      answered();
      asking = true;
      repeat = null;
      // What it changed before it stopped is said first, if it wasn't yet: the question is about something else.
      say([...ofMade(a), webQuestion(a.consent)]);
      return voice().end();
    }
    // The person has stopped the reading, or has said what comes next: they hear what came of it, and not all of it.
    if (silenced || shown.waiting.length) {
      if (!a.done) return between();
      const short = inShort(a);
      answered();
      say(short);
      return voice().end();
    }
    if (a.lost && !a.done) {
      // Said once, as one more sentence of what is read: the answer may still come, and is then read after it.
      if (!told.has("lost")) say([words("ai.voice.lost")], true);
      told.add("lost");
      writing = false;
      return between();
    }
    const ready = sentencesToRead(a.text, whole(a), language);
    const more = a.done ? unread(ready) : ready.slice(sent);
    read.push(...more);
    sent = Math.max(sent, ready.length);
    // It goes on indeed: it looks something up on the web, or writes. Until then its yes may still be refused.
    if (agrees && !a.failed && (a.web || a.text.trim())) {
      more.unshift(words("ai.voice.okay"));
      agrees = false;
    }
    // What became of its changes is said as soon as it is known, and not at the end: the answer may go on for a while to
    // look something up, or be stopped, or break off, and what was changed stays changed.
    // When they come, that is behind what was written before them and before what the app says after them, and not in the middle of that.
    const before = toldMade.size || wholeAt < 0 ? ready.length : sentencesToRead(a.text.slice(0, wholeAt), true, language).length;
    more.splice(Math.max(0, more.length - Math.max(0, ready.length - before)), 0, ...ofMade(a));
    // Before the first search or page of the web, once for an answer, and after what it wrote before it.
    if (a.web && !told.has("web")) {
      more.push(words("ai.voice.looksUp"));
      told.add("web");
    }
    if (a.done) {
      answered();
      more.push(...(a.undo ? [a.undo] : []), ...ofEnd(a));
    } else if (!more.length) {
      between();
      return goesOn();
    }
    // What was said of the voice then was about that connection.
    if (told.has("lost") && shown.note) show({ note: null });
    say(more);
    if (a.done) voice().end();
  }

  /** What came of an answer, for who has something else in mind by now: of what it says itself, one sentence at most. */
  function inShort(a: VoiceAnswer): string[] {
    const { length: more } = shown.waiting;
    // Where the next question follows at once, nobody can say "undo" or "add it anyway" to this one.
    const made = ofMade(a).filter((sentence) => !more || sentence !== words("ai.voice.there"));
    const all = [...made, ...(made.length && a.undo && !more ? [a.undo] : []), ...ofEnd(a, more > 0)];
    return all.length || silenced ? all : unread(sentencesToRead(a.text, true, language)).slice(0, 1);
  }

  /** What to say of its changes that wasn't said yet: a line about them may come after them. */
  function ofMade(a: VoiceAnswer): string[] {
    const fresh = (a.made ?? []).filter((sentence) => !toldMade.has(sentence));
    for (const sentence of fresh) toldMade.add(sentence);
    return fresh;
  }

  /**
   * What to say at the end of an answer: what failed, and what waits, with the question whether to apply it where a word is enough. That it
   * takes a press otherwise is said once in a voice chat. How many there are is said before each such question, where it is more than one: a yes
   * is one to all of them. `more`: the next question follows at once, and nobody can answer this one.
   */
  function ofEnd(a: VoiceAnswer, more = false): string[] {
    const failed = a.after?.length ? a.after : failedAtOnce(a) ? [words("ai.voice.failedAnswer")] : [];
    if (!a.changes) return failed;
    const named = a.waits ?? [];
    const others = a.changes - named.length;
    const count = { count: a.changes };
    const asks = !!a.byWord && !!options.apply && !more;
    // Beside something that was made just now, it is what is left.
    const many = words(a.undo ? "ai.voice.left" : "ai.voice.suggested", count);
    const waits = asks ? [...(toldWhy && a.changes < 2 && !a.undo ? [] : [many]), words("ai.voice.shallI")] : [words(toldWhy ? "ai.voice.waits" : "ai.voice.changes", count)];
    toldWhy = true;
    return [...failed, ...named, ...(named.length && others > 0 ? [words("ai.voice.more", { count: others })] : []), ...waits];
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

  // --- What the person presses ---

  /** Silent and listening, at once: what is worked on goes on. */
  function interrupt() {
    if ((is("speaking") || !still) && !aside()) {
      interrupted = true;
      // It is still being worked on: the person can read the rest.
      silenced = work;
    }
    hush();
    broken = null;
    // What waits is sent at once, and the person is listened to while it is worked on.
    wants = work || (shown.waiting.length > 0 && !asking);
    if (work) void hear();
    else void next();
  }

  /** Ends the work: what it changed before stays. */
  function cancel() {
    if (!work || cancelled) return;
    cancelled = silenced = true;
    hush();
    show({ since: null });
    options.stopAnswer();
    // Who is just saying something isn't cut off: the window shows that it stops.
    if (turn && spoke && !finished) wants = true;
    else remark([words("ai.voice.cancelled")]);
  }

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    shown: () => shown,
    /** Whether an answer is worked on or read, or it asks for a yes or a no. */
    answering: () => work || untold || ((is("thinking") || is("speaking")) && !turn),
    /** What is handed on to the chat that takes the place of this one. */
    kept: (): VoiceKept => ({ muted: shown.muted, held: shown.held, waiting: shown.waiting, toldWhy, asking }),

    /** Asks for the microphone and begins to listen; also after it was refused, or let go of. */
    async start() {
      broken = null;
      await next();
    },

    /**
     * The large button. Listening, also for a yes or a no: what was heard is sent now. Thinking or speaking: silent and listening, and
     * what is worked on goes on; what the assistant asks is skipped, and the answer to it is listened for. Off: on again, unless the
     * person has turned the microphone off themselves.
     */
    press() {
      switch (shown.state) {
        case "listening":
          return turn?.finish();
        case "thinking":
          // Said, and not understood yet: they want to say it anew.
          if (turn) deaf();
          return interrupt();
        case "speaking":
          return interrupt();
        case "paused":
          broken = null;
          return void next();
      }
    },
    /** A press anywhere in the window: silent and listening, and nothing else, as it may be meant for nothing. */
    tap() {
      if ((is("thinking") || is("speaking")) && !turn) interrupt();
    },
    cancel,

    /**
     * Turns the microphone off, or on again. Off, it is let go of at once and nothing opens it (see `hear`), while the voice goes on
     * reading and the work goes on. What was heard until then isn't sent: it stays in sight.
     */
    mute(off = !shown.muted) {
      if (is("over") || off === shown.muted) return;
      if (off) {
        const hearing = turn && !finished;
        const { heard, held } = shown;
        const waits = is("listening") || is("starting") || is("paused");
        // Also who was about to be listened to isn't any more.
        if (!turn || !finished) deaf();
        letGo();
        // A speech service has no words of it yet, and gets none: it is said that they are gone.
        const note = hearing && spoke && !heard ? t("ai.voice.cutOff") : null;
        show({ muted: true, note, ...(hearing ? { heard: "", held: [held, heard].filter(Boolean).join(" ") } : {}), ...(waits ? { state: work || untold ? "thinking" : "muted" } : {}) });
        if (untold && hearing) tell(latest!);
        else goesOn();
        return;
      }
      broken = null;
      show({ muted: false, problem: null, note: null });
      wants = work;
      // It listens as soon as nothing is said any more; what still waits, as it was refused before, is sent first.
      if (still) void (work ? hear() : next());
    },
    /** Sends what was heard and not sent when the microphone was turned off, or forgets it. */
    release(send: boolean) {
      const { held } = shown;
      if (!held) return;
      show({ held: "" });
      if (!send) return;
      // What they are saying, or have just said, isn't dropped for it: both are sent together.
      if (turn && (spoke || finished) && !(work && cancelWords(held))) return show({ waiting: [...shown.waiting, held] });
      if (work || untold) return meanwhile(held);
      hush();
      options.onSpeech?.();
      fresh(held, true);
    },
    /** Forgets what waits for the end of the answer. */
    forget() {
      show({ waiting: [] });
    },

    answer,

    /**
     * The answer that had stopped to ask whether it may look something up goes on, in the place where it stopped. What it
     * says now is another text, read from its beginning. Whoever was being listened to isn't any more: the yes or the no
     * came by a press, or was what they said. `without`: they said no, and it goes on without the web.
     */
    resumed(without = false) {
      if (is("starting") || is("paused") || is("over")) return;
      deaf();
      hush();
      // What it changed before it stopped was said, and is not said again when it shows the same changes once more.
      const before = asking ? toldMade : toldBefore;
      anew();
      toldMade = before;
      toldBefore = new Set();
      seen = true;
      show({ state: "thinking", problem: null, since: Date.now() });
      // So that the person knows what was taken: the answer itself may be a while.
      if (without) return say([words("ai.voice.notWeb")]);
      agrees = true;
      goesOn();
    },

    /**
     * The answer that was read is no longer in the conversation: that was read anew after an error, or emptied, or is another
     * one. What it shows now says what became of the question, and the microphone rests until the person goes on.
     */
    gone() {
      if (!work && !untold) return;
      if (turn) answered();
      else pause();
    },

    /** Ends it: the microphone and the voice stop at once. */
    end,
  };
}

export type VoiceChatEngine = ReturnType<typeof createVoiceChat>;
