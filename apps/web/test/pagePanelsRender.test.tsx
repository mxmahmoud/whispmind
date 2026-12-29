import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PagePanels } from "../src/plugins/PagePanels";
import { askedPanel, askForPanel, type HostPage } from "../src/plugins/hostPages";
import { FakeDocument, press, propsOf } from "./fakeDom";
import { turns } from "./settled";

const alerts = vi.hoisted(() => [] as string[]);
vi.mock("../src/lib/confirm", () => ({ showAlert: async (text: string) => void alerts.push(text) }));

const host: HostPage = { pageId: "p1", title: "Row", canEdit: true, text: () => "body", insert: () => {}, typing: false };
const all = [{ id: "chat", panel: { label: "Chat", icon: "x", render: () => null } }] as unknown as Parameters<typeof PagePanels>[0]["all"];

describe("the round buttons of plugins", () => {
  it("do not close a row peek when clicked, and are drawn in the peek's layer (after it, so above it)", () => {
    const out = renderToStaticMarkup(<PagePanels all={all} host={host} pages={[host]} touch={false} />);
    // The peek closes on a click outside it, except on what carries this mark.
    expect(out).toMatch(/<div data-peek-keep="[^"]*" class="[^"]*\bz-40\b/);
    expect(out).toContain('data-page-panel="chat"');
  });

  it("leave the corner to the page's comments, whose Send is there, and are raised for a peek only", () => {
    const out = renderToStaticMarkup(<PagePanels all={all} host={host} pages={[host]} touch={false} />).replaceAll("&amp;", "&");
    const layer = /<div data-peek-keep="[^"]*" class="([^"]*)"/.exec(out)![1]!.split(" ");
    expect(layer).toContain("[body:has([data-comments-panel])_&]:hidden");
    expect(layer).toContain("[body:has([data-row-peek])_&]:z-40");
    // Under the backdrop of the sidebar on a phone, and under any panel (z-40), when no row is peeked.
    expect(layer).toContain("z-30");
    expect(layer).not.toContain("z-40");
  });

  it("say what their dot is for: something new, or work that goes on", () => {
    const name = (badge: boolean | "working") => {
      const panels = [{ id: "chat", panel: { ...all[0]!.panel, badge: () => badge } }] as typeof all;
      const out = renderToStaticMarkup(<PagePanels all={panels} host={host} pages={[host]} touch={false} />);
      return [/aria-label="([^"]*)"/.exec(out)![1], out.includes("data-panel-badge")];
    };
    expect(name(false)).toEqual(["Chat", false]);
    expect(name(true)).toEqual(["Chat: something new", true]);
    expect(name("working")).toEqual(["Chat: at work", true]);
  });

  it("show nothing where no panel applies", () => {
    expect(renderToStaticMarkup(<PagePanels all={all} host={null} pages={[]} touch={false} />)).toBe("");
  });
});

describe("a panel that an address asks for", () => {
  /** Draws the panels there are at each moment, and lets time pass. */
  async function shown(run: (at: { draw: (panels: typeof all, page: HostPage | null, complete?: boolean, unknown?: string[]) => Promise<void>; wait: (ms: number) => Promise<void>; open: () => boolean }) => Promise<void>) {
    const doc = new FakeDocument();
    vi.useFakeTimers();
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (id: number) => clearTimeout(id) }));
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    alerts.length = 0;
    const { createRoot } = await import("react-dom/client");
    const box = doc.body.appendChild(doc.createElement("div"));
    const root = createRoot(box as unknown as Element);
    try {
      await run({
        draw: (panels, page, complete, unknown) => act(async () => root.render(<PagePanels all={panels} unknown={unknown} complete={complete} host={page} pages={page ? [page] : []} touch={false} />)),
        wait: (ms) => act(async () => void (await vi.advanceTimersByTimeAsync(ms))),
        open: () => !!box.querySelector("[data-panel-size]"),
      });
      await act(async () => root.unmount());
    } finally {
      askForPanel(null);
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  }
  const chat = { label: "Chat", scope: "app", keepOpen: () => false, render: () => "Hello" };
  const panels = [{ id: "assistant", panel: chat }] as unknown as typeof all;

  it("opens beside the page that comes, once", () =>
    shown(async ({ draw, wait, open }) => {
      askForPanel("assistant");
      await draw([], null);
      await wait(1000);
      await draw(panels, null);
      await wait(1000);
      expect(open()).toBe(false);
      await draw(panels, host);
      await wait(1);
      expect([open(), askedPanel(), alerts]).toEqual([true, null, []]);
    }));

  it("opens on a screen without a page too", () =>
    shown(async ({ draw, wait, open }) => {
      askForPanel("assistant");
      await draw(panels, null);
      await wait(3100);
      expect(open()).toBe(true);
    }));

  it("says so at once when the plugins are there without it", () =>
    shown(async ({ draw, wait, open }) => {
      askForPanel("assistant");
      await draw([], host);
      await wait(500);
      expect(alerts).toEqual([]);
      await draw([], host, true);
      await wait(1);
      expect([open(), alerts, askedPanel()]).toEqual([false, ["The assistant isn't set up on this server."], null]);
    }));

  it("says that the assistant can't be reached while its server hasn't said whether there is one", () =>
    shown(async ({ draw, wait, open }) => {
      askForPanel("assistant");
      await draw([], host, true, ["assistant"]);
      await wait(1);
      expect([open(), alerts, askedPanel()]).toEqual([false, ["The assistant can't be reached just now."], null]);
    }));

  it("says so when there is no assistant, and nothing about any other", () =>
    shown(async ({ draw, wait, open }) => {
      askForPanel("assistant");
      await draw([], host);
      await wait(9000);
      expect(alerts).toEqual([]);
      await wait(1100);
      expect([open(), alerts, askedPanel()]).toEqual([false, ["The assistant isn't set up on this server."], null]);
      await act(async () => askForPanel("other"));
      await wait(11_000);
      expect([alerts.length, askedPanel()]).toEqual([1, null]);
    }));
});

describe("a panel in full size that goes with the person from page to page", () => {
  it("makes way for a page that is opened, at the size it had before", async () => {
    const doc = new FakeDocument();
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, setTimeout, clearTimeout }));
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    try {
      const { createRoot } = await import("react-dom/client");
      const chat = { label: "Chat", scope: "app", resizable: true, keepOpen: () => true, render: () => "Sources" };
      const panels = [{ id: "chat", panel: chat }] as unknown as typeof all;
      const box = doc.body.appendChild(doc.createElement("div"));
      const root = createRoot(box as unknown as Element);
      const on = (pageId: string) => {
        const page = { ...host, pageId };
        return act(async () => root.render(<PagePanels all={panels} host={page} pages={[page]} touch={false} />));
      };
      const size = () => box.querySelector("[data-panel-size]")?.getAttribute("data-panel-size");
      const click = (what: string) => act(async () => press(box.querySelector(what)!));
      await on("p1");
      await click("[data-page-panel]");
      await click("[data-panel-wide]");
      await click("[data-panel-full]");
      expect(size()).toBe("full");
      // Drawn again on the same page: nothing changes.
      await on("p1");
      expect(size()).toBe("full");
      await on("p2");
      expect(size()).toBe("wide");
      expect(box.textContent).toContain("Sources");
      await act(async () => root.unmount());
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("an open panel", () => {
  it("takes the whole screen of a phone, clear of the notch and the home bar, and keeps its sizes on a desktop", async () => {
    const doc = new FakeDocument();
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, setTimeout, clearTimeout }));
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    try {
      const { createRoot } = await import("react-dom/client");
      const chat = { label: "Chat", scope: "app", resizable: true, render: () => "Messages" };
      const panels = [{ id: "chat", panel: chat }] as unknown as typeof all;
      const box = doc.body.appendChild(doc.createElement("div"));
      const root = createRoot(box as unknown as Element);
      await act(async () => root.render(<PagePanels all={panels} host={host} pages={[host]} touch={false} />));
      const click = (what: string) => act(async () => press(box.querySelector(what)!));
      const classes = () => box.querySelector("[data-panel-size]")!.getAttribute("class")!.split(" ");
      // What the box carries for a phone (below the md breakpoint), and for a desktop (from it on).
      const phone = () => classes().filter((c) => c.startsWith("max-md:"));
      const desktop = () => classes().filter((c) => c.startsWith("md:"));
      const whole = ["max-md:inset-0", "max-md:h-dvh", "max-md:pt-[env(safe-area-inset-top)]", "max-md:pb-[env(safe-area-inset-bottom)]"];

      await click("[data-page-panel]");
      expect(phone()).toEqual(whole);
      expect(desktop()).toEqual(["md:right-5", "md:bottom-5", "md:h-[min(640px,calc(100dvh-6rem))]", "md:w-[400px]", "md:rounded-xl", "md:border"]);

      // The buttons of the panel's head are large enough for a finger.
      const head = box.querySelector("[data-panel-head]")!.querySelectorAll("button");
      expect(head).toHaveLength(3);
      for (const button of head) expect(button.getAttribute("class")!.split(" ")).toEqual(expect.arrayContaining(["max-md:h-11", "max-md:w-11"]));

      await click("[data-panel-wide]");
      expect(box.querySelector("[data-panel-size]")!.getAttribute("data-panel-size")).toBe("wide");
      expect(phone()).toEqual(whole);
      expect(desktop()).toEqual(["md:top-5", "md:right-5", "md:bottom-5", "md:w-[min(720px,calc(100vw-2.5rem))]", "md:rounded-xl", "md:border"]);
      await act(async () => root.unmount());
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("an open panel on a phone", () => {
  /** Opens a panel that stays open from page to page, on a screen of this width. */
  async function opened(width: number, run: (tap: (what: string) => Promise<void>, shown: () => boolean) => Promise<void>) {
    const doc = new FakeDocument();
    const win = Object.assign(new EventTarget(), {
      document: doc,
      setTimeout,
      clearTimeout,
      matchMedia: (query: string) => ({ matches: width <= Number(/max-width: (\d+)px/.exec(query)![1]) }),
    });
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", win);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    try {
      const { createRoot } = await import("react-dom/client");
      // A source moves to its page the way the app's links do; a conversation of the history does too, and takes the panel.
      const go = () => void win.dispatchEvent(new Event("popstate"));
      const render = () => (
        <>
          <a data-source="" onClick={go}>
            Ideas
          </a>
          <div data-panel-stays="">
            <button data-conversation="" onClick={go} />
          </div>
          <button data-copy="" onClick={() => {}} />
        </>
      );
      const chat = { label: "Chat", scope: "app", keepOpen: () => true, render };
      const panels = [{ id: "chat", panel: chat }] as unknown as typeof all;
      const box = doc.body.appendChild(doc.createElement("div"));
      const root = createRoot(box as unknown as Element);
      await act(async () => root.render(<PagePanels all={panels} host={host} pages={[host]} touch={false} />));
      await act(async () => press(box.querySelector("[data-page-panel]")!));
      // A click as React hands it on: first to the panel, on the way down, then to what was clicked.
      const tap = (what: string) =>
        act(async () => {
          const target = box.querySelector(what)!;
          propsOf(box.querySelector("[data-panel-size]")!).onClickCapture({ target });
          press(target);
          // The next tap of a person comes after the timers of this one.
          await turns(0);
        });
      await run(tap, () => !!box.querySelector("[data-panel-size]"));
      await act(async () => root.unmount());
    } finally {
      vi.unstubAllGlobals();
    }
  }

  // 700 px: wider than a narrow phone, and the panel still covers the page there.
  it.each([390, 700])("makes way for the page of a source that is tapped, at %i px", async (width) => {
    await opened(width, async (tap, shown) => {
      // A click that opens nothing, and a conversation that takes the panel along.
      await tap("[data-copy]");
      await tap("[data-conversation]");
      expect(shown()).toBe(true);
      await tap("[data-source]");
      expect(shown()).toBe(false);
    });
  });

  it("stays beside that page on a desktop", async () => {
    await opened(1440, async (tap, shown) => {
      await tap("[data-source]");
      expect(shown()).toBe(true);
    });
  });
});
