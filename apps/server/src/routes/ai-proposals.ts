import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { and, desc, eq, gte, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import { AI_QUICK, AI_UNDO_DAYS, isCalendarDay, t, type AiChangeEntry, type AiChangeLeft, type AiProposalPreview, type AiRunProposalView } from "@whispmind/shared";
import {
  applyAnswer,
  applyProposal,
  changesOf,
  currentChange,
  dismissAnswer,
  dismissProposal,
  failInterrupted,
  previewOf,
  proposalRun,
  proposalView,
  trashStaying,
  undoAnswer,
  undoProposal,
  waitsIn,
  wentAlong,
} from "../ai-proposals.js";
import { resumeUndo } from "../ai-undo.js";
import { aiRunProposals, aiRuns } from "../db/schema.js";
import { forbidden, HttpError, notFound, parseBody, requireUser } from "../http.js";
import { isInternal } from "../internal.js";
import { requireAiRuns, startOf } from "./ai.js";

/**
 * The changes an AI run suggested, or a quick answer made or suggested, over HTTP: their owner looks at one (what it would
 * write beside what is there now), applies it or dismisses it, takes an applied one back or makes it again. Each is decided
 * once, alone or with others at one press, or by a word in the chat where a word is enough. Only a person signed in to the app does any of
 * it: neither the engine, nor a plugin acting for them, nor an API token can, and no model reads the word.
 *
 * What was applied can be taken back while AI runs are turned off, too: it takes no model.
 */

type RunParams = { Params: { id: string } };
type ProposalParams = { Params: { id: string; pid: string } };

/** The day where the person is, for the columns of a new row that begin with today: the server doesn't know their time zone. */
const today = z.string().refine(isCalendarDay).optional();
/** `revision`: that of the preview they looked at (AiProposalPreview). */
const applyInput = z.strictObject({ revision: z.string().max(100).optional(), today });

/**
 * Several of one run or answer, each with the revision that was on their screen: without one, nothing says what they looked at. `byWords`:
 * the person said or typed that they are to be applied, and pressed nothing.
 */
const someInput = z.strictObject({
  proposals: z.array(z.strictObject({ id: z.string().min(1).max(64), revision: z.string().min(1).max(100) })).min(1).max(200),
  byWords: z.literal(true).optional(),
  today,
});
const idsInput = z.strictObject({ ids: z.array(z.string().min(1).max(64)).min(1).max(200) });

/** The pages and rows, each with the revision of what was shown of it (AiStays). */
const trashInput = z.strictObject({ pages: z.array(z.strictObject({ id: z.string().min(1).max(64), revision: z.string().max(100) })).min(1).max(200) });

const listQuery = z.object({ limit: z.coerce.number().int().min(1).max(200).default(100) });

const decided = () => new HttpError(409, "proposal_decided", t("error.aiProposalDecided"));

export const aiProposalRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;
  failInterrupted(db);
  resumeUndo(db);

  // What is suggested stays out of the browser's copies for offline use, as the run itself (routes/ai.ts).
  app.addHook("onRequest", async (_req, reply) => {
    reply.header("cache-control", "private, no-store");
  });

  /** A finished run, or quick answer, of this person's; anything else is answered as if it didn't exist. */
  function ownRun(userId: string, id: string) {
    const run = db
      .select({ id: aiRuns.id, result: aiRuns.result })
      .from(aiRuns)
      .where(and(eq(aiRuns.id, id), eq(aiRuns.userId, userId), eq(aiRuns.status, "done")))
      .get();
    if (!run) throw notFound();
    return run;
  }
  /** A change of it. */
  function ownChange(userId: string, params: ProposalParams["Params"]) {
    const run = ownRun(userId, params.id);
    const proposal = db.select().from(aiRunProposals).where(and(eq(aiRunProposals.id, params.pid), eq(aiRunProposals.runId, run.id))).get();
    if (!proposal) throw notFound();
    return { proposal, result: run.result };
  }
  /** The person who decides, themselves. */
  function decider(req: FastifyRequest, who: (req: FastifyRequest) => ReturnType<typeof requireUser>) {
    const user = who(req);
    if (isInternal(req.headers)) throw forbidden();
    return user;
  }
  const withRuns = (req: FastifyRequest) => requireAiRuns(app, req);

  app.get<ProposalParams>("/runs/:id/proposals/:pid/preview", async (req): Promise<AiProposalPreview> => {
    const user = requireAiRuns(app, req);
    const { proposal, result } = ownChange(user.id, req.params);
    return previewOf(app, user.id, result, proposal);
  });

  // Answers with the suggestion as it is afterwards, also when it was refused: its status is then "failed", and its
  // error says why.
  app.post<ProposalParams>("/runs/:id/proposals/:pid/apply", async (req): Promise<{ proposal: AiRunProposalView }> => {
    // Somebody else's is answered as one that doesn't exist before anything else is said.
    const user = withRuns(req);
    const { proposal, result } = ownChange(user.id, req.params);
    if (isInternal(req.headers)) throw forbidden();
    const { revision, today } = parseBody(applyInput, req.body ?? {});
    if (proposal.status !== "open") throw decided();
    // There already, with a page above it.
    if (wentAlong(db, user.id, proposal)) return { proposal: proposalView(app, user.id, proposal, waitsIn(result)) };
    const now = currentChange(app, user.id, proposalRun(result), proposal);
    if (revision !== undefined && revision !== now.revision) throw new HttpError(409, "proposal_changed", t("error.aiProposalChanged"));
    // What replaces or empties a cell isn't applied unseen: the line of a suggestion is a model's, and may not say so.
    if (revision === undefined && now.overwrites) throw new HttpError(409, "proposal_overwrites", t("error.aiProposalOverwrites"));
    return { proposal: proposalView(app, user.id, await applyProposal(app, user, proposal, now, req, undefined, today), waitsIn(result)) };
  });

  app.post<ProposalParams>("/runs/:id/proposals/:pid/dismiss", async (req): Promise<{ proposal: AiRunProposalView }> => {
    const user = withRuns(req);
    const { proposal, result } = ownChange(user.id, req.params);
    return { proposal: proposalView(app, user.id, dismissProposal(app, user.id, proposal), waitsIn(result)) };
  });

  // Several at one press: those that were in sight and chosen. What can't be applied as it was shown stays open and says why.
  app.post<RunParams>("/runs/:id/apply", async (req): Promise<{ changes: AiProposalPreview[]; left: AiChangeLeft[] }> => {
    const user = decider(req, withRuns);
    const run = ownRun(user.id, req.params.id);
    const { proposals, byWords, today } = parseBody(someInput, req.body);
    return applyAnswer(app, user, run, proposals, req, byWords, today);
  });

  app.post<RunParams>("/runs/:id/dismiss", async (req): Promise<{ changes: AiProposalPreview[] }> => {
    const user = decider(req, withRuns);
    const run = ownRun(user.id, req.params.id);
    return { changes: dismissAnswer(app, user.id, run, parseBody(idsInput, req.body).ids) };
  });

  // What an undo left, as somebody else had added to it: moved to the trash all the same, once the person has seen what goes with it.
  app.post<ProposalParams>("/runs/:id/proposals/:pid/trash", async (req): Promise<{ proposal: AiRunProposalView }> => {
    const user = decider(req, requireUser);
    const { proposal, result } = ownChange(user.id, req.params);
    const { pages } = parseBody(trashInput, req.body);
    return { proposal: proposalView(app, user.id, await trashStaying(app, user, proposal, pages, req), waitsIn(result)) };
  });

  for (const way of ["undo", "redo"] as const) {
    app.post<ProposalParams>(`/runs/:id/proposals/:pid/${way}`, async (req): Promise<{ proposal: AiRunProposalView }> => {
      const user = decider(req, requireUser);
      const { proposal, result } = ownChange(user.id, req.params);
      const { row } = await undoProposal(app, user, proposal, way, req);
      return { proposal: proposalView(app, user.id, row, waitsIn(result)) };
    });

    // All that can be of one answer, one after the other. What stays doesn't keep the others from it.
    app.post<RunParams>(`/runs/:id/${way}`, async (req): Promise<{ changes: AiProposalPreview[]; left: string[] }> => {
      const user = decider(req, requireUser);
      ownRun(user.id, req.params.id);
      return undoAnswer(app, user, req.params.id, way, req);
    });
  }

  app.get<RunParams>("/runs/:id/changes", async (req): Promise<{ changes: AiProposalPreview[] }> => {
    const user = requireUser(req);
    const run = ownRun(user.id, req.params.id);
    return { changes: changesOf(app, user.id, run.id, run.result) };
  });

  // What the assistant changed for this person in the last AI_UNDO_DAYS days, the latest first.
  app.get("/changes", async (req): Promise<{ changes: AiChangeEntry[] }> => {
    const user = requireUser(req);
    const { limit } = parseBody(listQuery, req.query);
    const since = new Date(Date.now() - AI_UNDO_DAYS * 24 * 3600_000);
    const rows = db
      .select({ proposal: aiRunProposals, recipe: aiRuns.recipe, question: sql<unknown>`substr(json_extract(${aiRuns.input}, '$.request.question'), 1, 500)` })
      .from(aiRunProposals)
      .innerJoin(aiRuns, eq(aiRuns.id, aiRunProposals.runId))
      .where(and(eq(aiRuns.userId, user.id), eq(aiRuns.origin, "chat"), isNotNull(aiRunProposals.undo), gte(aiRunProposals.decidedAt, since)))
      .orderBy(desc(aiRunProposals.decidedAt), desc(aiRunProposals.seq))
      .limit(limit)
      .all();
    return {
      changes: rows.map(({ proposal, recipe, question }) => ({
        answer: proposal.runId,
        via: recipe === AI_QUICK ? "quick" : "steps",
        question: startOf(question),
        proposal: proposalView(app, user.id, proposal),
      })),
    };
  });
};
