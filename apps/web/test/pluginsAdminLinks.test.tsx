import { act, useRef, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, parsePath, Route, Routes, useLocation, useNavigate, type NavigateFunction } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@whispmind/shared";
import { FakeDocument, FakeNode, inSight, press, propsOf } from "./fakeDom";
import { settled } from "./settled";

// The plugins of the instance drawn for real: the link from the assistant's row to "Administration › AI", and the row
// an address names (/admin/plugins#assistant), which the link from there leads to.

const server = vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  /** The list is answered only once this is resolved: it is on its way. */
  return { held: null as Promise<void> | null, plugins: null as object[] | null };
});
vi.mock("../src/lib/api", async (original) => {
  const real = await original<typeof import("../src/lib/api")>();
  const plugin = (id: string, name: string) => ({ id, name, description: "", version: "1.0.0", builtin: true, enabled: true, settings: [], values: {} });
  return {
    ...real,
    api: async () => {
      await server.held;
      return { plugins: server.plugins ?? [plugin("assistant", "Assistant"), plugin("other", "Other")], broken: [], canInstall: false, folder: null, desktop: false };
    },
  };
});

import { useScrollMemory } from "../src/lib/scrollMemory";
import { PluginsAdmin } from "../src/pages/PluginsAdmin";

let doc: FakeDocument;
let client: QueryClient;
let root: { unmount: () => void } | null = null;
/** The plugin rows the page was moved to, in order. */
let scrolled: (string | null)[];

beforeEach(() => {
  doc = new FakeDocument();
  scrolled = [];
  server.held = null;
  server.plugins = null;
  Object.assign(FakeNode.prototype, {
    scrollIntoView(this: FakeNode) {
      scrolled.push(this.getAttribute("data-plugin"));
    },
  });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  client.clear();
  delete (FakeNode.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  vi.unstubAllGlobals();
});

async function does(fn: () => void) {
  await act(async () => fn());
  await settled();
}

/** Goes to an address of the app, as a link anywhere on the page does. */
let follow: NavigateFunction;
function Where() {
  useLocation();
  follow = useNavigate();
  return null;
}

/** The <main> that scrolls the pages in the app. */
function Frame({ children }: { children: ReactNode }) {
  const main = useRef<HTMLElement>(null);
  useScrollMemory(main);
  return <main ref={main}>{children}</main>;
}

let visits = 0;

/** Draws the plugins at an address, as a visit of its own: its first entry has a key no other test has used. */
async function draw(at: string, props: { only?: string[] } = {}) {
  const { createRoot } = await import("react-dom/client");
  const box = doc.body.appendChild(doc.createElement("div"));
  const drawn = createRoot(box as unknown as Element);
  root = drawn;
  await does(() =>
    drawn.render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[{ ...parsePath(at), key: `visit-${++visits}` }]}>
          <Frame>
            <Routes>
              <Route path="/page/ideas" element={null} />
              <Route path="*" element={<PluginsAdmin {...props} />} />
            </Routes>
          </Frame>
          <Where />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  const row = (id: string) => doc.body.querySelector(`[data-plugin='${id}']`);
  const button = (id: string) => row(id)!.querySelector("[aria-expanded]")!;
  const search = () => doc.body.querySelectorAll("input").find((input) => input.getAttribute("aria-label") === t("plugins.search"))!;
  return {
    row,
    open: (id: string) => button(id).getAttribute("aria-expanded") === "true",
    press: (id: string) => does(() => press(button(id))),
    search: (text: string) => does(() => propsOf(search()).onChange({ target: { value: text } })),
    searched: () => propsOf(search()).value as string,
    go: (to: string) => does(() => void follow(to)),
    back: () => does(() => void follow(-1)),
  };
}

describe("the long help of a plugin's setting", () => {
  const line = "The address of the service that draws the maps of a page.";
  const rest = "Leave it empty if you don't want it. Every address somebody types is sent to that service, and each one costs a cent.";
  const plugin = (builtin: boolean, more: object) => ({ id: "atlas", name: "Atlas", description: "", version: "1.0.0", builtin, enabled: true, values: {}, settings: [{ key: "url", label: "Address", type: "text", help: `${line} ${rest}`, ...more }] });
  const drawn = async (builtin: boolean, more = {}) => {
    server.plugins = [plugin(builtin, more)];
    const page = await draw("/admin/plugins");
    await page.press("atlas");
    return { all: inSight(page.row("atlas")!), signs: page.row("atlas")!.querySelectorAll("[data-help-sign]").length };
  };

  it("stays in sight in a plugin somebody added: nobody knows whether it warns of something", async () => {
    const { all, signs } = await drawn(false);
    expect([all.includes(line), all.includes(rest), signs]).toEqual([true, true, 0]);
  });

  it("is split once its author says what has to stay in sight, or that nothing has to", async () => {
    const { all, signs } = await drawn(false, { notice: "Each address costs a cent." });
    expect([all.includes(`${line} Each address costs a cent.`), all.includes(rest), signs]).toEqual([true, false, 1]);
  });

  it("is split with an empty notice too, and in the plugins that come along", async () => {
    expect(await drawn(false, { notice: "" })).toMatchObject({ signs: 1 });
    await act(async () => root?.unmount());
    root = null;
    client.clear();
    doc.body.childNodes = [];
    expect(await drawn(true)).toMatchObject({ signs: 1 });
  });
});

describe("the settings of a plugin with many of them", () => {
  it("stand under headings, each above the first of its settings", async () => {
    const setting = (key: string, section?: string) => ({ key, label: `The ${key}`, type: "text", section });
    server.plugins = [{ id: "atlas", name: "Atlas", description: "", version: "1.0.0", builtin: true, enabled: true, values: {}, settings: [setting("url", "Service"), setting("key"), setting("color", "Looks")] }];
    const page = await draw("/admin/plugins");
    await page.press("atlas");
    const form = page.row("atlas")!.querySelector("form")!;
    expect(form.querySelectorAll("h3").map((h) => h.textContent)).toEqual(["Service", "Looks"]);
    expect(inSight(form)).toMatch(/^ServiceThe urlThe keyLooksThe color/);
  });
});

describe("a setting that gives a line of its own", () => {
  const atlas = (settings: object[], more = {}) => [{ id: "atlas", name: "Atlas", description: "Draws maps, and says where the pins are. Each person sees their own.", version: "1.0.0", builtin: false, enabled: true, values: {}, settings, ...more }];
  const shown = async (plugins: object[]) => {
    server.plugins = plugins as typeof server.plugins;
    const page = await draw("/admin/plugins");
    await page.press("atlas");
    return page.row("atlas")!;
  };

  it("shows nothing else, and its help and notice wait whole behind the sign", async () => {
    const row = await shown(atlas([{ key: "url", label: "Address", type: "text", line: "Typed addresses go there.", help: "The service that draws the maps.", notice: "Each address costs a cent.", placeholder: "https://maps.example" }]));
    const form = row.querySelector("form")!;
    expect(inSight(form)).toMatch(/^AddressTyped addresses go there\.Save settings/);
    expect(form.querySelector("[data-help-text]")!.textContent).toBe("The service that draws the maps. Each address costs a cent.");
    expect(form.querySelector("input")!.getAttribute("placeholder")).toBe("https://maps.example");
  });

  it("shows its name alone with an empty line", async () => {
    const row = await shown(atlas([{ key: "url", label: "Address", type: "text", line: "", help: "The service that draws the maps.", notice: "" }]));
    expect(inSight(row.querySelector("form")!)).toMatch(/^AddressSave settings/);
    expect(row.querySelector("form")!.querySelectorAll("[data-help-sign]")).toHaveLength(1);
  });

  it("is folded at the end of its section when it is rare, and unfolded for a secret that the save would delete", async () => {
    const settings = [
      { key: "key", label: "Key", type: "password", tiedTo: ["url"], line: "", rare: true, section: "Service", sectionLine: "It costs." },
      { key: "url", label: "Address", type: "text", line: "" },
      { key: "color", label: "Colour", type: "text", line: "", section: "Looks" },
    ];
    const row = await shown(atlas(settings, { values: { key: { set: true } } }));
    const form = row.querySelector("form")!;
    expect(inSight(form)).toMatch(/^ServiceIt costs\.AddressMore \(1\)· in use: 1KeyLooksColour/);
    const fold = () => propsOf(form.querySelector("[data-more-settings]")!).open;
    expect(fold()).toBe(false);
    await does(() => propsOf(form.querySelectorAll("input").find((input) => propsOf(input).type === "text")!).onChange({ target: { value: "https://other.example" } }));
    expect(fold()).toBe(true);
    expect(inSight(form)).toContain(t("plugins.passwordDropped", { setting: "Address", secret: "Key" }));
  });

  it("goes with a plugin described in a few words, whose description waits behind a sign", async () => {
    const row = await shown(atlas([], { summary: "Draws maps." }));
    expect(inSight(row)).toContain("Draws maps.");
    expect(inSight(row)).not.toContain("says where the pins are");
    expect(row.textContent).toContain("says where the pins are");
    await act(async () => root?.unmount());
    root = null;
    client.clear();
    doc.body.childNodes = [];
    // Without them, all of it stays as it was.
    expect(inSight(await shown(atlas([], { summary: null })))).toContain("says where the pins are");
  });
});

describe("a field of a plugin's settings", () => {
  it("is called by its name alone, with the text below it as its description", async () => {
    const long = `The address of the service that draws the maps. ${"It may be on your local network. ".repeat(4)}`.trim();
    const settings = [
      { key: "url", label: "Address", type: "text", help: "Empty: none.", notice: "What is typed goes there." },
      { key: "map", label: "Maps", type: "text", help: long },
      { key: "key", label: "Key", type: "password", tiedTo: ["url"], notice: "Another address deletes it." },
      { key: "kind", label: "Kind", type: "select", options: [{ value: "a", label: "A" }] },
    ];
    server.plugins = [{ id: "atlas", name: "Atlas", description: "", version: "1.0.0", builtin: true, enabled: true, values: { key: { set: true } }, settings }];
    const page = await draw("/admin/plugins");
    await page.press("atlas");
    const form = page.row("atlas")!.querySelector("form")!;
    const byId = (id: string) => form.querySelectorAll("[id]").find((node) => node.getAttribute("id") === id)!.textContent;
    const fields = () => [...form.querySelectorAll("input"), ...form.querySelectorAll("select")];
    const said = () =>
      fields().map((field) => {
        const by = field.getAttribute("aria-labelledby");
        const name = by ? byId(by) : form.querySelectorAll("label").find((label) => propsOf(label).htmlFor === field.getAttribute("id"))!.textContent;
        return [name, (field.getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean).map(byId)];
      });
    expect(said()).toEqual([
      ["Address", ["Empty: none. What is typed goes there."]],
      ["Maps", ["The address of the service that draws the maps."]],
      ["Key", ["Another address deletes it."]],
      ["Kind", []],
    ]);
    // A saved secret that this save would delete: whoever hears the field hears that first.
    await does(() => propsOf(fields()[0]!).onChange({ target: { value: "https://maps.example" } }));
    expect(said()[2]).toEqual(["Key", [t("plugins.passwordDropped", { setting: "Address", secret: "Key" }), "Another address deletes it."]]);
  });
});

describe("the button that saves the settings", () => {
  it("stays at the edge of the window while there is something to save, and says there that it was saved", async () => {
    server.plugins = [{ id: "atlas", name: "Atlas", description: "", version: "1.0.0", builtin: true, enabled: true, values: {}, settings: [{ key: "url", label: "Address", type: "text" }] }];
    const page = await draw("/admin/plugins");
    await page.press("atlas");
    const form = page.row("atlas")!.querySelector("form")!;
    const bar = () => form.querySelector("[data-save-settings]")!;
    const stays = () => /(^| )sticky( |$)/.test(bar().getAttribute("class")!);
    const moved = vi.fn();
    const focus = (visibly: boolean) => propsOf(form).onFocus({ target: { matches: (which: string) => which === ":focus-visible" && visibly, scrollIntoView: moved } });
    focus(true);
    expect([stays(), moved.mock.calls]).toEqual([false, []]);
    await does(() => propsOf(form.querySelector("input")).onChange({ target: { value: "https://maps.example" } }));
    expect(stays()).toBe(true);
    // The keyboard never goes to something that lies behind it; under a press, nothing moves.
    focus(false);
    expect(moved).not.toHaveBeenCalled();
    focus(true);
    expect(moved.mock.calls).toEqual([[{ block: "nearest" }]]);
    await does(() => void propsOf(form).onSubmit({ preventDefault: () => {} }));
    expect([stays(), bar().textContent]).toEqual([true, `${t("plugins.saveSettings")}${t("common.saved")}`]);
    // A box around it that hides what doesn't fit counts as one that scrolls: the button would stay at the end of that, out of sight.
    for (let node = bar().parentNode as FakeNode | null; node?.getAttribute; node = node.parentNode as FakeNode | null) expect(node.getAttribute("class") ?? "").not.toMatch(/overflow-(hidden|auto|y-auto|scroll)/);
  });
});

describe("the links between the plugins and Administration › AI", () => {
  it("links the assistant's row to Administration › AI", async () => {
    await draw("/admin/plugins");
    const found = doc.body.querySelectorAll("[data-ai-settings-link]");
    expect(found).toHaveLength(1);
    expect(found[0]!.getAttribute("href")).toBe("/admin/ai");
  });

  it("has no such link in the setup assistant, and no advice on installing, which isn't done there", async () => {
    const page = await draw("/admin/setup", { only: ["assistant"] });
    expect(page.row("assistant")).not.toBeNull();
    expect(doc.body.textContent).not.toContain(t("plugins.line"));
    expect(doc.body.querySelectorAll("[data-ai-settings-link]")).toHaveLength(0);
  });

  it("opens the row the address names once the list is there", async () => {
    let answer = () => {};
    server.held = new Promise((done) => (answer = done));
    const page = await draw("/admin/plugins#assistant");
    expect(page.row("assistant")).toBeNull();
    await does(answer);
    expect(page.open("assistant")).toBe(true);
    expect(page.open("other")).toBe(false);
    expect(scrolled).toEqual(["assistant"]);
    // Below the phone's top bar and the row of tabs, as the cards are.
    expect(page.row("assistant")!.getAttribute("class")).toBe("scroll-mt-28 lg:scroll-mt-16");
  });

  it("opens it again on a later visit, and clears a search that hid it", async () => {
    const page = await draw("/admin/plugins#assistant");
    await page.press("assistant");
    expect(page.open("assistant")).toBe(false);
    await page.go("/admin/plugins#assistant");
    expect(page.open("assistant")).toBe(true);
    expect(scrolled).toEqual(["assistant", "assistant"]);
    await page.search("Other");
    expect(page.row("assistant")).toBeNull();
    await page.go("/admin/plugins#assistant");
    expect(page.searched()).toBe("");
    expect(page.open("assistant")).toBe(true);
    expect(scrolled).toEqual(["assistant", "assistant", "assistant"]);
  });

  it("opens the assistant's row without scrolling when the page was put back", async () => {
    const page = await draw("/page/ideas");
    await page.go("/admin/plugins#assistant");
    expect(scrolled).toEqual(["assistant"]);
    await page.go("/page/ideas");
    expect(page.row("assistant")).toBeNull();
    await page.back();
    expect(page.open("assistant")).toBe(true);
    expect(scrolled).toEqual(["assistant"]);
    // The link followed again moves to the row again.
    await page.go("/admin/plugins#assistant");
    expect(scrolled).toEqual(["assistant", "assistant"]);
  });

  it("does not open it again when a search hid it and is emptied", async () => {
    const page = await draw("/admin/plugins#assistant");
    await page.press("assistant");
    await page.search("Other");
    expect(page.row("assistant")).toBeNull();
    await page.search("");
    expect(page.open("assistant")).toBe(false);
    expect(scrolled).toEqual(["assistant"]);
  });

  it("opens nothing in the setup assistant, whatever the address says", async () => {
    const page = await draw("/admin/setup#assistant", { only: ["assistant"] });
    expect(page.open("assistant")).toBe(false);
    expect(scrolled).toEqual([]);
  });
});
