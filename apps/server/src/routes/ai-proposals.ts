import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { t, type AiAnswerResult, type AiProposalPreview, type AiRunProposalView } from "@whispmind/shared";
import { applyChange, currentChange, failInterrupted, proposalView, type ProposalRun } from "../ai-proposals.js";
import { aiRunTarget, audit } from "../audit.js";
import { aiRunProposals, aiRuns } from "../db/schema.js";
import { forbidden, HttpError, notFound, parseBody } from "../http.js";
import { isInternal } from "../internal.js";
import { requireAiRuns } from "./ai.js";

/**
 * The changes an AI run suggested, over HTTP: its owner looks at one (what it would write beside what is there now),
 * applies it or dismisses it. Each is decided once. Only a person signed in to the app applies one: neither the engine,
 * nor a plugin acting for them, nor an API token can.
 */

type ProposalParams = { Params: { id: string; pid: string } };

/** `revision`: that of the preview they looked at (AiProposalPreview). */
const applyInput = z.strictObject({ revision: z.string().max(100).optional() });

const decided = () => new HttpError(409, "proposal_decided", t("error.aiProposalDecided"));

export const aiProposalRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;
  failInterrupted(db);

  // What is suggested stays out of the browser's copies for offline use, as the run itself (routes/ai.ts).
  app.addHook("onRequest", async (_req, reply) => {
    reply.header("cache-control", "private, no-store");
  });

  /** A suggestion of a finished run of this person's; anything else is answered as if it didn't exist. */
  function own(req: FastifyRequest<ProposalParams>) {
    const user = requireAiRuns(app, req);
    const found = db
      .select({ proposal: aiRunProposals, result: aiRuns.result })
      .from(aiRunProposals)
      .innerJoin(aiRuns, eq(aiRuns.id, aiRunProposals.runId))
      .where(and(eq(aiRunProposals.id, req.params.pid), eq(aiRuns.id, req.params.id), eq(aiRuns.userId, user.id), eq(aiRuns.status, "done")))
      .get();
    if (!found) throw notFound();
    const { sources, web } = (found.result ?? {}) as Partial<AiAnswerResult>;
    const run: ProposalRun = { sources: Array.isArray(sources) ? sources : [], web: web === true };
    return { user, proposal: found.proposal, run };
  }

  /** The person's other tabs show it as well. */
  const tell = (userId: string, runId: string) => app.liveEvents.notify(userId, { type: "ai_run", runId });

  app.get<ProposalParams>("/runs/:id/proposals/:pid/preview", async (req): Promise<AiProposalPreview> => {
    const { user, proposal, run } = own(req);
    const { change: _change, ...shown } = currentChange(app, user.id, run, proposal);
    return { proposal: proposalView(db, user.id, proposal), ...shown, web: run.web };
  });

  // Answers with the suggestion as it is afterwards, also when it was refused: its status is then "failed", and its
  // error says why.
  app.post<ProposalParams>("/runs/:id/proposals/:pid/apply", async (req): Promise<{ proposal: AiRunProposalView }> => {
    const { user, proposal, run } = own(req);
    if (isInternal(req.headers)) throw forbidden();
    const { revision } = parseBody(applyInput, req.body ?? {});
    if (proposal.status !== "open") throw decided();
    const now = currentChange(app, user.id, run, proposal);
    if (revision !== undefined && revision !== now.revision) throw new HttpError(409, "proposal_changed", t("error.aiProposalChanged"));
    // What replaces or empties a cell isn't applied unseen: the line of a suggestion is a model's, and may not say so.
    if (revision === undefined && now.overwrites) throw new HttpError(409, "proposal_overwrites", t("error.aiProposalOverwrites"));

    const mine = and(eq(aiRunProposals.id, proposal.id), eq(aiRunProposals.status, "open"));
    if (!db.update(aiRunProposals).set({ status: "applying" }).where(mine).run().changes) throw decided();
    // A change that is known not to work isn't tried; for any other, the route it goes through has the last word.
    const applied = now.change ? await applyChange(app, user.id, now.change) : { done: 0, total: 1, ref: null, error: now.problem };
    const error = applied.error === null ? null : applied.done ? t("error.aiProposalPartly", { done: applied.done, total: applied.total, reason: applied.error }) : applied.error;
    const outcome = {
      status: error === null ? ("applied" as const) : ("failed" as const),
      appliedRef: applied.ref,
      error,
      decidedAt: new Date(),
      // Which of its rows are there: its owner can still look at the others.
      ...(error !== null && applied.done ? { arguments: { ...proposal.arguments, added: applied.done } } : {}),
    };
    db.update(aiRunProposals).set(outcome).where(eq(aiRunProposals.id, proposal.id)).run();
    if (applied.done) {
      const rows = applied.total > 1 ? { rows: applied.done } : {};
      audit(db, req, { action: "ai.proposal_applied", target: aiRunTarget({ id: proposal.runId }), details: { tool: proposal.tool, ...rows } });
    }
    tell(user.id, proposal.runId);
    return { proposal: proposalView(db, user.id, { ...proposal, ...outcome }) };
  });

  app.post<ProposalParams>("/runs/:id/proposals/:pid/dismiss", async (req): Promise<{ proposal: AiRunProposalView }> => {
    const { user, proposal } = own(req);
    const row = db
      .update(aiRunProposals)
      .set({ status: "dismissed", decidedAt: new Date() })
      .where(and(eq(aiRunProposals.id, proposal.id), eq(aiRunProposals.status, "open")))
      .returning()
      .get();
    if (!row) throw decided();
    tell(user.id, proposal.runId);
    return { proposal: proposalView(db, user.id, row) };
  });
};
