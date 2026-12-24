import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { AI_QUICK_LIMITS, automationTriggerSchema, buttonStepSchema, COMPUTED_TYPES, type AiWaitReason, type AutomationTrigger, type ButtonStep } from "@whispmind/shared";
import type { ChangeTool } from "./ai-changes.js";
import { isSynced } from "./ai-outside.js";
import { listProperties } from "./databases.js";
import type { Db } from "./db/index.js";
import { automations, calendarFeeds, pages, users } from "./db/schema.js";
import type { ProseMirrorNode } from "./collab.js";
import { findCalendarBlock } from "./ical.js";
import { readersOf } from "./permissions.js";

/**
 * Which changes of a quick answer (ai-quick.ts) wait for a press, although the person who asked has them applied at once.
 * A change is applied without a look only when it is small, when it stays among the members who see the place anyway, when
 * nobody is told of it and nothing leaves the server for it, and when all that was read for the answer is the person's own or from a
 * space they trust (ai-words.ts). In doubt it waits: a press costs little.
 *
 * Whom a change tells is found out from what is set up at that moment, not by trying: rows tell somebody only by way of the
 * routines of their database, of a calendar kept in step with it, or of a template that new rows start from and that mentions
 * them. (A text the assistant writes can't mention anybody: a mention isn't Markdown.) So the routines that are on and that such a change could set off are looked at, whatever their
 * conditions say: one is let pass only when all it does is to tell the person who asks, or to fill in cells of the same row. What it
 * fills in can set off another one: a date that then arrives. That one is looked at too, and may only tell the person who asks.
 */

/** What of a change these rules look at. */
export interface AskedChange {
  tool: ChangeTool;
  /** The page, row or database it is made in; null for the top of a space. */
  placeId: string | null;
  /** The database whose rows it adds or changes. */
  databaseId: string | null;
  /** The columns it writes. */
  columns: readonly string[];
  /** The rows it adds or changes. */
  rows: number;
  /** Whether it can be applied as things are. */
  possible: boolean;
}

/** Whether a calendar block that shows this database has an .ics link: whoever has the link reads its rows without signing in. */
function hasFeed(db: Db, databaseId: string): boolean {
  const feeds = db.select({ blockId: calendarFeeds.blockId, content: pages.contentJson }).from(calendarFeeds).innerJoin(pages, eq(pages.id, calendarFeeds.pageId)).all();
  return feeds.some(({ blockId, content }) => findCalendarBlock(content as ProseMirrorNode | null, blockId)?.some((source) => source.databaseId === databaseId));
}

/** Whether somebody who isn't a member can open this page: with a public link, or as a guest. */
function isShared(db: Db, pageId: string): boolean {
  const { accounts, link } = readersOf(db, pageId);
  if (link) return true;
  const guests = db.select({ id: users.id }).from(users).where(eq(users.role, "guest")).all();
  return guests.some((guest) => accounts.has(guest.id));
}

/** Whether new rows of this database start as a copy of a page that mentions somebody, who is then told. */
const templateMentions = (db: Db, databaseId: string): boolean =>
  !!db.get(
    sql`select 1 from pages t join pages d on d.default_template_id is not null and (t.id = d.default_template_id or t.parent_id = d.default_template_id)
        where d.id = ${databaseId} and t.content_json like '%"userMention"%'`,
  );

const stepsSchema = z.array(buttonStepSchema);

/** Whether a routine of the database that this change could set off does more than it may without a look. */
function tellsOthers(db: Db, userId: string, databaseId: string, change: Pick<AskedChange, "tool" | "columns">): boolean {
  // What is changed here is sent to the calendar, where others may see it.
  if (isSynced(db, databaseId)) return true;
  if (change.tool === "add_database_row" && templateMentions(db, databaseId)) return true;
  const list = db
    .select({ trigger: automations.trigger, steps: automations.steps, createdBy: automations.createdBy })
    .from(automations)
    .where(and(eq(automations.databaseId, databaseId), eq(automations.enabled, true)))
    .all()
    .map((a) => ({ trigger: automationTriggerSchema.safeParse(a.trigger).data, steps: stepsSchema.safeParse(a.steps).data, createdBy: a.createdBy }));
  if (!list.length) return false;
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
  /** The columns filled in by the routines that are let pass. */
  const filled = new Set<string>();
  for (const { trigger, steps, createdBy } of list) {
    if (trigger && !setOff(trigger)) continue;
    // In doubt: one nobody can read.
    if (!trigger || !steps) return true;
    for (const step of steps) {
      if (step.type === "update_row") for (const id of Object.keys(step.values)) filled.add(id);
      else if (!tellsOnlyThem(step, createdBy)) return true;
    }
  }
  if (!filled.size) return false;
  // What a routine changes sets off no other one, but for those that wait for a date.
  return list.some(
    ({ trigger, steps, createdBy }) =>
      trigger?.type === "date_reached" && (filled.has(trigger.propertyId) || computed.has(trigger.propertyId)) && !steps?.every((step) => tellsOnlyThem(step, createdBy)),
  );
}

/** What of an answer decides whether its changes wait. */
export interface AskedChanges {
  userId: string;
  /** Whether the person has changes applied at once. */
  applies: boolean;
  /** Whether something from outside was read for it. */
  outside: boolean;
  /** Whether a text of a space was read that others write in and that the person doesn't trust. */
  untrusted: boolean;
  changes: readonly AskedChange[];
}

/** Why each change of an answer waits, in their order; none for those that may be applied at once. */
export function waitsOf(db: Db, asked: AskedChanges): AiWaitReason[][] {
  const { userId, changes } = asked;
  const rows = changes.reduce((n, c) => n + c.rows, 0);
  const many = changes.length > AI_QUICK_LIMITS.changes || rows > AI_QUICK_LIMITS.rows;
  return changes.map((change) => {
    const waits: AiWaitReason[] = [];
    if (!asked.applies) waits.push("off");
    if (many) waits.push("many");
    if (change.tool === "trash_row") waits.push("trash");
    if (change.tool === "use_template") waits.push("template");
    if ((change.placeId && isShared(db, change.placeId)) || (change.databaseId && hasFeed(db, change.databaseId))) waits.push("shared");
    if (change.databaseId && tellsOthers(db, userId, change.databaseId, change)) waits.push("others");
    // Trusting the space would change nothing while something from outside was read as well.
    if (asked.outside) waits.push("outside");
    else if (asked.untrusted) waits.push("untrusted");
    if (!change.possible) waits.push("problem");
    return waits;
  });
}
