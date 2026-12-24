import { isDeepStrictEqual } from "node:util";
import type { FastifyInstance } from "fastify";
import { and, eq, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { AI_QUICK, AI_UNDO_DAYS, AI_UNDO_STATES, t, type AiUndoState, type CellValue, type DatabaseProperty, type DateValue } from "@whispmind/shared";
import { readContent, type ProseMirrorNode } from "./collab.js";
import { listProperties, toRow } from "./databases.js";
import type { Db } from "./db/index.js";
import { aiRunProposals, aiRuns, pages } from "./db/schema.js";
import { HttpError } from "./http.js";
import { ApiError, type Call } from "./mcp.js";
import { getPageRole } from "./permissions.js";

/**
 * Taking back what the assistant changed. When a change is applied (ai-proposals.ts), what it takes to undo it is kept with
 * it for AI_UNDO_DAYS days:
 * - pages and rows made, and a page made from a template: their ids. Undone, they go to the trash; made again, they come back;
 * - cells: the values before and after. A cell gets its value back only while it holds what the change wrote;
 * - text at the end of a page: the blocks added. Each is taken out only while it is as it was added;
 * - something moved to the trash: its id. Undone, it comes out of it.
 *
 * What somebody changed since stays as it is, and is named. A change is undone once, and made again once. All of it is done by
 * routes, with the person's rights at that moment, and is written into the activity as the change was. They are the routes the app
 * uses, but where those ask for more than the change itself did: for blocks, and for the trash, which takes full access to a page
 * (`/pages/:id/take-back/…`, for the server alone).
 */

const DAY = 24 * 3600_000;

/** What a change did, with what it takes to take it back. */
const madeSchema = z.discriminatedUnion("kind", [
  /** `databaseId`: of rows. */
  z.object({ kind: z.literal("pages"), ids: z.array(z.string()), databaseId: z.string().nullable() }),
  z.object({
    kind: z.literal("cells"),
    databaseId: z.string(),
    rowId: z.string(),
    /** `name`: the column's, for when it is gone. */
    cells: z.array(z.object({ id: z.string(), name: z.string(), before: z.unknown(), after: z.unknown() })),
  }),
  /** `at`: the place of the first block among those of the page. */
  z.object({ kind: z.literal("blocks"), pageId: z.string(), at: z.number(), blocks: z.array(z.record(z.string(), z.unknown())) }),
  z.object({ kind: z.literal("trash"), id: z.string() }),
]);
export type Made = z.infer<typeof madeSchema>;

const keptSchema = z.object({
  made: madeSchema,
  /** "working": being undone or made again, for which `from` is the state it had. */
  state: z.enum([...AI_UNDO_STATES, "working"]),
  from: z.enum(AI_UNDO_STATES).optional(),
  /** What stayed the last time, by name. */
  left: z.array(z.string()).default([]),
  /** What of `made` was taken back: only that is made again. Ids of pages or columns, or places in `blocks`. */
  back: z.array(z.union([z.string(), z.number()])).default([]),
});
type Kept = z.infer<typeof keptSchema>;

type ProposalRow = typeof aiRunProposals.$inferSelect;

/** What is kept to undo a change; null for none, or once its time is over. */
function keptOf(p: Pick<ProposalRow, "undo" | "decidedAt">, now = Date.now()): Kept | null {
  if (!p.undo || !p.decidedAt || now - p.decidedAt.getTime() > AI_UNDO_DAYS * DAY) return null;
  return keptSchema.safeParse(p.undo).data ?? null;
}

/** Whether a change can be undone or made again, and what stayed the last time, as its owner sees it. */
export function undoView(p: Pick<ProposalRow, "undo" | "decidedAt">): { undo: AiUndoState | null; left: string[] } {
  const kept = keptOf(p);
  if (!kept) return { undo: null, left: [] };
  return { undo: kept.state === "working" ? (kept.from ?? null) : kept.state, left: kept.left };
}

/** The cells an applied change wrote, with what they held before; null for any other change. */
export function writtenCells(p: Pick<ProposalRow, "undo" | "decidedAt">): Extract<Made, { kind: "cells" }>["cells"] | null {
  const made = keptOf(p)?.made;
  return made?.kind === "cells" ? made.cells : null;
}

// --- Keeping what a change does ----------------------------------------------------------------------------------------------

/** A change about to be made, as far as it matters here. */
export type Coming =
  | { does: "make"; databaseId: string | null }
  | { does: "write"; databaseId: string; rowId: string; columns: readonly string[] }
  | { does: "append"; pageId: string; blocks: number }
  | { does: "trash"; id: string };

/** The cells of a row, by column. */
function cellsIn(db: Db, databaseId: string, rowId: string, columns: readonly string[]): { property: DatabaseProperty; value: CellValue }[] {
  const row = db.select().from(pages).where(and(eq(pages.id, rowId), eq(pages.parentId, databaseId))).get();
  if (!row) return [];
  const properties = listProperties(db, databaseId);
  const { values } = toRow(row, properties);
  return properties.filter((p) => columns.includes(p.id)).map((property) => ({ property, value: values[property.id] ?? null }));
}

/** Looks at what a change will write over; gives what to keep once it was made (`ids`: of the pages it made), null for nothing. */
export function watchChange(app: FastifyInstance, coming: Coming): (ids: string[]) => Record<string, unknown> | null {
  const { db } = app;
  const before = coming.does === "write" ? cellsIn(db, coming.databaseId, coming.rowId, coming.columns) : [];
  const keep = (made: Made): Record<string, unknown> => ({ made, state: "ready" }) satisfies Pick<Kept, "made" | "state">;
  return (ids) => {
    switch (coming.does) {
      case "make":
        return ids.length ? keep({ kind: "pages", ids, databaseId: coming.databaseId }) : null;
      case "write": {
        const after = new Map(cellsIn(db, coming.databaseId, coming.rowId, coming.columns).map(({ property, value }) => [property.id, value]));
        const cells = before
          .map(({ property, value }) => ({ id: property.id, name: property.name, before: value, after: after.get(property.id) ?? null }))
          .filter((cell) => !sameValue(cell.before, cell.after));
        return cells.length ? keep({ kind: "cells", databaseId: coming.databaseId, rowId: coming.rowId, cells }) : null;
      }
      case "append": {
        const blocks = readContent(app.collab, db, coming.pageId).content ?? [];
        const at = Math.max(0, blocks.length - coming.blocks);
        return coming.blocks ? keep({ kind: "blocks", pageId: coming.pageId, at, blocks: blocks.slice(at) as unknown as Record<string, unknown>[] }) : null;
      }
      case "trash":
        return keep({ kind: "trash", id: coming.id });
    }
  };
}

// --- Whether something is still as the change left it ----------------------------------------------------------------------------

const isDate = (v: unknown): v is DateValue => !!v && typeof v === "object" && !Array.isArray(v) && "start" in v;
/** Empty is empty, however it is stored; a date without an end has one word for it or none. */
const plainValue = (v: unknown): unknown =>
  v === undefined || v === "" || v === false || (Array.isArray(v) && !v.length) ? null : isDate(v) ? [v.start, v.end ?? null] : v;
const sameValue = (a: unknown, b: unknown) => isDeepStrictEqual(plainValue(a), plainValue(b));

/** Names an open editor gives to blocks by itself. */
const OWN_NAMES = ["blockId", "id"];

/** A block as its content goes: without what has no value, and without the names an editor gave it since (`against` has none). */
function plainBlock(node: ProseMirrorNode, against: ProseMirrorNode | undefined): unknown {
  const attrs = Object.entries(node.attrs ?? {})
    .filter(([key, value]) => value !== null && value !== undefined && !(OWN_NAMES.includes(key) && !against?.attrs?.[key]))
    .sort(([a], [b]) => (a < b ? -1 : 1));
  const { type, text, marks } = node as ProseMirrorNode & { text?: string; marks?: { type: string; attrs?: Record<string, unknown> }[] };
  return {
    type,
    attrs,
    text: text ?? null,
    marks: (marks ?? []).map((m) => [m.type, Object.entries(m.attrs ?? {}).filter(([, v]) => v !== null && v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1))]),
    content: (node.content ?? []).map((child, i) => plainBlock(child, against?.content?.[i])),
  };
}
const sameBlock = (now: ProseMirrorNode, added: ProseMirrorNode) => isDeepStrictEqual(plainBlock(now, added), plainBlock(added, added));

/**
 * Where the blocks added are among those of a page now, for each its place or null when it isn't there as it was. They are
 * looked for in their order; of several that read the same, the one nearest to where it is expected.
 */
export function findBlocks(content: readonly ProseMirrorNode[], added: readonly ProseMirrorNode[], at: number): (number | null)[] {
  let shift = 0;
  let last = -1;
  return added.map((block, i) => {
    const expected = at + i + shift;
    let best: number | null = null;
    for (let j = last + 1; j < content.length; j++) {
      if ((best === null || Math.abs(j - expected) < Math.abs(best - expected)) && sameBlock(content[j]!, block)) best = j;
    }
    if (best === null) return null;
    shift = best - (at + i);
    last = best;
    return best;
  });
}

/** The start of a block's text, to name it. */
function startOf(block: ProseMirrorNode): string {
  const words = (node: ProseMirrorNode): string => (node as { text?: string }).text ?? (node.content ?? []).map(words).join(" ");
  const text = words(block).replace(/\s+/g, " ").trim();
  return text.length > 60 ? `${text.slice(0, 59)}…` : text || "…";
}

// --- Undoing, and making again ---------------------------------------------------------------------------------------------------

/** What came of it: what was taken back (or made again), and the names of what stayed. `gone`: there was nothing left to do it to. */
interface Outcome {
  back: (string | number)[];
  left: string[];
  /** Why something stayed, in the words of a route that refused it. */
  refusal?: string;
}

/** The title of a page as this person sees it now; a page they can't read any more is only counted. */
function titleOf(db: Db, userId: string, id: string): string {
  const page = getPageRole(db, userId, id, { includeTrashed: true }) && db.select({ title: pages.title }).from(pages).where(eq(pages.id, id)).get();
  return (page && page.title.replace(/\s+/g, " ").trim().slice(0, 100)) || t("common.untitled");
}

/** Asks a route for each of `ids`; a refusal is noted with the page's name. */
async function forEach(db: Db, userId: string, ids: readonly string[], ask: (id: string) => Promise<unknown>): Promise<Outcome> {
  const out: Outcome = { back: [], left: [] };
  for (const id of ids) {
    try {
      await ask(id);
      out.back.push(id);
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      out.left.push(titleOf(db, userId, id));
      out.refusal ??= err.message;
    }
  }
  return out;
}

const at = encodeURIComponent;

/** Those of these pages that are in the trash by themselves, or (`live`) those that aren't in it. */
function among(db: Db, ids: readonly string[], live: boolean): string[] {
  const found = ids.length ? db.select({ id: pages.id, deletedAt: pages.deletedAt }).from(pages).where(inArray(pages.id, [...ids])).all() : [];
  const kept = new Set(found.filter((p) => (p.deletedAt === null) === live).map((p) => p.id));
  return ids.filter((id) => kept.has(id));
}

const restore = (call: Call) => (id: string) => call("POST", `/pages/${at(id)}/take-back/restore`);
/** Moves a page to the trash, or a row as an editor of its database does. */
export const trash = (call: Call, databaseId: string | null) => (id: string) =>
  databaseId ? call("POST", `/databases/${at(databaseId)}/rows/delete`, { ids: [id] }) : call("DELETE", `/pages/${at(id)}`);
/** The database whose row this is now; null for any other page. */
export function databaseOfRow(db: Db, id: string): string | null {
  const page = db.select({ kind: pages.kind, parentId: pages.parentId }).from(pages).where(eq(pages.id, id)).get();
  return page?.kind === "row" ? page.parentId : null;
}
/** Takes a page or a row that a change made away again. */
const unmake = (db: Db, call: Call) => (id: string) => {
  const databaseId = databaseOfRow(db, id);
  return databaseId ? trash(call, databaseId)(id) : call("POST", `/pages/${at(id)}/take-back/trash`);
};

/** Writes values into the cells of a row that hold `from` now; the others stay, and are named. */
async function writeCells(db: Db, call: Call, made: Extract<Made, { kind: "cells" }>, only: readonly (string | number)[] | null, to: "before" | "after"): Promise<Outcome> {
  const from = to === "before" ? "after" : "before";
  const wanted = made.cells.filter((cell) => !only || only.includes(cell.id));
  const now = new Map(cellsIn(db, made.databaseId, made.rowId, wanted.map((c) => c.id)).map(({ property, value }) => [property.id, { property, value }]));
  const nameOf = (cell: (typeof wanted)[number]) => now.get(cell.id)?.property.name ?? cell.name;
  const same = wanted.filter((cell) => now.has(cell.id) && sameValue(now.get(cell.id)!.value, cell[from]));
  const left = wanted.filter((cell) => !same.includes(cell)).map(nameOf);
  if (!same.length) return { back: [], left };
  // The title can't be null: it is emptied with an empty text.
  const values = Object.fromEntries(same.map((cell) => [cell.id, now.get(cell.id)!.property.type === "title" ? (cell[to] ?? "") : plainValue(cell[to]) === null ? null : cell[to]]));
  try {
    await call("PATCH", `/databases/${at(made.databaseId)}/rows/${at(made.rowId)}`, { values });
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    return { back: [], left: wanted.map(nameOf), refusal: err.message };
  }
  return { back: same.map((cell) => cell.id), left };
}

async function takeBack(app: FastifyInstance, userId: string, call: Call, made: Made): Promise<Outcome> {
  const { db } = app;
  switch (made.kind) {
    case "pages":
      return forEach(db, userId, among(db, made.ids, true), unmake(db, call));
    case "cells":
      return writeCells(db, call, made, null, "before");
    case "blocks": {
      const blocks = made.blocks as unknown as ProseMirrorNode[];
      try {
        const { taken } = await call<{ taken: number[] }>("POST", `/pages/${at(made.pageId)}/blocks/take-back`, { at: made.at, blocks });
        return { back: taken, left: blocks.filter((_, i) => !taken.includes(i)).map(startOf) };
      } catch (err) {
        if (!(err instanceof ApiError)) throw err;
        return { back: [], left: [titleOf(db, userId, made.pageId)], refusal: err.message };
      }
    }
    case "trash":
      return forEach(db, userId, among(db, [made.id], false), restore(call));
  }
}

async function makeAgain(app: FastifyInstance, userId: string, call: Call, made: Made, back: readonly (string | number)[]): Promise<Outcome> {
  const { db } = app;
  switch (made.kind) {
    case "pages":
      return forEach(db, userId, among(db, back.map(String), false), restore(call));
    case "cells":
      return writeCells(db, call, made, back, "after");
    case "blocks": {
      const content = made.blocks.filter((_, i) => back.includes(i));
      try {
        await call("POST", `/pages/${at(made.pageId)}/content`, { content: { type: "doc", content } });
        return { back: [...back], left: [] };
      } catch (err) {
        if (!(err instanceof ApiError)) throw err;
        return { back: [], left: [titleOf(db, userId, made.pageId)], refusal: err.message };
      }
    }
    case "trash":
      return forEach(db, userId, among(db, [made.id], true), (id) => trash(call, databaseOfRow(db, id))(id));
  }
}

/** The pages whose open tabs read what was changed again. */
export function changedPages(db: Db, made: Made): string[] {
  switch (made.kind) {
    case "pages":
      return made.databaseId ? [made.databaseId] : [];
    case "cells":
      return [made.rowId, made.databaseId];
    case "blocks":
      return [made.pageId];
    case "trash": {
      const databaseId = databaseOfRow(db, made.id);
      return databaseId ? [databaseId] : [];
    }
  }
}

const over = () => new HttpError(409, "proposal_undone", t("error.aiUndoOver"));

/**
 * Undoes an applied change, or makes it again, for its owner; `call` makes requests as them. Gives the change as it is stored
 * then, and what stayed. Refused with 409 when it was done already, or when nothing of it could be done: it can then be tried
 * again, as nothing has changed.
 */
export async function undoChange(app: FastifyInstance, userId: string, id: string, way: "undo" | "redo", call: Call): Promise<{ row: ProposalRow; left: string[] }> {
  const { db } = app;
  const read = () => db.select().from(aiRunProposals).where(eq(aiRunProposals.id, id)).get();
  const row = read();
  const kept = row && keptOf(row);
  const from: AiUndoState = way === "undo" ? "ready" : "undone";
  if (!row || !kept || kept.state !== from) throw over();
  const store = (next: Kept) => db.update(aiRunProposals).set({ undo: next }).where(eq(aiRunProposals.id, id)).run();
  // Once, also when it is asked for twice at the same moment.
  const mine = and(eq(aiRunProposals.id, id), sql`json_extract(${aiRunProposals.undo}, '$.state') = ${from}`);
  if (!db.update(aiRunProposals).set({ undo: { ...kept, state: "working", from } }).where(mine).run().changes) throw over();
  let done: Outcome;
  try {
    done = way === "undo" ? await takeBack(app, userId, call, kept.made) : await makeAgain(app, userId, call, kept.made, kept.back);
  } catch (err) {
    store(kept);
    throw err;
  }
  if (!done.back.length && done.left.length) {
    store(kept);
    const what = done.left.slice(0, 5).join(", ");
    throw new HttpError(409, "proposal_stays", done.refusal ? t("error.aiUndoRefused", { what, reason: done.refusal }) : t("error.aiUndoChanged", { what }), { left: done.left });
  }
  const state: AiUndoState = way === "redo" ? "redone" : done.back.length ? "undone" : "final";
  store({ made: kept.made, state, left: done.left, back: way === "undo" ? done.back : kept.back });
  for (const pageId of new Set(changedPages(db, kept.made))) app.liveEvents.notify(userId, { type: "page", pageId });
  // Gone meanwhile, with its conversation: what was done stays done.
  return { row: read() ?? row, left: done.left };
}

/** At start: what was being undone or made again when the server stopped can be tried again. What is done already then stays. */
export function resumeUndo(db: Db) {
  db.update(aiRunProposals)
    .set({ undo: sql`json_remove(json_set(${aiRunProposals.undo}, '$.state', json_extract(${aiRunProposals.undo}, '$.from')), '$.from')` })
    .where(and(isNotNull(aiRunProposals.undo), sql`json_extract(${aiRunProposals.undo}, '$.state') = 'working'`))
    .run();
}

/** Clears what is kept to undo changes made too long ago, and the quick answers of conversations that nobody keeps. */
export function forgetOldUndo(db: Db, now = Date.now()) {
  const before = new Date(now - AI_UNDO_DAYS * DAY);
  db.update(aiRunProposals)
    .set({ undo: null })
    .where(and(isNotNull(aiRunProposals.undo), lt(aiRunProposals.decidedAt, before)))
    .run();
  db.delete(aiRuns)
    .where(and(eq(aiRuns.recipe, AI_QUICK), eq(aiRuns.originId, NO_CONVERSATION), lt(aiRuns.createdAt, before)))
    .run();
}

/** Stands for the conversation of a quick answer asked in one that isn't kept. */
export const NO_CONVERSATION = "-";
