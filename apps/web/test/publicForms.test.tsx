import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@whispmind/shared";
import { FakeDocument, press, propsOf, type FakeNode } from "./fakeDom";
import { settled } from "./settled";

// The two forms that anyone opens from a public link: that of a button, and that of a database. A visitor may have one open for
// long, and the options of a question are renamed or deleted meanwhile: the form then offers what there is now, and what was typed stays.

const { server } = vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return { server: { form: {} as object, sent: [] as object[], refuses: null as null | { status: number; code: string }, read: 0 } };
});
vi.mock("../src/lib/api", async (original) => {
  const real = await original<typeof import("../src/lib/api")>();
  return {
    ...real,
    api: async (path: string, init?: { method?: string; body?: { form?: object; answers?: object } }) => {
      if (!/^\/(forms|database-forms)\//.test(path)) return {};
      if (init?.method !== "POST") return server.read++, server.form;
      server.sent.push(init.body!.form ?? init.body!.answers!);
      if (server.refuses) throw new real.ApiError(server.refuses.status, server.refuses.code, "Refused");
      return { again: true };
    },
  };
});
vi.mock("../src/lib/branding", () => ({ BrandLogo: () => null, useBranding: () => ({}) }));

import { DatabaseFormPage } from "../src/pages/DatabaseFormPage";
import { PublicFormPage } from "../src/pages/PublicFormPage";

let page: FakeDocument;
let root: { render: (node: ReactNode) => void; unmount: () => void };
beforeEach(async () => {
  page = new FakeDocument();
  Object.assign(server, { sent: [], refuses: null, read: 0 });
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: page, matchMedia: () => ({ matches: true }), scrollTo: () => {} }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const { createRoot } = await import("react-dom/client");
  root = createRoot(page.body.appendChild(page.createElement("div")) as unknown as Element);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

const all = (selector: string) => page.body.querySelectorAll(selector);
const does = async (what: () => void) => {
  await act(async () => what());
  await settled();
};
const inputs = (type: string) => all("input").filter((i) => propsOf(i).type === type && propsOf(i).name !== "website");
const change = (what: FakeNode | undefined, target: object) => does(() => propsOf(what!).onChange({ target }));
const click = (label: string) => does(() => press(all("button").find((b) => b.textContent.includes(label))));
const send = () => does(() => propsOf(all("form")[0]!).onSubmit({ preventDefault: () => {} }));

const FORMS = [
  {
    name: "a button",
    Page: PublicFormPage,
    again: "publicForm.again" as const,
    // By their names: that is all a visitor gets.
    with: (options: string[]) => ({
      title: "Expenses",
      fields: [
        { id: "category", label: "Category", type: "select", required: false, options },
        { id: "tags", label: "Tags", type: "select", required: false, options, multiple: true },
        { id: "note", label: "Note", type: "text", required: false },
      ],
    }),
    empty: { tags: [], note: "Bread" },
  },
  {
    name: "a database",
    Page: DatabaseFormPage,
    again: "dbForm.again" as const,
    with: (names: string[]) => {
      const options = names.map((name) => ({ id: name, name }));
      // Enough of them for a list to open, as the button's form has one.
      const more = Array.from({ length: 6 }, (_, i) => ({ id: `more${i}`, name: `More ${i}` }));
      return {
        title: "Expenses",
        accepting: true,
        questions: [
          { id: "category", label: "Category", type: "select", required: false, options: [...options, ...more] },
          { id: "tags", label: "Tags", type: "multi_select", required: false, options },
          { id: "note", label: "Note", type: "title", required: false },
        ],
      };
    },
    empty: { tags: [], note: "Bread" },
  },
];

describe.each(FORMS)("the public form of $name", ({ Page, again, with: offering, empty }) => {
  const offered = () => all("option").map((o) => o.textContent).filter((name) => ["Groceries", "Rent", "Food"].includes(name));
  const note = () => propsOf(inputs("text")[0]!).value;
  const draw = async () => {
    server.form = offering(["Groceries", "Rent"]);
    await does(() =>
      root.render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: "always" } } })}>
          <MemoryRouter>
            <Page />
          </MemoryRouter>
        </QueryClientProvider>,
      ),
    );
    expect(offered()).toEqual(["Groceries", "Rent"]);
  };
  const fillIn = async () => {
    await change(all("select")[0], { value: "Groceries" });
    await change(inputs("checkbox")[0], { checked: true });
    await change(inputs("text")[0], { value: "Bread" });
  };

  it("offers what there is now after a refusal, without the answers that are gone, and keeps the others", async () => {
    await draw();
    await fillIn();
    server.form = offering(["Food", "Rent"]);
    server.refuses = { status: 400, code: "form_invalid" };
    await send();
    expect(server.sent).toEqual([{ category: "Groceries", tags: ["Groceries"], note: "Bread" }]);
    expect(offered()).toEqual(["Food", "Rent"]);
    expect(note()).toBe("Bread");
    await send();
    expect(server.sent[1]).toEqual(empty);
    expect(page.body.textContent).toContain("Refused");
  });

  it("offers what there is now for another answer", async () => {
    await draw();
    await send();
    server.form = offering(["Food", "Rent"]);
    await click(t(again));
    expect(offered()).toEqual(["Food", "Rent"]);
  });

  it("isn't read again after another refusal, which may close it, and keeps what was typed", async () => {
    await draw();
    await fillIn();
    server.refuses = { status: 410, code: "link_expired" };
    await send();
    expect(server.read).toBe(1);
    expect(note()).toBe("Bread");
  });
});
