import { describe, expect, it } from "vitest";
import { endOfPage, fitNote, linesOf, type FittedNote, type NoteContext } from "../src/ai-additions.js";
import { fold } from "../src/ai-changes.js";
import { readSentMarkdown } from "../src/markdown-in.js";

/** A day alone, as the chat tells it (isOnlyDay in ai-quick.ts), for the days of these tests. */
const isDay = (text: string) => /^(?:montag|dienstag|monday|tuesday)?[, ]*(?:\d{1,2}\.\d{1,2}\.)?$/.test(text);
const endOf = (page: string) => endOfPage(readSentMarkdown(page), isDay);
/** Adds a note to a page. `made`: what the conversation added there before; `open`: what waits to be added. */
function add(page: string, note: string, more: { message?: string; made?: string[]; open?: string[]; again?: boolean } & Partial<NoteContext> = {}): FittedNote {
  const { message = "", made = [], open = [], ...rest } = more;
  const end = endOf(page);
  return fitNote(note, {
    end,
    message,
    namesPlace: (word) => ["notizen", "aufgaben", "notes"].includes(word),
    isThere: (line) => end.items.has(line) || (made.map(fold).includes(line) && end.lines.has(line)),
    isWaiting: (line) => open.map(fold).includes(line),
    isTwice: () => false,
    ...rest,
  });
}
const text = (...given: Parameters<typeof add>) => add(...given).markdown;

describe("a note takes the form that the page ends in", () => {
  it("as a bullet, a box or a number, one for each line", () => {
    expect(text("Plan\n\n- One", "Two")).toBe("- Two");
    expect(text("- One", "Two\n\nThree\nFour")).toBe("- Two\n- Three\n- Four");
    expect(text("- [ ] One\n- [x] Two", "- Three\n- Four")).toBe("- [ ] Three\n- [ ] Four");
    expect(text("- [ ] One", "Three\n- [x] Four")).toBe("- [ ] Three\n- [x] Four");
    expect(text("3. One\n4. Two", "Three\n- Four")).toBe("5. Three\n6. Four");
    // A box says something that a bullet doesn't, and so does a number.
    expect(text("- One", "- [ ] Two\n1. Three")).toBe("- [ ] Two\n1. Three");
  });

  it("whatever stands between the lists that it was written in, and not where the page goes on after its list", () => {
    // Each note that was added is a list of its own; a link to a subpage and an empty line end none.
    const page = readSentMarkdown("- One");
    page.content!.push(...readSentMarkdown("- Two").content!, { type: "paragraph", content: [{ type: "pageLink", attrs: { pageId: "p1", title: "Below" } }] }, { type: "paragraph" });
    const end = endOfPage(page, isDay);
    expect([end.list, [...end.items]]).toEqual(["bullet", ["one", "two"]]);
    expect(text("- One\n\nAnd that is all.", "Two")).toBe("Two");
    expect(text("", "Two")).toBe("Two");
  });

  it("with what stands below it, and with a line that leads to the items after it", () => {
    expect(text("- One", "Room 4:\n- Towels\n- Soap\n\nSalt")).toBe("- Room 4:\n  - Towels\n  - Soap\n- Salt");
    expect(text("- [ ] One", "- Room 4\n  - Towels")).toBe("- [ ] Room 4\n  - Towels");
    // Read as a page is, it is one list.
    expect(readSentMarkdown(text("- One", "Room 4:\n- Towels\n- Soap")).content).toHaveLength(1);
  });

  it("without a heading that nobody asked for", () => {
    const message = "Übertrage alle Aufgaben in die Notizen";
    expect(text("- One", "## Aus den Aufgaben übernommen (31.12.)\n- Zwei\n\nDrei", { message })).toBe("- Zwei\n- Drei");
    expect(text("- One", "# Zwei", { message: "Notiere zwei" })).toBe("- Zwei");
    for (const asked of ["Notiere Zwei mit der Überschrift Neues", "Add two under a heading of its own", "Ajoute deux avec un titre", "Añade dos con un título", "Aggiungi due con un titolo", "Bir başlıkla iki ekle", "أضف اثنين مع عنوان"])
      expect(text("- One", "## Neues\n- Zwei", { message: asked }), asked).toBe("## Neues\n- Zwei");
    // A page that is kept by headings takes them.
    expect(text("## Montag\n- One", "## Dienstag\n- Zwei")).toBe("## Dienstag\n- Zwei");
    // Where the page ends in no list, nothing says what form it has.
    expect(text("Just a text.", "## Neues\n- Zwei")).toBe("## Neues\n- Zwei");
  });

  it("but loses nothing that was said: what the lines are about stays above them", () => {
    expect(text("- One", "## Zimmer 4\n- Handtücher\n- Seife", { message: "In Zimmer vier fehlen Handtücher und Seife" })).toBe("- Zimmer 4:\n  - Handtücher\n  - Seife");
  });

  it("leaves everything else as it was written", () => {
    for (const other of ["```\ncode\n```", "| a | b |\n| - | - |\n| 1 | 2 |", "a | b\n--- | ---\n1 | 2", "> said", "# Plan\n\nText\n\n## Spring\n- Sow", "One\n\n---\n\nTwo", "<details>x</details>", "$$\nx\n$$", "![a](b)"]) expect(text("- One", other), other).toBe(other);
    const long = `A letter ${"that goes on ".repeat(30).trim()}.`;
    expect(text("- One", `${long}\n\nYours`)).toBe(`${long}\n\nYours`);
    for (const asked of ["Add this as a paragraph", "Schreib das als Absatz darunter", "Ajoute-le dans un paragraphe", "Añádelo en un párrafo", "Aggiungilo in un paragrafo", "Bunu paragraf olarak ekle", "أضف ذلك في فقرة"]) expect(text("- One", "Two", { message: asked }), asked).toBe("Two");
    // Not a character of it changes where nothing has to.
    expect(text("- One", "* Two  \n\n* Three")).toBe("* Two  \n\n* Three");
  });
});

describe("a line that stands there already", () => {
  it("is left out, and named, when the list that the page ends in has it", () => {
    expect(add("- Milk\n- Bread", "- bread\n- Cheese")).toEqual({ markdown: "- Cheese", there: ["bread"], waiting: [] });
    expect(add("- Milk", "**Milk**")).toEqual({ markdown: "", there: ["Milk"], waiting: [] });
    // Alike isn't the same.
    expect(add("- Milk", "- Milk 2 l")).toMatchObject({ markdown: "- Milk 2 l", there: [] });
  });

  it("is added again once it was ticked", () => {
    expect(add("- [x] Milk\n- [ ] Bread", "- Milk\n- Bread")).toEqual({ markdown: "- [ ] Milk", there: ["Bread"], waiting: [] });
    expect(text("- [x] Milk", "- Milk", { made: ["Milk"] })).toBe("- [ ] Milk");
  });

  it("is added under another day, and another heading", () => {
    for (const page of ["## Montag\n- Zimmer 4 gereinigt\n\n## Dienstag\n- Zimmer 5 gereinigt", "Montag\n- Zimmer 4 gereinigt\n\nDienstag, 12.1.\n- Zimmer 5 gereinigt", "- Montag:\n- Zimmer 4 gereinigt\n- Dienstag:", "Montag:\n\n- Zimmer 4 gereinigt\n\nDienstag:"])
      expect(add(page, "- Zimmer 4 gereinigt", { made: ["Zimmer 4 gereinigt"] }), page).toMatchObject({ markdown: "- Zimmer 4 gereinigt", there: [] });
    // It brings its own heading, or goes on under the one that stands there.
    expect(text("## Montag\n- Zimmer 4 gereinigt", "## Dienstag\n- Zimmer 4 gereinigt")).toBe("## Dienstag\n- Zimmer 4 gereinigt");
    expect(add("## Montag\n- Zimmer 4 gereinigt", "## Montag\n- Zimmer 4 gereinigt\n- Zimmer 5 gereinigt")).toMatchObject({ markdown: "- Zimmer 5 gereinigt", there: ["Zimmer 4 gereinigt"] });
  });

  it("elsewhere on the page only when the conversation wrote it since the last heading, and it still stands there", () => {
    const page = "Zimmer 4 gereinigt\n\nDas war alles.";
    expect(text(page, "Zimmer 4 gereinigt")).toBe("Zimmer 4 gereinigt");
    expect(text(page, "Zimmer 4 gereinigt", { made: ["Zimmer 4 gereinigt"] })).toBe("");
    expect(text("Das war alles.", "Zimmer 4 gereinigt", { made: ["Zimmer 4 gereinigt"] })).toBe("Zimmer 4 gereinigt");
  });

  it("counts with all that stands below it", () => {
    expect(text("- Room 5\n  - Towels", "- Room 4\n  - Towels")).toBe("- Room 4\n  - Towels");
    expect(text("- Room 4:\n  - Towels", "Room 4:\n- Towels")).toBe("");
    expect(text("- Room 4:\n  - Towels", "Room 4:\n- Towels\n- Soap")).toBe("- Room 4:\n  - Towels\n  - Soap");
  });

  it("or waits for a press, or stands twice in the same text", () => {
    expect(add("- Milk", "- Bread\n- Cheese\n- cheese", { open: ["bread"] })).toEqual({ markdown: "- Cheese", there: [], waiting: ["Bread"] });
  });
});

it("tells the lines of a text apart from its headings", () => {
  expect(linesOf("## List\n- Milk\n  - 2 l\n\n**Bread**")).toEqual(["milk", "2 l", "bread"]);
});
