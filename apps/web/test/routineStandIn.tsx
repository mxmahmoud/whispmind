import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { vi } from "vitest";
import { automationSaveInput, type AiInfo, type Automation, type DatabaseData, type PublicUser, type RoutineDetail, type RoutineRights } from "@whispmind/shared";
import { ApiError } from "../src/lib/api";
import { FakeDocument, FakeNode, press, propsOf } from "./fakeDom";

// What the tests of a routine's overlay share: a page that is just enough for React, a browser history, and a server
// that answers like the real one for the requests the overlay makes. Each test file mocks lib/api, lib/session and
// lib/confirm with what `standIn` holds.

export interface Call {
  method: string;
  path: string;
  body?: any;
}

export const DATABASE = {
  id: "db1",
  title: "Appointments",
  icon: null,
  role: "owner",
  locked: false,
  properties: [
    { id: "title", name: "Name", type: "title", config: {} },
    { id: "date", name: "Date", type: "date", config: {} },
    { id: "status", name: "Status", type: "select", config: { options: [{ id: "done", name: "Done", color: "gray" }] } },
  ],
  views: [],
  rows: [],
  people: {},
} as unknown as DatabaseData;

const ALL_ALLOWED: RoutineRights = { edit: true, pause: true, turnOn: true, run: true, delete: true };

export const standIn = {
  user: { id: "u1", name: "Alex", role: "member" } as unknown as PublicUser,
  ai: true,
  weather: true,
  routines: new Map<string, Automation>(),
  /** What differs from "may do everything" for a stored routine. */
  detail: new Map<string, Partial<RoutineDetail>>(),
  calls: [] as Call[],
  /** The next write is refused with this. */
  refusal: null as ApiError | null,
  /** While set, a save is answered only once it is resolved: the request is on its way. */
  held: null as Promise<void> | null,
  /** The next new routine is stored, under the id it was sent with, and the answer is lost on its way. */
  lost: false,
  /** The answers to the questions asked, in order; "yes" when none is left. */
  answers: [] as boolean[],
  questions: [] as string[],
  alerts: [] as string[],

  confirm(message: string) {
    standIn.questions.push(message);
    return Promise.resolve(standIn.answers.shift() ?? true);
  },
  alert(message: string) {
    standIn.alerts.push(message);
    return Promise.resolve();
  },
  /** The bodies sent with a method, in order. */
  sent(method: "POST" | "PUT" | "DELETE") {
    return standIn.calls.filter((c) => c.method === method);
  },

  async api(path: string, init: { method?: string; body?: any } = {}): Promise<unknown> {
    const method = init.method ?? "GET";
    const [route] = path.split("?") as [string];
    standIn.calls.push({ method, path, body: init.body });
    if (route === "/ai/info")
      return { available: standIn.ai, automations: standIn.ai, web: standIn.ai, service: "ollama", efforts: ["default"], effort: "low", budget: null, usage: { open: 0, openMax: 2, usedDay: 0, perDay: 20, usedHour: 0, perHour: 10 } } as unknown as AiInfo;
    if (route === "/buttons/webhook-policy") return { weather: standIn.weather };
    if (route === "/databases") return { databases: [{ id: DATABASE.id, title: DATABASE.title, icon: null }] };
    if (route === `/databases/${DATABASE.id}`) return { database: DATABASE };
    if (route === "/users") return { users: [] };
    if (route === "/pages/templates") return { pages: [] };
    if (route === "/weather/places") return { places: [{ name: "Harbour", region: "Coast", latitude: 1, longitude: 2 }] };
    if (route === "/search") return { results: [{ id: DATABASE.id, title: DATABASE.title, icon: null, kind: "database", path: [] }] };

    if (method !== "GET" && standIn.refusal) {
      const refusal = standIn.refusal;
      standIn.refusal = null;
      throw refusal;
    }
    const [, id, action] = /^\/automations(?:\/([^/]+))?(?:\/(\w+))?$/.exec(route) ?? [];
    const create = method === "POST" && (route === "/automations" || /^\/databases\/[^/]+\/automations$/.test(route));
    if (create || (method === "PUT" && !action)) {
      // The real routes read a save through the schema first, and answer a blank in their own words.
      const issue = automationSaveInput.safeParse(init.body).error?.issues[0];
      if (issue) throw new ApiError(400, "invalid_input", `${issue.path.join(".")}: ${issue.message}`);
      await standIn.held;
    }
    if (create) {
      // Sent again under the same id: what is there already is answered as it is.
      const before = standIn.routines.get(init.body.id);
      if (before) return { automation: before };
      const created = automation({ ...init.body, id: standIn.lost ? init.body.id : "made", databaseId: route === "/automations" ? null : route.split("/")[2]! });
      standIn.routines.set(created.id, created);
      if (standIn.lost) {
        standIn.lost = false;
        throw new ApiError(0, "offline", "You're offline");
      }
      return { automation: created };
    }
    const stored = id ? standIn.routines.get(id) : undefined;
    if (!stored) throw new ApiError(404, "not_found", "Not found");
    if (action === "enabled") {
      const next = { ...stored, enabled: init.body.enabled, pausedReason: null };
      standIn.routines.set(stored.id, next);
      return { automation: next };
    }
    if (action === "run") return { run: { id: "run1" } };
    if (method === "PUT") {
      // Someone else's becomes the person's own, who then may do everything with it.
      if (stored.createdBy !== standIn.user.id) standIn.detail.delete(stored.id);
      const next = { ...stored, ...init.body, createdBy: standIn.user.id, createdByName: standIn.user.name } as Automation;
      standIn.routines.set(stored.id, next);
      return { automation: next };
    }
    if (method === "DELETE") {
      standIn.routines.delete(stored.id);
      return { ok: true };
    }
    return {
      automation: stored,
      can: ALL_ALLOWED,
      reduced: false,
      nextRunAt: null,
      refs: { pages: {}, views: {}, people: {} },
      ...standIn.detail.get(stored.id),
    } satisfies RoutineDetail;
  },
};

/** A stored routine of the signed-in person's: every Monday at 8:00, a message to them. */
export function automation(patch: Partial<Automation> = {}): Automation {
  return {
    id: "r1",
    databaseId: null,
    name: "Weekly note",
    enabled: false,
    pausedReason: null,
    trigger: { type: "schedule", frequency: "weekly", interval: 1, weekdays: [1], monthDay: 1, time: "08:00", startDate: "2020-01-06", endDate: null, timeZone: "UTC" },
    conditions: [],
    timeZone: "UTC",
    steps: [{ type: "notify", to: [{ kind: "runner" }], title: "Water the plants" }],
    access: { edit: "owner", ask: false },
    createdBy: standIn.user.id,
    createdByName: standIn.user.name,
    runs: [],
    ...patch,
  };
}

export const store = (...routines: Automation[]) => routines.forEach((r) => standIn.routines.set(r.id, r));

/* ---------- The page ---------- */

/** The browser's history, one step behind like the real one: going back happens a moment later. */
class FakeHistory {
  entries: { state: any; href: string }[] = [{ state: { idx: 0 }, href: "http://app/routines" }];
  index = 0;
  get state() {
    return this.entries[this.index]!.state;
  }
  get href() {
    return this.entries[this.index]!.href;
  }
  pushState(state: unknown, _title: string, href = this.href) {
    this.entries.splice(this.index + 1, Infinity, { state, href });
    this.index++;
  }
  replaceState(state: unknown, _title: string, href = this.href) {
    this.entries[this.index] = { state, href };
  }
  back() {
    setTimeout(() => {
      if (!this.index) return;
      this.index--;
      window.dispatchEvent(new Event("popstate"));
    });
  }
}

export let doc: FakeDocument;
export let history: FakeHistory;
let phone = false;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
let queries: QueryClient | null = null;

export function setup({ small = false }: { small?: boolean } = {}) {
  doc = new FakeDocument();
  history = new FakeHistory();
  phone = small;
  Object.assign(standIn, { user: { id: "u1", name: "Alex", role: "member" }, ai: true, weather: true, refusal: null, held: null, lost: false });
  standIn.routines.clear();
  standIn.detail.clear();
  standIn.calls.length = 0;
  standIn.answers.length = 0;
  standIn.questions.length = 0;
  standIn.alerts.length = 0;
  const media = (query: string) => ({
    matches: query.includes("max-width") ? phone : query.includes("reduce") ? true : !phone,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  Object.assign(FakeNode.prototype, { getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }) });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal(
    "window",
    Object.defineProperties(Object.assign(new EventTarget(), { document: doc, history, matchMedia: media, innerWidth: 1280, innerHeight: 800 }), {
      location: { get: () => ({ href: history.href }) },
    }),
  );
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
}

export async function teardown() {
  await act(async () => root?.unmount());
  root = null;
  queries?.clear();
  // What an overlay does after it is gone still needs the page.
  await settled();
  vi.unstubAllGlobals();
}

/** Closing takes several timers, each set by the one before: several short waits give each its turn, also on a busy machine. */
export const settled = (ms = 25) =>
  act(async () => {
    for (let i = 0; i < 5; i++) await new Promise((done) => setTimeout(done, ms / 5));
  });

export async function does(fn: () => void) {
  await act(async () => fn());
  await settled();
}

function Address() {
  const { pathname, search } = useLocation();
  return <div data-address={pathname + search} />;
}

/** Draws into the page, inside what the app gives: the server's answers and the address. `prime`: what the app holds already. */
export async function draw(node: ReactNode, at = "/routines/new", prime?: (client: QueryClient) => void) {
  const { createRoot } = await import("react-dom/client");
  const box = doc.body.appendChild(doc.createElement("div"));
  root = createRoot(box as unknown as Element);
  queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  prime?.(queries);
  await does(() =>
    root!.render(
      <QueryClientProvider client={queries!}>
        <MemoryRouter initialEntries={[at]}>
          {node}
          <Address />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  // The routine, then its database, are asked for one after the other.
  await settled();
}

/* ---------- Looking and pressing ---------- */

// The whole page, menus included: they are drawn at its end.
export const all = (selector: string, within: FakeNode = doc.body) => within.querySelectorAll(selector);
export const one = (selector: string, within: FakeNode = doc.body) => all(selector, within)[0]!;
export const address = () => one("[data-address]").getAttribute("data-address");

export const click = (node: FakeNode | undefined) => does(() => press(node));

/** A key pressed on the page, as the dialog listens for it. */
export const key = (name: string) => does(() => void window.dispatchEvent(Object.assign(new Event("keydown", { cancelable: true }), { key: name })));

/** Types into a field, or chooses in a list. */
export const type = (node: FakeNode | undefined, value: string) =>
  does(() => void propsOf(node).onChange({ target: { value, valueAsNumber: Number(value) } }));

/** Chooses a radio or a check box. */
export const choose = (node: FakeNode | undefined) =>
  does(() => {
    const props = propsOf(node);
    if (props.disabled) throw new Error("it can't be chosen");
    props.onChange({ target: { checked: true, value: props.value } });
  });

export const section = (id: string) => one(`[data-routine-section='${id}']`);
export const rows = () => all("[data-routine-section]").map((row) => row.getAttribute("data-routine-section"));
export const openRows = () => all("[data-routine-section]").filter((row) => row.getAttribute("data-open") === "true").map((row) => row.getAttribute("data-routine-section"));
export const toggleRow = (id: string) => click(all("button", section(id))[0]);
export const value = (id: string) => one("[data-routine-value]", section(id)).textContent;
export const summary = () => one("[data-routine-summary]").textContent;
/** What the status line says, without the control at its end. */
export const status = () => {
  const line = one("[data-routine-status]");
  return line ? one("span", line).textContent : null;
};
export const button = (label: string) => all("button").find((b) => b.textContent === label);

// React sets the type of an input as a property, so it is read from what React holds.
export const radios = (within?: FakeNode) => all("input", within).filter((i) => propsOf(i).type === "radio");
export const radio = (value: string) => radios().find((r) => propsOf(r).value === value);
export const chosen = () => radios().filter((r) => propsOf(r).checked).map((r) => propsOf(r).value);
