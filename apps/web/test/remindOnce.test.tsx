import { act, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, t, type Automation, type DatabaseData, type DatabaseProperty } from "@whispmind/shared";

// "Remind before…" where the way to the server fails: with the app's own requests and questions, over a server that may
// store what it is sent and never say so. What the dialog does otherwise is in remindDialog.test.tsx.

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));

import { RemindPreset } from "../src/database/RemindPreset";
import { askConfirm } from "../src/lib/confirm";
import { watchHistory } from "../src/lib/leaving";
import { Overlay } from "../src/routines/Overlay";
import { FakeNode, press, pressBeside, propsOf } from "./fakeDom";
import { all, button, does, doc, draw, one, settled, setup, teardown } from "./routineStandIn";

const column = { id: "date", name: "Date", type: "date", config: {} } as unknown as DatabaseProperty;
const data = { id: "db1", title: "Appointments", properties: [{ id: "title", name: "Name", type: "title", config: {} }, column], views: [], rows: [], people: {} } as unknown as DatabaseData;
const reminder = (time: string, id = "a1") =>
  ({
    id,
    databaseId: "db1",
    name: "Reminder: Date",
    enabled: true,
    pausedReason: null,
    trigger: { type: "date_reached", propertyId: "date", offset: { n: 1, unit: "days" }, time },
    conditions: [],
    timeZone: "UTC",
    steps: [{ type: "notify", to: [{ kind: "runner" }], title: "Soon" }],
    access: { edit: "owner", ask: false },
    createdBy: "u1",
    createdByName: "Alex",
    runs: [],
  }) as unknown as Automation;

/* ---------- The server, and the way to it ---------- */

interface Write {
  method: string;
  path: string;
  body?: Record<string, unknown>;
  signal?: AbortSignal | null;
}
/** What becomes of a write: `arrive` is the server doing it, and gives its answer. */
type Way = (arrive: () => Response, signal?: AbortSignal | null) => Promise<Response>;

const server = {
  stored: [] as Automation[],
  writes: [] as Write[],
  /** What becomes of the next writes, in order. Each is done and answered when nothing is said. */
  ways: [] as Way[],
  /** "down": nothing gets through, and the service worker answers with its copy, if it has one. "silent": no answer comes. */
  line: "up" as "up" | "down" | "silent",
  copy: null as Automation[] | null,
};

const answer = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  ({ ok: status < 400, status, headers: new Headers({ "content-type": "application/json", ...headers }), json: async () => structuredClone(body) }) as unknown as Response;
const noConnection = () => new TypeError("Failed to fetch");

/** As the server's routes do it (apps/server/src/routes/automations.ts). */
function carryOut({ method, path, body }: Write): Response {
  if (method === "POST") {
    const { id = `made${server.stored.length + 1}`, ...rest } = body as { id?: string };
    const before = server.stored.find((a) => a.id === id);
    if (before) return before.createdBy === "u1" ? answer({ automation: before }) : answer({ error: "id_taken", message: "Taken" }, 409);
    server.stored.push({ ...reminder("09:00", id), ...rest });
    return answer({ automation: server.stored.at(-1) });
  }
  const at = server.stored.findIndex((a) => path === `/automations/${a.id}`);
  if (at < 0) return answer({ error: "not_found", message: "Not found." }, 404);
  if (method === "DELETE") return server.stored.splice(at, 1), answer({ ok: true });
  server.stored[at] = { ...server.stored[at]!, ...body };
  return answer({ automation: server.stored[at] });
}

const lost: Way = async (arrive) => (arrive(), Promise.reject(noConnection()));
const neverArrives: Way = () => Promise.reject(noConnection());
/** A browser sends a request again by itself when its connection closes without an answer. */
const sentTwice: Way = async (arrive) => (arrive(), arrive());

/** Holds the next write on its way. */
function hold() {
  let come: () => Response = () => answer({});
  let settle: [(r: Response) => void, (e: unknown) => void] = [() => {}, () => {}];
  let said: Response | undefined;
  server.ways.push((arrive, signal) => {
    come = arrive;
    return new Promise((...both) => {
      settle = both;
      signal?.addEventListener("abort", () => both[1](new DOMException("Cancelled", "AbortError")));
    });
  });
  return {
    arrive: () => void (said = come()),
    answer: () => now(() => settle[0](said ?? come())),
    lose: () => now(() => settle[1](noConnection())),
    refuse: (message: string) => now(() => settle[0](answer({ error: "forbidden", message }, 403))),
  };
}

const fetchStandIn = async (url: string, init: { method?: string; body?: string; signal?: AbortSignal | null } = {}) => {
  const path = url.replace("/api", "");
  if (init.method && init.method !== "GET") {
    const write: Write = { method: init.method, path, signal: init.signal, ...(init.body ? { body: JSON.parse(init.body) } : {}) };
    server.writes.push(write);
    return (server.ways.shift() ?? (async (arrive) => arrive()))(() => carryOut(write), init.signal);
  }
  if (path !== "/databases/db1/automations") return answer({ users: [], weather: false });
  if (server.line === "silent") return new Promise<Response>(() => {});
  if (server.line === "down") return server.copy ? answer({ automations: server.copy }, 200, { "x-whispmind-offline": "1" }) : Promise.reject(noConnection());
  server.copy = [...server.stored];
  return answer({ automations: server.copy });
};

/* ---------- The dialog on its page, under a clock that is held ---------- */

/** Moves the clock, and lets the app do what it does in between. */
const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
async function now(fn: () => void) {
  await act(async () => fn());
  await pass(20);
}

let show: (shown: boolean) => Promise<void>;
/** Reads every list again, as the app does once changes made offline were sent. */
let readAgain: () => Promise<void>;
async function open(...stored: Automation[]) {
  server.stored = stored;
  let set: (shown: boolean) => void = () => {};
  let queries: ReturnType<typeof useQueryClient>;
  function Page() {
    const [shown, change] = useState(true);
    set = change;
    queries = useQueryClient();
    return shown ? <RemindPreset data={data} column={column} onClose={() => change(false)} /> : null;
  }
  await draw(<Page />, "/page/db1");
  await settled();
  vi.useFakeTimers();
  readAgain = () => now(() => void queries.invalidateQueries());
  show = async (shown) => {
    await pass(100);
    await now(() => set(shown));
    await pass(100);
  };
}

const isOpen = () => !!one("[role='dialog']");
const saveButton = () => button(t("common.save"))!;
const cancel = () => all("button", one("[data-remind-form]")).find((b) => b.textContent === t("common.cancel"))!;
const bin = () => one("[data-remind-remove]") as FakeNode | undefined;
const routine = () => one("[data-remind-routine]") as FakeNode | undefined;
const timeField = () => all("input", one("[data-remind-when]")).find((n) => propsOf(n).name === "time")!;
const time = () => propsOf(timeField()).value;
const setTime = (value: string) => now(() => propsOf(timeField()).onChange({ target: { value } }));
const submit = () => now(() => propsOf(one("[data-remind-form]")).onSubmit({ preventDefault: () => {} }));
/** What Enter in the time field does. */
const enterInTime = async () => (timeField().focus(), submit());
const escape = () => now(() => void window.dispatchEvent(Object.assign(new Event("keydown", { cancelable: true }), { key: "Escape" })));
/** The question or the message on screen, and what it says. */
const question = () => one("[data-app-dialog]") as FakeNode | undefined;
const asks = () => one("p", question()!).textContent;
/** Its button that agrees, or the only one; then the next one has the time to come. */
const agree = async () => (await now(() => press(one("[data-confirm]"))), pass(200));
const decline = async () => (await now(() => press(one("[data-confirm-cancel]"))), pass(200));
const says = () => all("[role='status']").map((s) => s.textContent);
const isBusy = () => one("[data-remind-form]").getAttribute("aria-busy") === "true";
const sent = () => server.writes.map((w) => `${w.method} ${w.path}`);
const CREATE = "POST /databases/db1/automations";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const described = (n: FakeNode) => `${n.nodeName} ${n.getAttribute("role") ?? ""} ${n.getAttribute("aria-label") ?? n.textContent}`;
/** Whether this has the focus, by words that can be printed where it doesn't. */
function expectFocus(node: FakeNode) {
  expect(described(doc.activeElement)).toBe(described(node));
  expect(doc.activeElement === node).toBe(true);
}

/** The dialog left after ten seconds of a save without an answer, and opened again. */
async function leaveAndOpen() {
  await pass(10_000);
  await now(() => press(cancel()));
  if (question()) await agree();
  await pass(100);
  expect(isOpen()).toBe(false);
  await show(true);
}

beforeEach(() => {
  setup();
  // A question gives the focus back, marks the text it starts with, and takes itself off the page.
  vi.stubGlobal("HTMLElement", FakeNode);
  Object.assign(FakeNode.prototype, {
    select: () => {},
    remove(this: FakeNode) {
      this.parentNode?.removeChild(this);
    },
  });
  vi.stubGlobal("fetch", fetchStandIn);
  watchHistory();
  Object.assign(server, { stored: [], writes: [], ways: [], line: "up", copy: null });
  setLocaleResolver(() => "en");
});
afterEach(async () => {
  // One that is still on screen would hold the questions of the next test back.
  while (vi.isFakeTimers() && question()) await agree();
  vi.useRealTimers();
  await teardown();
});

describe("one reminder, whatever becomes of the answer", () => {
  it("is made when the answer was lost and Save is pressed again in the same dialog", async () => {
    await open();
    await setTime("07:30");
    server.ways.push(lost);
    await submit();
    expect(asks()).toBe(t("offline.unavailable"));
    await agree();
    // It shows as what it is, a stored one, with nothing left to save.
    expect(routine()!.textContent).toContain("Reminder: Date");
    expect(bin()).toBeDefined();
    expect(time()).toBe("07:30");
    await setTime("08:15");
    await submit();
    const [{ id }] = server.stored as [Automation];
    expect(sent()).toEqual([CREATE, `PUT /automations/${id}`]);
    expect(server.stored).toMatchObject([{ trigger: { time: "08:15" } }]);
    expect(isOpen()).toBe(false);
  });

  it("asks nothing on leaving once it is known that it was stored", async () => {
    await open();
    await setTime("07:30");
    server.ways.push(lost);
    await submit();
    await agree();
    await escape();
    expect(question()).toBeUndefined();
    expect(isOpen()).toBe(false);
  });

  it("is sent under the same id with every try, also from a dialog opened again", async () => {
    await open();
    await setTime("07:30");
    server.ways.push(neverArrives, neverArrives);
    await submit();
    await agree();
    // Not stored: what was typed is still there to be saved.
    expect(routine()).toBeUndefined();
    expect(time()).toBe("07:30");
    await submit();
    await agree();
    await escape();
    await agree();
    expect(isOpen()).toBe(false);
    await show(true);
    await submit();
    expect(sent()).toEqual([CREATE, CREATE, CREATE]);
    const ids = server.writes.map((w) => w.body!.id);
    expect(ids[0]).toMatch(UUID);
    expect(new Set(ids).size).toBe(1);
    expect(server.stored).toHaveLength(1);
    // The next one is another.
    server.stored = [];
    await show(true);
    await submit();
    expect(server.writes.at(-1)!.body!.id).not.toBe(ids[0]);
  });

  it("is one when the browser sends the request twice by itself, under the id that both carry", async () => {
    await open();
    server.ways.push(sentTwice);
    await submit();
    expect(sent()).toEqual([CREATE]);
    expect(server.writes[0]!.body!.id).toMatch(UUID);
    expect(server.stored).toMatchObject([{ id: server.writes[0]!.body!.id }]);
    expect(question()).toBeUndefined();
    expect(isOpen()).toBe(false);
  });

  it("is what was asked for last when the first request arrives late", async () => {
    await open();
    await setTime("07:30");
    const first = hold();
    await submit();
    await first.lose();
    await agree();
    // Not there yet as the list is read, and there as the next one is sent.
    expect(routine()).toBeUndefined();
    await setTime("08:15");
    first.arrive();
    await submit();
    expect(server.stored).toMatchObject([{ trigger: { time: "08:15" } }]);
    expect(sent()).toEqual([CREATE, CREATE, `PUT /automations/${server.stored[0]!.id}`]);
    expect(isOpen()).toBe(false);
  });

  it("is made when the dialog opened again gets the list from the offline copy", async () => {
    await open();
    await setTime("07:30");
    const request = hold();
    await submit();
    await leaveAndOpen();
    // Stored after the list was read again, and then the connection is gone: the copy knows nothing of it.
    request.arrive();
    server.line = "down";
    await request.lose();
    await agree();
    for (const _try of [1, 2, 3]) {
      expect(propsOf(saveButton()).disabled).toBe(true);
      expect(timeField().isOff).toBe(true);
      expect(says()).toEqual([t("remind.checking")]);
      await submit();
      await pass(10_000);
    }
    expect(sent()).toEqual([CREATE]);
    server.line = "up";
    await pass(3_000);
    expect(says()).toEqual([""]);
    expect(time()).toBe("07:30");
    await submit();
    expect(sent()).toEqual([CREATE, `PUT /automations/${server.stored[0]!.id}`]);
    expect(server.stored).toHaveLength(1);
  });

  it("is made when the save went through and the list could only be had from the offline copy", async () => {
    await open();
    server.ways.push(async (arrive) => ((server.line = "down"), arrive()));
    await submit();
    expect(isOpen()).toBe(false);
    await show(true);
    expect(routine()).toBeUndefined();
    expect(says()).toEqual([t("remind.checking")]);
    await submit();
    server.line = "up";
    await pass(3_000);
    expect(routine()).toBeDefined();
    await submit();
    expect(sent()).toEqual([CREATE, `PUT /automations/${server.stored[0]!.id}`]);
  });

  it("takes another id where the one it was sent under is somebody else's by now", async () => {
    await open();
    server.ways.push(neverArrives);
    await submit();
    await agree();
    const { id } = server.writes[0]!.body as { id: string };
    server.stored = [{ ...reminder("09:00", id), createdBy: "u2" } as Automation];
    await submit();
    expect(asks()).toBe("Taken");
    await agree();
    await submit();
    expect(server.stored).toHaveLength(2);
    expect(server.stored[1]).toMatchObject({ createdBy: "u1" });
    expect(isOpen()).toBe(false);
  });
});

describe("a reminder that was changed or removed without an answer", () => {
  it("shows as removed once it is, and the next Save makes a new one", async () => {
    await open(reminder("09:00"));
    // Typed for the one that goes.
    await setTime("07:30");
    server.ways.push(lost);
    await now(() => press(bin()));
    await agree();
    expect(asks()).toBe(t("offline.unavailable"));
    await agree();
    expect(server.stored).toEqual([]);
    expect(routine()).toBeUndefined();
    expect(bin()).toBeUndefined();
    expect(time()).toBe("09:00");
    await submit();
    expect(sent()).toEqual(["DELETE /automations/a1", CREATE]);
    expect(question()).toBeUndefined();
    expect(isOpen()).toBe(false);
  });

  it("closes the dialog when the browser sends the removal twice", async () => {
    await open(reminder("09:00"));
    server.ways.push(sentTwice);
    await now(() => press(bin()));
    await agree();
    expect(question()).toBeUndefined();
    expect(isOpen()).toBe(false);
  });

  it("shows as removed when somebody removed it meanwhile, and Save got to know it", async () => {
    await open(reminder("09:00"));
    server.stored = [];
    await submit();
    expect(asks()).toBe("Not found.");
    await agree();
    expect(routine()).toBeUndefined();
    await submit();
    expect(sent()).toEqual(["PUT /automations/a1", CREATE]);
  });

  it("keeps what was typed when the change did not get there", async () => {
    await open(reminder("09:00"));
    await setTime("07:30");
    server.ways.push(neverArrives);
    await submit();
    await agree();
    expect(time()).toBe("07:30");
    // Unsaved still, so leaving asks.
    await escape();
    expect(asks()).toBe(t("common.discardChanges"));
    await decline();
    await submit();
    expect(server.stored).toMatchObject([{ id: "a1", trigger: { time: "07:30" } }]);
  });

  it("keeps it too, with Save off, for as long as the list can't be had, and lets the person out", async () => {
    for (const line of ["down", "silent"] as const) {
      await open(reminder("09:00"));
      server.copy = null;
      await setTime("07:30");
      server.ways.push(neverArrives);
      server.line = line;
      await submit();
      await agree();
      await pass(30_000);
      expect(time(), line).toBe("07:30");
      expect(propsOf(saveButton()).disabled).toBe(true);
      expect(propsOf(cancel()).disabled).toBeFalsy();
      expect(says()).toEqual([t("remind.checking")]);
      expect(isBusy()).toBe(true);
      // The connection is back: nobody has to do anything for it.
      server.line = "up";
      await pass(20_000);
      expect(propsOf(saveButton()).disabled).toBeFalsy();
      expect(time()).toBe("07:30");
      expect(says()).toEqual([""]);
      server.ways.push(neverArrives);
      server.line = line;
      await submit();
      await agree();
      await escape();
      await agree();
      expect(isOpen()).toBe(false);
      // Nor is it known in the next dialog.
      await show(true);
      expect(says()).toEqual([t("remind.checking")]);
      expect(saveButton() === undefined || propsOf(saveButton()).disabled).toBe(true);
      await escape();
      expect(isOpen()).toBe(false);
      server.line = "up";
      vi.useRealTimers();
      await teardown();
      setup();
      vi.stubGlobal("HTMLElement", FakeNode);
      vi.stubGlobal("fetch", fetchStandIn);
    }
  });
});

describe("what the dialog says while something is on its way", () => {
  it("is that it saves, in a status outside the form that is marked busy", async () => {
    await open(reminder("09:00"));
    expect(says()).toEqual([""]);
    expect(isBusy()).toBe(false);
    const request = hold();
    await submit();
    expect(says()).toEqual([t("editor.saving")]);
    expect(isBusy()).toBe(true);
    // Screen readers say nothing of what changes in something busy.
    expect(one("[data-remind-form]").contains(one("[role='status']"))).toBe(false);
    expect(one("[role='dialog']").contains(one("[role='status']"))).toBe(true);
    await request.refuse("Not allowed");
    expect(says()).toEqual([""]);
    expect(isBusy()).toBe(false);
    await agree();
  });

  it("is in a dialog opened again that an earlier change is being saved", async () => {
    await open(reminder("09:00"));
    await setTime("07:30");
    const request = hold();
    await submit();
    await leaveAndOpen();
    expect(says()).toEqual([t("remind.earlier")]);
    expect(isBusy()).toBe(true);
    request.arrive();
    await request.answer();
    expect(says()).toEqual([""]);
    expect(isBusy()).toBe(false);
    expect(time()).toBe("07:30");
  });

  it("ends after a minute without an answer: the request is cancelled and the dialog can be used", async () => {
    await open();
    await setTime("07:30");
    hold();
    await submit();
    await pass(59_000);
    expect(server.writes[0]!.signal!.aborted).toBe(false);
    expect(question()).toBeUndefined();
    await pass(1_000);
    expect(server.writes[0]!.signal!.aborted).toBe(true);
    expect(asks()).toBe(t("remind.noAnswer"));
    await agree();
    expect(says()).toEqual([""]);
    expect(time()).toBe("07:30");
    await submit();
    expect(server.stored).toHaveLength(1);
    expect(new Set(server.writes.map((w) => w.body!.id)).size).toBe(1);
  });

  it("ends as soon in a dialog opened again, which counts from the first one's Save", async () => {
    await open();
    await setTime("07:30");
    const request = hold();
    await submit();
    await leaveAndOpen();
    await pass(45_000);
    expect(propsOf(saveButton()).disabled).toBe(true);
    // It got there after all, and nobody ever heard of it.
    request.arrive();
    await pass(5_000);
    expect(server.writes[0]!.signal!.aborted).toBe(true);
    await agree();
    expect(routine()).toBeDefined();
    expect(time()).toBe("07:30");
    expect(propsOf(saveButton()).disabled).toBeFalsy();
  });

  it("ends at once where the dialog is opened again later than that", async () => {
    await open(reminder("09:00"));
    hold();
    await submit();
    await pass(10_000);
    await now(() => press(cancel()));
    await pass(120_000);
    await show(true);
    await agree();
    expect(propsOf(saveButton()).disabled).toBeFalsy();
  });
});

describe("the focus, which never falls to the page under a dialog", () => {
  it("is in the question that a press beside the dialog asks, and back in the field after Cancel", async () => {
    await open(reminder("09:00"));
    await setTime("07:30");
    timeField().focus();
    let next = () => {};
    await now(() => void (next = pressBeside(one("[role='dialog']"))));
    await now(next);
    expect(asks()).toBe(t("common.discardChanges"));
    expectFocus(one("[data-confirm]"));
    await decline();
    expectFocus(timeField());
  });

  it("is so for a routine's dialog too", async () => {
    let answered: boolean | undefined;
    await draw(
      <Overlay title="Ideas" onClose={() => {}} canClose={async () => (answered = await askConfirm("Discard your unsaved changes?"))}>
        <input aria-label="Field" />
      </Overlay>,
    );
    const field = all("input").find((i) => i.getAttribute("aria-label") === "Field")!;
    field.focus();
    let next = () => {};
    await does(() => void (next = pressBeside(one("[role='dialog']"))));
    await does(next);
    expectFocus(one("[data-confirm]"));
    await does(() => press(one("[data-confirm-cancel]")));
    await settled(200);
    expect(answered).toBe(false);
    expectFocus(field);
  });

  it("stays in the dialog while a save is on its way, and comes back to the field after a refusal", async () => {
    await open(reminder("09:00"));
    const request = hold();
    await enterInTime();
    expectFocus(one("[role='dialog']"));
    await request.refuse("Not allowed");
    expect(asks()).toBe("Not allowed");
    await agree();
    expectFocus(timeField());
  });

  it("comes back to the field when the refusal arrives under the question about leaving", async () => {
    await open(reminder("09:00"));
    await setTime("07:30");
    const request = hold();
    await enterInTime();
    await pass(10_000);
    await escape();
    expectFocus(one("[data-confirm]"));
    await request.refuse("Not allowed");
    await decline();
    expect(asks()).toBe("Not allowed");
    await agree();
    expect(question()).toBeUndefined();
    expectFocus(timeField());
    expect(time()).toBe("07:30");
  });

  it("stays on Cancel when the dialog opened again shows what was stored meanwhile", async () => {
    await open();
    const request = hold();
    await submit();
    await leaveAndOpen();
    cancel().focus();
    request.arrive();
    await request.answer();
    expect(routine()).toBeDefined();
    expectFocus(cancel());
    await now(() => press(doc.activeElement));
    await pass(100);
    expect(isOpen()).toBe(false);
  });

  it("goes to the first field when what had it is gone with the reminder", async () => {
    await open(reminder("09:00"));
    const request = hold();
    await submit();
    await leaveAndOpen();
    routine()!.focus();
    // Changed, and then removed elsewhere before the answer to the change was back.
    request.arrive();
    server.stored = [];
    await request.answer();
    expect(routine()).toBeUndefined();
    expectFocus(one("select", one("[data-remind-who]")));
  });

  it("finds Cancel again when the form was gone while its list could not be read", async () => {
    await open(reminder("09:00"));
    const request = hold();
    await enterInTime();
    await pass(10_000);
    cancel().focus();
    server.copy = null;
    server.line = "down";
    await readAgain();
    expect(one("[data-remind-form]")).toBeUndefined();
    expectFocus(one("[role='dialog']"));
    server.line = "up";
    await readAgain();
    expectFocus(cancel());
    await request.refuse("Not allowed");
    await agree();
    expectFocus(cancel());
  });
});

describe("the height of the form", () => {
  it("is what a phone's keyboard leaves of the window, and never less than a field and Save need", async () => {
    const screen = Object.assign(new EventTarget(), { height: 844, offsetTop: 0, scale: 1 });
    Object.assign(window, { visualViewport: screen });
    await open(reminder("09:00"));
    const height = () => one("[data-remind-form]").style.maxHeight;
    expect(height()).toBe("max(12rem, calc(844px - 10vh - 6.5rem))");
    await now(() => {
      screen.height = 508;
      screen.dispatchEvent(new Event("resize"));
    });
    expect(height()).toBe("max(12rem, calc(508px - 10vh - 6.5rem))");
  });
});
