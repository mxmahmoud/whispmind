import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { AI_QUICK_LIMITS, automationTriggerSchema, buttonStepSchema, COMPUTED_TYPES, type AiWaitReason, type AutomationTrigger, type ButtonStep } from "@whispmind/shared";
import type { ChatTool } from "./ai-changes.js";
import { isSynced } from "./ai-outside.js";
import { untrusted } from "./ai-words.js";
import { listProperties } from "./databases.js";
import type { Db } from "./db/index.js";
import { automations, calendarFeeds, pages } from "./db/schema.js";
import type { ProseMirrorNode } from "./collab.js";
import { findCalendarBlock } from "./ical.js";
import { getPageMeta } from "./pages.js";
import { readersOf, readersOfSpace } from "./permissions.js";
import { isSyncedSpace } from "./spaces-move.js";

/**
 * Which changes of a quick answer (ai-quick.ts) wait for a press, although the person who asked has them applied at once.
 * A change is applied without a look only when it is small, when nobody but the person can read what it writes or it stands in a space
 * they trust, when nobody is told of it and nothing leaves the server for it, and when all that was read for the answer is the person's own
 * or from a space they trust (ai-words.ts). In doubt it waits: a press costs little.
 *
 * A reminder is made at once also for a person who wants to press for each change: it is theirs alone, and "remind me at eight" is said
 * by somebody whose hands aren't free. All the other rules hold for it: one that the words of others may have brought about waits, and
 * so does one whose note others could read, where the inbox stands in a place that isn't the person's alone.
 *
 * Who can read what is written is asked whosever words were read. A text that has a private note copied is written by somebody who means
 * to read the copy: they can't, where nobody else reads, even if their words passed for the person's own.
 *
 * Whom a change tells is found out from what is set up at that moment, not by trying: rows tell somebody only by way of the
 * routines of their database, of a calendar kept in step with it, or of a template that new rows start from and that mentions
 * them. (A text the assistant writes can't mention anybody: a mention isn't Markdown.) So the routines that are on and that such a change could set off are looked at, whatever their
 * conditions say: one is let pass only when all it does is to tell the person who asks, or to fill in cells of the same row. What it
 * fills in can set off another one: a date that then arrives. That one is looked at too, and may only tell the person who asks.
 */

/** What of a change these rules look at. */
export interface AskedChange {
  tool: ChatTool;
  /** The page, row or database it is made in; null for the top of a space. */
  placeId: string | null;
  /** The space at whose top it makes a page; null for any other place. */
  spaceId: string | null;
  /** The database whose rows it adds or changes. */
  databaseId: string | null;
  /** The columns it writes. */
  columns: readonly string[];
  /** The rows it adds or changes. */
  rows: number;
  /** Whether it can be applied as things are. */
  possible: boolean;
  /** It adds rows that are there already and not done: the person is asked whether they want them twice. */
  there?: boolean;
  /** It writes only what is there: there is nothing to make, and nothing to wait for. */
  settled?: boolean;
}

/** Whether a calendar block that shows this database has an .ics link: whoever has the link reads its rows without signing in. */
function hasFeed(db: Db, databaseId: string): boolean {
  const feeds = db.select({ blockId: calendarFeeds.blockId, content: pages.contentJson }).from(calendarFeeds).innerJoin(pages, eq(pages.id, calendarFeeds.pageId)).all();
  return feeds.some(({ blockId, content }) => findCalendarBlock(content as ProseMirrorNode | null, blockId)?.some((source) => source.databaseId === databaseId));
}

/** Who besides this person can read places: `strangers` with a public link or as guests, and the `spaces` in which anybody else can. */
function otherReaders(db: Db, userId: string, places: { pages: Iterable<string>; space: string | null }): { strangers: boolean; spaces: Set<string> } {
  const found = { strangers: false, spaces: new Set<string>() };
  const look = (space: string, accounts: ReadonlySet<string>) => {
    const others = db.all<{ guest: number }>(
      sql`select distinct role = 'guest' as guest from users where id <> ${userId} and id in (select value from json_each(${JSON.stringify([...accounts])}))`,
    );
    if (others.some((one) => one.guest)) found.strangers = true;
    // Who reads a space on the server that it is kept in step with isn't known here.
    if (others.some((one) => !one.guest) || isSyncedSpace(db, space)) found.spaces.add(space);
  };
  if (places.space) look(places.space, readersOfSpace(db, places.space));
  for (const id of new Set(places.pages)) {
    const page = getPageMeta(db, id);
    // One that is gone is written to by nobody: the route refuses.
    if (!page) continue;
    const { accounts, link } = readersOf(db, id);
    if (link) found.strangers = true;
    look(page.workspaceId, accounts);
  }
  return found;
}

/** Whether new rows of this database start as a copy of a page that mentions somebody, who is then told. */
const templateMentions = (db: Db, databaseId: string): boolean =>
  !!db.get(
    sql`select 1 from pages t join pages d on d.default_template_id is not null and (t.id = d.default_template_id or t.parent_id = d.default_template_id)
        where d.id = ${databaseId} and t.content_json like '%"userMention"%'`,
  );

const stepsSchema = z.array(buttonStepSchema);

/** What a change of a database's rows sets off that isn't written by the change itself. */
interface SetOff {
  /** Whether a routine that it could set off does more than it may without a look, or it leaves the server. */
  tells: boolean;
  /** The columns that the other routines fill in, in the same row. */
  fills: ReadonlySet<string>;
}

function setOffBy(db: Db, userId: string, databaseId: string, change: Pick<AskedChange, "tool" | "columns">): SetOff {
  /** The columns filled in by the routines that are let pass. */
  const fills = new Set<string>();
  const tells = { tells: true, fills };
  // What is changed here is sent to the calendar, where others may see it.
  if (isSynced(db, databaseId)) return tells;
  if (change.tool === "add_database_row" && templateMentions(db, databaseId)) return tells;
  const list = db
    .select({ trigger: automations.trigger, steps: automations.steps, createdBy: automations.createdBy })
    .from(automations)
    .where(and(eq(automations.databaseId, databaseId), eq(automations.enabled, true)))
    .all()
    .map((a) => ({ trigger: automationTriggerSchema.safeParse(a.trigger).data, steps: stepsSchema.safeParse(a.steps).data, createdBy: a.createdBy }));
  if (!list.length) return { tells: false, fills };
  const computed = new Set(
    listProperties(db, databaseId)
      .filter((p) => COMPUTED_TYPES.includes(p.type))
      .map((p) => p.id),
  );
  const writes = (id: string) => change.columns.includes(id) || computed.has(id);
  const added = change.tool === "add_database_row";
  const setOff = (trigger: AutomationTrigger): boolean => {
    if ("from" in trigger && trigger.from && !trigger.from.includes("agent")) return false;
    switch (trigger.type) {
      case "row_added":
        return added;
      case "row_changed":
        return !added && (!trigger.propertyIds.length || trigger.propertyIds.some(writes));
      case "property_changed":
        return !added && writes(trigger.propertyId);
      case "date_reached":
        // A new row may take its date from the column's default value.
        return added || writes(trigger.propertyId);
      default:
        return false;
    }
  };
  const tellsOnlyThem = (step: ButtonStep, createdBy: string) => step.type === "notify" && createdBy === userId && step.to.every((target) => target.kind === "runner");
  for (const { trigger, steps, createdBy } of list) {
    if (trigger && !setOff(trigger)) continue;
    // In doubt: one nobody can read.
    if (!trigger || !steps) return tells;
    for (const step of steps) {
      if (step.type === "update_row") for (const id of Object.keys(step.values)) fills.add(id);
      else if (!tellsOnlyThem(step, createdBy)) return tells;
    }
  }
  // What a routine changes sets off no other one, but for those that wait for a date.
  const goesOn =
    fills.size > 0 &&
    list.some(
      ({ trigger, steps, createdBy }) =>
        trigger?.type === "date_reached" && (fills.has(trigger.propertyId) || computed.has(trigger.propertyId)) && !steps?.every((step) => tellsOnlyThem(step, createdBy)),
    );
  return { tells: goesOn, fills };
}

/**
 * Where these columns of a row write as well, when they are two-way relations: into the rows of the database they lead to. Which ones a
 * routine will link isn't known, so any that somebody can open by itself counts.
 */
function otherSides(db: Db, databaseId: string, columns: ReadonlySet<string>): string[] {
  if (!columns.size) return [];
  const targets = listProperties(db, databaseId).flatMap((p) => (columns.has(p.id) && p.type === "relation" && p.config.twinPropertyId && p.config.databaseId) || []);
  return targets.flatMap((id) => [
    id,
    ...db
      .all<{ id: string }>(
        sql`select p.id from pages p where p.parent_id = ${id} and (exists (select 1 from effective_page_permissions s where s.page_id = p.id) or exists (select 1 from public_links l where l.page_id = p.id))`,
      )
      .map((row) => row.id),
  ]);
}

/** What of an answer decides whether its changes wait. */
export interface AskedChanges {
  userId: string;
  /** Whether the person has changes applied at once. */
  applies: boolean;
  /** False once nothing may be changed for them any more, be it a reminder: AI runs were turned off meanwhile. */
  acts?: boolean;
  /** The reply broke off while they were being written: whoever asked is to see first what is there. */
  broke?: boolean;
  /** Whether something from outside was read for it. */
  outside: boolean;
  /** The spaces whose others may have written something that was read for it. */
  others: Iterable<string>;
  /** The spaces that the person trusts. */
  trusted: ReadonlySet<string>;
  changes: readonly AskedChange[];
}

/** Why a change waits; nothing when it may be applied at once. */
export interface Waits {
  why: AiWaitReason[];
  /** The spaces that the person doesn't trust and in which others can read what it writes. */
  places: string[];
}

/** Why one change of an answer waits, as things are now. `written`: what it writes to besides its place, once that is known. */
export function waitOf(db: Db, asked: AskedChanges, change: AskedChange, written: readonly string[] = []): Waits {
  const { userId, changes } = asked;
  if (change.settled) return { why: [], places: [] };
  const why: AiWaitReason[] = [];
  if (change.there) why.push("there");
  // Nobody but the person sees a reminder, and one that waits for a press may come too late.
  if (!asked.applies && (change.tool !== "add_reminder" || asked.acts === false)) why.push("off");
  // What isn't made at once anyway doesn't hold up the others.
  const counted = changes.filter((c) => !c.there && !c.settled);
  if (counted.length > AI_QUICK_LIMITS.changes || counted.reduce((n, c) => n + c.rows, 0) > AI_QUICK_LIMITS.rows) why.push("many");
  if (asked.broke) why.push("broke");
  if (change.tool === "trash_row") why.push("trash");
  if (change.tool === "use_template") why.push("template");
  const { tells, fills } = change.databaseId ? setOffBy(db, userId, change.databaseId, change) : { tells: false, fills: new Set<string>() };
  const readers = otherReaders(db, userId, {
    pages: [change.placeId, change.databaseId, ...written, ...(change.databaseId ? otherSides(db, change.databaseId, fills) : [])].filter((id) => id !== null),
    space: change.spaceId,
  });
  const places = untrusted(readers.spaces, asked.trusted);
  if (readers.strangers || (change.databaseId && hasFeed(db, change.databaseId))) why.push("shared");
  if (tells) why.push("others");
  // Trusting the space would change nothing while something from outside was read as well.
  if (asked.outside) why.push("outside");
  else if (places.length || untrusted(asked.others, asked.trusted).length) why.push("untrusted");
  if (!change.possible) why.push("problem");
  return { why, places };
}

/** Why each change of an answer waits, in their order. */
export const waitsOf = (db: Db, asked: AskedChanges): Waits[] => asked.changes.map((change) => waitOf(db, asked, change));
