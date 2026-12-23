import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { afterEach, expect, it } from "vitest";
import { applyMigrations, openDb } from "../src/db/index.js";

const migrations = fileURLToPath(new URL("../migrations/", import.meta.url));

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
});

type Column = { name: string; type: string; notnull: number; dflt_value: string | null };
const columns = (sqlite: Database.Database, table: string) =>
  Object.fromEntries(
    sqlite
      .prepare<[], Column>(`SELECT name, lower(type) AS type, "notnull", dflt_value FROM pragma_table_info('${table}')`)
      .all()
      .map((c) => [c.name, c]),
  );

/** The migrations folder as it was when `tag` was the newest one. */
function migrationsUpTo(tag: string): string {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "migration-0080-"));
  cleanup.push(() => fs.rmSync(folder, { recursive: true, force: true }));
  fs.cpSync(migrations, folder, { recursive: true });
  const journalPath = path.join(folder, "meta", "_journal.json");
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
  const index = journal.entries.findIndex((entry: { tag: string }) => entry.tag === tag);
  expect(index).toBeGreaterThan(0);
  journal.entries = journal.entries.slice(0, index + 1);
  fs.writeFileSync(journalPath, JSON.stringify(journal));
  return folder;
}

function expectNewColumns(sqlite: Database.Database) {
  // Null in every row there was: what each means then is said in schema.ts.
  for (const [table, names] of [["automations", ["access", "run_counts"]], ["automation_runs", ["outcome", "held"]]] as const)
    for (const name of names) expect(columns(sqlite, table)[name], `${table}.${name}`).toMatchObject({ type: "text", notnull: 0, dflt_value: null });
  const notices = columns(sqlite, "automation_notices");
  expect(Object.keys(notices)).toEqual(["id", "automation_id", "user_id", "key", "kind", "title", "excerpt", "read_at", "created_at"]);
  for (const name of ["id", "automation_id", "user_id", "key", "kind", "title", "excerpt", "created_at"]) expect(notices[name], name).toMatchObject({ notnull: 1 });
  expect(notices.excerpt).toMatchObject({ dflt_value: "''" });
  expect(notices.read_at).toMatchObject({ type: "integer", notnull: 0, dflt_value: null });
}

const PEOPLE = `
  INSERT INTO users (id, email, name, password_hash) VALUES ('u', 'alex@example.test', 'Alex', 'x'), ('v', 'sam@example.test', 'Sam', 'x');
  INSERT INTO workspaces (id, name, kind) VALUES ('w', 'Space', 'shared');
  INSERT INTO pages (id, workspace_id, kind) VALUES ('d', 'w', 'database');
`;

it("is the migration right after 0079, and the one before 0081", () => {
  const journal = JSON.parse(fs.readFileSync(path.join(migrations, "meta/_journal.json"), "utf8"));
  const tags: string[] = journal.entries.map((entry: { tag: string }) => entry.tag);
  const at = tags.indexOf("0080_routines");
  expect(tags.slice(at - 1, at + 2)).toEqual(["0079_ai_runs", "0080_routines", "0081_personal_routines"]);
});

it("adds the columns and the table to an empty database", () => {
  const sqlite = openDb(":memory:").$client;
  cleanup.push(() => sqlite.close());
  expectNewColumns(sqlite);
});

it("adds them to a database at 0079 and keeps what it holds, with nothing in the new columns", () => {
  const sqlite = new Database(":memory:");
  cleanup.push(() => sqlite.close());
  sqlite.pragma("foreign_keys = ON");
  applyMigrations(drizzle(sqlite), migrationsUpTo("0079_ai_runs"));
  expect(columns(sqlite, "automations")).not.toHaveProperty("access");
  sqlite.exec(`${PEOPLE}
    INSERT INTO automations (id, database_id, name, trigger, steps, created_by) VALUES ('a', 'd', 'Weekly', '{"type":"row_added"}', '[]', 'u');
    INSERT INTO automation_runs (id, automation_id, key, status, duration_ms) VALUES ('r', 'a', 'schedule:1', 'ok', 12);
  `);
  const before = [sqlite.prepare("SELECT * FROM automations").get(), sqlite.prepare("SELECT * FROM automation_runs").get()];

  applyMigrations(drizzle(sqlite), migrationsUpTo("0080_routines"));
  expectNewColumns(sqlite);
  expect(sqlite.prepare("SELECT * FROM automations").get()).toEqual({ ...(before[0] as object), access: null, run_counts: null });
  expect(sqlite.prepare("SELECT * FROM automation_runs").get()).toEqual({ ...(before[1] as object), outcome: null, held: null });
  expect(sqlite.prepare("SELECT count(*) AS n FROM automation_notices").get()).toEqual({ n: 0 });
  // Not yet: an automation still needs its database.
  expect(() => sqlite.exec("INSERT INTO automations (id, trigger, steps, created_by) VALUES ('b', '{}', '[]', 'u')")).toThrow(/NOT NULL/);
  expect(sqlite.pragma("foreign_key_check")).toEqual([]);
});

it("keeps one notice for each key and person, fills in the defaults, and removes them with the routine and the person", () => {
  const sqlite = openDb(":memory:").$client;
  cleanup.push(() => sqlite.close());
  sqlite.exec(`${PEOPLE}
    INSERT INTO automations (id, database_id, trigger, steps, created_by) VALUES ('a', 'd', '{}', '[]', 'u'), ('b', 'd', '{}', '[]', 'u');
  `);
  const add = sqlite.prepare("INSERT INTO automation_notices (id, automation_id, user_id, key, kind, title) VALUES (?, ?, ?, ?, 'system', 'Text')");
  add.run("1", "a", "u", "failed:r");
  expect(() => add.run("2", "a", "u", "failed:r")).toThrow(/UNIQUE/);
  add.run("3", "a", "v", "failed:r");
  add.run("4", "b", "u", "failed:r");
  const first = sqlite.prepare<[], { excerpt: string; read_at: number | null; created_at: number }>("SELECT excerpt, read_at, created_at FROM automation_notices WHERE id = '1'").get()!;
  expect(first).toMatchObject({ excerpt: "", read_at: null });
  expect(Math.abs(first.created_at - Date.now())).toBeLessThan(60_000);
  sqlite.exec("DELETE FROM users WHERE id = 'v'");
  expect(sqlite.prepare("SELECT id FROM automation_notices ORDER BY id").all()).toEqual([{ id: "1" }, { id: "4" }]);
  sqlite.exec("DELETE FROM automations WHERE id = 'a'");
  expect(sqlite.prepare("SELECT id FROM automation_notices").all()).toEqual([{ id: "4" }]);
  // The feed: a person's notices, the latest first, without a sort.
  const plan = sqlite
    .prepare<[], { detail: string }>("EXPLAIN QUERY PLAN SELECT id FROM automation_notices WHERE user_id = 'u' ORDER BY created_at DESC LIMIT 50")
    .all()
    .map((step) => step.detail)
    .join("\n");
  expect(plan).toMatch(/USING (COVERING )?INDEX automation_notices_user_idx/);
  expect(plan).not.toMatch(/TEMP B-TREE/);
});
