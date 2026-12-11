import type { ProseMirrorNode } from "./collab.js";
import { widgetKinds, type WidgetKind } from "./dashboard-widget-contract.js";
import { conflict, invalid, type BlockAddress } from "./dashboard-blocks.js";

export const multi = (kind: string) => kind === "calendarBlock" || kind === "upcomingEvents";
const plainRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);

export function sourceRecords(node: ProseMirrorNode): Record<string, unknown>[] {
  const sources = node.attrs?.sources;
  if (!Array.isArray(sources) || !sources.length || sources.length > 20 || !sources.every(plainRecord)) throw invalid("Invalid or unconfigured widget sources.");
  return sources;
}

/** Never follow synced references or interpret non-database modes as database widgets. */
export function widgetKind(node: ProseMirrorNode): WidgetKind | undefined {
  if (!(widgetKinds as readonly string[]).includes(node.type)) return undefined;
  if (node.type === "progressBar" && node.attrs?.mode !== "database") return undefined;
  if (multi(node.type) ? !Array.isArray(node.attrs?.sources) || node.attrs.sources.length === 0 : !node.attrs?.databaseId) return undefined;
  return node.type as WidgetKind;
}

export function sourceIds(node: ProseMirrorNode): string[] {
  const ids = multi(node.type) ? sourceRecords(node).map(s => s.databaseId) : [node.attrs?.databaseId];
  if (!ids.every((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 64)) throw invalid("Invalid widget source.");
  if (new Set(ids).size !== ids.length) throw conflict("Duplicate widget sources.");
  return ids;
}

export function nativeId(node: ProseMirrorNode): string | null {
  const id = node.attrs?.blockId;
  if (id === undefined || id === null || id === "") return null;
  if (typeof id !== "string" || id.length > 100) throw conflict("Invalid native block identity.");
  return id;
}

export function checkIdentity(blocks: BlockAddress[], node: ProseMirrorNode) {
  const id = nativeId(node);
  if (id !== null && blocks.filter(b => b.node.attrs?.blockId === id).length !== 1) throw conflict("Ambiguous native block identity.");
  // A calendar feed has its own identity, unrelated to the widget address.
  const feedId = node.type === "calendarBlock" ? node.attrs?.id : null;
  if (feedId && blocks.filter(b => b.node.type === "calendarBlock" && b.node.attrs?.id === feedId).length !== 1) throw conflict("Ambiguous calendar identity.");
  return id;
}

