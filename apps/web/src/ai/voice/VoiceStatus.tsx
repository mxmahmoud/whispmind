import { useQuery } from "@tanstack/react-query";
import { t } from "@whispmind/shared";
import { api } from "../../lib/api";
import { canAskMicrophone } from "./ear";
import { useCanRead } from "./ListenButton";
import { hearer, type VoiceInfo } from "./means";
import type { ModelState } from "./rows";

/**
 * What the plugin tells administrators of the voice: also why the speech service can't be used as it is set up, and why the
 * one can't that only reads aloud. `models`: the first model set for each use, "" for none, and the voice that reads; null where
 * no service could be asked. `rows`: all models of each use, in the order they are asked, and why one failed lately.
 */
export type VoiceSetup = VoiceInfo & {
  problem?: string;
  speakProblem?: string;
  models?: { listen: string | null; speak: string | null; voice?: string | null };
  rows?: { listen: ModelState[]; speak: ModelState[] };
};

const PROBLEMS = ["bad_address", "no_key", "no_model", "password_address"] as const;
const problemText = (code: string | undefined) => {
  const problem = PROBLEMS.find((p) => p === code);
  return problem && t(`ai.admin.voiceProblem.${problem}`);
};

/**
 * Whether the voice chat works as it is set up, and what is missing when it doesn't. `reads`: something can read answers
 * aloud on this device, which needs no microphone. `phone`: the page is open in the Android app, and the phone hears.
 */
export function voiceStatus(voice: VoiceSetup, secure: boolean, reads: boolean, phone = false): { ok: boolean; text: string } {
  const all = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(" ");
  const problem = problemText(voice.problem);
  const unread = problemText(voice.speakProblem);
  // With another service for reading aloud, it is said which of the two is meant.
  const wrong = problem && (voice.speakHost || unread) ? t("ai.admin.voiceForListening", { problem }) : problem;
  // How answers are read aloud, where that isn't by the service that understands.
  const reading = unread
    ? all(t("ai.admin.voiceForReading", { problem: unread }), t(reads ? "ai.admin.voiceDeviceReads" : "ai.admin.voiceNoVoice"))
    : voice.speakHost
      ? t("ai.admin.voiceReads", { host: voice.speakHost })
      : !reads && t(wrong ? "ai.admin.voiceNoVoice" : "ai.admin.voiceSilent");
  const ok = !wrong && !unread;
  if (!voice.listen) return { ok: false, text: all(wrong ? all(t("ai.admin.voiceIsOff"), wrong) : t("ai.admin.voiceOff"), reading) };
  if (phone) return { ok, text: all(wrong, t("ai.admin.voicePhone"), reading) };
  const on = voice.listen === "service" ? t("ai.admin.voiceService", { host: voice.host ?? "" }) : t("ai.admin.voiceBrowser");
  const inApp = (voice.own || voice.listen === "browser") && t("ai.admin.voiceInApp");
  return { ok: ok && secure, text: all(wrong, on, !secure && t("ai.admin.voiceHttps"), !secure && inApp, reading) };
}

/** The voice as it is saved. `queryKey`: what is read again once the settings are saved. */
export const useVoiceSetup = (queryKey: readonly unknown[]) =>
  useQuery({ queryKey: [...queryKey, "voice"], queryFn: () => api<{ voice?: VoiceSetup }>("/plugins/assistant/info"), retry: false }).data?.voice;

/** In the assistant's settings. */
export function VoiceStatus({ queryKey }: { queryKey: readonly unknown[] }) {
  const voice = useVoiceSetup(queryKey);
  const reads = useCanRead(voice);
  if (!voice) return null;
  const { ok, text } = voiceStatus(voice, canAskMicrophone(), reads, hearer(voice) === "phone");
  return (
    <span className={`mt-1 block ${ok ? "text-neutral-500 dark:text-neutral-400" : "text-amber-700 dark:text-amber-400"}`} data-voice-status={ok ? "on" : "off"}>
      {text}
    </span>
  );
}
