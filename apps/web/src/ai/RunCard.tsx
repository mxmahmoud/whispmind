import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Check, Circle, CircleDashed, Loader2, Minus, X } from "lucide-react";
import { aiNoticeKey, aiStepKey, isOpenAiRun, t, type AiAnswerResult, type AiRunSource, type AiRunView } from "@whispmind/shared";
import { Button, ErrorText } from "../components/ui";
import { Markdown } from "../components/Markdown";
import { useCancelRun, useNow, useRun } from "./hooks";
import { goToPage, hostOf, openExternal } from "./links";
import { ProposalList } from "./ProposalList";
import { announcement, answerResult, headline, runState, sourceHref, stepState, taskAnswer, type Activity, type StepState } from "./runState";
import { SourceLink, stepDetails } from "./StepDetails";

export interface RunCardProps {
  runId: string;
  /** Asks the same request again: offered when the run failed, was stopped or ran out of time. */
  onRetry?: () => void;
  /** Buttons under a finished answer (copy, insert in the page…). */
  actions?: (result: AiAnswerResult) => ReactNode;
  /** Told whether the run is at work, once that is known and each time it changes. */
  onWorking?: (working: boolean) => void;
}

/**
 * A run as one message of the conversation: its steps while it works, then its answer, sources, notices and suggested
 * changes. It only shows the run: closing it doesn't stop anything.
 */
export function RunCard({ runId, onRetry, actions, onWorking }: RunCardProps) {
  const query = useRun(runId);
  const cancel = useCancelRun(runId);
  const data = query.data;
  const now = useNow(data?.run.status === "running");
  // undefined: not read yet; one that is gone doesn't work.
  const working = data === undefined ? undefined : !!data && isOpenAiRun(data.run.status);
  // The latest one is told, and none only for being another function.
  const tell = useRef(onWorking);
  tell.current = onWorking;
  useEffect(() => {
    if (working !== undefined) tell.current?.(working);
  }, [working]);
  if (data === null) return <p className="text-sm text-neutral-500">{t("ai.card.gone")}</p>;
  if (!data) return query.error ? <ErrorText error={query.error} /> : <p className="text-sm text-neutral-500">{t("common.loading")}</p>;
  return (
    <RunTimeline
      run={data.run}
      now={now}
      stopping={cancel.isPending}
      onStop={() => cancel.mutate()}
      onRetry={onRetry}
      actions={actions}
      // Over meanwhile: how it ended says more than why it couldn't be stopped.
      error={working ? cancel.error : null}
      changes={(result) => <ProposalList runId={runId} proposals={data.proposals} web={result.web} locked={!data.runsOn} />}
    />
  );
}

const ICONS: Record<StepState, typeof Check> = { pending: Circle, active: Loader2, done: Check, failed: X, skipped: Minus };
const ICON_CLASS: Record<StepState, string> = {
  pending: "text-neutral-300 dark:text-neutral-600",
  active: "animate-spin text-neutral-600 motion-reduce:animate-none dark:text-neutral-300",
  done: "text-green-600",
  failed: "text-red-600",
  skipped: "text-neutral-400",
};

const activityText = (activity: Activity) =>
  activity.kind === "writing"
    ? t("ai.card.writing", { count: activity.chars })
    : t(activity.kind === "thinking" ? "ai.card.thinking" : "ai.step.working");

export interface RunTimelineProps {
  run: AiRunView;
  now: number;
  stopping?: boolean;
  onStop: () => void;
  onRetry?: () => void;
  actions?: (result: AiAnswerResult) => ReactNode;
  /** The suggested changes of a finished answer. */
  changes?: (result: AiAnswerResult) => ReactNode;
  error?: unknown;
}

/** The card of a run, from what it is given. */
export function RunTimeline({ run, now, stopping, onStop, onRetry, actions, changes, error }: RunTimelineProps) {
  const state = runState(run, now);
  // Over, the steps are one line until opened. At work they are all shown, but on a phone only the one under way until
  // the others are asked for: that is not kept once the run is over.
  const [opened, setOpened] = useState(false);
  const [allSteps, setAllSteps] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const [steps, head] = [useId(), useId()];
  const result = state.status === "done" ? (answerResult(run.result) ?? taskAnswer(run.result)) : null;
  return (
    <div ref={card} role="group" aria-labelledby={head} tabIndex={-1} className="space-y-2 text-sm outline-none" data-ai-run={state.status}>
      {/* The one thing told to a screen reader as the run moves on. */}
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement(run, state)}
      </p>

      <div className="flex items-center gap-2">
        {state.open ? (
          <CircleDashed size={16} aria-hidden="true" className="shrink-0 animate-pulse text-neutral-500 motion-reduce:animate-none" />
        ) : state.status === "done" ? (
          <Check size={16} aria-hidden="true" className="shrink-0 text-green-600" />
        ) : (
          <AlertTriangle size={16} aria-hidden="true" className="shrink-0 text-red-600" />
        )}
        <span id={head} className="mr-auto font-medium" data-ai-headline>
          {headline(state)}
        </span>
        {state.canStop && (
          <Button
            type="button"
            variant="ghost"
            className="px-2 py-1 text-xs touch:min-h-11"
            disabled={stopping}
            onClick={() => {
              // The button goes: the keyboard stays with the card, or Escape would no longer reach the chat around it.
              card.current?.focus({ preventScroll: true });
              onStop();
            }}
          >
            {t("ai.card.stop")}
          </Button>
        )}
        {!state.open && run.stepList.length > 0 && (
          <Button type="button" variant="ghost" className="px-2 py-1 text-xs touch:min-h-11" aria-expanded={opened} aria-controls={steps} onClick={() => setOpened(!opened)}>
            {t(opened ? "ai.card.hideSteps" : "ai.card.showSteps")}
          </Button>
        )}
      </div>

      {state.waitingKey && <p className="text-neutral-500">{t(state.waitingKey)}</p>}

      <ol id={steps} aria-label={t("ai.card.stepsLabel")} hidden={!state.open && !opened} className="space-y-1">
        {run.stepList.map((step) => {
          const mark = stepState(step, run, state.activeSeq);
          const Icon = ICONS[mark];
          const details = stepDetails(step);
          return (
            <li key={step.seq} data-step-state={mark} aria-current={mark === "active" ? "step" : undefined} className={state.open && !allSteps && mark !== "active" ? "max-md:hidden" : ""}>
              <div className="flex items-start gap-2">
                <Icon size={14} aria-hidden="true" className={`mt-0.5 shrink-0 ${ICON_CLASS[mark]}`} />
                <div className="min-w-0 flex-1">
                  <span className={mark === "pending" || mark === "skipped" ? "text-neutral-500" : ""}>{t(aiStepKey(step.kind))}</span>
                  <span className="sr-only">: {t(`ai.card.state.${mark}`)}</span>
                  {mark === "skipped" && (
                    <span aria-hidden="true" className="ml-1 text-xs text-neutral-500 dark:text-neutral-400">
                      {t("ai.card.state.skipped")}
                    </span>
                  )}
                  {mark === "active" && state.activity && <p className="text-xs text-neutral-500">{activityText(state.activity)}</p>}
                  {details && (
                    <details className="text-xs text-neutral-600 dark:text-neutral-400">
                      <summary className="cursor-pointer text-neutral-500 touch:py-3.5">
                        {t("ai.card.details")}
                        {/* Which step's, for those who hear the summaries without the list around them. */}
                        <span className="sr-only">: {t(aiStepKey(step.kind))}</span>
                      </summary>
                      <div className="mt-1 break-words">{details}</div>
                    </details>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {state.open && !allSteps && run.stepList.length > 1 && (
        <button type="button" className="text-xs text-neutral-500 underline touch:min-h-11 md:hidden" onClick={() => setAllSteps(true)}>
          {t("ai.card.allSteps")}
        </button>
      )}

      {state.errorKey && (
        <div className="space-y-1">
          <p className={state.status === "cancelled" ? "text-neutral-500" : "text-red-600"}>{t(state.errorKey)}</p>
          {state.canRetry && onRetry && (
            <Button type="button" variant="ghost" className="px-2 py-1 text-xs touch:min-h-11" onClick={onRetry}>
              {t("ai.card.retry")}
            </Button>
          )}
        </div>
      )}
      <ErrorText error={error} />

      {result && <Answer result={result} actions={actions} changes={changes} />}
    </div>
  );
}

/** The answer of a run: its text with its references, what it rests on, what to know about it, and what it suggests. */
function Answer({ result, actions, changes }: { result: AiAnswerResult; actions?: RunTimelineProps["actions"]; changes?: RunTimelineProps["changes"] }) {
  const cited = result.sources.filter((s) => s.cited);
  const others = result.sources.filter((s) => !s.cited);
  const cite = (n: number, key: string) => {
    const source = result.sources.find((s) => s.n === n);
    if (!source) return null;
    const to = sourceHref(source);
    return (
      <button
        key={key}
        type="button"
        title={source.title}
        aria-label={t("ai.card.citation", { n, title: source.title })}
        disabled={!to}
        className="mx-px rounded bg-neutral-100 px-1 text-[11px] font-medium dark:bg-neutral-800"
        onClick={() => to && (to.kind === "page" ? goToPage(to.href) : openExternal(to.href))}
      >
        {n}
      </button>
    );
  };
  return (
    <div className="space-y-2">
      <Markdown text={result.text} cite={cite} />
      {result.sources.length > 0 && (
        <div>
          <p className="text-xs font-medium text-neutral-500">{t("ai.card.sources")}</p>
          <Sources sources={cited.length ? cited : others} />
          {cited.length > 0 && others.length > 0 && (
            <details className="text-xs">
              <summary className="cursor-pointer text-neutral-500 touch:py-3.5">{t("ai.card.alsoRead", { count: others.length })}</summary>
              <Sources sources={others} />
            </details>
          )}
        </div>
      )}
      {result.notices.length > 0 && (
        <ul className="space-y-1 text-xs">
          {result.notices.map((notice) => (
            <li key={notice} className={`flex items-start gap-1.5 ${notice === "instructions_in_sources" ? "text-amber-700 dark:text-amber-400" : "text-neutral-500"}`}>
              <AlertTriangle size={12} aria-hidden="true" className="mt-0.5 shrink-0" />
              {t(aiNoticeKey(notice))}
            </li>
          ))}
        </ul>
      )}
      {actions && <div className="flex flex-wrap gap-1">{actions(result)}</div>}
      {changes?.(result)}
    </div>
  );
}

function Sources({ sources }: { sources: readonly AiRunSource[] }) {
  return (
    <ul className="text-xs">
      {sources.map((source) => {
        const to = sourceHref(source);
        return (
          <li key={source.n}>
            <SourceLink
              n={source.n}
              title={to ? source.title || t("common.untitled") : source.title}
              note={to?.kind === "web" ? hostOf(to.href) : source.type === "help" ? t("ai.card.source.help") : undefined}
              onOpen={to ? () => (to.kind === "page" ? goToPage(to.href) : openExternal(to.href)) : undefined}
            />
          </li>
        );
      })}
    </ul>
  );
}
