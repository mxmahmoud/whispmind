import { useId } from "react";
import { isAiEffortLevel, t, type AiEffortLevel, type MessageKey } from "@whispmind/shared";
import { Select } from "../components/ui";

const NAMES: Readonly<Record<string, MessageKey>> = {
  default: "ai.effort.default",
  fast: "ai.effort.fast",
  thorough: "ai.effort.thorough",
  max: "ai.effort.max",
  off: "ai.effort.off",
  low: "ai.effort.low",
  medium: "ai.effort.medium",
  high: "ai.effort.high",
};

/** The name of an effort, as chosen ("thorough") or as used ("high"); a value this app doesn't know is shown as it is. */
export const effortName = (value: string) => (Object.hasOwn(NAMES, value) ? t(NAMES[value]!) : value);

export interface EffortPickerProps {
  /** AiInfo.efforts: what the person may choose. With one choice (or none) nothing is shown. */
  efforts: readonly string[];
  value: string;
  onChange: (effort: string) => void;
  /** The level used when nobody chooses (AiInfo.effort), named beside "Standard". */
  standard?: AiEffortLevel;
  disabled?: boolean;
}

/** How much the model thinks during a run. */
export function EffortPicker({ efforts, value, onChange, standard, disabled }: EffortPickerProps) {
  const id = useId();
  if (efforts.length < 2) return null;
  const label = (effort: string) =>
    effort === "default" && isAiEffortLevel(standard) && standard !== "default"
      ? t("ai.effort.defaultLevel", { level: effortName(standard) })
      : effortName(effort);
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <label htmlFor={id}>{t("ai.effort.label")}</label>
      <Select id={id} value={efforts.includes(value) ? value : "default"} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {efforts.map((effort) => (
          <option key={effort} value={effort}>
            {label(effort)}
          </option>
        ))}
      </Select>
    </span>
  );
}
