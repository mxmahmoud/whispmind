/**
 * What the timeline shows of a run, worked out from what the server says of it. No React here: it is the part of the
 * card that can be tried on its own.
 */
import {
  aiRunErrorKey,
  aiStepKey,
  isOpenAiRun,
  t,
  type AiAnswerResult,
  type AiTaskResult,
  type AiRunNotice,
  type AiRunSource,
  type AiRunStatus,
  type AiRunStepStatus,
  type AiRunSummary,
  type AiRunView,
  type AiRunStepView,
  type MessageKey,
  AI_RUN_NOTICES,
} from "@whispmind/shared";

/** How a step is drawn. "active": under way now, or the one the run waits to try again. */
export type StepState = "pending" | "active" | "done" | "failed" | "skipped";

/** What the step under way is doing: the model thinks, it writes (with the characters so far), or anything else. */
export type Activity = { kind: "thinking" } | { kind: "writing"; chars: number } | { kind: "working" };

export interface RunState {
  status: AiRunStatus;
  /** Not over: it goes on even when the card is closed. */
  open: boolean;
  /** Asked to stop, not over yet. */
  stopping: boolean;
  /** "Step 3 of 6": the step under way, or the next one. */
  current: number;
  total: number;
  /** Time worked on it, without its waits: what its limit counts. */
  elapsedMs: number;
  canStop: boolean;
  canRetry: boolean;
  /** The step under way. */
  activeSeq: number | null;
  activity: Activity | null;
  /** The text of why it ended badly. */
  errorKey: ReturnType<typeof aiRunErrorKey> | null;
  /** The text of why it waits (the service asked to slow down, or is away). */
  waitingKey: MessageKey | null;
}

/** Why a run waits. It goes on by itself: unlike the texts of a run that failed, these ask nothing of the person. */
const WAITS = ["rate_limited", "too_fast", "down", "timeout", "provider_unavailable"] as const;
export const waitingKey = (code: string): MessageKey => `ai.waiting.${WAITS.find((w) => w === code) ?? "other"}`;

/** A step in words; one of a routine that looks for several kinds names those it is about ("Writing: Music"). */
export const stepName = ({ kind, label }: { kind: string; label?: string }): string =>
  label ? t("ai.step.of", { step: t(aiStepKey(kind)), names: label }) : t(aiStepKey(kind));

export function stepState(step: Pick<AiRunStepView, "seq" | "status">, run: Pick<AiRunView, "status">, activeSeq: number | null): StepState {
  const status: AiRunStepStatus = step.status;
  if (status === "done" || status === "failed" || status === "skipped") return status;
  return step.seq === activeSeq && isOpenAiRun(run.status) ? "active" : "pending";
}

/** The step under way; while a step waits to be tried again, the first one that isn't over. */
function activeStep(run: AiRunView): AiRunStepView | null {
  if (!isOpenAiRun(run.status)) return null;
  const running = run.stepList.find((s) => s.status === "running");
  if (running) return running;
  if (run.status !== "running" && run.status !== "waiting") return null;
  return run.stepList.find((s) => s.status === "pending") ?? null;
}

/** The time worked so far: the steps' own times, and the time of the one under way since this try started. */
export function elapsedMs(run: AiRunView, now: number): number {
  let total = 0;
  for (const step of run.stepList) {
    total += step.durationMs ?? 0;
    if (step.status === "running" && step.startedAt && isOpenAiRun(run.status)) total += Math.max(0, now - Date.parse(step.startedAt));
  }
  // The clock of this device may run ahead of the server's: a run never works longer than it may.
  return run.maxMs > 0 ? Math.min(total, run.maxMs) : total;
}

export function runState(run: AiRunView, now: number): RunState {
  const open = isOpenAiRun(run.status);
  const total = run.stepList.length || run.steps;
  const active = activeStep(run);
  const over = run.stepList.filter((s) => s.status === "done" || s.status === "skipped" || s.status === "failed").length;
  const position = active ? run.stepList.indexOf(active) + 1 : open ? Math.min(total, over + 1) : over;
  const live = run.status === "running" ? run.live : null;
  return {
    status: run.status,
    open,
    stopping: open && run.cancelRequested,
    current: position,
    total,
    elapsedMs: elapsedMs(run, now),
    canStop: open && run.status !== "delivering" && !run.cancelRequested,
    canRetry: run.status === "failed" || run.status === "cancelled" || run.status === "expired",
    activeSeq: active?.seq ?? null,
    activity:
      !active || run.status !== "running"
        ? null
        : live?.phase === "writing"
          ? { kind: "writing", chars: live.chars }
          : live?.phase === "thinking"
            ? { kind: "thinking" }
            : { kind: "working" },
    // A run stopped without a reason was stopped by its owner.
    errorKey: open || run.status === "done" ? null : aiRunErrorKey(run.error ?? (run.status === "cancelled" ? "cancelled" : null)),
    waitingKey: run.status === "waiting" && run.error ? waitingKey(run.error) : null,
  };
}

/** "0:07", "1:42", "1:02:03". */
export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60];
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** The line at the head of the card. */
export function headline(state: RunState): string {
  const time = formatElapsed(state.elapsedMs);
  if (state.status === "done") return t("ai.card.done", { count: state.total, time });
  if (state.status === "failed") return t("ai.card.failed");
  if (state.status === "cancelled") return t("ai.card.cancelled");
  if (state.status === "expired") return t("ai.card.expired");
  if (state.stopping) return t("ai.card.stopping");
  if (state.status === "queued") return t("ai.card.queued");
  if (state.status === "waiting") return t("ai.card.waiting");
  if (state.status === "delivering") return t("ai.card.delivering");
  return t("ai.card.working", { current: state.current, total: state.total, time });
}

/**
 * What a screen reader is told, once per change: the step that begins, or how the run ended. The time and the count of
 * characters are not part of it, or it would be spoken without end.
 */
export function announcement(run: AiRunView, state: RunState): string {
  if (state.status === "done") return t("ai.card.ready");
  if (state.errorKey) return `${headline(state)}. ${t(state.errorKey)}`;
  const active = run.stepList.find((s) => s.seq === state.activeSeq);
  if (state.status === "running" && active) return t("ai.card.stepAnnounce", { current: state.current, total: state.total, name: stepName(active) });
  return headline(state);
}

/** The result of a question, or null when a run made none (or it isn't one of a question). */
export function answerResult(result: unknown): AiAnswerResult | null {
  const r = result as Partial<AiAnswerResult> | null | undefined;
  if (!r || typeof r !== "object" || typeof r.text !== "string") return null;
  return {
    text: r.text,
    sources: Array.isArray(r.sources) ? r.sources.filter((s): s is AiRunSource => !!s && typeof s.n === "number" && typeof s.title === "string") : [],
    notices: Array.isArray(r.notices) ? r.notices.filter((n): n is AiRunNotice => (AI_RUN_NOTICES as readonly string[]).includes(n)) : [],
    web: !!r.web,
    proposals: typeof r.proposals === "number" ? r.proposals : 0,
  };
}

/**
 * What an automation's run worked out (AiTaskResult), shown like an answer: its text, its named values as a list, or
 * how many rows it worked out. Null when it isn't one.
 */
export function taskAnswer(result: unknown): AiAnswerResult | null {
  const r = result as Partial<AiTaskResult> | null | undefined;
  const output = r?.output;
  if (!output || !Array.isArray(r.sources) || !Array.isArray(r.notices)) return null;
  const line = (value: unknown) =>
    value === null || value === undefined ? "–" : typeof value === "boolean" ? t(value ? "common.yes" : "common.no") : String(value).replace(/\s+/g, " ");
  const text =
    output.kind === "text"
      ? String(output.text ?? "")
      : output.kind === "fields"
        ? Object.entries(output.fields ?? {})
            .map(([name, value]) => `- ${name}: ${line(value)}`)
            .join("\n")
        : output.kind === "rows"
          ? t("automation.aiRunRows", { count: output.rows?.length ?? 0 })
          : null;
  return text === null ? null : answerResult({ text, sources: r.sources, notices: r.notices, web: r.web });
}

/** Where a source can be opened: a page of this server, or a public web address. Help sections have no page. */
export function sourceHref(source: AiRunSource): { kind: "page" | "web"; href: string } | null {
  if (source.type === "page" && source.id && /^[\w-]+$/.test(source.id)) return { kind: "page", href: `/page/${source.id}` };
  if (source.type === "web" && source.url && /^https?:\/\//i.test(source.url)) return { kind: "web", href: source.url };
  return null;
}

/** For the dot on the round button of the chat: a run at work, or one that is over and hasn't been looked at. */
export interface RunActivity {
  working: boolean;
  unseen: boolean;
}

export function runActivity(open: readonly Pick<AiRunSummary, "status">[], unseen: readonly Pick<AiRunSummary, "status" | "seenAt">[]): RunActivity {
  return { working: open.some((r) => isOpenAiRun(r.status)), unseen: unseen.some((r) => !isOpenAiRun(r.status) && !r.seenAt) };
}
