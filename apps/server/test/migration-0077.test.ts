import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { afterEach, expect, it } from "vitest";
import { applyMigrations, openDb } from "../src/db/index.js";

const migrations = fileURLToPath(new URL("../migrations/", import.meta.url));
const TAG = fs.readdirSync(migrations).find((name) => name.startsWith("0077_"))!.replace(/\.sql$/, "");

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
});

type Column = { name: string; type: string; notnull: number; dflt_value: string | null };
const columns = (sqlite: Database.Database, table: string) =>
  Object.fromEntries(sqlite.prepare<[], Column>(`SELECT name, type, "notnull", dflt_value FROM pragma_table_info('${table}')`).all().map((c) => [c.name, { ...c, type: c.type.toLowerCase() }]));

/** A database that ran every migration before 0077, as a data folder of the previous release has. */
function databaseAt0076(): Database.Database {
  const previous = fs.mkdtempSync(path.join(os.tmpdir(), "migration-0077-"));
  cleanup.push(() => fs.rmSync(previous, { recursive: true, force: true }));
  fs.cpSync(migrations, previous, { recursive: true });
  const journalPath = path.join(previous, "meta", "_journal.json");
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
  const index = journal.entries.findIndex((entry: { tag: string }) => entry.tag === TAG);
  expect(index).toBeGreaterThan(0);
  expect(journal.entries[index - 1].tag).toBe("0076_unused_attachments");
  journal.entries = journal.entries.slice(0, index);
  fs.writeFileSync(journalPath, JSON.stringify(journal));
  const sqlite = new Database(":memory:");
  cleanup.push(() => sqlite.close());
  sqlite.pragma("foreign_keys = ON");
  applyMigrations(drizzle(sqlite), previous);
  return sqlite;
}

it("is the next migration, after 0076", () => {
  const journal = JSON.parse(fs.readFileSync(path.join(migrations, "meta/_journal.json"), "utf8"));
  expect(journal.entries.map((entry: { tag: string }) => entry.tag).slice(-2)[0]).toBe("0076_unused_attachments");
  expect(journal.entries[journal.entries.length - 1].tag).toBe(TAG);
});

it("adds the new columns, with their defaults, to an empty database", () => {
  const db = openDb(":memory:");
  const sqlite = db.$client;
  try {
    const reminders = columns(sqlite, "reminders");
    expect(reminders.source).toMatchObject({ type: "text", notnull: 1, dflt_value: "'mention'" });
    expect(reminders.snoozed_until).toMatchObject({ type: "integer", notnull: 0, dflt_value: null });
    const mentions = columns(sqlite, "page_mentions");
    expect(mentions.kind).toMatchObject({ type: "text", notnull: 1, dflt_value: "'mention'" });
    expect(mentions.title).toMatchObject({ type: "text", notnull: 0, dflt_value: null });
    const automations = columns(sqlite, "automations");
    for (const name of ["conditions", "paused_reason", "time_zone"]) expect(automations[name], name).toMatchObject({ type: "text", notnull: 0, dflt_value: null });
    expect(automations.updated_at).toMatchObject({ type: "integer", notnull: 0, dflt_value: null });
    expect(columns(sqlite, "users").start_page_id).toMatchObject({ type: "text", notnull: 0, dflt_value: null });
    expect(sqlite.pragma("foreign_key_check")).toEqual([]);
  } finally {
    sqlite.close();
  }
});

it("keeps the existing rows of a database at 0076, as mentions with no snooze", () => {
  const sqlite = databaseAt0076();
  sqlite.exec(`
    INSERT INTO users (id, email, name, password_hash) VALUES ('u', 'u@example.test', 'User', 'x');
    INSERT INTO workspaces (id, name, kind) VALUES ('w', 'Space', 'shared');
    INSERT INTO pages (id, workspace_id, kind) VALUES ('p', 'w', 'page'), ('d', 'w', 'database');
    INSERT INTO reminders (id, page_id, mention_id, user_id, date, remind_at) VALUES ('r', 'p', 'm', 'u', '2030-01-01', 1893456000000);
    INSERT INTO page_mentions (id, page_id, mention_id, user_id, excerpt) VALUES ('pm', 'p', 'm', 'u', 'Hello');
    INSERT INTO automations (id, database_id, trigger, steps, created_by) VALUES ('a', 'd', '{"type":"row_added"}', '[]', 'u');
  `);
  applyMigrations(drizzle(sqlite), migrations);
  expect(sqlite.prepare("SELECT source, snoozed_until AS snoozedUntil, text, notified_at AS notifiedAt FROM reminders").get()).toEqual({ source: "mention", snoozedUntil: null, text: "", notifiedAt: null });
  expect(sqlite.prepare("SELECT kind, title, excerpt FROM page_mentions").get()).toEqual({ kind: "mention", title: null, excerpt: "Hello" });
  expect(sqlite.prepare("SELECT conditions, paused_reason AS pausedReason, time_zone AS timeZone, updated_at AS updatedAt, enabled FROM automations").get()).toEqual({
    conditions: null,
    pausedReason: null,
    timeZone: null,
    updatedAt: null,
    enabled: 1,
  });
  expect(sqlite.prepare("SELECT start_page_id AS startPageId FROM users").get()).toEqual({ startPageId: null });
  expect(sqlite.pragma("foreign_key_check")).toEqual([]);
  // Running it again changes nothing: the migration is recorded.
  applyMigrations(drizzle(sqlite), migrations);
  expect(sqlite.prepare("SELECT count(*) AS n FROM reminders").get()).toEqual({ n: 1 });
});

it("takes custom reminders and notices of other kinds beside the old ones", () => {
  const sqlite = openDb(":memory:").$client;
  cleanup.push(() => sqlite.close());
  sqlite.exec(`
    INSERT INTO users (id, email, name, password_hash) VALUES ('u', 'u@example.test', 'User', 'x');
    INSERT INTO workspaces (id, name, kind) VALUES ('w', 'Space', 'shared');
    INSERT INTO pages (id, workspace_id, kind) VALUES ('p', 'w', 'page');
    INSERT INTO reminders (id, page_id, mention_id, user_id, date, remind_at, source, snoozed_until) VALUES ('r1', 'p', 'custom:1', 'u', '2030-01-01', 1893456000000, 'custom', 1893459600000);
    INSERT INTO page_mentions (id, page_id, mention_id, user_id, kind, title, excerpt) VALUES ('n1', 'p', 'automation:1', 'u', 'automation', 'Title', 'Text');
  `);
  expect(sqlite.prepare("SELECT source, snoozed_until AS snoozedUntil FROM reminders").get()).toEqual({ source: "custom", snoozedUntil: 1893459600000 });
  expect(sqlite.prepare("SELECT kind, title FROM page_mentions").get()).toEqual({ kind: "automation", title: "Title" });
  // The unique keys are the old ones: a custom reminder and a notice use their own key per page.
  expect(() => sqlite.exec(`INSERT INTO reminders (id, page_id, mention_id, user_id, date, remind_at) VALUES ('r2', 'p', 'custom:1', 'u', '2030-01-01', 1)`)).toThrow(/UNIQUE/);
  expect(() => sqlite.exec(`INSERT INTO page_mentions (id, page_id, mention_id, user_id) VALUES ('n2', 'p', 'automation:1', 'u')`)).toThrow(/UNIQUE/);
});

it("indexes the pending reminders only, and the tick's query uses the index", () => {
  const sqlite = openDb(":memory:").$client;
  cleanup.push(() => sqlite.close());
  const index = sqlite.prepare<[], { sql: string }>("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'reminders' AND sql LIKE '%remind_at%' AND sql LIKE '%WHERE%'").get();
  expect(index?.sql).toMatch(/notified_at.+IS NULL/i);
  expect(index?.sql).toMatch(/dismissed_at.+IS NULL/i);
  const plan = sqlite.prepare<[], { detail: string }>("EXPLAIN QUERY PLAN SELECT id FROM reminders WHERE notified_at IS NULL AND dismissed_at IS NULL AND remind_at <= 5").all();
  expect(plan.map((row) => row.detail).join("\n")).toMatch(/USING (COVERING )?INDEX reminders_/);
});

it("clears a start page when its page is deleted", () => {
  const sqlite = openDb(":memory:").$client;
  cleanup.push(() => sqlite.close());
  sqlite.exec(`
    INSERT INTO workspaces (id, name, kind) VALUES ('w', 'Space', 'shared');
    INSERT INTO pages (id, workspace_id, kind) VALUES ('p', 'w', 'page');
    INSERT INTO users (id, email, name, password_hash, start_page_id) VALUES ('u', 'u@example.test', 'User', 'x', 'p');
  `);
  expect(() => sqlite.exec(`UPDATE users SET start_page_id = 'missing' WHERE id = 'u'`)).toThrow(/FOREIGN KEY/);
  sqlite.exec(`DELETE FROM pages WHERE id = 'p'`);
  expect(sqlite.prepare("SELECT start_page_id AS startPageId FROM users").get()).toEqual({ startPageId: null });
});
