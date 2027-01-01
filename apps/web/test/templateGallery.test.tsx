import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ROUTINES_LEFT_HEADER, setLocaleResolver, t } from "@whispmind/shared";

// The shared UI components read the page's branding tag when they load.
vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { AutomationsBrought, downloadTemplate, RoutinesNotInFile, uploadTemplateFile } from "../src/components/TemplateGallery";

const shown = (paused: number, left: number) =>
  [...renderToStaticMarkup(createElement(AutomationsBrought, { paused, left, onClose: () => {} })).matchAll(/<p[^>]*>([^<]*)<\/p>/g)].map((m) => m[1]!.replaceAll("&#x27;", "'"));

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

describe("a template downloaded as a file", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("tells how many routines aren't in it, and is named after the template", async () => {
    const link = { href: "", download: "", click: vi.fn() };
    vi.stubGlobal("document", { createElement: () => link });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:file");
    const answer = (headers: Record<string, string>) =>
      vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ name: "Pool" }), { headers: { "content-type": "application/json", ...headers } }));
    answer({ [ROUTINES_LEFT_HEADER]: "2" });
    expect(await downloadTemplate("p1", "Pool")).toBe(2);
    expect(link.click).toHaveBeenCalledTimes(1);
    expect(link.download).toBe("Pool.whispmind-template.json");
    // The ready-made ones and those of the server leave nothing out here.
    answer({});
    expect(await downloadTemplate("builtin:wiki", "Wiki")).toBe(0);
  });

  it("says so in a sentence, and nothing when all are in it", () => {
    setLocaleResolver(() => "en");
    const said = (left: number) => renderToStaticMarkup(createElement(RoutinesNotInFile, { left }));
    expect(said(1)).toContain(`>${t("gallery.routinesNotInFile", { count: 1 }).replaceAll("'", "&#x27;")}<`);
    expect(said(0)).toBe("");
  });
});

describe("a template sent as a file", () => {
  afterEach(() => vi.unstubAllGlobals());
  const file = new File(["{}"], "ideas.json", { type: "application/json" });

  it("goes with its other fields before it, and gives back the server's answer", async () => {
    let sent: [string, unknown][] = [];
    vi.stubGlobal("fetch", async (url: string, init: { method: string; body: FormData }) => {
      sent = [["to", `${init.method} ${url}`], ...[...init.body].map(([name, value]) => [name, typeof value === "string" ? value : value.name] as [string, unknown])];
      return new Response(JSON.stringify({ page: { id: "p1" } }), { status: 201, headers: { "content-type": "application/json" } });
    });
    expect(await uploadTemplateFile("/gallery/import", file, { workspaceId: "w1" })).toEqual({ page: { id: "p1" } });
    expect(sent).toEqual([["to", "POST /api/gallery/import"], ["workspaceId", "w1"], ["file", "ideas.json"]]);
  });

  it("says that the app is offline without a network, and the status when a proxy refuses it", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(uploadTemplateFile("/gallery/import", file)).rejects.toThrow(t("offline.unavailable"));
    vi.stubGlobal("fetch", async () => new Response("<h1>413</h1>", { status: 413, headers: { "content-type": "text/html" } }));
    await expect(uploadTemplateFile("/gallery/import", file)).rejects.toThrow("Error 413");
  });
});
