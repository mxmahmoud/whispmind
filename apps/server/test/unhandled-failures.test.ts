import { randomUUID } from "node:crypto";
import fs from "node:fs";
import type http from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { createDesktopSync } from "../src/desktop-sync.js";
import type { Db } from "../src/db/index.js";
import { startCleanUps } from "../src/clean-ups.js";
import { attachments, auditEvents, databaseViews, downloadTickets, pages, pushSubscriptions, reminders, sessions, syncLinks, uploadTickets } from "../src/db/schema.js";
import { createExtractor } from "../src/extract.js";
import { fileStore } from "../src/files.js";
import { createNotifier } from "../src/reminders.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";
import { fakeS3Env, startFakeS3, type FakeS3 } from "./s3-fake.js";

// What was started and fails before anything awaits it, or with nothing awaiting it at all: Node ends the process for a
// failure that nothing handles. The request or the message fails, and the server goes on.

let s3: FakeS3;
let app: FastifyInstance;
let robin: Client;
let ws: string;
const unhandled: unknown[] = [];
const note = (reason: unknown) => void unhandled.push(reason);

beforeEach(async () => {
  s3 = await startFakeS3();
  app = await makeApp(undefined, fakeS3Env(s3));
  robin = await setupAdmin(app);
  ws = await robin.personalWorkspace();
  unhandled.length = 0;
  process.on("unhandledRejection", note);
  process.on("uncaughtException", note);
});

afterEach(async () => {
  process.off("unhandledRejection", note);
  process.off("uncaughtException", note);
  vi.useRealTimers();
  vi.restoreAllMocks();
  await app.close();
  await s3.close();
});

/** Waits for what was started to have failed too: Node reports what nothing handled once the microtasks are done. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 500));

async function expectStillServing() {
  await settle();
  expect(unhandled).toEqual([]);
  expect((await robin.get("/api/health")).statusCode).toBe(200);
}

/** Puts files in the bucket, attached to a page. */
function putFiles(pageId: string, count: number) {
  return Array.from({ length: count }, (_, i) => {
    const id = randomUUID();
    const data = Buffer.from(`file ${i}`);
    s3.objects.set(id, { data, type: "text/plain", modified: new Date() });
    app.db.insert(attachments).values({ id, pageId, filename: `${i}.txt`, mimeType: "text/plain", size: data.length }).run();
    return { id, name: `${i}.txt` };
  });
}

/** From now on the bucket sends the start of a file and closes the connection. */
function breakFilesOff() {
  s3.getOverride = (_key: string, res: http.ServerResponse) => {
    res.writeHead(200, { "content-type": "text/plain", "content-length": "1000" });
    res.write("the first part", () => res.destroy());
    return true;
  };
}

describe("an export while the bucket can't be reached", () => {
  it("of a database that names several files answers with an error", async () => {
    const database = (await robin.post("/api/databases", { workspaceId: ws, parentId: null, title: "Ideas" })).json().database.id as string;
    const column = (await robin.post(`/api/databases/${database}/properties`, { name: "File", type: "file", config: {} })).json().property.id as string;
    const row = (await robin.post(`/api/databases/${database}/rows`, { title: "A row", values: {} })).json().row.id as string;
    app.db.update(pages).set({ props: { [column]: putFiles(row, 3) } }).where(eq(pages.id, row)).run();
    const url = `/api/databases/${database}/export?format=whispmind`;
    expect((await robin.get(url)).statusCode).toBe(200);

    await s3.close();
    const res = await robin.get(url);
    expect(res.statusCode).toBe(500);
    expect(res.json().error).toBe("internal");
    await expectStillServing();
  });

  it("of a page with a file breaks off", async () => {
    const page = await robin.createPage(ws, "Ideas");
    putFiles(page, 2);
    const url = `/api/pages/${page}/export`;
    expect((await robin.get(url)).statusCode).toBe(200);

    await s3.close();
    // The zip has begun by the time a file is asked for: the answer is cut short, never a zip that looks whole.
    await expect(robin.get(url)).rejects.toThrow();
    await expectStillServing();
  });

  it("of a page breaks off when a file stops half-way", async () => {
    const page = await robin.createPage(ws, "Ideas");
    putFiles(page, 2);
    breakFilesOff();
    await expect(robin.get(`/api/pages/${page}/export`)).rejects.toThrow();
    await expectStillServing();
  });
});

describe("a file of a bucket brought to the disk", () => {
  it("fails on its own when it stops half-way", async () => {
    const [file] = putFiles(await robin.createPage(ws, "Ideas"), 1);
    const store = fileStore(app.config.dataDir);
    expect(await store.withLocalFile(file!.id, (local) => fs.promises.readFile(local, "utf8"))).toBe("file 0");
    expect(await store.withLocalFile(randomUUID(), async () => "never read")).toBeNull();
    breakFilesOff();
    // The connection may close before or after the file on the disk is ready for what comes: tried often enough to see both.
    for (let i = 0; i < 50; i++) await expect(store.withLocalFile(file!.id, async () => "never read")).rejects.toThrow();
    await expectStillServing();
  });
});

describe("an e-mail sent in the background", () => {
  it("leaves nothing unhandled when the database can't be read", async () => {
    const id = await robin.id();
    const warn = vi.spyOn(app.log, "warn").mockImplementation(() => {});
    vi.spyOn(app.db, "select").mockImplementationOnce(() => {
      throw new Error("disk I/O error");
    });
    app.mailer.notifyLater(id, "reminders", { title: "Ideas", body: "", url: "/" });
    await expectStillServing();
    expect(warn).toHaveBeenCalledTimes(1);
    await app.mailer.idle();
  });
});

/** The database as a full disk or a locked file leaves it: the next calls of one method fail. */
function breakable(db: Db) {
  let method = "";
  let left = 0;
  const proxy = new Proxy(db, {
    get(target, prop) {
      if (prop === method && left > 0)
        return () => {
          left--;
          throw new Error("disk I/O error");
        };
      const value: unknown = Reflect.get(target, prop);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return {
    db: proxy,
    fail: (what: "select" | "update", times = 1) => {
      method = what;
      left = times;
    },
    /** Failures still to come. */
    left: () => left,
  };
}

// A timer starts its work with nothing waiting for it: a failure is logged, and the next tick tries again.
describe("a timer whose work fails", () => {
  /** Intervals created from here on fire when the test says so; everything else goes on as usual. */
  const holdIntervals = () => vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const until = (check: () => void) => vi.waitFor(check, { timeout: 30_000 });

  it("that reads attached files is logged, and the next tick reads them", async () => {
    const page = await robin.createPage(ws, "Ideas");
    app.extractor.stop();
    const [file] = putFiles(page, 1);
    const status = () => app.db.select().from(attachments).where(eq(attachments.id, file!.id)).get()!.textStatus;
    holdIntervals();
    const broken = breakable(app.db);
    const warn = vi.fn();
    const extractor = createExtractor(broken.db, app.config.dataDir, { warn });
    try {
      broken.fail("select");
      await vi.advanceTimersByTimeAsync(60_000);
      await until(() => expect(broken.left()).toBe(0));
      await expectStillServing();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(status()).toBe("pending");

      await vi.advanceTimersByTimeAsync(60_000);
      await until(() => expect(status()).toBe("done"));
    } finally {
      extractor.stop();
    }
  });

  it("that reads attached files, asked for again while it ran, is logged both times", async () => {
    app.extractor.stop();
    holdIntervals();
    const broken = breakable(app.db);
    const warn = vi.fn();
    const extractor = createExtractor(broken.db, app.config.dataDir, { warn });
    try {
      broken.fail("select", 2);
      extractor.wake();
      extractor.wake();
      await until(() => expect(broken.left()).toBe(0));
      await expectStillServing();
      expect(warn).toHaveBeenCalledTimes(2);
    } finally {
      extractor.stop();
    }
  });

  it("that sends reminders is logged, and the next tick sends them", async () => {
    const page = await robin.createPage(ws, "Ideas");
    const userId = await robin.id();
    app.notifier.stop();
    app.db.insert(pushSubscriptions).values({ endpoint: "https://push.example.com/alex", userId, p256dh: "key", auth: "auth" }).run();
    app.db
      .insert(reminders)
      .values({ id: randomUUID(), pageId: page, mentionId: "custom:1", userId, source: "custom", date: "2026-01-01", remindAt: new Date(Date.now() - 60_000), text: "Call Alex" })
      .run();
    holdIntervals();
    const broken = breakable(app.db);
    const warn = vi.fn();
    const send = vi.fn(async () => {});
    const notifier = createNotifier(broken.db, { dataDir: app.config.dataDir, appUrl: app.config.appUrl, log: { warn }, send });
    try {
      broken.fail("select");
      await vi.advanceTimersByTimeAsync(30_000);
      await until(() => expect(broken.left()).toBe(0));
      await expectStillServing();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(send).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(30_000);
      await until(() => expect(send).toHaveBeenCalledTimes(1));
    } finally {
      notifier.stop();
    }
  });

  it("that clears away what has run out is logged and leaves out none of the others, and the next hour clears that too", async () => {
    const userId = await robin.id();
    const page = await robin.createPage(ws, "Ideas");
    const database = (await robin.post("/api/databases", { workspaceId: ws, parentId: null, title: "Tasks" })).json().database.id as string;
    const over = new Date("2020-01-01");
    const tables = { sessions, database_views: databaseViews, audit_events: auditEvents, upload_tickets: uploadTickets, download_tickets: downloadTickets };
    const counts = () => Object.fromEntries(Object.entries(tables).map(([name, table]) => [name, app.db.select().from(table).all().length]));
    /** Something in each table whose time is over. */
    const fill = () => {
      const ticket = () => ({ id: randomUUID(), secretHash: randomUUID(), userId, expiresAt: over });
      app.db.insert(sessions).values({ tokenHash: randomUUID(), userId, expiresAt: over }).run();
      app.db.insert(databaseViews).values({ id: randomUUID(), databaseId: database, name: "Linked", ownerPageId: page, ownerBlockId: "block", orphanedAt: over.getTime() }).run();
      app.db.insert(auditEvents).values({ id: randomUUID(), action: "auth.login", createdAt: over }).run();
      app.db.insert(uploadTickets).values({ ...ticket(), pageId: page, maxBytes: 1 }).run();
      app.db.insert(downloadTickets).values({ ...ticket(), databaseId: database }).run();
    };
    const kept = counts();
    fill();
    holdIntervals();
    const warn = vi.fn();
    const timer = startCleanUps(app.db, { warn });
    try {
      // Once at the start, then every hour.
      expect(counts()).toEqual(kept);
      for (const broken of Object.keys(tables)) {
        fill();
        warn.mockClear();
        app.db.$client.exec(`CREATE TEMP TRIGGER broken BEFORE DELETE ON main.${broken} BEGIN SELECT RAISE(ABORT, 'disk I/O error'); END`);
        await vi.advanceTimersByTimeAsync(3_600_000);
        await expectStillServing();
        expect(counts(), broken).toEqual({ ...kept, [broken]: kept[broken]! + 1 });
        expect(warn).toHaveBeenCalledTimes(1);

        app.db.$client.exec("DROP TRIGGER broken");
        await vi.advanceTimersByTimeAsync(3_600_000);
        expect(counts(), broken).toEqual(kept);
        expect(warn).toHaveBeenCalledTimes(1);
      }
    } finally {
      clearInterval(timer);
    }
  });

  it("that tells open tabs what changed is logged, and the next change tells them that too", async () => {
    const userId = await robin.id();
    const team = (await robin.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    await settle();
    const warn = vi.spyOn(app.log, "warn").mockImplementation(() => {});
    const got: unknown[] = [];
    const end = vi.fn();
    const res = { write: (chunk: string) => void got.push(JSON.parse(chunk.replace(/^data: /, ""))), end };
    app.liveEvents.connect(userId, res as unknown as http.ServerResponse);

    // Whom a change concerns is read once the burst it came in is over.
    const sqlite = app.db.$client;
    const prepare = sqlite.prepare.bind(sqlite);
    let failures = 1;
    vi.spyOn(sqlite, "prepare").mockImplementation(((source: string) => {
      if (failures > 0 && source.includes("FROM effective_workspace_members")) {
        failures--;
        throw new Error("disk I/O error");
      }
      return prepare(source);
    }) as typeof sqlite.prepare);
    // Written directly: a request reads the same table.
    const addPage = (workspaceId: string) => app.db.insert(pages).values({ id: randomUUID(), workspaceId, title: "Ideas", position: 0 }).run();
    addPage(team);
    await until(() => expect(failures).toBe(0));
    await expectStillServing();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(got).toEqual([]);

    addPage(ws);
    await until(() => expect(got).toHaveLength(2));
    expect(got).toEqual(expect.arrayContaining([team, ws].map((workspaceId) => ({ type: "pages", workspaceId }))));
    expect(warn).toHaveBeenCalledTimes(1);
    expect(end).not.toHaveBeenCalled();
  });

  /** A space linked with a server that doesn't answer, and the sync of the desktop app over a database that can break. */
  async function linkedSpace() {
    app.db
      .insert(syncLinks)
      .values({
        workspaceId: ws,
        serverUrl: "http://notes.example.com",
        clientId: "client",
        accessToken: "access",
        refreshToken: "refresh",
        accessExpiresAt: new Date(Date.now() + 3600_000),
        peerId: randomUUID(),
        userId: await robin.id(),
      })
      .run();
    // A change made here and not sent yet, which the check every few seconds looks for.
    await robin.createPage(ws, "Ideas");
    holdIntervals();
    const broken = breakable(app.db);
    const warn = vi.fn();
    const fetch = vi.fn<typeof globalThis.fetch>(async () => {
      throw new Error("offline");
    });
    const sync = createDesktopSync({ db: broken.db, collab: app.collab, config: app.config, fetch, log: { warn } });
    sync.startTimers();
    const lastError = () => app.db.select().from(syncLinks).get()!.lastError;
    return { sync, broken, warn, fetch, lastError };
  }

  // Every 4 seconds the changes made here are looked for, every 20 seconds every linked space is synced.
  for (const [timer, after] of [
    ["local changes", 4_000],
    ["every linked space", 20_000],
  ] as const) {
    it(`that syncs ${timer} is logged when the links can't be read, and the next tick syncs`, async () => {
      const { sync, broken, warn, fetch, lastError } = await linkedSpace();
      try {
        // Only the tick under test fails.
        await vi.advanceTimersByTimeAsync(after - 4_000);
        await until(() => expect(sync.status()[0]!.syncing).toBe(false));
        warn.mockClear();
        fetch.mockClear();
        const failures = after === 4_000 ? 1 : 2;
        broken.fail("select", failures);
        await vi.advanceTimersByTimeAsync(4_000);
        await expectStillServing();
        expect(broken.left()).toBe(0);
        expect(warn).toHaveBeenCalledTimes(failures);
        expect(fetch).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(after);
        await until(() => expect(fetch).toHaveBeenCalled());
        await until(() => expect(lastError()).toBe("unreachable"));
      } finally {
        sync.stop();
      }
    });
  }

  it("that syncs a space is logged when nothing can be written, and the next tick syncs", async () => {
    const { sync, broken, warn, lastError } = await linkedSpace();
    try {
      // The round fails to reach the server, then fails to note it.
      broken.fail("update", Infinity);
      await vi.advanceTimersByTimeAsync(4_000);
      await expectStillServing();
      expect(warn).toHaveBeenCalledTimes(1);
      // The fifth check for local changes, and the first round of every space.
      await vi.advanceTimersByTimeAsync(16_000);
      await expectStillServing();
      expect(warn.mock.calls.length).toBeGreaterThan(2);
      expect(lastError()).toBeNull();

      broken.fail("update", 0);
      await vi.advanceTimersByTimeAsync(4_000);
      await until(() => expect(lastError()).toBe("unreachable"));
    } finally {
      sync.stop();
    }
  });
});
