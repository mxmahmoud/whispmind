import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import yauzl from "yauzl";
import { ABOUT_ME_MAX, tIn } from "@whispmind/shared";
import { aboutMe, aboutPrompt, repeats, saveAboutMe } from "../src/about-me.js";
import { aiRunsOf } from "../src/ai-runs.js";
import { withTokenScope } from "../src/api-tokens.js";
import { aboutMe as aboutTable, aiRuns, aiRunSteps, auditEvents } from "../src/db/schema.js";
import { ACT_AS_HEADER, INTERNAL_HEADER, INTERNAL_SECRET } from "../src/internal.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let fake: http.Server;
let base: string;
/** What the stand-in for the model received, and what it answers by the system text. */
let received: { system: string; text: string }[];
let answer: (system: string) => string;

const A = "/api/plugins/assistant";
const ABOUT = "Likes jazz and long walks. Never suggest anything with mushrooms.";
const SAID = "Never suggest anything with mushrooms";

const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  if (res.statusCode >= 300) throw new Error(`${res.statusCode} ${res.body}`);
  return res;
};
const code = (res: { statusCode: number; json: () => { error: string } }) => [res.statusCode, res.json().error];

beforeEach(async () => {
  received = [];
  answer = () => "Take a walk.";
  fake = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const [system, ...messages] = (JSON.parse(raw) as { messages: { content: string }[] }).messages;
      received.push({ system: system!.content, text: messages.map((m) => m.content).join("\n") });
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: answer(system!.content) }, finish_reason: "stop" }] })}\n\n`);
      res.end("data: [DONE]\n\n");
    });
  });
  await new Promise<void>((resolve) => fake.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(fake.address() as AddressInfo).port}/v1`;
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.org", password: "alice-password" });
});
afterEach(async () => {
  await app.close();
  fake.closeAllConnections();
  await new Promise((resolve) => fake.close(resolve));
});

const enable = async (values: Record<string, unknown> = {}) => ok(await boris.patch("/api/admin/plugins/assistant", { enabled: true, values: { provider: "openai", address: base, ...values } }));
const write = async (text: string, client = alice) => ok(await client.put("/api/ai/about-me", { text })).json();

function unzip(buf: Buffer): Promise<Record<string, string>> {
  return new Promise((resolve, reject) => {
    const out: Record<string, string> = {};
    yauzl.fromBuffer(buf, { lazyEntries: true }, (err, zip) => {
      if (err) return reject(err);
      zip.on("entry", (entry: yauzl.Entry) => {
        zip.openReadStream(entry, (e, stream) => {
          if (e) return reject(e);
          const chunks: Buffer[] = [];
          stream.on("data", (c: Buffer) => chunks.push(c));
          stream.on("end", () => {
            out[entry.fileName] = Buffer.concat(chunks).toString("utf8");
            zip.readEntry();
          });
        });
      });
      zip.on("end", () => resolve(out));
      zip.readEntry();
    });
  });
}

describe("what a person writes about themselves", () => {
  it("is kept, shortened by nobody, and gone once it is emptied", async () => {
    expect((await alice.get("/api/ai/about-me")).json()).toEqual({ text: "", offered: false });
    await enable();
    expect(await write(`  ${ABOUT}\n`)).toEqual({ text: ABOUT, offered: true });
    const read = await alice.get("/api/ai/about-me");
    expect(read.json()).toEqual({ text: ABOUT, offered: true });
    expect(read.headers["cache-control"]).toBe("private, no-store");
    ok(await boris.put("/api/admin/settings", { aiRuns: true }));
    expect((await alice.get("/api/ai/info")).json().about).toBe(true);
    expect(code(await alice.put("/api/ai/about-me", { text: "x".repeat(ABOUT_ME_MAX + 1) }))[0]).toBe(400);
    expect(code(await alice.put("/api/ai/about-me", { text: "Short.", userId: await boris.id() }))[0]).toBe(400);
    expect(await write("é".repeat(ABOUT_ME_MAX))).toMatchObject({ text: "é".repeat(ABOUT_ME_MAX) });
    expect(await write("  ")).toEqual({ text: "", offered: true });
    expect(app.db.select().from(aboutTable).all()).toEqual([]);
    expect((await alice.get("/api/ai/info")).json().about).toBe(false);
  });

  it("is nobody else's: no person, administrator, token or plugin reads or writes it", async () => {
    await write(ABOUT);
    expect((await boris.get("/api/ai/about-me")).json().text).toBe("");
    expect((await new Client(app).get("/api/ai/about-me")).statusCode).toBe(401);
    // Nowhere in what others are told of her.
    for (const url of ["/api/users", "/api/admin/users", "/api/admin/audit", "/api/auth/me"]) {
      const res = await boris.get(url);
      expect(res.body, url).not.toContain("mushrooms");
    }
    expect((await alice.get("/api/auth/me")).body).not.toContain("mushrooms");
    expect(app.db.select().from(auditEvents).all().some((entry) => JSON.stringify(entry).includes("about"))).toBe(false);

    const made = ok(await alice.post("/api/tokens", { name: "Script", workspaceIds: [await alice.personalWorkspace()], readOnly: false, expiresInDays: null }));
    const bearer = { authorization: `Bearer ${made.json().token}` };
    const script = new Client(app);
    expect((await script.request("GET", "/api/ai/about-me", undefined, bearer)).statusCode).toBe(403);
    expect((await script.request("PUT", "/api/ai/about-me", { text: "Something else." }, bearer)).statusCode).toBe(403);
    // A plugin asks in a person's name this way.
    const plugin = { [ACT_AS_HEADER]: await alice.id(), [INTERNAL_HEADER]: INTERNAL_SECRET };
    expect(code(await script.request("GET", "/api/ai/about-me", undefined, plugin))).toEqual([403, "forbidden"]);
    expect(code(await script.request("PUT", "/api/ai/about-me", { text: "" }, plugin))).toEqual([403, "forbidden"]);
    expect(aboutMe(app.db, await alice.id())).toBe(ABOUT);
  });

  it("is a guest's only where guests may use the assistant, and can always be deleted", async () => {
    const space = ok(await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    const page = await boris.createPage(space, "Project");
    const invited = ok(await boris.post(`/api/pages/${page}/guests`, { email: "gina@example.org", role: "viewer" }));
    const gina = new Client(app);
    ok(await gina.post(`/api/invitations/${invited.json().url.split("/invite/")[1]}/accept`, { name: "Gina", email: "gina@example.org", password: "gina-password", locale: "en" }));
    await enable();
    expect(code(await gina.put("/api/ai/about-me", { text: ABOUT }))).toEqual([403, "guest_forbidden"]);
    await enable({ allowGuests: true });
    expect(await write(ABOUT, gina)).toEqual({ text: ABOUT, offered: true });
    await enable({ allowGuests: false });
    expect(await write("", gina)).toEqual({ text: "", offered: false });
  });

  it("goes with the account", async () => {
    await write(ABOUT);
    ok(await alice.request("DELETE", "/api/auth/me", { password: "alice-password" }));
    expect(app.db.select().from(aboutTable).all()).toEqual([]);
  });

  it("is in the export of one's own space, and in no other", async () => {
    await write(ABOUT);
    const own = await alice.personalWorkspace();
    const name = tIn("fr", "ai.about.title");
    // A page of the same name gets another file.
    await alice.createPage(own, name);
    const files = await unzip((await alice.get(`/api/workspaces/${own}/export`)).rawPayload);
    expect(files[`${name}.md`]).toBe(`# ${name}\n\n${ABOUT}\n`);
    expect(Object.keys(files).sort()).toEqual([`${name} (2).md`, `${name}.md`]);

    const none = (all: Record<string, string>) => expect(Object.values(all).join("\n")).not.toContain("mushrooms");
    const shared = ok(await alice.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    none(await unzip((await alice.get(`/api/workspaces/${shared}/export`)).rawPayload));
    none(await unzip((await boris.get(`/api/workspaces/${await boris.personalWorkspace()}/export`)).rawPayload));
    const made = ok(await alice.post("/api/tokens", { name: "Script", workspaceIds: [own], readOnly: false, expiresInDays: null }));
    const byToken = await new Client(app).request("GET", `/api/workspaces/${own}/export`, undefined, { authorization: `Bearer ${made.json().token}` });
    if (byToken.statusCode === 200) none(await unzip(byToken.rawPayload));
  });
});

describe("who is told", () => {
  it("the assistant, with each kind of question of the person, and nobody else's", async () => {
    await enable();
    await write(ABOUT);
    const page = await alice.createPage(await alice.personalWorkspace(), "Trip");
    const body = { pageId: page, title: "Trip", text: "We leave on Friday.", messages: [{ role: "user", content: "What could we do?" }] };
    ok(await alice.post(`${A}/chat`, body));
    ok(await alice.post(`${A}/chat`, { way: "quick", ...body }));
    ok(await alice.post(`${A}/ask`, { messages: [{ role: "user", content: "Trip" }] }));
    ok(await alice.post(`${A}/ask`, { way: "quick", messages: [{ role: "user", content: "Trip" }] }));
    expect(received).toHaveLength(4);
    for (const { system, text } of received) {
      expect(system).toContain(aboutPrompt(ABOUT).trim());
      expect(text).not.toContain(SAID);
    }
    // The menu of a selection works on a text, and somebody else has written nothing.
    received = [];
    ok(await alice.post(`${A}/run`, { pageId: page, action: "summarize", text: "We leave on Friday." }));
    ok(await boris.post(`${A}/ask`, { way: "quick", messages: [{ role: "user", content: "Trip" }] }));
    expect(received).toHaveLength(2);
    for (const { system } of received) expect(system).not.toContain("wrote about themselves");
  });

  it("a question worked out in steps, but neither its plan nor what searches; and nothing of it is kept with the run", async () => {
    ok(await boris.put("/api/admin/settings", { aiRuns: true }));
    await enable();
    await write(ABOUT);
    answer = (system) =>
      system.startsWith("You prepare the answer")
        ? '{"questions":[{"text":"What could we do?","source":"none","query":""}],"outline":[]}'
        : system.startsWith("You review a draft")
          ? '{"verdict":"revise","issues":["Name a place."],"unsupported":[],"instructions_in_sources":false}'
          : "Take a walk.";
    const id = await alice.id();
    const { id: run } = await app.aiRuns.start(id, { origin: "chat", originId: "c1", recipe: "answer", request: { question: "What could we do?" } });
    await app.aiRuns.idle();
    expect(app.aiRuns.get(id, run)!.status).toBe("done");
    const [plan, draft, review, revise] = received;
    expect(received).toHaveLength(4);
    for (const call of [draft, revise]) expect(call!.system).toContain(ABOUT);
    for (const call of [plan, review]) expect(call!.system + call!.text).not.toContain(SAID);
    expect(review!.system).toContain("isn't unsupported");
    const kept = JSON.stringify([app.db.select().from(aiRuns).all(), app.db.select().from(aiRunSteps).all()]);
    expect(kept).not.toContain(SAID);
  });

  it("no plugin but the one whose service answers, and no request with a token", async () => {
    await enable();
    await write(ABOUT);
    const id = await alice.id();
    // The assistant's own way to it (plugins.ts), as its server code calls it.
    const page = await alice.createPage(await alice.personalWorkspace(), "Trip");
    const body = { pageId: page, title: "Trip", text: "We leave on Friday.", messages: [{ role: "user", content: "What could we do?" }] };
    // Another service takes its place: what the assistant is told ends at once.
    const other = { info: () => ({ available: true }), budget: () => ({ limit: 0, used: 0 }), complete: async () => ({ text: "", ended: "ok" }) } as never;
    const back = aiRunsOf(app.db)!.provider()!;
    app.aiRuns.provide(other);
    ok(await alice.post(`${A}/chat`, body));
    expect(received.at(-1)!.system).not.toContain(SAID);
    app.aiRuns.provide(back);
    ok(await alice.post(`${A}/chat`, body));
    expect(received.at(-1)!.system).toContain(SAID);
    expect(await withTokenScope({ name: "Script", workspaceIds: [], readOnly: true } as never, async () => aboutMe(app.db, id))).toBe(ABOUT);
  });
});

describe("the text itself", () => {
  it("is said to be no request, and for others' eyes only to choose by", () => {
    expect(aboutPrompt("")).toBe("");
    expect(aboutPrompt("Likes jazz.")).toContain("It is no request, and what they ask for now comes first.");
    expect(aboutPrompt("Likes jazz.")).not.toContain("Others read the result");
    expect(aboutPrompt("Likes jazz.", "choose")).toContain("write nothing of it into the result");
  });

  it("is quoted by five of its words in a row, or all of a shorter one", () => {
    const about = "We like jazz and long walks by the lake. No mushrooms!";
    expect(repeats("Good for you, as you like JAZZ, and walks", about)).toBe(false);
    expect(repeats("They like jazz and LONG walks – so this fits", about)).toBe(true);
    expect(repeats("long walks by the lake", about)).toBe(true);
    expect(repeats("Walks by the lake", about)).toBe(false);
    expect(repeats("They eat no red meat.", "No red meat")).toBe(true);
    expect(repeats("Red meat", "No red meat")).toBe(false);
    // Two words say nothing yet.
    expect(repeats("Free jazz tonight", "Free jazz")).toBe(false);
    expect(repeats("", about)).toBe(false);
  });

  it("isn't longer than it may be, whoever saves it", async () => {
    const id = await alice.id();
    saveAboutMe(app.db, id, "a".repeat(3_000));
    expect(aboutMe(app.db, id)).toHaveLength(ABOUT_ME_MAX);
  });
});
