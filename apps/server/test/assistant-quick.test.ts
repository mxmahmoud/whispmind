import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { AI_QUICK, tIn, type AiProposalPreview, type DatabaseProperty } from "@whispmind/shared";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { aiRuns } from "../src/db/schema.js";
// @ts-expect-error plain JavaScript plugin
import { turnsRead } from "../plugins/assistant/chats.js";
// @ts-expect-error plain JavaScript plugin
import { ERROR_MARK, errorDetail, EVENT_MARK, SOURCES_MARK, storedAnswer, THINK_MARK } from "../plugins/assistant/server.js";

let app: FastifyInstance;
let boris: Client;
let fake: http.Server;
let base: string;
/** What the stand-in for the model received, and how it answers next. */
let received: { system: string; messages: { role: string; content: string }[]; body: Record<string, unknown> }[];
let reply: (res: http.ServerResponse, seen: Seen) => void | Promise<void>;

const A = "/api/plugins/assistant";
const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  if (res.statusCode >= 300) throw new Error(`${res.statusCode} ${res.body}`);
  return res;
};

/** What a call was given: the mark it is to use, and the short names of rows and places. */
interface Seen {
  text: string;
  act: string;
  ref(title: string): string;
}
const chunk = (content: string, finish: string | null = null) => `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: finish }] })}\n\n`;
/** Writes a text in pieces, as a service does, and ends it. */
const write = (res: http.ServerResponse, text: string, { finish = "stop", size = 9 } = {}) => {
  res.writeHead(200, { "content-type": "text/event-stream" });
  for (const piece of text.match(new RegExp(`[\\s\\S]{1,${size}}`, "g")) ?? []) res.write(chunk(piece));
  res.end(`${chunk("", finish)}data: [DONE]\n\n`);
};
/** Answers with a text, then what is told to the server. */
const saying = (text: string, told?: (seen: Seen) => object) => (res: http.ServerResponse, seen: Seen) => write(res, `${text}${told ? `\n<${seen.act}>${JSON.stringify(told(seen))}` : ""}`);

beforeEach(async () => {
  received = [];
  reply = saying("Nothing is planned.");
  fake = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = JSON.parse(raw) as { messages: { role: string; content: string }[] };
      const [system, ...messages] = body.messages;
      received.push({ system: system!.content, messages, body: body as unknown as Record<string, unknown> });
      const text = messages.at(-1)!.content;
      void reply(res, {
        text,
        act: /<(act-[0-9a-f]{12})>/.exec(system!.content)?.[1] ?? "",
        ref: (title) => {
          const row = text.split("\n").find((line) => line.split(" | ")[2] === title)?.split(" | ")[0];
          return row ?? [...text.matchAll(/ ref="(\w+)"[^>]* title="([^"]*)"/g)].find((m) => m[2] === title)![1]!;
        },
      });
    });
  });
  await new Promise<void>((resolve) => fake.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(fake.address() as AddressInfo).port}/v1`;
  app = await makeApp();
  boris = await setupAdmin(app);
  ok(await boris.put("/api/admin/settings", { aiRuns: true }));
});
afterEach(async () => {
  await app.close();
  fake.closeAllConnections();
  await new Promise((resolve) => fake.close(resolve));
});

const enable = async (values: Record<string, unknown> = {}) => ok(await boris.patch("/api/admin/plugins/assistant", { enabled: true, values: { provider: "openai", address: base, ...values } }));
const newChat = async (body: object, client = boris) => ok(await client.post(`${A}/chats`, body)).json().chat.id as string;
const messagesOf = async (id: string) => (await boris.get(`${A}/chats/${id}`)).json().messages as Record<string, unknown>[];

interface Read {
  head: Record<string, unknown>;
  text: string;
  events: Record<string, any>[];
  error: string | null;
}
/** The stream of a quick answer, as the browser reads it. */
function read(raw: string): Read {
  expect(raw.startsWith(SOURCES_MARK)).toBe(true);
  const nl = raw.indexOf("\n");
  let body = raw.slice(nl + 1).split(THINK_MARK).join("");
  const failed = body.indexOf(ERROR_MARK);
  const error = failed < 0 ? null : body.slice(failed + 1);
  if (failed >= 0) body = body.slice(0, failed);
  const [text, ...events] = body.split(EVENT_MARK);
  return { head: JSON.parse(raw.slice(1, nl)), text: text!, events: events.map((e) => JSON.parse(e)), error };
}
const quick = async (body: object, path = "/ask", client = boris) => read(ok(await client.post(`${A}${path}`, { way: "quick", tz: "Europe/Vienna", ...body })).body);

/** A shopping list, with the name of its title column. */
async function shopping(client = boris) {
  const made = ok(await client.post("/api/databases", { workspaceId: await client.personalWorkspace(), parentId: null, title: "Shopping" })).json().database as { id: string; properties: DatabaseProperty[] };
  return { id: made.id, name: made.properties.find((p) => p.type === "title")!.name };
}
const titles = async (id: string) => ((await boris.get(`/api/databases/${id}`)).json().database.rows as { title: string }[]).map((r) => r.title);
const adding = (list: { name: string }, title: string) => (seen: Seen) => ({
  changes: [{ tool: "add_database_row", arguments: { database: seen.ref("Shopping"), rows: [{ values: { [list.name]: title } }] }, summary: `Adds ${title}` }],
});
const atOnce = async () => ok(await boris.patch("/api/auth/me", { applyAiChanges: true }));

describe("AI assistant: quick answers", () => {
  it("answers with one call at the fast effort, streams the text and then the changes, and keeps both", async () => {
    await enable({ effortStyle: "openai", effortChat: "high" });
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    reply = saying("Milk goes on the list.", adding(list, "Milk"));
    const got = await quick({ chatId, question: "Add milk to the shopping list" });
    expect(got.head).toMatchObject({ way: "quick", sources: [], help: [], chat: { id: chatId } });
    expect(got.text).toBe("Milk goes on the list.");
    // The first says that changes are on their way: the text can be read aloud by then.
    expect(got.events[0]).toEqual({ type: "changing" });
    expect(got.events).toHaveLength(2);
    const event = got.events[1] as { type: string; answer: string; changes: AiProposalPreview[] };
    expect(event).toMatchObject({ type: "changes", changes: [{ proposal: { status: "applied", undo: "ready", summary: "Adds Milk" }, place: { title: "Shopping" }, changes: [{ kind: "row" }] }] });
    expect(await titles(list.id)).toEqual(["Milk"]);
    expect(received).toHaveLength(1);
    expect(received[0]!.body.reasoning_effort).toBe("low");

    const [asked, answered] = await messagesOf(chatId);
    expect(asked).toMatchObject({ role: "user", content: "Add milk to the shopping list" });
    expect(answered).toMatchObject({ role: "assistant", content: "Milk goes on the list.", way: "quick", answer: event.answer, outside: false });
    expect(answered).not.toHaveProperty("runId");
    // Read again later, and gone with the conversation; what was made stays.
    expect((await boris.get(`/api/ai/runs/${event.answer}/changes`)).json().changes).toHaveLength(1);
    ok(await boris.delete(`${A}/chats/${chatId}`));
    expect(app.db.select().from(aiRuns).all()).toEqual([]);
    expect(await titles(list.id)).toEqual(["Milk"]);
  });

  it("looks something up once when the model asks for it, and cites what was found", async () => {
    await enable();
    const page = await boris.createPage(await boris.personalWorkspace(), "Heat pump");
    ok(await boris.post(`/api/pages/${page}/content`, { markdown: "The offer of the installer is 14,200 euros." }));
    await app.collab.flushPendingStores();
    const chatId = await newChat({ scope: "all" });
    reply = (res, seen) =>
      received.length === 1 ? write(res, `<${seen.act}>{"look":"heat pump offer"}`) : write(res, /installer is 14,200/.test(seen.text) ? "It is 14,200 euros [1]." : "I don't know.");
    const got = await quick({ chatId, question: "How much was the offer of the installer?" });
    expect(received).toHaveLength(2);
    expect(received[0]!.system).toContain('"look"');
    // It can't ask to look something up again.
    expect(received[1]!.system).not.toContain('"look"');
    expect(got.text).toBe("It is 14,200 euros [1].");
    expect(got.events).toEqual([{ type: "sources", sources: [{ n: 1, id: page, title: "Heat pump" }] }]);
    expect((await messagesOf(chatId))[1]).toMatchObject({ content: "It is 14,200 euros [1].", sources: [{ n: 1, id: page, title: "Heat pump" }] });
    // Both calls belong to one question.
    expect((await boris.get(`${A}/info`)).json().used).toBe(1);
  });

  it("changes nothing when the answer fails, is cut, or nobody waits for it", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    const whole = (seen: Seen) => `Milk goes on the list.\n<${seen.act}>${JSON.stringify(adding(list, "Milk")(seen))}`;
    reply = (res, seen) => write(res, whole(seen), { finish: "length" });
    const cut = await quick({ messages: [{ role: "user", content: "Add milk to the shopping list" }] });
    expect(cut).toMatchObject({ events: [{ type: "changing" }], text: "Milk goes on the list." });
    expect(cut.error).toBeTruthy();
    reply = (res, seen) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(chunk(whole(seen)));
      setTimeout(() => res.destroy(), 20);
    };
    expect(await quick({ messages: [{ role: "user", content: "Add milk to the shopping list" }] })).toMatchObject({ events: [{ type: "changing" }], error: expect.any(String) });
    // Changes that can't be used are said to be none, after they were announced too.
    reply = saying("Milk goes on the list.", () => ({ changes: [{ tool: "add_database_row", arguments: { database: "D99", rows: [{ values: { x: "y" } }] } }] }));
    expect(await quick({ messages: [{ role: "user", content: "Add milk to the shopping list" }] })).toMatchObject({ events: [{ type: "changing" }], error: tIn("fr", "ai.quick.unclear") });

    // The person leaves after the first words: the request to the service ends too.
    let ended = false;
    reply = (res, seen) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(chunk("Milk goes on the list.\n"));
      res.on("close", () => (ended = true));
      setTimeout(() => !res.destroyed && res.end(`${chunk(`<${seen.act}>${JSON.stringify(adding(list, "Milk")(seen))}`)}${chunk("", "stop")}data: [DONE]\n\n`), 1_500);
    };
    await app.listen({ port: 0, host: "127.0.0.1" });
    const chatId = await newChat({ scope: "all" });
    const url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}${A}/ask`;
    await new Promise<void>((resolve, reject) => {
      const req = http.request(url, { method: "POST", headers: { cookie: boris.cookie, "content-type": "application/json" } }, (res) => {
        let raw = "";
        res.on("data", (c) => {
          raw += c;
          if (raw.includes("Milk goes")) {
            req.destroy();
            resolve();
          }
        });
        res.on("error", () => {});
      });
      req.on("error", () => resolve());
      req.setTimeout(10_000, () => reject(new Error("no answer")));
      req.end(JSON.stringify({ way: "quick", chatId, question: "Add milk to the shopping list" }));
    });
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    expect(ended).toBe(true);
    expect(await titles(list.id)).toEqual([]);
    expect((await messagesOf(chatId))[1]).toMatchObject({ way: "quick", stopped: true, outside: true });
  });

  it("answers about the open page, with the text the browser has of it", async () => {
    await enable();
    const page = await boris.createPage(await boris.personalWorkspace(), "Trip");
    const other = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const body = { pageId: page, title: "Trip", text: "We leave on Friday.", messages: [{ role: "user", content: "When do we leave?" }] };
    expect((await quick(body, "/chat")).text).toBe("Nothing is planned.");
    const { content } = received[0]!.messages.at(-1)!;
    expect(content).toMatch(/kind="the page they have open" ref="P1" title="Trip">\nWe leave on Friday\./);
    expect((await other.post(`${A}/chat`, { way: "quick", ...body })).statusCode).toBe(403);
    // Without `way`, it is the direct answer as before.
    const plain = ok(await boris.post(`${A}/chat`, body));
    expect(plain.body).toBe("Nothing is planned.");
    expect(received[1]!.system).toContain("You help someone with the page of their notes they are reading");
  });

  it("undoes by a word, without a model or a request of the day", async () => {
    await enable({ dailyLimit: 1 });
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    reply = saying("Milk goes on the list.", adding(list, "Milk"));
    const added = await quick({ chatId, question: "Add milk to the shopping list" });
    const got = await quick({ chatId, question: "Undo that!" });
    expect(got.text).toBe(tIn("fr", "ai.quick.undone"));
    expect(got.events).toMatchObject([{ type: "undone", answer: added.events[1]!.answer, left: [] }]);
    expect(await titles(list.id)).toEqual([]);
    expect(received).toHaveLength(1);
    expect((await boris.get(`${A}/info`)).json()).toMatchObject({ used: 1, limit: 1, quick: { changes: true } });
    // A question is one request too many.
    expect((await boris.post(`${A}/ask`, { way: "quick", chatId, question: "What is on tomorrow?" })).statusCode).toBe(429);
    // Without a kept conversation, the browser says which answer was the last.
    const redone = await quick({ messages: [{ role: "user", content: "redo that" }], lastAnswer: added.events[1]!.answer });
    expect(redone.events).toMatchObject([{ type: "redone" }]);
    expect(await titles(list.id)).toEqual(["Milk"]);
  });

  it("keeps the changes of a conversation that isn't kept too, and says when the model gave nothing", async () => {
    await enable({ keepChats: false });
    await atOnce();
    const list = await shopping();
    reply = saying("Milk goes on the list.", adding(list, "Milk"));
    const got = await quick({ messages: [{ role: "user", content: "Hello" }, { role: "assistant", content: "Hello!" }, { role: "user", content: "Add milk to the shopping list" }] });
    expect(got.events[1]).toMatchObject({ type: "changes" });
    expect(app.db.select({ recipe: aiRuns.recipe, originId: aiRuns.originId }).from(aiRuns).all()).toEqual([{ recipe: AI_QUICK, originId: "-" }]);
    reply = saying("");
    expect(await quick({ messages: [{ role: "user", content: "Hello" }] })).toMatchObject({ text: "", events: [], error: expect.stringMatching(/réponse/) });
  });

  it("tells whether quick answers may change something, by the rule of work in steps", async () => {
    await enable({ allowGuests: true });
    expect((await boris.get(`${A}/info`)).json()).toMatchObject({ quick: { changes: true }, effort: { fast: "default" } });
    ok(await boris.put("/api/admin/settings", { aiRuns: false }));
    expect((await boris.get(`${A}/info`)).json()).toMatchObject({ quick: { changes: false } });
    // It still answers.
    expect((await quick({ messages: [{ role: "user", content: "Hello" }] })).text).toBe("Nothing is planned.");
  });

  it("refuses one made with an API token, as a run is", async () => {
    await enable();
    const { token } = ok(await boris.post("/api/tokens", { name: "Script", workspaceIds: [await boris.personalWorkspace()], readOnly: false, expiresInDays: null })).json();
    const res = await app.inject({ method: "POST", url: `${A}/ask`, headers: { authorization: `Bearer ${token}` }, payload: { way: "quick", messages: [{ role: "user", content: "Hello" }] } });
    expect(res.statusCode).toBe(403);
    expect(received).toHaveLength(0);
  });
});

describe("AI assistant: what is kept and what is shown", () => {
  it("keeps the text of a quick answer without its events", () => {
    const raw = `${SOURCES_MARK}{"way":"quick"}\n${THINK_MARK}Fine.\n${EVENT_MARK}{"type":"asks"}\n${EVENT_MARK}{"type":"steps"}\n`;
    expect(storedAnswer(raw)).toEqual({ content: "Fine.\n" });
    expect(storedAnswer(`${raw}${ERROR_MARK}Broken`)).toEqual({ content: "Fine.\n", error: "Broken" });
  });

  it("knows of each earlier answer what it read", () => {
    const q = { role: "user", content: "Q" };
    const said = (content: string, more: object) => ({ role: "assistant", content, ...more });
    const read = turnsRead(
      [q, said("a", { way: "quick", outside: false }), q, said("b", { way: "quick" }), q, said("", { error: "x" }), q, said("c", { runId: "r" }), q, said("d", { sources: [{ n: 1, id: "p1", title: "T" }] })],
      "page",
    );
    expect(read.filter((t: { role: string }) => t.role === "assistant")).toEqual([
      { role: "assistant", content: "a", outside: false },
      { role: "assistant", content: "b", outside: true },
      { role: "assistant", content: "c", runId: "r" },
      { role: "assistant", content: "d", sources: [{ id: "p1" }, { id: "page" }] },
    ]);
  });

  it("puts dots in the place of a key that a service repeats, for administrators too", async () => {
    const detail = errorDetail(JSON.stringify({ error: { message: "Incorrect API key provided: Bearer sk-secret-123." } }), 401, ["sk-secret-123", ""]);
    expect(detail).toBe("Incorrect API key provided: Bearer •••. (HTTP 401)");
    await enable({ apiKey: "sk-secret-123" });
    reply = (res) => {
      res.writeHead(401, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "Incorrect API key provided: sk-secret-123" } }));
    };
    const res = await boris.post(`${A}/ask`, { way: "quick", messages: [{ role: "user", content: "Hello" }] });
    expect(res.statusCode).toBe(502);
    expect(res.body).toContain("•••");
    expect(res.body).not.toContain("sk-secret-123");
  });
});
