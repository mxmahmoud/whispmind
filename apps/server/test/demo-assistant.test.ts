import type http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import type { AiProposalPreview, DatabaseProperty } from "@whispmind/shared";
import { Client, makeApp, setupAdmin } from "./helpers.js";
// @ts-expect-error plain JavaScript plugin
import { ERROR_MARK, EVENT_MARK } from "../plugins/assistant/server.js";

/**
 * The clip "assistant" of the README has old rows of a list deleted, with the stand-in of "ask" as the AI service (see
 * demo-ask.test.ts). Its request is asked here, of the real chat: that it waits for a press, that the rows are in the trash
 * then, and that they come back is what the clip shows.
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
  process.env.SERVICE_PORT = "0";
  ({ service } = (await import(new URL("../../../scripts/demos/services/ask.mjs", import.meta.url).href)) as { service: http.Server });
  if (!service.listening) await new Promise((resolve) => service.once("listening", resolve));
  app = await makeApp();
  boris = await setupAdmin(app);
  ok(await boris.put("/api/admin/settings", { aiRuns: true }));
  const address = `http://127.0.0.1:${(service.address() as AddressInfo).port}/v1`;
  ok(await boris.patch("/api/admin/plugins/assistant", { enabled: true, values: { provider: "openai", address, model: "demo" } }));
});
afterAll(async () => {
  await app.close();
  service.closeAllConnections();
  await new Promise((resolve) => service.close(resolve));
});

describe("the request of the clip to delete the old bookings", () => {
  it("waits for a press for each row, also for somebody whose changes are made at once, and can be undone", async () => {
    const space = await boris.personalWorkspace();
    const list = ok(await boris.post("/api/databases", { workspaceId: space, parentId: null, title: "Bookings" })).json().database as { id: string; properties: DatabaseProperty[] };
    const name = list.properties.find((p) => p.type === "title")!.id;
    const column = async (body: object) => ok(await boris.post(`/api/databases/${list.id}/properties`, body)).json().property.id as string;
    const leaves = await column({ name: "Leaves", type: "date" });
    const options = [
      { id: "arriving", name: "Arriving", color: "blue" },
      { id: "checked-out", name: "Checked out", color: "gray" },
    ];
    const status = await column({ name: "Status", type: "select", config: { options } });
    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    for (const [guest, offset, is] of [["Felix", -6, "checked-out"], ["Nora", -10, "checked-out"], ["Olav", 3, "arriving"]] as const)
      ok(await boris.post(`/api/databases/${list.id}/rows`, { values: { [name]: guest, [leaves]: { start: day(offset), end: null }, [status]: is } }));
    ok(await boris.patch("/api/auth/me", { applyAiChanges: true }));
    const chatId = ok(await boris.post(`${A}/chats`, { scope: "all" })).json().chat.id as string;

    const raw = ok(await boris.post(`${A}/ask`, { way: "quick", tz: "Europe/Paris", chatId, openPageId: list.id, question: "Delete the old bookings" })).body;
    expect(raw).not.toContain(ERROR_MARK);
    // The older one first, whatever the order in the list.
    expect(raw).toContain("Nora and Felix have checked out.");
    const events = raw.split(EVENT_MARK).slice(1).map((event) => JSON.parse(event.slice(0, event.indexOf("\n"))) as Record<string, any>);
    const { changes, answer } = events.filter((event) => event.type === "changes").at(-1)! as { changes: AiProposalPreview[]; answer: string };
    expect(changes.map(({ proposal }) => [proposal.tool, proposal.summary, proposal.status, proposal.waits])).toEqual([
      ["trash_row", "Removes Nora", "open", ["trash"]],
      ["trash_row", "Removes Felix", "open", ["trash"]],
    ]);

    const guests = async () => (ok(await boris.get(`/api/databases/${list.id}`)).json().database.rows as { title: string }[]).map((row) => row.title).sort();
    const trash = async () => (ok(await boris.get(`/api/workspaces/${space}/trash`)).json().pages as { title: string }[]).map((page) => page.title).filter((title) => title === "Nora" || title === "Felix").sort();
    expect(await guests()).toEqual(["Felix", "Nora", "Olav"]);
    for (const { proposal, revision } of changes) ok(await boris.post(`/api/ai/runs/${answer}/proposals/${proposal.id}/apply`, { revision }));
    expect([await guests(), await trash()]).toEqual([["Olav"], ["Felix", "Nora"]]);
    ok(await boris.post(`/api/ai/runs/${answer}/undo`, {}));
    expect([await guests(), await trash()]).toEqual([["Felix", "Nora", "Olav"], []]);
  });
});
