import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { afterEach, expect, it } from "vitest";
import { applyMigrations, openDb } from "../src/db/index.js";

const migrations = fileURLToPath(new URL("../migrations/", import.meta.url));
const TAG = fs.readdirSync(migrations).find((name) => name.startsWith("0079_"))!.replace(/\.sql$/, "");

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
});

type Column = { name: string; type: string; notnull: number; dflt_value: string | null; pk: number };
const columns = (sqlite: Database.Database, table: string) =>
  Object.fromEntries(sqlite.prepare<[], Column>(`SELECT name, type, "notnull", dflt_value, pk FROM pragma_table_info('${table}')`).all().map((c) => [c.name, { ...c, type: c.type.toLowerCase() }]));
const plan = (sqlite: Database.Database, query: string) =>
  sqlite.prepare<[], { detail: string }>(`EXPLAIN QUERY PLAN ${query}`).all().map((step) => step.detail).join("\n");

/** A database that ran every migration before 0079, as a data folder of the previous release has. */
function databaseAt0078(): Database.Database {
  const previous = fs.mkdtempSync(path.join(os.tmpdir(), "migration-0079-"));
  cleanup.push(() => fs.rmSync(previous, { recursive: true, force: true }));
  fs.cpSync(migrations, previous, { recursive: true });
  const journalPath = path.join(previous, "meta", "_journal.json");
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
  const index = journal.entries.findIndex((entry: { tag: string }) => entry.tag === TAG);
  expect(index).toBeGreaterThan(0);
  expect(journal.entries[index - 1].tag).toBe("0078_plugin_records");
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
const insertRun = (sqlite: Database.Database, id: string, userId: string, originId = "c1", originKey: string | null = null) =>
  sqlite
    .prepare("INSERT INTO ai_runs (id, user_id, origin, origin_id, origin_key, recipe, input) VALUES (?, ?, 'chat', ?, ?, 'answer', '{}')")
    .run(id, userId, originId, originKey);

it("is the migration right after 0078", () => {
  const journal = JSON.parse(fs.readFileSync(path.join(migrations, "meta/_journal.json"), "utf8"));
  const tags: string[] = journal.entries.map((entry: { tag: string }) => entry.tag);
  expect(tags[tags.indexOf(TAG) - 1]).toBe("0078_plugin_records");
});

it("creates the three tables on an empty database", () => {
  const sqlite = openDb(":memory:").$client;
  cleanup.push(() => sqlite.close());
  const runs = columns(sqlite, "ai_runs");
  expect(Object.keys(runs)).toEqual([
    "id", "user_id", "origin", "origin_id", "origin_key", "recipe", "input", "status", "step_index", "attempts", "calls", "chars_in", "chars_out",
    "result", "error", "cancel_requested", "not_before", "seen_at", "created_at", "started_at", "finished_at",
    // Since 0093.
    "tokens_in", "tokens_out",
  ]);
  for (const name of ["id", "user_id", "origin", "origin_id", "recipe", "input"]) expect(runs[name], name).toMatchObject({ notnull: 1 });
  expect(runs.status).toMatchObject({ type: "text", notnull: 1, dflt_value: "'queued'" });
  for (const name of ["step_index", "attempts", "calls", "chars_in", "chars_out", "cancel_requested"]) {
    expect(runs[name], name).toMatchObject({ type: "integer", notnull: 1 });
  }
  for (const name of ["origin_key", "result", "error", "not_before", "seen_at", "started_at", "finished_at"]) expect(runs[name], name).toMatchObject({ notnull: 0, dflt_value: null });
  expect(runs.created_at).toMatchObject({ type: "integer", notnull: 1 });

  const steps = columns(sqlite, "ai_run_steps");
  expect(Object.keys(steps)).toEqual(["id", "run_id", "seq", "kind", "label", "status", "output", "detail", "calls", "duration_ms", "error", "created_at", "started_at", "finished_at"]);
  expect(steps.status).toMatchObject({ notnull: 1, dflt_value: "'pending'" });
  expect(steps.label).toMatchObject({ notnull: 1, dflt_value: "''" });

  // `undo` came with 0083.
  const proposals = columns(sqlite, "ai_run_proposals");
  expect(Object.keys(proposals)).toEqual(["id", "run_id", "seq", "tool", "target_id", "arguments", "summary", "status", "applied_ref", "error", "created_at", "decided_at", "undo"]);
  expect(proposals.status).toMatchObject({ notnull: 1, dflt_value: "'open'" });
  expect(proposals.arguments).toMatchObject({ notnull: 1 });
  expect(sqlite.pragma("foreign_key_check")).toEqual([]);
});

it("adds the tables to a database at 0078 and keeps what it holds", () => {
  const sqlite = databaseAt0078();
  expect(sqlite.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name LIKE 'ai_run%'").get()).toEqual({ n: 0 });
  insertUser(sqlite, "u");
  sqlite.exec(`
    INSERT INTO plugin_records (plugin_id, user_id, kind, id, data) VALUES ('assistant', 'u', 'chat', '1', '{}');
    INSERT INTO workspaces (id, name, kind) VALUES ('w', 'Space', 'shared');
    INSERT INTO pages (id, workspace_id, kind) VALUES ('p', 'w', 'page');
    INSERT INTO reminders (id, page_id, mention_id, user_id, date, remind_at) VALUES ('r', 'p', 'm', 'u', '2030-01-01', 1893456000000);
  `);
  applyMigrations(drizzle(sqlite), migrations);
  for (const table of ["ai_runs", "ai_run_steps", "ai_run_proposals"]) expect(sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get(), table).toEqual({ n: 0 });
  expect(sqlite.prepare("SELECT count(*) AS n FROM plugin_records").get()).toEqual({ n: 1 });
  expect(sqlite.prepare("SELECT source FROM reminders").get()).toEqual({ source: "mention" });
  expect(sqlite.pragma("foreign_key_check")).toEqual([]);
  // Running it again changes nothing: the migration is recorded.
  applyMigrations(drizzle(sqlite), migrations);
  expect(sqlite.prepare("SELECT count(*) AS n FROM ai_runs").get()).toEqual({ n: 0 });
});

it("fills the defaults of a run, a step and a proposal", () => {
  const sqlite = openDb(":memory:").$client;
  cleanup.push(() => sqlite.close());
  insertUser(sqlite, "a");
  insertRun(sqlite, "r1", "a");
  sqlite.exec(`
    INSERT INTO ai_run_steps (id, run_id, seq, kind) VALUES ('s1', 'r1', 0, 'search');
    INSERT INTO ai_run_proposals (id, run_id, seq, tool, arguments) VALUES ('q1', 'r1', 0, 'create_page', '{}');
  `);
  const run = sqlite.prepare<[], Record<string, unknown>>("SELECT * FROM ai_runs").get()!;
  expect(run).toMatchObject({ status: "queued", step_index: 0, attempts: 0, calls: 0, chars_in: 0, chars_out: 0, cancel_requested: 0, result: null, error: null, not_before: null, seen_at: null });
  expect(Math.abs((run.created_at as number) - Date.now())).toBeLessThan(60_000);
  expect(sqlite.prepare("SELECT status, label, calls, output FROM ai_run_steps").get()).toEqual({ status: "pending", label: "", calls: 0, output: null });
  expect(sqlite.prepare("SELECT status, summary, applied_ref, decided_at FROM ai_run_proposals").get()).toEqual({ status: "open", summary: "", applied_ref: null, decided_at: null });
});

it("refuses a second run with the same claim key and allows any number without one", () => {
  const sqlite = openDb(":memory:").$client;
  cleanup.push(() => sqlite.close());
  insertUser(sqlite, "a");
  insertRun(sqlite, "r1", "a", "auto1", "row1:2030-01-01");
  expect(() => insertRun(sqlite, "r2", "a", "auto1", "row1:2030-01-01")).toThrow(/UNIQUE/);
  // The same key is free for another automation.
  insertRun(sqlite, "r3", "a", "auto2", "row1:2030-01-01");
  // Runs without a key (chat questions) never collide.
  insertRun(sqlite, "r4", "a", "auto1");
  insertRun(sqlite, "r5", "a", "auto1");
  expect(sqlite.prepare("SELECT count(*) AS n FROM ai_runs").get()).toEqual({ n: 4 });
});

it("keeps one position per run in steps and proposals", () => {
  const sqlite = openDb(":memory:").$client;
  cleanup.push(() => sqlite.close());
  insertUser(sqlite, "a");
  insertRun(sqlite, "r1", "a");
  insertRun(sqlite, "r2", "a", "c2");
  const step = sqlite.prepare("INSERT INTO ai_run_steps (id, run_id, seq, kind) VALUES (?, ?, ?, 'read')");
  step.run("s1", "r1", 0);
  step.run("s2", "r1", 1);
  step.run("s3", "r2", 0);
  expect(() => step.run("s4", "r1", 0)).toThrow(/UNIQUE/);
  expect(() => step.run("s5", "missing", 0)).toThrow(/FOREIGN KEY/);
  const proposal = sqlite.prepare("INSERT INTO ai_run_proposals (id, run_id, seq, tool, arguments) VALUES (?, ?, ?, 'create_page', '{}')");
  proposal.run("q1", "r1", 0);
  expect(() => proposal.run("q2", "r1", 0)).toThrow(/UNIQUE/);
  expect(() => proposal.run("q3", "missing", 0)).toThrow(/FOREIGN KEY/);
});

it("removes steps and proposals with their run, and runs with their account, and only those", () => {
  const sqlite = openDb(":memory:").$client;
  cleanup.push(() => sqlite.close());
  insertUser(sqlite, "a");
  insertUser(sqlite, "b");
  insertRun(sqlite, "r1", "a");
  insertRun(sqlite, "r2", "a", "c2");
  insertRun(sqlite, "r3", "b", "c3");
  sqlite.exec(`
    INSERT INTO ai_run_steps (id, run_id, seq, kind) VALUES ('s1', 'r1', 0, 'read'), ('s2', 'r2', 0, 'read'), ('s3', 'r3', 0, 'read');
    INSERT INTO ai_run_proposals (id, run_id, seq, tool, arguments) VALUES ('q1', 'r1', 0, 'create_page', '{}'), ('q2', 'r3', 0, 'create_page', '{}');
  `);
  sqlite.exec("DELETE FROM ai_runs WHERE id = 'r1'");
  expect(sqlite.prepare("SELECT id FROM ai_run_steps ORDER BY id").all()).toEqual([{ id: "s2" }, { id: "s3" }]);
  expect(sqlite.prepare("SELECT id FROM ai_run_proposals").all()).toEqual([{ id: "q2" }]);
  sqlite.exec("DELETE FROM users WHERE id = 'a'");
  expect(sqlite.prepare("SELECT id FROM ai_runs").all()).toEqual([{ id: "r3" }]);
  expect(sqlite.prepare("SELECT id FROM ai_run_steps").all()).toEqual([{ id: "s3" }]);
});

it("answers the engine's lookups from indexes", () => {
  const sqlite = openDb(":memory:").$client;
  cleanup.push(() => sqlite.close());
  // Runs per person and day, and open runs per person.
  expect(plan(sqlite, "SELECT count(*) FROM ai_runs WHERE user_id = 'u' AND created_at > 1")).toMatch(/USING (COVERING )?INDEX ai_runs_user_idx/);
  // The runs of one conversation or automation, newest first, with no sort.
  const origin = plan(sqlite, "SELECT id FROM ai_runs WHERE origin = 'chat' AND origin_id = 'c' ORDER BY created_at DESC LIMIT 20");
  expect(origin).toMatch(/USING (COVERING )?INDEX ai_runs_origin_idx/);
  expect(origin).not.toMatch(/TEMP B-TREE/);
  // Finding a run by its claim key.
  expect(plan(sqlite, "SELECT id FROM ai_runs WHERE origin = 'automation' AND origin_id = 'a' AND origin_key = 'k'")).toMatch(/USING (COVERING )?INDEX ai_runs_origin_key_unique/);
  // The worker: the runs in one state, by the time they are due.
  expect(plan(sqlite, "SELECT id FROM ai_runs WHERE status = 'queued' ORDER BY not_before")).toMatch(/USING (COVERING )?INDEX ai_runs_status_idx/);
  // The steps and proposals of a run, in order.
  expect(plan(sqlite, "SELECT id FROM ai_run_steps WHERE run_id = 'r' ORDER BY seq")).toMatch(/USING (COVERING )?INDEX ai_run_steps_seq_unique/);
  expect(plan(sqlite, "SELECT id FROM ai_run_proposals WHERE run_id = 'r' ORDER BY seq")).toMatch(/USING (COVERING )?INDEX ai_run_proposals_seq_unique/);
});
