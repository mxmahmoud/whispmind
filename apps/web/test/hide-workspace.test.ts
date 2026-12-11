import { describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import type { WorkspaceSummary } from "@whispmind/shared";
import { hideWorkspace, keys, visibleWorkspaces } from "../src/lib/queries";

const space = (id: string): WorkspaceSummary => ({ id, name: `Synthetic ${id}`, kind: "shared", role: "owner" });
const ids = (list: WorkspaceSummary[]) => list.map((w) => w.id);

describe("hiding a space while it is deleted", () => {
  it("takes the space and its page tree out of the cache at once", () => {
    const qc = new QueryClient();
    qc.setQueryData(keys.workspaces, [space("a"), space("b")]);
    qc.setQueryData(keys.pages("a"), []);
    qc.setQueryData(keys.pages("b"), []);

    const done = hideWorkspace(qc, "a");

    expect(ids(qc.getQueryData<WorkspaceSummary[]>(keys.workspaces)!)).toEqual(["b"]);
    expect(qc.getQueryData(keys.pages("a"))).toBeUndefined();
    expect(qc.getQueryData(keys.pages("b"))).toEqual([]);
    done(false);
  });

  it("keeps it out of a list fetched again before the deletion is over", () => {
    const done = hideWorkspace(new QueryClient(), "a");
    // The server still lists the space until its last page is gone.
    expect(ids(visibleWorkspaces([space("a"), space("b")]))).toEqual(["b"]);
    done(false);
    expect(ids(visibleWorkspaces([space("b")]))).toEqual(["b"]);
  });

  it("shows the space again when the deletion fails", () => {
    const qc = new QueryClient();
    qc.setQueryData(keys.workspaces, [space("a"), space("b")]);

    hideWorkspace(qc, "a")(true);

    expect(ids(visibleWorkspaces([space("a"), space("b")]))).toEqual(["a", "b"]);
    expect(qc.getQueryState(keys.workspaces)!.isInvalidated).toBe(true);
  });
});
