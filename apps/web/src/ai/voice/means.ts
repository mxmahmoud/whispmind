/** What the server and this browser offer for the voice, and how the pieces are put together from it. */
import { t } from "@whispmind/shared";
import { askConfirm } from "../../lib/confirm";
import { keptFor } from "../../lib/offline";
import { browserCanHear, canAskMicrophone, canRecord, recognitionEar, recorderEar, type Ear, type TurnEnd } from "./ear";
import { createMouth, readable, type Mouth, type MouthOptions } from "./mouth";
import { phoneRecognizer, phoneSpeech } from "./phone";
import { sound } from "./sound";

/** What the assistant's plugin says of the voice (GET /info, `voice`). */
export interface VoiceInfo {
  /** The speech service, the browser's or the device's own recognition, or nothing. */
  listen: "service" | "browser" | null;
  /** With a speech service: the browser's or the device's own recognition may be used as well. */
  own?: boolean;
  speak: "service" | "device";
  /** Where the speech service is that understands what is said. */
  host: string | null;
  /** Where the one is that reads aloud, when that is elsewhere. */
  speakHost?: string;
  /** The longest turn. */
  seconds: number;
}

/** Calls a route of the plugin (`whispmind.fetch`). */
export type VoiceRequest = (path: string, init: { method: string; body: unknown; signal: AbortSignal }) => Promise<Response>;

/**
 * What turns speech into text here: the speech service, else the phone through the Android app, else the browser. A
 * service gets nothing from a page that isn't given the microphone (no HTTPS), where the phone still hears.
 */
export function hearer(voice: VoiceInfo): "service" | "phone" | "browser" | null {
  const service = voice.listen === "service" && canRecord();
  if (service && canAskMicrophone()) return "service";
  if ((voice.own || voice.listen === "browser") && phoneSpeech()?.listen) return "phone";
  // It says itself what is missing.
  if (service) return "service";
  return voice.listen === "browser" && browserCanHear() ? "browser" : null;
}

/** Whether the voice chat and the voice command are offered here. */
export const canVoice = (voice: VoiceInfo | null | undefined): voice is VoiceInfo => !!voice && !!hearer(voice);

/** Where the service is that reads aloud; null where a voice of the device does. */
export const readerHost = (voice: VoiceInfo) => (voice.speak === "service" ? (voice.speakHost ?? voice.host) : null);

/** Which speech service gets what is said, and which one what is read aloud; "" where nothing goes to one. */
export function whereTo(voice: VoiceInfo): string {
  const heard = hearer(voice) === "service" ? voice.host : null;
  const read = readerHost(voice);
  if (heard && read) return heard === read ? t("ai.voice.sentBoth", { host: heard }) : t("ai.voice.sentEach", { host: heard, reader: read });
  if (read) return t("ai.voice.sentRead", { host: read });
  return heard ? t("ai.voice.sentTo", { host: heard }) : "";
}

export function makeEar(voice: VoiceInfo, request: VoiceRequest, end: TurnEnd = {}): Ear {
  const by = hearer(voice);
  if (by === "phone") return recognitionEar({ ...end, seconds: voice.seconds, by: phoneRecognizer(undefined, () => agreed(voice)) });
  if (by === "browser") return recognitionEar({ ...end, seconds: voice.seconds });
  return recorderEar({
    ...end,
    context: sound,
    seconds: voice.seconds,
    transcribe: async (recording, signal) => {
      const res = await request("/voice/text", { method: "POST", body: recording, signal });
      return (await readable(res.json() as Promise<{ text: string }>)).text;
    },
  });
}

export const makeMouth = (voice: VoiceInfo, request: VoiceRequest, on: Omit<MouthOptions, "fetchSound" | "context">): Mouth =>
  createMouth({
    ...on,
    context: sound,
    fetchSound:
      voice.speak === "service" ? async (text, signal) => readable((await request("/voice/speech", { method: "POST", body: { text }, signal })).arrayBuffer()) : null,
  });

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

/** Tells a person once, before the first use, where the browser or the phone may take what they say. False when they'd rather not. */
export async function agreed(voice: VoiceInfo): Promise<boolean> {
  const by = sends(voice);
  if (!by || !asksFirst(voice)) return true;
  if (!(await askConfirm(t(by === "phone" ? "ai.voice.consentPhone" : "ai.voice.consent"), { confirmLabel: t("ai.voice.consentOk") }))) return false;
  try {
    localStorage.setItem(TOLD[by], JSON.stringify([...told(by), keptFor() ?? ""].slice(-50)));
  } catch {
    // Not remembered: told again the next time.
  }
  return true;
}
