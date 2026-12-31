import type { ReactNode } from "react";
import { RotateCcw, Trash2, X } from "lucide-react";
import { t, type InTrash as Trashed } from "@whispmind/shared";
import { dirFor } from "../lib/direction";
import { PageGlyph } from "../lib/icons";
import { goneOf, useRestore, type Gone } from "../lib/trash";
import { pageTitle } from "../lib/tree";
import { Button } from "./ui";

/**
 * A small button of a quiet line. `iconOnly`: on a phone, where a line has no room for its words, or always, within a sentence. The text of
 * the page keeps the focus, and the icon doesn't take the press from the button.
 */
export function QuietButton({ onClick, disabled, label, icon, iconOnly }: { onClick: () => void; disabled?: boolean; label: string; icon?: ReactNode; iconOnly?: "phone" | "always" }) {
  return (
    <button
      type="button"
      disabled={disabled}
      title={label}
      aria-label={label}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`in-trash-button inline-flex shrink-0 cursor-pointer items-center gap-1 rounded font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 disabled:opacity-50 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 [&_svg]:pointer-events-none ${iconOnly === "always" ? "p-1 align-middle touch:-my-3.5 touch:p-3.5" : "justify-center px-1.5 py-0.5 touch:min-h-11 touch:min-w-11 touch:px-2.5"}`}
    >
      {icon}
      {iconOnly !== "always" && <span className={iconOnly && "max-sm:hidden"}>{label}</span>}
    </button>
  );
}

function RestoreButton({ page, iconOnly }: { page: Trashed; iconOnly: "phone" | "always" }) {
  const { restore, busy } = useRestore();
  return (
    <QuietButton disabled={busy} label={t("trash.restore")} icon={<RotateCcw size={13} />} iconOnly={iconOnly} onClick={() => void restore([page.restoreId])} />
  );
}

/** The name of a page in the trash. */
const Struck = ({ page }: { page: Trashed }) => (
  <s dir={dirFor(pageTitle(page.title))} className="in-trash-name min-w-0 truncate">
    {pageTitle(page.title)}
  </s>
);

/**
 * One quiet line in the place of what leads to a page in the trash, or to one that was deleted for good: which one, and what can be done
 * about it. `onRemove`: takes it out of the page it stands in, for whoever may write there. `among`: it stands below a line that says
 * already that they are in the trash.
 */
export function GoneLine({
  gone,
  onRemove,
  removeLabel = t("common.remove"),
  deleted = t("trash.deleted"),
  among,
  className = "",
}: {
  gone: Gone;
  onRemove?: () => void;
  removeLabel?: string;
  deleted?: string;
  among?: boolean;
  className?: string;
}) {
  if (gone === "unknown") return <span className={className}>🔒 {t("page.noAccess")}</span>;
  return (
    <span className={`in-trash flex max-w-full items-center gap-x-1.5 text-sm text-neutral-500 dark:text-neutral-400 ${className}`} data-in-trash={gone === "deleted" ? "deleted" : gone.restoreId}>
      <Trash2 size={13} className="shrink-0" aria-hidden />
      {gone === "deleted" ? deleted : <Struck page={gone} />}
      {gone !== "deleted" && !among && <span className="shrink-0 text-xs text-neutral-400 dark:text-neutral-500">{t("trash.inTrash")}</span>}
      <span className="flex shrink-0 items-center text-xs" data-print-hide>
        {gone !== "deleted" && gone.mayRestore && <RestoreButton page={gone} iconOnly="phone" />}
        {onRemove && <QuietButton label={removeLabel} icon={<X size={13} className="sm:hidden" />} iconOnly="phone" onClick={onRemove} />}
      </span>
    </span>
  );
}

/** The same within a sentence. Whoever can do nothing about it reads the name alone. */
export function GoneInText({ gone, onRemove }: { gone: Gone; onRemove?: () => void }) {
  if (gone === "unknown") return <>🔒 {t("page.noAccess")}</>;
  if (gone === "deleted")
    return (
      <span className="in-trash text-neutral-500 dark:text-neutral-400" data-in-trash="deleted">
        {t("trash.pageDeleted")}
        {onRemove && <QuietButton label={t("common.remove")} icon={<X size={13} />} iconOnly="always" onClick={onRemove} />}
      </span>
    );
  if (!onRemove && !gone.mayRestore) return <bdi>{pageTitle(gone.title)}</bdi>;
  return (
    <span className="in-trash text-neutral-500 dark:text-neutral-400" data-in-trash={gone.restoreId}>
      <bdi>
        <s className="in-trash-name">{pageTitle(gone.title)}</s>
      </bdi>
      <span className="text-[0.85em]" data-print-hide>
        {" "}
        {t("trash.note")}
      </span>
      {gone.mayRestore && <RestoreButton page={gone} iconOnly="always" />}
    </span>
  );
}

/**
 * In the place of a block that shows a database or a page, once the server says that there is none for this person. Nothing at all for
 * whoever can neither restore it nor take the block away. `unknown`: what is said when the reason can't be.
 */
export function GoneBlock({ error, onRemove, unknown }: { error: unknown; onRemove?: () => void; unknown?: string }) {
  const gone = goneOf(error) ?? "unknown";
  if (gone !== "unknown" && !onRemove && (gone === "deleted" || !gone.mayRestore)) return null;
  return (
    <div className="rounded border border-dashed border-neutral-300 px-3 py-2 text-sm text-neutral-500 dark:border-neutral-700" data-gone-block="" data-print-hide={gone === "unknown" ? undefined : ""}>
      {gone === "unknown" ? <>🔒 {unknown ?? t("page.noAccess")}</> : <GoneLine gone={gone} onRemove={onRemove} />}
    </div>
  );
}

/** In a widget whose database can't be read: why, or as before when the server didn't say that it is gone. */
export function GoneDatabase({ error, className = "text-sm text-neutral-500" }: { error: unknown; className?: string }) {
  const gone = goneOf(error);
  if (!gone) return <p className={className}>🔒 {t("database.private")}</p>;
  return (
    <div className={className}>
      <GoneLine gone={gone} />
    </div>
  );
}

/** In the place of a page that is in the trash and was opened all the same. */
export function PageInTrash({ page, small }: { page: Trashed; small?: boolean }) {
  const { restore, busy } = useRestore();
  const Heading = small ? "h2" : "h1";
  return (
    <div data-page-in-trash="">
      <Heading dir={dirFor(pageTitle(page.title))} className={`${small ? "text-lg" : "text-xl"} font-semibold text-neutral-900 dark:text-neutral-100`}>
        <PageGlyph icon={page.icon} kind={page.kind} generic={false} /> <s className="decoration-1">{pageTitle(page.title)}</s>
      </Heading>
      <p className="mt-2">{t("trash.here")}</p>
      {page.mayRestore && (
        <Button className="mt-4 touch:min-h-11" disabled={busy} onClick={() => void restore([page.restoreId])}>
          <RotateCcw size={14} /> {t("trash.restore")}
        </Button>
      )}
    </div>
  );
}
