import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { t, type AiProposalPreview, type AiRunProposalView } from "@whispmind/shared";
import { Button, ErrorText } from "../components/ui";
import { isOfflineError } from "../lib/api";
import { aiRunKey } from "../lib/live";
import { aiRunsApi, asksToLookAgain, unlessDecided } from "./api";
import { ChangeList, ChangeState, keepFocus, SomeError, useSeveral } from "./ChangeList";
import { AMBER, changeName, FAINT, LeftOut, PageLink, Place, ProposalPreviewBody, RED, WentAlong } from "./ChangeParts";
import { withBelow } from "./changeText";
import { Sheet } from "./Sheet";
import { changesKey, Checking, UndoAll, UndoChange, useLostAnswer } from "./UndoChange";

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
 * dismissed, and the server checks their rights again. Two or more that are open stand in one frame, as those of the chat do; a run
 * doesn't say of each what it rests on, so all of them are ticked by the person, with their texts beside them.
 */
export function ProposalList({ runId, proposals, web, locked = false }: ProposalListProps) {
  const title = useId();
  const section = useRef<HTMLElement>(null);
  const focus = () => keepFocus(section.current);
  // What each of them writes, which the list doesn't come with.
  const together = !locked && proposals.filter((p) => p.status === "open").length > 1;
  const read = useQuery({ queryKey: changesKey(runId), queryFn: () => aiRunsApi.changes(runId), enabled: together });
  const several = useSeveral(runId, proposals, (!locked && read.data) || [], focus, true);
  if (!proposals.length) return null;
  const { framed, some, shows, more } = several;
  const undoAll = (
    <UndoAll answer={runId} proposals={proposals}>
      {more}
    </UndoAll>
  );
  return (
    <section ref={section} tabIndex={-1} aria-labelledby={title} className="space-y-2 outline-none" data-ai-changes>
      <p id={title} className="font-medium">
        {t("ai.changes.title", { count: proposals.length })}
      </p>
      {web && <p className={`text-xs ${AMBER}`}>{t("ai.changes.web")}</p>}
      {locked && proposals.some((p) => p.status === "open") && <p className={`text-xs ${FAINT}`}>{t("ai.changes.off")}</p>}
      {proposals.length > 1 && <ChangeState proposals={proposals} busy={some.applying} />}
      {together && read.isPending ? (
        <p className={FAINT}>{t("common.loading")}</p>
      ) : (
        <>
          <ChangeList answer={runId} several={several} focus={focus} unsaid />
          {more && undoAll}
          <ul className="space-y-2 empty:hidden">
            {proposals.filter(shows).map((p) => (
              <Proposal key={p.id} runId={runId} proposal={p} locked={locked} />
            ))}
          </ul>
        </>
      )}
      {!more && undoAll}
      {!framed.length && <SomeError some={some} />}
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
      <p className="font-medium">
        {changeName(proposal.tool)}
        {withBelow(proposal.along?.pages)}
      </p>
      {place && <Place place={place} />}
      {gone && <p className={RED}>{t("error.aiProposalGone")}</p>}
      {proposal.summary && <p className="break-words text-neutral-600 dark:text-neutral-400">{proposal.summary}</p>}
      <LeftOut left={proposal.leftOut} />
      <WentAlong proposal={proposal} />
      {!open && (
        <p className={`text-xs break-words ${status === "failed" ? RED : FAINT}`}>
          {t(`ai.changes.status.${status}`)}
          {proposal.error && `: ${proposal.error}`}
          {proposal.appliedRef && (
            <>
              {" "}
              <PageLink href={`/page/${encodeURIComponent(proposal.appliedRef)}`}>{t("common.open")}</PageLink>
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
