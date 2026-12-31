/**
 * Which message of the conversation answers what was said last. When the chat takes the words as a question it adds the
 * question and an answer with an id of its own (`askId`). When it takes them as the yes or no to an answer that stopped to
 * ask whether it may look something up on the web, it adds nothing: that answer goes on in the place where it stopped. So
 * the answer is known by its id, and not by where it stands in the list.
 */

/** What is read of a message to follow it. */
export interface Followed {
  role: "user" | "assistant";
  content: string;
  /** Of an answer: the id of the question it answers, given by the chat that asked. */
  askId?: string;
  /** The question whose answer this one goes on with, asked again under an id of its own as that one had changed something. */
  answerOf?: string;
  pending?: boolean;
  error?: string | null;
  /** It stopped to ask whether it may look something up on the web, and waits for a yes or a no. */
  consent?: unknown;
}

/** Where an answer is: its id, if it has one, and its place in the list. */
interface Place {
  id: string | null;
  at: number;
}

const answers = (m: Followed | undefined): boolean => m?.role === "assistant";
/** An answer that no longer waits to be allowed something, and is written again or holds something. */
const goesOn = (m: Followed | undefined): boolean => !!m && answers(m) && !m.consent && (!!m.pending || !!m.content.trim() || !!m.error);

/**
 * The answer at a place: the newest one with its id, else the one that stands there. One that was given another id to go on
 * with is found so; a message that never had an id is only taken for one that had none either.
 */
function at<M extends Followed>(messages: M[], place: Place): M | undefined {
  if (place.id) for (let i = messages.length - 1; i >= 0; i--) if (answers(messages[i]) && messages[i]!.askId === place.id) return messages[i];
  const there = messages[place.at];
  return there && answers(there) && (!place.id || !!there.askId) ? there : undefined;
}

export function createFollower<M extends Followed>() {
  /** Whether anything was said yet. */
  let said = false;
  /** When the words were handed over: the ids of the answers there were, and how many messages. */
  let known = new Set<string>();
  let from = 0;
  /** The answer that waited for a yes or a no then. */
  let paused: Place | null = null;
  /** The answer found. */
  let found: Place | null = null;
  /** Whether it waited for a yes or a no when it was last looked at, and whether it had failed. */
  let waited = false;
  let failed = false;
  /** How often an answer was seen to go on after it had waited. */
  let part = 0;
  /** The newest answer of the conversation, if it waited for a yes or a no when it was last looked at, whoever had asked. */
  let open: Place | null = null;

  const newest = (messages: M[]): number => {
    let last = messages.length - 1;
    while (last >= 0 && !answers(messages[last])) last--;
    return last;
  };
  const waitingIn = (messages: M[]): Place | null => {
    const last = newest(messages);
    return messages[last]?.consent ? { id: messages[last]!.askId ?? null, at: last } : null;
  };
  /**
   * The newest answer, if it waited and is written again now, and is none that is followed already: its card was pressed.
   * An answer that is left for another question stands before that one, and doesn't go on.
   */
  function pressed(messages: M[]): Place | null {
    const last = newest(messages);
    const m = messages[last];
    const it = open && at(messages, open) === m && m?.pending && goesOn(m) ? { id: m.askId ?? null, at: last } : null;
    open = waitingIn(messages);
    return it && !(found && at(messages, found) === m) ? it : null;
  }

  return {
    /** To be called when words are handed to the conversation, with the messages as they are then. */
    asked(messages: M[]) {
      said = true;
      found = null;
      waited = failed = false;
      known = new Set(messages.flatMap((m) => (answers(m) && m.askId ? [m.askId] : [])));
      from = messages.length;
      paused = waitingIn(messages);
    },

    /**
     * The answer to what was said last, as the conversation has it now; null while there is none. `part` grows each time an
     * answer goes on after it had waited for a yes or a no, or is written anew after it had failed: what it says then is another text, to be read from its beginning.
     * An answer to a typed question is followed too, from when its card is pressed.
     */
    of(messages: M[]): { message: M; part: number } | null {
      if (!found && said) {
        // An answer whose id was not there before: the words were a question.
        const fresh = messages.find((m) => answers(m) && !!m.askId && !known.has(m.askId));
        // The words were the yes or the no: the answer that waited goes on where it is.
        const waiting = !fresh && paused ? at(messages, paused) : undefined;
        const again = goesOn(waiting) ? waiting : undefined;
        // Else an answer without an id, added after the words.
        const now = fresh ?? again ?? messages.slice(from).find((m) => answers(m));
        if (now) {
          const place = messages.lastIndexOf(now);
          found = { id: now.askId ?? null, at: place };
          // Also when the answer that goes on was given another id for it: it stands where the one that waited stood.
          if (again || (fresh && paused?.at === place)) part++;
        }
      }
      const on = pressed(messages);
      if (on) {
        found = on;
        waited = failed = false;
        part++;
      }
      if (!found) return null;
      let message = at(messages, found);
      if (!message) return null;
      // Asked again after it had failed and changed something, the question has an answer of its own below.
      const last = messages[newest(messages)]!;
      if (message.error && !message.pending && last !== message && last.pending && last.answerOf && last.answerOf === (message.answerOf ?? message.askId)) {
        found = { id: last.askId ?? null, at: newest(messages) };
        message = last;
        waited = false;
        failed = true;
      }
      const waits = !!message.consent;
      // The question was asked again after it had failed: it is written anew in its place.
      if ((waited && !waits && goesOn(message)) || (failed && message.pending)) part++;
      waited = waits;
      failed = !message.pending && !!message.error;
      return { message, part };
    },
  };
}
