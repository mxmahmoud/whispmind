import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The desktop app's server picker (apps/desktop/launcher) is plain JavaScript run by the app's web view: its texts
// are read here from the source, and what it does is seen on a page that is just enough for it.
const dir = join(__dirname, "../../desktop/launcher");
const script = readFileSync(join(dir, "launcher.js"), "utf8");
const page = readFileSync(join(dir, "index.html"), "utf8");

const literal = /^const TEXT = (\{[\s\S]*?\n\});$/m.exec(script)?.[1];
const TEXT = runInNewContext(`(${literal})`) as Record<string, Record<string, string>>;

// The texts of the local space ("On this computer"), which the picker shows only where the app ships the local server.
const LOCAL_SPACE = new Set(["tagline", "localTitle", "localText", "openLocal", "startingLocal", "startingLocalSpace", "err_local"]);

describe("desktop app launcher texts", () => {
  it("exist in every language the launcher speaks", () => {
    expect(Object.keys(TEXT).sort()).toEqual(["ar", "de", "en", "es", "fr", "it", "tr"]);
    for (const texts of Object.values(TEXT)) expect(Object.keys(texts).sort()).toEqual(Object.keys(TEXT.en).sort());
  });

  it("cover every text the page and the script ask for", () => {
    const used = [
      ...[...script.matchAll(/\bt\("(\w+)"/g)].map((m) => m[1]),
      ...[...script.matchAll(/\.dataset\.t = "(\w+)"/g)].map((m) => m[1]),
      ...[...page.matchAll(/\bdata-t(?:-placeholder)?="(\w+)"/g)].map((m) => m[1]),
    ];
    expect(used).toContain("taglineServersOnly");
    expect(used.filter((key) => !(key in TEXT.en))).toEqual([]);
  });

  // Centred in a narrow window, where a colon or a quotation mark could otherwise begin a line on its own.
  it("keep the French hints from breaking before a colon or inside the quotation marks", () => {
    for (const key of ["stuckHint", "stuckAuthorityHint"]) expect(TEXT.fr![key]).not.toMatch(/ [:;?!»]|« /);
  });

  // The Android app shows the same picker, with no local space: nothing else may speak of a computer.
  it("speak of a computer only for the local space", () => {
    const computer: string[] = [];
    for (const [lang, texts] of Object.entries(TEXT)) {
      for (const [key, text] of Object.entries(texts)) {
        if (!LOCAL_SPACE.has(key) && /computer|ordinateur|ordenador|desktop|bilgisayar|حاسوب/i.test(text)) computer.push(`${lang}.${key}: ${text}`);
      }
    }
    expect(computer).toEqual([]);
  });
});

/** An element of the stand-in page: what the script reads and sets, and what listens to it. */
function element() {
  const heard = new Map<string, (event: unknown) => unknown>();
  return {
    hidden: false,
    disabled: false,
    textContent: "",
    className: "",
    placeholder: "",
    value: "",
    dataset: {} as Record<string, string>,
    addEventListener: (type: string, listener: (event: unknown) => unknown) => void heard.set(type, listener),
    fire: (type: string) => heard.get(type)?.({ preventDefault: () => {} }),
    replaceChildren: () => {},
    append: () => {},
    focus: () => {},
    reset: () => {},
  };
}

type Answers = Record<string, () => unknown>;
const refused = (code: string) => () => Promise.reject({ code, detail: null });

/** Opens the picker in an app that answers its commands with `answers`. `made`: the elements the script made itself. */
async function openLauncher(answers: Answers, state: Record<string, unknown> = {}) {
  const page = new Map<string, ReturnType<typeof element>>();
  const byId = (id: string) => page.get(id) ?? page.set(id, element()).get(id)!;
  const made: ReturnType<typeof element>[] = [];
  const createElement = () => {
    const one = element();
    made.push(one);
    return one;
  };
  const calls: string[] = [];
  const sent: [string, unknown][] = [];
  const app: Answers = { launcher_state: () => ({ profiles: [], last: null, lang: "en", version: "1.0.0", localAvailable: true, ...state }), ...answers };
  const invoke = async (command: string, args?: unknown) => {
    calls.push(command);
    sent.push([command, args]);
    return app[command]!();
  };
  runInNewContext(script, {
    window: { __TAURI__: { core: { invoke } } },
    document: { getElementById: byId, createElement, querySelectorAll: () => [], documentElement: { dataset: {} }, body: {} },
    navigator: { language: "en" },
    performance: { getEntriesByType: () => [] },
    location: { search: "", replace: () => {} },
    URLSearchParams,
    console,
    setTimeout,
    clearTimeout,
  });
  await vi.advanceTimersByTimeAsync(0);
  return {
    byId,
    made,
    calls,
    sent,
    message: byId("message"),
    async submit(url: string) {
      byId("url").value = url;
      byId("add-form").fire("submit");
      await vi.advanceTimersByTimeAsync(0);
    },
  };
}

describe("desktop app launcher", () => {
  const text = TEXT.en!;
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("says where to allow the home network after a server that does not answer, in the app without a local space", async () => {
    for (const code of ["timeout", "unreachable"]) {
      const { submit, message } = await openLauncher({ check_server: refused(code) }, { localAvailable: false });
      await submit("notes.local");
      expect(message.textContent).toBe(`${text[`err_${code}`]} ${text.localNetworkHint}`);
      expect(message.className).toBe("error");
    }
    for (const code of ["tls", "not_whispmind", "invalid_url"]) {
      const { submit, message } = await openLauncher({ check_server: refused(code) }, { localAvailable: false });
      await submit("notes.local");
      expect(message.textContent).toBe(text[`err_${code}`]);
    }
  });

  it("does not speak of Android where the app has its local space", async () => {
    for (const code of ["timeout", "unreachable"]) {
      const { submit, message } = await openLauncher({ check_server: refused(code) });
      await submit("notes.local");
      expect(message.textContent).toBe(text[`err_${code}`]);
    }
  });

  // Asked once, then saved: the person has read it.
  const warned = async (checked: Record<string, unknown>, warning: string) => {
    const { submit, message, byId, calls } = await openLauncher({
      check_server: () => checked,
      add_server: () => ({ id: "p1", name: "Home", url: checked.url }),
      open_server: () => new Promise(() => {}),
    });
    await submit("notes.example.org");
    expect(message.textContent).toBe(warning);
    expect(message.className).toBe("warn");
    expect(message.hidden).toBe(false);
    expect(byId("connect").textContent).toBe(text.connectAnyway);
    expect(byId("connect").disabled).toBe(false);
    expect(calls).not.toContain("add_server");
    await submit("notes.example.org");
    expect(calls.slice(-3)).toEqual(["check_server", "add_server", "open_server"]);
  };

  it("warns before saving a server whose certificate it could not confirm", () =>
    warned({ url: "https://notes.example.org", version: null, insecure: false, unverified: true }, text.unverified!));

  it("still warns before saving a server without HTTPS", () =>
    warned({ url: "http://notes.example.org", version: "1.0.0", insecure: true, unverified: false }, text.insecure!));

  it("asks again once another address is typed", async () => {
    const { submit, byId, calls } = await openLauncher({ check_server: () => ({ url: "https://notes.example.org", insecure: false, unverified: true }) });
    await submit("notes.example.org");
    byId("url").fire("input");
    expect(byId("connect").textContent).toBe(text.connect);
    await submit("notes.example.org");
    expect(byId("connect").textContent).toBe(text.connectAnyway);
    expect(calls).not.toContain("add_server");
  });

  it("names the likely reasons when a server is long in opening", async () => {
    const { byId } = await openLauncher(
      { open_server: () => new Promise(() => {}) },
      { profiles: [{ id: "p1", name: "Home", url: "https://notes.example.org", lastUsedAt: 1 }], last: "p1" },
    );
    const hint = byId("splash-hint");
    const cancel = byId("splash-cancel");
    expect(byId("splash-text").textContent).toBe("Connecting to Home…");
    expect([hint.hidden, cancel.hidden]).toEqual([true, true]);
    await vi.advanceTimersByTimeAsync(4000);
    expect(hint).toMatchObject({ hidden: false, textContent: text.slowHint });
    expect(cancel.hidden).toBe(true);
    await vi.advanceTimersByTimeAsync(4000);
    expect(hint).toMatchObject({ hidden: false, textContent: text.stuckHint });
    expect(cancel.hidden).toBe(false);
  });

  // The app doesn't know who issued the certificate of such a server; on Android the device then has to.
  it("names the certificate first for a server whose authority it did not know", async () => {
    const opening = () => new Promise(() => {});
    const own = { id: "p1", name: "Home", url: "https://notes.example.org", lastUsedAt: 1, unknownAuthority: true };
    const atStart = await openLauncher({ open_server: opening }, { profiles: [own], last: "p1", localAvailable: false });
    await vi.advanceTimersByTimeAsync(8000);
    expect(atStart.byId("splash-hint")).toMatchObject({ hidden: false, textContent: text.stuckAuthorityHint });
    expect(atStart.byId("splash-cancel").hidden).toBe(false);

    const saved = await openLauncher(
      {
        check_server: () => ({ url: own.url, version: null, insecure: false, unverified: true, moved: false }),
        add_server: () => ({ ...own, lastUsedAt: null }),
        open_server: opening,
      },
      { localAvailable: false },
    );
    await saved.submit("notes.example.org");
    await saved.submit("notes.example.org");
    expect(saved.calls).toContain("open_server");
    await vi.advanceTimersByTimeAsync(8000);
    expect(saved.byId("splash-hint").textContent).toBe(text.stuckAuthorityHint);

    const list = await openLauncher({ open_server: opening }, { profiles: [own], localAvailable: false });
    list.made.find((made) => made.className === "open")!.fire("click");
    await vi.advanceTimersByTimeAsync(8000);
    expect(list.byId("splash-hint").textContent).toBe(text.stuckAuthorityHint);
  });

  it("keeps the usual hint for a server whose authority it knew, or that was saved before it noted that", async () => {
    for (const noted of [{ unknownAuthority: false }, {}]) {
      const { byId } = await openLauncher(
        { open_server: () => new Promise(() => {}) },
        { profiles: [{ id: "p1", name: "Home", url: "https://notes.example.org", lastUsedAt: 1, ...noted }], last: "p1", localAvailable: false },
      );
      await vi.advanceTimersByTimeAsync(8000);
      expect(byId("splash-hint").textContent).toBe(text.stuckHint);
    }
  });

  it("does not blame a server while the local space starts", async () => {
    const { byId } = await openLauncher({ open_local: () => new Promise(() => {}) }, { last: "local" });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(byId("splash-hint").textContent).toBe(text.slowHint);
    expect(byId("splash-cancel").hidden).toBe(true);
  });

  const leadsTo = (url: string) => text.moved!.replace("{url}", () => url);

  it("shows where a redirect leads before it saves that address", () =>
    warned({ url: "https://other.example", version: "1.0.0", insecure: false, unverified: false, moved: true }, leadsTo("https://other.example")));

  it("says both when the address it leads to has no HTTPS", () =>
    warned(
      { url: "http://other.example", version: "1.0.0", insecure: true, unverified: false, moved: true },
      `${leadsTo("http://other.example")} ${text.insecure}`,
    ));

  it("saves the address it showed, not the one typed", async () => {
    const moved = { url: "https://other.example", insecure: false, unverified: false, moved: true };
    const { submit, sent } = await openLauncher({
      check_server: () => moved,
      add_server: () => ({ id: "p1", name: "Home", url: moved.url }),
      open_server: () => new Promise(() => {}),
    });
    await submit("notes.example.org");
    await submit("notes.example.org");
    expect(sent.filter(([command]) => command !== "launcher_state")).toEqual([
      ["check_server", { url: "notes.example.org" }],
      ["check_server", { url: "notes.example.org" }],
      ["add_server", { url: "https://other.example", name: "" }],
      ["open_server", { id: "p1" }],
    ]);
  });

  it("asks again when the second check leads elsewhere than the first", async () => {
    const answers = ["https://one.example", "https://two.example", "https://one.example", "https://one.example"];
    const { submit, message, calls } = await openLauncher({
      check_server: () => ({ url: answers.shift(), insecure: false, unverified: false, moved: true }),
      add_server: () => ({ id: "p1", name: "Home", url: "https://one.example" }),
      open_server: () => new Promise(() => {}),
    });
    for (const shown of ["https://one.example", "https://two.example", "https://one.example"]) {
      await submit("notes.example.org");
      expect(message.textContent).toBe(leadsTo(shown));
      expect(calls).not.toContain("add_server");
    }
    await submit("notes.example.org");
    expect(calls).toContain("add_server");
  });

  it("opens nothing when the server leads elsewhere by the time it is saved", async () => {
    const { submit, message, byId, calls } = await openLauncher({
      check_server: () => ({ url: "https://notes.example.org", insecure: false, unverified: false, moved: false }),
      add_server: refused("moved"),
    });
    await submit("notes.example.org");
    expect(message).toMatchObject({ textContent: text.err_unknown, className: "error" });
    expect(byId("connect").disabled).toBe(false);
    expect(calls).not.toContain("open_server");
  });

  // The address comes from whoever answered: it must stay text, and nothing in it may be read as a placeholder.
  it("shows the address as text", async () => {
    const url = "https://<b>other</b>.example/$&{name}";
    const { submit, message } = await openLauncher({ check_server: () => ({ url, insecure: false, unverified: false, moved: true }) });
    await submit("notes.example.org");
    expect(message.textContent).toBe(leadsTo(url));
    expect(message.textContent).toContain(url);
    expect(message).not.toHaveProperty("innerHTML");
  });

  // Its end says whose it is: a long one goes on in the next line instead of out of the window.
  it("breaks a long address", () => {
    const css = readFileSync(join(dir, "launcher.css"), "utf8");
    expect(/^#message \{([^}]*)\}/m.exec(css)?.[1]).toContain("overflow-wrap: anywhere;");
  });

  it("names the address in every language", () => {
    for (const texts of Object.values(TEXT)) expect(texts.moved!.split("{url}")).toHaveLength(2);
  });
});

// ios.js, before launcher.js: on an iPhone the settings have other names than on Android.
describe("the launcher on an iPhone or iPad", () => {
  const ios = readFileSync(join(dir, "ios.js"), "utf8");
  const IPHONE = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148", maxTouchPoints: 5 };
  const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)";
  type Texts = Record<string, Record<string, string>>;
  function started(navigator: object) {
    const heard: Record<string, (event: object) => void> = {};
    const window: { whispmindTexts?: Texts; addEventListener: (type: string, listener: (event: object) => void) => void } = {
      addEventListener: (type, listener) => void (heard[type] = listener),
    };
    const replace = vi.fn();
    runInNewContext(ios, { window, navigator, location: { replace } });
    return { texts: window.whispmindTexts, heard, replace };
  }

  it("says every text that names Android otherwise, in every language", () => {
    const { texts } = started(IPHONE);
    const android = Object.keys(TEXT.en!).filter((key) => /Android/.test(TEXT.en![key]!));
    expect(android.length).toBeGreaterThan(0);
    for (const lang of Object.keys(TEXT)) {
      expect(Object.keys(texts![lang]!).sort(), lang).toEqual(android.sort());
      for (const text of Object.values(texts![lang]!)) expect(text).not.toMatch(/Android/);
    }
    for (const text of Object.values(texts!.fr!)) expect(text).not.toMatch(/ [:;?!»]|« /);
  });

  // docs/TRANSLATING.md. The rest of the list of servers says so too, and "cihaz" for the device.
  it("says siz in Turkish", () => {
    for (const text of Object.values(started(IPHONE).texts!.tr!)) {
      expect(text).not.toMatch(/(?<!\p{L})(dene|yükle|etkinleştir|seç|yaptıysan)(?!\p{L})/u);
      expect(text).not.toContain("aygıt");
    }
  });

  it("is told from a Mac, which has the texts of launcher.js, and from Android", () => {
    expect(started({ userAgent: MAC, maxTouchPoints: 5 }).texts).toBeDefined();
    for (const other of [{ userAgent: MAC, maxTouchPoints: 0 }, { userAgent: "Mozilla/5.0 (Linux; Android 16; wv)", maxTouchPoints: 5 }]) expect(started(other).texts).toBeUndefined();
  });

  it("shows the list again when a swipe leads back to it as it was left", () => {
    const { heard, replace } = started(IPHONE);
    heard.pageshow!({ persisted: false });
    expect(replace).not.toHaveBeenCalled();
    heard.pageshow!({ persisted: true });
    expect(replace).toHaveBeenCalledWith("index.html?choose=1");
  });

  it("lets the keyboard change nothing in an address", () => {
    const address = /<input id="url"[^>]*>/.exec(page)![0];
    for (const said of ['autocapitalize="off"', 'autocorrect="off"', 'spellcheck="false"']) expect(address).toContain(said);
  });

  it("has letters in its fields that an iPhone doesn't zoom in on", () => {
    const css = readFileSync(join(dir, "launcher.css"), "utf8");
    const size = /@supports \(-webkit-touch-callout: none\) \{\s*input \{\s*font-size: (\d+)px;/.exec(css)?.[1];
    expect(Number(size)).toBeGreaterThanOrEqual(16);
    // After the rule for all, whose size it takes the place of.
    expect(css.indexOf("-webkit-touch-callout")).toBeGreaterThan(css.indexOf("\ninput {"));
  });

  it("comes before the launcher, whose texts look there first", () => {
    expect(page.indexOf('src="ios.js"')).toBeLessThan(page.indexOf('src="launcher.js"'));
    expect(script).toContain("window.whispmindTexts?.[lang]?.[key] ??");
  });
});
