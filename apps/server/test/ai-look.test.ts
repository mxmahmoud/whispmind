import { describe, expect, it } from "vitest";
import type { ChangeTarget } from "../src/ai-changes.js";
import { answerSources, answerState, answerTargets } from "../src/ai-look.js";

describe("what an answer gathers", () => {
  it("numbers each source once, however often it is given, and a page of the web by its address", () => {
    const sources = answerSources();
    expect(sources.number({ type: "page", id: "a", title: "Pool" })).toBe(1);
    // A section of the help may have the id of a page: it is another source.
    expect(sources.number({ type: "help", id: "a", title: "Sharing" })).toBe(2);
    expect(sources.number({ type: "web", url: "https://www.example.org/pool/?utm_source=mail", title: "Opening hours" })).toBe(3);
    expect(sources.number({ type: "page", id: "a", title: "Pool, renamed since" })).toBe(1);
    // The same page of the web, written another way.
    expect(sources.number({ type: "web", url: "https://example.org/pool", title: "" })).toBe(3);
    expect(sources.number({ type: "web", url: "https://example.org/pool?day=sunday", title: "Sundays" })).toBe(4);
    expect(sources.number({ type: "page", id: "b", title: "" })).toBe(5);
    expect(sources.list()).toEqual([
      { n: 1, type: "page", id: "a", title: "Pool" },
      { n: 2, type: "help", id: "a", title: "Sharing" },
      { n: 3, type: "web", url: "https://www.example.org/pool/?utm_source=mail", title: "Opening hours" },
      { n: 4, type: "web", url: "https://example.org/pool?day=sunday", title: "Sundays" },
      { n: 5, type: "page", id: "b", title: "Untitled" },
    ]);
    expect(sources.of(3)).toMatchObject({ type: "web", title: "Opening hours" });
    for (const none of [0, 6, -1, 1.5]) expect(sources.of(none)).toBeUndefined();
    sources.clear();
    expect(sources.list()).toEqual([]);
    expect(sources.number({ type: "page", id: "b", title: "Bills" })).toBe(1);
  });

  const row = (id: string, ref: string, databaseId = "d"): ChangeTarget => ({ ref, kind: "row", id, title: id, spaceId: "s", current: false, databaseId, cells: "" });
  const page = (id: string, ref: string): ChangeTarget => ({ ref, kind: "page", id, title: id, spaceId: "s", current: false });
  const database = (id: string, ref: string): ChangeTarget => ({ ref, kind: "database", id, title: id, columns: [] });
  const space = (id: string, ref: string): ChangeTarget => ({ ref, kind: "space", id, title: id });

  it("keeps the ref that a place got first, and gives what is found later the next one of its kind", () => {
    const targets = answerTargets();
    expect(targets.add([row("a", "R1"), row("b", "R2"), database("d", "D1"), space("s", "S1"), page("p", "P1")]).map((t) => t.ref)).toEqual(["R1", "R2", "D1", "S1", "P1"]);
    // What is found later was numbered from 1 again: here a ref never comes to mean something else.
    const later = targets.add([row("c", "R1", "e"), row("a", "R2"), database("e", "D1"), space("s", "S1"), { ref: "T1", kind: "template", id: "builtin:plan", title: "Plan", about: "" }]);
    expect(later.map((t) => [t.id, t.ref])).toEqual([["c", "R3"], ["a", "R1"], ["e", "D2"], ["s", "S1"], ["builtin:plan", "T1"]]);
    expect(Object.fromEntries(targets.refs())).toEqual({ a: "R1", b: "R2", d: "D1", s: "S1", p: "P1", c: "R3", e: "D2", "builtin:plan": "T1" });
    expect(targets.of(" r3 ")).toMatchObject({ id: "c", databaseId: "e" });
    expect(targets.of("R9")).toBeUndefined();
    // What was handed in stays as it was.
    expect(targets.add([row("c", "R7", "e")])[0]).toMatchObject({ id: "c", ref: "R3" });
  });

  it("lets a change name only what the model was told of", () => {
    const targets = answerTargets();
    const found = targets.add([row("a", "R1"), row("b", "R2"), database("d", "D1"), database("e", "D2")]);
    expect(targets.usable()).toEqual([]);
    targets.tell([found[0]!, { id: "d" }, { id: "never found" }]);
    expect(targets.usable().map((t) => t.ref)).toEqual(["R1", "D1"]);
    expect(targets.untold().map((t) => t.ref)).toEqual(["R2", "D2"]);
    // Found again, it is still told of; and what found no room keeps its ref for when there is.
    targets.add([row("a", "R1"), database("e", "D1")]);
    targets.tell([{ id: "e" }]);
    expect(targets.usable().map((t) => t.ref)).toEqual(["R1", "D1", "D2"]);
    targets.clear();
    expect([targets.usable(), targets.untold(), [...targets.refs()]]).toEqual([[], [], []]);
    expect(targets.add([row("b", "R1")])[0]!.ref).toBe("R1");
  });

  it("starts with nothing, and each answer has its own", () => {
    const one = answerState();
    const other = answerState();
    one.given.outside = true;
    one.given.others.add("space");
    one.read = "page";
    one.sources.number({ type: "page", id: "a", title: "Pool" });
    one.targets.add([row("a", "R1")]);
    expect([other.given.outside, [...other.given.others], other.read, other.sources.list(), other.targets.untold()]).toEqual([false, [], null, [], []]);
  });
});
