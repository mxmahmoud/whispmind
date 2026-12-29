import { z } from "zod";

/** Starts an import from Notion into a space. The token can be left out to import again with the saved one. */
export const notionImportInput = z.object({
  workspaceId: z.string().min(1),
  /** Notion integration secret ("ntn_…" or "secret_…"). */
  token: z.string().trim().min(10).max(200).optional(),
  /** Page of the space under which Notion's top-level pages go; the root of the space when left out. */
  parentId: z.string().min(1).nullable().optional(),
  /** Reconsider unchanged source units, without replacing local edits or existing collaborative content. */
  refresh: z.boolean().optional(),
  /** The person says that they wrote it themselves: it isn't noted as from outside. */
  own: z.boolean().optional(),
});
export type NotionImportInput = z.infer<typeof notionImportInput>;

/** Releases the source bindings of a space whose local target was permanently deleted; `expected` is the count shown. */
export const notionReleaseInput = z.object({
  workspaceId: z.string().min(1),
  expected: z.number().int().min(1),
});
export type NotionReleaseInput = z.infer<typeof notionReleaseInput>;

export interface NotionImportReport {
  pages: number;
  databases: number;
  rows: number;
  files: number;
  /** Previously imported pages with successfully applied changes. */
  updated: number;
  /** Previously imported pages without applied changes, including preserved conflicts. */
  unchanged: number;
  /** Import outcomes and diagnostics by kind (messages "notion.note.<kind>"), including successful conversions. */
  notes: Record<string, number>;
  /** Bounded details (at most NOTION_DETAILS_MAX per kind); some entries have no source URL. */
  details: Record<string, NotionImportDetail[]>;
  /** Formulas Whispmind can't compute: their values were kept in a plain column. */
  formulas: { database: string; name: string; reason: string; url?: string }[];
}

/** Something imported differently, and where to find it in Notion. */
export interface NotionImportDetail {
  /** The page, database or row it is in ("Database › Row" for a row). */
  where: string;
  /** The column, block or file concerned. */
  item?: string;
  /** More about it: the column's type, the file's name, the block's kind… */
  info?: string;
  /** Its place in Notion (the page, or the block in it). */
  url?: string;
}

export const NOTION_DETAILS_MAX = 500;

export interface NotionImportJob {
  id: string;
  workspaceId: string;
  status: "running" | "done" | "failed";
  /** Step in progress: "discover", "databases", "pages", "rows", "views", "content_collect", "content_links", "content", "linked_views". */
  phase: string;
  done: number;
  total: number;
  report: NotionImportReport;
  error: string | null;
  startedAt: number;
}

/** What the import screen shows for a space. */
export interface NotionImportStatus {
  /** A token is saved: the space can be imported again without typing it. */
  connected: boolean;
  lastImportAt: string | null;
  job: NotionImportJob | null;
  /** Source bindings to permanently deleted targets, which keep them from being imported again; null unless owner. */
  releasable: number | null;
}
