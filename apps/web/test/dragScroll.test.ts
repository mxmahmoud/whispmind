import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { edgeSpeed, steadyScroll } from "../src/lib/dragScroll";

// The page scrolls while something is dragged near its top or bottom. The window, the page, the clock and the pictures of the
// browser are stand-ins: the test says where the pointer is, how often the browser speaks of the drag, and when it draws.

/** An element, with what the code asks of it. */
class Box {
  nodeType = 1;
  position = "static";
  /** The height of the bar over it, as pages note it. */
  bar = "";
  rect = { left: 0, right: 0, top: 0, bottom: 0 };
  scrolled = 0;
  constructor(
    readonly parentElement: Box | null,
    readonly is: "main" | "aside" | "box" | "div" = "div",
  ) {}
  closest(selector: string): Box | null {
    expect(selector).toBe("[data-row-peek] .nt-smooth-scroll, main");
    const found = this.is === "main" || (this.is === "box" && !!this.up((el) => el.is === "aside"));
    return found ? this : (this.parentElement?.closest(selector) ?? null);
  }
  up(test: (el: Box) => boolean): Box | null {
    return test(this) ? this : (this.parentElement?.up(test) ?? null);
  }
  getBoundingClientRect() {
    return this.rect;
  }
  scrollBy({ top, behavior }: ScrollToOptions) {
    // Pages scroll softly: anything else would begin a glide with every picture.
    expect(behavior).toBe("instant");
    expect(Number.isInteger(top) && top !== 0).toBe(true);
    this.scrolled += top!;
  }
}

let heard: { name: string; listener: (e: object) => void; capture: unknown }[];
let clock: number;
let frames: Map<number, FrameRequestCallback>;
/** The page: beside a sidebar of 200 pixels, 40 below the top of the window, with a bar of 50 over it. */
let main: Box;
let body: Box;

beforeEach(async () => {
  heard = [];
  clock = 1000;
  frames = new Map();
  let asked = 0;
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => (frames.set(++asked, fn), asked));
  vi.stubGlobal("cancelAnimationFrame", (id: number) => void frames.delete(id));
  vi.stubGlobal("getComputedStyle", (el: Box) => ({ position: el.position, getPropertyValue: () => el.up((one) => !!one.bar)?.bar ?? "" }));
  body = new Box(null);
  main = Object.assign(new Box(body, "main"), { bar: "50px", rect: { left: 200, right: 1200, top: 40, bottom: 840 } });
  // It is installed once in the life of the app: here once for each test.
  vi.resetModules();
  const { installDragScroll } = await import("../src/lib/dragScroll");
  const target = { addEventListener: (name: string, listener: (e: object) => void, capture?: unknown) => void heard.push({ name, listener, capture }) } as unknown as Window;
  installDragScroll(target);
  installDragScroll(target);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const tell = (name: string, e: object = {}) => heard.filter((one) => one.name === name).forEach((one) => one.listener(e));
const lift = (target: unknown) => tell("dragstart", { target });
/** The pointer is held somewhere for a while: the browser says so every 50 ms, and draws `hz` times a second. */
function hold(x: number, y: number, ms: number, hz = 60) {
  const until = clock + ms;
  let said = -Infinity;
  while (clock < until - 0.001) {
    if (clock - said >= 50) {
      tell("dragover", { clientX: x, clientY: y });
      said = clock;
    }
    draw(1000 / hz);
  }
}
function draw(ms: number) {
  clock += ms;
  const due = [...frames.values()];
  frames.clear();
  for (const run of due) run(clock);
}
/** Just under the bar of the page, and just above its lower end. */
const HIGH = 95;
const LOW = 835;

describe("how fast the page scrolls", () => {
  it("is not at all in the middle, and faster the nearer the edge, up to a limit", () => {
    const speed = (y: number) => edgeSpeed(y, 100, 900);
    for (const y of [156, 157, 500, 844]) expect(speed(y)).toBe(0);
    const down = [845, 860, 880, 899, 900].map(speed);
    expect(down).toEqual([...down].sort((a, b) => a - b));
    expect(down[0]).toBeGreaterThanOrEqual(80);
    expect(down[0]).toBeLessThan(85);
    // Slowly for the first half of the way: it grows with the square.
    expect(speed(872)).toBe(80 + 1320 / 4);
    // Below the page, as in the last pixel.
    expect([900, 901, 2000].map(speed)).toEqual([1400, 1400, 1400]);
    // The same upwards.
    expect([155, 128, 100, 40].map(speed)).toEqual([845, 872, 900, 960].map((y) => -speed(y)));
  });

  it("leaves a middle in a low window, and is nothing where nothing is seen", () => {
    // A quarter of 120 pixels.
    expect([131, 189].map((y) => edgeSpeed(y, 100, 220))).toEqual([0, 0]);
    expect([129, 191].map((y) => Math.sign(edgeSpeed(y, 100, 220)))).toEqual([-1, 1]);
    for (const bottom of [100, 60]) expect(edgeSpeed(90, 100, bottom)).toBe(0);
  });

  it("is the same way in a second, however many pictures are drawn", () => {
    const way = (hz: number, speed: number) => {
      const part = new Box(null);
      const scroll = steadyScroll();
      for (let i = 0; i <= hz; i++) scroll(part as unknown as Element, speed, (i * 1000) / hz);
      return part.scrolled;
    };
    for (const speed of [80, 333, -80, -1400]) for (const hz of [30, 60, 120, 144]) expect(Math.abs(way(hz, speed) - speed)).toBeLessThanOrEqual(1);
  });

  it("goes sideways where it is asked to", () => {
    const asked: ScrollToOptions[] = [];
    const scroll = steadyScroll("left");
    for (const now of [0, 20, 40]) scroll({ scrollBy: (way: ScrollToOptions) => void asked.push(way) } as unknown as Element, -500, now);
    expect(asked).toEqual([{ left: -10, behavior: "instant" }, { left: -10, behavior: "instant" }]);
  });

  it("doesn't make up for a picture that came late", () => {
    const part = new Box(null);
    const scroll = steadyScroll();
    for (const now of [0, 3000]) scroll(part as unknown as Element, 1000, now);
    expect(part.scrolled).toBe(50);
  });
});

describe("something dragged near the edge of its page", () => {
  it("scrolls it, up and down, at 60 and at 120 pictures a second alike", () => {
    const block = new Box(new Box(main));
    lift(block);
    // Nothing begins before the pointer has moved: a drag may be given up at once.
    expect(frames.size).toBe(0);
    hold(600, LOW, 1200);
    const down = main.scrolled;
    expect(down).toBeGreaterThan(900);
    // In the middle it stands still.
    hold(600, 400, 500);
    expect(main.scrolled).toBe(down);
    hold(600, HIGH, 1200);
    expect(main.scrolled).toBeLessThan(down - 900);
    main.scrolled = 0;
    hold(600, 400, 100, 120);
    hold(600, LOW, 1200, 120);
    expect(Math.abs(main.scrolled - down)).toBeLessThan(down * 0.03);
  });

  it("counts from below the bar of the page", () => {
    lift(new Box(main));
    // 90 is where the page begins to be seen.
    hold(600, 90 + 60, 1000);
    expect(main.scrolled).toBe(0);
    hold(600, 90 + 50, 1000);
    expect(main.scrolled).toBeLessThan(0);
    // On the bar, and above the page.
    for (const y of [60, 5]) {
      main.scrolled = 0;
      hold(600, y, 500);
      expect(main.scrolled).toBeLessThan(-600);
    }
  });

  it("scrolls nothing on its way through, or beside the page", () => {
    lift(new Box(main));
    hold(600, LOW, 190);
    hold(600, 400, 50);
    hold(600, LOW, 190);
    // Over the sidebar, and right of the page.
    for (const x of [199, 1201]) hold(x, LOW, 1000);
    expect(main.scrolled).toBe(0);
    // The wait begins as it comes back over the page.
    hold(600, LOW, 190);
    expect(main.scrolled).toBe(0);
    hold(600, LOW, 200);
    expect(main.scrolled).toBeGreaterThan(0);
  });

  it("does so for selected text, which is dragged by its text, and in a synced block for the page around it", () => {
    const synced = new Box(new Box(new Box(main)));
    lift({ nodeType: 3, parentElement: synced });
    hold(600, LOW, 500);
    expect(main.scrolled).toBeGreaterThan(0);
  });

  it("scrolls the panel of a row beside its page, and not the page behind", () => {
    const aside = Object.assign(new Box(main, "aside"), { position: "fixed" });
    const box = Object.assign(new Box(aside, "box"), { bar: "0px", rect: { left: 600, right: 1200, top: 44, bottom: 840 } });
    lift(new Box(new Box(box)));
    // No bar lies over it.
    hold(700, 44 + 50, 500);
    expect(box.scrolled).toBeLessThan(0);
    hold(300, LOW, 500);
    expect(main.scrolled).toBe(0);
    // The top of the panel isn't in what scrolls: a link dragged from there scrolls neither.
    box.scrolled = 0;
    lift(new Box(aside));
    hold(700, LOW, 500);
    expect([box.scrolled, main.scrolled]).toEqual([0, 0]);
  });

  it("scrolls nothing when it comes from elsewhere: the sidebar, a menu, a dialog or a panel over the page, another window", () => {
    const dialog = Object.assign(new Box(new Box(main)), { position: "fixed" });
    for (const start of [new Box(body), body, dialog, new Box(new Box(dialog)), { nodeType: 3, parentElement: new Box(dialog) }, null]) {
      lift(start);
      hold(600, LOW, 500);
      expect(frames.size).toBe(0);
    }
    expect(main.scrolled).toBe(0);
    // A file: no drag starts here.
    lift(new Box(main));
    tell("dragend");
    hold(600, LOW, 500);
    expect(main.scrolled).toBe(0);
  });

  it("is listened to once, before a database keeps the start of its drags from the page", () => {
    expect(heard.map((one) => one.name).sort()).toEqual(["dragend", "dragover", "dragstart", "drop", "pointerup"]);
    expect(heard.map((one) => one.capture)).toEqual([true, true, true, true, true]);
  });

  it.each(["drop", "dragend", "pointerup"])("leaves no picture and no timer behind after %s", (name) => {
    const timer = vi.spyOn(globalThis, "setTimeout");
    const every = vi.spyOn(globalThis, "setInterval");
    lift(new Box(main));
    hold(600, LOW, 500);
    expect(frames.size).toBe(1);
    tell(name);
    expect(frames.size).toBe(0);
    const { scrolled } = main;
    hold(600, LOW, 500);
    expect([frames.size, main.scrolled]).toEqual([0, scrolled]);
    expect([timer, every].map((one) => one.mock.calls.length)).toEqual([0, 0]);
  });

  it("stops by itself when nothing more is heard of the drag, and goes on with the next move", () => {
    lift(new Box(main));
    hold(600, LOW, 500);
    for (let i = 0; i < 40; i++) draw(16);
    // Still held: some systems say nothing while the pointer rests.
    expect(frames.size).toBe(1);
    for (let i = 0; i < 6; i++) draw(16);
    expect(frames.size).toBe(0);
    const { scrolled } = main;
    clock += 5000;
    hold(600, LOW, 190);
    expect(main.scrolled).toBe(scrolled);
    hold(600, LOW, 300);
    expect(main.scrolled).toBeGreaterThan(scrolled);
  });
});
