import { act, StrictMode, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@whispmind/shared";
import { FakeDocument, FakeNode, press, propsOf } from "./fakeDom";

// The pieces the routine screens are made of, drawn for real into a page that is just enough for React, with a
// history, a visible viewport and a server that are stand-ins.

const { server } = vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return { server: { role: "member", asked: [] as string[], answers: {} as Record<string, () => Promise<unknown>> } };
});
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: (path: string) => {
    server.asked.push(path);
    return server.answers[path]!();
  },
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: server.role } }) }));

import { goToPage } from "../src/ai/links";
import { ApiError } from "../src/lib/api";
import { EditorHeader } from "../src/routines/EditorHeader";
import { useOffers, type Offers } from "../src/routines/offers";
import { Overlay, type OverlayHandle } from "../src/routines/Overlay";
import { RoutineEditor } from "../src/routines/RoutineEditor";
import { SectionRow } from "../src/routines/SectionRow";
import * as sizes from "../src/routines/sizes";
import { StateChip } from "../src/routines/StateChip";
import { Switch } from "../src/routines/Switch";

/** The browser's history, one step behind like the real one: going back happens a moment later. */
class FakeHistory {
  entries: { state: any; href: string }[] = [{ state: { idx: 0 }, href: "http://app/routines" }];
  index = 0;
  get state() {
    return this.entries[this.index]!.state;
  }
  get href() {
    return this.entries[this.index]!.href;
  }
  pushState(state: unknown, _title: string, href = this.href) {
    this.entries.splice(this.index + 1, Infinity, { state, href });
    this.index++;
  }
  replaceState(state: unknown, _title: string, href = this.href) {
    this.entries[this.index] = { state, href };
  }
  back() {
    setTimeout(() => {
      if (!this.index) return;
      this.index--;
      window.dispatchEvent(new Event("popstate"));
    });
  }
}

class FakeViewport extends EventTarget {
  height = 700;
  offsetTop = 0;
  scale = 1;
}

let doc: FakeDocument;
let history: FakeHistory;
let viewport: FakeViewport | undefined;
let phone: boolean;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;

beforeEach(() => {
  doc = new FakeDocument();
  history = new FakeHistory();
  viewport = new FakeViewport();
  phone = false;
  server.role = "member";
  server.asked.length = 0;
  const media = (query: string) => ({
    matches: query.includes("max-width") ? phone : query.includes("reduce") ? true : !phone,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  vi.stubGlobal("document", doc);
  vi.stubGlobal(
    "window",
    Object.defineProperties(Object.assign(new EventTarget(), { document: doc, history, matchMedia: media }), {
      visualViewport: { get: () => viewport },
      location: { get: () => ({ href: history.href }) },
    }),
  );
  vi.stubGlobal("PopStateEvent", class extends Event {});
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  // What an overlay does after it is gone still needs the page.
  await settled();
  vi.unstubAllGlobals();
});

/** Closing takes several timers, each set by the one before: several short waits give each its turn, also on a busy machine. */
const settled = () =>
  act(async () => {
    for (let i = 0; i < 5; i++) await new Promise((done) => setTimeout(done, 5));
  });
async function does(fn: () => void) {
  await act(async () => fn());
  await settled();
}

async function draw(node: ReactNode) {
  const { createRoot } = await import("react-dom/client");
  const box = doc.body.appendChild(doc.createElement("div"));
  root = createRoot(box as unknown as Element);
  const redraw = (next: ReactNode) => does(() => root!.render(next));
  await redraw(node);
  const all = (selector: string) => box.querySelectorAll(selector);
  const one = (selector: string) => all(selector)[0]!;
  return { box, all, one, redraw, dialog: () => one("[role='dialog']") };
}

const escape = () => does(() => void window.dispatchEvent(Object.assign(new Event("keydown", { cancelable: true }), { key: "Escape" })));
const browserBack = () => does(() => history.back());

/** The editor inside what the app gives it, with a server that has AI and one routine of a task in words. */
function inApp(editor: ReactNode) {
  const task = {
    type: "ai",
    instructions: "Sum up the week",
    sources: { workspace: false, web: true, row: false, rowUrl: false, pages: [], databases: [] },
    output: { kind: "text" },
  };
  const schedule = { type: "schedule", frequency: "daily", interval: 1, weekdays: [1], monthDay: 1, time: "08:00", startDate: "2020-01-06", endDate: null, timeZone: "UTC" };
  const automation = {
    id: "abc", databaseId: null, name: "Digest", enabled: false, pausedReason: null, trigger: schedule, conditions: [], timeZone: "UTC",
    steps: [task, { type: "notify", to: [{ kind: "runner" }], title: "", body: "{{ai.text}}" }],
    access: { edit: "owner", ask: false }, createdBy: "u1", createdByName: "Alex", runs: [],
  };
  Object.assign(server.answers, {
    "/ai/info": async () => ({ available: true, automations: true, web: true, budget: null, usage: { open: 0, openMax: 2, usedDay: 0, perDay: 20, usedHour: 0, perHour: 10 } }),
    "/buttons/webhook-policy": async () => ({ weather: true }),
    "/databases": async () => ({ databases: [] }),
    "/automations/abc?runs=20": async () => ({
      automation,
      can: { edit: true, pause: true, turnOn: true, run: true, delete: true },
      reduced: false,
      nextRunAt: null,
      refs: { pages: {}, views: {}, people: {} },
    }),
  });
  return (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{editor}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe("the length of a closed routine", () => {
  // A saved routine of a database: bar, sentence, status line, tabs, seven rows, action row.
  const desktop = sizes.BAR + sizes.SENTENCE_LINES * sizes.SENTENCE_LINE + sizes.STATUS + sizes.TABS + 7 * sizes.ROW + sizes.ACTIONS;
  const onPhone = sizes.BAR + sizes.SENTENCE_LINES_PHONE * sizes.SENTENCE_LINE + sizes.STATUS + sizes.TABS_PHONE + 7 * sizes.ROW_PHONE + sizes.ACTIONS;

  it("fits the dialog on desktop and one screen on a phone", () => {
    expect(desktop).toBe(568);
    expect(desktop).toBeLessThanOrEqual(sizes.DIALOG_MAX);
    expect(onPhone).toBe(650);
    expect(onPhone).toBeLessThanOrEqual(sizes.PHONE_VISIBLE);
  });

  it("is what the components are drawn with", async () => {
    for (const small of [false, true]) {
      phone = small;
      const page = await draw(inApp(<RoutineEditor id="new" onClose={() => {}} />));
      expect(page.one("[data-overlay-bar]").style.height).toBe(`${sizes.BAR}px`);
      expect(page.one("[data-overlay-actions]").style.height).toBe(`${sizes.ACTIONS}px`);
      const rows = page.all("[data-routine-section]").map((row) => row.querySelectorAll("button")[0]!.style.height);
      expect(rows).toEqual(Array(6).fill(`${small ? sizes.ROW_PHONE : sizes.ROW}px`));
      const sentence = page.one("[data-routine-summary]");
      if (small) {
        // As high as its words, and never higher than counted above.
        expect(sentence.style.height).toBeFalsy();
        expect(sentence.getAttribute("class")).toContain(`line-clamp-${sizes.SENTENCE_LINES_PHONE}`);
      } else {
        expect(sentence.style.height).toBe(`${sizes.SENTENCE_LINES * sizes.SENTENCE_LINE}px`);
        expect(page.dialog().style.maxWidth).toBe(`${sizes.DIALOG_WIDTH}px`);
        expect(page.dialog().style.maxHeight).toBe(`min(${sizes.DIALOG_MAX}px, 100dvh - 4rem)`);
      }
      await act(async () => root!.unmount());
      root = null;
      await settled();
    }
  });
});

describe("a text that has no room", () => {
  /** What the page says of a text: it fits in `room` letters. */
  const roomFor = (room: number) => {
    const size = (whole: boolean) => ({
      configurable: true,
      get(this: FakeNode) {
        const drawn = this.children.length ? this.children[0]!.textContent : this.textContent;
        return whole ? drawn.length : Math.min(drawn.length, room);
      },
    });
    Object.defineProperties(FakeNode.prototype, { scrollWidth: size(true), clientWidth: size(false) });
  };
  afterEach(() => {
    delete (FakeNode.prototype as { scrollWidth?: number }).scrollWidth;
    delete (FakeNode.prototype as { clientWidth?: number }).clientWidth;
  });
  const row = (value: string) => (
    <SectionRow id="result" icon={<i />} title="Where the result goes" value={value} brief="New rows in Ideas" open={false} onToggle={() => {}} />
  );
  const header = (text: string, over: object = {}) => (
    <EditorHeader sentence={{ text, short: "Adds rows. Tells Kim.", left: null }} steady={false} height={{ current: 0 }} keepHeight={false} {...over} />
  );

  it("is drawn in fewer words in a closed row, and whole where it fits", async () => {
    roomFor(30);
    const page = await draw(row("New rows in Ideas. Changes nothing else."));
    expect(page.one("[data-routine-value]").textContent).toBe("New rows in Ideas");
    await act(async () => root!.unmount());
    root = null;
    const fits = await draw(row("New rows in a database"));
    expect(fits.one("[data-routine-value]").textContent).toBe("New rows in a database");
  });

  it("is the short sentence over the rows, the whole one staying for a pointer and a screen reader", async () => {
    roomFor(30);
    const whole = "Reads 1 page and adds rows. Tells you and Kim.";
    const page = await draw(header(whole));
    const line = page.one("[data-routine-summary]");
    const [seen, heard] = line.children;
    expect([seen!.textContent, seen!.getAttribute("aria-hidden")]).toEqual(["Adds rows. Tells Kim.", "true"]);
    expect([heard!.textContent, heard!.getAttribute("class")]).toEqual([whole, "sr-only"]);
    expect(line.getAttribute("title")).toBe(whole);
    // One line more, should the short one need it, and no fixed height that would leave a hole.
    expect([line.style.WebkitLineClamp, line.style.height, line.style.minHeight]).toEqual(["3", undefined, "22px"]);
  });

  it("is tried whole again when its width changes in the same layout, as when a phone is turned", async () => {
    let turn = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(changed: () => void) {
          const before = turn;
          turn = () => (before(), changed());
        }
        observe() {}
        disconnect() {}
      },
    );
    phone = true;
    let room = 60;
    Object.defineProperties(FakeNode.prototype, {
      clientWidth: { configurable: true, get: () => room },
      scrollWidth: {
        configurable: true,
        get(this: FakeNode) {
          return Math.max(room, (this.children[0] ?? this).textContent.length);
        },
      },
    });
    const [whole, value] = ["Reads 1 page and adds rows. Tells you and Kim.", "New rows in Ideas. Changes nothing else."];
    const page = await draw(
      <>
        {header(whole)}
        {row(value)}
      </>,
    );
    const seen = () => {
      const line = page.one("[data-routine-summary]");
      return [(line.children[0] ?? line).textContent, page.one("[data-routine-value]").textContent];
    };
    const at = (width: number) => act(async () => ((room = width), turn()));
    expect(seen()).toEqual([whole, value]);
    await at(30);
    expect(seen()).toEqual(["Adds rows. Tells Kim.", "New rows in Ideas"]);
    await at(60);
    expect(seen()).toEqual([whole, value]);
  });

  it("is not judged by the height a row open on a phone leaves it", async () => {
    roomFor(30);
    phone = true;
    const page = await draw(header("Reads 1 page and adds rows. Tells you and Kim.", { height: { current: 22 }, keepHeight: true }));
    expect(page.one("[data-routine-summary]").children).toHaveLength(0);
  });

  it("is judged at once by a header drawn anew over an opened row, whose owner keeps its height from the next moment on", async () => {
    roomFor(30);
    phone = true;
    function Owner({ sentence }: { sentence: { text: string; short: string; left: null } }) {
      const over = useRef(false);
      const [, again] = useState(false);
      useLayoutEffect(() => {
        over.current = true;
        again(true);
      }, []);
      return header(sentence.text, { sentence, height: { current: 22 }, keepHeight: over.current });
    }
    const seen = () => {
      const line = page.one("[data-routine-summary]");
      return (line.children[0] ?? line).textContent;
    };
    const page = await draw(<Owner sentence={{ text: "Reads 1 page and adds rows. Tells you and Kim.", short: "Adds rows. Tells Kim.", left: null }} />);
    expect(seen()).toBe("Adds rows. Tells Kim.");
    await page.redraw(<Owner sentence={{ text: "Reads 1 page and adds rows. Tells you and Sam.", short: "Adds rows. Tells Sam.", left: null }} />);
    expect(seen()).toBe("Adds rows. Tells Sam.");
  });

  it("stays the short sentence while a row is open on a phone and something is changed in it, until it can be measured again", async () => {
    roomFor(30);
    phone = true;
    const height = { current: 22 };
    const seen = () => {
      const line = page.one("[data-routine-summary]");
      return (line.children[0] ?? line).textContent;
    };
    const page = await draw(header("Reads 1 page and adds rows. Tells you and Kim.", { height }));
    expect(seen()).toBe("Adds rows. Tells Kim.");
    const open = (text: string, short: string) => header(text, { height: { current: 22 }, keepHeight: true, sentence: { text, short, left: null } });
    await page.redraw(open("Reads 1 page and adds rows. Tells you and Kim.", "Adds rows. Tells Kim."));
    expect(seen()).toBe("Adds rows. Tells Kim.");
    await page.redraw(open("Reads 1 page and adds rows. Tells you and Sam.", "Adds rows. Tells Sam."));
    expect(seen()).toBe("Adds rows. Tells Sam.");
    // The row is closed: what fits now is drawn whole.
    await page.redraw(header("Adds rows. Tells Sam.", { height, sentence: { text: "Adds rows. Tells Sam.", short: "Tells Sam.", left: null } }));
    expect(seen()).toBe("Adds rows. Tells Sam.");
  });
});

describe("the editor's frame", () => {
  it("draws the name, six closed rows and two buttons, and Cancel closes it", async () => {
    const close = vi.fn();
    const page = await draw(inApp(<RoutineEditor id="abc" onClose={close} />));
    expect(page.dialog().getAttribute("data-routine-editor")).toBe("abc");
    expect(page.all("[data-routine-name]")).toHaveLength(1);
    expect(page.all("[data-routine-section]").map((row) => [row.getAttribute("data-routine-section"), row.getAttribute("data-open")])).toEqual(
      ["when", "what", "read", "result", "told", "more"].map((id) => [id, "false"]),
    );
    expect(page.one("[data-overlay-actions]").querySelectorAll("button").map((b) => b.textContent)).toEqual([t("common.cancel"), t("common.save")]);
    await does(() => press(page.one("[data-routine-cancel]")));
    expect(close).toHaveBeenCalledTimes(1);
    expect(history.index).toBe(0);
  });
});

describe("a section row", () => {
  const row = (open: boolean, toggle = () => {}, left = false) => (
    <SectionRow id="when" icon={<i />} title="When" value="Every Monday at 08:00" left={left} open={open} onToggle={toggle}>
      <input aria-label="time" />
    </SectionRow>
  );

  it("closed, is one button with the value and draws no children", async () => {
    const toggle = vi.fn();
    const page = await draw(row(false, toggle));
    const button = page.one("[aria-expanded]");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(page.one("[data-routine-section='when']").getAttribute("data-open")).toBe("false");
    expect(page.one("[data-routine-value]").textContent).toBe("Every Monday at 08:00");
    expect(page.all("input")).toHaveLength(0);
    await does(() => press(button));
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  it("open, keeps its title and shows the children in place of the value", async () => {
    const page = await draw(row(true));
    expect(page.one("[aria-expanded]").getAttribute("aria-expanded")).toBe("true");
    expect(page.one("[data-routine-section='when']").getAttribute("data-open")).toBe("true");
    expect(page.one("[aria-expanded]").textContent).toBe("When");
    // The head is only as high as a finger, and the fields begin right under it.
    expect(page.one("[aria-expanded]").style.height).toBe(`${sizes.ROW_OPEN}px`);
    expect(page.one("input").parentNode!.getAttribute("class")!.split(" ")).toEqual(["px-3", "pb-3"]);
    expect(page.all("[data-routine-value]")).toHaveLength(0);
    expect(page.all("input")).toHaveLength(1);
  });

  it("shows a value that is still missing in amber, under the title on a phone", async () => {
    const amber = async () => (await draw(row(false, () => {}, true))).one("[data-routine-value]");
    expect((await amber()).getAttribute("class")).toContain("text-amber-700");
    await act(async () => root!.unmount());
    phone = true;
    const value = await amber();
    expect(value.parentNode!.getAttribute("class")).toContain("flex-col");
  });

  it("scrolls to the top of the overlay's body when it opens", async () => {
    const draws = (open: boolean) => <div data-overlay-body>{row(open)}</div>;
    const page = await draw(draws(false));
    const [body, section] = [page.one("[data-overlay-body]"), page.one("[data-routine-section]")];
    Object.assign(body, { getBoundingClientRect: () => ({ top: 100 }) });
    Object.assign(section, { getBoundingClientRect: () => ({ top: 340 }) });
    body.scrollTop = 20;
    await page.redraw(draws(true));
    expect(body.scrollTop).toBe(260);
  });

  it("scrolls once more when fields that load late make it higher, until the person has moved on", async () => {
    let grow = () => {};
    const observed = { on: 0, off: 0 };
    vi.stubGlobal(
      "ResizeObserver",
      class {
        // The closed row watches the width of its value too: that is another matter.
        fields = false;
        constructor(private changed: () => void) {}
        observe(el: FakeNode) {
          if (el.hasAttribute("data-routine-value")) return;
          this.fields = true;
          grow = this.changed;
          observed.on++;
        }
        disconnect() {
          if (this.fields) observed.off++;
        }
      },
    );
    const draws = (open: boolean) => <div data-overlay-body>{row(open)}</div>;
    const page = await draw(draws(false));
    const [body, section] = [page.one("[data-overlay-body]"), page.one("[data-routine-section]")];
    // As in a browser: the body scrolls no further than its end.
    let [at, end] = [0, 200];
    Object.defineProperty(body, "scrollTop", { get: () => at, set: (to: number) => (at = Math.min(to, end)) });
    Object.assign(body, { getBoundingClientRect: () => ({ top: 100 }) });
    Object.assign(section, { getBoundingClientRect: () => ({ top: 340 - at }) });
    await page.redraw(draws(true));
    expect([at, observed.on]).toEqual([200, 1]);
    // What closed above it must not have the browser move the body: that would look like the person scrolling.
    expect(body.style.overflowAnchor).toBe("none");
    end = 600;
    grow();
    expect(at).toBe(240);
    // Scrolled by the person: it stays there from now on.
    at = 300;
    grow();
    expect([at, observed.off]).toEqual([300, 1]);
    expect(body.style.overflowAnchor).toBe("");
    await page.redraw(draws(false));
    expect(observed.on).toBe(1);
  });
});

describe("the switch", () => {
  it("is a button, so that space and enter turn it as a press does", async () => {
    const change = vi.fn();
    const page = await draw(<Switch checked={false} onChange={change} label="Enabled" />);
    const button = page.one("[role='switch']");
    expect([button.nodeName, button.getAttribute("type")]).toEqual(["BUTTON", "button"]);
    expect([button.getAttribute("aria-checked"), button.getAttribute("aria-label")]).toEqual(["false", "Enabled"]);
    // The click a key press makes.
    await does(() => press(button, 0));
    expect(change).toHaveBeenLastCalledWith(true);
    await page.redraw(<Switch checked onChange={change} label="Enabled" />);
    expect(button.getAttribute("aria-checked")).toBe("true");
    await does(() => press(button));
    expect(change).toHaveBeenLastCalledWith(false);
  });

  it("does nothing while disabled", async () => {
    const change = vi.fn();
    const page = await draw(<Switch checked onChange={change} label="Enabled" disabled />);
    const button = page.one("[role='switch']");
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(() => press(button)).toThrow();
    expect(change).not.toHaveBeenCalled();
  });
});

describe("the state chip", () => {
  it("says its text in the colour of its tone", async () => {
    const page = await draw(<StateChip tone="amber" text="Paused" />);
    const chip = page.one("[data-tone='amber']");
    expect(chip.textContent).toBe("Paused");
    expect(chip.getAttribute("class")).toContain("bg-amber-100");
  });
});

describe("the overlay", () => {
  const frame = (props: Partial<Parameters<typeof Overlay>[0]>) => (
    <Overlay title="Ideas" bar={<span>name</span>} header={<p data-head>sentence</p>} footer={<button type="button">ok</button>} onClose={() => {}} {...props}>
      <p>rows</p>
    </Overlay>
  );

  it("is a modal dialog that Escape closes once", async () => {
    const close = vi.fn();
    const page = await draw(frame({ onClose: close }));
    expect([page.dialog().getAttribute("aria-modal"), page.dialog().getAttribute("aria-label")]).toEqual(["true", "Ideas"]);
    expect(page.dialog().contains(doc.activeElement)).toBe(true);
    await escape();
    await escape();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("closes on a press beside it on desktop only", async () => {
    for (const [small, times] of [
      [false, 1],
      [true, 0],
    ] as const) {
      phone = small;
      const close = vi.fn();
      const page = await draw(frame({ onClose: close }));
      const backdrop = page.dialog().parentNode!;
      const at = { clientWidth: 1000 };
      await does(() => propsOf(backdrop).onMouseDown({ target: at, currentTarget: at, clientX: 10 }));
      expect(close).toHaveBeenCalledTimes(times);
      await act(async () => root!.unmount());
      root = null;
      await settled();
    }
  });

  it("draws a back arrow only where there is somewhere to go back to, and calls that", async () => {
    const [close, back] = [vi.fn(), vi.fn()];
    const page = await draw(frame({ onClose: close }));
    expect(page.all("[data-overlay-back]")).toHaveLength(0);
    await page.redraw(frame({ onClose: close, onBack: back }));
    const arrow = page.one("[data-overlay-back]");
    expect(arrow.getAttribute("aria-label")).toBe(t("common.back"));
    await does(() => press(arrow));
    expect(back).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
    expect(history.index).toBe(0);
  });

  it("keeps the header in place, except on a phone that asks for it to scroll away", async () => {
    const inBody = (page: Awaited<ReturnType<typeof draw>>) => page.one("[data-overlay-body]").contains(page.one("[data-head]"));
    const page = await draw(frame({ headerScrolls: true }));
    expect(inBody(page)).toBe(false);
    await act(async () => root!.unmount());
    root = null;
    await settled();
    phone = true;
    const small = await draw(frame({ headerScrolls: true }));
    expect(inBody(small)).toBe(true);
    await small.redraw(frame({ headerScrolls: false }));
    expect(inBody(small)).toBe(false);
  });

  it("is as high as what a phone shows above its keyboard", async () => {
    phone = true;
    const page = await draw(frame({}));
    expect([page.dialog().style.height, page.dialog().style.top]).toEqual(["700px", "0"]);
    const change = (type: string, next: Partial<FakeViewport>) => does(() => void (Object.assign(viewport!, next), viewport!.dispatchEvent(new Event(type))));
    await change("resize", { height: 380 });
    expect(page.dialog().style.height).toBe("380px");
    await change("scroll", { offsetTop: 40 });
    expect(page.dialog().style.top).toBe("40px");
    // Zoomed in with two fingers: magnified, not squeezed.
    await change("resize", { scale: 2, height: 190, offsetTop: 90 });
    expect([page.dialog().style.height, page.dialog().style.top]).toEqual(["380px", "0"]);
  });

  it("scrolls its body so that a focused field stays above the keyboard", async () => {
    phone = true;
    const page = await draw(
      <Overlay title="Ideas" onClose={() => {}}>
        <input aria-label="task" />
      </Overlay>,
    );
    const [body, field] = [page.one("[data-overlay-body]"), page.one("input")];
    // The body ends where the frame does, less the bar above it and the buttons below.
    const bottom = () => parseInt(String(page.dialog().style.height)) - 60;
    // Where the field is in what the body holds, and how high it is.
    let [at, high] = [380, 40];
    Object.assign(body, { getBoundingClientRect: () => ({ top: 56, bottom: bottom() }) });
    Object.assign(field, { getBoundingClientRect: () => ({ top: at - body.scrollTop, bottom: at + high - body.scrollTop }) });
    const shows = (height: number) => does(() => void (Object.assign(viewport!, { height }), viewport!.dispatchEvent(new Event("resize"))));
    // Without the focus on it, nothing moves.
    await shows(600);
    await shows(364);
    expect(body.scrollTop).toBe(0);
    await shows(700);
    field.focus();
    await shows(364);
    expect(body.scrollTop).toBe(420 - 304);
    // More room again: it stays as it is.
    await shows(700);
    expect(body.scrollTop).toBe(116);
    // Above the body: brought down to its top.
    [at, body.scrollTop] = [100, 200];
    await shows(364);
    expect(body.scrollTop).toBe(44);
    // Higher than what is left: no further up than its own top.
    await shows(700);
    [at, high, body.scrollTop] = [100, 500, 0];
    await shows(364);
    expect(body.scrollTop).toBe(44);
  });

  it("brings the head of the open row to the top for a field in it, where that still shows the field", async () => {
    phone = true;
    const page = await draw(
      <Overlay title="Ideas" onClose={() => {}}>
        <SectionRow id="what" icon={<i />} title="What it does" value="" open onToggle={() => {}}>
          <textarea aria-label="task" />
        </SectionRow>
      </Overlay>,
    );
    const [body, row, field] = [page.one("[data-overlay-body]"), page.one("[data-routine-section]"), page.one("textarea")];
    const bottom = () => parseInt(String(page.dialog().style.height)) - 60;
    // The sentence and the tabs take 110 px above the row; the field is as far down in the row as the test says.
    const head = 56 + 110;
    let down = 150;
    Object.assign(body, { getBoundingClientRect: () => ({ top: 56, bottom: bottom() }) });
    Object.assign(row, { getBoundingClientRect: () => ({ top: head - body.scrollTop }) });
    Object.assign(field, { getBoundingClientRect: () => ({ top: head + down - body.scrollTop, bottom: head + down + 112 - body.scrollTop }) });
    const shows = (height: number) => does(() => void (Object.assign(viewport!, { height }), viewport!.dispatchEvent(new Event("resize"))));
    field.focus();
    body.scrollTop = 0;
    await shows(500);
    expect(body.scrollTop).toBe(110);
    // Too far down in the row: only as far as the field needs, which is past the row's head.
    await shows(700);
    [down, body.scrollTop] = [400, 0];
    await shows(500);
    expect(body.scrollTop).toBe(head + 400 + 112 - 440);
  });

  it("takes the whole height where the browser doesn't say what is visible", async () => {
    phone = true;
    viewport = undefined;
    const page = await draw(frame({}));
    expect(page.dialog().style.height).toBe("100dvh");
  });

  it("is closed by the browser's Back, and leaves the history as it found it", async () => {
    const at: number[] = [];
    await draw(frame({ onClose: () => at.push(history.index) }));
    // Its own entry, at the same address and with what the router keeps.
    expect([history.index, history.href, history.state.idx]).toEqual([1, "http://app/routines", 0]);
    await browserBack();
    expect(at).toEqual([0]);
  });

  it("takes its entry out of the history before it says it closed", async () => {
    const at: number[] = [];
    await draw(frame({ onClose: () => at.push(history.index) }));
    await escape();
    expect(at).toEqual([0]);
  });

  it("takes its entry with it when it is taken away", async () => {
    const page = await draw(frame({}));
    await page.redraw(<p />);
    expect(history.index).toBe(0);
  });

  it("has one entry when drawn twice at once, and stays open", async () => {
    const close = vi.fn();
    await draw(<StrictMode>{frame({ onClose: close })}</StrictMode>);
    expect([history.index, history.entries.length]).toEqual([1, 2]);
    expect(close).not.toHaveBeenCalled();
  });

  it("asks before the person leaves, and stays when the answer is no", async () => {
    let yes = false;
    const [close, back] = [vi.fn(), vi.fn()];
    const asked = vi.fn(async () => yes);
    const page = await draw(frame({ onClose: close, onBack: back, canClose: asked }));
    await escape();
    await does(() => press(page.one("[data-overlay-back]")));
    await browserBack();
    expect(asked).toHaveBeenCalledTimes(3);
    expect(back).not.toHaveBeenCalled();
    // Back took the entry: it is there again for the next time.
    expect(history.index).toBe(1);
    yes = true;
    await browserBack();
    expect(back).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
    expect(history.index).toBe(0);
  });

  it.each([
    ["Escape", escape],
    ["the browser's Back", browserBack],
  ])("goes one step back by %s where there is one", async (_way, leave) => {
    const [close, back] = [vi.fn(), vi.fn()];
    await draw(frame({ onClose: close, onBack: back }));
    await leave();
    expect([back.mock.calls.length, close.mock.calls.length, history.index]).toEqual([1, 0, 0]);
  });

  it("is closed by a press beside it, also where there is a step back", async () => {
    const [close, back] = [vi.fn(), vi.fn()];
    const page = await draw(frame({ onClose: close, onBack: back }));
    const at = { clientWidth: 1000 };
    await does(() => propsOf(page.dialog().parentNode!).onMouseDown({ target: at, currentTarget: at, clientX: 10 }));
    expect([back.mock.calls.length, close.mock.calls.length]).toEqual([0, 1]);
  });

  it("takes the focus itself, not its first field", async () => {
    const page = await draw(frame({ bar: <input aria-label="name" /> }));
    expect(doc.activeElement).toBe(page.dialog());
  });

  it("asks before a link in it leads to another page, whose Back then finds no trace of the overlay", async () => {
    let yes = false;
    const asked = vi.fn(async () => yes);
    await draw(frame({ canClose: asked }));
    await does(() => goToPage("http://app/page/rules"));
    expect([asked.mock.calls.length, history.href, history.index]).toEqual([1, "http://app/routines", 1]);
    yes = true;
    await does(() => goToPage("http://app/page/rules"));
    expect(history.entries.map((e) => e.href)).toEqual(["http://app/routines", "http://app/page/rules"]);
    expect(history.index).toBe(1);
  });

  it("closes for a link to the page under it", async () => {
    const close = vi.fn();
    await draw(frame({ onClose: close }));
    await does(() => goToPage("http://app/routines"));
    expect(close).toHaveBeenCalledTimes(1);
    expect(history.index).toBe(0);
  });

  it("closes for a link to the page under it, and not one step back, which would leave that page covered", async () => {
    let yes = false;
    const [close, back] = [vi.fn(), vi.fn()];
    const asked = vi.fn(async () => yes);
    await draw(frame({ onClose: close, onBack: back, canClose: asked }));
    await does(() => goToPage("http://app/routines"));
    expect([asked.mock.calls.length, close.mock.calls.length, back.mock.calls.length, history.index]).toEqual([1, 0, 0, 1]);
    yes = true;
    await does(() => goToPage("http://app/routines"));
    expect([asked.mock.calls.length, close.mock.calls.length, back.mock.calls.length, history.index]).toEqual([2, 1, 0, 0]);
  });

  it("leaves links alone once it is gone", async () => {
    const page = await draw(frame({ canClose: () => false }));
    await page.redraw(<p />);
    await does(() => goToPage("http://app/page/rules"));
    expect(history.href).toBe("http://app/page/rules");
  });

  it("lets its owner close it without a question, and change the address under it", async () => {
    const close = vi.fn();
    const handle: { current: OverlayHandle | null } = { current: null };
    await draw(frame({ onClose: close, canClose: () => false, handle }));
    await does(() => handle.current!.navigate(() => history.replaceState({ idx: 0 }, "", "http://app/routines/a1")));
    expect([history.index, history.entries.map((e) => e.href)]).toEqual([1, ["http://app/routines/a1", "http://app/routines/a1"]]);
    expect(close).not.toHaveBeenCalled();
    await does(() => handle.current!.close());
    expect(close).toHaveBeenCalledTimes(1);
    expect(history.index).toBe(0);
  });

  it("closes all the same when its owner changes the address and closes it at once", async () => {
    const [close, then] = [vi.fn(), vi.fn()];
    const handle: { current: OverlayHandle | null } = { current: null };
    const move = (to: string) => () => history.replaceState({ idx: 0 }, "", `http://app/routines/${to}`);
    await draw(frame({ onClose: close, handle }));
    await does(() => {
      handle.current!.navigate(move("a1"));
      handle.current!.navigate(move("a2"));
      handle.current!.close(then);
    });
    expect(then).toHaveBeenCalledTimes(1);
    expect([history.index, history.href]).toEqual([0, "http://app/routines/a2"]);
  });

  it("closes with its animation while a browser that is slow to go back still changes the address", async () => {
    const back = history.back.bind(history);
    history.back = () => void setTimeout(back, 5);
    const close = vi.fn();
    const handle: { current: OverlayHandle | null } = { current: null };
    await draw(frame({ onClose: close, handle }));
    await does(() => {
      handle.current!.navigate(() => history.replaceState({ idx: 0 }, "", "http://app/routines/a1"));
      handle.current!.close();
    });
    await settled();
    expect(close).toHaveBeenCalledTimes(1);
    expect(history.index).toBe(0);
  });

  it("goes back once when its back arrow is pressed twice", async () => {
    const back = vi.fn();
    const page = await draw(frame({ onBack: back }));
    await does(() => {
      press(page.one("[data-overlay-back]"));
      press(page.one("[data-overlay-back]"));
    });
    expect(back).toHaveBeenCalledTimes(1);
    expect(history.index).toBe(0);
  });

  it("is not closed by a way to another address", async () => {
    const close = vi.fn();
    await draw(frame({ onClose: close }));
    await does(() => {
      history.pushState(null, "", "http://app/account");
      window.dispatchEvent(new Event("popstate"));
    });
    expect(close).not.toHaveBeenCalled();
  });
});

describe("what this server offers", () => {
  const info = { available: true, automations: true, web: true, budget: null, usage: { open: 0, openMax: 2, usedHour: 0, perHour: 10, usedDay: 0, perDay: 20 } };
  const answer = <T,>() => {
    let give!: (value: T) => void;
    const promise = new Promise<T>((done) => (give = done));
    return { give, promise };
  };
  let seen: (Offers | undefined)[];
  function Probe() {
    seen.push(useOffers());
    return null;
  }
  const probe = () => {
    seen = [];
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return draw(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    );
  };

  it("is unknown until both have answered", async () => {
    const [ai, policy] = [answer<object>(), answer<object>()];
    server.answers = { "/ai/info": () => ai.promise, "/buttons/webhook-policy": () => policy.promise };
    await probe();
    expect(seen.at(-1)).toBeUndefined();
    await does(() => ai.give(info));
    expect(seen.at(-1)).toBeUndefined();
    await does(() => policy.give({ weather: true }));
    expect(seen.at(-1)).toEqual({ ai: true, web: true, weather: true, aiOff: false });
  });

  it("has no AI for routines where the server offers none to them", async () => {
    server.answers = {
      "/ai/info": async () => ({ ...info, automations: false, web: false }),
      "/buttons/webhook-policy": async () => ({ weather: false }),
    };
    await probe();
    expect(seen.at(-1)).toEqual({ ai: false, web: false, weather: false, aiOff: true });
  });

  it("has none either where the server knows nothing of AI", async () => {
    server.answers = {
      "/ai/info": async () => Promise.reject(new ApiError(404, "not_found", "Not found")),
      "/buttons/webhook-policy": async () => ({ weather: true }),
    };
    await probe();
    expect(seen.at(-1)).toEqual({ ai: false, web: false, weather: true, aiOff: true });
  });

  it("hides nothing for a request that fails, and does not say that AI is off", async () => {
    server.answers = {
      "/ai/info": async () => Promise.reject(new Error("down")),
      "/buttons/webhook-policy": async () => Promise.reject(new Error("down")),
    };
    await probe();
    expect(seen.at(-1)).toEqual({ ai: true, web: true, weather: true, aiOff: false });
  });

  it("never asks for the AI for a guest", async () => {
    server.role = "guest";
    server.answers = { "/buttons/webhook-policy": async () => ({ weather: true }) };
    await probe();
    expect(seen.at(-1)).toEqual({ ai: false, web: false, weather: true, aiOff: false });
    expect(server.asked).toEqual(["/buttons/webhook-policy"]);
  });
});
