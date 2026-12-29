import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { t } from "@whispmind/shared";
import { UNTRUSTED } from "../src/ai-fence.js";
import { aiRunsOf, createAiRuns, type AiRuns } from "../src/ai-runs.js";
import { providerErrorOf, type AiCompleteRequest, type AiProgress, type AiProvider, type AiRecipe } from "../src/ai-types.js";
import { pages } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
// @ts-expect-error plain JavaScript plugin
import { FIRST_MS, RUN_PER_MINUTE } from "../plugins/assistant/server.js";

/** The AI service the assistant plugin gives to AI runs: what it says of itself, its model calls, its passages. */

const KEY = "sk-test-0123456789abcdef";
const A = "/api/plugins/assistant";

let app: FastifyInstance;
let boris: Client;
let borisId: string;
let fake: http.Server;
let base: string;
/** What the fake model received, which requests were closed before their end, and how it answers next. */
let received: { url: string; headers: http.IncomingHttpHeaders; body: any }[];
let cutOff: number;
let reply: (res: http.ServerResponse, body: any) => void;

const sse = (data: unknown) => `data: ${typeof data === "string" ? data : JSON.stringify(data)}\n\n`;
const chunk = (delta: object, finish: string | null = null) => sse({ choices: [{ delta, finish_reason: finish }] });
/** Answers in pieces, then ends for the reason given. */
const answerWith =
  (parts: string[], finish = "stop") =>
  (res: http.ServerResponse) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    for (const content of parts) res.write(chunk({ content }));
    res.end(chunk({}, finish) + sse("[DONE]"));
  };
const refuseWith =
  (status: number, message: string, headers: Record<string, string> = {}) =>
  (res: http.ServerResponse) => {
    res.writeHead(status, { "content-type": "application/json", ...headers });
    res.end(JSON.stringify({ error: { message } }));
  };

beforeEach(async () => {
  received = [];
  cutOff = 0;
  reply = answerWith(["First ", "answer."]);
  fake = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = raw ? JSON.parse(raw) : null;
      received.push({ url: req.url ?? "", headers: req.headers, body });
      res.on("close", () => {
        if (!res.writableEnded) cutOff++;
      });
      reply(res, body);
    });
  });
  await new Promise<void>((resolve) => fake.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
  app = await makeApp();
  boris = await setupAdmin(app);
  borisId = await boris.id();
});

afterEach(async () => {
  await app.close();
  fake.closeAllConnections();
  await new Promise((resolve) => fake.close(resolve));
});

/** Turns the plugin on with a compatible server, and gives the service it registers. */
async function enable(values: Record<string, unknown> = {}): Promise<AiProvider> {
  const res = await boris.patch("/api/admin/plugins/assistant", {
    enabled: true,
    values: { provider: "openai", address: `${base}/v1`, model: "test-model", apiKey: KEY, ...values },
  });
  expect(res.statusCode, res.body).toBe(200);
  expect(res.json().plugin.error).toBeNull();
  return aiRunsOf(app.db)!.provider()!;
}

const request = (more: Partial<AiCompleteRequest> = {}): AiCompleteRequest => ({
  userId: borisId,
  use: "run",
  system: "Plan the work.",
  messages: [{ role: "user", content: "What is due this week?" }],
  signal: new AbortController().signal,
  deadlineMs: Date.now() + 60_000,
  maxChars: 30_000,
  ...more,
});

/** What a call throws, as the engine reads it, and its words. */
async function refusal(call: Promise<unknown>) {
  try {
    await call;
  } catch (e) {
    return { ...providerErrorOf(e), message: (e as Error).message, error: JSON.stringify([e, (e as Error).message, (e as { details?: unknown }).details]) };
  }
  throw new Error("nothing was thrown");
}

const until = async (check: () => boolean, ms = 5000) => {
  for (const end = Date.now() + ms; !check(); await new Promise((r) => setTimeout(r, 5))) if (Date.now() > end) throw new Error("Timed out");
};

describe("AI assistant: the service it gives to AI runs", () => {
  it("is there while the plugin is on, says what it is, and never its key", async () => {
    expect(app.aiRuns.provider()).toBeNull();
    const compatible = await enable();
    expect(compatible.info()).toEqual({
      available: true,
      provider: "openai",
      model: "test-model",
      service: "openai",
      guests: false,
      efforts: ["default"],
      runEffort: "default",
      search: false,
      searchHost: null,
    });
    expect(compatible.search).toBeUndefined();

    // Its settings changed: another service takes the place of the old one.
    const deepseek = await enable({ effortStyle: "deepseek", effortMax: "max", effortRuns: "medium", allowGuests: true });
    expect(app.aiRuns.provider()).toBe(deepseek);
    expect(deepseek).not.toBe(compatible);
    // The effort of runs as the service takes it: DeepSeek has no medium.
    expect(deepseek.info()).toMatchObject({ service: "deepseek", guests: true, efforts: ["default", "fast", "thorough", "max"], runEffort: "high" });
    // The lowest of the levels chosen for a use: a lighter step of a run doesn't go below it.
    expect(deepseek.info().lowestEffort).toBe("high");
    expect(compatible.info()).not.toHaveProperty("lowestEffort");
    const levels = await enable({ effortQuick: "low", effortChat: "default", effortRuns: "medium" });
    expect(levels.info().lowestEffort).toBe("low");
    expect(JSON.stringify([compatible.info(), deepseek.info()])).not.toContain(KEY);

    // The context of a model at home bounds what a call may hold; a known service has its own.
    expect((await enable({ contextTokens: 24_000 })).info().callChars).toBe(40_000);
    expect((await enable({ provider: "ollama", address: null, contextTokens: 24_000 })).info().callChars).toBe(40_000);
    expect((await enable({ provider: "mistral", contextTokens: 24_000 })).info()).not.toHaveProperty("callChars");
    expect((await enable({ provider: "ollama", contextTokens: 0 })).info()).not.toHaveProperty("callChars");

    // Without a key, it is there but can't be used; turned off, there is none.
    const unset = await enable({ provider: "anthropic", address: null, apiKey: null });
    expect(unset.info()).toMatchObject({ available: false, provider: "anthropic" });
    expect(await refusal(unset.complete(request()))).toMatchObject({ kind: "key" });
    await boris.patch(`/api/admin/plugins/assistant`, { enabled: false });
    expect(app.aiRuns.provider()).toBeNull();
  });

  it("gives the model's whole answer, tells its progress, and counts the call in the day", async () => {
    const service = await enable({ dailyLimit: 5 });
    reply = (res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(chunk({ reasoning_content: "Let me see: the secret plan…" }));
      res.write(chunk({ content: "First " }));
      res.end(chunk({ content: "answer." }) + chunk({}, "stop") + sse("[DONE]"));
    };
    const progress: AiProgress[] = [];
    expect(await service.complete(request({ onProgress: (p) => progress.push(p) }))).toEqual({ text: "First answer.", ended: "ok" });
    // That the model thinks is told, never what it thinks.
    expect(progress).toEqual([{ thinking: true }, { text: "First " }, { text: "answer." }]);
    expect(received).toHaveLength(1);
    expect(received[0]!.url).toBe("/v1/chat/completions");
    expect(received[0]!.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(received[0]!.body).toEqual({
      model: "test-model",
      stream: true,
      messages: [
        { role: "system", content: "Plan the work." },
        { role: "user", content: "What is due this week?" },
      ],
    });
    // The same count as the chat's, in both ways.
    expect(service.budget(borisId)).toEqual({ limit: 5, used: 1, scope: "person" });
    expect((await boris.get(`${A}/info`)).json()).toMatchObject({ limit: 5, used: 1, usedAll: 1 });
  });

  it("tells of thoughts that a service writes into the answer only that there are some, while it comes and at its end", async () => {
    const service = await enable();
    const progress: AiProgress[] = [];
    // The tags may come in pieces.
    reply = answerWith(["<thi", "nk>The secret", " plan</th", "ink>\n\nFirst ", "answer, with a <think> in it."]);
    expect(await service.complete(request({ onProgress: (p) => progress.push(p) }))).toEqual({ text: "First answer, with a <think> in it.", ended: "ok" });
    expect(JSON.stringify(progress)).not.toMatch(/secret|plan/);
    expect(progress.filter((p) => !("text" in p)).every((p) => "thinking" in p && p.thinking)).toBe(true);
    expect(progress[0]).toEqual({ thinking: true });
    expect(progress.flatMap((p) => ("text" in p ? [p.text] : [])).join("")).toBe("First answer, with a <think> in it.");
    // They take none of the length that the answer may have.
    reply = answerWith([`<think>${"x".repeat(500)}</think>`, "Short."]);
    expect(await service.complete(request({ maxChars: 100 }))).toEqual({ text: "Short.", ended: "ok" });
  });

  it("says how an answer ended: whole, cut at a limit, or declined", async () => {
    const service = await enable();
    reply = answerWith(["Half an ans"], "length");
    expect(await service.complete(request())).toEqual({ text: "Half an ans", ended: "cut" });

    // Past the length asked for, the rest is not read.
    reply = (res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(chunk({ content: "123456" }));
      res.write(chunk({ content: "7890" }));
    };
    const progress: AiProgress[] = [];
    expect(await service.complete(request({ maxChars: 8, onProgress: (p) => progress.push(p) }))).toEqual({ text: "12345678", ended: "cut" });
    expect(progress).toEqual([{ text: "123456" }, { text: "78" }]);
    await until(() => cutOff === 1);

    // What a model wrote before it declined is dropped.
    reply = answerWith(["Well, "], "content_filter");
    expect(await service.complete(request())).toEqual({ text: "", ended: "declined" });
    // Its length went into thoughts, wherever the service writes them: cut, without a word.
    for (const delta of [{ reasoning_content: "Let me see" }, { content: "<think>Let me see" }]) {
      reply = (res) => void res.writeHead(200, { "content-type": "text/event-stream" }).end(chunk(delta) + chunk({}, "length") + sse("[DONE]"));
      expect(await service.complete(request())).toEqual({ text: "", ended: "cut" });
    }
    // Marks of the chat's stream are the model's text like any other here.
    reply = answerWith(["a\u0000b\u0004"]);
    expect(await service.complete(request())).toEqual({ text: "a\u0000b\u0004", ended: "ok" });
  });

  it("asks at the effort of the call, at most what administrators allow", async () => {
    const service = await enable({ effortStyle: "openai", effortRuns: "low", effortMax: "medium" });
    const sent = async (effort?: AiCompleteRequest["effort"]) => {
      await service.complete(request({ effort }));
      return received.at(-1)!.body.reasoning_effort;
    };
    // None given: the setting for runs. Default: nothing is sent.
    expect(await sent()).toBe("low");
    expect(await sent("default")).toBeUndefined();
    expect(await sent("max")).toBe("medium");
    expect(await sent("low")).toBe("low");

    // The administrator's own setting for runs may be higher than what people choose.
    const higher = await enable({ effortStyle: "openai", effortRuns: "high", effortMax: "low" });
    await higher.complete(request({ effort: "max" }));
    expect(received.at(-1)!.body.reasoning_effort).toBe("high");

    // A service that refuses the field is asked again without it: one call, counted once.
    const before = higher.budget(borisId).used;
    reply = (res, body) => (body.reasoning_effort ? refuseWith(400, "Unknown parameter: reasoning_effort")(res) : answerWith(["Fine."])(res));
    expect(await higher.complete(request({ effort: "high" }))).toEqual({ text: "Fine.", ended: "ok" });
    expect(higher.budget(borisId).used).toBe(before + 1);
    expect(higher.info().runEffort).toBe("default");
  });

  it("throws the service's refusals by kind, without its words or the key, and gives the request back", async () => {
    const service = await enable();
    const refusals: [number, string, Record<string, string>, object][] = [
      [401, `Incorrect API key provided: ${KEY}`, {}, { kind: "key", retryAfterMs: 0 }],
      [402, "Payment required", {}, { kind: "quota_exhausted" }],
      [429, "Slow down", { "retry-after": "7" }, { kind: "rate_limited", retryAfterMs: 7000 }],
      [404, "No such model", {}, { kind: "model" }],
      [503, "Overloaded", {}, { kind: "down" }],
      [422, `Bad request with ${KEY}`, {}, { kind: "refused" }],
    ];
    for (const [status, message, headers, expected] of refusals) {
      reply = refuseWith(status, message, headers);
      const got = await refusal(service.complete(request()));
      expect(got, `HTTP ${status}`).toMatchObject(expected);
      expect(got.error).not.toContain(KEY);
      expect(got.error).not.toContain(message);
    }
    expect(service.budget(borisId).used).toBe(0);

    // An answer that breaks off, an error in the middle, or nothing at all: the step can be tried again.
    reply = (res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(chunk({ content: "Half" }), () => res.socket?.destroy());
    };
    expect(await refusal(service.complete(request()))).toMatchObject({ kind: "down" });
    reply = (res) => res.writeHead(200).end(chunk({ content: "Half" }) + sse({ error: { message: `Broke with ${KEY}` } }));
    const middle = await refusal(service.complete(request()));
    expect(middle).toMatchObject({ kind: "down" });
    expect(middle.error).not.toContain(KEY);
    reply = (res) => res.writeHead(200, { "content-type": "text/html" }).end("<html>Hello</html>\n");
    expect(await refusal(service.complete(request()))).toMatchObject({ kind: "down" });
    // The service had taken these.
    expect(service.budget(borisId).used).toBe(3);

    // Nobody answers there.
    const nowhere = await enable({ address: "http://127.0.0.1:1/v1" });
    const gone = await refusal(nowhere.complete(request()));
    expect(gone).toMatchObject({ kind: "down" });
    expect(gone.error).not.toContain("127.0.0.1");
    expect(nowhere.budget(borisId).used).toBe(3);
  });

  it("keeps to the requests of the day, of the person and of everyone, and to the calls of a minute", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    const aliceId = await alice.id();
    let service = await enable({ dailyLimit: 2, dailyLimitAll: 3 });
    // Two at once can't both take the last one.
    const both = await Promise.allSettled([1, 2, 3].map(() => service.complete(request())));
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "fulfilled", "rejected"]);
    expect(await refusal(service.complete(request()))).toMatchObject({ kind: "daily_limit" });
    expect(service.budget(borisId)).toEqual({ limit: 2, used: 2, scope: "person" });
    expect(service.budget(aliceId)).toEqual({ limit: 2, used: 0, scope: "person" });
    await service.complete(request({ userId: aliceId }));
    // Everyone's are used up: she has none left either, and no run would start.
    expect(service.budget(aliceId)).toEqual({ limit: 3, used: 3, scope: "server" });
    expect(await refusal(service.complete(request({ userId: aliceId })))).toMatchObject({ kind: "daily_limit" });
    expect(received).toHaveLength(3);

    service = await enable({ dailyLimit: 0, dailyLimitAll: 0 });
    for (let i = 0; i < RUN_PER_MINUTE; i++) await service.complete(request());
    const fast = await refusal(service.complete(request()));
    expect(fast.kind).toBe("too_fast");
    expect(fast.retryAfterMs).toBeGreaterThan(0);
    expect(fast.retryAfterMs).toBeLessThanOrEqual(60_000);
    // Counted apart from the menu and the chat.
    const page = await boris.createPage(await boris.personalWorkspace(), "Notes");
    expect((await boris.post(`${A}/run`, { action: "improve", text: "Un mot.", pageId: page })).statusCode).toBe(200);
  });

  it("stops at once when it is told to, and when the plugin stops", async () => {
    const service = await enable();
    let asked = () => {};
    const silent = () => asked();
    const writing = (res: http.ServerResponse) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(chunk({ content: "Half" }), () => asked());
    };
    let n = 0;
    for (const how of [silent, writing]) {
      reply = how;
      const stop = new AbortController();
      const reached = new Promise<void>((r) => (asked = r));
      const call = service.complete(request({ signal: stop.signal }));
      const refused = expect(call).rejects.toThrow("cancelled by its owner");
      await reached;
      const at = Date.now();
      stop.abort(new Error("cancelled by its owner"));
      await refused;
      expect(Date.now() - at).toBeLessThan(1000);
      n++;
      await until(() => cutOff === n);
      // The service was asked: it counts.
      expect(service.budget(borisId).used).toBe(n);
    }
    // Told so before: nothing is asked.
    await expect(service.complete(request({ signal: AbortSignal.abort(new Error("too late")) }))).rejects.toThrow("too late");
    expect(service.budget(borisId).used).toBe(2);

    // The plugin turned off, with a call nobody else stops: it ends too, as a service that went down.
    reply = writing;
    const reached = new Promise<void>((r) => (asked = r));
    const left = refusal(service.complete(request()));
    await reached;
    await boris.patch("/api/admin/plugins/assistant", { enabled: false });
    expect(await left).toMatchObject({ kind: "down" });
    await until(() => cutOff === 3);
  });

  it("is over at the time given: with what was written, or as too slow", async () => {
    const service = await enable();
    reply = (res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(chunk({ content: "Half" }));
    };
    expect(await service.complete(request({ deadlineMs: Date.now() + 300 }))).toEqual({ text: "Half", ended: "cut" });
    reply = () => {};
    for (const ms of [50, 100, 150]) expect(await refusal(service.complete(request({ deadlineMs: Date.now() + ms })))).toMatchObject({ kind: "timeout" });
    await until(() => cutOff === 4);
    const asked = received.length;
    expect(await refusal(service.complete(request({ deadlineMs: Date.now() - 1 })))).toMatchObject({ kind: "timeout" });
    expect(received).toHaveLength(asked);
  });

  it("gives a model on one's own server minutes to begin its answer, and the chat one", async () => {
    let begun = (_res: http.ServerResponse) => {};
    /** The next request to reach the service, which says nothing by itself. */
    const nextRequest = () => new Promise<http.ServerResponse>((r) => (begun = r));
    const service = await enable({ provider: "ollama", address: base, apiKey: null, effortMax: "high" });
    const page = await boris.createPage(await boris.personalWorkspace(), "Notes");
    reply = (res) => begun(res);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      const long = () => request({ deadlineMs: Date.now() + 3_600_000 });
      // The model is loaded and reads the request: nothing comes for nearly two minutes, then the answer.
      let reached = nextRequest();
      const slow = service.complete(long());
      const res = await reached;
      await vi.advanceTimersByTimeAsync(119_000);
      res.writeHead(200, { "content-type": "application/x-ndjson" });
      res.end(`${JSON.stringify({ message: { content: "At last." }, done: false })}\n${JSON.stringify({ message: { content: "" }, done: true, done_reason: "stop" })}\n`);
      expect(await slow).toEqual({ text: "At last.", ended: "ok" });
      expect(service.budget(borisId).used).toBe(1);

      // Two minutes without a word: too slow, not out of reach, and not counted.
      reached = nextRequest();
      const never = refusal(service.complete(long()));
      await reached;
      await vi.advanceTimersByTimeAsync(120_000);
      expect(await never).toMatchObject({ kind: "timeout" });
      expect(service.budget(borisId).used).toBe(1);

      // The menu and the chat, where someone waits, give up after a minute.
      reached = nextRequest();
      const menu = boris.post(`${A}/run`, { action: "improve", text: "Un mot.", pageId: page });
      await reached;
      await vi.advanceTimersByTimeAsync(FIRST_MS);
      expect((await menu).json()).toMatchObject({ error: "unreachable", details: { kind: "timeout" } });
    } finally {
      vi.useRealTimers();
    }
    await until(() => cutOff === 2);
  });

  it("finds passages among the pages the person may read, of one page and what is under it, and in the help", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    const aliceId = await alice.id();
    const ws = await boris.personalWorkspace();
    const setText = (id: string, text: string) => app.db.update(pages).set({ contentText: text, updatedAt: new Date() }).where(eq(pages.id, id)).run();
    const trip = await boris.createPage(ws, "Voyage");
    const packing = await boris.createPage(ws, "Valise", trip);
    const deeper = await boris.createPage(ws, "Pharmacie", packing);
    const other = await boris.createPage(ws, "Cave");
    for (const [id, text] of [
      [trip, "Le zygomatique du voyage."],
      [packing, "Un zygomatique dans la valise."],
      [deeper, "Encore un zygomatique."],
      [other, "Le zygomatique de la cave, zygomatique."],
    ] as const)
      setText(id, text);

    const service = await enable();
    const found = async (userId: string, pageId?: string) =>
      (await service.retrieve!({ userId, query: "zygomatique", pageId, source: "workspace" })).passages.map((p) => p.id).sort();
    expect(await found(borisId)).toEqual([trip, packing, deeper, other].sort());
    expect(await found(borisId, trip)).toEqual([trip, packing, deeper].sort());
    expect(await found(borisId, packing)).toEqual([packing, deeper].sort());
    expect(await found(borisId, deeper)).toEqual([deeper]);
    // Nobody finds what they may not read, whatever page they name.
    expect(await found(aliceId)).toEqual([]);
    expect(await found(aliceId, trip)).toEqual([]);
    expect(await found("nobody")).toEqual([]);

    const { sources, passages } = await service.retrieve!({ userId: borisId, query: "zygomatique", pageId: deeper, source: "workspace" });
    expect(sources).toMatchObject([{ n: 1, id: deeper, title: "Pharmacie", in: "Valise" }]);
    expect(passages).toMatchObject([{ id: deeper, title: "Pharmacie", in: "Valise", text: "Encore un zygomatique." }]);
    expect(passages[0]!.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // Shared with her: found from then on, without a word of the page above, which isn't.
    expect((await boris.put(`/api/pages/${packing}/shares`, { userId: aliceId, role: "viewer" })).statusCode).toBeLessThan(300);
    expect(await found(aliceId)).toEqual([packing, deeper].sort());
    expect(await found(aliceId, trip)).toEqual([]);
    const shared = (await service.retrieve!({ userId: aliceId, query: "zygomatique", pageId: packing, source: "workspace" })).passages;
    expect(shared.find((p) => p.id === packing)).toMatchObject({ title: "Valise", in: "" });
    // In the trash: gone.
    await boris.delete(`/api/pages/${other}`);
    expect(await found(borisId)).not.toContain(other);

    const help = await service.retrieve!({ userId: aliceId, query: "How do I add a reminder?", source: "help" });
    expect(help.passages[0]).toMatchObject({ id: "reminders", title: "Reminders" });
    expect(help.passages[0]!.text.length).toBeGreaterThan(50);
    expect(help.sources[0]).toEqual({ id: "reminders", title: "Reminders" });
    const german = await service.retrieve!({ userId: aliceId, query: "Wie stelle ich eine Erinnerung ein?", source: "help", language: "de" });
    expect(german.sources[0]).toEqual({ id: "reminders", title: "Erinnerungen" });
    // The databases whose rows may answer, for the run to read: those the person may read, those of one page apart.
    const db = (await boris.post("/api/databases", { workspaceId: ws, parentId: trip, title: "Zygomatiques" })).json().database.id as string;
    const databases = async (userId: string, pageId?: string) =>
      (await service.retrieve!({ userId, query: "zygomatique", pageId, source: "workspace" })).databases;
    expect(await databases(borisId)).toEqual([db]);
    expect(await databases(borisId, trip)).toEqual([db]);
    expect(await databases(borisId, packing)).toEqual([]);
    // For a question about one row, not the database it belongs to.
    const row = (await boris.post(`/api/databases/${db}/rows`, { title: "Zygomatique" })).json().row.id as string;
    expect(await databases(borisId, row)).toEqual([]);
    expect(await databases(aliceId)).toEqual([]);
    expect(help).not.toHaveProperty("databases");
    expect(await service.retrieve!({ userId: borisId, query: "  ", source: "workspace" })).toEqual({ sources: [], passages: [] });
    expect(await service.retrieve!({ userId: borisId, query: "zygomatique", source: "elsewhere" as "help" })).toEqual({ sources: [], passages: [] });
    // No model is asked, and nothing counts.
    expect(received).toEqual([]);
    expect(service.budget(borisId).used).toBe(0);

    // Turned off by the administrator: nothing is found.
    const off = await enable({ askWorkspace: false, appHelp: false });
    for (const source of ["workspace", "help"] as const) {
      expect(await off.retrieve!({ userId: borisId, query: "zygomatique reminder", source })).toEqual({ sources: [], passages: [] });
    }
  });

  it("keeps to where the pages are now, also just after one was moved", async () => {
    const ws = await boris.personalWorkspace();
    const root = await boris.createPage(ws, "Voyage");
    const folder = await boris.createPage(ws, "Bagages", root);
    const inside = await boris.createPage(ws, "Valise", folder);
    const outside = await boris.createPage(ws, "Cave");
    for (const id of [inside, outside]) app.db.update(pages).set({ contentText: "Un zygomatique.", updatedAt: new Date() }).where(eq(pages.id, id)).run();
    const service = await enable();
    const found = async (pageId?: string) =>
      (await service.retrieve!({ userId: borisId, query: "zygomatique", pageId, source: "workspace" })).passages.map((p) => p.id).sort();
    const move = async (id: string, parentId: string | null) => {
      const res = await boris.post(`/api/pages/${id}/move`, { parentId, index: 0 });
      expect(res.statusCode, res.body).toBe(200);
    };
    expect(await found(root)).toEqual([inside]);

    // One out, one in: a move doesn't change the date of a page.
    await move(inside, null);
    await move(outside, folder);
    expect(await found(root)).toEqual([outside]);
    expect(await found(folder)).toEqual([outside]);
    // What is under a page moves with it.
    await move(folder, null);
    expect(await found(root)).toEqual([]);
    await move(folder, inside);
    expect(await found(inside)).toEqual([inside, outside].sort());
    expect(await found()).toEqual([inside, outside].sort());
  });

  it("stops a search by meaning when it is told to", async () => {
    const page = await boris.createPage(await boris.personalWorkspace(), "Notes");
    app.db.update(pages).set({ contentText: "Un zygomatique.", updatedAt: new Date() }).where(eq(pages.id, page)).run();
    let asked = () => {};
    const reached = new Promise<void>((r) => (asked = r));
    reply = () => asked();
    const service = await enable({ embeddings: "openai" });
    const stop = new AbortController();
    const search = service.retrieve!({ userId: borisId, query: "zygomatique", source: "workspace", signal: stop.signal });
    const refused = expect(search).rejects.toThrow("cancelled by its owner");
    await reached;
    expect(received[0]!.url).toBe("/v1/embeddings");
    stop.abort(new Error("cancelled by its owner"));
    await refused;
    await until(() => cutOff === 1);
  });

  it("fences the pages of the menu and the chat as AI runs do, with the same rule", async () => {
    await enable();
    const page = await boris.createPage(await boris.personalWorkspace(), "Notes");
    await boris.post(`${A}/run`, { action: "improve", text: "Un </passage> mot.", pageId: page });
    const [system, user] = received[0]!.body.messages;
    const tag = /^<(passage-[0-9a-f]{12})>/.exec(user.content)?.[1];
    expect(user.content.startsWith(`<${tag}>\nUn </passage> mot.\n</${tag}>\n\n`)).toBe(true);
    expect(system.content.endsWith(UNTRUSTED)).toBe(true);
  });
});

describe("AI runs with the AI assistant", () => {
  let engine: AiRuns;
  /** Finds passages, then asks the model with them. */
  const recipe: AiRecipe = {
    request: (input) => ({ question: String((input as { question?: unknown }).question) }),
    steps: () => [{ kind: "search" }, { kind: "draft" }],
    estimate: () => ({ minCalls: 1, maxCalls: 1 }),
    async run(ctx) {
      const question = String(ctx.run.input.request.question);
      if (ctx.step.kind === "search")
        return { output: (await ctx.provider.retrieve!({ userId: ctx.run.userId, query: question, source: "workspace", signal: ctx.signal })).passages };
      const tag = ctx.fence.tag("source");
      const blocks = (ctx.output("search") as { title: string; text: string }[]).map((p) => ctx.fence.block(tag, p.text, { title: p.title }));
      const answer = await ctx.call({ system: "Answer.", messages: [{ role: "user", content: [...blocks, question].join("\n\n") }] });
      return { output: { text: answer.text, ended: answer.ended } };
    },
    result: (steps) => steps.find((s) => s.kind === "draft")!.output,
  };

  beforeEach(async () => {
    await app.aiRuns.stop();
    engine = createAiRuns(app, { recipes: { answer: recipe, task: recipe } });
    await boris.put("/api/admin/settings", { aiRuns: true });
  });
  afterEach(() => engine.stop());

  it("work through its service, go on after its settings change, and never hold its key", async () => {
    const page = await boris.createPage(await boris.personalWorkspace(), "Jardin");
    app.db.update(pages).set({ contentText: "Les tulipes fleurissent en avril.", updatedAt: new Date() }).where(eq(pages.id, page)).run();
    await enable({ effortStyle: "openai", effortRuns: "medium", dailyLimit: 10 });
    const events: unknown[] = [];
    engine.on((e) => events.push(e));

    // The model is at work when an administrator changes a setting: the request ends, and the run waits for the plugin.
    let asked = () => {};
    const reached = new Promise<void>((r) => (asked = r));
    reply = (res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(chunk({ content: "Half" }), () => asked());
    };
    const { id } = await engine.start(borisId, {
      origin: "chat",
      originId: "chat-1",
      recipe: "answer",
      request: { question: "Quand fleurissent les tulipes ?" },
    });
    await reached;
    reply = answerWith(["En ", "avril."]);
    await enable({ effortRuns: "high" });
    await until(() => engine.get(borisId, id)?.status === "done");

    const run = engine.get(borisId, id)!;
    expect(run).toMatchObject({ status: "done", error: null, effort: "medium", result: { text: "En avril.", ended: "ok" } });
    expect(cutOff).toBe(1);
    expect(received).toHaveLength(2);
    // The run keeps the effort it started with; its passages are fenced.
    expect(received.map((r) => r.body.reasoning_effort)).toEqual(["medium", "medium"]);
    expect(received[1]!.body.messages[1].content).toMatch(/^<(source-[0-9a-f]{12}) title="Jardin">\nLes tulipes fleurissent en avril\.\n<\/\1>\n\nQuand/);
    // Both requests were sent to the service: both count.
    expect((await boris.get(`${A}/info`)).json()).toMatchObject({ used: 2 });

    // A key the service refuses fails the run with that reason only.
    reply = refuseWith(401, `Incorrect API key provided: ${KEY}`);
    const refused = await engine.start(borisId, { origin: "chat", originId: "chat-1", recipe: "answer", request: { question: "Et les roses ?" } });
    await until(() => engine.get(borisId, refused.id)?.status === "failed");
    expect(engine.get(borisId, refused.id)).toMatchObject({ error: "key" });
    const stored = ["ai_runs", "ai_run_steps"].map((table) => app.db.$client.prepare(`SELECT * FROM ${table}`).all());
    expect(JSON.stringify([stored, events, engine.get(borisId, id), engine.get(borisId, refused.id), engine.provider()!.info()])).not.toContain(KEY);
  });

  it("don't start once the requests of the day are used up, and say whose", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    const aliceId = await alice.id();
    const start = (userId: string) => engine.start(userId, { origin: "chat", originId: "chat-1", recipe: "answer", request: { question: "Q" } });
    const service = await enable({ dailyLimit: 1, dailyLimitAll: 2 });
    await service.complete(request());
    const refused = { statusCode: 429, code: "ai_daily_limit" };
    await expect(start(borisId)).rejects.toMatchObject({ ...refused, message: t("error.aiDailyLimit"), details: { limit: 1, scope: "person" } });
    await service.complete(request({ userId: aliceId }));
    // Those of the whole server are gone: nobody is told that they used up their own.
    await expect(start(aliceId)).rejects.toMatchObject({ ...refused, message: t("error.aiDailyLimitAll"), details: { limit: 2, scope: "server" } });
  });
});
