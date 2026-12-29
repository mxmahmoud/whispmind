import { useId } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AI_INSTRUCTION_VARIABLES,
  AI_STEP_INSTRUCTIONS_MAX,
  NOTIFY_BODY_MAX,
  NOTIFY_TITLE_MAX,
  aiStepProblem,
  askRequired,
  t,
  taskSteps,
  type ButtonStep,
  type NotifyStep,
  type RoutineFormKind,
} from "@whispmind/shared";
import { aiInfoQuery } from "../../ai/hooks";
import { aiStepWarning } from "../../buttons/aiStepForm";
import { VariableFields, variableNames, type VariableOffer } from "../../buttons/InsertVariable";
import { StepsEditor, TemplateInput } from "../../buttons/StepsEditor";
import { conditionVariables, hasRow } from "../../database/automationForm";
import { canUseKind, withKind, type RoutineForm } from "../form";
import { ownerOf, stepLine } from "../summary";
import type { SectionProps } from "./types";

const CHOICES = [
  { kind: "message", title: "routine.what.message", help: "routine.what.messageHelp" },
  { kind: "task", title: "routine.what.task", help: "routine.what.taskHelp" },
  { kind: "steps", title: "routine.what.steps", help: "routine.what.stepsHelp" },
] as const;

const hint = "text-xs text-neutral-500 dark:text-neutral-400";
const label = "mb-0.5 block text-xs text-neutral-500 dark:text-neutral-400";

/** The row "What it does": a message, a task in words or fixed steps. A guest has fixed steps alone, and no choice. */
export function What(props: SectionProps) {
  const { form, set, ctx } = props;
  const group = useId();
  const info = useQuery({ ...aiInfoQuery, enabled: !form.guest });
  if (form.guest) return <Steps {...props} />;
  // In words short enough for one line on a phone.
  const noAi = ctx.offers.ai ? null : t(aiStepWarning(info.data) === "automation.aiNoService" ? "routine.what.aiNoService" : "routine.what.aiOff");

  return (
    <div role="radiogroup" aria-label={t("routine.editor.section.what")}>
      {CHOICES.map(({ kind, title, help }) => {
        const chosen = form.kind === kind;
        const fits = canUseKind(form, kind);
        const off = kind === "task" ? noAi : null;
        const reason = !fits ? t("routine.what.onlySteps") : off;
        return (
          <div key={kind}>
            <label className="flex min-h-11 items-start gap-2 py-1 text-sm">
              <input
                type="radio"
                name={group}
                value={kind}
                className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600"
                checked={chosen}
                // What is chosen already stays chosen, also while AI is off.
                disabled={!chosen && (!fits || !!off)}
                onChange={() => set(withKind(form, kind))}
              />
              <span className="min-w-0">
                <span className="block">{t(title)}</span>
                <span className={`block ${hint}`}>{reason ?? t(help)}</span>
              </span>
            </label>
            {chosen && (
              <div className="space-y-2 pb-2 md:pl-6">
                <Fields kind={kind} {...props} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Fields({ kind, ...props }: SectionProps & { kind: RoutineFormKind }) {
  if (kind === "message") return <Message {...props} />;
  if (kind === "task") return <Task {...props} />;
  return <Steps {...props} />;
}

/** What can be put into the texts of these steps. Of a removed row the cells can still be read, but nothing worked out. */
function offerFor({ form, ctx }: SectionProps, steps: ButtonStep[]): VariableOffer {
  const row = hasRow(form.when);
  const removed = form.when.type === "row_removed";
  return {
    names: variableNames({ steps, hasRow: row, removed, properties: row ? ctx.database?.properties : [], role: ctx.database?.role, extra: conditionVariables(form.conditions) }),
    formula: !removed,
  };
}

/** The text the owner writes. Who gets it is the row "Who is told". */
function Message(props: SectionProps) {
  const { form, set } = props;
  const row = hasRow(form.when);
  const { message } = form;
  const title = t(row ? "button.notifyTitle" : "routine.what.title");
  const body = t(row ? "button.notifyBody" : "routine.what.text");
  const write = (patch: Partial<NotifyStep>) => {
    const next = { ...message, ...patch };
    // Left out rather than empty, as a step that was never given a text is stored.
    if (!next.body) delete next.body;
    set({ message: next });
  };
  return (
    <VariableFields {...offerFor(props, [message])}>
      <div>
        <span className={label}>{title}</span>
        <TemplateInput label={title} value={message.title ?? ""} max={NOTIFY_TITLE_MAX} onChange={(value) => write({ title: value })} />
      </div>
      <div>
        <span className={label}>{body}</span>
        <TemplateInput multiline label={body} value={message.body ?? ""} max={NOTIFY_BODY_MAX} onChange={(value) => write({ body: value })} />
      </div>
    </VariableFields>
  );
}

function Task({ form, set }: SectionProps) {
  const { task } = form;
  const refused = !!task.instructions.trim() && aiStepProblem(taskSteps(task)) === "variables";
  return (
    <VariableFields names={AI_INSTRUCTION_VARIABLES}>
      {/* Five lines: a task is a few sentences. */}
      <div className="[&_[data-value-field]]:min-h-28 [&_textarea]:min-h-28">
        <TemplateInput
          multiline
          only={AI_INSTRUCTION_VARIABLES}
          label={t("automation.aiInstructions")}
          placeholder={t("automation.aiInstructions")}
          value={task.instructions}
          max={AI_STEP_INSTRUCTIONS_MAX}
          onChange={(instructions) => set({ task: { ...task, instructions } })}
        />
      </div>
      {refused && <p className="text-xs text-amber-700 dark:text-amber-400">{t("routine.what.onlyTodayNow")}</p>}
      <p className={hint}>{t("routine.what.nextRows")}</p>
    </VariableFields>
  );
}

/** The steps as they are changed; one that makes "Ask me first" required turns it on. */
function withSteps(form: RoutineForm, steps: ButtonStep[]): Partial<RoutineForm> {
  const required = askRequired(steps) && !askRequired(form.steps);
  return required ? { steps, access: { ...form.access, ask: true } } : { steps };
}

function Steps(props: SectionProps) {
  const { form, set, ctx } = props;
  const row = hasRow(form.when);
  return (
    <VariableFields {...offerFor(props, form.steps)}>
      <StepsEditor
        steps={form.steps}
        onChange={(steps) => set(withSteps(form, steps))}
        data={ctx.database}
        automation
        hasRow={row}
        databaseId={form.databaseId}
        rowRemoved={form.when.type === "row_removed"}
        folded
        line={(step) => stepLine(step, ctx.refs, ctx.database?.properties, { row, owner: ownerOf(form, ctx) })}
        sourcesElsewhere={form.steps[0]?.type === "ai"}
      />
    </VariableFields>
  );
}
