import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { getTableName, is } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { getTableConfig, getViewConfig, SQLiteColumn, SQLiteTable, SQLiteView } from "drizzle-orm/sqlite-core";
import { afterEach, expect, it } from "vitest";
import { applyMigrations, UPSTREAM_EQUIVALENTS } from "../src/db/index.js";
import * as schema from "../src/db/schema.js";

const migrations = fileURLToPath(new URL("../migrations/", import.meta.url));
const journal = JSON.parse(fs.readFileSync(path.join(migrations, "meta/_journal.json"), "utf8"));
type Entry = { idx: number; version: string; when: number; tag: string; breakpoints: boolean };
const entries: Entry[] = journal.entries;
const hashes = readMigrationFiles({ migrationsFolder: migrations }).map((m) => m.hash);
const position = (tag: string) => entries.findIndex((e) => e.tag === tag);
const hashOf = (tag: string) => hashes[position(tag)];

const LAST_SHARED = "0050_database_description";
// The last migration of this fork before it merged upstream develop.
const LAST_FORK = "0062_download_tickets";
// The last migration of release 6.3.6.
const LAST_636 = "0089_devices";
// Upstream (develop) numbers the cover search migration 0051, then the nine below, with these dates and files. This
// fork runs the same files, unchanged, as 0063-0071, after its own migrations.
const UPSTREAM_COVER = {
  tag: "0051_cover_search",
  when: 1796025359371,
  fork: "0058_cover_search",
  file: fileURLToPath(new URL("./fixtures/migrations/original-0051_cover_search.sql", import.meta.url)),
};
const UPSTREAM_DEVELOP = [
  { tag: "0052_page_font", when: 1796846398888, fork: "0063_page_font", hash: "aad892389c7b7e275ace10953c2dc73b8c0b8b208eef374879e8c60bfc25c655" },
  { tag: "0053_custom_themes", when: 1796849412883, fork: "0064_custom_themes", hash: "e3c1902493e02611268b72ea441c6ba301938923058590b201c6d3cf971465dc" },
  { tag: "0054_daily_notes", when: 1796970749723, fork: "0065_daily_notes", hash: "4818cf2b35514700db12159a560c4f0901d6c9dae40ae2b421912bf84d820d61" },
  { tag: "0055_server_templates", when: 1796972829455, fork: "0066_server_templates", hash: "0c97bc2e73358fd2fb4fb761679be7854e6544945be05a1d157a7919962b41a7" },
  { tag: "0056_local_graph", when: 1796974750340, fork: "0067_local_graph", hash: "f30c56d848fa80038f5f7bacd3267b76c9145dc809a248b46e5d8d8b4a50706b" },
  { tag: "0057_public_sites", when: 1796976032027, fork: "0068_public_sites", hash: "f531bd599ba4c82a48e1e4b295c10422efbe0ca9e5648ed9e22fffdd0f56fbad" },
  { tag: "0058_block_restore", when: 1796988106749, fork: "0069_block_restore", hash: "ce58396be62bda9b59d29a85ac1461fe0ae77ead5b97b0bd3786325c235e93f5" },
  { tag: "0059_database_forms", when: 1797074506749, fork: "0070_database_forms", hash: "ae8de50b741a3034565d8f401b7c0279e366489c0ee538a83ef6574015b755a8" },
  { tag: "0060_pdf_annotations", when: 1797160906749, fork: "0071_pdf_annotations", hash: "42c45faac0fed6b3c8dff6a8f40a712e2ad81395d27ca638f78e05a9e724a9ac" },
];
// Upstream's later migrations, by the name this fork keeps for them whatever number they get here: the same files, with
// upstream's dates, after the fork's newest.
const UPSTREAM_LATER = [
  { tag: "0061_page_properties", when: 1797363288769, name: "page_properties", hash: "b61970a0c0fffbb448e31a8b83b9cbe0156c994393a5f03a1fd60c7920672fd3" },
  { tag: "0062_name_new_pages", when: 1797365607016, name: "name_new_pages", hash: "51efbc97dc0f71095f456dfdcae852eef0433d083fdc19e6e807b0ade0330865" },
];
const forkTag = (name: string) => entries.find((e) => e.tag.replace(/^\d+_/, "") === name)!.tag;
// The original's release 6.1.0 adds a table of the files nothing shows any more, for a sweep that deletes them. This
// fork ships the same file, with the same date, as 0076_unused_attachments: a data folder of 6.1.0 already ran it.
const UPSTREAM_UNUSED = {
  tag: "0063_unused_attachments",
  when: 1797623184699,
  file: fileURLToPath(new URL("./fixtures/migrations/original-0063_unused_attachments.sql", import.meta.url)),
};

// The original's release 6.3.0 writes the search text of pages again. This fork ships the same file as 0085_search_nested_blocks.
const UPSTREAM_SEARCH = { tag: "0064_search_nested_blocks", when: 1798112767607, hash: "cc679b3d666e64c2e5bb439c33c766e56bf2434cfbfbe5c4805e87e5659f4de7" };
// One more of its 6.3.0, for a column that this fork doesn't have.
const UPSTREAM_CONFIG_HASH = { tag: "0065_public_form_config_hash", when: 1798112767608, sql: "ALTER TABLE `public_forms` ADD `config_hash` text;" };
// The original's release 6.4.0 adds a personal setting. This fork ships the same file, with the same date, as 0090_full_width_pages.
const UPSTREAM_FULL_WIDTH = { tag: "0066_full_width_pages", when: 1798406793315, hash: "88bbd1d68c1c7f83d5da0f6e727a28b038f3d2f3857558cbf12584260a34f746" };
// Another one of its, for the currency of new columns: here the same file, with the same date, is 0100_default_currency.
const UPSTREAM_CURRENCY = { tag: "0069_default_currency", when: 1798800570709, hash: "795e1359e1b1f2ad585d10b1b1a83c7f56429d2eb47eaa3bf22cf4ac8dc788cb" };
// After it, the original notes which agent wrote a comment, as 0095_comment_agent does here, and which one settled it.
const UPSTREAM_AGENTS = {
  tag: "0067_comment_agents",
  when: 1798570361720,
  sql: "ALTER TABLE `comment_threads` ADD `resolved_agent` text;--> statement-breakpoint\nALTER TABLE `comments` ADD `agent` text;",
};
// Its keyboard shortcuts of a person's own are 0102_user_shortcuts here, the same file with the same date.
const UPSTREAM_SHORTCUTS = { tag: "0068_user_shortcuts", when: 1798799877653, hash: "b6d9deb02835eba225c3d09e9fb397b2d633bc61fa259a06a4882e6c524ed4e8" };

// The other fork of the original (borotj/Nootion) stores the spaces of what a token set up. This fork ships the same file with the same
// date as 0091_token_spaces.
const OTHER_SPACES = { tag: "0076_token_spaces", when: 1798414223052, hash: "f914c3af4b68732f8752cc56f4e2b26d3edb7297224ba58071ae701b3e263c63" };

const dirs: string[] = [];
const dbs: Database.Database[] = [];
afterEach(() => {
  dbs.splice(0).forEach((db) => db.close());
  dirs.splice(0).forEach((dir) => fs.rmSync(dir, { recursive: true, force: true }));
});

function open(): ReturnType<typeof drizzle> & { $client: Database.Database } {
  const sqlite = new Database(":memory:");
  dbs.push(sqlite);
  sqlite.pragma("foreign_keys = ON");
  return drizzle(sqlite);
}

/** A database migrated from scratch with this fork's migrations. */
function fresh(): Database.Database {
  const db = open();
  applyMigrations(db, migrations);
  return db.$client;
}

/** A migrations folder whose journal lists `list`, with `files` written over (or next to) this fork's SQL files. */
function folderWith(list: Omit<Entry, "idx">[], files: Record<string, string | Buffer> = {}): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "merged-migrations-"));
  dirs.push(dir);
  fs.cpSync(migrations, dir, { recursive: true, filter: (source) => !source.endsWith("_snapshot.json") });
  for (const [tag, sql] of Object.entries(files)) fs.writeFileSync(path.join(dir, `${tag}.sql`), sql);
  fs.writeFileSync(path.join(dir, "meta/_journal.json"), JSON.stringify({ ...journal, entries: list.map((entry, idx) => ({ ...entry, idx })) }));
  return dir;
}

const upTo = (tag: string) => entries.slice(0, position(tag) + 1);
const sha256 = (text: string | Buffer) => crypto.createHash("sha256").update(text).digest("hex");
const crlf = (text: string | Buffer) => text.toString().replace(/\r?\n/g, "\r\n");

/** `dir` with the line endings of every SQL file turned into CRLF, as a Windows checkout has them. */
function withCrlf(dir: string): string {
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith(".sql"))) {
    fs.writeFileSync(path.join(dir, file), crlf(fs.readFileSync(path.join(dir, file))));
  }
  return dir;
}

/**
 * The migrations of upstream develop: the shared ones, upstream's 0051_cover_search, then its nine own files under
 * their upstream tags and dates; with `later`, the files it added since as well.
 */
function upstreamDevelopFolder(later = false): string {
  const upstream = (tag: string, when: number) => ({ version: "6", when, tag, breakpoints: true });
  const more = later ? UPSTREAM_LATER : [];
  return folderWith(
    [
      ...upTo(LAST_SHARED),
      upstream(UPSTREAM_COVER.tag, UPSTREAM_COVER.when),
      ...UPSTREAM_DEVELOP.map(({ tag, when }) => upstream(tag, when)),
      ...more.map(({ tag, when }) => upstream(tag, when)),
    ],
    {
      [UPSTREAM_COVER.tag]: fs.readFileSync(UPSTREAM_COVER.file),
      ...Object.fromEntries(UPSTREAM_DEVELOP.map(({ tag, fork }) => [tag, fs.readFileSync(path.join(migrations, `${fork}.sql`))])),
      ...Object.fromEntries(more.map(({ tag, name }) => [tag, fs.readFileSync(path.join(migrations, `${forkTag(name)}.sql`))])),
    },
  );
}

const recorded = (db: Database.Database) =>
  db.prepare<[], { hash: string; created_at: number }>("SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at").all();
const tables = (db: Database.Database) =>
  db.prepare<[], { name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map((t) => t.name);
const changes = (db: Database.Database) => db.prepare<[], { n: number }>("SELECT total_changes() AS n").get()!.n;

type ColumnRow = { name: string; type: string; notnull: number; dflt_value: string | null; pk: number };
type IndexRow = { name: string; unique: number; origin: string; partial: number };
type ForeignKeyRow = { id: number; seq: number; table: string; from: string; to: string | null; on_update: string; on_delete: string };
const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name);
const oneLine = (sql: string | null) => (sql ?? "").replace(/\s+/g, " ").trim();

function indexes(sqlite: Database.Database, table: string) {
  return (sqlite.pragma(`index_list("${table}")`) as IndexRow[])
    .map(({ name, unique, origin, partial }) => ({
      name,
      unique,
      origin,
      partial,
      columns: (sqlite.pragma(`index_info("${name}")`) as { seqno: number; name: string | null }[]).sort((a, b) => a.seqno - b.seqno).map((c) => c.name),
    }))
    .sort(byName);
}

function foreignKeys(sqlite: Database.Database, table: string): string[] {
  const rows = sqlite.pragma(`foreign_key_list("${table}")`) as ForeignKeyRow[];
  return [...new Set(rows.map((row) => row.id))]
    .map((id) => {
      const parts = rows.filter((row) => row.id === id).sort((a, b) => a.seq - b.seq);
      return `(${parts.map((p) => p.from).join(",")}) -> ${parts[0].table}(${parts.map((p) => p.to).join(",")}) on delete ${parts[0].on_delete.toLowerCase()}`;
    })
    .sort();
}

/**
 * Everything a database's schema holds, compared by meaning rather than by CREATE text, which depends on the order of
 * the ALTER TABLE statements: per table its columns, indexes and foreign keys; triggers and views. The table of
 * applied migrations is compared through recorded().
 */
function structure(sqlite: Database.Database) {
  const objects = sqlite
    .prepare<[], { type: string; name: string; tbl_name: string; sql: string | null }>(
      "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name <> '__drizzle_migrations' ORDER BY name",
    )
    .all();
  return {
    tables: Object.fromEntries(
      objects
        .filter((o) => o.type === "table")
        .map(({ name }) => [
          name,
          {
            columns: (sqlite.pragma(`table_info("${name}")`) as ColumnRow[]).map(({ name, type, notnull, dflt_value, pk }) => ({ name, type, notnull, dflt_value, pk })).sort(byName),
            indexes: indexes(sqlite, name),
            foreignKeys: foreignKeys(sqlite, name),
          },
        ]),
    ),
    triggers: objects.filter((o) => o.type === "trigger").map(({ name, tbl_name, sql }) => ({ name, table: tbl_name, sql: oneLine(sql) })),
    views: objects.filter((o) => o.type === "view").map(({ name, sql }) => ({ name, sql: oneLine(sql) })),
  };
}

type Shape = { columns: { name: string; type: string; notNull: boolean; hasDefault: boolean; primaryKey: boolean }[]; indexes: string[]; foreignKeys: string[] };

/** The tables and views a migrated database holds, in the terms schema.ts declares them (search indexes and Drizzle's own table left out). */
function databaseShape(sqlite: Database.Database): { tables: Record<string, Shape>; views: string[] } {
  const objects = sqlite.prepare<[], { type: string; name: string; sql: string | null }>("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'").all();
  const virtual = objects.filter((o) => o.type === "table" && /^CREATE VIRTUAL TABLE/i.test(o.sql ?? "")).map((o) => o.name);
  const names = objects
    .filter((o) => o.type === "table" && o.name !== "__drizzle_migrations" && !virtual.some((v) => o.name === v || o.name.startsWith(`${v}_`)))
    .map((o) => o.name);
  const shape = (name: string): Shape => ({
    columns: (sqlite.pragma(`table_info("${name}")`) as ColumnRow[])
      .map((c) => ({ name: c.name, type: c.type.toLowerCase(), notNull: c.notnull === 1, hasDefault: c.dflt_value !== null, primaryKey: c.pk > 0 }))
      .sort(byName),
    indexes: indexes(sqlite, name)
      .filter((index) => index.origin === "c")
      .map((index) => `${index.name} ${index.unique ? "unique " : ""}(${index.columns.join(",")})`)
      .sort(),
    foreignKeys: foreignKeys(sqlite, name),
  });
  return {
    tables: Object.fromEntries(names.map((name) => [name, shape(name)])),
    views: objects
      .filter((o) => o.type === "view")
      .map((o) => o.name)
      .sort(),
  };
}

/** The tables and views schema.ts declares, in the shape databaseShape() reads. */
function schemaShape(): { tables: Record<string, Shape>; views: string[] } {
  const values: unknown[] = Object.values(schema);
  const shape = (table: SQLiteTable): [string, Shape] => {
    const config = getTableConfig(table);
    const composite = new Set(config.primaryKeys.flatMap((key) => key.columns.map((column) => column.name)));
    return [
      config.name,
      {
        columns: config.columns
          .map((column) => ({
            name: column.name,
            type: column.getSQLType(),
            notNull: column.notNull,
            hasDefault: column.default !== undefined,
            primaryKey: column.primary || composite.has(column.name),
          }))
          .sort(byName),
        indexes: [
          ...config.indexes.map(({ config: index }) => `${index.name} ${index.unique ? "unique " : ""}(${index.columns.map((c) => (is(c, SQLiteColumn) ? c.name : "?")).join(",")})`),
          ...config.columns.filter((column) => column.isUnique).map((column) => `${column.uniqueName} unique (${column.name})`),
        ].sort(),
        foreignKeys: config.foreignKeys
          .map((key) => {
            const { columns, foreignTable, foreignColumns } = key.reference();
            return `(${columns.map((c) => c.name).join(",")}) -> ${getTableName(foreignTable)}(${foreignColumns.map((c) => c.name).join(",")}) on delete ${key.onDelete ?? "no action"}`;
          })
          .sort(),
      },
    ];
  };
  return {
    tables: Object.fromEntries(values.filter((value): value is SQLiteTable => is(value, SQLiteTable)).map(shape)),
    views: values
      .filter((value): value is SQLiteView => is(value, SQLiteView))
      .map((view) => getViewConfig(view).name)
      .sort(),
  };
}

it("runs upstream develop's nine migrations, unchanged, right after the fork's", () => {
  const at = position(LAST_FORK);
  expect(entries.slice(at + 1, at + 1 + UPSTREAM_DEVELOP.length).map((e) => e.tag)).toEqual(UPSTREAM_DEVELOP.map((m) => m.fork));
  // Same bytes as upstream's files: a database that ran them upstream already holds their hashes.
  expect(UPSTREAM_DEVELOP.map((m) => hashOf(m.fork))).toEqual(UPSTREAM_DEVELOP.map((m) => m.hash));
  // Upstream's cover search file, with LF and with CRLF line endings.
  const upstreamCover = fs.readFileSync(UPSTREAM_COVER.file);
  expect(UPSTREAM_EQUIVALENTS[UPSTREAM_COVER.fork]).toEqual([sha256(upstreamCover), sha256(crlf(upstreamCover))]);
});

it("gives each migration a text of its own: a second file with the same text would pass for applied and never run", () => {
  const texts = entries.map(({ tag }) => fs.readFileSync(path.join(migrations, `${tag}.sql`), "utf8").replace(/\r\n/g, "\n"));
  expect(new Set(texts).size).toBe(entries.length);
});

it("gives a new database every migration, in journal order, and the schema that schema.ts declares", () => {
  const db = fresh();
  expect(recorded(db)).toEqual(entries.map((entry, i) => ({ hash: hashes[i], created_at: entry.when })));
  expect(databaseShape(db)).toEqual(schemaShape());
  expect(db.pragma("foreign_key_check")).toEqual([]);
});

it("upgrades a database of this fork from before the merge by running only the migrations after it", () => {
  const db = open();
  migrate(db, { migrationsFolder: folderWith(upTo(LAST_FORK)) });
  db.$client.exec(`
    INSERT INTO workspaces (id, name, kind) VALUES ('w', 'Synthetic', 'shared');
    INSERT INTO pages (id, workspace_id, cover_credit) VALUES ('p', 'w', '{"name":"Example"}');
  `);
  const before = recorded(db.$client);

  applyMigrations(db, migrations);

  const after = position(LAST_FORK) + 1;
  expect(recorded(db.$client)).toEqual([...before, ...entries.slice(after).map((entry, i) => ({ hash: hashes[after + i], created_at: entry.when }))]);
  expect(structure(db.$client)).toEqual(structure(fresh()));
  expect(db.$client.prepare("SELECT cover_credit, font, journal_date FROM pages WHERE id = 'p'").get()).toEqual({
    cover_credit: '{"name":"Example"}',
    font: null,
    journal_date: null,
  });
  expect(db.$client.pragma("foreign_key_check")).toEqual([]);
});

it("upgrades a database from upstream develop: runs the fork's migrations, records 0058_cover_search through its equivalent, keeps the data", () => {
  const db = open();
  migrate(db, { migrationsFolder: upstreamDevelopFolder() });
  // What Drizzle recorded upstream: its cover search file, then the nine files this fork runs as 0063-0071.
  expect(recorded(db.$client).slice(-1 - UPSTREAM_DEVELOP.length)).toEqual([
    { hash: UPSTREAM_EQUIVALENTS[UPSTREAM_COVER.fork][0], created_at: UPSTREAM_COVER.when },
    ...UPSTREAM_DEVELOP.map(({ hash, when }) => ({ hash, created_at: when })),
  ]);
  db.$client.exec(`
    INSERT INTO users (id, email, name, password_hash, themes, daily_notes, pdf_preview) VALUES ('u', 'user@example.org', 'Synthetic', 'x', '[{"id":"t"}]', 1, 0);
    INSERT INTO workspaces (id, name, kind) VALUES ('w', 'Synthetic', 'shared');
    INSERT INTO pages (id, workspace_id, cover_credit, font, journal_date) VALUES ('p', 'w', '{"name":"Example"}', 'serif', '2026-12-11');
    INSERT INTO cover_search_settings (id, config, updated_at) VALUES ('default', '{}', 0);
    INSERT INTO database_forms (database_id, token, config, user_id) VALUES ('p', 'synthetic', '{}', 'u');
    INSERT INTO attachments (id, page_id, filename, mime_type, size, created_by) VALUES ('a', 'p', 'synthetic.pdf', 'application/pdf', 1, 'u');
    INSERT INTO comment_threads (id, page_id, quote) VALUES ('th', 'p', 'Synthetic words');
    INSERT INTO pdf_highlights (id, attachment_id, page, rects, text, color, thread_id, created_by)
      VALUES ('h', 'a', 2, '[{"x":0.1,"y":0.2,"w":0.3,"h":0.02}]', 'Synthetic words', 'green', 'th', 'u');
  `);
  // Drizzle's own migrator runs only the migrations dated after upstream's newest (0072 onward), never the fork's
  // older ones such as bulk_row_receipts. So it can't go on to 0094, which adds a column to a table of one of those.
  migrate(db, { migrationsFolder: folderWith(upTo("0093_ai_run_tokens")) });
  expect(tables(db.$client)).not.toContain("bulk_row_receipts");

  applyMigrations(db, migrations);

  // Every migration recorded once; the upstream cover search file stays recorded next to the fork's copy, which didn't run again.
  expect(
    recorded(db.$client)
      .map((r) => r.hash)
      .sort(),
  ).toEqual([...hashes, UPSTREAM_EQUIVALENTS[UPSTREAM_COVER.fork][0]].sort());
  expect(structure(db.$client)).toEqual(structure(fresh()));
  expect(db.$client.prepare("SELECT cover_credit, font, journal_date FROM pages WHERE id = 'p'").get()).toEqual({
    cover_credit: '{"name":"Example"}',
    font: "serif",
    journal_date: "2026-12-11",
  });
  expect(db.$client.prepare("SELECT themes, daily_notes, pdf_preview FROM users WHERE id = 'u'").get()).toEqual({ themes: '[{"id":"t"}]', daily_notes: 1, pdf_preview: 0 });
  expect(db.$client.prepare("SELECT count(*) AS n FROM cover_search_settings").get()).toEqual({ n: 1 });
  expect(db.$client.prepare("SELECT count(*) AS n FROM database_forms").get()).toEqual({ n: 1 });
  expect(db.$client.prepare("SELECT attachment_id, page, rects, text, color, thread_id, created_by FROM pdf_highlights").all()).toEqual([
    { attachment_id: "a", page: 2, rects: '[{"x":0.1,"y":0.2,"w":0.3,"h":0.02}]', text: "Synthetic words", color: "green", thread_id: "th", created_by: "u" },
  ]);
  expect(db.$client.prepare("SELECT count(*) AS n FROM bulk_receipt_state").get()).toEqual({ n: 1 });
  expect(db.$client.pragma("foreign_key_check")).toEqual([]);
});

it("runs upstream's later migrations unchanged, and only records them in a database that ran them upstream", () => {
  // Same bytes and dates as upstream's files, after everything the fork had.
  for (const m of UPSTREAM_LATER) {
    expect(hashOf(forkTag(m.name))).toBe(m.hash);
    expect(entries[position(forkTag(m.name))].when).toBe(m.when);
    expect(position(forkTag(m.name))).toBeGreaterThan(position(UPSTREAM_DEVELOP[UPSTREAM_DEVELOP.length - 1].fork));
  }
  const db = open();
  migrate(db, { migrationsFolder: upstreamDevelopFolder(true) });
  expect(recorded(db.$client).slice(-UPSTREAM_LATER.length)).toEqual(UPSTREAM_LATER.map(({ hash, when }) => ({ hash, created_at: when })));
  db.$client.exec(`
    INSERT INTO users (id, email, name, password_hash, page_properties, name_new_pages) VALUES ('u', 'user@example.org', 'Synthetic', 'x', 'collapsed', 0);
    INSERT INTO workspaces (id, name, kind) VALUES ('w', 'Synthetic', 'shared');
    INSERT INTO pages (id, workspace_id, kind, properties_display) VALUES ('p', 'w', 'row', 'hidden');
  `);

  applyMigrations(db, migrations);

  // Every migration recorded once (next to upstream's cover search file): the later ones did not run a second time.
  expect(
    recorded(db.$client)
      .map((r) => r.hash)
      .sort(),
  ).toEqual([...hashes, UPSTREAM_EQUIVALENTS[UPSTREAM_COVER.fork][0]].sort());
  expect(structure(db.$client)).toEqual(structure(fresh()));
  expect(db.$client.prepare("SELECT page_properties, name_new_pages FROM users WHERE id = 'u'").get()).toEqual({ page_properties: "collapsed", name_new_pages: 0 });
  expect(db.$client.prepare("SELECT properties_display FROM pages WHERE id = 'p'").get()).toEqual({ properties_display: "hidden" });
  expect(db.$client.pragma("foreign_key_check")).toEqual([]);
});

it("upgrades a data folder of the original's 6.1.0, whose table of unused files is this fork's own", () => {
  // The original's file, byte for byte, with its date.
  expect(hashOf(forkTag("unused_attachments"))).toBe(sha256(fs.readFileSync(UPSTREAM_UNUSED.file)));
  expect(entries[position(forkTag("unused_attachments"))].when).toBe(UPSTREAM_UNUSED.when);
  const dir = upstreamDevelopFolder(true);
  const journalFile = path.join(dir, "meta/_journal.json");
  const upstream = JSON.parse(fs.readFileSync(journalFile, "utf8"));
  upstream.entries.push({ idx: upstream.entries.length, version: "6", when: UPSTREAM_UNUSED.when, tag: UPSTREAM_UNUSED.tag, breakpoints: true });
  fs.writeFileSync(journalFile, JSON.stringify(upstream));
  fs.copyFileSync(UPSTREAM_UNUSED.file, path.join(dir, `${UPSTREAM_UNUSED.tag}.sql`));
  const db = open();
  migrate(db, { migrationsFolder: dir });
  expect(tables(db.$client)).toContain("attachment_unused");

  applyMigrations(db, migrations);

  // Every migration recorded once (next to upstream's cover search file): the original's 0063 is this fork's 0076, which
  // did not run a second time.
  expect(
    recorded(db.$client)
      .map((r) => r.hash)
      .sort(),
  ).toEqual([...hashes, UPSTREAM_EQUIVALENTS[UPSTREAM_COVER.fork][0]].sort());
  // The schema is exactly a fresh database's.
  expect(structure(db.$client)).toEqual(structure(fresh()));
  expect(structure(db.$client).tables.attachment_unused?.foreignKeys).toEqual(["(attachment_id) -> attachments(id) on delete cascade"]);
  expect(db.$client.pragma("foreign_key_check")).toEqual([]);
  // A second start changes nothing.
  const before = changes(db.$client);
  applyMigrations(db, migrations);
  expect(changes(db.$client)).toBe(before);
});

it("doesn't run the original's 6.3.0 migration of the search text a second time, although its number and date are others here", () => {
  // Its file, byte for byte. Its date is before that of this fork's newest migration then, so it can't be kept.
  const tag = forkTag("search_nested_blocks");
  expect(hashOf(tag)).toBe(UPSTREAM_SEARCH.hash);
  const dir = upstreamDevelopFolder(true);
  const journalFile = path.join(dir, "meta/_journal.json");
  const upstream = JSON.parse(fs.readFileSync(journalFile, "utf8"));
  for (const { tag, when } of [UPSTREAM_UNUSED, UPSTREAM_SEARCH]) upstream.entries.push({ idx: upstream.entries.length, version: "6", when, tag, breakpoints: true });
  fs.writeFileSync(journalFile, JSON.stringify(upstream));
  fs.copyFileSync(UPSTREAM_UNUSED.file, path.join(dir, `${UPSTREAM_UNUSED.tag}.sql`));
  fs.copyFileSync(path.join(migrations, `${tag}.sql`), path.join(dir, `${UPSTREAM_SEARCH.tag}.sql`));
  const db = open();
  migrate(db, { migrationsFolder: dir });
  // Written again there already: it isn't noted anew.
  db.$client.exec(`
    INSERT INTO workspaces (id, name, kind) VALUES ('w', 'Synthetic', 'shared');
    INSERT INTO pages (id, workspace_id, content_json) VALUES ('p', 'w', '{"type":"doc","content":[{"type":"blockquote"}]}');
  `);

  applyMigrations(db, migrations);

  expect(recorded(db.$client).map((r) => r.hash).sort()).toEqual([...hashes, UPSTREAM_EQUIVALENTS[UPSTREAM_COVER.fork][0]].sort());
  expect(structure(db.$client)).toEqual(structure(fresh()));
  expect(db.$client.prepare("SELECT count(*) AS n FROM content_text_stale").get()).toEqual({ n: 0 });
  expect(db.$client.pragma("foreign_key_check")).toEqual([]);
});

it("upgrades a data folder of the original from after its 6.4.0, whose personal settings it already has", () => {
  const tag = forkTag("full_width_pages");
  const keys = forkTag("user_shortcuts");
  expect([hashOf(tag), hashOf(keys)]).toEqual([UPSTREAM_FULL_WIDTH.hash, UPSTREAM_SHORTCUTS.hash]);
  expect([entries[position(tag)].when, entries[position(keys)].when]).toEqual([UPSTREAM_FULL_WIDTH.when, UPSTREAM_SHORTCUTS.when]);
  const dir = upstreamDevelopFolder(true);
  const journalFile = path.join(dir, "meta/_journal.json");
  const upstream = JSON.parse(fs.readFileSync(journalFile, "utf8"));
  for (const { tag, when } of [UPSTREAM_UNUSED, UPSTREAM_SEARCH, UPSTREAM_CONFIG_HASH, UPSTREAM_FULL_WIDTH, UPSTREAM_AGENTS, UPSTREAM_SHORTCUTS])
    upstream.entries.push({ idx: upstream.entries.length, version: "6", when, tag, breakpoints: true });
  fs.writeFileSync(journalFile, JSON.stringify(upstream));
  fs.copyFileSync(UPSTREAM_UNUSED.file, path.join(dir, `${UPSTREAM_UNUSED.tag}.sql`));
  fs.copyFileSync(path.join(migrations, `${forkTag("search_nested_blocks")}.sql`), path.join(dir, `${UPSTREAM_SEARCH.tag}.sql`));
  fs.writeFileSync(path.join(dir, `${UPSTREAM_CONFIG_HASH.tag}.sql`), UPSTREAM_CONFIG_HASH.sql);
  fs.copyFileSync(path.join(migrations, `${tag}.sql`), path.join(dir, `${UPSTREAM_FULL_WIDTH.tag}.sql`));
  expect(UPSTREAM_EQUIVALENTS[forkTag("comment_agent")]).toEqual([UPSTREAM_AGENTS.sql, crlf(UPSTREAM_AGENTS.sql)].map(sha256));
  fs.writeFileSync(path.join(dir, `${UPSTREAM_AGENTS.tag}.sql`), UPSTREAM_AGENTS.sql);
  fs.copyFileSync(path.join(migrations, `${keys}.sql`), path.join(dir, `${UPSTREAM_SHORTCUTS.tag}.sql`));
  const db = open();
  migrate(db, { migrationsFolder: dir });
  db.$client.exec(`
    INSERT INTO users (id, email, name, password_hash, full_width_pages, shortcuts) VALUES ('on', 'on@example.org', 'Synthetic', 'x', 1, '{"search":"Mod+P"}');
    INSERT INTO users (id, email, name, password_hash) VALUES ('off', 'off@example.org', 'Synthetic', 'x');
  `);

  applyMigrations(db, migrations);

  for (const { hash } of [UPSTREAM_FULL_WIDTH, UPSTREAM_SHORTCUTS]) expect(recorded(db.$client).filter((r) => r.hash === hash)).toHaveLength(1);
  expect(db.$client.prepare("SELECT id, full_width_pages AS wide, shortcuts FROM users ORDER BY id").all()).toEqual([
    { id: "off", wide: 0, shortcuts: "{}" },
    { id: "on", wide: 1, shortcuts: '{"search":"Mod+P"}' },
  ]);
  // The schema of a fresh database, but for the columns that only the original has.
  db.$client.exec("ALTER TABLE public_forms DROP COLUMN config_hash; ALTER TABLE comment_threads DROP COLUMN resolved_agent");
  expect(structure(db.$client)).toEqual(structure(fresh()));
  expect(db.$client.pragma("foreign_key_check")).toEqual([]);
});

it("keeps the currency that people chose in a data folder of the original", () => {
  const tag = forkTag("default_currency");
  expect(hashOf(tag)).toBe(UPSTREAM_CURRENCY.hash);
  expect(entries[position(tag)].when).toBe(UPSTREAM_CURRENCY.when);
  const dir = upstreamDevelopFolder(true);
  const journalFile = path.join(dir, "meta/_journal.json");
  const upstream = JSON.parse(fs.readFileSync(journalFile, "utf8"));
  upstream.entries.push({ idx: upstream.entries.length, version: "6", when: UPSTREAM_CURRENCY.when, tag: UPSTREAM_CURRENCY.tag, breakpoints: true });
  fs.writeFileSync(journalFile, JSON.stringify(upstream));
  fs.copyFileSync(path.join(migrations, `${tag}.sql`), path.join(dir, `${UPSTREAM_CURRENCY.tag}.sql`));
  const db = open();
  migrate(db, { migrationsFolder: dir });
  db.$client.exec(`
    INSERT INTO users (id, email, name, password_hash, default_currency) VALUES ('p', 'p@example.org', 'Synthetic', 'x', 'GBP');
    INSERT INTO users (id, email, name, password_hash) VALUES ('q', 'q@example.org', 'Synthetic', 'x');
  `);

  applyMigrations(db, migrations);

  expect(recorded(db.$client).filter((r) => r.hash === UPSTREAM_CURRENCY.hash)).toHaveLength(1);
  expect(db.$client.prepare("SELECT id, default_currency AS currency FROM users ORDER BY id").all()).toEqual([
    { id: "p", currency: "GBP" },
    { id: "q", currency: "EUR" },
  ]);
  expect(structure(db.$client)).toEqual(structure(fresh()));
  expect(db.$client.pragma("foreign_key_check")).toEqual([]);
});

/** A data folder of the other fork, whose migration of what a token may reach is the one that this fork ships: with a routine and a repetition. */
function otherForkWithSpaces() {
  const tag = forkTag("token_spaces");
  expect(hashOf(tag)).toBe(OTHER_SPACES.hash);
  expect(entries[position(tag)].when).toBe(OTHER_SPACES.when);
  const dir = upstreamDevelopFolder(true);
  const journalFile = path.join(dir, "meta/_journal.json");
  const other = JSON.parse(fs.readFileSync(journalFile, "utf8"));
  other.entries.push({ idx: other.entries.length, version: "6", when: OTHER_SPACES.when, tag: OTHER_SPACES.tag, breakpoints: true });
  fs.writeFileSync(journalFile, JSON.stringify(other));
  fs.copyFileSync(path.join(migrations, `${tag}.sql`), path.join(dir, `${OTHER_SPACES.tag}.sql`));
  const db = open();
  migrate(db, { migrationsFolder: dir });
  db.$client.exec(`
    INSERT INTO users (id, email, name, password_hash) VALUES ('u', 'user@example.org', 'Synthetic', 'x');
    INSERT INTO workspaces (id, name, kind) VALUES ('w', 'Synthetic', 'shared');
    INSERT INTO pages (id, workspace_id, kind) VALUES ('d', 'w', 'database');
    INSERT INTO automations (id, database_id, trigger, steps, created_by, spaces) VALUES ('a', 'd', '{}', '[]', 'u', '["w"]');
    INSERT INTO recurrences (template_id, rule, created_by, spaces) VALUES ('d', '{}', 'u', '["w"]');
  `);
  return db;
}

it("keeps the spaces of what a token set up in a data folder of the other fork, whose migration of them is this one", () => {
  const db = otherForkWithSpaces();

  applyMigrations(db, migrations);

  expect(recorded(db.$client).map((r) => r.hash).sort()).toEqual([...hashes, UPSTREAM_EQUIVALENTS[UPSTREAM_COVER.fork][0]].sort());
  expect(structure(db.$client)).toEqual(structure(fresh()));
  for (const table of ["automations", "recurrences"]) expect(db.$client.prepare(`SELECT spaces FROM ${table}`).all(), table).toEqual([{ spaces: '["w"]' }]);
  expect(db.$client.pragma("foreign_key_check")).toEqual([]);
});

it("gives a data folder of the other fork its column of spaces back when release 6.3.6 has run on it since and lost it", () => {
  const db = otherForkWithSpaces();
  // That release makes the table anew, knows nothing of the column, and leaves the migration that adds it recorded.
  applyMigrations(db, folderWith(upTo(LAST_636)));
  const spaces = (table: string) => db.$client.prepare(`SELECT spaces FROM ${table}`).all();
  expect(() => spaces("automations")).toThrow("no such column: spaces");

  applyMigrations(db, migrations);

  expect(drizzle(db.$client, { schema }).select().from(schema.automations).all()).toMatchObject([{ id: "a", spaces: null }]);
  // Only what release 6.3.6 made anew has lost its limits.
  expect(spaces("recurrences")).toEqual([{ spaces: '["w"]' }]);
  expect(recorded(db.$client).map((r) => r.hash).sort()).toEqual([...hashes, UPSTREAM_EQUIVALENTS[UPSTREAM_COVER.fork][0]].sort());
  expect(structure(db.$client)).toEqual(structure(fresh()));
  expect(db.$client.pragma("foreign_key_check")).toEqual([]);

  db.$client.exec(`UPDATE automations SET spaces = '["w"]'`);
  const before = changes(db.$client);
  applyMigrations(db, migrations);
  expect([changes(db.$client), spaces("automations")]).toEqual([before, [{ spaces: '["w"]' }]]);
});

it("changes nothing else in a data folder of release 6.3.6 itself, whose column of spaces comes with its migration", () => {
  const db = open();
  applyMigrations(db, folderWith(upTo(LAST_636)));
  const had = recorded(db.$client);
  db.$client.exec(`
    INSERT INTO users (id, email, name, password_hash) VALUES ('u', 'user@example.org', 'Synthetic', 'x');
    INSERT INTO automations (id, name, trigger, steps, created_by, created_at) VALUES ('a', 'Shopping', '{}', '[]', 'u', 5);
  `);
  const routines = () => db.$client.prepare("SELECT * FROM automations").all();
  const [routine] = routines() as object[];

  applyMigrations(db, migrations);

  expect(recorded(db.$client)).toEqual([...had, ...entries.slice(position(LAST_636) + 1).map((e) => ({ hash: hashOf(e.tag), created_at: e.when }))]);
  expect(routines()).toEqual([{ ...routine, spaces: null }]);
  expect(structure(db.$client)).toEqual(structure(fresh()));
});

it("does nothing when run again", () => {
  const forkDb = open();
  migrate(forkDb, { migrationsFolder: folderWith(upTo(LAST_FORK)) });
  const upstreamDb = open();
  migrate(upstreamDb, { migrationsFolder: upstreamDevelopFolder() });
  const newDb = open();
  for (const db of [newDb, forkDb, upstreamDb]) {
    applyMigrations(db, migrations);
    const before = { recorded: recorded(db.$client), structure: structure(db.$client), changes: changes(db.$client) };
    applyMigrations(db, migrations);
    expect({ recorded: recorded(db.$client), structure: structure(db.$client), changes: changes(db.$client) }).toEqual(before);
  }
});

it("skips a migration the database ran from an earlier edit of its file, by its date, as Drizzle would", () => {
  // A data folder created before a comment of the shared migrations changed: same entries and dates, other hashes.
  const shared = upTo(LAST_SHARED);
  const edited = Object.fromEntries(shared.map(({ tag }) => [tag, `-- An earlier edit.\n${fs.readFileSync(path.join(migrations, `${tag}.sql`), "utf8")}`]));
  const db = open();
  migrate(db, { migrationsFolder: folderWith(shared, edited) });
  expect(recorded(db.$client).map((r) => r.hash)).not.toEqual(hashes.slice(0, shared.length));

  applyMigrations(db, migrations);

  expect(structure(db.$client)).toEqual(structure(fresh()));
  expect(recorded(db.$client)).toHaveLength(entries.length);
});

it("recognises the migrations a database ran from files with the other line endings, whichever side came from Windows", () => {
  // Upstream develop from a Windows checkout (its desktop build), upgraded by this fork from a Linux checkout (the
  // backup restored on a server) or from a Windows one; and an upstream develop database moved to a Windows build.
  // 0063_page_font, 0064_custom_themes and 0058_cover_search are dated differently upstream: only their hashes match.
  for (const [upstream, fork] of [
    [withCrlf(upstreamDevelopFolder()), migrations],
    [withCrlf(upstreamDevelopFolder()), withCrlf(folderWith(entries))],
    [upstreamDevelopFolder(), withCrlf(folderWith(entries))],
  ]) {
    const db = open();
    migrate(db, { migrationsFolder: upstream });
    db.$client.exec(`
      INSERT INTO workspaces (id, name, kind) VALUES ('w', 'Synthetic', 'shared');
      INSERT INTO pages (id, workspace_id, font) VALUES ('p', 'w', 'serif');
      INSERT INTO cover_search_settings (id, config, updated_at) VALUES ('default', '{}', 0);
    `);

    applyMigrations(db, fork);

    // Every migration recorded once, next to upstream's cover search file.
    expect(recorded(db.$client)).toHaveLength(entries.length + 1);
    expect(structure(db.$client)).toEqual(structure(fresh()));
    expect(db.$client.prepare("SELECT font FROM pages WHERE id = 'p'").get()).toEqual({ font: "serif" });
    expect(db.$client.prepare("SELECT count(*) AS n FROM cover_search_settings").get()).toEqual({ n: 1 });
    const before = { recorded: recorded(db.$client), changes: changes(db.$client) };
    applyMigrations(db, fork);
    expect({ recorded: recorded(db.$client), changes: changes(db.$client) }).toEqual(before);
  }
});
