import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { t } from "@whispmind/shared";
import { RunCard } from "../ai/RunCard";
import { showInBody } from "../buttons/StepParts";
import { settle } from "./settle";

/**
 * On a phone what can be pressed in the opened AI run is as high as a finger, its texts staying as small as they are: not
 * the numbers inside its text, which would break up the lines. "Show steps" takes no more room than before; it lies over
 * the edge of the line above it, which is pressed too. The first source of a list lies over the end of its heading.
 */
const TOUCH = [
  "max-md:[&_button:enabled:not([aria-label])]:min-h-11",
  "max-md:[&_button[aria-controls]]:relative max-md:[&_button[aria-controls]]:-my-1.5",
  "max-md:[&_p+ul:has(button:enabled:not([aria-label]))]:-mt-3",
].join(" ");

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
  /** A button of its own in the line, raised above the one that lies over it (z-10). */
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
        {aiRunId && (
          // Lies over the whole line with the space around it, so that it is as large as what is pressed.
          <button
            type="button"
            aria-expanded={shown}
            aria-describedby={text}
            onClick={onToggle}
            className="absolute -inset-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/60"
            data-ai-run-toggle
          >
            <span className="sr-only">{t(shown ? "automation.aiRunHide" : "automation.aiRunShow")}</span>
          </button>
        )}
        <div className="flex items-center gap-2">
          <div id={text} className="min-w-0 flex-1">
            {children}
          </div>
          {aside}
          {aiRunId && <Chevron size={16} aria-hidden className="shrink-0 text-neutral-400" />}
        </div>
        {below}
      </div>
      {rest}
      {shown && (
        <div className={`${TOUCH} ${rest ? "mt-3 border-t border-neutral-200 pt-3 dark:border-neutral-800" : "pt-2"}`} data-routine-ai-run>
          <RunCard runId={aiRunId} />
        </div>
      )}
    </div>
  );
}
