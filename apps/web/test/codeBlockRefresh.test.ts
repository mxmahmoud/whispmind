import { afterEach, describe, expect, it, vi } from "vitest";
import { Schema } from "@tiptap/pm/model";
import { EditorState, type Plugin, type Transaction } from "@tiptap/pm/state";
import type { DecorationSet, EditorView } from "@tiptap/pm/view";
import { CODE_LANGUAGES, DETECTED, lowlight } from "../src/editor/codeLanguages";
import { WhispmindCodeBlock } from "../src/editor/codeBlock";
import { tellBack } from "../src/lib/api";

/*
 * What happens as the grammars of a page's code blocks arrive, or don't. In a file of its own: none may be loaded before a test
 * asks for it, and each test takes languages that no other one has.
 */

vi.stubGlobal("window", new EventTarget());
vi.stubGlobal("document", { visibilityState: "visible" });

const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    text: {},
    paragraph: { group: "block", content: "text*" },
    codeBlock: { group: "block", content: "text*", code: true, attrs: { language: { default: null }, wrap: { default: false } } },
  },
});

/** So many refreshes in one test are one after the other without an end: the page would hang, and so would the test. */
const NEVER_ENDING = 1_000;

/** A page of `count` code blocks, open in as much of an editor as the colours need. */
function open(language: string | null, count: number, text: (i: number) => string) {
  const addPlugins = WhispmindCodeBlock.config.addProseMirrorPlugins as unknown as (this: object) => Plugin[];
  const plugin = addPlugins.call({ name: "codeBlock", parent: () => [] })[0]!;
  const blocks = Array.from({ length: count }, (_, i) => [
    schema.node("paragraph", null, [schema.text(`Step ${i}`)]),
    schema.node("codeBlock", { language }, [schema.text(text(i))]),
  ]).flat();
  const view = {
    isDestroyed: false,
    refreshes: 0,
    state: EditorState.create({ doc: schema.node("doc", null, blocks), plugins: [plugin] }),
    dispatch(tr: Transaction) {
      if (++this.refreshes > NEVER_ENDING) throw new Error("The page hangs");
      this.state = this.state.apply(tr);
    },
  };
  const { destroy } = plugin.spec.view!(view as unknown as EditorView);
  const spans = () => (plugin.props.decorations!.call(plugin, view.state) as DecorationSet).find().length;
  const type = (words: string) => void (view.state = view.state.apply(view.state.tr.insertText(words, 1)));
  return { view, spans, type, close: () => ((view.isDestroyed = true), destroy!()) };
}

/** Long enough for the grammars to be there, or to fail, and for all that comes of it. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 500));
const loader = (id: string) => vi.spyOn(CODE_LANGUAGES.find((l) => l.id === id)!, "load");
const python = (i: number) => `def step_${i}(x):\n    return x * ${i}  # done\n`;

afterEach(() => vi.restoreAllMocks());

describe("the colours of a page with many code blocks", () => {
  it("come at once for all blocks of a language, each coloured one time", async () => {
    const [load, highlight] = [loader("python"), vi.spyOn(lowlight, "highlight")];
    const page = open("python", 200, python);
    expect(page.spans()).toBe(0);
    await settled();
    expect(page.view.refreshes).toBe(1);
    expect(load).toHaveBeenCalledTimes(1);
    expect(highlight).toHaveBeenCalledTimes(200);
    expect(page.spans()).toBeGreaterThan(200);
    page.close();
  });

  it("aren't made again when a grammar arrives that a block doesn't wait for", async () => {
    const page = open("dart", 20, (i) => `int step${i}() { return ${i}; }`);
    await settled();
    const highlight = vi.spyOn(lowlight, "highlight");
    const other = open("lua", 1, () => "local x = 1");
    await settled();
    expect(highlight.mock.calls.map(([language]) => language)).toEqual(["lua"]);
    expect(page.spans()).toBeGreaterThan(20);
    page.close();
    other.close();
  });

  it("are guessed once for each block that names no language", async () => {
    const guess = vi.spyOn(lowlight, "highlightAuto");
    const page = open(null, 20, python);
    await settled();
    expect(DETECTED.every((id) => lowlight.registered(id))).toBe(true);
    expect(page.view.refreshes).toBe(1);
    expect(guess).toHaveBeenCalledTimes(20);
    page.close();
  });

  it("stay away without a network, while the page goes on, and come once the server is back", async () => {
    const load = loader("haskell").mockRejectedValue(new Error("offline"));
    const page = open("haskell", 200, (i) => `step${i} :: Int -> Int\nstep${i} x = x * ${i}`);
    await settled();
    expect(page.view.refreshes).toBe(0);
    expect(load).toHaveBeenCalledTimes(1);
    // Typing doesn't ask for it at every key.
    page.type("a");
    page.type("b");
    await settled();
    expect(load).toHaveBeenCalledTimes(1);

    // Something shows that the server may be back, and it isn't: one more try, and no more.
    tellBack();
    await settled();
    expect(load).toHaveBeenCalledTimes(2);
    expect(page.spans()).toBe(0);
    load.mockRestore();
    tellBack();
    await settled();
    expect(page.spans()).toBeGreaterThan(200);
    const { refreshes } = page.view;
    tellBack();
    await settled();
    expect(page.view.refreshes).toBe(refreshes);
    page.close();
  });
});
