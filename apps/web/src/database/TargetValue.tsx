import { t, type DatabaseProperty } from "@whispmind/shared";
import { Select } from "../components/ui";
import { optionName, optionOf, personLabel, personOf, type Named } from "./automationForm";

const GONE = "__gone__";

/** The value a column must take; empty for any change. Options and people are kept by id, so renaming one changes nothing. */
export function TargetValue({
  prop,
  value,
  onChange,
  className,
  choices,
  people,
}: {
  prop: DatabaseProperty;
  value: string | null;
  onChange: (v: string | null) => void;
  className: string;
  /** The people a person column can take, and everyone who can be named. */
  choices: readonly Named[];
  people: readonly Named[];
}) {
  const options = prop.config.options ?? [];
  if (prop.type === "checkbox")
    return (
      <Select className="py-2" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} aria-label={t("automation.to")}>
        <option value="">{t("automation.anyValue")}</option>
        <option value="true">{t("automation.checked")}</option>
        <option value="false">{t("automation.unchecked")}</option>
      </Select>
    );
  if (prop.type === "person") {
    // A name typed by hand selects the person it names; one that is nobody's, or an id nobody here has, is shown as saved.
    const chosen = value ? personOf(people, value) : undefined;
    const listed = !!chosen && choices.some((p) => p.id === chosen.id);
    return (
      <Select className="py-2" value={value && !listed ? GONE : (chosen?.id ?? "")} onChange={(e) => onChange(e.target.value || null)} aria-label={t("automation.to")}>
        <option value="">{t("automation.anyValue")}</option>
        {value && !listed && (
          <option value={GONE} disabled>
            {t("automation.becomes", { value: optionName(prop, value, people) })}
          </option>
        )}
        {choices.map((p) => (
          <option key={p.id} value={p.id}>
            {t("automation.becomes", { value: personLabel(choices, p) })}
          </option>
        ))}
      </Select>
    );
  }
  if (options.length) {
    // Older automations saved the option's name: it selects that option until another is chosen.
    const chosen = value ? optionOf(prop, value) : undefined;
    // A deleted option stays saved until another is chosen: it is shown as what it is, not as "any value".
    const gone = !!value && !chosen;
    return (
      <Select className="py-2" value={gone ? GONE : (chosen?.id ?? "")} onChange={(e) => onChange(e.target.value || null)} aria-label={t("automation.to")}>
        <option value="">{t("automation.anyValue")}</option>
        {gone && (
          <option value={GONE} disabled>
            {t("automation.becomes", { value: t("automation.optionGone") })}
          </option>
        )}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {t("automation.becomes", { value: o.name })}
          </option>
        ))}
      </Select>
    );
  }
  return (
    <input
      className={`${className} w-auto min-w-40 flex-1`}
      value={value ?? ""}
      placeholder={t("automation.anyValue")}
      aria-label={t("automation.to")}
      onChange={(e) => onChange(e.target.value.trim() ? e.target.value : null)}
    />
  );
}
