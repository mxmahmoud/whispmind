import fs from "node:fs";
import path from "node:path";
import type { Db } from "./db/index.js";
import { noteOutside } from "./ai-outside.js";

/** The plugins that bring calendars into databases. Each keeps what it follows in a file `syncs.json` of its folder. */
const CALENDARS = ["caldav", "google_calendar"];

/**
 * Notes the databases of the calendars that these plugins follow, at every start: what a calendar brought in is text from outside
 * (ai-outside.ts). A plugin that runs says so itself. One that was turned off before 6.2.3 never did, and its rows are still there.
 * For a calendar that was no longer followed by then, its folder has nothing that tells.
 */
export function noteKeptCalendars(db: Db, pluginData: string): void {
  noteOutside(
    db,
    CALENDARS.flatMap((plugin) => {
      try {
        const syncs = JSON.parse(fs.readFileSync(path.join(pluginData, plugin, "syncs.json"), "utf8")) as Record<string, { databaseId?: unknown } | null>;
        return Object.values(syncs).map((s) => s?.databaseId);
      } catch {
        // Never used, or a file that the plugin can't read either.
        return [];
      }
    }),
  );
}
