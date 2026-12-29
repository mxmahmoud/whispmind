import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import {
  listText,
  t,
  type AiLeftOut,
  type AiProposalCell,
  type AiProposalChange,
  type AiProposalPlace,
  type AiProposalPreview,
  type AiRunProposalView,
  type CellValue,
  type MessageKey,
} from "@whispmind/shared";
import { Button, ErrorText } from "../components/ui";
import { Markdown } from "../components/Markdown";
import { formatDateString, formatValue } from "../database/format";
import { ApiError, isOfflineError } from "../lib/api";
import { aiRunKey } from "../lib/live";
import { aiRunsApi } from "./api";
import { goToPage } from "./links";
import { Sheet } from "./Sheet";
import { Checking, UndoAll, UndoChange, useLostAnswer } from "./UndoChange";

/** Small grey text, and red text, that can be read in both themes. */
const FAINT = "text-neutral-500 dark:text-neutral-400";
const RED = "text-red-600 dark:text-red-400";

const TOOLS: Readonly<Record<string, MessageKey>> = {
  create_page: "ai.changes.tool.create_page",
  append_to_page: "ai.changes.tool.append_to_page",
  add_database_row: "ai.changes.tool.add_database_row",
  update_database_row: "ai.changes.tool.update_database_row",
  use_template: "ai.changes.tool.use_template",
  trash_row: "ai.changes.tool.trash_row",
  add_reminder: "ai.changes.tool.add_reminder",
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
  /** AI runs are turned off: what waits is only there to read. What was applied can still be undone. */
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
      {locked && proposals.some((p) => p.status === "open") && <p className={`text-xs ${FAINT}`}>{t("ai.changes.off")}</p>}
      <ul className="space-y-2">
        {proposals.map((p) => (
          <Proposal key={p.id} runId={runId} proposal={p} locked={locked} />
        ))}
      </ul>
      <UndoAll answer={runId} proposals={proposals} />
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

export const hasCode = (e: unknown, ...codes: string[]) => e instanceof ApiError && codes.includes(e.code);
/** Things changed since the preview was made: it is shown again, and says so itself. */
export const asksToLookAgain = (e: unknown) => hasCode(e, "proposal_changed", "proposal_overwrites");
/** Decided already, by a second press or in another tab, is no failure: the item then shows what became of it. */
export const unlessDecided = (e: unknown) => {
  if (!hasCode(e, "proposal_decided")) throw e;
};

function Proposal({ runId, proposal, locked }: { runId: string; proposal: AiRunProposalView; locked: boolean }) {
  const qc = useQueryClient();
  /** The preview on screen. `changed`: it is shown again because things changed since it was first shown. */
  const [shown, setShown] = useState<{ preview: AiProposalPreview; changed: boolean } | null>(null);
  const preview = shown?.preview;
  const item = useRef<HTMLLIElement>(null);
  /** The button of the list last pressed. */
  const pressed = useRef<HTMLButtonElement | null>(null);
  /** Set while it is being decided, at once: a second press may come before the buttons are switched off. */
  const deciding = useRef(false);
  const decided = async (_done: unknown, e: unknown) => {
    // Lost on its way: what became of it is asked for below.
    if (!isOfflineError(e)) await qc.invalidateQueries({ queryKey: aiRunKey(runId) });
    deciding.current = false;
  };
  const look = async () => aiRunsApi.proposalPreview(runId, proposal.id);

  const apply = useMutation({
    /** `seen`: the preview on screen. Without one, it is read now and shown instead if anything would be lost. */
    mutationFn: async (seen: AiProposalPreview | null) => {
      const current = seen ?? (await look());
      if (!seen && !appliesAtOnce(current)) return void setShown({ preview: current, changed: false });
      // What it wrote shows in every open tab, this one too: the server tells them (lib/live.ts).
      await aiRunsApi.applyProposal(runId, proposal.id, current.revision).catch(unlessDecided);
      setShown(null);
    },
    onError: async (e) => {
      if (check(e) || !asksToLookAgain(e)) return;
      const now = await look().catch(() => null);
      setShown(now && { preview: now, changed: true });
    },
    onSettled: decided,
  });
  const dismiss = useMutation({
    mutationFn: () => aiRunsApi.dismissProposal(runId, proposal.id).catch(unlessDecided),
    onSuccess: () => setShown(null),
    onError: (e) => void check(e),
    onSettled: decided,
  });
  const decide = (start: () => void) => {
    if (deciding.current) return;
    deciding.current = true;
    start();
  };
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
  const { lost, check } = useLostAnswer(runId, close);
  const busy = apply.isPending || dismiss.isPending || lost;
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
        error={preview || lost ? null : error}
        lost={lost}
        undo={<UndoChange answer={runId} proposal={proposal} />}
        onPreview={(button) => press(button, () => show.mutate())}
        onApply={(button) => press(button, () => decide(() => apply.mutate(null)))}
        onDismiss={(button) => press(button, () => decide(() => dismiss.mutate()))}
      />
      {preview && (
        <Sheet
          title={changeName(proposal.tool)}
          onClose={close}
          wide
          footer={
            <>
              {/* Beside the buttons, in sight however long the change is. */}
              <div className="basis-full empty:hidden">
                {shown.changed && (
                  <p role="alert" className="text-sm text-amber-700 dark:text-amber-400">
                    {t("ai.changes.changedSince")}
                  </p>
                )}
                {lost ? <Checking /> : <ErrorText error={asksToLookAgain(error) ? null : error} />}
              </div>
              <Button type="button" variant="ghost" onClick={close}>
                {t("common.close")}
              </Button>
              {proposal.status === "open" && (
                <Button type="button" variant="ghost" disabled={busy} onClick={() => decide(() => dismiss.mutate())}>
                  {t("ai.changes.dismiss")}
                </Button>
              )}
              {/* Without its place, it can't be applied any more. */}
              {proposal.status === "open" && preview.place && (
                <Button type="button" variant={preview.overwrites ? "danger" : "primary"} disabled={busy || !!preview.problem} onClick={() => decide(() => apply.mutate(preview))}>
                  {preview.overwrites ? t("ai.changes.applyReplace") : t("ai.changes.apply")}
                </Button>
              )}
            </>
          }
        >
          <ProposalPreviewBody preview={preview} />
        </Sheet>
      )}
    </li>
  );
}

/** Where a change goes, by name: "In the row Order the soil (Garden tasks)". */
export function Place({ place }: { place: AiProposalPlace }) {
  return (
    <p className="break-words">
      <span className={FAINT}>{t(`ai.changes.place.${place.kind}`)} </span>
      <span className="font-medium">
        {place.icon} {place.title || t("common.untitled")}
      </span>
      {place.database !== undefined && <span className={FAINT}> ({place.database || t("common.untitled")})</span>}
    </p>
  );
}

/** What of the model's change isn't in it, which its line may still promise. */
export function LeftOut({ left }: { left: AiLeftOut | null }) {
  if (!left) return null;
  return (
    <p className="text-xs break-words text-amber-700 dark:text-amber-400" data-left-out>
      {left.rows > 0 && t("ai.changes.leftRows", { count: left.rows })} {left.columns.length > 0 && t("ai.changes.leftColumns", { columns: listText(left.columns) })}
    </p>
  );
}

/**
 * One suggestion in the list: what it is and where, the model's line about it (plain text), and what was done with it.
 * One that couldn't be applied can still be looked at.
 */
export function ProposalItem({
  proposal,
  locked,
  busy,
  error,
  lost,
  undo,
  onPreview,
  onApply,
  onDismiss,
}: {
  proposal: AiRunProposalView;
  locked?: boolean;
  busy: boolean;
  error: unknown;
  /** The answer to a press was lost, and what became of it is being asked for. */
  lost?: boolean;
  /** Takes it back once it was applied. */
  undo?: ReactNode;
  onPreview: (button: HTMLButtonElement) => void;
  onApply: (button: HTMLButtonElement) => void;
  onDismiss: (button: HTMLButtonElement) => void;
}) {
  const { status, place } = proposal;
  const open = status === "open";
  const gone = open && !place && proposal.targetId !== null;
  const small = "px-2 py-1 text-xs touch:min-h-11";
  return (
    <div className="rounded-md border border-neutral-200 p-2 dark:border-neutral-700" data-proposal={status}>
      <p className="font-medium">{changeName(proposal.tool)}</p>
      {place && <Place place={place} />}
      {gone && <p className={RED}>{t("error.aiProposalGone")}</p>}
      {proposal.summary && <p className="break-words text-neutral-600 dark:text-neutral-400">{proposal.summary}</p>}
      <LeftOut left={proposal.leftOut} />
      {!open && (
        <p className={`text-xs break-words ${status === "failed" ? RED : FAINT}`}>
          {t(`ai.changes.status.${status}`)}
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
      {(open || status === "failed") && !locked && (
        <div className="mt-1 flex flex-wrap gap-1">
          <Button type="button" variant="ghost" className={small} disabled={busy} onClick={(e) => onPreview(e.currentTarget)}>
            {t("ai.changes.preview")}
          </Button>
          {open && !gone && (
            <Button type="button" className={small} disabled={busy} onClick={(e) => onApply(e.currentTarget)}>
              {t("ai.changes.apply")}
            </Button>
          )}
          {open && (
            <Button type="button" variant="ghost" className={small} disabled={busy} onClick={(e) => onDismiss(e.currentTarget)}>
              {t("ai.changes.dismiss")}
            </Button>
          )}
        </div>
      )}
      {undo}
      {lost && <Checking />}
      <ErrorText error={error} />
    </div>
  );
}

/** A cell's value as it reads; "empty" when there is none. A checkbox says yes or no: unticked is a value. */
export function cellText(cell: AiProposalCell, value: CellValue): string {
  if (cell.property.type === "checkbox" && typeof value === "boolean") return t(value ? "common.yes" : "common.no");
  const text = formatValue(cell.property, value, {});
  return text === "" ? t("ai.changes.empty") : text;
}

/** The place, the changes and the warnings of a suggestion; for one that couldn't be applied, why, and what is there of it. */
export function ProposalPreviewBody({ preview }: { preview: AiProposalPreview }) {
  const { place, proposal } = preview;
  const open = proposal.status === "open";
  const rows = preview.changes.filter((c) => c.kind === "row").length;
  return (
    <div className="space-y-3 text-sm">
      {preview.web && <p className="text-xs text-amber-700 dark:text-amber-400">{t("ai.changes.web")}</p>}
      {place && <Place place={place} />}
      {proposal.status === "failed" && proposal.error && <p className={`break-words ${RED}`}>{proposal.error}</p>}
      {rows > 1 && <p>{t("ai.changes.rowCount", { count: rows })}</p>}
      <LeftOut left={proposal.leftOut} />
      {open && preview.overwrites > 0 && (
        <p role="alert" className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 p-2 font-medium text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300">
          <AlertTriangle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          {t("ai.changes.overwrites", { count: preview.overwrites })}
        </p>
      )}
      {open && preview.problem && <p className={RED}>{preview.problem}</p>}
      {preview.changes.map((change, i) => (
        <Change key={i} change={change} open={open} added={i < proposal.added} />
      ))}
    </div>
  );
}

/** `open`: it can still be applied, so what would be lost stands out. `added`: a row that is there already. */
function Change({ change, open, added }: { change: AiProposalChange; open: boolean; added: boolean }) {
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
              <p className={`text-xs ${FAINT}`}>{t("ai.changes.pageEnds")}</p>
              <p className={`break-words whitespace-pre-wrap ${FAINT}`}>{change.end}</p>
            </div>
          )}
          <div>
            <p className={`text-xs ${FAINT}`}>{t("ai.changes.added")}</p>
            <div className={box}>
              <Markdown text={change.markdown} />
            </div>
          </div>
        </div>
      );
    case "row":
      return (
        <div className={box} data-added={added || undefined}>
          {added && <p className="mb-1 text-xs font-medium text-green-700 dark:text-green-400">{t("ai.changes.alreadyAdded")}</p>}
          <dl className="grid grid-cols-[minmax(6rem,30%)_1fr] gap-x-3 gap-y-1">
            {change.cells.map((cell) => (
              <div key={cell.property.id} className="contents">
                <dt className={`min-w-0 break-words ${FAINT}`}>{cell.property.name}</dt>
                <dd className="min-w-0 break-words">{cellText(cell, cell.proposed)}</dd>
              </div>
            ))}
          </dl>
          {change.markdown && <Markdown text={change.markdown} className="mt-2" />}
        </div>
      );
    case "cells":
      return (
        // Columns of a fixed width, whose longest words are broken: what a cell would hold stays in sight on a phone.
        <table className="w-full table-fixed border-collapse text-start [overflow-wrap:anywhere]">
          <thead>
            <tr className={`text-xs ${FAINT}`}>
              <th className="w-[28%] py-1 pe-2 font-normal">{t("ai.changes.column")}</th>
              <th className="py-1 pe-2 font-normal">{t("ai.changes.now")}</th>
              <th className="py-1 font-normal">{t("ai.changes.after")}</th>
            </tr>
          </thead>
          <tbody>
            {change.cells.map((cell) => {
              const lost = open && (cell.effect === "replace" || cell.effect === "clear");
              return (
                <tr key={cell.property.id} data-effect={cell.effect} className={`border-t border-neutral-200 align-top dark:border-neutral-700 ${lost ? "bg-red-50 dark:bg-red-950/50" : ""}`}>
                  <th scope="row" className="py-1 pe-2 font-normal">
                    {cell.property.name}
                    {/* In words as well as in colour. */}
                    {lost && <span className="block text-xs font-medium text-red-700 dark:text-red-300">{t(cell.effect === "clear" ? "ai.changes.emptied" : "ai.changes.replaced")}</span>}
                  </th>
                  <td className="py-1 pe-2">{lost ? <del>{cellText(cell, cell.current)}</del> : cellText(cell, cell.current)}</td>
                  <td className={`py-1 ${lost ? "font-semibold" : cell.effect === "same" ? FAINT : ""}`}>{cellText(cell, cell.proposed)}</td>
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
          <ul className="mt-1 list-disc ps-5">
            {change.contents.map((c, i) => (
              <li key={i}>
                {c.icon} {c.title || t("common.untitled")}
              </li>
            ))}
          </ul>
          {change.automations > 0 && <p className={`mt-1 text-xs ${FAINT}`}>{t("ai.changes.automationsPaused", { count: change.automations })}</p>}
        </div>
      );
    case "trash":
      return (
        <p className={box}>
          {change.icon} {change.title || t("common.untitled")}
        </p>
      );
    case "reminder":
      return (
        <p className={box}>
          {formatDateString(change.date)}: {change.text}
        </p>
      );
  }
}
