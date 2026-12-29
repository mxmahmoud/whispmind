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

/** A database that ran every migration before 0092, with foreign keys on, as the server opens it: four pages, one written again and one deleted since. */
function databaseBefore(): Database.Database {
  const previous = fs.mkdtempSync(path.join(os.tmpdir(), "migration-0092-"));
  cleanup.push(() => fs.rmSync(previous, { recursive: true, force: true }));
  fs.cpSync(migrations, previous, { recursive: true });
  const journalPath = path.join(previous, "meta", "_journal.json");
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
  journal.entries = journal.entries.slice(0, journal.entries.findIndex((entry: { tag: string }) => entry.tag === "0092_search_places"));
  fs.writeFileSync(journalPath, JSON.stringify(journal));
  const sqlite = new Database(":memory:");
  cleanup.push(() => sqlite.close());
  sqlite.pragma("foreign_keys = ON");
  applyMigrations(drizzle(sqlite), previous);
  sqlite.exec(`
    INSERT INTO workspaces (id, name, kind) VALUES ('w', 'Ideas', 'shared');
    INSERT INTO pages (id, workspace_id, title, content_text) VALUES ('gone', 'w', 'Old', 'towels'), ('pool', 'w', 'Pool', 'eight lanes'), ('list', 'w', 'Shopping', 'bread'), ('trip', 'w', 'Trip', 'lanes and hills');
    UPDATE pages SET content_text = 'milk' WHERE id = 'list';
    DELETE FROM pages WHERE id = 'gone';
  `);
  return sqlite;
}

const found = (sqlite: Database.Database, word: string) => sqlite.prepare("SELECT page_id FROM pages_fts WHERE pages_fts MATCH ? ORDER BY page_id").pluck().all(word);
/** Each page is in the index once, at the place that is written down for it, and the index holds nothing else. */
const expectInOrder = (sqlite: Database.Database) => {
  const places = sqlite.prepare("SELECT id, page_id FROM pages_fts_rows ORDER BY id").all();
  expect(sqlite.prepare("SELECT rowid AS id, page_id FROM pages_fts ORDER BY rowid").all()).toEqual(places);
  expect(sqlite.prepare("SELECT page_id FROM pages_fts_rows ORDER BY page_id").pluck().all()).toEqual(sqlite.prepare("SELECT id FROM pages ORDER BY id").pluck().all());
  // The index's own check against its texts.
  sqlite.exec("INSERT INTO pages_fts (pages_fts, rank) VALUES ('integrity-check', 1)");
};

it("keeps what the search finds, and writes down where each page stands", () => {
  const sqlite = databaseBefore();
  applyMigrations(drizzle(sqlite), migrations);
  expectInOrder(sqlite);
  expect(found(sqlite, "lanes")).toEqual(["pool", "trip"]);
  expect(found(sqlite, "milk")).toEqual(["list"]);
  // Run again, nothing happens.
  applyMigrations(drizzle(sqlite), migrations);
  expectInOrder(sqlite);
});

it("follows pages that are added, written again and deleted, those from before too", () => {
  const sqlite = databaseBefore();
  applyMigrations(drizzle(sqlite), migrations);
  sqlite.exec(`
    INSERT INTO pages (id, workspace_id, title, content_text) VALUES ('new', 'w', 'Coach', 'lanes'), ('other', 'w', 'Lockers', NULL);
    UPDATE pages SET content_text = 'butter' WHERE id IN ('list', 'new');
    UPDATE pages SET title = 'Baths', cells_text = 'Open: lanes' WHERE id = 'other';
    DELETE FROM pages WHERE id = 'pool';
  `);
  expectInOrder(sqlite);
  expect(found(sqlite, "lanes")).toEqual(["other", "trip"]);
  expect(found(sqlite, "butter")).toEqual(["list", "new"]);
  for (const word of ["milk", "eight", "Lockers"]) expect(found(sqlite, word), word).toEqual([]);
  // The last one is taken out, and its place given to the next: the index still tells them apart.
  sqlite.exec("DELETE FROM pages WHERE id = 'other'");
  sqlite.exec("INSERT INTO pages (id, workspace_id, title) VALUES ('last', 'w', 'Timetable')");
  expectInOrder(sqlite);
  expect(found(sqlite, "Timetable")).toEqual(["last"]);
  sqlite.exec("DELETE FROM workspaces WHERE id = 'w'");
  expect(sqlite.prepare("SELECT count(*) FROM pages_fts_rows").pluck().get()).toBe(0);
  expectInOrder(sqlite);
});

it("has the rows of databases with a column for people written again for the search, and no others", () => {
  const sqlite = databaseBefore();
  sqlite.exec(`
    INSERT INTO pages (id, workspace_id, kind, title) VALUES ('shifts', 'w', 'database', 'Shifts'), ('tickets', 'w', 'database', 'Tickets');
    INSERT INTO database_properties (id, database_id, name, type) VALUES ('guard', 'shifts', 'Guard', 'person'), ('price', 'tickets', 'Price', 'number');
    INSERT INTO pages (id, workspace_id, parent_id, kind, title, cells_text) VALUES ('shift', 'w', 'shifts', 'row', 'Monday', 'Guard: Alex'), ('ticket', 'w', 'tickets', 'row', 'Child', 'Price: 2');
    DELETE FROM search_stale;
  `);
  applyMigrations(drizzle(sqlite), migrations);
  expect(sqlite.prepare("SELECT page_id FROM search_stale").pluck().all()).toEqual(["shift"]);
});
