/**
 * Reads sentences aloud, one after the other, as they come: with the speech service (through our server) or with a voice of
 * the device in the language listened in, which the browser has or the Android app gives (phone.ts). Voices that work on their
 * maker's servers are left alone: the answer may hold what is in somebody's pages, and nobody was asked about sending it there.
 */
import { t } from "@whispmind/shared";
import { voiceLanguage } from "./language";
import { phoneRead, phoneSilence, phoneSpeech } from "./phone";
import { BrokeOff, decoded, play, sentenceAt, type Coming, type Player, type Track } from "./play";
import { voiceSpeed } from "./speed";

/**
 * A piece asked of the service while nothing is heard is short, so that the reading begins soon. While something is, the next one is as
 * long as can be there when that ends, up to the most the server takes (characters). Each piece is a request, and a service may take
 * few of them: twenty a minute, for example, for reading and hearing together.
 */
const FIRST = 200;
const NEXT = 1000;
/** How long a piece takes until it can be played: this in any case, and so much for each character, or more where the last piece took more (ms). */
const BEGIN_MS = 1500;
const PACE_MS = 8;
/** The end of a text goes with the piece before it when that gets longer than it should by no more than this share. */
const END_SHARE = 1.25;
/** Of a piece shorter than this, what one character took says nothing. */
const TELLING = 100;
/** How long a piece is that isn't all there yet: about so much for each character, at the speed the voice has by itself (seconds). */
const SAID_S = 0.065;
/** What was read until a moment ago may still be in the room (ms). */
const ROOM_MS = 1500;
/** Some browsers know their voices, or play a sound, only a moment after they are asked (ms). */
const MOMENT_MS = 1000;

export interface Mouth {
  /** Sentences to read after those given before. */
  add: (sentences: string[]) => void;
  /** Nothing more comes: `onDone` follows once everything is read. */
  end: () => void;
  /** Silent at once; `onDone` doesn't come any more. */
  stop: () => void;
  /** Silent at once, until `go`: then it goes on from the beginning of the sentence that was being read. Nothing is told of it. */
  hold: () => void;
  go: () => void;
  /**
   * The sentence that is being read, "" while none is; `around`: with the one before it and the one after it, as it is found by guessing, and
   * with what was read until a moment ago.
   */
  saying: () => { now: string; around: string };
}

export interface MouthOptions {
  /** The service's sound of a text, whole or as it comes; null: a voice of the device reads. */
  fetchSound: ((text: string, signal: AbortSignal) => Promise<ArrayBuffer | Coming>) | null;
  context: () => AudioContext;
  /** The language a voice of the device reads in, in two letters; absent: the one listened in. */
  language?: string;
  /** The service didn't answer just before: it is only asked where the device has no voice. */
  away?: boolean;
  /** Whether the service refused this one text, and may still read the next one. */
  onlyThis?: (error: unknown) => boolean;
  /** A sound is heard: the first one, and the first one again after all that was given had been read. */
  onStart: () => void;
  /** All that was given is read, and more may come: nothing is heard until then. */
  onQuiet?: () => void;
  onDone: () => void;
  /** The service failed (`error`), and a voice of the device goes on. */
  onFallback: (error: unknown) => void;
  /** There is no voice at all: the answer is only shown. `failed`: why the service, asked before the device, didn't read it. */
  onSilent: (failed?: unknown) => void;
}

/** The browser plays no sound here, which is not the service's fault. */
export class NotHeard extends Error {
  constructor() {
    super(t("ai.voice.notHeard"));
  }
}

/** A limit of a minute is over by itself (seconds): nobody has to know more of it than that, or can do anything. */
const SOON_S = 60;
const isBreak = (error: unknown) => {
  const { retryAfter = 0 } = (error as { details?: { retryAfter?: number } } | null)?.details ?? {};
  return retryAfter > 0 && retryAfter <= SOON_S;
};
/** Why the service didn't read, in words: that it was the speech service, as what it says itself may be about any service. */
const whyNot = (error: unknown, describe: (error: unknown) => string) =>
  error instanceof NotHeard ? error.message : isBreak(error) ? t("ai.voice.break") : `${t("ai.voice.failed")} ${describe(error)}`;
/** The same where a voice of the device goes on: what they hear changes, and it is said why. */
export const failedText = (error: unknown, describe: (error: unknown) => string) => [whyNot(error, describe), isBreak(error) ? t("ai.admin.voiceDeviceReads") : ""].filter(Boolean).join(" ");
/** Why nothing is heard: that the service failed, where there is one, and only then that the device has no voice. */
export const silentText = (failed: unknown, describe: (error: unknown) => string) => [failed ? whyNot(failed, describe) : "", t("ai.voice.notRead")].filter(Boolean).join(" ");

/** A voice of the device in a language: the one it prefers, else any. */
export function deviceVoice(voices: SpeechSynthesisVoice[], locale: string): SpeechSynthesisVoice | null {
  const mine = voices.filter((v) => v.localService && v.lang.replace("_", "-").toLowerCase().split("-")[0] === locale);
  return mine.find((v) => v.default) ?? mine[0] ?? null;
}

/** What reads on the device. */
interface Reader {
  /** Settles once the text is read, or can't be; false: its voice is gone, and nothing more can be read. */
  read: (text: string) => Promise<boolean>;
  stop: () => void;
}

/** A browser forgets a sentence nothing points at, and never says that it was read. */
let speaking: SpeechSynthesisUtterance | null = null;

const reader = (voice: SpeechSynthesisVoice): Reader => ({
  read: (text) =>
    new Promise((resolve) => {
      speaking = new SpeechSynthesisUtterance(text);
      speaking.voice = voice;
      speaking.lang = voice.lang;
      speaking.rate = voiceSpeed();
      speaking.onend = speaking.onerror = () => resolve(true);
      window.speechSynthesis.speak(speaking);
    }),
  stop: () => window.speechSynthesis.cancel(),
});

async function findReader(language: string): Promise<Reader | null> {
  if (phoneSpeech(language)?.read) return { read: (text) => phoneRead(text, language, voiceSpeed()), stop: phoneSilence };
  const synthesis = window.speechSynthesis;
  if (!synthesis || typeof SpeechSynthesisUtterance === "undefined") return null;
  if (!synthesis.getVoices().length) {
    await new Promise<void>((resolve) => {
      const known = () => {
        window.clearTimeout(timer);
        synthesis.removeEventListener?.("voiceschanged", known);
        resolve();
      };
      const timer = window.setTimeout(known, MOMENT_MS);
      synthesis.addEventListener?.("voiceschanged", known);
    });
  }
  const voice = deviceVoice(synthesis.getVoices(), language);
  return voice && reader(voice);
}

export function createMouth(options: MouthOptions): Mouth {
  /** What is still to be read, sentence by sentence; `device`: the service refused this one. */
  const queue: { text: string; device?: boolean }[] = [];
  const asked = new AbortController();
  // As it is when the mouth is made: another language needs another mouth.
  const language = options.language ?? voiceLanguage();
  let service = !!options.fetchSound && !options.away;
  let failed: unknown;
  let ended = false;
  let stopped = false;
  let busy = false;
  let device: Promise<Reader | null> | null = null;
  /** The one that reads, once it has begun. */
  let by: Reader | null = null;
  /** The piece asked of the service before it is needed, so that there is no gap between two. */
  let ahead: { sentences: string[]; sound: Promise<Track> } | null = null;
  /** Asks for it later: until then more sentences may come, which then go with it. */
  let later: number | undefined;
  /** What plays the piece that is heard now, and that piece; `seconds`: how long it is, or probably will be. */
  let player: Player | null = null;
  let heardNow: { sentences: string[]; track: Track; seconds: () => number } | null = null;
  /** The sentence that the device reads now; `cut`: it was made silent in the middle of it. */
  let own = "";
  let cut = false;
  /** The last sentence of what was read before, and when it was over. */
  let past = { text: "", at: 0 };
  const isPast = (text: string) => void (past = { text, at: Date.now() });
  /** It is silent until it is told to go on. */
  let waits: { over: Promise<void>; end: () => void } | null = null;
  /** A sound broke off, and what is missing of it was asked for once more. */
  let again = false;
  /** How long a piece takes for each character, as the last one did (ms). */
  let pace = PACE_MS;

  /** Whether something is being read: `onStart` said so, and `onQuiet` hasn't since. */
  let aloud = false;
  const begin = () => {
    if (aloud) return;
    aloud = true;
    options.onStart();
  };
  /** The next sentences, as many as fit, and at least one. */
  const take = (most: number) => {
    const sentences = [queue.shift()!.text];
    let text = sentences[0]!;
    while (queue.length && !queue[0]!.device && text.length + 2 + queue[0]!.text.length <= most) {
      const { text: next } = queue.shift()!;
      sentences.push(next);
      // A heading or an entry of a list has no full stop: without one, a voice runs on into the next sentence.
      text += `${/[\p{L}\p{N}]$/u.test(text) ? "." : ""} ${next}`;
    }
    return { text, sentences };
  };
  const prepare = () => {
    window.clearTimeout(later);
    if (ahead || stopped || waits || !service || !queue.length || queue[0]!.device) return;
    const time = player ? player.left() - BEGIN_MS : 0;
    const waiting = queue.reduce((sum, { text }) => sum + text.length + 2, 0);
    const wait = time - waiting * pace;
    // More may still come, and there is time: asked for now, it would be a piece of few words.
    if (!ended && waiting < NEXT && wait > 0) {
      later = window.setTimeout(prepare, wait);
      return;
    }
    const most = Math.max(FIRST, time / pace);
    const { text, sentences } = take(Math.min(NEXT, ended && waiting <= most * END_SHARE ? NEXT : most));
    const from = Date.now();
    const sound = options
      .fetchSound!(text, asked.signal)
      .then((data) => decoded(data, options.context()))
      .then((track) => {
        pace = Math.max(PACE_MS, (Date.now() - from - BEGIN_MS) / Math.max(TELLING, text.length));
        return track;
      });
    // Told where it is waited for.
    sound.catch(() => {});
    ahead = { sentences, sound };
  };
  /** Whether the page can be heard: a sound begun without that would never end. */
  const heard = async () => {
    const context = options.context();
    if (context.state !== "running") await Promise.race([context.resume(), new Promise((resolve) => window.setTimeout(resolve, MOMENT_MS))]);
    return context.state === "running";
  };
  /** Plays a piece to its end; true: it broke off before. */
  const playing = (sentences: string[], track: Track) =>
    new Promise<boolean>((resolve) => {
      const guess = sentences.reduce((sum, text) => sum + text.length, 0) * SAID_S;
      heardNow = { sentences, track, seconds: () => (track.whole ? track.sound.duration : Math.max(guess, track.sound.duration)) };
      player = play(options.context(), track, { seconds: guess, over: resolve, onSpeed: prepare });
      prepare();
    });
  /** Which sentence of it is heard just now, and where in the sound it begins. */
  const place = () => sentenceAt(heardNow!.track.sound, heardNow!.sentences, player!.at(), heardNow!.seconds());

  /** Settles at once, or when it is told to go on. */
  const mayGo = async () => {
    while (waits) await waits.over;
  };

  /** Reads one piece after the other until there is none. */
  async function go() {
    if (busy) return;
    busy = true;
    // Left alone for a while: where the device has no voice, it is asked all the same.
    if (options.away && !device) service = !(await (device = findReader(language)));
    while (!stopped) {
      await mayGo();
      if (stopped) return;
      if (service && !queue[0]?.device) {
        prepare();
        if (!ahead) break;
        const piece = ahead;
        try {
          const track = await piece.sound;
          if (!(await heard())) throw new NotHeard();
          await mayGo();
          if (stopped) return;
          ahead = null;
          begin();
          const broke = await playing(piece.sentences, track);
          const from = broke ? place().n : piece.sentences.length;
          const rest = piece.sentences.slice(from);
          if (from) isPast(piece.sentences[from - 1]!);
          player = heardNow = null;
          if (!broke) {
            again = false;
            continue;
          }
          // What was asked for after it comes after it.
          piece.sentences = [...rest, ...((ahead as typeof piece | null)?.sentences ?? [])];
          throw new BrokeOff();
        } catch (e) {
          if (stopped) return;
          // Once more, from where it broke off: it may have been chance, or another model is asked now.
          if (e instanceof BrokeOff && !again) {
            again = true;
            ahead = null;
            queue.unshift(...piece.sentences.map((text) => ({ text })));
            continue;
          }
          // What was asked for and not heard is read by the device instead, and so is all that follows, unless it was this very text.
          service = !!options.onlyThis?.(e);
          failed = e;
          ahead = null;
          queue.unshift(...piece.sentences.map((text) => ({ text, device: true })));
          options.onFallback(e);
        }
        continue;
      }
      if (!queue.length) break;
      const found = await (device ??= findReader(language));
      if (stopped) return;
      if (found) {
        begin();
        by = found;
        const one = queue.shift()!;
        own = one.text;
        const read = await by.read(one.text);
        own = "";
        // Made silent in the middle of it: it is read from its beginning.
        if (cut) queue.unshift(one);
        else isPast(one.text);
        if (cut || read || stopped) {
          cut = false;
          continue;
        }
        device = Promise.resolve(null);
      }
      // Without a voice of the device, it is only shown: all of it, or what the service refused.
      if (service) while (queue[0]?.device) queue.shift();
      else queue.length = 0;
      options.onSilent(failed);
    }
    busy = false;
    if (ended && !stopped && !queue.length && !ahead) {
      stopped = true;
      options.onDone();
    } else if (aloud && !stopped) {
      aloud = false;
      options.onQuiet?.();
    }
  }

  return {
    add(sentences) {
      if (stopped || !sentences.length) return;
      queue.push(...sentences.map((text) => ({ text })));
      if (busy) prepare();
      else void go();
    },
    end() {
      ended = true;
      if (busy) prepare();
      else void go();
    },
    stop() {
      if (stopped) return;
      stopped = true;
      queue.length = 0;
      window.clearTimeout(later);
      asked.abort();
      player?.stop();
      by?.stop();
      waits?.end();
    },
    hold() {
      if (stopped || waits) return;
      let end = () => {};
      waits = { over: new Promise<void>((resolve) => (end = resolve)), end: () => end() };
      window.clearTimeout(later);
      player?.hold();
      if (!own) return;
      cut = true;
      by?.stop();
    },
    go() {
      if (stopped || !waits) return;
      const { end } = waits;
      waits = null;
      player?.go(place().at);
      end();
      prepare();
    },
    saying() {
      const before = Date.now() - past.at < ROOM_MS ? past.text : "";
      const around = (...sentences: string[]) => [before, ...sentences].filter(Boolean).join(" ");
      if (own || !heardNow || !player) return { now: own, around: around(own) };
      const { n } = place();
      return { now: heardNow.sentences[n] ?? "", around: around(...heardNow.sentences.slice(Math.max(0, n - 1), n + 2)) };
    },
  };
}
