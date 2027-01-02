# Translating Whispmind

Whispmind's interface is available in English, French, German, Spanish, Italian, Turkish and Arabic. Each person picks
their language in **My account › Language** (or with the command palette: `Ctrl+K`, then "Language"); until they do, the
browser's language is used, and visitors of public pages get theirs. A language that isn't finished yet shows its
progress in the menu ("Polski (62 %)"): the texts it lacks are shown in English, one by one, so a partial translation is
already useful.

What follows the language:

- every text of the interface, the e-mails and the server's messages;
- dates, times and numbers (`1.500` in German, `1 500` in French), and plurals;
- the names and keywords of emojis in the icon picker (in English for Turkish and Arabic, which emojibase-data lacks),
  and the validation messages of forms.

Dates written in plain words in a page (`@tomorrow 9am`, `@morgen um 9 Uhr`, `@el próximo viernes`, `@domani alle 15`,
`@yarın 9'da`, `@غدا الساعة 9`) are understood in every language, whatever the one chosen.

## Adding or finishing a language

You need Node.js 26 and pnpm (see [CONTRIBUTING.md](../CONTRIBUTING.md)).

1. Copy `packages/shared/src/i18n/en.ts` to `packages/shared/src/i18n/<code>.ts` (`pl.ts`, `pt.ts`…), name the
   export after the code and type it `Catalogue`:

   ```ts
   import type { Catalogue } from "./types.js";

   export const pl: Catalogue = {
     "account.addPhoto": "Dodaj zdjęcie",
     // …
   };
   ```

   You can translate a part and leave the rest out: missing texts are shown in English.

2. Register it in `packages/shared/src/i18n/index.ts`: add the code to `LOCALES`, its name written in the language to
   `LOCALE_NAMES`, the catalogue to `CATALOGUES` and the Intl locale (`pl-PL`) to `INTL`. The type checker then names
   the other tables by language: the emojis, the ready-made templates (`apps/server/src/gallery-builtins-text.ts`) and
   the language named to the AI model. If [Zod](https://zod.dev) has the language, add it to `i18n/zod.ts`; if
   [emojibase-data](https://github.com/milesj/emojibase) has it, add it to `EMOJI_DATA` in
   `apps/web/src/components/IconPicker.tsx`.

3. Check it:

   ```bash
   pnpm i18n:check pl          # this language only
   pnpm i18n:check pl --list   # and list the texts still missing
   ```

   It says how much is translated and lists what must be fixed: texts that no longer exist in `en.ts`, placeholders
   (`{count}`, `{name}`) or bold marks (`<b>…</b>`) that differ from English, and plural forms the language doesn't
   have. Those fail the check (and the CI); missing texts are only a warning.

4. These have texts or words of their own, and fall back to English without them:

   - the built-in plugins (`TEXTS` in `apps/server/plugins/*/client.js` and `server.js`, and their `manifest.json`), and
     the titles and search words of the assistant's help (`assistant/help/en.md`);
   - the demo page (`apps/server/src/demo-texts.ts`);
   - the desktop app: `apps/desktop/launcher/launcher.js`, `old-browser.js` (twice: also in `apps/web/src`) and
     `src-tauri/src/i18n.rs`; the Android app: `android/res/values-<code>/widgets.xml` and `NoticeKeeper.kt`; the app for
     iPhone and iPad: `launcher/ios.js`, and `ios/<code>.lproj/InfoPlist.strings`, what iOS shows when it asks for the
     microphone and the like. That one file every language needs, or the tests fail: copy the one of `en.lproj`, whose
     sentences may stay in English at first;
   - what the assistant understands without a model, such as "yes", "undo that" or "remind me":
     `packages/shared/src/web-consent.ts`, `apps/server/src/ai-undo-words.ts` and `ai-quick.ts`.

5. Run `pnpm test`, then open a pull request.

## Release notes in the "What's new" window

After an update, each person sees the notes of the versions they missed. The server takes each release from
`changelog/CHANGELOG.<language>.md` (for example `changelog/CHANGELOG.fr.md`) when that file has it, and from the
English [CHANGELOG.md](../CHANGELOG.md) otherwise, so a release nobody translated is shown in English.

- A translation keeps the `## [X.Y.Z] - date` heading of the release and its English `### Added`, `### Changed`,
  `### Fixed` headings (`#### Added`… in the original project's notes nested in a release): the window shows them in
  each language itself. Only the text, and other headings such as the one over those notes, are translated.
- It must have the same sections, in the same order, with as many paragraphs and entries as the English notes. One
  that lags behind (an entry added to CHANGELOG.md since) is shown in English until it is brought up to date, and
  `apps/server/test/whats-new.test.ts` fails to say so.

A new language begins with a file that holds only its heading: every release up to then is shown in English. Turkish and
Arabic begin with 6.4.1. See [changelog/README.md](../changelog/README.md).

## Rules of the catalogues

- `en.ts` is the reference: a new text is added there first, then in `fr.ts`, which must stay complete (TypeScript
  and a test check it). The other languages follow when their translators update them; `pnpm i18n:check` lists what
  changed.
- Keep the placeholders as they are: `{name}` is replaced by a value, and its position in the sentence is yours to
  choose. `<b>…</b>` marks words in bold. `{{row.<column>}}` and the formula examples (`prop("Price")`, `dateAdd()`)
  are what people type: translate the column names in the examples, not the function names.
- A text with a count is written with its plural forms, chosen by the `count` parameter with
  [Intl.PluralRules](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Intl/PluralRules):
  `{ one: "{count} page", other: "{count} pages" }`. Languages with more forms add them (`zero`, `two`, `few`,
  `many`), for example in Polish `{ one: "{count} strona", few: "{count} strony", many: "{count} stron", other: "{count}
  strony" }`. `other` is always required; a form a language needs but the catalogue lacks falls back to `other`.
- A key that ends in `Line` or `.line` (`admin.webhooksLine`) is all that stands in sight under a setting: at most 60 characters
  in English and 80 in the other languages, as `apps/web/test/helpTexts.test.ts` checks. The key beside it with `Help`, `Hint`
  or no such ending holds the whole explanation, which waits behind the help sign (ⓘ). Each is read without the other: both
  are whole sentences, and neither says "it" or "they" of something that only the other names. So it is in the `manifest.json`
  of the plugins, with `line` and `help`.
- The tone is the one of the English texts: short, plain words, addressing the person directly. French uses "vous";
  German, Spanish and Italian use the informal "du", "tú" and "tu", as most apps do in those languages. Turkish uses
  "siz"; Arabic is Modern Standard Arabic, with verbal nouns on buttons ("حفظ"), which address nobody's gender.
- In Turkish no suffix hangs on a placeholder, as its form depends on the value: "“{name}” sayfası", not "{name}'in". In
  Arabic no prefix does, for the same reason.
- In French the space before `:`, `;`, `?`, `!`, `%` and `»`, and the one after `«`, is a non-breaking one (U+00A0), so
  that no line begins with the sign. So it is in the texts of the plugins, the ready-made templates and the demo page.
- A language whose keyboards name Control or Shift otherwise ("Strg", "Maj") has them in `apps/web/src/lib/keys.ts` too.
- Keep product names as they are (Whispmind, Nextcloud, Google Calendar, Entra ID…).

## Languages from right to left

`directionOf` in `packages/shared/src/i18n/direction.ts` says which languages run from right to left. The layout sees to
the rest, with three exceptions in the texts themselves:

- A Latin word that begins or ends with a sign needs the mark U+200E on that side, written as `\u200e`: `\u200e/page`,
  `\u200e.zip`, `https://\u200e`. Without it the sign goes to the wrong side ("page/", "zip."). So does a minus: `\u200e-1`.
- What is put in for `{name}` gets such marks by itself where it needs them (`keptTogether`), and `listText` puts names one
  after the other with the comma of the language.
- The arrow from one value to another is `←` (`{from} ← {to}`), as the first one stands on the right.

Arabic has no capitals: the name of a page, a column or a space in a sentence stands in «…», or it reads like one of its
words. It has the Intl locale `ar-u-ca-gregory-nu-latn`, which names no
country: digits from 0 to 9 and the Gregorian calendar, whatever a browser takes by itself, and the month names "يناير,
فبراير…", which are also read where "كانون الثاني" is said. In dates that are typed, both are understood.

## Plain-word dates

The words understood in dates written in a page (`@demain 9h`, `@next friday`) are in `packages/shared/src/dates.ts`:
days of the week, months, numbers, units ("days", "Tage", "giorni") and phrases such as "tomorrow" or "in 3 days".
Turkish and Arabic, whose words don't fit those tables, are put into English words first, in `dateWords.ts`. A new
language adds its words there, with tests in `apps/server/test/dates.test.ts`. Abbreviations that mean something else in
another language ("mar" is March and Tuesday) are left out.
