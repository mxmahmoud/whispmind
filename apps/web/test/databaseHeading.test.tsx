import { act, type ComponentProps, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TITLE_MAX } from "@whispmind/shared";
import { FakeDocument, propsOf } from "./fakeDom";

// The heading of a database inside a page: its title in a field, which renames the database when something was typed in it,
// and follows a name given to the database elsewhere.

const alerts = vi.hoisted(() => {
  // The shared UI components read the page as they load; the editor, reached through the row preview, too.
  const g = globalThis as Record<string, unknown>;
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return [] as string[];
});
vi.mock("../src/lib/confirm", async (original) => ({ ...(await original<object>()), showAlert: async (message: string) => void alerts.push(message) }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
vi.mock("../src/database/DatabaseTable", () => ({ DatabaseTable: () => null, DatabaseViews: () => null, saysNoDatabase: () => false }));

import { DatabaseBlockView } from "../src/database/DatabaseBlockView";
import { dbKey } from "../src/database/hooks";

/** The name the server has, the names it was sent, and what it says to the next one it does not take. */
const server = { title: "Ideas", sent: [] as string[], refuses: null as string | null, reachable: true };
const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
/** What a new name's answer, and a read of the database, wait for on their way back. */
let held: { answer?: (() => void)[]; read?: (() => void)[] };
const waits = (which: "answer" | "read") => (held[which] ? new Promise<void>((done) => held[which]!.push(done)) : undefined);
async function answer(url: string, init: { method?: string; body?: string } = {}) {
  if (!server.reachable) throw new TypeError("Failed to fetch");
  if (init.method === "PATCH" && url === "/api/pages/db1") {
    const { title } = JSON.parse(init.body!) as { title: string };
    server.sent.push(title);
    const refused = server.refuses;
    if (!refused) server.title = title;
    await waits("answer");
    return refused ? json({ error: "locked", message: refused }, 423) : json({});
  }
  if (!url.startsWith("/api/databases/db1")) return json({ pages: [] });
  const database = { id: "db1", title: server.title, icon: null, role: "editor", locked: false, properties: [], views: [], rows: [], people: {}, related: {}, rollupTargets: {} };
  await waits("read");
  return json({ database });
}

let page: FakeDocument;
let client: QueryClient;
let root: { render: (node: ReactNode) => void; unmount: () => void };
beforeEach(async () => {
  vi.useFakeTimers();
  alerts.length = 0;
  held = {};
  Object.assign(server, { title: "Ideas", sent: [], refuses: null, reachable: true });
  page = Object.assign(new FakeDocument(), { visibilityState: "visible" });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: "always" } } });
  vi.stubGlobal("fetch", answer);
  vi.stubGlobal("navigator", { onLine: true, platform: "", userAgent: "", maxTouchPoints: 0 });
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: page, matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) }));
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const props = { node: { attrs: { pageId: "db1" } }, extension: { options: { pageId: "page1", publicToken: null } }, editor: { isEditable: true }, updateAttributes: () => {} };
  const { createRoot } = await import("react-dom/client");
  root = createRoot(page.body.appendChild(page.createElement("div")) as unknown as Element);
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <DatabaseBlockView {...(props as unknown as ComponentProps<typeof DatabaseBlockView>)} />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  await pass(20);
});
afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const heading = () => page.body.querySelector("input")!;
const shown = () => propsOf(heading()).value as string;
const type = (letters: string) => act(() => propsOf(heading()).onChange({ target: { value: shown() + letters } }));
const leave = async () => {
  await act(async () => void propsOf(heading()).onBlur());
  await pass(20);
};
const renamedElsewhere = async (title: string) => {
  server.title = title;
  await act(async () => void client.invalidateQueries({ queryKey: dbKey("db1") }));
  await pass(20);
};
/** Holds back what comes from the server, from now on. Each is let go on its own, by its place in their order. */
function hold(which: "answer" | "read") {
  const waiting: (() => void)[] = (held[which] = []);
  return async (index: number) => {
    expect(waiting[index]).toBeDefined();
    waiting[index]!();
    await pass(20);
  };
}

describe("the heading of a database inside a page", () => {
  it("follows a name given to the database elsewhere", async () => {
    expect(shown()).toBe("Ideas");
    await renamedElsewhere("Plans");
    expect(shown()).toBe("Plans");
  });

  it("sends nothing when it is only clicked and left, also after the database got another name", async () => {
    await leave();
    await renamedElsewhere("Plans");
    await leave();
    expect(server.sent).toEqual([]);
    expect(server.title).toBe("Plans");
  });

  it("renames the database once, and shows the new name all the while", async () => {
    type(" and plans");
    expect(server.sent).toEqual([]);
    const answered = hold("answer");
    const read = hold("read");
    await leave();
    expect(shown()).toBe("Ideas and plans");
    await answered(0);
    expect(shown()).toBe("Ideas and plans");
    await read(0);
    held = {};
    await pass(100);
    expect(shown()).toBe("Ideas and plans");
    await leave();
    expect(server.sent).toEqual(["Ideas and plans"]);
    // From here on it follows again.
    await renamedElsewhere("Drafts");
    expect(shown()).toBe("Drafts");
  });

  it("sends nothing when what was typed comes to the name it has", async () => {
    type("!");
    act(() => propsOf(heading()).onChange({ target: { value: "Ideas" } }));
    await leave();
    expect(server.sent).toEqual([]);
    await renamedElsewhere("Plans");
    expect(shown()).toBe("Plans");
  });

  it("keeps the words typed while an earlier name is being saved", async () => {
    type(" and plans");
    const answered = hold("answer");
    await leave();
    type(" for spring");
    await answered(0);
    await pass(100);
    expect(shown()).toBe("Ideas and plans for spring");
    held = {};
    await leave();
    expect(server.sent).toEqual(["Ideas and plans", "Ideas and plans for spring"]);
    expect(shown()).toBe("Ideas and plans for spring");
  });

  it("says so when the server does not take the name, and shows the one it has", async () => {
    server.refuses = "This database is locked.";
    type(" and plans");
    await leave();
    expect(alerts).toEqual(["This database is locked."]);
    expect(shown()).toBe("Ideas");
    server.refuses = null;
    server.reachable = false;
    type(" and plans");
    await leave();
    expect(alerts[1]).toBe("You're offline: this needs a connection to the server.");
    expect(shown()).toBe("Ideas");
  });

  it("holds no more letters than the server takes", () => {
    expect(propsOf(heading()).maxLength).toBe(TITLE_MAX);
  });
});
