import { z } from "zod";
import { VIEW_TYPES } from "@whispmind/shared";
import { viewSettings } from "./view-settings.js";

const key = z.string().min(1).max(100);
export const linkedIdentity = z.object({
  databaseId: key.describe("Source database ID."),
  linkId: key.describe("Stable, page-local linked block ID; use a new unique ID for a new block."),
}).strict();
export const placement = z.object({
  parentColumnId: key.optional().describe("Stable native column ID; requires a fresh revision and direct-child placement."),
  index: z.number().int().min(0).optional().describe("Zero-based child position in root or selected column; requires expectedRevision."),
  expectedRevision: z.string().min(1).max(64).optional().describe("Revision from list_linked_database_views."),
  beforeBlockId: key.optional(),
  afterBlockId: key.optional(),
}).strict().describe("Omit to append at root. Select exactly one index or direct-child block anchor. An index or parentColumnId requires the listed revision.");
const settings = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  type: z.enum(VIEW_TYPES).optional(),
  config: viewSettings.optional(),
}).strict();
export const linkedCreate = linkedIdentity.extend({ ...settings.shape, linkId: key.describe("New unique page-local linked block ID: letters, digits, hyphens or underscores; reuse only for an identical retry."), placement: placement.optional(), recoverPending: z.boolean().optional().describe("Explicitly recover a matching pending initial view whose block is missing; requires a fresh expectedRevision and placement.") });
export const linkedAdd = linkedIdentity.extend({
  requestId: key.describe("Unique retry ID for this new tab; reuse only for the same request."),
  name: settings.shape.name.unwrap(),
  type: settings.shape.type.unwrap(),
  config: viewSettings.optional(),
});
export const linkedUpdate = linkedIdentity.extend({ ...settings.shape, viewId: key,
  markImportReviewed: z.literal(true).optional().describe("Confirms an imported view's current settings and clears its import warning; nothing happens for other views. Applied after the other settings.") });
