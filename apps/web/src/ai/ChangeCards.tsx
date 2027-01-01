import { useId, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Clock, Undo2, X } from "lucide-react";
import { t, type AiProposalPreview } from "@whispmind/shared";
import { Button, ErrorText } from "../components/ui";
import { Markdown } from "../components/Markdown";
import { OwnWordsOffer } from "../components/OwnWords";
import { aiRunsApi, asksToLookAgain } from "./api";
import { AtOnceOffer, TrustOffer } from "./ApplyAtOnce";
import { canBeMade, ChangeList, ChangeState, DANGER, keepFocus, pressText, SomeError, useDecide, useSeveral } from "./ChangeList";
import { AMBER, Cells, changeName, FAINT, isGone, LeftOut, Line, OutsideRead, ProposalPreviewBody, reasonsOf, RED, WentAlong } from "./ChangeParts";
import { isBack } from "./changeText";
import { Sheet } from "./Sheet";
import { changesKey, Checking, SMALL, UndoAll, UndoChange } from "./UndoChange";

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
 * it waits for a press, and why it waits. Two or more that wait stand in one frame (ChangeList).
 */
export function ChangeCards({ answer, changes: given, asking = false }: ChangeCardsProps) {
  const query = useQuery({ queryKey: changesKey(answer), queryFn: () => aiRunsApi.changes(answer), placeholderData: given });
  const changes = (query.data === undefined ? given : query.data) ?? [];
  const proposals = changes.map((c) => c.proposal);
  const section = useRef<HTMLElement>(null);
  const focus = () => keepFocus(section.current);
  const several = useSeveral(answer, proposals, changes, focus);
  const { framed, some, shows, more, ticked } = several;
  /** Those that were open here: only of these is it news that they rest on something from outside, not each time the conversation is read. */
  const wereOpen = useRef(new Set<string>());
  for (const p of proposals) if (p.status === "open") wereOpen.current.add(p.id);
  if (!changes.length) return query.error ? <ErrorText error={query.error} /> : null;
  const others = changes.filter((c) => shows(c.proposal));
  const undoAll = (
    <UndoAll answer={answer} proposals={proposals}>
      {more}
    </UndoAll>
  );
  // Those that wait only as the person is asked each time: of a list, what is ticked in it.
  const onlyAsked = changes.filter((c) => canBeMade(c) && c.proposal.waits.length > 0 && c.proposal.waits.every((why) => why === "off") && (!framed.length || ticked(c)));
  return (
    <section ref={section} tabIndex={-1} aria-label={t("ai.changes.ofAnswer")} className="mt-2 space-y-2 text-sm outline-none" data-ai-change-cards={answer}>
      {/* Whatever the words of the answer say. One change that is over says it itself. */}
      {(changes.length > 1 || proposals[0]!.status === "open") && <ChangeState proposals={proposals} busy={some.applying} />}
      <ChangeList answer={answer} several={several} focus={focus} />
      {more && undoAll}
      {others.length > 0 && (
        <ul className="space-y-2">
          {others.map((c) => (
            <ChangeCard key={c.proposal.id} answer={answer} change={c} left={some.leftOf(c.proposal.id)} />
          ))}
        </ul>
      )}
      {!more && undoAll}
      {!framed.length && <SomeError some={some} />}
      {!asking && <AtOnceOffer changes={changes} onTurnedOn={() => some.press(true, onlyAsked)} />}
      {!asking && <TrustOffer changes={changes} listed={framed.length > 0} onTrusted={focus} />}
      {!asking && <OwnWordsOffer pages={outsideOf(changes.filter((c) => wereOpen.current.has(c.proposal.id)))} onTaken={focus} />}
    </section>
  );
}

/**
 * The pages by which changes that were applied rest on something from outside: those that were read for them, and those written into,
 * which count as from outside since. Of a page the person wrote themselves, they can say so.
 */
function outsideOf(changes: readonly AiProposalPreview[]): { id: string; title: string }[] {
  const pages = changes.flatMap(({ proposal, place }) => {
    if (proposal.status !== "applied" || isBack(proposal) || !proposal.outsideRead) return [];
    return [...proposal.outsideRead, ...(place && ["append_to_page", "update_database_row"].includes(proposal.tool) ? [place] : [])];
  });
  return [...new Map(pages.map(({ id, title }) => [id, { id, title }])).values()];
}

/** `left`: why it stayed open at a press for several. */
function ChangeCard({ answer, change, left }: { answer: string; change: AiProposalPreview; left?: string }) {
  const { proposal } = change;
  const { status } = proposal;
  const card = useRef<HTMLLIElement>(null);
  const [whole, setWhole] = useState(false);
  const why = useId();
  // Its buttons go once it is decided: the focus stays with the change.
  const { press, busy, lost, error } = useDecide(answer, change, () => keepFocus(card.current));
  const open = status === "open";
  const gone = isGone(change);
  const reasons = open ? reasonsOf(change) : [];
  const rows = change.changes.filter((c) => c.kind === "row");
  const only = change.changes.length === 1 ? change.changes[0]! : null;
  /** The line and the cells don't say all of it. */
  const more = change.changes.some((c) => c.kind === "page" || c.kind === "append" || c.kind === "template" || (c.kind === "row" && (rows.length > 1 || !!c.markdown)));
  const back = isBack(proposal);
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
      <WentAlong proposal={proposal} />
      {status === "applying" && <p className={`text-xs ${FAINT}`}>{t("ai.changes.status.applying")}</p>}
      {status === "dismissed" && <p className={`text-xs ${FAINT}`}>{t(proposal.replaced ? "ai.changes.status.replaced" : "ai.changes.status.dismissed")}</p>}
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
      {open && <OutsideRead places={proposal.outsideRead} />}
      {(open || (more && !proposal.undo)) && (
        <div className="flex flex-wrap gap-1.5">
          {open && !gone && (
            <Button
              type="button"
              className={`${SMALL} ${change.overwrites ? DANGER : ""}`}
              disabled={!!change.problem}
              aria-disabled={busy || undefined}
              aria-describedby={reasons.length ? why : undefined}
              onClick={() => press(true)}
              data-ai-apply
            >
              {pressText(change)}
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
      {lost ? <Checking /> : asksToLookAgain(error) ? <p role="alert" className={`text-xs ${AMBER}`}>{t("ai.changes.changedSince")}</p> : <ErrorText error={error} />}
      {open && left && left !== change.problem && (
        <p role="alert" className={`text-xs break-words ${AMBER}`} data-ai-stayed-open>
          {left}
        </p>
      )}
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
