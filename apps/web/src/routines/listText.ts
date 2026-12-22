import { collator, intlLocale, t, type RoutineRefs, type RoutineSummary } from "@whispmind/shared";
import { pageTitle } from "../lib/tree";
import { isUnreadable } from "./form";
import type { ChipTone } from "./StateChip";
import { listLine } from "./summary";

/** What a row of the list says it is. */
export type RowState = "on" | "off" | "failed" | "paused" | "held" | "manual";

/** What needs a person comes first: a routine only by hand is one of those too, when something went wrong with it. */
export function rowState(r: RoutineSummary): RowState {
  if (r.pausedReason) return "paused";
  if (r.holds > 0) return "held";
  if (r.lastRun?.status === "error") return "failed";
  if (r.trigger.type === "manual") return "manual";
  return r.enabled ? "on" : "off";
}

/** The chip beside the name, only where there is something to say. */
export const CHIPS = {
  on: null,
  manual: null,
  off: { tone: "neutral", key: "routine.state.off" },
  failed: { tone: "red", key: "routine.state.failed" },
  paused: { tone: "red", key: "routine.state.paused" },
  held: { tone: "blue", key: "routine.state.held" },
} as const satisfies Record<RowState, { tone: ChipTone; key: string } | null>;

/** Turned off by a person: greyed. One paused by the server stands out instead, and one only by hand has no off. */
export const isOff = (r: RoutineSummary) => !r.enabled && !r.pausedReason && r.trigger.type !== "manual";

const needsLook = (r: RoutineSummary) => ["paused", "held", "failed"].includes(rowState(r));

/** "Needs a look" first, then the others; both by name. */
export function groupRoutines(list: readonly RoutineSummary[]) {
  const names = collator({ sensitivity: "base", numeric: true });
  const sorted = [...list].sort((a, b) => names.compare(a.name, b.name) || a.id.localeCompare(b.id));
  return { attention: sorted.filter(needsLook), others: sorted.filter((r) => !needsLook(r)) };
}

/** A run that is on its way: the list keeps asking while there is one. */
export const isLive = (r: Pick<RoutineSummary, "lastRun">) => ["queued", "running", "waiting"].includes(r.lastRun?.status ?? "");

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "today", "yesterday", "on Saturday" within a week, else "1 Dec" (with the year in another year). */
export function relativeDay(at: string, now = new Date()): string {
  const day = new Date(at);
  // A clock a little ahead of this device must not say "tomorrow".
  const ago = Math.max(0, Math.round((startOfDay(now) - startOfDay(day)) / 86_400_000));
  if (ago <= 1) return new Intl.RelativeTimeFormat(intlLocale(), { numeric: "auto" }).format(-ago, "day");
  if (ago < 7) return t("routine.list.onDay", { day: day.toLocaleDateString(intlLocale(), { weekday: "long" }) });
  return day.toLocaleDateString(
    intlLocale(),
    day.getFullYear() === now.getFullYear() ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" },
  );
}

/** What the last run came to, in counts only: nothing here is a title or a value. */
function resultWords(r: RoutineSummary): string {
  const run = r.lastRun!;
  if (run.status === "error") return t("routine.list.failed");
  if (run.status === "skipped") return t("routine.list.skipped");
  if (run.status === "held") return r.holds > 0 ? t("routine.list.waiting", { count: r.holds }) : t("routine.list.waitingOk");
  const o = run.outcome;
  const changed = [
    o?.rows ? t("routine.list.rows", { count: o.rows }) : "",
    o?.pages ? t("routine.list.pages", { count: o.pages }) : "",
    o?.appended ? t("routine.list.appended", { count: o.appended }) : "",
    o?.updated ? t("routine.list.updated", { count: o.updated }) : "",
  ].filter(Boolean);
  if (changed.length) return changed.join(", ");
  return o?.told ? t("routine.list.told", { count: o.told }) : t("routine.list.done");
}

/**
 * When it runs, in words. The reduced view has only the type of the trigger, so only the kind can be said there.
 */
function whenWords(r: RoutineSummary, refs: RoutineRefs, now: Date): string {
  const { trigger } = r;
  if (isUnreadable(trigger)) return t("automation.trigger.unreadable");
  const lacks = (field: string) => !(field in trigger);
  const typeOnly =
    r.reduced ||
    (trigger.type === "schedule" && lacks("frequency")) ||
    ((trigger.type === "date_reached" || trigger.type === "property_changed") && lacks("propertyId")) ||
    (trigger.type === "row_changed" && lacks("propertyIds"));
  return typeOnly ? t(`routine.list.when.${trigger.type}`) : listLine({ ...r, lastRun: null }, refs, now, { database: false });
}

/**
 * The second line of a row: the database (on the home page), when it runs, whom it runs as (someone else's), and how
 * the last run went, or that one is at work (`starting`: asked for just now, the server hasn't said yet).
 */
export function secondLine(
  r: RoutineSummary,
  { refs, inDatabase, starting = false, now = new Date() }: { refs: RoutineRefs; inDatabase: boolean; starting?: boolean; now?: Date },
): string {
  // An untitled database is still named: without a name its routine would read like a personal one.
  const ref = !inDatabase && r.databaseId ? refs.pages[r.databaseId] : undefined;
  const database = ref && pageTitle(ref.title);
  const run = r.lastRun;
  const state = starting
    ? t("automation.state.running")
    : run && isLive(r)
      ? t(`automation.state.${run.status as "queued" | "running" | "waiting"}`)
      : run
        ? t("routine.list.last", { result: resultWords(r), day: relativeDay(run.at, now) })
        : "";
  return [
    database,
    whenWords(r, refs, now),
    r.mine ? "" : t("routine.list.runsAs", { name: r.ownerName ?? t("routine.list.someone") }),
    state,
  ]
    .filter(Boolean)
    .join(" · ");
}
