import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { SWEEP_FIRST_DELAY, SWEEP_INTERVAL } from "../src/attachment-uses.js";
import { cleanOrphanFiles } from "../src/attachments.js";
import { startFileSweeps } from "../src/clean-ups.js";
import { attachments, attachmentUnused } from "../src/db/schema.js";
import { fileStore, uploadsDir } from "../src/files.js";
import { AHEAD_KEPT_MS } from "../src/files-ahead.js";
import { makeApp, setupAdmin } from "./helpers.js";

// The clearing of stored files that a running server starts by itself (index.ts): it goes on past a file that can't be removed,
// and says so in the log. The hourly clean-ups of the database are in unhandled-failures.test.ts.

let app: FastifyInstance;
let pageId: string;

beforeEach(async () => {
  app = await makeApp();
  const robin = await setupAdmin(app);
  pageId = await robin.createPage(await robin.personalWorkspace(), "Ideas");
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await app.close();
});

/** Stores a file, last written so long ago. */
async function store(name: string, age = 0) {
  await fileStore(app.config.dataDir).putBuffer(name, Buffer.from("x"));
  const then = new Date(Date.now() - age);
  fs.utimesSync(path.join(uploadsDir(app.config.dataDir), name), then, then);
  return name;
}
/** A file sent ahead of a sync push, under a name as files-ahead.ts makes them. */
const storeAhead = (age: number) => store(`ahead-${randomUUID().replaceAll("-", "")}`, age);
const LATE = AHEAD_KEPT_MS + 60_000;

/** The names of all stored files. */
async function files(): Promise<string[]> {
  const names: string[] = [];
  for await (const f of fileStore(app.config.dataDir).list()) names.push(f.id);
  return names.sort();
}

/** From now on the removal of the third file asked for fails, each time that file is asked for again. Returns its name then. */
function breakThirdRemoval() {
  const real = fileStore(app.config.dataDir);
  const remove = real.remove.bind(real);
  const asked: string[] = [];
  const removing = vi.spyOn(real, "remove").mockImplementation(async (name) => {
    if (!asked.includes(name)) asked.push(name);
    if (name === asked[2]) throw new Error("operation not permitted");
    await remove(name);
  });
  return { stuck: () => asked[2]!, repair: () => removing.mockImplementation(remove) };
}

describe("the pass over the attached files", () => {
  /** Starts it, with a clock that the test moves on. */
  function start() {
    const warn = vi.spyOn(app.log, "warn").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    startFileSweeps(app);
    return warn;
  }
  const until = (check: () => unknown) => vi.waitFor(check, { timeout: 20_000 });

  it("clears the files that no sync push came for a minute after the start, then every 6 hours", async () => {
    const [late, waiting] = [await storeAhead(LATE), await storeAhead(AHEAD_KEPT_MS - 3_600_000)];
    // An attachment that nothing shows: the same pass notes it, and deletes it once it was so for 7 days.
    const unused = randomUUID();
    app.db.insert(attachments).values({ id: unused, pageId, filename: "a.txt", mimeType: "text/plain", size: 1, createdAt: new Date(0) }).run();
    await store(unused);
    const warn = start();
    await vi.advanceTimersByTimeAsync(SWEEP_FIRST_DELAY - 1);
    expect(await files()).toContain(late);
    await vi.advanceTimersByTimeAsync(1);
    await until(async () => expect(await files()).toEqual([waiting, unused].sort()));
    await until(() => expect(app.db.select().from(attachmentUnused).all()).toMatchObject([{ attachmentId: unused }]));

    const next = await storeAhead(LATE);
    await vi.advanceTimersByTimeAsync(SWEEP_INTERVAL);
    await until(async () => expect(await files()).toEqual([waiting, unused].sort()));
    expect(next).not.toBe(late);
    expect(warn).not.toHaveBeenCalled();
  });

  it("goes on past a file that can't be removed, logs it once, and the next pass tries it again", async () => {
    for (let i = 0; i < 10; i++) await storeAhead(LATE);
    const { stuck, repair } = breakThirdRemoval();
    const warn = start();
    await vi.advanceTimersByTimeAsync(SWEEP_FIRST_DELAY);
    await until(() => expect(warn).toHaveBeenCalled());
    expect(await files()).toEqual([stuck()]);
    expect(warn).toHaveBeenCalledTimes(1);
    const [{ err }] = warn.mock.calls[0] as unknown as [{ err: Error }];
    expect(err.message).toContain("1 of 10");
    expect(err.cause).toMatchObject({ message: "operation not permitted" });

    repair();
    await vi.advanceTimersByTimeAsync(SWEEP_INTERVAL);
    await until(async () => expect(await files()).toEqual([]));
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("that can't read the files is logged, and the next one clears them", async () => {
    await storeAhead(LATE);
    vi.spyOn(fileStore(app.config.dataDir), "list").mockImplementationOnce(() => {
      throw new Error("input/output error");
    });
    const warn = start();
    await vi.advanceTimersByTimeAsync(SWEEP_FIRST_DELAY);
    await until(() => expect(warn).toHaveBeenCalledTimes(1));
    expect(await files()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(SWEEP_INTERVAL);
    await until(async () => expect(await files()).toEqual([]));
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("the removal of files without an attachment", () => {
  it("goes on past one that can't be removed, and fails in the end with how many", async () => {
    const kept = randomUUID();
    app.db.insert(attachments).values({ id: kept, pageId, filename: "a.txt", mimeType: "text/plain", size: 1 }).run();
    for (const name of [kept, ...Array.from({ length: 10 }, () => randomUUID())]) await store(name);
    const { stuck, repair } = breakThirdRemoval();
    const clean = () => cleanOrphanFiles(app.db, app.config.dataDir);
    const failed = await clean().then(() => null, (err: Error) => err);
    expect(await files()).toEqual([kept, stuck()].sort());
    expect(failed?.message).toContain("1 of 10");
    expect(failed?.cause).toMatchObject({ message: "operation not permitted" });

    repair();
    expect(await clean()).toBe(1);
    expect(await files()).toEqual([kept]);
  });
});
