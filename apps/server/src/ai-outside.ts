import { eq } from "drizzle-orm";
import type { AiRunSource, ChangeOrigin } from "@whispmind/shared";
import type { Db } from "./db/index.js";
import { databaseForms, instanceSettings, pages } from "./db/schema.js";

/**
 * Which databases hold text that comes from outside: rows of a calendar kept in step or followed by its address, and the
 * answers of a public form. Whoever wrote it isn't a member, so it may be written to have an assistant do something: a
 * change of an answer that was given such a text is never applied without a look (ai-waits.ts).
 *
 * A database is noted once a plugin that brings such rows says so, or once a row is added or changed by a plugin or by a
 * form (origin.ts), and stays noted: its rows are still there when the calendar is no longer followed. The note is a row of the
 * table of settings, which holds one JSON value for each name.
 */

const ROW = "outside-databases";
/** Ids kept of each kind: far more than there are such databases. Past them, the first ones noted go. */
const MAX = 2_000;

/** How rows from outside come into a database: a plugin brings them (and may send changes back), or a form does. */
type Way = "synced" | "form";

const known = new WeakMap<Db, Record<Way, Set<string>>>();

function noted(db: Db): Record<Way, Set<string>> {
  let ids = known.get(db);
  if (!ids) {
    const kept = db.select({ config: instanceSettings.config }).from(instanceSettings).where(eq(instanceSettings.id, ROW)).get()?.config as Record<string, unknown> | undefined;
    const read = (way: Way) => new Set((Array.isArray(kept?.[way]) ? (kept[way] as unknown[]) : []).filter((id): id is string => typeof id === "string"));
    ids = { synced: read("synced"), form: read("form") };
    known.set(db, ids);
  }
  return ids;
}

/** Notes that rows of these databases come from outside. */
export function noteOutside(db: Db, databaseIds: readonly unknown[], way: Way = "synced") {
  const all = noted(db);
  const ids = all[way];
  const fresh = databaseIds.filter((id): id is string => typeof id === "string" && !!id && !ids.has(id));
  if (!fresh.length) return;
  for (const id of fresh) ids.add(id);
  while (ids.size > MAX) ids.delete(ids.values().next().value!);
  const config = { synced: [...all.synced], form: [...all.form] };
  db.insert(instanceSettings)
    .values({ id: ROW, config })
    .onConflictDoUpdate({ target: instanceSettings.id, set: { config, updatedAt: new Date() } })
    .run();
}

/** Notes a database when a change to one of its rows came from a plugin or a form. */
export function noteOrigin(db: Db, databaseId: string, origin: ChangeOrigin) {
  if (origin === "integration") noteOutside(db, [databaseId]);
  if (origin === "form") noteOutside(db, [databaseId], "form");
}

/** Whether a plugin brings rows from outside into this database, or did: it may send what is changed here back. */
export const isSynced = (db: Db, databaseId: string): boolean => noted(db).synced.has(databaseId);

/** Whether rows of this database may come from outside. */
export const holdsOutside = (db: Db, databaseId: string): boolean =>
  isSynced(db, databaseId) ||
  noted(db).form.has(databaseId) ||
  !!db.select({ id: databaseForms.databaseId }).from(databaseForms).where(eq(databaseForms.databaseId, databaseId)).get();

/** Whether what this page holds may come from outside: a row of such a database, or the database. */
export function isOutside(db: Db, pageId: string): boolean {
  const page = db.select({ kind: pages.kind, parentId: pages.parentId }).from(pages).where(eq(pages.id, pageId)).get();
  return !!page && holdsOutside(db, page.kind === "row" && page.parentId ? page.parentId : pageId);
}

/** Whether something of the web or from outside is among what an answer read. */
export const readsOutside = (db: Db, sources: readonly Partial<Pick<AiRunSource, "type" | "id">>[]): boolean =>
  sources.some((s) => s?.type === "web" || (s?.type !== "help" && typeof s?.id === "string" && isOutside(db, s.id)));
