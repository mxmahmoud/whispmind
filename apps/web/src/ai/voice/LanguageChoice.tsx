import { isLocale, LOCALE_NAMES, LOCALES, t } from "@whispmind/shared";
import { languagesToAsk, setVoiceLanguage, useVoiceLanguage } from "./language";

/**
 * Says which language is listened in, and lets another one be chosen: "Listening in: Deutsch". What is heard in the wrong
 * language comes out as other words, and nobody can tell why unless the language stands where they speak.
 */
export function LanguageChoice({ className = "" }: { className?: string }) {
  const language = useVoiceLanguage();
  return (
    <label data-voice-language={language} className={`flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400 ${className}`}>
      {t("ai.voice.language")}
      <select
        value={language}
        onChange={(e) => isLocale(e.target.value) && setVoiceLanguage(e.target.value)}
        className="rounded-md border border-neutral-300 bg-transparent px-1.5 py-1 text-neutral-700 max-md:min-h-11 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
      >
        {LOCALES.map((l) => (
          <option key={l} value={l}>
            {LOCALE_NAMES[l]}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Asks which language is spoken, where the device and the interface say two different ones and none was chosen here. The
 * answer is remembered on this device, so it is asked once. Nobody is listened to before it: what is said would be understood
 * in the wrong language, and sent.
 */
export function LanguageQuestion() {
  // Drawn again once one is chosen: then there is nothing more to ask.
  useVoiceLanguage();
  const two = languagesToAsk();
  if (!two) return null;
  return (
    <div data-voice-language-asks className="flex flex-wrap items-center justify-center gap-2 text-sm">
      <span>{t("ai.voice.whichLanguage")}</span>
      {two.map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => setVoiceLanguage(l)}
          className="min-h-11 rounded-md border border-neutral-300 px-3 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
        >
          {LOCALE_NAMES[l]}
        </button>
      ))}
    </div>
  );
}
