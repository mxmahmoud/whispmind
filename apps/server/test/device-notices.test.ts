import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { automationNotices, automations, commentNotifications, pageMentions, reminders, syncState } from "../src/db/schema.js";
import type { DeviceNotice, DeviceNotices } from "../src/device-notices.js";
import { addNotification } from "../src/notifications.js";
import { addRoutineNotice } from "../src/routine-notices.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/** What the Android app asks for: the reminders of the days ahead and what is new, with the texts of a push. */

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let borisId: string;
let aliceId: string;
let ws: string;
let page: string;
let pushes: { title: string; body: string; url: string; tag: string }[];

beforeEach(async () => {
  pushes = [];
  app = await makeApp(undefined, {}, { pushSender: async (_sub, payload) => void pushes.push(JSON.parse(payload)) });
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password", locale: "en" });
  [borisId, aliceId] = [await boris.id(), await alice.id()];
  ws = await boris.personalWorkspace();
  page = await boris.createPage(ws, "Budget");
  await boris.put(`/api/pages/${page}/shares`, { userId: aliceId, role: "commenter" });
  await alice.post("/api/reminders/push-subscriptions", { endpoint: "https://push.example.com/alice", keys: { p256dh: "k", auth: "a" } });
});
afterEach(async () => {
  await app.close();
});

const HOUR = 3600_000;
const ask = async (c: Client) => {
  const res = await c.get("/api/reminders/device");
  expect(res.statusCode).toBe(200);
  return res.json() as DeviceNotices;
};
const remind = async (c: Client, text: string, at: number) =>
  (await c.post("/api/reminders", { text, date: "2026-11-05T09:00", remindAt: new Date(at).toISOString(), pageId: page })).json().reminder.id as string;
const texts = (list: DeviceNotice[]) => list.map(({ title, body, url }) => ({ title, body, url }));

describe("the reminders a device keeps", () => {
  it("are those of the past day and of two weeks ahead, soonest first, as a push says them", async () => {
    const now = Date.now();
    const next = await remind(alice, "Call the bank", now + 2 * HOUR);
    const late = await remind(alice, "Pay the rent", now - HOUR);
    await remind(alice, "Too far", now + 15 * 24 * HOUR);
    await remind(alice, "Long past", now - 25 * HOUR);
    await remind(boris, "Not hers", now + HOUR);
    const { user, now: said, reminders: list, news } = await ask(alice);
    expect(user).toBe(aliceId);
    expect(Math.abs(said - now)).toBeLessThan(60_000);
    expect(news).toEqual([]);
    expect(list).toEqual([
      { id: late, at: now - HOUR, title: "Budget", body: "Pay the rent", url: `/page/${page}` },
      { id: next, at: now + 2 * HOUR, title: "Budget", body: "Call the bank", url: `/page/${page}` },
    ]);
    await app.notifier.tick(new Date(now));
    expect(pushes.find((p) => p.tag === late)).toEqual({ ...texts(list)[0], tag: late });
  });

  it("follow a new time, Later, done and the access to the page", async () => {
    const now = Date.now();
    const id = await remind(alice, "Call the bank", now + HOUR);
    await alice.patch(`/api/reminders/${id}`, { date: "2026-11-05T11:00", remindAt: new Date(now + 3 * HOUR).toISOString() });
    expect((await ask(alice)).reminders.map((r) => r.at)).toEqual([now + 3 * HOUR]);
    await alice.post(`/api/reminders/${id}/snooze`, { until: new Date(now + 5 * HOUR).toISOString() });
    expect((await ask(alice)).reminders.map((r) => r.at)).toEqual([now + 5 * HOUR]);
    // Put off for longer than the days ahead, it comes along later.
    await alice.post(`/api/reminders/${id}/snooze`, { until: new Date(now + 30 * 24 * HOUR).toISOString() });
    expect((await ask(alice)).reminders).toEqual([]);
    const other = await remind(alice, "Post the letter", now + HOUR);
    await alice.post(`/api/reminders/${other}/dismiss`);
    expect((await ask(alice)).reminders).toEqual([]);
    await remind(alice, "Look at the numbers", now + HOUR);
    expect((await ask(alice)).reminders).toHaveLength(1);
    await boris.delete(`/api/pages/${page}/shares/${aliceId}`);
    expect((await ask(alice)).reminders).toEqual([]);
  });

  it("are a hundred at most, the next ones", async () => {
    const start = Date.now() + HOUR;
    for (let i = 0; i < 105; i++)
      app.db
        .insert(reminders)
        .values({ id: `r${i}`, pageId: page, mentionId: `custom:${i}`, userId: aliceId, source: "custom", date: "2026-11-05", remindAt: new Date(start + (104 - i) * 1000), text: "" })
        .run();
    const list = (await ask(alice)).reminders;
    expect(list).toHaveLength(100);
    expect(list[0]!.id).toBe("r104");
    expect(list[0]!.body).toBe("2026-11-05");
  });
});

/** A routine of Boris's without a database, as it is stored. */
function routine(): string {
  const id = randomUUID();
  const trigger = { type: "schedule", frequency: "daily", interval: 1, weekdays: [], monthDay: 1, time: "08:00", timeZone: "UTC", startDate: "2027-01-04", endDate: null };
  app.db.insert(automations).values({ id, databaseId: null, name: "Water the plants", trigger, steps: [], createdBy: borisId }).run();
  return id;
}

describe("what is new for a device", () => {
  it("is the unread part of the feed, with the words and the place of the push", async () => {
    await boris.post(`/api/pages/${page}/comments`, { body: `Look, <@${aliceId}>` });
    const thread = (await alice.get(`/api/pages/${page}/comments`)).json().threads[0].id as string;
    await alice.post(`/api/comments/threads/${thread}/replies`, { body: "Seen" });
    await boris.post(`/api/comments/threads/${thread}/replies`, { body: "Good" });
    await addNotification(app, { userId: aliceId, pageId: page, key: "automation:a1", kind: "automation", title: "Rent is due", body: "In 3 days" });
    const id = routine();
    await addRoutineNotice(app, { automationId: id, userId: aliceId, key: "step0:r1", kind: "automation", title: "Water them", body: "Now" });
    const content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "userMention", attrs: { id: "m1", userId: aliceId, name: "Alice" } }] }] };
    await boris.put(`/api/pages/${page}/content`, { content });
    await expect.poll(() => pushes.length).toBe(5);

    const { news } = await ask(alice);
    const inOrder = (list: { title: string; body: string }[]) => [...list].sort((a, b) => (a.title + a.body).localeCompare(b.title + b.body));
    expect(inOrder(texts(news))).toEqual(inOrder(pushes.map(({ title, body, url }) => ({ title, body, url }))));
    expect(news.map((n) => n.at)).toEqual([...news.map((n) => n.at)].sort((a, b) => b - a));
    // Who owns the routine is led to its history.
    await addRoutineNotice(app, { automationId: id, userId: borisId, key: "failed:r1", kind: "system", title: "It failed" });
    expect((await ask(boris)).news.find((n) => n.title === "It failed")).toMatchObject({ body: "Water the plants", url: `/routines/${id}?tab=history&run=r1` });

    // Read somewhere else, nothing of it is new any more.
    await alice.post("/api/comments/notifications/read", {});
    expect((await ask(alice)).news).toEqual([]);
  });

  it("leaves out what was sent quietly, until a newer one in its place isn't quiet", async () => {
    const notice = { userId: aliceId, pageId: page, key: "automation:a1", kind: "automation" as const, title: "Row added" };
    const id = await addNotification(app, { ...notice, quiet: true });
    const automationId = routine();
    const personal = { automationId, userId: aliceId, key: "step0:r1", kind: "automation" as const, title: "Done" };
    const own = await addRoutineNotice(app, { ...personal, quiet: true });
    expect((await alice.get("/api/comments/notifications")).json().notifications).toHaveLength(2);
    expect((await ask(alice)).news).toEqual([]);
    expect(await addNotification(app, notice)).toBe(id);
    expect(await addRoutineNotice(app, personal)).toBe(own);
    expect((await ask(alice)).news.map((n) => n.id).sort()).toEqual([id, own].sort());
    await addNotification(app, { ...notice, quiet: true });
    expect((await ask(alice)).news.map((n) => n.id)).toEqual([own]);
    // A note that is too old to matter goes with the next one.
    app.db.update(syncState).set({ value: new Date(Date.now() - 8 * 24 * HOUR).toISOString() }).where(eq(syncState.key, `quiet:${id}`)).run();
    await addNotification(app, { ...notice, key: "automation:a2", quiet: true });
    expect(app.db.select().from(syncState).where(eq(syncState.key, `quiet:${id}`)).get()).toBeUndefined();
  });

  it("gives the same entry another time when a newer notice took its place", async () => {
    const notice = { userId: aliceId, pageId: page, key: "automation:a1", kind: "automation" as const, title: "3 rows" };
    const id = (await addNotification(app, notice))!;
    app.db.update(pageMentions).set({ createdAt: new Date(Date.now() - HOUR) }).where(eq(pageMentions.id, id)).run();
    const [before] = (await ask(alice)).news;
    await addNotification(app, { ...notice, title: "4 rows" });
    const [after] = (await ask(alice)).news;
    expect([before!.id, after!.id, after!.title]).toEqual([id, id, "4 rows"]);
    expect(after!.at).toBeGreaterThan(before!.at);
  });

  it("goes back a week and to twenty entries at most", async () => {
    const id = (await addNotification(app, { userId: aliceId, pageId: page, key: "automation:old", kind: "automation", title: "Old" }))!;
    app.db.update(pageMentions).set({ createdAt: new Date(Date.now() - 8 * 24 * HOUR) }).where(eq(pageMentions.id, id)).run();
    expect((await ask(alice)).news).toEqual([]);
    for (let i = 0; i < 25; i++) await addNotification(app, { userId: aliceId, pageId: page, key: `automation:n${i}`, kind: "automation", title: `N${i}` });
    expect((await ask(alice)).news).toHaveLength(20);
  });

  it("follows the access to the page", async () => {
    await addNotification(app, { userId: aliceId, pageId: page, key: "automation:a1", kind: "automation", title: "Rent is due" });
    await boris.delete(`/api/pages/${page}/shares/${aliceId}`);
    expect((await ask(alice)).news).toEqual([]);
  });
});

describe("who may ask", () => {
  it("is a person who is signed in, about their own things, and asking changes nothing", async () => {
    await addNotification(app, { userId: aliceId, pageId: page, key: "automation:a1", kind: "automation", title: "Rent is due" });
    await remind(alice, "Call the bank", Date.now() - 1000);
    const stored = () =>
      JSON.stringify([reminders, pageMentions, automationNotices, commentNotifications].map((table) => app.db.select().from(table).all()));
    const before = stored();
    expect((await ask(alice)).news).toHaveLength(1);
    expect(stored()).toBe(before);
    expect(await ask(boris)).toMatchObject({ user: borisId, reminders: [], news: [] });

    const nobody = await new Client(app).get("/api/reminders/device");
    expect([nobody.statusCode, nobody.json().error]).toEqual([401, "unauthorized"]);
    await alice.post("/api/auth/logout");
    expect((await alice.get("/api/reminders/device")).statusCode).toBe(401);
    const { token } = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null })).json();
    const byToken = await app.inject({ url: "/api/reminders/device", headers: { authorization: `Bearer ${token}` } });
    expect(byToken.statusCode).toBe(403);
  });
});
