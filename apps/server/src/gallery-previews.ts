import { createHash } from "node:crypto";
import { inArray } from "drizzle-orm";
import { valueSchema, type DatabaseData, type ViewOwner } from "@whispmind/shared";
import type { DbLike } from "./db/index.js";
import { attachments } from "./db/schema.js";
import { GALLERY_RASTER_TYPES, type GalleryAttachment } from "./attachments.js";

type Session = { accountId: string; sessionEpoch: string };
type Scope = Session & { databaseId: string; owner: ViewOwner | null; viewId: string; rowId: string; propertyId: string };
type Member = { id: string; name: string };

export function fileGallery(view: { type: string; config: unknown }) {
  const config = view.config as { showPreview?: unknown; previewPropertyId?: unknown } | null;
  return view.type === "gallery" && config?.showPreview !== false && typeof config?.previewPropertyId === "string";
}

function members(value: unknown): Member[] | null {
  const parsed = valueSchema("file").safeParse(value ?? null);
  return parsed.success ? (parsed.data as Member[] | null) ?? [] : null;
}

function loadAttachments(db: DbLike, ids: string[]) {
  const rows = new Map<string, GalleryAttachment>();
  for (let offset = 0; offset < ids.length; offset += 500) {
    for (const a of db.select({
      id: attachments.id, pageId: attachments.pageId, filename: attachments.filename,
      mimeType: attachments.mimeType, size: attachments.size,
    }).from(attachments).where(inArray(attachments.id, ids.slice(offset, offset + 500))).all()) rows.set(a.id, a);
  }
  return rows;
}

function candidate(list: Member[] | null, records: Map<string, GalleryAttachment>, scope: Scope) {
  if (!list?.length) return null;
  const owned: GalleryAttachment[] = [];
  for (const member of list) {
    const a = records.get(member.id);
    if (!a || a.pageId !== scope.rowId) return null;
    owned.push(a);
  }
  const attachment = owned.find(a => GALLERY_RASTER_TYPES.has(a.mimeType));
  if (!attachment) return null;
  const revision = createHash("sha256").update(JSON.stringify([
    scope.accountId, scope.sessionEpoch, scope.databaseId, scope.owner?.pageId ?? null, scope.owner?.blockId ?? null,
    scope.viewId, scope.rowId, scope.propertyId, list, owned,
  ])).digest("hex");
  return { attachment, revision };
}

/** Re-resolve complete native membership at both byte-serving boundaries. */
export function selectGalleryPreview(db: DbLike, value: unknown, scope: Scope) {
  const list = members(value);
  return candidate(list, loadAttachments(db, [...new Set(list?.map(m => m.id) ?? [])]), scope);
}

/** Fresh, permission-scoped metadata only. Batch attachment lookups; no hidden-card byte reads. */
export function galleryPreviewManifest(db: DbLike, data: DatabaseData, session: Session, canRead: (id: string) => boolean): NonNullable<DatabaseData["galleryPreviews"]> {
  const views = data.views.filter(fileGallery);
  const properties = new Set(data.properties.filter(p => p.type === "file").map(p => p.id));
  const selected = [...new Set(views.map(v => v.config.previewPropertyId!))].filter(id => properties.has(id));
  const cells = new Map<string, Map<string, Member[]>>();
  const ids = new Set<string>();
  for (const row of data.rows) {
    if (!selected.some(id => Array.isArray(row.values[id]) && (row.values[id] as unknown[]).length) || !canRead(row.id)) continue;
    const rowCells = new Map<string, Member[]>();
    for (const propertyId of selected) {
      const list = members(row.values[propertyId]);
      if (!list?.length) continue;
      rowCells.set(propertyId, list);
      for (const m of list) ids.add(m.id);
    }
    cells.set(row.id, rowCells);
  }
  const records = loadAttachments(db, [...ids]);
  const result = Object.create(null) as Record<string, Record<string, string>>;
  const owner = data.linked ? { pageId: data.linked.pageId, blockId: data.linked.blockId } : null;
  for (const view of views) {
    const propertyId = view.config.previewPropertyId!;
    const rows = Object.create(null) as Record<string, string>;
    for (const [rowId, rowCells] of cells) {
      const chosen = candidate(rowCells.get(propertyId) ?? null, records, { ...session, databaseId: data.id, owner, viewId: view.id, rowId, propertyId });
      if (chosen) rows[rowId] = chosen.revision;
    }
    result[view.id] = rows;
  }
  return { ...session, views: result };
}
