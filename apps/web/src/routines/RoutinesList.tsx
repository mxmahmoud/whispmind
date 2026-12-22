import { useEffect, useMemo, useRef } from "react";
import { useQueries } from "@tanstack/react-query";
import { Play } from "lucide-react";
import { t, usesAi, type RoutineDetail, type RoutineRefs, type RoutineSummary } from "@whispmind/shared";
import { SkeletonLines } from "../components/Skeleton";
import { Button, ErrorText } from "../components/ui";
import { api } from "../lib/api";
import { useIsMobile } from "../lib/mobile";
import { routineKey, useRoutineEnabled, useRunRoutine } from "./api";
import type { EditorTab } from "./EditorHeader";
import { useRoutines, type RoutinePage } from "./listApi";
import { CHIPS, chipText, groupRoutines, isLive, isOff, rowState, secondLine } from "./listText";
import { NewRoutineChooser } from "./NewRoutineChooser";
import { useAiOff } from "./offers";
import { StateChip } from "./StateChip";
import { Switch } from "./Switch";

/** Opens one routine, or a new one (from a starter, or from scratch). `tab`: at which it opens, the settings unless said. */
export type OpenRoutine = (id: string, starter?: string, tab?: EditorTab) => void;

/** How long it is known whether a routine uses AI. A change made here is known at once. */
const USES_AI_MS = 5 * 60_000;

/**
 * Those of the routines that do nothing because AI is off for them. The list doesn't say which use AI, so each that would
 * run is asked for, once, and only where the server has said that AI is off.
 */
function useSkipped(routines: readonly RoutineSummary[]): ReadonlySet<string> {
  const off = useAiOff();
  const running = off ? routines.filter((r) => ["on", "manual"].includes(rowState(r))) : [];
  const known = (r: RoutineSummary) => r.lastRun?.reason === "ai_off";
  const answers = useQueries({
    queries: running.map((r) => ({
      queryKey: [...routineKey(r.id), "usesAi"],
      queryFn: async () => usesAi((await api<RoutineDetail>(`/automations/${r.id}?runs=1`)).automation.steps),
      // The steps of a reduced one are not to be seen.
      enabled: !r.reduced && !known(r),
      staleTime: USES_AI_MS,
    })),
  });
  return new Set(running.filter((r, i) => known(r) || answers[i]?.data).map((r) => r.id));
}

/** The names the pages of the list came with, in one. */
function namesOf(pages: readonly RoutinePage[]): RoutineRefs {
  return {
    pages: Object.assign({}, ...pages.map((p) => p.refs.pages)),
    views: Object.assign({}, ...pages.map((p) => p.refs.views)),
    people: Object.assign({}, ...pages.map((p) => p.refs.people)),
  };
}

/** A run that "Run now" of the list started. */
export type RanRoutine = (id: string, runId: string) => void;

/**
 * The routines of the caller, or of one database (`databaseId`): those that need a look first, then the others by
 * name. An empty list shows the ways to begin in place.
 */
export function RoutinesList({ databaseId, onOpen, onRan }: { databaseId?: string; onOpen: OpenRoutine; onRan?: RanRoutine }) {
  // A run that answers after the list was left must not pull the person back.
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const ran: RanRoutine = (id, runId) => {
    if (here.current) onRan?.(id, runId);
  };
  const list = useRoutines(databaseId);
  const pages = list.data?.pages;
  const refs = useMemo(() => namesOf(pages ?? []), [pages]);
  const routines = pages?.flatMap((p) => p.routines) ?? [];
  const skipped = useSkipped(routines);
  // What needs a look stands first, so it must not wait behind "Show more": the second page is read at once. At the
  // server's 50 a page that is everything one person may own; a database with more has the button for the rest.
  const readOn = list.hasNextPage && pages?.length === 1 && !list.isError;
  const { fetchNextPage, isFetching } = list;
  useEffect(() => {
    if (readOn && !isFetching) void fetchNextPage();
  }, [readOn, isFetching, fetchNextPage]);
  if (list.isPending) return <SkeletonLines />;
  // Nothing to show but the reason; with rows from before, they stay and the reason goes under them.
  if (!pages) return <ErrorText error={list.error} />;

  if (!routines.length && !list.hasNextPage) {
    return (
      <div data-routines-list>
        <p className="mb-3 text-sm text-neutral-500 dark:text-neutral-400">{t("routine.home.empty")}</p>
        <div className="rounded-lg border border-neutral-200 p-1 dark:border-neutral-800">
          <NewRoutineChooser onChoose={(starter) => onOpen("new", starter)} />
        </div>
      </div>
    );
  }

  const { attention, others } = groupRoutines(routines);
  const groups = [
    { key: "attention", title: t("routine.list.attention"), rows: attention },
    { key: "others", title: attention.length ? t("routine.list.all") : null, rows: others },
  ].filter((g) => g.rows.length);
  return (
    <div data-routines-list>
      {groups.map((g) => (
        <section key={g.key} className="mb-4">
          {g.title && <h2 className="mb-1 px-1 text-xs text-neutral-500 dark:text-neutral-400">{g.title}</h2>}
          <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
            {g.rows.map((r) => (
              <Row key={r.id} routine={r} skipped={skipped.has(r.id)} refs={refs} inDatabase={!!databaseId} onOpen={onOpen} onRan={ran} />
            ))}
          </ul>
        </section>
      ))}
      <ErrorText error={list.error} />
      {list.hasNextPage && !readOn && (
        <Button type="button" variant="ghost" className="min-h-11" disabled={list.isFetchingNextPage} onClick={() => void fetchNextPage()}>
          {t("routine.list.showMore")}
        </Button>
      )}
    </div>
  );
}

/**
 * One routine: name, state and second line, which open it, and at the right end its switch, or "Run now" for one only
 * by hand. What the caller may not do is not drawn.
 */
function Row({
  routine: r,
  skipped,
  refs,
  inDatabase,
  onOpen,
  onRan,
}: {
  routine: RoutineSummary;
  /** It uses AI, which is off for routines. */
  skipped: boolean;
  refs: RoutineRefs;
  inDatabase: boolean;
  onOpen: OpenRoutine;
  onRan: RanRoutine;
}) {
  // The overlay's own requests: they also refresh the routine as it was opened before.
  const toggle = useRoutineEnabled();
  const run = useRunRoutine();
  const name = r.name || t("routine.list.untitled");
  const state = rowState(r, skipped);
  const chip = CHIPS[state];
  const phone = useIsMobile();
  const manual = r.trigger.type === "manual";
  // While the change is on its way, the switch already shows it.
  const on = toggle.isPending ? toggle.variables.enabled : r.enabled;
  const error = toggle.error ?? run.error;
  return (
    <li className="px-1 py-1.5 sm:px-2" data-routine={r.id} data-routine-state={state}>
      <div className="flex min-h-13 items-center gap-2">
        <button
          type="button"
          className="min-w-0 flex-1 rounded-md px-2 py-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/60"
          // What waits for an OK is decided in the history.
          onClick={() => (state === "held" ? onOpen(r.id, undefined, "history") : onOpen(r.id))}
        >
          {/* The chip stays beside the name, so that every row has two lines: the name is what gives way. */}
          <span className="flex items-center gap-2">
            <span className={`min-w-0 truncate text-sm ${isOff(r) ? "text-neutral-500 dark:text-neutral-400" : ""}`}>{name}</span>
            {chip && <StateChip tone={chip.tone} text={chipText(chip, phone)} />}
          </span>
          <span className="block truncate text-xs text-neutral-500 dark:text-neutral-400">{secondLine(r, { refs, inDatabase, starting: run.isPending, phone })}</span>
        </button>
        {manual
          ? r.can.run && (
              <Button
                type="button"
                variant="ghost"
                className="min-h-11 min-w-11 shrink-0 border border-neutral-200 dark:border-neutral-700"
                aria-label={t("automation.runNow")}
                title={t("automation.runNow")}
                disabled={run.isPending || isLive(r)}
                // Not the callbacks of `mutate`: the row may be drawn anew, in the other group, before it is answered.
                // A refusal is shown under the row.
                onClick={() => void run.mutateAsync({ id: r.id }).then((runId) => runId && onRan(r.id, runId), () => undefined)}
                data-routine-run-now
              >
                <Play size={14} aria-hidden />
                <span className="hidden sm:inline">{t("automation.runNow")}</span>
              </Button>
            )
          : (r.can.pause || r.can.turnOn) && (
              <span className="shrink-0" data-routine-switch>
                <Switch
                  checked={on}
                  label={name}
                  disabled={toggle.isPending}
                  // Only its owner may turn a routine on: anyone else is shown it, and can take it over there.
                  onChange={(enabled) => (enabled && !r.can.turnOn ? onOpen(r.id) : toggle.mutate({ id: r.id, enabled }))}
                />
              </span>
            )}
      </div>
      {error && (
        <div className="px-2 pb-1" role="alert">
          <ErrorText error={error} />
        </div>
      )}
    </li>
  );
}
