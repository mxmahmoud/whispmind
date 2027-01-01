import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import WebSocket from "ws";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { appendContent, fillY, type ProseMirrorNode } from "../src/collab.js";
import { pageMentions, pages, pageSnapshots, reminders } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/*
 * What people type in an open page is stored a moment later, and once more when the last of them leaves. These are the
 * cases in which that did not work: somebody who no longer exists would be named, the database can't be written, or it
 * takes the text and not what follows from it.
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
    // In her editor too: written at the same moment, either of them may come first.
    await expect.poll(() => b.doc.getXmlFragment("default").toString(), LONG).toContain("Word of Boris");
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
    // Each sets their own: nobody sets one for somebody else.
    const line = (label: string, node: ProseMirrorNode) => [{ type: "paragraph", content: [{ type: "text", text: label }, node] }];
    fillY((await edit(alice)).doc.getXmlFragment("default"), line("Write ", date("of-alice", aliceId)));
    fillY(a.doc.getXmlFragment("default"), line("Call ", date("of-boris", borisId)));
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

  type Line = [{ pageId?: string; failed?: Record<string, string>; notDone?: string[]; err?: Error }, string];
  const aTry = ([, msg]: Line) => /^(Couldn't save a page|Saved the text of a page)/.test(msg);
  /** Everything the server logs as an error from now on. */
  const logged = () => vi.spyOn(app.log, "error").mockImplementation(() => {}).mock.calls as unknown as Line[];
  /** What the server logs of its failures: one line for each try. */
  const watchTries = () => {
    const all = logged();
    return () => all.filter(aTry).length;
  };
  /** What it logs beside its tries. */
  const watchLog = () => {
    const lines: Line[] = [];
    vi.spyOn(app.log, "error").mockImplementation((...line: unknown[]) => void (aTry(line as Line) || lines.push(line as Line)));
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

  /** The database takes everything but new rows of this table, as a full disk can. */
  type Table = "page_snapshots" | "reminders" | "page_mentions";
  const refuse = (table: Table) =>
    app.db.$client.exec(`CREATE TRIGGER full_${table} BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT, 'no room for it'); END`);
  const allow = (table: Table) => app.db.$client.exec(`DROP TRIGGER full_${table}`);
  const versions = () => app.db.select().from(pageSnapshots).where(eq(pageSnapshots.pageId, page)).orderBy(pageSnapshots.createdAt).all();
  /** Whoever writes the text again also sets "last edited": set to a day long past, it shows that. */
  const LONG_AGO = new Date("2020-01-01T00:00:00Z");
  const markEdited = () => app.db.update(pages).set({ updatedAt: LONG_AGO }).where(eq(pages.id, page)).run();
  const nobodyHasIt = () => until(() => expect(app.collab.documents.get(page)?.getConnectionsCount() ?? 0).toBe(0));
  const letGo = () => until(() => expect(app.collab.documents.has(page)).toBe(false));
  const typed = async (doc: Y.Doc, text: string) => {
    write(doc, text);
    await until(() => expect(inMemory()).toContain(text));
    await pass(1500);
  };

  it("is written once when only its version is refused, and only the version is tried again", async () => {
    const editor = await edit(boris);
    const tries = watchTries();
    const followed = vi.spyOn(app.collab.storeHooks, "onStored");
    holdClock();
    refuse("page_snapshots");
    await typed(editor.doc, "Kept words");
    expect(stored()).toBe("Kept words");
    markEdited();
    for (const [i, seconds] of [5, 15, 60, 60].entries()) {
      await pass(seconds * 1000);
      expect(row().updatedAt).toEqual(LONG_AGO);
      expect(tries()).toBe(i + 2);
    }
    expect(followed).toHaveBeenCalledTimes(1);

    // Somebody types: that is stored, and everything that follows from it is due again.
    await typed(editor.doc, "More words");
    expect(stored()).toBe("Kept words\nMore words");
    expect(row().updatedAt).not.toEqual(LONG_AGO);
    expect(row().updatedBy).toBe(await boris.id());
    expect(followed).toHaveBeenCalledTimes(2);

    markEdited();
    expect(versions()).toEqual([]);
    allow("page_snapshots");
    await pass(MINUTE);
    expect(versions().map((version) => version.authors)).toEqual([[await boris.id()]]);
    expect(JSON.stringify(versions()[0]!.content)).toContain("More words");
    const after = tries();
    await pass(10 * MINUTE);
    expect(tries()).toBe(after);
    expect(row().updatedAt).toEqual(LONG_AGO);
    expect(followed).toHaveBeenCalledTimes(2);
  });

  it("typed just before a try that is only for the version is stored with it", async () => {
    const editor = await edit(boris);
    watchTries();
    holdClock();
    refuse("page_snapshots");
    await typed(editor.doc, "Kept words");
    await pass(4000);
    write(editor.doc, "More words");
    await until(() => expect(inMemory()).toContain("More words"));
    await pass(1000);
    expect(stored()).toBe("Kept words\nMore words");
  });

  const remind = async (doc: Y.Doc) => {
    const attrs = { id: "call", date: "2099-01-15", remindAt: "2099-01-15T08:00:00.000Z", remindUser: await boris.id() };
    fillY(doc.getXmlFragment("default"), [{ type: "paragraph", content: [{ type: "text", text: "Call " }, { type: "dateMention", attrs }] }]);
    await until(() => expect(inMemory()).toContain("Call"));
    await pass(1500);
  };
  const reminded = () => app.db.select({ id: reminders.mentionId }).from(reminders).all();

  it("is written once when only its reminders are refused, with its version, and the reminders follow", async () => {
    const editor = await edit(boris);
    const tries = watchTries();
    holdClock();
    refuse("reminders");
    await remind(editor.doc);
    expect(stored()).toContain("Call");
    markEdited();
    await pass(5000);
    expect(row().updatedAt).toEqual(LONG_AGO);
    expect(tries()).toBe(2);
    expect(reminded()).toEqual([]);
    expect(versions()).toHaveLength(1);
    allow("reminders");
    await pass(15_000);
    expect(reminded()).toEqual([{ id: "call" }]);
    await pass(10 * MINUTE);
    expect(tries()).toBe(2);
    expect(row().updatedAt).toEqual(LONG_AGO);
  });

  it("is let go of after ten minutes without its reminders, and the log doesn't say that the text is missing", async () => {
    const editor = await edit(boris);
    watchTries();
    const log = watchLog();
    holdClock();
    refuse("reminders");
    await remind(editor.doc);
    markEdited();
    editor.leave();
    await nobodyHasIt();
    await pass(10 * MINUTE - 1);
    expect(app.collab.documents.has(page)).toBe(true);
    expect(log).toEqual([]);
    await pass(1);
    expect(app.collab.documents.has(page)).toBe(false);
    expect(log).toHaveLength(1);
    expect(log[0]![0]).toEqual({ pageId: page, notDone: ["reminders"] });
    expect(log[0]![1]).toContain("whose text is saved");
    expect(stored()).toContain("Call");
    expect(row().updatedAt).toEqual(LONG_AGO);
  });

  it("is written once when what the app does after a save fails, and that is done again", async () => {
    const editor = await edit(boris);
    const tries = watchTries();
    const followed = vi.spyOn(app.collab.storeHooks, "onStored").mockImplementationOnce(() => {
      throw new Error("not now");
    });
    holdClock();
    await typed(editor.doc, "Kept words");
    expect(stored()).toBe("Kept words");
    expect(versions()).toHaveLength(1);
    markEdited();
    await pass(10 * MINUTE);
    expect(row().updatedAt).toEqual(LONG_AGO);
    expect(followed).toHaveBeenCalledTimes(2);
    expect(tries()).toBe(1);
  });

  for (const [when, unwritable] of [
    ["after saves that all worked", false],
    ["after a save that failed", true],
  ] as const)
    it(`a page whose final version is refused ${when} is let go of, and the version is made when it is opened again`, async () => {
      const editor = await edit(boris);
      const log = watchLog();
      holdClock();
      await typed(editor.doc, "One");
      expect(versions()).toHaveLength(1);
      if (unwritable) failing();
      else refuse("page_snapshots");
      await typed(editor.doc, "Two");
      expect(stored()).toBe(unwritable ? "One" : "One\nTwo");
      if (unwritable) {
        mended();
        refuse("page_snapshots");
      }
      // Nothing is left to do for the server but what the leaving starts.
      await pass(10);
      expect(log).toEqual([]);
      editor.leave();
      await letGo();
      expect(stored()).toBe("One\nTwo");
      expect(log).toHaveLength(1);
      expect(log[0]![0]).toMatchObject({ pageId: page, failed: { version: "no room for it" } });

      // It opens while the version is still refused, with its text.
      const reader = await edit(alice);
      expect(reader.doc.getXmlFragment("default").toString()).toContain("Two");
      reader.leave();
      await letGo();
      expect(versions()).toHaveLength(1);

      allow("page_snapshots");
      await edit(alice);
      expect(versions()).toHaveLength(2);
      expect(JSON.stringify(versions()[1]!.content)).toContain("Two");
      // In the name of who typed, not of who opens the page.
      expect(versions()[1]!.authors).toEqual([await boris.id()]);
    });

  it("a page that has no version yet opens with its text while none can be made", async () => {
    // As a script or an import leaves it: written while nobody has it open.
    expect((await boris.post(`/api/pages/${page}/content`, { markdown: "From a script" })).statusCode).toBe(200);
    expect(versions()).toEqual([]);
    const log = watchLog();
    refuse("page_snapshots");
    const editor = await edit(boris);
    expect(editor.doc.getXmlFragment("default").toString()).toContain("From a script");
    expect(log.map(([fields]) => [fields.pageId, fields.failed])).toEqual([[page, { version: "no room for it" }]]);
    allow("page_snapshots");
    editor.leave();
    await letGo();
    expect(versions()).toHaveLength(1);
  });

  it("each try that failed is one line with the page's id and what failed, and only the first has the stack", async () => {
    const editor = await edit(boris);
    const log = logged();
    const console_ = [vi.spyOn(console, "error"), vi.spyOn(console, "warn"), vi.spyOn(console, "log")].map((spy) => spy.mockImplementation(() => {}));
    holdClock();
    failing();
    await typed(editor.doc, "Kept words");
    for (const seconds of [5, 15, 60, 60]) await pass(seconds * 1000);
    expect(log).toHaveLength(5);
    editor.leave();
    await nobodyHasIt();
    await until(() => expect(log).toHaveLength(6));
    await pass(MINUTE);
    expect(log).toHaveLength(7);
    // From here on the text is stored, and only the version is refused.
    mended();
    refuse("page_snapshots");
    await edit(alice);
    await pass(MINUTE);
    expect(stored()).toBe("Kept words");
    expect(log).toHaveLength(8);

    expect(log.map(([fields]) => fields.pageId)).toEqual(log.map(() => page));
    expect(log.map(([fields]) => Object.keys(fields.failed!))).toEqual([...Array(7).fill(["text"]), ["version"]]);
    expect(log[0]![0].failed!.text).toMatch(/readonly/);
    expect(log[7]![0].failed!.version).toBe("no room for it");
    expect(log.map(([fields]) => !!fields.err)).toEqual([true, ...Array(7).fill(false)]);
    expect(log[0]![0].err!.stack).toContain("collab");
    // Whatever a line holds is written out: neither the page's text nor its title is among it.
    expect(inspect(log, { depth: null, showHidden: true })).not.toMatch(/Kept words|Ideas/);
    // Nor does the library log them a second time.
    for (const spy of console_) expect(spy).not.toHaveBeenCalled();
  });

  for (const [how, wait, leaves] of [
    ["with its editor open", 1500, false],
    ["with its editor open and its last change not tried yet", 0, false],
    ["after its editor left", 1500, true],
  ] as const)
    it(`a page that can't be saved when the server stops, ${how}, is named once`, async () => {
      const editor = await edit(boris);
      const log = logged();
      holdClock();
      failing();
      write(editor.doc, "Kept words");
      await until(() => expect(inMemory()).toContain("Kept words"));
      await pass(wait);
      if (leaves) {
        editor.leave();
        await nobodyHasIt();
      }
      vi.useRealTimers();
      await app.close();
      const last = log.filter(([, msg]) => msg.includes("the server stops"));
      expect(last).toHaveLength(1);
      expect(last[0]![0]).toMatchObject({ pageId: page, failed: { text: expect.stringMatching(/readonly/) } });
      expect(log.at(-1)).toBe(last[0]);
    });

  it("is stored when the server stops while the page is still open, if the database can be written again by then", async () => {
    const editor = await edit(boris);
    watchTries();
    holdClock();
    failing();
    await typed(editor.doc, "Kept words");
    expect(stored()).toBe("");
    mended();
    vi.useRealTimers();
    await app.close();
    expect(stored()).toBe("Kept words");
    expect(versions()).toHaveLength(1);
  });

  /** Boris mentions Alice in the page, as his editor would write it. */
  const mentionAlice = async (doc: Y.Doc) => {
    const attrs = { id: "to-alice", userId: await alice.id(), name: "Alice", by: await boris.id() };
    fillY(doc.getXmlFragment("default"), [{ type: "paragraph", content: [{ type: "text", text: "Ask " }, { type: "userMention", attrs }] }]);
    await until(() => expect(inMemory()).toContain("Ask"));
    await pass(1500);
  };
  const mentioned = () => app.db.select({ id: pageMentions.mentionId, userId: pageMentions.userId }).from(pageMentions).all();

  for (const [what, tables] of [
    ["only its mentions are refused", ["page_mentions"]],
    ["its mentions and its version are refused", ["page_mentions", "page_snapshots"]],
  ] as const)
    it(`is written once when ${what}, and who is mentioned is told once, though nobody types again`, async () => {
      const editor = await edit(boris);
      const log = logged();
      const notified = vi.spyOn(app.notifier, "push");
      holdClock();
      for (const table of tables) refuse(table);
      await mentionAlice(editor.doc);
      expect(stored()).toBe("Ask @Alice");
      markEdited();
      await pass(5000);
      expect(mentioned()).toEqual([]);
      expect(notified).not.toHaveBeenCalled();
      const failed = { onStored: "no room for it", ...(tables.length > 1 ? { version: "no room for it" } : {}) };
      expect(log.map(([fields]) => [fields.pageId, fields.failed])).toEqual([
        [page, failed],
        [page, failed],
      ]);
      expect(inspect(log, { depth: null, showHidden: true })).not.toMatch(/Ask|Ideas/);

      for (const table of tables) allow(table);
      await pass(10 * MINUTE);
      const once = [{ id: "to-alice", userId: await alice.id() }];
      expect(mentioned()).toEqual(once);
      expect(versions()).toHaveLength(1);
      expect(row().updatedAt).toEqual(LONG_AGO);
      editor.leave();
      await letGo();
      expect(mentioned()).toEqual(once);
      expect(notified.mock.calls.map(([userId, , kind]) => [userId, kind])).toEqual([[await alice.id(), "mentions"]]);
      expect(log).toHaveLength(2);
    });

  it("a page nobody has open stays until who is mentioned in it is told", async () => {
    const editor = await edit(boris);
    watchTries();
    holdClock();
    refuse("page_mentions");
    await mentionAlice(editor.doc);
    editor.leave();
    await nobodyHasIt();
    await pass(5 * MINUTE);
    expect(app.collab.documents.has(page)).toBe(true);
    allow("page_mentions");
    await pass(MINUTE);
    expect(mentioned()).toHaveLength(1);
    expect(app.collab.documents.has(page)).toBe(false);
  });

  it("a page whose last change came from the server gets the final version that was refused when it is opened again", async () => {
    const editor = await edit(boris);
    const log = watchLog();
    holdClock();
    await typed(editor.doc, "One");
    expect(versions()).toHaveLength(1);
    refuse("page_snapshots");
    // As a button does, or a subpage that is linked: in nobody's name.
    await appendContent(app.collab, app.db, page, [{ type: "paragraph", content: [{ type: "text", text: "From a button" }] }], null);
    expect(stored()).toBe("One\nFrom a button");
    editor.leave();
    await letGo();
    expect(log).toHaveLength(1);
    expect(log[0]![1]).toContain("it is made when the page is opened again");

    allow("page_snapshots");
    await edit(alice);
    expect(versions()).toHaveLength(2);
    expect(JSON.stringify(versions()[1]!.content)).toContain("From a button");
    expect(versions()[1]!.authors).toEqual([]);
  });

  /** Whether each line has the stack. */
  const stacks = (log: Line[]) => log.map(([fields]) => !!fields.err);

  it("a final version that is refused each time the page is closed has the stack in the log once, until one is made", async () => {
    let editor = await edit(boris);
    const log = logged();
    holdClock();
    await typed(editor.doc, "One");
    refuse("page_snapshots");
    await typed(editor.doc, "Two");
    expect(log).toEqual([]);
    editor.leave();
    await letGo();
    expect(stacks(log)).toEqual([true]);
    // Opened to be read, and to be written in.
    for (const more of [null, "Three", "Four"]) {
      editor = await edit(boris);
      if (more) await typed(editor.doc, more);
      editor.leave();
      await letGo();
    }
    expect(log.map(([fields]) => [fields.pageId, fields.failed])).toEqual(Array(7).fill([page, { version: "no room for it" }]));
    expect(stacks(log)).toEqual([true, ...Array(6).fill(false)]);

    allow("page_snapshots");
    editor = await edit(boris);
    expect(versions()).toHaveLength(2);
    // The next failure is a first one again.
    refuse("page_snapshots");
    await typed(editor.doc, "Five");
    editor.leave();
    await letGo();
    expect(stacks(log.slice(7))).toEqual([true]);
  });

  it("a page that has no version yet has the stack in the log once too, while none can be made", async () => {
    expect((await boris.post(`/api/pages/${page}/content`, { markdown: "From a script" })).statusCode).toBe(200);
    const log = logged();
    refuse("page_snapshots");
    for (let time = 0; time < 2; time++) {
      const editor = await edit(boris);
      editor.leave();
      await letGo();
    }
    // At each opening and at each closing.
    expect(log.map(([fields]) => fields.failed)).toEqual(Array(4).fill({ version: "no room for it" }));
    expect(stacks(log)).toEqual([true, false, false, false]);
  });

  it("a version refused while people type in a page that has gone without one doesn't bring the stack again", async () => {
    const log = logged();
    refuse("page_snapshots");
    let editor = await edit(boris);
    holdClock();
    await typed(editor.doc, "One");
    expect(stacks(log)).toEqual([true]);
    editor.leave();
    await letGo();
    editor = await edit(boris);
    await typed(editor.doc, "Two");
    editor.leave();
    await letGo();
    expect(log.length).toBeGreaterThan(3);
    expect(stacks(log)).toEqual([true, ...Array(log.length - 1).fill(false)]);
    expect(stored()).toBe("One\nTwo");
  });

  it("another part that fails for the first time in a page that has gone without a version still has its stack", async () => {
    const log = logged();
    refuse("page_snapshots");
    let editor = await edit(boris);
    holdClock();
    await typed(editor.doc, "One");
    editor.leave();
    await letGo();
    editor = await edit(boris);
    expect(stacks(log)).toEqual([true, ...Array(log.length - 1).fill(false)]);
    const before = log.length;
    refuse("reminders");
    await remind(editor.doc);
    const line = log.slice(before).find(aTry)!;
    expect(Object.keys(line[0].failed ?? {}).sort()).toEqual(["reminders", "version"]);
    expect(line[0].err).toBeInstanceOf(Error);
  });
});
