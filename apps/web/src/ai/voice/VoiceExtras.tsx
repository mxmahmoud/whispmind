import { useMutation } from "@tanstack/react-query";
import { ListChecks, Loader2 } from "lucide-react";
import { t, type AdminPluginInfo } from "@whispmind/shared";
import { api } from "../../lib/api";
import { pluginFetch } from "../../plugins/registry";
import { Button, ErrorText } from "../../components/ui";
import type { VoiceRequest } from "./means";
import { useVoiceSetup } from "./VoiceStatus";
import { VoiceTry } from "./VoiceTry";

/** The settings that say which service is meant, and with which key. */
const PLACES = { listen: ["voiceAddress", "voiceKey"], speak: ["voiceSpeechAddress", "voiceSpeechKey", "voiceAddress", "voiceKey"] };

const request: VoiceRequest = (path, init) => pluginFetch("assistant", path, init);

export interface VoiceExtrasProps {
  /** The setting it stands below. */
  at: string;
  saved: AdminPluginInfo["values"];
  /** The changes not saved yet. */
  typed: Record<string, unknown>;
  /** Fills the setting in. */
  onChoose: (value: string) => void;
  /** What is read again once the settings are saved. */
  queryKey: readonly unknown[];
}

/** Below some of the assistant's settings of the voice: the models a speech service has, and a try of the services. */
export function VoiceExtras({ at, saved, typed, onChoose, queryKey }: VoiceExtrasProps) {
  const voice = useVoiceSetup(queryKey);
  if (!voice) return null;
  if (at === "voiceName") return <VoiceTry voice={voice} request={request} unsaved={Object.keys(typed).some((key) => key.startsWith("voice"))} />;
  const use = at === "voiceModel" ? "listen" : at === "voiceSpeechModel" ? "speak" : null;
  if (!use) return null;
  const now = (key: string) => (key in typed ? typed[key] : saved[key]) || "";
  const address = (use === "speak" && now("voiceSpeechAddress")) || now("voiceAddress");
  if (!address) return null;
  // The server asks the service as it is saved: a key goes to no address that is only being typed.
  if (PLACES[use].some((key) => key in typed)) return <p className="text-xs text-neutral-500">{t("ai.admin.voiceModelsSave")}</p>;
  if (typeof voice.models?.[use] !== "string") return null;
  // Another address, another list.
  return <VoiceModels key={String(address)} use={use} current={String(now(at))} onChoose={onChoose} />;
}

function VoiceModels({ use, current, onChoose }: { use: "listen" | "speak"; current: string; onChoose: (value: string) => void }) {
  const list = useMutation({ mutationFn: () => api<{ models: string[] }>(`/plugins/assistant/voice/models?for=${use}`) });
  const names = list.data?.models;
  return (
    <div data-voice-models={use}>
      {names?.length ? (
        <select
          aria-label={t("ai.admin.voiceModelsOf", { count: names.length })}
          className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-neutral-500 max-md:min-h-11 dark:border-neutral-700 dark:bg-neutral-800"
          value={names.includes(current) ? current : ""}
          onChange={(e) => e.target.value && onChoose(e.target.value)}
        >
          <option value="">{t("ai.admin.voiceModelsOf", { count: names.length })}</option>
          {names.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      ) : (
        <Button type="button" variant="ghost" className="-ml-3 max-md:min-h-11" disabled={list.isPending} onClick={() => list.mutate()}>
          {list.isPending ? <Loader2 size={16} aria-hidden className="animate-spin motion-reduce:animate-none" /> : <ListChecks size={16} aria-hidden />}
          {t("ai.admin.voiceModels")}
        </Button>
      )}
      <div role="status">
        {names && !names.length && <p className="text-xs text-neutral-500">{t("ai.admin.voiceModelsNone")}</p>}
        <ErrorText error={list.error} />
      </div>
    </div>
  );
}
