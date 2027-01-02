import { act, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOCALES, setLocaleResolver, t, type AiInfo, type AiStep, type ButtonConfig, type ButtonStep, type DatabaseData } from "@whispmind/shared";
import { FakeDocument, inSight, press, propsOf, type FakeNode } from "./fakeDom";
import { settled } from "./settled";

// The list of steps taken out of the button editor, drawn for real: what adding, removing and moving give back, the
// folded form of it, and what a routine without a database is offered.

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string) => {
    if (path === "/ai/info") return info;
    if (path === "/databases") return { databases: [{ id: "db1", title: "Tasks", icon: null }] };
    if (path === "/databases/db1") return { database };
    if (path === "/databases/wide") return { database: wide };
    if (path === "/users") return { users: people };
    if (path === "/buttons/webhook-policy") return policy;
    return { users: [], pages: [], results: [] };
  },
}));

import { ButtonEditor } from "../src/buttons/ButtonEditor";
import { StepsEditor, type StepsEditorProps } from "../src/buttons/StepsEditor";

const database = {
  id: "db1",
  title: "Tasks",
  properties: [
    { id: "p_title", name: "Name", type: "title", config: {}, position: 0 },
    { id: "p_who", name: "Who", type: "person", config: {}, position: 1 },
  ],
  views: [],
  rows: [],
} as unknown as DatabaseData;
/** A title, a choice and 13 texts. */
const wide = {
  ...database,
  id: "wide",
  properties: [
    { id: "w_title", name: "Name", type: "title", config: {}, position: 0 },
    { id: "w_kind", name: "Kind", type: "select", config: { options: [{ id: "o1", name: "Idea", color: "gray" }] }, position: 1 },
    ...Array.from({ length: 13 }, (_, i) => ({ id: `w_${i}`, name: `Column ${i + 1}`, type: "text", config: {}, position: i + 2 })),
  ],
} as unknown as DatabaseData;
const people = [
  { id: "u1", name: "Alex", email: "alex@example.org" },
  { id: "u2", name: "Sam", email: "sam@example.org" },
];
let policy = { enabled: true, privateNetworks: false };
const info = {
  available: true,
  automations: true,
  web: true,
  budget: null,
  usage: { open: 0, openMax: 2, usedHour: 0, perHour: 10, usedDay: 0, perDay: 20 },
} as unknown as AiInfo;

const add: ButtonStep = { type: "add_row", databaseId: "", values: {}, open: false };
const hook: ButtonStep = { type: "webhook", url: "https://example.org/hook" };
const tell: ButtonStep = { type: "notify", to: [{ kind: "runner" }], title: "News" };
const ask: AiStep = {
  type: "ai",
  instructions: "Sum up.",
  sources: { row: false, rowUrl: null, viewId: null, workspace: false, web: false, domains: [] },
  depth: "quick",
  output: { kind: "text" },
};

let doc: FakeDocument;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
beforeEach(() => {
  doc = new FakeDocument();
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, matchMedia: () => ({ matches: true }) }));
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => setTimeout(fn, 0));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  vi.unstubAllGlobals();
});

async function does(fn: () => void) {
  await act(async () => fn());
  await settled();
}

/** `prime`: what the overlay around the steps has asked the server for already. */
async function draw(steps: ButtonStep[], props: Partial<StepsEditorProps> = {}, prime?: (client: QueryClient) => Promise<unknown>) {
  const { createRoot } = await import("react-dom/client");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(["ai-info"], info);
  await prime?.(client);
  const changes: ButtonStep[][] = [];
  function Held() {
    const [held, setHeld] = useState(steps);
    return (
      <StepsEditor
        data={database}
        automation
        hasRow
        {...props}
        steps={held}
        onChange={(next) => {
          changes.push(next);
          setHeld(next);
        }}
      />
    );
  }
  const box = doc.body.appendChild(doc.createElement("div"));
  root = createRoot(box as unknown as Element);
  await does(() =>
    root!.render(
      <QueryClientProvider client={client}>
        <Held />
      </QueryClientProvider>,
    ),
  );
  const rows = () => box.querySelectorAll("[data-step]");
  const named = (what: string, within: FakeNode = box) =>
    within.all().find((n) => n.nodeName === "BUTTON" && (n.textContent.trim() === what || n.getAttribute("aria-label") === what));
  return {
    box,
    rows,
    named,
    changes,
    types: () => rows().map((n) => n.getAttribute("data-step")),
    press: (node: FakeNode | undefined) => does(() => press(node)),
    head: (i: number) => rows()[i]!.querySelectorAll("[data-step-head]")[0]!,
    fields: () => box.all().filter((n) => ["INPUT", "TEXTAREA", "SELECT"].includes(n.nodeName)),
    open: () => rows().map((n) => n.getAttribute("data-open")),
    focused: () => doc.activeElement,
  };
}

/** What the first notify target can be changed to. */
const targetKinds = (box: FakeNode) =>
  box
    .querySelectorAll("[data-notify-target]")[0]!
    .all()
    .find((n) => n.nodeName === "SELECT")!
    .options.map((o) => o.textContent);

describe("the list of steps", () => {
  it("adds, removes and moves, and hands back the whole list", async () => {
    const list = await draw([add, hook, tell]);
    await list.press(list.named(t("button.addStep")));
    await list.press(list.named(t("button.step.append_page")));
    expect(list.changes.at(-1)).toEqual([add, hook, tell, { type: "append_page", pageId: null, content: "" }]);
    await list.press(list.named(t("button.removeStep"), list.rows()[1]));
    expect(list.changes.at(-1)!.map((s) => s.type)).toEqual(["add_row", "notify", "append_page"]);
    await list.press(list.named(t("button.moveDown"), list.rows()[0]));
    expect(list.changes.at(-1)!.map((s) => s.type)).toEqual(["notify", "add_row", "append_page"]);
    await list.press(list.named(t("button.moveUp"), list.rows()[2]));
    expect(list.types()).toEqual(["notify", "append_page", "add_row"]);
  });

  it("keeps the AI step first", async () => {
    const list = await draw([ask, hook, tell]);
    const disabled = (label: string, i: number) => !!propsOf(list.named(label, list.rows()[i])).disabled;
    expect([disabled(t("button.moveDown"), 0), disabled(t("button.moveUp"), 1), disabled(t("button.moveDown"), 1)]).toEqual([true, true, false]);
  });

  it("offers neither changing a row nor its people where there is no database", async () => {
    const list = await draw([], { data: null, hasRow: false });
    await list.press(list.named(t("button.addStep")));
    expect(list.named(t("button.step.update_row"))).toBeUndefined();
    await list.press(list.named(t("button.step.notify")));
    expect(list.changes.at(-1)).toEqual([{ type: "notify", to: [{ kind: "runner" }], title: "" }]);
    expect(targetKinds(list.box)).toEqual([t("button.notifyRunner"), t("button.notifyUsers")]);
  });

  it("keeps a stored people target readable where there is no database", async () => {
    const list = await draw([{ type: "notify", to: [{ kind: "people", propertyId: "p_who", fallback: "none" }], title: "" }], { data: null, hasRow: false });
    expect(targetKinds(list.box)).toContain(t("button.notifyPeople"));
  });

  it("tells a database's people where there is a row", async () => {
    const list = await draw([]);
    await list.press(list.named(t("button.addStep")));
    expect(list.named(t("button.step.update_row"))).toBeDefined();
    await list.press(list.named(t("button.step.notify")));
    expect(list.changes.at(-1)).toEqual([{ type: "notify", to: [{ kind: "people", propertyId: "p_who", fallback: "none" }], title: "" }]);
  });

  it("writes a quiet message as true, and leaves the field out otherwise", async () => {
    const list = await draw([tell]);
    const box = () => list.box.querySelectorAll("[data-notify-quiet]")[0]!;
    expect(box().parentNode!.textContent).toBe(t("routine.step.quiet"));
    await does(() => propsOf(box()).onChange({ target: { checked: true } }));
    expect(list.changes.at(-1)).toEqual([{ ...tell, quiet: true }]);
    await does(() => propsOf(box()).onChange({ target: { checked: false } }));
    expect(list.changes.at(-1)).toStrictEqual([tell]);
    expect("quiet" in list.changes.at(-1)![0]!).toBe(false);
  });

  it("offers to collect the day's news in a routine that tells about a place, and never for a button", async () => {
    const list = await draw([tell]);
    const box = (shown = list) => shown.box.querySelectorAll("[data-notify-daily]")[0];
    expect(list.box.textContent).toContain(t("routine.told.dailyHint"));
    await does(() => propsOf(box()).onChange({ target: { checked: true } }));
    expect(list.changes.at(-1)).toStrictEqual([{ ...tell, daily: true }]);
    await does(() => propsOf(box()).onChange({ target: { checked: false } }));
    expect(list.changes.at(-1)).toStrictEqual([tell]);
    await act(async () => root!.unmount());
    expect(box(await draw([tell], { data: null, hasRow: false }))).toBeUndefined();
    await act(async () => root!.unmount());
    expect(box(await draw([tell], { automation: false }))).toBeUndefined();
  });

  it("offers it nowhere where every notice stays by itself: about something made anew each time, or a removed row", async () => {
    const page: ButtonStep = { type: "create_page", parentId: "p1", templateId: null, title: "Week", open: false };
    const text: ButtonStep = { type: "append_page", pageId: "p1", content: "Line" };
    const found: ButtonStep = { ...ask, output: { kind: "rows", databaseId: "db1", max: 3, values: {} } };
    const drawn = async (steps: ButtonStep[], props: Partial<StepsEditorProps> = {}) => {
      const list = await draw(steps, props);
      const shown = list.box.querySelectorAll("[data-notify-daily]").length;
      await act(async () => root!.unmount());
      return shown;
    };
    const personal = { data: null, hasRow: false };
    // What a step made last is what the notice is about.
    for (const [steps, shown] of [[[page], 0], [[add], 0], [[text], 1], [[found], 1], [[page, text], 1], [[text, page], 0], [[page, hook], 0]] as const)
      expect([steps.map((s) => s.type), await drawn([...steps, tell], personal)]).toEqual([steps.map((s) => s.type), shown]);
    expect([await drawn([tell], { hasRow: false, databaseId: "db1" }), await drawn([page, tell], { hasRow: false, databaseId: "db1" })]).toEqual([1, 0]);
    // Of a row it is always about that row, unless that is one that was removed.
    expect([await drawn([page, tell]), await drawn([tell], { rowRemoved: true })]).toEqual([1, 0]);
    // One that has it on can turn it off.
    expect(await drawn([page, { ...tell, daily: true }], personal)).toBe(1);
  });

  it("offers {{result}} at a message after a step that writes, and each field its own button", async () => {
    const offered = async (steps: ButtonStep[]) => {
      const list = await draw(steps);
      const title = list.box.all().find((n) => n.getAttribute("aria-label") === t("button.notifyTitle"))!;
      await does(() => propsOf(title).onFocus());
      await list.press(list.box.querySelectorAll("[data-insert-variable]")[0]);
      const names = list.box.querySelectorAll("[data-variable]").map((n) => n.getAttribute("data-variable"));
      await act(async () => root!.unmount());
      return names;
    };
    const after = await offered([add, tell]);
    expect(after[0]).toBe("result");
    expect(after).toContain("row.Who");
    expect(await offered([hook, tell])).not.toContain("result");
  });

  it("leaves out what the AI step reads when that is set elsewhere", async () => {
    const here = await draw([ask]);
    expect(here.box.querySelectorAll("[data-ai-sources]")).toHaveLength(1);
    await act(async () => root!.unmount());
    const elsewhere = await draw([ask], { sourcesElsewhere: true });
    expect(elsewhere.box.querySelectorAll("[data-ai-sources]")).toHaveLength(0);
    expect(elsewhere.box.querySelectorAll("[data-ai-output]")).toHaveLength(1);
  });
});

describe("folded steps", () => {
  const five = [add, hook, tell, hook, add];

  it("show one line each and no field", async () => {
    const list = await draw(five, { folded: true, line: (s) => `do ${s.type}` });
    const rows = list.box.querySelectorAll("[data-routine-step]");
    expect(rows.map((n) => n.getAttribute("data-routine-step"))).toEqual(["0", "1", "2", "3", "4"]);
    expect(list.open()).toEqual(["false", "false", "false", "false", "false"]);
    expect(list.fields()).toHaveLength(0);
    expect(list.head(1).textContent).toBe("2 ·do webhook");
    // Each is one button of 44 px.
    expect(list.head(0).getAttribute("class")).toContain("h-11");
  });

  it("show the name of the kind without a line of words", async () => {
    const list = await draw([hook], { folded: true });
    expect(list.head(0).textContent).toContain(t("button.step.webhook"));
  });

  it("open one at a time, with move and remove inside", async () => {
    const list = await draw(five, { folded: true });
    expect(list.named(t("button.removeStep"))).toBeUndefined();
    await list.press(list.head(1));
    expect(list.open()).toEqual(["false", "true", "false", "false", "false"]);
    expect(list.fields().length).toBeGreaterThan(0);
    const remove = list.named(t("button.removeStep"), list.rows()[1]!)!;
    expect(remove.getAttribute("class")).toContain("h-11 w-11");
    expect(remove.parentNode!.getAttribute("class")).toContain("gap-2");
    await list.press(list.head(2));
    expect(list.open()).toEqual(["false", "false", "true", "false", "false"]);
    await list.press(list.head(2));
    expect(list.open()).toEqual(["false", "false", "false", "false", "false"]);
    expect(list.fields()).toHaveLength(0);
  });

  it("stay open where they are moved, and close when removed", async () => {
    const list = await draw([add, hook, tell], { folded: true });
    await list.press(list.head(1));
    await list.press(list.named(t("button.moveDown"), list.rows()[1]));
    expect(list.types()).toEqual(["add_row", "notify", "webhook"]);
    expect(list.open()).toEqual(["false", "false", "true"]);
    expect(list.focused()).toBe(list.head(2));
    await list.press(list.named(t("button.removeStep"), list.rows()[2]));
    expect(list.types()).toEqual(["add_row", "notify"]);
    expect(list.open()).toEqual(["false", "false"]);
  });

  it("offer the kinds of step under a button that closes them again, and open the new one", async () => {
    const list = await draw([hook], { folded: true });
    const adding = () => list.named(t("button.addStep"))!;
    expect(list.box.querySelectorAll("[data-add-step]")).toHaveLength(0);
    await list.press(adding());
    expect(list.box.querySelectorAll("[data-add-step]")).toHaveLength(1);
    expect(adding().getAttribute("aria-expanded")).toBe("true");
    await list.press(adding());
    expect(list.box.querySelectorAll("[data-add-step]")).toHaveLength(0);
    await list.press(adding());
    await list.press(list.named(t("button.step.notify")));
    expect(list.box.querySelectorAll("[data-add-step]")).toHaveLength(0);
    expect(list.open()).toEqual(["false", "true"]);
  });

  it("fold the open one for the kinds of step, and put those away when one is opened", async () => {
    const list = await draw([hook, tell], { folded: true });
    const kinds = () => list.box.querySelectorAll("[data-add-step]");
    await list.press(list.head(1));
    await list.press(list.named(t("button.addStep")));
    expect(list.open()).toEqual(["false", "false"]);
    expect(kinds()).toHaveLength(1);
    expect(list.focused()).toBe(kinds()[0]!.querySelectorAll("button")[0]);
    await list.press(list.head(0));
    expect(list.open()).toEqual(["true", "false"]);
    expect(kinds()).toHaveLength(0);
    // Nothing was changed by looking.
    expect(list.changes).toEqual([]);
  });
});

/** The columns that have a line of their own. */
const lines = (box: FakeNode) => box.querySelectorAll("[data-value-line]").map((n) => n.getAttribute("data-value-line"));
const row = (values: Record<string, string>): ButtonStep => ({ type: "add_row", databaseId: "wide", values, open: false });

describe("the values of an open folded step", () => {
  const opened = async (step: ButtonStep, props: Partial<StepsEditorProps> = {}) => {
    const list = await draw([step], { folded: true, ...props });
    await list.press(list.head(0));
    const values = () => list.box.querySelectorAll("[data-column-values]")[0]!;
    const toggle = () => values().querySelectorAll("[data-add-value-toggle]")[0];
    const offered = () => values().querySelectorAll("[data-add-value-of]").map((n) => n.getAttribute("data-add-value-of"));
    const choose = async (id: string) => {
      await list.press(toggle());
      await list.press(values().querySelectorAll(`[data-add-value-of='${id}']`)[0]);
    };
    const inputs = () => values().all().filter((n) => n.nodeName === "INPUT");
    return { ...list, values, toggle, offered, choose, inputs };
  };

  it("are one control and no field in a database with 15 columns", async () => {
    for (const step of [row({}), { type: "update_row", values: {} } as ButtonStep]) {
      const list = await opened(step, { data: wide });
      expect(lines(list.box)).toEqual([]);
      expect(list.inputs()).toHaveLength(0);
      expect(list.values().all().filter((n) => n.nodeName === "BUTTON").map((n) => n.textContent.trim())).toEqual([t("routine.step.addValue")]);
      await act(async () => root!.unmount());
    }
  });

  it("have a line for each column with a value, a name above its field, and list the others", async () => {
    const list = await opened(row({ w_3: "Three", w_kind: "o1" }));
    expect(lines(list.box)).toEqual(["w_kind", "w_3"]);
    // An option named by its id shows its name.
    expect(list.inputs().map((i) => propsOf(i).value)).toEqual(["Idea", "Three"]);
    const [name, field] = list.values().querySelectorAll("[data-value-line]")[0]!.children;
    expect([name!.textContent.trim(), field!.all().some((n) => n.nodeName === "INPUT")]).toEqual(["Kind", true]);
    await list.press(list.toggle());
    expect(list.offered()).toHaveLength(13);
    expect(list.offered()).toContain("w_title");
    expect(list.offered()).not.toContain("w_3");
  });

  it("get a line with the focus in it, and nothing is written before something is typed", async () => {
    const list = await opened(row({}));
    await list.choose("w_5");
    expect(lines(list.box)).toEqual(["w_5"]);
    expect(list.offered()).toEqual([]);
    expect(list.focused()).toBe(list.inputs()[0]);
    expect(list.changes).toEqual([]);
    await does(() => propsOf(list.inputs()[0]).onChange({ target: { value: "Five" } }));
    expect(list.changes.at(-1)).toEqual([row({ w_5: "Five" })]);
    // Emptied, it stays where the cursor is.
    await does(() => propsOf(list.inputs()[0]).onChange({ target: { value: "" } }));
    expect(list.changes.at(-1)).toEqual([row({})]);
    expect(lines(list.box)).toEqual(["w_5"]);
  });

  it("lose the value with its line", async () => {
    const list = await opened(row({ w_title: "New", w_3: "Three" }));
    const remove = list.named(t("routine.read.remove", { name: "Name" }), list.values())!;
    // 44 px on a phone.
    expect(remove.getAttribute("class")).toContain("h-11 w-11");
    await list.press(remove);
    expect(list.changes.at(-1)).toStrictEqual([row({ w_3: "Three" })]);
    expect(lines(list.box)).toEqual(["w_3"]);
    expect(list.focused()).toBe(list.toggle());
  });

  it("close their list with Escape, and not the dialog", async () => {
    const list = await opened(row({}));
    await list.press(list.toggle());
    const around = list.toggle()!.parentNode!;
    const e = { key: "Escape", preventDefault: vi.fn() };
    await does(() => propsOf(around).onKeyDown(e));
    expect(e.preventDefault).toHaveBeenCalled();
    expect(list.offered()).toEqual([]);
    // With the list closed, the key is the dialog's.
    const again = { key: "Escape", preventDefault: vi.fn() };
    await does(() => propsOf(around).onKeyDown(again));
    expect(again.preventDefault).not.toHaveBeenCalled();
  });

  it("are the same for the rows an AI step adds", async () => {
    const list = await opened({ ...ask, output: { kind: "rows", databaseId: "wide", max: 5, values: { w_1: "One" } } });
    expect(lines(list.box)).toEqual(["w_1"]);
    expect(list.inputs()).toHaveLength(1);
  });
});

describe("an open folded step", () => {
  const opened = async (step: ButtonStep, props: Partial<StepsEditorProps> = {}, prime?: (client: QueryClient) => Promise<unknown>) => {
    const list = await draw([step], { folded: true, ...props }, prime);
    await list.press(list.head(0));
    return list;
  };

  it("says in one short line who is told, and draws them as the row of the overlay does", async () => {
    const list = await opened({ type: "notify", to: [{ kind: "runner" }, { kind: "users", userIds: ["u2", "gone"] }], title: "News" });
    expect(list.box.textContent).toContain(t("routine.step.toldHint"));
    expect(list.box.textContent).not.toContain(t("button.notifyHint"));
    const chips = list.box.querySelectorAll("[data-notify-users]")[0]!.children;
    // Never a piece of an id.
    expect(chips.map((n) => n.textContent)).toEqual(["Sam", t("routine.told.someone")]);
    // The save takes only people of the list: nobody is looked up by address.
    expect(list.fields().flatMap((f) => f.options.map((o) => o.textContent))).not.toContain(t("share.byEmail"));
    await list.press(list.named(t("routine.read.remove", { name: "Sam" })));
    expect(list.changes.at(-1)).toMatchObject([{ to: [{ kind: "runner" }, { kind: "users", userIds: ["gone"] }] }]);
    expect(list.focused().nodeName).toBe("SELECT");
    await list.press(list.named(t("button.notifyRemoveTarget")));
    expect(list.changes.at(-1)).toMatchObject([{ to: [{ kind: "users" }] }]);
    expect(list.focused().textContent.trim()).toBe(t("button.notifyAddTarget"));
  });

  it("names every field that people of a column need", async () => {
    const list = await opened({ type: "notify", to: [{ kind: "people", propertyId: "p_who", fallback: "none" }], title: "" });
    const target = list.box.querySelectorAll("[data-notify-target]")[0]!;
    expect(target.all().filter((n) => n.nodeName === "SELECT").map((n) => n.getAttribute("aria-label") ?? n.parentNode!.children[0]!.textContent)).toEqual([
      t("button.notifyTarget"),
      t("automation.column"),
      t("button.notifyColumnEmpty"),
    ]);
  });

  it("says what is missing in the words of a routine", async () => {
    const change: ButtonStep = { type: "update_row", values: {} };
    const said = async (props: Partial<StepsEditorProps>) => {
      const list = await opened(change, props);
      const text = list.box.textContent;
      await act(async () => root!.unmount());
      return text;
    };
    expect(await said({ data: null, hasRow: false })).toContain(t("routine.step.noRow"));
    expect(await said({ data: null, hasRow: true })).toContain(t("routine.left.database"));
    expect(await said({ data: null, hasRow: true, databaseId: "db1" })).toContain(t("common.loading"));
    const people = await opened({ type: "notify", to: [{ kind: "people", propertyId: "p_who", fallback: "none" }], title: "" }, { data: null, hasRow: false });
    expect(people.box.textContent).toContain(t("routine.step.noRow"));
    expect(people.box.textContent).not.toContain(t("button.noRowHint"));
  });

  describe("about a row of a database that isn't there yet", () => {
    const waiting = { data: null, hasRow: true, databaseId: "db1" };
    const change: ButtonStep = { type: "update_row", values: {} };
    const toPeople: ButtonStep = { type: "notify", to: [{ kind: "people", propertyId: "p_who", fallback: "none" }], title: "" };
    /** What the overlay's own request for the database came to. */
    const asked = (answer: () => Promise<unknown>) => async (client: QueryClient) => {
      const request = client.fetchQuery({ queryKey: ["database", "db1", "routine"], queryFn: answer }).catch(() => {});
      await Promise.race([request, new Promise((done) => setTimeout(done, 5))]);
    };
    const refused = asked(() => Promise.reject(new Error("Not found")));
    const running = asked(() => new Promise(() => {}));
    const failed = t("routine.step.noDatabase");

    it("says that it loads only while it does", async () => {
      const list = await opened(change, waiting, running);
      expect(list.box.textContent).toContain(t("common.loading"));
      expect(list.box.textContent).not.toContain(failed);
    });

    it("says that it can't be opened once that is known", async () => {
      const list = await opened(change, waiting, refused);
      expect(list.box.textContent).toContain(failed);
      expect(list.box.textContent).not.toContain(t("common.loading"));
    });

    it("says it in a message for the people of a column too", async () => {
      const list = await opened(toPeople, waiting, refused);
      expect(list.box.textContent.split(failed)).toHaveLength(2);
      // Not that the database has no such column: nobody knows.
      expect(list.box.textContent).not.toContain(t("button.notifyNoPeopleColumn"));
      await act(async () => root!.unmount());
      const early = await opened(toPeople, waiting, running);
      expect(early.box.textContent).not.toContain(failed);
    });

    it("says nothing of it while an earlier answer is there", async () => {
      const list = await opened(change, { databaseId: "db1" }, refused);
      expect(list.box.textContent).not.toContain(failed);
      expect(list.box.querySelectorAll("[data-column-values]")).toHaveLength(1);
    });
  });

  it("gives a long title a second line on a phone, in a head as high as before", async () => {
    const list = await draw([tell], { folded: true });
    const head = list.head(0);
    expect(head.getAttribute("class")!.split(" ")).toContain("h-11");
    const title = head.querySelectorAll("span").find((n) => n.textContent === t("button.step.notify"))!;
    expect(title.getAttribute("class")!.split(" ")).toEqual(expect.arrayContaining(["max-md:line-clamp-2", "md:truncate"]));
  });

  it("says of the people told that one's own change is no news, and of the AI's text only that it still reaches the owner, in every language", () => {
    const NAMES_AI = /\b(AI|KI|IA)\b|yapay zekâ|الذكاء الاصطناعي/i;
    for (const locale of LOCALES) {
      setLocaleResolver(() => locale);
      expect([locale, t("routine.step.toldHint")]).toEqual([locale, expect.not.stringMatching(NAMES_AI)]);
      expect([locale, t("routine.step.toldHintAi")]).toEqual([locale, expect.stringMatching(NAMES_AI)]);
    }
    setLocaleResolver(() => "en");
  });

  it.each([
    ["its text", { body: "{{ai.text}}" }, true],
    ["its title, with a named value", { title: "New: {{ AI.field.topic }}" }, true],
    ["no value of the AI's", { body: "{{today}}" }, false],
    ["no text at all", { title: "News" }, false],
  ])("says that the owner still gets the AI's text only where the notice holds it: %s", async (_, words, holds) => {
    const step = { type: "notify", to: [{ kind: "runner" }], title: "", ...words } as ButtonStep;
    const list = await draw([step], { folded: true });
    await list.press(list.head(0));
    const hint = list.box.querySelectorAll("[data-notify-targets]")[0]!.querySelectorAll("p")[0]!.textContent;
    expect(hint).toBe(holds ? `${t("routine.step.toldHint")} ${t("routine.step.toldHintAi")}` : t("routine.step.toldHint"));
  });

  it("says that only readers are told where there is a page to read, and else nothing", async () => {
    const hint = t("routine.step.toldHint");
    const told: ButtonStep = { type: "notify", to: [{ kind: "users", userIds: ["u2"] }], title: "News" };
    const says = async (steps: ButtonStep[], props: Partial<StepsEditorProps>) => {
      const list = await draw(steps, { folded: true, ...props });
      await list.press(list.head(steps.indexOf(told)));
      const text = list.box.textContent;
      await act(async () => root!.unmount());
      expect(text).toContain(t("button.notifyTarget"));
      return text.includes(hint);
    };
    const personal = { data: null, hasRow: false, databaseId: null };
    expect(await says([told], personal)).toBe(false);
    expect(await says([hook, told], personal)).toBe(false);
    // What is written afterwards is not what it tells about.
    expect(await says([told, row({})], personal)).toBe(false);
    expect(await says([row({}), told], personal)).toBe(true);
    // The row, or the database of a routine at set times.
    expect(await says([told], {})).toBe(true);
    expect(await says([told], { hasRow: false, databaseId: "db1" })).toBe(true);
  });

  it("keeps the longer help behind the help sign, but not what the AI service gets and what is counted", async () => {
    const list = await opened(hook);
    const help = (box: FakeNode) => box.querySelectorAll("[data-help-text]")[0]!.textContent;
    expect(inSight(list.box)).not.toContain(t("button.webhookPolicyBlocked"));
    expect(help(list.box)).toBe(t("button.webhookPolicyBlocked"));
    await act(async () => root!.unmount());
    const ai = await opened(ask, { sourcesElsewhere: true });
    for (const key of ["automation.aiInstructionsHint", "automation.aiTextHint", "automation.aiCost"] as const) {
      expect(inSight(ai.box)).not.toContain(t(key));
      expect(ai.box.textContent).toContain(t(key));
    }
    expect(inSight(ai.box)).toContain(t("automation.aiCostLine"));
  });

  it("says in a line that webhooks are off", async () => {
    policy = { enabled: false, privateNetworks: false };
    try {
      const list = await opened(hook);
      expect(list.box.querySelectorAll("[data-webhooks-off]")[0]!.textContent).toBe(t("routine.step.webhooksOff"));
    } finally {
      policy = { enabled: true, privateNetworks: false };
    }
  });
});

describe("opening what a step made", () => {
  const page: ButtonStep = { type: "create_page", parentId: null, templateId: null, title: "Week", open: true };
  const opens = (box: FakeNode) => box.querySelectorAll("[data-step-opens]");

  it("is not offered in a routine, where nobody is at the screen", async () => {
    const list = await draw([row({}), { ...page, open: false }], { folded: true });
    for (const i of [0, 1]) {
      await list.press(list.head(i));
      expect(list.box.textContent).not.toContain(t("button.openAfter"));
      expect(opens(list.box)).toHaveLength(0);
    }
    await list.press(list.named(t("button.addStep")));
    await list.press(list.named(t("button.step.create_page")));
    expect(list.changes.at(-1)!.at(-1)).toMatchObject({ type: "create_page", open: false });
  });

  it("is kept as stored, and can only be taken off", async () => {
    const list = await draw([page], { folded: true });
    await list.press(list.head(0));
    expect(opens(list.box)[0]!.textContent).toBe(t("routine.step.opens"));
    const title = list.fields().find((n) => n.getAttribute("aria-label") === t("button.pageTitle"));
    await does(() => propsOf(title).onChange({ target: { value: "Month" } }));
    expect(list.changes.at(-1)).toEqual([{ ...page, title: "Month" }]);
    await list.press(list.named(t("common.remove"), opens(list.box)[0]));
    expect(list.changes.at(-1)).toEqual([{ ...page, title: "Month", open: false }]);
    expect(opens(list.box)).toHaveLength(0);
    // The button went with its line: the keyboard goes on at the step.
    expect(list.focused()).toBe(list.rows()[0]);
  });

  it("stays the choice of a button", async () => {
    const list = await draw([row({})], { automation: false });
    const box = list.fields().find((n) => n.parentNode!.textContent === t("button.openAfter"))!;
    await does(() => propsOf(box).onChange({ target: { checked: true } }));
    expect(list.changes.at(-1)).toMatchObject([{ open: true }]);
    await list.press(list.named(t("button.addStep")));
    await list.press(list.named(t("button.step.create_page")));
    expect(list.changes.at(-1)!.at(-1)).toMatchObject({ type: "create_page", open: true });
  });
});

describe("the steps of a button", () => {
  it("are drawn as before: every column with its field, a line of help, and none of the overlay's controls", async () => {
    const list = await draw([row({ w_3: "Three" }), { type: "notify", to: [{ kind: "users", userIds: ["u2"] }], title: "" }, hook], { automation: false, data: wide });
    const values = list.box.querySelectorAll("[data-column-values]")[0]!;
    expect(values.all().filter((n) => n.nodeName === "INPUT").map((n) => n.getAttribute("aria-label"))).toEqual(wide.properties.map((p) => p.name));
    for (const mark of ["[data-value-line]", "[data-add-value-toggle]", "[data-step-opens]"]) expect(list.box.querySelectorAll(mark)).toHaveLength(0);
    for (const key of ["button.openAfter", "button.notifyLine", "button.webhookPublicLine"] as const) expect(inSight(list.box)).toContain(t(key));
    for (const key of ["button.notifyHint", "button.webhookPolicyBlocked"] as const) expect(list.box.textContent).toContain(t(key));
    for (const key of ["routine.step.toldHint", "routine.step.addValue"] as const) expect(list.box.textContent).not.toContain(t(key));
    expect(list.fields().flatMap((f) => f.options.map((o) => o.textContent))).toContain(t("share.byEmail"));
  });
});

describe("the button editor", () => {
  const edit = async (steps: ButtonStep[], onSave: (config: ButtonConfig) => void = () => {}) => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    client.setQueryData(["ai-info"], info);
    client.setQueryData(["database", "db1"], database);
    const box = doc.body.appendChild(doc.createElement("div"));
    const { createRoot } = await import("react-dom/client");
    root = createRoot(box as unknown as Element);
    await does(() =>
      root!.render(
        <QueryClientProvider client={client}>
          <ButtonEditor
            initial={{ label: "Go", color: "default", steps, form: { title: "", fields: [{ id: "f1", label: "Note", type: "text", required: false }] } }}
            rowDatabaseId="db1"
            pageId={null}
            defaultLabel=""
            onSave={onSave}
            onClose={() => {}}
          />
        </QueryClientProvider>,
      ),
    );
    const field = (label: string) => box.all().find((n) => n.getAttribute("aria-label") === label)!;
    const button = (words: string) => box.all().find((n) => n.nodeName === "BUTTON" && n.textContent.trim() === words)!;
    return { box, field, button };
  };

  it("offers the values at each field, by name, and none under the steps", async () => {
    const { box, field } = await edit([tell]);
    expect(box.querySelectorAll("[data-variable]")).toHaveLength(0);
    await does(() => propsOf(field(t("button.notifyTitle"))).onFocus());
    await does(() => press(box.querySelectorAll("[data-insert-variable]")[0]));
    const offered = box.querySelectorAll("[data-variable]");
    expect(offered.map((n) => n.getAttribute("data-variable"))).toEqual(
      ["row.title", "row.Who", "form.Note", "today", "now", "page.title", "page.url", "user", "user.email"],
    );
    const named = (name: string) => offered.find((n) => n.getAttribute("data-variable") === name)!.textContent;
    // Nothing is made here, so there is nothing to name; a button runs as whoever clicks it.
    expect(named("user")).toBe(t("value.clickerName"));
    expect(named("form.Note")).toBe("Note");
    expect(box.querySelectorAll("[data-formula-variable]")).toHaveLength(1);
  });

  it("has the steps follow a field of the form that gets another name", async () => {
    let saved: ButtonConfig | null = null;
    const steps: ButtonStep[] = [{ ...tell, title: "{{form.Note}} {{ FORM.note }} {{row.Note}}" }];
    const { box, field, button } = await edit(steps, (config) => (saved = config));
    const name = () => field(t("button.fieldLabel"));
    const call = async (label: string) => {
      await does(() => propsOf(name()).onChange({ target: { value: label } }));
      await does(() => propsOf(name()).onBlur());
    };
    const title = () => propsOf(field(t("button.notifyTitle"))).value;
    // Not while it is typed, nor by a name that the steps can't hold.
    await does(() => propsOf(name()).onChange({ target: { value: "Rem" } }));
    expect(title()).toBe(steps[0]!.type === "notify" && steps[0]!.title);
    for (const label of ["", "a}b"]) await call(label);
    expect(title()).toContain("{{form.Note}}");
    await call("Remark");
    expect(title()).toBe("{{form.Remark}} {{form.Remark}} {{row.Note}}");
    // A name that another field has isn't followed.
    await does(() => press(button(t("button.addField"))));
    await call(t("button.newField", { number: 1 }));
    expect(title()).toContain("{{form.Remark}}");
    await call("Remarks");
    await does(() => press(button(t("common.save"))));
    expect(saved!.steps).toEqual([{ ...tell, title: "{{form.Remarks}} {{form.Remarks}} {{row.Note}}" }]);
    expect(box.querySelectorAll("[data-form-field]")).toHaveLength(2);
  });
});
