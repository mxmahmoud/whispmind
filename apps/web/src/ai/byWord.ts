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
  /** It has none, and says that these of earlier answers wait: by the id of their answer, and their own. */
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
}

/** Those of the newest message, as the cards show them now; null when it is no answer, is still written, or changes nothing. */
export function useOnScreen(messages: readonly Message[]): OnScreen | null {
  const m = messages.at(-1);
  const isOver = m?.role === "assistant" && !m.pending;
  const spoken = (isOver && !m.answer && m.speaksOf) || [];
  const answers = isOver && m.answer ? [m.answer] : [...new Set(spoken.map((one) => one.answer))];
  // The cards read them, and this only looks at what they have.
  const read = useQueries({ queries: answers.map((answer) => ({ queryKey: changesKey(answer), queryFn: () => aiRunsApi.changes(answer), enabled: false })) });
  const of = answers.flatMap((answer, i) => {
    const all = read[i]?.data ?? messages.find((one) => one.answer === answer)?.changes ?? [];
    const changes = spoken.length ? all.filter((c) => spoken.some((one) => one.change === c.proposal.id)) : all;
    return changes.length ? [{ answer, changes }] : [];
  });
  return of.length ? { answer: spoken.length ? `above ${answers.join()}` : answers[0]!, changes: of.flatMap(({ changes }) => changes), of, asks: /[?؟]/.test(m!.content ?? "") } : null;
}
/** The same changes as they are known now. */
const asKnown = (qc: QueryClient, { of }: OnScreen): readonly AiProposalPreview[] =>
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

/** The sentences for what became of the changes that were `asked` for, `now` being all of the answer. */
function outcome(asked: ReadonlySet<string>, now: readonly AiProposalPreview[], left: readonly AiChangeLeft[], language?: Locale): ByWord {
  const say = (key: MessageKey, params?: Record<string, string | number>) => (language ? tIn(language, key, params) : t(key, params));
  const those = now.filter((c) => asked.has(c.proposal.id));
  const done = those.filter(isMade).length;
  const cant = those.filter((c) => c.proposal.status === "failed" || (isOpen(c) && c.problem)).length;
  const waits = left.filter((one) => those.some((c) => c.proposal.id === one.id && !c.problem));
  const why = [...new Set(waits.map(({ press }) => say(press?.[0] ? WHY[press[0]] : "ai.voice.why.changed")))];
  const stays = waits.length > 0 || cant > 0;
  return {
    said: [
      ...(done ? [stays ? say("ai.voice.applied", { count: done }) : say("ai.voice.made")] : []),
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
 * to that.
 */
export function applyByWord(qc: QueryClient, shown: OnScreen | null, { language, agreed = false }: { language?: Locale; agreed?: boolean } = {}): Promise<ByWord> | null {
  if (!shown) return null;
  const { changes } = shown;
  const open = changes.filter(isOpen);
  if (!open.length && (!changes.every(isMade) || (shown.asks && !agreed))) return null;
  const asked = shown.of.flatMap(({ answer, changes }) => {
    const those = changes.filter((c) => isOpen(c) && !isUnticked(qc, answer, c));
    return those.length ? [{ answer, those }] : [];
  });
  const say = (key: MessageKey, params?: Record<string, string | number>) => (language ? tIn(language, key, params) : t(key, params));
  if (!open.length) return Promise.resolve({ said: [say("ai.voice.made")], stays: false, undo: false });
  if (!asked.length) return Promise.resolve({ said: [say("ai.voice.waits", { count: open.length })], stays: true, undo: false });
  const apply = async (): Promise<ByWord> => {
    const all: AiProposalPreview[] = [];
    const stay: AiChangeLeft[] = [];
    for (const { answer, those } of asked) {
      const { put, refresh } = newState(qc, answer);
      try {
        const { changes: now, left } = await aiRunsApi.applySome(answer, those, true);
        qc.setQueryData(changesKey(answer), now);
        put(now.map((c) => c.proposal));
        // As at a press: what has changed since is looked at once more.
        untickLeft(qc, answer, now, left.filter((one) => !one.press));
        all.push(...now);
        stay.push(...left);
      } finally {
        void refresh();
      }
    }
    return outcome(new Set(asked.flatMap(({ those }) => those.map((c) => c.proposal.id))), all, stay, language);
  };
  return apply().catch((e: unknown) => ({ said: [e instanceof ApiError ? e.message : say("ai.voice.notMade")], stays: true, undo: false }));
}

/** An answer with its changes, as they stand. */
const standing = (answer: string, changes: readonly AiProposalPreview[]): string => [answer, ...changes.map((c) => c.proposal.status)].join();

/** For the text field of the chat: whether what is typed applies what waits in the newest answer, and what stayed open then. */
export function useByWord(messages: readonly Message[]) {
  const qc = useQueryClient();
  const shown = useOnScreen(messages);
  const [told, setTold] = useState<{ of: string; text: string } | null>(null);
  /** The changes as they stand: what was said of them holds until one of them is decided, or another answer comes. */
  const now = shown && standing(shown.answer, shown.changes);
  return {
    /** Whether these words do, so that no question is asked. */
    takes: (words: string): boolean => applyWords(words) && !!shown?.changes.some(isOpen),
    apply: async (): Promise<void> => {
      const { said, stays } = (await applyByWord(qc, shown)) ?? { said: [], stays: false };
      // Its cards stand further up, where nobody sees that they are done.
      const above = !messages.at(-1)?.answer;
      setTold(shown && (stays || above) ? { of: standing(shown.answer, asKnown(qc, shown)), text: said.join(" ") } : null);
    },
    /** To be shown beside the field: what stayed open and why, or that all is done where that is out of sight. */
    note: told && told.of === now ? told.text : null,
  };
}
