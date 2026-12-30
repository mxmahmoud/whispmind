import type { FastifyPluginAsync } from "fastify";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { pages } from "../db/schema.js";
import { readContent, replaceRootBlocks, type ProseMirrorNode } from "../collab.js";
import { requirePageRole } from "../permissions.js";
import { assertUnlocked } from "../locks.js";
import { HttpError, parseBody, requireUser } from "../http.js";
import { recordAgentVersion, recordSnapshot } from "../history.js";
import { contentRevision, conflict, invalid } from "../dashboard-blocks.js";
import { parseSentMarkdown } from "../markdown-in.js";
import { rewriteBlocks, type Rewrite } from "../markdown-keep.js";

const sectionInput = z.object({
  heading: z.string().trim().min(1).max(500),
  markdown: z.string().max(2_000_000),
  expectedRevision: z.string().min(1).max(64).optional(),
  // As for a whole page (routes/pages.ts).
  keep: z.boolean().optional(),
  confirmLoss: z.boolean().optional(),
}).strict();

const plainText = (node: ProseMirrorNode): string => node.type === "text" ? node.text ?? "" : (node.content ?? []).map(plainText).join("");

/** The root blocks under a unique top-level heading, up to the next heading of the same or a higher level. */
export function sectionRange(doc: ProseMirrorNode, heading: string): { from: number; to: number } {
  const blocks = doc.content ?? [];
  const matches = blocks.flatMap((node, index) => node.type === "heading" && plainText(node).trim() === heading ? [index] : []);
  if (!matches.length) throw new HttpError(404, "section_not_found", "No top-level heading has this exact text.");
  if (matches.length > 1) throw invalid("Several top-level headings have this text; make it unique first.");
  const start = matches[0]!;
  const level = Number(blocks[start]!.attrs?.level ?? 1);
  let end = start + 1;
  while (end < blocks.length && !(blocks[end]!.type === "heading" && Number(blocks[end]!.attrs?.level ?? 1) <= level)) end++;
  return { from: start + 1, to: end };
}

/** Rewrites one section of a page in place: the heading and every other block keep their identity. */
export const pageSectionRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;
  app.put<{ Params: { id: string } }>("/:id/section", async (req) => {
    const user = requireUser(req);
    const input = parseBody(sectionInput, req.body);
    const { page } = requirePageRole(db, user.id, req.params.id, "editor");
    if (page.kind === "database") throw new HttpError(400, "not_a_page", "A database has no section content.");
    assertUnlocked(page);
    const text = parseSentMarkdown(input.markdown);
    let replaced = 0;
    let done: Rewrite = { splices: [], length: 0, hidden: [] };
    const decide = (doc: ProseMirrorNode) => {
      if (input.expectedRevision && input.expectedRevision !== contentRevision(doc)) throw conflict("Page content changed; read it again.");
      const range = sectionRange(doc, input.heading);
      replaced = range.to - range.from;
      const nodes = text.content ?? [];
      done = input.keep
        ? rewriteBlocks({ db, userId: user.id, appUrl: app.config.appUrl }, (doc.content ?? []).slice(range.from, range.to), text, input.confirmLoss)
        : { splices: [{ from: 0, to: replaced, nodes }], length: nodes.length, hidden: [] };
      if (done.splices.length) recordSnapshot(db, page.id, { content: doc, force: true });
      done.hidden = done.hidden.map(({ type, path }) => ({ type, path: [range.from + path[0]!] }));
      return done.splices.map(({ from, to, nodes }) => ({ from: range.from + from, to: range.from + to, nodes }));
    };
    // A page that somebody has open is stored after each visit of the server's, as edited now, also when nothing was written
    // (as for a whole page, routes/pages.ts).
    if (!app.collab.documents.has(page.id) || decide(readContent(app.collab, db, page.id)).length) await replaceRootBlocks(app.collab, db, page.id, decide, user.id);
    const after = readContent(app.collab, db, page.id);
    if (done.splices.length) {
      recordAgentVersion(db, page.id, after, user.id);
      db.update(pages).set({ updatedAt: new Date(), updatedBy: user.id }).where(eq(pages.id, page.id)).run();
    }
    return { ok: true, replacedBlocks: replaced, insertedBlocks: done.length, revision: contentRevision(after), ...(done.hidden.length ? { hiddenBlocks: done.hidden } : {}) };
  });
};
