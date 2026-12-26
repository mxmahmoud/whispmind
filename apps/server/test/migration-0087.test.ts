import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { afterEach, expect, it } from "vitest";
import { applyMigrations } from "../src/db/index.js";

const migrations = fileURLToPath(new URL("../migrations/", import.meta.url));
const TAG = "0087_about_me_and_ratings";

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
});

/** A database that ran every migration before 0087, with foreign keys on, as the server opens it, and a row with a rating in it. */
function databaseBefore(): Database.Database {
  const previous = fs.mkdtempSync(path.join(os.tmpdir(), "migration-0087-"));
  cleanup.push(() => fs.rmSync(previous, { recursive: true, force: true }));
  fs.cpSync(migrations, previous, { recursive: true });
  const journalPath = path.join(previous, "meta", "_journal.json");
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
  const index = journal.entries.findIndex((entry: { tag: string }) => entry.tag === TAG);
  expect(index).toBeGreaterThan(0);
  journal.entries = journal.entries.slice(0, index);
  fs.writeFileSync(journalPath, JSON.stringify(journal));
  const sqlite = new Database(":memory:");
  cleanup.push(() => sqlite.close());
  sqlite.pragma("foreign_keys = ON");
  applyMigrations(drizzle(sqlite), previous);
  sqlite.exec(`
    INSERT INTO users (id, email, name, password_hash) VALUES ('u', 'alex@example.test', 'Alex', 'x');
    INSERT INTO workspaces (id, name, kind, created_by) VALUES ('w', 'Ideas', 'shared', 'u');
    INSERT INTO pages (id, workspace_id, kind, title, created_by) VALUES ('d', 'w', 'database', 'Ideas', 'u');
    INSERT INTO pages (id, workspace_id, parent_id, kind, title, created_by, props) VALUES ('r', 'w', 'd', 'row', 'Jazz', 'u', '{"n":80}');
    INSERT INTO database_properties (id, database_id, name, type) VALUES ('n', 'd', 'Rating', 'number');
  `);
  return sqlite;
}

it("adds two empty tables and leaves what is there as it was", () => {
  const sqlite = databaseBefore();
  const pages = sqlite.prepare("SELECT * FROM pages").all();
  applyMigrations(drizzle(sqlite), migrations);
  expect(sqlite.prepare("SELECT * FROM pages").all()).toEqual(pages);
  for (const table of ["about_me", "rated_cells"]) expect(sqlite.prepare(`SELECT * FROM ${table}`).all()).toEqual([]);
  expect(sqlite.pragma("foreign_key_check")).toEqual([]);
  // Run again, nothing happens.
  applyMigrations(drizzle(sqlite), migrations);
});

it("lets a text go with its account, and a note with its row or its column", () => {
  const sqlite = databaseBefore();
  applyMigrations(drizzle(sqlite), migrations);
  const note = () => sqlite.exec("INSERT OR REPLACE INTO rated_cells (row_id, property_id, value) VALUES ('r', 'n', '80')");
  const notes = () => sqlite.prepare("SELECT * FROM rated_cells").all();
  note();
  sqlite.exec("DELETE FROM database_properties WHERE id = 'n'");
  expect(notes()).toEqual([]);
  sqlite.exec("INSERT INTO database_properties (id, database_id, name, type) VALUES ('n', 'd', 'Rating', 'number')");
  note();
  sqlite.exec("DELETE FROM pages WHERE id = 'r'");
  expect(notes()).toEqual([]);
  sqlite.exec("INSERT INTO users (id, email, name, password_hash) VALUES ('v', 'kim@example.test', 'Kim', 'x'); INSERT INTO about_me VALUES ('v', 'Likes jazz.', 1)");
  sqlite.exec("DELETE FROM users WHERE id = 'v'");
  expect(sqlite.prepare("SELECT * FROM about_me").all()).toEqual([]);
});
