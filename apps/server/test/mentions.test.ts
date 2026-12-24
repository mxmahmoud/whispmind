import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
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
});
