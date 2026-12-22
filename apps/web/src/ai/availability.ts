/** Whether a run can be started, with what, and whether to ask first. No React here. */
import { AI_RUN_DEPTHS, t, type AiInfo, type AiRunDepth } from "@whispmind/shared";

/**
 * Whether the chat offers to work in steps at all, and why it can't just now. Without an AI service, or with runs
 * turned off (no info), nothing is offered; a used-up limit leaves the control in view, switched off, with the reason.
 */
export function runAvailability(info: AiInfo | null | undefined): { offered: boolean; blocked: string | null } {
  if (!info?.available) return { offered: false, blocked: null };
  const { budget, usage } = info;
  if (budget && budget.limit > 0 && budget.used >= budget.limit) {
    return { offered: true, blocked: t(budget.scope === "server" ? "error.aiDailyLimitAll" : "error.aiDailyLimit") };
  }
  if (usage.open >= usage.openMax) return { offered: true, blocked: t("error.aiRunsOpen", { max: usage.openMax }) };
  if (usage.usedDay >= usage.perDay) return { offered: true, blocked: t("error.aiRunsPerDay", { max: usage.perDay }) };
  if (usage.usedHour >= usage.perHour) return { offered: true, blocked: t("error.aiRunsPerHour", { max: usage.perHour }) };
  return { offered: true, blocked: null };
}

/** What a person chose for a run. `effort`: one of AiInfo.efforts, "default" leaving it to the administrators. */
export interface RunChoice {
  depth: AiRunDepth;
  web: boolean;
  proposals: boolean;
  effort: string;
}

/** A choice kept to what is allowed now: no web where it isn't offered, no changes for someone who may not edit. */
export function runChoice(wanted: Partial<RunChoice>, info: AiInfo | null | undefined, canEdit: boolean): RunChoice {
  return {
    depth: AI_RUN_DEPTHS.includes(wanted.depth as AiRunDepth) ? (wanted.depth as AiRunDepth) : "standard",
    web: !!wanted.web && !!info?.web,
    proposals: !!wanted.proposals && canEdit,
    effort: wanted.effort && info?.efforts.includes(wanted.effort) ? wanted.effort : "default",
  };
}

/** What Start sends: "don't ask again" only while its box is on screen, which it isn't for a run that searches the web. */
export const startChoice = (choice: RunChoice, dontAskAgain: boolean) => ({ ...choice, dontAskAgain: dontAskAgain && !choice.web });

/**
 * The consent is shown before each run, unless the person said not to ask again in this conversation; a run that
 * searches the web always asks, because its search words leave the server.
 */
export const needsConsent = (dontAskAgain: boolean, web: boolean) => web || !dontAskAgain;

/** The conversations of this tab whose consent isn't asked again. Forgotten when the page is reloaded. */
const agreed = new Set<string>();
export const consentMemory = {
  has: (conversationId: string) => agreed.has(conversationId),
  remember: (conversationId: string) => void agreed.add(conversationId),
  forget: (conversationId?: string) => void (conversationId === undefined ? agreed.clear() : agreed.delete(conversationId)),
};
