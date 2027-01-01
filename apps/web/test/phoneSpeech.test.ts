import * as React from "react";
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Locale } from "@whispmind/shared";
import type { EarError } from "../src/ai/voice/ear";
import type { VoiceInfo } from "../src/ai/voice/means";
import { FakeDocument, press as pressNode, propsOf } from "./fakeDom";

/**
 * The voice with the phone's own speech recognition and voices, which the Android app lends to the pages of its servers.
 * A stand-in takes the app's place (apps/desktop/android/Speech.kt): `whispmindApp.speech`, messages in JSON both ways.
 */

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {} };
});

let locale: Locale = "en";
let storage: Record<string, string>;
beforeEach(() => {
  locale = "en";
  storage = {};
  vi.useFakeTimers();
  // As in Android's web view on a plain http:// address: no recognition, no voices, no microphone.
  vi.stubGlobal("window", Object.assign(new EventTarget(), { isSecureContext: false, setInterval, clearInterval, setTimeout, clearTimeout }));
  vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Linux; Android 16; wv)" });
  vi.stubGlobal("MediaRecorder", class {});
  vi.stubGlobal("localStorage", { getItem: (k: string) => storage[k] ?? null, setItem: (k: string, v: string) => void (storage[k] = v), removeItem: () => {} });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const settle = () => vi.advanceTimersByTimeAsync(0);
/** The phone names these languages as its own, in this order. */
const speaks = (languages: string[]) => vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Linux; Android 16; wv)", languages });
/** The person was told that the maker of the phone's speech recognition may process what they say. */
const toldOfService = () => void (storage["whispmind-voice-told-phone"] = JSON.stringify([""]));

type Message ={ id?: number; do: string; lang?: string; by?: string; text?: string };

/** The app: what it was asked, and what it answers. */
function phone() {
  const asked: Message[] = [];
  const listeners: ((e: { data: unknown }) => void)[] = [];
  const speech = {
    postMessage: (message: string) => void asked.push(JSON.parse(message) as Message),
    addEventListener: (_: string, listener: (e: { data: unknown }) => void) => void listeners.push(listener),
  };
  vi.stubGlobal("whispmindApp", Object.freeze({ switchServer: () => {}, speech }));
  const latest = (what: string) => asked.filter((m) => m.do === what).at(-1)!;
  const answer = (to: string, is: string, more: object = {}) => {
    for (const l of listeners) l({ data: JSON.stringify({ id: latest(to).id, is, ...more }) });
  };
  return {
    asked,
    latest,
    answer,
    /** Which messages came, without the numbers. */
    done: () => asked.map((m) => m.do),
    /** Answers what was asked about this language, whatever was asked since. */
    canIn: (lang: string, listen: "device" | "service" | null, read = false) => {
      const { id } = asked.filter((m) => m.do === "can" && m.lang === lang).at(-1)!;
      for (const l of listeners) l({ data: JSON.stringify({ id, is: "can", ...(listen ? { listen } : {}), read }) });
    },
    can: (listen: "device" | "service" | null, read = false) => answer("can", "can", { ...(listen ? { listen } : {}), read }),
    opened: (listen: "device" | "service" | null, read = false) => answer("open", "can", { ...(listen ? { listen } : {}), read }),
  };
}

/** The page's modules, as a page that was just opened has them. */
async function page() {
  vi.resetModules();
  const shared = await import("@whispmind/shared");
  shared.setLocaleResolver(() => locale);
  return {
    ...(await import("../src/ai/voice/chat")),
    ...(await import("../src/ai/voice/ear")),
    ...(await import("../src/ai/voice/language")),
    ...(await import("../src/ai/voice/means")),
    ...(await import("../src/ai/voice/mouth")),
    ...(await import("../src/ai/voice/phone")),
    ...(await import("../src/ai/voice/ListenButton")),
    ...(await import("../src/ai/voice/VoiceButtons")),
    ...(await import("../src/ai/voice/VoiceStatus")),
  };
}

const browser: VoiceInfo = { listen: "browser", speak: "device", host: null, seconds: 60 };
const service: VoiceInfo = { listen: "service", speak: "device", host: "speech.example.org", seconds: 60 };
const nobody = async () => new Response("{}");
const troubleOf = (e: unknown) => (e as EarError).trouble;

describe("whether the phone is used", () => {
  it("is known once the app has said what it can do in the language spoken, asked once for a language, and needs no HTTPS", async () => {
    // The phone speaks German, and the interface is in English: it is asked about German, in two letters, as it adds the
    // region itself.
    speaks(["de-DE", "en-US"]);
    const app = phone();
    const { canVoice, deviceCanRead, phoneSpeech } = await page();
    expect(canVoice(browser)).toBe(false);
    expect(canVoice(browser)).toBe(false);
    expect(app.asked).toEqual([{ id: 1, do: "can", lang: "de" }]);
    app.can("device");
    // An answer is read in the language of the interface, unless one was chosen here: that is another question.
    expect([canVoice(browser), deviceCanRead()]).toEqual([true, false]);
    expect(app.asked.slice(1)).toEqual([{ id: 2, do: "can", lang: "en" }]);
    app.can(null);
    expect(deviceCanRead()).toBe(false);
    // Its voices take a moment to be known: it answers once more about each of the two, and neither answer is lost.
    app.canIn("en", null, true);
    app.canIn("de", "device", true);
    expect([deviceCanRead(), phoneSpeech("de")]).toEqual([true, { listen: "device", read: true }]);
    // A phone in a language the app doesn't speak: it is the interface's then.
    speaks(["pt-BR"]);
    expect(canVoice(browser)).toBe(false);
    expect(app.latest("can").lang).toBe("en");
    locale = "de";
    expect(canVoice(browser)).toBe(true);
    expect(app.asked).toHaveLength(2);
  });

  it("stays offered when a language was chosen that the phone can't hear: what it opens says so, and is where another is chosen", async () => {
    const app = phone();
    const { canVoice, makeEar, setVoiceLanguage, voiceLanguage } = await page();
    canVoice(browser);
    app.can("device", true);
    setVoiceLanguage("it");
    expect([voiceLanguage(), storage["whispmind-voice-language"]]).toEqual(["it", "it"]);
    // Neither while the app is asked about it, nor when it says that it can't.
    expect(canVoice(browser)).toBe(true);
    expect(app.latest("can").lang).toBe("it");
    app.can(null);
    expect(canVoice(browser)).toBe(true);
    const opening = makeEar(browser, nobody).open();
    expect(app.latest("open").lang).toBe("it");
    app.opened(null);
    await expect(opening).rejects.toMatchObject({ trouble: "phone", message: expect.stringContaining("in your language") });
    setVoiceLanguage("en");
    expect(canVoice(browser)).toBe(true);
    expect(app.asked.filter((m) => m.do === "can")).toHaveLength(2);
    // Chosen by nobody, a language the phone can't hear leaves nothing to offer, as before.
    delete storage["whispmind-voice-language"];
    locale = "it";
    expect(canVoice(browser)).toBe(false);
  });

  it("is for the administrator to allow, by the switch for the browser's own recognition", async () => {
    const app = phone();
    const { canVoice, hearer } = await page();
    canVoice(browser);
    app.can("device", true);
    expect(hearer(browser)).toBe("phone");
    expect(canVoice({ ...browser, listen: null })).toBe(false);
    expect(canVoice(null)).toBe(false);
  });

  it("is given the names and words that administrators typed, to go by", async () => {
    const app = phone();
    const { canVoice, makeEar } = await page();
    canVoice(browser);
    app.can("device", true);
    for (const words of [["OpenRouter", "Müller"], [], undefined]) {
      const ear = makeEar({ ...browser, words }, nobody);
      const opening = ear.open();
      app.opened("device", true);
      await opening;
      ear.listen({});
      expect(app.latest("listen")).toEqual({ id: expect.any(Number), do: "listen", lang: "en", by: "device", ...(words?.length ? { words } : {}) });
      ear.close();
    }
  });

  it("comes after the speech service and before the browser, and in the service's place where a page gets no microphone", async () => {
    const app = phone();
    const { hearer, whereTo, makeEar } = await page();
    hearer(browser);
    app.can("service");
    vi.stubGlobal("webkitSpeechRecognition", class {});
    Object.assign(globalThis.window, { webkitSpeechRecognition: class {} });
    expect(hearer(browser)).toBe("phone");
    // Over plain http: the phone, if the administrator allows it as well, else the service, which says what is missing.
    const own = { ...service, own: true };
    expect([hearer(own), hearer(service)]).toEqual(["phone", "service"]);
    expect([whereTo(own), whereTo(service)]).toEqual(["", expect.stringContaining("What you say is sent to speech.example.org")]);
    expect(whereTo({ ...own, speak: "service" })).toBe("The answers read aloud are sent to speech.example.org. No sound is kept here.");
    await expect(makeEar(service, nobody).open()).rejects.toMatchObject({ trouble: "insecure" });
    expect(app.done()).toEqual(["can"]);
    vi.stubGlobal("navigator", { userAgent: "", mediaDevices: { getUserMedia: () => {} } });
    Object.assign(globalThis.window, { isSecureContext: true });
    expect(hearer(own)).toBe("service");
    expect(whereTo({ ...own, speak: "service" })).toContain("What you say, and the answers read aloud");
  });

  it("is not there in a browser, in an older app and where the app doesn't answer: all goes on as before", async () => {
    const { canVoice, hearer, deviceCanRead } = await page();
    const all = () => [canVoice(browser), hearer(service), deviceCanRead()];
    expect(all()).toEqual([false, "service", false]);
    vi.stubGlobal("whispmindApp", Object.freeze({ switchServer: () => {} }));
    expect(all()).toEqual([false, "service", false]);
    vi.stubGlobal("whispmindApp", Object.freeze({ switchServer: () => {}, speech: undefined }));
    expect(all()).toEqual([false, "service", false]);
    // A page of a server that isn't in the app's list, a website, a frame: the app says nothing.
    const app = phone();
    expect(all()).toEqual([false, "service", false]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(all()).toEqual([false, "service", false]);
    expect(app.asked).toHaveLength(1);
    Object.assign(globalThis.window, { webkitSpeechRecognition: class {} });
    expect(hearer(browser)).toBe("browser");
  });
});

describe("what the person is told before the first use", () => {
  it("is that the maker may process what is said, once, and nothing when it stays on the phone", async () => {
    const app = phone();
    vi.doMock("../src/lib/confirm", () => ({ askConfirm: ask }));
    const ask = vi.fn(async (..._: unknown[]) => true);
    const { asksFirst, agreed } = await page();
    asksFirst(browser);
    app.can("device");
    expect(asksFirst(browser)).toBe(false);
    expect(await agreed(browser)).toBe(true);
    expect(ask).not.toHaveBeenCalled();
    app.can("service");
    // What the browser's recognition does was told: this is another one's.
    storage["whispmind-voice-told"] = JSON.stringify([""]);
    expect(asksFirst(browser)).toBe(true);
    ask.mockResolvedValueOnce(false);
    expect(await agreed(browser)).toBe(false);
    expect(asksFirst(browser)).toBe(true);
    expect(await agreed(browser)).toBe(true);
    expect(ask.mock.calls.map((c) => c[0])).toEqual(Array(2).fill(expect.stringMatching(/^Your device turns .* often Google, may process/)));
    expect(asksFirst(browser)).toBe(false);
    expect(await agreed(browser)).toBe(true);
    expect(ask).toHaveBeenCalledTimes(2);
    vi.doUnmock("../src/lib/confirm");
  });

  it("comes also before the browser stands in for a speech service that doesn't answer, and whoever declines isn't asked again", async () => {
    const ask = vi.fn(async (..._: unknown[]) => false);
    vi.doMock("../src/lib/confirm", () => ({ askConfirm: ask }));
    vi.stubGlobal("navigator", { userAgent: "", mediaDevices: { getUserMedia: () => {} } });
    Object.assign(globalThis.window, { isSecureContext: true, webkitSpeechRecognition: class {} });
    const { agreed, asksFirst, hearer, makeEar } = { ...(await page()), ...(await import("../src/ai/voice/means")) };
    const voice: VoiceInfo = { listen: "service", speak: "device", host: "speech.example", seconds: 60, own: true };
    expect([hearer(voice), asksFirst(voice)]).toEqual(["service", false]);
    const details = { kind: "down", device: true };
    // Asked as the ear asks it, with a recording.
    const away = async () => {
      const recorder = vi.spyOn(await import("../src/ai/voice/ear"), "recorderEar");
      recorder.mockImplementation((options) => (void options.transcribe(new Blob(["x"]), new AbortController().signal).catch(() => {}), {} as never));
      makeEar(voice, () => Promise.reject(Object.assign(new Error("None answers."), { details })));
      await settle();
      recorder.mockRestore();
    };
    await away();
    expect([hearer(voice), asksFirst(voice)]).toEqual(["browser", true]);
    await expect(makeEar(voice, nobody).open()).rejects.toMatchObject({ trouble: "away" });
    expect(ask.mock.calls).toEqual([[expect.stringMatching(/^Your browser turns .* as Chrome does with Google/), { confirmLabel: "Go on" }]]);
    // Declined: it is the service or nothing.
    expect([hearer(voice), await agreed(voice), ask.mock.calls.length]).toEqual(["service", true, 1]);
    vi.doUnmock("../src/lib/confirm");
  });
});

describe("listening with the phone", () => {
  /** An ear that was given the microphone. Where the maker's service hears, the person was told of it before, as the buttons see to. */
  async function open(listen: "device" | "service" = "device", end = {}) {
    const app = phone();
    const web = await page();
    web.phoneSpeech();
    app.can(listen);
    if (listen === "service") toldOfService();
    const ear = web.makeEar(browser, nobody, end);
    const opening = ear.open();
    app.opened(listen);
    await opening;
    return { app, web, ear };
  }

  it("shows the level and the words as they come, and ends the turn with the sentence", async () => {
    const { app, ear } = await open();
    const seen: unknown[] = [];
    const turn = ear.listen({ level: (l) => seen.push(l), speech: () => seen.push("speech"), heard: (t) => seen.push(t), over: () => seen.push("over") });
    expect(app.latest("listen")).toEqual({ id: expect.any(Number), do: "listen", lang: "en", by: "device" });
    app.answer("listen", "level", { level: 0.4 });
    app.answer("listen", "heard", { text: "What is" });
    app.answer("listen", "heard", { text: "What is left" });
    app.answer("listen", "end", { text: "What is left?" });
    expect(await turn.text).toBe("What is left?");
    expect(seen).toEqual([0.4, "speech", "What is", "What is left", "What is left?", "over"]);
    // Between two turns nothing is asked of the app, and nothing that comes late is taken for the next one.
    app.answer("listen", "heard", { text: "Late" });
    expect(seen).toHaveLength(6);
    expect(app.done()).toEqual(["can", "open", "listen"]);
    ear.close();
  });

  it("ends the turn at a press and waits for the last words, and at the pause of the page", async () => {
    const { app, ear } = await open("service");
    const turn = ear.listen({});
    app.answer("listen", "heard", { text: "Buy" });
    turn.finish();
    expect(app.latest("stop").id).toBe(app.latest("listen").id);
    // A service far away takes longer than a browser is given.
    await vi.advanceTimersByTimeAsync(3000);
    app.answer("listen", "end", { text: "Buy milk" });
    expect(await turn.text).toBe("Buy milk");

    const paused = ear.listen({});
    app.answer("listen", "heard", { text: "And bread" });
    await vi.advanceTimersByTimeAsync(2100);
    expect(app.done().at(-1)).toBe("stop");
    // One that never says that it is over holds nobody up.
    await vi.advanceTimersByTimeAsync(5100);
    expect(await paused.text).toBe("And bread");
    expect(app.done().at(-1)).toBe("drop");
    ear.close();
  });

  it("is told to stop when the microphone is turned off, and what the phone makes of the last words is sent, also where it had told of none", async () => {
    for (const [before, is, more, asks] of [
      ["Buy", "end", { text: "Buy milk" }, ["Buy milk"]],
      ["", "end", { text: "Yes" }, ["Yes"]],
      // Nothing was said; and a phone that can make no more of it has told of some.
      ["", "error", { why: "nothing" }, []],
      ["Buy milk", "error", { why: "nothing" }, ["Buy milk"]],
    ] as const) {
      const { app, web, ear } = await open("service");
      const asked: string[] = [];
      const chat = web.createVoiceChat({ ear, mouth: () => ({ add: () => {}, end: () => {}, stop: () => {}, hold: () => {}, go: () => {}, saying: () => ({ now: "", around: "" }) }), ready: () => true, ask: async (question) => (asked.push(question), true), stopAnswer: () => {}, describe: String });
      const started = chat.start();
      app.opened("service");
      await started;
      if (before) app.answer("listen", "heard", { text: before });
      chat.mute();
      expect([app.done().at(-1), app.latest("stop").id]).toEqual(["stop", app.latest("listen").id]);
      await vi.advanceTimersByTimeAsync(3000);
      app.answer("listen", is, more);
      await settle();
      expect([asked, app.done().at(-1), chat.shown().state]).toEqual([asks, "stop", asks.length ? "thinking" : "muted"]);
      chat.end();
    }
  });

  it("forgets the turn when it is closed, whatever still comes", async () => {
    const { app, ear } = await open();
    const heard = vi.fn();
    const turn = ear.listen({ heard, level: heard });
    void turn.text.then(heard, heard);
    ear.close();
    expect(app.latest("drop").id).toBe(app.latest("listen").id);
    app.answer("listen", "level", { level: 1 });
    app.answer("listen", "end", { text: "Too late" });
    await settle();
    expect(heard).not.toHaveBeenCalled();
  });

  it("goes on over every silence until nobody has spoken for two minutes", async () => {
    const { app, web, ear } = await open();
    const ended = vi.fn();
    ear.listen({}).text.catch((e) => ended(troubleOf(e)));
    for (let at = 5000; at < web.IDLE_MS; at += 5000) {
      await vi.advanceTimersByTimeAsync(5000);
      app.answer("listen", "error", { why: "nothing" });
    }
    expect(ended).not.toHaveBeenCalled();
    expect(app.done().filter((d) => d === "listen").length).toBeGreaterThan(20);
    await vi.advanceTimersByTimeAsync(5000);
    expect(ended).toHaveBeenCalledWith("idle");
    expect(app.done().at(-1)).toBe("drop");
    ear.close();
  });

  it("joins the sentences of a voice command, until the person is done", async () => {
    const { app, ear } = await open("device", { holds: true });
    const heard: string[] = [];
    const turn = ear.listen({ heard: (t) => heard.push(t) });
    app.answer("listen", "end", { text: "Add milk" });
    await vi.advanceTimersByTimeAsync(4000);
    app.answer("listen", "error", { why: "nothing" });
    app.answer("listen", "end", { text: "and bread" });
    expect(heard).toEqual(["Add milk", "Add milk and bread"]);
    turn.finish();
    app.answer("listen", "error", { why: "nothing" });
    expect(await turn.text).toBe("Add milk and bread");
    ear.close();
  });

  it("says in plain words what went wrong, and what to do about it", async () => {
    const { app, ear } = await open();
    const fails = async (why: string) => {
      const turn = ear.listen({});
      app.answer("listen", "error", { why });
      const e = await turn.text.catch((e: unknown) => e as EarError);
      return [(e as EarError).trouble, (e as EarError).message];
    };
    expect(await fails("refused")).toEqual(["phoneDenied", expect.stringMatching(/Android's settings.*Whispmind/)]);
    expect(await fails("network")).toEqual(["phoneOffline", expect.stringContaining("needs the internet")]);
    expect(await fails("busy")).toEqual(["busy", expect.stringContaining("another app")]);
    // One that a newer app may know.
    expect((await fails("something new"))[0]).toBe("busy");
    expect(app.done().filter((d) => d === "can")).toHaveLength(1);
    // The language is gone: what the phone can do now is asked anew, and told.
    const gone = async (now: "service" | null) => {
      const turn = ear.listen({});
      app.answer("listen", "error", { why: "absent" });
      expect(app.done().at(-1)).toBe("can");
      app.can(now);
      const e = await turn.text.catch((e: unknown) => e as EarError);
      return [(e as EarError).trouble, (e as EarError).message];
    };
    expect(await gone(null)).toEqual(["phone", expect.stringContaining("in your language")]);
    expect(await gone("service")).toEqual(["phoneChanged", expect.stringContaining("its speech recognition service can")]);
    // One that ends at once, over and over, is not begun for ever.
    const broken = ear.listen({});
    for (let i = 0; i < 3; i++) app.answer("listen", "error", { why: "nothing" });
    await expect(broken.text).rejects.toMatchObject({ trouble: "busy" });
    ear.close();
  });

  it("asks for the microphone at the press only, and says when it was refused or nothing is there", async () => {
    const app = phone();
    const { makeEar, phoneSpeech, canVoice } = await page();
    phoneSpeech();
    app.can("service");
    expect(canVoice(browser)).toBe(true);
    const ear = makeEar(browser, nobody);
    expect(app.done()).toEqual(["can"]);
    const refused = ear.open();
    app.answer("open", "error", { why: "refused" });
    await expect(refused).rejects.toMatchObject({ trouble: "phoneDenied" });
    const gone = ear.open();
    app.opened(null);
    await expect(gone).rejects.toMatchObject({ trouble: "phone" });
    // Once it is given, the phone may say that it can do it by itself.
    const better = ear.open();
    app.opened("device");
    await better;
    void ear.listen({});
    expect(app.latest("listen").by).toBe("device");
    // Closed while the person is asked.
    const late = makeEar(browser, nobody);
    const opening = late.open();
    late.close();
    app.opened("device");
    await expect(opening).rejects.toMatchObject({ trouble: "busy" });
    ear.close();
  });

  it("tells it when the maker's service takes the phone's place in an open voice chat, and sends it nothing before", async () => {
    const app = phone();
    const ask = vi.fn(async (..._: unknown[]) => false);
    vi.doMock("../src/lib/confirm", () => ({ askConfirm: ask }));
    const { makeEar, phoneSpeech, asksFirst, createVoiceChat } = { ...(await page()), ...(await import("../src/ai/voice/chat")) };
    phoneSpeech();
    app.can("device");
    expect(asksFirst(browser)).toBe(false);
    const mouth = () => ({ add: () => {}, end: () => {}, stop: () => {}, hold: () => {}, go: () => {}, saying: () => ({ now: "", around: "" }) });
    const chat = createVoiceChat({ ear: makeEar(browser, nobody), mouth, ready: () => true, ask: async () => true, stopAnswer: () => {}, describe: (e) => (e as Error).message });
    void chat.start();
    app.opened("device");
    await settle();
    expect([chat.shown().state, app.latest("listen").by]).toEqual(["listening", "device"]);
    // The language was taken off the phone while the chat is open: it isn't asked of the service unsaid.
    const listened = app.done().filter((d) => d === "listen").length;
    app.answer("listen", "error", { why: "absent" });
    app.can("service");
    await settle();
    const changed = { state: "paused", problem: expect.stringContaining("Press the microphone to go on") as string };
    expect(chat.shown()).toMatchObject(changed);
    expect(ask).not.toHaveBeenCalled();
    // The press asks, once however often the app answers. Refused, it stays off, and the next press asks again.
    chat.press();
    app.opened("service");
    app.opened("service", true);
    await settle();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0]![0]).toMatch(/^Your device turns .* often Google, may process/);
    expect(chat.shown()).toMatchObject(changed);
    expect(app.done().filter((d) => d === "listen")).toHaveLength(listened);
    ask.mockResolvedValue(true);
    chat.press();
    app.opened("service");
    await settle();
    expect(chat.shown()).toMatchObject({ state: "listening", problem: null });
    expect(app.latest("listen").by).toBe("service");
    // Told, it isn't asked any more.
    app.answer("listen", "error", { why: "network" });
    await settle();
    chat.press();
    app.opened("service");
    await settle();
    expect([chat.shown().state, ask.mock.calls.length]).toEqual(["listening", 2]);
    chat.end();
    vi.doUnmock("../src/lib/confirm");
  });

  it("hears in the language chosen, and tells of the maker's service before that one hears a language the phone can't", async () => {
    const app = phone();
    const ask = vi.fn(async (..._: unknown[]) => false);
    vi.doMock("../src/lib/confirm", () => ({ askConfirm: ask }));
    const { makeEar, phoneSpeech, asksFirst, setVoiceLanguage } = await page();
    phoneSpeech();
    app.can("device");
    expect(asksFirst(browser)).toBe(false);
    // Chosen in an open voice chat: what the phone does in that language isn't known when the ear for it is made.
    setVoiceLanguage("fr");
    const ear = makeEar(browser, nobody);
    const refused = ear.open();
    expect(app.latest("open")).toMatchObject({ do: "open", lang: "fr" });
    app.opened("service");
    await expect(refused).rejects.toMatchObject({ trouble: "phoneChanged" });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0]![0]).toMatch(/^Your device turns .* often Google, may process/);
    expect(app.done()).not.toContain("listen");
    ask.mockResolvedValue(true);
    const opening = ear.open();
    app.opened("service");
    await opening;
    void ear.listen({});
    expect(app.latest("listen")).toEqual({ id: expect.any(Number), do: "listen", lang: "fr", by: "service" });
    // Told once: the next ear goes on with it.
    const next = makeEar(browser, nobody);
    const again = next.open();
    app.opened("service");
    await again;
    expect(ask).toHaveBeenCalledTimes(2);
    ear.close();
    next.close();
    vi.doUnmock("../src/lib/confirm");
  });

  it("goes by what the person knows also when the phone's answer changes between two turns", async () => {
    const { app, ear } = await open("device");
    app.can("service");
    void ear.listen({}).text.catch(() => {});
    expect(app.latest("listen").by).toBe("device");
    ear.close();
  });
});

describe("reading aloud with the phone", () => {
  async function reader(read = true) {
    const app = phone();
    const { createMouth, phoneSpeech } = await page();
    phoneSpeech();
    app.can(null, read);
    const log: string[] = [];
    const mouth = createMouth({
      fetchSound: null,
      context: () => ({}) as AudioContext,
      onStart: () => log.push("start"),
      onDone: () => log.push("done"),
      onFallback: () => log.push("fallback"),
      onSilent: () => log.push("silent"),
    });
    const texts = () => app.asked.filter((m) => m.do === "read").map((m) => m.text);
    return { app, mouth, log, texts };
  }

  it("reads one sentence after the other in the language spoken, and says when it is done", async () => {
    // Italian is spoken to an interface in English.
    speaks(["it-IT", "en-GB"]);
    const { app, mouth, log, texts } = await reader();
    mouth.add(["Uno.", "Due."]);
    mouth.end();
    await settle();
    expect(app.latest("read")).toEqual({ id: expect.any(Number), do: "read", lang: "it", text: "Uno." });
    expect([texts(), log]).toEqual([["Uno."], ["start"]]);
    // Another speed is named to it from the next sentence on. An app that knows of none reads as it always did.
    storage["whispmind-voice-speed"] = "1.3";
    app.answer("read", "read");
    await settle();
    expect(texts()).toEqual(["Uno.", "Due."]);
    expect(app.latest("read")).toEqual({ id: expect.any(Number), do: "read", lang: "it", text: "Due.", rate: 1.3 });
    // One it can't read holds up nothing.
    app.answer("read", "error", { why: "busy" });
    await settle();
    expect(log).toEqual(["start", "done"]);
  });

  it("is silent at once when it is stopped, and says nothing more", async () => {
    const { app, mouth, log, texts } = await reader();
    mouth.add(["One.", "Two."]);
    mouth.end();
    await settle();
    mouth.stop();
    expect(app.done().at(-1)).toBe("silence");
    app.answer("read", "read");
    await settle();
    expect([texts(), log]).toEqual([["One."], ["start"]]);
  });

  it("says that there is no voice when the phone's own is gone in the middle, and asks what there is now", async () => {
    const { app, mouth, log, texts } = await reader();
    mouth.add(["One.", "Two."]);
    await settle();
    app.answer("read", "error", { why: "absent" });
    await settle();
    expect([texts(), log]).toEqual([["One."], ["start", "silent"]]);
    expect(app.done().at(-1)).toBe("can");
    mouth.end();
    await settle();
    expect(log).toEqual(["start", "silent", "done"]);
  });

  it("goes on for a speech service that failed, and names it when the phone has no voice either", async () => {
    const app = phone();
    const { makeMouth, phoneSpeech, silentText, failedText } = await page();
    phoneSpeech();
    app.can("device", true);
    const said: string[] = [];
    const words = (e: unknown) => (e as Error).message;
    const read = () => {
      const mouth = makeMouth({ ...service, speak: "service" }, () => Promise.reject(new Error("Out of credit.")), {
        onStart: () => {},
        onDone: () => said.push("done"),
        onFallback: (e) => said.push(failedText(e, words)),
        onSilent: (failed) => said.push(silentText(failed, words)),
      });
      mouth.add(["One."]);
      mouth.end();
    };
    read();
    await settle();
    expect([app.latest("read").text, said]).toEqual(["One.", ["The speech service couldn't read this aloud. Out of credit."]]);
    app.answer("read", "error", { why: "absent" });
    await settle();
    expect(said[1]).toMatch(/^The speech service couldn't read this aloud\. Out of credit\. ./);
    expect(said[2]).toBe("done");
  });

  it("says that there is no voice for the language when the phone has none that needs no network", async () => {
    const { app, mouth, log } = await reader(false);
    mouth.add(["One."]);
    mouth.end();
    await settle();
    expect(log).toEqual(["silent", "done"]);
    expect(app.done()).toEqual(["can"]);
  });
});

describe("what a person sees in the Android app", () => {
  async function draw(node: () => React.ReactElement) {
    const doc = new FakeDocument();
    vi.stubGlobal("document", Object.assign(doc, { visibilityState: "visible", addEventListener: () => {}, removeEventListener: () => {} }));
    const quiet = { state: "running", resume: async () => {}, close: async () => {} };
    Object.assign(globalThis.window, { document: doc, AudioContext: function () { return quiet; } });
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const { createRoot } = await import("react-dom/client");
    const box = doc.body.appendChild(doc.createElement("div"));
    const root = createRoot(box as unknown as Element);
    await act(async () => root.render(node()));
    return { find: (what: string) => box.querySelector(what), leave: () => act(async () => root.unmount()) };
  }

  it("is the buttons as soon as the app has answered, and asks nothing where no voice is offered", async () => {
    const app = phone();
    const { canVoice, useCanRead } = await page();
    const plugin: { voice?: VoiceInfo } = {};
    let again = () => {};
    // As the assistant's panel asks: whether it is offered, then the hook.
    function Panel() {
      const [, set] = React.useState(0);
      again = () => set((n) => n + 1);
      const speaks = canVoice(plugin.voice);
      const reads = useCanRead(plugin.voice);
      return React.createElement("p", { "data-speaks": String(speaks), "data-reads": String(reads) });
    }
    const { find, leave } = await draw(() => React.createElement(Panel));
    const shown = () => [find("p")!.getAttribute("data-speaks"), find("p")!.getAttribute("data-reads")];
    expect([shown(), app.asked]).toEqual([["false", "false"], []]);
    plugin.voice = browser;
    await act(async () => again());
    expect([shown(), app.done()]).toEqual([["false", "false"], ["can"]]);
    await act(async () => app.can("device"));
    expect(shown()).toEqual(["true", "false"]);
    await act(async () => app.can("device", true));
    expect(shown()).toEqual(["true", "true"]);
    await leave();
  });

  it("is a voice command that hears, shows how loud it is, and writes the words in the field", async () => {
    const app = phone();
    const { canVoice, DictateButton, CommandLine } = await page();
    canVoice(browser);
    app.can("device");
    const levels: number[] = [];
    const states: string[] = [];
    let value = "";
    const { find, leave } = await draw(() =>
      React.createElement(DictateButton, {
        voice: browser,
        request: nobody,
        describe: (e: unknown) => (e as Error).message,
        value: "",
        onChange: (v: string) => (value = v),
        onProblem: () => {},
        onState: (s) => states.push(s),
        onLevel: (l) => levels.push(l),
      }),
    );
    const button = () => find("[data-voice-dictate]")!;
    await act(async () => void (propsOf(button()).onPointerDown({ button: 0, pointerId: 1, currentTarget: {} }), await settle()));
    await act(async () => void (app.opened("device"), await settle()));
    await act(async () => void (propsOf(button()).onPointerUp({}), pressNode(button()), await settle()));
    expect(button().getAttribute("data-voice-dictate")).toBe("on");
    app.answer("listen", "level", { level: 0.7 });
    // The phone ends after a sentence, and is asked again.
    await act(async () => void (app.answer("listen", "end", { text: "Add milk" }), await settle()));
    expect(button().getAttribute("data-voice-dictate")).toBe("on");
    await act(async () => void (propsOf(button()).onPointerDown({ button: 0, pointerId: 1, currentTarget: {} }), propsOf(button()).onPointerUp({}), pressNode(button()), await settle()));
    await act(async () => void (app.answer("listen", "error", { why: "nothing" }), await settle()));
    expect([value, states, Math.max(...levels)]).toEqual(["Add milk", ["starting", "on", "writing", "off"], 0.7]);
    await leave();
    const line = renderToStaticMarkup(React.createElement(CommandLine, { voice: browser, state: "on", said: false, meter: null }));
    expect(line).toContain("data-voice-level");
  });

  it("is the state in the assistant's settings, for the app and for a browser without HTTPS", async () => {
    const { voiceStatus } = await page();
    expect(voiceStatus(browser, false, true, true)).toEqual({ ok: true, text: "Voice chat and voice command: on, with this device's own speech recognition." });
    expect(voiceStatus({ ...service, own: true, problem: "no_key" }, false, true, true).ok).toBe(false);
    expect(voiceStatus(browser, false, true)).toEqual({ ok: false, text: expect.stringMatching(/HTTPS.*The Android app hears you without HTTPS too/) });
    expect(voiceStatus({ ...service, own: true }, false, true).text).toContain("The Android app");
    // Not allowed there: nothing is promised.
    expect(voiceStatus(service, false, true).text).not.toContain("Android");
    expect(voiceStatus(browser, true, true).text).not.toContain("without HTTPS");
  });
});

describe("a microphone that is refused", () => {
  /** What the person is told when the web view refuses it, in a browser that calls itself `agent`. */
  async function told(agent: string) {
    vi.stubGlobal("window", Object.assign(new EventTarget(), { isSecureContext: true, setInterval, clearInterval, setTimeout, clearTimeout }));
    vi.stubGlobal("navigator", { userAgent: agent, mediaDevices: { getUserMedia: () => Promise.reject(new DOMException("", "NotAllowedError")) } });
    const { recorderEar } = await page();
    const e = await recorderEar({ context: () => ({}) as AudioContext, seconds: 60, transcribe: async () => "" }).open().catch((e: unknown) => e);
    return [troubleOf(e), (e as EarError).message];
  }
  const LINUX = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
  const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)";

  // Its web view refuses without a question, and has no setting for it.
  it("sends the people of the Linux app to a browser, and all others to the settings", async () => {
    expect((await told(LINUX))[0]).toBe("denied");
    // Tauri puts it on every page of the app's window.
    vi.stubGlobal("__TAURI_INTERNALS__", {});
    const [trouble, words] = await told(LINUX);
    expect(trouble).toBe("desktopLinux");
    expect(words).toMatch(/app for Linux gets no microphone\. Open this server in a browser/);
    expect((await told(MAC))[0]).toBe("denied");
    // On the pages of the Android app too, whose web view names Linux as well.
    phone();
    expect((await told("Mozilla/5.0 (Linux; Android 16; wv)"))[0]).toBe("denied");
  });
});
