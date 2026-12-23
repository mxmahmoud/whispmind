import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, type DatabaseData, type DatabaseViewInfo, type PageRole } from "@whispmind/shared";

// The routines of a database as someone sees them who may edit the page a linked view is on, but only read the database:
// the server refuses a new routine of theirs, so none is offered.

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  // The editor, which the row templates reach through the row preview, looks at the style of the page too.
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/api", async (original) => ({ ...(await original<object>()), api: (path: string, init?: object) => standIn.api(path, init) }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: standIn.user }) }));
vi.mock("../src/lib/confirm", () => ({ askConfirm: (message: string) => standIn.confirm(message), showAlert: (message: string) => standIn.alert(message) }));

import { ViewBar } from "../src/database/ViewBar";
// The view bar loads it when the tool is first used; loaded here already, so that no test waits for that.
import "../src/routines/DatabaseRoutines";
import { restore, serve } from "./routineServer";
import { all, automation, click, DATABASE, draw, one, settled, setup, standIn, store, teardown } from "./routineStandIn";

beforeEach(() => {
  setup();
  serve();
});
afterEach(async () => {
  await teardown();
  restore();
});

const view = { id: "v1", name: "All", type: "table", config: {}, position: 0 } as unknown as DatabaseViewInfo;
const actions = { updateView: { mutate: () => {} }, refresh: async () => {} } as never;

/** The view bar of a linked view on a page this person edits, with `role` on the database, and its routines opened. */
async function open(role: PageRole) {
  const data = { ...DATABASE, role, views: [view], templates: [], defaultTemplateId: null, linked: { blockId: "b1", canEditViews: true } } as unknown as DatabaseData;
  function Bar() {
    const queries = useQueryClient();
    useState(() => queries.setQueryData(["me"], standIn.user));
    const edits = role === "editor" || role === "full";
    return <ViewBar data={data} view={view} onSelect={() => {}} actions={actions} editable rowsEditable={edits} structureEditable={edits} />;
  }
  await draw(<Bar />, "/page/p1");
  await click(one("[data-automations-button]"));
  await settled();
}
const offered = () => ["[data-routine-new]", "[data-routine-chooser]", "[data-routine-starter]", "[data-routine-scratch]"].filter((s) => all(s).length);
const dialog = () => one("[data-database-routines]").textContent;

describe("the routines of a database this person can only read", () => {
  it.each(["viewer", "commenter"] as const)("are listed for a %s, without a new one on offer", async (role) => {
    store(automation({ databaseId: "db1", name: "News", createdBy: "u2", createdByName: "Sam" }));
    await open(role);
    expect(all("[data-routine]").map((n) => n.getAttribute("data-routine"))).toEqual(["r1"]);
    expect(offered()).toEqual([]);
  });

  it("are said to be none, without a call to begin with one", async () => {
    await open("viewer");
    expect(offered()).toEqual([]);
    expect(dialog()).toContain(t("activity.empty"));
    expect(dialog()).not.toContain(t("routine.home.empty"));
  });
});

describe("the routines of a database this person can edit", () => {
  it.each(["editor", "full"] as const)("come with a new one on offer for the role %s", async (role) => {
    store(automation({ databaseId: "db1", name: "News" }));
    await open(role);
    expect(offered()).toEqual(["[data-routine-new]"]);
  });

  it("offer the ways to begin in place while there are none", async () => {
    await open("editor");
    expect(offered()).toEqual(["[data-routine-new]", "[data-routine-chooser]", "[data-routine-starter]", "[data-routine-scratch]"]);
    expect(dialog()).toContain(t("routine.home.empty"));
  });
});
