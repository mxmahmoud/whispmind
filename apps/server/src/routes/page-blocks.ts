import type { FastifyPluginAsync } from "fastify";
import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { z } from "zod";
import { pages } from "../db/schema.js";
import { findBlocks, type AddedBlocks } from "../ai-undo.js";
import { blockNames, CONTENT_FIELD, editContent, fillY, readContent, updatePageBlockAttributes, yDocToProsemirrorJSON, type ProseMirrorNode } from "../collab.js";
import { isInternal } from "../internal.js";
import { requirePageRole } from "../permissions.js";
import { assertUnlocked } from "../locks.js";
import { notFound, parseBody, requireUser } from "../http.js";
import { recordAgentVersion, recordSnapshot } from "../history.js";
import { blockDelete } from "../block-delete-contract.js";
import { pageBlocks, layoutColumn, samePath, contentRevision, conflict, invalid, type BlockAddress } from "../dashboard-blocks.js";

/** A column group, or a third column, is removed only when it holds nothing but empty paragraphs: its content is never deleted with it. */
const emptyColumn = (column: ProseMirrorNode) => (column.content ?? []).every(b => b.type === "paragraph" && !b.content?.length);
const emptyGroup = (node: ProseMirrorNode) => (node.content ?? []).every(emptyColumn);

/** The blocks added, as they were, with their names, and where the first of them was among those of the page (AddedBlocks). */
const block = z.looseObject({ type: z.string().min(1).max(64) });
const blocksTakeBack = z.strictObject({
  at: z.number().int().min(0),
  blocks: z.array(block).min(1).max(5_000),
  names: z.array(z.string().nullable()),
  above: z.strictObject({ block, name: z.string().nullable() }).nullable(),
});

/** Removes one block of a page's root or of a native column, one at a time, after saving the page as a version. */
export const pageBlockRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;
  // The page's editors only, as for any change of its content; the block's own source is not asked for, so that a
  // block whose database is gone or no longer readable can still be taken out.
  const host = (userId: string, pageId: string) => {
    const access = requirePageRole(db, userId, pageId, "editor");
    if (access.page.kind === "database" || access.page.kind === "block") throw notFound();
    assertUnlocked(access.page);
  };

  app.post<{ Params: { id: string } }>("/:id/blocks/delete", async req => {
    const user = requireUser(req);
    const pageId = req.params.id;
    const input = parseBody(blockDelete, req.body);
    host(user.id, pageId);
    let removed: { type: string; blockId: string | null; linkId: string | null; path: number[] } | undefined;
    await updatePageBlockAttributes(app.collab, db, pageId, doc => {
      host(user.id, pageId);
      if (input.expectedRevision !== contentRevision(doc)) throw conflict("Page content changed; read or list it again before deleting.");
      const blocks = pageBlocks(doc);
      let matches: BlockAddress[];
      if (input.blockId !== undefined) matches = blocks.filter(b => b.node.attrs?.blockId === input.blockId);
      else if (input.linkId !== undefined) matches = blocks.filter(b => b.node.type === "databaseBlock" && b.node.attrs?.linked === true && b.node.attrs?.linkId === input.linkId);
      else matches = blocks.filter(b => samePath(b.path, input.path!));
      if (matches.length !== 1) throw conflict("Block address missing or ambiguous; list again.");
      const block = matches[0]!;
      const parent = block.path.slice(0, -1);
      const { type, attrs } = block.node;
      if (type === "column") {
        const group = blocks.find(b => samePath(b.path, parent))?.node;
        if (!layoutColumn(doc, block.path) || group?.content?.length !== 3) throw invalid("A column cannot be deleted alone: it belongs to its group, which keeps at least two.");
        if (!emptyColumn(block.node)) throw invalid("This column holds content: delete its blocks first.");
      } else if (parent.length && !layoutColumn(doc, parent)) throw invalid("Only a block of the page root or of a native column can be deleted.");
      if (type === "columns" && !emptyGroup(block.node)) throw invalid("This column group holds content: delete its blocks first.");
      if (type === "databaseBlock" && attrs?.linked !== true) throw invalid("This database is a page of its own: use trash_page. Only linked database blocks are deleted here.");
      removed = { type, blockId: typeof attrs?.blockId === "string" ? attrs.blockId : null, linkId: typeof attrs?.linkId === "string" ? attrs.linkId : null, path: block.path };
      // The page as it was, so that restoring this version brings the block back.
      recordSnapshot(db, pageId, { content: doc, force: true });
      return { path: block.path, node: null };
    });
    const after = readContent(app.collab, db, pageId);
    recordAgentVersion(db, pageId, after, user.id);
    db.update(pages).set({ updatedAt: new Date(), updatedBy: user.id }).where(eq(pages.id, pageId)).run();
    return { deleted: true, ...removed, revision: contentRevision(after) };
  });

  // Takes blocks out that were added to a page's end, those that are still as they were added: how the server undoes a text of
  // the assistant (ai-undo.ts). For its own requests only: nobody else knows which blocks these were.
  app.post<{ Params: { id: string } }>("/:id/blocks/take-back", async (req) => {
    const user = requireUser(req);
    if (!isInternal(req.headers)) throw notFound();
    const pageId = req.params.id;
    const added = parseBody(blocksTakeBack, req.body);
    host(user.id, pageId);
    let taken: number[] = [];
    const takeBack = (d: Y.Doc) =>
      d.transact(() => {
        host(user.id, pageId);
        const fragment = d.getXmlFragment(CONTENT_FIELD);
        if (fragment.toArray().some((item) => !(item instanceof Y.XmlElement))) return;
        const found = findBlocks(yDocToProsemirrorJSON(d).content ?? [], blockNames(d), added as unknown as AddedBlocks);
        taken = found.flatMap((place, i) => (place === null ? [] : [i]));
        for (const i of [...taken].reverse()) fragment.delete(found[i]!, 1);
        if (taken.length && !fragment.length) fillY(fragment, [{ type: "paragraph" }]);
      });
    await editContent(app.collab, db, pageId, takeBack, user.id);
    if (taken.length) {
      recordAgentVersion(db, pageId, readContent(app.collab, db, pageId), user.id);
      db.update(pages).set({ updatedAt: new Date(), updatedBy: user.id }).where(eq(pages.id, pageId)).run();
    }
    return { taken };
  });
};
