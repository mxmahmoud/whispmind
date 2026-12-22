import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Braces } from "lucide-react";
import { BUTTON_VARIABLES, RESULT_VARIABLE, t, type ButtonStep, type DatabaseProperty } from "@whispmind/shared";
import { aiVariableNames } from "./aiStepForm";

/*
 * Variables in the fields of steps: which names a field can take, which field a name goes into, and the button that
 * offers them at the field. The button editor lists them under its fields; where there is no room for a list that
 * stays, each field draws the button while it is in focus.
 */

/** What the fields around can take: names without braces, and the formula to start from. */
export interface VariableOffer {
  names: readonly string[];
  /** What the entry "∑ =" inserts; left out, no formula is offered. */
  formula?: string;
}

/**
 * What stands for a column of the row, without braces. The cell of a formula or rollup column holds nothing, so that
 * {{row.<name>}} would always be empty: such a column is worked out by a formula, which a brace in the name would end.
 */
function columnName({ name, type }: DatabaseProperty, removed: boolean): string[] {
  if (type === "button") return [];
  if (type !== "formula" && type !== "rollup") return [`row.${name}`];
  return removed || /[{}]/.test(name) ? [] : [`= prop("${name.replace(/[\\"]/g, "\\$&")}")`];
}

/** The names the steps of these settings can use: the same list feeds the pinned footer and the buttons. */
export function variableNames({
  steps,
  hasRow,
  removed = false,
  properties = [],
  formLabels = [],
  extra = [],
}: {
  steps: readonly ButtonStep[];
  /** The steps have a current row. */
  hasRow: boolean;
  /** That row is one that was just removed: its cells can be read, but nothing can be worked out from it. */
  removed?: boolean;
  /** The columns of that row. */
  properties?: readonly DatabaseProperty[];
  /** The fields of a button's form. */
  formLabels?: readonly string[];
  /** More names, e.g. the forecast's when a condition reads it. */
  extra?: readonly string[];
}): string[] {
  return [
    // First what is worked out for these steps: a list on a phone shows two or three lines.
    ...aiVariableNames(steps),
    ...BUTTON_VARIABLES.filter((v) => hasRow || !v.startsWith("row.")),
    ...properties.flatMap((p) => columnName(p, removed)),
    ...formLabels.map((label) => `form.${label}`),
    ...extra,
  ];
}

/** What a field takes: a field that names its variables (`only`) takes no others; `extra` are a field's own, first. */
export const fieldVariables = (names: readonly string[], only?: readonly string[] | null, extra: readonly string[] = []): string[] =>
  [...extra, ...names].filter((v) => !only || only.includes(v));

export const formulaExample = (hasRow: boolean): string =>
  hasRow ? '{{= dateAdd(prop(""), 1, "weeks")}}' : '{{= dateAdd(today(), 1, "weeks")}}';

/** Steps that write something, which {{result}} can then tell of. */
const writes = (step: ButtonStep) =>
  step.type === "add_row" || step.type === "update_row" || step.type === "create_page" || step.type === "append_page" || (step.type === "ai" && step.output.kind === "rows");

const RESULT_ONLY: readonly string[] = [RESULT_VARIABLE];

/** The names a notify step at `index` takes on top of the others: {{result}}, after a step that writes. */
export const resultVariables = (steps: readonly ButtonStep[], index: number): readonly string[] | undefined =>
  steps.slice(0, index).some(writes) ? RESULT_ONLY : undefined;

/** The field a variable would go into, and how. */
export interface InsertTarget {
  /** A field took the focus: `only` limits what it takes, `extra` adds to it, `field` names it. */
  focus: (insert: (text: string) => void, only?: readonly string[], extra?: readonly string[], field?: string) => void;
  insert: (text: string) => void;
  /** Nothing is written anywhere until a field is chosen again. */
  forget: () => void;
  /** Of the field in focus. */
  field: string | null;
  only: readonly string[] | null;
  extra: readonly string[];
  /** Set where each field draws its own button; null where a list is pinned elsewhere. */
  offer: VariableOffer | null;
}

/** Null outside of any editor that takes variables. */
export const InsertContext = createContext<InsertTarget | null>(null);

interface Focused {
  field: string | null;
  only: readonly string[] | null;
  extra: readonly string[];
}

const NO_FIELD: Focused = { field: null, only: null, extra: [] };

/** Keeps track of the field in focus, for an InsertContext. */
export function useInsertTarget(offer: VariableOffer | null = null): InsertTarget {
  const target = useRef<((text: string) => void) | null>(null);
  const [focused, setFocused] = useState<Focused>(NO_FIELD);
  return {
    ...focused,
    offer,
    focus: (insert, only, extra, field) => {
      target.current = insert;
      const next: Focused = { field: field ?? null, only: only ?? null, extra: extra ?? NO_FIELD.extra };
      // The same field again (the cursor put back after inserting): nothing to draw.
      setFocused((was) => (was.field === next.field && was.only === next.only && was.extra === next.extra ? was : next));
    },
    insert: (text) => target.current?.(text),
    forget: () => {
      target.current = null;
      setFocused(NO_FIELD);
    },
  };
}

/** Gives the fields inside it each a button that inserts one of these variables. */
export function VariableFields({ names, formula, children }: VariableOffer & { children: ReactNode }) {
  const target = useInsertTarget({ names, formula });
  return <InsertContext.Provider value={target}>{children}</InsertContext.Provider>;
}

/**
 * Fields where variables make no sense: with a list pinned elsewhere, focusing them forgets the last text field. A button
 * drawn at a field stays: it writes into its own field only, and taking it away as the mouse goes down would move
 * everything below, so that the click misses.
 */
export function TemplateFree({ children }: { children: ReactNode }) {
  const target = useContext(InsertContext);
  return <div onFocus={() => !target?.offer && target?.forget()}>{children}</div>;
}

/**
 * The button at a field that takes variables: it opens the list of those the field can take and puts the chosen one
 * where the cursor is. The list is drawn in place, not as a floating panel: a phone keeps it above its keyboard with the
 * rest of the dialog. Draws nothing without an offer around it, or when the field takes none.
 */
export function InsertVariable({ only, extra, onInsert }: { only?: readonly string[]; extra?: readonly string[]; onInsert: (text: string) => void }) {
  const offer = useContext(InsertContext)?.offer;
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    list.current?.scrollIntoView?.({ block: "nearest" });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // The list closes, and not the dialog around it (see useDialogFocus).
      e.preventDefault();
      // The keyboard was in the list, which goes: back to what opened it.
      if (list.current?.contains(document.activeElement)) button.current?.focus();
      setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  if (!offer) return null;
  const names = fieldVariables(offer.names, only, extra);
  const formula = only ? undefined : offer.formula;
  if (!names.length && !formula) return null;

  const choose = (text: string) => {
    setOpen(false);
    onInsert(text);
  };
  // The field keeps the focus and the cursor, and a phone its keyboard.
  const stay = (e: { preventDefault: () => void }) => e.preventDefault();
  const entry =
    "rounded bg-neutral-100 px-2 py-1 font-mono text-xs text-neutral-700 hover:bg-blue-100 max-md:min-h-11 max-md:min-w-11 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-blue-950";

  return (
    <span className="block">
      <span className="flex justify-end">
        <button
          ref={button}
          type="button"
          aria-expanded={open}
          onMouseDown={stay}
          onClick={() => setOpen(!open)}
          className="mt-1 inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-neutral-600 outline-none hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-neutral-400/60 max-md:min-h-11 dark:text-neutral-300 dark:hover:bg-neutral-800"
          data-insert-variable
        >
          <Braces size={14} aria-hidden /> {t("routine.variable.insert")}
        </button>
      </span>
      {open && (
        <span ref={list} role="group" aria-label={t("button.variablesHint")} className="mt-1 block" data-variable-list>
          <span className="flex max-h-40 flex-wrap gap-1 overflow-y-auto">
            {names.map((v) => (
              <button key={v} type="button" className={entry} onMouseDown={stay} onClick={() => choose(`{{${v}}}`)} data-variable={v}>
                {v}
              </button>
            ))}
            {formula && (
              <button
                type="button"
                className={entry}
                title={t("button.formulaVariable")}
                aria-label={t("button.formulaVariable")}
                onMouseDown={stay}
                onClick={() => choose(formula)}
                data-formula-variable
              >
                ∑ =
              </button>
            )}
          </span>
          {formula && <span className="mt-1 block text-xs text-neutral-500">{t("button.formulaVariable")}</span>}
        </span>
      )}
    </span>
  );
}
