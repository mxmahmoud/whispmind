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
 * The microphone and the voice never have the room both at once: `hear` alone opens the one, and `say` closes it for the other. But where the
 * person wants to interrupt by speaking, and the device can tell the two voices apart (over.ts), the microphone is watched while it reads: it is
 * open for how loud it is, and nothing of that is recorded or sent. Once somebody speaks, the voice is held and they are listened to. Was it
 * a noise, it goes on from the beginning of the sentence.
 *
 * Where the speech service finds the language out by itself (`heardIn`), the chat goes on in the one it has just heard: its own sentences and
 * the voice of the device. An answer goes to its end in the language it was asked in, also after a "yes" or a "no" to what it asks.
 */
import { actsOnAnswer, agreeWords, applyWords, cancelWords, consentWords, echoes, heardOver, t, tIn, type Locale, type MessageKey, type SpokenIn } from "@whispmind/shared";
import { EarError, type Ear, type Turn } from "./ear";
import { voiceLanguage } from "./language";
import { failedText, silentText, type Mouth, type MouthOptions } from "./mouth";
import { createFinder, createNotice, type Notice } from "./over";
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
  /** Who speaks now interrupts it, without a press. */
  overheard: boolean;
  /** It only tries whether it can be interrupted by speaking here. */
  tries: boolean;
  /** The language it speaks now. */
  language: Locale;
  /** The speech service took no recording of what was said last: it is kept, to be sent again. */
  unsent: boolean;
}

/** Why the conversation didn't take what was said. */
export interface Refusal {
  /** Something is still being written in it: it takes the words later. */
  busy?: boolean;
  /** Any other reason, in words. */
  why?: string;
}

/** What was said and not understood. `early`: before the answer was there that was worked on. */
interface Unsent {
  again: () => Turn;
  early: boolean;
}

/** What a voice chat hands on to the one that takes its place when another language is chosen, or something else hears from now on. */
export interface VoiceKept {
  muted: boolean;
  held: string;
  waiting: string[];
  /** It was said why a suggested change waits. */
  toldWhy: boolean;
  /** The assistant has asked for a yes or a no, and waits for it. */
  asking: boolean;
  unsent: Unsent | null;
  /** Why what was said last wasn't understood, in words, where it is to be said once more. */
  lost: string | null;
}

export interface VoiceChatOptions {
  ear: Ear;
  /** What reads, in this language. */
  mouth: (on: Omit<MouthOptions, "fetchSound" | "context" | "language">, language: Locale) => Mouth;
  /** The language its own sentences are said in, and answers are cut into sentences for, until another one is heard; absent: the one listened in now. */
  language?: Locale;
  /** Something to know from the beginning, that stops nothing. */
  note?: string | null;
  /** Whether anybody can be listened to now, asked before the microphone is. */
  ready: () => boolean;
  /** Whether the conversation takes a question now: asked before it is sent what waited. */
  free?: () => boolean;
  /**
   * Asked each time before it listens: true when another chat takes the place of this one, as another language was chosen, or something else
   * hears from now on. Whoever says so has ended this one.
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
  /** Whether the speech service refused this one recording: another time, it only would again. */
  onlyThis?: (error: unknown) => boolean;
  /** What was said last is asked for once more, as this chat's ear can't take a recording: once anything is understood, that is of no use any more. */
  saysAgain?: boolean;
  /** Whether the person wants to interrupt it by speaking, on this device: asked each time it begins to read. */
  talksOver?: () => boolean;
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
/** Nobody interrupts it this soon after it began to read: a device may take a moment to tell its voice from others (ms). */
const SETTLE_MS = 500;
/** How long the word may go on that interrupted it in a try (ms). */
const TRIED_MS = 1000;
/** After so many noises that were taken for somebody, the rest of the answer is read without listening. */
const MOST_NOISES = 3;

export function createVoiceChat(options: VoiceChatOptions) {
  const { ear, kept } = options;
  /** What it speaks: its own sentences, and the answers to what was said in it. */
  let language = options.language ?? voiceLanguage();
  /** What the newest question was asked in: its answer is cut into sentences and read in that. */
  let askedIn = language;
  /** What was said last was in, where that is found out: only the words of that language are a yes, a no or an "apply it". */
  let spokenIn: SpokenIn | undefined;
  /** A sentence of its own, in the language it speaks: that of the interface may be another one. */
  const words = (key: MessageKey, params?: Record<string, string | number>) => tIn(language, key, params);
  let shown: VoiceShown = {
    state: "starting",
    heard: "",
    problem: null,
    note: options.note ?? null,
    aside: false,
    since: null,
    waiting: kept?.waiting ?? [],
    muted: kept?.muted ?? false,
    held: kept?.held ?? "",
    offers: false,
    overheard: false,
    tries: false,
    language,
    unsent: !!kept?.unsent,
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
  /** What was said last and couldn't be understood, and why. */
  let unsent = kept?.unsent ?? null;
  let lost: string | null = null;
  /** Its recording is kept until the speech service takes it, and the window says so. */
  let waits = false;
  /** Ends the watch on the microphone while it reads. */
  let unwatch: (() => void) | null = null;
  /** Somebody has begun to speak while it read, and it is held until it is known what that was: what it was saying, and what stood in the window. */
  let over: { saying: { now: string; around: string }; heard: string } | null = null;
  /** How often that was nothing, in this answer. */
  let noises = 0;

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
    unwatched();
    mouth?.stop();
    mouth = over = null;
    still = true;
    if (shown.tries) show({ tries: false });
  };
  /** The microphone is no longer watched: nothing is read any more, or it is turned off. */
  const unwatched = () => {
    unwatch?.();
    unwatch = null;
    if (shown.overheard) show({ overheard: false });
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
    noises = 0;
    latest = repeat = null;
    claimed = 0;
    wholeAt = -1;
    askedIn = language;
    // What is kept was said before that, whenever it is sent.
    if (unsent) unsent = { ...unsent, early: true };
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
    if (waits) waitsFor(null);
  };
  /** The same for what goes on by itself: a recording that is kept until the service takes it stays. What is in it was said before that. */
  const deafButKeeping = () => {
    if (waits && finished) early = true;
    else deaf();
  };
  /** The speech service takes no recording just now: this one is sent again in so many seconds; null: it is on its way, or forgotten. */
  const waitsFor = (seconds: number | null) => {
    waits = seconds !== null;
    show({ note: seconds === null ? null : t("ai.voice.sendsAgain", { seconds }) });
    if (!waits || !over) return;
    // Nobody waits so long for the rest of an answer. What they said comes after it.
    early = true;
    readOn();
  };
  /** Off as it says, and not only unheard: the sign of the microphone goes out. */
  const letGo = () => {
    unwatched();
    ear.rest();
    given = false;
  };
  const pause = (more: Partial<VoiceShown> = {}) => {
    if (waits && turn?.again) unsent = { again: turn.again, early: true };
    deaf();
    hush();
    round++;
    answered();
    letGo();
    show({ state: shown.muted ? "muted" : "paused", unsent: !!unsent, ...more });
  };

  /**
   * The one way to the microphone. Whoever wants the person to be listened to comes through here, for whatever reason, and here alone
   * it is decided whether it may be opened: never while the person has turned it off. What is being said is cut off.
   */
  async function hear(): Promise<void> {
    if (is("over")) return;
    // Somebody is speaking, or what they said is still being understood: it goes on from there.
    if (turn && (spoke || finished)) return void (is("speaking") && show({ state: "thinking" }));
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
      show({ state: work ? "thinking" : "starting", problem: null, ...(is("starting") ? {} : { note: null }) });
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

  /** The microphone is had, asked for if need be. */
  async function had(): Promise<boolean> {
    if (given) return true;
    try {
      await (opening ??= ear.open().finally(() => (opening = null)));
    } catch {
      // It is told when they are to be listened to, and not asked for again in this answer.
      noises = MOST_NOISES;
      return false;
    }
    if (is("over")) return false;
    // As in `hear`: nobody would know that it is open.
    if (shown.muted || is("paused")) letGo();
    return (given = !shown.muted && !is("paused"));
  }

  /** Has the microphone watched while it reads, where the person wants to interrupt by speaking: turned off, it stays so. */
  async function watch() {
    const wanted = () => !unwatch && !!ear.watch && !!options.talksOver?.() && !shown.muted && !broken && noises < MOST_NOISES && !listens() && !still;
    if (!wanted() || !(await had()) || !wanted()) return;
    const from = Date.now() + SETTLE_MS;
    const notice = createNotice();
    unwatch = ear.watch!((level, now) => void (now >= from && notice(level, now) && !listens() && speaksOver()));
    show({ overheard: true });
  }

  /** Somebody speaks while it reads: it is silent at once, and hears them. What that was is known once it is understood. */
  function speaksOver() {
    over = { saying: mouth?.saying() ?? { now: "", around: "" }, heard: shown.heard };
    mouth?.hold();
    clearTimeout(quiet);
    listen(true);
    unwatched();
  }

  /** It was nothing that is for the assistant: it reads on, from the beginning of the sentence, and then what came meanwhile. */
  function readOn(noise = false) {
    const { heard } = over!;
    over = null;
    if (noise) noises++;
    show({ state: still ? "thinking" : "speaking", heard, ...(noises === MOST_NOISES && noise ? { note: t("ai.voice.overNoise") } : {}) });
    mouth?.go();
    if (untold || (work && latest)) tell(latest!);
    goesOn();
    void watch();
  }

  /** `goesOn`: they speak already, over what it reads. */
  function listen(goesOn = false) {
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
      { once: during, ...(goesOn ? { goesOn } : {}) },
    ));
    if (goesOn) {
      begins();
      show({ note: null });
    }
    understand(mine);
  }

  /** Goes on with what a turn comes to. */
  function understand(mine: Turn) {
    mine.text.then(
      (text) => {
        if (turn !== mine) return;
        turn = null;
        lost = null;
        if (text && options.saysAgain && unsent) {
          unsent = null;
          show({ unsent: false });
        }
        if (over) return overhears(text);
        if (!text) nobodySpoke();
        else if (early) meanwhile(text);
        else fresh(text);
      },
      (e: unknown) => {
        if (turn !== mine) return;
        const { again } = mine;
        deaf();
        // The recording is all there is of what they said.
        // Said over what was read, it was said before what is read now, which may end with a question: it is no yes to that.
        if (again && !options.onlyThis?.(e)) unsent = { again, early: early || !!over };
        lost = again ? options.describe(e) : null;
        show({ unsent: !!unsent });
        failed(e);
      },
    );
  }

  /** What was said while it read: for the assistant, or nothing. */
  function overhears(text: string) {
    const { saying } = over!;
    const shallI = last === words("ai.voice.shallI") && saying.now === last;
    const heard = heardOver(text, saying.around, spokenIn);
    // The question about the web has a "no" in it as well ("Say yes or no"): theirs is one all the same.
    const no = consentWords(heard || text, spokenIn) === "no" && (shallI || asking);
    const said = heard || (no ? text : "");
    // They didn't let it ask to the end. That is enough for a no, and for nothing else, also not for "search it": it may have heard itself.
    if (!said || (asking && consentWords(said, spokenIn) === "yes")) return readOn(true);
    // Where it asks nothing, "search the web" is a question of its own, and no yes to what stands in the conversation from before.
    unvoiced ||= !asking && consentWords(said, spokenIn) === "yes";
    // And a yes said later is none to the question that was cut off.
    const refuses = shallI && no;
    silence();
    offered = refuses && !early;
    if (early) meanwhile(said);
    else fresh(said);
  }

  /** The language changes with what is said, where that is found out: not for a yes or a no to what an answer asks, as that one goes on. */
  function goOn(text: string) {
    if (!spokenIn || spokenIn === "other" || spokenIn === language || (asking && consentWords(text, spokenIn))) return;
    language = spokenIn;
    show({ language });
  }

  function nobodySpoke() {
    // It was kept for a while, and an answer is read by now: to its end.
    if (!still && !work && !untold) return void watch();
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
    if (over) {
      // Nobody knows whether that was somebody. The rest of the answer isn't lost for it, and what is wrong comes after that.
      broken = why;
      letGo();
      show({ problem: why });
      return readOn();
    }
    // Something else hears them from now on. It can't take a recording: they are asked to say it once more.
    if (lost && !work && !untold && options.another?.()) return;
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
    goOn(text);
    // What the assistant asks about the web comes first: a yes is one to that.
    const offer = offered && !asking;
    const answers = consentWords(text, spokenIn);
    const acting = actsOnAnswer(text, spokenIn);
    // It heard itself.
    const acts = acting || ((offer || asking) && (agreeWords(text, spokenIn) || answers !== null));
    if (acts && !sent && spokeAt - saidAt < ECHO_MS && echoes(text, last)) return void next();
    // "Stop", right after a press had made it silent.
    const enough = interrupted && !asking && !acting && cancelWords(text, spokenIn) !== null;
    interrupted = wants = false;
    if (enough) {
      offered = false;
      return next();
    }
    const plainly = applyWords(text, spokenIn);
    const applied = plainly || (offer && agreeWords(text, spokenIn)) ? options.apply?.(!plainly) : null;
    if (applied) return void act(text, applied);
    // "Annulla" is how one turns it down, and also how one takes back what was made beside it, where the voice has just said so.
    if (offer && (answers === "no" || cancelWords(text, spokenIn)) && !(latest?.undo && acting)) {
      say([words("ai.voice.wont")]);
      return voice().end();
    }
    const { waiting } = shown;
    // What still waits was said before, and goes first; a yes, a no or an "undo" goes alone.
    if (!waiting.length || asking || acting || answers) return void send(text, unvoiced || onlyLooksIt(text));
    show({ waiting: [] });
    void send([...waiting, text].join("\n"), true);
  }
  /** What looks like a yes or a no, and is a word of the language it was said in: the conversation knows those of all, and is told that this is none. */
  const onlyLooksIt = (text: string) => consentWords(text) !== null && consentWords(text, spokenIn) === null;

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
    say(asking && latest?.consent ? [...said, ...webQuestion(latest.consent)] : said);
    voice().end();
  }

  /**
   * What was said while an answer was worked on, of which the person knew nothing then: words that end the work, or a question for later.
   * A yes, an "undo" or an "apply it" would be taken for one to an answer that they hadn't heard: these don't count.
   */
  function meanwhile(text: string) {
    const end = cancelWords(text, spokenIn);
    if (end) {
      // "Stop", said to a voice that read aloud, is about the reading.
      if (work && !cancelled && (end === "cancel" || (end === "stop" && !silenced))) {
        goOn(text);
        return cancel();
      }
      silenced ||= end === "quiet" || !work;
      return onward();
    }
    const yes = consentWords(text, spokenIn);
    // A yes to nothing.
    if (yes === "yes") return onward();
    if (yes || actsOnAnswer(text, spokenIn)) {
      if (work && !cancelled) return remark([words("ai.voice.stillAtIt")]);
      if (!yes) repeat = text;
      return onward();
    }
    goOn(text);
    show({ waiting: [...shown.waiting, text], heard: "" });
    // Once the answer is read, where that was told meanwhile.
    if (!work && !untold && !still) return;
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
    // Who is speaking goes on being listened to, and the window says so: a press ends what they say, and doesn't drop it.
    if (tries < FREE_TRIES && !(turn && spoke && !finished)) show({ state: "thinking" });
  }
  function later(tries: number, ms = FREE_MS) {
    clearTimeout(retry);
    // Nobody is cut off by it.
    retry = setTimeout(() => (mouth || (turn && (spoke || finished)) ? later(tries) : next(tries + 1)), ms);
  }

  async function send(question: string, before: boolean) {
    const goesOnListening = wants;
    const inLanguage = spokenIn;
    toldBefore = asking ? toldMade : new Set();
    deafButKeeping();
    hush();
    anew();
    wants = goesOnListening;
    const mine = ++round;
    show({ state: "thinking", heard: question, ...(waits ? {} : { note: null }), since: Date.now() });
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
    if (taken !== true) return refused(question, before, taken || {}, inLanguage);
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
  function refused(question: string, before: boolean, { busy, why }: Refusal, inLanguage?: SpokenIn) {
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
    const acting = actsOnAnswer(question, inLanguage);
    if (!before && (acting || consentWords(question, inLanguage))) {
      if (speaks) return void (repeat = acting ? question : null);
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
  const voice = (inLanguage = language): Mouth => {
    const on = {
      onStart: () => {
        still = false;
        show({ state: "speaking", aside: aside() });
        void watch();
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
        unwatched();
        mouth = null;
        still = true;
        saidAt = Date.now();
        offered = last === words("ai.voice.shallI");
        if (rests) pause();
        else next();
      },
      onFallback: (e: unknown) => show({ note: failedText(e, options.describe) }),
      onSilent: (failed?: unknown) => {
        // Nobody has heard a question.
        last = "";
        show({ note: silentText(failed, options.describe) });
      },
    };
    return (mouth ??= options.mouth(on, inLanguage));
  };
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
   * be: it would hear itself. `inLanguage`: what they are in, for a voice that begins with them.
   */
  function say(sentences: string[], own = false, inLanguage = language) {
    clearTimeout(quiet);
    if (!turn || !finished) deaf();
    apart = own && (still || apart);
    offered = false;
    last = sentences.at(-1) ?? last;
    if (sentences.length) still = false;
    if (!is("speaking")) show({ state: "thinking" });
    if (shown.aside !== aside()) show({ aside: aside() });
    voice(inLanguage).add(sentences);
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
      // What is kept until the speech service takes it may be understood only in a minute: nobody waits so long for the answer.
      const later = waits && finished;
      if (turn && (spoke || finished) && !later) {
        answered();
        untold = true;
        return;
      }
      // Nobody speaks, and there is nothing to tell them: they are simply listened to.
      if (!news(a) && !(later && mouth)) {
        answered();
        // In another language, if one was chosen meanwhile.
        return void (later || options.another?.());
      }
    }
    tell(a);
  }

  /** Sentence by sentence where somebody may speak over it: after a "yes" that came too soon, not all of it is said again. */
  const webQuestion = (about: NonNullable<VoiceAnswer["consent"]>): string[] => {
    const all = about.words ? words("ai.voice.askWebFor", { words: about.words }) : words("ai.voice.askWeb");
    // Both end with the same sentences; what would be searched for may hold any mark.
    const more = options.talksOver?.() ? words("ai.voice.askWeb").split(/(?<=[.?؟]) (?=\S)/).slice(1) : [];
    return more.length && all.endsWith(more.join(" ")) ? [all.slice(0, -more.join(" ").length).trim(), ...more] : [all];
  };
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
      say([...ofMade(a), ...webQuestion(a.consent)]);
      return voice().end();
    }
    // The person has stopped the reading, or has said what comes next: they hear what came of it, and not all of it.
    if (silenced || shown.waiting.length) {
      if (!a.done) return between();
      const [short, inLanguage] = inShort(a);
      answered();
      say(short, false, inLanguage);
      return voice().end();
    }
    if (a.lost && !a.done) {
      // Said once, as one more sentence of what is read: the answer may still come, and is then read after it.
      if (!told.has("lost")) say([words("ai.voice.lost")], true);
      told.add("lost");
      writing = false;
      return between();
    }
    const ready = sentencesToRead(a.text, whole(a), askedIn);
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
    const before = toldMade.size || wholeAt < 0 ? ready.length : sentencesToRead(a.text.slice(0, wholeAt), true, askedIn).length;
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

  /** What came of an answer, for who has something else in mind by now, and in which language: of what it says itself, one sentence at most. */
  function inShort(a: VoiceAnswer): [string[], Locale] {
    const { length: more } = shown.waiting;
    // Where the next question follows at once, nobody can say "undo" or "add it anyway" to this one.
    const made = ofMade(a).filter((sentence) => !more || sentence !== words("ai.voice.there"));
    const all = [...made, ...(made.length && a.undo && !more ? [a.undo] : []), ...ofEnd(a, more > 0)];
    return all.length || silenced ? [all, language] : [unread(sentencesToRead(a.text, true, askedIn)).slice(0, 1), askedIn];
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

  /** The person doesn't want to hear the rest. */
  function silence() {
    if ((is("speaking") || !still) && !aside()) {
      interrupted = true;
      // It is still being worked on, or has just ended: the person can read the rest.
      silenced = work || untold;
    }
    hush();
    broken = null;
  }

  /** Silent and listening, at once: what is worked on goes on. */
  function interrupt() {
    silence();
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

  /** What was said of a try that showed that they can interrupt it here. It is another thing once that is turned on. */
  let worked = "";
  const itWorks = () => (worked = t(options.talksOver?.() ? "ai.voice.overWorks" : "ai.voice.overWorksOff", { name: t("ai.voice.over") }));
  /**
   * Tries whether the person can interrupt it by speaking, here: it says a sentence while they are silent, and finds out how loud this device
   * hears it, and another one that they are to interrupt. Nothing of that is recorded or sent. A press ends it.
   */
  async function tryOver() {
    if (!ear.watch || !options.ready() || shown.muted || work || untold || !(is("listening") || is("paused")) || (turn && (spoke || finished))) return;
    broken = null;
    // Let go of meanwhile, it is asked for as ever: a phone may cover the page for that, and it may be refused.
    if (!given) await hear();
    if (!given || !is("listening") || (turn && (spoke || finished))) return;
    deaf();
    hush();
    const mine = ++round;
    const ended = () => mine !== round || !is("speaking");
    show({ state: "speaking", problem: null, note: null, offers: false });
    /** Says it, and whether `notice` told of somebody before its end; null: it can't be heard here. */
    const says = (key: MessageKey, notice: Notice) =>
      new Promise<boolean | null>((resolve) => {
        const sentence = words(key);
        show({ tries: true });
        let from = Infinity;
        const ends = (somebody: boolean) => {
          hush();
          resolve(from === Infinity ? null : somebody);
        };
        unwatch = ear.watch!((level, now) => void (now >= from && notice(level, now) && ends(true)));
        mouth = options.mouth(
          {
            onStart: () => void (from = Date.now() + SETTLE_MS),
            onDone: () => ends(false),
            onFallback: (e) => show({ note: failedText(e, options.describe) }),
            onSilent: (failed) => show({ note: silentText(failed, options.describe) }),
          },
          language,
        );
        show({ heard: sentence });
        mouth.add([sentence]);
        mouth.end();
      });
    const finder = createFinder();
    const spoken = await says("ai.voice.overTry", (level, now) => (finder.hear(level, now), false));
    if (ended()) return;
    const level = spoken === null ? null : finder.found();
    const heard = level === null ? null : await says("ai.voice.overTryNow", createNotice(level));
    if (ended()) return;
    const means = () => (heard ? itWorks() : t(level === null ? "ai.voice.overItself" : "ai.voice.overUnheard", { name: t("ai.voice.over") }));
    show({ heard: "", ...(spoken === null ? {} : { note: means() }) });
    // Their "stop" was for the try: they say it to its end before they are listened to, and it is no question.
    if (heard) await new Promise((resolve) => setTimeout(resolve, TRIED_MS));
    if (ended()) return;
    interrupted = !!heard;
    void next();
  }

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    shown: () => shown,
    /** Whether an answer is worked on or read, or it asks for a yes or a no. */
    answering: () => work || untold || !!over || ((is("thinking") || is("speaking")) && !turn),
    /** What is handed on to the chat that takes the place of this one. */
    kept: (): VoiceKept => ({ muted: shown.muted, held: shown.held, waiting: shown.waiting, toldWhy, asking, unsent, lost }),
    /** The language of what is said now, told before its words are known. */
    heardIn: (language: SpokenIn) => void (spokenIn = language),
    waitsFor,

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
    tryOver,
    /** The person wants to interrupt it by speaking from now on, or no longer. */
    overChanged() {
      // They did what the try has just told them to.
      if (worked && shown.note === worked) show({ note: itWorks() });
      if (options.talksOver?.()) void watch();
      else unwatched();
    },

    /**
     * Turns the microphone off, or on again. Off, it is let go of at once and nothing opens it (see `hear`), while the voice goes on
     * reading and the work goes on. What was heard until then isn't sent: it stays in sight.
     */
    mute(off = !shown.muted) {
      if (is("over") || off === shown.muted) return;
      if (off) {
        const hearing = turn && !finished;
        const { heard, held } = shown;
        const waits = is("listening") || is("starting") || is("paused") || shown.tries;
        if (shown.tries) {
          round++;
          hush();
        }
        // Also who was about to be listened to isn't any more.
        if (!turn || !finished) deaf();
        letGo();
        // A speech service has no words of it yet, and gets none: it is said that they are gone.
        const note = hearing && spoke && !heard ? t("ai.voice.cutOff") : null;
        show({ muted: true, note, ...(hearing ? { heard: "", held: [held, heard].filter(Boolean).join(" ") } : {}), ...(waits ? { state: work || untold ? "thinking" : "muted" } : {}) });
        if (over && !turn) readOn();
        else if (untold && hearing) tell(latest!);
        else goesOn();
        // What is read after that may have put its own in the place of it.
        if (note && shown.note !== note) show({ note });
        return;
      }
      broken = null;
      show({ muted: false, problem: null, note: null });
      wants = work;
      // It listens as soon as nothing is said any more; what still waits, as it was refused before, is sent first.
      if (still) void (work ? hear() : next());
      else void watch();
    },
    /** Sends what was heard and not sent when the microphone was turned off, or forgets it. */
    release(send: boolean) {
      const { held } = shown;
      if (!held) return;
      show({ held: "" });
      if (!send) return;
      // What they are saying, or have just said, isn't dropped for it: both are sent together.
      if (turn && (spoke || finished) && !(work && cancelWords(held, spokenIn))) return show({ waiting: [...shown.waiting, held] });
      if (work || untold) return meanwhile(held);
      hush();
      options.onSpeech?.();
      fresh(held, true);
    },
    /** Sends the recording that the speech service didn't take once more, or forgets it. */
    resend(send: boolean) {
      // What they are saying, or have just said, comes first.
      if (!unsent || (send && turn && (spoke || finished))) return;
      const { again, early: before } = unsent;
      unsent = lost = null;
      show({ unsent: false });
      if (!send) return;
      broken = null;
      deaf();
      if (!work) hush();
      early = before;
      spoke = finished = true;
      show({ problem: null, note: null, ...(still ? { state: "thinking" } : {}) });
      understand((turn = again()));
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
      deafButKeeping();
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
      if (over) hush();
      if (turn) answered();
      else pause();
    },

    /** Ends it: the microphone and the voice stop at once. */
    end,
  };
}

export type VoiceChatEngine = ReturnType<typeof createVoiceChat>;
