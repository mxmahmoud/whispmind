import { useState } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { LayoutTemplate } from "lucide-react";
import { numberFormat, t, TEMPLATE_ROWS_MAX, type DatabaseData, type RowTemplate, type RowTemplateApplied } from "@whispmind/shared";
import { api, useOnline } from "../lib/api";
import { askConfirm, showAlert } from "../lib/confirm";
import { dirFor } from "../lib/direction";
import { pageIcon } from "../lib/icons";
import { keys, useRefreshPages } from "../lib/queries";
import { MenuList } from "./Cell";
import { rowQuery } from "./hooks";
import { Popover } from "./Popover";
import { templateName } from "./TemplatesMenu";

// A row template for rows that are there: offered on a row with nothing in it, and for rows picked in a table.

/** Applies a template and then reads again all that may show it; the cells of other rows follow, through relations and automations. */
async function applyTemplate(qc: QueryClient, refreshPages: () => unknown, databaseId: string, templateId: string, rowIds: string[]): Promise<RowTemplateApplied> {
  try {
    return await api<RowTemplateApplied>(`/databases/${databaseId}/rows/apply-template`, { method: "POST", body: { templateId, rowIds } });
  } finally {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["database"] }),
      qc.invalidateQueries({ queryKey: ["database-row"] }),
      ...rowIds.map((id) => qc.invalidateQueries({ queryKey: keys.page(id) })),
      refreshPages(),
    ]);
  }
}
const problem = (err: unknown) => void showAlert(err instanceof Error ? err.message : String(err));

/** The templates of its database, on a row with nothing in it yet: the one for new rows first. They come with the row's properties. */
export function RowTemplatePicker({ databaseId, rowId }: { databaseId: string; rowId: string }) {
  const qc = useQueryClient();
  const refreshPages = useRefreshPages();
  const online = useOnline();
  // Not asked for once more: the row's properties, above, have read it.
  const row = useQuery({ ...rowQuery(qc, databaseId, rowId), enabled: false });
  const [applying, setApplying] = useState<string | null>(null);
  const templates = row.data?.templates;
  if (!templates?.length) return null;

  const apply = async (templateId: string) => {
    setApplying(templateId);
    await applyTemplate(qc, refreshPages, databaseId, templateId, [rowId]).catch(problem);
    setApplying(null);
  };
  return (
    <div className="mt-4 text-sm" data-row-template-picker data-print-hide>
      <div className="mb-2 flex items-center gap-1.5 text-neutral-500">
        <LayoutTemplate size={14} /> {t("template.startFrom")}
      </div>
      <div className="flex flex-wrap gap-2">
        {templates.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            disabled={!online || !!applying}
            title={online ? undefined : t("offline.unavailable")}
            onClick={() => void apply(tpl.id)}
            className="flex items-center gap-2 rounded-lg border border-neutral-200 px-3 py-2 enabled:hover:bg-neutral-50 disabled:opacity-50 touch:min-h-11 dark:border-neutral-700 dark:enabled:hover:bg-neutral-800"
          >
            <span>{pageIcon(tpl.icon) ?? "📄"}</span>
            <span dir={dirFor(templateName(tpl))} className="max-w-48 truncate">
              {applying === tpl.id ? t("template.applying") : templateName(tpl)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Which template the rows picked in a table get. Several of them are asked about first; those that can't be changed are left out, and counted. */
export function ApplyTemplateMenu({ data, rowIds, anchor, onDone, onClose }: { data: DatabaseData; rowIds: () => string[]; anchor: HTMLElement; onDone: () => void; onClose: () => void }) {
  const qc = useQueryClient();
  const refreshPages = useRefreshPages();
  const [applying, setApplying] = useState<string | null>(null);
  const first = data.templates.filter((tpl) => tpl.id === data.defaultTemplateId);
  const templates = [...first, ...data.templates.filter((tpl) => !first.includes(tpl))];

  const apply = async (tpl: RowTemplate) => {
    const count = rowIds().length;
    if (count > 1 && !(await askConfirm(t("template.confirmApply", { name: templateName(tpl), count })))) return;
    // As they are once the question is answered: somebody else may have taken some out of the view.
    const ids = rowIds();
    if (!ids.length) return onClose();
    setApplying(tpl.id);
    try {
      const { skipped } = await applyTemplate(qc, refreshPages, data.id, tpl.id, ids);
      onDone();
      if (skipped) void showAlert(t("template.skippedRows", { count: skipped }));
    } catch (err) {
      problem(err);
    }
    onClose();
  };
  return (
    <Popover anchor={anchor} onClose={onClose} width={280}>
      <div data-apply-template>
        {rowIds().length > TEMPLATE_ROWS_MAX ? (
          <p className="px-2 py-1.5 text-neutral-500">{t("selection.tooMany", { max: numberFormat().format(TEMPLATE_ROWS_MAX) })}</p>
        ) : (
          <>
            <p className="px-2 py-1 text-xs text-neutral-500">{t("template.apply")}</p>
            <MenuList label={t("template.apply")} className="max-h-72 overflow-y-auto">
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  aria-disabled={!!applying || undefined}
                  onClick={() => applying || void apply(tpl)}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-start outline-none hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-inset aria-disabled:opacity-50 touch:min-h-11 dark:hover:bg-neutral-800"
                >
                  <span className="w-5 shrink-0 text-center">{pageIcon(tpl.icon) ?? "📄"}</span>
                  <span dir={dirFor(templateName(tpl))} role={applying === tpl.id ? "status" : undefined} className="truncate">
                    {applying === tpl.id ? t("template.applying") : templateName(tpl)}
                  </span>
                </button>
              ))}
            </MenuList>
          </>
        )}
      </div>
    </Popover>
  );
}
