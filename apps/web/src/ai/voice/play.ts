/**
 * Plays a sound while it still comes. A speech service sends the first words long before the last ones, and whoever listens needn't wait for
 * those. What is there is decoded from its beginning each time, as far as it goes: so every browser plays it, whatever its own ways to stream
 * are, and two parts fit together to the sample.
 *
 * It can be made silent and go on from the beginning of the sentence that was being read (`sentenceAt`).
 */
import { t } from "@whispmind/shared";
import { onVoiceSpeed, voiceSpeed } from "./speed";
import { createStretch } from "./stretch";

/** So much is there before it begins: what is decoded of it, and what comes, have a moment then (seconds). */
const START_S = 0.3;
/** It begins only where the sound comes faster than it is spoken, by this much: else it would stop in the middle of a word. */
const FASTER = 1.3;
/** The last moment of what isn't all there is left for the next time: a part of a wave may be missing (seconds). */
const MARGIN_S = 0.06;
/** So many bytes of a kind of sound whose length can't be told are looked at first: about a quarter of a second of MP3. */
const LOOK_BYTES = 4096;
/** Time for the page to hand over the first part, so that the next one follows it to the sample (seconds). */
const LEAD_S = 0.02;
/** It ran dry, and nothing of it has come for so long: it broke off, also where the connection doesn't say so (ms). */
const STALLED_MS = 8000;

/** Reads an answer of the speech service: cut off, or no sound, it fails with a text for people, and not with the browser's own. */
export const readable = <T>(read: Promise<T>): Promise<T> =>
  read.catch(() => {
    throw new Error(t("ai.voice.badAnswer"));
  });

/** The sound broke off on its way: what is missing can be asked for anew. */
export class BrokeOff extends Error {
  constructor() {
    super(t("ai.voice.badAnswer"));
  }
}

/** A sound that is still coming. */
export interface Coming {
  /** How many bytes are there, and whether that is all; `broke`: no more come, as it broke off. */
  size: number;
  over: boolean;
  broke: boolean;
  /** When the latest of it came. */
  at: number;
  /** How many bytes a second of it has, where that is known. */
  rate?: number;
  /** What is there, as a file that can be decoded. */
  file: () => ArrayBuffer;
  /** Settles when more is there, or nothing more comes. */
  more: () => Promise<void>;
  /** Nobody waits for the rest: the connection is let go of. */
  stop: () => void;
}

/** Bare samples of 16 bits as a WAV file. */
function wav(samples: Uint8Array, rate: number, channels: number): ArrayBuffer {
  const size = samples.length - (samples.length % (channels * 2));
  const file = new Uint8Array(44 + size);
  const head = new DataView(file.buffer);
  const word = (at: number, text: string) => [...text].forEach((c, i) => head.setUint8(at + i, c.charCodeAt(0)));
  word(0, "RIFF");
  head.setUint32(4, 36 + size, true);
  word(8, "WAVEfmt ");
  head.setUint32(16, 16, true);
  head.setUint16(20, 1, true);
  head.setUint16(22, channels, true);
  head.setUint32(24, rate, true);
  head.setUint32(28, rate * channels * 2, true);
  head.setUint16(32, channels * 2, true);
  head.setUint16(34, 16, true);
  word(36, "data");
  head.setUint32(40, size, true);
  file.set(samples.subarray(0, size), 44);
  return file.buffer;
}

/** MP3, with or without a tag before it: its parts can be decoded as they come. */
const isMp3 = ([a = 0, b = 0, c = 0]: Uint8Array) => (a === 0xff && (b & 0xe6) === 0xe2) || (a === 0x49 && b === 0x44 && c === 0x33);

/**
 * The sound of an answer, as it comes where its parts can be played, else whole. The server says of bare samples what they are
 * (`x-voice-samples`: how many a second, and the channels).
 */
export async function soundFrom(res: Response): Promise<ArrayBuffer | Coming> {
  const samples = /^(\d+) ([12])$/.exec(res.headers.get("x-voice-samples") ?? "");
  const reader = res.body?.getReader();
  if (!reader) return readable(res.arrayBuffer());
  const chunks: Uint8Array[] = [];
  let tell: () => void = () => {};
  const all = () => {
    const joined = new Uint8Array(coming.size);
    let at = 0;
    for (const chunk of chunks) {
      joined.set(chunk, at);
      at += chunk.length;
    }
    return joined;
  };
  const coming: Coming = {
    size: 0,
    over: false,
    broke: false,
    at: Date.now(),
    ...(samples ? { rate: Number(samples[1]) * Number(samples[2]) * 2 } : {}),
    file: () => (samples ? wav(all(), Number(samples[1]), Number(samples[2])) : all().buffer),
    more: () => new Promise((resolve) => (coming.over ? resolve() : (tell = resolve))),
    stop: () => void reader.cancel().catch(() => {}),
  };
  const read = async () => {
    try {
      const { done, value } = await reader.read();
      if (done) coming.over = true;
      else {
        chunks.push(value);
        coming.size += value.length;
        coming.at = Date.now();
      }
    } catch {
      coming.over = coming.broke = true;
    }
    tell();
  };
  while (!coming.over && coming.size < 3) await read();
  const flows = samples || isMp3(all());
  const rest = (async () => {
    while (!coming.over) await read();
  })();
  if (flows && coming.size) return coming;
  await rest;
  if (coming.broke) throw new BrokeOff();
  return coming.file();
}

/** What can be played of a sound by now. */
export interface Track {
  sound: AudioBuffer;
  /** That is all of it. */
  whole: boolean;
  /** It broke off after that. */
  broke: boolean;
  /** Called each time one of these changes. */
  onMore: () => void;
  /** Where it comes from, while it does. */
  from?: Coming;
}

/** When a sound came more slowly than it was played. Those after it are waited for to their end for so long (ms). */
let dryAt = -Infinity;
const PATIENT_MS = 5 * 60_000;

/** Decodes a sound as it comes, and gives it as soon as it can begin. Rejects with BrokeOff when it breaks off before, and with a text for people when it is none. */
export async function decoded(data: ArrayBuffer | Coming, context: AudioContext): Promise<Track> {
  const track: Track = { sound: null as unknown as AudioBuffer, whole: true, broke: false, onMore: () => {} };
  if (!("more" in data)) return { ...track, sound: await readable(context.decodeAudioData(data)) };
  const began = Date.now();
  let { rate } = data;
  /** What was decoded, and from how many bytes on it is worth while to do so again. */
  let used = 0;
  let least = LOOK_BYTES;
  const decode = async () => {
    const { size, over } = data;
    const sound = await context.decodeAudioData(data.file());
    used = size;
    rate ??= size / sound.duration;
    track.sound = sound;
    track.whole = over;
  };
  const enough = () => {
    if (data.over) return true;
    if (began - dryAt < PATIENT_MS) return false;
    if (!rate) return data.size >= least;
    const seconds = data.size / rate;
    return seconds >= START_S && seconds >= ((Date.now() - began) / 1000) * FASTER * voiceSpeed();
  };
  while (!track.sound || !enough()) {
    while (!enough()) await data.more();
    if (data.broke) throw new BrokeOff();
    try {
      await decode();
    } catch {
      if (data.over) throw new Error(t("ai.voice.badAnswer"));
      // A long tag before the sound, for example.
      least = data.size * 2;
      rate = undefined;
    }
  }
  const goOn = async () => {
    while (!track.whole && !track.broke) {
      // Each time half as much again, and of a long one twice as much: so all of it is decoded two or three times, and not a hundred times.
      const most = Math.max(used * 1.5, 2 * used - 2 * rate!);
      while (!data.over && data.size < most) await data.more();
      if (data.broke) track.broke = true;
      else await decode().catch(() => void (track.broke = true));
      track.onMore();
    }
  };
  track.from = data;
  void goOn();
  return track;
}

export interface Player {
  /** How much of the sound was heard (seconds), and how long it still goes on (ms). */
  at: () => number;
  left: () => number;
  /** Silent where it is, until `go` has it begin again at a place in it (seconds). */
  hold: () => void;
  go: (at: number) => void;
  /** Silent for good. */
  stop: () => void;
}

/**
 * Plays it, at the speed chosen, which counts at once: a piece may be half a minute long. `seconds`: how long it will be, while nobody
 * knows. `over`: told once it was heard to its end, or (`broke`) no more of it comes.
 */
export function play(context: AudioContext, track: Track, { seconds, over, onSpeed }: { seconds: number; over: (broke: boolean) => void; onSpeed: () => void }): Player {
  let speed = voiceSpeed();
  let stretch: ReturnType<typeof createStretch>;
  /** Where in the sound it began this time, and what was given to the page since: when each part begins, and how long all before it are. */
  let from = 0;
  let parts: { node: AudioBufferSourceNode; at: number; before: number; long: number }[] = [];
  let given = 0;
  let held = false;
  let ended = false;
  /** All that was there has been heard, and more is to come; and the look at whether it does. */
  let dry = false;
  let stalled: number | undefined;

  const at = () => {
    const now = context.currentTime;
    const part = parts.filter((one) => one.at <= now).at(-1) ?? parts[0];
    return part ? from + (part.before + Math.max(0, Math.min(part.long, now - part.at))) * speed : from;
  };
  const silence = () => {
    window.clearTimeout(stalled);
    for (const { node } of parts) {
      node.onended = null;
      try {
        node.stop();
      } catch {
        // Not begun yet, or over.
      }
    }
    parts = [];
  };
  const finish = (broke = false) => {
    if (ended) return;
    ended = true;
    unwatch();
    from = at();
    silence();
    over(broke);
  };
  const stalls = () => {
    stalled = window.setTimeout(() => {
      if (Date.now() - track.from!.at < STALLED_MS) return stalls();
      track.from!.stop();
      // It wasn't slow: what is asked for now may be heard while it comes.
      dryAt = -Infinity;
      finish(true);
    }, 1000);
  };
  /** Gives the page what has come since. */
  const feed = () => {
    if (held || ended) return;
    if (track.broke) return finish(true);
    const { sound, whole } = track;
    if (dry && !whole) return;
    const first = !parts.length;
    let buffer: AudioBuffer | null = null;
    // All of it, as the service has it: its very sound.
    if (whole && speed === 1 && !from && !given) buffer = sound;
    else {
      const rate = sound.sampleRate;
      const begin = Math.floor(from * rate);
      const end = Math.max(begin, whole ? sound.length : sound.length - Math.round(MARGIN_S * rate));
      const made = stretch(Array.from({ length: sound.numberOfChannels }, (_, i) => sound.getChannelData(i).subarray(begin, end)), whole);
      if (made[0]?.length) {
        buffer = context.createBuffer(made.length, made[0].length, rate);
        made.forEach((samples, i) => buffer!.getChannelData(i).set(samples));
      }
    }
    if (!buffer) return void (whole && (first || dry) && finish());
    const node = context.createBufferSource();
    node.buffer = buffer;
    node.connect(context.destination);
    node.onended = () => {
      if (parts.at(-1)?.node !== node) return;
      if (track.whole) return finish();
      dry = true;
      dryAt = Date.now();
      stalls();
    };
    const last = parts.at(-1);
    const soon = context.currentTime + LEAD_S;
    const when = last && !dry ? Math.max(last.at + last.long, context.currentTime) : whole ? context.currentTime : soon;
    dry = false;
    window.clearTimeout(stalled);
    if (first && whole) node.start();
    else node.start(when);
    parts.push({ node, at: when, before: given, long: buffer.duration });
    given += buffer.duration;
  };
  const begin = (place: number) => {
    silence();
    from = place;
    given = 0;
    dry = false;
    stretch = createStretch(track.sound.sampleRate, speed);
    feed();
  };
  const unwatch = onVoiceSpeed(() => {
    const place = at();
    speed = voiceSpeed();
    if (held) return;
    begin(place);
    onSpeed();
  });
  track.onMore = feed;
  begin(0);
  return {
    at,
    left: () => (((track.whole ? track.sound.duration : Math.max(seconds, track.sound.duration)) - at()) / speed) * 1000 || 0,
    hold() {
      if (held || ended) return;
      const place = at();
      silence();
      held = true;
      from = place;
    },
    go(place) {
      if (!held || ended) return;
      held = false;
      begin(place);
    },
    stop() {
      ended = true;
      unwatch();
      silence();
    },
  };
}

/** A window in which it is asked how loud a sound is (seconds), and how long it is quiet at least between two sentences. */
const LOUD_S = 0.01;
const PAUSE_S = 0.12;

/** The places in a sound where nothing is said, as [from, to] in seconds. */
function pauses(sound: AudioBuffer): [number, number][] {
  const samples = sound.getChannelData(0);
  const size = Math.max(1, Math.round(sound.sampleRate * LOUD_S));
  const levels = Array.from({ length: Math.floor(samples.length / size) }, (_, n) => {
    let sum = 0;
    for (let i = n * size; i < (n + 1) * size; i++) sum += samples[i]! * samples[i]!;
    return Math.sqrt(sum / size);
  });
  const quiet = 0.15 * (levels.reduce((sum, level) => sum + level, 0) / Math.max(1, levels.length));
  const found: [number, number][] = [];
  let since = -1;
  levels.forEach((level, n) => {
    if (level < quiet) return void (since < 0 && (since = n));
    if (since >= 0 && (n - since) * LOUD_S >= PAUSE_S) found.push([since * LOUD_S, n * LOUD_S]);
    since = -1;
  });
  return found;
}

/**
 * Which of the sentences read one after the other in a sound is heard at a moment of it, and where that one begins (seconds). Nobody says so:
 * it goes by how many letters each has, and by the pauses. `seconds`: how long the whole sound is, or will be.
 */
export function sentenceAt(sound: AudioBuffer, sentences: readonly string[], at: number, seconds = sound.duration): { n: number; at: number } {
  const quiet = sentences.length > 1 ? pauses(sound) : [];
  let letters = sentences.reduce((sum, one) => sum + one.length, 0);
  let begins = 0;
  let n = 0;
  for (const [i, one] of sentences.slice(0, -1).entries()) {
    const long = ((seconds - begins) * one.length) / Math.max(1, letters);
    letters -= one.length;
    const guess = begins + long;
    const near = Math.max(0.5, long * 0.3);
    /** A long pause is the end of a sentence rather than a short one, and one that is where it should be rather than another. */
    const fits = ([from, to]: [number, number]) => to - from - 0.2 * Math.abs(to - guess);
    const pause = quiet.filter(([, to]) => to > begins + 0.1 && Math.abs(to - guess) <= near).sort((a, b) => fits(b) - fits(a))[0];
    const next = pause?.[1] ?? guess;
    if (next > at + 0.05) break;
    begins = next;
    n = i + 1;
  }
  return { n, at: Math.max(0, begins - 0.03) };
}
