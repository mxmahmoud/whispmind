import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { afterEach, expect, it } from "vitest";
import { applyMigrations } from "../src/db/index.js";

const migrations = fileURLToPath(new URL("../migrations/", import.meta.url));
const TAG = "0088_former_column_names";

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
});

/** A database that ran every migration before 0088, with foreign keys on, as the server opens it, and one column in it. */
function databaseBefore(): Database.Database {
  const previous = fs.mkdtempSync(path.join(os.tmpdir(), "migration-0088-"));
  cleanup.push(() => fs.rmSync(previous, { recursive: true, force: true }));
  fs.cpSync(migrations, previous, { recursive: true });
  const journalPath = path.join(previous, "meta", "_journal.json");
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
  journal.entries = journal.entries.slice(
    0,
    journal.entries.findIndex((entry: { tag: string }) => entry.tag === TAG),
  );
  fs.writeFileSync(journalPath, JSON.stringify(journal));
  const sqlite = new Database(":memory:");
  cleanup.push(() => sqlite.close());
  sqlite.pragma("foreign_keys = ON");
  applyMigrations(drizzle(sqlite), previous);
  sqlite.exec(`
    INSERT INTO users (id, email, name, password_hash) VALUES ('u', 'alex@example.test', 'Alex', 'x');
    INSERT INTO workspaces (id, name, kind, created_by) VALUES ('w', 'Ideas', 'shared', 'u');
    INSERT INTO pages (id, workspace_id, kind, title, created_by) VALUES ('d', 'w', 'database', 'Orders', 'u');
    INSERT INTO database_properties (id, database_id, name, type) VALUES ('p', 'd', 'Amount', 'number');
  `);
  return sqlite;
}

it("adds an empty list of names, and leaves the columns as they were", () => {
  const sqlite = databaseBefore();
  const columns = () => sqlite.prepare("SELECT * FROM database_properties").all();
  const before = columns();
  applyMigrations(drizzle(sqlite), migrations);
  expect(columns()).toEqual(before);
  expect(sqlite.prepare("SELECT * FROM former_column_names").all()).toEqual([]);
  expect(sqlite.pragma("foreign_key_check")).toEqual([]);
  // Run again, nothing happens.
  applyMigrations(drizzle(sqlite), migrations);
});

it("forgets the names with their column", () => {
  const sqlite = databaseBefore();
  applyMigrations(drizzle(sqlite), migrations);
  sqlite.exec("INSERT INTO former_column_names (property_id, name, renamed_at) VALUES ('p', 'Sum', 1), ('p', 'Total', 2)");
  expect(() => sqlite.exec("INSERT INTO former_column_names (property_id, name, renamed_at) VALUES ('p', 'Sum', 3)")).toThrow(/UNIQUE/);
  sqlite.exec("DELETE FROM pages WHERE id = 'd'");
  expect(sqlite.prepare("SELECT * FROM former_column_names").all()).toEqual([]);
});
