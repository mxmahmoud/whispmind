/**
 * The ways to hear a person: a recording of each turn, which a speech service turns into text (through our server), and a
 * recognition: the browser's own, or the phone's through the Android app (phone.ts). All are the same to the voice chat
 * and to the voice command: an Ear.
 */
import { t } from "@whispmind/shared";
import { inDesktopApp } from "../../lib/whispmindApp";
import { voiceLanguage } from "./language";
import { createPause, PAUSE_MS, WORDS_PAUSE_MS } from "./pause";
import { wakeSound } from "./sound";

/** Why nothing is heard any more, for the words that tell what to do about it. `idle`: nobody has spoken (IDLE_MS); `away`: the speech service doesn't answer. */
export type EarTrouble = "insecure" | "denied" | "desktopLinux" | "none" | "busy" | "browser" | "idle" | "phone" | "phoneChanged" | "phoneDenied" | "phoneOffline" | "away";

/** A turn nobody speaks in ends after this long: somebody may have walked away from an open microphone (ms). */
export const IDLE_MS = 120_000;

export class EarError extends Error {
  constructor(public trouble: EarTrouble) {
    super(t(`ai.voice.error.${trouble}`));
  }
}

export interface EarEvents {
  /** How loud it is, from 0 to 1 (not known of the browser's recognition). */
  level?: (value: number) => void;
  /** Somebody has begun to speak. */
  speech?: () => void;
  /** They speak just now: told again and again while they do. */
  speaking?: () => void;
  /** What was understood so far, while they still speak (of a speech service only with `holds`, part by part). */
  heard?: (text: string) => void;
  /** With `holds`: the speech service couldn't turn a part into text, not at a second try either. In the text, "…" stands for it. */
  missing?: (error: unknown) => void;
  /** They have finished: the microphone hears nothing more, and the text is on its way. */
  over?: () => void;
}

/** One turn: what a person says until they pause. */
export interface Turn {
  /** The text; "" when nothing was understood. Rejects when it can't be had. Never settles once `drop` was called. */
  text: Promise<string>;
  /** Ends the turn now. `off`: as the microphone is turned off (`rest` follows). What was said until now is in it to its last sound, and nothing after that. */
  finish: (off?: boolean) => void;
  /** Forgets it: nothing more is sent anywhere. */
  drop: () => void;
  /** Once `text` was rejected, where there is a recording: sends that again, as a turn that has finished. */
  again?: () => Turn;
}

export interface Ear {
  /**
   * The microphone stays open without a sign of it, for as long as one likes. Without this, it hears in short sessions, each of which
   * a phone may begin with a sound.
   */
  steady?: boolean;
  /** Asks for the microphone. Rejects with an EarError. */
  open: () => Promise<void>;
  /**
   * `once`: a session in which nobody speaks ends the turn, with no words, and no other is begun. `goesOn`: they speak already, as `watch` has
   * told; what they said until then is in it. Nothing understood ends it at once, as that was a noise, also while it goes on.
   */
  listen: (events: EarEvents, how?: { once?: boolean; goesOn?: boolean }) => Turn;
  /**
   * Opens the microphone for how loud it is and nothing else, while something is read aloud. Nothing is recorded, and nothing leaves the
   * device. Returns what ends it; `listen` does as well. Absent where an ear can't: a recognition hears all there is, the voice that reads
   * too, and its maker may get that.
   */
  watch?: (told: (level: number, now: number) => void) => () => void;
  /** Lets go of the microphone at once, or as soon as the last word is taken from it; `open` asks for it again. What was said to its end before is still understood. */
  rest: () => void;
  /** Lets go of it for good. */
  close: () => void;
}

/** What ends a turn besides a press. */
export interface TurnEnd {
  /**
   * Nothing does: no pause, no silence and no length, until `finish` is called. A speech service, which takes a recording of a minute
   * or so, gets it in parts.
   */
  holds?: boolean;
}

/** Whether the browser can make a recording, which a speech service needs. */
export const canRecord = () => typeof MediaRecorder !== "undefined";
/** Whether the browser gives the microphone to this address at all: over HTTPS, or on this very computer. */
export const canAskMicrophone = () => typeof window !== "undefined" && window.isSecureContext !== false && !!navigator.mediaDevices?.getUserMedia;

// ---------------------------------------------------------------------------------------------------------------------
// A recording for the speech service

/** What browsers record, in the order asked for: Chromium and Firefox the first ones, Safari the last. */
const FORMATS = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/webm", "audio/mp4"];
/** Enough for speech, and small: a minute is 240 KB. */
const BITS = 32_000;
/** How often the microphone's level is looked at (ms). */
const LOOK_MS = 50;
/** While nobody speaks, the recording begins anew this often, so that a long silence is never sent (ms). */
const FRESH_MS = 8_000;
/** The one before goes on for so long then: a word may just have begun, softly, and stands in that one as a whole (ms). */
const ONSET_MS = 500;
/**
 * What was said is sent after so much silence already (ms): most of the time it takes to be understood is over then when the turn is. Once for a
 * turn, as it was for nothing when the person goes on.
 */
const SOONER_MS = 700;
/** What is heard while the microphone is only watched is kept for this long, and then forgotten (ms): so the first word is in the recording. */
const BEHIND_MS = 600;
/** And so much later that is sent then: the end of a word is soft, and a recorder has the last moment only a little later (ms). */
const SOFT_END_MS = 200;
/** A recorder has a sound only so much later (ms): stopped at once, it leaves out up to 0.07 seconds of the last word. */
const HANDS_MS = 100;
/** Who speaks over the voice without a pause for this long has said something that is understood. Music hasn't, nor has a machine (ms). */
const SOMETHING_MS = 5000;
/** A soft voice that was not told from the room is sent all the same when the person ends the turn; silence is not. */
const SOFT = 0.006;

/**
 * A long recording is cut where somebody breathes once a part is this long, and anywhere once it is that long (ms). A silence ends a
 * part before that: it is never sent, and what was said until then is understood while the person thinks.
 */
const PART_MS = 30_000;
const PART_MOST_MS = 50_000;
const BREATH_MS = 600;
const SILENCE_MS = 3000;
/** A part that wasn't understood is sent once more after this long (ms). */
const AGAIN_MS = 1000;
/** Stands in the text for a part that is missing. */
const GAP = "…";

const troubleOf = (e: unknown): EarTrouble => {
  const name = e instanceof Error || e instanceof DOMException ? e.name : "";
  // The web view of the app for Linux refuses without a question: there is no setting to look for.
  if (name === "NotAllowedError" || name === "SecurityError") return inDesktopApp() && /Linux/.test(navigator.userAgent) ? "desktopLinux" : "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "none";
  return "busy";
};

export interface RecorderEarOptions extends TurnEnd {
  /** The sound of the page, woken by the person's press. */
  context: () => AudioContext;
  transcribe: (recording: Blob, signal: AbortSignal) => Promise<string>;
  /** What understands a recording before it is known whether the person goes on (see SOONER_MS); null: nothing is to, this time. */
  sooner?: () => RecorderEarOptions["transcribe"] | null;
  /** The longest turn (seconds). */
  seconds: number;
}

/** A recording that is there already, as a turn that has finished. */
function sentAgain(recording: Blob, transcribe: RecorderEarOptions["transcribe"]): Turn {
  const asked = new AbortController();
  const text = new Promise<string>((resolve, reject) => transcribe(recording, asked.signal).then(resolve, (e) => asked.signal.aborted || reject(e)));
  return { text, finish: () => {}, drop: () => asked.abort(), again: () => sentAgain(recording, transcribe) };
}

export function recorderEar({ context, transcribe, sooner, seconds, holds = false }: RecorderEarOptions): Ear {
  let stream: MediaStream | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let analyser: AnalyserNode | null = null;
  let turn: Turn | null = null;
  /** Forgets the turn that is heard now; null once it is said to its end. */
  let unheard: (() => void) | null = null;
  let closed = false;
  /** Turned off, and silent, but not let go of yet: a recorder still takes the last word from it. */
  let leaving: MediaStream | null = null;
  /** What the microphone heard BEHIND_MS ago, once it was watched; and what ends the watch. */
  let behind: MediaStreamAudioDestinationNode | null = null;
  let unwatch: (() => void) | null = null;
  /** Between two turns the microphone stays given, but hears nothing: asking anew each time would ask the person too. */
  const hearing = (on: boolean, by = stream) => by?.getAudioTracks().forEach((track) => (track.enabled = on));
  const loudness = (samples: Float32Array<ArrayBuffer>) => {
    analyser!.getFloatTimeDomainData(samples);
    return Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
  };

  function watch(told: (level: number, now: number) => void): () => void {
    unwatch?.();
    if (!behind) {
      const delay = context().createDelay(1);
      delay.delayTime.value = BEHIND_MS / 1000;
      behind = context().createMediaStreamDestination();
      source!.connect(delay);
      delay.connect(behind);
    }
    const samples = new Float32Array(analyser!.fftSize);
    hearing(true);
    const timer = window.setInterval(() => told(loudness(samples), Date.now()), LOOK_MS);
    const end = (unwatch = () => {
      window.clearInterval(timer);
      unwatch = null;
    });
    return () => {
      if (unwatch !== end) return;
      end();
      hearing(false);
    };
  }

  function listen(events: EarEvents, { goesOn = false }: { goesOn?: boolean } = {}): Turn {
    turn?.drop();
    unwatch?.();
    const asked = new AbortController();
    const pause = createPause(holds ? BREATH_MS : PAUSE_MS);
    const samples = new Float32Array(analyser!.fftSize);
    const began = Date.now();
    if (goesOn) pause.goesOn(began);
    const own = stream!;
    const heard = goesOn && behind ? behind.stream : own;
    let recorder: MediaRecorder;
    let chunks: Blob[];
    let since = 0;
    /** The recording of before, while the one that was begun anew is young. */
    let older: { recorder: MediaRecorder; chunks: Blob[]; since: number; loudest: number } | null = null;
    let loudest = 0;
    let spoke = goesOn;
    let state: "hearing" | "ending" | "gone" = "hearing";
    let settle: { resolve: (text: string) => void; reject: (e: unknown) => void };
    const text = new Promise<string>((resolve, reject) => (settle = { resolve, reject }));
    /** What was said until `at`, on its way to be understood already; and whether that was tried in this turn. */
    let guess: { at: number; text: Promise<string>; stop: () => void } | null = null;
    let guessed = false;
    /** With `goesOn`: it was asked whether this is somebody who speaks. */
    let doubted = false;
    /** Told when the recorder has handed over what it has. */
    const handed: (() => void)[] = [];
    /** With `holds`: when somebody was last heard, and the parts sent, as text; undefined: not known yet; null: it can't be had. */
    let heardAt = 0;
    const parts: (string | null | undefined)[] = [];
    let whole = false;
    let why: unknown;

    /** What is understood from the beginning on: a part whose turn hasn't come waits for those before it. */
    const understood = () => {
      const next = parts.indexOf(undefined);
      const known = next < 0 ? parts : parts.slice(0, next);
      return known.some((part) => part) ? known.map((part) => part ?? GAP).filter(Boolean).join(" ") : "";
    };
    const conclude = () => {
      if (!whole || parts.includes(undefined)) return;
      if (parts.length && parts.every((part) => part === null)) settle.reject(why);
      else settle.resolve(understood());
    };
    const send = async (recording: Blob) => {
      if (!recording.size) return;
      const n = parts.push(undefined) - 1;
      const understand = () => transcribe(recording, asked.signal);
      try {
        const said = await understand().catch(async () => {
          await new Promise((resolve) => window.setTimeout(resolve, AGAIN_MS));
          return state === "gone" ? "" : understand();
        });
        parts[n] = said.trim();
      } catch (e) {
        parts[n] = null;
        why = e;
      }
      if (state === "gone") return;
      if (parts[n] === null) events.missing?.(why);
      const so = understood();
      if (so) events.heard?.(so);
      conclude();
    };

    const record = () => {
      const type = FORMATS.find((f) => MediaRecorder.isTypeSupported(f));
      const mine: Blob[] = (chunks = []);
      recorder = new MediaRecorder(heard, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: BITS });
      recorder.ondataavailable = (e) => {
        mine.push(e.data);
        for (const told of handed.splice(0)) told();
      };
      since = Date.now();
      loudest = 0;
      recorder.start();
    };
    /** Nobody needs this one any more. */
    const forget = (one?: MediaRecorder) => {
      if (!one) return;
      one.ondataavailable = one.onstop = null;
      if (one.state !== "inactive") one.stop();
    };
    /** Somebody has begun to speak since the recording was begun anew: the one before goes on in its place. */
    const goBack = () => {
      if (!older) return;
      forget(recorder);
      const now = loudest;
      ({ recorder, chunks, since, loudest } = older);
      loudest = Math.max(loudest, now);
      older = null;
    };
    const typeOf = () => recorder.mimeType.split(";")[0] || "audio/webm";
    /** Sends what was recorded so far. The next part is recorded from before this one ends, so that no word falls between two. */
    const cut = () => {
      const [last, mine, type] = [recorder, chunks, typeOf()];
      record();
      last.onstop = () => state !== "gone" && void send(new Blob(mine, { type }));
      last.stop();
      spoke = false;
      pause.again();
    };
    /** What was recorded so far, while it goes on. */
    const soFar = () => {
      const [mine, type] = [chunks, typeOf()];
      return new Promise<void>((resolve) => {
        handed.push(resolve);
        recorder.requestData();
      }).then(() => new Blob(mine, { type }));
    };
    /** Something was heard since, however short. */
    const heardSince = (at: number) => {
      const now = Date.now();
      return now - pause.quietFor(now) > at;
    };
    /** They may be done: what they said is understood while it is waited for whether they go on. */
    const understandSooner = () => {
      guessed = true;
      const understand = sooner?.();
      if (!understand) return;
      const stop = new AbortController();
      const at = Date.now();
      const text = soFar().then((recording) => understand(recording, stop.signal));
      guess = { at, text, stop: () => stop.abort() };
      text.then(
        (said) => void (goesOn && !said && guess?.at === at && !heardSince(at) && finish()),
        () => {},
      );
    };
    /** It goes on and on: is that somebody? */
    const doubt = () => {
      doubted = true;
      const understand = sooner?.();
      if (!understand) return;
      soFar()
        .then((recording) => understand(recording, asked.signal))
        .then(
          (said) => {
            if (said || state !== "hearing") return;
            guess?.stop();
            guess = { at: Infinity, text: Promise.resolve(""), stop: () => {} };
            finish();
          },
          () => {},
        );
    };
    /** This turn needs the microphone no more. By now it may be let go of, and another one be open. */
    const leave = () => {
      if (stream === own) hearing(false);
      else if (leaving === own) own.getTracks().forEach((track) => track.stop());
      if (leaving === own) leaving = null;
    };
    const drop = () => {
      if (state === "gone") return;
      state = "gone";
      window.clearInterval(timer);
      leave();
      asked.abort();
      guess?.stop();
      forget(recorder);
      forget(older?.recorder);
      chunks = [];
    };
    const finish = (off = false) => {
      if (state !== "hearing") return;
      state = "ending";
      if (off) {
        hearing(false, own);
        // What is heard a moment later needs the microphone no more.
        if (heard === own) leaving = own;
      }
      unheard = null;
      window.clearInterval(timer);
      forget(older?.recorder);
      // Too short for a word, it may be one all the same ("no"): all of it is sent then.
      if (guess && heardSince(guess.at)) {
        guess.stop();
        guess = null;
      }
      events.over?.();
      const type = typeOf();
      recorder.onstop = () => {
        // Once: it stops by itself as well, when the microphone is taken away.
        recorder.onstop = null;
        leave();
        const recording = new Blob(chunks, { type });
        chunks = [];
        if (holds) {
          if (spoke) void send(recording);
          whole = true;
          return conclude();
        }
        if (!spoke || !recording.size) return settle.resolve("");
        mine.again = () => sentAgain(recording, transcribe);
        const understand = () => (state === "gone" ? "" : transcribe(recording, asked.signal));
        (guess ? guess.text.catch(understand) : Promise.resolve(understand())).then(
          (said) => {
            // It was of use: nobody gives it up any more.
            guess = null;
            settle.resolve(said);
          },
          (e: unknown) => state !== "gone" && settle.reject(e),
        );
      };
      const stop = () => {
        if (state === "gone") return;
        if (recorder.state !== "inactive") recorder.stop();
        else recorder.onstop?.(new Event("stop"));
      };
      // What was said in the last moment is still to come.
      const quiet = pause.quietFor(Date.now());
      const behindMs = heard === own ? 0 : BEHIND_MS;
      const late = guess ? 0 : off ? behindMs + HANDS_MS - Math.max(0, quiet - SOFT_END_MS) : behindMs ? behindMs - quiet : 0;
      if (late > 0) window.setTimeout(stop, late);
      else stop();
    };
    const look = () => {
      // Without its sound (no speakers, a call that came in) a page can't tell speech from silence: the person's press can.
      const deaf = context().state !== "running";
      const level = loudness(samples);
      loudest = Math.max(loudest, deaf ? 1 : level);
      events.level?.(Math.min(1, level * 6));
      const now = Date.now();
      // Nobody is taken to be silent who can't be heard here.
      const is = holds && deaf ? "speaking" : pause.hear(level, now);
      if (is !== "quiet" || pause.isLoud()) goBack();
      else if (older && now - since >= ONSET_MS) {
        forget(older.recorder);
        older = null;
      }
      if (is !== "quiet" && !spoke) {
        spoke = true;
        events.speech?.();
      }
      if (is === "speaking") {
        heardAt = now;
        events.speaking?.();
      }
      if (guess && pause.wordAt() > guess.at) {
        // They went on.
        guess.stop();
        guess = null;
      } else if (!holds && !guessed && pause.quietFor(now) >= SOONER_MS + (heard === own ? 0 : SOFT_END_MS)) understandSooner();
      else if (goesOn && !doubted && now - began >= SOMETHING_MS && is === "speaking") doubt();
      // The microphone was taken away: pulled out, or refused in the middle.
      if (own.getAudioTracks().some((track) => track.readyState === "ended")) {
        if (spoke || parts.length) return finish();
        drop();
        return settle.reject(new EarError(now - began < 1000 ? "busy" : "none"));
      }
      if (holds) {
        const long = now - since;
        if (spoke && (now - heardAt >= SILENCE_MS || (long >= PART_MS && is === "over") || long >= Math.min(PART_MOST_MS, seconds * 1000))) return cut();
      } else if (is === "over" || (spoke && now - since >= seconds * 1000)) return finish();
      if (!spoke && !holds && now - began >= IDLE_MS) {
        drop();
        return settle.reject(new EarError("idle"));
      }
      if (!spoke && !older && !pause.isLoud() && now - since >= (deaf ? seconds * 1000 : FRESH_MS)) {
        older = { recorder, chunks, since, loudest };
        record();
      }
    };

    hearing(true);
    if (context().state !== "running") wakeSound();
    record();
    const timer = window.setInterval(look, LOOK_MS);
    const pressed = (off?: boolean) => {
      goBack();
      // Not after a part that was told from the room: what comes behind that is silence. And who turns the microphone off may have said nothing.
      spoke ||= !off && !parts.length && loudest > SOFT;
      finish(off);
    };
    unheard = drop;
    const mine: Turn = { text, finish: pressed, drop };
    return (turn = mine);
  }

  const rest = () => {
    unheard?.();
    unheard = null;
    unwatch?.();
    source?.disconnect();
    source = behind = null;
    if (stream !== leaving) stream?.getTracks().forEach((track) => track.stop());
    stream = null;
  };

  return {
    steady: true,
    async open() {
      if (!canAskMicrophone()) throw new EarError("insecure");
      if (!canRecord()) throw new EarError("browser");
      let given: MediaStream;
      try {
        given = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch (e) {
        throw new EarError(troubleOf(e));
      }
      // Closed while the person was asked.
      if (closed) return given.getTracks().forEach((track) => track.stop());
      stream = given;
      hearing(false);
      source = context().createMediaStreamSource(given);
      analyser = context().createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
    },
    listen,
    watch,
    rest,
    close() {
      closed = true;
      turn?.drop();
      rest();
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// A recognition: the browser's own, or the phone's

/** The part of SpeechRecognition used here: TypeScript's DOM library doesn't have it. */
export interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  /** How loud it is, from 0 to 1: only the phone's says so. */
  onlevel?: ((level: number) => void) | null;
  start: () => void;
  abort: () => void;
  stop: () => void;
}

/** Whose recognition it is, and how that one behaves. */
export interface Recognizer {
  make: () => Recognition;
  /** Asks for the microphone. Rejects with an EarError. */
  open: () => Promise<void>;
  /** Whether one session hears more than a sentence. */
  continuous: () => boolean;
  /** What its errors mean; "" is a recognition that ends at once, again and again. */
  trouble: (error: string) => EarTrouble;
  /** How long the last words may take once the turn is over (ms). */
  lastMs: number;
}

const recognitionOf = (): (new () => Recognition) | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, (new () => Recognition) | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
export const browserCanHear = () => !!recognitionOf();

const browserRecognizer: Recognizer = {
  make: () => new (recognitionOf()!)(),
  async open() {
    if (!canAskMicrophone()) throw new EarError("insecure");
    if (!recognitionOf()) throw new EarError("browser");
  },
  // On Android a longer session gives the same words over and over: there each sentence is a session of its own.
  continuous: () => !/Android/i.test(navigator.userAgent),
  trouble: (error) => (error === "not-allowed" ? "denied" : error === "audio-capture" ? "none" : "browser"),
  lastMs: 1500,
};

/** The words of a text, however they are written: a recognition puts in capitals and signs once it is sure. */
const wordsOf = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** An end that comes sooner than this, again and again, is a recognition that doesn't work (ms, times). */
const TOO_SOON = { ms: 1000, times: 3 };

/** `language`: the one it listens in, in two letters, as it is when the ear is made: another language needs another ear. */
export function recognitionEar({
  holds = false,
  seconds,
  by = browserRecognizer,
  language = voiceLanguage(),
}: TurnEnd & { seconds: number; by?: Recognizer; language?: string }): Ear {
  let turn: Turn | null = null;
  /** Forgets the turn that is heard now; null once it is said to its end. */
  let unheard: (() => void) | null = null;
  let closed = false;

  function listen(events: EarEvents, { once = false }: { once?: boolean } = {}): Turn {
    turn?.drop();
    let recognizer: Recognition | null = null;
    let state: "hearing" | "ending" | "gone" = "hearing";
    /** What earlier sessions of this turn understood: a browser may end one by itself in the middle of a sentence. */
    let before = "";
    let now = "";
    let startedAt = 0;
    let sooner = 0;
    let spoke = false;
    /** The words that the pause is counted from. */
    let last = "";
    let pausedAt = 0;
    let quiet: number | undefined;
    let longest: number | undefined;
    let settle: { resolve: (text: string) => void; reject: (e: unknown) => void };
    const text = new Promise<string>((resolve, reject) => (settle = { resolve, reject }));
    const all = () => `${before} ${now}`.replace(/\s+/g, " ").trim();
    const leave = () => {
      state = "gone";
      window.clearTimeout(idle);
      window.clearTimeout(quiet);
      window.clearTimeout(longest);
      const r = recognizer;
      recognizer = null;
      if (!r) return;
      r.onresult = r.onerror = r.onend = r.onlevel = null;
      r.abort();
    };
    const done = () => {
      const what = all();
      leave();
      settle.resolve(what);
    };
    const fail = (trouble: EarTrouble) => {
      leave();
      settle.reject(new EarError(trouble));
    };
    /** `sure`: the recognition is done with all that was said. */
    const finish = (sure = false) => {
      if (state !== "hearing") return;
      state = "ending";
      unheard = null;
      window.clearTimeout(idle);
      window.clearTimeout(quiet);
      events.over?.();
      if (sure) return done();
      // The last words may still come: the recognition says when it is over, but not every browser does.
      quiet = window.setTimeout(done, by.lastMs);
      recognizer?.stop();
    };
    const start = () => {
      const r = (recognizer = by.make());
      r.lang = language;
      r.continuous = by.continuous();
      r.interimResults = true;
      startedAt = Date.now();
      r.onresult = (e) => {
        now = Array.from(e.results, (result) => result[0]?.transcript ?? "").join(" ");
        const what = all();
        if (!what || state !== "hearing") return;
        if (!spoke) {
          spoke = true;
          window.clearTimeout(idle);
          events.speech?.();
          if (!holds) longest = window.setTimeout(() => finish(), seconds * 1000);
        }
        if (now.trim()) events.speaking?.();
        events.heard?.(what);
        if (holds) return;
        // It says the same words once more when it is sure of them, about a second later: nobody has spoken since.
        const sure = Array.from(e.results, (result) => result.isFinal).every(Boolean);
        const words = wordsOf(what);
        const began = words === last ? pausedAt : Date.now();
        [last, pausedAt] = [words, began];
        window.clearTimeout(quiet);
        quiet = window.setTimeout(() => finish(sure), Math.max(0, began + WORDS_PAUSE_MS - Date.now()));
      };
      r.onlevel = (level) => state === "hearing" && events.level?.(level);
      r.onerror = ({ error }) => {
        // Silence, or our own end: `onend` follows.
        if (error === "no-speech" || error === "aborted") return;
        fail(by.trouble(error));
      };
      r.onend = () => {
        if (state === "ending") return done();
        // One that has understood something works, however short it was.
        const worked = !!now.trim();
        before = all();
        now = "";
        if (before && !r.continuous && !holds) {
          events.over?.();
          return done();
        }
        if (!before && once) return done();
        sooner = !worked && Date.now() - startedAt < TOO_SOON.ms ? sooner + 1 : 0;
        if (sooner >= TOO_SOON.times) return fail(by.trouble(""));
        start();
      };
      try {
        r.start();
      } catch {
        fail("busy");
      }
    };
    // Over all its sessions: a browser ends each one after some silence, and it is begun again.
    const idle = holds ? undefined : window.setTimeout(() => fail("idle"), IDLE_MS);
    start();
    unheard = leave;
    return (turn = { text, finish: () => finish(), drop: leave });
  }

  const rest = () => {
    unheard?.();
    unheard = null;
  };

  return {
    async open() {
      await by.open();
      if (closed) throw new EarError("busy");
    },
    listen,
    rest,
    close() {
      closed = true;
      turn?.drop();
      rest();
    },
  };
}
