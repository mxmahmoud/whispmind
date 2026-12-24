/** What the server and this browser offer for the voice, and how the pieces are put together from it. */
import { t } from "@whispmind/shared";
import { askConfirm } from "../../lib/confirm";
import { keptFor } from "../../lib/offline";
import { browserCanHear, canRecord, recognitionEar, recorderEar, type Ear, type TurnEnd } from "./ear";
import { createMouth, readable, type Mouth, type MouthOptions } from "./mouth";
import { sound } from "./sound";

/** What the assistant's plugin says of the voice (GET /info, `voice`). */
export interface VoiceInfo {
  /** The speech service, the browser's own recognition, or nothing. */
  listen: "service" | "browser" | null;
  speak: "service" | "device";
  /** Where the speech service is. */
  host: string | null;
  /** The longest turn. */
  seconds: number;
}

/** Calls a route of the plugin (`whispmind.fetch`). */
export type VoiceRequest = (path: string, init: { method: string; body: unknown; signal: AbortSignal }) => Promise<Response>;

/** Whether the voice chat and the voice command are offered here. */
export const canVoice = (voice: VoiceInfo | null | undefined): voice is VoiceInfo =>
  (voice?.listen === "service" && canRecord()) || (voice?.listen === "browser" && browserCanHear());

/** Where the speech service gets what is said, and what it reads; "" without one. */
export const whereTo = (voice: VoiceInfo): string =>
  voice.host ? t(voice.speak === "service" ? "ai.voice.sentBoth" : "ai.voice.sentTo", { host: voice.host }) : "";

export function makeEar(voice: VoiceInfo, request: VoiceRequest, end: TurnEnd = {}): Ear {
  if (voice.listen === "browser") return recognitionEar({ ...end, seconds: voice.seconds });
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

/** The people told what the browser's recognition does with what they say, on this device. */
const TOLD = "whispmind-voice-told";

function told(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(TOLD) ?? "[]");
    return Array.isArray(kept) ? kept.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Whether a question comes before the first use here (see `agreed`). */
export const asksFirst = (voice: VoiceInfo) => voice.listen === "browser" && !told().includes(keptFor() ?? "");

/** Tells a person once, before the first use, where the browser may take what they say. False when they'd rather not. */
export async function agreed(voice: VoiceInfo): Promise<boolean> {
  if (!asksFirst(voice)) return true;
  if (!(await askConfirm(t("ai.voice.consent"), { confirmLabel: t("ai.voice.consentOk") }))) return false;
  try {
    localStorage.setItem(TOLD, JSON.stringify([...told(), keptFor() ?? ""].slice(-50)));
  } catch {
    // Not remembered: told again the next time.
  }
  return true;
}
