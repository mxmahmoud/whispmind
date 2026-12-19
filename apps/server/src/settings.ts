import { eq } from "drizzle-orm";
import { DEFAULT_INSTANCE_SETTINGS, instanceSettingsInput, setAppName, type InstanceSettings } from "@whispmind/shared";
import type { Db } from "./db/index.js";
import { instanceSettings } from "./db/schema.js";

const ROW = "default";

/**
 * What an unreadable settings row stands for: the defaults, except that the server fetches no more addresses than the
 * administrator allowed and deletes no file on its own. Image imports and the deletion of unused files stay off, and
 * webhooks stay off unless the row plainly has them on (or is silent).
 */
function unreadable(stored: unknown): InstanceSettings {
  const webhooks = stored && typeof stored === "object" && "webhooks" in stored ? (stored as { webhooks: unknown }).webhooks === true : true;
  return { ...DEFAULT_INSTANCE_SETTINGS, imageImports: false, deleteUnusedFiles: false, webhooks };
}

/** The server-wide choices of administrators; the defaults until they change one. */
export function getInstanceSettings(db: Db): InstanceSettings {
  const row = db.select().from(instanceSettings).where(eq(instanceSettings.id, ROW)).get();
  const parsed = instanceSettingsInput.safeParse(row?.config ?? {});
  return parsed.success ? parsed.data : unreadable(row?.config);
}

export function saveInstanceSettings(db: Db, input: InstanceSettings): InstanceSettings {
  db.insert(instanceSettings)
    .values({ id: ROW, config: input })
    .onConflictDoUpdate({ target: instanceSettings.id, set: { config: input, updatedAt: new Date() } })
    .run();
  const saved = getInstanceSettings(db);
  // Texts say the instance's name from now on (see setAppName).
  setAppName(saved.appName);
  return saved;
}

/** Hands the saved name to t(), when the server starts. */
export function loadAppName(db: Db): void {
  setAppName(getInstanceSettings(db).appName);
}
