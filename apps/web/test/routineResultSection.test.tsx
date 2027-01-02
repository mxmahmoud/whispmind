import { act, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LOCALES,
  NO_AI_SOURCES,
  setLocaleResolver,
  t,
  taskSteps,
  type Locale,
  type PublicUser,
  type RoutineRefs,
  type SearchResult,
} from "@whispmind/shared";
import { FakeDocument, press, propsOf } from "./fakeDom";
import { settled } from "./settled";

// The row "Where the result goes": the four choices and their steps, the places, who can see them, "Ask me first".

const { server } = vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return {
    server: {
      found: [] as SearchResult[],
      asked: [] as string[],
      /** The columns and views of the database "db1", what is written to it, and the column that is refused. */
      columns: [] as Record<string, unknown>[],
      views: [] as Record<string, unknown>[],
      rows: [] as Record<string, unknown>[],
      role: "full",
      wrote: [] as { path: string; body: any }[],
      refuse: "",
    },
  };
});
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string, init?: { method?: string; body?: any }) => {
    server.asked.push(path);
    if (path === "/databases/db1") {
      const { columns, views, rows, role } = server;
      return { database: { id: "db1", title: "Ideas", icon: null, role, locked: false, properties: [...columns], views: [...views], rows } };
    }
    if (!init?.method && path.startsWith("/databases/")) throw new Error("Not found.");
    if (init?.method) {
      server.wrote.push({ path: `${init.method} ${path}`, body: init.body });
      if (init.body?.name && init.body.name === server.refuse) throw new Error("The server is full.");
      if (path.endsWith("/properties")) {
        const property = { id: `p_${init.body.name}`, position: 0, ...init.body };
        server.columns.push(property);
        return { property };
      }
      if (path.endsWith("/views")) {
        const view = { id: "v_new", config: {}, ...init.body };
        server.views.push(view);
        return { view };
      }
      Object.assign(server.views.at(-1)!, { config: init.body.config });
      return {};
    }
    if (path === "/pages/templates") return { pages: [] };
    if (path === "/workspaces") return { workspaces: [{ id: "mine", name: "Private", kind: "personal", role: "owner" }, { id: "team", name: "Team", kind: "shared", role: "editor" }] };
    const params = new URLSearchParams(path.split("?")[1]);
    return { results: server.found.filter((r) => !params.get("kind") || r.kind === params.get("kind")) };
  },
}));

import type { RoutineForm } from "../src/routines/form";
import { newForm, stepsOf } from "../src/routines/form";
import { opinionConfig } from "../src/routines/rowsFound";
import { Result } from "../src/routines/sections/Result";
import type { EditorContext } from "../src/routines/sections/types";

const user = { id: "u1", name: "Alex", role: "member" } as PublicUser;
const offers = { ai: true, web: true, weather: true };
const emptyRefs = (): RoutineRefs => ({ pages: {}, views: {}, people: {} });
const sources = { ...NO_AI_SOURCES, web: true, pages: [{ id: "a", subpages: false }] };
const form = (over: Partial<RoutineForm> = {}): RoutineForm => {
  const blank = newForm(user, offers);
  return { ...blank, name: "Weekly review", task: { ...blank.task, instructions: "Collect what is new.", sources }, ...over };
};
const hit = (id: string, title: string, kind: SearchResult["kind"]): SearchResult => ({ id, title, icon: null, kind, path: [], snippet: "" });

let doc: FakeDocument;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
beforeEach(() => {
  doc = new FakeDocument();
  server.found = [hit("p1", "Weekly summary", "page"), hit("db1", "Ideas", "database")];
  server.asked.length = 0;
  Object.assign(server, { columns: [{ id: "title", name: "Name", type: "title", config: {} }], views: [], rows: [], role: "full", wrote: [], refuse: "" });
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
  let patch: (next: Partial<RoutineForm>) => void = () => {};
  const context: EditorContext = { user, refs: emptyRefs(), database: null, offers, nextRunAt: null, mine: true, reduced: false, ...ctx };
  function Held() {
    const [current, setCurrent] = useState(first);
    state.form = current;
    patch = (next) => setCurrent((f) => ({ ...f, ...next }));
    return <Result form={current} set={patch} ctx={context} />;
  }
  root = createRoot(box as unknown as Element);
  await does(() => root!.render(<QueryClientProvider client={client}><Held /></QueryClientProvider>));
  const all = (selector: string) => box.querySelectorAll(selector);
  const ask = () => all("[data-routine-option='ask']")[0]?.querySelector("[role='switch']");
  return {
    box,
    all,
    state,
    context,
    patch: (next: Partial<RoutineForm>) => patch(next),
    ask,
    text: () => box.textContent,
    choose: (to: string) => does(() => propsOf(all(`[data-result-choice='${to}']`)[0]).onChange()),
    pick: async (id: string) => {
      await does(() => press(all("[data-place-open]")[0]));
      const input = box.all().find((n) => n.getAttribute("role") === "combobox")!;
      await does(() => propsOf(input).onChange({ target: { value: "a" } }));
      await does(() => press(all(`[data-source-result='${id}']`)[0]));
    },
  };
}

describe("where the result goes", () => {
  it("offers the four choices, the message first chosen", async () => {
    const row = await draw(form());
    expect(row.all("[data-result-choice]").map((n) => n.getAttribute("data-result-choice"))).toEqual(["rows", "append", "page", "message"]);
    expect(row.all("[data-result-choice='message']")[0]).toHaveProperty("checked", true);
    expect(row.all("[data-result-place]")).toHaveLength(0);
  });

  it("turns each choice into its steps, keeping the instruction and what it reads", async () => {
    const row = await draw(form());
    const tell = { type: "notify", to: [{ kind: "runner" }], title: "", body: "{{result}}" };
    const ai = { type: "ai", instructions: "Collect what is new.", sources, depth: "quick" };

    await row.choose("rows");
    await row.pick("db1");
    await act(async () => propsOf(row.all("[data-rows-found='max']")[0]).onChange({ target: { value: "8" } }));
    expect(stepsOf(row.state.form)).toEqual([{ ...ai, output: { kind: "rows", databaseId: "db1", max: 8, values: {} } }, tell]);
    expect(row.context.refs.pages.db1!.title).toBe("Ideas");

    await row.choose("append");
    await row.pick("p1");
    expect(stepsOf(row.state.form)).toEqual([{ ...ai, output: { kind: "text" } }, { type: "append_page", pageId: "p1", content: "{{ai.text}}" }, tell]);

    await row.choose("page");
    await row.pick("p1");
    expect(stepsOf(row.state.form)).toEqual(taskSteps(row.state.form.task));
    expect(stepsOf(row.state.form)[1]).toMatchObject({ type: "create_page", parentId: "p1", templateId: null, open: false, content: "{{ai.text}}" });

    await row.choose("message");
    expect(stepsOf(row.state.form)).toEqual([{ ...ai, output: { kind: "text" } }, { ...tell, body: "{{ai.text}}" }]);

    // Coming back to a choice finds its place again.
    await row.choose("rows");
    expect(row.state.form.task.result).toEqual({ to: "rows", databaseId: "db1", max: 8, values: {} });
    expect(row.state.form.task.instructions).toBe("Collect what is new.");
    expect(row.state.form.task.sources).toEqual(sources);
  });

  it("says nothing when there is nothing to report, for every text, once that is switched on", async () => {
    const words = { type: "notify" as const, to: [{ kind: "runner" as const }], title: "Today", body: "Due: {{ai.text}}" };
    const first = form();
    const page = await draw({ ...first, task: { ...first.task, told: words } });
    const quiet = () => page.all("[data-routine-option='mayBeEmpty']")[0]?.querySelector("[role='switch']");
    const output = () => (stepsOf(page.state.form)[0] as { output: unknown }).output;
    expect(quiet()?.getAttribute("aria-checked")).toBe("false");
    expect(page.text()).toContain(t("routine.where.mayBeEmptyHint"));
    expect(output()).toStrictEqual({ kind: "text" });
    await does(() => press(quiet()!));
    expect(output()).toStrictEqual({ kind: "text", mayBeEmpty: true });
    // The notice keeps the words it had.
    expect(page.state.form.task.told).toStrictEqual(words);
    // Another place for the text keeps the choice, rows have none, and coming back finds it as it was.
    await page.choose("append");
    expect(output()).toStrictEqual({ kind: "text", mayBeEmpty: true });
    await page.choose("rows");
    expect(quiet()).toBeUndefined();
    expect(output()).toStrictEqual({ kind: "rows", databaseId: "", max: 5, values: {} });
    await page.choose("append");
    await does(() => press(quiet()!));
    expect(output()).toStrictEqual({ kind: "text" });
    await page.choose("message");
    expect(output()).toStrictEqual({ kind: "text" });
  });

  it("drops the fixed values when another database is chosen", async () => {
    const task = { ...form().task, result: { to: "rows" as const, databaseId: "other", max: 3, values: { p: "x" } } };
    const row = await draw(form({ task }));
    await row.pick("db1");
    expect(row.state.form.task.result).toEqual({ to: "rows", databaseId: "db1", max: 3, values: {} });
  });

  it("offers Ask me first, locked when the run reads everything and the result leaves the owner", async () => {
    const row = await draw(form());
    expect(row.ask()!.getAttribute("aria-checked")).toBe("false");
    await does(() => press(row.ask()!));
    expect(row.state.form.access.ask).toBe(true);
    await act(async () => root!.unmount());

    const everything = { ...form().task, sources: { ...NO_AI_SOURCES, workspace: true } };
    const locked = await draw(form({ task: everything }));
    // Only into the message stays with the owner: nothing is required.
    expect(locked.ask()!.hasAttribute("disabled")).toBe(false);
    await locked.choose("append");
    expect(locked.ask()!.hasAttribute("disabled")).toBe(true);
    expect(locked.ask()!.getAttribute("aria-checked")).toBe("true");
    expect(locked.text()).toContain(t("routine.where.askRequired"));
    expect(locked.state.form.access.ask).toBe(true);
  });

  it("draws no Ask me first for a removed row, and keeps it shut for someone else's routine", async () => {
    const removed = await draw(form({ databaseId: "db1", when: { type: "row_removed" } }));
    expect(removed.ask()).toBeUndefined();
    await act(async () => root!.unmount());
    const other = await draw(form({ owned: false }));
    expect(other.ask()!.hasAttribute("disabled")).toBe(true);
    expect(other.text()).toContain(t("routine.rights.ownerDecides"));
  });

  /** What the app holds once the page was opened and its sharing looked at. */
  const held =
    ({ workspaceId = "mine", shares = [] as object[], link = null as object | null, sharing = true } = {}) =>
    (client: QueryClient) => {
      client.setQueryData(["page", "p1"], { id: "p1", workspaceId, role: "full", breadcrumb: [] });
      if (!sharing) return;
      client.setQueryData(["shares", "p1"], { shares, groupShares: [], pendingGuests: [] });
      client.setQueryData(["public-link", "p1"], { link });
    };
  const appendTo = (pageId: string) => form({ task: { ...form().task, result: { to: "append", pageId } } });

  it("says who sees the result unless what the app holds shows the place is private", async () => {
    const mine = await draw(appendTo("p1"), {}, held());
    expect(mine.all("[data-result-seen]")).toHaveLength(0);
    for (const other of [{ workspaceId: "team" }, { shares: [{ userId: "u2" }] }, { link: { includeSubpages: false } }, { sharing: false }]) {
      await act(async () => root!.unmount());
      const row = await draw(appendTo("p1"), {}, held(other));
      expect(row.all("[data-result-seen]")[0]!.textContent).toBe(t("routine.where.visible"));
    }
  });

  it("calls a database a database", async () => {
    const row = await draw(form({ task: { ...form().task, result: { to: "rows", databaseId: "db1", max: 5, values: {} } } }));
    expect(row.all("[data-result-seen]")[0]!.textContent).toBe("Everyone who can open this database sees the result.");
    // One line on a phone: about 57 letters.
    for (const locale of LOCALES) {
      setLocaleResolver(() => locale);
      expect(t("routine.where.visibleDatabase").length, locale).toBeLessThanOrEqual(56);
    }
  });

  it("says who sees it while that isn't known, without asking for the page", async () => {
    const row = await draw(appendTo("p9"));
    expect(row.all("[data-result-seen]")).toHaveLength(1);
    // Asking for a page would list it under "Recently visited".
    expect(server.asked.filter((path) => path.startsWith("/pages/"))).toEqual([]);
    await act(async () => root!.unmount());
    const empty = await draw(appendTo(""));
    expect(empty.all("[data-result-seen]")).toHaveLength(0);
  });

  it("keeps who is told while another choice is looked at, the message too", async () => {
    const told = { type: "notify" as const, to: [{ kind: "runner" as const }, { kind: "users" as const, userIds: ["u2"] }], title: "News", body: "Look", when: "changed" as const };
    const task = { ...form().task, result: { to: "rows" as const, databaseId: "db1", max: 5, values: {} }, told };
    const row = await draw(form({ task }));
    await row.choose("message");
    expect(row.state.form.task.told).toEqual({ type: "notify", to: [{ kind: "runner" }], title: "News", body: "{{ai.text}}" });
    await row.choose("append");
    expect(row.state.form.task.told).toEqual(told);
    await row.choose("message");
    await row.choose("rows");
    expect(row.state.form.task.told).toEqual(told);

    // "Quietly" switched in between stays as it was last set.
    await row.choose("message");
    const now = row.state.form.task.told!;
    await act(async () => row.patch({ task: { ...row.state.form.task, told: { ...now, quiet: true } } }));
    await row.choose("rows");
    expect(row.state.form.task.told).toEqual({ ...told, quiet: true });
  });

  it("keeps Ask me first as stored for someone whose save cannot change it", async () => {
    const task = { ...form().task, sources: { ...NO_AI_SOURCES, workspace: true } };
    const row = await draw(form({ task, owned: false }));
    await row.choose("append");
    expect(row.ask()!.getAttribute("aria-checked")).toBe("true");
    await row.choose("message");
    expect(row.ask()!.getAttribute("aria-checked")).toBe("false");
    expect(row.state.form.access.ask).toBe(false);
  });

  it("never shows an id for a place without a name", async () => {
    const row = await draw(form({ task: { ...form().task, result: { to: "rows", databaseId: "secret-db", max: 5, values: {} } } }));
    expect(row.text()).toContain(t("routine.place.unknown"));
    expect(row.text()).not.toContain("secret");
  });

  it("is not drawn for a message", async () => {
    expect((await draw(form({ kind: "message" }))).text()).toBe("");
  });

  it.each(["de", "fr", "es", "it"] as Locale[])("draws every label in %s without cutting one", async (locale) => {
    setLocaleResolver(() => locale);
    const task = { ...form().task, result: { to: "rows" as const, databaseId: "", max: 5, values: {} } };
    const row = await draw(form({ task }));
    expect(row.all("[data-result-choice]")).toHaveLength(4);
    expect(row.box.all().filter((n) => (n.getAttribute("class") ?? "").includes("truncate"))).toHaveLength(0);
    for (const key of ["routine.where.rows", "routine.where.message", "routine.where.atMost", "routine.where.ask"] as const) expect(row.text()).toContain(t(key));
  });
});

describe("which rows are looked for", () => {
  const option = (name: string) => ({ id: name.toLowerCase(), name, color: "blue" });
  const kind = (...names: string[]) => ({ id: "kind", name: "Kind", type: "select", config: { options: names.map(option) } });
  const rows = (over: object = {}) => form({ task: { ...form().task, result: { to: "rows", databaseId: "db1", max: 5, values: {}, ...over } } });
  type Row = Awaited<ReturnType<typeof draw>>;
  const result = (row: Row) => row.state.form.task.result as Extract<RoutineForm["task"]["result"], { to: "rows" }>;
  const list = (row: Row, name: string) => row.all(`[data-rows-found='${name}']`)[0]!;
  const choose = (row: Row, name: string, value: string) => does(() => propsOf(list(row, name)).onChange({ target: { value } }));
  const choices = (row: Row, name: string) => list(row, name).querySelectorAll("option").map((o) => o.textContent);
  const tick = (row: Row, id: string, on: boolean, group = "kinds") =>
    does(() => propsOf(list(row, group).querySelectorAll(`[data-choice='${id}']`)[0]).onChange({ target: { checked: on } }));
  const rate = (row: Row) => row.all("[data-routine-option='rate']")[0]!.querySelector("[role='switch']")!;

  it("asks for kinds only where a column has choices", async () => {
    server.columns.push({ id: "empty", name: "Empty", type: "select", config: { options: [] } });
    const row = await draw(rows());
    expect(row.all("[data-rows-found='by']")).toHaveLength(0);
    expect(choices(row, "max")).toHaveLength(10);
    // And says how to come by them.
    for (const locale of LOCALES) {
      setLocaleResolver(() => locale);
      await act(async () => row.patch({}));
      expect(row.all("[data-rows-found-no-kinds]")[0]!.textContent).toBe(t("routine.find.byHint"));
    }
    setLocaleResolver(() => "en");
    await act(async () => root!.unmount());
    server.columns.push(kind("Music"));
    expect((await draw(rows())).all("[data-rows-found-no-kinds]")).toHaveLength(0);
  });

  it("looks for all choices of a column, for those ticked, and for fewer of each when there are more", async () => {
    server.columns.push(kind("Music", "Food", "Theatre", "Sport", "Markets", "Tours"));
    const row = await draw(rows({ max: 10, values: { kind: "Music", note: "x" } }));
    expect(choices(row, "by")).toEqual([t("routine.find.byNone"), "Kind"]);
    await choose(row, "by", "kind");
    expect(result(row)).toEqual({ to: "rows", databaseId: "db1", max: 5, values: { note: "x" }, each: { propertyId: "kind" } });
    expect(row.text()).toContain(t("routine.find.lowered", { count: 5 }));
    expect(row.text()).toContain(t("routine.find.inAll", { count: 30 }));
    expect(row.text()).toContain(t("routine.find.kindsNew"));
    expect(choices(row, "max")).toHaveLength(5);
    await tick(row, "theatre", false);
    expect(result(row).each).toEqual({ propertyId: "kind", optionIds: ["music", "food", "sport", "markets", "tours"] });
    expect(row.text()).not.toContain(t("routine.find.kindsNew"));
    await tick(row, "theatre", true);
    expect(result(row).each).toEqual({ propertyId: "kind" });
    for (const id of ["food", "theatre", "sport", "markets", "tours"]) await tick(row, id, false);
    // The last one stays.
    expect(propsOf(list(row, "kinds").querySelectorAll("[data-choice='music']")[0]).disabled).toBe(true);
    expect(choices(row, "max")).toHaveLength(10);
    await choose(row, "by", "");
    expect(result(row)).toEqual({ to: "rows", databaseId: "db1", max: 5, values: { note: "x" } });
  });

  it("turns the rating on with what the database has for it, and lets each part be changed", async () => {
    server.columns.push(
      kind("Loved", "Not mine"),
      { id: "seats", name: "Seats", type: "number", config: {} },
      { id: "score", name: "Bewertung", type: "number", config: {} },
      { id: "note", name: "Notes", type: "text", config: {} },
      { id: "why", name: "Pourquoi", type: "text", config: {} },
      { id: "day", name: "Day", type: "date", config: {} },
    );
    server.views.push({ id: "v1", name: "Soon", config: {} });
    const row = await draw(rows());
    await does(() => press(rate(row)));
    expect(result(row).rate).toEqual({ propertyId: "score", reasonId: "why", overId: "day" });
    expect(choices(row, "rating")).toEqual(["Seats", "Bewertung"]);
    await choose(row, "reason", "");
    await choose(row, "over", "");
    expect(result(row).rate).toEqual({ propertyId: "score" });
    expect(row.all("[data-rows-found='view']")).toHaveLength(0);
    await does(() => press(row.all("[data-rows-found-more]")[0]));
    await choose(row, "view", "v1");
    await choose(row, "marks", "kind");
    await tick(row, "loved", true, "liked");
    await tick(row, "not mine", true, "disliked");
    expect(result(row).rate).toEqual({ propertyId: "score", viewId: "v1", marks: { propertyId: "kind", liked: ["loved"], disliked: ["not mine"] } });
    // One choice says one of the two.
    await tick(row, "loved", true, "disliked");
    expect(result(row).rate!.marks).toEqual({ propertyId: "kind", liked: [], disliked: ["not mine", "loved"] });
    await does(() => press(rate(row)));
    expect(result(row)).not.toHaveProperty("rate");
  });

  it("rates entries at each run, or only those without a rating", async () => {
    server.columns.push({ id: "score", name: "Rating", type: "number", config: {} });
    const row = await draw(rows({ rate: { propertyId: "score" } }));
    expect(choices(row, "there")).toEqual([t("routine.find.rateThereEach"), t("routine.find.rateThereNew")]);
    expect(row.text()).toContain(t("routine.find.rateHint"));
    await choose(row, "there", "new");
    expect(result(row).rate).toStrictEqual({ propertyId: "score", onlyNew: true });
    expect(row.text()).toContain(t("routine.find.rateThereHint"));
    // Nothing on screen says any more that all are rated anew.
    expect(row.text()).not.toContain(t("routine.find.rateHint"));
    await does(() => press(row.all("[data-rows-found-more]")[0]));
    expect(row.text()).toContain(t("routine.find.which"));
    await choose(row, "there", "each");
    expect(result(row).rate).toStrictEqual({ propertyId: "score" });
    expect(row.text()).toContain(t("routine.find.again"));
  });

  it("opens what is behind More when the view or the column of the marks is gone, and leaves it open", async () => {
    server.columns.push({ id: "score", name: "Rating", type: "number", config: {} }, kind("Loved"));
    server.views.push({ id: "v1", name: "Soon", config: {} });
    const shown = (row: Row) => row.all("[data-rows-found='view']").length;
    const marks = { propertyId: "kind", liked: ["loved"], disliked: [] };
    expect(shown(await draw(rows({ rate: { propertyId: "score", viewId: "v1", marks } })))).toBe(0);
    await act(async () => root!.unmount());
    expect(shown(await draw(rows({ rate: { propertyId: "score", marks: { ...marks, propertyId: "gone" } } })))).toBe(1);
    await act(async () => root!.unmount());
    const row = await draw(rows({ rate: { propertyId: "score", viewId: "gone" } }));
    expect(choices(row, "view")).toEqual([t("routine.find.againAll"), "—", "Soon"]);
    await choose(row, "view", "v1");
    expect(result(row).rate).toEqual({ propertyId: "score", viewId: "v1" });
    expect(shown(row)).toBe(1);
  });

  it("adds the columns that help, a view that shows the best first, and turns the rating on, with one press", async () => {
    server.rows = [{ id: "r1", title: "x", values: { seats: 20 } }];
    server.columns.push({ id: "seats", name: "Seats", type: "number", config: {} });
    const row = await draw(rows());
    const add = () => row.all("[data-rows-found-add-columns]")[0];
    expect(add()!.textContent).toBe("Add columns that help: What it is, Date, Price, Link, Added on, Rating, Why, Opinion, Best first");
    add()!.focus();
    await does(() => press(add()));
    await settled(200);
    expect(server.wrote).toEqual([
      { path: "POST /databases/db1/properties", body: { name: "What it is", type: "text", config: {} } },
      { path: "POST /databases/db1/properties", body: { name: "Date", type: "date", config: {} } },
      { path: "POST /databases/db1/properties", body: { name: "Price", type: "currency", config: { currency: "EUR" } } },
      { path: "POST /databases/db1/properties", body: { name: "Link", type: "url", config: {} } },
      { path: "POST /databases/db1/properties", body: { name: "Added on", type: "created_time", config: {} } },
      { path: "POST /databases/db1/properties", body: { name: "Rating", type: "number", config: {} } },
      { path: "POST /databases/db1/properties", body: { name: "Why", type: "text", config: {} } },
      { path: "POST /databases/db1/properties", body: { name: "Opinion", type: "select", config: opinionConfig() } },
      { path: "POST /databases/db1/views", body: { name: "Best first", type: "table" } },
      { path: "PATCH /databases/db1/views/v_new", body: { config: { sorts: [{ propertyId: "p_Rating", direction: "desc" }, { propertyId: "p_Date", direction: "asc" }] } } },
    ]);
    expect(result(row).rate).toEqual({ propertyId: "p_Rating", reasonId: "p_Why", overId: "p_Date", marks: { propertyId: "p_Opinion", liked: ["good"], disliked: ["not_for_me"] } });
    expect(row.text()).toContain("Added: What it is, Date, Price, Link, Added on, Rating, Why, Opinion, Best first");
    expect(add()).toBeUndefined();
    // The button is gone: the keyboard goes on from what it did.
    expect(doc.activeElement.textContent).toBe("Added: What it is, Date, Price, Link, Added on, Rating, Why, Opinion, Best first");
  });

  it("says which one failed, and adds the rest at the next press", async () => {
    server.refuse = "Rating";
    const row = await draw(rows());
    const press1 = async () => {
      await does(() => press(row.all("[data-rows-found-add-columns]")[0]));
      await settled(200);
    };
    await press1();
    expect(row.text()).toContain("Rating couldn't be added: The server is full.");
    expect(row.text()).toContain("Added: What it is, Date, Price, Link, Added on");
    expect(result(row)).not.toHaveProperty("rate");
    server.refuse = "";
    server.wrote = [];
    await press1();
    expect(server.wrote.map((w) => w.body.name ?? "sorts")).toEqual(["Rating", "Why", "Opinion", "Best first", "sorts"]);
    expect(result(row).rate).toEqual({ propertyId: "p_Rating", reasonId: "p_Why", overId: "p_Date", marks: { propertyId: "p_Opinion", liked: ["good"], disliked: ["not_for_me"] } });
  });

  it("offers no new columns to somebody who can't change them", async () => {
    server.role = "viewer";
    const row = await draw(rows());
    expect(row.all("[data-rows-found-add-columns]")).toHaveLength(0);
    expect(row.all("[data-new-choice-column-open]")).toHaveLength(0);
    await does(() => press(rate(row)));
    await does(() => press(row.all("[data-rows-found-more]")[0]));
    expect(row.all("[data-rows-found-new-opinion]")).toHaveLength(0);
  });

  const at = (row: Row, name: string) => row.all(`[data-new-choice-column-${name}]`)[0]!;
  const write = (row: Row, name: string, value: string) => does(() => propsOf(at(row, name)).onChange({ target: { value } }));

  it("adds a column with choices where none fits, with one press, and looks for each of them", async () => {
    server.columns.push({ id: "own", name: "kind", type: "text", config: {} });
    const row = await draw(rows({ max: 8 }));
    await does(() => press(at(row, "open")));
    expect(at(row, "name")).toHaveProperty("value", "Kind 2");
    expect(doc.activeElement).toBe(at(row, "choices"));
    expect(propsOf(at(row, "add")).disabled).toBe(true);
    await write(row, "choices", "Music, Food\nTheatre,food,Sport,Tours");
    expect(at(row, "preview").textContent).toBe("MusicFoodTheatreSportTours");
    // A name that is taken says so, and sends nothing.
    await write(row, "name", " KIND ");
    await does(() => press(at(row, "add")));
    expect(row.text()).toContain(t("routine.find.newTaken", { name: "KIND" }));
    expect(server.wrote).toEqual([]);
    await write(row, "name", "What");
    await does(() => press(at(row, "add")));
    await settled(200);
    expect(server.wrote).toEqual([{ path: "POST /databases/db1/properties", body: { name: "What", type: "select", config: { options: expect.any(Array) } } }]);
    expect(server.wrote[0]!.body.config.options.map((o: { name: string }) => o.name)).toEqual(["Music", "Food", "Theatre", "Sport", "Tours"]);
    expect(result(row)).toEqual({ to: "rows", databaseId: "db1", max: 6, values: {}, each: { propertyId: "p_What" } });
    expect(choices(row, "by")).toContain("What");
    expect(row.text()).toContain("Added: What");
    // The keyboard goes on from the list that names it, and the button is gone until no column is chosen.
    expect(doc.activeElement).toBe(list(row, "by"));
    expect(row.all("[data-new-choice-column-open]")).toHaveLength(0);
    await choose(row, "by", "");
    expect(row.all("[data-new-choice-column-open]")).toHaveLength(1);
  });

  it("keeps what was typed when the column is refused, and gives the focus back when it is given up", async () => {
    server.refuse = "Kind";
    const row = await draw(rows());
    await does(() => press(at(row, "open")));
    await write(row, "choices", "Music");
    await does(() => press(at(row, "add")));
    await settled(200);
    expect(row.text()).toContain("Kind couldn't be added: The server is full.");
    expect(at(row, "choices")).toHaveProperty("value", "Music");
    expect(result(row)).not.toHaveProperty("each");
    await does(() => press(row.all("button").find((b) => b.textContent === t("common.cancel"))));
    expect(doc.activeElement).toBe(at(row, "open"));
  });

  it("does not choose a column for another place that was chosen before it was there", async () => {
    const row = await draw(rows());
    await does(() => press(at(row, "open")));
    await write(row, "choices", "Music");
    const other = { to: "rows" as const, databaseId: "db2", max: 3, values: {} };
    await act(async () => {
      press(at(row, "add"));
      row.patch({ task: { ...row.state.form.task, result: other } });
    });
    await settled(200);
    expect(server.wrote).toHaveLength(1);
    expect(result(row)).toEqual(other);
  });

  it("adds the column in which people mark what they liked, and chooses it", async () => {
    setLocaleResolver(() => "de");
    server.columns.push({ id: "score", name: "Bewertung", type: "number", config: {} });
    const row = await draw(rows({ rate: { propertyId: "score" } }));
    await does(() => press(row.all("[data-rows-found-more]")[0]));
    const button = () => row.all("[data-rows-found-new-opinion]")[0];
    expect(button()!.textContent).toBe("Neue Spalte „Meinung“ mit „Gut“ und „Nichts für mich“");
    await does(() => press(button()));
    await settled(200);
    expect(server.wrote).toEqual([{ path: "POST /databases/db1/properties", body: { name: "Meinung", type: "select", config: opinionConfig() } }]);
    expect(result(row).rate).toEqual({ propertyId: "score", marks: { propertyId: "p_Meinung", liked: ["good"], disliked: ["not_for_me"] } });
    expect(list(row, "liked").querySelectorAll("[data-choice='good']")[0]).toHaveProperty("checked", true);
    expect(button()).toBeUndefined();
    expect(doc.activeElement).toBe(list(row, "marks"));
    // Entries aren't looked for by it.
    expect(row.all("[data-rows-found='by']")).toHaveLength(0);
  });

  it("forgets the kinds and the rating with another database, and keeps them with the same", async () => {
    const own = { databaseId: "other", each: { propertyId: "kind" }, rate: { propertyId: "score" } };
    const row = await draw(rows(own));
    await row.pick("db1");
    expect(result(row)).toEqual({ to: "rows", databaseId: "db1", max: 5, values: {} });
  });

  it.each(LOCALES)("has its words (%s)", async (locale) => {
    setLocaleResolver(() => locale);
    server.columns.push(kind("Music"));
    const row = await draw(rows({ each: { propertyId: "kind" }, rate: { propertyId: "gone" } }));
    for (const key of ["routine.find.by", "routine.find.atMostEach", "routine.find.rate", "routine.find.rateHint", "routine.find.rating", "routine.find.over"] as const) expect(row.text()).toContain(t(key));
  });
});
