/** The routes of AI runs (apps/server/src/routes/ai.ts). Runs are not started here: the assistant's chat does that. */
import { localDay } from "@whispmind/shared";
import type { AiAboutMe, AiChangeEntry, AiChangeLeft, AiInfo, AiOwnRun, AiProposalPreview, AiRunPreview, AiRunProposalView, AiRunView, AiSpaceTrust, AiStays, Locale } from "@whispmind/shared";
import { api, ApiError } from "../lib/api";

/** What POST /api/ai/runs/preview takes for a question of the chat. */
export interface AnswerPreviewInput {
  request: {
    question: string;
    page: { id: string } | null;
    scope: "page" | "all";
    depth: "standard" | "thorough";
    web: boolean;
    proposals: boolean;
  };
  effort?: string;
  locale?: Locale;
}

export interface RunAnswer {
  run: AiRunView;
  proposals: AiRunProposalView[];
  /** false: administrators turned AI runs off since. The run can be read and deleted, its suggestions no longer applied. */
  runsOn: boolean;
}

export type TurnBack = "undo" | "redo";

const id = encodeURIComponent;

/** Runs turned off or a run that is gone (404), or a guest who may not run anything (403): nothing to show, which is no error. */
const absent = (e: unknown) => e instanceof ApiError && (e.status === 404 || e.status === 403);

const hasCode = (e: unknown, ...codes: string[]) => e instanceof ApiError && codes.includes(e.code);

/** Refused because administrators have turned AI runs off, perhaps since they were offered. The error's own text says so. */
export const isRunsOff = (e: unknown) => hasCode(e, "ai_runs_off");
/** Things changed since the preview was made: it is shown again, and says so itself. */
export const asksToLookAgain = (e: unknown) => hasCode(e, "proposal_changed", "proposal_overwrites");
/** Decided already, by a second press or in another tab, is no failure: the item then shows what became of it. */
export const unlessDecided = (e: unknown) => {
  if (!hasCode(e, "proposal_decided")) throw e;
};

export const aiRunsApi = {
  info: (): Promise<AiInfo | null> =>
    api<AiInfo>("/ai/info").catch((e) => {
      if (absent(e)) return null;
      throw e;
    }),
  preview: (input: AnswerPreviewInput) => api<AiRunPreview>("/ai/runs/preview", { method: "POST", body: input }),
  /** null: deleted, or someone else's. Reading a finished run marks it seen. */
  run: (runId: string): Promise<RunAnswer | null> =>
    api<RunAnswer>(`/ai/runs/${id(runId)}`).catch((e) => {
      if (absent(e)) return null;
      throw e;
    }),
  cancel: (runId: string) => api<{ cancelled: boolean; run: AiRunView }>(`/ai/runs/${id(runId)}/cancel`, { method: "POST" }),
  remove: (runId: string) => api<{ ok: boolean }>(`/ai/runs/${id(runId)}`, { method: "DELETE" }),
  proposalPreview: (runId: string, proposalId: string) => api<AiProposalPreview>(`/ai/runs/${id(runId)}/proposals/${id(proposalId)}/preview`),
  applyProposal: (runId: string, proposalId: string, revision: string) =>
    api<{ proposal: AiRunProposalView }>(`/ai/runs/${id(runId)}/proposals/${id(proposalId)}/apply`, { method: "POST", body: { revision, today: localDay(new Date()) } }),
  dismissProposal: (runId: string, proposalId: string) =>
    api<{ proposal: AiRunProposalView }>(`/ai/runs/${id(runId)}/proposals/${id(proposalId)}/dismiss`, { method: "POST" }),
  /**
   * Applies several at one press, as they are on screen. What has changed since, or can't be made, stays open: `left` says why. `byWords`: the
   * person said so, and pressed nothing; `above`: what still waits under earlier answers then, for them to be told and to say it once more.
   */
  applySome: (answer: string, shown: readonly AiProposalPreview[], byWords = false) =>
    api<{ changes: AiProposalPreview[]; left: AiChangeLeft[]; above?: { answer: string; change: string }[] }>(`/ai/runs/${id(answer)}/apply`, {
      method: "POST",
      body: { proposals: shown.map((c) => ({ id: c.proposal.id, revision: c.revision })), ...(byWords ? { byWords } : {}), today: localDay(new Date()) },
    }),
  dismissSome: (answer: string, shown: readonly AiProposalPreview[]) =>
    api<{ changes: AiProposalPreview[] }>(`/ai/runs/${id(answer)}/dismiss`, { method: "POST", body: { ids: shown.map((c) => c.proposal.id) } }),
  /** What a quick answer changed or would change, as it is now, also while AI runs are turned off; null: gone. */
  changes: (answer: string): Promise<AiProposalPreview[] | null> =>
    api<{ changes: AiProposalPreview[] }>(`/ai/runs/${id(answer)}/changes`).then(
      (r) => r.changes,
      (e) => {
        if (absent(e)) return null;
        throw e;
      },
    ),
  /** Takes an applied change back, or makes it again. `answer`: the quick answer or the run it belongs to. */
  turnBack: (answer: string, proposalId: string, way: TurnBack) =>
    api<{ proposal: AiRunProposalView }>(`/ai/runs/${id(answer)}/proposals/${id(proposalId)}/${way}`, { method: "POST" }),
  /** The same for all the changes of an answer that can be. */
  turnAllBack: (answer: string, way: TurnBack) => api<{ changes: AiProposalPreview[]; left: string[] }>(`/ai/runs/${id(answer)}/${way}`, { method: "POST" }),
  /** Moves pages and rows to the trash that an undo left, as others had added to them (`stays`, as they were shown). */
  trashStays: (answer: string, proposalId: string, stays: readonly AiStays[]) =>
    api<{ proposal: AiRunProposalView }>(`/ai/runs/${id(answer)}/proposals/${id(proposalId)}/trash`, { method: "POST", body: { pages: stays.map((s) => ({ id: s.id, revision: s.revision })) } }),
  /** What the person wrote about themselves; null: it can't be asked for here. */
  aboutMe: (): Promise<AiAboutMe | null> =>
    api<AiAboutMe>("/ai/about-me").catch((e) => {
      if (absent(e)) return null;
      throw e;
    }),
  saveAboutMe: (text: string) => api<AiAboutMe>("/ai/about-me", { method: "PUT", body: { text } }),
  /** The person's spaces in which others can write too, and whether their texts are trusted. */
  spaces: async (): Promise<AiSpaceTrust[]> => (await api<{ spaces: AiSpaceTrust[] }>("/ai/spaces")).spaces,
  trustSpace: async (spaceId: string, trusted: boolean): Promise<AiSpaceTrust[]> =>
    (await api<{ spaces: AiSpaceTrust[] }>(`/ai/spaces/${id(spaceId)}`, { method: "PUT", body: { trusted } })).spaces,
  /** The changes applied in the last days, the newest first, also while runs are off: undoing takes no model. */
  recentChanges: async (): Promise<AiChangeEntry[]> => {
    try {
      return (await api<{ changes: AiChangeEntry[] }>("/ai/changes?limit=100")).changes;
    } catch (e) {
      if (absent(e)) return [];
      throw e;
    }
  },
  /** One's own runs, also while runs are off. */
  list: async (query: string): Promise<AiOwnRun[]> => {
    try {
      return (await api<{ runs: AiOwnRun[] }>(`/ai/runs?${query}`)).runs;
    } catch (e) {
      if (absent(e)) return [];
      throw e;
    }
  },
};
