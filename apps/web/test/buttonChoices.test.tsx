import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyButtonConfig, setLocaleResolver, t, type ButtonChoices, type ButtonConfig, type FormField } from "@whispmind/shared";

// Questions of a button's form that offer choices: those of a column, which come from the server, several in one answer, and what a
// question starts with; and where they are set.

const { server } = vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return { server: { databases: {} as Record<string, unknown>, asked: [] as string[] } };
});
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string) => {
    server.asked.push(path);
    const id = /^\/databases\/(\w+)$/.exec(path)?.[1];
    if (id && !server.databases[id]) throw new Error("not found");
    if (id) return { database: server.databases[id] };
    return { users: [], pages: [], databases: Object.entries(server.databases).map(([id, d]) => ({ id, title: (d as { title: string }).title, icon: null })) };
  },
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
const { told } = vi.hoisted(() => ({ told: [] as string[] }));
vi.mock("../src/lib/confirm", () => ({ askConfirm: async () => true, showAlert: async (text: string) => void told.push(text) }));

import { ButtonForm } from "../src/buttons/ButtonAction";
import { ButtonEditor } from "../src/buttons/ButtonEditor";
import type { LoadChoices } from "../src/buttons/ChoiceFields";
import { readButtonConfig } from "../src/buttons/buttonConfig";
import { propsOf } from "./fakeDom";
import { all, button, click, does, draw, one, setup, teardown, type } from "./routineStandIn";
import { settled } from "./settled";

beforeEach(() => {
  setup();
  setLocaleResolver(() => "en");
  told.length = 0;
  server.databases = {
    d1: {
      id: "d1",
      title: "Errands",
      properties: [
        { id: "title", name: "Name", type: "title", config: {} },
        { id: "note", name: "Note", type: "text", config: {} },
        { id: "colour", name: "Colour", type: "select", config: { options: [{ id: "o1", name: "Red" }, { id: "o2", name: "Blue, dark" }, { id: "o3", name: "x".repeat(101) }] } },
        { id: "shop", name: "Shop", type: "relation", config: { databaseId: "d2" } },
      ],
    },
    d2: { id: "d2", title: "Texts", properties: [{ id: "title", name: "Name", type: "title", config: {} }] },
  };
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await teardown();
});

const field = (more: Partial<FormField>): FormField => ({ id: "a", label: "Colour", type: "select", required: false, ...more });
const source = { databaseId: "d1", propertyId: "colour" };
const options = (...names: string[]): ButtonChoices => ({ kind: "options", choices: names.map((name) => ({ id: `id-${name}`, name })), more: false });
const sends = () => propsOf(one("[type='submit']") ?? all("button").at(-1)).disabled;

/** A form with these questions, and what it sends. */
async function form(fields: FormField[], load?: LoadChoices) {
  const sent: Record<string, unknown>[] = [];
  let refuse: (error: unknown) => void = () => {};
  function Form() {
    const [error, setError] = useState<unknown>(null);
    refuse = setError;
    return <ButtonForm title="New" fields={fields} load={load} busy={false} error={error} onSubmit={(answers) => sent.push(answers)} />;
  }
  await draw(<Form />, "/");
  return {
    send: async () => {
      await does(() => propsOf(one("[data-button-form]")).onSubmit({ preventDefault: () => {} }));
      return sent.at(-1);
    },
    refuse: (error: Error) => does(() => refuse(error)),
    sent,
  };
}
const boxes = () => all("input").filter((i) => ["checkbox", "radio"].includes(propsOf(i).type));
const names = () => all("label", one("[data-form-choices]")).map((l) => l.textContent);
const tick = (at: number, checked = true) => does(() => propsOf(boxes()[at]).onChange({ target: { checked } }));

describe("a form whose choices come from the server", () => {
  it("can't be sent before they are there, and then sends the ids", async () => {
    let answer: (choices: ButtonChoices) => void = () => {};
    const { send, sent } = await form([field({ source, options: ["Old name"] })], () => new Promise((resolve) => (answer = resolve)));
    expect(one("[data-form-choices]").textContent).toContain(t("common.loading"));
    expect(sends()).toBe(true);
    await send();
    expect(sent).toEqual([]);
    await does(() => answer(options("Red", "Green")));
    expect(sends()).toBe(false);
    expect(all("option").map((o) => o.textContent)).toEqual(["—", "Red", "Green"]);
    await type(one("select"), "id-Green");
    expect(await send()).toEqual({ a: "id-Green" });
  });

  it("starts with all of them ticked, and offers what there is by then once an answer is refused", async () => {
    let now = options("Red", "Green", "Blue");
    const { send, refuse } = await form([field({ source, multiple: true, default: "all" })], async () => now);
    expect(boxes().map((b) => propsOf(b).checked)).toEqual([true, true, true]);
    await tick(2, false);
    expect(await send()).toEqual({ a: ["id-Red", "id-Green"] });
    now = options("Red", "White");
    await refuse(new Error("“Colour” is not valid."));
    expect(names()).toEqual(["Red", "White"]);
    expect(boxes().map((b) => propsOf(b).checked)).toEqual([true, false]);
    expect(await send()).toEqual({ a: ["id-Red"] });
  });

  it("says why a question has none, and can be sent without", async () => {
    const { send } = await form([field({ source, options: ["Red"] }), field({ id: "b", type: "text" })], async () => {
      throw new Error(t("button.choicesGone"));
    });
    expect(one("[data-form-choices]").textContent).toContain(t("button.choicesGone"));
    expect(sends()).toBe(false);
    expect(await send()).toEqual({ a: undefined, b: undefined });
  });

  it("finds rows by what is typed, and brings the next ones on request", async () => {
    const asked: { q: string; offset: number }[] = [];
    const row = (n: number) => ({ id: `r${n}`, name: n === 3 ? "" : `Shop ${n}`, icon: null });
    const load: LoadChoices = async (_id, part) => {
      asked.push(part);
      if (part.q) return { kind: "rows", choices: [row(77)], more: false };
      return part.offset ? { kind: "rows", choices: [row(3)], more: false } : { kind: "rows", choices: [row(1), row(2)], more: true };
    };
    const { send } = await form([field({ source, multiple: true, default: "all" })], load);
    // Never all ticked: there may be hundreds more.
    expect([names(), boxes().some((b) => propsOf(b).checked)]).toEqual([["Shop 1", "Shop 2"], false]);
    await tick(1);
    await click(one("[data-form-more]"));
    expect(names()).toEqual(["Shop 1", "Shop 2", t("common.untitled")]);
    await type(one("[type='search']") ?? all("input")[0], " seventy ");
    await settled(300);
    expect(names()).toEqual(["Shop 77"]);
    await tick(0);
    // What was chosen before is still there, by its name.
    expect(all("li", one("[data-form-chosen]")).map((l) => l.textContent)).toEqual(["Shop 2", "Shop 77"]);
    expect(await send()).toEqual({ a: ["r2", "r77"] });
    await click(all("button", one("[data-form-chosen]"))[0]);
    expect(await send()).toEqual({ a: ["r77"] });
    expect(asked).toEqual([{ q: "", offset: 0 }, { q: "", offset: 2 }, { q: "seventy", offset: 0 }]);
  });
});

describe("a form whose rows have changed when an answer is refused", () => {
  const row = (n: number, name = `Shop ${n}`) => ({ id: `r${n}`, name, icon: null });
  /** The rows there are, in parts of two, as the server gives them. */
  let there: ReturnType<typeof row>[];
  let asked: string[][];
  const load: LoadChoices = async (_id, { q, offset, ids }) => {
    if (ids) asked.push(ids);
    const found = there.filter(({ id, name }) => (ids ? ids.includes(id) : name.includes(q)));
    return { kind: "rows", choices: ids ? found : found.slice(offset, offset + 2), more: !ids && found.length > offset + 2 };
  };
  const chosen = () => all("li", one("[data-form-chosen]")).map((l) => l.textContent);
  const refused = new Error("“Shop” is not valid.");
  beforeEach(() => {
    there = [row(1), row(2), row(3), row(4)];
    asked = [];
  });

  it("offers those there are now, and lets go of one that is gone", async () => {
    const { send, refuse } = await form([field({ source })], load);
    await tick(1);
    expect(await send()).toEqual({ a: "r2" });
    there = [row(1), row(9)];
    await refuse(refused);
    expect(names()).toEqual(["Shop 1", "Shop 9"]);
    expect(one("[data-form-chosen]")).toBeFalsy();
    expect(await send()).toEqual({ a: undefined });
    expect(asked).toEqual([["r2"]]);
  });

  it("keeps the others, also those further down in the list and those with another name by now", async () => {
    const { send, refuse } = await form([field({ source, multiple: true })], load);
    await tick(0);
    await tick(1);
    await click(one("[data-form-more]"));
    await tick(3);
    expect(chosen()).toEqual(["Shop 1", "Shop 2", "Shop 4"]);
    there = [row(5), row(6), row(1), row(4, "Harbour")];
    await refuse(refused);
    expect(names()).toEqual(["Shop 5", "Shop 6"]);
    expect(chosen()).toEqual(["Shop 1", "Harbour"]);
    expect(await send()).toEqual({ a: ["r1", "r4"] });
    // Refused for another reason the next time.
    await refuse(new Error("“Note” is not valid."));
    expect(await send()).toEqual({ a: ["r1", "r4"] });
  });
});

describe("a form on its own, such as a public one", () => {
  it("offers the choices it came with, several where the question takes them", async () => {
    const { send } = await form([field({ options: ["Red", "Blue, dark"], multiple: true, default: "all" }), field({ id: "b", options: ["Red"] })]);
    expect(names()).toEqual(["Red", "Blue, dark"]);
    await tick(0, false);
    expect(await send()).toEqual({ a: ["Blue, dark"], b: undefined });
  });

  it("reads who there is only for a question about people, which a visitor is never asked", async () => {
    server.asked = [];
    await form([field({ options: ["Red"] }), field({ id: "b", type: "text" }), field({ id: "c", type: "date" })]);
    expect(server.asked).toEqual([]);
    await teardown();
    setup();
    await form([field({ type: "person" })]);
    expect(server.asked).toEqual(["/users"]);
  });

  it("starts with the day it is for whoever fills it in, and takes another one, or none", async () => {
    // The evening before in UTC.
    vi.stubEnv("TZ", "Pacific/Auckland");
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-02T12:30:00Z") });
    try {
      const { send } = await form([field({ type: "date", default: "today" }), field({ id: "b", type: "date" })]);
      expect(await send()).toEqual({ a: "2026-11-03", b: undefined });
      await type(all("input")[0], "");
      expect(await send()).toEqual({ a: "", b: undefined });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the settings of a question", () => {
  const saved: ButtonConfig[] = [];
  async function edit(fields: FormField[]) {
    saved.length = 0;
    const initial = { ...emptyButtonConfig(), label: "Go", steps: [{ type: "open" as const, url: "https://example.org" }], form: { title: "", fields } };
    await draw(<ButtonEditor initial={initial} rowDatabaseId={null} pageId="p" defaultLabel="" onSave={(config) => saved.push(config)} onClose={() => {}} />, "/");
  }
  const save = async () => {
    await click(button(t("common.save")));
    return saved.at(-1)?.form?.fields[0];
  };
  const settings = () => one("[data-choice-settings]");
  const box = (label: string) => all("label", one("[data-form-field]")).find((l) => l.textContent === label);
  const set = (label: string, checked: boolean) => does(() => propsOf(one("input", box(label))).onChange({ target: { checked } }));

  it("takes the choices from a column, and stores their names for apps that don't know this", async () => {
    await edit([field({ options: ["One"] })]);
    await type(one("[data-choice-source]"), "column");
    await click(button(t("common.save")));
    expect([saved, told]).toEqual([[], [t("button.unfinishedChoices", { number: 1 })]]);
    await type(one("[data-choice-database]"), "d2");
    expect(settings().textContent).toContain(t("button.choicesNone"));
    await type(one("[data-choice-database]"), "d1");
    expect(all("option", one("[data-choice-column]")).map((o) => o.textContent)).toEqual(["—", "Colour", "Shop"]);
    await type(one("[data-choice-column]"), "colour");
    await set(t("button.multiple"), true);
    await set(t("button.startAll"), true);
    const stored = await save();
    expect(stored).toEqual(field({ options: ["Red", "Blue, dark"], source, multiple: true, default: "all" }));
    expect(readButtonConfig(saved.at(-1)).reading).toBe("fine");
  });

  it("goes no further than its dialog on a phone, however long the name of a database is, with a line for each list", async () => {
    await edit([field({ source, options: ["Red"] })]);
    const classes = (selector: string) => one(selector)!.getAttribute("class")!.split(" ");
    expect(classes("[data-choice-settings]")).toContain("min-w-0");
    for (const list of ["[data-choice-database]", "[data-choice-column]"]) expect(classes(list)).toEqual(expect.arrayContaining(["min-w-40", "flex-1", "max-sm:basis-full"]));
  });

  it("stores nothing of rows, and doesn't offer to tick them all", async () => {
    await edit([field({ source, options: ["Red"], multiple: true, default: "all" })]);
    await type(one("[data-choice-column]"), "shop");
    expect(box(t("button.startAll"))).toBeUndefined();
    expect(await save()).toEqual(field({ source: { databaseId: "d1", propertyId: "shop" }, multiple: true }));
  });

  it("stores the names that the column has as the button is saved, and leaves those of one that can't be read", async () => {
    await edit([field({ source, options: ["Before"] })]);
    expect(await save()).toEqual(field({ source, options: ["Red", "Blue, dark"] }));
    await teardown();
    setup();
    delete server.databases.d1;
    await edit([field({ source, options: ["Before"] })]);
    expect(settings().textContent).toContain(t("button.choicesGone"));
    expect(await save()).toEqual(field({ source, options: ["Before"] }));
  });

  it("goes without what another type of question can't have", async () => {
    await edit([field({ source, multiple: true, default: "all" })]);
    const typeOf = () => all("select", one("[data-form-field]"))[0];
    await type(typeOf(), "date");
    expect(await save()).toEqual(field({ type: "date" }));
    await set(t("button.startToday"), true);
    expect(await save()).toEqual(field({ type: "date", default: "today" }));
    await type(typeOf(), "text");
    expect(await save()).toEqual(field({ type: "text" }));
  });
});
