// "assistant" plugin: the conversations people keep with the assistant, on the server, in records of their own
// (whispmind.records): a head for each conversation (kind "chat": what it is about, its title and effort) and one
// record for each message under it (kind "msg"). Only their author reads them. A conversation about a page is hidden
// while its author may not read the page (in the trash, no longer shared with them), comes back with it, and is deleted
// once the page is deleted for good. An answer worked out in steps (an AI run) is kept as the run's id alone: the run
// holds the text, and is deleted with its conversation.
import { randomUUID } from "node:crypto";

/** Conversations one person may keep, and messages in one of them (questions and answers). */
export const MAX_CHATS = 500;
export const MAX_CHAT_MESSAGES = 200;
/**
 * Room that must be left in the person's records before a model is asked (bytes): an answer that has been written is
 * never lost for want of room (an answer is 200,000 characters at most).
 */
export const ANSWER_ROOM = 1024 * 1024;
/** What a person may choose for a conversation (effort.js PRESETS), and what a conversation is about. */
export const CHAT_EFFORTS = ["default", "fast", "thorough", "max"];
export const CHAT_SCOPES = ["page", "all"];
/** Longest title made from a first question (characters), and longest title given. */
const TITLE_LENGTH = 80;
const TITLE_MAX = 200;
const DAY = 86_400_000;
/** The most days the administrator may keep conversations for (about ten years). */
const MAX_RETENTION = 3650;
/** How long a question of the assistant's can be answered: "tomorrow" is another day by then, and the person elsewhere. */
export const CONSENT_FOR = DAY / 2;
/** Ids as made here (UUIDs): anything else in an address is no conversation. */
const ID = /^[A-Za-z0-9-]{1,64}$/;

const TEXTS = {
  en: {
    off: "Conversations aren't kept on this server.",
    noChat: "This conversation doesn't exist, or you can no longer read its page.",
    noPage: "You can't read this page.",
    noAsk: "Questions on everything aren't turned on.",
    busy: "An answer is still being written in this conversation. Wait for it to end, or stop it.",
    full: "This conversation is full ({max} messages). Start a new conversation to go on.",
    storageFull: "Your saved conversations take up all the room allowed. Delete some of them to go on.",
    tooMany: "You have {max} conversations, the most allowed. Delete some to start a new one.",
    gone: "The assistant no longer waits for this answer.",
  },
  fr: {
    off: "Les conversations ne sont pas conservées sur ce serveur.",
    noChat: "Cette conversation n'existe pas, ou vous ne pouvez plus lire sa page.",
    noPage: "Vous ne pouvez pas lire cette page.",
    noAsk: "Les questions sur tout l'espace ne sont pas activées.",
    busy: "Une réponse est encore en cours d'écriture dans cette conversation. Attendez qu'elle se termine, ou arrêtez-la.",
    full: "Cette conversation est pleine ({max} messages). Commencez une nouvelle conversation pour continuer.",
    storageFull: "Vos conversations enregistrées occupent toute la place permise. Supprimez-en quelques-unes pour continuer.",
    tooMany: "Vous avez {max} conversations, le maximum permis. Supprimez-en pour en commencer une nouvelle.",
    gone: "L'assistant n'attend plus cette réponse.",
  },
  de: {
    off: "Chats werden auf diesem Server nicht gespeichert.",
    noChat: "Diesen Chat gibt es nicht, oder du kannst seine Seite nicht mehr lesen.",
    noPage: "Du kannst diese Seite nicht lesen.",
    noAsk: "Fragen zu allem sind nicht eingeschaltet.",
    busy: "In diesem Chat wird noch eine Antwort geschrieben. Warte, bis sie fertig ist, oder stoppe sie.",
    full: "Dieser Chat ist voll ({max} Nachrichten). Beginne einen neuen, um weiterzumachen.",
    storageFull: "Deine gespeicherten Chats belegen den ganzen erlaubten Platz. Lösche einige davon, um weiterzumachen.",
    tooMany: "Du hast {max} Chats, mehr sind nicht erlaubt. Lösche einige, um einen neuen zu beginnen.",
    gone: "Der Assistent wartet nicht mehr auf diese Antwort.",
  },
  es: {
    off: "Las conversaciones no se guardan en este servidor.",
    noChat: "Esta conversación no existe, o ya no puedes leer su página.",
    noPage: "No puedes leer esta página.",
    noAsk: "Las preguntas sobre todo no están activadas.",
    busy: "Todavía se está escribiendo una respuesta en esta conversación. Espera a que termine, o detenla.",
    full: "Esta conversación está llena ({max} mensajes). Empieza una conversación nueva para continuar.",
    storageFull: "Tus conversaciones guardadas ocupan todo el espacio permitido. Elimina algunas para continuar.",
    tooMany: "Tienes {max} conversaciones, el máximo permitido. Elimina algunas para empezar una nueva.",
    gone: "El asistente ya no espera esta respuesta.",
  },
  it: {
    off: "Le conversazioni non vengono conservate su questo server.",
    noChat: "Questa conversazione non esiste, o non puoi più leggere la sua pagina.",
    noPage: "Non puoi leggere questa pagina.",
    noAsk: "Le domande su tutto non sono attivate.",
    busy: "In questa conversazione si sta ancora scrivendo una risposta. Attendi che finisca, o fermala.",
    full: "Questa conversazione è piena ({max} messaggi). Inizia una nuova conversazione per continuare.",
    storageFull: "Le tue conversazioni salvate occupano tutto lo spazio consentito. Eliminane alcune per continuare.",
    tooMany: "Hai {max} conversazioni, il massimo consentito. Eliminane alcune per iniziarne una nuova.",
    gone: "L'assistente non aspetta più questa risposta.",
  },
  tr: {
    off: "Bu sunucuda sohbetler saklanmıyor.",
    noChat: "Bu sohbet yok veya sayfasını artık okuyamıyorsunuz.",
    noPage: "Bu sayfayı okuyamazsınız.",
    noAsk: "Her şeyle ilgili sorular açık değil.",
    busy: "Bu sohbette hâlâ bir yanıt yazılıyor. Bitmesini bekleyin veya durdurun.",
    full: "Bu sohbet doldu ({max} ileti). Devam etmek için yeni bir sohbet başlatın.",
    storageFull: "Kayıtlı sohbetleriniz izin verilen yerin tamamını dolduruyor. Devam etmek için bazılarını silin.",
    tooMany: "{max} sohbetiniz var, daha fazlasına izin verilmiyor. Yeni bir sohbet başlatmak için bazılarını silin.",
    gone: "Asistan artık bu yanıtı beklemiyor.",
  },
  ar: {
    off: "لا تُحفظ المحادثات على هذا الخادم.",
    noChat: "هذه المحادثة غير موجودة، أو لم يعد بإمكانك قراءة صفحتها.",
    noPage: "لا يمكنك قراءة هذه الصفحة.",
    noAsk: "الأسئلة عن كل شيء غير مفعّلة.",
    busy: "لا تزال إجابة قيد الكتابة في هذه المحادثة. انتظر حتى تنتهي، أو أوقفها.",
    full: "هذه المحادثة ممتلئة (الحد {max} رسالة). ابدأ محادثة جديدة للمتابعة.",
    storageFull: "تشغل محادثاتك المحفوظة كل المساحة المسموح بها. احذف بعضها للمتابعة.",
    tooMany: "بلغت الحد الأقصى لعدد المحادثات ({max}). احذف بعضها لتبدأ محادثة جديدة.",
    gone: "لم يعد المساعد ينتظر هذه الإجابة.",
  },
};

/** A conversation's title, from its first question: its first line, at most TITLE_LENGTH characters. */
export function chatTitle(question) {
  const line = String(question ?? "")
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .find(Boolean);
  if (!line) return "";
  if (line.length <= TITLE_LENGTH) return line;
  const cut = line.slice(0, TITLE_LENGTH - 1);
  // Not in the middle of a word, nor of a pair of UTF-16 units.
  const space = cut.lastIndexOf(" ");
  const kept = space > TITLE_LENGTH / 2 ? cut.slice(0, space) : cut.replace(/[\uD800-\uDBFF]$/, "");
  return `${kept}…`;
}

/**
 * What the model is given in place of an answer that stopped to ask the person whether it may look something up on the
 * web: it has no text, and the question it was about is still a part of the conversation.
 */
export const ASKED_WEB = "(The assistant asked whether it may look this up on the web.)";

/** What the model is given after the words of an answer that wrote changes and then failed or was stopped: they are there. */
export const BROKE_OFF = "(The changes for this were written. Then the answer broke off.)";
/** What the model is given in place of an answer that failed before a word of it came, after the words of one that failed later, and in place of one that only wrote changes. */
export const NO_ANSWER = "(No answer came to this.)";
export const CUT_OFF = "(Then the answer broke off.)";
export const NO_WORDS = "(It wrote changes, and no words.)";

/**
 * A set that outlasts the plugin's restart when its settings are saved: an answer that was being written by then goes on
 * being written, and is counted in it until it is over. One for each server (its data folder) and `name`.
 */
export const lastingSet = (whispmind, name) => lastingOne(whispmind, name, () => new Set());
/** A map that does (see `lastingSet`), under a name of its own. */
export const lastingMap = (whispmind, name) => lastingOne(whispmind, name, () => new Map());
function lastingOne(whispmind, name, make) {
  const all = (globalThis[Symbol.for("whispmind.assistant.sets")] ??= new Map());
  const key = `${whispmind.dataDir} ${name}`;
  if (!all.has(key)) all.set(key, make());
  return all.get(key);
}

/**
 * Whether something that an answer changed is there now, by its changes (whispmind.ai.changes): what can be taken back. One that waits
 * for a press has changed nothing, nor has one that was so already, which is applied all the same. The browser goes by the same (client.js).
 */
export const someMade = (changes) => changes.some(({ proposal }) => proposal.undo === "ready" || proposal.undo === "redone");

/** Whether an answer failed, or the server was stopped in the middle of it. */
const hasFailed = (answer) => !!answer.error || !!answer.cut;

/**
 * What a model is given of an answer: its text, with a word on what became of it where it failed (BROKE_OFF once it had changed something, else
 * CUT_OFF or NO_ANSWER), and that it stopped to ask, whether it still waits for the person (`consent`) or another question came first (`asked`).
 * Nothing of one that is empty for another reason, as the person stopped it.
 */
function saidBy(answer) {
  const text = typeof answer.content === "string" ? answer.content.trim() : "";
  const changed = typeof answer.answer === "string";
  if (changed && (hasFailed(answer) || (answer.stopped && !text))) return [text, BROKE_OFF].filter(Boolean).join("\n\n");
  if (hasFailed(answer)) return text ? `${text}\n\n${CUT_OFF}` : NO_ANSWER;
  if (typeof answer.content !== "string") return "";
  return text ? answer.content : answer.consent || answer.asked === "web" ? ASKED_WEB : changed ? NO_WORDS : "";
}

/**
 * The questions of a conversation that were answered, each with the message of its answer and what that says (see `turns`). One that no answer
 * came to is among them, for "try again" to mean something, but not once it was asked anew in the same words: later on, or now (`asked`).
 */
function answered(messages, asked = "") {
  const out = [];
  const isAsked = (content, from) => [...messages.slice(from), { role: "user", content: asked }].some((m) => m?.role === "user" && String(m.content ?? "").trim() === String(content ?? "").trim());
  for (let i = 0; i < messages.length; i++) {
    const question = messages[i];
    const answer = messages[i + 1];
    if (question?.role !== "user" || answer?.role !== "assistant") continue;
    const said = saidBy(answer);
    if (!said || (said === NO_ANSWER && isAsked(question.content, i + 1))) continue;
    out.push({ question, answer, said });
    i++;
  }
  return out;
}

/**
 * The turns of a conversation the model is given again, from its messages in order: each question with its answer, left out where that is empty,
 * or failed before the question was asked once more (`asked`: what is asked now). An answer that stopped to ask the person something says that
 * it did (ASKED_WEB), and one that failed says so.
 */
export function turns(messages, asked) {
  return answered(messages, asked).flatMap(({ question, said }) => [
    { role: "user", content: String(question.content ?? "") },
    { role: "assistant", content: said },
  ]);
}

/**
 * The same turns, each answer with what is known of what it was given to read: whether that held something from outside (`outside`) or
 * of spaces that others write in (`others`). Of one worked out in steps, its run; of one kept before that was noted, the pages it cites,
 * the page of the conversation (`pageId`) among them. A quick answer also says whether it looked something up on the web (`web`), the id
 * its changes are kept under (`answer`), and one of an earlier version whether it said that it couldn't look things up without work in
 * steps (`steps`). `outsideFrom`: the pages that something from outside came of, which the core tells the person, and no model.
 */
export function turnsRead(messages, pageId = null, asked = "") {
  const read = (m, turn) => {
    // The app's own words, and none of anybody else.
    if (turn.content === NO_ANSWER) return { ...turn, outside: false };
    if (m.way === "quick" || typeof m.outside === "boolean") {
      const said = m.way === "quick" ? { ...(m.web === true ? { web: true } : {}), ...(m.steps ? { steps: true } : {}), ...(typeof m.answer === "string" ? { answer: m.answer } : {}) } : {};
      const from = Array.isArray(m.outsideFrom) ? { outsideFrom: m.outsideFrom } : {};
      return { ...turn, outside: m.outside !== false, ...(Array.isArray(m.others) ? { others: m.others } : {}), ...from, ...said };
    }
    if (typeof m.runId === "string") return { ...turn, runId: m.runId };
    return { ...turn, sources: [...(Array.isArray(m.sources) ? m.sources.map((s) => ({ id: s?.id })) : []), ...(pageId ? [{ id: pageId }] : [])] };
  };
  return answered(messages, asked).flatMap(({ question, answer, said }) => [{ role: "user", content: String(question.content ?? "") }, read(answer, { role: "assistant", content: said })]);
}

/**
 * The id under which the changes of the newest of these answers are kept; null when that one has none, whatever those before it have.
 * One that failed or is empty and changed nothing doesn't count: the person has only the one before it to go on from.
 */
export const newestAnswer = (messages) => messages.findLast((m) => m.role === "assistant" && (typeof m.answer === "string" || (!hasFailed(m) && saidBy(m))))?.answer ?? null;

/**
 * What a message keeps of what its answer looked up: ACTIVITY_MAX lookups at most. Of each, how it went (`ok`; none for one
 * that was stopped before it had a result), and what it may show: SHOWN_MAX pages and as many results of a search, each with
 * a title of at most 200 characters and, of the web, an address of at most 500 (a longer one is left out: cut, it would be
 * another address). Never the text of anything that was read.
 */
export const ACTIVITY_MAX = 30;
const SHOWN_MAX = 10;
const cutText = (value, most) => (typeof value === "string" ? value.slice(0, most) : "");
const webAddress = (url) => (typeof url === "string" && url.length <= 500 && /^https?:\/\/\S+$/i.test(url) ? url : null);
function shownKept(shown) {
  if (!shown || typeof shown !== "object") return null;
  const some = (list) => (Array.isArray(list) ? list.filter((one) => one && typeof one === "object").slice(0, SHOWN_MAX) : []);
  const pages = some(shown.pages).map((p) => ({
    ...(Number.isInteger(p.n) ? { n: p.n } : {}),
    ...(typeof p.id === "string" && ID.test(p.id) ? { id: p.id } : {}),
    ...(webAddress(p.url) ? { url: p.url } : {}),
    title: cutText(p.title, 200),
    // Why it couldn't be read, and the number its site answered with.
    ...(typeof p.error === "string" && p.error ? { error: p.error.slice(0, 60) } : {}),
    ...(Number.isInteger(p.status) ? { status: p.status } : {}),
    ...(p.inPart ? { inPart: true } : {}),
    // The person can no longer read it (see withReadableSources): it is named, and not linked.
    ...(p.gone ? { gone: true } : {}),
  }));
  const results = some(shown.results).flatMap((r) => (webAddress(r.url) ? [{ url: r.url, title: cutText(r.title, 200) }] : []));
  const kept = { ...(pages.length ? { pages } : {}), ...(results.length ? { results } : {}), ...(Number.isInteger(shown.rows) && shown.rows >= 0 ? { rows: shown.rows } : {}) };
  return Object.keys(kept).length ? kept : null;
}
export function activityKept(list) {
  const out = [];
  for (const row of Array.isArray(list) ? list : []) {
    if (out.length >= ACTIVITY_MAX) break;
    if (!row || typeof row !== "object") continue;
    if (row.kind === "note") {
      // What the assistant wrote before it looked something up, in passing.
      const label = typeof row.label === "string" ? row.label.trim().slice(0, 200) : "";
      if (label) out.push({ kind: "note", label });
      continue;
    }
    if (typeof row.id !== "string" || !ID.test(row.id) || typeof row.kind !== "string" || !/^[a-z]{1,20}$/.test(row.kind)) continue;
    const shown = shownKept(row.shown);
    out.push({
      id: row.id,
      kind: row.kind,
      label: cutText(row.label, 200),
      ...(typeof row.ok === "boolean" ? { ok: row.ok } : {}),
      ...(shown ? { shown } : {}),
      ...(typeof row.code === "string" && row.code ? { code: row.code.slice(0, 40) } : {}),
    });
  }
  return out;
}

/**
 * The question an answer stopped with, as a message keeps it while it waits for the person: whether it may look this up
 * on the web. The searches it wants to make, each as it would be sent, with the service they would go to (`host`), the
 * sites of the addresses it wants to read (`pages`), and the id of the question that it goes on with (`of`). Null for
 * anything else.
 */
const CONSENT_MAX = 8;
export function consentKept(consent) {
  if (!consent || typeof consent !== "object" || consent.kind !== "web" || typeof consent.of !== "string" || !ID.test(consent.of)) return null;
  const some = (list) => (Array.isArray(list) ? list.filter((one) => typeof one === "string" && one.trim()).slice(0, CONSENT_MAX).map((one) => one.slice(0, 200)) : []);
  return { kind: "web", host: typeof consent.host === "string" && consent.host ? consent.host.slice(0, 200) : null, queries: some(consent.queries), pages: some(consent.pages), of: consent.of };
}

/** The changes of earlier answers that an answer says wait, each by the id its answer keeps its changes under and its own. */
const speaksOfKept = (list) =>
  (Array.isArray(list) ? list : []).filter((one) => typeof one?.answer === "string" && ID.test(one.answer) && typeof one.change === "string" && ID.test(one.change)).slice(0, 100).map(({ answer, change }) => ({ answer, change }));

/**
 * An answer as a message keeps it, from { content, error?, stopped?, sources?, help?, outside?, others? } and, of a quick one
 * (`way`), what came of it. `at`: when it was written. One that stopped to ask the person something (`consent`) keeps no
 * text: it is no answer yet.
 */
export function answerData(answer, at = Date.now()) {
  const quick = answer?.way === "quick";
  const activity = quick ? activityKept(answer.activity) : [];
  const consent = quick ? consentKept(answer.consent) : null;
  return {
    role: "assistant",
    content: !consent && typeof answer?.content === "string" ? answer.content : "",
    at,
    // What one that waits has read so far is cited by nothing yet: its lookups say what it looked into.
    ...(!consent && Array.isArray(answer?.sources) && answer.sources.length ? { sources: answer.sources } : {}),
    ...(Array.isArray(answer?.help) && answer.help.length ? { help: answer.help } : {}),
    ...(answer?.error ? { error: String(answer.error).slice(0, 2000) } : {}),
    ...(answer?.stopped ? { stopped: true } : {}),
    // The server was stopped in the middle of it, and whether something had been changed by then: the reason is told in the words of whoever reads it.
    ...(answer?.cut ? { cut: true, made: answer.made === true } : {}),
    // Of a quick answer: its changes (the id the core keeps them under), and what it said of itself.
    ...(quick
      ? {
          way: "quick",
          // Asked by a chat that shows what an answer looks up: it is drawn so again. `spoken`: it was asked by voice, and names no source in its text.
          ...(answer.v === 2 ? { v: 2 } : {}),
          ...(answer.spoken === true ? { spoken: true } : {}),
          ...(typeof answer.answer === "string" ? { answer: answer.answer } : {}),
          // The page that was open when it was asked: a yes or a no goes on about that one.
          ...(consent && typeof answer.openPageId === "string" ? { openPageId: answer.openPageId } : {}),
          // What the server says under its changes: that some were left out, or what an undo came to.
          ...(typeof answer.note === "string" && answer.note ? { note: answer.note.slice(0, 2000) } : {}),
          ...(answer.steps ? { steps: true } : {}),
          ...(answer.asks ? { asks: true } : {}),
          // It has no changes, and says that these of earlier answers wait: "apply it" is about them.
          ...(speaksOfKept(answer.speaksOf).length ? { speaksOf: speaksOfKept(answer.speaksOf) } : {}),
          // What it looked up, how long that took (ms), and whether anything of it came from the web.
          ...(activity.length ? { activity } : {}),
          ...(Number.isFinite(answer.ms) && answer.ms >= 0 ? { ms: Math.round(answer.ms) } : {}),
          ...(answer.web === true ? { web: true } : {}),
          // While it waits for the person's yes or no.
          ...(consent ? { consent } : {}),
        }
      : {}),
    // The question under which its changes are kept: asked again, it goes on with that one, and makes no change twice.
    ...(typeof answer?.answerOf === "string" && ID.test(answer.answerOf) ? { answerOf: answer.answerOf } : {}),
    // What a quick one read is said by the core, as it goes. Of one that broke off before anything was said, the worst is taken.
    ...(quick || typeof answer?.outside === "boolean" ? { outside: answer.outside !== false } : {}),
    // The spaces that others write in and that it was given texts of: whether they are trusted is asked when it is read again.
    ...(Array.isArray(answer?.others) && answer.others.length ? { others: answer.others } : {}),
    // The pages that what came from outside stands in, by their ids: a change that is made of this answer later can name them.
    ...(Array.isArray(answer?.outsideFrom) && answer.outsideFrom.length ? { outsideFrom: answer.outsideFrom.slice(0, 3) } : {}),
  };
}

/**
 * The person's yes to the web for a conversation, from what its head keeps (`web`: { host, at }). It was given while the
 * words of a search went to one service, and holds only while they still go there (`host`: where they go today, null
 * without a search service). Gives { host } while it holds, else null.
 */
export const chatWeb = (data, host = null) => (data?.web && typeof data.web === "object" && (data.web.host ?? null) === (host ?? null) ? { host: host ?? null } : null);

/** Whether a question of the assistant's, asked at this time (ms), can no longer be answered. */
export const consentOver = (at, now = Date.now()) => now - (Number(at) || 0) > CONSENT_FOR;

/** The days conversations are kept for (0: until their author deletes them). */
export function retentionDays(value) {
  const n = Math.floor(Number(value) || 0);
  return n > 0 ? Math.min(MAX_RETENTION, n) : 0;
}

/** Conversations whose latest run is looked up for the history (the most recent ones). */
const RUNS_SHOWN = 20;

/**
 * The conversations, and their routes under /chats. `keep`: new conversations are kept (when not, those already kept
 * can still be read and deleted); `days`: conversations nothing was written in for so long are deleted (0: never);
 * `everything`: questions on everything are turned on; `guard(user)` throws for those who may not use the assistant;
 * `answerOf(userId, runId)`: what a finished run answered, as the model is given it in a later question ("" when it has
 * no answer); `answers`: those being written (answers.js), which are told that somebody looks at a conversation, and that one is deleted;
 * `settle(userId, chatId)` keeps what is left of an answer in a conversation that the server was stopped in the middle of (asks.js).
 */
export function createChats(whispmind, { keep = true, days = 0, everything = true, guard, answerOf = () => "", answers = { look() {}, drop() {} }, settle = () => {} }) {
  const { records, pages } = whispmind;
  const runs = whispmind.ai.runs;
  const text = (key, vars = {}) => {
    const all = TEXTS[whispmind.locale()] ?? TEXTS.en;
    return (all[key] ?? TEXTS.en[key]).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
  };
  const fail = (status, code, key, vars) => new whispmind.HttpError(status, code, text(key, vars));
  const number = (n) => n.toLocaleString(whispmind.locale());
  /** Conversations an answer is being written in, by person and conversation, also by the plugin as it was before its settings were saved. */
  const busy = lastingSet(whispmind, "chats");
  const lock = (userId, id) => `${userId} ${id}`;

  /**
   * A head as the browser gets it. `web`: the person's yes to the web in this conversation ({ host }), while it holds: the
   * web can be used for them now (`can`, the core's answer to that), and the words of a search go where they went when
   * the yes was given. Null otherwise.
   */
  const view = (userId, r, can = whispmind.ai.webGuard(userId)) => ({
    id: r.id,
    scope: r.data?.scope === "page" ? "page" : "all",
    pageId: r.data?.scope === "page" ? r.data.pageId : null,
    pageTitle: r.data?.scope === "page" ? (r.data.pageTitle ?? "") : null,
    title: r.title,
    effort: CHAT_EFFORTS.includes(r.data?.effort) ? r.data.effort : "default",
    ...(r.data?.effortChosen === true ? { effortChosen: true } : {}),
    count: Number(r.data?.count) || 0,
    createdAt: r.createdAt,
    updatedAt: Number(r.data?.lastAt) || r.createdAt,
    busy: busy.has(lock(userId, r.id)),
    web: can.web ? chatWeb(r.data, can.searchHost) : null,
  });
  /**
   * The effort of a conversation as it is kept, and that it was chosen in this very one (`chosen`): only then is a spoken question answered at
   * it. Up to 6.4.3 each new conversation took the effort chosen last over, and nothing kept says which of those was meant.
   */
  const effortData = (effort, chosen) => ({ effort, effortChosen: chosen && effort !== "default" });
  const aboutPage = (r) => r.data?.scope === "page" && typeof r.data.pageId === "string";
  const pageOf = (r) => (aboutPage(r) ? r.data.pageId : null);
  /**
   * Whether a conversation is to be deleted: its page is deleted for good, or, with an age limit, nothing was written in
   * it for longer. One an answer is being written in waits for its end.
   */
  const outdated = (userId, r, now = Date.now()) =>
    !busy.has(lock(userId, r.id)) &&
    ((aboutPage(r) && !pages.exists(r.data.pageId)) || (days > 0 && now - (Number(r.data?.lastAt) || r.createdAt) > days * DAY));

  /** Deletes a conversation, its messages and its runs (those at work are stopped); whether there was one. */
  function remove(userId, id) {
    // The runs first: should that fail, the conversation is still there to delete again.
    runs.delete(userId, { originId: id });
    const had = records.delete(userId, "chat", id);
    records.deleteWhere(userId, "msg", { parent: id });
    records.deleteWhere(userId, "ask", { parent: id });
    return had;
  }

  /** The heads of the person's conversations, those that are outdated deleted on the way. */
  function heads(userId) {
    const out = [];
    for (const r of records.list(userId, "chat", { limit: 1000 })) {
      if (outdated(userId, r)) remove(userId, r.id);
      else out.push(r);
    }
    return out;
  }

  /** Those of the heads the person may see now: a conversation about a page, while they may read the page. */
  function visible(userId, list) {
    const ids = [...new Set(list.filter(aboutPage).map((r) => r.data.pageId))];
    const readable = new Set(ids.length ? pages.readable(userId, ids) : []);
    return list.filter((r) => !aboutPage(r) || readable.has(r.data.pageId));
  }

  /** A conversation of the person they may see, else a 404 (a hidden one is told apart from no other). */
  function find(userId, id) {
    const r = typeof id === "string" && ID.test(id) ? records.get(userId, "chat", id) : null;
    if (!r) throw fail(404, "not_found", "noChat");
    if (outdated(userId, r)) {
      remove(userId, r.id);
      throw fail(404, "not_found", "noChat");
    }
    if (!visible(userId, [r]).length) throw fail(404, "not_found", "noChat");
    return r;
  }

  /** The messages of a conversation, in order: [{ id, role, content, at, … }]. */
  function messages(userId, id) {
    return records
      .list(userId, "msg", { parent: id, limit: 1000 })
      .reverse()
      .map((r) => ({ id: r.id, ...(r.data && typeof r.data === "object" ? r.data : {}) }));
  }

  /**
   * Pages cited by earlier answers, or read for them, that the person may no longer read: their number and title stay, not
   * the link.
   */
  function withReadableSources(userId, list) {
    const cited = (m) => (Array.isArray(m.sources) ? m.sources : []);
    const looked = (m) => (Array.isArray(m.activity) ? m.activity.flatMap((row) => (Array.isArray(row?.shown?.pages) ? row.shown.pages : [])) : []);
    const ids = [...new Set(list.flatMap((m) => [...cited(m), ...looked(m)].map((s) => s?.id).filter((x) => typeof x === "string")))];
    const readable = new Set(ids.length ? pages.readable(userId, ids) : []);
    const gone = (s) => s && typeof s.id === "string" && !readable.has(s.id);
    const titled = (s) => ({ ...(s.n === undefined ? {} : { n: s.n }), title: s.title, gone: true });
    return list.map((m) => {
      if (!Array.isArray(m.sources) && !Array.isArray(m.activity)) return m;
      return {
        ...m,
        ...(Array.isArray(m.sources) ? { sources: m.sources.map((s) => (gone(s) ? titled(s) : s)) } : {}),
        ...(Array.isArray(m.activity)
          ? { activity: m.activity.map((row) => (Array.isArray(row?.shown?.pages) ? { ...row, shown: { ...row.shown, pages: row.shown.pages.map((p) => (gone(p) ? titled(p) : p)) } } : row)) }
          : {}),
      };
    });
  }

  /**
   * The messages as the browser is given them (see withReadableSources). One that broke off, or waits for a yes, says whether something
   * it changed is there now (`made`): what the chat says of it goes by that. One that the server was stopped in keeps what was so then.
   */
  const given = (userId, list) =>
    withReadableSources(userId, list).map((m) => (m.answer && !m.cut && (m.stopped || m.error || m.consent) ? { ...m, made: someMade(whispmind.ai.changes(userId, m.answer)) } : m));

  /** The messages with the text of the answers worked out in steps (the last turns: what a model is given). */
  const withRunAnswers = (userId, list) =>
    list.map((m, i) => (i >= list.length - 40 && m.role === "assistant" && typeof m.runId === "string" ? { ...m, content: answerOf(userId, m.runId) } : m));

  /** "working" while the latest run of a conversation is, "unseen" once over and not looked at, else null. */
  function runState(userId, r) {
    const run = typeof r.data?.runId === "string" ? runs.get(userId, r.data.runId) : null;
    if (!run) return null;
    if (!run.finishedAt) return "working";
    return run.seenAt ? null : "unseen";
  }

  /** Changes a head (read again, so that what changed in between stays). */
  function change(userId, id, fn, title) {
    const r = records.get(userId, "chat", id);
    if (!r) return null;
    return records.put(userId, "chat", id, fn({ ...r.data }), title === undefined ? {} : { title });
  }

  /**
   * A conversation to ask in, of the `scope` the route answers (page, everything, or either when not given): refused when
   * conversations are not kept, when it is not the person's or they may not see it, and when it is about something else.
   */
  function open(userId, id, scope) {
    if (!keep) throw fail(404, "not_enabled", "off");
    const r = find(userId, id);
    if (scope && (r.data?.scope === "page" ? "page" : "all") !== scope)
      throw new whispmind.HttpError(400, "wrong_scope", `This conversation is about ${r.data?.scope === "page" ? "a page" : "everything"}.`);
    return r;
  }

  /**
   * Whether a question may be asked in the conversation now: no answer is being written in it, it has room for the
   * question and its answer, and the person's records have room for the longest answer. Changes nothing.
   */
  function check(userId, chat) {
    if (busy.has(lock(userId, chat.id))) throw fail(409, "chat_busy", "busy");
    if (records.count(userId, "msg", { parent: chat.id }) + 2 > MAX_CHAT_MESSAGES) throw fail(409, "chat_full", "full", { max: number(MAX_CHAT_MESSAGES) });
    const room = records.usage(userId);
    if (room.records + 2 > room.maxRecords || room.bytes + ANSWER_ROOM > room.maxBytes) throw fail(409, "chat_storage_full", "storageFull");
  }

  /**
   * Starts an answer: checks the conversation (see `check`), keeps the question, and marks the conversation busy until
   * `end(answer)` keeps the answer ({ content, error?, stopped?, sources?, help?, outside?, others? }, and of a quick one what came of it). Returns
   * the conversation before the question, for the model (`history`: see `turns`; `asked`: see `turnsRead`), the head as it is now
   * (`chat`), the id of the question's message (`questionId`) and `end`, which never throws and gives the id of the answer's message (null: nothing was kept).
   */
  function begin(userId, chat, question, { pageTitle } = {}) {
    check(userId, chat);
    const key = lock(userId, chat.id);
    busy.add(key);
    try {
      const list = messages(userId, chat.id);
      const earlier = withRunAnswers(userId, list);
      const questionId = randomUUID();
      records.put(userId, "msg", questionId, { role: "user", content: question, at: Date.now() }, { parent: chat.id });
      // An answer that waited for a yes or a no is no longer asked, now that another question follows it.
      unask(userId, list);
      const head = change(
        userId,
        chat.id,
        (data) => ({
          ...data,
          count: (Number(data.count) || 0) + 1,
          lastAt: Date.now(),
          ...(data.scope === "page" && typeof pageTitle === "string" && pageTitle.trim() ? { pageTitle: pageTitle.trim().slice(0, TITLE_MAX) } : {}),
        }),
        chat.title ? undefined : chatTitle(question),
      );
      let ended = false;
      const end = (answer) => {
        if (ended) return null;
        ended = true;
        try {
          // A conversation deleted while its answer was written: the answer goes with it, and what a quick one kept to undo.
          if (!records.get(userId, "chat", chat.id)) {
            if (answer?.answer) runs.delete(userId, { id: answer.answer });
            return null;
          }
          // Taken for cut off by a server that was started while this one is still ending, as the desktop app may do: this is the answer.
          const last = messages(userId, chat.id).at(-1);
          const cut = last?.cut ? last.id : undefined;
          const id = keepAnswer(userId, chat.id, answer, { id: cut });
          change(userId, chat.id, (data) => ({ ...data, count: (Number(data.count) || 0) + (cut ? 0 : 1), lastAt: Date.now() }));
          return id;
        } catch (e) {
          whispmind.log.warn(`answer not kept: ${e instanceof Error ? e.message : e}`);
          return null;
        } finally {
          busy.delete(key);
        }
      };
      return { history: turns(earlier, question), asked: turnsRead(earlier, pageOf(chat), question), newest: newestAnswer(earlier), chat: view(userId, head ?? chat), questionId, end };
    } catch (e) {
      busy.delete(key);
      throw e;
    }
  }

  /** The answer to a question of the assistant's that is no longer asked. */
  const gone = () => fail(409, "consent_gone", "gone");
  /**
   * Something follows an answer that stopped to ask the person whether it may look this up on the web, or what it asked
   * no longer holds: it is no longer asked, and no yes can go on with it. Of `list`, the messages of a conversation, those
   * that wait lose their question and keep that they once asked (`asked`): the conversation then says why there is no
   * answer, also where the message shows what it had changed by then.
   */
  function unask(userId, list) {
    for (const { id, consent, openPageId: _, ...data } of list) if (consent) records.put(userId, "msg", id, { ...data, asked: "web" });
  }
  /** Where the words of a web search go today, for this person: null without a search service. */
  const searchHost = (userId) => whispmind.ai.webGuard(userId).searchHost ?? null;

  /**
   * Whether an answer of the conversation that stopped to ask the person something can go on now, once they have said yes
   * or no (`grant`: "chat", "always" or "no"): gives the message that waits and the question before it, and changes
   * nothing. The message (`of`: the id that its question goes on with) has to be the newest of the conversation: a yes
   * is for what was asked last, not for a question that something else has followed since (409 `consent_gone`). It can be
   * answered for CONSENT_FOR after the question was asked. A yes is also for the search service that the question named:
   * when the words of a search go elsewhere today, it answers nothing. A question that can't be answered is taken off its
   * message, the one thing this changes. Refused, too, while an answer is
   * being written in the conversation, and when the person's records have no room for the longest answer.
   */
  function waits(userId, chat, of, grant) {
    if (busy.has(lock(userId, chat.id))) throw fail(409, "chat_busy", "busy");
    const list = messages(userId, chat.id);
    const waiting = list.at(-1);
    const question = list.at(-2);
    const asks = waiting?.role === "assistant" && waiting.consent?.of === of && question?.role === "user";
    // The question named where the words of a search would go: when that has changed, it is asked anew, not answered.
    if (!asks || consentOver(question.at) || (grant !== "no" && (waiting.consent.host ?? null) !== searchHost(userId))) {
      unask(
        userId,
        list.filter((m) => m.consent?.of === of),
      );
      throw gone();
    }
    const room = records.usage(userId);
    if (room.bytes + ANSWER_ROOM > room.maxBytes) throw fail(409, "chat_storage_full", "storageFull");
    return { list, waiting, question };
  }

  /**
   * Goes on with an answer that stopped to ask the person something (see `waits`, which is asked again here), and marks
   * the conversation busy until `end(answer)` keeps the answer. No question is kept and none is counted: the question is
   * the one before the message that waits, and the answer is written over that message, in its place. What it changed
   * before it stopped stays its own, also when the answer breaks off before it says so.
   *
   * A yes for the conversation (`grant` "chat") stands in the head that is returned, and is noted with the conversation, with
   * the search service it was given for, by `agree()`: once the answer has begun. Until then the person can still say no.
   *
   * Returns the question (`question`), when it was asked (`askedAt`, ms), the page that was open then (`openPageId`), the conversation before it (`history`, `asked`: see `begin`), the head as it is now
   * (`chat`), `agree`, `end`, which never throws and gives the id of the message, and `leave()`, for an answer that never began:
   * the message then waits as before.
   */
  function resume(userId, chat, of, grant) {
    const { list, waiting, question } = waits(userId, chat, of, grant);
    const key = lock(userId, chat.id);
    busy.add(key);
    try {
      const agreed = grant === "chat" ? { web: { host: searchHost(userId), at: Date.now() } } : null;
      const agree = () => void (agreed && change(userId, chat.id, (data) => ({ ...data, ...agreed })));
      const earlier = withRunAnswers(userId, list.slice(0, -2));
      const before = { ...(typeof waiting.answer === "string" ? { answer: waiting.answer } : {}), ...(typeof waiting.note === "string" ? { note: waiting.note } : {}) };
      let ended = false;
      const end = (answer) => {
        if (ended) return null;
        ended = true;
        try {
          // Deleted meanwhile: the answer goes with it, as one to a question does.
          if (!records.get(userId, "chat", chat.id)) {
            if (answer?.answer) runs.delete(userId, { id: answer.answer });
            return null;
          }
          const id = keepAnswer(userId, chat.id, { ...before, ...answer }, { id: waiting.id });
          change(userId, chat.id, (data) => ({ ...data, lastAt: Date.now() }));
          return id;
        } catch (e) {
          whispmind.log.warn(`answer not kept: ${e instanceof Error ? e.message : e}`);
          return null;
        } finally {
          busy.delete(key);
        }
      };
      const leave = () => {
        if (ended) return;
        ended = true;
        busy.delete(key);
      };
      const head = view(userId, { ...chat, data: { ...chat.data, ...agreed } });
      return { question: String(question.content ?? ""), askedAt: Number(question.at) || Date.now(), openPageId: waiting.openPageId ?? null, history: turns(earlier), asked: turnsRead(earlier, pageOf(chat)), newest: newestAnswer(earlier), chat: head, agree, end, leave };
    } catch (e) {
      busy.delete(key);
      throw e;
    }
  }

  /**
   * Keeps a question worked out in steps: `start(history, messageId, asked)` starts the run, with the conversation so far
   * (`turns` and `turnsRead`), and gives its id, which is all the answer's message holds. The conversation is busy meanwhile,
   * so that nothing comes between the two messages; nothing is kept when the run can't start, and a run nothing could be kept of is deleted. `askId`: the
   * id of the question, if it has one, which the message then has: a run is started once for each message.
   */
  async function addRun(userId, chat, question, { pageTitle, askId = null } = {}, start) {
    check(userId, chat);
    const key = lock(userId, chat.id);
    busy.add(key);
    let head;
    let added;
    let runId;
    try {
      const messageId = askId ?? randomUUID();
      const list = messages(userId, chat.id);
      const earlier = withRunAnswers(userId, list);
      runId = await start(turns(earlier, question), messageId, turnsRead(earlier, pageOf(chat), question));
      const questionId = randomUUID();
      try {
        // Deleted while the run was started: the run goes with it.
        if (!records.get(userId, "chat", chat.id)) throw fail(404, "not_found", "noChat");
        const at = Date.now();
        const asked = { role: "user", content: question, at };
        const answer = { role: "assistant", content: "", runId, at };
        records.put(userId, "msg", questionId, asked, { parent: chat.id });
        records.put(userId, "msg", messageId, answer, { parent: chat.id });
        // An answer that waited for a yes or a no is no longer asked, now that this question follows it.
        unask(userId, list);
        head = change(
          userId,
          chat.id,
          (data) => ({
            ...data,
            count: (Number(data.count) || 0) + 2,
            lastAt: at,
            runId,
            ...(data.scope === "page" && typeof pageTitle === "string" && pageTitle.trim() ? { pageTitle: pageTitle.trim().slice(0, TITLE_MAX) } : {}),
          }),
          chat.title ? undefined : chatTitle(question),
        );
        added = [
          { id: questionId, ...asked },
          { id: messageId, ...answer },
        ];
      } catch (e) {
        records.delete(userId, "msg", questionId);
        runs.delete(userId, { id: runId });
        throw e;
      }
    } finally {
      busy.delete(key);
    }
    return { chat: view(userId, head ?? chat), runId, messages: added };
  }

  /** One message of a conversation the person may see, as GET /chats/:chatId gives it; null when it is gone. */
  function message(userId, chatId, messageId) {
    const r = records.get(userId, "msg", messageId);
    if (r?.parent !== find(userId, chatId).id) return null;
    return given(userId, [{ id: r.id, ...(r.data && typeof r.data === "object" ? r.data : {}) }])[0];
  }

  /** The message of a conversation that waits for the person's yes or no to this question (`of`); null when none does. */
  function waiting(userId, chatId, of) {
    const last = messages(userId, find(userId, chatId).id).at(-1);
    return last?.consent?.of === of ? given(userId, [last])[0] : null;
  }

  /** A conversation up to one of its answers, as `turnsRead` gives it, also when that one was cut; empty when it says nothing or is gone. */
  function upTo(userId, chatId, messageId) {
    const chat = find(userId, chatId);
    const list = messages(userId, chat.id);
    const earlier = withRunAnswers(userId, list.slice(0, list.findIndex((m) => m.id === messageId) + 1));
    const answer = earlier.pop();
    return answer?.content?.trim() ? turnsRead([...earlier, { ...answer, error: null }], pageOf(chat)) : [];
  }

  /**
   * Keeps an answer of which the server was stopped before it could, with that as its reason (`cut`): all that is left of it (`left`) is
   * the question its changes are kept under (`answerOf`) and, where there are any, their id (`answer`) and the `note` on some that were
   * left out. It takes its place after its question (`questionId`), or, where it `did` something itself, in the message whose card it was
   * the answer to (`of`): that card waits on else. Gives the id of its message; null when nothing is kept, also as the conversation is
   * gone or has gone on since: it is no answer to what was asked last, and takes no card off that.
   */
  function keepLost(userId, chatId, left, { questionId = null, of = null, did = false } = {}) {
    try {
      if (!records.get(userId, "chat", chatId)) return null;
      const last = messages(userId, chatId).at(-1);
      const data = { content: "", way: "quick", ...left, cut: true, made: !!left.answer && someMade(whispmind.ai.changes(userId, left.answer)) };
      if (of && last?.consent?.of === of) return did ? keepAnswer(userId, chatId, data, { id: last.id }) : null;
      if (last?.role !== "user" || (questionId ? last.id !== questionId : !did)) return null;
      const id = keepAnswer(userId, chatId, data);
      // It is as old as its question: that somebody looks at it now doesn't make the conversation a newer one.
      change(userId, chatId, (data) => ({ ...data, count: (Number(data.count) || 0) + 1 }));
      return id;
    } catch (e) {
      whispmind.log.warn(`answer not kept: ${e instanceof Error ? e.message : e}`);
      return null;
    }
  }

  /**
   * Keeps an answer and gives its id; one too large for a record (a text of characters that take four bytes each) is kept cut.
   * `id`: the message that it is written over, which keeps its place in the conversation.
   */
  function keepAnswer(userId, chatId, answer, { id = randomUUID() } = {}) {
    const data = answerData(answer);
    try {
      records.put(userId, "msg", id, data, { parent: chatId });
    } catch (e) {
      if (e?.code !== "record_too_large") throw e;
      records.put(userId, "msg", id, { ...data, content: data.content.slice(0, 50_000) }, { parent: chatId });
    }
    return id;
  }

  /** Deletes the outdated conversations of everyone (also done for one person when they list theirs). */
  function sweep(now = Date.now()) {
    let removed = 0;
    for (const userId of records.users()) {
      for (const r of records.list(userId, "chat", { limit: 1000 })) {
        if (!outdated(userId, r, now)) continue;
        remove(userId, r.id);
        removed++;
      }
    }
    return removed;
  }

  // The person's conversations, newest first: those of a page, or of a scope.
  whispmind.route("GET", "/chats", ({ user, query }) => {
    guard(user);
    const scope = CHAT_SCOPES.includes(query?.scope) ? query.scope : null;
    const pageId = typeof query?.pageId === "string" && query.pageId ? query.pageId : null;
    // Whether the web can be used for them is asked once for all of them.
    const can = whispmind.ai.webGuard(user.id);
    const found = visible(user.id, heads(user.id))
      .map((r) => ({ r, c: view(user.id, r, can) }))
      .filter(({ c }) => (!scope || c.scope === scope) && (!pageId || c.pageId === pageId))
      .sort((a, b) => b.c.updatedAt - a.c.updatedAt || b.c.createdAt - a.c.createdAt);
    // Which conversations have work in steps under way, or a new answer of it: asked for the most recent ones only.
    let looked = 0;
    const list = found.map(({ r, c }) => {
      const run = r.data?.runId && looked++ < RUNS_SHOWN ? runState(user.id, r) : null;
      return run ? { ...c, run } : c;
    });
    return { chats: list, keep, max: MAX_CHATS, maxMessages: MAX_CHAT_MESSAGES };
  });

  whispmind.route("POST", "/chats", ({ user, body }) => {
    guard(user);
    if (!keep) throw fail(404, "not_enabled", "off");
    const b = body && typeof body === "object" ? body : {};
    if (!CHAT_SCOPES.includes(b.scope)) throw new whispmind.HttpError(400, "bad_scope", 'The scope is "page" or "all".');
    const pageId = b.scope === "page" && typeof b.pageId === "string" ? b.pageId : "";
    if (b.scope === "page" && (!pageId || !pages.role(user.id, pageId))) throw fail(404, "not_found", "noPage");
    if (b.scope === "all" && !everything) throw fail(404, "not_enabled", "noAsk");
    if (records.count(user.id, "chat") >= MAX_CHATS) throw fail(409, "too_many_chats", "tooMany", { max: number(MAX_CHATS) });
    const effort = CHAT_EFFORTS.includes(b.effort) ? b.effort : "default";
    const title = typeof b.title === "string" ? b.title.replace(/\s+/g, " ").trim().slice(0, TITLE_MAX) : "";
    const pageTitle = typeof b.pageTitle === "string" ? b.pageTitle.trim().slice(0, TITLE_MAX) : "";
    const data = { scope: b.scope, ...(b.scope === "page" ? { pageId, pageTitle } : {}), ...effortData(effort, b.effortChosen === true), count: 0, lastAt: Date.now() };
    return { chat: view(user.id, records.put(user.id, "chat", randomUUID(), data, { title, parent: null })) };
  });

  whispmind.route("GET", "/chats/:chatId", ({ user, params }) => {
    guard(user);
    let r = find(user.id, params.chatId);
    answers.look(user.id, { chatId: r.id });
    let list = messages(user.id, r.id);
    // The last question has no answer, or its card is still there, and nobody is writing: the server may have been stopped meanwhile.
    if (!busy.has(lock(user.id, r.id)) && (list.at(-1)?.role === "user" || list.at(-1)?.consent)) {
      settle(user.id, r.id);
      list = messages(user.id, r.id);
      r = records.get(user.id, "chat", r.id) ?? r;
    }
    return { chat: view(user.id, r), messages: given(user.id, list) };
  });

  // A new title, or another effort for the conversation's next questions. `web: false` takes the person's yes to the web
  // back for this conversation: the assistant asks again before it looks something up there. A yes is never given here: it
  // is the answer to a question of the assistant's (see `resume`).
  whispmind.route("PATCH", "/chats/:chatId", ({ user, params, body }) => {
    guard(user);
    const r = find(user.id, params.chatId);
    const b = body && typeof body === "object" ? body : {};
    if (b.effort !== undefined && !CHAT_EFFORTS.includes(b.effort))
      throw new whispmind.HttpError(400, "bad_effort", `The effort is one of ${CHAT_EFFORTS.join(", ")}.`);
    if (b.title !== undefined && typeof b.title !== "string") throw new whispmind.HttpError(400, "bad_title", "The title is text.");
    if (b.web !== undefined && b.web !== false) throw new whispmind.HttpError(400, "bad_web", "Only false can be set for the web: it takes the yes of the conversation back.");
    const title = typeof b.title === "string" ? b.title.replace(/\s+/g, " ").trim().slice(0, TITLE_MAX) : undefined;
    const kept = change(
      user.id,
      r.id,
      ({ web, ...data }) => ({ ...data, ...(b.web === false || web === undefined ? {} : { web }), ...(b.effort === undefined ? {} : effortData(b.effort, true)) }),
      title,
    );
    return { chat: view(user.id, kept ?? r) };
  });

  // Deleting reaches the person's hidden conversations too (a page in the trash): they are still theirs.
  whispmind.route("DELETE", "/chats/:chatId", ({ user, params }) => {
    guard(user);
    const id = typeof params.chatId === "string" && ID.test(params.chatId) ? params.chatId : null;
    if (!id || !remove(user.id, id)) throw fail(404, "not_found", "noChat");
    // What is still being written in it would be kept nowhere, and could change something that nobody hears of.
    answers.drop(user.id, id);
    return { ok: true };
  });

  whispmind.route("DELETE", "/chats", ({ user }) => {
    guard(user);
    runs.delete(user.id, { all: true });
    const deleted = records.clear(user.id, "chat");
    records.clear(user.id, "msg");
    records.clear(user.id, "ask");
    answers.drop(user.id);
    return { deleted };
  });

  /** The head of a conversation the person may see. */
  const head = (userId, id) => view(userId, find(userId, id));

  /** The person's yes to the web for a conversation as it is at this moment ({ host }), null when there is none: they can take it back at any time. */
  const webOf = (userId, id) => chatWeb(records.get(userId, "chat", id)?.data, searchHost(userId));

  return { keep, open, check, begin, waits, resume, gone, addRun, sweep, view, head, webOf, message, waiting, upTo, keepLost };
}
