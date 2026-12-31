import { afterEach, beforeEach, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { AI_QUICK_LIMITS, type AiProposalPreview } from "@whispmind/shared";
import { Client, makeApp, setupAdmin } from "./helpers.js";
import type { QuickEvent } from "../src/ai-quick.js";

// A longer talk with the assistant, of which two orders make ten changes each: ten new pages out of the points of a list, and the
// points then moved to the trash. Each order is one press, where it was ten.

let app: FastifyInstance;
let boris: Client;
let space: string;
const POINTS = Array.from({ length: 10 }, (_, i) => `Point ${i + 1}`);

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  space = await boris.personalWorkspace();
  await boris.put("/api/admin/settings", { aiRuns: true });
  await boris.patch("/api/auth/me", { applyAiChanges: true });
});
afterEach(async () => {
  await app.close();
});

/** Asks as the chat does, and answers as a model would, with the changes made of what it was given to read. */
async function order(question: string, changes: (given: string) => object[]): Promise<{ answer: string; changes: AiProposalPreview[] }> {
  const turn = await app.aiRuns.quick(await boris.id(), { question, tz: "Europe/Paris" }, "en");
  const mark = /<(act-[0-9a-f]{12})>/.exec(turn.system)![1]!;
  const reader = turn.reader();
  reader.push(`I suggest this.\n<${mark}>${JSON.stringify({ changes: changes(turn.messages.at(-1)!.content) })}`);
  reader.end();
  return (await turn.finish()).events.find((e): e is Extract<QuickEvent, { type: "changes" }> => e.type === "changes")!;
}

it("takes one press for ten new pages, and one for ten things that go to the trash", async () => {
  const base = (await boris.post("/api/databases", { workspaceId: space, parentId: null, title: "Points" })).json().database as { id: string; properties: { id: string; type: string }[] };
  const title = base.properties.find((p) => p.type === "title")!.id;
  await boris.post(`/api/databases/${base.id}/properties`, { name: "Done", type: "checkbox" });
  for (const point of POINTS) await boris.post(`/api/databases/${base.id}/rows`, { values: { [title]: point } });
  const titles = async () => ((await boris.get(`/api/databases/${base.id}`)).json().database.rows as { title: string }[]).map((row) => row.title);

  let presses = 0;
  const press = async ({ answer, changes }: { answer: string; changes: AiProposalPreview[] }) => {
    presses++;
    const res = await boris.post(`/api/ai/runs/${answer}/apply`, { proposals: changes.map((c) => ({ id: c.proposal.id, revision: c.revision })) });
    expect(res.json().left).toEqual([]);
    return (res.json().changes as AiProposalPreview[]).map((c) => c.proposal.status);
  };
  const all = (what: string) => POINTS.map(() => what);

  const made = await order("Make a page of each point", (given) => POINTS.map((point) => ({ tool: "create_page", arguments: { in: / ref="(S\d)"/.exec(given)![1], title: point }, summary: "" })));
  // More than are made at once wait, whatever was turned on, and nobody has read anything from outside for them.
  expect(made.changes.length).toBeGreaterThan(AI_QUICK_LIMITS.changes);
  expect(made.changes.map((c) => c.proposal.waits)).toEqual(POINTS.map(() => ["many"]));
  expect(await press(made)).toEqual(all("applied"));

  // What isn't done yet comes with a ref each.
  const refOf = (given: string, point: string) => {
    const row = given.split("\n").map((line) => line.split(" | ")).find((cells) => /^R\d+$/.test(cells[0]!) && cells.includes(point));
    if (!row) throw new Error(`No ref for ${point} in\n${given}`);
    return row[0];
  };
  const toTrash = (given: string) => POINTS.map((point) => ({ tool: "trash_row", arguments: { row: refOf(given, point) }, summary: "" }));
  const gone = await order("Move all of these points to the trash", toTrash);
  expect(gone.changes.map((c) => c.proposal.waits)).toEqual(POINTS.map(() => ["many", "trash"]));
  expect(await titles()).toEqual(POINTS);
  expect(await press(gone)).toEqual(all("applied"));
  expect(await titles()).toEqual([]);
  expect(presses).toBe(2);

  // One word takes the last of them back, all ten.
  expect((await boris.post(`/api/ai/runs/${gone.answer}/undo`)).statusCode).toBe(200);
  expect(await titles()).toEqual(POINTS);
});
