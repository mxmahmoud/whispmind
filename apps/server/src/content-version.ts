import { sql } from "drizzle-orm";
import * as Y from "yjs";
import { CONTENT_VERSION, contentVersionOfKind, NEWER_KINDS } from "@whispmind/shared";
import type { Db } from "./db/index.js";

/*
 * Which pages an app of another version must not get (packages/shared/src/content.ts): those with a kind of block that it doesn't
 * know. Asked of each page, and not once of the app: a page without such a block goes on working in an older one.
 */

/** Which of these pages of a space, as they are stored, hold a kind of block that an app of this content version doesn't know. */
export function pagesBeyond(db: Db, ids: readonly string[], version: number, workspaceId?: string): string[] {
  const kinds = NEWER_KINDS.filter((kind) => contentVersionOfKind(kind) > version);
  if (version >= CONTENT_VERSION || !kinds.length || !ids.length) return [];
  // The marks around a kind don't come in the words of a page: there they are written \".
  const written = JSON.stringify(kinds.map((kind) => `"type":"${kind}"`));
  return db
    .all<{ id: string }>(
      sql`SELECT p.id FROM pages AS p WHERE p.id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))
        AND (${workspaceId ?? null} IS NULL OR p.workspace_id = ${workspaceId ?? null})
        AND EXISTS (SELECT 1 FROM json_each(${written}) AS kind WHERE instr(p.content_json, kind.value) > 0)`,
    )
    .map((page) => page.id);
}

/** The content version that an open page, or a part of it, needs. */
export function versionNeededLive(part: unknown): number {
  if (!(part instanceof Y.XmlFragment)) return 1;
  const own = part instanceof Y.XmlElement ? contentVersionOfKind(part.nodeName) : 1;
  return part.toArray().reduce<number>((most, child) => Math.max(most, versionNeededLive(child)), own);
}
