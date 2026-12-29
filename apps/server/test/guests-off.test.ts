import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { asc, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { automationRuns, automations } from "../src/db/schema.js";
import type { DeviceNotices } from "../src/device-notices.js";
import { addNotification } from "../src/notifications.js";
import { addRoutineNotice } from "../src/routine-notices.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";

/**
 * While administrators have turned guests off, nothing goes to a guest and nothing is done in their name. Once guests are allowed
 * again, what comes from then on works as before, and what was held back is listed, but not sent.
 */

const MIN = 60_000;
const SMTP = { host: "smtp.example.com", port: 587, security: "starttls", user: "whispmind", password: "s3cret" };

let app: FastifyInstance;
let boris: Client;
let gina: Client;
let ginaId: string;
let page: string;
let base: { id: string; title: string };
let mails: { to: string; subject: string }[];
let pushes: { title: string; tag: string }[];
/** What was sent to the webhook of a routine. */
let calls: string[];
let server: http.Server;
let hook: string;

beforeEach(async () => {
  [mails, pushes, calls] = [[], [], []];
  server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (part) => (body += part));
    req.on("end", () => {
      calls.push(body);
      res.writeHead(200).end();
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  hook = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`;
  app = await makeApp(undefined, {}, {
    mailSender: async (m) => void mails.push(m),
    pushSender: async (_sub, payload) => void pushes.push(JSON.parse(payload)),
  });
  boris = await setupAdmin(app);
  const ws = (await boris.post("/api/workspaces", { name: "Hotel" })).json().workspace.id as string;
  page = await boris.createPage(ws, "Rooms");
  const made = (await boris.post("/api/databases", { workspaceId: ws, parentId: page, title: "Repairs" })).json().database;
  base = { id: made.id, title: made.properties.find((p: { type: string }) => p.type === "title").id };
  const { url } = (await boris.post(`/api/pages/${page}/guests`, { email: "gina@example.com", role: "editor" })).json();
  gina = new Client(app);
  const accepted = await gina.post(`/api/invitations/${url.split("/invite/")[1]}/accept`, { name: "Gina", email: "gina@example.com", password: "gina-password", locale: "en" });
  expect(accepted.json().user.role).toBe("guest");
  ginaId = accepted.json().user.id;
  await gina.post("/api/reminders/push-subscriptions", { endpoint: "https://push.example.com/gina", keys: { p256dh: "k", auth: "a" } });
  await boris.put("/api/admin/mail", { provider: "smtp", from: "Whispmind <whispmind@example.com>", smtp: SMTP });
  expect((await boris.put("/api/admin/settings", { webhookPrivateNetworks: true })).statusCode).toBe(200);
});
afterEach(async () => {
  await app.close();
  server.close();
});

const allow = async (allowGuests: boolean) => expect((await boris.put("/api/admin/settings", { allowGuests })).statusCode).toBe(200);
/** What went out since it was last asked, by e-mail and to the device. */
async function sent() {
  // A mention is told of after the page is written, one person after the other.
  await new Promise((resolve) => setTimeout(resolve, 20));
  await app.mailer.idle();
  const out = { mails: mails.splice(0).map((m) => m.subject), pushes: pushes.splice(0).map((p) => p.title) };
  expect(mails).toEqual([]);
  return out;
}
const NOTHING = { mails: [], pushes: [] };
const both = (title: string) => ({ mails: [title], pushes: [title] });
type Entry = { kind: string; title: string | null; excerpt: string; read: boolean };
const feed = async () => (await gina.get("/api/comments/notifications")).json().notifications as Entry[];
/** What the Android app of the guest shows by itself. */
const device = async () => (await gina.get("/api/reminders/device")).json() as DeviceNotices;

describe("while guests are turned off, a guest is not told", () => {
  it("that somebody mentions them in a page, nor of it later", async () => {
    const mention = (...ids: string[]) => ({
      type: "doc",
      content: ids.map((id) => ({ type: "paragraph", content: [{ type: "text", text: `${id} ` }, { type: "userMention", attrs: { id, userId: ginaId, name: "Gina" } }] })),
    });
    const write = async (...ids: string[]) => expect((await boris.put(`/api/pages/${page}/content`, { content: mention(...ids) })).statusCode).toBe(200);
    await write("before");
    expect(await sent()).toEqual(both("Boris mentioned you in Rooms"));

    await allow(false);
    await write("before", "meanwhile");
    expect(await sent()).toEqual(NOTHING);

    // It stands in their list. The page saved again tells them of the new mention alone, and so does the phone.
    await allow(true);
    expect(await feed()).toMatchObject([{ kind: "page_mention", read: false }, { kind: "page_mention" }]);
    const known = (await device()).news.map((n) => n.id);
    expect(known).toHaveLength(1);
    await write("before", "meanwhile", "after");
    expect(await sent()).toEqual(both("Boris mentioned you in Rooms"));
    expect((await device()).news.filter((n) => !known.includes(n.id)).map((n) => n.body)).toEqual([expect.stringContaining("after")]);
  });

  it("of a mention in a comment or a reply, nor of it later", async () => {
    await gina.post(`/api/pages/${page}/comments`, { body: "Is room 4 free?" });
    const thread = (await gina.get(`/api/pages/${page}/comments`)).json().threads[0].id as string;
    const reply = async (body: string) => expect((await boris.post(`/api/comments/threads/${thread}/replies`, { body })).statusCode).toBe(200);
    await allow(false);
    await reply("Yes");
    await reply(`<@${ginaId}> until Friday`);
    expect(await sent()).toEqual(NOTHING);

    await allow(true);
    expect((await feed()).map((n) => [n.kind, n.read])).toEqual(expect.arrayContaining([["mention", false], ["reply", false]]));
    expect((await device()).news).toEqual([]);
    await reply("Or longer");
    expect(await sent()).toEqual(both("Boris replied in Rooms"));
    expect((await device()).news).toHaveLength(1);
  });

  it("of a reminder that goes off, which is listed; the next ones come", async () => {
    const remind = async (text: string, at: number) =>
      (await gina.post("/api/reminders", { text, date: "2026-11-05T09:00", remindAt: new Date(at).toISOString(), pageId: page })).json().reminder.id as string;
    const start = Date.now();
    const [first, second] = [await remind("Call the plumber", start - 2 * MIN), await remind("Buy bulbs", start - MIN)];
    await remind("Air the rooms", start + 5 * MIN);
    await allow(false);
    await app.notifier.tick(new Date(start));
    expect(await sent()).toEqual(NOTHING);

    await allow(true);
    await app.notifier.tick(new Date(start + MIN));
    expect(await sent()).toEqual(NOTHING);
    const listed = (await gina.get("/api/reminders")).json().reminders as { text: string; due: boolean; quiet?: true }[];
    expect(listed.map((r) => [r.text, r.due, r.quiet])).toEqual([["Call the plumber", true, true], ["Buy bulbs", true, true], ["Air the rooms", false, undefined]]);
    // Nor do the app that is open and the phone bring them then: they show what isn't quiet.
    expect((await device()).reminders.map((r) => r.body)).toEqual(["Air the rooms"]);
    await app.notifier.tick(new Date(start + 5 * MIN));
    expect(await sent()).toEqual(both("Rooms"));

    // Put off, one of them goes off again, and is a reminder like any other then.
    await gina.post(`/api/reminders/${first}/snooze`, { until: new Date(start + 10 * MIN).toISOString() });
    expect((await device()).reminders.map((r) => r.id)).toContain(first);
    await app.notifier.tick(new Date(start + 10 * MIN));
    expect(await sent()).toEqual(both("Rooms"));
    const quiet = (await gina.get("/api/reminders")).json().reminders.filter((r: { quiet?: true }) => r.quiet);
    expect(quiet.map((r: { id: string }) => r.id)).toEqual([second]);
  });

  it("anything by a button, a routine or the server, which hear that they weren't", async () => {
    const { id } = (await boris.post("/api/automations", { name: "Morning", enabled: true, trigger: { type: "manual" }, steps: [{ type: "webhook", url: hook }] })).json().automation;
    const page_ = () => addNotification(app, { userId: ginaId, pageId: page, key: "button:b1", kind: "automation", title: "A tap drips" });
    const routine = () => addRoutineNotice(app, { automationId: id, userId: ginaId, key: "step0:r1", kind: "automation", title: "Good morning" });
    await allow(false);
    expect([await page_(), await routine()]).toEqual([null, null]);
    expect(await sent()).toEqual(NOTHING);
    await allow(true);
    expect(await feed()).toEqual([]);
    expect([await page_(), await routine()]).toEqual([expect.any(String), expect.any(String)]);
    expect(await sent()).toEqual({ mails: ["A tap drips", "Good morning"], pushes: ["A tap drips", "Good morning"] });
  });

  it("how to choose a new password, and a link from before waits with them", async () => {
    const texts: string[] = [];
    const send = app.mailer.send;
    app.mailer.send = async (mail) => {
      texts.push(mail.action!.url);
      await send(mail);
    };
    const anyone = new Client(app);
    const forgot = async () => expect((await anyone.post("/api/auth/forgot", { email: "gina@example.com" })).json()).toEqual({ ok: true });
    await forgot();
    expect((await sent()).mails).toHaveLength(1);
    const token = texts[0]!.split("/reset/")[1]!;
    const reset = async () => (await anyone.post("/api/auth/reset", { token, password: "another-password" })).statusCode;

    await allow(false);
    await forgot();
    expect(await sent()).toEqual(NOTHING);
    expect((await anyone.get(`/api/auth/reset/${token}`)).statusCode).toBe(404);
    expect(await reset()).toBe(404);
    await allow(true);
    expect((await anyone.get(`/api/auth/reset/${token}`)).json()).toEqual({ email: "gina@example.com" });
    expect(await reset()).toBe(200);
  });
});

describe("while guests are turned off, nothing runs in a guest's name", () => {
  const titles = async () => ((await boris.post(`/api/databases/${base.id}/query`, {})).json().rows as { title: string }[]).map((r) => r.title);
  const automation = async (trigger: object) => {
    const steps = [{ type: "webhook", url: hook, body: "ring" }];
    const res = await gina.post(`/api/databases/${base.id}/automations`, { name: "Ring", enabled: true, trigger, steps });
    expect(res.statusCode, res.body).toBe(200);
    return res.json().automation.id as string;
  };
  const lines = (id: string) =>
    app.db.select({ status: automationRuns.status, error: automationRuns.error }).from(automationRuns).where(eq(automationRuns.automationId, id)).orderBy(asc(automationRuns.createdAt)).all();
  const on = (id: string) => app.db.select({ on: automations.enabled }).from(automations).where(eq(automations.id, id)).get()!.on;
  const HELD = { status: "skipped", error: "guests_off" };

  it("on a schedule: the times that came meanwhile are not made up for, and the next one runs", async () => {
    const id = await automation({ type: "schedule", frequency: "daily", interval: 1, weekdays: [], monthDay: 1, time: "08:00", timeZone: "UTC", startDate: "2027-01-04", endDate: null });
    const day = (n: number, time = "08:01") => new Date(`2027-01-0${n}T${time}:00Z`);
    await allow(false);
    for (const n of [4, 5]) await app.automations.tick(day(n));
    expect([calls, lines(id), on(id)]).toEqual([[], [HELD, HELD], true]);
    await allow(true);
    await app.automations.tick(day(5, "08:05"));
    expect(calls).toEqual([]);
    await app.automations.tick(day(6));
    expect(calls).toEqual(["ring"]);
  });

  it("when a row is added: it stays on, however often that happens, and says why nothing ran", async () => {
    const id = await automation({ type: "row_added" });
    const add = async (title: string) => {
      expect((await boris.post(`/api/databases/${base.id}/rows`, { title, values: {} })).statusCode).toBe(200);
      await app.automations.idle();
    };
    await allow(false);
    // More than would pause one that fails.
    for (let i = 0; i < 25; i++) await add(`Tap ${i}`);
    expect(calls).toEqual([]);
    expect(lines(id).every((line) => line.status === HELD.status && line.error === HELD.error)).toBe(true);
    expect(on(id)).toBe(true);
    const shown = (await boris.get(`/api/databases/${base.id}/automations`)).json().automations[0].runs[0];
    expect(shown).toMatchObject({ status: "skipped", reason: "guests_off", error: null });
    await allow(true);
    await add("Lamp");
    expect(calls).toEqual(["ring"]);
  });

  it("from a template that comes again: not made meanwhile nor afterwards, and made at the next time", async () => {
    const template = (await boris.post(`/api/databases/${base.id}/templates`)).json().template.id as string;
    await boris.patch(`/api/pages/${template}`, { title: "Round" });
    const rule = { frequency: "daily", interval: 1, weekdays: [], monthDay: 1, time: "08:00", timeZone: "UTC", startDate: "2026-01-01", parentId: null, dateProperty: null, enabled: true };
    const saved = await gina.put(`/api/pages/${template}/recurrence`, rule);
    expect(saved.statusCode, saved.body).toBe(200);
    const due = Date.parse(saved.json().recurrence.nextRunAt);
    await allow(false);
    await app.recurrences.tick(new Date(due + MIN));
    expect(await titles()).toEqual([]);
    const why = (await boris.get(`/api/pages/${template}/recurrence`)).json().recurrence.lastError;
    expect(why).toBe("The person who set this up is a guest, and guests are turned off on this server.");
    await allow(true);
    await app.recurrences.tick(new Date(due + 2 * MIN));
    expect(await titles()).toEqual([]);
    await app.recurrences.tick(new Date(due + 24 * 60 * MIN + MIN));
    expect(await titles()).toEqual([expect.stringMatching(/^Round/)]);
    expect((await gina.get(`/api/pages/${template}/recurrence`)).json().recurrence.lastError).toBeNull();
  });
});
