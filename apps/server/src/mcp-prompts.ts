import type { McpServer } from "@modelcontextprotocol/server";
import { type Locale, tIn } from "@whispmind/shared";
import type { TokenScope } from "./api-tokens.js";
import { missingGroups } from "./mcp-groups.js";

/**
 * Frequent jobs, which clients offer as commands of the person's. Their texts stand here and are the same for everybody: nothing from a page,
 * and nothing that somebody typed, gets into them, as what is in them is taken for the person's own words.
 */
export const PROMPTS = {
  plan_day: [
    "Plan my day with what is in Whispmind.",
    "1. Look up what is due: list_todos gives open to-dos and my reminders, by date. If I keep tasks or appointments in a database (list_databases), take those of today, and the ones that are late, with query_database.",
    "2. Tell me in a short list what matters today, in the order I should do it, and what can wait. Name the page that each thing is from, with its address.",
    "3. Ask me whether the plan is right. Change nothing and write nothing down before I say so.",
  ],
  file_inbox: [
    "Help me file my inbox in Whispmind.",
    "1. whoami gives the id of my inbox (places.inbox), and list_pages with it as parentId the notes in it. If it is empty, say so and stop. Read those whose title doesn't say enough (read_page).",
    "2. Look for a place for each: a page it belongs under, or a database it is a row of (search, list_pages, list_databases).",
    "3. Show me all notes with the place you suggest for each, in one list, and wait for my answer. Move nothing before.",
    "4. Then move them (move_page, add_database_row). Put a note in the trash only if I said so for that note (trash_page).",
  ],
  weekly_review: [
    "Look back on my week in Whispmind with me.",
    "1. search without words and with editedSince 7d gives the pages that changed. list_todos gives what is open and what is late. If there are daily notes of these days (list_daily_notes), read them.",
    "2. Sum it up: what got done, what is stuck or late, what comes up next week. Keep it to one screen, and name the pages with their addresses.",
    "3. Ask me what I want to do about the things that are late. Change nothing before I say so.",
  ],
  table_from_text: [
    "Make a table in Whispmind from the list or the text that I give you in this chat. If there is none yet, ask me for it.",
    "1. Suggest a title, the columns with their types (a date as a date, a few repeated words as choices) and the space it goes into (list_spaces), and show me the first three rows. Wait for my answer.",
    "2. Then make it: create_database, and add_database_row for each row. If there is something that you can't read or that is missing, leave the cell empty and tell me; don't guess.",
    "3. Give me the address of the table.",
  ],
} as const satisfies Record<string, readonly string[]>;
/** Those that end in writing, for a connection that may. */
const WRITING: ReadonlySet<string> = new Set<keyof typeof PROMPTS>(["file_inbox", "table_from_text"]);
const LANGUAGES = new Intl.DisplayNames(["en"], { type: "language" });

/** Offers the commands for which a connection has all the tools they name. `locale`: the person's language, in which they want to be answered. */
export function offerPrompts(server: McpServer, { readOnly, toolGroups }: TokenScope, locale: Locale) {
  for (const name of Object.keys(PROMPTS) as (keyof typeof PROMPTS)[]) {
    const text = PROMPTS[name].join("\n");
    if ((readOnly && WRITING.has(name)) || (text.match(/[a-z]+(_[a-z]+)+/g) ?? []).some((tool) => missingGroups(tool, toolGroups))) continue;
    server.registerPrompt(name, { title: tIn(locale, `mcp.prompt.${name}`), description: tIn(locale, `mcp.prompt.${name}Help`) }, () => ({
      messages: [{ role: "user", content: { type: "text", text: `${text}\n\nWrite to me in ${LANGUAGES.of(locale)}.` } }],
    }));
  }
}
