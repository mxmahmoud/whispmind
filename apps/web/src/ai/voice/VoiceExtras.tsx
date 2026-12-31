import { useQueryClient } from "@tanstack/react-query";
import { t, type AdminPluginInfo } from "@whispmind/shared";
import { pluginFetch } from "../../plugins/registry";
import type { VoiceRequest } from "./means";
import { VoiceFailures, VoiceModels } from "./VoiceModels";
import { useVoiceSetup } from "./VoiceStatus";
import { VoiceTry } from "./VoiceTry";

/** The settings that say which service is meant, and with which key. */
const PLACES = { listen: ["voiceAddress", "voiceKey"], speak: ["voiceSpeechAddress", "voiceSpeechKey", "voiceAddress", "voiceKey"] };

const request: VoiceRequest = (path, init) => pluginFetch("assistant", path, init);

export interface VoiceExtrasProps {
  /** The setting it stands below, and what that is called. */
  at: string;
  label: string;
  /** Whether the settings are on screen: they stay drawn while they are closed. */
  shown: boolean;
  saved: AdminPluginInfo["values"];
  /** The changes not saved yet. */
  typed: Record<string, unknown>;
  /** Fills the setting in, or another one (`key`). */
  onChoose: (value: string, key?: string) => void;
  /** What is read again once the settings are saved. */
  queryKey: readonly unknown[];
}

/** Below some of the assistant's settings of the voice: the models a speech service has, which of them failed lately, and a try of the services. */
export function VoiceExtras({ at, label, shown, saved, typed, onChoose, queryKey }: VoiceExtrasProps) {
  const voice = useVoiceSetup(queryKey);
  const qc = useQueryClient();
  if (!voice) return null;
  if (at === "voiceName") {
    const unsaved = Object.keys(typed).some((key) => key.startsWith("voice"));
    // What a try has shown of the models stands above it.
    return <VoiceTry voice={voice} request={request} unsaved={unsaved} shown={shown} onTried={() => void qc.invalidateQueries({ queryKey: [...queryKey, "voice"] })} />;
  }
  const use = at === "voiceModel" ? "listen" : at === "voiceSpeechModel" ? "speak" : null;
  if (!use) return null;
  const now = (key: string) => (key in typed ? typed[key] : saved[key]) || "";
  const address = (use === "speak" && now("voiceSpeechAddress")) || now("voiceAddress");
  if (!address) return null;
  // The server asks the service as it is saved: a key goes to no address that is only being typed.
  if (PLACES[use].some((key) => key in typed)) return <p className="text-xs text-neutral-500">{t("ai.admin.voiceModelsSave")}</p>;
  if (typeof voice.models?.[use] !== "string") return null;
  return (
    <>
      <VoiceFailures row={voice.rows?.[use] ?? []} />
      <VoiceModels
        // Another address, another list.
        key={String(address)}
        use={use}
        label={label}
        models={String(now(at))}
        voices={String(now("voiceName"))}
        onChoose={(models, voices) => {
          onChoose(models);
          if (voices !== undefined) onChoose(voices, "voiceName");
        }}
      />
    </>
  );
}
