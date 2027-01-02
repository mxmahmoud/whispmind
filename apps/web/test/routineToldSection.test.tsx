import { act, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, t, type DatabaseData, type Locale, type NotifyStep, type PublicUser, type RoutineRefs } from "@whispmind/shared";
import { FakeDocument, press, propsOf } from "./fakeDom";
import { settled } from "./settled";

// The row "Who is told": who can be chosen for each kind, what the notice then says, the switches and the closed lines.

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async () => ({ users: ["u1", "u2", "u3"].map((id, i) => ({ id, name: ["Alex", "Kim", "Robin"][i], email: `${id}@example.org`, avatarUrl: null })) }),
}));

import type { RoutineForm } from "../src/routines/form";
import { newForm, stepsOf } from "../src/routines/form";
import { Told } from "../src/routines/sections/Told";
import type { EditorContext } from "../src/routines/sections/types";
import { closedLine } from "../src/routines/summary";

const user = { id: "u1", name: "Alex", role: "member" } as PublicUser;
const offers = { ai: true, web: true, weather: true };
const emptyRefs = (): RoutineRefs => ({ pages: {}, views: {}, people: {} });
const database = {
  id: "db1",
  properties: [
    { id: "p_name", name: "Name", type: "title", config: {}, position: 0 },
    { id: "p_who", name: "Who", type: "person", config: {}, position: 1 },
  ],
  views: [],
} as unknown as DatabaseData;

const message = (over: Partial<RoutineForm> = {}): RoutineForm => ({ ...newForm(user, offers), kind: "message", ...over });
const task = (result: RoutineForm["task"]["result"], told?: NotifyStep | null, over: Partial<RoutineForm> = {}): RoutineForm => {
  const blank = newForm(user, offers);
  const body = result.to === "message" ? "{{ai.text}}" : "{{result}}";
  return { ...blank, task: { ...blank.task, result, told: told === undefined ? { type: "notify", to: [{ kind: "runner" }], title: "", body } : told }, ...over };
};
const toMessage = { to: "message" } as const;
const toPage = { to: "append", pageId: "p1" } as const;

let doc: FakeDocument;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
beforeEach(() => {
  doc = new FakeDocument();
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
  await settled();
}

async function draw(first: RoutineForm, ctx: Partial<EditorContext> = {}) {
  const { createRoot } = await import("react-dom/client");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  const box = doc.body.appendChild(doc.createElement("div"));
  const state = { form: first };
  const context: EditorContext = { user, refs: emptyRefs(), database: null, offers, nextRunAt: null, mine: true, reduced: false, ...ctx };
  function Held() {
    const [current, setCurrent] = useState(first);
    state.form = current;
    return <Told form={current} set={(patch) => setCurrent((f) => ({ ...f, ...patch }))} ctx={context} />;
  }
  root = createRoot(box as unknown as Element);
  await does(() => root!.render(<QueryClientProvider client={client}><Held /></QueryClientProvider>));
  const all = (selector: string) => box.querySelectorAll(selector);
  const option = (name: string) => all(`[data-routine-option='${name}']`)[0];
  return {
    box,
    all,
    state,
    context,
    option,
    text: () => box.textContent,
    me: (on: boolean) => does(() => propsOf(all("[data-told-me]")[0]).onChange({ target: { checked: on } })),
    person: (id: string) => does(() => propsOf(all("[data-told-add]")[0]!.querySelector("select")!).onChange({ target: { value: id } })),
    offered: () => all("[data-told-add]")[0]?.querySelectorAll("option").map((o) => o.getAttribute("value")),
    column: (value: string) => does(() => propsOf(all("[data-told-column]")[0]).onChange({ target: { value } })),
    flip: (name: string) => does(() => press(option(name)!.querySelector("[role='switch']")!)),
    remove: (id: string) => does(() => press(all(`[data-told-person='${id}']`)[0]!.querySelector("button")!)),
    line: () => closedLine("told", state.form, context.refs, { properties: context.database?.properties }),
  };
}

const notice = (form: RoutineForm) => stepsOf(form).at(-1) as NotifyStep;

describe("who is told", () => {
  it("takes two people by name for a personal message, who get the owner's text", async () => {
    const row = await draw(message());
    expect(row.line()).toBe(t("routine.line.onlyYou"));
    await row.person("u2");
    await row.person("u3");
    expect(row.state.form.message.to).toEqual([{ kind: "runner" }, { kind: "users", userIds: ["u2", "u3"] }]);
    // The names it was given stay as they are: the form is the only thing a row changes.
    expect(row.context.refs.people).toEqual({});
    expect(row.text()).toContain("Kim");
    expect(row.line()).toBe("You and 2 people");
    expect(row.text()).toContain(t("routine.told.peopleText"));
    // Neither yourself nor the ones chosen are offered again.
    expect(row.offered()).not.toContain("u1");
    expect(row.offered()).not.toContain("u2");
    // Nor anyone by e-mail address: a save refuses someone who is not in the directory.
    expect(row.offered()).not.toContain("__email__");
    await row.remove("u2");
    await row.remove("u3");
    expect(row.state.form.message.to).toEqual([{ kind: "runner" }]);
  });

  it("gives others only the app's line about the result, never the model's text", async () => {
    const row = await draw(task(toPage, { type: "notify", to: [{ kind: "runner" }], title: "{{ai.field.x}}", body: "{{ai.text}}" }));
    await row.person("u2");
    expect(notice(row.state.form)).toEqual({ type: "notify", to: [{ kind: "runner" }, { kind: "users", userIds: ["u2"] }], title: "", body: "{{result}}" });
    expect(row.text()).toContain(t("routine.told.peoplePlace"));
  });

  it("keeps the owner's own words in a notice to others", async () => {
    const row = await draw(task(toPage, { type: "notify", to: [{ kind: "runner" }], title: "News", body: "Look" }));
    await row.person("u2");
    expect(notice(row.state.form)).toMatchObject({ title: "News", body: "Look" });
  });

  it("offers nobody else for a task whose result is only a message, and says why", async () => {
    const row = await draw(task(toMessage));
    expect(row.all("[data-told-add]")).toHaveLength(0);
    expect(row.all("[data-told-owner-only]")[0]!.textContent).toBe(t("routine.told.ownerOnly"));
    expect(notice(row.state.form)).toMatchObject({ to: [{ kind: "runner" }], body: "{{ai.text}}" });
  });

  it("tells only when it fails once nobody is chosen, and remembers the notice", async () => {
    const row = await draw(task(toMessage, { type: "notify", to: [{ kind: "runner" }], title: "News", body: "{{ai.text}}", quiet: true }));
    await row.me(false);
    expect(row.state.form.task.told).toBeNull();
    expect(row.line()).toBe(t("routine.line.onlyFails"));
    expect(row.option("quiet")).toBeUndefined();
    await row.me(true);
    expect(row.state.form.task.told).toEqual({ type: "notify", to: [{ kind: "runner" }], title: "News", body: "{{ai.text}}", quiet: true });
  });

  it("starts a notice with what fits the result", async () => {
    const row = await draw(task(toPage, null));
    await row.me(true);
    expect(notice(row.state.form)).toMatchObject({ body: "{{result}}" });
    await act(async () => root!.unmount());
    const only = await draw(task(toMessage, null));
    await only.me(true);
    expect(notice(only.state.form)).toMatchObject({ body: "{{ai.text}}" });
  });

  it("offers a column of people only with a database that has one", async () => {
    const without = await draw(message());
    expect(without.all("[data-told-column]")).toHaveLength(0);
    await act(async () => root!.unmount());
    const scheduled = await draw(message({ databaseId: "db1" }), { database });
    expect(scheduled.all("[data-told-column]")).toHaveLength(0);
    await act(async () => root!.unmount());
    const row = await draw(message({ databaseId: "db1", when: { type: "row_added" } }), { database });
    await row.column("p_who");
    expect(row.state.form.message.to).toEqual([{ kind: "runner" }, { kind: "people", propertyId: "p_who", fallback: "none" }]);
    expect(row.line()).toBe("You and the people in Who");
    await row.column("");
    expect(row.state.form.message.to).toEqual([{ kind: "runner" }]);
  });

  it("offers only when something was added for a result with a place", async () => {
    const row = await draw(task(toPage));
    await row.flip("changed");
    expect(notice(row.state.form).when).toBe("changed");
    await row.flip("changed");
    expect(notice(row.state.form)).not.toHaveProperty("when");
    await act(async () => root!.unmount());
    expect((await draw(task(toMessage))).option("changed")).toBeUndefined();
    await act(async () => root!.unmount());
    expect((await draw(message())).option("changed")).toBeUndefined();
  });

  it("writes and removes Quietly, and draws it only while someone is told", async () => {
    const row = await draw(message());
    await row.flip("quiet");
    expect(row.state.form.message.quiet).toBe(true);
    expect(row.line()).toBe(t("routine.line.quietly", { line: t("routine.line.onlyYou") }));
    await row.flip("quiet");
    expect(row.state.form.message).not.toHaveProperty("quiet");
    await row.me(false);
    expect(row.option("quiet")).toBeUndefined();
    expect(row.line()).toBe(t("routine.left.person"));
  });

  it("offers to collect the day's news where one notice takes the place of another, and nowhere else", async () => {
    const row = await draw(task(toPage));
    await row.flip("daily");
    expect(notice(row.state.form).daily).toBe(true);
    expect(row.text()).toContain(t("routine.told.dailyHint"));
    expect(row.line()).toBe(t("routine.line.daily", { line: t("routine.line.onlyYou") }));
    await row.flip("quiet");
    expect(row.line()).toBe(t("routine.line.daily", { line: t("routine.line.quietly", { line: t("routine.line.onlyYou") }) }));
    await row.flip("daily");
    expect(notice(row.state.form)).not.toHaveProperty("daily");
    const offered = async (form: RoutineForm) => {
      await act(async () => root!.unmount());
      return !!(await draw(form)).option("daily");
    };
    // A message of no page keeps every notice, a new page has one of its own, and so has a removed row.
    expect(await offered(message())).toBe(false);
    expect(await offered({ ...message(), databaseId: "db1" })).toBe(true);
    expect(await offered(task({ to: "page", parentId: "p1", title: "Report" }))).toBe(false);
    expect(await offered({ ...message(), databaseId: "db1", when: { type: "row_added" } })).toBe(true);
    expect(await offered({ ...message(), databaseId: "db1", when: { type: "row_removed" } })).toBe(false);
  });

  it("always says that a failure is told, and leads to the settings", async () => {
    for (const form of [message(), task(toMessage, null), task(toPage)]) {
      const row = await draw(form);
      expect(row.text()).toContain(t("routine.told.failures"));
      const link = row.all("[data-told-settings]")[0]!;
      expect([link.getAttribute("href"), link.getAttribute("target")]).toEqual(["/account#email", "_blank"]);
      // The apps for phones have no tab for it (goToPage.test.ts).
      expect(propsOf(link).onClick).toBeTypeOf("function");
      await act(async () => root!.unmount());
    }
  });

  it("names a person by the refs, and never by an id", async () => {
    const refs = emptyRefs();
    refs.people["secret-known"] = { name: "Sam" };
    const row = await draw(message({ message: { type: "notify", to: [{ kind: "users", userIds: ["secret-known", "secret-unknown"] }], title: "" } }), { refs });
    expect(row.text()).toContain("Sam");
    expect(row.text()).toContain(t("routine.told.someone"));
    expect(row.text()).not.toContain("secret");
  });

  it("is not drawn for fixed steps", async () => {
    expect((await draw(message({ kind: "steps" }))).text()).toBe("");
  });

  it.each(["de", "fr", "es", "it"] as Locale[])("draws every label in %s without cutting one", async (locale) => {
    setLocaleResolver(() => locale);
    const row = await draw(task(toPage, { type: "notify", to: [{ kind: "runner" }, { kind: "users", userIds: ["u2"] }], title: "" }));
    // Only names of people are cut; a label wraps.
    for (const n of row.box.all().filter((n) => (n.getAttribute("class") ?? "").includes("truncate"))) expect(n.textContent).toBe("Kim");
    for (const key of ["routine.told.changed", "routine.told.quiet", "routine.told.settings"] as const) expect(row.text()).toContain(t(key));
  });
});
