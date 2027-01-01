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
  const settings = manifests.flatMap((m) => m.settings.map((s) => [`${m.id}.${s.key}`, s] as const));
  const assistant = manifests.find((m) => m.id === "assistant")!.settings;

  it.each(LOCALES)("are split between two sentences in %s", (locale) => {
    setLocaleResolver(() => locale);
    const split = settings.map(([name, s]) => ({ name, ...splitHelp(localizeSetting(s).help ?? "") })).filter(({ more }) => more);
    expect(split.map(({ name }) => name)).toEqual(expect.arrayContaining(["assistant.voiceSpeechModel", "assistant.webService", "caldav.url", "caldav.allowPrivate"]));
    expect(split.filter(({ line, more }) => !/[.!?؟]$/.test(line) || line.length < 30 || !/[.!?؟]$/.test(more!))).toEqual([]);
    setLocaleResolver(() => "en");
    // A help that is short in English and whole there may be longer elsewhere: nothing of it may go behind the sign then.
    const inEnglish = settings.filter(([, s]) => splitHelp(localizeSetting(s).help ?? "").more).map(([name]) => name);
    expect(split.map(({ name }) => name).filter((name) => !inEnglish.includes(name))).toEqual([]);
  });

  it("say what an administrator must know in a part that stays in sight", () => {
    setLocaleResolver(() => "en");
    const behind = settings.map(([name, s]) => [name, splitHelp(localizeSetting(s).help ?? "").more ?? ""] as const);
    // That guests get the effort that is set, and choose none, is no warning.
    const warns = /leave it off|trust|guests(?! always get)|deletes|is deleted|anyone|sent to|costs?\b|counts? (?:as one request|toward)|its terms|Google may/i;
    expect(behind.filter(([, more]) => warns.test(more))).toEqual([]);
    const notices = settings.filter(([name, s]) => s.notice && !name.startsWith("assistant.")).map(([name]) => name);
    expect(notices.sort()).toEqual(["caldav.allowPrivate", "embed.allowPrivateNetworks", "qa.adoToken"]);
  });

  it("say so of each of the assistant's: what goes to which service, what counts or costs, and what is typed exactly", () => {
    setLocaleResolver(() => "en");
    const seen = Object.fromEntries(assistant.map(localizeSetting).map((s) => [s.key, [splitHelp(s.help ?? "").line, s.notice].join(" ")]));
    const must: Record<string, string[]> = {
      provider: ["goes to this service"],
      apiKey: ["deletes it"],
      // With another service chosen, an empty address doesn't stand for OpenAI: it is only for these two.
      address: ["Only for Ollama (empty: http://localhost:11434)", "(empty: OpenAI itself)", "http://nas.local:11434", "http://192.168.1.20:1234/v1"],
      dailyLimit: ["each call of the model counts", "each web search", "each recording"],
      tokenPriceIn: ["to administrators only"],
      allowGuests: ["not people invited from outside"],
      askWorkspace: ["is sent to the model"],
      appHelp: ["goes with each question", "the parts of its help that fit it"],
      keepChats: ["only they can read them"],
      chatRetentionDays: ["is deleted"],
      webService: ["allowed in Administration › AI", "never the text of a page", "counts as one request", "Never for guests", "Check its terms"],
      webAddress: ["“json” in the list search.formats"],
      webKey: ["deletes it"],
      voiceAddress: ["What a person says goes to this service", "counts as one request", "https://openrouter.ai/api/v1"],
      voiceKey: ["deletes it"],
      voiceModel: ["up to 5 separated by commas", "whisper-1"],
      voiceSpeechAddress: ["gets the text of the answers"],
      voiceSpeechKey: ["deletes it"],
      voiceSpeechModel: ["up to 5 separated by commas", "goes to the speech service", "4,000 characters count as one request"],
      voiceName: ["one for each in the same order"],
      voiceBrowser: ["as Chrome does with Google", "its maker or Google may process"],
      voiceWords: ["separated by commas", "go with each recording to the speech service", "everybody who may use the assistant can read them"],
      embeddings: ["The text of every page is sent to this service", "counts toward no limit"],
      embeddingModel: ["indexes everything again"],
      embeddingKey: ["deletes it"],
      effortQuick: ["costs more"],
      effortChat: ["costs more", "counts as one request"],
      effortRuns: ["costs more", "counts as one request"],
      contextTokens: ["leaves out the start of a longer message"],
    };
    expect(Object.entries(must).flatMap(([key, parts]) => parts.filter((part) => !seen[key]!.includes(part)).map((part) => `${key}: ${part}`))).toEqual([]);
    // One that is split has been looked at: its `notice` is empty where there is nothing to point out.
    expect(assistant.filter((s) => splitHelp(localizeSetting(s).help ?? "").more && s.notice === undefined).map((s) => s.key)).toEqual([]);
  });

  it("name another setting or a choice as it is called there, in every language", () => {
    const text = (key: string) => assistant.map(localizeSetting).find((s) => s.key === key)!;
    for (const locale of LOCALES) {
      setLocaleResolver(() => locale);
      const compatible = text("provider").options!.find((o) => o.value === "openai")!.label;
      expect(text("address").help, locale).toContain(compatible);
      expect(text("effortStyle").help, locale).toContain(compatible);
      // The search by meaning is the assistant's, and does nothing without the questions on everything.
      expect(splitHelp(text("embeddings").help!).line, locale).toContain(text("askWorkspace").label);
    }
    setLocaleResolver(() => "en");
  });

  it("stand under headings in the assistant, with what is needed first at the top", () => {
    setLocaleResolver(() => "en");
    const sections: Record<string, string[]> = {};
    let under = "";
    for (const s of assistant.map(localizeSetting)) (sections[(under = s.section ?? under)] ??= []).push(s.key);
    expect(Object.keys(sections)).toEqual(["Service and model", "Access, limits and prices", "Chat", "Web", "Speaking and reading aloud", "Search in the pages", "Answers: effort and length"]);
    expect(sections["Service and model"]).toEqual(["provider", "apiKey", "model", "address"]);
    // Each other section has the settings of one kind, by their names.
    expect(sections["Speaking and reading aloud"]!.every((key) => key.startsWith("voice"))).toBe(true);
    expect(sections.Web!.every((key) => key.startsWith("web"))).toBe(true);
    expect(sections["Search in the pages"]!.every((key) => key.startsWith("embedding"))).toBe(true);
    for (const s of assistant.filter((one) => one.section)) expect(Object.keys(s.section as object).sort()).toEqual([...LOCALES].sort());
  });
});
