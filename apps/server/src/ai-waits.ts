import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { AI_QUICK_LIMITS, automationTriggerSchema, buttonStepSchema, COMPUTED_TYPES, type AiWaitReason } from "@whispmind/shared";
import type { ChangeTool } from "./ai-changes.js";
import { isSynced } from "./ai-outside.js";
import { listProperties } from "./databases.js";
import type { Db } from "./db/index.js";
import { automations, users } from "./db/schema.js";
import { readersOf } from "./permissions.js";

/**
 * Which changes of a quick answer (ai-quick.ts) wait for a press, although the person who asked has them applied at once.
 * A change is applied without a look only when it is small, when it stays among the members who see the place anyway, when
 * nobody is told of it and nothing leaves the server for it, and when no text from outside was read for the answer. In
 * doubt it waits: a press costs little.
 *
 * Whom a change tells is found out from what is set up at that moment, not by trying: rows tell somebody only by way of the
 * routines of their database, of a calendar kept in step with it, or of a template that new rows start from and that mentions
 * them. (A text the assistant writes can't mention anybody: a mention isn't Markdown.) So the routines that are on and that such a change could set off are looked at, whatever their
 * conditions say: one is let pass only when all it does is to tell the person who asks, or to fill in cells of the same row.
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
    .all();
  if (!list.length) return false;
  const computed = new Set(
    listProperties(db, databaseId)
      .filter((p) => COMPUTED_TYPES.includes(p.type))
      .map((p) => p.id),
  );
  const writes = (id: string) => change.columns.includes(id) || computed.has(id);
  const added = change.tool === "add_database_row";
  return list.some((a) => {
    const read = automationTriggerSchema.safeParse(a.trigger);
    if (!read.success) return true;
    const trigger = read.data;
    if ("from" in trigger && trigger.from && !trigger.from.includes("agent")) return false;
    const setsOff =
      trigger.type === "row_added"
        ? added
        : trigger.type === "row_changed"
          ? !added && (!trigger.propertyIds.length || trigger.propertyIds.some(writes))
          : trigger.type === "property_changed"
            ? !added && writes(trigger.propertyId)
            : // A new row may take its date from the column's default value.
              trigger.type === "date_reached" && (added || writes(trigger.propertyId));
    if (!setsOff) return false;
    const steps = stepsSchema.safeParse(a.steps);
    if (!steps.success) return true;
    return !steps.data.every(
      (step) => step.type === "update_row" || (step.type === "notify" && a.createdBy === userId && step.to.every((target) => target.kind === "runner")),
    );
  });
}

/** Why each change of an answer waits, in their order; none for those that may be applied at once. */
export function waitsOf(db: Db, asked: { userId: string; applies: boolean; outside: boolean; changes: readonly AskedChange[] }): AiWaitReason[][] {
  const { userId, changes } = asked;
  const rows = changes.reduce((n, c) => n + c.rows, 0);
  const many = changes.length > AI_QUICK_LIMITS.changes || rows > AI_QUICK_LIMITS.rows;
  return changes.map((change) => {
    const waits: AiWaitReason[] = [];
    if (!asked.applies) waits.push("off");
    if (many) waits.push("many");
    if (change.tool === "trash_row") waits.push("trash");
    if (change.tool === "use_template") waits.push("template");
    if (change.placeId && isShared(db, change.placeId)) waits.push("shared");
    if (change.databaseId && tellsOthers(db, userId, change.databaseId, change)) waits.push("others");
    if (asked.outside) waits.push("outside");
    if (!change.possible) waits.push("problem");
    return waits;
  });
}
