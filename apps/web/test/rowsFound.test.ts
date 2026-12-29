import { afterEach, describe, expect, it } from "vitest";
import { LOCALES, OPTION_NAME_MAX, OPTIONS_MAX, setLocaleResolver, type DatabaseProperty, type PropertyType } from "@whispmind/shared";
import { optionsFrom } from "../src/database/choiceNames";
import { dateLookedAt, freeName, goesByPages, helpfulFor, kindColumns, kindsLookedFor, mostOf, nameToAdd, opinionConfig, opinionMarks, ownColumns, pickedRate, ratingColumn, toggledKind, withChoice, withEach, withRate, type RowsSettings } from "../src/routines/rowsFound";

// What is told of the rows a routine adds: which columns fit, what is picked by itself, and the bounds.

const column = (name: string, type: PropertyType, config: DatabaseProperty["config"] = {}): DatabaseProperty => ({ id: name.toLowerCase(), name, type, config, position: 0 });
const options = (n: number) => ({ options: Array.from({ length: n }, (_, i) => ({ id: `o${i}`, name: `Kind ${i}`, color: "blue" as const })) });
const rows = (...values: Record<string, unknown>[]) => values.map((one) => ({ values: one })) as never;
const settings = (over: Partial<RowsSettings> = {}): RowsSettings => ({ databaseId: "ideas", max: 5, values: {}, ...over });

describe("kinds", () => {
  const [few, many] = [column("Few", "select", options(3)), column("Many", "multi_select", options(14))];

  it("are the choices of a select or a multi-select that has some", () => {
    expect(kindColumns([column("Name", "title"), few, many, column("Empty", "select"), column("State", "status", options(3))]).map((c) => c.id)).toEqual(["few", "many"]);
  });

  it("are all of a column, or those chosen that are still there, and ten at most", () => {
    expect(kindsLookedFor(few, { propertyId: "few" })).toEqual(["o0", "o1", "o2"]);
    expect(kindsLookedFor(few, { propertyId: "few", optionIds: ["o2", "gone"] })).toEqual(["o2"]);
    expect(kindsLookedFor(many, { propertyId: "many" })).toHaveLength(10);
    expect(kindsLookedFor(undefined, { propertyId: "gone" })).toEqual([]);
  });

  it("leave room for 30 rows in all, and lower what was chosen", () => {
    const columns = [few, many];
    expect(mostOf(columns, {})).toBe(10);
    expect(mostOf(columns, { each: { propertyId: "few" } })).toBe(10);
    expect(mostOf(columns, { each: { propertyId: "many" } })).toBe(3);
    const each = withEach(settings({ max: 8, values: { many: "x", few: "y" } }), { propertyId: "many" }, columns);
    expect(each).toEqual({ databaseId: "ideas", max: 3, values: { few: "y" }, each: { propertyId: "many" } });
    expect(withEach(each, undefined, columns)).toEqual({ databaseId: "ideas", max: 3, values: { few: "y" } });
  });

  it("are ticked one by one: all of them is all there are, and none is no choice", () => {
    const one = toggledKind(few, { propertyId: "few" }, "o1", false);
    expect(one).toEqual({ propertyId: "few", optionIds: ["o0", "o2"] });
    expect(toggledKind(few, one, "o1", true)).toEqual({ propertyId: "few" });
    const last = { propertyId: "few", optionIds: ["o0"] };
    expect(toggledKind(few, last, "o0", false)).toBe(last);
    // More than a run looks for: the first ten, and another one only in the place of one of them.
    const all = { propertyId: "many" };
    expect(toggledKind(many, all, "o12", true)).toBe(all);
    const nine = toggledKind(many, all, "o0", false);
    expect(nine.optionIds).toHaveLength(9);
    expect(toggledKind(many, nine, "o12", true).optionIds).toEqual(["o1", "o2", "o3", "o4", "o5", "o6", "o7", "o8", "o9", "o12"]);
  });
});

describe("which rows are kept", () => {
  const [day, over, link] = [column("Day", "date"), column("Over", "date"), column("Link", "url")];

  it("is chosen or left out, and never written as nothing", () => {
    const chosen = withChoice(withChoice(settings(), "within", 28), "oneStory", true);
    expect(chosen).toStrictEqual({ ...settings(), within: 28, oneStory: true });
    expect(withChoice(withChoice(chosen, "within", undefined), "oneStory", undefined)).toStrictEqual(settings());
  });

  it("goes by the date after which an entry is over, else the first one the AI fills in", () => {
    const id = (over_: Partial<RowsSettings>, columns = [column("Name", "title"), day, over, link]) => dateLookedAt(columns, settings(over_))?.id;
    expect(id({})).toBe(day.id);
    expect(id({ rate: { propertyId: "r", overId: over.id } })).toBe(over.id);
    // One with a value of the person's own is none of those.
    expect(id({ values: { [day.id]: "{{today}}" } })).toBe(over.id);
    expect(id({ values: { [over.id]: "{{today}}" }, rate: { propertyId: "r", overId: over.id } })).toBe(day.id);
    expect(id({}, [link])).toBeUndefined();
  });

  it("asks about one story on several websites only where each page is an entry otherwise", () => {
    expect(goesByPages([link], settings())).toBe(true);
    expect(goesByPages([day], settings())).toBe(false);
    expect(goesByPages([link], settings({ each: { propertyId: "few" } }))).toBe(false);
    expect(goesByPages([link], settings({ rate: { propertyId: "r" } }))).toBe(false);
  });
});

describe("the rating", () => {
  it("goes to a number column called like one, in any language, and to no other by itself", () => {
    for (const name of ["Rating", "Bewertung", "Note", "Valoración", "valutazione", "Score", " Puntuación "])
      expect([name, ratingColumn([column("Seats", "number"), column(name, "number")], rows({ seats: 3 }))?.name]).toEqual([name, name]);
    for (const all of [rows(), rows({ seats: 3 })]) expect(ratingColumn([column("Seats", "number"), column("Duration (min)", "number"), column("Rating", "text")], all)).toBeUndefined();
  });

  it("leaves alone a column of that name with a scale of somebody's own, and adds one with another name", () => {
    const columns = [column("Name", "title"), column("Rating", "number")];
    expect(ratingColumn(columns, rows({ rating: 4 }, { rating: 5 }, {}))).toBeUndefined();
    expect(ratingColumn(columns, rows({ rating: 4 }, { rating: 85 }))?.id).toBe("rating");
    expect(ratingColumn(columns, rows({ rating: null }, { rating: 0 }))?.id).toBe("rating");
    expect(pickedRate(columns, rows({ rating: 4 }))).toEqual({ propertyId: "" });
    expect(helpfulFor(columns, [], rows({ rating: 4 })).columns.map((c) => c.key)).toContain("rating");
    expect([nameToAdd("rating", columns), nameToAdd("rating", []), nameToAdd("why", columns)]).toEqual(["Rating (0–100)", "Rating", "Why"]);
    // Which is known as the one for it from then on.
    const both = [...columns, column("Rating (0–100)", "number")];
    expect(ratingColumn(both, rows({ rating: 4 }))?.name).toBe("Rating (0–100)");
  });

  it("picks the reason by its name and the first date, and leaves out what isn't there", () => {
    const columns = [column("Name", "title"), column("Notes", "text"), column("Warum", "text"), column("Rating", "number"), column("Start", "date"), column("End", "date")];
    expect(pickedRate(columns, [])).toEqual({ propertyId: "rating", reasonId: "warum", overId: "start" });
    expect(pickedRate([column("Name", "title")], [])).toEqual({ propertyId: "" });
  });

  it("is written without empty parts, and takes the columns it fills in from the fixed values", () => {
    const on = withRate(settings({ values: { rating: "5", why: "x", notes: "y" } }), { propertyId: "rating", reasonId: "why", viewId: undefined });
    expect(on).toStrictEqual({ databaseId: "ideas", max: 5, values: { notes: "y" }, rate: { propertyId: "rating", reasonId: "why" } });
    expect([...ownColumns({ ...on, each: { propertyId: "kind" } })]).toEqual(["kind", "rating", "why"]);
    expect(withRate(on, undefined)).toStrictEqual({ databaseId: "ideas", max: 5, values: { notes: "y" } });
  });
});

describe("columns that help", () => {
  it("are those the database lacks, by type and by name", () => {
    const bare = helpfulFor([column("Name", "title")], [], []);
    expect(bare).toEqual({
      columns: [
        { key: "what", type: "text", config: {} },
        { key: "date", type: "date", config: {} },
        { key: "price", type: "currency", config: { currency: "EUR" } },
        { key: "link", type: "url", config: {} },
        { key: "added", type: "created_time", config: {} },
        { key: "rating", type: "number", config: {} },
        { key: "why", type: "text", config: {} },
        { key: "opinion", type: "select", config: opinionConfig() },
      ],
      view: true,
    });
    const columns = [column("Name", "title"), column("En bref", "text"), column("Quand", "date"), column("Cost", "currency", { currency: "CHF" }), column("Page", "url"), column("Made", "created_time"), column("Note", "number"), column("Raison", "text"), column("Avis", "select", options(2))];
    expect(helpfulFor(columns, [{ config: {} }], [])).toEqual({ columns: [], view: true });
    expect(helpfulFor(columns, [{ config: { sorts: [{ propertyId: "note", direction: "desc" }] } }], [])).toEqual({ columns: [], view: false });
    // The columns of a rating that was set up otherwise count, whatever they are called.
    expect(helpfulFor([column("Name", "title"), column("Seats", "number"), column("Memo", "text")], [], rows({ seats: 1 }), { propertyId: "seats", reasonId: "memo" }).columns.map((c) => c.key)).toEqual(["what", "date", "price", "link", "added", "opinion"]);
  });

  it("add a text for what a thing is, unless a text column other than the reason and the place is there", () => {
    const keys = (columns: DatabaseProperty[], rate?: Parameters<typeof helpfulFor>[3]) => helpfulFor(columns, [], [], rate).columns.map((c) => c.key);
    // The rating reads the first such text of an entry: the reason and the place are no word on what it is.
    for (const name of ["Why", "Warum", "Place", "Veranstaltungsort", "Où ?", "Luogo"]) expect([name, keys([column("Name", "title"), column(name, "text")])[0]]).toEqual([name, "what"]);
    expect(keys([column("Name", "title"), column("Memo", "text")], { propertyId: "", reasonId: "memo" })[0]).toBe("what");
    for (const name of ["Notes", "Description", "Was es ist", "Memo"]) expect([name, keys([column("Name", "title"), column("Place", "text"), column(name, "text")])]).toEqual([name, expect.not.arrayContaining(["what"])]);
    // Before the reason, so that it is an entry's first text also where no reason was chosen.
    expect(keys([column("Name", "title")]).indexOf("what")).toBeLessThan(keys([column("Name", "title")]).indexOf("why"));
    expect(nameToAdd("what", [])).toBe("What it is");
  });
});

describe("the column for one's opinion", () => {
  afterEach(() => setLocaleResolver(() => "en"));

  it.each(LOCALES)("is known by its names whatever the language it was added in (%s)", (locale) => {
    setLocaleResolver(() => locale);
    const made = column(nameToAdd("opinion", []), "select", opinionConfig());
    setLocaleResolver(() => "en");
    const marks = { propertyId: made.id, liked: ["good"], disliked: ["not_for_me"] };
    expect(opinionMarks([column("Kind", "select", options(2)), made])).toEqual(marks);
    expect(pickedRate([made], [])).toEqual({ propertyId: "", marks });
    expect(helpfulFor([made], [], []).columns.map((c) => c.key)).not.toContain("opinion");
    // It is no kind of entry.
    expect(kindColumns([made])).toEqual([]);
    // Unless a routine looks for its choices already: the list goes on naming it.
    expect(kindColumns([made], made.id)).toEqual([made]);
  });

  it("is no other column of that name: one with kinds of entries stays one to look for", () => {
    const own = column("Opinion", "select", options(3));
    expect(kindColumns([own])).toEqual([own]);
  });

  it("is not added beside another one that says it, and is left to choose when its choices have other names", () => {
    const own = column("Opinion", "select", options(2));
    expect(opinionMarks([own])).toBeUndefined();
    expect(helpfulFor([own], [], []).columns.map((c) => c.key)).not.toContain("opinion");
    const marks = { propertyId: "kind", liked: ["o1"], disliked: [] };
    expect(helpfulFor([column("Kind", "select", options(2))], [], [], { propertyId: "", marks }).columns.map((c) => c.key)).not.toContain("opinion");
  });

  it("gets another name when one of its name holds something else", () => {
    const columns = [column("opinion", "text"), column("Opinion 2", "text")];
    expect(helpfulFor(columns, [], []).columns.map((c) => c.key)).toContain("opinion");
    expect(nameToAdd("opinion", columns)).toBe("Opinion 3");
    expect([freeName("Kind", columns), freeName("OPINION", columns)]).toEqual(["Kind", "OPINION 3"]);
    // And is known under that name too.
    expect(opinionMarks([...columns, column("Opinion 3", "select", opinionConfig())])?.propertyId).toBe("opinion 3");
  });
});

describe("the choices typed for a new column", () => {
  it("are divided by commas and lines, each once and without empty ones", () => {
    const made = optionsFrom(" Music, Food,\nTheatre\n\n, food ,Boat trips");
    expect(made.map((o) => o.name)).toEqual(["Music", "Food", "Theatre", "Boat trips"]);
    expect(new Set(made.map((o) => o.id)).size).toBe(4);
    expect(new Set(made.map((o) => o.color)).size).toBe(4);
    expect(optionsFrom(" ,\n ")).toEqual([]);
  });

  it("are as long and as many as a column takes", () => {
    expect(optionsFrom("x".repeat(OPTION_NAME_MAX + 5))[0]!.name).toHaveLength(OPTION_NAME_MAX);
    expect(optionsFrom(Array.from({ length: OPTIONS_MAX + 5 }, (_, i) => `n${i}`).join(","))).toHaveLength(OPTIONS_MAX);
  });
});
