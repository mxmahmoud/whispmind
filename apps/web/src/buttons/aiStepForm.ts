import { AI_STEP_DOMAINS_MAX, aiStepProblem, NO_AI_SOURCES, type AiStep, type ButtonStep, type MessageKey } from "@whispmind/shared";

/*
 * The pure parts of the editor of an automation's AI step (AiStepEditor.tsx, ButtonEditor.tsx). No React here, so they
 * can be tested alone. The server checks all of it again when the automation is saved.
 */

/** A new AI step: it reads the row that set the automation off, when there is one. */
export const newAiStep = (hasRow: boolean): AiStep => ({
  type: "ai",
  instructions: "",
  sources: { ...NO_AI_SOURCES, domains: [], row: hasRow },
  depth: "quick",
  output: { kind: "text" },
});

/** Whether a step can swap places with its neighbour (`by`: -1 up, 1 down). The AI step stays first. */
export function canMoveStep(steps: readonly ButtonStep[], index: number, by: -1 | 1): boolean {
  const other = steps[index + by];
  return !!other && steps[index]?.type !== "ai" && other.type !== "ai";
}

/**
 * The variables the steps after the AI step can use, by what it gives: the text, the named values (also as one text), or
 * the rows it added (how many, and their titles); each with what it read. None without an AI step.
 */
export function aiVariableNames(steps: readonly ButtonStep[]): string[] {
  const [first] = steps;
  if (first?.type !== "ai") return [];
  const { output } = first;
  if (output.kind === "rows") return ["ai.count", "ai.text", "ai.sources"];
  const fields = output.kind === "fields" ? output.fields.map((f) => f.name.trim()).filter((name) => name && !/[{}]/.test(name)) : [];
  return ["ai.text", ...fields.map((name) => `ai.field.${name}`), "ai.sources"];
}

/** The websites typed one per line (or with commas), without doubles, at most as many as a step keeps. */
export const domainsFromText = (text: string): string[] => [...new Set(text.split(/[\s,;]+/).filter(Boolean))].slice(0, AI_STEP_DOMAINS_MAX);

/** What stops saving the steps because of their AI step, as the key of its message; null when nothing does. */
export function aiStepFormProblem(steps: readonly ButtonStep[]): MessageKey | null {
  const step = steps.find((s): s is AiStep => s.type === "ai");
  if (!step) return null;
  if (!step.instructions.trim()) return "automation.aiEmpty";
  const { output } = step;
  if (output.kind === "fields" && output.fields.some((f) => !f.name.trim())) return "automation.aiNames";
  if (output.kind === "rows" && !output.databaseId) return "automation.aiNoDatabase";
  // Names are compared as the server keeps them: without the spaces around them.
  const trimmed =
    output.kind === "fields"
      ? steps.map((s) => (s === step ? { ...step, output: { ...output, fields: output.fields.map((f) => ({ ...f, name: f.name.trim() })) } } : s))
      : steps;
  const problem = aiStepProblem(trimmed);
  if (!problem) return null;
  return problem === "place" ? "automation.aiFirst" : problem === "variables" ? "automation.aiVariables" : "automation.aiNames";
}
