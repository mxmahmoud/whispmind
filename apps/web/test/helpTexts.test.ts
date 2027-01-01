import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LOCALES, setLocaleResolver, t, type MessageKey } from "@whispmind/shared";
import { en } from "../../../packages/shared/src/i18n/en";

// Which texts wait behind the help sign, and which must not (the rule is written down in src/components/HelpSign.tsx).

const SRC = new URL("../src/", import.meta.url);
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .map((name) => name.replaceAll("\\", "/"))
  .filter((name) => /\.tsx?$/.test(name))
  .map((name) => [name, readFileSync(new URL(name, SRC), "utf8")] as const);
const sources = files.map(([, source]) => source);

/** What is between the brace at `from` and the one that closes it. */
function braces(source: string, from: number): string {
  for (let i = from, depth = 0; i < source.length; i++) {
    if (source[i] === "{") depth++;
    if (source[i] === "}" && !--depth) return source.slice(from, i);
  }
  throw new Error("a brace is not closed");
}

/** What the sources put behind a sign: in `more`, in the `help` of BehindInfo and in a sign of its own. */
const parts = files.flatMap(([name, source]) =>
  [
    ...[...source.matchAll(/\bmore=\{/g)].map((m) => braces(source, m.index + m[0].length - 1)),
    ...[...source.matchAll(/<BehindInfo\b[^>]*?\bhelp=\{/g)].map((m) => braces(source, m.index + m[0].length - 1)),
    ...[...source.matchAll(/<HelpSign about=(?:\{[^\n]*?\}|"[^"]*")>(.*?)<\/HelpSign>/gs)].map((m) => m[1]!),
  ].map((part) => ({ name, part, keys: [...part.matchAll(/"([\w.]+)"/g)].map((m) => m[1]!).filter((key) => key in en) })),
);
/** In a list of settings, the part behind the sign is named beside the other texts of the setting. */
const listed = sources.flatMap((source) => [...source.matchAll(/\bmore: "([\w.]+)"/g)].map((m) => m[1]!));
const behind = new Set([...parts.flatMap(({ keys }) => keys), ...listed]);

/** Where what is behind it is not named on the spot, and what it is: look at the texts themselves, there. */
const FROM_ELSEWHERE = [
  "admin/AiAdmin.tsx: field.more, help[field.key]", // of the lists of settings there, which name it (`listed`)
  "admin/AiAdmin.tsx: setting.more",
  "buttons/AiStepEditor.tsx: resultHint[output.kind]", // how the next steps use the result: aiTextHint, aiFieldsHint, aiRowsHint
  "buttons/StepParts.tsx: help", // of BehindInfo itself
  "buttons/StepsEditor.tsx: rule", // which addresses a webhook may call; that webhooks are off is in sight beside it
  "components/HelpSign.tsx: more",
  "pages/AccountPage.tsx: k", // the two ways to import, both in BEHIND
  "pages/AccountPage.tsx: more", // of a section, which names it
  "pages/PluginsAdmin.tsx: linked(more)", // of a plugin's setting: see helpText.test.tsx and pluginsAdminLinks.test.tsx
  "pages/PluginsAdmin.tsx: more && linked(more)",
  "routines/sections/When.tsx: text", // calendarHint and dateHint, on a phone
  // No help: something else that is called so there.
  "components/NotionImport.tsx: n - details.length",
  "database/ViewBar.tsx: folded || undefined",
];

/** What may wait there. A text added here must be none of those below: look at it before you add it. */
const BEHIND = [
  "account.fullWidthPagesMore",
  "account.importBackup",
  "account.importCsv",
  "account.nameNewPagesMore",
  "admin.appDocumentsMore",
  "admin.backupMore",
  "admin.deleteUnusedFilesMore",
  "admin.imageImportsMore",
  "admin.importMaxMore",
  "admin.updateCheckMore",
  "admin.webhookPrivateMore",
  "admin.webhooksMore",
  "ai.activity.helpMore",
  "ai.admin.enableMore",
  "ai.admin.introMore",
  "ai.admin.minutesMore",
  "ai.admin.runsPerDayMore",
  "ai.admin.usageMore",
  "ai.admin.webMore",
  "ai.atOnce.helpMore",
  "ai.usage.helpMore",
  "ai.voice.overHelp", // that what is said goes to the service, and to which one, is in sight in the same window
  "automation.aiCostMore",
  "automation.aiInstructionsMore",
  "automation.aiRowsMore",
  "branding.introMore",
  "coverAdmin.helpMore",
  "database.pageHint",
  "fileImport.introMore",
  "gallery.adminIntroMore",
  "gallery.serverMore",
  "graph.helpMore",
  "notion.againMore",
  "notion.details.helpMore",
  "notion.introMore",
  "notion.limitsMore",
  "notion.refreshMore",
  "passkeys.introMore",
  "plugins.helpMore",
  "reminders.notifyAppExpectMore",
  "sso.linkByEmailMore",
  "sso.scimMore",
  "tabs.helpMore",
  "themes.helpMore",
];

/** What has to stay in sight, and why. */
const IN_SIGHT = {
  "goes to another service, or counts there": ["admin.appDocumentsHelp", "admin.weatherHelp", "admin.updateCheckHelp", "ai.about.sent", "ai.admin.callsHelp", "ai.admin.runsPerDayHelp", "ai.admin.usageHelp", "ai.admin.webHelp", "ai.voice.consent", "ai.voice.consentPhone", "automation.aiCost", "coverAdmin.help", "coverAdmin.openverseHelp", "sync.intro"],
  "lets people make the server do something, or takes trust": ["admin.imageImportsHelp", "admin.webhookPrivateHelp", "ai.admin.automationsHelp", "ai.atOnce.help", "ai.trust.plain", "ownWords.tickHelp", "plugins.help", "sso.linkByEmailHelp"],
  "who can see or do it": ["ai.about.private", "ai.admin.guestsHelp", "ai.usage.help", "button.notifyHint", "button.publicLinkHint", "button.publicRunsAs", "dbForm.adminEnableHelp", "devices.intro", "group.adminHelp", "guest.adminHelp", "guest.inviteHelp", "share.publicHelp", "site.adminEnableHelp", "site.enableHelp", "tokens.intro", "tokens.toolsHelp"],
  "can't be undone": ["account.deleteAccountHelp", "account.emptySpaceHelp", "admin.deleteUnusedFilesHelp", "ai.activity.deleteConfirm", "ai.admin.enableHelp", "ai.admin.keepDaysHelp", "backup.help", "ownWords.means", "plugins.passwordDropped", "twoFactor.recoveryHelp"],
  "an error or a state": ["admin.backupFilesInBucket", "button.publicClosed", "button.webhookPolicyOff", "dbForm.stopped", "plugins.installOff", "reminders.notifyAppExpect", "reminders.notifyAppHeld", "routine.step.webhooksOff", "share.leftOutAuthor", "share.leftOutEditors", "sync.held"],
  "has to be typed or done exactly": ["admin.imageImportHostsHelp", "admin.importMaxHelp", "mcp.steps.chatgpt", "mcp.steps.claude", "mcp.steps.gemini", "mcp.steps.vscode", "notion.step1", "notion.step2", "notion.step3", "site.domainHelp"],
} as const satisfies Record<string, MessageKey[]>;

/** The part in sight of a text that was put in two. */
const lineOf = (key: string) => ["Help", "Hint", ""].map((end) => key.replace(/More$/, end)).find((other) => other !== key && other in en);

describe("the texts behind the help sign", () => {
  it("are the ones that were looked at", () => {
    expect([...behind].sort()).toEqual([...BEHIND].sort());
  });

  it("are all named on the spot, but for those that come from elsewhere", () => {
    const unnamed = parts.flatMap(({ name, part, keys }) => {
      const passed = [...part.matchAll(/\bt\((\w[^)]*)\)/g)].map((m) => m[1]!);
      return (passed.length || keys.length ? passed : [part.replace(/^\{|\}$/g, "").trim()]).map((what) => `${name}: ${what}`);
    });
    expect([...new Set(unnamed)].sort()).toEqual([...FROM_ELSEWHERE].sort());
  });

  it("are each about something else, so that no two signs of a page have the same name", () => {
    const twice = files.flatMap(([name, source]) => {
      const about = [...source.matchAll(/\babout=\{t\("([\w.]+)"\)\}/g)].map((m) => m[1]!);
      return about.filter((key, i) => about.indexOf(key) !== i).map((key) => `${name}: ${key}`);
    });
    // On the page My account, and in a dialog over another page.
    expect(twice).toEqual(["components/FileImport.tsx: fileImport.title"]);
  });

  it.each(Object.entries(IN_SIGHT))("have none among them that %s", (_, keys) => {
    expect(keys.filter((key) => behind.has(key))).toEqual([]);
    // Renamed or dropped, it would guard nothing.
    expect(keys.filter((key) => !sources.some((source) => source.includes(`"${key}"`)))).toEqual([]);
  });

  it("don't warn of anything", () => {
    setLocaleResolver(() => "en");
    const warns = /\b(anyone|everybody|everyone|trust|for good|can't be undone|is sent|are sent|costs?|counts? (?:as one request|toward)|someone else)\b/i;
    // It says what waits all the same, unless one trusts a space: what that means stands where one does so (ai.trust.plain).
    expect(BEHIND.filter((key) => warns.test(t(key as MessageKey)))).toEqual(["ai.atOnce.helpMore"]);
  });

  it("don't begin with a word for something that only the line before them names", () => {
    setLocaleResolver(() => "en");
    const loose = /^(it|they|those|these|others?|sharing it|to install one)\b|\b(calls none|there is one)\b/i;
    expect(BEHIND.filter((key) => loose.test(t(key as MessageKey)))).toEqual([]);
  });

  it.each(LOCALES)("are whole sentences in %s, and so is what stays before them", (locale) => {
    setLocaleResolver(() => locale);
    const plain = (key: string) => t(key as MessageKey, { max: 500, address: "example.org" }).replace(/<\/?b>|\u200e/g, "");
    const both = BEHIND.flatMap((key) => [key, lineOf(key) ?? key]);
    const texts = [...new Set(both)].map((key) => [key, plain(key)] as const);
    expect(texts.filter(([, text]) => !/[.!?؟]$/.test(text) || /^\p{Ll}/u.test(text))).toEqual([]);
    setLocaleResolver(() => "en");
  });
});
