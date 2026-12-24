import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { afterEach, expect, it } from "vitest";
import { applyMigrations } from "../src/db/index.js";

const migrations = fileURLToPath(new URL("../migrations/", import.meta.url));
const TAG = "0083_undo_ai_changes";

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
});

/** A database that ran every migration before 0083, with foreign keys on, as the server opens it. */
function databaseBefore(): Database.Database {
  const previous = fs.mkdtempSync(path.join(os.tmpdir(), "migration-0083-"));
  cleanup.push(() => fs.rmSync(previous, { recursive: true, force: true }));
  fs.cpSync(migrations, previous, { recursive: true });
  const journalPath = path.join(previous, "meta", "_journal.json");
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
  const index = journal.entries.findIndex((entry: { tag: string }) => entry.tag === TAG);
  expect(journal.entries[index - 1].tag).toBe("0082_compact_pages");
  journal.entries = journal.entries.slice(0, index);
  fs.writeFileSync(journalPath, JSON.stringify(journal));
  const sqlite = new Database(":memory:");
  cleanup.push(() => sqlite.close());
  sqlite.pragma("foreign_keys = ON");
  applyMigrations(drizzle(sqlite), previous);
  return sqlite;
}

it("adds what an applied change is undone with, and leaves everybody asked before a change is made", () => {
  const sqlite = databaseBefore();
  sqlite.exec(`
    INSERT INTO users (id, email, name, password_hash) VALUES ('u', 'alex@example.test', 'Alex', 'x');
    INSERT INTO ai_runs (id, user_id, origin, origin_id, recipe, input, status) VALUES ('r', 'u', 'chat', 'c', 'answer', '{}', 'done');
    INSERT INTO ai_run_proposals (id, run_id, seq, tool, arguments, status, applied_ref) VALUES ('p', 'r', 0, 'create_page', '{"title":"Beds"}', 'applied', 'page');
  `);
  const before = sqlite.prepare("SELECT * FROM ai_run_proposals").all();
  applyMigrations(drizzle(sqlite), migrations);
  // Applied before this version, a change can't be undone: nothing of it was kept.
  expect(sqlite.prepare("SELECT * FROM ai_run_proposals").all()).toEqual(before.map((row) => ({ ...(row as object), undo: null })));
  expect(sqlite.prepare("SELECT id, apply_ai_changes AS applies FROM users").all()).toEqual([{ id: "u", applies: 0 }]);
  expect(sqlite.pragma("foreign_key_check")).toEqual([]);
  // Run again, nothing happens.
  applyMigrations(drizzle(sqlite), migrations);
});
