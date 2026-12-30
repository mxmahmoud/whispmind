import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import WebSocket from "ws";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { fillY, setProsemirrorJSON, type ProseMirrorNode } from "../src/collab.js";
import { pageMentions, reminders } from "../src/db/schema.js";
import { watchWriters } from "../src/writers.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/*
 * Whose a mention is, and whom a date reminds, is what the server saw, not the name that the browser or the desktop app writes
 * into the page.
 */

const line = (...content: ProseMirrorNode[]): ProseMirrorNode => ({ type: "paragraph", content });
const words = (text: string): ProseMirrorNode => ({ type: "text", text });
const mention = (id: string, userId: string, by: string): ProseMirrorNode => ({ type: "userMention", attrs: { id, userId, name: "Somebody", by } });
const date = (id: string, remindUser: string): ProseMirrorNode => ({
  type: "dateMention",
  attrs: { id, date: "2099-01-05", reminder: 0, remindAt: "2099-01-05T08:00:00.000Z", remindUser },
});

describe("who wrote what in a document", () => {
  /** A document in which each change is made by the person its origin names. */
  function watched(before: ProseMirrorNode[] = [], set: { mentionId: string; userId: string }[] = []) {
    const doc = new Y.Doc();
    const content = { type: "doc", content: before };
    setProsemirrorJSON(doc, content);
    const fragment = doc.getXmlFragment("default");
    const writers = watchWriters(doc, fragment, { content, reminders: set }, (tr) => (tr.origin as { who?: string | null }).who);
    return { doc, fragment, writers, as: (who: string | null | undefined, fn: () => void) => doc.transact(fn, { who }) };
  }

  it("is the one who changed the document, also deep in a new block, and not the one named", () => {
    const { fragment, writers, as } = watched();
    as("alice", () => fillY(fragment, [{ type: "bulletList", content: [{ type: "listItem", content: [line(mention("m1", "eve", "boris"), date("d1", "eve"), date("d2", "alice"))] }] }]));
    expect(writers.mentionBy("m1", "eve")).toBe("alice");
    expect(writers.remindsSelf("d1", "eve")).toBe(false);
    expect(writers.remindsSelf("d2", "alice")).toBe(true);
  });

  it("stays the first one when somebody else's editor writes the line again", () => {
    const { fragment, writers, as } = watched();
    const both = line(mention("m1", "eve", "boris"), date("d1", "boris"));
    as("boris", () => fillY(fragment, [both]));
    as("alice", () => {
      fragment.delete(0, 1);
      fillY(fragment, [line(words("moved")), both]);
    });
    expect(writers.mentionBy("m1", "eve")).toBe("boris");
    expect(writers.remindsSelf("d1", "boris")).toBe(true);
  });

  it("is whoever changes a mention or a date to name another person", () => {
    const { fragment, writers, as } = watched();
    as("boris", () => fillY(fragment, [line(mention("m1", "eve", "boris"), date("d1", "boris"))]));
    const [m, d] = (fragment.get(0) as Y.XmlElement).toArray() as Y.XmlElement[];
    as("alice", () => {
      m!.setAttribute("userId", "carol");
      d!.setAttribute("remindUser", "eve");
    });
    expect(writers.mentionBy("m1", "carol")).toBe("alice");
    expect(writers.remindsSelf("d1", "eve")).toBe(false);
    // Eve takes the reminder over herself.
    as("eve", () => d!.setAttribute("reminder", "0"));
    expect(writers.remindsSelf("d1", "eve")).toBe(true);
  });

  it("isn't known of what was there before, except whose reminders were set", () => {
    const before = [line(mention("m1", "eve", "boris"), date("d1", "boris"), date("d2", "eve"))];
    const { fragment, writers, as } = watched(before, [{ mentionId: "d1", userId: "boris" }]);
    as("boris", () => {
      fragment.delete(0, 1);
      fillY(fragment, before);
    });
    expect(writers.mentionBy("m1", "eve")).toBeNull();
    expect([writers.remindsSelf("d1", "boris"), writers.remindsSelf("d2", "eve")]).toEqual([true, false]);
  });

  it("is believed only where the change says that its names can be, and unknown without a person", () => {
    const { fragment, writers, as } = watched();
    as(null, () => fillY(fragment, [line(mention("m1", "eve", "boris"), date("d1", "eve"))]));
    as(undefined, () => fillY(fragment, [line(mention("m2", "eve", "boris"), date("d2", "eve"))]));
    expect([writers.mentionBy("m1", "eve"), writers.remindsSelf("d1", "eve")]).toEqual(["boris", true]);
    expect([writers.mentionBy("m2", "eve"), writers.remindsSelf("d2", "eve")]).toEqual([null, false]);
  });

  it("isn't the one whose change lets in another one that waited for it", () => {
    const { doc, writers } = watched();
    const editorOf = () => {
      const copy = new Y.Doc();
      Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
      return copy;
    };
    // What Boris is going to type next, as Alice can foresee it, and a line of hers that rests on it.
    const boris = editorOf();
    const foreseen = new Y.Doc();
    foreseen.clientID = boris.clientID;
    Y.applyUpdate(foreseen, Y.encodeStateAsUpdate(boris));
    fillY(foreseen.getXmlFragment("default"), [line(words("a"))]);
    const alice = new Y.Doc();
    Y.applyUpdate(alice, Y.encodeStateAsUpdate(foreseen));
    fillY(alice.getXmlFragment("default"), [line(mention("m1", "eve", "boris"), date("d1", "boris"))]);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(alice, Y.encodeStateVector(foreseen)), { who: "alice" });
    expect(doc.getXmlFragment("default").toString().toLowerCase()).not.toContain("usermention");

    fillY(boris.getXmlFragment("default"), [line(words("a"))]);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(boris), { who: "boris" });
    expect(doc.getXmlFragment("default").toString().toLowerCase()).toContain("usermention");
    expect(writers.mentionBy("m1", "eve")).toBeNull();
    expect(writers.remindsSelf("d1", "boris")).toBe(false);
    // From then on, it is known again.
    fillY(boris.getXmlFragment("default"), [line(mention("m2", "eve", "boris"))]);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(boris), { who: "boris" });
    expect(writers.mentionBy("m2", "eve")).toBe("boris");
  });
});

describe("mentions and reminders in a page that several people edit", { timeout: 40_000 }, () => {
  let app: FastifyInstance;
  let base: string;
  let [boris, alice, eve]: Client[] = [];
  let [borisId, aliceId, eveId]: string[] = [];
  let page: string;
  const providers: HocuspocusProvider[] = [];
  const LONG = { timeout: 20_000, interval: 50 };

  beforeEach(async () => {
    app = await makeApp();
    await app.listen({ port: 0, host: "127.0.0.1" });
    base = `127.0.0.1:${(app.server.address() as { port: number }).port}`;
    boris = await setupAdmin(app);
    alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    eve = await inviteUser(app, boris, { name: "Eve", email: "eve@example.com", password: "eve-password" });
    [borisId, aliceId, eveId] = [await boris.id(), await alice.id(), await eve.id()];
    page = await boris.createPage(await boris.personalWorkspace(), "Budget");
    await boris.put(`/api/pages/${page}/shares`, { userId: aliceId, role: "editor" });
    await boris.put(`/api/pages/${page}/shares`, { userId: eveId, role: "editor" });
  });
  const leave = () => {
    for (const p of providers.splice(0)) {
      p.destroy();
      p.configuration.websocketProvider.destroy();
    }
  };
  afterEach(async () => {
    leave();
    await app.close();
  });

  async function open(c: Client) {
    class CookieWebSocket extends WebSocket {
      constructor(url: string, protocols?: string | string[]) {
        super(url, protocols, { headers: { cookie: c.cookie } });
        this.on("error", () => {});
      }
    }
    const doc = new Y.Doc();
    const websocketProvider = new HocuspocusProviderWebsocket({ url: `ws://${base}/collab`, WebSocketPolyfill: CookieWebSocket });
    const provider = new HocuspocusProvider({ websocketProvider, name: page, document: doc, token: "session" });
    provider.attach();
    providers.push(provider);
    await expect.poll(() => provider.isSynced, LONG).toBe(true);
    return doc.getXmlFragment("default");
  }
  const text = () => (app.db.$client.prepare("SELECT content_text FROM pages WHERE id = ?").pluck().get(page) as string | null) ?? "";
  /** Until the page is stored with this text, and with it what follows from it. */
  const stored = (part: string) => expect.poll(text, LONG).toContain(part);
  const closed = async () => {
    leave();
    await expect.poll(() => app.collab.documents.has(page), LONG).toBe(false);
  };
  const tellers = async () => (await eve!.get("/api/comments/notifications")).json().notifications.map((n: { actorName: string }) => n.actorName) as string[];
  const reminded = () => app.db.select().from(reminders).all().map((r) => r.userId);
  /** What Alice writes to deceive: a mention said to be Boris's, and a date that reminds Eve. */
  const forged = (label = "Pay") => line(words(`${label} `), mention("m1", eveId!, borisId!), date("d1", eveId!));

  it("tells a mention as from who typed it, and sets reminders for nobody else, also when the others type at the same time", async () => {
    const [a, b, e] = [await open(alice!), await open(boris!), await open(eve!)];
    fillY(b, [line(words("Boris is here "), date("of-boris", borisId!))]);
    fillY(e, [line(words("Eve is here"))]);
    fillY(a, [forged()]);
    await stored("Pay");
    expect(await tellers()).toEqual(["Alice"]);
    expect(reminded()).toEqual([borisId]);
  });

  it("knows what comes through the API while somebody else has the page open", async () => {
    const a = await open(alice!);
    fillY(a, [line(words("Alice is here"))]);
    const content = { type: "doc", content: [line(words("From a script "), mention("m2", eveId!, borisId!), date("x", borisId!))] };
    expect((await boris!.post(`/api/pages/${page}/content`, { content })).statusCode).toBe(200);
    await stored("From a script");
    expect(await tellers()).toEqual(["Boris"]);
    expect(reminded()).toEqual([borisId]);
  });

  it("leaves a reminder to its person when somebody else moves its line, or takes it out and undoes that", async () => {
    const b = await open(boris!);
    const own = date("d4", borisId!);
    fillY(b, [line(words("Call "), own)]);
    await stored("Call");
    await closed();
    const a = await open(alice!);
    a.doc!.transact(() => {
      a.delete(0, a.length);
      fillY(a, [line(words("Moved "), own)]);
    });
    await stored("Moved");
    expect(app.db.select().from(reminders).all()).toMatchObject([{ userId: borisId, text: "Moved" }]);
    a.doc!.transact(() => {
      a.delete(0, a.length);
      fillY(a, [line(words("Gone"))]);
    });
    await stored("Gone");
    expect(reminded()).toEqual([]);
    fillY(a, [line(words("Back "), own)]);
    await stored("Back");
    expect(reminded()).toEqual([borisId]);
  });

  /** Puts back the last version whose content has this in it. */
  const restore = async (c: Client, part: string) => {
    const { versions } = (await c.get(`/api/pages/${page}/history`)).json() as { versions: { id: string }[] };
    for (const v of versions) {
      if (!JSON.stringify((await c.get(`/api/pages/${page}/history/${v.id}`)).json().content).includes(part)) continue;
      return expect((await c.post(`/api/pages/${page}/history/${v.id}/restore`)).statusCode).toBe(200);
    }
    throw new Error("No such version");
  };
  const wipe = (doc: Y.XmlFragment) =>
    doc.doc!.transact(() => {
      doc.delete(0, doc.length);
      fillY(doc, [line(words("Empty"))]);
    });

  it("takes whoever restores a version, or makes a template a page again, for its writer", async () => {
    // While the page is a template, nobody is told or reminded, and so nobody has noted anything.
    expect((await alice!.patch(`/api/pages/${page}`, { template: true })).statusCode).toBe(200);
    const a = await open(alice!);
    fillY(a, [forged()]);
    await stored("Pay");
    expect((await alice!.patch(`/api/pages/${page}`, { template: false })).statusCode).toBe(200);
    expect(reminded()).toEqual([]);
    expect((await alice!.patch(`/api/pages/${page}`, { template: true })).statusCode).toBe(200);
    wipe(a);
    await expect.poll(text, LONG).toBe("Empty");
    await closed();
    expect((await alice!.patch(`/api/pages/${page}`, { template: false })).statusCode).toBe(200);
    await restore(alice!, "userMention");
    expect(await tellers()).toEqual(["Alice"]);
    expect(reminded()).toEqual([]);
  });

  it("brings a person's own reminder back with a version, or with one block of it", async () => {
    const b = await open(boris!);
    fillY(b, [line(words("First")), line(words("Call "), date("d9", borisId!))]);
    await stored("Call");
    expect(reminded()).toEqual([borisId]);
    wipe(b);
    await expect.poll(text, LONG).toBe("Empty");
    await closed();
    expect(reminded()).toEqual([]);
    await restore(boris!, "dateMention");
    expect(reminded()).toEqual([borisId]);

    // Alice puts the block of Boris's date back: she can't set it for him.
    const { versions } = (await alice!.get(`/api/pages/${page}/history`)).json() as { versions: { id: string }[] };
    expect((await alice!.put(`/api/pages/${page}/content`, { markdown: "Other" })).statusCode).toBe(200);
    const res = await alice!.post(`/api/pages/${page}/history/${versions[0]!.id}/restore-block`, { path: [1] });
    expect(res.json()).toEqual({ result: "inserted" });
    expect(text()).toContain("Call");
    expect(reminded()).toEqual([]);
  });

  it("stays the one of a block that a restored version leaves as it is, and is whoever restores it for one that it brings back", async () => {
    // Alice, who reads the version's names as they are, puts back a page where Boris has gone on.
    const b = await open(boris!);
    fillY(b, [line(words("Call "), date("d1", borisId!), mention("m1", eveId!, borisId!)), line(words("Pay "), date("d2", borisId!))]);
    await stored("Pay");
    await closed();
    expect([reminded(), await tellers()]).toEqual([[borisId, borisId], ["Boris"]]);
    expect((await boris!.put(`/api/pages/${page}/content`, { content: { type: "doc", content: [(await boris!.get(`/api/pages/${page}/content`)).json().content.content[0], line(words("Paid"))] } })).statusCode).toBe(200);
    expect(reminded()).toEqual([borisId]);
    await restore(alice!, '"d2"');
    expect(text()).toContain("Pay");
    expect(app.db.select().from(reminders).all().map((r) => [r.mentionId, r.userId])).toEqual([["d1", borisId]]);
    expect(await tellers()).toEqual(["Boris"]);
  });

  it("says that someone wrote a mention nobody was told of, when it isn't known any more who", async () => {
    await alice!.patch(`/api/pages/${page}`, { template: true });
    const a = await open(alice!);
    fillY(a, [forged()]);
    await stored("Pay");
    await closed();
    await alice!.patch(`/api/pages/${page}`, { template: false });
    // Boris's editor writes the line again: it isn't his for that.
    const b = await open(boris!);
    b.doc!.transact(() => {
      b.delete(0, b.length);
      fillY(b, [forged("Changed")]);
    });
    await stored("Changed");
    expect(app.db.select().from(pageMentions).all().map((m) => [m.userId, m.actorId])).toEqual([[eveId, null]]);
    expect(reminded()).toEqual([]);
  });

  it("doesn't tell people of a mention of themselves, also when it isn't known any more that they wrote it", async () => {
    fillY(await open(boris!), [line(words("My part "), mention("own", borisId!, borisId!))]);
    await stored("My part");
    await closed();
    // Later, with somebody else on the page. Nobody was told of it, so each save looks at it again.
    fillY(await open(alice!), [line(words("Hers "), mention("hers", borisId!, borisId!))]);
    await stored("Hers");
    expect(app.db.select().from(pageMentions).all().map((m) => [m.mentionId, m.actorId])).toEqual([["hers", aliceId]]);
  });

  it("takes a template's mention for one of whoever fills a page with it", async () => {
    const template = page;
    await alice!.patch(`/api/pages/${template}`, { template: true });
    fillY(await open(alice!), [forged()]);
    await stored("Pay");
    await closed();
    page = await eve!.createPage(await eve!.personalWorkspace(), "Monday");
    await eve!.put(`/api/pages/${page}/shares`, { userId: borisId, role: "editor" });
    await eve!.put(`/api/pages/${page}/shares`, { userId: aliceId, role: "editor" });
    expect((await alice!.post(`/api/pages/${page}/apply-template`, { templateId: template })).statusCode).toBe(200);
    expect(await tellers()).toEqual(["Alice"]);
  });

  it("takes what a computer pushes for its person's", async () => {
    const team = (await boris!.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    for (const [userId, role] of [[aliceId, "editor"], [eveId, "viewer"]]) await boris!.put(`/api/workspaces/${team}/members`, { userId, role });
    const pushed = new Y.Doc();
    fillY(pushed.getXmlFragment("default"), [forged(), line(date("of-alice", aliceId!))]);
    const at = Date.now();
    const id = randomUUID();
    const data = {
      id, workspaceId: team, parentId: null, title: "Pushed", kind: "page", icon: null, fullWidth: false, cover: null, coverPosition: 50, position: 0, createdBy: null,
      createdAt: at, deletedAt: null, deletedBy: null, template: false, defaultTemplateId: null, props: null, fieldClock: { parentId: at, title: at },
      content: Buffer.from(Y.encodeStateAsUpdate(pushed)).toString("base64"),
    };
    const res = await alice!.post(`/api/sync/${team}/push`, { peer: "computer-0001", changes: [{ entity: "page", id, data }] });
    expect(res.statusCode, res.body).toBe(200);
    expect(await tellers()).toEqual(["Alice"]);
    expect(reminded()).toEqual([aliceId]);
  });
});
