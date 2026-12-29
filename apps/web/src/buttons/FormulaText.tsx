import { useRef, useState, type ReactNode } from "react";
import { FUNCTIONS, t, type DatabaseProperty } from "@whispmind/shared";
import { columnInFormula } from "./values";

/** A formula to start from, with a column of this database: its first number, else its first column. */
function exampleFor(columns: readonly DatabaseProperty[]): string {
  const number = columns.find((c) => c.type === "number" || c.type === "currency" || c.type === "percent");
  if (number) return `${columnInFormula(number.name)} * 1.2`;
  return columns[0] ? columnInFormula(columns[0].name) : 'dateAdd(today(), 1, "weeks")';
}

/**
 * A formula as it is written: the text, what is wrong with it, the columns to press, and the functions with their help. Of a
 * formula column, and of a calculation in a step.
 */
export function FormulaText({
  value,
  onChange,
  columns,
  problem,
  onSubmit,
  action,
  field,
}: {
  value: string;
  onChange: (expression: string) => void;
  columns: readonly DatabaseProperty[];
  /** What is wrong with it, in words; null when nothing is. */
  problem: string | null;
  /** Ctrl+Enter. */
  onSubmit?: () => void;
  /** Stands beside the help. */
  action: ReactNode;
  /** The look of the text field. */
  field: string;
}) {
  const [help, setHelp] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);

  const insert = (text: string) => {
    const el = area.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    onChange(value.slice(0, start) + text + value.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + text.length, start + text.length);
    });
  };

  return (
    <>
      <label className="block">
        <span className="mb-0.5 block text-xs text-neutral-500">{t("type.formula")}</span>
        <textarea
          ref={area}
          aria-label={t("formula.expression")}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !problem) onSubmit?.();
          }}
          rows={3}
          spellCheck={false}
          placeholder={exampleFor(columns)}
          className={`${field} font-mono text-xs`}
        />
      </label>
      {problem ? <p className="px-1 text-xs text-red-600 dark:text-red-400">{problem}</p> : null}
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={() => setHelp(!help)} className="text-xs text-blue-600 hover:underline dark:text-blue-400">
          {help ? t("formula.hideHelp") : t("formula.showHelp")}
        </button>
        {action}
      </div>
      {columns.length > 0 && (
        <div>
          <span className="mb-0.5 block text-xs text-neutral-500">{t("formula.columns")}</span>
          <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto" data-formula-columns>
            {columns.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => insert(columnInFormula(p.name))}
                className="rounded bg-neutral-100 px-1.5 py-0.5 text-xs hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700"
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>
      )}
      {help && (
        <ul className="max-h-48 space-y-1 overflow-y-auto rounded border border-neutral-200 p-2 text-xs dark:border-neutral-700">
          <li className="text-neutral-500">{t("formula.operators")}</li>
          {Object.entries(FUNCTIONS).map(([name, f]) => (
            <li key={name}>
              <button type="button" onClick={() => insert(`${name}(`)} className="text-start font-mono hover:underline">
                {f.help}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
