import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMouth, type Mouth, type MouthOptions } from "../src/ai/voice/mouth";
import { sentenceAt, soundFrom } from "../src/ai/voice/play";
import { setVoiceSpeed } from "../src/ai/voice/speed";
import { createStretch, stretched } from "../src/ai/voice/stretch";

/**
 * A sound of the speech service that is played while it still comes, held and gone on with: with a service that sends it bit by bit, and a
 * page that plays what it is given at the time it is given for, both by the clock of the test. What was heard is there to the sample.
 */

const RATE = 8000;
/** The voice says fifteen characters a second, and is silent for 0.35 s behind a sentence. */
const PAUSE_S = 0.35;
const secondsOf = (sentence: string) => sentence.length / 15 + PAUSE_S;
/** Speech of a kind: no two samples of it are alike for long, so that one put in the wrong place is found. */
function speech(sentences: string[]): Float32Array {
  const parts = sentences.map((sentence, n) => {
    const loud = Math.round((sentence.length / 15) * RATE);
    return Float32Array.from({ length: loud + PAUSE_S * RATE }, (_, i) => (i < loud ? Math.round(Math.sin(i * i * 1e-4 + n) * 9000) / 32768 : 0));
  });
  const all = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}
const bytesOf = (samples: Float32Array) => new Uint8Array(Int16Array.from(samples, (x) => Math.round(x * 32768)).buffer);

/** A sound on its way: `first` seconds of it at once, and then so much of it each second; `breaks`: it ends with an error after so many seconds of sound. */
function coming(samples: Float32Array, { first = 0.1, pace = 6, breaks = Infinity, stalls = 0 } = {}): Response {
  const bytes = bytesOf(samples);
  const step = Math.round(0.1 * RATE) * 2;
  let at = 0;
  const body = new ReadableStream<Uint8Array>({
    async pull(to) {
      const size = at ? step : Math.round(first * RATE) * 2;
      if (at) await new Promise((resolve) => setTimeout(resolve, stalls || 100 / pace));
      if (at) stalls = 0;
      if (at >= breaks * RATE * 2) return to.error(new TypeError("network error"));
      to.enqueue(bytes.slice(at, at + size));
      at += size;
      if (at >= bytes.length) to.close();
    },
  });
  return new Response(body, { headers: { "x-voice-samples": `${RATE} 1` } });
}

interface Part {
  samples: Float32Array;
  at: number;
  /** When it was made silent, or had been heard to its end. */
  until: number;
}
let parts: Part[];
const now = () => Date.now() / 1000;
const buffer = (samples: Float32Array) => ({ length: samples.length, sampleRate: RATE, numberOfChannels: 1, duration: samples.length / RATE, getChannelData: () => samples }) as unknown as AudioBuffer;
const context = {
  state: "running",
  destination: {},
  get currentTime() {
    return now();
  },
  // A WAV file with one channel of whole numbers, as the page makes it of bare samples.
  async decodeAudioData(file: ArrayBuffer) {
    const head = new DataView(file);
    if (head.getUint32(0) !== 0x52494646) throw new Error("no sound");
    expect([head.getUint32(24, true), head.getUint32(40, true)]).toEqual([RATE, file.byteLength - 44]);
    return buffer(Float32Array.from(new Int16Array(file.slice(44)), (x) => x / 32768));
  },
  createBuffer: (_: number, length: number) => buffer(new Float32Array(length)),
  createBufferSource() {
    let part: Part | null = null;
    let timer: ReturnType<typeof setTimeout>;
    const node = {
      buffer: null as AudioBuffer | null,
      onended: null as (() => void) | null,
      connect: () => {},
      start(at = now()) {
        const sound = node.buffer!;
        part = { samples: sound.getChannelData(0), at, until: at + sound.duration };
        parts.push(part);
        timer = setTimeout(() => ((part = null), node.onended?.()), Math.ceil((part.until - now()) * 1000));
      },
      stop() {
        clearTimeout(timer);
        if (part) part.until = Math.min(part.until, Math.max(part.at, now()));
      },
    };
    return node;
  },
} as unknown as AudioContext;
/** What was heard from the first sound on, silence included. */
function heard(from = 0): Float32Array {
  const all = parts.slice(from).filter((part) => part.until > part.at);
  const begin = all[0]!.at;
  const out = new Float32Array(Math.round((Math.max(...all.map((part) => part.until)) - begin) * RATE));
  for (const { samples, at, until } of all) out.set(samples.subarray(0, Math.round((until - at) * RATE)), Math.round((at - begin) * RATE));
  return out;
}
/** How many samples differ: one may fall to either side of a part's end. */
const differ = (a: Float32Array, b: Float32Array) => a.reduce((sum, x, i) => sum + Number(Math.abs(x - (b[i] ?? 9)) > 1e-3), 0) + Math.abs(a.length - b.length);

let spoken: string[];
let over: (() => void) | null;
let log: string[];
const made: Mouth[] = [];
function mouth(fetchSound: MouthOptions["fetchSound"], more: Partial<MouthOptions> = {}) {
  const one = createMouth({
    context: () => context,
    fetchSound,
    language: "en",
    onStart: () => log.push("start"),
    onQuiet: () => log.push("quiet"),
    onDone: () => log.push("done"),
    onFallback: (e) => log.push(`fallback: ${(e as Error).message}`),
    onSilent: () => log.push("silent"),
    ...more,
  });
  made.push(one);
  return one;
}
/** One that is asked for these texts, in this order; the sound of each is what `answer` makes of its words. */
function reads(answer: (samples: Float32Array, n: number) => Response) {
  const asked: string[] = [];
  const one = mouth(async (text) => {
    const n = asked.push(text) - 1;
    return soundFrom(answer(speech(text.match(/[^.]+\./g)!.map((sentence) => sentence.trim())), n));
  });
  return { asked, mouth: one };
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const until = async (word: string) => {
  for (let i = 0; i < 600 && log.at(-1) !== word; i++) await pass(100);
  expect(log.at(-1)).toBe(word);
};

beforeEach(() => {
  vi.useFakeTimers();
  parts = [];
  spoken = [];
  log = [];
  over = null;
  const kept: Record<string, string> = {};
  vi.stubGlobal("localStorage", { getItem: (key: string) => kept[key] ?? null, setItem: (key: string, value: string) => void (kept[key] = value) });
  vi.stubGlobal("navigator", { userAgent: "" });
  vi.stubGlobal("SpeechSynthesisUtterance", class {
    onend: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(public text: string) {}
  });
  vi.stubGlobal("window", {
    setTimeout,
    clearTimeout,
    speechSynthesis: {
      getVoices: () => [{ lang: "en-US", localService: true, default: true }],
      speak: (u: { text: string; onend: (() => void) | null }) => ((over = () => u.onend?.()), spoken.push(u.text)),
      cancel: () => over?.(),
    },
  });
});
afterEach(() => {
  for (const one of made.splice(0)) one.stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ONE = "The painter comes at ten in the morning.";
const TWO = "In the afternoon the garden is watered.";
const THREE = "The towels are on their way to us.";

describe("a sound that still comes", () => {
  it("is heard as soon as a little of it is there, and the rest follows to the sample", async () => {
    const all = speech([ONE, TWO, THREE]);
    const began = Date.now();
    const { asked, mouth: m } = reads((samples) => coming(samples));
    m.add([ONE, TWO, THREE]);
    m.end();
    await until("done");
    expect([asked, log]).toEqual([[`${ONE} ${TWO} ${THREE}`], ["start", "done"]]);
    // All of it takes more than a second to come.
    expect(parts[0]!.at * 1000 - began).toBeLessThan(120);
    expect(all.length / RATE / 6).toBeGreaterThan(1);
    expect(parts.length).toBeGreaterThan(2);
    expect(differ(heard(), all)).toBeLessThanOrEqual(parts.length);
  });

  it("keeps the speed chosen from one part to the next, as if it had been there as a whole", async () => {
    setVoiceSpeed(1.3);
    const all = speech([ONE, TWO]);
    const { mouth: m } = reads((samples) => coming(samples));
    m.add([ONE, TWO]);
    m.end();
    await until("done");
    expect(parts.length).toBeGreaterThan(2);
    expect(differ(heard(), stretched([all], RATE, 1.3)[0]!)).toBeLessThanOrEqual(parts.length);
    setVoiceSpeed(1);
  });

  it("is stretched bit by bit as it is at once, however small the bits are", () => {
    const all = speech([ONE]);
    for (const speed of [0.75, 1, 1.15, 1.75]) {
      const stretch = createStretch(RATE, speed);
      const out: number[] = [];
      for (let to = 100; to < all.length; to += 370) out.push(...stretch([all.subarray(0, to)], false)[0]!);
      out.push(...stretch([all], true)[0]!);
      expect(differ(Float32Array.from(out), stretched([all], RATE, speed)[0]!), String(speed)).toBe(0);
    }
  });

  it("is waited for to its end where it comes more slowly than it is spoken", async () => {
    const all = speech([ONE]);
    const { mouth: m } = reads((samples) => coming(samples, { pace: 0.8 }));
    m.add([ONE]);
    m.end();
    await until("done");
    expect([parts.length, differ(heard(), all)]).toEqual([1, 0]);
  });

  it("is asked for once more from the sentence where it broke off, and then read by the device", async () => {
    const texts = [ONE, TWO, THREE];
    let again = 0;
    const first = reads((samples, n) => ((again = parts.length), coming(samples, n ? {} : { pace: 1.6, breaks: 5.2 })));
    first.mouth.add(texts);
    first.mouth.end();
    await until("done");
    // The first sentence had been heard by then, and a part of the second one: it is asked for that again and the rest, and nothing is missing.
    expect([first.asked, log, spoken]).toEqual([[texts.join(" "), `${TWO} ${THREE}`], ["start", "done"], []]);
    expect(differ(heard(again), speech([TWO, THREE]))).toBeLessThanOrEqual(parts.length);

    log = [];
    const second = reads((samples) => coming(samples, { pace: 1.6, breaks: 1.5 }));
    second.mouth.add([ONE, TWO]);
    second.mouth.end();
    await pass(4000);
    expect([second.asked.length, log, spoken]).toEqual([2, ["start", "fallback: The answer of the speech service can't be used."], [ONE]]);
    over!();
    await pass(1);
    over!();
    await pass(1);
    expect([spoken, log.at(-1)]).toEqual([[ONE, TWO], "done"]);
  });

  it("is taken whole where its parts can't be decoded, and is no sound where it is a page", async () => {
    const plain = async (body: BodyInit) => soundFrom(new Response(body));
    const whole = await plain(new Uint8Array([0x4f, 0x67, 0x67, 0x53, 1, 2]));
    expect(whole).toEqual(new Uint8Array([0x4f, 0x67, 0x67, 0x53, 1, 2]).buffer);
    for (const mp3 of [[0xff, 0xfb, 0x90, 0], [0xff, 0xf3, 0x44, 0], [0x49, 0x44, 0x33, 4]]) expect(await plain(new Uint8Array(mp3))).toHaveProperty("more");
    // AAC begins nearly like MP3.
    expect(await plain(new Uint8Array([0xff, 0xf1, 0x50, 0x80]))).toBeInstanceOf(ArrayBuffer);
    const one = mouth(async () => plain("<html>"));
    one.add([ONE]);
    await pass(1);
    expect([log, spoken]).toEqual([["fallback: The answer of the speech service can't be used.", "start"], [ONE]]);
  });
});

it("is asked for once more when it stays away in the middle of a word, also where the connection says nothing of that", async () => {
  const gone = vi.fn();
  const samples = speech([ONE, TWO]);
  /** So many seconds of it, and then nothing any more. */
  const hangs = (seconds: number) =>
    new Response(new ReadableStream<Uint8Array>({ start: (to) => to.enqueue(bytesOf(samples).slice(0, Math.round(seconds * RATE) * 2)), cancel: gone }), { headers: { "x-voice-samples": `${RATE} 1` } });
  const { asked, mouth: m } = reads((samples, n) => (n ? coming(samples) : hangs(4)));
  m.add([ONE, TWO]);
  m.end();
  await pass(7500);
  expect([asked.length, log, gone.mock.calls.length]).toEqual([1, ["start"], 0]);
  await pass(3000);
  // The first sentence was heard by then; and the next one is heard while it comes, as the first was.
  expect([asked, gone.mock.calls.length]).toEqual([[`${ONE} ${TWO}`, TWO], 1]);
  await until("done");
  expect([log, spoken, parts.length > 2]).toEqual([["start", "done"], [], true]);
});

it("says what was read until a moment ago, which may still be in the room", async () => {
  const { mouth: m } = reads((samples) => coming(samples));
  m.add([ONE]);
  await until("quiet");
  expect(m.saying()).toEqual({ now: "", around: ONE });
  m.add([TWO]);
  await pass(600);
  expect(m.saying()).toEqual({ now: TWO, around: `${ONE} ${TWO}` });
  await until("quiet");
  await pass(1600);
  expect(m.saying()).toEqual({ now: "", around: "" });
});

it("loses nothing of a long answer, wherever it is held, and asks for nothing twice", async () => {
  const texts = [ONE, TWO, THREE, "On Friday the gardener brings the new plants for the yard.", "The first guests leave on Saturday after breakfast."];
  // It is asked for in two pieces.
  const all = Float32Array.from([texts.slice(0, 2), texts.slice(2)].flatMap((piece) => [...speech(piece)]));
  const begins = texts.map((_, i) => texts.slice(0, i).reduce((sum, text) => sum + secondsOf(text), 0));
  for (let at = 0.1; at < all.length / RATE; at += 0.37) {
    parts = [];
    log = [];
    const { asked, mouth: m } = reads((samples) => coming(samples, { pace: 3 }));
    m.add(texts.slice(0, 2));
    await pass(300);
    m.add(texts.slice(2));
    m.end();
    while (!parts.length || (now() - parts[0]!.at < at && log.at(-1) !== "done")) await pass(10);
    if (log.at(-1) === "done") break;
    m.hold();
    const before = parts.length;
    // For a noise, or for longer than all of it takes to come.
    await pass(Math.round(at * 100) % 2 ? 1500 : 20_000);
    m.go();
    await until("done");
    // What is heard after that is all that wasn't heard before, from the beginning of the sentence on, and without a gap.
    const after = parts.slice(before);
    const rest = Float32Array.from(after.flatMap(({ samples }) => [...samples]));
    const from = (all.length - rest.length) / RATE;
    const n = begins.filter((begin) => begin <= at + 0.05).length - 1;
    expect([at, from <= at + 0.1, Math.abs(from - begins[n]!) < 0.1, asked.length]).toEqual([at, true, true, 2]);
    expect(differ(rest, all.subarray(all.length - rest.length))).toBe(0);
    expect(Math.max(0, ...after.slice(1).map((part, i) => part.at - after[i]!.until))).toBeLessThan(0.02);
  }
  // It holds the answer at forty places: more than the usual five seconds on a slow machine.
}, 30_000);

describe("the sentence that is read", () => {
  const texts = [ONE, "Yes.", TWO, "Then it is quiet, as far as anybody knows, until the evening at least.", THREE];
  const begins = texts.map((_, i) => texts.slice(0, i).reduce((sum, text) => sum + secondsOf(text), 0));
  it("is found by the letters and the pauses, and never one that wasn't heard yet", () => {
    const sound = buffer(speech(texts));
    for (let at = 0.05; at < sound.duration; at += 0.13) {
      const n = begins.filter((begin) => begin <= at + 0.05).length - 1;
      const found = sentenceAt(sound, texts, at);
      expect([at, found.n]).toEqual([at, n]);
      expect(Math.abs(found.at - begins[n]!)).toBeLessThan(0.05);
      // At most the end of the silence before it is left out.
      expect(found.at).toBeLessThan(at + 0.05);
    }
    // Without a single pause there are only the letters: near enough, and not beyond.
    const even = buffer(new Float32Array(sound.length).fill(0.2));
    for (const at of [1, 4, 9]) expect(sentenceAt(even, texts, at).at).toBeLessThanOrEqual(at);
    expect(sentenceAt(buffer(new Float32Array(0)), [ONE], 0)).toEqual({ n: 0, at: 0 });
  });

  it("is begun anew when the voice was held in the middle of it, and nothing is asked for twice", async () => {
    const all = speech([ONE, TWO, THREE]);
    const { asked, mouth: m } = reads((samples) => coming(samples));
    expect(m.saying()).toEqual({ now: "", around: "" });
    m.add([ONE, TWO, THREE]);
    m.end();
    const second = secondsOf(ONE);
    await pass((second + 1.5) * 1000);
    expect(m.saying()).toEqual({ now: TWO, around: `${ONE} ${TWO} ${THREE}` });
    m.hold();
    m.hold();
    const before = parts.length;
    expect(parts.every((part) => part.until <= now() || part.until === part.at)).toBe(true);
    await pass(5000);
    expect([parts.length, log]).toEqual([before, ["start"]]);
    m.go();
    m.go();
    await until("done");
    expect([asked.length, log]).toEqual([1, ["start", "done"]]);
    const rest = heard(before);
    const from = all.length - rest.length;
    expect(Math.abs(from / RATE - second)).toBeLessThan(0.05);
    expect(differ(rest, all.subarray(from))).toBeLessThanOrEqual(2);
    // Stopped while it is held, it stays silent.
    const other = reads((samples) => coming(samples)).mouth;
    other.add([ONE]);
    await pass(1000);
    other.hold();
    const then = parts.length;
    other.stop();
    other.go();
    await pass(5000);
    expect(parts).toHaveLength(then);
  });

  it("is begun anew by a voice of the device as well, and what comes while it is held waits", async () => {
    const m = mouth(null);
    m.add([ONE, TWO]);
    await pass(1);
    over!();
    await pass(1);
    expect([spoken, m.saying()]).toEqual([[ONE, TWO], { now: TWO, around: `${ONE} ${TWO}` }]);
    m.hold();
    m.add([THREE]);
    await pass(3000);
    expect([spoken, log]).toEqual([[ONE, TWO], ["start"]]);
    m.go();
    await pass(1);
    expect(spoken).toEqual([ONE, TWO, TWO]);
    for (let i = 0; i < 2; i++) {
      over!();
      await pass(1);
    }
    expect([spoken.at(-1), log]).toEqual([THREE, ["start", "quiet"]]);
  });
});

// The last one, as what it finds out of the service holds for a while.
it("goes on once all of it is there when it ran dry, and the next ones are waited for, for five minutes", async () => {
  const all = speech([ONE, TWO]);
  const { asked, mouth: m } = reads((samples, n) => coming(samples, n ? {} : { first: 0.5, stalls: 2500 }));
  m.add([ONE, TWO]);
  await until("quiet");
  const silent = parts.find((part, i) => i && part.at - parts[i - 1]!.until > 1);
  expect(silent).toBeDefined();
  // In the middle of a word once, and not again and again.
  expect(parts.filter((part, i) => i && part.at - parts[i - 1]!.until > 0.02)).toHaveLength(1);
  expect(parts.reduce((sum, part) => sum + part.samples.length, 0)).toBe(all.length);
  const before = parts.length;
  m.add([THREE]);
  m.end();
  await until("done");
  expect([asked.length, parts.length - before]).toEqual([2, 1]);
  await pass(5 * 60_000);
  log = [];
  const later = parts.length;
  const other = reads((samples) => coming(samples)).mouth;
  other.add([ONE]);
  other.end();
  await until("done");
  expect(parts.length - later).toBeGreaterThan(1);
});
