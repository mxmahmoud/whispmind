import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { aiRunsOf } from "../src/ai-runs.js";
import type { AiCompleteRequest } from "../src/ai-types.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
// @ts-expect-error plain JavaScript plugin
import { createMeter, KEPT_DAYS, priceOf, today } from "../plugins/assistant/usage.js";

/** The tokens that the services count, added up per person and day: whose, of which use, and who may see them. */

const A = "/api/plugins/assistant";

let app: FastifyInstance;
let boris: Client;
let borisId: string;
let page: string;
let fake: http.Server;
/** How the fake model answers next. */
let reply: (res: http.ServerResponse) => void;

const sse = (data: unknown) => `data: ${typeof data === "string" ? data : JSON.stringify(data)}\n\n`;
const said = (content: string) => sse({ choices: [{ delta: { content }, finish_reason: null }] });
/** A whole answer, with what the service counted for it, if it counts. */
const answerWith =
  (usage: object | null, finish = "stop") =>
  (res: http.ServerResponse) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.end(said("Fine.") + sse({ choices: [{ delta: {}, finish_reason: finish }], ...(usage ? { usage } : {}) }) + sse("[DONE]"));
  };
const count = (read: number, written: number, cached?: number) => ({
  prompt_tokens: read,
  completion_tokens: written,
  ...(cached === undefined ? {} : { prompt_tokens_details: { cached_tokens: cached } }),
});

beforeEach(async () => {
  reply = answerWith(count(100, 10));
  fake = http.createServer((req, res) => void req.resume().on("end", () => reply(res)));
  await new Promise<void>((resolve) => fake.listen(0, "127.0.0.1", resolve));
  app = await makeApp();
  boris = await setupAdmin(app);
  borisId = await boris.id();
  page = await boris.createPage(await boris.personalWorkspace(), "Notes");
});
afterEach(async () => {
  vi.useRealTimers();
  await app.close();
  fake.closeAllConnections();
  await new Promise((resolve) => fake.close(resolve));
});

const enable = async (values: Record<string, unknown> = {}) => {
  const address = `http://127.0.0.1:${(fake.address() as AddressInfo).port}/v1`;
  const res = await boris.patch("/api/admin/plugins/assistant", { enabled: true, values: { provider: "openai", address, model: "test-model", apiKey: "k", ...values } });
  expect(res.statusCode, res.body).toBe(200);
  expect(res.json().plugin.error).toBeNull();
  return aiRunsOf(app.db)!.provider()!;
};
const step = (userId: string, more: Partial<AiCompleteRequest> = {}): AiCompleteRequest => ({
  userId,
  use: "run",
  system: "Plan the work.",
  messages: [{ role: "user", content: "What is due?" }],
  signal: new AbortController().signal,
  deadlineMs: Date.now() + 60_000,
  maxChars: 30_000,
  ...more,
});
const ask = (who: Client) => who.post(`${A}/run`, { action: "summarize", text: "Un texte.", pageId: page });
const days = async (who: Client) => (await who.get(`${A}/usage`)).json().days;
const nothing = { calls: 0, in: 0, out: 0, cached: 0, unknown: 0 };
const until = async (check: () => Promise<boolean>, ms = 4000) => {
  for (const end = Date.now() + ms; !(await check()); await new Promise((r) => setTimeout(r, 10))) if (Date.now() > end) throw new Error("Timed out");
};

describe("The tokens of the assistant", () => {
  it("adds up what the service counted, the chat and the runs of routines apart", async () => {
    const service = await enable();
    expect((await boris.get(`${A}/usage`)).json()).toEqual({ days: [], kept: KEPT_DAYS, today: today() });
    expect((await ask(boris)).body).toBe("Fine.");
    reply = answerWith(count(50, 5, 40));
    expect((await ask(boris)).body).toBe("Fine.");
    expect(await service.complete(step(borisId))).toEqual({ text: "Fine.", ended: "ok", usage: { inputTokens: 50, outputTokens: 5 } });
    expect(await days(boris)).toEqual([
      { day: today(), chat: { calls: 2, in: 150, out: 15, cached: 40, unknown: 0 }, runs: { calls: 1, in: 50, out: 5, cached: 40, unknown: 0 } },
    ]);
    // The requests of the day are counted as before.
    expect((await boris.get(`${A}/info`)).json().used).toBe(3);
  });

  it("says how many requests came without a count, and counts none that the service refused", async () => {
    const service = await enable();
    reply = answerWith(null);
    await ask(boris);
    expect(await service.complete(step(borisId))).toEqual({ text: "Fine.", ended: "ok" });
    // Cut before the count could come.
    reply = answerWith(count(7, 7));
    expect(await service.complete(step(borisId, { maxChars: 2 }))).toEqual({ text: "Fi", ended: "cut" });
    reply = (res) => void res.writeHead(401, { "content-type": "application/json" }).end(JSON.stringify({ error: { message: "No" } }));
    expect((await ask(boris)).statusCode).toBe(502);
    await expect(service.complete(step(borisId))).rejects.toThrow();
    expect(await days(boris)).toEqual([{ day: today(), chat: { ...nothing, calls: 1, unknown: 1 }, runs: { ...nothing, calls: 2, unknown: 2 } }]);
    // Something that counts and says nothing else is still no answer.
    reply = (res) => void res.writeHead(200, { "content-type": "text/event-stream" }).end(sse({ choices: [], usage: count(3, 0) }) + sse("[DONE]"));
    await expect(service.complete(step(borisId))).rejects.toMatchObject({ kind: "down" });
    expect((await days(boris))[0].runs).toEqual({ ...nothing, calls: 3, in: 3, unknown: 2 });
  });

  it("counts an answer that was left while it was written, as one without a count", async () => {
    await enable();
    reply = (res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(said("Fi"));
    };
    await app.listen({ port: 0, host: "127.0.0.1" });
    const url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}${A}/run`;
    const req = http.request(url, { method: "POST", headers: { cookie: boris.cookie, "content-type": "application/json" } }, (res) => {
      res.on("data", () => req.destroy());
      res.on("error", () => {});
    });
    req.on("error", () => {});
    req.end(JSON.stringify({ action: "summarize", text: "Un texte.", pageId: page }));
    await until(async () => (await days(boris)).length === 1);
    expect(await days(boris)).toEqual([{ day: today(), chat: { ...nothing, calls: 1, unknown: 1 }, runs: nothing }]);
  });

  it("shows everyone their own only, and administrators everyone's, with the price they typed", async () => {
    await enable();
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    const aliceId = await alice.id();
    await boris.put(`/api/pages/${page}/shares`, { userId: aliceId, role: "editor" });
    await ask(boris);
    await ask(alice);
    await ask(alice);
    expect((await days(alice)).map((d: { chat: { calls: number } }) => d.chat.calls)).toEqual([2]);
    const all = await alice.get(`${A}/usage/all`);
    expect([all.statusCode, all.json().message]).toEqual([403, "Seul un administrateur peut faire cela."]);
    expect(JSON.stringify((await alice.get(`${A}/usage`)).json())).not.toContain("price");
    expect((await new Client(app).get(`${A}/usage`)).statusCode).toBe(401);

    const everyone = (await boris.get(`${A}/usage/all`)).json();
    expect(everyone).toMatchObject({ kept: KEPT_DAYS, today: today(), price: null });
    expect(Object.fromEntries(everyone.people.map((p: { userId: string; days: { chat: { in: number } }[] }) => [p.userId, p.days[0]!.chat.in]))).toEqual({ [borisId]: 100, [aliceId]: 200 });
    // A changed setting keeps the counts.
    await enable({ tokenPriceIn: 0.25, tokenPriceOut: 2, tokenPriceSign: "€" });
    expect((await boris.get(`${A}/usage/all`)).json()).toMatchObject({ price: { in: 0.25, out: 2, sign: "€" }, people: everyone.people });
    // They go with the account.
    expect((await alice.request("DELETE", "/api/auth/me", { password: "motdepasse-alice" })).statusCode).toBe(200);
    expect((await boris.get(`${A}/usage/all`)).json().people.map((p: { userId: string }) => p.userId)).toEqual([borisId]);
  });

  it("reads the price as it was typed", () => {
    expect(priceOf({})).toBeNull();
    expect(priceOf({ tokenPriceIn: 0, tokenPriceOut: -1, tokenPriceSign: "$" })).toBeNull();
    expect(priceOf({ tokenPriceIn: "x", tokenPriceOut: 15 })).toEqual({ in: 0, out: 15, sign: "$" });
    expect(priceOf({ tokenPriceIn: 3, tokenPriceOut: 0, tokenPriceSign: "  Francs " })).toEqual({ in: 3, out: 0, sign: "Fran" });
  });

  it("begins a day at the server's midnight, keeps 35 of them, and never fails an answer", () => {
    const kept = new Map<string, { id: string; data: unknown }>();
    let full = false;
    const warned: string[] = [];
    const records = {
      get: (user: string, _kind: string, id: string) => kept.get(`${user} ${id}`) ?? null,
      put: (user: string, _kind: string, id: string, data: unknown) => {
        if (full) throw new Error("no room");
        kept.set(`${user} ${id}`, { id, data });
      },
      list: (user: string) => [...kept].filter(([key]) => key.startsWith(`${user} `)).map(([, one]) => one),
      users: () => [...new Set([...kept.keys()].map((key) => key.split(" ")[0]!))],
      delete: (user: string, _kind: string, id: string) => kept.delete(`${user} ${id}`),
    };
    const meter = createMeter({ records, log: { warn: (m: string) => warned.push(m) } });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 1, 28, 23, 59));
    meter.add("ada", "chat", { in: 1, out: 1 });
    vi.setSystemTime(new Date(2027, 2, 1, 0, 1));
    meter.add("ada", "runs", { in: 2, out: 2, cached: 1 });
    meter.add("bea", "chat", { in: 5 });
    expect(meter.of("ada").map((d: { day: string }) => d.day)).toEqual(["2027-03-01", "2027-02-28"]);
    // Half a count is added, and said to be one.
    expect(meter.of("bea")).toEqual([{ day: "2027-03-01", chat: { ...nothing, calls: 1, in: 5, unknown: 1 }, runs: nothing }]);
    // The first day has had its time, whether it was deleted yet or not.
    vi.setSystemTime(new Date(2027, 2, 1 + KEPT_DAYS - 1, 12));
    expect(meter.of("ada").map((d: { day: string }) => d.day)).toEqual(["2027-03-01"]);
    expect(kept.size).toBe(3);
    meter.sweep();
    expect([...kept.keys()]).toEqual(["ada 2027-03-01", "bea 2027-03-01"]);
    vi.setSystemTime(new Date(2027, 2, 1 + KEPT_DAYS, 12));
    expect(meter.all()).toEqual([]);
    full = true;
    meter.add("ada", "chat", { in: 1, out: 1 });
    meter.add("ada", "chat", { in: 1, out: 1 });
    expect(warned).toEqual(["tokens not counted: no room"]);
  });
});
