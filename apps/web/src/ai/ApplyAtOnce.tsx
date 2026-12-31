import { useId, useState } from "react";
import { useMutation, useQueries, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { t, type AiProposalPreview, type PublicUser } from "@whispmind/shared";
import { Button, ErrorText } from "../components/ui";
import { api } from "../lib/api";
import { AI_RUNS_KEY } from "../lib/live";
import { useSession } from "../lib/session";
import { aiRunsApi } from "./api";
import { applyText, canBeMade, untickLeft, useTickedOf } from "./ChangeList";
import { addsAgain, stateText } from "./changeText";
import { changesKey, SMALL } from "./UndoChange";

/** Whether the person has what they ask for changed at once; kept on the server, and only changed by them, in the app. */
function useAtOnce() {
  const { user } = useSession();
  const qc = useQueryClient();
  /** As it was pressed, until the server has answered: the box doesn't jump back under the finger. */
  const [pressed, setPressed] = useState<boolean | null>(null);
  const save = useMutation({
    mutationFn: (on: boolean) => api<{ user: PublicUser }>("/auth/me", { method: "PATCH", body: { applyAiChanges: on } }),
    onMutate: (on) => setPressed(on),
    onSuccess: (now) => {
      qc.setQueryData(["me"], now.user);
      // What waits says why, which may be another reason now.
      void qc.invalidateQueries({ queryKey: ["ai-run"] });
    },
    onSettled: () => setPressed(null),
  });
  return { on: pressed ?? !!user?.applyAiChanges, userId: user?.id ?? "", save };
}

const SPACES_KEY = ["ai-spaces"] as const;

/** Trusts a space, or no longer: kept on the server, for this person alone. What waits because of it is read again. */
function useTrust() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, trusted }: { id: string; trusted: boolean }) => aiRunsApi.trustSpace(id, trusted),
    onSuccess: (spaces) => void qc.setQueryData(SPACES_KEY, spaces),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: SPACES_KEY }), qc.invalidateQueries({ queryKey: ["ai-run"] })]),
  });
}

/** Below the setting: the spaces in which others can read or write, which make changes wait unless the person trusts them. */
function TrustedSpaces() {
  const title = useId();
  const plain = useId();
  const spaces = useQuery({ queryKey: SPACES_KEY, queryFn: aiRunsApi.spaces, refetchOnMount: "always" });
  const save = useTrust();
  if (!spaces.data?.length) return <ErrorText error={spaces.error} />;
  return (
    <div role="group" aria-labelledby={title} aria-describedby={plain} className="mt-3 ms-6 space-y-1.5" data-ai-trust>
      <p id={title}>{t("ai.trust.title")}</p>
      <ul>
        {spaces.data.map((s) => (
          <li key={s.id}>
            <label className="flex items-start gap-2 py-1 touch:min-h-11 touch:py-2.5">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600"
                // As it was pressed, until the server has answered.
                checked={save.isPending && save.variables.id === s.id ? save.variables.trusted : s.trusted}
                onChange={(e) => save.mutate({ id: s.id, trusted: e.target.checked })}
                data-ai-trust-space={s.id}
              />
              <span className="min-w-0 break-words">
                {s.name}
                <span className="block text-xs text-neutral-600 dark:text-neutral-400">
                  {[
                    s.people > 0 && t("ai.trust.people", { count: s.people }),
                    s.readers > 0 && t("ai.trust.readers", { count: s.readers }),
                    s.guests && t("ai.trust.guests"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <p id={plain} className="text-xs text-neutral-600 dark:text-neutral-400">
        {t("ai.trust.plain")}
        {spaces.data.some((s) => s.guests) && ` ${t("ai.trust.guestsWait")}`}
      </p>
      <ErrorText error={save.error} />
    </div>
  );
}

/** Changes on the screen that waited only as the person is asked each time, by the answer they belong to. */
type Waited = { answer: string; ids: string[] };

function waitedOnScreen(qc: QueryClient): Waited[] {
  return qc.getQueriesData<AiProposalPreview[]>({ queryKey: ["ai-run"], type: "active" }).flatMap(([key, changes]) => {
    if (key[2] !== "changes" || !changes) return [];
    const ids = changes.flatMap((c) => (canBeMade(c) && c.proposal.waits.length && c.proposal.waits.every((why) => why === "off") ? [c.proposal.id] : []));
    return ids.length ? [{ answer: String(key[1]), ids }] : [];
  });
}

/**
 * Once the setting was turned on beside the conversation: how many of those are still open, and one press for them that are ticked, as the
 * lists have it at that moment. The tick of the setting itself applies nothing.
 */
function StillWaiting({ waited }: { waited: readonly Waited[] }) {
  const qc = useQueryClient();
  const read = useQueries({ queries: waited.map(({ answer }) => ({ queryKey: changesKey(answer), queryFn: () => aiRunsApi.changes(answer) })) });
  const tickedOf = useTickedOf(waited.map(({ answer }) => answer));
  const those = waited.map(({ answer, ids }, i) => {
    const all = read[i]?.data ?? [];
    const isOne = (c: AiProposalPreview) => ids.includes(c.proposal.id);
    return { answer, changes: all.filter(isOne), ticked: tickedOf(answer, all).filter(isOne) };
  });
  const proposals = those.flatMap(({ changes }) => changes.map((c) => c.proposal));
  const count = proposals.filter((p) => p.status === "open").length;
  const ticked = those.flatMap((one) => one.ticked);
  const apply = useMutation({
    mutationFn: async (all: typeof those) => {
      for (const { answer, ticked: shown } of all) {
        if (!shown.length) continue;
        const { changes, left } = await aiRunsApi.applySome(answer, shown);
        untickLeft(qc, answer, changes, left);
      }
    },
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: ["ai-run"] }), qc.invalidateQueries({ queryKey: AI_RUNS_KEY })]),
  });
  return (
    <div className="ms-6 mt-2 space-y-1.5 empty:hidden" data-ai-still-waiting>
      <p role="status" className="empty:hidden">
        {count ? t("ai.changes.stillWait", { count }) : apply.isSuccess && proposals.length > 0 && stateText(proposals)}
      </p>
      {ticked.length > 0 && (
        <Button type="button" className={SMALL} aria-disabled={apply.isPending || undefined} onClick={() => !apply.isPending && apply.mutate(those)}>
          {applyText(ticked, count)}
        </Button>
      )}
      <ErrorText error={apply.error} />
    </div>
  );
}

/** The setting, in the chat's settings and in the account. */
export function ApplyAtOnce() {
  const qc = useQueryClient();
  const { on, save } = useAtOnce();
  const [waited, setWaited] = useState<readonly Waited[]>([]);
  const help = useId();
  const turn = (to: boolean) => {
    setWaited(to ? waitedOnScreen(qc) : []);
    save.mutate(to);
  };
  return (
    <div className="text-sm">
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600" checked={on} aria-describedby={help} onChange={(e) => turn(e.target.checked)} data-ai-at-once />
        <span>
          {t("ai.atOnce.label")}
          <span id={help} className="mt-0.5 block text-xs text-neutral-600 dark:text-neutral-400">
            {t("ai.atOnce.help")}
          </span>
        </span>
      </label>
      <ErrorText error={save.error} />
      {on && !save.isPending && waited.length > 0 && <StillWaiting waited={waited} />}
      {/* Whom one trusts makes no difference while one is asked each time. */}
      {on && <TrustedSpaces />}
    </div>
  );
}

/**
 * Under changes that wait because others can read or write in a space: offers to trust it, with what that means. Not for one that is
 * there already, which would be asked about all the same. While they are asked each time it makes a difference only in a list (`listed`),
 * where nothing is ticked because of it.
 */
export function TrustOffer({ changes, listed = false, onTrusted }: { changes: readonly AiProposalPreview[]; listed?: boolean; onTrusted: () => void }) {
  const plain = useId();
  const save = useTrust();
  const spaces = new Map(
    changes.flatMap(({ proposal: p }) => (p.status === "open" && p.waits.includes("untrusted") && (listed || !p.waits.includes("off")) && !addsAgain(p) ? p.trust.map((s) => [s.id, s.name] as const) : [])),
  );
  if (!spaces.size) return <ErrorText error={save.error} />;
  return (
    <div className="space-y-1.5" data-ai-trust-offer>
      <p id={plain} className="text-xs text-neutral-600 dark:text-neutral-400">
        {t("ai.trust.plain")}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {[...spaces].map(([id, name]) => (
          <Button
            key={id}
            type="button"
            variant="ghost"
            className={`${SMALL} max-w-full border border-neutral-300 break-words dark:border-neutral-700`}
            aria-disabled={save.isPending || undefined}
            aria-describedby={plain}
            // Its button goes: the focus stays with the changes.
            onClick={() => !save.isPending && save.mutate({ id, trusted: true }, { onSuccess: onTrusted })}
          >
            {t("ai.trust.offer", { space: name || t("common.untitled") })}
          </Button>
        ))}
      </div>
      <ErrorText error={save.error} />
    </div>
  );
}

/** The people on this device who have said what they want: they aren't asked again. */
const ANSWERED = "whispmind-ai-at-once";

function answered(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(ANSWERED) ?? "[]");
    return Array.isArray(kept) ? kept.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/**
 * Under a change that waits only because the person hasn't turned the setting on: offers that, until they have answered. `onTurnedOn`: the
 * yes was said under these changes, and is meant for them too.
 */
export function AtOnceOffer({ changes, onTurnedOn }: { changes: readonly AiProposalPreview[]; onTurnedOn: () => void }) {
  const { on, userId, save } = useAtOnce();
  const [asks, setAsks] = useState(() => !answered().includes(userId));
  const answer = () => {
    setAsks(false);
    try {
      localStorage.setItem(ANSWERED, JSON.stringify([...answered(), userId].slice(-50)));
    } catch {
      // Not remembered: asked again the next time.
    }
  };
  // Whom the person trusts comes next, once it makes a difference.
  const waits = changes.some(({ proposal: p }) => p.status === "open" && p.waits.includes("off") && p.waits.every((why) => why === "off" || why === "untrusted"));
  if (!asks || on || !waits) return <ErrorText error={save.error} />;
  return (
    <div className="space-y-1.5 rounded-md bg-violet-50 p-2 dark:bg-violet-950/40" data-ai-at-once-offer>
      <p>{t("ai.atOnce.offer")}</p>
      <div className="flex flex-wrap gap-1.5">
        <Button
          type="button"
          className={SMALL}
          onClick={() =>
            save.mutate(true, {
              onSuccess: () => {
                answer();
                onTurnedOn();
              },
            })
          }
        >
          {t("ai.atOnce.yes")}
        </Button>
        <Button type="button" variant="ghost" className={SMALL} onClick={answer}>
          {t("ai.atOnce.no")}
        </Button>
      </div>
    </div>
  );
}
