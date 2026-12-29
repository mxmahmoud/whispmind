/**
 * What a step of the timeline opens to: sub-questions, sources, searches, pages read, remarks of the review. Everything
 * here comes from a model or from the web: it is drawn as plain text.
 */
import type { ReactNode } from "react";
import { listText, t, type AiRunStepView, type AiStepShown, type MessageKey } from "@whispmind/shared";
import { goToPage, hostOf, openExternal } from "./links";
import { dirFor } from "../lib/direction";

const chip = "inline-flex max-w-full items-center gap-1 rounded-full border border-neutral-200 px-2 py-0.5 text-xs dark:border-neutral-700";
const list = "list-disc ps-4";

function PageChip({ source }: { source: { n: number; id?: string; title: string } }) {
  const href = source.id && /^[\w-]+$/.test(source.id) ? `/page/${source.id}` : null;
  return (
    <button type="button" className={`${chip} touch:min-h-11 ${href ? "hover:bg-neutral-100 dark:hover:bg-neutral-800" : ""}`} disabled={!href} onClick={() => href && goToPage(href)}>
      <span className="text-neutral-500">[{source.n}]</span>
      <span dir={dirFor(source.title)} className="truncate">{source.title}</span>
    </button>
  );
}

/**
 * A source with its number and, in brackets, its site or kind. A button is laid out as a block of its own, whatever its
 * style: a long title would break away from the number before it and the site after it. So the number has its own column,
 * and the site is part of the button.
 */
export function SourceLink({ n, title, note, hint, onOpen }: { n?: number | null; title: string; note?: string; hint?: string; onOpen?: () => void }) {
  const said = note && <span className="ms-1 text-neutral-500">({note})</span>;
  return (
    <span className="flex items-baseline gap-1">
      {typeof n === "number" && <span className="shrink-0 text-neutral-500">[{n}]</span>}
      {onOpen ? (
        <button type="button" title={hint} className="min-w-0 text-start break-words touch:min-h-11 touch:min-w-11" onClick={onOpen}>
          <span className="underline decoration-neutral-400 underline-offset-2">{title}</span>
          {said}
        </button>
      ) : (
        <span className="min-w-0 break-words">
          {title}
          {said}
        </span>
      )}
    </span>
  );
}

function WebLink({ n, url, title }: { n?: number | null; url: string; title: string }) {
  const web = /^https?:\/\//i.test(url);
  return <SourceLink n={n} title={title || url} hint={url} note={web ? hostOf(url) : undefined} onOpen={web ? () => openExternal(url) : undefined} />;
}

/**
 * Why a web page wasn't read, as its owner can act on it: the site refuses the reader or no longer has the page, it
 * took too long, it is a file, it lies outside the routine's websites, or it has no text. Anything else, and a code of
 * a newer server, "couldn't be read".
 */
function pageErrorKey(error: string, status?: number): MessageKey {
  if (error === "http_status" && (status === 401 || status === 403 || status === 429)) return "ai.card.pageRefused";
  if (error === "http_status" && (status === 404 || status === 410)) return "ai.card.pageGone";
  if (error === "timeout" || error === "busy") return "ai.card.pageSlow";
  if (error === "unsupported_type") return "ai.card.pageNotWeb";
  if (error === "host_not_allowed") return "ai.card.pageNotAllowed";
  if (error === "unreadable") return "ai.card.pageEmpty";
  return "ai.card.unreadable";
}

const items = (texts: readonly string[]) => (
  <ul className={list}>
    {texts.map((text, i) => (
      <li key={i}>{text}</li>
    ))}
  </ul>
);

/** The details of a step as elements, or null when it has none to show. */
export function stepDetails(step: Pick<AiRunStepView, "kind" | "shown">): ReactNode | null {
  const shown = step.shown;
  if (!shown || typeof shown !== "object") return null;
  switch (step.kind) {
    case "plan": {
      const { questions = [], outline = [] } = shown as AiStepShown["plan"];
      if (!questions.length && !outline.length) return null;
      return (
        <>
          {items(questions.map((q) => (q.source === "none" ? q.text : `${q.text} (${t(`ai.card.source.${q.source}`)})`)))}
          {outline.length > 0 && (
            <>
              <p className="mt-1 font-medium">{t("ai.card.outline")}</p>
              {items(outline)}
            </>
          )}
        </>
      );
    }
    case "queries":
    case "note": {
      const value = shown as Partial<AiStepShown["queries"] & AiStepShown["note"]>;
      const texts = value.queries ?? value.questions ?? [];
      return texts.length ? items(texts) : null;
    }
    case "search_workspace":
    case "read_databases":
    case "search_help": {
      const { sources = [] } = shown as AiStepShown["search_workspace"];
      if (!sources.length) return <p>{t("ai.card.nothingFound")}</p>;
      return (
        <div className="flex flex-wrap gap-1">
          {sources.map((s) => (
            // A help section has no page to open.
            <PageChip key={s.n} source={step.kind === "search_help" ? { n: s.n, title: s.title } : s} />
          ))}
        </div>
      );
    }
    case "read_sources": {
      // The pages and databases a routine was given. What could not be read is only counted, never named.
      const { sources = [], skipped = 0, leftOut = 0, inPart = 0, given = 0, columns = 0 } = shown as Partial<AiStepShown["read_sources"]>;
      const others = leftOut - columns;
      const said = [
        t("routine.history.read", { what: t("routine.history.readCount", { count: sources.length + given }) }),
        ...(skipped > 0 ? [t("routine.history.unopened", { count: skipped })] : []),
        ...(inPart > 0 ? [t("routine.history.inPart", { count: inPart })] : []),
        ...(others > 0 ? [t("routine.history.leftOut", { count: others })] : []),
        ...(columns > 0 ? [t("routine.history.leftOutColumns", { count: columns })] : []),
      ];
      return (
        <>
          <p>{said.join(" · ")}</p>
          {sources.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {sources.map((s) => (
                <PageChip key={s.n} source={s} />
              ))}
            </div>
          )}
        </>
      );
    }
    case "search_web": {
      const { searches = [] } = shown as AiStepShown["search_web"];
      if (!searches.length) return null;
      return (
        <ul className="space-y-1">
          {searches.map((search, i) => (
            <li key={i}>
              <p className="font-medium">{search.query}</p>
              {search.failed ? (
                <p className="text-red-600">{t("ai.card.searchFailed")}</p>
              ) : !search.results.length ? (
                // It worked: there is no page for these words, or none on the websites that may be read.
                <p>{t("ai.card.nothingFound")}</p>
              ) : (
                <ul className={list}>
                  {search.results.map((r, n) => (
                    <li key={n}>
                      <WebLink url={r.url} title={r.title} />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      );
    }
    case "rate": {
      const { rated = 0 } = shown as Partial<AiStepShown["rate"]>;
      return rated > 0 ? <p>{t("ai.step.rated", { count: rated })}</p> : null;
    }
    case "read_web": {
      const { pages = [] } = shown as AiStepShown["read_web"];
      if (!pages.length) return null;
      return (
        <ul className={list}>
          {pages.map((page, i) => (
            <li key={i}>
              <WebLink n={page.n} url={page.url} title={page.title} />
              {page.error && <span className="text-red-600">{t(pageErrorKey(page.error, page.status))}</span>}
              {page.inPart && <span className="text-neutral-500">{t("ai.card.inPart")}</span>}
            </li>
          ))}
        </ul>
      );
    }
    case "review": {
      const { verdict, issues = [], unsupported = [], instructionsInSources } = shown as AiStepShown["review"];
      return (
        <>
          <p>{t(verdict === "revise" ? "ai.card.reviewRevise" : "ai.card.reviewOk")}</p>
          {issues.length > 0 && items(issues)}
          {unsupported.length > 0 && (
            <>
              <p className="mt-1 font-medium">{t("ai.card.unsupported")}</p>
              {items(unsupported)}
            </>
          )}
          {instructionsInSources && <p className="mt-1 text-amber-700 dark:text-amber-400">{t("ai.notice.instructions_in_sources")}</p>}
        </>
      );
    }
    case "propose": {
      const { count = 0 } = shown as AiStepShown["propose"];
      return <p>{t("ai.changes.title", { count })}</p>;
    }
    case "check": {
      const { removed } = shown as AiStepShown["check"];
      // Only the kinds of which something was removed, each in its own singular or plural.
      const kinds = [
        ["ai.card.removedImages", removed?.images ?? 0],
        ["ai.card.removedLinks", removed?.links ?? 0],
        ["ai.card.removedReferences", removed?.references ?? 0],
      ] as const;
      const parts = kinds.filter(([, count]) => count > 0).map(([key, count]) => t(key, { count }));
      return parts.length ? <p>{t("ai.card.removed", { items: listText(parts) })}</p> : null;
    }
    default:
      return null;
  }
}
