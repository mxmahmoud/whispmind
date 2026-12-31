/** What a change of the assistant is, in one line: "Added to Shopping: milk, bread", or what it would do. No React here. */
import { AI_UNDO_DAYS, DAY_REMINDER_HOUR, intlLocale, listText, t, tIn, type AiProposalPreview, type AiRunProposalView, type Locale, type MessageKey } from "@whispmind/shared";
import { formatDateString, formatValue } from "../database/format";

/** The line, with the part of it that opens the place, or what was made. */
export interface ChangeLine {
  before: string;
  link: string;
  /** Null: there is nothing to open (any more). */
  href: string | null;
  after: string;
}

/** The most rows named in a line. */
const NAMED = 5;
/** Stands for the part that is a link while the line is put together, in the word order of each language. */
const HERE = "\u0001";

const page = (id: string) => `/page/${encodeURIComponent(id)}`;
/** A text of the app: in the language of the interface, or in the one that is asked for. */
type Say = (key: MessageKey, params?: Record<string, string | number>) => string;
const sayIn = (language?: Locale): Say => (language ? (key, params) => tIn(language, key, params) : t);

/** The names of the rows a change adds. */
function rowNames(changes: AiProposalPreview["changes"], named: (title: string) => string, language?: Locale): string {
  const names = changes.flatMap((c) => {
    if (c.kind !== "row") return [];
    const cell = c.cells.find((x) => x.property.type === "title") ?? c.cells[0];
    return [named(cell ? formatValue(cell.property, cell.proposed, {}) : "")];
  });
  return listText(names.slice(0, NAMED), language) + (names.length > NAMED ? ` +${names.length - NAMED}` : "");
}

/**
 * Whether a change writes only what is there already. What an applied one wrote is known for AI_UNDO_DAYS days: after that its
 * cells look the same, whatever they held.
 */
export function changesNothing({ proposal, changes }: Pick<AiProposalPreview, "proposal" | "changes">): boolean {
  const known = proposal.status === "open" || (proposal.status === "applied" && !!proposal.decidedAt && Date.now() - Date.parse(proposal.decidedAt) < AI_UNDO_DAYS * 86_400_000);
  return known && !proposal.undo && changes.length > 0 && changes.every((c) => c.kind === "cells" && c.cells.length > 0 && c.cells.every((cell) => cell.effect === "same"));
}

/** Whether a change was applied and taken back since. */
export const isBack = ({ undo }: Pick<AiRunProposalView, "undo">): boolean => undo === "undone" || undo === "final";

/** What became of the changes of an answer, by what they are now, whatever its words say of them: the line above them. */
export function stateText(proposals: readonly Pick<AiRunProposalView, "status" | "undo" | "replaced">[]): string {
  const all = proposals.length;
  const count = proposals.filter((p) => p.status === "open").length;
  const done = proposals.filter((p) => p.status === "applied" && !isBack(p)).length;
  if (count) return done ? t("ai.changes.state.some", { done, count }) : t("ai.changes.state.open", { count });
  // Pressed for already, in another tab: neither made nor waiting.
  if (proposals.some((p) => p.status === "applying")) return t("ai.changes.status.applying");
  if (done === all) return t("ai.changes.state.done");
  if (!done && proposals.every((p) => p.status === "applied")) return t("ai.changes.undone");
  if (proposals.every((p) => p.status === "dismissed")) return t(proposals.every((p) => p.replaced) ? "ai.changes.status.replaced" : "ai.changes.status.dismissed");
  return t("ai.changes.state.mixed", { done, left: all - done });
}

const LINES = ["add_database_row", "add_reminder", "append_to_page", "create_page", "trash_row", "update_database_row", "use_template"] as const;

/** Whether an open change waits because it would add what is there already: the person is asked whether they want it twice. */
export const addsAgain = (proposal: AiProposalPreview["proposal"]): boolean => proposal.status === "open" && !!proposal.waits?.includes("there");

/** The rows that such changes would add a second time: how many, and their names as a line has them. */
export function addedAgain(changes: readonly Pick<AiProposalPreview, "proposal" | "changes">[], language?: Locale): { count: number; items: string } {
  const rows = changes.flatMap((c) => (addsAgain(c.proposal) ? c.changes.filter((one) => one.kind === "row") : []));
  return { count: rows.length, items: rowNames(rows, (title) => title || sayIn(language)("common.untitled"), language) };
}

/** " (with 3 pages below)": what goes to the trash along with a page, which its name alone doesn't say. */
export const withBelow = (pages: number | undefined, language?: Locale): string => (pages ? ` (${sayIn(language)("ai.changes.below", { count: pages })})` : "");

/** When a reminder comes, on the clock it was asked by: a day alone at the hour of the app's own reminders. */
const reminderAt = (date: string) => (date.includes("T") ? date : `${date}T${String(DAY_REMINDER_HOUR).padStart(2, "0")}:00`);

/**
 * `language`: the one the line is worded in, when that isn't the interface's. The voice names a change in the language it
 * listens in, which somebody who reads English and speaks German has set apart. Titles and values stay as they are.
 */
export function changeLine({ proposal, place: now, changes }: Pick<AiProposalPreview, "proposal" | "place" | "changes">, language?: Locale): ChangeLine {
  const say = sayIn(language);
  const named = (title: string) => title || say("common.untitled");
  const tool = LINES.find((l) => l === proposal.tool);
  const place = now ?? proposal.place;
  const done = proposal.status === "applied";
  const made = changes[0];
  /** What was made or put in the trash isn't there to be opened. */
  const back = isBack(proposal);
  // The page a change makes, or what it puts in the trash, may be known by its own name only.
  const title = made?.kind === "page" || made?.kind === "trash" ? named(made.title) : made?.kind === "template" ? made.name : "";
  const plain = { before: tool ? say(`ai.changes.tool.${tool}`) : say("ai.changes.tool.other"), link: "", href: null, after: proposal.summary ? `: ${proposal.summary}` : "" };
  if (tool === "add_reminder" && made?.kind === "reminder") {
    // It has no place, and is opened as the note that was made for it.
    const when = formatDateString(reminderAt(made.date), language && intlLocale(language));
    const [before = "", after = ""] = say(done ? "ai.changes.did.add_reminder" : "ai.changes.would.add_reminder", { when, items: HERE }).split(HERE);
    return { before, link: named(made.text), href: proposal.appliedRef && !back ? page(proposal.appliedRef) : null, after };
  }
  if (!tool || (!place && !(tool === "trash_row" && title))) return plain;
  // A row with its day: two rows of the same name read differently.
  const where = place ? listText([named(place.title), ...(place.date ? [formatDateString(place.date, language && intlLocale(language))] : [])], language) + (place.database === undefined ? "" : ` (${named(place.database)})`) : title;
  const makes = tool === "create_page" || tool === "use_template";
  const href = makes ? (proposal.appliedRef && !back ? page(proposal.appliedRef) : null) : tool === "trash_row" ? (place && (!done || back) ? page(place.id) : null) : place && place.kind !== "space" ? page(place.id) : null;
  const items = makes ? title : rowNames(changes, named, language);
  const vars = makes ? { place: where, items: HERE } : { place: HERE, items };
  const line = changesNothing({ proposal, changes }) ? "ai.changes.already" : addsAgain(proposal) ? "ai.changes.there" : done ? (`ai.changes.did.${tool}` as const) : (`ai.changes.would.${tool}` as const);
  const [before = "", after = ""] = say(line, vars).split(HERE);
  return { before, link: makes ? items : where, href, after: after + withBelow(proposal.along?.pages, language) };
}

/** The same as plain text, to be read aloud: in `language`, when one is given. */
export function changeText(change: Pick<AiProposalPreview, "proposal" | "place" | "changes">, language?: Locale): string {
  const { before, link, after } = changeLine(change, language);
  return before + link + after;
}
