import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { afterEach, expect, it } from "vitest";
import { applyMigrations } from "../src/db/index.js";

const migrations = fileURLToPath(new URL("../migrations/", import.meta.url));
const TAG = "0084_public_form_approved";

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
});

/** A database that ran every migration before 0084, with foreign keys on, as the server opens it, and one public form in it. */
function databaseBefore(): Database.Database {
  const previous = fs.mkdtempSync(path.join(os.tmpdir(), "migration-0084-"));
  cleanup.push(() => fs.rmSync(previous, { recursive: true, force: true }));
  fs.cpSync(migrations, previous, { recursive: true });
  const journalPath = path.join(previous, "meta", "_journal.json");
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
  const index = journal.entries.findIndex((entry: { tag: string }) => entry.tag === TAG);
  expect(journal.entries[index - 1].tag).toBe("0083_undo_ai_changes");
  journal.entries = journal.entries.slice(0, index);
  fs.writeFileSync(journalPath, JSON.stringify(journal));
  const sqlite = new Database(":memory:");
  cleanup.push(() => sqlite.close());
  sqlite.pragma("foreign_keys = ON");
  applyMigrations(drizzle(sqlite), previous);
  sqlite.exec(`
    INSERT INTO users (id, email, name, password_hash) VALUES ('u', 'alex@example.test', 'Alex', 'x');
    INSERT INTO workspaces (id, name, kind, created_by) VALUES ('w', 'Ideas', 'shared', 'u');
    INSERT INTO pages (id, workspace_id, title, created_by) VALUES ('p', 'w', 'Form', 'u');
    INSERT INTO public_forms (token, page_id, block_id, user_id, password_hash) VALUES ('t', 'p', 'b', 'u', 'y');
  `);
  return sqlite;
}
const forms = (sqlite: Database.Database) => sqlite.prepare("SELECT * FROM public_forms").all() as object[];

it("leaves the links there are as they were, with nothing approved yet", () => {
  const sqlite = databaseBefore();
  const before = forms(sqlite);
  applyMigrations(drizzle(sqlite), migrations);
  expect(forms(sqlite)).toEqual(before.map((row) => ({ ...row, approved: null })));
  expect(sqlite.pragma("foreign_key_check")).toEqual([]);
  // Run again, nothing happens.
  applyMigrations(drizzle(sqlite), migrations);
});

it("gives the column also to a data folder in which the original's 6.3.0 left its fingerprints", () => {
  const sqlite = databaseBefore();
  sqlite.exec("ALTER TABLE `public_forms` ADD `config_hash` text; UPDATE public_forms SET config_hash = 'z';");
  sqlite.prepare(`INSERT INTO "__drizzle_migrations" ("hash", "created_at") VALUES (?, ?)`).run("the hash of its file", 1798050000001);
  applyMigrations(drizzle(sqlite), migrations);
  expect(forms(sqlite)).toMatchObject([{ token: "t", config_hash: "z", approved: null }]);
});
