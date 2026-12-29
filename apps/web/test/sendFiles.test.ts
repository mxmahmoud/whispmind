import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FileValue } from "@whispmind/shared";
import { fillCells, sendFiles, type CellToFill } from "../src/lib/sendFiles";

// Files on their way to the cells of rows, with a stand-in for the server: what is sent when, what is left when something fails, and
// that a second try sends only that.

// The app's dialogs draw in a page these tests don't have.
vi.mock("../src/lib/confirm", () => ({ showAlert: async () => {} }));

/** What the server was asked for, in order. */
let asked: string[];
/** The one cell of each row, as the server has it. */
let cells: Record<string, FileValue[] | null>;
/** Files that are too large for it, and whether it can write a cell just now. */
let tooLarge: string[];
let writes: "fine" | "refused" | "answer lost";
let underWay = 0;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function server(url: string, init: RequestInit = {}): Promise<Response> {
  const [, kind, at, , row] = url.replace(/^\/api/, "").split("/");
  if (kind === "pages") {
    const { name } = (init.body as FormData).get("file") as File;
    asked.push(`file ${name} to ${at}`);
    expect(++underWay).toBe(1);
    await new Promise((done) => setTimeout(done, 1));
    underWay--;
    return tooLarge.includes(name) ? json({ error: "too_large", message: `${name} is too large` }, 413) : json({ attachment: { id: `id-${name}`, filename: name } });
  }
  asked.push(`${init.method === "PATCH" ? "write" : "read"} ${row}`);
  if (init.method !== "PATCH") return json({ row: { values: { p: cells[row!] ?? null } } });
  if (writes === "refused") return json({ error: "locked", message: "This row is locked" }, 423);
  cells[row!] = (JSON.parse(init.body as string) as { values: { p: FileValue[] } }).values.p;
  if (writes === "answer lost") throw new TypeError("Failed to fetch");
  return json({});
}

beforeEach(() => {
  [asked, cells, tooLarge, writes, underWay] = [[], {}, [], "fine", 0];
  vi.stubGlobal("window", Object.assign(new EventTarget(), { setTimeout, clearTimeout }));
  vi.stubGlobal("document", new EventTarget());
  vi.stubGlobal("fetch", server);
});
afterEach(() => vi.unstubAllGlobals());

const file = (name: string) => new File(["x"], name);
const names = (files: readonly { name: string }[] | null | undefined) => files?.map(({ name }) => name);
const cell = (rowId: string, files: string[]): CellToFill => ({ databaseId: "d", rowId, propertyId: "p", files: files.map(file), stored: [] });

describe("files sent to a row", () => {
  it("go one after the other, past one that fails, which comes back with its reason", async () => {
    tooLarge = ["b"];
    const turns: number[] = [];
    const { sent, failed } = await sendFiles("r", ["a", "b", "c"].map(file), () => turns.push(asked.length));
    expect(asked).toEqual(["file a to r", "file b to r", "file c to r"]);
    // Told before each.
    expect(turns).toEqual([0, 1, 2]);
    expect(sent).toEqual([{ id: "id-a", name: "a" }, { id: "id-c", name: "c" }]);
    expect(failed.map(({ file, error }) => [file.name, (error as Error).message])).toEqual([["b", "b is too large"]]);
  });
});

describe("the cells of rows that are filled", () => {
  it("get their files at the end, beside what they hold by then", async () => {
    cells = { r1: [{ id: "x", name: "template.pdf" }] };
    expect(await fillCells([cell("r1", ["a", "b"]), cell("r2", ["a"])])).toBeNull();
    expect(asked).toEqual(["file a to r1", "file b to r1", "read r1", "write r1", "file a to r2", "read r2", "write r2"]);
    expect([names(cells.r1), names(cells.r2)]).toEqual([["template.pdf", "a", "b"], ["a"]]);
  });

  it("have at once what could be sent, and get the rest alone with the next try", async () => {
    tooLarge = ["b"];
    const left = (await fillCells([cell("r1", ["a", "b", "c"]), cell("r2", ["b"])]))!;
    expect([names(cells.r1), cells.r2, left.names, (left.error as Error).message]).toEqual([["a", "c"], undefined, ["b"], "b is too large"]);
    [asked, tooLarge] = [[], []];
    cells.r1!.push({ id: "y", name: "added meanwhile" });
    expect(await fillCells(left.cells)).toBeNull();
    expect(asked).toEqual(["file b to r1", "read r1", "write r1", "file b to r2", "read r2", "write r2"]);
    expect(names(cells.r1)).toEqual(["a", "c", "added meanwhile", "b"]);
  });

  it("are only written again when the server has the files and the cell doesn't", async () => {
    writes = "refused";
    const left = (await fillCells([cell("r", ["a", "b"])]))!;
    expect([left.names, (left.error as Error).message, left.cells[0]!.files]).toEqual([["a", "b"], "This row is locked", []]);
    [asked, writes] = [[], "fine"];
    expect(await fillCells(left.cells)).toBeNull();
    expect([asked, names(cells.r)]).toEqual([["read r", "write r"], ["a", "b"]]);
  });

  it("have the browser ask before the tab is closed, until all is through", async () => {
    const asksToo = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    const during: boolean[] = [];
    tooLarge = ["b"];
    expect(asksToo()).toBe(false);
    await fillCells([cell("r", ["a", "b"])], () => during.push(asksToo()));
    expect([during, asksToo()]).toEqual([[true, true], false]);
  });

  it("hold no file twice when only the answer was lost", async () => {
    writes = "answer lost";
    const left = (await fillCells([cell("r", ["a"])]))!;
    writes = "fine";
    asked = [];
    expect(await fillCells(left.cells)).toBeNull();
    expect([asked, names(cells.r)]).toEqual([["read r"], ["a"]]);
  });

  it("are never written after the offline copy of a row, which may hold less than the row does by now", async () => {
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      const res = await server(url, init);
      if (init?.method === "GET" && url.includes("/databases/")) res.headers.set("x-whispmind-offline", "1");
      return res;
    });
    const left = await fillCells([cell("r", ["a"])]);
    expect([left?.names, asked, cells.r]).toEqual([["a"], ["file a to r", "read r"], undefined]);
  });
});
