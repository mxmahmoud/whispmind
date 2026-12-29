import { useEffect, useRef } from "react";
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
  /** The setting it stands below, and what that is called. */
  at: string;
  label: string;
  /** Whether the settings are on screen: they stay drawn while they are closed. */
  shown: boolean;
  saved: AdminPluginInfo["values"];
  /** The changes not saved yet. */
  typed: Record<string, unknown>;
  /** Fills the setting in. */
  onChoose: (value: string) => void;
  /** What is read again once the settings are saved. */
  queryKey: readonly unknown[];
}

/** Below some of the assistant's settings of the voice: the models a speech service has, and a try of the services. */
export function VoiceExtras({ at, label, shown, saved, typed, onChoose, queryKey }: VoiceExtrasProps) {
  const voice = useVoiceSetup(queryKey);
  if (!voice) return null;
  if (at === "voiceName") return <VoiceTry voice={voice} request={request} unsaved={Object.keys(typed).some((key) => key.startsWith("voice"))} shown={shown} />;
  const use = at === "voiceModel" ? "listen" : at === "voiceSpeechModel" ? "speak" : null;
  if (!use) return null;
  const now = (key: string) => (key in typed ? typed[key] : saved[key]) || "";
  const address = (use === "speak" && now("voiceSpeechAddress")) || now("voiceAddress");
  if (!address) return null;
  // The server asks the service as it is saved: a key goes to no address that is only being typed.
  if (PLACES[use].some((key) => key in typed)) return <p className="text-xs text-neutral-500">{t("ai.admin.voiceModelsSave")}</p>;
  if (typeof voice.models?.[use] !== "string") return null;
  // Another address, another list.
  return <VoiceModels key={String(address)} use={use} label={label} current={String(now(at))} onChoose={onChoose} />;
}

function VoiceModels({ use, label, current, onChoose }: { use: "listen" | "speak"; label: string; current: string; onChoose: (value: string) => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const choice = useRef<HTMLSelectElement>(null);
  const focused = useRef(false);
  const list = useMutation({
    mutationFn: () => api<{ models: string[] }>(`/plugins/assistant/voice/models?for=${use}`),
    onSuccess: () => void (focused.current = document.activeElement === button.current),
  });
  const names = list.data?.models;
  useEffect(() => {
    // The list takes the place of the button, and the focus with it.
    if (focused.current) choice.current?.focus();
    focused.current = false;
  }, [names]);
  // There are two of each on the page: their names say for which setting.
  const nameOf = (words: string) => `${words} (${label})`;
  return (
    <div data-voice-models={use}>
      {names?.length ? (
        <select
          ref={choice}
          aria-label={nameOf(t("ai.admin.voiceModelsOf", { count: names.length }))}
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
        <Button
          ref={button}
          type="button"
          variant="ghost"
          className="-ms-3 text-start max-md:min-h-11 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
          aria-label={nameOf(t("ai.admin.voiceModels"))}
          // Not turned off while it asks: it would lose the focus.
          aria-disabled={list.isPending || undefined}
          onClick={() => !list.isPending && list.mutate()}
        >
          {list.isPending ? <Loader2 size={16} aria-hidden className="shrink-0 animate-spin motion-reduce:animate-none" /> : <ListChecks size={16} aria-hidden className="shrink-0" />}
          {t("ai.admin.voiceModels")}
        </Button>
      )}
      <div role="status">
        {(list.isPending || names) && (
          <p className="mt-1 text-xs text-neutral-500">{t(!names ? "ai.admin.voiceAsking" : names.length ? "ai.admin.voiceModelsAll" : "ai.admin.voiceModelsNone")}</p>
        )}
        <ErrorText error={list.error} />
      </div>
    </div>
  );
}
