import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { expect, it } from "vitest";
import { notionLinks, notionPropertyLinks, notionViewLinks } from "../src/db/schema.js";

it.each(["0053_notion_import_provenance", "0054_notion_view_provenance"])("upgrades from before %s without adopting legacy baselines and retains deleted identities", (tag) => {
  const migrations = fileURLToPath(new URL("../migrations/", import.meta.url));
  const previous = fs.mkdtempSync(path.join(os.tmpdir(), "notion-import-migration-"));
  const sqlite = new Database(":memory:");
  try {
    fs.cpSync(migrations, previous, { recursive: true });
    const journalPath = path.join(previous, "meta", "_journal.json");
    const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
    const index = journal.entries.findIndex((entry: { tag: string }) => entry.tag === tag);
    expect(index).toBeGreaterThan(0);
    journal.entries = journal.entries.slice(0, index);
    fs.writeFileSync(journalPath, JSON.stringify(journal));
    sqlite.pragma("foreign_keys = ON");
    const db = drizzle(sqlite);
    migrate(db, { migrationsFolder: previous });
    sqlite.exec("INSERT INTO workspaces (id, name, kind) VALUES ('w', 'Synthetic', 'shared')");
    sqlite.exec("INSERT INTO pages (id, workspace_id, kind) VALUES ('p', 'w', 'page'), ('d', 'w', 'database')");
    sqlite.exec("INSERT INTO database_properties (id, database_id, name, type) VALUES ('c', 'd', 'Column', 'text')");
    sqlite.exec("INSERT INTO notion_links (workspace_id, notion_id, page_id, notion_edited_at) VALUES ('w', 'source', 'p', '2024-01-01')");
    sqlite.exec("INSERT INTO notion_property_links (property_id, database_id, notion_property_id) VALUES ('c', 'd', 'source-column')");
    migrate(db, { migrationsFolder: migrations });
    expect(db.select().from(notionLinks).get()).toMatchObject({ pageId: "p", notionEditedAt: "2024-01-01", provenance: null });
    expect(db.select().from(notionPropertyLinks).get()).toMatchObject({ propertyId: "c", provenance: null });
    expect(db.select().from(notionViewLinks).all()).toEqual([]);
    sqlite.exec("DELETE FROM pages WHERE id = 'p'; DELETE FROM database_properties WHERE id = 'c'");
    expect(db.select().from(notionLinks).get()!.pageId).toBe("p");
    expect(db.select().from(notionPropertyLinks).get()!.propertyId).toBe("c");
    expect(sqlite.pragma("foreign_key_check")).toEqual([]);
  } finally {
    sqlite.close();
    fs.rmSync(previous, { recursive: true, force: true });
  }
});
