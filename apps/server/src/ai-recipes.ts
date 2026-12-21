import { z } from "zod";
import { t } from "@whispmind/shared";
import { createSanitizer } from "./ai-sanitize.js";
import type { AiRecipe, AiRecipes, AiRunInput, AiStepContext, AiStepRecord } from "./ai-types.js";
import { HttpError } from "./http.js";

/**
 * What runs do (see AiRecipe in ai-types.ts). For now each recipe is a single step: one model call writes the answer
 * to the request, which the sanitizer then cleans (no images, no links: the run gathered no source).
 */

/** The request of a question in the chat. */
const answerRequest = z.looseObject({ question: z.string().trim().min(1).max(20_000) });
/** The request of an automation's `ai` step. */
const taskRequest = z.looseObject({ instructions: z.string().trim().min(1).max(5_000) });

/** Reads a request with its schema, or refuses it as a bad request. */
function parsed(schema: z.ZodType<Record<string, unknown>>, input: unknown): Record<string, unknown> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const first = result.error.issues[0];
    const field = first?.path.join(".");
    throw new HttpError(400, "invalid_input", field ? t("error.invalidField", { field, message: first!.message }) : t("error.invalidInput"));
  }
  return result.data;
}

/** The language a run writes in, as a model reads it. */
const LANGUAGES: Record<string, string> = { en: "English", fr: "French", de: "German", es: "Spanish", it: "Italian" };

function singleStep(field: "question" | "instructions"): AiRecipe {
  return {
    request: (input) => parsed(field === "question" ? answerRequest : taskRequest, input),
    steps: () => [{ kind: "draft" }],
    estimate: () => ({ minCalls: 1, maxCalls: 1 }),
    async run(ctx: AiStepContext) {
      const input: AiRunInput = ctx.run.input;
      const system = `Answer the request below. Write in ${LANGUAGES[input.locale] ?? "English"}, in Markdown.`;
      const answer = await ctx.call({ system, messages: [{ role: "user", content: String(input.request[field] ?? "") }] });
      return { output: { text: answer.text, ended: answer.ended } };
    },
    result(steps: AiStepRecord[]) {
      const draft = steps.find((s) => s.kind === "draft")?.output as { text?: unknown; ended?: unknown } | undefined;
      return { text: createSanitizer().text(typeof draft?.text === "string" ? draft.text : ""), ended: draft?.ended ?? "ok" };
    },
  };
}

export const AI_RECIPES: AiRecipes = {
  answer: singleStep("question"),
  task: singleStep("instructions"),
};
