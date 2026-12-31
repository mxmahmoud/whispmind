import { useEffect, useRef } from "react";
import { Database } from "lucide-react";
import { DESCRIPTION_MAX, t, type PageDetail } from "@whispmind/shared";
import { usePageText } from "../lib/pageText";
import { WithHelp } from "./HelpSign";

/**
 * Under the title of a database page: a badge that says the page is a database (it holds rows, not free text, which
 * could pass for a bug), with an explanation, and the database's description, the place for a few lines of text.
 */
export function DatabaseIntro({ page, canEdit, onSave }: { page: PageDetail; canEdit: boolean; onSave: (description: string) => Promise<unknown> }) {
  const { text: description, type, flush } = usePageText(page, "description", onSave);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    }
  }, [description]);

  return (
    <div className="mt-1" data-database-intro>
      <WithHelp about={t("database.pageBadge")} more={t("database.pageHint")}>
        <span
          className="flex items-center gap-1 rounded-full bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
          data-database-badge
        >
          <Database size={12} aria-hidden /> {t("database.pageBadge")}
        </span>
      </WithHelp>
      {(canEdit || description) && (
        <textarea
          ref={ref}
          rows={1}
          value={description}
          readOnly={!canEdit}
          maxLength={DESCRIPTION_MAX}
          onChange={(e) => type(e.target.value)}
          onBlur={flush}
          placeholder={t("database.descriptionPlaceholder")}
          aria-label={t("database.descriptionLabel")}
          className="mt-2 block w-full resize-none overflow-hidden bg-transparent text-sm text-neutral-600 outline-none placeholder:text-neutral-400 dark:text-neutral-300 dark:placeholder:text-neutral-500"
          data-database-description
        />
      )}
    </div>
  );
}
