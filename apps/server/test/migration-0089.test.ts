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

/** A database that ran every migration before 0089, with foreign keys on, as the server opens it: two people, one disabled, signed in with notifications. */
function databaseBefore(): Database.Database {
  const previous = fs.mkdtempSync(path.join(os.tmpdir(), "migration-0089-"));
  cleanup.push(() => fs.rmSync(previous, { recursive: true, force: true }));
  fs.cpSync(migrations, previous, { recursive: true });
  const journalPath = path.join(previous, "meta", "_journal.json");
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
  journal.entries = journal.entries.slice(0, journal.entries.findIndex((entry: { tag: string }) => entry.tag === "0089_devices"));
  fs.writeFileSync(journalPath, JSON.stringify(journal));
  const sqlite = new Database(":memory:");
  cleanup.push(() => sqlite.close());
  sqlite.pragma("foreign_keys = ON");
  applyMigrations(drizzle(sqlite), previous);
  sqlite.exec(`
    INSERT INTO users (id, email, name, password_hash, disabled) VALUES ('u', 'alex@example.test', 'Alex', 'x', 0), ('gone', 'sam@example.test', 'Sam', 'x', 1);
    INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES ('h', 'u', 2, 1);
    INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, created_at) VALUES ('https://a', 'u', 'p', 's', 1), ('https://b', 'gone', 'p', 's', 1);
  `);
  return sqlite;
}
const rows = (sqlite: Database.Database, table: string) => sqlite.prepare(`SELECT * FROM ${table}`).all();

it("keeps sign-ins and notifications as they are, with nothing known of their devices, but not those of disabled accounts", () => {
  const sqlite = databaseBefore();
  applyMigrations(drizzle(sqlite), migrations);
  expect(rows(sqlite, "sessions")).toEqual([{ token_hash: "h", user_id: "u", expires_at: 2, created_at: 1, device: null, last_opened_at: null }]);
  expect(rows(sqlite, "push_subscriptions")).toEqual([{ endpoint: "https://a", user_id: "u", p256dh: "p", auth: "s", created_at: 1, session_hash: null }]);
  expect(sqlite.pragma("foreign_key_check")).toEqual([]);
  // Run again, nothing happens.
  applyMigrations(drizzle(sqlite), migrations);
});

it("lets version 6.3.0 go on with the database: its statements name none of the new columns", () => {
  const sqlite = databaseBefore();
  applyMigrations(drizzle(sqlite), migrations);
  sqlite.exec(`
    INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES ('new', 'u', 3, 2);
    INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth) VALUES ('https://c', 'u', 'p', 's');
    UPDATE push_subscriptions SET session_hash = 'h' WHERE endpoint = 'https://a';
    DELETE FROM sessions WHERE token_hash = 'h';
  `);
  // What belonged to the sign-in that went stays, as it did there.
  expect(sqlite.prepare("SELECT endpoint, session_hash FROM push_subscriptions ORDER BY endpoint").all()).toEqual([
    { endpoint: "https://a", session_hash: null },
    { endpoint: "https://c", session_hash: null },
  ]);
});
