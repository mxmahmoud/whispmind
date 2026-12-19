import { z } from "zod";

/** One block of a page's root or of a native column, addressed by exactly one of blockId, linkId or path. */
export const blockDelete = z.object({
  expectedRevision: z.string().min(1).max(64).describe("Current page revision: contentRevision from read_page, or revision from list_dashboard_layout / list_dashboard_widgets."),
  confirm: z.literal(true).describe("Must be true: the block leaves the page. The previous content stays in the page's history."),
  blockId: z.string().min(1).max(100).optional().describe("Native block ID (widgets, column groups and any block that has one)."),
  linkId: z.string().min(1).max(64).optional().describe("Link ID of a linked database block, from list_linked_database_views."),
  path: z.array(z.number().int().min(0)).min(1).max(50).optional().describe("Zero-based path from list_dashboard_layout, for a block that has no ID (text, lists, images…). Valid only at expectedRevision."),
}).strict().refine(v => [v.blockId, v.linkId, v.path].filter(x => x !== undefined).length === 1, { message: "Give exactly one of blockId, linkId or path." });
