import { isMessageKey, numberFormat, t, type MessageKey, type NotionImportReport } from "@whispmind/shared";

export const IMPORT_COUNTS = ["pages", "databases", "rows", "files", "updated", "unchanged"] as const;

/** Counts are operation outcomes, not a discovery count. Unknown categories are
 * conservatively treated as issues, never as evidence of empty discovery. */
export function importCompletion(report: NotionImportReport): MessageKey {
  const hasChanges = IMPORT_COUNTS.slice(0, -1).some(key => report[key] > 0) || (report.notes.converted ?? 0) > 0 || (report.notes.degraded ?? 0) > 0;
  const hasIssues = report.formulas.length > 0 || Object.entries(report.notes).some(([kind, count]) => kind !== "converted" && count > 0);
  if (hasIssues) return hasChanges ? "notion.doneWithIssues" : "notion.doneNoChangesWithIssues";
  if (hasChanges) return "notion.done";
  return report.unchanged > 0 ? "notion.doneUnchanged" : "notion.nothing";
}

export function importPhase(phase: string): string {
  const key = "notion.phase." + phase;
  return isMessageKey(key) ? t(key) : t("notion.phase.unknown");
}

export function importOutcome(kind: string): string {
  const key = "notion.note." + kind;
  return isMessageKey(key) ? t(key) : t("notion.note.unknown");
}

// Map the bounded diagnostic codes emitted by the importer, not remote strings or operands.
const reasonGroups: Record<string, MessageKey> = {
  unsupported_filter_expression: "notion.reason.filter",
  unsupported_quick_filter_expression: "notion.reason.filter",
  invalid_sort_list: "notion.reason.sort",
  unsupported_sort: "notion.reason.sort",
  sort_semantics_not_established: "notion.reason.sort",
  incomplete_view_metadata: "notion.reason.incomplete_source",
  missing_trash_state: "notion.reason.incomplete_source",
  incomplete_view_identity: "notion.reason.identity",
  unresolved_data_source: "notion.reason.identity",
  unrepresentable_or_ambiguous_container: "notion.reason.identity",
  unverified_linked_source: "notion.reason.identity",
  unresolved_or_duplicate_column: "notion.reason.identity",
  unresolved_date_property: "notion.reason.identity",
  unresolved_board_group: "notion.reason.identity",
  unavailable_container_or_source: "notion.reason.unavailable",
  unavailable_view_metadata: "notion.reason.unavailable",
  unsupported_multi_source_container: "notion.reason.multi_source",
  unsupported_mixed_source_views: "notion.reason.multi_source",
  unrepresentable_view: "notion.reason.unsupported",
  unsupported_view: "notion.reason.unsupported",
  invalid_view_name: "notion.reason.unsupported",
  native_name_limit: "notion.reason.presentation",
  invalid_configuration: "notion.reason.presentation",
  invalid_columns: "notion.reason.presentation",
  invalid_visibility: "notion.reason.presentation",
  native_width_limit: "notion.reason.presentation",
  unsupported_width: "notion.reason.presentation",
  native_title_first: "notion.reason.presentation",
  unsupported_column_setting: "notion.reason.presentation",
  native_card_display_limit: "notion.reason.presentation",
  partial_grouping: "notion.reason.presentation",
  unsupported_grouping: "notion.reason.presentation",
  unsupported_calendar_range: "notion.reason.presentation",
  unsupported_timeline_scale: "notion.reason.presentation",
  unsupported_timeline_center: "notion.reason.presentation",
  unsupported_card_size: "notion.reason.presentation",
  native_cover_content_fallback: "notion.reason.presentation",
  unsupported_preview: "notion.reason.presentation",
  unsupported_setting: "notion.reason.presentation",
  invalid_native_configuration: "notion.reason.unsupported",
};

/** Translate known codes, keeping grouped codes identifiable. Unknown diagnostic codes get a
 * safe generic label, while existing non-diagnostic detail text is retained. */
export function importDetail(info: string, kind: string): string {
  if (!["conflict", "converted", "degraded", "omitted", "unresolved"].includes(kind)) return info;
  const key = "notion.reason." + info;
  if (isMessageKey(key)) return t(key);
  if (Object.hasOwn(reasonGroups, info)) return t(reasonGroups[info]!) + " (" + info + ")";
  return t("notion.reason.other");
}

/** Counts-only historical reports and unknown category keys are both valid inputs. */
export function importDetails(r: NotionImportReport, kind: string) {
  const details = r.details && Object.hasOwn(r.details, kind) ? r.details[kind] : undefined;
  return Array.isArray(details) ? details : [];
}

export function importReportCsv(r: NotionImportReport): string {
  const header = [t("notion.csv.kind"), t("notion.csv.where"), t("notion.csv.item"), t("notion.csv.info"), t("notion.csv.link"), t("notion.csv.total"), t("notion.csv.listed")];
  const rows: string[][] = [];
  for (const [kind, n] of Object.entries(r.notes)) {
    const label = importOutcome(kind);
    const details = importDetails(r, kind);
    rows.push([label, "", "", n > details.length ? t("notion.details.more", { count: n - details.length }) : "", "", String(n), String(details.length)]);
    for (const d of details) rows.push([label, d.where, d.item ?? "", d.info ? importDetail(d.info, kind) : "", d.url ?? "", "", ""]);
  }
  for (const f of r.formulas) rows.push([t("notion.formulasTitle"), f.database, f.name, f.reason, f.url ?? "", "", ""]);
  const sep = numberFormat().format(1.5).includes(",") ? ";" : ",";
  // Quoted and protected against spreadsheet formula interpretation, including whitespace prefixes.
  const cell = (v: string) => `"${(/^[\t\r\n]|^\s*[=+\-@]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  return "\uFEFF" + [header, ...rows].map(row => row.map(cell).join(sep)).join("\r\n");
}
