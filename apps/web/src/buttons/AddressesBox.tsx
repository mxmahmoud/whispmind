import { useId, useState } from "react";
import { AI_STEP_ADDRESSES_MAX, t, type AiStepSources } from "@whispmind/shared";
import { addressesProblem, withAddresses } from "./aiStepForm";

/**
 * The box for the pages an AI step always reads, whatever its search finds, with what is wrong with an entry under it. Drawn while
 * the step uses the web, and as long as there is a list: with the web turned off none of the pages is read, but the server still
 * refuses a wrong entry, which has to be in view to be corrected.
 */
export function AddressesBox({
  sources,
  onChange,
  rows,
  classes,
  ...marks
}: {
  sources: AiStepSources;
  onChange: (sources: AiStepSources) => void;
  rows: number;
  classes: { label: string; input: string; hint: string };
  "data-routine-addresses"?: boolean;
  "data-ai-addresses"?: boolean;
}) {
  // The text as typed: a list read back from it would take away the line break just entered.
  const [text, setText] = useState(() => (sources.addresses ?? []).join("\n"));
  const [typing, setTyping] = useState(false);
  const id = useId();
  if (!sources.web && !sources.addresses?.length) return null;
  // The beginning of an address is none yet: of an entry nothing is said before the box is left.
  const said = addressesProblem(sources);
  const problem = typing && (sources.addresses?.length ?? 0) <= AI_STEP_ADDRESSES_MAX ? null : said;
  return (
    <div>
      <label className="block">
        <span className={classes.label}>{t("automation.aiAddresses")}</span>
        <textarea
          rows={rows}
          className={classes.input}
          value={text}
          spellCheck={false}
          aria-invalid={!!problem}
          aria-describedby={`${id}-hint${problem ? ` ${id}-problem` : ""}`}
          onChange={(e) => {
            setText(e.target.value);
            setTyping(true);
            onChange(withAddresses(sources, e.target.value));
          }}
          onBlur={() => setTyping(false)}
          {...marks}
        />
      </label>
      {problem && (
        <p id={`${id}-problem`} className="text-xs break-words text-red-600 dark:text-red-400" data-ai-addresses-problem>
          {problem}
        </p>
      )}
      <p id={`${id}-hint`} className={classes.hint}>
        {t(sources.web ? "automation.aiAddressesHint" : "automation.aiAddressesOff")}
      </p>
    </div>
  );
}
