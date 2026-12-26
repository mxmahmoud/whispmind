import type { AiStepOutput, AutomationTrigger, ButtonStep, SelectOption } from "@whispmind/shared";

/*
 * What the steps of a routine name of a database, kept in line with it: choices of a column that were merged or deleted, in the kinds
 * that rows are looked for by and in the marks of a rating; after a merge also what sets it off, and its results that wait. Steps as
 * they are stored may be of a later version: whatever isn't an AI step that adds rows is given back as it is.
 */

type RowsOutput = Extract<AiStepOutput, { kind: "rows" }>;
type Marks = NonNullable<NonNullable<RowsOutput["rate"]>["marks"]>;

/** The steps with `edit` applied to what an AI step adds rows by. */
export function editRows(steps: readonly ButtonStep[], edit: (output: RowsOutput) => RowsOutput): ButtonStep[] {
  return steps.map((step) => (step?.type === "ai" && step.output?.kind === "rows" ? { ...step, output: edit(step.output) } : step));
}

/** With other choices, by the column they are of. */
function editChoices(output: RowsOutput, kindsOf: (propertyId: string, ids: string[]) => string[], marksOf: (marks: Marks) => Marks): RowsOutput {
  const { each, rate } = output;
  return {
    ...output,
    ...(each?.optionIds ? { each: { ...each, optionIds: kindsOf(each.propertyId, each.optionIds) } } : {}),
    ...(rate?.marks ? { rate: { ...rate, marks: marksOf(rate.marks) } } : {}),
  };
}

/**
 * The steps after the choices `gone` of a column were merged into another one, which takes their place, once. A choice says one of the
 * two in a rating: one that said something already keeps to it, and one that comes from a liked and a disliked choice says neither.
 */
export function withMergedChoices(steps: readonly ButtonStep[], propertyId: string, gone: ReadonlySet<string>, into: string): ButtonStep[] {
  const follow = (ids: readonly string[]) => [...new Set(ids.map((id) => (gone.has(id) ? into : id)))];
  return editRows(steps, (output) =>
    editChoices(
      output,
      (of, ids) => (of === propertyId ? follow(ids) : ids),
      (marks) => {
        if (marks.propertyId !== propertyId) return marks;
        const [liked, disliked] = [follow(marks.liked), follow(marks.disliked)];
        const both = liked.includes(into) && disliked.includes(into);
        const without = (ids: string[], said: string[]) => (both && !said.includes(into) ? ids.filter((id) => id !== into) : ids);
        return { ...marks, liked: without(liked, marks.liked), disliked: without(disliked, marks.disliked) };
      },
    ),
  );
}

/** The trigger after the same: one that waits for a merged choice, by its id or (as older ones were saved) its name, waits for the other. */
export function withMergedTrigger(trigger: AutomationTrigger, propertyId: string, gone: readonly SelectOption[], into: string): AutomationTrigger {
  if (trigger?.type !== "property_changed" || trigger.propertyId !== propertyId || !trigger.to) return trigger;
  const named = trigger.to.trim().toLowerCase();
  return gone.some((o) => o.id === trigger.to || o.name.trim().toLowerCase() === named) ? { ...trigger, to: into } : trigger;
}

/** A result that waits (its rows' cells, by column id) after the same. Whatever else it is, it is given back as it is. */
export function withMergedCells(result: unknown, propertyId: string, gone: ReadonlySet<string>, into: string): unknown {
  const { output } = (result ?? {}) as { output?: { kind?: string; rows?: unknown } };
  if (output?.kind !== "rows" || !Array.isArray(output.rows)) return result;
  const follow = (id: unknown) => (typeof id === "string" && gone.has(id) ? into : id);
  const rows = (output.rows as Record<string, unknown>[]).map((row) => {
    if (!row || !(propertyId in row)) return row;
    const cell = row[propertyId];
    return { ...row, [propertyId]: Array.isArray(cell) ? [...new Set(cell.map(follow))] : follow(cell) };
  });
  return { ...(result as object), output: { ...output, rows } };
}

/**
 * The steps without the choices that their column doesn't have any more. `choicesOf`: those it has; undefined for a column that isn't
 * known, whose choices stay as they are. So do kinds of which none is left: "all there are" would be another routine.
 */
export function withoutGoneChoices(steps: readonly ButtonStep[], choicesOf: (output: RowsOutput, propertyId: string) => readonly { id: string }[] | undefined): ButtonStep[] {
  return editRows(steps, (output) => {
    const left = (propertyId: string, ids: string[]) => {
      const there = choicesOf(output, propertyId);
      return there ? ids.filter((id) => there.some((o) => o.id === id)) : ids;
    };
    return editChoices(
      output,
      (of, ids) => {
        const kept = left(of, ids);
        return kept.length ? kept : ids;
      },
      (marks) => ({ ...marks, liked: left(marks.propertyId, marks.liked), disliked: left(marks.propertyId, marks.disliked) }),
    );
  });
}

/** The steps without what somebody wrote about themselves being gone by. */
export function withoutAbout(steps: readonly ButtonStep[]): ButtonStep[] {
  return steps.map((step) => {
    if (step.type !== "ai" || step.sources.about === undefined) return step;
    const { about: _about, ...sources } = step.sources;
    return { ...step, sources };
  });
}
