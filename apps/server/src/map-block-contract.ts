import { z } from "zod";
import { placement } from "./linked-view-contract.js";

/** How far around the list of the nearest places looks, in kilometres: the choices of the block in the app. 0 is anywhere. */
export const MAP_RADII = [0, 5, 20, 50, 100, 300] as const;
/** What a map without a choice of its own uses (client.js of the plugin). */
export const MAP_RADIUS = 50;

const databaseId = z.string().min(1).max(100).describe("A database you can read, with a column for coordinates: of the type place, two numbers named Latitude and Longitude, or a text named Coordinates, GPS or the like.");
const radius = z.union(MAP_RADII.map((km) => z.literal(km))).describe("How far the list of the nearest places reaches, in km; 0 is anywhere. 50 when a map has none.");
const viewId = z.string().min(1).max(100);
const revision = z.string().min(1).max(64).describe("Current page revision: contentRevision from read_page, or revision from a list tool.");

export const mapBlockCreate = z.object({
  blockId: z.uuid().describe("New client-generated UUID; reuse only for an identical creation retry."),
  expectedRevision: revision,
  databaseId,
  viewId: viewId.optional().describe("A view of the database: the map then shows only the rows this view keeps."),
  radius: radius.optional(),
  placement: placement.optional(),
}).strict();

export const mapBlockUpdate = z.object({
  blockId: z.string().min(1).max(100).describe("The map's ID from read_page (hiddenBlocks), or a new UUID for one that has none, with its path."),
  expectedRevision: revision,
  path: z.array(z.number().int().min(0)).min(1).max(50).optional().describe("Only for a map without an ID: its path from read_page."),
  databaseId: databaseId.optional(),
  viewId: viewId.nullable().optional().describe("A view of the database, whose rows alone the map then shows. null shows all rows again. Left out, it stays; a new databaseId without it clears it."),
  radius: radius.optional(),
}).strict();
