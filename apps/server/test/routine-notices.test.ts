import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { NOTIFY_PER_HOUR } from "@whispmind/shared";
import { automationNotices, automationRuns, automations, users } from "../src/db/schema.js";
import { addNotification, countTold, NOTICE_BODY_MAX, NOTICE_LIMIT, NOTICE_TITLE_MAX } from "../src/notifications.js";
import { addRoutineNotice } from "../src/routine-notices.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let admin: Client;
let alex: Client;
let sam: Client;
let eve: Client;
let alexId: string;
let samId: string;
let pushes: { endpoint: string; payload: Record<string, string> }[];
let mails: { to: string; subject: string; text: string }[];

const SMTP = { provider: "smtp", from: "Whispmind <whispmind@example.com>", smtp: { host: "smtp.example.com", port: 587, security: "starttls", user: "whispmind", password: "s3cret" } };

beforeEach(async () => {
  pushes = [];
  mails = [];
  app = await makeApp(undefined, {}, {
    pushSender: async (sub, payload) => void pushes.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) }),
    mailSender: async (m) => void mails.push(m),
  });
  admin = await setupAdmin(app);
  const join = async (name: string) => {
    const client = await inviteUser(app, admin, { name, email: `${name.toLowerCase()}@example.com`, password: "a-long-password", locale: "en" });
    const keys = { p256dh: "k", auth: "a" };
    await client.post("/api/reminders/push-subscriptions", { endpoint: `https://push.example.com/${name.toLowerCase()}`, keys });
    return client;
  };
  [alex, sam, eve] = [await join("Alex"), await join("Sam"), await join("Eve")];
  [alexId, samId] = [await alex.id(), await sam.id()];
});

afterEach(async () => {
  await app.close();
});

const schedule = { type: "schedule", frequency: "daily", interval: 1, weekdays: [], monthDay: 1, time: "08:00", timeZone: "UTC", startDate: "2027-01-04", endDate: null };
/** A routine of Alex's without a database, as it is stored. */
function routine(values: Partial<typeof automations.$inferInsert> = {}): string {
  const id = randomUUID();
  app.db.insert(automations).values({ id, databaseId: null, name: "Water the plants", trigger: schedule, steps: [], createdBy: alexId, ...values }).run();
  return id;
}
const stored = (id: string) => app.db.select().from(automations).where(eq(automations.id, id)).get()!;
const lineOf = (id: string | null) => app.db.select().from(automationRuns).where(eq(automationRuns.id, id!)).get();
type Entry = { id: string; kind: string; pageId: string | null; link: string | null; pageTitle: string; actorName: string; title: string; excerpt: string; read: boolean };
const feed = async (c: Client) => (await c.get("/api/comments/notifications")).json().notifications as Entry[];
const notices = (userId: string) => app.db.select().from(automationNotices).where(eq(automationNotices.userId, userId)).all();

describe("notices of routines in the feed", () => {
  it("adds one for the owner that opens the routine's history at the run that failed, and a newer one with the same key replaces it", async () => {
    const id = routine();
    const first = await addRoutineNotice(app, { automationId: id, userId: alexId, key: "failed:r1", kind: "system", title: (l) => `It failed (${l})`, body: "Step 1" });
    expect(first).toBeTruthy();
    expect(await feed(alex)).toEqual([
      {
        id: first,
        kind: "system",
        pageId: null,
        link: `/routines/${id}?tab=history&run=r1`,
        pageTitle: "Water the plants",
        pageIcon: null,
        threadId: null,
        actorName: "Alex",
        title: "It failed (en)",
        excerpt: "Step 1",
        createdAt: expect.any(String),
        read: false,
      },
    ]);
    expect(pushes).toEqual([
      { endpoint: "https://push.example.com/alex", payload: { title: "It failed (en)", body: "Step 1\nWater the plants", url: `/routines/${id}?tab=history&run=r1`, tag: first } },
    ]);

    await alex.post("/api/comments/notifications/read", { ids: [first] });
    expect((await feed(alex))[0]!.read).toBe(true);
    const between = (await addRoutineNotice(app, { automationId: id, userId: alexId, key: "failed:r2", kind: "system", title: "Another run" }))!;
    // The feed goes by the time, to the millisecond: this one is surely older than the one that comes next.
    app.db.update(automationNotices).set({ createdAt: new Date(Date.now() - 60_000) }).where(eq(automationNotices.id, between)).run();
    expect(await addRoutineNotice(app, { automationId: id, userId: alexId, key: "failed:r1", kind: "system", title: "Once more" })).toBe(first);
    expect((await feed(alex)).map((n) => [n.title, n.excerpt, n.read])).toEqual([
      ["Once more", "", false],
      ["Another run", "", false],
    ]);
    // The same key of another routine is another notice.
    await addRoutineNotice(app, { automationId: routine(), userId: alexId, key: "failed:r1", kind: "system", title: "Of another" });
    expect(notices(alexId)).toHaveLength(3);
  });

  it("tells someone else the text and who sent it, and nothing of the routine", async () => {
    const id = routine({ name: "Secret plan" });
    const sent = await addRoutineNotice(app, { automationId: id, userId: samId, key: "step0:r1", kind: "automation", title: "Bins out tonight", body: "The blue one" });
    expect(await feed(sam)).toEqual([expect.objectContaining({ id: sent, kind: "automation", pageId: null, link: null, pageTitle: "", actorName: "Alex", title: "Bins out tonight", excerpt: "The blue one" })]);
    // On their devices it opens the feed.
    expect(pushes).toEqual([{ endpoint: "https://push.example.com/sam", payload: { title: "Bins out tonight", body: "The blue one\nFrom Alex", url: "/reminders", tag: sent } }]);
    const seen = JSON.stringify([await feed(sam), pushes]);
    expect(seen).not.toContain(id);
    expect(seen).not.toContain("Secret plan");
    // Nor does anyone else hear of it, its owner and administrators included.
    for (const other of [alex, eve, admin]) expect(await feed(other)).toEqual([]);
    // A text that came out empty names the sender.
    await addRoutineNotice(app, { automationId: id, userId: samId, key: "step1:r1", kind: "automation", title: " \n " });
    expect((await feed(sam))[0]).toMatchObject({ title: "From Alex", excerpt: "" });
  });

  it("writes nothing for someone unknown or disabled, nor for a routine that is gone, and refuses a key without a source", async () => {
    const id = routine();
    const notice = { automationId: id, userId: alexId, key: "failed:r1", kind: "system", title: "x" } as const;
    expect(await addRoutineNotice(app, { ...notice, userId: randomUUID() })).toBeNull();
    expect(await addRoutineNotice(app, { ...notice, automationId: randomUUID() })).toBeNull();
    app.db.update(users).set({ disabled: true }).where(eq(users.id, alexId)).run();
    expect(await addRoutineNotice(app, notice)).toBeNull();
    app.db.update(users).set({ disabled: false }).where(eq(users.id, alexId)).run();
    for (const key of ["", "r1", "failed:", ":r1", "failed:a\nb"]) await expect(addRoutineNotice(app, { ...notice, key })).rejects.toThrow();
    expect(app.db.select().from(automationNotices).all()).toEqual([]);
    expect(pushes).toEqual([]);
  });

  it("keeps plain text of the length of any notice", async () => {
    await addRoutineNotice(app, { automationId: routine(), userId: alexId, key: "step0:r1", kind: "automation", title: `Two\nlines ${"x".repeat(300)}`, body: `One\r\ntwo\u0000\n${"y".repeat(2000)}` });
    const [n] = await feed(alex);
    expect(n!.title.startsWith("Two lines x")).toBe(true);
    expect(n!.title).toHaveLength(NOTICE_TITLE_MAX);
    expect(n!.excerpt.startsWith("One\ntwo\ny")).toBe(true);
    expect(n!.excerpt).toHaveLength(NOTICE_BODY_MAX);
  });

  it("marks only one's own read, these or all of them", async () => {
    const id = routine();
    const [mine, second] = [
      await addRoutineNotice(app, { automationId: id, userId: alexId, key: "failed:r1", kind: "system", title: "One" }),
      await addRoutineNotice(app, { automationId: id, userId: alexId, key: "failed:r2", kind: "system", title: "Two" }),
    ];
    const theirs = await addRoutineNotice(app, { automationId: id, userId: samId, key: "step0:r1", kind: "automation", title: "For Sam" });
    await eve.post("/api/comments/notifications/read", { ids: [mine, theirs] });
    await alex.post("/api/comments/notifications/read", { ids: [mine, theirs] });
    expect(Object.fromEntries((await feed(alex)).map((n) => [n.id, n.read]))).toEqual({ [mine!]: true, [second!]: false });
    expect((await feed(sam))[0]!.read).toBe(false);
    await alex.post("/api/comments/notifications/read", {});
    expect((await feed(alex)).every((n) => n.read)).toBe(true);
    expect((await feed(sam))[0]!.read).toBe(false);
  });

  it("stands in the feed by time, among the notices about pages, of which it shows fifty in all", async () => {
    const page = await alex.createPage(await alex.personalWorkspace(), "Budget");
    const id = routine();
    const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000);
    const older = (await addRoutineNotice(app, { automationId: id, userId: alexId, key: "failed:r1", kind: "system", title: "Older" }))!;
    app.db.update(automationNotices).set({ createdAt: at(10) }).where(eq(automationNotices.id, older)).run();
    await addNotification(app, { userId: alexId, pageId: page, key: "automation:a", kind: "automation", title: "About a page" });
    app.db.insert(automationNotices).values({ id: "later", automationId: id, userId: alexId, key: "failed:r2", kind: "system", title: "Newer", createdAt: new Date(Date.now() + 1000) }).run();
    expect((await feed(alex)).map((n) => [n.title, n.pageId])).toEqual([
      ["Newer", null],
      ["About a page", page],
      ["Older", null],
    ]);
    for (let i = 0; i < 60; i++) app.db.insert(automationNotices).values({ id: `n${i}`, automationId: id, userId: alexId, key: `step0:x${i}`, kind: "automation", title: `n${i}`, createdAt: at(5) }).run();
    const list = await feed(alex);
    expect(list).toHaveLength(50);
    expect(list.map((n) => n.title)).not.toContain("Older");
  });

  it("goes after 90 days once read, and beyond 500 for a person, the oldest first; notices about pages are counted apart", async () => {
    const id = routine();
    const day = 24 * 3600_000;
    const seed = (key: string, ageDays: number, read: boolean) => {
      const at = new Date(Date.now() - ageDays * day);
      app.db.insert(automationNotices).values({ id: key, automationId: id, userId: alexId, key, kind: "system", title: key, readAt: read ? at : null, createdAt: at }).run();
    };
    seed("failed:old-read", 91, true);
    seed("failed:old-unread", 91, false);
    seed("failed:recent-read", 10, true);
    app.db.insert(automationNotices).values({ id: "theirs", automationId: id, userId: samId, key: "step0:r", kind: "automation", title: "x", readAt: new Date(0), createdAt: new Date(0) }).run();
    await addRoutineNotice(app, { automationId: id, userId: alexId, key: "failed:new", kind: "system", title: "New" });
    expect(notices(alexId).map((n) => n.key).sort()).toEqual(["failed:new", "failed:old-unread", "failed:recent-read"]);
    // Someone else's are left alone.
    expect(notices(samId)).toHaveLength(1);
    for (let i = 0; i < NOTICE_LIMIT; i++) seed(`failed:bulk-${i}`, 5 + i / 1000, false);
    // A notice about a page tidies up here too, and takes no place of these.
    const page = await alex.createPage(await alex.personalWorkspace(), "Budget");
    await addNotification(app, { userId: alexId, pageId: page, key: "automation:a", kind: "automation", title: "x" });
    const kept = notices(alexId).map((n) => n.key);
    expect(kept).toHaveLength(NOTICE_LIMIT);
    expect(kept).toContain("failed:new");
    expect(kept).not.toContain("failed:old-unread");
  });

  it("goes with its routine", async () => {
    const id = routine();
    await addRoutineNotice(app, { automationId: id, userId: alexId, key: "failed:r1", kind: "system", title: "x" });
    app.db.delete(automations).where(eq(automations.id, id)).run();
    expect(await feed(alex)).toEqual([]);
    expect(notices(alexId)).toEqual([]);
  });

  it("is e-mailed as other notices are, and only stands in the feed when it is quiet", async () => {
    await admin.put("/api/admin/mail", SMTP);
    const id = routine();
    await addRoutineNotice(app, { automationId: id, userId: alexId, key: "step0:r1", kind: "automation", title: "Loud", body: "Text" });
    await app.mailer.idle();
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: "alex@example.com", subject: "Loud" });
    expect(mails[0]!.text).toContain("Text\nWater the plants");
    expect(mails[0]!.text).toContain(`http://localhost:3000/routines/${id}?tab=history`);
    expect(pushes).toHaveLength(1);

    const quiet = await addRoutineNotice(app, { automationId: id, userId: alexId, key: "step1:r1", kind: "automation", title: "Quiet", quiet: true });
    await app.mailer.idle();
    expect(quiet).toBeTruthy();
    expect((await feed(alex))[0]).toMatchObject({ id: quiet, title: "Quiet", read: false });
    expect(mails).toHaveLength(1);
    expect(pushes).toHaveLength(1);

    // Turned off in the account: the feed and the devices only.
    await alex.put("/api/account/email", { notifications: false });
    await addRoutineNotice(app, { automationId: id, userId: alexId, key: "step0:r2", kind: "automation", title: "Loud" });
    await app.mailer.idle();
    expect(mails).toHaveLength(1);
    expect(pushes).toHaveLength(2);
  });
});

describe("notify steps of a routine without a page", () => {
  const notify = (more: Record<string, unknown> = {}) => ({ type: "notify", to: [{ kind: "runner" }], title: "Water them", ...more });

  it("tells the runner once for each step of a run, and nobody chosen by name who isn't in their directory", async () => {
    const steps = [
      notify({ title: "One on {{today}}", body: "Row: {{row.title}}.{{calc.v.p.sum}}" }),
      notify({ title: "Two", quiet: true, to: [{ kind: "runner" }, { kind: "users", userIds: [samId, alexId] }] }),
      notify({ title: "Three", to: [{ kind: "users", userIds: [samId] }] }),
    ];
    const id = routine({ steps, timeZone: "UTC" });
    const run = await app.automations.runNow(stored(id));
    expect(lineOf(run)).toMatchObject({ status: "ok", error: null });
    // A row's values and a view's calculations have nothing to name here: they are empty.
    expect((await feed(alex)).map((n) => [n.title, n.excerpt, n.kind, n.link]).sort()).toEqual([
      [expect.stringMatching(/^One on \d{4}-\d{2}-\d{2}$/), "Row: .", "automation", `/routines/${id}?tab=history`],
      ["Two", "", "automation", `/routines/${id}?tab=history`],
    ]);
    expect(notices(alexId).map((n) => n.key).sort()).toEqual([`step0:${run}`, `step1:${run}`]);
    // The quiet one went to no device.
    expect(pushes.map((p) => p.payload.title)).toEqual([expect.stringMatching(/^One on/)]);
    expect(await feed(sam)).toEqual([]);
    // Another run adds its own.
    await app.automations.runNow(stored(id));
    expect(notices(alexId)).toHaveLength(4);
  });

  it("holds the limit of an hour across notify steps, the engine's notices and the notices about pages", async () => {
    const id = routine({ steps: [notify()] });
    const page = await alex.createPage(await alex.personalWorkspace(), "Budget");
    // Told all but two of what an hour allows, by buttons and automations.
    for (let i = 0; i < NOTIFY_PER_HOUR - 2; i++) countTold(app, alexId, Date.now());
    expect(await addNotification(app, { userId: alexId, pageId: page, key: "automation:a", kind: "automation", title: "x" })).toBeTruthy();
    expect(await addRoutineNotice(app, { automationId: id, userId: alexId, key: "failed:r1", kind: "system", title: "x", quiet: true })).toBeTruthy();
    const last = await app.automations.runNow(stored(id));
    expect(lineOf(last)).toMatchObject({ status: "ok", error: null });
    // That was the last one: the next run says that a notice was held back, and the engine's are held back too.
    const over = await app.automations.runNow(stored(id));
    expect(lineOf(over)).toMatchObject({ status: "ok", error: expect.stringContaining(String(NOTIFY_PER_HOUR)) });
    expect(await addRoutineNotice(app, { automationId: id, userId: alexId, key: "failed:r2", kind: "system", title: "x" })).toBeNull();
    expect(notices(alexId).map((n) => n.key).sort()).toEqual(["failed:r1", `step0:${last}`].sort());
    // Someone else has their own hour.
    expect(await addRoutineNotice(app, { automationId: id, userId: samId, key: "step0:r1", kind: "automation", title: "x" })).toBeTruthy();
  });

  it("fails a step that names no page to write to, and tells the owner why", async () => {
    const id = routine({ steps: [{ type: "append_page", content: "" }] });
    const nowhere = routine({ name: "", steps: [{ type: "create_page", title: "Notes" }] });
    const people = routine({ steps: [notify({ to: [{ kind: "people", propertyId: "p" }] })] });
    expect(lineOf(await app.automations.runNow(stored(id)))).toMatchObject({ status: "error", error: "Step 1: This step doesn't say which page to add to: choose a page." });
    expect(lineOf(await app.automations.runNow(stored(nowhere)))).toMatchObject({ status: "error", error: "Step 1: This step doesn't say where to create the page: choose a page." });
    expect(lineOf(await app.automations.runNow(stored(people)))).toMatchObject({ status: "error" });
    await app.automations.idle();
    expect((await feed(alex)).filter((n) => n.kind === "system")).toHaveLength(3);
    expect((await feed(alex)).find((n) => n.link?.includes(id))!.excerpt).toContain("which page to add to");
    expect(await feed(admin)).toEqual([]);
  });
});
