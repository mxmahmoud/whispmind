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
/**
 * Where a sentence ends: punctuation before the end or before something that is neither a small letter ("e.g. this") nor a digit
 * ("ca. 20"), or a full-width mark.
 */
const SENTENCE_END = /[.!?…]+(?=\s+[^\s\p{Ll}\p{N}]|\s*$)|[。！？]+/u;
/** What no sentence ends with inside a line: the number of a day ("am 3. Mai") or a single letter ("z. B.", "M. Dupont"). */
const GOES_ON = /(?:^|[\s(])(?:\d{1,2}|\p{L})$/u;

/** The sentences of a line: a part that ends like a date or an abbreviation goes on with the next one. */
function sentencesOf(line: string): string[] {
  const parts = line.split(SENTENCE_END);
  const sentences: string[] = [];
  let held = "";
  for (const [i, part] of parts.entries()) {
    const whole = held + part;
    // The end of the line ends a sentence in any case.
    if (i < parts.length - 1 && GOES_ON.test(whole)) held = `${whole} `;
    else {
      sentences.push(whole);
      held = "";
    }
  }
  return sentences;
}

/** The signals of a request. Two of them make it look complex. */
export function complexitySignals({ text, mentions = 0, scope }: RequestShape): ComplexitySignal[] {
  const written = text.trim();
  if (!written) return [];
  const linked = new Set(written.match(/\/page\/[\w-]+/g) ?? []).size;
  // An address is one word of a sentence: its dots and question marks say nothing.
  const prose = written.replace(ADDRESS, "link");
  const lines = prose.split(/\r?\n/);
  const sentences = lines
    .flatMap((line) => sentencesOf(line.replace(/^[ \t]*(?:[-*+•]|\d{1,2}[.)])[ \t]+/, "")))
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
