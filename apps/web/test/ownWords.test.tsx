import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@whispmind/shared";
import { FakeDocument, press, propsOf } from "./fakeDom";
import { settled } from "./settled";

// Who wrote a text decides whether the assistant's changes wait: the tick of the imports, and the entry of a page's menu that takes the
// mark "from outside" off.

const { doc, server } = vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return {
    doc: { page: null as unknown as FakeDocument },
    server: { ai: true, marks: 3, still: false, refuses: false, role: "member", sent: [] as { method: string; path: string; body?: unknown }[], asked: [] as string[], answer: true, alerts: [] as string[] },
  };
});
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string, init?: { method?: string; body?: unknown }) => {
    const method = init?.method ?? "GET";
    if (method !== "GET") {
      server.sent.push({ method, path, ...(init!.body ? { body: init!.body } : {}) });
      if (server.refuses) throw new Error("refused");
    }
    if (path === "/ai/info") return { available: server.ai, budget: null, usage: { open: 0, openMax: 2, usedDay: 0, perDay: 20, usedHour: 0, perHour: 10 } };
    if (path.endsWith("/outside")) return method === "GET" ? { marks: server.marks } : { marks: server.marks, still: server.still };
    if (path.endsWith("/import")) return { imported: 2, createdColumns: ["Shop"], ignoredColumns: [] };
    if (path.startsWith("/import/notion")) return { connected: true, lastImportAt: null, job: null, releasable: 0 };
    if (path === "/workspaces") return { workspaces: [{ id: "w1", name: "Garden", role: "owner", kind: "shared" }] };
    return {};
  },
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: server.role } }) }));
vi.mock("../src/lib/confirm", () => ({ askConfirm: async (message: string) => (server.asked.push(message), server.answer), showAlert: async (message: string) => void server.alerts.push(message) }));

import { NotionImport } from "../src/components/NotionImport";
import { OwnWordsItem } from "../src/components/OwnWords";
import { CsvImportDialog } from "../src/database/CsvImport";

let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
beforeEach(() => {
  doc.page = new FakeDocument();
  Object.assign(server, { ai: true, marks: 3, still: false, refuses: false, role: "member", sent: [], asked: [], answer: true, alerts: [] });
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
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const box = doc.page.body.appendChild(doc.page.createElement("div"));
  root = createRoot(box as unknown as Element);
  await does(() =>
    root!.render(
      <QueryClientProvider client={client}>
        <MemoryRouter>{node}</MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  const button = (label: string) => box.all().find((n) => n.nodeName === "BUTTON" && n.textContent.trim() === label);
  /** The tick, null where none is offered. */
  const tick = () => box.querySelectorAll("[data-own-words]")[0]?.all().find((n) => n.nodeName === "INPUT") ?? null;
  return { box, tick, button, press: (label: string) => does(() => press(button(label))), says: (own: boolean) => does(() => propsOf(tick()!).onChange({ target: { checked: own } })) };
}

describe("the entry of a page's menu", () => {
  const closed = vi.fn();
  const open = () => draw(<OwnWordsItem page={{ id: "p1", title: "Moved in" }} onClose={closed} />);
  const label = t("ownWords.menu");

  it("takes the mark off after a question that says what it means", async () => {
    const menu = await open();
    await menu.press(label);
    expect(closed).toHaveBeenCalled();
    expect(server.asked).toEqual([[t("ownWords.ask", { title: "Moved in" }), t("ownWords.marked", { count: 3 }), t("ownWords.means")].join("\n\n")]);
    expect(server.sent).toEqual([{ method: "DELETE", path: "/pages/p1/outside" }]);
    expect(server.alerts).toEqual([t("ownWords.done", { title: "Moved in" })]);
  });

  it("does nothing when the person says no, and says when the page still counts, or when it wasn't done", async () => {
    const menu = await open();
    server.answer = false;
    await menu.press(label);
    expect([server.sent, server.alerts]).toEqual([[], []]);
    Object.assign(server, { answer: true, still: true });
    await menu.press(label);
    server.refuses = true;
    await menu.press(label);
    expect(server.alerts).toEqual([t("ownWords.still", { title: "Moved in" }), "refused"]);
  });

  it.each([
    ["nothing is marked", { marks: 0 }],
    ["there is no assistant", { ai: false }],
  ])("isn't there where %s", async (_, state) => {
    Object.assign(server, state);
    expect((await open()).button(label)).toBeUndefined();
  });
});

describe("the tick of an import", () => {
  const file = new File(["Name\nMilk\n"], "shopping.csv");
  const done = vi.fn();
  const csv = () => draw(<CsvImportDialog databaseId="d1" file={file} onImported={done} onClose={() => {}} />);

  it("is off at first, and sent with a CSV file only once it is set", async () => {
    const dialog = await csv();
    expect(propsOf(dialog.tick()!).checked).toBe(false);
    expect(dialog.box.textContent).toContain(t("import.title", { name: "shopping.csv" }));
    await dialog.press(t("fileImport.start"));
    expect(server.sent).toEqual([{ method: "POST", path: "/databases/d1/import", body: { csv: "Name\nMilk\n" } }]);
    expect(done).toHaveBeenCalledTimes(1);
    expect(server.alerts).toEqual([[t("import.done", { count: 2 }), t("import.created", { names: "Shop" })].join("\n")]);
    await act(async () => root!.unmount());
    const again = await csv();
    await again.says(true);
    await again.press(t("fileImport.start"));
    expect(server.sent[1]!.body).toEqual({ csv: "Name\nMilk\n", own: true });
  });

  it("stays with the file when the import is refused, and says why", async () => {
    server.refuses = true;
    const dialog = await csv();
    await dialog.says(true);
    await dialog.press(t("fileImport.start"));
    expect(dialog.box.textContent).toContain("refused");
    expect(propsOf(dialog.tick()!).checked).toBe(true);
  });

  it("isn't offered to a guest, whose words are from outside", async () => {
    server.role = "guest";
    expect((await csv()).tick()).toBeNull();
  });

  it("goes with an import from Notion, and with that one only", async () => {
    const page = await draw(<NotionImport />);
    await page.says(true);
    await page.press(t("notion.again"));
    await page.press(t("notion.again"));
    expect(server.sent.map((s) => s.body)).toEqual([{ workspaceId: "w1", own: true }, { workspaceId: "w1" }]);
  });
});
