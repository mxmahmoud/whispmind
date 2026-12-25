import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isSynced } from "../src/ai-outside.js";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDb } from "../src/db/index.js";
import { outsidePages } from "../src/db/schema.js";
import { setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let dataDir: string;
/** The databases by their titles. */
let ids: Record<string, string>;

/** Starts the server on the folder, as it does after an update. */
const start = async () =>
  (app = await buildApp({
    db: openDb(path.join(dataDir, "kept.db")),
    config: loadConfig({ APP_SECRET: "test-secret-0123456789", APP_URL: "http://localhost:3000", DATA_DIR: dataDir, DEMO_PAGE: "false", UPDATE_CHECK: "false" }),
  }));

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-test-"));
  await start();
  const alice = await setupAdmin(app);
  const workspaceId = await alice.personalWorkspace();
  ids = {};
  for (const title of ["trips", "chores", "matches", "recipes"]) {
    ids[title] = (await alice.post("/api/databases", { workspaceId, parentId: null, title })).json().database.id;
  }
  await app.close();
});
afterEach(async () => {
  await app.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

/** What the calendar plugins of an earlier version left in their folders: they are off, and say nothing themselves. */
function left(plugin: string, syncs: string) {
  const folder = path.join(dataDir, "plugin-data", plugin);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, "syncs.json"), syncs);
}
const synced = () => Object.keys(ids).filter((title) => isSynced(app.db, ids[title]!));

describe("calendars that a plugin followed before it was turned off", () => {
  it("counts the rows of their databases as text from outside from the first start on", async () => {
    left("caldav", JSON.stringify({ a: { id: "a", kind: "feed", databaseId: ids.trips }, b: { id: "b", databaseId: ids.chores } }));
    left("google_calendar", JSON.stringify({ c: { id: "c", databaseId: ids.matches } }));
    await start();
    expect(synced()).toEqual(["trips", "chores", "matches"]);
  });

  it("starts all the same with a file that can't be read, with a database that is gone, and with none", async () => {
    await start();
    expect(synced()).toEqual([]);
    await app.close();
    left("caldav", '{"a":');
    left("google_calendar", JSON.stringify({ c: null, d: { databaseId: 3 }, e: { databaseId: ids.matches }, f: { databaseId: "gone" } }));
    await start();
    expect(synced()).toEqual(["matches"]);
    expect(app.db.select({ id: outsidePages.pageId }).from(outsidePages).all()).toEqual([{ id: ids.matches }]);
  });
});
