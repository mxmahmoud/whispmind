import type { ComponentProps, ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { BellPlus, Home, ImagePlus, ListCollapse, Lock, Printer, SmilePlus, Waypoints } from "lucide-react";
import { PROPERTIES_DISPLAYS, t, type PageDetail, type PropertiesDisplay } from "@whispmind/shared";
import { Popover } from "../database/Popover";
import { displayLabel } from "../database/propertyVisibility";
import { showAlert } from "../lib/confirm";
import { usePageFonts } from "../lib/fonts";
import { useStartPage } from "../lib/home";
import { localGraphPath, useLocalGraph } from "../lib/localGraph";
import { useSettledMenu } from "../lib/settledMenu";
import { FontTiles } from "./FontPicker";
import { OwnWordsItem, useOutsideMarks } from "./OwnWords";
import { isMac } from "./QuickCapture";

const row = "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-neutral-100 disabled:opacity-40 disabled:hover:bg-transparent dark:hover:bg-neutral-800";
const setting = "flex cursor-pointer items-center justify-between gap-2 rounded px-2 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800";
const part = "border-neutral-200 dark:border-neutral-800";

const Switch = (props: ComponentProps<"input">) => <input type="checkbox" role="switch" className="h-4 w-4 accent-blue-600" {...props} />;

function Item({ icon, hint, children, ...rest }: { icon: ReactNode; /** At its end. */ hint?: ReactNode } & ComponentProps<"button">) {
  return (
    <button type="button" className={row} {...rest}>
      <span className="flex shrink-0 text-neutral-500">{icon}</span>
      <span className="min-w-0 flex-1">{children}</span>
      {hint}
    </button>
  );
}

/** The "…" menu of the open page: its settings, and what else can be done with it. */
export function PageOptions({
  page,
  anchor,
  canWrite,
  onSave,
  onLock,
  onAdd,
  onOpen,
  onClose,
}: {
  page: PageDetail;
  anchor: HTMLElement;
  /** The person may edit the page, once it isn't locked. */
  canWrite: boolean;
  onSave: (patch: { font?: string | null; propertiesDisplay?: PropertiesDisplay | null; fullWidth?: boolean; compact?: boolean; template?: boolean }) => Promise<void>;
  onLock: () => Promise<void>;
  onAdd: (what: "icon" | "cover") => void;
  onOpen: (what: "print" | "remind") => void;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const localGraph = useLocalGraph().enabled;
  const canEdit = canWrite && !page.locked;
  // Text pages have a font (theirs, or the server's default); a database keeps the interface's.
  const hasFont = canWrite && page.kind !== "database";
  const pageFonts = usePageFonts();
  const start = useStartPage(page);
  const outside = useOutsideMarks(page.id, page.role === "full");
  // Also what a switch of this very menu brings or takes away, once the server has it: that is there the next time.
  const { entries, ready } = useSettledMenu(
    {
      fonts: pageFonts,
      addIcon: page.compact && canEdit && !page.icon && !page.home,
      addCover: page.compact && canEdit && !page.cover,
      start: start.available && !page.home,
      isStart: start.isStart,
      marks: outside.marks,
    },
    start.known && outside.known && (!hasFont || !!pageFonts),
  );

  const then = (action: () => unknown) => () => {
    onClose();
    void Promise.resolve(action()).catch((e: Error) => void showAlert(e.message));
  };

  return (
    <Popover anchor={anchor} onClose={onClose} width={290} waiting={!ready}>
      {hasFont && (
        <div className={`mb-1 border-b px-1 pb-2 ${part}`} data-page-font-menu>
          <div className="px-1 pb-1.5 pt-0.5 text-xs font-medium text-neutral-500">{t("fonts.title")}</div>
          <FontTiles value={page.font} fonts={entries.fonts} withDefault onChange={(font) => onSave({ font })} />
        </div>
      )}
      {canWrite && !page.home && (
        <label className={setting} title={t(page.kind === "database" ? "lock.databaseHint" : "lock.pageHint")} data-lock-toggle>
          <span className="flex items-center gap-2">
            <Lock size={15} className="text-neutral-500" /> {t(page.kind === "database" ? "lock.lockDatabase" : "lock.lockPage")}
          </span>
          <Switch checked={page.locked} onChange={onLock} />
        </label>
      )}
      {canWrite && page.kind === "row" && (
        <label className="flex items-center justify-between gap-2 rounded px-2 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800" data-page-properties-menu>
          <span className="flex items-center gap-2">
            <ListCollapse size={15} className="text-neutral-500" /> {t("rowProps.pageSetting")}
          </span>
          <select
            className="max-w-[9rem] rounded border border-neutral-200 bg-transparent px-1 py-0.5 text-sm dark:border-neutral-700 dark:bg-neutral-900"
            value={page.propertiesDisplay ?? ""}
            onChange={(e) => onSave({ propertiesDisplay: (e.target.value || null) as PropertiesDisplay | null })}
            aria-label={t("rowProps.pageSetting")}
          >
            <option value="">{t("rowProps.display.default")}</option>
            {PROPERTIES_DISPLAYS.map((d) => (
              <option key={d} value={d}>
                {displayLabel(d)}
              </option>
            ))}
          </select>
        </label>
      )}
      {canWrite && (
        <label className={setting}>
          {t("page.fullWidth")}
          <Switch checked={page.fullWidth} onChange={(e) => onSave({ fullWidth: e.target.checked })} />
        </label>
      )}
      {canWrite && (
        <label className={setting} data-compact-toggle>
          {t("page.compact")}
          <Switch checked={page.compact} onChange={(e) => onSave({ compact: e.target.checked })} />
        </label>
      )}
      {entries.addIcon && (
        <Item icon={<SmilePlus size={15} />} onClick={() => onAdd("icon")} disabled={!canEdit} data-add-icon>
          {t("icon.add")}
        </Item>
      )}
      {entries.addCover && (
        <Item icon={<ImagePlus size={15} />} onClick={() => onAdd("cover")} disabled={!canEdit} data-add-cover>
          {t("cover.add")}
        </Item>
      )}
      {canWrite && page.kind === "page" && !page.home && (
        <label className={setting}>
          {t("template.pageToggle")}
          <Switch
            checked={page.template}
            onChange={async (e) => {
              await onSave({ template: e.target.checked });
              await qc.invalidateQueries({ queryKey: ["page-templates"] });
            }}
          />
        </label>
      )}
      <a href={`/api/pages/${page.id}/export`} download onClick={onClose} className={row}>
        {t("page.exportMarkdown")}
      </a>
      <Item
        icon={<Printer size={15} />}
        hint={<kbd className="text-xs text-neutral-400">{isMac() ? "⌘P" : "Ctrl+P"}</kbd>}
        onClick={then(() => onOpen("print"))}
        data-print-page
      >
        {t("page.print")}
      </Item>
      {localGraph && !page.home && (
        <Link to={localGraphPath(page.id)} onClick={onClose} className={row} data-local-graph>
          <Waypoints size={15} className="text-neutral-500" /> {t("graph.local")}
        </Link>
      )}
      <Item icon={<BellPlus size={15} />} onClick={then(() => onOpen("remind"))} data-remind-page>
        {t("reminders.aboutPageMenu")}
      </Item>
      {entries.start && (
        <Item icon={<Home size={15} />} onClick={then(entries.isStart ? start.backToPersonal : start.useAsStart)} data-start-page>
          {entries.isStart ? t("home.backToPersonal") : t("home.useAsStart")}
        </Item>
      )}
      <OwnWordsItem page={page} marks={entries.marks} onClose={onClose} />
    </Popover>
  );
}
