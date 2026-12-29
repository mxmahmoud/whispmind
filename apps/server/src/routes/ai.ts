import type { FastifyInstance, FastifyPluginAsync, FastifyRequest } from "fastify";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import {
  ABOUT_ME_MAX,
  AI_QUICK,
  AI_RECIPES,
  AI_RUN_OPEN_STATUSES,
  AI_RUN_ORIGINS,
  chosenEffort,
  isAiEffortLevel,
  LOCALES,
  type AiAboutMe,
  type AiAdminRun,
  type AiInfo,
  type AiOwnRun,
  type AiRunPreview,
  type AiRunProposalView,
  type AiRunSummary,
  type AiSpaceTrust,
} from "@whispmind/shared";
import { aboutMe, saveAboutMe } from "../about-me.js";
import { proposalView, waitsIn, type Waiting } from "../ai-proposals.js";
import type { AiProvider, AiProviderInfo } from "../ai-types.js";
import { aiRunsOff } from "../ai-runs.js";
import { aiRunTarget, audit } from "../audit.js";
import { aiRunProposals, aiRuns, aiRunSteps, automations, users } from "../db/schema.js";
import { spacesOfOthers, trustSpace } from "../ai-words.js";
import { guestForbidden, isGuest } from "../guests.js";
import { forbidden, notFound, parseBody, requireAdmin, requireUser } from "../http.js";
import { isInternal } from "../internal.js";
import { importCaller } from "../image-import.js";
import { getPageRole } from "../permissions.js";
import { getInstanceSettings } from "../settings.js";
import type { UserRow } from "../users.js";

/**
 * AI runs over HTTP (the engine is ai-runs.ts): what a person may start, a preview of a run before it starts, and
 * their own runs, which they read, stop and delete. No route here starts a run: the assistant plugin does, for a
 * question in the chat, and an automation's `ai` step. API tokens reach none of these routes (api-tokens.ts).
 *
 * With AI runs turned off, the routes answer 404 `ai_runs_off`, but for one's own earlier runs: they hold their owner's
 * questions and answers, who can still list, read and delete them.
 */

/** The signed-in person, on a server where administrators have turned AI runs on (404 `ai_runs_off` otherwise). */
export function requireAiRuns(app: FastifyInstance, req: FastifyRequest): UserRow {
  const user = requireUser(req);
  if (!getInstanceSettings(app.db).aiRuns) throw aiRunsOff();
  return user;
}

/** Refuses a guest where guests may not start runs. Their own earlier runs stay theirs to read, stop and delete. */
function requireStarter(app: FastifyInstance, req: FastifyRequest): UserRow {
  const user = requireAiRuns(app, req);
  if (isGuest(user) && !getInstanceSettings(app.db).aiRunGuests) throw guestForbidden();
  return user;
}

/** The AI service and the requests of the day (the person's, or everyone's once those are used up); null when there is none, or none that lets this person in. */
function serviceFor(app: FastifyInstance, user: UserRow): { info: AiProviderInfo; budget: ReturnType<AiProvider["budget"]> } | null {
  const service = app.aiRuns.provider();
  if (!service) return null;
  try {
    const info = service.info();
    if (!info.available || (isGuest(user) && !info.guests)) return null;
    return { info, budget: service.budget(user.id) };
  } catch (err) {
    app.log.warn({ err }, "The AI service couldn't say what it is");
    return null;
  }
}

/** Whether an assistant can change something for this person: AI runs are on, and there is a service that lets them in. */
export const hasAssistant = (app: FastifyInstance, user: UserRow): boolean => getInstanceSettings(app.db).aiRuns && !!serviceFor(app, user);

/** "1" or "true", "0" or "false" in an address. */
const flag = z.enum(["1", "true", "0", "false"]).transform((v) => v === "1" || v === "true");

const previewInput = z.strictObject({
  origin: z.enum(AI_RUN_ORIGINS).default("chat"),
  recipe: z.enum(AI_RECIPES).optional(),
  request: z.record(z.string(), z.unknown()),
  /** One of the efforts of /info. */
  effort: z.string().max(20).optional(),
  locale: z.enum(LOCALES).optional(),
});

const listQuery = z.object({
  origin: z.enum(AI_RUN_ORIGINS).optional(),
  originId: z.string().min(1).max(200).optional(),
  open: flag.optional(),
  unseen: flag.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

/** Strict: a misspelt filter must not delete more than what was meant. */
const deleteQuery = z.strictObject({
  origin: z.enum(AI_RUN_ORIGINS).optional(),
  originId: z.string().min(1).max(200).optional(),
});

const aboutInput = z.strictObject({ text: z.string().trim().max(ABOUT_ME_MAX) });

type RunParams = { Params: { id: string } };

/** Characters of a question shown in a list. */
const TITLE_MAX = 120;

/** The start of a question on one line; null when there is none. */
export function startOf(question: unknown): string | null {
  if (typeof question !== "string") return null;
  const chars = [...question.replace(/\s+/g, " ").trim()];
  if (chars.length <= TITLE_MAX) return chars.join("") || null;
  const start = chars.slice(0, TITLE_MAX - 1).join("");
  return `${start.trimEnd()}…`;
}

/** Texts of a run stay out of the browser's copies for offline use: they are gone once it is deleted. */
const keepPrivate = (app: FastifyInstance) =>
  app.addHook("onRequest", async (_req, reply) => {
    reply.header("cache-control", "private, no-store");
  });

export const aiRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;
  keepPrivate(app);

  app.get("/info", async (req): Promise<AiInfo> => {
    const user = requireStarter(app, req);
    const settings = getInstanceSettings(db);
    const service = serviceFor(app, user);
    const info = service?.info;
    const web = !!info?.search && settings.aiWeb && !isGuest(user);
    return {
      available: !!service,
      service: info?.service ?? null,
      // Guests get the administrators' choice, as in the chat.
      efforts: info ? (isGuest(user) ? ["default"] : info.efforts) : [],
      effort: isAiEffortLevel(info?.runEffort) ? info.runEffort : "default",
      web,
      searchHost: web ? (info.searchHost ?? null) : null,
      automations: settings.aiAutomations && !isGuest(user),
      about: !!aboutMe(db, user.id),
      automationsPerDay: settings.aiAutomationsPerDay,
      limits: { calls: settings.aiRunCalls, minutes: settings.aiRunMinutes },
      usage: app.aiRuns.usage(user.id),
      budget: service ? { limit: service.budget.limit, used: service.budget.used, scope: service.budget.scope ?? "person" } : null,
    };
  });

  // The spaces in which others may write too, and whether the person trusts what stands there: it may then cause a change that is made
  // at once (users.applyAiChanges). Theirs alone to say, in the app: no token reaches these routes, and no plugin acting for them.
  /**
   * What the person wrote about themselves, for them alone: not for administrators, nor for a plugin that asks in their name (the
   * assistant's gets it where it asks the service, by ai.about in plugins.ts). It isn't noted in the activity log.
   */
  const ownAbout = (req: FastifyRequest) => {
    const user = requireUser(req);
    if (isInternal(req.headers)) throw forbidden();
    return user;
  };
  const about = (user: UserRow): AiAboutMe => ({ text: aboutMe(db, user.id), offered: !!serviceFor(app, user) });
  app.get("/about-me", async (req): Promise<AiAboutMe> => about(ownAbout(req)));
  app.put("/about-me", async (req): Promise<AiAboutMe> => {
    const user = ownAbout(req);
    const { text } = parseBody(aboutInput, req.body);
    // A guest has one where they may use the assistant. What is there can always be deleted.
    if (text && isGuest(user) && !serviceFor(app, user)) throw guestForbidden();
    saveAboutMe(db, user.id, text);
    return about(user);
  });

  app.get("/spaces", async (req): Promise<{ spaces: AiSpaceTrust[] }> => ({ spaces: spacesOfOthers(db, requireUser(req).id) }));
  app.put<{ Params: { id: string } }>("/spaces/:id", async (req): Promise<{ spaces: AiSpaceTrust[] }> => {
    const user = requireUser(req);
    if (isInternal(req.headers)) throw forbidden();
    trustSpace(db, user.id, req.params.id, parseBody(z.strictObject({ trusted: z.boolean() }), req.body).trusted);
    return { spaces: spacesOfOthers(db, user.id) };
  });

  // What a run would do and take, before it starts: nothing is asked of the model, and nothing is stored.
  app.post("/runs/preview", { config: { rateLimit: { max: 60, timeWindow: "1 minute", keyGenerator: importCaller } } }, async (req): Promise<AiRunPreview> => {
    const user = requireStarter(app, req);
    const input = parseBody(previewInput, req.body);
    // As at the start: an effort the service doesn't offer (any more) is the administrators' choice.
    const offered = !isGuest(user) && !!input.effort && !!serviceFor(app, user)?.info.efforts.includes(input.effort);
    const preview = app.aiRuns.preview(user.id, {
      origin: input.origin,
      originId: "preview",
      recipe: input.recipe ?? (input.origin === "chat" ? "answer" : "task"),
      request: input.request,
      effort: offered ? chosenEffort(input.effort) : undefined,
      locale: input.locale,
    });
    return { ...preview, searchHost: preview.web ? preview.searchHost : null };
  });

  /** A person's own runs, with what each was about and the page to go back to. The caller gives nobody else's. */
  function withTitles(user: UserRow, runs: AiRunSummary[]): AiOwnRun[] {
    if (!runs.length) return [];
    const asked = new Map(
      db
        .select({
          id: aiRuns.id,
          // Its start only: a question may be long, and the list is read again each time a run moves on.
          question: sql<unknown>`substr(json_extract(${aiRuns.input}, '$.request.question'), 1, ${4 * TITLE_MAX})`,
          pageId: sql<unknown>`json_extract(${aiRuns.input}, '$.request.page.id')`,
        })
        .from(aiRuns)
        .where(
          and(
            eq(aiRuns.origin, "chat"),
            inArray(
              aiRuns.id,
              runs.map((r) => r.id),
            ),
          ),
        )
        .all()
        .map((r) => [r.id, r]),
    );
    const from = new Map(
      db
        .select({ id: automations.id, name: automations.name, databaseId: automations.databaseId, ownerId: automations.createdBy })
        .from(automations)
        .where(
          inArray(
            automations.id,
            runs.filter((r) => r.origin === "automation").map((r) => r.originId),
          ),
        )
        .all()
        .map((a) => [a.id, a]),
    );
    const roles = new Map<string, boolean>();
    /** Whether they may read a page: to open it, or (`trashed`) to know what it holds. */
    const readable = (id: string, trashed = false) => {
      const key = `${id} ${trashed}`;
      if (!roles.has(key)) roles.set(key, !!getPageRole(db, user.id, id, { includeTrashed: trashed }));
      return roles.get(key)!;
    };
    return runs.map((run) => {
      if (run.origin === "automation") {
        const a = from.get(run.originId);
        // The name of a personal routine is its owner's alone, and it has no page to lead to.
        const known = a && (a.databaseId ? readable(a.databaseId, true) : a.ownerId === user.id);
        return { ...run, title: (known && a.name.trim()) || null, pageId: a?.databaseId && readable(a.databaseId) ? a.databaseId : null };
      }
      const { question, pageId } = asked.get(run.id) ?? {};
      return { ...run, title: startOf(question), pageId: typeof pageId === "string" && readable(pageId) ? pageId : null };
    });
  }

  app.get("/runs", async (req) => {
    const user = requireUser(req);
    return { runs: withTitles(user, app.aiRuns.list(user.id, parseBody(listQuery, req.query))) };
  });

  /** The changes a run suggests, in the order it made them. The caller has checked whose run it is. */
  const proposalsOf = (userId: string, runId: string, waiting: Waiting): AiRunProposalView[] =>
    db
      .select()
      .from(aiRunProposals)
      .where(eq(aiRunProposals.runId, runId))
      .orderBy(asc(aiRunProposals.seq))
      .all()
      .map((p) => proposalView(app, userId, p, waiting));

  // Someone else's run is answered as one that doesn't exist, to administrators too. Reading a finished run marks it seen.
  // `runsOn`: while AI runs are off, what it suggests can be read, but neither applied nor dismissed.
  app.get<RunParams>("/runs/:id", async (req) => {
    const user = requireUser(req);
    const run = app.aiRuns.get(user.id, req.params.id, { seen: true });
    if (!run) throw notFound();
    return { run, proposals: proposalsOf(user.id, run.id, waitsIn(run.result)), runsOn: getInstanceSettings(db).aiRuns };
  });

  // A run that is over (or handing over its result) stays as it is: `cancelled` is false.
  app.post<RunParams>("/runs/:id/cancel", async (req) => {
    const user = requireAiRuns(app, req);
    const run = app.aiRuns.get(user.id, req.params.id);
    if (!run) throw notFound();
    const cancelled = app.aiRuns.cancel(user.id, run.id);
    return { cancelled, run: app.aiRuns.get(user.id, run.id) ?? run };
  });

  // For good, with its answer, its steps and what it suggested; one at work is stopped first.
  app.delete<RunParams>("/runs/:id", async (req) => {
    const user = requireUser(req);
    if (!app.aiRuns.delete(user.id, { id: req.params.id })) throw notFound();
    return { ok: true };
  });

  // All one's runs, or those of the chat, of one conversation or of one automation.
  app.delete("/runs", async (req) => {
    const user = requireUser(req);
    return { deleted: app.aiRuns.delete(user.id, parseBody(deleteQuery, req.query)) };
  });
};

const adminQuery = z.object({ open: flag.optional(), limit: z.coerce.number().int().min(1).max(200).default(50) });

/** Everyone's runs, for administrators: whose, where from and how they go, but nothing of what was asked or answered. */
export const aiAdminRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;
  keepPrivate(app);
  app.addHook("preHandler", async (req) => {
    requireAiRuns(app, req);
    requireAdmin(req);
  });

  /** The latest runs first: all of them, those not over (`open`), or one. */
  function adminRuns(filter: { id?: string; open?: boolean; limit: number }): AiAdminRun[] {
    const rows = db
      .select({
        id: aiRuns.id,
        userId: users.id,
        name: users.name,
        email: users.email,
        origin: aiRuns.origin,
        status: aiRuns.status,
        error: aiRuns.error,
        cancelRequested: aiRuns.cancelRequested,
        calls: aiRuns.calls,
        maxCalls: sql<number | null>`json_extract(${aiRuns.input}, '$.limits.calls')`,
        tokensIn: aiRuns.tokensIn,
        tokensOut: aiRuns.tokensOut,
        createdAt: aiRuns.createdAt,
        startedAt: aiRuns.startedAt,
        finishedAt: aiRuns.finishedAt,
      })
      .from(aiRuns)
      .innerJoin(users, eq(users.id, aiRuns.userId))
      .where(and(ne(aiRuns.recipe, AI_QUICK), filter.id ? eq(aiRuns.id, filter.id) : undefined, filter.open ? inArray(aiRuns.status, [...AI_RUN_OPEN_STATUSES]) : undefined))
      .orderBy(desc(aiRuns.createdAt), desc(aiRuns.id))
      .limit(filter.limit)
      .all();
    if (!rows.length) return [];
    // The time of its steps over all their tries, and of the one under way until now.
    const now = Date.now();
    const worked = new Map<string, number>();
    const steps = db
      .select({ runId: aiRunSteps.runId, status: aiRunSteps.status, durationMs: aiRunSteps.durationMs, startedAt: aiRunSteps.startedAt })
      .from(aiRunSteps)
      .where(
        inArray(
          aiRunSteps.runId,
          rows.map((r) => r.id),
        ),
      )
      .all();
    for (const s of steps) {
      const underWay = s.status === "running" && s.startedAt ? Math.max(0, now - s.startedAt.getTime()) : 0;
      worked.set(s.runId, (worked.get(s.runId) ?? 0) + (s.durationMs ?? 0) + underWay);
    }
    return rows.map(({ userId, name, email, maxCalls, createdAt, startedAt, finishedAt, ...run }) => ({
      ...run,
      person: { id: userId, name, email },
      maxCalls: maxCalls ?? 0,
      durationMs: worked.get(run.id) ?? 0,
      createdAt: createdAt.toISOString(),
      startedAt: startedAt?.toISOString() ?? null,
      finishedAt: finishedAt?.toISOString() ?? null,
    }));
  }

  app.get("/runs", async (req) => ({ runs: adminRuns(parseBody(adminQuery, req.query)) }));

  // The log says who stopped it: the line of its end names its owner.
  app.post<RunParams>("/runs/:id/cancel", async (req) => {
    const [run] = adminRuns({ id: req.params.id, limit: 1 });
    if (!run) throw notFound();
    const cancelled = app.aiRuns.adminCancel(run.id);
    if (cancelled && !run.cancelRequested) {
      audit(db, req, { action: "ai.run_stopped", target: aiRunTarget(run), details: { via: run.origin, member: run.person.name || run.person.email } });
    }
    return { cancelled, run: adminRuns({ id: run.id, limit: 1 })[0] ?? run };
  });
};
