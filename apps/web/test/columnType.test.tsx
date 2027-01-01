import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, type DatabaseData, type DatabaseProperty } from "@whispmind/shared";

// The question before a column takes another type: with how many of its values would be erased, which the server finds by trying. And what
// only the menu of some types has.

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
const { server } = vi.hoisted(() => ({
  server: { answer: async (): Promise<unknown> => ({}), sent: [] as unknown[], asked: [] as [string, unknown][], alerts: [] as string[] },
}));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: (path: string, init: { method?: string; body?: unknown }) => {
    server.sent.push([init?.method, path, init?.body]);
    return server.answer();
  },
}));
vi.mock("../src/lib/confirm", async (original) => ({
  ...(await original<object>()),
  askConfirm: async (message: string, options?: unknown) => (server.asked.push([message, options]), true),
  showAlert: async (message: string) => void server.alerts.push(message),
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));

import { PropertyMenu } from "../src/database/PropertyMenu";
import { propsOf } from "./fakeDom";
import { all, does, draw, settled, setup, teardown } from "./routineStandIn";

const WHEN = { id: "when", name: "When", type: "text", config: {}, position: 1 } as DatabaseProperty;
const DATA = { id: "db1", title: "Stays", properties: [WHEN], views: [], rows: [], people: {} } as unknown as DatabaseData;
const changed = vi.fn();
const nothing = () => {};

beforeEach(() => {
  setup();
  Object.assign(server, { sent: [], asked: [], alerts: [] });
  changed.mockReset();
});
afterEach(teardown);

/** Chooses dates as the type of the column of texts. */
async function choose() {
  await draw(<PropertyMenu prop={WHEN} properties={[WHEN]} databaseId="db1" data={DATA} onRename={nothing} onChangeType={changed} onChangeConfig={nothing} onChangeOption={nothing} onDeleteOption={nothing} onDelete={nothing} />);
  const select = all("select").find((node) => node.getAttribute("aria-label") === t("property.type"))!;
  await does(() => propsOf(select).onChange({ target: { value: "date" } }));
  await settled();
}

describe("the menu of a column of files", () => {
  const PHOTO = { id: "photo", name: "Photo", type: "file", config: { description: "The view" }, position: 1 } as DatabaseProperty;
  const menu = (prop: DatabaseProperty, onChangeConfig = vi.fn()) => <PropertyMenu prop={prop} properties={[prop]} databaseId="db1" data={DATA} onRename={nothing} onChangeType={nothing} onChangeConfig={onChangeConfig} onChangeOption={nothing} onDeleteOption={nothing} onDelete={nothing} />;
  const box = () => all("[data-use-as-cover]")[0];

  it("has a tick that makes them the covers of the rows, and takes it back", async () => {
    const saved = vi.fn();
    await draw(menu(PHOTO, saved));
    expect(propsOf(box()).checked).toBe(false);
    await does(() => propsOf(box()).onChange({ target: { checked: true } }));
    expect(saved).toHaveBeenLastCalledWith({ description: "The view", cover: true });
    await teardown();
    setup();
    await draw(menu({ ...PHOTO, config: { cover: true } }, saved));
    expect(propsOf(box()).checked).toBe(true);
    await does(() => propsOf(box()).onChange({ target: { checked: false } }));
    expect(JSON.stringify(saved.mock.lastCall)).toBe("[{}]");
  });

  it("is the only one that has it", async () => {
    await draw(menu(WHEN));
    expect(box()).toBeUndefined();
  });
});

describe("another type for a column", () => {
  const named = { name: "When", type: t("type.date") };

  it("is asked with how many values would be erased", async () => {
    server.answer = async () => ({ dryRun: true, rows: 9, cleared: 2, converted: 5 });
    await choose();
    expect(server.sent).toEqual([["PATCH", "/databases/db1/properties/when", { type: "date", dryRun: true }]]);
    expect(server.asked).toEqual([[t("property.confirmTypeClears", { ...named, count: 2, total: 7 }), { danger: true }]]);
    expect(server.asked[0]![0]).toContain("2 of 7");
    expect(changed).toHaveBeenCalledWith("date");
  });

  it("is asked as before when all of them fit", async () => {
    server.answer = async () => ({ dryRun: true, rows: 9, cleared: 0, converted: 7 });
    await choose();
    expect(server.asked).toEqual([[t("property.confirmType", named), undefined]]);
    expect(changed).toHaveBeenCalledWith("date");
  });

  it("isn't asked, nor changed, when it can't be tried", async () => {
    server.answer = async () => Promise.reject(new Error("The server can't be reached."));
    await choose();
    expect([server.asked, server.alerts]).toEqual([[], ["The server can't be reached."]]);
    expect(changed).not.toHaveBeenCalled();
  });
});
