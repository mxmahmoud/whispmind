import { afterEach, expect, it } from "vitest";
import { CATALOGUES, LOCALES, NOTION_DETAILS_MAX, setLocaleResolver, tIn, type MessageKey, type NotionImportReport } from "@whispmind/shared";
import { importCompletion, importDetail, importOutcome, importPhase, importDetails, importReportCsv } from "../src/lib/notion-report";

const report = (patch: Partial<NotionImportReport> = {}): NotionImportReport => ({
  pages: 0, databases: 0, rows: 0, files: 0, updated: 0, unchanged: 0, notes: {}, details: {}, formulas: [], ...patch,
});
afterEach(() => setLocaleResolver(() => "en"));

it.each([
  [report(), "notion.nothing"],
  [report({ unchanged: 3 }), "notion.doneUnchanged"],
  [report({ updated: 1 }), "notion.done"],
  [report({ rows: 1 }), "notion.done"],
  [report({ files: 1 }), "notion.done"],
  [report({ notes: { converted: 1 } }), "notion.done"],
  [report({ notes: { degraded: 1 } }), "notion.doneWithIssues"],
  [report({ notes: { conflict: 4 } }), "notion.doneNoChangesWithIssues"],
  [report({ unchanged: 3, notes: { conflict: 1 } }), "notion.doneNoChangesWithIssues"],
  [report({ notes: { unresolved: 1, omitted: 2 } }), "notion.doneNoChangesWithIssues"],
  [report({ formulas: [{ database: "DB", name: "Formula", reason: "Synthetic" }] }), "notion.doneNoChangesWithIssues"],
  [report({ rows: 1, notes: { converted: 2, conflict: 3 } }), "notion.doneWithIssues"],
  [report({ notes: { future: 1 } }), "notion.doneNoChangesWithIssues"],
] as const)("classifies completion without guessing discovery from page counts: %j", (r, key) => {
  expect(importCompletion(r)).toBe(key);
});

it("localizes every emitted phase, view outcome and conflict reason in all five catalogues", () => {
  const keys = [
    ...["discover", "databases", "pages", "rows", "views", "content_collect", "content_links", "content", "linked_views"].map(k => "notion.phase." + k),
    ...["converted", "degraded", "omitted", "unresolved", "conflict"].map(k => "notion.note." + k),
    ...["unavailable", "moved", "locked", "legacy", "local_edit", "incomplete_source", "interrupted", "collaborative_replacement", "missing_option"].map(k => "notion.reason." + k),
  ];
  for (const locale of LOCALES) {
    setLocaleResolver(() => locale);
    for (const key of keys) {
      expect(Object.hasOwn(CATALOGUES[locale], key), locale + ": " + key).toBe(true);
      expect(tIn(locale, key as MessageKey)).not.toBe(key);
    }
    expect(importPhase("future")).toBe(tIn(locale, "notion.phase.unknown"));
    expect(importOutcome("future")).toBe(tIn(locale, "notion.note.unknown"));
    expect(importOutcome("converted")).not.toBe(importOutcome("degraded"));
    expect(importDetail("moved", "conflict")).toBe(tIn(locale, "notion.reason.moved"));
    expect(importDetail("unsupported_filter_expression", "degraded")).toContain(tIn(locale, "notion.reason.filter"));
    expect(importDetail("private-unrecognized-operand", "unresolved")).toBe(tIn(locale, "notion.reason.other"));
  }
});

it("exports full reported counts separately from bounded details and handles unknown outcomes safely", () => {
  const r = report({
    notes: { converted: 1, degraded: NOTION_DETAILS_MAX + 3, conflict: 2, future: 1, constructor: 1, ["__proto__"]: 1 },
    details: {
      converted: [{ where: "Native", info: "native_view" }],
      degraded: Array.from({ length: NOTION_DETAILS_MAX }, (_, j) => ({ where: j === 0 ? "  =1+1" : "DB " + j, item: 'A "quoted" view', info: "unsupported_filter_expression" })),
      conflict: [{ where: "Moved", info: "moved" }],
    },
    formulas: [{ database: "DB", name: "Formula", reason: "Synthetic" }],
  });
  for (const locale of LOCALES) {
    setLocaleResolver(() => locale);
    expect(importDetails(r, "constructor")).toEqual([]);
    expect(importDetails(r, "__proto__")).toEqual([]);
    const csv = importReportCsv(r);
    const sep = locale === "en" || locale === "ar" ? "," : ";";
    expect(csv).toContain('"' + tIn(locale, "notion.csv.total") + '"' + sep + '"' + tIn(locale, "notion.csv.listed") + '"');
    expect(csv).toContain('"503"' + sep + '"500"');
    expect(csv).toContain('"2"' + sep + '"1"');
    expect(csv).toContain('"1"' + sep + '"0"');
    expect(csv).toContain(tIn(locale, "notion.note.unknown"));
    expect(csv).toContain(tIn(locale, "notion.reason.filter"));
    expect(csv).toContain('"\'  =1+1"');
    expect(csv).toContain('"A ""quoted"" view"');
    expect(csv.split("\r\n")).toHaveLength(1 + 6 + 1 + NOTION_DETAILS_MAX + 1 + 1);
  }
});
