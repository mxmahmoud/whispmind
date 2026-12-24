/** The voice of the assistant's chat, as the plugin's panel gets it (`whispmind.ui.ai.voice`). */
import { canVoice, whereTo } from "./means";
import { DictateButton, VoiceButton } from "./VoiceButtons";
import { VoiceChat } from "./VoiceChat";

export const voiceUi = {
  /** Whether the server and this browser offer it at all: without it, none of the pieces is drawn. */
  canVoice,
  /** Where what is said goes, for the note that tells what the chat sends. */
  whereTo,
  /** Opens the voice chat (`onStart`), once the person knows where what they say may go. */
  VoiceButton,
  /** Writes what is said in the text field. */
  DictateButton,
  /** The voice chat itself, in the place of the text field. */
  VoiceChat,
};
