import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { expect, it } from "vitest";
import { applyMigrations } from "../src/db/index.js";

const migrations = fileURLToPath(new URL("../migrations/", import.meta.url));

it("reads the pages with a repeating to-do that is checked once more, and no other", () => {
  const previous = fs.mkdtempSync(path.join(os.tmpdir(), "migration-0096-"));
  const sqlite = new Database(":memory:");
  try {
    fs.cpSync(migrations, previous, { recursive: true });
    const journalPath = path.join(previous, "meta", "_journal.json");
    const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
    journal.entries = journal.entries.slice(0, journal.entries.findIndex((entry: { tag: string }) => entry.tag === "0096_task_repeat_at"));
    fs.writeFileSync(journalPath, JSON.stringify(journal));
    applyMigrations(drizzle(sqlite), previous);
    const page = (id: string, attrs: object) =>
      sqlite.prepare("INSERT INTO pages (id, workspace_id, content_json) VALUES (?, 'w', ?)").run(id, JSON.stringify({ type: "doc", content: [{ type: "taskList", content: [{ type: "taskItem", attrs }] }] }));
    sqlite.exec("INSERT INTO workspaces (id, name, kind) VALUES ('w', 'Home', 'team')");
    page("waits", { checked: true, repeat: "1d", repeatAt: "2027-01-01" });
    page("open", { checked: false, repeat: "1d", repeatAt: null });
    // Read by the version before.
    sqlite.exec("DELETE FROM page_tasks_stale; INSERT INTO page_tasks (page_id, position, text, checked, repeat) VALUES ('waits', 0, 'Water', 1, '1d')");

    applyMigrations(drizzle(sqlite), migrations);
    expect(sqlite.prepare("SELECT page_id FROM page_tasks_stale").pluck().all()).toEqual(["waits"]);
    expect(sqlite.prepare("SELECT text, repeat_at FROM page_tasks").all()).toEqual([{ text: "Water", repeat_at: null }]);
  } finally {
    sqlite.close();
    fs.rmSync(previous, { recursive: true, force: true });
  }
});
