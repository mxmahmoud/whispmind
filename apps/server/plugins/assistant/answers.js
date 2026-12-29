// "assistant" plugin: the answers being written. Leaving one and stopping it are two things. An answer whose question says
// that its browser knows this (`stays`) goes on when the connection closes (the app put away, the phone locked): the server
// reads it to its end and keeps it as it would have been, and the browser finds it by its question or in its conversation.
// Stop is a request of its own (POST /stop), by the id of the question or for a whole conversation.
import { AsyncResource } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { lastingMap } from "./chats.js";

/** Answers that go on without a reader: of one person, and of everybody (each is a request to the service, and its texts in memory). */
export const AWAY_PER_PERSON = 2;
export const AWAY_ALL = 8;
/** Whoever looked for the answer this long before its end is waiting for it: no notice is sent (ms). */
export const LOOKED_WITHIN = 12_000;
/** How long a Stop holds that came before its question (ms), and how many such are remembered. */
const AHEAD_FOR = 60_000;
const MOST_AHEAD = 1000;

/**
 * The answers being written, everybody's, also those that the plugin began before its settings were saved.
 *
 * `begin({ userId, askId, chatId, stays })` counts one in, until its `end()`: every way it may end calls that. `halt` ends
 * the work for it; until it has a stream (`streams(source)`, see `lasting`), that is the request to the service.
 */
export function createAnswers(whispmind) {
  const all = lastingMap(whispmind, "answers");
  /** Questions that were stopped before anything was written for them: a question may be overtaken by its Stop. By their key, when that was. */
  const ahead = new Map();
  const theirs = (userId, { askId = null, chatId = null }) =>
    [...all.values()].filter((one) => one.userId === userId && ((askId !== null && one.askId === askId) || (chatId !== null && one.chatId === chatId)));

  function begin({ userId, askId = null, chatId = null, stays = false }) {
    const key = `${userId} ${askId ?? randomUUID()}`;
    const halt = new AbortController();
    let source = null;
    const one = {
      userId,
      askId,
      chatId,
      stays,
      halt,
      /** Whether it was stopped, by the person; when its reader left, and when somebody looked for it last (ms, 0: never). */
      stopped: false,
      away: 0,
      looked: 0,
      streams: (stream) => (source = stream),
      stop() {
        if (one.stopped) return false;
        one.stopped = true;
        if (source) source.stop();
        else halt.abort();
        return true;
      },
      /** Its reader has left: whether it goes on without them. Not when too many do already: it ends with its reader then. */
      goesOn() {
        if (!one.stays || one.stopped) return false;
        if (one.away) return true;
        const away = [...all.values()].filter((other) => other.away);
        if (away.length >= AWAY_ALL || away.filter((other) => other.userId === userId).length >= AWAY_PER_PERSON) return false;
        one.away = Date.now();
        return true;
      },
      /** Whether nobody saw it come: its reader left, and hasn't looked for it since, or not lately. */
      unseen: () => !!one.away && !one.stopped && Date.now() - one.looked > LOOKED_WITHIN,
      end() {
        if (all.get(key) === one) all.delete(key);
      },
    };
    all.set(key, one);
    if (ahead.has(key)) {
      if (Date.now() - ahead.get(key) < AHEAD_FOR) one.stop();
      ahead.delete(key);
    }
    return one;
  }

  return {
    begin,
    /** Stops the answers of a person to this question, or in this conversation; how many were being written. */
    stop: (userId, which) => theirs(userId, which).filter((one) => one.stop()).length,
    /** Keeps in mind that a question is stopped of which nothing is written yet: it is then as soon as it comes. */
    stopAhead(userId, askId) {
      const now = Date.now();
      for (const [key, at] of ahead) if (now - at >= AHEAD_FOR || ahead.size >= MOST_AHEAD) ahead.delete(key);
      const key = `${userId} ${askId}`;
      if (!all.has(key)) ahead.set(key, now);
    },
    /** Stops those of a person that would go on without them, as nothing would be kept of them: in a conversation that is deleted, or in all (null). */
    drop(userId, chatId = null) {
      for (const one of all.values()) if (one.stays && one.userId === userId && one.chatId && (chatId === null || one.chatId === chatId)) one.stop();
    },
    /** Somebody looks for what became of an answer: they needn't be told of it. */
    look(userId, which) {
      for (const one of theirs(userId, which)) one.looked = Date.now();
    },
  };
}

/**
 * What to tell a person of an answer that came while they were away, by what is true at that moment: { kind, count } for
 * `whispmind.ai.tellAnswer`. `consent`: it stopped with a question to them; `error`: it failed; `changes`: its changes as they are now
 * (whispmind.ai.changes), of which `count` wait.
 *
 * What was made is told by what can be taken back, not by "applied": a change that was so already is applied, too, and wrote nothing,
 * and one that was refused after some of its rows has written those.
 */
export function newsOf({ consent = null, error = null, changes = [] }) {
  const some = (test) => changes.some(({ proposal }) => test(proposal));
  const count = changes.filter(({ proposal }) => proposal.status === "open").length;
  if (consent) return { kind: "asks", count };
  if (error) return { kind: "failed", count };
  // One made again after an undo is there as well, but can't be undone once more.
  const made = some(({ undo }) => undo === "ready" || undo === "redone");
  if (made && (count > 0 || some(({ status }) => status === "failed"))) return { kind: "part", count };
  if (count > 0) return { kind: "suggestions", count };
  return { kind: some(({ undo }) => undo === "ready") ? "changed" : "done", count };
}

/**
 * The stream of an answer that may go on without its reader: when they leave and `goesOn()` says so, the rest of it is read
 * here, to its end, and else it ends with them. `stop()` ends it in both cases, in the way that leaving does. Nothing of it is
 * held for a second reader: what keeps it (see `recorded` in server.js) is inside `source`.
 */
export function lasting(source, goesOn = () => false) {
  const inner = source[Symbol.asyncIterator]();
  let over = false;
  let alone = false;
  // The request is over by then: it is read on as what was asked for there, in the language of the person.
  const readOn = AsyncResource.bind(async () => {
    try {
      while (!(await inner.next()).done);
    } catch {
      // What became of it is told by the source.
    }
  });
  const left = (value, leave) => {
    if (alone) return { done: true, value };
    if (over || !goesOn()) {
      over = true;
      return leave();
    }
    alone = true;
    void readOn();
    return { done: true, value };
  };
  return {
    [Symbol.asyncIterator]() {
      return this;
    },
    async next() {
      if (alone) return { done: true, value: undefined };
      try {
        const step = await inner.next();
        if (step.done) over = true;
        return step;
      } catch (e) {
        over = true;
        throw e;
      }
    },
    return: async (value) => left(value, () => inner.return?.(value) ?? { done: true, value }),
    throw: async (error) =>
      left(undefined, () => {
        if (inner.throw) return inner.throw(error);
        throw error;
      }),
    stop() {
      over = true;
      void Promise.resolve(inner.return?.()).catch(() => {});
    },
  };
}
