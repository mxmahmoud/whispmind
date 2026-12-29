import { useId, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, Clock, Undo2, X } from "lucide-react";
import { AI_QUICK_LIMITS, t, type AiProposalCell, type AiProposalPreview, type AiWaitReason } from "@whispmind/shared";
import { Button, ErrorText } from "../components/ui";
import { Markdown } from "../components/Markdown";
import { isOfflineError } from "../lib/api";
import { aiRunsApi } from "./api";
import { AtOnceOffer, TrustOffer } from "./ApplyAtOnce";
import { addsAgain, changeLine } from "./changeText";
import { goToPage } from "./links";
import { asksToLookAgain, cellText, changeName, LeftOut, ProposalPreviewBody, unlessDecided } from "./ProposalList";
import { Sheet } from "./Sheet";
import { changesKey, Checking, SMALL, UndoAll, UndoChange, useErrorOf, useLostAnswer, useNewState } from "./UndoChange";
import { onward } from "../lib/direction";
import { withColon } from "../lib/labels";

const FAINT = "text-neutral-500 dark:text-neutral-400";
const RED = "text-red-700 dark:text-red-400";
const AMBER = "text-amber-700 dark:text-amber-400";

export interface ChangeCardsProps {
  /** The id of the quick answer. */
  answer: string;
  /** Its changes as they came with it; without them (an answer read again later) they are asked for. */
  changes?: AiProposalPreview[];
  /** The answer asks the person something itself just now: the offers under the cards wait, one question at a time. */
  asking?: boolean;
}

/**
 * What a quick answer changed, or would change: a short card for each, with Undo once it is done, or Apply and Dismiss while
 * it waits for a press, and why it waits.
 */
export function ChangeCards({ answer, changes: given, asking = false }: ChangeCardsProps) {
  const query = useQuery({ queryKey: changesKey(answer), queryFn: () => aiRunsApi.changes(answer), placeholderData: given });
  const changes = query.data === undefined ? given : query.data;
  const section = useRef<HTMLElement>(null);
  if (!changes?.length) return query.error ? <ErrorText error={query.error} /> : null;
  return (
    <section ref={section} tabIndex={-1} aria-label={t("ai.changes.ofAnswer")} className="mt-2 space-y-2 text-sm outline-none" data-ai-change-cards={answer}>
      <ul className="space-y-2">
        {changes.map((c) => (
          <ChangeCard key={c.proposal.id} answer={answer} change={c} />
        ))}
      </ul>
      <UndoAll answer={answer} proposals={changes.map((c) => c.proposal)} />
      {!asking && <AtOnceOffer changes={changes} />}
      {!asking && <TrustOffer changes={changes} onTrusted={() => section.current?.focus()} />}
    </section>
  );
}

/**
 * Why a change waits, in words. That the person wants to be asked first is no news to them, and whom they trust makes no
 * difference then; a problem has its own words.
 */
const waitText = (why: AiWaitReason, { waits: all, onlyRead }: AiProposalPreview["proposal"]) =>
  why === "off" || why === "problem" || (why === "untrusted" && all.includes("off")) ? null : t(why === "untrusted" && onlyRead ? "ai.waits.untrustedRead" : `ai.waits.${why}`, { rows: AI_QUICK_LIMITS.rows, changes: AI_QUICK_LIMITS.changes });

/** The change in one line, with a link to its place or to what was made. */
function Line({ change }: { change: AiProposalPreview }) {
  const { before, link, href, after } = changeLine(change);
  return (
    <p className="min-w-0 flex-1 font-medium break-words" data-ai-change-line>
      {before}
      {href ? (
        <a
          href={href}
          className="text-blue-700 underline dark:text-blue-400"
          onClick={(e) => {
            if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            goToPage(href);
          }}
        >
          {link}
        </a>
      ) : (
        link
      )}
      {after}
    </p>
  );
}

/** The cells a change writes: what each held and what it holds then; for a new row, its other cells. */
function Cells({ cells, isNew }: { cells: readonly AiProposalCell[]; isNew: boolean }) {
  const shown = isNew ? cells.filter((c) => c.property.type !== "title") : cells.filter((c) => c.effect !== "same");
  if (!shown.length) return null;
  return (
    <dl className="space-y-0.5">
      {shown.map((cell) => (
        <div key={cell.property.id} data-effect={cell.effect} className="flex flex-wrap gap-x-1.5 break-words">
          <dt className={FAINT}>{withColon(cell.property.name)}</dt>
          <dd className="min-w-0 break-words">
            {!isNew && (
              <>
                {/* Each value reads by itself, or two Latin ones would turn round in Arabic, and the arrow point at the old one. */}
                {cell.effect === "fill" ? <span className={FAINT}>{cellText(cell, cell.current)}</span> : <del className={FAINT}><bdi>{cellText(cell, cell.current)}</bdi></del>}
                <span aria-hidden="true"> {onward()} </span>
                <span className="sr-only"> {t("ai.changes.becomes")} </span>
              </>
            )}
            <bdi className="font-medium">{cellText(cell, cell.proposed)}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ChangeCard({ answer, change }: { answer: string; change: AiProposalPreview }) {
  const { proposal } = change;
  const { status } = proposal;
  const card = useRef<HTMLLIElement>(null);
  const { put, refresh } = useNewState(answer);
  const [whole, setWhole] = useState(false);
  const why = useId();
  const decide = useMutation({
    /** Applies what the card shows; the server refuses when that has changed meanwhile. */
    mutationFn: (apply: boolean) =>
      (apply ? aiRunsApi.applyProposal(answer, proposal.id, change.revision) : aiRunsApi.dismissProposal(answer, proposal.id)).catch(unlessDecided),
    onSuccess: (now) => {
      if (now) put([now.proposal]);
      // Its buttons go once it is decided: the focus stays with the change.
      card.current?.focus();
    },
    onError: (e) => void check(e),
    onSettled: (_now, e) => (isOfflineError(e) ? undefined : refresh()),
  });
  /** Set at once: a second press may come before the card is drawn again. */
  const deciding = useRef(false);
  const { lost, check } = useLostAnswer(answer, (all) => {
    decide.reset();
    deciding.current = false;
    if (all.find((p) => p.id === proposal.id)?.status !== "open" && card.current?.contains(document.activeElement)) card.current.focus();
  });
  useErrorOf(status, decide);
  const busy = decide.isPending || lost;
  const press = (apply: boolean) => {
    if (deciding.current || lost) return;
    deciding.current = true;
    decide.mutate(apply, { onSettled: () => void (deciding.current = false) });
  };
  const open = status === "open";
  const gone = open && !change.place && proposal.targetId !== null;
  const reasons = open ? proposal.waits.flatMap((w) => waitText(w, proposal) ?? []) : [];
  const rows = change.changes.filter((c) => c.kind === "row");
  const only = change.changes.length === 1 ? change.changes[0]! : null;
  /** The line and the cells don't say all of it. */
  const more = change.changes.some((c) => c.kind === "page" || c.kind === "append" || c.kind === "template" || (c.kind === "row" && (rows.length > 1 || !!c.markdown)));
  const back = proposal.undo === "undone" || proposal.undo === "final";
  const Icon = status === "applied" ? (back ? Undo2 : Check) : status === "failed" ? X : open ? Clock : null;
  const all = more && (
    <Button type="button" variant="ghost" className={SMALL} onClick={() => setWhole(true)}>
      {t(open ? "ai.changes.preview" : "ai.card.details")}
    </Button>
  );
  return (
    <li
      ref={card}
      tabIndex={-1}
      data-ai-change={status}
      className="space-y-1 rounded-md border border-neutral-200 p-2 outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/60 dark:border-neutral-700"
    >
      <div className="flex items-start gap-2">
        {Icon && <Icon size={16} aria-hidden="true" className={`mt-0.5 shrink-0 ${status === "applied" && !back ? "text-green-700 dark:text-green-400" : status === "failed" ? RED : FAINT}`} />}
        <Line change={change} />
      </div>
      {(only?.kind === "cells" || only?.kind === "row") && <Cells cells={only.cells} isNew={only.kind === "row"} />}
      {only?.kind === "append" && (
        <div className="line-clamp-3">
          <Markdown text={only.markdown} />
        </div>
      )}
      <LeftOut left={proposal.leftOut} />
      {status === "applying" && <p className={`text-xs ${FAINT}`}>{t("ai.changes.status.applying")}</p>}
      {status === "dismissed" && <p className={`text-xs ${FAINT}`}>{t("ai.changes.status.dismissed")}</p>}
      {status === "failed" && (
        <p className={`text-xs break-words ${RED}`}>
          {t("ai.changes.status.failed")}
          {proposal.error && `: ${proposal.error}`}
        </p>
      )}
      {gone ? <p className={`text-xs ${RED}`}>{t("error.aiProposalGone")}</p> : open && change.problem && <p className={`text-xs break-words ${RED}`}>{change.problem}</p>}
      {reasons.length > 0 && (
        <p id={why} className={`text-xs break-words ${AMBER}`} data-ai-waits={proposal.waits.join(" ")}>
          {t("ai.waits.why")} {reasons.join(" ")}
        </p>
      )}
      {(open || (more && !proposal.undo)) && (
        <div className="flex flex-wrap gap-1.5">
          {open && !gone && (
            <Button
              type="button"
              className={`${SMALL} ${change.overwrites ? "bg-red-700 text-white hover:bg-red-800 dark:bg-red-700 dark:text-white dark:hover:bg-red-600" : ""}`}
              disabled={!!change.problem}
              aria-disabled={busy || undefined}
              aria-describedby={reasons.length ? why : undefined}
              onClick={() => press(true)}
              data-ai-apply
            >
              {addsAgain(proposal) ? t("ai.changes.addAgain") : change.overwrites ? t("ai.changes.applyReplace") : t("ai.changes.apply")}
            </Button>
          )}
          {open && (
            <Button type="button" variant="ghost" className={SMALL} aria-disabled={busy || undefined} onClick={() => press(false)} data-ai-dismiss>
              {t("ai.changes.dismiss")}
            </Button>
          )}
          {all}
        </div>
      )}
      {/* It was read again meanwhile: the card shows it as it is now. */}
      {lost ? <Checking /> : asksToLookAgain(decide.error) ? <p role="alert" className={`text-xs ${AMBER}`}>{t("ai.changes.changedSince")}</p> : <ErrorText error={decide.error} />}
      <UndoChange answer={answer} proposal={proposal}>
        {all}
      </UndoChange>
      {whole && (
        <Sheet
          title={changeName(proposal.tool)}
          onClose={() => setWhole(false)}
          wide
          footer={
            <Button type="button" variant="ghost" onClick={() => setWhole(false)}>
              {t("common.close")}
            </Button>
          }
        >
          <ProposalPreviewBody preview={change} />
        </Sheet>
      )}
    </li>
  );
}
