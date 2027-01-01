import { eq } from "drizzle-orm";
import { DEFAULT_INSTANCE_SETTINGS, instanceSettingsInput, setAppName, t, type InstanceSettings } from "@whispmind/shared";
import type { Db } from "./db/index.js";
import { instanceSettings } from "./db/schema.js";
import { HttpError } from "./http.js";
import { webDomain } from "./ai-web.js";

const ROW = "default";

/** What to tell when the settings of a server (its database) are saved: see watchInstanceSettings. */
const watchers = new WeakMap<Db, Set<() => void>>();

/**
 * Calls `listener` each time this server's settings are saved, for work that must stop or start with them. It runs
 * during the save: it must be quick and not throw. Gives a way to stop listening.
 */
export function watchInstanceSettings(db: Db, listener: () => void): () => void {
  let listeners = watchers.get(db);
  if (!listeners) watchers.set(db, (listeners = new Set()));
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/**
 * What an unreadable settings row stands for: the defaults, except that the server fetches no more addresses than the
 * administrator allowed and deletes no file on its own. Image imports and the deletion of unused files stay off, and
 * webhooks stay off unless the row plainly has them on (or is silent). AI runs, and all they may do, stay off.
 */
function unreadable(stored: unknown): InstanceSettings {
  const webhooks = stored && typeof stored === "object" && "webhooks" in stored ? (stored as { webhooks: unknown }).webhooks === true : true;
  return {
    ...DEFAULT_INSTANCE_SETTINGS,
    imageImports: false,
    appDocuments: false,
    deleteUnusedFiles: false,
    webhooks,
    aiRuns: false,
    aiAutomations: false,
    aiRunGuests: false,
    aiWeb: false,
  };
}

/** The server-wide choices of administrators; the defaults until they change one. */
export function getInstanceSettings(db: Db): InstanceSettings {
  const row = db.select().from(instanceSettings).where(eq(instanceSettings.id, ROW)).get();
  const parsed = instanceSettingsInput.safeParse(row?.config ?? {});
  return parsed.success ? parsed.data : unreadable(row?.config);
}

/**
 * Refuses an entry of the AI web domain lists that doesn't read as a domain or an address: the page reader would skip
 * it without a word, and a mistyped denied domain would then be read.
 */
function checkWebLists(input: InstanceSettings) {
  for (const field of ["aiWebAllow", "aiWebDeny"] as const) {
    const entry = input[field].find((e) => webDomain(e) === null);
    if (entry !== undefined) throw new HttpError(400, "invalid_input", t("error.invalidField", { field, message: t("error.aiWebDomain", { entry }) }));
  }
}

export function saveInstanceSettings(db: Db, input: InstanceSettings): InstanceSettings {
  checkWebLists(input);
  db.insert(instanceSettings)
    .values({ id: ROW, config: input })
    .onConflictDoUpdate({ target: instanceSettings.id, set: { config: input, updatedAt: new Date() } })
    .run();
  const saved = getInstanceSettings(db);
  // Texts say the instance's name from now on (see setAppName).
  setAppName(saved.appName);
  for (const listener of [...(watchers.get(db) ?? [])]) listener();
  return saved;
}

/** Hands the saved name to t(), when the server starts. */
export function loadAppName(db: Db): void {
  setAppName(getInstanceSettings(db).appName);
}
