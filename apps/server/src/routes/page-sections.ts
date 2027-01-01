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
import type { PageHeading } from "@whispmind/shared";
import { dateWords, parseSentMarkdown } from "../markdown-in.js";
import { rewriteBlocks, type Rewrite } from "../markdown-keep.js";

/** The longest heading that a section is asked for by. */
export const HEADING_MAX = 500;

const sectionInput = z.object({
  heading: z.string().trim().min(1).max(HEADING_MAX),
  markdown: z.string().max(2_000_000),
  expectedRevision: z.string().min(1).max(64).optional(),
  // As for a whole page (routes/pages.ts).
  keep: z.boolean().optional(),
  confirmLoss: z.boolean().optional(),
}).strict();

const plainText = (node: ProseMirrorNode, dates = true): string =>
  node.type === "text" ? node.text ?? "" : node.type === "dateMention" ? (dates ? dateWords(String(node.attrs?.date ?? "")) : "") : (node.content ?? []).map((child) => plainText(child, dates)).join("");
/** A heading as it is asked for, with its dates as words, also when they are sent as they stand in the Markdown. */
const asWords = (heading: string) => heading.replace(/\[[^[\]]*\]\(date:([\dT:-]+)\)/g, (_, date: string) => dateWords(date));

const isHeading = (node: ProseMirrorNode | undefined) => node?.type === "heading";
/** Whether a block is a heading that ends a section of this level, or holds one among its indented blocks, which stays whole then. */
const ends = (node: ProseMirrorNode, level: number): boolean =>
  node.type === "nestedBlock" ? (node.content ?? []).some((child) => ends(child, level)) : isHeading(node) && Number(node.attrs?.level ?? 1) <= level;

/** How many headings a refusal names. */
const HEADINGS_TOLD = 50;

/** The root blocks under a unique top-level heading, up to the next heading of the same or a higher level. */
export function sectionRange(doc: ProseMirrorNode, heading: string): { from: number; to: number } {
  const blocks = doc.content ?? [];
  const named = asWords(heading);
  const found = (dates: boolean) => blocks.flatMap((node, index) => (isHeading(node) && plainText(node, dates).trim() === named ? [index] : []));
  let matches = found(true);
  // Before 6.7.0 a date in a heading was passed over, and such a call goes on working.
  if (!matches.length) matches = found(false);
  if (!matches.length) {
    // Read, it looks like any other, but the blocks under it are in one block with it.
    if (blocks.some(({ type, content }) => type === "nestedBlock" && isHeading(content?.[0]) && plainText(content![0]!).trim() === named))
      throw invalid("This heading has blocks indented under it and can't be taken alone: use the whole page, or have somebody move them out first.");
    const headings = blocks.filter(isHeading);
    throw new HttpError(404, "section_not_found", "No top-level heading has this exact text.", { headings: headings.slice(0, HEADINGS_TOLD).map((node) => plainText(node).trim().slice(0, HEADING_MAX)), total: headings.length });
  }
  if (matches.length > 1) throw invalid("Several top-level headings have this text; make it unique first.");
  const start = matches[0]!;
  const level = Number(blocks[start]!.attrs?.level ?? 1);
  let end = start + 1;
  while (end < blocks.length && !ends(blocks[end]!, level)) end++;
  return { from: start + 1, to: end };
}

/** What stands under such a heading, as a content of its own, and the place of its first block. */
export function sectionOf(doc: ProseMirrorNode, heading: string): { section: ProseMirrorNode; from: number } {
  const { from, to } = sectionRange(doc, heading);
  return { section: { type: "doc", content: (doc.content ?? []).slice(from, to) }, from };
}

/** The revision of such a section alone, for who read no more than that; null when there isn't one such heading. */
function sectionRevision(doc: ProseMirrorNode, heading: string): string | null {
  try {
    return contentRevision(sectionOf(doc, heading).section);
  } catch {
    return null;
  }
}

/**
 * The top-level headings of a page with their places in its Markdown. `write` makes that of each of its blocks, of all at once: how much
 * of the synced blocks is written out has an end for a page as a whole.
 */
export function headingsOf(doc: ProseMirrorNode, markdown: string, write: (blocks: readonly ProseMirrorNode[]) => string[]): PageHeading[] {
  const found: PageHeading[] = [];
  const blocks = doc.content ?? [];
  const texts = write(blocks);
  let at = 0;
  for (const [i, block] of blocks.entries()) {
    const written = texts[i];
    // Each is looked for behind the one before it: what looks like a heading in some code isn't one.
    const offset = written ? markdown.indexOf(written, at) : -1;
    if (block.type === "heading") found.push({ level: Number(block.attrs?.level ?? 1), text: plainText(block).trim(), offset: Math.max(offset, at) });
    if (offset >= 0) at = offset + written.length;
  }
  return found;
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
      const { expectedRevision } = input;
      if (expectedRevision && expectedRevision !== contentRevision(doc) && expectedRevision !== sectionRevision(doc, input.heading)) throw conflict("Page content changed; read it again.");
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
