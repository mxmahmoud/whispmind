import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import WebSocket from "ws";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { pages } from "../src/db/schema.js";
import { changesSince, type SyncPage } from "../src/sync.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/*
 * An open editor belongs to one person, and to a page that can be locked. The editor says whom it was opened for, and a
 * page is not opened on it under somebody else's sign-in; after a lock and after an unlock it is back within three seconds,
 * also when these come from a computer, by the desktop sync.
 */

let app: FastifyInstance;
let base: string;
let boris: Client;
let alice: Client;
let borisId: string;
let aliceId: string;
let page: string;
const providers: HocuspocusProvider[] = [];

beforeEach(async () => {
  app = await makeApp();
  await app.listen({ port: 0, host: "127.0.0.1" });
  base = `127.0.0.1:${(app.server.address() as { port: number }).port}`;
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  borisId = await boris.id();
  aliceId = await alice.id();
  page = await boris.createPage(await boris.personalWorkspace(), "Ideas");
  await boris.put(`/api/pages/${page}/shares`, { userId: aliceId, role: "editor" });
});

afterEach(async () => {
  for (const p of providers.splice(0)) {
    p.destroy();
    p.configuration.websocketProvider.destroy();
  }
  await app.close();
});

const SOON = { timeout: 8000, interval: 20 };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** An editor in a browser: it connects with the cookie the browser has at that moment, and says whom it was opened for. */
function open(browser: { cookie: string }, token: string | null, pageId = page) {
  const codes: number[] = [];
  class CookieWebSocket extends WebSocket {
    constructor(url: string, protocols?: string | string[]) {
      super(url, protocols, { headers: { cookie: browser.cookie } });
      this.on("error", () => {});
      this.on("close", (code: number) => codes.push(code));
    }
  }
  const doc = new Y.Doc();
  const websocketProvider = new HocuspocusProviderWebsocket({ url: `ws://${base}/collab`, WebSocketPolyfill: CookieWebSocket });
  let refusals = 0;
  const provider = new HocuspocusProvider({ websocketProvider, name: pageId, document: doc, token, onAuthenticationFailed: () => refusals++ });
  provider.attach();
  providers.push(provider);
  return { doc, provider, codes, refusals: () => refusals };
}

function write(doc: Y.Doc, text: string) {
  const p = new Y.XmlElement("paragraph");
  p.insert(0, [new Y.XmlText(text)]);
  doc.getXmlFragment("default").push([p]);
}
const textOf = (doc: Y.Doc) => doc.getXmlFragment("default").toString();
const stored = () => app.db.select({ text: pages.contentText, by: pages.updatedBy }).from(pages).where(eq(pages.id, page)).get()!;

describe("whom an editor was opened for", { timeout: 40_000 }, () => {
  it("is let in for the person who is signed in, and with the word that tabs opened before the update send", async () => {
    const owner = open(boris, borisId);
    const older = open(alice, "session");
    await expect.poll(() => owner.provider.isSynced && older.provider.isSynced, SOON).toBe(true);
    write(owner.doc, "From the owner");
    write(older.doc, "From an older tab");
    await expect.poll(() => textOf(older.doc), SOON).toContain("From the owner");
    await expect.poll(() => textOf(owner.doc), SOON).toContain("From an older tab");
  });

  it.each([
    ["another person", () => borisId],
    ["nobody", () => null],
    ["a word of its own", () => "me"],
  ])("is refused for %s, though the one who is signed in may edit the page", async (_, token) => {
    const owner = open(boris, borisId);
    await expect.poll(() => owner.provider.isSynced, SOON).toBe(true);
    write(owner.doc, "Only for its people");
    const other = open(alice, token());
    await expect.poll(other.refusals, SOON).toBeGreaterThan(0);
    write(other.doc, "Not theirs");
    await wait(400);
    expect(other.provider.isSynced).toBe(false);
    expect(textOf(other.doc)).not.toContain("Only for its people");
    expect(textOf(owner.doc)).not.toContain("Not theirs");
  });

  it("a tab left open takes nothing under the next person's sign-in in the same browser", async () => {
    const browser = { cookie: boris.cookie };
    const left = open(browser, borisId);
    await expect.poll(() => left.provider.isSynced, SOON).toBe(true);
    const device = new Client(app);
    device.cookie = boris.cookie;
    expect((await device.post("/api/auth/logout")).statusCode).toBe(200);
    browser.cookie = alice.cookie;
    write(left.doc, "Typed after signing out");
    await expect.poll(left.refusals, SOON).toBeGreaterThan(0);
    const next = open(browser, aliceId);
    await expect.poll(() => next.provider.isSynced, SOON).toBe(true);
    await wait(2000);
    expect(textOf(next.doc)).not.toContain("Typed after signing out");
    expect(stored().text ?? "").not.toContain("Typed after signing out");
  });
});

describe("an open editor when the page is locked and unlocked", { timeout: 40_000 }, () => {
  const lock = async (locked: boolean) => expect((await boris.patch(`/api/pages/${page}`, { locked })).statusCode).toBe(200);
  type Editor = ReturnType<typeof open>;

  /** How long until all of them have the page open again, with this right. */
  async function back(editors: Editor[], scope: "readonly" | "read-write") {
    const from = performance.now();
    await expect.poll(() => editors.every(({ provider }) => provider.isSynced && provider.isAuthenticated && provider.authorizedScope === scope), { timeout: 40_000, interval: 20 }).toBe(true);
    return performance.now() - from;
  }

  it("is back within three seconds, for both people, and what is typed after the unlock is stored and passed on", async () => {
    const editors = [open(boris, borisId), open(alice, aliceId)];
    await expect.poll(() => editors.every(({ provider }) => provider.isSynced), SOON).toBe(true);
    write(editors[1]!.doc, "Before the lock");
    await expect.poll(() => textOf(editors[0]!.doc), SOON).toContain("Before the lock");

    await lock(true);
    expect(await back(editors, "readonly")).toBeLessThan(3000);
    // From another device, so that the editors' own text stays free of what is refused.
    const viewer = open(alice, aliceId);
    await expect.poll(() => viewer.provider.isSynced, SOON).toBe(true);
    write(viewer.doc, "While it is locked");
    await wait(300);
    expect(textOf(editors[0]!.doc)).not.toContain("While it is locked");
    viewer.provider.destroy();
    viewer.provider.configuration.websocketProvider.destroy();

    await lock(false);
    expect(await back(editors, "read-write")).toBeLessThan(3000);
    write(editors[1]!.doc, "After the unlock");
    await expect.poll(() => textOf(editors[0]!.doc), { timeout: 1000, interval: 20 }).toContain("After the unlock");
    await expect.poll(() => stored().text, SOON).toContain("After the unlock");
    expect(stored().text).toContain("Before the lock");
    expect(stored().text).not.toContain("While it is locked");
  });

  it("closes the editors of that page only, and only when the lock changes", async () => {
    const other = await boris.createPage(await boris.personalWorkspace(), "Appointments");
    const here = open(alice, aliceId);
    const elsewhere = open(boris, borisId, other);
    await expect.poll(() => here.provider.isSynced && elsewhere.provider.isSynced, SOON).toBe(true);
    await lock(false);
    await wait(200);
    expect(here.codes).toEqual([]);
    await lock(true);
    await expect.poll(() => here.codes, SOON).toEqual([4000]);
    expect(elsewhere.codes).toEqual([]);
  });

  it("takes nothing more from an editor that doesn't answer the closing", async () => {
    const owner = open(boris, borisId);
    await expect.poll(() => owner.provider.isSynced, SOON).toBe(true);
    const before = new Set(app.collab.sockets.keys());
    const editor = open(alice, aliceId);
    await expect.poll(() => editor.provider.isSynced, SOON).toBe(true);
    const socket = [...app.collab.sockets.keys()].find((s) => !before.has(s))!;
    const { close } = socket;
    socket.close = () => {};
    try {
      await lock(true);
      write(editor.doc, "After the lock");
      await wait(2000);
      expect(textOf(owner.doc)).not.toContain("After the lock");
      expect(stored().text ?? "").not.toContain("After the lock");
    } finally {
      socket.close = close;
    }
  });
});

describe("an open editor when a sync push changes the page", { timeout: 40_000 }, () => {
  /** Pushes the page as a computer has it, with these fields changed there at this time. */
  async function push(fields: Partial<SyncPage>, at: number) {
    const space = await boris.personalWorkspace();
    const mine = changesSince(app.db, space, 0, null, 1000).changes.find((c) => c.entity === "page" && c.id === page);
    if (mine?.entity !== "page" || mine.deleted) throw new Error("not there");
    const fieldClock = Object.fromEntries(Object.keys(fields).map((field) => [field, at]));
    const res = await boris.post(`/api/sync/${space}/push`, { peer: "computer-0001", changes: [{ entity: "page", id: page, data: { ...mine.data, ...fields, fieldClock } }] });
    expect(res.statusCode, res.body).toBe(200);
    return app.db.select({ title: pages.title, locked: pages.locked }).from(pages).where(eq(pages.id, page)).get();
  }
  /** Until the editor has the page open again, with this right. */
  const back = ({ provider }: ReturnType<typeof open>, scope: "readonly" | "read-write") =>
    expect.poll(() => provider.isSynced && provider.isAuthenticated && provider.authorizedScope === scope, SOON).toBe(true);

  it("is closed when that locks or unlocks it, and comes back read-only or editable", async () => {
    const other = await boris.createPage(await boris.personalWorkspace(), "Appointments");
    const here = open(alice, aliceId);
    const elsewhere = open(boris, borisId, other);
    await expect.poll(() => here.provider.isSynced && elsewhere.provider.isSynced, SOON).toBe(true);
    write(here.doc, "Before the lock");
    const now = Date.now();

    expect(await push({ locked: true }, now + 1000)).toMatchObject({ locked: true });
    await expect.poll(() => here.codes, SOON).toEqual([4000]);
    await back(here, "readonly");
    write(here.doc, "While it is locked");
    await wait(2500);
    expect(stored().text).toContain("Before the lock");
    expect(stored().text).not.toContain("While it is locked");

    expect(await push({ locked: false }, now + 2000)).toMatchObject({ locked: false });
    await expect.poll(() => here.codes, SOON).toEqual([4000, 4000]);
    await back(here, "read-write");
    expect(elsewhere.codes).toEqual([]);
  });

  it("stays open when that leaves the lock as it is", async () => {
    const here = open(alice, aliceId);
    await expect.poll(() => here.provider.isSynced, SOON).toBe(true);
    const now = Date.now();
    expect(await push({ title: "Ideas for the garden" }, now + 1000)).toEqual({ title: "Ideas for the garden", locked: false });
    // Unlocked there as well, and locked before it was unlocked here.
    expect(await push({ locked: false }, now + 2000)).toMatchObject({ locked: false });
    expect(await push({ locked: true }, now + 1000)).toMatchObject({ locked: false });
    // By a computer that says nothing of the lock.
    expect(await push({ locked: undefined }, now + 3000)).toMatchObject({ locked: false });
    await wait(500);
    expect(here.codes).toEqual([]);
    expect(here.provider.isSynced).toBe(true);
  });
});
