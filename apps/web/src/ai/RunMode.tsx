import { useId } from "react";
import { ListChecks } from "lucide-react";
import { AI_RUN_DEPTHS, t, type AiRunDepth } from "@whispmind/shared";
import { Button, Select } from "../components/ui";

/** quick: one request that answers and changes what was asked for; direct: an answer only; steps: a run on the server. */
export type AnswerMode = "quick" | "direct" | "steps";

export interface RunModeProps {
  mode: AnswerMode;
  depth: AiRunDepth;
  /** The server gives quick answers: they come first. */
  quick?: boolean;
  /** Work in steps is offered; true when left out. */
  runs?: boolean;
  onChange: (next: { mode: AnswerMode; depth: AiRunDepth }) => void;
  /** Why working in steps can't be chosen just now (runAvailability); null when it can. */
  blocked?: string | null;
}

const pick = "rounded px-2 py-1 text-xs font-medium touch:min-h-11 touch:px-3 disabled:cursor-not-allowed disabled:opacity-50";
const on = "bg-neutral-900 text-white dark:bg-white dark:text-neutral-900";
const off = "text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800";

/** The control of the composer: a quick answer, a direct one, or work in steps and how deep. */
export function RunMode({ mode, depth, quick = false, runs = true, onChange, blocked }: RunModeProps) {
  const why = useId();
  const steps = mode === "steps" && runs && !blocked;
  const fast = quick && !steps && mode !== "direct";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="group" aria-label={t("ai.mode.label")} className="inline-flex gap-1 rounded-md border border-neutral-200 p-0.5 dark:border-neutral-700">
        {quick && (
          <button type="button" aria-pressed={fast} title={t("ai.mode.quickHelp")} className={`${pick} ${fast ? on : off}`} onClick={() => onChange({ mode: "quick", depth })}>
            {t("ai.mode.quick")}
          </button>
        )}
        <button type="button" aria-pressed={!steps && !fast} className={`${pick} ${steps || fast ? off : on}`} onClick={() => onChange({ mode: "direct", depth })}>
          {t("ai.mode.direct")}
        </button>
        {runs && (
          <button
            type="button"
            aria-pressed={steps}
            disabled={!!blocked}
            title={blocked ?? undefined}
            aria-describedby={blocked ? why : undefined}
            className={`${pick} ${steps ? on : off}`}
            onClick={() => onChange({ mode: "steps", depth })}
          >
            {t("ai.mode.steps")}
          </button>
        )}
      </div>
      {steps && (
        // Named in sight: the efforts of the conversation have a "Standard" and a "Thorough" too.
        <label className="inline-flex items-center gap-1.5 text-xs">
          {t("ai.mode.depth")}
          <Select value={depth} onChange={(e) => onChange({ mode, depth: e.target.value as AiRunDepth })} className="py-1 text-xs touch:min-h-11">
            {AI_RUN_DEPTHS.map((d) => (
              <option key={d} value={d}>
                {t(`ai.depth.${d}`)}
              </option>
            ))}
          </Select>
        </label>
      )}
      {runs && blocked && (
        <p id={why} className="basis-full text-xs text-neutral-500">
          {blocked}
        </p>
      )}
    </div>
  );
}

/**
 * Offers to work a request out in steps: as a hint above the composer while it looks complex ("hint"), under an answer
 * ("after"), or under a quick one that says it can't do it ("needed"). It starts nothing by itself: the consent comes next.
 */
export function StepsButton({ kind, onClick, disabled }: { kind: "hint" | "after" | "needed"; onClick: () => void; disabled?: boolean }) {
  if (kind === "needed")
    return (
      <div className="mt-2 basis-full space-y-1.5 text-sm">
        <p>{t("ai.mode.needed")}</p>
        <Button type="button" className="px-3 py-1.5 text-sm touch:min-h-11" disabled={disabled} onClick={onClick} data-ai-steps={kind}>
          <ListChecks size={16} aria-hidden="true" />
          {t("ai.mode.steps")}
        </Button>
      </div>
    );
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      data-ai-steps={kind}
      className={`inline-flex items-center gap-1.5 text-xs touch:min-h-11 disabled:opacity-50 ${
        kind === "hint"
          ? "rounded-full border border-neutral-300 px-3 py-1 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
          : "rounded px-1 py-0.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
      }`}
    >
      <ListChecks size={14} aria-hidden="true" />
      {kind === "hint" ? t("ai.mode.hint") : t("ai.mode.after")}
    </button>
  );
}
