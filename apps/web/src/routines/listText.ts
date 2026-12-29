import { collator, intlLocale, t, type MessageKey, type RoutineRefs, type RoutineSummary } from "@whispmind/shared";
import { pageTitle } from "../lib/tree";
import { isUnreadable } from "./form";
import type { ChipTone } from "./StateChip";
import { capital, listLine } from "./summary";

/** What a row of the list says it is. */
export type RowState = "on" | "off" | "failed" | "missed" | "paused" | "held" | "manual" | "aiOff" | "weatherOff";

/**
 * What needs a person comes first: a routine only by hand is one of those too, when something went wrong with it. `noAi`:
 * it uses AI, which is off for routines, so that it does nothing although it is on. `noWeather`: the same for the forecast.
 */
export function rowState(r: RoutineSummary, noAi = false, noWeather = false): RowState {
  if (r.pausedReason) return "paused";
  if (r.holds > 0) return "held";
  if (r.lastRun?.status === "error") return "failed";
  if (r.lastRun?.reason === "missed") return "missed";
  if ((noAi || noWeather) && (r.enabled || r.trigger.type === "manual")) return noAi ? "aiOff" : "weatherOff";
  if (r.trigger.type === "manual") return "manual";
  return r.enabled ? "on" : "off";
}

interface Chip {
  tone: ChipTone;
  key: MessageKey;
  /** The same in a word or two, for a phone. */
  short: MessageKey;
}

/** The chip beside the name, only where there is something to say. */
export const CHIPS: Record<RowState, Chip | null> = {
  on: null,
  manual: null,
  off: { tone: "neutral", key: "routine.state.off", short: "routine.state.off" },
  aiOff: { tone: "neutral", key: "routine.state.aiOff", short: "routine.state.aiOff" },
  weatherOff: { tone: "neutral", key: "routine.state.weatherOff", short: "routine.state.weatherOff" },
  failed: { tone: "red", key: "routine.state.failed", short: "routine.list.failed" },
  missed: { tone: "amber", key: "routine.state.missed", short: "routine.list.missed" },
  paused: { tone: "red", key: "routine.state.paused", short: "recurrence.paused" },
  held: { tone: "blue", key: "routine.state.held", short: "routine.state.yourOk" },
};

/** What the chip of a routine that Whispmind paused says instead, where it was not after errors. */
const PAUSED: Partial<Record<NonNullable<RoutineSummary["pausedReason"]>, MessageKey>> = { column: "routine.state.pausedColumn" };

/** The chip of a row in a state: that of the state, which for a paused routine says why it was paused. */
export function chipOf(r: Pick<RoutineSummary, "pausedReason">, state: RowState): Chip | null {
  const chip = CHIPS[state];
  const why = state === "paused" && r.pausedReason ? PAUSED[r.pausedReason] : undefined;
  return chip && why ? { ...chip, key: why } : chip;
}

export const chipText = (chip: Chip, phone: boolean) => (phone ? capital(t(chip.short)) : t(chip.key));

/** Turned off by a person: greyed. One paused by the server stands out instead, and one only by hand has no off. */
export const isOff = (r: RoutineSummary) => !r.enabled && !r.pausedReason && r.trigger.type !== "manual";

const needsLook = (r: RoutineSummary) => ["paused", "held", "failed", "missed"].includes(rowState(r));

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

/** What the last run came to, in counts only: nothing here is a title or a value. Of several things only the first. */
function resultWords(r: RoutineSummary): string {
  const run = r.lastRun!;
  if (run.status === "error") return t("routine.list.failed");
  // That there was nothing to report is no run left out: it is what the run came to.
  if (run.status === "skipped") return t(run.reason === "missed" ? "routine.list.missed" : run.reason === "nothing_to_say" ? "routine.line.nothingToSay" : "routine.list.skipped");
  if (run.status === "held") return t("routine.list.waitingOk");
  const o = run.outcome;
  if (o?.rows) return t("routine.list.rows", { count: o.rows });
  if (o?.pages) return t("routine.list.pages", { count: o.pages });
  if (o?.appended) return t("routine.list.appended", { count: o.appended });
  if (o?.updated) return t("routine.list.updated", { count: o.updated });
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
 * the last run went, or that one is at work (`starting`: asked for just now, the server hasn't said yet). That the last
 * run failed, was missed, or waits for an OK, is not said again under a chip that says it. On a phone it is when it runs, alone: there
 * is no room for more in any language.
 */
export function secondLine(
  r: RoutineSummary,
  { refs, inDatabase, starting = false, phone = false, now = new Date() }: { refs: RoutineRefs; inDatabase: boolean; starting?: boolean; phone?: boolean; now?: Date },
): string {
  if (phone) return whenWords(r, refs, now);
  // An untitled database is still named: without a name its routine would read like a personal one.
  const ref = !inDatabase && r.databaseId ? refs.pages[r.databaseId] : undefined;
  const database = ref && pageTitle(ref.title);
  const run = r.lastRun;
  const chip = rowState(r);
  const said =
    (run?.status === "error" && (chip === "failed" || chip === "paused")) || (run?.status === "held" && chip === "held") || (run?.reason === "missed" && chip === "missed");
  const state = starting
    ? t("automation.state.running")
    : run && isLive(r)
      ? t(`automation.state.${run.status as "queued" | "running" | "waiting"}`)
      : run && !said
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
