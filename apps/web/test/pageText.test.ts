import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// How a title or a description is saved while it is typed. The fields themselves are in pageTitle.test.tsx.

vi.hoisted(() => {
  // The shared UI components and the language read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});

/** Whose changes are kept on the device (lib/offline.ts). */
let person: string | null | undefined;
vi.mock("../src/lib/offline", async (original) => ({ ...(await original<object>()), keptFor: () => person }));

import { TextSaver } from "../src/lib/pageText";
import { onPageLeft } from "../src/lib/pageLeft";

let saver: TextSaver;
/** What was sent, in order, and how to answer each. */
let sent: { text: string; answer: () => Promise<void>; refuse: (why: string) => Promise<void> }[];
let failed: unknown[];
/** What goes on from a first request until nothing waits any more, as a sign-out sees it. */
let runs: ("on" | "over")[];

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const texts = () => sent.map(({ text }) => text);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", new EventTarget());
  person = "alex";
  [sent, failed, runs] = [[], [], []];
  const send = (text: string) =>
    new Promise<void>((resolve, reject) => {
      sent.push({ text, answer: async () => (resolve(), pass(0)).then(() => {}), refuse: async (why) => (reject(why), pass(0)).then(() => {}) });
    });
  saver = new TextSaver(
    send,
    (error) => failed.push(error),
    (run) => {
      const at = runs.push("on") - 1;
      return run().then(() => (runs[at] = "over"));
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Whether a flush is over. */
function flushed() {
  const state = { over: false };
  void saver.flush().then(() => (state.over = true));
  return state;
}

describe("a text saved while it is typed", () => {
  it("goes once the typing pauses, as it is by then", async () => {
    saver.type("a");
    await pass(300);
    saver.type("ab");
    await pass(399);
    expect(texts()).toEqual([]);
    expect(saver.busy).toBe(true);
    await pass(1);
    expect(texts()).toEqual(["ab"]);
    expect(saver.busy).toBe(true);
    await sent[0]!.answer();
    expect(saver.busy).toBe(false);
    await pass(5000);
    expect(texts()).toEqual(["ab"]);
  });

  it("goes one request at a time: what is typed meanwhile goes right after the answer, in one", async () => {
    saver.type("a");
    await pass(400);
    saver.type("ab");
    await pass(500);
    saver.type("abc");
    await pass(500);
    expect(texts()).toEqual(["a"]);
    await sent[0]!.answer();
    expect(texts()).toEqual(["a", "abc"]);
    await sent[1]!.answer();
    expect(saver.busy).toBe(false);
  });

  it("keeps the pause of what is typed when an answer comes in the middle of it", async () => {
    saver.type("a");
    await pass(400);
    saver.type("ab");
    await pass(100);
    await sent[0]!.answer();
    expect(texts()).toEqual(["a"]);
    saver.type("abc");
    await pass(399);
    expect(texts()).toEqual(["a"]);
    await pass(1);
    expect(texts()).toEqual(["a", "abc"]);
  });

  it("goes at once when asked to, and says when all of it is over", async () => {
    saver.type("a");
    const first = flushed();
    expect(texts()).toEqual(["a"]);
    saver.type("ab");
    const second = flushed();
    await pass(1000);
    expect(texts()).toEqual(["a"]);
    await sent[0]!.answer();
    expect(texts()).toEqual(["a", "ab"]);
    expect([first.over, second.over]).toEqual([false, false]);
    await sent[1]!.answer();
    expect([first.over, second.over]).toEqual([true, true]);
    // Not once more when its pause would have been over, nor when there is nothing to save.
    const third = flushed();
    await pass(1000);
    expect(third.over).toBe(true);
    expect(texts()).toEqual(["a", "ab"]);
  });

  it("is one run from the first request until nothing waits any more", async () => {
    saver.type("a");
    await pass(399);
    expect(runs).toEqual([]);
    await pass(1);
    saver.type("ab");
    await sent[0]!.answer();
    // Nothing is on its way now, but something waits.
    await pass(200);
    expect(runs).toEqual(["on"]);
    await pass(200);
    await sent[1]!.answer();
    expect(runs).toEqual(["over"]);
    saver.type("abc");
    await pass(400);
    expect(runs).toEqual(["over", "on"]);
  });

  it("tells of a refusal", async () => {
    saver.type("a");
    await pass(400);
    await sent[0]!.refuse("locked");
    expect(failed).toEqual(["locked"]);
    expect(saver.busy).toBe(false);
    expect(runs).toEqual(["over"]);
  });

  it("tells of no refusal while something newer waits: that decides", async () => {
    saver.type("a");
    await pass(400);
    saver.type("ab");
    await sent[0]!.refuse("too long");
    expect(failed).toEqual([]);
    await pass(400);
    await sent[1]!.answer();
    expect(failed).toEqual([]);
    saver.type("abc");
    await pass(400);
    saver.type("abcd");
    await sent[2]!.refuse("too long");
    await pass(400);
    await sent[3]!.refuse("locked");
    expect(failed).toEqual(["locked"]);
  });

  it("goes without waiting for the answer before once the page is being left", async () => {
    const stop = onPageLeft(() => void saver.flush());
    saver.type("a");
    await pass(400);
    saver.type("ab");
    window.dispatchEvent(new Event("pagehide"));
    // In the very moment: nothing later would run any more.
    expect(texts()).toEqual(["a", "ab"]);
    await sent[1]!.answer();
    expect(runs).toEqual(["on"]);
    // The older one is no longer the one that counts.
    await sent[0]!.refuse("too late");
    expect(failed).toEqual([]);
    expect(runs).toEqual(["over"]);
    // The browser may show the page again.
    window.dispatchEvent(new Event("pageshow"));
    saver.type("abc");
    await pass(400);
    saver.type("abcd");
    await pass(400);
    expect(texts()).toEqual(["a", "ab", "abc"]);
    stop();
  });

  it.each([
    ["nobody is signed in any more", null],
    ["somebody else is signed in", "robin"],
  ])("is dropped without a word when %s", async (_, next) => {
    saver.type("a");
    await pass(400);
    saver.type("ab");
    person = next;
    const { answer } = sent[0]!;
    const over = flushed();
    await answer();
    expect(texts()).toEqual(["a"]);
    expect([over.over, saver.busy, failed, runs]).toEqual([true, false, [], ["over"]]);
    saver.type("abc");
    person = "alex";
    await pass(400);
    expect(texts()).toEqual(["a"]);
    // The person it was kept for goes on typing.
    saver.type("abcd");
    await pass(400);
    expect(texts()).toEqual(["a", "abcd"]);
  });
});
