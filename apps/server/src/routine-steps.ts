import type { AiStepOutput, ButtonStep } from "@whispmind/shared";

/*
 * What the steps of a routine name of a database, kept in line with it: choices of a column that were merged, in the kinds
 * that rows are looked for by and in the marks of a rating. Steps as they are stored may be of a later version: whatever isn't an AI
 * step that adds rows is given back as it is.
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
