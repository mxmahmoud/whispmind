import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { onDevice, type DatabaseProperty } from "@whispmind/shared";
import { pages, reminders, users } from "../src/db/schema.js";
import { writeContent, type ProseMirrorNode } from "../src/collab.js";
import { deviceWidgets, type DeviceWidgets, type WidgetAnswer } from "../src/device-widgets.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/** What the widgets of the Android app show: planned to-dos, and today with its appointments, to-dos and reminders. */

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let borisId: string;
let aliceId: string;
let ws: string;

// A Friday, in the morning in Berlin.
const NOW = new Date("2026-12-25T08:00:00Z");
beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  app = await makeApp();
  boris = await setupAdmin(app);
  await boris.patch("/api/auth/me", { locale: "en" });
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password", locale: "en" });
  [borisId, aliceId] = [await boris.id(), await alice.id()];
  ws = await boris.personalWorkspace();
});
afterEach(async () => {
  await app.close();
  vi.useRealTimers();
});

const text = (s: string): ProseMirrorNode => ({ type: "text", text: s });
const on = (date: string, attrs: Record<string, unknown> = {}): ProseMirrorNode => ({ type: "dateMention", attrs: { id: `d-${date}`, date, ...attrs } });
const todo = (words: string, ...rest: ProseMirrorNode[]): ProseMirrorNode => ({
  type: "taskItem",
  attrs: { checked: false },
  content: [{ type: "paragraph", content: [text(words), ...rest] }],
});
const list = (...items: ProseMirrorNode[]): ProseMirrorNode => ({ type: "doc", content: [{ type: "taskList", content: items }] });
const write = (id: string, doc: ProseMirrorNode) => writeContent(app.collab, app.db, id, doc, null);
const page = async (title: string, ...items: ProseMirrorNode[]) => {
  const id = await boris.createPage(ws, title);
  await write(id, list(...items));
  return id;
};

const ask = async (c: Client, kinds: string[], tz = "Europe/Berlin") => {
  const res = await c.post("/api/device/widgets", { tz, widgets: kinds.map((kind, n) => ({ id: String(n), kind })) });
  expect(res.statusCode, res.body).toBe(200);
  return res.json() as DeviceWidgets;
};
const one = async (c: Client, kind: string, tz?: string) => (await ask(c, [kind], tz)).widgets[0] as WidgetAnswer;
const titles = (answer: WidgetAnswer) => answer.items.map((item) => item.title);

/** A database with a date, rows on these dates, and maybe a status. */
async function calendar(name: string, rows: Record<string, unknown>, status = false) {
  const id = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: name })).json().database.id as string;
  const column = async (name: string, type: string) => (await boris.post(`/api/databases/${id}/properties`, { name, type, config: {} })).json().property as DatabaseProperty;
  const date = await column("When", "date");
  const state = status ? await column("State", "status") : undefined;
  const ids: Record<string, string> = {};
  for (const [title, when] of Object.entries(rows)) {
    const made = await boris.post(`/api/databases/${id}/rows`, { title, values: { [date.id]: typeof when === "string" ? { start: when, end: null } : when } });
    expect(made.statusCode, made.body).toBe(200);
    ids[title] = made.json().row.id;
  }
  return { id, ids, date: date.id, state };
}
/** Puts calendars on the person's home page, in the blocks that show one. */
async function atHome(c: Client, ...databases: string[]) {
  const home = (await c.get("/api/home")).json().pageId as string;
  const sources = databases.map((databaseId) => ({ databaseId, propertyId: null, color: "green" }));
  app.db
    .update(pages)
    .set({ contentJson: { type: "doc", content: [{ type: "columnList", content: [{ type: "upcomingEvents", attrs: { sources, days: 7 } }] }, { type: "calendarBlock", attrs: { id: "c", sources } }] } })
    .where(eq(pages.id, home))
    .run();
}

describe("the widget with to-dos", () => {
  it("lists the planned ones, the soonest first, says how many others there are, and gives what ticks them off", async () => {
    const old = await page("Money", todo("Pay the rent ", on("2026-12-22")));
    app.db.update(pages).set({ updatedAt: new Date("2025-01-01") }).where(eq(pages.id, old)).run();
    await page("Household", todo("Cinnamon"), todo("Water the plants ", on("2026-12-25T09:00")), todo("Ask ", { type: "userMention", attrs: { id: "m", userId: borisId, name: "Boris" } }), todo("Call ", on("2027-01-05")));
    const answer = await one(boris, "tasks");
    expect(titles(answer)).toEqual(["Pay the rent", "Water the plants", "Call", "Ask @Boris"]);
    expect(answer).toMatchObject({ id: "0", more: 0, unplanned: 1 });
    expect(answer.items[0]).toEqual({
      what: "task",
      title: "Pay the rent",
      from: "Money",
      url: `/page/${old}#task-0`,
      day: "2026-12-22",
      task: { pageId: old, key: "i:0", text: "Pay the rent", date: "2026-12-22" },
    });
    expect(answer.items[1]).toMatchObject({ day: "2026-12-25", time: "09:00" });
    expect(answer.items[3]).not.toHaveProperty("day");
    expect(answer.items[3]!.task!.date).toBeNull();
    const done = await boris.post("/api/tasks/check", { ...answer.items[0]!.task, checked: true, today: "2026-12-25" });
    expect(done.statusCode).toBe(200);
    expect(titles(await one(boris, "tasks"))).toEqual(["Water the plants", "Call", "Ask @Boris"]);
  });

  it("gives no way to tick off what one may only read, or what is on a locked page, and nothing of a page one can't open", async () => {
    const shared = await page("Shared", todo("Bring cake ", on("2026-12-26")));
    await page("Secret", todo("Buy the present ", on("2026-12-24")));
    await boris.put(`/api/pages/${shared}/shares`, { userId: aliceId, role: "viewer" });
    const hers = (await one(alice, "tasks")).items;
    expect(hers.map((item) => item.title)).toEqual(["Bring cake"]);
    expect(hers[0]).not.toHaveProperty("task");
    await boris.put(`/api/pages/${shared}/shares`, { userId: aliceId, role: "editor" });
    expect((await one(alice, "tasks")).items[0]).toHaveProperty("task");
    app.db.update(pages).set({ locked: true }).where(eq(pages.id, shared)).run();
    expect((await one(alice, "tasks")).items[0]).not.toHaveProperty("task");
    await boris.delete(`/api/pages/${shared}`);
    expect((await one(alice, "tasks")).items).toEqual([]);
  });

  it("stops at 50 and counts the rest, and stays small whatever the texts are", async () => {
    await page("Many", ...Array.from({ length: 61 }, (_, n) => todo(`${n} ${"ツ".repeat(490)} `, on("2026-12-27"))));
    const small = await ask(boris, ["tasks"]);
    const answer = small.widgets[0] as WidgetAnswer;
    expect(answer.items.length + answer.more).toBe(61);
    expect(answer.items.length).toBe(50);
    expect(answer.items[0]!.title).toHaveLength(200);
    expect(answer.items[0]!.task!.text.length).toBeGreaterThan(490);
    const eight = await boris.post("/api/device/widgets", { tz: "UTC", widgets: Array.from({ length: 8 }, (_, n) => ({ id: `${n}`, kind: n % 2 ? "tasks" : "today" })) });
    expect(Buffer.byteLength(eight.body)).toBeLessThan(128 * 1024);
    const [first] = (eight.json() as DeviceWidgets).widgets as WidgetAnswer[];
    expect(first!.items.length).toBeLessThan(50);
    expect(first!.items.length).toBeGreaterThan(0);
  });
});

describe("the widget of today", () => {
  it("joins the appointments of the home page, to-dos and reminders, from 30 days ago to 8 days ahead", async () => {
    const family = await calendar("Family", { Dentist: "2026-12-25T10:30", Holidays: { start: "2026-12-23", end: "2026-12-28" }, Later: "2027-01-02", "Too late": "2027-01-03", Yesterday: "2026-12-24", Tomorrow: "2026-12-26" });
    await atHome(boris, family.id);
    const money = await page("Money", todo("Pay the rent ", on("2026-12-22")), todo("Too old ", on("2026-11-24")), todo("Just in ", on("2026-11-25")), todo("In a week ", on("2027-01-01")));
    await boris.post("/api/reminders", { text: "Call the bank", date: "2026-12-26T09:00", remindAt: "2026-12-26T08:00:00Z", pageId: money });
    const answer = await one(boris, "today");
    expect(answer.items.map((item) => [item.what, item.title, item.day, item.time])).toEqual([
      ["task", "Just in", "2026-11-25", undefined],
      ["task", "Pay the rent", "2026-12-22", undefined],
      ["event", "Holidays", "2026-12-23", undefined],
      ["event", "Dentist", "2026-12-25", "10:30"],
      ["event", "Tomorrow", "2026-12-26", undefined],
      ["reminder", "Call the bank", "2026-12-26", "09:00"],
      ["task", "In a week", "2027-01-01", undefined],
      ["event", "Later", "2027-01-02", undefined],
    ]);
    expect(answer).toMatchObject({ more: 0, calendars: 1, until: "2027-01-02" });
    expect(answer.items[2]).toEqual({ what: "event", title: "Holidays", from: "Family", url: `/page/${family.ids.Holidays}`, day: "2026-12-23", last: "2026-12-28", color: "green" });
  });

  it("calls an appointment overdue only where its database says what is done, and leaves out what is", async () => {
    const chores = await calendar("Chores", { Sweep: "2026-12-20", Paint: "2026-12-21" }, true);
    const done = chores.state!.config.options!.find((o) => o.group === "done")!.id;
    await boris.patch(`/api/databases/${chores.id}/rows/${chores.ids.Paint}`, { values: { [chores.state!.id]: done } });
    await atHome(boris, chores.id);
    expect((await one(boris, "today")).items).toEqual([expect.objectContaining({ title: "Sweep", open: true, day: "2026-12-20" })]);
  });

  it("looks at the page chosen to open at start as well, and says when there is no calendar at all", async () => {
    expect(await one(boris, "today")).toMatchObject({ items: [], calendars: 0 });
    const family = await calendar("Family", { Dentist: "2026-12-25T10:30" });
    const start = await boris.createPage(ws, "Start");
    app.db.update(pages).set({ contentJson: { type: "doc", content: [{ type: "calendarBlock", attrs: { id: "c", sources: [{ databaseId: family.id }] } }] } }).where(eq(pages.id, start)).run();
    app.db.update(users).set({ startPageId: start }).where(eq(users.id, borisId)).run();
    expect(await one(boris, "today")).toMatchObject({ items: [{ title: "Dentist", color: "blue" }], calendars: 1 });
  });

  it("shows nothing of a calendar one may no longer open, or that is in the trash", async () => {
    const family = await calendar("Family", { Dentist: "2026-12-25" });
    await boris.put(`/api/pages/${family.id}/shares`, { userId: aliceId, role: "viewer" });
    await atHome(alice, family.id);
    expect(titles(await one(alice, "today"))).toEqual(["Dentist"]);
    await boris.delete(`/api/pages/${family.id}`);
    expect(await one(alice, "today")).toMatchObject({ items: [], calendars: 0 });
    await boris.post(`/api/pages/${family.id}/restore`);
    await boris.delete(`/api/pages/${family.id}/shares/${aliceId}`);
    expect(await one(alice, "today")).toMatchObject({ items: [], calendars: 0 });
  });

  it("makes one line of a to-do and the reminder on its date, unless that goes off on another day", async () => {
    const remind = (remindAt: string) => ({ remindAt, remindUser: borisId });
    await page("Money", todo("Pay the rent ", on("2026-12-26", remind("2026-12-26T07:30:00Z"))), todo("Buy tickets ", on("2026-12-27", remind("2026-12-25T09:00:00Z"))));
    const { items } = await one(boris, "today");
    expect(items.map((item) => [item.what, item.title, item.day, item.time, !!item.bell])).toEqual([
      ["reminder", "Buy tickets", "2026-12-25", "10:00", false],
      ["task", "Pay the rent", "2026-12-26", "08:30", true],
      ["task", "Buy tickets", "2026-12-27", undefined, false],
    ]);
    // Put off until tomorrow, a reminder of a to-do that is overdue has a line of its own.
    const rent = app.db.select().from(reminders).all().find((r) => r.text === "Pay the rent")!;
    app.db.update(reminders).set({ snoozedUntil: new Date("2026-12-27T07:00:00Z") }).where(eq(reminders.id, rent.id)).run();
    expect((await one(boris, "today")).items.filter((item) => item.title === "Pay the rent").map((item) => [item.what, item.day])).toEqual([["task", "2026-12-26"], ["reminder", "2026-12-27"]]);
  });

  it("goes by the day of the device, wherever the server is", async () => {
    const zoned = await calendar("Calls", { Call: "2026-12-26T02:00:00Z", Wall: "2026-12-26T02:00" });
    await atHome(boris, zoned.id);
    const days = async (tz: string) => (await one(boris, "today", tz)).items.map((item) => `${item.title} ${item.day} ${item.time}`);
    expect(await days("America/Los_Angeles")).toEqual(["Call 2026-12-25 18:00", "Wall 2026-12-26 02:00"]);
    // There it is the 25th until 11:00 UTC.
    expect(await days("Pacific/Auckland")).toEqual(["Wall 2026-12-26 02:00", "Call 2026-12-26 15:00"]);
    const user = app.db.select().from(users).where(eq(users.id, borisId)).get()!;
    const at = (now: string, tz: string) => deviceWidgets(app.db, user, { tz, widgets: [{ id: "1", kind: "today" }] }, new Date(now)).widgets[0] as WidgetAnswer;
    // Over in Auckland, tomorrow's in Los Angeles; New Year in between changes nothing.
    expect(at("2026-12-26T12:00:00Z", "Pacific/Auckland").items).toEqual([]);
    expect(at("2026-12-26T06:00:00Z", "America/Los_Angeles").items).toHaveLength(2);
    expect(at("2027-01-01T00:00:00Z", "UTC").items).toEqual([]);
    // The night in which summer time begins.
    expect(onDevice("2026-03-29T01:30:00Z", "Europe/Berlin")).toEqual({ day: "2026-03-29", time: "03:30" });
    expect([onDevice("2026-12-25", "UTC"), onDevice("soon", "UTC")]).toEqual([{ day: "2026-12-25", time: undefined }, null]);
  });

  it("keeps what is to come when there is too much, and counts only what is shown", async () => {
    await page("Old", ...Array.from({ length: 70 }, (_, n) => todo(`Old ${n} `, on("2026-12-20"))));
    await page("New", todo("Today ", on("2026-12-25")), todo("The day after ", on("2026-12-27")));
    const answer = await one(boris, "today");
    expect(answer.items).toHaveLength(60);
    expect(answer.items.at(-1)!.title).toBe("Today");
    expect(answer).toMatchObject({ more: 11, until: "2026-12-26" });
  });

  it("says up to which day it knows everything when the days ahead don't all fit", async () => {
    const days = (count: number, date: string) => Array.from({ length: count }, (_, n) => todo(`${date} ${n} `, on(date)));
    await page("Week", ...days(30, "2026-12-25"), ...days(20, "2026-12-28"), ...days(20, "2026-12-30"), todo("Last ", on("2027-01-01")));
    const answer = await one(boris, "today");
    expect(answer.items).toHaveLength(60);
    // The 30th is there in part only.
    expect(answer).toMatchObject({ more: 0, until: "2026-12-29" });
    expect(await one(alice, "today")).toMatchObject({ items: [], until: "2027-01-02" });
  });
});

describe("who may ask, and for what", () => {
  it("needs a sign-in, refuses a token, and says whose the answer is", async () => {
    const wish = { tz: "UTC", widgets: [{ id: "1", kind: "tasks" }] };
    expect((await new Client(app).post("/api/device/widgets", wish)).statusCode).toBe(401);
    const { token } = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: 30 })).json();
    expect((await new Client(app).post("/api/device/widgets", wish, { authorization: `Bearer ${token}` })).statusCode).toBe(403);
    expect(await ask(alice, ["today"])).toMatchObject({ user: aliceId, now: NOW.getTime() });
  });

  it("shows a guest what is on the pages shared with them", async () => {
    const shared = await page("Trip", todo("Book the boat ", on("2026-12-25")));
    await page("Secret", todo("Buy the present ", on("2026-12-25")));
    const link = (await boris.post(`/api/pages/${shared}/guests`, { email: "gina@example.com", role: "viewer" })).json().url as string;
    const gina = new Client(app);
    expect((await gina.post(`/api/invitations/${link.split("/invite/")[1]}/accept`, { name: "Gina", email: "gina@example.com", password: "gina-password", locale: "en" })).statusCode).toBe(200);
    const [today, tasks] = (await ask(gina, ["today", "tasks"])).widgets as WidgetAnswer[];
    expect([titles(today!), titles(tasks!), today!.calendars]).toEqual([["Book the boat"], ["Book the boat"], 0]);
  });

  it("refuses what is no wish, but answers the others beside a kind it doesn't know", async () => {
    const refused = async (body: unknown) => expect((await boris.post("/api/device/widgets", body)).statusCode).toBe(400);
    const widgets = [{ id: "1", kind: "tasks" }];
    await refused({ widgets });
    await refused({ tz: "Mars/Olympus", widgets });
    await refused({ tz: "UTC", widgets: [] });
    await refused({ tz: "UTC", widgets: Array.from({ length: 9 }, (_, n) => ({ id: `${n}`, kind: "tasks" })) });
    await refused({ tz: "UTC", widgets, more: true });
    const res = await boris.post("/api/device/widgets", { tz: "UTC", widgets: [{ id: "1", kind: "month", databaseId: 7, columns: [{ id: "x" }] }, ...widgets] });
    expect(res.json().widgets).toEqual([{ id: "1", unknown: true }, { id: "1", items: [], more: 0, unplanned: 0 }]);
  });

  it("changes nothing, and neither prolongs the sign-in nor counts as opening the app", async () => {
    await page("Money", todo("Pay the rent ", on("2026-12-26", { remindAt: "2026-12-26T07:30:00Z", remindUser: borisId })));
    await one(boris, "tasks"); // reads the to-dos of the page once
    const tables = () =>
      (app.db.$client.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND sql NOT LIKE '%VIRTUAL%'").pluck().all() as string[]).map((name) => [name, app.db.$client.prepare(`SELECT * FROM "${name}"`).all()]);
    const before = tables();
    vi.setSystemTime(NOW.getTime() + 25 * 86_400_000);
    const res = await boris.post("/api/device/widgets", { tz: "UTC", widgets: [{ id: "1", kind: "today" }, { id: "2", kind: "tasks" }] });
    expect(res.statusCode).toBe(200);
    expect(res.cookies).toEqual([]);
    expect(tables()).toEqual(before);
  });

  it("answers 30 times a minute", async () => {
    const statuses: number[] = [];
    for (let n = 0; n < 31; n++) statuses.push((await boris.post("/api/device/widgets", { tz: "UTC", widgets: [{ id: "1", kind: "tasks" }] })).statusCode);
    expect(statuses.filter((s) => s === 200)).toHaveLength(30);
    expect(statuses.at(-1)).toBe(429);
  });
});
