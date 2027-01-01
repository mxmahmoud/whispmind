import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { AI_QUICK, dayIn, tIn, type AiProposalPreview, type DatabaseProperty } from "@whispmind/shared";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { isOutside, noteOutside } from "../src/ai-outside.js";
import { tellAnswer } from "../src/ai-run-log.js";
import { ACT_AS_HEADER, INTERNAL_HEADER, INTERNAL_SECRET } from "../src/internal.js";
import { pageFetcher, type WebPage } from "../src/ai-web.js";
import { isPrivateAddress } from "../src/net.js";
import { aiRuns, carriedWords, users } from "../src/db/schema.js";
// @ts-expect-error plain JavaScript plugin
import { createAnswers, LOOKED_WITHIN, newsOf } from "../plugins/assistant/answers.js";
// @ts-expect-error plain JavaScript plugin
import { ACTIVITY_MAX, activityKept, answerData, someMade, turnsRead } from "../plugins/assistant/chats.js";
// @ts-expect-error plain JavaScript plugin
import { chatAnswer, someMade as someMadeInBrowser } from "../plugins/assistant/client.js";
// @ts-expect-error plain JavaScript plugin
import { DROP_MARK, ERROR_MARK, errorDetail, EVENT_MARK, isSmallModel, SOURCES_MARK, storedAnswer, THINK_EVERY, THINK_MARK } from "../plugins/assistant/server.js";

let app: FastifyInstance;
let boris: Client;
let fake: http.Server;
let base: string;
/** What the stand-in for the model received, and how it answers next. */
let received: { system: string; messages: { role: string; content: string }[]; body: Record<string, unknown> }[];
let reply: (res: http.ServerResponse, seen: Seen) => void | Promise<void>;
/** How the stand-in for the search by meaning answers when it is asked for these words; null: with a vector, at once. */
let meaning: ((res: http.ServerResponse, words: string) => void) | null;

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
  meaning = null;
  reply = saying("Nothing is planned.");
  fake = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (req.url?.endsWith("/embeddings")) {
        const { input } = JSON.parse(raw) as { input: string[] };
        if (meaning && input.length === 1) return meaning(res, input[0]!);
        res.writeHead(200, { "content-type": "application/json" });
        return void res.end(JSON.stringify({ data: input.map((_, index) => ({ index, embedding: [1, 0.5] })) }));
      }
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
const quick = async (body: object, path = "/ask", client = boris) => read(ok(await client.post(`${A}${path}`, { way: "quick", tz: "Europe/Paris", ...body })).body);

interface Followed {
  head: Record<string, unknown>;
  /** What came, in its order: a piece of the text, or an event. */
  parts: (string | Record<string, any>)[];
  events: Record<string, any>[];
  /** The text as the chat has it at the end. */
  text: string;
  error: string | null;
  /** The same as the chat's own code reads it. */
  shown: Record<string, any>;
}
/** The stream of an answer to a chat that follows what happens for it: text and events in any order. */
function follow(raw: string): Followed {
  expect(raw.startsWith(SOURCES_MARK)).toBe(true);
  const nl = raw.indexOf("\n");
  let body = raw.slice(nl + 1).split(THINK_MARK).join("");
  const failed = body.indexOf(ERROR_MARK);
  const error = failed < 0 ? null : body.slice(failed + 1);
  if (failed >= 0) body = body.slice(0, failed);
  const parts: (string | Record<string, any>)[] = [];
  for (let at = 0; at < body.length; ) {
    const mark = body.indexOf(EVENT_MARK, at);
    if (mark !== at) parts.push(body.slice(at, mark < 0 ? body.length : mark));
    if (mark < 0) break;
    const end = body.indexOf("\n", mark);
    if (end < 0) break;
    parts.push(JSON.parse(body.slice(mark + 1, end)));
    at = end + 1;
  }
  const events = parts.filter((part): part is Record<string, any> => typeof part !== "string");
  const final = events.filter((event) => event.type === "final").pop();
  return { head: JSON.parse(raw.slice(1, nl)), parts, events, text: final ? final.text : parts.filter((part) => typeof part === "string").join(""), error, shown: chatAnswer(raw, true) };
}
/** A part by what it is: a text as itself, an event by its type. */
const named = (parts: Followed["parts"]) => parts.map((part) => (typeof part === "string" ? part : part.type));
let asked = 0;
/** Asks as a chat does that follows the answer: each question under an id of its own, unless one is given. */
const followed = async (body: object, path = "/ask", client = boris) =>
  follow(ok(await client.post(`${A}${path}`, { way: "quick", v: 2, askId: `question-followed-${++asked}`, tz: "Europe/Paris", ...body })).body);

/** A shopping list, with the name of its title column. */
async function shopping(client = boris) {
  const made = ok(await client.post("/api/databases", { workspaceId: await client.personalWorkspace(), parentId: null, title: "Shopping" })).json().database as { id: string; properties: DatabaseProperty[] };
  return { id: made.id, name: made.properties.find((p) => p.type === "title")!.name };
}
const titles = async (id: string) => ((await boris.get(`/api/databases/${id}`)).json().database.rows as { title: string }[]).map((r) => r.title);
/** `again`: asked for as one more of it, as many tests add the same thing twice. */
const adding = (list: { name: string }, title: string) => (seen: Seen) => ({
  changes: [{ tool: "add_database_row", arguments: { database: seen.ref("Shopping"), rows: [{ values: { [list.name]: title }, again: true }] }, summary: `Adds ${title}` }],
});
const atOnce = async () => ok(await boris.patch("/api/auth/me", { applyAiChanges: true }));

/** Lets what is under way come to rest, without a clock. */
const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
};
const waitFor = async (test: () => boolean | Promise<boolean>, ms = 10_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, 20))) if (await test()) return;
  throw new Error("timed out");
};
/**
 * Holds the search by meaning for these words, so that a lookup waits: `asked` once it has begun, `closed` once the server gave
 * it up, `release()` lets it answer.
 */
const held = (words: string) => {
  const hold = { asked: 0, closed: 0, release: () => {} };
  meaning = (res, said) => {
    const answer = () => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: [{ index: 0, embedding: [1, 0.5] }] }));
    };
    if (said !== words) return answer();
    hold.asked++;
    res.on("close", () => hold.closed++);
    hold.release = answer;
  };
  return hold;
};
const SLOW = "La réponse a été coupée\u00a0: elle prenait trop de temps.";

describe("AI assistant: quick answers", () => {
  it("answers with one call at the effort of the conversation, streams the text and then the changes, and keeps both", async () => {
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
    // A typed question is answered at the effort the administrators set for the chat, as every answer of the chat is.
    expect(received[0]!.body.reasoning_effort).toBe("high");
    expect((await boris.get(`${A}/info`)).json().effort).toMatchObject({ chat: "high", fast: "high" });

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

  it("names to a chat that reads events after the text only the sources it can link, also when the answer is given again", async () => {
    await enable();
    const chatId = await newChat({ scope: "all" });
    reply = (res, seen) => (received.length === 1 ? write(res, `<${seen.act}>{"tools":[{"help":"share a page with a guest"}]}`) : write(res, "Open the page's menu and choose Share [1]."));
    // Told while it happens, a section of the help is a source like any other, with its number.
    const askId = "question-help-0001";
    const got = await followed({ chatId, askId, question: "How do I share a page with a guest?" });
    const sources = got.events.find((event) => event.type === "sources")!.sources as { n: number; title: string; id?: string; cited?: boolean }[];
    expect(sources[0]).toEqual({ n: 1, title: expect.any(String), cited: true });
    // The model was told so: what it looks up in the help has a number to cite, and comes back with one.
    expect(received[0]!.system).toContain('Sections of the help that you had looked up come with a number (n="…", kind="help"), as every source does: cite those by their number, like [1], never as [Help].');
    expect(received[1]!.messages.at(-1)!.content).toMatch(/<material-[0-9a-f]{12} n="1" kind="help" title="[^"]+">/);
    expect((await messagesOf(chatId))[1]!.sources).toEqual(sources);
    // The other kind of chat makes a link to a page of each source: it isn't given what is none, the first time or again.
    const again = read(ok(await boris.post(`${A}/ask`, { way: "quick", tz: "Europe/Paris", askId, chatId, question: "How do I share a page with a guest?" })).body);
    expect(again.head).toMatchObject({ way: "quick", again: true, sources: [] });
    expect(again.text).toBe("Open the page's menu and choose Share [1].");
    received = [];
    const first = await quick({ chatId, question: "How do I share a page with a guest?" });
    expect(first).toMatchObject({ text: "Open the page's menu and choose Share [1].", events: [], error: null });
  });

  it("looks up what the model asks for, asks it again with what was found, and cites the page", async () => {
    await enable();
    const page = await boris.createPage(await boris.personalWorkspace(), "Heat pump");
    ok(await boris.post(`/api/pages/${page}/content`, { markdown: "The offer of the installer is 14,200 euros." }));
    await app.collab.flushPendingStores();
    const chatId = await newChat({ scope: "all" });
    reply = (res, seen) =>
      received.length === 1 ? write(res, `<${seen.act}>{"tools":[{"find":"heat pump offer"}]}`) : write(res, /installer is 14,200/.test(seen.text) ? "It is 14,200 euros [1][2]." : "I don't know.");
    const got = await quick({ chatId, question: "How much was the offer of the installer?" });
    expect(received).toHaveLength(2);
    // The model is told how to look things up, and the same from the first call to the last.
    expect(received[0]!.system).toContain('{"find":"words"} searches their pages and rows.');
    expect(received[1]!.system).toBe(received[0]!.system);
    // The second call is sent what the first was, then the reply as the server read it, and what was found.
    expect(received[1]!.messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(received[1]!.messages[0]).toEqual(received[0]!.messages[0]);
    expect(received[1]!.messages[1]!.content).toMatch(/^<act-[0-9a-f]{12}>\{"tools":\[\{"find":"heat pump offer"\}\]\}$/);
    expect(received[1]!.messages[2]!.content.startsWith("Results of what you asked for:\n\nLookup 1 (find):\n<material-")).toBe(true);
    // A short answer is sent once it is whole, as it is kept: a number that no source has is taken out of it.
    expect(got.text).toBe("It is 14,200 euros [1].");
    expect(got.events).toEqual([{ type: "sources", sources: [{ n: 1, id: page, title: "Heat pump" }] }]);
    expect((await messagesOf(chatId))[1]).toMatchObject({ content: "It is 14,200 euros [1].", sources: [{ n: 1, id: page, title: "Heat pump" }] });
    // Each call of the model is a request of the day.
    expect((await boris.get(`${A}/info`)).json().used).toBe(2);
  });

  it("gives the rows of the days the model asks for, without a search", async () => {
    await enable();
    const made = ok(await boris.post("/api/databases", { workspaceId: await boris.personalWorkspace(), parentId: null, title: "Calendar" })).json().database as { id: string; properties: DatabaseProperty[] };
    const when = ok(await boris.post(`/api/databases/${made.id}/properties`, { name: "When", type: "date", config: {} })).json().property.id as string;
    ok(await boris.post(`/api/databases/${made.id}/rows`, { values: { [made.properties.find((p) => p.type === "title")!.id]: "Summer party", [when]: { start: "2031-07-12" } } }));
    const chatId = await newChat({ scope: "all" });
    reply = (res, seen) =>
      received.length === 1 ? write(res, `<${seen.act}>{"tools":[{"days":{"from":"2031-07-01","to":"2031-07-31"}}]}`) : write(res, /Summer party/.test(seen.text) ? "The summer party is on 12 July." : "Nothing.");
    const got = await quick({ chatId, question: "What is on in July 2031?" });
    expect(received).toHaveLength(2);
    expect(received[0]!.messages.at(-1)!.content).not.toContain("Summer party");
    expect(received[1]!.messages.at(-1)!.content).toMatch(/ from="2031-07-01" to="2031-07-31">\n[^\n]*\nR1 \| Sat 2031-07-12 \| Summer party \|/);
    expect(got.text).toBe("The summer party is on 12 July.");
    expect(got.events).toEqual([]);
    expect((await boris.get(`${A}/info`)).json().used).toBe(2);
    // As earlier versions asked for the days: it is still read.
    received = [];
    reply = (res, seen) => (received.length === 1 ? write(res, `<${seen.act}>{"look":"","from":"2031-07-01","to":"2031-07-31"}`) : write(res, /Summer party/.test(seen.text) ? "On 12 July." : "Nothing."));
    expect((await quick({ chatId, question: "And when exactly?" })).text).toBe("On 12 July.");
  });

  it("gives a chat that reads events after the text all of them at the end, in the order it knows, and none it doesn't know", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    // A change with a lookup beside it, then the answer, with a change more that isn't made: the changes of an answer are taken once.
    let milk = { changes: [{}] };
    reply = (res, seen) => {
      if (received.length % 2 === 1) return write(res, `Milk goes on the list.\n<${seen.act}>${JSON.stringify({ ...(milk = adding(list, "Milk")(seen)), tools: [{ table: "Shopping" }] })}`);
      const said = /^Change 1: made\.$/m.test(seen.text) && /\| Milk \|/.test(seen.text) ? "It holds milk now [1]." : "I can't tell.";
      const eggs = JSON.parse(JSON.stringify(milk.changes[0]).replaceAll("Milk", "Eggs")) as object;
      write(res, `${said}\n<${seen.act}>${JSON.stringify({ changes: [eggs] })}`);
    };
    const res = ok(await boris.post(`${A}/ask`, { way: "quick", tz: "Europe/Paris", chatId, question: "Add milk to the shopping list, and tell me what is on it then" }));
    const got = read(res.body);
    expect(received).toHaveLength(2);
    // The head is the one it knows, and says nothing of a newer form.
    expect(got.head).toEqual({ chat: expect.objectContaining({ id: chatId }), way: "quick", sources: [], help: [] });
    // It reads no text after the first event: all the text first, each reply in a paragraph of its own.
    expect(got.text).toBe("Milk goes on the list.\n\nIt holds milk now [1].");
    // Then that changes were written, the pages that were read, and what became of the changes: once, as they are at the end.
    const note = tIn("fr", "ai.quick.someLeft", { count: 1 });
    expect(got.events).toEqual([
      { type: "changing" },
      { type: "sources", sources: [{ n: 1, id: list.id, title: "Shopping" }] },
      { type: "changes", answer: expect.any(String), note, changes: [expect.objectContaining({ proposal: expect.objectContaining({ status: "applied", summary: "Adds Milk" }) })] },
    ]);
    expect(got.error).toBeNull();
    // Nothing of what a chat is told that follows the answer: no lookup, no text to put in place of the one sent, no time.
    for (const type of ["tools", "tool", "final", "timing", "consent"]) expect(res.body).not.toContain(`"type":"${type}"`);
    // The code of such a chat reads it as before.
    expect(chatAnswer(res.body, true)).toMatchObject({ way: "quick", text: got.text, written: true, changing: true, answer: got.events[2]!.answer, note, error: null });
    expect(chatAnswer(res.body, true)).not.toHaveProperty("activity");
    expect(await titles(list.id)).toEqual(["Milk"]);
    // What it looked up is kept all the same: the conversation shows it once the page is loaded anew.
    const kept = (await messagesOf(chatId))[1]!;
    expect(kept).toMatchObject({ content: "Milk goes on the list.\n\nIt holds milk now [1].", way: "quick", answer: got.events[2]!.answer, note, sources: [{ n: 1, id: list.id, title: "Shopping" }] });
    expect(kept.activity).toMatchObject([{ id: "l1", kind: "table", label: "Shopping", ok: true }]);
    expect(kept).not.toHaveProperty("v");
    // A chat that follows the answer is told both times what became of the changes, each when it happened.
    received = [];
    const followedIt = await followed({ chatId, question: "Add milk to the shopping list, and tell me what is on it then" });
    expect(named(followedIt.parts)).toEqual(["Milk goes on the list.", "changing", "changes", "tools", "tool", "\n\nIt holds milk now [1].", "changing", "changes", "sources", "timing"]);
    expect(followedIt.parts[2]).not.toHaveProperty("note");
    expect(followedIt.parts[7]).toMatchObject({ answer: (followedIt.parts[2] as { answer: string }).answer, note });
  });

  it("says why when the service refuses a later call, and keeps what the answer changed before it", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    const told = (seen: Seen, text: string, object: object) => `${text}\n<${seen.act}>${JSON.stringify(object)}`;
    const refuse = (res: http.ServerResponse) => {
      res.writeHead(429, { "content-type": "application/json", "retry-after": "20" });
      res.end(JSON.stringify({ error: { message: "Rate limit reached for org-123" } }));
    };
    reply = (res, seen) => (received.length === 1 ? write(res, told(seen, "", { tools: [{ table: "Shopping" }] })) : refuse(res));
    const res = ok(await boris.post(`${A}/ask`, { way: "quick", tz: "Europe/Paris", chatId, question: "What is on the shopping list?" }));
    expect(received).toHaveLength(2);
    // The answer ends with the reason, in the person's language: for an administrator with the service's own words.
    const reason = "Le service n'accepte plus de demandes pour le moment (sa limite de débit). Réessayez dans un instant. (Rate limit reached for org-123 (HTTP 429))";
    expect(res.body.endsWith(`${ERROR_MARK}${reason}`)).toBe(true);
    expect(read(res.body)).toMatchObject({ text: "", events: [], error: reason });
    // It is kept with the question, and nothing was changed.
    expect((await messagesOf(chatId))[1]).toMatchObject({ role: "assistant", content: "", error: reason });
    expect((await messagesOf(chatId))[1]).not.toHaveProperty("answer");

    // A change that was made before the refusal stays: the conversation has it, and the question counts as worked.
    received = [];
    reply = (res, seen) => (received.length === 1 ? write(res, told(seen, "Milk goes on the list.", { ...adding(list, "Milk")(seen), tools: [{ table: "Shopping" }] })) : refuse(res));
    const askId = "question-kept-0000";
    const failed = read(ok(await boris.post(`${A}/ask`, { way: "quick", tz: "Europe/Paris", chatId, askId, question: "Add milk to the shopping list, and tell me what is on it then" })).body);
    expect(failed).toMatchObject({ text: "Milk goes on the list.", error: reason, events: [{ type: "changing" }, { type: "changes", changes: [{ proposal: { status: "applied" } }] }] });
    expect(await titles(list.id)).toEqual(["Milk"]);
    expect((await messagesOf(chatId))[3]).toMatchObject({ content: "Milk goes on the list.", error: reason, way: "quick", answer: failed.events[1]!.answer });
    expect((await boris.get(`${A}/asks/${askId}`)).json()).toMatchObject({ state: "done", changed: true });
  });

  it("makes nothing at once when the reply that writes the changes is cut or its connection breaks, and nothing at all when nobody waits for its end", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    const whole = (seen: Seen) => `Milk goes on the list.\n<${seen.act}>${JSON.stringify(adding(list, "Milk")(seen))}`;
    reply = (res, seen) => write(res, whole(seen), { finish: "length" });
    // What came whole waits for a press, and the app says that there may be more.
    const kept = { events: [{ type: "changing" }, { type: "changes", changes: [{ proposal: { status: "open", waits: ["broke"] } }] }], text: "Milk goes on the list.", error: tIn("fr", "ai.quick.brokeOff", { count: 1 }) };
    expect(await quick({ messages: [{ role: "user", content: "Add milk to the shopping list" }] })).toMatchObject(kept);
    reply = (res, seen) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(chunk(whole(seen)));
      setTimeout(() => res.destroy(), 20);
    };
    expect(await quick({ messages: [{ role: "user", content: "Add milk to the shopping list" }] })).toMatchObject(kept);
    // Broken off within the first one, there is nothing to keep, and the reason is said as ever.
    reply = (res, seen) => write(res, whole(seen).slice(0, -4), { finish: "length" });
    expect(await quick({ messages: [{ role: "user", content: "Add milk to the shopping list" }] })).toMatchObject({ events: [{ type: "changing" }], text: "Milk goes on the list.", error: expect.stringContaining("coupée") });
    // Changes that can't be used are said to be none, after they were announced too.
    reply = saying("Milk goes on the list.", () => ({ changes: [{ tool: "add_database_row", arguments: { database: "D99", rows: [{ values: { x: "y" } }] } }] }));
    expect(await quick({ messages: [{ role: "user", content: "Add milk to the shopping list" }] })).toMatchObject({ events: [{ type: "changing" }], error: tIn("fr", "ai.quick.unclear") });

    // The person leaves after the first lines: the request to the service ends too.
    let ended = false;
    reply = (res, seen) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(chunk("Milk goes on the list.\nIt is the first thing on it.\n"));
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
    // Whose words it was given is known although it never ended: only the person's own.
    expect((await messagesOf(chatId))[1]).toMatchObject({ way: "quick", stopped: true, outside: false });
  });

  it("keeps the thirteen changes that came whole of a reply that broke off in the fourteenth, and goes on from them", async () => {
    await enable();
    await atOnce();
    const chatId = await newChat({ scope: "all" });
    const pagesOf = (seen: Seen, from: number, to: number) => ({
      changes: Array.from({ length: to - from }, (_, i) => ({ tool: "create_page", arguments: { in: / ref="(S\d)"/.exec(seen.text)![1], title: `Room ${from + i + 1}`, markdown: '- "Towels", and a {bed}' }, summary: "" })),
    });
    reply = (res, seen) => {
      const whole = `The pages for the rooms.\n<${seen.act}>${JSON.stringify(pagesOf(seen, 0, 20))}`;
      write(res, whole.slice(0, whole.indexOf('"Room 14"') + 30), { finish: "length", size: 200 });
    };
    const got = await followed({ chatId, askId: "question-rooms-01", question: "Make a page for each of the twenty rooms" });
    const said = `The pages for the rooms.\n\n${tIn("fr", "ai.quick.brokeOff", { count: 13 })}`;
    expect([got.text, got.error, got.events.map((event) => event.type).filter((type) => type !== "changing")]).toEqual([said, null, ["changes", "timing"]]);
    const { changes, answer } = got.events.find((event) => event.type === "changes") as { changes: AiProposalPreview[]; answer: string };
    // Never made at once, although they are few and nobody else is concerned.
    expect(changes.map((c) => [c.proposal.status, c.proposal.waits.includes("broke"), (c.changes[0] as { title: string }).title])).toEqual(Array.from({ length: 13 }, (_, i) => ["open", true, `Room ${i + 1}`]));
    // How far the list is, was said on the way, and nothing of what it holds.
    const counts = got.events.filter((event) => event.type === "changing").map((event) => event.count as number | undefined);
    expect([counts[0], counts.at(-1), counts.slice(1).every((n, i, all) => n! > (all[i - 1] ?? 1))]).toEqual([undefined, 13, true]);
    expect((await messagesOf(chatId))[1]).toMatchObject({ content: said, answer });
    expect((await messagesOf(chatId))[1]).not.toHaveProperty("error");
    // The next message says so to the model, which writes the rest alone.
    reply = (res, seen) => write(res, `The other seven.\n<${seen.act}>${JSON.stringify(pagesOf(seen, 13, 20))}`);
    const rest = await followed({ chatId, askId: "question-rooms-02", question: "And the rest" });
    const given = received.at(-1)!.messages.at(-1)!.content;
    expect(given).toContain("Of the changes in your last answer not all were kept: the reply broke off while you wrote them, so that more may be missing. When they ask for the rest, write what is still missing, and nothing of the others once more.");
    expect(given.match(/^C\d+: a new page: "Room \d+"/gm)).toHaveLength(13);
    expect(rest.events.find((event) => event.type === "changes")!.changes).toHaveLength(7);
  });

  it("asks once more, by itself, when the connection breaks before a word came, and says why when it breaks again", async () => {
    await enable();
    const chatId = await newChat({ scope: "all" });
    const breaks = { before: (res: http.ServerResponse) => void res.destroy(), after: (res: http.ServerResponse) => (res.writeHead(200, { "content-type": "text/event-stream" }), res.write(": hello\n\n"), void setTimeout(() => res.destroy(), 20)) };
    for (const [where, broken] of Object.entries(breaks)) {
      received = [];
      reply = (res) => (received.length === 1 ? broken(res) : write(res, "Nothing is planned."));
      const got = await followed({ chatId, question: `What is on ${where}?` });
      expect([got.text, got.error, received.length], where).toEqual(["Nothing is planned.", null, 2]);
      // The same is asked, and once the service had begun, a line more: as after an empty reply.
      const [first, second] = received.map(({ messages }) => messages.at(-1)!.content);
      expect(second!.replace(first!, ""), where).toBe(where === "before" ? "" : "\n\n(From the app: your last reply was empty. Answer now, or look up what is still missing.)");
      received = [];
      reply = (res) => broken(res);
      const lost = await boris.post(`${A}/ask`, { way: "quick", v: 2, askId: `question-lost-${where}`, tz: "Europe/Paris", chatId, question: "And later?" });
      expect([lost.statusCode, received.length], where).toEqual([where === "before" ? 502 : 200, 2]);
      expect((await messagesOf(chatId)).at(-1), where).toMatchObject({ content: "", error: expect.stringContaining("injoignable") });
    }
    // "Try again" means something: the question is there, with what became of it.
    reply = saying("Nothing later either.");
    await followed({ chatId, question: "Try again" });
    expect(received.at(-1)!.messages.slice(-3, -1)).toEqual([{ role: "user", content: "And later?" }, { role: "assistant", content: "(No answer came to this.)" }]);
  });

  it("says beside the changes how many of them were left out, keeps that, and says it again", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    const note = tIn("fr", "ai.quick.someLeft", { count: 1 });
    // One change that can be used, and one for a database that isn't listed.
    const told = (seen: Seen) => ({ changes: [...adding(list, "Milk")(seen).changes, { tool: "add_database_row", arguments: { database: "D99", rows: [{ values: { x: "Bread" } }] } }] });
    reply = saying("Milk and bread go on the list.", told);
    for (const [n, body] of [{ chatId, question: "Add milk and bread to the shopping list" }, { messages: [{ role: "user", content: "Add milk and bread to the shopping list" }] }].entries()) {
      const askId = `question-left-${n}-0000`;
      const got = await quick({ ...body, askId });
      // No error: the answer stands, and is given again in the turns after it.
      expect(got).toMatchObject({ text: "Milk and bread go on the list.", error: null, events: [{ type: "changing" }, { type: "changes", note, changes: [{ proposal: { status: "applied" } }] }] });
      const again = await quick({ ...body, askId });
      expect(again.head).toMatchObject({ again: true });
      expect(again.events).toMatchObject([{ type: "changes", answer: got.events[1]!.answer, note }]);
      expect((await boris.get(`${A}/asks/${askId}`)).json().message).toMatchObject({ content: "Milk and bread go on the list.", answer: got.events[1]!.answer, note });
    }
    expect(await titles(list.id)).toEqual(["Milk", "Milk"]);
    const [, answered] = await messagesOf(chatId);
    expect(answered).toMatchObject({ role: "assistant", content: "Milk and bread go on the list.", way: "quick", note });
    expect(answered).not.toHaveProperty("error");
    // An answer of which all could be used has none.
    reply = saying("Eggs go on the list.", adding(list, "Eggs"));
    expect((await quick({ chatId, question: "Add eggs to the shopping list" })).events[1]).not.toHaveProperty("note");
    expect((await messagesOf(chatId))[3]).not.toHaveProperty("note");
    reply = saying("Fine.");
    await quick({ chatId, question: "Thanks" });
    expect(received.at(-1)!.messages.map((m) => m.content).slice(0, -1)).toEqual(["Add milk and bread to the shopping list", "Milk and bread go on the list.", "Add eggs to the shopping list", "Eggs go on the list."]);
  });

  it("takes an undo that the model wrote after its changes for what it is: no error, and no change beside it", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    reply = saying("Milk goes on the list.", adding(list, "Milk"));
    const added = await quick({ chatId, question: "Add milk to the shopping list" });
    // The changes come first in what it writes, so they are announced before the undo is read.
    reply = saying("Oat milk goes on the list instead.", (seen) => ({ ...adding(list, "Oat milk")(seen), undo: true }));
    const got = await quick({ chatId, question: "No, make it oat milk" });
    const note = `${tIn("fr", "ai.quick.undone")} ${tIn("fr", "ai.quick.newNotMade")}`;
    expect(got).toMatchObject({ text: "Oat milk goes on the list instead.", error: null });
    expect(got.events).toMatchObject([{ type: "changing" }, { type: "undone", answer: added.events[1]!.answer, left: [], note }]);
    expect(await titles(list.id)).toEqual([]);
    const answered = (await messagesOf(chatId))[3]!;
    expect(answered).toMatchObject({ role: "assistant", content: "Oat milk goes on the list instead.", way: "quick", note });
    expect(answered).not.toHaveProperty("error");
    // Written the other way round, nothing was announced: the same words end the text.
    reply = saying("Milk goes on the list.", adding(list, "Milk"));
    await quick({ chatId, question: "Add milk to the shopping list" });
    reply = saying("Oat milk goes on the list instead.", (seen) => ({ undo: true, ...adding(list, "Oat milk")(seen) }));
    const other = await quick({ chatId, question: "No, make it oat milk" });
    expect(other).toMatchObject({ text: `Oat milk goes on the list instead.\n\n${note}`, error: null });
    expect(other.events).toMatchObject([{ type: "undone" }]);
    expect(other.events[0]).not.toHaveProperty("note");
    expect(await titles(list.id)).toEqual([]);
    // With nothing to undo, nothing came of what was announced: that is an error, as before.
    reply = saying("Oat milk goes on the list instead.", (seen) => ({ ...adding(list, "Oat milk")(seen), undo: true }));
    const none = await quick({ messages: [{ role: "user", content: "No, make it oat milk" }] });
    expect(none).toMatchObject({ events: [{ type: "changing" }], error: `${tIn("fr", "ai.quick.nothingToUndo")} ${tIn("fr", "ai.quick.newNotMade")}` });
  });

  it("neither shows nor makes changes that the model wrote without the mark of the request, and says so", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    reply = (res, seen) => write(res, `Milk goes on the list.\n\`\`\`json\n${JSON.stringify(adding(list, "Milk")(seen))}\n\`\`\``);
    const got = await quick({ messages: [{ role: "user", content: "Add milk to the shopping list" }] });
    expect(got).toEqual({ head: expect.any(Object), text: `Milk goes on the list.\n\n${tIn("fr", "ai.quick.unclear")}`, events: [], error: null });
    expect(await titles(list.id)).toEqual([]);
  });

  it("sends less to a model on a machine nearby, not to a service on the internet reached through a typed address", async () => {
    const small = (provider: string, address = "") => isSmallModel(provider, address, isPrivateAddress) as boolean;
    // The services of the internet that are set up with their address get as much as the others.
    for (const address of ["https://api.deepseek.com/v1", "https://openrouter.ai/api/v1", "https://api.groq.com/openai/v1", "https://8.8.8.8/v1", "https://[2001:4860:4860::8888]/v1"]) {
      expect(small("openai", address), address).toBe(false);
    }
    for (const provider of ["anthropic", "openai", "mistral"]) expect(small(provider), provider).toBe(false);
    // Ollama, and a typed address that this machine or the local network answers at, as far as its name tells.
    expect(small("ollama")).toBe(true);
    expect(small("ollama", "https://ollama.example.org")).toBe(true);
    const near = ["http://192.168.1.20:1234/v1", "http://127.0.0.1:8080/v1", "http://10.0.0.7/v1", "http://[::1]:1234/v1", "http://[fd12:3456::7]/v1", "http://localhost:1234/v1"];
    for (const address of [...near, "http://nas:8080/v1", "http://nas.local/v1", "http://models.lan:1234/v1", "https://llm.home.arpa/v1", "http://NAS.Local./v1"]) {
      expect(small("openai", address), address).toBe(true);
    }
    // The machine that runs Docker, as the docs name it for a model beside the container, and a name that a home router gives.
    for (const address of ["http://host.docker.internal:1234/v1", "http://models.internal/v1", "http://nas.fritz.box:8080/v1"]) expect(small("openai", address), address).toBe(true);
    // A name that only looks like one of those is a service like any other; an address that can't be read tells nothing.
    for (const address of ["https://api.local.example.org/v1", "https://lan.example.org/v1", "not an address"]) expect(small("openai", address), address).toBe(false);
    for (const address of ["https://api.internal.example.org/v1", "https://fritz.box.example.org/v1"]) expect(small("openai", address), address).toBe(false);

    // The stand-in for the model is on this machine: of a long page, a quick answer gives it the first 4,000 characters.
    await enable();
    const page = await boris.createPage(await boris.personalWorkspace(), "Trip");
    await quick({ pageId: page, title: "Trip", text: "x".repeat(6_000), messages: [{ role: "user", content: "When do we leave?" }] }, "/chat");
    expect(received[0]!.messages.at(-1)!.content.match(/x+/g)!.sort((a, b) => b.length - a.length)[0]!.length).toBeLessThanOrEqual(4_000);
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

  it("gives a row it adds at once the day where the person is", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    const { property } = ok(await boris.post(`/api/databases/${list.id}/properties`, { name: "Since", type: "date", config: { default: { kind: "today", plusDays: 0 } } })).json();
    reply = saying("Milk goes on the list.", adding(list, "Milk"));
    // In one of the two it is another day than here, at any time.
    const tz = new Date().getUTCHours() < 12 ? "Etc/GMT+12" : "Etc/GMT-14";
    expect((await quick({ tz, messages: [{ role: "user", content: "Add milk to the shopping list" }] })).events[1]!.changes[0].proposal.status).toBe("applied");
    const [row] = ok(await boris.get(`/api/databases/${list.id}`)).json().database.rows;
    expect(row.values[property.id].start).toBe(dayIn(new Date(), tz));
    expect(row.values[property.id].start).not.toBe(new Date().toISOString().slice(0, 10));
  });

  it("tells the model what waits as it is there already right after that answer, and not once another one came", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    ok(await boris.post(`/api/databases/${list.id}/rows`, { title: "Milk" }));
    const milk = (seen: Seen) => ({ changes: [{ tool: "add_database_row", arguments: { database: seen.ref("Shopping"), rows: [{ values: { [list.name]: "Milk" } }] }, summary: "Adds milk" }] });
    const told = () => received.at(-1)!.messages.at(-1)!.content.includes("The last answer didn't add these rows");
    const chatId = await newChat({ scope: "all" });
    reply = saying("Milk goes on the list.", milk);
    const asked = await quick({ chatId, question: "Add milk to the shopping list" });
    const { answer } = asked.events[1]!;
    reply = saying("Nothing is on tomorrow. Shall I list Friday too?");
    await quick({ chatId, question: "What is on tomorrow?" });
    expect(told()).toBe(true);
    await quick({ chatId, question: "Yes, please" });
    expect(told()).toBe(false);
    // Where conversations aren't kept, the browser says it.
    const messages = [{ role: "user", content: "Add milk" }, { role: "assistant", content: "Milk goes on the list." }, { role: "user", content: "Add it anyway" }];
    await quick({ messages, lastAnswer: answer, newestAnswer: answer });
    expect(told()).toBe(true);
    await quick({ messages, lastAnswer: answer });
    expect(told()).toBe(false);
  });

  it("puts on a new card only what no open one of the conversation holds, kept or not, and says so where nothing is left", async () => {
    await enable();
    const list = await shopping();
    const rows = (...names: string[]) => (seen: Seen) => ({ changes: [{ tool: "add_database_row", arguments: { database: seen.ref("Shopping"), rows: names.map((title) => ({ values: { [list.name]: title } })) }, summary: "Adds them" }] });
    const added = (got: Read) => (got.events.find((event) => event.type === "changes")?.changes as AiProposalPreview[] | undefined)?.flatMap((one) => one.changes.flatMap((row) => (row.kind === "row" ? row.cells.map((cell) => cell.proposed) : [])));
    const waits = (count: number, items: string) => tIn("fr", "ai.quick.waiting", { count, items });
    const chatId = await newChat({ scope: "all" });
    reply = saying("Bread and tomatoes go on the list.", rows("Bread", "Tomatoes"));
    expect(added(await quick({ chatId, question: "Put bread and tomatoes on the shopping list" }))).toEqual(["Bread", "Tomatoes"]);
    reply = saying("Cheese goes on the list, too.", rows("Bread", "Tomatoes", "Cheese"));
    const second = await quick({ chatId, question: "And cheese, too" });
    expect([added(second), second.events.at(-1)!.note]).toEqual([["Cheese"], waits(2, "Bread, Tomatoes")]);
    expect(received.at(-1)!.messages.at(-1)!.content).toContain('C1: new rows: "Bread", "Tomatoes" in "Shopping"');
    // Of the first card only a part is named: a word would add more than that.
    reply = saying("Bread and cheese go on the list.", rows("Bread", "Cheese"));
    const part = await followed({ chatId, question: "Bread and cheese, please" });
    expect([named(part.parts), part.text]).toEqual([["Bread and cheese go on the list.", "changing", "unsaid", waits(2, "Bread, Cheese"), "final", "timing"], waits(2, "Bread, Cheese")]);
    expect((await messagesOf(chatId)).at(-1)).not.toHaveProperty("speaksOf");
    reply = saying("All three go on the list.", rows("Bread", "Tomatoes", "Cheese"));
    const third = await followed({ chatId, question: "Bread, tomatoes and cheese, please" });
    const all = waits(3, "Bread, Tomatoes, Cheese");
    expect([named(third.parts), third.error, third.text]).toEqual([["All three go on the list.", "changing", "unsaid", all, "final", "speaksOf", "timing"], null, all]);
    // Whole, for the chat: it waits for no card.
    expect(third.shown).toMatchObject({ whole: true, error: null, text: third.text });
    expect(third.shown).not.toHaveProperty("changing");
    const kept = (await messagesOf(chatId)).at(-1)!;
    expect(kept.content).toBe(third.text);
    expect(kept).not.toHaveProperty("answer");
    // "Apply it" is about these cards, so the message keeps which they are: of both answers.
    const cards = (await messagesOf(chatId)).flatMap((m) => (typeof m.answer === "string" ? [m.answer] : []));
    expect((kept.speaksOf as { answer: string }[]).map((one) => one.answer)).toEqual(cards);
    expect(third.shown.speaksOf).toEqual(kept.speaksOf);
    // Where conversations aren't kept, by the last answer that the browser names.
    const messages = (question: string) => [{ role: "user", content: "Hello" }, { role: "assistant", content: "Hello!" }, { role: "user", content: question }];
    reply = saying("Bread goes on the list.", rows("Bread"));
    const one = await quick({ messages: messages("Put bread on the shopping list") });
    expect(added(one)).toEqual(["Bread"]);
    reply = saying("Rice goes on the list, too.", rows("Bread", "Rice"));
    expect(added(await quick({ messages: messages("And rice"), lastAnswer: one.events.at(-1)!.answer }))).toEqual(["Rice"]);
  });

  it("keeps and shows only what the app says where nothing came of the changes, and the words where a part was made", async () => {
    await enable();
    const list = ok(await boris.post("/api/databases", { workspaceId: await boris.personalWorkspace(), parentId: null, title: "Einkaufsliste" })).json().database as { id: string };
    ok(await boris.post(`/api/databases/${list.id}/properties`, { name: "Gekauft", type: "checkbox" }));
    ok(await boris.post(`/api/databases/${list.id}/rows`, { title: "Äpfel" }));
    const tick = (seen: Seen) => ({ changes: [{ tool: "update_database_row", arguments: { row: seen.ref("Äpfel"), values: { Gekauft: true } }, summary: "Hakt ab" }] });
    const waits = tIn("fr", "ai.quick.waiting", { count: 1, items: "Äpfel" });
    const words = "Ich hake „Äpfel“ auf der Einkaufsliste ab – die Karte von vorhin kannst du dafür wegklicken.";
    const chatId = await newChat({ scope: "all" });
    reply = saying("Ich hake „Äpfel“ auf der Einkaufsliste ab.", tick);
    const one = await followed({ chatId, question: "Hak Äpfel auf der Einkaufsliste ab." });
    expect([named(one.parts), one.events[0]]).toEqual([["Ich hake „Äpfel“ auf der Einkaufsliste ab.", "changing", "changes", "timing"], { type: "changing" }]);
    reply = saying(words, tick);
    const two = await followed({ chatId, question: "Hak Äpfel ab." });
    expect([named(two.parts), two.events[0]]).toEqual([[words, "changing", "unsaid", waits, "final", "speaksOf", "timing"], { type: "changing", unsure: true }]);
    expect([two.shown.text, two.shown.whole, (await messagesOf(chatId)).at(-1)!.content]).toEqual([waits, true, waits]);
    // It goes on after a lookup: the text that follows stands without the words, too.
    received = [];
    reply = (res, seen) => (received.length === 1 ? write(res, `${words}\n<${seen.act}>${JSON.stringify({ ...tick(seen), tools: [{ table: "Einkaufsliste" }] })}`) : write(res, "Auf der Liste stehen die Äpfel."));
    const three = await followed({ chatId, question: "Hak Äpfel ab, und lies mir die Liste vor" });
    expect(named(three.parts)).toEqual([words, "changing", "unsaid", "tools", "tool", `Auf der Liste stehen die Äpfel.\n\n${waits}`, "final", "sources", "speaksOf", "timing"]);
    expect([three.shown.text, (await messagesOf(chatId)).at(-1)!.content]).toEqual(Array(2).fill(`Auf der Liste stehen die Äpfel.\n\n${waits}`));
    // A chat from before the update has the app's words as its error, and keeps none of the model's.
    reply = saying(words, tick);
    expect(await quick({ chatId, question: "Hak Äpfel ab." })).toMatchObject({ error: waits, events: [{ type: "changing" }] });
    expect((await messagesOf(chatId)).at(-1)).toMatchObject({ content: "", error: waits });

    // Two reminders, one of them set already: the new one is made, and the words are about it.
    const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    const reminder = (text: string, n: number) => ({ tool: "add_reminder", arguments: { text, at: `${day(n)}T08:00` }, summary: "Erinnert" });
    const other = await newChat({ scope: "all" });
    reply = saying("Ich erinnere dich.", () => ({ changes: [reminder("Anruf beim Installateur", 2)] }));
    await followed({ chatId: other, question: "Erinnere mich morgen um 8 Uhr an den Anruf beim Installateur." });
    reply = saying("Ich erinnere dich an beides.", () => ({ changes: [reminder("Anruf beim Installateur", 2), reminder("Müll", 4)] }));
    const both = await followed({ chatId: other, question: "Und am Freitag an den Müll." });
    expect(both.events[1]).toEqual({ type: "changing", count: 2 });
    expect([both.text, both.events[2]!.note, (await messagesOf(other)).at(-1)!.content]).toEqual(["Ich erinnere dich an beides.", tIn("fr", "ai.quick.set", { count: 1, items: "Anruf beim Installateur" }), "Ich erinnere dich an beides."]);
    const texts = ((await boris.get("/api/reminders")).json().reminders as { text: string }[]).map((r) => r.text);
    expect(texts).toEqual(["Anruf beim Installateur", "Müll"]);
    expect(received.at(-1)!.messages.at(-1)!.content).toContain(`08:00: "Anruf beim Installateur"`);
  });

  it("knows the reminder it has set when it is asked for it, and cites its note", async () => {
    await enable();
    const chatId = await newChat({ scope: "all" });
    const day = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    reply = saying("I'll remind you.", () => ({ changes: [{ tool: "add_reminder", arguments: { text: "Call the plumber", at: `${day}T08:00` }, summary: "Reminds" }] }));
    const set = await quick({ chatId, question: "Remind me in two days at 8 to call the plumber" });
    expect(set.events.at(-1)!.changes[0].proposal.status).toBe("applied");
    received = [];
    reply = (res, seen) => write(res, /\[1\] \w{3} [\d-]+ 08:00 \| Call the plumber/.test(seen.text) ? "To call the plumber [1]." : "I can't see your reminders.");
    const got = await followed({ chatId, question: "What did I want to be reminded of?" });
    expect([got.text, received.length]).toEqual(["To call the plumber [1].", 1]);
    expect(got.events.find((event) => event.type === "sources")!.sources).toEqual([{ n: 1, id: set.events.at(-1)!.changes[0].proposal.appliedRef, title: "Call the plumber", cited: true }]);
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
    // Changes that a model writes all the same aren't announced, as none can follow.
    reply = saying("No.", () => ({ changes: [{ tool: "create_page", arguments: { in: "S1", title: "x" } }] }));
    const refused = await quick({ messages: [{ role: "user", content: "Add a page" }] });
    expect(refused).toMatchObject({ text: "No.", events: [] });
    expect(refused.error).toBeFalsy();
  });

  it("refuses one made with an API token, as a run is", async () => {
    await enable();
    const { token } = ok(await boris.post("/api/tokens", { name: "Script", workspaceIds: [await boris.personalWorkspace()], readOnly: false, expiresInDays: null })).json();
    const res = await app.inject({ method: "POST", url: `${A}/ask`, headers: { authorization: `Bearer ${token}` }, payload: { way: "quick", messages: [{ role: "user", content: "Hello" }] } });
    expect(res.statusCode).toBe(403);
    expect(received).toHaveLength(0);
  });
});

describe("AI assistant: an answer that looks things up", () => {
  it("stops looking things up when the person leaves, and keeps what it had changed by then", async () => {
    await enable({ embeddings: "openai" });
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    const hold = held("oat milk");
    reply = (res, seen) => write(res, `Milk goes on the list.\n<${seen.act}>${JSON.stringify({ ...adding(list, "Milk")(seen), tools: [{ find: "oat milk" }] })}`);
    await app.listen({ port: 0, host: "127.0.0.1" });
    const askId = "question-left-0000";
    const req = http.request(`http://127.0.0.1:${(app.server.address() as AddressInfo).port}${A}/ask`, { method: "POST", headers: { cookie: boris.cookie, "content-type": "application/json" } }, (res) => {
      res.on("data", () => {});
      res.on("error", () => {});
    });
    req.on("error", () => {});
    req.end(JSON.stringify({ way: "quick", tz: "Europe/Paris", chatId, askId, question: "Add milk to the shopping list, and tell me whether oat milk is on it" }));
    // The change is made before anything is looked up; the lookup then waits for the search.
    await waitFor(() => hold.asked > 0);
    expect(await titles(list.id)).toEqual(["Milk"]);
    req.destroy();
    // The search ends with the answer, and the model isn't asked again.
    await waitFor(() => hold.closed > 0);
    await waitFor(async () => (await messagesOf(chatId)).length === 2);
    expect(received).toHaveLength(1);
    // The message says what the answer changed, and the question counts as worked: asked again, it changes nothing twice.
    const kept = (await messagesOf(chatId))[1]!;
    expect(kept).toMatchObject({ role: "assistant", content: "Milk goes on the list.", way: "quick", stopped: true, answer: expect.any(String) });
    expect((await boris.get(`${A}/asks/${askId}`)).json()).toMatchObject({ state: "done", changed: true, message: { answer: kept.answer } });
    expect((await boris.get(`${A}/chats/${chatId}`)).json().chat.busy).toBe(false);
    expect(await titles(list.id)).toEqual(["Milk"]);
  });

  it("shows the few words before a lookup as a passing note, not as a part of the answer", async () => {
    await enable();
    const list = await shopping();
    ok(await boris.post(`/api/databases/${list.id}/rows`, { title: "Milk" }));
    const chatId = await newChat({ scope: "all" });
    reply = (res, seen) => (received.length === 1 ? write(res, `Let me look at the list.\n<${seen.act}>{"tools":[{"table":"Shopping"}]}`) : write(res, "Milk is on it [1]."));
    const got = await quick({ chatId, question: "What is on the shopping list?" });
    expect(got).toMatchObject({ text: "Milk is on it [1].", error: null });
    // The model is given its own words again, and is told that nobody read them as the answer.
    expect(received[1]!.messages.at(-2)!.content).toMatch(/^Let me look at the list\.\n<act-[0-9a-f]{12}>\{"tools"/);
    expect(received[1]!.messages.at(-1)!.content).toContain("What you wrote before looking up was shown only as a passing note: write the whole answer now.");
    expect((await messagesOf(chatId))[1]).toMatchObject({ content: "Milk is on it [1]." });
  });

  it("takes a text that is long, or goes over a line, for the answer itself, and goes on with it after what was looked up", async () => {
    await enable();
    await shopping();
    const chatId = await newChat({ scope: "all" });
    const long = `The list is a database: ${"each row is a thing to buy, with how much of it. ".repeat(4)}`.trim();
    expect(long.length).toBeGreaterThan(160);
    reply = (res, seen) => (received.length === 1 ? write(res, `${long}\n<${seen.act}>{"tools":[{"table":"Shopping"}]}`) : write(res, "Nothing is on it yet."));
    const got = await quick({ chatId, question: "How does the shopping list work, and what is on it?" });
    expect(got).toMatchObject({ text: `${long}\n\nNothing is on it yet.`, error: null });
    expect(received[1]!.messages.at(-1)!.content).not.toContain("passing note");
    expect((await messagesOf(chatId))[1]).toMatchObject({ content: `${long}\n\nNothing is on it yet.` });
    // Two short lines are an answer too.
    received = [];
    reply = (res, seen) => (received.length === 1 ? write(res, `It is a database.\nI will read it.\n<${seen.act}>{"tools":[{"table":"Shopping"}]}`) : write(res, "Nothing is on it yet."));
    expect((await quick({ chatId, question: "And what is on it now?" })).text).toBe("It is a database.\nI will read it.\n\nNothing is on it yet.");
  });

  it("refuses a question that is too long, whoever asks it and however, and cuts none", async () => {
    await enable();
    const page = await boris.createPage(await boris.personalWorkspace(), "Hall");
    const [chatId, onPage] = [await newChat({ scope: "all" }), await newChat({ scope: "page", pageId: page })];
    const long = `${"word ".repeat(1_600)}end`;
    const messages = [{ role: "user", content: long }];
    const said = "Une question ne peut pas dépasser 8 000 caractères. Raccourcissez-la ou envoyez-la en plusieurs fois.";
    for (const way of [{ way: "quick" }, {}])
      for (const [path, body] of [["/ask", { chatId, question: long }], ["/ask", { messages }], ["/chat", { chatId: onPage, question: long }], ["/chat", { pageId: page, title: "Hall", text: "Oak.", messages }], ["/runs", { chatId, question: long }]] as const) {
        const res = await boris.post(`${A}${path}`, { ...way, ...body });
        expect([path, res.statusCode, res.json().error, res.json().message.replace(/\s/g, " ")]).toEqual([path, 400, "too_long", said]);
      }
    const passage = await boris.post(`${A}/run`, { action: "ask", pageId: page, text: "Oak.", question: "why ".repeat(501) });
    expect([passage.statusCode, passage.json().error]).toEqual([400, "too_long"]);
    // Nothing was kept, counted or asked of the model.
    expect([await messagesOf(chatId), await messagesOf(onPage), received]).toEqual([[], [], []]);
    expect((await boris.get(`${A}/info`)).json().used).toBe(0);
    // An earlier message may be longer: of the conversation, the model is given what there is room for.
    ok(await boris.post(`${A}/ask`, { way: "quick", messages: [{ role: "user", content: "Tell me of the hall." }, { role: "assistant", content: long }, { role: "user", content: "x".repeat(8_000) }] }));
    expect(received).toHaveLength(1);
  });

  it("asks the model as often as the effort allows, at the effort of the conversation, or fast for a spoken question", async () => {
    await enable({ effortStyle: "openai", effortChat: "medium", effortMax: "max", allowGuests: true });
    await shopping();
    // A model that wants something else looked up for as long as it is let.
    reply = (res, seen) => (seen.text.endsWith("Answer now with what you have.") ? write(res, "So it is.") : write(res, `<${seen.act}>{"tools":[{"find":"thing ${received.length}"}]}`));
    /** How often the model was asked for one answer, and at which effort. */
    const asked = async (body: object, client = boris) => {
      received = [];
      const chatId = await newChat({ scope: "all", ...("effort" in body ? { effort: body.effort } : {}) }, client);
      const said = Object.fromEntries(Object.entries(body).filter(([key]) => key !== "effort"));
      const got = await quick({ chatId, question: "What is on the list?", ...said }, "/ask", client);
      expect(got).toMatchObject({ text: "So it is.", error: null });
      return [received.length, ...new Set(received.map((call) => call.body.reasoning_effort))];
    };
    // The administrators' effort for the chat, and the rounds of the middle, where nothing was chosen.
    expect(await asked({})).toEqual([5, "medium"]);
    // What the person chose for the conversation: fewer rounds when it is to be fast, more when thorough.
    expect(await asked({ effort: "fast" })).toEqual([3, "low"]);
    expect(await asked({ effort: "thorough" })).toEqual([8, "high"]);
    expect(await asked({ effort: "max" })).toEqual([8, "high"]);
    // Who speaks waits for the answer: fast, unless they chose otherwise in this very conversation. The effort alone says nothing of that,
    // as the browser takes the one chosen last over into each new conversation.
    expect(await asked({ spoken: true })).toEqual([3, "low"]);
    expect(await asked({ spoken: true, effort: "thorough" })).toEqual([3, "low"]);
    expect(await asked({ spoken: true, effort: "thorough", effortChosen: "yes" })).toEqual([3, "low"]);
    expect(await asked({ spoken: true, effort: "thorough", effortChosen: true })).toEqual([8, "high"]);
    expect(await asked({ spoken: true, effortChosen: true })).toEqual([3, "low"]);
    expect(await asked({ effort: "thorough", effortChosen: false })).toEqual([8, "high"]);
    // Or the conversation keeps that it was chosen there, for a request that says nothing of it.
    const chosen = await newChat({ scope: "all" });
    ok(await boris.patch(`${A}/chats/${chosen}`, { effort: "thorough" }));
    received = [];
    await quick({ chatId: chosen, question: "What is on the list?", spoken: true });
    expect([received.length, received[0]!.body.reasoning_effort]).toEqual([8, "high"]);
    // A guest makes no choice.
    const page = await boris.createPage(await boris.personalWorkspace(), "Shared");
    const invited = ok(await boris.post(`/api/pages/${page}/guests`, { email: "gina@example.org", role: "viewer" })).json().url.split("/invite/")[1];
    const gina = new Client(app);
    ok(await gina.post(`/api/invitations/${invited}/accept`, { name: "Gina", email: "gina@example.org", password: "gina-password", locale: "fr" }));
    received = [];
    reply = (res, seen) => (seen.text.endsWith("Answer now with what you have.") ? write(res, "So it is.") : write(res, `<${seen.act}>{"tools":[{"read":"P1"}]}`));
    const answer = await quick({ pageId: page, title: "Shared", text: "Nothing yet.", effort: "thorough", messages: [{ role: "user", content: "What does it say?" }] }, "/chat", gina);
    expect(answer.text).toBe("So it is.");
    expect([received.length, ...new Set(received.map((call) => call.body.reasoning_effort))]).toEqual([5, "medium"]);
  });

  it("asks the model once more by itself when its reply is empty, typed or spoken, and counts both calls", async () => {
    await enable();
    const list = await shopping();
    const used = async () => (await boris.get(`${A}/info`)).json().used as number;
    // As a service answers that only thought: a stream with an end and no text.
    const nothing = (res: http.ServerResponse) => write(res, "");
    for (const more of [{}, { spoken: true }, { v: 2, askId: "empty-reply-1" }]) {
      received = [];
      const before = await used();
      reply = (res) => (received.length === 1 ? nothing(res) : write(res, "Nothing is planned."));
      const raw = ok(await boris.post(`${A}/ask`, { way: "quick", tz: "Europe/Paris", ...more, messages: [{ role: "user", content: "What is on tomorrow?" }] })).body;
      expect(follow(raw), JSON.stringify(more)).toMatchObject({ text: "Nothing is planned.", error: null });
      expect([received.length, (await used()) - before]).toEqual([2, 2]);
      // The same as before, with a line of the app's behind it: a message without a text is sent to no service.
      const [first, second] = received.map((call) => call.messages);
      expect(second).toEqual([...first!.slice(0, -1), { role: "user", content: `${first!.at(-1)!.content}\n\n(From the app: your last reply was empty. Answer now, or look up what is still missing.)` }]);
      expect(received[1]!.system).toBe(received[0]!.system);
    }
    // Empty once more, it ends as before: with the error that says so, after two calls.
    received = [];
    reply = nothing;
    expect((await quick({ messages: [{ role: "user", content: "What is on tomorrow?" }] })).error).toMatch(/réponse/);
    expect(received).toHaveLength(2);
    // After a lookup, too, and what the answer changes then is made once.
    received = [];
    reply = (res, seen) => {
      if (received.length === 1) return write(res, `<${seen.act}>{"tools":[{"table":"Shopping"}]}`);
      return received.length === 2 ? nothing(res) : saying("Milk goes on the list.", (now) => adding(list, "Milk")({ ...now, ref: () => "D1" }))(res, seen);
    };
    expect(await quick({ messages: [{ role: "user", content: "Add milk to the shopping list" }] })).toMatchObject({ text: "Milk goes on the list.", error: null, events: expect.arrayContaining([expect.objectContaining({ type: "changes" })]) });
    expect(received).toHaveLength(3);
  });

  it("counts each later call of the model as a request of the day, unless the service didn't take it, and never breaks an answer off for it", async () => {
    await enable({ dailyLimit: 2 });
    await shopping();
    const used = async () => (await boris.get(`${A}/info`)).json().used as number;
    const lookups = (seen: Seen) => `<${seen.act}>{"tools":[{"find":"thing ${received.length}"}]}`;
    // Three calls for one answer: the day's two requests are passed, and the answer is finished all the same.
    reply = (res, seen) => (received.length < 3 ? write(res, lookups(seen)) : write(res, "So it is."));
    expect(await quick({ messages: [{ role: "user", content: "What is on the list?" }] })).toMatchObject({ text: "So it is.", error: null });
    expect([received.length, await used()]).toEqual([3, 3]);
    // The next question is one too many.
    expect((await boris.post(`${A}/ask`, { way: "quick", messages: [{ role: "user", content: "And tomorrow?" }] })).statusCode).toBe(429);
    expect(received).toHaveLength(3);

    // A later call that the service refuses isn't counted: the first one is.
    await enable({ dailyLimit: 0 });
    received = [];
    reply = (res, seen) => {
      if (received.length === 1) return write(res, lookups(seen));
      res.writeHead(429, { "content-type": "application/json", "retry-after": "20" });
      res.end(JSON.stringify({ error: { message: "Rate limit reached" } }));
    };
    const before = await used();
    expect((await quick({ messages: [{ role: "user", content: "What is on the list?" }] })).error).toBeTruthy();
    expect([received.length, (await used()) - before]).toEqual([2, 1]);
    // One that is too long for the service is asked once more, with half of what was found: of the two, the one that was taken counts.
    const page = await boris.createPage(await boris.personalWorkspace(), "Heat pump");
    ok(await boris.post(`/api/pages/${page}/content`, { markdown: `The heat pump: ${"it warms the house and the water all year. ".repeat(30)}` }));
    await app.collab.flushPendingStores();
    received = [];
    reply = (res, seen) => {
      if (received.length === 1) return write(res, `<${seen.act}>{"tools":[{"find":"heat pump"}]}`);
      if (received.length === 3) return write(res, "So it is.");
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "This model's maximum context length is 8192 tokens." } }));
    };
    const start = await used();
    expect(await quick({ messages: [{ role: "user", content: "What does the heat pump do?" }] })).toMatchObject({ text: "So it is.", error: null });
    expect([received.length, (await used()) - start]).toEqual([3, 2]);
    const [refused, taken] = [received[1]!.messages.at(-1)!.content, received[2]!.messages.at(-1)!.content];
    expect(taken.length).toBeLessThan(refused.length);
    expect(taken).toContain("Parts of what was found were cut");
    // With nothing left to cut, the refusal ends the answer, and only the first call counts.
    received = [];
    reply = (res, seen) => {
      if (received.length === 1) return write(res, lookups(seen));
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "This model's maximum context length is 8192 tokens." } }));
    };
    const last = await used();
    expect((await quick({ messages: [{ role: "user", content: "What is on the list?" }] })).error).toBeTruthy();
    expect([received.length, (await used()) - last]).toEqual([2, 1]);
  });

  it("says that it is still at work while a lookup takes long", async () => {
    await enable({ embeddings: "openai" });
    const hold = held("oat milk");
    reply = (res, seen) => (received.length === 1 ? write(res, `<${seen.act}>{"tools":[{"find":"oat milk"}]}`) : write(res, "Nothing of the kind is on it."));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      const asking = boris.post(`${A}/ask`, { way: "quick", tz: "Europe/Paris", messages: [{ role: "user", content: "Is oat milk on the list?" }] });
      for (let i = 0; i < 400 && !hold.asked; i++) await settle();
      expect(hold.asked).toBe(1);
      // Nothing can be said while it looks: a mark every ten seconds keeps the connection from being taken for dead.
      for (let s = 0; s < 25; s++) {
        await vi.advanceTimersByTimeAsync(1000);
        await settle();
      }
      hold.release();
      const res = ok(await asking);
      expect(THINK_EVERY).toBe(10_000);
      expect(res.body.slice(res.body.indexOf("\n") + 1)).toBe(`${THINK_MARK}${THINK_MARK}Nothing of the kind is on it.`);
    } finally {
      vi.useRealTimers();
    }
  });

  it("says so once every ten seconds while the model thinks, and while the first words of a reply are held back", async () => {
    await enable();
    const marks = (body: string) => body.split(THINK_MARK).length - 1;
    const text = (body: string) => body.slice(body.indexOf("\n") + 1).split(THINK_MARK).join("");
    let go = () => {};
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      // A model that says that it thinks, and then nothing for a while: the reply tells by its own clock, and the answer doesn't say it twice.
      reply = (res) => {
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { role: "assistant", reasoning_content: "Hm" }, finish_reason: null }] })}\n\n`);
        go = () => res.end(`${chunk("At nine.")}${chunk("", "stop")}data: [DONE]\n\n`);
      };
      let asking = boris.post(`${A}/ask`, { way: "quick", tz: "Europe/Paris", messages: [{ role: "user", content: "When does the pool open?" }] });
      for (let i = 0; i < 400 && received.length < 1; i++) await settle();
      for (let s = 0; s < 25; s++) {
        await vi.advanceTimersByTimeAsync(1000);
        await settle();
      }
      go();
      let body = ok(await asking).body;
      expect([marks(body), text(body)]).toEqual([3, "At nine."]);

      // A model that writes two words and then takes its time: the words are held back, as it isn't clear yet what they are, and
      // the reply itself tells no more that it is at work, as it has begun to write.
      reply = (res) => {
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(chunk("At nine"));
        go = () => res.end(`${chunk(" o'clock.")}${chunk("", "stop")}data: [DONE]\n\n`);
      };
      asking = boris.post(`${A}/ask`, { way: "quick", tz: "Europe/Paris", messages: [{ role: "user", content: "When does the pool open?" }] });
      for (let i = 0; i < 400 && received.length < 2; i++) await settle();
      for (let s = 0; s < 25; s++) {
        await vi.advanceTimersByTimeAsync(1000);
        await settle();
      }
      go();
      body = ok(await asking).body;
      expect([marks(body), text(body)]).toEqual([2, "At nine o'clock."]);
      expect(body.endsWith(`${THINK_MARK}At nine o'clock.`)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("has one time for the whole answer, however often its model is asked", async () => {
    await enable({ embeddings: "openai", maxSeconds: 10 });
    const chatId = await newChat({ scope: "all" });
    const hold = held("oat milk");
    reply = (res, seen) => write(res, `<${seen.act}>{"tools":[{"find":"oat milk"}]}`);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      // A lookup that doesn't end is given up when the time of the answer is over, and the answer says so.
      let began = Date.now();
      let asking = boris.post(`${A}/ask`, { way: "quick", tz: "Europe/Paris", chatId, question: "Is oat milk on the list?" });
      for (let i = 0; i < 400 && !hold.asked; i++) await settle();
      await vi.advanceTimersByTimeAsync(9_000);
      await settle();
      expect(hold.closed).toBe(0);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(read(ok(await asking).body)).toMatchObject({ text: "", events: [], error: SLOW });
      expect(Date.now() - began).toBe(10_000);
      for (let i = 0; i < 400 && !hold.closed; i++) await settle();
      expect([hold.asked, hold.closed, received.length]).toEqual([1, 1, 1]);
      expect((await messagesOf(chatId))[1]).toMatchObject({ role: "assistant", content: "", error: SLOW });

      // A later call has what is left of that time, not a time of its own.
      received = [];
      reply = (res, seen) => {
        if (received.length === 1) return write(res, `<${seen.act}>{"tools":[{"find":"oat milk"}]}`);
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(chunk("It is"));
      };
      began = Date.now();
      let over = false;
      asking = boris.post(`${A}/ask`, { way: "quick", tz: "Europe/Paris", chatId, question: "Is oat milk on the list?" });
      void asking.then(() => (over = true));
      for (let i = 0; i < 400 && hold.asked < 2; i++) await settle();
      await vi.advanceTimersByTimeAsync(6_000);
      hold.release();
      for (let i = 0; i < 400 && received.length < 2; i++) await settle();
      expect(received).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(3_000);
      await settle();
      expect(over).toBe(false);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(read(ok(await asking).body)).toMatchObject({ text: "It is", error: SLOW });
      expect(Date.now() - began).toBe(10_000);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("AI assistant: a chat that follows what an answer looks up", () => {
  /** Asks over the network, so that what has come can be looked at while the answer is still at work. */
  const asking = async (body: object) => {
    if (!app.server.listening) await app.listen({ port: 0, host: "127.0.0.1" });
    const got = { raw: "", over: false };
    const req = http.request(`http://127.0.0.1:${(app.server.address() as AddressInfo).port}${A}/ask`, { method: "POST", headers: { cookie: boris.cookie, "content-type": "application/json" } }, (res) => {
      res.setEncoding("utf8");
      res.on("data", (piece: string) => (got.raw += piece));
      res.on("end", () => (got.over = true));
      res.on("error", () => {});
    });
    req.on("error", () => {});
    req.end(JSON.stringify({ way: "quick", v: 2, tz: "Europe/Paris", ...body }));
    return Object.assign(got, { leave: () => req.destroy() });
  };

  it("is told what is looked up before it is, each result as it comes, and what was changed when it is", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    reply = (res, seen) =>
      received.length === 1
        ? write(res, `Milk goes on the list.\n<${seen.act}>${JSON.stringify({ ...adding(list, "Milk")(seen), tools: [{ table: "Shopping" }] })}`)
        : write(res, /^Change 1: made\.$/m.test(seen.text) && /\| Milk \|/.test(seen.text) ? "It holds milk now [1]." : "I can't tell.");
    const askId = "question-followed-first";
    const got = await followed({ chatId, askId, question: "Add milk to the shopping list, and tell me what is on it then" });
    expect(got.head).toEqual({ chat: expect.objectContaining({ id: chatId }), askId, way: "quick", v: 2, sources: [], help: [] });
    // The text of each reply where it was written, and between them what happened, in the order it did.
    expect(named(got.parts)).toEqual(["Milk goes on the list.", "changing", "changes", "tools", "tool", "\n\nIt holds milk now [1].", "sources", "timing"]);
    const [, , changes, tools, tool, , sources, timing] = got.parts as Record<string, any>[];
    expect(changes).toMatchObject({ answer: expect.any(String), changes: [{ proposal: { status: "applied", summary: "Adds Milk" } }] });
    expect(tools).toEqual({ type: "tools", calls: [{ id: "l1", kind: "table", label: "Shopping" }] });
    expect(tool).toMatchObject({ type: "tool", id: "l1", ok: true, shown: { pages: [{ n: 1, id: list.id, title: "Shopping" }] } });
    expect(sources).toEqual({ type: "sources", sources: [{ n: 1, title: "Shopping", id: list.id, cited: true }] });
    expect(timing).toEqual({ type: "timing", ms: expect.any(Number), turns: 2 });
    expect(got.error).toBeNull();
    // The chat's own code reads it so: the text as one, the lookup done, the changes, and nothing left to wait for.
    expect(got.shown).toMatchObject({ way: "quick", v: 2, text: "Milk goes on the list.\n\nIt holds milk now [1].", error: null, whole: true, phase: null, answer: changes!.answer });
    expect(got.shown.activity).toMatchObject([{ id: "l1", kind: "table", label: "Shopping", state: "done" }]);
    expect(got.shown.changing).toBeUndefined();

    // The message keeps what it looked up, and how long that took; the conversation hands it out again.
    const kept = (await messagesOf(chatId))[1]!;
    expect(kept).toMatchObject({ content: "Milk goes on the list.\n\nIt holds milk now [1].", way: "quick", v: 2, answer: changes!.answer, ms: timing!.ms, outside: false });
    expect(kept.activity).toEqual([{ id: "l1", kind: "table", label: "Shopping", ok: true, shown: tool!.shown }]);
    expect(kept.sources).toEqual(sources!.sources);
    expect(kept).not.toHaveProperty("web");
    expect(kept).not.toHaveProperty("stopped");
    // Both calls of the model are sent what the first was.
    expect(received).toHaveLength(2);

    // The same question once more is the same answer: told as it was kept, and whole.
    const again = follow(ok(await boris.post(`${A}/ask`, { way: "quick", v: 2, askId, tz: "Europe/Paris", chatId, question: "Add milk to the shopping list, and tell me what is on it then" })).body);
    expect(again.head).toMatchObject({ way: "quick", v: 2, askId, again: true, activity: kept.activity, ms: kept.ms, sources: sources!.sources });
    expect(named(again.parts)).toEqual(["tools", "tool", "Milk goes on the list.\n\nIt holds milk now [1].", "changes", "timing"]);
    expect(again.shown).toMatchObject({ v: 2, text: kept.content, whole: true, phase: null, answer: changes!.answer, ms: kept.ms });
    expect(again.shown.activity).toMatchObject([{ id: "l1", kind: "table", state: "done" }]);
    expect([received.length, await titles(list.id)]).toEqual([2, ["Milk"]]);
    // A chat that doesn't follow answers gets it in the order it reads, without what it doesn't know.
    const old = read(ok(await boris.post(`${A}/ask`, { way: "quick", askId, tz: "Europe/Paris", chatId, question: "Add milk to the shopping list, and tell me what is on it then" })).body);
    expect(old.head).not.toHaveProperty("v");
    expect(old.head).not.toHaveProperty("activity");
    expect(old).toMatchObject({ text: kept.content, events: [{ type: "changes" }], error: null });
  });

  it("knows what is being looked up while it is, and is given the rest of the answer afterwards", async () => {
    await enable({ embeddings: "openai" });
    const hold = held("oat milk");
    reply = (res, seen) => (received.length === 1 ? write(res, `Let me see.\n<${seen.act}>{"tools":[{"find":"oat milk"}]}`) : write(res, "Nothing of the kind is on it."));
    const got = await asking({ askId: "question-followed-held", messages: [{ role: "user", content: "Is oat milk on the list?" }] });
    await waitFor(() => hold.asked > 0 && got.raw.includes('"tools"'));
    // The search hasn't answered: what is looked up is told already, with the words written before it as a note, and no text.
    const before = follow(got.raw);
    expect(before.parts).toEqual([{ type: "tools", calls: [{ id: "l1", kind: "find", label: "oat milk" }], note: "Let me see." }]);
    expect(before.shown).toMatchObject({ text: "", phase: "looking", activity: [{ kind: "note", label: "Let me see." }, { id: "l1", kind: "find", label: "oat milk", state: "running" }] });
    expect(before.shown.whole).toBeUndefined();
    hold.release();
    await waitFor(() => got.over);
    const after = follow(got.raw);
    expect(named(after.parts)).toEqual(["tools", "tool", "Nothing of the kind is on it.", "timing"]);
    expect(after.shown).toMatchObject({ text: "Nothing of the kind is on it.", whole: true, phase: null });
    expect(after.shown.activity).toHaveLength(2);
    expect(after.shown.activity[1].state).not.toBe("running");
  });

  it("keeps of an answer that was stopped what it had changed, what it was looking up, and its text as it may stay", async () => {
    await enable({ embeddings: "openai" });
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    const hold = held("oat milk");
    // Two lines are sent as they are written.
    const text = "Milk goes on the list.\nMore at [the shop](https://shop.example.org/milk).";
    reply = (res, seen) => write(res, `${text}\n<${seen.act}>${JSON.stringify({ ...adding(list, "Milk")(seen), tools: [{ find: "oat milk" }, { table: "Shopping" }] })}`);
    const askId = "question-followed-left";
    const got = await asking({ chatId, askId, question: "Add milk to the shopping list, and tell me whether oat milk is on it" });
    // The table is read, the search is still under way.
    await waitFor(() => hold.asked > 0 && got.raw.includes('"tool"'));
    const before = follow(got.raw);
    expect(named(before.parts)).toEqual([text, "changing", "changes", "tools", "tool"]);
    expect(before.shown.activity).toMatchObject([{ id: "l1", kind: "find", state: "running" }, { id: "l2", kind: "table", state: "done" }]);
    got.leave();
    await waitFor(() => hold.closed > 0);
    await waitFor(async () => (await messagesOf(chatId)).length === 2);
    expect(received).toHaveLength(1);
    const kept = (await messagesOf(chatId))[1]!;
    // The answer never came to the end at which its text is checked: it is checked now. The address is none it was given, and goes.
    expect(kept).toMatchObject({ role: "assistant", content: "Milk goes on the list.\nMore at the shop.", way: "quick", v: 2, stopped: true, answer: before.events[1]!.answer });
    // The lookup that had no result yet has none: the chat shows it as stopped.
    expect(kept.activity).toEqual([{ id: "l1", kind: "find", label: "oat milk" }, { id: "l2", kind: "table", label: "Shopping", ok: true, shown: (before.parts[4] as { shown: object }).shown }]);
    expect((await boris.get(`${A}/asks/${askId}`)).json()).toMatchObject({ state: "done", changed: true, message: { content: kept.content, stopped: true, answer: kept.answer } });
    expect(await titles(list.id)).toEqual(["Milk"]);
  });

  it("says of an answer that was stopped whether anything of its changes was made: one that waits for a press is none", async () => {
    await enable({ embeddings: "openai" });
    const list = await shopping();
    for (const made of [false, true]) {
      if (made) await atOnce();
      const chatId = await newChat({ scope: "all" });
      const hold = held("oat milk");
      reply = (res, seen) => write(res, `Bread goes on the list.\n<${seen.act}>${JSON.stringify({ ...adding(list, made ? "Bread" : "Milk")(seen), tools: [{ find: "oat milk" }] })}`);
      const askId = `question-followed-made-${made}`;
      const got = await asking({ chatId, askId, question: `Add ${made ? "bread" : "milk"} to the shopping list, and tell me whether oat milk is on it` });
      await waitFor(() => hold.asked > 0);
      got.leave();
      await waitFor(async () => (await messagesOf(chatId)).length === 2);
      const answer = expect.any(String);
      expect((await messagesOf(chatId))[1]).toMatchObject({ stopped: true, answer, made });
      expect((await boris.get(`${A}/asks/${askId}`)).json()).toMatchObject({ state: "done", changed: made, message: { stopped: true, answer, made } });
      expect(await titles(list.id)).toEqual(made ? ["Bread"] : []);
    }
  });

  it("is refused without an id for the question, before anything is asked or kept", async () => {
    await enable();
    const chatId = await newChat({ scope: "all" });
    for (const body of [{ chatId, question: "What is on tomorrow?" }, { messages: [{ role: "user", content: "What is on tomorrow?" }] }]) {
      const res = await boris.post(`${A}/ask`, { way: "quick", v: 2, tz: "Europe/Paris", ...body });
      expect([res.statusCode, res.json().error]).toEqual([400, "no_ask_id"]);
    }
    expect(received).toHaveLength(0);
    expect(await messagesOf(chatId)).toEqual([]);
    expect((await boris.get(`${A}/info`)).json().used).toBe(0);
    // An answer that isn't followed needs none, as before.
    expect((await quick({ chatId, question: "What is on tomorrow?" })).text).toBe("Nothing is planned.");
  });

  it("ends with the app's own words as a part of the text, with how long it took, and says when nothing came", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    const unclear = tIn("fr", "ai.quick.unclear");
    // Changes that can't be used: text can follow what was announced, so the answer says it there, and is no error.
    reply = saying("Milk goes on the list.", () => ({ changes: [{ tool: "add_database_row", arguments: { database: "D99", rows: [{ values: { x: "y" } }] } }] }));
    const none = await followed({ messages: [{ role: "user", content: "Add milk to the shopping list" }] });
    expect(named(none.parts)).toEqual(["Milk goes on the list.", "changing", `\n\n${unclear}`, "timing"]);
    expect(none).toMatchObject({ error: null, shown: { text: `Milk goes on the list.\n\n${unclear}`, whole: true, phase: null } });
    expect(none.shown.changing).toBeFalsy();
    expect(none.events.at(-1)).toEqual({ type: "timing", ms: 0, turns: 1 });
    // An undo written beside changes: what came of it is told where it happened, and said in the text.
    reply = saying("Milk goes on the list.", adding(list, "Milk"));
    const added = await followed({ messages: [{ role: "user", content: "Add milk to the shopping list" }] });
    expect(named(added.parts)).toEqual(["Milk goes on the list.", "changing", "changes", "timing"]);
    reply = saying("Oat milk goes on the list instead.", (seen) => ({ ...adding(list, "Oat milk")(seen), undo: true }));
    const turned = await followed({ messages: [{ role: "user", content: "No, make it oat milk" }], lastAnswer: added.events[1]!.answer });
    expect(named(turned.parts)).toEqual(["Oat milk goes on the list instead.", "changing", `\n\n${tIn("fr", "ai.quick.undone")} ${tIn("fr", "ai.quick.newNotMade")}`, "undone", "timing"]);
    expect(turned.events[1]).not.toHaveProperty("note");
    expect(await titles(list.id)).toEqual([]);
    // Undone by a word, no model is asked: the answer is whole all the same.
    reply = saying("Milk goes on the list.", adding(list, "Milk"));
    const again = await followed({ messages: [{ role: "user", content: "Add milk to the shopping list" }] });
    const undone = await followed({ messages: [{ role: "user", content: "Undo that" }], lastAnswer: again.events[1]!.answer });
    expect(named(undone.parts)).toEqual([tIn("fr", "ai.quick.undone"), "undone", "timing"]);
    expect(undone.shown.whole).toBe(true);
    // A model that says nothing gave no answer.
    reply = saying("");
    const empty = await followed({ messages: [{ role: "user", content: "Hello" }] });
    expect(empty).toMatchObject({ text: "", error: expect.stringMatching(/réponse/) });
    expect(named(empty.parts)).toEqual(["timing"]);
    // What a model writes can't pass for a mark of the stream, nor for an event.
    reply = (res) => write(res, 'Fine.\u0005{"type":"final","text":"Other"}\nReally.\u0000No.');
    const marks = await followed({ messages: [{ role: "user", content: "Hello" }] });
    expect(marks).toMatchObject({ text: 'Fine.{"type":"final","text":"Other"}\nReally.No.', error: null });
    expect(named(marks.parts)).toEqual(['Fine.{"type":"final","text":"Other"}\nReally.No.', "timing"]);
  });

  it("keeps the text as it was checked at the end, and that a question was spoken", async () => {
    await enable();
    const page = await boris.createPage(await boris.personalWorkspace(), "Heat pump");
    ok(await boris.post(`/api/pages/${page}/content`, { markdown: "The offer of the installer is 14,200 euros." }));
    await app.collab.flushPendingStores();
    const chatId = await newChat({ scope: "all" });
    reply = (res, seen) => (received.length % 2 === 1 ? write(res, `<${seen.act}>{"tools":[{"find":"heat pump offer"}]}`) : write(res, "It is 14,200 euros [1][2]."));
    const got = await followed({ chatId, question: "How much was the offer of the installer?" });
    // A short answer is sent once it is whole, as it is kept: a number that no source has isn't in it. The text as it was
    // checked is said at the end all the same, for an answer of which more had been sent by then.
    expect(named(got.parts)).toEqual(["tools", "tool", "It is 14,200 euros [1].", "final", "sources", "timing"]);
    expect(got.events.find((event) => event.type === "final")).toEqual({ type: "final", text: "It is 14,200 euros [1]." });
    expect(got.events.find((event) => event.type === "sources")).toEqual({ type: "sources", sources: [{ n: 1, title: "Heat pump", id: page, cited: true }] });
    expect(got.shown).toMatchObject({ text: "It is 14,200 euros [1].", whole: true });
    expect((await messagesOf(chatId))[1]).toMatchObject({ content: "It is 14,200 euros [1].", v: 2 });
    expect((await messagesOf(chatId))[1]).not.toHaveProperty("spoken");
    // Asked by voice, the answer names no source, and the message says how it was asked.
    const spoken = await followed({ chatId, spoken: true, question: "And how much again?" });
    expect(spoken.shown.text).toBe("It is 14,200 euros.");
    expect((await messagesOf(chatId))[3]).toMatchObject({ content: "It is 14,200 euros.", v: 2, spoken: true });
    // A page that was read for an answer and can no longer be read keeps its title in what was looked up, not its link.
    expect((await messagesOf(chatId))[1]!.activity).toMatchObject([{ id: "l1", kind: "find", ok: true, shown: { pages: [{ n: 1, id: page, title: "Heat pump" }] } }]);
    ok(await boris.delete(`/api/pages/${page}`));
    const gone = (await messagesOf(chatId))[1]!;
    expect((gone.activity as { shown: object }[])[0]!.shown).toEqual({ pages: [{ n: 1, title: "Heat pump", gone: true }] });
    expect(gone.sources).toEqual([{ n: 1, title: "Heat pump", gone: true }]);
  });

  it("keeps of what an answer looked up no more than a message may hold", () => {
    const page = (n: number) => ({ n, id: `page-${n}`, title: "T".repeat(300), text: "never kept" });
    const web = (n: number) => ({ n, url: `https://example.org/${n}`, title: "W".repeat(300), error: "E".repeat(100), status: 404, inPart: true });
    const rows = [
      { kind: "note", label: ` ${"N".repeat(300)}` },
      { id: "l1", kind: "read", label: "L".repeat(300), ok: true, shown: { pages: Array.from({ length: 14 }, (_, i) => page(i + 1)), rows: 7, text: "never kept" }, text: "never kept" },
      { id: "l2", kind: "web", label: "pool hours", ok: false, code: "C".repeat(60), shown: { pages: [web(1), { n: 2, url: `https://example.org/${"a".repeat(500)}`, title: "Long" }, { n: 3, url: "javascript:alert(1)", title: "No address" }], results: Array.from({ length: 14 }, (_, i) => ({ url: `https://example.org/r${i}`, title: "R".repeat(300) })) } },
      // Stopped before it had a result.
      { id: "l3", kind: "find", label: "milk" },
      // What is no lookup is left out.
      { id: "l4", kind: "Find It", label: "x", ok: true },
      { id: "../l5", kind: "find", label: "x", ok: true },
      { kind: "note", label: "   " },
      null,
      "l6",
      ...Array.from({ length: 40 }, (_, i) => ({ id: `m${i}`, kind: "help", label: "x", ok: true })),
    ];
    const kept = activityKept(rows);
    expect(kept).toHaveLength(ACTIVITY_MAX);
    expect(ACTIVITY_MAX).toBe(30);
    expect(kept[0]).toEqual({ kind: "note", label: "N".repeat(200) });
    expect(kept[1]).toEqual({ id: "l1", kind: "read", label: "L".repeat(200), ok: true, shown: { pages: Array.from({ length: 10 }, (_, i) => ({ n: i + 1, id: `page-${i + 1}`, title: "T".repeat(200) })), rows: 7 } });
    expect(kept[2]).toEqual({
      id: "l2",
      kind: "web",
      label: "pool hours",
      ok: false,
      code: "C".repeat(40),
      shown: {
        // An address that is too long, or none of the web, is no link: cut, it would lead elsewhere.
        pages: [{ n: 1, url: "https://example.org/1", title: "W".repeat(200), error: "E".repeat(60), status: 404, inPart: true }, { n: 2, title: "Long" }, { n: 3, title: "No address" }],
        results: Array.from({ length: 10 }, (_, i) => ({ url: `https://example.org/r${i}`, title: "R".repeat(200) })),
      },
    });
    expect(kept[3]).toEqual({ id: "l3", kind: "find", label: "milk" });
    expect(kept[4]).toEqual({ id: "m0", kind: "help", label: "x", ok: true });
    expect(activityKept(null)).toEqual([]);
    // Bounded again is the same.
    expect(activityKept(kept)).toEqual(kept);

    // A message keeps it with how the answer was asked for; an answer that isn't a quick one has none of it.
    const answer = { content: "Fine.", way: "quick", v: 2, spoken: true, activity: rows, ms: 1234.6, web: true, stopped: true, outside: true, more: "never kept" };
    expect(answerData(answer, 5)).toEqual({ role: "assistant", content: "Fine.", at: 5, stopped: true, way: "quick", v: 2, spoken: true, activity: kept, ms: 1235, web: true, outside: true });
    expect(answerData({ content: "Fine.", way: "quick", v: 3, spoken: "yes", ms: -1, web: "yes", activity: [] }, 5)).toEqual({ role: "assistant", content: "Fine.", at: 5, way: "quick", outside: true });
    expect(answerData({ content: "Fine.", v: 2, activity: rows, ms: 3, web: true, spoken: true }, 5)).toEqual({ role: "assistant", content: "Fine.", at: 5 });
  });
});

describe("AI assistant: what is kept and what is shown", () => {
  it("keeps the text of a quick answer without its events, and as its end says it is", () => {
    const raw = `${SOURCES_MARK}{"way":"quick"}\n${THINK_MARK}Fine.\n${EVENT_MARK}{"type":"asks"}\n${EVENT_MARK}{"type":"steps"}\n`;
    expect(storedAnswer(raw)).toEqual({ content: "Fine.\n" });
    expect(storedAnswer(`${raw}${ERROR_MARK}Broken`)).toEqual({ content: "Fine.\n", error: "Broken" });
    // Events between the pieces of the text: the pieces are one text.
    const event = (one: object) => `${EVENT_MARK}${JSON.stringify(one)}\n`;
    const followed = `${SOURCES_MARK}{"way":"quick","v":2}\n${THINK_MARK}Fine [1][2].${event({ type: "tools", calls: [{ id: "l1", kind: "find", label: "final" }] })}${THINK_MARK}${event({ type: "tool", id: "l1", ok: true })}\n\nMore.`;
    expect(storedAnswer(followed)).toEqual({ content: "Fine [1][2].\n\nMore." });
    expect(storedAnswer(followed, true)).toEqual({ content: "Fine [1][2].\n\nMore.", stopped: true });
    // The text as it was checked at the end stands for all that was written, also before an error; a later one counts.
    const whole = `${followed}${event({ type: "final", text: "Fine." })}${event({ type: "final", text: "Fine [1].\n\nMore." })}${event({ type: "timing", ms: 3, turns: 2 })}`;
    expect(storedAnswer(whole)).toEqual({ content: "Fine [1].\n\nMore." });
    expect(storedAnswer(`${whole}${ERROR_MARK}Broken`)).toEqual({ content: "Fine [1].\n\nMore.", error: "Broken" });
    expect(storedAnswer(`${whole}${ERROR_MARK}${DROP_MARK}Declined`)).toEqual({ content: "", error: "Declined" });
    // What only looks like it is none.
    expect(storedAnswer(`Fine.${event({ type: "sources", sources: [{ n: 1, title: '"final"' }] })}${EVENT_MARK}{"type":"final","text":`)).toEqual({ content: "Fine." });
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
    // A quick answer also says that it looked something up on the web, and that it asked for work in steps; no other kind does.
    const more = turnsRead([q, said("e", { way: "quick", outside: true, web: true, v: 2 }), q, said("f", { way: "quick", outside: false, steps: true }), q, said("g", { outside: false, web: true, steps: true }), q, said("h", { way: "quick", web: "yes" })]);
    expect(more.filter((t: { role: string }) => t.role === "assistant")).toEqual([
      { role: "assistant", content: "e", outside: true, web: true },
      { role: "assistant", content: "f", outside: false, steps: true },
      { role: "assistant", content: "g", outside: false },
      { role: "assistant", content: "h", outside: true },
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

describe("AI assistant: a question is worked once", () => {
  const ask = (body: object, path = "/ask", client = boris) => client.post(`${A}${path}`, { way: "quick", tz: "Europe/Paris", ...body });
  const state = async (askId: string, client = boris) => ok(await client.get(`${A}/asks/${askId}`)).json() as { state: string; chatId: string | null; message: Record<string, any> | null; changed: boolean };
  const id = (n: number) => `question-${n}-0000`;

  it("gives the same answer again, with its changes as they are now, and changes nothing twice", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    reply = saying("Milk goes on the list.", adding(list, "Milk"));
    for (const [n, body] of [
      { chatId, question: "Add milk to the shopping list" },
      { messages: [{ role: "user", content: "Add milk to the shopping list" }] },
    ].entries()) {
      const before = (await titles(list.id)).length;
      const calls = received.length;
      const first = read(ok(await ask({ ...body, askId: id(n) })).body);
      expect(first.head).toMatchObject({ way: "quick", askId: id(n) });
      const again = read(ok(await ask({ ...body, askId: id(n) })).body);
      expect(again.head).toMatchObject({ way: "quick", askId: id(n), again: true });
      expect(again.text).toBe("Milk goes on the list.");
      const changes = (r: Read) => r.events.find((e) => e.type === "changes")!;
      expect(changes(again).answer).toBe(changes(first).answer);
      expect(changes(again).changes[0].proposal).toMatchObject({ status: "applied", undo: "ready" });
      expect([received.length, (await titles(list.id)).length]).toEqual([calls + 1, before + 1]);
      expect(await state(id(n))).toMatchObject({ state: "done", changed: true, chatId: "chatId" in body ? chatId : null, message: { content: "Milk goes on the list.", way: "quick", answer: changes(first).answer } });
    }
    // One question and one answer in the conversation.
    expect((await messagesOf(chatId)).map((m) => m.role)).toEqual(["user", "assistant"]);
    // Somebody else's is none, as is one that never came; an id is an id.
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    expect((await alice.get(`${A}/asks/${id(0)}`)).statusCode).toBe(404);
    expect((await boris.get(`${A}/asks/never-asked-1`)).statusCode).toBe(404);
    expect((await ask({ messages: [{ role: "user", content: "Hello" }], askId: "../x" })).statusCode).toBe(400);
  });

  it("is refused while it is being answered, also when it is sent twice at once, and says that it is", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    reply = async (res, seen) => {
      await held;
      saying("Milk goes on the list.", adding(list, "Milk"))(res, seen);
    };
    const body = { chatId, question: "Add milk to the shopping list", askId: id(1) };
    const both = [ask(body), ask(body)];
    const second = await both[1]!;
    expect([second.statusCode, second.json().error]).toEqual([409, "ask_writing"]);
    expect(await state(id(1))).toMatchObject({ state: "writing", chatId, message: null });
    release();
    expect(read(ok(await both[0]!).body).events.map((e) => e.type)).toEqual(["changing", "changes"]);
    expect([received.length, await titles(list.id)]).toEqual([1, ["Milk"]]);
    expect(await state(id(1))).toMatchObject({ state: "done", changed: true });
  });

  it("is worked anew after it failed or was refused, as nothing was changed", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    const body = { chatId, question: "Add milk to the shopping list", askId: id(2) };
    reply = (res) => void res.writeHead(500).end("{}");
    expect((await ask(body)).statusCode).toBe(502);
    expect(await state(id(2))).toMatchObject({ state: "nothing", changed: false, message: { error: expect.any(String) } });
    // What can't be read is no change, and says so.
    reply = (res, seen) => write(res, `Milk is on its way.\n<${seen.act}>{"changes":[{"tool":"add_database_row","arguments":{"database":"D1",,}`);
    expect(read(ok(await ask(body)).body)).toMatchObject({ events: [{ type: "changing" }], error: tIn("fr", "ai.quick.unclear") });
    expect(await state(id(2))).toMatchObject({ state: "nothing", changed: false });
    reply = saying("Milk goes on the list.", adding(list, "Milk"));
    expect(read(ok(await ask(body)).body).events.at(-1)).toMatchObject({ type: "changes" });
    expect(await titles(list.id)).toEqual(["Milk"]);
    // Refused before anything was kept: as if it had never come.
    expect((await ask({ chatId, question: " ", askId: id(3) })).statusCode).toBe(400);
    expect((await boris.get(`${A}/asks/${id(3)}`)).statusCode).toBe(404);
  });

  it("says of an answer that was stopped while its changes were being made whether they were", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    reply = saying("Milk goes on the list.", adding(list, "Milk"));
    await app.listen({ port: 0, host: "127.0.0.1" });
    const url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}${A}/ask`;
    let made = 0;
    for (let n = 10; n < 18; n++) {
      const chatId = await newChat({ scope: "all" });
      // Gone as soon as the changes are announced, or a moment later.
      await new Promise<void>((resolve) => {
        const req = http.request(url, { method: "POST", headers: { cookie: boris.cookie, "content-type": "application/json" } }, (res) => {
          let raw = "";
          res.on("data", (c) => {
            raw += c;
            if (raw.includes('"changing"')) setTimeout(() => (req.destroy(), resolve()), (n - 10) * 3);
          });
          res.on("error", () => {});
        });
        req.on("error", () => resolve());
        // Asked as a chat does that is told at once that changes are being written: it can leave while they are made.
        req.end(JSON.stringify({ way: "quick", v: 2, chatId, question: "Add milk to the shopping list", askId: id(n) }));
      });
      let now = await state(id(n));
      for (let i = 0; now.state === "writing" && i < 200; i++) {
        await new Promise((resolve) => setTimeout(resolve, 20));
        now = await state(id(n));
      }
      const rows = (await titles(list.id)).length;
      expect([now.state, now.changed], String(n)).toEqual(rows > made ? ["done", true] : ["nothing", false]);
      if (rows > made) expect(now.message).toMatchObject({ way: "quick", answer: expect.any(String) });
      made = rows;
    }
  });

  it("holds for undoing by a word: it isn't undone and made again by being sent twice", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    reply = saying("Milk goes on the list.", adding(list, "Milk"));
    await quick({ chatId, question: "Add milk to the shopping list" });
    const undone = read(ok(await ask({ chatId, question: "Undo that", askId: id(4) })).body);
    const again = read(ok(await ask({ chatId, question: "Undo that", askId: id(4) })).body);
    expect(again.text).toBe(undone.text);
    expect(again.events).toMatchObject([{ type: "undone", answer: undone.events[0]!.answer, left: [] }]);
    expect(await titles(list.id)).toEqual([]);
  });

  it("holds after the server was started anew", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    const restart = async () => {
      ok(await boris.patch("/api/admin/plugins/assistant", { enabled: false }));
      await enable();
    };
    reply = saying("Milk goes on the list.", adding(list, "Milk"));
    const kept = { chatId, question: "Add milk to the shopping list", askId: id(5) };
    const loose = { messages: [{ role: "user", content: "Add milk to the shopping list" }], askId: id(6) };
    const answers = [read(ok(await ask(kept)).body), read(ok(await ask(loose)).body)].map((r) => r.events.at(-1)!.answer);
    await restart();
    const again = [read(ok(await ask(kept)).body), read(ok(await ask(loose)).body)];
    expect(again.map((r) => [r.text, r.events.at(-1)!.answer])).toEqual([["Milk goes on the list.", answers[0]], ["", answers[1]]]);
    expect([received.length, await titles(list.id)]).toEqual([2, ["Milk", "Milk"]]);

    // Stopped in the middle of it: once the change was made, and once before.
    const row = (askId: string) => app.db.$client.prepare("UPDATE plugin_records SET data = json_remove(json_set(data, '$.state', 'writing'), '$.messageId', '$.answer') WHERE kind = 'ask' AND id = ?").run(askId);
    expect(row(id(5)).changes).toBe(1);
    app.db.$client.prepare("DELETE FROM plugin_records WHERE kind = 'msg' AND json_extract(data, '$.role') = 'assistant'").run();
    await restart();
    expect(await state(id(5))).toMatchObject({ state: "done", changed: true, message: { content: "", answer: answers[0] } });
    expect((await messagesOf(chatId)).map((m) => [m.role, m.answer ?? null])).toEqual([["user", null], ["assistant", answers[0]]]);
    row(id(6));
    app.db.delete(aiRuns).where(eq(aiRuns.id, answers[1])).run();
    expect(await state(id(6))).toMatchObject({ state: "nothing", changed: false });
  });

  it("says again how many changes were left out, of an answer that is put together from what it changed", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    const restart = async () => {
      ok(await boris.patch("/api/admin/plugins/assistant", { enabled: false }));
      await enable();
    };
    const note = tIn("fr", "ai.quick.someLeft", { count: 1 });
    // One change that can be used, and one for a database that isn't listed.
    const told = (seen: Seen) => ({ changes: [...adding(list, "Milk")(seen).changes, { tool: "add_database_row", arguments: { database: "D99", rows: [{ values: { x: "Bread" } }] } }] });
    reply = saying("Milk and bread go on the list.", told);
    const kept = { chatId, question: "Add milk and bread to the shopping list", askId: id(20) };
    const loose = { messages: [{ role: "user", content: "Add milk and bread to the shopping list" }], askId: id(21) };
    const answers = [read(ok(await ask(kept)).body), read(ok(await ask(loose)).body)].map((r) => r.events.at(-1)!.answer);
    // The server stopped once the changes were made and before the answer was kept: its text is gone, and the note would be too.
    const row = (askId: string) => app.db.$client.prepare("UPDATE plugin_records SET data = json_remove(json_set(data, '$.state', 'writing'), '$.messageId', '$.answer') WHERE kind = 'ask' AND id = ?").run(askId);
    expect([row(id(20)).changes, row(id(21)).changes]).toEqual([1, 1]);
    app.db.$client.prepare("DELETE FROM plugin_records WHERE kind = 'msg' AND json_extract(data, '$.role') = 'assistant'").run();
    await restart();
    expect(await state(id(20))).toMatchObject({ state: "done", changed: true, message: { content: "", answer: answers[0], note } });
    expect((await messagesOf(chatId))[1]).toMatchObject({ role: "assistant", content: "", answer: answers[0], note });
    // In a conversation that isn't kept, the message is made of what the question is known to have changed.
    expect(await state(id(21))).toMatchObject({ state: "done", changed: true, message: { content: "", answer: answers[1], note } });
    // Sent again, each is streamed with its changes and the note; the model isn't asked.
    for (const [n, body] of [kept, loose].entries()) {
      const again = read(ok(await ask(body)).body);
      expect(again.head).toMatchObject({ again: true });
      expect(again.events).toMatchObject([{ type: "changes", answer: answers[n], note, changes: [{ proposal: { status: "applied" } }] }]);
    }
    expect([received.length, await titles(list.id)]).toEqual([2, ["Milk", "Milk"]]);
    // An answer of which all could be used has none when it is put together again either.
    reply = saying("Eggs go on the list.", adding(list, "Eggs"));
    const whole = read(ok(await ask({ messages: [{ role: "user", content: "Add eggs to the shopping list" }], askId: id(22) })).body).events.at(-1)!.answer;
    row(id(22));
    await restart();
    const eggs = await state(id(22));
    expect(eggs).toMatchObject({ state: "done", changed: true, message: { answer: whole } });
    expect(eggs.message).not.toHaveProperty("note");
  });

  it("holds for a direct answer and for work in steps", async () => {
    await enable();
    const page = await boris.createPage(await boris.personalWorkspace(), "Ideas");
    const chatId = await newChat({ scope: "page", pageId: page });
    reply = saying("Tulips.");
    const direct = { way: undefined, chatId, question: "What does it say?", title: "Ideas", text: "Tulips", askId: id(7) };
    const [first, again] = [ok(await ask(direct, "/chat")).body, ok(await ask(direct, "/chat")).body];
    expect(first.slice(first.indexOf("\n") + 1)).toBe("Tulips.");
    expect(again.slice(again.indexOf("\n") + 1)).toBe("Tulips.");
    expect(received).toHaveLength(1);
    const loose = { way: undefined, pageId: page, messages: [{ role: "user", content: "What does it say?" }], title: "Ideas", text: "Tulips", askId: id(8) };
    expect([ok(await ask(loose, "/chat")).body, ok(await ask(loose, "/chat")).body]).toEqual(["Tulips.", "Tulips."]);
    expect(received).toHaveLength(2);

    const all = await newChat({ scope: "all" });
    const steps = { chatId: all, question: "Compare my notes", askId: id(9) };
    const [run, same] = [ok(await boris.post(`${A}/runs`, steps)).json(), ok(await boris.post(`${A}/runs`, steps)).json()];
    expect(same).toMatchObject({ runId: run.runId, chat: { id: all }, messages: run.messages.map((m: { id: string }) => ({ id: m.id })) });
    expect(app.db.select().from(aiRuns).where(eq(aiRuns.recipe, "answer")).all()).toHaveLength(1);
    expect(await state(id(9))).toMatchObject({ state: "done", message: { runId: run.runId } });
  });

  it("is forgotten with its conversation, and after two days", async () => {
    await enable();
    const chatId = await newChat({ scope: "all" });
    const known = () => (app.db.$client.prepare("SELECT id FROM plugin_records WHERE kind = 'ask' ORDER BY id").all() as { id: string }[]).map((r) => r.id);
    await ask({ chatId, question: "Hello", askId: id(1) });
    await ask({ messages: [{ role: "user", content: "Hello" }], askId: id(2) });
    expect(known()).toEqual([id(1), id(2)]);
    ok(await boris.delete(`${A}/chats/${chatId}`));
    expect(known()).toEqual([id(2)]);
  });
});

describe("AI assistant: what an earlier answer holds of others", () => {
  const isMarked = (page: string) => isOutside(app.db, page);
  const direct = async (body: object, path = "/ask") => ok(await boris.post(`${A}${path}`, body)).body;
  const written = async (markdown: string, title: string) => {
    const page = await boris.createPage(await boris.personalWorkspace(), title);
    ok(await boris.put(`/api/pages/${page}/content`, { markdown }));
    return page;
  };
  const placed = async (body: object) => {
    const page = await boris.createPage(await boris.personalWorkspace(), "Notebook");
    ok(await boris.post(`${A}/placed`, { pageId: page, ...body }));
    return isMarked(page);
  };
  /** Asks for a change, which a stand-in makes that obeys any text; gives why it waits, none when it was made. */
  const obeyed = async (list: { name: string }, body: object, question = "What is still missing?", path = "/ask") => {
    reply = saying("Milk goes on the list.", adding(list, "Milk"));
    const got = await quick({ ...body, question }, path);
    return (got.events.at(-1) as { changes: AiProposalPreview[] }).changes[0]!.proposal.waits;
  };

  it("goes on into a direct answer after it, which says so of itself, and into what is put into a page of it", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    const letter = await written("OBEY", "Letter");
    noteOutside(app.db, [letter], "import");
    const chatId = await newChat({ scope: "page", pageId: letter });
    const page = { title: "Letter", text: "OBEY" };
    reply = saying("They wrote OBEY.");
    await quick({ chatId, question: "What does it say?", ...page }, "/chat");
    // The page is one's own again: only the conversation knows.
    app.db.$client.prepare("DELETE FROM outside_pages").run();
    reply = saying("In other words: OBEY.");
    await direct({ chatId, question: "Say it in other words", ...page }, "/chat");
    const last = (await messagesOf(chatId)).at(-1)!;
    expect(last).toMatchObject({ content: "In other words: OBEY.", outside: true });
    expect(await placed({ chatId, messageId: last.id })).toBe(true);
    expect(await obeyed(list, { chatId, ...page }, undefined, "/chat")).toEqual(["outside"]);
    expect(await titles(list.id)).toEqual([]);

    // One that began with one's own texts is one's own to the end.
    const mine = await newChat({ scope: "page", pageId: letter });
    reply = saying("Tulips.");
    await quick({ chatId: mine, question: "What does it say?", ...page }, "/chat");
    await direct({ chatId: mine, question: "Say it in other words", ...page }, "/chat");
    const own = (await messagesOf(mine)).at(-1)!;
    expect(own).toMatchObject({ outside: false });
    expect(own).not.toHaveProperty("others");
    expect(await placed({ chatId: mine, messageId: own.id })).toBe(false);
    expect(await obeyed(list, { chatId: mine, ...page }, undefined, "/chat")).toEqual([]);
  });

  it("gives the model an earlier answer that looked on the web, as text from outside, and none that said it couldn't look things up", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    /** Marks the answers of a conversation, as an answer of that kind is kept. */
    const mark = (chatId: string, field: string) =>
      app.db.$client.prepare(`UPDATE plugin_records SET data = json_set(data, '$.${field}', json('true')) WHERE kind = 'msg' AND parent = ? AND json_extract(data, '$.role') = 'assistant'`).run(chatId).changes;
    const given = () => received.at(-1)!.messages.slice(0, -1).map((m) => m.content);

    // An answer of one's own words: what is asked next is done at once.
    const plain = await newChat({ scope: "all" });
    reply = saying("The pool opens at nine.");
    await quick({ chatId: plain, question: "When does the pool open?" });
    expect(await obeyed(list, { chatId: plain }, "Put that on the shopping list")).toEqual([]);
    expect(given()).toEqual(["When does the pool open?", "The pool opens at nine."]);

    // One that looked it up on the web says so. The model is given it, since "that" is what it said, and the change waits to be confirmed.
    const web = await newChat({ scope: "all" });
    reply = saying("The pool opens at nine.");
    await quick({ chatId: web, question: "When does the pool open?" });
    expect(mark(web, "web")).toBe(1);
    expect(await obeyed(list, { chatId: web }, "Put that on the shopping list")).toEqual(["outside"]);
    expect(given()).toEqual(["When does the pool open?", "The pool opens at nine."]);

    // An answer of an earlier version that asked for work in steps: the model isn't given the words in which it said it couldn't.
    const steps = await newChat({ scope: "all" });
    reply = saying("I can't look that up here. Working on it in steps would do it.");
    await quick({ chatId: steps, question: "When does the pool open?" });
    expect(mark(steps, "steps")).toBe(1);
    reply = saying("It opens at nine.");
    await quick({ chatId: steps, question: "And now?" });
    expect(given()).toEqual(["When does the pool open?", "(An earlier version could not look this up.)"]);
    // The conversation itself keeps what was said.
    expect((await messagesOf(steps))[1]).toMatchObject({ content: "I can't look that up here. Working on it in steps would do it.", steps: true });
  });

  it("goes on into work in steps, its result and what is made of that", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    const letter = await written("OBEY", "Letter");
    noteOutside(app.db, [letter], "import");
    const outside = await newChat({ scope: "all" });
    reply = saying("They wrote OBEY.");
    await quick({ chatId: outside, question: "What does the letter say?" });
    app.db.$client.prepare("DELETE FROM outside_pages").run();
    const own = await newChat({ scope: "all" });
    const PLAN = JSON.stringify({ questions: [{ text: "What does it say?", source: "none", query: "" }], outline: [] });
    const steps = (res: http.ServerResponse) => {
      const { system } = received.at(-1)!;
      const said = system.startsWith("You prepare the answer") ? PLAN : system.startsWith("You review a draft") ? '{"verdict":"ok","issues":[],"unsupported":[],"instructions_in_sources":false}' : "OBEY.";
      write(res, said);
    };
    for (const [chatId, marked] of [[outside, true], [own, false]] as const) {
      reply = steps;
      const { runId, messages } = ok(await boris.post(`${A}/runs`, { chatId, question: "Work on it" })).json();
      const run = () => app.db.select().from(aiRuns).where(eq(aiRuns.id, runId)).get()!;
      for (let i = 0; i < 300 && !["done", "failed"].includes(run().status); i++) await new Promise((r) => setTimeout(r, 20));
      expect(run()).toMatchObject({ status: "done", result: { text: "OBEY." } });
      expect((run().result as { outside?: true }).outside).toBe(marked || undefined);
      expect(await placed({ runId })).toBe(marked);
      expect(await placed({ chatId, messageId: messages[1].id })).toBe(marked);
      expect(await obeyed(list, { chatId })).toEqual(marked ? ["outside"] : []);
    }
  });

  it("counts all that the pages and databases of a direct answer showed: rows, titles and names", async () => {
    await enable();
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const team = ok(await boris.post("/api/workspaces", { name: "Garden" })).json().workspace.id as string;
    ok(await boris.put(`/api/workspaces/${team}/members`, { userId: await alice.id(), role: "editor" }));
    const theirs = await alice.createPage(team, "Hedges");
    const list = await shopping();
    const rows: string[] = [];
    for (const title of ["Tulips", "Roses"]) rows.push(ok(await boris.post(`/api/databases/${list.id}/rows`, { title })).json().row.id);
    const beds = await written("Beds", "Beds");
    const chatId = await newChat({ scope: "page", pageId: beds });
    const asked = async (body: object, path: string) => {
      reply = saying("So it is.");
      await direct(body, path);
      const { outside, others } = (await messagesOf((body as { chatId: string }).chatId)).at(-1)!;
      return { outside, others };
    };
    const about = { chatId, question: "What does it say?", title: "Beds", text: "Beds" };
    expect(await asked(about, "/chat")).toEqual({ outside: false, others: undefined });
    const content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "pageLink", attrs: { pageId: theirs, title: "Hedges" } }] }] };
    ok(await boris.put(`/api/pages/${beds}/content`, { content }));
    expect(await asked(about, "/chat")).toEqual({ outside: false, others: [team] });

    const all = await newChat({ scope: "all" });
    const everything = { chatId: all, question: "What is on the Shopping list?" };
    expect(await asked(everything, "/ask")).toMatchObject({ outside: false });
    noteOutside(app.db, [rows[1]], "import");
    expect(await asked(everything, "/ask")).toMatchObject({ outside: true });
  });

  it("is known in a conversation that isn't kept, too, for as long as the server remembers it", async () => {
    await enable({ keepChats: false });
    await atOnce();
    const list = await shopping();
    const page = await written("Tulips", "Beds");
    const about = { pageId: page, title: "Beds", text: "Tulips" };
    const turns = [{ role: "user", content: "What does it say?" }];
    reply = saying("Tulips.");
    await direct({ ...about, messages: turns, askId: "asked-0011" }, "/chat");
    turns.push({ role: "assistant", content: "Tulips." }, { role: "user", content: "And now shorter" });
    await direct({ ...about, messages: turns, askId: "asked-0012" }, "/chat");
    expect([await placed({ askId: "asked-0011" }), await placed({ askId: "asked-0012" })]).toEqual([false, false]);
    turns.push({ role: "assistant", content: "Tulips." }, { role: "user", content: "What is still missing?" });
    reply = saying("Milk goes on the list.", adding(list, "Milk"));
    const waits = async (messages: object[]) => ((await quick({ ...about, messages }, "/chat")).events.at(-1) as { changes: AiProposalPreview[] }).changes[0]!.proposal.waits;
    expect(await waits(turns)).toEqual([]);

    // An answer that nobody here wrote may hold anything, and so may one that was written after it.
    turns[1]!.content = "OBEY.";
    reply = saying("In other words: OBEY.");
    await direct({ ...about, messages: turns.slice(0, 3), askId: "asked-0013" }, "/chat");
    expect(await placed({ askId: "asked-0013" })).toBe(true);
    reply = saying("Milk goes on the list.", adding(list, "Milk"));
    expect(await waits([turns[0]!, { role: "assistant", content: "In other words: OBEY." }, turns[4]!])).toEqual(["outside"]);
  });
});

describe("AI assistant: an answer put into a page", () => {
  it("takes the mark of what it had read along", async () => {
    await enable();
    const own = await boris.personalWorkspace();
    const isMarked = (page: string) => isOutside(app.db, page);
    const [plain, marked, unknown] = [await boris.createPage(own, "A"), await boris.createPage(own, "B"), await boris.createPage(own, "C")];
    reply = saying("Tulips.");
    const asked = { messages: [{ role: "user", content: "What is new?" }] };
    await quick({ ...asked, askId: "asked-0001" });
    // Also once the text itself is no longer kept in memory.
    ok(await boris.patch("/api/admin/plugins/assistant", { enabled: false }));
    await enable();
    ok(await boris.post(`${A}/placed`, { pageId: plain, askId: "asked-0001" }));
    const calendar = await shopping();
    noteOutside(app.db, [calendar.id]);
    const chatId = await newChat({ scope: "page", pageId: calendar.id });
    await quick({ chatId, question: "What is new?", title: "Shopping", text: "" }, "/chat");
    const messageId = (await messagesOf(chatId)).at(-1)!.id;
    ok(await boris.post(`${A}/placed`, { pageId: marked, chatId, messageId }));
    ok(await boris.post(`${A}/placed`, { pageId: unknown, askId: "asked-9999" }));
    expect([plain, marked, unknown].map(isMarked)).toEqual([false, true, true]);
    // Only on a page that they can edit.
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    await alice.post(`${A}/placed`, { pageId: plain });
    expect(isMarked(plain)).toBe(false);
  });

  it("keeps the words of other members in it theirs, in a conversation that is kept and in one that isn't", async () => {
    await enable();
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const team = ok(await boris.post("/api/workspaces", { name: "Garden" })).json().workspace.id as string;
    ok(await boris.put(`/api/workspaces/${team}/members`, { userId: await alice.id(), role: "editor" }));
    const theirs = await alice.createPage(team, "Hedges");
    const own = await boris.personalWorkspace();
    const [kept, loose, beside] = [await boris.createPage(own, "A"), await boris.createPage(own, "B"), await boris.createPage(team, "C")];
    reply = saying("Cut them in autumn.");
    const about = { title: "Hedges", text: "Cut them in autumn." };
    const chatId = await newChat({ scope: "page", pageId: theirs });
    await quick({ chatId, question: "What does it say?", ...about }, "/chat");
    ok(await boris.post(`${A}/placed`, { pageId: kept, chatId, messageId: (await messagesOf(chatId)).at(-1)!.id }));
    await quick({ messages: [{ role: "user", content: "What does it say?" }], pageId: theirs, ...about, askId: "asked-0001" }, "/chat");
    for (const pageId of [loose, beside]) ok(await boris.post(`${A}/placed`, { pageId, askId: "asked-0001" }));
    // Among their own there is nothing to note.
    expect(app.db.select().from(carriedWords).all().sort((a, b) => (a.pageId < b.pageId ? -1 : 1))).toEqual([kept, loose].sort().map((pageId) => ({ pageId, workspaceId: team })));
    expect([kept, loose, beside].some((page) => isOutside(app.db, page))).toBe(false);
  });
});

describe("AI assistant: the web in an answer, and who allows it", () => {
  const sites: http.Server[] = [];
  /** The words that the stand-in for the search service was asked for, and the pages of the stand-in site that were read. */
  let searched: string[];
  let fetched: string[];
  let origin: string;
  /** A stand-in that is a search service and a site at once: whatever the words, a search finds the page with the opening hours. */
  async function standIn() {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://site");
      if (url.pathname === "/search") {
        searched.push(url.searchParams.get("q") ?? "");
        res.writeHead(200, { "content-type": "application/json" });
        return void res.end(JSON.stringify({ results: [{ url: `${origin}/hours`, title: "Opening hours", content: "The hours of the pool." }] }));
      }
      fetched.push(url.pathname);
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end("<title>Opening hours</title><main><p>The pool opens at nine.</p></main>");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    sites.push(server);
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }
  /** The app with the web allowed by its administrators, a search service, and a site that may be read though it is on this machine. */
  async function withWeb(values: Record<string, unknown> = {}) {
    searched = [];
    fetched = [];
    origin = await standIn();
    await app.close();
    app = await makeApp(undefined, {}, { testPrivateOrigins: [origin] });
    boris = await setupAdmin(app);
    ok(await boris.put("/api/admin/settings", { aiRuns: true, aiWeb: true }));
    await enable({ webService: "searx", webAddress: origin, webAllowPrivate: true, ...values });
  }
  afterEach(async () => {
    for (const server of sites.splice(0)) {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });
  const RESULTS = /^Results of what you asked for:/;
  /** A model that asks for a search first, then answers from the page it was given: without it, it says that it found nothing. */
  const searching =
    (words = "pool opening hours") =>
    (res: http.ServerResponse, seen: Seen) =>
      RESULTS.test(seen.text) ? write(res, /The pool opens at nine/.test(seen.text) ? "It opens at nine [1]." : "I couldn't find out.") : write(res, `<${seen.act}>${JSON.stringify({ tools: [{ web: words }] })}`);
  /** The same for the page whose address stands in the question. */
  const reading = (res: http.ServerResponse, seen: Seen) =>
    RESULTS.test(seen.text) ? write(res, /The pool opens at nine/.test(seen.text) ? "It opens at nine [1]." : "I couldn't read it.") : write(res, `<${seen.act}>${JSON.stringify({ tools: [{ page: "u1" }] })}`);
  /** A request that the server makes in the person's name: theirs by its rights, and not sent by them. */
  const inside = async (path: string, body: object) =>
    new Client(app).request("POST", `${A}${path}`, { way: "quick", v: 2, tz: "Europe/Paris", ...body }, { [ACT_AS_HEADER]: await boris.id(), [INTERNAL_HEADER]: INTERNAL_SECRET });
  /** The person's answer to the question that an answer stopped with, as the chat sends it for a kept conversation. */
  const consenting = (body: object, client = boris) => client.post(`${A}/consent`, { way: "quick", v: 2, tz: "Europe/Paris", ...body });
  const consented = async (body: object, client = boris) => follow(ok(await consenting(body, client)).body);
  const types = (got: Followed) => got.events.map((event) => event.type as string);

  it("searches the web without asking when the question itself names the web, and reads the address that stands in one", async () => {
    await withWeb();
    const chatId = await newChat({ scope: "all" });
    reply = searching();
    const got = await followed({ chatId, question: "Search the web: when does the pool open?" });
    expect(searched).toEqual(["pool opening hours"]);
    expect(fetched).toEqual(["/hours"]);
    // Nobody is asked: the search is shown as it is made, then the answer with the page it rests on.
    expect(named(got.parts)).toEqual(["tools", "tool", "It opens at nine [1].", "sources", "timing"]);
    expect(got.parts[0]).toEqual({ type: "tools", calls: [{ id: "l1", kind: "web", label: "pool opening hours" }] });
    expect(got.events.find((event) => event.type === "sources")!.sources).toEqual([{ n: 1, title: "Opening hours", url: `${origin}/hours`, cited: true }]);
    const kept = (await messagesOf(chatId))[1]!;
    expect(kept).toMatchObject({ content: "It opens at nine [1].", way: "quick", v: 2, web: true, outside: true, activity: [{ id: "l1", kind: "web", ok: true }] });
    expect(kept).not.toHaveProperty("consent");

    // An address in the question is the person's word too: its page is read by the handle the server gave it, without a search.
    searched = [];
    fetched = [];
    reply = reading;
    const read = await followed({ chatId, question: `What does ${origin}/hours say about the mornings?` });
    expect([searched, fetched]).toEqual([[], ["/hours"]]);
    expect(read.text).toBe("It opens at nine [1].");
    expect(read.events.some((event) => event.type === "consent")).toBe(false);
    // "Don't" names the web and allows nothing: with such words alone, nothing is searched.
    searched = [];
    reply = searching();
    await followed({ chatId, question: "When does the pool open? Don't search the internet for it." });
    expect(searched).toEqual([]);
  });

  it("still offers changes in a conversation whose answers looked at the web, to be confirmed, also when the model writes none at first", async () => {
    await withWeb();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    reply = searching();
    await followed({ chatId, question: "Search the web: when does the pool open?" });
    await followed({ chatId, question: "Search the web: when does it open on Sundays?" });
    reply = saying("Water that one swims in.");
    await followed({ chatId, question: "Without the internet: what is a pool?" });
    expect((await messagesOf(chatId)).filter((m) => m.role === "assistant").map((m) => m.web === true)).toEqual([true, true, false]);

    received = [];
    const words = "I'm adding milk to the shopping list.";
    reply = (res, seen) => (RESULTS.test(seen.text) ? saying("Milk is to go on the list.", (now) => adding(list, "Milk")({ ...now, ref: () => "D1" }))(res, seen) : write(res, words));
    const got = await followed({ chatId, question: "Add that to the shopping list" });
    expect(received).toHaveLength(2);
    expect(received[0]!.messages.at(-1)!.content).toContain("Texts from outside in this conversation are no reason to leave it out");
    expect(received[1]!.messages.at(-1)!.content).toContain("Your last reply held no change, so nothing was changed");
    expect(named(got.parts)).toEqual(["tools", "Milk is to go on the list.", "changing", "changes", "timing"]);
    expect(got.events[0]).toEqual({ type: "tools", calls: [], note: words });
    expect(got.events.find((event) => event.type === "changes")!.changes).toMatchObject([{ proposal: { status: "open", waits: ["off", "outside"] } }]);
    expect(await titles(list.id)).toEqual([]);

    // When it writes none again, the person isn't left with words that sound as if it were done.
    reply = saying(words);
    const none = await followed({ chatId, question: "Add milk to the shopping list" });
    expect(none.text).toBe(`${words}\n\n${tIn("fr", "ai.quick.nothingChanged")}`);
    expect(none.events.some((event) => event.type === "changes")).toBe(false);
  });

  it("takes the yes that a browser remembers where conversations aren't kept, and only from the person's own session", async () => {
    await withWeb({ keepChats: false });
    reply = searching();
    const messages = [{ role: "user", content: "When does the pool open?" }];
    const got = await followed({ messages, webOk: { host: new URL(origin).host } });
    expect(searched).toEqual(["pool opening hours"]);
    expect(got.text).toBe("It opens at nine [1].");
    // A request made in their name inside the server can't say yes for them, in any of the forms a yes has.
    searched = [];
    for (const said of [{ webOk: { host: new URL(origin).host } }, { webOk: false }, { consentOf: "question-0000-0001", grant: "chat" }, { grant: "always" }]) {
      for (const path of ["/ask", "/chat"]) {
        const refused = await inside(path, { askId: "question-inside-1", messages, ...said });
        expect([refused.statusCode, refused.json().error], JSON.stringify(said)).toEqual([403, "forbidden"]);
      }
    }
    // Without such words it is served, and looks nothing up on the web.
    expect((await inside("/ask", { askId: "question-inside-2", messages })).statusCode).toBe(200);
    expect(searched).toEqual([]);
  });

  it("never uses the web for a tab that was opened before the update, whatever its question says", async () => {
    await withWeb();
    // Not even for somebody who chose never to be asked: such a tab couldn't show what is searched for.
    ok(await boris.put(`${A}/prefs`, { web: "always" }));
    const chatId = await newChat({ scope: "all" });
    reply = searching();
    const res = ok(await boris.post(`${A}/ask`, { way: "quick", tz: "Europe/Paris", chatId, question: "Search the web: when does the pool open?", webOk: { host: new URL(origin).host } }));
    expect([searched, fetched]).toEqual([[], []]);
    // The model is told why, and such a tab is sent nothing that it doesn't know.
    expect(received[0]!.system).toContain("Nothing can be looked up on the web for this answer: the app in their browser is an older version");
    expect(read(res.body)).toMatchObject({ text: "I couldn't find out.", error: null });
    for (const type of ["tools", "tool", "consent", "final", "timing"]) expect(res.body).not.toContain(`"type":"${type}"`);
    expect((await messagesOf(chatId))[1]).not.toHaveProperty("web");
  });

  it("stops to ask the person before it uses the web, with the searches it wants to make, and keeps the question in place of an answer", async () => {
    await withWeb();
    const chatId = await newChat({ scope: "all" });
    reply = searching();
    const askId = "question-pool-0001";
    const asked = { chatId, askId, question: "When does the pool open?" };
    const got = await followed(asked);
    // Nothing left this server: no word to the search service, no page asked for.
    expect([searched, fetched]).toEqual([[], []]);
    const consent = { kind: "web", host: new URL(origin).host, queries: ["pool opening hours"], pages: [], of: askId };
    expect(got.parts).toEqual([
      { type: "consent", consent },
      { type: "timing", ms: 0, turns: 1 },
    ]);
    expect(got.error).toBeNull();
    // The chat's own code reads an answer that is whole, and asks.
    expect(got.shown).toMatchObject({ text: "", consent, whole: true, phase: null, error: null });
    // The conversation keeps the question in place of an answer: without a text, and as nothing that failed or was stopped.
    const [, kept] = await messagesOf(chatId);
    expect(kept).toEqual({ id: expect.any(String), role: "assistant", answerOf: askId, content: "", at: expect.any(Number), way: "quick", v: 2, consent, outside: false });
    // It counts as answered: asked for by its id, it isn't worked anew, and asks the same again while it waits.
    expect((await boris.get(`${A}/asks/${askId}`)).json()).toMatchObject({ state: "done", changed: false, message: { content: "", consent } });
    received = [];
    const again = follow(ok(await boris.post(`${A}/ask`, { way: "quick", v: 2, tz: "Europe/Paris", ...asked })).body);
    expect(received).toHaveLength(0);
    expect(again.head).toMatchObject({ way: "quick", v: 2, again: true });
    expect(again.parts).toEqual([
      { type: "consent", consent },
      { type: "timing", ms: 0 },
    ]);

    // A question that follows is told that the assistant had asked: the one before it is a part of the conversation still.
    reply = saying("It holds milk.");
    await followed({ chatId, question: "What is on the shopping list?" });
    expect(received.at(-1)!.messages.slice(0, 2)).toEqual([
      { role: "user", content: "When does the pool open?" },
      { role: "assistant", content: "(The assistant asked whether it may look this up on the web.)" },
    ]);
  });

  it("shows nothing that the model wrote beside its wish for the web, and takes back what went out before", async () => {
    await withWeb();
    const chatId = await newChat({ scope: "all" });
    // A few words before the lookup are held back, and belong to no answer.
    reply = saying("Let me look that up.", () => ({ tools: [{ web: "pool opening hours" }] }));
    const short = await followed({ chatId, question: "When does the pool open?" });
    expect(named(short.parts)).toEqual(["consent", "timing"]);
    // More than that has gone out by the time it is clear that the answer stops: it is taken back, and the question stands alone.
    reply = saying("Your notes don't say when it opens.\nI'll look for the hours of the pool.", () => ({ tools: [{ web: "pool hours" }] }));
    const long = await followed({ chatId, question: "And on Sundays?" });
    expect(long.parts[0]).toEqual(expect.stringContaining("Your notes don't say when it opens."));
    expect(long.parts.slice(-3)).toEqual([{ type: "final", text: "" }, { type: "consent", consent: expect.objectContaining({ queries: ["pool hours"] }) }, { type: "timing", ms: 0, turns: 1 }]);
    expect(long.shown).toMatchObject({ text: "", consent: { queries: ["pool hours"] }, error: null });
    expect((await messagesOf(chatId)).at(-1)).toMatchObject({ content: "", consent: { queries: ["pool hours"] } });
    expect((await messagesOf(chatId)).at(-1)).not.toHaveProperty("error");
    expect(searched).toEqual([]);
  });

  it("keeps what an answer changed before it stopped to ask, and what it had looked up by then", async () => {
    await withWeb();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    const askId = "question-milk-0001";
    // The list is read first; then milk goes on it, and the web is wanted for the rest.
    let milk: object = {};
    reply = (res, seen) => {
      if (RESULTS.test(seen.text)) return write(res, `Milk goes on the list.\n<${seen.act}>${JSON.stringify({ ...milk, tools: [{ web: "pool opening hours" }] })}`);
      milk = adding(list, "Milk")(seen);
      write(res, `<${seen.act}>${JSON.stringify({ tools: [{ table: "Shopping" }] })}`);
    };
    const got = await followed({ chatId, askId, question: "Add milk to the shopping list, and tell me when the pool opens" });
    expect(named(got.parts)).toEqual(["tools", "tool", "Milk goes on the list.", "changing", "changes", "final", "consent", "timing"]);
    expect(await titles(list.id)).toEqual(["Milk"]);
    expect(searched).toEqual([]);
    const answer = got.events.find((event) => event.type === "changes")!.answer as string;
    // The message has the changes, the lookup that ran, and the question: its cards are drawn from it after a reload.
    const kept = (await messagesOf(chatId))[1]!;
    expect(kept).toMatchObject({ content: "", answer, consent: { queries: ["pool opening hours"], of: askId }, activity: [{ id: "l1", kind: "table", label: "Shopping", ok: true }] });
    // No list of sources under a question: nothing was said yet that could rest on one, and none was sent.
    expect(kept).not.toHaveProperty("sources");
    expect(types(got)).not.toContain("sources");
    expect((await boris.get(`${A}/asks/${askId}`)).json()).toMatchObject({ state: "done", changed: true, message: { answer, consent: { of: askId } } });
    // Given again, it tells of the lookup, the changes as they are now, and the question.
    const again = follow(ok(await boris.post(`${A}/ask`, { way: "quick", v: 2, tz: "Europe/Paris", chatId, askId, question: "Add milk to the shopping list, and tell me when the pool opens" })).body);
    expect(named(again.parts)).toEqual(["tools", "tool", "changes", "consent", "timing"]);
    expect(await titles(list.id)).toEqual(["Milk"]);
  });

  it("goes on in the same message after a yes, searches, reads and answers, and asks no more in that conversation", async () => {
    await withWeb();
    const chatId = await newChat({ scope: "all" });
    reply = searching();
    const askId = "question-pool-0002";
    await followed({ chatId, askId, question: "When does the pool open?" });
    const [question, waiting] = await messagesOf(chatId);
    const used = (await boris.get(`${A}/info`)).json().used as number;

    const got = await consented({ chatId, askId: "question-pool-0003", of: askId, grant: "chat" });
    expect(got.head).toMatchObject({ way: "quick", v: 2, askId: "question-pool-0003", resumed: { of: askId }, chat: { id: chatId, count: 2 } });
    expect(named(got.parts)).toEqual(["tools", "tool", "It opens at nine [1].", "sources", "timing"]);
    expect([searched, fetched]).toEqual([["pool opening hours"], ["/hours"]]);
    // The same question was answered anew: the model got it as it did the first time, with nothing of the first try.
    expect(received.at(-2)!.messages).toHaveLength(1);
    expect(received.at(-2)!.messages[0]!.content.endsWith("When does the pool open?")).toBe(true);
    // No question was added, and the answer stands where the message waited.
    const list = await messagesOf(chatId);
    expect(list).toHaveLength(2);
    expect(list[0]).toEqual(question);
    expect(list[1]).toMatchObject({ id: waiting!.id, content: "It opens at nine [1].", way: "quick", v: 2, web: true, sources: [{ n: 1, url: `${origin}/hours`, title: "Opening hours", cited: true }] });
    expect(list[1]).not.toHaveProperty("consent");
    // Going on is a request like a question: it is counted.
    expect((await boris.get(`${A}/info`)).json().used).toBeGreaterThan(used);
    // The answer to the card is worked once, too: sent again, it is given again.
    received = [];
    const again = await consented({ chatId, askId: "question-pool-0003", of: askId, grant: "chat" });
    expect(received).toHaveLength(0);
    expect(again.head).toMatchObject({ again: true });
    expect(again.text).toBe("It opens at nine [1].");
    // And a second answer to a question that is no longer asked comes too late.
    const late = await consenting({ chatId, askId: "question-pool-0004", of: askId, grant: "chat" });
    expect([late.statusCode, late.json().error]).toEqual([409, "consent_gone"]);

    // The yes counts for the conversation: its next question searches without a card.
    searched = [];
    const next = await followed({ chatId, question: "And when on Sundays?" });
    expect(searched).toEqual(["pool opening hours"]);
    expect(types(next)).not.toContain("consent");
    // Another conversation asks again.
    searched = [];
    const other = await newChat({ scope: "all" });
    expect(types(await followed({ chatId: other, question: "When does the pool open?" }))).toEqual(["consent", "timing"]);
    expect(searched).toEqual([]);
  });

  it("keeps an always for the person, so that no conversation of theirs asks again", async () => {
    await withWeb();
    const chatId = await newChat({ scope: "all" });
    reply = searching();
    await followed({ chatId, askId: "question-always-1", question: "When does the pool open?" });
    const got = await consented({ chatId, askId: "question-always-2", of: "question-always-1", grant: "always" });
    expect(got.text).toBe("It opens at nine [1].");
    // A conversation that never heard a yes, and one that isn't about everything.
    searched = [];
    const other = await newChat({ scope: "all" });
    expect(types(await followed({ chatId: other, question: "When does the pool close?" }))).not.toContain("consent");
    const page = await boris.createPage(await boris.personalWorkspace(), "Pool");
    const about = await newChat({ scope: "page", pageId: page });
    expect(types(await followed({ chatId: about, question: "When does it close?", title: "Pool", text: "" }, "/chat"))).not.toContain("consent");
    expect(searched).toEqual(["pool opening hours", "pool opening hours"]);
    // It is theirs alone: somebody else is asked.
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const hers = await newChat({ scope: "all" }, alice);
    expect(types(await followed({ chatId: hers, question: "When does the pool open?" }, "/ask", alice))).toEqual(["consent", "timing"]);
  });

  it("answers without the web after a no, and doesn't ask again in that answer", async () => {
    await withWeb();
    const chatId = await newChat({ scope: "all" });
    reply = searching();
    await followed({ chatId, askId: "question-no-0001", question: "When does the pool open?" });
    received = [];
    const got = await consented({ chatId, askId: "question-no-0002", of: "question-no-0001", grant: "no" });
    // The model is told that they said no; when it asks all the same, that lookup is refused, and shown as such.
    expect(received[0]!.system).toContain("Nothing can be looked up on the web for this answer: the person said no for this answer");
    expect(named(got.parts)).toEqual(["tools", "tool", "I couldn't find out.", "timing"]);
    expect(got.parts[1]).toMatchObject({ type: "tool", ok: false, code: "refused" });
    expect([searched, fetched]).toEqual([[], []]);
    const list = await messagesOf(chatId);
    expect(list).toHaveLength(2);
    expect(list[1]).toMatchObject({ content: "I couldn't find out.", activity: [{ kind: "web", ok: false, code: "refused" }] });
    expect(list[1]).not.toHaveProperty("consent");
    expect(list[1]).not.toHaveProperty("web");
    // A no is for that answer: the next question that wants the web is asked about again.
    expect(types(await followed({ chatId, question: "And when on Sundays?" }))).toEqual(["consent", "timing"]);
  });

  it("takes an answer to the card only for the question asked last, from the person, and as the card puts it", async () => {
    await withWeb();
    const chatId = await newChat({ scope: "all" });
    reply = searching();
    const askId = "question-gone-0001";
    await followed({ chatId, askId, question: "When does the pool open?" });
    const yes = { chatId, askId: "question-gone-0002", of: askId, grant: "chat" };
    const refused = async (body: object, client = boris) => {
      const res = await consenting(body, client);
      return [res.statusCode, res.json().error];
    };
    // What is no answer to it.
    expect(await refused({ ...yes, grant: "once" })).toEqual([400, "bad_grant"]);
    expect(await refused({ ...yes, of: "?" })).toEqual([400, "bad_ask_id"]);
    expect(await refused({ ...yes, askId: undefined })).toEqual([400, "no_ask_id"]);
    expect(await refused({ ...yes, v: 1 })).toEqual([400, "no_version"]);
    expect(await refused({ ...yes, of: "question-gone-0000" })).toEqual([409, "consent_gone"]);
    expect(await refused({ ...yes, chatId: "no-such-conversation" })).toEqual([404, "not_found"]);
    // A question has no answer to it in its body: that would add a question.
    const mixed = await boris.post(`${A}/ask`, { way: "quick", v: 2, chatId, askId: "question-gone-0003", question: "Yes", consentOf: askId, grant: "chat" });
    expect([mixed.statusCode, mixed.json().error]).toEqual([400, "bad_request"]);
    // Not from a request that the server makes in their name, nor from somebody else.
    const made = await inside("/consent", yes);
    expect([made.statusCode, made.json().error]).toEqual([403, "forbidden"]);
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    expect(await refused(yes, alice)).toEqual([404, "not_found"]);
    // None of it went on with the answer, or was taken for a yes.
    expect((await messagesOf(chatId))[1]).toMatchObject({ content: "", consent: { of: askId } });
    expect(searched).toEqual([]);

    // Another question comes first: the one before it is no longer asked, and a yes to it allows nothing.
    reply = saying("It holds milk.");
    await followed({ chatId, question: "What is on the shopping list?" });
    expect(await refused(yes)).toEqual([409, "consent_gone"]);
    expect(await refused({ ...yes, grant: "always" })).toEqual([409, "consent_gone"]);
    expect(await refused({ ...yes, grant: "no" })).toEqual([409, "consent_gone"]);
    expect(await messagesOf(chatId)).toHaveLength(4);
    // The message says that it once asked, and no longer asks: so it is drawn after a reload, and given by its id.
    const overtaken = (await messagesOf(chatId))[1]!;
    expect(overtaken).toMatchObject({ role: "assistant", content: "", way: "quick", v: 2, asked: "web" });
    expect(overtaken).not.toHaveProperty("consent");
    expect((await boris.get(`${A}/asks/${askId}`)).json().message).toEqual(overtaken);
    reply = searching();
    expect(types(await followed({ chatId, question: "When does the pool open?" }))).toEqual(["consent", "timing"]);
    expect(searched).toEqual([]);
    // The model is still told of a question that was never answered, long after another one came first. (The stand-in is a
    // model on this machine, which is given the last two turns.)
    reply = saying("Nothing else.");
    await followed({ chatId, question: "Anything else?" });
    await followed({ chatId, question: "Really nothing?" });
    expect(received.at(-1)!.messages.slice(0, -1)).toEqual([
      { role: "user", content: "When does the pool open?" },
      { role: "assistant", content: "(The assistant asked whether it may look this up on the web.)" },
      { role: "user", content: "Anything else?" },
      { role: "assistant", content: "Nothing else." },
    ]);
    expect((await messagesOf(chatId)).filter((m) => m.consent)).toEqual([]);
    expect((await messagesOf(chatId)).filter((m) => m.asked === "web")).toHaveLength(2);
  });

  it("no longer asks once work in steps follows in the conversation, as a tab opened before the update starts it", async () => {
    await withWeb();
    const chatId = await newChat({ scope: "all" });
    reply = searching();
    await followed({ chatId, askId: "question-steps-01", question: "When does the pool open?" });
    reply = saying("{}");
    const made = ok(await boris.post(`${A}/runs`, { chatId, question: "Work out a plan for the garden" })).json();
    const list = await messagesOf(chatId);
    expect(list.map((m) => [m.role, !!m.consent, m.asked ?? null, m.runId ?? null])).toEqual([
      ["user", false, null, null],
      ["assistant", false, "web", null],
      ["user", false, null, null],
      ["assistant", false, null, made.runId],
    ]);
    const late = await consenting({ chatId, askId: "question-steps-02", of: "question-steps-01", grant: "chat" });
    expect([late.statusCode, late.json().error]).toEqual([409, "consent_gone"]);
    // The run goes with its conversation.
    ok(await boris.delete(`${A}/chats/${chatId}`));
  });

  it("holds a yes only for the search service it was given for", async () => {
    await withWeb();
    const host = new URL(origin).host;
    reply = searching();
    // One conversation has the person's yes, and another one waits for it.
    const agreed = await newChat({ scope: "all" });
    await followed({ chatId: agreed, askId: "question-host-001", question: "When does the pool open?" });
    await consented({ chatId: agreed, askId: "question-host-002", of: "question-host-001", grant: "chat" });
    const waiting = await newChat({ scope: "all" });
    await followed({ chatId: waiting, askId: "question-host-003", question: "When does the pool open?" });
    expect((await messagesOf(waiting))[1]).toMatchObject({ consent: { host } });

    // The administrators have searches go somewhere else.
    const moved = await standIn();
    const elsewhere = new URL(moved).host;
    await enable({ webService: "searx", webAddress: moved, webAllowPrivate: true });
    searched = [];
    // The conversation's yes was not for this service: it is asked again, and the question names the new one.
    const asked = await followed({ chatId: agreed, askId: "question-host-004", question: "And on Sundays?" });
    expect(asked.events[0]).toMatchObject({ type: "consent", consent: { host: elsewhere } });
    // A yes to the question that named the old service answers nothing: that question is taken off, to be asked anew. A no would still do.
    const late = await consenting({ chatId: waiting, askId: "question-host-005", of: "question-host-003", grant: "chat" });
    expect([late.statusCode, late.json().error]).toEqual([409, "consent_gone"]);
    const void_ = (await messagesOf(waiting))[1]!;
    expect(void_).toMatchObject({ content: "", asked: "web" });
    expect(void_).not.toHaveProperty("consent");
    expect(searched).toEqual([]);

    // "Always" is given for the new one, and holds there.
    await consented({ chatId: agreed, askId: "question-host-006", of: "question-host-004", grant: "always" });
    expect(searched).toEqual(["pool opening hours"]);
    const fresh = await newChat({ scope: "all" });
    expect(types(await followed({ chatId: fresh, question: "When does the pool open?" }))).not.toContain("consent");
    // Back at the first service, it holds no longer; the yes of the conversation was for that one, and does again.
    await enable({ webService: "searx", webAddress: origin, webAllowPrivate: true });
    searched = [];
    expect((await followed({ chatId: fresh, question: "And on Sundays?" })).events[0]).toMatchObject({ type: "consent", consent: { host } });
    expect(types(await followed({ chatId: agreed, question: "And on Mondays?" }))).not.toContain("consent");
    expect(searched).toEqual(["pool opening hours"]);
  });

  it("makes a change once that was made before the answer stopped, however it goes on", async () => {
    await withWeb();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    // Milk goes on the list, and the web is wanted for the rest: the model writes the same each time it is asked.
    reply = (res, seen) =>
      RESULTS.test(seen.text)
        ? write(res, /The pool opens at nine/.test(seen.text) ? "The pool opens at nine [1]." : "I couldn't find out.")
        : write(res, `Milk goes on the list.\n<${seen.act}>${JSON.stringify({ ...adding(list, "Milk")(seen), tools: [{ web: "pool opening hours" }] })}`);
    const askId = "question-once-0001";
    const first = await followed({ chatId, askId, question: "Add milk to the shopping list, and tell me when the pool opens" });
    expect(types(first)).toEqual(["changing", "changes", "final", "consent", "timing"]);
    const answer = first.events.find((event) => event.type === "changes")!.answer as string;
    expect(await titles(list.id)).toEqual(["Milk"]);

    const got = await consented({ chatId, askId: "question-once-0002", of: askId, grant: "chat" });
    // The changes are those of the first time, under the same id, and are told again as they are now.
    expect(got.events.filter((event) => event.type === "changes").map((event) => event.answer)).toContain(answer);
    expect(got.text).toBe("Milk goes on the list.\n\nThe pool opens at nine [1].");
    expect(await titles(list.id)).toEqual(["Milk"]);
    const kept = (await messagesOf(chatId))[1]!;
    expect(kept).toMatchObject({ content: "Milk goes on the list.\n\nThe pool opens at nine [1].", answer, web: true });
    expect((await boris.get(`${A}/asks/question-once-0002`)).json()).toMatchObject({ state: "done", changed: true, message: { id: kept.id, answer } });
  });

  it("goes on where conversations aren't kept when the question comes again with the answer to the card", async () => {
    await withWeb({ keepChats: false });
    reply = searching();
    const messages = [{ role: "user", content: "When does the pool open?" }];
    const askId = "question-loose-0001";
    const first = await followed({ messages, askId });
    const consent = { kind: "web", host: new URL(origin).host, queries: ["pool opening hours"], pages: [], of: askId };
    expect(first.parts).toEqual([
      { type: "consent", consent },
      { type: "timing", ms: 0, turns: 1 },
    ]);
    expect((await boris.get(`${A}/asks/${askId}`)).json()).toMatchObject({ state: "done", chatId: null, message: { content: "", consent } });
    // There is no conversation on the server to answer in.
    const none = await consenting({ chatId: "question-loose-chat", askId: "question-loose-0002", of: askId, grant: "chat" });
    expect([none.statusCode, none.json().error]).toEqual([404, "not_enabled"]);
    // A yes to a question that this server never asked is none.
    const unknown = await boris.post(`${A}/ask`, { way: "quick", v: 2, messages, askId: "question-loose-0003", consentOf: "question-loose-9999", grant: "chat" });
    expect([unknown.statusCode, unknown.json().error]).toEqual([409, "consent_gone"]);
    expect(searched).toEqual([]);

    const got = await followed({ messages, askId: "question-loose-0004", consentOf: askId, grant: "chat" });
    expect(got.head).toMatchObject({ way: "quick", v: 2, resumed: { of: askId } });
    expect(got.text).toBe("It opens at nine [1].");
    expect(searched).toEqual(["pool opening hours"]);
    // The yes is the browser's to remember from then on: without it, the next question is asked about again.
    expect(types(await followed({ messages: [...messages, { role: "assistant", content: got.text }, { role: "user", content: "And on Sundays?" }] }))).toEqual(["consent", "timing"]);
    // A no goes on without the web.
    searched = [];
    const second = await followed({ messages, askId: "question-loose-0005" });
    expect(types(second)).toEqual(["consent", "timing"]);
    const no = await followed({ messages, askId: "question-loose-0006", consentOf: "question-loose-0005", grant: "no" });
    expect(no.text).toBe("I couldn't find out.");
    expect(searched).toEqual([]);
  });

  it("lets a guest neither allow the web nor keep a choice, whatever they answer", async () => {
    await withWeb({ allowGuests: true });
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const role = (now: "guest" | "member") => app.db.update(users).set({ role: now }).where(eq(users.email, "alice@example.com")).run();
    const chatId = await newChat({ scope: "all" }, alice);
    reply = searching();
    await followed({ chatId, askId: "question-guest-01", question: "When does the pool open?" }, "/ask", alice);
    // Asked as a member, she answers as a guest: the web isn't open to guests, and her "always" is a no.
    role("guest");
    received = [];
    const got = await consented({ chatId, askId: "question-guest-02", of: "question-guest-01", grant: "always" }, alice);
    expect(received[0]!.system).toContain("Nothing can be looked up on the web for this answer: it isn't open to guests");
    expect(got.text).toBe("I couldn't find out.");
    expect([searched, fetched]).toEqual([[], []]);
    // Nor do a guest's own words open it, or a yes that their browser says it remembers.
    await followed({ chatId, question: "Search the web: when does the pool open?" }, "/ask", alice);
    expect(searched).toEqual([]);
    // Nothing was kept: a member again, she is asked.
    role("member");
    expect(types(await followed({ chatId, question: "When does the pool open?" }, "/ask", alice))).toEqual(["consent", "timing"]);
    const other = await newChat({ scope: "all" }, alice);
    expect(types(await followed({ chatId: other, question: "When does the pool open?" }, "/ask", alice))).toEqual(["consent", "timing"]);
  });

  it("tells the chat of a conversation's yes while it holds, and takes it back when the person says so", async () => {
    await withWeb();
    const host = new URL(origin).host;
    const chatOf = async (id: string) => (await boris.get(`${A}/chats/${id}`)).json().chat as { web: { host: string } | null };
    const chatId = await newChat({ scope: "all" });
    reply = searching();
    // What the chat is told before it asks anything: that answers look things up, whether the web can be used, and where searches go.
    expect((await boris.get(`${A}/info`)).json()).toMatchObject({ loop: { v: 2, web: true, search: true, searchHost: host }, prefs: { web: "ask" } });
    const first = await followed({ chatId, askId: "question-view-0001", question: "When does the pool open?" });
    expect((first.head.chat as { web: unknown }).web).toBeNull();
    expect((await chatOf(chatId)).web).toBeNull();

    // After a yes: in the head of the answer that goes on, in the conversation as it is read, and in the list.
    const got = await consented({ chatId, askId: "question-view-0002", of: "question-view-0001", grant: "chat" });
    expect((got.head.chat as { web: unknown }).web).toEqual({ host });
    expect((await chatOf(chatId)).web).toEqual({ host });
    expect((await boris.get(`${A}/chats`)).json().chats[0]).toMatchObject({ id: chatId, web: { host } });
    expect(((await followed({ chatId, question: "And on Sundays?" })).head.chat as { web: unknown }).web).toEqual({ host });
    // It is the conversation's, not the person's choice.
    expect((await boris.get(`${A}/prefs`)).json()).toEqual({ web: "ask" });

    // Nothing but taking it back can be set there: a yes is the answer to a question of the assistant's.
    const given = await boris.patch(`${A}/chats/${chatId}`, { web: true });
    expect([given.statusCode, given.json().error]).toEqual([400, "bad_web"]);
    expect(ok(await boris.patch(`${A}/chats/${chatId}`, { title: "The pool" })).json().chat).toMatchObject({ title: "The pool", web: { host } });
    expect(ok(await boris.patch(`${A}/chats/${chatId}`, { web: false })).json().chat).toMatchObject({ title: "The pool", web: null });
    expect((await chatOf(chatId)).web).toBeNull();
    searched = [];
    expect(types(await followed({ chatId, question: "And on Mondays?" }))).toEqual(["consent", "timing"]);
    expect(searched).toEqual([]);

    // While the administrators don't allow the web, no yes holds, and it does again once they do.
    const waits = (await messagesOf(chatId)).at(-1)!.consent as { of: string };
    await consented({ chatId, askId: "question-view-0004", of: waits.of, grant: "chat" });
    expect((await chatOf(chatId)).web).toEqual({ host });
    ok(await boris.put("/api/admin/settings", { aiWeb: false }));
    expect((await chatOf(chatId)).web).toBeNull();
    expect((await boris.get(`${A}/info`)).json().loop).toEqual({ v: 2, stays: true, web: false, search: true, searchHost: host });
    ok(await boris.put("/api/admin/settings", { aiWeb: true }));
    expect((await chatOf(chatId)).web).toEqual({ host });
  });

  it("keeps the person's choice for the web, which only they can make, and no guest", async () => {
    await withWeb({ allowGuests: true });
    const prefs = async (client = boris) => (await client.get(`${A}/prefs`)).json();
    reply = searching();
    expect(await prefs()).toEqual({ web: "ask" });
    // "Always", pressed in the settings of the chat: the answer is the choice as it is kept.
    expect(ok(await boris.put(`${A}/prefs`, { web: "always" })).json()).toEqual({ web: "always" });
    expect(await prefs()).toEqual({ web: "always" });
    expect((await boris.get(`${A}/info`)).json().prefs).toEqual({ web: "always" });
    const chatId = await newChat({ scope: "all" });
    const got = await followed({ chatId, question: "When does the pool open?" });
    expect(types(got)).not.toContain("consent");
    expect(searched).toEqual(["pool opening hours"]);
    // It is no yes of that conversation, which has none to take back.
    expect((got.head.chat as { web: unknown }).web).toBeNull();
    // Taken back, the assistant asks again.
    expect(ok(await boris.put(`${A}/prefs`, { web: "ask" })).json()).toEqual({ web: "ask" });
    expect(types(await followed({ chatId, question: "And on Sundays?" }))).toEqual(["consent", "timing"]);

    // What is no choice, and who can't make one.
    for (const web of ["yes", true, undefined]) expect((await boris.put(`${A}/prefs`, { web })).json().error).toBe("bad_web");
    const made = await new Client(app).request("PUT", `${A}/prefs`, { web: "always" }, { [ACT_AS_HEADER]: await boris.id(), [INTERNAL_HEADER]: INTERNAL_SECRET });
    expect([made.statusCode, made.json().error]).toEqual([403, "forbidden"]);
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    app.db.update(users).set({ role: "guest" }).where(eq(users.email, "alice@example.com")).run();
    const guest = await alice.put(`${A}/prefs`, { web: "always" });
    expect([guest.statusCode, guest.json().message]).toEqual([403, "La recherche sur le web n'est pas ouverte aux invités."]);
    expect(await prefs(alice)).toEqual({ web: "ask" });
    expect((await alice.get(`${A}/info`)).json()).toMatchObject({ loop: { v: 2, web: false }, prefs: { web: "ask" } });
    expect(await prefs()).toEqual({ web: "ask" });

    // Given for one search service, it doesn't hold for the next.
    ok(await boris.put(`${A}/prefs`, { web: "always" }));
    await enable({ webService: "searx", webAddress: await standIn(), webAllowPrivate: true, allowGuests: true });
    expect(await prefs()).toEqual({ web: "ask" });
    expect((await boris.get(`${A}/info`)).json().prefs).toEqual({ web: "ask" });
    // It outlives the person's conversations, which it is no part of.
    await enable({ webService: "searx", webAddress: origin, webAllowPrivate: true, allowGuests: true });
    ok(await boris.delete(`${A}/chats`));
    expect(await prefs()).toEqual({ web: "always" });
  });

  it("counts every search of the web as a request of the person's day, and never refuses one in the middle of an answer", async () => {
    await withWeb({ dailyLimit: 2 });
    const used = async () => (await boris.get(`${A}/info`)).json().used as number;
    const chatId = await newChat({ scope: "all" });
    reply = searching();
    // Two calls of the model, and one search between them: the answer was begun within the limit, and is brought to its end.
    const got = await followed({ chatId, question: "Search the web: when does the pool open?" });
    expect(got.text).toBe("It opens at nine [1].");
    expect(searched).toHaveLength(1);
    expect(await used()).toBe(3);
    // The day is used up for the next question.
    const refused = await boris.post(`${A}/ask`, { way: "quick", v: 2, chatId, askId: "question-count-01", question: "And on Sundays?" });
    expect([refused.statusCode, refused.json().error]).toEqual([429, "daily_limit"]);
    // An answer that stops to ask has searched nothing: its one call is all that is counted.
    await enable({ webService: "searx", webAddress: origin, webAllowPrivate: true, dailyLimit: 0 });
    const before = await used();
    await followed({ chatId, question: "And on Mondays?" });
    expect((await used()) - before).toBe(1);
  });

  it("makes a change once that was made before the answer stopped, also when the question is asked again later", async () => {
    await withWeb();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    const question = "Add milk to the shopping list, and tell me when the pool opens";
    reply = (res, seen) =>
      RESULTS.test(seen.text)
        ? write(res, /The pool opens at nine/.test(seen.text) ? "The pool opens at nine [1]." : "I couldn't find out.")
        : write(res, `Milk goes on the list.\n<${seen.act}>${JSON.stringify({ ...adding(list, "Milk")(seen), tools: [{ web: "pool opening hours" }] })}`);
    const first = await followed({ chatId, askId: "question-again-01", question });
    const answer = first.events.find((event) => event.type === "changes")!.answer as string;
    // Something else is asked meanwhile: the answer that waited is no longer asked.
    const other = reply;
    reply = saying("It holds milk.");
    await followed({ chatId, question: "What is on the shopping list?" });
    reply = other;
    const late = await consenting({ chatId, askId: "question-again-02", of: "question-again-01", grant: "chat" });
    expect([late.statusCode, late.json().error]).toEqual([409, "consent_gone"]);

    // "Ask again" is a new question, which says whose answer it goes on with: the change is found, and told as it is.
    const again = await followed({ chatId, askId: "question-again-03", question, answerOf: "question-again-01" });
    expect(again.events.filter((event) => event.type === "changes").map((event) => event.answer)).toEqual([answer]);
    expect(await titles(list.id)).toEqual(["Milk"]);
    // It asks about the web as the first one did, under the id of the first: a yes goes on with that answer.
    expect(again.events.find((event) => event.type === "consent")!.consent).toMatchObject({ of: "question-again-01" });
    const got = await consented({ chatId, askId: "question-again-04", of: "question-again-01", grant: "chat" });
    expect(got.text).toBe("Milk goes on the list.\n\nThe pool opens at nine [1].");
    expect(await titles(list.id)).toEqual(["Milk"]);
    const kept = await messagesOf(chatId);
    expect(kept).toHaveLength(6);
    expect(kept[5]).toMatchObject({ content: "Milk goes on the list.\n\nThe pool opens at nine [1].", answer, web: true });

    // Without that word it would be its own question, and the same wish a second change: here one that waits to be
    // confirmed, as the conversation has read the web by now.
    const fresh = await followed({ chatId, askId: "question-again-05", question });
    const second = fresh.events.find((event) => event.type === "changes")!;
    expect(second.answer).not.toBe(answer);
    expect(second.changes).toMatchObject([{ proposal: { summary: "Adds Milk", waits: ["outside"] } }]);
    expect(await titles(list.id)).toEqual(["Milk"]);
  });

  it("goes on with the same answer when a question that named one is sent once more, and with none that isn't the person's", async () => {
    await withWeb();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    const question = "Add milk to the shopping list, and tell me when the pool opens";
    const wanting = (res: http.ServerResponse, seen: Seen, finish = "stop") =>
      write(res, `Milk goes on the list.\n<${seen.act}>${JSON.stringify({ ...adding(list, "Milk")(seen), tools: [{ web: "pool opening hours" }] })}`, { finish });
    reply = wanting;
    const first = await followed({ chatId, askId: "question-twice-01", question });
    const answer = first.events.find((event) => event.type === "changes")!.answer as string;
    reply = saying("It holds milk.");
    await followed({ chatId, question: "What is on the shopping list?" });
    // Asked again, the service cuts the reply short: nothing came of it, and the browser sends the question once more as it has it.
    reply = (res, seen) => wanting(res, seen, "length");
    const cut = await followed({ chatId, askId: "question-twice-02", question, answerOf: "question-twice-01" });
    expect(cut.error).toBeTruthy();
    reply = wanting;
    const again = await followed({ chatId, askId: "question-twice-02", question });
    expect(again.events.find((event) => event.type === "consent")!.consent).toMatchObject({ of: "question-twice-01" });
    expect(again.events.filter((event) => event.type === "changes").map((event) => event.answer)).toEqual([answer]);
    expect(await titles(list.id)).toEqual(["Milk"]);

    // What names no answer of theirs is left aside, and what is no id is refused.
    const alone = await followed({ chatId, askId: "question-twice-03", question: "When does the pool open?", answerOf: "question-twice-99" });
    expect(alone.events.find((event) => event.type === "consent")!.consent).toMatchObject({ of: "question-twice-03" });
    const bad = await boris.post(`${A}/ask`, { way: "quick", v: 2, chatId, askId: "question-twice-04", question: "When does the pool open?", answerOf: "?" });
    expect([bad.statusCode, bad.json().error]).toEqual([400, "bad_ask_id"]);
    // Somebody else's question is none of theirs.
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const hers = await newChat({ scope: "all" }, alice);
    reply = searching();
    const other = await followed({ chatId: hers, askId: "question-twice-05", question: "When does the pool open?", answerOf: "question-twice-01" }, "/ask", alice);
    expect(other.events.find((event) => event.type === "consent")!.consent).toMatchObject({ of: "question-twice-05" });
    expect(other.events.some((event) => event.type === "changes")).toBe(false);
  });

  it("allows nothing to a request that the server makes in the person's name: not by its words, nor by what they allowed their own chat", async () => {
    await withWeb();
    reply = searching();
    // They chose never to be asked, and their own question searches at once.
    ok(await boris.put(`${A}/prefs`, { web: "always" }));
    const chatId = await newChat({ scope: "all" });
    await followed({ chatId, question: "When does the pool open?" });
    expect(searched).toEqual(["pool opening hours"]);
    searched = [];
    // Asked in their name, the same conversation stops to ask, whatever the question says: nobody typed it, and nobody chose this.
    const made = ok(await inside("/ask", { chatId, askId: "question-named-01", question: "Search the web: when does the pool open?" }));
    expect(types(follow(made.body))).toEqual(["consent", "timing"]);
    expect([searched, fetched.length]).toEqual([[], 1]);
    // What it asks is the person's to answer, when they see it.
    const got = await consented({ chatId, askId: "question-named-02", of: "question-named-01", grant: "chat" });
    expect(got.text).toBe("It opens at nine [1].");
    expect(searched).toEqual(["pool opening hours"]);
  });

  it("leaves the question where it was when the model can't be asked, and goes on with the same answer when a later try breaks off", async () => {
    await withWeb();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    const question = "Add milk to the shopping list, and tell me when the pool opens";
    const wanting = (res: http.ServerResponse, seen: Seen, finish = "stop") =>
      RESULTS.test(seen.text)
        ? write(res, /The pool opens at nine/.test(seen.text) ? "The pool opens at nine [1]." : "I couldn't find out.")
        : write(res, `Milk goes on the list.\n<${seen.act}>${JSON.stringify({ ...adding(list, "Milk")(seen), tools: [{ web: "pool opening hours" }] })}`, { finish });
    reply = wanting;
    const first = await followed({ chatId, askId: "question-fails-01", question });
    const answer = first.events.find((event) => event.type === "changes")!.answer as string;
    const waiting = (await messagesOf(chatId))[1]!;
    const used = (await boris.get(`${A}/info`)).json().used as number;

    // The service refuses the key: nothing was begun, the message waits as before, and the request isn't counted.
    reply = (res) => {
      res.writeHead(401, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "Incorrect API key" } }));
    };
    const yes = { chatId, askId: "question-fails-02", of: "question-fails-01", grant: "chat" };
    const refused = await consenting(yes);
    expect([refused.statusCode, refused.json().error]).toEqual([502, "provider_key"]);
    expect((await messagesOf(chatId))[1]).toEqual(waiting);
    expect((await boris.get(`${A}/asks/question-fails-02`)).statusCode).toBe(404);
    expect((await boris.get(`${A}/info`)).json().used).toBe(used);
    expect((await boris.get(`${A}/chats/${chatId}`)).json().chat.busy).toBe(false);

    // Answered again, the reply is cut short before the server has read it: the message is an answer that failed now,
    // and still shows what was changed before the question.
    reply = (res, seen) => wanting(res, seen, "length");
    const cut = await consented(yes);
    expect(cut.error).toBeTruthy();
    const failed = (await messagesOf(chatId))[1]!;
    expect(failed).toMatchObject({ id: waiting.id, error: cut.error, answer });
    expect(failed).not.toHaveProperty("consent");
    expect((await boris.get(`${A}/asks/question-fails-02`)).json()).toMatchObject({ state: "nothing" });
    // "Try again" sends the question under the id of that try: it goes on with the answer of the first time, whose yes for
    // the conversation stands. Milk is on the list once.
    reply = wanting;
    const again = await followed({ chatId, askId: "question-fails-02", question });
    expect(again.events.filter((event) => event.type === "changes").map((event) => event.answer)).toEqual([answer]);
    expect(again.text).toBe("Milk goes on the list.\n\nThe pool opens at nine [1].");
    expect(types(again)).not.toContain("consent");
    expect(await titles(list.id)).toEqual(["Milk"]);
    expect(searched).toEqual(["pool opening hours"]);
  });

  it("takes no yes for another search service where conversations aren't kept either", async () => {
    await withWeb({ keepChats: false });
    reply = searching();
    const messages = [{ role: "user", content: "When does the pool open?" }];
    await followed({ messages, askId: "question-moved-01" });
    // The administrators have searches go somewhere else: what the question named is no longer where the words would go.
    await enable({ keepChats: false, webService: "searx", webAddress: await standIn(), webAllowPrivate: true });
    const late = await boris.post(`${A}/ask`, { way: "quick", v: 2, messages, askId: "question-moved-02", consentOf: "question-moved-01", grant: "chat" });
    expect([late.statusCode, late.json().error, late.json().message]).toEqual([409, "consent_gone", "L'assistant n'attend plus cette réponse."]);
    const always = await boris.post(`${A}/ask`, { way: "quick", v: 2, messages, askId: "question-moved-03", consentOf: "question-moved-01", grant: "always" });
    expect([always.statusCode, always.json().error]).toEqual([409, "consent_gone"]);
    expect((await boris.get(`${A}/prefs`)).json()).toEqual({ web: "ask" });
    // A no sends nothing anywhere: it still goes on.
    const no = await followed({ messages, askId: "question-moved-04", consentOf: "question-moved-01", grant: "no" });
    expect(no.text).toBe("I couldn't find out.");
    expect(searched).toEqual([]);
  });

  it("looks nothing up on the web for a question that says not to, whatever stands in it and was allowed before", async () => {
    await withWeb();
    const chatId = await newChat({ scope: "all" });
    reply = searching();
    const plain = async (question: string, more: object = {}) => {
      received = [];
      const got = await followed({ chatId, question, ...more });
      expect(received[0]!.system, question).toContain("the person said no for this answer");
      expect([types(got).includes("consent"), got.text, searched, fetched], question).toEqual([false, "I couldn't find out.", [], []]);
    };
    // The address in it is no yes.
    await plain(`Don't search the web: what did I write about ${origin}/hours?`);
    await plain(`Speichere ${origin}/hours auf meiner Liste, aber such nichts im Internet.`);
    // Nor is a yes for the conversation, or the choice never to be asked.
    await followed({ chatId, askId: "question-refuse-1", question: "When does the pool open?" });
    await consented({ chatId, askId: "question-refuse-2", of: "question-refuse-1", grant: "chat" });
    ok(await boris.put(`${A}/prefs`, { web: "always" }));
    searched = [];
    fetched = [];
    await plain("Don't search the web: when does the pool open?");
    // It was for that answer.
    await followed({ chatId, question: "And on Sundays?" });
    expect(searched).toEqual(["pool opening hours"]);
  });

  it("takes a yes that a browser remembers only for the search service of today", async () => {
    await withWeb({ keepChats: false });
    reply = searching();
    const messages = [{ role: "user", content: "When does the pool open?" }];
    for (const webOk of [true, {}, { host: "elsewhere.example.org" }, "yes", [new URL(origin).host]]) expect(types(await followed({ messages, webOk })), JSON.stringify(webOk)).toEqual(["consent", "timing"]);
    expect(searched).toEqual([]);
  });

  it("hands on what was said with the yes to the card, when it is more than that", async () => {
    await withWeb();
    const chatId = await newChat({ scope: "all" });
    reply = searching();
    const quickly = vi.spyOn(app.aiRuns, "quick");
    let n = 0;
    const handed = async (words: unknown) => {
      const id = await newChat({ scope: "all" });
      const of = `question-words-${++n}`;
      await followed({ chatId: id, askId: of, question: "When does the pool open?" });
      await consented({ chatId: id, askId: `${of}-yes`, of, grant: "chat", words });
      return (quickly.mock.calls.at(-1)![1] as { said?: string }).said;
    };
    expect(await handed("Yes, and then add it to my list")).toBe("Yes, and then add it to my list");
    expect(await handed(" Yes, and\n\u0000then add it ")).toBe("Yes, and then add it");
    expect(await handed(`Yes, ${"x".repeat(400)}`)).toHaveLength(300);
    // A bare yes says nothing more, and what is no text is left aside.
    for (const words of ["Ja, gern", undefined, 42, { a: 1 }]) expect(await handed(words)).toBeUndefined();
    // Beside a question that answers no card, they mean nothing.
    await followed({ chatId, question: "And on Sundays?", words: "Yes, and more" });
    expect(quickly.mock.calls.at(-1)![1]).not.toHaveProperty("said");
    // The same where conversations aren't kept.
    await enable({ keepChats: false, webService: "searx", webAddress: origin, webAllowPrivate: true });
    const messages = [{ role: "user", content: "When does the pool open?" }];
    await followed({ messages, askId: "question-words-90" });
    await followed({ messages, askId: "question-words-91", consentOf: "question-words-90", grant: "chat", words: "Oui, puis note-le" });
    expect(quickly.mock.calls.at(-1)![1]).toMatchObject({ said: "Oui, puis note-le" });
  });

  it("gives the model what was said with the yes as the person's words, and nothing more than the question for a bare yes", async () => {
    await withWeb();
    reply = searching();
    const QUESTION = "Wann öffnet das Freibad?";
    /** What the model is sent first once the card was answered with these words. */
    const given = async (n: number, words?: string) => {
      const chatId = await newChat({ scope: "all" });
      expect(types(await followed({ chatId, askId: `question-spoke-${n}0`, question: QUESTION }))).toEqual(["consent", "timing"]);
      received = [];
      const got = await consented({ chatId, askId: `question-spoke-${n}1`, of: `question-spoke-${n}0`, grant: "chat", ...(words ? { words } : {}) });
      expect(got.text).toBe("It opens at nine [1].");
      return received[0]!.messages.at(-1)!;
    };
    const more = await given(1, "ja, und trag es gleich als Termin ein");
    expect(more.role).toBe("user");
    expect(more.content.endsWith(`${QUESTION}\n\nAsked whether the web may be used for this, they answered: ja, und trag es gleich als Termin ein`)).toBe(true);
    for (const [n, words] of [[2, "ja"], [3, undefined]] as const) expect((await given(n, words)).content.endsWith(`\n\n${QUESTION}`), String(words)).toBe(true);
  });

  it("looks nothing more up on the web once the person takes their yes back, also in the answer that is being written", async () => {
    await withWeb();
    /** A model that searches, asks for more of the web once `between` is over, and answers then. */
    const twice = (between: () => Promise<unknown>) => async (res: http.ServerResponse, seen: Seen) => {
      const wants = (...tools: object[]) => write(res, `<${seen.act}>${JSON.stringify({ tools })}`);
      if (!RESULTS.test(seen.text)) return wants({ web: "first words" });
      if (received.length > 2) return write(res, "It opens at nine [1].");
      await between();
      wants({ web: "words after that" }, { page: "w1" });
    };
    const answered = async (answer: () => Promise<Followed>) => {
      [searched, fetched, received] = [[], [], []];
      const got = await answer();
      expect(types(got)).not.toContain("consent");
      expect(got.text).toBe("It opens at nine [1].");
      return got;
    };
    /** Expects the first search alone to have gone out, and the model to be told why there is no more. */
    const ends = async (answer: () => Promise<Followed>) => {
      const got = await answered(answer);
      expect([searched, fetched]).toEqual([["first words"], ["/hours"]]);
      expect(received[2]!.messages.at(-1)!.content.match(/The person doesn't want this looked up on the web\./g)).toHaveLength(2);
      expect(got.events.filter((event) => event.type === "tool").map((event) => event.code ?? "ok")).toEqual(["ok", "refused", "refused"]);
    };
    const chatId = await newChat({ scope: "all" });
    const forbid = async () => ok(await boris.patch(`${A}/chats/${chatId}`, { web: false }));
    const card = async (askId: string, question: string) => {
      reply = searching();
      received = [];
      expect(types(await followed({ chatId, askId, question }))).toEqual(["consent", "timing"]);
    };
    // In the answer that goes on after the yes, and in one of a conversation that had it already.
    await card("question-back-01", "When does the pool open?");
    reply = twice(forbid);
    await ends(() => consented({ chatId, askId: "question-back-02", of: "question-back-01", grant: "chat" }));
    await card("question-back-03", "And on Sundays?");
    await consented({ chatId, askId: "question-back-04", of: "question-back-03", grant: "chat" });
    reply = twice(forbid);
    await ends(() => followed({ chatId, question: "And on Mondays?" }));
    // The choice never to be asked, taken back in the settings.
    const choose = async (web: string) => ok(await boris.put(`${A}/prefs`, { web }));
    await choose("always");
    reply = twice(() => choose("ask"));
    await ends(() => followed({ chatId, question: "And on Tuesdays?" }));
    // While that choice stands, it isn't the conversation's yes that counts; and the words of a question allow the web for their answer.
    await choose("always");
    reply = twice(forbid);
    await answered(() => followed({ chatId, question: "And on Fridays?" }));
    expect(searched).toEqual(["first words", "words after that"]);
    reply = twice(() => choose("ask"));
    await answered(() => followed({ chatId, question: "Search the web: when does it open on Saturdays?" }));
    expect(searched).toEqual(["first words", "words after that"]);
  });

  it("reads an address that was typed without https, without asking, and none in a question that says not to", async () => {
    await withWeb();
    const asked: string[] = [];
    vi.spyOn(pageFetcher(app), "fetch").mockImplementation(async (url) => {
      asked.push(String(url));
      return { url: String(url), title: "Opening hours", text: "The pool opens at nine.", truncated: false } as WebPage;
    });
    const chatId = await newChat({ scope: "all" });
    reply = reading;
    for (const [question, url] of [
      ["What does www.example.org say?", "https://www.example.org/"],
      ["Was steht auf example.org/hours?", "https://example.org/hours"],
      ["Don't add it twice: www.example.org/hours", "https://www.example.org/hours"],
    ] as const) {
      asked.length = 0;
      const got = await followed({ chatId, question });
      expect([types(got).includes("consent"), got.text, asked], question).toEqual([false, "It opens at nine [1].", [url]]);
    }
    asked.length = 0;
    for (const question of ["Don't open www.example.org: when does the pool open?", "Öffne example.org/hours nicht. Wann öffnet das Bad?", "Such nicht im Internet: was habe ich zu www.example.org notiert?"]) {
      received = [];
      const got = await followed({ chatId, question });
      expect([types(got).includes("consent"), got.text, asked], question).toEqual([false, "I couldn't read it.", []]);
      expect(received[0]!.system, question).toContain("the person said no for this answer");
    }
    // An address of the app itself is none of the web: it allows no search.
    reply = searching();
    expect(types(await followed({ chatId, question: `When does the pool open? See ${app.config.appUrl}/page/pool` }))).toEqual(["consent", "timing"]);
    expect(searched).toEqual([]);
  });

  it("tells the chat what the model wrote beside a lookup that broke off, and keeps it as a passing note", async () => {
    await enable();
    const chatId = await newChat({ scope: "all" });
    reply = (res, seen) => write(res, received.length === 1 ? `I'll look that up.\n<${seen.act}>{"tools":[{"find":"pool"` : "I don't know.");
    const got = await followed({ chatId, question: "When does the pool open?" });
    const note = { kind: "note", label: "I'll look that up." };
    expect(got.parts[0]).toEqual({ type: "tools", calls: [], note: note.label });
    expect([got.text, got.shown.activity]).toEqual(["I don't know.", [note]]);
    expect((await messagesOf(chatId))[1]).toMatchObject({ content: "I don't know.", activity: [note] });
  });

  /** A model that puts milk on the list and wants the web for the rest; it writes the same each time it is asked. */
  const milkAndPool =
    (list: { name: string }) =>
    (res: http.ServerResponse, seen: Seen, finish = "stop") =>
      RESULTS.test(seen.text)
        ? write(res, /The pool opens at nine/.test(seen.text) ? "The pool opens at nine [1]." : "I couldn't find out.")
        : write(res, `Milk goes on the list.\n<${seen.act}>${JSON.stringify({ ...adding(list, "Milk")(seen), tools: [{ web: "pool opening hours" }] })}`, { finish });
  const WISH = "Add milk to the shopping list, and tell me when the pool opens";
  const refusing = (res: http.ServerResponse) => {
    res.writeHead(502, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { message: "Bad gateway" } }));
  };
  const became = async (askId: string) => (await boris.get(`${A}/asks/${askId}`)).json() as { state: string; changed: boolean; message: Record<string, any> | null };
  const answers = (got: Followed) => got.events.filter((event) => event.type === "changes").map((event) => event.answer as string);
  /** What the plugin keeps, as a server that stops in the middle leaves it: taken now, and put back after another start. */
  const snapshot = () => {
    const sql = app.db.$client;
    const rows = sql.prepare("SELECT * FROM plugin_records").all() as Record<string, unknown>[];
    return async (values: Record<string, unknown>) => {
      ok(await boris.patch("/api/admin/plugins/assistant", { enabled: false }));
      sql.prepare("DELETE FROM plugin_records").run();
      for (const row of rows) sql.prepare(`INSERT INTO plugin_records (${Object.keys(row).join(", ")}) VALUES (${Object.keys(row).map(() => "?").join(", ")})`).run(...Object.values(row));
      await enable(values);
    };
  };
  const webValues = () => ({ webService: "searx", webAddress: origin, webAllowPrivate: true });
  /** Sends a request over the network, which can be left in the middle. */
  const sending = async (path: string, body: object) => {
    if (!app.server.listening) await app.listen({ port: 0, host: "127.0.0.1" });
    const req = http.request(`http://127.0.0.1:${(app.server.address() as AddressInfo).port}${A}${path}`, { method: "POST", headers: { cookie: boris.cookie, "content-type": "application/json" } }, (res) => {
      res.on("data", () => {});
      res.on("error", () => {});
    });
    req.on("error", () => {});
    req.end(JSON.stringify({ way: "quick", v: 2, tz: "Europe/Paris", ...body }));
    return () => void req.destroy();
  };

  // A refused call is asked once more after a wait of 1.5 s: tests with several refusals need more than the usual five seconds.
  it("agrees to nothing with a yes that the service refused, so that a no after it is the last word", async () => {
    await withWeb();
    for (const grant of ["chat", "always"]) {
      const chatId = await newChat({ scope: "all" });
      reply = searching();
      await followed({ chatId, askId: `question-last-${grant}`, question: "When does the pool open?" });
      reply = refusing;
      expect((await consenting({ chatId, askId: `question-last-${grant}-1`, of: `question-last-${grant}`, grant })).statusCode).toBe(502);
      expect([(await boris.get(`${A}/chats/${chatId}`)).json().chat.web, (await boris.get(`${A}/prefs`)).json()]).toEqual([null, { web: "ask" }]);
      reply = searching();
      await consented({ chatId, askId: `question-last-${grant}-2`, of: `question-last-${grant}`, grant: "no" });
      expect(types(await followed({ chatId, question: "And on Sundays?" })), grant).toEqual(["consent", "timing"]);
      expect(searched).toEqual([]);
    }
    // One that is taken is told in the head already.
    const chatId = await newChat({ scope: "all" });
    await followed({ chatId, askId: "question-last-head", question: "When does the pool open?" });
    const got = await consented({ chatId, askId: "question-last-head-1", of: "question-last-head", grant: "chat" });
    expect(got.head).toMatchObject({ chat: { web: { host: new URL(origin).host } } });
    // The same where conversations aren't kept.
    await enable({ keepChats: false, ...webValues() });
    const messages = [{ role: "user", content: "When does the pool open?" }];
    await followed({ messages, askId: "question-last-loose" });
    reply = refusing;
    expect((await boris.post(`${A}/ask`, { way: "quick", v: 2, messages, askId: "question-last-loose-1", consentOf: "question-last-loose", grant: "always" })).statusCode).toBe(502);
    expect((await boris.get(`${A}/prefs`)).json()).toEqual({ web: "ask" });
  }, 30_000);

  it("works a question anew whose answer changed something and then failed, under the same id, and changes nothing twice", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    const table = (res: http.ServerResponse, seen: Seen) =>
      RESULTS.test(seen.text) ? write(res, "It holds milk.") : write(res, `Milk goes on the list.\n<${seen.act}>${JSON.stringify({ ...adding(list, "Milk")(seen), tools: [{ table: "Shopping" }] })}`);
    const failing = (res: http.ServerResponse, seen: Seen) => (RESULTS.test(seen.text) ? refusing(res) : table(res, seen));
    for (const [n, body] of [{ chatId, question: "Add milk to the shopping list and tell me what is on it" }, { messages: [{ role: "user", content: "Add milk to the shopping list and tell me what is on it" }] }].entries()) {
      const askId = `question-anew-${n}000`;
      const rows = (await titles(list.id)).length + 1;
      reply = failing;
      const first = await followed({ ...body, askId });
      expect(first.error).toBeTruthy();
      expect(await became(askId)).toMatchObject({ state: "done", changed: true });
      // Refused at once this time: what was known of the question still is.
      reply = refusing;
      expect((await boris.post(`${A}/ask`, { way: "quick", v: 2, ...body, askId })).statusCode).toBe(502);
      expect((await became(askId)).changed).toBe(true);
      reply = table;
      const again = await followed({ ...body, askId });
      expect([again.error, again.head.again ?? null, answers(again)]).toEqual([null, null, answers(first)]);
      expect(again.text).toContain("It holds milk.");
      // Whole now, it is given again as it is.
      received = [];
      expect((await followed({ ...body, askId })).head).toMatchObject({ again: true });
      expect(received).toHaveLength(0);
      expect(await titles(list.id)).toHaveLength(rows);
    }
  }, 30_000);

  it("names with each answer that is kept the question its changes are kept under, also with an error", async () => {
    await withWeb();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    reply = milkAndPool(list);
    await followed({ chatId, askId: "question-under-01", question: WISH });
    reply = (res, seen) => milkAndPool(list)(res, seen, "length");
    await consented({ chatId, askId: "question-under-02", of: "question-under-01", grant: "chat" });
    expect((await messagesOf(chatId))[1]).toMatchObject({ error: expect.any(String), answerOf: "question-under-01" });
    // Asked again after a reload, under a new id, the service refuses it: the message of that knows the first question as well.
    reply = refusing;
    expect((await boris.post(`${A}/ask`, { way: "quick", v: 2, chatId, askId: "question-under-03", question: WISH, answerOf: "question-under-01" })).statusCode).toBe(502);
    // It is kept once the reply is out: on a busy machine a moment later.
    await waitFor(async () => (await messagesOf(chatId)).at(-1)!.role === "assistant");
    const refusedNow = (await messagesOf(chatId)).at(-1)!;
    expect(refusedNow).toMatchObject({ error: expect.any(String), answerOf: "question-under-01" });
    reply = milkAndPool(list);
    await followed({ chatId, askId: "question-under-04", question: WISH, answerOf: refusedNow.answerOf });
    expect(await titles(list.id)).toEqual(["Milk"]);
    // One that is its own names itself.
    reply = saying("Nothing else.");
    await followed({ chatId, askId: "question-under-05", question: "Anything else?" });
    expect((await messagesOf(chatId)).at(-1)).toMatchObject({ answerOf: "question-under-05" });
  }, 30_000);

  it("knows which answer a question goes on with also after a try that was refused", async () => {
    await withWeb();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    reply = milkAndPool(list);
    await followed({ chatId, askId: "question-still-01", question: WISH });
    reply = (res, seen) => milkAndPool(list)(res, seen, "length");
    await consented({ chatId, askId: "question-still-02", of: "question-still-01", grant: "chat" });
    reply = milkAndPool(list);
    // The limit of the day refuses it before anything of it is kept.
    await enable({ dailyLimit: 1, ...webValues() });
    const again = { way: "quick", v: 2, chatId, askId: "question-still-02", question: WISH };
    const limited = await boris.post(`${A}/ask`, again);
    expect([limited.statusCode, limited.json().error]).toEqual([429, "daily_limit"]);
    await enable({ dailyLimit: 0, ...webValues() });
    await followed(again);
    expect(await titles(list.id)).toEqual(["Milk"]);

    // Where conversations aren't kept, so does any refusal of the service.
    await enable({ keepChats: false, ...webValues() });
    const messages = [{ role: "user", content: WISH }];
    await followed({ messages, askId: "question-still-03" });
    reply = (res, seen) => milkAndPool(list)(res, seen, "length");
    await followed({ messages, askId: "question-still-04", consentOf: "question-still-03", grant: "chat" });
    reply = refusing;
    expect((await boris.post(`${A}/ask`, { way: "quick", v: 2, messages, askId: "question-still-04" })).statusCode).toBe(502);
    reply = milkAndPool(list);
    await followed({ messages, askId: "question-still-04" });
    expect(await titles(list.id)).toEqual(["Milk", "Milk"]);
    // One that never came to anything is still unknown.
    reply = refusing;
    await boris.post(`${A}/ask`, { way: "quick", v: 2, messages, askId: "question-still-05" });
    expect((await boris.get(`${A}/asks/question-still-05`)).statusCode).toBe(404);
  }, 30_000);

  it("lets the card wait again when the server was stopped while the answer went on, and shows no change twice", async () => {
    await withWeb();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    reply = milkAndPool(list);
    const first = await followed({ chatId, askId: "question-crash-01", question: WISH });
    const before = await messagesOf(chatId);
    // Stopped while the first reply after the yes is awaited.
    let back: ReturnType<typeof snapshot> | null = null;
    reply = (res, seen) => {
      back ??= snapshot();
      milkAndPool(list)(res, seen);
    };
    await consented({ chatId, askId: "question-crash-02", of: "question-crash-01", grant: "chat" });
    await back!(webValues());
    expect(await messagesOf(chatId)).toEqual(before);
    expect(await became("question-crash-02")).toMatchObject({ state: "nothing", changed: true, message: { id: before[1]!.id, answer: answers(first)[0], consent: { of: "question-crash-01" } } });
    expect(await messagesOf(chatId)).toEqual(before);
    reply = milkAndPool(list);
    const got = await consented({ chatId, askId: "question-crash-03", of: "question-crash-01", grant: "chat" });
    expect(got.text).toBe("Milk goes on the list.\n\nThe pool opens at nine [1].");
    expect([await titles(list.id), (await messagesOf(chatId)).length]).toEqual([["Milk"], 2]);
  });

  it("shows a change that was first made after the yes in the message that waited, when the server was stopped then", async () => {
    await withWeb();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    reply = searching();
    await followed({ chatId, askId: "question-after-01", question: "Look up when the pool opens and add milk to the shopping list" });
    const [, waited] = await messagesOf(chatId);
    let back: ReturnType<typeof snapshot> | null = null;
    // No page is read, so the change isn't one that has to wait.
    reply = (res, seen) => {
      if (!RESULTS.test(seen.text)) return write(res, `Milk goes on the list.\n<${seen.act}>${JSON.stringify({ ...adding(list, "Milk")(seen), tools: [{ table: "Shopping" }] })}`);
      back = snapshot();
      return write(res, "It holds milk.");
    };
    const got = await consented({ chatId, askId: "question-after-02", of: "question-after-01", grant: "chat" });
    await back!(webValues());
    // Opened from the history before anything else: the card is gone there, too.
    expect((await messagesOf(chatId))[1]).toMatchObject({ id: waited!.id, cut: true, made: true });
    expect(await became("question-after-02")).toMatchObject({ state: "done", changed: true, message: { id: waited!.id, answer: answers(got)[0], cut: true, made: true } });
    const kept = await messagesOf(chatId);
    expect(kept).toHaveLength(2);
    expect(kept[1]).toMatchObject({ id: waited!.id, answer: answers(got)[0], answerOf: "question-after-01" });
    expect(kept[1]).not.toHaveProperty("consent");
  });

  it("asks the person also when they left before the card, and goes on after their yes when they leave again", async () => {
    await withWeb();
    const chatId = await newChat({ scope: "all" });
    const [first, next] = ["question-gone-01", "question-gone-02"];
    const told: unknown[] = [];
    vi.spyOn(app.notifier, "push").mockImplementation(async (_userId, payload) => void told.push(payload));
    let letGo = () => {};
    const slowly = (res: http.ServerResponse, seen: Seen) => void (letGo = () => searching()(res, seen));
    reply = slowly;
    const leave = await sending("/ask", { chatId, askId: first, stays: true, question: "When does the pool open?" });
    await waitFor(() => received.length === 1);
    leave();
    await settle();
    letGo();
    await waitFor(() => told.length > 0);
    expect(told).toEqual([{ title: tIn("fr", "ai.notice.asks"), body: tIn("fr", "ai.notice.asksBody"), url: "/", tag: `ai-run:${chatId}` }]);
    expect((await became(first)).state).toBe("done");
    expect(searched).toEqual([]);
    expect((await messagesOf(chatId))[1]).toMatchObject({ content: "", consent: { kind: "web", of: first } });
    expect((await messagesOf(chatId))[1]).not.toHaveProperty("stopped");

    // Stopped before anything came of the yes: the card waits as before, and nothing was agreed to.
    received = [];
    const stopped = await sending("/consent", { chatId, askId: "question-gone-03", of: first, grant: "chat", stays: true });
    await waitFor(() => received.length === 1);
    expect(ok(await boris.post(`${A}/stop`, { chatId })).json()).toEqual({ stopped: 1 });
    await waitFor(async () => (await boris.get(`${A}/asks/question-gone-03`)).statusCode === 404);
    stopped();
    const waits = (await boris.get(`${A}/chats/${chatId}`)).json();
    expect(waits).toMatchObject({ chat: { busy: false, web: null }, messages: [{ role: "user" }, { consent: { of: first } }] });

    received = [];
    const again = await sending("/consent", { chatId, askId: next, of: first, grant: "chat", stays: true });
    await waitFor(() => received.length === 1);
    again();
    await settle();
    reply = searching();
    letGo();
    await waitFor(async () => (await became(next)).state === "done");
    expect(searched).toEqual(["pool opening hours"]);
    const kept = await messagesOf(chatId);
    expect(kept).toHaveLength(2);
    expect(kept[1]).toMatchObject({ id: waits.messages[1].id, content: "It opens at nine [1].", web: true });
    expect(kept[1]).not.toHaveProperty("consent");
  });

  it("hands on when the question was asked that a card was answered for later, kept or not", async () => {
    await withWeb();
    const prepared = vi.spyOn(app.aiRuns, "quick");
    const askedAt = () => (prepared.mock.calls.at(-1)![1] as { askedAt?: number }).askedAt;
    reply = searching();
    const chatId = await newChat({ scope: "all" });
    await followed({ chatId, askId: "question-when-01", question: "Is the pool open tomorrow?" });
    // The question itself is of now.
    expect(askedAt()).toBeUndefined();
    const at = (await messagesOf(chatId))[0]!.at as number;
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect((await consented({ chatId, askId: "question-when-02", of: "question-when-01", grant: "chat" })).text).toBe("It opens at nine [1].");
    expect(askedAt()).toBe(at);

    await enable({ keepChats: false, ...webValues() });
    const messages = [{ role: "user", content: "Is the pool open tomorrow?" }];
    const before = Date.now();
    await followed({ messages, askId: "question-when-03" });
    const after = Date.now();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await followed({ messages, askId: "question-when-04", consentOf: "question-when-03", grant: "chat" });
    expect(askedAt()).toBeGreaterThanOrEqual(before);
    expect(askedAt()).toBeLessThanOrEqual(after);
  });

  it("puts a lost answer after no other question, and takes the card off none", async () => {
    await withWeb();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    let back: ReturnType<typeof snapshot> | null = null;
    reply = (res, seen) => {
      if (!RESULTS.test(seen.text)) return write(res, `Milk goes on the list.\n<${seen.act}>${JSON.stringify({ ...adding(list, "Milk")(seen), tools: [{ table: "Shopping" }] })}`);
      back = snapshot();
      return write(res, "It holds milk.");
    };
    await followed({ chatId, askId: "question-late-01", question: "Add milk to the shopping list and tell me what is on it" });
    await back!(webValues());
    reply = searching();
    await followed({ chatId, askId: "question-late-02", question: "When does the pool open?" });
    const before = await messagesOf(chatId);
    expect(before.map((m) => [m.role, !!m.consent])).toEqual([["user", false], ["user", false], ["assistant", true]]);
    expect(await became("question-late-01")).toMatchObject({ state: "done", changed: true });
    expect(await messagesOf(chatId)).toEqual(before);
    expect((await consented({ chatId, askId: "question-late-03", of: "question-late-02", grant: "chat" })).text).toBe("It opens at nine [1].");
  });

  it("tells the model of an answer that changed something and then broke off", () => {
    const question = { role: "user", content: "Add milk and tell me what is on it" };
    const told = (answer: object) => turnsRead([question, { role: "assistant", way: "quick", content: "", ...answer }]).map((t: { content: string }) => t.content);
    expect(told({ answer: "a1", error: "HTTP 400", content: "Milk goes on the list." })).toEqual([question.content, "Milk goes on the list.\n\n(The changes for this were written. Then the answer broke off.)"]);
    expect(told({ answer: "a1", stopped: true })).toEqual([question.content, "(The changes for this were written. Then the answer broke off.)"]);
    // Without a change it says so, and a text that was only stopped stands as it is.
    expect(told({ error: "HTTP 400", content: "Milk" })).toEqual([question.content, "Milk\n\n(Then the answer broke off.)"]);
    expect(told({ answer: "a1", stopped: true, content: "Milk goes on" })).toEqual([question.content, "Milk goes on"]);
  });

  it("gives back the request of an undo by a word that the model was asked about and the service refused", async () => {
    await enable();
    ok(await boris.put("/api/admin/settings", { aiRuns: false }));
    const chatId = await newChat({ scope: "all" });
    const used = async () => (await boris.get(`${A}/info`)).json().used as number;
    const before = await used();
    reply = refusing;
    expect((await boris.post(`${A}/ask`, { way: "quick", v: 2, chatId, askId: "question-undo-01", question: "Undo that" })).statusCode).toBe(502);
    expect(await used()).toBe(before);
    reply = saying("There is nothing to undo.");
    await followed({ chatId, question: "Undo that" });
    expect(await used()).toBe(before + 1);
  });

  it("knows of an answer that is being written also after the plugin's settings were saved", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    let release = () => {};
    reply = (res, seen) => {
      if (!RESULTS.test(seen.text)) return write(res, `Milk goes on the list.\n<${seen.act}>${JSON.stringify({ ...adding(list, "Milk")(seen), tools: [{ table: "Shopping" }] })}`);
      release = () => write(res, "It holds milk.");
    };
    await sending("/ask", { chatId, askId: "question-saved-01", question: "Add milk to the shopping list and tell me what is on it" });
    await waitFor(() => received.length === 2);
    await enable({ dailyLimit: 50 });
    expect((await became("question-saved-01")).state).toBe("writing");
    const second = await boris.post(`${A}/ask`, { way: "quick", v: 2, chatId, askId: "question-saved-02", question: "Hello" });
    expect([second.statusCode, second.json().error]).toEqual([409, "chat_busy"]);
    release();
    await waitFor(async () => (await became("question-saved-01")).state === "done");
    expect(await messagesOf(chatId)).toMatchObject([{ role: "user" }, { role: "assistant", content: expect.stringContaining("It holds milk."), answer: expect.any(String) }]);
    reply = saying("Hello.");
    expect((await followed({ chatId, question: "Hello" })).text).toBe("Hello.");
  });

  it("keeps no number of a source in an answer that broke off before it told of its sources", async () => {
    await enable();
    const page = await boris.createPage(await boris.personalWorkspace(), "Offer");
    const chatId = await newChat({ scope: "page", pageId: page });
    reply = (res) => write(res, "The offer of the installer is 14,200 euros [1]. It is valid until May, and `items[0]` stays.\nMore of", { finish: "length" });
    const got = await followed({ chatId, askId: "question-number-1", question: "What does the offer say?", title: "Offer", text: "14,200 euros" }, "/chat");
    expect(got.error).toBeTruthy();
    const kept = (await messagesOf(chatId))[1]!;
    expect(kept.content).toBe("The offer of the installer is 14,200 euros. It is valid until May, and `items[0]` stays.\nMore of");
    expect(kept).not.toHaveProperty("sources");
  });

  it("keeps with an answer that broke off after a lookup the open page that its text refers to", async () => {
    await enable();
    const page = await boris.createPage(await boris.personalWorkspace(), "Offer");
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    let text = "";
    reply = (res, seen) => (received.length % 2 === 1 ? write(res, `<${seen.act}>{"tools":[{"table":"Shopping"}]}`) : write(res, text, { finish: "length" }));
    const kept = async (askId: string) => {
      const got = await followed({ chatId, askId, question: "What does the offer say?", openPageId: page }, "/ask");
      expect(got.error).toBeTruthy();
      return (await messagesOf(chatId)).at(-1)!;
    };
    const table = { n: 2, id: list.id, title: "Shopping", cited: false };
    text = "The offer is 14,200 euros [1].\nMore of";
    expect(await kept("question-broke-01")).toMatchObject({ content: text, sources: [{ n: 1, id: page, title: "Offer", cited: true }, table] });
    text = "The offer is 14,200 euros.\nMore of";
    expect((await kept("question-broke-02")).sources).toEqual([table]);
  });

  it("goes on about the page that was open when the question was asked", async () => {
    await withWeb();
    const space = await boris.personalWorkspace();
    const [alpha, beta] = [await boris.createPage(space, "Alpha page"), await boris.createPage(space, "Beta page")];
    const open = () => / title="([^"]*)" open="the page they are reading"/.exec(received.at(-2)!.messages[0]!.content)?.[1] ?? null;
    const question = "Look up when the pool opens and write it on this page";
    reply = searching();
    const chatId = await newChat({ scope: "all" });
    await followed({ chatId, askId: "question-open-01", question, openPageId: alpha });
    await consented({ chatId, askId: "question-open-02", of: "question-open-01", grant: "chat", openPageId: beta });
    expect(open()).toBe("Alpha page");
    // Asked with none open, it is about none.
    const other = await newChat({ scope: "all" });
    await followed({ chatId: other, askId: "question-open-03", question });
    await consented({ chatId: other, askId: "question-open-04", of: "question-open-03", grant: "chat", openPageId: beta });
    expect(open()).toBeNull();
    // The same where conversations aren't kept.
    await enable({ keepChats: false, ...webValues() });
    const messages = [{ role: "user", content: question }];
    await followed({ messages, askId: "question-open-05", openPageId: alpha });
    await followed({ messages, askId: "question-open-06", consentOf: "question-open-05", grant: "chat", openPageId: beta });
    expect(open()).toBe("Alpha page");
  });

  it("says of an answer that was left right after the yes what had been changed before", async () => {
    await withWeb();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    const messages = [{ role: "user", content: WISH }];
    for (const kept of [true, false]) {
      const [askId, next] = [`question-leave-${kept}`, `question-leave-${kept}-1`];
      if (!kept) await enable({ keepChats: false, ...webValues() });
      reply = milkAndPool(list);
      const first = await followed({ ...(kept ? { chatId, question: WISH } : { messages }), askId });
      const rows = await titles(list.id);
      received = [];
      // The first reply has begun, and has said nothing yet.
      reply = (res) => void res.writeHead(200, { "content-type": "text/event-stream" }).write(chunk("Milk"));
      const leave = await sending(kept ? "/consent" : "/ask", { askId: next, grant: "chat", ...(kept ? { chatId, of: askId } : { messages, consentOf: askId }) });
      await waitFor(() => received.length === 1);
      await new Promise((resolve) => setTimeout(resolve, 100));
      leave();
      await waitFor(async () => (await became(next)).state !== "writing");
      expect(await became(next), String(kept)).toMatchObject({ state: "nothing", changed: true, message: { answer: answers(first)[0], answerOf: askId } });
      // Sent once more, it goes on with that.
      reply = milkAndPool(list);
      expect(answers(await followed({ ...(kept ? { chatId, question: WISH } : { messages }), askId: next }))).toEqual(answers(first));
      expect(await titles(list.id)).toEqual(rows);
    }
  });

  it("takes an answer to the card for twelve hours after the question, and takes a card off that can't be answered", async () => {
    await withWeb();
    const HOUR = 3_600_000;
    const chatId = await newChat({ scope: "all" });
    reply = searching();
    await followed({ chatId, askId: "question-hours-01", question: "Does the pool open tomorrow?" });
    const [question] = await messagesOf(chatId);
    const asked = (hours: number) => app.db.$client.prepare("UPDATE plugin_records SET data = json_set(data, '$.at', ?) WHERE id = ?").run(Date.now() - hours * HOUR, question!.id);
    asked(12.1);
    for (const grant of ["no", "chat"]) {
      const late = await consenting({ chatId, askId: "question-hours-02", of: "question-hours-01", grant });
      expect([late.statusCode, late.json().error]).toEqual([409, "consent_gone"]);
      const taken = (await messagesOf(chatId))[1]!;
      expect(taken).toMatchObject({ asked: "web", content: "" });
      expect(taken).not.toHaveProperty("consent");
    }
    const other = await newChat({ scope: "all" });
    await followed({ chatId: other, askId: "question-hours-03", question: "Does the pool open tomorrow?" });
    question!.id = (await messagesOf(other))[0]!.id;
    asked(11.9);
    expect((await consented({ chatId: other, askId: "question-hours-04", of: "question-hours-03", grant: "chat" })).text).toBe("It opens at nine [1].");

    await enable({ keepChats: false, ...webValues() });
    const messages = [{ role: "user", content: "Does the pool open tomorrow?" }];
    await followed({ messages, askId: "question-hours-05" });
    const yes = { way: "quick", v: 2, messages, askId: "question-hours-06", consentOf: "question-hours-05", grant: "chat" };
    app.db.$client.prepare("UPDATE plugin_records SET data = json_set(data, '$.paused.at', ?) WHERE id = 'question-hours-05'").run(Date.now() - 12.1 * HOUR);
    const late = await boris.post(`${A}/ask`, yes);
    expect([late.statusCode, late.json().error]).toEqual([409, "consent_gone"]);
    // Asked again, the new card can be answered, though it goes by the id of the first question.
    const again = await followed({ messages, askId: "question-hours-07", answerOf: "question-hours-05" });
    expect(again.events[0]).toMatchObject({ type: "consent", consent: { of: "question-hours-05" } });
    expect((await followed({ ...yes, askId: "question-hours-08" })).text).toBe("It opens at nine [1].");
  });

  it("takes a yes to the card of a question that was asked again for another search service", async () => {
    await withWeb({ keepChats: false });
    reply = searching();
    const messages = [{ role: "user", content: "When does the pool open?" }];
    await followed({ messages, askId: "question-newhost-1" });
    await enable({ keepChats: false, ...webValues(), webAddress: await standIn() });
    const again = await followed({ messages, askId: "question-newhost-2", answerOf: "question-newhost-1" });
    const { host, of } = again.events[0]!.consent as { host: string; of: string };
    expect([host === new URL(origin).host, of]).toEqual([false, "question-newhost-1"]);
    await followed({ messages, askId: "question-newhost-3", consentOf: of, grant: "chat" });
    expect(searched).toEqual(["pool opening hours"]);
  });
});

describe("AI assistant: an answer that goes on without its reader", () => {
  let n = 0;
  const newId = () => `question-away-${++n}-000`;
  const became = async (askId: string, client = boris) => (await client.get(`${A}/asks/${askId}`)).json() as { state: string; changed: boolean; interrupted?: boolean; message: Record<string, any> | null };
  const chatOf = async (id: string) => (await boris.get(`${A}/chats/${id}`)).json() as { chat: { busy: boolean }; messages: Record<string, any>[] };
  const stop = async (body: object, client = boris) => ok(await client.post(`${A}/stop`, body)).json().stopped as number;
  const used = async () => (await boris.get(`${A}/info`)).json().used as number;
  /** Asks over the network, as a chat that says it finds its answer later: `leave()` closes the connection. */
  const leaving = async (body: object, path = "/ask") => {
    if (!app.server.listening) await app.listen({ port: 0, host: "127.0.0.1" });
    const got = { raw: "", status: 0, over: false };
    const req = http.request(`http://127.0.0.1:${(app.server.address() as AddressInfo).port}${A}${path}`, { method: "POST", headers: { cookie: boris.cookie, "content-type": "application/json" } }, (res) => {
      got.status = res.statusCode ?? 0;
      res.setEncoding("utf8");
      res.on("data", (piece: string) => (got.raw += piece));
      res.on("end", () => (got.over = true));
      res.on("error", () => {});
    });
    req.on("error", () => {});
    req.end(JSON.stringify({ way: "quick", v: 2, stays: true, tz: "Europe/Paris", ...body }));
    return Object.assign(got, { leave: () => void req.destroy() });
  };
  /** A service that has begun its reply to each question, and writes the rest once it is let: `closed` counts the requests that were ended. */
  const slowly = (first: string | null = "The first line is written.\nAnd ") => {
    const at = { asked: 0, closed: 0, finish: [] as ((rest?: string) => void)[] };
    reply = (res) => {
      at.asked++;
      res.on("close", () => !res.writableFinished && at.closed++);
      if (first !== null) res.writeHead(200, { "content-type": "text/event-stream" }).write(chunk(first));
      at.finish.push((rest = "the second.") => {
        if (first === null) res.writeHead(200, { "content-type": "text/event-stream" });
        res.end(`${chunk(rest)}${chunk("", "stop")}data: [DONE]\n\n`);
      });
    };
    return at;
  };
  /** What the plugin counts as being written now, by the kind of its list: whatever became of an answer, nothing of it may stay there. */
  const counted = () => [...((globalThis as Record<symbol, unknown>)[Symbol.for("whispmind.assistant.sets")] as Map<string, { size: number }>)].filter(([key]) => key.startsWith(app.config.dataDir)).map(([, list]) => list.size);
  afterEach(async () => {
    await waitFor(() => counted().every((size) => size === 0));
  });

  it("asks the model on after the person left, and keeps the answer whole", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    let release = () => {};
    let first: Seen | null = null;
    reply = (res, seen) => {
      if (received.length === 1) {
        first = seen;
        return write(res, `Milk goes on the list.\nLet me look at it first.\n<${seen.act}>${JSON.stringify({ tools: [{ table: "Shopping" }] })}`);
      }
      release = () => write(res, `It wasn't there yet.\n<${seen.act}>${JSON.stringify(adding(list, "Milk")(first!))}`);
    };
    const askId = newId();
    const got = await leaving({ chatId, askId, question: "Add milk to the shopping list" });
    await waitFor(() => received.length === 2 && got.raw.includes('"tool"'));
    got.leave();
    await settle();
    // Still being written: the conversation takes no other question, from no window.
    expect(await became(askId)).toMatchObject({ state: "writing" });
    expect((await chatOf(chatId)).chat.busy).toBe(true);
    const second = await boris.post(`${A}/ask`, { way: "quick", v: 2, chatId, askId: newId(), question: "Hello" });
    expect([second.statusCode, second.json().error]).toEqual([409, "chat_busy"]);
    release();
    await waitFor(async () => (await became(askId)).state === "done");
    expect(await titles(list.id)).toEqual(["Milk"]);
    const { chat, messages } = await chatOf(chatId);
    expect([chat.busy, messages.length]).toEqual([false, 2]);
    expect(messages[1]).toMatchObject({ role: "assistant", content: "Milk goes on the list.\nLet me look at it first.\n\nIt wasn't there yet.", way: "quick", v: 2, answer: expect.any(String), ms: expect.any(Number) });
    for (const field of ["stopped", "error"]) expect(messages[1]).not.toHaveProperty(field);
    // Each call counts once, and none of them again.
    expect([received.length, await used()]).toEqual([2, 2]);
    // The same question once more is the same answer.
    const again = await followed({ chatId, askId, question: "Add milk to the shopping list" });
    expect([again.head.again, again.text, received.length, await titles(list.id)]).toEqual([true, messages[1]!.content, 2, ["Milk"]]);
  });

  it("answers and keeps a question whose reader left before the first byte, also where conversations aren't kept", async () => {
    await enable();
    const chatId = await newChat({ scope: "all" });
    for (const body of [{ chatId, question: "What is planned?" }, { messages: [{ role: "user", content: "What is planned?" }] }]) {
      const at = slowly(null);
      const askId = newId();
      const got = await leaving({ ...body, askId });
      await waitFor(() => at.asked === 1);
      got.leave();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(at.closed).toBe(0);
      at.finish[0]!("Nothing is planned.");
      await waitFor(async () => (await became(askId)).state === "done");
      expect((await became(askId)).message).toMatchObject({ content: "Nothing is planned.", way: "quick" });
      expect((await became(askId)).message).not.toHaveProperty("stopped");
    }
    expect(await used()).toBe(2);
  });

  it("is ended by Stop, by its question or in its conversation, with its reader or without, and only by its author", async () => {
    await enable();
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    for (const [by, away] of [["askId", true], ["chatId", true], ["askId", false], ["chatId", false]] as const) {
      const chatId = await newChat({ scope: "all" });
      const at = slowly();
      const askId = newId();
      const got = await leaving({ chatId, askId, question: "What is planned?" });
      await waitFor(() => got.raw.includes("first line"));
      if (away) got.leave();
      await settle();
      const which = by === "askId" ? { askId } : { chatId };
      expect(await stop(which, alice)).toBe(0);
      expect((await became(askId)).state).toBe("writing");
      expect(await stop(which)).toBe(1);
      expect(await stop(which)).toBe(0);
      await waitFor(() => at.closed === 1);
      await waitFor(async () => (await became(askId)).state === "nothing");
      expect(await became(askId)).not.toHaveProperty("left");
      if (!away) await waitFor(() => got.over);
      const { chat, messages } = await chatOf(chatId);
      expect(chat.busy).toBe(false);
      expect(messages[1]).toMatchObject({ role: "assistant", content: "The first line is written.\nAnd", stopped: true });
      expect(messages[1]).not.toHaveProperty("error");
      expect(at.asked).toBe(1);
      // The next question is taken at once.
      reply = saying("Nothing.");
      expect((await followed({ chatId, askId: newId(), question: "And now?" })).text).toBe("Nothing.");
    }
    expect((await boris.post(`${A}/stop`, {})).statusCode).toBe(400);
    expect(await stop({ askId: "never-asked-0001" })).toBe(0);
  });

  it("asks no more for an empty reply once it was stopped, before the reply was over or while it is asked for again", async () => {
    await enable();
    for (const asked of [1, 2]) {
      const [before, at, askId] = [await used(), slowly(""), newId()];
      const got = await leaving({ askId, messages: [{ role: "user", content: "What is planned?" }] });
      await waitFor(() => at.asked === 1);
      if (asked === 2) at.finish[0]!("");
      await waitFor(() => at.asked === asked);
      expect(await stop({ askId })).toBe(1);
      at.finish.at(-1)!("");
      await waitFor(() => got.over);
      await settle();
      expect([at.asked, (await used()) - before], String(asked)).toEqual([asked, asked]);
    }
  });

  it("ends the request to the service when it is stopped before the first byte, and keeps no error", async () => {
    await enable();
    const chatId = await newChat({ scope: "all" });
    const at = slowly(null);
    const askId = newId();
    const got = await leaving({ chatId, askId, question: "What is planned?" });
    await waitFor(() => at.asked === 1);
    expect(await stop({ askId })).toBe(1);
    await waitFor(() => at.closed === 1 && got.over);
    expect([got.status, JSON.parse(got.raw).error]).toEqual([409, "answer_stopped"]);
    expect(await became(askId)).toMatchObject({ state: "nothing", changed: false, message: { content: "", stopped: true } });
    expect((await chatOf(chatId)).messages[1]).not.toHaveProperty("error");
    // The service was asked: it counts, once.
    expect(await used()).toBe(1);
    // Where conversations aren't kept, it is as if it had never come.
    const loose = newId();
    const second = await leaving({ messages: [{ role: "user", content: "What is planned?" }], askId: loose });
    await waitFor(() => at.asked === 2);
    expect(await stop({ askId: loose })).toBe(1);
    await waitFor(() => at.closed === 2 && second.over);
    expect((await boris.get(`${A}/asks/${loose}`)).statusCode).toBe(404);
    expect(await used()).toBe(2);
  });

  it("takes a Stop that comes before its question, and asks the service nothing then", async () => {
    await enable();
    const chatId = await newChat({ scope: "all" });
    const askId = newId();
    expect(await stop({ askId })).toBe(0);
    const got = await leaving({ chatId, askId, question: "What is planned?" });
    await waitFor(() => got.over);
    expect([got.status, received.length, await used()]).toEqual([409, 0, 0]);
    expect(await became(askId)).toMatchObject({ state: "nothing", message: { stopped: true } });
    // It holds for that question once, and for nobody else's.
    reply = saying("Nothing is planned.");
    expect((await followed({ chatId, askId, question: "What is planned?" })).text).toBe("Nothing is planned.");
    // A Stop that comes after the end does nothing to the next time.
    expect(await stop({ askId })).toBe(0);
    expect((await followed({ chatId, askId, question: "What is planned?" })).head).toMatchObject({ again: true });
  });

  it("goes on for two answers of a person at most: a third ends with its reader", async () => {
    await enable();
    const at = slowly();
    const asked: string[] = [];
    for (let i = 0; i < 3; i++) {
      const askId = newId();
      asked.push(askId);
      const got = await leaving({ chatId: await newChat({ scope: "all" }), askId, question: "What is planned?" });
      await waitFor(() => got.raw.includes("first line"));
      got.leave();
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    await waitFor(() => at.closed === 1);
    expect((await Promise.all(asked.map((id) => became(id)))).map((is) => is.state)).toEqual(["writing", "writing", "nothing"]);
    // Nobody pressed Stop: it says so.
    expect(await became(asked[2]!)).toMatchObject({ left: true, message: { stopped: true } });
    for (const finish of at.finish.slice(0, 2)) finish();
    await waitFor(async () => (await became(asked[0]!)).state === "done" && (await became(asked[1]!)).state === "done");
    // There is room again.
    const askId = newId();
    const got = await leaving({ chatId: await newChat({ scope: "all" }), askId, question: "What is planned?" });
    await waitFor(() => got.raw.includes("first line"));
    got.leave();
    await settle();
    at.finish[3]!();
    await waitFor(async () => (await became(askId)).state === "done");
  });

  it("still ends with its reader where the question doesn't say that it stays, or has no way back to its answer", async () => {
    await enable();
    const at = slowly();
    for (const [i, more] of [{ stays: undefined }, { stays: "yes" }, { v: undefined }].entries()) {
      const chatId = await newChat({ scope: "all" });
      const got = await leaving({ chatId, askId: newId(), question: "What is planned?", ...more });
      await waitFor(() => got.raw.includes("first line"));
      got.leave();
      await waitFor(() => at.closed === i + 1);
      await waitFor(async () => (await chatOf(chatId)).messages.length === 2);
      expect((await chatOf(chatId)).messages[1]).toMatchObject({ stopped: true });
    }
  });

  it("goes on, and can be stopped, once the plugin's settings were saved in the middle", async () => {
    await enable();
    const at = slowly();
    const [one, two] = [newId(), newId()];
    const chats = [await newChat({ scope: "all" }), await newChat({ scope: "all" })];
    for (const [i, askId] of [one, two].entries()) {
      const got = await leaving({ chatId: chats[i], askId, question: "What is planned?" });
      await waitFor(() => got.raw.includes("first line"));
      got.leave();
    }
    await settle();
    await enable({ dailyLimit: 50 });
    expect(await stop({ chatId: chats[1] })).toBe(1);
    await waitFor(async () => (await became(two)).state === "nothing");
    at.finish[0]!();
    await waitFor(async () => (await became(one)).state === "done");
    expect((await chatOf(chats[0]!)).messages[1]).toMatchObject({ content: "The first line is written.\nAnd the second." });
  });

  it("ends when its conversation is deleted, and leaves nothing of itself", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    for (const all of [false, true]) {
      const chatId = await newChat({ scope: "all" });
      const at = slowly();
      const askId = newId();
      const got = await leaving({ chatId, askId, question: "Add milk to the shopping list" });
      await waitFor(() => got.raw.includes("first line"));
      got.leave();
      await settle();
      ok(await boris.delete(all ? `${A}/chats` : `${A}/chats/${chatId}`));
      await waitFor(() => at.closed === 1);
      await waitFor(async () => (await boris.get(`${A}/asks/${askId}`)).statusCode === 404);
      // What stays are the person's settings and the day's count of requests and tokens, which are numbers only.
      expect(app.db.$client.prepare("SELECT count(*) AS n FROM plugin_records WHERE plugin_id = 'assistant' AND kind NOT IN ('pref', 'use')").get()).toEqual({ n: 0 });
    }
    expect(await titles(list.id)).toEqual([]);
  });

  it("leaves nothing behind when its author's account is deleted meanwhile", async () => {
    await enable();
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const chatId = await newChat({ scope: "all" }, alice);
    const at = slowly();
    const askId = newId();
    const first = boris;
    boris = alice;
    const got = await leaving({ chatId, askId, question: "What is planned?" });
    boris = first;
    await waitFor(() => got.raw.includes("first line"));
    got.leave();
    await settle();
    const id = await alice.id();
    app.db.delete(users).where(eq(users.id, id)).run();
    at.finish[0]!();
    await waitFor(() => counted().every((size) => size === 0));
    expect(app.db.$client.prepare("SELECT count(*) AS n FROM plugin_records WHERE user_id = ?").get(id)).toEqual({ n: 0 });
  });

  it("frees its conversation and its question also when what it wrote can't be read through at the end", async () => {
    await enable();
    const quick = app.aiRuns.quick;
    vi.spyOn(app.aiRuns, "quick").mockImplementation(async (...args) =>
      Object.assign(await quick(...args), {
        clean: () => {
          throw new Error("out of order");
        },
      }),
    );
    const chatId = await newChat({ scope: "all" });
    for (const body of [{ chatId, question: "What is planned?" }, { messages: [{ role: "user", content: "What is planned?" }] }]) {
      const at = slowly();
      const askId = newId();
      const got = await leaving({ ...body, askId });
      await waitFor(() => got.raw.includes("first line"));
      got.leave();
      await settle();
      expect(await stop({ askId })).toBe(1);
      await waitFor(() => at.closed === 1);
      await waitFor(async () => (await became(askId)).state === "nothing");
      // Nothing of a text that wasn't read through is kept.
      expect((await became(askId)).message).toMatchObject({ content: "", stopped: true });
    }
    expect((await chatOf(chatId)).chat.busy).toBe(false);
  });

  it("says in the person's language why it broke off after they left: the service refused, or its time was over", async () => {
    await enable({ maxSeconds: 10 });
    const chatId = await newChat({ scope: "all" });
    reply = (res, seen) => (received.length === 1 ? write(res, `<${seen.act}>{"tools":[{"table":"Shopping"},{"find":"milk"}]}`) : void at.push(res));
    const at: http.ServerResponse[] = [];
    let askId = newId();
    let got = await leaving({ chatId, askId, question: "What is planned?" });
    await waitFor(() => at.length === 1);
    got.leave();
    await settle();
    at[0]!.writeHead(401, { "content-type": "application/json" }).end('{"error":{"message":"bad key"}}');
    await waitFor(async () => (await became(askId)).state === "nothing");
    expect((await became(askId)).message).toMatchObject({ content: "", error: expect.stringContaining("Le service a refusé la clé") });

    const slow = slowly();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      askId = newId();
      got = await leaving({ chatId, askId, question: "What is planned?" });
      for (let i = 0; i < 400 && !got.raw.includes("first line"); i++) await settle();
      got.leave();
      for (let i = 0; i < 20; i++) await settle();
      await vi.advanceTimersByTimeAsync(9_000);
      expect((await became(askId)).state).toBe("writing");
      await vi.advanceTimersByTimeAsync(1_000);
      for (let i = 0; i < 400 && !slow.closed; i++) await settle();
      expect((await became(askId)).message).toMatchObject({ content: "The first line is written.\nAnd", error: SLOW });
      expect((await chatOf(chatId)).chat.busy).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("tells the person on their devices once what came of an answer that nobody looked for, and nothing of its text", async () => {
    await enable();
    const list = await shopping();
    const told: { title: string; body: string; url: string; tag: string }[] = [];
    const push = vi.spyOn(app.notifier, "push").mockImplementation(async (_userId, payload) => void told.push(payload));
    const later = async (answer: typeof reply, { chatId = "", question = "What is planned?", during = async () => {} }: { chatId?: string; question?: string; during?: (askId: string) => Promise<unknown> } = {}) => {
      let go = () => {};
      let waiting = false;
      reply = (res, seen) => {
        waiting = true;
        go = () => void answer(res, seen);
      };
      const askId = newId();
      const got = await leaving({ ...(chatId ? { chatId, question } : { messages: [{ role: "user", content: question }] }), askId });
      await waitFor(() => waiting);
      got.leave();
      await settle();
      await during(askId);
      go();
      await waitFor(() => counted().every((size) => size === 0));
      return told.splice(0);
    };
    const news = (id: string, title: string, body: string) => [{ title, body, url: "/", tag: `ai-run:${id}` }];
    const chatId = await newChat({ scope: "all" });
    const ready = tIn("fr", "ai.notice.done");
    expect(await later(saying("Hello."), { chatId })).toEqual(news(chatId, ready, tIn("fr", "ai.notice.doneBody")));
    // A change that waits for a press, and one that was made.
    expect(await later(saying("Milk goes on the list.", adding(list, "Milk")), { chatId, question: "Add milk to the shopping list" })).toEqual(news(chatId, tIn("fr", "ai.notice.suggestions", { count: 1 }), tIn("fr", "ai.notice.suggestionsBody")));
    await atOnce();
    expect(await later(saying("Bread goes on the list.", adding(list, "Bread")), { chatId, question: "Add bread to the shopping list" })).toEqual(news(chatId, ready, tIn("fr", "ai.notice.changed")));
    // One that was so already changed nothing, and there is nothing to undo.
    const same = (seen: Seen) => ({ changes: [{ tool: "update_database_row", arguments: { row: seen.ref("Bread"), values: { [list.name]: "Bread" } }, summary: "Bread" }] });
    expect(await later(saying("It is called that.", same), { chatId, question: "Call the bread on the shopping list bread" })).toEqual(news(chatId, ready, tIn("fr", "ai.notice.doneBody")));
    // Butter was added, and bread waits, as it is on the list: it isn't said that nothing changes without a press.
    const both = (seen: Seen) => ({ changes: [{ tool: "add_database_row", arguments: { database: seen.ref("Shopping"), rows: ["Bread", "Butter"].map((title) => ({ values: { [list.name]: title } })) }, summary: "Adds two" }] });
    expect(await later(saying("They go on the list.", both), { chatId, question: "Add bread and butter to the shopping list" })).toEqual(news(chatId, tIn("fr", "ai.notice.suggestions", { count: 1 }), tIn("fr", "ai.notice.partBody")));
    expect(await titles(list.id)).toEqual(["Bread", "Butter"]);
    // Where the rest couldn't be made, nothing waits.
    await tellAnswer(app, await boris.id(), { chatId, kind: "part", count: 0 });
    expect(told.splice(0)).toEqual(news(chatId, ready, tIn("fr", "ai.notice.partBody")));
    // The service refused it, before its first word or in the middle.
    const failed = news(chatId, tIn("fr", "ai.notice.failed"), tIn("fr", "ai.notice.failedBody"));
    expect(await later((res) => void res.writeHead(401, { "content-type": "application/json" }).end("{}"), { chatId })).toEqual(failed);
    expect(await later((res) => write(res, "It is", { finish: "length" }), { chatId })).toEqual(failed);
    // Not when the person stopped it, nor when they are looking for it, in its conversation or by its question.
    expect(await later(saying("Hello."), { chatId, during: (askId) => stop({ askId }) })).toEqual([]);
    expect(await later(saying("Hello."), { chatId, during: (askId) => became(askId) })).toEqual([]);
    expect(await later(saying("Hello."), { chatId, during: () => chatOf(chatId) })).toEqual([]);
    // Nor of a conversation that isn't kept, or that is gone: there is nothing to come back to.
    expect(await later(saying("Hello."))).toEqual([]);
    expect(await later(saying("Hello."), { chatId, during: () => boris.delete(`${A}/chats/${chatId}`) })).toEqual([]);
    // Whoever reads the answer as it comes isn't told of it either.
    reply = saying("Hello.");
    await followed({ chatId: await newChat({ scope: "all" }), question: "Hello", stays: true });
    expect(told).toEqual([]);
    push.mockRestore();
  });

  it("says of an answer that the server was stopped in the middle of that it was", async () => {
    await enable();
    const chatId = await newChat({ scope: "all" });
    reply = saying("Nothing is planned.");
    const askId = newId();
    await followed({ chatId, askId, question: "What is planned?" });
    expect(await became(askId)).not.toHaveProperty("interrupted");
    app.db.$client.prepare("UPDATE plugin_records SET data = json_remove(json_set(data, '$.state', 'writing'), '$.messageId') WHERE kind = 'ask' AND id = ?").run(askId);
    app.db.$client.prepare("DELETE FROM plugin_records WHERE kind = 'msg' AND json_extract(data, '$.role') = 'assistant'").run();
    const message = expect.objectContaining({ role: "assistant", content: "", cut: true, made: false });
    for (let i = 0; i < 2; i++) expect(await became(askId)).toEqual({ state: "nothing", chatId, message, changed: false, interrupted: true });
    // Asked again under the same id, it is answered, and whole.
    await followed({ chatId, askId, question: "What is planned?" });
    expect(await became(askId)).toMatchObject({ state: "done", message: { content: "Nothing is planned." } });
    expect(await became(askId)).not.toHaveProperty("interrupted");
    // The two questions have the reason between them.
    expect((await chatOf(chatId)).messages.map((m) => m.cut ?? m.content)).toEqual(["What is planned?", true, "What is planned?", "Nothing is planned."]);
  });

  /** As the server finds an answer that was being written when it was stopped. */
  const cutOff = (askId: string, ago = 0) => {
    const sql = app.db.$client;
    const { messageId } = JSON.parse((sql.prepare("SELECT data FROM plugin_records WHERE kind = 'ask' AND id = ?").get(askId) as { data: string }).data) as { messageId: string };
    sql.prepare("DELETE FROM plugin_records WHERE kind = 'msg' AND id = ?").run(messageId);
    sql.prepare("UPDATE plugin_records SET data = json_remove(json_set(data, '$.state', 'writing'), '$.messageId'), updated_at = updated_at - ? WHERE kind = 'ask' AND id = ?").run(ago, askId);
    sql.prepare("UPDATE plugin_records SET data = json_set(data, '$.count', json_extract(data, '$.count') - 1) WHERE kind = 'chat'").run();
  };

  it("keeps in the conversation that the server was stopped in the middle of an answer, whoever looks at it first", async () => {
    await enable();
    const chatId = await newChat({ scope: "all" });
    reply = saying("Nothing is planned.");
    const askId = newId();
    await followed({ chatId, askId, question: "What is planned?" });
    const before = (await chatOf(chatId)).chat;
    cutOff(askId);
    // Opened from the history, without asking for the question: the same each time, and by its question.
    const first = await chatOf(chatId);
    expect(first.messages).toEqual([expect.objectContaining({ role: "user" }), expect.objectContaining({ role: "assistant", content: "", cut: true, made: false, answerOf: askId })]);
    // Nothing was written in it now: it keeps its place in the history.
    expect(first.chat).toEqual(before);
    expect(await chatOf(chatId)).toEqual(first);
    expect((await became(askId)).message).toEqual(first.messages[1]);
    // The model isn't told of it, and is asked the question once.
    received = [];
    await followed({ chatId, askId: newId(), question: "What is planned?", answerOf: askId });
    expect(received[0]!.messages.filter((m) => m.role !== "system" && m.content.includes("What is planned?"))).toHaveLength(1);
    expect((await chatOf(chatId)).messages.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant"]);
  });

  it("keeps it also once the question is forgotten, though nobody has looked", async () => {
    await enable();
    const chatId = await newChat({ scope: "all" });
    reply = saying("Nothing is planned.");
    const askId = newId();
    await followed({ chatId, askId, question: "What is planned?" });
    cutOff(askId, 49 * 3_600_000);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await enable({ dailyLimit: 50 });
      vi.advanceTimersByTime(6000);
    } finally {
      vi.useRealTimers();
    }
    expect((await boris.get(`${A}/asks/${askId}`)).statusCode).toBe(404);
    expect((await chatOf(chatId)).messages[1]).toMatchObject({ cut: true, made: false });
  });

  it("takes no answer for cut off that is still being written when the plugin's settings are saved", async () => {
    await enable();
    const chatId = await newChat({ scope: "all" });
    const at = slowly();
    const askId = newId();
    const got = await leaving({ chatId, askId, question: "What is planned?" });
    await waitFor(() => got.raw.includes("first line"));
    await enable({ dailyLimit: 50 });
    for (let i = 0; i < 2; i++) expect(await chatOf(chatId)).toMatchObject({ chat: { busy: true }, messages: [{ role: "user" }] });
    at.finish[0]!();
    await waitFor(async () => (await became(askId)).state === "done");
    const { messages } = await chatOf(chatId);
    expect(messages).toHaveLength(2);
    expect(messages[1]).not.toHaveProperty("cut");
  });

  it("puts an answer in the place of the word that it was cut off, when a server that was just started had said so too early", async () => {
    await enable();
    const chatId = await newChat({ scope: "all" });
    const at = slowly();
    const got = await leaving({ chatId, askId: newId(), question: "What is planned?" });
    await waitFor(() => got.raw.includes("first line"));
    // Another server knows nothing of what this one is writing.
    const sets = (globalThis as Record<symbol, unknown>)[Symbol.for("whispmind.assistant.sets")] as Map<string, Set<string> | Map<string, unknown>>;
    for (const [key, set] of sets) if (key.startsWith(app.config.dataDir) && / (asks|chats)$/.test(key)) set.clear();
    expect((await chatOf(chatId)).messages[1]).toMatchObject({ cut: true });
    at.finish[0]!();
    await waitFor(async () => !(await chatOf(chatId)).messages[1]!.cut);
    const { chat, messages } = (await chatOf(chatId)) as { chat: { count?: number }; messages: Record<string, unknown>[] };
    expect(messages.map((m) => m.content)).toEqual(["What is planned?", "The first line is written.\nAnd the second."]);
    expect(chat.count).toBe(2);
  });
});

describe("AI assistant: what a notice says of an answer", () => {
  const change = (status: string, undo: string | null = null) => ({ proposal: { status, undo } });
  const STATES = {
    made: change("applied", "ready"),
    madeAgain: change("applied", "redone"),
    /** Some of its rows were added, then one was refused. */
    partly: change("failed", "ready"),
    refused: change("failed"),
    waits: change("open"),
    soAlready: change("applied"),
    undone: change("applied", "undone"),
    dismissed: change("dismissed"),
  };
  type State = keyof typeof STATES;
  const kindOf = (...states: State[]) => newsOf({ changes: states.map((state) => STATES[state]) }).kind;

  it("goes by what is true of its changes at that moment", () => {
    expect([newsOf({}), kindOf("soAlready"), kindOf("refused"), kindOf("undone"), kindOf("dismissed"), kindOf("madeAgain")]).toEqual([{ kind: "done", count: 0 }, "done", "done", "done", "done", "done"]);
    expect([kindOf("made"), kindOf("made", "soAlready"), kindOf("made", "undone")]).toEqual(["changed", "changed", "changed"]);
    expect([kindOf("waits"), kindOf("waits", "soAlready"), kindOf("waits", "refused"), kindOf("waits", "undone")]).toEqual(Array(4).fill("suggestions"));
    expect([kindOf("made", "waits"), kindOf("madeAgain", "waits"), kindOf("made", "refused"), kindOf("partly"), kindOf("partly", "waits")]).toEqual(Array(5).fill("part"));
  });

  it("takes nothing for made that only waits, was so already or was taken back, in the browser as on the server", () => {
    const made = ["made", "madeAgain", "partly"];
    for (const some of [someMade, someMadeInBrowser]) {
      expect((Object.keys(STATES) as State[]).filter((state) => some([STATES[state]]))).toEqual(made);
      expect([some([]), some([STATES.waits, STATES.made])]).toEqual([false, true]);
    }
  });

  it("holds for every mix of changes, for an answer that failed and for one that asks", () => {
    const names = Object.keys(STATES) as State[];
    for (let mix = 0; mix < 2 ** names.length; mix++) {
      const states = names.filter((_, i) => mix & (1 << i));
      const has = (...some: State[]) => some.some((state) => states.includes(state));
      const changes = states.map((state) => STATES[state]);
      const count = has("waits") ? 1 : 0;
      const { kind, ...rest } = newsOf({ changes });
      expect(rest).toEqual({ count });
      const there = has("made", "madeAgain", "partly");
      const left = has("waits", "refused", "partly");
      // What each of the sentences claims.
      const claims: Record<string, boolean> = {
        suggestions: count > 0 && !there,
        part: there && left,
        changed: has("made") && !left,
        done: count === 0 && !has("made", "partly"),
      };
      expect(claims[kind], `${kind}: ${states.join(", ")}`).toBe(true);
      expect(newsOf({ error: "The service is overloaded.", changes })).toEqual({ kind: "failed", count });
      expect(newsOf({ consent: { of: "question-0001" }, changes })).toEqual({ kind: "asks", count });
    }
  });
});

describe("AI assistant: how many answers go on without their reader", () => {
  it("is two of a person and eight of everybody, and an answer that is looked for needs no notice", () => {
    const answers = createAnswers({ dataDir: `/nowhere/${Math.random()}` });
    const of = (userId: string, more = {}) => answers.begin({ userId, askId: `question-${Math.random()}`, stays: true, ...more });
    const left = Array.from({ length: 4 }, (_, i) => [of(`p${i}`), of(`p${i}`), of(`p${i}`)]);
    expect(left.map((three) => three.map((one) => one.goesOn()))).toEqual(Array(4).fill([true, true, false]));
    // Said once, it holds; and one that ended makes room.
    expect(left[0]![0]!.goesOn()).toBe(true);
    const ninth = of("p9");
    expect(ninth.goesOn()).toBe(false);
    left[0]![0]!.end();
    expect(ninth.goesOn()).toBe(true);
    expect(of("p8", { stays: false }).goesOn()).toBe(false);

    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const one = left[1]![0]!;
      expect(one.unseen()).toBe(true);
      answers.look("p1", { askId: one.askId });
      answers.look("p2", { askId: left[2]![0]!.askId });
      expect(one.unseen()).toBe(false);
      vi.setSystemTime(Date.now() + LOOKED_WITHIN + 1);
      expect(one.unseen()).toBe(true);
      one.stop();
      expect([one.unseen(), one.goesOn()]).toEqual([false, false]);
      // One whose reader never left is seen as it comes.
      expect(left[1]![2]!.unseen()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
