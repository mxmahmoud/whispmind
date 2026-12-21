import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PagePanels } from "../src/plugins/PagePanels";
import type { HostPage } from "../src/plugins/panelHost";

const host: HostPage = { pageId: "p1", title: "Row", canEdit: true, text: () => "body", insert: () => {}, typing: false };
const all = [{ id: "chat", panel: { label: "Chat", icon: "x", render: () => null } }] as unknown as Parameters<typeof PagePanels>[0]["all"];

describe("the round buttons of plugins", () => {
  it("do not close a row peek when clicked, and are drawn in the peek's layer (after it, so above it)", () => {
    const out = renderToStaticMarkup(<PagePanels all={all} host={host} pages={[host]} touch={false} />);
    // The peek closes on a click outside it, except on what carries this mark.
    expect(out).toMatch(/<div data-peek-keep="[^"]*" class="[^"]*\bz-40\b/);
    expect(out).toContain('data-page-panel="chat"');
  });

  it("show nothing where no panel applies", () => {
    expect(renderToStaticMarkup(<PagePanels all={all} host={null} pages={[]} touch={false} />)).toBe("");
  });
});
