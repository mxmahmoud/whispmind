import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { aiRuns, pages } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
// @ts-expect-error plain JavaScript plugin
import { createEngine, mapMessages, withRunLinks } from "../plugins/assistant/client.js";

/** The chat of the assistant starting work in steps (AI runs): the routes of the real plugin with a stand-in of the model,
 * then the browser side apart from the screen. */

let app: FastifyInstance;
let boris: Client;
let space: string;
let fake: http.Server;
let base: string;
/** What the model was sent. */
let received: { system: string; text: string }[];
/** Answers kept back while `hold` is set; `release` gives them. */
let hold: boolean;
let held: (() => void)[];

const A = "/api/plugins/assistant";
const PLAN = JSON.stringify({ questions: [{ text: "When is it planted?", source: "workspace", query: "garden" }], outline: ["The dates"] });
const OK = '{"verdict":"ok","issues":[],"unsupported":[],"instructions_in_sources":false}';

/** What the model answers, by the stage of the run its instructions are for; anything else is an answer of the chat. */
function replyTo(system: string): string {
  if (system.startsWith("You prepare the answer")) return PLAN;
  if (system.startsWith("You review a draft")) return OK;
  if (system.startsWith("You suggest changes")) return '{"proposals":[]}';
  return "The garden is planted in March [1].";
}

beforeEach(async () => {
  received = [];
  hold = false;
  held = [];
  fake = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const messages: { role: string; content: string }[] = JSON.parse(raw || "{}").messages ?? [];
      const system = messages.find((m) => m.role === "system")?.content ?? "";
      received.push({ system, text: messages.filter((m) => m.role !== "system").map((m) => m.content).join("\n") });
      const answer = () => {
        if (res.destroyed) return;
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: replyTo(system) }, finish_reason: null }] })}\n\n`);
        res.end(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`);
      };
      if (hold) held.push(answer);
      else answer();
    });
  });
  await new Promise<void>((resolve) => fake.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
  app = await makeApp();
  boris = await setupAdmin(app);
  space = await boris.personalWorkspace();
});

afterEach(async () => {
  await app.close();
  fake.closeAllConnections();
  await new Promise((resolve) => fake.close(resolve));
});

/** Turns the plugin on with the stand-in model, and AI runs. */
async function enable(values: Record<string, unknown> = {}, settings: Record<string, unknown> = {}) {
  const plugin = await boris.patch("/api/admin/plugins/assistant", { enabled: true, values: { provider: "openai", address: `${base}/v1`, ...values } });
  expect(plugin.statusCode, plugin.body).toBe(200);
  const res = await boris.put("/api/admin/settings", { aiRuns: true, ...settings });
  expect(res.statusCode, res.body).toBe(200);
}

/** A page holding `text`. */
async function page(text: string, title = "Garden", c = boris, workspace = space) {
  const id = await c.createPage(workspace, title);
  const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] };
  app.db.update(pages).set({ contentJson: doc, contentText: text, updatedAt: new Date() }).where(eq(pages.id, id)).run();
  return id;
}

const newChat = async (c: Client, body: Record<string, unknown>) => {
  const res = await c.post(`${A}/chats`, body);
  expect(res.statusCode, res.body).toBe(200);
  return res.json().chat as { id: string };
};
const start = (c: Client, chatId: string, body: Record<string, unknown> = {}) =>
  c.post(`${A}/runs`, { chatId, question: "When is the garden planted?", depth: "standard", web: false, proposals: false, ...body });
const started = async (c: Client, chatId: string, body: Record<string, unknown> = {}) => {
  const res = await start(c, chatId, body);
  expect(res.statusCode, res.body).toBe(200);
  return res.json() as { runId: string; chat: { id: string; count: number; title: string }; messages: Record<string, unknown>[] };
};
const chatOf = async (c: Client, id: string) => (await c.get(`${A}/chats/${id}`)).json();
const listed = async (c: Client) => (await c.get(`${A}/chats`)).json().chats as { id: string; run?: string; count: number }[];
const runRows = () => app.db.select().from(aiRuns).all();
const inputOf = (runId: string) => app.db.select().from(aiRuns).where(eq(aiRuns.id, runId)).get()!.input as { effort?: string; web?: boolean; request: Record<string, unknown> };
const waitFor = async (test: () => boolean, ms = 10_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (test()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error("timed out");
};

describe("AI assistant: work in steps from the chat", () => {
  it("starts a run for a question of a conversation, keeps its id alone, and the run ends with nobody listening", async () => {
    // Questions on everything are off: a run about a page reads that page all the same.
    await enable({ askWorkspace: false });
    const garden = await page("Tomatoes go in the ground on the twelfth of March.");
    const chat = await newChat(boris, { scope: "page", pageId: garden, pageTitle: "Garden" });

    const made = await started(boris, chat.id, { pageTitle: "Garden" });
    expect(made.chat).toMatchObject({ id: chat.id, count: 2, title: "When is the garden planted?" });
    expect(made.messages).toMatchObject([
      { role: "user", content: "When is the garden planted?" },
      { role: "assistant", content: "", runId: made.runId },
    ]);
    const [row] = runRows();
    expect(row).toMatchObject({ id: made.runId, origin: "chat", originId: chat.id, originKey: made.messages[1]!.id });
    expect(inputOf(made.runId).request).toMatchObject({ page: { id: garden }, scope: "page", depth: "standard", web: false, proposals: false, history: [] });

    await app.aiRuns.idle();
    // Over, and not looked at: the history says so.
    expect(await listed(boris)).toMatchObject([{ id: chat.id, run: "unseen" }]);
    const { run } = (await boris.get(`/api/ai/runs/${made.runId}`)).json();
    expect(run).toMatchObject({ status: "done", originId: chat.id });
    expect(run.result.text).toContain("planted in March");
    expect(received.some((r) => r.text.includes("twelfth of March"))).toBe(true);
    expect((await listed(boris))[0]!.run).toBeUndefined();
    expect((await chatOf(boris, chat.id)).messages).toMatchObject([{ role: "user" }, { role: "assistant", content: "", runId: made.runId }]);
  });

  it("sends nothing of the other rows for a question about one row, whether questions on everything are on or off", async () => {
    const made = (await boris.post("/api/databases", { workspaceId: space, parentId: null, title: "Salaries" })).json().database;
    const name = made.properties.find((p: { type: string }) => p.type === "title").id as string;
    const amount = (await boris.post(`/api/databases/${made.id}/properties`, { name: "Amount", type: "number" })).json().property.id as string;
    const rows: string[] = [];
    for (const [title, value] of [["Anna", 4711], ["Bruno", 5822]] as const)
      rows.push((await boris.post(`/api/databases/${made.id}/rows`, { values: { [name]: title, [amount]: value } })).json().row.id);
    for (const askWorkspace of [false, true]) {
      await enable({ askWorkspace });
      received = [];
      const chat = await newChat(boris, { scope: "page", pageId: rows[0]!, pageTitle: "Anna" });
      const { runId } = await started(boris, chat.id, { question: "What do the salaries add up to?", pageTitle: "Anna" });
      await app.aiRuns.idle();
      const { run } = (await boris.get(`/api/ai/runs/${runId}`)).json();
      expect(run.status, run.error).toBe("done");
      expect(received.some((r) => r.text.includes("4711"))).toBe(true);
      expect(received.map((r) => r.text + r.system).join("\n")).not.toMatch(/Bruno|5822|10533|Salaries/);
      expect(run.result.sources.map((s: { id: string }) => s.id)).not.toContain(made.id);
    }
  });

  it("gives a later question what a run answered, without the numbers of its sources", async () => {
    await enable();
    const garden = await page("Tomatoes go in the ground on the twelfth of March.");
    const chat = await newChat(boris, { scope: "page", pageId: garden });
    await started(boris, chat.id);
    await app.aiRuns.idle();

    // A direct answer next.
    received = [];
    const res = await boris.post(`${A}/chat`, { chatId: chat.id, question: "And the beans?", title: "Garden", text: "Beans in May." });
    expect(res.statusCode, res.body).toBe(200);
    expect(received[0]!.text).toContain("When is the garden planted?");
    expect(received[0]!.text).toContain("The garden is planted in March.");

    // Another run: the conversation so far goes with it.
    const next = await started(boris, chat.id, { question: "And the peas?" });
    expect(inputOf(next.runId).request.history).toMatchObject([
      { role: "user", content: "When is the garden planted?" },
      { role: "assistant", content: "The garden is planted in March." },
      { role: "user", content: "And the beans?" },
      { role: "assistant" },
    ]);
    await app.aiRuns.idle();

    // A long message goes with a run as long as the server keeps one, not cut to a quarter of that.
    const long = `And the leeks? ${"They were sown late this year. ".repeat(200)}`.slice(0, 5_000).trim();
    expect((await boris.post(`${A}/chat`, { chatId: chat.id, question: long, title: "Garden", text: "Leeks in June." })).statusCode).toBe(200);
    const last = await started(boris, chat.id, { question: "And the chard?" });
    expect((inputOf(last.runId).request.history as { role: string; content: string }[]).find((m) => m.content.startsWith("And the leeks?"))?.content).toBe(long);
    await app.aiRuns.idle();
  });

  it("runs one at a time in a conversation, and stops and deletes the runs of a deleted conversation", async () => {
    await enable();
    const all = await newChat(boris, { scope: "all" });
    const other = await newChat(boris, { scope: "all" });
    hold = true;
    const first = await started(boris, all.id);
    await waitFor(() => held.length > 0);
    expect((await listed(boris)).find((c) => c.id === all.id)?.run).toBe("working");

    // Refused by the core while the first is at work, with nothing added to the conversation.
    const refused = await start(boris, all.id, { question: "And the peas?" });
    expect(refused.statusCode, refused.body).toBe(409);
    expect(refused.json().error).toBe("ai_run_busy");
    expect((await chatOf(boris, all.id)).messages).toHaveLength(2);

    expect((await boris.delete(`${A}/chats/${all.id}`)).statusCode).toBe(200);
    expect((await boris.get(`/api/ai/runs/${first.runId}`)).statusCode).toBe(404);
    hold = false;
    held.splice(0).forEach((answer) => answer());

    // All together.
    const second = await started(boris, other.id);
    await app.aiRuns.idle();
    expect((await boris.delete(`${A}/chats`)).json()).toEqual({ deleted: 1 });
    expect((await boris.get(`/api/ai/runs/${second.runId}`)).statusCode).toBe(404);
    expect(runRows()).toHaveLength(0);
  });

  it("deletes the runs of a conversation that goes with its page", async () => {
    await enable();
    const garden = await page("Tomatoes in March.");
    const chat = await newChat(boris, { scope: "page", pageId: garden });
    await started(boris, chat.id);
    await app.aiRuns.idle();
    await boris.delete(`/api/pages/${garden}`);
    expect((await boris.delete(`/api/pages/${garden}/permanent`)).statusCode).toBeLessThan(300);
    expect(await listed(boris)).toEqual([]);
    expect(runRows()).toHaveLength(0);
  });

  it("starts nothing that may not be: not kept, not theirs, not readable, runs off", async () => {
    await enable({ askWorkspace: false });
    const garden = await page("Tomatoes in March.");
    const chat = await newChat(boris, { scope: "page", pageId: garden });
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    expect((await start(alice, chat.id)).statusCode).toBe(404);
    expect((await start(boris, "nothing-such")).statusCode).toBe(404);
    expect((await start(boris, chat.id, { question: "  " })).statusCode).toBe(400);

    // The page in the trash: its conversation can't be asked in.
    await boris.delete(`/api/pages/${garden}`);
    expect((await start(boris, chat.id)).statusCode).toBe(404);
    await boris.post(`/api/pages/${garden}/restore`);

    await boris.put("/api/admin/settings", { aiRuns: false });
    const off = await start(boris, chat.id);
    expect([off.statusCode, off.json().error]).toEqual([404, "ai_runs_off"]);
    expect(runRows()).toHaveLength(0);
    expect((await chatOf(boris, chat.id)).messages).toEqual([]);

    await boris.put("/api/admin/settings", { aiRuns: true });
    await enable({ keepChats: false });
    expect((await start(boris, chat.id)).statusCode).toBe(404);
    expect(runRows()).toHaveLength(0);
    expect(received).toHaveLength(0);
  });

  it("asks everything only while questions on everything are on", async () => {
    await enable();
    const chat = await newChat(boris, { scope: "all" });
    await enable({ askWorkspace: false });
    const res = await start(boris, chat.id);
    expect(res.statusCode, res.body).toBe(404);
    expect(res.json().error).toBe("not_enabled");
    expect(runRows()).toHaveLength(0);
  });

  it("lets guests start runs only where allowed, without the web or a choice of effort", async () => {
    await enable({ effortStyle: "openai", allowGuests: true }, { aiWeb: true });
    const team = (await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    const shared = await page("Tomatoes in March.", "Project", boris, team);
    const invited = await boris.post(`/api/pages/${shared}/guests`, { email: "gina@example.org", role: "viewer" });
    const gina = new Client(app);
    const token = invited.json().url.split("/invite/")[1];
    await gina.post(`/api/invitations/${token}/accept`, { name: "Gina", email: "gina@example.org", password: "gina-password", locale: "en" });

    const chat = await newChat(gina, { scope: "page", pageId: shared });
    const refused = await start(gina, chat.id);
    expect(refused.statusCode, refused.body).toBe(403);
    expect(runRows()).toHaveLength(0);

    await boris.put("/api/admin/settings", { aiRunGuests: true });
    const made = await started(gina, chat.id, { web: true, effort: "thorough" });
    expect(inputOf(made.runId)).toMatchObject({ web: false });
    expect(inputOf(made.runId).effort).not.toBe("high");
    await app.aiRuns.idle();

    // A guest the assistant isn't for: not even the conversation.
    await enable({ allowGuests: false });
    expect((await start(gina, chat.id)).statusCode).toBe(403);
  });

  it("passes on the effort chosen, the depth and whether changes may be suggested", async () => {
    await enable({ effortStyle: "openai" });
    const chat = await newChat(boris, { scope: "all" });
    const made = await started(boris, chat.id, { depth: "thorough", proposals: true, effort: "thorough" });
    expect(inputOf(made.runId).effort).toBe("high");
    expect(inputOf(made.runId).request).toMatchObject({ scope: "all", page: null, depth: "thorough", proposals: true });
    await app.aiRuns.idle();
  });
});

describe("AI assistant: work in steps, in the browser", () => {
  const KEPT = { chats: { keep: true, maxMessages: 200 }, efforts: ["default", "thorough"] };
  const refusal = (code: string, message: string) => Object.assign(new Error(message), { code });

  /** An engine of the chat over a fake server; what it asks is recorded. */
  function engineWith(api: (path: string, init?: any) => unknown, info: unknown = KEPT) {
    const calls: { path: string; method: string; body?: any }[] = [];
    const engine = createEngine({
      api: async (path: string, init?: any) => {
        calls.push({ path, method: init?.method ?? "GET", ...(init?.body ? { body: init.body } : {}) });
        return api(path, init);
      },
      stream: async () => {
        throw new Error("nothing is streamed");
      },
      info: () => info,
      texts: { empty: "No answer.", busy: "Busy.", full: "Full." },
    });
    return { engine, calls };
  }
  const CHOICE = { depth: "thorough", web: true, proposals: false, effort: "default" };
  const messages = [
    { id: "q1", role: "user", content: "Plan the garden", at: 1 },
    { id: "a1", role: "assistant", content: "", runId: "run-1", at: 1 },
  ];

  it("keeps the run of a message", () => {
    expect(mapMessages(messages)).toEqual([
      { id: "q1", role: "user", content: "Plan the garden" },
      { id: "a1", role: "assistant", content: "", runId: "run-1" },
    ]);
  });

  it("starts work in steps in a conversation made for the question, and leaves none behind when it is refused", async () => {
    let refuse = false;
    const { engine, calls } = engineWith((path, init) => {
      if (path === "/chats" && init?.method === "POST") return { chat: { id: "c1", title: "" } };
      if (path === "/runs") {
        if (refuse) throw refusal("ai_run_limit", "Too many runs.");
        return { chat: { id: "c1", title: "Plan the garden" }, runId: "run-1", messages };
      }
      return { ok: true };
    });
    const S = engine.session("page:p1", "page", "p1");
    expect(await engine.startRun(S, " Plan the garden ", CHOICE, { title: "Garden" })).toBe(true);
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(["POST /chats", "POST /runs"]);
    expect(calls[1]!.body).toEqual({ chatId: "c1", question: "Plan the garden", askId: expect.stringMatching(/^[A-Za-z0-9-]{8,64}$/), ...CHOICE, pageTitle: "Garden" });
    expect(S).toMatchObject({ chatId: "c1", title: "Plan the garden", starting: false });
    expect(S.messages.at(-1)).toMatchObject({ runId: "run-1" });

    refuse = true;
    const other = engine.session("all", "all", null);
    await expect(engine.startRun(other, "Plan the year", CHOICE)).rejects.toThrow("Too many runs.");
    expect(other).toMatchObject({ chatId: null, messages: [], starting: false });
    expect(calls.at(-1)).toMatchObject({ method: "DELETE", path: "/chats/c1" });
  });

  it("asks for the same run again when the answer to the start was lost, in the same conversation", async () => {
    let lost = true;
    const { engine, calls } = engineWith((path, init) => {
      if (path === "/chats" && init?.method === "POST") return { chat: { id: "c1", title: "" } };
      if (lost) throw refusal("offline", "You're offline.");
      return { chat: { id: "c1", title: "Plan the garden" }, runId: "run-1", messages };
    });
    const S = engine.session("page:p1", "page", "p1");
    await expect(engine.startRun(S, "Plan the garden", CHOICE)).rejects.toThrow("You're offline.");
    // The run may have begun: its conversation isn't deleted, and the server knows the question by its id.
    expect(S.chatId).toBe("c1");
    lost = false;
    expect(await engine.startRun(S, "Plan the garden", CHOICE)).toBe(true);
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(["POST /chats", "POST /runs", "POST /runs"]);
    const ids = () => calls.filter((c) => c.path === "/runs").map((c) => (c.body as { askId: string }).askId);
    expect(ids()[1]).toBe(ids()[0]);
    // Begun: the same words are another question.
    await engine.startRun(S, "Plan the garden", CHOICE);
    expect(ids()[2]).not.toBe(ids()[0]);
  });

  it("starts again when the conversation is gone, and keeps one that is there when only the runs are off", async () => {
    let gone = false;
    const { engine } = engineWith((path, init) => {
      if (path === "/chats" && init?.method === "POST") return { chat: { id: "c1", title: "" } };
      if (path === "/runs") {
        if (gone) throw refusal("not_found", "Not found.");
        if (S.messages.length) throw refusal("ai_runs_off", "An administrator turned AI runs off.");
        return { chat: { id: "c1", title: "Plan the garden" }, runId: "run-1", messages };
      }
      return {};
    });
    const S = engine.session("page:p1", "page", "p1");
    await engine.startRun(S, "Plan the garden", CHOICE);

    // Runs turned off: the conversation is there.
    await expect(engine.startRun(S, "Plan the year", CHOICE)).rejects.toMatchObject({ code: "ai_runs_off" });
    expect(S).toMatchObject({ chatId: "c1", title: "Plan the garden" });
    expect(S.messages).toHaveLength(2);

    // Deleted in another window: the session starts again, so that the next question can be asked.
    gone = true;
    await expect(engine.startRun(S, "Plan the year", CHOICE)).rejects.toMatchObject({ code: "not_found" });
    expect(S).toMatchObject({ chatId: null, title: "", messages: [], starting: false });
  });

  it("starts nothing where conversations aren't kept", async () => {
    const { engine, calls } = engineWith(() => ({}), { chats: { keep: false } });
    expect(await engine.startRun(engine.session("all", "all", null), "Plan", CHOICE)).toBe(false);
    expect(calls).toEqual([]);
  });

  it("shows the conversation whose work is under way in a chat with nothing in it", async () => {
    const chats = [
      { id: "c-other", scope: "page", pageId: "p2", run: "working" },
      { id: "c-old", scope: "page", pageId: "p1" },
      { id: "c-run", scope: "page", pageId: "p1", run: "unseen" },
    ];
    const { engine } = engineWith((path) => (path === "/chats" ? { chats } : { chat: { id: "c-run", title: "Plan" }, messages }));
    await engine.resume("page:p1", "page", "p1");
    expect(engine.session("page:p1", "page", "p1")).toMatchObject({ chatId: "c-run" });

    // Begun anew on purpose: left empty.
    engine.fresh("page:p1");
    await engine.resume("page:p1", "page", "p1");
    expect(engine.session("page:p1", "page", "p1").chatId).toBeNull();
  });

  it("links the pages and web pages an answer refers to when it goes into a page", () => {
    const sources = [
      { n: 1, type: "page", id: "p1", title: "Garden [2026]" },
      { n: 2, type: "web", url: "https://example.org/a (b)", title: "Seeds" },
      { n: 3, type: "help", title: "Help" },
    ];
    expect(withRunLinks("March [1], seeds [2], see [3].", sources, "https://wiki.example")).toBe(
      "March [Garden 2026](https://wiki.example/page/p1), seeds [Seeds](https://example.org/a%20%28b%29), see.",
    );
    // A number with no source stays as written.
    expect(withRunLinks("Item [9].", sources, "https://wiki.example")).toBe("Item [9].");
  });
});
