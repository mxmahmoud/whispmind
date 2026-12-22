import { act, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { t, type AiInfo, type AiStep, type ButtonStep, type DatabaseData } from "@whispmind/shared";
import { FakeDocument, press, propsOf, type FakeNode } from "./fakeDom";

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

const settled = () => act(async () => void (await new Promise((done) => setTimeout(done, 5))));
async function does(fn: () => void) {
  await act(async () => fn());
  await settled();
}

async function draw(steps: ButtonStep[], props: Partial<StepsEditorProps> = {}) {
  const { createRoot } = await import("react-dom/client");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(["ai-info"], info);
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

  it("offers {{result}} at a message after a step that writes, and each field its own button", async () => {
    const offered = async (steps: ButtonStep[]) => {
      const list = await draw(steps);
      const title = list.box.all().find((n) => n.getAttribute("aria-label") === t("button.notifyTitle"))!;
      await does(() => propsOf(title).onFocus());
      await list.press(list.box.querySelectorAll("[data-insert-variable]")[0]);
      const names = list.box.querySelectorAll("[data-variable]").map((n) => n.textContent);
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
});

describe("the old button editor", () => {
  const names = (steps: ButtonStep[]) => {
    const client = new QueryClient();
    client.setQueryData(["ai-info"], info);
    client.setQueryData(["database", "db1"], database);
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <ButtonEditor
          initial={{ label: "Go", color: "default", steps, form: { title: "", fields: [{ id: "f1", label: "Note", type: "text", required: false }] } }}
          rowDatabaseId="db1"
          pageId={null}
          defaultLabel=""
          onSave={() => {}}
          onClose={() => {}}
        />
      </QueryClientProvider>,
    );
    const footer = /data-variables="true">(.*?)<\/div>/.exec(html)?.[1] ?? "";
    return [...footer.matchAll(/>([^<>]+)<\/button>/g)].map((m) => m[1]!);
  };

  it("draws its footer as before", () => {
    const variables = ["today", "now", "user", "user.email", "me", "page.title", "page.url", "row.title", "created.url", "created.title"];
    expect(names([tell])).toEqual([...variables, "row.Name", "row.Who", "form.Note", "∑ ="]);
  });

  it("lists them in the footer, or at the fields when asked", () => {
    const client = new QueryClient();
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <ButtonEditor
          initial={{ label: "Go", color: "default", steps: [tell], form: null }}
          rowDatabaseId={null}
          pageId={null}
          defaultLabel=""
          onSave={() => {}}
          onClose={() => {}}
          variables="button"
        />
      </QueryClientProvider>,
    );
    expect(html).not.toContain("data-variables");
    expect(html).toContain(t("common.save"));
  });
});
