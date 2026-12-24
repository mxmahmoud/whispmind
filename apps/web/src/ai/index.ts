/**
 * The pieces of AI runs a plugin's browser code gets as `whispmind.ui.ai` (plugins/registry.ts). The components and the
 * hooks use the app's React Query: draw them in a panel or a block, not in a dialog of `ui.showDialog`, which is a
 * root of its own.
 */
import { consentMemory, needsConsent, runAvailability } from "./availability";
import { looksComplex } from "./complexity";
import { EffortPicker } from "./EffortPicker";
import { useAiInfo, useRun, watchRuns } from "./hooks";
import { ProposalList } from "./ProposalList";
import { RunCard } from "./RunCard";
import { RunMode, StepsButton } from "./RunMode";
import { RunOffer } from "./RunOffer";
import { voiceUi } from "./voice";

export const aiUi = {
  /** The consent before a run. */
  RunOffer,
  /** A run in the conversation: timeline, answer, sources, suggested changes. */
  RunCard,
  /** The changes a run suggests (RunCard shows it already). */
  ProposalList,
  EffortPicker,
  /** The composer's "Direct answer" or "Work in steps", with the depth. */
  RunMode,
  /** The hint above the composer, and "Work this out in steps" under a direct answer. */
  StepsButton,
  /** Whether runs are offered at all, and why one can't start just now. */
  useAiInfo,
  runAvailability,
  useRun,
  /** For the round button's dot, outside React. */
  watchRuns,
  /** By the shape of a request alone, whether to show the hint. */
  looksComplex,
  /** Whether to show the consent, and the conversations that asked not to be asked again. */
  needsConsent,
  consentMemory,
  /** The voice chat and dictation. */
  voice: voiceUi,
};

export type AiUi = typeof aiUi;
