import type { FastifyPluginAsync } from "fastify";
import { eq } from "drizzle-orm";
import { atLeast } from "@whispmind/shared";
import { currentTokenScope } from "../api-tokens.js";
import { pages } from "../db/schema.js";
import { readContent, insertPageBlock, resizePageColumns, type ProseMirrorNode } from "../collab.js";
import { requirePageRole } from "../permissions.js";
import { assertUnlocked } from "../locks.js";
import { notFound, parseBody, requireUser } from "../http.js";
import { recordAgentVersion } from "../history.js";
import { columnGroupCreate, columnGroupResize } from "../dashboard-layout-contract.js";
import { pageBlocks, layoutColumn, samePath, placementTarget, contentRevision, invalid, conflict, type BlockAddress } from "../dashboard-blocks.js";
import { visibleLayoutBlock } from "../dashboard-layout-access.js";

function width(node: ProseMirrorNode): number | null {
  const raw = node.attrs?.width;
  const value = typeof raw === "number" ? raw : typeof raw === "string" ? parseFloat(raw) : NaN;
  return Number.isFinite(value) && value > 0 && value <= 1 ? value : null;
}

/** Whether a group's columns stay side by side on a phone. Only true is written: without it they don't. */
const keepsRow = (group: ProseMirrorNode): boolean => group.attrs?.keepRow === true;

function uniqueId(blocks: BlockAddress[], node: ProseMirrorNode): string | null {
  const id = node.attrs?.blockId;
  return typeof id === "string" && id.length > 0 && id.length <= 100 && blocks.filter(b => b.node.attrs?.blockId === id).length === 1 ? id : null;
}

function validatedWidths(columnIds: string[], widths: number[] | null | undefined): (number | null)[] {
  const shares = widths?.map(value => Math.round(value * 10000));
  if (shares && (shares.length !== columnIds.length || shares.some(v => v <= 0) ||
      shares.reduce((a, b) => a + b, 0) !== 10000 ||
      widths!.some((v, i) => Math.abs(v - shares[i]! / 10000) > 1e-10))) {
    throw invalid("Width fractions must match the column count and sum to one at four-decimal precision.");
  }
  return columnIds.map((_, i) => shares ? shares[i]! / 10000 : null);
}

function resizeGroup(doc: ProseMirrorNode, blockId: string, columnIds: string[]): BlockAddress {
  const blocks = pageBlocks(doc);
  const matches = blocks.filter(b => b.node.attrs?.blockId === blockId);
  const group = matches[0];
  if (matches.length !== 1 || !group || group.node.type !== "columns" ||
      (group.path.length !== 1 && !layoutColumn(doc, group.path.slice(0, -1))) ||
      group.node.content?.length !== columnIds.length ||
      group.node.content.some((c, i) => c.type !== "column" || !c.content?.length || uniqueId(blocks, c) !== columnIds[i])) {
    throw conflict("Column group is missing, ambiguous or changed; list and reconcile.");
  }
  return group;
}

export const dashboardLayoutRoutes: FastifyPluginAsync = async app => {
  const db = app.db;
  const host = (userId: string, pageId: string, edit: boolean) => {
    const access = requirePageRole(db, userId, pageId, edit ? "editor" : "viewer");
    if (access.page.kind === "database" || access.page.kind === "block") throw notFound();
    if (edit) assertUnlocked(access.page);
    return access;
  };

  app.get<{ Params: { id: string } }>("/:id/dashboard-layout", async req => {
    const user = requireUser(req);
    const pageId = req.params.id;
    const access = host(user.id, pageId, false);
    const doc = readContent(app.collab, db, pageId);
    const blocks = pageBlocks(doc);
    return {
      revision: contentRevision(doc),
      topLevelBlockCount: doc.content?.length ?? 0,
      canEdit: !currentTokenScope()?.readOnly && !access.page.locked && atLeast(access.role, "editor"),
      blocks: blocks.flatMap(block => {
        const { node, path } = block;
        const isColumn = node.type === "column" && !!layoutColumn(doc, path);
        const direct = path.length === 1 || !!layoutColumn(doc, path.slice(0, -1));
        if (!isColumn && !direct) return [];
        if (!visibleLayoutBlock(db, user.id, blocks, block)) return [];
        const blockId = uniqueId(blocks, node);
        return [{ kind: node.type, blockId, path, parentPath: path.slice(0, -1),
          targetable: blockId !== null && (isColumn || (direct && node.type !== "column")),
          ...(node.type === "columns" ? { keepRow: keepsRow(node) } : {}),
          ...(isColumn ? { width: width(node), childCount: node.content?.length ?? 0 } : {}) }];
      }),
    };
  });

  app.post<{ Params: { id: string } }>("/:id/dashboard-layout", async req => {
    const user = requireUser(req);
    const pageId = req.params.id;
    const input = parseBody(columnGroupCreate, req.body);
    host(user.id, pageId, true);
    const ids = [input.blockId, ...input.columnIds];
    if (new Set(ids).size !== ids.length) throw invalid("Group and column IDs must be distinct.");
    const widths = validatedWidths(input.columnIds, input.widths);
    if (input.placement?.expectedRevision !== undefined && input.placement.expectedRevision !== input.expectedRevision) throw invalid("Placement and page revisions differ.");
    const node: ProseMirrorNode = { type: "columns", attrs: { blockId: input.blockId, ...(input.keepRow ? { keepRow: true } : {}) }, content: input.columnIds.map((id, i) => ({
      type: "column", attrs: { blockId: id, width: widths[i] }, content: [{ type: "paragraph" }],
    })) };
    const result = () => {
      host(user.id, pageId, true);
      const doc = readContent(app.collab, db, pageId);
      const blocks = pageBlocks(doc);
      const group = blocks.find(b => b.node.attrs?.blockId === input.blockId);
      if (!group || group.path.length !== 1 || group.node.type !== "columns" || uniqueId(blocks, group.node) !== input.blockId ||
          group.node.content?.length !== input.columnIds.length || group.node.content.some((c, i) => c.type !== "column" || uniqueId(blocks, c) !== input.columnIds[i])) throw conflict("Column group changed; list and reconcile.");
      return { blockId: input.blockId, path: group.path, revision: contentRevision(doc), keepRow: keepsRow(group.node),
        columns: group.node.content.map((c, i) => ({ blockId: input.columnIds[i], path: [...group.path, i], width: width(c) })) };
    };
    let inserted = false;
    await insertPageBlock(app.collab, db, pageId, node, (doc, verify) => {
      host(user.id, pageId, true);
      const blocks = pageBlocks(doc);
      const matches = blocks.filter(b => ids.some(id => b.node.attrs?.blockId === id));
      const anchorId = input.placement?.beforeBlockId ?? input.placement?.afterBlockId;
      if (anchorId !== undefined) {
        const anchors = blocks.filter(b => b.node.attrs?.blockId === anchorId);
        if (anchors.length !== 1 || !visibleLayoutBlock(db, user.id, blocks, anchors[0]!)) throw conflict("Placement anchor is missing, ambiguous or unsupported.");
      }
      if (matches.length) {
        const group = matches.find(b => b.node.attrs?.blockId === input.blockId);
        if (matches.length !== ids.length || !group || group.path.length !== 1 || group.node.type !== "columns" ||
          uniqueId(blocks, group.node) !== input.blockId || keepsRow(group.node) !== !!input.keepRow || group.node.content?.length !== input.columnIds.length ||
          group.node.content.some((c, i) => c.type !== "column" || uniqueId(blocks, c) !== input.columnIds[i] || (widths[i] === null ? c.attrs?.width != null : width(c) !== widths[i]) || !c.content?.length)) throw conflict("Column group identity already in use or changed; list and reconcile.");
        if (input.placement) {
          const target = placementTarget(doc, { ...input.placement, expectedRevision: contentRevision(doc) });
          if (!samePath(group.path, [target.index - (input.placement.beforeBlockId === undefined ? 0 : 1)])) throw conflict("Column group placement changed; list and reconcile.");
        }
        return null;
      }
      if (input.expectedRevision !== contentRevision(doc)) throw conflict("Page content changed; list again before inserting.");
      const target = placementTarget(doc, input.placement ? { ...input.placement, expectedRevision: input.expectedRevision } : undefined);
      verify(target);
      inserted = true;
      return target;
    });
    if (inserted) {
      recordAgentVersion(db, pageId, readContent(app.collab, db, pageId), user.id);
      db.update(pages).set({ updatedAt: new Date(), updatedBy: user.id }).where(eq(pages.id, pageId)).run();
    }
    return result();
  });

  app.patch<{ Params: { id: string } }>("/:id/dashboard-layout", async req => {
    const user = requireUser(req);
    const pageId = req.params.id;
    const input = parseBody(columnGroupResize, req.body);
    host(user.id, pageId, true);
    if (new Set([input.blockId, ...input.columnIds]).size !== input.columnIds.length + 1) {
      throw invalid("Group and column IDs must be distinct.");
    }
    if (input.widths === undefined && input.keepRow === undefined) throw invalid("Give widths, keepRow or both.");
    const widths = input.widths === undefined ? null : validatedWidths(input.columnIds, input.widths);
    const changed = await resizePageColumns(app.collab, db, pageId, doc => {
      host(user.id, pageId, true);
      if (input.expectedRevision !== contentRevision(doc)) throw conflict("Page content changed; list again before resizing.");
      const group = resizeGroup(doc, input.blockId, input.columnIds);
      return { path: group.path, blockId: input.blockId, columnIds: input.columnIds, widths, keepRow: input.keepRow };
    });
    host(user.id, pageId, true);
    const doc = readContent(app.collab, db, pageId);
    if (changed) {
      recordAgentVersion(db, pageId, doc, user.id);
      db.update(pages).set({ updatedAt: new Date(), updatedBy: user.id }).where(eq(pages.id, pageId)).run();
    }
    const group = resizeGroup(doc, input.blockId, input.columnIds);
    return { blockId: input.blockId, path: group.path, revision: contentRevision(doc), keepRow: keepsRow(group.node),
      columns: group.node.content!.map((c, i) => ({ blockId: input.columnIds[i], path: [...group.path, i], width: width(c) })) };
  });
};
