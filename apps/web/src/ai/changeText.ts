/** What a change of the assistant is, in one line: "Added to Shopping: milk, bread", or what it would do. No React here. */
import { t, type AiProposalPreview } from "@whispmind/shared";
import { formatValue } from "../database/format";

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
  const where = place ? named(place.title) + (place.database === undefined ? "" : ` (${named(place.database)})`) : title;
  const makes = tool === "create_page" || tool === "use_template";
  const href = makes ? (proposal.appliedRef && !back ? page(proposal.appliedRef) : null) : tool === "trash_row" ? (place && (!done || back) ? page(place.id) : null) : place && place.kind !== "space" ? page(place.id) : null;
  const items = makes ? title : rowNames(changes);
  const vars = makes ? { place: where, items: HERE } : { place: HERE, items };
  const [before = "", after = ""] = t(done ? `ai.changes.did.${tool}` : `ai.changes.would.${tool}`, vars).split(HERE);
  return { before, link: makes ? items : where, href, after };
}

/** The same as plain text, to be read aloud. */
export function changeText(change: Pick<AiProposalPreview, "proposal" | "place" | "changes">): string {
  const { before, link, after } = changeLine(change);
  return before + link + after;
}
