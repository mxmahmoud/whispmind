import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, t } from "@whispmind/shared";

// The shared UI components read the page's branding tag when they load.
vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { AutomationsBrought } from "../src/components/TemplateGallery";

const shown = (paused: number, left: number) =>
  [...renderToStaticMarkup(createElement(AutomationsBrought, { paused, left, onClose: () => {} })).matchAll(/<p[^>]*>([^<]*)<\/p>/g)].map((m) => m[1]);

afterEach(() => setLocaleResolver(() => "en"));

describe("after a template was used", () => {
  it("says how many routines came paused and how many stayed behind, in one line", () => {
    setLocaleResolver(() => "en");
    const help = t("gallery.automationsPausedHelp");
    expect(shown(2, 0)).toEqual([t("gallery.automationsPaused", { count: 2 }), help]);
    expect(shown(2, 1)).toEqual([`${t("gallery.automationsPaused", { count: 2 })} ${t("gallery.routinesLeft", { count: 1 })}`, help]);
    // Nothing came that could be turned on: nothing is said of that.
    expect(shown(0, 3)).toEqual([t("gallery.routinesLeft", { count: 3 })]);
  });
});
