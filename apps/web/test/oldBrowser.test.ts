import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import type { Plugin } from "vite";
import config from "../vite.config";

// What a browser says that is too old for the app (src/old-browser.js), on a page that is just enough for it.
const read = (file: string) => readFileSync(join(__dirname, "..", file), "utf8");
const script = read("src/old-browser.js");

const WEB_VIEW =
  "Mozilla/5.0 (Linux; Android 9; Phone Build/P; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/66.0.3359.158 Mobile Safari/537.36";
const CHROME = "Mozilla/5.0 (Linux; Android 9; Phone) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/66.0.3359.158 Mobile Safari/537.36";

interface Line {
  lang: string;
  textContent: string;
}

/** An element that the script makes, or the page's body: what is needed of it. */
class Made {
  lang = "";
  textContent = "";
  style = { cssText: "" };
  onclick?: () => void;
  parentNode: Made | null = null;
  children: Made[] = [];
  get firstChild() {
    return this.children[0] ?? null;
  }
  setAttribute() {}
  appendChild(child: Made) {
    this.insertBefore(child, null);
  }
  insertBefore(child: Made, before: Made | null) {
    child.parentNode = this;
    this.children.splice(before ? this.children.indexOf(before) : this.children.length, 0, child);
  }
  removeChild(child: Made) {
    this.children.splice(this.children.indexOf(child), 1);
  }
}

/** A page in a browser that has the colours of the build's target (`oklch`) or not, with the script run in it. */
function open({ oklch = false, css = true, agent = CHROME, languages = ["en-US"], saved = null as string | null, id = "root", session = {} as Record<string, string> | null } = {}) {
  const heard: Record<string, (event: unknown) => void> = {};
  const state = { started: false, shown: [] as Line[] };
  const place = {
    get firstChild() {
      return state.shown[0] ?? null;
    },
    set textContent(_none: string) {
      state.shown = [];
    },
    appendChild: (line: Line) => state.shown.push(line),
  };
  const body = new Made();
  const app = new Made();
  body.appendChild(app);
  const window: Record<string, unknown> = { addEventListener: (name: string, then: (event: unknown) => void) => (heard[name] = then) };
  if (css) window.CSS = { supports: (_property: string, value: string) => oklch && value.startsWith("oklch(") };
  runInNewContext(script, {
    window,
    navigator: { userAgent: agent, languages, language: languages[0] },
    localStorage: { getItem: (key: string) => (key === "whispmind-locale" ? saved : null) },
    // Without it, reading the name throws, as where storage is blocked.
    ...(session ? { sessionStorage: { getItem: (key: string) => session[key] ?? null, setItem: (key: string, value: string) => void (session[key] = value) } } : {}),
    document: {
      documentElement: { hasAttribute: (name: string) => name === "data-started" && state.started },
      getElementById: (asked: string) => (asked === id ? place : null),
      createElement: () => new Made(),
      body,
      addEventListener: (name: string, then: (event: unknown) => void) => (heard[name] = then),
    },
  });
  return {
    state,
    fails: (message: string) => heard.error!({ target: window, message }),
    missesAFile: () => heard.error!({ target: { nodeName: "SCRIPT" } }),
    loaded: () => heard.DOMContentLoaded!({}),
    says: () => state.shown.map((line) => line.textContent).join(),
    /** The line above the app, its text and its button; nothing where there is none. */
    above: () => (body.firstChild === app ? undefined : body.firstChild!),
  };
}

describe("a browser that is too old for the app", () => {
  it("is told so when it can't read the app's script", () => {
    const page = open();
    page.fails("Uncaught SyntaxError: Unexpected token .");
    expect(page.says()).toBe("");
    page.loaded();
    expect(page.says()).toMatch(/^This page can't open because this browser is too old: update it or use another one/);
  });

  it("is told so when it doesn't even know modules, or CSS.supports", () => {
    for (const css of [true, false]) {
      const page = open({ css });
      page.loaded();
      expect(page.says()).toContain("too old");
    }
  });

  // Safari 15.4 to 16.3: the colours came before the syntax.
  it("is told so when it has the colours, but not the syntax", () => {
    const page = open({ oklch: true });
    page.fails("SyntaxError: Unexpected token '{'");
    page.loaded();
    expect(page.says()).toContain("too old");
  });

  it("is told so when what the app drew went away again", () => {
    const page = open();
    page.state.started = true;
    page.loaded();
    page.state.shown = [{ lang: "", textContent: "The app" }];
    page.fails("Uncaught TypeError: x is not a function");
    expect(page.says()).toBe("The app");
    page.state.shown = [];
    page.fails("Uncaught TypeError: n.findLast is not a function");
    expect(page.says()).toContain("too old");
  });

  it("is told in the Android app what to update there, on a server's page and in the list of servers", () => {
    for (const id of ["root", "splash"]) {
      const page = open({ agent: WEB_VIEW, id });
      page.loaded();
      expect(page.says()).toMatch(/^This app can't start because Android System WebView, .* update it and Chrome in the Play Store/);
    }
  });

  it("is told in the app's language, else in its own", () => {
    const lang = (options: Parameters<typeof open>[0]) => {
      const page = open(options);
      page.loaded();
      return page.state.shown[0]!.lang;
    };
    expect(["en", "fr", "de", "es", "it", "tr", "ar"].map((saved) => lang({ saved }))).toEqual(["en", "fr", "de", "es", "it", "tr", "ar"]);
    expect(lang({ languages: ["nl-NL", "de-AT", "en"] })).toBe("de");
    expect(lang({ languages: ["nl-NL"] })).toBe("en");
    // Each has its own sentence for the app and for a browser.
    const texts = ["en", "fr", "de", "es", "it", "tr", "ar"].flatMap((saved) =>
      [WEB_VIEW, CHROME].map((agent) => {
        const page = open({ saved, agent });
        page.loaded();
        return page.says();
      }),
    );
    expect(new Set(texts).size).toBe(14);
    for (const text of texts) expect(text).toMatch(/^[^.]+\.$/);
  });
});

describe("a browser that opens the app but lacks its colours", () => {
  const opened = (options: Parameters<typeof open>[0] = {}) => {
    const page = open(options);
    page.state.started = true;
    page.loaded();
    return page;
  };
  const words = (page: ReturnType<typeof open>) => page.above()?.children.map((part) => part.textContent.trim());

  it("is told so in a line above the page, whose own colours it knows, until that is closed", () => {
    const session = {};
    const page = opened({ session });
    expect(words(page)).toEqual(["This browser is too old: some buttons can't be seen. Update it or use another one.", "Close"]);
    // What the app drew is still there.
    expect(page.says()).toBe("");
    const line = page.above()!;
    for (const part of [line, line.children[1]!]) {
      expect(part.style.cssText).toMatch(/background: #[0-9a-f]{6}; color: #[0-9a-f]{6};/);
      expect(part.style.cssText).not.toMatch(/oklch|color-mix|var\(/);
    }
    line.children[1]!.onclick!();
    expect(page.above()).toBeUndefined();
    expect(opened({ session }).above()).toBeUndefined();
    expect(opened().above()).toBeDefined();
  });

  it("is told so where storage is blocked, too, and can close it there", () => {
    const page = opened({ session: null });
    page.above()!.children[1]!.onclick!();
    expect(page.above()).toBeUndefined();
  });

  it("is told in every language of the app, in the Android app what to update there", () => {
    const said = ["en", "fr", "de", "es", "it", "tr", "ar"].flatMap((saved) => [WEB_VIEW, CHROME].map((agent) => words(opened({ saved, agent }))!));
    expect(new Set(said.map(([text]) => text)).size).toBe(14);
    expect(new Set(said.map(([, close]) => close)).size).toBe(7);
    said.forEach(([text], i) => expect(text!.includes("Android System WebView"), text).toBe(i % 2 === 0));
    expect(opened({ saved: "de" }).above()!.lang).toBe("de");
    expect(["de", "ar"].map((saved) => (opened({ saved }).above() as unknown as { dir: string }).dir)).toEqual(["ltr", "rtl"]);
  });

  it("is told nothing in the list of servers, which has none of those colours", () => {
    expect(opened({ id: "splash", agent: WEB_VIEW }).above()).toBeUndefined();
  });

  it("isn't told of it where the page can't open at all", () => {
    const page = open();
    page.loaded();
    expect(page.says()).toContain("too old");
    expect(page.above()).toBeUndefined();
  });
});

describe("a browser that works", () => {
  it("is told nothing while the page loads, when it has started, and when something fails later", () => {
    const page = open({ oklch: true });
    // An add-on's script, not the app's.
    page.fails("Uncaught SyntaxError: Unexpected token '<'");
    expect(page.says()).toBe("");
    page.state.started = true;
    page.loaded();
    page.fails("Uncaught SyntaxError: Unexpected end of JSON input");
    page.fails("Uncaught TypeError: x is not a function");
    expect(page.says()).toBe("");
    expect(page.above()).toBeUndefined();
  });

  it("isn't called old for a fault of the app or of the connection, and neither is an old one for the connection", () => {
    const fault = open({ oklch: true });
    fault.fails("Uncaught TypeError: x is not a function");
    fault.loaded();
    expect(fault.says()).toBe("");
    for (const oklch of [true, false]) {
      const page = open({ oklch });
      page.missesAFile();
      page.loaded();
      expect(page.says()).toBe("");
    }
  });
});

describe("where the sentence comes from", () => {
  it("the app and the list of servers say when they have started, as their last step", () => {
    for (const file of ["src/main.tsx", "../desktop/launcher/launcher.js"]) {
      expect(read(file).trimEnd().split("\n").at(-1), file).toBe('document.documentElement.dataset.started = "";');
    }
  });

  it("the build puts it before the app's script, as a file of its own, and stops when it can't", () => {
    const plugin = (config.plugins as unknown[]).flat().find((p) => (p as Plugin)?.name === "whispmind-old-browser") as any;
    plugin.configResolved({ command: "build", base: "/" });
    const files: { fileName: string; source: string }[] = [];
    plugin.generateBundle.call({ emitFile: (file: (typeof files)[number]) => files.push(file) });
    const html = plugin.transformIndexHtml.handler('<title>x</title>\n    <script type="module" crossorigin src="/assets/index-1.js"></script>') as string;
    const [first, second] = html.split("<script ").slice(1).map((tag) => tag.slice(0, tag.indexOf("></script>")));
    expect(files.map((file) => file.source)).toEqual([script]);
    expect(first).toBe(`defer src="/${files[0]!.fileName}"`);
    expect(second).toContain("/assets/index-1.js");
    expect(() => plugin.transformIndexHtml.handler("<title>x</title>")).toThrow();
  });

  it("the Android app's list of servers has the same file, before its own script", () => {
    expect(read("../desktop/launcher/old-browser.js")).toBe(script);
    expect(read("../desktop/launcher/index.html")).toMatch(/<script defer src="old-browser\.js"><\/script>\s*<script type="module" src="launcher\.js">/);
  });
});
