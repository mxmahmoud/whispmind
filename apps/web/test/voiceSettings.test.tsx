import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminPluginInfo } from "@whispmind/shared";
import { FakeDocument, press, propsOf, type FakeNode } from "./fakeDom";
import { settled } from "./settled";

/** The assistant's settings of the voice, drawn among the plugins: the models a service offers, and a try of the services. */

const server = vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return { asked: [] as string[], values: {} as Record<string, string | { set: boolean }>, voice: {} as object, models: (async () => ({ models: [] })) as (use: string) => Promise<{ models: string[] }> };
});
vi.mock("../src/lib/api", async (original) => {
  const real = await original<typeof import("../src/lib/api")>();
  return {
    ...real,
    api: async (path: string, init?: { body?: { values?: Record<string, string> } }) => {
      server.asked.push(path);
      if (path.startsWith("/plugins/assistant/voice/models")) return server.models(path.split("=")[1]!);
      if (path === "/plugins/assistant/info") return { voice: server.voice };
      Object.assign(server.values, init?.body?.values);
      const text = (key: string) => ({ key, label: key, type: "text" }) as const;
      const settings = [text("model"), text("voiceAddress"), { key: "voiceKey", label: "voiceKey", type: "password", tiedTo: ["voiceAddress"] }, text("voiceModel"), text("voiceSpeechAddress"), text("voiceSpeechModel"), text("voiceName")];
      const plugin = { id: "assistant", name: "Assistant", description: "", version: "1.0.0", builtin: true, enabled: true, settings, values: { ...server.values } };
      return { plugins: [plugin as unknown as AdminPluginInfo], broken: [], canInstall: false, folder: null, desktop: false };
    },
  };
});

import { asRecording } from "../src/ai/voice/recording";
import { PluginsAdmin } from "../src/pages/PluginsAdmin";

let doc: FakeDocument;
let client: QueryClient;
let root: { unmount: () => void } | null = null;
/** What the browser sends to the plugin's routes of the voice, and what comes back. */
let sent: { path: string; type: string; body: string }[];
let answers: Record<string, () => Response | Promise<Response>>;
/** The sounds played, each until its end is called. */
let playing: { onended: (() => void) | null; stopped: boolean }[];

/** Two channels of a quarter of a second, one half as loud as full and the other silent. */
const decoded = { numberOfChannels: 2, length: 4000, getChannelData: (i: number) => new Float32Array(4000).fill(i ? 0 : 0.5) };

beforeEach(() => {
  doc = new FakeDocument();
  sent = [];
  playing = [];
  server.asked = [];
  server.values = { voiceAddress: "https://hears.example/v1", voiceSpeechAddress: "https://reads.example/v1", voiceSpeechModel: "tts-1" };
  server.voice = { listen: "service", speak: "service", host: "hears.example", speakHost: "reads.example", seconds: 60, models: { listen: "whisper-1", speak: "tts-1", voice: "nova" } };
  server.models = async () => ({ models: [] });
  answers = {
    "/api/plugins/assistant/voice/speech": () => new Response("a sound"),
    "/api/plugins/assistant/voice/text": () => Response.json({ text: "On Tuesday the meeting begins." }),
  };
  class Sound {
    state = "running";
    destination = {};
    resume = async () => {};
    close = async () => {};
    decodeAudioData = async () => decoded;
    createBufferSource = () => {
      const node = { onended: null as (() => void) | null, stopped: false, connect: () => {}, start: () => {}, stop: () => (node.stopped = true) };
      playing.push(node);
      return node;
    };
  }
  vi.stubGlobal("OfflineAudioContext", class { decodeAudioData = async () => decoded; });
  vi.stubGlobal("document", Object.assign(doc, { visibilityState: "visible" }));
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, AudioContext: Sound, setTimeout, clearTimeout }));
  vi.stubGlobal("fetch", async (path: string, init: { headers: Record<string, string>; body: string | Blob }) => {
    sent.push({ path, type: init.headers["content-type"]!, body: typeof init.body === "string" ? init.body : `${init.body.size} bytes` });
    return answers[path]!();
  });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  client.clear();
  vi.unstubAllGlobals();
});

async function does(fn: () => void) {
  await act(async () => fn());
  await settled();
}

async function draw() {
  const { createRoot } = await import("react-dom/client");
  const box = doc.body.appendChild(doc.createElement("div"));
  const drawn = createRoot(box as unknown as Element);
  root = drawn;
  await does(() =>
    drawn.render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <PluginsAdmin />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  const input = (label: string) => box.querySelectorAll("label").find((l) => l.textContent.startsWith(label))!.querySelector("input")!;
  const button = (words: string) => box.querySelectorAll("button").find((b) => b.textContent.includes(words));
  return {
    box,
    button,
    press: (words: string) => does(() => press(button(words))),
    value: (label: string) => propsOf(input(label)).value as string,
    type: (label: string, value: string) => does(() => propsOf(input(label)).onChange({ target: { value } })),
    save: () => does(() => void propsOf(box.querySelector("form")!).onSubmit({ preventDefault: () => {} })),
    models: (use: string) => box.querySelector(`[data-voice-models='${use}']`),
    attempt: () => box.querySelector("[data-voice-try]"),
    lines: () => box.querySelector("[data-voice-try]")!.querySelectorAll("li").map((li: FakeNode) => li.textContent.replace(/\d+\.\d\d s/g, "0.00 s")),
  };
}

describe("the models a speech service offers", () => {
  it("are asked for only at a press, and one that is chosen stands in the field, to be saved", async () => {
    server.models = async (use) => ({ models: use === "speak" ? ["kokoro", "tts-1"] : ["whisper-1"] });
    const page = await draw();
    expect(server.asked.filter((path) => path.includes("models"))).toEqual([]);
    await does(() => press(page.models("speak")!.querySelector("button")!));
    expect(server.asked.filter((path) => path.includes("models"))).toEqual(["/plugins/assistant/voice/models?for=speak"]);
    const choice = page.models("speak")!.querySelector("select")!;
    expect(choice.querySelectorAll("option").map((o) => o.textContent)).toEqual(["Choose from 2 models", "kokoro", "tts-1"]);
    expect(page.models("speak")!.querySelector("[role='status']")!.textContent).toBe("The list has all models of the service, also those for other uses.");
    expect(propsOf(choice).value).toBe("tts-1");
    await does(() => propsOf(choice).onChange({ target: { value: "kokoro" } }));
    expect([page.value("voiceSpeechModel"), propsOf(page.models("speak")!.querySelector("select")!).value]).toEqual(["kokoro", "kokoro"]);
    // Any other name can still be typed.
    await page.type("voiceSpeechModel", "my-own");
    expect(propsOf(page.models("speak")!.querySelector("select")!).value).toBe("");
    await page.save();
    expect(server.values.voiceSpeechModel).toBe("my-own");
  });

  it("take the focus from the button that asked for them, and each says for which setting it is", async () => {
    let come = (_: { models: string[] }) => {};
    server.models = () => new Promise((resolve) => (come = resolve));
    const page = await draw();
    const named = (what: string) => ["listen", "speak"].map((use) => page.models(use)?.querySelector(what)?.getAttribute("aria-label"));
    expect(named("button")).toEqual(["Show the service's models (voiceModel)", "Show the service's models (voiceSpeechModel)"]);
    const button = page.models("speak")!.querySelector("button")!;
    button.focus();
    await does(() => press(button));
    const status = () => page.models("speak")!.querySelector("[role='status']")!.textContent;
    expect([doc.activeElement === button, button.getAttribute("aria-disabled"), status()]).toEqual([true, "true", "Asking the service…"]);
    // It is asked once, however often it is pressed.
    await does(() => press(button));
    expect(server.asked.filter((path) => path.includes("models"))).toHaveLength(1);
    await does(() => come({ models: ["kokoro"] }));
    expect(doc.activeElement).toBe(page.models("speak")!.querySelector("select"));
    expect(named("select")).toEqual([undefined, "Choose: 1 model (voiceSpeechModel)"]);
    // Who has gone on to something else stays there.
    await does(() => press(page.models("listen")!.querySelector("button")!));
    await does(() => come({ models: ["whisper-1"] }));
    expect([page.models("listen")!.querySelector("select") !== null, doc.activeElement]).toEqual([true, page.models("speak")!.querySelector("select")]);
  });

  it("are no error where a service has no such list, and why it can't be asked is said", async () => {
    const page = await draw();
    await does(() => press(page.models("listen")!.querySelector("button")!));
    expect(page.models("listen")!.textContent).toContain("The service gives no list of its models. Type the name of the model. If the try fails too, check the address: it often ends in /v1.");
    server.models = async () => Promise.reject(new Error("The service refused the key."));
    await does(() => press(page.models("listen")!.querySelector("button")!));
    expect(page.models("listen")!.textContent).toContain("The service refused the key.");
  });

  it("are those of the saved address: one that is only typed is asked nothing", async () => {
    const page = await draw();
    await page.type("voiceSpeechAddress", "https://other.example/v1");
    expect(page.models("speak")).toBeNull();
    expect(page.box.textContent).toContain("Save the settings to choose from the service's models.");
    expect(page.models("listen")).not.toBeNull();
    // Without an address of its own, the reading goes by the first one.
    await page.type("voiceAddress", "https://other.example/v1");
    expect(page.models("listen")).toBeNull();
    await page.save();
    expect([page.models("listen"), page.models("speak")].every(Boolean)).toBe(true);
    server.values = {};
    server.voice = { listen: null, speak: "device", host: null, seconds: 60, models: { listen: null, speak: null } };
    await does(() => void client.invalidateQueries());
    expect([page.models("listen"), page.models("speak"), page.attempt()]).toEqual([null, null, null]);
    expect(page.box.textContent).not.toContain("Save the settings to choose");
  });
});

describe("a try of the speech services", () => {
  const sentence = "On Tuesday the meeting begins at half past two, in the small room on the left.";

  it("reads a sentence aloud, has that very sound understood, and says how long each took", async () => {
    const page = await draw();
    expect(page.attempt()!.textContent).toContain(sentence);
    await page.press("Try the speech service");
    expect(sent).toEqual([
      { path: "/api/plugins/assistant/voice/speech", type: "application/json", body: JSON.stringify({ text: sentence }) },
      { path: "/api/plugins/assistant/voice/text", type: "audio/wav", body: "8044 bytes" },
    ]);
    expect(page.lines()).toEqual(["Reading aloud · 0.00 s · tts-1, nova, reads.exampleUnderstanding · 0.00 s · whisper-1, hears.example“On Tuesday the meeting begins.”"]);
    // It is heard to its end.
    expect([page.attempt()!.getAttribute("data-voice-try"), playing.length]).toEqual(["speaking", 1]);
    await does(() => playing[0]!.onended!());
    expect(page.attempt()!.getAttribute("data-voice-try")).toBe("off");

    // Another service, saved: the first try stays, to compare.
    await page.type("voiceSpeechAddress", "https://quick.example/v1");
    expect(propsOf(page.button("Try the speech service")!).disabled).toBe(true);
    expect(page.attempt()!.textContent).toContain("Save the settings first");
    server.voice = { ...server.voice, speakHost: "quick.example" };
    await page.save();
    await page.press("Try the speech service");
    expect(page.lines().map((l) => /(reads|quick)\.example/.exec(l)![0])).toEqual(["quick.example", "reads.example"]);
    // Stopped, it is silent at once.
    await page.press("Stop");
    expect([playing[1]!.stopped, page.attempt()!.getAttribute("data-voice-try")]).toEqual([true, "off"]);
  });

  it("says plainly which service failed and why, and hands on no sound that isn't one", async () => {
    const refusal = (message: string) => () => Response.json({ error: "unreachable", message }, { status: 502 });
    answers["/api/plugins/assistant/voice/text"] = refusal("The speech service can't be reached. (connect ECONNREFUSED)");
    const page = await draw();
    await page.press("Try the speech service");
    expect(page.lines()).toEqual(["Reading aloud · 0.00 s · tts-1, nova, reads.exampleUnderstanding · whisper-1, hears.exampleThe speech service can't be reached. (connect ECONNREFUSED)"]);
    await does(() => playing[0]!.onended!());

    answers["/api/plugins/assistant/voice/speech"] = refusal("The service refused the key.");
    await page.press("Try the speech service");
    expect(page.lines()[0]).toBe("Reading aloud · tts-1, nova, reads.exampleThe service refused the key.Understanding · whisper-1, hears.exampleNot tried, as there was no sound.");
    expect(page.attempt()!.getAttribute("data-voice-try")).toBe("off");

    answers["/api/plugins/assistant/voice/speech"] = () => new Response("<html>");
    vi.stubGlobal("OfflineAudioContext", class { decodeAudioData = async () => Promise.reject(new DOMException("Unable to decode audio data")); });
    await page.press("Try the speech service");
    expect(page.lines()[0]).toMatch(/^Reading aloud · tts-1, nova, reads\.exampleThe answer of the speech service can't be used\./);
    expect(sent.map((s) => s.path.split("/").at(-1))).toEqual(["speech", "text", "speech", "speech"]);
    expect(playing).toHaveLength(1);
  });

  it("says that it waits for the text once the sentence is read, and is ended by closing the settings", async () => {
    let come = (_: Response) => {};
    answers["/api/plugins/assistant/voice/text"] = () => new Promise((resolve) => (come = resolve));
    const page = await draw();
    const state = () => page.attempt()!.getAttribute("data-voice-try");
    const row = () => does(() => press(page.box.querySelector("[aria-expanded]")!));
    await row();
    await page.press("Try the speech service");
    expect([state(), page.attempt()!.textContent.includes("Speaking")]).toEqual(["speaking", true]);
    await does(() => playing[0]!.onended!());
    expect([state(), page.attempt()!.textContent.includes("Turning it into text…")]).toEqual(["writing", true]);
    await does(() => come(Response.json({ text: "On Tuesday." })));
    expect([state(), page.lines().length]).toEqual(["off", 1]);

    await page.press("Try the speech service");
    expect(state()).toBe("speaking");
    await row();
    expect([state(), playing[1]!.stopped]).toEqual(["off", true]);
    await does(() => come(Response.json({ text: "Too late." })));
    // What was tried before is still there when the settings are opened again.
    await row();
    expect(page.lines().map((l) => l.includes("On Tuesday."))).toEqual([false, true]);
  });

  it("has its own sentence understood in the language it is written in, whatever language the administrator speaks", async () => {
    // German is spoken on this device, and chosen for the voice chat. The sentence of the try is the interface's: the
    // service is told no other language for it, and so takes that of the account.
    vi.stubGlobal("navigator", { userAgent: "", languages: ["de-DE", "en-US"] });
    vi.stubGlobal("localStorage", { getItem: (key: string) => (key === "whispmind-voice-language" ? "de" : null), setItem: () => {}, removeItem: () => {} });
    const page = await draw();
    expect(page.attempt()!.textContent).toContain(sentence);
    await page.press("Try the speech service");
    expect(sent.map((s) => s.path)).toEqual(["/api/plugins/assistant/voice/speech", "/api/plugins/assistant/voice/text"]);
    await does(() => playing[0]!.onended!());
  });

  it("only reads where no service understands, and isn't there where the device does both", async () => {
    server.voice = { listen: "browser", speak: "service", host: null, speakHost: "reads.example", seconds: 60, models: { listen: null, speak: "tts-1" } };
    const page = await draw();
    await page.press("Try the speech service");
    await does(() => playing[0]!.onended!());
    expect(sent.map((s) => s.path)).toEqual(["/api/plugins/assistant/voice/speech"]);
    expect(page.lines()).toEqual(["Reading aloud · 0.00 s · tts-1, reads.example"]);
    server.voice = { listen: "browser", speak: "device", host: null, seconds: 60, models: { listen: null, speak: null } };
    await does(() => void client.invalidateQueries());
    expect(page.attempt()).toBeNull();
  });
});

describe("a sound as a recording", () => {
  it("is WAV with one channel, in the rate models listen with", async () => {
    const recording = await asRecording(new ArrayBuffer(8));
    const view = new DataView(await recording.arrayBuffer());
    const word = (at: number) => String.fromCharCode(...new Uint8Array(view.buffer, at, 4));
    expect([recording.type, word(0), word(8), word(12), word(36)]).toEqual(["audio/wav", "RIFF", "WAVE", "fmt ", "data"]);
    expect([view.getUint16(22, true), view.getUint32(24, true), view.getUint32(28, true), view.getUint32(40, true)]).toEqual([1, 16_000, 32_000, 8000]);
    // The middle of a channel at half and a silent one.
    expect(view.getInt16(44, true)).toBe(Math.trunc(0.25 * 0x7fff));
  });
});
