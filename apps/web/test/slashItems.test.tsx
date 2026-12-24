import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CATALOGUES, LOCALES, setLocaleResolver, t, type MessageKey } from "@whispmind/shared";

// What the "/" menu finds. The names of its blocks are English in every language.

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { slashItems, type CommandContext } from "../src/editor/commands";

const context: CommandContext = { pageId: "p1", workspaceId: "w1", onPageCreated: () => {}, linkablePages: () => [], plugins: [], userId: null, people: () => [] };
const find = (query: string, omit?: ReadonlySet<string>) => slashItems(context, omit)({ query }).map((i) => i.title);

/** The blocks that the app calls by a name of its own elsewhere. */
const NAMED: [title: string, name: MessageKey][] = [
  ["Database", "common.database"],
  ["Linked view", "linkedView.name"],
  ["Synced block", "synced.name"],
  ["Table of contents", "toc.title"],
  ["Database rows", "widget.rows"],
];

describe('the "/" menu', () => {
  beforeEach(() => setLocaleResolver(() => "de"));
  afterEach(() => setLocaleResolver(() => "en"));

  it("finds the block that makes a database under its German name", () => {
    const names = find("datenbank");
    expect(names).toContain("Database");
    // And the others that have to do with one, as before.
    expect(names).toContain("Linked view");
    expect(names).toContain("Calendar");
  });

  it.each([
    ["verknüpfte", "Linked view"],
    ["Verknupfte Ansicht", "Linked view"],
    ["synchronisierter", "Synced block"],
    ["inhaltsverzeichnis", "Table of contents"],
    ["datenbankzeilen", "Database rows"],
  ])("finds /%s", (query, title) => {
    expect(find(query)).toEqual([title]);
  });

  it("finds each of them under the app's own name for it, in every language", () => {
    for (const locale of LOCALES) {
      setLocaleResolver(() => locale);
      for (const [title, name] of NAMED) expect(find(CATALOGUES[locale][name] as string), `${locale} ${title}`).toContain(title);
    }
  });

  it("goes on finding them in English, and shows the same names", () => {
    for (const [title] of NAMED) expect(find(title)).toContain(title);
    expect(slashItems(context)({ query: "database" }).find((i) => i.title === "Database")!.hint).toBe(t("command.database"));
  });

  it("leaves out what a synced block can't hold, whatever it is searched by", () => {
    const omit = new Set(["Synced block", "Database"]);
    expect(find("synchronisierter", omit)).toEqual([]);
    expect(find("datenbank", omit)).not.toContain("Database");
    expect(find("datenbank", omit)).toContain("Linked view");
  });
});
