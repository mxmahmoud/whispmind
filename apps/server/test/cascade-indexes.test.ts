import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { expect, it } from "vitest";

const migrations = fileURLToPath(new URL("../migrations/", import.meta.url));

/** Foreign keys to `parents` with no index whose leading columns are the key: each parent deletion scans the child table. */
const unindexedForeignKeys = (sqlite: Database.Database, parents: string[]) => {
  const tables = sqlite.prepare<[], { name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND sql LIKE '%REFERENCES%'").all();
  return tables.flatMap(({ name }) => {
    const keys = sqlite.pragma(`foreign_key_list("${name}")`) as { id: number; seq: number; table: string; from: string }[];
    const leading = (sqlite.pragma(`index_list("${name}")`) as { name: string }[]).map((index) =>
      (sqlite.pragma(`index_info("${index.name}")`) as { seqno: number; name: string }[]).sort((a, b) => a.seqno - b.seqno).map((c) => c.name),
    );
    const ids = [...new Set(keys.filter((k) => parents.includes(k.table)).map((k) => k.id))];
    return ids.flatMap((id) => {
      const columns = keys
        .filter((k) => k.id === id)
        .sort((a, b) => a.seq - b.seq)
        .map((k) => k.from);
      return leading.some((index) => columns.every((column, i) => index[i] === column)) ? [] : [`${name}.${columns.join(",")}`];
    });
  });
};

const CASCADE_LOOKUPS = [
  ["favorites", "page_id"],
  ["page_visits", "page_id"],
  ["calendar_feeds", "page_id"],
  ["invitations", "page_id"],
  ["upload_tickets", "page_id"],
  ["comment_notifications", "comment_id"],
] as const;

it("indexes every foreign key reached when pages and their comments are deleted", () => {
  const sqlite = new Database(":memory:");
  try {
    migrate(drizzle(sqlite), { migrationsFolder: migrations });
    expect(unindexedForeignKeys(sqlite, ["pages", "comment_threads", "comments"])).toEqual([]);
    for (const [table, column] of CASCADE_LOOKUPS) {
      const plan = sqlite.prepare(`EXPLAIN QUERY PLAN SELECT 1 FROM ${table} WHERE ${column} = ?`).all("p") as { detail: string }[];
      expect(plan.map((step) => step.detail).join(), table).toMatch(/^SEARCH .* USING (COVERING )?INDEX /);
    }
  } finally {
    sqlite.close();
  }
});

it("adds the indexes to an existing database and keeps its rows", () => {
  const previous = fs.mkdtempSync(path.join(os.tmpdir(), "cascade-indexes-migration-"));
  const sqlite = new Database(":memory:");
  try {
    fs.cpSync(migrations, previous, { recursive: true });
    const journalPath = path.join(previous, "meta", "_journal.json");
    const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
    // Drizzle skips an entry older than the newest one applied: the previous set ends just before 0057.
    journal.entries = journal.entries.slice(0, journal.entries.findIndex((entry: { tag: string }) => entry.tag === "0057_cascade_indexes"));
    fs.writeFileSync(journalPath, JSON.stringify(journal));
    sqlite.pragma("foreign_keys = ON");
    const db = drizzle(sqlite);
    migrate(db, { migrationsFolder: previous });
    expect(unindexedForeignKeys(sqlite, ["pages", "comments"]).sort()).toEqual(CASCADE_LOOKUPS.map(([table, column]) => `${table}.${column}`).sort());
    sqlite.exec(`
      INSERT INTO users (id, email, name, password_hash) VALUES ('u', 'user@example.org', 'Synthetic', 'x');
      INSERT INTO workspaces (id, name, kind) VALUES ('w', 'Synthetic', 'shared');
      INSERT INTO pages (id, workspace_id) VALUES ('p', 'w'), ('q', 'w');
      INSERT INTO comment_threads (id, page_id) VALUES ('t', 'p');
      INSERT INTO comments (id, thread_id, author_id, body) VALUES ('c', 't', 'u', 'Synthetic');
      INSERT INTO comment_notifications (id, user_id, comment_id, kind) VALUES ('n', 'u', 'c', 'reply');
      INSERT INTO favorites (user_id, page_id, position) VALUES ('u', 'p', 0), ('u', 'q', 1);
      INSERT INTO page_visits (user_id, page_id, visited_at) VALUES ('u', 'p', 0), ('u', 'q', 0);
      INSERT INTO calendar_feeds (token, user_id, page_id, block_id) VALUES ('f', 'u', 'p', 'b');
      INSERT INTO invitations (id, token_hash, created_by, expires_at, page_id, page_role) VALUES ('i', 'h', 'u', 0, 'p', 'viewer');
      INSERT INTO upload_tickets (id, secret_hash, user_id, page_id, max_bytes, expires_at) VALUES ('k', 's', 'u', 'p', 1, 0);
    `);

    migrate(db, { migrationsFolder: migrations });

    expect(unindexedForeignKeys(sqlite, ["pages", "comments"])).toEqual([]);
    const count = (table: string) => (sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
    expect(CASCADE_LOOKUPS.map(([table]) => count(table))).toEqual([2, 2, 1, 1, 1, 1]);
    // The cascade still removes what belonged to the deleted page, and only that.
    sqlite.exec("DELETE FROM pages WHERE id = 'p'");
    expect(CASCADE_LOOKUPS.map(([table]) => count(table))).toEqual([1, 1, 0, 0, 0, 0]);
    expect(sqlite.pragma("foreign_key_check")).toEqual([]);
  } finally {
    sqlite.close();
    fs.rmSync(previous, { recursive: true, force: true });
  }
});
