import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { t } from "@whispmind/shared";
import { RunCard } from "../ai/RunCard";
import { showInBody } from "../buttons/StepParts";
import { settle } from "./settle";

/**
 * A run in the history, or the head of a result that waits: pressed anywhere, it opens what the AI did under it. A run
 * without an AI run, or one that isn't the reader's to open, is text alone.
 */
export function AiRunLine({
  aiRunId,
  open,
  onToggle,
  aside,
  below,
  rest,
  children,
}: {
  aiRunId: string | null;
  open: boolean;
  onToggle: () => void;
  /** A button of its own in the line. */
  aside?: ReactNode;
  /** Under the line at its full width, still part of what is pressed. */
  below?: ReactNode;
  /** What stays between the line and the AI run: the result to decide on, which must not move away when that opens. */
  rest?: ReactNode;
  children: ReactNode;
}) {
  const text = useId();
  const whole = useRef<HTMLDivElement>(null);
  const shown = open && !!aiRunId;
  // Opened near the end of the list it would unfold out of sight.
  useLayoutEffect(() => (shown ? settle(whole.current, showInBody) : undefined), [shown]);
  const Chevron = shown ? ChevronDown : ChevronRight;
  return (
    <div ref={whole}>
      <div className="relative">
        <div className="flex items-center gap-2">
          <div id={text} className="min-w-0 flex-1">
            {children}
          </div>
          {aside}
          {aiRunId && (
            <button
              type="button"
              aria-expanded={shown}
              aria-describedby={text}
              onClick={onToggle}
              // The button is the chevron; what it covers is the whole line.
              className="shrink-0 text-neutral-400 outline-none after:absolute after:-inset-x-2 after:inset-y-0 after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-neutral-400/60"
              data-ai-run-toggle
            >
              <Chevron size={16} aria-hidden />
              <span className="sr-only">{t(shown ? "automation.aiRunHide" : "automation.aiRunShow")}</span>
            </button>
          )}
        </div>
        {below}
      </div>
      {rest}
      {shown && (
        <div className={rest ? "mt-3 border-t border-neutral-200 pt-3 dark:border-neutral-800" : "pt-2"} data-routine-ai-run>
          <RunCard runId={aiRunId} />
        </div>
      )}
    </div>
  );
}
