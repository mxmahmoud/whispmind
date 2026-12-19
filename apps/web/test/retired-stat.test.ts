import { beforeAll, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { EditorState } from "@tiptap/pm/state";
import type { Node, Schema } from "@tiptap/pm/model";
import { yXmlFragmentToProseMirrorRootNode } from "@tiptap/y-tiptap";
import { metricCalc, statTileValue, type DatabaseData, type DatabaseProperty, type DatabaseRow, type StatFormat, type StatMeasure } from "@whispmind/shared";
import { aggregateShown, isStatMeasure, shownCalc, shownText, statAsMetric, statText, statTileToValueBlock } from "../src/editor/widgets/statValue";

// The editor's blocks without their views, which these tests have no page to draw in.
vi.mock("../src/editor/PageLinkView", () => ({ PageLinkView: () => null }));
vi.mock("../src/database/DatabaseBlockView", () => ({ DatabaseBlockView: () => null }));
vi.mock("../src/database/CalendarBlockView", () => ({ CalendarBlockView: () => null }));
vi.mock("../src/editor/DateMentionView", () => ({ DateMentionView: () => null }));
vi.mock("../src/editor/ButtonBlockView", () => ({ ButtonBlockView: () => null }));
vi.mock("../src/editor/DrawingBlockView", () => ({ DrawingBlockView: () => null }));
vi.mock("../src/editor/VideoBlockView", () => ({ VideoBlockView: () => null }));
vi.mock("../src/editor/AudioBlockView", () => ({ AudioBlockView: () => null, AudioPlayer: () => null }));
vi.mock("../src/pdf/PdfBlockView", () => ({ FileBlockView: () => null }));
vi.mock("../src/editor/TableOfContentsView", () => ({ TableOfContentsView: () => null }));
vi.mock("../src/editor/HomeWidgets", () => ({ DatabaseRowsView: () => null, FavoritesListView: () => null, RecentPagesView: () => null, UpcomingEventsView: () => null }));
vi.mock("../src/tasks/TasksWidget", () => ({ TasksListView: () => null }));
vi.mock("../src/editor/widgets/Chart", () => ({ ChartView: () => null }));
vi.mock("../src/editor/widgets/Metric", () => ({ MetricView: () => null }));
vi.mock("../src/editor/widgets/Time", () => ({ ClockView: () => null, CountdownView: () => null, PomodoroView: () => null, ProgressView: () => null }));
vi.mock("../src/editor/widgets/Extra", () => ({ CarouselView: () => null, HabitView: () => null, QuoteView: () => null, WeatherView: () => null }));
vi.mock("../src/lib/reminders", () => ({ formatMentionDate: () => "" }));

let schema: Schema;
beforeAll(async () => {
  const { WIDGETS } = await import("../src/editor/nodes");
  const { BlockAttributes } = await import("../src/editor/blockAttrs");
  schema = getSchema([StarterKit, BlockAttributes, ...WIDGETS]);
});

const prop = (id: string, type: DatabaseProperty["type"], config: DatabaseProperty["config"] = {}): DatabaseProperty => ({ id, name: id, type, config, position: 0 });
const properties = [prop("hours", "number"), prop("price", "currency", { currency: "EUR", decimals: 2 }), prop("done", "checkbox")];
const row = (id: string, values: Record<string, unknown>) => ({ id, title: id, values }) as unknown as DatabaseRow;
const rows = [
  row("1", { hours: 4, price: 12.5, done: true }),
  row("2", { hours: 6, price: 7, done: false }),
  row("3", { hours: null, price: 100, done: true }),
];
const data = { title: "Synthetic tasks", properties, rows, rollupTargets: {}, people: {} } as unknown as DatabaseData;

/** Stat tiles as pages of earlier versions hold them. */
const tiles: Record<string, unknown>[] = [
  { databaseId: "d1", viewId: null, calc: "count_all", propertyId: null, ratio: null, label: "", format: "auto" },
  { databaseId: "d1", viewId: "v1", calc: "sum", propertyId: "hours", ratio: { calc: "count_all", propertyId: null }, label: "Hours per task", format: "number" },
  { databaseId: "d1", viewId: null, calc: "sum", propertyId: "price", ratio: null, label: "Spent", format: "auto" },
  { databaseId: "d1", viewId: null, calc: "checked", propertyId: "done", ratio: { calc: "count_all", propertyId: null }, label: "", format: "percent" },
  { databaseId: "d1", viewId: null, calc: "percent_checked", propertyId: "done", ratio: null, label: "Done", format: "auto" },
  { databaseId: "d1", viewId: null, calc: "percent_checked", propertyId: "done", ratio: null, label: "Done, as a number", format: "number" },
  // Settings a tile could not use: it counted rows, without a divisor, in the property's format.
  { databaseId: "d1", calc: "latest", propertyId: 7, ratio: { calc: "median" }, format: "currency" },
];

/** What the stat tile showed. */
const tileText = (tile: Record<string, unknown>, subset: DatabaseRow[]) => {
  const measure: StatMeasure = isStatMeasure({ calc: tile.calc, propertyId: tile.propertyId ?? null }) ? { calc: tile.calc as StatMeasure["calc"], propertyId: (tile.propertyId as string | null) ?? null } : { calc: "count_all", propertyId: null };
  const format = (["auto", "number", "percent"].includes(tile.format as string) ? tile.format : "auto") as StatFormat;
  return statText(statTileValue(data, subset, measure, isStatMeasure(tile.ratio) ? tile.ratio : null), format, data, measure.propertyId);
};
/** What the Value block draws for some settings (its number in its format, as the block does), which must read as its text. */
const valueText = (a: Record<string, unknown>, subset: DatabaseRow[]) => {
  const property = (a.property as string | null) ?? null;
  const fn = a.fn as StatMeasure["calc"];
  const shown = aggregateShown(data, subset, { property, fn, ratio: (a.ratio as StatMeasure | null) ?? null, format: a.format as StatFormat }) ??
    shownCalc(metricCalc(data, subset, property, property ? fn : "count_all"), properties.find((p) => p.id === property) ?? null, data);
  expect(shownText(shown), `${JSON.stringify(a)}: drawn and text differ`).toBe(shown.text);
  return shownText(shown);
};

/** A page as the server stores it: Yjs elements whose attributes are the blocks' settings. */
function storedPage(tile: Record<string, unknown>, blockId: string | null): Node {
  const doc = new Y.Doc();
  const fragment = doc.getXmlFragment("default");
  const paragraph = (text: string) => {
    const p = new Y.XmlElement("paragraph");
    p.insert(0, [new Y.XmlText(text)]);
    return p;
  };
  const stat = new Y.XmlElement("stat");
  fragment.insert(0, [paragraph("Before"), stat, paragraph("After")]);
  for (const [key, value] of Object.entries({ ...tile, ...(blockId ? { blockId } : {}) })) if (value !== null && value !== undefined) stat.setAttribute(key, value as string);
  return yXmlFragmentToProseMirrorRootNode(fragment, schema);
}

describe("a stat tile of an earlier version", () => {
  it("stays in the page, with its settings, next to the blocks around it", () => {
    const page = storedPage(tiles[1]!, "tile-1");
    expect(page.childCount).toBe(3);
    expect(page.textContent).toBe("BeforeAfter");
    expect(page.child(1).type.name).toBe("stat");
    expect(page.child(1).attrs).toMatchObject({ ...tiles[1], blockId: "tile-1" });
  });

  it("shows the figure the tile showed, read as a Value block", () => {
    for (const tile of tiles) {
      const stored = storedPage(tile, null).child(1).attrs;
      for (const subset of [rows, rows.slice(0, 1), []]) {
        expect(valueText(statAsMetric(stored), subset), JSON.stringify(tile)).toBe(tileText(tile, subset));
      }
    }
    expect(statAsMetric(tiles[1]!)).toMatchObject({ mode: "aggregate", databaseId: "d1", viewId: "v1", rowId: null, property: "hours", fn: "sum", label: "Hours per task", format: "number", dateProp: null, rules: [] });
  });

  it("becomes a Value block with the same settings when it is edited, keeping its block id", () => {
    for (const [i, tile] of tiles.entries()) {
      const state = EditorState.create({ schema, doc: storedPage(tile, i % 2 ? `tile-${i}` : null) });
      const made = statTileToValueBlock(state, state.doc.child(0).nodeSize, i === 2 ? { size: "l" } : {}, () => "made-id")!;
      const after = state.apply(made.tr).doc;
      expect(after.childCount).toBe(3);
      const block = after.child(1);
      expect(block.type.name).toBe("metric");
      expect(block.attrs.blockId).toBe(i % 2 ? `tile-${i}` : "made-id");
      expect(made.blockId).toBe(block.attrs.blockId);
      expect(block.attrs).toMatchObject({ ...statAsMetric(tile), ...(i === 2 ? { size: "l" } : {}) });
      expect(valueText(block.attrs, rows), JSON.stringify(tile)).toBe(tileText(tile, rows));
    }
    // Only a stat tile is turned into one.
    const state = EditorState.create({ schema, doc: storedPage(tiles[0]!, null) });
    expect(statTileToValueBlock(state, 0, {}, () => "x")).toBeNull();
  });
});
