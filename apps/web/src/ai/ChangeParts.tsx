/** What a suggested change looks like, wherever it is shown: its name, its place, its line, its cells, why it waits, and all of it. */
import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import {
  AI_QUICK_LIMITS,
  listText,
  t,
  type AiLeftOut,
  type AiProposalCell,
  type AiProposalChange,
  type AiProposalPlace,
  type AiProposalPreview,
  type CellValue,
  type MessageKey,
} from "@whispmind/shared";
import { Markdown } from "../components/Markdown";
import { formatDateString, formatValue } from "../database/format";
import { onward } from "../lib/direction";
import { withColon } from "../lib/labels";
import { changeLine, withBelow } from "./changeText";
import { goToPage } from "./links";

/** Small grey text, and red and amber text, that can be read in both themes. */
export const FAINT = "text-neutral-500 dark:text-neutral-400";
export const RED = "text-red-700 dark:text-red-400";
export const AMBER = "text-amber-700 dark:text-amber-400";

const TOOLS: Readonly<Record<string, MessageKey>> = {
  create_page: "ai.changes.tool.create_page",
  append_to_page: "ai.changes.tool.append_to_page",
  add_database_row: "ai.changes.tool.add_database_row",
  update_database_row: "ai.changes.tool.update_database_row",
  use_template: "ai.changes.tool.use_template",
  trash_row: "ai.changes.tool.trash_row",
  add_reminder: "ai.changes.tool.add_reminder",
};

/** What kind of change a suggestion is, by its tool. */
export const changeName = (tool: string) => t(Object.hasOwn(TOOLS, tool) ? TOOLS[tool]! : "ai.changes.tool.other");

/** Where a change goes, by name: "In the row Order the soil (Garden tasks)". */
export function Place({ place }: { place: AiProposalPlace }) {
  return (
    <p className="break-words">
      <span className={FAINT}>{t(`ai.changes.place.${place.kind}`)} </span>
      <span className="font-medium">
        {place.icon} {place.title || t("common.untitled")}
      </span>
      {place.database !== undefined && <span className={FAINT}> ({place.database || t("common.untitled")})</span>}
    </p>
  );
}

/** What of the model's change isn't in it, which its line may still promise. */
export function LeftOut({ left }: { left: AiLeftOut | null }) {
  if (!left) return null;
  return (
    <p className="text-xs break-words text-amber-700 dark:text-amber-400" data-left-out>
      {left.rows > 0 && t("ai.changes.leftRows", { count: left.rows })} {left.columns.length > 0 && t("ai.changes.leftColumns", { columns: listText(left.columns) })}
    </p>
  );
}

/** What a suggestion would have moved to the trash went there with a page above it. */
export function WentAlong({ proposal: { along } }: Pick<AiProposalPreview, "proposal">) {
  if (along?.went === undefined) return null;
  return (
    <p className={`text-xs break-words ${FAINT}`} data-ai-went-along>
      {t("ai.changes.wentAlong", { title: along.went || t("common.untitled") })}
    </p>
  );
}

/** A link to a page of the app, which opens in it. */
export function PageLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      className="text-blue-700 underline dark:text-blue-400"
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        goToPage(href);
      }}
    >
      {children}
    </a>
  );
}

/**
 * The change in one line, with a link to its place or to what was made. `id`: for what is named by it. The name reads by itself: one of
 * somebody else may hold signs that turn the words after it round, such as how many pages go to the trash with it.
 */
export function Line({ change, id }: { change: AiProposalPreview; id?: string }) {
  const { before, link: name, href, after } = changeLine(change);
  const link = <bdi>{name}</bdi>;
  return (
    <p id={id} className="min-w-0 flex-1 font-medium break-words" data-ai-change-line>
      {before}
      {href ? <PageLink href={href}>{link}</PageLink> : link}
      {after}
    </p>
  );
}

/** The cells a change writes: what each held and what it holds then; for a new row, its other cells. */
export function Cells({ cells, isNew }: { cells: readonly AiProposalCell[]; isNew: boolean }) {
  const shown = isNew ? cells.filter((c) => c.property.type !== "title") : cells.filter((c) => c.effect !== "same");
  if (!shown.length) return null;
  return (
    <dl className="space-y-0.5">
      {shown.map((cell) => (
        <div key={cell.property.id} data-effect={cell.effect} className="flex flex-wrap gap-x-1.5 break-words">
          <dt className={FAINT}>{withColon(cell.property.name)}</dt>
          <dd className="min-w-0 break-words">
            {!isNew && (
              <>
                {/* Each value reads by itself, or two Latin ones would turn round in Arabic, and the arrow point at the old one. */}
                {cell.effect === "fill" ? <span className={FAINT}>{cellText(cell, cell.current)}</span> : <del className={FAINT}><bdi>{cellText(cell, cell.current)}</bdi></del>}
                <span aria-hidden="true"> {onward()} </span>
                <span className="sr-only"> {t("ai.changes.becomes")} </span>
              </>
            )}
            <bdi className="font-medium">{cellText(cell, cell.proposed)}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Whether the place of an open change is gone, or out of the person's reach: it can only be dismissed. */
export const isGone = ({ proposal, place }: AiProposalPreview): boolean => proposal.status === "open" && !place && proposal.targetId !== null;

/**
 * Why an open change of the chat waits, in words. It always says something, but where a problem has its own words: that the person wants
 * to be asked first, where nothing else holds it back, and that nothing does any more, once what it waited for is settled. `listed`: it
 * stands in a list, where it isn't ticked because of whom they don't trust, also while they are asked each time.
 */
export function reasonsOf(change: AiProposalPreview, listed = false): string[] {
  const { waits, onlyRead } = change.proposal;
  const asked = waits.includes("off");
  const said = waits.flatMap((why) => {
    // Whom they trust makes no difference while they are asked each time.
    if (why === "off" || why === "problem" || (why === "untrusted" && asked && !listed)) return [];
    return [t(why === "untrusted" && onlyRead ? "ai.waits.untrustedRead" : `ai.waits.${why}`, { rows: AI_QUICK_LIMITS.rows, changes: AI_QUICK_LIMITS.changes })];
  });
  if (said.length) return said;
  if (asked) return [t("ai.waits.off")];
  return change.problem || isGone(change) ? [] : [t("ai.waits.free")];
}

/** Stands around a name while a list of them is put together, with the comma of the language. */
const NAME = "\u0001";

/** What was read from outside for a change, by name, for the person to look at. */
export function OutsideRead({ places }: { places: readonly AiProposalPlace[] | undefined }) {
  if (!places?.length) return null;
  const names = places.map((p) => (p.title || t("common.untitled")) + (p.database === undefined ? "" : ` (${p.database || t("common.untitled")})`));
  const parts = listText(names.map((name) => NAME + name.replaceAll(NAME, "") + NAME)).split(NAME);
  return (
    <p className="text-xs break-words" data-ai-outside-read>
      <span className={FAINT}>{withColon(t("ai.waits.read"))}</span>{" "}
      {parts.map((part, i) => (i % 2 ? <PageLink key={i} href={`/page/${encodeURIComponent(places[(i - 1) / 2]!.id)}`}>{part}</PageLink> : part))}
    </p>
  );
}

/** A cell's value as it reads; "empty" when there is none. A checkbox says yes or no: unticked is a value. */
export function cellText(cell: AiProposalCell, value: CellValue): string {
  if (cell.property.type === "checkbox" && typeof value === "boolean") return t(value ? "common.yes" : "common.no");
  const text = formatValue(cell.property, value, {});
  return text === "" ? t("ai.changes.empty") : text;
}

/** The place, the changes and the warnings of a suggestion; for one that couldn't be applied, why, and what is there of it. */
export function ProposalPreviewBody({ preview }: { preview: AiProposalPreview }) {
  const { place, proposal } = preview;
  const open = proposal.status === "open";
  const rows = preview.changes.filter((c) => c.kind === "row").length;
  return (
    <div className="space-y-3 text-sm">
      {preview.web && <p className="text-xs text-amber-700 dark:text-amber-400">{t("ai.changes.web")}</p>}
      {place && <Place place={place} />}
      {proposal.status === "failed" && proposal.error && <p className={`break-words ${RED}`}>{proposal.error}</p>}
      {rows > 1 && <p>{t("ai.changes.rowCount", { count: rows })}</p>}
      <LeftOut left={proposal.leftOut} />
      {open && preview.overwrites > 0 && (
        <p role="alert" className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 p-2 font-medium text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300">
          <AlertTriangle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          {t("ai.changes.overwrites", { count: preview.overwrites })}
        </p>
      )}
      {open && preview.problem && <p className={RED}>{preview.problem}</p>}
      {preview.changes.map((change, i) => (
        <Change key={i} change={change} open={open} added={i < proposal.added} below={withBelow(proposal.along?.pages)} />
      ))}
    </div>
  );
}

/** `open`: it can still be applied, so what would be lost stands out. `added`: a row that is there already. `below`: what goes to the trash with it. */
function Change({ change, open, added, below }: { change: AiProposalChange; open: boolean; added: boolean; below: string }) {
  const box = "rounded-md border border-neutral-200 p-2 dark:border-neutral-700";
  switch (change.kind) {
    case "page":
      return (
        <div className={box}>
          <p className="mb-1 font-semibold">
            {change.icon} {change.title}
          </p>
          <Markdown text={change.markdown} />
        </div>
      );
    case "append":
      return (
        <div className="space-y-2">
          {change.end && (
            <div>
              <p className={`text-xs ${FAINT}`}>{t("ai.changes.pageEnds")}</p>
              <p className={`break-words whitespace-pre-wrap ${FAINT}`}>{change.end}</p>
            </div>
          )}
          <div>
            <p className={`text-xs ${FAINT}`}>{t("ai.changes.added")}</p>
            <div className={box}>
              <Markdown text={change.markdown} />
            </div>
          </div>
        </div>
      );
    case "row":
      return (
        <div className={box} data-added={added || undefined}>
          {added && <p className="mb-1 text-xs font-medium text-green-700 dark:text-green-400">{t("ai.changes.alreadyAdded")}</p>}
          <dl className="grid grid-cols-[minmax(6rem,30%)_1fr] gap-x-3 gap-y-1">
            {change.cells.map((cell) => (
              <div key={cell.property.id} className="contents">
                <dt className={`min-w-0 break-words ${FAINT}`}>{cell.property.name}</dt>
                <dd className="min-w-0 break-words">{cellText(cell, cell.proposed)}</dd>
              </div>
            ))}
          </dl>
          {change.markdown && <Markdown text={change.markdown} className="mt-2" />}
        </div>
      );
    case "cells":
      return (
        // Columns of a fixed width, whose longest words are broken: what a cell would hold stays in sight on a phone.
        <table className="w-full table-fixed border-collapse text-start [overflow-wrap:anywhere]">
          <thead>
            <tr className={`text-xs ${FAINT}`}>
              <th className="w-[28%] py-1 pe-2 font-normal">{t("ai.changes.column")}</th>
              <th className="py-1 pe-2 font-normal">{t("ai.changes.now")}</th>
              <th className="py-1 font-normal">{t("ai.changes.after")}</th>
            </tr>
          </thead>
          <tbody>
            {change.cells.map((cell) => {
              const lost = open && (cell.effect === "replace" || cell.effect === "clear");
              return (
                <tr key={cell.property.id} data-effect={cell.effect} className={`border-t border-neutral-200 align-top dark:border-neutral-700 ${lost ? "bg-red-50 dark:bg-red-950/50" : ""}`}>
                  <th scope="row" className="py-1 pe-2 font-normal">
                    {cell.property.name}
                    {/* In words as well as in colour. */}
                    {lost && <span className="block text-xs font-medium text-red-700 dark:text-red-300">{t(cell.effect === "clear" ? "ai.changes.emptied" : "ai.changes.replaced")}</span>}
                  </th>
                  <td className="py-1 pe-2">{lost ? <del>{cellText(cell, cell.current)}</del> : cellText(cell, cell.current)}</td>
                  <td className={`py-1 ${lost ? "font-semibold" : cell.effect === "same" ? FAINT : ""}`}>{cellText(cell, cell.proposed)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      );
    case "template":
      return (
        <div className={box}>
          <p className="font-semibold">
            {change.icon} {change.name}
          </p>
          <p className="text-neutral-600 dark:text-neutral-400">{change.description}</p>
          <ul className="mt-1 list-disc ps-5">
            {change.contents.map((c, i) => (
              <li key={i}>
                {c.icon} {c.title || t("common.untitled")}
              </li>
            ))}
          </ul>
          {change.automations > 0 && <p className={`mt-1 text-xs ${FAINT}`}>{t("ai.changes.automationsPaused", { count: change.automations })}</p>}
        </div>
      );
    case "trash":
      return (
        <p className={box}>
          {change.icon} {change.title || t("common.untitled")}
          {below}
        </p>
      );
    case "reminder":
      return (
        <p className={box}>
          {formatDateString(change.date)}: {change.text}
        </p>
      );
  }
}
