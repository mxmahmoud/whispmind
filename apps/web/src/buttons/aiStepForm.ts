import {
  AI_STEP_ADDRESS_MAX,
  AI_STEP_ADDRESSES_MAX,
  AI_STEP_DOMAINS_MAX,
  AI_STEP_VARIABLES,
  aiStepProblem,
  NO_AI_SOURCES,
  t,
  type AiInfo,
  type AiStep,
  type AiStepSources,
  type ButtonStep,
  type MessageKey,
} from "@whispmind/shared";
import { offerOf } from "./values";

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

/**
 * Why an AI step would be skipped as things stand on the server, as the key of its message: AI steps are turned off, or
 * no service is set up. Null when it can run, and while that isn't known yet.
 */
export function aiStepWarning(info: Pick<AiInfo, "automations" | "available"> | null | undefined): MessageKey | null {
  if (info === undefined) return null;
  return !info?.automations ? "automation.aiOff" : !info.available ? "automation.aiNoService" : null;
}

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

/**
 * A list of websites as typed: one per line (or with commas), without doubles. A space separates none: words that are no
 * website stay together, and the server's refusal names them as they were typed.
 */
export const websitesFromText = (text: string): string[] => [
  ...new Set(
    text
      .split(/[\r\n,;]+/)
      .map((site) => site.trim())
      .filter(Boolean),
  ),
];

/** What is wrong with the websites a step keeps to, in words: more than it can hold. None is left out without a word. */
export function domainsProblem(sources: Pick<AiStepSources, "domains"> | null): string | null {
  const count = sources?.domains?.length ?? 0;
  return count > AI_STEP_DOMAINS_MAX ? t("automation.aiDomainsTooMany", { count, max: AI_STEP_DOMAINS_MAX }) : null;
}

/**
 * The addresses of the pages a step always reads, as typed: one per line, without doubles. Only white space separates
 * them, which no address holds: a comma or a semicolon may be part of one. Nothing is left out or changed, also of what can't be
 * kept: addressesProblem says what is wrong.
 */
export const addressesFromText = (text: string): string[] => [...new Set(text.split(/\s+/).filter(Boolean))];

/**
 * What a step reads, with the pages it always reads as typed. An empty list is left out, as the server keeps it: a step with none
 * stays as it was saved.
 */
export function withAddresses(sources: AiStepSources, text: string): AiStepSources {
  const { addresses: _before, ...rest } = sources;
  const addresses = addressesFromText(text);
  return addresses.length ? { ...rest, addresses } : rest;
}

/** Whether an entry is an address the reader of web pages takes, as far as that can be told here. The server also looks at where it leads. */
function isPageAddress(entry: string): boolean {
  if (entry.length > AI_STEP_ADDRESS_MAX) return false;
  try {
    const { protocol, username, password } = new URL(entry);
    return (protocol === "http:" || protocol === "https:") && !username && !password;
  } catch {
    return false;
  }
}

/**
 * What is wrong with the pages a step always reads, in words: more than it keeps, two on one line with a comma or a semicolon
 * between them (which the server would take for a part of the first), or an entry that is no address. Null when nothing is.
 */
export function addressesProblem(sources: Pick<AiStepSources, "addresses"> | null): string | null {
  const entries = sources?.addresses ?? [];
  if (entries.length > AI_STEP_ADDRESSES_MAX) return t("automation.aiAddressesTooMany", { count: entries.length, max: AI_STEP_ADDRESSES_MAX });
  for (const entry of entries) {
    const shown = entry.length > 200 ? `${entry.slice(0, 200)}…` : entry;
    if (/[,;]$|[,;]https?:\/\//i.test(entry)) return t("automation.aiAddressesSplit", { entry: shown });
    if (!isPageAddress(entry)) return t("error.aiWebAddress", { entry: shown });
  }
  return null;
}

/** Every text in a step, however deep. */
function textsOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  return value && typeof value === "object" ? Object.values(value).flatMap(textsOf) : [];
}

/**
 * The first value of the steps that names something of the AI step, {{ai.…}}, which that doesn't give, by its name on screen: one of its values was renamed or taken out, it
 * gives something else now, or it is gone. Nothing would be written in its place. Null when there is none.
 */
export function unknownAiVariable(steps: readonly ButtonStep[]): { step: number; variable: string } | null {
  const ai = steps[0]?.type === "ai";
  const known = new Set((ai ? [...AI_STEP_VARIABLES, ...aiVariableNames(steps)] : []).map((name) => name.toLowerCase()));
  for (const [i, step] of steps.entries()) {
    // What the AI step's instructions may hold is checked with the rest of it.
    if (step.type === "ai") continue;
    for (const text of textsOf(step))
      for (const [, raw] of text.matchAll(/\{\{([^{}]+)\}\}/g)) {
        const name = raw!.trim();
        if (/^ai\./i.test(name) && !known.has(name.toLowerCase())) return { step: i + 1, variable: offerOf(name).label };
      }
  }
  return null;
}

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
