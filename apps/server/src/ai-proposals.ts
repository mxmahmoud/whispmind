import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import {
  AI_QUICK_LIMITS,
  AI_UNDO_DAYS,
  atLeast,
  currentLocale,
  DEFAULT_LOCALE,
  hasOptions,
  isLocale,
  isTimeZone,
  REMINDER_TEXT_MAX,
  t,
  tIn,
  valueSchema,
  type AiCellEffect,
  type AiChangeLeft,
  type AiPressReason,
  type AiProposalCell,
  type AiProposalPlace,
  type AiProposalPreview,
  type AiRunProposalView,
  type AiRunSource,
  type AiWaitReason,
  type CellValue,
  type DatabaseProperty,
  type DateValue,
} from "@whispmind/shared";
import { canFill, CHANGE_TOOLS, dayOf, isChatTool, MAX_CHANGE_ROWS, type ChatTool } from "./ai-changes.js";
import { rowDay } from "./ai-databases.js";
import { scopeOfSources, type ChangeCheck } from "./ai-recipes.js";
import { createSanitizer, type AiSanitizer } from "./ai-sanitize.js";
import { noteOutside, readsOutside } from "./ai-outside.js";
import { databaseOfRow, heldView, NO_CONVERSATION, trash, trashAllTheSame, undoChange, undoView, watchChange, writtenCells, type Coming } from "./ai-undo.js";
import { waitOf, type AskedChange, type Waits } from "./ai-waits.js";
import { noteRead, spacesNamed, trustedSpaces, untrusted } from "./ai-words.js";
import { aiRunTarget, audit } from "./audit.js";
import { prosemirrorToText, readContent } from "./collab.js";
import { listProperties, toRow } from "./databases.js";
import type { Db } from "./db/index.js";
import { aiRunProposals, aiRuns, pages, users, workspaces } from "./db/schema.js";
import { templateContents } from "./gallery.js";
import { builtinTemplate, isBuiltinTemplate } from "./gallery-builtins.js";
import { guestForbidden } from "./guests.js";
import { HttpError, notFound } from "./http.js";
import { ACT_AS_HEADER, AGENT_HEADER, ASSISTANT_AGENT, INTERNAL_HEADER, INTERNAL_SECRET, withWriteCheck } from "./internal.js";
import { findInbox } from "./inbox.js";
import { lockedError } from "./locks.js";
import { readSentMarkdown } from "./markdown-in.js";
import { ApiError, apiCaller, collectTools, type Call, type CollectedTool } from "./mcp.js";
import { originHeader } from "./origin.js";
import { countBelow } from "./pages.js";
import { CAN_CREATE_ROOT_PAGES, getChain, getPageRole, getWorkspaceRole, isTrashed, pageReader, requirePageRole, roleFromChain } from "./permissions.js";
import { getInstanceSettings } from "./settings.js";
import { remindsAt } from "./reminders.js";

/**
 * Changes an AI run suggested (rows of ai_run_proposals): what its owner looks at, and what applying one does. The
 * routes are routes/ai-proposals.ts; how a model comes to suggest something is ai-changes.ts.
 *
 * A suggestion is a call of a writing tool of the MCP server (mcp.ts), kept for later:
 * - only the tools of CHAT_TOOLS, whatever a stored row says. The call isn't bound by a token's scope, so this list
 *   is the only gate: nothing here shares, deletes for good or administers anything. Two of them aren't the MCP server's: to the
 *   trash go only rows and pages, never a database; and a reminder is only for its owner, about a note made in their own inbox;
 * - its arguments are checked with the tool's own schema when it is made and again when it is applied;
 * - its texts are cleaned when it is made and again when it is applied, with the sources of the run (ai-sanitize.ts);
 * - it is made by the owner's own request, one at a time. The engine only gets `proposalCheck`, whose tools can't make
 *   a request;
 * - the route behind the tool decides: it checks the owner's rights as they are then, as for any request of theirs.
 *
 * The changes of a quick answer (ai-quick.ts) are the same, but some of them are applied at once (ai-waits.ts). What was applied
 * can be taken back (ai-undo.ts).
 */

const id = z.string().min(1).max(200);
const markdown = z.string().min(1).optional();
const values = z.record(id, z.unknown()).refine((v) => Object.keys(v).length > 0);

/** What is kept beside the arguments of rows and cells, and isn't sent to the tool. */
const BESIDE = {
  /** An AiLeftOut: what of the model's change isn't in it. */
  leftOut: z.strictObject({ rows: z.number().int().min(0), columns: z.array(z.string()) }).optional(),
  /** Rows added before one was refused. */
  added: z.number().int().min(0).optional(),
  /** The places of the rows that are to be added although there is one like them: known until the change is kept (ai-quick.ts). */
  again: z.array(z.number().int().min(0)).optional(),
};

/**
 * The arguments as they are kept (ai-changes.ts makes them): those of the tool, but for the rows, which go together, and
 * what is noted BESIDE them.
 */
const KEPT = {
  create_page: z.strictObject({ spaceId: id, parentId: id.optional(), title: z.string().min(1), icon: z.string().optional(), markdown }),
  append_to_page: z.strictObject({ pageId: id, markdown: z.string().min(1) }),
  add_database_row: z.strictObject({ databaseId: id, rows: z.array(z.strictObject({ values, markdown })).min(1).max(MAX_CHANGE_ROWS), ...BESIDE }),
  update_database_row: z.strictObject({ databaseId: id, rowId: id, values, leftOut: BESIDE.leftOut }),
  // Only a ready-made template, and only as a new page.
  use_template: z.strictObject({ templateId: z.string().refine((v) => v.startsWith("builtin:") && isBuiltinTemplate(v.slice(8))), spaceId: id }),
  trash_row: z.strictObject({ pageId: id }),
  // A day, or a day and a time, on the clock of that zone: where the person was when they asked.
  add_reminder: z.strictObject({ text: z.string().min(1).max(REMINDER_TEXT_MAX), date: z.string().refine((v) => dayOf(v) === v), zone: z.string().refine(isTimeZone) }),
} satisfies Record<ChatTool, z.ZodType>;

export type Change = { [T in ChatTool]: { tool: T; args: z.infer<(typeof KEPT)[T]> } }[ChatTool];

/** The calls a change is made of: one, or one for each row to add. */
function callsOf(change: Change): Record<string, unknown>[] {
  if (change.tool === "add_database_row") return change.args.rows.map((row) => ({ databaseId: change.args.databaseId, ...row }));
  if (change.tool === "update_database_row") {
    const { leftOut: _, ...args } = change.args;
    return [args];
  }
  return [change.args];
}

/** The tools of the list, making their requests with `call`: those of the MCP server, one of them in its own way, and the two that it doesn't have. */
function toolsWith(call: Call): ReadonlyMap<string, CollectedTool> {
  // As if the person had written it there. Behind the empty line that the editor keeps at the end of a page, each note spoken into a list
  // would stand apart from the one before it.
  const appendToPage: CollectedTool = {
    schema: KEPT.append_to_page,
    run: async (args) => {
      const { pageId, markdown } = KEPT.append_to_page.parse(args);
      await call("POST", `/pages/${encodeURIComponent(pageId)}/content`, { markdown, beforeBlankLine: true });
      return { content: [{ type: "text", text: JSON.stringify({ ok: true }) }] };
    },
  };
  const schema = z.strictObject({ pageId: id });
  const trashRow: CollectedTool = {
    schema,
    run: async (args) => {
      const { pageId } = schema.parse(args);
      // The kind of page it is now is looked up by the route that says so; an editor of a database may remove its rows.
      const { page } = await call<{ page: { kind: string; parentId: string | null } }>("GET", `/pages/${encodeURIComponent(pageId)}?visit=false`);
      if (page.kind === "database") throw new ApiError(t("error.aiProposalOutdated"));
      await trash(call, page.kind === "row" ? page.parentId : null)(pageId);
      return { content: [{ type: "text", text: JSON.stringify({ ok: true }) }] };
    },
  };
  const addReminder: CollectedTool = {
    schema: KEPT.add_reminder,
    run: async (args) => {
      const { text, date, zone } = KEPT.add_reminder.parse(args);
      // Without a page: the route makes a note in their inbox, which the reminder is about. The note is what the change made.
      const { reminder } = await call<{ reminder: { pageId: string } }>("POST", "/reminders", { text, date, remindAt: remindsAt(date, zone).toISOString() });
      return { content: [{ type: "text", text: JSON.stringify({ id: reminder.pageId }) }] };
    },
  };
  return new Map([...collectTools(call, CHANGE_TOOLS), ["append_to_page", appendToPage] as const, ["trash_row", trashRow] as const, ["add_reminder", addReminder] as const]);
}

/** The tools with nobody to act for: they say whether arguments are theirs, and make no request. */
let checkers: ReadonlyMap<string, CollectedTool> | null = null;
function checker(tool: ChatTool): CollectedTool {
  checkers ??= toolsWith(async () => {
    throw new Error("A suggested change is applied by its owner only");
  });
  const found = checkers.get(tool);
  if (!found) throw new Error(`The MCP server has no tool ${tool}`);
  return found;
}

const fits = (change: Change) => callsOf(change).every((args) => checker(change.tool).schema.safeParse(args).success);

/** A stored or new suggestion as a change, or null when it isn't one: another tool, arguments that aren't the tool's. */
function changeFrom(tool: string, args: unknown): Change | null {
  if (!isChatTool(tool)) return null;
  const parsed = KEPT[tool].safeParse(args);
  if (!parsed.success) return null;
  const change = { tool, args: parsed.data } as Change;
  return fits(change) ? change : null;
}

/** For the last step of a run (ai-recipes.ts): keeps a suggestion only when it is a call of a tool of the list. */
export const proposalCheck = (): ChangeCheck => (_userId, draft) => (changeFrom(draft.tool, draft.arguments) ? draft : null);

/** What of a run its suggestions depend on. */
export interface ProposalRun {
  sources: readonly Pick<AiRunSource, "type" | "id" | "url">[];
  web: boolean;
}

/** What a suggestion comes to as things are now. */
export interface CurrentChange extends Pick<AiProposalPreview, "place" | "changes" | "overwrites" | "problem" | "revision"> {
  /** The change with its texts cleaned again; null when it can't be made any more. */
  change: Change | null;
}

/** The page, row or database is in the trash, deleted, or no longer shared with them; the space, no longer theirs. */
const gone = () => new HttpError(409, "proposal_gone", t("error.aiProposalGone"));
const outdated = () => new HttpError(409, "proposal_outdated", t("error.aiProposalOutdated"));
const noRights = () => new HttpError(403, "forbidden", t("error.aiProposalRights"));

const isEmpty = (value: CellValue) => value === null || value === undefined || value === "" || value === false || (Array.isArray(value) && !value.length);

/** A page, row, database or space by its names, as this person sees it; null when it is gone or they can't read it. */
function placeOf(db: Db, userId: string, id: string): AiProposalPlace | null {
  const chain = getChain(db, id);
  const page = chain[0];
  if (page) {
    if (isTrashed(chain) || !roleFromChain(db, userId, chain)) return null;
    const kind = page.kind === "database" || page.kind === "row" ? page.kind : "page";
    // A row may be shared without its database.
    const database = kind === "row" && roleFromChain(db, userId, chain.slice(1)) ? { database: chain[1]!.title } : {};
    // With the database, the day of the row: two rows of the same name are told apart by it.
    const day = "database" in database ? rowDay(db, chain[1]!.id, id) : null;
    return { kind, id, title: page.title, icon: page.icon, ...database, ...(day ? { date: day } : {}) };
  }
  const space = getWorkspaceRole(db, userId, id) && db.select({ name: workspaces.name, kind: workspaces.kind }).from(workspaces).where(eq(workspaces.id, id)).get();
  return space ? { kind: "space", id, title: space.kind === "personal" ? t("workspace.personal") : space.name, icon: null } : null;
}

/** What a cell loses or gains. An unticked box counts as empty: ticking it takes nothing away. */
function effectOf(property: DatabaseProperty, current: CellValue, proposed: CellValue): AiCellEffect {
  // A date without an end is stored with or without the word for it.
  const plain = (v: CellValue) => (property.type === "date" && v ? [(v as DateValue).start, (v as DateValue).end ?? null] : v);
  if ((isEmpty(current) && isEmpty(proposed)) || isDeepStrictEqual(plain(current), plain(proposed))) return "same";
  if (isEmpty(current)) return "fill";
  return proposed === null ? "clear" : "replace";
}

/**
 * The cells of a suggestion against the columns as they are now, in their order, cleaned again. A column that is gone or
 * takes other values since (another type, an option removed) refuses the whole change: nothing is left out unsaid.
 */
function cellsNow(properties: readonly DatabaseProperty[], kept: Record<string, unknown>, sanitizer: AiSanitizer): [DatabaseProperty, CellValue][] {
  const known = properties.filter((p) => p.id in kept);
  if (known.length !== Object.keys(kept).length) throw outdated();
  return known.map((p) => {
    const value = kept[p.id];
    if (!canFill(p.type)) throw outdated();
    if (value === null) return [p, null];
    // Options are ids of the column, not a text; a url must be one the run gathered, also in a column made one since.
    const clean = hasOptions(p.type) ? value : sanitizer.cell(p.type, value);
    const parsed = valueSchema(p.type).safeParse(clean);
    if (clean === null || !parsed.success) throw outdated();
    if (hasOptions(p.type) && [parsed.data].flat().some((v) => !p.config.options?.some((o) => o.id === v))) throw outdated();
    return [p, parsed.data];
  });
}

/** The last lines of a page, to show where a text would be added. */
const lastLines = (text: string) => text.trimEnd().split("\n").slice(-4).join("\n").slice(-400);

/**
 * What a suggestion would do now, for its owner to look at before applying it, and to apply: the place, what it writes
 * beside what is there, and why it can't be made, if so. It shows nothing the person can't read (any more), but still
 * what it would have written where that is gone. Rights and locks are looked at here to say so in time and in plain
 * words; the route that makes the change checks them itself.
 */
export function currentChange(app: FastifyInstance, userId: string, run: ProposalRun, kept: { tool: string; arguments: unknown }): CurrentChange {
  const { db } = app;
  const sanitizer = createSanitizer(scopeOfSources(run.sources, app.config.appUrl));
  const clean = (text: string | undefined) => (text === undefined ? "" : sanitizer.text(text).trim());
  const out: CurrentChange = { place: null, changes: [], overwrites: 0, problem: null, revision: "", change: null };
  /** What the change rests on besides its own arguments (columns, the values it replaces): a difference asks for another look. */
  let seen: unknown = null;

  /**
   * A page they can read, or could before it went to the trash (`trashed`: what it holds isn't shown any more).
   * `refuse` is thrown after what they may see of it was shown.
   */
  function pageAt(pageId: string, opts: { locks: boolean }) {
    if (!getPageRole(db, userId, pageId, { includeTrashed: true })) throw gone();
    const { page, role, chain } = requirePageRole(db, userId, pageId, "viewer", { includeTrashed: true });
    const trashed = isTrashed(chain);
    out.place = placeOf(db, userId, pageId);
    const refuse = trashed ? gone() : !atLeast(role, "editor") ? noRights() : opts.locks && page.locked ? lockedError(page.kind) : null;
    return { page, trashed, refuse };
  }
  function spaceAt(spaceId: string) {
    out.place = placeOf(db, userId, spaceId);
    if (!out.place) throw gone();
    if (!CAN_CREATE_ROOT_PAGES.includes(getWorkspaceRole(db, userId, spaceId)!)) throw noRights();
  }
  function cellsShown(cells: [DatabaseProperty, CellValue][], current: Record<string, CellValue>): AiProposalCell[] {
    return cells.map(([property, proposed]) => {
      const held = current[property.id] ?? null;
      return { property, current: held, proposed, effect: effectOf(property, held, proposed) };
    });
  }
  const columns = (cells: [DatabaseProperty, CellValue][]) => cells.map(([p]) => [p.id, p.name, p.type]);

  /** Fills `out`, and gives the change to make. */
  function look(change: Change): Change {
    switch (change.tool) {
      case "create_page": {
        const { args } = change;
        const body = clean(args.markdown);
        const title = clean(args.title).replace(/\s+/g, " ");
        const made = { spaceId: args.spaceId, ...(args.parentId ? { parentId: args.parentId } : {}), title, ...(args.icon ? { icon: args.icon } : {}) };
        out.changes = [{ kind: "page", title, icon: args.icon ?? null, markdown: body }];
        if (args.parentId) {
          const { page, refuse } = pageAt(args.parentId, { locks: false });
          if (refuse) throw refuse;
          // Moved to another space, where other people would read what is added to it.
          if (page.workspaceId !== args.spaceId || page.kind === "database") throw outdated();
        } else spaceAt(args.spaceId);
        return { tool: "create_page", args: { ...made, ...(body ? { markdown: body } : {}) } };
      }
      case "append_to_page": {
        const body = clean(change.args.markdown);
        out.changes = [{ kind: "append", end: "", markdown: body }];
        const { page, trashed, refuse } = pageAt(change.args.pageId, { locks: true });
        if (page.kind === "database") throw outdated();
        if (!trashed) out.changes = [{ kind: "append", end: lastLines(prosemirrorToText(readContent(app.collab, db, page.id))), markdown: body }];
        if (refuse) throw refuse;
        return { tool: "append_to_page", args: { pageId: page.id, markdown: body } };
      }
      case "add_database_row": {
        const { page, refuse } = pageAt(change.args.databaseId, { locks: false });
        if (page.kind !== "database") throw outdated();
        const properties = listProperties(db, page.id);
        const rows = change.args.rows.map((row) => ({ cells: cellsNow(properties, row.values, sanitizer), markdown: clean(row.markdown) }));
        out.changes = rows.map((row) => ({ kind: "row", cells: cellsShown(row.cells, {}), markdown: row.markdown }));
        seen = rows.map((row) => columns(row.cells));
        if (refuse) throw refuse;
        const made = rows.map((row) => ({ values: Object.fromEntries(row.cells.map(([p, v]) => [p.id, v])), ...(row.markdown ? { markdown: row.markdown } : {}) }));
        return { tool: "add_database_row", args: { databaseId: page.id, rows: made } };
      }
      case "update_database_row": {
        const { page, trashed, refuse } = pageAt(change.args.rowId, { locks: true });
        if (page.kind !== "row" || page.template || page.parentId !== change.args.databaseId) throw outdated();
        const properties = listProperties(db, page.parentId);
        const cells = cellsNow(properties, change.args.values, sanitizer);
        if (trashed) {
          // Only what it would have written: what the row held isn't shown any more.
          out.changes = [{ kind: "row", cells: cellsShown(cells, {}), markdown: "" }];
          throw gone();
        }
        const row = toRow(db.select().from(pages).where(eq(pages.id, page.id)).get()!, properties);
        const shown = cellsShown(cells, row.values);
        out.changes = [{ kind: "cells", cells: shown }];
        out.overwrites = shown.filter((c) => c.effect === "replace" || c.effect === "clear").length;
        seen = [columns(cells), shown.map((c) => c.current)];
        if (refuse) throw refuse;
        return { tool: "update_database_row", args: { databaseId: page.parentId, rowId: page.id, values: Object.fromEntries(cells.map(([p, v]) => [p.id, v])) } };
      }
      case "use_template": {
        const key = change.args.templateId.slice(8);
        if (!isBuiltinTemplate(key)) throw outdated();
        const file = builtinTemplate(key, currentLocale());
        const { name, description, icon } = file;
        out.changes = [{ kind: "template", name, description, icon, contents: templateContents(file), automations: file.automations?.length ?? 0 }];
        spaceAt(change.args.spaceId);
        const settings = getInstanceSettings(db);
        if (!settings.templateGallery || !settings.builtinTemplates) throw new HttpError(403, "gallery_off", t("gallery.off"));
        return change;
      }
      case "trash_row": {
        const { page, refuse } = pageAt(change.args.pageId, { locks: false });
        if (page.kind === "database" || page.template) throw outdated();
        // Its name also once it is there: they see it in the trash too.
        out.changes = [{ kind: "trash", title: page.title, icon: page.icon, what: page.kind === "row" ? "row" : "page" }];
        seen = [page.title, countBelow(db, page.id)];
        if (refuse) throw refuse;
        // A page only by those with full access to it, as in the app; a row by whoever edits its database.
        const rights = page.kind === "row" && page.parentId ? atLeast(getPageRole(db, userId, page.parentId), "editor") : atLeast(getPageRole(db, userId, page.id), "full");
        if (!rights) throw noRights();
        return change;
      }
      case "add_reminder": {
        const { date, zone } = change.args;
        const text = clean(change.args.text).replace(/\s+/g, " ");
        out.changes = [{ kind: "reminder", text, date }];
        // Guests have no inbox, where its note would go; and that of others may have been moved to where they only read by now.
        if (db.select({ role: users.role }).from(users).where(eq(users.id, userId)).get()?.role === "guest") throw guestForbidden();
        const inbox = findInbox(db, userId);
        if (inbox && !atLeast(getPageRole(db, userId, inbox), "editor")) throw noRights();
        if (remindsAt(date, zone).getTime() <= Date.now()) throw new HttpError(400, "invalid_input", t("reminders.pastTime"));
        return { tool: "add_reminder", args: { text, date, zone } };
      }
    }
  }

  try {
    const change = changeFrom(kept.tool, kept.arguments);
    if (!change) throw outdated();
    const made = look(change);
    if (!fits(made)) throw outdated();
    out.change = made;
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    out.problem = err.message;
  }
  out.revision = createHash("sha256")
    .update(JSON.stringify([kept.tool, out.change?.args ?? null, seen]))
    .digest("base64url")
    .slice(0, 22);
  return out;
}

/** Makes requests as this person, with the assistant named in the logs. */
function callerFor(app: FastifyInstance, userId: string, more: Record<string, string> = {}): Call {
  const headers = {
    ...more,
    [ACT_AS_HEADER]: userId,
    [INTERNAL_HEADER]: INTERNAL_SECRET,
    [AGENT_HEADER]: ASSISTANT_AGENT,
    // As changes made with an API token: automations may tell them apart from those people make themselves.
    ...originHeader("agent"),
  };
  return apiCaller(app, headers);
}

/** The tools of the list, making their requests as this person. */
export const proposalTools = (app: FastifyInstance, userId: string, headers?: Record<string, string>): ReadonlyMap<string, CollectedTool> => toolsWith(callerFor(app, userId, headers));

/** What applying a change came to: how many of its calls were made, what they made, and why it stopped, if so. */
export interface AppliedChange {
  done: number;
  total: number;
  ref: string | null;
  error: string | null;
  /** Nothing was made, as it has to wait for a look after all (AtOnce). */
  waits?: true;
  /** Nothing was made, as the server is about to stop. */
  stopped?: true;
  /** What it takes to take back what was made (ai-undo.ts); null for nothing. */
  undo: Record<string, unknown> | null;
  /** The pages and rows that hold a text it wrote now. */
  wrote: string[];
}

/** What a change does, for keeping what it takes to undo it. */
function comingOf({ tool, args }: Change): Coming {
  switch (tool) {
    case "create_page":
    case "use_template":
    case "add_reminder":
      return { does: "make", databaseId: null };
    case "add_database_row":
      return { does: "make", databaseId: args.databaseId };
    case "update_database_row":
      return { does: "write", databaseId: args.databaseId, rowId: args.rowId, columns: Object.keys(args.values) };
    case "append_to_page":
      return { does: "append", pageId: args.pageId, blocks: readSentMarkdown(args.markdown).content?.length ?? 0 };
    case "trash_row":
      return { does: "trash", id: args.pageId };
  }
}

/** The id a tool answers with, when it made something. */
function madeId(content: { type: string; text?: unknown }[]): string | null {
  const answer = JSON.parse(String(content[0]?.text ?? "{}")) as { id?: unknown; pageId?: unknown };
  const made = answer.id ?? answer.pageId;
  return typeof made === "string" ? made : null;
}

/**
 * Whether a change that nobody has looked at may be written where it is about to be (`written`: all the pages and rows), asked in the very
 * transaction that writes it (WriteCheck).
 */
export type AtOnce = (written: readonly string[]) => Waits;

/** Why a change isn't made without a look, in a sentence. */
const waitText = ({ why }: Waits): string => {
  const said = why.find((one) => one !== "off" && one !== "problem");
  return said ? t(`ai.waits.${said}`, { rows: AI_QUICK_LIMITS.rows, changes: AI_QUICK_LIMITS.changes }) : t("ai.waits.why");
};
const mustWait = (atOnce: AtOnce) => (written: readonly string[]) => {
  const waits = atOnce(written);
  if (waits.why.length) throw new HttpError(409, "change_waits", waitText(waits));
};

/**
 * Makes a change for its owner, whose rights the routes check. Stops at the first refusal; what was made stays. `today`: the day where the
 * person is, from which the columns of a new row count that begin with today; without it, the server's.
 */
export const applyChange = (app: FastifyInstance, userId: string, change: Change, atOnce?: AtOnce, today?: string): Promise<AppliedChange> =>
  withWriteCheck(atOnce && mustWait(atOnce), (headers) => makeCalls(app, userId, change, proposalTools(app, userId, headers).get(change.tool)!, today));

/** Told to stop, the server takes no request any more, not even its own. */
const isStopping = (err: unknown): boolean => (err as { code?: unknown } | null)?.code === "FST_ERR_REOPENED_CLOSE_SERVER";
/** The app takes this for a server that is away: once there is one again, it asks what became of the press. */
const stopping = () => new HttpError(503, "stopping", t("offline.unavailable"));

async function makeCalls(app: FastifyInstance, userId: string, change: Change, tool: CollectedTool, today?: string): Promise<AppliedChange> {
  const calls = callsOf(change).map((args) => (change.tool === "add_database_row" && today ? { ...args, today } : args));
  const made: (string | null)[] = [];
  let error: string | null = null;
  let waits: true | undefined;
  let stopped: true | undefined;
  const undoing = watchChange(app, userId, comingOf(change));
  /** The database a row was in, which is asked for before the row goes. */
  const from = change.tool === "trash_row" ? databaseOfRow(app.db, change.args.pageId) : null;
  for (const args of calls) {
    try {
      made.push(madeId((await tool.run(args)).content));
    } catch (err) {
      if (!made.length && isStopping(err)) stopped = true;
      else if (!(err instanceof ApiError)) app.log.error({ err, tool: change.tool }, "A suggested change couldn't be applied");
      error = err instanceof ApiError ? err.message : t("error.internal");
      if (err instanceof ApiError && err.code === "change_waits") waits = true;
      break;
    }
  }
  const { args } = change;
  const about = "rowId" in args ? args.rowId : "pageId" in args ? args.pageId : "databaseId" in args ? args.databaseId : null;
  // The person's open tabs read again what was changed, as when a page is locked elsewhere. They hear of new pages anyway.
  const changed = made.length ? [about, "databaseId" in args ? args.databaseId : from] : [];
  for (const pageId of new Set(changed)) if (pageId) app.liveEvents.notify(userId, { type: "page", pageId });
  // One row or page made: that one; several rows: their database.
  const ref = !made.length ? null : calls.length === 1 && made[0] ? made[0] : about;
  const ids = made.filter((id) => id !== null);
  return {
    done: made.length,
    total: calls.length,
    ref,
    error,
    ...(waits && !made.length ? { waits } : {}),
    ...(stopped ? { stopped } : {}),
    undo: made.length ? undoing(ids) : null,
    wrote: made.length ? writtenIn(app.db, change, ids) : [],
  };
}

/** Where a change wrote a text of the model's: a date, a number or an option moved there says nothing of what was read. */
function writtenIn(db: Db, { tool, args }: Change, made: string[]): string[] {
  const texts = (databaseId: string, values: Record<string, unknown>) => {
    const words = new Set(listProperties(db, databaseId).filter((p) => ["title", "text", "url", "email", "phone"].includes(p.type)).map((p) => p.id));
    return Object.entries(values).some(([id, value]) => words.has(id) && typeof value === "string" && !!value.trim());
  };
  switch (tool) {
    case "create_page":
    case "add_database_row":
    case "add_reminder":
      return made;
    case "append_to_page":
      return [args.pageId];
    case "update_database_row":
      return texts(args.databaseId, args.values) ? [args.rowId] : [];
    default:
      return [];
  }
}

/** The person's other tabs show it as well. */
const tell = (app: FastifyInstance, userId: string, runId: string) => app.liveEvents.notify(userId, { type: "ai_run", runId });

const decided = () => new HttpError(409, "proposal_decided", t("error.aiProposalDecided"));

/**
 * Applies an open suggestion for its owner, `now` being what it comes to at this moment, and gives it as it is afterwards, also
 * when it was refused: its status is then "failed", and its error says why. `req`: for the log. `atOnce`: for one that nobody has looked at.
 * `today`: as for applyChange. It is open again, and nothing is changed, when it has to wait after all, and when the server stops before
 * anything was made.
 */
export async function applyProposal(
  app: FastifyInstance,
  user: { id: string; name: string; email: string },
  proposal: typeof aiRunProposals.$inferSelect,
  now: CurrentChange,
  req: FastifyRequest | null = null,
  atOnce?: AtOnce,
  today?: string,
): Promise<typeof aiRunProposals.$inferSelect> {
  const { db } = app;
  const mine = and(eq(aiRunProposals.id, proposal.id), eq(aiRunProposals.status, "open"));
  if (!db.update(aiRunProposals).set({ status: "applying" }).where(mine).run().changes) throw decided();
  // A change that is known not to work isn't tried; for any other, the route it goes through has the last word.
  const applied: AppliedChange = now.change
    ? await applyChange(app, user.id, now.change, atOnce, today)
    : { done: 0, total: 1, ref: null, error: now.problem, undo: null, wrote: [] };
  if (applied.waits || applied.stopped) {
    db.update(aiRunProposals).set({ status: "open" }).where(eq(aiRunProposals.id, proposal.id)).run();
    if (applied.stopped) throw stopping();
    return proposal;
  }
  // What was read for it from outside, or of the words of others, may stand there now, also after a look or while their space was
  // trusted: it causes no change without one later either, as long as that isn't trusted. An answer of the chat knows itself whether it
  // was given such a text. Only of a run are the sources looked at, as they are now.
  if (applied.wrote.length) {
    const read = resultOf(db, proposal.runId);
    if (typeof read?.outside === "boolean" ? read.outside || read.web === true : readsOutside(db, read)) noteOutside(db, applied.wrote, "answer");
    for (const id of applied.wrote) noteRead(db, user.id, id, waitsIn(read).others);
  }
  const error = applied.error === null ? null : applied.done ? t("error.aiProposalPartly", { done: applied.done, total: applied.total, reason: applied.error }) : applied.error;
  const outcome = {
    status: error === null ? ("applied" as const) : ("failed" as const),
    appliedRef: applied.ref,
    error,
    decidedAt: new Date(),
    undo: applied.undo,
    // Which of its rows are there: its owner can still look at the others.
    ...(error !== null && applied.done ? { arguments: { ...proposal.arguments, added: applied.done } } : {}),
  };
  db.update(aiRunProposals).set(outcome).where(eq(aiRunProposals.id, proposal.id)).run();
  if (applied.done) {
    const rows = applied.total > 1 ? { rows: applied.done } : {};
    audit(db, req, { action: "ai.proposal_applied", actor: user, target: aiRunTarget({ id: proposal.runId }), details: { tool: proposal.tool, ...rows } });
  }
  tell(app, user.id, proposal.runId);
  return { ...proposal, ...outcome };
}

const resultOf = (db: Db, runId: string) => db.select({ result: aiRuns.result }).from(aiRuns).where(eq(aiRuns.id, runId)).get()?.result as Parameters<typeof readsOutside>[1];

/** A change of an earlier answer, by the id that one keeps its changes under and its own. */
export interface SpokenOf {
  answer: string;
  change: string;
}

/** Notes with earlier answers which of their changes the person was told wait, and when: "apply it", said to that, is a word about these (applyAnswer). */
export function noteSpokenOf(db: Db, changes: readonly SpokenOf[], at = Date.now()) {
  for (const id of new Set(changes.map(({ answer }) => answer))) {
    const result = resultOf(db, id);
    const those = changes.flatMap(({ answer, change }) => (answer === id ? [change] : []));
    if (result) db.update(aiRuns).set({ result: { ...result, spokenOf: { at, changes: those } } }).where(eq(aiRuns.id, id)).run();
  }
}

/** The answers before one that are looked at for what still waits under them, the newest first. */
const ANSWERS_ABOVE = 20;
/** What still waits, and can be made, under the answers before this one in its conversation; `named`: when they were told of it since this one came, or 0. */
function waitingAbove(app: FastifyInstance, userId: string, runId: string): (SpokenOf & { named: number })[] {
  const above = app.db.all<{ id: string; since: number | null }>(
    sql`SELECT r.id, json_extract(r.result, '$.spokenOf.at') >= this.created_at AS since FROM ai_runs r JOIN ai_runs this ON this.id = ${runId} WHERE r.user_id = ${userId} AND r.origin = 'chat' AND r.rowid < this.rowid
        AND r.origin_id = this.origin_id AND r.origin_id <> ${NO_CONVERSATION} AND EXISTS (SELECT 1 FROM ai_run_proposals p WHERE p.run_id = r.id AND p.status = 'open')
        ORDER BY r.rowid DESC LIMIT ${ANSWERS_ABOVE}`,
  );
  return above.reverse().flatMap(({ id, since }) => {
    const result = resultOf(app.db, id) as { spokenOf?: { at: number; changes: string[] } } | undefined;
    const waits = changesOf(app, userId, id, result).filter(({ proposal, problem }) => proposal.status === "open" && !problem);
    return waits.map(({ proposal }) => ({ answer: id, change: proposal.id, named: since && result?.spokenOf?.changes.includes(proposal.id) ? result.spokenOf.at : 0 }));
  });
}

/** Dismisses an open suggestion for its owner. */
export function dismissProposal(app: FastifyInstance, userId: string, proposal: typeof aiRunProposals.$inferSelect): typeof aiRunProposals.$inferSelect {
  const row = app.db
    .update(aiRunProposals)
    .set({ status: "dismissed", decidedAt: new Date() })
    .where(and(eq(aiRunProposals.id, proposal.id), eq(aiRunProposals.status, "open")))
    .returning()
    .get();
  if (!row) throw decided();
  tell(app, userId, proposal.runId);
  return row;
}

/**
 * Applies the suggestions of one run or quick answer that its owner looked at together, in their order (see lowestFirst), each with the
 * revision that was on their screen. One that has changed since, or can't be made any more, stays open and doesn't hold up the others:
 * `left` says why. So does one that would replace a value by now, as its revision is another one then. One that somebody has decided
 * meanwhile is passed over. When the server stops, those that aren't made yet stay open as well.
 *
 * `byWords`: the person said so in the chat, and pressed nothing. What a word isn't enough for (pressReasons) stays open, and so does all of
 * an answer that has a newer one in its conversation, but for what the person was told since waits here (`noteSpokenOf`). `above`: what still waits under
 * the answers before it then. They are told of it with what came of their word, so that one more word is about that.
 */
export async function applyAnswer(
  app: FastifyInstance,
  user: { id: string; name: string; email: string },
  run: { id: string; result: unknown },
  asked: readonly { id: string; revision: string }[],
  req: FastifyRequest | null = null,
  byWords = false,
  today?: string,
): Promise<{ changes: AiProposalPreview[]; left: AiChangeLeft[]; above?: SpokenOf[] }> {
  const { db } = app;
  const left: AiChangeLeft[] = [];
  const chosen = chosenOf(db, run.id, asked);
  // What goes to the trash was shown with the number of pages below it: one of those that goes first, at this very press, is no change since.
  const counted = new Map(chosen.flatMap((p) => (p.tool === "trash_row" ? [[p.id, currentChange(app, user.id, proposalRun(run.result), p).revision]] : [])));
  const { at = 0, changes: named = [] } = (run.result as { spokenOf?: { at: number; changes: string[] } } | null)?.spokenOf ?? {};
  const [older, since] = [byWords && hasNewer(db, user.id, run.id), byWords && hasNewer(db, user.id, run.id, at)];
  const above = byWords && !older ? waitingAbove(app, user.id, run.id) : [];
  // Told with this answer of what waits further up, they mean that by the same word, and "undo that" is about both.
  const told = Math.max(0, ...above.map(({ named }) => named));
  if (told) noteSpokenOf(db, chosen.map(({ id }) => ({ answer: run.id, change: id })), told);
  for (const proposal of lowestFirst(db, chosen)) {
    // Those before it took their time: it may have been decided in another tab meanwhile.
    if (!isStillOpen(db, proposal.id) || wentAlong(db, user.id, proposal)) continue;
    // As things are now: a change before it may have changed them.
    const now = currentChange(app, user.id, proposalRun(run.result), proposal);
    const same = !(named.includes(proposal.id) ? since : older) && asked.find((one) => one.id === proposal.id)!.revision === (counted.get(proposal.id) ?? now.revision);
    const reason = now.problem ?? (same ? null : t("error.aiProposalChanged"));
    if (reason !== null) {
      left.push({ id: proposal.id, reason });
      continue;
    }
    let press = byWords ? pressReasons(db, user.id, run.result, proposal, now) : [];
    // Asked once more as it is written, with all that it writes to.
    const atOnce: AtOnce = (written) => ({ why: (press = pressReasons(db, user.id, run.result, proposal, now, written)).filter((one) => one !== "replaces"), places: [] });
    try {
      const { status } = press.length ? proposal : await applyProposal(app, user, proposal, now, req, byWords ? atOnce : undefined, today);
      if (press.length && status === "open") left.push({ id: proposal.id, reason: pressText(press[0]!, now), press });
    } catch (err) {
      // Decided in another tab at this very moment.
      if (!(err instanceof HttpError && err.code === "proposal_decided")) throw err;
    }
  }
  noteSpokenOf(db, above.filter(({ named }) => !named));
  return { changes: changesOf(app, user.id, run.id, run.result), left, ...(above.length ? { above: above.map(({ answer, change }) => ({ answer, change })) } : {}) };
}

/** What the rules of ai-waits.ts look at in a change. */
export function askedOf(tool: ChatTool, change: Change | null, targetId: string | null, db: Db, userId: string): AskedChange {
  const args = (change?.args ?? {}) as { rows?: { values: Record<string, unknown> }[]; values?: Record<string, unknown>; databaseId?: string; parentId?: string };
  const isSpace = tool === "use_template" || (tool === "create_page" && !args.parentId);
  const columns = args.rows ? args.rows.flatMap((row) => Object.keys(row.values)) : Object.keys(args.values ?? {});
  const chain = targetId && !isSpace ? getChain(db, targetId) : [];
  return {
    tool,
    // The note of a reminder goes to their inbox, which others may read: a new one, made for it, is theirs alone.
    placeId: tool === "add_reminder" ? findInbox(db, userId) : isSpace ? null : targetId,
    spaceId: isSpace ? targetId : null,
    databaseId: tool === "add_database_row" || tool === "update_database_row" ? (args.databaseId ?? null) : null,
    columns: [...new Set(columns)],
    rows: args.rows?.length ?? (tool === "update_database_row" || tool === "trash_row" ? 1 : 0),
    possible: !!change && !isTrashed(chain),
  };
}

/**
 * Why a word isn't enough to apply an open suggestion, as things are now; nothing when it is. A microphone may hear somebody else, or a
 * radio: so a word applies only what adds, can be taken back, is read by nobody but the person, in whatever space, and rests on nothing that
 * a stranger or somebody they don't trust may have written. That they are asked each time, or that there are many, is what the word is for.
 * `written`: as waitOf has it.
 */
function pressReasons(db: Db, userId: string, result: unknown, { id, tool, targetId }: Suggestion, now: CurrentChange, written: readonly string[] = []): AiPressReason[] {
  if (!isChatTool(tool)) return ["problem"];
  // Only an answer of the chat knows what it was given (`outside`), and since version 6.4.0 also whose words these were (`others`).
  const { outside, web, others: known } = (result ?? {}) as { outside?: unknown; web?: unknown; others?: unknown };
  const { why, others } = waitsIn(result);
  const asked = { ...askedOf(tool, now.change, targetId, db, userId), there: !!why[id]?.includes("there") };
  const read = { outside: outside !== false || web === true || !Array.isArray(known), others: untrusted(others, trustedSpaces(db, userId)) };
  const waits = waitOf(db, { userId, applies: true, ...read, trusted: new Set(), changes: [asked] }, asked, written);
  const reasons = waits.why.filter((one) => one !== "off" && one !== "many" && one !== "broke");
  return now.overwrites ? [...reasons, "replaces"] : reasons;
}
type Suggestion = Pick<typeof aiRunProposals.$inferSelect, "id" | "tool" | "targetId">;

/** The same in a sentence. */
const pressText = (why: AiPressReason, { overwrites }: CurrentChange): string =>
  why === "replaces" ? t("ai.changes.overwrites", { count: overwrites }) : why === "problem" ? t("error.aiProposalOutdated") : t(`ai.waits.${why}`);

/** Whether an answer with changes came after this one in its conversation, and after this moment (ms): what the person says then is about that one. */
const hasNewer = (db: Db, userId: string, runId: string, after = 0): boolean =>
  !!db.get(
    sql`SELECT 1 FROM ai_runs r JOIN ai_runs this ON this.id = ${runId} WHERE r.user_id = ${userId} AND r.origin = 'chat' AND r.rowid > this.rowid
        AND r.created_at > ${after}
        AND ((r.origin_id = this.origin_id AND r.origin_id <> ${NO_CONVERSATION}) OR json_extract(r.result, '$.after') = this.id)`,
  );

/**
 * The suggestions in their order, but for what goes to the trash: among these, a page goes before the one it is below. Else it would be
 * there with that one already, and its own suggestion couldn't be made any more. Taken back the other way round, each finds its place.
 */
function lowestFirst(db: Db, proposals: (typeof aiRunProposals.$inferSelect)[]): (typeof aiRunProposals.$inferSelect)[] {
  const depth = new Map(proposals.flatMap((p) => (p.tool === "trash_row" && p.targetId ? [[p, getChain(db, p.targetId).length]] : [])));
  const going = [...depth.keys()].sort((a, b) => depth.get(b)! - depth.get(a)!);
  return proposals.map((p) => (depth.has(p) ? going.shift()! : p));
}

const isStillOpen = (db: Db, id: string): boolean => db.select({ status: aiRunProposals.status }).from(aiRunProposals).where(eq(aiRunProposals.id, id)).get()?.status === "open";

/** Dismisses those of one run or quick answer for its owner that are still open. */
export function dismissAnswer(app: FastifyInstance, userId: string, run: { id: string; result: unknown }, ids: readonly string[]): AiProposalPreview[] {
  for (const proposal of chosenOf(app.db, run.id, ids.map((id) => ({ id })))) if (proposal.status === "open") dismissProposal(app, userId, proposal);
  return changesOf(app, userId, run.id, run.result);
}

/** These suggestions of a run, in its order. One that isn't among them is answered as if it didn't exist, before anything is done. */
function chosenOf(db: Db, runId: string, asked: readonly { id: string }[]): (typeof aiRunProposals.$inferSelect)[] {
  const ids = new Set(asked.map((one) => one.id));
  const chosen = db
    .select()
    .from(aiRunProposals)
    .where(and(eq(aiRunProposals.runId, runId), inArray(aiRunProposals.id, [...ids])))
    .orderBy(asc(aiRunProposals.seq))
    .all();
  if (chosen.length !== ids.size) throw notFound();
  return chosen;
}

/** Takes an applied suggestion back for its owner, or makes it again (undoChange). */
export async function undoProposal(
  app: FastifyInstance,
  user: { id: string; name: string; email: string },
  proposal: typeof aiRunProposals.$inferSelect,
  way: "undo" | "redo",
  req: FastifyRequest | null = null,
): Promise<{ row: typeof aiRunProposals.$inferSelect; left: string[] }> {
  const done = await undoChange(app, user.id, proposal.id, way, callerFor(app, user.id)).catch((err: unknown) => {
    throw isStopping(err) ? stopping() : err;
  });
  // Made again, it is applied once more.
  const action = way === "undo" ? "ai.proposal_undone" : "ai.proposal_applied";
  audit(app.db, req, { action, actor: user, target: aiRunTarget({ id: proposal.runId }), details: { tool: proposal.tool } });
  tell(app, user.id, proposal.runId);
  return done;
}

/** Moves pages and rows to the trash that an undo left, as others had added to them (trashAllTheSame). */
export async function trashStaying(
  app: FastifyInstance,
  user: { id: string; name: string; email: string },
  proposal: typeof aiRunProposals.$inferSelect,
  asked: readonly { id: string; revision: string }[],
  req: FastifyRequest | null = null,
): Promise<typeof aiRunProposals.$inferSelect> {
  const row = await trashAllTheSame(app, user.id, proposal.id, asked, callerFor(app, user.id));
  audit(app.db, req, { action: "ai.proposal_undone", actor: user, target: aiRunTarget({ id: proposal.runId }), details: { tool: proposal.tool } });
  tell(app, user.id, proposal.runId);
  return row;
}

/** Why the changes of a quick answer waited when they were made. */
export interface Waiting {
  /** By the change's id. */
  why: Record<string, AiWaitReason[]>;
  /** The spaces whose others may have written something that the answer read (ai-words.ts). */
  others: string[];
  /** By the change's id: the spaces in which others can read what it writes. */
  places: Record<string, string[]>;
  /** The first pages from outside that the answer was given, where that was kept (OUTSIDE_SHOWN at most). */
  outsideFrom: string[];
  /** The changes that were closed as a later answer has a newer one in place of them, by their ids (ai-quick.ts). */
  replacedBy: Readonly<Record<string, unknown>>;
}

/** The most pages from outside that are named beside a change. */
const OUTSIDE_SHOWN = 3;

/** Why each change of a quick answer waited when it was made, as the answer's result keeps it. */
export function waitsIn(result: unknown): Waiting {
  const { waits, others, places, outsideFrom, replacedBy } = (result ?? {}) as { waits?: unknown; others?: unknown; places?: unknown; outsideFrom?: unknown; replacedBy?: unknown };
  const ids = (list: unknown) => (Array.isArray(list) ? list.filter((id): id is string => typeof id === "string") : []);
  return {
    why: waits && typeof waits === "object" ? (waits as Waiting["why"]) : {},
    others: ids(others),
    places: places && typeof places === "object" ? (places as Waiting["places"]) : {},
    outsideFrom: ids(outsideFrom).slice(0, OUTSIDE_SHOWN),
    replacedBy: replacedBy && typeof replacedBy === "object" ? (replacedBy as Waiting["replacedBy"]) : {},
  };
}

/**
 * What was read from outside for a change that waits for it, or did until it was applied, by name: only pages that this person can read as
 * things are now. These names are for the person alone, and never for a model.
 */
function outsideRead(db: Db, userId: string, p: { id: string; status: string }, { why, outsideFrom }: Waiting): Pick<AiRunProposalView, "outsideRead"> {
  if (!["open", "applied"].includes(p.status) || !why[p.id]?.includes("outside")) return {};
  const read = outsideFrom.flatMap((id) => placeOf(db, userId, id) ?? []);
  return read.length ? { outsideRead: read } : {};
}

/** What goes to the trash with a page or a row, or went there: only for who can read it. */
function goesAlong(db: Db, userId: string, p: { tool: string; targetId: string | null; status: string }): Pick<AiRunProposalView, "along"> {
  if (p.tool !== "trash_row" || p.targetId === null) return {};
  const reader = pageReader(db, userId);
  const chain = reader.chain(p.targetId);
  const roles = reader.roles(chain);
  if (!roles[0]) return {};
  // Of a page above it that they can't read, nothing is said: it is only gone.
  const first = p.status === "open" ? chain.findIndex((page) => page.deletedAt !== null) : -1;
  const went = first > 0 && roles[first] ? { went: chain[first]!.title } : {};
  return { along: { pages: countBelow(db, p.targetId), above: chain.flatMap((page, i) => (i && roles[i] ? [page.id] : [])), ...went } };
}

/**
 * Whether what an open suggestion would move to the trash went there with a page above it: it counts as done. Nothing is noted of it, so
 * that it is open again once that page is back.
 */
export const wentAlong = (db: Db, userId: string, p: { tool: string; targetId: string | null; status: string }): boolean => goesAlong(db, userId, p).along?.went !== undefined;

/** Whether the person's changes are applied at once by now, by the same rule as when they are made (ai-quick.ts). */
function appliesNow(db: Db, userId: string): boolean {
  const { aiRuns, aiRunGuests } = getInstanceSettings(db);
  const them = db.select({ role: users.role, applies: users.applyAiChanges }).from(users).where(eq(users.id, userId)).get();
  return aiRuns && !!them?.applies && (them.role !== "guest" || aiRunGuests);
}

/** Why an open change waits, as things are now: that they are asked first, or a space trusted since, is no reason any more. */
function waitingNow(db: Db, userId: string, p: { id: string; status: string }, { why, others, places }: Waiting): Pick<AiRunProposalView, "waits" | "trust" | "onlyRead"> {
  const kept = p.status === "open" ? (why[p.id] ?? []) : [];
  const waits = kept.includes("off") && appliesNow(db, userId) ? kept.filter((reason) => reason !== "off") : kept;
  if (!waits.includes("untrusted")) return { waits, trust: [] };
  const trusted = trustedSpaces(db, userId);
  const readers = untrusted(places[p.id] ?? [], trusted);
  const left = [...new Set([...untrusted(others, trusted), ...readers])];
  return left.length ? { waits, trust: spacesNamed(db, userId, left), ...(readers.length ? {} : { onlyRead: true as const }) } : { waits: waits.filter((reason) => reason !== "untrusted"), trust: [] };
}

/** What of a run, or of a quick answer, its suggestions depend on, from its result. */
export function proposalRun(result: unknown): ProposalRun {
  const { sources, web } = (result ?? {}) as Partial<ProposalRun>;
  return { sources: Array.isArray(sources) ? sources : [], web: web === true };
}

/** What a suggestion does, as its owner looks at it: as things are now or, once it is applied, as it was made. */
export function previewOf(app: FastifyInstance, userId: string, result: unknown, proposal: typeof aiRunProposals.$inferSelect): AiProposalPreview {
  const run = proposalRun(result);
  const now = currentChange(app, userId, run, proposal);
  const { change: _change, ...shown } = now;
  const made = { changes: shown.changes.map((change) => asMade(change, writtenCells(proposal), wroteNothing(proposal))), overwrites: 0, problem: null };
  return {
    proposal: proposalView(app, userId, proposal, waitsIn(result)),
    ...shown,
    ...(proposal.status === "applied" ? made : {}),
    web: run.web,
    ...(proposal.status === "open" && !pressReasons(app.db, userId, result, proposal, now).length ? { byWord: true as const } : {}),
  };
}

/** All that a run, or a quick answer, suggested or changed, in its order. */
export const changesOf = (app: FastifyInstance, userId: string, runId: string, result: unknown): AiProposalPreview[] =>
  app.db
    .select()
    .from(aiRunProposals)
    .where(eq(aiRunProposals.runId, runId))
    .orderBy(asc(aiRunProposals.seq))
    .all()
    .map((p) => previewOf(app, userId, result, p));

/**
 * Takes back all that can be of one run or quick answer, the last change first, or makes it again in its order. A change that
 * stays doesn't keep the others from it; when all of them stay, it is refused, and says why. `left`: the names of what stayed. `only`: of all
 * its changes these alone, by their ids.
 */
export async function undoAnswer(
  app: FastifyInstance,
  user: { id: string; name: string; email: string },
  runId: string,
  way: "undo" | "redo",
  req: FastifyRequest | null = null,
  only?: ReadonlySet<string>,
): Promise<{ changes: AiProposalPreview[]; left: string[] }> {
  const { db } = app;
  const rows = lowestFirst(db, db.select().from(aiRunProposals).where(eq(aiRunProposals.runId, runId)).orderBy(asc(aiRunProposals.seq)).all());
  const open = rows.filter((p) => (!only || only.has(p.id)) && undoView(p).undo === (way === "undo" ? "ready" : "undone"));
  const left: string[] = [];
  let refusal: unknown = new HttpError(409, "proposal_undone", t("error.aiUndoOver"));
  let done = 0;
  for (const proposal of way === "undo" ? open.reverse() : open) {
    try {
      left.push(...(await undoProposal(app, user, proposal, way, req)).left);
      done++;
    } catch (err) {
      if (!(err instanceof HttpError) || err.statusCode === 503) throw err;
      left.push(...((err.details as { left?: string[] } | undefined)?.left ?? []));
      refusal = err;
    }
  }
  if (!done) throw refusal;
  const result = db.select({ result: aiRuns.result }).from(aiRuns).where(eq(aiRuns.id, runId)).get()?.result;
  return { changes: changesOf(app, user.id, runId, result), left };
}

/** Whether these changes write only what is there already. */
export const isSoAlready = (changes: AiProposalPreview["changes"]): boolean =>
  changes.length > 0 && changes.every((change) => change.kind === "cells" && change.cells.length > 0 && change.cells.every((cell) => cell.effect === "same"));

/** Whether an applied change is known to have written nothing: there is nothing to undo of it, as long as that would be kept. */
const wroteNothing = (p: typeof aiRunProposals.$inferSelect): boolean =>
  p.status === "applied" && !p.undo && !!p.decidedAt && Date.now() - p.decidedAt.getTime() < AI_UNDO_DAYS * 24 * 3600_000;

/**
 * An applied change as it was made: its cells as they were before and as it left them (`written`), whatever they hold now. One that
 * wrote `nothing` found them as it would have left them.
 */
function asMade(change: AiProposalPreview["changes"][number], written: ReturnType<typeof writtenCells>, nothing: boolean): AiProposalPreview["changes"][number] {
  // The page ends with it now.
  if (change.kind === "append") return { ...change, end: "" };
  if (change.kind === "cells" && nothing) return { kind: "cells", cells: change.cells.map((cell) => ({ ...cell, current: cell.proposed, effect: "same" as const })) };
  if (change.kind !== "cells" || !written) return change;
  const cells = change.cells.map((cell) => {
    const was = written.find((one) => one.id === cell.property.id);
    if (!was) return { ...cell, current: cell.proposed, effect: "same" as const };
    const [current, proposed] = [was.before as CellValue, was.after as CellValue];
    return { ...cell, current, proposed, effect: effectOf(cell.property, current, proposed) };
  });
  return { kind: "cells", cells };
}

/** A suggestion as its owner sees it in the run. `waiting`: of its answer (waitsIn). */
export function proposalView(app: FastifyInstance, userId: string, p: typeof aiRunProposals.$inferSelect, waiting: Waiting = waitsIn(null)): AiRunProposalView {
  const { db } = app;
  const { leftOut, added } = z.object(BESIDE).safeParse(p.arguments).data ?? {};
  const along = goesAlong(db, userId, p);
  const status = along.along?.went === undefined ? p.status : "applied";
  return {
    id: p.id,
    seq: p.seq,
    tool: p.tool,
    targetId: p.targetId,
    place: p.targetId === null ? null : placeOf(db, userId, p.targetId),
    summary: p.summary,
    leftOut: leftOut ?? null,
    status,
    ...(status === "dismissed" && p.id in waiting.replacedBy ? { replaced: true as const } : {}),
    // Only while it can be opened: not once it is in the trash, deleted, or no longer shared with them.
    appliedRef: p.appliedRef && placeOf(db, userId, p.appliedRef) ? p.appliedRef : null,
    added: added ?? 0,
    error: p.error,
    createdAt: p.createdAt.toISOString(),
    decidedAt: p.decidedAt?.toISOString() ?? null,
    ...waitingNow(db, userId, { id: p.id, status }, waiting),
    ...outsideRead(db, userId, p, waiting),
    ...along,
    ...undoView(p),
    stays: heldView(app, userId, p),
  };
}

/**
 * At start: a change being applied when the server stopped is given up, and says so. It isn't made again: part of it
 * may be there.
 */
export function failInterrupted(db: Db) {
  const cut = db
    .select({ id: aiRunProposals.id, locale: users.locale })
    .from(aiRunProposals)
    .innerJoin(aiRuns, eq(aiRuns.id, aiRunProposals.runId))
    .innerJoin(users, eq(users.id, aiRuns.userId))
    .where(eq(aiRunProposals.status, "applying"))
    .all();
  for (const p of cut) {
    const locale = isLocale(p.locale) ? p.locale : DEFAULT_LOCALE;
    db.update(aiRunProposals)
      .set({ status: "failed", error: tIn(locale, "error.aiProposalInterrupted"), decidedAt: new Date() })
      .where(eq(aiRunProposals.id, p.id))
      .run();
  }
}
