import * as React from "react";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { formatDateString, setLocaleResolver, tIn, type AiPressReason, type AiProposalPreview, type Locale } from "@whispmind/shared";

// The shared UI components read the page's branding tag when they load.
vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {} };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { aiRunsApi } from "../src/ai/api";
import { changesKey } from "../src/ai/UndoChange";
import { keepAwake } from "../src/ai/voice/awake";
import { createVoiceChat, LONG_MS, NOTHING_MS, THINKS_MS, WRITES_MS, type Refusal, type VoiceAnswer, type VoiceChatOptions } from "../src/ai/voice/chat";
import { EarError, IDLE_MS, recognitionEar, recorderEar, type EarEvents, type Turn } from "../src/ai/voice/ear";
import { AUTO, choseAuto, goOnIn, languagesToAsk, onVoiceLanguage, readingLanguage, setVoiceLanguage, voiceLanguage } from "../src/ai/voice/language";
import { endVoice, onScreen, watchLeaving } from "../src/ai/voice/leaving";
import { createMouth, deviceVoice, NotHeard, type MouthOptions } from "../src/ai/voice/mouth";
import { createPause, PAUSE_MS, WORDS_PAUSE_MS } from "../src/ai/voice/pause";
import { sentencesToRead } from "../src/ai/voice/plain";
import { sleepSound } from "../src/ai/voice/sound";
import { setVoiceSpeed, SPEEDS, voiceSpeed } from "../src/ai/voice/speed";
import { stretched } from "../src/ai/voice/stretch";
import { canVoice, listensIn, makeEar, makeMouth, whereTo, type SameVoice, type VoiceInfo, type VoiceRequest } from "../src/ai/voice/means";
import { ListenButton, useCanRead } from "../src/ai/voice/ListenButton";
import { createFollower } from "../src/ai/voice/follow";
import { COMMAND_MOST, COMMAND_PAUSE, CommandLine, DictateButton, dictation, HOLD_MS, type CommandState } from "../src/ai/voice/VoiceButtons";
import { afterwards, ofChanges, searchWords, VoiceChat, type VoiceMessage } from "../src/ai/voice/VoiceChat";
import { voiceStatus, type VoiceSetup } from "../src/ai/voice/VoiceStatus";
import { VoiceTry } from "../src/ai/voice/VoiceTry";
import { FakeDocument, press as pressNode, propsOf } from "./fakeDom";

/** The voice chat, the voice command and answers read aloud, with stand-ins for the microphone, the browser's recognition and the voices. */

let locale: Locale = "en";
setLocaleResolver(() => locale);
beforeEach(() => {
  locale = "en";
  vi.useFakeTimers();
  // A device that names no language of its own: what is spoken is taken to be the language of the interface.
  vi.stubGlobal("navigator", { userAgent: "" });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
/** Lets promises that are ready go on. */
const settle = () => vi.advanceTimersByTimeAsync(0);
/** Where the language chosen to speak in is kept. */
const CHOSEN = "whispmind-voice-language";
/** A device with these languages, in this order, and a browser that keeps what it is given, as `kept` shows. */
function speaks(languages: string[], more: object = {}, kept: Record<string, string> = {}) {
  vi.stubGlobal("navigator", { userAgent: "", languages, ...more });
  vi.stubGlobal("localStorage", { getItem: (key: string) => kept[key] ?? null, setItem: (key: string, value: string) => void (kept[key] = value), removeItem: (key: string) => void delete kept[key] });
  return kept;
}

describe("the language that is listened in", () => {
  it("is the one chosen on this device, else the device's first one that the app speaks, else that of the interface", () => {
    // Somebody reads English and speaks German: the device says so, and it is asked once which of the two it is.
    speaks(["de-AT", "en-US"]);
    expect([voiceLanguage(), languagesToAsk()]).toEqual(["de", ["de", "en"]]);
    // Only the five the app speaks, and never more than two letters: the Android app adds the region itself.
    speaks(["pt-BR", "it-CH"]);
    expect(voiceLanguage()).toBe("it");
    speaks(["pt-BR"]);
    expect([voiceLanguage(), languagesToAsk()]).toEqual(["en", null]);
    locale = "fr";
    expect(voiceLanguage()).toBe("fr");
    // The same on both sides: nothing to ask.
    speaks(["fr-FR", "en"]);
    expect([voiceLanguage(), languagesToAsk()]).toEqual(["fr", null]);

    locale = "en";
    const kept = speaks(["de-DE"]);
    const told = vi.fn();
    const off = onVoiceLanguage(told);
    setVoiceLanguage("es");
    expect([voiceLanguage(), languagesToAsk(), kept[CHOSEN], told.mock.calls.length]).toEqual(["es", null, "es", 1]);
    off();
    setVoiceLanguage("it");
    expect([voiceLanguage(), told.mock.calls.length]).toEqual(["it", 1]);
    // What is kept is read as strictly: anything else counts as nothing chosen.
    for (const junk of ["es-MX", "ES", "xx", ""]) {
      kept[CHOSEN] = junk;
      expect([junk, voiceLanguage()]).toEqual([junk, "de"]);
    }
  });

  it("holds for the page where the browser keeps nothing", () => {
    vi.stubGlobal("navigator", { userAgent: "", languages: ["de"] });
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => void 0 });
    setVoiceLanguage("fr");
    expect([voiceLanguage(), languagesToAsk()]).toEqual(["fr", null]);
    // Kept after all, by a browser that does: that is what counts from then on.
    const kept = speaks(["de"]);
    setVoiceLanguage("it");
    kept[CHOSEN] = "es";
    expect(voiceLanguage()).toBe("es");
    delete kept[CHOSEN];
    expect(voiceLanguage()).toBe("de");
  });
});

describe("the language \"Automatic\"", () => {
  it("goes on in the language of before until another one is heard, and holds only while it is chosen", () => {
    const kept = speaks(["de-DE", "tr"]);
    const told = vi.fn();
    const off = onVoiceLanguage(told);
    setVoiceLanguage(AUTO);
    // Nobody is asked which of two languages is spoken: that is found out.
    expect([choseAuto(), voiceLanguage(), readingLanguage(), languagesToAsk(), kept[CHOSEN]]).toEqual([true, "de", "de", null, "auto"]);
    goOnIn("tr");
    goOnIn("tr");
    expect([choseAuto(), voiceLanguage(), readingLanguage()]).toEqual([true, "tr", "tr"]);
    // Whoever listens knows a language that was only heard from one that was chosen.
    expect(told.mock.calls).toEqual([[true], [false]]);
    setVoiceLanguage("fr");
    goOnIn("tr");
    expect([choseAuto(), voiceLanguage()]).toEqual([false, "fr"]);
    // Chosen again, it begins with the language of before, and not with the one heard long ago.
    setVoiceLanguage(AUTO);
    expect(voiceLanguage()).toBe("fr");
    off();
    // Where the browser keeps nothing, for as long as the page is there.
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => void 0 });
    setVoiceLanguage(AUTO);
    goOnIn("it");
    expect([choseAuto(), voiceLanguage()]).toEqual([true, "it"]);
    setVoiceLanguage("de");
    expect([choseAuto(), voiceLanguage()]).toEqual([false, "de"]);
    // Nothing of it is left for the next test.
    speaks([]);
    setVoiceLanguage("en");
    setVoiceLanguage(AUTO);
    speaks([]);
  });

  it("counts only where the speech service finds the language out: anything else hears in one", () => {
    vi.stubGlobal("window", { isSecureContext: true });
    speaks(["de-DE"], { mediaDevices: { getUserMedia: () => {} } });
    vi.stubGlobal("MediaRecorder", class {});
    const voice: VoiceInfo = { listen: "service", speak: "device", host: "auto.example", seconds: 60, auto: true };
    expect(listensIn(voice)).toBe("de");
    setVoiceLanguage(AUTO);
    expect([listensIn(voice), listensIn({ ...voice, auto: undefined }), listensIn({ ...voice, listen: "browser", host: null })]).toEqual(["auto", "de", "de"]);
  });
});

describe("the speed of the voice", () => {
  it("is the one chosen on this device, one of a few, and holds for the page where the browser keeps nothing", () => {
    const kept = speaks(["en"]);
    expect(voiceSpeed()).toBe(1);
    setVoiceSpeed("1.3");
    expect([voiceSpeed(), kept["whispmind-voice-speed"]]).toEqual([1.3, "1.3"]);
    for (const junk of ["2", "fast", "", null]) setVoiceSpeed(junk);
    expect(voiceSpeed()).toBe(1.3);
    kept["whispmind-voice-speed"] = "40";
    expect(voiceSpeed()).toBe(1);
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => void 0 });
    setVoiceSpeed(0.75);
    expect(voiceSpeed()).toBe(0.75);
    setVoiceSpeed(1);
    expect(voiceSpeed()).toBe(1);
  });
});

describe("what of an answer is read aloud", () => {
  it("is plain sentences: no signs, code, tables, citations, pictures or addresses", () => {
    const answer = [
      "## Plan ✨",
      "**Two** tasks are _left_ [2], see [the list](https://example.org/a_b) or https://example.org/x?y=1. Press `Enter`!",
      "- Buy *paint*",
      "- [x] Call Alex",
      "```js\nconst secret = 1;\n```",
      "| Task | Due |\n|---|---|\n| A | 1 |\n| B | 2 |",
      "> Mail alex@example.org.",
      "---",
      "Done<br>now. Run `rm -rf /tmp/x`.",
    ].join("\n\n");
    expect(sentencesToRead(answer, true)).toEqual([
      "Plan",
      "Two tasks are left, see the list or a link.",
      "Press Enter!",
      "Buy paint",
      "Call Alex",
      "some code",
      "a table with 2 rows",
      "Mail a link.",
      "Done now.",
      "Run some code.",
    ]);
    locale = "de";
    expect(sentencesToRead("| A |\n|---|\n| 1 |", true)).toEqual(["eine Tabelle mit einer Zeile"]);
    // The words put in go by the language spoken, as the voice that reads them does, and not by that of the interface.
    locale = "en";
    speaks(["de-DE"]);
    expect(sentencesToRead("Siehe https://example.org/x.\n\n```\nx = 1\n```", true)).toEqual(["Siehe ein Link.", "etwas Code"]);
    expect(sentencesToRead("Voir https://example.org/x.", true, "fr")).toEqual(["Voir un lien."]);
  });

  it("begins while the answer is being written, and what was given stays as it is", () => {
    const answer = "Two tasks are left. The **first** is due on Monday. The second can wait.\n\n| Task | Due |\n|---|---|\n| A | 1 |\n\n1. Paint\n2. Call Alex\n\n```\nx = 1\n```\n\nThat is all. Good luck.";
    const whole = sentencesToRead(answer, true);
    let before: string[] = [];
    for (let i = 1; i <= answer.length; i++) {
      const now = sentencesToRead(answer.slice(0, i), false);
      // Missing for a moment, at most, and never another one in its place.
      expect(now.slice(0, before.length), answer.slice(0, i)).toEqual(before.slice(0, now.length));
      if (now.length > before.length) before = now;
    }
    expect(whole.slice(0, before.length)).toEqual(before);
    expect(sentencesToRead("Two tasks are left. The fir", false)).toEqual(["Two tasks are left."]);
    // A table is not read as its first line, before it is known to be one.
    expect(sentencesToRead("| Task. | Due. |", false)).toEqual([]);
  });

  it("takes a German date for no end of a sentence, and a number at the end for one", () => {
    const answer = "Verstanden habe ich: Freitag, 1. Januar. Der Maler streicht den 2. Stock. Neu ist Zimmer 4. Licht fehlt noch. Es sind 3. Mehr nicht.";
    const each = ["Verstanden habe ich: Freitag, 1. Januar.", "Der Maler streicht den 2. Stock.", "Neu ist Zimmer 4.", "Licht fehlt noch.", "Es sind 3.", "Mehr nicht."];
    expect(sentencesToRead(answer, true, "de")).toEqual(each);
    // Nor for half of one while it is written.
    for (let i = 1; i <= answer.length; i++) {
      const now = sentencesToRead(answer.slice(0, i), false, "de");
      expect(now, answer.slice(0, i)).toEqual(each.slice(0, now.length));
    }
  });

  it("cuts a sentence without an end where a voice may breathe", () => {
    const long = sentencesToRead(`${"one two three, ".repeat(100)}end`, true);
    expect(long.length).toBeGreaterThan(3);
    for (const part of long) expect(part.length).toBeLessThanOrEqual(400);
    expect(long.join(" ")).toBe(`${"one two three, ".repeat(100)}end`);
  });
});

describe("the pause that ends a turn", () => {
  const run = (levels: [level: number, ms: number][]) => {
    const pause = createPause();
    let now = 0;
    for (const [level, ms] of levels) for (const end = now + ms; now < end; now += 50) if (pause.hear(level, now) === "over") return now;
    return null;
  };
  it("comes about a second and a half after the last word, and not between two", () => {
    expect(run([[0.002, 5000]])).toBeNull();
    const ended = run([[0.002, 1000], [0.1, 800], [0.003, 700], [0.08, 600], [0.002, 3000]])!;
    expect(ended).toBeGreaterThanOrEqual(3100 + PAUSE_MS - 100);
    expect(ended).toBeLessThanOrEqual(3100 + PAUSE_MS + 100);
  });
  it("is found in a room with a fan, and a knock is no word", () => {
    expect(run([[0.02, 20_000]])).toBeNull();
    expect(run([[0.002, 1000], [0.5, 50], [0.002, 4000]])).toBeNull();
    expect(run([[0.02, 6000], [0.15, 1000], [0.02, 3000]])).not.toBeNull();
  });
});

/** A chat with stand-ins: what it was asked to do is in `log`, and `say`, `read` and `fail` play the parts. */
function scene({ saying, ...over }: Partial<VoiceChatOptions> & { saying?: () => string } = {}) {
  const log: string[] = [];
  let events: EarEvents = {};
  let turn: { resolve: (text: string) => void; reject: (e: unknown) => void } | null = null;
  let mouth: Omit<MouthOptions, "fetchSound" | "context"> | null = null;
  let taken: (ok: boolean | Refusal) => void = () => {};
  const ear = {
    steady: true,
    open: vi.fn(async () => {}),
    listen: (e: EarEvents): Turn => {
      log.push("listen");
      events = e;
      const text = new Promise<string>((resolve, reject) => (turn = { resolve, reject }));
      return { text, finish: () => (log.push("finish"), e.over?.()), drop: () => void log.push("drop") };
    },
    rest: () => void log.push("rest"),
    close: () => void log.push("close"),
  };
  const chat = createVoiceChat({
    ear,
    mouth: (on) => {
      mouth = on;
      return {
        add: (s) => void log.push(...s.map((x) => `read ${x}`)),
        end: () => void log.push("end of text"),
        stop: () => void log.push("silent"),
        hold: () => void log.push("hold"),
        go: () => void log.push("go on"),
        saying: () => {
          const now = saying?.() ?? "";
          return { now, around: now };
        },
      };
    },
    ready: () => true,
    ask: (question, early) => (log.push(`ask ${question}${early ? " (said before)" : ""}`), new Promise<boolean | Refusal>((resolve) => (taken = resolve))),
    stopAnswer: () => void log.push("stop answer"),
    describe: (e) => (e as Error).message,
    onOver: () => void log.push("over"),
    ...over,
  });
  const answer = (a: Partial<VoiceAnswer>) => chat.answer({ text: "", done: false, failed: false, changes: 0, ...a });
  return {
    chat,
    ear,
    log,
    answer,
    state: () => chat.shown().state,
    events: () => events,
    mouth: () => mouth!,
    taken: (ok: boolean | Refusal) => taken(ok),
    /** They begin to speak, and haven't finished. */
    begins: () => events.speech?.(),
    async say(text: string) {
      events.speech?.();
      events.over?.();
      turn!.resolve(text);
      await settle();
    },
    /** What they had said to its end is understood only now. */
    async understands(text: string) {
      turn!.resolve(text);
      await settle();
    },
    async fail(e: unknown) {
      turn!.reject(e);
      await settle();
    },
    clear: () => void (log.length = 0),
  };
}

/** What the voice says of a change that can be taken back, once it listens again. */
const undo = "Say “undo” to take it back.";
/** What it says of an answer that failed without a word. */
const failed = "That didn't work. The chat says why.";

describe("the voice chat", () => {
  it("listens, sends what was said at the pause, reads the answer as it comes, and listens again", async () => {
    const s = scene();
    expect(s.state()).toBe("starting");
    await s.chat.start();
    expect(s.state()).toBe("listening");
    s.events().heard?.("What is");
    expect(s.chat.shown().heard).toBe("What is");
    await s.say("What is left?");
    expect(s.state()).toBe("thinking");
    expect(s.chat.shown().heard).toBe("What is left?");
    s.answer({});
    s.answer({ text: "Two tasks are left. The first" });
    s.mouth().onStart();
    expect(s.state()).toBe("speaking");
    s.answer({ text: "Two tasks are left. The first is due. The" });
    s.answer({ text: "Two tasks are left. The first is due. The end.", done: true });
    // The same answer drawn once more is not read twice.
    s.answer({ text: "Two tasks are left. The first is due. The end.", done: true });
    s.taken(true);
    await settle();
    expect(s.log).toEqual(["listen", "ask What is left?", "read Two tasks are left.", "read The first is due.", "read The end.", "end of text"]);
    s.mouth().onDone();
    expect(s.state()).toBe("listening");
    expect(s.chat.shown().heard).toBe("");
    s.chat.end();
  });

  it("has one button: it ends the turn, makes the voice silent and listens while the work goes on, and goes on after a pause", async () => {
    const s = scene();
    await s.chat.start();
    s.chat.press();
    expect(s.log).toEqual(["listen", "finish"]);
    await s.say("Hello");
    s.clear();
    // It thinks: listened to at once, and the answer is not stopped.
    s.chat.press();
    expect(s.log).toEqual(["listen"]);
    expect([s.state(), s.chat.shown().since]).toEqual(["listening", expect.any(Number)]);
    // Nobody has said anything: the answer is read, as they haven't heard a word of it.
    s.answer({ text: "It is there. All" });
    expect(s.log).toEqual(["listen"]);
    s.answer({ text: "It is there. All of it.", done: true });
    expect(s.log.slice(1)).toEqual(["drop", "read It is there.", "read All of it.", "end of text"]);
    s.mouth().onDone();

    await s.say("Again");
    s.answer({ text: "All of it. Is here.", done: true });
    s.mouth().onStart();
    s.clear();
    s.chat.press();
    // It was all written: only the voice stops.
    expect([s.log, s.chat.shown().since]).toEqual([["silent", "listen"], null]);
    s.chat.end();
  });

  it("stops only the voice at \"Stop reading\", and listens: an answer still being written is written to its end, and not read any more", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("Tell me all");
    s.answer({ text: "This is long. And it" });
    s.mouth().onStart();
    expect(s.state()).toBe("speaking");
    s.clear();
    s.chat.press();
    expect([s.state(), s.log]).toEqual(["listening", ["silent", "listen"]]);
    s.answer({ text: "This is long. And it goes on. For" });
    s.answer({ text: "This is long. And it goes on. For a while.", done: true });
    // Nothing more to say: whoever is listened to goes on being listened to.
    expect([s.state(), s.log]).toEqual(["listening", ["silent", "listen"]]);

    // The next answer is read again. What it changed is said, though its text isn't heard any more.
    await s.say("And then?");
    s.answer({ text: "More of it. And" });
    s.mouth().onStart();
    s.clear();
    s.chat.press();
    s.answer({ text: "More of it. And it is moved.", done: true, made: ["Done."], undo });
    expect(s.log).toEqual(["silent", "listen", "drop", "read Done.", `read ${undo}`, "end of text"]);
    s.chat.end();
  });

  /** What it says of its own while an answer is worked on. */
  const says = (key: Parameters<typeof tIn>[1], params?: Record<string, string | number>) => `read ${tIn("en", key, params)}`;

  it("lets what is said during the work wait, says so once, and sends it as one question when the answer is there", async () => {
    let free = false;
    const s = scene({ free: () => free });
    await s.chat.start();
    await s.say("Write the plan of the week into my notes");
    s.chat.press();
    s.clear();
    await s.say("Put milk on the shopping list");
    // Taken, and not asked yet: heard at once, and then it listens again.
    expect([s.log, s.chat.shown().waiting]).toEqual([[says("ai.voice.later")], ["Put milk on the shopping list"]]);
    s.mouth().onStart();
    s.mouth().onQuiet!();
    expect(s.state()).toBe("listening");
    s.clear();
    await s.say("And eggs");
    // That it comes later was said.
    expect(s.log).toEqual(["read Okay."]);
    s.mouth().onQuiet!();
    s.clear();
    s.answer({ text: "The plan is in your notes. It has five days.", done: true, made: ["Done.", tIn("en", "ai.voice.there")], undo });
    // In one sentence what came of it: more would only be in the way, and "undo" or "add it anyway" would come too late.
    expect(s.log).toEqual(["drop", "read Done.", "end of text"]);
    s.mouth().onDone();
    // The conversation is still busy with the end of the answer: nothing is lost.
    expect([s.state(), s.log.slice(3)]).toEqual(["thinking", []]);
    free = true;
    await vi.advanceTimersByTimeAsync(300);
    expect([s.log.slice(3), s.chat.shown()]).toEqual([["ask Put milk on the shopping list\nAnd eggs (said before)"], expect.objectContaining({ waiting: [], state: "thinking" })]);
    // The next answer is read as any other.
    s.clear();
    s.answer({ text: "Milk and eggs are on the list.", done: true });
    expect(s.log).toEqual(["read Milk and eggs are on the list.", "end of text"]);
    s.chat.end();
  });

  it("tells the result once the person has finished speaking, and cuts nobody off", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("Which tasks are left?");
    s.chat.press();
    s.clear();
    s.begins();
    s.answer({ text: "Two are left. Paint and call.", done: true });
    expect([s.state(), s.log, s.chat.shown().since]).toEqual(["listening", [], null]);
    // An answer to a question: its first sentence, and the rest can be read.
    await s.say("Remind me of the second one tomorrow");
    expect(s.log).toEqual(["read Two are left.", "end of text"]);
    s.mouth().onDone();
    expect(s.log.slice(2)).toEqual(["ask Remind me of the second one tomorrow (said before)"]);
    // Only a noise: all of the answer is read.
    s.chat.press();
    s.clear();
    s.begins();
    s.answer({ text: "Tomorrow at nine. I'll remind you.", done: true });
    await s.say("");
    expect(s.log).toEqual(["read Tomorrow at nine.", "read I'll remind you.", "end of text"]);
    s.chat.end();
  });

  it("ends the work only at \"Cancel\", pressed or said as the whole message, and says what stays", async () => {
    const s = scene();
    await s.chat.start();
    const works = async () => {
      await s.say("Write the plan of the week into my notes");
      s.chat.press();
      s.clear();
    };
    await works();
    await s.say("Cancel the dentist on Monday");
    expect(s.log).toEqual([says("ai.voice.later")]);
    s.chat.forget();
    s.mouth().onQuiet!();
    s.clear();
    await s.say("Okay, cancel that, please.");
    expect([s.log, s.chat.shown().since]).toEqual([["stop answer", says("ai.voice.cancelled")], null]);
    s.mouth().onQuiet!();
    expect(s.state()).toBe("listening");
    // Pressed as well: it is being stopped.
    s.chat.cancel();
    s.answer({ text: "The plan is in", written: true, made: ["Done."], undo });
    s.clear();
    // What it had changed by then stays, and nobody is to believe that it was undone.
    s.answer({ text: "The plan is in", made: ["Done."], undo, done: true });
    expect(s.log).toEqual(["drop", says("ai.voice.stays"), "end of text"]);
    s.mouth().onDone();

    // What waits is still done after it: "no, on Friday", and then "cancel".
    await works();
    await s.say("No, for next week");
    s.mouth().onQuiet!();
    await s.say("Stop");
    expect(s.log.filter((l) => l === "stop answer")).toHaveLength(1);
    s.mouth().onQuiet!();
    s.clear();
    s.answer({ done: true });
    s.mouth().onDone();
    expect(s.log.at(-1)).toBe("ask No, for next week (said before)");
    s.answer({ text: "Done.", done: true });
    s.mouth().onDone();

    // "Stop" to a voice that reads aloud is about the reading. The work goes on.
    await s.say("Tell me about the plan and write it down");
    s.answer({ text: "It has five days. The first" });
    s.mouth().onStart();
    s.chat.press();
    s.clear();
    await s.say("Stop!");
    expect([s.log, s.state(), s.chat.shown().since]).toEqual([["listen"], "listening", expect.any(Number)]);
    s.answer({ text: "It has five days. The first is Monday.", done: true });
    // The same once all of it was there: no question to the assistant.
    await s.say("Tell me more");
    s.answer({ text: "There is a lot. More.", done: true });
    s.mouth().onStart();
    s.chat.press();
    s.clear();
    await s.say("stop");
    expect(s.log).toEqual(["listen"]);
    await s.say("stop");
    expect(s.log.slice(1)).toEqual(["ask stop"]);
    s.chat.end();
  });

  it("takes no yes that was said during the work for one to the question it ends with, and asks that aloud", async () => {
    const question = "read Shall I search the web for «pool»? Say yes or no. Yes counts for this conversation.";
    const s = scene();
    await s.chat.start();
    await s.say("When does the pool open?");
    s.chat.press();
    await vi.advanceTimersByTimeAsync(30_000);
    s.clear();
    // Before anything was asked: a yes to nothing.
    await s.say("Yes");
    expect([s.log, s.chat.shown().waiting]).toEqual([["listen"], []]);
    // Begun before the question came, and understood after it.
    s.begins();
    s.answer({ done: true, consent: { words: "pool" } });
    await s.say("Okay, do it");
    expect(s.log.slice(1)).toEqual([question, "end of text"]);
    s.mouth().onDone();
    expect(s.state()).toBe("listening");
    // The browser says only a moment later that somebody speaks.
    s.clear();
    await s.say("No");
    expect(s.log).toEqual(["ask No"]);
    s.chat.resumed(true);
    s.answer({ text: "Then I don't know.", done: true });
    s.mouth().onDone();

    // A question said meanwhile waits behind the yes or the no.
    await s.say("And tomorrow?");
    s.chat.press();
    await s.say("Put milk on the list");
    s.mouth().onQuiet!();
    s.clear();
    s.answer({ done: true, consent: { words: "pool" } });
    expect(s.log).toEqual(["drop", question, "end of text"]);
    s.mouth().onDone();
    expect([s.state(), s.chat.shown().waiting]).toEqual(["listening", ["Put milk on the list"]]);
    s.clear();
    await s.say("Yes");
    expect(s.log).toEqual(["ask Yes"]);
    s.chat.resumed();
    s.answer({ text: "At nine.", done: true });
    s.mouth().onDone();
    expect(s.log.slice(1)).toEqual(["read At nine.", "end of text", "ask Put milk on the list (said before)"]);
    s.chat.end();
  });

  it("asks again when the conversation was busy, also where something was said meanwhile", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("Write the plan of the week into my notes");
    s.chat.press();
    await s.say("Put milk on the list");
    s.answer({ text: "It is there.", done: true });
    s.mouth().onDone();
    expect(s.log.at(-1)).toBe("ask Put milk on the list (said before)");
    s.chat.press();
    await s.say("And eggs");
    s.clear();
    s.taken({ busy: true });
    await settle();
    expect([s.log, s.chat.shown().waiting]).toEqual([["end of text"], ["Put milk on the list", "And eggs"]]);
    s.mouth().onDone();
    expect(s.log.slice(1)).toEqual(["ask Put milk on the list\nAnd eggs (said before)"]);
    s.chat.end();
  });

  it("does nothing at an \"undo\" or an \"apply it\" said before the answer was there, and says so", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("Move the dentist to Friday");
    s.chat.press();
    for (const words of ["Undo that", "Add it anyway", "Apply it", "No"]) {
      s.clear();
      await s.say(words);
      expect([words, s.log, s.chat.shown().waiting]).toEqual([words, [says("ai.voice.stillAtIt")], []]);
      s.mouth().onQuiet!();
    }
    s.clear();
    s.begins();
    s.answer({ text: "The dentist is on Friday.", done: true, made: ["Done."], undo });
    await s.say("Undo that");
    s.mouth().onDone();
    expect(s.log).toEqual(["read The dentist is on Friday.", "read Done.", `read ${undo}`, "end of text", says("ai.voice.sayAgain", { words: "Undo that" }), "end of text"]);
    s.mouth().onDone();
    // Now they know what it is about.
    s.clear();
    await s.say("Undo that");
    expect(s.log).toEqual(["ask Undo that"]);
    s.chat.end();
  });

  it("keeps words that the conversation is too busy for, and puts those it refuses in the text field", async () => {
    let free = true;
    const left: string[] = [];
    const s = scene({ free: () => free, onLeft: (words) => void left.push(words) });
    await s.chat.start();
    await s.say("Add milk");
    free = false;
    s.clear();
    // Another window writes in it.
    s.taken({ busy: true });
    await settle();
    expect([s.log, s.chat.shown().waiting]).toEqual([[says("ai.voice.later"), "end of text"], ["Add milk"]]);
    s.mouth().onDone();
    s.clear();
    expect(s.state()).toBe("thinking");
    // It takes a while: they are listened to meanwhile, and nothing they said is lost.
    await vi.advanceTimersByTimeAsync(2500);
    expect([s.state(), s.log]).toEqual(["listening", ["listen"]]);
    s.begins();
    free = true;
    await vi.advanceTimersByTimeAsync(1000);
    expect(s.log).toEqual(["listen"]);
    await s.say("And eggs");
    expect([s.log.slice(1), s.chat.shown().waiting]).toEqual([["ask Add milk\nAnd eggs (said before)"], []]);
    s.taken({ why: "This conversation is full." });
    await settle();
    expect([s.log.slice(2), s.chat.shown().waiting]).toEqual([["read This conversation is full.", "end of text"], []]);
    s.mouth().onDone();
    expect(s.state()).toBe("paused");
    s.chat.press();
    await settle();
    // Ended while something waits: it goes to the text field, too.
    await s.say("Add bread");
    s.chat.press();
    await s.say("And jam");
    s.chat.end();
    expect(left).toEqual(["And jam"]);
  });

  it("sends what waits at a press while the result is told, and listens meanwhile", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("Write the plan of the week into my notes");
    s.chat.press();
    await s.say("Put milk on the list");
    s.mouth().onQuiet!();
    s.answer({ text: "It is there.", done: true });
    s.mouth().onStart();
    s.clear();
    s.chat.press();
    expect([s.log, s.state(), s.chat.shown().since]).toEqual([["silent", "ask Put milk on the list (said before)", "listen"], "listening", expect.any(Number)]);
    s.chat.end();
  });

  it("listens for one session at a time during the work where a phone hears in sessions, and then waits for a tap", async () => {
    const how: unknown[] = [];
    const s = scene();
    Object.assign(s.ear, { steady: false });
    const { listen } = s.ear;
    s.ear.listen = (e: EarEvents, one?: unknown) => (how.push(one), listen(e));
    await s.chat.start();
    await s.say("Write the plan of the week into my notes");
    s.chat.press();
    s.clear();
    await s.say("");
    expect([s.state(), s.log, how]).toEqual(["thinking", [], [{ once: false }, { once: true }]]);
    await vi.advanceTimersByTimeAsync(LONG_MS);
    expect(s.log).toEqual([says("ai.voice.stillThinking")]);
    s.mouth().onQuiet!();
    await vi.advanceTimersByTimeAsync(LONG_MS);
    expect(s.log.slice(1)).toEqual([says("ai.voice.longerTalk")]);
    s.mouth().onQuiet!();
    await s.say("");
    s.clear();
    await vi.advanceTimersByTimeAsync(10 * LONG_MS);
    expect([s.state(), s.log]).toEqual(["thinking", []]);
    // The answer is told all the same, and a tap listens before it.
    s.chat.tap();
    expect(s.log).toEqual(["listen"]);
    await s.say("");
    s.answer({ text: "It is there.", done: true });
    expect(s.log.slice(1)).toEqual(["read It is there.", "end of text"]);
    s.chat.end();
  });

  it("takes a tap beside the buttons only for silence, never for sending or dropping what is said", async () => {
    const s = scene();
    await s.chat.start();
    s.begins();
    s.chat.tap();
    expect(s.log).toEqual(["listen"]);
    s.events().over!();
    // What they said is being understood.
    expect(s.state()).toBe("thinking");
    s.chat.tap();
    expect(s.log).toEqual(["listen"]);
    await s.say("Hello");
    s.answer({ text: "Hello. How" });
    s.mouth().onStart();
    s.clear();
    s.chat.tap();
    expect([s.state(), s.log]).toEqual(["listening", ["silent", "listen"]]);
    s.chat.end();
  });

  it("goes on with the work when the microphone fails, tells the answer, and doesn't ask for it again by itself", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("Write the plan of the week into my notes");
    s.chat.press();
    s.clear();
    await s.fail(new EarError("none"));
    expect(s.chat.shown()).toMatchObject({ state: "thinking", problem: expect.stringContaining("No microphone"), since: expect.any(Number) });
    s.answer({ text: "It is there.", done: true });
    expect(s.log).toEqual(["drop", "rest", "read It is there.", "end of text"]);
    s.mouth().onDone();
    expect(s.chat.shown()).toMatchObject({ state: "paused", problem: expect.stringContaining("No microphone") });
    expect(s.ear.open).toHaveBeenCalledTimes(1);
    s.chat.press();
    await settle();
    expect([s.state(), s.ear.open.mock.calls.length]).toEqual(["listening", 2]);
    s.chat.end();
  });

  it("names the changes that wait where the answer has no words, and says only once why they wait", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("Tidy up my notes");
    s.clear();
    const waits = ["Add to Shopping: Milk.", "Add to Shopping: Eggs.", "Add to Shopping: Bread."];
    s.answer({ done: true, changes: 5, waits });
    expect(s.log).toEqual([...waits.map((w) => `read ${w}`), "read And 2 more.", "read There are 5 suggested changes. Each is only made when you press the button.", "end of text"]);
    s.mouth().onDone();
    await s.say("And the tasks");
    s.clear();
    s.answer({ text: "The tasks can be tidied up.", done: true, changes: 1 });
    expect(s.log).toEqual(["read The tasks can be tidied up.", "read One change is waiting for your press.", "end of text"]);
    s.chat.end();
  });

  describe("with the microphone turned off", () => {
    it("lets go of it at once and opens it for nothing: not at the end of an answer, at a tap or a press, nor after two minutes", async () => {
      const s = scene();
      await s.chat.start();
      await s.say("What is left?");
      s.answer({ text: "Two tasks are left. The first" });
      s.mouth().onStart();
      s.clear();
      s.chat.mute();
      // It reads on.
      expect([s.log, s.chat.shown()]).toEqual([["rest"], expect.objectContaining({ state: "speaking", muted: true })]);
      s.answer({ text: "Two tasks are left. The first is due.", done: true });
      s.mouth().onDone();
      expect([s.log, s.state()]).toEqual([["rest", "read The first is due.", "end of text"], "muted"]);
      s.clear();
      s.chat.press();
      s.chat.tap();
      await vi.advanceTimersByTimeAsync(3 * IDLE_MS);
      expect([s.log, s.state(), s.ear.open.mock.calls.length]).toEqual([[], "muted", 1]);
      // An answer goes on after a press on its card: it is read, and nobody is listened to.
      s.chat.resumed();
      s.answer({ text: "At nine.", done: true });
      s.mouth().onDone();
      expect([s.log, s.state()]).toEqual([["read Okay.", "read At nine.", "end of text"], "muted"]);
      // On again: it is asked for anew.
      s.clear();
      s.chat.mute();
      await settle();
      expect([s.log, s.chat.shown(), s.ear.open.mock.calls.length]).toEqual([["listen"], expect.objectContaining({ state: "listening", muted: false }), 2]);
      s.chat.end();
    });

    it("takes what is just being said for said: it is understood and answered as after a pause, and nobody is listened to after that", async () => {
      const s = scene();
      await s.chat.start();
      s.begins();
      s.events().heard!("Put milk on");
      s.clear();
      s.chat.mute();
      expect([s.log, s.chat.shown()]).toEqual([["finish", "rest"], expect.objectContaining({ state: "thinking", muted: true, heard: "Put milk on", note: null, waiting: [] })]);
      await s.understands("Put milk on the list");
      expect(s.log.slice(2)).toEqual(["ask Put milk on the list"]);
      s.answer({ text: "Milk is on the list.", done: true });
      s.mouth().onDone();
      await vi.advanceTimersByTimeAsync(IDLE_MS);
      expect([s.log.slice(3), s.state(), s.ear.open.mock.calls.length]).toEqual([["read Milk is on the list.", "end of text"], "muted", 1]);
      s.chat.end();
    });

    it("sends nothing where nobody spoke, and waits for the words of a recognition, which tells of them later", async () => {
      const s = scene();
      await s.chat.start();
      s.clear();
      s.chat.mute();
      expect([s.log, s.chat.shown()]).toEqual([["drop", "rest"], expect.objectContaining({ state: "muted", note: null })]);
      for (const text of ["Yes, please", ""]) {
        s.ear.steady = false;
        s.chat.mute();
        await settle();
        s.clear();
        s.chat.mute();
        expect([s.log, s.state()]).toEqual([["finish", "rest"], "thinking"]);
        await s.understands(text);
        expect([s.log.slice(2), s.state()]).toEqual(text ? [["ask Yes, please"], "thinking"] : [[], "muted"]);
        s.answer({ text: "All right.", done: true });
        s.mouth()?.onDone();
        expect(s.state()).toBe("muted");
      }
      s.chat.end();
    });

    it("says so when nothing of what was said was understood, as nobody is listened to again by itself", async () => {
      const s = scene();
      await s.chat.start();
      s.begins();
      s.chat.mute();
      await s.understands("");
      expect(s.chat.shown()).toMatchObject({ state: "muted", note: tIn("en", "ai.voice.nothing") });
      s.chat.mute();
      await settle();
      expect(s.chat.shown()).toMatchObject({ state: "listening", note: null });
      // After a pause it listens, and there is nothing to say.
      await s.say("");
      expect(s.chat.shown()).toMatchObject({ state: "listening", note: null });
      s.chat.end();
    });

    it("listens during the work when it is turned off and on again at once, also where a recognition had heard nobody", async () => {
      for (const steady of [true, false]) {
        const s = scene();
        s.ear.steady = steady;
        await s.chat.start();
        await s.say("Write the plan of the week into my notes");
        s.chat.press();
        if (steady) s.begins();
        s.chat.mute();
        s.chat.mute();
        expect([steady, s.state()]).toEqual([steady, "thinking"]);
        s.clear();
        await s.understands("");
        expect([steady, s.log, s.state()]).toEqual([steady, ["listen"], "listening"]);
        s.chat.end();
      }
    });

    it("says that it is off when the answer was over while the microphone was asked for, and doesn't go on thinking", async () => {
      const s = scene();
      await s.chat.start();
      await s.say("What is left?");
      s.answer({ text: "Two tasks are left. The" });
      s.mouth().onStart();
      s.chat.press();
      s.chat.mute();
      let given = () => {};
      s.ear.open.mockImplementationOnce(() => new Promise<void>((resolve) => (given = resolve)));
      s.chat.mute();
      s.answer({ text: "Two tasks are left. The first is due.", done: true });
      expect([s.state(), s.chat.shown().since]).toEqual(["thinking", null]);
      s.chat.mute();
      expect([s.state(), s.chat.shown().muted]).toEqual(["muted", true]);
      s.clear();
      given();
      await settle();
      expect([s.log, s.state()]).toEqual([["rest"], "muted"]);
      s.chat.end();
    });

    it("deals with what was said during the work once that is over, like with anything said then, and keeps nothing back", async () => {
      const left: string[] = [];
      const s = scene({ onLeft: (words) => left.push(words) });
      await s.chat.start();
      await s.say("Write the plan of the week into my notes");
      s.chat.press();
      await s.say("Put milk on the list");
      s.mouth().onQuiet!();
      s.begins();
      s.clear();
      s.chat.mute();
      // The answer is there before that is understood: it is told after it.
      s.answer({ text: "It is there.", done: true });
      await s.understands("And eggs");
      expect([s.log, s.chat.shown().waiting]).toEqual([["finish", "rest", "read It is there.", "end of text"], ["Put milk on the list", "And eggs"]]);
      s.mouth().onDone();
      expect([s.log.at(-1), s.chat.shown().waiting]).toEqual(["ask Put milk on the list\nAnd eggs (said before)", []]);
      // "Cancel" ends the work with the microphone off as well.
      s.chat.mute();
      await settle();
      s.begins();
      s.chat.mute();
      s.clear();
      await s.understands("Cancel");
      expect(s.log).toEqual(["stop answer", says("ai.voice.cancelled")]);
      s.chat.end();
      expect(left).toEqual([]);
    });

    it("sends what was said once when it is turned off and on again at once, and then listens anew", async () => {
      const s = scene();
      await s.chat.start();
      s.begins();
      s.clear();
      s.chat.mute();
      s.chat.mute();
      await settle();
      // It isn't forgotten for it, nor is anybody listened to before it is understood.
      expect([s.log, s.chat.shown()]).toEqual([["finish", "rest"], expect.objectContaining({ state: "thinking", muted: false })]);
      await s.understands("Put milk on the list");
      expect([s.log.slice(2), s.state(), s.ear.open.mock.calls.length]).toEqual([["ask Put milk on the list", "listen"], "listening", 2]);
      // What they go on to say comes after it.
      await s.say("And eggs");
      expect([s.log.slice(4), s.chat.shown().waiting]).toEqual([[says("ai.voice.later")], ["And eggs"]]);
      s.chat.end();
    });

    it("loses nothing of what is being understood when something else still waits as it is turned on again", async () => {
      let free = false;
      const s = scene({ free: () => free });
      await s.chat.start();
      await s.say("Put milk on the list");
      s.taken({ busy: true });
      await settle();
      s.mouth().onDone();
      await vi.advanceTimersByTimeAsync(5000);
      expect([s.state(), s.chat.shown().waiting]).toEqual(["listening", ["Put milk on the list"]]);
      s.begins();
      s.chat.mute();
      free = true;
      s.clear();
      s.chat.mute();
      await settle();
      expect(s.log).toEqual([]);
      await s.understands("And eggs");
      expect(s.log).toEqual(["ask Put milk on the list\nAnd eggs (said before)", "listen"]);
      // Busy again: they are still listened to, and the window says so.
      free = false;
      s.taken({ busy: true });
      await settle();
      expect([s.log.length, s.state(), s.chat.shown().waiting]).toEqual([2, "listening", ["Put milk on the list\nAnd eggs"]]);
      s.chat.end();
    });

    it("still tells the answer when it is turned on again and can't be had", async () => {
      const s = scene();
      await s.chat.start();
      await s.say("Write the plan of the week into my notes");
      s.chat.press();
      s.begins();
      s.chat.mute();
      s.ear.open.mockRejectedValueOnce(new EarError("busy"));
      s.chat.mute();
      s.clear();
      await s.understands("Put milk on the list");
      s.mouth().onStart();
      s.mouth().onQuiet!();
      await settle();
      expect([s.log, s.state(), s.chat.shown().problem, s.chat.shown().since]).toEqual([[says("ai.voice.later"), "silent", "rest"], "thinking", expect.stringContaining("can't be used"), expect.any(Number)]);
      s.answer({ text: "It is there.", done: true });
      expect(s.log.slice(-2)).toEqual(["read It is there.", "end of text"]);
      s.mouth().onDone();
      expect(s.log.at(-1)).toBe("ask Put milk on the list (said before)");
      s.chat.end();
    });

    it("takes a yes and a no as after a pause, and keeps a recording that the service doesn't take", async () => {
      const apply = vi.fn(async (_agreed: boolean) => ["Done."]);
      const s = scene({ apply });
      await s.chat.start();
      await s.say("Put milk on the list");
      s.answer({ text: "I can add milk.", done: true, changes: 1, byWord: true });
      s.mouth().onDone();
      await vi.advanceTimersByTimeAsync(3000);
      s.begins();
      s.chat.mute();
      await s.understands("Yes");
      expect([apply.mock.calls, s.log.at(-2)]).toEqual([[[true]], "read Done."]);
      s.mouth().onDone();
      expect(s.state()).toBe("muted");

      s.chat.mute();
      await settle();
      s.begins();
      s.chat.mute();
      // The service names a time: that stays in sight, whatever is pressed.
      s.chat.waitsFor(20);
      const { note } = s.chat.shown();
      s.chat.mute();
      s.chat.mute();
      expect([note, s.chat.shown().note]).toEqual([expect.stringContaining("20 s"), note]);
      s.chat.waitsFor(null);
      await s.fail(new Error("No answer."));
      expect(s.chat.shown()).toMatchObject({ state: "muted", problem: "No answer." });
      s.chat.end();
    });

    it("still understands and sends what was said to its end before", async () => {
      const s = scene();
      await s.chat.start();
      s.begins();
      s.events().over!();
      s.clear();
      s.chat.mute();
      expect([s.log, s.state()]).toEqual([["rest"], "thinking"]);
      await s.say("What is left?");
      expect(s.log).toEqual(["rest", "ask What is left?"]);
      s.chat.end();
    });

    it("goes on with the work, says without an invitation that it takes longer, and deals with what was said before", async () => {
      const s = scene();
      await s.chat.start();
      await s.say("Write the plan of the week into my notes");
      s.chat.press();
      await s.say("Put milk on the list");
      s.mouth().onQuiet!();
      s.clear();
      s.chat.mute();
      expect([s.log, s.state()]).toEqual([["drop", "rest"], "thinking"]);
      await vi.advanceTimersByTimeAsync(LONG_MS);
      expect(s.log.slice(2)).toEqual([says("ai.voice.longer")]);
      s.mouth().onQuiet!();
      expect(s.state()).toBe("thinking");
      s.answer({ text: "It is there.", done: true });
      s.mouth().onDone();
      expect(s.log.slice(3)).toEqual(["silent", "read It is there.", "end of text", "ask Put milk on the list (said before)"]);
      // On again while it works: listened to at once.
      s.clear();
      s.chat.mute();
      await settle();
      expect([s.log, s.state(), s.chat.shown().since]).toEqual([["listen"], "listening", expect.any(Number)]);
      s.chat.end();
    });

    it("is silent at a press while it reads, and listens only once it has read when it is turned on meanwhile", async () => {
      const s = scene();
      await s.chat.start();
      await s.say("What is left?");
      s.chat.mute();
      s.answer({ text: "Two tasks are left. The first is due.", done: true });
      s.mouth().onStart();
      s.clear();
      s.chat.press();
      expect([s.log, s.state()]).toEqual([["silent"], "muted"]);
      s.chat.mute();
      await settle();
      await s.say("And what else?");
      s.chat.mute();
      s.answer({ text: "Nothing else.", done: true });
      s.mouth().onStart();
      s.clear();
      s.chat.mute();
      await settle();
      expect([s.log, s.state()]).toEqual([[], "speaking"]);
      s.mouth().onDone();
      await settle();
      expect([s.log, s.state()]).toEqual([["listen"], "listening"]);
      s.chat.end();
    });

    it("comes to rest when it is turned off just as it was asked for during the work, and nothing is left to say", async () => {
      const s = scene();
      await s.chat.start();
      await s.say("Tell me all");
      s.answer({ text: "This is long. And it" });
      s.mouth().onStart();
      // Off and on again while it reads: the next to listen has to ask for it anew.
      s.chat.mute();
      s.chat.mute();
      s.ear.open.mockImplementationOnce(() => new Promise<undefined>(() => {}));
      s.chat.press();
      s.chat.mute();
      s.answer({ text: "This is long. And it goes on.", done: true });
      s.mouth().onDone();
      expect(s.state()).toBe("muted");
      s.chat.end();
    });

    it("lets go of a microphone that is given only once it has come to rest", async () => {
      const s = scene();
      await s.chat.start();
      await s.say("Tell me all");
      s.answer({});
      s.chat.mute();
      let allow = () => {};
      s.ear.open.mockImplementationOnce(() => new Promise<undefined>((resolve) => (allow = () => resolve(undefined))));
      s.chat.mute();
      // The conversation is emptied while the browser still asks for it.
      s.chat.gone();
      expect(s.state()).toBe("paused");
      s.clear();
      allow();
      await settle();
      expect([s.log, s.state()]).toEqual([["rest"], "paused"]);
      // At a press it is asked for anew.
      s.ear.open.mockClear();
      s.chat.press();
      await settle();
      expect([s.ear.open.mock.calls.length, s.state()]).toEqual([1, "listening"]);
      s.chat.end();
    });

    it("listens after \"Cancel\" was pressed just as it was turned on again, though the answer is over before that is said", async () => {
      const s = scene();
      await s.chat.start();
      await s.say("Tell me all");
      s.chat.mute();
      let allow = () => {};
      s.ear.open.mockImplementationOnce(() => new Promise<undefined>((resolve) => (allow = () => resolve(undefined))));
      s.chat.mute();
      s.chat.cancel();
      s.mouth().onStart();
      s.answer({ done: true });
      allow();
      await settle();
      expect(s.state()).toBe("speaking");
      s.mouth().onDone();
      expect(s.state()).toBe("listening");
      s.chat.end();
    });

    it("doesn't listen when it was turned off while the browser still asked for it", async () => {
      const s = scene();
      let allow = () => {};
      s.ear.open.mockImplementationOnce(() => new Promise<undefined>((resolve) => (allow = () => resolve(undefined))));
      const started = s.chat.start();
      await settle();
      expect(s.state()).toBe("starting");
      s.chat.mute();
      s.clear();
      allow();
      await started;
      await settle();
      // What was given is given back.
      expect([s.log, s.state()]).toEqual([["rest"], "muted"]);
      s.chat.end();
    });
  });

  it("listens again after each word of its own that was said over an answer whose text is still being written", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("Tell me all");
    s.answer({ text: "This is long. And it" });
    s.mouth().onStart();
    s.chat.press();
    await s.say("Put milk on the list");
    s.mouth().onStart();
    s.clear();
    s.mouth().onQuiet!();
    expect([s.state(), s.log.filter((what) => what === "listen")]).toEqual(["listening", ["listen"]]);
    s.chat.end();

    // The model stops for long in the middle of a sentence: "you can go on talking" is true then.
    const t = scene();
    await t.chat.start();
    await t.say("Tell me all");
    t.answer({ text: "This is long. And it" });
    t.mouth().onStart();
    t.mouth().onQuiet!();
    t.clear();
    await vi.advanceTimersByTimeAsync(LONG_MS);
    expect(t.log).toEqual([says("ai.voice.longerTalk")]);
    t.mouth().onStart();
    t.mouth().onQuiet!();
    expect(t.state()).toBe("listening");
    // Nobody spoke: what is left of the answer is read.
    t.clear();
    t.answer({ text: "This is long. And it goes on.", done: true });
    expect(t.log.slice(-2)).toEqual(["read And it goes on.", "end of text"]);
    t.chat.end();
  });

  it("reads the rest of an answer after a press that only cut off a sentence of its own, also when some of it was read before", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("When does the pool open?");
    s.answer({ text: "I will look.", looking: true });
    s.mouth().onStart();
    s.mouth().onQuiet!();
    await vi.advanceTimersByTimeAsync(LONG_MS);
    expect(s.log.at(-1)).toBe(says("ai.voice.longerTalk"));
    s.mouth().onStart();
    expect(s.chat.shown().aside).toBe(true);
    s.clear();
    s.chat.press();
    expect([s.state(), s.log]).toEqual(["listening", ["silent", "listen"]]);
    s.answer({ text: "I will look. It opens at nine.", done: true });
    expect(s.log.slice(2)).toEqual(["drop", "read It opens at nine.", "end of text"]);
    s.chat.end();
  });

  it("says that what was said waits when the conversation is busy after all, and hands it on when it is ended before that is known", async () => {
    const left: string[] = [];
    const s = scene({ onLeft: (words) => left.push(words) });
    await s.chat.start();
    await s.say("What is left?");
    s.clear();
    s.taken({ busy: true });
    await settle();
    expect([s.log, s.chat.shown().waiting]).toEqual([[says("ai.voice.later"), "end of text"], ["What is left?"]]);
    s.mouth().onDone();
    // Asked again, and again too early: that was said.
    expect(s.log.slice(2)).toEqual(["ask What is left? (said before)"]);
    s.taken({ busy: true });
    await settle();
    expect([s.log.length, s.chat.shown().waiting]).toEqual([3, ["What is left?"]]);
    await vi.advanceTimersByTimeAsync(NOTHING_MS);
    expect(s.log.slice(3)).toEqual(["ask What is left? (said before)"]);
    s.chat.end();
    s.taken({ busy: true });
    await settle();
    expect(left).toEqual(["What is left?"]);
  });

  it("lets who speaks finish before it says why the conversation took no question", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("Write the plan of the week into my notes");
    s.chat.press();
    await s.say("Put milk on the list");
    s.answer({ text: "It is there.", done: true });
    s.chat.press();
    s.clear();
    expect(s.state()).toBe("listening");
    s.begins();
    s.taken({ why: "This conversation is full." });
    await settle();
    expect([s.log, s.state()]).toEqual([[], "listening"]);
    await s.say("And eggs");
    expect(s.log).toEqual(["ask And eggs (said before)"]);
    s.taken({ why: "This conversation is full." });
    await settle();
    expect(s.log.slice(1)).toEqual(["read This conversation is full.", "end of text"]);
    s.mouth().onDone();
    // Neither when it has to wait: that is seen in the window.
    s.chat.press();
    await settle();
    await s.say("And bread");
    s.chat.press();
    s.begins();
    s.clear();
    s.taken({ busy: true });
    await settle();
    expect([s.log, s.state(), s.chat.shown().waiting]).toEqual([[], "listening", ["And bread"]]);
    s.chat.end();
  });

  it("cuts nobody off when \"Cancel\" is pressed while they speak, and goes on listening when they say more until it has stopped", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("Write the plan of the week into my notes");
    s.chat.press();
    s.begins();
    s.clear();
    s.chat.cancel();
    expect([s.log, s.state(), s.chat.shown().since]).toEqual([["stop answer"], "listening", null]);
    await s.say("Put milk on the list");
    expect([s.log.slice(1), s.chat.shown().waiting]).toEqual([[says("ai.voice.later")], ["Put milk on the list"]]);
    s.mouth().onQuiet!();
    s.clear();
    // Said once more while it stops: nothing to add, and nobody is left unheard.
    await s.say("Cancel");
    expect([s.log, s.state()]).toEqual([["listen"], "listening"]);
    // It is not "still at it": the "undo" is asked for again once it has stopped.
    s.clear();
    await s.say("Undo");
    expect([s.log, s.state()]).toEqual([["listen"], "listening"]);
    s.answer({ text: "Mon", done: true });
    s.mouth().onDone();
    expect(s.log.at(-2)).toBe(says("ai.voice.sayAgain", { words: "Undo" }));
    s.mouth().onDone();
    expect(s.log.at(-1)).toBe("ask Put milk on the list (said before)");
    s.chat.end();
  });

  it("doesn't listen over its own voice, nor once it is turned off, when the page was covered while the microphone was asked for", async () => {
    for (const how of ["reads", "off"] as const) {
      let shown = (_: boolean) => {};
      const s = scene({ onScreen: () => new Promise((resolve) => (shown = resolve)) });
      const started = s.chat.start();
      await settle();
      shown(true);
      await started;
      await s.say("Tell me all");
      // Off and on again: it is asked for anew, and the page is covered by that.
      s.chat.mute();
      s.chat.mute();
      await settle();
      s.clear();
      if (how === "off") s.chat.mute();
      else s.answer({ text: "At nine.", done: true });
      shown(true);
      await settle();
      expect([how, s.log.includes("listen")]).toEqual([how, false]);
      s.mouth()?.onDone();
      if (how === "off") expect([s.state(), s.log.includes("listen")]).toEqual(["thinking", false]);
      s.chat.end();
    }
  });

  it("tells nothing of a conversation that is gone while somebody speaks, and keeps what they say", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("What is left?");
    s.chat.press();
    s.begins();
    s.answer({ text: "Two are left.", done: true });
    s.clear();
    s.chat.gone();
    await s.say("And tomorrow?");
    expect(s.log).toEqual(["ask And tomorrow? (said before)"]);
    s.chat.end();
  });

  it("leaves the question about the web open for the chat in another language, before what waits", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("When does the pool open?");
    s.chat.press();
    await s.say("And put milk on the list");
    s.answer({ consent: { words: "pool" } });
    s.mouth().onDone();
    expect(s.state()).toBe("listening");
    const next = scene({ kept: s.chat.kept() });
    s.chat.end();
    await next.chat.start();
    expect([next.state(), next.log, next.chat.shown().waiting]).toEqual(["listening", ["listen"], ["And put milk on the list"]]);
    await next.say("Yes");
    expect(next.log.slice(1)).toEqual(["ask Yes"]);
    next.chat.end();
  });

  it("asks nobody to speak while the conversation takes no question", async () => {
    let ready = false;
    const s = scene({ ready: () => ready });
    await s.chat.start();
    expect(s.state()).toBe("paused");
    expect(s.ear.open).not.toHaveBeenCalled();
    s.chat.press();
    await settle();
    expect(s.log).toEqual(["rest", "rest"]);
    ready = true;
    s.chat.press();
    await settle();
    expect(s.state()).toBe("listening");
    s.chat.end();
  });

  describe("when a suggested change waits", () => {
    /** What was made of an "apply it", when the test says so. */
    let made: (said: string[]) => void = () => {};
    const waiting = (over: Partial<VoiceChatOptions> = {}): ReturnType<typeof scene> => {
      const s: ReturnType<typeof scene> = scene({ apply: () => (s.log.push("apply"), new Promise((resolve) => (made = resolve))), ...over });
      return s;
    };
    const asks = says("ai.voice.shallI");
    const suggested = async (s: ReturnType<typeof scene>, more: Partial<VoiceAnswer> = {}) => {
      await s.chat.start();
      await s.say("Note that the salt is low");
      s.clear();
      s.answer({ text: "I'll add the salt.", done: true, changes: 1, byWord: true, ...more });
    };

    it("asks whether to go ahead, applies it at a yes or an \"apply it\", and sends no question", async () => {
      for (const words of ["Yes", "Ja, bitte", "Apply it", "Übernehmen"]) {
        const s = waiting();
        await suggested(s);
        expect(s.log).toEqual(["read I'll add the salt.", "read There is a suggested change.", asks, "end of text"]);
        s.mouth().onDone();
        s.clear();
        await s.say(words);
        expect([words, s.log, s.state(), s.chat.shown().heard]).toEqual([words, ["apply"], "thinking", words]);
        made(["Done.", undo]);
        await settle();
        expect(s.log.slice(1)).toEqual(["read Done.", `read ${undo}`, "end of text"]);
        s.mouth().onDone();
        expect(s.state()).toBe("listening");
        s.clear();
        // The question is answered: another yes is no answer to it.
        await s.say("Yes");
        expect(s.log).toEqual(["ask Yes"]);
        // The next time only the question.
        s.answer({ text: "I'll add the oil.", done: true, changes: 1, byWord: true });
        expect(s.log.slice(1)).toEqual(["read I'll add the oil.", asks, "end of text"]);
        s.chat.end();
      }
    });

    it("says how many there are each time it asks about several, as a yes is one to all of them", async () => {
      const s = waiting();
      await suggested(s);
      s.mouth().onDone();
      await s.say("And the oil");
      s.clear();
      s.answer({ text: "I'll add the oil.", done: true, changes: 12, byWord: true });
      expect(s.log).toEqual(["read I'll add the oil.", says("ai.voice.suggested", { count: 12 }), asks, "end of text"]);
      s.chat.end();
    });

    it("takes a yes for one only once the voice has asked, and to its end; an \"apply it\" needs no question", async () => {
      // Interrupted before it had asked.
      const s = waiting();
      await suggested(s);
      s.mouth().onStart();
      s.chat.press();
      s.clear();
      await s.say("Yes");
      expect(s.log).toEqual(["ask Yes"]);
      s.chat.end();
      const told = waiting();
      await suggested(told);
      told.mouth().onStart();
      told.chat.press();
      told.clear();
      await told.say("Apply it");
      expect(told.log).toEqual(["apply"]);
      told.chat.end();
      // Nothing that a word is enough for: it says so, and asks nothing.
      const pressed = waiting();
      await suggested(pressed, { byWord: false });
      expect(pressed.log.slice(1)).toEqual([says("ai.voice.changes", { count: 1 }), "end of text"]);
      pressed.mouth().onDone();
      pressed.clear();
      await pressed.say("Yes");
      expect(pressed.log).toEqual(["ask Yes"]);
      pressed.chat.end();
    });

    it("leaves it at a no, and hands on what says more", async () => {
      const s = waiting();
      await suggested(s);
      s.mouth().onDone();
      s.clear();
      await s.say("No, thanks");
      expect(s.log).toEqual([says("ai.voice.wont"), "end of text"]);
      s.mouth().onDone();
      s.clear();
      await s.say("Yes, but on Friday");
      expect(s.log).toEqual(["ask Yes, but on Friday"]);
      // One word may turn it down and take back: which one, says whether something was made beside it.
      s.answer({ text: "I'll add the oil.", done: true, changes: 1, byWord: true });
      s.mouth().onDone();
      s.clear();
      await s.say("Annulla");
      expect(s.log[0]).toBe(says("ai.voice.wont"));
      s.mouth().onDone();
      await s.say("And the sugar");
      s.answer({ text: "I'll add the sugar.", done: true, changes: 1, byWord: true, made: ["Done."], undo });
      s.mouth().onDone();
      s.clear();
      await s.say("Annulla");
      expect(s.log).toEqual(["ask Annulla"]);
      s.chat.end();
      // What ends the work elsewhere is a no here.
      for (const words of ["Mach das nicht", "Doch nicht", "Never mind", "Stop"]) {
        const other = waiting();
        await suggested(other);
        other.mouth().onDone();
        other.clear();
        await other.say(words);
        expect([words, other.log]).toEqual([words, [says("ai.voice.wont"), "end of text"]]);
        other.chat.end();
      }
    });

    it("takes no yes for one to a question that the device had no voice for", async () => {
      const s = waiting();
      await suggested(s);
      s.mouth().onSilent();
      s.mouth().onDone();
      expect([s.state(), s.chat.shown().offers]).toEqual(["listening", false]);
      s.clear();
      await s.say("Yes");
      expect(s.log).toEqual(["ask Yes"]);
      s.chat.end();
    });

    it("hears none of its own last words as an answer, and the same words a moment later", async () => {
      const s = waiting();
      await s.chat.start();
      await s.say("Note that the salt is low");
      s.answer({ text: "Shall I apply it?", done: true });
      s.mouth().onDone();
      s.clear();
      await s.say("apply it");
      expect([s.log, s.state()]).toEqual([["listen"], "listening"]);
      await vi.advanceTimersByTimeAsync(1600);
      s.clear();
      await s.say("Apply it");
      expect(s.log).toEqual(["apply"]);
      made(["Done."]);
      await settle();
      s.mouth().onDone();
      // Any other words that end a question are an answer to it.
      await s.say("When shall we meet?");
      s.answer({ text: "On Monday or on Friday?", done: true });
      s.mouth().onDone();
      s.clear();
      await s.say("On Friday");
      expect(s.log).toEqual(["ask On Friday"]);
      s.chat.end();
    });

    it("does nothing at words that began during the work, and asks for them again", async () => {
      const s = waiting();
      await s.chat.start();
      await s.say("Note that the salt is low");
      s.chat.press();
      s.clear();
      s.begins();
      s.answer({ text: "I'll add the salt.", done: true, changes: 1, byWord: true });
      await s.say("Übernehmen");
      s.mouth().onDone();
      expect(s.log).not.toContain("apply");
      expect(s.log).toContain(says("ai.voice.sayAgain", { words: "Übernehmen" }));
      // What it said last is no question any more.
      s.mouth().onDone();
      s.clear();
      await s.say("Yes");
      expect(s.log).toEqual(["ask Yes"]);
      s.chat.end();
    });

    it("takes a yes for the web where the answer asks for that, and only an \"apply it\" for the changes", async () => {
      const s = waiting();
      await s.chat.start();
      await s.say("Note the salt, and find out when the pool opens");
      s.answer({ consent: { words: "pool" }, changes: 1, byWord: true });
      expect(s.log).not.toContain(asks);
      s.mouth().onDone();
      s.clear();
      await s.say("Apply it");
      expect(s.log).toEqual(["apply"]);
      made(["Done.", undo]);
      await settle();
      // The other question is still open: the last thing they hear is what a yes is one to.
      expect(s.log.slice(1)).toEqual(["read Done.", `read ${undo}`, says("ai.voice.askWebFor", { words: "pool" }), "end of text"]);
      s.mouth().onDone();
      s.clear();
      await s.say("Yes");
      expect(s.log).toEqual(["ask Yes"]);
      s.chat.end();
    });

    it("asks nothing when the next question follows at once, and an \"apply it\" about nothing is a question", async () => {
      const s = waiting();
      await s.chat.start();
      await s.say("Note that the salt is low");
      s.chat.press();
      await s.say("And the oil");
      s.mouth().onQuiet!();
      s.clear();
      s.answer({ text: "I'll add the salt.", done: true, changes: 1, byWord: true });
      expect(s.log).toEqual(["drop", says("ai.voice.changes", { count: 1 }), "end of text"]);
      s.chat.end();
      const none = scene({ apply: () => null });
      await none.chat.start();
      none.clear();
      await none.say("Apply it");
      expect(none.log).toEqual(["ask Apply it"]);
      none.chat.end();
    });

    it("says nothing over somebody who goes on speaking", async () => {
      const s = waiting();
      await suggested(s);
      s.mouth().onDone();
      await s.say("Yes");
      s.chat.press();
      s.begins();
      s.clear();
      made(["Done."]);
      await settle();
      expect([s.log, s.state()]).toEqual([[], "listening"]);
      await s.say("And the oil");
      expect(s.log).toEqual(["ask And the oil"]);
      s.chat.end();
    });
  });

  describe("where the language is found out", () => {
    it("says its own sentences in the language it has just heard, and has an answer read in the one it was asked in", async () => {
      const voices: string[] = [];
      let s = scene();
      s = scene({ language: "de", apply: async () => [], mouth: (_, language) => (voices.push(language), { add: (x) => void s.log.push(...x.map((one) => `read ${one}`)), end: () => {}, stop: () => {}, hold: () => {}, go: () => {}, saying: () => ({ now: "", around: "" }) }) });
      await s.chat.start();
      s.chat.heardIn("tr");
      await s.say("Bugün ne var?");
      expect(s.chat.shown().language).toBe("tr");
      s.clear();
      await vi.advanceTimersByTimeAsync(THINKS_MS);
      expect([voices, s.log]).toEqual([["tr"], [`read ${tIn("tr", "ai.voice.stillThinking")}`]]);
      // Said meanwhile in another one: the "right after this" is in that one, and the answer in the one it was asked in.
      s.chat.press();
      s.chat.heardIn("ar");
      s.clear();
      await s.say("وماذا عن الغد؟");
      expect([voices.at(-1), s.log.at(-1), s.chat.shown().language]).toEqual(["ar", `read ${tIn("ar", "ai.voice.later")}`, "ar"]);
      s.chat.press();
      s.answer({ text: "Bugün boş.", done: true });
      expect([voices.at(-1), s.log.at(-1)]).toEqual(["tr", "read Bugün boş."]);
      s.chat.end();
    });

    it("takes a yes, a no and an \"apply it\" in the language that was heard, and no word of another one that only looks like one", async () => {
      const applied = vi.fn(async () => ["Tamam."]);
      const s = scene({ language: "de", apply: applied });
      const waits = async () => {
        await s.say("Trag Milch ein");
        s.answer({ text: "", done: true, changes: 1, byWord: true });
        // Its last words, as "Soll ich das so machen?", said to their end.
        s.mouth().onStart();
        s.mouth().onDone();
        await vi.advanceTimersByTimeAsync(2000);
        s.clear();
      };
      await s.chat.start();
      s.chat.heardIn("de");
      await waits();
      // "A while", and not "sure".
      s.chat.heardIn("tr");
      await s.say("Süre");
      expect([applied.mock.calls.length, s.log.find((x) => x.startsWith("ask"))]).toEqual([0, "ask Süre (said before)"]);
      s.answer({ text: "Ne kadar?", done: true });
      s.mouth().onDone();
      s.chat.heardIn("de");
      await waits();
      // Dutch, say: the app knows no yes of it.
      s.chat.heardIn("other");
      await s.say("Ja");
      expect([applied.mock.calls.length, s.log.find((x) => x.startsWith("ask"))]).toEqual([0, "ask Ja (said before)"]);
      s.answer({ text: "Goed.", done: true });
      s.mouth().onDone();
      s.chat.heardIn("de");
      await waits();
      s.chat.heardIn("tr");
      await s.say("Evet");
      expect([applied.mock.calls.length, s.log.some((x) => x.startsWith("ask")), s.chat.shown().language]).toEqual([1, false, "tr"]);
      s.chat.end();
    });

    it("lets an answer go on in its language after a yes in another one", async () => {
      const s = scene({ language: "de" });
      await s.chat.start();
      s.chat.heardIn("de");
      await s.say("Wann öffnet das Schwimmbad?");
      s.answer({ text: "", consent: { words: null } });
      s.mouth().onDone();
      s.chat.heardIn("tr");
      s.clear();
      await s.say("Evet");
      expect([s.log.find((x) => x.startsWith("ask")), s.chat.shown().language]).toEqual(["ask Evet", "de"]);
      s.chat.resumed();
      s.answer({ text: "Um neun.", done: true });
      expect(s.log.filter((x) => x.startsWith("read"))).toEqual([`read ${tIn("de", "ai.voice.okay")}`, "read Um neun."]);
      s.chat.end();
    });
  });

  describe("when the speech service takes no recording", () => {
    /** A chat whose turns have a recording: `again` is what comes of it when it is sent once more. */
    const recorded = (over: Partial<VoiceChatOptions> = {}) => {
      const s = scene({ onlyThis: (e) => (e as Error).message === "Not this one.", ...over });
      const listen = s.ear.listen;
      const sent: { resolve: (text: string) => void; reject: (e: unknown) => void }[] = [];
      const again = (): Turn => ({ text: new Promise((resolve, reject) => void sent.push({ resolve, reject })), finish: () => {}, drop: () => void s.log.push("drop again"), again });
      let mine: Turn;
      s.ear.listen = (e) => (mine = Object.assign(listen(e), { again }));
      /** `recording`: whether there is one of it. */
      const fail = (e: unknown, recording = true) => (recording || delete mine.again, s.fail(e));
      return { ...s, sent, fail };
    };

    it("keeps what was said, and sends it at a press as it would have been", async () => {
      const s = recorded();
      await s.chat.start();
      await s.fail(new Error("None answers."));
      expect([s.state(), s.chat.shown().problem, s.chat.shown().unsent]).toEqual(["paused", "None answers.", true]);
      // Nobody speaks after that: it stays.
      s.chat.press();
      await settle();
      await s.fail(new EarError("idle"), false);
      expect([s.state(), s.chat.shown().unsent]).toEqual(["paused", true]);
      s.chat.resend(true);
      expect([s.state(), s.chat.shown().problem, s.chat.shown().unsent, s.sent.length]).toEqual(["thinking", null, false, 1]);
      // It fails once more: it is still there.
      s.sent[0]!.reject(new Error("None answers."));
      await settle();
      expect([s.state(), s.chat.shown().unsent]).toEqual(["paused", true]);
      s.chat.resend(true);
      s.sent[1]!.resolve("What is left?");
      await settle();
      expect(s.log.at(-1)).toBe("ask What is left?");
      s.answer({ text: "Two tasks.", done: true });
      s.mouth().onDone();
      await settle();
      // Forgotten at a press.
      await s.fail(new Error("None answers."));
      s.chat.resend(false);
      expect([s.state(), s.chat.shown().unsent, s.sent.length]).toEqual(["paused", false, 2]);
      s.chat.end();
    });

    it("keeps nothing that would only be refused again", async () => {
      const s = recorded();
      await s.chat.start();
      await s.fail(new Error("Not this one."));
      expect([s.state(), s.chat.shown().unsent]).toEqual(["paused", false]);
      s.chat.end();
    });

    it("hands over to something else that hears, once nobody is cut off by it, with why it has to be said once more", async () => {
      let other = false;
      const handed: (string | null)[] = [];
      const s = recorded({ another: () => other && (handed.push(s.chat.kept().lost), s.chat.end(), true) });
      await s.chat.start();
      await s.say("What is left?");
      s.chat.press();
      other = true;
      s.begins();
      await s.fail(new Error("None answers."));
      // The answer comes first.
      expect([handed, s.state(), s.chat.shown().problem]).toEqual([[], "thinking", "None answers."]);
      s.answer({ text: "Two tasks.", done: true });
      s.mouth().onDone();
      expect([handed, s.state()]).toEqual([["None answers."], "over"]);
    });

    it("says for how long it is kept, and nothing more of it when the person says something else", async () => {
      const s = recorded();
      await s.chat.start();
      s.begins();
      s.chat.press();
      s.chat.waitsFor(40);
      expect([s.state(), s.chat.shown().note]).toEqual(["thinking", "The speech service needs a short break. What you said is kept and sent again in 40 s."]);
      s.chat.press();
      expect([s.state(), s.chat.shown().note]).toEqual(["listening", null]);
      s.chat.end();
    });

    it("tells an answer that comes while a recording is kept, and sends what was said once that is read", async () => {
      const s = recorded();
      await s.chat.start();
      await s.say("What is left?");
      s.chat.press();
      s.begins();
      s.chat.press();
      s.chat.waitsFor(40);
      s.clear();
      s.answer({ text: "Two tasks.", done: true });
      expect(s.log).toEqual(["read Two tasks.", "end of text"]);
      s.mouth().onStart();
      // Understood in the middle of it: it cuts nothing off.
      await s.understands("And tomorrow?");
      expect([s.log.length, s.state(), s.chat.shown().waiting]).toEqual([2, "speaking", ["And tomorrow?"]]);
      s.mouth().onDone();
      expect(s.log.at(-1)).toBe("ask And tomorrow? (said before)");
      // Read before it is understood: it is waited for, and nobody is listened to over it.
      s.chat.press();
      s.begins();
      s.chat.press();
      s.chat.waitsFor(40);
      s.answer({ text: "Nothing.", done: true });
      s.mouth().onStart();
      s.mouth().onDone();
      expect(s.state()).toBe("thinking");
      await s.understands("And on Friday?");
      expect(s.log.at(-1)).toBe("ask And on Friday? (said before)");
      s.chat.end();
    });

    it("forgets no recording for what is sent meanwhile, and takes what was said before a question for no yes to it", async () => {
      const s = recorded();
      await s.chat.start();
      await s.say("What is left?");
      s.chat.press();
      await s.say("And tomorrow?");
      s.mouth().onStart();
      s.mouth().onQuiet!();
      s.begins();
      s.chat.press();
      s.chat.waitsFor(40);
      s.clear();
      // The next question goes out at the end of the answer, with what waits.
      s.answer({ text: "Two tasks.", done: true });
      s.mouth().onDone();
      expect([s.log.at(-1), s.log.includes("drop"), s.chat.shown().note?.includes("40 s")]).toEqual(["ask And tomorrow? (said before)", false, true]);
      s.answer({ text: "Nothing.", done: true });
      s.mouth().onDone();
      await s.fail(new Error("None answers."));
      // Kept, while another answer asks for a yes.
      s.chat.press();
      await settle();
      await s.say("When does the pool open?");
      s.answer({ text: "", consent: { words: null } });
      s.mouth().onDone();
      s.chat.resend(true);
      s.clear();
      s.sent[0]!.resolve("Yes");
      await settle();
      expect(s.log.filter((x) => x.startsWith("ask"))).toEqual([]);
      s.chat.end();
    });
  });

  it("listens again when the conversation took what was said and shows no answer to it, and rests when the answer is gone", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("Hello");
    s.clear();
    s.taken(true);
    await settle();
    await vi.advanceTimersByTimeAsync(NOTHING_MS - 100);
    expect(s.state()).toBe("thinking");
    await vi.advanceTimersByTimeAsync(100);
    expect([s.state(), s.log]).toEqual(["listening", ["listen"]]);
    // An answer that is shown is waited for, however long ago the conversation said that all was over.
    await s.say("Hello again");
    s.answer({});
    s.taken(true);
    await settle();
    await vi.advanceTimersByTimeAsync(NOTHING_MS + 100);
    expect(s.state()).toBe("thinking");
    // The conversation was read anew after an error, or is another one: the answer that was read is not in it.
    s.clear();
    s.chat.gone();
    expect([s.state(), s.log]).toEqual(["paused", ["rest"]]);
    // Nobody who is being listened to is cut off by that.
    s.chat.press();
    await settle();
    s.clear();
    s.chat.gone();
    expect([s.state(), s.log]).toEqual(["listening", []]);
    s.chat.end();
  });

  it("reads the text of an answer to its end while its changes are still worked out, and says what became of them when they come", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("Add milk to the shopping list");
    s.clear();
    // One sentence, as spoken answers are: it may go on until the server says that the text is whole.
    s.answer({ text: "Milk is on the list." });
    expect(s.log).toEqual([]);
    s.answer({ text: "Milk is on the list.", written: true });
    expect(s.log).toEqual(["read Milk is on the list."]);
    s.mouth().onStart();
    s.answer({ text: "Milk is on the list.", written: true, done: true, made: ["Done."], undo });
    // How to take it back comes last: then it listens.
    expect(s.log.slice(1)).toEqual(["read Done.", `read ${undo}`, "end of text"]);
    s.mouth().onDone();
    expect(s.state()).toBe("listening");
    // The words are one more question: the server knows them.
    s.clear();
    await s.say("Undo that.");
    expect(s.log).toEqual(["ask Undo that."]);
    s.chat.end();
  });

  it("says what became of the changes before what the app says after them, and not in the middle of that", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("Milk and bread for the list");
    s.clear();
    const text = "I'll put them on the list.";
    s.answer({ text, written: true });
    s.answer({ text: `${text}\n\nMilk is there already. I didn't add it again.`, written: true, made: ["Done."] });
    expect(s.log).toEqual([`read ${text}`, "read Done.", "read Milk is there already."]);
    s.answer({ text: `${text}\n\nMilk is there already. I didn't add it again.`, written: true, done: true, made: ["Done."], undo });
    expect(s.log.slice(3)).toEqual(["read I didn't add it again.", `read ${undo}`, "end of text"]);
    s.chat.end();
  });

  it("says what was changed as soon as the changes are there, once, also when the answer goes on, is stopped or fails", async () => {
    const made = ["Done."];
    const looks = "read I'm looking it up on the web.";
    const s = scene();
    await s.chat.start();
    await s.say("Put milk on the list and find out when the pool opens");
    s.clear();
    s.answer({ text: "Milk goes on the list." });
    // The changes are made before anything is looked up: so it is said, after the text that speaks of them.
    s.answer({ text: "Milk goes on the list.", written: true, made });
    expect(s.log).toEqual(["read Milk goes on the list.", "read Done."]);
    s.answer({ text: "Milk goes on the list.", written: true, made, undo, looking: true, web: true });
    s.answer({ text: "Milk goes on the list.\n\nThe pool opens at nine.", written: true, made, undo, done: true });
    // "Say undo" only once somebody listens to it.
    expect(s.log.slice(2)).toEqual([looks, "read The pool opens at nine.", `read ${undo}`, "end of text"]);
    s.mouth().onDone();

    // Stopped while it looks something up: what was changed was said, and stays.
    await s.say("Put eggs on the list and look up their price");
    s.clear();
    s.answer({ text: "Eggs go on the list.", written: true, made, looking: true, web: true });
    s.mouth().onStart();
    s.mouth().onQuiet!();
    expect([s.state(), s.log]).toEqual(["thinking", ["read Eggs go on the list.", "read Done.", looks]]);
    s.chat.cancel();
    expect(s.log.slice(3)).toEqual(["silent", "stop answer", "read All right, I'm stopping."]);
    s.mouth().onQuiet!();
    s.answer({ text: "Eggs go on the list.", written: true, made, undo, done: true });
    expect([s.state(), s.log.slice(6)]).toEqual(["listening", ["silent", "listen"]]);

    // It fails afterwards, without a word of its own: that is said too, and then the person is listened to.
    await s.say("Put bread on the list and look up its price");
    s.clear();
    const named = ["Added to Shopping: Bread.", ...made];
    s.answer({ written: true, made: named });
    s.mouth().onStart();
    s.answer({ written: true, made: named, done: true, failed: true });
    expect([s.state(), s.log]).toEqual(["speaking", ["read Added to Shopping: Bread.", "read Done.", `read ${failed}`, "end of text"]]);
    s.mouth().onDone();
    expect([s.state(), s.log.slice(4)]).toEqual(["listening", ["listen"]]);
    s.chat.end();

    // It changed something and then stopped to ask: that is said before the question, and not again when it goes on and
    // shows the same changes once more.
    const again = scene();
    await again.chat.start();
    await again.say("Put milk on the list and find out when the pool opens");
    again.clear();
    again.answer({ text: "Milk goes on the list.", written: true, made, done: true, consent: { words: null } });
    expect(again.log).toEqual(["read Done.", "read Shall I look this up on the web? Say yes or no. Yes counts for this conversation.", "end of text"]);
    again.mouth().onDone();
    await again.say("Yes");
    again.chat.resumed();
    again.clear();
    again.answer({ text: "Milk is on the list. The pool opens at nine.", made, undo, done: true });
    expect(again.log).toEqual(["read Okay.", "read Milk is on the list.", "read The pool opens at nine.", `read ${undo}`, "end of text"]);
    // The same after a press on its card. Another question said in place of the yes has changes of its own, which are said.
    again.mouth().onDone();
    await again.say("And put eggs on it");
    again.clear();
    again.answer({ text: "Eggs go on the list.", written: true, made, done: true, consent: { words: null } });
    again.mouth().onDone();
    again.chat.resumed();
    again.answer({ text: "Eggs are on the list.", made, done: true });
    expect(again.log.filter((l) => l === "read Done.")).toHaveLength(1);
    again.mouth().onDone();
    await again.say("And bread");
    again.answer({ text: "Bread goes on the list.", written: true, made, done: true, consent: { words: null } });
    again.mouth().onDone();
    await again.say("Never mind. Take the bread off again");
    again.clear();
    again.answer({ text: "Bread is off the list.", made, done: true });
    expect(again.log).toEqual(["read Bread is off the list.", "read Done.", "end of text"]);
    again.chat.end();
  });

  it("reads a sentence once the next one begins or the text is said to be whole, however long nothing comes", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("Move the dentist to Friday");
    s.clear();
    s.answer({ text: "The dentist is on Friday. It begins at 3." });
    expect(s.log).toEqual(["read The dentist is on Friday."]);
    // The last one may go on, whatever it looks like and however long the next word takes: "3.30", "Dr. Miller".
    await vi.advanceTimersByTimeAsync(5000);
    expect(s.log).toHaveLength(1);
    s.answer({ text: "The dentist is on Friday. It begins at 3.30.", done: true });
    expect(s.log.slice(1)).toEqual(["read It begins at 3.30.", "end of text"]);
    s.mouth().onDone();

    // Nothing is read for a question before.
    await s.say("Next?");
    s.clear();
    for (const text of ["One thing.", "One thing. And", "One thing. And another."]) s.answer({ text });
    expect(s.log).toEqual(["read One thing."]);
    s.chat.press();
    s.chat.end();
    s.answer({ text: "One thing. And another. And more.", done: true });
    expect(s.log.filter((l) => l.startsWith("read"))).toEqual(["read One thing."]);
  });

  it("asks aloud whether it may look on the web, with the words where they are few, listens, and reads the answer that goes on", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("When does the pool open?");
    s.clear();
    // It stopped to ask. What it wrote before is not read: the question is what is to be answered.
    const stopped = { text: "I can look that up for you.", done: true, consent: { words: "swimming pool opening hours" } };
    s.answer(stopped);
    s.answer(stopped);
    expect(s.log).toEqual(["read Shall I search the web for «swimming pool opening hours»? Say yes or no. Yes counts for this conversation.", "end of text"]);
    s.mouth().onStart();
    expect(s.state()).toBe("speaking");
    s.mouth().onDone();
    expect(s.state()).toBe("listening");
    // What is heard is handed over as any words are: the conversation knows a yes.
    s.clear();
    await s.say("Yes, please do that");
    expect([s.log, s.state()]).toEqual([["ask Yes, please do that"], "thinking"]);
    s.chat.resumed();
    // Its yes may still be refused: "Okay" waits until the answer goes on indeed.
    s.answer({});
    expect(s.log.slice(1)).toEqual([]);
    s.answer({ looking: true, web: true });
    expect(s.log.slice(1, 2)).toEqual(["read Okay."]);
    s.answer({ text: "The pool opens at nine. It" });
    s.answer({ text: "The pool opens at nine. It closes at eight.", done: true });
    expect(s.log.slice(2)).toEqual(["read I'm looking it up on the web.", "read The pool opens at nine.", "read It closes at eight.", "end of text"]);
    s.mouth().onDone();
    expect(s.state()).toBe("listening");

    // More than one search, or many words: asked without them. A press while it asks goes straight to the answer.
    await s.say("And the one in the next town?");
    s.clear();
    s.answer({ done: true, consent: { words: null } });
    expect(s.log).toEqual(["read Shall I look this up on the web? Say yes or no. Yes counts for this conversation.", "end of text"]);
    s.mouth().onStart();
    s.chat.press();
    expect([s.state(), s.log.slice(2)]).toEqual(["listening", ["silent", "listen"]]);
    // The press on the large button while it listens sends what was heard, as always.
    s.chat.press();
    expect(s.log.at(-1)).toBe("finish");
    // "Yes" on the card instead: whoever is being listened to isn't any more, and the answer is read from its beginning.
    s.clear();
    s.chat.resumed();
    expect([s.state(), s.log]).toEqual(["thinking", ["drop"]]);
    s.answer({ text: "It opens at ten.", done: true });
    expect(s.log.slice(1)).toEqual(["read Okay.", "read It opens at ten.", "end of text"]);
    s.mouth().onDone();

    // While something of an answer was being read: that stops, and nothing of the text before is counted.
    await s.say("And tomorrow?");
    s.answer({ text: "Let me see. One" });
    s.mouth().onStart();
    s.clear();
    s.chat.resumed();
    s.answer({ text: "Tomorrow it opens at ten.", done: true });
    expect(s.log).toEqual(["silent", "read Okay.", "read Tomorrow it opens at ten.", "end of text"]);
    s.mouth().onDone();

    // The person stopped the reading of this answer. The question is asked aloud all the same: it is about something they haven't heard.
    await s.say("And on Sunday?");
    s.answer({ text: "On Sunday it is. Open" });
    s.mouth().onStart();
    s.chat.press();
    s.clear();
    s.answer({ text: "On Sunday it is. Open", done: true, consent: { words: "pool sunday" } });
    expect(s.log).toEqual(["drop", "read Shall I search the web for «pool sunday»? Say yes or no. Yes counts for this conversation.", "end of text"]);
    s.mouth().onDone();
    expect(s.state()).toBe("listening");

    // The microphone was let go of meanwhile: the answer is on screen, and nothing begins by itself.
    await s.fail(new EarError("idle"));
    s.clear();
    s.chat.resumed();
    s.answer({ text: "Late.", done: true });
    expect([s.state(), s.log]).toEqual(["paused", []]);
    s.chat.end();

    const german = scene({ language: "de" });
    await german.chat.start();
    await german.say("Wann macht das Schwimmbad auf?");
    german.clear();
    german.answer({ done: true, consent: { words: "Schwimmbad Öffnungszeiten" } });
    german.mouth().onDone();
    await german.say("Ja");
    german.chat.resumed();
    german.answer({ text: "Es öffnet" });
    expect(german.log).toEqual([`read ${tIn("de", "ai.voice.askWebFor", { words: "Schwimmbad Öffnungszeiten" })}`, "end of text", "listen", "ask Ja", "read Okay."]);
    german.chat.end();
  });

  it("says what is told of its changes later, too, and nothing of them twice", async () => {
    const note = "1 more change was left out: ask for it again.";
    const s = scene();
    await s.chat.start();
    await s.say("Put milk on the list, find out when the pool opens and write that into my notes");
    s.clear();
    s.answer({ text: "Milk goes on the list.", written: true, made: ["Done."] });
    s.answer({ text: "Milk goes on the list.\n\nThe pool opens at nine.", written: true, made: ["Done.", note], done: true });
    expect(s.log).toEqual(["read Milk goes on the list.", "read Done.", "read The pool opens at nine.", `read ${note}`, "end of text"]);
    s.mouth().onDone();
    // The same where it had stopped to ask in between.
    await s.say("And put eggs on it");
    s.clear();
    s.answer({ made: ["Done."], done: true, consent: { words: null } });
    s.mouth().onDone();
    await s.say("Yes");
    s.chat.resumed();
    s.answer({ text: "The pool opens at nine.", made: ["Done.", note], done: true });
    expect(s.log.filter((l) => l === "read Done." || l === `read ${note}`)).toEqual(["read Done.", `read ${note}`]);
    s.chat.end();
  });

  it("says \"Okay\" only when the answer goes on indeed, and after a no that it doesn't look on the web", async () => {
    const s = scene();
    await s.chat.start();
    const asks = async (says: string) => {
      s.answer({ done: true, consent: { words: null } });
      s.mouth().onDone();
      await s.say(says);
      s.clear();
    };
    await s.say("When does the pool open?");
    await asks("Yes");
    // Refused: the question stands again, and nobody was told that it went on.
    s.chat.resumed();
    s.answer({});
    s.answer({ done: true, consent: { words: null } });
    expect(s.log).toEqual(["read Shall I look this up on the web? Say yes or no. Yes counts for this conversation.", "end of text"]);
    s.mouth().onDone();
    await s.say("Yes");
    s.clear();
    s.chat.resumed();
    // An error without a word is no "Okay" either.
    s.answer({ done: true, failed: true });
    expect(s.log).toEqual([`read ${failed}`, "end of text"]);
    s.mouth().onDone();
    await s.say("When does the pool open?");
    await asks("No");
    s.chat.resumed(true);
    expect(s.log).toEqual(["read All right, not on the web."]);
    s.answer({ text: "Then I don't know.", done: true });
    expect(s.log.slice(1)).toEqual(["read Then I don't know.", "end of text"]);
    s.mouth().onDone();
    // Nothing comes for a while: it says that it thinks, and no "Okay" after that.
    await s.say("And tomorrow?");
    await asks("Yes");
    s.chat.resumed();
    await vi.advanceTimersByTimeAsync(THINKS_MS);
    s.answer({ looking: true, web: true });
    expect(s.log).toEqual(["read Still thinking.", "read I'm looking it up on the web."]);
    s.chat.end();
  });

  it("only stops the voice at a press between two sentences, too, while more of the text is written", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("When does the pool open?");
    s.answer({ text: "It opens at nine. It closes" });
    s.mouth().onStart();
    s.mouth().onQuiet!();
    expect([s.state(), s.chat.shown().aside]).toEqual(["speaking", false]);
    // More of the same sentence changes nothing.
    s.answer({ text: "It opens at nine. It closes at" });
    expect(s.state()).toBe("speaking");
    s.clear();
    s.chat.press();
    expect([s.state(), s.log]).toEqual(["listening", ["silent", "listen"]]);
    s.answer({ text: "It opens at nine. It closes at eight.", done: true });
    expect(s.log.slice(2)).toEqual([]);
    // The text is whole, and something is looked up: nothing is read meanwhile. So it is when the lookup begins in the pause.
    await s.say("And tomorrow?");
    s.answer({ text: "I will look. Now" });
    s.mouth().onStart();
    s.mouth().onQuiet!();
    s.answer({ text: "I will look. Now" });
    expect(s.state()).toBe("speaking");
    s.answer({ text: "I will look. Now.", looking: true });
    s.mouth().onStart();
    s.mouth().onQuiet!();
    expect(s.state()).toBe("thinking");
    // Looked up, and thought about again: still nothing is being written.
    s.answer({ text: "I will look. Now." });
    expect(s.state()).toBe("thinking");
    s.chat.end();
  });

  it("reads the answer after a press that came while only a sentence of its own was said, and not after one that came while it read", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("When does the pool open?");
    s.answer({ looking: true, web: true });
    s.mouth().onStart();
    expect([s.state(), s.chat.shown().aside]).toEqual(["speaking", true]);
    s.clear();
    s.chat.press();
    expect([s.state(), s.log]).toEqual(["listening", ["silent", "listen"]]);
    s.answer({ text: "At nine.", done: true });
    expect(s.log.slice(2)).toEqual(["drop", "read At nine.", "end of text"]);
    s.mouth().onDone();
    // Once a sentence of the answer was given, it is the reading that stops.
    await s.say("And tomorrow?");
    s.answer({ looking: true, web: true });
    s.mouth().onStart();
    s.answer({ text: "At ten. It" });
    expect(s.chat.shown().aside).toBe(false);
    s.clear();
    s.chat.press();
    s.answer({ text: "At ten. It closes at six.", done: true });
    expect([s.state(), s.log]).toEqual(["listening", ["silent", "listen"]]);
    s.chat.end();
  });

  it("listens again when no answer is shown, also when it was just saying that it still thinks", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("What is left?");
    await vi.advanceTimersByTimeAsync(THINKS_MS - 500);
    s.taken(true);
    await vi.advanceTimersByTimeAsync(500);
    s.mouth().onStart();
    await vi.advanceTimersByTimeAsync(NOTHING_MS);
    // Not cut off in its middle.
    expect(s.state()).toBe("speaking");
    s.mouth().onQuiet!();
    expect(s.state()).toBe("listening");
    s.chat.end();
  });

  it("reads to the end of the final text when something that was read is no longer in it", async () => {
    const s = scene();
    await s.chat.start();
    const reads = async (before: string, end: string) => {
      await s.say("When does the pool open?");
      s.clear();
      s.answer({ text: before });
      s.answer({ text: end, done: true });
      s.mouth().onDone();
      return s.log.filter((l) => l.startsWith("read")).map((l) => l.slice(5));
    };
    expect(await reads("The pool opens at nine.\n\n[w1]\n\nIt closes at eight. Bring", "The pool opens at nine.\n\nIt closes at eight. Bring a towel.")).toEqual(["The pool opens at nine.", "[w1]", "It closes at eight.", "Bring a towel."]);
    // Also when the last one read is the one taken out, and when more was written than was taken out.
    expect(await reads("The pool opens at nine.\n\n[w1]\n\nIt", "The pool opens at nine.\n\nIt closes at eight. Bring a towel.")).toEqual(["The pool opens at nine.", "[w1]", "It closes at eight.", "Bring a towel."]);
    // The same sentence twice is read twice.
    expect(await reads("Yes. It does. Yes. It", "Yes. It does. Yes. It really does.")).toEqual(["Yes.", "It does.", "Yes.", "It really does."]);
    s.chat.end();
  });

  it("says the words of a search only when it is one search of a few words, and nothing of pages", () => {
    expect(searchWords({ queries: ["swimming pool opening hours"], pages: [] })).toBe("swimming pool opening hours");
    // As they would be heard: without marks, in one line.
    expect(searchWords({ queries: [' "swimming pool"\n «opening hours» '] })).toBe("swimming pool opening hours");
    expect(searchWords({ queries: ["x".repeat(60)] })).toHaveLength(60);
    expect(searchWords({ queries: ["x".repeat(61)] })).toBeNull();
    expect(searchWords({ queries: ["pool hours", "pool prices"] })).toBeNull();
    expect(searchWords({ queries: ["pool hours"], pages: ["example.org"] })).toBeNull();
    expect(searchWords({ queries: [] })).toBeNull();
    expect(searchWords({ queries: ["  "] })).toBeNull();
    expect(searchWords({})).toBeNull();
  });

  it("says once that the connection broke and that it looks, then reads the answer, or that nothing was changed", async () => {
    const lost = "read The connection broke, and I'm checking whether it was done.";
    const s = scene();
    await s.chat.start();
    await s.say("Add milk to the shopping list");
    s.clear();
    s.answer({ lost: true });
    s.answer({ lost: true });
    expect(s.log).toEqual([lost]);
    // The voice of the server is away too.
    s.mouth().onSilent(new Error("You're offline."));
    expect(s.chat.shown().note).toContain("You're offline.");
    s.mouth().onStart();
    s.mouth().onQuiet!();
    // Nobody is listened to before it is known.
    expect(s.state()).toBe("thinking");
    // Reached again: it is still being written.
    s.answer({});
    s.answer({ broke: true, text: "Milk is on the list.", done: true, made: ["Done."], undo });
    expect(s.log.slice(1)).toEqual(["read Milk is on the list.", "read Done.", `read ${undo}`, "end of text"]);
    expect(s.chat.shown().note).toBeNull();
    s.mouth().onDone();
    expect(s.state()).toBe("listening");

    // In the middle of the reading it is one more sentence.
    await s.say("Add eggs");
    s.clear();
    s.answer({ text: "Eggs are on the list. It" });
    s.answer({ text: "Eggs are on the list. It", lost: true });
    s.answer({ text: "Eggs are on the list. It is long.", broke: true, done: true });
    expect(s.log).toEqual(["read Eggs are on the list.", lost, "read It is long.", "end of text"]);
    s.mouth().onDone();
    await s.say("Add bread");
    s.clear();
    s.answer({ lost: true });
    s.mouth().onStart();
    // Nothing came of it. That is said aloud after the sentence being said, which is not cut off, and the person can say it again.
    s.answer({ broke: true, done: true, failed: true, after: ["The connection broke before the answer was there. Nothing was changed."] });
    expect(s.log).toEqual([lost, "read The connection broke before the answer was there. Nothing was changed.", "end of text"]);
    s.mouth().onDone();
    expect(s.state()).toBe("listening");
    s.chat.end();
  });

  it("says that it looks on the web at the first search or page, once, and reads the answer after it from its first sentence", async () => {
    const looks = "read I'm looking it up on the web.";
    const s = scene();
    await s.chat.start();
    await s.say("When does the pool open?");
    s.clear();
    // Its own pages are looked into without a word.
    s.answer({ looking: true });
    expect(s.log).toEqual([]);
    s.answer({ looking: true, web: true });
    expect(s.log).toEqual([looks]);
    s.mouth().onStart();
    expect(s.state()).toBe("speaking");
    // More searches and pages of the same answer: it was said.
    s.answer({ looking: false });
    s.answer({ looking: true, web: true });
    expect(s.log).toEqual([looks]);
    // The answer begins while that is still being said: it follows, and nothing is cut off.
    s.answer({ text: "The pool opens at nine. It" });
    s.answer({ text: "The pool opens at nine. It closes at eight.", done: true });
    expect(s.log).toEqual([looks, "read The pool opens at nine.", "read It closes at eight.", "end of text"]);
    s.mouth().onDone();

    // What it wrote before it looked something up is answer text like any other. It is whole when the lookup begins; what
    // comes afterwards is a part of its own, read from its first sentence, whose last one waits for its end again.
    await s.say("And tomorrow?");
    s.clear();
    const before = "I will see what the pool's own page says.";
    s.answer({ text: before });
    expect(s.log).toEqual([]);
    s.answer({ text: before, looking: true, web: true });
    expect(s.log).toEqual([`read ${before}`, looks]);
    s.answer({ text: `${before}\n\nTomorrow it opens`, looking: false });
    s.answer({ text: `${before}\n\nTomorrow it opens at ten. It` });
    expect(s.log.slice(2)).toEqual(["read Tomorrow it opens at ten."]);
    s.answer({ text: `${before}\n\nTomorrow it opens at ten. It closes at six.`, done: true });
    expect(s.log.slice(3)).toEqual(["read It closes at six.", "end of text"]);
    s.mouth().onDone();

    // The same after a change: that its text was whole then says nothing of what it writes after the lookup.
    await s.say("Put milk on the list and find out when the pool opens");
    s.clear();
    s.answer({ text: "Milk goes on the list.", written: true });
    s.answer({ text: "Milk goes on the list.", written: true, looking: true, web: true });
    s.answer({ text: "Milk goes on the list.\n\nThe pool opens", written: true });
    expect(s.log).toEqual(["read Milk goes on the list.", looks]);
    s.answer({ text: "Milk goes on the list.\n\nThe pool opens at nine.", written: true, done: true });
    expect(s.log.slice(2)).toEqual(["read The pool opens at nine.", "end of text"]);
    s.chat.end();
  });

  it("says once what it does, after a while without a word, and once that it takes longer: then it listens", async () => {
    const longer = "read This is taking a little longer. You can keep talking. I'll let you know when it's done.";
    const s = scene();
    await s.chat.start();
    await s.say("What should we do on Saturday?");
    s.clear();
    await vi.advanceTimersByTimeAsync(THINKS_MS - 100);
    expect(s.log).toEqual([]);
    await vi.advanceTimersByTimeAsync(100);
    expect(s.log).toEqual(["read Still thinking."]);
    s.mouth().onStart();
    expect(s.state()).toBe("speaking");
    // Said, and nothing more to say.
    s.mouth().onQuiet!();
    expect(s.state()).toBe("thinking");
    await vi.advanceTimersByTimeAsync(LONG_MS - THINKS_MS - 100);
    expect(s.log).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(s.log.slice(1)).toEqual([longer]);
    s.mouth().onStart();
    s.mouth().onQuiet!();
    expect([s.state(), s.log.slice(2)]).toEqual(["listening", ["silent", "listen"]]);
    // Two minutes without a word don't count while it works, and nothing more is said.
    await s.fail(new EarError("idle"));
    await vi.advanceTimersByTimeAsync(3 * IDLE_MS);
    expect([s.state(), s.log.slice(4)]).toEqual(["listening", ["drop", "listen"]]);
    // It is there: told at once, as nobody speaks.
    s.answer({ text: "Go swimming.", done: true });
    expect(s.log.slice(6)).toEqual(["drop", "read Go swimming.", "end of text"]);
    s.mouth().onDone();

    // What it does is known: said in place of "Still thinking", and sooner where it writes something down.
    await s.say("Which of my notes are about Saturday?");
    s.clear();
    s.answer({ own: true, looking: true });
    await vi.advanceTimersByTimeAsync(THINKS_MS);
    expect(s.log).toEqual(["read I'm going through your pages."]);
    s.mouth().onQuiet!();
    s.answer({ own: true, changing: true });
    await vi.advanceTimersByTimeAsync(WRITES_MS - 100);
    expect(s.log).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(s.log.slice(1)).toEqual(["read I'm writing it down now."]);
    s.mouth().onQuiet!();
    s.answer({ own: true });
    s.answer({ own: true, changing: true });
    await vi.advanceTimersByTimeAsync(LONG_MS - THINKS_MS - WRITES_MS - 100);
    expect(s.log).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(100);
    expect(s.log.slice(2)).toEqual([longer]);
    s.answer({ text: "Two of them.", done: true });
    s.mouth().onDone();

    // An answer that begins in time has nothing said before it; and nothing is said over the head of who is listened to.
    await s.say("And on Sunday?");
    s.clear();
    await vi.advanceTimersByTimeAsync(THINKS_MS - 100);
    s.answer({ text: "Sleep in. Then" });
    await vi.advanceTimersByTimeAsync(THINKS_MS);
    expect(s.log).toEqual(["read Sleep in."]);
    s.mouth().onStart();
    s.chat.press();
    await vi.advanceTimersByTimeAsync(3 * LONG_MS);
    expect(s.log).toEqual(["read Sleep in.", "silent", "listen"]);
    s.answer({ text: "Sleep in. Then get up.", done: true });
    await s.say("Hello?");
    s.clear();
    s.taken(false);
    await settle();
    await vi.advanceTimersByTimeAsync(3 * LONG_MS);
    expect([s.state(), s.log.filter((l) => l.startsWith("read"))]).toEqual(["paused", []]);
    s.chat.end();
  });

  it("says what was changed when the answer has no words of its own, what failed, and what needs a press", () => {
    const change = (status: string, title = "Milk", undo: string | null = status === "applied" ? "ready" : null) =>
      ({
        proposal: { tool: "add_database_row", status, summary: "", appliedRef: null, undo },
        place: { kind: "database", id: "d1", title: "Shopping", icon: null },
        changes: [{ kind: "row", cells: [{ property: { id: "n", name: "Name", type: "title", config: {}, position: 0 }, current: null, proposed: title, effect: "fill" }], markdown: "" }],
      }) as unknown as NonNullable<VoiceMessage["changes"]>[number];
    const message = (over: Partial<VoiceMessage>): VoiceMessage => ({ role: "assistant", content: "", ...over });
    /** All that is said of an answer besides its text: of its changes when they come, and the rest at its end. */
    const said = (over: Partial<VoiceMessage>) => [...ofChanges(message(over)), ...afterwards(message(over))];
    expect(said({ changes: [change("applied")] })).toEqual(["Added to Shopping: Milk.", "Done."]);
    expect(said({ content: "Milk is on the list.", changes: [change("applied")] })).toEqual(["Done."]);
    expect(said({ changes: [change("failed")] })).toEqual(["Something couldn't be changed. The chat says why."]);
    // What was just taken back isn't said to be done.
    expect(said({ content: "It is undone.", changes: [change("applied", "Milk", "undone")] })).toEqual([]);
    // One that waits has its own words (see above).
    expect(said({ content: "Shall I?", changes: [change("open")] })).toEqual([]);
    // Its text says that something is moved, and it stood there already.
    const same = { ...change("applied", "Milk", null), changes: [{ kind: "cells", cells: [{ property: { id: "t", name: "Time", type: "text", config: {}, position: 0 }, current: "15:00", proposed: "15:00", effect: "same" }] }] } as unknown as ReturnType<typeof change>;
    Object.assign(same.proposal, { tool: "update_database_row", decidedAt: new Date().toISOString() });
    expect(said({ content: "The dentist moves to 3.", changes: [same] })).toEqual(["Already so: Shopping."]);
    expect(said({ way: "quick", content: "Milk is on the list.", error: "The service stopped the answer." })).toEqual(["The service stopped the answer."]);
    // What was changed is said when the changes come; that the answer failed afterwards, at its end.
    const failed = message({ way: "quick", content: "Milk is on the list.", changes: [change("applied")], error: "The service stopped the answer." });
    expect([ofChanges(failed), afterwards(failed)]).toEqual([["Done."], ["The service stopped the answer."]]);
    // Somebody speaks another language than that of the interface, which the error is in.
    expect(afterwards(failed, "de")).toEqual(["Das hat nicht geklappt. Im Chat steht, warum."]);
    // A direct answer whose connection broke says so too; the error of any other stands in the chat alone.
    expect([said({ broke: true, error: "Nothing was changed." }), said({ error: "The service is down." })]).toEqual([["Nothing was changed."], []]);
    // What the server says under the changes is heard too: that some were left out, of which the answer's own text knows nothing.
    const note = "1 more change was left out: it couldn't be used, or there were too many. Ask for it again.";
    expect(said({ content: "Milk and bread go on the list.", changes: [change("applied")], note })).toEqual(["Done.", note]);
    expect(said({ changes: [change("applied")], note })).toEqual(["Added to Shopping: Milk.", "Done.", note]);
    // What is there already is asked for by a word, too, after the line that says what that is; and it isn't said to wait for "Apply".
    const twice = { ...change("open"), proposal: { ...change("open").proposal, waits: ["there"] } } as ReturnType<typeof change>;
    const there = "Milk was there already and wasn't marked as done, so it wasn't added a second time without asking you.";
    expect(said({ content: "Milk and bread go on the list.", changes: [change("applied", "Bread"), twice] })).toEqual(["Done.", there, "Say “add it anyway” if you want it twice."]);
    // By what the cards hold: the line under them says other things, and one that was pressed since is no question any more.
    expect(said({ content: "Milk goes on the list.", changes: [twice], note })).toEqual([note, there, "Say “add it anyway” if you want it twice."]);
    expect(said({ content: "Milk goes on the list.", changes: [change("applied")] })).toEqual(["Done."]);
    // A reminder is always said with its day and its time: one that was heard wrongly is caught by ear.
    const reminder = { ...change("applied"), place: null, changes: [{ kind: "reminder", text: "Call the plumber", date: "2030-01-08T08:00" }] } as unknown as ReturnType<typeof change>;
    Object.assign(reminder.proposal, { tool: "add_reminder" });
    const set = `Reminder set for ${formatDateString("2030-01-08T08:00")}: Call the plumber.`;
    expect(said({ content: "I'll remind you.", changes: [change("applied"), reminder] })).toEqual([set, "Done."]);
    expect(said({ changes: [change("applied"), reminder] })).toEqual(["Added to Shopping: Milk.", set, "Done."]);
    expect(said({ content: "It is undone.", changes: [{ ...reminder, proposal: { ...reminder.proposal, undo: "undone" } }] })).toEqual([]);
    // One whose time is over can't be set by a press either: the time is said, and that nothing came of it. So is any other change that can't be made.
    const past = { ...reminder, problem: "Choose a time in the future.", proposal: { ...reminder.proposal, status: "open", waits: ["problem"] } } as unknown as ReturnType<typeof change>;
    const never = "Something couldn't be changed. The chat says why.";
    expect(said({ content: "I'll remind you at 8.", changes: [past] })).toEqual([`Remind you on ${formatDateString("2030-01-08T08:00")}: Call the plumber.`, never]);
    expect(said({ content: "Milk goes on the list.", changes: [{ ...change("open"), problem: "This page is locked." }] })).toEqual([never]);
    expect(said({ content: "Bread goes on the list.", changes: [change("applied", "Milk", "undone")], note: "Undone. The new change wasn't made: ask for it again." })).toEqual(["Undone. The new change wasn't made: ask for it again."]);
    locale = "de";
    expect(said({ changes: [change("applied")] })).toEqual(["Zu Shopping hinzugefügt: Milk.", "Erledigt."]);
    // The voice's own sentence is in the language spoken, also where the interface is in another one.
    locale = "en";
    speaks(["de-DE"]);
    expect(said({ content: "Milch steht auf der Liste.", changes: [change("applied")] })).toEqual(["Erledigt."]);
    // And so is the change it names when the answer has no words: nobody hears two languages in one breath.
    expect(said({ changes: [change("applied")] })).toEqual(["Zu Shopping hinzugefügt: Milk.", "Erledigt."]);
    expect(said({ content: "Der Zahnarzt ist um 3.", changes: [same] })).toEqual(["Ist schon so: Shopping."]);
  });

  it("says its own sentences in the language spoken, whatever language the interface is in", async () => {
    const s = scene({ language: "de" });
    await s.chat.start();
    await s.say("Setz Milch auf die Liste");
    s.clear();
    s.answer({ lost: true });
    s.answer({ looking: true, web: true });
    s.answer({ text: "Milch steht auf der Liste. Siehe https://example.org/liste.", done: true, changes: 1, broke: true });
    expect(s.log).toEqual([
      `read ${tIn("de", "ai.voice.lost")}`,
      "read Ich sehe im Web nach.",
      "read Milch steht auf der Liste.",
      "read Siehe ein Link.",
      `read ${tIn("de", "ai.voice.changes", { count: 1 })}`,
      "end of text",
    ]);
    s.chat.end();

    // None named: the language spoken on this device, as it is when the chat begins.
    speaks(["fr-FR"]);
    const french = scene();
    await french.chat.start();
    await french.say("Ajoute du lait");
    french.clear();
    await vi.advanceTimersByTimeAsync(THINKS_MS);
    french.mouth().onQuiet!();
    await vi.advanceTimersByTimeAsync(LONG_MS - THINKS_MS);
    french.answer({ text: "C'est noté.", done: true, changes: 2 });
    expect(french.log).toEqual([
      "read Je réfléchis encore.",
      `read ${tIn("fr", "ai.voice.longerTalk")}`,
      "read C'est noté.",
      `read ${tIn("fr", "ai.voice.changes", { count: 2 })}`,
      "end of text",
    ]);
    french.chat.end();
  });

  it("says that the speech service failed, and only then that the device has no voice", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("What is left?");
    s.answer({ text: "Two tasks.", done: true });
    const why = "The speech service couldn't read this aloud. The service is overloaded.";
    s.mouth().onFallback(new Error("The service is overloaded."));
    expect(s.chat.shown().note).toBe(why);
    s.mouth().onSilent(new Error("The service is overloaded."));
    expect(s.chat.shown().note).toBe(`${why} This device has no voice for your language, so the answer is only shown.`);
    // A limit of a minute is over by itself: nobody can do anything about it, and what they hear is another voice.
    const limit = Object.assign(new Error("The service takes no more requests just now. Try again in a moment. Wait: 17 seconds."), { details: { kind: "rate_limited", device: true, retryAfter: 17 } });
    s.mouth().onFallback(limit);
    expect(s.chat.shown().note).toBe("The speech service needs a short break. Until then a voice of the device reads.");
    s.mouth().onSilent(limit);
    expect(s.chat.shown().note).toBe("The speech service needs a short break. This device has no voice for your language, so the answer is only shown.");
    s.mouth().onFallback(Object.assign(new Error("The day is used up."), { details: { device: true, retryAfter: 20_000 } }));
    expect(s.chat.shown().note).toBe("The speech service couldn't read this aloud. The day is used up.");
    // That the page can't be heard isn't the fault of the service.
    s.mouth().onFallback(new NotHeard());
    expect(s.chat.shown().note).toBe("This browser can't play the sound here.");
    s.mouth().onSilent();
    expect(s.chat.shown().note).toBe("This device has no voice for your language, so the answer is only shown.");
    s.chat.end();
  });

  it("listens again when nothing was understood, and stops with the words that help when something fails", async () => {
    const s = scene();
    await s.chat.start();
    await s.say("");
    expect(s.log).toEqual(["listen", "listen"]);
    await s.fail(new Error("The speech service can't be reached."));
    expect(s.chat.shown()).toMatchObject({ state: "paused", problem: "The speech service can't be reached." });
    s.chat.press();
    await settle();
    expect(s.chat.shown()).toMatchObject({ state: "listening", problem: null });
    // Refused by the conversation (it is full, the day is used up): that is said, and the words are in its text field.
    await s.say("Hello");
    s.taken(false);
    await settle();
    expect(s.state()).toBe("paused");
    s.chat.press();
    await settle();
    await s.say("Hello");
    s.clear();
    s.taken({ why: "This conversation is full." });
    await settle();
    expect([s.log, s.chat.shown().waiting]).toEqual([["read This conversation is full.", "end of text"], []]);
    s.mouth().onDone();
    expect(s.state()).toBe("paused");
    s.chat.press();
    await settle();
    // An answer that failed without a word: said in one sentence, in its own words where they are for people, and then it listens.
    await s.say("Hello");
    s.clear();
    s.answer({ done: true, failed: true });
    expect(s.log).toEqual([`read ${failed}`, "end of text"]);
    s.mouth().onDone();
    expect(s.state()).toBe("listening");
    await s.say("Hello?");
    s.clear();
    s.answer({ done: true, failed: true, after: ["The model gave no answer."] });
    expect(s.log).toEqual(["read The model gave no answer.", "end of text"]);
    s.chat.end();
  });

  it("tells what to do when the microphone is refused, and asks for it again only at a press", async () => {
    const s = scene();
    s.ear.open.mockRejectedValueOnce(new EarError("denied"));
    await s.chat.start();
    expect(s.chat.shown().state).toBe("paused");
    expect(s.chat.shown().problem).toContain("Allow it for this address");
    expect(s.log).toEqual(["rest"]);
    s.chat.press();
    await settle();
    expect(s.ear.open).toHaveBeenCalledTimes(2);
    expect(s.state()).toBe("listening");
    s.chat.end();
  });

  it("lets go of the microphone when nobody speaks, says so, and asks for it again at a press", async () => {
    const s = scene();
    await s.chat.start();
    await s.fail(new EarError("idle"));
    expect(s.chat.shown()).toMatchObject({ state: "paused", problem: null, note: expect.stringContaining("turned off") });
    expect(s.log).toEqual(["listen", "drop", "rest"]);
    s.chat.press();
    await settle();
    expect(s.ear.open).toHaveBeenCalledTimes(2);
    expect(s.chat.shown()).toMatchObject({ state: "listening", note: null });
    s.chat.end();
  });

  it("stops the microphone and the voice at once when it is ended, whatever it was doing", async () => {
    const listening = scene();
    await listening.chat.start();
    listening.chat.end();
    expect(listening.log).toEqual(["listen", "drop", "close", "over"]);

    const speaking = scene();
    await speaking.chat.start();
    await speaking.say("Hello");
    speaking.answer({ text: "One. Two.", done: true });
    speaking.mouth().onStart();
    speaking.clear();
    speaking.chat.end();
    speaking.chat.end();
    expect(speaking.log).toEqual(["silent", "close", "over"]);
    // Nothing begins again by itself.
    speaking.mouth().onDone();
    speaking.chat.press();
    speaking.answer({ text: "Three.", done: true });
    expect(speaking.log).toEqual(["silent", "close", "over"]);

    // While what was said is being understood: it is sent nowhere.
    const understanding = scene();
    await understanding.chat.start();
    understanding.events().over?.();
    understanding.chat.end();
    await understanding.say("Too late");
    expect(understanding.log.filter((l) => l.startsWith("ask"))).toEqual([]);

    // While the person is being asked for the microphone.
    let give = () => {};
    const asking = scene();
    asking.ear.open.mockImplementationOnce(() => new Promise<void>((resolve) => (give = resolve)));
    void asking.chat.start();
    asking.chat.end();
    give();
    await settle();
    expect(asking.log).toEqual(["close", "over"]);
    const covered = scene({ onScreen: async () => false });
    await covered.chat.start();
    expect(covered.log).toEqual(["close", "over"]);
  });
});

describe("the answer that is followed", () => {
  const user = (content: string): VoiceMessage => ({ role: "user", content });
  const answer = (askId: string | undefined, over: Partial<VoiceMessage> = {}): VoiceMessage => ({ role: "assistant", content: "", ...(askId ? { askId } : {}), ...over });
  const consent = { kind: "web", host: "search.example.org", queries: ["swimming pool opening hours"], pages: [], of: "a1" };
  const asks = user("When does the pool open?");

  it("is the one with the id of the question, wherever it stands and whatever else is added", () => {
    const follow = createFollower<VoiceMessage>();
    const before = [user("Hello"), answer("a0", { content: "Hello." })];
    // Nothing was said yet: no answer is the voice's.
    expect(follow.of(before)).toBeNull();
    follow.asked(before);
    expect(follow.of(before)).toBeNull();
    const mine = answer("a1", { pending: true });
    expect(follow.of([...before, asks, mine])).toEqual({ message: mine, part: 0 });
    // A question typed meanwhile has an answer of its own, which is not taken for this one.
    const done = answer("a1", { content: "At nine." });
    expect(follow.of([...before, asks, done, user("And what is on today?"), answer("a2", { content: "Nothing." })])?.message).toBe(done);
    // Asked again under the same id, after an error: the newest answer with it.
    const again = answer("a1", { content: "At nine, as said." });
    expect(follow.of([...before, asks, answer("a1", { error: "The service is down." }), asks, again])?.message).toBe(again);
    // Gone with its conversation: nothing is read in its place.
    expect(follow.of([user("Another conversation"), answer(undefined, { content: "Of last week." }), user("More"), answer(undefined, { content: "Old." })])).toBeNull();
  });

  it("is the first answer added after the words, where answers have no id", () => {
    const follow = createFollower<VoiceMessage>();
    const before = [user("Hello"), answer(undefined, { content: "Hello." })];
    follow.asked(before);
    expect(follow.of(before)).toBeNull();
    const mine = answer(undefined, { pending: true });
    expect(follow.of([...before, asks, mine])).toEqual({ message: mine, part: 0 });
    const done = answer(undefined, { content: "At nine." });
    expect(follow.of([...before, asks, done, user("More"), answer(undefined, { content: "Later." })])).toEqual({ message: done, part: 0 });
  });

  it("is the answer that waited for a yes or a no and goes on where it stood, after a press and after words", () => {
    const waits = answer("a1", { consent });
    const on = answer("a1", { pending: true });
    const end = answer("a1", { content: "At nine." });
    // A press on its card: nothing was said in between.
    const pressed = createFollower<VoiceMessage>();
    pressed.asked([]);
    expect(pressed.of([asks, on])).toEqual({ message: on, part: 0 });
    expect(pressed.of([asks, waits])).toEqual({ message: waits, part: 0 });
    expect(pressed.of([asks, on])).toEqual({ message: on, part: 1 });
    // Looked at twice, it has gone on once.
    expect(pressed.of([asks, on])).toEqual({ message: on, part: 1 });
    expect(pressed.of([asks, end])).toEqual({ message: end, part: 1 });
    // Over between two looks: it went on all the same.
    const fast = createFollower<VoiceMessage>();
    fast.asked([]);
    fast.of([asks, waits]);
    expect(fast.of([asks, end])).toEqual({ message: end, part: 1 });

    // "Yes", said: the chat adds nothing, and the answer that waited is the one to follow.
    const said = createFollower<VoiceMessage>();
    said.asked([asks, waits]);
    expect(said.of([asks, waits])).toBeNull();
    expect(said.of([asks, on])).toEqual({ message: on, part: 1 });
    expect(said.of([asks, end])).toEqual({ message: end, part: 1 });

    // Given another id to go on with, it is known by its place: after words, and after a press.
    const renamed = answer("a9", { pending: true });
    const other = createFollower<VoiceMessage>();
    other.asked([asks, waits]);
    expect(other.of([asks, renamed])).toEqual({ message: renamed, part: 1 });
    const again = createFollower<VoiceMessage>();
    again.asked([]);
    again.of([asks, waits]);
    expect(again.of([asks, renamed])).toEqual({ message: renamed, part: 1 });
    // So is one of a conversation read from the server, which has no id.
    const read = createFollower<VoiceMessage>();
    read.asked([asks, answer(undefined, { consent })]);
    const goes = answer(undefined, { pending: true });
    expect(read.of([asks, goes])).toEqual({ message: goes, part: 1 });

    // The words were another question: the answer that waited stays as it is left, and the new one is followed.
    const next = createFollower<VoiceMessage>();
    next.asked([asks, waits]);
    const left = answer("a1");
    expect(next.of([asks, left])).toBeNull();
    const fresh = answer("a2", { pending: true });
    expect(next.of([asks, left, user("Never mind. What is on today?"), fresh])).toEqual({ message: fresh, part: 0 });
  });

  it("is written anew in its place when its question is asked again after it had failed", () => {
    const again = createFollower<VoiceMessage>();
    again.asked([]);
    const failed = answer("a1", { error: "The model gave no answer." });
    expect(again.of([asks, failed])).toEqual({ message: failed, part: 0 });
    const written = answer("a1", { pending: true });
    expect(again.of([asks, written])).toEqual({ message: written, part: 1 });
    expect(again.of([asks, written])).toEqual({ message: written, part: 1 });
  });

  it("is the one that goes on with it below, when its question is asked again after it had changed something and failed", () => {
    const follow = createFollower<VoiceMessage>();
    follow.asked([]);
    const failed = answer("a1", { error: "The service is down.", answer: "c1" });
    expect(follow.of([asks, failed])).toEqual({ message: failed, part: 0 });
    // Another question, typed: that one isn't read.
    expect(follow.of([asks, failed, user("What is on today?"), answer("a5", { pending: true })])).toEqual({ message: failed, part: 0 });
    const second = answer("a2", { answerOf: "a1", pending: true });
    expect(follow.of([asks, failed, asks, second])).toEqual({ message: second, part: 1 });
    // It fails as well, and is asked once more: all of them name the first one.
    const down = answer("a2", { answerOf: "a1", error: "The service is down." });
    expect(follow.of([asks, failed, asks, down])).toEqual({ message: down, part: 1 });
    const third = answer("a3", { answerOf: "a1", pending: true });
    expect(follow.of([asks, failed, asks, down, asks, third])).toEqual({ message: third, part: 2 });
    const end = answer("a3", { answerOf: "a1", content: "At nine." });
    expect(follow.of([asks, failed, asks, down, asks, end])).toEqual({ message: end, part: 2 });
    // An answer that is whole isn't left for one that goes on with it.
    expect(follow.of([asks, failed, asks, down, asks, end, asks, answer("a4", { answerOf: "a1", pending: true })])).toEqual({ message: end, part: 2 });
  });

  it("is that of a typed question from when its card is pressed, and not one that is left for another question", () => {
    const waits = answer("a1", { consent });
    const on = answer("a9", { pending: true });
    const typed = createFollower<VoiceMessage>();
    expect(typed.of([asks, waits])).toBeNull();
    expect(typed.of([asks, on])).toEqual({ message: on, part: 1 });
    expect(typed.of([asks, on])).toEqual({ message: on, part: 1 });
    const end = answer("a9", { content: "At nine." });
    expect(typed.of([asks, end])).toEqual({ message: end, part: 1 });
    // Typed after an answer that was spoken: that one is no longer the one to follow.
    const later = createFollower<VoiceMessage>();
    later.asked([]);
    const first = answer("a0", { content: "Hello." });
    later.of([user("Hello"), first]);
    expect(later.of([user("Hello"), first, asks, waits])?.message).toBe(first);
    expect(later.of([user("Hello"), first, asks, on])).toEqual({ message: on, part: 1 });
    // Left for a question of its own, it stays where it is; and another conversation read in its place is none that goes on.
    const left = createFollower<VoiceMessage>();
    left.of([asks, waits]);
    expect(left.of([asks, answer("a1", { content: "I can look." }), user("Never mind"), answer("a2", { pending: true })])).toBeNull();
    const other = createFollower<VoiceMessage>();
    other.of([asks, waits]);
    expect(other.of([user("Last week?"), answer("b1", { content: "The dentist." })])).toBeNull();
  });
});

describe("what ends the voice", () => {
  /** A page with events and a visibility. */
  function page() {
    const window = Object.assign(new EventTarget(), { setTimeout, clearTimeout });
    const document = Object.assign(new EventTarget(), { visibilityState: "visible", body: {}, explains: false, querySelector: (selector: string) => (document.explains && selector.startsWith("[data-help-sign]") ? {} : null) });
    vi.stubGlobal("window", window);
    vi.stubGlobal("document", document);
    const press = (key: string, target: unknown, more: object = {}) => {
      const e = Object.assign(new Event("keydown", { cancelable: true }), { key, ...more });
      Object.defineProperty(e, "target", { value: target });
      const stopped = vi.spyOn(e, "stopPropagation");
      window.dispatchEvent(e);
      return { stopped: stopped.mock.calls.length > 0, prevented: e.defaultPrevented };
    };
    const show = (state: string) => {
      document.visibilityState = state;
      document.dispatchEvent(new Event("visibilitychange"));
    };
    return { window, document, press, show };
  }

  it("is Escape, a hidden tab, a page that is left and a sign-out, at once", () => {
    const { window, document, press, show } = page();
    const inside = {};
    const stop = vi.fn();
    let busy = false;
    const off = watchLeaving(stop, { busy: () => busy, within: () => ({ contains: (n: unknown) => n === inside }) as unknown as Element });
    press("a", inside);
    // Dropping a word of an input method, in the field of the chat.
    for (const how of [{ isComposing: true }, { keyCode: 229 }]) expect(press("Escape", inside, how)).toEqual({ stopped: false, prevented: false });
    // An explanation that is open behind its sign closes first, and by itself.
    document.explains = true;
    expect(press("Escape", inside)).toEqual({ stopped: false, prevented: false });
    document.explains = false;
    expect(stop).toHaveBeenCalledTimes(0);
    // The panel around it stays open; a dialog in front of it closes as well.
    expect(press("Escape", inside)).toEqual({ stopped: true, prevented: true });
    expect(press("Escape", document.body)).toEqual({ stopped: true, prevented: true });
    expect(press("Escape", {})).toEqual({ stopped: false, prevented: false });
    expect(stop).toHaveBeenCalledTimes(3);
    show("hidden");
    expect(stop).toHaveBeenCalledTimes(4);
    show("visible");
    // A phone that asks for the microphone covers the page.
    busy = true;
    show("hidden");
    expect(stop).toHaveBeenCalledTimes(4);
    window.dispatchEvent(new Event("pagehide"));
    endVoice();
    expect(stop).toHaveBeenCalledTimes(6);
    off();
    press("Escape", inside);
    show("hidden");
    window.dispatchEvent(new Event("pagehide"));
    endVoice();
    expect(stop).toHaveBeenCalledTimes(6);
  });

  it("waits a moment for a page that was covered while it asked", async () => {
    const { show } = page();
    expect(await onScreen()).toBe(true);
    show("hidden");
    const back = onScreen();
    show("visible");
    expect(await back).toBe(true);
    show("hidden");
    const gone = onScreen();
    await vi.advanceTimersByTimeAsync(1500);
    expect(await gone).toBe(false);
  });
});

describe("the screen while somebody talks with the assistant", () => {
  /** What the browser gives to keep the screen on, and how often it was let go of. */
  interface Lock {
    released: number;
    release: () => Promise<void>;
  }
  /** A browser that can keep the screen on: what it was asked, and how often each of what it gave was let go of. */
  function screen() {
    const held: Lock[] = [];
    const request = vi.fn(async (_type: string): Promise<Lock> => {
      const one: Lock = { released: 0, release: async () => void one.released++ };
      held.push(one);
      return one;
    });
    return { request, released: () => held.map((one) => one.released) };
  }

  it("is kept on where the browser can, asked for again when the page is shown again, and let go of at the end", async () => {
    const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
    vi.stubGlobal("document", page);
    const show = (state: string) => {
      page.visibilityState = state;
      page.dispatchEvent(new Event("visibilitychange"));
      return settle();
    };
    const { request, released } = screen();
    vi.stubGlobal("navigator", { userAgent: "", wakeLock: { request } });
    const letGo = keepAwake();
    await settle();
    expect(request.mock.calls).toEqual([["screen"]]);
    // A phone covers the page while it asks for the microphone: the browser takes back what it gave, and a hidden page gets nothing.
    await show("hidden");
    expect(request).toHaveBeenCalledTimes(1);
    await show("visible");
    expect([request.mock.calls.length, released()]).toEqual([2, [1, 0]]);
    letGo();
    letGo();
    await settle();
    expect(released()).toEqual([1, 1]);
    await show("visible");
    expect(request).toHaveBeenCalledTimes(2);

    // Given only after the end: let go of at once.
    let give = (_: Lock) => {};
    request.mockImplementationOnce(() => new Promise<Lock>((resolve) => (give = resolve)));
    keepAwake()();
    const late: Lock = { released: 0, release: async () => void late.released++ };
    give(late);
    await settle();
    expect(late.released).toBe(1);
    // Refused (the battery is low), a browser that throws, and one without it: the screen goes off as it would, and nothing fails.
    request.mockRejectedValueOnce(new DOMException("", "NotAllowedError"));
    keepAwake()();
    request.mockImplementationOnce(() => {
      throw new DOMException("", "NotAllowedError");
    });
    keepAwake()();
    await settle();
    vi.stubGlobal("navigator", { userAgent: "" });
    expect(() => keepAwake()()).not.toThrow();
  });
});

describe("the microphone and the speech service", () => {
  let level = 0;
  let running = true;
  let tracks: { enabled: boolean; readyState: string; stop: () => void }[];
  let recorders: { state: string }[];
  class Recorder {
    static isTypeSupported = (type: string) => type.startsWith("audio/webm");
    state = "inactive";
    ondataavailable: ((e: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    mimeType: string;
    constructor(_: unknown, options: { mimeType?: string }) {
      this.mimeType = options.mimeType ?? "";
      recorders.push(this);
    }
    start() {
      this.state = "recording";
    }
    stop() {
      this.state = "inactive";
      queueMicrotask(() => {
        this.ondataavailable?.({ data: new Blob([`recording ${recorders.indexOf(this as never) + 1}`]) });
        this.onstop?.();
      });
    }
  }
  const context = () =>
    ({
      state: running ? "running" : "suspended",
      resume: async () => {},
      createMediaStreamSource: () => ({ connect: () => {}, disconnect: () => {} }),
      createAnalyser: () => ({ fftSize: 0, getFloatTimeDomainData: (into: Float32Array) => into.fill(level) }),
    }) as unknown as AudioContext;
  const allow = (getUserMedia: () => Promise<unknown>, secure = true) => {
    vi.stubGlobal("window", Object.assign(new EventTarget(), { isSecureContext: secure, setInterval, clearInterval, setTimeout, clearTimeout }));
    vi.stubGlobal("navigator", { userAgent: "", ...(secure ? { mediaDevices: { getUserMedia } } : {}) });
    vi.stubGlobal("MediaRecorder", Recorder);
  };
  beforeEach(() => {
    level = 0.001;
    running = true;
    recorders = [];
    tracks = [{ enabled: true, readyState: "live", stop: vi.fn() }];
    allow(async () => ({ getTracks: () => tracks, getAudioTracks: () => tracks }));
  });

  it("records one turn until the pause, without the silence before it, and hears nothing between two", async () => {
    const sent: Blob[] = [];
    const ear = recorderEar({ context, seconds: 60, transcribe: async (recording) => (sent.push(recording), "Hello") });
    await ear.open();
    expect(tracks[0]!.enabled).toBe(false);
    const seen: string[] = [];
    const turn = ear.listen({ speech: () => seen.push("speech"), over: () => seen.push("over") });
    expect(tracks[0]!.enabled).toBe(true);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(sent).toHaveLength(0);
    level = 0.2;
    await vi.advanceTimersByTimeAsync(1000);
    level = 0.001;
    await vi.advanceTimersByTimeAsync(2000);
    expect(await turn.text).toBe("Hello");
    expect(seen).toEqual(["speech", "over"]);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.type).toBe("audio/webm");
    // The third recorder: the two before it held only silence.
    expect(await sent[0]!.text()).toBe("recording 3");
    expect(tracks[0]!.enabled).toBe(false);
    ear.close();
    expect(tracks[0]!.stop).toHaveBeenCalled();
  });

  it("has the first word from its beginning, also when the recording has just been begun anew", async () => {
    const sent: Blob[] = [];
    const ear = recorderEar({ context, seconds: 60, transcribe: async (recording) => (sent.push(recording), "Write it down") });
    await ear.open();
    /** They begin to speak so long after it was to begin anew for the first time, loudly or not. */
    const says = async (after: number, loud: number, press = false) => {
      const first = recorders.length + 1;
      const turn = ear.listen({});
      await vi.advanceTimersByTimeAsync(8000 + after);
      level = loud;
      await vi.advanceTimersByTimeAsync(press ? 200 : 1000);
      if (press) turn.finish();
      level = 0.001;
      await vi.advanceTimersByTimeAsync(2000);
      await turn.text;
      expect(recorders.every((r) => r.state === "inactive")).toBe(true);
      return Number(/\d+/.exec(await sent.pop()!.text())![0]) - first;
    };
    // Just before, just after, and when a soft "sch" may have come before it: the recording that has all of it is sent.
    expect([await says(-60, 0.2), await says(20, 0.2), await says(300, 0.2)]).toEqual([0, 0, 0]);
    expect(await says(700, 0.2)).toBe(1);
    // A soft voice, sent by a press.
    expect(await says(20, 0.008, true)).toBe(0);
    ear.close();
  });

  it("ends a turn after a minute, and sends no silence when the person ends it", async () => {
    const transcribe = vi.fn(async () => "Words");
    const ear = recorderEar({ context, seconds: 60, transcribe });
    await ear.open();
    level = 0.2;
    const long = ear.listen({});
    await vi.advanceTimersByTimeAsync(60_100);
    expect(await long.text).toBe("Words");
    level = 0.001;
    const quiet = ear.listen({});
    await vi.advanceTimersByTimeAsync(1000);
    quiet.finish();
    expect(await quiet.text).toBe("");
    expect(transcribe).toHaveBeenCalledTimes(1);
    // A soft voice that was not told from the room is sent when they press.
    level = 0.008;
    const soft = ear.listen({});
    await vi.advanceTimersByTimeAsync(1000);
    soft.finish();
    expect(await soft.text).toBe("Words");
    // A page without sound can't tell how loud it is: what was recorded is kept until they press.
    running = false;
    level = 0;
    const deaf = ear.listen({});
    const from = recorders.length;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(recorders).toHaveLength(from);
    deaf.finish();
    expect(await deaf.text).toBe("Words");
    ear.close();
  });

  it("gives up a turn nobody speaks in, and once let go of asks for the microphone again", async () => {
    const transcribe = vi.fn(async () => "Words");
    const ear = recorderEar({ context, seconds: 60, transcribe });
    await ear.open();
    const silent = ear.listen({});
    const ended = vi.fn();
    silent.text.catch(ended);
    await vi.advanceTimersByTimeAsync(IDLE_MS - 100);
    expect(ended).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(ended).toHaveBeenCalledWith(expect.objectContaining({ trouble: "idle", message: expect.stringContaining("turned off") }));
    expect(tracks[0]!.enabled).toBe(false);
    expect(recorders.every((r) => r.state === "inactive")).toBe(true);
    expect(transcribe).not.toHaveBeenCalled();

    const first = tracks[0]!;
    ear.rest();
    expect(first.stop).toHaveBeenCalled();
    tracks = [{ enabled: true, readyState: "live", stop: vi.fn() }];
    await ear.open();
    level = 0.2;
    const again = ear.listen({});
    await vi.advanceTimersByTimeAsync(1000);
    again.finish();
    expect(await again.text).toBe("Words");
    ear.close();
    expect(tracks[0]!.stop).toHaveBeenCalled();
  });

  /** The voice command beside a field, with all it tells. */
  async function command(over: object = {}) {
    const doc = new FakeDocument();
    vi.stubGlobal("document", Object.assign(doc, { visibilityState: "visible", addEventListener: () => {}, removeEventListener: () => {} }));
    Object.assign(globalThis.window, { document: doc, AudioContext: function () { return Object.assign(context(), { close: async () => {} }); } });
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const { createRoot } = await import("react-dom/client");
    const box = doc.body.appendChild(doc.createElement("div"));
    const root = createRoot(box as unknown as Element);
    const seen = { value: "", problems: [] as (string | null)[], states: [] as CommandState[], levels: [] as number[], ending: [] as (number | null)[], said: 0 };
    const request = vi.fn(async (..._: unknown[]): Promise<Response> => new Response(JSON.stringify({ text: "Move the dentist to Friday" })));
    const draw = () =>
      root.render(
        React.createElement(DictateButton, {
          voice: { listen: "service", speak: "device", host: "speech.example.org", seconds: 60 },
          request,
          describe: (e) => (e as Error).message,
          value: seen.value,
          onChange: (value) => {
            seen.value = value;
            draw();
          },
          onProblem: (problem) => seen.problems.push(problem),
          onState: (state) => seen.states.push(state),
          onEnding: (seconds) => seen.ending.push(seconds),
          onLevel: (value) => seen.levels.push(value),
          onSaid: () => seen.said++,
          ...over,
        }),
      );
    await act(async () => draw());
    const button = () => box.querySelector("[data-voice-dictate]")!;
    const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
    /** What a finger or a mouse does, and then its click. */
    const finger = {
      down: () => act(async () => void (propsOf(button()).onPointerDown({ button: 0, pointerId: 1, currentTarget: {} }), await settle())),
      up: () => act(async () => void (propsOf(button()).onPointerUp({}), pressNode(button()), await settle())),
    };
    const state = () => button().getAttribute("data-voice-dictate");
    const discard = () => box.querySelector("[data-voice-discard]");
    /** A press, as with a mouse: down, up and its click. */
    const press = async () => (await finger.down(), await finger.up());
    /** Somebody speaks for so long, and is silent again. */
    const speak = async (ms: number) => {
      level = 0.2;
      await pass(ms);
      level = 0.001;
    };
    const write = (value: string) => act(async () => void ((seen.value = value), draw()));
    return { doc, seen, request, button, discard, pass, finger, press, speak, write, state, leave: () => act(async () => root.unmount()) };
  }
  /** What the speech service understands of each recording, one after the other. */
  const understands = (c: Awaited<ReturnType<typeof command>>, ...texts: (string | Promise<string> | Error)[]) =>
    c.request.mockImplementation(async () => {
      const next = await texts.shift();
      if (next instanceof Error) throw next;
      return new Response(JSON.stringify({ text: next ?? "" }));
    });

  it("pressed once hears a command, pressed again puts it in the field to be looked over, and sends nothing", async () => {
    const c = await command();
    expect([c.button().getAttribute("aria-label"), c.discard()]).toEqual(["Voice command", null]);
    await c.finger.down();
    await c.pass(80);
    await c.finger.up();
    // The click that ends the first press doesn't end the command.
    expect([c.state(), c.button().getAttribute("aria-label"), c.discard()!.getAttribute("aria-label")]).toEqual(["on", "Done", "Discard"]);
    level = 0.2;
    await c.pass(1000);
    expect(Math.max(...c.seen.levels)).toBeGreaterThan(0.5);
    await c.finger.down();
    await c.finger.up();
    await c.pass(10);
    expect(c.state()).toBe("off");
    expect(c.seen.value).toBe("Move the dentist to Friday");
    expect(c.seen.states).toEqual(["starting", "on", "writing", "off"]);
    expect(c.seen.said).toBe(1);
    expect(c.request.mock.calls.map((call) => call[0])).toEqual(["/voice/text?lang=en"]);
    expect(tracks[0]!.stop).toHaveBeenCalled();

    // More with another press, by the keyboard: its click comes without a finger. One slid off the button before, without a click.
    level = 0.001;
    await c.finger.down();
    await act(async () => void (propsOf(c.button()).onPointerUp({}), await settle()));
    await act(async () => void globalThis.window.dispatchEvent(Object.assign(new Event("keydown"), { key: "Escape" })));
    expect(c.state()).toBe("off");
    await c.pass(1000);
    await act(async () => void (pressNode(c.button(), 0), await settle()));
    expect(c.state()).toBe("on");
    level = 0.2;
    await c.pass(500);
    await act(async () => void (pressNode(c.button(), 0), await settle()));
    await c.pass(10);
    expect(c.seen.value).toBe("Move the dentist to Friday Move the dentist to Friday");
    expect(c.seen.problems).toEqual([null, null, null]);
    await c.leave();
  });

  it("goes on over a pause for thought, writes meanwhile what was said, and ends only after half a minute without a word", async () => {
    const c = await command();
    // Nobody touches the screen while they think: it stays on, as a phone that turns it off hides the page.
    const release = vi.fn(async () => {});
    Object.assign(navigator, { wakeLock: { request: async () => ({ release }) } });
    understands(c, "Move the dentist to Friday.", "And call Anna.");
    await c.press();
    await c.speak(2000);
    await c.pass(10_000);
    // What was said stands there while the person thinks, and nothing counts down yet.
    expect([c.state(), c.seen.value, c.request.mock.calls.length, c.seen.ending]).toEqual(["on", "Move the dentist to Friday.", 1, []]);
    await c.speak(1500);
    await c.pass(21_000);
    expect([c.state(), c.seen.value, c.seen.ending]).toEqual(["on", "Move the dentist to Friday. And call Anna.", [10]]);
    await c.pass(3000);
    expect(c.seen.ending).toEqual([10, 9, 8, 7]);
    // Speaking ends the countdown.
    understands(c, "Before noon.");
    await c.speak(1000);
    expect(c.seen.ending.slice(4)).toEqual([null]);
    await c.pass(COMMAND_PAUSE - 1000);
    expect([c.state(), release.mock.calls.length]).toEqual(["on", 0]);
    await c.pass(2000);
    expect(release).toHaveBeenCalledTimes(1);
    expect([c.state(), c.seen.said, c.seen.value]).toEqual(["off", 1, "Move the dentist to Friday. And call Anna. Before noon."]);
    // Three recordings with words, and not one with nothing but silence.
    expect([c.request.mock.calls.length, c.seen.ending.at(-1), c.seen.problems]).toEqual([3, null, [null]]);
    expect(tracks[0]!.stop).toHaveBeenCalled();
    await c.leave();
  });

  it("is done at a press, and discarded at another one: the field is then as it was, but for what was typed since", async () => {
    const c = await command();
    await c.write("Ask Alex:");
    understands(c, "when is the move", "and who helps");
    await c.press();
    await c.speak(1000);
    await c.pass(5000);
    expect(c.seen.value).toBe("Ask Alex: when is the move");
    await c.speak(1000);
    await act(async () => void (c.discard()!.focus(), pressNode(c.discard()!), await settle()));
    // The one that was just recorded is sent nowhere.
    expect([c.state(), c.seen.value, c.seen.said, c.request.mock.calls.length, c.discard(), c.doc.activeElement === c.button()]).toEqual(["off", "Ask Alex:", 0, 1, null, true]);
    await c.pass(5000);
    expect(c.seen.value).toBe("Ask Alex:");
    // Typed meanwhile: that is the person's own, and stays.
    understands(c, "when is the move", "and who helps");
    await c.press();
    await c.speak(1000);
    await c.pass(5000);
    await c.write("Please ask Alex: when is the move");
    await c.speak(1000);
    await c.pass(5000);
    expect(c.seen.value).toBe("Please ask Alex: when is the move and who helps");
    await act(async () => void (pressNode(c.discard()!), await settle()));
    expect(c.seen.value).toBe("Please ask Alex: when is the move");
    // Another language on the way is still the same command.
    await c.write("Ask Alex:");
    understands(c, "when is the move");
    await c.press();
    await c.speak(1000);
    await c.pass(5000);
    microphone(["en"]);
    await act(async () => void (setVoiceLanguage("fr"), await settle()));
    await act(async () => void (pressNode(c.discard()!), await settle()));
    expect([c.state(), c.seen.value]).toEqual(["off", "Ask Alex:"]);
    await c.leave();
  });

  it("sends a long recording in parts, each once somebody breathes, and writes them in their order whichever is understood last", async () => {
    const c = await command();
    let second = (_: string) => {};
    understands(c, "One.", new Promise<string>((resolve) => (second = resolve)), "Three.", "Four.");
    await c.press();
    // Not cut before it is long enough.
    await c.speak(20_000);
    await c.pass(1000);
    await c.speak(7000);
    await c.pass(1000);
    expect(c.request).toHaveBeenCalledTimes(0);
    await c.speak(2000);
    await c.pass(1000);
    expect([c.request.mock.calls.length, c.seen.value]).toEqual([1, "One."]);
    // Who doesn't breathe is cut off before it is too long for the server.
    await c.speak(51_000);
    expect(c.request).toHaveBeenCalledTimes(2);
    await c.pass(4000);
    expect([c.request.mock.calls.length, c.seen.value]).toEqual([3, "One."]);
    await c.speak(1000);
    await c.press();
    await c.pass(10);
    expect([c.state(), c.request.mock.calls.length, c.seen.value]).toEqual(["writing", 4, "One."]);
    await act(async () => void (second("Two."), await settle()));
    expect([c.state(), c.seen.value, c.seen.said]).toEqual(["off", "One. Two. Three. Four.", 1]);
    // Each part is a recording of its own.
    const sent = await Promise.all(c.request.mock.calls.map((call) => ((call[1] as { body: Blob }).body).text()));
    expect(new Set(sent).size).toBe(4);
    await c.leave();
  });

  it("tries a part that failed once more, then says where it is missing, and keeps the others", async () => {
    const c = await command();
    const away = new Error("The speech service can't be reached.");
    understands(c, "One.", away, "Two.", away, away, "Four.");
    await c.press();
    for (let i = 0; i < 2; i++) {
      await c.speak(1000);
      await c.pass(5000);
    }
    expect([c.seen.value, c.seen.problems]).toEqual(["One. Two.", [null]]);
    for (let i = 0; i < 2; i++) {
      await c.speak(1000);
      await c.pass(5000);
    }
    expect([c.state(), c.seen.value, c.seen.problems.slice(1)]).toEqual(["on", "One. Two. … Four.", ["Part of what you said is missing where you see “…”. The speech service can't be reached."]]);
    await c.press();
    await c.pass(10);
    expect([c.state(), c.seen.value, c.seen.problems.length]).toEqual(["off", "One. Two. … Four.", 2]);
    // Nothing of it understood: that is all there is to say.
    await c.write("");
    understands(c, away, away);
    await c.press();
    await c.speak(1000);
    await c.press();
    await c.pass(2000);
    expect([c.state(), c.seen.value, c.seen.problems.at(-1), c.seen.said]).toEqual(["off", "", away.message, 1]);
    // Without a connection it ends: nothing more of it would be understood.
    understands(c, "One.", away, away);
    await c.press();
    await c.speak(1000);
    await c.pass(5000);
    Object.assign(navigator, { onLine: false });
    await c.speak(1000);
    await c.pass(5000);
    expect([c.state(), c.seen.value, c.seen.said]).toEqual(["off", "One. …", 2]);
    await c.leave();
  });

  it("keeps a part that the service takes only in a while, says so, and has something else listen where it takes none", async () => {
    const own = { listen: "service", speak: "device", host: "command.example", seconds: 60, own: true } as const;
    const c = await command({ voice: own });
    const minute = Object.assign(new Error("Too many."), { details: { kind: "rate_limited", device: true, retryAfter: 20 } });
    understands(c, minute, "One.");
    await c.press();
    await c.speak(1000);
    await c.press();
    await c.pass(1000);
    expect([c.state(), c.seen.problems.at(-1)]).toEqual(["writing", "The speech service needs a short break. What you said is kept and sent again in 20 s."]);
    await c.pass(20_000);
    expect([c.state(), c.seen.value, c.seen.problems.at(-1)]).toEqual(["off", "One.", null]);

    vi.stubGlobal("localStorage", { getItem: (key: string) => (key === "whispmind-voice-told" ? '[""]' : null), setItem: () => {} });
    Object.assign(globalThis.window, { webkitSpeechRecognition: class { start() {} abort() {} stop() {} } });
    const gone = Object.assign(new Error("None answers."), { details: { kind: "down", device: true } });
    understands(c, gone, gone);
    await c.press();
    await c.speak(1000);
    await c.press();
    await c.pass(2000);
    const instead = "The speech service doesn't answer just now. Until it does, your browser listens, in one language only: English.";
    expect([c.state(), c.seen.problems.at(-1)]).toEqual(["off", `${instead} Please say that once more.`]);
    // The next one is heard by the browser, and nothing of it goes to the service. That was said.
    const before = c.request.mock.calls.length;
    await c.press();
    expect([c.state(), c.seen.problems.at(-1), c.request.mock.calls.length]).toEqual(["on", null, before]);
    await c.leave();
  });

  it("ends when the tab is hidden, and still writes what was said until then", async () => {
    const c = await command();
    const page = c.doc as unknown as { visibilityState: string; addEventListener: (what: string, on: () => void) => void };
    let hides = () => {};
    page.addEventListener = (what, on) => void (what === "visibilitychange" && (hides = on));
    let give = (_: string) => {};
    understands(c, "One.", new Promise<string>((resolve) => (give = resolve)));
    await c.press();
    await c.speak(1000);
    await c.pass(5000);
    await c.speak(1000);
    page.visibilityState = "hidden";
    await act(async () => void (hides(), await settle()));
    expect(tracks[0]!.stop).toHaveBeenCalled();
    expect(c.state()).toBe("writing");
    await act(async () => void (give("Two."), await settle()));
    expect([c.state(), c.seen.value]).toEqual(["off", "One. Two."]);
    // Nothing was said: nothing is sent, and nothing is said about it.
    page.visibilityState = "visible";
    await c.press();
    await c.pass(1000);
    page.visibilityState = "hidden";
    await act(async () => void (hides(), await settle()));
    expect([c.state(), c.request.mock.calls.length, c.seen.problems.at(-1)]).toEqual(["off", 2, null]);
    await c.leave();
  });

  it("ends after a quarter of an hour, and says so", async () => {
    const c = await command();
    await c.press();
    for (let at = 0; at < COMMAND_MOST - 60_000; at += 20_000) {
      await c.speak(5000);
      await c.pass(15_000);
    }
    expect(c.state()).toBe("on");
    for (let i = 0; i < 4; i++) {
      await c.speak(5000);
      await c.pass(15_000);
    }
    expect([c.state(), c.seen.problems.at(-1), c.seen.said]).toEqual(["off", "A voice command lasts 15 minutes at most, so the microphone was turned off.", 1]);
    await c.leave();
  });

  it("goes on where the page can't tell speech from silence, until the person is done", async () => {
    const c = await command();
    running = false;
    level = 0;
    await c.press();
    await c.pass(120_000);
    expect([c.state(), c.request.mock.calls.length, c.seen.ending]).toEqual(["on", 2, []]);
    await c.press();
    await c.pass(10);
    expect([c.state(), c.request.mock.calls.length]).toEqual(["off", 3]);
    await c.leave();
  });

  it("hears for as long as the button is held, over every pause, and ends when it is let go of", async () => {
    const c = await command();
    await c.finger.down();
    level = 0.2;
    understands(c, "Move the dentist", "to Friday");
    await c.speak(500);
    await c.pass(2 * COMMAND_PAUSE);
    // The hand says when it is over: nothing counts down.
    expect([c.state(), c.seen.ending]).toEqual(["on", []]);
    await c.speak(500);
    await c.finger.up();
    await c.pass(10);
    expect(c.state()).toBe("off");
    expect(c.seen.value).toBe("Move the dentist to Friday");
    expect(c.request).toHaveBeenCalledTimes(2);

    // Let go of while the browser still asked for the microphone: it goes on as if pressed once.
    let give = () => {};
    allow(() => new Promise((resolve) => (give = () => resolve({ getTracks: () => tracks, getAudioTracks: () => tracks }))));
    Object.assign(globalThis.window, { AudioContext: function () { return Object.assign(context(), { close: async () => {} }); } });
    await c.finger.down();
    await c.pass(HOLD_MS + 100);
    await c.finger.up();
    expect(c.state()).toBe("starting");
    await act(async () => void (give(), await settle()));
    expect(c.state()).toBe("on");
    await c.leave();
    // Its button is gone: so is the microphone.
    expect(tracks[0]!.stop).toHaveBeenCalledTimes(2);
  });

  it("says that nothing was understood, and why it ended when nothing was said for long", async () => {
    const c = await command();
    await c.finger.down();
    await c.finger.up();
    await c.pass(1000);
    await c.finger.down();
    await c.finger.up();
    expect(c.seen.problems).toEqual([null, "Nothing was understood. Press the microphone and speak again."]);
    await c.finger.down();
    await c.finger.up();
    expect(c.state()).toBe("on");
    await c.pass(COMMAND_PAUSE - 1000);
    expect([c.state(), c.seen.ending.at(-1)]).toEqual(["on", 1]);
    await c.pass(1100);
    expect(c.state()).toBe("off");
    expect(c.seen.problems.slice(2)).toEqual([null, expect.stringContaining("turned off")]);
    expect(c.seen.said).toBe(0);
    expect(c.request).not.toHaveBeenCalled();
    await c.leave();
  });

  it("says above the field to speak now, with the level, and afterwards to look the text over", () => {
    const line = (state: CommandState, said = false, listen: "service" | "browser" = "service", ending: number | null = null) =>
      renderToStaticMarkup(React.createElement(CommandLine, { voice: { listen, speak: "device", host: null, seconds: 60 }, state, ending, said, meter: null }));
    expect(line("on")).toMatch(/role="status".*Speak now.*data-voice-level/);
    // The browser's own recognition doesn't tell how loud it is: no bar that never moves.
    expect(line("on", false, "browser")).not.toContain("data-voice-level");
    // As nobody speaks: the seconds are seen, and a screen reader says it once and not each second.
    expect(line("on", false, "service", 7)).toMatch(/<span class="sr-only">Ends in 10 s<\/span><span aria-hidden="true"[^>]*>Ends in 7 s<\/span>/);
    expect(line("on", false, "service", 7)).not.toContain("Speak now");
    expect(line("writing")).toContain("Turning it into text");
    expect(line("off", true)).toContain("Look the text over, then press Send.");
    // The line is there for screen readers before anything comes into it.
    expect(line("off")).toBe('<p role="status" data-voice-says="off"></p>');
    // Beside it, and not in the line that is read out as it changes: the language that is listened in, to be changed there.
    expect(line("on")).toMatch(/<\/p><label data-voice-language="en"[^>]*>Listening in:<select/);
    expect(line("off", true)).toMatch(/data-voice-language="en".*<option value="de">Deutsch<\/option>/);
    speaks(["de-DE"]);
    expect(line("starting")).toMatch(/data-voice-language="de".*<option value="de" selected="">Deutsch<\/option>/);
  });

  /** The microphone of a device that speaks these languages first. */
  const microphone = (languages: string[], kept: Record<string, string> = {}) =>
    speaks(languages, { mediaDevices: { getUserMedia: async () => ({ getTracks: () => tracks, getAudioTracks: () => tracks }) } }, kept);

  it("sends a recording with the language spoken, which need not be that of the interface", async () => {
    const kept = microphone(["de-DE", "en-US"]);
    Object.assign(globalThis.window, { AudioContext: function () { return Object.assign(context(), { close: async () => {} }); } });
    const request = vi.fn<VoiceRequest>(async () => Response.json({ text: "Was ist noch offen?" }));
    const voice: VoiceInfo = { listen: "service", speak: "device", host: "speech.example.org", seconds: 60 };
    const said = async () => {
      const ear = makeEar(voice, request);
      await ear.open();
      level = 0.2;
      const turn = ear.listen({});
      await vi.advanceTimersByTimeAsync(500);
      turn.finish();
      const text = await turn.text;
      ear.close();
      return text;
    };
    expect(await said()).toBe("Was ist noch offen?");
    // Chosen here: that one, whatever the device says first.
    setVoiceLanguage("it");
    await said();
    // Something else got into what the browser keeps: it is not handed on.
    kept[CHOSEN] = "../admin";
    await said();
    expect(request.mock.calls.map(([path]) => path)).toEqual(["/voice/text?lang=de", "/voice/text?lang=it", "/voice/text?lang=de"]);
    sleepSound();
  });

  /** A refusal of the server, with what it says of it. */
  const refusal = (details: object) => Object.assign(new Error("None of the models answers."), { details });
  /** One turn of an ear: somebody speaks for half a second and is done. */
  const oneTurn = async (ear: ReturnType<typeof makeEar>) => {
    await ear.open();
    level = 0.2;
    const turn = ear.listen({});
    await vi.advanceTimersByTimeAsync(500);
    turn.finish();
    await vi.advanceTimersByTimeAsync(10);
    level = 0.001;
    return turn;
  };
  /** The page's sound, for the ear of the speech service. */
  const withSound = () => Object.assign(globalThis.window, { AudioContext: function () { return Object.assign(context(), { close: async () => {} }); } });

  it("leaves the language to the service with \"Automatic\", and goes on in the one it names", async () => {
    microphone(["de-DE", "tr"]);
    withSound();
    setVoiceLanguage(AUTO);
    const heard = [{ text: "Bugün ne var?", language: "tr" }, { text: "Hm." }, { text: "Goed zo", language: "other" }];
    const request = vi.fn<VoiceRequest>(async () => Response.json(heard.shift()));
    const voice: VoiceInfo = { listen: "service", speak: "device", host: "auto.example", seconds: 60, auto: true };
    const told: string[] = [];
    const ear = makeEar(voice, request, { onLanguage: (language) => told.push(language) });
    for (const text of ["Bugün ne var?", "Hm.", "Goed zo"]) expect(await (await oneTurn(ear)).text).toBe(text);
    ear.close();
    // Unsure, it is the one of before; one that the app doesn't speak changes nothing.
    expect([told, voiceLanguage()]).toEqual([["tr", "tr", "other"], "tr"]);
    expect(request.mock.calls.map(([path]) => path)).toEqual(Array(3).fill("/voice/text?lang=auto"));
    // A server that can't find it out is told the language of before.
    request.mockResolvedValue(Response.json({ text: "Merhaba" }));
    const older = makeEar({ ...voice, auto: undefined }, request);
    await (await oneTurn(older)).text;
    older.close();
    expect(request.mock.lastCall![0]).toBe("/voice/text?lang=tr");
    sleepSound();
  });

  it("keeps a recording that the service can't take for a minute, and sends the same one again", async () => {
    microphone(["en"]);
    withSound();
    const answers: (() => Response)[] = [() => { throw refusal({ kind: "rate_limited", device: true, retryAfter: 40 }); }, () => Response.json({ text: "What is left?" })];
    const sent: unknown[] = [];
    const request: VoiceRequest = async (_, { body }) => (sent.push(body), answers.shift()!());
    const waits: (number | null)[] = [];
    const ear = makeEar({ listen: "service", speak: "device", host: "minute.example", seconds: 60 }, request, { onWait: (seconds) => waits.push(seconds) });
    const turn = await oneTurn(ear);
    await vi.advanceTimersByTimeAsync(39_000);
    expect([sent.length, waits]).toEqual([1, [40]]);
    await vi.advanceTimersByTimeAsync(1100);
    expect([await turn.text, sent.length, sent[1] === sent[0], waits]).toEqual(["What is left?", 2, true, [40, null]]);
    // Dropped meanwhile, it is sent nowhere.
    answers.push(() => { throw refusal({ kind: "rate_limited", device: true, retryAfter: 40 }); });
    const dropped = await oneTurn(ear);
    dropped.drop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect([sent.length, waits]).toEqual([3, [40, null, 40]]);
    ear.close();
    sleepSound();
  });

  it("begins a command anew when another language is chosen while it is spoken, with an ear for that one", async () => {
    const kept = microphone(["de-DE"]);
    const c = await command();
    await c.finger.down();
    await c.finger.up();
    level = 0.2;
    await c.pass(500);
    await act(async () => void (setVoiceLanguage("fr"), await settle()));
    await c.pass(10);
    // What the first ear heard is dropped with it: it was heard in another language.
    expect([c.state(), kept[CHOSEN], c.request.mock.calls.length]).toEqual(["on", "fr", 0]);
    expect(tracks[0]!.stop).toHaveBeenCalledTimes(1);
    await c.pass(500);
    await c.finger.down();
    await c.finger.up();
    await c.pass(10);
    expect(c.request.mock.calls.map((call) => call[0])).toEqual(["/voice/text?lang=fr"]);
    expect(c.seen.states).toEqual(["starting", "on", "off", "starting", "on", "writing", "off"]);
    // Chosen again as it is, nothing begins anew.
    await c.finger.down();
    await c.finger.up();
    await act(async () => void (setVoiceLanguage("fr"), await settle()));
    expect(c.seen.states.slice(7)).toEqual(["starting", "on"]);
    await c.leave();
  });

  /** A page to draw the voice chat on. */
  const page = () => {
    const doc = new FakeDocument();
    vi.stubGlobal("document", Object.assign(doc, { visibilityState: "visible", addEventListener: () => {}, removeEventListener: () => {} }));
    Object.assign(globalThis.window, { document: doc, AudioContext: function () { return Object.assign(context(), { close: async () => {} }); } });
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    return doc;
  };

  /**
   * A voice chat on a page, with a conversation that the test writes by hand as the chat would, and a voice of the device
   * whose sentences are in `spoken`. `c.onAsk` is what the chat does with what was said.
   */
  /** What is still drawn when a test ends, also when it failed: taken away, so that nothing of it goes on in the next one. */
  const drawn: (() => Promise<void>)[] = [];
  afterEach(async () => {
    for (const leave of drawn.splice(0)) await leave();
  });

  async function talk(over: Partial<React.ComponentProps<typeof VoiceChat>> = {}) {
    const doc = page();
    const spoken: string[] = [];
    vi.stubGlobal("SpeechSynthesisUtterance", class {
      onend: (() => void) | null = null;
      constructor(public text: string) {}
    });
    Object.assign(globalThis.window, {
      speechSynthesis: {
        getVoices: () => [{ lang: "en-US", localService: true, default: true }],
        // Each sentence is over at once, or (`c.slow`) when the test says so, with `c.read()`.
        speak: (u: { text: string; onend: (() => void) | null }) => void (u.text && (spoken.push(u.text), c.slow ? (c.read = () => u.onend?.()) : setTimeout(() => u.onend?.()))),
        cancel: () => void c.cancelled++,
      },
    });
    const { createRoot } = await import("react-dom/client");
    const box = doc.body.appendChild(doc.createElement("div"));
    const root = createRoot(box as unknown as Element);
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    const c = { messages: [] as VoiceMessage[], words: "", language: "", asked: [] as string[], stopped: 0, cancelled: 0, slow: false, read: () => {}, left: [] as string[], onAsk: (_question: string): boolean | Promise<boolean> => true };
    const draw = () =>
      act(async () => {
        const chat = React.createElement(VoiceChat, {
          voice: { listen: "service", speak: "device", host: null, seconds: 60 },
          request: async () => Response.json({ text: c.words }),
          describe: (e) => (e as Error).message,
          messages: c.messages,
          onAsk: async (question, early, language) => (c.asked.push(question + (early ? " (said before)" : "")), (c.language = language), c.onAsk(question)),
          onLeft: (words) => void c.left.push(words),
          onStop: () => void c.stopped++,
          onEnd: () => {},
          ...over,
        });
        root.render(React.createElement(QueryClientProvider, { client }, chat));
        await settle();
      });
    await draw();
    const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
    let left = false;
    const leave = async () => {
      if (left) return;
      left = true;
      await act(async () => root.unmount());
      client.clear();
    };
    drawn.push(leave);
    const large = () => box.querySelector("[data-voice-press]")!;
    return {
      c,
      box,
      client,
      spoken,
      pass,
      large,
      state: () => box.querySelector("[data-voice-chat]")!.getAttribute("data-voice-chat"),
      /** Says these words, and ends the turn with the large button. */
      async say(words: string) {
        c.words = words;
        level = 0.2;
        await pass(500);
        await act(async () => void (pressNode(large()), await vi.advanceTimersByTimeAsync(10)));
        level = 0.001;
        await draw();
      },
      /** The conversation as it is now. */
      async shows(messages: VoiceMessage[]) {
        c.messages = messages;
        await draw();
        await pass(100);
      },
      leave,
    };
  }

  const asks: VoiceMessage = { role: "user", content: "When does the pool open?" };
  const consent = { kind: "web", host: "search.example.org", queries: ["swimming pool opening hours"], pages: [], of: "a1" };
  const question = "Shall I search the web for «swimming pool opening hours»? Say yes or no. Yes counts for this conversation.";
  /** The answer to that question, as the chat has it at one moment. */
  const pool = (over: Partial<VoiceMessage>): VoiceMessage => ({ role: "assistant", askId: "a1", content: "", ...over });

  it("asks for the yes aloud when an answer stops to look on the web, takes what is said for it, and reads the answer that goes on", async () => {
    const v = await talk();
    const hint = () => v.box.querySelector("[data-voice-hint]")!.textContent;
    // What the chat does with words: a question gets an answer of its own, and a yes lets the answer that waits go on.
    v.c.onAsk = (said) => ((v.c.messages = said.startsWith("Yes") ? [asks, pool({ pending: true })] : [{ role: "user", content: said }, pool({ pending: true })]), true);
    await v.say("When does the pool open?");
    expect([v.c.asked, v.state(), v.large().getAttribute("aria-label")]).toEqual([["When does the pool open?"], "thinking", "Talk"]);
    // The answer stops, with a sentence of its own that is not read: the voice asks what the card asks.
    v.c.slow = true;
    await v.shows([asks, pool({ content: "I can look that up for you.", consent })]);
    expect([v.spoken, v.state(), v.large().getAttribute("aria-label")]).toEqual([[question], "speaking", "Talk"]);
    await act(async () => void (v.c.read(), await settle()));
    // Then it listens, and says for what.
    expect([v.state(), hint(), v.large().getAttribute("aria-label")]).toEqual(["listening", "Say yes or no.", "Send now"]);
    v.c.slow = false;
    await v.say("Yes, please do that");
    // No question was added: the same answer goes on, and is read from its beginning.
    expect([v.c.asked, v.c.messages.length]).toEqual([["When does the pool open?", "Yes, please do that"], 2]);
    await v.pass(100);
    expect([v.spoken.slice(1), v.state()]).toEqual([[], "thinking"]);
    await v.shows([asks, pool({ pending: true, activity: [{ kind: "web", state: "running" }] })]);
    await v.shows([asks, pool({ content: "The pool opens at nine. It closes at eight.", activity: [{ kind: "web", state: "done" }] })]);
    expect(v.spoken.slice(1)).toEqual(["Okay.", "I'm looking it up on the web.", "The pool opens at nine.", "It closes at eight."]);
    expect([v.state(), hint()]).toEqual(["listening", "Say something. To send it, pause or turn the microphone off."]);
    await v.leave();
  });

  it("waits with words that may be taken back until it is known what became of the changes, and with no others", async () => {
    const v = await talk();
    // Each question has an answer of its own.
    let n = 0;
    const answers = (over: Partial<VoiceMessage>) => pool({ askId: `q${n}`, ...over });
    v.c.onAsk = (said) => (n++, (v.c.messages = [{ role: "user", content: said }, answers({ pending: true })]), true);
    const words = "I tick off the apples. You can close the card before.";
    await v.say("Tick off the apples");
    // Nothing speaks against it: what is to change is read while the changes are being written.
    await v.shows([asks, answers({ pending: true, written: true, changing: true, content: words })]);
    expect(v.spoken).toEqual(["I tick off the apples.", "You can close the card before."]);
    await v.shows([asks, answers({ written: true, content: words, changes: [] })]);
    v.spoken.length = 0;

    // They may come to nothing, and they do: only what the app says is heard.
    await v.say("Tick off the apples");
    await v.shows([asks, answers({ pending: true, written: true, changing: true, unsure: true, content: words })]);
    expect(v.spoken).toEqual([]);
    await v.shows([asks, answers({ pending: true, written: true, unsure: true, content: "" })]);
    await v.shows([asks, answers({ written: true, unsure: true, content: "The apples were already waiting for your press." })]);
    expect(v.spoken).toEqual(["The apples were already waiting for your press."]);
    v.spoken.length = 0;

    // They stand after all: read to the end as soon as that is known.
    await v.say("Tick off the apples");
    await v.shows([asks, answers({ pending: true, written: true, changing: true, unsure: true, content: words })]);
    await v.shows([asks, answers({ pending: true, written: true, unsure: true, content: words, changes: [], answer: "c1" })]);
    expect(v.spoken).toEqual(["I tick off the apples.", "You can close the card before."]);
    await v.leave();
  });

  it("reads the answer that goes on after a press on its card, skips the question at a press, and not the answer that stands after it", async () => {
    const v = await talk();
    v.c.onAsk = () => ((v.c.messages = [asks, pool({ pending: true })]), true);
    await v.say("When does the pool open?");
    v.c.slow = true;
    await v.shows([asks, pool({ consent: { ...consent, queries: ["swimming pool opening hours", "swimming pool prices"] } })]);
    expect(v.spoken).toEqual(["Shall I look this up on the web? Say yes or no. Yes counts for this conversation."]);
    // The large button while it asks: straight to the answer.
    await act(async () => void (pressNode(v.large()), await settle()));
    expect([v.state(), v.c.cancelled, v.c.stopped]).toEqual(["listening", 1, 0]);
    v.c.slow = false;
    // "Yes" on the card: it goes on in the same place, and the microphone is no longer listened to.
    await v.shows([asks, pool({ pending: true })]);
    expect([v.spoken.slice(1), v.state()]).toEqual([[], "thinking"]);
    // A question typed meanwhile stands after it, with an answer of its own.
    const typed: VoiceMessage[] = [{ role: "user", content: "And what is on today?" }, { role: "assistant", askId: "a2", content: "Nothing is on today." }];
    await v.shows([asks, pool({ content: "The pool opens at nine. It closes at eight." }), ...typed]);
    expect(v.spoken.slice(1)).toEqual(["Okay.", "The pool opens at nine.", "It closes at eight."]);
    expect(v.state()).toBe("listening");
    await v.leave();
  });

  it("follows another question said in place of a yes, and listens for a yes to a card that was there before it began", async () => {
    const v = await talk();
    const hint = () => v.box.querySelector("[data-voice-hint]")!.textContent;
    // A question typed before the voice chat began waits for its yes: what is said is taken for it.
    await v.shows([asks, pool({ consent })]);
    expect([v.state(), hint(), v.spoken]).toEqual(["listening", "Say yes or no.", []]);
    v.c.onAsk = () => ((v.c.messages = [asks, pool({ pending: true })]), true);
    await v.say("Yes");
    await v.shows([asks, pool({ content: "It opens at nine." })]);
    expect(v.spoken).toEqual(["Okay.", "It opens at nine."]);

    // The next answer waits again, and something else is said: the card is left, and the new answer is the one to read.
    v.c.onAsk = (said) => ((v.c.messages = [...v.c.messages, { role: "user", content: said }, { role: "assistant", askId: "a2", content: "", pending: true }]), true);
    await v.say("And the prices?");
    await v.shows([...v.c.messages.slice(0, 3), { role: "assistant", askId: "a2", content: "", consent: { ...consent, queries: ["swimming pool prices"], of: "a2" } }]);
    expect(v.spoken.slice(2)).toEqual(["Shall I search the web for «swimming pool prices»? Say yes or no. Yes counts for this conversation."]);
    v.c.onAsk = (said) => ((v.c.messages = [...v.c.messages.slice(0, 3), { role: "assistant", askId: "a2", content: "" }, { role: "user", content: said }, { role: "assistant", askId: "a3", content: "", pending: true }]), true);
    await v.say("Never mind. What is on today?");
    expect([v.state(), v.box.querySelector("[data-voice-heard]")!.textContent]).toEqual(["thinking", "Never mind. What is on today?"]);
    await v.shows([...v.c.messages.slice(0, 5), { role: "assistant", askId: "a3", content: "Nothing is on today." }]);
    expect(v.spoken.slice(3)).toEqual(["Nothing is on today."]);
    await v.leave();
  });

  it("takes no yes for the answer to a card that came up only while it was being said", async () => {
    const v = await talk();
    expect(v.state()).toBe("listening");
    v.c.words = "Yes";
    level = 0.2;
    await v.pass(500);
    // An answer that this voice chat hadn't asked for: one that was looked up again by a press, say.
    await v.shows([asks, pool({ consent })]);
    await act(async () => void (pressNode(v.large()), await vi.advanceTimersByTimeAsync(10)));
    level = 0.001;
    expect(v.c.asked).toEqual(["Yes (said before)"]);
    await v.pass(NOTHING_MS);
    await v.say("Yes");
    expect(v.c.asked.slice(1)).toEqual(["Yes"]);
    await v.leave();
  });

  it("says that it is done when the changes come, while the answer still looks something up, and stops that answer at a press", async () => {
    const v = await talk();
    const milk = { proposal: { id: "p1", status: "applied", undo: "ready" }, changes: [] } as unknown as NonNullable<VoiceMessage["changes"]>[number];
    const changed = { pending: true, content: "Milk goes on the list.", written: true, answer: "a1", changes: [milk] };
    v.c.onAsk = () => ((v.c.messages = [asks, pool({ pending: true })]), true);
    await v.say("Put milk on the list and find out when the pool opens");
    await v.shows([asks, pool(changed)]);
    expect(v.spoken).toEqual(["Milk goes on the list.", "Done."]);
    await v.shows([asks, pool({ ...changed, activity: [{ kind: "web", state: "running" }] })]);
    expect(v.spoken.slice(2)).toEqual(["I'm looking it up on the web."]);
    // All is said that there is to say, and the lookup goes on: "Cancel" stops the answer, and the large button doesn't.
    expect([v.state(), v.large().getAttribute("aria-label"), v.large().getAttribute("aria-disabled")]).toEqual(["thinking", "Talk", null]);
    await act(async () => void (pressNode(v.large()), await settle()));
    expect([v.c.stopped, v.state()]).toEqual([0, "listening"]);
    await act(async () => void (pressNode(v.box.querySelector("[data-voice-cancel]")!), await vi.advanceTimersByTimeAsync(10)));
    expect([v.c.stopped, v.state(), v.spoken.slice(3), v.box.querySelector("[data-voice-cancel]")]).toEqual([1, "listening", ["All right, I'm stopping."], null]);
    // What the conversation shows of the stopped answer is not read, and what was changed was said.
    await v.shows([asks, pool({ ...changed, pending: false, activity: [{ kind: "web", state: "stopped" }] })]);
    expect(v.spoken).toHaveLength(4);
    await v.leave();
  });

  it("shows the words that wait with Discard beside them, never below, where one had tapped to say them", async () => {
    const v = await talk();
    v.c.onAsk = () => ((v.c.messages = [asks, pool({ pending: true })]), true);
    await v.say("Write it all down");
    await act(async () => void (pressNode(v.large()), await settle()));
    await v.say("And the cellar key is missing");
    const row = v.box.querySelector("[data-voice-waiting]")!;
    expect([row.firstChild!.textContent, row.querySelector("button")!.textContent]).toEqual(["Right after this: And the cellar key is missing", "Discard"]);
    expect(row.getAttribute("class")!.split(" ")).not.toContain("flex-wrap");
    await v.leave();
  });

  describe("told to apply what waits", () => {
    const row = (id: string, over: object = {}, proposal: object = {}) =>
      ({
        proposal: { id, tool: "add_database_row", status: "open", undo: null, waits: ["off"], ...proposal },
        place: { kind: "database", id: "d1", title: "Shopping", icon: null },
        changes: [{ kind: "row", cells: [], markdown: "" }],
        overwrites: 0,
        problem: null,
        revision: `r-${id}`,
        byWord: true,
        ...over,
      }) as unknown as AiProposalPreview;
    const made = (c: AiProposalPreview): AiProposalPreview => ({ ...c, proposal: { ...c.proposal, status: "applied", undo: "ready", waits: [] } });
    /** The server: what each request asked for, what it leaves open and why, and what still waits under the answers before. */
    const server = (left: { id: string; reason: string; press?: AiPressReason[] }[] = [], above: Record<string, { answer: string; change: string }[]> = {}) => {
      const sent: [answer: string, those: string[][], byWords: boolean | undefined][] = [];
      vi.spyOn(aiRunsApi, "applySome").mockImplementation(async (answer, shown, byWords) => {
        sent.push([answer, shown.map((c) => [c.proposal.id, c.revision]), byWords]);
        return { changes: shown.map((c) => (left.some((one) => one.id === c.proposal.id) ? c : made(c))), left, ...(above[answer] ? { above: above[answer] } : {}) };
      });
      return sent;
    };
    afterEach(() => void vi.restoreAllMocks());
    const noted = async (v: Awaited<ReturnType<typeof talk>>, changes: AiProposalPreview[], more: Partial<VoiceMessage> = {}) => {
      v.c.onAsk = () => ((v.c.messages = [asks, pool({ pending: true })]), true);
      await v.say("Put milk and eggs on the list");
      await v.shows([asks, pool({ content: "Milk and eggs.", answer: "c1", changes, ...more })]);
    };

    it("applies them at a yes, without a question to the assistant, and says what came of it", async () => {
      const sent = server();
      const v = await talk();
      await noted(v, [row("p1"), row("p2")]);
      expect(v.spoken).toEqual(["Milk and eggs.", "There are 2 suggested changes.", "Shall I do it like that?"]);
      const hint = () => v.box.querySelector("[data-voice-hint]")!.textContent;
      expect(hint()).toBe("Say yes or no.");
      await v.pass(2000);
      await v.say("Yes, please");
      await v.pass(100);
      expect(sent).toEqual([["c1", [["p1", "r-p1"], ["p2", "r-p2"]], true]]);
      expect(v.c.asked).toEqual(["Put milk and eggs on the list"]);
      expect(v.spoken.slice(3)).toEqual(["Done.", "Say “undo” to take it back."]);
      expect([v.state(), hint()]).toEqual(["listening", "Say something. To send it, pause or turn the microphone off."]);
      // Once more: they are made, and no model is asked for them again.
      await v.pass(2000);
      await v.say("Apply it");
      await v.pass(100);
      expect([v.spoken.slice(5), sent.length, v.c.asked.length]).toEqual([["Done."], 1, 1]);
      await v.leave();
    });

    it("applies what waits under earlier answers, where the newest one says so", async () => {
      const sent = server();
      const v = await talk();
      const before = [asks, pool({ askId: "a1", content: "Milk.", answer: "c1", changes: [row("p1"), row("p2")] }), asks, pool({ askId: "a2", content: "Eggs.", answer: "c2", changes: [row("p3")] }), asks];
      await v.shows(before.slice(0, -1));
      v.c.onAsk = () => ((v.c.messages = [...before, pool({ askId: "a3", pending: true })]), true);
      await v.say("Milk and eggs are missing");
      await v.shows([...before, pool({ askId: "a3", content: "Milk and eggs were waiting already.", speaksOf: [{ answer: "c1", change: "p1" }, { answer: "c2", change: "p3" }] })]);
      // It asks nothing: a yes is none to a question.
      expect(v.spoken).toEqual(["Milk and eggs were waiting already."]);
      await v.pass(2000);
      await v.say("Apply it");
      await v.pass(100);
      expect(sent).toEqual([["c1", [["p1", "r-p1"]], true], ["c2", [["p3", "r-p3"]], true]]);
      expect([v.c.asked, v.spoken.slice(1)]).toEqual([["Milk and eggs are missing"], ["Done.", "Say “undo” to take it back."]]);
      await v.leave();
    });

    /** Three answers, each with a change that waits; the person has said nothing to the first two. */
    const three = [asks, pool({ askId: "a1", content: "Milk.", answer: "c1", changes: [row("p1"), row("p2")] }), asks, pool({ askId: "a2", content: "Eggs.", answer: "c2", changes: [row("p3", { byWord: undefined })] }), asks];
    const above = [{ answer: "c1", change: "p1" }, { answer: "c1", change: "p2" }, { answer: "c2", change: "p3" }];
    const third = async (v: Awaited<ReturnType<typeof talk>>, more: Partial<VoiceMessage> = {}) => {
      await v.shows(three.slice(0, -1));
      v.c.onAsk = () => ((v.c.messages = [...three, pool({ askId: "a3", pending: true })]), true);
      await v.say("And bread");
      await v.shows([...three, pool({ askId: "a3", content: "Bread.", answer: "c3", changes: [row("p4")], ...more })]);
      await v.pass(2000);
    };

    it("tells what still waits under earlier answers, once, and makes that at one more yes", async () => {
      const sent = server([], { c3: above });
      const v = await talk();
      await third(v);
      const from = v.spoken.length;
      await v.say("Yes");
      await v.pass(100);
      expect([sent.map(([answer]) => answer), v.spoken.slice(from)]).toEqual([["c3"], ["One change is done.", "3 more changes still wait.", "Shall I do it like that?"]]);
      expect(v.box.querySelector("[data-voice-hint]")!.textContent).toBe("Say yes or no.");
      await v.pass(2000);
      await v.say("Yes");
      await v.pass(100);
      expect(sent.slice(1)).toEqual([["c1", [["p1", "r-p1"], ["p2", "r-p2"]], true], ["c2", [["p3", "r-p3"]], true]]);
      expect([v.spoken.slice(from + 3), v.c.asked]).toEqual([["Done.", "Say “undo” to take it back."], ["And bread"]]);
      await v.leave();
      // Left alone the first time, they aren't named after each word. "Apply it" with nothing new left is about them.
      const w = await talk();
      await third(w);
      await w.say("Apply it");
      await w.pass(2000);
      await w.say("No");
      const bread = [...w.c.messages.slice(0, -1), pool({ askId: "a3", content: "Bread.", answer: "c3", changes: [made(row("p4"))] })];
      w.c.onAsk = () => ((w.c.messages = [...bread, asks, pool({ askId: "a4", pending: true })]), true);
      await w.say("And salt");
      await w.shows([...bread, asks, pool({ askId: "a4", content: "Salt.", answer: "c4", changes: [row("p5")] })]);
      const said = w.spoken.length;
      server([], { c4: above });
      await w.pass(2000);
      await w.say("Yes");
      await w.pass(2000);
      expect(w.spoken.slice(said)).toEqual(["Done.", "Say “undo” to take it back."]);
      await w.say("Apply it");
      await w.pass(100);
      expect(w.spoken.slice(said + 2)).toEqual(["3 more changes still wait.", "Shall I do it like that?"]);
      await w.leave();
    });

    it("asks about what broke off together with its rest, and one yes makes both", async () => {
      const sent = server();
      const v = await talk();
      await third(v, { content: "Here is the rest.", speaksOf: above.slice(0, 2) });
      expect(v.spoken).toEqual(["Here is the rest.", "There are 3 suggested changes.", "Shall I do it like that?"]);
      await v.say("Yes");
      await v.pass(100);
      expect(sent.map(([answer, all]) => [answer, all.map(([id]) => id)])).toEqual([["c3", ["p4"]], ["c1", ["p1", "p2"]]]);
      expect(v.spoken.slice(3)).toEqual(["Done.", "Say “undo” to take it back."]);
      await v.leave();
      // The rest was made at once: what is left is asked about.
      const w = await talk();
      await third(w, { content: "Here is the rest.", changes: [made(row("p4"))], speaksOf: above.slice(0, 2) });
      expect(w.spoken).toEqual(["Here is the rest.", "Done.", "Say “undo” to take it back.", "2 more changes still wait.", "Shall I do it like that?"]);
      await w.leave();
    });

    it("says how many are done, and why the others take a press", async () => {
      server([{ id: "p2", reason: "…", press: ["outside"] }, { id: "p3", reason: "…", press: ["trash", "untrusted"] }]);
      const v = await talk();
      await noted(v, [row("p1"), row("p2", { byWord: undefined }), row("p3", { byWord: undefined })]);
      await v.pass(2000);
      await v.say("Apply all");
      await v.pass(100);
      expect(v.spoken.slice(3)).toEqual(["One change is done.", "2 changes wait for your press: Something from outside was read for it. It moves something to the trash.", "Say “undo” to take it back."]);
      await v.leave();
    });

    it("applies them as they were shown when the person began to speak, and nothing of an answer that came since", async () => {
      const sent = server([{ id: "p1", reason: "…" }]);
      const v = await talk();
      await noted(v, [row("p1")]);
      await v.pass(2000);
      const speak = async (words: string, meanwhile: VoiceMessage[]) => {
        v.c.words = words;
        level = 0.2;
        await v.pass(500);
        await v.shows(meanwhile);
        await act(async () => void (pressNode(v.large()), await vi.advanceTimersByTimeAsync(10)));
        level = 0.001;
        await v.pass(100);
      };
      await speak("Apply it", [asks, pool({ content: "Milk and eggs.", answer: "c1", changes: [row("p1", { revision: "another" })] })]);
      expect(sent).toEqual([["c1", [["p1", "r-p1"]], true]]);
      expect(v.spoken.slice(3)).toEqual(["One change waits for your press: Something has changed there in the meantime."]);
      // Typed meanwhile, say.
      await speak("Apply it", [asks, pool({ content: "Milk and eggs.", answer: "c1", changes: [row("p1")] }), asks, pool({ askId: "a2", content: "Bread.", answer: "c2", changes: [row("p9")] })]);
      expect([sent.length, v.c.asked.slice(1)]).toEqual([1, ["Apply it"]]);
      await v.leave();
      // A yes is one to the answer that the voice has asked about, and to none that stands there by now.
      const w = await talk();
      await noted(w, [row("p1")]);
      await w.shows([...w.c.messages, asks, pool({ askId: "a2", content: "Bread.", answer: "c2", changes: [row("p9")] })]);
      await w.pass(2000);
      await w.say("Yes");
      expect([sent.length, w.c.asked.slice(1)]).toEqual([1, ["Yes"]]);
      await w.leave();
    });

    it("says of nothing that it is done where the answer asks for something else, and all it changed was made before", async () => {
      const sent = server();
      const v = await talk();
      const all = [made(row("p1"))];
      await noted(v, all, { content: "Milk is on the list. Shall I confirm the delivery, too?" });
      await v.pass(2000);
      await v.say("Confirm");
      await v.pass(100);
      expect([sent.length, v.c.asked.slice(1)]).toEqual([0, ["Confirm"]]);
      expect(v.spoken.slice(-1)).not.toEqual(["Done."]);
      await v.leave();
      // A yes to the voice's own question is no other one's, also when the card was pressed in between.
      const w = await talk();
      await noted(w, [row("p1")], { content: "Milk and eggs. Anything else?" });
      w.client.setQueryData(changesKey("c1"), [made(row("p1"))]);
      await w.pass(2000);
      await w.say("Yes");
      await w.pass(100);
      expect([sent.length, w.c.asked.length, w.spoken.at(-1)]).toEqual([0, 1, "Done."]);
      await w.leave();
    });

    it("leaves alone what the person has unticked, and asks the assistant where nothing waits", async () => {
      const sent = server();
      const v = await talk();
      await noted(v, [row("p1"), row("p2")]);
      v.client.setQueryData(["ai-ticks", "c1"], { p2: { on: false, revision: "r-p2" } });
      await v.pass(2000);
      await v.say("Apply it");
      await v.pass(100);
      expect(sent).toEqual([["c1", [["p1", "r-p1"]], true]]);
      await v.shows([asks, pool({ content: "There is nothing to do.", answer: undefined })]);
      await v.say("Apply it");
      expect([sent.length, v.c.asked.slice(1)]).toEqual([1, ["Apply it"]]);
      await v.leave();
    });
  });

  it("sets two sentences that wait apart from each other", async () => {
    const v = await talk();
    v.c.onAsk = () => ((v.c.messages = [asks, pool({ pending: true })]), true);
    await v.say("Write it all down");
    for (const words of ["The cellar key is missing", "The bulbs too"]) {
      await act(async () => void (pressNode(v.large()), await settle()));
      await v.say(words);
      await v.pass(100);
    }
    expect(v.box.querySelector("[data-voice-waiting]")!.querySelectorAll("li").map((li) => [li.textContent, li.getAttribute("dir")])).toEqual([["The cellar key is missing", "auto"], ["The bulbs too", "auto"]]);
    await v.leave();
  });

  it("says that a press is missing only of what a press can make", async () => {
    const waiting = { proposal: { id: "p1", tool: "add_database_row", status: "open", undo: null, waits: ["off"] }, place: { id: "d1", title: "Shopping", kind: "database" }, changes: [], problem: null };
    const past = { proposal: { id: "p2", tool: "add_reminder", status: "open", undo: null, waits: ["problem"] }, place: null, changes: [{ kind: "reminder", text: "Call the plumber", date: "2030-01-08T08:00" }], problem: "Choose a time in the future." };
    const heard = async (...changes: object[]) => {
      const v = await talk();
      v.c.onAsk = () => ((v.c.messages = [asks, pool({ pending: true })]), true);
      await v.say("Remind me at 8 to call the plumber");
      await v.shows([asks, pool({ content: "I'll remind you at 8.", answer: "a1", changes: changes as unknown as NonNullable<VoiceMessage["changes"]> })]);
      await v.leave();
      return v.spoken.slice(1);
    };
    const never = [`Remind you on ${formatDateString("2030-01-08T08:00")}: Call the plumber.`, "Something couldn't be changed. The chat says why."];
    expect(await heard(past)).toEqual(never);
    expect(await heard(past, waiting)).toEqual([...never, "There is a suggested change. It is only made when you press the button."]);
    // Where a word is enough, as the server says of each, it asks for that word.
    expect(await heard(past, { ...waiting, byWord: true })).toEqual([...never, "There is a suggested change.", "Shall I do it like that?"]);
  });

  it("says that it looks on the web when the answer shows a search or a page of the web at work, and that it takes longer", async () => {
    const v = await talk();
    const asks: VoiceMessage = { role: "user", content: "When does the pool open?" };
    const answer = (over: Partial<VoiceMessage>): VoiceMessage => ({ role: "assistant", askId: "a1", content: "", pending: true, ...over });
    v.c.onAsk = () => ((v.c.messages = [asks, answer({})]), true);
    await v.say("When does the pool open?");
    // The person's own pages first: looked into without a word, unless that takes a while.
    await v.shows([asks, answer({ activity: [{ kind: "find", state: "running" }] })]);
    expect(v.spoken).toEqual([]);
    await v.shows([asks, answer({ activity: [{ kind: "find", state: "done" }, { kind: "note" }, { kind: "web", state: "running" }] })]);
    expect([v.spoken, v.state()]).toEqual([["I'm looking it up on the web."], "thinking"]);
    // The pages of the results, and one more search: said once.
    await v.shows([asks, answer({ activity: [{ kind: "find", state: "done" }, { kind: "web", state: "done" }, { kind: "page", state: "running" }, { kind: "web", state: "running" }] })]);
    await v.pass(LONG_MS / 2);
    expect(v.spoken).toHaveLength(1);
    await v.pass(LONG_MS / 2);
    expect(v.spoken.slice(1)).toEqual(["This is taking a little longer. You can keep talking. I'll let you know when it's done."]);
    expect(v.state()).toBe("listening");
    const read = [{ kind: "find", state: "done" as const }, { kind: "web", state: "done" as const }, { kind: "page", state: "failed" as const }, { kind: "web", state: "done" as const }];
    await v.shows([asks, answer({ activity: read, content: "The pool opens at nine. It closes" })]);
    await v.shows([asks, answer({ activity: read, content: "The pool opens at nine. It closes at eight.", pending: false })]);
    expect(v.spoken.slice(2)).toEqual(["The pool opens at nine.", "It closes at eight."]);
    expect(v.state()).toBe("listening");
    await v.pass(3 * LONG_MS);
    expect(v.spoken).toHaveLength(4);
    await v.leave();
  });

  it("says in its window which language it listens in, asks once which one is spoken, and hears in another as soon as it is chosen", async () => {
    const doc = page();
    const kept = microphone(["de-DE", "en-US"]);
    let sounds = 0;
    Object.assign(globalThis.window, { AudioContext: function () { return (sounds++, Object.assign(context(), { close: async () => {} })); } });
    const { createRoot } = await import("react-dom/client");
    const box = doc.body.appendChild(doc.createElement("div"));
    const root = createRoot(box as unknown as Element);
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    const request = vi.fn<VoiceRequest>(async () => Response.json({ text: "Was ist noch offen?" }));
    const asked: string[] = [];
    const chat = React.createElement(VoiceChat, {
      voice: { listen: "service", speak: "device", host: "speech.example.org", seconds: 60 },
      request,
      describe: (e) => (e as Error).message,
      messages: [],
      onAsk: async (question) => (asked.push(question), true),
      onStop: () => {},
      onEnd: () => {},
    });
    await act(async () => (root.render(React.createElement(QueryClientProvider, { client }, chat)), await settle()));
    const state = () => box.querySelector("[data-voice-chat]")!.getAttribute("data-voice-chat");
    const choice = () => box.querySelector("[data-voice-language]")!;
    const question = () => box.querySelector("[data-voice-language-asks]");
    const say = async () => {
      level = 0.2;
      await act(async () => void (await vi.advanceTimersByTimeAsync(500)));
      await act(async () => void (pressNode(box.querySelector("[data-voice-press]")!), await vi.advanceTimersByTimeAsync(10)));
      level = 0.001;
    };
    // The device speaks German and the interface is in English: it is asked which one it is, and nobody is listened to before.
    expect([state(), choice().getAttribute("data-voice-language"), choice().textContent.startsWith("Listening in:")]).toEqual(["paused", "de", true]);
    const large = box.querySelector("[data-voice-press]")!;
    expect([box.querySelector("[data-voice-heard]")!.textContent, large.getAttribute("aria-disabled")]).toEqual(["Choose the language you speak, and I'll listen.", "true"]);
    await say();
    expect([state(), request.mock.calls, asked, recorders.length]).toEqual(["paused", [], [], 0]);
    expect(choice().querySelectorAll("option").map((o) => o.textContent)).toEqual(["English", "Français", "Deutsch", "Español", "Italiano", "Türkçe", "العربية"]);
    expect([question()!.textContent, question()!.querySelectorAll("button").map((b) => b.textContent)]).toEqual(["Which language do you speak?DeutschEnglish", ["Deutsch", "English"]]);
    // "Deutsch", the one it would have taken itself: remembered, not asked again, and it listens.
    await act(async () => void (pressNode(question()!.querySelectorAll("button")[0]), await settle()));
    expect([kept[CHOSEN], question(), state(), choice().getAttribute("data-voice-language")]).toEqual(["de", null, "listening", "de"]);
    await say();
    expect([request.mock.calls.at(-1)![0], asked]).toEqual(["/voice/text?lang=de", ["Was ist noch offen?"]]);
    // This conversation shows no answer to it: it listens again.
    await act(async () => void (await vi.advanceTimersByTimeAsync(NOTHING_MS)));

    // Changed in the window at any time.
    await act(async () => void (propsOf(choice().querySelector("select")!).onChange({ target: { value: "it" } }), await settle()));
    expect([kept[CHOSEN], state(), choice().getAttribute("data-voice-language")]).toEqual(["it", "listening", "it"]);
    // What hears is made anew for it, with the sound the page has.
    expect(tracks[0]!.stop).toHaveBeenCalledTimes(1);
    expect(sounds).toBe(1);
    await say();
    expect(request.mock.calls.at(-1)![0]).toBe("/voice/text?lang=it");
    // Nothing but one of the five is taken from the list.
    await act(async () => void (propsOf(choice().querySelector("select")!).onChange({ target: { value: "tlh" } }), await settle()));
    expect(kept[CHOSEN]).toBe("it");
    await act(async () => root.unmount());
    client.clear();
  });

  /** The browser's own recognition, which hears what `hears` is told. */
  const recognition = () => {
    const made: { lang: string; onresult: ((e: unknown) => void) | null; onend: (() => void) | null }[] = [];
    Object.assign(globalThis.window, {
      webkitSpeechRecognition: class {
        lang = "";
        onresult = null;
        onend: (() => void) | null = null;
        constructor() {
          made.push(this);
        }
        start() {}
        stop() {
          this.onend?.();
        }
        abort() {}
      },
    });
    return { made, hears: (text: string) => made.at(-1)!.onresult!({ results: [Object.assign([{ transcript: text }], { isFinal: true })] }) };
  };

  it("offers \"Automatic\" where the service finds the language out, and speaks the one it has just heard", async () => {
    const kept = microphone(["de-DE", "en-US"]);
    const auto: VoiceInfo = { listen: "service", speak: "device", host: "auto.example", seconds: 60, auto: true };
    let heard: object = {};
    const paths: string[] = [];
    const v = await talk({ voice: auto, request: async (path) => (paths.push(path), Response.json(heard)) });
    const choice = () => v.box.querySelector("[data-voice-language]")!;
    // Two languages are asked about: that it is found out is an answer, too.
    expect(v.box.querySelector("[data-voice-language-asks]")!.querySelectorAll("button").map((b) => b.textContent)).toEqual(["Deutsch", "English", "Automatic"]);
    expect(choice().querySelectorAll("option").map((o) => o.textContent)).toEqual(["Automatic", "English", "Français", "Deutsch", "Español", "Italiano", "Türkçe", "العربية"]);
    await act(async () => void (pressNode(v.box.querySelector("[data-voice-language-asks]")!.querySelectorAll("button")[2]), await settle()));
    expect([kept[CHOSEN], v.state(), choice().getAttribute("data-voice-language")]).toEqual(["auto", "listening", "auto"]);

    v.c.onAsk = (said) => ((v.c.messages = [{ role: "user", content: said }, { role: "assistant", askId: said, content: "", pending: true }]), true);
    heard = { text: "Yarın ne var?", language: "tr" };
    await v.say("Yarın ne var?");
    expect([paths, v.c.asked, v.c.language, v.state()]).toEqual([["/voice/text?lang=auto"], ["Yarın ne var?"], "tr", "thinking"]);
    await v.pass(THINKS_MS);
    // Its own sentences are Turkish; the device has only an English voice here, so it is said that it has none.
    expect(v.box.textContent).toContain("This device has no voice for your language");
    // The same ear goes on: nothing was chosen.
    expect([tracks[0]!.stop, choice().getAttribute("data-voice-language")]).toEqual([expect.objectContaining({ mock: expect.objectContaining({ calls: [] }) }), "auto"]);
    await v.leave();
    // Nothing else finds a language out.
    microphone(["en"], { [CHOSEN]: "auto" });
    recognition();
    const browser = await talk({ voice: { ...auto, listen: "browser", host: null } });
    expect([browser.box.querySelectorAll("option").some((o) => o.textContent === "Automatic"), browser.box.querySelector("[data-voice-language]")!.getAttribute("data-voice-language")]).toEqual([false, "en"]);
    await browser.leave();
  });

  it("has the browser listen while the speech service doesn't answer, says so once, and comes back to the service", async () => {
    microphone(["de-DE"], { [CHOSEN]: "auto", "whispmind-voice-heard": "de", "whispmind-voice-told": JSON.stringify([""]) });
    const { made, hears } = recognition();
    let fails: object | null = { kind: "down", device: true, retryAfter: 90 };
    let asked = 0;
    const voice: VoiceInfo = { listen: "service", speak: "device", host: "stands-in.example", seconds: 60, own: true, auto: true };
    const v = await talk({
      voice,
      request: async () => {
        asked++;
        if (fails) throw refusal(fails);
        return Response.json({ text: "Und morgen?", language: "de" });
      },
    });
    const text = () => v.box.textContent;
    const choice = () => v.box.querySelector("[data-voice-language]")!;
    const instead = "The speech service doesn't answer just now. Until it does, your browser listens, in one language only: Deutsch.";
    v.c.onAsk = (said) => ((v.c.messages = [{ role: "user", content: said }, { role: "assistant", askId: said, content: "Nichts.", pending: false }]), true);
    await v.say("Was ist noch offen?");
    // What was said is lost to the browser, which takes no recording: it is said once more.
    expect([v.state(), made.length, made[0]!.lang, v.c.asked]).toEqual(["listening", 1, "de", []]);
    expect(text()).toContain(`${instead} Please say that once more.`);
    expect([v.box.querySelector("[role='alert']"), v.box.querySelector("[data-voice-unsent]")]).toEqual([null, null]);
    // It hears in one language, and says which.
    expect([choice().getAttribute("data-voice-language"), v.box.querySelectorAll("option").some((o) => o.textContent === "Automatic")]).toEqual(["de", false]);
    await act(async () => void (hears("Was ist noch offen?"), await vi.advanceTimersByTimeAsync(WORDS_PAUSE_MS + 100)));
    expect(v.c.asked).toEqual(["Was ist noch offen?"]);
    await v.shows(v.c.messages);
    await v.pass(NOTHING_MS);
    expect([v.state(), text().includes(instead), asked]).toEqual(["listening", false, 1]);

    // Once its time is over, the service listens again, from the next turn on.
    await v.pass(90_000);
    fails = null;
    await act(async () => void (hears("Und heute?"), await vi.advanceTimersByTimeAsync(WORDS_PAUSE_MS + 100)));
    await v.shows(v.c.messages);
    await v.pass(NOTHING_MS);
    // What it was said once more for is gone.
    expect([v.state(), choice().getAttribute("data-voice-language"), v.box.querySelector("[data-voice-unsent]")]).toEqual(["listening", "auto", null]);
    await v.say("Und morgen?");
    expect([asked, v.c.asked.at(-1)]).toEqual([2, "Und morgen?"]);
    await v.leave();
  });

  it("keeps what was said where nothing else listens, to be sent again or forgotten", async () => {
    microphone(["en"]);
    let fails: object | null = { kind: "down", device: true, retryAfter: 90 };
    const v = await talk({
      voice: { listen: "service", speak: "device", host: "alone.example", seconds: 60 },
      request: async () => {
        if (fails) throw refusal(fails);
        return Response.json({ text: "What is left?" });
      },
    });
    const row = () => v.box.querySelector("[data-voice-unsent]");
    await v.say("What is left?");
    expect([v.state(), v.box.querySelector("[role='alert']")!.textContent]).toEqual(["paused", "None of the models answers."]);
    expect([row()!.textContent, row()!.querySelectorAll("button").map((b) => b.textContent)]).toEqual(["What you said last is still here.Send againDiscard", ["Send again", "Discard"]]);
    fails = null;
    await act(async () => void (pressNode(row()!.querySelectorAll("button")[0]), await vi.advanceTimersByTimeAsync(10)));
    expect([v.c.asked, row()]).toEqual([["What is left?"], null]);
    await v.leave();
  });

  it("asks nothing where the device and the interface speak the same language, or one was chosen before", async () => {
    const doc = page();
    microphone(["en-GB", "de"]);
    const { createRoot } = await import("react-dom/client");
    const box = doc.body.appendChild(doc.createElement("div"));
    const root = createRoot(box as unknown as Element);
    const client = new QueryClient();
    const chat = () =>
      React.createElement(VoiceChat, { voice: { listen: "service", speak: "device", host: null, seconds: 60 }, request: async () => Response.json({ text: "" }), describe: String, messages: [], onAsk: async () => true, onStop: () => {}, onEnd: () => {} });
    await act(async () => (root.render(React.createElement(QueryClientProvider, { client }, chat())), await settle()));
    expect([box.querySelector("[data-voice-language-asks]"), box.querySelector("[data-voice-language]")!.getAttribute("data-voice-language")]).toEqual([null, "en"]);
    await act(async () => root.unmount());

    microphone(["de-DE"], { [CHOSEN]: "de" });
    const again = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
    await act(async () => (again.render(React.createElement(QueryClientProvider, { client }, chat())), await settle()));
    expect([doc.body.querySelector("[data-voice-language-asks]"), doc.body.querySelector("[data-voice-language]")!.getAttribute("data-voice-language")]).toEqual([null, "de"]);
    await act(async () => again.unmount());
    client.clear();
  });

  it("asks for the changes of an answer that came without them, after a broken connection, and says how to undo them", async () => {
    const doc = page();
    const spoken: string[] = [];
    vi.stubGlobal("SpeechSynthesisUtterance", class {
      onend: (() => void) | null = null;
      constructor(public text: string) {}
    });
    Object.assign(globalThis.window, {
      speechSynthesis: { getVoices: () => [{ lang: "en-US", localService: true, default: true }], speak: (u: { text: string; onend: (() => void) | null }) => void (u.text && (spoken.push(u.text), setTimeout(() => u.onend?.()))), cancel: () => {} },
    });
    const { createRoot } = await import("react-dom/client");
    const root = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    vi.stubGlobal("fetch", async (url: string) => Response.json(url === "/api/ai/runs/a1/changes" ? { changes: [{ proposal: { id: "p1", status: "applied", undo: "ready" }, changes: [] }] } : {}));
    let messages: VoiceMessage[] = [];
    const draw = () =>
      act(async () => {
        const chat = React.createElement(VoiceChat, {
          voice: { listen: "service", speak: "device", host: null, seconds: 60 },
          request: async () => new Response(JSON.stringify({ text: "Add milk" })),
          describe: (e) => (e as Error).message,
          messages,
          onAsk: async (question) => {
            messages = [{ role: "user", content: question }, { role: "assistant", content: "", pending: true, broke: true, lost: true }];
            return true;
          },
          onStop: () => {},
          onEnd: () => {},
        });
        root.render(React.createElement(QueryClientProvider, { client }, chat));
        await settle();
      });
    await draw();
    level = 0.2;
    await act(async () => void (await vi.advanceTimersByTimeAsync(500)));
    await act(async () => void (pressNode(doc.body.querySelector("[data-voice-press]")!), await vi.advanceTimersByTimeAsync(10)));
    await draw();
    await act(async () => void (await vi.advanceTimersByTimeAsync(100)));
    expect(spoken).toEqual(["The connection broke, and I'm checking whether it was done."]);
    messages = [messages[0]!, { role: "assistant", content: "Milk is on the list.", way: "quick", answer: "a1", broke: true }];
    await draw();
    level = 0;
    await act(async () => void (await vi.advanceTimersByTimeAsync(200)));
    expect(spoken.slice(1)).toEqual(["Milk is on the list.", "Done.", undo]);
    await act(async () => root.unmount());
    client.clear();
  });

  it("is tried in the settings with what the administrator says, where no service reads a sentence aloud", async () => {
    const doc = page();
    const { createRoot } = await import("react-dom/client");
    const box = doc.body.appendChild(doc.createElement("div"));
    const root = createRoot(box as unknown as Element);
    const voice: VoiceSetup = { listen: "service", speak: "device", host: "hears.example", own: true, seconds: 60, models: { listen: "whisper-1", speak: "" } };
    let answer: () => Promise<Response> = async () => Response.json({ text: "The meeting is on Tuesday" });
    const request = vi.fn<VoiceRequest>(async () => (await new Promise((resolve) => setTimeout(resolve, 1500)), answer()));
    await act(async () => root.render(React.createElement(VoiceTry, { voice, request, unsaved: false, shown: true })));
    const attempt = () => box.querySelector("[data-voice-try]")!;
    const state = () => attempt().getAttribute("data-voice-try");
    const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
    const click = () => act(async () => void (pressNode(attempt().querySelector("button")!), await settle()));
    expect(attempt().textContent).toContain("Say a sentence.");
    await click();
    expect([state(), attempt().textContent.includes("Speak now"), attempt().querySelector("button")!.textContent]).toEqual(["on", true, "Send now"]);
    level = 0.2;
    await pass(1000);
    level = 0.001;
    await pass(PAUSE_MS + 200);
    expect([state(), attempt().querySelector("button")!.textContent]).toEqual(["writing", "Stop"]);
    await pass(1500);
    expect(state()).toBe("off");
    expect(attempt().querySelectorAll("li").map((li) => li.textContent)).toEqual(["Understanding · 1.50 s · whisper-1, hears.example“The meeting is on Tuesday”"]);
    expect(request.mock.calls.map(([path]) => path)).toEqual(["/voice/text?lang=en"]);
    expect(tracks[0]!.stop).toHaveBeenCalled();

    // Pressed again before anything was said: nothing is sent.
    await click();
    await click();
    await pass(10);
    expect([state(), box.querySelector("[role='alert']")!.textContent]).toEqual(["off", "Nothing was understood."]);
    expect(request).toHaveBeenCalledTimes(1);
    answer = () => Promise.reject(new Error("The speech service can't be reached."));
    await click();
    level = 0.2;
    await pass(500);
    await click();
    await pass(1600);
    expect(attempt().querySelectorAll("li")[0]!.textContent).toBe("Understanding · whisper-1, hears.exampleThe speech service can't be reached.");
    // Sent, and pressed once more: the answer isn't waited for.
    await click();
    await pass(500);
    await click();
    expect(state()).toBe("writing");
    await click();
    expect([state(), request.mock.lastCall![1].signal.aborted]).toEqual(["off", true]);
    await pass(1600);
    expect(attempt().querySelectorAll("li")).toHaveLength(2);
    // Left in the middle of it: the microphone goes off.
    level = 0.001;
    await click();
    expect(state()).toBe("on");
    await act(async () => root.unmount());
    expect(tracks[0]!.stop).toHaveBeenCalledTimes(5);
  });

  it("goes to a try in the settings from a voice chat under way, which ends: the try has the sound for itself", async () => {
    const doc = page();
    /** The sounds of the page one after the other: how many microphones each was given, and whether it is over. */
    const sounds: { heard: number; closed: boolean }[] = [];
    const Sound = function () {
      const mine = { heard: 0, closed: false };
      sounds.push(mine);
      const createMediaStreamSource = () => (mine.heard++, { connect: () => {}, disconnect: () => {} });
      return Object.assign(context(), { createMediaStreamSource, close: async () => void (mine.closed = true) });
    };
    Object.assign(globalThis.window, { AudioContext: Sound });
    const { createRoot } = await import("react-dom/client");
    const box = doc.body.appendChild(doc.createElement("div"));
    const root = createRoot(box as unknown as Element);
    const client = new QueryClient();
    const voice: VoiceSetup = { listen: "service", speak: "device", host: "hears.example", seconds: 60 };
    const request = vi.fn<VoiceRequest>(async () => Response.json({ text: "One two three" }));
    const onAsk = vi.fn(async () => true);
    const Both = () => {
      const [talking, setTalking] = React.useState(true);
      const chat = { voice, request, describe: String, messages: [], onAsk, onStop: () => {}, onEnd: () => setTalking(false) };
      return React.createElement(React.Fragment, null, talking && React.createElement(VoiceChat, chat), React.createElement(VoiceTry, { voice, request, unsaved: false, shown: true }));
    };
    await act(async () => (root.render(React.createElement(QueryClientProvider, { client }, React.createElement(Both))), await settle()));
    expect([box.querySelector("[data-voice-chat]")!.getAttribute("data-voice-chat"), sounds.length]).toEqual(["listening", 1]);
    const attempt = () => box.querySelector("[data-voice-try]")!;
    let atPress: boolean[] = [];
    await act(async () => {
      pressNode(attempt().querySelector("button")!);
      atPress = sounds.map((s) => s.closed);
      await settle();
    });
    // The sound of the try is woken by the press itself, as browsers want it, and the chat that goes takes nothing of it away.
    expect(atPress).toEqual([true, false]);
    expect([box.querySelector("[data-voice-chat]"), attempt().getAttribute("data-voice-try")]).toEqual([null, "on"]);
    expect(tracks[0]!.stop).toHaveBeenCalledTimes(1);
    expect(sounds).toEqual([{ heard: 1, closed: true }, { heard: 1, closed: false }]);
    level = 0.2;
    await act(async () => void (await vi.advanceTimersByTimeAsync(500)));
    level = 0.001;
    await act(async () => void (await vi.advanceTimersByTimeAsync(PAUSE_MS + 200)));
    expect(attempt().querySelectorAll("li")).toHaveLength(1);
    // What was said for the try is no question of the chat.
    expect([request.mock.calls.length, onAsk.mock.calls.length, sounds[1]!.closed]).toEqual([1, 0, true]);
    await act(async () => root.unmount());
    client.clear();
  });

  it("says on its large button what a press does at each moment, and shows for how long an answer is worked on", async () => {
    const v = await talk();
    const label = () => v.large().getAttribute("aria-label");
    const working = () => v.box.querySelector("[data-voice-working]")?.textContent;
    expect([v.state(), label(), working()]).toEqual(["listening", "Send now", undefined]);
    v.c.onAsk = () => ((v.c.messages = [asks, pool({ pending: true })]), true);
    await v.say("When does the pool open?");
    expect([v.state(), label(), v.large().getAttribute("aria-disabled"), working()]).toEqual(["thinking", "Talk", null, "Working on it · 0:00Cancel"]);
    v.c.slow = true;
    await v.shows([asks, pool({ pending: true, content: "It opens at nine. It" })]);
    await v.pass(61_000);
    expect([v.state(), label(), working()]).toEqual(["speaking", "Stop reading", "Working on it · 1:01Cancel"]);
    // Only the voice stops: the answer is written to its end.
    await act(async () => void (pressNode(v.large()), await settle()));
    expect([v.state(), label(), v.c.stopped, v.c.cancelled]).toEqual(["listening", "Send now", 0, 1]);
    await v.shows([asks, pool({ content: "It opens at nine. It closes at eight." })]);
    expect([v.state(), working(), v.spoken]).toEqual(["listening", undefined, ["It opens at nine."]]);
    // Nobody speaks for two minutes: off, and on again at a press.
    await v.pass(IDLE_MS + 1000);
    expect([v.state(), label()]).toEqual(["paused", "Talk"]);
    await act(async () => void (pressNode(v.large()), await settle()));
    expect(v.state()).toBe("listening");
    await v.leave();
  });

  /** The way each answer of the tests below is asked for. */
  const answersPool = (v: Awaited<ReturnType<typeof talk>>) => (v.c.onAsk = () => ((v.c.messages = [asks, pool({ pending: true })]), true));

  it("has a button that turns the microphone off, which looks and says so, and nothing else turns it on again", async () => {
    speaks(["en"], { mediaDevices: { getUserMedia: async () => ({ getTracks: () => tracks, getAudioTracks: () => tracks }) } });
    const v = await talk();
    answersPool(v);
    const mute = () => v.box.querySelector("[data-voice-mute]")!;
    const says = () => v.box.all().filter((n) => n.getAttribute("role") === "status" && !n.hasAttribute("data-voice-note")).map((n) => n.textContent);
    const press = (node = mute()) => act(async () => void (pressNode(node), await settle()));
    expect([mute().getAttribute("aria-label"), mute().getAttribute("aria-pressed"), says()]).toEqual(["Mute the microphone", null, ["Listening", ""]]);
    await v.say("When does the pool open?");
    v.c.slow = true;
    await v.shows([asks, pool({ content: "The pool opens at nine." })]);
    await press();
    // The sign of the browser goes out, and it reads on.
    expect(tracks[0]!.stop).toHaveBeenCalledTimes(1);
    expect([mute().getAttribute("aria-label"), says(), v.c.cancelled]).toEqual(["Unmute the microphone", ["Speaking", "Microphone off"], 0]);
    await act(async () => void (v.c.read(), await settle()));
    // Said once, and unlike the microphone that rests by itself.
    expect([v.state(), says(), v.large().getAttribute("aria-label"), v.large().getAttribute("aria-disabled")]).toEqual(["muted", ["Microphone off", ""], "Microphone off", "true"]);
    await press(v.large());
    await v.pass(IDLE_MS + 1000);
    expect(v.state()).toBe("muted");
    await press();
    expect([v.state(), says(), mute().getAttribute("aria-label")]).toEqual(["listening", ["Listening", "Microphone on"], "Mute the microphone"]);
    await v.leave();
  });

  it("answers who turns the microphone off right after the last word, and says nothing of anything lost", async () => {
    const v = await talk();
    answersPool(v);
    v.c.words = "When does the pool open?";
    level = 0.2;
    await v.pass(500);
    await act(async () => void (pressNode(v.box.querySelector("[data-voice-mute]")!), await settle()));
    // It is being understood, and nothing more is heard.
    expect([v.state(), v.box.querySelector("[data-voice-microphone]")!.textContent, tracks[0]!.enabled]).toEqual(["thinking", "Microphone off", false]);
    await v.pass(150);
    expect([v.c.asked, v.box.querySelector("[data-voice-note]")!.textContent, v.box.querySelectorAll("button").map((b) => b.textContent).filter((text) => text === "Send" || text === "Discard")]).toEqual([["When does the pool open?"], "", []]);
    await v.shows([asks, pool({ content: "The pool opens at nine." })]);
    expect([v.spoken, v.state(), v.box.querySelector("[data-voice-hint]")!.textContent]).toEqual([["The pool opens at nine."], "muted", "I can't hear you until you turn the microphone on again."]);
    await v.leave();
    expect(v.c.left).toEqual([]);
  });

  it("turns the microphone off and on with M where nothing is typed or chosen", async () => {
    const v = await talk();
    const window = () => propsOf(v.box.querySelector("[data-voice-chat]")!);
    const type = async (key: string, more: object = {}, target: unknown = v.large()) => {
      let used = false;
      await act(async () => {
        window().onKeyDown({ key, target, nativeEvent: { isComposing: false, keyCode: 0 }, preventDefault: () => (used = true), stopPropagation: () => {}, ...more });
        await settle();
      });
      return [used, v.state()];
    };
    expect(await type("m")).toEqual([true, "muted"]);
    // On an Arabic keyboard it is another letter in the same place; a French one has another letter in that place.
    expect(await type("ة", { code: "KeyM" })).toEqual([true, "listening"]);
    expect(await type("M", { code: "Semicolon" })).toEqual([true, "muted"]);
    for (const [key, more, target] of [
      ["m", { ctrlKey: true }],
      ["m", { metaKey: true }],
      ["m", { repeat: true }],
      ["n", { code: "KeyM" }],
      ["m", {}, v.box.querySelector("select")!],
    ] as [string, object, unknown?][])
      expect(await type(key, more, target), JSON.stringify([key, more])).toEqual([false, "muted"]);
    await v.leave();
  });

  it("is silent and listens at a press anywhere in its window, but for its own buttons and words that are marked", async () => {
    const v = await talk();
    answersPool(v);
    const tap = (target: unknown) => act(async () => void (propsOf(v.box.querySelector("[data-voice-chat]")!).onClick({ target }), await settle()));
    await v.say("When does the pool open?");
    v.c.slow = true;
    await v.shows([asks, pool({ pending: true, content: "It opens at nine. It" })]);
    await tap(v.box.querySelector("select")!);
    let marked = "nine";
    Object.assign(globalThis.window, { getSelection: () => marked });
    await tap(v.box.querySelector("[data-voice-heard]")!);
    expect(v.state()).toBe("speaking");
    marked = "";
    await tap(v.box.querySelector("[data-voice-heard]")!);
    expect([v.state(), v.c.stopped, v.c.cancelled, v.box.querySelector("[data-voice-hint]")!.textContent]).toEqual(["listening", 0, 1, "Keep talking. I'll get to it right after this."]);
    // Listening, a press beside the buttons sends nothing.
    await tap(v.box.querySelector("[data-voice-heard]")!);
    expect([v.state(), v.c.asked.length]).toEqual(["listening", 1]);
    await v.leave();
  });

  it("keeps the focus in its window when a button goes that was pressed there, so that M is still heard", async () => {
    const v = await talk();
    v.c.onAsk = (said) => ((v.c.messages = [...v.c.messages, { role: "user", content: said }, pool({ askId: said, pending: true })]), true);
    await v.say("Plan the week");
    const cancel = v.box.querySelector("[data-voice-cancel]")!;
    cancel.focus();
    await act(async () => void (pressNode(cancel), await settle()));
    expect(v.box.querySelector("[data-voice-cancel]")).toBeNull();
    expect((globalThis.document as unknown as FakeDocument).activeElement).toBe(v.large());
    await v.leave();
  });

  it("shows what waits and what was not sent, with what can be done with them, and hands both on at the end", async () => {
    const kept = speaks(["en"], { mediaDevices: { getUserMedia: async () => ({ getTracks: () => tracks, getAudioTracks: () => tracks }) } });
    let writing = false;
    const v = await talk({ free: () => !writing });
    v.c.onAsk = (said) => ((writing = true), (v.c.messages = [...v.c.messages, { role: "user", content: said }, pool({ askId: said, pending: true })]), true);
    const ends = (over: Partial<VoiceMessage>) => ((writing = false), v.shows([...v.c.messages.slice(0, -1), { ...v.c.messages.at(-1)!, pending: false, ...over }]));
    const box = (what: string) => v.box.querySelector(`[data-voice-${what}]`);
    const press = (node: Parameters<typeof pressNode>[0]) => act(async () => void (pressNode(node), await vi.advanceTimersByTimeAsync(10)));
    await v.say("Plan the week");
    await press(v.large());
    await v.say("Add milk");
    expect(box("waiting")!.textContent).toBe("Right after this: Add milkDiscard");
    await v.pass(50);
    await v.say("Add soap");
    await press(box("waiting")!.querySelector("button")!);
    expect(box("waiting")).toBeNull();
    await v.pass(50);
    expect(v.state()).toBe("listening");
    await v.say("Add eggs");
    // Another language is chosen, and the microphone turned off: both hold for the chat that takes the place of this one.
    await press(box("mute")!);
    await act(async () => void (setVoiceLanguage("de"), await settle()));
    expect(kept[CHOSEN]).toBe("de");
    await ends({ content: "It is planned." });
    await v.pass(400);
    expect(v.c.asked).toEqual(["Plan the week", "Add eggs (said before)"]);
    await ends({ content: "Eggs are on the list." });
    await v.pass(400);
    expect([v.state(), box("language")!.getAttribute("data-voice-language"), box("mute")!.getAttribute("aria-label")]).toEqual(["muted", "de", "Unmute the microphone"]);
    // The end: what waits goes to the text field, and nothing is sent.
    await press(box("mute")!);
    await v.say("Und jetzt?");
    await press(v.large());
    await v.say("Noch etwas");
    await press(box("end")!);
    expect([v.c.left, v.c.asked.length]).toEqual([["Noch etwas"], 3]);
    await v.leave();
  });

  it("lets the speed of the voice be chosen, which counts from the next sentence and is kept on the device", async () => {
    const kept = speaks(["en"], { mediaDevices: { getUserMedia: async () => ({ getTracks: () => tracks, getAudioTracks: () => tracks }) } });
    const rates: unknown[] = [];
    const v = await talk({ effort: "Effort: Fast" });
    const { speechSynthesis } = globalThis.window as unknown as { speechSynthesis: { speak: (u: { text: string; rate?: number }) => void } };
    const { speak } = speechSynthesis;
    speechSynthesis.speak = (u) => (u.text && rates.push(u.rate), speak(u));
    answersPool(v);
    const choice = v.box.querySelector("[data-voice-speed]")!;
    expect(choice.querySelectorAll("option").map((o) => o.textContent)).toEqual(["0.75×", "0.9×", "Normal", "1.15×", "1.3×", "1.5×", "1.75×"]);
    const choose = (value: string) => act(async () => propsOf(choice.querySelector("select")!).onChange({ target: { value } }));
    await v.say("When does the pool open?");
    await v.shows([asks, pool({ pending: true, content: "It opens at nine. It" })]);
    await choose("1.5");
    await choose("9");
    await v.shows([asks, pool({ content: "It opens at nine. It closes at eight." })]);
    expect([rates, kept["whispmind-voice-speed"], choice.getAttribute("data-voice-speed")]).toEqual([[1, 1.5], "1.5", "1.5"]);
    expect(v.box.querySelector("[data-voice-effort]")!.textContent).toBe("Effort: Fast");
    await v.leave();
  });

  it("names the changes of an answer without words by their cards, and no more than three", async () => {
    const v = await talk();
    answersPool(v);
    const waiting = (title: string) =>
      ({
        proposal: { id: title, tool: "add_database_row", status: "open", undo: null, waits: ["off"] },
        place: { kind: "database", id: "d1", title: "Shopping", icon: null },
        changes: [{ kind: "row", cells: [{ property: { id: "n", name: "Name", type: "title", config: {}, position: 0 }, current: null, proposed: title, effect: "fill" }], markdown: "" }],
        problem: null,
      }) as unknown as NonNullable<VoiceMessage["changes"]>[number];
    await v.say("Put what is missing on the list");
    await v.shows([asks, pool({ answer: "a1", changes: ["Milk", "Eggs", "Bread", "Jam"].map(waiting) })]);
    expect(v.spoken).toEqual(["Add to Shopping: Milk.", "Add to Shopping: Eggs.", "Add to Shopping: Bread.", "And one more.", "There are 4 suggested changes. Each is only made when you press the button."]);
    await v.leave();
  });

  it("says after a no that it doesn't look on the web, and reads the answer that goes on after a press on the card of a typed question", async () => {
    const v = await talk();
    await v.shows([asks, pool({ consent })]);
    v.c.onAsk = () => ((v.c.messages = [asks, pool({ pending: true })]), true);
    await v.say("No");
    await v.pass(100);
    expect(v.spoken).toEqual(["All right, not on the web."]);
    await v.shows([asks, pool({ content: "Then I don't know." })]);
    expect([v.spoken.slice(1), v.state()]).toEqual([["Then I don't know."], "listening"]);

    // Another typed question waits, and its card is pressed while the person is listened to.
    const before = [asks, pool({ content: "Then I don't know." }), { role: "user" as const, content: "And the prices?" }];
    const prices = (over: Partial<VoiceMessage>): VoiceMessage => ({ role: "assistant", askId: "a2", content: "", ...over });
    await v.shows([...before, prices({ consent })]);
    expect(v.state()).toBe("listening");
    await v.shows([...before, prices({ askId: "a9", pending: true })]);
    expect([v.state(), v.spoken.length]).toEqual(["thinking", 2]);
    await v.shows([...before, prices({ askId: "a9", content: "Five francs." })]);
    expect([v.spoken.slice(2), v.state()]).toEqual([["Okay.", "Five francs."], "listening"]);
    await v.leave();
  });

  it("goes on with an answer to its end when another language is chosen meanwhile, and then listens in that one", async () => {
    speaks(["en"], { mediaDevices: { getUserMedia: async () => ({ getTracks: () => tracks, getAudioTracks: () => tracks }) } });
    const lang: string[] = [];
    let said = "";
    const v = await talk({ request: async (path) => (lang.push(path), Response.json({ text: said })) });
    const say = async (words: string) => ((said = words), await v.say(words));
    // As the chat does: nothing is taken while an answer is written.
    v.c.onAsk = (words) => {
      if (v.c.messages.at(-1)?.pending) return false;
      v.c.messages = [...v.c.messages, { role: "user", content: words }, { role: "assistant", askId: `a${v.c.messages.length}`, content: "", pending: true }];
      return true;
    };
    const answers = (over: Partial<VoiceMessage>) => v.shows([...v.c.messages.slice(0, -1), { ...v.c.messages.at(-1)!, ...over }]);
    await say("When does the pool open?");
    await act(async () => void (setVoiceLanguage("de"), await settle()));
    expect(v.state()).toBe("thinking");
    v.c.slow = true;
    await answers({ content: "The pool opens at nine. It" });
    await act(async () => void (setVoiceLanguage("fr"), await settle()));
    expect([v.state(), v.c.cancelled]).toEqual(["speaking", 0]);
    v.c.slow = false;
    await act(async () => void (v.c.read(), await settle()));
    await answers({ content: "The pool opens at nine. It closes at eight.", pending: false });
    expect([v.spoken, v.state()]).toEqual([["The pool opens at nine.", "It closes at eight."], "listening"]);
    await say("Et demain ?");
    expect([lang, v.state(), v.c.asked]).toEqual([["/voice/text?lang=en", "/voice/text?lang=fr"], "thinking", ["When does the pool open?", "Et demain ?"]]);
    // A press listens while that answer is worked on, still in the language it was asked in; the next words after it are heard in the
    // one chosen then.
    await act(async () => void (setVoiceLanguage("it"), await settle()));
    await act(async () => void (pressNode(v.large()), await settle()));
    expect([v.c.stopped, v.state()]).toEqual([0, "listening"]);
    await answers({ content: "Demain aussi.", pending: false });
    expect([v.state(), v.box.querySelector("[data-voice-language]")!.getAttribute("data-voice-language")]).toEqual(["listening", "it"]);
    await say("E domani?");
    expect(lang.at(-1)).toBe("/voice/text?lang=it");
    await v.leave();
  });

  it("keeps the screen on while somebody talks with it and not while the microphone rests, also over a change of the language", async () => {
    const held: { released: number }[] = [];
    const request = vi.fn(async (_type: string) => {
      const one = { released: 0, release: async () => void one.released++ };
      held.push(one);
      return one;
    });
    speaks(["en"], { mediaDevices: { getUserMedia: async () => ({ getTracks: () => tracks, getAudioTracks: () => tracks }) }, wakeLock: { request } });
    const v = await talk();
    expect([request.mock.calls, held.map((one) => one.released), v.state()]).toEqual([[["screen"]], [0], "listening"]);
    await act(async () => void (setVoiceLanguage("de"), await settle()));
    expect([request.mock.calls.length, held.map((one) => one.released), v.state()]).toEqual([1, [0], "listening"]);
    // Nobody speaks, and the microphone rests: so may the screen, until they go on.
    await v.pass(IDLE_MS + 1000);
    expect([v.state(), held.map((one) => one.released)]).toEqual(["paused", [1]]);
    await act(async () => void (pressNode(v.large()), await settle()));
    expect([v.state(), held.map((one) => one.released)]).toEqual(["listening", [1, 0]]);
    // "End voice chat".
    await act(async () => void (pressNode(v.box.querySelector("[data-voice-end]")!), await settle()));
    expect(held.map((one) => one.released)).toEqual([1, 1]);
    await v.leave();
    expect(held.map((one) => one.released)).toEqual([1, 1]);
  });

  it("reads nothing of another conversation when the one it asked in is replaced, and lets go of the microphone", async () => {
    const v = await talk();
    v.c.onAsk = () => ((v.c.messages = [asks, pool({ pending: true })]), true);
    await v.say("When does the pool open?");
    await v.shows([asks, pool({ pending: true })]);
    expect(v.state()).toBe("thinking");
    await v.shows([{ role: "user", content: "What was on last week?" }, { role: "assistant", content: "The dentist, on Tuesday." }]);
    expect([v.state(), v.spoken]).toEqual(["paused", []]);
    expect(tracks[0]!.stop).toHaveBeenCalled();
    await v.leave();
  });

  it("lets go of the microphone at once, and still understands what was said to its end before", async () => {
    let written = (_: string) => {};
    const transcribe = vi.fn(() => new Promise<string>((resolve) => (written = resolve)));
    const ear = recorderEar({ context, seconds: 60, transcribe });
    expect(ear.steady).toBe(true);
    await ear.open();
    level = 0.2;
    const turn = ear.listen({});
    await vi.advanceTimersByTimeAsync(500);
    turn.finish();
    ear.rest();
    expect(tracks[0]!.stop).toHaveBeenCalledTimes(1);
    await settle();
    written("Hello.");
    expect(await turn.text).toBe("Hello.");
    // Half a sentence is forgotten, and sent nowhere.
    await ear.open();
    ear.listen({});
    await vi.advanceTimersByTimeAsync(500);
    ear.rest();
    await vi.advanceTimersByTimeAsync(5000);
    expect(transcribe).toHaveBeenCalledTimes(1);
    ear.close();
  });

  it("forgets the recording when it is closed, also while it is being understood", async () => {
    let signal: AbortSignal | null = null;
    const ear = recorderEar({ context, seconds: 60, transcribe: (_, s) => ((signal = s), new Promise<string>(() => {})) });
    await ear.open();
    level = 0.2;
    ear.listen({});
    await vi.advanceTimersByTimeAsync(500);
    ear.close();
    expect(tracks[0]!.stop).toHaveBeenCalled();
    await settle();
    expect(signal).toBeNull();

    tracks = [{ enabled: true, readyState: "live", stop: vi.fn() }];
    const second = recorderEar({ context, seconds: 60, transcribe: (_, s) => ((signal = s), new Promise<string>(() => {})) });
    await second.open();
    const turn = second.listen({});
    await vi.advanceTimersByTimeAsync(500);
    turn.finish();
    await settle();
    expect(signal!.aborted).toBe(false);
    second.close();
    expect(signal!.aborted).toBe(true);
  });

  it("says what is in the way: no HTTPS, a refusal, no microphone, one in use", async () => {
    const trouble = async () =>
      recorderEar({ context, seconds: 60, transcribe: async () => "" })
        .open()
        .then(
          () => null,
          (e: EarError) => [e.trouble, e.message],
        );
    allow(async () => null, false);
    expect(await trouble()).toEqual(["insecure", expect.stringContaining("HTTPS")]);
    // The page is safe, and the browser is what can't: it isn't told to open another address.
    allow(async () => null);
    vi.stubGlobal("MediaRecorder", undefined);
    expect(await trouble()).toEqual(["browser", expect.stringContaining("another browser")]);
    for (const [name, expected] of [["NotAllowedError", "denied"], ["NotFoundError", "none"], ["NotReadableError", "busy"]] as const) {
      allow(() => Promise.reject(new DOMException("", name)));
      expect((await trouble())![0]).toBe(expected);
    }
    // Given after it was closed: let go at once.
    let give = (_: unknown) => {};
    allow(() => new Promise((resolve) => (give = resolve)));
    const ear = recorderEar({ context, seconds: 60, transcribe: async () => "" });
    const opening = ear.open();
    ear.close();
    give({ getTracks: () => tracks, getAudioTracks: () => tracks });
    await opening;
    expect(tracks[0]!.stop).toHaveBeenCalled();
  });
});

describe("the browser's own recognition", () => {
  let made: Recognizer[];
  class Recognizer {
    lang = "";
    continuous = false;
    interimResults = false;
    onresult: ((e: unknown) => void) | null = null;
    onerror: ((e: { error: string }) => void) | null = null;
    onend: (() => void) | null = null;
    aborted = false;
    constructor() {
      made.push(this);
    }
    start() {}
    stop() {
      this.onend?.();
    }
    abort() {
      this.aborted = true;
    }
    hear(...texts: string[]) {
      this.onresult?.({ results: texts.map((transcript) => Object.assign([{ transcript }], { isFinal: true })) });
    }
  }
  const browser = (userAgent = "") => {
    made = [];
    vi.stubGlobal("window", Object.assign(new EventTarget(), { isSecureContext: true, webkitSpeechRecognition: Recognizer, setTimeout, clearTimeout }));
    vi.stubGlobal("navigator", { userAgent, mediaDevices: { getUserMedia: () => {} } });
  };

  it("shows what it understands as it goes, in the language spoken, and ends the turn at the pause", async () => {
    browser();
    // The interface is in English and the device speaks French: French is listened in, in two letters.
    speaks(["fr-CA", "en"], { mediaDevices: { getUserMedia: () => {} } });
    const ear = recognitionEar({ seconds: 60 });
    await ear.open();
    const heard: string[] = [];
    const turn = ear.listen({ heard: (text) => heard.push(text) });
    expect(made[0]).toMatchObject({ lang: "fr", continuous: true, interimResults: true });
    // It gives up by itself after a silence, and is begun again.
    await vi.advanceTimersByTimeAsync(8000);
    made[0]!.onerror!({ error: "no-speech" });
    made[0]!.onend!();
    expect(made).toHaveLength(2);
    made[1]!.hear("Que reste");
    await vi.advanceTimersByTimeAsync(1000);
    made[1]!.hear("Que reste-t-il", "à faire");
    await vi.advanceTimersByTimeAsync(WORDS_PAUSE_MS + 10);
    expect(await turn.text).toBe("Que reste-t-il à faire");
    expect(heard).toEqual(["Que reste", "Que reste-t-il à faire"]);
    // An ear is one of its language. Another one is chosen: the next ear hears in that one, and with the interface's where
    // neither the person nor the device says anything.
    setVoiceLanguage("de");
    void ear.listen({});
    expect(made.at(-1)!.lang).toBe("fr");
    const voice = { listen: "browser", speak: "device", host: null, seconds: 60 } as const;
    const other = makeEar(voice, async () => new Response("{}"));
    void other.listen({});
    expect(made.at(-1)!.lang).toBe("de");
    speaks([], { mediaDevices: { getUserMedia: () => {} } });
    locale = "es";
    const plain = makeEar(voice, async () => new Response("{}"));
    void plain.listen({});
    expect(made.at(-1)!.lang).toBe("es");
    // Browsers list Turkish and Arabic by their regions only: the device's own, else Egypt's.
    const regions = [];
    for (const [language, tags] of [["tr", ["de-DE"]], ["ar", ["de-DE"]], ["ar", ["ar"]], ["ar", ["en-US", "ar-LB"]]] as const) {
      speaks([...tags], { mediaDevices: { getUserMedia: () => {} } });
      setVoiceLanguage(language);
      const one = makeEar(voice, async () => new Response("{}"));
      void one.listen({});
      regions.push(made.at(-1)!.lang);
      one.close();
    }
    expect(regions).toEqual(["tr-TR", "ar-EG", "ar-EG", "ar-LB"]);
    for (const one of [ear, other, plain]) one.close();
  });

  it("ends with no words after one quiet session where it is told to, and lets the last words of a finished turn come", async () => {
    browser();
    const ear = recognitionEar({ seconds: 60 });
    expect(ear.steady).toBeUndefined();
    await ear.open();
    const quiet = ear.listen({}, { once: true });
    await vi.advanceTimersByTimeAsync(8000);
    made[0]!.onend!();
    expect([await quiet.text, made.length]).toEqual(["", 1]);
    // Turned off in the moment between the end of a turn and its last words.
    const turn = ear.listen({}, { once: true });
    made[1]!.hear("Add");
    made[1]!.stop = () => {};
    turn.finish();
    ear.rest();
    made[1]!.hear("Add milk");
    made[1]!.onend!();
    expect([await turn.text, made[1]!.aborted]).toEqual(["Add milk", true]);
    // In the middle of a sentence, it is forgotten.
    ear.listen({});
    made[2]!.hear("Add eggs");
    ear.rest();
    expect([made[2]!.aborted, made[2]!.onresult]).toEqual([true, null]);
    ear.close();
  });

  it("is told to stop when the microphone is turned off, and what it makes of the last words is sent, also where it had told of none", async () => {
    for (const [before, after, asks] of [["What is", "What is left?", ["What is left?"]], ["", "Yes", ["Yes"]], ["", "", []], ["What is left", null, ["What is left"]]] as const) {
      browser();
      const ear = recognitionEar({ seconds: 60 });
      const asked: string[] = [];
      const chat = createVoiceChat({ ear, mouth: () => ({ add: () => {}, end: () => {}, stop: () => {}, hold: () => {}, go: () => {}, saying: () => ({ now: "", around: "" }) }), ready: () => true, ask: async (question) => (asked.push(question), true), stopAnswer: () => {}, describe: String });
      await chat.start();
      const stop = (made[0]!.stop = vi.fn());
      if (before) made[0]!.hear(before);
      chat.mute();
      expect([before, chat.shown().state, stop.mock.calls.length, made[0]!.aborted]).toEqual([before, "thinking", 1, false]);
      // Turned on again at once, it takes the words of nobody twice.
      if (after === "Yes") chat.mute();
      if (after) made[0]!.hear(after);
      // A browser may say nothing of its end: what it had told of is all there is then.
      if (after !== null) made[0]!.onend!();
      await vi.advanceTimersByTimeAsync(1600);
      expect([asked, made.length, chat.shown().state]).toEqual([asks, after === "Yes" ? 2 : 1, after === "Yes" ? "listening" : asks.length ? "thinking" : "muted"]);
      chat.end();
    }
  });

  it("counts the pause from the last word, and not from when the browser is sure of it, and waits for nothing more then", async () => {
    browser();
    const ear = recognitionEar({ seconds: 60 });
    await ear.open();
    const over = vi.fn();
    const turn = ear.listen({ over });
    const hears = (text: string, isFinal: boolean) => made[0]!.onresult!({ results: [Object.assign([{ transcript: text }], { isFinal })] });
    // One that says nothing of its end.
    made[0]!.stop = () => {};
    hears("was steht", false);
    await vi.advanceTimersByTimeAsync(400);
    hears("was steht heute an", false);
    await vi.advanceTimersByTimeAsync(1000);
    hears("Was steht heute an?", true);
    await vi.advanceTimersByTimeAsync(WORDS_PAUSE_MS - 1000 - 10);
    expect(over).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20);
    expect([over.mock.calls.length, await turn.text, made[0]!.aborted]).toEqual([1, "Was steht heute an?", true]);
    // Who thinks for a moment isn't cut off: the next word is told of only once it was said.
    const thinks = ear.listen({});
    made[1]!.stop = () => {};
    const goesOn = (words: string) => made[1]!.onresult!({ results: [Object.assign([{ transcript: words }], { isFinal: true })] });
    goesOn("Der Elektriker kommt morgen früh um");
    await vi.advanceTimersByTimeAsync(PAUSE_MS + 400);
    goesOn("Der Elektriker kommt morgen früh um acht");
    await vi.advanceTimersByTimeAsync(WORDS_PAUSE_MS + 10);
    expect(await thinks.text).toBe("Der Elektriker kommt morgen früh um acht");
    // A word more is one, also a second later; and what it isn't sure of may still change.
    const more = ear.listen({});
    const text = vi.fn();
    void more.text.then(text);
    made[2]!.stop = () => {};
    const again = (words: string) => made[2]!.onresult!({ results: [Object.assign([{ transcript: words }], { isFinal: false })] });
    again("Und");
    await vi.advanceTimersByTimeAsync(1000);
    again("Und morgen");
    await vi.advanceTimersByTimeAsync(WORDS_PAUSE_MS + 10);
    expect(text).not.toHaveBeenCalled();
    again("Und morgen?");
    made[2]!.onend!();
    expect(await more.text).toBe("Und morgen?");
    ear.close();
  });

  it("gives up after two minutes without a word, however often the browser ends and is begun again", async () => {
    browser();
    const ear = recognitionEar({ seconds: 60 });
    await ear.open();
    const ended = vi.fn();
    ear.listen({}).text.catch(ended);
    for (let at = 8000; at < IDLE_MS; at += 8000) {
      await vi.advanceTimersByTimeAsync(8000);
      made.at(-1)!.onerror!({ error: "no-speech" });
      made.at(-1)!.onend!();
    }
    expect(ended).not.toHaveBeenCalled();
    const sessions = made.length;
    await vi.advanceTimersByTimeAsync(8000);
    expect(ended).toHaveBeenCalledWith(expect.objectContaining({ trouble: "idle" }));
    expect(made.at(-1)!.aborted).toBe(true);
    expect(made).toHaveLength(sessions);

    // Somebody who speaks late is heard to the end.
    const late = ear.listen({});
    await vi.advanceTimersByTimeAsync(IDLE_MS - 500);
    made.at(-1)!.hear("Here");
    await vi.advanceTimersByTimeAsync(WORDS_PAUSE_MS + 10);
    expect(await late.text).toBe("Here");
    ear.close();
  });

  it("takes each sentence for a turn on Android, and says when it doesn't work", async () => {
    browser("Mozilla/5.0 (Linux; Android 15)");
    const ear = recognitionEar({ seconds: 60 });
    await ear.open();
    const turn = ear.listen({});
    expect(made[0]!.continuous).toBe(false);
    made[0]!.hear("What is left");
    made[0]!.onend!();
    expect(await turn.text).toBe("What is left");
    expect(made).toHaveLength(1);

    for (const [error, trouble] of [["not-allowed", "denied"], ["audio-capture", "none"], ["network", "browser"], ["service-not-allowed", "browser"]] as const) {
      const failing = ear.listen({});
      made.at(-1)!.onerror!({ error });
      await expect(failing.text).rejects.toMatchObject({ trouble });
      expect(made.at(-1)!.aborted).toBe(true);
    }
    // One that ends at once, over and over, is not begun for ever.
    const broken = ear.listen({});
    const from = made.length;
    for (let i = 0; i < 3; i++) made.at(-1)!.onend?.();
    await expect(broken.text).rejects.toMatchObject({ trouble: "browser" });
    expect(made.length).toBeLessThanOrEqual(from + 2);

    const left = ear.listen({});
    ear.close();
    expect(made.at(-1)!.aborted).toBe(true);
    void left;
  });

  it("begins again each time the browser ends it, and hears one command to its end: no word is lost, and none comes twice", async () => {
    browser("Mozilla/5.0 (Linux; Android 15)");
    const ear = recognitionEar({ seconds: 60, holds: true });
    await ear.open();
    const heard: string[] = [];
    const speaking = vi.fn();
    const over = vi.fn();
    const turn = ear.listen({ heard: (text) => heard.push(text), speaking, over });
    const words = ["Move", "the dentist", "to Friday", "and call", "Anna", "about the", "garden", "fence"];
    // The browser ends eight sessions, some of them in a moment. Between two words, the person thinks for long.
    for (const [i, word] of words.entries()) {
      if (i % 2) await vi.advanceTimersByTimeAsync(9000);
      made.at(-1)!.hear(word);
      made.at(-1)!.onend!();
      if (i % 3) continue;
      await vi.advanceTimersByTimeAsync(5000);
      made.at(-1)!.onerror!({ error: "no-speech" });
      made.at(-1)!.onend!();
    }
    await vi.advanceTimersByTimeAsync(IDLE_MS + 60_000);
    expect([over.mock.calls.length, speaking.mock.calls.length, heard.at(-1)]).toEqual([0, 8, "Move the dentist to Friday and call Anna about the garden fence"]);
    turn.finish();
    expect(await turn.text).toBe(heard.at(-1));
    ear.close();
    expect(made.at(-1)!.onresult).toBeNull();
  });

  it("is offered only where the browser has it", () => {
    const voice = { listen: "browser", speak: "device", host: null, seconds: 60 } as const;
    browser();
    expect(canVoice(voice)).toBe(true);
    vi.stubGlobal("window", {});
    expect(canVoice(voice)).toBe(false);
    // A speech service needs a recording, which not every browser can make.
    expect(canVoice({ ...voice, listen: "service" })).toBe(false);
    vi.stubGlobal("MediaRecorder", class {});
    expect(canVoice({ ...voice, listen: "service" })).toBe(true);
    expect(canVoice({ ...voice, listen: null })).toBe(false);
    expect(canVoice(undefined)).toBe(false);
  });

  it("goes nowhere else than the note says, which names both services where one reads aloud and another one listens", () => {
    const voice: VoiceInfo = { listen: "service", speak: "service", host: "hears.example", seconds: 60 };
    browser();
    vi.stubGlobal("MediaRecorder", class {});
    expect(whereTo(voice)).toBe("What you say, and the answers read aloud, are sent to hears.example. No sound is kept here.");
    const two: VoiceInfo = { ...voice, speakHost: "reads.example" };
    expect(whereTo(two)).toBe("What you say is sent to hears.example to become text, the answers read aloud to reads.example. No sound is kept here.");
    expect(whereTo({ ...two, speak: "device", speakHost: undefined })).toContain("What you say is sent to hears.example");
    // The browser listens, and a service reads: what is said goes to none.
    const reads: VoiceInfo = { ...two, listen: "browser", host: null };
    expect([canVoice(reads), whereTo(reads)]).toEqual([true, "The answers read aloud are sent to reads.example. No sound is kept here."]);
    // A browser that can't record says nothing to a service, and has answers read by one.
    vi.stubGlobal("MediaRecorder", undefined);
    expect(whereTo(two)).toBe("The answers read aloud are sent to reads.example. No sound is kept here.");
    expect(whereTo({ ...voice, listen: "browser", speak: "device", host: null })).toBe("");
  });
});

describe("the voice", () => {
  const voices = [
    { lang: "en-US", localService: true, default: true, name: "A" },
    { lang: "de-DE", localService: false, default: false, name: "Remote" },
    { lang: "de_AT", localService: true, default: false, name: "B" },
  ] as unknown as SpeechSynthesisVoice[];
  let spoken: string[];
  let cancelled: number;
  let utterance: { onend: (() => void) | null } | null;
  /** The page's voices; what is spoken ends when `utterance.onend` is called. */
  const device = (list = voices) => {
    spoken = [];
    cancelled = 0;
    vi.stubGlobal("SpeechSynthesisUtterance", class {
      onend = null;
      constructor(public text: string) {}
    });
    vi.stubGlobal("window", {
      setTimeout,
      clearTimeout,
      speechSynthesis: { getVoices: () => list, speak: (u: { text: string; onend: null }) => ((utterance = u), spoken.push(u.text)), cancel: () => cancelled++ },
    });
  };
  const told = () => {
    const log: string[] = [];
    return { log, on: { onStart: () => log.push("start"), onQuiet: () => log.push("quiet"), onDone: () => log.push("done"), onFallback: (e: unknown) => log.push(`fallback ${(e as Error).message}`), onSilent: (e?: unknown) => log.push(e ? `silent after ${(e as Error).message}` : "silent") } };
  };
  /** Sounds that end when `next` is called. */
  const player = () => {
    const nodes: { onended: (() => void) | null; stopped: boolean }[] = [];
    const context = {
      state: "running",
      destination: {},
      resume: async () => {},
      decodeAudioData: async (data: ArrayBuffer) => new TextDecoder().decode(data),
      createBufferSource: () => {
        const node = { onended: null, stopped: false, buffer: null, connect: () => {}, start: () => {}, stop: () => (node.stopped = true) };
        nodes.push(node);
        return node;
      },
    } as unknown as AudioContext;
    return { context: () => context, nodes, next: async () => (nodes.at(-1)!.onended!(), settle()) };
  };

  it("of the device is one of the language spoken that works without its maker's servers", async () => {
    expect(deviceVoice(voices, "en")?.name).toBe("A");
    expect(deviceVoice(voices, "de")?.name).toBe("B");
    expect(deviceVoice(voices, "fr")).toBeNull();

    // German is spoken to an interface in English: a German voice reads, and the one named when the mouth is made.
    device();
    speaks(["de-DE"]);
    const german = createMouth({ ...told().on, fetchSound: null, context: () => null as never });
    german.add(["Eins."]);
    await settle();
    expect([spoken, (utterance as unknown as { voice: { name: string } }).voice.name]).toEqual([["Eins."], "B"]);
    german.stop();
    const named = createMouth({ ...told().on, language: "en", fetchSound: null, context: () => null as never });
    named.add(["One."]);
    await settle();
    expect((utterance as unknown as { voice: { name: string } }).voice.name).toBe("A");
    named.stop();
    vi.stubGlobal("navigator", { userAgent: "" });

    device();
    const { log, on } = told();
    const mouth = createMouth({ ...on, fetchSound: null, context: () => null as never });
    mouth.add(["One.", "Two."]);
    await settle();
    expect(spoken).toEqual(["One."]);
    utterance!.onend!();
    await settle();
    utterance!.onend!();
    await settle();
    expect(spoken).toEqual(["One.", "Two."]);
    // All that it was given is read: it says that it is quiet, and that it is heard again when more comes.
    expect(log).toEqual(["start", "quiet"]);
    mouth.add(["Three."]);
    mouth.end();
    await settle();
    utterance!.onend!();
    await settle();
    expect(log).toEqual(["start", "quiet", "start", "done"]);

    // None for the language: the answer is only shown, and the chat goes on.
    locale = "fr";
    const silent = told();
    const none = createMouth({ ...silent.on, fetchSound: null, context: () => null as never });
    none.add(["Un.", "Deux."]);
    none.end();
    await settle();
    expect(silent.log).toEqual(["silent", "done"]);
  });

  /** A service that takes so long for each piece, and a page that plays them, fifteen characters in a second: both in the time of the test. */
  const service = (takes: (characters: number) => number) => {
    const asked: string[] = [];
    /** How long nothing was heard between two pieces (ms). */
    let silence = 0;
    let over = 0;
    const seconds = (sound: ArrayBuffer) => sound.byteLength / 15;
    const from = Date.now();
    const context = {
      state: "running",
      destination: {},
      get currentTime() {
        return (Date.now() - from) / 1000;
      },
      decodeAudioData: async (data: ArrayBuffer) => ({ duration: seconds(data) }),
      createBufferSource: () => {
        const node = { onended: null as (() => void) | null, buffer: null as { duration: number } | null, connect: () => {}, stop: () => {}, start };
        function start() {
          if (over) silence += Date.now() - over;
          setTimeout(() => ((over = Date.now()), node.onended?.()), node.buffer!.duration * 1000);
        }
        return node;
      },
    } as unknown as AudioContext;
    const fetchSound = async (text: string) => {
      asked.push(text);
      await new Promise((resolve) => setTimeout(resolve, takes(text.length)));
      return new ArrayBuffer(text.length);
    };
    return { asked, fetchSound, context: () => context, silence: () => silence };
  };
  /** Sentences that are so long together. */
  const sentences = (length: number) => {
    const all: string[] = [];
    for (let left = length, i = 0; left > 0; i++) {
      const next = Math.min(left, [70, 45, 95, 60, 80][i % 5]!);
      all.push(`${"x".repeat(Math.max(1, next - 1))}.`);
      left -= next + 1;
    }
    return all;
  };

  it("of the service begins with a short piece, and asks for few and long ones after it, without a silence between two", async () => {
    device();
    speaks(["en"]);
    /** How many pieces an answer takes: one that is there, or (`written`) one of which so many characters are written each second. */
    const pieces = async (length: number, written = 0, takes = (n: number) => 1200 + 6 * n) => {
      const { log, on } = told();
      const { asked, fetchSound, context, silence } = service(takes);
      const mouth = createMouth({ ...on, context, fetchSound });
      const all = sentences(length);
      let at = 0;
      for (const sentence of written ? all : []) setTimeout(() => mouth.add([sentence]), ((at += sentence.length) / written) * 1000);
      if (written) setTimeout(mouth.end, (at / written) * 1000 + 100);
      else (mouth.add(all), mouth.end());
      while (log.at(-1) !== "done") await vi.advanceTimersByTimeAsync(100);
      // All of it, in its order, and never more than the server takes.
      expect(asked.join(" ")).toBe(all.join(" "));
      expect(Math.max(...asked.map((text) => text.length))).toBeLessThanOrEqual(1000);
      expect(asked[0]!.length).toBeLessThanOrEqual(200);
      expect([length, written, log, silence()]).toEqual([length, written, ["start", "done"], 0]);
      return asked.length;
    };
    expect([await pieces(100), await pieces(400), await pieces(1000)]).toEqual([1, 2, 2]);
    expect([await pieces(100, 150), await pieces(400, 150), await pieces(1000, 150)]).toEqual([2, 3, 3]);
    // One that takes long gets shorter pieces, for as long as there is little to play.
    expect(await pieces(1000, 0, (n) => 2000 + 15 * n)).toBe(3);
  });

  it("of the service is asked for a few words only shortly before they are needed, as more may come, and for nothing once it is stopped", async () => {
    device();
    speaks(["en"]);
    const { on } = told();
    const { asked, fetchSound, context } = service(() => 1000);
    const mouth = createMouth({ ...on, context, fetchSound });
    mouth.add([`${"x".repeat(150)}.`]);
    await vi.advanceTimersByTimeAsync(1500);
    mouth.add(["Two."]);
    // Ten seconds to play.
    await vi.advanceTimersByTimeAsync(3000);
    mouth.add(["Three."]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(asked).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2500);
    expect(asked[1]).toBe("Two. Three.");
    mouth.add(["Four."]);
    mouth.stop();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(asked).toHaveLength(2);
  });

  it("of the service goes on at another speed from where it is, in the pitch it has", async () => {
    device();
    speaks(["en"]);
    const { log, on } = told();
    const { context, nodes, next } = player();
    const rate = 24_000;
    // Ten seconds of a hum.
    const samples = Float32Array.from({ length: 10 * rate }, (_, i) => Math.sin((2 * Math.PI * 150 * i) / rate));
    const buffer = (length: number, data = new Float32Array(length)) => ({ length, sampleRate: rate, numberOfChannels: 1, duration: length / rate, getChannelData: () => data });
    const sound = buffer(samples.length, samples);
    Object.assign(context(), { currentTime: 0, decodeAudioData: async () => sound, createBuffer: (_: number, length: number) => buffer(length) });
    const played = () => nodes.map((n) => (n as unknown as { buffer: { duration: number } }).buffer.duration);
    const mouth = createMouth({ ...on, context, fetchSound: async () => new ArrayBuffer(1) });
    mouth.add(["One."]);
    await settle();
    // As fast as the service has it: its very sound.
    expect((nodes[0] as unknown as { buffer: unknown }).buffer).toBe(sound);
    Object.assign(context(), { currentTime: 4 });
    setVoiceSpeed(1.5);
    expect([nodes.length, nodes[0]!.stopped, nodes[0]!.onended]).toEqual([2, true, null]);
    // Six of its ten seconds are left.
    expect(played()[1]).toBeCloseTo(4, 2);
    Object.assign(context(), { currentTime: 6 });
    setVoiceSpeed(0.75);
    expect(played()[2]).toBeCloseTo(4, 2);
    mouth.end();
    await next();
    expect(log).toEqual(["start", "done"]);
    // Nothing is played any more, and nothing begins again.
    setVoiceSpeed(1);
    expect(nodes).toHaveLength(3);
  });

  it("keeps its pitch and its length at every speed", () => {
    const rate = 24_000;
    // Like a vowel: a tone of 120 a second with its overtones, louder and softer.
    const vowel = Float32Array.from({ length: 3 * rate }, (_, i) => {
      const at = i / rate;
      return (0.6 + 0.4 * Math.sin(2 * Math.PI * 3 * at)) * [1, 2, 3, 4, 5].reduce((sum, n) => sum + Math.sin(2 * Math.PI * 120 * n * at) / n, 0) * 0.3;
    });
    /** How many times a second the sound repeats itself, in the middle of it. */
    const pitch = (samples: Float32Array) => {
      const from = Math.floor(samples.length / 2);
      let best = 0;
      let most = -Infinity;
      for (let lag = Math.floor(rate / 300); lag < rate / 60; lag++) {
        let sum = 0;
        for (let i = 0; i < 2400; i++) sum += samples[from + i]! * samples[from + i + lag]!;
        if (sum > most) [most, best] = [sum, lag];
      }
      return rate / best;
    };
    const loud = (samples: Float32Array) => Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
    expect(stretched([vowel], rate, 1)[0]).toBe(vowel);
    for (const speed of SPEEDS) {
      const [made] = stretched([vowel], rate, speed);
      expect(made!.length / vowel.length, String(speed)).toBeCloseTo(1 / speed, 3);
      expect(pitch(made!), String(speed)).toBeGreaterThan(117);
      expect(pitch(made!), String(speed)).toBeLessThan(123);
      // No wave is broken where two pieces meet: that would take away from its loudness.
      expect(loud(made!) / loud(vowel), String(speed)).toBeGreaterThan(0.95);
      expect(loud(made!) / loud(vowel), String(speed)).toBeLessThan(1.05);
    }
    expect(stretched([], rate, 1.5)).toEqual([]);
    expect(stretched([new Float32Array(10)], rate, 1.5)[0]).toHaveLength(7);
  });

  it("of the device goes on with what the service could not read", async () => {
    device();
    const { log, on } = told();
    const { context } = player();
    const mouth = createMouth({ ...on, context, fetchSound: async () => Promise.reject(new Error("used up")) });
    mouth.add(["One", "Two."]);
    mouth.end();
    await settle();
    expect(log).toEqual(["fallback used up", "start"]);
    // Sentence by sentence: a voice of the device can only be stopped between two.
    expect(spoken).toEqual(["One"]);
    utterance!.onend!();
    await settle();
    expect(spoken).toEqual(["One", "Two."]);
    mouth.stop();
    expect(cancelled).toBe(1);
  });

  it("of the device reads only the piece that the service refuses as such, and the service goes on after it", async () => {
    device();
    speaks(["en"]);
    const { log, on } = told();
    const { asked, fetchSound, context } = service(() => 100);
    const mouth = createMouth({ ...on, context, onlyThis: (e) => (e as Error).message === "not this", fetchSound: async (text) => (text.startsWith("Two") ? Promise.reject(new Error("not this")) : fetchSound(text)) });
    const long = (word: string, length = 180) => `${word} ${"x".repeat(length)}.`;
    mouth.add([long("One"), long("Two"), long("Three", 900)]);
    mouth.end();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(spoken).toEqual([long("Two")]);
    utterance!.onend!();
    await vi.advanceTimersByTimeAsync(80_000);
    expect([spoken.length, asked, log]).toEqual([1, [long("One"), long("Three", 900)], ["start", "fallback not this", "done"]]);
  });

  it("of the device reads at once while the service is left alone, and the service where the device has none", async () => {
    device();
    speaks(["en"]);
    const first = told();
    const { asked, fetchSound, context } = service(() => 100);
    const mouth = createMouth({ ...first.on, context, fetchSound, away: true });
    mouth.add(["One."]);
    mouth.end();
    await settle();
    // It was said before that the service doesn't answer.
    expect([spoken, asked, first.log]).toEqual([["One."], [], ["start"]]);
    mouth.stop();
    device([]);
    const second = told();
    const other = createMouth({ ...second.on, context, fetchSound, away: true });
    other.add(["One."]);
    other.end();
    await vi.advanceTimersByTimeAsync(3000);
    expect([spoken, asked, second.log]).toEqual([[], ["One."], ["start", "done"]]);
  });

  it("says that the service failed also where the device has no voice to go on with", async () => {
    device([]);
    const { log, on } = told();
    const { context } = player();
    const mouth = createMouth({ ...on, context, fetchSound: async () => Promise.reject(new Error("used up")) });
    mouth.add(["One."]);
    mouth.end();
    await vi.advanceTimersByTimeAsync(1100);
    expect(log).toEqual(["fallback used up", "silent after used up", "done"]);
    expect(spoken).toEqual([]);
  });

  it("of the device reads where the page can't be heard, instead of waiting for a sound without an end", async () => {
    device();
    const { log, on } = told();
    const { context, nodes } = player();
    Object.assign(context(), { state: "suspended", resume: () => new Promise(() => {}) });
    const mouth = createMouth({ ...on, context, fetchSound: async (text) => new TextEncoder().encode(text).buffer as ArrayBuffer });
    mouth.add(["One."]);
    mouth.end();
    await vi.advanceTimersByTimeAsync(1100);
    expect(nodes).toHaveLength(0);
    expect(log).toEqual(["fallback This browser can't play the sound here.", "start"]);
    expect(spoken).toEqual(["One."]);
    mouth.stop();
  });

  it("is silent at once when it is stopped, and says nothing more", async () => {
    device();
    const { log, on } = told();
    const { context, nodes } = player();
    let signal: AbortSignal | null = null;
    const mouth = createMouth({ ...on, context, fetchSound: async (text, s) => ((signal = s), new TextEncoder().encode(text).buffer as ArrayBuffer) });
    mouth.add(["One.", "Two."]);
    await settle();
    const playing = nodes[0]!;
    mouth.stop();
    expect(playing.stopped).toBe(true);
    expect(playing.onended).toBeNull();
    expect(signal!.aborted).toBe(true);
    mouth.add(["Three."]);
    mouth.end();
    await settle();
    expect(nodes).toHaveLength(1);
    expect(log).toEqual(["start"]);
  });
});

describe("the voice of the speech service", () => {
  const voice: VoiceInfo = { listen: "service", speak: "service", host: "reads.example", seconds: 60 };
  const on = () => ({ onStart: () => {}, onDone: () => {}, onFallback: vi.fn(), onSilent: () => {} });
  const refusal = (details: object) => Object.assign(new Error("None answers."), { details });
  beforeEach(() => {
    speaks(["en"]);
    const context = {
      state: "running",
      destination: {},
      currentTime: 0,
      resume: async () => {},
      close: async () => {},
      decodeAudioData: async (data: ArrayBuffer) => ({ duration: data.byteLength }),
      // Over at once.
      createBufferSource: () => {
        const node = { onended: null as (() => void) | null, connect: () => {}, stop: () => {}, start: () => void setTimeout(() => node.onended?.()) };
        return node;
      },
    };
    vi.stubGlobal("window", { setTimeout, clearTimeout, AudioContext: function () { return context; } });
  });
  afterEach(() => sleepSound());

  it("stays the same for all that belongs to one answer, and may be another one for the next", async () => {
    const bodies: unknown[] = [];
    let by = "a/second:free";
    const request: VoiceRequest = async (_, { body }) => (bodies.push(body), new Response("a sound", { headers: { "x-voice-model": encodeURIComponent(by) } }));
    const read = async (same: SameVoice, text: string) => {
      const mouth = makeMouth(voice, request, on(), "en", same);
      mouth.add([text]);
      mouth.end();
      await vi.advanceTimersByTimeAsync(10);
    };
    const answer: SameVoice = {};
    await read(answer, "One moment.");
    by = "a/first:free";
    await read(answer, "Two tasks.");
    await read({}, "Another answer.");
    expect(bodies).toEqual([{ text: "One moment.", stream: true }, { text: "Two tasks.", stream: true, model: "a/second:free" }, { text: "Another answer.", stream: true }]);
  });

  it("is asked once for a short sentence that comes again and again, for some minutes, and again for another voice, and for one that broke off", async () => {
    const often = { ...voice, speakHost: "often.example" };
    const asked: string[] = [];
    let by = "a/first:free";
    let breaks = false;
    const request: VoiceRequest = async (_, { body }) => {
      asked.push((body as { text: string }).text);
      const sound = new ReadableStream({ start: (to) => (to.enqueue(new Uint8Array(16_000)), breaks ? to.error(new TypeError("network error")) : to.close()) });
      breaks = false;
      return new Response(sound, { headers: { "x-voice-samples": "8000 1", "x-voice-model": encodeURIComponent(by) } });
    };
    const told = on();
    const read = async (text: string, same: SameVoice = {}) => {
      asked.length = 0;
      let done = false;
      const mouth = makeMouth(often, request, { ...told, onDone: () => (done = true) }, "en", same);
      mouth.add([text]);
      mouth.end();
      await vi.advanceTimersByTimeAsync(50);
      expect([done, told.onFallback.mock.calls.length]).toEqual([true, 0]);
      return [asked.length, same.model];
    };
    const made = "Done. Say “undo” to take it back.";
    expect(await read(made)).toEqual([1, "a/first:free"]);
    expect(await read(made)).toEqual([0, "a/first:free"]);
    // What stands before it was read by another one.
    by = "a/second:free";
    expect(await read(made, { model: "a/second:free" })).toEqual([1, "a/second:free"]);
    expect(await read(made, { model: "a/second:free" })).toEqual([0, "a/second:free"]);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(await read(made)).toEqual([1, "a/second:free"]);
    // A long one is hardly ever the same again, and is large.
    const long = "Two tasks are left. ".repeat(8).trim();
    expect([await read(long), await read(long)]).toEqual([[1, "a/second:free"], [1, "a/second:free"]]);
    for (let n = 0; n < 12; n++) await read(`Number ${n}.`);
    expect(await read(made)).toEqual([1, "a/second:free"]);
    breaks = true;
    expect([await read("Cut off."), await read("Cut off.")]).toEqual([[2, "a/second:free"], [0, "a/second:free"]]);
  });

  it("isn't asked again before the time that it names, while a voice of the device reads, and is after it", async () => {
    const spoken: string[] = [];
    vi.stubGlobal("SpeechSynthesisUtterance", class {
      onend: (() => void) | null = null;
      constructor(public text: string) {}
    });
    Object.assign(globalThis.window, {
      speechSynthesis: { getVoices: () => [{ lang: "en-US", localService: true, default: true }], speak: (u: { text: string; onend: (() => void) | null }) => void (u.text && (spoken.push(u.text), setTimeout(() => u.onend?.()))), cancel: () => {} },
    });
    const elsewhere = { ...voice, speakHost: "away.example" };
    const asked: string[] = [];
    let fails: object | null = { kind: "rate_limited", device: true, retryAfter: 30 };
    const request: VoiceRequest = async (_, { body }) => {
      asked.push((body as { text: string }).text);
      if (fails) throw refusal(fails);
      return new Response("a sound");
    };
    const read = async (text: string) => {
      const told = on();
      const mouth = makeMouth(elsewhere, request, told, "en");
      mouth.add([text]);
      mouth.end();
      await vi.advanceTimersByTimeAsync(10);
      return told.onFallback.mock.calls.length;
    };
    // Said once: the next answer is read by the device without a word about it, and without a request.
    expect([await read("One."), await read("Two.")]).toEqual([1, 0]);
    expect([asked, spoken]).toEqual([["One."], ["One.", "Two."]]);
    await vi.advanceTimersByTimeAsync(30_000);
    fails = null;
    expect([await read("Three."), asked, spoken.length]).toEqual([0, ["One.", "Three."], 2]);
    // One text that is refused says nothing of the next one.
    fails = { kind: "refused" };
    await read("Four.");
    fails = null;
    await read("Five.");
    expect([asked.at(-1), spoken]).toEqual(["Five.", ["One.", "Two.", "Four."]]);
  });
});

describe("an answer read aloud at a press", () => {
  const de = { lang: "de-DE", localService: true, default: true };
  let spoken: { text: string; onend: (() => void) | null }[];
  let cancelled: number;
  let voices: object[];
  let changed: () => void;
  beforeEach(() => {
    locale = "de";
    spoken = [];
    cancelled = 0;
    voices = [de];
    const doc = new FakeDocument();
    vi.stubGlobal("document", Object.assign(doc, { visibilityState: "visible", addEventListener: () => {}, removeEventListener: () => {} }));
    vi.stubGlobal("SpeechSynthesisUtterance", class {
      onend = null;
      constructor(public text: string) {}
    });
    const speechSynthesis = {
      getVoices: () => voices,
      // The one without words only wakes the voice.
      speak: (u: { text: string; onend: null }) => void (u.text && spoken.push(u)),
      cancel: () => cancelled++,
      addEventListener: (_: string, listener: () => void) => (changed = listener),
      removeEventListener: () => {},
    };
    vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, setTimeout, clearTimeout, speechSynthesis }));
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  });
  const device: VoiceInfo = { listen: null, speak: "device", host: null, seconds: 60 };
  /** Two answers of a chat, as its panel draws them. */
  async function answers(over: object = {}, voice: VoiceInfo = device) {
    const { createRoot } = await import("react-dom/client");
    const box = (document as unknown as FakeDocument).body.appendChild((document as unknown as FakeDocument).createElement("div"));
    const root = createRoot(box as unknown as Element);
    const problems: (string | null)[] = [];
    function Chat() {
      const reads = useCanRead(voice);
      const one = (text: string) =>
        reads && React.createElement(ListenButton, { key: text, voice, request: vi.fn(), describe: (e: unknown) => (e as Error).message, text, onProblem: (p: string | null) => problems.push(p), ...over });
      return React.createElement("div", null, one("**Zwei** Aufgaben. Die erste ist fällig."), one("Eine andere."));
    }
    await act(async () => root.render(React.createElement(Chat)));
    const buttons = () => box.querySelectorAll("[data-voice-listen]");
    const click = (i: number) => act(async () => void (pressNode(buttons()[i]), await settle()));
    return { buttons, click, problems, states: () => buttons().map((b) => b.getAttribute("data-voice-listen")), leave: () => act(async () => root.unmount()) };
  }
  const over = (i: number) => act(async () => void (spoken[i]!.onend!(), await settle()));

  it("is read as in the voice chat, without a microphone, and its button stops it", async () => {
    const { buttons, click, states, problems, leave } = await answers();
    expect(buttons()[0]!.getAttribute("aria-label")).toBe("Vorlesen");
    await click(0);
    expect([states(), buttons()[0]!.getAttribute("aria-label")]).toEqual([["on", "off"], "Vorlesen stoppen"]);
    expect(spoken.map((u) => u.text)).toEqual(["Zwei Aufgaben."]);
    await over(0);
    await over(1);
    // Read to its end: the button is as before.
    expect(states()).toEqual(["off", "off"]);
    await click(0);
    await click(0);
    expect([states(), cancelled]).toEqual([["off", "off"], 1]);
    expect(problems).toEqual([null, null]);
    await leave();
  });

  it("is only one at a time, and ends with Escape, a hidden tab, the sign-out and the chat", async () => {
    const { click, states, leave } = await answers();
    await click(0);
    await click(1);
    expect([states(), spoken.at(-1)!.text]).toEqual([["off", "on"], "Eine andere."]);
    await act(async () => void globalThis.window.dispatchEvent(Object.assign(new Event("keydown"), { key: "Escape" })));
    expect(states()).toEqual(["off", "off"]);
    await click(0);
    await act(async () => endVoice());
    expect(states()).toEqual(["off", "off"]);
    await click(1);
    const before = cancelled;
    await leave();
    expect(cancelled).toBe(before + 1);
  });

  it("is offered as soon as the device has a voice for the language, and not without one", async () => {
    voices = [{ ...de, localService: false }, { ...de, lang: "en-US" }];
    const { buttons, leave } = await answers();
    expect(buttons()).toHaveLength(0);
    voices = [de];
    await act(async () => changed());
    expect(buttons()).toHaveLength(2);
    await leave();
  });

  it("is read in the language of the interface, whatever the device names first, unless one was chosen here", async () => {
    const en = { ...de, lang: "en-US" };
    voices = [en, de];
    speaks(["en-US", "de-DE"]);
    const { buttons, click, leave } = await answers();
    const voice = () => (spoken.at(-1) as unknown as { voice: { lang: string } }).voice.lang;
    await click(0);
    expect(voice()).toBe("de-DE");
    await click(0);
    await act(async () => void setVoiceLanguage("en"));
    await click(0);
    expect(voice()).toBe("en-US");
    await leave();
    // The device's own language takes no button away.
    speaks(["en-US", "de-DE"]);
    voices = [de];
    const again = await answers();
    expect([buttons().length, again.buttons().length]).toEqual([0, 2]);
    await again.leave();
  });

  it("says first that the service failed, and only then that the device has no voice", async () => {
    voices = [];
    const refused = vi.fn(async () => Promise.reject(new Error("Der Dienst ist gerade überlastet.")));
    const { click, problems, states, leave } = await answers({ request: refused }, { ...device, speak: "service", host: "speech.example.org" });
    await click(0);
    await act(async () => void (await vi.advanceTimersByTimeAsync(1100)));
    expect(refused).toHaveBeenCalledTimes(1);
    expect(problems.at(-1)).toBe("Der Sprachdienst konnte das nicht vorlesen. Der Dienst ist gerade überlastet. Dieses Gerät hat keine Stimme für deine Sprache, deshalb wird die Antwort nur angezeigt.");
    expect(states()).toEqual(["off", "off"]);
    await leave();
  });

  it("says in its own words what the browser says in English: an answer cut off, or no sound at all", async () => {
    voices = [de];
    const cutOff = { headers: new Headers(), arrayBuffer: () => Promise.reject(new TypeError("network error")), json: () => Promise.reject(new TypeError("network error")) } as unknown as Response;
    const { click, problems, leave } = await answers({ request: async () => cutOff }, { ...device, speak: "service", host: "speech.example.org" });
    await click(0);
    expect(problems).toEqual([null, `Der Sprachdienst konnte das nicht vorlesen. ${tIn("de", "ai.voice.badAnswer")}`]);
    await leave();
    const { context } = { context: () => ({ decodeAudioData: () => Promise.reject(new DOMException("Unable to decode audio data", "EncodingError")) }) as unknown as AudioContext };
    const said: string[] = [];
    const mouth = createMouth({ context, fetchSound: async () => new ArrayBuffer(8), onStart: () => {}, onDone: () => {}, onSilent: () => {}, onFallback: (e) => said.push((e as Error).message) });
    mouth.add(["Eins."]);
    await settle();
    expect(said).toEqual([tIn("de", "ai.voice.badAnswer")]);
    mouth.stop();
  });

  it("can't begin while the microphone is open", async () => {
    const { buttons, leave } = await answers({ disabled: true });
    expect(buttons().map((b) => b.hasAttribute("disabled"))).toEqual([true, true]);
    await leave();
  });
});

describe("what a command writes", () => {
  it("writes after what is in the field, and keeps what is typed meanwhile", () => {
    let field = "Ask Alex:";
    const { put, forget } = dictation(
      () => field,
      (value) => (field = value),
    );
    put("when is");
    expect(field).toBe("Ask Alex: when is");
    put("when is the move");
    expect(field).toBe("Ask Alex: when is the move");
    field = "Please ask Alex: when is the move";
    put("when is the move and who helps");
    expect(field).toBe("Please ask Alex: when is the move and who helps");
    forget();
    expect(field).toBe("Please ask Alex: when is the move");
  });
});

describe("the state in the assistant's settings", () => {
  const voice = { listen: null, speak: "device", host: null, seconds: 60 } as const;
  it("says whether the voice works, and what is missing when it doesn't", () => {
    expect(voiceStatus(voice, true, true)).toEqual({ ok: false, text: expect.stringContaining("a speech service that understands speech") });
    expect(voiceStatus(voice, true, false).text).toMatch(/a speech service that understands speech.*can't be read aloud on this device/);
    expect(voiceStatus({ ...voice, problem: "no_key" }, true, true)).toEqual({ ok: false, text: "Voice chat and voice command: off. The speech service has no key yet." });
    // Its model that reads aloud may well be set: it isn't said to be missing.
    expect(voiceStatus({ ...voice, problem: "no_key" }, true, false).text).toMatch(/no key yet\. This device has no voice for your language, so answers are only shown\.$/);
    expect(voiceStatus({ ...voice, listen: "service", host: "speech.example.org" }, true, true)).toEqual({ ok: true, text: expect.stringContaining("speech.example.org") });
    expect(voiceStatus({ ...voice, listen: "service", host: "speech.example.org" }, false, true)).toEqual({ ok: false, text: expect.stringContaining("HTTPS") });
    expect(voiceStatus({ ...voice, listen: "browser", problem: "bad_address" }, true, true)).toEqual({ ok: false, text: expect.stringMatching(/can't be read.*browser's own/) });
  });

  it("names the service that reads aloud where it is another one, and says what is wrong with it", () => {
    const both: VoiceSetup = { ...voice, listen: "service", host: "hears.example", speak: "service" };
    expect(voiceStatus(both, true, true).text).not.toContain("Answers");
    expect(voiceStatus({ ...both, speakHost: "reads.example" }, true, true)).toEqual({
      ok: true,
      text: "Voice chat and voice command: on, with the speech service at hears.example. Answers are read aloud by the speech service at reads.example.",
    });
    expect(voiceStatus({ ...both, listen: "browser", host: null, speakHost: "reads.example" }, true, true).text).toMatch(/browser's own.*reads\.example/);
    // Whether anything reads meanwhile depends on this device.
    const unread: VoiceSetup = { ...both, speak: "device", speakProblem: "no_model" };
    const on = "Voice chat and voice command: on, with the speech service at hears.example.";
    expect(voiceStatus(unread, true, true)).toEqual({ ok: false, text: `${on} Reading aloud: The speech service has no model yet. Until then a voice of the device reads.` });
    expect(voiceStatus(unread, true, false).text).toBe(
      `${on} Reading aloud: The speech service has no model yet. This device has no voice for your language, so answers are only shown.`,
    );
  });

  it("says which of two services a problem is about, and that nothing listens because of it", () => {
    const off: VoiceSetup = { ...voice, listen: null, problem: "bad_address", speak: "service", speakHost: "reads.example" };
    expect(voiceStatus(off, true, true)).toEqual({
      ok: false,
      text: "Voice chat and voice command: off. Understanding speech: The address of the speech service can't be read. It starts with https:// or http://. Answers are read aloud by the speech service at reads.example.",
    });
    expect(voiceStatus({ ...voice, problem: "no_key", speakProblem: "no_key" }, true, true).text).toBe(
      "Voice chat and voice command: off. Understanding speech: The speech service has no key yet. Reading aloud: The speech service has no key yet. Until then a voice of the device reads.",
    );
    // Only one that reads is set up: it isn't asked for again.
    expect(voiceStatus({ ...voice, speak: "service", speakHost: "reads.example" }, true, true).text).toMatch(/need a speech service that understands speech.*read aloud by the speech service at reads\.example/);
  });
});
