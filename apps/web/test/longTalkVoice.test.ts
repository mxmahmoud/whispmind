import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, tIn } from "@whispmind/shared";
import { createVoiceChat, type VoiceAnswer } from "../src/ai/voice/chat";
import type { Ear, EarEvents, Turn } from "../src/ai/voice/ear";
import type { MouthOptions } from "../src/ai/voice/mouth";

/**
 * A long talk by voice, on the clock: answers that take as long as they do on a small server with a model that thinks hard, a voice
 * that takes its time for each sentence, and a person who speaks in between. What is said, and when, is in `log`.
 */

setLocaleResolver(() => "en");
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("navigator", { userAgent: "" });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const S = 1000;
/** How long a voice takes for a sentence (ms). */
const takes = (sentence: string) => 600 + sentence.length * 65;
const says = (key: Parameters<typeof tIn>[1], params?: Record<string, string | number>) => tIn("en", key, params);

interface Said {
  /** When it began and ended, from the last question on (s). */
  from: number;
  to: number;
  what: string;
}

/** `steady`: the microphone stays open, as with a speech service; else it hears in sessions of eight seconds. */
function talk(steady: boolean) {
  let asked = 0;
  const at = () => (Date.now() - asked) / S;
  const log: Said[] = [];
  /** When it listened, and until when. */
  const open: { from: number; to: number | null }[] = [];
  const questions: string[] = [];
  let stopped = 0;
  let over: ((taken: boolean) => void) | null = null;
  let hears: { events: EarEvents; settle: (text: string) => void; spoken?: boolean } | null = null;
  const shut = () => {
    hears = null;
    if (open.at(-1)?.to === null) open.at(-1)!.to = at();
  };

  const ear: Ear = {
    ...(steady ? { steady } : {}),
    open: async () => {},
    listen(events, { once } = {}): Turn {
      expect(speaking, "it speaks while it listens").toBe(false);
      open.push({ from: at(), to: null });
      let settle!: (text: string) => void;
      const text = new Promise<string>((resolve) => (settle = resolve));
      const mine: NonNullable<typeof hears> = (hears = { events, settle });
      if (once && !steady) setTimeout(() => hears === mine && !mine.spoken && (shut(), settle("")), 8 * S);
      return { text, finish: () => {}, drop: () => void (hears === mine && shut()) };
    },
    rest: shut,
    close: shut,
  };
  let speaking = false;
  const mouth = (on: Omit<MouthOptions, "fetchSound" | "context" | "language">) => {
    const queue: string[] = [];
    let ended = false;
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const go = () => {
      if (gone || speaking) return;
      const what = queue.shift();
      if (what === undefined) {
        if (!ended) return on.onQuiet?.();
        gone = true;
        return on.onDone();
      }
      expect(hears, `it listens while it says "${what}"`).toBeNull();
      speaking = true;
      const one = { from: at(), to: at(), what };
      log.push(one);
      on.onStart();
      timer = setTimeout(() => {
        speaking = false;
        one.to = at();
        go();
      }, takes(what));
    };
    return {
      add: (sentences: string[]) => (queue.push(...sentences), sentences.length ? go() : undefined),
      end: () => ((ended = true), queue.length || speaking ? undefined : go()),
      stop: () => {
        gone = true;
        clearTimeout(timer);
        if (speaking) log.at(-1)!.to = at();
        speaking = false;
      },
      hold: () => {},
      go: () => {},
      saying: () => ({ now: "", around: "" }),
    };
  };
  const chat = createVoiceChat({
    ear,
    mouth,
    ready: () => true,
    free: () => !over,
    ask: (question) => {
      questions.push(question);
      asked = Date.now();
      log.length = open.length = 0;
      return new Promise<boolean>((resolve) => (over = resolve));
    },
    stopAnswer: () => void stopped++,
    describe: String,
  });
  return {
    chat,
    log,
    open,
    questions,
    stops: () => stopped,
    answer(a: Partial<VoiceAnswer>) {
      chat.answer({ text: "", done: false, failed: false, changes: 0, ...a });
      if (!a.done) return;
      // The conversation is free a moment after the end of its answer.
      const end = over;
      setTimeout(() => ((over = null), end?.(true)), 80);
    },
    /** They speak for as long as the words take, and pause. */
    async says(words: string) {
      const mine = hears!;
      expect(mine, `nobody listens to "${words}"`).not.toBeNull();
      mine.spoken = true;
      mine.events.speech?.();
      await vi.advanceTimersByTimeAsync(takes(words) + 1.5 * S);
      mine.events.over?.();
      shut();
      mine.settle(words);
      await vi.advanceTimersByTimeAsync(0);
    },
    until: (seconds: number) => vi.advanceTimersByTimeAsync(Math.max(0, asked + seconds * S - Date.now())),
  };
}

const text = "I'll put the points into your notes.";
/** An answer with changes: it looks into the notes, says a word, and begins to write. */
async function begins(t: ReturnType<typeof talk>) {
  await t.until(2);
  t.answer({ own: true, looking: true });
  await t.until(2.5);
  t.answer({ text, written: true, changing: true });
}
/** And is done at `end` (s). */
async function ends(t: ReturnType<typeof talk>, end: number) {
  await t.until(end);
  t.answer({ text, written: true, made: ["Done."], done: true });
}

/** The longest time without a word, before it listens for the first time and until the end (s). */
const silence = (t: ReturnType<typeof talk>, end: number) => {
  const until = Math.min(end, t.open[0]?.from ?? end);
  let from = 0;
  let most = 0;
  for (const said of t.log.filter((s) => s.from < until)) {
    most = Math.max(most, said.from - from);
    from = said.to;
  }
  return Math.max(most, until - from);
};

describe("a long talk by voice", () => {
  for (const steady of [true, false])
    for (const end of [5, 15, 48, 60, 81, 167])
      it(`is never silent for long before it listens, says nothing twice and tells the result at once: ${end} s, ${steady ? "with a speech service" : "with the phone's sessions"}`, async () => {
        const t = talk(steady);
        await t.chat.start();
        await t.says("Put these points into my notes");
        await begins(t);
        await ends(t, end);
        expect(silence(t, end)).toBeLessThanOrEqual(20);
        const said = t.log.map((s) => s.what);
        await t.until(end + 10);
        const all = t.log.map((s) => s.what);
        expect(new Set(all).size, all.join(" / ")).toBe(all.length);
        // What came of it is said within two seconds of its end.
        const result = t.log[said.length] ?? t.log.at(-1)!;
        expect(result.what).toBe("Done.");
        expect(result.from).toBeLessThanOrEqual(end + 2);
        // Then it listens to the next question.
        expect(t.open.at(-1)!.to).toBeNull();
        // In sessions, it has begun two at most: the one after it said that one can go on talking, and the one after the answer.
        if (!steady) expect(t.open.length).toBeLessThanOrEqual(2);
        if (end > 25) expect(all).toContain(says("ai.voice.longerTalk"));
        else expect(all).not.toContain(says("ai.voice.longerTalk"));
        t.chat.end();
      });

  for (const steady of [true, false])
    it(`does both jobs when it is interrupted at second 30 of 167, ${steady ? "with a speech service" : "with the phone's sessions"}`, async () => {
      const t = talk(steady);
      await t.chat.start();
      await t.says("Put these points into my notes");
      await begins(t);
      await t.until(30);
      if (!t.open.length || t.open.at(-1)!.to !== null) t.chat.tap();
      await t.says("Put milk on the shopping list");
      const heard = t.log.at(-1)!;
      expect(heard.what).toBe(says("ai.voice.later"));
      await t.until(60);
      // Listened to again: with sessions, once, and then at a tap.
      if (!steady) t.chat.tap();
      await t.says("And eggs, please");
      expect(t.log.at(-1)!.what).toBe(says("ai.voice.okay"));
      await ends(t, 167);
      const first = [...t.log];
      expect([t.questions.length, t.stops()]).toEqual([1, 0]);
      await vi.advanceTimersByTimeAsync(4 * S);
      // The result in a sentence, and then the rest, as one question.
      expect(t.questions).toEqual(["Put these points into my notes", "Put milk on the shopping list\nAnd eggs, please"]);
      expect(new Set(first.map((s) => s.what)).size).toBe(first.length);
      await t.until(3);
      t.answer({ text: "Milk and eggs are on the list.", made: ["Done."], done: true });
      await t.until(10);
      expect(t.log.map((s) => s.what)).toEqual(["Milk and eggs are on the list.", "Done."]);
      expect(t.open.at(-1)!.to).toBeNull();
      t.chat.end();
    });

  it("stays quiet about the time with the microphone off after one sentence, and tells the result at once", async () => {
    const t = talk(true);
    await t.chat.start();
    await t.says("Put these points into my notes");
    t.chat.mute();
    await begins(t);
    await ends(t, 167);
    await t.until(177);
    expect(t.log.map((s) => s.what)).toEqual(["I'll put the points into your notes.", says("ai.voice.writes"), says("ai.voice.longer"), "Done."]);
    expect(t.log.at(-1)!.from).toBeLessThanOrEqual(169);
    expect([t.open.length, t.chat.shown().state]).toEqual([0, "muted"]);
    t.chat.end();
  });
});
