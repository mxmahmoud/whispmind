import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { tIn, type AiProposalPreview, type DatabaseProperty } from "@whispmind/shared";
import { Client, makeApp, setupAdmin } from "./helpers.js";
import { PLACES, standIn, type Said } from "./long-talk-scene.js";

/**
 * The long conversation at night, with a model that gives the replies that spoil it: empty ones, words that only announce something, words that
 * say it is done when nothing is, changes without a word, twenty at once, a list that breaks off, a day too late. The person says each thing once.
 */

const A = "/api/plugins/assistant";
const ZONE = "Europe/Berlin";
let app: FastifyInstance;
let who: Client;
let model: Awaited<ReturnType<typeof standIn>>;
let chatId: string;
let notes: string;

const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  if (res.statusCode >= 300) throw new Error(`${res.statusCode} ${res.body}`);
  return res;
};
const object = (act: string, told: object) => `<${act}>${JSON.stringify(told)}`;
const refOf = (given: string, title: string) => [...given.matchAll(/ ref="(\w+)"[^>]* title="([^"]*)"/g)].find((place) => place[2] === title)?.[1];
/** A note for the page that the model was told of, in whichever message of this answer. */
const jot = (act: string, line: string) => {
  const given = model.calls.at(-1)!.messages.map((m) => m.content).join("\n");
  return object(act, { changes: [{ tool: "append_to_page", arguments: { page: /In this conversation their notes went to (\w+)/.exec(given)?.[1] ?? refOf(given, PLACES.notes), markdown: `- ${line}` } }] });
};
const ROOMS = Array.from({ length: 20 }, (_, i) => `Zimmer ${i + 1}`);
const pagesOf = (given: string, act: string, rooms: string[]) => object(act, { changes: rooms.map((title) => ({ tool: "create_page", arguments: { in: / ref="(S\d)"/.exec(given)![1], title } })) });

/** How often the model was asked for the last thing that was said. */
const asked = () => model.calls.filter((call) => call.says === model.calls.at(-1)!.says).length;
const BAD: Said[] = [
  // Two blank replies, one after another: each is asked for once more, unseen.
  { says: "Schreib in meine Notizen dass das Licht im Flur flackert", empty: true, reply: (_given, act) => `Das Licht kommt in deine Notizen.\n${jot(act, "Licht im Flur flackert")}` },
  { says: "Der Keller ist feucht", empty: true, reply: (_given, act) => `Auch der Keller kommt dazu.\n${jot(act, "Keller ist feucht")}` },
  // Only an announcement, then the lookup.
  { says: "Was steht in meinen Notizen", reply: (given, act) => (given.startsWith("Results") && given.includes("Lookup 1") ? "Das Licht im Flur und der Keller." : asked() === 1 ? "Ich schaue mir zuerst die Notiz an." : object(act, { tools: [{ find: "Notizen" }] })) },
  // It says that it is done, and wrote nothing.
  { says: "Der Schlüssel vom Dachboden fehlt", reply: (_given, act) => (asked() === 1 ? "Ich habe es in die Notizen geschrieben." : `Der Schlüssel kommt in die Notizen.\n${jot(act, "Schlüssel vom Dachboden fehlt")}`) },
  // A change without a word.
  { says: "Salz für den Weg fehlt auch noch", reply: (_given, act) => jot(act, "Salz für den Weg") },
  { says: "Leg für jedes der zwanzig Zimmer eine Seite an", reply: (given, act) => `Eine Seite für jedes Zimmer.\n${pagesOf(given, act, ROOMS)}` },
  { says: "Trag den Maler für morgen früh um acht in die Termine ein", reply: (given, act) => `Der Maler kommt in die Termine.\n${object(act, { changes: [{ tool: "add_database_row", arguments: { database: refOf(given, "Termine"), rows: [{ values: { [/^- (\S+) \(title\)/m.exec(given)![1]!]: "Maler", Tag: `${/they mean \w+ (\d{4}-\d\d-\d\d)/.exec(given)?.[1] ?? /(\d{4}-\d\d-\d\d) \(tomorrow\)/.exec(given)![1]}T08:00` } }] } }] })}` },
  { says: "Wie kann ich einstellen dass der Assistent Änderungen sofort macht", reply: (given) => `Mit der Einstellung ${/"Apply the assistant's changes at once" \("([^"]+)"\)/.exec(given)?.[1] ?? "Apply the assistant's changes at once"}.` },
];

beforeEach(async () => {
  model = await standIn(BAD);
  app = await makeApp();
  who = await setupAdmin(app);
  const space = await who.personalWorkspace();
  ok(await who.put("/api/admin/settings", { aiRuns: true }));
  ok(await who.patch("/api/auth/me", { applyAiChanges: true, locale: "de" }));
  ok(await who.patch("/api/admin/plugins/assistant", { enabled: true, values: { provider: "openai", address: model.address } }));
  notes = await who.createPage(space, PLACES.notes);
  const made = ok(await who.post("/api/databases", { workspaceId: space, parentId: null, title: "Termine" })).json().database as { id: string; properties: DatabaseProperty[] };
  ok(await who.post(`/api/databases/${made.id}/properties`, { name: "Tag", type: "date" }));
  chatId = ok(await who.post(`${A}/chats`, { scope: "all" })).json().chat.id;
  // 00:38 in Berlin, on a Thursday.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-13T23:38:00Z") });
});
afterEach(async () => {
  vi.useRealTimers();
  await app.close();
  await model.close();
});

interface Heard {
  content: string;
  answer?: string;
  error?: string;
}
async function say({ says }: Said): Promise<Heard> {
  ok(await who.post(`${A}/ask`, { way: "quick", v: 2, askId: randomUUID(), tz: ZONE, chatId, question: says, spoken: true }));
  return (ok(await who.get(`${A}/chats/${chatId}`)).json().messages as Heard[]).at(-1)!;
}
const changes = async ({ answer }: Heard) => (answer ? (ok(await who.get(`/api/ai/runs/${answer}/changes`)).json().changes as AiProposalPreview[]) : []);

describe("a long spoken conversation with a model that gives bad replies", () => {
  it("ends each time in an answer that can be used, without anything being said twice, and says what is true", async () => {
    const heard: Heard[] = [];
    for (const one of BAD) heard.push(await say(one));
    expect(heard.map((one) => one.error)).toEqual(heard.map(() => undefined));
    expect(heard.map((one) => one.content)).toEqual([
      "Das Licht kommt in deine Notizen.",
      "Auch der Keller kommt dazu.",
      "Das Licht im Flur und der Keller.",
      "Der Schlüssel kommt in die Notizen.",
      // The card says it, and the voice reads its words.
      "",
      "Eine Seite für jedes Zimmer.",
      `Der Maler kommt in die Termine.\n\n${tIn("de", "ai.quick.forDay", { days: "Donnerstag, 14. Januar" })}`,
      `Mit der Einstellung ${tIn("de", "ai.atOnce.label")}.`,
    ]);
    const lines = ((await who.get(`/api/pages/${notes}/content`)).json().markdown as string).split("\n").filter(Boolean);
    expect(lines).toEqual(["- Licht im Flur flackert", "- Keller ist feucht", "- Schlüssel vom Dachboden fehlt", "- Salz für den Weg"]);
    // All twenty in one answer, in one list to press for; what took four requests takes one.
    const rooms = await changes(heard[5]!);
    expect(rooms.map((c) => (c.changes[0] as { title: string }).title)).toEqual(ROOMS);
    expect(model.calls.filter((call) => call.says === BAD[5]!.says)).toHaveLength(1);
    // "Tomorrow morning" at 00:38 is the morning to come.
    expect((await changes(heard[6]!))[0]).toMatchObject({ proposal: { status: "applied" }, changes: [{ cells: expect.arrayContaining([expect.objectContaining({ proposed: expect.objectContaining({ start: "2027-01-14T08:00" }) })]) }] });
    // The answer without a word is known to the model as one that wrote changes.
    expect(model.calls.find((call) => call.says === BAD[5]!.says)!.messages.map((m) => m.content)).toContain("(It wrote changes, and no words.)");
  });
});
