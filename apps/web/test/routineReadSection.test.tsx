import { act, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  NO_AI_SOURCES,
  setLocaleResolver,
  t,
  type AiStep,
  type DatabaseData,
  type Locale,
  type PublicUser,
  type RoutineRefs,
  type SearchResult,
} from "@whispmind/shared";
import { FakeDocument, press, propsOf } from "./fakeDom";
import { settled } from "./settled";

// The row "What it may read", drawn for real: the chips and what they write, "everything", the web, the row, fixed steps.

const { server } = vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return { server: { found: [] as SearchResult[], asked: [] as string[] } };
});
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string) => {
    server.asked.push(path);
    if (path === "/pages/templates") return { pages: [] };
    if (path.startsWith("/databases/")) return { database };
    const params = new URLSearchParams(path.split("?")[1]);
    return { results: server.found.filter((r) => !params.get("kind") || r.kind === params.get("kind")) };
  },
}));

import type { RoutineForm } from "../src/routines/form";
import { newForm, rowsFor } from "../src/routines/form";
import { Read } from "../src/routines/sections/Read";
import type { EditorContext } from "../src/routines/sections/types";

const database = {
  id: "db1",
  title: "Appointments",
  properties: [{ id: "p_link", name: "Link", type: "url", config: {}, position: 0 }],
  views: [{ id: "v_soon", name: "Soon", type: "table" }],
  rows: [],
} as unknown as DatabaseData;

const user = { id: "u1", name: "Alex", role: "member" } as PublicUser;
const offers = { ai: true, web: true, weather: true };

const emptyRefs = (): RoutineRefs => ({ pages: {}, views: {}, people: {} });
const form = (over: Partial<RoutineForm> = {}): RoutineForm => ({ ...newForm(user, offers), ...over });
const reading = (sources: Partial<RoutineForm["task"]["sources"]>, over: Partial<RoutineForm> = {}) => {
  const base = form(over);
  return { ...base, task: { ...base.task, sources: { ...NO_AI_SOURCES, ...sources } } };
};

const hit = (id: string, title: string, kind: SearchResult["kind"]): SearchResult => ({ id, title, icon: null, kind, path: [], snippet: "" });

let doc: FakeDocument;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
beforeEach(() => {
  doc = new FakeDocument();
  server.found = [hit("p_new", "Ideas", "page"), hit("db1", "Appointments", "database")];
  server.asked.length = 0;
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, matchMedia: () => ({ matches: true }) }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  setLocaleResolver(() => "en");
  vi.unstubAllGlobals();
});

async function does(fn: () => void) {
  await act(async () => fn());
  // The search waits for a pause in typing.
  await settled(200);
}

async function draw(first: RoutineForm, ctx: Partial<EditorContext> = {}, prime?: (client: QueryClient) => void) {
  const { createRoot } = await import("react-dom/client");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  prime?.(client);
  const box = doc.body.appendChild(doc.createElement("div"));
  const state = { form: first };
  const context: EditorContext = { user, refs: emptyRefs(), database: null, offers, nextRunAt: null, mine: true, reduced: false, ...ctx };
  function Held() {
    const [current, setCurrent] = useState(first);
    state.form = current;
    return <Read form={current} set={(patch) => setCurrent((f) => ({ ...f, ...patch }))} ctx={context} />;
  }
  root = createRoot(box as unknown as Element);
  await does(() => root!.render(<QueryClientProvider client={client}><Held /></QueryClientProvider>));
  const all = (selector: string) => box.querySelectorAll(selector);
  const option = (name: string) => all(`[data-routine-option='${name}']`)[0];
  const flip = (name: string) => does(() => press(option(name)!.querySelector("[role='switch']")!));
  const toggle = (name: string) => option(name)?.querySelector("[role='switch']");
  return {
    box,
    all,
    client,
    state,
    context,
    text: () => box.textContent,
    press: (selector: string) => does(() => press(all(selector)[0])),
    option,
    flip,
    toggle,
    choose: (selector: string, value: string) => does(() => propsOf(all(selector)[0]).onChange({ target: { value } })),
    add: async (id: string, q = "a") => {
      await does(() => press(all("[data-read-add]")[0]));
      const input = box.all().find((n) => n.nodeName === "INPUT")!;
      await does(() => propsOf(input).onChange({ target: { value: q } }));
      await does(() => press(all(`[data-source-result='${id}']`)[0]));
    },
  };
}

const sourcesOfTask = (f: RoutineForm) => f.task.sources;

describe("what a routine may read", () => {
  it("says first that it runs as you, for a personal routine and for a database's", async () => {
    for (const databaseId of [null, "db1"]) {
      const row = await draw(form({ databaseId }));
      expect(row.all("[data-read-as-you]")[0]!.textContent).toBe(t("routine.read.asYou"));
      expect(row.box.all()[1]).toBe(row.all("[data-read-as-you]")[0]);
      await act(async () => root!.unmount());
    }
  });

  it("says whom someone else's routine runs as, until it is taken over", async () => {
    const theirs = reading({ workspace: true }, { owned: false });
    const row = await draw(theirs, { mine: false, ownerName: "Sam" });
    expect(row.all("[data-read-as-you]")[0]!.textContent).toBe("Runs as Sam, with their rights.");
    expect(row.all("[data-read-everything]")[0]!.textContent).toBe("Everything Sam can read");
    await act(async () => root!.unmount());
    const unnamed = await draw(theirs, { mine: false, ownerName: null });
    expect(unnamed.all("[data-read-as-you]")[0]!.textContent).toBe("Runs as someone else, with their rights.");
  });

  it("adds pages and databases, and removes them again", async () => {
    const row = await draw(reading({}));
    await row.add("p_new");
    await row.add("db1");
    expect(sourcesOfTask(row.state.form).pages).toEqual([{ id: "p_new", subpages: false }]);
    expect(sourcesOfTask(row.state.form).databases).toEqual([{ id: "db1", viewId: null }]);
    // The name of a new pick is kept for the closed line of the row.
    expect(row.context.refs.pages.p_new).toEqual({ title: "Ideas", icon: null, kind: "page" });
    expect(row.text()).toContain("Ideas");
    await row.press("[data-source-remove]");
    expect(sourcesOfTask(row.state.form)).not.toHaveProperty("pages");
    await row.press("[data-source-remove]");
    expect(sourcesOfTask(row.state.form)).not.toHaveProperty("databases");
  });

  it("switches the sub-pages of one chosen page", async () => {
    const row = await draw(reading({ pages: [{ id: "a", subpages: false }, { id: "b", subpages: false }] }));
    expect(row.all("[data-routine-option='subpages']")).toHaveLength(2);
    await row.flip("subpages");
    expect(sourcesOfTask(row.state.form).pages).toEqual([{ id: "a", subpages: true }, { id: "b", subpages: false }]);
  });

  it("offers a view of a chosen database, or all rows", async () => {
    const refs = emptyRefs();
    refs.pages.db1 = { title: "Appointments", icon: null, kind: "database" };
    const row = await draw(reading({ databases: [{ id: "db1", viewId: null }] }), { refs });
    expect(row.all("option").map((o) => o.textContent)).toEqual([t("routine.read.allRows"), "Soon"]);
    await row.choose("select", "v_soon");
    expect(sourcesOfTask(row.state.form).databases).toEqual([{ id: "db1", viewId: "v_soon" }]);
    await row.choose("select", "");
    expect(sourcesOfTask(row.state.form).databases).toEqual([{ id: "db1", viewId: null }]);
    // The names it was given stay as they are: the form is the only thing a row changes.
    expect(refs.views).toEqual({});
  });

  it("reads the views of a chosen database once, without the query that keeps asking for its rows", async () => {
    const refs = emptyRefs();
    refs.pages.db1 = { title: "Appointments", icon: null, kind: "database" };
    const row = await draw(reading({ databases: [{ id: "db1", viewId: null }] }), { refs });
    expect(server.asked).toEqual(["/databases/db1"]);
    expect(row.client.getQueryCache().find({ queryKey: ["database", "db1"], exact: true })).toBeUndefined();
    await act(async () => root!.unmount());

    server.asked.length = 0;
    const held = await draw(reading({ databases: [{ id: "db1", viewId: null }] }), { refs }, (client) => client.setQueryData(["database", "db1"], database));
    expect(held.all("option").map((o) => o.textContent)).toEqual([t("routine.read.allRows"), "Soon"]);
    expect(server.asked).toEqual([]);
  });

  it("offers no sixth page and no fourth database, and says the limit", async () => {
    const pages = Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, subpages: false }));
    const full = await draw(reading({ pages }));
    expect(full.all("[data-read-limit]")[0]!.textContent).toBe(t("routine.read.pagesFull", { count: 5 }));
    await full.press("[data-read-add]");
    // Only databases are searched for now.
    expect(full.all("[data-source-result]").map((n) => n.getAttribute("data-source-result"))).toEqual(["db1"]);
    await act(async () => root!.unmount());

    const databases = ["a", "b", "c"].map((id) => ({ id, viewId: null }));
    const both = await draw(reading({ pages, databases }));
    expect(both.all("[data-read-add]")).toHaveLength(0);
    expect(both.all("[data-read-limit]")[0]!.textContent).toBe(`${t("routine.read.pagesFull", { count: 5 })} ${t("routine.read.databasesFull", { count: 3 })}`);
  });

  it("replaces the chips by one line for everything, asks first, and brings them back", async () => {
    const row = await draw(reading({ pages: [{ id: "a", subpages: true }], databases: [{ id: "db1", viewId: null }] }));
    expect(row.state.form.access.ask).toBe(false);
    await row.press("[data-read-scope]");
    expect(sourcesOfTask(row.state.form).workspace).toBe(true);
    expect(row.state.form.access.ask).toBe(true);
    expect(row.all("[data-read-everything]")).toHaveLength(1);
    expect(row.all("[data-source-page]")).toHaveLength(0);
    expect(row.all("[data-read-add]")).toHaveLength(0);
    expect(sourcesOfTask(row.state.form).pages).toEqual([{ id: "a", subpages: true }]);
    await row.press("[data-read-scope]");
    expect(sourcesOfTask(row.state.form).workspace).toBe(false);
    expect(row.all("[data-source-page]")).toHaveLength(1);
    expect(row.all("[data-source-database]")).toHaveLength(1);
  });

  it("disables the web while it is off, and says why, but lets what was on be switched off", async () => {
    const off = { ai: true, web: false, weather: false };
    const row = await draw(reading({}), { offers: off });
    expect(row.toggle("web")!.hasAttribute("disabled")).toBe(true);
    expect(row.text()).toContain(t("routine.read.webOff"));
    await act(async () => root!.unmount());
    const on = await draw(reading({ web: true }), { offers: off });
    expect(on.toggle("web")!.hasAttribute("disabled")).toBe(false);
    await on.flip("web");
    expect(sourcesOfTask(on.state.form).web).toBe(false);
  });

  it("says where searches are made from while the web is on", async () => {
    const row = await draw(reading({}));
    expect(row.text()).toContain(t("routine.read.webHint"));
    await row.flip("web");
    expect(sourcesOfTask(row.state.form).web).toBe(true);
  });

  it("goes by what the person wrote about themselves when they want it, and says what that is not for", async () => {
    const without = await draw(form());
    expect(without.option("about")).toBeUndefined();
    const link = without.all("[data-read-about]")[0]!;
    expect([link.getAttribute("href"), link.getAttribute("target"), link.textContent]).toEqual(["/account#about-me", "_blank", t("ai.about.write")]);
    // The apps for phones have no tab for it (goToPage.test.ts).
    expect(propsOf(link).onClick).toBeTypeOf("function");
    await act(async () => root!.unmount());

    const row = await draw(form(), { offers: { ...offers, about: true } });
    expect(row.toggle("about")!.getAttribute("aria-checked")).toBe("false");
    // Only into a message for themselves, and nothing is searched: there is nothing to say.
    expect(row.option("about")!.textContent).toBe(t("routine.read.about"));
    await row.flip("about");
    expect(sourcesOfTask(row.state.form)).toEqual({ ...NO_AI_SOURCES, about: true });
    await row.flip("web");
    expect(row.option("about")!.textContent).toContain(t("routine.read.aboutHint"));
    await row.flip("about");
    expect(sourcesOfTask(row.state.form)).toStrictEqual({ ...NO_AI_SOURCES, web: true });
    await act(async () => root!.unmount());

    // What others read, and one that is on although the text is gone: it can be turned off.
    const shared = await draw({ ...reading({ about: true }), task: { ...reading({ about: true }).task, result: { to: "append", pageId: "p" } } });
    expect(shared.option("about")!.textContent).toContain(t("routine.read.aboutOthers"));
  });

  it("offers the row that set it off only to a routine about rows", async () => {
    const schedule = await draw(reading({}));
    expect(schedule.option("row")).toBeUndefined();
    await act(async () => root!.unmount());
    const row = await draw(reading({}, { databaseId: "db1", when: { type: "row_added" } }));
    await row.flip("row");
    expect(sourcesOfTask(row.state.form).row).toBe(true);
  });

  it("shows an older view or link and only takes it away", async () => {
    const refs = emptyRefs();
    refs.views.v_old = { name: "Open ones", databaseId: "db1" };
    const row = await draw(reading({ viewId: "v_old", rowUrl: "p_link" }, { databaseId: "db1", when: { type: "row_added" } }), { refs, database });
    expect(row.all("[data-source-old='view']")[0]!.textContent).toContain("Open ones");
    expect(row.all("[data-source-old='url']")[0]!.textContent).toContain("Link");
    await row.press("[data-source-remove]");
    expect(sourcesOfTask(row.state.form).viewId).toBeNull();
    await row.press("[data-source-remove]");
    expect(sourcesOfTask(row.state.form).rowUrl).toBeNull();
  });

  it("never shows an id for a page without a name", async () => {
    const row = await draw(reading({ pages: [{ id: "secret-page", subpages: false }], databases: [{ id: "secret-db", viewId: "secret-view" }] }));
    expect(row.text()).toContain(t("routine.place.unknown"));
    expect(row.text()).not.toContain("secret");
    for (const n of row.box.all()) expect(n.getAttribute("aria-label") ?? "").not.toContain("secret");
  });

  it("edits the first step of fixed steps and holds Ask me first", async () => {
    const step: AiStep = { type: "ai", instructions: "Sum up.", sources: { ...NO_AI_SOURCES, pages: [{ id: "a", subpages: false }] }, depth: "quick", output: { kind: "fields", fields: [{ name: "Note", type: "text", hint: "" }] } };
    const first = form({ kind: "steps", steps: [step, { type: "update_row", values: {} }], databaseId: "db1", when: { type: "row_added" } });
    expect(rowsFor(first)).toContain("read");
    const row = await draw(first);
    await row.press("[data-read-scope]");
    expect((row.state.form.steps[0] as AiStep).sources.workspace).toBe(true);
    expect(row.state.form.steps[1]).toEqual({ type: "update_row", values: {} });
    // Everything, and the result goes on to a row others can read: asking is required.
    expect(row.toggle("ask")!.hasAttribute("disabled")).toBe(true);
    await row.press("[data-read-scope]");
    await row.flip("ask");
    expect(row.state.form.access.ask).toBe(false);
  });

  it("keeps Ask me first as stored for someone whose save cannot change it", async () => {
    const step: AiStep = { type: "ai", instructions: "Sum up.", sources: { ...NO_AI_SOURCES, pages: [{ id: "a", subpages: false }] }, depth: "quick", output: { kind: "fields", fields: [{ name: "Note", type: "text", hint: "" }] } };
    const fixed = { kind: "steps" as const, steps: [step, { type: "update_row" as const, values: {} }], databaseId: "db1", when: { type: "row_added" as const } };
    for (const [over, why] of [
      [{ owned: false }, "routine.rights.ownerDecides"],
      [{ guest: true }, "routine.rights.guest"],
    ] as const) {
      const row = await draw(form({ ...fixed, ...over, access: { edit: "editors", ask: false } }));
      await row.press("[data-read-scope]");
      // Required while it reads everything: the server turns it on then, whoever saves.
      expect(row.toggle("ask")!.getAttribute("aria-checked")).toBe("true");
      await row.press("[data-read-scope]");
      expect(row.toggle("ask")!.getAttribute("aria-checked")).toBe("false");
      expect(row.state.form.access.ask).toBe(false);
      expect(row.toggle("ask")!.hasAttribute("disabled")).toBe(true);
      expect(row.text()).toContain(t(why));
      await act(async () => root!.unmount());
    }
  });

  it("is not drawn for fixed steps without an AI step, and has no Ask me first for a task", async () => {
    const fixed = form({ kind: "steps", steps: [{ type: "add_row", databaseId: "db1", values: {}, open: false }], databaseId: "db1" });
    expect(rowsFor(fixed)).not.toContain("read");
    const row = await draw(fixed);
    expect(row.text()).toBe("");
    await act(async () => root!.unmount());
    expect((await draw(reading({}))).option("ask")).toBeUndefined();
  });

  it.each(["de", "fr", "es", "it"] as Locale[])("draws every label in %s without cutting one", async (locale) => {
    setLocaleResolver(() => locale);
    const row = await draw(reading({ pages: [{ id: "a", subpages: true }] }, { databaseId: "db1", when: { type: "row_added" } }), { offers: { ...offers, web: false } });
    for (const n of row.box.all().filter((n) => (n.getAttribute("class") ?? "").includes("truncate"))) {
      // Only names of pages are cut; a label wraps.
      expect(n.textContent).toBe(t("routine.place.unknown"));
    }
    expect(row.text()).toContain(t("routine.read.subpages"));
  });
});
