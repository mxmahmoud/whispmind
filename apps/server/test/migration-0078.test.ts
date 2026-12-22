import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { afterEach, expect, it } from "vitest";
import { applyMigrations, openDb } from "../src/db/index.js";

const migrations = fileURLToPath(new URL("../migrations/", import.meta.url));
const TAG = fs.readdirSync(migrations).find((name) => name.startsWith("0078_"))!.replace(/\.sql$/, "");

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
});

type Column = { name: string; type: string; notnull: number; dflt_value: string | null; pk: number };
const columns = (sqlite: Database.Database, table: string) =>
  Object.fromEntries(sqlite.prepare<[], Column>(`SELECT name, type, "notnull", dflt_value, pk FROM pragma_table_info('${table}')`).all().map((c) => [c.name, { ...c, type: c.type.toLowerCase() }]));

/** A database that ran every migration before 0078, as a data folder of the previous release has. */
function databaseAt0077(): Database.Database {
  const previous = fs.mkdtempSync(path.join(os.tmpdir(), "migration-0078-"));
  cleanup.push(() => fs.rmSync(previous, { recursive: true, force: true }));
  fs.cpSync(migrations, previous, { recursive: true });
  const journalPath = path.join(previous, "meta", "_journal.json");
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
  const index = journal.entries.findIndex((entry: { tag: string }) => entry.tag === TAG);
  expect(index).toBeGreaterThan(0);
  expect(journal.entries[index - 1].tag).toBe("0077_planning_hub_data");
  journal.entries = journal.entries.slice(0, index);
  fs.writeFileSync(journalPath, JSON.stringify(journal));
  const sqlite = new Database(":memory:");
  cleanup.push(() => sqlite.close());
  sqlite.pragma("foreign_keys = ON");
  applyMigrations(drizzle(sqlite), previous);
  return sqlite;
}

const insertUser = (sqlite: Database.Database, id: string) =>
  sqlite.prepare("INSERT INTO users (id, email, name, password_hash) VALUES (?, ?, 'User', 'x')").run(id, `${id}@example.test`);

it("is the migration right after 0077", () => {
  const journal = JSON.parse(fs.readFileSync(path.join(migrations, "meta/_journal.json"), "utf8"));
  const tags: string[] = journal.entries.map((entry: { tag: string }) => entry.tag);
  expect(tags[tags.indexOf(TAG) - 1]).toBe("0077_planning_hub_data");
});

it("creates the plugin records table on an empty database", () => {
  const sqlite = openDb(":memory:").$client;
  cleanup.push(() => sqlite.close());
  const table = columns(sqlite, "plugin_records");
  expect(Object.keys(table)).toEqual(["plugin_id", "user_id", "kind", "id", "parent", "title", "data", "size", "created_at", "updated_at"]);
  for (const name of ["plugin_id", "user_id", "kind", "id", "data"]) expect(table[name], name).toMatchObject({ type: "text", notnull: 1 });
  expect(table.parent).toMatchObject({ type: "text", notnull: 0, dflt_value: null });
  expect(table.title).toMatchObject({ type: "text", notnull: 1, dflt_value: "''" });
  expect(table.size).toMatchObject({ type: "integer", notnull: 1, dflt_value: "0" });
  expect(table.created_at).toMatchObject({ type: "integer", notnull: 1 });
  expect(table.updated_at).toMatchObject({ type: "integer", notnull: 1 });
  // The key is plugin, user, kind, id, in that order.
  expect(
    Object.values(table)
      .filter((c) => c.pk)
      .sort((a, b) => a.pk - b.pk)
      .map((c) => c.name),
  ).toEqual(["plugin_id", "user_id", "kind", "id"]);
  expect(sqlite.pragma("foreign_key_check")).toEqual([]);
});

it("adds the table to a database at 0077 and keeps what it holds", () => {
  const sqlite = databaseAt0077();
  expect(sqlite.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name = 'plugin_records'").get()).toEqual({ n: 0 });
  insertUser(sqlite, "u");
  sqlite.exec(`
    INSERT INTO plugin_user_data (plugin_id, user_id, value, updated_at) VALUES ('assistant', 'u', 'secret', 1);
    INSERT INTO workspaces (id, name, kind) VALUES ('w', 'Space', 'shared');
    INSERT INTO pages (id, workspace_id, kind) VALUES ('p', 'w', 'page');
    INSERT INTO reminders (id, page_id, mention_id, user_id, date, remind_at) VALUES ('r', 'p', 'm', 'u', '2030-01-01', 1893456000000);
  `);
  applyMigrations(drizzle(sqlite), migrations);
  expect(sqlite.prepare("SELECT count(*) AS n FROM plugin_records").get()).toEqual({ n: 0 });
  expect(sqlite.prepare("SELECT value FROM plugin_user_data").get()).toEqual({ value: "secret" });
  expect(sqlite.prepare("SELECT source FROM reminders").get()).toEqual({ source: "mention" });
  expect(sqlite.pragma("foreign_key_check")).toEqual([]);
  // Running it again changes nothing: the migration is recorded.
  applyMigrations(drizzle(sqlite), migrations);
  expect(sqlite.prepare("SELECT count(*) AS n FROM plugin_records").get()).toEqual({ n: 0 });
});

it("fills the defaults, refuses a second record under one key, and keeps users and plugins apart", () => {
  const sqlite = openDb(":memory:").$client;
  cleanup.push(() => sqlite.close());
  insertUser(sqlite, "a");
  insertUser(sqlite, "b");
  const put = sqlite.prepare("INSERT INTO plugin_records (plugin_id, user_id, kind, id, data) VALUES (?, ?, ?, ?, '{}')");
  put.run("assistant", "a", "chat", "1");
  const row = sqlite.prepare<[], Record<string, unknown>>("SELECT parent, title, size, created_at, updated_at FROM plugin_records").get()!;
  expect(row).toMatchObject({ parent: null, title: "", size: 0 });
  expect(Math.abs((row.created_at as number) - Date.now())).toBeLessThan(60_000);
  expect(Math.abs((row.updated_at as number) - Date.now())).toBeLessThan(60_000);
  expect(() => put.run("assistant", "a", "chat", "1")).toThrow(/UNIQUE|PRIMARY/);
  // The same kind and id is free for another plugin, another user and another kind.
  put.run("other", "a", "chat", "1");
  put.run("assistant", "b", "chat", "1");
  put.run("assistant", "a", "msg", "1");
  expect(sqlite.prepare("SELECT count(*) AS n FROM plugin_records").get()).toEqual({ n: 4 });
  expect(() => put.run("assistant", "missing", "chat", "2")).toThrow(/FOREIGN KEY/);
});

it("lists the records of a parent by creation time from the index, and counts a user's records from the key", () => {
  const sqlite = openDb(":memory:").$client;
  cleanup.push(() => sqlite.close());
  const plan = (query: string) => sqlite.prepare<[], { detail: string }>(`EXPLAIN QUERY PLAN ${query}`).all().map((step) => step.detail).join("\n");
  const listing = plan("SELECT id FROM plugin_records WHERE plugin_id = 'p' AND user_id = 'u' AND kind = 'msg' AND parent = 'c' ORDER BY created_at LIMIT 50");
  expect(listing).toMatch(/USING (COVERING )?INDEX plugin_records_list_idx/);
  expect(listing).not.toMatch(/TEMP B-TREE/);
  expect(plan("SELECT count(*), sum(size) FROM plugin_records WHERE plugin_id = 'p' AND user_id = 'u'")).toMatch(/USING (COVERING )?INDEX/);
  expect(plan("SELECT 1 FROM plugin_records WHERE user_id = 'u'")).toMatch(/USING (COVERING )?INDEX plugin_records_user_idx/);
});

it("removes the records of an account when the account is deleted, and only those", () => {
  const sqlite = openDb(":memory:").$client;
  cleanup.push(() => sqlite.close());
  insertUser(sqlite, "a");
  insertUser(sqlite, "b");
  sqlite.exec(`
    INSERT INTO plugin_records (plugin_id, user_id, kind, id, parent, data) VALUES ('assistant', 'a', 'chat', '1', NULL, '{}'), ('assistant', 'a', 'msg', '1', '1', '{}'), ('assistant', 'b', 'chat', '1', NULL, '{}');
  `);
  sqlite.exec("DELETE FROM users WHERE id = 'a'");
  expect(sqlite.prepare("SELECT user_id AS userId FROM plugin_records").all()).toEqual([{ userId: "b" }]);
});
