// The speech services of the voice chat, of dictation and of reading aloud: any server with OpenAI's audio API, at the
// address the administrator typed; one for both, or one that understands and another that reads aloud. What is said goes
// browser -> this server -> the service, and the sound of an answer the other way: neither is written anywhere, nor logged,
// and the keys never leave the server. This file knows the services and what a recording is; who may use them, and how
// often, is decided where the routes are (server.js).
import { randomBytes } from "node:crypto";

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
/** Most bytes taken of what the service says, and of the sound it makes of MAX_SPEECH characters. */
const MAX_TEXT_ANSWER = 256 * 1024;
const MAX_SOUND = 20 * 1024 * 1024;
/** The list of a service's models: the time it has (ms), the most bytes taken of it, and the most names kept, each this long. */
const LIST_MS = 15_000;
const MAX_LIST = 4 * 1024 * 1024;
const MAX_NAMES = 1000;
const MAX_NAME = 200;

const DEFAULT_LISTEN = "whisper-1";
const DEFAULT_VOICE = "alloy";

const typed = (value) => (typeof value === "string" ? value.trim() : "");

/** The most characters of the words that whatever turns speech into text is given to go by: a model reads no more than that of them. */
const MAX_WORDS = 600;

/**
 * The names and words that administrators typed for whatever turns speech into text, so that it writes them right: separated by commas,
 * semicolons (the Arabic ones too) or line breaks, each once, as many as fit. Nothing else is ever among them, such as the title of a page.
 */
export function speechWords(settings) {
  const words = [...new Set(typed(settings.voiceWords).split(/[,;،؛\r\n]+/).map((word) => word.replace(/\s+/g, " ").trim()))].filter(Boolean);
  let room = MAX_WORDS;
  return words.filter((word) => (room -= word.length + 2) >= -2);
}

/**
 * The service at an address of the settings: { host, problem, base, key, listen, speak, voice }, or null when none is given.
 * `problem` is a code that says why it can't be used as it is set up. Without a key of its own it gets the one of `others`
 * ({ base, apiKey }) that is at the very same address: a key goes nowhere else than where it was typed for.
 */
function serviceAt(settings, address, ownKey, others) {
  const base = typed(address).replace(/\/+$/, "");
  if (!base) return null;
  const refused = (problem) => ({ host: "", problem, base: "", key: "", listen: "", speak: "", voice: "" });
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
  return {
    host: url.host,
    problem: !key && url.hostname === "api.openai.com" ? "no_key" : null,
    base,
    key,
    listen: typed(settings.voiceModel) || DEFAULT_LISTEN,
    speak: typed(settings.voiceSpeechModel),
    voice: typed(settings.voiceName) || DEFAULT_VOICE,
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
 * app's languages written exactly so, else `account`, the language of the person's account. Nothing else is handed on.
 */
export const languageOf = (said, account) => (typeof said === "string" && SPOKEN.test(said) ? said : account);

/**
 * The request that turns a recording into text, in the language the person speaks (see languageOf). `words`: what it may go by, as the
 * API's `prompt`, which not every service takes: refused for that, it is no failure (`optional`).
 */
export function listenRequest(service, recording, data, language, words = []) {
  const mark = `whispmind-${randomBytes(12).toString("hex")}`;
  const field = (name, value) => `--${mark}\r\ncontent-disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`;
  // Typed by an administrator: a line break in it would begin another field.
  const model = service.listen.replace(/[\r\n]+/g, " ");
  const head =
    field("model", model) +
    field("language", language) +
    field("response_format", "json") +
    (words.length ? field("prompt", words.join(", ")) : "") +
    `--${mark}\r\ncontent-disposition: form-data; name="file"; filename="${recording.name}"\r\ncontent-type: ${recording.mime}\r\n\r\n`;
  return {
    url: `${service.base}/audio/transcriptions`,
    headers: { ...auth(service), accept: "application/json", "content-type": `multipart/form-data; boundary=${mark}` },
    body: Buffer.concat([Buffer.from(head), data, Buffer.from(`\r\n--${mark}--\r\n`)]),
    maxBytes: MAX_TEXT_ANSWER,
    ...(words.length ? { optional: [400, 422] } : {}),
  };
}

/** What the service understood, or null when its answer isn't one. Of a recording without speech, a model may say back the `words` it was given. */
export function heardText(raw, words = []) {
  try {
    const text = JSON.parse(raw)?.text;
    if (typeof text !== "string") return null;
    const said = text.replace(/\s+/g, " ").trim();
    return words.length > 1 && said.replace(/\.$/, "") === words.join(", ") ? "" : said;
  } catch {
    return null;
  }
}

/** The request that reads a text aloud. */
export function speakRequest(service, text) {
  return {
    url: `${service.base}/audio/speech`,
    headers: { ...auth(service), accept: "audio/*", "content-type": "application/json" },
    body: JSON.stringify({ model: service.speak, voice: service.voice, input: text }),
    stream: true,
  };
}

/** The request for the list of a service's models. Not every service has one: what it says then is no failure (`optional`). */
export const modelsRequest = (service) => ({
  url: `${service.base}/models`,
  method: "GET",
  headers: { ...auth(service), accept: "application/json" },
  timeoutMs: LIST_MS,
  maxBytes: MAX_LIST,
  optional: [404, 405, 501],
});

/** The names in that list, in order; none when the answer isn't one. */
export function modelNames(raw) {
  let said;
  try {
    said = JSON.parse(raw);
  } catch {
    return [];
  }
  const list = [said?.data, said?.models, said].find(Array.isArray) ?? [];
  const names = list.map((m) => typed(typeof m === "string" ? m : (m?.id ?? m?.name))).filter((name) => name && name.length <= MAX_NAME);
  return [...new Set(names)].sort((a, b) => a.localeCompare(b, "en")).slice(0, MAX_NAMES);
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
