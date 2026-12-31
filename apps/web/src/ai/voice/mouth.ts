/**
 * Reads sentences aloud, one after the other, as they come: with the speech service (through our server) or with a voice of
 * the device in the language listened in, which the browser has or the Android app gives (phone.ts). Voices that work on their
 * maker's servers are left alone: the answer may hold what is in somebody's pages, and nobody was asked about sending it there.
 */
import { t } from "@whispmind/shared";
import { voiceLanguage } from "./language";
import { phoneRead, phoneSilence, phoneSpeech } from "./phone";
import { onVoiceSpeed, voiceSpeed } from "./speed";
import { atSpeed } from "./stretch";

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
/** Some browsers know their voices, or play a sound, only a moment after they are asked (ms). */
const MOMENT_MS = 1000;

export interface Mouth {
  /** Sentences to read after those given before. */
  add: (sentences: string[]) => void;
  /** Nothing more comes: `onDone` follows once everything is read. */
  end: () => void;
  /** Silent at once; `onDone` doesn't come any more. */
  stop: () => void;
}

export interface MouthOptions {
  /** The service's sound of a text; null: a voice of the device reads. */
  fetchSound: ((text: string, signal: AbortSignal) => Promise<ArrayBuffer>) | null;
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

/** Reads an answer of the speech service: cut off, or no sound, it fails with a text for people, and not with the browser's own. */
export const readable = <T>(read: Promise<T>): Promise<T> =>
  read.catch(() => {
    throw new Error(t("ai.voice.badAnswer"));
  });

/** The browser plays no sound here, which is not the service's fault. */
export class NotHeard extends Error {
  constructor() {
    super(t("ai.voice.notHeard"));
  }
}

/** Why the service didn't read, in words: that it was the speech service, as what it says itself may be about any service. */
export const failedText = (error: unknown, describe: (error: unknown) => string) =>
  error instanceof NotHeard ? error.message : `${t("ai.voice.failed")} ${describe(error)}`;
/** Why nothing is heard: that the service failed, where there is one, and only then that the device has no voice. */
export const silentText = (failed: unknown, describe: (error: unknown) => string) => [failed ? failedText(failed, describe) : "", t("ai.voice.notRead")].filter(Boolean).join(" ");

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
  let ahead: { sentences: string[]; sound: Promise<AudioBuffer> } | null = null;
  /** Asks for it later: until then more sentences may come, which then go with it. */
  let later: number | undefined;
  /** Ends the sound that is played now, and how long that still goes on (ms). */
  let still: (() => void) | null = null;
  let left = () => 0;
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
    if (ahead || stopped || !service || !queue.length || queue[0]!.device) return;
    const time = still ? left() - BEGIN_MS : 0;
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
      .then((data) => readable(options.context().decodeAudioData(data)))
      .then((sound) => {
        pace = Math.max(PACE_MS, (Date.now() - from - BEGIN_MS) / Math.max(TELLING, text.length));
        return sound;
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
  const play = (sound: AudioBuffer) =>
    new Promise<void>((resolve) => {
      const context = options.context();
      /** How much of the sound was heard (seconds). */
      let heard = 0;
      let cut: () => void;
      const from = () => {
        const speed = voiceSpeed();
        const began = context.currentTime;
        const playing = context.createBufferSource();
        playing.buffer = atSpeed(context, sound, speed, heard);
        playing.connect(context.destination);
        playing.onended = () => {
          unwatch();
          still = null;
          resolve();
        };
        playing.start();
        left = () => ((sound.duration - heard) / speed - (context.currentTime - began)) * 1000 || 0;
        cut = () => {
          playing.onended = null;
          try {
            playing.stop();
          } catch {
            // Not begun yet, or over.
          }
          heard += (context.currentTime - began) * speed;
        };
      };
      // Another speed was chosen: a piece may be half a minute long, so it goes on at that one from where it is.
      const unwatch = onVoiceSpeed(() => {
        cut();
        from();
        prepare();
      });
      still = () => {
        unwatch();
        cut();
      };
      from();
    });

  /** Reads one piece after the other until there is none. */
  async function go() {
    if (busy) return;
    busy = true;
    // Left alone for a while: where the device has no voice, it is asked all the same.
    if (options.away && !device) service = !(await (device = findReader(language)));
    while (!stopped) {
      if (service && !queue[0]?.device) {
        prepare();
        if (!ahead) break;
        const piece = ahead;
        try {
          const sound = await piece.sound;
          if (!(await heard())) throw new NotHeard();
          if (stopped) return;
          ahead = null;
          begin();
          const over = play(sound);
          prepare();
          await over;
        } catch (e) {
          if (stopped) return;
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
        if ((await by.read(queue.shift()!.text)) || stopped) continue;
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
      still?.();
      by?.stop();
    },
  };
}
