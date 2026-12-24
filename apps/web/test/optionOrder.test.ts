import { describe, expect, it } from "vitest";
import type { DatabaseProperty, SelectOption } from "@whispmind/shared";
import { canDropOn, canMove, landsAfter, moveOption, moveOptionTo, optionIds, pinnedFirst, startIndex, withOptionOrder } from "../src/database/optionOrder";

const option = (id: string, group?: SelectOption["group"]): SelectOption => ({ id, name: id, color: "gray", ...(group ? { group } : {}) });
const options = ["a", "b", "c", "d", "e"].map((id) => option(id));
const status = [option("t1", "todo"), option("t2", "todo"), option("p1", "in_progress"), option("d1", "done"), option("d2", "done")];
const ids = (list: SelectOption[]) => list.map((o) => o.id).join(" ");

describe("the chosen options first", () => {
  it("keeps the column's order when nothing is chosen", () => {
    expect(pinnedFirst(options, [])).toBe(options);
  });

  it("lists the chosen ones, then the others, both in the column's order", () => {
    expect(ids(pinnedFirst(options, ["d", "b"]))).toBe("b d a c e");
  });

  it("ignores options that no longer exist", () => {
    expect(ids(pinnedFirst(options, ["gone", "c"]))).toBe("c a b d e");
    expect(ids(pinnedFirst(options, ["gone"]))).toBe("a b c d e");
  });

  it("keeps that order once the list is filtered", () => {
    expect(ids(pinnedFirst(options, ["e"]).filter((o) => o.id !== "b"))).toBe("e a c d");
  });
});

describe("the option a typed text highlights", () => {
  it("is the first one, or the one of exactly that name", () => {
    expect(startIndex(options, undefined)).toBe(0);
    expect(startIndex(options, "c")).toBe(2);
  });

  it("is the first one when the exact one is not listed", () => {
    expect(startIndex(options, "gone")).toBe(0);
    expect(startIndex([], undefined)).toBe(0);
  });
});

describe("an option moved one place", () => {
  it("changes places with the one above or below, and nothing else changes", () => {
    expect(ids(moveOption(options, false, "c", -1))).toBe("a c b d e");
    const down = moveOption(options, false, "c", 1);
    expect(ids(down)).toBe("a b d c e");
    expect(down[3]).toBe(options[2]);
  });

  it("stays where it is at either end, or when it isn't there", () => {
    expect(moveOption(options, false, "a", -1)).toBe(options);
    expect(moveOption(options, false, "e", 1)).toBe(options);
    expect(moveOption(options, false, "gone", 1)).toBe(options);
    expect(canMove(options, false, "a", -1)).toBe(false);
    expect(canMove(options, false, "a", 1)).toBe(true);
    expect(canMove(options, false, "e", 1)).toBe(false);
  });

  it("moves within its category in a status column", () => {
    expect(ids(moveOption(status, true, "t2", -1))).toBe("t2 t1 p1 d1 d2");
    expect(canMove(status, true, "t2", 1)).toBe(false);
    expect(canMove(status, true, "p1", -1)).toBe(false);
    expect(canMove(status, true, "p1", 1)).toBe(false);
    // Also when the options of a category do not follow each other.
    const mixed = [option("t1"), option("d1", "done"), option("t2", "todo")];
    expect(ids(moveOption(mixed, true, "t1", 1))).toBe("t2 d1 t1");
  });
});

describe("an option dropped on another one", () => {
  it("takes its place: after it when it comes from above, before it when it comes from below", () => {
    expect(ids(moveOptionTo(options, "b", "d"))).toBe("a c d b e");
    expect(landsAfter(options, "b", "d")).toBe(true);
    expect(ids(moveOptionTo(options, "d", "b"))).toBe("a d b c e");
    expect(landsAfter(options, "d", "b")).toBe(false);
  });

  it("stays where it is on itself, or on one that isn't there", () => {
    expect(moveOptionTo(options, "b", "b")).toBe(options);
    expect(moveOptionTo(options, "b", "gone")).toBe(options);
    expect(moveOptionTo(options, "gone", "b")).toBe(options);
    expect(canDropOn(options, false, "b", "b")).toBe(false);
    expect(canDropOn(options, false, "gone", "b")).toBe(false);
    expect(canDropOn(options, false, "b", "gone")).toBe(false);
    expect(canDropOn(options, false, "b", "d")).toBe(true);
  });

  it("never changes its category", () => {
    expect(canDropOn(status, true, "t1", "t2")).toBe(true);
    expect(canDropOn(status, true, "t1", "d1")).toBe(false);
    // One without a category counts as "to do".
    expect(canDropOn([option("x"), option("t1", "todo")], true, "x", "t1")).toBe(true);
    const moved = moveOptionTo(status, "t1", "d1");
    expect(moved.find((o) => o.id === "t1")!.group).toBe("todo");
  });

  it("stays among the chosen options, or among the others, where a menu lists the chosen ones first", () => {
    const pinned = ["b", "d"];
    expect(canDropOn(options, false, "b", "d", pinned)).toBe(true);
    expect(canDropOn(options, false, "a", "e", pinned)).toBe(true);
    expect(canDropOn(options, false, "b", "a", pinned)).toBe(false);
    expect(canDropOn(options, false, "a", "b", pinned)).toBe(false);
    expect(canDropOn(options, false, "a", "b", [])).toBe(true);
  });
});

describe("the columns with one column's options in another order", () => {
  const properties = [
    { id: "p1", name: "Stage", type: "status", config: { options: status, pageVisibility: "hide" } },
    { id: "p2", name: "Note", type: "text", config: {} },
  ] as unknown as DatabaseProperty[];

  it("are as the server will have them: every option kept, a status by category", () => {
    const next = withOptionOrder(properties, "p1", ["d2", "t2", "gone"]);
    expect(optionIds(next, "p1")).toEqual(["t2", "t1", "p1", "d2", "d1"]);
    expect(next[0]!.config.pageVisibility).toBe("hide");
    expect(next[1]).toBe(properties[1]);
  });

  it("have no ids to give for a column that isn't there", () => {
    expect(optionIds(properties, "gone")).toEqual([]);
    expect(optionIds(undefined, "p1")).toEqual([]);
    expect(optionIds(properties, "p2")).toEqual([]);
  });
});
