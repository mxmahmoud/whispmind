import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { readMigrationFiles } from "drizzle-orm/migrator";
import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import * as schema from "./schema.js";

export type Db = BetterSQLite3Database<typeof schema> & { $client: Database.Database };
/** A database or an open transaction. */
export type DbLike = BaseSQLiteDatabase<"sync", Database.RunResult, typeof schema>;

function findMigrationsDir(): string {
  if (process.env.MIGRATIONS_DIR) return path.resolve(process.env.MIGRATIONS_DIR);
  // Works from src/db (dev, tests) and from dist (bundled build).
  const here = path.dirname(fileURLToPath(import.meta.url));
  for (const candidate of [path.join(here, "../../migrations"), path.join(here, "../migrations")]) {
    if (fs.existsSync(path.join(candidate, "meta/_journal.json"))) return candidate;
  }
  throw new Error("Migrations folder not found.");
}

/**
 * Upstream migrations that this fork ships under another number with a different file, by fork tag:
 * the hashes of the upstream files, with LF and with CRLF line endings. A database that ran one on the
 * upstream image records the fork's copy without running it again. An upstream migration renumbered
 * with its file unchanged needs no entry: its hash is already the one recorded.
 */
export const UPSTREAM_EQUIVALENTS: Record<string, string[]> = {
  // Upstream v4.4.0 0051_cover_search.
  "0058_cover_search": [
    "a77c8308f559aeb901b0aec076e1178eea0b09090e93e88ae6edbb9b26880a6c",
    "37eaa4cd254c6b002e799983f93fcfd4f9708cf71b36c633a6bbf55053abccfb",
  ],
  // Upstream 0067_comment_agents, which adds both columns at once.
  "0095_comment_agent": [
    "e45108b6c98a8f8a80ff0096cf4c7671bd56b6f89b5e0d993d69d8db9f580ded",
    "39713577806a65b905e3c4ed0b0d0380f5a05c2aede96265a3a7f1a2b1cf720e",
  ],
  "0103_thread_resolved_agent": [
    "e45108b6c98a8f8a80ff0096cf4c7671bd56b6f89b5e0d993d69d8db9f580ded",
    "39713577806a65b905e3c4ed0b0d0380f5a05c2aede96265a3a7f1a2b1cf720e",
  ],
};

const sha256 = (text: string) => crypto.createHash("sha256").update(text).digest("hex");

/**
 * The hashes a database may have recorded for a migration file: Drizzle's (of the file as it is), and those of the
 * same text with LF and with CRLF line endings. Git checks the files out with either, depending on the platform (a
 * Windows build ships CRLF copies), and data folders move between platforms (a backup restored elsewhere).
 */
function recordableHashes(file: string): string[] {
  const text = fs.readFileSync(file).toString();
  const lf = text.replace(/\r\n/g, "\n");
  return [...new Set([text, lf, lf.replace(/\n/g, "\r\n")].map(sha256))];
}

/** Drizzle's table of applied migrations, as its migrator creates it: both read and write the same rows. */
const CREATE_MIGRATIONS_TABLE = `CREATE TABLE IF NOT EXISTS "__drizzle_migrations" (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)`;

/** The migration that gives `automations` the column `spaces`. */
const SPACES_TAG = "0091_token_spaces";

/**
 * Keeps `automations.spaces` through the migrations. A data folder of the other fork of the original ran the file that is
 * 0091_token_spaces here, but never 0081_personal_routines, which makes the table anew with the columns this fork had then:
 * without this, the column would be gone and never come back, and what was set up with a token would lose its limit. Release
 * 6.3.6 didn't know of it, and has left such folders without the column: they get it back here, empty. Read before the
 * migrations; what it gives puts back what is missing after them, once all of `tags` are recorded.
 */
function keepSpaces(sqlite: Database.Database, tags: readonly string[]): () => void {
  const there = () => sqlite.prepare("SELECT 1 FROM pragma_table_info('automations') WHERE name = 'spaces'").get() !== undefined;
  const kept = there() ? sqlite.prepare<[], { id: string; spaces: string }>("SELECT id, spaces FROM automations WHERE spaces IS NOT NULL").all() : [];
  return () => {
    // Up to an earlier migration the column isn't due yet: its own one still adds it.
    if (there() || !tags.includes(SPACES_TAG)) return;
    sqlite.exec("ALTER TABLE `automations` ADD `spaces` text");
    const put = sqlite.prepare("UPDATE automations SET spaces = ? WHERE id = ?");
    for (const { id, spaces } of kept) put.run(spaces, id);
  };
}

/**
 * Applies, in one transaction, the journal's migrations that the database hasn't recorded.
 *
 * Drizzle's migrate() only runs the migrations dated after the last one recorded. Data folders come from this fork
 * and from upstream, which number and date the migrations they both ship differently: a fork database never ran the
 * upstream migrations dated before its newest one, and an upstream database never ran the fork's, dated before
 * upstream's newest. So each migration is looked up by the hash of its file instead, whatever its line endings:
 * recorded, it is skipped; listed in UPSTREAM_EQUIVALENTS with a recorded upstream hash, it is only recorded; otherwise
 * it runs and is recorded. A migration whose journal date is recorded is skipped as well, as Drizzle would: the
 * database ran the same entry from a file edited since (a comment). Two migrations must not share a file's text: the
 * second would pass for applied.
 */
export function applyMigrations(db: BetterSQLite3Database<Record<string, unknown>> & { $client: Database.Database }, migrationsFolder: string): void {
  const tags: string[] = JSON.parse(fs.readFileSync(path.join(migrationsFolder, "meta/_journal.json"), "utf8")).entries.map((e: { tag: string }) => e.tag);
  const migrations = readMigrationFiles({ migrationsFolder });
  const sqlite = db.$client;
  // Immediate: a second process starting on the same file waits for the first, then reads what it recorded.
  sqlite.transaction(() => {
    sqlite.exec(CREATE_MIGRATIONS_TABLE);
    const putSpacesBack = keepSpaces(sqlite, tags);
    const rows = sqlite.prepare<[], { hash: string; created_at: number }>(`SELECT hash, created_at FROM "__drizzle_migrations"`).all();
    const hashes = new Set(rows.map((row) => row.hash));
    const dates = new Set(rows.map((row) => Number(row.created_at)));
    const record = sqlite.prepare<[string, number]>(`INSERT INTO "__drizzle_migrations" ("hash", "created_at") VALUES (?, ?)`);
    migrations.forEach((migration, i) => {
      const fileHashes = recordableHashes(path.join(migrationsFolder, `${tags[i]}.sql`));
      if (fileHashes.some((hash) => hashes.has(hash)) || dates.has(migration.folderMillis)) return;
      if (!UPSTREAM_EQUIVALENTS[tags[i]]?.some((hash) => hashes.has(hash))) {
        // One statement at a time, as Drizzle runs them.
        for (const statement of migration.sql) sqlite.prepare(statement).run();
      }
      record.run(migration.hash, migration.folderMillis);
      hashes.add(migration.hash);
      dates.add(migration.folderMillis);
    });
    putSpacesBack();
  }).immediate();
}

/** Opens (or creates) the SQLite database and applies pending migrations. Use ":memory:" in tests. */
export function openDb(file: string): Db {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  const db = drizzle(sqlite, { schema }) as Db;
  applyMigrations(db, findMigrationsDir());
  return db;
}

export { schema };
