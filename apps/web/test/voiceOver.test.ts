import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver } from "@whispmind/shared";

import { recorderEar } from "../src/ai/voice/ear";
import { makeEar, type VoiceInfo, type VoiceRequest } from "../src/ai/voice/means";
import { PAUSE_MS } from "../src/ai/voice/pause";
import { sleepSound } from "../src/ai/voice/sound";

/**
 * Understood while it is waited for whether somebody goes on, with stand-ins for the microphone and its sound, and the speech service.
 */

setLocaleResolver(() => "en");
const settle = () => vi.advanceTimersByTimeAsync(0);
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

let level = 0;
let kept: Record<string, string>;
let tracks: { enabled: boolean; readyState: string; stop: () => void }[];
/** What was recorded, and from where: the microphone, or what it heard a moment ago. */
let recorders: { from: unknown; state: string }[];
const BEHIND = { name: "a moment ago" };
const STREAM = { getTracks: () => tracks, getAudioTracks: () => tracks };
class Recorder {
  static isTypeSupported = () => true;
  state = "inactive";
  mimeType = "audio/webm";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(public from: unknown) {
    recorders.push(this);
  }
  private hand = (what: string) => this.ondataavailable?.({ data: new Blob([`${what} `]) });
  start() {
    this.state = "recording";
  }
  requestData() {
    queueMicrotask(() => this.hand("so far"));
  }
  stop() {
    this.state = "inactive";
    queueMicrotask(() => (this.hand("the rest"), this.onstop?.()));
  }
}
const node = () => ({ connect: () => {}, disconnect: () => {}, delayTime: { value: 0 } });
const context = () =>
  ({
    state: "running",
    currentTime: 0,
    destination: {},
    resume: async () => {},
    close: async () => {},
    createMediaStreamSource: node,
    createDelay: node,
    createMediaStreamDestination: () => ({ stream: BEHIND }),
    createAnalyser: () => ({ fftSize: 0, getFloatTimeDomainData: (into: Float32Array) => into.fill(level) }),
  }) as unknown as AudioContext;
/** Somebody speaks for so long, and is silent again. */
const speak = async (ms: number, loud = 0.2) => {
  level = loud;
  await pass(ms);
  level = 0.001;
};

beforeEach(() => {
  vi.useFakeTimers();
  level = 0.001;
  kept = {};
  recorders = [];
  tracks = [{ enabled: true, readyState: "live", stop: vi.fn() }];
  vi.stubGlobal("localStorage", { getItem: (key: string) => kept[key] ?? null, setItem: (key: string, value: string) => void (kept[key] = value), removeItem: (key: string) => void delete kept[key] });
  vi.stubGlobal("window", Object.assign(new EventTarget(), { isSecureContext: true, setInterval, clearInterval, setTimeout, clearTimeout, AudioContext: function () { return context(); } }));
  vi.stubGlobal("navigator", { userAgent: "", mediaDevices: { getUserMedia: async () => STREAM } });
  vi.stubGlobal("MediaRecorder", Recorder);
});
afterEach(() => {
  sleepSound();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("what was said is understood sooner", () => {
  const open = async (sooner: (recording: Blob, signal: AbortSignal) => Promise<string>, transcribe = vi.fn(async (_: Blob) => "All of it")) => {
    const ear = recorderEar({ context, seconds: 60, transcribe, sooner: () => sooner });
    await ear.open();
    return { ear, transcribe };
  };

  it("while it is waited for whether the person goes on: the turn ends as late as before, and its words are there then", async () => {
    const sent: Blob[] = [];
    const { ear, transcribe } = await open(async (recording) => (sent.push(recording), await pass0(600), "What is left?"));
    const over = vi.fn();
    const turn = ear.listen({ over });
    const text = vi.fn();
    void turn.text.then(text);
    await speak(1000);
    await pass(650);
    expect(sent).toHaveLength(0);
    await pass(100);
    expect([sent.length, await sent[0]!.text(), sent[0]!.type]).toEqual([1, "so far ", "audio/webm"]);
    await pass(PAUSE_MS - 750 - 100);
    expect([over.mock.calls.length, text.mock.calls.length]).toEqual([0, 0]);
    await pass(200);
    expect([over.mock.calls.length, text.mock.calls, transcribe.mock.calls.length]).toEqual([1, [["What is left?"]], 0]);
    ear.close();
  });
  const pass0 = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it("is forgotten when they go on, which is tried once in a turn: the whole of it is sent as ever", async () => {
    const signals: AbortSignal[] = [];
    const { ear, transcribe } = await open(async (_, signal) => (signals.push(signal), await pass0(300), "What is"));
    const turn = ear.listen({});
    await speak(1000);
    await pass(900);
    await speak(600);
    expect([signals.length, signals[0]!.aborted]).toEqual([1, true]);
    await pass(1000);
    await speak(400);
    await pass(2000);
    expect([await turn.text, signals.length, transcribe.mock.calls.length]).toEqual(["All of it", 1, 1]);
    expect(await transcribe.mock.calls[0]![0].text()).toBe("so far the rest ");
    // A knock is no word: what was understood before it holds.
    const second = ear.listen({});
    await speak(1000);
    await pass(800);
    await speak(50);
    await pass(2000);
    expect([await second.text, signals.at(-1)!.aborted, transcribe.mock.calls.length]).toEqual(["What is", false, 1]);
    // But who presses the button has said something: nothing of it is left out.
    const third = ear.listen({});
    await speak(1000);
    await pass(800);
    await speak(50);
    third.finish();
    await settle();
    expect([await third.text, transcribe.mock.calls.length]).toEqual(["All of it", 2]);
    ear.close();
  });

  it("is asked for again when that failed, and not at all where nothing is to be spared", async () => {
    const { ear, transcribe } = await open(async () => Promise.reject(new Error("busy")));
    const turn = ear.listen({});
    await speak(1000);
    await pass(2000);
    expect([await turn.text, transcribe.mock.calls.length]).toEqual(["All of it", 1]);
    // Dropped while it is understood, it is sent nowhere.
    const dropped = ear.listen({});
    await speak(1000);
    await pass(800);
    dropped.drop();
    await pass(3000);
    expect(transcribe).toHaveBeenCalledTimes(1);
    ear.close();
    const none = recorderEar({ context, seconds: 60, transcribe, sooner: () => null });
    await none.open();
    const plain = none.listen({});
    await speak(1000);
    await pass(2000);
    expect([await plain.text, transcribe.mock.calls.length]).toEqual(["All of it", 2]);
    none.close();
  });

  it("only while the service has requests to spare: after two a minute that were of no use, with half of its twenty left", async () => {
    const voice: VoiceInfo = { listen: "service", speak: "device", host: "spares.example", seconds: 60 };
    const aborted: boolean[] = [];
    const request: VoiceRequest = async (_, { signal }) => {
      const n = aborted.push(false) - 1;
      signal.addEventListener("abort", () => (aborted[n] = true));
      await pass0(300);
      return Response.json({ text: "So" });
    };
    const ear = makeEar(voice, request);
    await ear.open();
    /** One turn, with a pause for thought in the middle of it or without: how many requests it took. */
    const turn = async (thinks: boolean) => {
      const from = aborted.length;
      const one = ear.listen({});
      await speak(500);
      if (thinks) {
        await pass(1000);
        await speak(300);
      }
      await pass(2000);
      await one.text;
      return aborted.length - from;
    };
    // The minute of whatever was asked before is over.
    await pass(61_000);
    // What was of use counts for nothing of that: twelve turns without a pause in them, and all are understood sooner.
    const from = aborted.length;
    for (let i = 0; i < 12; i++) {
      const one = ear.listen({});
      await speak(500);
      await pass(800);
      expect(aborted.length - from).toBe(i + 1);
      await pass(1000);
      await one.text;
    }
    expect(aborted.slice(from)).not.toContain(true);
    await pass(61_000);
    expect([await turn(true), await turn(true), await turn(true), await turn(true)]).toEqual([2, 2, 2, 2]);
    // Ten by now, or nearly: who thinks again costs nothing more.
    expect([await turn(false), await turn(false), await turn(true), await turn(true)]).toEqual([1, 1, 1, 1]);
    await pass(61_000);
    expect(await turn(true)).toBe(2);
    ear.close();
  });
});
