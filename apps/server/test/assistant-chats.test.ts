import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { pages } from "../src/db/schema.js";
import { RECORDS_MAX_BYTES } from "../src/plugins.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
// @ts-expect-error plain JavaScript plugin
import { ANSWER_ROOM, answerData, ASKED_WEB, chatTitle, consentKept, CUT_OFF, MAX_CHAT_MESSAGES, newestAnswer, NO_ANSWER, NO_WORDS, turns, turnsRead } from "../plugins/assistant/chats.js";
// @ts-expect-error plain JavaScript plugin
import { DROP_MARK, ERROR_MARK, recorded, SOURCES_MARK, storedAnswer, THINK_MARK } from "../plugins/assistant/server.js";

let app: FastifyInstance;
let boris: Client;
let fake: http.Server;
let base: string;
/** What the fake model received, and how it answers next. */
let received: { url: string; body: any }[];
let reply: (res: http.ServerResponse, body: any) => void;

const A = "/api/plugins/assistant";

const chunk = (content: string, finish: string | null = null) => `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason: finish }] })}\n\n`;
const answerWith =
  (...parts: string[]) =>
  (res: http.ServerResponse) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    for (const p of parts) res.write(chunk(p));
    res.write(`${chunk("", "stop")}data: [DONE]\n\n`);
    res.end();
  };

beforeEach(async () => {
  received = [];
  reply = answerWith("Réponse ", "courte.");
  fake = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = raw ? JSON.parse(raw) : null;
      received.push({ url: req.url ?? "", body });
      reply(res, body);
    });
  });
  await new Promise<void>((resolve) => fake.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
  app = await makeApp();
  boris = await setupAdmin(app);
});

afterEach(async () => {
  await app.close();
  fake.closeAllConnections();
  await new Promise((resolve) => fake.close(resolve));
});

const enable = (values: Record<string, unknown>) => boris.patch("/api/admin/plugins/assistant", { enabled: true, values });
const setText = (id: string, text: string) => app.db.update(pages).set({ contentText: text, updatedAt: new Date() }).where(eq(pages.id, id)).run();
const newChat = async (c: Client, body: Record<string, unknown>) => {
  const res = await c.post(`${A}/chats`, body);
  expect(res.statusCode, res.body).toBe(200);
  return res.json().chat as { id: string; scope: string; pageId: string | null; title: string; effort: string; count: number };
};
/** A streamed answer in a kept conversation: its head (the conversation, sources, help) and its text. */
const parse = (body: string) => {
  expect(body.startsWith(SOURCES_MARK)).toBe(true);
  const nl = body.indexOf("\n");
  return { head: JSON.parse(body.slice(1, nl)), text: body.slice(nl + 1) };
};
const chatOf = async (c: Client, id: string) => (await c.get(`${A}/chats/${id}`)).json();
const modelCalls = () => received.filter((r) => r.url.endsWith("/chat/completions"));
const rows = (where: string, ...args: unknown[]) =>
  (app.db.$client.prepare(`SELECT count(*) AS n FROM plugin_records WHERE plugin_id = 'assistant' AND ${where}`).get(...args) as { n: number }).n;
const waitFor = async (test: () => Promise<boolean> | boolean, ms = 10_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await test()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("timed out");
};

describe("AI assistant: conversations kept on the server", () => {
  it("keeps each person's conversations to themselves", async () => {
    await enable({ provider: "openai", address: `${base}/v1` });
    const ws = await boris.personalWorkspace();
    const page = await boris.createPage(ws, "Notes");
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });

    const all = await newChat(boris, { scope: "all" });
    expect(all).toMatchObject({ scope: "all", pageId: null, title: "", effort: "default", count: 0 });
    const about = await newChat(boris, { scope: "page", pageId: page, pageTitle: "Notes", effort: "thorough" });
    expect(about).toMatchObject({ scope: "page", pageId: page, effort: "thorough" });
    // Whether an effort was chosen in this very conversation is kept only when it is said, as by a choice made there.
    expect(about).not.toHaveProperty("effortChosen");
    expect((await boris.post(`${A}/chats`, { scope: "elsewhere" })).statusCode).toBe(400);
    // A conversation about a page needs a page the person can read.
    const refused = await alice.post(`${A}/chats`, { scope: "page", pageId: page });
    expect(refused.statusCode).toBe(404);
    expect(refused.json().message).toBe("Vous ne pouvez pas lire cette page.");

    // Newest first; filtered by scope and page.
    const listed = (await boris.get(`${A}/chats`)).json();
    expect(listed.chats.map((c: { id: string }) => c.id)).toEqual([about.id, all.id]);
    expect(listed).toMatchObject({ keep: true, max: 500, maxMessages: MAX_CHAT_MESSAGES });
    expect((await boris.get(`${A}/chats?scope=all`)).json().chats.map((c: { id: string }) => c.id)).toEqual([all.id]);
    expect((await boris.get(`${A}/chats?pageId=${page}`)).json().chats.map((c: { id: string }) => c.id)).toEqual([about.id]);

    // Someone else sees nothing of them, and can't reach one by its id.
    expect((await alice.get(`${A}/chats`)).json().chats).toEqual([]);
    expect((await alice.get(`${A}/chats/${all.id}`)).statusCode).toBe(404);
    expect((await alice.patch(`${A}/chats/${all.id}`, { title: "Pris" })).statusCode).toBe(404);
    expect((await alice.delete(`${A}/chats/${all.id}`)).statusCode).toBe(404);
    expect((await alice.post(`${A}/ask`, { chatId: all.id, question: "Quoi ?" })).statusCode).toBe(404);
    expect(modelCalls()).toHaveLength(0);
    expect((await alice.get(`${A}/chats/not%20an%20id`)).statusCode).toBe(404);

    // Renamed, another effort; anything else refused.
    const renamed = (await boris.patch(`${A}/chats/${all.id}`, { title: "  Budget   de l'année ", effort: "fast" })).json().chat;
    expect(renamed).toMatchObject({ id: all.id, title: "Budget de l'année", effort: "fast", effortChosen: true });
    const named = (await boris.patch(`${A}/chats/${about.id}`, { title: "Notes" })).json().chat;
    expect(named).toMatchObject({ title: "Notes", effort: "thorough" });
    expect(named).not.toHaveProperty("effortChosen");
    expect((await boris.patch(`${A}/chats/${all.id}`, { effort: "slow" })).statusCode).toBe(400);
    expect((await boris.patch(`${A}/chats/${all.id}`, { title: 3 })).statusCode).toBe(400);
    expect((await chatOf(boris, all.id)).chat.title).toBe("Budget de l'année");

    // Deleted one by one, or all together; only the person's own.
    const alices = await newChat(alice, { scope: "all" });
    expect((await boris.delete(`${A}/chats/${about.id}`)).json()).toEqual({ ok: true });
    expect((await boris.get(`${A}/chats/${about.id}`)).statusCode).toBe(404);
    expect((await boris.delete(`${A}/chats/${about.id}`)).statusCode).toBe(404);
    await boris.post(`${A}/chats`, { scope: "all" });
    expect((await boris.delete(`${A}/chats`)).json()).toEqual({ deleted: 2 });
    expect((await boris.get(`${A}/chats`)).json().chats).toEqual([]);
    expect(rows("user_id = ?", await boris.id())).toBe(0);
    expect((await alice.get(`${A}/chats`)).json().chats.map((c: { id: string }) => c.id)).toEqual([alices.id]);
  });

  it("keeps the question and its answer, and asks with the conversation so far", async () => {
    await enable({ provider: "openai", address: `${base}/v1` });
    const ws = await boris.personalWorkspace();
    const note = await boris.createPage(ws, "Note");
    setText(note, "Un mot rare : zygomatique.");
    const chat = await newChat(boris, { scope: "all" });

    reply = answerWith("Le mot ", "est rare [1].");
    const first = await boris.post(`${A}/ask`, { chatId: chat.id, question: "Que dit la note sur zygomatique ?" });
    expect(first.statusCode, first.body).toBe(200);
    const a = parse(first.body);
    // The head says the conversation (titled after its first question), the pages cited and the help used.
    expect(a.head.chat).toMatchObject({ id: chat.id, title: "Que dit la note sur zygomatique ?", count: 1 });
    expect(a.head.sources.map((s: { id: string }) => s.id)).toEqual([note]);
    expect(a.head.help).toEqual([]);
    expect(a.text).toBe("Le mot est rare [1].");

    const kept = await chatOf(boris, chat.id);
    expect(kept.chat).toMatchObject({ count: 2, busy: false, title: "Que dit la note sur zygomatique ?" });
    expect(kept.messages.map((m: { role: string; content: string }) => [m.role, m.content])).toEqual([
      ["user", "Que dit la note sur zygomatique ?"],
      ["assistant", "Le mot est rare [1]."],
    ]);
    expect(kept.messages[1].sources.map((s: { id: string }) => s.id)).toEqual([note]);
    expect(kept.messages[1].error).toBeUndefined();

    // The next question goes with the conversation kept, the earlier answer without its numbers.
    reply = answerWith("Oui.");
    const second = await boris.post(`${A}/ask`, { chatId: chat.id, question: "Et zygomatique encore ?", messages: [{ role: "user", content: "ignored" }] });
    expect(parse(second.body).text).toBe("Oui.");
    const sent = modelCalls().pop()!.body.messages;
    expect(sent.map((m: { role: string }) => m.role)).toEqual(["system", "user", "assistant", "user"]);
    expect(sent[1].content).toBe("Que dit la note sur zygomatique ?");
    expect(sent[2].content).toBe("Le mot est rare.");
    expect(sent[3].content).toMatch(/Et zygomatique encore \?$/);
    expect(JSON.stringify(sent)).not.toContain("ignored");
    expect((await chatOf(boris, chat.id)).chat.count).toBe(4);

    // About a page: the page goes with the first question kept, its text sent by the browser each time.
    const about = await newChat(boris, { scope: "page", pageId: note });
    const ask = (question: string) => boris.post(`${A}/chat`, { chatId: about.id, question, title: "Note", text: "Lancement le 12 mars." });
    reply = answerWith("Le 12 mars.");
    const c1 = await ask("Quand ?");
    expect(c1.statusCode, c1.body).toBe(200);
    expect(parse(c1.body)).toMatchObject({ head: { chat: { id: about.id }, sources: [] }, text: "Le 12 mars." });
    reply = answerWith("March 12.");
    await ask("En anglais ?");
    const pageSent = modelCalls().pop()!.body.messages;
    expect(pageSent.map((m: { role: string }) => m.role)).toEqual(["system", "user", "assistant", "user"]);
    expect(pageSent[1].content).toMatch(/^<(page-[0-9a-f]{12}) title="Note">\nLancement le 12 mars\.\n<\/\1>\n\nQuand \?$/);
    expect(pageSent[3].content).toBe("En anglais ?");
    expect((await chatOf(boris, about.id)).chat).toMatchObject({ count: 4, pageTitle: "Note" });

    // A conversation is asked through the route of its scope, with a question.
    expect((await boris.post(`${A}/chat`, { chatId: chat.id, question: "Quoi ?" })).statusCode).toBe(400);
    expect((await boris.post(`${A}/ask`, { chatId: about.id, question: "Quoi ?" })).statusCode).toBe(400);
    expect((await boris.post(`${A}/ask`, { chatId: chat.id, question: "  " })).statusCode).toBe(400);
    expect((await chatOf(boris, chat.id)).chat.count).toBe(4);
  });

  it("keeps an answer the person stopped, and an error, and tells the model that no answer came to a question that failed", async () => {
    await enable({ provider: "openai", address: `${base}/v1`, askWorkspace: true });
    const page = await boris.createPage(await boris.personalWorkspace(), "Notes");
    const chat = await newChat(boris, { scope: "page", pageId: page });

    // The service refuses: the error is kept as the answer, and the request of the day given back.
    reply = (res) => {
      res.writeHead(401, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "bad key" } }));
    };
    const refused = await boris.post(`${A}/chat`, { chatId: chat.id, question: "Première ?", text: "Texte." });
    expect(refused.statusCode).toBe(502);
    expect((await boris.get(`${A}/info`)).json().used).toBe(0);
    let kept = (await chatOf(boris, chat.id)).messages;
    expect(kept.map((m: { role: string }) => m.role)).toEqual(["user", "assistant"]);
    expect(kept[1]).toMatchObject({ content: "", error: refused.json().message });

    // The person leaves while the answer is written: what came is kept, marked as stopped.
    reply = (res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(chunk("Début "));
    };
    const address = await app.listen({ port: 0, host: "127.0.0.1" });
    const firstBytes = await new Promise<string>((resolve, reject) => {
      const req = http.request(`${address}${A}/chat`, { method: "POST", headers: { "content-type": "application/json", cookie: boris.cookie } }, (res) => {
        res.setEncoding("utf8");
        let got = "";
        res.on("data", (d: string) => {
          got += d;
          if (got.includes("Début")) {
            req.destroy();
            resolve(got);
          }
        });
        res.on("error", () => {});
      });
      req.on("error", reject);
      req.end(JSON.stringify({ chatId: chat.id, question: "Deuxième ?", text: "Texte." }));
    });
    expect(firstBytes.startsWith(SOURCES_MARK)).toBe(true);
    await waitFor(async () => (await chatOf(boris, chat.id)).messages.length === 4);
    kept = (await chatOf(boris, chat.id)).messages;
    expect(kept[3]).toMatchObject({ role: "assistant", content: "Début ", stopped: true });
    expect(kept[3].error).toBeUndefined();
    expect((await chatOf(boris, chat.id)).chat.busy).toBe(false);

    // The next question goes with the stopped answer, and with the one that failed: "try again" may be about it.
    reply = answerWith("Suite.");
    const third = await boris.post(`${A}/chat`, { chatId: chat.id, question: "Troisième ?", text: "Texte." });
    expect(third.statusCode, third.body).toBe(200);
    const sent = modelCalls().pop()!.body.messages;
    expect(sent.map((m: { role: string; content: string }) => [m.role, m.content.replace(/^<page-[\s\S]*?\n\n/, "")])).toEqual([
      ["system", expect.any(String)],
      ["user", "Première ?"],
      ["assistant", NO_ANSWER],
      ["user", "Deuxième ?"],
      ["assistant", "Début "],
      ["user", "Troisième ?"],
    ]);
    // Asked again in the same words, it is given once.
    expect((await boris.post(`${A}/chat`, { chatId: chat.id, question: "Première ?", text: "Texte." })).statusCode).toBe(200);
    const again = modelCalls().pop()!.body.messages as { content: string }[];
    expect([again.filter((m) => m.content.endsWith("Première ?")).length, again.some((m) => m.content === NO_ANSWER)]).toEqual([1, false]);
  }, 20_000);

  it("ends the request to the service when the person leaves before its first byte, and keeps that it was stopped", async () => {
    await enable({ provider: "openai", address: `${base}/v1` });
    const page = await boris.createPage(await boris.personalWorkspace(), "Notes");
    const chat = await newChat(boris, { scope: "page", pageId: page });
    const address = await app.listen({ port: 0, host: "127.0.0.1" });
    let closed = 0;
    // The service has the question and says nothing yet.
    reply = (res) => void res.on("close", () => closed++);
    const asked = [
      ["/run", { action: "summarize", pageId: page, text: "Du texte." }],
      ["/chat", { pageId: page, title: "Notes", text: "Texte.", messages: [{ role: "user", content: "Quoi ?" }] }],
      ["/chat", { chatId: chat.id, question: "Quoi ?", text: "Texte." }],
      ["/chat", { chatId: chat.id, question: "Quoi donc ?", text: "Texte.", way: "quick" }],
    ] as const;
    for (const [i, [path, body]] of asked.entries()) {
      const req = http.request(`${address}${A}${path}`, { method: "POST", headers: { "content-type": "application/json", cookie: boris.cookie } });
      req.on("error", () => {});
      req.end(JSON.stringify(body));
      await waitFor(() => modelCalls().length === i + 1);
      expect(closed).toBe(i);
      req.destroy();
      await waitFor(() => closed === i + 1);
    }
    await waitFor(async () => (await chatOf(boris, chat.id)).messages.length === 4);
    const { chat: head, messages } = await chatOf(boris, chat.id);
    expect(head.busy).toBe(false);
    // Stopped, and no error of the service's.
    for (const i of [1, 3]) {
      expect(messages[i]).toMatchObject({ role: "assistant", content: "", stopped: true });
      expect(messages[i]).not.toHaveProperty("error");
    }
    // The service was asked: each counts once.
    expect((await boris.get(`${A}/info`)).json().used).toBe(4);
  });

  it("takes one question at a time in a conversation", async () => {
    await enable({ provider: "openai", address: `${base}/v1` });
    const ws = await boris.personalWorkspace();
    setText(await boris.createPage(ws, "Note"), "Un mot rare : zygomatique.");
    const chat = await newChat(boris, { scope: "all" });
    const other = await newChat(boris, { scope: "all" });
    let release = () => {};
    reply = (res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(chunk("Lent "));
      release = () => {
        res.write(`${chunk("mais fini.", "stop")}data: [DONE]\n\n`);
        res.end();
      };
    };
    const slow = boris.post(`${A}/ask`, { chatId: chat.id, question: "zygomatique ?" });
    await waitFor(() => modelCalls().length === 1);
    expect((await chatOf(boris, chat.id)).chat.busy).toBe(true);
    const again = await boris.post(`${A}/ask`, { chatId: chat.id, question: "zygomatique encore ?" });
    expect(again.statusCode).toBe(409);
    expect(again.json()).toMatchObject({ error: "chat_busy" });
    expect(modelCalls()).toHaveLength(1);
    // Another conversation of the same person is free.
    reply = answerWith("Vite.");
    expect(parse((await boris.post(`${A}/ask`, { chatId: other.id, question: "zygomatique ?" })).body).text).toBe("Vite.");

    release();
    expect(parse((await slow).body).text).toBe("Lent mais fini.");
    expect((await chatOf(boris, chat.id)).messages.map((m: { content: string }) => m.content)).toEqual(["zygomatique ?", "Lent mais fini."]);
    reply = answerWith("Encore.");
    expect((await boris.post(`${A}/ask`, { chatId: chat.id, question: "zygomatique encore ?" })).statusCode).toBe(200);
  }, 20_000);

  it("refuses a question before asking the model when the conversation or the person's records are full", async () => {
    await enable({ provider: "openai", address: `${base}/v1` });
    const borisId = await boris.id();
    const page = await boris.createPage(await boris.personalWorkspace(), "Notes");
    const chat = await newChat(boris, { scope: "page", pageId: page });
    const fill = (n: number, kind: string, parent: string | null, size = 1) =>
      app.db.$client
        .prepare(
          `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
           INSERT INTO plugin_records (plugin_id, user_id, kind, id, parent, data, size, created_at, updated_at)
           SELECT 'assistant', ?, ?, ? || i, ?, '{"role":"user","content":"x"}', ?, i, i FROM n`,
        )
        .run(n, borisId, kind, `${kind}-${parent ?? "none"}-`, parent, size);
    const ask = (chatId: string) => boris.post(`${A}/chat`, { chatId, question: "Encore ?", text: "Texte." });

    // Room for one more question and its answer, then no more.
    fill(MAX_CHAT_MESSAGES - 2, "msg", chat.id);
    expect((await ask(chat.id)).statusCode).toBe(200);
    const full = await ask(chat.id);
    expect(full.statusCode).toBe(409);
    expect(full.json()).toMatchObject({ error: "chat_full" });
    expect(full.json().message).toContain("200");
    expect(modelCalls()).toHaveLength(1);

    // Less room left than the longest answer takes: nothing is asked, nothing counted.
    const other = await newChat(boris, { scope: "page", pageId: page });
    fill(1, "filler", null, RECORDS_MAX_BYTES - ANSWER_ROOM);
    const room = await ask(other.id);
    expect(room.statusCode).toBe(409);
    expect(room.json()).toMatchObject({ error: "chat_storage_full" });
    expect(modelCalls()).toHaveLength(1);
    expect((await boris.get(`${A}/info`)).json().used).toBe(1);
    expect((await chatOf(boris, other.id)).messages).toEqual([]);
  });

  it("hides a conversation while its page can't be read, brings it back with the page, and deletes it with the page", async () => {
    await enable({ provider: "openai", address: `${base}/v1` });
    const ws = (await boris.post("/api/workspaces", { name: "Équipe" })).json().workspace.id as string;
    const page = await boris.createPage(ws, "Projet");
    setText(page, "Le projet zygomatique avance.");
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    expect((await boris.put(`/api/pages/${page}/shares`, { userId: await alice.id(), role: "viewer" })).statusCode).toBeLessThan(300);

    const about = await newChat(alice, { scope: "page", pageId: page });
    expect((await alice.post(`${A}/chat`, { chatId: about.id, question: "Où en est-il ?", text: "Texte." })).statusCode).toBe(200);
    // An answer about everything that cited the page.
    const all = await newChat(alice, { scope: "all" });
    expect(parse((await alice.post(`${A}/ask`, { chatId: all.id, question: "zygomatique ?" })).body).head.sources[0].id).toBe(page);

    await boris.delete(`/api/pages/${page}`);
    // In the trash: hidden, not asked in, but kept.
    expect((await alice.get(`${A}/chats`)).json().chats.map((c: { id: string }) => c.id)).toEqual([all.id]);
    expect((await alice.get(`${A}/chats/${about.id}`)).statusCode).toBe(404);
    expect((await alice.post(`${A}/chat`, { chatId: about.id, question: "Et alors ?", text: "Texte." })).statusCode).toBe(404);
    expect((await alice.patch(`${A}/chats/${about.id}`, { title: "Caché" })).statusCode).toBe(404);
    expect(rows("kind = 'msg' AND parent = ?", about.id)).toBe(2);
    // The page cited loses its link, not its number and title.
    const cited = (await chatOf(alice, all.id)).messages[1].sources;
    expect(cited).toEqual([{ n: 1, title: "Projet", gone: true }]);

    // Back from the trash: back in the list, with its messages, and the link back.
    expect((await boris.post(`/api/pages/${page}/restore`)).statusCode).toBe(200);
    expect((await alice.get(`${A}/chats`)).json().chats.map((c: { id: string }) => c.id)).toEqual([all.id, about.id]);
    expect((await chatOf(alice, about.id)).messages).toHaveLength(2);
    expect((await chatOf(alice, all.id)).messages[1].sources[0].id).toBe(page);

    // Deleted for good: the conversation goes with it, its messages too.
    await boris.delete(`/api/pages/${page}`);
    expect((await boris.delete(`/api/pages/${page}/permanent`)).statusCode).toBeLessThan(300);
    expect((await alice.get(`${A}/chats`)).json().chats.map((c: { id: string }) => c.id)).toEqual([all.id]);
    expect(rows("kind = 'chat' AND id = ?", about.id)).toBe(0);
    expect(rows("kind = 'msg' AND parent = ?", about.id)).toBe(0);
    expect((await alice.delete(`${A}/chats/${about.id}`)).statusCode).toBe(404);
  });

  it("deletes conversations left alone longer than the age limit, and keeps none when told not to", async () => {
    await enable({ provider: "openai", address: `${base}/v1`, chatRetentionDays: 30 });
    expect((await boris.get(`${A}/info`)).json().chats).toEqual({ keep: true, max: 500, maxMessages: MAX_CHAT_MESSAGES, days: 30 });
    const old = await newChat(boris, { scope: "all" });
    const recent = await newChat(boris, { scope: "all" });
    const head = app.db.$client.prepare(`SELECT data FROM plugin_records WHERE kind = 'chat' AND id = ?`).get(old.id) as { data: string };
    const data = { ...JSON.parse(head.data), lastAt: Date.now() - 31 * 86_400_000 };
    app.db.$client.prepare(`UPDATE plugin_records SET data = ? WHERE kind = 'chat' AND id = ?`).run(JSON.stringify(data), old.id);
    expect((await boris.get(`${A}/chats`)).json().chats.map((c: { id: string }) => c.id)).toEqual([recent.id]);
    expect(rows("kind = 'chat' AND id = ?", old.id)).toBe(0);

    // Not kept: no new conversation, none asked in; those kept can still be read and deleted.
    await enable({ keepChats: false });
    expect((await boris.get(`${A}/info`)).json().chats.keep).toBe(false);
    const refused = await boris.post(`${A}/chats`, { scope: "all" });
    expect(refused.statusCode).toBe(404);
    expect(refused.json().message).toBe("Les conversations ne sont pas conservées sur ce serveur.");
    expect((await boris.post(`${A}/ask`, { chatId: recent.id, question: "Quoi ?" })).statusCode).toBe(404);
    expect((await boris.get(`${A}/chats`)).json()).toMatchObject({ keep: false, chats: [{ id: recent.id }] });
    expect((await boris.get(`${A}/chats/${recent.id}`)).statusCode).toBe(200);
    expect((await boris.delete(`${A}/chats/${recent.id}`)).statusCode).toBe(200);
    // The conversation of the browser still works.
    const setTextPage = await boris.createPage(await boris.personalWorkspace(), "Note");
    setText(setTextPage, "zygomatique");
    expect((await boris.post(`${A}/ask`, { messages: [{ role: "user", content: "zygomatique ?" }] })).statusCode).toBe(200);
  });

  it("keeps guests out of conversations unless they may use the assistant", async () => {
    await enable({ provider: "openai", address: `${base}/v1` });
    const ws = (await boris.post("/api/workspaces", { name: "Équipe" })).json().workspace.id as string;
    const shared = await boris.createPage(ws, "Projet client");
    const res = await boris.post(`/api/pages/${shared}/guests`, { email: "gina@example.org", role: "viewer" });
    const gina = new Client(app);
    const token = res.json().url.split("/invite/")[1];
    await gina.post(`/api/invitations/${token}/accept`, { name: "Gina", email: "gina@example.org", password: "gina-password", locale: "fr" });
    expect((await gina.get(`${A}/chats`)).statusCode).toBe(403);
    expect((await gina.post(`${A}/chats`, { scope: "page", pageId: shared })).statusCode).toBe(403);
    await enable({ allowGuests: true });
    const chat = await newChat(gina, { scope: "page", pageId: shared });
    expect((await gina.post(`${A}/chat`, { chatId: chat.id, question: "Quoi ?", text: "Texte." })).statusCode).toBe(200);
    expect((await gina.get(`${A}/chats`)).json().chats).toHaveLength(1);
  });
});

describe("AI assistant: what is kept of an answer", () => {
  it("keeps the text without the head and the marks, the error, or what came before a stop", () => {
    const head = `${SOURCES_MARK}${JSON.stringify({ sources: [] })}\n`;
    expect(storedAnswer(`${head}${THINK_MARK}${THINK_MARK}Bonjour.`)).toEqual({ content: "Bonjour." });
    expect(storedAnswer(`Début${ERROR_MARK}Trop long`)).toEqual({ content: "Début", error: "Trop long" });
    expect(storedAnswer(`Début${ERROR_MARK}${DROP_MARK}Refusé`)).toEqual({ content: "", error: "Refusé" });
    expect(storedAnswer(`Début${ERROR_MARK}socket hang up`, true)).toEqual({ content: "Début", stopped: true });
    expect(storedAnswer(head.slice(0, 5), true)).toEqual({ content: "", stopped: true });
    // An answer that says at its end what its text is keeps that one, whatever was written before.
    const final = `\u0005${JSON.stringify({ type: "final", text: "Bonjour [1]." })}\n`;
    expect(storedAnswer(`${head}Bonjour [1][7].${final}`)).toEqual({ content: "Bonjour [1]." });
    expect(storedAnswer(`${head}Bonjour [1][7].${final}${ERROR_MARK}Trop long`)).toEqual({ content: "Bonjour [1].", error: "Trop long" });
    // Words that were taken back on the way aren't kept either, also when the answer never came to its end.
    const unsaid = (text: string) => `\u0005${JSON.stringify({ type: "unsaid", text })}\n`;
    expect(storedAnswer(`${head}Je coche.${unsaid("")}Voici la liste.${ERROR_MARK}Trop long`)).toEqual({ content: "Voici la liste.", error: "Trop long" });
    expect(storedAnswer(`${head}Voici.\n\nJe coche.${unsaid("Voici.")}\n\nEt`, true)).toEqual({ content: "Voici.\n\nEt", stopped: true });
  });

  it("keeps an answer once, when it ends, when the person leaves, even before it began", async () => {
    const kept: [string, boolean][] = [];
    const keep = (raw: string, stopped: boolean) => kept.push([raw, stopped]);
    async function* pieces() {
      yield "a";
      yield "b";
    }
    const whole = recorded(pieces(), keep);
    const read: string[] = [];
    for await (const p of whole) read.push(p);
    expect(read).toEqual(["a", "b"]);
    expect(kept).toEqual([["ab", false]]);

    const left = recorded(pieces(), keep);
    await left.next();
    await left.return(undefined);
    await left.return(undefined);
    expect(kept[1]).toEqual(["a", true]);

    // Left before anything was read: a generator that never started runs no clean-up of its own.
    let cleaned = 0;
    const source: any = {
      [Symbol.asyncIterator]: () => source,
      next: async () => ({ done: false, value: "x" }),
      return: async () => (cleaned++, { done: true }),
    };
    await recorded(source, keep).return(undefined);
    expect(kept[2]).toEqual(["", true]);
    expect(cleaned).toBe(1);
    expect(kept).toHaveLength(3);

    // What keeping throws stays there.
    const broken = recorded(pieces(), () => {
      throw new Error("no room");
    });
    for await (const _ of broken) void _;
  });

  it("titles a conversation after its first question, and gives the model the turns that were answered, or that failed", () => {
    expect(chatTitle("\n  Combien   coûte la toiture ?\nEt le reste ?")).toBe("Combien coûte la toiture ?");
    const long = `${"mot ".repeat(30)}fin`;
    expect(chatTitle(long).length).toBeLessThanOrEqual(80);
    expect(chatTitle(long).endsWith("…")).toBe(true);
    expect(chatTitle("😀".repeat(60)).endsWith("\uD83D…")).toBe(false);
    expect(chatTitle("   ")).toBe("");
    expect(
      turns([
        { role: "user", content: "1" },
        { role: "assistant", content: "un" },
        { role: "user", content: "2" },
        { role: "assistant", content: "", error: "Refusé" },
        { role: "user", content: "3" },
        { role: "assistant", content: "trois en partie", stopped: true },
        { role: "user", content: "4" },
        { role: "assistant", content: "   " },
        { role: "user", content: "5" },
        { role: "assistant", content: "cinq en", error: "Coupé" },
        { role: "user", content: "6" },
        { role: "assistant", content: "", way: "quick", answer: "a1" },
        { role: "user", content: "7" },
      ]),
    ).toEqual([
      { role: "user", content: "1" },
      { role: "assistant", content: "un" },
      { role: "user", content: "2" },
      { role: "assistant", content: NO_ANSWER },
      { role: "user", content: "3" },
      { role: "assistant", content: "trois en partie" },
      { role: "user", content: "5" },
      { role: "assistant", content: `cinq en\n\n${CUT_OFF}` },
      { role: "user", content: "6" },
      { role: "assistant", content: NO_WORDS },
    ]);
    // Asked again, now or later on, the one that failed is given once.
    const failed = [{ role: "user", content: "2" }, { role: "assistant", content: "", error: "Refusé", way: "quick" }];
    expect(turns([...failed, { role: "user", content: " 2 " }, { role: "assistant", content: "deux" }])).toEqual([{ role: "user", content: " 2 " }, { role: "assistant", content: "deux" }]);
    expect(turns([failed[0], { role: "assistant", content: "", way: "quick", cut: true, made: false }])).toEqual([{ role: "user", content: "2" }, { role: "assistant", content: NO_ANSWER }]);
    expect([turns(failed, "2"), turns(failed, "Encore")]).toEqual([[], [{ role: "user", content: "2" }, { role: "assistant", content: NO_ANSWER }]]);
    // Those are the app's own words, and nothing that the person could go on from ("add it anyway").
    expect(turnsRead(failed)).toEqual([{ role: "user", content: "2" }, { role: "assistant", content: NO_ANSWER, outside: false }]);
    expect(newestAnswer([{ role: "user", content: "1" }, { role: "assistant", content: "un", answer: "a1" }, ...failed])).toBe("a1");
  });

  it("keeps the question an answer stopped with in place of its text, and tells the model that the assistant had asked", () => {
    const consent = { kind: "web", host: "search.example.org", queries: ["pool opening hours"], pages: ["pool.example.org"], of: "question-0001" };
    // No text beside it, whatever was written, and no sources: it is no answer yet.
    expect(answerData({ content: "Let me look.", way: "quick", v: 2, consent, answer: "answer-1", sources: [{ n: 1, id: "page-1", title: "Pool" }] }, 5)).toEqual({
      role: "assistant",
      content: "",
      at: 5,
      way: "quick",
      v: 2,
      answer: "answer-1",
      consent,
      outside: true,
    });
    // Only of an answer that can stop, and only what a card shows: a few searches and sites, each of a line's length.
    expect(answerData({ content: "Fine.", consent }, 5)).toEqual({ role: "assistant", content: "Fine.", at: 5 });
    expect(consentKept({ ...consent, host: "", queries: [...Array(12).fill("w".repeat(300)), 7, " "], pages: "pool.example.org", more: true })).toEqual({
      kind: "web",
      host: null,
      queries: Array(8).fill("w".repeat(200)),
      pages: [],
      of: "question-0001",
    });
    for (const none of [null, "web", { kind: "mail", of: "question-0001" }, { kind: "web" }, { kind: "web", of: "no id!" }]) expect(consentKept(none)).toBeNull();

    const asked = { role: "user", content: "When does the pool open?" };
    const waiting = { role: "assistant", content: "", way: "quick", v: 2, consent, outside: false };
    const list = [asked, waiting, { role: "user", content: "And the list?" }, { role: "assistant", content: "Milk.", way: "quick", outside: false }];
    expect(turns(list)).toEqual([asked, { role: "assistant", content: ASKED_WEB }, { role: "user", content: "And the list?" }, { role: "assistant", content: "Milk." }]);
    // With what each had read, which is known of the one that asked too.
    expect(turnsRead(list)).toEqual([asked, { role: "assistant", content: ASKED_WEB, outside: false }, { role: "user", content: "And the list?" }, { role: "assistant", content: "Milk.", outside: false }]);
    // One that failed says so, whatever it had asked.
    expect(turns([asked, { ...waiting, error: "Refused" }])).toEqual([asked, { role: "assistant", content: NO_ANSWER }]);
    // Once another question has followed, the message says only that it had asked: the model is told the same.
    const { consent: _, ...once } = { ...waiting, asked: "web" };
    expect(turns([asked, once, ...list.slice(2)])).toEqual(turns(list));
    expect(turns([asked, { ...once, asked: "something" }])).toEqual([]);
  });
});
