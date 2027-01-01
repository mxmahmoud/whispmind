import * as React from "react";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const styles: string[] = [];
vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
});

const CLIENT = pathToFileURL(fileURLToPath(new URL("../../server/plugins/caldav/client.js", import.meta.url))).href;

/** Draws the block that sets a sync up, on one of its two tabs. */
async function setup(tab: "account" | "address", ui: object = {}) {
  (globalThis as any).document.head.appendChild = (el: { textContent: string }) => void styles.push(el.textContent);
  const { activate } = (await import(/* @vite-ignore */ CLIENT)) as { activate: (w: unknown) => void };
  let Block: any = null;
  activate({
    // The tab shown first is the account's: the other one is drawn by starting on it.
    React: { ...React, useState: (first: unknown) => React.useState(first === "account" ? tab : first) },
    locale: "en",
    api: async () => ({}),
    registerBlock: (_: string, component: unknown) => (Block = component),
    ui: { Button: (props: any) => React.createElement("button", props), ...ui },
  });
  return renderToStaticMarkup(React.createElement(Block, { data: {}, setData: () => {}, editable: true }));
}

describe("setting up a CalDAV sync", () => {
  it("keeps the two tabs in the same place, outside the form that changes under them", async () => {
    const [account, address] = [await setup("account"), await setup("address")];
    const head = (html: string) => html.slice(0, html.indexOf('role="tablist"'));
    expect(head(account)).toBe(head(address));
    expect(head(address)).toContain("data-caldav-setup");
    expect(head(address)).not.toContain("<form");
    for (const html of [account, address]) expect(html.match(/role="tablist"/g)).toHaveLength(1);
    expect(address).toContain("data-caldav-feed-setup");
    expect(account).not.toContain("data-caldav-feed-setup");
  });

  it("keeps its explanations behind the app's help sign, and does without in an app that has none", async () => {
    const Help = ({ about, children }: any) => React.createElement("i", { "data-about": about }, children);
    const [with_, without] = [await setup("address", { Help }), await setup("address")];
    expect(with_).toMatch(/<i data-about="CalDAV calendar">.*read again every 15 minutes.*<\/i>/);
    expect(without).not.toContain("read again every 15 minutes");
    // What one has to know is in sight in both.
    for (const html of [with_, without]) expect(html).toContain("Whoever has it can read the calendar.");
  });

  it("gives text fields and lists the same height, so that they line up", () => {
    expect(styles[0]).toMatch(/\.cd-input \{[^}]*\bheight: 34px/);
  });
});
