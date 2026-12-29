import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyButtonConfig, listText, t, type AiOwnRun, type ButtonConfig, type ButtonStep, type CellValue, type DatabaseProperty, type FileValue, type FormField, type PropertyConfig, type RunButtonResult } from "@whispmind/shared";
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
/** The rows that files are sent to: what was asked, what their cells hold, the files that are refused, and what sending one waits for. */
const rows = { asked: [] as string[], cells: {} as Record<string, FileValue[]>, refused: [] as string[], ready: Promise.resolve() as Promise<void> };
/** Answers for a file, a row, and the database that has a column for files. */
async function rowsAnswer(path: string, init: { method?: string; body?: unknown } = {}): Promise<unknown> {
  const [, kind, at, part, row] = path.split("/");
  if (kind === "pages" && part === "attachments") {
    const { name } = (init.body as FormData).get("file") as File;
    rows.asked.push(`${name} to ${at}`);
    await rows.ready;
    if (rows.refused.includes(name)) throw new Error(`${name} is too large.`);
    return { attachment: { id: `id-${name}`, filename: name } };
  }
  if (kind !== "databases" || !at) return undefined;
  if (part !== "rows") return { database: { id: at, properties: [["p_title", "Name", "title"], ["p_files", "Files", "file"], ["p_note", "Note", "text"]].map(([id, name, type], position) => ({ id, name, type, config: {}, position })) } };
  if (init.method === "PATCH") rows.cells[row!] = (init.body as { values: { p_files: FileValue[] } }).values.p_files;
  return { row: { values: { p_files: rows.cells[row!] ?? null } } };
}
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  apiIfChanged: async () => {
    if (!columnThere) throw new Error("offline");
    return { data: { database: { properties: [columnThere] } }, etag: null, fromOffline: false, nativeGeneration: 1 };
  },
  api: async (path: string, init?: { method?: string; body?: unknown }) => {
    if (path === "/buttons/run") return rows.asked.push(`run ${JSON.stringify((init!.body as { form: unknown }).form)}`), ran;
    if (path.startsWith("/ai/runs")) return { runs: ownRuns, deleted: 1 };
    return (await rowsAnswer(path, init)) ?? { users: [], pages: [], results: [], databases: [] };
  },
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
vi.mock("../src/lib/confirm", () => ({
  askConfirm: async (message: string, options?: unknown) => (questions.asked.push({ message, options }), questions.answer),
  showAlert: async (message: string) => void questions.told.push(message),
}));
/** The files chosen on the device for a cell. */
let onDevice: File[] = [];
vi.mock("../src/editor/upload", async (original) => ({ ...(await original<object>()), pickFiles: async () => onDevice }));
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
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc.page, matchMedia: () => ({ matches: true }), setTimeout, clearTimeout }));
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

const picture = (name: string) => new File(["x"], name, { type: "image/png" });
const question = (more: Partial<FormField> = {}): FormField => ({ id: "q", label: "Photo", type: "file", required: false, ...more });
const adding = (values: Record<string, string>): ButtonStep => ({ type: "add_row", databaseId: "d", values, open: false });

describe("a form that asks for files", () => {
  beforeEach(() => {
    Object.assign(rows, { asked: [], cells: {}, refused: [], ready: Promise.resolve() });
    questions.told.length = 0;
    ran = { open: null, created: [], files: [{ fieldId: "q", rowId: "r1", databaseId: "d", propertyId: "p_files" }] };
  });

  const Where = () => <p data-where>{useLocation().pathname}</p>;
  const at = () => doc.page.body.querySelector("[data-where]")!.textContent;
  const button = (fields: FormField[]) => (
    <>
      <ButtonAction config={{ label: "Receipt", color: "default", steps: [adding({ p_files: "{{form.Photo}}" })], form: { title: "", fields } }} label="" source={{ kind: "block", pageId: "p", blockId: "b" }} />
      <Where />
    </>
  );
  const dialog = () => doc.page.body.querySelectorAll("[role='dialog']")[0];
  const inDialog = (what: string) => dialog()!.querySelectorAll(what);
  const named = (name: string) => inDialog("button").find((n) => n.textContent.trim() === name || n.getAttribute("aria-label") === name);
  /** What holds the questions, and turns all of them off at once. */
  const questionsOf = () => inDialog("fieldset")[0]!;
  const inputs = () => inDialog("input").filter((n) => propsOf(n).type === "file");
  /** Files picked in the list of files, or a photo with the camera. */
  const pick = (files: string[], field = 0) => does(() => propsOf(inputs()[field * 2 + 1]).onChange({ target: { files: files.map(picture), value: "x" } }));
  const picked = () => inDialog("[data-file-picked]").map((n) => n.textContent);
  const submit = () => does(() => propsOf(inDialog("form")[0]).onSubmit({ preventDefault: () => {} }));
  const escape = () => does(() => void window.dispatchEvent(Object.assign(new Event("keydown", { cancelable: true }), { key: "Escape" })));
  async function opened(fields = [question()]) {
    const page = await draw(button(fields));
    await page.press("Receipt");
    return page;
  }

  it("has one way to the camera and one to the files, and says so when more are picked than it takes", async () => {
    await opened([question(), question({ id: "q2", label: "Invoice" })]);
    const [camera, files] = inputs().map(propsOf);
    expect([camera!.capture, camera!.accept, camera!.multiple]).toEqual(["environment", "image/*", undefined]);
    expect([files!.capture, files!.accept, files!.multiple]).toEqual([undefined, undefined, true]);
    // Only where a finger is the pointer.
    expect(named(t("button.fileTake"))!.parentNode!.getAttribute("class")).toBe("hidden pointer-coarse:contents");
    await does(() => propsOf(inputs()[0]).onChange({ target: { files: [picture("photo.jpg")], value: "x" } }));
    await pick(["a", "b"]);
    await pick(["c"], 1);
    expect(picked()).toEqual(["photo.jpg", "a", "b", "c"]);
    // Ten of all questions together.
    await pick(["1", "2", "3", "4", "5", "6", "7"], 1);
    expect(picked()).toEqual(["photo.jpg", "a", "b", "c", "1", "2", "3", "4", "5", "6"]);
    expect(dialog()!.textContent).toContain(t("button.fileMax", { max: 10 }));
    await does(() => press(named(t("button.fileRemove", { name: "a" }))));
    expect([picked().length, dialog()!.textContent.includes(t("button.fileMax", { max: 10 }))]).toEqual([9, false]);
    expect(focused()).toBe(named(t("button.fileChoose")));
  });

  it("isn't sent without the files that it requires", async () => {
    await opened([question({ required: true })]);
    await submit();
    expect(rows.asked).toEqual([]);
    expect(dialog()!.textContent).toContain(t("button.fieldRequired", { name: "Photo" }));
    await pick(["a"]);
    expect(dialog()!.textContent).not.toContain(t("button.fieldRequired", { name: "Photo" }));
    await submit();
    expect(rows.asked).toEqual(['run {"q":["a"]}', "a to r1"]);
  });

  it("puts them in the cell of the new row, beside what it holds, and only then closes and opens the row", async () => {
    rows.cells.r1 = [{ id: "t", name: "template.pdf" }];
    ran = { ...ran, open: "/page/r1" };
    let store = () => {};
    rows.ready = new Promise((done) => (store = done));
    await opened();
    await pick(["a", "b"]);
    await submit();
    // On its way: it says so, and stays whatever is pressed.
    expect(inDialog("[data-form-sending]").map((n) => n.textContent)).toEqual([t("button.fileSending", { done: 1, count: 2 })]);
    expect([named(t("button.submit")), named(t("common.cancel")), questionsOf()].map((n) => n!.isOff)).toEqual([true, true, true]);
    await escape();
    await does(() => {
      const backdrop = { clientWidth: 800 };
      propsOf(dialog()!.parentNode!).onMouseDown({ target: backdrop, currentTarget: backdrop, clientX: 10, preventDefault: () => {} });
    });
    expect([!!dialog(), at()]).toEqual([true, "/"]);
    await does(store);
    expect(rows.asked).toEqual(['run {"q":["a","b"]}', "a to r1", "b to r1"]);
    expect(rows.cells.r1.map(({ name }) => name)).toEqual(["template.pdf", "a", "b"]);
    expect([dialog(), at(), questions.told]).toEqual([undefined, "/page/r1", []]);
  });

  it("names those that weren't sent, and sends them alone, without the button running again", async () => {
    rows.refused = ["b"];
    ran = { ...ran, open: "/page/r1" };
    await opened();
    await pick(["a", "b", "c"]);
    await submit();
    expect(rows.cells.r1!.map(({ name }) => name)).toEqual(["a", "c"]);
    const said = inDialog("[data-form-not-sent]")[0]!.textContent;
    for (const text of [t("button.fileNotSent", { names: "b" }), "b is too large.", t("button.fileAddInRow")]) expect(said).toContain(text);
    // The steps are done: what they were given can't be changed any more.
    expect([questionsOf().isOff, named(t("button.submit")), at()]).toEqual([true, undefined, "/"]);
    rows.asked.length = 0;
    await submit();
    expect(rows.asked).toEqual(["b to r1"]);
    rows.refused = [];
    await submit();
    expect(rows.asked).toEqual(["b to r1", "b to r1"]);
    expect(rows.cells.r1!.map(({ name }) => name)).toEqual(["a", "c", "b"]);
    expect([dialog(), at()]).toEqual([undefined, "/page/r1"]);
  });

  it("can be closed once some weren't sent, and does what is left of the steps", async () => {
    rows.refused = ["a"];
    ran = { ...ran, notes: ["One."] };
    const page = await opened();
    await pick(["a"]);
    await submit();
    expect(doc.page.body.querySelectorAll("[data-button-notes]")).toEqual([]);
    await does(() => press(named(t("common.close"))));
    expect([dialog(), doc.page.body.querySelectorAll("[data-button-notes]").map((n) => n.textContent)]).toEqual([undefined, ["One."]]);
    // Opened again, it is a new form.
    await page.press("Receipt");
    expect([picked(), !!named(t("button.submit"))]).toEqual([[], true]);
  });

  it.each([
    ["its row left the view", (page: Awaited<ReturnType<typeof draw>>) => page.show(<Where />)],
    ["the form was closed while the steps ran", () => escape()],
  ])("goes on when %s, and tells of a file that wasn't sent in a message", async (_why, leave) => {
    let answer = () => {};
    const { files } = ran;
    ran = new Promise<RunButtonResult>((done) => (answer = () => done({ open: "/page/r1", created: [], files }))) as unknown as RunButtonResult;
    rows.refused = ["b"];
    const page = await opened();
    await pick(["a", "b"]);
    await submit();
    await leave(page);
    expect(dialog()).toBeUndefined();
    await does(answer);
    expect(rows.cells.r1!.map(({ name }) => name)).toEqual(["a"]);
    expect(questions.told).toEqual([`${t("button.fileNotSent", { names: "b" })}\n${t("button.fileAddInRow")}`]);
    expect(at()).toBe("/page/r1");
  });

  it("tells of those files in a message when the button goes while the form names them, and does what is left of the steps", async () => {
    rows.refused = ["b"];
    ran = { ...ran, open: "/page/r1", notes: ["One."] };
    const page = await opened();
    await pick(["a", "b"]);
    await submit();
    expect([inDialog("[data-form-not-sent]").length, questions.told, at()]).toEqual([1, [], "/"]);
    await page.show(<Where />);
    expect(questions.told).toEqual([`${t("button.fileNotSent", { names: "b" })}\n${t("button.fileAddInRow")}`, "One."]);
    expect(at()).toBe("/page/r1");
  });

  it("stays with the files that are left while the steps have taken its row out of the view, which is read anew after it", async () => {
    let inView = true;
    const View = () => (useQuery({ queryKey: ["view"], queryFn: async () => inView }).data ? button([question()]) : <Where />);
    rows.refused = ["a"];
    const page = await draw(<View />);
    await page.press("Receipt");
    await pick(["a"]);
    inView = false;
    await submit();
    expect(inDialog("[data-form-not-sent]")).toHaveLength(1);
    rows.refused = [];
    await submit();
    expect([rows.cells.r1!.map(({ name }) => name), dialog(), page.find("Receipt"), questions.told]).toEqual([["a"], undefined, undefined, []]);
  });

  it("says nothing more once it was closed without them, though its row leaves the view then", async () => {
    let inView = true;
    const View = () => (useQuery({ queryKey: ["view"], queryFn: async () => inView }).data ? button([question()]) : <Where />);
    rows.refused = ["a"];
    ran = { ...ran, open: "/page/r1" };
    const page = await draw(<View />);
    await page.press("Receipt");
    await pick(["a"]);
    inView = false;
    await submit();
    await does(() => press(named(t("common.close"))));
    await settled(200);
    expect([dialog(), page.find("Receipt"), questions.told, at()]).toEqual([undefined, undefined, [], "/page/r1"]);
  });

  it("names the files of a question that was taken away before it was sent: they have no place any more", async () => {
    delete ran.files;
    await opened();
    await pick(["a", "b"]);
    await submit();
    expect(rows.asked).toHaveLength(1);
    expect([dialog(), questions.told]).toEqual([undefined, [`${t("button.fileNotSent", { names: listText(["a", "b"]) })}\n${t("button.fileAddInRow")}`]]);
  });

  it("asks before it opens an outside address when the press was too long ago for the browser", async () => {
    const windows: string[] = [];
    Object.assign(window, { open: (url: string) => void windows.push(url) });
    const activation = { isActive: true };
    vi.stubGlobal("navigator", { userActivation: activation, onLine: true });
    ran = { ...ran, open: "https://example.com/done" };
    const page = await opened();
    await pick(["a"]);
    await submit();
    expect([windows, questions.asked]).toEqual([["https://example.com/done"], []]);
    activation.isActive = false;
    await page.press("Receipt");
    await pick(["b"]);
    await submit();
    expect(questions.asked.map(({ message }) => message)).toEqual([t("markdown.openExternal", { url: "https://example.com/done" })]);
    expect(windows).toHaveLength(2);
  });

  it("goes to every row that a step added for it", async () => {
    ran = { ...ran, files: ["r1", "r2"].map((rowId) => ({ ...ran.files![0]!, rowId })) };
    await opened();
    await pick(["a"]);
    await submit();
    expect([rows.asked.slice(1), Object.keys(rows.cells), dialog()]).toEqual([["a to r1", "a to r2"], ["r1", "r2"], undefined]);
  });
});

describe("the settings of a button that asks for files", () => {
  async function settings(config: Partial<ButtonConfig>) {
    questions.told.length = 0;
    const onSave = vi.fn<(config: ButtonConfig) => void>();
    const page = await draw(
      <ButtonEditor
        initial={{ label: "Go", color: "default", steps: [], form: null, ...config }}
        rowDatabaseId="d"
        pageId="p"
        defaultLabel=""
        publicSource={{ pageId: "p", blockId: "b" }}
        onSave={onSave}
        onClose={() => {}}
      />,
    );
    const selects = () => page.box.querySelectorAll("[data-files-from]");
    const save = async () => (await page.press(t("common.save")), { saved: onSave.mock.calls.map(([saved]) => saved.steps), told: [...questions.told] });
    const put = async () => (await does(() => root!.unmount()), void (page.box.textContent = ""));
    return { ...page, selects, save, put };
  }
  const form = (...fields: FormField[]) => ({ title: "", fields });
  const options = (select: FakeNode) => select.options.map((o) => [propsOf(o).value, o.textContent]);

  it("have a column for files take those of a question, in a step that adds a row", async () => {
    const page = await settings({ form: form(question(), question({ id: "n", label: "Note", type: "text" })), steps: [adding({}), { type: "update_row", values: {} }] });
    expect(page.selects()).toHaveLength(1);
    expect(options(page.selects()[0]!)).toEqual([["", "—"], ["{{form.Photo}}", "Photo"]]);
    expect(await page.save()).toEqual({ saved: [], told: [t("button.unfinishedFile", { number: 1 })] });
    await does(() => propsOf(page.selects()[0]).onChange({ target: { value: "{{form.Photo}}" } }));
    expect((await page.save()).saved).toEqual([[adding({ p_files: "{{form.Photo}}" }), { type: "update_row", values: {} }]]);
    // Visitors of its public form aren't asked.
    expect(page.box.querySelectorAll("[data-public-form-files]").map((n) => n.textContent)).toEqual([t("button.publicNoFiles")]);
  });

  it("follow the question to its new name", async () => {
    const page = await settings({ form: form(question()), steps: [adding({ p_files: "{{ form.photo }}" })] });
    expect(propsOf(page.selects()[0]).value).toBe("{{form.Photo}}");
    const label = () => page.box.all().find((n) => n.getAttribute("aria-label") === t("button.fieldLabel"));
    await does(() => propsOf(label()).onChange({ target: { value: "Picture" } }));
    // While it is typed, the step still has the old one, and shows it.
    expect(options(page.selects()[0]!)).toContainEqual(["{{ form.photo }}", "photo"]);
    await does(() => propsOf(label()).onBlur());
    expect(propsOf(page.selects()[0]).value).toBe("{{form.Picture}}");
    expect((await page.save()).saved).toEqual([[adding({ p_files: "{{form.Picture}}" })]]);
  });

  it("show no column for files without such a question, unless a step has something in it", async () => {
    const without = await settings({ form: form(question({ type: "text" })), steps: [adding({})] });
    expect([without.selects().length, without.box.querySelectorAll("[data-public-form-files]").length]).toEqual([0, 0]);
    expect((await without.save()).told).toEqual([]);
    await without.put();
    const left = await settings({ steps: [adding({ p_files: "{{form.Photo}}" })] });
    expect(options(left.selects()[0]!)).toEqual([["", "—"], ["{{form.Photo}}", "Photo"]]);
    await does(() => propsOf(left.selects()[0]).onChange({ target: { value: "" } }));
    expect((await left.save()).saved).toEqual([[adding({})]]);
  });

  it("aren't finished while a question for files is in a text, in no step, or called as another one", async () => {
    const wrong: [FormField[], ButtonStep[], number][] = [
      [[question()], [adding({ p_files: "Photo: {{form.Photo}}" })], 1],
      [[question()], [{ type: "update_row", values: { p_files: "{{form.Photo}}" } }], 1],
      [[question(), question({ id: "q2", label: "Invoice" })], [adding({ p_files: "{{form.Photo}}" })], 2],
      // The steps mean the last one of two with one name.
      [[question(), question({ id: "q2" })], [adding({ p_files: "{{form.Photo}}" })], 1],
    ];
    for (const [fields, steps, number] of wrong) {
      const page = await settings({ form: form(...fields), steps });
      expect(await page.save(), JSON.stringify(steps)).toEqual({ saved: [], told: [t("button.unfinishedFile", { number })] });
      await page.put();
    }
  });
});

describe("several files picked for a cell", () => {
  it("are all kept but the one that fails, beside what the cell holds by then, and that one is named", async () => {
    Object.assign(rows, { asked: [], cells: { r1: [{ id: "x", name: "old" }, { id: "y", name: "added meanwhile" }] }, refused: ["c"] });
    questions.told.length = 0;
    onDevice = ["a", "b", "c", "d", "e"].map(picture);
    const saved: CellValue[] = [];
    const prop = { id: "p_files", name: "Files", type: "file", config: {}, position: 1 } as DatabaseProperty;
    const page = await draw(<Cell prop={prop} value={[{ id: "x", name: "old" }]} rowId="r1" databaseId="d" people={{}} related={{}} editable onChange={(v) => saved.push(v)} />);
    await does(() => press(page.box.all().find((n) => propsOf(n).onClick)));
    await does(() => press(doc.page.body.all().find((n) => n.nodeName === "BUTTON" && n.textContent.trim() === t("cell.addFile"))));
    expect(rows.asked).toEqual(["a to r1", "b to r1", "c to r1", "d to r1", "e to r1"]);
    expect(saved.map((value) => (value as FileValue[]).map(({ name }) => name))).toEqual([["old", "added meanwhile", "a", "b", "d", "e"]]);
    expect(questions.told).toEqual([t("cell.fileNotAdded", { name: "c", reason: "c is too large." })]);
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
