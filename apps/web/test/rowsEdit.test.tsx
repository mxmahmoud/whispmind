import { act, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { editedCell, sameCell, setLocaleResolver, t, type CellValue, type DatabaseData, type DatabaseRow, type EditRowsInput, type RowsEdited } from "@whispmind/shared";
import { FakeDocument, FakeNode, press, propsOf } from "./fakeDom";
import { settled } from "./settled";

// "Edit" for the rows ticked in a table: a column, a value, a question, and the way back. Drawn for real over a server that does it.
// And a template for them, which is asked about first when there are several.

const { server, asked } = vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return {
    server: { data: null as unknown, sent: [] as unknown[], templated: [] as unknown[], skips: 0, online: true, mobile: false, refuses: null as null | (() => Error) },
    asked: { questions: [] as { message: string; confirmLabel?: string }[], alerts: [] as string[], answer: true as boolean | Promise<boolean> },
  };
});
vi.mock("../src/lib/mobile", async (original) => ({ ...(await original<object>()), useIsMobile: () => server.mobile }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
vi.mock("../src/lib/confirm", async (original) => ({
  ...(await original<object>()),
  askConfirm: async (message: string, options: { confirmLabel?: string } = {}) => {
    asked.questions.push({ message, confirmLabel: options.confirmLabel });
    return asked.answer;
  },
  showAlert: async (message: string) => void asked.alerts.push(message),
}));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  isOnline: () => server.online,
  useOnline: () => server.online,
  api: async (path: string, init: { body?: EditRowsInput } = {}) => {
    if (path === "/users") return { users: [{ id: "u1", name: "Alex" }, { id: "u2", name: "Kim" }] };
    if (path.endsWith("/rows/apply-template")) {
      if (server.refuses) throw server.refuses();
      server.templated.push(init.body);
      return { applied: 1, skipped: server.skips };
    }
    if (!path.endsWith("/rows/update")) return { pages: [] };
    if (server.refuses) throw server.refuses();
    const body = JSON.parse(JSON.stringify(init.body)) as EditRowsInput;
    server.sent.push(body);
    const data = server.data as DatabaseData;
    const answer: RowsEdited = { changed: 0, stayed: 0, cells: [] };
    const ids = "ids" in body ? body.ids : body.back.map((row) => row.rowId);
    data.rows = data.rows.map((row) => {
      if (!ids.includes(row.id)) return row;
      const before = row.values[body.propertyId] ?? null;
      const was = "back" in body ? body.back.find(({ rowId }) => rowId === row.id)! : null;
      const after = "ids" in body ? editedCell(before, body.value as CellValue, body.mode ?? "set") : sameCell(before, was!.after) ? (was!.before as CellValue) : before;
      if (!sameCell(before, after)) answer.changed++;
      else if (was && !sameCell(was.before, was.after)) answer.stayed++;
      answer.cells.push({ rowId: row.id, before, after });
      return { ...row, values: { ...row.values, [body.propertyId]: after } };
    });
    return answer;
  },
  apiIfChanged: async () => ({ data: { database: structuredClone(server.data) }, etag: null, fromOffline: false, nativeGeneration: 1 }),
}));
vi.mock("../src/database/Popover", async (original) => ({
  ...(await original<object>()),
  Popover: ({ children }: { children: ReactNode }) => createPortal(<div className="nt-pop">{children}</div>, document.body),
}));

import { DatabaseTable } from "../src/database/DatabaseTable";
import { ApiError } from "../src/lib/api";
import { notePress } from "../src/lib/mobile";
import { forgetPlaces } from "../src/lib/scrollMemory";

const choices = (...names: string[]) => ({ options: names.map((name) => ({ id: name.toLowerCase(), name, color: "gray" })) });
const properties = [
  { id: "p_title", name: "Name", type: "title", config: {}, position: 0 },
  { id: "p_shop", name: "Shop", type: "select", config: choices("Market", "Baker"), position: 1 },
  { id: "p_tags", name: "Tags", type: "multi_select", config: choices("Cold", "Heavy"), position: 2 },
  { id: "p_price", name: "Price", type: "number", config: {}, position: 3 },
  { id: "p_bought", name: "Bought", type: "checkbox", config: {}, position: 4 },
  { id: "p_who", name: "Who", type: "person", config: {}, position: 5 },
  { id: "p_photo", name: "Photo", type: "file", config: {}, position: 6 },
  { id: "p_due", name: "Due", type: "date", config: {}, position: 6 },
  { id: "p_made", name: "Made", type: "created_time", config: {}, position: 7 },
  { id: "p_up", name: "Parent", type: "relation", config: { databaseId: "db1", role: "parent", twinPropertyId: "p_down" }, position: 8 },
  { id: "p_down", name: "Sub-items", type: "relation", config: { databaseId: "db1", role: "children", twinPropertyId: "p_up" }, position: 9 },
];
const row = (id: string, values: DatabaseRow["values"] = {}) =>
  ({ id, title: id, icon: null, cover: null, coverPosition: 50, values, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", createdBy: "u2" }) as DatabaseRow;

let page: FakeDocument;
let root: { render: (node: ReactNode) => void; unmount: () => void };

async function draw(rows = [row("Milk", { p_tags: ["cold"], p_shop: "market" }), row("Bread"), row("Tea", { p_price: 3 })], config: object = {}, more: object = {}) {
  const view = { id: "v1", name: "All", type: "table", config, position: 0 };
  server.data = { id: "db1", title: "List", icon: null, role: "editor", locked: false, properties, views: [view], rows, people: {}, related: {}, rollupTargets: {}, templates: [], defaultTemplateId: null, ...more };
  const { createRoot } = await import("react-dom/client");
  root = createRoot(page.body.appendChild(page.createElement("div")) as unknown as Element) as typeof root;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, networkMode: "always" }, mutations: { networkMode: "always" } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <DatabaseTable id="db1" />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  await settled();
}

const all = (selector: string) => page.body.querySelectorAll(selector);
const one = (selector: string) => all(selector)[0];
const labelled = (label: string) => page.body.all().filter((n) => n.getAttribute("aria-label") === label);
const click = async (node: FakeNode | undefined) => {
  await act(async () => press(node));
  await settled();
};
const tick = (...ids: string[]) => act(() => ids.forEach((id) => propsOf(labelled(t("table.selectRow")).find((n) => n.closest("[data-row-id]")!.getAttribute("data-row-id") === id)).onChange()));
const openEdit = async (column?: string) => {
  await click(one("[data-rows-edit-open]"));
  if (column) await click(all("[data-rows-edit-column]").find((n) => n.getAttribute("data-rows-edit-column") === column));
};
const option = (name: string) => one("[data-rows-edit]")!.querySelectorAll("[role='option']").find((n) => n.textContent.includes(name));
const apply = () => one("[data-rows-apply]");
const line = () => one("[data-rows-edited]")?.querySelector("[role='status']")?.textContent;
const values = (column: string) => (server.data as DatabaseData).rows.map((r) => r.values[column] ?? null);

beforeEach(() => {
  setLocaleResolver(() => "en");
  notePress({ type: "pointerdown", pointerType: "mouse" });
  forgetPlaces();
  Object.assign(server, { sent: [], templated: [], skips: 0, online: true, mobile: false, refuses: null });
  Object.assign(asked, { questions: [], alerts: [], answer: true });
  page = new FakeDocument();
  Object.assign(FakeNode.prototype, { getBoundingClientRect: () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }), getAnimations: () => [] });
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: page, innerWidth: 1200, innerHeight: 800, matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) }));
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => setTimeout(fn, 0));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root.unmount());
  for (const added of ["getBoundingClientRect", "getAnimations"]) delete (FakeNode.prototype as unknown as Record<string, unknown>)[added];
  vi.unstubAllGlobals();
});

describe("editing the rows ticked in a table", () => {
  it("offers the columns that can hold the same in several rows", async () => {
    await draw();
    expect(one("[data-rows-edit-open]")).toBeUndefined();
    tick("Milk", "Bread");
    await openEdit();
    expect(all("[data-rows-edit-column]").map((n) => n.textContent)).toEqual(["Shop", "Tags", "Price", "Bought", "Who", "Due", "Parent"]);
  });

  it("asks first, says how many rows change, and gives them back what they held", async () => {
    await draw();
    tick("Milk", "Bread", "Tea");
    await openEdit("p_shop");
    expect(propsOf(apply()).disabled).toBe(true);
    await click(option("Market"));
    // The milk is from there already.
    expect(apply()!.textContent).toBe("Change 2 rows");
    asked.answer = false;
    await click(apply());
    expect(asked.questions).toEqual([
      { message: "Change “Shop” in 2 rows?\n1 selected row stays as it is: nothing would change there.\nYou can undo this right afterwards.", confirmLabel: "Change 2 rows" },
    ]);
    expect(server.sent).toEqual([]);
    asked.answer = true;
    await click(apply());
    expect(server.sent).toEqual([{ ids: ["Milk", "Bread", "Tea"], propertyId: "p_shop", value: "market", mode: "set" }]);
    expect(one("[data-rows-edit]")).toBeUndefined();
    expect(line()).toBe("“Shop” changed in 2 rows.");
    expect(all("[data-row-id]").map((n) => n.textContent.includes("Market"))).toEqual([true, true, true]);
    // Somebody buys the bread elsewhere meanwhile.
    (server.data as DatabaseData).rows[1]!.values.p_shop = "baker";
    await click(one("[data-rows-undo]"));
    expect(server.sent[1]).toMatchObject({ propertyId: "p_shop", type: "select", back: [{ rowId: "Milk" }, { rowId: "Bread" }, { rowId: "Tea" }] });
    expect(values("p_shop")).toEqual(["market", "baker", null]);
    expect(line()).toBe("Undone in 1 row. 1 row stays as it is: it was changed since, or you can no longer change it.");
    expect(one("[data-rows-undo]")).toBeUndefined();
    await click(labelled(t("common.close")).find((n) => n.closest("[data-rows-edited]")));
    expect(line()).toBeUndefined();
  });

  it("adds to a list, takes out of it or replaces it, and empties it", async () => {
    await draw();
    tick("Milk", "Bread");
    const mode = (name: string) => click(all("[data-rows-edit-mode]").find((n) => n.getAttribute("data-rows-edit-mode") === name));
    await openEdit("p_tags");
    await click(option("Cold"));
    expect(apply()!.textContent).toBe("Change 1 row");
    await mode("remove");
    expect(apply()!.textContent).toBe("Change 1 row");
    await mode("set");
    await click(option("Heavy"));
    expect(apply()!.textContent).toBe("Change 2 rows");
    await mode("remove");
    await click(option("Cold"));
    // Only "Heavy" is picked, which neither has.
    expect(one("[data-rows-edit]")!.textContent).toContain("Nothing would change in the selected rows.");
    expect(propsOf(apply()).disabled).toBe(true);
    await mode("add");
    await click(apply());
    expect(server.sent).toEqual([{ ids: ["Milk", "Bread"], propertyId: "p_tags", value: ["heavy"], mode: "add" }]);
    expect(values("p_tags")).toEqual([["cold", "heavy"], ["heavy"], null]);
    await openEdit("p_tags");
    await click(one("[data-rows-clear]"));
    expect(asked.questions.at(-1)).toMatchObject({ message: "Empty “Tags” in 2 rows?\nYou can undo this right afterwards.", confirmLabel: "Empty the cells" });
    expect(values("p_tags")).toEqual([null, null, null]);
  });

  it("leads the keyboard to Undo, and back to where the panel was opened", async () => {
    await draw();
    tick("Milk", "Bread");
    const change = async (name: string) => {
      await openEdit("p_shop");
      await click(option(name));
      act(() => apply()!.focus());
      await click(apply());
    };
    notePress({ type: "keydown" });
    await change("Baker");
    expect(page.activeElement).toBe(one("[data-rows-undo]"));
    // The Enter that answered the question, still held down, takes nothing back.
    const held = { key: "Enter", repeat: true, preventDefault: vi.fn() };
    propsOf(one("[data-rows-undo]")).onKeyDown(held);
    expect(held.preventDefault).toHaveBeenCalled();
    await click(one("[data-rows-undo]"));
    expect(line()).toBe("Undone in 2 rows.");
    expect(page.activeElement).toBe(one("[data-rows-edit-open]"));
    const close = labelled(t("common.close")).find((n) => n.closest("[data-rows-edited]"))!;
    close.focus();
    await click(close);
    expect(page.activeElement).toBe(one("[data-rows-edit-open]"));
    // Not to a button that the next Space, meant to scroll on, would press.
    notePress({ type: "pointerdown", pointerType: "mouse" });
    await change("Baker");
    expect(line()).toBe("“Shop” changed in 2 rows.");
    expect(page.activeElement).toBe(page.body);
  });

  it("empties the cells of a date in one place only", async () => {
    await draw();
    tick("Milk", "Bread");
    await openEdit("p_due");
    // On a touch screen each part of the panel is as high as a finger is wide.
    const low = one("[data-rows-edit]")!.all().filter((n) => ["INPUT", "BUTTON"].includes(n.nodeName) && !/(^| )touch:(min-)?h-11( |$)/.test(n.getAttribute("class") ?? ""));
    expect(low.map((n) => n.textContent || n.getAttribute("aria-label"))).toEqual([]);
    expect(one("[data-rows-clear]")!.textContent).toBe("Empty the cells");
    expect(one("[data-rows-edit]")!.querySelectorAll("button").map((n) => n.textContent)).not.toContain(t("cell.clearDate"));
  });

  it("takes numbers, boxes and people", async () => {
    await draw();
    tick("Milk", "Tea");
    await openEdit("p_price");
    const field = () => labelled("Price").find((n) => n.nodeName === "INPUT")!;
    const type = (value: string) => act(() => propsOf(field()).onChange({ target: { value } }));
    type("two");
    expect(propsOf(apply()).disabled).toBe(true);
    expect(one("[data-rows-edit]")!.textContent).toContain(t("cell.invalidNumber"));
    type("3");
    expect(apply()!.textContent).toBe("Change 1 row");
    await act(async () => propsOf(field()).onKeyDown({ key: "Enter", nativeEvent: { isComposing: false, keyCode: 13 }, preventDefault: () => {} }));
    await settled();
    expect(values("p_price")).toEqual([3, null, 3]);
    await openEdit("p_bought");
    expect(one("[data-rows-clear]")).toBeUndefined();
    await act(async () => propsOf(one("[data-rows-edit]")!.querySelectorAll("input")[0]).onChange());
    await click(apply());
    expect(values("p_bought")).toEqual([true, null, true]);
    await openEdit("p_who");
    await click(option("Kim"));
    await click(apply());
    expect(values("p_who")).toEqual([["u2"], null, ["u2"]]);
  });

  it("leaves out rows that went out of the view while it asked", async () => {
    await draw();
    tick("Milk", "Bread");
    await openEdit("p_bought");
    await act(async () => propsOf(one("[data-rows-edit]")!.querySelectorAll("input")[0]).onChange());
    let confirm = (_: boolean) => {};
    asked.answer = new Promise((resolve) => (confirm = resolve));
    await click(apply());
    tick("Milk");
    confirm(true);
    await settled();
    expect(server.sent).toMatchObject([{ ids: ["Bread"] }]);
  });

  it("says why nothing was changed, and keeps the way back of the change before", async () => {
    await draw();
    tick("Milk", "Bread");
    const buy = async () => {
      await openEdit("p_bought");
      await act(async () => propsOf(one("[data-rows-edit]")!.querySelectorAll("input")[0]).onChange());
      await click(apply());
    };
    await buy();
    tick("Tea");
    server.refuses = () => new ApiError(404, "not_found", "Not found.");
    await buy();
    expect(asked.alerts).toEqual([t("selection.rowsGone")]);
    expect(line()).toBe("“Bought” changed in 2 rows.");
    expect(one("[data-rows-undo]")).toBeDefined();
  });

  it("is in the menu of several rows, and not without a connection", async () => {
    await draw();
    tick("Milk", "Bread");
    const menu = async () => {
      await click(labelled(t("rowMenu.label"))[0]);
      const items = all("[data-row-menu]")[0]!.querySelectorAll("[role='menuitem']");
      return items.find((n) => n.textContent.startsWith(t("selection.edit")));
    };
    await click(await menu());
    expect(all("[data-rows-edit-column]").length).toBeGreaterThan(0);
    server.online = false;
    tick("Tea");
    expect(propsOf(one("[data-rows-edit-open]")).disabled).toBe(true);
    expect(await menu()).toBeUndefined();
  });

  it("is in the bar above the cards on a phone, with the line of what was done", async () => {
    server.mobile = true;
    await draw();
    for (const i of [0, 1]) act(() => propsOf(all("[data-card-select]")[i]).onChange());
    const bar = one("[data-card-selection]")!;
    expect(bar.querySelector("[data-rows-edit-open]")!.textContent.trim()).toBe(t("selection.edit"));
    await openEdit("p_shop");
    await click(option("Baker"));
    await click(apply());
    expect(line()).toBe("“Shop” changed in 2 rows.");
    // Also when none is ticked any more.
    await click(labelled(t("common.cancel"))[0]);
    expect(one("[data-card-selection]")).toBeUndefined();
    await click(one("[data-rows-undo]"));
    expect(values("p_shop")).toEqual(["market", null, null]);
  });
});

describe("a template for the rows ticked in a table", () => {
  const TEMPLATES = { templates: [{ id: "t1", title: "Plain", icon: null }, { id: "t2", title: "Weekly", icon: "W" }], defaultTemplateId: "t2" };
  const offered = () => one("[data-apply-template]")?.querySelectorAll("button") ?? [];
  const choose = (name: string) => click(offered().find((n) => n.textContent.endsWith(name)));
  const ticked = () => labelled(t("table.selectRow")).filter((n) => propsOf(n).checked).length;
  const fromMenu = async (id: string) => {
    await click(labelled(t("rowMenu.label")).find((n) => n.closest("[data-row-id]")!.getAttribute("data-row-id") === id));
    await click(one("[data-row-menu]")!.querySelectorAll("[role='menuitem']").find((n) => n.textContent.startsWith(t("template.apply"))));
  };

  it("is asked about first, the one for new rows on top, and says how many stayed as they were", async () => {
    await draw(undefined, {}, TEMPLATES);
    expect(one("[data-rows-template-open]")).toBeUndefined();
    tick("Milk", "Bread");
    await click(one("[data-rows-template-open]"));
    expect(offered().map((n) => n.textContent)).toEqual(["WWeekly", "📄Plain"]);
    asked.answer = false;
    await choose("Weekly");
    expect(asked.questions.map(({ message }) => message)).toEqual([t("template.confirmApply", { name: "Weekly", count: 2 })]);
    expect([server.templated, ticked()]).toEqual([[], 2]);
    Object.assign(asked, { answer: true });
    server.skips = 1;
    await choose("Weekly");
    expect(server.templated).toEqual([{ templateId: "t2", rowIds: ["Milk", "Bread"] }]);
    expect(asked.alerts).toEqual([t("template.skippedRows", { count: 1 })]);
    // Once more would add it once more: they are let go.
    expect([one("[data-apply-template]"), ticked()]).toEqual([undefined, 0]);
  });

  it("is in the menu of a row, without a question for that one alone", async () => {
    await draw(undefined, {}, TEMPLATES);
    tick("Milk");
    await fromMenu("Bread");
    await choose("Plain");
    expect([asked.questions, server.templated]).toEqual([[], [{ templateId: "t1", rowIds: ["Bread"] }]]);
    // Of several ticked ones it is for all of them.
    tick("Milk", "Bread");
    await fromMenu("Bread");
    await choose("Plain");
    expect([asked.questions.length, server.templated[1]]).toEqual([1, { templateId: "t1", rowIds: ["Milk", "Bread"] }]);
  });

  it("says why when it can't be done, and keeps them ticked", async () => {
    await draw(undefined, {}, TEMPLATES);
    tick("Milk");
    await click(one("[data-rows-template-open]"));
    server.refuses = () => new ApiError(403, "cannot_apply_template", "It is locked.");
    await choose("Weekly");
    expect([asked.alerts, ticked()]).toEqual([["It is locked."], 1]);
  });

  it("is for a hundred rows at most, and not without a connection or a template", async () => {
    await draw(Array.from({ length: 101 }, (_, i) => row(`r${i}`)), {}, TEMPLATES);
    act(() => propsOf(labelled(t("table.selectAll"))[0]).onChange());
    await click(one("[data-rows-template-open]"));
    expect(one("[data-apply-template]")!.textContent).toBe(t("selection.tooMany", { max: "100" }));
    await act(async () => root.unmount());
    server.online = false;
    await draw(undefined, {}, TEMPLATES);
    tick("Milk");
    expect(propsOf(one("[data-rows-template-open]")).disabled).toBe(true);
    await act(async () => root.unmount());
    server.online = true;
    await draw();
    tick("Milk");
    expect([one("[data-rows-edit-open]") !== undefined, one("[data-rows-template-open]")]).toEqual([true, undefined]);
  });

  it("is in the bar above the cards on a phone", async () => {
    server.mobile = true;
    await draw(undefined, {}, TEMPLATES);
    act(() => propsOf(all("[data-card-select]")[0]).onChange());
    await click(one("[data-card-selection]")!.querySelector("[data-rows-template-open]") ?? undefined);
    await choose("Weekly");
    expect(server.templated).toEqual([{ templateId: "t2", rowIds: ["Milk"] }]);
  });
});
