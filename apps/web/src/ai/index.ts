/**
 * The pieces of the assistant's chat and of AI runs that a plugin's browser code gets as `whispmind.ui.ai`
 * (plugins/registry.ts). The components and the hooks use the app's React Query: draw them in a panel or a block, not
 * in a dialog of `ui.showDialog`, which is a root of its own.
 *
 * The assistant's own chat has one kind of answer, which starts no run. It still shows a run of an earlier conversation
 * (RunCard), and the pieces that offer and start one (RunOffer, RunMode, StepsButton, looksComplex, needsConsent,
 * consentMemory) stay for other plugins that were written with them.
 */
import { consentWords, plainConsent } from "@whispmind/shared";
import { AboutMeLink } from "./AboutMe";
import { ApplyAtOnce } from "./ApplyAtOnce";
import { consentMemory, needsConsent, runAvailability } from "./availability";
import { useByWord } from "./byWord";
import { ChangeCards } from "./ChangeCards";
import { looksComplex } from "./complexity";
import { EffortPicker } from "./EffortPicker";
import { useAiInfo, useRun, watchRuns } from "./hooks";
import { ProposalList } from "./ProposalList";
import { RunCard } from "./RunCard";
import { RunMode, StepsButton } from "./RunMode";
import { RunOffer } from "./RunOffer";
import { voiceUi } from "./voice";

export const aiUi = {
  /** The consent before a run: for a plugin that starts runs itself. */
  RunOffer,
  /** A run in the conversation: timeline, answer, sources, suggested changes. */
  RunCard,
  /** The changes a run suggests (RunCard shows it already). */
  ProposalList,
  /** What an answer of the chat changed or would change, with Undo, or Apply and Dismiss. */
  ChangeCards,
  /**
   * For the text field of a chat with ChangeCards: whether what is typed is an "apply it" to the changes of the newest answer (`takes`), what
   * applies those a word is enough for (`apply`), and why others stayed open (`note`). No model is asked. The voice chat does so by itself.
   */
  useByWord,
  /** The person's setting "Apply the assistant's changes at once". */
  ApplyAtOnce,
  /** The way to what the person wrote about themselves, in their account. */
  AboutMeLink,
  EffortPicker,
  /** A composer's choice between a quick answer, a direct answer and work in steps, with the depth: no longer in the assistant's chat. */
  RunMode,
  /** The hint above a composer, "Work this out in steps" under an answer, and the button of one that needs them: no longer in the assistant's chat. */
  StepsButton,
  /** Whether runs are offered at all, and why one can't start just now. */
  useAiInfo,
  runAvailability,
  useRun,
  /** For the round button's dot, outside React. */
  watchRuns,
  /** By the shape of a request alone, whether to show the hint. */
  looksComplex,
  /** Whether to show the consent before a run, and the conversations that asked not to be asked again. */
  needsConsent,
  consentMemory,
  /**
   * A short yes or no, in the person's own words, to the assistant's question whether it may look something up on the
   * web; null for anything else. Typed or said, in any of the app's languages.
   */
  consentWords,
  /** Whether such a message is the yes or the no and nothing more: anything else in it has to go along with the answer. */
  plainConsent,
  /** The voice chat, the voice command and reading aloud. */
  voice: voiceUi,
};

export type AiUi = typeof aiUi;
