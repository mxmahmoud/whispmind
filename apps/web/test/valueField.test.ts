import { describe, expect, it, vi } from "vitest";
import { undo } from "@tiptap/pm/history";
import { baseKeymap, splitBlock } from "@tiptap/pm/commands";
import { TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { atOf, closeAt, createState, docOf, insertText, openOf, OUTSIDE, pasteText, replaceAll, selectedValue, setOpen, textOf, type FieldHost } from "../src/buttons/valueDoc";
import { asOffers, search } from "../src/buttons/values";

// The field whose values stand as names, by its state alone: what is typed, pasted, deleted and undone in it. No page is needed.

const offers = asOffers(["today", "now", "page.title"]);
const host = (more: Partial<FieldHost> = {}): FieldHost => ({ finds: (words) => search(offers, words).length > 0, ...more });

/** A field with the cursor at its end, and what a person does in it. */
function field(text = "", { multiline = false, ...more }: Partial<FieldHost> & { multiline?: boolean } = {}) {
  let state: EditorState = createState(text, multiline, host(more));
  const seen: Transaction[] = [];
  const act = (tr: Transaction) => {
    const { state: next, transactions } = state.applyTransaction(tr);
    state = next;
    seen.push(...transactions);
  };
  const at = (from: number, to = from) => act(state.tr.setSelection(TextSelection.create(state.doc, from, to)));
  at(state.doc.content.size - 1);
  return {
    act,
    at,
    seen,
    state: () => state,
    text: () => textOf(state.doc.content),
    values: () => {
      const all: string[] = [];
      state.doc.descendants((node) => void (node.type.name === "value" && all.push(node.attrs.raw as string)));
      return all;
    },
    type: (words: string) => [...words].forEach((letter) => act(letter === "\n" ? enter(state) : state.tr.insertText(letter))),
    backspace: () => {
      const { $from, empty } = state.selection;
      if (empty && !$from.parentOffset) return void baseKeymap.Backspace!(state, act);
      act(empty ? state.tr.delete($from.pos - 1, $from.pos) : state.tr.deleteSelection());
    },
    undo: () => undo(state, act),
  };
}
const enter = (state: EditorState): Transaction => {
  let made: Transaction | null = null;
  splitBlock(state, (tr) => (made = tr));
  return made!;
};

it("holds a stored text as it is", () => {
  for (const text of ["", "a", "{{ row.Amount }} x", "a\r\nb\n\n{{today}}", '{"a": {{{b}}}}', "  two  spaces\t"])
    for (const multiline of [true, false]) expect(textOf(docOf(text, multiline).content)).toBe(text);
  expect(docOf("a\nb", true).childCount).toBe(2);
  expect(docOf("a\nb", false).childCount).toBe(1);
});

describe("braces", () => {
  it("become a value as soon as they are closed, and one undo takes that back", () => {
    const f = field("Due ");
    f.type("{{today}");
    expect(f.values()).toEqual([]);
    f.type("}");
    expect(f.values()).toEqual(["{{today}}"]);
    f.type(" ok");
    expect(f.text()).toBe("Due {{today}} ok");
    f.undo();
    expect(f.values()).toEqual([]);
    expect(f.text().startsWith("Due ")).toBe(true);
  });

  it("wait until an input method is done with the word", () => {
    let composing = true;
    const f = field("", { composing: () => composing });
    f.type("{{now}}");
    expect(f.values()).toEqual([]);
    composing = false;
    // The field sends a change of nothing then.
    f.act(f.state().tr);
    expect(f.values()).toEqual(["{{now}}"]);
  });

  it("are deleted whole, and the last value can be brought back", () => {
    const f = field("a{{today}}");
    f.backspace();
    expect(f.text()).toBe("a");
    f.undo();
    expect(f.text()).toBe("a{{today}}");
  });
});

describe("a value that is inserted", () => {
  it("goes where the cursor is, or in place of another, and is undone alone", () => {
    const f = field("Hello world");
    f.at(7);
    f.act(insertText(f.state(), "{{user}}"));
    expect(f.text()).toBe("Hello {{user}}world");
    f.type("!");
    expect(f.text()).toBe("Hello {{user}}!world");
    f.at(7, 8);
    expect(selectedValue(f.state())).toBe(7);
    f.act(setOpen(f.state(), 7));
    expect(openOf(f.state())).toEqual({ raw: "{{user}}", from: 7, to: 8 });
    f.act(insertText(f.state(), "{{today}}", { from: 7, to: 8 }));
    expect(f.text()).toBe("Hello {{today}}!world");
    // Its panel goes with it.
    expect(openOf(f.state())).toBeNull();
    f.act(insertText(f.state(), "", { from: 7, to: 8 }));
    expect(f.text()).toBe("Hello !world");
    for (let i = 0; i < 9; i++) f.undo();
    expect(f.text()).toBe("Hello world");
  });

  it("isn't taken for the one selected when more is selected with it", () => {
    const f = field("a{{today}}{{now}}");
    f.at(1, 3);
    expect(selectedValue(f.state())).toBeNull();
    f.at(1, 2);
    expect(selectedValue(f.state())).toBeNull();
    f.at(3, 4);
    expect(selectedValue(f.state())).toBe(3);
  });
});

describe("what is pasted", () => {
  it("is text with its values, in lines where the field has them", () => {
    const lines = field("ab", { multiline: true });
    lines.at(2);
    lines.act(pasteText(lines.state(), "1 {{today}}\r\n{{ now }}\n3"));
    expect(lines.text()).toBe("a1 {{today}}\n{{ now }}\n3b");
    expect(lines.values()).toEqual(["{{today}}", "{{ now }}"]);
    lines.type("!");
    expect(lines.text()).toBe("a1 {{today}}\n{{ now }}\n3!b");
    const line = field("ab");
    line.act(pasteText(line.state(), "1\r\n2\n{{today}}"));
    expect(line.text()).toBe("ab1 2 {{today}}");
  });

  it("is copied out with its braces", () => {
    const f = field("a {{today}}\n{{= prop(\"x\")}} b", { multiline: true });
    const { doc } = f.state();
    expect(textOf(doc.slice(0, doc.content.size).content)).toBe(f.text());
    expect(textOf(doc.slice(3, 4).content)).toBe("{{today}}");
    expect(textOf(doc.slice(2, 6).content)).toBe(" {{today}}\n");
    expect(textOf(doc.slice(2, 7).content)).toBe(' {{today}}\n{{= prop("x")}}');
  });
});

describe("the most characters", () => {
  it("count the braces, and refuse what goes past them as a whole", () => {
    const onFull = vi.fn();
    const f = field("12345", { max: 14, onFull });
    f.act(insertText(f.state(), "{{today}}"));
    expect(f.text()).toBe("12345{{today}}");
    expect(onFull).not.toHaveBeenCalled();
    f.type("6");
    expect(f.text()).toBe("12345{{today}}");
    expect(onFull).toHaveBeenCalledTimes(1);
    f.backspace();
    f.act(pasteText(f.state(), "{{page.title}}"));
    expect(f.text()).toBe("12345");
    f.act(pasteText(f.state(), "678901234"));
    expect(f.text()).toBe("12345678901234");
  });

  it("let a text that is longer already get shorter", () => {
    const f = field("1234567890", { max: 5 });
    f.type("1");
    expect(f.text()).toBe("1234567890");
    f.backspace();
    expect(f.text()).toBe("123456789");
    f.undo();
    expect(f.text()).toBe("1234567890");
  });
});

it("a text set from outside is marked as such, and isn't undone", () => {
  const f = field("a{{today}}");
  f.act(replaceAll(f.state(), "b {{now}}"));
  expect(f.text()).toBe("b {{now}}");
  expect(f.seen.filter((tr) => tr.docChanged).every((tr) => tr.getMeta(OUTSIDE))).toBe(true);
  f.undo();
  expect(f.text()).toBe("b {{now}}");
});

describe("the @ sign", () => {
  const words = (typed: string, multiline = true) => {
    const f = field("", { multiline });
    f.type(typed);
    return atOf(f.state())?.words ?? null;
  };

  it("opens the list at the start and after a space or a line break, and goes on searching", () => {
    expect(words("@")).toBe("");
    expect(words("on @")).toBe("");
    expect(words("on\n@to")).toBe("to");
    expect(words("on @TOD", false)).toBe("TOD");
    expect(words("@this page")).toBe("this page");
  });

  it.each(["anna@example.org", "https://example.org/@name", '"@channel"', "Hello @channel", "a @ b", "@today!"])("stays a letter in %s", (text) => {
    expect(words(text)).toBeNull();
  });

  it("never opens it when it was pasted, and not again once it was closed", () => {
    const f = field("");
    f.act(pasteText(f.state(), "@"));
    expect(atOf(f.state())).toBeNull();
    const g = field("");
    g.type("@t");
    g.act(closeAt(g.state()));
    g.type("o");
    expect(atOf(g.state())).toBeNull();
    expect(g.text()).toBe("@to");
  });

  it("gives its place to the value that is chosen", () => {
    const f = field("on !");
    f.at(4);
    f.type("@tod");
    const at = atOf(f.state())!;
    f.act(insertText(f.state(), "{{today}}", at));
    expect(f.text()).toBe("on {{today}}!");
    expect(atOf(f.state())).toBeNull();
    expect(f.state().selection.from).toBe(5);
  });

  it("closes the list when the cursor goes elsewhere, or the sign is deleted", () => {
    const f = field("ab ");
    f.type("@t");
    f.at(1);
    expect(atOf(f.state())).toBeNull();
    const g = field("");
    g.type("@");
    g.backspace();
    expect(atOf(g.state())).toBeNull();
  });
});
