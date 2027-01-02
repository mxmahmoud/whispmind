import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LOCALES, setLocaleResolver, t, type MessageKey } from "@whispmind/shared";
import { en } from "../../../packages/shared/src/i18n/en";

// How much text the settings show, and what waits behind the help sign (the rule is written down in src/components/HelpSign.tsx).

/** So long a text in sight may be at most: one line on a phone. Some languages need more room for the same. */
const LONGEST = { en: 60, other: 80 };

const SRC = new URL("../src/", import.meta.url);
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .map((name) => name.replaceAll("\\", "/"))
  .filter((name) => /\.tsx?$/.test(name))
  .map((name) => [name, readFileSync(new URL(name, SRC), "utf8")] as const);

/** The screens where something is set up: Administration, My account, spaces, sharing, imports, routines, buttons, forms and the dialogs around them. */
const SETTINGS =
  /^(admin\/|pages\/(\w+Admin|AdminPage|AccountPage|SetupAssistant|WorkspacePage|RemindersPage|SyncPage|TrashPage)\.|routines\/|buttons\/|ai\/(AboutMe|ApplyAtOnce|MyUsage|AiActivity|voice\/Voice(Extras|Models|Status|Try))\.|components\/(ApiTokens|ColorThemes|ConnectedServices|FileImport|LinkProtection|McpConnect|NotionImport|OwnWords|PagePropertiesChoice|Passkeys|PrintDialog|RecurrenceDialog|ReminderDialog|ShareDialog|SignIns|SiteSettings|TemplateGallery|ToolGroups|UpdateNotice)\.|database\/(AutomationConditions|CalendarBlockView|CsvImport|FormDialog|PropertyMenu|PropertySettings|RemindPreset|TemplatesMenu)\.|editor\/TaskRepeatDialog\.)/;

/** From the bracket at `from` to the one that closes it. */
function closed(source: string, from: number): number {
  const pairs: Record<string, string> = { "{": "}", "(": ")" };
  const close = pairs[source[from]!]!;
  for (let i = from, depth = 0; i < source.length; i++) {
    if (source[i] === source[from]) depth++;
    if (source[i] === close && !--depth) return i + 1;
  }
  throw new Error("a bracket is not closed");
}

const keysIn = (part: string) => [...part.matchAll(/"([\w.]+)"/g)].map((m) => m[1]!).filter((key) => key in en);

/** What the sources put behind a sign: in `more`, in the `help` of a dialog and of BehindInfo, and in a sign of its own. */
const SIGNS = [/\bmore=(?=\{)/g, /<(?:BehindInfo|Modal)\b[^>]*?\bhelp=(?=\{)/g, /<HelpSign about=(?:\{[^\n]*?\}|"[^"]*")>(?=)/g];
function behindIn(source: string): { from: number; to: number }[] {
  return SIGNS.flatMap((sign) =>
    [...source.matchAll(sign)].map((m) => {
      const from = m.index + m[0].length;
      return { from, to: m[0].startsWith("<HelpSign") ? source.indexOf("</HelpSign>", from) : closed(source, from) };
    }),
  );
}
const parts = files.flatMap(([name, source]) => behindIn(source).map(({ from, to }) => ({ name, part: source.slice(from, to), keys: keysIn(source.slice(from, to)) })));
/** In a list of settings, the part behind the sign is named beside the other texts of the setting. */
const LISTED = /\bmore: (?:t\()?"([\w.]+)"/g;
/** Texts of several steps: behind the sign where a path of menus stands in sight. */
const elsewhere = ["ai.trust.guestsWait", "mcp.steps.chatgpt", "mcp.steps.claude", "mcp.steps.gemini", "mcp.steps.vscode", "automation.aiFieldsHint", "automation.aiRowsHint", "automation.aiTextHint", "button.webhookPolicyAllowed", "button.webhookPolicyBlocked", "button.webhooksOff", "reminders.notifyAppSilent", "reminders.notifyAppView", "reminders.notifyIphone", "reminders.notifyUnsupported", "reminders.notifyUnsupportedAndroid", "routine.when.calendarHint", "routine.when.dateHint"];
const behind = new Set([...parts.flatMap(({ keys }) => keys), ...files.flatMap(([, source]) => [...source.matchAll(LISTED)].map((m) => m[1]!)), ...elsewhere]);

/** What a file shows without a press: not what is behind a sign, only read by a screen reader, in an empty field, in a question or in an error. */
function inSightOf(source: string): string[] {
  let seen = source;
  const cut = (from: number, to: number) => (seen = seen.slice(0, from) + " ".repeat(to - from) + seen.slice(to));
  for (const { from, to } of behindIn(source)) cut(from, to);
  for (const other of [/\b(?:title|about|aria-label|placeholder|label)=(?=\{)/g, /\b(?:askConfirm|askText|showAlert|setError|new Error)(?=\()/g]) {
    for (const m of source.matchAll(other)) {
      // The name of a field is in sight, but it is a name.
      cut(m.index, closed(source, m.index + m[0].length));
    }
  }
  return keysIn(seen.replace(LISTED, ""));
}

const plain = (key: string) => t(key as MessageKey, { max: 500, address: "example.org", name: "Ada", host: "example.org", count: 3 }).replace(/<\/?b>|[\u200e\u200f\u2068\u2069]/g, "");

/** What stays longer in sight all the same, and why. Shorten a new text, or put it behind the sign, before you add it here. */
const LONGER = {
  "an error that says what to mend": [
    "automation.aiAddressesSplit",
    "automation.aiNames",
    "automation.aiUnknownVariable",
    "automation.aiVariables",
    "button.calcBad",
    "button.choicesGone",
    "button.noRow",
    "button.unfinishedChoices",
    "button.unfinishedField",
    "button.unfinishedFile",
    "button.unfinishedStep",
    "error.aiWebAddress",
  ],
  "a question before something that can't be undone": ["ownWords.ask", "ownWords.means", "trash.confirmDeleteMany"],
  "a step that has to be done exactly so, in what one unfolds for it": ["notion.step1", "notion.step2", "notion.step3", "notion.step4"],
  "the signs of a calculation, which one opens to look them up": ["formula.operators"],
  "what is set, in a line": ["routine.line.rowsEach"],
  "no text on the screen: read aloud, or written into a new column": ["ai.admin.voiceTrySentence", "routine.find.opinionAbout"],
} as const satisfies Record<string, MessageKey[]>;

/** What has to stay in sight, in a few words, and why. Behind the sign is the whole of it. */
const IN_SIGHT = {
  "goes to another service, or counts there": ["admin.appDocumentsLine", "admin.updateCheckLine", "admin.weatherLine", "admin.webhooksLine", "ai.about.sentLine", "ai.admin.automationsLine", "ai.admin.callsLine", "ai.admin.webLine", "automation.aiCostLine", "automation.aiWebHint", "coverAdmin.line", "coverAdmin.unsplashLine", "routine.read.webLine", "sync.line"],
  "takes trust": ["admin.trustLine", "ai.trust.line", "ownWords.tickLine", "plugins.line", "sso.linkByEmailLine"],
  "who can see or do it": ["ai.usage.line", "button.notifyLine", "button.publicLinkLine", "button.publicRunsAsLine", "calendarBlock.feedPrivateLine", "dbForm.adminEnableLine", "dbForm.line", "guest.adminLine", "guest.inviteLine", "mcp.line", "routine.read.aboutOthers", "routine.read.asYou", "services.line", "share.publicLine", "tokens.line", "tokens.toolsLine", "workspace.membersLine"],
  "can't be undone": ["account.deleteAccountLine", "account.emptySpaceLine", "admin.deleteUnusedFilesLine", "ai.admin.enableLine", "ai.admin.keepDaysLine", "backup.line", "devices.line", "plugins.passwordDropped", "tokens.unattendedLine", "twoFactor.recoveryLine"],
  "an error or a state": ["admin.backupFilesInBucketLine", "button.publicClosedLine", "dbForm.stoppedLine", "guest.allowLine", "plugins.installOffLine", "reminders.notifyAppExpectLine", "reminders.notifyAppHeldLine", "routine.step.webhooksOff", "routine.when.aiTooOftenLine", "share.leftOutLine"],
  "has to be typed or done exactly": ["admin.imageImportHostsLine", "fonts.uploadLine", "mail.fromLine", "mcp.steps.claudeLine", "mcp.steps.cursor", "mcp.steps.token", "print.line", "share.passwordLine", "site.domainLine", "sso.redirectUriLine"],
} as const satisfies Record<string, MessageKey[]>;

describe("the settings", () => {
  const shown = files
    .filter(([name]) => SETTINGS.test(name))
    .flatMap(([name, source]) => inSightOf(source).map((key) => [name, key] as const))
    .filter(([, key]) => !elsewhere.includes(key));
  const longer: string[] = Object.values(LONGER).flat();

  it.each(LOCALES)("show texts of one line at most in %s", (locale) => {
    setLocaleResolver(() => locale);
    const limit = locale === "en" ? LONGEST.en : LONGEST.other;
    const long = shown.filter(([, key]) => !longer.includes(key) && plain(key).length > limit).map(([name, key]) => `${name}: ${key} (${plain(key).length})`);
    setLocaleResolver(() => "en");
    expect([...new Set(long)].sort()).toEqual([]);
  });

  it("have no exception that isn't needed any more", () => {
    setLocaleResolver(() => "en");
    expect(longer.filter((key) => !shown.some(([, one]) => one === key) || plain(key).length <= LONGEST.en)).toEqual([]);
  });

  it.each(Object.entries(IN_SIGHT))("say in sight what %s", (_, keys) => {
    const seen = new Set(files.flatMap(([, source]) => inSightOf(source)));
    expect(keys.filter((key) => !seen.has(key) || behind.has(key))).toEqual([]);
  });

  it.each(LOCALES)("name the notifications that don't come, and not only the reason, in %s", (locale) => {
    setLocaleResolver(() => locale);
    const source = files.find(([name]) => name === "pages/RemindersPage.tsx")![1];
    const reasons = keysIn(source.slice(source.indexOf("const WHY_NOT"), source.indexOf("as const satisfies")));
    const nameless = reasons.filter((key) => !/noti|benachrichtigung|bildirim|إشعار/i.test(plain(key)));
    setLocaleResolver(() => "en");
    expect(reasons.length).toBeGreaterThan(9);
    expect(nameless).toEqual([]);
  });

  it.each(LOCALES)("have a line, and not two, under what is explained in %s", (locale) => {
    setLocaleResolver(() => locale);
    const lines = Object.keys(en).filter((key) => /Line$|\.line$/.test(key));
    const two = lines.filter((key) => plain(key).length > (locale === "en" ? LONGEST.en : LONGEST.other));
    setLocaleResolver(() => "en");
    expect(two).toEqual([]);
  });

  it("name what their line is about, so that each is understood alone", () => {
    setLocaleResolver(() => "en");
    const loose = /^(?:they|their|its?|then|those|these|each also|each works|lost one)\b|\btheirs\b|\buse them\b/i;
    expect(Object.keys(en).filter((key) => /Line$|\.line$/.test(key) && loose.test(plain(key)))).toEqual([]);
  });
});

/** The line in sight of a text that waits behind the sign. */
const lineOf = (key: string) => [key.replace(/(Help|Hint|)$/, "Line"), key.replace(/\.(help|intro|plain|title)$/, ".line")].find((line) => line !== key && line in en);

/** Warnings behind the sign whose few words in sight have another name, and which. */
const WARNED: Record<string, MessageKey> = {
  "admin.imageImportsHelp": "admin.trustLine",
  "admin.webhookPrivateHelp": "admin.trustLine",
  "share.leftOutAuthor": "share.leftOutLine",
  "share.leftOutEditors": "share.leftOutLine",
};
/** Those that have such a word and warn of nothing. */
const NO_WARNING = [
  "account.aboutText",
  "account.pagePropertiesHelp",
  "ai.admin.runsPerDayHelp", // what doesn't count there
  "ai.voice.overHelp", // that what is said goes to the service, and to which one, is in sight in the same window
  "gallery.serverHelp",
  "group.adminHelp",
  "history.blockRestoreSettingHelp",
  "workspace.groupsHelp",
];

describe("the texts behind the help sign", () => {
  it("have what they warn of in sight, in a few words", () => {
    setLocaleResolver(() => "en");
    const warns = /\b(anyone|everybody|everyone|trust|for good|deleted|can't be undone|is sent|are sent|goes to|go to the|costs?|counts? (?:as|toward)|someone else|somebody else)\b/i;
    const seen = new Set(files.flatMap(([, source]) => inSightOf(source)));
    const only = [...behind].filter((key) => warns.test(plain(key)) && !NO_WARNING.includes(key) && !seen.has(WARNED[key] ?? lineOf(key) ?? ""));
    expect(only.sort()).toEqual([]);
  });

  it("don't begin with a word for something that only the line before them names", () => {
    setLocaleResolver(() => "en");
    const loose = /^(it|they|those|these|others?|sharing it|to install one)\b|\b(calls none|there is one)\b/i;
    // The signs of these follow what they speak of: the formulas, the values of the server, the times.
    const near = ["notion.formulasHelp", "setupWizard.welcome.envHelp", "routine.when.aiTooOften"];
    expect([...behind].filter((key) => loose.test(plain(key)) && !near.includes(key))).toEqual([]);
  });

  it.each(LOCALES)("are whole sentences in %s", (locale) => {
    setLocaleResolver(() => locale);
    // A folder by its name, and the titles of pages at the end of a sentence.
    const broken = [...behind].filter((key) => !["plugins.folder", "sync.held"].includes(key) && (!/[.!?؟…][)”]?$/.test(plain(key)) || /^(?!iPhone|gemini\.)\p{Ll}/u.test(plain(key))));
    setLocaleResolver(() => "en");
    expect(broken).toEqual([]);
  });

  it("are each about something else, so that no two signs of a page have the same name", () => {
    const twice = files.flatMap(([name, source]) => {
      const about = [...source.matchAll(/<(?:HelpSign|WithHelp|LineWithHelp|BehindInfo)\s[^>]*?\babout=\{t\("([\w.]+)"\)\}/g)].map((m) => m[1]!);
      return about.filter((key, i) => about.indexOf(key) !== i).map((key) => `${name}: ${key}`);
    });
    // The address of a webhook: one of three, by what the server allows.
    expect(twice).toEqual(["buttons/StepsEditor.tsx: button.webhookUrl", "buttons/StepsEditor.tsx: button.webhookUrl"]);
  });
});
