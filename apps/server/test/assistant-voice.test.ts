import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
// @ts-expect-error plain JavaScript plugin
import { createBudget, SPEECH_PER_REQUEST, VOICE_PER_MINUTE } from "../plugins/assistant/server.js";
// @ts-expect-error plain JavaScript plugin
import { MAX_AUDIO, MAX_SPEECH, modelList, readingService, recordingOf, speechService, speechWords, tooLong } from "../plugins/assistant/voice.js";

/** What is said to the assistant: who may use the speech service, what is taken, where it goes, and that nothing stays. */

const A = "/api/plugins/assistant";
const KEY = "speech-key-0123456789abcdef";
const MODEL_KEY = "model-key-0123456789abcdef";

let app: FastifyInstance;
let boris: Client;
let fake: http.Server;
let base: string;
let received: { url: string; headers: http.IncomingHttpHeaders; body: Buffer }[];
let reply: http.RequestListener;

const json =
  (body: unknown, status = 200, headers: Record<string, string> = {}): http.RequestListener =>
  (_req, res) => {
    res.writeHead(status, { "content-type": "application/json", ...headers });
    res.end(typeof body === "string" ? body : JSON.stringify(body));
  };

/** A WAV recording of silence: 8,000 samples of one byte a second. */
function wav(seconds: number, note = ""): Buffer {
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
  const data = Buffer.alloc(size, 128);
  data.write(note, 0);
  return Buffer.concat([head, data]);
}

beforeEach(async () => {
  received = [];
  reply = json({ text: " What is left\n to do? " });
  fake = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      received.push({ url: req.url ?? "", headers: req.headers, body: Buffer.concat(chunks) });
      reply(req, res);
    });
  });
  await new Promise<void>((resolve) => fake.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
  app = await makeApp();
  boris = await setupAdmin(app);
});

afterEach(async () => {
  vi.useRealTimers();
  await app.close();
  fake.closeAllConnections();
  await new Promise((resolve) => fake.close(resolve));
});

async function enable(values: Record<string, unknown> = {}) {
  const res = await boris.patch("/api/admin/plugins/assistant", {
    enabled: true,
    values: { provider: "openai", address: `${base}/model/v1`, apiKey: MODEL_KEY, voiceAddress: `${base}/speech/v1/`, voiceKey: KEY, ...values },
  });
  expect(res.statusCode, res.body).toBe(200);
  expect(res.json().plugin.error).toBeNull();
}
const say = (who: Client, recording: Buffer = wav(2), type = "audio/wav") => who.request("POST", `${A}/voice/text`, recording, { "content-type": type });
const read = (who: Client, text: unknown) => who.post(`${A}/voice/speech`, { text });
const voiceOf = async (who: Client) => (await who.get(`${A}/info`)).json().voice;
const alice = () => inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice", locale: "de" });
const guest = async () => {
  const page = await boris.createPage(await boris.personalWorkspace(), "Ideas");
  const inv = await boris.post(`/api/pages/${page}/guests`, { email: "guest@example.com", role: "viewer" });
  const token = String(inv.json().url).split("/invite/")[1];
  const c = new Client(app);
  const res = await c.post(`/api/invitations/${token}/accept`, { name: "Guest", email: "guest@example.com", password: "motdepasse-guest", locale: "en" });
  expect(res.statusCode, res.body).toBe(200);
  return c;
};

describe("what is said, as text", () => {
  it("is understood in the language the browser says is spoken, and in the account's when that is anything but one of the app's", async () => {
    await enable();
    const a = await alice();
    /** The language the speech service is told for a recording sent to this address. */
    const heardIn = async (who: Client, query: string) => {
      const before = received.length;
      const res = await who.request("POST", `${A}/voice/text${query}`, wav(2), { "content-type": "audio/wav" });
      expect(res.statusCode, res.body).toBe(200);
      expect(received).toHaveLength(before + 1);
      const { headers, body } = received.at(-1)!;
      const mark = /^multipart\/form-data; boundary=(\S+)$/.exec(headers["content-type"]!)![1]!;
      const form = await new Response(new Uint8Array(body), { headers: { "content-type": `multipart/form-data; boundary=${mark}` } }).formData();
      return [...form.keys()].join() === "model,language,response_format,file" ? form.get("language") : `other fields: ${[...form.keys()].join()}`;
    };
    // An account in French whose owner speaks German, and one in German whose owner speaks Italian.
    expect(await heardIn(boris, "?lang=de")).toBe("de");
    expect(await heardIn(a, "?lang=it")).toBe("it");
    expect(await heardIn(a, "?lang=tr")).toBe("tr");
    expect(await heardIn(a, "?lang=ar")).toBe("ar");
    expect(await heardIn(a, "")).toBe("de");
    // Two letters of one of the app's languages, written exactly so. Anything else is not handed on: a region, other letters, two values,
    // a line break that would begin another field of the form.
    for (const bad of ["?lang=DE", "?lang=de-DE", "?lang=deu", "?lang=nl", "?lang=", "?lang=de&lang=it", "?lang=de%0D%0Ax", "?lang=%20de", "?lang[]=de", "?language=it"]) {
      expect([bad, await heardIn(boris, bad)]).toEqual([bad, "fr"]);
    }
  });

  it("goes from the server to the speech service, in the account's language when no other is said, and nothing of the key comes back", async () => {
    await enable({ voiceModel: "whisper-large" });
    const res = await say(await alice());
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ text: "What is left to do?", model: "whisper-large" });
    expect(received).toHaveLength(1);
    const { url, headers, body } = received[0]!;
    expect(url).toBe("/speech/v1/audio/transcriptions");
    expect(headers.authorization).toBe(`Bearer ${KEY}`);
    const mark = /^multipart\/form-data; boundary=(\S+)$/.exec(headers["content-type"]!)![1]!;
    const form = await new Response(new Uint8Array(body), { headers: { "content-type": `multipart/form-data; boundary=${mark}` } }).formData();
    expect(form.get("model")).toBe("whisper-large");
    expect(form.get("language")).toBe("de");
    const file = form.get("file") as File;
    expect([file.name, file.type]).toEqual(["speech.wav", "audio/wav"]);
    expect(Buffer.from(await file.arrayBuffer()).equals(wav(2))).toBe(true);

    const told = (await boris.get(`${A}/info`)).body + (await boris.get("/api/plugins")).body;
    expect(told).not.toContain(KEY);
    expect(told).not.toContain(MODEL_KEY);
    const admin = (await boris.get("/api/admin/plugins")).json().plugins.find((p: { id: string }) => p.id === "assistant");
    expect(admin.values.voiceKey).toEqual({ set: true });
    expect(JSON.stringify(admin)).not.toContain(KEY);
  });

  it("is for the people who may use the chat, and only where a speech service is set up", async () => {
    const anyone = new Client(app);
    expect((await say(anyone)).statusCode).toBe(404);
    await enable({ voiceAddress: null });
    expect((await say(anyone)).statusCode).toBe(401);
    expect((await say(boris)).statusCode).toBe(404);
    expect(await voiceOf(boris)).toMatchObject({ listen: null, speak: "device", host: null });

    await enable();
    const g = await guest();
    expect((await say(g)).statusCode).toBe(403);
    expect((await read(g, "Hello.")).statusCode).toBe(403);
    expect((await g.get(`${A}/info`)).json()).toEqual({ available: false });
    await enable({ allowGuests: true });
    expect((await say(g)).statusCode).toBe(200);

    // An assistant without its own service answers nothing: there is nobody to talk with.
    await enable({ provider: "anthropic", address: null, apiKey: null });
    expect((await say(boris)).statusCode).toBe(409);

    // API tokens reach no plugin, this one included.
    const workspace = await boris.personalWorkspace();
    const { token } = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [workspace], readOnly: false, expiresInDays: null })).json();
    await enable();
    const script = await new Client(app).request("POST", `${A}/voice/text`, wav(1), { "content-type": "audio/wav", authorization: `Bearer ${token}` });
    expect([script.statusCode, script.json().error]).toEqual([403, "token_not_allowed"]);
    // Another site can't make a signed-in person send a recording.
    expect((await boris.request("POST", `${A}/voice/text`, wav(1), { "content-type": "audio/wav", origin: "https://evil.example" })).statusCode).toBe(403);
    expect(received).toHaveLength(1);
  });

  it("takes only recordings, by what is in them, up to a size and a minute", async () => {
    await enable();
    const refused = async (body: Buffer, type: string, status: number) => {
      const res = await say(boris, body, type);
      expect(res.statusCode, res.body).toBe(status);
      return res.json().message as string;
    };
    expect(await refused(Buffer.from("<html>not a recording</html>"), "audio/wav", 415)).toContain("WebM");
    expect(await refused(Buffer.from([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0]), "audio/mpeg", 415)).toContain("WebM");
    await refused(wav(1), "video/webm", 415);
    expect((await boris.post(`${A}/voice/text`, { text: "Hello" })).statusCode).toBe(415);
    expect(await refused(wav(70), "audio/wav", 400)).toContain("60 secondes");
    expect(await refused(Buffer.concat([wav(1), Buffer.alloc(MAX_AUDIO)]), "audio/wav", 413)).toContain("5 Mo");
    expect((await say(boris, Buffer.concat([wav(1), Buffer.alloc(6 * 1024 * 1024)]))).statusCode).toBe(413);
    expect(received).toHaveLength(0);
    expect((await boris.get(`${A}/info`)).json().used).toBe(0);
    // A recorder that stops a little late.
    expect((await say(boris, wav(61))).statusCode).toBe(200);
  });

  it("counts in the requests of the day and of the minute, and not when the service didn't take it", async () => {
    await enable({ dailyLimit: 2 });
    expect((await say(boris)).statusCode).toBe(200);
    reply = json({ error: { message: "busy" } }, 503);
    expect((await say(boris)).statusCode).toBe(502);
    expect((await boris.get(`${A}/info`)).json().used).toBe(1);
    reply = json({ text: "" });
    expect((await say(boris)).json()).toEqual({ text: "", model: "whisper-1" });
    const over = await say(boris);
    expect(over.statusCode).toBe(429);
    expect(over.json()).toMatchObject({ error: "daily_limit", details: { kind: "daily_limit", scope: "person" } });
    expect((await read(boris, "Hello.")).statusCode).toBe(404);
  });

  it("says plainly what went wrong, and the service's own words to administrators only", async () => {
    await enable();
    const member = await alice();
    const cases: [http.RequestListener, number, string, RegExp][] = [
      [json({ error: { message: "account 4711 unknown" } }, 401), 502, "provider_key", /Schlüssel/],
      [json({ error: { message: "account 4711 slow down" } }, 429, { "retry-after": "7" }), 502, "provider_rate_limited", /Limit erreicht/],
      [json({ error: { message: "account 4711 no model" } }, 404), 502, "provider_model", /whisper-1/],
      [json({ detail: "account 4711 odd" }, 422), 502, "provider_error", /HTTP 422/],
      [json("<html>fine</html>"), 502, "provider_error", /Sprachdienst/],
      [json({ words: [] }), 502, "provider_error", /Sprachdienst/],
      // The key and the recording go to the address typed, and are not taken along to another.
      [(_req, res) => void res.writeHead(307, { location: `${base}/elsewhere` }).end(), 502, "provider_error", /HTTP 307/],
    ];
    for (const [answer, status, code, words] of cases) {
      reply = answer;
      const res = await say(member);
      expect(res.statusCode, res.body).toBe(status);
      expect(res.json().error).toBe(code);
      expect(res.json().message).toMatch(words);
      expect(res.body).not.toContain("4711");
      expect(res.body).not.toContain(KEY);
    }
    expect(received.map((r) => r.url)).not.toContain("/elsewhere");
    reply = cases[0]![0];
    expect((await say(boris)).json().message).toContain("4711");
    await enable({ voiceAddress: "http://127.0.0.1:1/v1", voiceKey: KEY });
    const away = await say(member);
    expect(away.statusCode).toBe(502);
    expect(away.json()).toMatchObject({ error: "unreachable", message: "Der Sprachdienst ist nicht erreichbar." });
  });

  describe("with names and words to go by", () => {
    const NAMES = "OpenRouter, Müller\n Gasthof  Sonne;OpenRouter, ,";
    /** The fields of the last request, but for the recording. */
    const sent = async () => {
      const { headers, body } = received.at(-1)!;
      const mark = /boundary=(\S+)$/.exec(headers["content-type"]!)![1]!;
      const form = await new Response(new Uint8Array(body), { headers: { "content-type": `multipart/form-data; boundary=${mark}` } }).formData();
      return Object.fromEntries([...form.entries()].filter(([name]) => name !== "file"));
    };

    it("takes them from the setting, each once and no more than a model reads", () => {
      expect(speechWords({ voiceWords: NAMES })).toEqual(["OpenRouter", "Müller", "Gasthof Sonne"]);
      // As they are separated in Arabic.
      expect(speechWords({ voiceWords: "نزل الشمس، ليلى؛ OpenRouter" })).toEqual(["نزل الشمس", "ليلى", "OpenRouter"]);
      for (const voiceWords of [undefined, null, "", " , ;\n", 7]) expect(speechWords({ voiceWords })).toEqual([]);
      const many = speechWords({ voiceWords: Array.from({ length: 200 }, (_, i) => `word${i}`).join(",") });
      expect(many.join(", ").length).toBeGreaterThan(580);
      expect(many.join(", ").length).toBeLessThanOrEqual(600);
      expect(speechWords({ voiceWords: "x".repeat(601) })).toEqual([]);
    });

    it("hands them to the speech service with each recording, and nothing of anybody's pages", async () => {
      await boris.createPage(await boris.personalWorkspace(), "A secret title");
      await enable({ voiceWords: NAMES });
      expect((await say(boris)).json()).toEqual({ text: "What is left to do?", model: "whisper-1" });
      expect(await sent()).toEqual({ model: "whisper-1", language: "fr", response_format: "json", prompt: "OpenRouter, Müller, Gasthof Sonne" });
      expect(received.at(-1)!.body.toString()).not.toContain("secret title");
      // The browser gets them only for the phone's own recognition, where that is allowed.
      expect(await voiceOf(boris)).not.toHaveProperty("words");
      await enable({ voiceWords: NAMES, voiceBrowser: true });
      expect((await voiceOf(await alice())).words).toEqual(["OpenRouter", "Müller", "Gasthof Sonne"]);
      await enable({ voiceWords: null });
      await say(boris);
      expect(await sent()).not.toHaveProperty("prompt");
      expect(await voiceOf(boris)).not.toHaveProperty("words");
    });

    it("asks a service that refuses them once more without, and never again with them", async () => {
      for (const status of [400, 422]) {
        await enable({ voiceWords: `${NAMES}, ${status}` });
        received = [];
        reply = (req, res) => (received.at(-1)!.body.includes('name="prompt"') ? json({ error: { message: "prompt is not supported" } }, status) : json({ text: "Milk" }))(req, res);
        const used = (await boris.get(`${A}/info`)).json().used as number;
        expect((await say(boris)).json()).toEqual({ text: "Milk", model: "whisper-1" });
        expect((await say(boris)).json()).toEqual({ text: "Milk", model: "whisper-1" });
        expect([status, received.map((r) => r.body.includes('name="prompt"'))]).toEqual([status, [true, false, false]]);
        // Each recording counts once.
        expect((await boris.get(`${A}/info`)).json().used).toBe(used + 2);
      }
    });

    it("says what is wrong when it isn't the words, and goes on handing them over", async () => {
      await enable({ voiceWords: NAMES });
      reply = json({ error: { message: "no such format" } }, 400);
      const res = await say(boris);
      expect([res.statusCode, res.json().message]).toEqual([502, expect.stringContaining("no such format")]);
      expect(received).toHaveLength(2);
      reply = json({ text: "Milk" });
      await say(boris);
      expect(await sent()).toHaveProperty("prompt");
      // A model that heard nothing may say them back.
      reply = json({ text: "OpenRouter, Müller, Gasthof Sonne." });
      expect((await say(boris)).json()).toEqual({ text: "", model: "whisper-1" });
      reply = json({ text: "OpenRouter" });
      expect((await say(boris)).json()).toEqual({ text: "OpenRouter", model: "whisper-1" });
    });
  });

  it("is written nowhere: not in the database, the files or the log", async () => {
    await enable({ voiceSpeechModel: "tts-1" });
    const said: string[] = [];
    // Of a request the log writes its method and address (the serializers of app.ts), never its body.
    const line = (args: unknown[]) => JSON.stringify(args, (key, value: unknown) => (key === "req" || key === "res" ? undefined : value));
    for (const level of ["info", "warn", "error"] as const) vi.spyOn(app.log, level).mockImplementation((...args: unknown[]) => void said.push(line(args)));
    expect((await say(boris, wav(3, "a-mark-in-the-recording"))).statusCode).toBe(200);
    reply = (_req, res) => void res.writeHead(200, { "content-type": "audio/mpeg" }).end("a-mark-in-the-sound");
    expect((await read(boris, "A mark to read aloud.")).body).toBe("a-mark-in-the-sound");
    reply = json({ error: { message: "no" } }, 500);
    await say(boris, wav(3, "a-mark-in-the-recording"));

    const kept: string[] = [...said, app.db.$client.serialize().toString("latin1")];
    const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));
    for (const file of files(app.config.dataDir)) kept.push(fs.readFileSync(file, "latin1"));
    expect(kept.length).toBeGreaterThan(1);
    for (const mark of ["a-mark-in-the-recording", "a-mark-in-the-sound", "A mark to read aloud", "What is left"]) expect(kept.some((k) => k.includes(mark)), mark).toBe(false);
  });
});

describe("an answer read aloud", () => {
  it("is the service's sound as it comes, under no type of the service's", async () => {
    await enable({ voiceSpeechModel: "tts-1", voiceName: "nova" });
    expect(await voiceOf(await alice())).toEqual({ listen: "service", speak: "service", host: base.slice(7), seconds: 60, auto: true });
    reply = (_req, res) => void res.writeHead(200, { "content-type": "audio/mpeg", "set-cookie": "a=b" }).end("sound");
    const res = await read(boris, " Two tasks are left. ");
    expect(res.statusCode, res.body).toBe(200);
    expect(res.body).toBe("sound");
    expect(res.headers).toMatchObject({ "content-type": "application/octet-stream", "cache-control": "no-store", "x-content-type-options": "nosniff" });
    expect(res.headers["set-cookie"]).toBeUndefined();
    expect(received[0]!.url).toBe("/speech/v1/audio/speech");
    expect(received[0]!.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(JSON.parse(received[0]!.body.toString())).toEqual({ model: "tts-1", voice: "nova", input: "Two tasks are left.", response_format: "mp3" });

    // "All is well" with something else than sound isn't.
    reply = json({ error: "no such voice" });
    expect((await read(boris, "Hello.")).statusCode).toBe(502);
    for (const text of ["", "  ", 5, "x".repeat(MAX_SPEECH + 1)]) expect((await read(boris, text)).statusCode).toBe(400);
    // Without a model that reads, a voice of the device does.
    await enable({ voiceSpeechModel: null });
    expect((await voiceOf(boris)).speak).toBe("device");
    expect((await read(boris, "Hello.")).statusCode).toBe(404);
  });

  it("counts as a request for each few thousand characters, however small the pieces are", () => {
    const file = path.join(app.config.dataDir, "count.json");
    const budget = createBudget({ file, limit: 2 });
    const piece = 400;
    const pieces = SPEECH_PER_REQUEST / piece;
    for (let i = 0; i < pieces; i++) expect(budget.read("a", piece).refused).toBeUndefined();
    expect(budget.used("a")).toBe(1);
    const second = budget.read("a", piece);
    expect(budget.used("a")).toBe(2);
    second.giveBack();
    expect(budget.used("a")).toBe(1);
    for (let i = 0; i < pieces; i++) budget.read("a", piece);
    expect(budget.used("a")).toBe(2);
    expect(budget.read("a", piece)).toMatchObject({ refused: "daily_limit" });
    // Its own number a minute: talking doesn't use up that of the chat.
    const fast = createBudget({ file: `${file}2` });
    for (let i = 0; i < VOICE_PER_MINUTE; i++) expect(fast.read("b", 1).refused).toBeUndefined();
    expect(fast.read("b", 1)).toMatchObject({ refused: "too_fast" });
    expect(fast.reserve("b", "voice")).toMatchObject({ refused: "too_fast" });
    expect(fast.reserve("b", "chat").refused).toBeUndefined();
  });
});

describe("another service that reads aloud", () => {
  const READ_KEY = "reading-key-0123456789abcdef";
  let reader: http.Server;
  let at: string;
  let asked: { method: string; url: string; key: string | undefined; body: string }[];
  let answer: http.RequestListener;
  beforeEach(async () => {
    asked = [];
    answer = (_req, res) => void res.writeHead(200, { "content-type": "audio/wav" }).end("sound");
    reader = http.createServer((req, res) => {
      let body = "";
      req.on("data", (c: Buffer) => (body += c.toString("latin1")));
      req.on("end", () => {
        asked.push({ method: req.method ?? "", url: req.url ?? "", key: req.headers.authorization, body });
        answer(req, res);
      });
    });
    await new Promise<void>((resolve) => reader.listen(0, "127.0.0.1", resolve));
    at = `127.0.0.1:${(reader.address() as AddressInfo).port}`;
  });
  afterEach(async () => {
    reader.closeAllConnections();
    await new Promise((resolve) => reader.close(resolve));
  });
  const both = (values: Record<string, unknown> = {}) => enable({ voiceSpeechAddress: `http://${at}/v1/`, voiceSpeechKey: READ_KEY, voiceSpeechModel: "kokoro", ...values });

  it("gets the text and its own key, while what is said goes to the first one, and people are told both", async () => {
    await both();
    const member = await alice();
    expect(await voiceOf(member)).toEqual({ listen: "service", speak: "service", host: base.slice(7), speakHost: at, seconds: 60, auto: true });
    expect((await read(member, "Two tasks are left.")).body).toBe("sound");
    expect((await say(member)).json()).toEqual({ text: "What is left to do?", model: "whisper-1" });
    expect(asked).toEqual([{ method: "POST", url: "/v1/audio/speech", key: `Bearer ${READ_KEY}`, body: JSON.stringify({ model: "kokoro", voice: "alloy", input: "Two tasks are left.", response_format: "mp3" }) }]);
    expect(received.map((r) => [r.url, r.headers.authorization])).toEqual([["/speech/v1/audio/transcriptions", `Bearer ${KEY}`]]);
    // Away, it is that one that is named, and the other goes on.
    answer = json({ error: { message: `no ${READ_KEY} here` } }, 500);
    const failed = await read(boris, "Hello.");
    expect(failed.statusCode).toBe(502);
    expect(failed.body).not.toContain(READ_KEY);
    expect((await say(member)).statusCode).toBe(200);
  });

  it("reads where no service understands speech, and the browser listens if it may", async () => {
    await both({ voiceAddress: null, voiceKey: null });
    const member = await alice();
    expect(await voiceOf(member)).toEqual({ listen: null, speak: "service", host: null, speakHost: at, seconds: 60 });
    await both({ voiceAddress: null, voiceKey: null, voiceBrowser: true });
    expect(await voiceOf(member)).toEqual({ listen: "browser", speak: "service", host: null, speakHost: at, seconds: 60 });
    expect((await read(member, "Hello.")).statusCode).toBe(200);
    expect((await say(member)).statusCode).toBe(404);
    // One that understands and can't be used as it is set up doesn't keep it from reading.
    await both({ voiceAddress: "nowhere", voiceKey: null });
    expect(await voiceOf(boris)).toMatchObject({ listen: "browser", speak: "service", speakHost: at, problem: "bad_address", models: { listen: null, speak: "kokoro", voice: "alloy" } });
    expect(received).toHaveLength(0);
  });

  it("leaves the reading to the device when it can't be used, and tells administrators why", async () => {
    for (const [values, speakProblem] of [
      [{ voiceSpeechModel: null }, "no_model"],
      [{ voiceSpeechAddress: "nowhere", voiceSpeechKey: null }, "bad_address"],
      [{ voiceSpeechAddress: "https://me:secret@speech.example.org", voiceSpeechKey: null }, "password_address"],
      [{ voiceSpeechAddress: "https://api.openai.com/v1", voiceSpeechKey: null }, "no_key"],
    ] as const) {
      await both(values);
      expect(await voiceOf(boris)).toMatchObject({ listen: "service", speak: "device", speakProblem });
      expect((await read(boris, "Hello.")).statusCode).toBe(404);
    }
    expect(Object.keys(await voiceOf(await alice()))).toEqual(["listen", "speak", "host", "seconds", "auto"]);
    // The text goes to no other service than the one typed.
    expect([asked, received]).toEqual([[], []]);
  });

  it("gets a key only at the address it was typed for", async () => {
    const model = { base: "https://model.example/v1", apiKey: "model-key" };
    const key = (settings: object) => readingService({ voiceAddress: "https://a.example/v1", voiceKey: "key-a", ...settings }, model).key;
    expect(key({})).toBe("key-a");
    expect(key({ voiceSpeechAddress: "https://b.example/v1" })).toBe("");
    expect(key({ voiceSpeechAddress: "https://b.example/v1", voiceSpeechKey: "key-b" })).toBe("key-b");
    expect(key({ voiceSpeechAddress: " https://a.example/v1/ " })).toBe("key-a");
    expect(key({ voiceSpeechAddress: "https://a.example/v2" })).toBe("");
    expect(key({ voiceSpeechAddress: "https://model.example/v1/" })).toBe("model-key");
    expect(readingService({ voiceSpeechAddress: "https://model.example.evil.example/v1", voiceKey: "key-a" }, model).key).toBe("");
    // Typed without an address of its own, it goes nowhere.
    expect(key({ voiceSpeechKey: "key-b" })).toBe("key-a");
    expect(readingService({ voiceSpeechKey: "key-b" }, model)).toBeNull();

    await both();
    const save = async (values: object) => (await boris.patch("/api/admin/plugins/assistant", { values })).json().dropped;
    expect(await save({ voiceAddress: `${base}/other/v1` })).toEqual(["voiceKey"]);
    expect(await save({ voiceSpeechAddress: `http://${at}/v2` })).toEqual(["voiceSpeechKey"]);
    expect((await read(boris, "Hello.")).statusCode).toBe(200);
    expect(asked).toMatchObject([{ url: "/v2/audio/speech", key: undefined }]);
  });

  it("offers administrators the names of its models when they ask, and none where a service has no list", async () => {
    await both();
    const names = (who: Client, use: string) => who.get(`${A}/voice/models?for=${use}`);
    expect(asked).toHaveLength(0);
    answer = json({ object: "list", data: [{ id: "tts-1" }, { id: "kokoro" }, { id: "tts-1" }, { id: " " }, { id: "x".repeat(300) }, 5, null] });
    reply = json({ data: [{ id: "whisper-1" }] });
    expect((await names(boris, "speak")).json()).toEqual({ models: ["kokoro", "tts-1"], list: [{ name: "kokoro" }, { name: "tts-1" }] });
    expect((await names(boris, "listen")).json()).toEqual({ models: ["whisper-1"], list: [{ name: "whisper-1" }] });
    expect(asked).toEqual([{ method: "GET", url: "/v1/models", key: `Bearer ${READ_KEY}`, body: "" }]);
    expect(received.map((r) => [r.url, r.headers.authorization])).toEqual([["/speech/v1/models", `Bearer ${KEY}`]]);
    expect((await names(await alice(), "speak")).statusCode).toBe(403);
    expect(asked).toHaveLength(1);

    for (const none of [json({ error: "not found" }, 404), json("", 405), json("<html>hello</html>"), json({ data: "none" })]) {
      answer = none;
      const res = await names(boris, "speak");
      expect([res.statusCode, res.json()]).toEqual([200, { models: [], list: [] }]);
    }
    answer = json({ error: { message: "who are you" } }, 401);
    const refused = await names(boris, "speak");
    expect([refused.statusCode, refused.json().error]).toEqual([502, "provider_key"]);
    expect(refused.json().message).toContain("who are you");
    answer = (_req, res) => void res.writeHead(307, { location: `${base}/elsewhere` }).end();
    expect((await names(boris, "speak")).statusCode).toBe(502);
    expect(received).toHaveLength(1);
    // Asking for names is no request of the day.
    expect((await boris.get(`${A}/info`)).json().used).toBe(0);

    // Without an address of its own, the reading service is the first one.
    await enable({ voiceSpeechAddress: null, voiceSpeechKey: null });
    expect((await names(boris, "speak")).json().models).toEqual(["whisper-1"]);
    await enable({ voiceAddress: null, voiceKey: null, voiceSpeechAddress: null, voiceSpeechKey: null });
    expect((await names(boris, "speak")).statusCode).toBe(404);
    expect(modelList(JSON.stringify(["b", "a"]), "speak")).toEqual([{ name: "a" }, { name: "b" }]);
    expect(modelList(JSON.stringify({ models: [{ name: "voice:latest" }] }), "listen")).toEqual([{ name: "voice:latest" }]);
  });
});

describe("the speech service of the settings", () => {
  const model = { base: "https://api.example.org/v1", apiKey: "model-key" };
  it("gets the assistant's key only at the same address, and says what is wrong with it", () => {
    expect(speechService({}, model)).toBeNull();
    expect(speechService({ voiceAddress: "https://api.example.org/v1/" }, model)).toMatchObject({ key: "model-key", problem: null, listen: "whisper-1", speak: "", voice: "alloy" });
    expect(speechService({ voiceAddress: "https://api.example.org/v2" }, model).key).toBe("");
    expect(speechService({ voiceAddress: "https://api.example.org.evil.example/v1" }, model).key).toBe("");
    expect(speechService({ voiceAddress: "speech.example.org" }, model).problem).toBe("bad_address");
    expect(speechService({ voiceAddress: "file:///etc/passwd" }, model).problem).toBe("bad_address");
    expect(speechService({ voiceAddress: "https://me:secret@speech.example.org" }, model)).toMatchObject({ problem: "password_address", host: "" });
    expect(speechService({ voiceAddress: "https://api.openai.com/v1" }, model).problem).toBe("no_key");
  });

  it("falls back to the browser's recognition only when administrators allow it, and tells them what is missing", async () => {
    await enable({ voiceAddress: "nowhere", voiceKey: null });
    const member = await alice();
    expect(await voiceOf(boris)).toMatchObject({ listen: null, problem: "bad_address" });
    expect(await voiceOf(member)).toEqual({ listen: null, speak: "device", host: null, seconds: 60 });
    await enable({ voiceAddress: null, voiceKey: null, voiceBrowser: true });
    expect(await voiceOf(member)).toMatchObject({ listen: "browser", speak: "device", host: null });
    // Beside a service it is there for a page that can't record for it: in the Android app, without HTTPS.
    await enable({ voiceBrowser: true });
    expect(await voiceOf(member)).toMatchObject({ listen: "service", own: true });
    await enable({ voiceBrowser: false });
    expect(await voiceOf(member)).not.toHaveProperty("own");
    // Another address: the key typed for the first one doesn't go there.
    await enable();
    const moved = await boris.patch("/api/admin/plugins/assistant", { values: { voiceAddress: "https://speech.example.org/v1" } });
    expect(moved.json().dropped).toEqual(["voiceKey"]);
  });
});

describe("the length of a recording", () => {
  const el = (id: number[], data: Buffer | number[], open = false) => {
    const body = Buffer.from(data);
    const size = open ? [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff] : [0x10 | (body.length >> 24), (body.length >> 16) & 255, (body.length >> 8) & 255, body.length & 255];
    return Buffer.concat([Buffer.from(id), Buffer.from(size), body]);
  };
  const block = (ms: number) => el([0xa3], [0x81, ms >> 8, ms & 255, 0x80, 1, 2, 3]);
  const cluster = (at: number, ...blocks: number[]) => el([0x1f, 0x43, 0xb6, 0x75], Buffer.concat([el([0xe7], [at >> 16, (at >> 8) & 255, at & 255]), ...blocks.map(block)]), true);
  const webm = (...clusters: Buffer[]) => Buffer.concat([el([0x1a, 0x45, 0xdf, 0xa3], [1, 2, 3]), el([0x18, 0x53, 0x80, 0x67], Buffer.concat([el([0x15, 0x49, 0xa9, 0x66], el([0x2a, 0xd7, 0xb1], [0x0f, 0x42, 0x40])), ...clusters]), true)]);

  const box = (name: string, ...inside: (Buffer | number[])[]) => {
    const body = Buffer.concat(inside.map((i) => Buffer.from(i)));
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length + 8, 0);
    head.write(name, 4, "latin1");
    return Buffer.concat([head, body]);
  };
  const u32 = (...n: number[]) => Buffer.concat(n.map((x) => (Buffer.from([x >>> 24, (x >> 16) & 255, (x >> 8) & 255, x & 255]))));
  const mp4 = (length: number, ...pieces: Buffer[]) =>
    Buffer.concat([
      box("ftyp", Buffer.from("isom")),
      box("moov", box("mvhd", u32(0, 0, 0, 1000, length)), box("trak", box("mdia", box("mdhd", u32(0, 0, 0, 48_000, 0)))), box("mvex", box("trex", u32(0, 1, 1, 1024, 0, 0)))),
      ...pieces,
    ]);
  const piece = (count: number) => box("moof", box("traf", box("tfhd", u32(0, 1)), box("trun", u32(0x200, count, ...Array<number>(count).fill(9)))));
  const timed = (each: number, count: number) => box("moof", box("traf", box("tfhd", u32(0, 1)), box("trun", u32(0x101, count, 0, ...Array<number>(count).fill(each)))));

  it("is read from the recording itself, in each kind browsers make", () => {
    expect(recordingOf(wav(12))).toEqual({ name: "speech.wav", mime: "audio/wav", seconds: 12 });
    expect(recordingOf(webm(cluster(0, 0, 500), cluster(59_000, 0, 900)))).toMatchObject({ mime: "audio/webm", seconds: 59.9 });
    const page = Buffer.alloc(27);
    page.write("OggS", 0);
    page.writeBigInt64LE(48_000n * 30n, 6);
    expect(recordingOf(Buffer.concat([Buffer.from("OggS"), Buffer.alloc(40), page]))).toMatchObject({ mime: "audio/ogg", seconds: 30 });
    expect(recordingOf(mp4(42_000))).toMatchObject({ mime: "audio/mp4", seconds: 42 });
    expect(recordingOf(mp4(0, piece(100), piece(50)))!.seconds).toBeCloseTo((150 * 1024) / 48_000);
    expect(recordingOf(mp4(0, timed(960, 50), timed(960, 50)))!.seconds).toBe(2);
  });

  it("holds one that can't be read to a size, whatever is in it", () => {
    const bad = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(100, 0)]);
    const recording = recordingOf(bad);
    expect(recording).toMatchObject({ mime: "audio/webm", seconds: null });
    expect(tooLong(recording, 400_000)).toBe(false);
    expect(tooLong(recording, 4_000_000)).toBe(true);
    expect(tooLong({ seconds: 200 }, 10)).toBe(true);
    // Cut short after its first second: what was read so far is not its length.
    const cut = Buffer.concat([webm(cluster(0, 0, 900)), Buffer.from([0xa3, 0x08, 0xff, 0xff, 0xff]), Buffer.alloc(3_000_000)]);
    expect(recordingOf(cut)).toMatchObject({ mime: "audio/webm", seconds: null });
    expect(tooLong(recordingOf(cut)!, cut.length)).toBe(true);
    // A WAV file whose header gives more bytes a second than its samples have, or that isn't plain samples.
    const fast = wav(120);
    fast.writeUInt32LE(8_000_000, 28);
    expect(recordingOf(fast)).toMatchObject({ mime: "audio/wav", seconds: null });
    const packed = wav(120);
    packed.writeUInt16LE(0x55, 20);
    expect(recordingOf(packed)).toMatchObject({ seconds: null });
    // The size it gives for its sound is not taken for the sound that is there.
    const small = wav(120);
    small.writeUInt32LE(8000, 40);
    expect(recordingOf(small)).toMatchObject({ seconds: 120 });
    expect(recordingOf(Buffer.from("OggS"))).toMatchObject({ seconds: null });
    // Boxes in boxes in boxes: read or not, but quickly, and without an end of its own.
    let nested = Buffer.alloc(0);
    for (let i = 0; i < 2000; i++) nested = box("moov", nested);
    const began = Date.now();
    expect(recordingOf(Buffer.concat([box("ftyp", Buffer.from("isom")), nested]))).toMatchObject({ seconds: null });
    expect(Date.now() - began).toBeLessThan(2000);
    for (const not of [null, "text", {}, Buffer.alloc(0), Buffer.from("RIFF1234AVI ")]) expect(recordingOf(not)).toBeNull();
  });
});
