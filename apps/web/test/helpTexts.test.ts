import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LOCALES, setLocaleResolver, t, type MessageKey } from "@whispmind/shared";
import { en } from "../../../packages/shared/src/i18n/en";

// Which texts wait behind the help sign, and which must not (the rule is written down in src/components/HelpSign.tsx).

const SRC = new URL("../src/", import.meta.url);
const sources = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((name) => /\.tsx?$/.test(name))
  .map((name) => readFileSync(new URL(name.replaceAll("\\", "/"), SRC), "utf8"));

/** What is between the brace at `from` and the one that closes it. */
function braces(source: string, from: number): string {
  for (let i = from, depth = 0; i < source.length; i++) {
    if (source[i] === "{") depth++;
    if (source[i] === "}" && !--depth) return source.slice(from, i);
  }
  throw new Error("a brace is not closed");
}

/** Every text that the sources name behind a sign: in `more`, in the `help` of BehindInfo and in a sign of its own. */
const behind = new Set(
  sources
    .flatMap((source) => [
      ...[...source.matchAll(/\bmore=\{/g)].map((m) => braces(source, m.index + m[0].length - 1)),
      ...[...source.matchAll(/<BehindInfo\b[^>]*?\bhelp=\{/g)].map((m) => braces(source, m.index + m[0].length - 1)),
      ...[...source.matchAll(/<HelpSign about=(?:\{[^\n]*?\}|"[^"]*")>(.*?)<\/HelpSign>/gs)].map((m) => m[1]!),
    ])
    .flatMap((part) => [...part.matchAll(/"([\w.]+)"/g)].map((m) => m[1]!))
    .filter((key) => key in en),
);

/** What may wait there. A text added here must be none of those below: look at it before you add it. */
const BEHIND = [
  "account.fullWidthPagesMore",
  "account.importBackup",
  "account.importCsv",
  "account.importFiles",
  "account.importNotion",
  "account.nameNewPagesMore",
  "admin.backupMore",
  "admin.deleteUnusedFilesMore",
  "admin.imageImportsMore",
  "admin.importMaxMore",
  "admin.updateCheckMore",
  "admin.webhookPrivateMore",
  "admin.webhooksMore",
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
  "sync.introMore",
  "tabs.helpMore",
  "themes.helpMore",
];

/** What has to stay in sight, and why. */
const IN_SIGHT = {
  "goes to another service": ["admin.weatherHelp", "admin.updateCheckHelp", "ai.about.sent", "ai.admin.webHelp", "ai.voice.consent", "ai.voice.consentPhone", "automation.aiCost", "coverAdmin.help", "coverAdmin.openverseHelp"],
  "lets people make the server do something, or takes trust": ["admin.imageImportsHelp", "admin.webhookPrivateHelp", "ownWords.tickHelp", "plugins.help", "sso.linkByEmailHelp"],
  "who can see or do it": ["button.notifyHint", "button.publicLinkHint", "button.publicRunsAs", "dbForm.adminEnableHelp", "devices.intro", "group.adminHelp", "guest.adminHelp", "guest.inviteHelp", "share.publicHelp", "site.adminEnableHelp", "site.enableHelp", "tokens.intro"],
  "can't be undone": ["account.deleteAccountHelp", "account.emptySpaceHelp", "admin.deleteUnusedFilesHelp", "backup.help", "ownWords.means", "plugins.passwordDropped", "twoFactor.recoveryHelp"],
  "an error or a state": ["admin.backupFilesInBucket", "button.publicClosed", "button.webhookPolicyOff", "dbForm.stopped", "plugins.installOff", "reminders.notifyAppHeld", "routine.step.webhooksOff", "share.leftOutAuthor", "share.leftOutEditors", "sync.held"],
  "has to be typed or done exactly": ["admin.imageImportHostsHelp", "admin.importMaxHelp", "mcp.claudeAi", "notion.step1", "notion.step2", "notion.step3", "site.domainHelp"],
} as const satisfies Record<string, MessageKey[]>;

/** The part in sight of a text that was put in two. */
const lineOf = (key: string) => ["Help", "Hint", ""].map((end) => key.replace(/More$/, end)).find((other) => other !== key && other in en);

describe("the texts behind the help sign", () => {
  it("are the ones that were looked at", () => {
    expect([...behind].sort()).toEqual([...BEHIND].sort());
  });

  it.each(Object.entries(IN_SIGHT))("have none among them that %s", (_, keys) => {
    expect(keys.filter((key) => behind.has(key))).toEqual([]);
    // Renamed or dropped, it would guard nothing.
    expect(keys.filter((key) => !sources.some((source) => source.includes(`"${key}"`)))).toEqual([]);
  });

  it("don't warn of anything", () => {
    setLocaleResolver(() => "en");
    const warns = /\b(anyone|everybody|everyone|trust|for good|can't be undone|is sent|are sent|costs?|someone else)\b/i;
    expect(BEHIND.filter((key) => warns.test(t(key as MessageKey)))).toEqual([]);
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
