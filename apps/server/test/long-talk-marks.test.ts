import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { shiftDate, zonedMinute, type AiProposalPreview, type DatabaseProperty } from "@whispmind/shared";
import { Client, makeApp, setupAdmin } from "./helpers.js";
import { isOutside } from "../src/ai-outside.js";
import { noteWords } from "../src/ai-words.js";
import { outsidePages } from "../src/db/schema.js";
import { EVENING, NEWS, OWN_TASK, PLACES, rowsIn, standIn, TOMORROW, type Said } from "./long-talk-scene.js";

/**
 * The long conversation, replayed through the server with "apply at once" on: rows that a routine brought from the web stand beside what is
 * spoken about, and hold none of it up.
 */

const A = "/api/plugins/assistant";
const ZONE = "Europe/Berlin";
let app: FastifyInstance;
let who: Client;
let space: string;
let notes: string;
let news: string[];
let model: Awaited<ReturnType<typeof standIn>>;
let chatId: string;

const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  if (res.statusCode >= 300) throw new Error(`${res.statusCode} ${res.body}`);
  return res;
};
async function database(title: string, rows: string[]): Promise<string[]> {
  const made = ok(await who.post("/api/databases", { workspaceId: space, parentId: null, title })).json().database as { id: string; properties: DatabaseProperty[] };
  const day = ok(await who.post(`/api/databases/${made.id}/properties`, { name: "Tag", type: "date" })).json().property.id as string;
  const name = made.properties.find((p) => p.type === "title")!.id;
  const ids: string[] = [];
  for (const [i, row] of rows.entries()) ids.push(ok(await who.post(`/api/databases/${made.id}/rows`, { values: { [name]: row, [day]: { start: shiftDate(zonedMinute(new Date(), ZONE).slice(0, 10), i % 2) } } })).json().row.id);
  return ids;
}

beforeEach(async () => {
  model = await standIn([...EVENING, ...TOMORROW, ...MORE]);
  app = await makeApp();
  who = await setupAdmin(app);
  space = await who.personalWorkspace();
  ok(await who.put("/api/admin/settings", { aiRuns: true }));
  ok(await who.patch("/api/auth/me", { applyAiChanges: true, locale: "de" }));
  ok(await who.patch("/api/admin/plugins/assistant", { enabled: true, values: { provider: "openai", address: model.address, effortStyle: "openai", effortChat: "max", effortMax: "max" } }));
  notes = await who.createPage(space, PLACES.notes);
  await database(PLACES.tasks, [OWN_TASK]);
  news = await database(PLACES.news, NEWS);
  // As a routine notes what it brought from the web (buttons.ts).
  for (const id of news) noteWords(app.db, await who.id(), id, { outside: true, others: new Set() });
  // The effort was chosen in another conversation once, and the browser took it over into this one.
  chatId = ok(await who.post(`${A}/chats`, { scope: "all", effort: "max" })).json().chat.id;
});
afterEach(async () => {
  await app.close();
  await model.close();
});

/** What the message of an answer keeps, and its changes as they are then. */
interface Heard {
  outside: boolean;
  error?: string;
  content: string;
  outsideFrom?: string[];
  changes: AiProposalPreview[];
}
/** Says one thing after the other, with the page of the notes open, and gives what became of each. */
async function say(script: readonly Said[]): Promise<Heard[]> {
  const out: Heard[] = [];
  for (const { says } of script) {
    ok(await who.post(`${A}/ask`, { way: "quick", v: 2, askId: randomUUID(), tz: ZONE, chatId, question: says, spoken: true, effort: "max", openPageId: notes }));
    const last = (ok(await who.get(`${A}/chats/${chatId}`)).json().messages as Record<string, unknown>[]).at(-1)! as unknown as Heard & { answer?: string };
    out.push({ ...last, changes: last.answer ? (ok(await who.get(`/api/ai/runs/${last.answer}/changes`)).json().changes as AiProposalPreview[]) : [] });
  }
  return out;
}
const lines = async () => ((await who.get(`/api/pages/${notes}/content`)).json().markdown as string).split("\n").flatMap((line) => (line.startsWith("- ") ? [line.slice(2)] : []));
const states = (heard: readonly Heard[]) => heard.map((one) => one.changes.map(({ proposal }) => [proposal.status, proposal.waits]));
const written = (script: readonly Said[]) => script.flatMap((one) => one.notes ?? []);
/** What the model was given in all calls for these words. */
const givenFor = (script: readonly Said[]) => model.calls.filter((call) => script.some((one) => one.says === call.says)).map((call) => call.messages.map((m) => m.content).join("\n"));
const holdsNews = (text: string) => NEWS.some((title) => text.includes(title));
/** Something of the news is asked for, then written down in plain words; and a note that has nothing to do with it. */
const MORE: Said[] = [
  { says: "Was gibt es bei den Nachrichten" },
  { says: "Schreib das auf", notes: "Handtücher werden teurer" },
  { says: "das neue Kopfkissen fehlt noch hier in Zimmer zwei", notes: "Kopfkissen für Zimmer 2" },
];

describe("a long spoken conversation beside rows from the web", () => {
  it("writes down every note without a press, and marks neither the first answer nor the page", async () => {
    const heard = await say(EVENING);
    expect(heard.map((one) => [one.outside, one.error])).toEqual(EVENING.map(() => [false, undefined]));
    expect(states(heard)).toEqual([[], ...written(EVENING).map(() => [["applied", []]])]);
    expect(await lines()).toEqual(written(EVENING));
    expect([isOutside(app.db, notes), app.db.select().from(outsidePages).all().map((one) => one.pageId).sort()]).toEqual([false, [...news].sort()]);
    // It was given the person's own rows, and told that there are others.
    for (const text of givenFor(EVENING)) expect(holdsNews(text), text).toBe(false);
    expect(rowsIn(givenFor(EVENING.slice(0, 1))[0]!)).toEqual([OWN_TASK]);
    expect(givenFor(EVENING.slice(0, 1))[0]).toContain("4 rows. The list of rows isn't whole without them");
    // One reply was empty: it was asked once more, and nobody had to say it again.
    expect(model.calls.map((call) => call.says)).toEqual(EVENING.flatMap((one) => (one.empty ? [one.says, one.says] : [one.says])));
    // The effort that was taken over from another conversation doesn't slow down who speaks.
    expect([...new Set(model.calls.map((call) => call.body.reasoning_effort))]).toEqual(["low"]);
  });

  it("still does after a question about tomorrow, whose answer rests on them", async () => {
    const [asked, ...after] = await say(TOMORROW);
    expect(asked).toMatchObject({ outside: true, content: expect.stringContaining(NEWS[1]!), changes: [] });
    expect(asked!.outsideFrom!.every((id) => news.includes(id))).toBe(true);
    expect(after.map((one) => one.outside)).toEqual([false, false, false, false, false]);
    expect(states(after)).toEqual(after.map(() => [["applied", []]]));
    expect(await lines()).toEqual(written(TOMORROW));
    expect(isOutside(app.db, notes)).toBe(false);
    for (const text of givenFor(TOMORROW.slice(1))) expect(holdsNews(text), text).toBe(false);
  });

  it("lets a note wait that is made of them, in plain words, and only that one", async () => {
    const [asked, down, next] = await say([MORE[0]!, MORE[1]!, EVENING[1]!]);
    expect(asked).toMatchObject({ outside: true, content: expect.stringContaining(NEWS[0]!) });
    expect(states([down!])).toEqual([[["open", ["outside"]]]]);
    expect(down!.outsideFrom).toEqual(asked!.outsideFrom);
    expect(states([next!])).toEqual([[["applied", []]]]);
    expect(await lines()).toEqual([EVENING[1]!.notes]);
    // Pressed for, it takes the mark along: what stands there came from outside now.
    const { proposal } = down!.changes[0]!;
    const run = ((await who.get(`${A}/chats/${chatId}`)).json().messages as { answer?: string }[]).filter((m) => m.answer)[0]!.answer!;
    ok(await who.post(`/api/ai/runs/${run}/proposals/${proposal.id}/apply`, {}));
    expect(isOutside(app.db, notes)).toBe(true);
    // Notes of their own go on to it all the same, one after the other and unread: the page they speak them into is open.
    const own = [EVENING[4]!, MORE[2]!, EVENING[7]!];
    expect(states(await say(own))).toEqual(own.map(() => [["applied", []]]));
    expect((await lines()).slice(-own.length)).toEqual(written(own));
    for (const text of givenFor(own)) expect(holdsNews(text), text).toBe(false);
  });
});
