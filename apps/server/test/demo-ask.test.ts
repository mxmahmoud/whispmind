import type http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import type { AiProposalPreview, DatabaseProperty } from "@whispmind/shared";
import { Client, makeApp, setupAdmin } from "./helpers.js";
// @ts-expect-error plain JavaScript plugin
import { ERROR_MARK, EVENT_MARK, SOURCES_MARK, THINK_MARK } from "../plugins/assistant/server.js";

/**
 * The clip "ask" of the README is filmed with a stand-in for the AI service (scripts/demos/services/ask.mjs), which
 * answers by the words of what the chat sends it. When the chat's exchange with a model changes, the stand-in has to
 * follow, and nobody sees that it didn't until a clip is filmed again. So the two questions of the scene are asked
 * here, of the real chat, with the stand-in as its service.
 */

let app: FastifyInstance;
let boris: Client;
let service: http.Server;

const A = "/api/plugins/assistant";
const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  if (res.statusCode >= 300) throw new Error(`${res.statusCode} ${res.body}`);
  return res;
};

beforeAll(async () => {
  // It listens as it is loaded: here at any port that is free, where the scenes have one that they know.
  process.env.SERVICE_PORT = "0";
  ({ service } = (await import(new URL("../../../scripts/demos/services/ask.mjs", import.meta.url).href)) as { service: http.Server });
  if (!service.listening) await new Promise((resolve) => service.once("listening", resolve));
  app = await makeApp();
  boris = await setupAdmin(app);
  // As the scene turns the assistant on.
  ok(await boris.put("/api/admin/settings", { aiRuns: true }));
  const address = `http://127.0.0.1:${(service.address() as AddressInfo).port}/v1`;
  ok(await boris.patch("/api/admin/plugins/assistant", { enabled: true, values: { provider: "openai", address, model: "demo" } }));
});
afterAll(async () => {
  await app.close();
  service.closeAllConnections();
  await new Promise((resolve) => service.close(resolve));
});

/** An answer of the chat as the browser reads it: its text, and what came of it. */
async function ask(body: object) {
  const raw = ok(await boris.post(`${A}/ask`, { way: "quick", tz: "Europe/Paris", ...body })).body;
  expect(raw.startsWith(SOURCES_MARK)).toBe(true);
  let rest = raw.slice(raw.indexOf("\n") + 1).split(THINK_MARK).join("");
  const failed = rest.indexOf(ERROR_MARK);
  const error = failed < 0 ? null : rest.slice(failed + 1);
  if (failed >= 0) rest = rest.slice(0, failed);
  const [text, ...events] = rest.split(EVENT_MARK);
  return { text: text!.trim(), events: events.map((event) => JSON.parse(event.slice(0, event.indexOf("\n"))) as Record<string, any>), error };
}

describe("the stand-in for the AI service of the clips", () => {
  it("answers from a page that it has the chat look up, names it, and adds to a list what waits for Apply", async () => {
    const space = await boris.personalWorkspace();
    const list = ok(await boris.post("/api/databases", { workspaceId: space, parentId: null, title: "Shopping list" })).json().database as { id: string; properties: DatabaseProperty[] };
    const name = list.properties.find((p) => p.type === "title")!;
    const options = [
      { id: "drinks", name: "Drinks", color: "blue" },
      { id: "other", name: "Other", color: "gray" },
    ];
    const aisle = ok(await boris.post(`/api/databases/${list.id}/properties`, { name: "Aisle", type: "select", config: { options } })).json().property.id as string;
    ok(await boris.post(`/api/databases/${list.id}/rows`, { values: { [name.id]: "Oat milk", [aisle]: "drinks" } }));
    const party = await boris.createPage(space, "Wedding party on Saturday");
    ok(await boris.post(`/api/pages/${party}/content`, { markdown: "Forty guests, dancing until midnight.\n\n- The band sets up in the courtyard.\n- If it rains, dinner moves to the winter garden." }));
    await app.collab.flushPendingStores();
    // The chat beside the list, as in the scene: the page about the party isn't open, and has to be found.
    const chatId = ok(await boris.post(`${A}/chats`, { scope: "all" })).json().chat.id as string;

    const answer = await ask({ chatId, openPageId: list.id, question: "What do we do on Saturday if it rains?" });
    expect(answer.error).toBeNull();
    expect(answer.text).toMatch(/^Dinner moves to the winter garden\. \[\d+\]$/);
    const sources = answer.events.find((event) => event.type === "sources")!.sources as { n: number; id: string; title: string }[];
    const cited = Number(/\[(\d+)\]/.exec(answer.text)![1]);
    expect(sources.find((source) => source.n === cited)).toMatchObject({ id: party, title: "Wedding party on Saturday" });

    const added = await ask({ chatId, openPageId: list.id, question: "Add 20 umbrellas to the shopping list" });
    expect(added.error).toBeNull();
    expect(added.text).toBe("20 umbrellas for the shopping list.");
    const changes = added.events.filter((event) => event.type === "changes").at(-1)!.changes as AiProposalPreview[];
    expect(changes).toMatchObject([{ proposal: { status: "open", tool: "add_database_row", summary: "Adds 20 umbrellas" }, place: { id: list.id } }]);
    const cells = (changes[0]!.changes[0] as { cells: { property: { name: string }; proposed: unknown }[] }).cells.map((cell) => [cell.property.name, cell.proposed]);
    expect(cells).toEqual([
      [name.name, "20 umbrellas"],
      ["Aisle", "other"],
    ]);
  });
});
