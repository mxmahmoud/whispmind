import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IN_TRASH, PAGE_DELETED, t } from "@whispmind/shared";
import { FakeDocument, press } from "./fakeDom";
import { settled } from "./settled";

// A link to a page, as a page shows it: its title and icon as they are now. Drawing it is no visit to that page, and
// opening the page still is one.

const { server } = vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return { server: { asked: [] as string[], page: null as object | null, answer: async (_: string): Promise<unknown> => null } };
});
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string, init?: { body?: unknown }) => {
    server.asked.push(init?.body ? `${path} ${JSON.stringify(init.body)}` : path);
    return server.answer(path);
  },
}));
vi.mock("@tiptap/react", async (original) => ({
  ...(await original<object>()),
  NodeViewWrapper: ({ as: _, contentEditable: __, ...props }: { as: string; contentEditable: boolean; children?: ReactNode }) => <span {...props} />,
}));

import { ApiError } from "../src/lib/api";
import { keys, usePage } from "../src/lib/queries";
import { PageLinkView } from "../src/editor/PageLinkView";
import { PageLink } from "../src/editor/nodes";
import { titleFromElement } from "../src/editor/pageLinks";

const VISIT = "/pages/b";
const LOOK = "/pages/b?visit=false";
let doc: FakeDocument;
let client: QueryClient;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
beforeEach(async () => {
  doc = new FakeDocument();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: "always" } } });
  server.asked.length = 0;
  server.answer = async () => ({ page: { id: "b", title: "Garden", icon: "🌱" } });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const { createRoot } = await import("react-dom/client");
  root = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  client.clear();
  vi.unstubAllGlobals();
});

const draw = async (node: ReactNode) => {
  await act(async () =>
    root!.render(
      <QueryClientProvider client={client}>
        <MemoryRouter>{node}</MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  await settled();
};
const link = (attrs: object = { pageId: "b", title: "Old title" }, more: object = {}) => (
  <PageLinkView {...({ node: { attrs }, editor: { isDestroyed: true, state: {} }, decorations: [], getPos: () => 1, deleteNode: () => {}, ...more } as unknown as Parameters<typeof PageLinkView>[0])} />
);
function Opened() {
  return <h1>{usePage("b").data?.title}</h1>;
}
const parts = () => ["page-link-icon", "page-link-title"].map((c) => doc.body.querySelector(`.${c}`)?.textContent);

describe("a link to a page", () => {
  it("shows the page's icon and title, apart, without a visit", async () => {
    await draw(link());
    expect(parts()).toEqual(["🌱", "Garden"]);
    expect(doc.body.textContent).toBe("🌱 Garden");
    expect(doc.body.querySelector("[data-page-link]")!.getAttribute("href")).toBe("/page/b");
    expect(server.asked).toEqual([LOOK]);
  });

  it("leaves the visit to the page once it is opened, also while the link is still being read", async () => {
    let answer: (page: object) => void = () => {};
    server.answer = (path) => (path === LOOK ? new Promise((done) => (answer = done)) : Promise.resolve({ page: { id: "b", title: "Garden" } }));
    await draw(link());
    await draw(<Opened />);
    expect(server.asked).toEqual([LOOK, VISIT]);
    answer({ page: { id: "b", title: "Too late" } });
    await settled();
    expect(doc.body.textContent).toBe("Garden");
  });

  it("gives the page its title and icon until its own answer is there", async () => {
    await draw(link());
    server.answer = () => new Promise(() => {});
    await draw(<Opened />);
    expect(server.asked).toEqual([LOOK, VISIT]);
    expect(doc.body.textContent).toBe("Garden");
  });

  it("follows a new title given beside it, and any refresh of the page", async () => {
    await draw(link());
    // As lib/pageText.ts writes it, for a row in the side panel.
    await settled();
    await act(async () => void client.setQueryData(keys.page("b"), (old: object | undefined) => ({ ...old, title: "Orchard" })));
    await settled();
    expect(parts()).toEqual(["🌱", "Orchard"]);
    server.answer = async () => ({ page: { id: "b", title: "Meadow", icon: null } });
    await act(async () => void client.invalidateQueries({ queryKey: ["page"] }));
    await settled();
    expect(parts()).toEqual(["📄", "Meadow"]);
    expect(server.asked).toEqual([LOOK, LOOK]);
  });

  it("says in the reader's language that there is nothing for them, and only when the server says so", async () => {
    for (const status of [403, 404]) {
      server.answer = () => Promise.reject(new ApiError(status, "not_found", "no"));
      await draw(<i key={status}>{link()}</i>);
      expect(doc.body.textContent).toBe(`🔒 ${t("page.noAccess")}`);
      expect(doc.body.querySelector("[data-page-link]")).toBeNull();
      client.clear();
    }
    await draw(link({ pageId: null, title: "Private" }));
    expect(doc.body.textContent).toBe(`🔒 ${t("page.noAccess")}`);
  });

  it("says that the page is in the trash, and is a link again once it is restored there", async () => {
    let restored = false;
    server.answer = async (path) => {
      if (path === "/trash/restore") {
        restored = true;
        return { done: 1, failed: [] };
      }
      if (restored) return { page: { id: "b", title: "Garden", icon: "🌱" } };
      throw new ApiError(404, IN_TRASH, "no", { kind: "page", title: "Garden", icon: "🌱", restoreId: "above", mayRestore: true });
    };
    const line = { spec: { ownLine: true, folds: 0, open: true, among: false, editable: true } };
    await draw(link(undefined, { decorations: [line] }));
    expect(doc.body.querySelector("s")!.textContent).toBe("Garden");
    expect(doc.body.textContent).toBe(`Garden${t("trash.inTrash")}${t("trash.restore")}${t("trash.removeLine")}`);
    expect(doc.body.querySelector("[data-page-link]")).toBeNull();
    await act(async () => press(doc.body.querySelectorAll("button")[0]));
    await settled();
    // What was moved to the trash comes back: here the page above it.
    expect(server.asked).toContain('/trash/restore {"ids":["above"]}');
    expect(parts()).toEqual(["🌱", "Garden"]);
  });

  it("goes on saying so while the page is asked for again, until there is an answer", async () => {
    const trashed = () => new ApiError(404, IN_TRASH, "no", { kind: "page", title: "Garden", icon: null, restoreId: "b", mayRestore: true });
    server.answer = () => Promise.reject(trashed());
    const line = { spec: { ownLine: true, folds: 0, open: true, among: false, editable: true } };
    await draw(link(undefined, { decorations: [line] }));
    const [said, button] = [doc.body.textContent, doc.body.querySelector("button")];
    expect(said).toContain(t("trash.inTrash"));
    let answer!: (page: object) => void;
    let refuse!: (error: Error) => void;
    const askedAgain = async () => {
      server.answer = () => new Promise((resolve, reject) => ([answer, refuse] = [resolve, reject]));
      act(() => void client.invalidateQueries({ queryKey: keys.page("b") }));
      await settled();
    };
    await askedAgain();
    expect(server.asked).toEqual([LOOK, LOOK]);
    // Not a link for a moment, which would open the lines that are drawn as one, and the button stays under the finger.
    expect(doc.body.textContent).toBe(said);
    expect(doc.body.querySelector("button")).toBe(button);
    await act(async () => refuse(trashed()));
    await askedAgain();
    expect(doc.body.textContent).toBe(said);
    await act(async () => answer({ page: { id: "b", title: "Garden", icon: "🌱" } }));
    await settled();
    expect(parts()).toEqual(["🌱", "Garden"]);
  });

  it("offers in a sentence only what the person may do, and leaves readers the name alone", async () => {
    const trashed = (mayRestore: boolean) => () => Promise.reject(new ApiError(404, IN_TRASH, "no", { kind: "page", title: "Garden", icon: null, restoreId: "b", mayRestore }));
    const within = (editable: boolean) => ({ decorations: [{ spec: { ownLine: false, folds: 0, open: true, among: false, editable } }] });
    const buttons = () => doc.body.querySelectorAll("button").map((b) => b.getAttribute("aria-label"));
    server.answer = trashed(true);
    await draw(<i key="1">{link(undefined, within(true))}</i>);
    expect([doc.body.textContent, buttons()]).toEqual([`Garden ${t("trash.note")}`, [t("trash.restore")]]);
    client.clear();
    server.answer = trashed(false);
    await draw(<i key="2">{link(undefined, within(false))}</i>);
    expect([doc.body.textContent, doc.body.querySelector("s"), buttons()]).toEqual(["Garden", null, []]);
    client.clear();
    // Deleted for good: nothing can come back, but the word can go.
    server.answer = () => Promise.reject(new ApiError(404, PAGE_DELETED, "no"));
    await draw(<i key="3">{link(undefined, within(true))}</i>);
    expect([doc.body.textContent, buttons()]).toEqual([t("trash.pageDeleted"), [t("common.remove")]]);
  });

  it("stays a link when the server is away: with the copy kept of the page, else with the title it was made with", async () => {
    server.answer = async (path) => {
      if (path === LOOK) throw new ApiError(0, "offline", "offline");
      return { page: { id: "b", title: "Kept", icon: null } };
    };
    await draw(link());
    expect(parts()).toEqual(["📄", "Kept"]);
    client.clear();
    server.answer = () => Promise.reject(new ApiError(0, "offline", "offline"));
    await draw(<i>{link()}</i>);
    expect(parts()).toEqual(["📄", "Old title"]);
    expect(doc.body.querySelector("[data-page-link]")).not.toBeNull();
  });

  it("reads the same in a public view and in a copy, where the title can still be told from the icon", () => {
    const render = (PageLink.config as unknown as { renderHTML: (this: object, props: object) => unknown[] }).renderHTML;
    const html = render.call({ options: { hrefFor: (id: string) => `/p/token/${id}` } }, { node: { attrs: { pageId: "b", title: "Garden" } } });
    expect(html[1]).toMatchObject({ href: "/p/token/b", "data-title": "Garden" });
    expect(html.slice(2)).toEqual([["span", { class: "page-link-icon" }, "📄"], " ", ["span", { class: "page-link-title" }, "Garden"]]);
    expect(titleFromElement({ getAttribute: () => null, textContent: "📄 Garden" } as unknown as HTMLElement)).toBe("Garden");
  });
});
