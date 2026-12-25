/** The voice of the assistant's chat, as the plugin's panel gets it (`whispmind.ui.ai.voice`). */
import { canVoice, whereTo } from "./means";
import { ListenButton, useCanRead } from "./ListenButton";
import { CommandLine, DictateButton, VoiceButton } from "./VoiceButtons";
import { VoiceChat } from "./VoiceChat";

export const voiceUi = {
  /** Whether the server and this browser offer it at all: without it, none of the pieces is drawn. */
  canVoice,
  /** Where what is said goes, for the note that tells what the chat sends. */
  whereTo,
  /** Opens the voice chat (`onStart`), once the person knows where what they say may go. */
  VoiceButton,
  /** The voice command: writes what is said in the text field, to be looked over and sent. */
  DictateButton,
  /** What the voice command is doing, for the place above the field. */
  CommandLine,
  /** Whether answers can be read aloud here, also where nothing can be heard (a hook). */
  useCanRead,
  /** Reads one answer aloud. */
  ListenButton,
  /** The voice chat itself, in the place of the text field. */
  VoiceChat,
};
