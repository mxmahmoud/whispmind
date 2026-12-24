import { useQuery } from "@tanstack/react-query";
import { t } from "@whispmind/shared";
import { api } from "../../lib/api";
import { canAskMicrophone } from "./ear";
import type { VoiceInfo } from "./means";

/** What the plugin tells administrators of the voice: also why the speech service can't be used as it is set up. */
export type VoiceSetup = VoiceInfo & { problem?: string };

const PROBLEMS = ["bad_address", "no_key", "password_address"] as const;

/** Whether the voice chat works as it is set up, and what is missing when it doesn't. */
export function voiceStatus(voice: VoiceSetup, secure: boolean): { ok: boolean; text: string } {
  const problem = PROBLEMS.find((p) => p === voice.problem);
  const wrong = problem && t(`ai.admin.voiceProblem.${problem}`);
  if (!voice.listen) return { ok: false, text: wrong ?? t("ai.admin.voiceOff") };
  const on = voice.listen === "service" ? t("ai.admin.voiceService", { host: voice.host ?? "" }) : t("ai.admin.voiceBrowser");
  return { ok: !problem && secure, text: [wrong, on, !secure && t("ai.admin.voiceHttps")].filter(Boolean).join(" ") };
}

/** In the assistant's settings. `queryKey`: what is read again once they are saved. */
export function VoiceStatus({ queryKey }: { queryKey: readonly unknown[] }) {
  const { data } = useQuery({ queryKey: [...queryKey, "voice"], queryFn: () => api<{ voice?: VoiceSetup }>("/plugins/assistant/info"), retry: false });
  if (!data?.voice) return null;
  const { ok, text } = voiceStatus(data.voice, canAskMicrophone());
  return (
    <span className={`mt-1 block ${ok ? "text-neutral-500 dark:text-neutral-400" : "text-amber-700 dark:text-amber-400"}`} data-voice-status={ok ? "on" : "off"}>
      {text}
    </span>
  );
}
