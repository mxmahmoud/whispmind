import { useEffect, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { ListChecks, Loader2, X } from "lucide-react";
import { dateTimeFormat, isMessageKey, t, timeOptions } from "@whispmind/shared";
import { api } from "../../lib/api";
import { Button, ErrorText } from "../../components/ui";
import { MOST_MODELS, NO_VOICE, modelsOf, rowOf, voicesOf, withModel, type Failure, type ModelEntry, type ModelState } from "./rows";

/** A model of a service: whether it costs nothing, and its voices, where the service says so. */
interface Offered {
  name: string;
  free?: boolean;
  voices?: string[];
}

const SELECT =
  "w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-neutral-500 max-md:min-h-11 disabled:opacity-60 dark:border-neutral-700 dark:bg-neutral-800";
const HINT = "text-xs text-neutral-500 dark:text-neutral-400";
const WARNING = "text-xs text-amber-700 [overflow-wrap:anywhere] dark:text-amber-400";

/**
 * Below a setting for models: at a press, those that the service has, to add one after the other. Then each of the row stands there with
 * its voice, to be taken out again. `models` and `voices` are the two settings as they stand in the fields, saved or not.
 */
export function VoiceModels({
  use,
  label,
  models,
  voices,
  onChoose,
}: {
  use: "listen" | "speak";
  label: string;
  models: string;
  voices: string;
  /** Fills the settings in; the voices only where they change with it. */
  onChoose: (models: string, voices?: string) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const choice = useRef<HTMLSelectElement>(null);
  const focused = useRef(false);
  const list = useMutation({
    // An older server gives only the names.
    mutationFn: async () => {
      const said = await api<{ models: string[]; list?: Offered[]; fits?: boolean }>(`/plugins/assistant/voice/models?for=${use}`);
      return { offered: said.list ?? said.models.map((name): Offered => ({ name })), fits: !!said.fits };
    },
    onSuccess: () => void (focused.current = document.activeElement === button.current),
  });
  const offered = list.data?.offered;
  useEffect(() => {
    // The list takes the place of the button, and the focus with it.
    if (focused.current) choice.current?.focus();
    focused.current = false;
  }, [offered]);
  // There are two of each on the page: their names say for which setting.
  const nameOf = (words: string) => `${words} (${label})`;
  const row = rowOf(models, use === "speak" ? voices : "");
  const full = row.length >= MOST_MODELS;
  const change = (next: ModelEntry[]) => {
    const spoken = voicesOf(next);
    onChoose(modelsOf(next), use === "speak" && spoken !== voices ? spoken : undefined);
  };
  const add = (model: string) => model && !row.some((one) => one.model === model) && change(withModel(row, model));
  const options = (some: Offered[]) =>
    some.map(({ name }) => (
      <option key={name} value={name}>
        {name}
      </option>
    ));
  const free = offered?.filter((one) => one.free) ?? [];
  /** Whether there is a list of voices to choose from for a model. */
  const voicesFor = (model: string) => !!offered?.find(({ name }) => name === model)?.voices?.length;
  const total = offered?.length ?? 0;
  const choose = full ? t("ai.admin.voiceModelsFull", { max: MOST_MODELS }) : row.length ? t("ai.admin.voiceModelsMore", { total }) : t("ai.admin.voiceModelsOf", { count: total });
  return (
    <div data-voice-models={use}>
      {offered?.length ? (
        <>
          <select ref={choice} aria-label={nameOf(choose)} className={SELECT} disabled={full} value="" onChange={(e) => add(e.target.value)}>
            <option value="">{choose}</option>
            {free.length ? (
              <>
                <optgroup label={t("ai.admin.voiceModelsFree")}>{options(free)}</optgroup>
                <optgroup label={t("ai.admin.voiceModelsPaid")}>{options(offered.filter((one) => !one.free))}</optgroup>
              </>
            ) : (
              options(offered)
            )}
          </select>
          {row.length > 1 && <p className={`mt-2 ${HINT}`}>{t("ai.admin.voiceModelsRow")}</p>}
          {row.length > 0 && (
            <ol aria-label={nameOf(t("ai.admin.voiceModelsRow"))} className="mt-1 divide-y divide-neutral-200 rounded-md border border-neutral-200 px-3 text-sm dark:divide-neutral-800 dark:border-neutral-800">
              {row.map((one, i) => (
                <ModelLine
                  key={one.model}
                  place={i + 1}
                  entry={one}
                  offered={offered.find(({ name }) => name === one.model)}
                  speaks={use === "speak"}
                  onVoice={(voice) => change(row.map((other) => (other === one ? { ...one, voice } : other)))}
                  onRemove={() => {
                    change(row.filter((other) => other !== one));
                    // Its button goes with it.
                    choice.current?.focus();
                  }}
                />
              ))}
            </ol>
          )}
          {use === "speak" && row.some(({ model, voice }) => !voicesFor(model) && (voice === "" || voice === NO_VOICE)) && (
            <p className={`mt-1 ${HINT}`}>{t("ai.admin.voiceModelVoiceType")}</p>
          )}
        </>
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
        {(list.isPending || offered) && (
          <p className={`mt-1 ${HINT}`}>
            {t(!offered ? "ai.admin.voiceAsking" : !offered.length ? "ai.admin.voiceModelsNone" : list.data?.fits ? "ai.admin.voiceModelsFit" : "ai.admin.voiceModelsAll")}
            {free.length > 0 && ` ${t("ai.admin.voiceModelsShare")}`}
          </p>
        )}
        <ErrorText error={list.error} />
      </div>
    </div>
  );
}

function ModelLine({
  place,
  entry: { model, voice },
  offered,
  speaks,
  onVoice,
  onRemove,
}: {
  place: number;
  entry: ModelEntry;
  /** What the service says of it; absent: it isn't in its list. */
  offered?: Offered;
  speaks: boolean;
  onVoice: (voice: string) => void;
  onRemove: () => void;
}) {
  const known = offered?.voices ?? [];
  const chosen = voice === NO_VOICE || known.includes(voice) ? voice : "";
  return (
    <li className="py-1.5" data-voice-model={model}>
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          {place}. <bdi>{model}</bdi>
          {offered?.free && (
            <span className="ms-2 inline-block rounded bg-green-100 px-1.5 text-xs text-green-800 dark:bg-green-950 dark:text-green-300">{t("ai.admin.voiceModelFree")}</span>
          )}
        </span>
        <button
          type="button"
          aria-label={t("ai.admin.voiceModelRemove", { model })}
          title={t("ai.admin.voiceModelRemove", { model })}
          className="-me-2 inline-flex shrink-0 items-center justify-center rounded p-1.5 text-neutral-500 outline-none hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-neutral-400/60 max-md:min-h-11 max-md:min-w-11 dark:text-neutral-400 dark:hover:bg-neutral-800"
          onClick={onRemove}
        >
          <X size={16} aria-hidden />
        </button>
      </div>
      {!offered && <p className={WARNING}>{t("ai.admin.voiceModelUnknown")}</p>}
      {speaks && known.length > 0 && (
        <select aria-label={t("ai.admin.voiceModelVoice", { model })} className={`mt-1 mb-1 ${SELECT}`} value={chosen} onChange={(e) => onVoice(e.target.value)}>
          {!chosen && <option value="">{voice ? t("ai.admin.voiceModelVoiceOther", { voice }) : t("ai.admin.voiceModelVoiceChoose")}</option>}
          {known.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
          <option value={NO_VOICE}>{t("ai.admin.voiceModelVoiceNone")}</option>
        </select>
      )}
    </li>
  );
}

const DAY_MS = 24 * 3_600_000;
/** A time of today, or with its day where that is another one. */
const timeOf = (ms: number) =>
  dateTimeFormat({ ...(new Date(ms).toDateString() === new Date().toDateString() && Math.abs(ms - Date.now()) < DAY_MS ? {} : { day: "numeric", month: "short" }), ...timeOptions() }).format(ms);

/** A failure in a sentence or two: when, why, and what happens now. */
export function failureText(model: string, { at, why, status, until, over }: Failure): string {
  const key = `ai.admin.voiceWhy.${why}`;
  const reason = t(isMessageKey(key) ? key : "ai.admin.voiceWhy.refused");
  const time = timeOf(at);
  const said = t("ai.admin.voiceFailed", { model, time, why: status ? `${reason} (HTTP ${status})` : reason });
  // Within the same minute, there is nothing to wait for.
  const next = until && timeOf(until) !== time ? t("ai.admin.voiceFailedUntil", { time: timeOf(until) }) : over ? t("ai.admin.voiceFailedOver") : "";
  return next ? `${said} ${next}` : said;
}

/** Which models of a row failed lately. A limit of all the free ones is said once. */
export function VoiceFailures({ row }: { row: ModelState[] }) {
  const failed = row.flatMap(({ model, failed }) => (failed ? [{ model, failed }] : []));
  const shown = failed.filter(({ failed: { why } }, i) => !why.startsWith("free_") || failed.findIndex((other) => other.failed.why === why) === i);
  if (!shown.length) return null;
  return (
    <ul className="space-y-1" data-voice-failures>
      {shown.map(({ model, failed }) => (
        <li key={model} className={failed.over ? `${HINT} [overflow-wrap:anywhere]` : WARNING}>
          {failureText(model, failed)}
        </li>
      ))}
    </ul>
  );
}
