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
  }).immediate();
}

/** A data folder that this version leaves as it is, since its pages would lose something. The message is for whoever starts it. */
export class FolderRefused extends Error {}

/** Pages named in the message: an administrator finds the others from there. */
const PAGES_NAMED = 5;

/**
 * Nootion's releases from 6.3.0 on have a kind of block that this version doesn't know, blocks indented under another one.
 * The editor deletes what it doesn't know from a page that somebody opens. Asked before anything is changed in the folder.
 */
function refuseUnknownBlocks(sqlite: Database.Database): void {
  // Only those releases add this column: the texts of all other folders aren't searched at each start.
  if (!sqlite.prepare("SELECT 1 FROM pragma_table_info('public_forms') WHERE name = 'config_hash'").get()) return;
  const held = sqlite.prepare<[], string>(`SELECT id FROM pages WHERE instr(content_json, '"type":"nestedBlock"') > 0`).pluck().all();
  if (!held.length) return;
  const named = held.slice(0, PAGES_NAMED).map((id) => `/page/${id}`).join(", ") + (held.length > PAGES_NAMED ? ", …" : "");
  throw new FolderRefused(
    `This data folder comes from Nootion 6.3.0 or later, and ${held.length === 1 ? "a page has" : `${held.length} pages have`} blocks indented under another block (${named}). ` +
      "This version of Whispmind doesn't know such blocks, and its editor would delete them. Nothing was changed: go on with the Nootion release you had, " +
      "or take these blocks out there with Shift+Tab, stop it and start Whispmind again.",
  );
}

/** Opens (or creates) the SQLite database and applies pending migrations. Use ":memory:" in tests. */
export function openDb(file: string): Db {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const sqlite = new Database(file);
  try {
    refuseUnknownBlocks(sqlite);
  } catch (err) {
    sqlite.close();
    throw err;
  }
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  const db = drizzle(sqlite, { schema }) as Db;
  applyMigrations(db, findMigrationsDir());
  return db;
}

export { schema };
