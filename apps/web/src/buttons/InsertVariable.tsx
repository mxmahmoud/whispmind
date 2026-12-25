import { createContext, useState, type ReactNode } from "react";
import { atLeast, BUTTON_VARIABLES, RESULT_VARIABLE, type ButtonStep, type DatabaseProperty, type PageRole } from "@whispmind/shared";
import { aiVariableNames } from "./aiStepForm";
import { asOffers, columnOffers, HIDDEN_NAMES, offerOf, type ValueOffer } from "./values";

/*
 * Which values the fields of steps can take: what these steps know, and what a single field takes of it. The fields draw the
 * list themselves (ValueField.tsx, ValueList.tsx).
 */

/** What the fields around can take. */
export interface VariableOffer {
  names: readonly (string | ValueOffer)[];
  /** They take calculations too. */
  formula?: boolean;
}

/** The values the steps of these settings can use, in the order of the list within each group. */
export function variableNames({
  steps,
  hasRow,
  removed = false,
  clicked = false,
  properties = [],
  role,
  formLabels = [],
  extra = [],
}: {
  steps: readonly ButtonStep[];
  /** The steps have a current row. */
  hasRow: boolean;
  /** That row is one that was just removed: its cells can be read, but nothing can be worked out from it. */
  removed?: boolean;
  /** The steps are a button's, which runs as whoever clicks it; a routine runs as its owner. */
  clicked?: boolean;
  /** The columns of that row. */
  properties?: readonly DatabaseProperty[];
  /** What the person may do in the database of that row. */
  role?: PageRole;
  /** The fields of a button's form. */
  formLabels?: readonly string[];
  /** More names, e.g. the forecast's when a condition reads it. */
  extra?: readonly string[];
}): ValueOffer[] {
  const rows = steps[0]?.type === "ai" && steps[0].output.kind === "rows";
  // Known without a step that makes something, as a stored text may name it, and not offered then: the list starts with what is there.
  const made = steps.some(makes);
  const offers = [
    ...aiVariableNames(steps),
    ...BUTTON_VARIABLES,
    ...HIDDEN_NAMES.filter((name) => !(BUTTON_VARIABLES as readonly string[]).includes(name)),
    ...formLabels.map((label) => `form.${label}`),
    ...extra,
  ]
    .filter((name) => hasRow || !name.startsWith("row."))
    .map((name) => ({ ...offerOf(name, { clicked, rows }), ...(name.startsWith("created.") && !made ? { hidden: true as const, missing: true as const } : {}) }));
  const entry = {
    also: properties.find((p) => p.type === "title")?.name,
    ...(removed ? { removed } : {}),
    ...(role && !atLeast(role, "editor") ? { formerUnknown: true as const } : {}),
  };
  return [...offers.map((o) => (o.name === "row.title" ? { ...o, ...entry } : o)), ...(hasRow ? columnOffers(properties, { removed }) : [])];
}

/** What a field takes: a field that names its values (`only`) takes no others; `extra` are a field's own, first. */
export function fieldVariables(offers: readonly ValueOffer[], only?: readonly string[] | null, extra: readonly string[] = []): ValueOffer[] {
  const own = extra.map((name) => {
    const { hidden: _asked, ...offer } = offers.find((o) => o.name === name) ?? offerOf(name);
    return offer;
  });
  return [...own, ...offers.filter((o) => !o.hidden && !extra.includes(o.name))].filter((o) => !only || only.includes(o.name));
}

/** Steps that make a row or a page, which has a name and a link then. */
const makes = (step: ButtonStep) => step.type === "add_row" || step.type === "create_page" || (step.type === "ai" && step.output.kind === "rows");
/** Steps that write something, which {{result}} can then tell of. */
const writes = (step: ButtonStep) => makes(step) || step.type === "update_row" || step.type === "append_page";

const RESULT_ONLY: readonly string[] = [RESULT_VARIABLE];

/** The names a notify step at `index` takes on top of the others: {{result}}, after a step that writes. */
export const resultVariables = (steps: readonly ButtonStep[], index: number): readonly string[] | undefined =>
  steps.slice(0, index).some(writes) ? RESULT_ONLY : undefined;

/** What the fields inside an editor share: what they can take, and which of them shows its list and buttons. */
export interface InsertTarget {
  offers: readonly ValueOffer[];
  formula: boolean;
  /** The field last in focus. It keeps its buttons while a control without values has the focus: taken away as the mouse goes
   * down, they would move everything below, so that the click misses. */
  field: string | null;
  focus: (field: string) => void;
  /** No field, until one is chosen again. */
  forget: () => void;
}

/** Null outside of any editor whose fields take values. */
export const InsertContext = createContext<InsertTarget | null>(null);

/** Gives the fields inside it the values they can take. */
export function VariableFields({ names, formula = false, children }: VariableOffer & { children: ReactNode }) {
  const [field, setField] = useState<string | null>(null);
  return <InsertContext.Provider value={{ offers: asOffers(names), formula, field, focus: setField, forget: () => setField(null) }}>{children}</InsertContext.Provider>;
}
