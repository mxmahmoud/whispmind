import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import type { ProseMirrorNode } from "../src/collab.js";
import { pageMentions } from "../src/db/schema.js";
import { findMentions, syncMentions } from "../src/mentions.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let eve: Client;
let sent: { endpoint: string; payload: string }[];
let ws: string;
let page: string;
let aliceId: string;
let eveId: string;

beforeEach(async () => {
  sent = [];
  app = await makeApp(undefined, {}, { pushSender: async (sub, payload) => void sent.push({ endpoint: sub.endpoint, payload }) });
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password", locale: "en" });
  eve = await inviteUser(app, boris, { name: "Eve", email: "eve@example.com", password: "eve-password" });
  aliceId = await alice.id();
  eveId = await eve.id();
  ws = await boris.personalWorkspace();
  page = await boris.createPage(ws, "Budget");
  await boris.put(`/api/pages/${page}/shares`, { userId: aliceId, role: "viewer" });
  await alice.post("/api/reminders/push-subscriptions", { endpoint: "https://push.example.com/alice", keys: { p256dh: "k", auth: "a" } });
});

const mention = (id: string, userId: string, name: string) => ({ type: "userMention", attrs: { id, userId, name } });
const write = (...inline: unknown[]) =>
  boris.put(`/api/pages/${page}/content`, { content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Voir avec " }, ...inline] }] } });
const settle = () => new Promise((r) => setTimeout(r, 20));

describe("mentions of people in pages", () => {
  it("tells the people mentioned once, if they can read the page", async () => {
    expect((await write(mention("m1", aliceId, "Alice"), { type: "text", text: " et " }, mention("m2", eveId, "Eve"))).statusCode).toBe(200);
    await settle();
    const list = (await alice.get("/api/comments/notifications")).json().notifications;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ kind: "page_mention", pageId: page, threadId: null, actorName: "Boris", excerpt: "Voir avec @Alice et @Eve", read: false });
    expect(sent).toHaveLength(1);
    expect(JSON.parse(sent[0]!.payload)).toMatchObject({ title: "Boris mentioned you in Budget", url: `/page/${page}` });
    // Eve can't read the page.
    expect((await eve.get("/api/comments/notifications")).json().notifications).toEqual([]);

    // The same mention saved again tells nobody; a new one does.
    await write(mention("m1", aliceId, "Alice"));
    await write(mention("m1", aliceId, "Alice"), mention("m3", aliceId, "Alice"));
    await settle();
    expect((await alice.get("/api/comments/notifications")).json().notifications).toHaveLength(2);

    await alice.post("/api/comments/notifications/read", {});
    expect((await alice.get("/api/comments/notifications")).json().notifications.every((n: { read: boolean }) => n.read)).toBe(true);
  });

  it("shows as @name in Markdown and search, and tells nobody from a template", async () => {
    await write(mention("m1", aliceId, "Alice"), { type: "tableOfContents" });
    expect((await boris.get(`/api/pages/${page}/content`)).json().markdown).toContain("Voir avec @Alice");
    const tpl = await boris.createPage(ws, "Modèle");
    await boris.patch(`/api/pages/${tpl}`, { template: true });
    await boris.put(`/api/pages/${tpl}/shares`, { userId: eveId, role: "viewer" });
    await boris.put(`/api/pages/${tpl}/content`, { content: { type: "doc", content: [{ type: "paragraph", content: [mention("t1", eveId, "Eve")] }] } });
    await settle();
    expect((await eve.get("/api/comments/notifications")).json().notifications).toEqual([]);
  });

  it("tells a whole group or nobody when the database takes no more, and the others at the next save", async () => {
    const group = (await boris.post("/api/admin/groups", { name: "Marketing" })).json().group.id as string;
    for (const userId of [aliceId, eveId]) await boris.put(`/api/admin/groups/${group}/members`, { userId });
    await boris.put(`/api/pages/${page}/shares`, { userId: eveId, role: "viewer" });
    const log = vi.spyOn(app.log, "error").mockImplementation(() => {});
    const notified = vi.spyOn(app.notifier, "push");
    const team = { type: "userMention", attrs: { id: "g1", groupId: group, name: "Marketing" } };
    const told = async () => {
      await settle();
      return Promise.all([alice, eve].map(async (c) => (await c.get("/api/comments/notifications")).json().notifications.length));
    };

    // There is room for one of the two.
    app.db.$client.exec("CREATE TRIGGER full BEFORE INSERT ON page_mentions WHEN (SELECT count(*) FROM page_mentions) > 0 BEGIN SELECT RAISE(ABORT, 'no room for it'); END");
    // What was written is stored, and whoever wrote it is told so.
    expect((await write(team)).statusCode).toBe(200);
    expect((await boris.get(`/api/pages/${page}/content`)).json().markdown).toContain("@Marketing");
    expect(await told()).toEqual([0, 0]);
    expect(notified).not.toHaveBeenCalled();
    expect(log.mock.calls.map(([fields]) => fields)).toEqual([expect.objectContaining({ pageId: page, failed: { onStored: "no room for it" } })]);

    app.db.$client.exec("DROP TRIGGER full");
    expect((await write(team)).statusCode).toBe(200);
    expect(await told()).toEqual([1, 1]);
    await write(team);
    expect(await told()).toEqual([1, 1]);
    expect(notified).toHaveBeenCalledTimes(2);
  });

  it("tells the others when one of them can't be notified", async () => {
    await boris.put(`/api/pages/${page}/shares`, { userId: eveId, role: "viewer" });
    const log = vi.spyOn(app.log, "warn").mockImplementation(() => {});
    const notified = vi.spyOn(app.notifier, "push").mockRejectedValueOnce(new Error("not now"));
    expect((await write(mention("m1", aliceId, "Alice"), mention("m2", eveId, "Eve"))).statusCode).toBe(200);
    await settle();
    expect(notified.mock.calls.map(([userId]) => userId)).toEqual([aliceId, eveId]);
    expect(log.mock.calls.map(([fields]) => fields)).toEqual([expect.objectContaining({ pageId: page })]);
  });

  it("reads a line once, however many people are mentioned in it", () => {
    const readings = (mentions: number) => {
      let times = 0;
      const inline = Array.from({ length: mentions }, (_, i) => mention(`m${i}`, aliceId, "Alice"));
      const line = {
        type: "paragraph",
        get content() {
          times++;
          return inline;
        },
      };
      expect(findMentions({ type: "doc", content: [line] })).toHaveLength(mentions);
      return times;
    };
    expect(readings(500)).toBe(readings(50));
  });

  it("asks about each person once in a save, also about those it doesn't tell", async () => {
    const borisId = await boris.id();
    const by = (id: string, userId: string) => ({ type: "userMention", attrs: { id, userId, name: "Somebody", by: borisId } });
    const statements = (mentions: number) => {
      // Of himself, and of Eve, who can't read the page.
      const inline = Array.from({ length: mentions }, (_, i) => by(`m${i}`, i % 2 ? borisId : eveId));
      const prepared = vi.spyOn(app.db.$client, "prepare");
      syncMentions(app, page, { type: "doc", content: [{ type: "paragraph", content: inline }] }, null);
      const count = prepared.mock.calls.length;
      prepared.mockRestore();
      return count;
    };
    expect(statements(50)).toBeGreaterThan(0);
    expect(statements(500)).toBe(statements(50));
    expect(app.db.select().from(pageMentions).all()).toEqual([]);
  });

  it("notes more mentions than a statement takes values", async () => {
    const lines = Array.from({ length: 33_000 }, (_, i) => ({ type: "paragraph", content: [mention(`m${i}`, aliceId, "Alice")] }));
    const noted = () => app.db.$client.prepare("SELECT count(*) FROM page_mentions").pluck().get();
    syncMentions(app, page, { type: "doc", content: lines }, null);
    expect(noted()).toBe(33_000);
    // Known at the next save.
    syncMentions(app, page, { type: "doc", content: lines }, null);
    expect(noted()).toBe(33_000);
    await settle();
  }, 30_000);

  it("gives each mention the beginning of the line it is in", () => {
    const text = (length: number, sign: string) => ({ type: "text", text: sign.repeat(length) });
    const line = (...content: ProseMirrorNode[]) => ({ type: "paragraph", content });
    const item = { type: "bulletList", content: [{ type: "listItem", content: [line(text(3, "c"), mention("m4", aliceId, "Alice"))] }] };
    const found = findMentions({
      type: "doc",
      content: [
        line(text(300, "a"), mention("m1", aliceId, "Alice")),
        line(mention("m2", aliceId, "Alice"), text(3, "b"), mention("m3", eveId, "Eve")),
        item,
      ],
    });
    expect(found.map((f) => [f.mentionId, f.excerpt])).toEqual([
      ["m1", "a".repeat(200)],
      ["m2", "@Alicebbb@Eve"],
      ["m3", "@Alicebbb@Eve"],
      ["m4", "ccc@Alice"],
    ]);
  });

  it("sends one person at most 30 notifications for one save, and lists all mentions", async () => {
    await boris.put(`/api/pages/${page}/shares`, { userId: eveId, role: "viewer" });
    const notified = vi.spyOn(app.notifier, "push");
    const ofAlice = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => mention(`m${from + i}`, aliceId, "Alice"));
    const told = () => notified.mock.calls.map(([userId]) => userId);
    await write(...ofAlice(0, 40), mention("e1", eveId, "Eve"));
    await settle();
    expect((await alice.get("/api/comments/notifications")).json().notifications).toHaveLength(40);
    expect(told()).toEqual([...Array(30).fill(aliceId), eveId]);
    expect(sent).toHaveLength(30);

    // The next save counts anew.
    await write(...ofAlice(0, 41), mention("e1", eveId, "Eve"));
    await settle();
    expect(told().slice(31)).toEqual([aliceId]);
  });
});
