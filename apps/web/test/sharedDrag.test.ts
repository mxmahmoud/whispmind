import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/core";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { selectBlocks } from "../src/editor/blockSelection";
import { dragOf, elementAt, positionOf } from "../src/editor/sharedDrag";
import { two as sharedPage } from "./sharedPage";

// Somebody drags a block in a page that others write in.

const text = (words: string): JSONContent => ({ type: "text", text: words });
const p = (...content: (string | JSONContent)[]): JSONContent => ({ type: "paragraph", content: content.map((one) => (typeof one === "string" ? text(one) : one)) });
const mention = (id: string): JSONContent => ({ type: "mention", attrs: { id } });
const box = (...content: JSONContent[]): JSONContent => ({ type: "callout", content });
const cols = (...columns: JSONContent[][]): JSONContent => ({ type: "columns", content: columns.map((content) => ({ type: "column", content })) });

const two = (...content: JSONContent[]) => sharedPage(content);

describe("a dragged block that somebody else changes before it is dropped", () => {
  it("is moved with the words written in it meanwhile", () => {
    const { me, them } = two(p("top"), box(p("one"), p("two")), p("end"));
    const drag = me.take(me.at("one") - 1);
    them.write("two", " more");
    them.write("top", " words");
    expect(me.drop(drag, me.end())).toBe(true);
    expect(me.short()).toBe("top words end [one two more]");
    expect(them.short()).toBe(me.short());
    expect(me.state.selection).toBeInstanceOf(NodeSelection);
  });

  it("stays gone when they deleted it, and the block after it stays", () => {
    const { me, them } = two(p("top"), p("move"), p("next"), p("end"));
    const drag = me.take(me.at("move"));
    them.remove("move");
    expect(me.drop(drag, me.end())).toBe(false);
    expect(me.short()).toBe("top next end");
  });

  it("stays gone, too, when it was selected before it was dragged, as a picture that was clicked", () => {
    const { me, them } = two(p("top"), p("move"), p("next"), p("hello ", mention("u1"), mention("u2")), p("end"));
    const select = (pos: number) => {
      me.dispatch(me.state.tr.setSelection(NodeSelection.create(me.state.doc, pos)));
      return dragOf(me.state, undefined);
    };
    let drag = select(me.at("move"));
    them.remove("move");
    expect(me.drop(drag, me.end())).toBe(false);
    // The library writes this as: the first is now as the second, which is gone.
    const inLine = me.at("hello ") + 7;
    drag = select(inLine);
    them.dispatch(them.state.tr.delete(inLine, inLine + 1));
    expect(me.drop(drag, me.at("end") + 1)).toBe(false);
    expect(me.short()).toBe("top next hello @ end");
    expect(them.short()).toBe(me.short());
  });

  it("goes nowhere when it is dropped onto itself", () => {
    const { me, them } = two(p("top"), box(p("one"), p("two")), p("end"));
    const drag = me.take(me.at("one") - 1);
    them.write("one", "s");
    expect(me.drop(drag, me.at("two") + 2)).toBe(false);
    expect(me.short()).toBe("top [ones two] end");
  });

  it("is so for several blocks: what is left of them, and what came between them, goes along", () => {
    const { me, them } = two(p("top"), p("a"), p("b"), p("c"), p("next"), p("end"));
    const take = () => {
      me.dispatch(selectBlocks(me.state.tr, me.at("a"), me.at("next")));
      return dragOf(me.state, undefined);
    };
    let drag = take();
    them.write("b", "!");
    them.remove("a");
    expect(me.drop(drag, me.end())).toBe(true);
    expect(me.short()).toBe("top next end b! c");
    me.dispatch(selectBlocks(me.state.tr, me.at("b!"), me.end()));
    drag = dragOf(me.state, undefined);
    them.dispatch(them.state.tr.insert(them.at("c"), them.state.schema.node("paragraph", null, [them.state.schema.text("new")])));
    expect(me.drop(drag, me.at("next"))).toBe(true);
    expect(me.short()).toBe("top b! new c next end");
    expect(them.short()).toBe(me.short());
  });

  it("is so for a passage of text", () => {
    const { me, them } = two(p("one two three"), p("end"));
    me.dispatch(me.state.tr.setSelection(TextSelection.create(me.state.doc, 5, 9)));
    const drag = dragOf(me.state, undefined);
    them.dispatch(them.state.tr.insertText("or more ", 8));
    them.dispatch(them.state.tr.insertText("Well, ", 1));
    expect(me.drop(drag, me.end() - 1)).toBe(true);
    expect(me.short()).toBe("Well, one three endtwoor more  ");
    expect(them.short()).toBe(me.short());
  });

  it("is so for words in a line that somebody else begins to write in", () => {
    const { me, them } = two({ ...p("Alpha beta gamma"), attrs: { editedBy: "me" } }, p("end"));
    me.dispatch(me.state.tr.setSelection(TextSelection.create(me.state.doc, 7, 11)));
    const drag = dragOf(me.state, undefined);
    for (const [i, letter] of [..."Oh, "].entries()) {
      them.dispatch(them.state.tr.insertText(letter, 1 + i));
      if (!i) them.dispatch(them.state.tr.setNodeMarkup(0, undefined, { editedBy: "them" }));
    }
    expect(me.drop(drag, me.end() - 1)).toBe(true);
    expect(me.short()).toBe("Oh, Alpha  gamma endbeta");
    expect(them.short()).toBe(me.short());
  });

  it("is so for what stands in a line of text", () => {
    const { me, them } = two(p("top"), p("hello ", { type: "mention", attrs: { id: "u1" } }, " there"), p("end"));
    const drag = dragOf(me.state, NodeSelection.create(me.state.doc, me.at("hello  there") + 7));
    them.dispatch(them.state.tr.insertText("Oh, ", them.at("hello  there") + 1));
    expect(me.drop(drag, me.at("end") + 1)).toBe(true);
    expect(me.short()).toBe("top Oh, hello  there @end");
    expect(them.short()).toBe(me.short());
  });
});

describe("the column that a drag leaves empty, with somebody writing beside it", () => {
  it("goes without a word lost of what they write there at that very moment", () => {
    const { me, them, apart } = two(p("top"), cols([p("a")], [p("b")]), p("end"));
    apart(() => {
      me.drop(me.take(me.at("b")), me.end());
      them.write("a", " and more");
    });
    expect(me.short()).toBe("top [[a and more]] end b");
    expect(them.short()).toBe(me.short());
  });
});

describe("a drag that is taken back", () => {
  it("leaves what somebody else writes elsewhere, before the drop and after it, and has the block selected again", () => {
    const { me, them } = two(p("top"), cols([p("a")], [p("b")]), box(p("c")), p("end"));
    const drag = me.take(me.at("b"));
    them.write("a", " one");
    expect(me.drop(drag, me.end())).toBe(true);
    them.write("c", " two");
    expect(me.short()).toBe("top [[a one]] [c two] end b");
    me.undo();
    expect(me.short()).toBe("top [[a one] [b]] [c two] end");
    expect(them.short()).toBe(me.short());
    expect(me.state.selection).toBeInstanceOf(NodeSelection);
    expect(me.state.selection.from).toBe(me.at("b"));
    me.redo();
    expect(me.short()).toBe("top [[a one]] [c two] end b");
    expect(them.short()).toBe(me.short());
  });
});

describe("the shared element of a block", () => {
  it("is found by its place, and its place by it, past the texts in a line", () => {
    const { me, shared } = two(p("a"), box(p("b"), box(p("c"))), p("d ", { type: "mention", attrs: { id: "x" } }, " e ", { type: "mention", attrs: { id: "y" } }));
    const content = shared.getXmlFragment("default");
    let count = 0;
    me.state.doc.descendants((node, pos) => {
      if (node.isText) return;
      count++;
      const element = elementAt(content, me.state.doc, pos)!;
      expect(element.nodeName).toBe(node.type.name);
      expect(positionOf(content, me.state.doc, element)).toBe(pos);
    });
    expect(count).toBe(8);
    expect(elementAt(content, me.state.doc, me.state.doc.content.size)).toBeNull();
  });
});
