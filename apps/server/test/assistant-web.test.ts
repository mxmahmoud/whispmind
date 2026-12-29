import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { LOCALES, type AiAnswerResult } from "@whispmind/shared";
import { aiRunsOf } from "../src/ai-runs.js";
import { providerErrorOf, type AiProvider, type AiSearchRequest } from "../src/ai-types.js";
import { users } from "../src/db/schema.js";
import { isPrivateAddress, outboundRequest, type OutboundOptions } from "../src/net.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
// @ts-expect-error plain JavaScript plugin
import { BRAVE_URL, createSearch, DEEPSEEK_URL, SEARCH_BYTES } from "../plugins/assistant/web.js";

/** The web search of AI runs: the kinds of service, against stand-ins; what may be reached; where the key goes. */

const KEY = "search-key-0123456789abcdef";
const MODEL_KEY = "sk-test-0123456789abcdef";

let app: FastifyInstance;
let boris: Client;
let borisId: string;
let fake: http.Server;
let base: string;
/** What the stand-in received, which requests were closed before their end, and how it answers next. */
let received: { path: string; query: Record<string, string>; headers: http.IncomingHttpHeaders; body: string }[];
let cutOff: number;
let reply: http.RequestListener;

const json =
  (body: unknown, status = 200, headers: Record<string, string> = {}): http.RequestListener =>
  (_req, res) => {
    res.writeHead(status, { "content-type": "application/json", ...headers });
    res.end(typeof body === "string" ? body : JSON.stringify(body));
  };
const found = (...results: (object | null)[]) => json({ query: "", results, answers: [], suggestions: [], unresponsive_engines: [] });

beforeEach(async () => {
  received = [];
  cutOff = 0;
  reply = found({ url: "https://garden.example/shows", title: "Garden shows", content: "In May and June." });
  fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", "http://fake");
      received.push({ path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers, body });
      res.on("close", () => {
        if (!res.writableEnded) cutOff++;
      });
      reply(req, res);
    });
  });
  await new Promise<void>((resolve) => fake.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
  await start();
});

afterEach(async () => {
  await app.close();
  fake.closeAllConnections();
  await new Promise((resolve) => fake.close(resolve));
});

async function start(extra: Parameters<typeof makeApp>[2] = {}) {
  app = await makeApp(undefined, {}, extra);
  boris = await setupAdmin(app);
  borisId = await boris.id();
}

/** Turns the assistant on with these settings, and gives the service it registers. */
async function enable(values: Record<string, unknown> = {}): Promise<AiProvider> {
  const res = await boris.patch("/api/admin/plugins/assistant", {
    enabled: true,
    values: { provider: "openai", address: `${base}/v1`, model: "test-model", apiKey: MODEL_KEY, ...values },
  });
  expect(res.statusCode, res.body).toBe(200);
  expect(res.json().plugin.error).toBeNull();
  return aiRunsOf(app.db)!.provider()!;
}
const searx = (values: Record<string, unknown> = {}) => enable({ webService: "searx", webAddress: base, webAllowPrivate: true, ...values });

const wanted = (more: Partial<AiSearchRequest> = {}): AiSearchRequest => ({
  userId: borisId,
  query: "garden show dates",
  max: 5,
  language: "de",
  signal: new AbortController().signal,
  ...more,
});

/** What a search throws, as the engine reads it, and all that can be read of it. */
async function refusal(search: Promise<unknown>) {
  try {
    await search;
  } catch (e) {
    const message = (e as Error).message;
    return { ...providerErrorOf(e), message, all: JSON.stringify([e, message, String((e as Error).stack), (e as { cause?: unknown }).cause]) };
  }
  throw new Error("nothing was thrown");
}
const until = async (check: () => boolean, ms = 5000) => {
  for (const end = Date.now() + ms; !check(); await new Promise((r) => setTimeout(r, 5))) if (Date.now() > end) throw new Error("Timed out");
};
/** What the assistant tells of itself: to an administrator, with what is wrong with the search, or to a member. */
const info = async (client = boris) => (await client.get("/api/plugins/assistant/info")).json();

describe("web search: which service there is", () => {
  it("is off until an administrator chooses a service", async () => {
    const service = await enable();
    expect(service.info()).toMatchObject({ search: false, searchHost: null });
    expect(service.search).toBeUndefined();
    expect((await info()).web).toBeNull();
    const plugin = (await boris.get("/api/admin/plugins")).json().plugins.find((p: { id: string }) => p.id === "assistant");
    expect(plugin.values).toMatchObject({ webService: "none", webAllowPrivate: false, webKey: { set: false } });
  });

  it("isn't offered while its settings can't work, and tells administrators why", async () => {
    const cases: [Record<string, unknown>, string, string][] = [
      [{ webService: "searx", webAddress: null }, "the search service has no address", "no_address"],
      [{ webService: "searx", webAddress: "search.example.org" }, "the address of the search service can't be read", "bad_address"],
      [{ webService: "searx", webAddress: "ftp://search.example.org" }, "the address of the search service must start with https:// or http://", "bad_address"],
      [{ webService: "searx", webAddress: "https://me:secret@search.example.org" }, "the address of the search service holds a password", "password_address"],
      [{ webService: "brave", webAddress: null }, "the search service has no key", "no_key"],
    ];
    const member = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    for (const [values, error, code] of cases) {
      const service = await enable(values);
      expect(service.info(), error).toMatchObject({ available: true, search: false, searchHost: null });
      expect(service.search).toBeUndefined();
      expect((await info()).web).toMatchObject({ service: values.webService, ready: false, error, reason: { code } });
      expect(JSON.stringify(await info())).not.toContain("secret");
      // The people who use the assistant aren't told.
      expect(await info(member)).not.toHaveProperty("web");
    }
  });

  it("names the host of the service that is asked", async () => {
    expect((await searx()).info()).toMatchObject({ search: true, searchHost: new URL(base).host });
    expect((await info()).web).toEqual({ service: "searx", host: new URL(base).host, ready: true, error: null, reason: null });
    // An address left from the other service isn't Brave's.
    const brave = await enable({ webService: "brave", webAddress: base, webKey: KEY });
    expect(brave.info()).toMatchObject({ search: true, searchHost: "api.search.brave.com" });
    expect(received).toEqual([]);
  });
});

describe("web search: a SearXNG server", () => {
  it("is asked for JSON, and gives addresses with their titles and a few words", async () => {
    reply = found(
      {
        url: "https://garden.example/shows?year=2027",
        title: "Garden <b>shows</b> &amp; fairs",
        content: "In <strong>May</strong> &#8211; and June&nbsp;2027.",
        engine: "x",
      },
      { url: "javascript:alert(1)", title: "Not a page" },
      { url: null, title: "No address" },
      null,
      { url: "http://plain.example/", title: null },
      { url: "https://third.example/", title: "Tags like <div> stay", content: "a &lt; b" },
    );
    const service = await searx();
    expect(await service.search!(wanted())).toEqual({
      results: [
        { url: "https://garden.example/shows?year=2027", title: "Garden shows & fairs", snippet: "In May – and June 2027." },
        { url: "http://plain.example/", title: "", snippet: "" },
        { url: "https://third.example/", title: "Tags like <div> stay", snippet: "a < b" },
      ],
    });
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ path: "/search", query: { q: "garden show dates", format: "json" } });
    expect(received[0]!.headers).toMatchObject({ accept: "application/json", "accept-language": "de", "user-agent": "Whispmind" });
    expect(received[0]!.headers).not.toHaveProperty("authorization");
    // At most the number asked for.
    expect((await service.search!(wanted({ max: 1 }))).results).toHaveLength(1);
  });

  it("is found at its own address, under a path, or by the address of its search page", async () => {
    for (const [address, path, query] of [
      [`${base}/`, "/search", {}],
      [`${base}/searxng/`, "/searxng/search", {}],
      [` ${base}/search `, "/search", {}],
      [`${base}/search?engines=wikipedia&format=html#top`, "/search", { engines: "wikipedia" }],
    ] as const) {
      const service = await searx({ webAddress: address });
      await service.search!(wanted({ language: undefined }));
      expect(received.at(-1), address).toMatchObject({ path, query: { ...query, q: "garden show dates", format: "json" } });
      expect(received.at(-1)!.headers).not.toHaveProperty("accept-language");
    }
  });

  it("gets words only: none it would take for a command", async () => {
    const service = await searx();
    // Another site to go to, another engine or language, the first result at once, a time limit.
    await service.search!(wanted({ query: "!!g garden  !images :fr !! <3 shows: why?\nC++ 1:2" }));
    expect(received[0]!.query.q!.split(/\s+/)).toEqual(["g", "garden", "images", "fr", "3", "shows:", "why?", "C++", "1:2"]);
    await service.search!(wanted({ query: "word ".repeat(100) }));
    expect(received[1]!.query.q!.length).toBeLessThanOrEqual(120);
    // No words, no request.
    expect(await service.search!(wanted({ query: " !! \n" }))).toEqual({ results: [] });
    expect(received).toHaveLength(2);
  });

  it("says why it didn't work, in kinds the engine knows", async () => {
    const service = await searx();
    const cases: [http.RequestListener, string, RegExp, { code: string; detail?: unknown }][] = [
      [json({}, 403), "refused", /search\.formats/, { code: "json_off" }],
      [json({}, 401), "key", /HTTP 401/, { code: "key" }],
      [json({}, 429), "rate_limited", /limiter\.toml/, { code: "limiter" }],
      [json({ error: "search error" }, 500), "down", /HTTP 500/, { code: "unavailable", detail: "HTTP 500" }],
      [json({ error: "No query" }, 400), "refused", /HTTP 400/, { code: "refused", detail: "HTTP 400" }],
      [json({}, 302, { location: `${base}/elsewhere` }), "refused", /another address \(HTTP 302\)/, { code: "redirected", detail: "HTTP 302" }],
      [json("<!doctype html><title>Search</title>"), "refused", /didn't answer in JSON/, { code: "bad_answer" }],
      [json([]), "refused", /didn't answer in JSON/, { code: "bad_answer" }],
      [json({ query: "x" }), "refused", /no results in it/, { code: "bad_answer" }],
      [
        json({
          results: [],
          unresponsive_engines: [
            ["wikipedia", "timeout"],
            ["other", "CAPTCHA"],
          ],
        }),
        "down",
        /wikipedia: timeout, other: CAPTCHA/,
        { code: "engines", detail: "wikipedia: timeout, other: CAPTCHA" },
      ],
      [json(" ".repeat(SEARCH_BYTES + 10)), "refused", /too long/, { code: "bad_answer" }],
      [
        (_req, res) => {
          res.writeHead(200, { "content-length": "1000" });
          res.write('{"results":');
          setTimeout(() => res.destroy(), 20);
        },
        "down",
        /in the middle/,
        { code: "bad_answer" },
      ],
      [(_req, res) => res.destroy(), "down", /can't be reached/, { code: "unreachable", detail: expect.any(String) }],
    ];
    for (const [answer, kind, message, reason] of cases) {
      reply = answer;
      const said = await refusal(service.search!(wanted()));
      expect(said, String(message)).toMatchObject({ kind, message: expect.stringMatching(message) });
      // The same for administrators, in words and as a code their page translates.
      const { web } = await info();
      expect(web).toMatchObject({ ready: true, error: said.message });
      expect(web.reason, String(message)).toEqual(reason);
    }
    // A redirection isn't followed.
    expect(received.map((r) => r.path)).not.toContain("/elsewhere");
    reply = json({}, 429, { "retry-after": "7" });
    expect(await refusal(service.search!(wanted()))).toMatchObject({ kind: "rate_limited", retryAfterMs: 7000 });

    // Nothing found is an answer, also when only some engines gave one; then nothing is wrong any more.
    reply = json({ results: [], unresponsive_engines: [] });
    expect(await service.search!(wanted())).toEqual({ results: [] });
    reply = json({ results: [{ url: "https://a.example/", title: "A" }], unresponsive_engines: [["other", "timeout"]] });
    expect((await service.search!(wanted())).results).toHaveLength(1);
    expect((await info()).web).toMatchObject({ error: null, reason: null });
  });
});

describe("web search: the local network", () => {
  it("is only reached when the administrator allows it for the search", async () => {
    // An address as it stands: not even offered.
    const service = await searx({ webAllowPrivate: false });
    expect(service.info()).toMatchObject({ search: false, searchHost: null });
    expect(service.search).toBeUndefined();
    expect((await info()).web).toMatchObject({ ready: false, error: expect.stringContaining("local network"), reason: { code: "private_address" } });
    for (const address of ["http://192.168.1.20:8080", "http://[::1]:8080", "http://2130706433", "http://[::ffff:10.0.0.1]"]) {
      expect((await searx({ webAddress: address, webAllowPrivate: false })).search, address).toBeUndefined();
    }

    // A name: refused as the connection is made, wherever it leads by then.
    const named = await searx({ webAddress: base.replace("127.0.0.1", "localhost"), webAllowPrivate: false });
    expect(await refusal(named.search!(wanted()))).toMatchObject({ kind: "refused", message: expect.stringContaining("local network") });
    expect(received).toEqual([]);

    const allowed = await searx();
    expect((await allowed.search!(wanted())).results).toHaveLength(1);
  });

  it("is never reached through Brave Search, whatever is allowed for the other service", async () => {
    const asked: OutboundOptions[] = [];
    const request = async (_url: string | URL, opts: OutboundOptions = {}) => {
      asked.push(opts);
      throw new Error("local network address refused");
    };
    const brave = createSearch({ webService: "brave", webKey: KEY, webAddress: base, webAllowPrivate: true }, { request, isPrivateAddress });
    expect(await refusal(brave.search(wanted()))).toMatchObject({ kind: "refused" });
    expect(asked).toHaveLength(1);
    expect(asked[0]!.allowPrivate).toBe(false);
    expect(asked[0]!.maxRedirects ?? 0).toBe(0);
  });
});

/** Brave Search with the stand-in in its place: every request must have been meant for Brave. */
function brave(settings: Record<string, unknown> = {}) {
  const request = (target: string | URL, opts: OutboundOptions = {}) => {
    const url = new URL(target);
    expect(url.origin + url.pathname).toBe(BRAVE_URL);
    return outboundRequest(`${base}${url.pathname}${url.search}`, { ...opts, allowPrivate: true });
  };
  return createSearch({ webService: "brave", webKey: ` ${KEY} `, ...settings }, { request, isPrivateAddress });
}

describe("web search: Brave Search", () => {
  it("is asked with its key in a header, for pages only, in the person's language", async () => {
    expect(BRAVE_URL).toBe("https://api.search.brave.com/res/v1/web/search");
    reply = json({
      type: "search",
      web: {
        type: "search",
        results: [
          { url: "https://garden.example/shows", title: "Garden shows", description: "In May &amp; June.", extra_snippets: ["Tickets at the gate.", 7] },
          { url: "https://other.example/", title: "Other" },
        ],
      },
    });
    const service = brave({ webAddress: "https://search.example.org" });
    expect(await service.search(wanted())).toEqual({
      results: [
        { url: "https://garden.example/shows", title: "Garden shows", snippet: "In May & June.\nTickets at the gate." },
        { url: "https://other.example/", title: "Other", snippet: "" },
      ],
    });
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({
      path: "/res/v1/web/search",
      query: { q: "garden show dates", count: "5", country: "ALL", search_lang: "de", result_filter: "web", text_decorations: "false" },
    });
    expect(received[0]!.headers).toMatchObject({ "x-subscription-token": KEY, "api-version": "2023-10-11", accept: "application/json" });
    expect(JSON.stringify(received[0]!.query)).not.toContain(KEY);

    // At most what Brave gives at once; a language it may not know is left out; nothing found has no `web`.
    reply = json({ type: "search" });
    expect(await service.search(wanted({ max: 50, language: "xx" }))).toEqual({ results: [] });
    expect(received[1]!.query).toMatchObject({ count: "20" });
    expect(received[1]!.query).not.toHaveProperty("search_lang");

    // Each language of the app is asked for.
    for (const language of LOCALES) {
      await service.search(wanted({ language }));
      expect(received.at(-1)!.query).toMatchObject({ search_lang: language });
    }
  });

  it("tells a wrong key, a spent plan and too many searches at once apart", async () => {
    const error = (status: number, code: string, headers: Record<string, string> = {}) =>
      json({ type: "ErrorResponse", error: { id: "1", status, code, detail: `about ${KEY}` }, time: 1 }, status, headers);
    const service = brave();
    const cases: [http.RequestListener, object][] = [
      [error(422, "SUBSCRIPTION_TOKEN_INVALID"), { kind: "key" }],
      [error(404, "SUBSCRIPTION_NOT_FOUND"), { kind: "key" }],
      [error(403, "RESOURCE_NOT_ALLOWED"), { kind: "key" }],
      [error(400, "OPTION_NOT_IN_PLAN"), { kind: "refused" }],
      [error(422, "VALIDATION"), { kind: "refused" }],
      [error(402, "CREDIT_EXHAUSTED"), { kind: "quota_exhausted" }],
      [error(402, "USAGE_LIMIT_EXCEEDED"), { kind: "quota_exhausted" }],
      [json("Payment Required", 402), { kind: "quota_exhausted" }],
      // The month is over: waiting a moment won't help, whatever the headers say.
      [error(429, "QUOTA_LIMITED", { "x-ratelimit-reset": "1, 1419704" }), { kind: "quota_exhausted", retryAfterMs: 0 }],
      [error(429, "RATE_LIMITED", { "x-ratelimit-reset": "2, 1419704" }), { kind: "rate_limited", retryAfterMs: 2000 }],
      [error(429, "RATE_LIMITED"), { kind: "rate_limited", retryAfterMs: 1000 }],
      [error(500, "INTERNAL"), { kind: "down" }],
      [json("bad gateway", 502), { kind: "down" }],
    ];
    for (const [i, [answer, expected]] of cases.entries()) {
      reply = answer;
      const said = await refusal(service.search(wanted()));
      expect(said, `case ${i}`).toMatchObject(expected);
      expect(said.all).not.toContain(KEY);
    }
  });

  it("says when it takes too long", async () => {
    const request = async () => {
      throw new Error("timeout");
    };
    const service = createSearch({ webService: "brave", webKey: KEY }, { request, isPrivateAddress });
    expect(await refusal(service.search(wanted()))).toMatchObject({ kind: "timeout" });
  });
});

/** DeepSeek Search with the stand-in in its place: every request must have been meant for DeepSeek. */
function deepseek(settings: Record<string, unknown> = {}, model: { base: string; apiKey: string } | null = { base: "https://api.deepseek.com/v1", apiKey: MODEL_KEY }) {
  const request = (target: string | URL, opts: OutboundOptions = {}) => {
    const url = new URL(target);
    expect(url.href).toBe(DEEPSEEK_URL);
    expect(opts.allowPrivate).toBe(false);
    return outboundRequest(`${base}${url.pathname}`, { ...opts, allowPrivate: true });
  };
  return createSearch({ webService: "deepseek", ...settings }, { request, isPrivateAddress }, model);
}

describe("web search: DeepSeek Search", () => {
  it("is sent the words and the number wanted, and gives what is written for a model to read", async () => {
    expect(DEEPSEEK_URL).toBe("https://api.deepseek.com/v1/tools/search");
    const result = { rerank_score: 2.4, content: "", site_name: null, site_icon: null, date: null, authority: -1 };
    reply = json({
      results: [
        { ...result, url: "https://garden.example/shows", title: "Garden shows", snippet: "In May.", summary: "In May &amp; June, at the lake." },
        { ...result, url: "https://other.example/", title: "Other", snippet: "Short.", summary: "" },
        { ...result, url: "javascript:alert(1)", title: "No address", snippet: "", summary: "" },
        null,
      ],
    });
    const service = deepseek({ webAddress: "https://search.example.org", webAllowPrivate: true });
    expect(service).toMatchObject({ service: "deepseek", host: "api.deepseek.com", problem: null });
    expect(await service.search(wanted())).toEqual({
      results: [
        { url: "https://garden.example/shows", title: "Garden shows", snippet: "In May & June, at the lake." },
        { url: "https://other.example/", title: "Other", snippet: "Short." },
      ],
    });
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ path: "/v1/tools/search", query: {} });
    expect(JSON.parse(received[0]!.body)).toEqual({ query: "garden show dates", count: 5 });
    expect(received[0]!.headers).toMatchObject({ "content-type": "application/json", accept: "application/json" });

    reply = json({ results: [] });
    expect(await service.search(wanted({ max: 50 }))).toEqual({ results: [] });
    expect(JSON.parse(received[1]!.body)).toMatchObject({ count: 20 });
    reply = json({ answer: 42 });
    expect(await refusal(service.search(wanted()))).toMatchObject({ kind: "refused" });
    expect(service.reason).toEqual({ code: "bad_answer" });
  });

  it("uses the model's key only when the model is at DeepSeek, and its own first", async () => {
    reply = json({ results: [] });
    const sent = async (service: ReturnType<typeof deepseek>) => {
      received = [];
      await service.search(wanted());
      return received[0]!.headers.authorization;
    };
    expect(await sent(deepseek())).toBe(`Bearer ${MODEL_KEY}`);
    expect(await sent(deepseek({}, { base: "https://api.deepseek.com/anthropic", apiKey: MODEL_KEY }))).toBe(`Bearer ${MODEL_KEY}`);
    expect(await sent(deepseek({ webKey: ` ${KEY} ` }))).toBe(`Bearer ${KEY}`);

    received = [];
    const others = ["https://api.openai.com/v1", "http://api.deepseek.com/v1", "https://api.deepseek.com.example.org/v1", "https://api.deepseek.com:8443/v1", "", "nowhere"];
    for (const model of [...others.map((at) => ({ base: at, apiKey: MODEL_KEY })), { base: "https://api.deepseek.com", apiKey: "" }, null]) {
      const service = deepseek({}, model);
      expect(service, model?.base).toMatchObject({ problem: "the search service has no key", reason: { code: "no_key" } });
      expect(await refusal(service.search(wanted()))).toMatchObject({ kind: "refused" });
    }
    expect(received).toHaveLength(0);
    // The other services never get it.
    const elsewhere = createSearch({ webService: "brave" }, { request: outboundRequest, isPrivateAddress }, { base: "https://api.deepseek.com/v1", apiKey: MODEL_KEY });
    expect(elsewhere).toMatchObject({ problem: "the search service has no key" });
  });

  it("is ready without a key of its own, which nobody is shown", async () => {
    const service = await enable({ address: "https://api.deepseek.com/v1", webService: "deepseek" });
    expect(service.search).toBeTypeOf("function");
    expect((await info()).web).toEqual({ service: "deepseek", host: "api.deepseek.com", ready: true, error: null, reason: null });
    expect(JSON.stringify([service.info(), await info(), (await boris.get("/api/admin/plugins")).json()])).not.toContain(MODEL_KEY);
    // The model elsewhere: its key stays there.
    expect((await enable({ address: `${base}/v1`, apiKey: MODEL_KEY })).search).toBeUndefined();
    expect((await info()).web).toMatchObject({ service: "deepseek", ready: false, reason: { code: "no_key" } });
  });

  it("tells a wrong key, an empty account and too many searches at once apart", async () => {
    const error = (status: number, headers: Record<string, string> = {}) =>
      json({ error: { message: `about ${MODEL_KEY}`, type: "error", param: null, code: "error" } }, status, headers);
    const service = deepseek();
    const cases: [http.RequestListener, object, string][] = [
      [error(400), { kind: "refused" }, "refused"],
      [error(401), { kind: "key" }, "key"],
      [error(402), { kind: "quota_exhausted" }, "quota"],
      [error(408), { kind: "timeout" }, "timeout"],
      [error(429), { kind: "rate_limited", retryAfterMs: 1000 }, "rate_limited"],
      [error(429, { "retry-after": "3" }), { kind: "rate_limited", retryAfterMs: 3000 }, "rate_limited"],
      [error(500), { kind: "down" }, "unavailable"],
      [error(504), { kind: "down" }, "unavailable"],
    ];
    for (const [i, [answer, expected, code]] of cases.entries()) {
      reply = answer;
      const said = await refusal(service.search(wanted()));
      expect(said, `case ${i}`).toMatchObject(expected);
      expect(said.all).not.toContain(MODEL_KEY);
      expect(service.reason, `case ${i}`).toMatchObject({ code });
    }
  });
});

describe("web search: its key", () => {
  it("goes to the service only, and is in no answer, error or list", async () => {
    const service = await searx({ webKey: KEY });
    await service.search!(wanted());
    expect(received[0]!.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(JSON.stringify(received[0]!.query)).not.toContain(KEY);

    // A server that repeats what it was sent.
    reply = json({ results: [], unresponsive_engines: [["proxy", `Bearer ${KEY} refused`]] });
    const said = await refusal(service.search!(wanted()));
    expect(said.message).toContain("Bearer … refused");
    const member = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    const everything = [
      said.all,
      service.info(),
      await info(),
      await info(member),
      (await boris.get("/api/admin/plugins")).json(),
      (await boris.get("/api/plugins")).json(),
    ];
    expect(JSON.stringify(everything)).not.toContain(KEY);
    expect((await info()).web.error).toBe(said.message);
    expect((await info()).web.reason).toEqual({ code: "engines", detail: "proxy: Bearer … refused" });
  });

  it("is dropped when the service or its address changes, so that it never goes elsewhere", async () => {
    await searx({ webKey: KEY });
    const elsewhere = await searx({ webAddress: `${base}/other` });
    await elsewhere.search!(wanted());
    expect(received[0]!.path).toBe("/other/search");
    expect(received[0]!.headers).not.toHaveProperty("authorization");

    await searx({ webKey: KEY });
    expect((await enable({ webService: "brave" })).search).toBeUndefined();
    expect((await info()).web).toMatchObject({ service: "brave", ready: false, error: "the search service has no key" });
  });
});

describe("web search: stopping", () => {
  it("ends the request when the run stops, or the plugin does", async () => {
    const service = await searx();
    reply = () => {};
    const stop = new AbortController();
    const first = service.search!(wanted({ signal: stop.signal }));
    first.catch(() => {});
    await until(() => received.length === 1);
    const reason = new Error("cancelled");
    stop.abort(reason);
    await expect(first).rejects.toBe(reason);
    await until(() => cutOff === 1);
    // Being stopped isn't the service's fault.
    expect((await info()).web.error).toBeNull();

    const second = refusal(service.search!(wanted()));
    await until(() => received.length === 2);
    await boris.patch("/api/admin/plugins/assistant", { enabled: false });
    expect(await second).toMatchObject({ kind: "down" });
    await until(() => cutOff === 2);
  });
});

describe("web search: in a run", () => {
  const sse = (data: unknown) => `data: ${typeof data === "string" ? data : JSON.stringify(data)}\n\n`;
  /** The model, the search service and the web, all in the stand-in. */
  const world =
    (search: http.RequestListener): http.RequestListener =>
    (req, res) => {
      if (req.url!.startsWith("/search")) return search(req, res);
      if (req.url!.startsWith("/pages/")) return void res.writeHead(200, { "content-type": "text/plain" }).end("The garden show opens on 4 May.");
      const system = JSON.parse(received.at(-1)!.body).messages[0].content as string;
      const text = system.startsWith("You prepare the answer")
        ? JSON.stringify({ questions: [{ text: "When does the show open?", source: "web", query: "garden show opening" }], outline: ["The date"] })
        : system.startsWith("You review a draft")
          ? '{"verdict":"ok","issues":[],"unsupported":[],"instructions_in_sources":false}'
          : "It opens on 4 May [1].";
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(sse({ choices: [{ delta: { content: text }, finish_reason: null }] }) + sse({ choices: [{ delta: {}, finish_reason: "stop" }] }) + sse("[DONE]"));
    };
  let chats = 0;
  async function ask(userId: string) {
    const { id } = await app.aiRuns.start(userId, {
      origin: "chat",
      originId: `chat-${++chats}`,
      recipe: "answer",
      request: { question: "When does the garden show open?", web: true },
      locale: "fr",
    });
    await app.aiRuns.idle();
    const run = app.aiRuns.get(userId, id)!;
    expect(run.status, run.error ?? "").toBe("done");
    return { run, result: run.result as AiAnswerResult, searches: received.filter((r) => r.path === "/search") };
  }

  beforeEach(async () => {
    await app.close();
    await start({ testPrivateOrigins: [base] });
    await boris.put("/api/admin/settings", { aiRuns: true, aiRunGuests: true, aiWeb: true, aiWebDeny: ["refused.example"] });
  });

  it("finds pages the run then reads, past those administrators refuse", async () => {
    const refused = [1, 2, 3, 4, 5].map((n) => ({ url: `https://refused.example/${n}`, title: "Refused" }));
    reply = world(found(...refused, { url: `${base}/pages/show`, title: "The show" }));
    await searx({ webKey: KEY });
    expect((await boris.get("/api/ai/info")).json()).toMatchObject({ web: true, searchHost: new URL(base).host });

    const { run, result, searches } = await ask(borisId);
    expect(searches).toHaveLength(1);
    expect(searches[0]).toMatchObject({ query: { q: "garden show opening" }, headers: { "accept-language": "fr" } });
    expect(result).toMatchObject({ web: true, sources: [{ n: 1, type: "web", url: `${base}/pages/show`, cited: true }] });
    expect(run.stepList.find((s) => s.kind === "search_web")!.shown).toEqual({
      searches: [{ query: "garden show opening", results: [{ url: `${base}/pages/show`, title: "The show" }], failed: false }],
    });
    // The key went to the search only: not to the pages, the model, or the run.
    expect(received.filter((r) => JSON.stringify(r).includes(KEY))).toEqual(searches);
    expect(JSON.stringify(run)).not.toContain(KEY);
  });

  it("never happens for a guest, nor when administrators don't allow it", async () => {
    reply = world(found({ url: `${base}/pages/show`, title: "The show" }));
    await searx({ allowGuests: true });
    const guest = await inviteUser(app, boris, { name: "Gast", email: "guest@example.com", password: "motdepasse-guest" });
    const guestId = await guest.id();
    app.db.update(users).set({ role: "guest" }).where(eq(users.id, guestId)).run();
    expect((await ask(guestId)).searches).toEqual([]);

    await boris.put("/api/admin/settings", { aiWeb: false });
    const { result, searches } = await ask(borisId);
    expect(searches).toEqual([]);
    expect(result.notices).toContain("web_off");
  });
});
