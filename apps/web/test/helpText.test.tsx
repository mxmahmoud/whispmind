import { readdirSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LOCALES, pluginManifestSchema, setLocaleResolver, localizeSetting } from "@whispmind/shared";
import { linked, splitHelp } from "../src/lib/helpText";

const PLUGINS = new URL("../../server/plugins/", import.meta.url);
const long = " It may be on the local network or on the internet, and each person types the address of their own server when this one is left empty here.";

describe("a help text in one piece", () => {
  it("stays whole while it is short, and with only one sentence", () => {
    expect(splitHelp("Its address. Empty: none.")).toEqual({ line: "Its address. Empty: none." });
    const one = `Only if people open it at another address than the one above, ${"for example ".repeat(8)}inside Docker.`;
    expect(splitHelp(one)).toEqual({ line: one });
  });

  it("is split after its first sentence", () => {
    expect(splitHelp(`For everybody.${long}`)).toEqual({ line: "For everybody.", more: long.trim() });
    expect(splitHelp(`¿Para todos?${long}`).line).toBe("¿Para todos?");
    expect(splitHelp(`هل هو للجميع؟ يمكن أن يكون على الشبكة المحلية.${long}`).line).toBe("هل هو للجميع؟");
  });

  it("isn't split in an address, a number or a short form", () => {
    for (const first of [
      "The same server for all, e.g. http://radicale:5232 or https://cloud.example.org/dav.",
      "Für alle derselbe Server, z. B. Radicale 3.2 oder der von Nextcloud.",
      "El mismo servidor, p. ej. Radicale o Nextcloud.",
      "Lo stesso server, ad es. Radicale.",
      "Aynı sunucu, örn. Radicale.",
      "Lets people type a local address (192.168.…, a Docker name…).",
    ])
      expect(splitHelp(first + long)).toEqual({ line: first, more: long.trim() });
  });

  it("has its addresses as links, without the full stop after them", () => {
    expect(renderToStaticMarkup(<>{linked("See https://example.org/a.md. Then (http://nas:80/x) too.")}</>).replace(/ (?:target|rel|class)="[^"]*"/g, "")).toBe(
      'See <a href="https://example.org/a.md">https://example.org/a.md</a>. Then (<a href="http://nas:80/x">http://nas:80/x</a>) too.',
    );
  });
});

describe("the settings of the plugins that come along", () => {
  const manifests = readdirSync(PLUGINS).map((id) => pluginManifestSchema.parse(JSON.parse(readFileSync(new URL(`${id}/manifest.json`, PLUGINS), "utf8"))));
  // The assistant's are shown whole (PluginsAdmin.tsx).
  const settings = manifests.filter((m) => m.id !== "assistant").flatMap((m) => m.settings.map((s) => [`${m.id}.${s.key}`, s] as const));

  it.each(LOCALES)("are split between two sentences in %s", (locale) => {
    setLocaleResolver(() => locale);
    const split = settings.map(([name, s]) => ({ name, ...splitHelp(localizeSetting(s).help ?? "") })).filter(({ more }) => more);
    expect(split.map(({ name }) => name)).toEqual(expect.arrayContaining(["caldav.url", "caldav.allowPrivate"]));
    expect(split.filter(({ line, more }) => !/[.!?؟]$/.test(line) || line.length < 30 || !/[.!?؟]$/.test(more!))).toEqual([]);
    setLocaleResolver(() => "en");
  });

  it("say what an administrator must know in a part that stays in sight", () => {
    setLocaleResolver(() => "en");
    const behind = settings.map(([name, s]) => [name, splitHelp(localizeSetting(s).help ?? "").more ?? ""] as const);
    expect(behind.filter(([, more]) => /leave it off|trust|guests|deletes|anyone|sent to|costs?\b/i.test(more))).toEqual([]);
    const notices = settings.filter(([, s]) => s.notice).map(([name]) => name);
    expect(notices.sort()).toEqual(["caldav.allowPrivate", "embed.allowPrivateNetworks", "qa.adoToken"]);
  });
});
