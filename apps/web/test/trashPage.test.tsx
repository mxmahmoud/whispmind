import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, TRASH_AT_ONCE_MAX, type TrashedPage } from "@whispmind/shared";

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

// The trash: one entry, several or all of a space at once, and what couldn't be done.

const server = vi.hoisted(() => ({
  trash: {} as Record<string, TrashedPage[]>,
  /** Why an entry can't be restored or deleted, by its id. */
  refuses: {} as Record<string, string>,
  sent: [] as { path: string; ids: string[] }[],
  away: false,
}));
vi.mock("../src/lib/api", async (original) => {
  const real = await original<typeof import("../src/lib/api")>();
  return {
    ...real,
    api: async (path: string, init: { method?: string; body?: { ids: string[] } } = {}) => {
      if (path === "/workspaces") return { workspaces: [{ id: "own", name: "Personal", kind: "personal", role: "owner" }, { id: "team", name: "Hotel", kind: "shared", role: "owner" }] };
      const space = /^\/workspaces\/(\w+)\/trash$/.exec(path)?.[1];
      if (space) return { pages: server.trash[space] ?? [] };
      if (server.away) throw new real.ApiError(0, "offline", "You're offline");
      const { ids } = init.body!;
      server.sent.push({ path, ids });
      const failed = ids.filter((id) => server.refuses[id]).map((id) => ({ id, reason: server.refuses[id]! }));
      const stays = new Set(failed.map(({ id }) => id));
      for (const [id, pages] of Object.entries(server.trash)) server.trash[id] = pages.filter((p) => !ids.includes(p.id) || stays.has(p.id));
      return { done: ids.length - failed.length, failed };
    },
  };
});
vi.mock("../src/lib/confirm", async () => {
  const { standIn } = await import("./routineStandIn");
  return { askConfirm: standIn.confirm, showAlert: standIn.alert };
});

import { act } from "react";
import { TrashPage } from "../src/pages/TrashPage";
import { propsOf } from "./fakeDom";
import { all, click, draw, one, settled, setup, standIn, teardown } from "./routineStandIn";

const entry = (id: string, title = id): TrashedPage => ({ id, kind: "page", title, icon: null, deletedAt: "2026-12-01T12:00:00.000Z" });

beforeEach(() => {
  setup();
  setLocaleResolver(() => "en");
  Object.assign(server, { trash: { own: [entry("diary", "Diary")], team: [entry("pool", "Pool"), entry("bar", "Bar"), entry("attic", "Attic")] }, refuses: {}, away: false });
  server.sent.length = 0;
});
afterEach(teardown);

const show = async () => {
  await draw(<TrashPage />);
  await settled();
};
const entries = () => all("[data-trash-entry]").map((li) => li.getAttribute("data-trash-entry"));
const box = (id: string) => one("input", one(`[data-trash-entry='${id}']`));
const ticked = () => entries().filter((id) => propsOf(box(id!)).checked);
const bar = () => all("[data-trash-bar]")[0];
const inBar = (words: string) => all("button", bar()).find((b) => b.textContent.includes(words) || propsOf(b)["aria-label"] === words);
const check = async (input: ReturnType<typeof one>, checked = true) => {
  await act(async () => propsOf(input).onChange({ target: { checked } }));
  await settled();
};
/** The box of a space that ticks all of its entries. */
const allOf = (nth: number) => one("input", all("section")[nth]);

describe("the trash", () => {
  it("shows a bar with the count once something is ticked, and none before", async () => {
    await show();
    expect(entries()).toEqual(["diary", "pool", "bar", "attic"]);
    expect(bar()).toBeUndefined();
    await check(box("pool"));
    await check(box("diary"));
    expect(bar()!.textContent).toContain("2 selected");
    // Whose box it is can be heard.
    expect(propsOf(box("pool"))["aria-label"]).toBe("Select “Pool”");
    await click(inBar("Cancel"));
    expect([bar(), ticked()]).toEqual([undefined, []]);
  });

  it("ticks all of one space, and takes that back", async () => {
    await show();
    await check(allOf(1));
    expect(ticked()).toEqual(["pool", "bar", "attic"]);
    expect([propsOf(allOf(0)).checked, propsOf(allOf(1)).checked]).toEqual([false, true]);
    await check(box("bar"), false);
    expect(propsOf(allOf(1)).checked).toBe(false);
    await check(allOf(1));
    await check(allOf(1), false);
    expect(ticked()).toEqual([]);
  });

  it("restores what is ticked with one request, in the order of the list", async () => {
    await show();
    await check(box("attic"));
    await check(box("pool"));
    await click(inBar("Restore"));
    await settled();
    expect(server.sent).toEqual([{ path: "/trash/restore", ids: ["pool", "attic"] }]);
    expect([entries(), bar()]).toEqual([["diary", "bar"], undefined]);
    expect(standIn.questions).toEqual([]);
  });

  it("asks once before it deletes for good, with the number, and does nothing without a yes", async () => {
    await show();
    await check(allOf(1));
    standIn.answers = [false];
    await click(inBar("Delete permanently"));
    await settled();
    expect(standIn.questions).toEqual(["Permanently delete 3 entries with all that is in them? This can't be undone."]);
    expect([server.sent, ticked().length]).toEqual([[], 3]);
    await click(inBar("Delete permanently"));
    await settled();
    expect(standIn.questions).toHaveLength(2);
    expect(server.sent).toEqual([{ path: "/trash/delete", ids: ["pool", "bar", "attic"] }]);
    expect(entries()).toEqual(["diary"]);
  });

  it("keeps the tick of what couldn't be done, and says why beside it", async () => {
    await show();
    server.refuses.bar = "“Number” must be unique.";
    await check(allOf(1));
    await click(inBar("Restore"));
    await settled();
    expect([entries(), ticked()]).toEqual([["diary", "bar"], ["bar"]]);
    expect(one("[data-trash-entry='bar']").textContent).toContain("“Number” must be unique.");
    expect(bar()!.textContent).toContain("1 selected");
    expect(bar()!.textContent).toContain("Still in the trash, with the reason below each: 1");
    // Tried again, and it works.
    server.refuses = {};
    await click(inBar("Restore"));
    await settled();
    expect(entries()).toEqual(["diary"]);
  });

  it("goes the same way with the buttons of one entry, which say what went wrong too", async () => {
    await show();
    const buttons = (id: string) => all("button", one(`[data-trash-entry='${id}']`));
    server.refuses.pool = "This page is not in the trash.";
    await click(buttons("pool")[0]);
    await settled();
    expect(one("[data-trash-entry='pool']").textContent).toContain("This page is not in the trash.");
    expect(ticked()).toEqual([]);
    await click(buttons("bar")[1]);
    await settled();
    expect(standIn.questions).toEqual(["Permanently delete “Bar” and its subpages?"]);
    expect(server.sent).toEqual([{ path: "/trash/restore", ids: ["pool"] }, { path: "/trash/delete", ids: ["bar"] }]);
  });

  it("says when the server can't be reached, and keeps what is ticked", async () => {
    await show();
    server.away = true;
    await check(allOf(1));
    await click(inBar("Restore"));
    await settled();
    expect([standIn.alerts, ticked()]).toEqual([["You're offline"], ["pool", "bar", "attic"]]);
  });

  it("sends more than the server takes at once in parts, the latest first", async () => {
    server.trash.team = Array.from({ length: TRASH_AT_ONCE_MAX + 1 }, (_, i) => entry(`p${i}`));
    await show();
    await check(allOf(1));
    await click(inBar("Restore"));
    await settled(20);
    expect(server.sent.map(({ ids }) => [ids.length, ids[0]])).toEqual([[TRASH_AT_ONCE_MAX, "p0"], [1, `p${TRASH_AT_ONCE_MAX}`]]);
  });
});
