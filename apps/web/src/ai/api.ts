/** The routes of AI runs (apps/server/src/routes/ai.ts). Runs are not started here: the assistant's chat does that. */
import type { AiInfo, AiProposalPreview, AiRunPreview, AiRunProposalView, AiRunSummary, AiRunView, Locale } from "@whispmind/shared";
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
}

const id = encodeURIComponent;

/** Runs turned off (404), or a guest who may not run anything (403): there is nothing to offer, which is no error. */
const absent = (e: unknown) => e instanceof ApiError && (e.status === 404 || e.status === 403);

export const aiRunsApi = {
  info: (): Promise<AiInfo | null> =>
    api<AiInfo>("/ai/info").catch((e) => {
      if (absent(e)) return null;
      throw e;
    }),
  preview: (input: AnswerPreviewInput) => api<AiRunPreview>("/ai/runs/preview", { method: "POST", body: input }),
  /** null: deleted, someone else's, or runs are off. Reading a finished run marks it seen. */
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
  list: async (query: string): Promise<AiRunSummary[]> => {
    try {
      return (await api<{ runs: AiRunSummary[] }>(`/ai/runs?${query}`)).runs;
    } catch (e) {
      if (absent(e)) return [];
      throw e;
    }
  },
};
