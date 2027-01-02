import { beforeEach, describe, expect, it, vi } from "vitest";

const render = vi.fn();
const initialize = vi.fn();
vi.mock("mermaid", () => ({ default: { render, initialize, registerPlugins: async () => {} } }));
const load = vi.fn(async (_font: string) => []);
vi.stubGlobal("document", { fonts: { load } });

const { drawMermaid: draw, mistakeIn } = await import("../src/editor/mermaid");
const drawMermaid = (source: string, dark: boolean, font = "Arial") => draw(source, dark, font);

beforeEach(() => {
  render.mockReset();
  initialize.mockReset();
  load.mockClear();
});

describe("Mermaid diagrams", () => {
  it("draws in strict mode, with the theme of the page", async () => {
    render.mockResolvedValue({ svg: "<svg>light</svg>" });
    expect(await drawMermaid("flowchart LR\n A --> B", false)).toEqual({ svg: "<svg>light</svg>" });
    expect(initialize).toHaveBeenCalledWith(expect.objectContaining({ securityLevel: "strict", theme: "default", startOnLoad: false }));
    render.mockResolvedValue({ svg: "<svg>dark</svg>" });
    expect(await drawMermaid("flowchart LR\n A --> B", true)).toEqual({ svg: "<svg>dark</svg>" });
    expect(initialize).toHaveBeenLastCalledWith(expect.objectContaining({ theme: "dark" }));
  });

  it("draws the same source only once", async () => {
    render.mockResolvedValue({ svg: "<svg/>" });
    await drawMermaid('pie\n "a": 1', false);
    await drawMermaid('pie\n "a": 1', false);
    expect(render).toHaveBeenCalledTimes(1);
  });

  it("draws in the font of the page once it is there, and again in another one", async () => {
    render.mockResolvedValue({ svg: "<svg/>" });
    const source = "flowchart LR\n Font --> B";
    // A font that can't be loaded holds nothing up.
    load.mockRejectedValueOnce(new Error("NetworkError"));
    await drawMermaid(source, false, '"Page font", serif');
    expect(load).toHaveBeenCalledWith('16px "Page font", serif');
    expect(initialize).toHaveBeenLastCalledWith(expect.objectContaining({ fontFamily: '"Page font", serif' }));
    expect(load.mock.invocationCallOrder[0]).toBeLessThan(render.mock.invocationCallOrder[0]!);
    await drawMermaid(source, false, "Arial");
    expect(render).toHaveBeenCalledTimes(2);
  });

  it("draws one diagram at a time", async () => {
    let running = 0;
    let most = 0;
    render.mockImplementation(async (id: string) => {
      most = Math.max(most, ++running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      return { svg: `<svg id="${id}"/>` };
    });
    await Promise.all(["graph TD\n a", "graph TD\n b", "graph TD\n c"].map((s) => drawMermaid(s, false)));
    expect(most).toBe(1);
  });

  it("reads messages of any shape", () => {
    expect(mistakeIn("Lexical error")).toEqual({ error: "Lexical error" });
    for (const nothing of [42, null, undefined, {}]) expect(mistakeIn(nothing)).toEqual({ error: "" });
    expect(mistakeIn(new Error("No diagram here\n1 | words"))).toEqual({ error: "No diagram here" });
    expect(mistakeIn(Object.assign(new Error("Error at line 3, column 2: …"), { shortMessage: "Expected a node id.", line: 3 }))).toEqual({ error: "Expected a node id.", line: 3 });
  });
});
