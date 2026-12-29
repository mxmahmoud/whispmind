import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { formatTime, intlLocale, t } from "@whispmind/shared";
import { useLastSaved } from "../lib/saved";

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** "Edited at 14:32", "Edited yesterday at…", "Edited on 3 Nov at…". */
export function editedLabel(d: Date) {
  const now = new Date();
  if (sameDay(d, now)) return t("page.editedToday", { time: formatTime(d) });
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) return t("page.editedYesterday", { time: formatTime(d) });
  const day = new Intl.DateTimeFormat(intlLocale(), {
    day: "numeric",
    month: "short",
    ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  }).format(d);
  return t("page.editedOn", { date: day, time: formatTime(d) });
}

/** When the page was changed last, as far as this tab knows. */
const lastEdit = (updatedAt: string, local: { at: number } | undefined | null) => new Date(Math.max(Date.parse(updatedAt) || 0, local?.at ?? 0));

/** The same as words alone: in the menu of a page whose header has no room for them. */
export function EditedWords({ pageId, updatedAt }: { pageId: string; updatedAt: string }) {
  const at = lastEdit(updatedAt, useLastSaved(pageId));
  return at.getTime() ? <p>{editedLabel(at)}</p> : null;
}

/** "Saved" for a moment after your own edit is on the server, then "Edited at 14:32". */
export function EditedAt({ pageId, updatedAt }: { pageId: string; updatedAt: string }) {
  const local = useLastSaved(pageId);
  const at = lastEdit(updatedAt, local);
  const [justSaved, setJustSaved] = useState(false);
  useEffect(() => {
    if (!local?.own) return;
    setJustSaved(true);
    const timer = window.setTimeout(() => setJustSaved(false), 2000);
    return () => window.clearTimeout(timer);
  }, [local]);
  // Ticks once a minute, so "today" becomes "yesterday" after midnight.
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => tick((n) => n + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  if (!at.getTime()) return null;
  const full = new Intl.DateTimeFormat(intlLocale(), { dateStyle: "full", timeStyle: "short" }).format(at);
  return (
    <span
      // Only where the header has room for it, whose container this goes by: beside the sidebar it can be narrow in a wide
      // window. The page's comments open over this end of the header, and would cut it. What is known of the connection comes before it,
      // and so does, unless the header is wide, what the person may do here.
      className="hidden items-center gap-1 px-2 text-xs whitespace-nowrap text-neutral-400 @[45rem]:flex [body:has([data-comments-panel])_&]:hidden [header:has([data-sync-status])_&]:hidden @max-[56rem]:[header:has([data-page-rights])_&]:hidden"
      title={t("page.editedFull", { date: full })}
      data-edited-at
      data-or-in-menu="edited"
    >
      {justSaved ? (
        <span className="flex items-center gap-1 animate-[nt-fade-in_200ms_ease-out]">
          <Check size={12} /> {t("page.saved")}
        </span>
      ) : (
        <span className="animate-[nt-fade-in_200ms_ease-out]">{editedLabel(at)}</span>
      )}
    </span>
  );
}
