/** The routes of AI runs (apps/server/src/routes/ai.ts). Runs are not started here: the assistant's chat does that. */
import type { AiInfo, AiOwnRun, AiProposalPreview, AiRunPreview, AiRunProposalView, AiRunView, Locale } from "@whispmind/shared";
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

const id = encodeURIComponent;

/** Runs turned off or a run that is gone (404), or a guest who may not run anything (403): nothing to show, which is no error. */
const absent = (e: unknown) => e instanceof ApiError && (e.status === 404 || e.status === 403);

/** Refused because administrators have turned AI runs off, perhaps since they were offered. The error's own text says so. */
export const isRunsOff = (e: unknown) => e instanceof ApiError && e.code === "ai_runs_off";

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
    api<{ proposal: AiRunProposalView }>(`/ai/runs/${id(runId)}/proposals/${id(proposalId)}/apply`, { method: "POST", body: { revision } }),
  dismissProposal: (runId: string, proposalId: string) =>
    api<{ proposal: AiRunProposalView }>(`/ai/runs/${id(runId)}/proposals/${id(proposalId)}/dismiss`, { method: "POST" }),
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
