import { describe, expect, it } from "vitest";
import { FidelityReader, notionObjectId, ownedSourcePair, linkedSourceId, linkedPlacement, unsupportedLinkedContainer, FIDELITY_NOTION_VERSION } from "../src/notion/fidelity-api.js";
import { viewFixture } from "./notion-view-fixture.js";

const [ordinary, gallery, calendar] = viewFixture.views;
const db = ordinary.parent.database_id;
const ds = ordinary.data_source_id;
const linked = gallery.parent.database_id;
const list = (ids: string[], next: string | null = null) => ({
  object: "list", results: ids.map(id => ({ object: "view", id })), next_cursor: next, has_more: next !== null,
});

describe("Notion fidelity discovery contract", () => {
  it("keeps returned order across paginated view references, retrieving full metadata", async () => {
    const calls: string[] = [];
    const reader = new FidelityReader(async (method, path) => {
      expect(method).toBe("GET");
      calls.push(path);
      if (path.startsWith("/views?")) {
        const query = new URLSearchParams(path.split("?")[1]);
        expect(query.get("database_id")).toBe(linked);
        return query.has("start_cursor") ? list([calendar.id]) : list([gallery.id], "next");
      }
      return path.endsWith(gallery.id) ? gallery : calendar;
    });
    expect(FIDELITY_NOTION_VERSION).toBe("2026-03-11");
    expect(await reader.views({ databaseId: linked })).toEqual([gallery, calendar]);
    expect(calls).toHaveLength(4);
    expect(linkedSourceId(linked, [gallery, calendar])).toBe(notionObjectId(ds));
  });

  it("does not accept partial or cyclic pagination or duplicate IDs", async () => {
    const incomplete = new FidelityReader(async () => ({ ...list([ordinary.id]), request_status: { type: "incomplete" } }));
    await expect(incomplete.views({ databaseId: db })).rejects.toThrow("Incomplete");
    const cycle = new FidelityReader(async (_, path) => path.includes("start_cursor") ? list([gallery.id], "next") : list([ordinary.id], "next"));
    await expect(cycle.views({ databaseId: db })).rejects.toThrow("continuation");
    const duplicate = new FidelityReader(async () => list([ordinary.id, notionObjectId(ordinary.id)!]));
    await expect(duplicate.views({ databaseId: db })).rejects.toThrow("Duplicate");
  });

  it("requires an observed child block and matching container parent and source for linked placement", async () => {
    const host = "40000000-0000-4000-8000-000000000001";
    const parent = { type: "page_id" as const, page_id: host };
    const block = { object: "block", id: linked, type: "child_database", in_trash: false, parent, child_database: { title: "Same name" } };
    const container = { object: "database", id: linked, in_trash: false, parent, data_sources: [] };
    const owner = { object: "database", id: db, in_trash: false, data_sources: [{ id: ds }] };
    const source = { object: "data_source", id: ds, in_trash: false, parent: { type: "database_id", database_id: db }, properties: {} };
    const input = { block, container, owner, source, parent: { type: "page_id" as const, id: host }, views: [gallery, calendar] };
    const reader = new FidelityReader(async (method, path) => {
      expect(method).toBe("GET");
      expect(path).toBe("/blocks/" + host + "/children?page_size=100");
      return { object: "list", results: [block], has_more: false, next_cursor: null };
    });
    expect(await reader.children(host)).toEqual([block]);
    expect(linkedPlacement(input)).toEqual({ containerId: notionObjectId(linked), databaseId: notionObjectId(db), dataSourceId: notionObjectId(ds) });
    expect(linkedPlacement({ ...input, block: { ...block, id: db } })).toBeNull();
    expect(linkedPlacement({ ...input, block: { ...block, type: "unsupported" } })).toBeNull();
    expect(linkedPlacement({ ...input, container: { ...container, parent: { type: "page_id", page_id: db } } })).toBeNull();
    expect(linkedPlacement({ ...input, container: { ...container, data_sources: [{ id: db }] } })).toBeNull();
    expect(linkedPlacement({ ...input, views: [gallery, gallery] })).toBeNull();
    expect(linkedPlacement({ ...input, views: [gallery, { ...calendar, data_source_id: db }] })).toBeNull();
    const otherSource = "30000000-0000-4000-8000-000000000002";
    expect(unsupportedLinkedContainer(input)).toBeNull();
    expect(unsupportedLinkedContainer({ ...input, views: [] })).toBeNull();
    expect(unsupportedLinkedContainer({ ...input, views: [gallery, { ...calendar, data_source_id: otherSource }] })).toBe("unsupported_mixed_source_views");
    const multi = { ...input, container: { ...container, data_sources: [{ id: ds }, { id: otherSource }] } };
    expect(unsupportedLinkedContainer(multi)).toBe("unsupported_multi_source_container");
    expect(unsupportedLinkedContainer({ ...multi, block: { ...block, in_trash: true } })).toBeNull();
    expect(unsupportedLinkedContainer({ ...multi, block: { ...block, parent: { type: "page_id", page_id: db } } })).toBeNull();
    expect(unsupportedLinkedContainer({ ...input, container: { ...container, data_sources: [{ id: ds }, { id: ds }] } })).toBeNull();
    expect(unsupportedLinkedContainer({ ...input, views: [gallery, { ...calendar, data_source_id: null }] })).toBeNull();

  });

  it("does not infer ownership or treat mixed or absent sources as a single one", async () => {
    const reader = new FidelityReader(async (_, path) => path.startsWith("/views?") ? list([gallery.id]) : gallery);
    await expect(reader.views({ databaseId: db })).rejects.toThrow("ownership");
    expect(linkedSourceId(linked, [gallery, { ...calendar, data_source_id: db }])).toBeNull();
    expect(linkedSourceId(linked, [])).toBeNull();
    const database = { object: "database", id: db, in_trash: false, data_sources: [{ id: ds }] };
    const source = { object: "data_source", id: ds, in_trash: false, parent: { type: "database_id", database_id: db }, properties: {} };
    expect(ownedSourcePair(database, source)).toEqual({ databaseId: notionObjectId(db), dataSourceId: notionObjectId(ds) });
    expect(ownedSourcePair({ ...database, data_sources: [...database.data_sources, { id: linked }] }, source)).toBeNull();
    expect(ownedSourcePair(database, { ...source, in_trash: true })).toBeNull();
    expect(ownedSourcePair(database, { ...source, parent: { type: "database_id", database_id: linked } })).toBeNull();
  });
});
