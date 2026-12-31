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
    await write(mention("m1", aliceId, "Alice"));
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

    // But not without an end: over all saves and pages, one person hears so much of one writer in an hour. Somebody else is still heard.
    const other = await boris.createPage(ws, "Plans");
    await boris.put(`/api/pages/${other}/shares`, { userId: aliceId, role: "viewer" });
    await boris.put(`/api/pages/${other}/shares`, { userId: eveId, role: "editor" });
    const add = (who: Client, from: number, to: number) => who.post(`/api/pages/${other}/content`, { content: { type: "doc", content: [{ type: "paragraph", content: ofAlice(from, to) }] } });
    for (let i = 1; i < 8; i++) expect((await add(boris, i * 100, i * 100 + 30)).statusCode).toBe(200);
    await settle();
    expect(told().filter((id) => id === aliceId)).toHaveLength(120);
    expect(app.db.select().from(pageMentions).all().filter((m) => m.userId === aliceId)).toHaveLength(41 + 7 * 30);
    await add(eve, 900, 901);
    await settle();
    expect(told().filter((id) => id === aliceId)).toHaveLength(121);
  });
});

describe("mentions that a copy brings", () => {
  let db: string;
  let borisId: string;
  const by = (id: string, userId: string, writer: string) => ({ type: "userMention", attrs: { id, userId, name: "Somebody", by: writer } });
  const fill = async (id: string, ...inline: unknown[]) =>
    expect((await boris.put(`/api/pages/${id}/content`, { content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Please check " }, ...inline] }] } })).statusCode).toBe(200);
  /** What is added to a page later, by Boris. */
  const add = async (id: string) => expect((await boris.post(`/api/pages/${id}/content`, { markdown: "One more line" })).statusCode).toBe(200);
  const noted = () => app.db.select().from(pageMentions).all().map((m) => [m.pageId, m.userId, m.actorId]);
  const share = async (id: string) => {
    await boris.put(`/api/pages/${id}/shares`, { userId: aliceId, role: "editor" });
    await boris.put(`/api/pages/${id}/shares`, { userId: eveId, role: "viewer" });
  };

  beforeEach(async () => {
    borisId = await boris.id();
    db = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Orders" })).json().database.id;
    await share(db);
  });
  /** A row template in which Boris mentions these people. */
  async function rowTemplate(...people: string[]) {
    const id = (await boris.post(`/api/databases/${db}/templates`)).json().template.id as string;
    await fill(id, ...people.map((userId, i) => by(`t${i}`, userId, borisId)));
    return id;
  }
  const rowFrom = async (c: Client, templateId?: string) => {
    const res = await c.post(`/api/databases/${db}/rows`, { title: "Order 7", values: {}, templateId });
    expect(res.statusCode, res.body).toBe(200);
    return res.json().row.id as string;
  };

  it("are those of whoever makes a row from a template, and told by the name of the row", async () => {
    const template = await rowTemplate(eveId);
    const notified = vi.spyOn(app.notifier, "push");
    const own = await rowFrom(boris, template);
    const hers = await rowFrom(alice, template);
    await settle();
    expect(noted()).toEqual([[own, eveId, borisId], [hers, eveId, aliceId]]);
    expect(notified.mock.calls.map(([, message]) => message.title)).toEqual([expect.stringMatching(/Boris.*Order 7/), expect.stringMatching(/Alice.*Order 7/)]);
    // Nobody is told again when the row is changed.
    await add(own);
    await add(hers);
    expect(noted()).toHaveLength(2);
  });

  it("aren't told to the one who makes the row, neither then nor later", async () => {
    const row = await rowFrom(alice, await rowTemplate(aliceId, eveId));
    await add(row);
    expect(noted()).toEqual([[row, eveId, aliceId]]);
  });

  it("are those of whoever uses a page template, also in the pages below it", async () => {
    const template = await boris.createPage(ws, "Project");
    const below = await boris.createPage(ws, "Meeting", template);
    await boris.patch(`/api/pages/${template}`, { template: true });
    await share(template);
    await fill(template, by("a", eveId, borisId));
    // Eve could read the template, and Boris mentioned her there: he tells her, and it isn't said again.
    await fill(below, by("b", eveId, borisId));
    const before = noted().length;
    const page = await boris.createPage(ws, "Website");
    await share(page);
    expect((await alice.post(`/api/pages/${page}/apply-template`, { templateId: template })).statusCode).toBe(200);
    const copy = app.db.$client.prepare("SELECT id FROM pages WHERE parent_id = ? AND title = 'Meeting'").pluck().get(page) as string;
    expect(noted().slice(before)).toEqual([[page, eveId, aliceId], [copy, eveId, aliceId]]);

    // At the top of a space, from the gallery: once as a page of the space, once as a template of the server.
    const team = (await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    for (const [userId, role] of [[aliceId, "editor"], [eveId, "viewer"]]) await boris.put(`/api/workspaces/${team}/members`, { userId, role });
    const published = (await boris.post("/api/admin/gallery/publish", { pageId: template, name: "Project" })).json().template.id as string;
    for (const id of [template, published]) {
      const start = noted().length;
      const used = await alice.post("/api/gallery/use", { id, workspaceId: team });
      expect(used.statusCode, used.body).toBe(200);
      expect(Object.keys(used.json()).sort()).toEqual(["automations", "pageId"]);
      expect(noted().slice(start).map(([, ...who]) => who)).toEqual([[eveId, aliceId], [eveId, aliceId]]);
    }

    // The copy of a template is one too, and so is a file that is added as one: they tell nobody.
    const start = noted().length;
    expect((await boris.post(`/api/pages/${template}/duplicate`)).statusCode).toBe(200);
    const file = (await boris.get(`/api/gallery/${template}/file`)).body;
    const boundary = "----test";
    const field = (name: string, value: string, filename = "") => `--${boundary}\r\nContent-Disposition: form-data; name="${name}"${filename && `; filename="${filename}"`}\r\n\r\n${value}\r\n`;
    const payload = `${field("workspaceId", team)}${field("file", file, "t.json")}--${boundary}--\r\n`;
    const added = await app.inject({ method: "POST", url: "/api/gallery/import", headers: { cookie: boris.cookie, "content-type": `multipart/form-data; boundary=${boundary}` }, payload });
    expect(added.statusCode, added.body).toBe(200);
    expect(noted()).toHaveLength(start);
  });

  it("are told of only when it is changed, if it is the copy of a page or of a row, or a row that nobody added by hand", async () => {
    const template = await rowTemplate(eveId);
    const row = await rowFrom(boris, template);
    await boris.put(`/api/databases/${db}/default-template`, { templateId: template });
    const before = noted().length;
    const copy = (await boris.post(`/api/databases/${db}/rows/${row}/duplicate`)).json().row.id as string;
    const token = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null })).json().token as string;
    const scripted = (await new Client(app).post(`/api/databases/${db}/rows`, { values: {} }, { authorization: `Bearer ${token}` })).json().row.id as string;
    await settle();
    expect(noted()).toHaveLength(before);
    for (const id of [copy, scripted]) await add(id);
    expect(noted().slice(before)).toEqual([[copy, eveId, null], [scripted, eveId, null]]);
    // By hand, from the default template: as with one that was chosen.
    const byHand = await rowFrom(alice);
    expect(noted().at(-1)).toEqual([byHand, eveId, aliceId]);
  });
});
