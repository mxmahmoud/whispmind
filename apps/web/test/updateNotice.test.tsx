import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_INSTANCE_SETTINGS, RELEASES_URL, t, type UpdateStatus } from "@whispmind/shared";

// The shared UI components read the page's branding tag when they load.
vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { UpdateBanner, VersionLine } from "../src/components/UpdateNotice";
import { SecurityAdmin } from "../src/pages/SecurityAdmin";

const none: UpdateStatus = { current: "3.1.0", checking: false, fixed: null, address: RELEASES_URL, checkedAt: null, failed: false, latest: null, available: false, dismissed: false };
const newer: Partial<UpdateStatus> = { checking: true, available: true, latest: { version: "3.2.0", url: "https://example.org/v3.2.0", publishedAt: null } };

function render(node: FunctionComponent, status: Partial<UpdateStatus>, { updateCheck = false, desktop = false } = {}): string {
  const client = new QueryClient();
  client.setQueryData(["admin", "update"], { ...none, ...status });
  client.setQueryData(["admin", "settings"], { ...DEFAULT_INSTANCE_SETTINGS, updateCheck });
  client.setQueryData(["health"], { desktop });
  const html = renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(MemoryRouter, null, createElement(node))));
  return html.replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
}
const switchIn = (html: string) => /<input[^>]*data-update-check-setting[^>]*>/.exec(html)![0];

describe("the switch for new versions, in Administration › Security", () => {
  it("is off at first, and names the address that is asked", () => {
    const html = render(SecurityAdmin, {});
    expect(switchIn(html)).not.toMatch(/checked|disabled/);
    expect(html).toContain(t("admin.updateCheckHelp", { address: RELEASES_URL }));
    const on = render(SecurityAdmin, { ...newer, checkedAt: "2027-01-02T08:00:00.000Z" }, { updateCheck: true });
    expect(switchIn(on)).toContain("checked");
    // What came of it stands beside it, as the notice may be out of sight.
    expect(on).toContain(t("update.available", { version: "3.2.0" }));
    expect(html).not.toContain(t("update.available", { version: "3.2.0" }));
  });

  it("says when the environment decides, and can't be changed then", () => {
    const on = render(SecurityAdmin, { checking: true, fixed: "on", address: "https://example.org/latest" });
    expect(switchIn(on)).toMatch(/disabled.*checked|checked.*disabled/);
    expect(on).toContain(t("admin.updateCheckOn"));
    expect(on).toContain("https://example.org/latest");
    // Whatever was chosen before.
    const off = render(SecurityAdmin, { fixed: "off" }, { updateCheck: true });
    expect(switchIn(off)).toContain("disabled");
    expect(switchIn(off)).not.toContain("checked");
    expect(off).toContain(t("admin.updateCheckOff"));
  });
});

describe("the line with the version", () => {
  it("leads to the switch while nobody looks, and says when a look failed", () => {
    expect(render(VersionLine, {})).toContain('href="/admin/security"');
    const failed = render(VersionLine, { checking: true, failed: true });
    expect(failed).toContain(t("update.failed", { address: RELEASES_URL }));
    expect(failed).not.toContain('href="/admin/security"');
  });
});

describe("the notice of a new version", () => {
  it("says how to update, on a server and in the desktop app, and that nothing installs itself", () => {
    const server = render(UpdateBanner, newer);
    expect(server).toContain(t("update.byHand"));
    expect(server).toContain("docker compose pull && docker compose up -d");
    expect(server).toContain("DEPLOYMENT.md#updating");
    const desktop = render(UpdateBanner, newer, { desktop: true });
    expect(desktop).toContain(t("update.byHandDesktop"));
    expect(desktop).not.toContain("docker");
    expect(desktop).toContain("DESKTOP.md#new-versions");
    expect(render(UpdateBanner, { ...newer, dismissed: true })).toBe("");
  });
});
