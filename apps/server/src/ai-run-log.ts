import type { FastifyInstance } from "fastify";
import { and, count, eq, sum } from "drizzle-orm";
import { aiRunErrorKey, isLocale, tIn, DEFAULT_LOCALE, type Locale } from "@whispmind/shared";
import type { AiRunEvent } from "./ai-runs.js";
import type { AiRunRecord } from "./ai-types.js";
import { aiRunTarget, audit, automationTarget } from "./audit.js";
import { aiRunProposals, aiRunSteps, automations, users } from "./db/schema.js";

/**
 * What the server notes and says when an AI run starts or ends:
 * - a line in the activity log: whose run, from the chat or for which automation, how it ended, its model calls and the
 *   time it worked. Never what was asked, read or answered;
 * - for a question in the chat, a push to its owner's devices once it ended by itself (answered, with changes suggested,
 *   or failed), only when none of their tabs is open to show it. Never an e-mail, and nothing of the text. The runs of
 *   automations have the automation's own history and notices.
 *
 * Gives a way to stop.
 */
export function watchAiRuns(app: FastifyInstance): () => void {
  return app.aiRuns.on((event) => {
    record(app, event);
    if (event.type === "finished") void tell(app, event.run).catch((err) => app.log.warn({ err }, "Couldn't send the notice of an AI run"));
  });
}

function record({ db }: FastifyInstance, { type, run }: AiRunEvent) {
  // The person the run works for, with their rights: also the one an automation runs as.
  const actor = db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(eq(users.id, run.userId)).get() ?? null;
  const automation =
    run.origin === "automation"
      ? db.select({ id: automations.id, name: automations.name, databaseId: automations.databaseId }).from(automations).where(eq(automations.id, run.originId)).get()
      : null;
  const details: Record<string, unknown> = { via: run.origin };
  if (run.origin === "automation") details.automation = run.originId;
  if (type === "finished") {
    details.status = run.status;
    if (run.error) details.error = run.error;
    details.calls = run.calls;
    const worked = db
      .select({ ms: sum(aiRunSteps.durationMs) })
      .from(aiRunSteps)
      .where(eq(aiRunSteps.runId, run.id))
      .get()?.ms;
    if (worked) details.durationMs = Number(worked);
  }
  audit(db, null, { action: type === "started" ? "ai.run_started" : "ai.run_finished", actor, target: aiRunTarget(run, automation && automationTarget(automation).label), details });
}

async function tell(app: FastifyInstance, run: AiRunRecord) {
  // Stopped by someone, or by turning runs off: nobody waits for it.
  if (run.origin !== "chat" || run.status === "cancelled" || run.error === "forbidden") return;
  if (app.liveEvents.connected(run.userId)) return;
  const owner = app.db.select({ locale: users.locale, disabled: users.disabled }).from(users).where(eq(users.id, run.userId)).get();
  if (!owner || owner.disabled) return;
  const locale: Locale = isLocale(owner.locale) ? owner.locale : DEFAULT_LOCALE;
  const suggested =
    run.status === "done"
      ? (app.db
          .select({ n: count() })
          .from(aiRunProposals)
          .where(and(eq(aiRunProposals.runId, run.id), eq(aiRunProposals.status, "open")))
          .get()?.n ?? 0)
      : 0;
  const [title, body] =
    run.status !== "done"
      ? [tIn(locale, "ai.notice.failed"), tIn(locale, aiRunErrorKey(run.error))]
      : suggested
        ? [tIn(locale, "ai.notice.suggestions", { count: suggested }), tIn(locale, "ai.notice.suggestionsBody")]
        : [tIn(locale, "ai.notice.done"), tIn(locale, "ai.notice.doneBody")];
  // On a device, the notice of a newer run of the conversation takes the place of the older one.
  await app.notifier.push(run.userId, { title, body, url: "/", tag: `ai-run:${run.originId}` });
}
