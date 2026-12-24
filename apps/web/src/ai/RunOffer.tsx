import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { aiStepKey, AI_RUN_DEPTHS, currentLocale, t, type AiInfo, type AiRunPreview } from "@whispmind/shared";
import { Button, ErrorText } from "../components/ui";
import { isRunsOff } from "./api";
import { runAvailability, runChoice, startChoice, type RunChoice } from "./availability";
import { EffortPicker, effortName } from "./EffortPicker";
import { useAiInfo, useRunPreview } from "./hooks";
import { Sheet, useNarrow } from "./Sheet";

export interface RunOfferProps {
  /** The request, as the person wrote it. */
  question: string;
  /** The page the chat is about, and whether only it (with what is under it) is to be read. */
  page: { id: string } | null;
  scope: "page" | "all";
  /** Whether the person may edit what the changes would be about: only then may changes be suggested. */
  canEdit: boolean;
  /** The choice to begin with (the composer's depth, the last effort…). */
  initial?: Partial<RunChoice>;
  /** `dontAskAgain`: the person ticked it for this conversation (consentMemory, needsConsent). */
  onStart: (choice: RunChoice & { dontAskAgain: boolean }) => void | Promise<unknown>;
  onCancel: () => void;
}

/**
 * The consent asked before a run: its steps, what it may read, what it may cost, and Start or Cancel. A card of the
 * conversation; on a phone, a dialog that takes the screen. Nothing is sent to a model to draw it.
 */
export function RunOffer(props: RunOfferProps) {
  const info = useAiInfo();
  const narrow = useNarrow();
  const [wanted, setWanted] = useState<Partial<RunChoice>>(props.initial ?? {});
  const [dontAskAgain, setDontAskAgain] = useState(false);
  const [starting, setStarting] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);
  const choice = runChoice(wanted, info.data, props.canEdit);
  const question = props.question.trim();
  const scope = props.page ? props.scope : "all";
  const preview = useRunPreview(
    info.data?.available && question
      ? {
          request: {
            question: question.slice(0, 20_000),
            page: props.page && { id: props.page.id },
            scope,
            depth: choice.depth,
            web: choice.web,
            proposals: choice.proposals,
          },
          effort: choice.effort === "default" ? undefined : choice.effort,
          locale: currentLocale(),
        }
      : null,
  );

  const error = failed ?? info.error ?? preview.error;
  // Turned off since they were offered: what is offered is read again, and the card says why nothing can be started.
  const off = isRunsOff(error);
  const { refetch } = info;
  useEffect(() => {
    if (off) void refetch();
  }, [off, refetch]);

  const start = async () => {
    setStarting(true);
    setFailed(null);
    try {
      await props.onStart(startChoice(choice, dontAskAgain));
    } catch (e) {
      setFailed(e);
    } finally {
      setStarting(false);
    }
  };

  const body = (
    <RunOfferCard
      info={info.data}
      preview={preview.data}
      loading={info.isPending || (preview.isFetching && !preview.data)}
      error={error}
      scope={scope}
      canEdit={props.canEdit}
      choice={choice}
      onChoice={(next) => setWanted((w) => ({ ...w, ...next }))}
      dontAskAgain={dontAskAgain}
      onDontAskAgain={setDontAskAgain}
      starting={starting}
      onStart={() => void start()}
      onCancel={props.onCancel}
      framed={!narrow}
    />
  );
  return narrow ? (
    <Sheet title={t("ai.consent.title")} onClose={props.onCancel}>
      {body}
    </Sheet>
  ) : (
    body
  );
}

export interface RunOfferCardProps {
  info: AiInfo | null | undefined;
  preview: AiRunPreview | undefined;
  loading: boolean;
  error: unknown;
  scope: "page" | "all";
  canEdit: boolean;
  choice: RunChoice;
  onChoice: (next: Partial<RunChoice>) => void;
  dontAskAgain: boolean;
  onDontAskAgain: (value: boolean) => void;
  starting: boolean;
  onStart: () => void;
  onCancel: () => void;
  /** A card of its own, with its title; without, it sits in a dialog that has one. */
  framed: boolean;
}

/** What the consent shows, from what it is given. */
export function RunOfferCard(props: RunOfferCardProps) {
  const { info, preview, choice, onChoice, scope, framed } = props;
  const title = useId();
  const card = useRef<HTMLDivElement>(null);
  // It was asked for by a click: the focus goes to it. In a dialog, the dialog does that.
  useEffect(() => {
    if (framed) card.current?.focus({ preventScroll: true });
  }, [framed]);
  const { offered, blocked } = runAvailability(info);
  // No info at all (null): AI runs are turned off, for everyone or for guests.
  const unavailable = info !== undefined && !offered;
  const budget = info?.budget;

  const keys = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !framed) return;
    // Only the card goes, not the panel around it.
    e.preventDefault();
    e.stopPropagation();
    props.onCancel();
  };

  return (
    <div
      ref={card}
      role="group"
      aria-labelledby={framed ? title : undefined}
      aria-label={framed ? undefined : t("ai.consent.title")}
      tabIndex={-1}
      onKeyDown={keys}
      data-ai-offer
      className={`space-y-3 text-sm outline-none ${framed ? "rounded-lg border border-neutral-200 bg-white p-3 dark:border-neutral-700 dark:bg-neutral-900" : ""}`}
    >
      {framed && (
        <p id={title} className="font-semibold">
          {t("ai.consent.title")}
        </p>
      )}
      {unavailable ? (
        <p role="alert">{t(info ? "error.aiUnavailable" : "ai.runError.runs_off")}</p>
      ) : (
        <>
          <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <legend className="mb-1 font-medium">{t("ai.mode.depth")}</legend>
            {AI_RUN_DEPTHS.map((depth) => (
              <label key={depth} className="inline-flex items-center gap-1.5">
                <input type="radio" name={`${title}-depth`} checked={choice.depth === depth} onChange={() => onChoice({ depth })} />
                {t(`ai.depth.${depth}`)}
              </label>
            ))}
          </fieldset>

          {preview && (
            <div>
              <p className="font-medium">{t("ai.consent.steps")}</p>
              {/* Room for numbers of two digits: what hangs out is cut in the dialog of a phone. */}
              <ol className="mt-1 list-decimal pl-7 text-neutral-600 dark:text-neutral-400">
                {preview.steps.map((step, i) => (
                  <li key={i}>{t(aiStepKey(step.kind))}</li>
                ))}
              </ol>
            </div>
          )}

          <div>
            <p className="font-medium">{t("ai.consent.reads")}</p>
            <ul className="mt-1 list-disc pl-5 text-neutral-600 dark:text-neutral-400">
              <li>{t(scope === "page" ? "ai.consent.readsPage" : "ai.consent.readsAll")}</li>
              <li>{t("ai.consent.readsHelp")}</li>
              {choice.web && <li>{t("ai.consent.readsWeb", { host: preview?.searchHost ?? info?.searchHost ?? "" })}</li>}
            </ul>
          </div>

          <div className="space-y-1">
            {info?.web && (
              <label className="flex items-start gap-2">
                <input type="checkbox" role="switch" className="mt-1" checked={choice.web} onChange={(e) => onChoice({ web: e.target.checked })} />
                <span>
                  {t("ai.consent.web")}
                  {choice.web && <span className="block text-xs text-neutral-500">{t("ai.consent.webNote", { host: preview?.searchHost ?? info.searchHost ?? "" })}</span>}
                </span>
              </label>
            )}
            {props.canEdit && (
              <label className="flex items-start gap-2">
                <input type="checkbox" role="switch" className="mt-1" checked={choice.proposals} onChange={(e) => onChoice({ proposals: e.target.checked })} />
                <span>
                  {t("ai.consent.changes")}
                  {choice.proposals && <span className="block text-xs text-neutral-500">{t("ai.consent.changesNote")}</span>}
                </span>
              </label>
            )}
          </div>

          {info && info.efforts.length > 1 ? (
            <EffortPicker efforts={info.efforts} value={choice.effort} standard={info.effort} onChange={(effort) => onChoice({ effort })} />
          ) : (
            preview && preview.effort !== "default" && <p>{t("ai.effort.used", { level: effortName(preview.effort) })}</p>
          )}

          <div className="text-xs text-neutral-500" data-ai-estimate>
            {preview && (
              <p>
                {t("ai.consent.estimate", {
                  calls: preview.minCalls === preview.maxCalls ? String(preview.maxCalls) : `${preview.minCalls}–${preview.maxCalls}`,
                  minutes: Math.max(1, Math.round(preview.maxMs / 60_000)),
                })}
              </p>
            )}
            {budget && budget.limit > 0 && (
              <p>{t(budget.scope === "server" ? "ai.consent.requestsAll" : "ai.consent.requests", { used: budget.used, limit: budget.limit })}</p>
            )}
            {info && <p>{t("ai.consent.runs", { used: info.usage.usedDay, limit: info.usage.perDay })}</p>}
          </div>

          {!choice.web && (
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={props.dontAskAgain} onChange={(e) => props.onDontAskAgain(e.target.checked)} />
              {t("ai.consent.dontAsk")}
            </label>
          )}
        </>
      )}

      {props.loading && <p className="text-neutral-500">{t("common.loading")}</p>}
      {blocked && <p className="text-red-600">{blocked}</p>}
      {!unavailable && <ErrorText error={props.error} />}
      <div className="flex justify-end gap-2 touch:[&>button]:min-h-11">
        <Button type="button" variant="ghost" onClick={props.onCancel}>
          {t("common.cancel")}
        </Button>
        <Button type="button" onClick={props.onStart} disabled={!offered || !!blocked || !preview || props.starting}>
          {t("ai.consent.start")}
        </Button>
      </div>
    </div>
  );
}
