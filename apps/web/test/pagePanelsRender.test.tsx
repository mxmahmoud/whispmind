import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PagePanels } from "../src/plugins/PagePanels";
import type { HostPage } from "../src/plugins/panelHost";
import { FakeDocument, press } from "./fakeDom";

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
