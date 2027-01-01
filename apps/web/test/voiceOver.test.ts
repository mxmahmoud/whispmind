import * as React from "react";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOCALES, setLocaleResolver, tIn } from "@whispmind/shared";

// The shared UI components read the page's branding tag when they load.
vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {} };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { createVoiceChat, type Refusal, type VoiceAnswer, type VoiceChatOptions } from "../src/ai/voice/chat";
import { EarError, recorderEar, type EarEvents, type Turn } from "../src/ai/voice/ear";
import { makeEar, type VoiceInfo, type VoiceRequest } from "../src/ai/voice/means";
import type { MouthOptions } from "../src/ai/voice/mouth";
import { createFinder, createNotice, setTalksOver, talksOver } from "../src/ai/voice/over";
import { PAUSE_MS } from "../src/ai/voice/pause";
import { sleepSound } from "../src/ai/voice/sound";
import { VoiceChat, type VoiceMessage } from "../src/ai/voice/VoiceChat";
import { FakeDocument, press, propsOf } from "./fakeDom";

/**
 * Understood while it is waited for whether somebody goes on, and the voice interrupted by speaking: with stand-ins for the microphone and its
 * sound, the speech service and the voice.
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
  setTalksOver(false);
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
    // Something too short for a word may be one all the same, such as a "no": nothing of it is left out, by the pause or by a press.
    for (const pressed of [false, true]) {
      const turn = ear.listen({});
      await speak(1000);
      await pass(800);
      await speak(100);
      if (pressed) turn.finish();
      else await pass(2000);
      await settle();
      expect([await turn.text, signals.at(-1)!.aborted, transcribe.mock.calls.length]).toEqual(["All of it", true, pressed ? 3 : 2]);
    }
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

  it("only while the service has requests to spare: after one that was of no use, with twelve of its twenty left", async () => {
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
    // One pause for thought costs one more, and after that it isn't tried again so soon.
    expect([await turn(true), await turn(true)]).toEqual([2, 1]);
    await pass(61_000);
    expect([await turn(true), await turn(true), await turn(true), await turn(true)]).toEqual([2, 2, 2, 2]);
    // Eight by now: who thinks again costs nothing more.
    expect([await turn(false), await turn(false), await turn(true), await turn(true)]).toEqual([1, 1, 1, 1]);
    await pass(61_000);
    expect(await turn(true)).toBe(2);
    ear.close();
  });
});

describe("somebody in the room", () => {
  const notices = (notice: (level: number, now: number) => boolean, ...levels: [level: number, ms: number][]) => {
    let at = 1000;
    for (const [loud, ms] of levels) for (const end = at + ms; at < end; at += 50) if (notice(loud, at)) return true;
    return false;
  };
  it("is noticed within a quarter of a second, and no click, no knock and nothing as soft as what a device hears of itself", () => {
    expect(notices(createNotice(0.045), [0.001, 500], [0.2, 250])).toBe(true);
    // Syllables, with their gaps.
    expect(notices(createNotice(0.045), ...Array.from({ length: 4 }, () => [[0.1, 150], [0.01, 50]] as [number, number][]).flat())).toBe(true);
    expect(notices(createNotice(0.045), [0.9, 100], [0.001, 400], [0.9, 100], [0.001, 400], [0.9, 100])).toBe(false);
    expect(notices(createNotice(0.045), [0.04, 20_000])).toBe(false);
  });

  it("is told from the device's own voice by how loud that is here, which a try finds out and the device keeps", () => {
    const tries = (...levels: [number, number][]) => {
      const finder = createFinder();
      notices((loud, at) => (finder.hear(loud, at), false), ...levels);
      return finder.found();
    };
    expect(tries([0.001, 5000])).toBe(0.03);
    expect(tries([0.025, 5000])).toBe(0.045);
    expect(tries([0.06, 5000])).toBe(0.1);
    expect(kept["whispmind-voice-over-level"]).toBe("0.1");
    // What was found counts here from now on.
    expect([notices(createNotice(), [0.08, 2000]), notices(createNotice(), [0.12, 2000])]).toEqual([false, true]);
    // Nearly as loud as somebody in the room: they can't be told apart, and nothing is kept.
    expect([tries([0.09, 5000]), tries([0.3, 5000]), kept["whispmind-voice-over-level"]]).toEqual([null, null, "0.1"]);
    kept["whispmind-voice-over-level"] = "0";
    expect(notices(createNotice(), [0.04, 2000])).toBe(false);
  });

  it("is listened for only where the person wants it, on this device", () => {
    expect(talksOver()).toBe(false);
    setTalksOver(true);
    expect([talksOver(), kept["whispmind-voice-over"]]).toEqual([true, "on"]);
    setTalksOver(false);
    expect(talksOver()).toBe(false);
  });

  it("is heard from their first word on, and until then nothing is recorded or sent", async () => {
    const transcribe = vi.fn(async (_: Blob) => "Stop");
    const ear = recorderEar({ context, seconds: 60, transcribe });
    await ear.open();
    expect(tracks[0]!.enabled).toBe(false);
    const told: number[] = [];
    let end = ear.watch!((loud) => told.push(loud));
    level = 0.1;
    await pass(5000);
    expect([tracks[0]!.enabled, told.length, told[0], recorders.length, transcribe.mock.calls.length]).toEqual([true, 100, expect.closeTo(0.1), 0, 0]);
    end();
    expect(tracks[0]!.enabled).toBe(false);
    await pass(1000);
    expect(told).toHaveLength(100);

    end = ear.watch!(() => {});
    const turn = ear.listen({}, { goesOn: true });
    // The watch is over by itself, and its end takes the microphone from nobody.
    end();
    expect([recorders.map((one) => one.from), tracks[0]!.enabled]).toEqual([[BEHIND], true]);
    await pass(200);
    turn.finish();
    await settle();
    // What was said last is still on its way.
    expect([recorders[0]!.state, transcribe.mock.calls.length]).toEqual(["recording", 0]);
    await pass(650);
    expect([await turn.text, transcribe.mock.calls.length, tracks[0]!.enabled]).toEqual(["Stop", 1, false]);
    // The next turn is heard as ever.
    const next = ear.listen({});
    expect(recorders.at(-1)!.from).toBe(STREAM);
    next.drop();
    ear.close();
  });

  it("was none when nothing is understood: that is known at once, and not only after the pause", async () => {
    const ear = recorderEar({ context, seconds: 60, transcribe: async () => "never", sooner: () => async () => "" });
    await ear.open();
    ear.watch!(() => {});
    const turn = ear.listen({}, { goesOn: true });
    const text = vi.fn();
    void turn.text.then(text);
    await pass(960);
    expect(text.mock.calls).toEqual([[""]]);
    // A turn of its own waits for its pause.
    const other = ear.listen({});
    void other.text.then(text);
    await speak(500);
    await pass(900);
    expect(text).toHaveBeenCalledTimes(1);
    ear.close();
  });
});

describe("what is heard over the voice", () => {
  const over = async (sooner: (n: number) => Promise<string>) => {
    const sent: number[] = [];
    const transcribe = vi.fn(async (_: Blob) => "All of it");
    const began = Date.now();
    const ear = recorderEar({ context, seconds: 60, transcribe, sooner: () => () => sooner(sent.push(Date.now() - began)) });
    await ear.open();
    ear.watch!(() => {});
    const turn = ear.listen({}, { goesOn: true });
    const text = vi.fn();
    void turn.text.then(text);
    return { ear, turn, text, sent, transcribe };
  };

  it("is sent once its last word is in the recording, which hears it a moment later", async () => {
    const { ear, sent } = await over(async () => "Stop");
    await speak(500);
    // What the recorder has by now ends 0.6 seconds ago.
    await pass(850);
    expect(sent).toEqual([]);
    await pass(100);
    expect([sent.length, sent[0]! - 500 - 600 >= 200]).toEqual([1, true]);
    ear.close();
  });

  it("holds the voice for some seconds where it is music or a machine, and not for a minute", async () => {
    const { ear, sent, text, transcribe } = await over(async () => "");
    level = 0.2;
    await pass(4900);
    expect(sent).toEqual([]);
    await pass(200);
    expect([sent.length, text.mock.calls, transcribe.mock.calls.length]).toEqual([1, [[""]], 0]);
    ear.close();
  });

  it("goes on being heard where somebody speaks for so long without a pause", async () => {
    const { ear, sent, text, transcribe } = await over(async (n) => (n === 1 ? "I would like" : "I would like the other one"));
    await speak(7000);
    expect([sent.length, text.mock.calls.length]).toEqual([1, 0]);
    await pass(2000);
    expect([sent.length, text.mock.calls, transcribe.mock.calls.length]).toEqual([2, [["I would like the other one"]], 0]);
    ear.close();
  });
});

describe("the microphone, turned off right after the last word", () => {
  /** A microphone of its own each time that one is asked for. */
  type Track = { enabled: boolean; readyState: string; stop: () => void };
  const microphones = () => {
    const given: Track[] = [];
    vi.stubGlobal("navigator", {
      userAgent: "",
      mediaDevices: {
        getUserMedia: async () => {
          const track: Track = { enabled: true, readyState: "live", stop: () => void (track.readyState = "ended") };
          given.push(track);
          return { getTracks: () => [track], getAudioTracks: () => [track] };
        },
      },
    });
    return given;
  };

  it("hears nothing more from then on, and is let go of once the recorder has the last word", async () => {
    const given = microphones();
    const transcribe = vi.fn(async (_: Blob) => "What is left?");
    const ear = recorderEar({ context, seconds: 60, transcribe });
    await ear.open();
    const turn = ear.listen({});
    await speak(1000);
    turn.finish(true);
    ear.rest();
    expect([given[0], recorders[0]!.state]).toEqual([expect.objectContaining({ enabled: false, readyState: "live" }), "recording"]);
    await pass(99);
    expect(transcribe).not.toHaveBeenCalled();
    // Turned on again meanwhile, that is another one, which nothing of this takes away.
    await ear.open();
    await pass(1);
    expect([await turn.text, transcribe.mock.calls.length, given.map((one) => one.readyState)]).toEqual(["What is left?", 1, ["ended", "live"]]);
    const next = ear.listen({});
    expect(given[1]!.enabled).toBe(true);
    // Once they have been silent for a moment, there is nothing to wait for.
    await speak(1000);
    await pass(350);
    next.finish(true);
    ear.rest();
    await settle();
    expect([await next.text, given[1]!.readyState]).toEqual(["What is left?", "ended"]);

    // Ended while the last word is taken: nothing is sent, and nothing stays open.
    await ear.open();
    void ear.listen({});
    await speak(1000);
    const dropped = ear.listen({});
    await speak(1000);
    dropped.finish(true);
    ear.rest();
    ear.close();
    await pass(1000);
    expect([transcribe.mock.calls.length, given[2]!.readyState]).toEqual([2, "ended"]);
  });

  it("loses nothing where the recorder stops by itself while the last word is taken", async () => {
    microphones();
    const ear = recorderEar({ context, seconds: 60, transcribe: async () => (await new Promise((resolve) => setTimeout(resolve, 300)), "What is left?") });
    await ear.open();
    const turn = ear.listen({});
    await speak(1000);
    turn.finish(true);
    (recorders[0] as Recorder).stop();
    await pass(500);
    expect(await turn.text).toBe("What is left?");
    ear.close();
  });

  it("has all that was said over the voice, which is heard a moment later, and is let go of at once then", async () => {
    const given = microphones();
    const transcribe = vi.fn(async (_: Blob) => "Stop");
    const ear = recorderEar({ context, seconds: 60, transcribe });
    await ear.open();
    ear.watch!(() => {});
    const turn = ear.listen({}, { goesOn: true });
    await speak(300);
    turn.finish(true);
    ear.rest();
    expect([given[0]!.readyState, recorders[0]!.from, recorders[0]!.state]).toEqual(["ended", BEHIND, "recording"]);
    await pass(650);
    expect(transcribe).not.toHaveBeenCalled();
    await pass(100);
    expect([await turn.text, transcribe.mock.calls.length]).toEqual(["Stop", 1]);
    ear.close();
  });

  it("is turned off at any moment: what was said is sent once, and nothing where nobody had spoken by then", async () => {
    for (const twice of [false, true])
      for (let at = 0; at <= 3200; at += 50) {
        const given = microphones();
        const asked: string[] = [];
        let sends = 0;
        const understand = async () => (sends++, await new Promise((resolve) => setTimeout(resolve, 400)), "What is left?");
        let mouth: Omit<MouthOptions, "fetchSound" | "context"> | null = null;
        const chat = createVoiceChat({
          ear: recorderEar({ context, seconds: 60, transcribe: understand, sooner: () => understand }),
          mouth: (on) => ((mouth = on), { add: () => {}, end: () => {}, stop: () => {}, hold: () => {}, go: () => {}, saying: () => ({ now: "", around: "" }) }),
          ready: () => true,
          ask: async (question) => {
            asked.push(question);
            setTimeout(() => (chat.answer({ text: "Two tasks are left.", done: true, failed: false, changes: 0 }), mouth!.onDone()), 50);
            return true;
          },
          stopAnswer: () => {},
          describe: String,
        });
        await chat.start();
        // They speak from 0.3 to 1.3 seconds on. That is known after 0.12 seconds.
        setTimeout(() => (level = 0.2), 300);
        setTimeout(() => (level = 0.001), 1300);
        await pass(at);
        chat.mute();
        expect([at, given[0]!.enabled, chat.shown().note]).toEqual([at, false, null]);
        if (twice) chat.mute();
        await pass(6000 - at);
        const what = [at, twice];
        // Turned on again while they still speak, it takes the rest for another turn.
        if (twice && at > 300 && at < 1300) expect([what, asked.length > 0, sends]).toEqual([what, true, asked.length]);
        else if (at < 400 || at > 450) expect([what, asked, sends]).toEqual([what, at > 450 || twice ? ["What is left?"] : [], at > 450 || twice ? 1 : 0]);
        expect([what, chat.shown().state, given.filter((one) => one.readyState === "live").length]).toEqual([what, twice ? "listening" : "muted", twice ? 1 : 0]);
        chat.end();
        expect(given.every((one) => one.readyState === "ended")).toBe(true);
      }
  });
});

const says = (key: Parameters<typeof tIn>[1], params?: Record<string, string | number>) => `read ${tIn("en", key, params)}`;

/** A chat that can be interrupted by speaking, with stand-ins: what it was asked to do is in `log`. */
function scene({ saying = "Two tasks are left.", ...over }: Partial<VoiceChatOptions> & { saying?: string } = {}) {
  const log: string[] = [];
  let events: EarEvents = {};
  let turn: { resolve: (text: string) => void; reject: (e: unknown) => void } | null = null;
  let mouth: Omit<MouthOptions, "fetchSound" | "context"> | null = null;
  let told: ((level: number, now: number) => void) | null = null;
  const s = { saying };
  const ear = {
    steady: true,
    open: vi.fn(async () => {}),
    listen: (e: EarEvents, { goesOn }: { goesOn?: boolean } = {}): Turn => {
      log.push(goesOn ? "hears them" : "listen");
      told = null;
      events = e;
      const text = new Promise<string>((resolve, reject) => (turn = { resolve, reject }));
      return { text, finish: () => (log.push("finish"), e.over?.()), drop: () => void log.push("drop"), again: () => ({ text: Promise.resolve("Yes."), finish: () => {}, drop: () => {} }) };
    },
    watch: (tell: (level: number, now: number) => void) => {
      log.push("watch");
      const mine = (told = tell);
      return () => {
        if (told !== mine) return;
        told = null;
        log.push("unwatch");
      };
    },
    rest: () => void log.push("rest"),
    close: () => void log.push("close"),
  };
  const chat = createVoiceChat({
    ear,
    talksOver,
    mouth: (on) => {
      mouth = on;
      return {
        add: (x) => void log.push(...x.map((one) => `read ${one}`)),
        end: () => void log.push("end of text"),
        stop: () => void log.push("silent"),
        hold: () => void log.push("hold"),
        go: () => void log.push("go on"),
        saying: () => ({ now: s.saying, around: s.saying }),
      };
    },
    ready: () => true,
    ask: async (question, early): Promise<boolean | Refusal> => (log.push(`ask ${question}${early ? " (said before)" : ""}`), true),
    stopAnswer: () => void log.push("stop answer"),
    describe: (e) => (e as Error).message,
    onSpeech: () => void log.push("speaks"),
    ...over,
  });
  const answer = (a: Partial<VoiceAnswer>) => chat.answer({ text: "", done: false, failed: false, changes: 0, ...a });
  /** How loud it is for so long, where the microphone is watched. */
  const loud = async (ms: number, value = 0.2) => {
    for (let at = 0; at < ms; at += 50) {
      await pass(50);
      told?.(value, Date.now());
    }
  };
  return {
    s,
    chat,
    ear,
    log,
    answer,
    loud,
    state: () => chat.shown().state,
    mouth: () => mouth!,
    watched: () => !!told,
    async say(text: string) {
      events.speech?.();
      events.over?.();
      turn!.resolve(text);
      await settle();
    },
    /** What was said over the voice comes to its end, and is understood as this. */
    async understood(text: string | Error, ended = false) {
      if (!ended) events.over?.();
      if (typeof text === "string") turn!.resolve(text);
      else turn!.reject(text);
      await settle();
    },
    begins: () => events.speech?.(),
    ends: () => events.over?.(),
    clear: () => void (log.length = 0),
  };
}
/** It reads an answer that is there, and has been for a while. */
async function reading(over: Parameters<typeof scene>[0] = {}, a: Partial<VoiceAnswer> = { text: "Two tasks are left. The first is due.", done: true }) {
  setTalksOver(true);
  const s = scene(over);
  await s.chat.start();
  await s.say("What is left?");
  s.answer(a);
  s.mouth().onStart();
  await settle();
  await s.loud(600, 0.001);
  s.clear();
  return s;
}

describe("the voice chat, interrupted by speaking", () => {
  it("falls silent when somebody speaks, and deals with what they say as after a press", async () => {
    const s = await reading();
    expect([s.watched(), s.chat.shown().overheard, s.state()]).toEqual([true, true, "speaking"]);
    await s.loud(250);
    expect([s.log, s.state(), s.chat.shown().overheard]).toEqual([["hold", "hears them", "speaks"], "listening", false]);
    // The rest of the answer is still to come: no other chat takes the place of this one yet.
    expect(s.chat.answering()).toBe(true);
    await s.understood("And who waters the garden?");
    expect([s.log.slice(3), s.state()]).toEqual([["silent", "ask And who waters the garden?"], "thinking"]);
    // The large button ends what they say, as always.
    s.answer({ text: "Ada does. Every", done: false });
    s.mouth().onStart();
    await settle();
    await s.loud(600, 0.001);
    await s.loud(250);
    s.clear();
    s.chat.press();
    expect(s.log).toEqual(["finish"]);
    s.chat.end();
  });

  it("is only watched where the person wants that, and the microphone is on", async () => {
    setTalksOver(false);
    const s = scene();
    await s.chat.start();
    await s.say("What is left?");
    s.answer({ text: "Two tasks are left.", done: true });
    s.mouth().onStart();
    await settle();
    expect([s.watched(), s.chat.shown().overheard]).toEqual([false, false]);
    // Turned on while it reads, it counts at once; and off.
    setTalksOver(true);
    s.chat.overChanged();
    await settle();
    expect(s.watched()).toBe(true);
    setTalksOver(false);
    s.chat.overChanged();
    expect(s.watched()).toBe(false);
    setTalksOver(true);
    s.chat.overChanged();
    await settle();
    s.clear();
    s.chat.mute();
    expect([s.watched(), s.log, s.chat.shown().overheard]).toEqual([false, ["unwatch", "rest"], false]);
    s.chat.overChanged();
    await settle();
    expect(s.watched()).toBe(false);
    // On again while it still reads: asked for anew, and watched.
    s.ear.open.mockClear();
    s.chat.mute();
    await settle();
    expect([s.ear.open.mock.calls.length, s.watched(), s.state()]).toEqual([1, true, "speaking"]);
    // It listens once it has read, and the watch is over.
    s.mouth().onDone();
    expect([s.watched(), s.state()]).toEqual([false, "listening"]);
    s.chat.end();
  });

  it("reads on from the beginning of the sentence after a noise, a \"mhm\" and a \"yes\" that answers nothing, and after three of them without listening", async () => {
    const s = await reading();
    for (const [i, heard] of ["", "Mhm.", "Yes."].entries()) {
      await s.loud(250);
      await s.understood(heard);
      expect([heard, s.log.slice(0, 4), s.state(), s.chat.shown().heard]).toEqual([heard, ["hold", "hears them", "speaks", "go on"], "speaking", "What is left?"]);
      expect([heard, s.watched()]).toEqual([heard, i < 2]);
      await s.loud(600, 0.001);
      s.clear();
    }
    expect(s.chat.shown().note).toBe("It is noisy here, so only a tap interrupts me until this answer is over.");
    s.mouth().onDone();
    // The next answer is watched again.
    await s.say("And now?");
    s.answer({ text: "Nothing.", done: true });
    s.mouth().onStart();
    await settle();
    expect(s.watched()).toBe(true);
    s.chat.end();
  });

  it("takes no word of its own for somebody's, and a question for one whatever its words are", async () => {
    const s = await reading({ saying: "Two tasks are left." });
    await s.loud(250);
    await s.understood("tasks are left");
    expect(s.log.at(-2)).toBe("go on");
    await s.loud(600, 0.001);
    await s.loud(250);
    s.clear();
    await s.understood("Tasks are left?");
    expect(s.log).toEqual(["silent", "ask Tasks are left?"]);
    s.chat.end();
  });

  it("doesn't listen in the first moment of a sentence, in which a device may still hear itself", async () => {
    setTalksOver(true);
    const s = scene();
    await s.chat.start();
    await s.say("What is left?");
    s.answer({ text: "Two tasks are left.", done: true });
    s.mouth().onStart();
    await settle();
    s.clear();
    await s.loud(450);
    expect(s.log).toEqual([]);
    s.chat.end();
  });

  it("reads what came meanwhile after the sentence it was held in, and loses none of it", async () => {
    const s = await reading({}, { text: "Two tasks are left. The", done: false });
    await s.loud(250);
    s.answer({ text: "Two tasks are left. The first is due. The", done: false });
    s.answer({ text: "Two tasks are left. The first is due. The second can wait.", done: true });
    expect(s.log).toEqual(["hold", "hears them", "speaks"]);
    await s.understood("");
    expect([s.log.slice(3), s.state()]).toEqual([["go on", "read The first is due.", "read The second can wait.", "end of text", "watch"], "speaking"]);
    s.chat.end();
  });

  it("lets the work go on, as a press does: what was said waits for its end, \"stop\" is about the reading and \"cancel\" about the work", async () => {
    const s = await reading({}, { text: "Two tasks are left. The", done: false });
    await s.loud(250);
    await s.understood("Who waters the garden?");
    expect([s.log.slice(3), s.chat.shown().waiting]).toEqual([["silent", says("ai.voice.later")], ["Who waters the garden?"]]);
    s.chat.end();

    const stop = await reading({}, { text: "Two tasks are left. The", done: false });
    await stop.loud(250);
    await stop.understood("Stop.");
    expect([stop.log.slice(3), stop.state()]).toEqual([["silent", "listen"], "listening"]);
    stop.answer({ text: "Two tasks are left. The first is due.", done: true });
    expect(stop.log.slice(5)).toEqual([]);
    stop.chat.end();

    const cancel = await reading({}, { text: "Two tasks are left. The", done: false });
    await cancel.loud(250);
    await cancel.understood("Cancel.");
    expect(cancel.log.slice(3)).toEqual(["silent", "stop answer", says("ai.voice.cancelled")]);
    cancel.chat.end();

    // The answer was there before they had finished: they hear what came of it, and not all of it.
    const late = await reading({}, { text: "Two tasks are left. The", done: false });
    await late.loud(250);
    late.answer({ text: "Two tasks are left. The first is moved.", done: true, made: ["Done."] });
    await late.understood("Stop.");
    expect(late.log.slice(3)).toEqual(["silent", "read Done.", "end of text"]);
    late.chat.end();
  });

  it("takes a \"no\" for one in the middle of its question, and has a \"yes\" wait until it has asked", async () => {
    const shallI = tIn("en", "ai.voice.shallI");
    const apply = vi.fn(async () => ["Done."]);
    const waits = { text: "I can add that.", done: true, changes: 1, byWord: true };
    for (const [heard, comes] of [["Yes.", ["go on", "watch"]], ["No.", ["silent", says("ai.voice.wont"), "end of text"]]] as const) {
      const s = await reading({ apply, saying: shallI }, waits);
      await s.loud(250);
      await s.understood(heard);
      expect([heard, s.log.slice(3), apply.mock.calls.length]).toEqual([heard, comes, 0]);
      s.chat.end();
    }
    // It was silenced before it had asked: a yes that comes later is a question, and applies nothing.
    const cut = await reading({ apply, saying: shallI }, waits);
    await cut.loud(250);
    await cut.understood("Stop.");
    expect([cut.state(), cut.chat.shown().offers]).toEqual(["listening", false]);
    await cut.say("Yes.");
    expect([apply.mock.calls.length, cut.log.at(-1)]).toEqual([0, "ask Yes."]);
    cut.chat.end();
    // An "apply it" needs no question.
    const s = await reading({ apply, saying: shallI }, waits);
    await s.loud(250);
    await s.understood("Apply it.");
    expect([apply.mock.calls.length, s.log.slice(3)]).toEqual([1, ["silent", "read Done.", "end of text"]]);
    s.chat.end();
  });

  it("asks for the web to the end: a \"yes\" before that is none, whatever it names, and a \"no\" is one", async () => {
    const consent = { words: "pool" };
    const [asks, yesOrNo, holds] = ["Shall I search the web for «pool»?", "Say yes or no.", "Yes counts for this conversation."];
    for (const saying of [asks, yesOrNo, holds])
      for (const heard of ["Yes.", "Yes, look it up.", "Search the web."]) {
        const s = await reading({ saying }, { done: true, consent });
        await s.loud(250);
        await s.understood(heard);
        expect([saying, heard, s.log.slice(3)]).toEqual([saying, heard, ["go on", "watch"]]);
        // It is one after the question.
        s.mouth().onDone();
        await pass(2000);
        await s.say("Yes, look it up.");
        expect(s.log.at(-1)).toBe("ask Yes, look it up.");
        s.chat.end();
      }
    for (const heard of ["No.", "No, thanks.", "Shell I search the web. No!"]) {
      const s = await reading({ saying: heard.startsWith("S") ? asks : yesOrNo }, { done: true, consent });
      await s.loud(250);
      await s.understood(heard);
      expect([heard, s.log.slice(3)]).toEqual([heard, ["silent", `ask ${heard.replace("Shell I search the web. ", "")}`]]);
      s.chat.end();
    }
  });

  it("takes \"search the web\", said over anything else, for a question, and for no yes to what was asked before", async () => {
    const s = await reading();
    await s.loud(250);
    await s.understood("Search the web.");
    expect(s.log.slice(3)).toEqual(["silent", "ask Search the web. (said before)"]);
    s.chat.end();
  });

  it("asks for the web sentence by sentence, in every language, and in one where nobody can speak over it", async () => {
    for (const language of LOCALES)
      for (const words of ["Dr. No? {words} $& 2.5", null]) {
        setTalksOver(true);
        const s = scene({ language });
        await s.chat.start();
        await s.say("What is left?");
        s.clear();
        s.answer({ done: true, consent: { words } });
        const whole = tIn(language, words ? "ai.voice.askWebFor" : "ai.voice.askWeb", words ? { words } : {});
        const read = s.log.slice(0, -1).map((one) => one.replace("read ", ""));
        expect([language, read.length, read.join(" ")]).toEqual([language, 3, whole]);
        s.chat.end();
      }
    setTalksOver(false);
    const s = scene();
    await s.chat.start();
    await s.say("What is left?");
    s.clear();
    s.answer({ done: true, consent: { words: "pool" } });
    expect(s.log).toEqual([says("ai.voice.askWebFor", { words: "pool" }), "end of text"]);
    s.chat.end();
  });

  it("lets go of a microphone that was given only once the voice chat had come to rest", async () => {
    setTalksOver(true);
    let give = () => {};
    const s = scene({ ask: async () => ({ why: "This conversation is full." }) });
    await s.chat.start();
    await s.say("What is left?");
    s.chat.mute();
    s.mouth().onStart();
    await settle();
    s.ear.open.mockImplementation(() => new Promise<void>((resolve) => (give = resolve)));
    s.chat.mute();
    await settle();
    s.mouth().onDone();
    expect(s.state()).toBe("paused");
    s.clear();
    give();
    await settle();
    expect([s.log, s.state(), s.watched()]).toEqual([["rest"], "paused", false]);
    s.chat.end();
  });

  it("asks for the microphone once in an answer, and not at each of its sentences when it is refused", async () => {
    setTalksOver(true);
    const s = scene();
    await s.chat.start();
    await s.say("What is left?");
    s.chat.mute();
    s.answer({ text: "Two tasks are left. The", done: false });
    s.ear.open.mockClear();
    s.ear.open.mockImplementation(async () => Promise.reject(new EarError("denied")));
    s.chat.mute();
    for (let i = 0; i < 4; i++) {
      s.mouth().onStart();
      await settle();
    }
    expect([s.ear.open.mock.calls.length, s.state()]).toEqual([1, "speaking"]);
    s.chat.end();
  });

  it("takes a \"yes\" that was said over the reading and is sent again later for none to what was asked since", async () => {
    const apply = vi.fn(async () => ["Done."]);
    const s = await reading({ apply }, { text: "I can add that.", done: true, changes: 1, byWord: true });
    await s.loud(250);
    await s.understood(new Error("No answer."));
    // It has read on, and asked: "Shall I do it like that?"
    s.mouth().onDone();
    expect([s.state(), s.chat.shown().unsent]).toEqual(["paused", true]);
    s.clear();
    s.chat.resend(true);
    await settle();
    expect([apply.mock.calls.length, s.log]).toEqual([0, ["listen"]]);
    s.chat.end();
  });

  it("loses nothing of the answer when the service can't say what that was, and says so", async () => {
    const s = await reading();
    await s.loud(250);
    await s.understood(new Error("No answer."));
    expect([s.log.includes("go on"), s.state(), s.chat.shown().problem, s.watched()]).toEqual([true, "speaking", "No answer.", false]);
    s.mouth().onDone();
    expect([s.state(), s.chat.shown().problem]).toEqual(["paused", "No answer."]);
    s.chat.end();

    // Kept for a while, as the service takes no recording just now: nobody waits so long for the rest.
    const later = await reading();
    await later.loud(250);
    later.ends();
    later.chat.waitsFor(40);
    expect([later.log.slice(3), later.state()]).toEqual([["go on"], "speaking"]);
    await later.loud(1000);
    expect(later.log).toHaveLength(4);
    later.chat.waitsFor(null);
    // It was a noise: what is read isn't cut off for it.
    await later.understood("", true);
    expect([later.state(), later.log.slice(4)]).toEqual(["speaking", ["watch"]]);
    later.chat.end();
  });

  it("still tells what came of an answer that was over while it said that it stops, and nothing was understood", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("What is left?");
    s.chat.press();
    s.ends();
    s.chat.cancel();
    s.mouth().onStart();
    s.answer({ done: true, made: ["Done."], undo: "Say “undo”." });
    s.clear();
    await s.understood("", true);
    expect(s.log).toEqual([says("ai.voice.stays"), "end of text"]);
    s.chat.end();
  });

  it("deals with what is said over it when the microphone is turned off then, reads on after a noise, and is silent at a press", async () => {
    for (const [heard, goesOn] of [["And who waters the garden?", ["silent", "ask And who waters the garden?"]], ["", ["go on"]], ["Mhm.", ["go on"]]] as const) {
      const s = await reading();
      await s.loud(250);
      s.chat.mute();
      expect([s.log.slice(3), s.state(), s.chat.shown().muted]).toEqual([["finish", "rest"], "thinking", true]);
      await s.understood(heard, true);
      // It reads on without listening.
      expect([heard, s.log.slice(5), s.state(), s.watched()]).toEqual([heard, goesOn, heard.startsWith("And") ? "thinking" : "speaking", false]);
      s.chat.end();
    }
    const pressed = await reading();
    await pressed.loud(250);
    await settle();
    pressed.chat.cancel();
    pressed.chat.press();
    expect(pressed.log.at(-1)).toBe("finish");
    pressed.chat.end();
    expect(pressed.state()).toBe("over");
  });

  it("listens after a noise when the microphone was turned off and on again meanwhile, and there is nothing more to read", async () => {
    const s = await reading({}, { text: "Two tasks are left.", written: true, looking: true });
    s.mouth().onQuiet!();
    expect([s.state(), s.watched()]).toEqual(["thinking", true]);
    await s.loud(250);
    s.chat.mute();
    s.chat.mute();
    await s.understood("", true);
    expect([s.log.at(-1), s.state()]).toEqual(["listen", "listening"]);
    s.chat.end();
  });

  it("goes on after a noise over its last words when the conversation was too busy for what was said before", async () => {
    setTalksOver(true);
    for (const question of ["Undo that", "And who waters the garden?"]) {
      let refuse: (why: Refusal) => void = () => {};
      const s = scene({ ask: () => new Promise((resolve) => (refuse = resolve)) });
      await s.chat.start();
      s.begins();
      s.chat.mute();
      s.chat.mute();
      await s.understood(question, true);
      await settle();
      await s.say("And eggs");
      s.mouth().onStart();
      await settle();
      await s.loud(600, 0.001);
      await s.loud(250);
      s.clear();
      refuse({ busy: true });
      await settle();
      expect([question, s.log]).toEqual([question, ["end of text"]]);
      await s.understood("");
      expect([s.log.includes("go on"), s.state()]).toEqual([true, "speaking"]);
      s.mouth().onDone();
      expect(s.chat.shown().waiting.join()).toBe(question === "Undo that" ? "And eggs" : "");
      s.chat.end();
    }
  });

  it("is told the end of an answer that comes while the microphone is asked for to be watched", async () => {
    setTalksOver(true);
    const s = scene();
    await s.chat.start();
    await s.say("Write the plan of the week into my notes");
    s.chat.press();
    s.chat.mute();
    s.chat.mute();
    await settle();
    s.begins();
    s.chat.mute();
    s.chat.cancel();
    s.mouth().onStart();
    await s.understood("", true);
    s.ear.open.mockImplementationOnce(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
    s.chat.mute();
    s.clear();
    s.answer({ done: true });
    expect([s.log, s.state()]).toEqual([["end of text"], "speaking"]);
    await pass(50);
    s.mouth().onDone();
    await settle();
    expect(s.state()).toBe("listening");
    s.chat.end();
  });

  describe("tried", () => {
    /** The try, with how loud it is during each of its two sentences. */
    const tried = async (first: number, second: number) => {
      const s = scene();
      await s.chat.start();
      s.clear();
      const done = s.chat.tryOver();
      for (const loud of [first, second]) {
        await settle();
        if (s.log.at(-1) !== "end of text") break;
        s.mouth().onStart();
        await s.loud(3000, loud);
        if (!s.log.slice(-1)[0]!.startsWith("silent")) s.mouth().onDone();
      }
      await pass(1100);
      await done;
      return s;
    };
    const first = [says("ai.voice.overTry"), "end of text"];
    const second = [says("ai.voice.overTryNow"), "end of text"];

    it("says a sentence nobody is to interrupt and one that they are to, and whether it can tell the two voices apart; nothing is recorded", async () => {
      const s = await tried(0.002, 0.2);
      expect(s.log).toEqual(["drop", "watch", ...first, "unwatch", "silent", "watch", ...second, "unwatch", "silent", "listen"]);
      expect([s.state(), s.chat.shown().note, kept["whispmind-voice-over-level"]]).toEqual(["listening", "It works: I heard you while I was speaking. Turn on “Interrupt by speaking” to do that at any time.", "0.03"]);
      setTalksOver(true);
      s.chat.overChanged();
      expect(s.chat.shown().note).toBe("It works: I heard you while I was speaking. You can interrupt me like that at any time.");
      // The end of their "stop" is no question.
      await s.say("Stop");
      expect(s.log.at(-1)).toBe("listen");
      s.chat.end();
    });

    it("says what its end means for who has it turned on already", async () => {
      setTalksOver(true);
      const s = await tried(0.002, 0.2);
      expect(s.chat.shown().note).toBe("It works: I heard you while I was speaking. You can interrupt me like that at any time.");
      s.chat.end();
    });

    it("says that it is a try while it is one, and how to end it", async () => {
      const s = scene();
      await s.chat.start();
      const tries: boolean[] = [s.chat.shown().tries];
      void s.chat.tryOver();
      await settle();
      tries.push(s.chat.shown().tries);
      s.chat.tap();
      await settle();
      tries.push(s.chat.shown().tries);
      expect([tries, s.state()]).toEqual([[false, true, false], "listening"]);
      s.chat.end();
    });

    it("says that it heard itself, or didn't hear the person", async () => {
      const itself = await tried(0.3, 0);
      expect([itself.log, itself.chat.shown().note]).toEqual([["drop", "watch", ...first, "unwatch", "silent", "listen"], tIn("en", "ai.voice.overItself", { name: "Interrupt by speaking" })]);
      itself.chat.end();
      const unheard = await tried(0.002, 0.01);
      expect([unheard.state(), unheard.chat.shown().note]).toEqual(["listening", "I didn't hear you while I was speaking. Try again a little louder, or tap to interrupt."]);
      unheard.chat.end();
    });

    it("asks for a microphone that was let go of as ever, once, and says why it can't be had", async () => {
      const s = scene();
      await s.chat.start();
      await s.understood(new EarError("idle"), true);
      expect(s.state()).toBe("paused");
      s.ear.open.mockClear();
      let refuse = (_: unknown) => {};
      s.ear.open.mockImplementation(() => new Promise<void>((_, reject) => (refuse = reject)));
      const done = s.chat.tryOver();
      // So that a phone that covers the page for its question doesn't end the voice chat.
      expect(s.state()).toBe("starting");
      refuse(new EarError("denied"));
      await done;
      expect([s.ear.open.mock.calls.length, s.state(), s.chat.shown().problem]).toEqual([1, "paused", new EarError("denied").message]);
      s.ear.open.mockImplementation(async () => {});
      void s.chat.tryOver();
      await settle();
      expect([s.state(), s.log.at(-1)]).toEqual(["speaking", "end of text"]);
      s.chat.end();
    });

    it("ends at a press and when the microphone is turned off, and doesn't begin while there is something else to do", async () => {
      const s = scene();
      await s.chat.start();
      void s.chat.tryOver();
      await settle();
      s.mouth().onStart();
      s.chat.press();
      await settle();
      expect([s.state(), s.watched(), s.chat.shown().note]).toEqual(["listening", false, null]);
      void s.chat.tryOver();
      await settle();
      s.chat.mute();
      expect([s.state(), s.watched()]).toEqual(["muted", false]);
      s.clear();
      await s.chat.tryOver();
      s.chat.mute();
      await settle();
      await s.say("What is left?");
      s.clear();
      await s.chat.tryOver();
      expect(s.log).toEqual([]);
      s.chat.end();
    });
  });
});

describe("the window of the voice chat", () => {
  const drawn: (() => Promise<void>)[] = [];
  afterEach(async () => {
    for (const leave of drawn.splice(0)) await leave();
  });
  async function open(voice: Partial<VoiceInfo> = {}) {
    const doc = new FakeDocument();
    vi.stubGlobal("document", Object.assign(doc, { visibilityState: "visible", addEventListener: () => {}, removeEventListener: () => {} }));
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("SpeechSynthesisUtterance", class {
      onend: (() => void) | null = null;
      constructor(public text: string) {}
    });
    const spoken: string[] = [];
    Object.assign(globalThis.window, { document: doc, webkitSpeechRecognition: class { start() {} abort() {} }, speechSynthesis: { getVoices: () => [{ lang: "en-US", localService: true, default: true }], speak: (u: { text: string }) => void (u.text && spoken.push(u.text)), cancel: () => {} } });
    const { createRoot } = await import("react-dom/client");
    const box = doc.body.appendChild(doc.createElement("div"));
    const root = createRoot(box as unknown as Element);
    const c = { messages: [] as VoiceMessage[], words: "What is left?" };
    const draw = () =>
      act(async () => {
        const chat = React.createElement(VoiceChat, {
          voice: { listen: "service", speak: "device", host: "speech.example.org", seconds: 60, ...voice },
          request: async () => Response.json({ text: c.words }),
          describe: (e) => (e as Error).message,
          messages: c.messages,
          onAsk: async () => true,
          onStop: () => {},
          onEnd: () => {},
        });
        root.render(React.createElement(QueryClientProvider, { client: new QueryClient() }, chat));
        await settle();
      });
    await draw();
    drawn.push(() => act(async () => root.unmount()));
    return { c, box, draw, spoken, pass: (ms: number) => act(async () => void (await pass(ms))), state: () => box.querySelector("[data-voice-chat]")!.getAttribute("data-voice-chat") };
  }

  it("lets it be chosen and tried, says what to do while it reads, and goes on with what was said", async () => {
    const v = await open();
    const choice = () => v.box.querySelector("[data-voice-over]")!;
    expect([choice().getAttribute("data-voice-over"), choice().textContent]).toEqual(["off", expect.stringContaining("Interrupt by speaking")]);
    await act(async () => propsOf(choice().querySelector("input")!).onChange({ target: { checked: true } }));
    expect([choice().getAttribute("data-voice-over"), kept["whispmind-voice-over"]]).toEqual(["on", "on"]);
    level = 0.2;
    await v.pass(500);
    level = 0.001;
    await v.pass(2000);
    v.c.messages = [{ role: "user", content: "What is left?" }, { role: "assistant", askId: "a1", content: "Two tasks are left. The first is due." }] as VoiceMessage[];
    await v.draw();
    await v.pass(600);
    expect([v.state(), v.spoken, v.box.querySelector("[data-voice-hint]")!.textContent]).toEqual(["speaking", ["Two tasks are left."], "To interrupt, just talk, or tap anywhere here."]);
    // Nothing to try now.
    expect(v.box.querySelector("[data-voice-over-try]")!.getAttribute("aria-disabled")).toBe("true");
    const before = recorders.length;
    level = 0.2;
    await v.pass(300);
    expect([v.state(), recorders.length - before, recorders.at(-1)!.from]).toEqual(["listening", 1, BEHIND]);
  });

  it("begins the try at its button", async () => {
    const v = await open();
    await act(async () => void (press(v.box.querySelector("[data-voice-over-try]")!), await settle()));
    await v.pass(10);
    expect([v.state(), v.spoken, v.box.querySelector("[data-voice-heard]")!.textContent]).toEqual(["speaking", [tIn("en", "ai.voice.overTry")], tIn("en", "ai.voice.overTry")]);
    // They were just asked to be silent, and not to talk.
    expect(v.box.querySelector("[data-voice-hint]")!.textContent).toBe("This is only a try. Tap anywhere here to end it.");
  });

  it("offers nothing of it where the browser's recognition hears, which would hear the voice as well", async () => {
    kept["whispmind-voice-told"] = JSON.stringify([""]);
    const v = await open({ listen: "browser", host: null });
    expect([v.box.querySelector("[data-voice-chat]") !== null, v.box.querySelector("[data-voice-over]")]).toEqual([true, null]);
  });
});

it("goes on listening to somebody who speaks while the conversation turns out to be busy, also in what the window says", async () => {
  let taken: (what: Refusal) => void = () => {};
  const s = scene({ free: () => false, ask: () => new Promise((resolve) => (taken = resolve)) });
  await s.chat.start();
  await s.say("What is left?");
  s.chat.press();
  s.begins();
  s.clear();
  taken({ busy: true });
  await settle();
  expect([s.state(), s.chat.shown().waiting]).toEqual(["listening", ["What is left?"]]);
  // A press ends what they say, and doesn't forget it.
  s.chat.press();
  expect(s.log).toEqual(["finish"]);
  s.chat.end();
});

it("asks for a microphone that failed only once the reading is over", async () => {
  const s = await reading();
  await s.loud(250);
  await s.understood(new EarError("none"));
  expect([s.state(), s.log.includes("go on")]).toEqual(["speaking", true]);
  s.ear.open.mockClear();
  s.mouth().onDone();
  expect([s.state(), s.ear.open.mock.calls.length]).toEqual(["paused", 0]);
  s.chat.end();
});
