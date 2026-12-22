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

// The row "Where the result goes": the four choices and their steps, the places, who can see them, "Ask me first".

const { server } = vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return {
    server: {
      found: [] as SearchResult[],
      asked: [] as string[],
    },
  };
});
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string) => {
    server.asked.push(path);
    if (path === "/pages/templates") return { pages: [] };
    if (path === "/workspaces") return { workspaces: [{ id: "mine", name: "Private", kind: "personal", role: "owner" }, { id: "team", name: "Team", kind: "shared", role: "editor" }] };
    const params = new URLSearchParams(path.split("?")[1]);
    return { results: server.found.filter((r) => !params.get("kind") || r.kind === params.get("kind")) };
  },
}));

import type { RoutineForm } from "../src/routines/form";
import { newForm, stepsOf } from "../src/routines/form";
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

const wait = (ms: number) => act(async () => void (await new Promise((done) => setTimeout(done, ms))));
async function does(fn: () => void) {
  await act(async () => fn());
  await wait(200);
  await wait(20);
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
  const ask = () => all("[data-routine-option='ask']")[0]?.querySelector("button");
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
    await act(async () => propsOf(row.all("[data-result-max]")[0]).onChange({ target: { value: "8" } }));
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
