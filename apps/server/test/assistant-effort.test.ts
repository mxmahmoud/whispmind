import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import {
  buildRequest,
  createBudget,
  errorKind,
  PER_MINUTE,
  retryAfterMs,
  RUN_PER_MINUTE,
  // @ts-expect-error plain JavaScript plugin
} from "../plugins/assistant/server.js";
import {
  choices,
  chosenLevel,
  dialectOf,
  effectiveLevel,
  effortFields,
  effortSettings,
  timeLimits,
  // @ts-expect-error plain JavaScript plugin
} from "../plugins/assistant/effort.js";

/**
 * Anthropic's address can't be changed in the settings: its requests are answered here instead of on the internet,
 * the others go through as usual (to the fake model of each test).
 */
const claudeApi = vi.hoisted(() => ({
  received: [] as { headers: Record<string, string>; body: any }[],
  reply: (_body: any): { status: number; body: string; headers?: Record<string, string> } => ({ status: 200, body: "" }),
}));
vi.mock("../src/net.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/net.js")>();
  const { Readable } = await import("node:stream");
  return {
    ...actual,
    outboundRequest: async (target: string | URL, opts: { headers?: Record<string, string>; body?: string } = {}) => {
      const url = new URL(target);
      if (url.hostname !== "api.anthropic.com") return actual.outboundRequest(target, opts);
      const body = JSON.parse(opts.body ?? "null");
      claudeApi.received.push({ headers: opts.headers ?? {}, body });
      const r = claudeApi.reply(body);
      const stream = Readable.from([Buffer.from(r.body)]);
      return { status: r.status, ok: r.status >= 200 && r.status < 300, url, headers: r.headers ?? {}, body: Buffer.alloc(0), stream };
    },
  };
});

let app: FastifyInstance;
let boris: Client;
let page: string;
let fake: http.Server;
let base: string;
/** What the fake model received, and how it answers next. */
let received: { url: string; body: any }[];
let reply: (req: http.IncomingMessage, res: http.ServerResponse, body: any) => void;

const A = "/api/plugins/assistant";
const question = [{ role: "user", content: "Bonjour" }];
const LEVELS = ["default", "off", "low", "medium", "high", "max"] as const;

const openAiAnswer = (res: http.ServerResponse, text = "Réponse.") => {
  res.writeHead(200, { "content-type": "text/event-stream" });
  res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: text }, finish_reason: null }] })}\n\n`);
  res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}\n\n`);
  res.end("data: [DONE]\n\n");
};
const claudeAnswer = (text = "Oui.") => ({
  status: 200,
  body:
    `data: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text } })}\n\n` +
    `data: ${JSON.stringify({ type: "message_delta", delta: { stop_reason: "end_turn" } })}\n\ndata: {"type":"message_stop"}\n\n`,
});
const claudeRefusal = (message: string) => ({ status: 400, body: JSON.stringify({ type: "error", error: { type: "invalid_request_error", message } }) });

/** The fields of a request that tell the effort (and Claude's limit), for a service, model and level. */
const EFFORT_KEYS = ["output_config", "thinking", "reasoning_effort", "think"];
const sent = (provider: string, model: string, level: string, more: { custom?: string; style?: string; tokens?: number } = {}) => {
  const custom = more.custom ?? "";
  const { payload } = buildRequest(
    { provider, base: custom || "https://api.example/v1", custom, apiKey: "k", model, tokens: more.tokens ?? 0, style: more.style ?? "auto" },
    "System",
    question,
    { level },
  );
  return Object.fromEntries(Object.entries(payload).filter(([key]) => EFFORT_KEYS.includes(key)));
};
const table = (provider: string, model: string, more: { custom?: string; style?: string } = {}) =>
  Object.fromEntries(LEVELS.map((level) => [level, sent(provider, model, level, more)]));

beforeEach(async () => {
  received = [];
  claudeApi.received.length = 0;
  claudeApi.reply = () => claudeAnswer();
  reply = (_req, res) => openAiAnswer(res);
  fake = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = raw ? JSON.parse(raw) : null;
      received.push({ url: req.url ?? "", body });
      reply(req, res, body);
    });
  });
  await new Promise<void>((resolve) => fake.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
  app = await makeApp();
  boris = await setupAdmin(app);
  page = await boris.createPage(await boris.personalWorkspace(), "Notes");
});

afterEach(async () => {
  await app.close();
  await new Promise((resolve) => fake.close(resolve));
});

const enable = (values: Record<string, unknown>) => boris.patch("/api/admin/plugins/assistant", { enabled: true, values });
const chat = (who: Client, effort?: string) =>
  who.post(`${A}/chat`, { pageId: page, title: "Notes", text: "Texte.", messages: [{ role: "user", content: "Quoi ?" }], ...(effort ? { effort } : {}) });

describe("AI assistant: effort per use", () => {
  it("writes each level in the words of Claude, for each family of models", () => {
    const low = { output_config: { effort: "low" } };
    // The recent models: "Service default" sends nothing (the model's own effort), "Off" the lowest effort (they
    // refuse a thinking turned off).
    for (const model of [
      "claude-opus-5-5",
      "claude-sonnet-5-5",
      "claude-haiku-5-5",
      "claude-fable-5-2",
      "claude-mythos-5-1",
      "claude-opus-5",
      "claude-mythos-preview",
    ]) {
      expect(table("anthropic", model), model).toEqual({
        default: {},
        off: low,
        low,
        medium: { output_config: { effort: "medium" } },
        high: { output_config: { effort: "high" } },
        max: { output_config: { effort: "max" } },
      });
    }
    // Models that only think when asked: adaptive thinking from a medium effort on, its text kept from view.
    const adaptive = { type: "adaptive", display: "omitted" };
    for (const model of ["claude-opus-4-8", "claude-opus-4-7", "claude-opus-4-6", "claude-sonnet-4-6"]) {
      expect(table("anthropic", model), model).toEqual({
        default: {},
        off: low,
        low,
        medium: { output_config: { effort: "medium" }, thinking: adaptive },
        high: { output_config: { effort: "high" }, thinking: adaptive },
        max: { output_config: { effort: "max" }, thinking: adaptive },
      });
    }
    // Claude Opus 4.5 stops at high; older models take no effort at all.
    expect(sent("anthropic", "claude-opus-4-5-20251101", "max")).toEqual({ output_config: { effort: "high" } });
    for (const model of ["claude-haiku-4-5", "claude-sonnet-4-5", "claude-3-7-sonnet-latest"])
      for (const level of LEVELS) expect(sent("anthropic", model, level), `${model} ${level}`).toEqual({});
    // Never a thinking turned off, whatever the model and level.
    for (const model of ["claude-opus-5-5", "claude-opus-4-8", "claude-haiku-5-5", "claude-sonnet-4-6"])
      expect(JSON.stringify(table("anthropic", model))).not.toContain("disabled");
  });

  it("gives Claude room for the highest effort, unless the administrator set the limit", () => {
    const tokens = (model: string, level: string, limit = 0) =>
      buildRequest({ provider: "anthropic", base: "https://api.anthropic.com/v1/messages", custom: "", apiKey: "k", model, tokens: limit }, "S", question, {
        level,
      });
    expect(tokens("claude-opus-5-5", "max").payload.max_tokens).toBe(128_000);
    expect(tokens("claude-opus-5-5", "max").raised).toBe(true);
    expect(tokens("claude-sonnet-4-6", "max").payload.max_tokens).toBe(128_000);
    expect(tokens("claude-opus-5-5", "high").payload.max_tokens).toBe(64_000);
    expect(tokens("claude-opus-5-5", "default").payload.max_tokens).toBe(64_000);
    // Opus 4.5 writes 64,000 at most, and stops at high anyway.
    expect(tokens("claude-opus-4-5-20251101", "max").payload.max_tokens).toBe(64_000);
    expect(tokens("claude-haiku-4-5", "max").payload.max_tokens).toBe(64_000);
    // The administrator's number wins; the usual one when the larger was refused.
    expect(tokens("claude-opus-5-5", "max", 9000).payload.max_tokens).toBe(9000);
    expect(tokens("claude-opus-5-5", "max", 9000).raised).toBe(false);
    const capped = buildRequest(
      { provider: "anthropic", base: "https://api.anthropic.com/v1/messages", custom: "", apiKey: "k", model: "claude-opus-5-5", tokens: 0 },
      "S",
      question,
      { level: "max", capped: true },
    );
    expect(capped.payload.max_tokens).toBe(64_000);
    expect(capped.payload.output_config).toEqual({ effort: "max" });
  });

  it("writes each level for OpenAI's models, DeepSeek, a compatible server and Ollama, and nothing for the others", () => {
    // OpenAI's own address: the values each family takes, its least for Off and its most for Maximum.
    expect(table("openai", "gpt-5-mini")).toEqual({
      default: {},
      off: { reasoning_effort: "minimal" },
      low: { reasoning_effort: "low" },
      medium: { reasoning_effort: "medium" },
      high: { reasoning_effort: "high" },
      max: { reasoning_effort: "high" },
    });
    expect(sent("openai", "gpt-5.1", "off")).toEqual({ reasoning_effort: "none" });
    expect(sent("openai", "gpt-5.1", "max")).toEqual({ reasoning_effort: "high" });
    expect(sent("openai", "gpt-5.2", "off")).toEqual({ reasoning_effort: "none" });
    expect(sent("openai", "gpt-5.4-mini", "max")).toEqual({ reasoning_effort: "xhigh" });
    expect(sent("openai", "gpt-6.3-astra", "off")).toEqual({ reasoning_effort: "low" });
    expect(sent("openai", "gpt-6.3-astra", "max")).toEqual({ reasoning_effort: "xhigh" });
    for (const model of ["o3", "o4-mini", "o3-mini-2025-01-31"]) {
      expect(sent("openai", model, "off"), model).toEqual({ reasoning_effort: "low" });
      expect(sent("openai", model, "max"), model).toEqual({ reasoning_effort: "high" });
    }
    // Models that don't reason, or not through this API, and models not known: nothing.
    for (const model of ["gpt-4o", "gpt-4.1-mini", "gpt-5-chat-latest", "o1-mini", "gpt-5-pro", "my-model"])
      for (const level of LEVELS) expect(sent("openai", model, level), `${model} ${level}`).toEqual({});
    // The style "none" sends nothing, even to OpenAI.
    expect(table("openai", "gpt-5-mini", { style: "none" })).toEqual(Object.fromEntries(LEVELS.map((l) => [l, {}])));

    // DeepSeek, by its address or by the style: thinking turned off, or on at its levels (it has no medium).
    const deepseek = {
      default: {},
      off: { thinking: { type: "disabled" } },
      low: { thinking: { type: "enabled" }, reasoning_effort: "low" },
      medium: { thinking: { type: "enabled" }, reasoning_effort: "high" },
      high: { thinking: { type: "enabled" }, reasoning_effort: "high" },
      max: { thinking: { type: "enabled" }, reasoning_effort: "max" },
    };
    expect(table("openai", "deepseek-v4-pro", { custom: "https://api.deepseek.com" })).toEqual(deepseek);
    expect(table("openai", "deepseek-flash", { custom: "https://llm.example/v1", style: "deepseek" })).toEqual(deepseek);
    // With no limit of the administrator, DeepSeek keeps its own.
    const ds = buildRequest(
      {
        provider: "openai",
        base: "https://api.deepseek.com",
        custom: "https://api.deepseek.com",
        apiKey: "k",
        model: "deepseek-v4-pro",
        tokens: 0,
        style: "auto",
      },
      "S",
      question,
      { level: "max" },
    );
    expect(ds.payload).not.toHaveProperty("max_tokens");
    expect(ds.payload).not.toHaveProperty("max_completion_tokens");

    // Another compatible server: nothing unless the style says so; then reasoning_effort, from low to high.
    const lan = "http://192.168.1.20:1234/v1";
    expect(table("openai", "qwen3", { custom: lan })).toEqual(Object.fromEntries(LEVELS.map((l) => [l, {}])));
    expect(table("openai", "qwen3", { custom: lan, style: "openai" })).toEqual({
      default: {},
      off: { reasoning_effort: "low" },
      low: { reasoning_effort: "low" },
      medium: { reasoning_effort: "medium" },
      high: { reasoning_effort: "high" },
      max: { reasoning_effort: "high" },
    });

    // Ollama: thinking off up to Low, on above.
    expect(table("ollama", "qwen3", { custom: "http://nas.local:11434" })).toEqual({
      default: {},
      off: { think: false },
      low: { think: false },
      medium: { think: true },
      high: { think: true },
      max: { think: true },
    });
    expect(
      buildRequest({ provider: "ollama", base: "http://nas.local:11434", custom: "http://nas.local:11434", model: "qwen3", tokens: 0 }, "S", question, {
        level: "high",
      }).payload,
    ).toMatchObject({
      think: true,
      options: { num_predict: 16_000 },
    });
    // GPT-OSS takes levels instead (and can't stop thinking): from low to high.
    const levels = {
      default: {},
      off: { think: "low" },
      low: { think: "low" },
      medium: { think: "medium" },
      high: { think: "high" },
      max: { think: "high" },
    };
    for (const model of ["gpt-oss:20b", "gpt-oss", "gpt-oss-safeguard:120b", "someone/gpt-oss:120b-cloud"])
      expect(table("ollama", model, { custom: "http://nas.local:11434" }), model).toEqual(levels);
    expect(sent("ollama", "my-gpt-oss-tune", "off", { custom: "http://nas.local:11434" })).toEqual({ think: false });

    // Mistral: nothing at any level.
    expect(table("mistral", "mistral-large-latest")).toEqual(Object.fromEntries(LEVELS.map((l) => [l, {}])));
    // A refused effort leaves it out whole.
    expect(
      buildRequest({ provider: "openai", base: "https://api.openai.com/v1", custom: "", apiKey: "k", model: "gpt-5-mini", tokens: 0 }, "S", question, {
        level: "high",
        plain: true,
      }),
    ).toMatchObject({ effort: null, payload: { model: "gpt-5-mini" } });
  });

  it("resolves the level of each use, the person's choice lowered to the most allowed, guests left to the administrator", () => {
    expect(effortSettings({})).toEqual({ quick: "default", chat: "default", run: "default", most: "high", style: "auto" });
    const config = effortSettings({ effortQuick: "low", effortChat: "medium", effortRuns: "max", effortMax: "high", effortStyle: "deepseek" });
    expect(config).toEqual({ quick: "low", chat: "medium", run: "max", most: "high", style: "deepseek" });
    // Unknown values fall back to the defaults.
    expect(effortSettings({ effortQuick: "ultra", effortMax: "off", effortStyle: "x" })).toMatchObject({ quick: "default", most: "high", style: "auto" });

    expect(chosenLevel(config, "quick", undefined)).toBe("low");
    expect(chosenLevel(config, "chat", undefined)).toBe("medium");
    expect(chosenLevel(config, "run", undefined)).toBe("max");
    expect(chosenLevel(config, "chat", "default")).toBe("medium");
    expect(chosenLevel(config, "chat", "fast")).toBe("low");
    expect(chosenLevel(config, "chat", "thorough")).toBe("high");
    // Above the most allowed: lowered.
    expect(chosenLevel(config, "chat", "max")).toBe("high");
    expect(chosenLevel({ ...config, most: "max" }, "chat", "max")).toBe("max");
    expect(chosenLevel({ ...config, most: "medium" }, "chat", "thorough")).toBe("medium");
    expect(chosenLevel({ ...config, most: "low" }, "chat", "thorough")).toBe("low");
    // Words that aren't a choice, and guests: the administrator's level.
    for (const preset of ["ultra", "low", "constructor", "__proto__", 3]) expect(chosenLevel(config, "chat", preset), String(preset)).toBe("medium");
    expect(chosenLevel(config, "chat", "thorough", { guest: true })).toBe("medium");
  });

  it("offers only the choices that change what is sent, and a longer time at a higher effort", () => {
    const opus = dialectOf({ provider: "anthropic", model: "claude-opus-5-5" });
    expect(choices(opus, "claude-opus-5-5", "high")).toEqual(["default", "fast", "thorough"]);
    expect(choices(opus, "claude-opus-5-5", "max")).toEqual(["default", "fast", "thorough", "max"]);
    expect(choices(opus, "claude-opus-5-5", "medium")).toEqual(["default", "fast", "thorough"]);
    expect(choices(opus, "claude-opus-5-5", "low")).toEqual(["default", "fast"]);
    // Opus 4.5 has no level above high; Ollama only on and off; a compatible server stops at high.
    expect(choices(dialectOf({ provider: "anthropic", model: "claude-opus-4-5" }), "claude-opus-4-5", "max")).toEqual(["default", "fast", "thorough"]);
    expect(choices(dialectOf({ provider: "ollama", model: "qwen3" }), "qwen3", "max")).toEqual(["default", "fast", "thorough"]);
    expect(choices(dialectOf({ provider: "ollama", model: "gpt-oss:20b" }), "gpt-oss:20b", "max")).toEqual(["default", "fast", "thorough"]);
    expect(choices(dialectOf({ provider: "ollama", model: "gpt-oss:20b" }), "gpt-oss:20b", "medium")).toEqual(["default", "fast", "thorough"]);
    const compatible = dialectOf({ provider: "openai", custom: "http://192.168.1.20:1234/v1", model: "qwen3", style: "openai" });
    expect(compatible).toBe("compatible");
    expect(choices(compatible, "qwen3", "max")).toEqual(["default", "fast", "thorough"]);
    expect(choices(dialectOf({ provider: "openai", custom: "https://api.deepseek.com/v1", model: "deepseek-v4-pro" }), "deepseek-v4-pro", "max")).toEqual([
      "default",
      "fast",
      "thorough",
      "max",
    ]);
    // Nothing to choose: no menu.
    expect(choices(dialectOf({ provider: "mistral", model: "mistral-small-latest" }), "mistral-small-latest", "max")).toEqual(["default"]);
    expect(choices(dialectOf({ provider: "anthropic", model: "claude-haiku-4-5" }), "claude-haiku-4-5", "max")).toEqual(["default"]);
    // What the service refused is no choice.
    expect(choices(opus, "claude-opus-5-5", "max", (f: any) => f.output_config?.effort === "max")).toEqual(["default", "fast", "thorough"]);

    expect(effectiveLevel("deepseek", "deepseek-v4-pro", "medium")).toBe("high");
    expect(effectiveLevel(null, "mistral-small-latest", "max")).toBe("default");
    expect(effectiveLevel("anthropic", "claude-opus-4-5", "max")).toBe("high");
    expect(effortFields("anthropic", "claude-opus-5-5", "nonsense")).toEqual({});

    // The time an answer may take, and the longest silence of the service.
    expect(timeLimits(300_000, "default")).toEqual({ ms: 300_000, idleMs: 120_000 });
    expect(timeLimits(300_000, "off")).toEqual({ ms: 300_000, idleMs: 120_000 });
    expect(timeLimits(300_000, "low")).toEqual({ ms: 300_000, idleMs: 120_000 });
    expect(timeLimits(300_000, "medium")).toEqual({ ms: 450_000, idleMs: 120_000 });
    expect(timeLimits(300_000, "high")).toEqual({ ms: 600_000, idleMs: 300_000 });
    expect(timeLimits(300_000, "max")).toEqual({ ms: 1_200_000, idleMs: 600_000 });
    // At most an hour.
    expect(timeLimits(1_800_000, "max")).toEqual({ ms: 3_600_000, idleMs: 600_000 });
    expect(timeLimits(3_600_000, "high").ms).toBe(3_600_000);
  });

  it("sends the level of each use, and the person's choice, through the plugin", async () => {
    await enable({ provider: "openai", address: base, effortStyle: "openai", effortQuick: "low", effortChat: "medium", effortMax: "max" });
    expect((await boris.post(`${A}/run`, { action: "summarize", text: "Texte", pageId: page })).statusCode).toBe(200);
    expect(received[0]!.body.reasoning_effort).toBe("low");
    expect((await chat(boris)).body).toBe("Réponse.");
    expect(received[1]!.body.reasoning_effort).toBe("medium");
    await chat(boris, "fast");
    await chat(boris, "thorough");
    // A compatible server stops at high.
    await chat(boris, "max");
    expect(received.slice(2).map((r) => r.body.reasoning_effort)).toEqual(["low", "high", "high"]);
    // The menu of a selection takes a choice too.
    await boris.post(`${A}/run`, { action: "improve", text: "Texte", pageId: page, effort: "thorough" });
    expect(received[5]!.body.reasoning_effort).toBe("high");
    // However much the model thinks, a request counts one.
    expect((await boris.get(`${A}/info`)).json().used).toBe(6);

    // Above the most allowed: lowered.
    await enable({ effortMax: "medium" });
    await chat(boris, "max");
    expect(received[6]!.body.reasoning_effort).toBe("medium");

    // "Service default" sends nothing.
    await enable({ effortChat: "default" });
    await chat(boris);
    expect(received[7]!.body).not.toHaveProperty("reasoning_effort");

    // Ollama: thinking turned off for a quick action.
    await enable({ provider: "ollama", address: base, model: "qwen3", effortQuick: "off" });
    reply = (_req, res) => {
      res.writeHead(200, { "content-type": "application/x-ndjson" });
      res.end(JSON.stringify({ message: { content: "Fin" }, done: true, done_reason: "stop" }) + "\n");
    };
    expect((await boris.post(`${A}/run`, { action: "summarize", text: "Texte", pageId: page })).body).toBe("Fin");
    expect(received[8]!.body.think).toBe(false);
  });

  it("gives guests the administrator's effort, whatever they ask", async () => {
    await enable({ provider: "openai", address: base, effortStyle: "openai", effortChat: "low", effortMax: "max", allowGuests: true });
    const ws = (await boris.post("/api/workspaces", { name: "Équipe" })).json().workspace.id as string;
    const shared = await boris.createPage(ws, "Projet");
    const invited = await boris.post(`/api/pages/${shared}/guests`, { email: "gina@example.com", role: "editor" });
    expect(invited.statusCode, invited.body).toBe(200);
    const gina = new Client(app);
    const token = invited.json().url.split("/invite/")[1];
    await gina.post(`/api/invitations/${token}/accept`, { name: "Gina", email: "gina@example.com", password: "gina-password", locale: "fr" });

    const info = (await gina.get(`${A}/info`)).json();
    expect(info.efforts).toEqual(["default"]);
    expect(info).not.toHaveProperty("usedAll");
    const res = await gina.post(`${A}/chat`, {
      pageId: shared,
      title: "Projet",
      text: "Texte.",
      messages: [{ role: "user", content: "Quoi ?" }],
      effort: "max",
    });
    expect(res.statusCode).toBe(200);
    expect(received[0]!.body.reasoning_effort).toBe("low");
  });

  it("tells the browser the effort of each use, what a person may choose, and the service", async () => {
    await enable({ provider: "openai", address: base, effortStyle: "openai", effortQuick: "off", effortChat: "max", effortMax: "max", dailyLimitAll: 50 });
    const info = (await boris.get(`${A}/info`)).json();
    expect(info).toMatchObject({
      service: "openai",
      // As the server takes them: a compatible server has no "off" (its least) and no level above high.
      effort: { quick: "low", chat: "high", runs: "default" },
      efforts: ["default", "fast", "thorough"],
      thinking: true,
      limitAll: 50,
      usedAll: 0,
    });
    expect(info).not.toHaveProperty("effortHint");
    // Others than administrators aren't told what everyone used.
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    const forAlice = (await alice.get(`${A}/info`)).json();
    expect(forAlice).toMatchObject({ efforts: ["default", "fast", "thorough"], service: "openai" });
    expect(forAlice).not.toHaveProperty("limitAll");
    expect(forAlice).not.toHaveProperty("usedAll");

    // A service told nothing: one choice, no menu.
    await enable({ provider: "mistral", apiKey: "sk-m", effortQuick: "high" });
    expect((await boris.get(`${A}/info`)).json()).toMatchObject({
      service: "mistral",
      effort: { quick: "default", chat: "default", runs: "default" },
      efforts: ["default"],
      thinking: false,
    });
    // Claude at the model's own effort for the menu: administrators are told, once, that Low keeps the old speed.
    await enable({ provider: "anthropic", apiKey: "sk-ant", effortQuick: "default", effortMax: "max" });
    const claude = (await boris.get(`${A}/info`)).json();
    expect(claude).toMatchObject({ service: "anthropic", efforts: ["default", "fast", "thorough", "max"], thinking: true, effortHint: true });
    expect((await alice.get(`${A}/info`)).json()).not.toHaveProperty("effortHint");
    await enable({ effortQuick: "low" });
    expect((await boris.get(`${A}/info`)).json()).not.toHaveProperty("effortHint");
    // No key yet: there is no earlier speed to compare with.
    await enable({ apiKey: null, effortQuick: "default" });
    const fresh = (await boris.get(`${A}/info`)).json();
    expect(fresh).toMatchObject({ service: "anthropic", configured: false });
    expect(fresh).not.toHaveProperty("effortHint");
  });

  it("asks again without the effort when a server refuses it, and remembers", async () => {
    await enable({ provider: "openai", address: base, effortStyle: "openai", effortQuick: "low", effortChat: "high", effortMax: "max" });
    reply = (_req, res, body) => {
      if (body.reasoning_effort === "low") {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { message: "Unrecognized request argument supplied: reasoning_effort", type: "invalid_request_error" } }));
      } else openAiAnswer(res);
    };
    const run = () => boris.post(`${A}/run`, { action: "summarize", text: "Texte", pageId: page });
    const first = await run();
    expect(first.statusCode).toBe(200);
    expect(first.body).toBe("Réponse.");
    expect(received.map((r) => r.body.reasoning_effort)).toEqual(["low", undefined]);
    // Next time, at once without it; one request counted each time.
    expect((await run()).statusCode).toBe(200);
    expect(received).toHaveLength(3);
    expect(received[2]!.body).not.toHaveProperty("reasoning_effort");
    // The other levels are still sent; the refused one is no longer a choice.
    await chat(boris);
    expect(received[3]!.body.reasoning_effort).toBe("high");
    const info = (await boris.get(`${A}/info`)).json();
    expect(info).toMatchObject({ used: 3, effort: { quick: "default", chat: "high" }, efforts: ["default", "thorough"] });

    // Another refusal of the request is said as before, after one try.
    reply = (_req, res) => {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "messages: too many" } }));
    };
    const refused = await chat(boris);
    expect(refused.statusCode).toBe(502);
    expect(refused.json()).toMatchObject({ error: "provider_error", details: { kind: "refused" } });
    expect(received).toHaveLength(5);

    // Ollama with a model that doesn't think.
    await enable({ provider: "ollama", address: base, model: "llama3.2", effortQuick: "high" });
    reply = (_req, res, body) => {
      if ("think" in body) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: '"llama3.2" does not support thinking' }));
        return;
      }
      res.writeHead(200, { "content-type": "application/x-ndjson" });
      res.end(JSON.stringify({ message: { content: "Fin" }, done: true, done_reason: "stop" }) + "\n");
    };
    expect((await run()).body).toBe("Fin");
    expect(received.slice(5).map((r) => r.body.think)).toEqual([true, undefined]);
  });

  it("asks Claude for its effort, retries a refused limit or effort once, and remembers", async () => {
    await enable({ provider: "anthropic", apiKey: "sk-ant", model: "claude-opus-4-8", effortChat: "max", effortMax: "max", askWorkspace: false });
    claudeApi.reply = (body) => (body.max_tokens > 64_000 ? claudeRefusal(`max_tokens: ${body.max_tokens} > 64000, the most for this model`) : claudeAnswer());
    const res = await chat(boris);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.body).toBe("Oui.");
    expect(claudeApi.received.map((r) => r.body.max_tokens)).toEqual([128_000, 64_000]);
    expect(claudeApi.received[1]!.body).toMatchObject({ output_config: { effort: "max" }, thinking: { type: "adaptive", display: "omitted" } });
    expect(claudeApi.received[1]!.headers["x-api-key"]).toBe("sk-ant");
    // Next time, at once with the usual limit.
    await chat(boris);
    expect(claudeApi.received).toHaveLength(3);
    expect(claudeApi.received[2]!.body.max_tokens).toBe(64_000);
    // The person's choice reaches the request; "Service default" sends nothing.
    await chat(boris, "fast");
    expect(claudeApi.received[3]!.body).toMatchObject({ output_config: { effort: "low" }, max_tokens: 64_000 });
    expect(claudeApi.received[3]!.body).not.toHaveProperty("thinking");
    await enable({ effortChat: "default" });
    await chat(boris);
    expect(claudeApi.received[4]!.body).not.toHaveProperty("output_config");
    expect(claudeApi.received[4]!.body).not.toHaveProperty("thinking");

    // A model that refuses the thinking asked for: asked again without the effort.
    await enable({ model: "claude-opus-4-6", effortChat: "high" });
    claudeApi.reply = (body) => (body.thinking ? claudeRefusal("thinking.type: Input tag 'adaptive' is not supported") : claudeAnswer("Sans."));
    expect((await chat(boris)).body).toBe("Sans.");
    const [refused, plain] = claudeApi.received.slice(5);
    expect(refused!.body).toMatchObject({ output_config: { effort: "high" }, thinking: { type: "adaptive" } });
    expect(plain!.body).not.toHaveProperty("thinking");
    expect(plain!.body).not.toHaveProperty("output_config");
    // That level is no longer offered; the others still are.
    expect((await boris.get(`${A}/info`)).json().efforts).toEqual(["default", "fast", "max"]);
  });

  it("types the refusals of the service, with the time to wait when it says it", async () => {
    await enable({ provider: "openai", address: base });
    const status = (code: number, message: string, headers: Record<string, string> = {}) => {
      reply = (_req, res) => {
        res.writeHead(code, { "content-type": "application/json", ...headers });
        res.end(JSON.stringify({ error: { message } }));
      };
    };
    const run = () => boris.post(`${A}/run`, { action: "summarize", text: "Texte", pageId: page });
    status(429, "Rate limit reached", { "retry-after": "7" });
    const limited = await run();
    expect(limited.statusCode).toBe(502);
    expect(limited.json()).toMatchObject({ error: "provider_rate_limited", details: { kind: "rate_limited", retryAfter: 7 } });
    status(429, "You exceeded your current quota, please check your plan and billing details.");
    expect((await run()).json()).toMatchObject({ error: "provider_quota", details: { kind: "quota_exhausted" } });
    // A rate limit that links to the billing page is still a rate limit, with its time to wait.
    const groq = [
      "Rate limit reached for model `llama-3.3-70b-versatile` in organization `org_x` service tier `on_demand` on tokens per minute (TPM):",
      "Limit 6000, Used 5000, Requested 1500. Please try again in 3.67s.",
      "Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing",
    ].join(" ");
    status(429, groq, { "retry-after": "4" });
    expect((await run()).json()).toMatchObject({ error: "provider_rate_limited", details: { kind: "rate_limited", retryAfter: 4 } });
    status(402, "Payment required");
    expect((await run()).json()).toMatchObject({ error: "provider_quota", details: { kind: "quota_exhausted" } });
    status(401, "Bad key");
    expect((await run()).json()).toMatchObject({ error: "provider_key", details: { kind: "key" } });
    status(404, "No such model");
    expect((await run()).json()).toMatchObject({ error: "provider_model", details: { kind: "model" } });
    status(503, "Overloaded", { "retry-after": "30" });
    expect((await run()).json()).toMatchObject({ error: "provider_down", details: { kind: "down", retryAfter: 30 } });
    // None of them was counted, and none was asked twice: each names a wait of more than three seconds, or waiting won't help.
    expect((await boris.get(`${A}/info`)).json().used).toBe(0);
    expect(received).toHaveLength(7);

    // A service that is busy for a moment is asked once more after a short wait: the answer comes, counted once.
    const busyOnce = (code: number, headers: Record<string, string> = {}) => {
      received.length = 0;
      reply = (_req, res) => {
        if (received.length > 1) return openAiAnswer(res);
        res.writeHead(code, { "content-type": "application/json", ...headers });
        res.end(JSON.stringify({ error: { message: "Server busy" } }));
      };
    };
    busyOnce(503);
    let started = performance.now();
    const second = await run();
    expect([second.statusCode, second.body]).toEqual([200, "Réponse."]);
    expect(received).toHaveLength(2);
    expect(performance.now() - started).toBeGreaterThan(1_400);
    // The wait the service asks for, when it is short.
    busyOnce(429, { "retry-after": "0.2" });
    started = performance.now();
    expect((await run()).statusCode).toBe(200);
    expect(received).toHaveLength(2);
    expect(performance.now() - started).toBeGreaterThan(150);
    expect(performance.now() - started).toBeLessThan(1_400);
    expect((await boris.get(`${A}/info`)).json().used).toBe(2);
    // Still busy at the second try: said then, and not counted.
    received.length = 0;
    status(503, "Overloaded");
    expect((await run()).json()).toMatchObject({ error: "provider_down", details: { kind: "down" } });
    expect(received).toHaveLength(2);
    expect((await boris.get(`${A}/info`)).json().used).toBe(2);

    fake.closeAllConnections();
    await new Promise((resolve) => fake.close(resolve));
    expect((await run()).json()).toMatchObject({ error: "unreachable", details: { kind: "down" } });

    const now = Date.parse("2026-12-21T10:00:00Z");
    expect(errorKind(429, "", { "retry-after": "12" })).toEqual({
      kind: "rate_limited",
      code: "provider_rate_limited",
      text: "rateLimited",
      retryAfterMs: 12_000,
    });
    expect(errorKind(429, "")).toEqual({ kind: "rate_limited", code: "provider_rate_limited", text: "rateLimited" });
    // A 429 is a spent quota only when it says so plainly; "billing" alone, or a quota with a time to wait, is a limit.
    expect(errorKind(429, "Too many requests. Upgrade at https://console.example/settings/billing")?.kind).toBe("rate_limited");
    expect(errorKind(429, "You exceeded your current quota", { "retry-after": "20" })?.kind).toBe("rate_limited");
    expect(errorKind(429, "You exceeded your current quota")?.kind).toBe("quota_exhausted");
    expect(errorKind(429, JSON.stringify({ error: { code: "insufficient_quota" } }), { "retry-after": "20" })?.kind).toBe("quota_exhausted");
    expect(errorKind(429, "Your credit balance is too low")?.kind).toBe("quota_exhausted");
    // Other statuses keep a billing error as a spent credit.
    expect(errorKind(403, "Billing is not enabled for this project")?.kind).toBe("quota_exhausted");
    expect(errorKind(400, "Quota exceeded for this month")?.kind).toBe("quota_exhausted");
    expect(errorKind(400, "nothing known")).toBeNull();
    // A request too large for the model is neither a spent credit nor a rate limit, whatever its words link to.
    const tooLarge = { kind: "refused", code: "provider_too_large", text: "tooLarge" };
    expect(errorKind(413, "Request too large for model `small-1`. Need more tokens? Upgrade at https://console.example/settings/billing")).toEqual(tooLarge);
    expect(errorKind(413, "")).toEqual(tooLarge);
    expect(errorKind(400, "This model's maximum context length is 8192 tokens. However, your messages resulted in 15000 tokens.")).toEqual(tooLarge);
    expect(errorKind(400, "prompt is too long: 250000 tokens > 200000 maximum")).toEqual(tooLarge);
    expect(errorKind(400, "Too many tokens in the request")).toEqual(tooLarge);
    // A spent credit is still said first, a 429 stays a limit for the moment, and a limit on the answer's length isn't one on the request's.
    expect(errorKind(413, "Your credit balance is too low")?.kind).toBe("quota_exhausted");
    expect(errorKind(429, "Request too large for model `small-1` on tokens per minute")?.kind).toBe("rate_limited");
    expect(errorKind(400, "max_tokens: 9000 > 8192, the maximum for this model")).toBeNull();
    expect(retryAfterMs("Mon, 21 Dec 2026 10:01:30 GMT", now)).toBe(90_000);
    expect(retryAfterMs("1.5", now)).toBe(1500);
    expect(retryAfterMs(["4"], now)).toBe(4000);
    for (const bad of [undefined, "", "soon", "-3", "Mon, 21 Dec 2026 09:00:00 GMT"]) expect(retryAfterMs(bad, now), String(bad)).toBe(0);
    expect(retryAfterMs("999999999", now)).toBe(24 * 3_600_000);
  });

  it("caps the requests of the day for everyone, and says which limit was reached", async () => {
    await enable({ provider: "openai", address: base, dailyLimitAll: 2 });
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    await boris.put(`/api/pages/${page}/shares`, { userId: await alice.id(), role: "editor" });
    const run = (who: Client) => who.post(`${A}/run`, { action: "summarize", text: "Texte", pageId: page });
    expect((await run(boris)).statusCode).toBe(200);
    expect((await chat(alice)).statusCode).toBe(200);
    const over = await run(alice);
    expect(over.statusCode).toBe(429);
    expect(over.json()).toMatchObject({
      error: "daily_limit",
      message: "Les 2 demandes du jour pour tout le monde sont utilisées. Le compte repart à zéro à minuit.",
      details: { kind: "daily_limit", scope: "server" },
    });
    expect(received).toHaveLength(2);
    expect((await boris.get(`${A}/info`)).json()).toMatchObject({ limitAll: 2, usedAll: 2, used: 1 });

    // The limit per person is said as before, and comes first.
    await enable({ dailyLimit: 1, dailyLimitAll: 10 });
    const mine = await run(boris);
    expect(mine.json()).toMatchObject({
      error: "daily_limit",
      message: "Vous avez utilisé les 1 demandes du jour. Le compte repart à zéro à minuit.",
      details: { scope: "person" },
    });
  });

  it("counts the day in a file, and the calls of work in steps apart from the chat's per minute", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-budget-"));
    const file = path.join(dir, "usage.json");
    const budget = createBudget({ file, limit: 0, limitAll: 0 });
    for (let i = 0; i < PER_MINUTE; i++) expect(budget.reserve("u1", "chat").refused, `chat ${i}`).toBeUndefined();
    const fast = budget.reserve("u1", "chat");
    expect(fast.refused).toBe("too_fast");
    expect(fast.retryAfterMs).toBeGreaterThan(0);
    expect(fast.retryAfterMs).toBeLessThanOrEqual(60_000);
    // The calls of a run have their own rate, and count in the day all the same.
    for (let i = 0; i < RUN_PER_MINUTE; i++) expect(budget.reserve("u1", "run").refused, `run ${i}`).toBeUndefined();
    expect(budget.reserve("u1", "run").refused).toBe("too_fast");
    expect(budget.reserve("u2", "run").refused).toBeUndefined();
    expect(budget.used("u1")).toBe(PER_MINUTE + RUN_PER_MINUTE);
    expect(budget.usedAll()).toBe(PER_MINUTE + RUN_PER_MINUTE + 1);
    // A request given back is given back once.
    const r = budget.reserve("u2", "run");
    r.giveBack();
    r.giveBack();
    expect(budget.used("u2")).toBe(1);

    // After a restart, the counts of the day are kept; a file written before the count for everyone adds them up.
    expect(createBudget({ file }).usedAll()).toBe(PER_MINUTE + RUN_PER_MINUTE + 1);
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    fs.writeFileSync(file, JSON.stringify({ day: saved.day, counts: saved.counts }));
    const again = createBudget({ file, limit: 0, limitAll: PER_MINUTE + RUN_PER_MINUTE + 1 });
    expect(again.usedAll()).toBe(PER_MINUTE + RUN_PER_MINUTE + 1);
    expect(again.reserve("u3", "chat")).toMatchObject({ refused: "daily_limit", all: true });
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
