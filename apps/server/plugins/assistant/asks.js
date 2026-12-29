// "assistant" plugin: a question is worked once. The browser gives each question an id of its own (`askId`). When the connection breaks, it
// asks what became of the question by that id, or sends it once more: it then gets the state or the answer of the first time, and neither
// is the model asked twice nor anything changed twice. That holds after the server was started anew, too: what is known of a question is a
// record of its author's for two days (whispmind.records, kind "ask"), without the question and without the answer, which only a
// conversation that is kept holds. The text of an answer in one that isn't stays in memory for an hour.

import { activityKept, answerData, lastingSet, someMade } from "./chats.js";

const ID = /^[A-Za-z0-9-]{8,64}$/;
const DAY = 86_400_000;
/** How long what became of a question is known, and the text of an answer that no conversation keeps. */
const KEPT_FOR = 2 * DAY;
const TEXT_FOR = 3_600_000;
/** Answers held in memory at most, and characters of all of them: a small server has little of it. */
const MAX_TEXTS = 100;
const MAX_CHARACTERS = 2_000_000;

const TEXTS = {
  en: { writing: "This question is still being answered. Wait a moment.", unknown: "This question didn't reach the server." },
  fr: { writing: "La réponse à cette question est encore en cours. Patientez un instant.", unknown: "Cette question n'est pas arrivée au serveur." },
  de: { writing: "Diese Frage wird noch beantwortet. Warte einen Moment.", unknown: "Diese Frage ist nicht beim Server angekommen." },
  es: { writing: "Todavía se está respondiendo a esta pregunta. Espera un momento.", unknown: "Esta pregunta no ha llegado al servidor." },
  it: { writing: "La risposta a questa domanda è ancora in corso. Attendi un momento.", unknown: "Questa domanda non è arrivata al server." },
  tr: { writing: "Bu soru hâlâ yanıtlanıyor. Biraz bekleyin.", unknown: "Bu soru sunucuya ulaşmadı." },
  ar: { writing: "لا تزال الإجابة عن هذا السؤال جارية. انتظر قليلًا.", unknown: "لم يصل هذا السؤال إلى الخادم." },
};

/**
 * The questions with an id. `once(user, body, work)` answers one: `work(ask)` does the work, and says with `ask.end(…)` what came of it (never
 * called: it was refused before it began). Without an id, `ask` is null. `find(userId, id)`: what became of one, for the browser. `marks`: those of
 * a streamed answer, and `storedAnswer`, which reads one (server.js).
 *
 * An answer may go on with the answer to an earlier question, which had stopped to ask the person something: what it changes is then kept
 * under the id of that one. `ask.goesOn(of)` notes that id, and `ask.of` is the one noted when the same question came before and nothing came
 * of it: sent once more, it goes on with the same answer. So does a question whose answer had changed something and then
 * failed, with its own. A question that is refused before it is worked is known as it was before. `ask.keeps(questionId)` notes
 * the message that the conversation has of the question.
 */
export function createAsks(whispmind, chats, { SOURCES_MARK, EVENT_MARK, ERROR_MARK, storedAnswer }) {
  const { records, ai } = whispmind;
  const fail = (status, code, key) => new whispmind.HttpError(status, code, (TEXTS[whispmind.locale()] ?? TEXTS.en)[key]);
  const keyOf = (userId, id) => `${userId} ${id}`;
  /** Those being answered now, also by the plugin as it was before its settings were saved. */
  const live = lastingSet(whispmind, "asks");
  /** Answers of conversations that aren't kept: { raw, message, at }. */
  const texts = new Map();
  const held = () => [...texts.values()].reduce((n, { raw }) => n + raw.length, 0);
  const forget = (now = Date.now()) => {
    for (const [key, { at }] of texts) if (now - at > TEXT_FOR || texts.size > MAX_TEXTS || held() > MAX_CHARACTERS) texts.delete(key);
  };
  const put = (userId, id, data) => {
    try {
      records.put(userId, "ask", id, data, { parent: data.chatId ?? null });
    } catch (e) {
      // No room left: the question is answered all the same.
      whispmind.log.warn(`question not noted: ${e instanceof Error ? e.message : e}`);
    }
  };

  /**
   * What is known of a question: { state, chatId, messageId?, questionId?, runId?, answer?, turned?, of?, had?, failed?, paused? };
   * null for nothing. `had`: something was changed under `of` before this one went on with it; `failed`: it was, and the answer
   * then failed; `cut`: the server was stopped in the middle of it. `answer` with the state "nothing" is of before, too.
   */
  function known(userId, id) {
    if (typeof id !== "string" || !ID.test(id)) return null;
    if (live.has(keyOf(userId, id))) return { state: "writing", chatId: null, ...records.get(userId, "ask", id)?.data };
    const data = records.get(userId, "ask", id)?.data;
    if (!data) return null;
    if (data.state === "writing") {
      // The server stopped in the middle of it: what was changed by then is there, under this id or that of the answer it went on
      // with, and else nothing was. What was changed before it began is none of its work. The conversation keeps that it was cut off.
      const answer = ai.asked(userId, data.of ?? id);
      const did = !!answer && !data.had;
      const left = { answerOf: data.of ?? id, ...(answer ? { answer, note: ai.noteOf(userId, answer) } : {}) };
      const messageId = data.chatId ? chats.keepLost(userId, data.chatId, left, { ...data, did }) : null;
      const now = { ...data, state: did ? "done" : "nothing", cut: true, ...(answer ? { answer } : {}), ...(messageId ? { messageId } : {}) };
      put(userId, id, now);
      return now;
    }
    // The text is gone, and nothing was changed: it can be asked again.
    if (data.state === "done" && !data.messageId && !data.answer && !data.turned && !texts.has(keyOf(userId, id))) return { ...data, state: "nothing" };
    return data;
  }

  /** The answer as the conversation gives it; null when there is none (any more). */
  function messageOf(userId, id, data) {
    if (data.messageId && data.chatId) return chats.message(userId, data.chatId, data.messageId);
    const { message } = texts.get(keyOf(userId, id)) ?? {};
    if (message || !data.answer) return message ?? null;
    // Only what it changed is left of it, and what the core keeps with that: how many changes were left out.
    const note = ai.noteOf(userId, data.answer);
    return { role: "assistant", content: "", at: data.at, way: "quick", answer: data.answer, ...(note ? { note } : {}), answerOf: data.of ?? id };
  }

  /**
   * The same answer once more: as it was streamed, with its changes as they are now. `loop`: to a chat that shows what an
   * answer looks up, which is told so in the head (`v`), and given what this one looked up as it was kept (`activity`, and
   * `ms`, how long it took): also as the events it reads, each lookup with its result, and the `timing` that says that the
   * text is the one that is kept. A lookup that was stopped has no result here either. An answer that stopped to ask the
   * person something asks it again (`consent`) for as long as it waits.
   */
  function* answerAgain(userId, id, data, loop = false) {
    const text = texts.get(keyOf(userId, id));
    const m = messageOf(userId, id, data) ?? {};
    if (text && m.way !== "quick") return void (yield text.raw);
    const chat = data.chatId ? chats.head(userId, data.chatId) : null;
    const quick = m.way === "quick";
    const activity = loop && quick ? activityKept(m.activity) : [];
    const ms = Number.isFinite(m.ms) && m.ms >= 0 ? m.ms : 0;
    // A chat that doesn't follow answers links every source as a page of the person's: it is told of those only.
    const sources = (Array.isArray(m.sources) ? m.sources : []).filter((source) => (loop && quick) || typeof source?.id === "string" || source?.gone);
    const head = {
      ...(m.way ? { way: m.way } : {}),
      ...(loop && quick ? { v: 2 } : {}),
      ...(chat ? { chat } : {}),
      sources,
      help: m.help ?? [],
      askId: id,
      again: true,
      ...(activity.length ? { activity, ms } : {}),
    };
    yield `${SOURCES_MARK}${JSON.stringify(head)}\n`;
    const event = (one) => `${EVENT_MARK}${JSON.stringify(one)}\n`;
    for (const { ok, shown, code, ...row } of activity) {
      if (row.kind === "note") yield event({ type: "tools", calls: [], note: row.label });
      else {
        yield event({ type: "tools", calls: [row] });
        if (typeof ok === "boolean") yield event({ type: "tool", id: row.id, ok, ...(shown ? { shown } : {}), ...(code ? { code } : {}) });
      }
    }
    if (m.content) yield m.content;
    // The note under the changes was the server's own: it is said again as it was kept.
    const note = typeof m.note === "string" && m.note ? { note: m.note } : {};
    if (data.turned) yield event({ ...data.turned, changes: ai.changes(userId, data.turned.answer), ...note });
    if (m.answer) yield event({ type: "changes", answer: m.answer, changes: ai.changes(userId, m.answer), ...note });
    if (m.steps) yield event({ type: "steps" });
    if (m.asks) yield event({ type: "asks" });
    if (loop && quick && m.consent) yield event({ type: "consent", consent: m.consent });
    if (loop && quick) yield event({ type: "timing", ms });
    if (m.error) yield ERROR_MARK + m.error;
  }

  async function once(user, body, work) {
    const id = body?.askId;
    if (id === undefined || id === null) return work(null);
    if (typeof id !== "string" || !ID.test(id)) throw new whispmind.HttpError(400, "bad_ask_id", "The id of a question is 8 to 64 letters, digits and hyphens.");
    const before = known(user.id, id);
    if (before?.state === "writing") throw fail(409, "ask_writing", "writing");
    if (before?.state === "done" && !before.failed) {
      if (before.runId) return { chat: chats.head(user.id, before.chatId), runId: before.runId, messages: [before.questionId, before.messageId].map((one) => chats.message(user.id, before.chatId, one)) };
      return whispmind.stream(answerAgain(user.id, id, before, body.v === 2));
    }
    const key = keyOf(user.id, id);
    // Before anything is waited for: the same question sent twice at once finds it here.
    live.add(key);
    const textBefore = texts.get(key);
    texts.delete(key);
    const asked = { at: Date.now(), chatId: typeof body.chatId === "string" ? body.chatId.slice(0, 64) : null };
    let over = false;
    const writing = () => over || put(user.id, id, { ...asked, state: "writing" });
    const goesOn = (of) => {
      if (over || typeof of !== "string" || !ID.test(of)) return;
      asked.of = of;
      asked.had = !!ai.asked(user.id, of);
      writing();
    };
    const keeps = (questionId) => {
      asked.questionId = questionId;
      writing();
    };
    const of = typeof before?.of === "string" ? before.of : before?.failed ? id : null;
    if (of) goesOn(of);
    else writing();
    /**
     * `raw`, `stopped`: what was streamed, and whether it was broken off, and `left`, whether that was no Stop, but its reader who left; `said`: what is kept of that, where it is another than `storedAnswer`
     * reads (the text of a quick answer as it was checked); `kept`: what a quick answer says of itself; the ids of its messages, or its run.
     */
    const end = ({ raw = "", stopped = false, left = false, said = storedAnswer(raw, stopped), kept = {}, messageId = null, questionId = null, runId = null } = {}) => {
      if (over) return;
      over = true;
      try {
        // The conversation was deleted meanwhile: of the question and its answer nothing is kept either.
        if (asked.chatId && !messageId && !records.get(user.id, "chat", asked.chatId)) return void records.delete(user.id, "ask", id);
        const { turned } = kept;
        // What was changed before it began stands, whatever became of it, and is told of; by itself it is nothing that it did.
        const had = asked.had ? ai.asked(user.id, asked.of) : null;
        const note = had && !kept.answer ? ai.noteOf(user.id, had) : null;
        const changed = { ...(had && !turned ? { answer: had, ...(note ? { note } : {}) } : {}), ...kept };
        const broke = !!said.error || !!said.stopped;
        const did = !!runId || (!!kept.answer && !(had && broke && !said.content.trim())) || turned?.type === "undone" || turned?.type === "redone";
        // One that stopped to ask the person something is answered for now: the question is not worked anew under this id.
        const answered = !said.error && !said.stopped && (!!said.content.trim() || kept.steps || kept.asks || !!kept.consent);
        const data = { ...asked, state: did || answered ? "done" : "nothing", read: { outside: kept.outside !== false, ...(Array.isArray(kept.others) && kept.others.length ? { others: kept.others } : {}) } };
        if (left) data.left = true;
        if (messageId) data.messageId = messageId;
        else if (raw) {
          texts.set(key, { raw, at: Date.now(), message: answerData({ ...said, ...changed }) });
          forget();
        }
        // It changed something and failed then: asked again, it goes on from there.
        if (said.error && changed.answer && !turned && !runId) data.failed = true;
        // It stopped to ask the person something: under which id its question goes on, where the words of a search would have
        // gone, when it was asked, and which page was open then.
        const paused = kept.consent ? { paused: { of: kept.consent.of, host: kept.consent.host ?? null, at: asked.at, openPageId: kept.openPageId ?? null } } : {};
        put(user.id, id, { ...data, ...(questionId ? { questionId } : {}), ...(runId ? { runId } : {}), ...(changed.answer ? { answer: changed.answer } : {}), ...(turned ? { turned } : {}), ...paused });
        // The person's answer names the first question, whichever one asks now.
        const first = kept.consent?.of;
        if (first && first !== id) put(user.id, first, { at: asked.at, chatId: asked.chatId, state: "nothing", ...records.get(user.id, "ask", first)?.data, ...paused });
      } finally {
        live.delete(key);
      }
    };
    try {
      return await work({ id, end, goesOn, keeps, of });
    } catch (e) {
      // Refused before anything of it was kept: as if it had never come. What was known of it before still is.
      if (!over) {
        over = true;
        if (before) put(user.id, id, before);
        else records.delete(user.id, "ask", id);
        if (textBefore) texts.set(key, textBefore);
        live.delete(key);
      }
      throw e;
    }
  }

  /**
   * What became of a question, for its author: { state, chatId, message, changed, interrupted?, left? }: whether something that it, or the
   * answer it went on with, changed is there now (see someMade), whether the server was stopped before its answer was over, and whether the
   * answer ended because its reader left.
   */
  function find(userId, id) {
    const data = known(userId, id);
    if (!data) throw fail(404, "not_found", "unknown");
    // Nothing came of an answer to the card, and the card still waits: that is what there is to show.
    const waiting = data.state === "nothing" && !data.messageId && data.of && data.chatId ? chats.waiting(userId, data.chatId, data.of) : null;
    const message = data.state === "writing" ? null : (waiting ?? messageOf(userId, id, data));
    const answer = data.answer ?? message?.answer;
    return { state: data.state, chatId: data.chatId ?? null, message, changed: !!answer && someMade(ai.changes(userId, answer)), ...(data.cut && data.state !== "writing" ? { interrupted: true } : {}), ...(data.left ? { left: true } : {}) };
  }

  /** Whether what came of a question is known: it was worked, or came to nothing. */
  const isOver = (userId, id) => !["writing", undefined].includes(known(userId, id)?.state);

  /**
   * Whether the answer to a question stopped to ask the person something, by the id that the question goes on with: { host, at,
   * openPageId }, where the words of a search would have gone, when it was asked, and which page was open then; null when no such
   * answer is known. For a conversation that isn't kept, where nothing else
   * says that the assistant had asked.
   */
  function paused(userId, of) {
    const noted = typeof of === "string" && ID.test(of) ? records.get(userId, "ask", of)?.data?.paused : null;
    return noted?.of === of ? { host: noted.host ?? null, at: Number(noted.at) || 0, openPageId: noted.openPageId ?? null } : null;
  }

  /** What the answer to a question had read, for whispmind.ai.placed: { outside, others }; null when nothing is known of it. */
  const readBy = (userId, id) => (typeof id === "string" && ID.test(id) ? (records.get(userId, "ask", id)?.data?.read ?? null) : null);

  /**
   * Keeps what is left of an answer that the server was stopped in the middle of (see `known`), for a conversation that is looked at. One
   * that is being written, also by the plugin as it was before its settings were saved, is none.
   */
  function settle(userId, chatId) {
    for (const r of records.list(userId, "ask", { parent: chatId, limit: 1000 })) if (r.data?.state === "writing") known(userId, r.id);
  }

  /** Forgets old questions. An answer that was cut off and that nobody has looked for is kept in its conversation before. */
  function sweep(now = Date.now()) {
    forget(now);
    for (const userId of records.users()) {
      for (const r of records.list(userId, "ask", { limit: 1000 })) {
        if (now - r.updatedAt <= KEPT_FOR || live.has(keyOf(userId, r.id))) continue;
        if (r.data?.state === "writing") known(userId, r.id);
        records.delete(userId, "ask", r.id);
      }
    }
  }

  return { once, find, isOver, paused, readBy, settle, sweep };
}
