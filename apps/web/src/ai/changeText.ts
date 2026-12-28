/** What a change of the assistant is, in one line: "Added to Shopping: milk, bread", or what it would do. No React here. */
import { AI_UNDO_DAYS, t, type AiProposalPreview } from "@whispmind/shared";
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
const named = (title: string) => title || t("common.untitled");

/** The names of the rows a change adds. */
function rowNames(changes: AiProposalPreview["changes"]): string {
  const names = changes.flatMap((c) => {
    if (c.kind !== "row") return [];
    const cell = c.cells.find((x) => x.property.type === "title") ?? c.cells[0];
    return [named(cell ? formatValue(cell.property, cell.proposed, {}) : "")];
  });
  return names.slice(0, NAMED).join(", ") + (names.length > NAMED ? ` +${names.length - NAMED}` : "");
}

/**
 * Whether a change writes only what is there already. What an applied one wrote is known for AI_UNDO_DAYS days: after that its
 * cells look the same, whatever they held.
 */
export function changesNothing({ proposal, changes }: Pick<AiProposalPreview, "proposal" | "changes">): boolean {
  const known = proposal.status === "open" || (proposal.status === "applied" && !!proposal.decidedAt && Date.now() - Date.parse(proposal.decidedAt) < AI_UNDO_DAYS * 86_400_000);
  return known && !proposal.undo && changes.length > 0 && changes.every((c) => c.kind === "cells" && c.cells.length > 0 && c.cells.every((cell) => cell.effect === "same"));
}

const LINES = ["add_database_row", "append_to_page", "create_page", "trash_row", "update_database_row", "use_template"] as const;

export function changeLine({ proposal, place: now, changes }: Pick<AiProposalPreview, "proposal" | "place" | "changes">): ChangeLine {
  const tool = LINES.find((l) => l === proposal.tool);
  const place = now ?? proposal.place;
  const done = proposal.status === "applied";
  const made = changes[0];
  /** What was made or put in the trash isn't there to be opened. */
  const back = proposal.undo === "undone" || proposal.undo === "final";
  // The page a change makes, or what it puts in the trash, may be known by its own name only.
  const title = made?.kind === "page" || made?.kind === "trash" ? named(made.title) : made?.kind === "template" ? made.name : "";
  const plain = { before: tool ? t(`ai.changes.tool.${tool}`) : t("ai.changes.tool.other"), link: "", href: null, after: proposal.summary ? `: ${proposal.summary}` : "" };
  if (!tool || (!place && !(tool === "trash_row" && title))) return plain;
  // A row with its day: two rows of the same name read differently.
  const where = place ? named(place.title) + (place.date ? `, ${formatDateString(place.date)}` : "") + (place.database === undefined ? "" : ` (${named(place.database)})`) : title;
  const makes = tool === "create_page" || tool === "use_template";
  const href = makes ? (proposal.appliedRef && !back ? page(proposal.appliedRef) : null) : tool === "trash_row" ? (place && (!done || back) ? page(place.id) : null) : place && place.kind !== "space" ? page(place.id) : null;
  const items = makes ? title : rowNames(changes);
  const vars = makes ? { place: where, items: HERE } : { place: HERE, items };
  const line = changesNothing({ proposal, changes }) ? "ai.changes.already" : done ? (`ai.changes.did.${tool}` as const) : (`ai.changes.would.${tool}` as const);
  const [before = "", after = ""] = t(line, vars).split(HERE);
  return { before, link: makes ? items : where, href, after };
}

/** The same as plain text, to be read aloud. */
export function changeText(change: Pick<AiProposalPreview, "proposal" | "place" | "changes">): string {
  const { before, link, after } = changeLine(change);
  return before + link + after;
}
