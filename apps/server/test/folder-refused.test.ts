import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { afterEach, beforeEach, expect, it } from "vitest";
import { FolderRefused, openDb } from "../src/db/index.js";
import { pages, workspaces } from "../src/db/schema.js";

/*
 * Nootion's releases from 6.3.0 on indent blocks under another one with a kind of block that this version's editor would
 * delete from the page. A data folder that holds such blocks is left as it is, and whoever starts the server is told why.
 */

let folder: string;
let file: string;
beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-folder-"));
  file = path.join(folder, "nootion.db");
});
afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const outline = { type: "doc", content: [{ type: "nestedBlock", content: [para("Parent"), para("Child")] }] };

/** A folder with these pages. `theirs`: with what their release adds to it. */
function make(contents: object[], theirs: boolean) {
  const db = openDb(file);
  db.insert(workspaces).values({ id: "space", name: "Ideas", kind: "shared" }).run();
  if (contents.length) db.insert(pages).values(contents.map((contentJson, i) => ({ id: `page-${i}`, workspaceId: "space", contentJson }))).run();
  if (theirs) db.$client.exec("ALTER TABLE public_forms ADD config_hash text");
  db.$client.close();
}
const onFile = <T>(ask: (sqlite: Database.Database) => T): T => {
  const sqlite = new Database(file);
  const answer = ask(sqlite);
  sqlite.close();
  return answer;
};

it("refuses a folder with indented blocks before it changes anything in it, and names the pages", () => {
  make([para("Plain"), outline, outline], true);
  // A migration of this version that the folder hasn't had yet: it isn't run.
  onFile((db) => db.exec("DELETE FROM __drizzle_migrations WHERE rowid = (SELECT max(rowid) FROM __drizzle_migrations)"));
  const recorded = () => onFile((db) => db.prepare("SELECT count(*) FROM __drizzle_migrations").pluck().get());
  const before = recorded();
  expect(() => openDb(file)).toThrow(FolderRefused);
  expect(() => openDb(file)).toThrow(/2 pages have blocks indented under another block \(\/page\/page-1, \/page\/page-2\)/);
  expect(recorded()).toBe(before);
});

it("opens a folder of theirs without such blocks, also when a text speaks of them, and doesn't search any other", () => {
  make([para('{"type":"nestedBlock"}')], true);
  openDb(file).$client.close();
  // Never made here: a folder without their column isn't searched.
  fs.rmSync(file);
  make([outline], false);
  openDb(file).$client.close();
});

it("says so in plain words when the server starts, without a stack trace", () => {
  make([outline], true);
  const server = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const started = spawnSync(process.execPath, ["--import", "tsx", "src/index.ts"], {
    cwd: server,
    env: { ...process.env, DATA_DIR: folder, APP_SECRET: "test-secret-0123456789", APP_URL: "http://localhost:3000", PORT: "0" },
    encoding: "utf8",
    timeout: 60_000,
  });
  expect(started.status, started.stderr).toBe(1);
  expect(started.stderr.trim()).toMatch(/^This data folder comes from Nootion 6\.3\.0 or later, and a page has blocks indented .*start Whispmind again\.$/);
}, 90_000);
