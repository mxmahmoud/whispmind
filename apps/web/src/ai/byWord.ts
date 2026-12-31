/**
 * "Apply", said or typed in the chat: the app itself applies what waits in the newest answer, or further up where that one only says so, and asks no model. Which of the changes a word
 * is enough for is for the server to say (pressReasons in ai-proposals.ts); the others stay open, and why is said in a sentence.
 */
import { useState } from "react";
import { useQueries, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { applyWords, t, tIn, type AiChangeLeft, type AiPressReason, type AiProposalPreview, type Locale, type MessageKey } from "@whispmind/shared";
import { ApiError } from "../lib/api";
import { aiRunsApi } from "./api";
import { isUnticked, untickLeft } from "./ChangeList";
import { isBack } from "./changeText";
import { changesKey, newState } from "./UndoChange";

/** What is read of a message of the conversation. */
interface Message {
  role: string;
  content?: string;
  pending?: boolean;
  /** The id its changes are kept under. */
  answer?: string;
  changes?: AiProposalPreview[];
  /** Its text says that these of earlier answers wait, or it is the rest of them: by the id of their answer, and their own. */
  speaksOf?: readonly { answer: string; change: string }[];
}

/** The changes that the newest answer of a conversation has or speaks of, as they are on the screen. */
export interface OnScreen {
  /** Its own id or, where it only speaks of those of earlier answers, a name for these: theirs would be that of another message. */
  answer: string;
  changes: readonly AiProposalPreview[];
  /** The same by the answers they belong to. */
  of: readonly { answer: string; changes: readonly AiProposalPreview[] }[];
  /** Its own words ask something. */
  asks: boolean;
  /** What is open further up, by its answers. */
  above: readonly { answer: string; changes: readonly AiProposalPreview[] }[];
}

/** Those of the newest message, as the cards show them now; null when it is no answer, is still written, or changes nothing. */
export function useOnScreen(messages: readonly Message[]): OnScreen | null {
  const m = messages.at(-1);
  const isOver = m?.role === "assistant" && !m.pending;
  const spoken = (isOver && m.speaksOf) || [];
  const own = (isOver && m.answer) || null;
  const answers = [...new Set([...(own ? [own] : []), ...spoken.map((one) => one.answer)])];
  // The cards read them, and this only looks at what they have.
  const known = [...new Set([...answers, ...messages.flatMap((one) => one.answer ?? [])])];
  const read = useQueries({ queries: known.map((answer) => ({ queryKey: changesKey(answer), queryFn: () => aiRunsApi.changes(answer), enabled: false })) });
  const changesOf = (answer: string) => read[known.indexOf(answer)]?.data ?? messages.find((one) => one.answer === answer)?.changes ?? [];
  const of = answers.flatMap((answer) => {
    const all = changesOf(answer);
    const changes = answer === own ? all : all.filter((c) => spoken.some((one) => one.change === c.proposal.id));
    return changes.length ? [{ answer, changes }] : [];
  });
  const above = known.flatMap((answer) => {
    const open = answer === own ? [] : changesOf(answer).filter(isOpen);
    return open.length ? [{ answer, changes: open }] : [];
  });
  return of.length ? { answer: own ?? `above ${answers.join()}`, changes: of.flatMap(({ changes }) => changes), of, asks: /[?؟]/.test(m!.content ?? ""), above } : null;
}
/** The same changes as they are known now. */
const asKnown = (qc: QueryClient, of: OnScreen["of"]): readonly AiProposalPreview[] =>
  of.flatMap(({ answer, changes }) => changes.map((c) => qc.getQueryData<AiProposalPreview[]>(changesKey(answer))?.find((one) => one.proposal.id === c.proposal.id) ?? c));

const isOpen = (c: AiProposalPreview) => c.proposal.status === "open";
const isMade = (c: AiProposalPreview) => c.proposal.status === "applied" && !isBack(c.proposal);

/** What came of it. */
export interface ByWord {
  /** What is to be said, sentence by sentence. */
  said: string[];
  /** Something stayed open, or couldn't be made: the sentences say why. */
  stays: boolean;
  /** One of these changes can be taken back. */
  undo: boolean;
  /** What still waits under earlier answers, and whether to apply that as well: said last, as one more word is about these. */
  more?: string[];
}

/**
 * What waits further up and was last told of, with the answer that was the newest then: the next word is about these. `ever`: all that the person
 * was told of so, by their ids. What they leave alone isn't named after each word.
 */
const TOLD = new WeakMap<QueryClient, { newest: string; of: OnScreen["of"]; ever: Set<string> }>();
/** Those of them that are still open, where nothing newer came since. */
function toldAbove(qc: QueryClient, shown: OnScreen): OnScreen | null {
  const told = TOLD.get(qc);
  if (told?.newest !== shown.answer) return null;
  const of = told.of.map((one) => ({ answer: one.answer, changes: asKnown(qc, [one]).filter(isOpen) })).filter(({ changes }) => changes.length);
  return of.length ? { ...shown, of, changes: of.flatMap(({ changes }) => changes) } : null;
}

/** Why a change takes a press, in few words. */
const WHY: Record<AiPressReason, MessageKey> = {
  outside: "ai.voice.why.outside",
  untrusted: "ai.voice.why.untrusted",
  replaces: "ai.voice.why.replaces",
  shared: "ai.waits.shared",
  others: "ai.waits.others",
  trash: "ai.waits.trash",
  template: "ai.waits.template",
  there: "ai.waits.there",
  problem: "ai.voice.why.changed",
};

/** The sentences for what became of the changes that were `asked` for, `now` being all of the answer. `counted`: others wait, so that "done" alone would be too much. */
function outcome(asked: ReadonlySet<string>, now: readonly AiProposalPreview[], left: readonly AiChangeLeft[], language?: Locale, counted = false): ByWord {
  const say = (key: MessageKey, params?: Record<string, string | number>) => (language ? tIn(language, key, params) : t(key, params));
  const those = now.filter((c) => asked.has(c.proposal.id));
  const done = those.filter(isMade).length;
  const cant = those.filter((c) => c.proposal.status === "failed" || (isOpen(c) && c.problem)).length;
  const waits = left.filter((one) => those.some((c) => c.proposal.id === one.id && !c.problem));
  const why = [...new Set(waits.map(({ press }) => say(press?.[0] ? WHY[press[0]] : "ai.voice.why.changed")))];
  const stays = waits.length > 0 || cant > 0;
  return {
    said: [
      ...(done ? [stays || counted ? say("ai.voice.applied", { count: done }) : say("ai.voice.made")] : []),
      ...(waits.length ? [say("ai.voice.byHand", { count: waits.length, why: why.join(" ") })] : []),
      ...(cant ? [say("ai.voice.notMade")] : []),
    ],
    stays,
    undo: those.some((c) => isMade(c) && c.proposal.undo === "ready"),
  };
}

/**
 * Applies what of these changes a word is enough for, as they were on the screen when it was said. One whose tick the person took away stays
 * as it is. Null where nothing waits, unless all is made and the answer asks nothing: a "confirm" is about what it asks then, and nobody is
 * told that this is done. `language`: of the sentences, when that isn't the interface's. `agreed`: the app has asked itself, and it is a yes
 * to that. `aloud`: who hears of what waits further up is asked whether to go on with it.
 */
export function applyByWord(qc: QueryClient, newest: OnScreen | null, { language, agreed = false, aloud = false }: { language?: Locale; agreed?: boolean; aloud?: boolean } = {}): Promise<ByWord> | null {
  if (!newest) return null;
  const shown = newest.changes.some(isOpen) ? newest : (toldAbove(qc, newest) ?? newest);
  const { changes } = shown;
  const open = changes.filter(isOpen);
  if (!open.length && (!changes.every(isMade) || (shown.asks && !agreed))) return null;
  const asked = shown.of.flatMap(({ answer, changes }) => {
    const those = changes.filter((c) => isOpen(c) && !isUnticked(qc, answer, c));
    return those.length ? [{ answer, those }] : [];
  });
  const say = (key: MessageKey, params?: Record<string, string | number>) => (language ? tIn(language, key, params) : t(key, params));
  if (!open.length && !newest.above.length) return Promise.resolve({ said: [say("ai.voice.made")], stays: false, undo: false });
  // All of it is made: what the word is for waits further up.
  if (!open.length) asked.push(...shown.of.slice(0, 1).map(({ answer, changes }) => ({ answer, those: [...changes] })));
  if (!asked.length) return Promise.resolve({ said: [say("ai.voice.waits", { count: open.length })], stays: true, undo: false });
  const apply = async (): Promise<ByWord> => {
    const all: AiProposalPreview[] = [];
    const stay: AiChangeLeft[] = [];
    const above: { answer: string; change: string }[] = [];
    for (const { answer, those } of asked) {
      const { put, refresh } = newState(qc, answer);
      try {
        const { changes: now, left, above: waits = [] } = await aiRunsApi.applySome(answer, those, true);
        qc.setQueryData(changesKey(answer), now);
        put(now.map((c) => c.proposal));
        // As at a press: what has changed since is looked at once more.
        untickLeft(qc, answer, now, left.filter((one) => !one.press));
        all.push(...now);
        stay.push(...left);
        above.push(...waits);
      } finally {
        void refresh();
      }
    }
    const ids = new Set(asked.flatMap(({ those }) => those.map((c) => c.proposal.id)));
    const { ever = new Set<string>() } = TOLD.get(qc) ?? {};
    const waits = above.filter(({ change }) => !ids.has(change));
    if (open.length && waits.every(({ change }) => ever.has(change))) return outcome(ids, all, stay, language);
    const of = newest.above.map(({ answer, changes }) => ({ answer, changes: changes.filter((c) => waits.some(({ change }) => change === c.proposal.id)) })).filter(({ changes }) => changes.length);
    const those = of.flatMap(({ changes }) => changes);
    if (!those.length) return open.length ? outcome(ids, all, stay, language) : { said: [say("ai.voice.made")], stays: false, undo: false };
    for (const c of those) ever.add(c.proposal.id);
    TOLD.set(qc, { newest: newest.answer, of, ever });
    const more = [say("ai.voice.left", { count: those.length }), ...(aloud && those.some((c) => c.byWord) ? [say("ai.voice.shallI")] : [])];
    return open.length ? { ...outcome(ids, all, stay, language, true), more } : { said: [], stays: true, undo: false, more };
  };
  return apply().catch((e: unknown) => ({ said: [e instanceof ApiError ? e.message : say("ai.voice.notMade")], stays: true, undo: false }));
}

/** The newest answer with its changes as they stand, and what is open further up. */
const standing = (qc: QueryClient, { answer, of, above }: OnScreen): string =>
  [answer, ...asKnown(qc, of).map((c) => c.proposal.status), ...asKnown(qc, above).filter(isOpen).map((c) => c.proposal.id)].join();

/** For the text field of the chat: whether what is typed applies what waits in the newest answer, and what stayed open then. */
export function useByWord(messages: readonly Message[]) {
  const qc = useQueryClient();
  const shown = useOnScreen(messages);
  const [told, setTold] = useState<{ of: string; text: string } | null>(null);
  /** The changes as they stand: what was said of them holds until one of them is decided, or another answer comes. */
  const now = shown && standing(qc, shown);
  return {
    /** Whether these words do, so that no question is asked. */
    takes: (words: string): boolean => applyWords(words) && !!shown && (shown.changes.some(isOpen) || !!toldAbove(qc, shown)),
    apply: async (): Promise<void> => {
      const { said, stays, more = [] } = (await applyByWord(qc, shown)) ?? { said: [], stays: false };
      // Cards further up are out of sight: nobody sees that they are done.
      const here = messages.at(-1)?.answer;
      const above = !shown?.changes.some(isOpen) || shown.of.some(({ answer, changes }) => answer !== here && changes.some(isOpen));
      setTold(shown && (stays || above || more.length > 0) ? { of: standing(qc, shown), text: [...said, ...more].join(" ") } : null);
    },
    /** To be shown beside the field: what stayed open and why, or that all is done where that is out of sight. */
    note: told && told.of === now ? told.text : null,
  };
}
