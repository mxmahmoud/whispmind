import { z } from "zod";
import { placement } from "./linked-view-contract.js";

export const columnGroupCreate = z.object({
  blockId: z.uuid().describe("New native group UUID."),
  columnIds: z.array(z.uuid()).min(2).max(3).describe("Two or three distinct new native column UUIDs."),
  expectedRevision: z.string().min(1).max(64).describe("Fresh page revision from list_dashboard_layout."),
  widths: z.array(z.number().positive().max(1)).min(2).max(3).optional().describe("Positive fractions, same count as columnIds, summing to one at four-decimal precision; omit for equal native widths."),
  placement: placement.omit({ parentColumnId: true }).optional(),
}).strict();

export const columnGroupResize = z.object({
  blockId: z.string().min(1).max(100).describe("Existing unique native group ID from list_dashboard_layout."),
  columnIds: z.array(z.string().min(1).max(100)).min(2).max(3).describe("All existing column IDs in their current order."),
  expectedRevision: z.string().min(1).max(64).describe("Fresh page revision from list_dashboard_layout."),
  widths: z.array(z.number().positive().max(1)).min(2).max(3).nullable().describe("Positive fractions, same count as columnIds, summing to one at four-decimal precision; null resets to native equal widths."),
}).strict();
