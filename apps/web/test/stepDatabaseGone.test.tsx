import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, t, type ButtonStep } from "@whispmind/shared";

// An "add a row" step whose database can't be loaded: deleted since, or not shared with the person who looks at it.

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string, init?: object) => {
    if (path !== "/databases/elsewhere") return standIn.api(path, init);
    await answer;
    throw new ApiError(404, "not_found", "Not found");
  },
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: standIn.user }) }));
vi.mock("../src/lib/confirm", () => ({ askConfirm: (message: string) => standIn.confirm(message), showAlert: (message: string) => standIn.alert(message) }));

import { ApiError } from "../src/lib/api";
import { StepsEditor } from "../src/buttons/StepsEditor";
import { RoutineEditor } from "../src/routines/RoutineEditor";
import { all, automation, click, does, draw, one, setup, standIn, store, teardown, toggleRow } from "./routineStandIn";

/** While set, the request for the database is on its way. */
let answer: Promise<void> | null = null;

beforeEach(() => {
  answer = null;
  setup();
  setLocaleResolver(() => "en");
});
afterEach(async () => {
  await teardown();
});

const addRow = (databaseId: string): ButtonStep => ({ type: "add_row", databaseId, values: {}, open: false });
const step = () => one("[data-step='add_row']").textContent;
const GONE = t("routine.step.noDatabase");
const LOADING = t("common.loading");

const inRoutine = async (databaseId: string) => {
  store(automation({ steps: [addRow(databaseId)] }));
  await draw(<RoutineEditor id="r1" onClose={() => {}} />, "/routines/r1");
  await toggleRow("what");
  if (one("[data-routine-step]").getAttribute("data-open") !== "true") await click(one("[data-step-head]"));
};
const inButton = (databaseId: string) => draw(<StepsEditor steps={[addRow(databaseId)]} onChange={() => {}} data={null} automation={false} hasRow={false} />, "/");

describe.each([
  ["a routine", inRoutine],
  ["a button", inButton],
])("an \"add a row\" step of %s", (_, open) => {
  it("says that its database can't be opened, once that is known", async () => {
    let release = () => {};
    answer = new Promise<void>((done) => (release = done));
    await open("elsewhere");
    expect(step()).toContain(LOADING);
    expect(step()).not.toContain(GONE);
    await does(release);
    expect(step()).toContain(GONE);
    expect(step()).not.toContain(LOADING);
  });

  it("says nothing of it with a database that opens, or none chosen yet", async () => {
    await open("db1");
    expect(all("[data-step]")).toHaveLength(1);
    expect(step()).not.toContain(GONE);
    expect(step()).not.toContain(LOADING);
    await teardown();
    setup();
    await open("");
    expect(step()).not.toContain(GONE);
    expect(step()).not.toContain(LOADING);
  });
});
