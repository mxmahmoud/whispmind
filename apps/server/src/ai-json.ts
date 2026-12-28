import type { z } from "zod";

/**
 * JSON written by a model that was only asked for it in words (no provider feature is used: they differ, and smaller
 * models have none). The answer may hold what the model thought, a sentence before the object, a code fence around it.
 */

/** What a model thought, written into its answer by services that don't keep it apart. */
const THOUGHTS_FIRST = /^\s*<(think|thinking)>[\s\S]*?<\/\1>/i;
/** Thoughts never closed: the answer stopped before it began. */
const ONLY_THOUGHTS = /^\s*<think(?:ing)?>/i;
/** Thoughts whose opening tag the service left out: the closing one stands alone on its line. */
const END_OF_THOUGHTS = /^[ \t]*<\/think(?:ing)?>[ \t]*$/im;
const OPENING = /<think(?:ing)?>/gi;
const CLOSING = /<\/think(?:ing)?>/gi;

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
/** How many closing tags of thoughts the object is looked for after, the last ones. */
const MAX_CLOSINGS = 10;

/**
 * The first JSON object of the text after `from`; null when there is none, or when the model only thought it: a tag that
 * opens thoughts comes before it, or one that closes them after it (`closed`: where the last one is). A tag within the
 * object is part of one of its texts.
 */
function objectFrom(text: string, from: number, closed: number): Record<string, unknown> | null {
  OPENING.lastIndex = from;
  const opened = OPENING.exec(text)?.index ?? text.length;
  let at = text.indexOf("{", from);
  for (let tries = 0; at >= 0 && at < opened && tries < MAX_STARTS; tries++) {
    const end = objectEnd(text, at);
    if (end > 0) {
      try {
        const value: unknown = JSON.parse(text.slice(at, end));
        if (value && typeof value === "object" && !Array.isArray(value)) return closed < end ? (value as Record<string, unknown>) : null;
      } catch {}
    }
    at = text.indexOf("{", at + 1);
  }
  return null;
}

/**
 * The first JSON object in a model's answer, or null. Models often try out the form asked for while they think: an
 * object among their thoughts is never the answer, also when the tag before the thoughts or the one after them is missing.
 */
export function firstObject(answer: string): Record<string, unknown> | null {
  const closings = [...answer.matchAll(CLOSING)];
  const closed = closings.at(-1)?.index ?? -1;
  const starts = [0, ...closings.slice(-MAX_CLOSINGS).map((m) => m.index + m[0].length)];
  for (const from of starts) {
    const found = objectFrom(answer, from, closed);
    if (found) return found;
  }
  return null;
}

/** What follows the name of a list, up to where its first element stands. */
const LIST_OPENS = /\s*:\s*\[/y;

/**
 * The whole elements of the first list called `key` after `from`: its objects that close, up to the first that doesn't. None
 * when the model only thought it, as objectFrom has it.
 */
function listFrom(text: string, key: string, from: number, closed: number): Record<string, unknown>[] {
  OPENING.lastIndex = from;
  const opened = OPENING.exec(text)?.index ?? text.length;
  const name = `"${key}"`;
  let at = text.indexOf(name, from);
  for (let tries = 0; at >= 0 && at < opened && tries < MAX_STARTS; tries++) {
    LIST_OPENS.lastIndex = at + name.length;
    if (LIST_OPENS.test(text)) {
      const found: Record<string, unknown>[] = [];
      let next = LIST_OPENS.lastIndex;
      for (;;) {
        while (/[\s,]/.test(text[next] ?? "")) next++;
        const end = text[next] === "{" ? objectEnd(text, next) : -1;
        if (end < 0) break;
        try {
          found.push(JSON.parse(text.slice(next, end)) as Record<string, unknown>);
        } catch {
          break;
        }
        next = end;
      }
      if (found.length) return closed < next ? found : [];
    }
    at = text.indexOf(name, at + 1);
  }
  return [];
}

/**
 * What is whole of a list of objects in an answer that was cut off, such as `{"rows":[{…},{…},{"Na`: the elements after
 * "key" and "[" whose objects close, in their order, up to the first that doesn't. Empty when there is none, or when the list
 * stands among the model's thoughts.
 */
export function cutList(answer: string, key: string): Record<string, unknown>[] {
  const closings = [...answer.matchAll(CLOSING)];
  const closed = closings.at(-1)?.index ?? -1;
  const starts = [0, ...closings.slice(-MAX_CLOSINGS).map((m) => m.index + m[0].length)];
  for (const from of starts) {
    const found = listFrom(answer, key, from, closed);
    if (found.length) return found;
  }
  return [];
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
