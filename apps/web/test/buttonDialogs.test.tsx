import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyButtonConfig, t, type AiOwnRun, type ButtonConfig, type DatabaseProperty, type PropertyConfig, type RunButtonResult } from "@whispmind/shared";
import { FakeDocument, press, propsOf, type FakeNode } from "./fakeDom";
import { settled } from "./settled";

// The button editor and the list of one's AI runs, drawn for real into a page that is just enough for React: what
// closing asks, what is said before settings of a newer version are changed, and where the focus goes when the button
// pressed is gone.

const { doc, questions } = vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return {
    doc: { page: null as unknown as FakeDocument },
    questions: { asked: [] as { message: string; options: unknown }[], told: [] as string[], answer: true },
  };
});
let ownRuns: AiOwnRun[] = [];
let ran: RunButtonResult = { open: null, created: [] };
/** The column of a button as the server has it; null: the server can't be reached. */
let columnThere: DatabaseProperty | null = null;
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  apiIfChanged: async () => {
    if (!columnThere) throw new Error("offline");
    return { data: { database: { properties: [columnThere] } }, etag: null, fromOffline: false, nativeGeneration: 1 };
  },
  api: async (path: string) => (path === "/buttons/run" ? ran : path.startsWith("/ai/runs") ? { runs: ownRuns, deleted: 1 } : { users: [], pages: [], results: [], databases: [] }),
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
vi.mock("../src/lib/confirm", () => ({
  askConfirm: async (message: string, options?: unknown) => (questions.asked.push({ message, options }), questions.answer),
  showAlert: async (message: string) => void questions.told.push(message),
}));
// There is no layout here to place it by.
vi.mock("../src/database/Popover", () => ({ Popover: ({ children }: { children: ReactNode }) => children }));

import { AiActivity } from "../src/ai/AiActivity";
import { ButtonAction } from "../src/buttons/ButtonAction";
import { ButtonEditor } from "../src/buttons/ButtonEditor";
import { Cell } from "../src/database/Cell";
import { PropertyMenu } from "../src/database/PropertyMenu";
import { ButtonBlockView } from "../src/editor/ButtonBlockView";

let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
beforeEach(() => {
  doc.page = new FakeDocument();
  questions.asked.length = 0;
  questions.answer = true;
  vi.stubGlobal("document", doc.page);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc.page, matchMedia: () => ({ matches: true }) }));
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

async function draw(node: ReactNode) {
  const { createRoot } = await import("react-dom/client");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  const box = doc.page.body.appendChild(doc.page.createElement("div"));
  root = createRoot(box as unknown as Element);
  const show = (what: ReactNode) =>
    does(() =>
      root!.render(
        <QueryClientProvider client={client}>
          <MemoryRouter>{what}</MemoryRouter>
        </QueryClientProvider>,
      ),
    );
  await show(node);
  const find = (what: string) =>
    what.startsWith("[") ? box.querySelectorAll(what)[0] : box.all().find((n) => n.nodeName === "BUTTON" && (n.textContent.trim() === what || n.getAttribute("aria-label") === what));
  return { box, find, show, press: (what: string) => does(() => press(find(what))) };
}

const focused = () => doc.page.activeElement as FakeNode;

describe("closing the button editor", () => {
  type Editor = Awaited<ReturnType<typeof draw>>;
  const escape = () => does(() => void window.dispatchEvent(Object.assign(new Event("keydown", { cancelable: true }), { key: "Escape" })));
  /** A press on the backdrop, or on something in the dialog. */
  const pressAt = (page: Editor, inside = false) => {
    const backdrop = page.box.all().find((n) => n.hasAttribute("data-peek-keep"));
    const at = { clientWidth: 800 };
    return does(() => propsOf(backdrop).onMouseDown({ target: inside ? {} : at, currentTarget: at, clientX: 10, preventDefault: () => {} }));
  };
  it("asks only when something was changed", async () => {
    let closed = 0;
    const button = () => (
      <ButtonEditor initial={{ label: "Go", color: "default", steps: [], form: null }} rowDatabaseId={null} pageId={null} defaultLabel="" onSave={() => {}} onClose={() => closed++} />
    );
    const unchanged = await draw(button());
    await escape();
    expect([closed, questions.asked.length]).toEqual([1, 0]);
    await does(() => root!.unmount());
    unchanged.box.textContent = "";

    const changed = await draw(button());
    const label = () => changed.box.all().find((n) => n.nodeName === "INPUT");
    await does(() => propsOf(label()).onChange({ target: { value: "Stop" } }));
    questions.answer = false;
    await escape();
    await changed.press(t("common.cancel"));
    await pressAt(changed);
    expect([closed, questions.asked.length]).toEqual([1, 3]);
    questions.answer = true;
    await escape();
    expect([closed, questions.asked.length]).toEqual([2, 4]);
  });
});

describe("saving a button that isn't finished", () => {
  async function saved(config: Partial<ButtonConfig>) {
    questions.told.length = 0;
    const onSave = vi.fn<(config: ButtonConfig) => void>();
    const page = await draw(
      <ButtonEditor initial={{ label: "Go", color: "default", steps: [], form: null, ...config }} rowDatabaseId={null} pageId="p" defaultLabel="" onSave={onSave} onClose={() => {}} />,
    );
    await page.press(t("common.save"));
    await does(() => root!.unmount());
    page.box.textContent = "";
    return { saved: onSave.mock.calls.length, told: [...questions.told] };
  }
  const open = { type: "open" as const, url: "https://example.org" };

  it("keeps the editor open and names the step, as the button couldn't be read again", async () => {
    const step = (number: number, name: string) => [t("button.unfinishedStep", { number, name })];
    expect(await saved({ steps: [open, { type: "notify", to: [{ kind: "users", userIds: [] }], title: "" }] })).toEqual({ saved: 0, told: step(2, t("button.step.notify")) });
    expect(await saved({ steps: [{ type: "add_row", databaseId: "", values: {}, open: false }] })).toEqual({ saved: 0, told: step(1, t("button.step.add_row")) });
    const field = (id: string, label: string) => ({ id, label, type: "text" as const, required: false });
    expect(await saved({ steps: [open], form: { title: "", fields: [field("a", "Who"), field("b", " ")] } })).toEqual({ saved: 0, told: [t("button.unfinishedField", { number: 2 })] });
    expect(await saved({ steps: [open] })).toEqual({ saved: 1, told: [] });
    expect(await saved({})).toEqual({ saved: 1, told: [] });
  });
});

describe("a button that a newer version may have set up", () => {
  const open = { type: "open" as const, url: "https://example.org" };
  const newer = { label: "Later", color: "default", steps: [open, { type: "hologram" }], form: null };
  const more = { label: "Knows more", color: "default", steps: [open], form: null, sound: "ping" };
  const old: ButtonConfig = { label: "Old", color: "default", steps: [open], form: null };
  /** What was saved, in the page or the column. */
  const saved: unknown[] = [];
  beforeEach(() => {
    saved.length = 0;
    columnThere = null;
  });

  /** The editor of the page, as far as a button asks it. */
  const editorOf = (isEditable: boolean) => {
    const hears = new Set<() => void>();
    return {
      isEditable,
      on: (event: string, heard: () => void) => event === "update" && hears.add(heard),
      off: (_event: string, heard: () => void) => hears.delete(heard),
      setEditable(on: boolean) {
        this.isEditable = on;
        hears.forEach((heard) => heard());
      },
    };
  };
  const block = (config: unknown, editable = true, inEditor = editorOf(editable)) => {
    const props = { node: { attrs: { id: "b", config } }, updateAttributes: (attrs: object) => saved.push(attrs), editor: inEditor, extension: { options: { pageId: "p" } } };
    return <ButtonBlockView {...(props as unknown as Parameters<typeof ButtonBlockView>[0])} />;
  };
  const inPage = (config: unknown, editable = true) => draw(block(config, editable));
  const column = (button: unknown) => ({ id: "c", name: "Go", type: "button", config: { description: "About", button }, position: 0 }) as unknown as DatabaseProperty;
  const nothing = () => {};
  const menu = (button: unknown) => {
    const prop = column(button);
    const calls = { onRename: nothing, onChangeType: nothing, onChangeOption: nothing, onDeleteOption: nothing, onDelete: nothing };
    return <PropertyMenu prop={prop} properties={[prop]} databaseId="d" data={{ properties: [prop] } as never} onChangeConfig={(config: PropertyConfig) => saved.push(config)} {...calls} />;
  };
  const inMenu = (button: unknown) => draw(menu(button));
  const inCell = (button: unknown) => draw(<Cell prop={column(button)} value={null} rowId="r" databaseId="d" people={{}} related={{}} editable onChange={(v) => saved.push(v)} />);

  type Drawn = Awaited<ReturnType<typeof draw>>;
  /** The settings are drawn over the page, not in the button. */
  const editor = () => doc.page.body.querySelectorAll("[data-button-editor]")[0];
  const inEditor = (label: string) => editor()!.all().find((n) => n.nodeName === "BUTTON" && n.textContent.trim() === label);
  const hint = (page: Drawn) => page.box.querySelectorAll("[data-button-unreadable]").map((n) => n.textContent);
  const runButton = (page: Drawn) => page.find("[data-button-run]")!;

  it("keeps its name and can't be pressed when it can't be read, in a page and in a table", async () => {
    for (const show of [inPage, inCell]) {
      const page = await show(newer);
      expect(runButton(page).textContent).toBe("Later");
      expect(hint(page)).toEqual([t("button.unreadable")]);
      expect(() => press(runButton(page))).toThrow("can't be pressed");
      // Read out with the name, not only shown beside it.
      expect(runButton(page).getAttribute("aria-describedby")).toBe(page.find("[data-button-unreadable]")!.getAttribute("id"));
      await does(() => root!.unmount());
      page.box.textContent = "";
    }
    expect(saved).toEqual([]);
  });

  it("is an ordinary button else", async () => {
    for (const show of [inPage, inCell])
      for (const config of [old, more]) {
        const page = await show(config);
        expect([runButton(page).textContent, hint(page), propsOf(runButton(page)).disabled]).toEqual([config.label, [], false]);
        await does(() => root!.unmount());
        page.box.textContent = "";
      }
  });

  const places = [
    { where: "a page", show: inPage as (config: unknown) => Promise<Drawn>, drawn: block as (config: unknown) => ReactNode, settings: "[data-button-settings]", stored: (button: unknown) => ({ config: button }) },
    { where: "the menu of a column", show: inMenu, drawn: menu, settings: "[data-configure-button]", stored: (button: unknown) => ({ description: "About", button }) },
  ];
  const save = () => does(() => press(inEditor(t("common.save"))));
  const meanwhile = { message: t("button.changedMeanwhile"), options: { danger: true, confirmLabel: t("button.saveAnyway") } };
  it.each(places)("opens no settings and saves nothing in $where before the person has said to go on", async ({ show, settings }) => {
    for (const [config, question] of [[newer, t("button.unreadableEdit")], [more, t("button.moreEdit")]] as const) {
      questions.answer = false;
      questions.asked.length = 0;
      const page = await show(config);
      await page.press(settings);
      expect(questions.asked).toEqual([{ message: question, options: { danger: true, confirmLabel: t("button.editAnyway") } }]);
      expect(editor()).toBeUndefined();
      await does(() => root!.unmount());
      page.box.textContent = "";
    }
    expect(saved).toEqual([]);
  });

  it.each(places)("goes on in $where with what can be read, once the person has said so", async ({ show, settings, stored }) => {
    for (const [config, left] of [[newer, { label: "Later", color: "default", steps: [open], form: null }], [more, { label: "Knows more", color: "default", steps: [open], form: null }]] as const) {
      saved.length = 0;
      const page = await show(config);
      await page.press(settings);
      // Opened and closed again, nothing is saved yet.
      await does(() => press(inEditor(t("common.cancel"))));
      expect(saved).toEqual([]);
      await page.press(settings);
      // It has been asked by now: saving doesn't ask once more.
      questions.asked.length = 0;
      await save();
      expect([saved, questions.asked]).toEqual([[stored(left)], []]);
      await does(() => root!.unmount());
      page.box.textContent = "";
    }
  });

  it.each(places)("asks nothing in $where about one it knows, and stores it to the letter", async ({ show, settings, stored }) => {
    const page = await show(old);
    expect(hint(page)).toEqual([]);
    await page.press(settings);
    await does(() => press(inEditor(t("common.save"))));
    expect([questions.asked, JSON.stringify(saved)]).toEqual([[], JSON.stringify([stored(old)])]);
  });

  it.each(places)("is not written over in $where unasked when it was set up while the settings were open", async ({ show, drawn, settings, stored }) => {
    // Also when they were opened after a question: that one wasn't about what came since.
    for (const [before, left] of [[old, old], [more, { label: "Knows more", color: "default", steps: [open], form: null }]] as const) {
      const page = await show(before);
      await page.press(settings);
      await page.show(drawn(newer));
      questions.asked.length = 0;
      questions.answer = false;
      await save();
      expect([questions.asked, saved, !!editor()]).toEqual([[meanwhile], [], true]);
      questions.answer = true;
      await save();
      expect([questions.asked, saved]).toEqual([[meanwhile, meanwhile], [stored(left)]]);
      await does(() => root!.unmount());
      page.box.textContent = "";
      saved.length = 0;
    }
  });

  it.each(places)("is saved over unasked in $where when this version knows all that changed meanwhile", async ({ show, drawn, settings, stored }) => {
    const page = await show(old);
    await page.press(settings);
    await page.show(drawn({ ...old, label: "Another" }));
    await save();
    expect([questions.asked, saved]).toEqual([[], [stored(old)]]);
  });

  it("is looked up on the server before a column is saved: the page may not have heard of it yet", async () => {
    const page = await inMenu(old);
    await page.press("[data-configure-button]");
    columnThere = column(newer);
    questions.answer = false;
    await save();
    expect([questions.asked, saved]).toEqual([[meanwhile], []]);
    // Pressed twice before the answer is here, it is saved once.
    columnThere = column(old);
    await does(() => {
      const button = inEditor(t("common.save"));
      press(button);
      press(button);
    });
    expect([questions.asked.length, saved]).toEqual([1, [{ description: "About", button: old }]]);
  });

  it("says so below its name in a page, and in a cell keeps a sign of it beside any name", async () => {
    const classes = (node: FakeNode | undefined) => node!.getAttribute("class")!.split(" ");
    const page = await inPage(newer);
    expect(classes(page.find("[data-button-block]"))).toEqual(expect.arrayContaining(["grid", "grid-cols-[minmax(0,max-content)_1fr]"]));
    expect(classes(page.find("[data-button-unreadable]"))).toEqual(expect.arrayContaining(["order-last", "col-span-2"]));
    // A long name is cut short, and not the way to the settings pushed off the page.
    expect([classes(runButton(page)), classes(page.find("[data-button-settings]"))]).toEqual([expect.arrayContaining(["min-w-0", "max-w-full"]), expect.arrayContaining(["shrink-0"])]);
    await does(() => root!.unmount());
    page.box.textContent = "";

    const cell = await inCell(newer);
    const said = cell.find("[data-button-unreadable]")!;
    expect(said.children.map((n) => n.nodeName.toUpperCase())).toEqual(["SVG", "SPAN"]);
    expect(classes(said)).toEqual(expect.arrayContaining(["min-w-3.5", "overflow-hidden"]));
    expect(classes(said.children[0])).toContain("shrink-0");
  });

  it("says so in the menu of a column too", async () => {
    expect(hint(await inMenu(newer))).toEqual([t("button.unreadable")]);
  });

  it("is new without any settings: they open at once, unasked", async () => {
    await inPage(null);
    expect([!!editor(), questions.asked]).toEqual([true, []]);
    await does(() => press(inEditor(t("common.cancel"))));
    expect(saved).toEqual([{ config: emptyButtonConfig() }]);
  });

  it("offers nothing to change where the page can't be edited", async () => {
    const page = await inPage(newer, false);
    expect([page.find("[data-button-settings]"), hint(page)]).toEqual([undefined, [t("button.unreadable")]]);
  });

  it("has its settings only while the page is unlocked, whoever locks it", async () => {
    const shared = editorOf(true);
    const page = await draw(block(old, true, shared));
    const seen = [!!page.find("[data-button-settings]")];
    for (const locked of [true, false, true]) {
      await does(() => shared.setEditable(!locked));
      seen.push(!!page.find("[data-button-settings]"));
    }
    expect(seen).toEqual([true, false, true, false]);
  });
});

describe("the position of a button", () => {
  const old: ButtonConfig = { label: "Go", color: "default", steps: [], form: null };
  async function settings(initial: ButtonConfig, inPage = true) {
    const onSave = vi.fn<(config: ButtonConfig) => void>();
    const page = await draw(
      <ButtonEditor initial={initial} rowDatabaseId={null} pageId="p" defaultLabel="" publicSource={inPage ? { pageId: "p", blockId: "b" } : undefined} onSave={onSave} onClose={() => {}} />,
    );
    const field = () => page.find("[data-button-position]");
    return { field, choose: (value: string) => does(() => propsOf(field()).onChange({ target: { value } })), save: async () => (await page.press(t("common.save")), JSON.stringify(onSave.mock.calls[0]![0])) };
  }

  it("is offered for a button in a page only", async () => {
    const page = await settings(old);
    expect(page.field()!.options.map((o) => [propsOf(o).value, o.textContent])).toEqual([
      ["line", t("button.layout.line")],
      ["inline", t("button.layout.inline")],
      ["tile", t("button.layout.tile")],
    ]);
    expect(propsOf(page.field()).value).toBe("line");
    await does(() => root!.unmount());
    doc.page.body.textContent = "";
    expect((await settings(old, false)).field()).toBeUndefined();
  });

  it("is stored when one was chosen, and leaves no trace when it is the usual one again", async () => {
    const chosen = await settings(old);
    await chosen.choose("tile");
    expect(propsOf(chosen.field()).value).toBe("tile");
    expect(JSON.parse(await chosen.save())).toEqual({ ...old, layout: "tile" });
    await does(() => root!.unmount());
    doc.page.body.textContent = "";

    const back = await settings({ ...old, layout: "inline" });
    expect(propsOf(back.field()).value).toBe("inline");
    await back.choose("line");
    expect(await back.save()).toBe(JSON.stringify(old));
  });

  it("isn't a change once it is back where it was", async () => {
    const page = await settings(old);
    await page.choose("tile");
    await page.choose("line");
    await does(() => void window.dispatchEvent(Object.assign(new Event("keydown", { cancelable: true }), { key: "Escape" })));
    expect(questions.asked).toEqual([]);
  });
});

describe("a field of a button's form that gets another name", () => {
  /** Opens the settings of a button with these fields and a step with this text; gives what is saved in the end. */
  async function edited(labels: string[], text: string, act: (form: { labels: () => string[]; type: (at: number, to: string) => Promise<void>; rename: (at: number, to: string) => Promise<void>; remove: (at: number) => Promise<void>; add: () => Promise<void> }) => Promise<void>) {
    const onSave = vi.fn<(config: ButtonConfig) => void>();
    const fields = labels.map((label, i) => ({ id: `f${i}`, label, type: "text" as const, required: false }));
    const page = await draw(
      <ButtonEditor
        initial={{ label: "Go", color: "default", steps: [{ type: "append_page", pageId: null, content: text }], form: { title: "", fields } }}
        rowDatabaseId={null}
        pageId="p"
        defaultLabel=""
        onSave={onSave}
        onClose={() => {}}
      />,
    );
    const named = (label: string) => page.box.all().filter((n) => n.getAttribute("aria-label") === label);
    const inputs = () => named(t("button.fieldLabel"));
    const type = (at: number, to: string) => does(() => propsOf(inputs()[at]).onChange({ target: { value: to } }));
    await act({
      labels: () => inputs().map((n) => propsOf(n).value as string),
      type,
      rename: async (at, to) => {
        await type(at, to);
        await does(() => propsOf(inputs()[at]).onBlur({}));
      },
      remove: (at) => does(() => press(named(t("button.removeField"))[at])),
      add: () => page.press(t("button.addField")),
    });
    await page.press(t("common.save"));
    const { steps, form } = onSave.mock.calls[0]![0];
    return { text: (steps[0] as { content: string }).content, fields: form!.fields.map((f) => [f.id.replace(/^(?!f\d$).*/, "new"), f.label]) };
  }
  const first = t("button.newField", { number: 1 });
  const second = t("button.newField", { number: 2 });
  const third = t("button.newField", { number: 3 });

  it("takes over no step that was written for another field", async () => {
    const text = `{{form.${second}}}`;
    const saved = await edited([first, second], text, async (form) => {
      await form.remove(0);
      await form.add();
      expect(form.labels()).toEqual([second, first]);
      await form.rename(1, "Guests");
    });
    expect(saved).toEqual({ text, fields: [["f1", second], ["new", "Guests"]] });
  });

  it("starts with a name that no step still uses for a field that was removed", async () => {
    await edited([first, second], `{{form.${first}}}{{form.${second}}}`, async (form) => {
      await form.remove(0);
      await form.add();
      expect(form.labels()).toEqual([second, third]);
    });
  });

  it("leaves the steps to the other of two fields saved with one name", async () => {
    // A button of before may have them: the last one is read.
    const text = "{{form.Who}}";
    expect((await edited(["Who", "Who"], text, (form) => form.rename(0, "Guests"))).text).toBe(text);
  });

  it("follows the last one of two", async () => {
    expect((await edited(["Who", "Who"], "{{form.Who}}", (form) => form.rename(1, "Guests"))).text).toBe("{{form.Guests}}");
  });

  it("is followed late, once its name is free", async () => {
    const saved = await edited(["A", "B"], "{{form.A}}/{{form.B}}", async (form) => {
      await form.rename(0, "B");
      await form.rename(1, "Z");
    });
    expect(saved.text).toBe("{{form.B}}/{{form.Z}}");
  });

  it("is followed on saving, though the field was never left", async () => {
    expect((await edited(["A"], "{{form.A}}", (form) => form.type(0, "Who"))).text).toBe("{{form.Who}}");
  });
});

describe("a button that was pressed", () => {
  const config: ButtonConfig = { label: "Go", color: "default", form: null, steps: [{ type: "append_page", pageId: null, content: "x" }] };
  const go = () => draw(<ButtonAction config={config} label="" source={{ kind: "block", pageId: "p", blockId: "b" }} />);
  const said = () => doc.page.body.querySelectorAll("[data-button-notes]").map((n) => n.textContent);

  it("says what its steps left empty, though all of them ran", async () => {
    ran = { open: null, created: [], notes: ["One.", "Two."] };
    const page = await go();
    await page.press("Go");
    expect(said()).toEqual(["One.Two."]);
    ran = { open: null, created: [] };
    await page.press("Go");
    expect(said()).toEqual([]);
  });

  it("shows on a tile that its steps run without taking room from the name", async () => {
    let finish = () => {};
    ran = new Promise<RunButtonResult>((done) => (finish = () => done({ open: null, created: [] }))) as unknown as RunButtonResult;
    const page = await draw(<ButtonAction config={{ ...config, layout: "tile" }} label="" source={{ kind: "block", pageId: "p", blockId: "b" }} />);
    const button = () => page.find("[data-button-run]")!;
    const sign = () => button().children.filter((n) => n.nodeName.toUpperCase() === "SVG").map((n) => n.getAttribute("class")!.split(" "));
    await page.press("Go");
    expect([sign().length, sign()[0]]).toEqual([1, expect.arrayContaining(["animate-spin", "absolute"])]);
    expect(button().getAttribute("class")!.split(" ")).toContain("relative");
    await does(finish);
    expect([sign().length, sign()[0]]).toEqual([1, expect.arrayContaining(["lucide-check", "absolute"])]);
  });

  it("says it over the page that it opens", async () => {
    ran = { open: "/page/x", created: [], notes: ["One."] };
    const page = await go();
    await page.press("Go");
    expect([said(), questions.told]).toEqual([[], ["One."]]);
  });
});

describe("one's AI runs", () => {
  const run = (id: string, over: Partial<AiOwnRun> = {}) =>
    ({ id, title: id, pageId: null, origin: "chat", status: "done", error: null, calls: 1, maxCalls: 3, effort: "default", cancelRequested: false, createdAt: "2030-01-01T10:00:00.000Z", ...over }) as AiOwnRun;
  const entry = () => focused().children[0]?.children[0]?.textContent;

  it("keep the focus when one is stopped or deleted", async () => {
    ownRuns = [run("first"), run("second", { status: "running" }), run("third")];
    const page = await draw(<AiActivity runs={ownRuns} />);
    await page.press("[data-ai-activity-stop]");
    expect(entry()).toBe("second");
    // Deleted: the next one, which takes its place.
    await does(() => press(page.box.querySelectorAll("[data-ai-activity-delete]")[0]));
    expect(entry()).toBe("second");
    // The last one of the list: the one before it.
    await does(() => press(page.box.querySelectorAll("[data-ai-activity-delete]")[2]));
    expect(entry()).toBe("second");
    await page.press("[data-ai-activity-delete-all]");
    expect(focused().hasAttribute("data-ai-activity")).toBe(true);
  });
});
