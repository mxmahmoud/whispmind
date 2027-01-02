import { getSchema, type Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@whispmind/shared";

// A database block that becomes a simple table: what is asked, sent and put in its place, also when the page changes meanwhile.

vi.hoisted(() => {
  // The editor's parts read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: (key: string) => (key.startsWith("whispmind-view-db1") ? `picked:${key.slice("whispmind-view-".length)}` : null), setItem: () => {}, removeItem: () => {} };
});
const { server } = vi.hoisted(() => ({
  server: { own: true, others: false, calls: [] as unknown[][], questions: [] as [string, unknown][], alerts: [] as string[], answer: (): boolean => true, refuses: "", changed: [] as string[][] },
}));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string, init: { method?: string; body?: unknown } = {}) => {
    const url = new URL(path, "http://app");
    const method = init.method ?? "GET";
    server.calls.push(method === "GET" ? [method, url.pathname, Object.fromEntries(url.searchParams)] : [method, url.pathname, ...(init.body ? [init.body] : [])]);
    if (method === server.refuses) throw new Error("Refused.");
    return { title: "Rooms", own: server.own, others: server.others, cells: [["Name", "Note"], ["Attic", "Quiet\nUnder the roof"], ["Hall", ""], ...(method === "POST" ? server.changed : [])] };
  },
}));
vi.mock("../src/lib/confirm", async (original) => ({
  ...(await original<object>()),
  askConfirm: async (message: string, options: unknown) => (server.questions.push([message, options]), server.answer()),
  showAlert: async (message: string) => void server.alerts.push(message),
}));

import { baseExtensions } from "../src/editor/extensions";
import { findDatabaseBlock, simpleTableJson, turnIntoSimpleTable } from "../src/editor/simpleTable";

const schema = getSchema(baseExtensions({ collaborative: true, plugins: [] }));
const line = (text: string) => schema.node("paragraph", null, [schema.text(text)]);
const block = (attrs: object = {}) => schema.node("databaseBlock", { pageId: "db1", ...attrs });
const doc = (...nodes: Node[]) => schema.node("doc", null, nodes);

/** Just enough of an editor: a state that changes. */
function editorOf(content: Node) {
  const editor = { isDestroyed: false, schema, state: EditorState.create({ doc: content }), focused: 0, view: { dispatch: (tr: never) => void (editor.state = editor.state.apply(tr)), focus: () => void editor.focused++ } };
  return editor;
}
type Fake = ReturnType<typeof editorOf>;
const kinds = (editor: Fake) => editor.state.doc.content.content.map((node) => node.type.name);
const turn = (editor: Fake, node: Node, pos = 0) => turnIntoSimpleTable(editor as unknown as Editor, "p1", { node, pos });
const methods = () => server.calls.map(([method, path]) => `${String(method)} ${String(path)}`);

beforeEach(() => void Object.assign(server, { own: true, others: false, calls: [], questions: [], alerts: [], answer: () => true, refuses: "", changed: [] }));

describe("turning a database block into a simple table", () => {
  it("puts a table in its place, and the database that was the page's own in the trash", async () => {
    const node = block();
    const editor = editorOf(doc(line("Before"), node, line("After")));
    let focusedWhenAsked = 0;
    server.answer = () => ((focusedWhenAsked = editor.focused), true);
    await turn(editor, node, 8);
    expect(kinds(editor)).toEqual(["paragraph", "table", "paragraph"]);
    // In the page as it was asked, which has the focus again then: Ctrl+Z takes the table back.
    expect(focusedWhenAsked).toBe(1);
    const table = editor.state.doc.child(1);
    table.check();
    expect(table.toJSON()).toMatchObject({
      content: [
        { content: [{ type: "tableHeader" }, { type: "tableHeader" }] },
        { content: [{ type: "tableCell" }, { type: "tableCell", content: [{ content: [{ text: "Quiet" }, { type: "hardBreak" }, { text: "Under the roof" }] }] }] },
        { content: [{ type: "tableCell" }, { type: "tableCell", content: [{ type: "paragraph" }] }] },
      ],
    });
    expect(server.questions).toEqual([[t("block.simpleTableOwn", { title: "Rooms" }), { danger: true }]]);
    expect(server.calls).toEqual([
      ["GET", "/databases/db1/simple-table", { page: "p1", view: "picked:db1", tz: expect.any(String) }],
      ["POST", "/databases/db1/simple-table", { page: "p1", view: "picked:db1", tz: expect.any(String) }],
      ["DELETE", "/pages/db1"],
    ]);
  });

  it("says who can read the rows then, and keeps the database, where the block only links to it", async () => {
    server.own = false;
    const node = block({ linked: true, linkId: "lv1" });
    const editor = editorOf(doc(node));
    await turn(editor, node);
    expect(kinds(editor)).toEqual(["table"]);
    expect(server.questions).toEqual([[t("block.simpleTableKeep", { title: "Rooms" }), { danger: false }]]);
    expect(server.calls).toEqual([
      ["GET", "/databases/db1/simple-table", { page: "p1", block: "lv1", view: "picked:db1-lv1", tz: expect.any(String) }],
      ["POST", "/databases/db1/simple-table", { page: "p1", block: "lv1", view: "picked:db1-lv1", tz: expect.any(String) }],
    ]);
  });

  it("changes nothing when the answer is no, when it is refused, or when the block is gone", async () => {
    const node = block();
    const editor = editorOf(doc(line("Before"), node));
    server.answer = () => false;
    await turn(editor, node, 8);
    server.answer = () => true;
    server.refuses = "POST";
    await expect(turn(editor, node, 8)).rejects.toThrow("Refused.");
    expect(kinds(editor)).toEqual(["paragraph", "databaseBlock"]);
    Object.assign(server, { refuses: "", calls: [] });
    // Deleted while the question was open.
    server.answer = () => (editor.view.dispatch(editor.state.tr.delete(8, 9) as never), true);
    await turn(editor, node, 8);
    expect([kinds(editor), methods()]).toEqual([["paragraph"], ["GET /databases/db1/simple-table"]]);
  });

  it("finds the block where it stands now, the nearest of those that show the same", async () => {
    const node = block();
    const editor = editorOf(doc(node));
    server.answer = () => (editor.view.dispatch(editor.state.tr.insert(0, line("New")) as never), true);
    await turn(editor, node);
    expect(kinds(editor)).toEqual(["paragraph", "table"]);
    const others = doc(block({ pageId: "db2" }), block({ linked: true, linkId: "lv1" }), node, line("x"), node);
    expect([0, 3, 5, 6].map((pos) => findDatabaseBlock(others, { node, pos }))).toEqual([2, 2, 6, 6]);
    expect(findDatabaseBlock(doc(line("x")), { node, pos: 0 })).toBeNull();
  });

  it("has the rows as they are at the answer, and keeps a database that isn't the person's to throw away by then", async () => {
    const node = block();
    const editor = editorOf(doc(node));
    server.changed = [["New", ""]];
    server.answer = () => ((server.own = false), true);
    await turn(editor, node);
    expect(editor.state.doc.child(0).textContent).toBe("NameNoteAtticQuietUnder the roofHallNew");
    expect(methods()).toEqual(["GET /databases/db1/simple-table", "POST /databases/db1/simple-table"]);
  });

  it("says before it that what comes from other databases is for everyone then", async () => {
    Object.assign(server, { others: true, answer: () => false });
    const node = block();
    await turn(editorOf(doc(node)), node);
    expect(server.questions).toEqual([[`${t("block.simpleTableOwn", { title: "Rooms" })} ${t("block.simpleTableOthers")}`, { danger: true }]]);
  });

  it("says so when the table is there and the database couldn't be thrown away", async () => {
    server.refuses = "DELETE";
    const node = block();
    const editor = editorOf(doc(node));
    await turn(editor, node);
    expect(kinds(editor)).toEqual(["table"]);
    expect(server.alerts).toEqual([t("block.simpleTableStays", { title: "Rooms", error: "Refused." })]);
  });

  it("makes a line of a database without rows, too", () => {
    const table = schema.nodeFromJSON(simpleTableJson([["Name"]]));
    table.check();
    expect([table.childCount, table.textContent]).toEqual([1, "Name"]);
  });
});
