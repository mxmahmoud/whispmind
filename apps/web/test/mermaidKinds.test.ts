import { describe, expect, it, vi } from "vitest";

// With Mermaid itself, which draws without a page: what an update of it changes shows here first.
vi.stubGlobal("document", { fonts: { load: async () => [] } });

const { drawMermaid } = await import("../src/editor/mermaid");
const draw = (source: string, dark = false) => drawMermaid(source, dark, "Arial");
const svg = async (source: string, dark = false) => {
  const drawn = await draw(source, dark);
  if ("error" in drawn) throw new Error(`${drawn.error} (line ${drawn.line}) in ${source}`);
  return drawn.svg;
};

const KINDS: Record<string, [source: string, shown: string]> = {
  flowchart: ["flowchart LR\n  A[Idea] --> B{Ready?}\n  B -- Yes --> C[(Bookings)]\n  subgraph Hotel\n    C --> D([Desk])\n  end", "Bookings"],
  sequence: ["sequenceDiagram\n  Guest->>Desk: Is the pool open?\n  Note over Guest,Desk: Every day", "Every day"],
  class: ["classDiagram\n  class Room {\n    +int number\n  }\n  Room <|-- Suite", "number"],
  state: ["stateDiagram-v2\n  [*] --> Free\n  Free --> Booked: booking", "booking"],
  "entity relationship": ["erDiagram\n  GUEST ||--o{ BOOKING : makes", "makes"],
  gantt: ["gantt\n  dateFormat YYYY-MM-DD\n  section Pool\n  Tiles :a1, 2027-01-04, 10d", "Tiles"],
  pie: ['pie title Breakfast\n  "Coffee" : 45\n  "Tea" : 30', "Coffee"],
  journey: ["journey\n  title A day\n  section Morning\n    Breakfast: 5: Guest", "Breakfast"],
  git: ['gitGraph\n  commit id: "Start"\n  branch menu\n  commit', "Start"],
  mindmap: ["mindmap\n  root((Hotel))\n    Pool", "Pool"],
  timeline: ["timeline\n  2025 : Sauna", "Sauna"],
  quadrant: ["quadrantChart\n  x-axis Cheap --> Dear\n  Towels: [0.2, 0.6]", "Towels"],
  "x-y chart": ["xychart-beta\n  x-axis [Jan, Feb]\n  bar [30, 45]", "Feb"],
  sankey: ["sankey-beta\n\nWater,Pool,40", "Pool"],
  block: ['block-beta\n  a["Desk"] b["Lift"]', "Lift"],
  architecture: ["architecture-beta\n  service db(database)[Bookings]", "Bookings"],
  C4: ['C4Context\n  Person(guest, "Guest", "Wants a room")', "Guest"],
};

describe("Mermaid", () => {
  it.each(Object.entries(KINDS))("draws a diagram of the kind %s, light and dark", async (_kind, [source, shown]) => {
    const [light, dark] = [await svg(source), await svg(source, true)];
    for (const drawn of [light, dark]) {
      expect(drawn).toMatch(/^<svg[\s\S]*<\/svg>$/);
      expect(drawn).toContain(shown);
    }
    expect(light).not.toBe(dark);
  });

  it("lets nothing through that runs, and a diagram can't change that", async () => {
    const drawn = await svg(`%%{init: {"securityLevel": "loose", "themeCSS": "body{display:none}"}}%%
flowchart LR
  A["<img src='https://outside.example/a.png' onerror=alert(1)>"] --> B["<script>alert(2)</script>"]
  B --> C
  click A "javascript:alert(3)"
  click B call alert("x")
  click C "https://example.org/rooms"`);
    expect(drawn).not.toMatch(/<(?:script|img|image|style|foreignObject|iframe)|\son\w+=|javascript:|display:none/i);
    expect(drawn).toContain('href="https://example.org/rooms"');
  });

  it("draws formulas in labels, and a diagram that asks for what isn't there in the usual look", async () => {
    const formula = await svg('flowchart LR\n  A["Area: $$\\pi r^2$$"]');
    expect(formula).not.toContain("$$");
    expect(formula.match(/<path/g)!.length).toBeGreaterThan(2);
    expect(await svg('%%{init: {"look": "handDrawn", "layout": "elk"}}%%\nflowchart LR\n  A --> B')).toContain("<svg");
  });

  it.each([
    ["flowchart LR\n  A -->", 2],
    ["flowchart LR\n  A --> B\n  A[Open --> B", 3],
    ["sequenceDiagram\n  A->>B: ok\n  A->>\n  B->>A: x", 3],
    ['pie\n  "a" : x', 2],
  ])("says on which line a mistake is: %j", async (source, line) => {
    const drawn = await draw(source);
    expect(drawn).toMatchObject({ line, error: expect.stringMatching(/^\S.{5,}/) });
  });
});
