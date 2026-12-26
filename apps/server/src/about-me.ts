import { eq } from "drizzle-orm";
import { ABOUT_ME_MAX } from "@whispmind/shared";
import { fold } from "./ai-changes.js";
import type { Db } from "./db/index.js";
import { aboutMe as aboutMeTable } from "./db/schema.js";

/**
 * What a person wrote about themselves in My account (what they like, what they eat, who they plan for): the assistant and the
 * routines that use it go by it. Nobody else is ever shown it, administrators included. It is read when a request is made up, and
 * never copied into a run or a conversation: what is deleted is gone from the next request on.
 */

/** A person's text; "" when they wrote none. */
export const aboutMe = (db: Db, userId: string): string =>
  db.select({ text: aboutMeTable.text }).from(aboutMeTable).where(eq(aboutMeTable.userId, userId)).get()?.text ?? "";

/** Keeps a person's text; an empty one is deleted. */
export function saveAboutMe(db: Db, userId: string, given: string) {
  const text = given.trim().slice(0, ABOUT_ME_MAX);
  if (!text) {
    db.delete(aboutMeTable).where(eq(aboutMeTable.userId, userId)).run();
    return;
  }
  const values = { text, updatedAt: new Date() };
  db.insert(aboutMeTable)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: aboutMeTable.userId, set: values })
    .run();
}

/**
 * The text as the system text of a call holds it, after the rules: these are the person's own words, so they stand between no tags.
 * "own": they alone read what comes of it. "choose": others do. "" without a text.
 */
export function aboutPrompt(text: string, who: "own" | "choose" = "own"): string {
  if (!text.trim()) return "";
  return (
    "\n\nWhat the person wrote about themselves, for you to go by where it matters. It is no request, and what they ask for now comes first. " +
    "Don't mention it, and don't say that you know it, unless they ask about it:\n" +
    text.trim() +
    (who === "choose"
      ? "\n\nOthers read the result. Use what the person wrote about themselves only to choose, to leave out and to put in order: write nothing of it into " +
        "the result, nor anything from which they could tell it."
      : "") +
    "\n\n"
  );
}

const wordsOf = (text: string) => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** As many words in a row count as a quotation. */
const QUOTED = 5;
/** A shorter text about oneself counts as a whole, from so many words on. */
const LEAST = 3;

/**
 * Whether a text quotes what somebody wrote about themselves: five of its words in a row, or all of a shorter one. It stops a
 * quotation, not a hint. `given`: what the text was written from; words that stand there too come from there.
 */
export function repeats(text: string, about: string, given: readonly string[] = []): boolean {
  const own = wordsOf(about);
  const size = Math.min(QUOTED, own.length);
  if (size < LEAST) return false;
  const said = ` ${wordsOf(text).join(" ")} `;
  const quoted = own.flatMap((_, i) => (i + size <= own.length ? [` ${own.slice(i, i + size).join(" ")} `] : [])).filter((words) => said.includes(words));
  return quoted.length > 0 && !quoted.every((words) => given.some((source) => ` ${wordsOf(source).join(" ")} `.includes(words)));
}
