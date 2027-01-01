import { LOCALE_NAMES, LOCALES, t } from "@whispmind/shared";
import { AUTO, choseAuto, goOnIn, isVoiceChoice, languagesToAsk, setVoiceLanguage, useVoiceLanguage, type VoiceChoice } from "./language";

const nameOf = (choice: VoiceChoice) => (choice === AUTO ? t("ai.voice.automatic") : LOCALE_NAMES[choice]);

/**
 * Says which language is listened in, and lets another one be chosen: "Listening in: Deutsch". What is heard in the wrong
 * language comes out as other words, and nobody can tell why unless the language stands where they speak. `auto`: what hears finds the
 * language out, if it is asked to; anything else hears in one language only.
 */
export function LanguageChoice({ className = "", auto = false }: { className?: string; auto?: boolean }) {
  const language = useVoiceLanguage();
  const chosen: VoiceChoice = auto && choseAuto() ? AUTO : language;
  const choose = (choice: string) => {
    if (!isVoiceChoice(choice)) return;
    // Who chose "Automatic" has it back once the service listens again: this is only for as long as something else does.
    if (!auto && choice !== AUTO && choseAuto()) goOnIn(choice, true);
    else setVoiceLanguage(choice);
  };
  return (
    <label data-voice-language={chosen} className={`flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400 ${className}`}>
      {t("ai.voice.language")}
      <select
        value={chosen}
        onChange={(e) => choose(e.target.value)}
        className="rounded-md border border-neutral-300 bg-transparent px-1.5 py-1 text-neutral-700 max-md:min-h-11 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
      >
        {[...(auto ? [AUTO] : []), ...LOCALES].map((l) => (
          <option key={l} value={l}>
            {nameOf(l)}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Asks which language is spoken, where the device and the interface say two different ones and none was chosen here. The
 * answer is remembered on this device, so it is asked once. Nobody is listened to before it: what is said would be understood
 * in the wrong language, and sent. `auto`: as LanguageChoice has it.
 */
export function LanguageQuestion({ auto = false }: { auto?: boolean }) {
  // Drawn again once one is chosen: then there is nothing more to ask.
  useVoiceLanguage();
  const two = languagesToAsk();
  if (!two) return null;
  return (
    <div data-voice-language-asks className="flex flex-wrap items-center justify-center gap-2 text-sm">
      <span>{t("ai.voice.whichLanguage")}</span>
      {[...two, ...(auto ? [AUTO] : [])].map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => setVoiceLanguage(l)}
          className="min-h-11 rounded-md border border-neutral-300 px-3 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
        >
          {nameOf(l)}
        </button>
      ))}
    </div>
  );
}
