import type { z } from "zod";

/**
 * JSON written by a model that was only asked for it in words (no provider feature is used: they differ, and smaller
 * models have none). The answer may hold what the model thought, a sentence before the object, a code fence around it.
 */

/** What a model thought, written into its answer by services that don't keep it apart. */
const THOUGHTS = /<(think|thinking)>[\s\S]*?<\/\1>/gi;
const THOUGHTS_FIRST = /^\s*<(think|thinking)>[\s\S]*?<\/\1>/i;
/** Thoughts never closed: the answer stopped before it began. */
const ONLY_THOUGHTS = /^\s*<think(?:ing)?>/i;
/** Thoughts whose opening tag the service left out: the closing one stands alone on its line. */
const END_OF_THOUGHTS = /^[ \t]*<\/think(?:ing)?>[ \t]*$/im;

/**
 * An answer without the thoughts written before it. Later in the text the tags stay: they may be what the answer is
 * about.
 */
export function withoutThinking(text: string): string {
  let out = text;
  while (THOUGHTS_FIRST.test(out)) out = out.replace(THOUGHTS_FIRST, "");
  if (ONLY_THOUGHTS.test(out)) return "";
  const end = END_OF_THOUGHTS.exec(out);
  if (end && !/<think(?:ing)?>/i.test(out.slice(0, end.index))) out = out.slice(end.index + end[0].length);
  return out.trim();
}

/** Where the object that opens at `start` closes (after its "}"), braces in texts not counted; -1 when it never does. */
function objectEnd(text: string, start: number): number {
  let depth = 0;
  let quoted = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return i + 1;
  }
  return -1;
}

/** How many "{" are tried as the start of the object, so that a long text without one is read a bounded number of times. */
const MAX_STARTS = 20;

/** The first JSON object in a model's answer, or null. */
export function firstObject(answer: string): Record<string, unknown> | null {
  const text = answer.replace(THOUGHTS, " ");
  let at = text.indexOf("{");
  for (let tries = 0; at >= 0 && tries < MAX_STARTS; tries++) {
    const end = objectEnd(text, at);
    if (end > 0) {
      try {
        const value: unknown = JSON.parse(text.slice(at, end));
        if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
      } catch {}
    }
    at = text.indexOf("{", at + 1);
  }
  return null;
}

/** The object in a model's answer as a schema reads it, or what is wrong with it (in English, to ask the model again). */
export function readObject<T>(answer: string, schema: z.ZodType<T>): { value: T } | { value: null; problem: string } {
  const found = firstObject(answer);
  if (!found) return { value: null, problem: "There is no complete JSON object in your reply." };
  const parsed = schema.safeParse(found);
  if (parsed.success) return { value: parsed.data };
  const where = parsed.error.issues[0]?.path.join(".");
  return {
    value: null,
    problem: where ? `The JSON object isn't in the form asked for: "${where}" is missing or wrong.` : "The JSON object isn't in the form asked for.",
  };
}
