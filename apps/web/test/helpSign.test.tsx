import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDocument, FakeNode, inSight, press, propsOf } from "./fakeDom";

// The sign that long explanations wait behind: when it opens, when it closes, and where its text stands.

import { CheckSetting, HelpSign, LineWithHelp, MoreSettings, NamedField, WithHelp } from "../src/components/HelpSign";
import { openDialog } from "../src/lib/dialogFocus";

let page: FakeDocument;
let root: { render: (node: ReactNode) => void; unmount: () => void };
/** Where the sign is on the screen, and how large its text is. */
let at: { left: number; right: number; top: number; bottom: number };
let size: { width: number; height: number };
/** Tells the sign whether it is in sight, as the browser does. */
let seen: ((states: { isIntersecting: boolean }[]) => void) | null;
let topLayer: string[];

const PHONE = { width: 360, height: 640 };
const sign = (i = 0) => page.body.querySelectorAll("[data-help-sign]")[i]!;
const text = (i = 0) => page.body.querySelectorAll("[data-help-text]")[i]!;
const open = (i = 0) => {
  const shown = !text(i).hasAttribute("hidden");
  expect(sign(i).getAttribute("aria-expanded")).toBe(String(shown));
  return shown;
};
const does = (fn: () => void) => act(async () => fn());
/** What React hears at the sign and its text together. */
const around = (i = 0) => propsOf(sign(i).parentNode!);
const enter = (pointerType = "mouse", i = 0) => does(() => around(i).onPointerEnter({ pointerType }));
const leave = (pointerType = "mouse", i = 0) => does(() => around(i).onPointerLeave({ pointerType }));
const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
const tab = (i = 0) =>
  does(() => {
    sign(i).focus();
    propsOf(sign(i)).onFocus({ currentTarget: sign(i) });
  });
const blur = (to: FakeNode | null, i = 0) => does(() => around(i).onBlur({ currentTarget: sign(i).parentNode, relatedTarget: to }));
const key = async (name: string) => {
  const e = Object.assign(new Event("keydown", { cancelable: true }), { key: name });
  await does(() => void window.dispatchEvent(e));
  return e;
};
const pressAt = (target: FakeNode) => {
  const e = new Event("pointerdown");
  Object.defineProperty(e, "target", { value: target });
  return does(() => void window.dispatchEvent(e));
};
const place = () => ({ left: parseFloat(String(text().style.left)), top: parseFloat(String(text().style.top)), most: parseFloat(String(text().style.maxHeight)) });

beforeEach(async () => {
  vi.useFakeTimers();
  page = new FakeDocument();
  at = { left: 100, right: 124, top: 200, bottom: 224 };
  size = { width: 320, height: 90 };
  seen = null;
  topLayer = [];
  Object.assign(FakeNode.prototype, {
    getBoundingClientRect: () => at,
    showPopover: () => topLayer.push("in"),
    hidePopover: () => topLayer.push("out"),
  });
  Object.defineProperty(FakeNode.prototype, "offsetWidth", { configurable: true, get: () => size.width });
  Object.defineProperty(FakeNode.prototype, "offsetHeight", { configurable: true, get: () => size.height });
  vi.stubGlobal("document", page);
  // On their way down to an element, events pass the window first, and there those that listen for that (`capture`).
  const [down, up] = [new EventTarget(), new EventTarget()];
  const way = (how?: boolean | { capture?: boolean }) => ((typeof how === "object" ? how.capture : how) ? down : up);
  vi.stubGlobal("window", {
    document: page,
    innerWidth: 1200,
    innerHeight: 800,
    addEventListener: (type: string, fn: () => void, how?: boolean) => way(how).addEventListener(type, fn),
    removeEventListener: (type: string, fn: () => void, how?: boolean) => way(how).removeEventListener(type, fn),
    dispatchEvent: (e: Event) => (down.dispatchEvent(e), e.cancelBubble || up.dispatchEvent(e)),
  });
  vi.stubGlobal("IntersectionObserver", class { constructor(told: typeof seen) { seen = told; } observe() {} disconnect() { seen = null; } });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const { createRoot } = await import("react-dom/client");
  root = createRoot(page.body.appendChild(page.createElement("div")) as unknown as Element);
});
afterEach(async () => {
  await act(async () => root.unmount());
  for (const added of ["getBoundingClientRect", "showPopover", "hidePopover", "offsetWidth", "offsetHeight"]) delete (FakeNode.prototype as unknown as Record<string, unknown>)[added];
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const two = (
  <>
    <HelpSign about="Webhooks">Off, the server calls none.</HelpSign>
    <HelpSign about="Weather">Off, the widget says so.</HelpSign>
    <button data-elsewhere />
  </>
);
const elsewhere = () => page.body.querySelector("[data-elsewhere]")!;

describe("the help sign", () => {
  it("is a button that says what it is about and whether it is open, and has its text as its description at all times", async () => {
    await does(() => root.render(two));
    expect(sign().getAttribute("aria-label")).toBe("More about “Webhooks”");
    expect(sign().getAttribute("type")).toBe("button");
    expect(sign().getAttribute("aria-describedby")).toBe(text().getAttribute("id"));
    expect(text().textContent).toBe("Off, the server calls none.");
    expect([open(0), open(1)]).toEqual([false, false]);
    expect(inSight(page.body)).toBe("");
    // Right after the button: its links are the next stop, also in a dialog.
    expect(sign().nextElementSibling).toBe(text());
  });

  it("is large enough for a mouse and for a finger", async () => {
    await does(() => root.render(two));
    expect(sign().getAttribute("class")!.split(" ")).toEqual(expect.arrayContaining(["size-6", "touch:size-10"]));
    // It reaches over the line below, which would take the press otherwise, and turn the setting.
    expect(sign().parentNode!.getAttribute("class")!.split(" ")).toContain("relative");
  });

  it("opens when the mouse has rested on it, and lets the mouse go into the text", async () => {
    await does(() => root.render(two));
    await enter();
    await wait(300);
    expect(open()).toBe(false);
    await wait(150);
    expect(open()).toBe(true);
    await leave();
    await wait(100);
    await enter();
    await wait(1000);
    expect(open()).toBe(true);
    await leave();
    await wait(200);
    expect(open()).toBe(false);
  });

  it("doesn't open under a mouse that only passes, nor by itself under a finger", async () => {
    await does(() => root.render(two));
    await enter();
    await wait(200);
    await leave();
    await wait(1000);
    expect(open()).toBe(false);
    await enter("touch");
    await wait(1000);
    expect(open()).toBe(false);
    await does(() => press(sign()));
    await leave("touch");
    await wait(1000);
    expect(open()).toBe(true);
  });

  it("stays after a press, with the mouse elsewhere, until the next press", async () => {
    await does(() => root.render(two));
    await enter();
    await wait(500);
    // Open under the mouse already: the press keeps it.
    await does(() => press(sign()));
    await leave();
    await wait(1000);
    expect(open()).toBe(true);
    await does(() => press(sign()));
    expect(open()).toBe(false);
  });

  it("stays once something in it was pressed, so that its words can be marked", async () => {
    await does(() => root.render(two));
    await enter();
    await wait(500);
    await does(() => propsOf(text()).onPointerDown({}));
    // The press takes the focus into the text.
    expect(text().getAttribute("tabindex")).toBe("-1");
    await blur(text());
    await leave();
    await wait(1000);
    expect(open()).toBe(true);
    await pressAt(text());
    expect(open()).toBe(true);
    await pressAt(elsewhere());
    expect(open()).toBe(false);
  });

  it("opens as the keyboard comes to it, and closes as it goes on", async () => {
    await does(() => root.render(two));
    await tab();
    expect(open()).toBe(true);
    // A mouse that passes over it doesn't close it.
    await enter();
    await leave();
    await wait(1000);
    expect(open()).toBe(true);
    await does(() => press(sign(), 0));
    expect(open()).toBe(false);
    await does(() => press(sign(), 0));
    expect(open()).toBe(true);
    await blur(elsewhere());
    expect(open()).toBe(false);
  });

  it("is never open twice", async () => {
    await does(() => root.render(two));
    await does(() => press(sign(0)));
    await enter("mouse", 1);
    await wait(500);
    expect([open(0), open(1)]).toEqual([false, true]);
  });

  it("closes at Escape, and nothing around it does", async () => {
    await does(() => root.render(<div role="dialog" data-dialog tabIndex={-1}>{two}</div>));
    const leaves = vi.fn();
    const done = openDialog(page.body.querySelector("[data-dialog]") as unknown as HTMLElement, leaves, () => {});
    await tab();
    const e = await key("Escape");
    expect([open(), leaves.mock.calls.length, e.defaultPrevented]).toEqual([false, 0, true]);
    expect(page.activeElement).toBe(sign());
    await key("Escape");
    expect(leaves).toHaveBeenCalledTimes(1);
    done();
  });

  it("gives the focus back from a link in its text at Escape", async () => {
    await does(() => root.render(<HelpSign about="Keys">See <a href="https://example.org">the guide</a>.</HelpSign>));
    await tab();
    page.body.querySelector("a")!.focus();
    await blur(page.body.querySelector("a"));
    expect(open()).toBe(true);
    await key("Escape");
    expect(page.activeElement).toBe(sign());
    expect(open()).toBe(false);
  });

  it("stands under the sign, or over it where there is more room, and never leaves the window", async () => {
    await does(() => root.render(two));
    await does(() => press(sign()));
    expect(place()).toEqual({ left: 100, top: 228, most: 800 - 224 - 12 });
    // At the lower end of a phone, near its right edge.
    Object.assign(window, { innerWidth: PHONE.width, innerHeight: PHONE.height });
    at = { left: 320, right: 344, top: 580, bottom: 604 };
    await does(() => void window.dispatchEvent(new Event("resize")));
    expect(place()).toEqual({ left: PHONE.width - 320 - 8, top: 580 - 90 - 4, most: 580 - 12 });
    // In a low window it is no higher than the room there is.
    Object.assign(window, { innerHeight: 300 });
    at = { left: 20, right: 44, top: 60, bottom: 84 };
    await does(() => void window.dispatchEvent(new Event("resize")));
    expect(place()).toEqual({ left: 20, top: 88, most: 300 - 84 - 12 });
  });

  it("scrolls with the arrow keys where the window is too low for it, and leaves them to the page otherwise", async () => {
    await does(() => root.render(two));
    await tab();
    // As a browser does, it stops at the end.
    let top = 0;
    Object.defineProperty(text(), "scrollTop", { configurable: true, get: () => top, set: (to: number) => void (top = Math.max(0, Math.min(60, to))) });
    expect([(await key("ArrowDown")).defaultPrevented, top]).toEqual([true, 40]);
    expect([(await key("ArrowDown")).defaultPrevented, top]).toEqual([true, 60]);
    expect([(await key("ArrowDown")).defaultPrevented, top]).toEqual([false, 60]);
    expect([(await key("ArrowUp")).defaultPrevented, top]).toEqual([true, 20]);
    expect(open()).toBe(true);
    // Open under the mouse, with the keyboard elsewhere: the keys are not its own.
    await blur(elsewhere());
    elsewhere().focus();
    await enter();
    await wait(500);
    expect(open()).toBe(true);
    expect([(await key("ArrowUp")).defaultPrevented, top]).toEqual([false, 20]);
  });

  it("begins at the right where lines run to the left", async () => {
    Object.assign(page.documentElement, { dir: "rtl" });
    at = { left: 900, right: 924, top: 200, bottom: 224 };
    await does(() => root.render(two));
    await does(() => press(sign()));
    expect(place().left).toBe(924 - 320);
  });

  it("goes along as the page scrolls, and closes once it is out of sight, but not before it has been in sight", async () => {
    await does(() => root.render(two));
    await tab();
    // The page is still scrolling to it.
    await does(() => seen!([{ isIntersecting: false }]));
    expect(open()).toBe(true);
    at = { ...at, top: 100, bottom: 124 };
    await does(() => void window.dispatchEvent(new Event("scroll")));
    expect(place().top).toBe(128);
    await does(() => seen!([{ isIntersecting: true }]));
    await does(() => seen!([{ isIntersecting: false }]));
    expect(open()).toBe(false);
  });

  it("lies in the browser's top layer while it is open", async () => {
    await does(() => root.render(two));
    expect(text().getAttribute("popover")).toBe("manual");
    await does(() => press(sign()));
    await does(() => press(sign()));
    expect(topLayer).toEqual(["in", "out"]);
  });

  it("forgets its timer when it goes", async () => {
    await does(() => root.render(two));
    await enter();
    await does(() => root.render(<p />));
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("what it stands beside", () => {
  it("has no sign without a longer help", async () => {
    await does(() => root.render(<WithHelp about="Fonts"><h2>Fonts</h2></WithHelp>));
    expect(page.body.querySelectorAll("[data-help-sign]")).toHaveLength(0);
  });

  it("is the last word of a line, which takes it along to the next line", async () => {
    await does(() => root.render(<p><LineWithHelp about="Graph" text="Each dot is a page." more="Hover it." /></p>));
    expect(inSight(page.body)).toBe("Each dot is a page. ");
    expect(sign().parentNode!.parentNode!.getAttribute("class")).toBe("whitespace-nowrap");
    expect(inSight(sign().parentNode!.parentNode!)).toBe("page. ");
    expect(text().getAttribute("class")!.split(" ")).toContain("whitespace-normal");
  });

  it("is a setting whose name and line turn it, with the sign in neither", async () => {
    const change = vi.fn();
    await does(() => root.render(<CheckSetting label="Webhooks" help="On, the server calls them." more="Off, it calls none." checked onChange={change} data-setting />));
    const box = page.body.querySelector("[data-setting]")!;
    const labels = page.body.querySelectorAll("label");
    expect(labels.map((l) => [l.getAttribute("for") === box.getAttribute("id"), l.textContent])).toEqual([[true, "Webhooks"], [true, "On, the server calls them."]]);
    expect([box.getAttribute("aria-labelledby"), box.getAttribute("aria-describedby")]).toEqual(labels.map((l) => l.getAttribute("id")));
    expect(sign().closest("label")).toBeNull();
    expect(inSight(page.body)).toBe("WebhooksOn, the server calls them.");
  });

  it("is a setting with its name alone, where nothing is said of it", async () => {
    await does(() => root.render(<CheckSetting label="Webhooks" data-setting />));
    expect(page.body.querySelectorAll("label").map((l) => l.textContent)).toEqual(["Webhooks"]);
    expect(page.body.querySelector("[data-setting]")!.hasAttribute("aria-describedby")).toBe(false);
  });
});

describe("a field with its name, its line and its sign", () => {
  it("is called by its name alone, and described by the line", async () => {
    await does(() => root.render(<NamedField label="Sender" line="Your provider must allow it." more="The name and address."><input data-field /></NamedField>));
    const field = page.body.querySelector("[data-field]")!;
    const label = page.body.querySelector("label")!;
    expect([label.textContent, label.getAttribute("for") === field.getAttribute("id")]).toEqual(["Sender", true]);
    expect(sign().closest("label")).toBeNull();
    expect(page.body.querySelectorAll("p").find((p) => p.getAttribute("id") === field.getAttribute("aria-describedby"))!.textContent).toBe("Your provider must allow it.");
  });

  it("has neither where nothing is to say", async () => {
    await does(() => root.render(<NamedField label="Port"><input data-field /></NamedField>));
    expect(inSight(page.body)).toBe("Port");
    expect(page.body.querySelectorAll("[data-help-sign]")).toHaveLength(0);
    expect(page.body.querySelector("[data-field]")!.hasAttribute("aria-describedby")).toBe(false);
  });
});

describe("what is rarely needed", () => {
  const fold = () => page.body.querySelector("[data-more-settings]")!;
  const isOpen = () => propsOf(fold()).open as boolean;

  it("is folded, and says how many settings there are and how many of them are in use", async () => {
    await does(() => root.render(<MoreSettings count={3} set={1}><p>Port</p></MoreSettings>));
    expect(isOpen()).toBe(false);
    expect(page.body.querySelector("summary")!.textContent).toBe("More (3)· in use: 1");
  });

  it("opens for what has to be seen, and for a field that the browser doesn't accept", async () => {
    await does(() => root.render(<MoreSettings count={1}><p>Key</p></MoreSettings>));
    await does(() => root.render(<MoreSettings count={1} opened><p>Key</p></MoreSettings>));
    expect(isOpen()).toBe(true);
    // At once: the browser goes to that field right after it has told of it.
    const element = { open: false };
    propsOf(fold()).onInvalidCapture({ currentTarget: element });
    expect(element.open).toBe(true);
  });
});
