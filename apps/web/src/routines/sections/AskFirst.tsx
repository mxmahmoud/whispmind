import type { ReactNode } from "react";
import { askRequired, t, usesAi } from "@whispmind/shared";
import { WithHelp } from "../../components/HelpSign";
import { asksFirst, stepsOf } from "../form";
import { Switch } from "../Switch";
import type { SectionProps } from "./types";

/**
 * A setting that is on or off, as the routine's rows draw it: its name, one line about it, and the switch. The name is
 * never cut: in every language it wraps instead.
 */
export function SwitchRow({
  label,
  hint,
  more,
  checked,
  disabled,
  onChange,
  name,
}: {
  label: string;
  hint?: ReactNode;
  /** What waits behind the help sign after the name. */
  more?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  /** Names the row for tests and styles: data-routine-option="<name>". */
  name: string;
}) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-2" data-routine-option={name}>
      <div className="min-w-0 py-1">
        <WithHelp about={label} more={more}>
          <span className="block min-w-0 text-sm">{label}</span>
        </WithHelp>
        {hint && <span className="block text-xs text-neutral-500 dark:text-neutral-400">{hint}</span>}
      </div>
      <Switch checked={checked} onChange={onChange} label={label} disabled={disabled} />
    </div>
  );
}

/**
 * "Ask me first": nothing changes before the owner applies the result. Only a run with an AI step can wait, and not one
 * about a removed row. Where the routine reads everything and the result leaves its owner, it is on and stays on.
 * Only the owner's save carries it (someone else's save takes the routine over and keeps what is stored).
 */
export function AskFirst({ form, set }: Pick<SectionProps, "form" | "set">) {
  const steps = stepsOf(form);
  if (!usesAi(steps) || form.when.type === "row_removed") return null;
  const required = askRequired(steps);
  const owner = form.owned && !form.guest;
  return (
    <SwitchRow
      name="ask"
      label={t("routine.where.ask")}
      hint={required ? t("routine.where.askRequired") : !owner && t(form.owned ? "routine.rights.guest" : "routine.rights.ownerDecides")}
      more={t("routine.where.askHint")}
      checked={asksFirst(form)}
      disabled={required || !owner}
      onChange={(ask) => set({ access: { ...form.access, ask } })}
    />
  );
}
