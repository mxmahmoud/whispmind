import { eq } from "drizzle-orm";
import { DEFAULT_INSTANCE_SETTINGS, instanceSettingsInput, setAppName, type InstanceSettings } from "@whispmind/shared";
import type { Db } from "./db/index.js";
import { instanceSettings } from "./db/schema.js";

const ROW = "default";

/**
 * What an unreadable settings row stands for: the defaults, except that nothing an administrator has to turn on to let
 * the server fetch addresses is on. Image imports stay off whatever their default.
 */
function unreadable(): InstanceSettings {
  return { ...DEFAULT_INSTANCE_SETTINGS, imageImports: false };
}

/** The server-wide choices of administrators; the defaults until they change one. */
export function getInstanceSettings(db: Db): InstanceSettings {
  const row = db.select().from(instanceSettings).where(eq(instanceSettings.id, ROW)).get();
  const parsed = instanceSettingsInput.safeParse(row?.config ?? {});
  return parsed.success ? parsed.data : unreadable();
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
