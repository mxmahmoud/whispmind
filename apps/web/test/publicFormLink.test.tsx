import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { databaseFormConfigSchema, t, type ButtonConfig, type DatabaseData } from "@whispmind/shared";
import { FakeDocument, press, propsOf } from "./fakeDom";
import { settled } from "./settled";

// The public form of a button, in the button's settings: whose it is, what visitors get, and what saving and publishing send.

const { doc, server } = vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return {
    doc: { page: null as unknown as FakeDocument },
    server: { form: {} as object, databaseForm: null as object | null, sent: [] as { method: string; path: string; body: Record<string, unknown> }[], refuses: false, role: "member", alerts: [] as string[], asked: [] as string[], answer: true },
  };
});
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string, init?: { method?: string; body?: Record<string, unknown> }) => {
    const method = init?.method ?? "GET";
    if (method !== "GET") {
      server.sent.push({ method, path, body: init!.body! });
      if (server.refuses) throw new Error("refused");
    }
    if (path.startsWith("/buttons/public-link")) return method === "PUT" && !("link" in server.form && server.form.link === null && init!.body!.token)
        ? { ...server.form, mine: true, author: "Alex", closed: false, changed: false }
        : server.form;
    if (path.endsWith("/form")) return method === "PUT" ? { form: { ...server.databaseForm, stopped: false } } : { form: server.databaseForm, available: true };
    return { users: [], pages: [], results: [] };
  },
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: server.role } }) }));
vi.mock("../src/lib/confirm", () => ({ askConfirm: async (message: string) => (server.asked.push(message), server.answer), showAlert: async (message: string) => void server.alerts.push(message) }));

import { ButtonEditor } from "../src/buttons/ButtonEditor";
import { FormDialog } from "../src/database/FormDialog";

let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
beforeEach(() => {
  doc.page = new FakeDocument();
  Object.assign(server, { form: {}, databaseForm: null, sent: [], refuses: false, role: "member", alerts: [], asked: [], answer: true });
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
  const show = (what: ReactNode) =>
    does(() =>
      root!.render(
        <QueryClientProvider client={client}>
          <MemoryRouter>{what}</MemoryRouter>
        </QueryClientProvider>,
      ),
    );
  await show(node);
  const button = (label: string) => box.all().find((n) => n.nodeName === "BUTTON" && n.textContent.trim() === label);
  return { box, button, show, press: (label: string) => does(() => press(button(label))) };
}

const link = { token: "t", url: "https://notes.example.com/f/t", hasPassword: false, expiresAt: null, expired: false };
const config: ButtonConfig = {
  label: "Send",
  color: "default",
  steps: [{ type: "webhook", url: "https://example.com/hook" }],
  form: { title: "Ideas", fields: [{ id: "f1", label: "Idea", type: "text", required: true }] },
};
const source = { pageId: "p1", blockId: "b1" };

describe("a button's public form", () => {
  async function open(form: object, initial = config) {
    server.form = form;
    const saved: ButtonConfig[] = [];
    const page = await draw(
      <ButtonEditor initial={initial} rowDatabaseId={null} pageId="p1" defaultLabel="" publicSource={source} onSave={(c) => saved.push(c)} onClose={() => {}} />,
    );
    const label = (value: string) => does(() => propsOf(page.box.all().find((n) => n.nodeName === "INPUT")).onChange({ target: { value } }));
    const state = () => page.box.querySelectorAll("[data-public-form-state]")[0]?.getAttribute("data-public-form-state") ?? null;
    const protection = () => page.box.querySelectorAll("[data-link-protection]").length;
    return { ...page, saved, label, state, protection };
  }

  it("is published by saving the button, when it is one's own and ran it as it was opened", async () => {
    const page = await open({ link, mine: true, author: "Alex", closed: false, changed: false });
    expect([page.state(), page.protection(), page.button(t("button.publicPublish"))]).toEqual([null, 1, undefined]);
    await page.label("Suggest");
    await page.press(t("common.save"));
    const next = { ...config, label: "Suggest" };
    expect(page.saved).toEqual([next]);
    expect(server.sent).toEqual([{ method: "PUT", path: "/buttons/public-link", body: { ...source, token: "t", config: next, after: config } }]);
    expect(server.alerts).toEqual([]);
  });

  it("says when saving has not reached it", async () => {
    const page = await open({ link, mine: true, author: "Alex", closed: false, changed: true });
    server.refuses = true;
    await page.press(t("common.save"));
    expect([page.saved.length, server.alerts]).toEqual([1, [t("button.publicNotPublished")]]);
  });

  it("says nothing when the link was taken away meanwhile: saving makes no other", async () => {
    const page = await open({ link, mine: true, author: "Alex", closed: false, changed: false });
    server.form = { link: null };
    await page.press(t("common.save"));
    expect(server.sent).toEqual([{ method: "PUT", path: "/buttons/public-link", body: { ...source, token: "t", config, after: config } }]);
    expect([page.saved, server.alerts, page.state()]).toEqual([[config], [], null]);
    expect(page.button(t("button.publicCreate"))).toBeTruthy();
  });

  it.each([
    ["changed", { closed: false, changed: true }, "button.publicChanged"],
    ["closed", { closed: true, changed: false }, "button.publicClosed"],
  ] as const)("says that it is %s, and publishes what the settings show", async (state, form, text) => {
    const page = await open({ link, mine: true, author: "Alex", ...form });
    expect(page.state()).toBe(state);
    expect(page.box.textContent).toContain(t(text));
    await page.press(t("button.publicPublish"));
    expect(server.sent).toEqual([{ method: "PUT", path: "/buttons/public-link", body: { ...source, token: "t", config } }]);
    expect([page.saved, page.state(), page.button(t("button.publicPublish"))]).toEqual([[], null, undefined]);
  });

  it("names the link it shows with each change, and is without one when that is gone", async () => {
    const page = await open({ link: { ...link, hasPassword: true }, mine: true, author: "Alex", closed: false, changed: false });
    server.form = { link: null };
    const [password] = page.box.querySelectorAll("[data-link-protection]")[0]!.all().filter((n) => n.nodeName === "INPUT");
    await does(() => propsOf(password).onChange({ target: { checked: false } }));
    expect(server.sent).toEqual([{ method: "PUT", path: "/buttons/public-link", body: { ...source, token: "t", password: null } }]);
    expect(page.button(t("button.publicCreate"))).toBeTruthy();
    // Then it is made anew, which only this button does.
    await page.press(t("button.publicCreate"));
    expect(server.sent.at(-1)!.body).toEqual({ ...source, config });
  });

  it("of somebody else is left alone by saving, and taken over only by its own button", async () => {
    const page = await open({ link, mine: false, author: "Robin", closed: false, changed: false });
    expect(page.box.textContent).toContain(t("button.publicRunsAs", { name: "Robin" }));
    expect(page.protection()).toBe(0);
    await page.label("Suggest");
    await page.press(t("common.save"));
    expect([page.saved.length, server.sent]).toEqual([1, []]);
    // What isn't saved yet goes with it, so that the page holds what visitors get.
    await page.press(t("button.publicPublish"));
    const next = { ...config, label: "Suggest" };
    expect(server.sent).toEqual([{ method: "PUT", path: "/buttons/public-link", body: { ...source, token: "t", config: next } }]);
    expect(page.saved).toEqual([next, next]);
    expect(page.protection()).toBe(1);
  });

  it("isn't published over settings of a newer version unasked", async () => {
    server.form = { link, mine: false, author: "Robin", closed: false, changed: false };
    const saved: ButtonConfig[] = [];
    const editor = (stored: unknown) => (
      <ButtonEditor initial={config} stored={stored} rowDatabaseId={null} pageId="p1" defaultLabel="" publicSource={source} onSave={(c) => saved.push(c)} onClose={() => {}} />
    );
    const page = await draw(editor(config));
    await does(() => propsOf(page.box.all().find((n) => n.nodeName === "INPUT")).onChange({ target: { value: "Suggest" } }));
    await page.show(editor({ ...config, steps: [{ type: "hologram" }] }));
    server.answer = false;
    await page.press(t("button.publicPublish"));
    expect([server.asked, server.sent, saved]).toEqual([[t("button.changedMeanwhile")], [], []]);
    server.answer = true;
    await page.press(t("button.publicPublish"));
    const next = { ...config, label: "Suggest" };
    expect([server.sent.map((s) => s.body), saved]).toEqual([[{ ...source, token: "t", config: next }], [next]]);
  });

  it("gets its link for the button as it was opened, and nothing is sent for a button without one", async () => {
    const page = await open({ link: null });
    await page.label("Suggest");
    await page.press(t("common.save"));
    expect(server.sent).toEqual([]);
    await page.press(t("button.publicCreate"));
    expect(server.sent).toEqual([{ method: "PUT", path: "/buttons/public-link", body: { ...source, config } }]);
  });

  it("says that visitors aren't asked about people, when it has such a question", async () => {
    const hints = async (type: "text" | "person", form: object = { link }) => {
      const page = await open(form, { ...config, form: { title: "", fields: [{ id: "f1", label: "Who", type, required: true }] } });
      const said = page.box.querySelectorAll("[data-public-form-people]").map((n) => n.textContent);
      await act(async () => root!.unmount());
      page.box.textContent = "";
      return said;
    };
    expect(await hints("text")).toEqual([]);
    // Also before there is a link.
    for (const form of [{ link }, { link: null }]) expect(await hints("person", form)).toEqual([t("button.publicNoPeople")]);
  });

  it("offers a guest nothing, and says that visitors get what a member published", async () => {
    server.role = "guest";
    const page = await open({ link, mine: false, author: null, closed: false, changed: true });
    expect(page.box.querySelectorAll("[data-public-form]")[0]!.textContent).toBe(t("button.publicKept"));
    await page.press(t("common.save"));
    expect([page.saved.length, server.sent]).toEqual([1, []]);
  });
});

describe("a database's form", () => {
  it("that its author can't run any more is published in one's own name", async () => {
    server.databaseForm = { ...link, config: databaseFormConfigSchema.parse({}), accepting: true, responses: 2, stopped: true };
    const data = { id: "d1", title: "Orders", role: "editor", properties: [], views: [] } as unknown as DatabaseData;
    const page = await draw(<FormDialog data={data} onClose={() => {}} />);
    expect(page.box.textContent).toContain(t("dbForm.stopped"));
    await page.press(t("dbForm.publish"));
    expect(server.sent).toEqual([{ method: "PUT", path: "/databases/d1/form", body: { publish: true } }]);
    expect(page.box.querySelectorAll("[data-database-form-stopped]")).toHaveLength(0);
  });
});
