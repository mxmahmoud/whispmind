import { Fragment, useId, useRef, useState } from "react";
import { useMutation, useQueries, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Bell, Check, Eye, Pencil, Plus, Trash2 } from "lucide-react";
import { AI_QUICK_LIMITS, t, type AiChangeLeft, type AiProposalPreview, type AiRunProposalView, type AiWaitReason } from "@whispmind/shared";
import { Button, ErrorText } from "../components/ui";
import { Markdown } from "../components/Markdown";
import { isOfflineError } from "../lib/api";
import { aiRunsApi, asksToLookAgain, unlessDecided } from "./api";
import { AMBER, Cells, cellText, changeName, FAINT, isGone, LeftOut, Line, OutsideRead, ProposalPreviewBody, reasonsOf, RED } from "./ChangeParts";
import { addsAgain, changeText, stateText, withBelow } from "./changeText";
import { Sheet } from "./Sheet";
import { changesKey, Checking, SMALL, useErrorOf, useLostAnswer, useNewState } from "./UndoChange";

/**
 * Several open changes of one answer in one frame, each a line with a box, and one press for all that are ticked. What a press
 * applies is what stands on the screen: only what is listed is sent, with the revision that was shown, and the server leaves open what
 * has changed since. The list is never folded while it asks, least of all for what goes to the trash: its titles are the question.
 */

/** A button that takes something away. */
export const DANGER = "bg-red-700 text-white hover:bg-red-800 dark:bg-red-700 dark:text-white dark:hover:bg-red-600";

const isOpen = (c: AiProposalPreview) => c.proposal.status === "open";
const isTrash = (c: AiProposalPreview) => c.proposal.tool === "trash_row";
/** Whether a press can make it as things are. */
export const canBeMade = (c: AiProposalPreview): boolean => isOpen(c) && !c.problem && !isGone(c);

/** Gives the focus to what holds the changes when it goes with a button, and takes it from nobody who is somewhere else by then. */
export function keepFocus(holder: HTMLElement | null) {
  const at = document.activeElement;
  if (!at || at === document.body || holder?.contains(at)) holder?.focus();
}

// --- What is ticked ------------------------------------------------------------------------------------------------------------------

/** Why a change may wait and still be ticked from the start: none of these says anything of what it holds. */
const CALM: readonly AiWaitReason[] = ["off", "many", "broke"];

/** Whether a text of it may be somebody else's: its beginning stands in the list, and the person ticks it themselves. */
const mayBeOthers = ({ proposal: { waits }, web }: AiProposalPreview) => web || waits.includes("outside") || waits.includes("untrusted");

/**
 * Whether a change is ticked before the person has touched it: what only adds, in an answer (`all`) that adds. What replaces a value, goes
 * to the trash, would add a second time or rests on the words of others is for them to tick. Where an answer does nothing but move things
 * to the trash, that is what was asked for: all are ticked, and the button says how many go.
 */
function startsTicked(c: AiProposalPreview, all: readonly AiProposalPreview[]): boolean {
  if (mayBeOthers(c) || c.overwrites > 0) return false;
  const may = all.every(isTrash) ? [...CALM, "trash"] : CALM;
  return c.proposal.waits.every((why) => may.includes(why));
}

/**
 * What the person ticked and unticked themselves, by change. A tick they set is for the change as it was then (`revision`): one that is
 * another one since starts anew. One they took away stays away, whatever becomes of the change.
 */
type Ticks = Readonly<Record<string, { on: boolean; revision: string }>>;
const ticksOf = (answer: string) => ({ queryKey: ["ai-ticks", answer] as const, queryFn: (): Ticks => ({}), enabled: false, initialData: {} as Ticks });

const setTicks = (qc: QueryClient, answer: string, which: readonly AiProposalPreview[], on: boolean) =>
  void qc.setQueryData<Ticks>(ticksOf(answer).queryKey, (was) => ({ ...was, ...Object.fromEntries(which.map((c) => [c.proposal.id, { on, revision: c.revision }])) }));

/** What stayed open at a press loses its tick: the person looks at it again before the next one. */
export const untickLeft = (qc: QueryClient, answer: string, now: readonly AiProposalPreview[], left: readonly AiChangeLeft[]) =>
  setTicks(qc, answer, now.filter((c) => left.some((one) => one.id === c.proposal.id)), false);

/** Whether the person took the tick away from it themselves, or it stayed open at a press. */
export const isUnticked = (qc: QueryClient, answer: string, c: AiProposalPreview): boolean => qc.getQueryData<Ticks>(ticksOf(answer).queryKey)?.[c.proposal.id]?.on === false;

/** `none`: nothing is known of what the changes rest on, so none is ticked at first. */
function isTicked(c: AiProposalPreview, all: readonly AiProposalPreview[], ticks: Ticks, none = false): boolean {
  if (!canBeMade(c)) return false;
  const own = ticks[c.proposal.id];
  return own && (!own.on || own.revision === c.revision) ? own.on : !none && startsTicked(c, all);
}

/** Which changes of these answers are ticked, for what stands elsewhere on the screen: always as the lists have it. */
export function useTickedOf(answers: readonly string[]): (answer: string, all: readonly AiProposalPreview[]) => AiProposalPreview[] {
  const read = useQueries({ queries: answers.map(ticksOf) });
  return (answer, all) => all.filter((c) => isTicked(c, all, read[answers.indexOf(answer)]?.data ?? {}));
}

/** The ticks of an answer, the same wherever they are asked for. `none`: see isTicked. */
function useTicks(answer: string, all: readonly AiProposalPreview[], none = false) {
  const qc = useQueryClient();
  const { data: ticks } = useQuery(ticksOf(answer));
  return {
    ticked: (c: AiProposalPreview) => isTicked(c, all, ticks, none),
    tick: (which: readonly AiProposalPreview[], on: boolean) => setTicks(qc, answer, which, on),
  };
}

// --- Deciding ------------------------------------------------------------------------------------------------------------------------

/** Applies or dismisses one change as it is shown. `then`: it is decided. */
export function useDecide(answer: string, { proposal, revision }: AiProposalPreview, then: () => void) {
  const { put, refresh } = useNewState(answer);
  const decide = useMutation({
    /** Applies what is shown; the server refuses when that has changed meanwhile. */
    mutationFn: (apply: boolean) => (apply ? aiRunsApi.applyProposal(answer, proposal.id, revision) : aiRunsApi.dismissProposal(answer, proposal.id)).catch(unlessDecided),
    onSuccess: (now) => {
      if (now) put([now.proposal]);
      then();
    },
    onError: (e) => void check(e),
    onSettled: (_now, e) => (isOfflineError(e) ? undefined : refresh()),
  });
  /** Set at once: a second press may come before it is drawn again. */
  const deciding = useRef(false);
  const { lost, check } = useLostAnswer(answer, (all) => {
    decide.reset();
    deciding.current = false;
    if (all.find((p) => p.id === proposal.id)?.status !== "open") then();
  });
  useErrorOf(proposal.status, decide);
  return {
    lost,
    error: decide.error,
    busy: decide.isPending || lost,
    press: (apply: boolean) => {
      if (deciding.current || lost) return;
      deciding.current = true;
      decide.mutate(apply, { onSettled: () => void (deciding.current = false) });
    },
  };
}

/** Applies or dismisses several changes of an answer at one press, as they are shown. `then`: what became of them is known. */
function useDecideSome(answer: string, statuses: string, then?: () => void) {
  const qc = useQueryClient();
  const { put, refresh } = useNewState(answer);
  /** Those being decided: they stay where they are until all of them are. */
  const [held, setHeld] = useState<readonly string[]>([]);
  const [left, setLeft] = useState<readonly AiChangeLeft[]>([]);
  const deciding = useRef(false);
  const over = () => {
    deciding.current = false;
    setHeld([]);
  };
  const decide = useMutation({
    mutationFn: async ({ apply, shown }: { apply: boolean; shown: readonly AiProposalPreview[] }): Promise<{ changes: AiProposalPreview[]; left?: AiChangeLeft[] }> =>
      apply ? aiRunsApi.applySome(answer, shown) : aiRunsApi.dismissSome(answer, shown),
    onSuccess: (now) => {
      qc.setQueryData(changesKey(answer), now.changes);
      put(now.changes.map((c) => c.proposal));
      setLeft(now.left ?? []);
      untickLeft(qc, answer, now.changes, now.left ?? []);
      over();
      then?.();
    },
    onError: (e) => {
      if (!check(e)) over();
    },
    onSettled: (_now, e) => (isOfflineError(e) ? undefined : refresh()),
  });
  const { lost, check } = useLostAnswer(answer, () => {
    decide.reset();
    over();
    then?.();
  });
  useErrorOf(statuses, decide);
  return {
    held,
    applying: held.length > 0 && !!decide.variables?.apply,
    lost,
    error: decide.error,
    /** Why this one stayed open at the last press. */
    leftOf: (id: string) => left.find((one) => one.id === id)?.reason,
    press: (apply: boolean, shown: readonly AiProposalPreview[]) => {
      if (deciding.current || !shown.length) return;
      deciding.current = true;
      setHeld(shown.map((c) => c.proposal.id));
      setLeft([]);
      decide.mutate({ apply, shown });
    },
  };
}

// --- The changes of an answer together -----------------------------------------------------------------------------------------------

/** What of a change that is over has to be read: that it couldn't be made, or what stayed when it was taken back. */
const tells = (p: AiRunProposalView) => p.status === "failed" || p.left.length > 0 || p.stays.length > 0;

/**
 * The changes of an answer where they are shown: which stand in the frame (`framed`: from two open ones on), what is ticked, and
 * which of the others are shown (`shows`). After a press for several, those that are over are one line, until they are asked for.
 * `focus`: gives the focus to what holds them, as the buttons go. `none`: see useTicks.
 */
export function useSeveral(answer: string, proposals: readonly AiRunProposalView[], changes: readonly AiProposalPreview[], focus: () => void, none = false) {
  const ticks = useTicks(answer, changes, none);
  const [pressed, setPressed] = useState(false);
  const [unfolded, setUnfolded] = useState(false);
  const some = useDecideSome(answer, proposals.map((p) => p.status).join(), () => {
    setPressed(true);
    focus();
  });
  const asks = (c: AiProposalPreview) => some.held.includes(c.proposal.id) || (isOpen(c) && proposals.some((p) => p.id === c.proposal.id && p.status === "open"));
  const inside = changes.filter(asks);
  const framed = inside.length > 1 ? inside : [];
  const outside = proposals.filter((p) => !framed.some((c) => c.proposal.id === p.id));
  const over = outside.filter((p) => p.status !== "open" && p.status !== "applying");
  // Of more than are ever made at once, each was pressed for: read again later, they are one line as well.
  const folds = over.filter((p) => !tells(p)).length > 1 && (pressed || over.length > AI_QUICK_LIMITS.changes);
  const shown = new Set(outside.filter((p) => !folds || unfolded || !over.includes(p) || tells(p)).map((p) => p.id));
  return {
    ...ticks,
    some,
    framed,
    shows: (p: AiRunProposalView) => shown.has(p.id),
    /** The button that shows those that are over, each with its own Undo: above them, so that it stays where it is. */
    more: folds && (
      <Button type="button" variant="ghost" className={SMALL} aria-expanded={unfolded} onClick={() => setUnfolded(!unfolded)} data-ai-unfold>
        {t(unfolded ? "view.showLess" : "view.showAll")}
      </Button>
    ),
  };
}
export type Several = ReturnType<typeof useSeveral>;

/** Whether the changes of an answer are made, as they are now: told to a screen reader when it changes. */
export function ChangeState({ proposals, busy }: { proposals: readonly AiRunProposalView[]; busy: boolean }) {
  return (
    <p role="status" className="font-medium" data-ai-state>
      {busy ? t("ai.changes.status.applying") : stateText(proposals)}
    </p>
  );
}

/** What went wrong at a press for several, or that it is being found out. */
export const SomeError = ({ some }: { some: Several["some"] }) => (some.lost ? <Checking /> : <ErrorText error={some.error} />);

/** How many pages go to the trash below the ticked ones, without those that are ticked themselves: each is counted once. */
function goAlong(ticked: readonly AiProposalPreview[]): number {
  const going = ticked.filter(isTrash).map((c) => c.proposal);
  const top = going.filter((p) => !p.along?.above.some((id) => going.some((one) => one.targetId === id)));
  return top.reduce((n, p) => n + (p.along?.pages ?? 0), top.length - going.length);
}

/**
 * What the button for the ticked ones does, with their number, how many of them go to the trash, and what goes there with them. `open`:
 * how many there are to tick.
 */
export function applyText(ticked: readonly AiProposalPreview[], open: number): string {
  const count = ticked.length;
  const trash = ticked.filter(isTrash).length;
  if (!count || (open === 1 && !trash)) return t("ai.changes.apply");
  if (trash) return (trash === count ? t("ai.changes.applyTrash", { count }) : t("ai.changes.applyMixed", { count, trash })) + withBelow(goAlong(ticked));
  return count === open ? t("ai.changes.applyAll", { count }) : t("ai.changes.applySome", { count, total: open });
}

/** The button that applies what is ticked. */
function ApplyTicked({ ticked, open, some, className = SMALL, ...props }: { ticked: readonly AiProposalPreview[]; open: number; some: Several["some"]; className?: string; "aria-describedby"?: string }) {
  const loses = ticked.some((c) => isTrash(c) || c.overwrites > 0);
  return (
    <Button
      {...props}
      type="button"
      className={`${className} ${loses ? DANGER : ""}`}
      disabled={!ticked.length}
      aria-disabled={some.held.length > 0 || undefined}
      onClick={() => some.press(true, ticked)}
      data-ai-apply-ticked
    >
      {some.applying ? t("ai.changes.status.applying") : applyText(ticked, open)}
    </Button>
  );
}

/**
 * The same button by itself, for a place beside the conversation, such as the window of the voice chat: the list is on the screen above
 * it. It takes what is ticked there, and isn't there when nothing waits.
 */
export function ApplyAll({ answer, changes: given, className }: { answer: string; changes?: AiProposalPreview[]; className?: string }) {
  const { data } = useQuery({ queryKey: changesKey(answer), queryFn: () => aiRunsApi.changes(answer), placeholderData: given });
  const changes = (data === undefined ? given : data) ?? [];
  const { ticked } = useTicks(answer, changes);
  const some = useDecideSome(answer, changes.map((c) => c.proposal.status).join());
  const open = changes.filter(isOpen);
  if (!open.length) return <SomeError some={some} />;
  return (
    <>
      <ApplyTicked ticked={open.filter(ticked)} open={open.length} some={some} className={className} />
      <SomeError some={some} />
    </>
  );
}

// --- The frame -----------------------------------------------------------------------------------------------------------------------

/** The frame of the changes that wait together. `unsaid`: nothing is known of why they wait, or of what they rest on: the texts are shown. */
export function ChangeList({ answer, several, focus, unsaid = false }: { answer: string; several: Several; focus: () => void; unsaid?: boolean }) {
  const { framed, some, tick, ticked } = several;
  const why = useId();
  if (!framed.length) return null;
  const busy = some.held.length > 0;
  const chosen = busy ? framed.filter((c) => some.held.includes(c.proposal.id)) : framed.filter(ticked);
  const able = framed.filter(canBeMade);
  const all = able.length > 0 && chosen.length === able.length;
  // Said once where it holds for all of them, or is only that the person is asked first; else beside its line, but for the trash, which that names.
  const reasons = new Map(framed.map((c) => [c.proposal.id, unsaid || !isOpen(c) ? [] : reasonsOf(c, true)]));
  const asking = framed.filter(isOpen).map((c) => reasons.get(c.proposal.id)!);
  const common = [...new Set(asking.flat())].filter((one) => one === t("ai.waits.off") || asking.every((said) => said.includes(one)));
  const aside = (c: AiProposalPreview) => reasons.get(c.proposal.id)!.filter((one) => !common.includes(one) && one !== t("ai.waits.trash"));
  const lost = chosen.reduce((n, c) => n + c.overwrites, 0);
  /** None was ticked from the start, for a reason that stands there and says nothing of ticks. */
  const none = !unsaid && framed.filter(isOpen).every(mayBeOthers);
  return (
    <div role="group" aria-label={t("ai.changes.title", { count: framed.length })} className="rounded-md border border-neutral-200 dark:border-neutral-700" data-ai-change-list>
      <div className="space-y-1 px-2 pb-1.5">
        <label className="flex w-fit items-center gap-2 py-2 touch:min-h-11">
          <input
            type="checkbox"
            className="h-4 w-4 shrink-0 accent-blue-600"
            // Some of them: a box of its own kind, which the page can only be told by a script.
            ref={(box) => void (box && (box.indeterminate = !all && chosen.length > 0))}
            checked={all}
            disabled={busy || !able.length}
            onChange={() => tick(able, !all)}
            data-ai-tick-all
          />
          {t("ai.changes.tickAll")}
        </label>
        {common.length > 0 && (
          <p id={why} className={`text-xs break-words ${AMBER}`} data-ai-waits>
            {[t("ai.waits.why"), ...common, ...(none ? [t("ai.changes.noneTicked")] : [])].join(" ")}
          </p>
        )}
        <OutsideRead places={framed.find((c) => isOpen(c) && c.proposal.outsideRead)?.proposal.outsideRead} />
      </div>
      <ul className="divide-y divide-neutral-200 border-t border-neutral-200 dark:divide-neutral-700 dark:border-neutral-700">
        {framed.map((c) => (
          <ListedChange
            key={c.proposal.id}
            answer={answer}
            change={c}
            ticked={chosen.includes(c)}
            onTick={(on) => tick([c], on)}
            busy={busy}
            reasons={aside(c)}
            left={some.leftOf(c.proposal.id)}
            others={unsaid || mayBeOthers(c)}
            onDecided={focus}
          />
        ))}
      </ul>
      {/* In sight however long the list is: at the lower edge of the chat, whose list ends 12 pixels before it. */}
      <div className="sticky -bottom-3 z-10 space-y-1.5 rounded-b-md border-t border-neutral-200 bg-white p-2 dark:border-neutral-700 dark:bg-neutral-900" data-ai-list-foot>
        {lost > 0 && <p className={`text-xs ${RED}`}>{t("ai.changes.overwrites", { count: lost })}</p>}
        <div className="flex flex-wrap gap-1.5">
          <ApplyTicked ticked={chosen} open={framed.length} some={some} aria-describedby={common.length ? why : undefined} />
          {/* Nothing is ticked: what is left over goes at one press. */}
          <Button type="button" variant="ghost" className={SMALL} aria-disabled={busy || undefined} onClick={() => some.press(false, chosen.length ? chosen : framed)} data-ai-dismiss-ticked>
            {chosen.length && chosen.length < framed.length ? t("ai.changes.dismissSome", { count: chosen.length }) : t("ai.changes.dismissAll")}
          </Button>
        </div>
        <SomeError some={some} />
      </div>
    </div>
  );
}

/** What kind of change it is, as a sign: most add something. */
const SIGNS: Readonly<Record<string, typeof Plus>> = { trash_row: Trash2, update_database_row: Pencil, add_reminder: Bell };

/**
 * What a change writes, below its line: the cells, and the first lines of a text where the line doesn't say it (at the end of a page) or
 * somebody else may have written it (`others`). Several rows are only named by the line: then each of them stands here as well.
 */
function Written({ changes, others }: { changes: AiProposalPreview["changes"]; others: boolean }) {
  const alone = changes.length === 1;
  return changes.map((one, i) => {
    if (!alone && !others) return null;
    const cells = one.kind === "cells" || one.kind === "row" ? <Cells cells={one.cells} isNew={one.kind === "row"} /> : null;
    const text = "markdown" in one && one.markdown.trim() && (others || one.kind === "append") ? <Markdown text={one.markdown} /> : null;
    const name = !alone && one.kind === "row" && one.cells.find((c) => c.property.type === "title");
    return (
      <Fragment key={i}>
        {alone && cells}
        {(!alone || text) && (
          <div className="line-clamp-3" data-ai-text>
            {name && <p>{cellText(name, name.proposed)}</p>}
            {!alone && cells}
            {text}
          </div>
        )}
      </Fragment>
    );
  });
}

/** One change of the list: a box, a sign, the line, what it writes, and all of it at a press, where it can be decided by itself. */
function ListedChange({
  answer,
  change,
  ticked,
  onTick,
  busy,
  reasons,
  left,
  others,
  onDecided,
}: {
  answer: string;
  change: AiProposalPreview;
  ticked: boolean;
  onTick: (on: boolean) => void;
  busy: boolean;
  /** Why this one waits, beside what is said for all of them. */
  reasons: readonly string[];
  /** Why it stayed open at the last press. */
  left?: string;
  /** Somebody else may have written what it says: the beginning of each text is shown. */
  others: boolean;
  onDecided: () => void;
}) {
  const [line, more] = [useId(), useId()];
  const [opened, setOpened] = useState(false);
  const one = useDecide(answer, change, onDecided);
  const { proposal } = change;
  const made = proposal.status === "applied";
  const gone = isGone(change);
  const can = canBeMade(change);
  const Sign = made ? Check : (SIGNS[proposal.tool] ?? Plus);
  const problem = gone ? t("error.aiProposalGone") : change.problem;
  return (
    // What the keyboard comes to scrolls clear of the buttons, which stand over the end of the list.
    <li className="flex items-start gap-1 py-1 pe-1 [&_a]:scroll-mb-24 [&_button]:scroll-mb-24 [&_input]:scroll-mb-24" data-ai-change={proposal.status}>
      <label className="flex shrink-0 p-2 touch:p-3.5">
        <input
          type="checkbox"
          className="h-4 w-4 accent-blue-600"
          checked={ticked}
          disabled={busy || !can}
          aria-labelledby={line}
          aria-describedby={more}
          onChange={(e) => onTick(e.target.checked)}
          data-ai-tick={proposal.id}
        />
      </label>
      <div className="min-w-0 flex-1 space-y-1 py-1.5 touch:py-3">
        <div className="flex items-start gap-2">
          <Sign size={16} aria-hidden="true" className={`mt-0.5 shrink-0 ${made ? "text-green-700 dark:text-green-400" : isTrash(change) ? RED : FAINT}`} />
          <Line change={change} id={line} />
        </div>
        <div id={more} className="space-y-1 empty:hidden">
          <Written changes={change.changes} others={others} />
          <LeftOut left={proposal.leftOut} />
          {!made && problem && <p className={`text-xs break-words ${RED}`}>{problem}</p>}
          {reasons.length > 0 && (
            <p className={`text-xs break-words ${AMBER}`} data-ai-waits={proposal.waits.join(" ")}>
              {reasons.join(" ")}
            </p>
          )}
          {left && left !== problem && (
            <p role="alert" className={`text-xs break-words ${AMBER}`} data-ai-stayed-open>
              {left}
            </p>
          )}
        </div>
      </div>
      <Button type="button" variant="ghost" className={`${SMALL} shrink-0 touch:min-w-11`} aria-label={`${t("ai.changes.preview")}: ${changeText(change)}`} title={t("ai.changes.preview")} onClick={() => setOpened(true)} data-ai-preview>
        <Eye size={16} aria-hidden="true" />
      </Button>
      {opened && (
        <Sheet
          title={changeName(proposal.tool)}
          onClose={() => setOpened(false)}
          wide
          footer={
            <>
              <div className="basis-full empty:hidden">
                {one.lost ? <Checking /> : asksToLookAgain(one.error) ? <p role="alert" className={`text-sm ${AMBER}`}>{t("ai.changes.changedSince")}</p> : <ErrorText error={one.error} />}
              </div>
              <Button type="button" variant="ghost" onClick={() => setOpened(false)}>
                {t("common.close")}
              </Button>
              <Button type="button" variant="ghost" aria-disabled={busy || one.busy || undefined} onClick={() => !busy && one.press(false)} data-ai-dismiss>
                {t("ai.changes.dismiss")}
              </Button>
              {!gone && (
                <Button type="button" className={isTrash(change) || change.overwrites ? DANGER : ""} disabled={!!change.problem} aria-disabled={busy || one.busy || undefined} onClick={() => !busy && one.press(true)} data-ai-apply>
                  {pressText(change)}
                </Button>
              )}
            </>
          }
        >
          <ProposalPreviewBody preview={change} />
        </Sheet>
      )}
    </li>
  );
}

/** What a press for one change does, in words. */
export const pressText = (change: AiProposalPreview): string =>
  addsAgain(change.proposal) ? t("ai.changes.addAgain") : change.overwrites ? t("ai.changes.applyReplace") : t("ai.changes.apply");

