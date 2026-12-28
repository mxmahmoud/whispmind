import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { AI_QUICK, tIn, type AiProposalPreview, type DatabaseProperty } from "@whispmind/shared";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { isOutside, noteOutside } from "../src/ai-outside.js";
import { isPrivateAddress } from "../src/net.js";
import { aiRuns } from "../src/db/schema.js";
// @ts-expect-error plain JavaScript plugin
import { turnsRead } from "../plugins/assistant/chats.js";
// @ts-expect-error plain JavaScript plugin
import { ERROR_MARK, errorDetail, EVENT_MARK, isSmallModel, SOURCES_MARK, storedAnswer, THINK_EVERY, THINK_MARK } from "../plugins/assistant/server.js";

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
    expect(got.text).toBe("It is 14,200 euros [1][2].");
    expect(got.events).toEqual([{ type: "sources", sources: [{ n: 1, id: page, title: "Heat pump" }] }]);
    // The answer is kept as it was checked at its end: a number that no source has is taken out of it.
    expect((await messagesOf(chatId))[1]).toMatchObject({ content: "It is 14,200 euros [1].", sources: [{ n: 1, id: page, title: "Heat pump" }] });
    // Both calls belong to one question.
    expect((await boris.get(`${A}/info`)).json().used).toBe(1);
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
    expect((await boris.get(`${A}/info`)).json().used).toBe(1);
    // As earlier versions asked for the days: it is still read.
    received = [];
    reply = (res, seen) => (received.length === 1 ? write(res, `<${seen.act}>{"look":"","from":"2031-07-01","to":"2031-07-31"}`) : write(res, /Summer party/.test(seen.text) ? "On 12 July." : "Nothing."));
    expect((await quick({ chatId, question: "And when exactly?" })).text).toBe("On 12 July.");
  });

  it("makes a change at once and looks up the rest: the text of each reply, then all that came of the answer", async () => {
    await enable();
    await atOnce();
    const list = await shopping();
    const chatId = await newChat({ scope: "all" });
    reply = (res, seen) =>
      received.length === 1
        ? write(res, `Milk goes on the list.\n<${seen.act}>${JSON.stringify({ ...adding(list, "Milk")(seen), tools: [{ table: "Shopping" }] })}`)
        : write(res, /^Change 1: made\.$/m.test(seen.text) && /\| Milk \|/.test(seen.text) ? "It holds milk now [1]." : "I can't tell.");
    const got = await quick({ chatId, question: "Add milk to the shopping list, and tell me what is on it then" });
    expect(received).toHaveLength(2);
    // The chat reads no text after the first event: they all come once the text is over, in the order it knows.
    expect(got.text).toBe("Milk goes on the list.\n\nIt holds milk now [1].");
    expect(got.events).toMatchObject([{ type: "changing" }, { type: "sources", sources: [{ n: 1, id: list.id, title: "Shopping" }] }, { type: "changes", changes: [{ proposal: { status: "applied", summary: "Adds Milk" } }] }]);
    expect(got.error).toBeNull();
    expect(await titles(list.id)).toEqual(["Milk"]);
    expect((await messagesOf(chatId))[1]).toMatchObject({ content: "Milk goes on the list.\n\nIt holds milk now [1].", way: "quick", answer: got.events[2]!.answer, sources: [{ n: 1, id: list.id, title: "Shopping" }] });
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
    expect((await messagesOf(chatId))[1]).toMatchObject({ way: "quick", stopped: true, outside: true });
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
  const SLOW = "La réponse a été coupée : elle prenait trop de temps.";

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
        req.end(JSON.stringify({ way: "quick", chatId, question: "Add milk to the shopping list", askId: id(n) }));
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
    const content = { type: "doc", content: [{ type: "pageLink", attrs: { pageId: theirs, title: "Hedges" } }] };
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
});
