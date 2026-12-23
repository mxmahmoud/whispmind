import { describe, expect, it } from "vitest";
import type { DatabaseProperty, DatabaseRow } from "@whispmind/shared";
import { keepShown, searchPhase, searchView } from "../src/database/viewSearch";

// Which rows the search box of a view shows, and when it can tell.

const properties = [
  { id: "p_title", name: "Name", type: "title", config: {}, position: 0 },
  { id: "p_note", name: "Note", type: "text", config: {}, position: 1 },
] as DatabaseProperty[];
const row = (id: string, title: string, createdBy: string | null = "u2", note: string | null = null) => ({ id, title, values: { p_note: note }, createdBy }) as unknown as DatabaseRow;
const ids = (rows: DatabaseRow[]) => rows.map((r) => r.id);

const rows = [row("r3", "Garden plan"), row("r1", "Boat"), row("r2", "Shed", "u2", "beside the garden")];
const all = new Set(["r1", "r2", "r3"]);

describe("the rows a search shows", () => {
  it("returns the matches in the view's order and counts them", () => {
    const { rows: shown, matches } = searchView(rows, properties, "garden", all, "u1");
    expect(ids(shown)).toEqual(["r3", "r2"]);
    expect(matches).toBe(2);
  });

  it("keeps a row this person added after the search had every row, though it does not match", () => {
    const { rows: shown } = searchView([...rows, row("r4", "", "u1")], properties, "garden", all, "u1");
    expect(ids(shown)).toEqual(["r3", "r2", "r4"]);
  });

  it("does not keep a row someone else added meanwhile", () => {
    const { rows: shown } = searchView([...rows, row("r4", "", "u2"), row("r5", "", null), row("r6", "Garden gate", "u2")], properties, "garden", all, "u1");
    expect(ids(shown)).toEqual(["r3", "r2", "r6"]);
    // Nobody is signed in: a row without an author is nobody's own.
    expect(ids(searchView([...rows, row("r5", "", null)], properties, "garden", all, null).rows)).toEqual(["r3", "r2"]);
  });

  it("does not keep a row this person had made before the search", () => {
    expect(ids(searchView([...rows, row("r4", "", "u1")], properties, "garden", new Set([...all, "r4"]), "u1").rows)).toEqual(["r3", "r2"]);
  });

  it("keeps nothing extra while the rows are still on their way", () => {
    const { rows: shown } = searchView([...rows, row("r4", "", "u1")], properties, "garden", null, "u1");
    expect(ids(shown)).toEqual(["r3", "r2"]);
  });

  it("counts the matches only, not the rows kept", () => {
    const { rows: shown, matches } = searchView([...rows, row("r4", "", "u1")], properties, "boat", all, "u1");
    expect(ids(shown)).toEqual(["r1", "r4"]);
    expect(matches).toBe(1);
  });
});

describe("how far a search is", () => {
  it("off without words", () => {
    expect(searchPhase(false, false, true)).toBe("off");
    expect(searchPhase(false, true, false)).toBe("off");
  });
  it("loading on a slice", () => {
    expect(searchPhase(true, true, true)).toBe("loading");
  });
  it("offline on a slice without a connection", () => {
    expect(searchPhase(true, true, false)).toBe("offline");
  });
  it("ready when every row is there", () => {
    expect(searchPhase(true, false, true)).toBe("ready");
    expect(searchPhase(true, false, false)).toBe("ready");
  });
});

describe("the selection under a search", () => {
  it("drops the ids that are not shown", () => {
    expect([...keepShown(new Set(["r1", "r2"]), new Set(["r2", "r3"]))]).toEqual(["r2"]);
  });
  it("returns the same set when nothing is dropped", () => {
    const selected = new Set(["r1", "r2"]);
    expect(keepShown(selected, all)).toBe(selected);
  });
});
