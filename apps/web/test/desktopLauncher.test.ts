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
    expect(Object.keys(TEXT).sort()).toEqual(["de", "en", "es", "fr", "it"]);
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

  // The Android app shows the same picker, with no local space: nothing else may speak of a computer.
  it("speak of a computer only for the local space", () => {
    const computer: string[] = [];
    for (const [lang, texts] of Object.entries(TEXT)) {
      for (const [key, text] of Object.entries(texts)) {
        if (!LOCAL_SPACE.has(key) && /computer|ordinateur|ordenador|desktop/i.test(text)) computer.push(`${lang}.${key}: ${text}`);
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

/** Opens the picker in an app that answers its commands with `answers`. */
async function openLauncher(answers: Answers, state: Record<string, unknown> = {}) {
  const page = new Map<string, ReturnType<typeof element>>();
  const byId = (id: string) => page.get(id) ?? page.set(id, element()).get(id)!;
  const calls: string[] = [];
  const app: Answers = { launcher_state: () => ({ profiles: [], last: null, lang: "en", version: "1.0.0", localAvailable: true, ...state }), ...answers };
  const invoke = async (command: string) => {
    calls.push(command);
    return app[command]!();
  };
  runInNewContext(script, {
    window: { __TAURI__: { core: { invoke } } },
    document: { getElementById: byId, createElement: element, querySelectorAll: () => [], documentElement: {}, body: {} },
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
    calls,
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

  it("does not blame a server while the local space starts", async () => {
    const { byId } = await openLauncher({ open_local: () => new Promise(() => {}) }, { last: "local" });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(byId("splash-hint").textContent).toBe(text.slowHint);
    expect(byId("splash-cancel").hidden).toBe(true);
  });
});
