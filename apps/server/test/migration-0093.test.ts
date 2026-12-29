import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { afterEach, expect, it } from "vitest";
import { applyMigrations } from "../src/db/index.js";

const migrations = fileURLToPath(new URL("../migrations/", import.meta.url));

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
});

/** A database that ran every migration before 0093, with foreign keys on, as the server opens it: a finished run with a step. */
function databaseBefore(): Database.Database {
  const previous = fs.mkdtempSync(path.join(os.tmpdir(), "migration-0093-"));
  cleanup.push(() => fs.rmSync(previous, { recursive: true, force: true }));
  fs.cpSync(migrations, previous, { recursive: true });
  const journalPath = path.join(previous, "meta", "_journal.json");
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
  journal.entries = journal.entries.slice(0, journal.entries.findIndex((entry: { tag: string }) => entry.tag === "0093_ai_run_tokens"));
  fs.writeFileSync(journalPath, JSON.stringify(journal));
  const sqlite = new Database(":memory:");
  cleanup.push(() => sqlite.close());
  sqlite.pragma("foreign_keys = ON");
  applyMigrations(drizzle(sqlite), previous);
  sqlite.exec(`
    INSERT INTO users (id, email, name, password_hash) VALUES ('u', 'alex@example.test', 'Alex', 'x');
    INSERT INTO ai_runs (id, user_id, origin, origin_id, recipe, input, status, calls, chars_in, chars_out) VALUES ('r', 'u', 'automation', 'a', 'task', '{}', 'done', 3, 900, 80);
    INSERT INTO ai_run_steps (id, run_id, seq, kind, status) VALUES ('s', 'r', 0, 'plan', 'done');
  `);
  return sqlite;
}

it("keeps the runs there are, with no count of their tokens", () => {
  const sqlite = databaseBefore();
  applyMigrations(drizzle(sqlite), migrations);
  expect(sqlite.prepare("SELECT id, status, calls, chars_in, chars_out, tokens_in, tokens_out FROM ai_runs").all()).toEqual([
    { id: "r", status: "done", calls: 3, chars_in: 900, chars_out: 80, tokens_in: null, tokens_out: null },
  ]);
  expect(sqlite.prepare("SELECT run_id FROM ai_run_steps").pluck().all()).toEqual(["r"]);
  expect(sqlite.pragma("foreign_key_check")).toEqual([]);
  // Run again, nothing happens.
  applyMigrations(drizzle(sqlite), migrations);
});

it("lets the version before go on with the database: its statements name none of the new columns", () => {
  const sqlite = databaseBefore();
  applyMigrations(drizzle(sqlite), migrations);
  sqlite.exec(`
    INSERT INTO ai_runs (id, user_id, origin, origin_id, recipe, input) VALUES ('new', 'u', 'automation', 'a', 'task', '{}');
    UPDATE ai_runs SET chars_in = chars_in + 5 WHERE id = 'new';
    DELETE FROM ai_runs WHERE id = 'r';
  `);
  expect(sqlite.prepare("SELECT id, chars_in, tokens_in FROM ai_runs").all()).toEqual([{ id: "new", chars_in: 5, tokens_in: null }]);
});
