import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { AI_RUN_LIMITS, AI_STEP_REASON_MAX, type AiTaskResult, type AutomationHold, type DatabaseProperty, type RoutineDetail } from "@whispmind/shared";
import { saveAboutMe } from "../src/about-me.js";
import type { AiCompleteRequest, AiProvider } from "../src/ai-types.js";
import { aiRuns, automationRuns, pages, ratedCells } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/** The ratings a routine writes: of what it adds, and at each run of what is there already. Whose number it is decides what stays. */

let app: FastifyInstance;
let boris: Client;
let borisId: string;
let space: string;
let db: string;
let cols: Record<string, string>;
let view: string;
let asked: { system: string; text: string }[];
/** The rows the draft gives, and the rating of each entry by its title: a number, or with a reason. */
let rows: Record<string, unknown>[];
let ratings: Record<string, number | [number, string]>;
let rateSays: string | null;
let service: string;

const limits = AI_RUN_LIMITS as unknown as { automationCoolDownMs: number };
const coolDown = limits.automationCoolDownMs;
const DAY = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);
const on = (n: number) => ({ start: inDays(n), end: null });

async function settings(values: Record<string, unknown>) {
  const res = await boris.put("/api/admin/settings", values);
  if (res.statusCode !== 200) throw new Error(res.body);
}
/** The entries a call is given, by their titles. */
const listed = (text: string) => [...text.matchAll(/^(\d+)\. ([^;\n]+)/gm)].map((m) => ({ n: Number(m[1]), title: m[2]! }));
const rates = () => asked.filter((call) => call.system.startsWith("You rate entries"));

const provider: AiProvider = {
  info: () => ({ available: true, provider: service, model: "test", service, guests: false, efforts: ["default"], search: true, searchHost: null }),
  budget: () => ({ limit: 0, used: 0 }),
  async complete(req: AiCompleteRequest) {
    const text = req.messages.map((m) => m.content).join("\n");
    asked.push({ system: req.system, text });
    if (req.system.startsWith("You review a draft")) return { text: '{"verdict":"revise","issues":["Name the hall."]}', ended: "ok" };
    if (!req.system.startsWith("You rate entries")) return { text: JSON.stringify({ rows }), ended: "ok" };
    if (rateSays !== null) return { text: rateSays, ended: "ok" };
    const given = listed(text).flatMap(({ n, title }) => {
      const one = ratings[title];
      if (one === undefined) return [];
      const [rating, reason] = Array.isArray(one) ? one : [one, `About ${title}`];
      return [{ n, rating, reason }];
    });
    return { text: JSON.stringify({ ratings: given }), ended: "ok" };
  },
  retrieve: async () => ({ sources: [], passages: [] }),
  search: async () => ({ results: [] }),
};

beforeEach(async () => {
  limits.automationCoolDownMs = 0;
  [asked, rows, ratings, rateSays, service] = [[], [], {}, null, "anthropic"];
  app = await makeApp();
  boris = await setupAdmin(app);
  await boris.patch("/api/auth/me", { locale: "en" });
  borisId = await boris.id();
  space = await boris.personalWorkspace();
  await settings({ aiRuns: true, aiAutomations: true });
  app.aiRuns.provide(provider);
  const made = (await boris.post("/api/databases", { workspaceId: space, parentId: null, title: "Ideas" })).json().database as { id: string; properties: DatabaseProperty[]; views: { id: string }[] };
  db = made.id;
  view = made.views[0]!.id;
  cols = { title: made.properties.find((p) => p.type === "title")!.id };
  for (const [name, type, config = {}] of [
    ["Date", "date"],
    ["Rating", "number"],
    ["Why", "text"],
    ["Notes", "text"],
    ["Price", "currency"],
    ["State", "select", { options: ["Went", "Loved", "Not for me"].map((label) => ({ id: label.toLowerCase().replace(/ /g, "-"), name: label, color: "blue" })) }],
  ] as [string, string, object?][]) {
    const res = await boris.post(`/api/databases/${db}/properties`, { name, type, config });
    if (res.statusCode !== 200) throw new Error(res.body);
    cols[name] = res.json().property.id;
  }
});
afterEach(async () => {
  limits.automationCoolDownMs = coolDown;
  await app.close();
});

const add = async (title: string, values: Record<string, unknown> = {}) => {
  const res = await boris.post(`/api/databases/${db}/rows`, { title, values: Object.fromEntries(Object.entries(values).map(([name, v]) => [cols[name], v])) });
  if (res.statusCode !== 200) throw new Error(res.body);
  return res.json().row.id as string;
};
const change = async (id: string, values: Record<string, unknown>) => {
  const res = await boris.patch(`/api/databases/${db}/rows/${id}`, { values: Object.fromEntries(Object.entries(values).map(([name, v]) => [cols[name], v])) });
  if (res.statusCode !== 200) throw new Error(res.body);
};
const rate = (over: Record<string, unknown> = {}) => ({ propertyId: cols.Rating, reasonId: cols.Why, overId: cols.Date, ...over });
async function routine(over: Record<string, unknown> = {}, more: { ai?: object; after?: object[]; access?: object } = {}) {
  const res = await boris.post(`/api/databases/${db}/automations`, {
    name: "Finds",
    enabled: true,
    trigger: { type: "manual" },
    steps: [{ type: "ai", instructions: "Find what is on.", output: { kind: "rows", databaseId: db, max: 5, values: {}, rate: rate(over) }, ...more.ai }, ...(more.after ?? [])],
    ...(more.access ? { access: more.access } : {}),
  });
  if (res.statusCode !== 200) throw new Error(res.body);
  return res.json().automation.id as string;
}
async function settle() {
  for (let i = 0; i < 4; i++) {
    await app.automations.idle();
    await app.aiRuns.idle();
  }
}
async function run(id: string) {
  await boris.post(`/api/automations/${id}/run`);
  await settle();
  return ((await boris.get(`/api/automations/${id}?runs=20`)).json() as RoutineDetail).automation.runs[0]!;
}
/** Each entry's number and reason, by its title. */
const cells = async () => {
  const all = (await boris.get(`/api/databases/${db}`)).json().database.rows as { title: string; values: Record<string, unknown> }[];
  return Object.fromEntries(all.map((row) => [row.title, [row.values[cols.Rating!] ?? null, row.values[cols.Why!] ?? null]]));
};
const result = () => app.db.select().from(aiRuns).all().at(-1)!.result as AiTaskResult;

const NOT_ALL = "The entries couldn't be rated this time, or not all of them.";

describe("what is rated", () => {
  it("are the rows it adds and the entries there, with a reason, in one call", async () => {
    await add("Harbour tour", { Date: on(4), Price: 8, Notes: "Two hours by boat." });
    await add("Without a day");
    rows = [{ [cols.title!]: "Jazz night", Date: inDays(2) }];
    ratings = { "Jazz night": 90, "Harbour tour": 40, "Without a day": 55 };
    const id = await routine({}, { after: [{ type: "notify", to: [{ kind: "runner" }], title: "{{result}}" }] });
    const done = await run(id);
    expect(done).toMatchObject({ status: "ok", note: null, outcome: { rows: 1, rated: 2 } });
    expect(await cells()).toEqual({
      "Jazz night": [90, "About Jazz night"],
      "Harbour tour": [40, "About Harbour tour"],
      "Without a day": [55, "About Without a day"],
    });
    expect(rates()).toHaveLength(1);
    const [call] = rates();
    // The new ones first; each on a line with what is stored of it, between the tags.
    expect(listed(call!.text).map((one) => one.title)).toEqual(["Jazz night", "Harbour tour", "Without a day"]);
    expect(call!.text).toContain(`2. Harbour tour; ${inDays(4)}; 8 EUR; Two hours by boat.`);
    expect(call!.system).not.toContain("Harbour tour");
    expect(call!.system).toContain("at most 12 words in English");
    const notices = (await boris.get("/api/comments/notifications")).json().notifications as { title: string }[];
    expect(notices.map((n) => n.title)).toEqual(["1 new row in Ideas, 2 entries rated anew"]);
  });

  it("aren't those that are over: they sink to 0, without the model", async () => {
    await add("Last week", { Date: on(-7), Rating: null });
    await add("Going on", { Date: { start: inDays(-2), end: inDays(1) } });
    const id = await routine();
    ratings = { "Going on": 60 };
    const done = await run(id);
    expect(done.outcome).toMatchObject({ rated: 2 });
    expect(await cells()).toEqual({ "Last week": [0, "Over"], "Going on": [60, "About Going on"] });
    expect(listed(rates()[0]!.text).map((one) => one.title)).toEqual(["Going on"]);
    // Only entries that are over, and nothing found: no call at all. At 0 already, they stay.
    await boris.delete(`/api/pages/${app.db.select().from(pages).where(eq(pages.title, "Going on")).get()!.id}`);
    asked = [];
    expect((await run(id)).outcome).toEqual({});
    expect(rates()).toEqual([]);
  });

  it("are the ones without a rating first, then the next ones, 60 at most, and those of a chosen view", async () => {
    for (let i = 0; i < 65; i++) await add(`Entry ${String(i).padStart(2, "0")}`, { Date: on(70 - i), ...(i % 2 ? { State: "went" } : {}) });
    const id = await routine();
    ratings = Object.fromEntries(Array.from({ length: 65 }, (_, i) => [`Entry ${String(i).padStart(2, "0")}`, 50]));
    await run(id);
    const first = listed(rates()[0]!.text).map((one) => one.title);
    expect(first).toHaveLength(60);
    expect(first.slice(0, 2)).toEqual(["Entry 64", "Entry 63"]);
    await run(id);
    expect(listed(rates()[1]!.text).slice(0, 5).map((one) => one.title)).toEqual(["Entry 04", "Entry 03", "Entry 02", "Entry 01", "Entry 00"]);

    await boris.patch(`/api/databases/${db}/views/${view}`, { config: { filters: [{ propertyId: cols.State, operator: "is", value: "went" }] } });
    await run(await routine({ viewId: view }));
    expect(listed(rates()[2]!.text)).toHaveLength(32);
  });

  it("are only those without a rating, new or emptied, for a routine that rates each entry once", async () => {
    await add("Harbour tour", { Date: on(4) });
    const choir = await add("Choir evening", { Date: on(5) });
    await add("Chess club", { Date: on(6), Rating: 33 });
    await add("Last week", { Date: on(-7) });
    ratings = { "Harbour tour": 40, "Choir evening": 70, "Jazz night": 90, "Open stage": 55 };
    const id = await routine({ onlyNew: true });
    expect((await run(id)).outcome).toMatchObject({ rated: 3 });
    expect(listed(rates()[0]!.text).map((one) => one.title)).toEqual(["Harbour tour", "Choir evening"]);
    expect(await cells()).toMatchObject({ "Harbour tour": [40, "About Harbour tour"], "Choir evening": [70, "About Choir evening"], "Chess club": [33, null], "Last week": [0, "Over"] });

    // Nothing without a rating, and nothing found: no call is made for numbers that stay.
    ratings = { "Harbour tour": 99, "Choir evening": 99, "Jazz night": 90, "Open stage": 55 };
    asked = [];
    expect((await run(id)).outcome).toEqual({});
    expect(rates()).toEqual([]);
    // One added, one found, and one whose number was taken out.
    await add("Open stage", { Date: on(9) });
    rows = [{ [cols.title!]: "Jazz night", Date: inDays(2) }];
    await change(choir, { Rating: null });
    await run(id);
    expect(listed(rates()[0]!.text).map((one) => one.title)).toEqual(["Jazz night", "Choir evening", "Open stage"]);
    expect(await cells()).toMatchObject({ "Harbour tour": [40, "About Harbour tour"], "Choir evening": [99, "About Choir evening"], "Open stage": [55, "About Open stage"] });
    // Any other routine rates them all.
    rows = [];
    await run(await routine());
    expect(listed(rates()[1]!.text)).toHaveLength(4);
    expect((await cells())["Harbour tour"]).toEqual([99, "About Harbour tour"]);
  });

  it("rate anew what was over and got a later date, also a routine that rates only what has no rating", async () => {
    const tour = await add("Harbour tour", { Date: on(-1) });
    const night = await add("Jazz night", { Date: on(-1) });
    await add("Chess club", { Date: on(3) });
    const id = await routine({ onlyNew: true });
    // The model gives a 0 of its own as well.
    ratings = { "Chess club": 0 };
    await run(id);
    expect(await cells()).toMatchObject({ "Harbour tour": [0, "Over"], "Jazz night": [0, "Over"], "Chess club": [0, "About Chess club"] });
    // One is put off, with a rating close to the 0 that it has, and the other with the same one.
    await change(tour, { Date: on(20) });
    await change(night, { Date: on(21) });
    ratings = { "Harbour tour": 3, "Jazz night": 0, "Chess club": 50 };
    asked = [];
    await run(id);
    expect(listed(rates()[0]!.text).map((one) => one.title)).toEqual(["Harbour tour", "Jazz night"]);
    expect(await cells()).toMatchObject({ "Harbour tour": [3, "About Harbour tour"], "Jazz night": [0, "About Jazz night"], "Chess club": [0, "About Chess club"] });
    // Once: they have ratings of their own now.
    asked = [];
    await run(id);
    expect(rates()).toEqual([]);
    // A reason that a person typed is theirs, whatever it says.
    await change(night, { Why: "Over" });
    await run(id);
    expect(rates()).toEqual([]);
  });

  it("no longer say that an entry is over once it was put off and rated without a reason", async () => {
    const tour = await add("Harbour tour", { Date: on(-1) });
    const night = await add("Jazz night", { Date: on(-1) });
    const id = await routine({ onlyNew: true });
    await run(id);
    expect(await cells()).toEqual({ "Harbour tour": [0, "Over"], "Jazz night": [0, "Over"] });
    await change(tour, { Date: on(20) });
    await change(night, { Date: on(21) });
    ratings = { "Harbour tour": [72, ""], "Jazz night": [0, ""] };
    await run(id);
    expect(await cells()).toEqual({ "Harbour tour": [72, null], "Jazz night": [0, null] });
    // Neither is asked about again, and a reason that comes later is written.
    asked = [];
    await run(id);
    expect(rates()).toEqual([]);
    ratings = { "Harbour tour": 72, "Jazz night": 0 };
    await run(await routine());
    expect(await cells()).toEqual({ "Harbour tour": [72, "About Harbour tour"], "Jazz night": [0, "About Jazz night"] });
  });

  it("are none where the view goes by what another database holds", async () => {
    const other = (await boris.post("/api/databases", { workspaceId: space, parentId: null, title: "Secret" })).json().database as { id: string; properties: DatabaseProperty[] };
    const secret = (await boris.post(`/api/databases/${other.id}/rows`, { title: "Hidden" })).json().row.id as string;
    const property = async (name: string, type: string, config: object) => (await boris.post(`/api/databases/${db}/properties`, { name, type, config })).json().property.id as string;
    const relation = await property("Related", "relation", { databaseId: other.id });
    const rollup = await property("Names", "rollup", { relationPropertyId: relation, targetPropertyId: other.properties.find((p) => p.type === "title")!.id, rollupFunction: "show_original" });
    const row = await add("Harbour tour", { Date: on(3) });
    await boris.patch(`/api/databases/${db}/rows/${row}`, { values: { [relation]: [secret] } });
    await boris.patch(`/api/databases/${db}/views/${view}`, { config: { filters: [{ propertyId: rollup, operator: "contains", value: "Hidden" }] } });
    ratings = { "Harbour tour": 80 };
    const done = await run(await routine({ viewId: view }));
    expect(done.outcome).toEqual({});
    expect(done.note).toContain(NOT_ALL);
    expect(await cells()).toEqual({ "Harbour tour": [null, null] });
  });

  it("are the rows it adds alone once the chosen view is gone, and the run says so", async () => {
    const chosen = (await boris.post(`/api/databases/${db}/views`, { name: "Soon", type: "table" })).json().view.id as string;
    await add("Harbour tour", { Date: on(3) });
    await add("Last week", { Date: on(-7) });
    const id = await routine({ viewId: chosen });
    expect((await boris.delete(`/api/databases/${db}/views/${chosen}`)).statusCode).toBe(200);
    rows = [{ [cols.title!]: "Jazz night", Date: inDays(2) }];
    ratings = { "Jazz night": 90, "Harbour tour": 40 };
    expect(await run(id)).toMatchObject({ status: "ok", note: NOT_ALL, outcome: { rows: 1 } });
    expect(await cells()).toEqual({ "Jazz night": [90, "About Jazz night"], "Harbour tour": [null, null], "Last week": [null, null] });
    expect(result().notices).toEqual(["not_rated"]);
  });

  it("goes by what the person marked, typed and wrote about themselves", async () => {
    saveAboutMe(app.db, borisId, "Likes the sea. Nothing before ten in the morning.");
    await add("Opera", { State: "not-for-me", Date: on(-30) });
    await add("Boat trip", { State: "loved", Date: on(-20) });
    await add("Lecture", { Rating: 15, Date: on(3) });
    await add("Regatta", { Date: on(5) });
    ratings = { Regatta: [88, "On the water"] };
    await run(await routine({ marks: { propertyId: cols.State, liked: ["loved"], disliked: ["not-for-me"] } }, { ai: { sources: { about: true } } }));
    const [call] = rates();
    expect(call!.text).toMatch(/kind="marked by them">\nThey liked:\n- Boat trip\nThey didn't like:\n- Opera\nThey rated themselves:\n- Lecture: 15\n/);
    expect(call!.text).not.toContain("shorter scale");
    expect(listed(call!.text).map((one) => one.title)).toEqual(["Regatta"]);
    expect(call!.system).toContain("Likes the sea.");
    expect(call!.system).toContain("Never speak of the person");
    // Without the switch, nothing of it.
    asked = [];
    await run(await routine());
    expect(rates()[0]!.system).not.toContain("Likes the sea.");
  });
});

it("leaves the column in which people mark what they liked to them", async () => {
  const marks = { propertyId: cols.State, liked: ["loved"], disliked: ["not-for-me"] };
  rows = [{ [cols.title!]: "Jazz night", Date: inDays(2), State: "Loved", [cols.State!]: "Loved" }];
  ratings = { "Jazz night": 90 };
  const state = async () => ((await boris.get(`/api/databases/${db}`)).json().database.rows as { values: Record<string, unknown> }[]).map((row) => row.values[cols.State!] ?? null);
  await run(await routine({ marks }));
  expect(await state()).toEqual([null]);
  const draft = asked.find((call) => !call.system.startsWith("You rate entries"))!;
  expect(`${draft.system}\n${draft.text}`).toContain("Notes");
  expect(asked.some((call) => /Went|"State"/.test(`${call.system}\n${call.text}`))).toBe(false);
  // Without a rating that goes by it, it is a column like any other.
  rows = [{ [cols.title!]: "Harbour tour", Date: inDays(3), State: "Loved", [cols.State!]: "Loved" }];
  ratings = { "Harbour tour": 40 };
  await run(await routine());
  expect(await state()).toEqual([null, "loved"]);
});

it("says that the numbers a person keeps may be of a shorter scale", async () => {
  await add("Lecture", { Rating: 4, Date: on(3) });
  await add("Opera", { Rating: 5, Date: on(4) });
  await add("Regatta", { Date: on(5) });
  await run(await routine());
  expect(rates()[0]!.text).toContain("They rated themselves, maybe on a shorter scale of their own (the highest number they gave is 5):\n");
});

describe("whose number it is", () => {
  it("stays as a person typed it, for good; an emptied cell is rated again", async () => {
    const id = await routine();
    const typed = await add("Lecture", { Date: on(3) });
    const other = await add("Regatta", { Date: on(5) });
    ratings = { Lecture: 30, Regatta: 60 };
    await run(id);
    await change(typed, { Rating: 95 });
    ratings = { Lecture: 10, Regatta: [80, "New reason"] };
    await run(id);
    expect(await cells()).toEqual({ Lecture: [95, "About Lecture"], Regatta: [80, "New reason"] });
    expect(listed(rates()[1]!.text).map((one) => one.title)).toEqual(["Regatta"]);
    // The reason is somebody's own by itself.
    await change(other, { Why: "I row there" });
    await change(typed, { Rating: null });
    ratings = { Lecture: [20, "Long"], Regatta: [40, "Wet"] };
    await run(id);
    expect(await cells()).toEqual({ Lecture: [20, "Long"], Regatta: [40, "I row there"] });
    // Over, a number that was typed stays too.
    await change(typed, { Rating: 70, Date: on(-3) });
    await run(id);
    expect((await cells()).Lecture![0]).toBe(70);
  });

  it("stays when the new one is hardly another, with its reason", async () => {
    const id = await routine();
    await add("Regatta", { Date: on(5) });
    ratings = { Regatta: [60, "First"] };
    await run(id);
    ratings = { Regatta: [64, "Second"] };
    expect((await run(id)).outcome).toEqual({});
    expect(await cells()).toEqual({ Regatta: [60, "First"] });
    ratings = { Regatta: [65, "Third"] };
    expect((await run(id)).outcome).toEqual({ rated: 1 });
    expect(await cells()).toEqual({ Regatta: [65, "Third"] });
    expect(app.db.select().from(ratedCells).all().map((note) => note.value).sort()).toEqual(['"Third"', "65"]);
  });

  it("is a person's in a copy, where nothing says that a routine wrote it", async () => {
    await add("Regatta", { Date: on(5) });
    ratings = { Regatta: 60 };
    await run(await routine());
    app.db.delete(ratedCells).run();
    ratings = { Regatta: 90 };
    await run(await routine());
    expect(await cells()).toEqual({ Regatta: [60, "About Regatta"] });
  });

  it("writes nothing but its two columns, and sets nothing off", async () => {
    const row = await add("Regatta", { Date: on(5), Notes: "Mine", Price: 3 });
    const before = (await boris.get(`/api/databases/${db}`)).json().database.rows[0].values;
    const other = await boris.post(`/api/databases/${db}/automations`, { name: "Watch", enabled: true, trigger: { type: "row_changed", propertyIds: [] }, steps: [{ type: "notify", to: [{ kind: "runner" }], title: "Changed" }] });
    ratings = { Regatta: 60 };
    await run(await routine());
    const after = (await boris.get(`/api/databases/${db}`)).json().database.rows.find((one: { id: string }) => one.id === row).values;
    expect(Object.keys(after).filter((id) => JSON.stringify(after[id]) !== JSON.stringify(before[id])).sort()).toEqual(
      [cols.Rating, cols.Why, ...Object.keys(after).filter((id) => /T\d\d:/.test(String(after[id])))].filter((id, i, all) => all.indexOf(id) === i && JSON.stringify(after[id!]) !== JSON.stringify(before[id!])).sort(),
    );
    expect(after).toMatchObject({ [cols.Notes!]: "Mine", [cols.Price!]: 3, [cols.Rating!]: 60 });
    expect(app.db.select().from(automationRuns).where(eq(automationRuns.automationId, other.json().automation.id)).all()).toEqual([]);
  });
});

describe("an answer that can't be used as it is", () => {
  it("is held within its bounds, cleaned, and left out where it speaks of the person", async () => {
    saveAboutMe(app.db, borisId, "Our two children are allergic to nuts.");
    for (const title of ["High", "Low", "Text", "Quote", "Long", "Forgotten"]) await add(title, { Date: on(3) });
    const n = (title: string) => ["High", "Low", "Text", "Quote", "Long", "Forgotten"].indexOf(title) + 1;
    await run(await routine({}, { ai: { sources: { about: true } } }));
    const order = listed(rates()[0]!.text);
    expect(order).toHaveLength(6);
    const at = (title: string) => order.find((one) => one.title === title)!.n;
    expect(n("High")).toBe(1);
    rateSays = JSON.stringify({
      ratings: [
        { n: at("High"), rating: 250, reason: "By [the sea](https://evil.example/) [1]\nand more" },
        { n: `[${at("Low")}]`, rating: "-3", reason: "" },
        { n: at("Text"), rating: "very good", reason: "x" },
        { n: at("Quote"), rating: 71.6, reason: "Fits, as our two children are allergic to nuts" },
        { n: at("Long"), rating: 50, reason: "word ".repeat(200) },
        { n: 99, rating: 5, reason: "nobody" },
      ],
    });
    await run(await routine({}, { ai: { sources: { about: true } } }));
    const now = await cells();
    expect(now.High).toEqual([100, "By the sea [1] and more"]);
    expect(now.Low).toEqual([0, null]);
    expect([now.Text, now.Forgotten]).toEqual([[null, null], [null, null]]);
    expect(now.Quote).toEqual([72, null]);
    expect((now.Long![1] as string).length).toBeLessThanOrEqual(AI_STEP_REASON_MAX);
    expect(result().notices).toEqual(["not_rated", "about_left_out"]);
  });

  it("leaves the numbers as they are, and the new rows without one", async () => {
    await add("Regatta", { Date: on(5), Rating: null });
    rows = [{ [cols.title!]: "Jazz night", Date: inDays(2) }];
    rateSays = "I'd rather not.";
    const done = await run(await routine());
    expect(done).toMatchObject({ status: "ok", outcome: { rows: 1 } });
    expect(done.note).toBe("The entries couldn't be rated this time, or not all of them.");
    expect(await cells()).toEqual({ Regatta: [null, null], "Jazz night": [null, null] });
    // No call left for it, or its column is gone: the rows are added all the same.
    rateSays = null;
    ratings = { Regatta: 50 };
    await settings({ aiRunCalls: 3 });
    const id = await routine({}, { ai: { depth: "checked" } });
    expect((await run(id)).note).toContain("couldn't be rated");
    // The draft, its review and the corrections come first.
    expect(asked.slice(-3).map((call) => call.system.startsWith("You rate"))).toEqual([false, false, false]);
    await settings({ aiRunCalls: 12 });
    await boris.delete(`/api/databases/${db}/properties/${cols.Rating}`);
    rows = [{ [cols.title!]: "Choir evening", Date: inDays(2) }];
    const gone = await run(id);
    expect(gone).toMatchObject({ status: "ok", outcome: { rows: 1 } });
    expect(gone.note).toContain("couldn't be rated");
  });

  it("gives a small model as many entries as it has room for", async () => {
    service = "ollama";
    for (let i = 0; i < 60; i++) await add(`Entry ${i} with a long name ${"and more ".repeat(12)}`, { Date: on(i + 1), Notes: "A long text about it. ".repeat(20) });
    await run(await routine());
    const { length } = listed(rates()[0]!.text);
    expect(length).toBeGreaterThan(30);
    expect(length).toBeLessThan(60);
    expect(rates()[0]!.text.length + rates()[0]!.system.length).toBeLessThan(24_000);
  });
});

describe("Ask me first", () => {
  const access = { edit: "owner", ask: true };
  const holds = async (id: string) => (await boris.get(`/api/automations/${id}/holds`)).json().holds as AutomationHold[];
  const apply = async (id: string, hold: AutomationHold) => boris.post(`/api/automations/${id}/runs/${hold.runId}/apply`, { seen: hold.seen });

  it("shows the rows and all that is rated anew; what is typed meanwhile stays", async () => {
    const [typed, gone] = [await add("Lecture", { Date: on(3) }), await add("Regatta", { Date: on(5) })];
    const locked = await add("Locked", { Date: on(6) });
    await add("Last week", { Date: on(-7) });
    rows = [{ [cols.title!]: "Jazz night", Date: inDays(2) }];
    ratings = { "Jazz night": 90, Lecture: 40, Regatta: 60, Locked: 20 };
    const id = await routine({}, { access });
    const waiting = await run(id);
    expect(waiting).toMatchObject({ status: "held", outcome: { hold: { proposed: 1, rated: 4 } } });
    expect(await cells()).toMatchObject({ Lecture: [null, null] });
    const [hold] = await holds(id);
    expect(hold!.preview).toMatchObject({ kind: "rows", titles: ["Jazz night"] });
    const { cells: shown, rated } = hold!.preview as { cells: { name: string; value: string }[][]; rated: object[] };
    expect(shown[0]).toEqual(expect.arrayContaining([{ name: "Rating", value: "90" }, { name: "Why", value: "About Jazz night" }]));
    expect(rated).toEqual([
      { title: "Lecture", from: null, to: 40, reason: "About Lecture" },
      { title: "Regatta", from: null, to: 60, reason: "About Regatta" },
      { title: "Locked", from: null, to: 20, reason: "About Locked" },
      { title: "Last week", from: null, to: 0, reason: "Over" },
    ]);
    await change(typed, { Rating: 99 });
    await boris.patch(`/api/pages/${locked}`, { locked: true });
    await boris.delete(`/api/pages/${gone}`);
    const applied = await apply(id, hold!);
    expect(applied.statusCode, applied.body).toBe(200);
    await settle();
    expect(await cells()).toEqual({ "Jazz night": [90, "About Jazz night"], Lecture: [99, null], Locked: [null, null], "Last week": [0, "Over"] });
    const [line] = app.db.select().from(automationRuns).where(eq(automationRuns.automationId, id)).all();
    expect(line).toMatchObject({ status: "ok", outcome: { rows: 1, rated: 1, hold: { state: "applied" } } });
    expect(line!.error).toContain("3 ratings weren't written");
  });

  it("waits with ratings alone, and not with nothing", async () => {
    await add("Regatta", { Date: on(5) });
    const id = await routine({}, { access });
    ratings = { Regatta: 60 };
    expect(await run(id)).toMatchObject({ status: "held", outcome: { hold: { proposed: 0, rated: 1 } } });
    const [hold] = await holds(id);
    expect(hold!.preview).toMatchObject({ titles: [], rated: [{ title: "Regatta", to: 60 }] });
    expect((await apply(id, hold!)).statusCode).toBe(200);
    expect(await cells()).toEqual({ Regatta: [60, "About Regatta"] });
    expect(await run(id)).toMatchObject({ status: "ok", outcome: {} });
  });
});

it("works with what its owner may do then, and tells nobody of ratings alone", async () => {
  const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.org", password: "alice-password", locale: "en" });
  await boris.put(`/api/pages/${db}/shares`, { userId: await alice.id(), role: "editor" });
  const res = await alice.post(`/api/databases/${db}/automations`, {
    name: "Finds",
    enabled: true,
    trigger: { type: "manual" },
    steps: [
      { type: "ai", instructions: "Find what is on.", output: { kind: "rows", databaseId: db, max: 5, values: {}, rate: rate() } },
      { type: "notify", to: [{ kind: "runner" }], title: "{{result}}", when: "changed" },
    ],
  });
  const id = res.json().automation.id as string;
  await add("Regatta", { Date: on(5) });
  ratings = { Regatta: 60 };
  await alice.post(`/api/automations/${id}/run`);
  await settle();
  expect(await cells()).toEqual({ Regatta: [60, "About Regatta"] });
  expect((await alice.get("/api/comments/notifications")).json().notifications.filter((n: { kind: string }) => n.kind === "automation")).toEqual([]);
  await boris.put(`/api/pages/${db}/shares`, { userId: await alice.id(), role: "viewer" });
  ratings = { Regatta: 10 };
  await alice.post(`/api/automations/${id}/run`);
  await settle();
  expect(await cells()).toEqual({ Regatta: [60, "About Regatta"] });
});

it("refuses columns that don't fit, or are used twice", async () => {
  const refusal = async (over: Record<string, unknown>) => {
    const res = await boris.post(`/api/databases/${db}/automations`, {
      trigger: { type: "manual" },
      steps: [{ type: "ai", instructions: "x", output: { kind: "rows", databaseId: db, max: 3, values: {}, rate: rate(over) } }],
    });
    return res.statusCode === 200 ? null : (res.json().message as string);
  };
  const other = (await boris.post("/api/databases", { workspaceId: space, parentId: null, title: "Other" })).json().database.views[0].id;
  expect(await refusal({ viewId: view, marks: { propertyId: cols.State, liked: ["loved"], disliked: [] } })).toBeNull();
  for (const over of [
    { propertyId: cols.Why },
    { propertyId: "nothing" },
    { reasonId: cols.Rating },
    { reasonId: cols.Date },
    { overId: cols.Notes },
    { viewId: other },
    { viewId: "nothing" },
    { marks: { propertyId: cols.Notes, liked: [], disliked: [] } },
  ])
    expect([over, await refusal(over)]).toEqual([over, "A column for the rating, or the view under “Rate again”, no longer fits this database."]);
});
