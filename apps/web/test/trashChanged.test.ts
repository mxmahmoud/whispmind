import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The session and API modules read the page when they load; there is no page here.
vi.hoisted(() => {
  (globalThis as { document?: unknown }).document = { querySelector: () => null, documentElement: {} };
});

import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { IN_TRASH, PAGE_DELETED, type InTrash } from "@whispmind/shared";
import { ApiError } from "../src/lib/api";
import { refreshPages, trashChanged } from "../src/lib/queries";
import { goneOf } from "../src/lib/trash";

// What an open tab reads again when a page went to the trash, came back or was deleted for good, here or elsewhere: what shows that page or
// one below it, and nothing of the others.

const trashed = (restoreId: string) => new ApiError(404, IN_TRASH, "Not found", { kind: "page", title: "Garden", icon: null, restoreId, mayRestore: true } satisfies InTrash);

let qc: QueryClient;
let read: string[];
let stops: (() => void)[];
beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: "always" } } });
  read = [];
  stops = [];
});
afterEach(() => {
  for (const stop of stops) stop();
  qc.clear();
});

/** Something on the page that shows what is read under this key. */
async function shows(queryKey: string[], answer: object | Error) {
  const observer = new QueryObserver(qc, {
    queryKey,
    queryFn: async () => {
      read.push(queryKey.join("/"));
      if (answer instanceof Error) throw answer;
      return answer;
    },
  });
  stops.push(observer.subscribe(() => {}));
  await vi.waitFor(() => expect(observer.getCurrentResult().isFetching).toBe(false));
}
async function open() {
  await shows(["page", "garden", "linked"], { id: "garden", breadcrumb: [] });
  await shows(["page", "shed", "linked"], { id: "shed", breadcrumb: [{ id: "garden" }] });
  await shows(["page", "pool"], { id: "pool", breadcrumb: [{ id: "house" }] });
  await shows(["page", "attic", "linked"], trashed("house"));
  await shows(["database", "rooms"], trashed("rooms"));
  await shows(["database", "tasks"], { id: "tasks" });
  await shows(["synced-block", "rules"], { id: "rules", host: { id: "house" } });
  read = [];
}
const changed = async (what: Promise<unknown>) => {
  await what;
  return read.splice(0).sort();
};

describe("a page that went to the trash or left it", () => {
  it("has read again what shows it, or a page below it, or a block that lives in it", async () => {
    await open();
    expect(await changed(trashChanged(qc, ["garden"]))).toEqual(["page/garden/linked", "page/shed/linked"]);
    expect(await changed(trashChanged(qc, ["house"]))).toEqual(["page/attic/linked", "page/pool", "synced-block/rules"]);
    expect(await changed(trashChanged(qc, ["rooms"]))).toEqual(["database/rooms"]);
    expect(await changed(trashChanged(qc, ["elsewhere"]))).toEqual([]);
  });

  it("is one of several that went together: the lists are read once for all of them", async () => {
    await open();
    await shows(["trash", "space"], {});
    await shows(["recent"], {});
    read = [];
    expect(await changed(trashChanged(qc, ["garden", "house", "rooms"]))).toEqual(["database/rooms", "page/attic/linked", "page/garden/linked", "page/pool", "page/shed/linked", "recent", "synced-block/rules", "trash/space"]);
  });

  it("is any page when there are too many to name", async () => {
    await open();
    // Also what was there until now: it may be among them.
    expect(await changed(trashChanged(qc, null))).toEqual(["database/rooms", "database/tasks", "page/attic/linked", "page/garden/linked", "page/pool", "page/shed/linked", "synced-block/rules"]);
  });

  it("brings back databases and synced blocks too, when it is restored in this tab", async () => {
    await open();
    await shows(["recent"], {});
    read = [];
    expect(await changed(refreshPages(qc))).toEqual(expect.arrayContaining(["database/rooms", "recent"]));
  });

  it("is told from one deleted for good, from one that isn't shared, and from any other failure", () => {
    expect(goneOf(trashed("house"))).toMatchObject({ restoreId: "house" });
    expect(goneOf(new ApiError(404, PAGE_DELETED, "Not found"))).toBe("deleted");
    expect([403, 404].map((status) => goneOf(new ApiError(status, "not_found", "Not found")))).toEqual(["unknown", "unknown"]);
    expect([new ApiError(0, "offline", "Offline"), new ApiError(500, "internal", "Oops"), new Error("?"), null].map(goneOf)).toEqual([null, null, null, null]);
  });
});
