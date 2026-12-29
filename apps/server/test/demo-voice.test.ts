import type http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { tIn, type AiProposalPreview, type DatabaseProperty } from "@whispmind/shared";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
// @ts-expect-error plain JavaScript plugin
import { ERROR_MARK, EVENT_MARK } from "../plugins/assistant/server.js";

/**
 * The clip "voice" of the README is filmed with the stand-in of "ask" as the AI service (see demo-ask.test.ts) and one for the
 * speech service, which has recordings of what is said in the scene and of nothing else. What the scene says is said here to the
 * real chat, and what the app says itself is compared with those recordings: when one of these sentences changes, it has to be
 * recorded anew.
 */

interface Said {
  text: string;
  file: string;
}

let app: FastifyInstance;
let boris: Client;
let mia: Client;
let service: http.Server;
let speech: http.Server;
let spoken: { ASKED: Said[]; sentencesOf: (text: string) => Said[]; secondsOf: (one: Said) => number };

const A = "/api/plugins/assistant";
const demos = (file: string) => import(new URL(`../../../scripts/demos/${file}`, import.meta.url).href);
const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  if (res.statusCode >= 300) throw new Error(`${res.statusCode} ${res.body}`);
  return res;
};
const addressOf = async (server: http.Server) => {
  if (!server.listening) await new Promise((resolve) => server.once("listening", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
};

beforeAll(async () => {
  process.env.SERVICE_PORT = process.env.SPEECH_PORT = "0";
  ({ speech } = await demos("services/voice.mjs"));
  ({ service } = await demos("services/ask.mjs"));
  spoken = await demos("lib/spoken.mjs");
  app = await makeApp();
  boris = await setupAdmin(app);
  mia = await inviteUser(app, boris, { name: "Mia", email: "mia@example.com", password: "a-long-demo-password", locale: "en" });
  ok(await boris.put("/api/admin/settings", { aiRuns: true }));
  const values = { provider: "openai", address: await addressOf(service), model: "demo", voiceAddress: await addressOf(speech), voiceSpeechModel: "demo" };
  ok(await boris.patch("/api/admin/plugins/assistant", { enabled: true, values }));
});
afterAll(async () => {
  await app.close();
  for (const server of [service, speech]) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

describe("what is said in the clip of the voice chat", () => {
  it("is answered from a page, adds a row at once and takes it back", async () => {
    // A space of others that Mia trusts, as in the scene.
    const space = ok(await boris.post("/api/workspaces", { name: "Hotel" })).json().workspace.id as string;
    const me = ok(await mia.get("/api/auth/me")).json().user.id as string;
    ok(await boris.put(`/api/workspaces/${space}/members`, { userId: me, role: "editor" }));
    const list = ok(await boris.post("/api/databases", { workspaceId: space, parentId: null, title: "Shopping list" })).json().database as { id: string; properties: DatabaseProperty[] };
    const name = list.properties.find((p) => p.type === "title")!.id;
    ok(await boris.post(`/api/databases/${list.id}/rows`, { values: { [name]: "Oat milk" } }));
    const party = await boris.createPage(space, "Wedding party on Saturday");
    ok(await boris.post(`/api/pages/${party}/content`, { markdown: "Forty guests, dancing until midnight.\n\n- The band sets up in the courtyard." }));
    await app.collab.flushPendingStores();
    ok(await mia.patch("/api/auth/me", { applyAiChanges: true }));
    ok(await mia.put(`/api/ai/spaces/${space}`, { trusted: true }));
    const chatId = ok(await mia.post(`${A}/chats`, { scope: "all" })).json().chat.id as string;

    /** Says the next sentence of the scene: a recording to the speech service, and what it understood to the chat. */
    const say = async () => {
      const recording = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(400)]);
      const { text } = ok(await mia.request("POST", `${A}/voice/text?lang=en`, recording, { "content-type": "audio/webm" })).json() as { text: string };
      const raw = ok(await mia.post(`${A}/ask`, { way: "quick", tz: "Europe/Paris", chatId, openPageId: list.id, question: text })).body;
      expect(raw).not.toContain(ERROR_MARK);
      const events = raw.split(EVENT_MARK).slice(1).map((event) => JSON.parse(event.slice(0, event.indexOf("\n"))) as Record<string, any>);
      return { text, raw, events };
    };
    const rows = async () => (ok(await boris.get(`/api/databases/${list.id}`)).json().database.rows as { title: string }[]).map((row) => row.title);

    const band = await say();
    expect(band.text).toBe(spoken.ASKED[0]!.text);
    expect(band.raw).toContain("The band sets up in the courtyard.");
    expect(band.events.some((event) => event.type === "help")).toBe(false);
    const added = await say();
    expect(added.raw).toContain("Batteries for the shopping list.");
    const changes = added.events.filter((event) => event.type === "changes").at(-1)!.changes as AiProposalPreview[];
    expect(changes).toMatchObject([{ proposal: { tool: "add_database_row", status: "applied", undo: "ready" } }]);
    expect(await rows()).toEqual(["Oat milk", "Batteries"]);
    const undone = await say();
    expect(undone.events.some((event) => event.type === "undone")).toBe(true);
    expect(await rows()).toEqual(["Oat milk"]);
    // Nothing else is understood, and nothing without a recording is read.
    expect((await mia.request("POST", `${A}/voice/text?lang=en`, Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0]), { "content-type": "audio/webm" })).statusCode).toBe(502);
    expect((await mia.post(`${A}/voice/speech`, { text: "Good morning." })).statusCode).toBe(502);
  });

  it("has a recording of each sentence that the voice chat says itself there", async () => {
    const own = [
      ["Done.", "ai.voice.made"],
      ["Say “undo” to take it back.", "ai.voice.undo"],
      ["Undone.", "ai.quick.undone"],
    ] as const;
    const german = (await demos("words/de.mjs")).default as Record<string, string>;
    for (const [english, key] of own) expect([tIn("en", key), tIn("de", key)]).toEqual([english, german[english]]);
    const all = spoken.sentencesOf(`Batteries for the shopping list. ${own.map(([english]) => english).join(" ")}`);
    expect(all).toHaveLength(4);
    for (const one of [...all, ...spoken.ASKED]) expect(spoken.secondsOf(one)).toBeGreaterThan(0.3);
  });
});
