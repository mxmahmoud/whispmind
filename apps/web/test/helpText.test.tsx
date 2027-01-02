import { readdirSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LOCALES, localized, localizeSetting, pluginManifestSchema, setLocaleResolver } from "@whispmind/shared";
import { linked, sectionsOf, splitHelp } from "../src/lib/helpText";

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

/** So long a line in sight may be at most, as in helpTexts.test.ts. */
const longest = (locale: string) => (locale === "en" ? 60 : 80);

describe("the settings of the plugins that come along", () => {
  const manifests = readdirSync(PLUGINS).map((id) => pluginManifestSchema.parse(JSON.parse(readFileSync(new URL(`${id}/manifest.json`, PLUGINS), "utf8"))));
  const settings = manifests.flatMap((m) => m.settings.map((s) => [`${m.id}.${s.key}`, s] as const));
  const assistant = manifests.find((m) => m.id === "assistant")!.settings;

  it.each(LOCALES)("show one short line each at most in %s, and the plugins one of their own", (locale) => {
    setLocaleResolver(() => locale);
    const all = settings.map(([name, s]) => [name, localizeSetting(s)] as const);
    expect(all.filter(([, s]) => s.line === undefined).map(([name]) => name)).toEqual([]);
    const lines = [
      ...all.flatMap(([name, s]) => [s.line, s.sectionLine].map((line) => [name, line ?? ""] as const)),
      ...manifests.map((m) => [m.id, localized(m.summary)] as const),
    ];
    expect(lines.filter(([, line]) => line.length > longest(locale))).toEqual([]);
    expect(lines.filter(([, line]) => line && !/([.!?؟]|, -\u200e?)$/.test(line))).toEqual([]);
    expect(manifests.filter((m) => !m.summary).map((m) => m.id)).toEqual([]);
    setLocaleResolver(() => "en");
  });

  it("have every line in each language, and nothing of it in one alone", () => {
    for (const [name, s] of settings)
      for (const text of [s.line, s.sectionLine, s.section].filter((one) => one !== undefined && one !== "")) expect(Object.keys(text as object).sort(), name).toEqual([...LOCALES].sort());
    for (const m of manifests) expect(Object.keys(m.summary as object).sort(), m.id).toEqual([...LOCALES].sort());
  });

  it("say what an administrator must know in the line, or once at the top of the section", () => {
    setLocaleResolver(() => "en");
    const seen: Record<string, string> = {};
    for (const m of manifests) {
      let top = "";
      for (const s of m.settings.map(localizeSetting)) {
        if (s.section) top = s.sectionLine ?? "";
        seen[`${m.id}.${s.key}`] = `${top} ${s.line}`;
      }
    }
    const must: Record<string, string> = {
      "assistant.provider": "Questions, and what is read for them, go to this service.",
      "assistant.dailyLimit": "One answer can count several times.",
      "assistant.askWorkspace": "goes to the service",
      "assistant.appHelp": "goes with each question",
      "assistant.keepChats": "sees only their own",
      "assistant.chatRetentionDays": "deleted for good",
      "assistant.webService": "Search words go to this service, never the text of a page. Each search counts as one request.",
      "assistant.webAddress": "“json” in its search.formats",
      "assistant.voiceAddress": "What's said or read aloud goes to this service, as requests.",
      "assistant.voiceModel": "separated by commas",
      "assistant.voiceSpeechModel": "What's said or read aloud goes to this service, as requests.",
      "assistant.voiceName": "One for each model",
      "assistant.voiceBrowser": "such as Google, may process what is said",
      "assistant.voiceWords": "can read them",
      "assistant.embeddings": "The text of every page goes to this service. It may cost.",
      "assistant.embeddingModel": "indexes everything again",
      "assistant.effortQuick": "costs more",
      "assistant.effortChat": "costs more",
      "assistant.effortRuns": "costs more",
      "assistant.contextTokens": "cut off long messages",
      "caldav.allowPrivate": "Only if you trust everyone",
      "embed.allowPrivateNetworks": "Only if you trust everyone",
      "map.geocoderUrl": "go to the server named here",
      "map.contactEmail": "Goes to the server",
      "qa.adoToken": "then see titles and states",
    };
    expect(Object.entries(must).filter(([name, words]) => !seen[name]!.includes(words))).toEqual([]);
  });

  it("have the whole of it behind the sign, and a secret whose loss is said as it happens", () => {
    setLocaleResolver(() => "en");
    const behind = Object.fromEntries(settings.map(([name, s]) => [name, [localizeSetting(s).help, localizeSetting(s).notice].join(" ")]));
    for (const [name, words] of Object.entries({
      "assistant.webService": "Never for guests. Check its terms",
      "assistant.voiceSpeechModel": "every 4,000 characters count as one request",
      "assistant.embeddings": "only choose it if that is acceptable",
      "caldav.allowPrivate": "they could make the server read the local network",
    }))
      expect(behind[name], name).toContain(words);
    // "Changing it deletes it" stands in sight once somebody does: see plugins.passwordDropped.
    for (const [name] of settings.filter(([, one]) => one.tiedTo)) expect(behind[name], name).toMatch(/deletes it/);
  });

  it("name another setting or a choice as it is called there, in every language", () => {
    const text = (key: string) => assistant.map(localizeSetting).find((s) => s.key === key)!;
    for (const locale of LOCALES) {
      setLocaleResolver(() => locale);
      const compatible = text("provider").options!.find((o) => o.value === "openai")!.label;
      expect(text("address").help, locale).toContain(compatible);
      expect(text("effortStyle").help, locale).toContain(compatible);
      // The search by meaning is the assistant's, and does nothing without the questions on everything.
      expect(text("embeddings").help, locale).toContain(text("askWorkspace").label);
    }
    setLocaleResolver(() => "en");
  });

  it("stand under headings in the assistant, with what is needed first at the top and what is rarely needed folded", () => {
    setLocaleResolver(() => "en");
    const sections = sectionsOf(assistant.map(localizeSetting));
    expect(sections.map(({ first }) => first.section)).toEqual(["Service and model", "Access, limits and prices", "Chat", "Web", "Speaking and reading aloud", "Search in the pages", "Answers: effort and length"]);
    expect(sections[0]!.usual.map((s) => s.key)).toEqual(["provider", "apiKey", "model", "address"]);
    // Each other section has the settings of one kind, by their names.
    const keys = (i: number) => [...sections[i]!.usual, ...sections[i]!.rare].map((s) => s.key);
    expect(keys(4).every((key) => key.startsWith("voice"))).toBe(true);
    expect(keys(3).every((key) => key.startsWith("web"))).toBe(true);
    expect(keys(5).every((key) => key.startsWith("embedding"))).toBe(true);
    expect(sections.map(({ rare }) => rare.length)).toEqual([0, 3, 0, 1, 3, 3, 5]);
  });
});
