/** What the server and this browser offer for the voice, and how the pieces are put together from it. */
import { isLocale, LOCALE_NAMES, t, type Locale, type SpokenIn } from "@whispmind/shared";
import { askConfirm } from "../../lib/confirm";
import { keptFor } from "../../lib/offline";
import { browserCanHear, canAskMicrophone, canRecord, EarError, recognitionEar, recorderEar, type Ear, type TurnEnd } from "./ear";
import { AUTO, chosenLanguage, choseAuto, goOnIn, heardAs, voiceLanguage, type VoiceChoice } from "./language";
import { createMouth, type Mouth, type MouthOptions } from "./mouth";
import { phoneAnswers, phoneRecognizer, phoneSpeech } from "./phone";
import { readable, soundFrom, type Coming } from "./play";
import { sound } from "./sound";

/** What the assistant's plugin says of the voice (GET /info, `voice`). */
export interface VoiceInfo {
  /** The speech service, the browser's or the device's own recognition, or nothing. */
  listen: "service" | "browser" | null;
  /** With a speech service: the browser's or the device's own recognition may be used as well. */
  own?: boolean;
  /** With a speech service: told no language, it finds out by itself which one is spoken (`?lang=auto`). */
  auto?: boolean;
  speak: "service" | "device";
  /** Where the speech service is that understands what is said. */
  host: string | null;
  /** Where the one is that reads aloud, when that is elsewhere. */
  speakHost?: string;
  /** The longest turn. */
  seconds: number;
  /** Names and words that administrators typed for the phone's recognition to go by. A speech service is given them by the server. */
  words?: string[];
}

/** Calls a route of the plugin (`whispmind.fetch`). */
export type VoiceRequest = (path: string, init: { method: string; body: unknown; signal: AbortSignal }) => Promise<Response>;

/** What the server says of a refusal, beside its message (`details` of its answer). */
interface Refused {
  kind?: string;
  /** Every model of the speech service failed, or is left out for a while: the device is to do it now. */
  device?: boolean;
  /** In how many seconds it can be asked again. */
  retryAfter?: number;
}
const refusalOf = (e: unknown): Refused => (e as { details?: Refused } | null)?.details ?? {};
/** Whether it was this one recording, or this one text, that was refused: sent again, it only is again, and the next one may do. */
export const onlyThis = (e: unknown): boolean => refusalOf(e).kind === "refused" && !refusalOf(e).device;

/** Until when a speech service is left alone, for each use of it, as none of its models answered: the device takes its place, where it can. */
const away = new Map<string, number>();
type Use = "listen" | "speak";
const place = (voice: VoiceInfo, use: Use) => `${use} ${use === "speak" ? readerHost(voice) : voice.host}`;
/** For so long where nobody says how long (ms). */
const AWAY_MS = 5 * 60_000;
export const isAway = (voice: VoiceInfo, use: Use) => Date.now() < (away.get(place(voice, use)) ?? 0);
/** Notes what came of a request to it; `e`: why it failed. */
function came(voice: VoiceInfo, use: Use, e?: unknown) {
  const { device, retryAfter } = refusalOf(e);
  if (e === undefined) away.delete(place(voice, use));
  else if (device) away.set(place(voice, use), Date.now() + (retryAfter ? retryAfter * 1000 : AWAY_MS));
}

/** Services that nothing is to stand in for, as the person would rather not have the maker of that hear them; until the page is left. */
const refusedFor = new Set<string>();

/**
 * What turns speech into text here: the speech service, else the phone through the Android app, else the browser. A
 * service gets nothing from a page that isn't given the microphone (no HTTPS), where the phone still hears. The phone
 * is asked about the language listened in. While the service doesn't answer, either stands in for it, where administrators allow it.
 */
export function hearer(voice: VoiceInfo): "service" | "phone" | "browser" | null {
  const service = voice.listen === "service" && canRecord();
  const own = (voice.own || voice.listen === "browser") && !(service && refusedFor.has(place(voice, "listen")));
  const phone = own && !!phoneSpeech()?.listen;
  const browser = own && browserCanHear() && !(service && !canAskMicrophone());
  if (service && canAskMicrophone() && !((phone || browser) && isAway(voice, "listen"))) return "service";
  if (phone) return "phone";
  // It says itself what is missing.
  if (service && !(browser && isAway(voice, "listen"))) return "service";
  return browser && (service || voice.listen === "browser") ? "browser" : null;
}

/** What is listened in: a language, or "Automatic" where that was chosen and the service finds it out. A browser and a phone hear in one language only. */
export const listensIn = (voice: VoiceInfo): VoiceChoice => (choseAuto() && findsLanguage(voice) ? AUTO : voiceLanguage());
/** Whether "Automatic" can be chosen. `by`: as whereTo has it. */
export const findsLanguage = (voice: VoiceInfo, by = hearer(voice)): boolean => !!voice.auto && by === "service";

/** What hears, and in what: another one of either needs another ear. */
export const hearsHow = (voice: VoiceInfo): string => `${hearer(voice)} ${listensIn(voice)}`;

/** Services of which the person knows that something else hears them for now. */
const toldOf = new Set<string>();
/**
 * What stands in for a speech service that doesn't answer, in words, and in which language it hears. Null where nothing does, and once they
 * were told, until it was asked again (`again`: also then).
 */
export function standsIn(voice: VoiceInfo, again = false): string | null {
  const by = hearer(voice);
  const service = place(voice, "listen");
  if (voice.listen !== "service" || by === "service" || by === null || !isAway(voice, "listen")) return null;
  if (toldOf.has(service) && !again) return null;
  toldOf.add(service);
  return t(by === "phone" ? "ai.voice.insteadPhone" : "ai.voice.insteadBrowser", { language: LOCALE_NAMES[voiceLanguage()] });
}

/**
 * The phone is there and can't hear the language that was chosen on it. The voice stays offered: what it opens says what is
 * missing, and is where another language is chosen. Without it, a choice the phone can't hear would take the way back away.
 */
const unheard = (voice: VoiceInfo) => !hearer(voice) && (voice.own || voice.listen === "browser") && !!chosenLanguage() && phoneAnswers();

/** Whether the voice chat and the voice command are offered here. */
export const canVoice = (voice: VoiceInfo | null | undefined): voice is VoiceInfo => !!voice && (!!hearer(voice) || unheard(voice));

/** Where the service is that reads aloud; null where a voice of the device does. */
export const readerHost = (voice: VoiceInfo) => (voice.speak === "service" ? (voice.speakHost ?? voice.host) : null);

/** Which speech service gets what is said, and which one what is read aloud; "" where nothing goes to one. `by`: what hears, where that is open already. */
export function whereTo(voice: VoiceInfo, by = hearer(voice)): string {
  const heard = by === "service" ? voice.host : null;
  const read = readerHost(voice);
  if (heard && read) return heard === read ? t("ai.voice.sentBoth", { host: heard }) : t("ai.voice.sentEach", { host: heard, reader: read });
  if (read) return t("ai.voice.sentRead", { host: read });
  return heard ? t("ai.voice.sentTo", { host: heard }) : "";
}

/**
 * When this page asked a speech service for something, for hearing and for reading together, and when that was of no use. A service may take
 * only so many requests a minute, twenty of its free ones, for example. Understood while it is waited for whether the person goes on, a
 * recording costs one more only if they do. When that happened within the last minute, it is done only while twelve of the twenty are left. And
 * it isn't any more when they are nearly used up.
 */
let asks: number[] = [];
let vain: number[] = [];
const MINUTE_MS = 60_000;
const lately = (times: number[]) => times.filter((at) => Date.now() - at < MINUTE_MS);
const asked = () => void (asks = [...lately(asks), Date.now()]);
const spares = () => lately(asks).length < (lately(vain).length ? 8 : 16);

/** A recording that the service can't take now is sent again after the time it names, when that is no longer than this (seconds): a limit of a minute. */
const PATIENCE_S = 60;
const passed = (seconds: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const over = () => {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", over);
      resolve();
    };
    const timer = window.setTimeout(over, seconds * 1000);
    signal.addEventListener("abort", over);
  });

export interface EarOptions extends TurnEnd {
  /**
   * Told before each text, with "Automatic": the language it was heard in, or the one of before where that isn't sure. Never told where
   * something hears in one language only.
   */
  onLanguage?: (language: SpokenIn) => void;
  /** The service takes no recording just now: this one is kept, and sent again in so many seconds; null: it was. */
  onWait?: (seconds: number | null) => void;
}

/** What hears, in the language listened in as it is now: another language needs another ear, and so does another one that hears. */
export function makeEar(voice: VoiceInfo, request: VoiceRequest, { onLanguage, onWait, ...end }: EarOptions = {}): Ear {
  const language = voiceLanguage();
  const by = hearer(voice) ?? (unheard(voice) ? "phone" : null);
  if (by === "phone") {
    // What the person knows to hear them is the phone itself, until they were told of its maker's service: in another
    // language that service may take the phone's place, and is then asked about first.
    const knows = told("phone").includes(keptFor() ?? "") ? phoneSpeech(language)?.listen : "device";
    return recognitionEar({ ...end, seconds: voice.seconds, language, by: phoneRecognizer(language, knows, () => agreed(voice, "phone"), voice.words) });
  }
  if (by === "browser") {
    const ear = recognitionEar({ ...end, seconds: voice.seconds, language: heardAs(language) });
    if (voice.listen !== "service") return ear;
    // It stands in for the service since a moment ago: nobody was asked at the press whether its maker may hear them.
    const open = async () => {
      if (!(await agreed(voice, "browser"))) throw new EarError("away");
      await ear.open();
    };
    return { ...ear, open };
  }
  const listens = listensIn(voice);
  const understand = async (recording: Blob, signal: AbortSignal): Promise<string> => {
    asked();
    try {
      // The service is told the language spoken, which may not be the account's, or finds it out.
      const res = await request(`/voice/text?lang=${listens}`, { method: "POST", body: recording, signal });
      const heard = await readable(res.json() as Promise<{ text: string; language?: string }>);
      came(voice, "listen");
      toldOf.delete(place(voice, "listen"));
      if (listens === AUTO && !signal.aborted) {
        if (isLocale(heard.language)) goOnIn(heard.language);
        onLanguage?.(heard.language === "other" ? "other" : voiceLanguage());
      }
      return heard.text;
    } catch (e) {
      if (!signal.aborted) came(voice, "listen", e);
      throw e;
    }
  };
  return recorderEar({
    ...end,
    context: sound,
    seconds: voice.seconds,
    sooner: () => {
      if (!spares()) return null;
      return (recording, signal) => {
        signal.addEventListener("abort", () => void (vain = [...lately(vain), Date.now()]), { once: true });
        return understand(recording, signal);
      };
    },
    transcribe: async (recording, signal) => {
      try {
        return await understand(recording, signal);
      } catch (e) {
        const { retryAfter = 0 } = refusalOf(e);
        if (signal.aborted || !(retryAfter > 0 && retryAfter <= PATIENCE_S)) throw e;
        onWait?.(retryAfter);
        await passed(retryAfter, signal);
        if (signal.aborted) throw e;
        onWait?.(null);
        return understand(recording, signal);
      }
    },
  });
}

/** The model that reads, for what belongs together to be read by one voice. */
export interface SameVoice {
  model?: string;
}

/**
 * The sounds of short pieces that were read lately, for the person signed in, in the memory of this page alone. "Done. Say “undo” to take it
 * back." comes after every note: it is asked of the service once in a while, and not each time, as that may take few requests.
 */
const readLately = new Map<string, { sound: Coming; model: string | undefined; at: number }>();
const SHORT = 120;
const MOST_KEPT = 12;
/** An administrator may have chosen another voice since (ms). */
const KEPT_MS = 10 * MINUTE_MS;

/**
 * What reads, with a voice of the device in this language; absent: the one listened in as it is now. `same`: the model that read what came
 * before goes on, as long as it answers.
 */
export function makeMouth(
  voice: VoiceInfo,
  request: VoiceRequest,
  on: Omit<MouthOptions, "fetchSound" | "context" | "language" | "away" | "onlyThis">,
  language: Locale = voiceLanguage(),
  same: SameVoice = {},
): Mouth {
  const read = async (text: string, signal: AbortSignal) => {
    const key = [keptFor(), readerHost(voice), text].join("\n");
    const before = readLately.get(key);
    // Whole, and by the voice that reads what stands around it.
    if (before?.sound.over && !before.sound.broke && Date.now() - before.at < KEPT_MS && (!same.model || same.model === before.model)) {
      same.model = before.model;
      return before.sound;
    }
    try {
      asked();
      const res = await request("/voice/speech", { method: "POST", body: { text, stream: true, ...(same.model ? { model: same.model } : {}) }, signal });
      const model = res.headers.get("x-voice-model");
      if (model) same.model = decodeURIComponent(model);
      const sound = await soundFrom(res);
      came(voice, "speak");
      if (text.length <= SHORT && "more" in sound) {
        readLately.delete(key);
        readLately.set(key, { sound, model: same.model, at: Date.now() });
        if (readLately.size > MOST_KEPT) readLately.delete(readLately.keys().next().value!);
      }
      return sound;
    } catch (e) {
      if (!signal.aborted) came(voice, "speak", e);
      throw e;
    }
  };
  const service = voice.speak === "service";
  return createMouth({ ...on, context: sound, language, fetchSound: service ? read : null, away: service && isAway(voice, "speak"), onlyThis });
}

/** The people told what the browser's recognition, or the phone's, does with what they say, on this device. */
const TOLD = { browser: "whispmind-voice-told", phone: "whispmind-voice-told-phone" };

/** Whose recognition may send what is said to its maker; null: nothing leaves the device, or it goes to the speech service. */
function sends(voice: VoiceInfo): keyof typeof TOLD | null {
  const by = hearer(voice);
  if (by === "phone") return phoneSpeech()?.listen === "service" ? "phone" : null;
  return by === "browser" ? "browser" : null;
}

function told(by: keyof typeof TOLD): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(TOLD[by]) ?? "[]");
    return Array.isArray(kept) ? kept.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Whether a question comes before the first use here (see `agreed`). */
export function asksFirst(voice: VoiceInfo): boolean {
  const by = sends(voice);
  return !!by && !told(by).includes(keptFor() ?? "");
}

/** Tells a person once, before the first use, where the browser or the phone may take what they say (`by`). False when they'd rather not. */
export async function agreed(voice: VoiceInfo, by = sends(voice)): Promise<boolean> {
  if (!by || told(by).includes(keptFor() ?? "")) return true;
  if (!(await askConfirm(t(by === "phone" ? "ai.voice.consentPhone" : "ai.voice.consent"), { confirmLabel: t("ai.voice.consentOk") }))) {
    // They needn't be asked again each time that the service doesn't answer.
    if (voice.listen === "service" && canAskMicrophone()) refusedFor.add(place(voice, "listen"));
    return false;
  }
  try {
    localStorage.setItem(TOLD[by], JSON.stringify([...told(by), keptFor() ?? ""].slice(-50)));
  } catch {
    // Not remembered: told again the next time.
  }
  return true;
}
