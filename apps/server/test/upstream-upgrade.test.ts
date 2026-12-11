import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterEach, expect, it } from "vitest";
import { applyMigrations, UPSTREAM_EQUIVALENTS } from "../src/db/index.js";

const migrations = fileURLToPath(new URL("../migrations/", import.meta.url));
const journal = JSON.parse(fs.readFileSync(path.join(migrations, "meta/_journal.json"), "utf8"));
type Entry = { idx: number; when: number; tag: string };
const entries: Entry[] = journal.entries;
// Upstream v4.4.0 numbered the cover search migration 0051; its file ends with a newline.
const UPSTREAM_COVER = { tag: "0051_cover_search", when: 1796025359371, fork: "0058_cover_search" };

const dirs: string[] = [];
const dbs: Database.Database[] = [];
afterEach(() => {
  dbs.splice(0).forEach((db) => db.close());
  dirs.splice(0).forEach((dir) => fs.rmSync(dir, { recursive: true, force: true }));
});

/** A migrations folder holding the shared migrations up to `lastShared`, then `extra` upstream-only entries. */
function upstreamFolder(lastShared: string, extra: { entry: Entry; sql: string }[] = []): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "upstream-migrations-"));
  dirs.push(dir);
  fs.cpSync(migrations, dir, { recursive: true });
  const shared = entries.slice(0, entries.findIndex((e) => e.tag === lastShared) + 1);
  for (const { entry, sql } of extra) fs.writeFileSync(path.join(dir, `${entry.tag}.sql`), sql);
  fs.writeFileSync(path.join(dir, "meta/_journal.json"), JSON.stringify({ ...journal, entries: [...shared, ...extra.map((e) => e.entry)] }));
  return dir;
}

function open(): ReturnType<typeof drizzle> & { $client: Database.Database } {
  const sqlite = new Database(":memory:");
  dbs.push(sqlite);
  sqlite.pragma("foreign_keys = ON");
  return drizzle(sqlite);
}

const upstreamCoverSql = () => fs.readFileSync(path.join(migrations, `${UPSTREAM_COVER.fork}.sql`), "utf8") + "\n";
const tables = (db: Database.Database) =>
  db.prepare<[], { name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map((t) => t.name);
const recorded = (db: Database.Database) =>
  db.prepare<[], { hash: string; created_at: number }>("SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at").all();

it("records the upstream hash of every renumbered migration it names", () => {
  expect(Object.keys(UPSTREAM_EQUIVALENTS).every((tag) => entries.some((e) => e.tag === tag))).toBe(true);
  expect(crypto.createHash("sha256").update(upstreamCoverSql()).digest("hex")).toBe(UPSTREAM_EQUIVALENTS[UPSTREAM_COVER.fork][0]);
});

it("upgrades a database from upstream v4.4.0 and keeps its data", () => {
  const upstream = upstreamFolder("0050_database_description", [
    { entry: { idx: 49, when: UPSTREAM_COVER.when, tag: UPSTREAM_COVER.tag }, sql: upstreamCoverSql() },
  ]);
  const db = open();
  migrate(db, { migrationsFolder: upstream });
  db.$client.exec(`
    INSERT INTO workspaces (id, name, kind) VALUES ('w', 'Synthetic', 'shared');
    INSERT INTO pages (id, workspace_id, cover_credit) VALUES ('p', 'w', '{"name":"Example"}');
    INSERT INTO cover_search_settings (id, config, updated_at) VALUES ('default', '{}', 0);
  `);
  // Plain Drizzle runs the fork's copy of the cover migration again and fails.
  expect(() => migrate(db, { migrationsFolder: migrations })).toThrow(/cover_search_settings/);

  applyMigrations(db, migrations);

  const fresh = open();
  applyMigrations(fresh, migrations);
  expect(tables(db.$client)).toEqual(tables(fresh.$client));
  expect(db.$client.prepare("SELECT cover_credit FROM pages WHERE id = 'p'").get()).toEqual({ cover_credit: '{"name":"Example"}' });
  expect(db.$client.prepare("SELECT count(*) AS n FROM cover_search_settings").get()).toEqual({ n: 1 });
  expect(recorded(db.$client).map((r) => Number(r.created_at))).toEqual([...entries.slice(0, 49).map((e) => e.when), UPSTREAM_COVER.when, ...entries.slice(49).map((e) => e.when)]);
  expect(db.$client.pragma("foreign_key_check")).toEqual([]);
});

it("upgrades a database from upstream before v4.4.0", () => {
  const db = open();
  migrate(db, { migrationsFolder: upstreamFolder("0050_database_description") });
  applyMigrations(db, migrations);
  const fresh = open();
  applyMigrations(fresh, migrations);
  expect(recorded(db.$client)).toEqual(recorded(fresh.$client));
  expect(tables(db.$client)).toEqual(tables(fresh.$client));
});

it("leaves a database already on this fork unchanged", () => {
  const db = open();
  migrate(db, { migrationsFolder: migrations });
  const before = recorded(db.$client);
  applyMigrations(db, migrations);
  expect(recorded(db.$client)).toEqual(before);
});

it("still runs the fork's cover migration on a fork database from before it", () => {
  const db = open();
  migrate(db, { migrationsFolder: upstreamFolder("0057_cascade_indexes") });
  applyMigrations(db, migrations);
  expect(tables(db.$client)).toContain("cover_search_settings");
  expect(db.$client.prepare("SELECT cover_credit FROM pages").all()).toEqual([]);
});
