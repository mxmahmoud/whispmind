import { useEffect, useRef, useState } from "react";
import { t, type DatabaseProperty } from "@whispmind/shared";
import { CountInput } from "../components/CountInput";
import { Button, Select } from "../components/ui";
import { FormulaText } from "./FormulaText";
import { calculationExample, CALCULATION_UNITS, formulaProblem, formulaRaw, readCalculation, writeCalculation, type Calculation, type CalculationUnit } from "./values";

/** The columns that hold a day, by their names as a calculation can name them. */
const isDay = ({ type, name }: DatabaseProperty) => (type === "date" || type === "created_time" || type === "last_edited_time") && !/[{}]/.test(name);
const COUNT_MAX = 999;

/** What the helper shows of a formula: a column by its name of now, if it was called something else when this was written. */
function shownBy(expression: string, columns: readonly DatabaseProperty[]): Calculation | null {
  const read = readCalculation(expression);
  // Days before and after are the two choices of a list, and their number is one that its field takes.
  if (!read || !read.n || Math.abs(read.n) > COUNT_MAX) return null;
  const { from } = read;
  if (typeof from === "string") return read;
  const column = columns.find((c) => c.name === from.column) ?? columns.find((c) => c.formerNames?.includes(from.column));
  return column && isDay(column) ? { ...read, from: { column: column.name } } : null;
}

/**
 * A calculation put together from lists: a day, so many days, weeks or months before or after it. Any other formula is written
 * as text. `expression`: the one there is; null for a new one.
 */
export function CalculationHelper({
  expression,
  columns,
  onInsert,
  focus = false,
}: {
  expression: string | null;
  /** The entry's columns that a formula can name; none where the steps have no entry. */
  columns: readonly DatabaseProperty[];
  /** Given the calculation with its braces, as it goes into the text. */
  onInsert: (raw: string) => void;
  /** The keyboard goes on here. */
  focus?: boolean;
}) {
  const [parts, setParts] = useState<Calculation>(() => (expression !== null && shownBy(expression, columns)) || { from: "today", n: 1, unit: "weeks" });
  const [text, setText] = useState<string | null>(() => (expression !== null && !shownBy(expression, columns) ? expression : null));
  const box = useRef<HTMLDivElement>(null);
  const written = text !== null;
  const first = useRef(true);
  useEffect(() => {
    // The keyboard was in the part that went.
    if (focus || !first.current) box.current?.querySelector<HTMLElement>("select, textarea")?.focus({ preventScroll: true });
    first.current = false;
  }, [focus, written]);

  const insert = (formula: string) => onInsert(formulaRaw(formula.replace(/\s*\n\s*/g, " ")));
  const link = "inline-flex items-center text-xs text-blue-600 hover:underline max-md:min-h-11 dark:text-blue-400";

  if (text !== null) {
    // A brace would end the calculation in the middle of the text.
    const brace = /[{}]/.exec(text)?.[0];
    const problem = brace ? t("formula.error.unexpectedChar", { char: brace }) : formulaProblem(text, columns);
    const back = shownBy(text, columns);
    return (
      <div ref={box} className="space-y-2" data-calculation="text">
        <FormulaText
          value={text}
          onChange={setText}
          columns={columns.filter((c) => !/[{}]/.test(c.name))}
          problem={problem}
          onSubmit={() => text.trim() && insert(text)}
          field="w-full rounded-md border border-neutral-300 bg-white px-2 py-1.5 outline-none focus:border-blue-500 max-md:text-base dark:border-neutral-700 dark:bg-neutral-900"
          action={
            <Button type="button" className="max-md:min-h-11" disabled={!text.trim() || !!problem} onClick={() => insert(text)} data-calculation-insert>
              {t("value.calc.insert")}
            </Button>
          }
        />
        {(back || !text.trim()) && (
          <button
            type="button"
            className={link}
            onClick={() => {
              if (back) setParts(back);
              setText(null);
            }}
          >
            {t("value.calc.simple")}
          </button>
        )}
      </div>
    );
  }

  const days = columns.filter(isDay);
  const from = typeof parts.from === "string" ? parts.from : `column:${parts.from.column}`;
  const example = calculationExample(parts);
  const count = Math.abs(parts.n);
  return (
    <div ref={box} className="space-y-2" data-calculation="parts">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Select
          className="max-w-full max-md:min-h-11"
          aria-label={t("value.calc.date")}
          value={from}
          onChange={(e) => setParts({ ...parts, from: e.target.value.startsWith("column:") ? { column: e.target.value.slice("column:".length) } : (e.target.value as "today" | "now") })}
        >
          <option value="today">{t("value.today")}</option>
          {parts.from === "now" && <option value="now">{t("value.now")}</option>}
          {days.map((c) => (
            <option key={c.id} value={`column:${c.name}`}>
              {c.name}
            </option>
          ))}
        </Select>
        <Select
          className="max-md:min-h-11"
          aria-label={t("value.calc.sign")}
          value={parts.n < 0 ? "minus" : "plus"}
          onChange={(e) => setParts({ ...parts, n: e.target.value === "minus" ? -count : count })}
        >
          <option value="plus">{t("value.calc.plus")}</option>
          <option value="minus">{t("value.calc.minus")}</option>
        </Select>
        <CountInput
          label={t("value.calc.count")}
          max={COUNT_MAX}
          className="w-20 rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-blue-500 max-md:min-h-11 max-md:text-base dark:border-neutral-700 dark:bg-neutral-900"
          value={count}
          onChange={(n) => setParts({ ...parts, n: parts.n < 0 ? -n : n })}
        />
        <Select className="max-md:min-h-11" aria-label={t("value.calc.unit")} value={parts.unit} onChange={(e) => setParts({ ...parts, unit: e.target.value as CalculationUnit })}>
          {CALCULATION_UNITS.map((unit) => (
            <option key={unit} value={unit}>
              {unitName(unit, count)}
            </option>
          ))}
        </Select>
        <Button type="button" className="max-md:min-h-11" onClick={() => insert(writeCalculation(parts))} data-calculation-insert>
          {t("value.calc.insert")}
        </Button>
      </div>
      {example && <p className="text-xs text-neutral-500 dark:text-neutral-400">{t("value.calc.gives", { day: example })}</p>}
      <button type="button" className={link} onClick={() => setText(writeCalculation(parts))} data-calculation-write>
        {t("value.calc.write")}
      </button>
    </div>
  );
}

/** "weeks" as it stands behind a number, without the number. */
const unitName = (unit: CalculationUnit, count: number) => t(`recurrence.unit.${unit === "days" ? "daily" : unit === "weeks" ? "weekly" : "monthly"}`, { count });
