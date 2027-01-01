import dns from "node:dns";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { FISH, FISH_3, HEARS, HEYGEN, openRouter, VOICES, WHISPER } from "./openrouter-fake.js";
// @ts-expect-error plain JavaScript plugin
import { heardLanguage, languageIn } from "../plugins/assistant/voice-language.js";
// @ts-expect-error plain JavaScript plugin
import { askInTurn, createRests } from "../plugins/assistant/voice-models.js";
// @ts-expect-error plain JavaScript plugin
import { heardIn, listenMs, modelList, refusalOf, speakMs, speechService, VOICE_MS } from "../plugins/assistant/voice.js";

/**
 * Several models for one use of the voice, asked in turn: which one comes after which, what is left out for how long, what the sound is
 * that the browser gets, and in which language something was said. Against a stand-in that answers as OpenRouter was measured to.
 */

const A = "/api/plugins/assistant";
const KEY = "speech-key-0123456789abcdef";
const SECOND = 1000;

let app: FastifyInstance;
let boris: Client;
let router: Awaited<ReturnType<typeof openRouter>>;

/** A WAV recording of silence: 8,000 samples of one byte a second. */
function wav(seconds = 2): Buffer {
  const size = Math.round(seconds * 8000);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + size, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(8000, 24);
  head.writeUInt32LE(8000, 28);
  head.writeUInt16LE(1, 32);
  head.writeUInt16LE(8, 34);
  head.write("data", 36);
  head.writeUInt32LE(size, 40);
  return Buffer.concat([head, Buffer.alloc(size, 128)]);
}

beforeEach(async () => {
  router = await openRouter();
  app = await makeApp();
  boris = await setupAdmin(app);
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await app.close();
  await router.close();
});

const READS = `${HEYGEN}, ${FISH}, ${FISH_3}`;
async function enable(values: Record<string, unknown> = {}) {
  const res = await boris.patch("/api/admin/plugins/assistant", {
    enabled: true,
    values: { provider: "openai", address: "http://127.0.0.1:9/v1", voiceAddress: router.base, voiceKey: KEY, voiceModel: `${HEARS}, ${WHISPER}`, voiceSpeechModel: READS, voiceName: "nadine, a1, a2", ...values },
  });
  expect(res.statusCode, res.body).toBe(200);
  expect(res.json().plugin.error).toBeNull();
}
const say = (query = "", who = boris) => who.request("POST", `${A}/voice/text${query}`, wav(), { "content-type": "audio/wav" });
const read = (text = "Two tasks are left.", model?: string, who = boris) => who.post(`${A}/voice/speech`, { text, ...(model ? { model } : {}) });
const info = async (who = boris) => (await who.get(`${A}/info`)).json();
const reader = (res: { headers: Record<string, unknown> }) => decodeURIComponent(String(res.headers["x-voice-model"]));
/** Which models were asked since this was called last. */
const models = () => router.asked.splice(0).map((one) => one.model);
const sends = (status: number, body: unknown, type = "application/json") => (res: import("node:http").ServerResponse) =>
  void res.writeHead(status, { "content-type": type }).end(typeof body === "string" ? body : JSON.stringify(body));
const error = (message: string, code: number) => sends(code, { error: { message, code } });
/** Only the clock: requests go on as they do. */
const clock = () => vi.useFakeTimers({ toFake: ["Date"] });
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

describe("the sound of a model", () => {
  it("is asked for as mp3, and as samples in a WAV file of the right length where a model makes nothing else, which is asked wrongly only once", async () => {
    await enable();
    const first = await read();
    expect([first.statusCode, reader(first)]).toEqual([200, HEYGEN]);
    expect(router.asked.map(({ model, voice, format }) => [model, voice, format])).toEqual([
      [HEYGEN, "nadine", "mp3"],
      [HEYGEN, "nadine", "pcm"],
    ]);
    const sound = first.rawPayload;
    const size = sound.length - 44;
    expect([sound.toString("latin1", 0, 4), sound.readUInt32LE(4), sound.toString("latin1", 8, 16), sound.readUInt32LE(16)]).toEqual(["RIFF", 36 + size, "WAVEfmt ", 16]);
    // Whole numbers, one channel, 44,100 a second of 16 bits.
    expect([sound.readUInt16LE(20), sound.readUInt16LE(22), sound.readUInt32LE(24), sound.readUInt32LE(28), sound.readUInt16LE(32), sound.readUInt16LE(34)]).toEqual([1, 1, 44_100, 88_200, 2, 16]);
    expect([sound.toString("latin1", 36, 40), sound.readUInt32LE(40), size > 0 && size % 2]).toEqual(["data", size, 0]);
    models();
    await read();
    expect(router.asked.map(({ format }) => format)).toEqual(["pcm"]);
    expect((await info()).voice.rows.speak).toEqual([{ model: HEYGEN, voice: "nadine" }, { model: FISH, voice: "a1" }, { model: FISH_3, voice: "a2" }]);
  });

  it("goes on as it comes from one model alone, and a service that knows no format is asked without one from then on", async () => {
    await enable({ voiceSpeechModel: "old-tts", voiceName: null });
    router.instead.set("old-tts", (res, { format }) => (format ? error("unexpected field", 422)(res) : sends(200, "a sound", "audio/mpeg")(res)));
    expect([(await read()).body, (await read()).body]).toEqual(["a sound", "a sound"]);
    expect(router.asked.map(({ voice, format }) => [voice, format])).toEqual([["alloy", "mp3"], ["alloy", undefined], ["alloy", undefined]]);
    // Samples that come unasked are none that a browser plays. OpenAI's have 24,000 a second and don't say so.
    router.instead.set("old-tts", sends(200, "abcde", "audio/pcm"));
    const bare = (await read()).rawPayload;
    expect([bare.length, bare.readUInt32LE(24), bare.readUInt32LE(40), bare.toString("latin1", 44)]).toEqual([48, 24_000, 4, "abcd"]);
  });
});

describe("a sound that is played while it comes", () => {
  type Res = import("node:http").ServerResponse;
  /** The sound as a browser gets it: its pieces, with when each came, and whether it broke off. */
  const flowing = async (text: string, stream = true) => {
    const { port } = app.server.address() as AddressInfo;
    const began = Date.now();
    const res = await fetch(`http://127.0.0.1:${port}${A}/voice/speech`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: boris.cookie },
      body: JSON.stringify({ text, stream }),
    });
    const pieces: string[] = [];
    let first = 0;
    let broke = false;
    try {
      for await (const piece of res.body as unknown as AsyncIterable<Uint8Array>) {
        first ||= Date.now() - began;
        pieces.push(Buffer.from(piece).toString("latin1"));
      }
    } catch {
      broke = true;
    }
    return { model: decodeURIComponent(res.headers.get("x-voice-model") ?? ""), samples: res.headers.get("x-voice-samples"), sound: pieces.join(""), first, whole: Date.now() - began, broke };
  };
  /** Begins at once, and goes on after 600 ms; or breaks off there. */
  const slowly = (type: string, breaks = false) => (res: Res) => {
    res.writeHead(200, { "content-type": type });
    res.write("abcd");
    setTimeout(() => (breaks ? res.destroy() : res.end("efgh")), 600);
  };
  beforeEach(async () => void (await app.listen({ port: 0, host: "127.0.0.1" })));

  it("is passed on from its first byte also where several models stand in the row, and bare samples as they are, with what they are", async () => {
    await enable();
    router.instead.set(HEYGEN, (res, { format }) => (format === "pcm" ? slowly("audio/pcm;rate=44100;channels=1") : error(`response_format "${format}" is not supported. Supported: pcm.`, 400))(res));
    const first = await flowing("Two tasks are left.");
    expect([first.model, first.samples, first.sound, first.broke]).toEqual([HEYGEN, "44100 1", "abcdefgh", false]);
    expect(first.first).toBeLessThan(500);
    expect(first.whole).toBeGreaterThan(550);
    router.instead.set(HEYGEN, slowly("audio/mpeg"));
    expect(await flowing("Two.")).toMatchObject({ samples: null, sound: "abcdefgh", broke: false });
    // A tab of before asks for nothing of the kind, and gets a whole file.
    router.instead.set(HEYGEN, slowly("audio/pcm;rate=44100;channels=1"));
    const old = await flowing("Two.", false);
    expect([old.samples, old.sound.slice(0, 4), old.sound.length, old.first > 550]).toEqual([null, "RIFF", 52, true]);
  });

  it("is left to the next model where it is empty or ends before it has begun, and noted where it breaks off later", async () => {
    await enable();
    for (const nothing of [sends(200, "", "audio/mpeg"), (res: Res) => void (res.writeHead(200, { "content-type": "audio/mpeg" }), res.flushHeaders(), setTimeout(() => res.destroy(), 20))]) {
      await enable({ voiceWords: String(Math.random()) });
      router.instead.set(HEYGEN, nothing);
      expect(await flowing("Two.")).toMatchObject({ model: FISH, sound: `ID3 ${FISH}`, broke: false });
    }
    await enable({ voiceWords: "breaks" });
    router.instead.set(HEYGEN, slowly("audio/mpeg", true));
    expect(await flowing("Two.")).toMatchObject({ model: HEYGEN, sound: "abcd", broke: true });
    expect((await info()).voice.rows.speak[0].failed).toMatchObject({ why: "down", until: expect.any(Number) });
    // The rest is asked for anew, and comes from the next one.
    models();
    expect([(await flowing("Two.")).model, models()]).toEqual([FISH, [FISH]]);
  });

  it("is ended with the plugin, or when its settings are saved", async () => {
    await enable();
    const { port } = app.server.address() as AddressInfo;
    const ended = new Promise<void>((resolve) =>
      router.instead.set(HEYGEN, (res) => {
        res.writeHead(200, { "content-type": "audio/mpeg" }).write("abcd");
        res.on("close", resolve);
      }),
    );
    const res = await fetch(`http://127.0.0.1:${port}${A}/voice/speech`, { method: "POST", headers: { "content-type": "application/json", cookie: boris.cookie }, body: JSON.stringify({ text: "Two.", stream: true }) });
    const reader = res.body!.getReader();
    await reader.read();
    const began = Date.now();
    await enable({ voiceWords: "another" });
    await ended;
    await expect(reader.read()).rejects.toThrow();
    // At once, and not as one that has stopped coming.
    expect(Date.now() - began).toBeLessThan(2_000);
    // That it was stopped says nothing of the service.
    expect((await info()).voice.rows.speak[0]).toEqual({ model: HEYGEN, voice: "nadine" });
  });

  it("is ended upstream when the person stops it, and no model is left out for that", async () => {
    await enable();
    const { port } = app.server.address() as AddressInfo;
    const ended = new Promise<void>((resolve) =>
      router.instead.set(HEYGEN, (res) => {
        res.writeHead(200, { "content-type": "audio/mpeg" }).write("abcd");
        res.on("close", resolve);
      }),
    );
    const stop = new AbortController();
    const res = await fetch(`http://127.0.0.1:${port}${A}/voice/speech`, { method: "POST", headers: { "content-type": "application/json", cookie: boris.cookie }, body: JSON.stringify({ text: "Two.", stream: true }), signal: stop.signal });
    await res.body!.getReader().read();
    stop.abort();
    await ended;
    await new Promise((r) => setTimeout(r, 50));
    expect((await info()).voice.rows.speak[0]).toEqual({ model: HEYGEN, voice: "nadine" });
  });
});

describe("a service that answers in its own way", () => {
  it("reads as before where it breaks on a format it doesn't know, and isn't asked for that one again", async () => {
    for (const status of [500, 501]) {
      await enable({ voiceSpeechModel: "old-tts", voiceName: "ada", voiceWords: String(status) });
      router.instead.set("old-tts", (res, { format }) => (format ? error("ffmpeg not found", status) : sends(200, "a sound", "audio/wav"))(res));
      models();
      expect([(await read()).body, (await read()).body, (await read()).body]).toEqual(["a sound", "a sound", "a sound"]);
      // That it broke may have been chance: it is asked for the format twice.
      expect(router.asked.map(({ format }) => format)).toEqual(["mp3", undefined, "mp3", undefined, undefined]);
    }
    // One that broke by chance goes on in the format it was asked for.
    await enable({ voiceSpeechModel: FISH, voiceName: "ada" });
    router.instead.set(FISH, (res, { format }) => (router.instead.delete(FISH), format ? error("oops", 500) : sends(200, "", "audio/mpeg"))(res));
    models();
    expect([(await read()).rawPayload.toString("latin1", 0, 4), (await read()).body, (await read()).body]).toEqual(["RIFF", `ID3 ${FISH}`, `ID3 ${FISH}`]);
    router.instead.set(FISH, error("oops", 500));
    models();
    await read();
    expect(router.asked.map(({ format }) => format)).toEqual(["mp3"]);
    // One that is only overloaded isn't asked twice.
    await enable({ voiceSpeechModel: "old-tts", voiceName: "ada" });
    router.instead.set("old-tts", error("overloaded", 503));
    models();
    expect([(await read()).statusCode, models()]).toEqual([502, ["old-tts"]]);
  });

  it("keeps the words to go by where it only refuses to name the language, and doesn't say that this is why", async () => {
    await enable({ voiceModel: HEARS, voiceWords: "OpenRouter, Mia" });
    router.instead.set(HEARS, (res, { format }) => (format === "verbose_json" ? error("Bad request", 400) : sends(200, { text: "Was steht heute an?" }))(res));
    expect((await say("?lang=auto")).json()).toEqual({ text: "Was steht heute an?", model: HEARS, language: "de" });
    await say("?lang=auto");
    await say("?lang=de");
    expect(router.asked.map(({ format, prompt }) => [format, prompt])).toEqual(["verbose_json", "json", "json", "json"].map((format) => [format, "OpenRouter, Mia"]));
  });

  it("has samples in numbers that no sound has: the next model reads, and no noise is played", async () => {
    clock();
    for (const type of ["audio/pcm;rate=1", "audio/pcm;rate=0", "audio/pcm;rate=99999999999999999999", "audio/pcm;rate=44.1;channels=1", "audio/pcm;channels=6", "audio/pcm;rate=24000;channels=0"]) {
      later(61 * SECOND);
      await enable({ voiceWords: type.replace(/[;,]/g, " ") });
      router.instead.set(HEYGEN, sends(200, "abcdefgh", type));
      expect([type, reader(await read())]).toEqual([type, FISH]);
      expect((await info()).voice.rows.speak[0].failed.why).toBe("odd");
    }
    // Two channels are heard as two.
    await enable({ voiceWords: "stereo" });
    router.instead.set(HEYGEN, sends(200, "abcdefghij", 'audio/pcm; rate="48000"; channels=2'));
    const sound = (await read()).rawPayload;
    expect([sound.length, sound.readUInt16LE(22), sound.readUInt32LE(24), sound.readUInt32LE(28), sound.readUInt16LE(32), sound.readUInt32LE(40)]).toEqual([52, 2, 48_000, 192_000, 4, 8]);
  });

  it("is given up when its sound, or its refusal, trickles in without an end", async () => {
    await enable({ voiceSpeechModel: `${HEYGEN}, ${FISH}` });
    const trickles = (status: number) => (res: import("node:http").ServerResponse) => {
      res.writeHead(status, { "content-type": status === 200 ? "audio/mpeg" : "application/json" });
      const timer = setInterval(() => res.write("."), 300);
      res.on("close", () => clearInterval(timer));
    };
    for (const status of [200, 503]) {
      await enable({ voiceWords: `trickles ${status}` });
      router.instead.set(HEYGEN, trickles(status));
      const began = Date.now();
      expect([status, reader(await read("Two."))]).toEqual([status, FISH]);
      expect(Date.now() - began).toBeLessThan(16_000);
    }
    expect((await info()).voice.rows.speak[0].failed.why).toBe("down");
  }, 60_000);

  it("is read quickly, however long its refusal is", () => {
    const began = performance.now();
    for (const words of ["model ", "no such ", "unknown "]) expect(refusalOf(400, words.repeat(256 * 1024 / words.length), null).why).toMatch(/refused|gone/);
    expect(performance.now() - began).toBeLessThan(500);
  });

  it("may have names that no setting can hold: they aren't offered", () => {
    const list = { data: [{ id: "a, b" }, { id: "c\nd" }, { id: "e؛f" }, { id: "fine", supported_voices: ["Nadine, warm", "x\r\ny", "one;two", "bram", "-", 5] }] };
    expect(modelList(JSON.stringify(list), "speak")).toEqual([{ name: "fine", voices: ["bram"] }]);
  });
});

describe("the next model", () => {
  it("reads when the one before is overloaded, gone, answers with no sound or breaks off, and the first isn't waited for again", async () => {
    clock();
    for (const [why, fails] of [
      ["down", error("overloaded", 503)],
      ["gone", error("No endpoints found for this model", 404)],
      ["gone", error(`${HEYGEN} is not a valid model ID`, 400)],
      ["quota", error("Insufficient credits", 402)],
      ["limit", error("slow down", 429)],
      ["refused", error("This model is not available in your region", 403)],
      ["odd", sends(200, { error: "no" })],
      ["odd", sends(200, "<html>", "text/html")],
      ["odd", sends(200, "", "audio/mpeg")],
      ["down", (res: import("node:http").ServerResponse) => void (res.writeHead(200, { "content-type": "audio/mpeg", "content-length": "1000" }), res.write("half of"), setTimeout(() => res.destroy(), 20))],
      ["down", (res: import("node:http").ServerResponse) => void res.destroy()],
    ] as const) {
      // The limit of a minute holds for the stand-in as well.
      later(61 * SECOND);
      await enable({ voiceWords: String(Math.random()) });
      router.instead.set(HEYGEN, fails);
      models();
      const res = await read();
      expect([why, res.statusCode, reader(res), res.body]).toEqual([why, 200, FISH, `ID3 ${FISH}`]);
      expect([why, models().at(-1)]).toEqual([why, FISH]);
      await read();
      expect([why, models()]).toEqual([why, [FISH]]);
      const { failed } = (await info()).voice.rows.speak[0];
      expect([failed.why, failed.at, failed.until > Date.now()]).toEqual([why, Date.now(), true]);
    }
    // Once it is well again, it is asked again after a while, and says so.
    router.instead.clear();
    later(31 * SECOND);
    expect(reader(await read())).toBe(HEYGEN);
    expect((await info()).voice.rows.speak[0].failed).toMatchObject({ why: "down", over: true });
    later(25 * 3600 * SECOND);
    expect((await info()).voice.rows.speak[0]).toEqual({ model: HEYGEN, voice: "nadine" });
  });

  it("understands in the same way, and a second try is no second request of the person", async () => {
    await enable({ dailyLimit: 3 });
    router.instead.set(HEARS, sends(200, "<html>fine</html>"));
    expect((await say("?lang=de")).json()).toEqual({ text: "Guten Morgen! Was steht heute an?", model: WHISPER });
    expect(router.asked.map(({ model, language, format }) => [model, language, format])).toEqual([[HEARS, "de", "json"], [WHISPER, "de", "json"]]);
    router.instead.set(HEYGEN, error("overloaded", 503));
    await read();
    expect((await info()).used).toBe(2);
    // An empty text is an answer: nothing was said.
    router.heard = "";
    models();
    expect((await say()).json()).toEqual({ text: "", model: WHISPER });
    expect(models()).toEqual([WHISPER]);
  });

  it("is asked when the one before doesn't begin in time, which is short", async () => {
    await enable();
    router.instead.set(HEYGEN, () => {});
    const began = Date.now();
    expect(reader(await read())).toBe(FISH);
    const took = Date.now() - began;
    expect(took).toBeGreaterThan(3500);
    expect(took).toBeLessThan(9000);
    expect((await info()).voice.rows.speak[0].failed.why).toBe("slow");
    // Alone in its row, a model has the time it always had.
    expect([listenMs(60, { several: false }), speakMs(900, { several: false })]).toEqual([VOICE_MS, VOICE_MS]);
    expect([listenMs(7, { several: true }), listenMs(60, { several: true }), listenMs(null, { several: true })]).toEqual([6400, 17_000, 17_000]);
    expect([speakMs(100, { several: true }), speakMs(1000, { several: true }), speakMs(100, { several: true, last: true })]).toEqual([4800, 12_000, 24_800]);
  }, 20_000);

  it("isn't asked when the key is refused: administrators are told", async () => {
    await enable();
    const member = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice", locale: "de" });
    for (const model of [HEYGEN, FISH, FISH_3]) router.instead.set(model, error("No auth credentials found", 401));
    const refused = await read(undefined, undefined, member);
    expect([refused.statusCode, refused.json().error, refused.json().details]).toEqual([502, "provider_key", { kind: "key", device: true }]);
    expect(refused.json().message).toContain("Schlüssel");
    expect(models()).toEqual([HEYGEN]);
    expect((await info()).voice.rows.speak.map((one: { failed?: { why: string } }) => one.failed?.why)).toEqual(["key", undefined, undefined]);
    expect((await info(member)).voice).not.toHaveProperty("rows");
    // Nor where nobody is there: all of them are at that address.
    await enable({ voiceAddress: "http://127.0.0.1:1/v1", voiceKey: KEY });
    const away = await read();
    expect([away.json().error, away.json().details]).toEqual(["unreachable", { kind: "down", device: true }]);
  });

  it("isn't sent a recording that two before it refuse as such, and none of them is left out for it", async () => {
    await enable({ voiceModel: `${HEARS}, ${WHISPER}, cohere/transcribe-2` });
    for (const model of [HEARS, WHISPER]) router.instead.set(model, error("Could not decode audio", 400));
    const bad = await say();
    expect([bad.statusCode, bad.json().error, bad.json().details]).toEqual([502, "provider_error", { kind: "refused" }]);
    expect(models()).toEqual([HEARS, WHISPER]);
    // The next recording is all right.
    router.instead.clear();
    expect((await say()).json().model).toBe(HEARS);
    models();
    // One that another model does understand was no fault of the recording: the first is left out.
    router.instead.set(HEARS, error("Could not decode audio", 400));
    expect([(await say()).json().model, (await say()).json().model]).toEqual([WHISPER, WHISPER]);
    expect(models()).toEqual([HEARS, WHISPER, WHISPER]);
    // Said of the recording, and not of the one before that was only overloaded.
    await enable({ voiceModel: `${HEARS}, ${WHISPER}, cohere/transcribe-2`, voiceWords: "anew" });
    router.instead.set(HEARS, error("overloaded", 503));
    for (const model of [WHISPER, "cohere/transcribe-2"]) router.instead.set(model, error("Could not decode audio", 400));
    expect((await say()).json()).toMatchObject({ error: "provider_error", details: { kind: "refused" } });
  });

  it("goes on with an answer in the voice it was begun in", async () => {
    clock();
    await enable();
    router.instead.set(HEYGEN, error("overloaded", 503));
    const used = reader(await read());
    router.instead.clear();
    later(60 * SECOND);
    models();
    // The first is well again: this answer stays with the second, the next one doesn't.
    expect([used, reader(await read("More.", used)), reader(await read("More."))]).toEqual([FISH, FISH, HEYGEN]);
    // That one fails, too: the others are asked, in their order. A name that isn't in the settings is no model to ask.
    router.instead.set(FISH, error("overloaded", 503));
    models();
    expect([reader(await read("More.", FISH)), reader(await read("More.", FISH)), reader(await read("More.", "somebody/else"))]).toEqual([HEYGEN, HEYGEN, HEYGEN]);
    expect(models()).toEqual([FISH, HEYGEN, HEYGEN, HEYGEN]);
  });
});

describe("a voice for each model", () => {
  it("that isn't known has the next one read, and administrators told; one voice for all is left out where it isn't known", async () => {
    await enable({ voiceName: "nobody, a1, -" });
    expect(reader(await read())).toBe(FISH);
    expect(router.asked.map(({ model, voice, format }) => [model, voice, format])).toEqual([[HEYGEN, "nobody", "mp3"], [HEYGEN, "nobody", "pcm"], [FISH, "a1", "mp3"]]);
    expect((await info()).voice.rows.speak[0].failed).toMatchObject({ why: "voice", status: 400 });

    await enable({ voiceName: "a1" });
    models();
    const res = await read();
    expect([reader(res), res.rawPayload.toString("latin1", 0, 4)]).toEqual([HEYGEN, "RIFF"]);
    await read();
    expect(router.asked.map(({ voice, format }) => [voice, format])).toEqual([["a1", "mp3"], ["a1", "pcm"], [undefined, "pcm"], [undefined, "pcm"]]);

    // Alone in its row, a model with a voice it doesn't have says so, as before.
    await enable({ voiceSpeechModel: HEYGEN, voiceName: "nobody" });
    const alone = await read();
    expect([alone.statusCode, alone.json().message]).toEqual([502, expect.stringContaining("Voice not found")]);
  });

  it("stands at the place of its model in the settings, for five models at most", () => {
    const rows = (values: object) => {
      const { listens, speaks } = speechService({ voiceAddress: "https://speech.example.org/v1", ...values }, { base: "", apiKey: "" });
      return { listens: listens.map((one: { model: string }) => one.model), speaks: speaks.map((one: { model: string; voice: string }) => `${one.model}:${one.voice}`) };
    };
    expect(rows({ voiceSpeechModel: "tts-1" })).toEqual({ listens: ["whisper-1"], speaks: ["tts-1:alloy"] });
    expect(rows({ voiceModel: "a; b،c , a", voiceSpeechModel: "a, b, c", voiceName: "x, -" })).toEqual({ listens: ["a", "b", "c"], speaks: ["a:x", "b:", "c:"] });
    expect(rows({ voiceSpeechModel: "a,,b", voiceName: "x,y,z" }).speaks).toEqual(["a:x", "b:z"]);
    expect(rows({ voiceSpeechModel: "a", voiceName: "-" }).speaks).toEqual(["a:"]);
    expect(rows({ voiceModel: "1,2,3,4,5,6,7" }).listens).toEqual(["1", "2", "3", "4", "5"]);
  });
});

describe("the limit of the free models", () => {
  it("leaves all of them out until it is over, for hearing and for reading, and says when that is", async () => {
    clock();
    await enable();
    router.limit.over = "min";
    router.limit.reset = Date.now() + 20 * SECOND;
    const res = await read();
    // The second isn't even asked: it would be refused as well.
    expect(models()).toEqual([HEYGEN]);
    expect([res.statusCode, res.json().error, res.json().details]).toEqual([502, "provider_rate_limited", { kind: "rate_limited", retryAfter: 20, device: true }]);
    later(5 * SECOND);
    expect((await read()).json().details).toEqual({ kind: "rate_limited", retryAfter: 15, device: true });
    expect(models()).toEqual([]);
    // One that costs something isn't held to it.
    expect((await say()).json().model).toBe(WHISPER);
    expect(models()).toEqual([WHISPER]);
    const { listen, speak } = (await info()).voice.rows;
    expect([...listen, ...speak].map((one: { failed?: { why: string; until: number } }) => one.failed && [one.failed.why, one.failed.until])).toEqual([
      ["free_minute", router.limit.reset],
      undefined,
      ...Array(3).fill(["free_minute", router.limit.reset]),
    ]);
    // None of it counts for the person but the recording that was understood.
    expect((await info()).used).toBe(1);
    router.limit.over = null;
    later(16 * SECOND);
    expect([reader(await read()), (await say()).json().model]).toEqual([HEYGEN, HEARS]);
  });

  it("is met by the 21st request within a minute, whatever it is for, and the one of a day lasts for that day", async () => {
    await enable({ voiceModel: HEARS });
    // The first one takes two: it learns the format.
    for (let i = 0; i < 10; i++) expect((await read()).statusCode).toBe(200);
    for (let i = 0; i < 9; i++) expect((await say()).statusCode).toBe(200);
    models();
    const over = await read();
    expect(over.json().details).toMatchObject({ kind: "rate_limited", device: true });
    expect(over.json().details.retryAfter).toBeGreaterThan(30);
    await read();
    expect(models()).toEqual([HEYGEN]);
    // The only model of its row is asked every time. It is said as well when the limit is over: the recording is sent again then.
    const alone = await say();
    expect([alone.statusCode, alone.json().details, models()]).toEqual([502, { kind: "rate_limited", retryAfter: expect.any(Number), device: true }, [HEARS]]);
    expect(alone.json().details.retryAfter).toBeGreaterThan(30);

    clock();
    vi.setSystemTime(Date.UTC(2027, 0, 5, 18));
    await enable({ voiceWords: "another day" });
    router.limit.over = "day";
    router.limit.reset = 5;
    expect((await read()).json().details.retryAfter).toBe(6 * 3600);
  });
});

describe("a row of models", () => {
  const service = { base: "https://speech.example.org/v1", key: "k" };
  const row = ["a", "b", "c"].map((model) => ({ model }));
  let time: number;
  let rests: ReturnType<typeof createRests>;
  let asked: string[];
  let told: string[];
  let fails: Record<string, object>;
  beforeEach(() => {
    time = 1_000_000;
    rests = createRests(() => time);
    asked = [];
    told = [];
    fails = {};
  });
  const turn = (more: object = {}) =>
    askInTurn({
      rests,
      service,
      row,
      told: (model: string, { why }: { why: string }) => told.push(`${model} ${why}`),
      ask: async ({ model }: { model: string }, { last }: { last: boolean }) => {
        asked.push(last ? `${model}, the last` : model);
        if (fails[model]) throw Object.assign(new Error(model), { failure: { why: "down", ...fails[model] } });
        return `by ${model}`;
      },
      ...more,
    }).then(
      (done: { value: string }) => done.value,
      (e: { limited?: boolean; waitMs?: number; message: string }) => ({ limited: e.limited, waitMs: e.waitMs }),
    );
  const order = () => asked.splice(0);

  it("leaves one out that failed: for longer each time, or for as long as the service says", async () => {
    fails.a = {};
    const outFor: number[] = [];
    for (let i = 0; i < 7; i++) {
      await turn();
      outFor.push((rests.until(service, "a") - time) / SECOND);
      time = rests.until(service, "a");
    }
    expect(outFor).toEqual([30, 60, 120, 240, 480, 600, 600]);
    expect(order()).toEqual(Array(7).fill(["a", "b"]).flat());
    // Told once, and once more when it fails for another reason or after it had answered.
    expect(told).toEqual(["a down"]);
    fails.a = { why: "limit", waitMs: 7 * SECOND };
    await turn();
    expect([rests.until(service, "a") - time, told.at(-1)]).toEqual([7 * SECOND, "a limit"]);
    time += 7 * SECOND;
    fails = {};
    expect(await turn()).toBe("by a");
    fails.a = {};
    await turn();
    expect(rests.until(service, "a") - time).toBe(30 * SECOND);
    // One that the service doesn't have won't be there in half a minute.
    fails = { b: { why: "gone" } };
    await turn();
    expect(rests.until(service, "b") - time).toBe(600 * SECOND);
    // Another service, or another account at the same one, knows nothing of it.
    expect([rests.until({ ...service, key: "other" }, "a"), rests.until({ ...service, base: "https://x.example" }, "a")]).toEqual([0, 0]);
  });

  it("counts two that were asked at the same time as one failure, and one that was asked before as no recovery", () => {
    rests.failed(service, "a", { why: "slow" }, { began: time });
    time += 100;
    const until = rests.until(service, "a");
    rests.failed(service, "a", { why: "slow" }, { began: time - 200 });
    expect(rests.until(service, "a")).toBe(until + 100);
    rests.worked(service, "a", time - 150);
    expect(rests.until(service, "a")).toBe(until + 100);
    rests.worked(service, "a", time + 1);
    expect(rests.until(service, "a")).toBe(0);
  });

  it("still asks one when all are left out, the soonest one, and none when that is for a limit", async () => {
    fails = { a: {}, b: { waitMs: 10 * SECOND }, c: {} };
    expect(await turn()).toEqual({ limited: false, waitMs: 10 * SECOND });
    expect(order()).toEqual(["a", "b", "c, the last"]);
    await turn();
    expect(order()).toEqual(["b, the last"]);
    fails = {};
    expect(await turn()).toBe("by b");
    rests = createRests(() => time);
    fails = { a: { why: "limit", waitMs: 9000 }, b: { why: "limit", waitMs: 5000 }, c: { why: "limit" } };
    expect(await turn()).toEqual({ limited: true, waitMs: 5000 });
    order();
    expect(await turn()).toEqual({ limited: true, waitMs: 5000 });
    expect(order()).toEqual([]);
  });

  it("ends when the person leaves, and no model has failed for that", async () => {
    const left = new AbortController();
    fails.a = {};
    const ask = async () => {
      left.abort();
      throw Object.assign(new Error("aborted"), { failure: { why: "down" } });
    };
    await turn({ signal: left.signal, ask });
    expect([told, rests.lately(service, "a"), rests.until(service, "a")]).toEqual([[], undefined, 0]);
  });
});

describe("a person who leaves", () => {
  it("has no other model asked, and the first isn't left out for it", async () => {
    await enable();
    await app.listen({ port: 0, host: "127.0.0.1" });
    const gone = new Promise<void>((resolve) => router.instead.set(HEYGEN, (res) => void res.on("close", () => resolve())));
    const leaves = new AbortController();
    const asking = fetch(`http://127.0.0.1:${(app.server.address() as AddressInfo).port}${A}/voice/speech`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: boris.cookie, origin: "http://localhost:3000" },
      body: JSON.stringify({ text: "Two tasks are left." }),
      signal: leaves.signal,
    });
    await vi.waitFor(() => expect(router.asked).toHaveLength(1));
    leaves.abort();
    await expect(asking).rejects.toThrow();
    // The request to the service ends with it.
    await gone;
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(models()).toEqual([HEYGEN]);
    expect((await info()).voice.rows.speak[0]).toEqual({ model: HEYGEN, voice: "nadine" });
  });
});

describe("what was heard", () => {
  it("comes without the marks of a model, wherever they stand", async () => {
    await enable();
    router.heard = "Guten Morgen! <|speaker:1|> Was steht <|pause|>heute an?";
    expect((await say()).json().text).toBe("Guten Morgen! Was steht heute an?");
    expect(heardIn(JSON.stringify({ text: "<|speaker:0|>" })).text).toBe("");
    expect(heardIn(JSON.stringify({ text: "a <| b |> c < d > e" })).text).toBe("a c < d > e");
    // Nor is what it writes of a recording in which nobody speaks.
    for (const sound of ["[Music]", "(door slams)", "*coughs*", "♪", "♪ ♪ ♪", "[Musik] ...", "[Applaus] (Lachen)"]) expect([sound, heardIn(JSON.stringify({ text: sound })).text]).toEqual([sound, ""]);
    for (const said of ["Add milk (two bottles)", "(two bottles) and eggs", "3 * 4", "[a] b"]) expect(heardIn(JSON.stringify({ text: said })).text).toBe(said);
  });

  it("with the language left to the model: none is sent, and the answer names the one it was", async () => {
    await enable();
    expect((await info()).voice.auto).toBe(true);
    expect((await say("?lang=auto")).json()).toEqual({ text: "Guten Morgen! Was steht heute an?", model: HEARS, language: "de" });
    expect(router.asked.map(({ language, format }) => [language, format])).toEqual([[undefined, "verbose_json"]]);
    // A word or two: the service knows it from the sound.
    Object.assign(router, { heard: "Merci.", language: "french" });
    expect((await say("?lang=auto")).json().language).toBe("fr");
    Object.assign(router, { heard: "Hai.", language: "japanese" });
    expect((await say("?lang=auto")).json().language).toBe("other");
    Object.assign(router, { heard: "Hm.", language: undefined });
    expect((await say("?lang=auto")).json()).toEqual({ text: "Hm.", model: HEARS });
    // Told a language, it is told no more than before, and the answer names none.
    Object.assign(router, { heard: "Evet, uygula.", language: "tr" });
    models();
    expect((await say("?lang=tr")).json()).toEqual({ text: "Evet, uygula.", model: HEARS });
    expect(router.asked.map(({ language, format }) => [language, format])).toEqual([["tr", "json"]]);
  });

  it("is looked at for its language where a model gives no such answer, which it isn't asked for again", async () => {
    for (const status of [400, 500]) {
      await enable({ voiceWords: `OpenRouter, Mia, ${status}` });
      router.instead.set(HEARS, (res, { format }) => (format === "verbose_json" ? error("response_format verbose_json is not supported", status) : sends(200, { text: "أضف الحليب إلى قائمة التسوق." }))(res));
      models();
      expect((await say("?lang=auto")).json()).toEqual({ text: "أضف الحليب إلى قائمة التسوق.", model: HEARS, language: "ar" });
      await say("?lang=auto");
      await say("?lang=auto");
      // One that broke may do better the next time, and is asked for it twice. The words to go by weren't what it refused.
      const formats = status === 400 ? ["verbose_json", "json", "json", "json"] : ["verbose_json", "json", "verbose_json", "json", "json"];
      expect(router.asked.map(({ format, prompt }) => [format, prompt])).toEqual(formats.map((format) => [format, `OpenRouter, Mia, ${status}`]));
    }
  });
});

describe("the language of a text", () => {
  it("is known from a sentence, and from a word that only one of the languages has", () => {
    for (const [language, texts] of Object.entries({
      en: ["What's on today?", "Add milk to the shopping list.", "Yes, please.", "Apply"],
      de: ["Was steht heute an?", "Trag Milch in die Einkaufsliste ein.", "Ja.", "Ja, mach das so.", "Übernehmen"],
      fr: ["Qu’est-ce qu’il y a aujourd’hui ?", "Ajoute du lait à la liste des courses.", "Oui.", "Oui, comme ça."],
      es: ["¿Qué hay para hoy?", "Añade leche a la lista de la compra.", "Sí, por favor."],
      it: ["Che cosa c'è oggi?", "Aggiungi il latte alla lista della spesa.", "Sì.", "Sì, fai così."],
      tr: ["Bugün ne var?", "Alışveriş listesine süt ekle.", "Evet.", "İPTAL", "Evet, öyle yap."],
      ar: ["ماذا لدي اليوم؟", "نعم", "أضف OpenRouter إلى القائمة"],
    }))
      for (const text of texts) expect([text, languageIn(text)]).toEqual([text, language]);
  });

  it("stays open where it isn't sure, and for a language the app doesn't speak", () => {
    // Several of them have these words, or none.
    for (const text of ["", "Ok.", "Okay.", "No.", "Si.", "Non.", "Merci.", "Ciao!", "12:30", "OpenRouter", "Milch, Brot, Tomate", "Berlin Paris Madrid"]) expect([text, languageIn(text)]).toEqual([text, null]);
    for (const text of ["Wat staat er vandaag op de agenda?", "Voeg melk toe aan de boodschappenlijst.", "O que tenho hoje na agenda?", "Dodaj mleko do listy zakupów.", "Hva har jeg i dag?", "سلام، امروز چه خبر است؟", "Добавь молоко в список покупок.", "买牛奶"])
      expect([text, languageIn(text)]).toEqual([text, null]);
  });

  it("goes by the service for a word or two, and by a whole sentence against a service that always names the same", () => {
    const said = "Was steht heute auf der Liste?";
    expect([heardLanguage("de", said), heardLanguage("de-AT", said), heardLanguage("German", said), heardLanguage(undefined, said), heardLanguage("unknown", said)]).toEqual(Array(5).fill("de"));
    expect(heardLanguage("en", said)).toBe("de");
    expect(heardLanguage("it", "Si.")).toBe("it");
    // The two don't agree on a single word: nobody is sure.
    expect(heardLanguage("en", "Evet.")).toBeNull();
    // Dutch has the same "ja": what follows isn't to take it for a German one.
    expect([heardLanguage("nl", "Ja."), heardLanguage("dutch", said)]).toEqual(["other", "other"]);
    expect([heardLanguage(5, "Hm."), heardLanguage(null, "Hm.")]).toEqual([null, null]);
  });
});

describe("what administrators see", () => {
  it("is never the service's own words, which may repeat what somebody had read aloud, and the log has none either", async () => {
    await enable();
    const said: string[] = [];
    for (const level of ["info", "warn", "error"] as const) vi.spyOn(app.log, level).mockImplementation((...args: unknown[]) => void said.push(args.map(String).join(" ")));
    for (const model of [HEYGEN, FISH, FISH_3]) router.instead.set(model, (res, { input }) => error(`cannot read "${input}"`, 503)(res));
    const member = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice", locale: "en" });
    const failed = await read("A mark to read aloud.", undefined, member);
    expect([failed.statusCode, failed.json().error, failed.json().message]).toEqual([502, "provider_down", "None of the models of the speech service answers at the moment."]);
    expect(failed.json().details).toEqual({ kind: "down", retryAfter: 30, device: true });
    expect(JSON.stringify(await info())).not.toContain("A mark");
    expect(said.filter((line) => line.includes("speech service"))).toEqual([HEYGEN, FISH, FISH_3].map((model) => expect.stringContaining(`${model}: down (HTTP 503)`)));
    expect(said.join()).not.toContain("A mark");
    // At a try of their own they see all of it, each model with its reason.
    vi.useFakeTimers({ toFake: ["Date"] });
    later(31 * SECOND);
    const own = (await read("Mine.")).json().message as string;
    expect(own).toContain([HEYGEN, FISH, FISH_3].map((model) => `${model}: cannot read "Mine." (HTTP 503)`).join("; "));
  });

  it("are OpenRouter's own speech models for each use, those that cost nothing first, with their voices", async () => {
    // Its address, with the stand-in behind it.
    vi.spyOn(dns, "lookup").mockImplementation(((_name: string, _options: object, done: (e: null, list: object[]) => void) => done(null, [{ address: "127.0.0.1", family: 4 }])) as unknown as typeof dns.lookup);
    await enable({ voiceAddress: router.base.replace("127.0.0.1", "openrouter.ai"), voiceKey: KEY });
    const list = async (use: string) => (await boris.get(`${A}/voice/models?for=${use}`)).json();
    expect(await list("listen")).toEqual({ models: [HEARS, "cohere/transcribe-2", WHISPER], list: [{ name: HEARS, free: true }, { name: "cohere/transcribe-2" }, { name: WHISPER }], fits: true });
    expect((await list("speak")).list).toEqual([{ name: FISH, free: true }, { name: FISH_3, free: true }, { name: HEYGEN, free: true, voices: VOICES }, { name: "hexgrad/kokoro-82m", voices: ["af_alloy", "af_bella"] }]);
    expect(router.asked.map(({ path, key }) => [path, key])).toEqual([["/models?output_modalities=transcription", `Bearer ${KEY}`], ["/models?output_modalities=speech", `Bearer ${KEY}`]]);
    // Any other service is asked for its list as ever.
    await enable({ voiceAddress: router.base, voiceKey: KEY });
    models();
    expect(await list("speak")).not.toHaveProperty("fits");
    expect(router.asked.map(({ path }) => path)).toEqual(["/models"]);
  });
});
