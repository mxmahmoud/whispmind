import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import WebSocket from "ws";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { fillY } from "../src/collab.js";
import { pages, reminders } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/*
 * What people type in an open page is stored a moment later, and once more when the last of them leaves. These are the
 * cases in which that did not work: somebody who no longer exists would be named, or the database can't be written.
 */

let app: FastifyInstance;
let base: string;
let boris: Client;
let alice: Client;
let page: string;
const providers: HocuspocusProvider[] = [];
const lines: HocuspocusProviderWebsocket[] = [];
const unhandled: unknown[] = [];
const note = (reason: unknown) => void unhandled.push(reason);

beforeEach(async () => {
  app = await makeApp();
  await app.listen({ port: 0, host: "127.0.0.1" });
  base = `127.0.0.1:${(app.server.address() as { port: number }).port}`;
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  page = await boris.createPage(await boris.personalWorkspace(), "Ideas");
  await boris.put(`/api/pages/${page}/shares`, { userId: await alice.id(), role: "editor" });
  unhandled.length = 0;
  process.on("unhandledRejection", note);
  process.on("uncaughtException", note);
});

afterEach(async () => {
  vi.useRealTimers();
  app.db.$client.pragma("query_only = OFF");
  for (const p of providers.splice(0)) p.destroy();
  for (const l of lines.splice(0)) l.destroy();
  await app.close();
  process.off("unhandledRejection", note);
  process.off("uncaughtException", note);
  vi.restoreAllMocks();
  expect(unhandled).toEqual([]);
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const realTimeout = globalThis.setTimeout;
/** For what the test itself waits for, on a busy computer too. */
const LONG = { timeout: 20_000, interval: 20 };

/** The page open in an editor of this person, until they leave. */
async function edit(c: Client) {
  class CookieWebSocket extends WebSocket {
    constructor(url: string, protocols?: string | string[]) {
      super(url, protocols, { headers: { cookie: c.cookie } });
      this.on("error", () => {});
    }
  }
  const line = new HocuspocusProviderWebsocket({ url: `ws://${base}/collab`, WebSocketPolyfill: CookieWebSocket });
  lines.push(line);
  const doc = new Y.Doc();
  const provider = new HocuspocusProvider({ websocketProvider: line, name: page, document: doc, token: "session" });
  provider.attach();
  providers.push(provider);
  await expect.poll(() => provider.isSynced, LONG).toBe(true);
  return {
    doc,
    synced: () => provider.isSynced,
    leave: () => {
      provider.destroy();
      line.destroy();
    },
  };
}

function write(doc: Y.Doc, text: string) {
  const p = new Y.XmlElement("paragraph");
  p.insert(0, [new Y.XmlText(text)]);
  doc.getXmlFragment("default").push([p]);
}
/** The page as the server has it in memory, while somebody has it open or it isn't stored. */
const inMemory = () => app.collab.documents.get(page)?.getXmlFragment("default").toString() ?? "";
const row = () => app.db.select().from(pages).where(eq(pages.id, page)).get()!;
const stored = () => row().contentText ?? "";

describe("a page's text when the person who wrote last has deleted their account", { timeout: 40_000 }, () => {
  const deleteAccount = async () => expect((await alice.request("DELETE", "/api/auth/me", { password: "alice-password" })).statusCode).toBe(200);

  it("is stored with what everybody typed, and names nobody as the last editor", async () => {
    const [a, b] = [await edit(boris), await edit(alice)];
    write(a.doc, "Word of Boris");
    await expect.poll(() => inMemory(), LONG).toContain("Word of Boris");
    write(b.doc, "Word of Alice");
    await expect.poll(() => inMemory(), LONG).toContain("Word of Alice");
    await wait(300);
    await deleteAccount();
    // Boris types nothing more. His editor was closed with everybody's, and comes back before he leaves.
    await expect.poll(a.synced, LONG).toBe(false);
    await expect.poll(a.synced, LONG).toBe(true);
    a.leave();
    await expect.poll(() => app.collab.documents.has(page), LONG).toBe(false);

    expect(stored()).toBe("Word of Boris\nWord of Alice");
    expect(row().updatedBy).toBeNull();
    // Nor is the version made then in the name of an account that is gone.
    const versions = (await boris.get(`/api/pages/${page}/history`)).json().versions as { authors: { name: string }[] }[];
    expect(versions[0]!.authors.map((author) => author.name)).toEqual(["Boris"]);
  });

  it("is stored with a date that was to remind them, and the dates of the others still remind", async () => {
    const date = (id: string, remindUser: string) => ({ type: "dateMention", attrs: { id, date: "2099-01-15", remindAt: "2099-01-15T08:00:00.000Z", remindUser } });
    const [aliceId, borisId] = [await alice.id(), await boris.id()];
    const a = await edit(boris);
    fillY(a.doc.getXmlFragment("default"), [{ type: "paragraph", content: [{ type: "text", text: "Call " }, date("of-alice", aliceId), date("of-boris", borisId)] }]);
    await expect.poll(() => app.db.select().from(reminders).all().length, LONG).toBe(2);
    await deleteAccount();
    await expect.poll(a.synced, LONG).toBe(false);
    await expect.poll(a.synced, LONG).toBe(true);

    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    write(a.doc, "Later words");
    await expect.poll(stored, LONG).toContain("Later words");
    a.leave();
    await expect.poll(() => app.collab.documents.has(page), LONG).toBe(false);
    expect(errors).not.toHaveBeenCalled();
    expect(app.db.select({ id: reminders.mentionId }).from(reminders).all()).toEqual([{ id: "of-boris" }]);
    // The same through the API, with nobody on the page.
    expect((await boris.post(`/api/pages/${page}/content`, { markdown: "From a script" })).statusCode).toBe(200);
    expect(stored()).toContain("From a script");
  });
});

describe("a page's text when the database can't be written for a while", { timeout: 40_000 }, () => {
  const MINUTE = 60_000;
  /** The disk is full, or the file read-only: what is stored can still be read. */
  const failing = () => app.db.$client.pragma("query_only = ON");
  const mended = () => app.db.$client.pragma("query_only = OFF");
  /** From now on the server's waits end only when the test lets time pass. */
  const holdClock = () => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  /** Waits for what goes over the connection, in real time: expect.poll would move the held clock on. */
  const until = async (check: () => void) => {
    for (const end = performance.now() + LONG.timeout; ; await new Promise((resolve) => realTimeout(resolve, LONG.interval))) {
      try {
        return check();
      } catch (err) {
        if (performance.now() > end) throw err;
      }
    }
  };

  /** What the server logs of its failures: one line for each try. */
  const watchTries = () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    return () => errors.mock.calls.filter(([what]) => String(what).startsWith("Caught error during storeDocumentHooks")).length;
  };
  const watchLog = () => {
    const lines: unknown[][] = [];
    vi.spyOn(app.log, "error").mockImplementation((...line: unknown[]) => void lines.push(line));
    return lines;
  };

  it("is stored at the next try, five seconds later, though nobody types", async () => {
    const editor = await edit(boris);
    const tries = watchTries();
    holdClock();
    failing();
    write(editor.doc, "Kept words");
    await until(() => expect(inMemory()).toContain("Kept words"));
    await pass(1500);
    expect(tries()).toBe(1);
    mended();
    await pass(4999);
    expect(stored()).toBe("");
    await pass(1);
    expect(stored()).toBe("Kept words");
    expect(row().updatedBy).toBe(await boris.id());

    // Stored: nothing is tried again, and the page is let go of when the editor closes.
    const { updatedAt } = row();
    await pass(10 * MINUTE);
    expect(row().updatedAt).toEqual(updatedAt);
    editor.leave();
    await until(() => expect(app.collab.documents.has(page)).toBe(false));
  });

  it("is tried after 5, 15 and 60 seconds, then every minute, for as long as the page is open", async () => {
    const editor = await edit(boris);
    const tries = watchTries();
    holdClock();
    failing();
    write(editor.doc, "Kept words");
    await until(() => expect(inMemory()).toContain("Kept words"));
    await pass(1500);
    for (const seconds of [5, 15, 60, 60, 60]) {
      const before = tries();
      await pass(seconds * 1000 - 1);
      expect(tries()).toBe(before);
      await pass(1);
      expect(tries()).toBe(before + 1);
    }
    // Longer than a page nobody has open is kept.
    await pass(20 * MINUTE);
    expect(inMemory()).toContain("Kept words");
    mended();
    await pass(MINUTE);
    expect(stored()).toBe("Kept words");
  });

  it("is stored when the last editor closes, if the database can be written again by then", async () => {
    const editor = await edit(boris);
    watchTries();
    holdClock();
    failing();
    write(editor.doc, "Kept words");
    await until(() => expect(inMemory()).toContain("Kept words"));
    await pass(1500);
    mended();
    editor.leave();
    await until(() => expect(app.collab.documents.has(page)).toBe(false));
    expect(stored()).toBe("Kept words");
  });

  for (const [when, before] of [
    ["before it was first tried", 0],
    ["after it failed", 1500],
  ] as const)
    it(`is kept and stored later when the last editor closes ${when}`, async () => {
      const editor = await edit(boris);
      watchTries();
      holdClock();
      failing();
      write(editor.doc, "Kept words");
      await until(() => expect(inMemory()).toContain("Kept words"));
      await pass(before);
      editor.leave();
      await until(() => expect(app.collab.documents.get(page)?.getConnectionsCount()).toBe(0));
      await pass(9 * MINUTE);
      expect(inMemory()).toContain("Kept words");
      expect(stored()).toBe("");
      mended();
      await pass(MINUTE);
      expect(stored()).toBe("Kept words");
      expect(app.collab.documents.has(page)).toBe(false);
    });

  it("is let go of ten minutes after the last editor closed, and the log says for which page", async () => {
    const editor = await edit(boris);
    watchTries();
    const log = watchLog();
    holdClock();
    failing();
    write(editor.doc, "Kept words");
    await until(() => expect(inMemory()).toContain("Kept words"));
    // The ten minutes are those without anybody on the page.
    await pass(30 * MINUTE);
    editor.leave();
    await until(() => expect(app.collab.documents.get(page)?.getConnectionsCount()).toBe(0));
    await pass(10 * MINUTE - 1);
    expect(inMemory()).toContain("Kept words");
    expect(log).toEqual([]);
    await pass(1);
    expect(app.collab.documents.has(page)).toBe(false);
    expect(log).toHaveLength(1);
    expect(log[0]![0]).toMatchObject({ pageId: page });
    expect(JSON.stringify(log)).not.toContain("Kept words");

    // Nothing is tried any more, and the page opens again as it is stored.
    mended();
    await pass(10 * MINUTE);
    expect(stored()).toBe("");
    vi.useRealTimers();
    expect((await edit(boris)).doc.getXmlFragment("default").toString()).toBe("");
  });

  it("somebody who opens the page meanwhile finds the words, and the ten minutes start again when they leave", async () => {
    const editor = await edit(boris);
    watchTries();
    const log = watchLog();
    holdClock();
    failing();
    write(editor.doc, "Kept words");
    await until(() => expect(inMemory()).toContain("Kept words"));
    await pass(1500);
    editor.leave();
    await until(() => expect(app.collab.documents.get(page)?.getConnectionsCount()).toBe(0));
    await pass(9 * MINUTE);
    const second = await edit(alice);
    expect(second.doc.getXmlFragment("default").toString()).toContain("Kept words");
    await pass(5 * MINUTE);
    second.leave();
    await until(() => expect(app.collab.documents.get(page)?.getConnectionsCount()).toBe(0));
    await pass(10 * MINUTE - 1);
    expect(inMemory()).toContain("Kept words");
    expect(log).toEqual([]);
    await pass(1);
    expect(app.collab.documents.has(page)).toBe(false);
    expect(log).toHaveLength(1);
  });

  it("is stored when the server stops, if the database can be written again by then", async () => {
    const editor = await edit(boris);
    watchTries();
    holdClock();
    failing();
    write(editor.doc, "Kept words");
    await until(() => expect(inMemory()).toContain("Kept words"));
    await pass(1500);
    editor.leave();
    await until(() => expect(app.collab.documents.get(page)?.getConnectionsCount()).toBe(0));
    mended();
    vi.useRealTimers();
    await app.close();
    expect(stored()).toBe("Kept words");
  });

  it("no timer of it keeps the server from ending, nor is one left once it has stopped", async () => {
    const editor = await edit(boris);
    const tries = watchTries();
    const timers = vi.spyOn(globalThis, "setTimeout");
    failing();
    write(editor.doc, "Kept words");
    await expect.poll(tries, LONG).toBe(1);
    const made = timers.mock.results.filter((_, i) => timers.mock.calls[i]![1] === 5000).map((result) => result.value as NodeJS.Timeout);
    timers.mockRestore();
    expect(made.map((timer) => timer.hasRef())).toEqual([false]);

    holdClock();
    editor.leave();
    await app.close();
    const after = tries();
    await pass(20 * MINUTE);
    expect(tries()).toBe(after);
  });
});
