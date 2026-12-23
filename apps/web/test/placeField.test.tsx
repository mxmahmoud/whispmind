import { act, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, type PageSummary, type RoutineRefs, type SearchResult } from "@whispmind/shared";
import { FakeDocument, press, propsOf, type FakeNode } from "./fakeDom";

// Choosing a page or a database: the chip and its "Change", the search drawn under it, what it leaves out, and the keyboard.

const { server } = vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  // `answers` stands in for the usual results; `held` keeps every search waiting until it is let go.
  return { server: { asked: [] as string[], answers: null as SearchResult[] | null, held: null as Promise<void> | null } };
});
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string) => {
    server.asked.push(path);
    if (path === "/pages/templates") return { pages: [{ id: "tpl" } as PageSummary] };
    await server.held;
    // As the server does: one kind if asked for, and no more than the limit.
    const params = new URLSearchParams(path.split("?")[1]);
    const kind = params.get("kind");
    const all = server.answers ?? found;
    return { results: (kind ? all.filter((r) => r.kind === kind) : all).slice(0, Number(params.get("limit"))) };
  },
}));

import { PlaceField } from "../src/routines/PlaceField";
import { SourceChooser, type ChosenPlace } from "../src/routines/SourceChooser";

const hit = (id: string, title: string, kind: SearchResult["kind"]): SearchResult => ({ id, title, icon: null, kind, path: [], snippet: "" });
const found = [
  hit("p1", "Ideas", "page"),
  hit("row", "A row", "row"),
  hit("tpl", "Template", "page"),
  hit("d1", "Appointments", "database"),
  hit("p2", "", "page"),
];

let doc: FakeDocument;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
beforeEach(() => {
  doc = new FakeDocument();
  server.asked.length = 0;
  server.answers = null;
  server.held = null;
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, matchMedia: () => ({ matches: true }) }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  vi.unstubAllGlobals();
});

const wait = (ms: number) => act(async () => void (await new Promise((done) => setTimeout(done, ms))));
async function does(fn: () => void) {
  await act(async () => fn());
  // The search waits for a pause in typing; what that sets off is drawn when the first wait ends, and answered in the second.
  await wait(200);
  await wait(20);
}

async function draw(node: ReactNode) {
  const { createRoot } = await import("react-dom/client");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  const box = doc.body.appendChild(doc.createElement("div"));
  root = createRoot(box as unknown as Element);
  await does(() => root!.render(<QueryClientProvider client={client}>{node}</QueryClientProvider>));
  const all = (selector: string) => box.querySelectorAll(selector);
  const input = () => box.all().find((n) => n.nodeName === "INPUT")!;
  const type = (value: string) => does(() => propsOf(input()).onChange({ target: { value } }));
  const key = async (name: string, target: FakeNode = input()) => {
    const e = { key: name, target, defaultPrevented: false, preventDefault: () => (e.defaultPrevented = true), stopPropagation: () => {} };
    await does(() => propsOf(all("[data-source-chooser]")[0]).onKeyDown(e));
    return e;
  };
  return {
    box,
    all,
    input,
    type,
    key,
    results: () => all("[data-source-result]").map((n) => n.getAttribute("data-source-result")),
    press: (what: string) => does(() => press(all(what)[0])),
    text: () => box.textContent,
  };
}

describe("the chooser of a page or database", () => {
  it("lists what changed last before something is typed, and says so", async () => {
    const changed = (id: string, kind: SearchResult["kind"], day: number) => ({ ...hit(id, id, kind), updatedAt: `2030-01-0${day}T08:00:00.000Z` });
    server.answers = [changed("p5", "page", 5), changed("row", "row", 4), changed("d3", "database", 3), changed("tpl", "page", 2), changed("p1", "page", 1)];
    const chooser = await draw(<SourceChooser onPick={() => {}} />);
    expect(chooser.results()).toEqual(["p5", "d3", "p1"]);
    const recent = () => chooser.all("[data-source-recent]").map((n) => n.textContent);
    expect(recent()).toEqual([t("routine.place.recent")]);
    await chooser.type("p");
    expect(recent()).toEqual([]);
    await chooser.type("");
    expect(recent()).toEqual([t("routine.place.recent")]);
  });

  it("has no line over a list that is empty", async () => {
    server.answers = [];
    const chooser = await draw(<SourceChooser onPick={() => {}} />);
    expect(chooser.all("[data-source-recent]")).toHaveLength(0);
    expect(chooser.text()).toContain(t("routine.place.none"));
  });

  it("finds pages and databases by turns, no rows or templates", async () => {
    const chooser = await draw(<SourceChooser onPick={() => {}} />);
    server.asked.length = 0;
    await chooser.type("a");
    expect(chooser.results()).toEqual(["d1", "p1", "p2"]);
    expect(server.asked.filter((path) => path.startsWith("/search"))).toEqual(["/search?q=a&kind=database&limit=30", "/search?q=a&kind=page&limit=30"]);
    expect(chooser.text()).toContain(t("common.untitled"));
  });

  it("offers a page although more rows than the server answers with match better", async () => {
    server.answers = [...Array.from({ length: 30 }, (_, i) => hit(`r${i}`, "Alex", "row")), hit("alex", "Alex", "page")];
    const chooser = await draw(<SourceChooser onPick={() => {}} />);
    await chooser.type("Alex");
    expect(chooser.results()).toEqual(["alex"]);
  });

  it("asks for one kind only, and lists it at once", async () => {
    const chooser = await draw(<SourceChooser only="database" onPick={() => {}} />);
    expect(chooser.results()).toEqual(["d1"]);
    expect(server.asked).toContain("/search?q=&kind=database&limit=30");
    expect(chooser.input().getAttribute("aria-label")).toBe(t("routine.place.searchDatabases"));
  });

  it("leaves out what is excluded, and says when nothing is left", async () => {
    const chooser = await draw(<SourceChooser only="database" exclude={["d1"]} onPick={() => {}} />);
    expect(chooser.results()).toEqual([]);
    expect(chooser.text()).toContain(t("routine.place.none"));
  });

  it("is used with the keyboard: arrows and Enter", async () => {
    const picked: ChosenPlace[] = [];
    const chooser = await draw(<SourceChooser onPick={(p) => picked.push(p)} />);
    await chooser.type("a");
    expect(doc.activeElement).toBe(chooser.input());
    await chooser.key("ArrowDown");
    expect(chooser.all("[data-source-result]").map((n) => n.getAttribute("aria-selected"))).toEqual(["false", "true", "false"]);
    await chooser.key("Enter");
    expect(picked).toEqual([{ id: "p1", title: "Ideas", icon: null, kind: "page" }]);
    // A result has 44 px to tap, and is a button of its own.
    expect(chooser.all("[data-source-result]")[0]!.getAttribute("class")).toContain("min-h-11");
    expect(chooser.input().getAttribute("class")).toContain("min-h-11");
  });

  it("scrolls the entry the arrows reach into view", async () => {
    const chooser = await draw(<SourceChooser onPick={() => {}} />);
    await chooser.type("a");
    const seen: string[] = [];
    for (const row of chooser.all("[data-source-result]"))
      Object.assign(row.parentNode!, { scrollIntoView: (options: { block: string }) => seen.push(`${row.getAttribute("data-source-result")} ${options.block}`) });
    await chooser.key("ArrowDown");
    await chooser.key("ArrowDown");
    await chooser.key("ArrowUp");
    expect(seen).toEqual(["p1 nearest", "p2 nearest", "p1 nearest"]);
  });

  it("takes no Enter before the list answers what is typed", async () => {
    server.answers = [hit("d2", "Recently changed", "database"), hit("d3", "Ideas", "database")];
    const picked: string[] = [];
    const chooser = await draw(<SourceChooser only="database" onPick={(p) => picked.push(p.id)} />);
    expect(chooser.results()).toEqual(["d2", "d3"]);
    let answer = () => {};
    server.held = new Promise<void>((done) => (answer = done));
    const enter = () =>
      act(async () => propsOf(chooser.all("[data-source-chooser]")[0]).onKeyDown({ key: "Enter", target: chooser.input(), preventDefault: () => {} }));
    // Before the pause in typing has passed.
    await act(async () => propsOf(chooser.input()).onChange({ target: { value: "Ideas" } }));
    await enter();
    // Asked, and not answered: the old list still stands.
    await wait(200);
    expect(chooser.results()).toEqual(["d2", "d3"]);
    await enter();
    expect(picked).toEqual([]);
    server.answers = [hit("d3", "Ideas", "database")];
    await does(answer);
    await chooser.key("Enter");
    expect(picked).toEqual(["d3"]);
  });

  it("takes Escape: clears what was typed, or closes where it can be closed, and otherwise leaves it", async () => {
    const chooser = await draw(<SourceChooser onPick={() => {}} />);
    expect((await chooser.key("Escape")).defaultPrevented).toBe(false);
    await chooser.type("a");
    expect((await chooser.key("Escape")).defaultPrevented).toBe(true);
    expect(propsOf(chooser.input()).value).toBe("");
    await act(async () => root!.unmount());
    const cancel = vi.fn();
    const closable = await draw(<SourceChooser onPick={() => {}} onCancel={cancel} />);
    expect((await closable.key("Escape")).defaultPrevented).toBe(true);
    expect(cancel).toHaveBeenCalledOnce();
  });
});

describe("the field of one chosen page or database", () => {
  const refs: RoutineRefs["pages"] = { p1: { title: "Ideas", icon: null, kind: "page" } };

  function Held({ value: first = null, only, exclude, onPick }: { value?: string | null; only?: "page" | "database"; exclude?: string[]; onPick?: (p: ChosenPlace) => void }) {
    const [value, setValue] = useState(first);
    return (
      <PlaceField
        value={value}
        refs={refs}
        label="Choose a database"
        only={only}
        exclude={exclude}
        onPick={(p) => {
          onPick?.(p);
          setValue(p.id);
        }}
      />
    );
  }

  it("offers its label while nothing is chosen, and a chip with Change afterwards", async () => {
    const picks: ChosenPlace[] = [];
    const field = await draw(<Held only="database" onPick={(p) => picks.push(p)} />);
    expect(field.all("[data-place-open]")[0]!.textContent).toBe("Choose a database");
    expect(field.all("[data-place-open]")[0]!.getAttribute("class")).toContain("min-h-11");
    await field.press("[data-place-open]");
    await field.press("[data-source-result]");
    expect(picks.map((p) => p.id)).toEqual(["d1"]);
    expect(field.all("[data-source-chooser]")).toHaveLength(0);
    // The name is known from the pick, though the refs don't have it yet.
    expect(field.all("[data-place-chip]")[0]!.textContent).toContain("Appointments");
    expect(field.all("[data-place-open]")[0]!.textContent).toBe(t("routine.place.change"));
    expect(doc.activeElement).toBe(field.all("[data-place-open]")[0]);
  });

  it("changes the choice, and does not offer the chosen one again", async () => {
    const field = await draw(<Held value="p1" />);
    expect(field.all("[data-place-chip]")[0]!.textContent).toContain("Ideas");
    await field.press("[data-place-open]");
    await field.type("a");
    expect(field.results()).toEqual(["d1", "p2"]);
    await field.press("[data-source-result]");
    expect(field.all("[data-place-chip]")[0]!.textContent).toContain("Appointments");
  });

  it("passes the kind and what to leave out on to the search", async () => {
    const field = await draw(<Held only="page" exclude={["p1"]} />);
    await field.press("[data-place-open]");
    expect(field.results()).toEqual(["p2"]);
  });

  it("closes the chooser with Escape and gives the keyboard back", async () => {
    const field = await draw(<Held value="p1" />);
    await field.press("[data-place-open]");
    expect((await field.key("Escape")).defaultPrevented).toBe(true);
    expect(field.all("[data-source-chooser]")).toHaveLength(0);
    expect(doc.activeElement).toBe(field.all("[data-place-open]")[0]);
  });

  it("names a page without a ref as one that can't be opened, never by its id", async () => {
    const field = await draw(<Held value="secret-id" />);
    expect(field.all("[data-place-chip]")[0]!.textContent).toBe(t("routine.place.unknown"));
    expect(field.text()).not.toContain("secret-id");
  });
});
