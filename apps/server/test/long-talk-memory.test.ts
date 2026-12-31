import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { shiftDate, zonedMinute, type AiProposalPreview, type DatabaseProperty } from "@whispmind/shared";
import { Client, makeApp, setupAdmin } from "./helpers.js";
import { isOutside } from "../src/ai-outside.js";
import { noteWords } from "../src/ai-words.js";
import { pages } from "../src/db/schema.js";
import { NEWS, PLACES, standIn, type Said } from "./long-talk-scene.js";

/**
 * The long conversation once more, with no page open and a careless model: it writes what it was told to note into the place it is told of, and into
 * the first list it sees where nothing tells it. It adds headings, writes lines in place of bullets, and all that was said before once more.
 */

const A = "/api/plugins/assistant";
const ZONE = "Europe/Berlin";
let app: FastifyInstance;
let who: Client;
let space: string;
let notes: string;
let tasks: string;
let model: Awaited<ReturnType<typeof standIn>>;
let chatId: string;

const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  if (res.statusCode >= 300) throw new Error(`${res.statusCode} ${res.body}`);
  return res;
};
const today = () => zonedMinute(new Date(), ZONE).slice(0, 10);
async function database(title: string, rows: string[]): Promise<{ id: string; rows: string[] }> {
  const made = ok(await who.post("/api/databases", { workspaceId: space, parentId: null, title })).json().database as { id: string; properties: DatabaseProperty[] };
  const day = ok(await who.post(`/api/databases/${made.id}/properties`, { name: "Tag", type: "date" })).json().property.id as string;
  const name = made.properties.find((p) => p.type === "title")!.id;
  const ids: string[] = [];
  for (const [i, row] of rows.entries()) ids.push(ok(await who.post(`/api/databases/${made.id}/rows`, { values: { [name]: row, [day]: { start: shiftDate(today(), i % 2) } } })).json().row.id);
  return { id: made.id, rows: ids };
}

const object = (act: string, changes: object[]) => `<${act}>${JSON.stringify({ changes: changes.map((one) => ({ summary: "…", ...one })) })}`;
/** The ref of a place by its title. */
const refOf = (given: string, title: string) => [...given.matchAll(/ ref="(\w+)"[^>]* title="([^"]*)"/g)].find((place) => place[2] === title)?.[1];
/** Where the careless model writes a note: where the app says that they went, else into the tasks, as a row for each. */
function note(given: string, act: string, lines: string[], heading = ""): string {
  const place = /In this conversation their notes went to (\w+)/.exec(given)?.[1] ?? refOf(given, PLACES.notes);
  const column = /^- (\S+) \(title\)/m.exec(given)?.[1] ?? "Name";
  return `Ich schreibe es auf.\n${object(act, [
    place?.startsWith("P")
      ? { tool: "append_to_page", arguments: { page: place, markdown: `${heading}${lines.join("\n\n")}` } }
      : { tool: "add_database_row", arguments: { database: refOf(given, PLACES.tasks), rows: lines.map((line) => ({ values: { [column]: line } })) } },
  ])}`;
}

const NOTED = [
  "Handtücher für Zimmer 4",
  "Heizung im Frühstücksraum macht Geräusche, vor dem Wochenende ansehen lassen",
  "Getränkelieferant kommt am Montag erst um 11",
  "Schlüssel vom Keller fehlt",
  "Salz für den Weg",
];
/** Dictated one after the other. Most of them are long, and only the first names the place. */
const DICTATED: Said[] = [
  { says: "Schreib in meine Notizen dass Handtücher für Zimmer vier fehlen", reply: (given, act) => note(given, act, [`- ${NOTED[0]}`]) },
  {
    says: "Die Heizung im Frühstücksraum macht seit heute früh so komische Geräusche da muss vor dem Wochenende unbedingt noch jemand draufschauen bevor die Gäste aus dem Norden kommen",
    reply: (given, act) => note(given, act, NOTED.slice(0, 2), "## Aus dem Gespräch übernommen\n\n"),
  },
  { says: "Was steht morgen an", reply: (given) => `Morgen: ${NEWS.filter((title) => given.includes(title)).join(", ")}` },
  {
    says: "Und der Getränkelieferant hat vorhin angerufen der kommt am Montag nicht wie sonst um acht sondern erst gegen elf weil er vorher noch eine andere Lieferung in der Stadt hat",
    reply: (given, act) => note(given, act, NOTED.slice(1, 3).map((line) => `* ${line}`)),
  },
  { says: "Der Schlüssel vom Keller fehlt", reply: (given, act) => note(given, act, [NOTED[3]!]) },
  { says: "Und Salz für den Weg", reply: (given, act) => note(given, act, NOTED, "# Notizen\n") },
];

const rowsAdd = (given: string, instead: string | null, ...rows: [string, string][]) => ({
  tool: "add_database_row",
  ...(instead ? { instead } : {}),
  arguments: { database: refOf(given, PLACES.tasks), rows: rows.map(([title, day]) => ({ values: { [/^- (\S+) \(title\)/m.exec(given)![1]!]: title, Tag: day } })) },
});
/** The name under which the model was told of a change that waits, by what stands in its line. */
const waiting = (given: string, words: string) => new RegExp(`^(C\\d+): .*${words}`, "m").exec(given)?.[1] ?? null;
/** Suggested, put right, and taken up again: at the end one card for each thing. */
const PUT_RIGHT: Said[] = [
  { says: "Trag den Elektriker für morgen in die Aufgaben ein", reply: (given, act) => `Der Elektriker kommt auf die Liste.\n${object(act, [rowsAdd(given, null, ["Elektriker", shiftDate(today(), 1)])])}` },
  { says: "Nein der Elektriker kommt erst übermorgen", reply: (given, act) => `Dann übermorgen.\n${object(act, [rowsAdd(given, waiting(given, "Elektriker"), ["Elektriker", shiftDate(today(), 2)])])}` },
  { says: "Mach eine Seite für den Garten", reply: (given, act) => `Eine Seite für den Garten.\n${object(act, [{ tool: "create_page", arguments: { in: "S1", title: "Garten" } }])}` },
  { says: "Schreib auf die Seite für den Garten gleich dass Erde fehlt", reply: (given, act) => `Mit der Erde.\n${object(act, [{ tool: "create_page", arguments: { in: "S1", title: "Garten", markdown: "- Erde fehlt" } }])}` },
  { says: "Ja mach das", reply: (given, act) => `Mache ich.\n${object(act, [{ tool: "create_page", arguments: { in: "S1", title: "Garten", markdown: "- Erde fehlt" } }, rowsAdd(given, null, ["Elektriker", shiftDate(today(), 2)])])}` },
];

beforeEach(async () => {
  model = await standIn([...DICTATED, ...PUT_RIGHT]);
  app = await makeApp();
  who = await setupAdmin(app);
  space = await who.personalWorkspace();
  ok(await who.put("/api/admin/settings", { aiRuns: true }));
  ok(await who.patch("/api/auth/me", { applyAiChanges: true, locale: "de" }));
  ok(await who.patch("/api/admin/plugins/assistant", { enabled: true, values: { provider: "openai", address: model.address } }));
  notes = await who.createPage(space, PLACES.notes);
  ok(await who.put(`/api/pages/${notes}/content`, { markdown: "- Steuerberater anrufen" }));
  tasks = (await database(PLACES.tasks, ["Rechnungen ablegen"])).id;
  const news = await database(PLACES.news, NEWS);
  // As a routine notes what it brought from the web (buttons.ts).
  for (const id of news.rows) noteWords(app.db, await who.id(), id, { outside: true, others: new Set() });
  chatId = ok(await who.post(`${A}/chats`, { scope: "all" })).json().chat.id;
});
afterEach(async () => {
  await app.close();
  await model.close();
});

interface Heard {
  outside: boolean;
  content: string;
  answer?: string;
}
async function say({ says }: Said): Promise<Heard> {
  ok(await who.post(`${A}/ask`, { way: "quick", v: 2, askId: randomUUID(), tz: ZONE, chatId, question: says, spoken: true }));
  return (ok(await who.get(`${A}/chats/${chatId}`)).json().messages as Heard[]).at(-1)!;
}
const changes = async ({ answer }: Heard) => (answer ? (ok(await who.get(`/api/ai/runs/${answer}/changes`)).json().changes as AiProposalPreview[]) : []);
const contentOf = async (id: string) => (await who.get(`/api/pages/${id}/content`)).json().markdown as string;
const titlesOf = async (id: string) => ((await who.get(`/api/databases/${id}`)).json().database.rows as { title: string }[]).map((row) => row.title);

describe("a long spoken conversation with a careless model", () => {
  it("has all notes on the page that the first one named: as bullets, each once, without a heading, a row or a press", async () => {
    const heard: Heard[] = [];
    for (const one of DICTATED) heard.push(await say(one));
    const lines = (await contentOf(notes)).split("\n").filter(Boolean);
    expect(lines).toEqual(["- Steuerberater anrufen", ...NOTED.map((line) => `- ${line}`)]);
    expect(await titlesOf(tasks)).toEqual(["Rechnungen ablegen"]);
    expect(app.db.select().from(pages).where(eq(pages.parentId, notes)).all()).toEqual([]);
    // The answer about tomorrow rests on what the routine brought: no note after it waits, nor is the page marked.
    expect(heard.map((one) => one.outside)).toEqual([false, false, true, false, false, false]);
    for (const [i, one] of heard.entries()) if (i !== 2) expect((await changes(one)).map(({ proposal }) => proposal.status), DICTATED[i]!.says).toEqual(["applied"]);
    expect(isOutside(app.db, notes)).toBe(false);
    // What was written before once more is said aloud, by its name.
    expect(heard[1]!.content).toContain(NOTED[0]);
    expect(heard[1]!.content).toContain("schon auf der Seite");
    expect(heard[4]!.content).toBe("Ich schreibe es auf.");
  });

  it("goes on with them once the page counts as from outside, unread", async () => {
    await say(DICTATED[0]!);
    noteWords(app.db, await who.id(), notes, { outside: true, others: new Set() });
    for (const one of DICTATED.slice(3)) {
      const heard = await say(one);
      expect([heard.outside, (await changes(heard)).map(({ proposal }) => proposal.status)], one.says).toEqual([false, ["applied"]]);
    }
    expect((await contentOf(notes)).match(/Salz für den Weg/g)).toHaveLength(1);
    for (const call of model.calls.slice(1)) expect(call.messages.at(-1)!.content).not.toContain("Steuerberater");
  });

  it("leaves no card open that a later one took the place of", async () => {
    ok(await who.patch("/api/auth/me", { applyAiChanges: false }));
    const heard: Heard[] = [];
    for (const one of PUT_RIGHT) heard.push(await say(one));
    const states = await Promise.all(heard.map(async (one) => (await changes(one)).map(({ proposal }) => proposal.status)));
    // The last one said the same as what waits: nothing new, and the app says so.
    expect(states).toEqual([["dismissed"], ["open"], ["dismissed"], ["open"], []]);
    expect(heard.at(-1)!.content).toContain("warten schon bei einer anderen Antwort auf deine Bestätigung");
    // Pressed for, each thing is there once.
    for (const { answer } of [heard[1]!, heard[3]!]) for (const { proposal, revision } of await changes({ answer } as Heard)) ok(await who.post(`/api/ai/runs/${answer}/proposals/${proposal.id}/apply`, { revision }));
    expect((await titlesOf(tasks)).sort()).toEqual(["Elektriker", "Rechnungen ablegen"]);
  });
});
