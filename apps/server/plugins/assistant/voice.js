// The speech services of the voice chat, of dictation and of reading aloud: any server with OpenAI's audio API, at the
// address the administrator typed; one for both, or one that understands and another that reads aloud. What is said goes
// browser -> this server -> the service, and the sound of an answer the other way: neither is written anywhere, nor logged,
// and the keys never leave the server. This file knows the services and what a recording is; who may use them, and how
// often, is decided where the routes are (server.js).
import { randomBytes } from "node:crypto";
import { heardLanguage } from "./voice-language.js";
import { isFree } from "./voice-models.js";

/** Longest recording of one turn, in seconds, and the largest, in bytes. */
export const MAX_SECONDS = 60;
export const MAX_AUDIO = 5_000_000;
/** A recorder stops a little after it is told to: a full minute is not refused for that. */
const SLACK = 2;
/** The most bytes of a recording whose length can't be read: a minute at the rate browsers record speech with, and more. */
const MAX_UNREAD = 1_200_000;
/** Longest text read aloud at once, in characters. */
export const MAX_SPEECH = 1000;
/** The time the service has to turn a recording into text, and to begin to read (ms). */
export const VOICE_MS = 60_000;
/**
 * With several models, somebody waits while one after the other is asked: those before the last have this long, and the last one longer,
 * as nothing comes after it but a voice of the device (ms). Measured with free models: 1.2 s to understand 7 s of speech, 3.5 s to read a sentence.
 */
const LISTEN_MS = 5_000;
const LISTEN_MS_PER_SECOND = 200;
const SPEAK_MS = 4_000;
const SPEAK_MS_PER_CHARACTER = 8;
const LAST_MS = 20_000;
/** A sound that is waited for to its end has the time it takes to say it, slowly: one that comes later is of no use any more (ms for each character). */
const SAID_MS_PER_CHARACTER = 70;
/** Most bytes taken of what the service says, and of the sound it makes of MAX_SPEECH characters. */
const MAX_TEXT_ANSWER = 256 * 1024;
const MAX_SOUND = 20 * 1024 * 1024;
/** The list of a service's models: the time it has (ms), the most bytes taken of it, and the most names kept, each this long. */
const LIST_MS = 15_000;
const MAX_LIST = 4 * 1024 * 1024;
const MAX_NAMES = 1000;
const MAX_NAME = 200;
/** The most models asked in turn for one use. */
export const MAX_MODELS = 5;

const DEFAULT_LISTEN = "whisper-1";
const DEFAULT_VOICE = "alloy";

const typed = (value) => (typeof value === "string" ? value.trim() : "");

/** What stands between two entries of a setting that takes several, also as they are separated in Arabic. */
const BETWEEN = /[,;،؛\r\n]+/;

/** The most characters of the words that whatever turns speech into text is given to go by: a model reads no more than that of them. */
const MAX_WORDS = 600;

/**
 * The names and words that administrators typed for whatever turns speech into text, so that it writes them right: separated by commas,
 * semicolons (the Arabic ones too) or line breaks, each once, as many as fit. Nothing else is ever among them, such as the title of a page.
 */
export function speechWords(settings) {
  const words = [...new Set(typed(settings.voiceWords).split(BETWEEN).map((word) => word.replace(/\s+/g, " ").trim()))].filter(Boolean);
  let room = MAX_WORDS;
  return words.filter((word) => (room -= word.length + 2) >= -2);
}

/** The entries of a setting with one place for each model: an empty place stays one ("a,,b"). */
const places = (value) => typed(value).split(/\r\n|[,;،؛\r\n]/).map((entry) => entry.trim());

/** The models of a use in the order they are asked, each once: [{ model, … }]. */
const row = (value, more = () => ({})) =>
  places(value)
    .map((model, i) => ({ model, ...more(i) }))
    .filter(({ model }, i, all) => model && all.findIndex((other) => other.model === model) === i)
    .slice(0, MAX_MODELS);

/**
 * The models that read aloud, each with its voice, "" for none: the one that stands at the same place, or the only one that is given,
 * for all of them. Of that one, nobody knows whether each has it (`shared`): refused by one, it is left out there.
 */
function speaking(models, voices) {
  const all = row(models, (i) => ({ voice: (voices.length === 1 ? voices[0] : voices[i]) ?? "" }));
  return voices.length === 1 && all.length > 1 ? all.map((one) => ({ ...one, shared: true })) : all;
}

/**
 * The service at an address of the settings: { host, problem, base, key, listens, speaks }, or null when none is given. `listens` and
 * `speaks` are the models of each use in the order they are asked (see `row` and `speaking`); `listen`, `speak` and `voice` the first of them.
 * `problem` is a code that says why it can't be used as it is set up. Without a key of its own it gets the one of `others`
 * ({ base, apiKey }) that is at the very same address: a key goes nowhere else than where it was typed for.
 */
function serviceAt(settings, address, ownKey, others) {
  const base = typed(address).replace(/\/+$/, "");
  if (!base) return null;
  const refused = (problem) => ({ host: "", problem, base: "", key: "", listens: [], speaks: [], listen: "", speak: "", voice: "" });
  let url;
  try {
    url = new URL(base);
  } catch {
    return refused("bad_address");
  }
  if (!/^https?:$/.test(url.protocol)) return refused("bad_address");
  // The host is shown to the people who speak: a key has its own setting, stored encrypted.
  if (url.username || url.password) return refused("password_address");
  const key = typed(ownKey) || others.find((o) => o.base === base && o.apiKey)?.apiKey || "";
  const found = row(settings.voiceModel);
  const listens = found.length ? found : [{ model: DEFAULT_LISTEN }];
  const voices = places(typed(settings.voiceName) || DEFAULT_VOICE).map((voice) => (voice === "-" ? "" : voice));
  const speaks = speaking(settings.voiceSpeechModel, voices);
  return {
    host: url.host,
    problem: !key && url.hostname === "api.openai.com" ? "no_key" : null,
    base,
    key,
    listens,
    speaks,
    listen: listens[0].model,
    speak: speaks[0]?.model ?? "",
    voice: speaks[0]?.voice ?? voices[0],
  };
}

/** The service that understands speech, as `serviceAt` gives it. `model` is the assistant's own service ({ base, apiKey }). */
export const speechService = (settings, model) => serviceAt(settings, settings.voiceAddress, settings.voiceKey, [model]);

/**
 * The service that reads aloud, the same way: the one with an address of its own, else the one that understands speech.
 * `own` says which. The key typed for reading aloud only counts beside its address.
 */
export function readingService(settings, model) {
  const heard = speechService(settings, model);
  if (!typed(settings.voiceSpeechAddress)) return heard && { ...heard, own: false };
  const others = [{ base: heard?.base, apiKey: typed(settings.voiceKey) }, model];
  return { ...serviceAt(settings, settings.voiceSpeechAddress, settings.voiceSpeechKey, others), own: true };
}

// ---------------------------------------------------------------------------------------------------------------------
// Recordings: what kind they are and how long, by what is in them and not by what the request says

const ascii = (data, at, text) => data.length >= at + text.length && data.toString("latin1", at, at + text.length) === text;

/** The kinds of recording taken: how each is known, its length in seconds (null when it can't be read), and its names. */
const KINDS = [
  { is: (d) => d.length > 4 && d.readUInt32BE(0) === 0x1a45dfa3, seconds: webmSeconds, name: "speech.webm", mime: "audio/webm" },
  { is: (d) => ascii(d, 0, "OggS"), seconds: oggSeconds, name: "speech.ogg", mime: "audio/ogg" },
  { is: (d) => ascii(d, 4, "ftyp"), seconds: mp4Seconds, name: "speech.mp4", mime: "audio/mp4" },
  { is: (d) => ascii(d, 0, "RIFF") && ascii(d, 8, "WAVE"), seconds: wavSeconds, name: "speech.wav", mime: "audio/wav" },
];

/** What a recording is: { name, mime, seconds }, or null when it is none of the kinds taken. */
export function recordingOf(data) {
  const kind = Buffer.isBuffer(data) ? KINDS.find((k) => k.is(data)) : null;
  if (!kind) return null;
  let seconds = null;
  try {
    seconds = kind.seconds(data);
  } catch {
    // Cut short, or written in a way not known here: held to a size instead.
  }
  return { name: kind.name, mime: kind.mime, seconds: Number.isFinite(seconds) && seconds > 0 ? seconds : null };
}

/** Whether a recording lasts longer than one turn may. */
export const tooLong = (recording, bytes) => (recording.seconds === null ? bytes > MAX_UNREAD : recording.seconds > MAX_SECONDS + SLACK);

function wavSeconds(d) {
  // Only plain samples (whole or floating numbers) last as long as the numbers of the header say, which have to agree.
  const PLAIN = [1, 3];
  let rate = 0;
  for (let at = 12; at + 8 <= d.length; ) {
    const size = d.readUInt32LE(at + 4);
    if (ascii(d, at, "fmt ")) {
      rate = (d.readUInt32LE(at + 12) * d.readUInt16LE(at + 10) * d.readUInt16LE(at + 22)) / 8;
      if (!PLAIN.includes(d.readUInt16LE(at + 8)) || d.readUInt32LE(at + 16) !== rate) return null;
    }
    // What is there counts, and not the size it gives: a recorder that writes as it goes may leave that open.
    if (ascii(d, at, "data")) return rate ? (d.length - at - 8) / rate : null;
    at += 8 + size + (size % 2);
  }
  return null;
}

/** Ogg counts the samples on each page: the last page has them all. Opus always counts 48,000 a second. */
function oggSeconds(d) {
  const last = d.lastIndexOf("OggS");
  const samples = Number(d.readBigInt64LE(last + 6));
  const vorbis = d.indexOf("\x01vorbis", 0, "latin1");
  const rate = vorbis >= 0 && vorbis < 200 ? d.readUInt32LE(vorbis + 12) : 48_000;
  return samples / rate;
}

/** A number of EBML (WebM) at a place: its value and where it ends. `id` keeps the mark that gives its length. */
function vint(d, at, id = false) {
  const first = d[at];
  const size = Math.clz32(first) - 23;
  if (!first || size > 8 || at + size > d.length) throw new RangeError("not EBML");
  let value = id ? first : first & (0xff >> size);
  let open = !id && value === 0xff >> size;
  for (let i = 1; i < size; i++) {
    if (d[at + i] !== 0xff) open = false;
    value = value * 256 + d[at + i];
  }
  // All ones: the size wasn't known when it was written, and what is inside follows.
  return { value, open, end: at + size };
}

const uint = (d, from, to) => {
  let n = 0;
  for (let i = from; i < to; i++) n = n * 256 + d[i];
  return n;
};

/**
 * The time of the last sound of a WebM file: browsers write no length, as they don't know it when they begin. Null when it
 * can't be read to its end: what was read so far is not its length.
 */
function webmSeconds(d) {
  const INSIDE = new Set([0x18538067, 0x1549a966, 0x1f43b675, 0xa0]); // Segment, Info, Cluster, BlockGroup
  let scale = 1_000_000;
  let cluster = 0;
  let last = 0;
  for (let at = 0; at < d.length; ) {
    const id = vint(d, at, true);
    const size = vint(d, id.end);
    const end = size.open ? d.length : size.end + size.value;
    if (INSIDE.has(id.value)) {
      at = size.end;
      continue;
    }
    if (size.open || end > d.length) return null;
    if (id.value === 0x2ad7b1) scale = uint(d, size.end, end);
    else if (id.value === 0xe7) cluster = uint(d, size.end, end);
    else if (id.value === 0xa3 || id.value === 0xa1) last = Math.max(last, cluster + d.readInt16BE(vint(d, size.end).end));
    at = end;
  }
  return (last * scale) / 1e9;
}

/** The boxes of an MP4 file between two places: [name, start of what is in it, its end]. */
function* boxes(d, from, to) {
  for (let at = from; at + 8 <= to; ) {
    let size = d.readUInt32BE(at);
    let head = 8;
    if (size === 1) {
      size = Number(d.readBigUInt64BE(at + 8));
      head = 16;
    } else if (size === 0) size = to - at;
    if (size < head) return;
    yield [d.toString("latin1", at + 4, at + 8), at + head, Math.min(to, at + size)];
    at += size;
  }
}

/** The length an MP4 file gives, or that of its pieces added up (a recorder that writes as it goes makes pieces). */
function mp4Seconds(d) {
  let whole = 0;
  let scale = 0;
  let usual = 0;
  let pieces = 0;
  const walk = (from, to) => {
    for (const [name, at, end] of boxes(d, from, to)) {
      const long = d[at] === 1;
      if (["moov", "trak", "mdia", "mvex", "moof", "traf"].includes(name)) walk(at, end);
      else if (name === "mvhd") {
        const rate = d.readUInt32BE(at + (long ? 20 : 12));
        const length = long ? Number(d.readBigUInt64BE(at + 24)) : d.readUInt32BE(at + 16);
        if (rate && length !== 0xffffffff) whole = length / rate;
      } else if (name === "mdhd") scale = d.readUInt32BE(at + (long ? 20 : 12));
      else if (name === "trex") usual = d.readUInt32BE(at + 12);
      else if (name === "tfhd") {
        const flags = d.readUInt32BE(at) & 0xffffff;
        if (flags & 0x8) usual = d.readUInt32BE(at + 8 + (flags & 0x1 ? 8 : 0) + (flags & 0x2 ? 4 : 0));
      } else if (name === "trun") {
        const flags = d.readUInt32BE(at) & 0xffffff;
        const count = d.readUInt32BE(at + 4);
        const field = [0x100, 0x200, 0x400, 0x800].filter((f) => flags & f).length * 4;
        if (!(flags & 0x100)) pieces += count * usual;
        else for (let i = 0, p = at + 8 + (flags & 0x1 ? 4 : 0) + (flags & 0x4 ? 4 : 0); i < count && p + 4 <= end; i++, p += field) pieces += d.readUInt32BE(p);
      }
    }
  };
  walk(0, d.length);
  return Math.max(whole, scale ? pieces / scale : 0);
}

// ---------------------------------------------------------------------------------------------------------------------
// The requests

const auth = (service) => (service.key ? { authorization: `Bearer ${service.key}` } : {});

/** The languages a recording may be said to be in: those the app speaks, in two letters. */
const SPOKEN = /^(?:en|fr|de|es|it|tr|ar)$/;

/**
 * The language of a recording: the one the browser says is spoken (`said`, a value of the address), when that is one of the
 * app's languages written exactly so, null for "auto" (the model finds it out), else `account`, the language of the person's
 * account. Nothing else is handed on.
 */
export const languageOf = (said, account) => (said === "auto" ? null : typeof said === "string" && SPOKEN.test(said) ? said : account);

/**
 * The request that turns a recording into text, by one model, in the language the person speaks (see languageOf). `words`: what it may
 * go by, as the API's `prompt`. `names`: the longer answer is asked for, which names the language. Not every model takes these two.
 */
export function listenRequest(service, model, recording, data, { language, words = [], names = false }) {
  const mark = `whispmind-${randomBytes(12).toString("hex")}`;
  const field = (name, value) => `--${mark}\r\ncontent-disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`;
  // Typed by an administrator: a line break in it would begin another field.
  const head =
    field("model", model.replace(/[\r\n]+/g, " ")) +
    (language ? field("language", language) : "") +
    field("response_format", names ? "verbose_json" : "json") +
    (words.length ? field("prompt", words.join(", ")) : "") +
    `--${mark}\r\ncontent-disposition: form-data; name="file"; filename="${recording.name}"\r\ncontent-type: ${recording.mime}\r\n\r\n`;
  return {
    url: `${service.base}/audio/transcriptions`,
    headers: { ...auth(service), accept: "application/json", "content-type": `multipart/form-data; boundary=${mark}` },
    body: Buffer.concat([Buffer.from(head), data, Buffer.from(`\r\n--${mark}--\r\n`)]),
    maxBytes: MAX_TEXT_ANSWER,
  };
}

/** Marks that a model writes into the text, such as who speaks: "<|speaker:0|> Good morning". */
const MARKS = /<\|[^<>|]{0,80}\|>/g;
/** What it writes of a recording in which nobody speaks: "[Music]", "(door slams)", "*coughs*", "♪ ♪". */
const SOUNDS = /^(?:(?:\[[^[\]]{0,80}\]|\([^()]{0,80}\)|\*[^*]{1,80}\*|[♪♫])[\s.,…-]*)+$/u;

/**
 * What a model understood, as { text, language } (`language`: see heardLanguage), or null when its answer isn't one. Of a recording
 * without speech, a model may say back the `words` it was given.
 */
export function heardIn(raw, words = []) {
  try {
    const answer = JSON.parse(raw);
    if (typeof answer?.text !== "string") return null;
    const said = answer.text.replace(MARKS, " ").replace(/\s+/g, " ").trim();
    const text = SOUNDS.test(said) || (words.length > 1 && said.replace(/\.$/, "") === words.join(", ")) ? "" : said;
    return { text, language: text ? heardLanguage(answer.language, text) : null };
  } catch {
    return null;
  }
}

/**
 * The request that reads a text aloud, by one model. `voice`: "" sends none. `format`: "mp3", which every browser plays, "pcm" for a
 * model that makes nothing else, or "" for a service that is told of no format and makes what it always does.
 */
export function speakRequest(service, text, { model, voice, format }) {
  return {
    url: `${service.base}/audio/speech`,
    headers: { ...auth(service), accept: "audio/*", "content-type": "application/json" },
    body: JSON.stringify({ model, ...(voice ? { voice } : {}), input: text, ...(format ? { response_format: format } : {}) }),
    stream: true,
  };
}

/** The time a model has for a recording of so many seconds, or to begin to read so many characters (see LISTEN_MS). `several`: others stand in the row. */
const limit = (usual) => ({ several, last }) => (!several ? VOICE_MS : last ? LAST_MS + usual : usual);
export const listenMs = (seconds, place) => limit(LISTEN_MS + (seconds ?? MAX_SECONDS) * LISTEN_MS_PER_SECOND)(place);
export const speakMs = (characters, place) => limit(SPEAK_MS + characters * SPEAK_MS_PER_CHARACTER)(place);
/** The time from its beginning to its end, for a model that has `beginsMs` to begin. */
export const soundMs = (characters, beginsMs) => beginsMs + characters * SAID_MS_PER_CHARACTER;

/** The most characters of a refusal that are looked at for what it means. */
const MAX_REFUSAL = 2000;

/** What a refusal says of itself: its message, or of each field that is wrong its name and what is wrong, and never what was sent. */
function messageOf(raw) {
  try {
    const json = JSON.parse(raw);
    const message = json?.error?.message ?? json?.error ?? json?.message ?? json?.detail;
    if (Array.isArray(message)) return message.map((one) => [one?.loc, one?.msg].flat().join(" ")).join(" ");
    return typeof message === "string" ? message : "";
  } catch {
    return raw;
  }
}

/** A limit of all the free models of an account, as OpenRouter says it: 20 requests a minute, and so many a day. */
const FREE_LIMIT = /free-models-per-(min|day)/i;
const DAY_MS = 24 * 3_600_000;

/** How long that limit holds (ms): until the time the service gives, if it can be one, else a minute, or the day as the service counts it (UTC). */
function freeWait(span, raw, headers, now) {
  let given = headers?.["x-ratelimit-reset"];
  try {
    given = JSON.parse(raw).error.metadata.headers["X-RateLimit-Reset"] ?? given;
  } catch {
    // It says no more than that.
  }
  const wait = Number(given) - now;
  const most = span === "min" ? 60_000 : DAY_MS;
  return wait > 0 && wait <= most ? Math.max(1000, wait) : span === "min" ? most : DAY_MS - (now % DAY_MS);
}

/**
 * Why a model failed that answered with an error, and what follows from it for the others of its row: { why, status, waitMs, stops, doubt,
 * about }. `kind`: what the error is for the person (errorKind of server.js). `why` is a code: `key`, `quota`, `free_minute` and `free_day`
 * (a limit of all free models), `limit`, `gone` (the model isn't known), `voice` (its voice isn't), `down` or `refused`. `stops`: no other
 * one can do better. `doubt`: it may be the recording or the text. `about`: what its words name, but for the model itself (`model`), whose
 * name may hold any of them.
 */
export function refusalOf(status, raw, kind, { model = "", headers = {}, now = Date.now() } = {}) {
  // The beginning says it. A page of a server that is broken may be long, and slow to look through.
  const says = messageOf(raw).slice(0, MAX_REFUSAL);
  const said = model ? says.split(model).join(" ") : says;
  const about = {
    format: /response_format|verbose_json|\bformat\b/i.test(said),
    pcm: /\bpcm\b/i.test(said),
    voice: /\bvoice\b/i.test(said),
    prompt: /\bprompt\b/i.test(said),
  };
  const because = (why, more = {}) => ({ why, status, about, ...more });
  const waits = kind?.retryAfterMs ? { waitMs: kind.retryAfterMs } : {};
  // A service of many models may forbid one of them, or this text: another one can still do it.
  if (kind?.kind === "key") return status === 403 && /\b(?:model|region|provider|moderation|flagged|policy)\b/i.test(said) ? because("refused") : because("key", { stops: true });
  if (kind?.kind === "quota_exhausted") return because("quota");
  if (kind?.kind === "rate_limited") {
    const span = FREE_LIMIT.exec(said)?.[1].toLowerCase();
    return span ? because(span === "min" ? "free_minute" : "free_day", { waitMs: freeWait(span, raw, headers, now) }) : because("limit", waits);
  }
  if (kind?.kind === "model") return because("gone");
  if (kind?.kind === "down") return because("down", waits);
  if (about.format) return because("refused");
  if (about.voice) return because("voice");
  if (/not a valid model|no endpoints|\bmodel\b.*\b(?:not|no|unknown|invalid|unavailable|unsupported)\b|\b(?:unknown|invalid|unsupported|no such)\b.*\bmodel\b/i.test(said)) return because("gone");
  return because("refused", { doubt: [400, 413, 415, 422].includes(status) });
}

const REFUSES = [400, 422];
const BREAKS = [500, 501];

/**
 * How a model that reads is asked once more, as it refused what it was asked for (the second value): { voice, format }, or null when
 * there is no other way. The browser gets sound it can play from each of them (see samplesOf). `known`: it was asked in this way before,
 * and did it. One that isn't may also break on it, and not refuse it (`broke`): that may be chance.
 */
export function otherWay({ status, about }, { voice, format, shared, known }) {
  if (BREAKS.includes(status) && format && !known) return { voice, format: "", broke: true };
  if (!REFUSES.includes(status)) return null;
  if (about.voice && !about.format) return shared && voice ? { voice: "", format } : null;
  if (format === "mp3" && about.pcm) return { voice, format: "pcm" };
  return format ? { voice, format: "" } : null;
}

/**
 * The same for one that understands: { words, names }, whether it is given the words and asked for the longer answer. What it names is left
 * out, else first that answer and then the words. That it breaks on the answer (`broke`) may be chance.
 */
export function plainer({ status, about }, { words, names }) {
  if (names && BREAKS.includes(status)) return { words, names: false, broke: true };
  if (!(words || names) || !REFUSES.includes(status)) return null;
  if (names && !(words && about.prompt && !about.format)) return { words, names: false };
  return { words: false, names };
}

/** Whether this is OpenRouter, which lists its speech models only when asked for them. */
export const isOpenRouter = (service) => new URL(service.base).hostname === "openrouter.ai";
const KIND_OF_USE = { listen: "transcription", speak: "speech" };

/** The request for the list of a service's models for a use. Not every service has one: what it says then is no failure (`optional`). */
export const modelsRequest = (service, use) => ({
  url: `${service.base}/models${isOpenRouter(service) ? `?output_modalities=${KIND_OF_USE[use]}` : ""}`,
  method: "GET",
  headers: { ...auth(service), accept: "application/json" },
  timeoutMs: LIST_MS,
  maxBytes: MAX_LIST,
  optional: [404, 405, 501],
});

/** What no name in a setting can hold, as it separates two of them there, and the sign for no voice. */
const UNTYPED = /[,;،؛\p{Cc}\p{Zl}\p{Zp}]|^-$/u;

/**
 * The models in that list, as [{ name, free?, voices? }], the free ones first and each part in order; none when the answer isn't one.
 * `voices`: the names of its voices, where the service gives them.
 */
export function modelList(raw, use) {
  let said;
  try {
    said = JSON.parse(raw);
  } catch {
    return [];
  }
  const list = [said?.data, said?.models, said].find(Array.isArray) ?? [];
  const names = (some) => [...new Set(some.map(typed))].filter((name) => name && name.length <= MAX_NAME && !UNTYPED.test(name));
  const path = use === "speak" ? "/audio/speech" : "/audio/transcriptions";
  const models = new Map();
  for (const m of list) {
    const [name] = names([typeof m === "string" ? m : (m?.id ?? m?.name)]);
    // Only for work handed in to be done later, say: nobody can talk with it.
    if (!name || models.has(name) || (Array.isArray(m.endpoints) && m.endpoints.length && !m.endpoints.some((at) => String(at).endsWith(path)))) continue;
    const voices = Array.isArray(m.supported_voices) ? names(m.supported_voices).slice(0, MAX_NAMES) : [];
    models.set(name, { name, ...(isFree(name) ? { free: true } : {}), ...(voices.length ? { voices } : {}) });
  }
  return [...models.values()].sort((a, b) => Number(!!b.free) - Number(!!a.free) || a.name.localeCompare(b.name, "en")).slice(0, MAX_NAMES);
}

/** Whether an answer is sound: a service may answer an error with "all is well" and a page or JSON. */
export const isSound = (headers) => /^(audio\/|application\/octet-stream)/i.test(String(headers["content-type"] ?? ""));

/** The sound as it comes, up to a size: a service that never ends is stopped. */
export async function* soundOf(stream) {
  let size = 0;
  try {
    for await (const chunk of stream) {
      size += chunk.length;
      if (size > MAX_SOUND) return;
      yield chunk;
    }
  } finally {
    stream.destroy();
  }
}

/** That sound whole; it fails when the connection breaks before its end, or that doesn't come within `ms`. */
export async function wholeSound(stream, ms) {
  const chunks = [];
  const timer = setTimeout(() => stream.destroy(new Error("timeout")), ms);
  try {
    for await (const chunk of soundOf(stream)) chunks.push(chunk);
  } finally {
    clearTimeout(timer);
  }
  return Buffer.concat(chunks);
}

/**
 * That sound as it comes, once its beginning is there: one without any, or that breaks off before, can still be read by another model
 * (null, or the error). Later it ends with an error where it breaks off, or isn't whole within `ms` (null: it has the time it takes), and
 * `broke(error)` is told. Not when nobody reads on, as the person left.
 */
export async function flowingSound(stream, ms, broke) {
  if (ms !== null) {
    const timer = setTimeout(() => stream.destroy(new Error("timeout")), ms);
    stream.once("close", () => clearTimeout(timer));
  }
  const sound = soundOf(stream);
  const first = await sound.next();
  if (first.done) return null;
  return (async function* () {
    try {
      yield first.value;
      yield* sound;
    } catch (e) {
      // Given up by whoever read it, it was closed without an error, and with the plugin it was stopped: neither says anything of the service.
      if (stream.errored && stream.errored.name !== "AbortError") broke(e);
      throw e;
    }
  })();
}

/**
 * Bare samples, which no browser plays by themselves: { rate, channels } of whole numbers of 16 bits, as the service says it
 * ("audio/pcm;rate=44100;channels=1"), else as OpenAI makes them. Either is 0 where it says what can't be: played at another speed, or with
 * the channels mixed up, it would be noise. Null for any other sound. `format`: the one that was asked for.
 */
export function samplesOf(headers, format) {
  const type = String(headers["content-type"] ?? "");
  if (!/^audio\/(?:x-)?pcm\b/i.test(type) && !(format === "pcm" && /^application\/octet-stream/i.test(type))) return null;
  const said = (name, usual, least, most) => {
    const value = new RegExp(`;\\s*${name}\\s*=\\s*"?([^;"\\s]*)`, "i").exec(type)?.[1];
    if (value === undefined) return usual;
    return /^\d+$/.test(value) && Number(value) >= least && Number(value) <= most ? Number(value) : 0;
  };
  return { rate: said("rate", 24_000, 8000, 192_000), channels: said("channels", 1, 1, 2) };
}

/** Such samples as a WAV file, with the lengths they really have: a browser may refuse one that leaves them open. */
export function wavOf(samples, { rate, channels }) {
  const frame = channels * 2;
  const size = samples.length - (samples.length % frame);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0, "latin1");
  head.writeUInt32LE(36 + size, 4);
  head.write("WAVEfmt ", 8, "latin1");
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(channels, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * frame, 28);
  head.writeUInt16LE(frame, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36, "latin1");
  head.writeUInt32LE(size, 40);
  return Buffer.concat([head, samples.subarray(0, size)]);
}
