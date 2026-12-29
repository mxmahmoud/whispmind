import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { and, eq, ne } from "drizzle-orm";
import { pageMentions } from "../src/db/schema.js";
import { addNotification, NOTICE_BODY_MAX, NOTICE_LIMIT, NOTICE_TITLE_MAX, toldLately } from "../src/notifications.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let eve: Client;
let borisId: string;
let aliceId: string;
let eveId: string;
let ws: string;
let page: string;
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
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password", locale: "en" });
  eve = await inviteUser(app, boris, { name: "Eve", email: "eve@example.com", password: "eve-password" });
  borisId = await boris.id();
  aliceId = await alice.id();
  eveId = await eve.id();
  ws = await boris.personalWorkspace();
  page = await boris.createPage(ws, "Budget");
  await boris.put(`/api/pages/${page}/shares`, { userId: aliceId, role: "viewer" });
  await alice.post("/api/reminders/push-subscriptions", { endpoint: "https://push.example.com/alice", keys: { p256dh: "k", auth: "a" } });
});

afterEach(async () => {
  await app.close();
});

const feed = async (c: Client) => (await c.get("/api/comments/notifications")).json().notifications as Record<string, unknown>[];
const notices = (userId: string) =>
  app.db
    .select()
    .from(pageMentions)
    .where(and(eq(pageMentions.userId, userId), ne(pageMentions.kind, "mention")))
    .all();

describe("notices in the notification feed", () => {
  it("adds a notice, and a newer one with the same key replaces it, unread again", async () => {
    const id = await addNotification(app, { userId: aliceId, pageId: page, key: "automation:a1", kind: "automation", title: "Rent is due", body: "In 3 days", actorId: borisId });
    expect(id).toBeTruthy();
    let list = await feed(alice);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id, kind: "automation", pageId: page, pageTitle: "Budget", threadId: null, actorName: "Boris", title: "Rent is due", excerpt: "In 3 days", read: false });
    expect(pushes).toHaveLength(1);
    expect(pushes[0]!.payload).toEqual({ title: "Rent is due", body: "In 3 days\nBudget", url: `/page/${page}`, tag: id });

    await alice.post("/api/comments/notifications/read", { ids: [id] });
    expect((await feed(alice))[0]!.read).toBe(true);

    // Same key: the same entry, with the newer text, unread and on top again.
    await addNotification(app, { userId: aliceId, pageId: page, key: "automation:a2", kind: "automation", title: "Another" });
    const again = await addNotification(app, { userId: aliceId, pageId: page, key: "automation:a1", kind: "automation", title: "Rent is due tomorrow" });
    expect(again).toBe(id);
    list = await feed(alice);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ id, title: "Rent is due tomorrow", excerpt: "", read: false, actorName: "Someone" });
    // No text: the page names it on the device.
    expect(pushes.at(-1)!.payload).toEqual({ title: "Rent is due tomorrow", body: "Budget", url: `/page/${page}`, tag: id });
    expect(notices(aliceId)).toHaveLength(2);

    // The same key on another page, or for someone else, is another notice.
    const other = await boris.createPage(ws, "Other");
    await boris.put(`/api/pages/${other}/shares`, { userId: aliceId, role: "viewer" });
    await addNotification(app, { userId: aliceId, pageId: other, key: "automation:a1", kind: "automation", title: "Elsewhere" });
    await addNotification(app, { userId: borisId, pageId: page, key: "automation:a1", kind: "automation", title: "For Boris" });
    expect(await feed(alice)).toHaveLength(3);
    expect((await feed(boris)).map((n) => n.title)).toEqual(["For Boris"]);
  });

  it("writes nothing for someone who can't read the page, a disabled account or a page in the trash", async () => {
    // Eve can't read the page.
    expect(await addNotification(app, { userId: eveId, pageId: page, key: "automation:a1", kind: "automation", title: "Secret" })).toBeNull();
    expect(await addNotification(app, { userId: randomUUID(), pageId: page, key: "automation:a1", kind: "automation", title: "Nobody" })).toBeNull();
    expect(await addNotification(app, { userId: aliceId, pageId: randomUUID(), key: "automation:a1", kind: "automation", title: "No page" })).toBeNull();
    expect(await feed(eve)).toEqual([]);
    expect(notices(eveId)).toEqual([]);

    await boris.patch(`/api/admin/users/${aliceId}`, { disabled: true });
    expect(await addNotification(app, { userId: aliceId, pageId: page, key: "automation:a1", kind: "automation", title: "Disabled" })).toBeNull();
    await boris.patch(`/api/admin/users/${aliceId}`, { disabled: false });

    await boris.delete(`/api/pages/${page}`);
    expect(await addNotification(app, { userId: aliceId, pageId: page, key: "automation:a1", kind: "automation", title: "Trashed" })).toBeNull();
    expect(await addNotification(app, { userId: borisId, pageId: page, key: "automation:a1", kind: "automation", title: "Trashed" })).toBeNull();
    expect(notices(aliceId)).toEqual([]);
    expect(notices(borisId)).toEqual([]);
    expect(pushes).toEqual([]);
  });

  it("follows the rights of a row's database, and is hidden again once the page can't be read", async () => {
    const db = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Payments" })).json().database.id as string;
    const row = (await boris.post(`/api/databases/${db}/rows`, { title: "Rent", values: {} })).json().row.id as string;
    expect(await addNotification(app, { userId: aliceId, pageId: row, key: "automation:a1", kind: "automation", title: "Rent" })).toBeNull();
    await boris.put(`/api/pages/${db}/shares`, { userId: aliceId, role: "viewer" });
    expect(await addNotification(app, { userId: aliceId, pageId: row, key: "automation:a1", kind: "automation", title: "Rent" })).toBeTruthy();
    expect((await feed(alice)).map((n) => n.pageId)).toEqual([row]);
    await boris.delete(`/api/pages/${db}/shares/${aliceId}`);
    expect(await feed(alice)).toEqual([]);
  });

  it("lists mentions and notices of each kind, the latest first", async () => {
    await boris.put(`/api/pages/${page}/content`, {
      content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "See " }, { type: "userMention", attrs: { id: "m1", userId: aliceId, name: "Alice" } }] }] },
    });
    await new Promise((r) => setTimeout(r, 20));
    await addNotification(app, { userId: aliceId, pageId: page, key: "automation:a1", kind: "automation", title: "From an automation" });
    await new Promise((r) => setTimeout(r, 5));
    await addNotification(app, { userId: aliceId, pageId: page, key: "auto-paused:a1", kind: "system", title: (locale) => `Paused (${locale})`, body: (locale) => `Text in ${locale}` });
    const list = await feed(alice);
    expect(list.map((n) => [n.kind, n.title])).toEqual([
      ["system", "Paused (en)"],
      ["automation", "From an automation"],
      ["page_mention", null],
    ]);
    expect(list[0]!.excerpt).toBe("Text in en");
    // The badge counts them all; marking all read covers notices too.
    expect(list.filter((n) => !n.read)).toHaveLength(3);
    await alice.post("/api/comments/notifications/read", {});
    expect((await feed(alice)).every((n) => n.read)).toBe(true);
  });

  it("cleans and cuts the texts, and refuses a key that could be a mention's", async () => {
    const id = await addNotification(app, {
      userId: aliceId,
      pageId: page,
      key: "automation:a1",
      kind: "automation",
      title: `  Two\nlines\u0007 ${"x".repeat(300)}`,
      body: `First\r\nsecond\u0000\n${"y".repeat(2000)}`,
      actorId: randomUUID(),
    });
    const [n] = await feed(alice);
    expect(n!.id).toBe(id);
    expect((n!.title as string).startsWith("Two lines x")).toBe(true);
    expect((n!.title as string).length).toBe(NOTICE_TITLE_MAX);
    expect((n!.excerpt as string).startsWith("First\nsecond\ny")).toBe(true);
    expect((n!.excerpt as string).length).toBe(NOTICE_BODY_MAX);
    // An unknown person is no actor.
    expect(n!.actorName).toBe("Someone");

    // Without a title, the page's name.
    await addNotification(app, { userId: aliceId, pageId: page, key: "automation:a2", kind: "automation", title: " \n " });
    expect((await feed(alice))[0]!.title).toBe("Budget");

    for (const key of ["m1", "", ":x", "automation:", "automation:a\nb", `automation:${"z".repeat(201)}`])
      await expect(addNotification(app, { userId: aliceId, pageId: page, key, kind: "automation", title: "Bad" })).rejects.toThrow();
  });

  it("keeps a no-break space in a title, so that a French name stays inside its guillemets", async () => {
    const french = "La routine «\u00a0Relances\u00a0» a échoué\u202f:";
    await addNotification(app, { userId: aliceId, pageId: page, key: "automation:a1", kind: "automation", title: french });
    expect((await feed(alice))[0]!.title).toBe(french);
    // Line breaks, tabs, control characters and runs of spaces are folded as before, one with a no-break space into that.
    await addNotification(app, { userId: aliceId, pageId: page, key: "automation:a2", kind: "automation", title: " \u00a0Two\n\t lines  «  \u00a0 x \u202f\n»\u0007end\u00a0 " });
    expect((await feed(alice))[0]!.title).toBe("Two lines «\u00a0x\u202f» end");
    // Cut to the title's length all the same.
    await addNotification(app, { userId: aliceId, pageId: page, key: "automation:a3", kind: "automation", title: "«\u00a0mot\u00a0» ".repeat(100) });
    const long = (await feed(alice))[0]!.title as string;
    expect(long).toHaveLength(NOTICE_TITLE_MAX);
    expect(long.startsWith("«\u00a0mot\u00a0» «\u00a0mot\u00a0»")).toBe(true);
  });

  it("drops read notices older than 90 days and keeps at most 500 per person, never mentions", async () => {
    const day = 24 * 3600_000;
    const now = Date.now();
    const seed = (key: string, kind: "mention" | "automation", ageDays: number, read: boolean) =>
      app.db
        .insert(pageMentions)
        .values({ id: randomUUID(), pageId: page, mentionId: key, userId: aliceId, kind, title: kind === "mention" ? null : key, excerpt: "", readAt: read ? new Date(now - ageDays * day) : null, createdAt: new Date(now - ageDays * day) })
        .run();
    seed("old-mention", "mention", 400, true);
    seed("automation:old-read", "automation", 91, true);
    seed("automation:old-unread", "automation", 91, false);
    seed("automation:recent-read", "automation", 10, true);
    await addNotification(app, { userId: aliceId, pageId: page, key: "automation:new", kind: "automation", title: "New" });
    expect(notices(aliceId).map((n) => n.mentionId).sort()).toEqual(["automation:new", "automation:old-unread", "automation:recent-read"]);
    expect(app.db.select().from(pageMentions).where(eq(pageMentions.mentionId, "old-mention")).get()).toBeTruthy();

    // Up to the limit, then the oldest go.
    for (let i = 0; i < NOTICE_LIMIT - 3; i++) seed(`automation:bulk-${i}`, "automation", 5 + i / 1000, false);
    expect(notices(aliceId)).toHaveLength(NOTICE_LIMIT);
    await addNotification(app, { userId: aliceId, pageId: page, key: "automation:newest", kind: "automation", title: "Newest" });
    const kept = notices(aliceId).map((n) => n.mentionId);
    expect(kept).toHaveLength(NOTICE_LIMIT);
    expect(kept).toContain("automation:newest");
    expect(kept).toContain("automation:new");
    expect(kept).not.toContain("automation:old-unread");
    expect(app.db.select().from(pageMentions).where(eq(pageMentions.mentionId, "old-mention")).get()).toBeTruthy();
    // Someone else's notices are not counted.
    await addNotification(app, { userId: borisId, pageId: page, key: "automation:b1", kind: "automation", title: "Boris" });
    expect(notices(borisId)).toHaveLength(1);
    expect(notices(aliceId)).toHaveLength(NOTICE_LIMIT);
  });

  it("e-mails notices as their own kind, on until turned off", async () => {
    await boris.put("/api/admin/mail", SMTP);
    expect((await alice.get("/api/account/email")).json().prefs).toMatchObject({ notifications: true, mentions: true });

    await addNotification(app, { userId: aliceId, pageId: page, key: "automation:a1", kind: "automation", title: "Rent is due", body: "In 3 days" });
    await app.mailer.idle();
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: "alice@example.com", subject: "Rent is due" });
    expect(mails[0]!.text).toContain("In 3 days\nBudget");
    expect(mails[0]!.text).toContain(`http://localhost:3000/page/${page}`);

    // Mentions off: notices still come; notices off: they don't, though they still reach the feed and the devices.
    await alice.put("/api/account/email", { mentions: false });
    await addNotification(app, { userId: aliceId, pageId: page, key: "automation:a2", kind: "automation", title: "Second" });
    await app.mailer.idle();
    expect(mails).toHaveLength(2);
    expect((await alice.put("/api/account/email", { notifications: false })).json().prefs).toMatchObject({ notifications: false, mentions: false, reminders: true });
    const pushed = pushes.length;
    await addNotification(app, { userId: aliceId, pageId: page, key: "auto-paused:x", kind: "system", title: "Third" });
    await app.mailer.idle();
    expect(mails).toHaveLength(2);
    expect(pushes).toHaveLength(pushed + 1);
    expect((await feed(alice))[0]).toMatchObject({ kind: "system", title: "Third" });
  });

  it("keeps a quiet notice in the feed: nothing goes to devices or by e-mail", async () => {
    await boris.put("/api/admin/mail", SMTP);
    const id = await addNotification(app, { userId: aliceId, pageId: page, key: "automation:a1", kind: "automation", title: "Quiet", body: "In 3 days", quiet: true });
    await app.mailer.idle();
    expect(id).toBeTruthy();
    expect(await feed(alice)).toEqual([expect.objectContaining({ id, kind: "automation", title: "Quiet", excerpt: "In 3 days", pageId: page, read: false })]);
    expect(pushes).toEqual([]);
    expect(mails).toEqual([]);
    // Said to be loud, or nothing said: as always.
    await addNotification(app, { userId: aliceId, pageId: page, key: "automation:a1", kind: "automation", title: "Loud", quiet: false });
    await app.mailer.idle();
    expect(pushes.map((p) => p.payload)).toEqual([{ title: "Loud", body: "Budget", url: `/page/${page}`, tag: id }]);
    expect(mails.map((m) => m.subject)).toEqual(["Loud"]);
  });

  describe("that adds up", () => {
    const today = () => new Date(Date.now() - 60_000);
    const add = (body: string, more: Record<string, unknown> = {}) =>
      addNotification(app, { userId: aliceId, pageId: page, key: "automation:a1", kind: "automation", title: "News", body, ...more });
    const said = async () => (await feed(alice)).map((n) => [n.title, n.excerpt]);

    it("keeps what an unread one of the same day said below its own text, on devices too", async () => {
      const first = await add("Milk is due.\n\nThe bin goes out.");
      expect(await add("Bread is due.\nMilk is due.", { since: today() })).toBe(first);
      expect(await said()).toEqual([["News", "Bread is due.\nMilk is due.\nThe bin goes out."]]);
      expect(pushes.at(-1)!.payload).toMatchObject({ title: "News", body: "Bread is due.\nMilk is due.\nThe bin goes out.\nBudget" });
      // Another heading is a line of what was said.
      await add("", { title: "Two visitors", since: today() });
      expect(await said()).toEqual([["Two visitors", "News\nBread is due.\nMilk is due.\nThe bin goes out."]]);
    });

    it("says a count twice when it was done twice", async () => {
      const counted = "3 new rows in Ideas";
      await add(`${counted}.\nHave a look.`);
      await add(`${counted}.\nHave a look.`, { since: today(), counted });
      expect(await said()).toEqual([["News", `${counted}.\nHave a look.\n${counted}.`]]);
    });

    it("starts anew once it was read, on another day, and for a notice that doesn't add up", async () => {
      await add("Milk is due.");
      await alice.post("/api/comments/notifications/read", {});
      await add("Bread is due.", { since: today() });
      expect(await said()).toEqual([["News", "Bread is due."]]);
      app.db.update(pageMentions).set({ createdAt: new Date(Date.now() - 120_000) }).run();
      await add("Eggs are due.", { since: today() });
      expect(await said()).toEqual([["News", "Eggs are due."]]);
      await add("Salt is due.");
      expect(await said()).toEqual([["News", "Salt is due."]]);
      // Nor does it take over what another person, or another page, was told.
      await addNotification(app, { userId: borisId, pageId: page, key: "automation:a1", kind: "automation", title: "News", body: "Mine.", since: today() });
      expect((await feed(boris)).map((n) => n.excerpt)).toEqual(["Mine."]);
    });

    it("is cut at the end of a line, with a sign that there was more", async () => {
      const line = (n: number) => `${n} ${"x".repeat(97)}`;
      await add(Array.from({ length: 10 }, (_, i) => line(i)).join("\n"));
      await add("New.", { since: today() });
      const [[, text]] = (await said()) as [string, string][];
      expect(text!.length).toBeLessThanOrEqual(1000);
      expect(text!.split("\n")).toEqual(["New.", ...Array.from({ length: 9 }, (_, i) => line(i)), "…"]);
    });

    it("is a routine's alone: a button's next notice takes the place of the one before", async () => {
      const press = async (body: string) => {
        const steps = [{ type: "notify", to: [{ kind: "users", userIds: [aliceId] }], title: "From a button", body, daily: true }];
        const content = { type: "doc", content: [{ type: "buttonBlock", attrs: { id: "b1", config: { label: "Tell", color: "default", steps } } }] };
        expect((await boris.put(`/api/pages/${page}/content`, { content })).statusCode).toBe(200);
        expect((await boris.post("/api/buttons/run", { source: { kind: "block", pageId: page, blockId: "b1" }, form: {}, now: "2027-01-04T09:00" })).statusCode).toBe(200);
      };
      await press("One");
      await press("Two");
      expect(await said()).toEqual([["From a button", "Two"]]);
    });
  });

  it("is quiet for the notify steps that ask for it, and counts those for the hour all the same", async () => {
    const button = async (quiet: boolean | undefined) => {
      const steps = [{ type: "notify", to: [{ kind: "users", userIds: [aliceId] }], title: "From a button", ...(quiet === undefined ? {} : { quiet }) }];
      const content = { type: "doc", content: [{ type: "buttonBlock", attrs: { id: "b1", config: { label: "Tell", color: "default", steps } } }] };
      expect((await boris.put(`/api/pages/${page}/content`, { content })).statusCode).toBe(200);
      return boris.post("/api/buttons/run", { source: { kind: "block", pageId: page, blockId: "b1" }, form: {}, now: "2027-01-04T09:00" });
    };
    expect((await button(true)).statusCode).toBe(200);
    expect((await feed(alice)).map((n) => n.title)).toEqual(["From a button"]);
    expect(pushes).toEqual([]);
    expect((await button(undefined)).statusCode).toBe(200);
    expect(pushes).toHaveLength(1);
    expect(toldLately(app, aliceId, Date.now())).toHaveLength(2);
  });
});
