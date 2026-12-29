import { act, useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shortened, useTileName } from "../src/buttons/tileName";
import { FakeDocument, type FakeNode } from "./fakeDom";

// The name on a tile, which has two lines for it: shortened by the app, as a browser cuts the dots off or draws them over a hyphen.

describe("a name too long for its place", () => {
  const upTo = (count: number) => (text: string) => [...text].length <= count;

  it("ends in dots after as much of it as there is room for", () => {
    expect(shortened("Shopping", upTo(8))).toBe("Shopping");
    expect(shortened("Shopping for the week", upTo(12))).toBe("Shopping fo…");
    expect(shortened("Swimming", upTo(7))).toBe("Swimmi…");
  });

  it("has neither a space nor a hyphen before them, and no half of a sign", () => {
    expect(shortened("Shopping for the week", upTo(10))).toBe("Shopping…");
    expect(shortened("Pool-Party", upTo(6))).toBe("Pool…");
    const family = "\u{1f468}\u200d\u{1f469}\u200d\u{1f467}";
    expect(shortened(`Trip ${family} home`, upTo(9))).toBe("Trip…");
    expect(shortened(`Trip ${family} home`, upTo(11))).toBe(`Trip ${family}…`);
  });

  it("is left to the browser where nothing fits", () => {
    expect(shortened("Shopping", () => false)).toBe("Shopping");
  });
});

describe("the tile", () => {
  let doc: FakeDocument;
  let root: { render: (node: React.ReactNode) => void; unmount: () => void };
  /** Tells the tile how wide it is, as a browser does. */
  let tell: ((entries: { contentRect: { width: number } }[]) => void) | null;
  let letters: number;

  beforeEach(async () => {
    doc = new FakeDocument();
    tell = null;
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc }));
    vi.stubGlobal("getComputedStyle", () => ({ lineHeight: "20px" }));
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(fn: NonNullable<typeof tell>) {
          tell = fn;
        }
        observe() {}
        disconnect() {
          tell = null;
        }
      },
    );
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const { createRoot } = await import("react-dom/client");
    root = createRoot(doc.body as unknown as Element) as typeof root;
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  });

  function Tile({ name, tile = true, font = null }: { name: string; tile?: boolean; font?: string | null }) {
    const label = useRef<HTMLSpanElement>(null);
    useTileName(label, name, tile, font);
    return (
      <button>
        <span ref={label}>{name}</span>
      </button>
    );
  }
  const label = () => doc.body.querySelector("span") as unknown as FakeNode;
  const draw = (name: string, tile?: boolean, font?: string) => act(async () => root.render(<Tile name={name} tile={tile} font={font} />));
  /** So many letters go into a line of it. Two lines are seen; the letters are a little taller than their line. */
  const becomes = (count: number, width = count * 8) => {
    letters = count;
    const lines = () => Math.ceil(label().textContent.length / letters);
    Object.defineProperties(label(), {
      scrollHeight: { configurable: true, get: () => lines() * 20 + 3 },
      clientHeight: { configurable: true, get: () => Math.min(2, lines()) * 20 },
    });
    tell!([{ contentRect: { width } }]);
  };

  it("shows what goes into its two lines, and more once it is wider", async () => {
    await draw("Shopping for the week");
    becomes(6);
    expect(label().textContent).toBe("Shopping fo…");
    becomes(12);
    expect(label().textContent).toBe("Shopping for the week");
  });

  it("is measured anew when its page gets another font, though it stays as wide as it was", async () => {
    await draw("Shopping for the week");
    becomes(9, 80);
    expect(label().textContent).toBe("Shopping for the…");
    await draw("Shopping for the week", true, "mono");
    becomes(6, 80);
    expect(label().textContent).toBe("Shopping fo…");
    await draw("Shopping for the week", true, "serif");
    becomes(12, 80);
    expect(label().textContent).toBe("Shopping for the week");
  });

  it("goes by its new name once that was changed, and leaves it as it is where it is no tile any more", async () => {
    await draw("Shopping for the week");
    becomes(6);
    await draw("Swimming pool on Friday");
    becomes(6);
    expect(label().textContent).toBe("Swimming po…");
    await draw("Swimming pool on Friday", false);
    expect([label().textContent, tell]).toEqual(["Swimming pool on Friday", null]);
  });
});
