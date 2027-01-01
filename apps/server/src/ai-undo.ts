import { isDeepStrictEqual } from "node:util";
import type { FastifyInstance } from "fastify";
import { and, eq, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { AI_QUICK, AI_UNDO_DAYS, AI_UNDO_STATES, t, type AiStays, type AiUndoState, type CellValue, type DatabaseProperty, type DateValue } from "@whispmind/shared";
import { forgetMade, noteMade, plainBlock, staysOf, titleIn } from "./ai-made.js";
import { blockNames, endsWithBlankLine, readContent, readDoc, type ProseMirrorNode } from "./collab.js";
import { listProperties, toRow } from "./databases.js";
import type { Db, DbLike } from "./db/index.js";
import { aiRunProposals, aiRuns, pages } from "./db/schema.js";
import { HttpError } from "./http.js";
import { ApiError, type Call } from "./mcp.js";
import { getPageRole } from "./permissions.js";

/**
 * Taking back what the assistant changed. When a change is applied (ai-proposals.ts), what it takes to undo it is kept with
 * it for AI_UNDO_DAYS days:
 * - pages and rows made, and a page made from a template: their ids. Undone, they go to the trash; made again, they come back. One that
 *   somebody else has changed since, commented on or added something to stays (ai-made.ts), until the person says that it is to go
 *   all the same (trashAllTheSame);
 * - cells: the values before and after, and the type of the column. A cell gets its value back only while it holds what the change
 *   wrote, in a column of the same type, and each on its own: one that can't have it doesn't keep the others from it;
 * - text at the end of a page: the blocks added, by the names Yjs has for them. Each is taken out only while it is as it was added, and
 *   never another one that reads the same;
 * - something moved to the trash: its id. Undone, it comes out of it.
 *
 * What somebody changed since stays as it is, and is named: by the name it has now or, for who may no longer see it, by the one kept
 * with the change. A change is undone once, and made again once. All of it is done by
 * routes, with the person's rights at that moment, and is written into the activity as the change was. They are the routes the app
 * uses, but where those ask for more than the change itself did: for blocks, and for the trash, which takes full access to a page
 * (`/pages/:id/take-back/…`, for the server alone).
 */

const DAY = 24 * 3600_000;

/** What a change did, with what it takes to take it back. */
const madeSchema = z.discriminatedUnion("kind", [
  /** `databaseId`: of rows. `titles`: of each, as it was made. */
  z.object({ kind: z.literal("pages"), ids: z.array(z.string()), titles: z.array(z.string()), databaseId: z.string().nullable() }),
  z.object({
    kind: z.literal("cells"),
    databaseId: z.string(),
    rowId: z.string(),
    /** `name`: the column's, for when it is gone or out of reach. */
    cells: z.array(z.object({ id: z.string(), name: z.string(), type: z.string(), before: z.unknown(), after: z.unknown() })),
  }),
  /** `at`: the place of the first block among those of the page; `names`: the blocks' own (blockNames); `above`: the block before them. */
  z.object({
    kind: z.literal("blocks"),
    pageId: z.string(),
    title: z.string(),
    at: z.number(),
    blocks: z.array(z.record(z.string(), z.unknown())),
    names: z.array(z.string().nullable()),
    above: z.object({ block: z.record(z.string(), z.unknown()), name: z.string().nullable() }).nullable(),
  }),
  z.object({ kind: z.literal("trash"), id: z.string(), title: z.string() }),
]);
export type Made = z.infer<typeof madeSchema>;

const keptSchema = z.object({
  made: madeSchema,
  /** "working": being undone or made again, for which `from` is the state it had. */
  state: z.enum([...AI_UNDO_STATES, "working"]),
  from: z.enum(AI_UNDO_STATES).optional(),
  /** What stayed the last time, by name. */
  left: z.array(z.string()).default([]),
  /** Pages and rows among it that somebody else added to: they may be moved to the trash all the same. */
  held: z.array(z.string()).default([]),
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

/** All that is kept of a change that was taken back once its time is over: that it was, for good. Without it, it would pass for made again. */
const TAKEN_BACK = { state: "final" } as const;
const wasTakenBack = ({ undo }: Pick<ProposalRow, "undo">): boolean => undo?.state === "undone" || undo?.state === "final";

/** Whether a change can be undone or made again, and what stayed the last time, as its owner sees it. */
export function undoView(p: Pick<ProposalRow, "undo" | "decidedAt">): { undo: AiUndoState | null; left: string[] } {
  const kept = keptOf(p);
  if (!kept) return { undo: wasTakenBack(p) ? TAKEN_BACK.state : null, left: [] };
  return { undo: kept.state === "working" ? (kept.from ?? null) : kept.state, left: kept.left };
}

/** The pages and rows that an undo left, as somebody else added to them, as they are now. */
export const heldView = (app: FastifyInstance, userId: string, p: Pick<ProposalRow, "undo" | "decidedAt">): AiStays[] =>
  (keptOf(p)?.held ?? []).flatMap((id) => staysOf(app.db, app.collab, userId, id) ?? []);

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
function cellsIn(db: DbLike, databaseId: string, rowId: string, columns: readonly string[]): { property: DatabaseProperty; value: CellValue }[] {
  const row = db.select().from(pages).where(and(eq(pages.id, rowId), eq(pages.parentId, databaseId))).get();
  if (!row) return [];
  const properties = listProperties(db, databaseId);
  const { values } = toRow(row, properties);
  return properties.filter((p) => columns.includes(p.id)).map((property) => ({ property, value: values[property.id] ?? null }));
}

const titleNow = (db: Db, id: string): string => titleIn(db.select({ title: pages.title }).from(pages).where(eq(pages.id, id)).get()?.title ?? "");

/** Looks at what a change of this person will write over; gives what to keep once it was made (`ids`: of the pages it made), null for nothing. */
export function watchChange(app: FastifyInstance, userId: string, coming: Coming): (ids: string[]) => Record<string, unknown> | null {
  const { db } = app;
  const before = coming.does === "write" ? cellsIn(db, coming.databaseId, coming.rowId, coming.columns) : [];
  const keep = (made: Made): Record<string, unknown> => ({ made, state: "ready" }) satisfies Pick<Kept, "made" | "state">;
  return (ids) => {
    switch (coming.does) {
      case "make":
        noteMade(db, app.collab, userId, ids);
        return ids.length ? keep({ kind: "pages", ids, titles: ids.map((id) => titleNow(db, id)), databaseId: coming.databaseId }) : null;
      case "write": {
        const after = new Map(cellsIn(db, coming.databaseId, coming.rowId, coming.columns).map(({ property, value }) => [property.id, value]));
        const cells = before
          .map(({ property, value }) => ({ id: property.id, name: property.name, type: property.type, before: value, after: after.get(property.id) ?? null }))
          .filter((cell) => !sameValue(cell.before, cell.after));
        return cells.length ? keep({ kind: "cells", databaseId: coming.databaseId, rowId: coming.rowId, cells }) : null;
      }
      case "append": {
        if (!coming.blocks) return null;
        const blocks = (readContent(app.collab, db, coming.pageId).content ?? []) as unknown as Record<string, unknown>[];
        const doc = readDoc(app.collab, db, coming.pageId);
        const names = blockNames(doc);
        // They stand before the empty line at its end.
        const end = blocks.length > coming.blocks && endsWithBlankLine(doc) ? blocks.length - 1 : blocks.length;
        const at = Math.max(0, end - coming.blocks);
        const above = at ? { block: blocks[at - 1]!, name: names[at - 1] ?? null } : null;
        return keep({ kind: "blocks", pageId: coming.pageId, title: titleNow(db, coming.pageId), at, blocks: blocks.slice(at, end), names: names.slice(at, end), above });
      }
      case "trash":
        return keep({ kind: "trash", id: coming.id, title: titleNow(db, coming.id) });
    }
  };
}

// --- Whether something is still as the change left it ----------------------------------------------------------------------------

const isDate = (v: unknown): v is DateValue => !!v && typeof v === "object" && !Array.isArray(v) && "start" in v;
/** Empty is empty, however it is stored; a date without an end has one word for it or none. */
const plainValue = (v: unknown): unknown =>
  v === undefined || v === "" || v === false || (Array.isArray(v) && !v.length) ? null : isDate(v) ? [v.start, v.end ?? null] : v;
const sameValue = (a: unknown, b: unknown) => isDeepStrictEqual(plainValue(a), plainValue(b));

/** What cells are expected to hold, by column, and the type of the column, where that matters. */
export const expectedCells = z.record(z.string(), z.object({ type: z.string().optional(), value: z.unknown() })).optional();
/** The columns of a row whose cells hold something else now, or that take other values than then. */
export const cellsChanged = (db: DbLike, databaseId: string, rowId: string, expected: NonNullable<z.infer<typeof expectedCells>>): string[] => {
  const now = new Map(cellsIn(db, databaseId, rowId, Object.keys(expected)).map(({ property, value }) => [property.id, { type: property.type as string, value }]));
  return Object.entries(expected).flatMap(([id, was]) => (now.has(id) && (was.type ?? now.get(id)!.type) === now.get(id)!.type && sameValue(now.get(id)!.value, was.value) ? [] : [id]));
};

const sameBlock = (now: ProseMirrorNode | undefined, added: ProseMirrorNode) => !!now && isDeepStrictEqual(plainBlock(now, added), plainBlock(added, added));

/** Blocks added to a page: what they held, the names they had, and where they stood: from which place on, and below which block. */
export interface AddedBlocks {
  blocks: readonly ProseMirrorNode[];
  names: readonly (string | null)[];
  at: number;
  above: { block: ProseMirrorNode; name: string | null } | null;
}

/**
 * Where the blocks added are among those of a page now (`names`: theirs), for each its place, or null when it isn't there as it
 * was. A block is known by its name. Only where none of them is left, nor the one above them, was the whole page written anew, which
 * gives all blocks other names: there they are the ones that stand below the same block as then, each as far from it as it was put.
 * One that reads the same elsewhere is somebody's own.
 */
export function findBlocks(content: readonly ProseMirrorNode[], names: readonly (string | null)[], added: AddedBlocks): (number | null)[] {
  const { above } = added;
  const writtenAnew = !!above && ![above.name, ...added.names].some((name) => name !== null && names.includes(name));
  if (!writtenAnew) {
    return added.blocks.map((block, i) => {
      const place = added.names[i] ? names.indexOf(added.names[i]) : -1;
      return place >= 0 && sameBlock(content[place], block) ? place : null;
    });
  }
  /** Below each block that reads like the one above them: where they are, and how far that is from where they were. */
  const below = content.flatMap((block, at) =>
    sameBlock(block, above.block) ? [{ found: added.blocks.map((one, i) => (sameBlock(content[at + 1 + i], one) ? at + 1 + i : null)), away: Math.abs(at + 1 - added.at) }] : [],
  );
  const count = (found: (number | null)[]) => found.filter((place) => place !== null).length;
  below.sort((a, b) => count(b.found) - count(a.found) || a.away - b.away);
  return below[0]?.found ?? added.blocks.map(() => null);
}

/** The start of a block's text, to name it. */
function startOf(block: ProseMirrorNode): string {
  const words = (node: ProseMirrorNode): string => (node as { text?: string }).text ?? (node.content ?? []).map(words).join(" ");
  const text = words(block).replace(/\s+/g, " ").trim();
  return text.length > 60 ? `${text.slice(0, 59)}…` : text || "…";
}

// --- Undoing, and making again ---------------------------------------------------------------------------------------------------

/** What came of it: what was taken back (or made again), and the names of what stayed. */
interface Outcome {
  back: (string | number)[];
  left: string[];
  /** The pages and rows among it that somebody else added to. */
  held?: string[];
  /** Why something stayed, in the words of a route that refused it. */
  refusal?: string;
}

/** The title of a page as this person sees it now, else the one kept with the change. */
function titleOf(db: Db, userId: string, id: string, kept: string): string {
  return getPageRole(db, userId, id, { includeTrashed: true }) ? titleNow(db, id) : kept || t("common.untitled");
}

/** Asks a route for each of `ids`; a refusal is noted with the page's name. */
async function forEach(ids: readonly string[], nameOf: (id: string) => string, ask: (id: string) => Promise<unknown>): Promise<Outcome> {
  const out: Outcome = { back: [], left: [] };
  for (const id of ids) {
    try {
      await ask(id);
      out.back.push(id);
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      out.left.push(nameOf(id));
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

/** Brings those of these pages back that are in the trash; one that was deleted for good is named, as it can't come back. */
async function restore(db: Db, call: Call, ids: readonly string[], nameOf: (id: string) => string): Promise<Outcome> {
  const there = [...among(db, ids, true), ...among(db, ids, false)];
  const done = await forEach(among(db, ids, false), nameOf, (id) => call("POST", `/pages/${at(id)}/take-back/restore`));
  return { ...done, left: [...done.left, ...ids.filter((id) => !there.includes(id)).map(nameOf)] };
}
/** Moves a page to the trash, or a row as an editor of its database does. */
export const trash = (call: Call, databaseId: string | null) => (id: string) =>
  databaseId ? call("POST", `/databases/${at(databaseId)}/rows/delete`, { ids: [id] }) : call("DELETE", `/pages/${at(id)}`);
/** The database whose row this is now; null for any other page. */
export function databaseOfRow(db: Db, id: string): string | null {
  const page = db.select({ kind: pages.kind, parentId: pages.parentId }).from(pages).where(eq(pages.id, id)).get();
  return page?.kind === "row" ? page.parentId : null;
}

/** Takes the pages and rows that a change made away again, but for those that somebody else changed or added to since. */
async function unmake(app: FastifyInstance, userId: string, call: Call, made: Extract<Made, { kind: "pages" }>): Promise<Outcome> {
  const { db } = app;
  const nameOf = (id: string) => titleOf(db, userId, id, made.titles[made.ids.indexOf(id)] ?? "");
  const held: string[] = [];
  const done = await forEach(among(db, made.ids, true), nameOf, async (id) => {
    // Right before it goes: what is added while the ones before it go counts too.
    if (staysOf(db, app.collab, userId, id)?.added.length) {
      held.push(id);
      return;
    }
    const databaseId = databaseOfRow(db, id);
    await (databaseId ? trash(call, databaseId)(id) : call("POST", `/pages/${at(id)}/take-back/trash`));
  });
  return { ...done, back: done.back.filter((id) => !held.includes(String(id))), left: [...held.map(nameOf), ...done.left], held };
}

/** The columns whose cells a route refused to write, as they no longer hold what was expected of them. */
const changedIn = (err: ApiError): string[] => {
  const changed = err.code === "cells_changed" && (err.details as { changed?: unknown } | null | undefined)?.changed;
  return Array.isArray(changed) ? changed.map(String) : [];
};

/** Writes values into the cells of a row that hold `from` now; the others stay, and are named. */
async function writeCells(db: Db, userId: string, call: Call, made: Extract<Made, { kind: "cells" }>, only: readonly (string | number)[] | null, to: "before" | "after"): Promise<Outcome> {
  const from = to === "before" ? "after" : "before";
  const wanted = made.cells.filter((cell) => !only || only.includes(cell.id));
  type Cell = (typeof wanted)[number];
  const now = new Map(cellsIn(db, made.databaseId, made.rowId, wanted.map((c) => c.id)).map(({ property, value }) => [property.id, { property, value }]));
  const readable = !!getPageRole(db, userId, made.rowId, { includeTrashed: true });
  const nameOf = (cell: Cell) => (readable && now.get(cell.id)?.property.name) || cell.name;
  const isSame = (cell: Cell) => now.get(cell.id)?.property.type === cell.type && sameValue(now.get(cell.id)!.value, cell[from]);
  // The title can't be null: it is emptied with an empty text.
  const valueOf = (cell: Cell) => (cell.type === "title" ? (cell[to] ?? "") : plainValue(cell[to]) === null ? null : cell[to]);
  const written = new Set<string>();
  let refusal: string | undefined;
  /** Writes these cells, if they still hold what the change left in them as they are written. */
  const write = async (cells: readonly Cell[]): Promise<void> => {
    if (!cells.length) return;
    try {
      await call("PATCH", `/databases/${at(made.databaseId)}/rows/${at(made.rowId)}`, {
        values: Object.fromEntries(cells.map((cell) => [cell.id, valueOf(cell)])),
        expected: Object.fromEntries(cells.map((cell) => [cell.id, { type: cell.type, value: cell[from] ?? null }])),
      });
      for (const cell of cells) written.add(cell.id);
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      const changed = changedIn(err);
      if (changed.length) return write(cells.filter((cell) => !changed.includes(cell.id)));
      // One that can't be written doesn't keep the others from it.
      if (cells.length > 1) for (const cell of cells) await write([cell]);
      else refusal ??= err.message;
    }
  };
  await write(wanted.filter(isSame));
  return { back: wanted.filter((cell) => written.has(cell.id)).map((cell) => cell.id), left: wanted.filter((cell) => !written.has(cell.id)).map(nameOf), refusal };
}

async function takeBack(app: FastifyInstance, userId: string, call: Call, made: Made): Promise<Outcome> {
  const { db } = app;
  switch (made.kind) {
    case "pages":
      return unmake(app, userId, call, made);
    case "cells":
      return writeCells(db, userId, call, made, null, "before");
    case "blocks": {
      const blocks = made.blocks as unknown as ProseMirrorNode[];
      try {
        const { taken } = await call<{ taken: number[] }>("POST", `/pages/${at(made.pageId)}/blocks/take-back`, { at: made.at, blocks, names: made.names, above: made.above });
        return { back: taken, left: blocks.filter((_, i) => !taken.includes(i)).map(startOf) };
      } catch (err) {
        if (!(err instanceof ApiError)) throw err;
        return { back: [], left: [titleOf(db, userId, made.pageId, made.title)], refusal: err.message };
      }
    }
    case "trash":
      return restore(db, call, [made.id], (id) => titleOf(db, userId, id, made.title));
  }
}

async function makeAgain(app: FastifyInstance, userId: string, call: Call, made: Made, back: readonly (string | number)[]): Promise<Outcome> {
  const { db } = app;
  switch (made.kind) {
    case "pages":
      return restore(db, call, back.map(String), (id) => titleOf(db, userId, id, made.titles[made.ids.indexOf(id)] ?? ""));
    case "cells":
      return writeCells(db, userId, call, made, back, "after");
    case "blocks": {
      const content = made.blocks.filter((_, i) => back.includes(i));
      try {
        await call("POST", `/pages/${at(made.pageId)}/content`, { content: { type: "doc", content }, beforeBlankLine: true });
        return { back: [...back], left: [] };
      } catch (err) {
        if (!(err instanceof ApiError)) throw err;
        return { back: [], left: [titleOf(db, userId, made.pageId, made.title)], refusal: err.message };
      }
    }
    case "trash":
      return forEach(among(db, [made.id], true), (id) => titleOf(db, userId, id, made.title), (id) => trash(call, databaseOfRow(db, id))(id));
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

/** Refused, as all of it stayed: why, with the names, and what of it could be moved to the trash all the same. */
function stayed(app: FastifyInstance, userId: string, done: Pick<Outcome, "left" | "held" | "refusal">): HttpError {
  const what = done.left.slice(0, 5).join(", ");
  const text = done.held?.length ? t("error.aiUndoAdded", { what }) : done.refusal ? t("error.aiUndoRefused", { what, reason: done.refusal }) : t("error.aiUndoChanged", { what });
  return new HttpError(409, "proposal_stays", text, { left: done.left, stays: (done.held ?? []).flatMap((id) => staysOf(app.db, app.collab, userId, id) ?? []) });
}

/**
 * Takes a change in hand, once also when two ask at the same moment: `work` gets what is kept of it, and gives what to keep. When it fails, all
 * stays as it was.
 */
async function inHand<T>(app: FastifyInstance, id: string, states: readonly AiUndoState[], work: (kept: Kept, store: (next: Kept) => void) => Promise<T>): Promise<{ row: ProposalRow; done: T }> {
  const { db } = app;
  const read = () => db.select().from(aiRunProposals).where(eq(aiRunProposals.id, id)).get();
  const row = read();
  const kept = row && keptOf(row);
  if (!row || !kept || kept.state === "working" || !states.includes(kept.state)) throw over();
  const from = kept.state;
  const store = (next: Kept) => void db.update(aiRunProposals).set({ undo: next }).where(eq(aiRunProposals.id, id)).run();
  const mine = and(eq(aiRunProposals.id, id), sql`json_extract(${aiRunProposals.undo}, '$.state') = ${from}`);
  if (!db.update(aiRunProposals).set({ undo: { ...kept, state: "working", from } }).where(mine).run().changes) throw over();
  let stored = false;
  try {
    const done = await work(kept, (next) => {
      stored = true;
      store(next);
    });
    // Gone meanwhile, with its conversation: what was done stays done.
    return { row: read() ?? row, done };
  } catch (err) {
    if (!stored) store(kept);
    throw err;
  }
}

/**
 * Undoes an applied change, or makes it again, for its owner; `call` makes requests as them. Gives the change as it is stored
 * then, and what stayed. Refused with 409 when it was done already, or when nothing of it could be done: it can then be tried
 * again, as nothing has changed.
 */
export async function undoChange(app: FastifyInstance, userId: string, id: string, way: "undo" | "redo", call: Call): Promise<{ row: ProposalRow; left: string[] }> {
  const { row, done } = await inHand(app, id, [way === "undo" ? "ready" : "undone"], async (kept, store) => {
    const done = way === "undo" ? await takeBack(app, userId, call, kept.made) : await makeAgain(app, userId, call, kept.made, kept.back);
    const held = done.held ?? [];
    if (!done.back.length && done.left.length) {
      // What stayed is named beside the change, and what others added to can still go.
      store({ ...kept, left: done.left, held });
      throw stayed(app, userId, done);
    }
    const state: AiUndoState = way === "redo" ? "redone" : done.back.length ? "undone" : "final";
    store({ made: kept.made, state, left: done.left, held, back: way === "undo" ? done.back : kept.back });
    for (const pageId of new Set(changedPages(app.db, kept.made))) app.liveEvents.notify(userId, { type: "page", pageId });
    return done;
  });
  return { row, left: done.left };
}

/**
 * Moves pages and rows to the trash that an undo left, as others had added to them: the person has seen what goes with each (`revision`,
 * staysOf). Refused when something was added since, and by the app's own rules: for a page, who may move it there.
 */
export async function trashAllTheSame(app: FastifyInstance, userId: string, id: string, asked: readonly { id: string; revision: string }[], call: Call): Promise<ProposalRow> {
  const { db } = app;
  const { row } = await inHand(app, id, ["ready", "undone"], async (kept, store) => {
    const { made } = kept;
    if (made.kind !== "pages" || !asked.length || asked.some((one) => !kept.held.includes(one.id))) throw over();
    const nameOf = (one: string) => titleOf(db, userId, one, made.titles[made.ids.indexOf(one)] ?? "");
    const isAsSeen = (one: string) => staysOf(db, app.collab, userId, one)?.revision === asked.find((seen) => seen.id === one)?.revision;
    if (!asked.every((one) => isAsSeen(one.id))) throw stayed(app, userId, { left: kept.left, held: kept.held });
    const done = await forEach(asked.map((one) => one.id), nameOf, async (one) => {
      // Those before it took their time.
      if (!isAsSeen(one)) throw new ApiError(t("error.aiUndoAdded", { what: nameOf(one) }));
      await trash(call, databaseOfRow(db, one))(one);
    });
    if (!done.back.length) throw stayed(app, userId, { left: done.left, refusal: done.refusal });
    const held = kept.held.filter((one) => !done.back.includes(one));
    const gone = done.back.map((one) => nameOf(String(one)));
    // By name, each once: two rows may be called the same.
    const left = [...kept.left];
    for (const name of gone) if (left.includes(name)) left.splice(left.indexOf(name), 1);
    store({ ...kept, state: "undone", held, left, back: [...kept.back, ...done.back] });
    for (const pageId of new Set(changedPages(db, made))) app.liveEvents.notify(userId, { type: "page", pageId });
  });
  return row;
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
  const over = and(isNotNull(aiRunProposals.undo), lt(aiRunProposals.decidedAt, before));
  const back = sql`coalesce(json_extract(${aiRunProposals.undo}, '$.state'), '') in ('undone', 'final')`;
  db.update(aiRunProposals).set({ undo: null }).where(and(over, sql`not ${back}`)).run();
  db.update(aiRunProposals)
    .set({ undo: TAKEN_BACK })
    .where(and(over, back, sql`json_extract(${aiRunProposals.undo}, '$.made') is not null`))
    .run();
  forgetMade(db, before);
  db.delete(aiRuns)
    .where(and(eq(aiRuns.recipe, AI_QUICK), eq(aiRuns.originId, NO_CONVERSATION), lt(aiRuns.createdAt, before)))
    .run();
}

/** Stands for the conversation of a quick answer asked in one that isn't kept. */
export const NO_CONVERSATION = "-";
