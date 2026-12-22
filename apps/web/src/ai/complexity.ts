/**
 * Whether a request looks like one worth working out in steps. It is judged by its shape alone: no model is asked and
 * no list of words is read, so it is the same in every language. It only decides whether a hint is shown above the
 * composer: sending is never held back and nothing starts by itself.
 */

export interface RequestShape {
  /** What the person wrote. */
  text: string;
  /** Pages the request mentions, when the composer knows them; links to pages in the text are counted too. */
  mentions?: number;
  /** "all": the request is about everything the person may read. */
  scope?: "page" | "all";
}

export const COMPLEXITY = { chars: 400, sentences: 4, questions: 2, listLines: 2, mentions: 2, signals: 2 } as const;

export type ComplexitySignal = "long" | "sentences" | "questions" | "list" | "mentions" | "everything";

const ADDRESS = /\b(?:https?:\/\/|mailto:)\S+/gi;
const LIST_LINE = /^[ \t]*(?:[-*+•]|\d{1,2}[.)])[ \t]+\S/;
/** Where a sentence ends: punctuation before the end or before something that isn't a small letter ("e.g. this"), or a full-width mark. */
const SENTENCE_END = /[.!?…]+(?=\s+[^\s\p{Ll}]|\s*$)|[。！？]+/u;

/** The signals of a request. Two of them make it look complex. */
export function complexitySignals({ text, mentions = 0, scope }: RequestShape): ComplexitySignal[] {
  const written = text.trim();
  if (!written) return [];
  const linked = new Set(written.match(/\/page\/[\w-]+/g) ?? []).size;
  // An address is one word of a sentence: its dots and question marks say nothing.
  const prose = written.replace(ADDRESS, "link");
  const lines = prose.split(/\r?\n/);
  const sentences = lines
    .flatMap((line) => line.replace(/^[ \t]*(?:[-*+•]|\d{1,2}[.)])[ \t]+/, "").split(SENTENCE_END))
    .filter((part) => /\p{L}/u.test(part)).length;
  const signals: ComplexitySignal[] = [];
  if (written.length > COMPLEXITY.chars) signals.push("long");
  if (sentences >= COMPLEXITY.sentences) signals.push("sentences");
  if ((prose.match(/[?？؟]+/g)?.length ?? 0) >= COMPLEXITY.questions) signals.push("questions");
  if (lines.filter((line) => LIST_LINE.test(line)).length >= COMPLEXITY.listLines) signals.push("list");
  if (Math.max(mentions, linked) >= COMPLEXITY.mentions) signals.push("mentions");
  if (scope === "all") signals.push("everything");
  return signals;
}

export const looksComplex = (request: RequestShape) => complexitySignals(request).length >= COMPLEXITY.signals;
