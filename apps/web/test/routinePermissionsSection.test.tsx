import { act, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NO_AI_SOURCES, setLocaleResolver, t, type ButtonStep, type DatabaseData, type Locale, type PublicUser, type RoutineRefs } from "@whispmind/shared";
import { FakeDocument, propsOf } from "./fakeDom";

// The row "Permissions" of a database's routine: who may choose, and the line of what it reads, changes and tells.

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import type { RoutineForm } from "../src/routines/form";
import { newForm, rowsFor } from "../src/routines/form";
import { Permissions } from "../src/routines/sections/Permissions";
import type { EditorContext } from "../src/routines/sections/types";

const user = { id: "u1", name: "Alex", role: "member" } as PublicUser;
const offers = { ai: true, web: true, weather: true };
const database = { id: "db1", properties: [{ id: "p_who", name: "Who", type: "person", config: {}, position: 0 }], views: [] } as unknown as DatabaseData;
const refs: RoutineRefs = {
  pages: { db1: { title: "Ideas", icon: null, kind: "database" }, p1: { title: "House rules", icon: null, kind: "page" } },
  views: {},
  people: { u2: { name: "Kim" } },
};
const form = (over: Partial<RoutineForm> = {}): RoutineForm => {
  const blank = newForm(user, offers, { databaseId: "db1" });
  const sources = { ...NO_AI_SOURCES, web: true, pages: [{ id: "p1", subpages: false }, { id: "secret-page", subpages: false }] };
  return {
    ...blank,
    task: {
      ...blank.task,
      sources,
      result: { to: "rows", databaseId: "db1", max: 5, values: {} },
      told: { type: "notify", to: [{ kind: "runner" }, { kind: "users", userIds: ["u2", "secret-person"] }], title: "", body: "{{result}}" },
    },
    ...over,
  };
};
const fixed = (steps: ButtonStep[]) => form({ kind: "steps", steps });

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

async function draw(first: RoutineForm, ctx: Partial<EditorContext> = {}) {
  const { createRoot } = await import("react-dom/client");
  const box = doc.body.appendChild(doc.createElement("div"));
  const state = { form: first };
  const context: EditorContext = { user, refs, database, offers, nextRunAt: null, mine: true, reduced: false, ...ctx };
  function Held() {
    const [current, setCurrent] = useState(first);
    state.form = current;
    return <Permissions form={current} set={(patch) => setCurrent((f) => ({ ...f, ...patch }))} ctx={context} />;
  }
  root = createRoot(box as unknown as Element);
  await act(async () => root!.render(<Held />));
  const all = (selector: string) => box.querySelectorAll(selector);
  return {
    box,
    all,
    state,
    text: () => box.textContent,
    radio: (edit: string) => all(`[data-rights-edit='${edit}']`)[0]!,
    rollup: () => all("[data-rights-rollup]")[0]!.textContent,
  };
}

describe("the permissions of a database's routine", () => {
  it("lets the owner choose who may change it", async () => {
    const row = await draw(form());
    expect(row.text()).toContain(t("routine.rights.runner"));
    expect(row.radio("owner")).toHaveProperty("checked", true);
    await act(async () => propsOf(row.radio("editors")).onChange());
    expect(row.state.form.access).toEqual({ edit: "editors", ask: false });
  });

  it("does not let someone else or a guest choose, and shows a stored value as it is", async () => {
    for (const over of [{ owned: false }, { guest: true }] as const) {
      const row = await draw(form({ ...over, access: { edit: "editors", ask: false } }));
      expect(row.radio("editors")).toHaveProperty("checked", true);
      expect(row.radio("owner").hasAttribute("disabled")).toBe(true);
      expect(row.radio("editors").hasAttribute("disabled")).toBe(true);
      expect(row.text()).toContain(t("routine.rights.ownerDecides"));
      expect(row.state.form.access.edit).toBe("editors");
      await act(async () => root!.unmount());
    }
    expect((await draw(form({ owned: false }))).text()).toContain(t("routine.rights.runnerOther"));
  });

  it("says in one line what it reads, changes and tells, by the names the refs gave only", async () => {
    const row = await draw(form());
    expect(row.rollup()).toBe(
      "Reads House rules, a page you can't open, and the web · changes Ideas · tells you, Kim, and 1 person",
    );
    expect(row.text()).not.toContain("secret");
  });

  it("counts everything, the row, a page added to and an address called, never naming the address", async () => {
    const row = await draw(
      fixed([
        { type: "ai", instructions: "x", sources: { ...NO_AI_SOURCES, workspace: true }, depth: "quick", output: { kind: "text" } },
        { type: "append_page", pageId: "secret-append", content: "{{ai.text}}" },
        { type: "update_row", values: {} },
        { type: "webhook", url: "https://example.org/secret-hook" },
        { type: "notify", to: [{ kind: "people", propertyId: "p_who", fallback: "none" }], title: "" },
      ]),
    );
    expect(row.rollup()).toBe(
      "Reads everything you can · changes a page you can't open and the row · calls another service · tells the people in Who",
    );
  });

  it("says that nothing changes for a message, and not before a place is chosen", async () => {
    const message = await draw(form({ kind: "message" }));
    expect(message.rollup()).toBe("Changes nothing · tells you");
    await act(async () => root!.unmount());
    const open = form();
    const row = await draw({ ...open, task: { ...open.task, result: { to: "rows", databaseId: "", max: 5, values: {} }, told: null } });
    expect(row.rollup()).not.toContain("changes");
  });

  it("copes with a step this version can't read", async () => {
    const row = await draw(fixed([{ type: "unreadable" } as unknown as ButtonStep]));
    expect(row.rollup()).toBe(t("button.step.unreadable"));
  });

  it("is not drawn for a personal routine", async () => {
    const personal = form({ databaseId: null });
    expect(rowsFor(personal)).not.toContain("permissions");
    expect(rowsFor(form())).toContain("permissions");
    expect((await draw(personal)).text()).toBe("");
  });

  it.each(["de", "fr", "es", "it"] as Locale[])("draws every label in %s without cutting one", async (locale) => {
    setLocaleResolver(() => locale);
    const row = await draw(form());
    expect(row.box.all().filter((n) => (n.getAttribute("class") ?? "").includes("truncate"))).toHaveLength(0);
    for (const key of ["routine.rights.onlyMe", "routine.rights.editors", "routine.rights.who"] as const) expect(row.text()).toContain(t(key));
  });
});
