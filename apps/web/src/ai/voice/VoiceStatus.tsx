import { useQuery } from "@tanstack/react-query";
import { t } from "@whispmind/shared";
import { api } from "../../lib/api";
import { canAskMicrophone } from "./ear";
import { useCanRead } from "./ListenButton";
import { hearer, type VoiceInfo } from "./means";

/** What the plugin tells administrators of the voice: also why the speech service can't be used as it is set up. */
export type VoiceSetup = VoiceInfo & { problem?: string };

const PROBLEMS = ["bad_address", "no_key", "password_address"] as const;

/**
 * Whether the voice chat works as it is set up, and what is missing when it doesn't. `reads`: something can read answers
 * aloud on this device, which needs no microphone. `phone`: the page is open in the Android app, and the phone hears.
 */
export function voiceStatus(voice: VoiceSetup, secure: boolean, reads: boolean, phone = false): { ok: boolean; text: string } {
  const problem = PROBLEMS.find((p) => p === voice.problem);
  const wrong = problem && t(`ai.admin.voiceProblem.${problem}`);
  const silent = !reads && t("ai.admin.voiceSilent");
  const all = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(" ");
  if (!voice.listen) return { ok: false, text: all(wrong ?? t("ai.admin.voiceOff"), silent) };
  if (phone) return { ok: !problem, text: all(wrong, t("ai.admin.voicePhone"), silent) };
  const on = voice.listen === "service" ? t("ai.admin.voiceService", { host: voice.host ?? "" }) : t("ai.admin.voiceBrowser");
  const inApp = (voice.own || voice.listen === "browser") && t("ai.admin.voiceInApp");
  return { ok: !problem && secure, text: all(wrong, on, !secure && t("ai.admin.voiceHttps"), !secure && inApp, silent) };
}

/** In the assistant's settings. `queryKey`: what is read again once they are saved. */
export function VoiceStatus({ queryKey }: { queryKey: readonly unknown[] }) {
  const { data } = useQuery({ queryKey: [...queryKey, "voice"], queryFn: () => api<{ voice?: VoiceSetup }>("/plugins/assistant/info"), retry: false });
  const reads = useCanRead(data?.voice);
  if (!data?.voice) return null;
  const { ok, text } = voiceStatus(data.voice, canAskMicrophone(), reads, hearer(data.voice) === "phone");
  return (
    <span className={`mt-1 block ${ok ? "text-neutral-500 dark:text-neutral-400" : "text-amber-700 dark:text-amber-400"}`} data-voice-status={ok ? "on" : "off"}>
      {text}
    </span>
  );
}
