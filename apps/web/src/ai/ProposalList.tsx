import { useEffect, useId, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { t, type AiProposalCell, type AiProposalChange, type AiProposalPreview, type AiRunProposalView, type CellValue, type MessageKey } from "@whispmind/shared";
import { Button, ErrorText } from "../components/ui";
import { Markdown } from "../components/Markdown";
import { formatValue } from "../database/format";
import { ApiError } from "../lib/api";
import { aiRunKey } from "../lib/live";
import { aiRunsApi } from "./api";
import { goToPage } from "./links";
import { Sheet } from "./Sheet";

const TOOLS: Readonly<Record<string, MessageKey>> = {
  create_page: "ai.changes.tool.create_page",
  append_to_page: "ai.changes.tool.append_to_page",
  add_database_row: "ai.changes.tool.add_database_row",
  update_database_row: "ai.changes.tool.update_database_row",
  use_template: "ai.changes.tool.use_template",
};

/** What kind of change a suggestion is, by its tool. */
export const changeName = (tool: string) => t(Object.hasOwn(TOOLS, tool) ? TOOLS[tool]! : "ai.changes.tool.other");

/**
 * Whether a change may be applied straight from the list: nothing would be lost and nothing stands in the way.
 * Otherwise its preview is shown first, so that emptying or replacing something never passes for adding it.
 */
export const appliesAtOnce = (preview: Pick<AiProposalPreview, "overwrites" | "problem" | "changes">) =>
  !preview.problem &&
  preview.overwrites === 0 &&
  preview.changes.every((c) => c.kind !== "cells" || c.cells.every((cell) => cell.effect !== "replace" && cell.effect !== "clear"));

export interface ProposalListProps {
  runId: string;
  proposals: readonly AiRunProposalView[];
  /** The run read web pages: what it suggests is said to rest on them. */
  web?: boolean;
  /** AI runs are turned off: the suggestions are only there to read. */
  locked?: boolean;
}

/**
 * The changes a run suggests. Nothing changes until its owner applies one: each can be looked at first, applied or
 * dismissed, and the server checks their rights again.
 */
export function ProposalList({ runId, proposals, web, locked = false }: ProposalListProps) {
  const title = useId();
  if (!proposals.length) return null;
  return (
    <section aria-labelledby={title} className="space-y-2" data-ai-changes>
      <p id={title} className="font-medium">
        {t("ai.changes.title", { count: proposals.length })}
      </p>
      {web && <p className="text-xs text-amber-700 dark:text-amber-400">{t("ai.changes.web")}</p>}
      {locked && proposals.some((p) => p.status === "open") && <p className="text-xs text-neutral-500">{t("ai.changes.off")}</p>}
      <ul className="space-y-2">
        {proposals.map((p) => (
          <Proposal key={p.id} runId={runId} proposal={p} locked={locked} />
        ))}
      </ul>
    </section>
  );
}

/**
 * Gives the focus back after a change was looked at or decided, when it was lost with its button (a button that is
 * switched off or gone drops it): to that button, or to the item once the button can't take it.
 */
export function giveFocusBack(button: HTMLButtonElement, item: HTMLElement | null) {
  const at = document.activeElement;
  if (at && at !== document.body) return;
  (button.isConnected && !button.disabled ? button : item)?.focus();
}

function Proposal({ runId, proposal, locked }: { runId: string; proposal: AiRunProposalView; locked: boolean }) {
  const qc = useQueryClient();
  /** The preview on screen. `changed`: it is shown again because things changed since it was first shown. */
  const [shown, setShown] = useState<{ preview: AiProposalPreview; changed: boolean } | null>(null);
  const preview = shown?.preview;
  const item = useRef<HTMLLIElement>(null);
  /** The button of the list last pressed. */
  const pressed = useRef<HTMLButtonElement | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: aiRunKey(runId) });
  const look = async () => aiRunsApi.proposalPreview(runId, proposal.id);

  const apply = useMutation({
    /** `seen`: the preview on screen. Without one, it is read now and shown instead if anything would be lost. */
    mutationFn: async (seen: AiProposalPreview | null) => {
      const current = seen ?? (await look());
      if (!seen && !appliesAtOnce(current)) return void setShown({ preview: current, changed: false });
      await aiRunsApi.applyProposal(runId, proposal.id, current.revision);
      setShown(null);
      // What was written shows in the lists and databases that are open.
      void qc.invalidateQueries({ queryKey: ["database"] });
      void qc.invalidateQueries({ queryKey: ["pages"] });
    },
    onError: async (e) => {
      // Something changed since it was looked at: it is shown again as things are now.
      if (e instanceof ApiError && (e.code === "proposal_changed" || e.code === "proposal_overwrites")) {
        const now = await look().catch(() => null);
        setShown(now && { preview: now, changed: true });
      }
    },
    onSettled: refresh,
  });
  const dismiss = useMutation({
    mutationFn: () => aiRunsApi.dismissProposal(runId, proposal.id),
    onSuccess: () => setShown(null),
    onSettled: refresh,
  });
  const show = useMutation({
    mutationFn: look,
    onSuccess: (p) => setShown({ preview: p, changed: false }),
  });

  const close = () => {
    setShown(null);
    // What went wrong was about what the dialog showed.
    apply.reset();
    dismiss.reset();
  };
  const busy = apply.isPending || dismiss.isPending;
  const error = apply.error ?? dismiss.error ?? show.error;
  const settled = !busy && !show.isPending && !preview;
  useEffect(() => {
    if (!settled || !pressed.current) return;
    giveFocusBack(pressed.current, item.current);
    pressed.current = null;
  }, [settled]);
  const press = (button: HTMLButtonElement, act: () => void) => {
    pressed.current = button;
    act();
  };
  return (
    <li ref={item} tabIndex={-1} className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/60">
      <ProposalItem
        proposal={proposal}
        locked={locked}
        busy={busy || show.isPending}
        error={preview ? null : error}
        onPreview={(button) => press(button, () => show.mutate())}
        onApply={(button) => press(button, () => apply.mutate(null))}
        onDismiss={(button) => press(button, () => dismiss.mutate())}
      />
      {preview && (
        <Sheet title={changeName(proposal.tool)} onClose={close} wide>
          <ProposalPreviewBody preview={preview} />
          {shown.changed && (
            <p role="alert" className="mt-2 text-sm text-amber-700 dark:text-amber-400">
              {t("ai.changes.changedSince")}
            </p>
          )}
          <ErrorText error={error} />
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close}>
              {t("common.close")}
            </Button>
            {proposal.status === "open" && (
              <>
                <Button type="button" variant="ghost" disabled={busy} onClick={() => dismiss.mutate()}>
                  {t("ai.changes.dismiss")}
                </Button>
                <Button type="button" variant={preview.overwrites ? "danger" : "primary"} disabled={busy || !!preview.problem} onClick={() => apply.mutate(preview)}>
                  {preview.overwrites ? t("ai.changes.applyReplace") : t("ai.changes.apply")}
                </Button>
              </>
            )}
          </div>
        </Sheet>
      )}
    </li>
  );
}

/** One suggestion in the list: what it is, the model's line about it (plain text), and what was done with it. */
export function ProposalItem({
  proposal,
  locked,
  busy,
  error,
  onPreview,
  onApply,
  onDismiss,
}: {
  proposal: AiRunProposalView;
  locked?: boolean;
  busy: boolean;
  error: unknown;
  onPreview: (button: HTMLButtonElement) => void;
  onApply: (button: HTMLButtonElement) => void;
  onDismiss: (button: HTMLButtonElement) => void;
}) {
  const open = proposal.status === "open";
  const small = "px-2 py-1 text-xs";
  return (
    <div className="rounded-md border border-neutral-200 p-2 dark:border-neutral-700" data-proposal={proposal.status}>
      <p className="font-medium">{changeName(proposal.tool)}</p>
      {proposal.summary && <p className="break-words text-neutral-600 dark:text-neutral-400">{proposal.summary}</p>}
      {!open && (
        <p className={`text-xs ${proposal.status === "failed" ? "text-red-600" : "text-neutral-500"}`}>
          {t(`ai.changes.status.${proposal.status as "applying" | "applied" | "dismissed" | "failed"}`)}
          {proposal.error && `: ${proposal.error}`}
          {proposal.appliedRef && (
            <>
              {" "}
              <a
                href={`/page/${encodeURIComponent(proposal.appliedRef)}`}
                className="text-blue-700 underline dark:text-blue-400"
                onClick={(e) => {
                  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                  e.preventDefault();
                  goToPage(`/page/${encodeURIComponent(proposal.appliedRef!)}`);
                }}
              >
                {t("common.open")}
              </a>
            </>
          )}
        </p>
      )}
      {open && !locked && (
        <div className="mt-1 flex flex-wrap gap-1">
          <Button type="button" variant="ghost" className={small} disabled={busy} onClick={(e) => onPreview(e.currentTarget)}>
            {t("ai.changes.preview")}
          </Button>
          <Button type="button" className={small} disabled={busy} onClick={(e) => onApply(e.currentTarget)}>
            {t("ai.changes.apply")}
          </Button>
          <Button type="button" variant="ghost" className={small} disabled={busy} onClick={(e) => onDismiss(e.currentTarget)}>
            {t("ai.changes.dismiss")}
          </Button>
        </div>
      )}
      <ErrorText error={error} />
    </div>
  );
}

/** A cell's value as it reads; "empty" when there is none. A checkbox says yes or no: unticked is a value. */
function cellText(cell: AiProposalCell, value: CellValue): string {
  if (cell.property.type === "checkbox" && typeof value === "boolean") return t(value ? "common.yes" : "common.no");
  const text = formatValue(cell.property, value, {});
  return text === "" ? t("ai.changes.empty") : text;
}

/** The place, the changes and the warnings of a suggestion. */
export function ProposalPreviewBody({ preview }: { preview: AiProposalPreview }) {
  const { place } = preview;
  return (
    <div className="space-y-3 text-sm">
      {preview.web && <p className="text-xs text-amber-700 dark:text-amber-400">{t("ai.changes.web")}</p>}
      {place && (
        <p>
          <span className="text-neutral-500">{t(`ai.changes.place.${place.kind}`)} </span>
          <span className="font-medium">
            {place.icon} {place.title || t("common.untitled")}
          </span>
        </p>
      )}
      {preview.overwrites > 0 && (
        <p role="alert" className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 p-2 font-medium text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300">
          <AlertTriangle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          {t("ai.changes.overwrites", { count: preview.overwrites })}
        </p>
      )}
      {preview.changes.map((change, i) => (
        <Change key={i} change={change} />
      ))}
      {preview.problem && <p className="text-red-600">{preview.problem}</p>}
    </div>
  );
}

function Change({ change }: { change: AiProposalChange }) {
  const box = "rounded-md border border-neutral-200 p-2 dark:border-neutral-700";
  switch (change.kind) {
    case "page":
      return (
        <div className={box}>
          <p className="mb-1 font-semibold">
            {change.icon} {change.title}
          </p>
          <Markdown text={change.markdown} />
        </div>
      );
    case "append":
      return (
        <div className="space-y-2">
          {change.end && (
            <div>
              <p className="text-xs text-neutral-500">{t("ai.changes.pageEnds")}</p>
              <p className="break-words whitespace-pre-wrap text-neutral-500">{change.end}</p>
            </div>
          )}
          <div>
            <p className="text-xs text-neutral-500">{t("ai.changes.added")}</p>
            <div className={box}>
              <Markdown text={change.markdown} />
            </div>
          </div>
        </div>
      );
    case "row":
      return (
        <div className={box}>
          <dl className="grid grid-cols-[minmax(6rem,auto)_1fr] gap-x-3 gap-y-1">
            {change.cells.map((cell) => (
              <div key={cell.property.id} className="contents">
                <dt className="text-neutral-500">{cell.property.name}</dt>
                <dd className="min-w-0 break-words">{cellText(cell, cell.proposed)}</dd>
              </div>
            ))}
          </dl>
          {change.markdown && <Markdown text={change.markdown} className="mt-2" />}
        </div>
      );
    case "cells":
      return (
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="text-xs text-neutral-500">
              <th className="py-1 pr-2 font-normal">{t("ai.changes.column")}</th>
              <th className="py-1 pr-2 font-normal">{t("ai.changes.now")}</th>
              <th className="py-1 font-normal">{t("ai.changes.after")}</th>
            </tr>
          </thead>
          <tbody>
            {change.cells.map((cell) => {
              const lost = cell.effect === "replace" || cell.effect === "clear";
              return (
                <tr key={cell.property.id} data-effect={cell.effect} className={`border-t border-neutral-200 align-top dark:border-neutral-700 ${lost ? "bg-red-50 dark:bg-red-950/50" : ""}`}>
                  <th scope="row" className="py-1 pr-2 font-normal">
                    {cell.property.name}
                    {/* In words as well as in colour. */}
                    {lost && <span className="block text-xs font-medium text-red-700 dark:text-red-300">{t(cell.effect === "clear" ? "ai.changes.emptied" : "ai.changes.replaced")}</span>}
                  </th>
                  <td className="py-1 pr-2 break-words">{lost ? <del>{cellText(cell, cell.current)}</del> : cellText(cell, cell.current)}</td>
                  <td className={`py-1 break-words ${lost ? "font-semibold" : cell.effect === "same" ? "text-neutral-500" : ""}`}>{cellText(cell, cell.proposed)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      );
    case "template":
      return (
        <div className={box}>
          <p className="font-semibold">
            {change.icon} {change.name}
          </p>
          <p className="text-neutral-600 dark:text-neutral-400">{change.description}</p>
          <ul className="mt-1 list-disc pl-5">
            {change.contents.map((c, i) => (
              <li key={i}>
                {c.icon} {c.title || t("common.untitled")}
              </li>
            ))}
          </ul>
          {change.automations > 0 && <p className="mt-1 text-xs text-neutral-500">{t("ai.changes.automationsPaused", { count: change.automations })}</p>}
        </div>
      );
  }
}
