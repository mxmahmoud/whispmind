import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { afterEach, beforeEach, expect, it } from "vitest";
import { applyMigrations } from "../src/db/index.js";

const migrations = fileURLToPath(new URL("../migrations/", import.meta.url));
const TAG = "0081_personal_routines";

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
});

/** A database that ran every migration before 0081, with foreign keys on, as the server opens it. */
function databaseAt0080(): Database.Database {
  const previous = fs.mkdtempSync(path.join(os.tmpdir(), "migration-0081-"));
  cleanup.push(() => fs.rmSync(previous, { recursive: true, force: true }));
  fs.cpSync(migrations, previous, { recursive: true });
  const journalPath = path.join(previous, "meta", "_journal.json");
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
  const index = journal.entries.findIndex((entry: { tag: string }) => entry.tag === TAG);
  expect(journal.entries[index - 1].tag).toBe("0080_routines");
  journal.entries = journal.entries.slice(0, index);
  fs.writeFileSync(journalPath, JSON.stringify(journal));
  const sqlite = new Database(":memory:");
  cleanup.push(() => sqlite.close());
  sqlite.pragma("foreign_keys = ON");
  applyMigrations(drizzle(sqlite), previous);
  return sqlite;
}

type Row = Record<string, unknown>;
/** A table's rows in the order they were written: the engine tells runs of the same millisecond apart by it. */
const all = (sqlite: Database.Database, table: string) => sqlite.prepare<[], Row>(`SELECT * FROM ${table} ORDER BY rowid`).all();
const ids = (sqlite: Database.Database, table: string) => all(sqlite, table).map((row) => row.id);
const TABLES = ["automations", "automation_runs", "automation_notices"] as const;

let sqlite: Database.Database;
let before: Record<(typeof TABLES)[number], Row[]>;

beforeEach(() => {
  sqlite = databaseAt0080();
  sqlite.exec(`
    INSERT INTO users (id, email, name, password_hash) VALUES ('u', 'alex@example.test', 'Alex', 'x'), ('v', 'sam@example.test', 'Sam', 'x');
    INSERT INTO workspaces (id, name, kind) VALUES ('w', 'Space', 'shared');
    INSERT INTO pages (id, workspace_id, kind) VALUES ('d1', 'w', 'database'), ('d2', 'w', 'database');
  `);
  const automation = sqlite.prepare(
    `INSERT INTO automations (id, database_id, name, enabled, trigger, steps, conditions, paused_reason, time_zone, access, run_counts, created_by, created_at, updated_at)
     VALUES (@id, @database_id, @name, @enabled, @trigger, @steps, @conditions, @paused_reason, @time_zone, @access, @run_counts, @created_by, @created_at, @updated_at)`,
  );
  automation.run({
    id: "a2",
    database_id: "d1",
    name: "Every Monday",
    enabled: 1,
    trigger: '{"type":"row_added"}',
    steps: '[{"type":"update_row","values":{}}]',
    conditions: '[{"type":"weather"}]',
    paused_reason: null,
    time_zone: "Europe/Paris",
    access: '{"edit":"owner","ask":true}',
    run_counts: '{"day":[1797942000000,7],"hour":[1797942000000,2]}',
    created_by: "u",
    created_at: 1797942000123,
    updated_at: 1797942000456,
  });
  automation.run({
    id: "a1",
    database_id: "d2",
    name: "",
    enabled: 0,
    trigger: '{"type":"row_removed"}',
    steps: "[]",
    conditions: null,
    paused_reason: "errors",
    time_zone: null,
    access: null,
    run_counts: null,
    created_by: "v",
    created_at: 1700000000000,
    updated_at: null,
  });
  // Runs of the same moment, whose order only the order they were written in tells; with a claim key and without one.
  const run = sqlite.prepare(
    `INSERT INTO automation_runs (id, automation_id, row_id, key, error, duration_ms, status, outcome, held, created_at)
     VALUES (@id, @automation_id, @row_id, @key, @error, @duration_ms, @status, @outcome, @held, 1797942001000)`,
  );
  const line = { row_id: null, key: null, error: null, duration_ms: null, status: null, outcome: null, held: null };
  run.run({ ...line, id: "r9", automation_id: "a2", key: "schedule:2027-01-04T07:00:00.000Z", status: "ok", duration_ms: 1200, outcome: '{"rows":3}' });
  run.run({ ...line, id: "r1", automation_id: "a2", row_id: "p1", status: "error", error: "Step 1", duration_ms: 5 });
  run.run({ ...line, id: "r5", automation_id: "a1", key: "p1:2027-01-04", status: "held", held: '{"ai":{"text":"x"},"at":"2027-01-04"}' });
  run.run({ ...line, id: "r3", automation_id: "a1" });
  run.run({ ...line, id: "r2", automation_id: "a1", status: "queued" });
  sqlite.exec(`
    INSERT INTO automation_notices (id, automation_id, user_id, key, kind, title, excerpt, read_at, created_at) VALUES
      ('n2', 'a2', 'u', 'failed:r1', 'system', 'It failed', 'Step 1', 1797942002000, 1797942001500),
      ('n1', 'a2', 'v', 'step0:r9', 'automation', 'Hello', '', NULL, 1797942001400),
      ('n3', 'a1', 'v', 'paused:a1', 'system', 'Paused', 'Text', NULL, 1797942001300);
  `);
  before = Object.fromEntries(TABLES.map((table) => [table, all(sqlite, table)])) as typeof before;
  applyMigrations(drizzle(sqlite), migrations);
});

it("keeps every routine, run and notice as it was, in the same order", () => {
  // A later migration adds the spaces of what a token set up: none for what was there.
  before.automations = before.automations!.map((routine) => ({ ...(routine as object), spaces: null }));
  for (const table of TABLES) expect(all(sqlite, table), table).toEqual(before[table]);
  expect(before.automations).toHaveLength(2);
  expect(before.automation_runs).toHaveLength(5);
  expect(before.automation_notices).toHaveLength(3);
  expect(sqlite.pragma("foreign_key_check")).toEqual([]);
  expect(sqlite.pragma("integrity_check")).toEqual([{ integrity_check: "ok" }]);
  // Drizzle's own table of migrations aside, no table of the rebuild is left.
  const left = sqlite.prepare<[], { name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND substr(name, 1, 2) = '__'").all();
  expect(left.map((table) => table.name).filter((name) => name !== "__drizzle_migrations")).toEqual([]);
  // Running it again changes nothing: the migration is recorded.
  applyMigrations(drizzle(sqlite), migrations);
  for (const table of TABLES) expect(all(sqlite, table), table).toEqual(before[table]);
});

it("still refuses a second run with a key that was claimed, a run of no routine, and a second notice with the same key", () => {
  const claim = sqlite.prepare("INSERT INTO automation_runs (id, automation_id, key) VALUES (?, ?, ?)");
  expect(() => claim.run("x1", "a2", "schedule:2027-01-04T07:00:00.000Z")).toThrow(/UNIQUE/);
  expect(() => claim.run("x1", "a1", "p1:2027-01-04")).toThrow(/UNIQUE/);
  claim.run("x1", "a1", "schedule:2027-01-04T07:00:00.000Z");
  expect(() => claim.run("x2", "gone", null)).toThrow(/FOREIGN KEY/);
  expect(() =>
    sqlite.exec("INSERT INTO automation_notices (id, automation_id, user_id, key, kind, title) VALUES ('x', 'a2', 'u', 'failed:r1', 'system', 'x')"),
  ).toThrow(/UNIQUE/);
});

it("removes a routine's runs and notices with it, and a routine with its database", () => {
  sqlite.exec("DELETE FROM automations WHERE id = 'a2'");
  expect(ids(sqlite, "automation_runs")).toEqual(["r5", "r3", "r2"]);
  expect(ids(sqlite, "automation_notices")).toEqual(["n3"]);
  sqlite.exec("DELETE FROM pages WHERE id = 'd2'");
  for (const table of TABLES) expect(all(sqlite, table), table).toEqual([]);
});

it("takes a routine without a database, which goes with its owner's account", () => {
  const add = sqlite.prepare("INSERT INTO automations (id, database_id, trigger, steps, created_by) VALUES (?, NULL, '{}', '[]', ?)");
  add.run("p1", "u");
  add.run("p2", "v");
  sqlite.exec("INSERT INTO automation_runs (id, automation_id) VALUES ('x1', 'p1'), ('x2', 'p2')");
  expect(sqlite.prepare("SELECT name, enabled, database_id, access, run_counts, updated_at FROM automations WHERE id = 'p1'").get()).toEqual({
    name: "",
    enabled: 1,
    database_id: null,
    access: null,
    run_counts: null,
    updated_at: null,
  });
  expect(() => add.run("p3", "nobody")).toThrow(/FOREIGN KEY/);
  sqlite.exec("DELETE FROM users WHERE id = 'u'");
  // Theirs, and the one of a database they had set up, as before.
  expect(ids(sqlite, "automations")).toEqual(["a1", "p2"]);
  expect(ids(sqlite, "automation_runs")).toEqual(["r5", "r3", "r2", "x2"]);
  expect(sqlite.pragma("foreign_key_check")).toEqual([]);
});

it("finds a person's routines, and those of a database, by an index", () => {
  const plan = (where: string) =>
    sqlite
      .prepare<[], { detail: string }>(`EXPLAIN QUERY PLAN SELECT id FROM automations WHERE ${where}`)
      .all()
      .map((step) => step.detail)
      .join("\n");
  expect(plan("created_by = 'u'")).toMatch(/USING (COVERING )?INDEX automations_owner_idx/);
  expect(plan("database_id = 'd1'")).toMatch(/USING (COVERING )?INDEX automations_database_idx/);
});
