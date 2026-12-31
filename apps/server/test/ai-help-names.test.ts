import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { LOCALES, tIn } from "@whispmind/shared";
import { inPersonsLanguage, shownAs } from "../src/ai-help-names.js";
// @ts-expect-error plain JavaScript plugin
import { TEXTS } from "../plugins/assistant/client.js";
// @ts-expect-error plain JavaScript plugin
import { HELP_FILE, loadHelp } from "../plugins/assistant/help.js";

const AT_ONCE = "Apply the assistant's changes at once";
const sheet = fs.readFileSync(HELP_FILE, "utf8");
/** What stands in quotation marks in the help, on one line. */
const quoted = [...new Set([...sheet.matchAll(/"([^"]{1,120})"/g)].map(([, name]) => name!.replace(/\s+/g, " ").trim()))];

/**
 * What the help quotes and is no name of the app: what one types, examples, and names that hold a number or a title there. Whoever renames a
 * setting finds its old name here, as one that is missing: then the help has to be put right.
 */
const NO_NAMES = [
  "+", "/", "/audio", "/button", "/caldav", "/calendar", "/database", "/drawing", "/equation", "/google calendar", "/linked view", "/mermaid", "/page", "/synced", "/value", "/video", "@", "@friday", "@in 3 days", "@tomorrow 9am", "[]",
  "A list", "Add columns that help", "Due", "Every Monday, add the weekly review", "Missed", "Paid", "Remind me tomorrow at 8 to call the plumber", "Status becomes Paid → fill in the payment date", "To pay", "Which payments are still open?",
  "add it anyway", "apply it", "apply", "yes", "automation", "don't search the web", "me", "secret address in iCal format", "the next week", "today", "undo", "undo that", "weeks", "write that down",
  "Already in …", "Already so", "Apply 9 of 10", "Apply all", "Getting started", "Lock", "Planning hub", "✨ AI",
];

describe("the names of the app in its help", () => {
  it("stand in the person's language behind the English ones", () => {
    expect(inPersonsLanguage(`With "${AT_ONCE}" (the settings button at the top of the chat, or My account › "AI"), it does so.`, "de")).toBe(
      `With "${AT_ONCE}" ("${tIn("de", "ai.atOnce.label")}") (the settings button at the top of the chat, or My account ("Mein Konto") › "AI" ("KI")), it does so.`,
    );
    // Paths without quotation marks, whose last name goes over into the sentence, and a name that is broken over two lines.
    expect(inPersonsLanguage('Tabs can be turned on in My account ›\n  Appearance for all. "Start new\n  pages full width" sets it.', "fr")).toBe(
      `Tabs can be turned on in My account ("${shownAs("My account", "fr")}") ›\n  Appearance ("${shownAs("Appearance", "fr")}") for all. "Start new\n  pages full width" ("${shownAs("Start new pages full width", "fr")}") sets it.`,
    );
    // What is no name stays, and so does what stands in a tag, and a name that is the same in both languages.
    for (const text of ['<help title="New page">\nType "/page" or "Which payments are still open?"\n</help>', 'In "Plugins", a "Status".']) expect(inPersonsLanguage(text, "de")).toBe(text);
    expect(inPersonsLanguage(sheet, "en")).toBe(sheet);
  });

  it("are all known, so that one that was renamed is noticed", () => {
    // Those that the chat itself shows are its own texts.
    const own = new Set(Object.values(TEXTS.en as Record<string, unknown>));
    expect(quoted.filter((name) => shownAs(name, "de") === null && !own.has(name) && !NO_NAMES.includes(name))).toEqual([]);
    expect(quoted.length).toBeGreaterThan(150);
    // The first name of each path, and the one after it.
    for (const [, first, next] of sheet.matchAll(/(My account|Administration) ›\s+"?(Plugins|AI|Appearance|Security|Groups|API tokens)\b/g)) expect([shownAs(first!, "de"), shownAs(next!, "de")]).not.toContain(null);
  });

  it("reach the model with each passage, whoever's texts they are, and once", async () => {
    const help = loadHelp();
    for (const language of LOCALES) {
      const passages = (help.search("How do I start a new conversation with the assistant? What is in the history?", { language }) as { text: string }[]).map((one) => inPersonsLanguage(one.text, language)).join("\n");
      const name = TEXTS[language].newChat as string;
      expect(passages.includes(`"New conversation" ("${name}")`), language).toBe(language !== "en");
      expect(passages, language).toContain('"New conversation"');
      expect(passages, language).not.toMatch(/"\) \("/);
    }
  });
});
